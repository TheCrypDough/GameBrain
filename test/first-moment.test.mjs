import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID as uuid} from 'node:crypto';
import {blankOpening} from '../src/story-lab/first-template.mjs';
import {openingBytes,putOpening,readOpening,importOpening} from '../src/story-lab/first-file.mjs';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {once} from 'node:events';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {momentScene,firstLines,momentFields} from '../src/story-lab/sketch.mjs';
import {momentSources} from '../src/story-lab/moment.mjs';
import {publicScene,storyChecks} from '../src/story-lab/scene.mjs';
import {filmPlan} from '../src/story-lab/film.mjs';
import {begin,choose,skip,tick,readScene} from '../src/story-lab/rehearsal.mjs';
import {planOpening,readingFrames,atFrame,seconds,playerTiming} from '../src/story-lab/first-look.mjs';
import {firstExcerpts} from '../src/story-lab/first-client.mjs';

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

test('opening downloads use a private blank player and a four-field file format',async t=>{
  const {p,lab,send,secret,key,base}=await fixture(t),url=base+'/desk',form={kind:'opening'};
  assert.notEqual((await send(url,form,false)).status,200);
  assert.notEqual((await send(url,form,true,'https://example.invalid')).status,200);
  assert.equal((await send(url)).status,405);
  for(const extra of [{clue:'Not saved'},{kind:'other'}])assert.equal((await send(url,{...form,...extra})).status,400);
  const response=await send(url,form);
  assert.equal(response.status,200);
  assert.match(response.headers.get('content-disposition'),/attachment; filename="gamebrain-opening.html"/u);
  assert.equal(response.headers.get('cache-control'),'no-store');
  const html=await response.text();
  assert.ok(html.includes('data-opening-file=""')&&html.includes("default-src 'none'"));
  assert.equal(html.match(/<\/script/giu).length,1);
  assert.equal(html,(await blankOpening()).toString());
  for(const value of [p,key,secret,'Only in the room','/studio/projects/','/mission/'])assert.ok(!html.includes(value));
  assert.ok(Buffer.byteLength(html)<256*1024);
  const opening='The water <b>stopped</b>. 🕯️',clue='The river whispered, “Wait.”',data={opening,clue,look:'coast',frames:55};
  const encoded=openingBytes({...data,secret,p,key}),copy=putOpening(html,{...data,secret,p,key});
  assert.deepEqual(readOpening(encoded),data);
  const indented={...data,opening:'  First line.\nSecond line.  '};
  assert.deepEqual(readOpening(openingBytes(indented)),indented);
  assert.deepEqual(await importOpening(new Blob([copy])),data);
  assert.equal(copy,putOpening(html,data));
  assert.ok(!copy.includes(opening)&&!copy.includes(secret));
  assert.equal(copy.replace(encoded,''),html);
  const next={...data,opening:'The water froze.'};
  assert.equal(putOpening(copy,next),putOpening(html,next));
  for(const payload of ['',btoa('{}'),btoa('[]'),Buffer.from(JSON.stringify({...data,key})).toString('base64'),
      Buffer.from(JSON.stringify({...data,frames:0})).toString('base64'),'A'.repeat(4097)])assert.throws(()=>readOpening(payload));
  await assert.rejects(importOpening(new Blob([html])));
  await assert.rejects(importOpening(new Blob([copy,' '.repeat(256*1024)])));
  assert.throws(()=>putOpening('<p>Other</p>',data));
  assert.deepEqual(lab.list(p),[]);
});

