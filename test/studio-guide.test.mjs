import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import {walkthroughs} from '../src/workspace/walkthroughs.mjs';
import {directory} from '../src/workspace/directory.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import { liveCanvasFeed } from '../src/live-canvas-page.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('each walkthrough reaches registered tools and offers an editable question to a real specialist',()=>{
  const catalog=directory();
  const roles=new Set(catalog.people.map(([id])=>id));
  const routes=new Set(Object.values(catalog.tools).flat().map(([route])=>route));
  for(const path of Object.values(walkthroughs)){
    assert.ok(path.steps.length>=3);
    for(const step of path.steps){
      assert.ok(roles.has(step.role),step.role);
      assert.ok(routes.has(step.route),step.route);
      assert.ok(step.question.length>0&&step.question.length<=420);
    }
  }
});

async function instance(t) {
  const store = openStudio(':memory:');
  const accessKey = randomUUID();
  const server = createStudioServer({ store, accessKey, runner: {} }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await once(server, 'close');
    store.close();
  });
  const projects = ['film', 'game'].map(media => '/studio/projects/' + store.createProject({
    title: media === 'film' ? 'Last train' : 'Turn back', media, creator: 'Studio', description: 'A rehearsal'
  }));
  return {origin: 'http://127.0.0.1:' + server.address().port, accessKey, projects, store};
}

test('the first pass guide points into an unsaved film, a trim, a drawing and an offline game',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:50000},async t=>{
  const {origin,accessKey,store}=await instance(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(13000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const errors=[],sent=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()!=='GET'||!r.url().startsWith(origin+'/'))sent.push(r.url())});
  const p=store.exploreIdea({requestId:randomUUID(),brief:'A playable film in a signal room at night. Private plot 8712.'});
  await page.goto(origin+'/studio/projects/'+p+'/idea');
  const guide=page.locator('.gb-tutor');
  const ask=async title=>{
    await page.locator('button.gb-coach').tap();
    assert.equal(await guide.locator('h2').innerText(),title);
    assert.doesNotMatch(await guide.innerText(),/8712/);
    assert.ok(await guide.evaluate(e=>e.scrollWidth<=e.clientWidth));
  };
  const point=async selector=>{
    await guide.getByRole('button',{name:'Show me where'}).tap();
    assert.ok(await page.locator(selector).evaluate(e=>document.activeElement===e));
  };
  const next=()=>guide.locator('[data-next]').tap();
  await page.locator('[data-ip-movie]').waitFor();
  await ask('Step inside the shot');
  await next();
  await point('[data-ip-movie-first]');
  await ask('Trim the video');
  await next();
  await point('[data-ip-movie-make]');
  const choose=label=>page.locator('[data-ip-choice]').selectOption({label});
  await choose('Cel Studio');
  await page.locator('[data-ip-kind="drawing"]').waitFor();
  await ask('Find the strongest pose');
  await point('[data-ip-scrub]');
  await choose('RPG quest');
  await page.locator('[data-ip-kind="level"]').waitFor();
  await ask('Play your first move');
  await next();
  await point('[data-ip-variation]');
  await ask('Try a variation');
  await next();
  await point('[data-ip-download]');
  assert.deepEqual(sent,[]);
  assert.deepEqual(errors,[]);
  assert.ok(!store.production.latest(p));
});

test('walking into a pitch keeps both shots through save, the offline opening and an unsent question',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:60000},async t=>{
  const {origin,accessKey:key,store}=await instance(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:740},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(12000);
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin}});
  const errors=[],sent=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST')sent.push(r.url());});
  const el=s=>page.locator(s),walk=el('.gb-walk'),open=()=>el('button.gb-coach').tap();
  const next=()=>walk.locator('.gb-walk-nav button').last().tap();
  const point=()=>walk.getByText('Point it out').tap();
  await page.goto(origin+'/studio');
  await el('#idea-brief').fill('A playable film on a windy autumn coast at sunset. Track left.');
  await page.getByRole('button',{name:'Explore this idea',exact:true}).tap();
  const help=el('.gb-walk-pitch .gb-walk-start');
  await help.waitFor();
  const p=new URL(page.url()).pathname.split('/')[3],root='/studio/projects/'+p;
  const step=()=>page.evaluate(key=>sessionStorage.getItem(key),'gamebrain.walk.v1'+root);
  const choice=el('[data-ip-choice]');
  await choice.selectOption('1');
  assert.equal(await help.isVisible(),false);
  await choice.selectOption('0');
  await el('[data-ip-try]').waitFor();
  await help.tap();
  assert.equal(await step(),'opening:0');
  assert.match(await walk.innerText(),/Try it before saving/);
  await point();
  assert.ok(await el('[data-ip-try]').evaluate(b=>b===document.activeElement));
  await help.tap();
  await next();
  assert.equal(await walk.locator('a').count(),0);
  await point();
  assert.ok(await el('[data-first-picture] [type=submit]').evaluate(b=>b===document.activeElement));
  await el('[data-first-picture] [type=submit]').tap();
  await el('[data-landscape]:not([inert])').waitFor();
  await open();
  assert.match(await walk.innerText(),/Change the handoff/);
  await next();
  await point();
  await el('[data-ls-title]').fill('The headland');
  await el('[data-ls-pin]').tap();
  await page.waitForURL(origin+root+'/landscape/*');
  assert.deepEqual(store.landscapes.open(p,new URL(page.url()).pathname.split('/').at(-1)).data.shots.map(s=>s.frames),[48,48]);
  const after=sent.length;
  await open();
  await next();
  await point();
  assert.equal(await page.evaluate(()=>document.activeElement.href),page.url()+'/opening.html');
  await open();
  await next();
  assert.match(await walk.innerText(),/This host has no MP4 ready/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await walk.getByText('Ask the Editor').tap();
  assert.equal(await el('.gb-tutor textarea:visible').inputValue(),walkthroughs.opening.steps[4].question);
  assert.equal(await step(),'opening:4');
  assert.equal(sent.length,after);
  assert.deepEqual(errors,[]);
});

