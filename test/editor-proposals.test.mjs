import {openStudio} from '../src/studio-store.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import {studies,defaults as rule} from '../src/rule-lab/checks.mjs';
import {sheets,initial} from '../src/exposure/sheets.mjs';
import {sets,defaults} from '../src/set-lab/plan.mjs';
import {randomUUID} from 'node:crypto';
import {studioWorkReview} from '../src/creative-review.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {studioSchemaVersion} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {editMenu,trialFor} from '../src/workspace/edit-menu.mjs';

const project=s=>s.createProject({media:'game',title:'New production',description:'Ideas',creator:'Studio'});
function setup(s,p,key){
  const {lead,goal,jobs,test}=workflows.get(key);
  const plan={key,lead,goal,jobs,test,brief:'Unshared brief'};
  return s.workflows.save(p,{plan,parent:null,request:randomUUID()}).id;
}

test('a rule, animation or set editor can use a sheet here without reading later steps or other projects',t=>{
  const s=openStudio(':memory:'),p=project(s),other=project(s),book=s.workflows;
  t.after(()=>s.close());
  const write=(p,workflow)=>{
    const {edition}=s.workflowOutputs.start(p,book.details(p,workflow),true);
    const fields=Object.fromEntries(edition.fields.map(f=>[f.key,f.choices?[]:f.initial??'']));
    fields.purpose='Keep this private.';
    fields.title='Title for the owner.';
    fields[edition.sections[0].fields[0].key]='One clear landmark.';
    return s.workflowOutputs.save(p,workflow,{request:randomUUID(),previous:0,fields,sources:{}},true);
  };
  const unrelated=setup(s,p,'puzzle'),separate=setup(s,other,'puzzle');
  write(p,unrelated);
  write(other,separate);
  const steps=['animecut','survival','vstage','@animator'];
  const lineup=book.lineups.save(p,{request:randomUUID(),steps,kind:'custom',brief:'One location.',title:'Take one',piece:null});
  const items=s.producer.editors(p,lineup).rows;
  const {created}=s.producer.saveEditorDrafts(p,{kind:'editor-drafts',lineup,steps:items.map(r=>[r.position,r.stamp])});
  for(const {id} of created)write(p,id);
  for(const [i,{id}] of created.slice(0,3).entries()){
    const key=steps[i],editor=studies[key]?'rules':'exposure';
    const settings=studies[key]?rule(key):sets[key]?defaults(key):initial(key);
    const {role,need,question,sources}=book.edits.inspect(p,id,editor,{kind:'edit-preview',settings});
    assert.deepEqual(sources.map(r=>r.id),created.slice(0,i+1).reverse().map(r=>r.id));
    const fields=from=>book.edits.fields(p,id,editor,{kind:'edit-fields',from}).fields;
    for(const blocked of [unrelated,separate,created.at(-1).id])assert.throws(()=>fields(blocked),{status:409});
    const [{ref,text}]=fields(id);
    const request={kind:'edit-request',role,need,question,settings,request:randomUUID(),references:[[id,ref]]};
    const saved=book.edits.save(p,id,editor,request);
    const review=studioWorkReview(s,p,'workflow.'+saved.id);
    assert.ok(review.question.includes(text));
    assert.doesNotMatch(review.question,/Title for the owner|Keep this private/);
    assert.equal(book.open(p,saved.id).plan.inputs[0].source.position,i+1);
    assert.throws(()=>book.edits.save(p,id,editor,{...request,request:randomUUID(),references:[[unrelated,ref]]}),{status:409});
  }
  assert.equal(s.missions.list(p,10).length,0);
});

