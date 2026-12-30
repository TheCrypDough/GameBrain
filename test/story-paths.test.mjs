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
import {borrowedHour,tideMarks} from '../src/story-lab/borrowed-hour.mjs';
import {publicScene,sceneExample} from '../src/story-lab/scene.mjs';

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

test('a changed motive traces exact earlier choices, later clues and payoffs without moving a saved edition',async t=>{
  const {store,p,other,lab,first,left,right,fields,build,save,send,base}=await setUp(t);
  const next=lab.save(p,{parent:null,id:randomUUID(),scene:register,fact:null,
    after:first.id+'.'+fields.review+'.left'});
  const written=save({...next.scene,title:'Later <draft>',clue:'A strip of blue cloth.'},null,next.id);
  const result=await build();
  assert.equal(result.status,303);
  const edited=save({...left.scene,title:'Another edit'},undefined,left.id);
  const changed=save({...first.scene,want:'Keep the new passenger out of danger.'},undefined,first.id);
  const links=store.storyPaths.laterScenes(p,changed.id);
  assert.equal(links.length,3);
  assert.ok(links.every(link=>link.from===first.id));
  assert.equal(links.find(link=>!link.edition).to,written.id);
  assert.equal(links.find(link=>link.edition&&link.arm==='left').to,left.id);
  assert.equal(links.find(link=>link.edition&&link.arm==='right').to,right.id);
  assert.ok(links.every(link=>link.to!==edited.id));
  assert.deepEqual(store.storyPaths.laterScenes(other,changed.id),[]);
  const html=await (await send(base+'/'+changed.id)).text();
  assert.match(html,/A strip of blue cloth/);
  assert.match(html,/Later &lt;draft&gt;/);
  assert.ok(!html.includes('Hidden author notes.'));
  const after=save({...changed.scene,voice:'Ask quiet questions.'},undefined,changed.id);
  assert.deepEqual(store.storyPaths.laterScenes(p,after.id),links);
  assert.equal(lab.open(p,first.id).reviews[0].id,fields.review);
  assert.deepEqual(lab.open(p,first.id).scene,first.scene);
});