test('a guided film keeps the scene when moving to the playable editor, even with browser storage blocked',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:45000},async t=>{
  const {coverage,shot}=await import('../src/figure/stage.mjs');
  const {origin,store,accessKey:key,projects:[project]}=await instance(t);
  const p=project.split('/').at(-1);
  const plan={...coverage(true),shots:[shot('stage',8),shot('a',6)]};
  const scene=store.filmStage.firstScene(p,null,{id:randomUUID(),partner:'stand-in',plan});
  const saved=origin+project+'/actors/'+scene.take+'/stage/'+scene.id;
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:780},isMobile:true,hasTouch:true});
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin}});
  page.setDefaultTimeout(8000);
  const errors=[],sent=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST')sent.push(r.url());});
  const walk=page.locator('.gb-walk'),open=()=>page.locator('button.gb-coach').tap();
  const next=()=>walk.locator('.gb-walk-nav button').last().tap();
  await page.goto(origin+project+'/film-stage');
  await open();
  await walk.locator('summary').tap();
  await walk.locator('[data-walk=playable]').tap();
  await next();
  await next();
  assert.match(await walk.innerText(),/Save this scene/);
  assert.equal(await walk.locator('a').count(),0);
  await page.goto(saved);
  await open();
  assert.equal(await walk.locator('a').evaluate(a=>a.href),saved+'/inside');
  await walk.locator('a').tap();
  await page.waitForURL(saved+'/inside');
  await open();
  assert.match(await walk.innerText(),/Play it both ways/);
  await next();
  assert.match(await walk.innerText(),/Keep the playable cut/);
  await walk.getByText('End walkthrough').tap();
  await page.addInitScript(()=>Object.defineProperty(window,'sessionStorage',{get(){throw new Error('no storage');}}));
  await page.goto(origin+project);
  await page.locator('.gb-walk-start').tap();
  await walk.locator('[data-walk=film]').tap();
  assert.match(await walk.innerText(),/Progress stays on this page/);
  assert.equal(await walk.locator('a').getAttribute('href'),project+'/film-stage');
  assert.deepEqual(errors,[]);
  assert.deepEqual(sent,[]);
});

