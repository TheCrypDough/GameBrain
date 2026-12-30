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

test('reworking an adaptation starts from the earlier board or latest take under a new approval',async t=>{
  const {p,q,pin,v,book,store,game,board,decision,send,home}=await setup(t);
  const id=board(pin,'When & <where>'),take=game(pin,{title:'When she waves'});
  const current=game(pin,{title:'Second tide'},take.id);
  const standalone=store.chapterFilms.saveShort(p,{id:uuid(),format:'portrait',title:'Unrelated',intent:'Private.',
    name1:'First',picture1:'Up',notes1:'',frames1:'50',name2:'Two',picture2:'The pier',notes2:'',frames2:'20',
    name3:'Three',picture3:'Down',notes3:'',frames3:'38'});
  const seq=store.storyboards.get(p,id);
  store.storyboards.update(p,id,'up',seq.shots[2].id,{expected:'1'});
  const update=book.save(p,{id:uuid(),parent:v.id,title:'New crossing',body:'New route.\n\n'+passage});
  const now=uuid(),draft=home.replace(v.id,update.id),path=draft+'?source='+now;
  const film=path+'&board='+id,play=path+'&take='+current.id;
  assert.equal((await send(film)).status,409);
  book.decide(p,{id:now,prior:decision,revision:update.id,action:'approve'});
  const map=await (await send('/studio/projects/'+p+'/manuscript/map')).text();
  assert.ok(map.includes(film.replace('&','&amp;')+'#adapt'));
  assert.ok(map.includes(play.replace('&','&amp;')+'#adapt'));
  const answer=await send(film);
  assert.equal(answer.status,200);
  const text=await answer.text();
  assert.ok(text.includes('data-rework')&&text.includes('When &amp; &lt;where&gt;'));
  assert.ok(text.includes('Board v1')&&text.includes('Board v2')&&text.includes('Save new storyboard'));
  assert.match(text,/Keep this intention private/);
  assert.doesNotMatch(text,/Secret introduction|Private interval|Excluded ending|Private casting note|<where>|A separate project/);
  assert.equal((await send(play)).status,200);
  assert.equal((await send(path+'&take='+take.id)).status,409);
  assert.equal((await send(film+'&take='+current.id)).status,400);
  assert.equal((await send(film+'&board='+id)).status,400);
  assert.equal((await send(film.replace(p,q))).status,404);
  assert.notEqual((await send(film,undefined,false)).status,200);
  assert.equal((await send(path+'&board='+standalone)).status,404);
  const another=book.save(p,{id:uuid(),parent:null,title:'Another chapter',body:'A separate project'});
  const later=uuid();
  book.decide(p,{id:later,prior:null,action:'approve',revision:another.id});
  assert.equal((await send(film.replace(update.id,another.id).replace(now,later))).status,409);
  assert.equal(store.storyboards.list(p).length,2);
  assert.equal(store.missions.list(p).length,0);
  assert.equal(store.storyLab.open(p,current.id).latest,current.id);
  const withdrawn=uuid();
  book.decide(p,{id:withdrawn,prior:now,revision:update.id,action:'withdraw'});
  assert.equal((await send(film)).status,409);
  book.decide(p,{id:uuid(),prior:withdrawn,revision:update.id,action:'approve'});
  assert.equal((await send(film)).status,409);
  assert.equal((await send(play)).status,409);
});

test('source review follows only work that would lose the current approval, without changing it',async t=>{
  const {p,q,pin,other,decision,v,game,board,book,send,home,store}=await setup(t);
  const next=book.save(p,{id:uuid(),parent:v.id,title:'Over the rail',body:'A later draft.'});
  const draft=home.replace(v.id,next.id),path=draft+'/impact?source='+decision;
  assert.ok(!(await (await send(draft)).text()).includes('data-source-impact'));
  assert.equal((await send(path)).status,409);
  const film=board(other,'Unfinished <board>');
  const old=game(pin,{title:'Cue one'});
  const take=game(other,{title:'A second chance'},old.id);
  const changed=await (await send(draft)).text();
  assert.ok(changed.includes('data-source-impact')&&changed.includes(path));
  assert.match(changed,/1 film board · 1 playable scene/);
  assert.ok(!changed.includes('A second chance')&&!changed.includes('Secret introduction.'));
  const review=await (await send(path)).text();
  assert.ok(review.includes('Unfinished &lt;board&gt;')&&review.includes('A second chance'));
  assert.ok(review.includes(home+'/compare?board='+film+'&amp;take='+take.id));
  assert.match(review,/No exact match in v2/);
  for(const secret of ['Cue one','Private casting note','Keep this intention','Light falls across','Secret introduction.',
    'Excluded ending.','A later draft.',old.id,'<form','data-adapt='])assert.ok(!review.includes(secret),secret);
  const withdrawing=await (await send(home+'/impact?source='+decision)).text();
  assert.match(withdrawing,/Before withdrawing v1/);
  assert.ok(!withdrawing.includes('A later draft.'));
  for(const bad of [draft+'/impact',path+'&source='+decision,path+'&start=1',path+'&start=0&end=2',
    path+'&at=0',path+'&extra=1',path+'&start=-1&end=10'])
    assert.equal((await send(bad)).status,400,bad);
  assert.equal((await send(path,{})).status,405);
  assert.notEqual((await send(path,undefined,false)).status,200);
  assert.equal((await send(path.replace(p,q))).status,404);
  assert.equal((await send(path.replace(decision,uuid()))).status,409);
  assert.equal(book.open(p,next.id).lastDecision,decision);
  assert.equal(store.missions.list(p).length,0);
  const newer=book.save(p,{id:uuid(),parent:next.id,title:'The storm',body:'<u> The bow. '+passage+' 🚤'});
  assert.equal((await send(path)).status,409);
  const latest=path.replace(next.id,newer.id);
  const once=await (await send(latest)).text();
  assert.match(once,/One exact match/);
  assert.ok(once.includes('&lt;u&gt; The bow.')&&!once.includes('<u>'));
  book.decide(p,{id:uuid(),revision:newer.id,action:'approve',prior:decision});
  assert.equal((await send(latest)).status,409);
  assert.equal((await send(home+'/impact?source='+decision)).status,409);
  assert.ok(!(await (await send(draft)).text()).includes('data-source-impact'));
});

