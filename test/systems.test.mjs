import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,mkdir,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import {act,readRules,met,start,replay,resize} from '../src/systems/rules.mjs';
import {starter} from '../src/systems/starters.mjs';
import {chargeTrade} from '../src/systems/loops.mjs';
import {balanceBrief} from '../src/systems/rebalance.mjs';
import {changes,followRun,compareRequest} from '../src/systems/changes.mjs';
import {explore} from '../src/systems/search.mjs';

const create=(s,media='game')=>s.createProject({title:'Play lab',creator:'Studio',media,description:'Private'});
function crew(s,p,key='systems'){
  const {lead,jobs,goal,test}=workflows.get(key);
  return s.workflows.save(p,{plan:{key,lead,jobs,goal,test,brief:'A private request.'},request:randomUUID(),parent:null}).id;
}

test('costs, gates, overflows and replayed inputs cannot partially mutate player state',()=>{
  const rules=starter('craft');
  const original=start(rules);
  assert.ok(act(rules,original,2).error);
  const one=act(rules,original,1);
  assert.deepEqual(one,{turn:1,xp:5,items:[0,1,0]});
  assert.ok(act(rules,one,1).error);
  assert.ok(act(rules,one,0,0).error);
  assert.ok(act(rules,one,2).error);
  assert.ok(act(rules,one,-1).error);
  const full=replay(rules,[1,0,0,0,0]).at(-1);
  assert.match(act(rules,full,3).error,/room/);
  assert.deepEqual(full.items,[8,1,0]);
  assert.deepEqual(original,start(rules));
  assert.throws(()=>replay(rules,[1,1]));
  assert.throws(()=>replay(rules,[1,'0']));
  assert.throws(()=>replay(rules,[1,0,1,2,0]));
  assert.equal(met(rules.goal,replay(rules,[1,0,1,2]).at(-1)),true);
});

test('route search distinguishes a shortest path, a losing purchase, a loop, impossible and limited searches',()=>{
  for(const key of ['craft','trade','train','blank']){
    const rules=starter(key),proof=explore(rules);
    assert.equal(proof.partial,false);
    assert.ok(met(rules.goal,replay(rules,proof.route).at(-1)));
    if(key==='trade')assert.deepEqual(proof.trap,[1]);
    else assert.equal(proof.trap,null);
  }
  const trade=starter('trade');
  trade.moves[2].gain[0]=3;
  assert.equal(explore(trade).trap,null);
  const rules=starter('craft');
  assert.equal(explore(rules).route.length,4);
  assert.equal(explore(rules,{limit:3}).partial,true);
  assert.equal(explore(rules,{depth:2}).trap,null);
  rules.moves[2].pay[1]=4;
  rules.moves[1].gain[1]=0;
  const unavailable=explore(rules);
  assert.equal(unavailable.partial,false);
  assert.equal(unavailable.route,null);
  const first=starter('blank');
  first.stock[0].initial=1;
  assert.deepEqual(explore(first).route,[]);
});

test('XP gains need a legal inventory and the proposed return change is data only',()=>{
  const craft=starter('craft');
  assert.equal(explore(craft).loop,null);
  craft.moves[3].gain[0]=2;
  assert.equal(explore(craft,{depth:1}).loop,null);
  const report=explore(craft);
  const {entry,steps,gain,xp}=report.loop;
  assert.deepEqual({entry,steps,gain,xp},{entry:[],steps:[1,3],gain:[0,0,0],xp:5});
  assert.match(balanceBrief(craft,report),/5 XP without losing any items/);
  const fix=chargeTrade(craft,report.loop);
  assert.deepEqual(fix,{index:3,resource:0,value:1});
  assert.equal(craft.moves[3].gain[0],2);
  craft.stock[0].initial=0;
  craft.moves[3].gain[0]=4;
  const earned=explore(craft).loop;
  assert.deepEqual(earned.entry,[0]);
  assert.deepEqual(earned.gain,[2,0,0]);
  assert.deepEqual(chargeTrade(craft,earned),fix);
  craft.moves[1].gate=88;
  assert.equal(explore(craft).loop,null);
  craft.moves[0].xp=1;
  craft.moves[0].gain[0]=0;
  const first=explore(craft).loop;
  assert.deepEqual(first.steps,[0]);
  assert.equal(chargeTrade(craft,first),null);
  const market=starter('trade');
  assert.match(balanceBrief(market,explore(market)),/blocks the goal/);
  const known=balanceBrief(craft,{route:Array(100).fill(0),trap:null,partial:true});
  assert.ok(known.length<=420);
  assert.match(known,/Known path/);
});