test('the interactive film guide compares both entrances and prepares a private encounter brief',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:85000},async t=>{
  const {coverage,shot}=await import('../src/figure/stage.mjs');
  const {origin,store,accessKey:key,projects:[project]}=await instance(t);
  const p=project.split('/').at(-1);
  const plan={...coverage(true),shots:[shot('stage',8),shot('a',6)]};
  const scene=store.filmStage.firstScene(p,null,{id:randomUUID(),partner:'stand-in',plan});
  const path=origin+project+'/actors/'+scene.take+'/stage/'+scene.id+'/inside';
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(12000);
  const errors=[],sent=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST')sent.push(r.url());});
  await page.context().addCookies([{name,value,url:origin}]);
  await page.goto(path);
  const at=key=>page.locator('[data-ip-'+key+']');
  const help=()=>page.locator('.gb-coach').tap();
  const guide=page.locator('.gb-tutor'),menu=guide.locator('select').first();
  const close=()=>guide.locator('[data-close]').tap();
  const focus=()=>guide.locator('.gb-actions button').tap();
  const mode=key=>page.locator('[data-ip-mode="'+key+'"]').waitFor();
  await mode('ready');
  await at('play').tap();await mode('move');await help();await mode('paused');
  assert.equal(await menu.locator('option:checked').textContent(),'Turn a shot into a playable choice');
  await guide.locator('.gb-pin-reading').tap();
  await close();
  await at('restart').tap();await at('skip').tap();await mode('move');await help();
  assert.match(await guide.locator('.gb-test-runs').innerText(),/Watched.*Took control early/su);
  await guide.locator('.gb-pin-reading').tap();
  await menu.selectOption({label:'Give a character a memory'});
  await focus();
  const include=page.locator('[data-edit=speak]');
  assert.ok(await include.isVisible());
  await include.check();
  await at('example').tap();
  await page.locator('[data-dialogue=name]').fill('Private character');
  await page.locator('[data-dialogue=greeting]').fill('Keep the private key.');
  await help();
  await menu.selectOption({label:'Give a character a memory'});
  const draft=guide.locator('.gb-draft textarea');
  await draft.fill('An unexpected promise. Preserve my words.');
  await guide.locator('.gb-draft button:visible').tap();
  const note=at('invite').locator('textarea');
  assert.equal(await note.inputValue(),'An unexpected promise. Preserve my words.');
  assert.equal(await at('department').inputValue(),'meeting');
  await at('hold="greeting"').check();
  await help();
  await menu.selectOption({label:'Direct a playable scene with a crew'});
  await guide.locator('.gb-draft button:visible').tap();
  assert.match(await guide.locator('.gb-draft [role=status]').textContent(),/already has words/);
  await close();
  await note.fill('');
  await help();
  await menu.selectOption({label:'Direct a playable scene with a crew'});
  await guide.locator('.gb-draft button:visible').tap();
  assert.match(await guide.locator('.gb-draft [role=status]').textContent(),/checked lines/);
  await close();
  assert.ok(await at('hold="greeting"').isChecked());
  await page.locator('[data-dialogue=gate]').selectOption('right');
  await at('skip').tap();await at('talk').tap();await at('promise').tap();
  await help();
  await guide.locator('.gb-moment button').first().tap();
  const expert=guide.locator('.gb-specialist');
  assert.equal(await expert.locator('select').inputValue(),'@npc-behavior-engineer');
  const request=expert.locator('textarea');
  assert.match(await request.inputValue(),/promise made/);
  await expert.locator('.gb-editor summary').tap();
  await expert.getByText('Path on return · right').tap();
  const text=await request.inputValue();
  assert.match(text,/Path on return · right/);
  for(const part of ['Private character','private key',scene.id,scene.take,p])assert.ok(!text.includes(part));
  assert.ok(await guide.evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth));
  await close();
  assert.deepEqual(sent,[]);
  assert.deepEqual(errors,[]);
});