test('source review handles identical words and overlapping matches, including LF and emoji',async t=>{
  const {p,game,book,send}=await setup(t);
  const text='🏮\nOne & <two>';
  const v=book.save(p,{id:uuid(),parent:null,title:'Lantern',body:'Private header\r\nThe pier '+text+'\r\n\r\naba\r\nEnd'});
  const decision=uuid(),start=v.body.indexOf(text),end=start+text.length;
  book.decide(p,{id:decision,prior:null,action:'approve',revision:v.id});
  const first=game({decision,start,end},{title:'Walk to the pier'});
  const pos=v.body.indexOf('aba');
  game({decision,start:pos,end:pos+3},{title:'Crossing'});
  const next=book.save(p,{id:uuid(),parent:v.id,title:'Lantern',body:'First '+text+'\r\n\r\nSecond '+text+'\n\nababa'});
  const path='/studio/projects/'+p+'/manuscript/'+next.id+'/impact?source='+decision;
  const here=await (await send(path)).text();
  assert.ok(here.includes('Selection 1 of 2')&&here.includes('Match 1 of 2'));
  assert.ok(here.includes('First ')&&here.includes('🏮\nOne &amp; &lt;two&gt;')&&here.includes(first.id));
  assert.ok(!here.includes('Second ')&&!here.includes('Private header')&&!here.includes('�'));
  const second=await (await send(path+'&start='+start+'&end='+end+'&at='+next.body.lastIndexOf(text))).text();
  assert.ok(second.includes('Second ')&&second.includes('Match 2 of 2')&&!second.includes('First '));
  const more=await (await send(path+'&start='+pos+'&end='+(pos+3))).text();
  assert.ok(more.includes('Selection 2 of 2')&&more.includes('Match 1 of 2')&&more.includes('Crossing'));
  assert.equal((await send(path+'&start='+pos+'&end='+(pos+3)+'&at=00')).status,400);
});

test('the chapter map keeps each approval, occurrence and current adaptation separate',async t=>{
  const {p,q,v,decision,pin,other,game,board,book,store,send,home}=await setup(t);
  const path='/studio/projects/'+p+'/manuscript/map';
  const view=async(suffix='')=>{
    const res=await send(path+suffix);
    assert.equal(res.status,200);
    return res.text();
  };
  assert.equal((await send(path,{})).status,405);
  assert.notEqual((await send(path,undefined,false)).status,200);
  for(const bad of ['?show=lost','?show=changed&show=changed','?take='+uuid(),'?page=0','?page=01','?page=2'])
    assert.equal((await send(path+bad)).status,400);
  assert.ok((await (await send(home)).text()).includes('href="'+path+'"'));
  const fresh=await view('?show=ready');
  assert.ok(fresh.includes('At the rail')&&fresh.includes('Adapt a passage'));
  const clock=board(pin,'Clock <b> & glass'),ferry=board(other,'The second crossing');
  const before=game(other,{title:'Try the crown'}),after=game(other,{title:'Turn it twice'},before.id);
  const privateWords='Personal message hidden here';
  const draft=book.save(p,{id:uuid(),parent:v.id,title:'The tide turns',body:privateWords});
  const elsewhere=book.save(q,{id:uuid(),parent:null,title:'Other project',body:privateWords});
  const excluded=[privateWords,'Secret introduction.','Private casting note',passage,'the “second boat”','Light falls across','this intention',
    elsewhere.title,elsewhere.id,'Clock <b>',before.id];
  const map=await view();
  for(const word of excluded)assert.ok(!map.includes(word),word);
  assert.match(map,/Clock &lt;b&gt; &amp; glass/);
  const together=home+'/compare?board='+ferry+'&amp;take='+after.id;
  assert.ok(map.includes(together)&&map.includes(home+'/compare?board='+clock+'&amp;watch=board"'));
  assert.ok(!map.includes('board='+clock+'&amp;take='));
  assert.equal((await send(together.replace('&amp;','&'))).status,200);
  assert.ok(map.includes('Newer draft')&&map.includes('The tide turns'));
  assert.ok((await view('?show=drafts')).includes(after.id));
  assert.ok(!(await view('?show=changed')).includes(after.id));
  assert.ok(!(await view('?show=ready')).includes(after.id));
  assert.ok(!(await (await send(path.replace(p,q))).text()).includes(clock));
  const newApproval=uuid();
  book.decide(p,{id:newApproval,action:'approve',revision:draft.id,prior:decision});
  const changed=await view('?show=changed');
  assert.ok(changed.includes(together)&&changed.includes('Earlier source'));
  assert.ok((await view('?show=ready')).includes('The tide turns'));
  assert.equal(store.manuscript.open(p,draft.id).lastDecision,newApproval);
  assert.equal(store.storyboards.list(p).length,2);
  assert.equal(store.missions.list(p).length,0);
});