test('edit checks compare the units in each reply to its own settings and preserve the exact claim',async()=>{
  const {editCheck}=await import('../src/workspace/edit-check.mjs');
  const {editReading}=await import('../src/workspace/edit-reading.mjs');
  const check=(key,option,reply)=>{
    const start=studies[key]?rule(key):sets[key]?defaults(key):initial(key);
    const edit=editMenu(key,start);
    const action=edit.actions.find(o=>o.text.startsWith(option));
    assert.ok(action,key+' '+option);
    return editCheck({key,original:edit.original},action.patch,reply);
  };
  const reply={basis:'Hold the pose longer by 2 frames at 24 fps.',
    test:'Compare 10f vs 14f holds.',cost:'Now 5 drawings instead of 6.'};
  const read=check('animecut','Opening hold 14f',reply);
  assert.deepEqual(read.flags,[{label:'Trade-off',terms:['5 drawings'],value:reply.cost},
    {label:'Test',terms:['10f'],value:reply.test}]);
  assert.deepEqual(read.changes,[['Opening hold 12','Opening hold 14'],['Drawing budget 6','Unchanged']]);
  const markup=editReading({...read,author:'Animator'},v=>v);
  assert.match(markup,/details data-edit-check class="edit-figures" open/);
  assert.match(markup,/Now 5 drawings instead of 6/);
  assert.doesNotMatch(markup,/data-edit-question/);
  assert.deepEqual(check('animecut','Drawing budget 5',{cost:reply.cost}).flags,[]);
  assert.deepEqual(check('vstage','',{test:'Keep 155 cm, 950 cm and 1500 cm. Use 30 mm.'}).flags,[]);
  assert.deepEqual(check('platefit','',{basis:'At 43%, 50%, 47% and 80%.'}).flags,[]);
  assert.deepEqual(check('lowmesh','',{basis:'Use 520 cm and 1500 cm.'}).flags,[]);
  assert.deepEqual(check('futurekit','',{test:'Use 9 mm here.'}).flags[0].terms,['9 mm']);
  assert.deepEqual(check('puzzle','',{test:'Use 400 switches.'}).flags[0].terms,['400 switches']);
  assert.deepEqual(check('animecut','',{basis:'Hold for 10f longer. Add 4 drawings. Test at 24 fps.'}).flags,[]);
});

test('edit round scopes come from the actual controls and cannot add a person or a control on retry',t=>{
  const s=openStudio(':memory:'),p=project(s),host=s.workflows.edits;
  t.after(()=>s.close());
  const source=setup(s,p,'survival'),settings=rule('survival');
  const {need,role,question,variants,focus}=host.inspect(p,source,'rules',{kind:'edit-preview',settings});
  assert.deepEqual(focus.map(f=>f.id),['stock','price','stop']);
  const input={kind:'edit-request',role,question,need,settings,request:randomUUID(),
    invite:['editor'],focus:[[role,'stock'],['editor','price']]};
  const send=patch=>host.save(p,source,'rules',{...input,...patch});
  for(const change of [
    {invite:[role]},{invite:['editor','editor']},{invite:['editor','missing']},
    {invite:['editor','animator','producer-coordinator','storyboard-artist']},
    {focus:{editor:'stock'}},{focus:[[role,'stock'],[role,'price']]},{focus:[['animator','stock']]},
    {focus:[[role,'costs']]},{focus:[[role,'price','extra']]},{invite:[],focus:[[role,'stock']]},
    {need:variants.find(v=>v.label.includes('only stock')).need}
  ])assert.throws(()=>send(change),{status:400});
  assert.equal(host.list(p,source,'rules').length,0);
  const saved=send({});
  assert.deepEqual(send({}),saved);
  assert.throws(()=>send({focus:[]}),{status:409});
  assert.throws(()=>send({invite:['editor','animator']}),{status:409});
  const draft=studioWorkReview(s,p,'workflow.'+saved.id);
  assert.deepEqual(draft.crew,[role,'editor']);
  assert.equal(draft.question.split(need.menu).length,2);
  assert.match(draft.locked.editor.menu,/Price/);
  assert.doesNotMatch(draft.locked.editor.menu,/Starting stock/);
  assert.match(draft.locked[role].menu,/Starting stock/);
  assert.doesNotMatch(draft.locked[role].menu,/Price/);
  assert.equal(draft.locked[role].start,draft.locked.editor.start);
  assert.equal(s.missions.list(p,5).length,0);
});