test('the floating guide moves a private question into a separate role or crew draft on request',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:50000},async t=>{
  const {origin,accessKey:key,projects:[project]}=await instance(t);
  const path=origin+project+'/workspace';
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const cookie=login.headers.get('set-cookie').split(';')[0],[name,value]=cookie.split('=');
  const post=(fields,from=origin)=>fetch(path,{method:'POST',headers:{cookie,origin:from},body:new URLSearchParams(fields)});
  const request={recipient:'@editor',question:'A private question'};
  assert.equal((await post({...request,consult:'all'})).status,400);
  assert.equal((await post({...request,consult:'heads',reference:'some reply'})).status,400);
  assert.equal((await post({...request,consult:'heads'},'https://example.org')).status,403);
  const preview=await post({...request,consult:'heads'});
  assert.equal(preview.status,200);
  assert.match(preview.headers.get('cache-control'),/no-store/);
  assert.match(await preview.text(),/data-mt-opening/);
  assert.equal((await post({...request,recipient:'@nobody'})).status,400);
  assert.equal((await post({...request,question:' '.repeat(40)})).status,400);
  assert.equal((await post({...request,question:'x'.repeat(421)})).status,400);
  assert.equal((await post({...request,edition:'4'})).status,400);
  assert.equal((await post({...request,purpose:'other'})).status,400);
  assert.equal((await post({...request,purpose:'work',recipient:'dubbing'})).status,400);
  assert.equal((await post(request,'https://example.org')).status,403);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true,
    args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:375,height:812},hasTouch:true});
  await context.addCookies([{url:origin,name,value}]);
  const page=await context.newPage(),errors=[],sent=[];
  context.setDefaultTimeout(10000);
  page.on('pageerror',e=>errors.push(e.message));
  context.on('request',r=>{if(r.method()==='POST'||r.url().includes('Unsent'))sent.push([r.url(),r.postData()]);});
  await page.goto(origin+project+'/film-stage');
  await page.locator('[data-fs-name]').fill('Unsent editor title');
  await page.locator('[data-fs-tab="voices"]').tap();
  await page.locator('.gb-coach').tap();
  const guide=page.locator('.gb-tutor'),pro=guide.locator('.gb-specialist');
  await pro.locator('summary').tap();
  const pick=pro.locator('select'),question=pro.locator('textarea');
  assert.equal(await pick.inputValue(),'@lip-sync-timing-specialist');
  assert.match(await question.inputValue(),/Place a line/);
  await question.fill('What do I change if the mouth moves before the voice?');
  await pro.getByText('Find a match').tap();
  assert.equal(await pick.inputValue(),'@lip-sync-timing-specialist');
  const destinations=await pick.locator('option').evaluateAll(items=>items.map(o=>o.value));
  assert.equal(new Set(destinations.filter(id=>id.startsWith('@'))).size,223);
  assert.deepEqual(destinations.filter(id=>!id.startsWith('@')).sort(),[...workflows.keys()].sort());
  const prompt='Unsent </textarea>\nHow should I time this line?';
  await question.fill(prompt);
  await pick.selectOption('@editor');
  await guide.locator('.gb-ask summary').tap();
  await guide.getByRole('searchbox').fill('How can I use Claude?');
  await guide.getByText('Find people for this question').tap();
  assert.equal(await pro.getByText(/earlier question/).isVisible(),true);
  assert.equal(await pick.inputValue(),'@editor');
  assert.equal(await guide.evaluate(d=>d.scrollWidth<=d.clientWidth),true);
  await page.keyboard.press('Escape');
  await page.locator('.gb-coach').tap();
  assert.equal(await question.inputValue(),prompt);
  assert.deepEqual(sent,[]);
  const send=async()=>{
    const [draft]=await Promise.all([context.waitForEvent('page'),pro.getByRole('button',{name:'Review draft in Workspace ↗'}).tap()]);
    await draft.waitForLoadState('domcontentloaded');
    assert.equal(draft.url(),path);
    assert.equal(await draft.evaluate(()=>window.opener===null),true);
    return draft;
  };
  // The editor can paint before the module bundle arrives. A native
  // submit at that point would navigate away from the unsaved draft.
  let releaseControls;
  const loading=new Promise(resolve=>{releaseControls=resolve;});
  const delay=async route=>{
    if(route.request().resourceType()==='script')await loading;
    await route.continue();
  };
  await context.route('**/*',delay);
  const [solo]=await Promise.all([context.waitForEvent('page'),pro.getByRole('button',{name:'Review draft in Workspace ↗'}).tap()]);
  const save=solo.locator('[data-ws-solo] button[value=save]');
  try{
    await save.waitFor({state:'attached'});
    assert.ok(await save.isDisabled());
    assert.ok(await solo.locator('[data-ws-solo] button[value=draft]').isDisabled());
  }finally{
    releaseControls();
  }
  await solo.waitForLoadState('domcontentloaded');
  await context.unroute('**/*',delay);
  assert.equal(solo.url(),path);
  assert.equal(await solo.evaluate(()=>window.opener===null),true);
  assert.ok(await save.isEnabled());
  assert.equal(await solo.locator('[data-ws-solo]').getAttribute('data-ws-solo'),'editor');
  assert.equal(await solo.locator('#ws-brief').inputValue(),prompt);
  const purpose=solo.locator('[data-ws-purpose]');
  assert.equal(await purpose.inputValue(),'teach');
  assert.match(await solo.locator('[data-ws-preview]').textContent(),/Teach one technique/);
  assert.equal(await solo.locator('[data-ws-lesson-teach]').isVisible(),true);
  await purpose.selectOption('work');
  assert.equal(await solo.locator('[data-ws-lesson-work]').isVisible(),true);
  assert.doesNotMatch(await solo.locator('[data-ws-preview]').textContent(),/Teach one technique/);
  await purpose.selectOption('teach');
  assert.equal(await solo.locator('#ws-brief').inputValue(),prompt);
  assert.equal(sent.length,1);
  assert.ok(!sent[0][1].includes('editor+title'));
  await solo.close();
  await pro.locator('.gb-editor summary').tap();
  const framing=pro.locator('.gb-editor button').filter({hasText:'Framing'});
  const line=await framing.textContent();
  assert.ok(line.includes(' mm'));
  assert.ok(!(await pro.textContent()).includes('Unsent editor title'));
  await question.fill('x'.repeat(420));
  await framing.tap();
  assert.equal(await question.inputValue(),'x'.repeat(420));
  assert.match(await pro.locator('.gb-editor [role=status]').textContent(),/Shorten/);
  await question.fill('Suggest one change.');
  await framing.tap();
  await framing.tap();
  const edited='Suggest one change.\n'+line;
  assert.equal(await question.inputValue(),edited);
  await pro.locator('[name=purpose][value=work]').check();
  assert.equal(sent.length,1);
  const job=await send();
  assert.equal(await job.locator('[data-ws-purpose]').inputValue(),'work');
  assert.equal(await job.locator('#ws-brief').inputValue(),edited);
  assert.equal(await job.locator('[data-ws-solo]').getAttribute('data-ws-solo'),'editor');
  assert.ok(!sent.at(-1)[1].includes('editor+title'));
  await job.close();
  await question.fill(prompt);
  await pick.selectOption('dubbing');
  assert.ok(!await pro.locator('.gb-purpose').isVisible());
  const crew=await send();
  assert.equal(await crew.locator('#ws-intent').inputValue(),prompt);
  assert.equal(await crew.locator('[data-workspace]').getAttribute('data-ws-job'),'dubbing');
  assert.ok(sent.every(([target])=>[path,path+'/suggest'].includes(target)));
  await crew.close();
  const meetingButton=pro.getByRole('button',{name:'Meet department heads ↗'});
  const discuss=async()=>{
    const [room]=await Promise.all([context.waitForEvent('page'),meetingButton.tap()]);
    await room.waitForLoadState('domcontentloaded');
    assert.equal(room.url(),path);
    assert.equal(await room.evaluate(()=>window.opener===null),true);
    await room.waitForFunction(()=>!!document.querySelector('[data-mt-status]')?.textContent);
    assert.equal(await room.locator('#mt-topic').inputValue(),await question.inputValue());
    assert.equal(await room.locator('[data-mt-form]').getAttribute('data-parent'),'');
    return room;
  };
  const fromCrew=await discuss();
  assert.equal(await fromCrew.locator('#mt-next').inputValue(),'dubbing');
  assert.ok(await fromCrew.locator('[data-mt-save]').isEnabled());
  assert.doesNotMatch(await fromCrew.locator('body').textContent(),/Unsent editor title/);
  await fromCrew.close();
  await pick.selectOption('@editor');
  await question.fill('No Creative Director.');
  const blocked=await discuss();
  assert.match(await blocked.locator('[data-mt-status]').innerText(),/standing role/);
  assert.ok(await blocked.locator('[data-mt-save]').isDisabled());
  await blocked.close();
  await question.fill(edited);
  const room=await discuss();
  const orders=room.locator('[data-mt-turns] li');
  const first=room.locator('[data-mt-choices] input[value="cinematics-editorial-lead"]');
  assert.ok(await first.isChecked());
  assert.match(await first.locator('..').textContent(),/1 · From your Guide selection/);
  assert.ok(await orders.count()>=4);
  assert.equal(await room.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.ok(sent.every(([target,body])=>[path,path+'/suggest'].includes(target)&&!body.includes('editor+title')));
  assert.equal(await question.inputValue(),edited);
  await room.locator('#mt-topic').fill('What can the audience hear before they see the actor?');
  assert.equal(await orders.count(),0);
  assert.ok(await room.locator('[data-mt-save]').isDisabled());
  await room.locator('[data-mt-all]').tap();
  await room.waitForFunction(()=>document.querySelector('[data-mt-turns]').childElementCount===16);
  await room.locator('[data-mt-save]').tap();
  await room.waitForURL(path+'/*');
  assert.equal(sent.filter(([url])=>url===path+'/save').length,1);
  await room.close();
  assert.equal(await page.locator('[data-fs-name]').inputValue(),'Unsent editor title');
  assert.deepEqual(errors,[]);
});

