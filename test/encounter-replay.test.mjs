import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {mkdtemp,mkdir,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {initial} from '../src/encounter/rules.mjs';
import {replay,record,teams,briefAt,coaching,guardTrial,guardProof} from '../src/encounter/replay.mjs';
import {guardSweep,evaluateTrial} from '../src/encounter/qa.mjs';
import {trialForms,trialSeats} from '../src/encounter/qa-roles.mjs';
import {expectedShape} from '../src/workspace/deliverable.mjs';
import {defaultFigure} from '../src/figure/recipe.mjs';

const data={...initial,title:'Private name',warning:36,pattern:'Follow',recovery:54};
const actions=[[0,'counter'],[26,'left'],[78,'counter'],[141,'guard'],[179,'counter'],[229,'right'],[287,'counter']];
const log={rules:1,last:287,actions};
const setup=(s,p,actor=null,previous=null)=>s.encounters.save(p,{id:randomUUID(),data,actor,previous,copied:null,workflow:null,sources:[]});
const project=s=>s.createProject({title:'Private game',creator:'Studio',description:'Private notes',media:'game'});

test('input order, ignored actions, guard boundaries, final tick and replay limits',()=>{
  const scene=replay(data,log),{frames}=scene;
  assert.deepEqual(frames[0].attempts,[{key:'counter',accepted:false}]);
  assert.equal(frames[142].phase,'warning');
  assert.equal(frames[142].frame,12);
  assert.equal(frames[142].shield,11);
  assert.equal(frames[142].points,1);
  assert.match(coaching(data,frames[142]),/3 ticks \(50 ms\) early.*144–165/);
  assert.equal(frames[166].phase,'impact');
  assert.equal(frames[167].health,2);
  assert.equal(frames[179].attempts[0].accepted,false);
  assert.match(briefAt(data,scene,142,'debug'),/Guard 141.*3 ticks early.*143 Hit.*144 Guarded.*141 guard/);
  assert.equal(guardTrial(data,scene,142,143).result,'Hit');
  assert.equal(guardTrial(data,scene,142,144).result,'Guarded');
  assert.equal(guardTrial(data,scene,142,165).result,'Guarded');
  assert.throws(()=>guardTrial(data,scene,142,166));
  assert.equal(guardProof(data,scene,142).extended,false);
  assert.equal(guardProof(data,scene,0).result,'43 Dodged / 44 Guarded');
  assert.equal(guardProof(data,replay(data,{rules:1,last:3,actions:[]}),0).extended,true);
  assert.deepEqual(scene,replay(data,log));
  const exact=replay(data,{...log,actions:actions.map(([n,k])=>[n===141?144:n,k])});
  assert.equal(exact.frames[167].health,3);
  assert.equal(exact.frames[179].attempts[0].accepted,true);
  const won={rules:1,actions:[[45,'guard'],[78,'counter'],[155,'guard'],[180,'counter']],last:180};
  assert.equal(replay({...data,goal:2},won).frames.at(-1).phase,'win');
  assert.throws(()=>replay({...data,goal:2},{...won,last:181}));
  assert.throws(()=>replay({...data,goal:2},{...won,actions:[...won.actions,[180,'left']]}));
  const same=replay(data,{rules:1,last:0,actions:[[0,'right'],[0,'left']]});
  assert.deepEqual(same.frames[0].attempts.map(item=>item.accepted),[true,false]);
  for(const bad of [{last:1800},{last:-1},{last:1.2},{rules:2},{file:'audio'},{actions:[[288,'guard']]},
    {actions:[[2,'left'],[1,'right']]},{actions:[['1','left']]},{actions:[[0,'counter','extra']]},
    {actions:[[0,'text']]},{actions:Array(361).fill([1,'guard'])}]){
    assert.throws(()=>record({...log,...bad}));
  }
});

test('crew experiments run the controls independently of predictions, with no invented inputs or cross-role actions',()=>{
  const run=replay(data,log);
  assert.equal(guardSweep(data,run,26),null);
  assert.equal(guardSweep(data,run,142).help,30);
  const wide={...data,guard:30};
  assert.equal(guardSweep(wide,replay(wide,log),142).help,null);
  const opening=replay(data,{rules:1,last:0,actions:[[0,'guard']]});
  assert.equal(guardSweep(data,opening,0).help,null);
  const absent=replay(data,{rules:1,last:0,actions:[]});
  const subject='debugging-specialist';
  for(const [role,[shape,job]] of Object.entries(trialSeats)){
    assert.equal(expectedShape('debug',role,job),shape);
    assert.equal(expectedShape('debug',role,job+'!'),'piece');
    const fields=Object.fromEntries(trialForms[shape].map(([id,,,,options])=>[id,options[0]]));
    assert.equal(evaluateTrial(data,run,142,role,{shape,fields:{...fields,window:'1 second'}}),null);
    assert.equal(evaluateTrial(data,run,142,'director',{shape,fields}),null);
    const match=evaluateTrial(data,run,142,role,{shape,fields});
    const opposite=evaluateTrial(data,run,142,role,{shape,fields:{...fields,prediction:'Hit'}});
    assert.deepEqual(match.trial,opposite.trial);
    assert.notEqual(match.matched,opposite.matched);
  }
  const proposal={shape:'guardTrace',fields:Object.fromEntries(trialForms.guardTrace.map(([k,,,,opts])=>[k,opts[0]]))};
  proposal.fields.press='Recorded attempt';
  proposal.fields.check='One tick earlier';
  assert.equal(evaluateTrial(data,absent,0,subject,proposal).missing,true);
  assert.equal(evaluateTrial(data,opening,0,subject,proposal).other.early,true);
  proposal.fields.press='Final valid tick';
  proposal.fields.check='One tick later';
  assert.equal(evaluateTrial(data,run,142,subject,proposal).other.late,true);
  assert.deepEqual(run,replay(data,log));
});

test('version 189 upgrades, private logs bind to their original actor and briefs resume on a relocated host',async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'gb-replay-')),dir=join(tmp,'source'),to=join(tmp,'copy');
  const path=join(dir,'studio.sqlite'),archive=join(tmp,'archive');
  await mkdir(dir);
  let studio;
  t.after(async()=>{studio?.close();await rm(tmp,{recursive:true,force:true,maxRetries:3});});
  const older=studio=openStudio(path),p=project(older),q=project(older);
  const actor=older.actors.save(p,{id:randomUUID(),data:defaultFigure,design:null,workflow:null,previous:null}).id;
  const game=setup(older,p,actor);
  older.close();studio=null;
  const prior=new DatabaseSync(path);
  prior.exec('DROP TABLE stage_choice; DROP TABLE stage_assignment; DROP TABLE performance_scene; DROP TABLE encounter_clip; DROP TABLE encounter_focus; DROP TABLE encounter_replay; PRAGMA user_version=189;');
  prior.close();
  const s=studio=openStudio(path),id=randomUUID(),body={id,data:log};
  const save=(p,take,body)=>s.replays.save(p,take,body);
  assert.equal(save(p,game.id,body),id);
  assert.equal(save(p,game.id,body),id);
  assert.throws(()=>save(p,game.id,{...body,data:{...log,last:288}}),{status:409});
  assert.throws(()=>save(q,game.id,body),{status:404});
  assert.throws(()=>s.replays.open(q,game.id,id),{status:404});
  const newGame=setup(s,p,actor,game.id);
  assert.throws(()=>save(p,newGame.id,body),{status:409});
  assert.throws(()=>s.replays.open(p,newGame.id,id),{status:404});
  assert.deepEqual(s.replays.history(q,game.id).rows,[]);
  for(let i=0;i<10;i++)save(p,game.id,{...body,id:randomUUID()});
  const recent=s.replays.history(p,game.id);
  assert.equal(recent.rows.length,10);
  assert.equal(s.replays.history(p,game.id,recent.before).rows[0].id,id);
  const plan=(team,tick,extra)=>s.replays.prepare(p,game.id,id,{team,tick,...extra});
  assert.throws(()=>plan('debug',288),{status:400});
  assert.throws(()=>plan('unknown',142),{status:400});
  assert.throws(()=>plan('debug',142,{brief:'forged'}),{status:400});
  for(const key of Object.keys(teams)){
    const w=plan(key,142);
    assert.equal(plan(key,142),w);
    const {plan:workflow}=s.workflows.open(p,w);
    assert.equal(workflow.key,key);
    assert.match(workflow.brief,/tick 142\/287/);
    assert.doesNotMatch(workflow.brief,/Private|New performance/);
    assert.equal(s.workflows.details(p,w).threads.length,0);
    assert.equal(s.replays.focus(q,w),null);
    assert.equal(s.replays.focus(p,w).tick,142);
  }
  const debug=plan('debug',142);
  s.close();studio=null;
  await backupStudio(dir,archive);
  await restoreStudioBackup(archive,to);
  const copy=studio=openStudio(join(to,'studio.sqlite'));
  const saved=copy.replays.open(p,game.id,id);
  assert.equal(saved.game.actor,actor);
  assert.equal(saved.game.version,1);
  assert.deepEqual(saved.data,log);
  assert.equal(copy.replays.focus(p,debug).run,id);
  assert.equal(saved.reviews.length,5);
});

