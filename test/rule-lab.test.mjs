import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {ruleSchema,ruleTrials} from '../src/rule-lab/store.mjs';
import {defaults,verify,studies} from '../src/rule-lab/checks.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import {genreTeams} from '../src/workspace/genre-teams.mjs';

const project=(s,media)=>s.createProject({media,title:'Route',creator:'Crew',description:'In progress'});
function plan(key,solo=false){
  const {jobs,goal,test,lead}=workflows.get(key),brief='A private beat. Try an alternative.';
  const role=genreTeams.find(t=>t.key===key).role;
  return solo?{key:'solo',role,brief}:{key,jobs,goal,test,lead,brief};
}
const save=(plan,parent=null)=>({request:randomUUID(),parent,plan});
const play=(key,updates={})=>verify(key,{...defaults(key),...updates});
function packet(key,updates={},wire=true,solution=false){
  const {settings,facts}=play(key,updates);
  if(!solution)delete facts.solution;
  return {request:randomUUID(),wire,solution,replace:false,settings,facts};
}

test('light board distinguishes a wrong attempt from unreachable and already solved goals',()=>{
  const result=play('puzzle',{attempt:'abc'});
  assert.deepEqual(result.timeline.map(t=>t.state),['000','110','101','100']);
  assert.equal(result.proof,'A C');
  assert.match(result.facts.solution,/A C/);
  assert.match(result.facts.hint,/light 1/);
  assert.doesNotMatch(result.facts.hint,/\b[A-C]\b/);
  assert.equal(play('puzzle',{attempt:result.proof}).timeline.at(-1).state,'111');
  assert.equal(play('puzzle',{attempt:'A A'}).timeline.at(-1).state,'000');
  assert.equal(play('puzzle',{wiring:'110'}).ok,false);
  assert.equal(play('puzzle',{target:'000'}).ok,false);
  assert.throws(()=>play('puzzle',{attempt:'AAZ'}));
  assert.throws(()=>play('puzzle',{initial:'1'}));
  const long=play('puzzle',{initial:'0'.repeat(12),target:'1'.repeat(12),
    wiring:Array.from({length:12},(_,i)=>('0'.repeat(i)+'1').padEnd(12,'0')).join(' ')});
  assert.equal(long.stats[2][1],12);
  assert.ok(long.facts.rule.length<=340);
});

test('tactics routes account for obstacles, pending warnings, refusal and waits',()=>{
  const result=play('tactics');
  assert.deepEqual(result.timeline[1].state,['A1','B1','C1','C2']);
  assert.match(result.facts.preview,/C1 costs 2, exposed\. C2 costs 3, safe/);
  assert.match(play('tactics',{budget:2}).facts.preview,/C2 costs 3 \(over budget\), stay at A1/);
  assert.match(play('tactics',{warning:'A1'}).facts.intent,/Waiting at A1 is dangerous/);
  assert.match(play('tactics',{blocked:'B1 A2'}).facts.preview,/C1 blocked/);
  assert.throws(()=>play('tactics',{blocked:'C2'}));
  assert.throws(()=>play('tactics',{warning:'B2'}));
});

test('a recall cancels the old order and an empty inventory cannot borrow from the next leg',()=>{
  const result=play('squad',{units:3,lanes:1,recall:3,crossed:1});
  assert.deepEqual(result.timeline.at(-1).state,{past:[1,2],home:[3],waiting:[]});
  assert.throws(()=>play('squad',{crossed:4,recall:3}));
  for(const {state} of play('squad',{lanes:3,crossed:2,recall:3}).timeline){
    assert.deepEqual([...state.waiting,...state.home,...state.past].sort(),[1,2,3,4,5]);
  }
  assert.deepEqual(play('survival').timeline.map(s=>s.state.at(-1).amount),[1,-1]);
  assert.match(play('survival',{costs:'5 -7'}).facts.trade,/short by 1 at leg 1/);
  assert.match(play('survival',{costs:'5 -7'}).facts.rescue,/at least 5/);
  assert.match(play('survival',{costs:'-1 4 1'}).facts.rescue,/at least 4/);
  assert.match(play('survival',{costs:'99 99'}).facts.rescue,/at least 198/);
  assert.match(play('survival',{stock:3}).facts.trade,/home with 0/);
  assert.match(play('survival',{stock:1,stop:1}).facts.trade,/short by 2 at spend/);
  assert.throws(()=>play('survival',{stop:3}));
});