test('a game specialist can receive a selected play result without the names in the rule book',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:35000},async t=>{
  const {origin,accessKey:key,projects:[project]}=await instance(t);
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:375,height:812},hasTouch:true});
  await context.addCookies([{url:origin,name,value}]);
  const page=await context.newPage();
  page.setDefaultTimeout(7000);
  await page.goto(origin+project+'/systems');
  const box=page.locator('.gb-specialist'),draft=box.locator('textarea');
  const pick=async()=>{
    await page.locator('.gb-coach').tap();
    await box.locator(':scope > summary').tap();
    await box.locator('.gb-editor summary').tap();
    await box.locator('.gb-editor button').first().waitFor();
  };
  await page.locator('[data-sy="actions"] button').nth(1).tap();
  await pick();
  const choices=box.locator('.gb-editor button');
  assert.doesNotMatch((await choices.allTextContents()).join(' '),/Workshop|Ore|Alloy|Refine|Core|undefined|NaN/);
  assert.match(await choices.first().textContent(),/Turn 1 after action 2, stock \[0, 1, 0\], 5 XP/);
  await draft.fill('Check the reward.');
  await choices.first().tap();
  assert.match(await draft.inputValue(),/^Check the reward\.\nPlaytest .*5 XP$/);
  assert.doesNotMatch(await draft.inputValue(),/Starting stock|Pay|Goal/);
  const moment=page.locator('.gb-moment'),hold=moment.locator('.gb-pin-reading');
  const [a,b]=[moment.locator('dd').first(),moment.locator('dd').nth(1)];
  await hold.tap();
  assert.match(await a.textContent(),/after action 2/);
  assert.equal(await b.count(),0);
  await page.keyboard.press('Escape');
  await page.locator('[data-sy="undo"]').tap();
  await page.locator('[data-sy="actions"] button').first().tap();
  await page.locator('.gb-coach').tap();
  assert.match(await a.textContent(),/after action 2/);
  assert.match(await b.textContent(),/after action 1/);
  await draft.fill('');
  await moment.getByRole('button',{name:'Draft with Game Economy Designer'}).tap();
  assert.equal(await box.locator('select').inputValue(),'@game-economy-designer');
  assert.match(await draft.inputValue(),/A Playtest .*5 XP.*B Playtest .*0 XP/);
  assert.doesNotMatch(await draft.inputValue(),/Workshop|Ore|Alloy|Refine|Core/);
  await hold.tap();
  assert.equal(await moment.locator('dd').count(),0);
  await page.keyboard.press('Escape');
  await page.goto(origin+project+'/levels?genre=stealth');
  await page.locator('[data-lv-watch]').tap();
  await page.locator('[data-lv-seek]').fill('84');
  await pick();
  assert.match(await choices.first().textContent(),/^Route replay .*1\.4 s/);
  assert.equal(await moment.locator('dd').count(),0);
  assert.match(await moment.textContent(),/own inputs/);
  await hold.tap();
  assert.doesNotMatch((await choices.allTextContents()).join(' '),/stock|undefined/);
  await page.keyboard.press('Escape');
  await page.locator('[data-lv-take]').tap();
  await page.locator('[data-lv-pause]').tap();
  await page.locator('.gb-coach').tap();
  if(!await box.evaluate(b=>b.open))await box.locator(':scope > summary').tap();
  const settings=box.locator('.gb-editor');
  if(await settings.evaluate(el=>el.open))await settings.locator('summary').tap();
  await settings.locator('summary').tap();
  await box.getByRole('button',{name:/^Assisted playtest .*First 84 ticks replayed/}).waitFor();
  assert.match(await a.textContent(),/^Route replay/);
  assert.match(await b.textContent(),/^Assisted playtest/);
  await moment.getByRole('button',{name:'Draft with Playability Specialist'}).tap();
  assert.match(await draft.inputValue(),/Route replay .* · B Assisted playtest .*without assistance/);
  await page.keyboard.press('Escape');
  await page.goto(origin+project+'/encounters');
  await page.locator('[data-ec-step]').tap();
  await page.locator('[data-ec-play="guard"]').tap();
  await pick();
  assert.match(await choices.first().textContent(),/Round 1.*Guard once on warning frames 80 to 101 .*early guard at 0/);
  const guardAt72=async()=>{
    await page.locator('[data-ec-step]').evaluate(button=>{
      button.click();
      for(let i=0;i<72;i++)button.click();
      document.querySelector('[data-ec-play=guard]').click();
      for(let i=72;i<103;i++)button.click();
    });
    await page.locator('.gb-coach').tap();
  };
  await page.keyboard.press('Escape');
  await page.locator('[data-ec-start]').tap();
  await page.locator('.gb-coach').tap();
  assert.equal(await page.locator('[data-ec-start]').textContent(),'Resume');
  await page.keyboard.press('Escape');
  await page.locator('[data-ec-reset]').tap();
  await guardAt72();
  await hold.tap();
  await page.keyboard.press('Escape');
  await page.locator('[data-ec-setting=guard]').selectOption('30');
  await guardAt72();
  assert.match(await a.textContent(),/health 2\/3.*80 to 101.*early guard at 72, hit/);
  assert.match(await b.textContent(),/health 3\/3.*72 to 101.*timed guard at 72, guarded/);
  assert.match(await moment.textContent(),/Guard window 22 → 30/);
  await moment.getByRole('button',{name:'Draft with Action Combat Designer'}).tap();
  assert.match(await draft.inputValue(),/A Playtest .*80 to 101.*B Playtest .*72 to 101.*Guard window 22 → 30/);
  assert.ok((await draft.inputValue()).length<=420);
  assert.ok(await page.locator('.gb-tutor').evaluate(d=>d.scrollWidth<=d.clientWidth));
});