test('the author can vary a motive, hand control back with or without Skip and keep both the prose and board',
 {skip:!chrome,timeout:36000},async t=>{
  const {store,p,lab,origin,accessKey,base,approve}=await studio(t);
  const scene={...sceneExample,style:'cards'},book=store.manuscript;
  const chapter=book.save(p,{id:randomUUID(),title:'The signal',parent:null,body:scene.prose});
  const decision=randomUUID();
  book.decide(p,{id:decision,revision:chapter.id,action:'approve',prior:null});
  const first=lab.save(p,{parent:null,id:randomUUID(),scene,fact:null,passage:{decision,start:0,end:scene.prose.length}});
  const review=approve(first),board=lab.board(p,first.id);
  const next=lab.save(p,{parent:null,id:randomUUID(),scene:{...scene,title:'The broken oar',
    opening:'The oar is split clean through. There is blue paint on the blade.',
    clue:'A blue boat waits at the pier.',reminder:'The paint matches the boat at the pier.'},fact:null,
    after:first.id+'.'+review+'.right'});
  const revised=lab.save(p,{id:randomUUID(),parent:first.id,fact:null,
    scene:{...scene,want:'Keep the second boat from spotting the reef.'}});
  assert.deepEqual(revised.impact.changed,['want']);
  for(const key of ['clue','reminder','echo','line','leftLater','rightLater'])assert.ok(revised.impact.revisit.includes(key));
  assert.equal(revised.passage.decision,decision);
  const browser=await (await import('playwright-core')).chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{origin},maxRedirects:0});
  await page.goto(origin+base+'/'+revised.id);
  const ui=s=>page.locator(s);
  await ui('[data-following] summary').first().tap();
  assert.match(await ui('[data-following] summary').first().innerText(),/1 linked choice$/);
  assert.equal(await ui('[data-later] a[href$="/'+next.id+'"]').count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  for(const [how,branch] of [['watch','left'],['skip','right'],['skip','left'],['watch','right']]){
    await ui('[data-handoff='+how+']').tap();
    assert.equal(await ui('[data-theater] [data-control]').isVisible(),true);
    assert.equal(await ui('[data-theater] [data-line]').innerText(),how==='skip'?scene.reminder:scene.line);
    assert.equal(await ui('[data-theater] [data-clue]').innerText(),scene.clue);
    assert.equal(await ui('[data-theater] [data-frame]').innerText(),'F'+scene.handoff);
    if(branch==='left'){
      await ui('.gb-coach').tap();
      const moment=ui('.gb-moment'),line=ui('.gb-specialist textarea');
      assert.ok(await moment.isVisible());
      assert.equal(await ui('.gb-tutor h2').innerText(),'Check what the player knows');
      if(how==='watch'){
        assert.match(await moment.textContent(),/Clue at F.*Control at F/);
        await moment.locator('button').tap();
        assert.equal(await ui('.gb-specialist select').inputValue(),'@playable-film-assembly-specialist');
        await line.fill('Keep my draft.');
      }else{
        assert.equal(await moment.locator('strong').textContent(),'After Skip · Control at F'+scene.handoff+' · 24 fps');
        await moment.locator('button').tap();
        assert.equal(await ui('.gb-specialist select').inputValue(),'@playability-specialist');
        assert.match(await line.inputValue(),/^Keep my draft\.\nAfter Skip/);
        assert.ok(!(await line.inputValue()).includes(scene.reminder));
        assert.ok(!(await line.inputValue()).includes(scene.clue));
        await line.fill('x'.repeat(420));
        await moment.locator('button').tap();
        assert.match(await moment.locator('small').innerText(),/unchanged/);
        assert.equal(await line.inputValue(),'x'.repeat(420));
      }
      await page.keyboard.press('Escape');
    }
    await ui('[data-theater] [data-choice='+branch+']').tap();
    await ui('[data-theater] [data-next-beat]').tap();
    assert.equal(await ui('[data-theater] [data-line]').innerText(),scene[branch+'Later']);
    await ui('[data-theater] a[href="#consequences"]').tap();
  }
  assert.equal(book.open(p,chapter.id).body,scene.prose);
  assert.equal(book.open(p,chapter.id).accepted.id,decision);
  assert.equal(lab.open(p,first.id).board.id,board.id);
  assert.equal(lab.open(p,revised.id).status,'draft');
  assert.deepEqual(errors,[]);
});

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

const excerpt='“I thought I’d know which boat he was on.”\n\nThe brass dial read <east & west>.'+
  '\n\nWhere would a ferry go after its final crossing?'.repeat(8);
function fromBook(host){
  const {store,p,lab,approve,base}=host;
  const revision=randomUUID(),decision=randomUUID();
  const before='Not for the audience. ',body=before+excerpt+'\nThe answer in the last chapter.';
  store.manuscript.save(p,{id:revision,parent:null,title:'Private book title',body});
  store.manuscript.decide(p,{id:decision,revision,action:'approve',prior:null});
  const passage={decision,start:before.length,end:before.length+excerpt.length};
  const first=lab.save(p,{id:randomUUID(),parent:null,scene:borrowedHour,fact:null,passage},tideMarks);
  const fields={...host.fields,review:approve(first)};
  const url=base+'/'+first.id+'/paths';
  const {token}=store.storyPaths.plan(p,first.id,fields).reading;
  return {first,revision,decision,fields,url,token};
}

