import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {buffer} from 'node:stream/consumers';
import yauzl from 'yauzl';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {createWebBuilds} from '../src/web-build.mjs';
import {pathToFileURL} from 'node:url';
import {replayEvidence} from '../src/rule-lab/evidence.mjs';
import {summary} from '../src/rule-lab/summary.mjs';
import {challenge} from '../src/rule-lab/starter.mjs';
import {player} from '../src/rule-lab/play.mjs';
import {offlineRules} from '../src/rule-lab/play-route.mjs';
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


test('a first game saves exactly one private trial and the matching specialist brief',async t=>{
  const {s,p,q,path,send}=await host(t);
  const book=s.workflows;
  for(const {key,role} of genreTeams){
    const url=path+'challenge?genre='+key;
    const {game}=challenge(key);
    const input={fields:JSON.stringify(game.settings),request:randomUUID()};
    assert.equal((await send(url)).status,200);
    assert.equal((await send(url,{...input,fields:JSON.stringify({...game.settings,brief:'unapproved'})})).status,400);
    const result=await send(url,input);
    assert.equal(result.status,303);
    const here=result.headers.get('location');
    assert.equal((await send(url,input)).headers.get('location'),here);
    const id=here.split('/').at(-2);
    assert.deepEqual(book.ruleGames.open(p,id).game,game);
    const prompt=s.projectActivity(p).prompt;
    assert.equal(prompt.path,'/workspace/'+id+'/play-rules');
    assert.equal(prompt.coach,'play_'+key);
    const {projectCoach}=await import('../src/floor/coach.mjs');
    const lesson=projectCoach(prompt.coach);
    assert.ok(prompt.note.startsWith(lesson.hint)&&lesson.question.endsWith(lesson.hint));
    assert.ok(lesson.hint.includes({squad:'Recall',puzzle:'Undo',tactics:'Change plan',
      survival:'Keep supplies',runmap:'Reload',racing:'Return to track'}[key]));
    assert.equal(s.projectActivity(q).prompt,undefined);
    assert.throws(()=>book.ruleGames.open(q,id));
    const info=book.rules.inspect(p,id);
    assert.equal(info.role,role);
    assert.equal(info.saved.solution,false);
    assert.ok(info.existing.length&&!info.existing.some(row=>row.key==='solution'));
    assert.equal(book.open(p,id).parent,null);
    if(key==='racing')assert.equal((await send(url,{...input,fields:'{"gates":5}'})).status,409);
  }
  assert.equal(book.history(p).items.length,6);
  assert.equal((await send(path+'challenge?genre=__proto__')).status,400);
  assert.equal((await send(path+'challenge?genre=puzzle&genre=racing')).status,400);
});

