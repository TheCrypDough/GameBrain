import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {briefTerms} from '../src/crew-vocabulary.mjs';
import {departments} from '../src/workspace/staff-store.mjs';
import {invitations,readList} from '../src/workspace/staff-list.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {stepLimit} from '../src/workspace/paths.mjs';
import {workflowCatalog} from '../src/workspace/suggest.mjs';
import {collaborations} from '../src/workspace/crew-choices.mjs';
import {options} from '../src/workspace/crew-work.mjs';
import {roleSkill} from '../src/role-skills.mjs';
import {craftId} from '../src/workspace/crafts/index.mjs';
import {expectedShape} from '../src/workspace/deliverable.mjs';

const read=text=>readList(text,briefTerms);
const roles=departments.flatMap(d=>d.people);
const data=()=>({kind:'staff',request:randomUUID(),title:'Playable opening',brief:'Plan one scene with a choice.',
  people:['creative-director','npc-writer','editor'],reviews:['judges','improvement']});
const create=s=>s.createProject({media:'game',title:'A project',description:'Private',creator:'Studio'});

test('staffing separates jobs, handles instructions across lines and leaves the rest for explicit choice',()=>{
  for(const {name,id} of roles)assert.deepEqual([...read(name).ids],[id],name);
  const result=read('NPCs\nDirector\nNPCs\nVoice\nMusic/SFX\nNo voice or marketing\nDo not hire the NPC Writer\nCouncil of Judges\nImprovement Council\nSomething unclassified');
  assert.deepEqual([...result.ids],['npc-behavior-engineer','creative-director','music-specialist','sound-effects-designer','judges','improvement']);
  assert.deepEqual([...result.omitted],['voice-specialist','marketing-audience-lead','npc-writer']);
  assert.equal(result.rows.length,10);
  assert.deepEqual(result.rows.at(-1).hits,[]);
  const extra=invitations(result.ids,result.omitted);
  assert.ok(!extra.has('npc-writer'));
  assert.equal(extra.get('film-director'),'creative-director');
  assert.equal(extra.get('live-ai-character-engineer'),'npc-behavior-engineer');
  assert.deepEqual([...read('cartoon, 3D animation, hyperrealism, anime, futurism').ids],
    ['cartoon-performance-animator','animator','photoreal-integration-supervisor','anime-episode-director','futurist-designer']);
  assert.deepEqual([...read('Pixar, stop motion, paper cutout, motion graphics').ids],
    ['feature-animation-director','stop-motion-animator','paper-cutout-animator','motion-graphics-designer']);
  const style=read('Futurism\nHyperrealism\nNo lighting');
  const suggested=invitations(style.ids,style.omitted);
  assert.equal(suggested.get('concept-artist'),'futurist-designer');
  assert.equal(suggested.get('compositor'),'photoreal-integration-supervisor');
  assert.ok(!suggested.has('lighting-artist'));
  assert.deepEqual([...read('AI NPCs\nno live AI').ids],[]);
  assert.throws(()=>read('role\n'.repeat(301)));
  for(const {id} of roles){
    for(const suggestion of invitations(new Set([id]),new Set()).keys())assert.ok(roles.some(r=>r.id===suggestion));
  }
});

test('all saved crews stay searchable across pages by role, title and department without sending the brief',t=>{
  const s=openStudio(':memory:');
  t.after(()=>s.close());
  const p=create(s),other=create(s),{staff}=s.workflows;
  const early=staff.save(p,{...data(),title:'Old light',brief:'Classified test phrase.'});
  const newer=Array.from({length:12},(_,i)=>staff.save(p,{...data(),title:'Take '+i,people:['animator']}));
  staff.save(other,{...data(),title:'Old light'});
  const search=(query='',before=null)=>staff.browse(p,{kind:'crew-history',query,before});
  const first=search();
  assert.deepEqual(first.items.map(c=>c.id),[...newer].reverse());
  const added=staff.save(p,{...data(),title:'New team',people:['animator']});
  assert.equal(s.projectActivity(p).lastCrew,added);
  const result=search('',first.before);
  assert.equal(result.before,null);
  assert.deepEqual(result.items.map(r=>r.id),[early]);
  for(const term of ['oLD','NPC','Cinematics','Writer Editor','ＮＰＣ light']){
    const response=search(term);
    assert.deepEqual(response.items.map(r=>r.id),[early]);
    assert.ok(!JSON.stringify(response).includes('Classified'));
  }
  assert.equal(search('Classified').items.length,0);
  const roles=staff.browse(p,{kind:'crew-rosters',query:'Old light',before:null});
  assert.equal(roles.items.length,1);
  assert.deepEqual(Object.keys(roles.items[0]).sort(),['date','people','title','version']);
  assert.deepEqual([...roles.items[0].people].sort(),['creative-director','editor','npc-writer']);
  assert.throws(()=>staff.browse(p,{kind:'crew-rosters',query:'Old light',before:null,brief:true}),{status:400});
  for(const change of [{query:null},{before:'1'},{before:0},{query:'x'.repeat(101)},{path:'try'}])
    assert.throws(()=>staff.browse(p,{kind:'crew-history',before:null,query:'',...change}),{status:400});
});

