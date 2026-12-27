import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID as uuid} from 'node:crypto';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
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

test('one disconnected desk opens an editable cut, previews choices and writes two separate portable drafts',
  {skip:!chrome,timeout:55000},async t=>{
  const {origin,download,request,p,key,brief}=await fixture(t);
  const folder=await mkdtemp(join(tmpdir(),'gb-opening-offline-'));
  t.after(()=>rm(folder,{recursive:true,force:true,maxRetries:3}));
  const file=join(folder,'desk.html');
  const blank=await request(download,{kind:'blank'});
  assert.equal(blank.status,200);
  const writer=Buffer.from(await blank.arrayBuffer());
  assert.ok(writer.length<2000000);
  await writeFile(file,writer);
  const template=await (await request(download,{kind:'opening'})).text();
  const original={opening:'A knock at the cellar.',clue:'The door opens outward.',look:'ink',frames:93};
  const {putOpening}=await import('../src/story-lab/first-file.mjs');
  const saved=join(folder,'example.html');
  await writeFile(saved,putOpening(template,original));
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:760},isMobile:true,hasTouch:true,offline:true});
  page.setDefaultTimeout(8000);
  const q=s=>page.locator(s),look=k=>q('[data-look-'+k+']'),field=k=>q('[data-lines] [name='+k+']');
  const failures=[];
  page.on('request',r=>{if(!r.url().startsWith('file:'))failures.push('Unexpected connection to '+r.url().slice(0,10))});
  page.on('pageerror',e=>failures.push(e.message));
  page.on('console',m=>{if(m.type()==='error')failures.push(m.text())});
  const downloadText=async button=>{
    const [transfer]=await Promise.all([page.waitForEvent('download'),button.tap()]);
    return readFile(await transfer.path(),'utf8');
  };
  await page.goto(pathToFileURL(file).href+'#opening');
  await q('dialog.look-studio[open]').waitFor();
  assert.equal(await page.evaluate(()=>navigator.onLine),false);
  assert.equal(await look('first').inputValue(),'');
  assert.equal(await q('[data-print-start],[data-crew],.look-export,[data-sources]').count(),0);
  await look('choose').setInputFiles(saved);
  await look('save').filter({hasText:'Opened the two lines'}).waitFor();
  assert.equal(await look('delay').inputValue(),'93');
  assert.equal(await look('art').inputValue(),'ink');
  const changed={...original,opening:'Footsteps beneath my chair.',frames:117};
  await look('first').fill(changed.opening);
  await look('delay').fill(String(changed.frames));
  await q('[data-version=play]').tap();
  await look('action').tap();
  assert.equal(await look('line').textContent(),original.clue);
  assert.ok(await q('.look-studio').evaluate(el=>el.scrollWidth<=el.clientWidth));
  const html=await downloadText(look('file'));
  assert.equal(html,putOpening(template,changed));
  assert.ok(!html.includes(origin));
  await look('with-cut').check();
  await look('keep').tap();
  assert.equal(await field('opening').inputValue(),changed.opening);
  assert.equal(await field('clue').inputValue(),changed.clue);
  assert.equal(await field('openingCut').inputValue(),'117');
  for(const [k,v] of Object.entries({left:'Lift the latch',right:'Hide under the bed',
    leftLater:'The house slips into the sea.',rightLater:'The cellar starts to breathe.'}))await field(k).fill(v);
  await q('[data-try=play]').tap();
  const stage=q('[data-viewer=cards]');
  await stage.locator('[data-skip]').tap();
  assert.equal(await stage.locator('[data-clue]').textContent(),original.clue);
  await stage.locator('[data-choice=right]').tap();
  await stage.locator('[data-next-beat]').tap();
  assert.equal(await stage.locator('[data-line]').textContent(),'The cellar starts to breathe.');
  await q('[data-close]').tap();
  const draft=await downloadText(q('[data-export]'));
  assert.equal(readDraft(draft).openingCut,'117');
  assert.equal(readDraft(draft).left,'Lift the latch');
  for(const marker of [p,key,brief,origin])assert.ok(!draft.includes(marker)&&!html.includes(marker));
  assert.deepEqual(failures,[]);
});

test('the offline ferry link opens a separate playable example and leaves the current scene alone',
  {skip:!chrome,timeout:60000},async t=>{
  const {download,request}=await fixture(t);
  const folder=await mkdtemp(join(tmpdir(),'gb-first-ferry-'));
  t.after(()=>rm(folder,{recursive:true,force:true,maxRetries:3}));
  const file=join(folder,'Desk with spaces.html');
  const reply=await request(download,{kind:'blank'});
  await writeFile(file,Buffer.from(await reply.arrayBuffer()));
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:375,height:797},isMobile:true,hasTouch:true,offline:true});
  const errors=[];
  context.on('weberror',error=>errors.push(error.error().message));
  context.on('request',r=>{if(!r.url().startsWith('file:'))errors.push('Unexpected connection')});
  const desk=await context.newPage();
  context.setDefaultTimeout(12000);
  await desk.goto(pathToFileURL(file).href+'#another-scene');
  const first=desk.locator('[name=opening]');
  assert.equal(await first.inputValue(),'');
  await first.fill('My own unpublished work.');
  const [demo]=await Promise.all([context.waitForEvent('page'),desk.locator('a[href="#ferry"]').tap()]);
  const q=s=>demo.locator(s),stage=q('[data-viewer=tide]');
  await stage.locator('[data-skip]').tap();
  assert.equal(await stage.locator('[data-clue]').textContent(),'My father’s voice was calling from the hold.');
  await stage.locator('[data-choice=left]').tap();
  await stage.locator('[data-next-beat]').tap();
  assert.match(await stage.locator('[data-line]').textContent(),/who I am/u);
  await q('[data-close]').tap();
  assert.equal(await q('[name=openingCut]').inputValue(),'72');
  await q('[data-look-open]').tap();
  assert.equal(await q('[data-look-first]').inputValue(),'The last ferry came home empty.');
  await q('[data-look-close]').tap();
  await q('[name=rightLater]').fill('I still hear the foghorn.');
  await q('[data-try=play]').tap();
  await stage.locator('[data-skip]').tap();
  await stage.locator('[data-choice=right]').tap();
  await stage.locator('[data-next-beat]').tap();
  assert.equal(await stage.locator('[data-line]').textContent(),'I still hear the foghorn.');
  assert.equal(await first.inputValue(),'My own unpublished work.');
  assert.ok(await demo.evaluate(()=>window.opener===null));
  assert.deepEqual(errors,[]);
});