test('tune the game on a phone, keep a playable draft through errors and reopen it in Rule lab',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:45000},async t=>{
  const {s,p,path,cookie,origin}=await host(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:740},hasTouch:true});
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name,value}]);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+path+'challenge?genre=racing');
  const save=page.locator('[data-rp-save] button'),apply=page.locator('[data-rp-adjust] [type=submit]');
  const press=()=>page.locator('[data-move=A]').tap();
  await press();
  await page.locator('[name=gates]').fill('2');
  assert.ok(await save.isDisabled());
  await apply.tap();
  assert.equal(await page.locator('[data-rp=measure]').innerText(),'0 / 2 gates');
  await press();
  await page.locator('[data-move=B]').tap();
  assert.equal(await page.locator('[data-status=won]').count(),1);
  await page.locator('nav details summary').tap();
  await page.locator('nav [href$="genre=puzzle"]').tap();
  await page.locator('[name=target]').fill('000');
  await apply.tap();
  assert.match(await page.locator('[data-rp-feedback]').innerText(),/solvable/);
  assert.ok(await save.isDisabled());
  await press();
  await page.locator('[name=target]').fill('110');
  await apply.tap();
  await press();
  assert.equal(await page.locator('[data-status=won]').count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(s.workflows.history(p).items.length,0);
  await save.tap();
  await page.waitForURL(/\/play-rules$/u);
  await press();
  assert.equal(await page.locator('[data-status=won]').count(),1);
  await page.getByText('Change rules',{exact:true}).tap();
  await page.locator('[data-rl="shell"]:enabled').waitFor();
  assert.equal(await page.locator('[data-rl-input=target]').inputValue(),'110');
  assert.equal(s.workflows.history(p).items.length,1);
  assert.deepEqual(errors,[]);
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

test('only the puzzle setup and measurements can go to a comparison crew',async t=>{
  const {s,p,path,send}=await host(t);
  const id=s.workflows.save(p,save(plan('puzzle'))).id;
  const original=play('puzzle'),A=original.settings;
  const preview=(B,extra={})=>send(path+id+'/rules',{data:JSON.stringify({kind:'study-preview',pair:{A,B},...extra})});
  assert.equal((await preview({...A,attempt:original.proof})).status,400);
  assert.equal((await preview({...A,target:'100'},{solution:true})).status,400);
  const pair={A,B:{...A,target:'100',attempt:original.proof}};
  const res=await preview(pair.B);
  assert.equal(res.status,200);
  const {rows,question,selected:people}=await res.json();
  assert.deepEqual(rows.map(row=>row.name),['target','measurement']);
  const options={type:'compare',optionA:rows[0].A,optionB:rows[0].B};
  const body={request:randomUUID(),kind:'study-crew',pair,options,question,people,selected:['target']};
  const post=input=>send(path+id+'/rules',{data:JSON.stringify(input)});
  assert.equal((await post({...body,selected:['attempt']})).status,400);
  const {id:crew}=await (await post(body)).json();
  assert.equal(s.workflows.comparisons.open(p,id,'rules',crew).pair.B.attempt,original.proof);
  const url=path+id+'/rules?pair='+crew;
  assert.equal((await send(url)).status,200);
  assert.equal((await send(url+'&pair='+crew)).status,400);
  assert.equal((await send(url+'&extra=x')).status,400);
  assert.equal((await send(url,{data:JSON.stringify(body)})).status,400);
});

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

function playVersion(s,p,topic,patch={}){
  const w=s.workflows;
  const parent=w.save(p,save(plan(topic))).id;
  return w.rules.save(p,parent,packet(topic,patch)).id;
}

test('the Canvas playtest follows all six saved rule games, including a solo designer, without sharing a solution',t=>{
  const s=openStudio(':memory:'),p=project(s,'game');
  t.after(()=>s.close());
  for(const {key,role} of genreTeams){
    const parent=s.workflows.save(p,save(plan(key,key==='puzzle'))).id;
    const id=s.workflows.rules.save(p,parent,packet(key,{},false)).id;
    assert.equal(s.projectActivity(p).prompt.coach,'play_'+key);
    const rid=s.workflows.ruleGames.build(p,id,key,{files:[]});
    const crew=s.missions.revisionCrew.resolve(p,rid,'web');
    assert.ok(crew?.playtest,key);
    assert.equal(crew.roles[0],role);
    assert.ok(!JSON.stringify(crew).includes('A private beat'));
    assert.ok(!JSON.stringify(crew).includes('A C'));
  }
});

test('two attempts keep the same step where possible and never carry solution consent across a switch',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {s,p,path,origin,cookie}=await host(t);
  const id=s.workflows.save(p,save(plan('puzzle'))).id;
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage();
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name,value}]);
  page.on('dialog',d=>d.accept());
  await page.goto(origin+path+id+'/rules');
  const get=k=>page.locator('[data-rl="'+k+'"]'),pair=k=>page.locator('[data-vr="'+k+'"]');
  const attempt=page.locator('[data-rl-input=attempt]');
  await attempt.fill('A');
  await pair('start').click();
  await attempt.fill('B C A');
  await page.locator('[data-screen=both]').click();
  const view=page.locator('.rl-matched');
  assert.equal(await view.getAttribute('data-editing'),'B');
  assert.match(await view.locator('[data-screen-title=A]').textContent(),/last step/);
  assert.equal(await view.locator('[data-shadow] button:enabled').count(),0);
  assert.ok(await page.locator('[data-screen=first]').isHidden());
  await get('share').check();
  await get('answer').locator('summary').click();
  assert.equal(await get('position').inputValue(),'3');
  await pair('A').click();
  assert.equal(await attempt.inputValue(),'A');
  assert.equal(await view.getAttribute('data-editing'),'A');
  assert.equal(await view.locator('[data-screen-side=A] [data-rl=demo]').count(),1);
  assert.equal(await get('position').inputValue(),'1');
  assert.equal(await get('share').isChecked(),false);
  assert.equal(await get('answer').evaluate(n=>n.open),false);
  await pair('B').click();
  assert.equal(await get('position').inputValue(),'1');
  assert.equal(await attempt.inputValue(),'B C A');
  assert.equal(await get('save').isDisabled(),true);
  await get('single').check();
  await get('save').click();
  await page.waitForURL(u=>!u.pathname.endsWith('/rules'));
  const child=new URL(page.url()).pathname.split('/').at(-1);
  assert.equal(s.workflows.rules.inspect(p,child).saved.settings.attempt,'B C A');
});