test('withdrawing and approving the same words again cannot attach an earlier film to the new take',async t=>{
  const {p,v,decision,pin,game,board,book,send}=await setup(t);
  const path='/studio/projects/'+p+'/manuscript/map';
  const first=board(pin);
  const withdrawn=uuid();
  book.decide(p,{id:withdrawn,action:'withdraw',revision:v.id,prior:decision});
  const old=await (await send(path+'?show=changed')).text();
  assert.ok(old.includes(first)&&old.includes('Approval withdrawn'));
  const next=uuid();
  book.decide(p,{id:next,action:'approve',revision:v.id,prior:withdrawn});
  const take=game({...pin,decision:next},{title:'Same words'});
  const after=await (await send(path)).text();
  assert.ok(after.includes('Earlier approval')&&after.includes('take='+take.id));
  assert.ok(!after.includes('board='+first+'&amp;take='));
  assert.ok(!(await (await send(path+'?show=ready')).text()).includes('Same words'));
});

test('the chapter map names the withdrawn source separately from an unapproved rewrite',async t=>{
  const {p,v,pin,decision,book,board,send}=await setup(t);
  board(pin);
  const rewrite=book.save(p,{id:uuid(),parent:v.id,title:'The night crossing',body:'A new draft.'});
  book.decide(p,{id:uuid(),action:'withdraw',revision:v.id,prior:decision});
  const old=await (await send('/studio/projects/'+p+'/manuscript/map?show=changed')).text();
  assert.ok(old.includes('Approval withdrawn for v1')&&old.includes('Draft v2'));
  assert.ok(old.includes(rewrite.id)&&!old.includes('Adapt a passage'));
  assert.ok(!old.includes('Approval withdrawn for v2'));
});