test('edit round mixes require independent controls, valid timing and the original measured outcome',async()=>{
  const {choices,combination}=await import('../src/workspace/edit-combinations.mjs');
  const settings=initial('animecut'),menu=editMenu('animecut',settings);
  const votes=menu.actions.slice(0,3).map(({text,patch},i)=>({pick:text,patch,receipt:String(i+1)}));
  const {pairs,together}=choices({key:'animecut',original:settings},menu.need,votes);
  assert.equal(together,undefined);
  assert.equal(pairs.length,3);
  assert.equal(pairs[0].mix,undefined);
  assert.match(pairs[0].reason,/same control/);
  assert.ok(pairs[1].mix);
  const duplicate=choices({key:'animecut',original:settings},menu.need,[...votes,{...votes[0],receipt:'4'}]);
  assert.equal(duplicate.groups.length,3);
  assert.equal(duplicate.groups[0].length,2);
  assert.equal(combination(duplicate,pairs[1].mix),undefined);
  assert.equal(combination(duplicate,undefined),undefined);
  for(const patch of [{first:20},{second:20}])assert.ok(trialFor('animecut',{...settings,...patch}).ok);
  const second=choices({key:'animecut',original:settings},menu.need,[
    {pick:'A',receipt:'a',patch:{first:20}},{pick:'B',receipt:'b',patch:{second:20}}
  ]);
  assert.equal(second.pairs[0].mix,undefined);
  assert.match(second.pairs[0].reason,/do not work/);
  const wall={...defaults('vstage'),width:1640};
  const data={key:'vstage',original:wall};
  const coverage=editMenu('vstage',wall).variants.find(v=>v.label.includes('wall covers'));
  assert.ok(coverage);
  const both=coverage.actions.filter(a=>a.patch.width===1440||a.patch.travel===350);
  assert.equal(both.length,2);
  for(const {patch} of both)assert.equal(trialFor('vstage',{...wall,...patch}).warn,false);
  const beyond=choices(data,coverage.need,both.map((a,i)=>({pick:a.text,receipt:String(i),patch:a.patch})));
  assert.equal(beyond.pairs[0].mix,undefined);
  assert.match(beyond.pairs[0].reason,/required outcome/);
});

test('editor proposals offer only distinct playable settings across all three editors',t=>{
  const s=openStudio(':memory:'),p=project(s),host=s.workflows.edits;
  t.after(()=>s.close());
  for(const key of Object.keys({...studies,...sheets,...sets})){
    const source=setup(s,p,key),editor=studies[key]?'rules':'exposure';
    const settings=studies[key]?rule(key):sets[key]?defaults(key):initial(key);
    const {role,question,need,roster}=host.inspect(p,source,editor,{kind:'edit-preview',settings});
    const {actions,original,variants}=editMenu(key,settings);
    assert.ok(roster.flatMap(row=>row.people).length>=223);
    assert.ok(actions.length>=2&&actions.length<=7,key);
    const candidates=actions.map(({patch})=>trialFor(key,{...original,...patch}).settings);
    assert.equal(new Set([original,...candidates].map(v=>JSON.stringify(v))).size,1+actions.length);
    assert.equal(need.menu,actions.map(a=>a.code+'. '+a.text).join(' | '));
    assert.ok(variants.length>=2,key);
    for(const filter of variants){
      assert.ok(filter.need.start.startsWith('Require '+filter.label+'. '));
      for(const {patch} of filter.actions){
        const trial=trialFor(key,{...original,...patch});
        if(key==='survival'){
          assert.ok(trial.timeline.every(run=>run.state.every(point=>point.amount>=0)));
          if(filter.label.includes('only stock'))assert.deepEqual(patch,{stock:5});
        }
        if(key==='vstage')assert.equal(trial.warn,false);
      }
    }
    const input={kind:'edit-request',request:randomUUID(),role,need,settings,question};
    const {id}=host.save(p,source,editor,input);
    const draft=studioWorkReview(s,p,'workflow.'+id);
    assert.equal(draft.shapes[role],'editRequest');
    assert.deepEqual(draft.locked[role],{start:need.start,menu:need.menu});
    assert.doesNotMatch(JSON.stringify(draft),/Unshared brief/);
    assert.equal(host.summary(p,id).receipt,undefined);
    assert.deepEqual(host.restore(p,source,editor,id,null).baseline.settings,original);
    assert.throws(()=>host.restore(p,source,editor,id,'b'.repeat(64)),{status:409});
    assert.throws(()=>host.restore(p,source,editor,id,undefined),{status:409});
  }
  assert.equal(s.missions.list(p,10).length,0);
});