test('playing all six private rules uses the saved parameters, never an earlier attempt',t=>{
  const s=openStudio(':memory:'),p=project(s,'game'),q=project(s,'game');
  t.after(()=>s.close());
  function game(key,patch={}){
    const id=playVersion(s,p,key,patch);
    assert.throws(()=>s.workflows.ruleGames.open(q,id));
    const {game}=s.workflows.ruleGames.open(p,id);
    assert.deepEqual(Object.keys(game),['key','settings']);
    for(const hidden of ['brief','attempt','events','solution','facts','locks','inputs','connections']){
      assert.ok(!Object.hasOwn(game.settings,hidden));
    }
    return player(game);
  }
  const lights=game('puzzle',{attempt:'A B C'});
  assert.equal(lights(['A','C']).signal,'won');
  assert.equal(lights(['A','C','undo']).value,'110');
  assert.throws(()=>lights(['A','C','B']));
  assert.throws(()=>lights(['undo']));
  assert.throws(()=>lights(Array(129).fill('A')));
  const board=game('tactics');
  assert.equal(board(['C1','confirm']).signal,'lost');
  assert.equal(board(['C2','confirm']).signal,'won');
  assert.throws(()=>game('tactics',{budget:2})(['C2','confirm']));
  const order=game('squad',{units:3,crossed:1,lanes:1,recall:3,delay:0});
  assert.equal(order(['advance','advance']).signal,'lost');
  assert.deepEqual(order(['advance','recall-3','advance']).past,[1,2]);
  const trip=game('survival');
  assert.equal(trip(['buy','go','go','go']).signal,'lost');
  assert.equal(trip(['save','go','go','go']).signal,'won');
  assert.equal(game('survival',{costs:'-2 1 1'})(['buy','go','go','go']).amount,2);
  const rooms=game('runmap');
  const moves=['go','resume','go','go','claim','go','unlock','go','go','go','restart'];
  const next=rooms(moves);
  assert.equal(next.signal,'won');
  assert.deepEqual(next.pack,['Route badge']);
  assert.deepEqual(rooms(['go','go','go','skip','go','unlock']).pack,['Route badge']);
  const laps=game('racing');
  assert.equal(laps(['A','C','reset']).progress.index,1);
  assert.throws(()=>laps(['A','C','B']));
  assert.equal(laps(['A','gear','B','reset','B','C']).signal,'won');
  assert.equal(laps(['A','gear','B','reset','B','C']).progress.resets,1);
});