test('all departments fit the Producer and preserve a separate skill and return contract for each selected role',t=>{
  const s=openStudio(':memory:');
  t.after(()=>s.close());
  const p=create(s),q=create(s),{staff,lineups}=s.workflows;
  const people=[...read(roles.map(r=>r.name).join('\n')).ids];
  const request={...data(),people};
  const id=staff.save(p,request);
  const {parts,reviews}=staff.open(p,id);
  assert.deepEqual(reviews,request.reviews);
  assert.equal(staff.save(p,{...request,people:[...people].reverse()}),id);
  assert.throws(()=>staff.save(p,{...request,people:people.slice(1)}),{status:409});
  assert.throws(()=>staff.open(q,id),{status:404});
  assert.deepEqual(staff.latest(q),[]);
  assert.equal(parts.length,departments.reduce((sum,d)=>sum+Math.ceil(d.people.length/stepLimit),0));
  assert.deepEqual(parts.flatMap(part=>part.steps),roles.map(r=>'@'+r.id));
  for(const part of parts){
    assert.equal(staff.parent(p,part.id).id,id);
    assert.equal(staff.parent(q,part.id),undefined);
    const lineup=lineups.open(p,part.id);
    assert.ok(lineup.rows.length<=stepLimit);
    const {rows}=s.producer.room(p,part.id,{validateTask(){}});
    for(const {work,progress,plan,key,crew} of rows){
      const role=key.slice(1);
      assert.ok(!work&&!progress);
      assert.equal(plan.brief,request.brief);
      assert.deepEqual(crew.map(c=>c.role),[role]);
      assert.deepEqual(plan.jobs,[[role,roleSkill(role).purpose]]);
      assert.equal(expectedShape(plan.key,role,plan.jobs[0][1]),craftId(role));
    }
  }
});

test('every department can weigh a saved pair without scheduling work or changing open crews',t=>{
  const s=openStudio(':memory:');
  t.after(()=>s.close());
  const p=create(s),other=create(s),{staff,lineups}=s.workflows;
  const options={type:'compare',optionA:'A'.repeat(144),optionB:'B'.repeat(144)};
  const request={...data(),people:roles.map(r=>r.id),options,brief:'q'.repeat(420)};
  for(const invalid of [null,{}, {type:'choice'},{...options,optionB:options.optionA},{...options,draft:'private'}]){
    assert.throws(()=>staff.save(p,{...request,options:invalid}),{status:400});
  }
  const id=staff.save(p,request);
  assert.equal(staff.save(p,request),id);
  const {options:_,...plain}=request;
  assert.throws(()=>staff.save(p,plain),{status:409});
  assert.throws(()=>staff.save(p,{...request,options:{...options,optionA:'New'}}),{status:409});
  const crew=staff.open(p,id);
  assert.deepEqual(crew.options,options);
  assert.deepEqual(staff.latest(p).map(r=>({...r})),[{id,title:request.title}]);
  const runner={validateTask(){}};
  const call=s.producer.call.open(p,id,runner);
  assert.equal(call.groups.flatMap(g=>g.jobs).length,roles.length);
  for(const part of crew.parts){
    assert.deepEqual(staff.options(p,part.id),options);
    assert.equal(staff.options(other,part.id),undefined);
    assert.ok(lineups.open(p,part.id).rows.every(row=>!row.work));
    const {rows}=s.producer.room(p,part.id,runner);
    for(const {work,plan,key,crew,message,receive} of rows){
      assert.ok(!work&&receive);
      assert.equal(message.crew.length,1);
      assert.equal(crew[0].role,key.slice(1));
      assert.deepEqual(plan.need,options);
      assert.ok(message.question.includes(options.optionA)&&message.question.includes(options.optionB));
      assert.ok(message.question.length<=1600);
    }
  }
  assert.equal(s.missions.list(p,10).length,0);
  const open=staff.save(p,data());
  assert.ok(!Object.hasOwn(staff.open(p,open),'options'));
});

