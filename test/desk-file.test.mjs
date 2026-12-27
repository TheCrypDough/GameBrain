import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID as uuid} from 'node:crypto';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {firstLines,momentFields} from '../src/story-lab/sketch.mjs';
import {draftText,readDraft,draftLimit} from '../src/story-lab/draft-file.mjs';

const inputs=()=>({...Object.fromEntries(momentFields.map(k=>[k,''])),film:'left',setting:'tide'});

test('a draft file preserves incomplete work and rejects unknown fields, approvals, malformed text and invalid controls',()=>{
  const draft={...inputs(),opening:' I can still see it. \n🪁 ',want:'Private note',right:'Take a turn'};
  assert.deepEqual(readDraft(draftText(draft)),draft);
  const data=JSON.parse(draftText(draft));
  assert.equal(data.version,1);
  assert.ok(!Object.hasOwn(data.scene,'reminder'));
  const custom={...draft,reminder:'Find the landing.',leftValue:'The door stays shut.'};
  const saved=JSON.parse(draftText(custom));
  assert.equal(saved.version,2);
  assert.deepEqual(readDraft(JSON.stringify(saved)),custom);
  for(const changes of [{rightValue:undefined},{leftValue:'x'.repeat(101)},{reminder:'x'.repeat(161)},{crew:'private'}])
    assert.throws(()=>readDraft(JSON.stringify({...saved,scene:{...saved.scene,...changes}})));
  assert.throws(()=>readDraft(JSON.stringify({...saved,version:1})));
  for(const invalid of [null,[],{...data,version:2},{...data,approval:true},{...data,scene:null},{}])
    assert.throws(()=>readDraft(JSON.stringify(invalid)));
  for(const update of [{key:uuid()},{id:uuid()},{leftLater:{text:'okay'}},{film:'both'},{setting:'../world'},
      {clue:'\ud800'},{title:'one\ntwo'},{rightLater:'a'.repeat(221)},{actor:'a\u0000b'},{opening:null},{right:undefined}]){
    const bad={...draft,...update};
    assert.throws(()=>draftText(bad));
    assert.throws(()=>readDraft(JSON.stringify({...data,scene:bad})));
  }
  assert.throws(()=>readDraft(' '.repeat(draftLimit)+draftText(draft)));
  assert.throws(()=>readDraft('not json'));
  assert.equal(Object.hasOwn(JSON.parse(draftText(draft)),'source'),false);
});