test('the download and private Canvas build agree, with local controls, a continuing race and no draft data',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:90000},async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-checked-race-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const webBuilds=createWebBuilds({storageDirectory:join(root,'builds')});
  const {s,p,q,send,cookie,path,origin}=await host(t,{webBuilds});
  const id=playVersion(s,p,'racing',{events:'A -C R R B'});
  const base=path+id;
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:320,height:740},hasTouch:true});
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name,value}]);
  const faults=[];
  page.on('pageerror',e=>faults.push(e.message));
  page.on('console',m=>{if(m.type()==='error')faults.push(m.text());});
  const rp=name=>page.locator('[data-rp="'+name+'"]');
  const move=action=>page.locator('[data-move="'+action+'"]').tap();
  async function lap(){
    await move('A');
    await move('gear');
    await move('C');
    await page.waitForFunction(()=>parseFloat(document.querySelector('[data-rp=clock]').textContent)>0);
    const elapsed=parseFloat(await rp('clock').innerText());
    await move('reset');
    assert.ok(parseFloat(await rp('clock').innerText())>=elapsed);
    assert.match(await rp('measure').innerText(),/1 \/ 3/);
    assert.match(await rp('steps').textContent(),/Return before B/);
    await move('B');await move('C');
    assert.match(await rp('heading').innerText(),/Lap complete/);
    assert.match(await rp('line').innerText(),/1 reset/);
    await rp('reset').tap();
    assert.equal(await rp('clock').innerText(),'0.0 s');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  await page.goto(origin+base+'/play-rules');
  await lap();
  const label='Private lap';
  await page.locator('[name=label]').fill(label);
  await page.locator('form[action$=rules-build] button').tap();
  await page.locator('.rp-deliver a[href*="canvas?revision="]').waitFor();
  const revision=s.workflows.ruleGames.built(p,id);
  const {build}=s.revisionWebBuild(p,revision);
  await webBuilds.verify(build);
  assert.equal((await send(base+'/rules-build',{label})).status,303);
  assert.equal((await send(base+'/rules-build',{label:'Duplicate'})).status,409);
  assert.notEqual((await send(base+'/rules-build',{label},'https://other.invalid')).status,303);
  assert.notEqual((await send(base.replace(p,q)+'/rules.html')).status,200);
  assert.notEqual((await send(base+'/rules.html?extra=1')).status,200);
  const response=await send(base+'/rules.html');
  assert.match(response.headers.get('content-disposition'),/^attachment/);
  const html=await response.text();
  for(const needle of [p,id,'A private beat','A -C R R B',label])assert.ok(!html.includes(needle));
  await webBuilds.withVerifiedAsset(build,build.files[0],async handle=>assert.ok((await handle.readFile('utf8'))===html));
  assert.equal(await page.locator('.rp-deliver a[href$="rules.zip"]').getAttribute('href'),base+'/rules.zip');
  assert.notEqual((await send(base.replace(p,q)+'/rules.zip')).status,200);
  assert.notEqual((await send(base+'/rules.zip?extra=1')).status,200);
  assert.equal((await send(base+'/rules.zip',{})).status,405);
  const kit=await send(base+'/rules.zip');
  assert.equal(kit.status,200);
  assert.match(kit.headers.get('cache-control'),/no-store/);
  assert.match(kit.headers.get('content-disposition'),/^attachment; filename="GameBrain-racing.zip"$/);
  const archive=await yauzl.fromBufferPromise(Buffer.from(await kit.arrayBuffer()),{strictFileNames:true});
  const contents={};
  try{
    for await(const entry of archive.eachEntry()){
      const data=(await buffer(await archive.openReadStreamPromise(entry))).toString();
      for(const needle of [p,id,'A private beat','A -C R R B',label])assert.ok(!data.includes(needle));
      contents[entry.fileName]=data;
    }
  }finally{archive.close();}
  assert.equal(contents['index.html'],html);
  assert.deepEqual(JSON.parse(contents['godot/rules.json']),{key:'racing',settings:{gates:3}});
  assert.match(contents['godot/project.godot'],/config\/name="Overpass"/);
  const file=join(root,'challenge.html');
  await writeFile(file,html);
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(file).href);
  await lap();
  assert.deepEqual(faults,[]);
  assert.equal(s.workflows.details(p,id).threads.length,0);
});