test('a chapter map screening never adds a historical take after its story moves to other words',async t=>{
  const {pin,other,game,board,send,compare,p}=await setup(t);
  const film=board(pin);
  const retired=game(pin,{title:'Closed crossing'});
  const current=game(other,{title:'The other landing'},retired.id);
  const page=await (await send('/studio/projects/'+p+'/manuscript/map')).text();
  const filmOnly=compare+'board='+film+'&watch=board';
  assert.ok(page.includes(filmOnly.replace('&','&amp;'))&&page.includes('take='+current.id));
  assert.ok(!page.includes(retired.id));
  const reel=await (await send(filmOnly)).text();
  assert.match(reel,/data-board-screen/);
  assert.doesNotMatch(reel,/data-scene-screen|Closed crossing|The other landing/);
  const earlier=await (await send(compare+'take='+retired.id)).text();
  assert.match(earlier,/Closed crossing/);
  assert.match(earlier,/Earlier take/);
  for(const query of ['watch=board','watch=board&take='+current.id,'board='+film+'&watch=board&take='+retired.id,
    'board='+film+'&watch=other','board='+film+'&watch=board&watch=board'])
    assert.equal((await send(compare+query)).status,400);
});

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
test('reworking from the chapter map preserves the chosen repeated occurrence for a new board and take',
  {skip:!chrome,timeout:65000},async t=>{
  const {p,v,decision,pin,game,board,book,store,lab,origin,key}=await setup(t);
  const film=board(pin,'The first light'),take=game(pin,{title:'The dawn ferry'});
  const before=store.storyboards.get(p,film,1);
  const next=book.save(p,{id:uuid(),parent:v.id,title:'The harbour',
    body:'On the first boat.\n\nIn the east. '+passage+' Wait.\n\nIn the west. '+passage+' Now.'});
  const active=uuid(),base='/studio/projects/'+p+'/manuscript';
  book.decide(p,{id:active,prior:decision,revision:next.id,action:'approve'});
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:320,height:762},hasTouch:true,isMobile:true});
  ui.setDefaultTimeout(9000);
  const errors=[],writes=[],el=s=>ui.locator(s);
  ui.on('pageerror',e=>errors.push(e.message));
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  ui.on('request',r=>{if(r.method()!=='GET'||!r.url().startsWith(origin+'/'))writes.push([r.method(),new URL(r.url()).pathname])});
  const fits=async()=>assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const input=name=>el('[data-adapt] [name="'+name+'"]').first();
  const choose=async kind=>{
    await ui.goto(origin+base+'/map?show=changed');
    await el('[data-rework-'+kind+']').first().tap();
    await el('[data-rematch]').waitFor();
    assert.equal(await el('[data-adapt] button[type=submit]').isDisabled(),true);
    assert.equal(await input('start').inputValue(),'');
    assert.match(await el('[data-rematch]').innerText(),/In the east/);
    await el('[data-match-next]').tap();
    assert.match(await el('[data-rematch]').innerText(),/In the west/);
    assert.equal(await input('start').inputValue(),'');
    await el('[data-match-use]').tap();
    assert.equal(await input('start').inputValue(),String(next.body.lastIndexOf(passage)));
    assert.equal(await input('end').inputValue(),String(next.body.lastIndexOf(passage)+passage.length));
    assert.equal(await input('decision').inputValue(),active);
    await fits();
  };
  await choose('board');
  for(const width of [320,375,768,1280]){
    await ui.setViewportSize({width,height:762});
    await fits();
  }
  await ui.setViewportSize({width:320,height:762});
  assert.equal(await input('picture1').inputValue(),before.shots[0].picture);
  assert.equal(await input('title').inputValue(),before.title);
  assert.equal(await input('notes1').inputValue(),before.shots[0].notes);
  assert.equal(await input('intent').inputValue(),before.intent);
  assert.equal(await input('format').inputValue(),before.format);
  await input('title').fill('The last light');
  await input('picture3').fill('The shadow of the boat crosses the clock.');
  await input('frames3').fill('42');
  await el('[data-reel-open]:enabled').tap();
  await el('[data-film-dialog] [data-cut="2"]').tap();
  assert.match(await el('[data-film-dialog] [data-clock]').innerText(),/^F120 \/ 161/);
  await ui.keyboard.press('Escape');
  assert.deepEqual(writes,[]);
  await el('[data-adapt] button[type=submit]').tap();
  await el('[data-saved-film][open]').waitFor();
  const fresh=store.chapterFilms.list(p,next.id)[0];
  assert.notEqual(fresh.id,film);
  const revised=store.storyboards.get(p,fresh.id,1);
  assert.equal(revised.title,'The last light');
  assert.equal(revised.shots[2].picture,'The shadow of the boat crosses the clock.');
  assert.deepEqual(store.chapterFilms.origin(p,fresh.id,1).frames,[48,72,42]);
  assert.equal(store.chapterFilms.origin(p,fresh.id,1).start,next.body.lastIndexOf(passage));
  assert.deepEqual(store.storyboards.get(p,film,1),before);
  await choose('take');
  await el('[data-adapt] button[type=submit]').tap();
  await el('[data-passage]').waitFor();
  const current=lab.open(p,lab.open(p,take.id).latest);
  assert.equal(current.version,2);
  assert.deepEqual(current.scene,take.scene);
  assert.equal(current.passage.start,next.body.lastIndexOf(passage));
  assert.equal(current.passage.decision,active);
  assert.equal(current.status,'draft');
  assert.equal(lab.open(p,take.id).passage.decision,decision);
  await ui.goto(origin+base+'/map');
  const link=el('[data-chapter-compare][href*="'+fresh.id+'"]');
  assert.equal(await link.getAttribute('href'),base+'/'+next.id+'/compare?board='+fresh.id+'&take='+current.id);
  await link.tap();
  await el('[data-scene-screen]').waitFor({state:'attached'});
  assert.equal(await el('[data-book-screen] blockquote').textContent(),passage);
  assert.deepEqual(writes,[['POST',base+'/'+next.id+'/film'],['POST',base+'/'+next.id+'/relink']]);
  assert.deepEqual(errors,[]);
});
test('reworking a portrait film can use different words and a stale save keeps the edit on screen',
  {skip:!chrome,timeout:55000},async t=>{
  const {p,pin,v,book,store,decision,origin,key}=await setup(t);
  const film=store.chapterFilms.save(p,v.id,pin,{
    id:uuid(),format:'portrait',title:'A bell & a boat',intent:'No signal.\nA second try.',
    name1:'Look up',picture1:'<Near the roof>',notes1:'Pause & wait',frames1:'40',
    name2:'Tide',picture2:'A rope drops.',notes2:'',frames2:'51',
    name3:'The bell',picture3:'Cut to the bell.',notes3:'',frames3:'34'});
  const next=book.save(p,{id:uuid(),parent:v.id,title:'A changed chapter',
    body:'The bell is still.\n\nThe island is empty.\n\nThen the rope jumps.'});
  const active=uuid(),base='/studio/projects/'+p+'/manuscript';
  book.decide(p,{id:active,prior:decision,revision:next.id,action:'approve'});
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:742},hasTouch:true,isMobile:true});
  ui.setDefaultTimeout(9000);
  const el=s=>ui.locator(s),input=name=>el('[data-adapt] [name="'+name+'"]').first();
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await ui.goto(origin+base+'/'+next.id+'?source='+active+'&board='+film+'#adapt');
  await el('[data-match-status]').filter({hasText:'No exact match'}).waitFor();
  assert.ok(await el('[data-match-use]').isHidden());
  assert.ok(await el('[data-adapt] button[type=submit]').isDisabled());
  assert.equal(await input('format').inputValue(),'portrait');
  assert.equal(await input('frames2').inputValue(),'51');
  assert.equal(await input('picture1').inputValue(),'<Near the roof>');
  assert.equal(await input('intent').inputValue(),'No signal.\nA second try.');
  await ui.getByRole('button',{name:'Open Studio guide'}).tap();
  assert.match(await el('dialog.gb-tutor').innerText(),/Choose the new words/);
  await ui.keyboard.press('Escape');
  await el('[data-adapt] [data-next]').tap();
  assert.equal(await input('start').inputValue(),'0');
  await el('[data-adapt] [data-next]').tap();
  assert.equal(await input('start').inputValue(),String(next.body.indexOf('The island')));
  const start=next.body.indexOf('rope');
  await el('[data-body]').evaluate((text,pos)=>text.setSelectionRange(pos,pos+4),start);
  await el('[data-excerpt]').filter({hasText:'rope'}).waitFor();
  assert.equal(await input('start').inputValue(),String(start));
  await input('picture3').fill('Author edit');
  const withdrawn=uuid();
  book.decide(p,{id:withdrawn,revision:next.id,prior:active,action:'withdraw'});
  book.decide(p,{id:uuid(),revision:next.id,prior:withdrawn,action:'approve'});
  await el('[data-adapt] button[type=submit]').tap();
  await el('[data-adapt] [role=status]').filter({hasText:'Your entries are still here'}).waitFor();
  assert.equal(await input('picture3').inputValue(),'Author edit');
  assert.equal(store.chapterFilms.list(p,next.id).length,0);
  assert.equal(store.storyboards.get(p,film).version,1);
});