test('a crew cannot carry arbitrary jobs, pasted text or unknown roles into an assignment',t=>{
  const s=openStudio(':memory:');
  t.after(()=>s.close());
  const p=create(s),{staff,lineups}=s.workflows;
  for(const change of [{people:[]},{people:['judges']},{people:['npc-writer','npc-writer']},{reviews:['nobody']},
    {reviews:['judges','judges']},{list:'research note'},{people:['__proto__']},{brief:' '},{title:'x'.repeat(53)}])
    assert.throws(()=>staff.save(p,{...data(),...change}),{status:400});
  assert.deepEqual(staff.latest(p),[]);
  assert.deepEqual(lineups.history(p).items,[]);
});

test('a saved crew can staff every workflow with its named assignments and inspectable connections',t=>{
  const s=openStudio(':memory:');
  t.after(()=>s.close());
  const p=create(s),{staff,collaborations:room}=s.workflows;
  const catalog=workflowCatalog();
  const crew=staff.save(p,{...data(),people:roles.map(r=>r.id),brief:'x'.repeat(420)});
  const choices=collaborations(options(staff.open(p,crew)),catalog);
  assert.equal(choices.length,catalog.workflows.length);
  for(const {work,lead,guests} of choices){
    assert.equal(guests,0);
    const key=work.key;
    const view=room.preview(p,{kind:'crew-preview',crew,key,lead});
    const id=room.connect(p,{kind:'crew-work',crew,key,lead,request:randomUUID(),stamp:view.stamp,guests:[]});
    const {plan}=s.workflows.open(p,id);
    assert.equal(plan.lead,lead);
    assert.deepEqual(plan.jobs,view.steps.map(r=>[r.id,r.job]));
    assert.ok(plan.sequence.slice(1).every(seat=>seat.read.length));
    assert.deepEqual(plan.sequence.map(seat=>seat.read.map(f=>f.label)),view.steps.map(r=>r.read.map(v=>v[1])));
    assert.equal(room.parent(p,id).id,crew);
  }
});

test('only an explicit guest list and the current offer can connect a crew. A retry recovers the original workflow',t=>{
  const s=openStudio(':memory:');
  t.after(()=>s.close());
  const p=create(s),q=create(s),{staff,collaborations:room}=s.workflows;
  const crew=staff.save(p,data());
  const fixed={crew,key:'characters',lead:'creative-director'};
  const offer={kind:'crew-preview',...fixed};
  const {guests,stamp}=room.preview(p,offer);
  assert.equal(guests.length,4);
  assert.throws(()=>room.preview(q,offer),{status:404});
  assert.throws(()=>room.preview(p,{...offer,lead:'producer-coordinator'}),{status:400});
  assert.throws(()=>room.preview(p,{...offer,lead:'npc-writer'}),{status:400});
  assert.throws(()=>room.preview(p,{...offer,key:'systems'}),{status:400});
  const save={kind:'crew-work',...fixed,request:randomUUID(),guests,stamp};
  assert.throws(()=>room.connect(p,{...save,guests:[]}),{status:409});
  assert.throws(()=>room.connect(p,{...save,stamp:'x'}),{status:409});
  assert.throws(()=>room.connect(p,{...save,brief:'override'}),{status:400});
  assert.deepEqual(room.list(p,crew),[]);
  const id=room.connect(p,save);
  assert.equal(room.connect(p,save),id);
  assert.equal(room.list(p,crew).length,1);
  assert.throws(()=>room.connect(p,{...save,guests:[]}),{status:409});
  assert.equal(room.parent(q,id),undefined);
  assert.equal(staff.open(p,crew).parts.flatMap(r=>r.steps).length,3);
  const restricted=staff.save(p,{...data(),brief:'No testing.'});
  assert.throws(()=>room.preview(p,{...offer,crew:restricted}),{status:400});
  assert.ok(!collaborations(options(staff.open(p,restricted)),workflowCatalog()).some(r=>r.work.key==='characters'));
});
