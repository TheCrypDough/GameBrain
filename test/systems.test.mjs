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
  db.exec('DROP TABLE system_origin; DROP TABLE system_version; PRAGMA user_version=177;');db.close();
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