test('source review on a phone compares each occurrence, returns to the decision and keeps an unsaved scene',
  {skip:!chrome,timeout:60000},async t=>{
  const {p,v,decision,pin,other,game,board,book,home,key,origin}=await setup(t);
  const film=board(pin,'The last bell'),take=game(pin,{title:'The other boat'});
  game(other,{title:'X'.repeat(78)});
  const next=book.save(p,{id:uuid(),parent:v.id,title:'Two bells',
    body:'First bell. '+passage+' Stay here.\n\nSecond bell. '+passage+' Time to leave.'});
  const draft=home.replace(v.id,next.id);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:320,height:752},hasTouch:true,isMobile:true});
  ui.setDefaultTimeout(9000);
  const errors=[],writes=[],el=s=>ui.locator(s);
  ui.on('pageerror',e=>errors.push(e.message));
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  ui.context().on('request',r=>{if(r.method()!=='GET'||!r.url().startsWith(origin+'/'))writes.push(r.method())});
  const go=name=>ui.getByRole('link',{name}).tap();
  const fits=async()=>assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await ui.goto(origin+draft);
  await el('[data-source-impact]').tap();
  await el('[data-impact-review]').waitFor();
  assert.ok((await el('.mi-quotes section').last().innerText()).includes('First bell.'));
  assert.equal(await el('[data-screen-source]').getAttribute('href'),home+'/compare?board='+film+'&take='+take.id);
  for(const width of [320,375,768,1024,1280]){
    await ui.setViewportSize({width,height:780});
    await fits();
  }
  await ui.setViewportSize({width:320,height:752});
  await ui.getByRole('button',{name:'Open Studio guide'}).tap();
  assert.match(await el('dialog.gb-tutor').innerText(),/same words/);
  await ui.keyboard.press('Escape');
  await go(/Next match/);
  await el('.mi-matches').filter({hasText:'Match 2 of 2'}).waitFor();
  assert.ok((await el('.mi-quotes section').last().innerText()).includes('Time to leave.'));
  await go(/Previous match/);
  await el('.mi-matches').filter({hasText:'Match 1 of 2'}).waitFor();
  await go(/Next selection/);
  await el('.mi-selections').filter({hasText:'Selection 2 of 2'}).waitFor();
  assert.ok((await el('.mi-work').innerText()).includes('X'.repeat(78)));
  await fits();
  await go('Return to the decision');
  await el('#source-decision .ms-decision button').waitFor();
  assert.match(await el('.ms-decision button').innerText(),/Approve v2/);
  assert.equal(book.open(p,next.id).lastDecision,decision);

  await ui.goto(origin+home);
  const note=el('[data-adapt] [name=title]').first();
  await note.fill('Keep this unsaved scene');
  await el('#source-decision summary').tap();
  const tab=ui.waitForEvent('popup');
  await el('[data-source-impact]').tap();
  const check=await tab;
  await check.locator('[data-impact-review]').waitFor();
  assert.match(await check.locator('h1').innerText(),/Before withdrawing v1/);
  await check.close();
  assert.equal(await note.inputValue(),'Keep this unsaved scene');
  assert.equal(book.open(p,v.id).lastDecision,decision);
  assert.deepEqual(errors,[]);
  assert.deepEqual(writes,[]);
});
test('the chapter map reaches the selected words, first film, current game and next page on a phone',
  {skip:!chrome,timeout:60000},async t=>{
  const {game,pin,board,home,p,origin,key,book,store,send}=await setup(t);
  const take=game(pin,{title:'Turn back the tide'}),film=board(pin,'The second boat');
  const base='/studio/projects/'+p+'/manuscript',path=base+'/map';
  store.storyboards.update(p,film,'sequence',null,{expected:'1',title:'Pier at dawn',format:'landscape',intent:'Hear the clock.'});
  const titles=['The coast road','Postage due','A room above the water','Two tickets','The short way home',
    'Where we left off','The keeper','Crown and anchor','The third crossing','Time borrowed','First light',
    'The last watch','X'.repeat(100)];
  for(const [index,title] of titles.entries()){
    const v=book.save(p,{id:uuid(),parent:null,title,body:passage});
    if(index===1||index===3)continue;
    const decision=uuid();
    book.decide(p,{id:decision,prior:null,action:'approve',revision:v.id});
    if(index===0){
      const link={decision,start:0,end:passage.length};
      game(link,{title:'Ring the bell'});
      book.save(p,{id:uuid(),parent:v.id,title:'The coast road',body:'Earlier morning.'});
    }
    if(index===2){
      game({decision,start:0,end:passage.length},{title:'A window seat'});
      book.decide(p,{id:uuid(),prior:decision,action:'withdraw',revision:v.id});
    }
  }
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:320,height:740},hasTouch:true,isMobile:true});
  const errors=[],writes=[],el=s=>ui.locator(s);
  ui.on('pageerror',e=>errors.push(e.message));
  ui.setDefaultTimeout(9000);
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  ui.on('request',r=>{if(r.method()!=='GET'||!r.url().startsWith(origin+'/'))writes.push(r.method())});
  await ui.goto(origin+home);
  await ui.getByRole('link',{name:'Chapter map'}).tap();
  await el('[data-chapter-map]').waitFor();
  assert.equal(await el('[data-chapter]').count(),12);
  const first=el('[data-chapter]').first();
  assert.ok((await first.innerText()).includes('Pier at dawn'));
  const edit=await first.getByRole('link',{name:/Pier at dawn/}).getAttribute('href');
  assert.equal(edit,'/studio/projects/'+p+'/content/storyboards/'+film+'/2');
  assert.equal((await send(edit)).status,200);
  assert.equal(await first.locator('[data-chapter-compare]').getAttribute('href'),home+'/compare?board='+film+'&take='+take.id);
  const fits=async()=>assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  for(const width of [320,375,768,1024,1280]){
    await ui.setViewportSize({width,height:780});
    await fits();
    const clear=await ui.evaluate(async()=>{
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      const bounds=selector=>document.querySelector(selector).getBoundingClientRect();
      const a=bounds('.gb-coach'),b=bounds('.mp-list');
      return a.right<=b.left||a.left>=b.right||a.top>=b.bottom||a.bottom<=b.top;
    });
    assert.equal(clear,true,'Studio guide covers the map at '+width);
  }
  await ui.setViewportSize({width:320,height:740});
  await ui.getByRole('button',{name:'Open Studio guide'}).tap();
  assert.match(await el('dialog.gb-tutor').innerText(),/Find the source/);
  await ui.keyboard.press('Escape');
  await first.locator('[data-chapter-compare]').tap();
  await el('[data-book-screen]').waitFor();
  assert.equal(await el('blockquote').textContent(),passage);
  await ui.goto(origin+path);
  await ui.getByRole('link',{name:'Next →'}).tap();
  await el('.mp-pagination').filter({hasText:'Page 2 of 2'}).waitFor();
  assert.equal(await el('[data-chapter]').count(),2);
  assert.ok((await el('.mp-list').innerText()).includes(titles.at(-1)));
  await fits();
  await el('a[href$="?show=changed"]').tap();
  await el('a[href$="?show=changed"][aria-current="page"]').waitFor();
  assert.equal(await el('[data-chapter]').count(),1);
  assert.match(await el('.mp-list').innerText(),/A window seat/);
  await el('a[href$="?show=drafts"]').tap();
  await el('a[href$="?show=drafts"][aria-current="page"]').waitFor();
  assert.equal(await el('[data-chapter]').count(),1);
  assert.match(await el('.mp-list').innerText(),/Ring the bell/);
  await fits();
  await el('a[href$="?show=ready"]').tap();
  await el('a[href$="?show=ready"][aria-current="page"]').waitFor();
  await el('.mp-list a').first().tap();
  await el('[data-adapt]').waitFor();
  assert.deepEqual(writes,[]);
  assert.deepEqual(errors,[]);
});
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

