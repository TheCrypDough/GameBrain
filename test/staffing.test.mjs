import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {briefTerms} from '../src/crew-vocabulary.mjs';
import {departments} from '../src/workspace/staff-store.mjs';
import {invitations,readList} from '../src/workspace/staff-list.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {stepLimit} from '../src/workspace/paths.mjs';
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
    ['cel-animator','animator','lighting-artist','animation-layout-artist','concept-artist']);
  assert.deepEqual([...read('AI NPCs\nno live AI').ids],[]);
  assert.throws(()=>read('role\n'.repeat(301)));
  for(const {id} of roles){
    for(const suggestion of invitations(new Set([id]),new Set()).keys())assert.ok(roles.some(r=>r.id===suggestion));
  }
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
