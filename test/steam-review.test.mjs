import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {survey,clean,compareDemo,estimate} from '../src/steam-review/form.mjs';
import {inspectFolder} from '../src/steam-review/files.mjs';

const project=(store,media='game')=>store.createProject({media,title:'Night shift',description:'Signal puzzle',creator:'Studio'});
const draft={
  kind:'demo',one:'Signal a stop',two:'Check the light',three:'Ring the bell',feeling:'Last shift',
  items:[
    {name:'Editor suggestions',mode:'internal',origin:'Developer',description:'Private tooling'},
    {name:'Uniform',mode:'authored',feature:'Station',origin:'Costumes',rights:'Signed license'},
    {name:'Subtitles',mode:'prepared',origin:'Translation',feature:'Text',rights:'License archive',description:'AI helped translate the subtitles.'},
    {name:'Announcer',mode:'live',origin:'Local model',feature:'Station',rights:'Terms reviewed',description:'Announcements are generated during play.'}
  ],
  limit:'12',users:'1200',price:'1.25',budget:'16',allow:'game\ndata/open.pck',exclude:'Chapter 3\nfinance'
};

test('the survey separates player content and studio work and exposes missing runtime controls',()=>{
  const data=clean({...draft,approved:true,key:'private'});
  const {prepared,live,cost,questions}=survey(data);
  assert.equal(data.approved,undefined);assert.equal(data.key,undefined);
  assert.deepEqual(prepared,[draft.items[2].description]);
  assert.deepEqual(live,[draft.items[3].description]);
  assert.deepEqual(cost,{requests:14400,cost:'18.00',over:true});
  assert.match(questions.join(' '),/responses/);
  assert.match(questions.join(' '),/budget/);
  assert.equal(estimate({...data,budget:'18'}).over,false);
  assert.equal(estimate({...data,budget:'17.99999'}).over,true);
  assert.equal(survey({...data,items:data.items.slice(0,3)}).cost,null);
  for(const patch of [{items:[{mode:'autofill'}]},{items:Array(81).fill({mode:'internal'})},
    {appId:'1',depotId:'1'},{limit:'10e2'},{branch:'../main'},{price:'-1'},{manifest:'18446744073709551616'}])
    assert.throws(()=>clean({...draft,...patch}));
});

test('names, exclusions and independent file hashes catch different mistakes',async()=>{
  const files=[{path:'game',bytes:4,sha256:createHash('sha256').update('test').digest('hex')},
    {path:'data/chapter 3.pck',bytes:4,sha256:'0'.repeat(64)}];
  assert.deepEqual(compareDemo(draft,files),{unplanned:['data/chapter 3.pck'],blocked:['data/chapter 3.pck'],
    packs:['data/chapter 3.pck'],missing:['data/open.pck']});
  const file=(name,data)=>({webkitRelativePath:'Demo/'+name,size:data.length,arrayBuffer:async()=>Buffer.from(data)});
  const outcome=await inspectFolder(files,[file('game','test'),file('data/chapter 3.pck','next'),file('hidden','a')]);
  assert.deepEqual(outcome,{checked:1,missing:[],different:['data/chapter 3.pck'],unknown:[],extra:['hidden']});
  const partial=await inspectFolder(files,[{webkitRelativePath:'Demo/game',size:4}]);
  assert.deepEqual(partial.unknown,['game']);
  assert.deepEqual(partial.missing,['data/chapter 3.pck']);
  assert.equal(await inspectFolder(files,[file('game','test')],()=>false),null);
});

test('a private draft upgrades a project, checks changes and preserves original notes after a backup',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-steam-plan-'));t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const home=await mkdtemp(join(dir,'live-')),path=join(home,'studio.sqlite');
  const before=openStudio(path);
  const p=project(before),other=project(before),film=project(before,'film');before.close();
  const db=new DatabaseSync(path);
  db.exec('DROP TABLE steam_observation; DROP TABLE steam_review; PRAGMA user_version=145;');db.close();
  assert.ok(studioSchemaVersion>=146);
  const store=openStudio(path),book=store.steamReviews;
  let first,id;
  try{
    id=book.save(p,'',draft);
    assert.equal(book.save(p,'',draft),id);
    first=book.open(p,id);
    assert.equal(first.proof,null);
    assert.equal(first.version,1);
    assert.throws(()=>book.record(p,id,first.digest,{type:'clean',outcome:'pass',note:'No files'},0),/matching install/);
    assert.throws(()=>book.open(other,id));assert.throws(()=>book.save(film,'',draft));
    assert.throws(()=>book.save(p,'',{...draft,promise:'stale'}),/newer/);
    const v2=book.save(p,id,{...draft,promise:'Play the opening.'});
    assert.equal(book.open(p,v2).version,2);
    assert.doesNotMatch(studioWorkReview(store,p,'steam.'+id).question,/Subtitles|Local model|12.00|Announcer|Developer|License archive|chapter 3/);
    assert.deepEqual(store.catalog(),[]);
  }finally{store.close();}
  const archive=join(dir,'archive'),target=join(dir,'recovered');
  await backupStudio(home,archive);await restoreStudioBackup(archive,target);
  const reopened=openStudio(join(target,'studio.sqlite'));
  try{assert.deepEqual(reopened.steamReviews.open(p,id),{...first,latest:false});}finally{reopened.close();}
});