test('passage progress follows the selected occurrence, take approvals, both paths and actual release history',async t=>{
  const {rubric}=await import('../src/story-lab/scene.mjs');
  const {home,p,q,book,lab,pin,v,other,store,send,board,game}=await setup(t);
  const selected=game(other),unrelated=game(pin);
  const film=board(other,'Turn the ferry'),secret=board(pin,'Unrelated title');
  const approve=key=>{
    const id=uuid();
    lab.review(p,key,{id,prior:null,decision:'approve',note:'Unshared takeaway',
      answers:Object.fromEntries(Object.keys(rubric).map(tag=>[tag,'holds']))});
    return id;
  };
  const review=approve(selected.id),second=approve(unrelated.id);
  const originalBoard=lab.board(p,selected.id);
  const build=(take,review,next='')=>store.storyPaths.save(p,take,{review,left:next,right:next},{});
  const id=build(selected.id,review);
  const later=build(unrelated.id,second,selected.id+'.'+review);
  const separate=build(unrelated.id,second);
  const progress=()=>book.progress(p,v.id,other,store);
  const get=()=>progress().editions.find(row=>row.id===id);
  const url=home+'/progress?'+new URLSearchParams(other);
  const results=progress();
  assert.equal(results.line,7);
  assert.deepEqual(results.films.map(x=>x.id),[film]);
  assert.equal(results.scenes[0].board.id,originalBoard.id);
  assert.equal(results.editions.length,2);
  assert.equal(get().state,'Awaiting review');
  assert.deepEqual(results.editions.find(row=>row.id===later).sources.map(s=>s.part),['After A','After B']);
  const signedOut=await send(url,undefined,false);
  assert.equal(signedOut.status,303);
  assert.match(signedOut.headers.get('location'),/sign-in/);
  assert.equal((await send(url,{})).status,405);
  assert.equal((await send(url+'&start=0')).status,400);
  assert.equal((await send(url.replace(p,q))).status,404);
  assert.equal((await send(url.replace(v.id,uuid()))).status,404);
  const res=await send(url),html=await res.text();
  assert.equal(res.status,200);
  assert.match(res.headers.get('cache-control'),/no-store/);
  assert.ok(html.includes('Turn the ferry')&&html.includes('&lt;yes&gt;'));
  assert.doesNotMatch(html,/Unshared takeaway|Secret introduction|Private interval|Private casting note|Unrelated title|Excluded ending|Keep this intention private/);
  for(const value of [unrelated.id,secret,separate])assert.ok(!html.includes(value));
  const accept=revision=>store.review(p,revision,{decision:'accepted',reviewer:'Creator',evidence:'Played the scene.'});
  accept(id);
  assert.equal(get().state,'Accepted · Unpublished');
  store.publish(p,id);
  assert.equal(get().state,'Currently listed');
  const draft=game(other,{title:'Another day'},selected.id);
  const changed=progress();
  assert.equal(changed.scenes[0].id,draft.id);
  assert.equal(changed.scenes[0].current,null);
  assert.ok(get().sources[0].changed);
  assert.equal(get().sources[0].take,selected.id);
  assert.equal(get().state,'Currently listed');
  accept(separate);
  const replacement=store.publish(p,separate);
  assert.equal(get().state,'Earlier release');
  store.withdraw(p,replacement);
  assert.equal(get().state,'Withdrawn');
  const stop=uuid();
  book.decide(p,{id:stop,action:'withdraw',prior:other.decision,revision:v.id});
  const decision=uuid();
  book.decide(p,{id:decision,action:'approve',prior:stop,revision:v.id});
  assert.ok(progress().pin.changed);
  const fresh=book.progress(p,v.id,{...other,decision},store);
  assert.equal(fresh.editions.length+fresh.scenes.length+fresh.films.length,0);
  const past=await (await send(url)).text();
  assert.match(past,/Earlier approval/);
  assert.doesNotMatch(past,/#adapt-team/);
});

test('the phone follows a passage from the map to each crew with the original words and no automatic mission',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:40000},async t=>{
  const {home,origin,key,book,p,pin,other,v,game,board}=await setup(t);
  const id=board(other,'After the crossing'),take=game(other);
  game(pin,{title:'Another occurrence'});
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  const sent=[],errors=[];
  page.setDefaultTimeout(6500);
  page.on('request',r=>{if(r.method()==='POST')sent.push(r.url());});
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin}});
  const open=path=>page.goto(origin+path);
  const pick=selector=>page.locator(selector);
  await open(home.slice(0,-36)+'map');
  const chapter=pick('[data-chapter] summary').first();
  if(!await pick('[data-follow]').first().isVisible())await chapter.tap();
  await pick('[data-follow]').nth(1).tap();
  await pick('[data-passage-progress]').waitFor();
  const result=page.url();
  assert.equal(new URL(result).searchParams.get('start'),String(other.start));
  assert.equal(await pick('.passage-progress blockquote').innerText(),passage);
  assert.equal(await pick('[data-board="'+id+'"]').count(),1);
  assert.equal(await pick('[data-progress-take="'+take.id+'"]').count(),1);
  assert.equal(await page.getByText('Another occurrence').count(),0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  for(const kind of ['film','scene']){
    await page.getByText('Ask the '+kind+' crew',{exact:true}).tap();
    await pick('#adapt-team[open]').waitFor();
    assert.equal(await pick('[data-excerpt]').textContent(),passage);
    assert.equal(await pick('[data-progress-link]').evaluate(a=>a.href),result);
    assert.equal(await pick('[name=start]').first().inputValue(),String(other.start));
    await page.goto(result);
  }
  await page.getByText('Read, watch and play',{exact:true}).tap();
  await pick('[data-passage-compare]').waitFor();
  assert.equal(await pick('a[href*="/progress?"]').first().evaluate(a=>a.href),result);
  assert.equal(book.open(p,v.id).accepted.id,other.decision);
  assert.deepEqual(sent,[]);
  assert.deepEqual(errors,[]);
});

