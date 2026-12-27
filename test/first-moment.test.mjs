import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID as uuid} from 'node:crypto';
import {once} from 'node:events';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {momentScene,firstLines,momentFields} from '../src/story-lab/sketch.mjs';
import {momentSources} from '../src/story-lab/moment.mjs';
import {publicScene,storyChecks} from '../src/story-lab/scene.mjs';
import {filmPlan} from '../src/story-lab/film.mjs';
import {begin,choose,skip,tick,readScene} from '../src/story-lab/rehearsal.mjs';
import {planOpening,firstExcerpts,readingFrames,atFrame,seconds,playerTiming} from '../src/story-lab/first-look.mjs';

test('an opening uses only two pitch excerpts and the cut and player delay use the same frames',()=>{
  const line='One boat home.',clue='The other has gone.',more=' PRIVATE instructions.';
  assert.deepEqual(firstExcerpts('A book, a film and a game.\n\n'+line+' '+clue+more),{opening:line,clue});
  assert.deepEqual(firstExcerpts('Wait here, until I ring.'),{opening:'Wait here,',clue:'until I ring.'});
  assert.deepEqual(firstExcerpts('Look.'),{opening:'Look.',clue:''});
  assert.deepEqual(firstExcerpts('🚂'.repeat(68)+'! Stay.'),{opening:'',clue:'Stay.'});
  assert.equal(firstExcerpts('The ferry stops').opening,'The ferry');
  assert.equal(readingFrames('First light.'),72);
  assert.equal(seconds(240),'10 s');
  const draft={opening:line,clue,frames:48,look:'coast',private:'Omitted'};
  const plan=planOpening(draft);
  assert.deepEqual(plan,{opening:line,clue,look:'coast',cut:48,end:120});
  assert.equal(atFrame(plan,47).line,line);
  assert.equal(atFrame(plan,48).line,clue);
  assert.equal(atFrame(plan,520).frame,119);
  assert.equal(playerTiming(plan,2000).actual,48);
  assert.equal(playerTiming(plan,12).fit,12);
  assert.equal(playerTiming(plan,18000).fit,360);
  assert.match(playerTiming(plan,2500).note,/0.5 s later/);
  for(const frames of [11,361,12.5,NaN,'72',undefined])assert.throws(()=>planOpening({...draft,frames}));
  for(const update of [{opening:' '},{clue:'text\u0000'},{opening:'a'.repeat(131)},{look:'external'}])
    assert.throws(()=>planOpening({...draft,...update}));
});

const input=()=>({...Object.fromEntries(momentFields.map(k=>[k,''])),...firstLines,film:'right',setting:'cards'});
const rendered=state=>JSON.stringify(state);
test('an opening proposal can prepare only its three lines and a matching pitch excerpt',()=>{
  const storyAnchor='The stairs vanish.',storyDraft={book:'One step.',film:'Frame the shoes.',game:'Test the railing.'};
  const goal='Book · One step.\nFilm · Frame the shoes.\nGame · Test the railing.';
  const idea={body:'Other notes. '+storyAnchor,intro_mission:'opening',plan_mission:'later'};
  let stale=false;
  const advice={storyAnchor,rationale:'Keep this private.',recommendation:1,options:[
    {storyDraft,goal,tradeoff:'Private concern',title:'Try this.'},
    {goal,storyDraft:{...storyDraft,film:'Unrelated film.'},title:'Check the source.'}
  ]};
  const store={production:{latest:()=>null},ideaDirectionNote:()=>'My private direction',
    missions:{details:()=>({stale,tasks:[{specialist:'Lead',run_state:'completed',lead_proposal:JSON.stringify(advice)}]})}};
  const starters=()=>momentSources(store,'project',idea).filter(item=>item.starter).map(item=>item.starter);
  assert.deepEqual(starters(),['From my pitch · '+storyAnchor+'\n\nCrew proposal\n'+goal]);
  stale=true;
  assert.deepEqual(starters(),[]);
  stale=false;
  idea.body='A different pitch.';
  assert.deepEqual(starters(),[]);
  idea.body=advice.storyAnchor='A'.repeat(1100);
  assert.deepEqual(starters(),[]);
});

