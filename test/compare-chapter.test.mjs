import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {once} from 'node:events';
import {chromium} from 'playwright-core';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {borrowedHour,tideMarks} from '../src/story-lab/borrowed-hour.mjs';

const passage='Did you see the “second boat”? <yes> & <no>.';
const project={title:'The long hour',creator:'Studio',media:'film',description:'Two returns.'};
function seed(store){
  const p=store.createProject(project),q=store.createProject(project);
  const {manuscript:book,storyLab:lab,chapterFilms:films}=store;
  const v=book.save(p,{id:uuid(),parent:null,title:'At the rail',
    body:'Secret introduction.\n\n'+passage+'\n\nPrivate interval.\n\n'+passage+'\n\nExcluded ending.'});
  const decision=uuid();
  book.decide(p,{id:decision,prior:null,revision:v.id,action:'approve'});
  const at=start=>({decision,start,end:start+passage.length});
  const pin=at(v.body.indexOf(passage)),other=at(v.body.lastIndexOf(passage));
  const game=(pin,scene={},parent=null)=>lab.save(p,{id:uuid(),fact:null,parent,passage:pin,
    scene:{...borrowedHour,secret:'Private casting note',...scene}},parent?null:tideMarks);
  const board=(pin,title='The second boat')=>films.save(p,v.id,pin,{
    id:uuid(),title,intent:'Keep this intention private.',format:'landscape',
    name1:'Clock face',picture1:'Light falls across the clock.',notes1:'A rope creaks.',frames1:'48',
    name2:'Ferry',picture2:'One boat turns away.',notes2:'',frames2:'72',
    name3:'Clock face',picture3:'Light returns.',notes3:'',frames3:'36'});
  const home='/studio/projects/'+p+'/manuscript/'+v.id;
  return {p,q,v,decision,pin,other,game,board,lab,book,home,compare:home+'/compare?'};
}
async function setup(t){
  const store=openStudio(':memory:');
  t.after(()=>store.close());
  const ctx=seed(store),key=uuid();
  const server=createStudioServer({store,accessKey:key,runner:{}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{const done=once(server,'close');server.close();server.closeAllConnections();await done});
  const origin='http://127.0.0.1:'+server.address().port;
  let cookie='';
  const send=(path,fields,auth=true)=>fetch(origin+path,{headers:{cookie:auth?cookie:'',Origin:origin},redirect:'manual',
    ...(fields!==undefined?{method:'POST',body:new URLSearchParams(fields)}:{})});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {...ctx,store,origin,key,send};
}

test('screenings pair the exact occurrence in this approval and never imply there is a playable version',async t=>{
  const {pin,other,board,game,book,p,q,v,send,decision,store,compare,home}=await setup(t);
  const one=board(pin),two=board(other,'A separate board');
  const cut=game(other,{title:'A separate take'});
  const film=compare+'board='+one;
  let res=await send(film);
  assert.equal(res.status,200);
  const text=await res.text();
  assert.match(text,/second boat.+&lt;yes&gt; &amp; &lt;no&gt;/u);
  assert.doesNotMatch(text,/data-try-cut/u);
  assert.doesNotMatch(text,/A separate|Secret introduction|Private interval|Excluded ending|this intention|data-stage-picture/);
  assert.doesNotMatch(text,new RegExp(cut.id+'|'+two));
  assert.match(text,new RegExp('format=play&amp;decision='+decision+'&amp;start='+pin.start+'&amp;end='+pin.end));
  assert.equal((await send(compare+'take='+cut.id+'&board='+one)).status,409);
  const game1=game(pin,{title:'Take before changes'});
  const game2=game(pin,{title:'Take after changes'},game1.id);
  res=await send(film);
  assert.equal(res.status,200);
  const pair=await res.text();
  assert.match(pair,/Take after changes/);
  assert.match(pair,/Take before changes/);
  assert.match(pair,/data-stage-picture/);
  assert.doesNotMatch(pair,/Private casting note|A separate|Secret introduction|Private interval|Excluded ending/);
  const earlier=await (await send(compare+'take='+game1.id)).text();
  assert.match(earlier,/Earlier take/);
  assert.ok(earlier.includes('/story-lab/'+game2.id+'">Open the latest take'));
  assert.ok(!earlier.includes('/story-lab/'+game1.id+'#review'));
  const screening=await (await send(compare+'take='+game1.id+'&watch=scene')).text();
  assert.doesNotMatch(screening,/data-board-screen/);
  assert.ok(screening.includes('take='+game2.id+'&amp;watch=scene'));
  assert.ok(screening.includes('board='+one+'&amp;take='+game1.id));
  assert.doesNotMatch(screening,/A separate|Secret introduction|Excluded ending/);
  for(const path of [film+'&take='+game1.id,compare+'take='+game2.id,compare+'board='+two+'&take='+cut.id]){
    assert.equal((await send(path)).status,200);
    assert.equal((await send(path.replace(p,q))).status,404);
    assert.equal((await send(path.replace(v.id,uuid()))).status,404);
    assert.equal((await send(path,{})).status,405);
    assert.notEqual((await send(path,undefined,false)).status,200);
  }
  for(const query of ['','take=','take='+game1.id+'&take='+game2.id,'board='+one+'&start=1','board='+one+'&board='+two])
    assert.equal((await send(compare+query)).status,400);
  const noPassage=store.storyLab.save(p,{id:uuid(),parent:null,fact:null,scene:borrowedHour});
  assert.equal((await send(compare+'take='+noPassage.id)).status,404);
  assert.match(await (await send(home)).text(),/compare\?board=/);
  assert.match(await (await send(home)).text(),/compare\?take=/);
  assert.equal(book.open(p,v.id).accepted.id,decision);
  assert.equal(store.storyboards.get(p,one).version,1);
  assert.equal(store.storyLab.open(p,game2.id).status,'draft');
  assert.equal(store.catalog().length,0);
});

test('review preserves earlier decisions, blocks invalid scenes and keeps the original film clock through later edits',async t=>{
  const {pin,board,game,book,p,v,decision,store,send,compare}=await setup(t);
  const take=game(pin),key=compare+'take='+take.id;
  const text=await (await send(key)).text();
  assert.match(text,/Film path/);
  assert.match(text,/format=film/);
  const one=board(pin),first=store.storyboards.get(p,one,1);
  store.storyboards.update(p,one,'up',first.shots[2].id,{expected:'1'});
  const rev=book.decide(p,{id:uuid(),revision:v.id,prior:decision,action:'withdraw'});
  const next=book.decide(p,{id:uuid(),revision:v.id,prior:rev.lastDecision,action:'approve'});
  const fresh={...pin,decision:next.accepted.id};
  const changed=game(fresh,{title:'New approval',clue:''});
  const prior=await (await send(key)).text();
  assert.match(prior,/Earlier approval/);
  assert.ok(prior.includes('Review the changed source'));
  assert.doesNotMatch(prior,/Review the latest take before making/);
  assert.match(prior,/Board v2/);
  assert.match(prior,/48,72,36/);
  assert.doesNotMatch(prior,/format=film|format=play|New approval/);
  assert.equal((await send(compare+'board='+one+'&take='+changed.id)).status,409);
  const blocked=await (await send(compare+'take='+changed.id)).text();
  assert.match(blocked,/Give the audience a clue/);
  assert.doesNotMatch(blocked,/data-try-cut/u);
  assert.doesNotMatch(blocked,/data-stage-picture|One boat turns away/);
  assert.equal(store.storyboards.get(p,one).version,2);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('read, watch and play keep the shot and the choice across phone switches without saving anything',
  {skip:!chrome,timeout:55000},async t=>{
  const {game,pin,board,home,p,origin,key,lab,store,compare}=await setup(t);
  const game1=game(pin),one=board(pin);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:320,height:650},hasTouch:true,isMobile:true});
  const errors=[],writes=[];
  ui.on('pageerror',e=>errors.push(e.message));
  ui.setDefaultTimeout(8000);
  const el=s=>ui.locator(s),tab=k=>el('[data-view='+k+']').tap();
  const fit=async()=>assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  ui.on('request',r=>{
    if(r.method()!=='GET'||!r.url().startsWith(origin+'/'))writes.push(r.method());
  });
  await ui.goto(origin+home);
  // The film is available before the optional 3D scene arrives. The Guide
  // must still pause the clock if it opens during this interval.
  const room=Promise.withResolvers();
  t.after(()=>room.resolve());
  await ui.route('**/rooms/story-stage.mjs',async route=>{await room.promise;await route.continue()},{times:1});
  await el('#film-boards a[href*="/compare?"]').tap();
  await el('[data-book-screen]').waitFor();
  assert.equal(await el('blockquote').textContent(),passage);
  await fit();
  await tab('watch');
  assert.equal(await el('[data-view=play]').isDisabled(),true);
  assert.ok(!await el('[data-try-cut]').isVisible()||await el('[data-try-cut]').isDisabled());
  await ui.getByRole('button',{name:'Open Studio guide'}).tap();
  assert.match(await el('.gb-tutor').textContent(),/Pick a detail/);
  room.resolve();
  assert.equal(await el('[data-film-play]').textContent(),'Play');
  await ui.keyboard.press('Escape');
  await el('[data-cut="2"]').tap();
  await el('[data-scrub]').focus();
  for(let i=0;i<7;i++)await ui.keyboard.press('ArrowRight');
  assert.match(await el('[data-clock]').textContent(),/^F127 /);
  await tab('play');
  await el('[data-skip]').tap();
  assert.match(await el('[data-line]').textContent(),/bring Dad back/);
  assert.equal(await el('[data-frame]').textContent(),'F228');
  await fit();
  for(const side of ['left','right']){
    const box=await el('[data-choice='+side+']').boundingBox();
    assert.ok(box.y>=0&&box.y+box.height<=650);
  }
  await tab('watch');
  assert.match(await el('[data-clock]').textContent(),/^F127 /);
  await tab('read');
  await tab('play');
  await el('[data-choice=right]').tap();
  await el('[data-next-beat]').tap();
  const notes=el('[data-observed]');
  assert.ok((await notes.textContent()).includes(borrowedHour.rightLater));
  assert.ok(!(await notes.textContent()).includes(borrowedHour.leftLater));
  await el('[data-begin=play]').tap();
  await el('[data-next-beat]').tap();
  await el('[data-next-beat]').tap();
  await el('[data-choice=left]').tap();
  await el('[data-next-beat]').tap();
  assert.equal(await notes.locator('li').count(),2);
  assert.ok((await notes.textContent()).includes(borrowedHour.leftLater));
  assert.match(await notes.textContent(),/Skipped opening.+Played opening/s);
  await ui.setViewportSize({width:1280,height:800});
  await fit();
  assert.match(await el('a[href*="canvas?studioWork=beat."]').getAttribute('href'),new RegExp(game1.id));
  assert.equal(store.storyboards.get(p,one).version,1);
  assert.equal(lab.open(p,game1.id).status,'draft');
  const solo=game({...pin,start:pin.start+1});
  await ui.goto(origin+compare+'take='+solo.id);
  await tab('play');
  await el('[data-skip]').tap();
  await tab('watch');
  await el('[data-next-beat]').tap();
  await el('[data-next-beat]').tap();
  await el('[data-next-beat]').tap();
  assert.match(await notes.textContent(),/Film path/);
  await tab('play');
  assert.equal(await el('[data-frame]').textContent(),'F228');
  assert.equal(await el('[data-choice=left]').isVisible(),true);
  await ui.route('**/rooms/story-stage.mjs',route=>route.abort(),{times:1});
  await ui.goto(origin+compare+'take='+game1.id);
  await tab('play');
  await el('[data-skip]').tap();
  assert.match(await el('[data-map-only]').textContent(),/set could not load/);
  assert.equal(await el('[data-stage-picture]').isVisible(),false);
  assert.equal(await el('[data-choice=left]').isVisible(),true);
  assert.deepEqual(writes,[]);
  assert.deepEqual(errors,[]);
});