test('an opening travels to a disconnected player and back without sending either set of lines',
  {skip:!chrome,timeout:60000},async t=>{
  const {chromium}=await import('playwright-core');
  const folder=await mkdtemp(join(tmpdir(),'gb-opening-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const {store,origin,url,base,key,p}=await fixture(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const online=await browser.newPage({viewport:{width:1180,height:790}});
  const off=await browser.newPage({viewport:{width:320,height:780},hasTouch:true,isMobile:true,offline:true});
  const failures=[],posted=[];
  for(const page of [online,off]){
    page.setDefaultTimeout(9000);
    page.on('pageerror',e=>failures.push(e.message));
    page.on('console',m=>{if(m.type()==='error')failures.push(m.text())});
    page.on('request',r=>{
      if(page===off?!r.url().startsWith('file:'):!r.url().startsWith(origin+'/'))failures.push('Unexpected connection.');
      if(r.method()==='POST')posted.push([r.url(),r.postData()]);
    });
  }
  const field=(page,k)=>page.locator('[data-look-'+k+']');
  const get=k=>field(online,k),local=k=>field(off,k);
  const download=async(page,name)=>{
    const target=join(folder,name+'.html');
    const [file]=await Promise.all([page.waitForEvent('download'),field(page,'file').click()]);
    assert.equal(file.suggestedFilename(),'GameBrain opening.html');
    await file.saveAs(target);
    return target;
  };
  await online.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await online.goto(origin+url+'#opening');
  const first={opening:'A boat arrived. ⚓',clue:'Why did the boat whisper?',frames:49,look:'ink'};
  await get('first').fill(first.opening);
  await get('last').fill(first.clue);
  await get('delay').fill('49');
  await get('art').selectOption('ink');
  const blank=(await blankOpening()).toString();
  const saved=await download(online,'before');
  assert.equal(await readFile(saved,'utf8'),putOpening(blank,first));
  await off.goto(pathToFileURL(saved).href);
  assert.equal(await local('first').inputValue(),first.opening);
  assert.equal(await local('last').inputValue(),first.clue);
  assert.equal(await local('delay').inputValue(),'49');
  assert.equal(await local('art').inputValue(),'ink');
  assert.equal(await off.evaluate(()=>navigator.onLine),false);
  assert.ok(await off.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await off.locator('[data-version=watch]').tap();
  assert.equal(await local('line').textContent(),first.opening);
  await off.locator('[data-version=play]').tap();
  await local('action').tap();
  assert.equal(await local('line').textContent(),first.clue);
  const second={opening:'He answered. </script><svg onload=alert(1)>',clue:'“返事をして。”',frames:138,look:'coast'};
  await local('first').fill(second.opening);
  await local('last').fill(second.clue);
  await local('delay').fill(String(second.frames));
  await local('art').selectOption(second.look);
  const revised=await download(off,'after');
  const html=await readFile(revised,'utf8');
  assert.equal(html,putOpening(blank,second));
  await off.goto(pathToFileURL(revised).href);
  assert.equal(await local('first').inputValue(),second.opening);
  assert.equal(await local('last').inputValue(),second.clue);
  assert.equal(await local('book').locator('svg,script').count(),0);
  await get('choose').setInputFiles({name:'oops.html',mimeType:'text/html',buffer:Buffer.from('<script>throw Error(1)</script>')});
  await get('save').filter({hasText:'preview is unchanged'}).waitFor();
  assert.equal(await get('first').inputValue(),first.opening);
  online.once('dialog',d=>d.dismiss());
  await get('choose').setInputFiles(revised);
  await get('save').filter({hasText:'Your preview is unchanged'}).waitFor();
  assert.equal(await get('first').inputValue(),first.opening);
  online.once('dialog',d=>d.accept());
  const [picker]=await Promise.all([online.waitForEvent('filechooser'),get('import').click()]);
  const unsafe=Buffer.from(html+'<img src="https://example.invalid"><script>throw Error(2)</script>');
  await picker.setFiles({name:'revised.html',mimeType:'text/html',buffer:unsafe});
  await get('save').filter({hasText:'Opened the two lines'}).waitFor();
  assert.equal(await get('first').inputValue(),second.opening);
  assert.equal(await get('last').inputValue(),second.clue);
  assert.equal(await get('art').inputValue(),second.look);
  assert.equal(await get('delay').inputValue(),String(second.frames));
  assert.equal(await online.locator('[data-lines] [name=opening]').inputValue(),'');
  assert.equal(await readFile(await download(online,'returned'),'utf8'),html);
  await get('keep').click();
  assert.equal(await online.locator('[data-lines] [name=opening]').inputValue(),second.opening);
  assert.deepEqual(posted,Array(2).fill([origin+base+'/desk','kind=opening']));
  assert.deepEqual(failures,[]);
  assert.deepEqual(store.storyLab.list(p),[]);
  assert.equal(store.missions.list(p).length,0);
});

test('the blank player cannot overwrite a newer edit or download after the rehearsal closes',
  {skip:!chrome,timeout:38000},async t=>{
  const {chromium}=await import('playwright-core');
  const {origin,url,key}=await fixture(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  page.setDefaultTimeout(6000);
  const get=k=>page.locator('[data-look-'+k+']');
  const downloads=[],errors=[];
  page.on('download',d=>downloads.push(d.suggestedFilename()));
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await page.goto(origin+url+'#opening');
  await get('first').fill('One light.');
  await get('last').fill('Two shadows.');
  const held=[];
  await page.route('**/story-lab/desk',route=>{held.push(route)});
  const hold=async()=>{
    const waiting=page.waitForRequest(r=>r.url().endsWith('/story-lab/desk'));
    await get('file').click();
    await waiting;
    assert.ok(await get('file').isDisabled()&&await get('keep').isDisabled());
    assert.equal(held[0].request().postData(),'kind=opening');
    return held.shift();
  };
  const response={status:200,contentType:'text/html',body:await blankOpening()};
  const late=await hold();
  await get('first').fill('A newer opening.');
  await late.fulfill(response);
  await get('save').filter({hasText:'timing changed'}).waitFor();
  assert.equal(await get('first').inputValue(),'A newer opening.');
  const closed=await hold();
  await get('close').click();
  await get('open').click();
  await closed.fulfill(response);
  const failed=await hold();
  await failed.fulfill({status:200,contentType:'text/plain',body:'Unavailable'});
  await get('save').filter({hasText:'Could not prepare'}).waitFor();
  assert.equal(await get('first').inputValue(),'A newer opening.');
  assert.ok(await get('file').isEnabled());
  assert.deepEqual(downloads,[]);
  assert.deepEqual(errors,[]);
});

test('a chosen frame reaches the film, game and saved scene with the same reading time after the cut',async t=>{
  const {p,lab,send,url}=await fixture(t);
  const automatic=momentScene(input());
  for(const n of [12,49,127,360]){
    const data={...input(),openingCut:String(n)},scene=momentScene(data);
    assert.equal(scene.reveal,n);
    assert.equal(scene.handoff-scene.reveal,automatic.handoff-automatic.reveal);
    assert.equal(scene.reaction,automatic.reaction);
    assert.equal(scene.payoff,automatic.payoff);
    assert.equal(filmPlan(scene).shots[1].start,n);
    const audience=publicScene(scene);
    for(const mode of ['film','play']){
      const start=begin(audience,mode);
      assert.equal(readScene(audience,tick(audience,start,n-1)).stage,'opening');
      assert.equal(readScene(audience,tick(audience,start,n)).clue,data.clue);
    }
    const choice=readScene(audience,skip(audience,begin(audience,'play')));
    assert.ok(choice.control);
    assert.equal(choice.clue,data.clue);
    const id=uuid();
    assert.equal((await send(url,{id,...data})).status,303);
    assert.deepEqual(lab.open(p,id).scene,scene);
    assert.equal((await send(url,{id,...data,openingCut:'55'})).status,409);
  }
  for(const openingCut of ['0','1','11','012','12.0',' 25','361','abc','720','14\n']){
    const data={...input(),openingCut};
    assert.throws(()=>momentScene(data));
    assert.equal((await send(url,{id:uuid(),...data})).status,400);
  }
  assert.equal(lab.list(p).length,4);
  assert.deepEqual(momentScene({...input(),openingCut:''}),automatic);
});

test('the opening desk copies the cut only by choice and checks a replacement before touching an existing frame',
  {skip:!chrome,timeout:45000},async t=>{
  const {chromium}=await import('playwright-core');
  const {origin,url,key,p,lab}=await fixture(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:320,height:760}});
  page.setDefaultTimeout(8000);
  const q=s=>page.locator(s),get=k=>q('[data-look-'+k+']'),field=k=>q('[data-lines] [name='+k+']');
  const cut=field('openingCut');
  const errors=[],posts=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  page.on('request',req=>{if(req.method()==='POST')posts.push(req.postData())});
  await page.goto(origin+url+'#opening');
  await get('first').fill(firstLines.opening);
  await get('last').fill(firstLines.clue);
  await get('delay').fill('127');
  assert.equal(await get('with-cut').isChecked(),false);
  await get('with-cut').check();
  await get('keep').tap();
  assert.equal(await cut.inputValue(),'127');
  assert.equal(await q('[data-cut-label]').innerText(),'5.29 s · frame 127');
  await get('open').tap();
  assert.equal(await get('delay').inputValue(),'127');
  await get('delay').fill('142');
  await get('keep').tap();
  assert.equal(await cut.inputValue(),'127');
  await get('open').tap();
  await get('with-cut').check();
  page.once('dialog',d=>d.dismiss());
  await get('keep').tap();
  assert.equal(await cut.inputValue(),'127');
  page.once('dialog',d=>d.accept());
  await get('keep').tap();
  assert.equal(await cut.inputValue(),'142');
  await q('[data-cut] summary').tap();
  await cut.fill('361');
  assert.ok(await cut.evaluate(el=>!el.checkValidity()));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await q('[data-cut-reset]').tap();
  assert.equal(await cut.inputValue(),'');
  assert.equal(await q('[data-cut-label]').innerText(),'Automatic');
  await cut.fill('55');
  for(const [k,v] of Object.entries(firstLines))if(!['opening','clue'].includes(k))await field(k).fill(v);
  assert.deepEqual(posts,[]);
  await q('[data-lines] [type=submit]').tap();
  await page.waitForURL(u=>u.pathname!==url);
  assert.equal(posts.length,1);
  assert.equal(new URLSearchParams(posts[0]).get('openingCut'),'55');
  const take=lab.open(p,page.url().split('/').at(-1));
  assert.equal(take.scene.reveal,55);
  assert.equal(take.status,'draft');
  assert.deepEqual(errors,[]);
});