test('seeded reloads and failed runs keep different items, reverse gates and resets never award a lap',()=>{
  for(let seed=1;seed<=90;seed++){
    const {timeline}=play('runmap',{seed,rooms:4+seed%9});
    const key=timeline.find(s=>s.label==='Key'),gate=timeline.find(s=>s.label==='Unlock');
    assert.ok(key.state.at<gate.state.at);
    assert.deepEqual(timeline.find(s=>s.label==='Resume').state,key.state);
    const {keeps,reward,key:carried}=timeline.at(-1).state;
    assert.deepEqual({keeps,reward,carried},{keeps:true,reward:false,carried:false});
  }
  const result=play('racing').timeline.at(-1);
  assert.equal(result.state.index,1);
  assert.equal(result.state.ignored,2);
  assert.equal(result.state.resets,1);
  assert.match(result.line,/before B/);
  assert.equal(play('racing',{events:'a c −C r b c a b c'}).timeline.at(-1).state.laps,2);
  assert.throws(()=>play('racing',{events:'Z'}));
  assert.throws(()=>play('runmap',{keeps:'Key'}));
});

test('every study accepts a matching solo or a recommended lineup and replays without altering history',t=>{
  const s=openStudio(':memory:'),p=project(s,'game'),q=project(s,'game');
  t.after(()=>s.close());
  const w=s.workflows;
  assert.equal(genreTeams.length,Object.keys(studies).length);
  for(const key of Object.keys(studies))for(const solo of [true,false]){
    const original=w.save(p,save(plan(key,solo)));
    assert.equal(w.rules.card(w.open(p,original.id)).key,key);
    const body=packet(key,{},!solo);
    const output=w.rules.save(p,original.id,body);
    assert.deepEqual(w.rules.save(p,original.id,body),output);
    assert.equal(w.open(p,original.id).plan.locks,undefined);
    const page=w.rules.inspect(p,output.id);
    assert.equal(page.connected,!solo);
    assert.deepEqual(page.saved,{settings:body.settings,solution:false});
    assert.deepEqual(Object.fromEntries(page.existing.map(lock=>[lock.key,lock.value])),body.facts);
    if(key==='puzzle')assert.equal(page.existing.some(x=>x.key==='solution'),false);
    assert.throws(()=>w.rules.inspect(q,output.id));
    assert.throws(()=>w.rules.save(q,original.id,body));
    assert.throws(()=>w.rules.save(p,original.id,{...body,facts:{...body.facts,more:'Trust me'}}),{status:409});
    assert.throws(()=>w.rules.save(p,original.id,{...body,request:original.id,settings:{...body.settings,more:true}}));
  }
});

test('changing fixed words needs confirmation and preserves unrelated locks and connections',t=>{
  const s=openStudio(':memory:'),p=project(s,'game'),w=s.workflows;
  t.after(()=>s.close());
  const parent=w.save(p,save(plan('puzzle'))).id;
  const role='onboarding-designer';
  const hint='Look for a light that only one switch can reach.';
  const start=w.save(p,save({key:'decisions',values:[[role,'hint',hint]]},parent)).id;
  const first=packet('puzzle',{attempt:'ABC'},true,true);
  const original=w.rules.save(p,start,first);
  const change=packet('puzzle',{wiring:'100 011'},false,true);
  assert.throws(()=>w.rules.save(p,start,{...change,request:first.request}),{status:409});
  assert.throws(()=>w.rules.save(p,original.id,change),{status:409});
  assert.throws(()=>w.rules.save(p,original.id,packet('puzzle',{},false)),{status:409});
  assert.throws(()=>w.rules.save(p,original.id,packet('puzzle',{wiring:'001'},false,true)));
  const child=w.rules.save(p,original.id,{...change,replace:true});
  const kept=w.rules.inspect(p,child.id);
  assert.equal(kept.existing.find(r=>r.key==='hint'&&r.role===role).value,hint);
  assert.equal(kept.existing.find(r=>r.key==='solution').value,change.facts.solution);
  assert.equal(kept.connected,true);
  assert.equal(w.rules.inspect(p,original.id).saved.settings.wiring,first.settings.wiring);
  assert.equal(w.details(p,child.id).threads.length,0);
});