test('replay maps named actions across reordering, a missing step, early completion and a blocked action',()=>{
  const rules=starter('craft'),data={rules,steps:[1,0,1,2]};
  const model=structuredClone(rules);
  model.moves.reverse();
  const ok=followRun(data,model);
  assert.deepEqual(ok,{path:[2,3,2,1],won:true,reason:null});
  assert.deepEqual(changes(rules,model),[]);
  model.moves[3].name='Collect';
  assert.match(followRun(data,model).reason,/No action named Gather/);
  model.moves[3].name='Gather';
  model.moves[2].pay[0]=3;
  assert.equal(changes(rules,model).length,1);
  assert.match(followRun(data,model).reason,/Need 1 more Ore/);
  model.goal.items=[2,0,0];
  assert.deepEqual(followRun(data,model).path,[]);
  assert.equal(followRun(data,model).won,true);
  const msg=compareRequest(explore(rules),explore(model),followRun(data,model),'6');
  assert.match(msg,/shortest path of 6 turns/);
  assert.match(msg,/Earlier game · 4 turns. Active draft · 0 turns/);
});

test('invalid rule files cannot change resource identity, bypass stock limits or evaluate code',()=>{
  const base=starter('craft');
  for(const change of [
    r=>r.moves[0].pay.push(0),r=>r.stock[0].cap=0,r=>r.stock[0].initial=12,r=>r.title='',
    r=>r.moves[1].name=' Gather ',r=>r.stock[1].name='ＯＲＥ',r=>r.moves[0].gain[0]=1.1,
    r=>r.moves[0].pay[1]=-1,r=>r.moves[0].xp=10000,r=>r.moves[0].gate='4',
    r=>r.moves[0].script='do something',r=>r.goal.items[2]=4,r=>r.goal.items[2]=0,r=>r.moves=[]
  ]){
    const copy=structuredClone(base);change(copy);assert.throws(()=>readRules(copy));
  }
  assert.deepEqual(resize(resize(base),3),base);
  const shorter=resize(base,1);
  assert.deepEqual(shorter.goal.items,[0,1]);
  assert.deepEqual(shorter.moves[2].gain,[0,1]);
});

test('a prior studio upgrades and restores exact game rules, crew, version history and chosen turns',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-systems-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const from=join(root,'original'),archive=join(root,'backup'),to=join(root,'moved'),file=join(from,'studio.sqlite');
  await mkdir(join(from,'library'),{recursive:true});
  const original=openStudio(file),p=create(original),q=create(original,'film');
  const workflow=crew(original,p),other=crew(original,q),wrong=crew(original,p,'design');
  original.close();
  const db=new DatabaseSync(file);
  db.exec('DROP TABLE system_movie; DROP TABLE system_reel; DROP TABLE system_build; DROP TABLE system_origin; DROP TABLE system_version; PRAGMA user_version=177;');db.close();
  const s=openStudio(file),book=s.systems;
  const request={id:randomUUID(),previous:null,workflow,rules:starter('craft'),steps:[1,0]};
  const one=book.save(p,request);
  const two=book.save(p,{...request,id:randomUUID(),previous:one.id,steps:[1,0,1,2]});
  assert.equal(two.version,2);
  assert.equal(two.reached,1);
  assert.equal(book.save(p,request).latest,two.id);
  assert.equal(book.view(p,two.id,null).crew.id,workflow);
  assert.equal(book.recent(p,workflow).length,2);
  for(const change of [{steps:[2]},{workflow:other},{workflow:wrong},{previous:one.id},{rules:{}}]){
    assert.throws(()=>book.save(p,{...request,id:randomUUID(),...change}));
  }
  assert.throws(()=>book.save(p,{...request,steps:[1]}),{status:409});
  assert.throws(()=>book.open(q,one.id),{status:404});
  assert.throws(()=>book.save(q,{...request,workflow:other,id:randomUUID(),previous:two.id}),{status:404});
  s.close();
  assert.equal((await backupStudio(from,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,to);
  const copy=openStudio(join(to,'studio.sqlite'));
  try{
    assert.deepEqual(copy.systems.open(p,two.id),two);
    assert.equal(copy.systems.open(p,two.previous).reached,0);
    assert.equal(copy.systems.history(q).rows.length,0);
  }finally{copy.close();}
});

async function visit(t,s,p,id){
  const {chromium}=await import('playwright-core');
  const key=randomUUID();
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false,
    runner:{validateTask(){},localTextConfigured:true}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},acceptDownloads:true});
  page.setDefaultTimeout(5000);
  await page.context().addCookies([{name,value,url:origin}]);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/studio/projects/'+p+'/workspace/'+id);
  return {page,errors};
}