test('a film frame gives control at the game decision without overwriting either position or revealing the other ending',
  {skip:!chrome,timeout:60000},async t=>{
  const {game,pin,board,p,origin,key,lab,store,compare}=await setup(t);
  const take=game(pin),one=board(pin);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:320,height:650},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const errors=[],writes=[];
  ui.on('pageerror',e=>errors.push(e.message));
  ui.setDefaultTimeout(8000);
  const el=s=>ui.locator(s),tab=k=>el('[data-view='+k+']').tap();
  const forward=el('[data-try-cut]'),back=el('[data-back-cut]');
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  ui.on('request',r=>{
    if(r.method()!=='GET'||!r.url().startsWith(origin+'/'))writes.push(r.method());
  });
  await ui.goto(origin+compare+'board='+one+'&take='+take.id);
  await tab('play');
  await el('[data-begin=play]').tap();
  await el('[data-next-beat]').tap();
  assert.equal(await el('[data-frame]').textContent(),'F108');
  await tab('watch');
  await el('[data-cut="2"]').tap();
  await el('[data-scrub]').focus();
  for(let i=0;i<7;i++)await ui.keyboard.press('ArrowRight');
  await forward.focus();
  await ui.keyboard.press('Enter');
  await el('[data-control]').waitFor();
  assert.match(await el('[data-cut-origin]').innerText(),/Shot 3.*F127.*\+7/iu);
  assert.equal(await el('[data-frame]').textContent(),'F228');
  assert.equal(await el('[data-clue]').innerText(),borrowedHour.clue);
  assert.ok(await el('[data-choice=left]').evaluate(n=>n===document.activeElement));
  for(const button of ['left','right']){
    const bounds=await el('[data-choice='+button+']').boundingBox();
    assert.ok(bounds.y>=0&&bounds.y+bounds.height<=650);
  }
  assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await el('[data-choice=left]').tap();
  await el('[data-next-beat]').tap();
  const notes=el('[data-observed]');
  assert.match(await notes.innerText(),/F127/u);
  assert.ok((await notes.innerText()).includes(borrowedHour.leftLater));
  assert.ok(!(await notes.innerText()).includes(borrowedHour.rightLater));
  await el('[data-again-cut]').tap();
  assert.equal(await el('[data-frame]').textContent(),'F228');
  assert.ok(!await el('[data-again-cut]').isVisible());
  assert.match(await el('[data-cut-origin]').innerText(),/Shot 3.*F127.*\+7/iu);
  await el('[data-choice=left]').tap();
  await el('[data-next-beat]').tap();
  assert.equal(await notes.locator('li').count(),1);
  await back.tap();
  assert.ok(await forward.evaluate(n=>document.activeElement===n));
  assert.match(await el('[data-clock]').textContent(),/^F127 /);
  assert.equal(await el('[data-film-play]').textContent(),'Play');
  await tab('play');
  assert.equal(await el('[data-frame]').textContent(),'F108');
  assert.equal(await el('[data-pause]').textContent(),'Continue');
  assert.ok(!await el('[data-again-cut]').isVisible());
  // The playthrough may already be partway across the set when we try
  // the same decision from the film. Borrow the choice, not the camera.
  await el('[data-next-beat]').tap();
  const left=el('[data-choice=left]'),bearing=()=>left.getAttribute('data-bearing');
  const initial=await bearing();
  await el('[data-stage-picture]').focus();
  await ui.keyboard.down('w');
  await ui.waitForFunction(mark=>document.querySelector('[data-choice=left]').dataset.bearing!==mark,initial);
  await ui.keyboard.up('w');
  const walked=await bearing();
  assert.notEqual(walked,initial);
  await tab('watch');
  await forward.tap();
  assert.equal(await bearing(),initial);
  await el('[data-choice=right]').tap();
  await el('[data-next-beat]').tap();
  assert.equal(await notes.locator('li').count(),2);
  assert.ok((await notes.innerText()).includes(borrowedHour.rightLater));
  await tab('play');
  assert.equal(await bearing(),walked);
  assert.equal(await el('[data-frame]').textContent(),'F228');
  await tab('read');
  assert.ok(!await back.isVisible()&&!await forward.isVisible());
  await tab('watch');
  assert.match(await el('[data-clock]').textContent(),/^F127 /);
  await ui.setViewportSize({width:1280,height:800});
  await ui.goto(origin+compare+'take='+game({...pin,start:pin.start+1}).id);
  await tab('watch');
  await el('[data-begin=film]').tap();
  await el('[data-next-beat]').tap();
  assert.equal(await el('[data-frame]').textContent(),'F108');
  await forward.tap();
  assert.match(await el('[data-cut-origin]').innerText(),/Film path.*F108/u);
  await el('[data-choice=left]').tap();
  await el('[data-next-beat]').tap();
  await back.tap();
  assert.equal(await el('[data-frame]').textContent(),'F108');
  assert.equal(await el('[data-pause]').textContent(),'Continue');
  assert.equal(lab.open(p,take.id).status,'draft');
  assert.equal(store.storyboards.get(p,one).version,1);
  assert.deepEqual(writes,[]);
  assert.deepEqual(errors,[]);
});