async function host(t,options={}){
  const s=openStudio(':memory:'),p=project(s,'game'),q=project(s,'film'),key=randomUUID();
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false,...options}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();s.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  let cookie='';
  const send=(path,body,from=origin)=>fetch(origin+path,{redirect:'manual',
    headers:{cookie,origin:from,accept:'application/json'},...(body?{method:'POST',body:new URLSearchParams(body)}:{})});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {s,p,q,cookie,origin,send,path:'/studio/projects/'+p+'/workspace/'};
}

test('a fresh attempt cannot include an answer passed from an earlier draft',t=>{
  const s=openStudio(':memory:'),p=project(s,'game'),w=s.workflows;
  const db=new DatabaseSync(':memory:');
  t.after(()=>{db.close();s.close();});
  db.exec('CREATE TABLE crew_workflow(id TEXT PRIMARY KEY,project_id TEXT,request TEXT);'+ruleSchema);
  const entry=w.open(p,w.save(p,save(plan('puzzle'))).id);
  entry.plan.inputs=[{field:'solution',author:'Puzzle Designer',label:'Solution trace',value:'C then A'}];
  const lab=ruleTrials(db,fn=>fn(),()=>entry,()=>assert.fail('Did not block the inherited solution.'));
  const inputs=lab.inspect(p,entry.id).inputs;
  assert.match(inputs[0].text,/C then A/);
  assert.throws(()=>lab.save(p,entry.id,packet('puzzle')),/earlier draft/);
});

test('the private project endpoint verifies the expected facts and sends no mission',async t=>{
  const {s,p,q,path,send,origin}=await host(t);
  const original=s.workflows.save(p,save(plan('survival')));
  const url=path+original.id+'/rules';
  const page=await send(url);
  assert.equal(page.status,200);
  assert.match(page.headers.get('cache-control'),/no-store/);
  assert.match(await page.text(),/data-rule-lab/);
  assert.notEqual((await fetch(origin+url,{redirect:'manual'})).status,200);
  assert.notEqual((await send(url.replace(p,q))).status,200);
  const body=packet('survival');
  const post={data:JSON.stringify(body)};
  assert.notEqual((await send(url,post,'https://elsewhere.invalid')).status,201);
  assert.notEqual((await send(url+'?extra=1',post)).status,201);
  const tampered={...body,facts:{...body.facts,trade:'Home with a refill.'}};
  assert.equal((await send(url,{data:JSON.stringify(tampered)})).status,409);
  const result=await send(url,post);
  assert.equal(result.status,201);
  const receipt=await result.json();
  assert.equal(receipt.request,body.request);
  assert.deepEqual(await (await send(url,post)).json(),receipt);
  assert.match(await (await send(path+receipt.id)).text(),/Replay rule check/);
  assert.equal(s.workflows.details(p,receipt.id).threads.length,0);
});

test('a pre-lab project, checked facts and the saved replay survive relocation',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-rule-check-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const from=join(root,'from'),path=join(from,'studio.sqlite');
  await mkdir(join(from,'library'),{recursive:true});
  let p,parent,id;
  const old=openStudio(path);
  try{
    p=project(old,'game');
    parent=old.workflows.save(p,save(plan('racing'))).id;
  }finally{old.close();}
  const prior=new DatabaseSync(path);
  try{prior.exec('DROP TABLE rule_trial; PRAGMA user_version=218;');}finally{prior.close();}
  const studio=openStudio(path),body=packet('racing',{events:'A C R B C'});
  try{id=studio.workflows.rules.save(p,parent,body).id;}finally{studio.close();}
  const to=join(root,'to'),backup=join(root,'archive');
  assert.equal((await backupStudio(from,backup)).schema,studioSchemaVersion);
  await restoreStudioBackup(backup,to);
  const restored=openStudio(join(to,'studio.sqlite'));
  try{
    const recovered=restored.workflows.rules.inspect(p,id);
    assert.deepEqual(recovered.saved.settings,body.settings);
    assert.equal(recovered.existing[0].value,body.facts.gates);
    assert.equal(restored.workflows.open(p,id).parent,parent);
  }finally{restored.close();}
});