test('a creator replays an XP exchange, saves a private follow-up and stages one reversible change',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:22000},async t=>{
  const s=openStudio(':memory:'),p=create(s),workflow=crew(s,p);
  t.after(()=>s.close());
  const rules=starter('craft');
  rules.moves[3].gain[0]=2;
  const item=s.systems.save(p,{id:randomUUID(),rules,steps:[],workflow,previous:null});
  const {page,errors}=await visit(t,s,p,workflow);
  await page.getByRole('link',{name:/Workshop · v1/}).click();
  const at=name=>page.locator('[data-sy="'+name+'"]');
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  await at('check').click();
  await click('Try this exchange');
  await at('step').click();await at('step').click();
  assert.match(await at('last').textContent(),/Earned 5 XP/);
  await click('Rebalance with a crew');
  const brief=await at('team-brief').inputValue();
  assert.match(brief,/Refine → Recycle/);
  assert.doesNotMatch(brief,/private request/i);
  await at('team-brief').fill(brief+' Keep the current goal.');
  await click('Save crew request');
  await at('team-link').waitFor();
  const id=(await at('team-link').getAttribute('href')).split('/').at(-1);
  const copy=s.workflows.details(p,id);
  assert.equal(copy.entry.parent,workflow);
  assert.match(copy.entry.plan.brief,/Keep the current goal/);
  assert.equal(copy.entry.plan.jobs.length,4);
  assert.deepEqual(copy.threads,[]);
  await at('team').getByText('Close').click();
  await click('Preview lower return');
  const change=page.getByLabel('Receive · Ore');
  assert.equal(await change.inputValue(),'1');
  assert.equal(await at('apply').isEnabled(),true);
  await at('discard').click();
  assert.equal(await change.inputValue(),'2');
  await click('Preview lower return');
  await at('apply').click();await at('check').click();
  await at('report').getByText(/Shortest route/).waitFor();
  assert.equal(await page.getByText('Try this exchange').count(),0);
  assert.deepEqual(s.systems.open(p,item.id).rules,rules);
  assert.deepEqual(errors,[]);
});

