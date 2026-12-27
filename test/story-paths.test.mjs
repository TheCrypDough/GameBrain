import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {createWebBuilds} from '../src/web-build.mjs';
import {studio} from './fixtures/scene-studio.mjs';
import {nextMorning,register,postage} from './fixtures/story-crossing.mjs';
import {borrowedHour} from '../src/story-lab/borrowed-hour.mjs';
import {publicScene} from '../src/story-lab/scene.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;

async function setUp(t,intercept){
  const root=await mkdtemp(join(tmpdir(),'gb-story-paths-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const storageDirectory=join(root,'web'),webBuilds=createWebBuilds({storageDirectory});
  const host=await studio(t,{webBuilds:intercept?intercept(webBuilds):webBuilds});
  const sample=nextMorning(host);
  const url=host.base+'/'+sample.first.id+'/paths';
  const build=changes=>host.send(url,{intent:'build',...sample.fields,...changes});
  return {...host,...sample,root,url,webBuilds,storageDirectory,build};
}

function reapprove(lab,p,take){
  const previous=lab.open(p,take.id).reviews[0],id=randomUUID();
  lab.review(p,take.id,{id,prior:previous.id,decision:'approve',answers:previous.answers,note:'Reviewed again.'});
  return take.id+'.'+id;
}

test('story paths require current same-project author decisions, including on a single scene',async t=>{
  const {first,right,left,save,send,url,base,p,other,fields,build,store}=await setUp(t);
  const path=base+'/'+first.id;
  assert.match(await (await send(path)).text(),/data-connect-story/u);
  const unapproved=save({...borrowedHour,title:'Do not offer this scene'},null);
  assert.doesNotMatch(await (await send(url)).text(),/Do not offer this scene/u);
  assert.equal((await send(base+'/'+unapproved.id+'/paths')).status,409);
  assert.equal((await send(url.replace(p,other))).status,404);
  assert.equal((await send(url,{intent:'rehearse',...fields},false)).status,401);
  assert.equal((await send(url,{intent:'build',...fields},true,'https://other.invalid')).status,403);
  assert.equal((await build({branch:'bogus'})).status,400);
  for(const changes of [{left:'..'},{right:first.id+'.'+fields.review},
    {left:left.id+'.'+fields.review},{left:unapproved.id+'.'+randomUUID()},{review:randomUUID()}])
    assert.equal((await build(changes)).status,409);
  const foreign=store.storyLab.save(other,{id:randomUUID(),scene:register,parent:null,fact:null});
  assert.equal((await build({right:foreign.id+'.'+fields.right.split('.')[1]})).status,404);
  const page=await send(url,{intent:'rehearse',...fields});
  assert.equal(page.status,200);
  assert.match(await page.text(),/data-path-build/u);
  assert.deepEqual(store.projectDetails(p).revisions,[]);
  save({...right.scene,title:'Newer'},undefined,right.id);
  assert.equal((await build()).status,409);
  assert.equal((await build({right:'',left:''})).status,303);
  save(first.scene,undefined,first.id);
  assert.equal((await build({right:'',left:''})).status,409);
  assert.equal((await send(url)).status,409);
});

test('the private browser version pins both approvals and contains only selected public data',async t=>{
  const {first,left,right,layout,office,fields,build,p,store,lab,send,url,storageDirectory}=await setUp(t);
  const result=await build();
  assert.equal(result.status,303);
  const play=result.headers.get('location');
  assert.match(play,/\/revisions\/[a-f0-9-]+\/play$/u);
  assert.equal((await build()).headers.get('location'),play);
  assert.equal(store.projectDetails(p).revisions.length,1);
  assert.deepEqual(store.catalog(),[]);
  assert.equal((await send(play,undefined,false)).headers.get('location'),'/studio/sign-in');
  const revision=play.split('/').at(-2),saved=store.revisionWebBuild(p,revision).build;
  const download=await send(play+'/export?format=html');
  assert.equal(download.status,200);
  const html=await download.text();
  const pinned=data=>JSON.parse(Buffer.from(data.match(/id="file:scene\.json">([\w+/=]+)/u)[1],'base64'));
  const selected=pinned(html);
  assert.deepEqual(selected,JSON.parse(JSON.stringify({scenes:[first,left,right].map(take=>publicScene(take.scene,take.location)),
    next:{left:1,right:2}})));
  for(const value of [p,layout.id,office.id,fields.review,first.id,fields.left,fields.right,
    'Private school floor plan','Private post office','Private author','Hidden author notes',
    first.scene.prose,left.scene.secret,right.scene.pov]){
    assert.ok(!JSON.stringify(selected).includes(value)&&!html.includes(value));
  }
  assert.equal(saved.files.length,1);
  assert.equal(saved.provenance.source,'story-paths');
  assert.equal((await readFile(join(storageDirectory,saved.id,'index.html'),'utf8')),html);
  const partial=await build({right:''});
  const partialData=pinned(await (await send(partial.headers.get('location')+'/export?format=html')).text());
  assert.deepEqual(partialData.next,{left:1,right:null});
  assert.equal(partialData.scenes.length,2);
  assert.ok(!JSON.stringify(partialData).includes(postage.title));
  const shared=store.storyPaths.plan(p,first.id,{...fields,right:fields.left});
  assert.deepEqual(shared.data.next,{left:1,right:1});
  assert.equal(shared.data.scenes.length,2);
  const changed=reapprove(lab,p,left);
  assert.equal((await build()).status,409);
  assert.match(await (await send(url)).text(),/An approval changed/u);
  const newPlay=(await build({left:changed})).headers.get('location');
  assert.notEqual(newPlay,play);
  assert.equal(await (await send(play+'/export?format=html')).text(),html);
  assert.deepEqual(store.catalog(),[]);
});

test('changing just a follow-up approval during assembly leaves no files or revision',async t=>{
  let expire;
  const {lab,left,p,store,storageDirectory,build}=await setUp(t,host=>({...host,
    async verify(record){await host.verify(record);expire()}
  }));
  expire=()=>reapprove(lab,p,left);
  assert.equal((await build()).status,409);
  assert.deepEqual(store.projectDetails(p).revisions,[]);
  assert.deepEqual(await readdir(storageDirectory),[]);
});

test('preview, sandbox and offline file play both second scenes and every ending',{skip:!chrome},async t=>{
  const {url,origin,accessKey,fields,send,root}=await setUp(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(12000);
  const errors=[],network=[];
  page.on('pageerror',e=>errors.push(e.message));
  const auth=await page.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{Origin:origin},maxRedirects:0});
  assert.equal(auth.status(),303);
  const set=(key,value)=>page.locator('select[name='+key+']').selectOption(value);
  const go=s=>page.locator(s).click();
  const ready='[data-story-run][data-ready]';
  const visible='[data-stage]:not([hidden]) ';
  await page.goto(origin+url);
  for(const key of ['left','right'])await set(key,fields[key]);
  assert.deepEqual(await page.locator('[data-next-line]').allTextContents(),[register.opening,postage.opening]);
  await go('[data-path-preview]');
  await page.locator(ready).waitFor();
  await go('[data-play-story]');
  await page.locator('main').evaluate(main=>main.dispatchEvent(new Event('gamebrain:guide')));
  assert.equal(await page.locator(visible+'[data-pause]').textContent(),'Continue');
  await set('left','');
  assert.equal(await page.locator('[data-path-build]').isDisabled(),true);
  assert.equal(await page.locator('[data-path-refresh]').isVisible(),true);
  await set('left',fields.left);
  await go('[data-path-build]');
  const frame=page.frameLocator('iframe');
  await frame.locator(ready).waitFor();
  await frame.locator('[data-play-story]').click();
  await frame.locator(visible+'[data-skip]').click();
  assert.equal(await frame.locator(visible+'[data-line]').textContent(),borrowedHour.reminder);
  const path=new URL(page.url()).pathname;
  const file=join(root,'movie.html');
  const response=await send(path+'/export?format=html');
  assert.equal(response.status,200);
  await writeFile(file,Buffer.from(await response.arrayBuffer()));
  await page.goto(origin+url);
  await go('[data-reuse-paths]');
  for(const key of ['left','right'])assert.equal(await page.locator('select[name='+key+']').inputValue(),fields[key]);
  await go('[data-path-preview]');
  await page.locator(ready).waitFor();
  assert.equal(await page.locator('[data-path-saved]').getAttribute('href'),path);
  await set('right','');
  assert.equal(await page.locator('[data-path-saved]').isVisible(),false);
  await go('[data-path-preview]');
  await page.locator(ready).waitFor();
  await go('[data-play-story]');
  await go(visible+'[data-skip]');
  await go(visible+'[data-choice=right]');
  for(let n=0;n<2;n++)await go(visible+'[data-next-beat]');
  await go('[data-watch-route]');
  for(let n=0;n<4;n++)await go(visible+'[data-next-beat]');
  assert.ok(await page.locator('[data-path-end]').isVisible());
  assert.equal(await page.locator(visible+'[data-line]').textContent(),borrowedHour.rightLater);

  await page.goto('about:blank');
  page.on('request',r=>{if(/^https?:/u.test(r.url()))network.push(r.url())});
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(file).href);
  await page.locator(ready).waitFor();
  const line=s=>page.locator(visible+s).textContent();
  const next=()=>go(visible+'[data-next-beat]');
  async function decide(key,scene){
    assert.equal(await line('[data-frame]'),'F'+scene.handoff);
    assert.equal(await line('[data-clue]'),scene.clue);
    assert.equal(await page.locator(visible+'[data-walk]').isVisible(),true);
    await go(visible+'[data-choice="'+key+'"]');
    assert.equal(await line('[data-line]'),scene[key+'Reply']);
    await next();
    assert.equal(await line('[data-line]'),scene[key+'Later']);
    await next();
  }
  await go('[data-play-story]');
  await go(visible+'[data-skip]');
  for(const [arm,follow] of [['left',register],['right',postage]]){
    for(const choice of ['left','right']){
      assert.equal(await page.locator('[data-earlier]').isVisible(),false);
      await decide(arm,borrowedHour);
      assert.equal(await page.locator('[data-path-title]').textContent(),follow.title);
      assert.equal(await page.locator('[data-earlier]').textContent(),borrowedHour[arm]+' · '+borrowedHour[arm+'Value']);
      assert.equal(await line('[data-frame]'),'F000');
      assert.equal(await line('[data-line]'),follow.opening);
      assert.equal(await line('[data-pause]'),'Continue');
      await go(visible+'[data-skip]');
      assert.equal(await line('[data-line]'),follow.reminder);
      await decide(choice,follow);
      assert.equal(await page.locator('[data-path-end]').isVisible(),true);
      assert.equal(await page.locator('[data-final-choice]').textContent(),follow[choice]+' · '+follow[choice+'Value']);
      await go('[data-watch-route]');
      for(let n=0;n<4;n++)await next();
      assert.equal(await page.locator('[data-path-title]').textContent(),follow.title);
      for(let n=0;n<4;n++)await next();
      assert.equal(await line('[data-line]'),follow[choice+'Later']);
      await go('[data-reconsider]');
      assert.equal(await page.locator('[data-path-end]').isVisible(),false);
      assert.equal(await page.locator('[data-stage]:visible').count(),1);
      assert.ok(await page.locator(visible+'canvas').evaluate(node=>document.activeElement===node));
    }
  }
  await page.setViewportSize({width:320,height:720});
  await go('[data-watch-story]');
  for(const story of [borrowedHour,postage]){
    for(let i=0;i<4;i++)await next();
    assert.equal(await page.locator(visible+'[data-control]').isVisible(),false);
  }
  assert.equal(await line('[data-line]'),postage.rightLater);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  assert.deepEqual(network,[]);
  assert.deepEqual(errors,[]);
});