test('repeat navigation rechecks shared styles and scripts without caching project pages or the signed-in finder',async t=>{
  const {origin,accessKey,projects:[project]}=await instance(t);
  const get=(path,headers)=>fetch(origin+path,{headers,redirect:'manual'});
  const [identity,gzip,brotli,other]=await Promise.all(['identity','gzip, br;q=0','gzip;q=0.4, BR','*;q=0, identity']
    .map(value=>get('/gamebrain.css',{'Accept-Encoding':value})));
  const tag=identity.headers.get('etag');
  assert.match(tag,/^W\/"[A-Za-z0-9_-]+"$/u);
  const original=await identity.bytes();
  for(const [response,coding] of [[gzip,'gzip'],[brotli,'br'],[other,null]]){
    assert.equal(response.status,200);
    assert.equal(response.headers.get('etag'),tag);
    assert.equal(response.headers.get('vary'),'Accept-Encoding');
    assert.equal(response.headers.get('content-encoding'),coding);
    assert.match(response.headers.get('cache-control'),/^private, no-cache, must-revalidate$/u);
    if(coding)assert.ok(+response.headers.get('content-length')<original.length/2);
    assert.deepEqual(await response.bytes(),original);
  }
  for(const trial of [tag,'*','"old", '+tag.slice(2)]){
    const hit=await get('/gamebrain.css',{'If-None-Match':trial});
    assert.equal(hit.status,304);
    assert.equal(hit.headers.get('etag'),tag);
    assert.equal(hit.headers.get('vary'),'Accept-Encoding');
    assert.equal((await hit.bytes()).length,0);
  }
  const denied=await get('/gamebrain.css',{'Accept-Encoding':'br;q=0, gzip;q=0, *;q=0'});
  assert.equal(denied.status,406);
  const miss=await get('/gamebrain.css',{'If-None-Match':'"different"','Accept-Encoding':'br;q=0.4, identity;q=1'});
  assert.equal(miss.headers.get('content-encoding'),null);
  assert.deepEqual(await miss.bytes(),original);
  for(const file of ['/studio-guide.js','/live-canvas.css','/register/takes.js','/story-fields.js','/register/matches.css',
    '/cast/three.core.js','/rooms/vendor/three.module.js','/cast/GLTFExporter.js','/cast/fflate.module.js','/look/mediabunny.min.mjs']){
    const first=await get(file,{'If-None-Match':tag});
    assert.equal(first.status,200);
    assert.match(first.headers.get('content-type'),file.endsWith('css')?/text\/css/u:/text\/javascript/u);
    const key=first.headers.get('etag');
    assert.ok(key&&key!==tag);
    await first.bytes();
    assert.equal((await get(file,{'If-None-Match':key})).status,304);
  }
  const three=await get('/cast/three.module.js');
  assert.equal(three.headers.get('cross-origin-resource-policy'),'same-origin');
  const validator=three.headers.get('etag');
  await three.bytes();
  for(const prefix of ['cast','harbor','story-lab','street','scout','rooms']){
    const again=await get('/'+prefix+'/vendor/three.module.js',{'If-None-Match':validator});
    assert.equal(again.status,304);
    assert.equal(again.headers.get('cross-origin-resource-policy'),'same-origin');
  }
  assert.ok((await get('/rooms/vendor/GLTFExporter.js')).status!==200);
  const signed=await fetch(origin+'/studio/sign-in',{method:'POST',redirect:'manual',headers:{origin},body:new URLSearchParams({key:accessKey})});
  const cookie=signed.headers.get('set-cookie').split(';')[0];
  const headers={'If-None-Match':'*','Accept-Encoding':'br',cookie};
  for(const path of [project,project+'/canvas',project+'/content/references?rules=coat','/gamebrain.css?query=private','/studio/jump.js']){
    const r=await get(path,headers);
    assert.equal(r.status,200,path);
    assert.equal(r.headers.get('cache-control'),'no-store',path);
    assert.equal(r.headers.get('etag'),null,path);
    assert.equal(r.headers.get('content-encoding'),path.endsWith('.js')||path.startsWith('/gamebrain.css')?'br':null,path);
    await r.bytes();
  }
  assert.equal((await get('/studio/jump.js',{'If-None-Match':'*'})).status,303);
});