test('editor proposals protect private controls, upgrade, relocate and reject a substituted snapshot',async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'gb-edit-'));
  t.after(()=>rm(tmp,{recursive:true,force:true,maxRetries:3}));
  const source=join(tmp,'source'),path=join(source,'studio.sqlite'),to=join(tmp,'other'),archive=join(tmp,'archive');
  await mkdir(join(source,'library'),{recursive:true});
  const old=openStudio(path);
  let p,q,id,other,study;
  try{
    p=project(old);
    q=project(old);
    id=setup(old,p,'toonacting');
    other=setup(old,p,'toonacting');
  }finally{old.close();}
  const fixture=new DatabaseSync(path);
  try{fixture.exec('DROP TABLE study_choice; DROP TABLE study_edit; PRAGMA user_version=224;');}finally{fixture.close();}
  const studio=openStudio(path),settings={...initial('toonacting'),thought:'Private reaction'};
  try{
    const host=studio.workflows.edits;
    const inspect=extra=>host.inspect(p,id,'exposure',{kind:'edit-preview',settings,...extra});
    assert.throws(()=>inspect({photo:'file://private'}),{status:400});
    assert.throws(()=>inspect({settings:{...settings,total:0}}),{status:400});
    const {need,question}=inspect();
    const role='editor';
    const input={kind:'edit-request',role,need,settings,question,request:randomUUID()};
    const save=(extra={},parent=id)=>host.save(p,parent,'exposure',{...input,...extra});
    assert.throws(()=>save({role:'unknown'}),{status:400});
    assert.throws(()=>save({role:[role]}),{status:400});
    assert.throws(()=>save({need:{...need,menu:need.menu+' | 8. Make it up'}}),{status:409});
    assert.throws(()=>save({settings:{...settings,first:4},need:{...need,start:'Wrong'}}),{status:409});
    assert.throws(()=>save({script:'anything'}),{status:400});
    assert.equal(host.list(p,id,'exposure').length,0);
    study=save().id;
    assert.equal(save().id,study);
    assert.equal(host.list(p,id,'exposure').length,1);
    assert.throws(()=>save({settings:{...settings,thought:'Other private content'}}),{status:409});
    assert.throws(()=>save({},other),{status:409});
    assert.throws(()=>host.restore(p,other,'exposure',study,null),{status:404});
    assert.throws(()=>host.restore(q,id,'exposure',study,null));
    assert.throws(()=>host.restore(p,id,'rules',study,null));
    const draft=studioWorkReview(studio,p,'workflow.'+study);
    assert.equal(draft.shapes[role],'editRequest');
    assert.doesNotMatch(JSON.stringify([draft,host.summary(p,study)]),/Unshared brief|Private reaction/);
  }finally{studio.close();}
  assert.equal((await backupStudio(source,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,to);
  const recovered=join(to,'studio.sqlite'),ready=openStudio(recovered);
  try{
    const {baseline}=ready.workflows.edits.restore(p,id,'exposure',study,null);
    assert.deepEqual(baseline.settings,settings);
  }finally{ready.close();}
  const bad=new DatabaseSync(recovered);
  try{bad.prepare('UPDATE study_edit SET snapshot=? WHERE workflow=?').run('{}',study);}finally{bad.close();}
  const broken=openStudio(recovered);
  try{assert.throws(()=>broken.workflows.edits.restore(p,id,'exposure',study,null),{status:409});}
  finally{broken.close();}
});