test('only explicit consent for the current selection adds the excerpt to a separate private version',async t=>{
  const host=await setUp(t);
  const {p,other,send,store,lab,left}=host;
  const {first,fields,decision,revision,url,token}=fromBook(host);
  const edition={intent:'reading',...fields,passage:token};
  const ordinary={intent:'build',...fields};
  assert.equal((await send(url,{intent:'reading',...fields})).status,400);
  assert.equal((await send(url,{...ordinary,passage:token})).status,400);
  assert.equal((await send(url,edition,false)).status,401);
  assert.equal((await send(url,edition,true,'https://other.invalid')).status,403);
  assert.equal((await send(url.replace(p,other),edition)).status,404);
  assert.equal((await send(host.url,{...edition,...host.fields})).status,409);
  // An oversized submission is rejected before checking the approval.
  assert.equal((await send(url,{...edition,passage:'x'.repeat(641)})).status,413);
  const wrong=(token[0]==='f'?'e':'f')+token.slice(1);
  for(const change of [{passage:excerpt.split('\n')[0]},{passage:wrong},
    {left:''},{right:fields.left},{review:randomUUID()}])
    assert.equal((await send(url,{...edition,...change})).status,409);
  assert.deepEqual(store.projectDetails(p).revisions,[]);
  const save=async fields=>{
    const res=await send(url,fields);
    assert.equal(res.status,303);
    return res.headers.get('location');
  };
  const audience=await save(edition),plain=await save(ordinary);
  assert.equal(await save(edition),audience);
  assert.equal(await save(ordinary),plain);
  assert.notEqual(audience,plain);
  const format=path=>store.revisionWebBuild(p,path.split('/').at(-2)).build.storyPaths.format;
  assert.equal(format(audience),'reading-v1');
  assert.equal(format(plain),undefined);
  assert.equal(store.projectDetails(p).revisions.length,2);
  assert.deepEqual(store.catalog(),[]);
  const data=html=>JSON.parse(Buffer.from(html.match(/id="file:scene\.json">([\w+/=]+)/u)[1],'base64'));
  const file=async path=>(await send(path+'/export?format=html')).text();
  const html=await file(audience),regular=await file(plain);
  assert.deepEqual(data(html),{...data(regular),passage:excerpt});
  assert.ok(!Object.hasOwn(data(regular),'passage'));
  assert.doesNotMatch(regular,/data-reader/u);
  assert.match(html,/data-reader/u);
  for(const value of [token,first.id,decision,revision,p,'Not for the audience','The answer in the last chapter',
    'Private book title','Hidden author notes',first.scene.prose,first.scene.secret,left.scene.prose]){
    assert.ok(!JSON.stringify(data(html)).includes(value)&&!html.includes(value));
  }
  const current=reapprove(lab,p,left);
  assert.equal((await send(url,{...edition,left:current})).status,409);
  store.manuscript.decide(p,{id:randomUUID(),revision,action:'withdraw',prior:decision});
  assert.equal((await send(url,edition)).status,409);
  assert.equal(await file(audience),html);
});

test('withdrawing the passage while packaging a reading leaves the project and disk untouched',async t=>{
  let withdraw;
  const host=await setUp(t,web=>({...web,async verify(build){await web.verify(build);withdraw()}}));
  const {p,store,send,storageDirectory}=host;
  const {fields,decision,revision,url,token}=fromBook(host);
  withdraw=()=>store.manuscript.decide(p,{id:randomUUID(),revision,action:'withdraw',prior:decision});
  assert.equal((await send(url,{...fields,intent:'reading',passage:token})).status,409);
  assert.deepEqual(store.projectDetails(p).revisions,[]);
  assert.deepEqual(await readdir(storageDirectory),[]);
});