test('compare uses the pending editor, protects recorded turns and prepares an unsent target on a phone',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:20000},async t=>{
  const s=openStudio(':memory:'),p=create(s),q=create(s),workflow=crew(s,p);
  t.after(()=>s.close());
  const record=s.systems.save(p,{id:randomUUID(),previous:null,workflow,rules:starter('craft'),steps:[1,0,1,2]});
  const {page,errors}=await visit(t,s,p,workflow);
  const origin=new URL(page.url()).origin;
  const comparePath=project=>origin+'/studio/projects/'+project+'/systems/'+record.id+'/compare';
  assert.equal((await page.request.get(comparePath(q))).status(),404);
  assert.deepEqual(Object.keys(await (await page.request.get(comparePath(p))).json()),['version','rules','steps']);
  await page.getByRole('link',{name:/Open Systems lab/}).click();
  const at=name=>page.locator('[data-sy="'+name+'"]');
  async function compare(){
    await at('versions').click();
    await page.getByRole('button',{name:'Compare Workshop v1'}).click();
    await page.getByRole('table',{name:'Routes from turn zero'}).waitFor();
  }
  await page.getByLabel('Spend · Ore').fill('3');
  await compare();
  assert.match(await at('measure').textContent(),/Edited rules/);
  assert.match(await at('measure').textContent(),/Need 1 more Ore/);
  await at('measure').locator('summary').click();
  assert.match(await at('measure').textContent(),/3 Ore/);
  assert.ok(await at('compare').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await at('measure').getByRole('spinbutton').fill('8');
  await page.getByText('Prepare crew request').click();
  assert.match(await at('team-brief').inputValue(),/shortest path of 8 turns/);
  await at('team').getByText('Close').click();
  assert.equal(await page.getByLabel('Spend · Ore').inputValue(),'3');
  await at('discard').click();
  await compare();
  page.once('dialog',dialog=>dialog.accept());
  await page.getByText('Replay 4 turns').click();
  assert.match(await at('last').textContent(),/Goal reached/);
  assert.deepEqual(s.systems.open(p,record.id),record);
  assert.deepEqual(errors,[]);
});

test('a creator edits a linked system on a phone, plays, checks recovery and exports a clean copy',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:28000},async t=>{
  const s=openStudio(':memory:'),p=create(s),id=crew(s,p);
  t.after(()=>s.close());
  const {page,errors}=await visit(t,s,p,id);
  const home=page.url();
  await page.getByRole('link',{name:/Open Systems lab/}).click();
  const at=name=>page.locator('[data-sy="'+name+'"]');
  const move=i=>page.locator('[data-action="'+i+'"]');
  await at('inventory').locator('.sy-item').first().waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  const jump=page.getByRole('navigation',{name:'Jump to a section'});
  await jump.getByRole('link',{name:'Edit rules'}).click();
  assert.ok(await page.locator('#sy-edit').evaluate(el=>el.getBoundingClientRect().top>=44));
  await jump.getByRole('link',{name:'Play'}).click();
  assert.ok(await move(2).isDisabled());
  await move(1).click();
  assert.match(await at('last').textContent(),/-2 Ore/);
  await at('undo').click();
  await page.locator('[data-input=action]').fill('Melt ore');
  await page.locator('[data-input=xp]').fill('10');
  await at('apply').click();
  await at('check').click();
  await at('report').getByText(/Shortest route/).waitFor();
  await at('report').getByRole('button',{name:'Try this route'}).click();
  for(let i=0;i<4;i++)await at('step').click();
  assert.match(await at('last').textContent(),/Goal reached/);
  await at('save').click();
  await page.getByText('Version 1',{exact:true}).waitFor();
  assert.equal(s.systems.open(p,page.url().split('/').at(-1)).reached,1);
  await at('files').click();
  const [download]=await Promise.all([page.waitForEvent('download'),at('run').click()]);
  const file=await readFile(await download.path(),'utf8');
  assert.doesNotMatch(file,/private request|Play lab|workflow|mission/i);
  assert.equal(JSON.parse(file).rules.moves[1].name,'Melt ore');
  await page.locator('[data-start=trade]').click();
  await at('check').click();
  await at('report').getByRole('button',{name:'Try this dead end'}).click();
  await at('step').click();
  assert.match(await at('last').textContent(),/cannot reach/);
  await at('files').click();
  page.once('dialog',d=>d.accept());
  await at('file').setInputFiles({name:'run.json',mimeType:'application/json',buffer:Buffer.from(file)});
  await at('transfer').waitFor({state:'hidden'});
  assert.match(await at('last').textContent(),/Goal reached/);
  await at('save').click();
  await page.getByText('Version 1',{exact:true}).waitFor();
  await page.goto(home);
  assert.equal(await page.getByRole('link',{name:/Workshop · v1/}).count(),2);
  assert.deepEqual(errors,[]);
});