function reviewPacket(s,p,source,recipient,events,question='What happened to the last move?'){
  const {game,briefLimit,options}=s.workflows.playReviews.offer(p,source);
  const brief=summary(game,player(game)(events),events,question,briefLimit).brief;
  const option=options.find(o=>o.id===recipient);
  const fixed=replayEvidence(game,player(game)(events),events,option,brief);
  assert.ok(fixed.length);
  return {request:randomUUID(),brief,recipient,events,question,fixed};
}

test('each game can pass a selected moment to a specialist or a connected team without running it',t=>{
  const s=openStudio(':memory:'),p=project(s,'game'),q=project(s,'game'),w=s.workflows;
  t.after(()=>s.close());
  const moves={puzzle:['A','C','undo'],tactics:['C1','confirm'],racing:['A','gear','B','reset'],
    survival:['buy','go','go','go'],squad:['advance','recall-4'],runmap:['go','resume']};
  for(const [topic,events] of Object.entries(moves)){
    const source=playVersion(s,p,topic);
    const {options}=w.playReviews.offer(p,source);
    assert.equal(options.filter(t=>t.crew).length,3);
    for(const option of options){
      const body=reviewPacket(s,p,source,option.id,events);
      const made=w.playReviews.assign(p,source,body);
      assert.deepEqual(w.playReviews.assign(p,source,body),made);
      const item=w.open(p,made.id),review=w.playReviews.inspect(p,made.id);
      assert.equal(item.plan.brief,body.brief);
      assert.deepEqual(item.plan.locks.map(r=>[r.role,r.key,r.value]),body.fixed);
      assert.throws(()=>w.playReviews.assign(p,source,{...body,request:randomUUID(),fixed:[['role','a','forged']]}),{status:409});
      assert.throws(()=>w.playReviews.assign(p,source,{...body,fixed:[]}),{status:409});
      assert.equal(!!item.plan.sequence,!!option.crew);
      assert.doesNotMatch(item.plan.brief,/A private beat/);
      assert.equal(review.source,source);
      assert.deepEqual(review.events,events);
      assert.equal(w.details(p,made.id).threads.length,0);
      assert.throws(()=>w.playReviews.inspect(q,made.id));
      assert.throws(()=>w.playReviews.assign(q,source,body));
      assert.throws(()=>w.playReviews.assign(p,source,{...body,brief:'A different outcome'}),{status:409});
      assert.throws(()=>w.playReviews.assign(p,source,{...body,recipient:'nobody'}));
      assert.throws(()=>w.playReviews.assign(p,source,{...body,events:['invented']}));
    }
    assert.equal(w.playReviews.offer(p,source).recent.length,6);
  }
  const a=playVersion(s,p,'puzzle'),b=playVersion(s,p,'puzzle');
  const body=reviewPacket(s,p,a,'debug',Array(128).fill('A'),'What happens if I press it twice?');
  assert.match(body.brief,/Last \d+ of 128/);
  const result=w.playReviews.assign(p,a,body);
  assert.equal(w.playReviews.inspect(p,result.id).events.length,128);
  assert.throws(()=>w.playReviews.assign(p,a,{...body,events:[...body.events,'A']}));
  assert.throws(()=>w.playReviews.assign(p,a,{...body,recipient:'teach'}),{status:409});
  assert.throws(()=>w.playReviews.assign(p,b,body),{status:409});
  assert.throws(()=>w.playReviews.assign(p,a,{...body,events:[],brief:'',question:'\u0000'}));
});