test('a reader returns from the passage to the same decision in the private player and offline',
  {skip:!chrome,timeout:110000},async t=>{
    const host=await setUp(t);
    const {fields,url}=fromBook(host);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true,reducedMotion:'reduce',colorScheme:'light'});
    page.setDefaultTimeout(12000);
    const errors=[],network=[];
    page.on('pageerror',e=>errors.push(e.message));
    const auth=await page.request.post(host.origin+'/studio/sign-in',{form:{key:host.accessKey},headers:{Origin:host.origin},maxRedirects:0});
    assert.equal(auth.status(),303);
    const el=s=>page.locator(s);
    const set=(k,v)=>el('select[name='+k+']').selectOption(v);
    await page.goto(host.origin+url.slice(0,-'/paths'.length));
    await el('[data-preview-reading]').click();
    await el('[data-reading-path] blockquote').waitFor();
    assert.equal(await el('[data-reading-path] blockquote').textContent(),excerpt);
    assert.equal(host.store.projectDetails(host.p).revisions.length,0);
    for(const key of ['left','right'])await set(key,fields[key]);
    await el('[data-path-preview]').click();
    await el('[data-story-run][data-ready]').waitFor();
    await el('[data-reading-path] summary').click();
    assert.equal(await el('[data-reading-path] blockquote').textContent(),excerpt);
    const confirm=el('[name=passage]');
    assert.ok(!await confirm.isChecked());
    await confirm.check();
    await set('right','');
    assert.ok(await el('[data-reading-path]').isHidden());
    await set('right',fields.right);
    assert.ok(!await confirm.isChecked());
    await confirm.check();
    await el('[data-reading-path] button').click();
    const frame=page.frameLocator('iframe');
    await frame.locator('[data-words]').filter({hasText:'brass dial'}).waitFor();
    assert.equal(await frame.locator('[data-words]').textContent(),excerpt);
    await frame.locator('[data-open=film]').click();
    await frame.locator('[data-story-run][data-ready]').waitFor();
    assert.equal(await frame.locator('[data-watch-story]').getAttribute('aria-pressed'),'true');
    const path=new URL(page.url()).pathname;
    const file=join(host.root,'reading.html');
    const response=await host.send(path+'/export?format=html');
    assert.equal(response.status,200);
    await writeFile(file,Buffer.from(await response.arrayBuffer()));
    await page.goto('about:blank');
    page.on('request',r=>{if(/^https?:/u.test(r.url()))network.push(r.url())});
    await page.context().setOffline(true);
    await page.goto(pathToFileURL(file).href);
    await el('[data-words]').filter({hasText:'brass dial'}).waitFor();
    assert.equal(await el('[data-words]').textContent(),excerpt);
    assert.equal(await el('[data-words] east').count(),0);
    await el('[data-dark]').click();
    assert.equal(await el('[data-dark]').getAttribute('aria-pressed'),'true');
    await el('[data-larger]').click();
    for(const width of [1280,768,375,320]){
      await page.setViewportSize({width,height:740});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      const play=await el('[data-open=play]').boundingBox();
      assert.ok(play.y>=0&&play.y+play.height<=740);
    }
    const visible='[data-stage]:not([hidden]) ';
    const cue=field=>el(visible+'[data-'+field+']').textContent();
    const line=()=>page.evaluate(()=>document.querySelector('[data-words]').getBoundingClientRect().top-
      document.querySelector('.reading-actions').getBoundingClientRect().bottom);
    await page.evaluate(()=>scrollTo(0,630));
    const bookmark=await line();
    assert.ok(bookmark<0);
    await el('[data-open=play]').click();
    await el(visible+'[data-skip]').click();
    assert.equal(await cue('line'),borrowedHour.reminder);
    await el('[data-read-again]').click();
    assert.ok(await el('[data-reading-screen]').isHidden());
    assert.equal(await el('[data-larger]').getAttribute('aria-pressed'),'true');
    assert.equal(await el('[data-dark]').getAttribute('aria-pressed'),'true');
    assert.ok(Math.abs(await line()-bookmark)<2);
    await el('[data-resume]').click();
    assert.equal(await cue('frame'),'F228');
    assert.equal(await cue('line'),borrowedHour.reminder);
    await el(visible+'[data-choice=left]').click();
    for(let i=0;i<2;i++)await el(visible+'[data-next-beat]').click();
    assert.equal(await cue('line'),register.opening);
    await el(visible+'[data-skip]').click();
    await el('[data-read-again]').click();
    await el('[data-resume]').click();
    assert.equal(await cue('line'),register.reminder);
    await el(visible+'[data-choice=right]').click();
    for(let i=0;i<2;i++)await el(visible+'[data-next-beat]').click();
    assert.ok(await el('[data-watch-route]').isVisible());
    await el('[data-read-again]').click();
    await el('[data-open=film]').click();
    for(let i=0;i<8;i++)await el(visible+'[data-next-beat]').click();
    assert.equal(await cue('line'),postage.rightLater);
    assert.deepEqual(network,[]);
    assert.deepEqual(errors,[]);
  });