async function editionSource(t){
  const ctx=await setup(t),{store,p,book,pin,other,game,board,v}=ctx;
  const {readingCopy}=await import('../src/manuscript/reading-copy.mjs');
  const script={id:uuid(),title:'Before sunrise',parent:null,fork:false,scenes:[{
    key:uuid(),heading:'EXT. BOAT HOUSE - DAWN',body:'The second bell rings.',notes:'Private script note',source:other}]};
  const scripts=store.screenplays;
  scripts.save(p,script);
  scripts.decide(p,{id:uuid(),prior:null,revision:script.id,action:'use'});
  const revised=scripts.save(p,{...script,parent:script.id,id:uuid(),title:'Unchosen script'});
  const boardId=board(pin),scene=game(pin,{title:'Last call'});
  const changed=book.save(p,{id:uuid(),parent:v.id,title:'A choice at the rail',body:'New ending.'});
  const opening=book.save(p,{id:uuid(),parent:null,title:'The crossing',body:'Unapproved opening.'});
  const keep=ids=>{
    const input={title:'Crossing at sunrise',byline:'',language:'en',selection:JSON.stringify(ids)};
    return book.editions.keep(p,{...input,review:readingCopy(book,p,input).review});
  };
  const edition=keep([opening.id,changed.id]),initial=keep([v.id]);
  const base='/studio/projects/'+p+'/manuscript';
  return {...ctx,revised,script,boardId,scene,opening,changed,edition,initial,base,map:base+'/map?edition='};
}