test('six lines can be screened, skipped and played without adding private character notes to the cut',()=>{
  const source=input();
  const scene=momentScene(source);
  assert.equal(storyChecks(scene).paths.length,5);
  assert.equal(scene.reminder,source.opening);
  assert.equal(scene.leftReply,source.left);
  assert.equal(scene.rightReply,source.right);
  const cut=filmPlan(scene);
  assert.equal(cut.branch,'right');
  assert.ok(!rendered(cut).includes(scene.leftLater));
  assert.equal(cut.shots.at(-1).line,source.rightLater);
  const play=publicScene(scene);
  const ready=skip(play,begin(play,'play'));
  assert.equal(readScene(play,ready).clue,source.clue);
  for(const key of ['left','right']){
    const end=tick(play,choose(play,ready,key),10000);
    assert.equal(readScene(play,end).line,source[key+'Later']);
  }
  const specific=momentScene({...source,actor:'PRIVATE actor',want:'PRIVATE motivation',line:'Who called?',
    title:'After midnight',leftReply:'She lets go.',film:'left'});
  assert.ok(!rendered(publicScene(specific)).includes('PRIVATE'));
  assert.equal(specific.leftReply,'She lets go.');
  assert.equal(specific.line,'Who called?');
  assert.equal(specific.title,'After midnight');
  const staged=momentScene({...source,reminder:'She is on the other side.',leftValue:'The lift has stopped.',rightValue:'You are early.'});
  const audience=publicScene(staged);
  assert.equal(readScene(audience,skip(audience,begin(audience,'play'))).line,staged.reminder);
  const paths=storyChecks(staged).paths;
  assert.equal(paths.length,5);
  for(const path of paths){
    assert.equal(path.value,staged[path.branch+'Value']);
    assert.equal(path.paid,staged[path.branch+'Later']);
  }
  assert.equal(paths[0].branch,'right');
  assert.equal(paths[0].value,'You are early.');
  assert.notEqual(staged.line,staged.reminder);
  assert.throws(()=>momentScene({...source,leftValue:'Same   world',rightValue:'same world'}),/same state/);
  assert.throws(()=>momentScene({...source,leftValue:'One\ntwo'}),/single line/);
  const long=momentScene({...source,opening:'A'.repeat(79)+'🪁 in the wind.'});
  assert.ok(long.title.length<=80&&long.title.isWellFormed());
  for(const patch of [{opening:' '},{clue:'x'.repeat(136)},{film:'all'},{setting:'unknown'},{left:source.right},
      {leftLater:source.rightLater},{actor:'bad\u0000value'},{intro:'hidden'},{clue:'\ud800'}])
    assert.throws(()=>momentScene({...source,...patch}));
});