test('the shared shell permits the exact guide script on otherwise script-free pages', async t => {
  const {origin} = await instance(t);
  const script = await fetch(origin + '/studio-guide.js');
  assert.equal(script.headers.get('cross-origin-resource-policy'), 'same-origin');
  const hash = 'sha256-' + createHash('sha256').update(await script.bytes()).digest('base64');
  for (const path of ['/', '/community', '/studio/sign-in']) {
    const response = await fetch(origin + path);
    const markup = await response.text();
    assert.ok(markup.includes('integrity="' + hash + '"'));
    const policy = response.headers.get('content-security-policy');
    assert.equal(policy.split('; ').find(p => p.startsWith('script-src ')), "script-src '" + hash + "'");
    assert.ok(policy.includes("default-src 'none'"));
  }
});

test('local teaching respects drafts, keyboard focus, small screens and subscription boundaries',
  {skip: !process.env.GAMEBRAIN_TEST_CHROMIUM, timeout: 45000}, async t => {
    const {origin, accessKey, projects} = await instance(t);
    const {chromium} = await import('playwright-core');
    const browser = await chromium.launch({executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true});
    t.after(() => browser.close());
    const page = await browser.newPage({viewport: {width: 360, height: 740}, reducedMotion: 'reduce'});
    page.setDefaultTimeout(4000);
    await page.goto(origin+'/studio/sign-in');
    await page.getByRole('button',{name:'Studio sign-in guide'}).click();
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('button',{name:'Open Studio'}).count(),1);
    await page.request.post(origin + '/studio/sign-in', {form: {key: accessKey}, headers: {origin}, maxRedirects: 0});
    const failures = [];
    page.on('pageerror', e => failures.push(e.message));
    await page.route('**/*', route => {
      const request = route.request();
      if (new URL(request.url()).origin === origin && request.method() === 'GET') return route.continue();
      failures.push(request.method());
      return route.abort();
    });
    const open = page.getByRole('button', {name: 'Open Studio guide'});
    const panel = page.locator('.gb-tutor');
    const act = name => panel.getByRole('button', {name, exact: true}).click();
    const visit = async path => {
      await page.goto(origin + path);
      await open.waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, path);
    };
    for (const path of ['/', '/community', '/studio', '/studio/idea', '/studio/idea/video',
      '/studio/library', projects[0], projects[0] + '/team', projects[0] + '/providers']) {
      await visit(path);
      await open.click();
      assert.ok(await panel.isVisible());
      assert.ok(await panel.evaluate(node => node.scrollWidth <= node.clientWidth));
      await page.keyboard.press('Escape');
      assert.ok(await open.evaluate(node => node === document.activeElement));
    }
    await open.click();
    await act('Hide floating guide');
    await visit('/studio/idea/video');
    assert.equal(await open.getAttribute('data-dock'), 'off');
    const brief = page.locator('main textarea[name=brief]').first();
    await brief.fill('Wait for the green signal.');
    await open.click();
    await act('Float guide');
    await open.click();
    await act('Show me where');
    assert.ok(await brief.evaluate(node => node === document.activeElement));
    assert.equal(await brief.inputValue(), 'Wait for the green signal.');
    for (const [i, project] of projects.entries()) {
      await page.setViewportSize({width: i ? 1280 : 320, height: i ? 820 : 640});
      await visit(project + '/canvas');
      const note = page.locator('#lc-text');
      await open.click();
      assert.match(await panel.locator('h2').innerText(), i ? /player/iu : /shots/iu);
      if (i) {
        await act('Move left');
        assert.equal(await open.getAttribute('data-dock'), 'left');
      }
      await panel.locator('.gb-ask summary').click();
      const question = panel.getByRole('searchbox');
      await question.fill('How can I use Claude?');
      await act('Find a working client');
      assert.match(await panel.locator('.gb-tip').innerText(), /Antigravity/);
      await panel.locator('.gb-ask summary').click();
      const text = 'Can the editor explain the cut? <b>Just a question</b>';
      await question.fill(text);
      await act('Use my question as the team draft');
      await act('Move draft to Canvas');
      assert.equal(await note.inputValue(), text);
      assert.ok(await note.evaluate(node => node === document.activeElement));
      await open.click();
      await panel.locator('textarea').fill('Another thought');
      await act('Move draft to Canvas');
      assert.match(await panel.getByRole('status').innerText(), /unchanged/);
      assert.equal(await note.inputValue(), text);
      await page.keyboard.press('Escape');
      await note.fill('');
    }
    // Simulate the observed Editor response in an isolated, narrow Canvas.
    await page.setViewportSize({width: 320, height: 690});
    await page.evaluate(() => localStorage.removeItem('gamebrain.guide.v1'));
    const recent = [{id: 'check', kind: 'handoff', author: 'Editor',
      created_at: '2026-12-20T12:00:00Z', body: 'Sound cue enters at frame 45 (0:09), timed with hand movement.'}];
    const {posts} = liveCanvasFeed('studio', {recent}, [], {});
    // The isolated reply is fixed for this layout check. A poll with an
    // unchanged ETag has no JSON body and must not replace our fixture.
    await page.route('**/canvas/feed*', route => route.fulfill({status: 304}));
    await visit(projects[0] + '/canvas');
    await page.locator('[data-posts]').evaluate((node, html) => { node.innerHTML = html; }, posts);
    await page.locator('.lc-frame-check summary').click();
    assert.ok(await page.locator('.lc-frame-check').evaluate(node => node.clientWidth >= node.scrollWidth));
    await page.waitForFunction(() => {
      const guide = document.querySelector('.gb-coach').getBoundingClientRect();
      const controls = document.querySelectorAll('.lc-frame-check table, [data-compose] a, #lc-text');
      return [...controls].every(el => {
        const box = el.getBoundingClientRect();
        return box.left >= guide.right || box.right <= guide.left || box.top >= guide.bottom || box.bottom <= guide.top;
      });
    });
    // Changing a scene to play mode can cover all eight docking points
    // without a scroll, a focus change or a viewport resize.
    await visit('/studio');
    const preference = await page.evaluate(() => localStorage.getItem('gamebrain.guide.v1'));
    for (const [width,height] of [[320,640],[360,740],[375,812],[320,690]]) {
      await page.setViewportSize({width,height});
      await page.waitForFunction(() => {
        const guide = document.querySelector('.gb-coach');
        const box = guide.getBoundingClientRect();
        return guide.dataset.dock !== 'off' && box.top >= 0 && box.bottom <= innerHeight &&
          [...document.querySelectorAll('.studio-entry a, .idea-start button, .studio-entry label[for=idea-brief], #idea-note, #idea-brief')].every(control => {
            const r = control.getBoundingClientRect();
            return box.left >= r.right || box.right <= r.left || box.top >= r.bottom || box.bottom <= r.top;
          });
      });
    }
    const dock = await open.getAttribute('data-dock');
    assert.notEqual(dock, 'off');
    const headerHeight = () => page.locator('.site-header').evaluate(node => node.offsetHeight);
    const originalHeight = await headerHeight();
    await page.locator('main').evaluate(node => {
      const game = document.createElement('iframe');
      game.id = 'full-player';
      Object.assign(game.style, {position:'fixed',inset:'0',width:'100vw',height:'100vh'});
      node.append(game);
    });
    await page.locator('body > .gb-coach[data-dock=off]').waitFor({state:'attached'});
    assert.equal(await headerHeight(), originalHeight);
    assert.equal(await page.evaluate(() => localStorage.getItem('gamebrain.guide.v1')), preference);
    const heightWithFooter = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.locator('#full-player').evaluate(node => node.remove());
    await page.locator('.gb-coach[data-dock=' + dock + ']').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollHeight), heightWithFooter);
    assert.equal(await headerHeight(), originalHeight);
    assert.deepEqual(failures, []);
  });