async function host(t){
  const store=openStudio(':memory:'),accessKey=randomUUID();
  const server=createStudioServer({accessKey,store,missionDispatch:false,runner:{validateTask(){}}}).listen(0,'127.0.0.1');
  t.after(async()=>{
    const done=once(server,'close');server.close();server.closeAllConnections();
    await done;store.close();
  });
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const p=project(store);
  const base='/studio/projects/'+p+'/marketing',path=base+'/steam/review';
  const send=(url,data,cookie='',from=origin)=>fetch(origin+url,{redirect:'manual',headers:{cookie,Origin:from},
    ...(data!=null&&{method:'POST',body:new URLSearchParams(data)})});
  const login=await send('/studio/sign-in',{key:accessKey});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const request=(url,data)=>send(url,data,cookie);
  return {store,p,base,path,origin,accessKey,send,request,cookie};
}

test('review and report are private, game-specific and scoped to the correct project',async t=>{
  const {p,store,base,path,request,send,cookie}=await host(t);
  const other=project(store),film=project(store,'film');
  const fields={parent:'',record:JSON.stringify({...draft,one:'</script><script>alert(2)</script>'})};
  assert.equal((await send(path)).status,303);
  assert.equal((await send(path,fields)).status,401);
  assert.equal((await send(path,fields,cookie,'https://example.invalid')).status,403);
  assert.equal((await request(path.replace(p,film))).status,404);
  assert.equal((await request(path.replace(p,film),fields)).status,404);
  assert.match(await (await request(base)).text(),/Steam review/);
  assert.doesNotMatch(await (await request(base.replace(p,film))).text(),/Steam review/);
  assert.equal((await request(path,{parent:'',record:'{'})).status,400);
  assert.equal((await request(path,{parent:'',record:'null'})).status,400);
  const {id}=await (await request(path,fields)).json();
  const url=path+'/'+id;
  assert.equal((await request(url.replace(p,other))).status,404);
  assert.equal((await request(url.replace(p,other)+'/report')).status,404);
  assert.equal((await send(url+'/report')).status,303);
  assert.equal((await request(url+'/report',fields)).status,405);
  assert.equal((await request(url+'/observe')).status,405);
  const full=await request(url);
  assert.match(full.headers.get('cache-control'),/no-store/);
  assert.doesNotMatch(await full.text(),/<script>alert/);
  const file=await request(url+'/report');
  assert.match(file.headers.get('content-disposition'),/attachment/);
  const result=await file.json();
  assert.equal(result.private,true);assert.equal(result.draft.one,JSON.parse(fields.record).one);
  assert.equal(result.files.length,0);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a phone drafts a promise, groups translated and live content and asks four specialists without sending',
  {skip:!chrome,timeout:65000},async t=>{
    const {p,store,base,path,origin,accessKey}=await host(t);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>{
      if(new URL(r.request().url()).origin===origin)return r.continue();
      errors.push('external request');return r.abort();
    });
    page.setDefaultTimeout(8500);
    const q=s=>page.locator('[data-'+s+']');
    const tab=s=>page.locator('[data-step="'+s+'"]').tap();
    const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{origin}});
    await page.goto(origin+base);
    await page.getByRole('link',{name:'Steam review',exact:true}).tap();
    await page.waitForURL(origin+path);
    await q('example').tap();
    await fit();await q('next').tap();await fit();
    await q('add').tap();
    const group=q('items').locator('fieldset').last();
    await group.locator('select').selectOption('internal');
    await group.locator('[data-field="name"]').fill('Editor private context');
    await group.locator('[data-field="origin"]').fill('Local');
    assert.ok(await group.locator('[data-field="description"]').isHidden());
    for(const [k,v] of Object.entries({users:'2',limit:'3',price:'6.00',budget:'0.02'}))
      await page.locator('[name="'+k+'"]').fill(v);
    assert.match(await q('cost').innerText(),/6 calls.+0.04.+Over/);
    await tab('target');await fit();
    await page.locator('[name="branch"]').fill('private-test');
    await page.route('**/steam/review',r=>r.abort(),{times:1});
    await q('commit').tap();
    await q('status').getByText(/connection/).waitFor();
    await q('commit').tap();await page.waitForURL('**/steam/review/*');
    await fit();
    const url=page.url();
    assert.match(await q('review-snapshot').innerText(),/translate the text/);
    assert.match(await q('review-snapshot').innerText(),/passenger responses/);
    assert.doesNotMatch(await q('review-snapshot').innerText(),/Editor private context/);
    await q('fix').tap();
    await page.locator('[name="history"]').fill('Archive number 3');
    assert.ok(await page.locator('[data-step="record"]').isDisabled());
    await q('commit').tap();
    await page.waitForURL(u=>u.href!==url&&u.pathname.startsWith(path+'/'));
    assert.equal(store.steamReviews.history(p).length,2);
    await page.getByText('Prepare a crew question').tap();
    await page.waitForURL('**/canvas?studioWork=steam.*');
    const crew=page.locator('[data-reference-crew]');
    assert.equal(await crew.getAttribute('data-reference-crew'),'steam-release-specialist,publishing-coordinator,packaging-specialist,store-copywriter');
    const prompt=await crew.getAttribute('data-question');
    assert.match(prompt,/1 prepared and 1 live/);
    assert.doesNotMatch(prompt,/private-test|Archive number|Editor private|passenger|0.04/);
    assert.equal(store.missions.list(p,5).length,0);
    await page.goto(url);await fit();
    assert.ok(await q('commit').isHidden());
    await page.getByText('Edit the latest review').tap();
    await tab('idea');assert.equal(await page.locator('[name="history"]').inputValue(),'Archive number 3');
    assert.deepEqual(errors,[]);
  });
