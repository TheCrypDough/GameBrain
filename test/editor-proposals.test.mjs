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
  try{fixture.exec('DROP TABLE study_edit; PRAGMA user_version=224;');}finally{fixture.close();}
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