test('a pinned move can be shared without the ending, even after play continues and a save is interrupted',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:60000},async t=>{
  const {s,p,send,cookie,path,origin}=await host(t);
  const source=playVersion(s,p,'puzzle'),url=path+source;
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:320,height:740},hasTouch:true});
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name,value}]);
  const move=action=>page.locator('[data-move="'+action+'"]').tap();
  const field=k=>page.locator('[data-rn="'+k+'"]');
  const home=origin+'/studio/projects/'+p;
  const next=page.locator('.pj-action');
  await page.goto(home);
  assert.match(await next.innerText(),/Puzzle Designer/i);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await next.getByRole('link',{name:'Play the challenge'}).tap();
  await page.waitForURL(origin+url+'/play-rules');
  await move('A');
  await move('C');
  await page.locator('[data-rp=undo]').tap();
  await field('pin').tap();
  await move('B');
  assert.match(await field('latest').innerText(),/changed/);
  await field('prev').tap();
  await field('prev').tap();
  await field('question').fill('How can we teach the first press?');
  await field('recipient').selectOption('teach');
  const brief=await field('brief').innerText();
  assert.match(brief,/Moves · A\./);
  assert.doesNotMatch(brief,/→ C|undo/);
  let first,held;
  await page.route('**/play-review',async route=>{
    const data=new URLSearchParams(route.request().postData()).get('data');
    if(first){
      assert.equal(first,data);
      return route.continue();
    }
    first=data;
    assert.ok(await page.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true}))));
    const result=await route.fetch();
    held=await result.json();
    await route.abort();
  });
  await field('save').tap();
  await page.getByText(/Could not confirm/).waitFor();
  await field('save').tap();
  await page.waitForURL(origin+path+held.id);
  assert.equal(await page.locator('.rn-assignment a').getAttribute('href'),path+held.id+'/play-replay');
  await page.goto(home);
  assert.ok(!(await next.innerText()).includes(brief));
  await next.getByRole('link',{name:'Replay the move'}).tap();
  await page.waitForURL(origin+path+held.id+'/play-replay');
  assert.equal(await field('brief').innerText(),brief);
  await page.waitForFunction(()=>document.querySelector('[data-rn=count]')?.textContent==='1 / 1');
  assert.equal(await field('count').innerText(),'1 / 1');
  await field('prev').tap();
  assert.match(await field('observation').innerText(),/000/);
  await field('next').tap();
  assert.match(await field('observation').innerText(),/110/);
  assert.deepEqual(s.workflows.playReviews.inspect(p,held.id).events,['A']);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.notEqual((await send(url+'/play-review',{data:first},'https://elsewhere.invalid')).status,201);
  assert.notEqual((await send(path+held.id+'/play-replay?alter=1')).status,200);
  const html=await (await send(url+'/rules.html')).text();
  assert.ok(!html.includes(brief)&&!html.includes('play-review'));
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
  try{prior.exec('DROP TABLE rule_review; DROP TABLE rule_game; DROP TABLE rule_trial; PRAGMA user_version=218;');}finally{prior.close();}
  const studio=openStudio(path),body=packet('racing',{events:'A C R B C'});
  const builds=createWebBuilds({storageDirectory:join(from,'web-builds')});
  let revision,review;
  try{
    id=studio.workflows.rules.save(p,parent,body).id;
    const games=studio.workflows.ruleGames;
    const request=reviewPacket(studio,p,id,'debug',['A','C','reset']);
    review=studio.workflows.playReviews.assign(p,id,request).id;
    const content=Buffer.from(await offlineRules(games.open(p,id)));
    revision=await builds.assemble([{path:'index.html',content}],build=>games.build(p,id,'Race',build));
  }finally{studio.close();}
  const to=join(root,'to'),backup=join(root,'archive');
  assert.equal((await backupStudio(from,backup)).schema,studioSchemaVersion);
  await restoreStudioBackup(backup,to);
  const restored=openStudio(join(to,'studio.sqlite'));
  try{
    const recovered=restored.workflows.rules.inspect(p,id);
    assert.deepEqual(recovered.saved.settings,body.settings);
    assert.equal(recovered.existing[0].value,body.facts.gates);
    assert.equal(restored.workflows.open(p,id).parent,parent);
    assert.equal(restored.workflows.ruleGames.built(p,id),revision);
    const kept=restored.workflows.playReviews.inspect(p,review);
    assert.deepEqual(kept.events,['A','C','reset']);
    assert.equal(kept.source,id);
    const {build}=restored.revisionWebBuild(p,revision);
    await createWebBuilds({storageDirectory:join(to,'web-builds')}).verify(build);
  }finally{restored.close();}
});