async function fixture(t){
  const store=openStudio(':memory:'),key=uuid(),requestId=uuid();
  const secret='Only in the room <desk> & never on screen.\nWait here.';
  const p=store.exploreIdea({requestId,brief:secret});
  const srv=createStudioServer({store,accessKey:key,runner:{}}).listen(0,'127.0.0.1');
  await once(srv,'listening');
  t.after(async()=>{const closed=once(srv,'close');srv.close();srv.closeAllConnections();await closed;store.close()});
  const origin='http://127.0.0.1:'+srv.address().port,root='/studio/projects/'+p;
  const base=root+'/story-lab',url=base+'/moment';
  let cookie='';
  const send=(path,fields,auth=true,from=origin)=>fetch(origin+path,{method:fields?'POST':'GET',redirect:'manual',
    headers:{Origin:from,cookie:auth?cookie:''},body:fields&&new URLSearchParams(fields)});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {p,key,requestId,origin,store,lab:store.storyLab,secret,send,root,base,url};
}
test('a rehearsal can precede a format, mission or chapter and keeps the original idea private',async t=>{
  const {p,store,lab,secret,send,root,base,url}=await fixture(t);
  assert.ok((await (await send(root+'/idea')).text()).includes(url));
  assert.notEqual((await send(url,undefined,false)).status,200);
  const html=await (await send(url)).text();
  assert.ok(html.includes('Only in the room &lt;desk&gt;'));
  assert.ok(!html.includes('<desk>'));
  assert.equal(lab.list(p).length,0);
  assert.equal(store.studioIdea(p).direction,null);
  const starter={...input(),setting:'tide',id:uuid()};
  assert.equal((await send(url,starter,false)).status,401);
  assert.equal((await send(url,starter,true,'https://somewhere.invalid')).status,403);
  assert.equal((await send(url+'?view=film')).status,404);
  for(const patch of [{source:'foreign'},{event:'ferries'},{prose:secret},{right:starter.left},{leftLater:starter.rightLater},{opening:''},{film:'other'}])
    assert.equal((await send(url,{...starter,...patch})).status,400);
  assert.equal(lab.list(p).length,0);
  for(let i=0;i<2;i++)assert.equal((await send(url,starter)).headers.get('location'),base+'/'+starter.id);
  assert.equal((await send(url,{...starter,setting:'cards'})).status,409);
  const saved=lab.open(p,starter.id);
  assert.equal(saved.status,'draft');
  assert.equal(saved.location.source,'tide');
  assert.equal(saved.location.set.event,undefined);
  assert.equal(saved.passage,null);
  assert.ok(!rendered(saved).includes('Only in the room'));
  assert.equal(lab.list(p).length,1);
  assert.equal(store.missions.list(p).length,0);
  assert.equal(store.studioIdea(p).direction,null);
  assert.equal(store.manuscript.list(p).length,0);
  assert.equal(store.latestRevision(p),undefined);
});

test('a desk left open before the upgrade keeps its action defaults and never drops a partial edit',async t=>{
  const {p,lab,send,url}=await fixture(t);
  const {reminder,leftValue,rightValue,...old}=input();
  const original={...old,id:uuid()};
  assert.equal((await send(url,{...original,reminder:'Partial'})).status,400);
  assert.equal((await send(url,original)).status,303);
  const {scene}=lab.open(p,original.id);
  assert.equal(scene.reminder,old.opening);
  assert.equal(scene.leftValue,old.left);
  assert.equal(scene.rightValue,old.right);
  assert.equal((await send(url,{...input(),id:original.id})).status,303);
  assert.equal((await send(url,{...input(),id:original.id,reminder:'Changed after save'})).status,409);
  assert.equal(lab.list(p).length,1);
});

