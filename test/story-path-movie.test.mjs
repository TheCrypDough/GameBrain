import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {studio} from './fixtures/scene-studio.mjs';
import {nextMorning,register,postage} from './fixtures/story-crossing.mjs';
import {borrowedHour} from '../src/story-lab/borrowed-hour.mjs';
import {moviePlan,movieSize} from '../src/story-lab/path-movie.mjs';
import {filmStamp} from '../src/story-lab/film.mjs';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {createWebBuilds} from '../src/web-build.mjs';
import {filmOutcomes} from '../src/film-outcomes.mjs';
import {inspectMedia} from '../src/inspect-media.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const enabled=!!chrome&&process.env.GAMEBRAIN_TEST_FFMPEG==='1';

async function setup(t,{live=false,intercept=()=>{},short=false}={}){
  const root=await mkdtemp(join(tmpdir(),'gb-linked-movie-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const directory=join(root,'builds'),webBuilds=createWebBuilds({storageDirectory:directory});
  const calls=[];
  const filmPrinter=live?createFilmPrinter({enabled:true,scratchRoot:root,browser:chrome}):{
    ready:true,progress:key=>key.endsWith('/linked-movie')?{done:20,total:30}:null,
    async print({plan,range,source,check,save}){
      assert.equal(source,'story-branch');
      check();
      calls.push({plan,range});
      const path=join(root,'clip.mp4'),data=Buffer.from('0000ftyp'+'C'.repeat(150)+calls.length);
      await writeFile(path,data);
      const report={version:1,status:'verified',closed:true,stamp:filmStamp(plan),start:range.start,end:range.end,
        branch:plan.branch,fps:24,frames:range.end-range.start,bytes:data.length};
      await intercept(calls.length,report);
      return save({path},report);
    }
  };
  const host=await studio(t,{filmPrinter,webBuilds});
  const card=scene=>host.save({...scene,style:'cards',reveal:10,handoff:24,reaction:12,payoff:12},null);
  function sample(){
    const first=card(borrowedHour),left=card(register),right=card(postage);
    const fields={review:host.approve(first),left:left.id+'.'+host.approve(left),right:right.id+'.'+host.approve(right)};
    return {first,left,right,fields};
  }
  const saved=short?sample():nextMorning(host);
  const url=host.base+'/'+saved.first.id+'/paths';
  return {...host,...saved,webBuilds,root,directory,calls,url,
    make:changes=>host.send(url,{intent:'movie',...saved.fields,...changes})};
}

test('first payoffs and following openings share a clip, with separate choices, clocks, and safe skip cues',async t=>{
  const {first,left,right,fields,p,store}=await setup(t);
  const paths=store.storyPaths;
  function check(changes,clips,endings){
    const data={...fields,...changes};
    const {takes,next}=paths.linkedSources(p,first.id,data);
    const {cuts,graph}=moviePlan(takes,next);
    const size=movieSize(paths.plan(p,first.id,data).data);
    assert.equal(size.clips,clips);
    assert.equal(size.endings,endings);
    let frames=0;
    for(const {range,plan} of cuts){
      assert.equal(range.offset,frames);
      assert.equal(range.total,size.frames);
      assert.ok(range.start<range.end&&range.end<=plan.frames);
      frames+=range.end-range.start;
    }
    assert.equal(frames,size.frames);
    const sample=graph(cuts.map(()=>({id:uuid()})));
    assert.equal(sample.scenes.length,clips);
    return {cuts,nodes:sample.scenes};
  }
  const {cuts,nodes}=check({},7,4);
  assert.deepEqual(nodes.map(n=>n.timing?.next),['s3','s4','s7',undefined,undefined,undefined,undefined]);
  assert.deepEqual(nodes[1].pictureText.cues.map(c=>c.start),[0,120,288,408]);
  assert.equal(nodes[1].pictureText.cues[2].line,register.opening);
  assert.equal(nodes[1].pictureText.afterSkip,borrowedHour.leftLater+' '+register.reminder);
  assert.equal(nodes[2].pictureText.afterSkip,borrowedHour.rightLater+' '+postage.reminder);
  assert.equal(nodes[2].pictureText.cues.at(-1).clue,postage.clue);
  assert.equal(nodes[6].pictureText.cues.at(-1).line,postage.rightLater);
  assert.deepEqual(cuts[1].plan.segments.map(s=>s.set),[first.location.set,left.location.set]);
  assert.deepEqual(cuts[2].plan.segments.map(s=>s.set),[first.location.set,right.location.set]);
  assert.equal(cuts[1].range.start,228);
  assert.equal(cuts[1].range.end,516+register.handoff);
  assert.equal(cuts[2].range.end,516+postage.handoff);
  const shared=check({right:fields.left},5,4);
  assert.deepEqual(shared.nodes[1].choices,shared.nodes[2].choices);
  assert.notEqual(shared.nodes[1].pictureText.afterSkip,shared.nodes[2].pictureText.afterSkip);
  for(const side of ['left','right']){
    const partial=check({[side]:''},5,3);
    const end=partial.nodes[side==='left'?1:2];
    assert.deepEqual(end.choices,[]);
    assert.equal(end.pictureText.afterSkip,undefined);
    assert.equal(end.pictureText.cues.at(-1).line,borrowedHour[side+'Later']);
  }
});

test('the linked movie and the walkable story can coexist and export independently',async t=>{
  const {first,left,right,fields,p,other,send,store,make,calls,url,directory,webBuilds}=await setup(t);
  const data={intent:'movie',...fields};
  assert.equal((await send(url,data,false)).status,401);
  assert.equal((await send(url,data,true,'https://other.invalid')).status,403);
  assert.equal((await send(url.replace(p,other),data)).status,404);
  assert.equal((await make({left:'',right:''})).status,400);
  assert.equal((await make({review:uuid()})).status,409);
  assert.equal((await make({left:first.id+'.'+fields.review})).status,409);
  assert.deepEqual(await (await send(url+'?progress=1')).json(),{done:20,total:30});
  assert.equal((await send(url+'?progress=1&extra=2')).status,400);
  const preview=()=>send(url,{...data,intent:'rehearse'}).then(r=>r.text());
  assert.match(await preview(),/Render playable movie/u);
  assert.equal(calls.length,0);
  const walk=(await send(url,{...data,intent:'build'})).headers.get('location');
  const made=await make();
  assert.equal(made.status,303);
  const location=made.headers.get('location'),revision=location.split('/').at(-2);
  assert.equal(calls.length,7);
  assert.notEqual(walk,location);
  assert.equal((await make()).headers.get('location'),location);
  assert.equal(calls.length,7);
  const {build}=store.revisionWebBuild(p,revision);
  const paths=await filmOutcomes(build,webBuilds);
  assert.equal(paths.size,9);
  assert.equal(paths.get('s2-s4').reference.action,register.left);
  assert.equal(paths.get('s3-s7-wait').reference.action,postage.right);
  assert.equal(paths.get('s1-s3-wait').to.sha256,paths.get('s1-s3').to.sha256);
  assert.equal(build.playableFilm.scenes,7);
  assert.deepEqual(build.playableFilm.sourceRenders,[]);
  assert.equal(build.files.length,9);
  assert.equal(store.storyPaths.options(p,first.id).builds.length,2);
  const options=await preview();
  assert.ok(options.includes(walk)&&options.includes(location));
  assert.match(options,/Open playable movie/u);
  assert.doesNotMatch(options,/Render playable movie/u);
  const download=location+'/export?format=html';
  assert.equal((await send(download,undefined,false)).status,401);
  const bytes=await send(download);
  assert.equal(bytes.status,200);
  const html=await bytes.text();
  assert.equal((html.match(/data-media="media\//gu)||[]).length,7);
  for(const privateText of [p,first.id,fields.review,left.id,right.id,left.scene.secret,first.scene.prose,right.scene.prose,
    'Hidden author notes.','Private school floor plan','Private post office','"floor":','"objects":'])
    assert.ok(!html.includes(privateText));
  assert.deepEqual(store.catalog(),[]);
  const file=build.files.find(f=>f.path.endsWith('.mp4'));
  await writeFile(join(directory,build.id,file.path),Buffer.alloc(file.bytes));
  assert.equal((await make()).status,409);
  assert.equal(calls.length,7);
});

test('approval changes while rendering a different path cancel all seven clips',async t=>{
  const host=await setup(t,{intercept(n){
    if(n!==6)return;
    const previous=host.lab.open(host.p,host.left.id).reviews[0];
    host.lab.review(host.p,host.left.id,{id:uuid(),prior:previous.id,decision:'approve',answers:previous.answers,note:'Another review.'});
  }});
  const response=await host.make();
  assert.equal(response.status,409);
  assert.equal(host.calls.length,6);
  assert.deepEqual(host.store.projectDetails(host.p).revisions,[]);
  assert.equal((await readdir(host.root)).includes('builds'),false);
  assert.equal((await host.make()).status,409);
  assert.equal(host.calls.length,6);
});

test('an incorrect range receipt prevents assembly and retry starts from the opening',async t=>{
  const host=await setup(t,{intercept(n,report){if(n===3)report.start++}});
  assert.equal((await host.make()).status,409);
  assert.equal(host.calls.length,3);
  assert.deepEqual(host.store.projectDetails(host.p).revisions,[]);
  assert.equal((await host.make({right:''})).status,303);
  assert.equal(host.calls.length,8);
  assert.equal(host.calls[3].range.offset,0);
  assert.equal(host.store.projectDetails(host.p).revisions.length,1);
});

test('phone to host to offline movie keeps all four decisions, skip cues, film defaults and continuous shots',
  {skip:!enabled,timeout:180000},async t=>{
  const {origin,accessKey,url,fields,p,store,send,root,directory}=await setup(t,{live:true,short:true});
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(18000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const auth=await page.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{Origin:origin},maxRedirects:0});
  assert.equal(auth.status(),303);
  await page.goto(origin+url);
  const select=(key,value)=>page.locator('select[name='+key+']').selectOption(value);
  for(const key of ['left','right'])await select(key,fields[key]);
  await page.locator('[data-path-preview]').click();
  await page.locator('[data-story-run][data-ready]').waitFor();
  await select('right','');
  assert.ok(await page.locator('[data-path-movie]').isHidden());
  await select('right',fields.right);
  assert.equal(await page.locator('[data-linked-movie] progress').getAttribute('max'),'216');
  await page.locator('[data-linked-make]').tap();
  await page.locator('[data-stop-linked]').waitFor();
  assert.ok(await page.locator('[data-path-preview]').isDisabled());
  await page.waitForURL('**/revisions/*/play',{timeout:105000});
  const link=new URL(page.url()).pathname;
  const {build}=store.revisionWebBuild(p,link.split('/').at(-2));
  const sizes=[];
  for(const f of build.files.filter(f=>f.path.endsWith('.mp4'))){
    const {streams:[v,a]}=await inspectMedia(join(directory,build.id,f.path),{formatWhitelist:'mov'});
    assert.equal(v.frameRate,'24/1');
    assert.equal(v.codec,'h264');
    assert.equal(a.codec,'aac');
    sizes.push(v.frameCount);
  }
  assert.deepEqual(sizes.sort((a,b)=>a-b),[24,24,24,24,24,48,48]);
  const film=page.frameLocator('iframe');
  await film.locator('#untimed').check();
  await film.locator('#start-film').tap();
  await film.getByRole('button',{name:borrowedHour.left,exact:true}).tap();
  await film.getByRole('button',{name:register.right,exact:true}).tap();
  await film.getByRole('button',{name:'Start over'}).waitFor();
  assert.equal(await film.locator('#picture-text p').textContent(),register.rightLater);
  const download=await send(link+'/export?format=html');
  assert.equal(download.status,200);
  const file=join(root,'play.html');
  await writeFile(file,Buffer.from(await download.arrayBuffer()));
  const offline=await browser.newPage({viewport:{width:320,height:812},isMobile:true,hasTouch:true,offline:true});
  offline.setDefaultTimeout(15000);
  const address=pathToFileURL(file).href;
  offline.on('pageerror',e=>errors.push(e.message));
  offline.on('request',r=>{if(r.url()!==address&&!r.url().startsWith('blob:'))errors.push(r.url())});
  await offline.goto(address);
  const el=s=>offline.locator(s),button=name=>offline.getByRole('button',{name,exact:true});
  const skip=async scene=>{
    await el('#skip-opening').tap();
    await el('#decision:visible').waitFor();
    assert.equal(await el('#picture-text strong').textContent(),scene.clue);
    assert.equal(await el('#choice-timer').isVisible(),false);
    assert.ok(await offline.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  };
  await el('#untimed').check();
  await el('#start-film').tap();
  for(const [first,target] of [['left',register],['right',postage]]){
    for(const arm of ['left','right']){
      await skip(borrowedHour);
      await button(borrowedHour[first]).tap();
      await skip(target);
      assert.equal(await el('#picture-text p').textContent(),borrowedHour[first+'Later']+' '+target.reminder);
      await button(target[arm]).tap();
      await button('Start over').waitFor();
      assert.equal(await el('#picture-text p').textContent(),target[arm+'Later']);
      await button('Start over').tap();
    }
  }
  await el('#untimed').uncheck();
  await el('#choice-timer:visible').waitFor();
  await el('#screen[data-scene="s3"]').waitFor();
  await el('#choice-timer:visible').waitFor();
  await el('#screen[data-scene="s7"]').waitFor();
  await button('Start over').waitFor();
  assert.equal(await el('#picture-text p').textContent(),postage.rightLater);
  assert.deepEqual(errors,[]);
});

test('the host answers before the first frame, then confirms a save only after verification', {timeout:20000},async t=>{
  const began=Promise.withResolvers(),release=Promise.withResolvers();
  const host=await setup(t,{intercept:async(n,report)=>{
    if(n!==1)return;
    began.resolve();
    await release.promise;
    report.status='unfinished';
  }});
  const {origin,accessKey,url,fields,p,store}=host;
  const auth=await fetch(origin+'/studio/sign-in',{method:'POST',headers:{Origin:origin},redirect:'manual',
    body:new URLSearchParams({key:accessKey})});
  const cookie=auth.headers.get('set-cookie').split(';')[0];
  const post=()=>fetch(origin+url,{method:'POST',redirect:'manual',
    headers:{Origin:origin,Cookie:cookie,Accept:'application/json'},signal:AbortSignal.timeout(8000),
    body:new URLSearchParams({intent:'movie',...fields})});
  let response;
  try{
    response=await post();
    assert.equal(response.status,200);
    assert.equal(response.headers.get('cache-control'),'no-store');
    assert.equal(response.headers.get('content-type'),'application/json');
    await began.promise;
    assert.deepEqual(store.projectDetails(p).revisions,[]);
  }finally{release.resolve()}
  assert.deepEqual(await response.json(),{saved:false,status:409});
  assert.deepEqual(store.projectDetails(p).revisions,[]);
  const reply=await (await post()).json();
  const [saved]=store.projectDetails(p).revisions;
  assert.deepEqual(reply,{saved:true,location:'/studio/projects/'+p+'/revisions/'+saved.id+'/play'});
});