test('long late rounds retain the computed guard proof, latest input and full request',()=>{
  const config={...data,pattern:'Alternate',guard:10,warning:96,recovery:90,impact:18};
  const actions=Array.from({length:7},(_,i)=>[119+204*i,'guard']);
  actions.push([1458,'guard'],[1459,'counter'],[1459,'counter'],[1460,'counter']);
  const run=replay(config,{rules:1,last:1482,actions});
  for(const team in teams){
    const text=briefAt(config,run,1482,team);
    assert.ok(text.length<=420);
    assert.match(text,/Window 1544–1553.*1460 counter ignored/);
    assert.ok(text.endsWith(teams[team][1]));
  }
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('phone creator records, isolates a miss, tries adjacent ticks and returns from a QA workflow',
  {skip:!browser,timeout:65000},async t=>{
  const s=openStudio(':memory:'),p=project(s),q=project(s),key=randomUUID();
  const game=setup(s,p);
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();s.close();});
  const origin='http://127.0.0.1:'+server.address().port,base=origin+'/studio/projects/'+p;
  const path=base+'/encounters/'+game.id;
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const cookie=login.headers.get('set-cookie').split(';')[0],[name,value]=cookie.split('=');
  const post=(url,data,from=origin)=>fetch(url,{method:'POST',redirect:'manual',headers:{origin:from,cookie,accept:'application/json'},
    body:new URLSearchParams({data:JSON.stringify(data)})});
  const payload={id:randomUUID(),data:log};
  assert.equal((await post(path+'/runs',payload,'https://example.org')).status,403);
  assert.equal((await post(path.replace(p,q)+'/runs',payload)).status,404);
  assert.equal((await post(path+'/runs',{...payload,video:'no'})).status,400);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.context().addCookies([{url:origin,name,value}]);
  page.setDefaultTimeout(18000);
  const at=k=>page.locator('[data-ec-'+k+']'),el=k=>page.locator('[data-er-'+k+']');
  await page.goto(path);
  await at('title').fill('Changed');
  assert.equal(await at('record').isVisible(),false);
  await at('title').fill(data.title);
  await at('record').tap();
  await at('discard').tap();
  assert.equal(s.replays.history(p,game.id).rows.length,0);
  await page.evaluate(({last,actions})=>{
    const click=key=>document.querySelector('[data-ec-'+key+']').click();
    click('record');click('start');
    for(let i=0;i<=last;i++){
      if(i)click('step');
      for(const [tick,key] of actions)if(tick===i)click('play="'+key+'"');
    }
  },log);
  assert.equal(await at('reset').isDisabled(),true);
  await at('keep-run').tap();
  await page.locator('[data-replay]:not([inert])').waitFor();
  const url=page.url();
  const [item]=s.replays.history(p,game.id).rows;
  assert.deepEqual(s.replays.open(p,game.id,item.id).data,log);
  await el('cue="141"').tap();
  await el('step').tap();
  assert.equal(await el('time').inputValue(),'142');
  assert.match(await el('coach').textContent(),/50 ms/);
  await el('trial').locator('summary').tap();
  await el('earlier').tap();
  assert.match(await el('outcome').textContent(),/Hit/);
  await el('first').tap();
  assert.match(await el('outcome').textContent(),/Guarded/);
  const [image]=await Promise.all([page.waitForEvent('download'),el('image').tap()]);
  const frame=await readFile(await image.path());
  assert.deepEqual([frame.readUInt32BE(16),frame.readUInt32BE(20)],[960,600]);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await el('team').selectOption('debug');
  const brief=await el('brief').innerText();
  await el('prepare').tap();
  await page.waitForURL(base+'/workspace/*');
  const id=page.url().split('/').at(-1);
  assert.equal(s.workflows.open(p,id).plan.brief,brief);
  assert.equal((await (await post(url+'/brief',{team:'debug',tick:142})).json()).id,id);
  await page.getByRole('link',{name:/Try another tick/}).tap();
  await page.waitForURL(url+'?tick=142#guard-trial');
  await el('guard').waitFor();
  assert.equal(await el('time').inputValue(),'142');
  assert.equal(await el('guard').inputValue(),'144');
  assert.deepEqual(errors,[]);
});