test('the second film gets its own reference list and cannot borrow the creator’s first direction',async t=>{
  const {p,store,requestId,send,url,root}=await fixture(t);
  const note='Keep the dog out of the last shot.';
  store.chooseIdea(p,{direction:'film',briefId:requestId,title:'The signal',creator:'Me',description:'Quiet.',directionNote:note});
  store.pairIdea(p,{direction:'interactive',briefId:requestId});
  const second=url+'?view=interactive';
  assert.ok((await (await send(root+'/idea?view=interactive')).text()).includes(second));
  assert.ok((await (await send(url)).text()).includes(note));
  const other=await (await send(second)).text();
  assert.ok(!other.includes(note));
  assert.ok(other.includes(root+'/idea?view=interactive'));
  assert.equal((await send(second+'&view=film')).status,400);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('try your opening reads two private lines, cuts on request and copies only the words you keep',
  {skip:!chrome,timeout:60000},async t=>{
  const {chromium}=await import('playwright-core');
  const {store,origin,key}=await fixture(t);
  const first='The last ferry came home empty.',last='My father’s voice was calling from the hold.';
  const p=store.exploreIdea({requestId:uuid(),brief:first+' '+last+' A private note stays here.'});
  const room=origin+'/studio/projects/'+p;
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:740},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(9000);
  const q=s=>page.locator(s),get=k=>q('[data-look-'+k+']'),field=k=>q('[data-lines] [name='+k+']');
  const version=k=>q('[data-version='+k+']').tap();
  const errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  page.on('request',r=>{
    if(!r.url().startsWith(origin+'/'))errors.push('Outside request');
    if(r.method()==='POST')posts.push(r.postData());
  });
  await page.goto(room+'/idea');
  const href=await q('a.idea-opening').getAttribute('href');
  assert.ok(href.endsWith('/story-lab/moment#opening'));
  await page.goto(origin+href);
  await q('.look-studio[open]').waitFor();
  assert.equal(await field('opening').inputValue(),'');
  assert.equal(await get('first').inputValue(),first);
  assert.equal(await get('last').inputValue(),last);
  assert.doesNotMatch(await get('book').innerText(),/private note/);
  const fits=async()=>assert.ok(await q('.look-studio').evaluate(el=>el.scrollWidth<=el.clientWidth&&el.getBoundingClientRect().right<=innerWidth));
  await fits();
  assert.ok(await get('book').evaluate(el=>el.scrollWidth<=el.clientWidth&&el.getBoundingClientRect().right<=innerWidth&&
    el.closest('.look-player').querySelector('.look-controls').getBoundingClientRect().bottom<=
    document.querySelector('.look-editor').getBoundingClientRect().top));
  await version('play');
  assert.equal(await get('line').textContent(),first);
  await get('action').tap();
  assert.equal(await get('line').textContent(),last);
  assert.match(await get('report').innerText(),/You revealed it/);
  await fits();
  await get('borrow').tap();
  assert.ok(Number(await get('delay').inputValue())<72);
  await get('line').filter({hasText:last}).waitFor({state:'attached'});
  await version('read');
  await get('delay').fill('360');
  await version('watch');
  await get('action').tap();
  assert.equal(await get('action').innerText(),'Resume');
  await get('action').tap();
  assert.equal(await get('action').innerText(),'Pause');
  await get('art').selectOption('ink');
  assert.ok(await get('book').isVisible());
  await get('last').fill('A voice came from the hold. <script>alert(1)</script>');
  assert.equal(await get('book').locator('script').count(),0);
  await get('close').tap();
  assert.equal(await field('clue').inputValue(),'');
  await field('left').fill('Stay with the ferry');
  await field('opening').fill('My first line.');
  await get('open').tap();
  page.once('dialog',d=>d.dismiss());
  await get('keep').tap();
  assert.equal(await field('opening').inputValue(),'My first line.');
  assert.ok(await q('.look-studio[open]').isVisible());
  await get('last').fill(last);
  page.once('dialog',d=>d.accept());
  await get('keep').tap();
  assert.equal(await field('opening').inputValue(),first);
  assert.equal(await field('clue').inputValue(),last);
  assert.equal(await field('left').inputValue(),'Stay with the ferry');
  assert.equal(await field('right').inputValue(),'');
  assert.equal(await field('opening').evaluate(el=>el===document.activeElement),true);
  assert.deepEqual(store.storyLab.list(p),[]);
  assert.equal(store.missions.scope(p),undefined);
  assert.equal(store.missions.list(p).length,0);
  assert.deepEqual(errors,[]);
  assert.deepEqual(posts,[]);
});

test('a creator on a narrow screen can screen a draft locally, reject a suggestion and keep typing after a save fails',
  {skip:!chrome,timeout:60000},async t=>{
  const {chromium}=await import('playwright-core');
  const {p,store,lab,origin,url,key,secret}=await fixture(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(9000);
  const q=s=>page.locator(s),field=k=>q('[data-lines] [name='+k+']');
  const act=s=>q('[data-lines] [data-try='+s+']').tap();
  const errors=[],posts=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  page.on('request',r=>{if(r.method()==='POST')posts.push(r.postData())});
  await page.goto(origin+url);
  await q('[data-lines] [data-try=play]:enabled').waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await q('[data-reading] summary').tap();
  await q('[data-target]').selectOption('left');
  await q('[data-reference]').evaluate(a=>a.select());
  await q('[data-use]').tap();
  assert.equal(await field('left').inputValue(),'');
  assert.match(await q('[data-reading] [role=status]').textContent(),/single line/u);
  await q('[data-target]').selectOption('opening');
  await q('[data-reference]').evaluate(a=>a.setSelectionRange(0,16));
  await q('[data-use]').tap();
  assert.equal(await field('opening').inputValue(),secret.slice(0,16).trim());
  await q('[data-example-lines]').tap();
  await q('[data-viewer=cards] [data-next-beat]').tap();
  assert.equal(await q('[data-viewer=cards] [data-clue]').textContent(),firstLines.clue);
  page.once('dialog',d=>d.dismiss());
  await q('[data-keep-lines]').tap();
  await q('[data-close]').tap();
  assert.equal(await field('opening').inputValue(),secret.slice(0,16).trim());
  await q('[data-reading] summary').tap();
  for(const [key,value] of Object.entries(firstLines))await field(key).fill(value);
  await field('leftLater').fill(firstLines.rightLater);
  await act('play');
  assert.match(await q('[data-feedback]').textContent(),/different consequence/u);
  await field('leftLater').fill(firstLines.leftLater);
  await q('[name=film][value=right]').check();
  await act('film');
  for(let i=0;i<3;i++)await q('[data-viewer=cards] [data-next-beat]').tap();
  assert.equal(await q('[data-viewer=cards] [data-line]').textContent(),firstLines.rightLater);
  await page.keyboard.press('Escape');
  await field('setting').selectOption('tide');
  await act('play');
  const stage=q('[data-viewer=tide]');
  await stage.locator('[data-skip]').tap();
  assert.equal(await stage.locator('[data-stage-picture]').getAttribute('data-view'),'world');
  assert.equal(await stage.locator('[data-clue]').textContent(),firstLines.clue);
  assert.equal(await stage.locator('[data-line]').textContent(),firstLines.opening);
  assert.ok(await q('[data-screen]').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await stage.locator('[data-choice=left]').tap();
  await stage.locator('[data-next-beat]').tap();
  assert.equal(await stage.locator('[data-line]').textContent(),firstLines.leftLater);
  await q('[data-close]').tap();
  await q('[data-continuity] summary').tap();
  const back='One more step and the doors will close.',state='You get a second chance.';
  await field('reminder').fill(back);
  await field('rightValue').fill(state);
  await field('leftValue').fill(state);
  await act('skip');
  assert.match(await q('[data-feedback]').textContent(),/same state/);
  await field('leftValue').fill('The lift is stranded.');
  await act('skip');
  await stage.locator('[data-choice=right]').waitFor();
  assert.equal(await stage.locator('[data-line]').textContent(),back);
  assert.equal(await stage.locator('[data-clue]').textContent(),firstLines.clue);
  assert.ok(await stage.locator('[data-skip]').isHidden());
  await stage.locator('[data-choice=right]').tap();
  assert.equal(await stage.locator('[data-live-status]').textContent(),'What changed · '+state);
  await stage.locator('[data-next-beat]').tap();
  assert.equal(await stage.locator('[data-line]').textContent(),firstLines.rightLater);
  await q('[data-close]').tap();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(lab.list(p).length,0);
  assert.deepEqual(posts,[]);
  await page.setViewportSize({width:1250,height:900});
  await q('[data-jump=rightLater]').click();
  assert.equal(await page.evaluate(()=>document.activeElement.name),'rightLater');
  await page.route(origin+url,route=>route.fulfill({status:409,json:{error:'saved'}}),{times:1});
  await q('[data-lines] [type=submit]').click();
  await q('[data-feedback]').filter({hasText:'still here'}).waitFor();
  assert.equal(await field('clue').inputValue(),firstLines.clue);
  assert.equal(await field('setting').inputValue(),'tide');
  await q('[data-lines] [type=submit]').click();
  await page.waitForURL(u=>u.pathname!==url);
  const take=lab.open(p,page.url().split('/').at(-1));
  assert.equal(take.scene.film,'right');
  assert.equal(take.scene.reminder,back);
  assert.equal(take.scene.rightValue,state);
  assert.equal(take.status,'draft');
  assert.equal(take.location.source,'tide');
  assert.equal(store.studioIdea(p).direction,null);
  assert.equal(posts.length,2);
  assert.ok(posts.every(s=>!s.includes('Only+in+the+room')));
  assert.deepEqual(errors,[]);
});