async function fixture(t){
  const store=openStudio(':memory:'),key=uuid(),brief='OWNER ONLY private pitch',briefId=uuid();
  const p=store.exploreIdea({requestId:briefId,brief});
  store.chooseIdea(p,{direction:'game',briefId,title:'A private working title',creator:'Me',description:'Game',directionNote:'Keep a secret.'});
  const srv=createStudioServer({store,accessKey:key,runner:{}}).listen(0,'127.0.0.1');
  await once(srv,'listening');
  t.after(async()=>{const closed=once(srv,'close');srv.close();srv.closeAllConnections();await closed;store.close()});
  const origin='http://127.0.0.1:'+srv.address().port,base='/studio/projects/'+p+'/story-lab';
  const moment=base+'/moment',download=base+'/desk';
  let cookie='';
  const request=(path,fields,auth=true,from=origin)=>fetch(origin+path,{method:fields?'POST':'GET',redirect:'manual',
    headers:{Origin:from,cookie:auth?cookie:''},body:fields&&new URLSearchParams(fields)});
  cookie=(await request('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {store,p,briefId,brief,key,origin,moment,download,request};
}
test('the downloaded writer is blank, self-contained and carries no project information or sign-in material',
  {timeout:60000},async t=>{
  const {store,p,briefId,brief,key,download,request}=await fixture(t);
  const action={kind:'blank'};
  assert.equal((await request(download)).status,405);
  assert.equal((await request(download,action,false)).status,401);
  assert.equal((await request(download,action,true,'https://elsewhere.invalid')).status,403);
  assert.equal((await request(download,{...action,private:'yes'})).status,400);
  assert.equal((await request(download,{kind:'project'})).status,400);
  const reply=await request(download,action);
  assert.equal(reply.status,200);
  assert.match(reply.headers.get('content-disposition'),/attachment; filename="gamebrain-desk.html"/u);
  const html=await reply.text();
  assert.ok(html.length<2000000);
  for(const marker of [p,briefId,key,brief,'Keep a secret.','A private working title','/studio/projects/', 'name="id"',
      'data-reference','data-sources=','type="submit"','<script src=','<link rel="stylesheet"'])
    assert.ok(!html.includes(marker),marker.slice(0,15));
  assert.ok(html.includes("form-action 'none'"));
  assert.equal(store.storyLab.list(p).length,0);
  assert.equal(store.missions.list(p).length,0);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('move a draft from a disconnected file through the Studio reader without silently staging or overwriting it',
  {skip:!chrome,timeout:90000},async t=>{
  const {store,p,brief,key,origin,moment,download,request}=await fixture(t);
  const folder=await mkdtemp(join(tmpdir(),'gb-six-lines-'));
  t.after(()=>rm(folder,{recursive:true,force:true,maxRetries:3}));
  const file=join(folder,'Blank.html');
  const reply=await request(download,{kind:'blank'});
  assert.equal(reply.status,200);
  await writeFile(file,Buffer.from(await reply.arrayBuffer()));
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const errors=[],requests=[];
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(9000);
  const q=s=>page.locator(s),field=k=>q('[data-lines] [name='+k+']');
  page.on('pageerror',err=>errors.push(err.message));
  page.on('request',r=>{if(/^https?:/u.test(r.url()))requests.push(r.url())});
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(file).href);
  await q('[data-try=film]:enabled').waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const load=async(text,name='scene.json')=>q('input[data-import]').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(text)});
  const write=async()=>{
    const saved=page.waitForEvent('download');
    await q('[data-export]').click();
    const d=await saved;
    assert.equal(d.suggestedFilename(),'gamebrain-scene.json');
    const chunks=[];
    for await(const bytes of await d.createReadStream())chunks.push(bytes);
    return Buffer.concat(chunks).toString('utf8');
  };
  const opening='A private <b>choice</b> on the roof.';
  await field('opening').fill(opening);
  const partial=await write();
  assert.equal(readDraft(partial).opening,opening);
  assert.equal(readDraft(partial).right,'');
  for(const [k,v] of Object.entries(firstLines))if(k!=='opening')await field(k).fill(v);
  await q('[value=right]').check();
  await field('setting').selectOption('tide');
  await q('[data-try=play]').click();
  const view=q('[data-viewer=tide]');
  await view.locator('[data-skip]').click();
  assert.equal(await view.locator('[data-stage-picture]').getAttribute('data-view'),'world');
  assert.equal(await view.locator('[data-line]').textContent(),opening);
  await view.locator('[data-choice=right]').click();
  await view.locator('[data-next-beat]').click();
  assert.equal(await view.locator('[data-line]').textContent(),firstLines.rightLater);
  await q('[data-close]').click();
  await q('[data-continuity] summary').click();
  await field('reminder').fill('The letter arrived on the roof.');
  await field('rightValue').fill('Time is running backwards.');
  await q('[data-try=skip]').click();
  await view.locator('[data-choice=left]').waitFor();
  assert.equal(await view.locator('[data-line]').textContent(),'The letter arrived on the roof.');
  await q('[data-close]').click();
  const finished=await write();
  assert.equal(JSON.parse(finished).version,2);
  await q('[data-cut] summary').tap();
  await field('openingCut').fill('127');
  const timed=await write();
  assert.equal(JSON.parse(timed).version,3);
  assert.equal(readDraft(timed).openingCut,'127');
  await load(' '.repeat(draftLimit+1));
  await q('[data-file-note]').filter({hasText:'smaller'}).waitFor();
  await load('{"version":1,"id":"bad"}');
  await q('[data-file-note]').filter({hasText:'draft file'}).waitFor();
  page.once('dialog',d=>d.dismiss());
  await load(partial);
  await q('[data-file-note]').filter({hasText:'kept'}).waitFor();
  assert.equal(await field('right').inputValue(),firstLines.right);
  assert.deepEqual(requests,[]);
  await page.context().setOffline(false);
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  page.once('dialog',d=>d.accept());
  await page.goto(origin+moment);
  await q('[data-import]:enabled').waitFor({state:'attached'});
  await load(timed);
  await q('[data-file-note]').filter({hasText:'Loaded'}).waitFor();
  assert.equal(await field('openingCut').inputValue(),'127');
  page.once('dialog',d=>d.accept());
  await load(finished);
  await page.waitForFunction(()=>document.querySelector('[name=openingCut]').value==='');
  page.once('dialog',d=>d.accept());
  await load(timed);
  await q('[data-cut-label]').filter({hasText:'frame 127'}).waitFor();
  assert.equal(await field('setting').inputValue(),'tide');
  assert.equal(await field('opening').inputValue(),opening);
  assert.equal(await q('[data-continuity-count]').innerText(),'2 cues');
  assert.equal(await q('[data-monitor] b').count(),0);
  assert.equal(await q('[data-reference]').inputValue(),brief);
  assert.ok(!finished.includes(brief));
  assert.equal(store.storyLab.list(p).length,0);
  await q('[data-try=film]').tap();
  for(let i=0;i<3;i++)await view.locator('[data-next-beat]').tap();
  assert.equal(await view.locator('[data-line]').textContent(),firstLines.rightLater);
  await q('[data-close]').tap();
  await q('[data-lines] [type=submit]').tap();
  await page.waitForURL(u=>u.pathname!==moment);
  const take=store.storyLab.open(p,page.url().split('/').at(-1));
  assert.equal(take.scene.opening,opening);
  assert.equal(take.scene.reveal,127);
  assert.equal(take.scene.reminder,'The letter arrived on the roof.');
  assert.equal(take.scene.rightValue,'Time is running backwards.');
  assert.equal(take.scene.leftValue,firstLines.left);
  assert.equal(take.status,'draft');
  assert.equal(take.location.source,'tide');
  assert.equal(store.missions.list(p).length,0);
  assert.deepEqual(errors,[]);
});

test('only a version 3 draft can specify a reveal frame, with or without complete lines',()=>{
  const input={...inputs(),openingCut:'48'};
  const json=draftText(input),saved=JSON.parse(json);
  assert.equal(saved.version,3);
  assert.deepEqual(readDraft(json),input);
  for(const version of [0,1,2,4,'3'])assert.throws(()=>readDraft(JSON.stringify({...saved,version})));
  for(const openingCut of [null,'',undefined,52,{},'11','455',' 14'])
    assert.throws(()=>readDraft(JSON.stringify({...saved,scene:{...input,openingCut}})));
  for(const value of [inputs(),{...inputs(),reminder:'Remember.'}]){
    const old=JSON.parse(draftText(value));
    assert.ok(!Object.hasOwn(old.scene,'openingCut'));
    assert.deepEqual(readDraft(JSON.stringify(old)),value);
    assert.throws(()=>readDraft(JSON.stringify({...old,scene:{...old.scene,openingCut:'40'}})));
    assert.equal(draftText({...value,openingCut:''}),draftText(value));
  }
});