test('an edition follows exact approvals into scripts, boards and play even when the book chooses another draft',async t=>{
  const {p,q,book,edition,map,v,pin,other,send,initial,changed,revised,script,base,decision}=await editionSource(t);
  const get=(id,show='all')=>book.chapterMap(p,new URLSearchParams({edition:id,show}));
  const view=get(edition);
  assert.deepEqual(view.counts,{all:2,check:2,film:1,script:1,play:1});
  assert.deepEqual(view.rows.map(row=>row.book.title),['The crossing','A choice at the rail']);
  const [chapter]=get(edition,'script').rows;
  assert.equal(chapter.number,2);
  assert.equal(chapter.same,false);
  assert.equal(chapter.book.id,changed.id);
  assert.equal(chapter.source,v.id);
  const [screen,prose]=chapter.passages;
  assert.equal(screen.start,pin.start);
  assert.equal(screen.boards.length,1);
  assert.equal(screen.takes.length,1);
  assert.equal(screen.scripts,undefined);
  assert.equal(prose.start,other.start);
  assert.deepEqual([screen.line,screen.column,prose.line,prose.column],[3,1,7,1]);
  assert.deepEqual(prose.scripts.map(row=>row.id),[revised,script.id]);
  assert.equal(prose.scripts[1].chosen,script.id);
  assert.equal(get(initial,'check').rows.length,0);
  assert.equal((await send(map+edition,undefined,false)).status,303);
  assert.equal((await send(map.replace(p,q)+edition)).status,404);
  for(const tail of ['&extra=x','&edition='+initial,'&show=__proto__','&page=2','&show=all&show=check'])
    assert.equal((await send(map+edition+tail)).status,400);
  const html=await (await send(map+edition+'&show=film')).text();
  assert.match(html,/Chosen script v1/);
  assert.match(html,/Draft script v2/);
  assert.match(html,/Read, watch and play/);
  assert.ok(html.includes(base+'/'+changed.id+'/drafts?with='+v.id));
  assert.doesNotMatch(html,/Private script note|Secret introduction|The second bell rings|Excluded ending|Private casting note/);
  book.decide(p,{id:uuid(),revision:changed.id,prior:decision,action:'approve'});
  const later=get(edition,'play').rows[0];
  assert.equal(later.same,true);
  assert.equal(later.check,true);
  assert.ok(later.passages.every(row=>!row.active));
  assert.equal(get(initial,'check').rows.length,1);
  assert.equal(book.editions.open(p,initial).copy.chapters[0].id,v.id);
});

test('a phone follows a saved edition into the right occurrence and back without opening another version',
  {skip:!chrome,timeout:28000},async t=>{
  const {origin,key,p,book,base,map,edition,other,v,scene,boardId}=await editionSource(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(6500);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin}});
  const el=q=>page.locator(q);
  await page.goto(origin+base+'/reading?edition='+edition);
  await el('[data-book-map]').tap();
  await page.waitForURL(origin+map+edition);
  await el('.mp-filter a[href*="show=script"]').tap();
  await el('[data-chapter] [data-follow]').first().waitFor();
  assert.equal(await el('[data-chapter] .mp-no').textContent(),'02');
  assert.equal(await el('[data-chapter-compare]').count(),1);
  const comparison=await el('[data-chapter-compare]').getAttribute('href');
  assert.ok(comparison.includes('take='+scene.id)&&comparison.includes('board='+boardId));
  for(const width of [320,375,1280]){
    await page.setViewportSize({width,height:812});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  }
  await el('[data-follow]').nth(1).tap();
  await page.waitForURL(u=>u.pathname.endsWith('/'+v.id+'/progress'));
  assert.equal(new URL(page.url()).searchParams.get('start'),String(other.start));
  await el('#scripts').waitFor();
  assert.match(await el('#scripts').innerText(),/Before sunrise/);
  await page.goBack();
  await page.getByRole('link',{name:'← Edition 1'}).tap();
  await el('.ms-edition').waitFor();
  assert.equal(book.editions.list(p).length,2);
  assert.deepEqual(errors,[]);
});
