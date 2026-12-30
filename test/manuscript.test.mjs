import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {openStudio} from '../src/studio-store.mjs';
import {rubric,sceneExample,publicScene} from '../src/story-lab/scene.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {once} from 'node:events';
import {createStudioServer} from '../src/studio-server.mjs';
import {filmPlan} from '../src/story-lab/film.mjs';
import {firstOutput} from '../src/production/plan.mjs';
import {chromium} from 'playwright-core';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {DatabaseSync} from 'node:sqlite';

const status=code=>error=>error.status===code;
const project={title:'Lift 17',creator:'Studio',media:'content',description:'One impossible floor.'};
const passage='The arrow blinks twice. The doors open between floors.';
const draft=(parent=null)=>({id:uuid(),parent,title:'The missing floor',body:'✦ Private notes.\r\n\r\n'+passage+'\n\n'+passage});
const choose=(revision,prior=null,action='approve')=>({id:uuid(),revision,prior,action});
function setup(t){
  const studio=openStudio(':memory:');
  t.after(()=>studio.close());
  const p=studio.createProject(project),q=studio.createProject({...project,media:'film'});
  return {studio,p,q,book:studio.manuscript,lab:studio.storyLab};
}

test('private chapters keep draft history separate from the exact version the author opens to adaptations',t=>{
  const {p,q,book}=setup(t);
  const first=draft(),v1=book.save(p,first);
  assert.equal(v1.version,1);
  assert.equal(v1.body,first.body.replaceAll('\r\n','\n'));
  assert.equal(v1.accepted,null);
  assert.deepEqual(book.save(p,first),v1);
  assert.throws(()=>book.save(p,{...first,title:'Other'}),status(409));
  assert.throws(()=>book.save(q,first),status(409));
  assert.throws(()=>book.open(q,v1.id),status(404));
  assert.throws(()=>book.save(q,draft(v1.id)),status(404));
  assert.throws(()=>book.save(p,{...draft(),body:' '}),status(400));
  assert.throws(()=>book.save(p,{...draft(),body:'x'.repeat(60001)}),status(400));
  assert.throws(()=>book.save(p,{...draft(),body:'x\u0000x'}),status(400));
  assert.throws(()=>book.save(p,{...draft(),author:true}),status(400));
  const approve=choose(v1.id);
  assert.throws(()=>book.decide(q,approve),status(404));
  const accepted=book.decide(p,approve);
  assert.deepEqual(accepted.accepted,{id:approve.id,revision:v1.id,version:1});
  assert.deepEqual(book.decide(p,approve),accepted);
  const second=book.save(p,{...draft(),title:'Roof garden'});
  const v2=book.save(p,{...draft(v1.id),title:'A silent floor',body:'The doors close.'});
  assert.deepEqual(v2.accepted,accepted.accepted);
  assert.equal(v2.latest,v2.id);
  assert.equal(book.open(p,v1.id).latest,v2.id);
  assert.deepEqual(v2.history.map(x=>x.id),[v2.id,v1.id]);
  assert.deepEqual(book.list(p).map(x=>x.id),[v2.id,second.id]);
  assert.deepEqual(book.list(q),[]);
  assert.doesNotMatch(JSON.stringify(book.list(p)),/Private notes/);
  assert.throws(()=>book.save(p,draft(v1.id)),status(409));
  assert.throws(()=>book.decide(p,choose(v1.id,approve.id)),status(409));
  assert.throws(()=>book.decide(p,choose(v2.id)),status(409));
  const stop=choose(v1.id,approve.id,'withdraw');
  const withdrawn=book.decide(p,stop);
  assert.equal(withdrawn.accepted,null);
  assert.equal(withdrawn.lastDecision,stop.id);
  assert.throws(()=>book.decide(p,choose(v2.id,approve.id)),status(409));
  const active=book.decide(p,choose(v2.id,stop.id));
  assert.equal(active.accepted.revision,v2.id);
  assert.equal(book.decide(p,approve).accepted.revision,v2.id);
  assert.throws(()=>book.decide(p,{...approve,action:'withdraw'}),status(409));
});

function accept(){
  return {id:uuid(),prior:null,decision:'approve',note:'Tested in both modes.',
    answers:Object.fromEntries(Object.keys(rubric).map(name=>[name,'holds']))};
}
test('a take keeps the exact occurrence, author decision and revision through adaptation edits and a source replacement',t=>{
  const {studio,lab,book,p,q}=setup(t);
  const first=book.save(p,draft()),decision=choose(first.id);
  const start=first.body.lastIndexOf(passage),end=start+passage.length;
  const pin={decision:decision.id,start,end};
  const source={id:uuid(),parent:null,fact:null,scene:{...sceneExample,prose:passage},passage:pin};
  assert.throws(()=>lab.save(p,source),status(404));
  book.decide(p,decision);
  assert.throws(()=>lab.save(q,source),status(404));
  for(const [a,b] of [[-1,end],[0,0],[start,start],[1.5,3],[start,end+1],['1',3]])
    assert.throws(()=>lab.save(p,{...source,passage:{...pin,start:a,end:b}}),status(400));
  const take=lab.save(p,source);
  assert.equal(take.passage.text,passage);
  assert.equal(take.passage.revision,first.id);
  assert.equal(take.passage.start,start);
  assert.equal(take.passage.changed,false);
  assert.deepEqual(lab.save(p,source),take);
  const earlier=first.body.indexOf(passage);
  assert.throws(()=>lab.save(p,{...source,passage:{...pin,start:earlier,end:earlier+passage.length}}),status(409));
  const revision={id:uuid(),parent:take.id,scene:{...source.scene,prose:'A shorter adaptation.'},fact:null};
  const cut=lab.save(p,revision);
  assert.deepEqual(cut.passage,take.passage);
  assert.deepEqual(book.takes(p,first.id).map(row=>row.id),[cut.id]);
  assert.throws(()=>book.takes(q,first.id),status(404));
  assert.doesNotMatch(JSON.stringify(publicScene(take.scene)),/arrow blinks|Private notes/);
  assert.doesNotMatch(JSON.stringify(studioWorkReview(studio,p,'beat.'+take.id)),/arrow blinks|Private notes/);
  const review=accept();
  lab.review(p,cut.id,review);
  const updated=book.save(p,{...draft(first.id),body:'The lift has stopped.'});
  assert.equal(lab.approved(p,cut.id,review.id).status,'approved');
  book.decide(p,choose(updated.id,decision.id));
  const old=lab.open(p,cut.id);
  assert.equal(old.status,'source-changed');
  assert.equal(old.passage.changed,true);
  assert.equal(old.passage.text,passage);
  assert.equal(old.passage.active,updated.id);
  assert.throws(()=>lab.approved(p,cut.id,review.id),status(409));
  assert.throws(()=>lab.board(p,cut.id),status(409));
  assert.throws(()=>lab.save(p,{...revision,id:uuid(),parent:cut.id}),status(409));
  const next=book.open(p,updated.id);
  const rebase={...revision,id:uuid(),parent:cut.id,passage:{decision:next.accepted.id,start:0,end:next.body.length}};
  const other=book.save(p,draft()),unrelated=book.decide(p,choose(other.id));
  assert.throws(()=>lab.save(p,{...rebase,passage:{...rebase.passage,decision:unrelated.accepted.id}}),status(409));
  const replacement=lab.save(p,rebase);
  assert.equal(replacement.status,'draft');
  assert.equal(replacement.passage.text,updated.body);
  assert.deepEqual(replacement.scene,cut.scene);
  assert.equal(replacement.reviews.length,0);
  assert.deepEqual(book.takes(p,first.id).map(row=>row.id),[cut.id]);
  assert.deepEqual(book.takes(p,next.id).map(row=>row.id),[replacement.id]);
  const revoked=book.decide(p,choose(next.id,next.accepted.id,'withdraw'));
  assert.equal(lab.open(p,replacement.id).status,'source-changed');
  book.decide(p,choose(next.id,revoked.lastDecision));
  assert.equal(lab.open(p,replacement.id).status,'source-changed');
  assert.equal(lab.save(p,rebase).status,'source-changed');
});

const sketch={
  title:'Level 17',actor:'Iona',want:'Find the vanished caretaker before midnight.',
  opening:'The lift stops inside a blank wall.',clue:'A brass arrow lights up twice.',
  line:'There was no seventeenth floor yesterday.',
  left:'Ring the bell',leftReply:'All the lifts answer in unison.',leftLater:'At dawn he comes down the stairs.',
  right:'Climb through the hatch',rightReply:'A small hand reaches down.',rightLater:'In the morning the building has one floor less.',
  film:'right'
};
async function serverFor(t){
  const ctx=setup(t),key=uuid(),server=createStudioServer({store:ctx.studio,accessKey:key,runner:{}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{const stopped=once(server,'close');server.close();server.closeAllConnections();await stopped});
  const origin='http://127.0.0.1:'+server.address().port,base='/studio/projects/'+ctx.p;
  let cookie='';
  const send=(path,fields,auth=true,from=origin)=>fetch(origin+path,{headers:{cookie:auth?cookie:'',Origin:from},redirect:'manual',
    ...(fields!==undefined?{method:'POST',body:new URLSearchParams(fields)}:{})});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {...ctx,send,key,origin,base,home:base+'/manuscript'};
}
const newBook='/studio/projects/new/manuscript';
test('a first chapter creates one private project atomically and keeps the writing away from listings, briefs and approvals',async t=>{
  const {studio,send,book}=await serverFor(t);
  const size=()=>studio.studioOverview().projects.rows.length;
  const before=size(),fields={id:uuid(),work:'After the Last Stop',title:'Secret floor',body:'Keep me private.\r\n\r\n'+passage};
  assert.equal((await send(newBook,undefined,false)).status,303);
  assert.equal((await send(newBook,fields,false)).status,401);
  assert.equal((await send(newBook,fields,true,'https://another.example')).status,403);
  assert.equal((await send(newBook+'/new')).status,404);
  assert.match(await (await send('/studio')).text(),/Start a book/);
  const start=await send(newBook);
  assert.equal(start.status,200);
  assert.match(await start.text(),/name="work"/);
  assert.equal(size(),before);
  for(const change of [{work:' '},{work:'One\nTwo'},{work:'A'.repeat(121)},{id:'bad'},{title:''},
    {body:'\u0000'}, {body:' '},{body:'a'.repeat(60001)},{approve:'yes'},{parent:''},{file:'draft'}]){
    assert.equal((await send(newBook,{...fields,...change})).status,400);
    assert.equal(size(),before);
  }
  const result=await send(newBook,fields);
  assert.equal(result.status,303);
  const location=result.headers.get('location'),p=location.split('/')[3],base='/studio/projects/'+p;
  assert.equal(location,base+'/manuscript/'+fields.id);
  const first=book.open(p,fields.id);
  assert.equal(first.body,fields.body.replaceAll('\r\n','\n'));
  assert.equal(first.accepted,null);
  assert.equal(first.lastDecision,null);
  assert.equal(first.version,1);
  assert.ok(!studio.studioIdea(p));
  assert.equal(studio.project(p).title,fields.work);
  assert.doesNotMatch(JSON.stringify(studio.project(p)),/Secret floor|Keep me private/);
  const home=await (await send('/studio')).text();
  assert.match(home,/After the Last Stop/);
  assert.ok(home.includes(base+'/manuscript'));
  assert.doesNotMatch(home,/Secret floor|Keep me private|arrow blinks/);
  const filter=()=>studio.studioOverview({format:'manuscript'}).projects.rows.map(row=>row.id);
  assert.deepEqual(filter(),[p]);
  const film=studio.studioOverview({format:'film'}).projects.rows[0].id;
  book.save(film,draft());
  assert.deepEqual(new Set(filter()),new Set([p,film]));
  const results=await (await send('/studio?format=manuscript')).text();
  assert.match(results,/Has manuscript/);
  assert.match(results,/Manuscript · Private/);
  assert.doesNotMatch(results,/Secret floor|Keep me private|arrow blinks/);
  assert.doesNotMatch(await (await send('/')).text(),/After the Last Stop|Secret floor|Keep me private/);
  const v2=book.save(p,draft(first.id));
  assert.equal((await send(newBook,fields)).headers.get('location'),location);
  for(const change of [{work:'Elsewhere'},{title:'Changed'},{body:'Different'},{id:v2.id}]){
    assert.equal((await send(newBook,{...fields,...change})).status,409);
  }
  assert.equal(book.list(p).length,1);
  assert.equal(book.list(p)[0].id,v2.id);
  assert.equal(size(),before+1);
});

test('a book-first pitch opens one private discussion in this project without sending, approving or quoting a chapter',async t=>{
  const {studio,send,book,q}=await serverFor(t);
  const fields={id:uuid(),work:'The third chime',title:'An unlisted chapter',body:'Private draft. '+passage};
  const chapter=(await send(newBook,fields)).headers.get('location');
  const p=chapter.split('/')[3],root='/studio/projects/'+p,path=chapter+'/pitch';
  const project=studio.project(p),count=studio.projects().length;
  const input={requestId:uuid(),formats:'all',brief:'A watchmaker buys one more hour.\r\nEach chime costs a memory.'};
  const room=root+'/idea';
  assert.equal((await send(path,undefined,false)).status,303);
  assert.equal((await send(path,input,false)).status,401);
  assert.equal((await send(path,input,true,'https://another.example')).status,403);
  assert.equal((await send(path+'?copy=chapter')).status,400);
  assert.equal((await send(path.replace(p,q),input)).status,404);
  assert.equal((await send(path.replace(fields.id,uuid()))).status,404);
  assert.match(await (await send(chapter)).text(),/Plan with the team/);
  const form=await (await send(path)).text();
  assert.match(form,/data-book-pitch/);
  assert.doesNotMatch(form,/unlisted chapter|Private draft|arrow blinks/);
  for(const change of [{formats:'constructor'},{formats:''},{brief:' '},{brief:'a'.repeat(1551)},
    {requestId:'bad'},{work:fields.work},{body:fields.body},{approval:'yes'},{brief:'touch\u0001line'}])
    assert.equal((await send(path,{...input,...change})).status,400);
  assert.equal(studio.studioIdea(p),undefined);
  const post=async data=>await send(path,data);
  const res=await post(input);
  assert.equal(res.status,303);
  assert.equal(res.headers.get('location'),room);
  const idea=studio.studioIdea(p);
  assert.equal(idea.body,'A book, a film and a game.\n\nA watchmaker buys one more hour.\nEach chime costs a memory.');
  assert.equal(idea.direction,null);
  assert.equal(idea.intro_mission,null);
  assert.deepEqual(studio.production.start(p).outputs.map(row=>row.kind),['book','film','game']);
  const html=await (await send(room)).text();
  assert.match(html,/Start with one scene/);
  assert.match(html,/Each chime costs a memory/);
  assert.doesNotMatch(html,/unlisted chapter|Private draft|arrow blinks/);
  assert.match(await (await send(chapter)).text(),/Open team discussion/);
  assert.equal((await send(path)).headers.get('location'),room);
  assert.equal((await post(input)).headers.get('location'),room);
  assert.equal((await post({...input,formats:'film'})).status,409);
  assert.equal((await post({...input,requestId:uuid()})).status,409);
  const elsewhere=book.save(q,draft());
  const elsewherePath='/studio/projects/'+q+'/manuscript/'+elsewhere.id+'/pitch';
  assert.equal((await send(elsewherePath,input)).status,409);
  assert.equal(studio.studioIdea(q),undefined);
  assert.equal(studio.projects().length,count);
  assert.deepEqual(studio.project(p),project);
  assert.equal(studio.missions.list(p).length,0);
  assert.equal(studio.production.latest(p),null);
  assert.equal(book.open(p,fields.id).accepted,null);
  assert.equal(book.open(p,fields.id).body,fields.body);
  assert.equal(studio.catalog().length,0);
  assert.doesNotMatch(await (await send('/')).text(),/Each chime|arrow blinks|unlisted chapter/);
});

test('a pitch can start with just the writer’s words and leaves earlier plans and later chapters intact',async t=>{
  const {studio,send,book}=await serverFor(t);
  for(const [formats,opening] of [['book','A book.\n\n'],['game','A book and a game.\n\n'],['own','']]){
    const first={id:uuid(),work:'A blank page',title:'Chapter one',body:passage};
    const chapter=(await send(newBook,first)).headers.get('location');
    const p=chapter.split('/')[3],root='/studio/projects/'+p;
    const second=book.save(p,draft(first.id));
    studio.production.save(p,{id:uuid(),parent:null,vision:'My original plan.',outputs:[firstOutput('book')]});
    const saved=studio.production.latest(p);
    assert.match(await (await send(chapter+'/pitch')).text(),/saved plan stays in place/);
    const pitch={requestId:uuid(),formats,brief:'  A train makes one unexpected stop.  '};
    assert.equal((await send(chapter+'/pitch',pitch)).headers.get('location'),root+'/idea');
    assert.equal(studio.studioIdea(p).body,opening+pitch.brief.trim());
    assert.deepEqual(studio.production.latest(p),saved);
    assert.equal(book.open(p,first.id).latest,second.id);
    assert.equal(studio.missions.list(p).length,0);
  }
});

test('a phone can start with a chapter, pitch other formats and return to the same private words',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:45000},async t=>{
  const {studio,origin,key}=await serverFor(t);
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:780},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(8000);
  const el=s=>page.locator(s),link=name=>page.getByRole('link',{name,exact:true}),errors=[],requests=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('request',r=>{
    if(!r.url().startsWith(origin+'/'))errors.push('External request');
    if(r.method()==='POST')requests.push(r.postData());
  });
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key},maxRedirects:0});
  await page.goto(origin+newBook);
  await el('[name=work]').fill('The last winter');
  await el('[name=title]').fill('Private room');
  await el('textarea[name=body]').fill(passage);
  await el('[data-compose] button[type=submit]').tap();
  await link('Plan with the team').waitFor();
  const chapter=page.url(),root=chapter.split('/manuscript/')[0],p=root.split('/').at(-1);
  await link('Plan with the team').tap();
  const form=el('[data-book-pitch]');
  await form.waitFor();
  assert.equal(await form.locator('textarea').inputValue(),'');
  assert.equal(await form.locator('select').inputValue(),'all');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  const links=await page.locator('.site-header nav a').evaluateAll(rows=>rows.map(r=>r.getBoundingClientRect()));
  assert.equal(links.length,3);
  assert.ok(links.every(r=>r.top===links[0].top&&r.height>=44));
  const save=await form.locator('[type=submit]').boundingBox();
  assert.ok(save.y+save.height<=780);
  await form.locator('select').selectOption('film');
  await form.locator('textarea').fill('A gardener finds a footprint inside a locked greenhouse.');
  await form.locator('[type=submit]').tap();
  await page.waitForURL(root+'/idea');
  assert.equal(requests.length,2);
  assert.ok(!decodeURIComponent(requests.at(-1).replaceAll('+',' ')).includes(passage));
  assert.deepEqual(studio.production.start(p).outputs.map(row=>row.kind),['book','film']);
  await page.getByRole('button',{name:'Save shared plan'}).tap();
  await el('[data-start-together]').waitFor({state:'detached'});
  await link('Open manuscript').first().tap();
  await page.waitForURL(chapter);
  assert.equal(await el('[data-body]').inputValue(),passage);
  await link('Open team discussion').tap();
  await page.waitForURL(root+'/idea');
  assert.equal(studio.missions.list(p).length,0);
  assert.deepEqual(errors,[]);
});

test('the private desk adapts only the selected passage into an editable film and two playable outcomes',async t=>{
  const {p,q,lab,book,send,base,home}=await serverFor(t);
  const fields={...draft(),title:'A & B </textarea><script>0</script>',parent:''},url=home+'/'+fields.id;
  assert.equal((await send(home,undefined,false)).status,303);
  assert.equal((await send(home,fields,false)).status,401);
  assert.equal((await send(home,fields,true,'https://another.example')).status,403);
  assert.equal((await send(home,{...fields,approved:'yes'})).status,400);
  assert.equal((await send(home,fields)).headers.get('location'),url);
  assert.equal((await send(url.replace(p,q))).status,404);
  const own=await (await send(url)).text();
  assert.doesNotMatch(own,/<script>0|name="left"/);
  assert.match(own,/A &amp; B/);
  assert.equal((await send(url+'?text=oops')).status,400);
  const v1=book.open(p,fields.id),start=v1.body.lastIndexOf(passage),end=start+passage.length;
  const pin={decision:uuid(),start,end};
  const adapt={...sketch,id:uuid(),...pin};
  assert.equal((await send(url+'/adapt',adapt)).status,404);
  assert.equal((await send(url+'/decide',{id:pin.decision,prior:'',action:'approve'})).status,303);
  assert.equal((await send(url+'/adapt',{...adapt,prose:'Injected'})).status,400);
  assert.equal((await send(url+'/adapt',{...adapt,start:'1.5'})).status,400);
  assert.equal((await send(url+'/adapt',{...adapt,start:'1e1'})).status,400);
  assert.equal((await send(url+'/adapt',{...adapt,right:adapt.left})).status,400);
  assert.equal((await send(url+'/adapt',adapt)).headers.get('location'),base+'/story-lab/'+adapt.id);
  const take=lab.open(p,adapt.id);
  assert.equal(take.status,'draft');
  assert.equal(take.scene.prose,passage);
  assert.equal(take.scene.style,'cards');
  assert.equal(take.passage.start,start);
  assert.deepEqual(take.checks.blocks,[]);
  assert.deepEqual(take.checks.paths.map(x=>x.paid),[sketch.rightLater,sketch.leftLater,sketch.leftLater,sketch.rightLater,sketch.rightLater]);
  const film=filmPlan(take.scene);
  assert.equal(film.shots.at(-1).line,sketch.rightLater);
  assert.doesNotMatch(JSON.stringify(film),/arrow blinks|Private notes|vanished|bell|dawn/);
  assert.equal((await send(url+'/adapt',adapt)).status,303);
  assert.equal(lab.list(p).length,1);
  const newer=book.save(p,{...draft(v1.id),body:'The lift moves.'});
  const approved=book.decide(p,choose(newer.id,pin.decision));
  const bind={id:uuid(),parent:take.id,start:0,end:newer.body.length,decision:approved.accepted.id};
  assert.equal((await send(url+'/adapt',{...adapt,id:uuid()})).status,409);
  assert.equal((await send(url+'/relink',bind)).status,409);
  const fresh=home+'/'+newer.id;
  assert.equal((await send(fresh+'/relink',bind)).headers.get('location'),base+'/story-lab/'+bind.id);
  assert.equal(lab.open(p,bind.id).status,'draft');
  assert.equal(lab.open(p,bind.id).passage.text,newer.body);
  assert.equal(lab.open(p,take.id).passage.text,passage);
  assert.equal(book.open(p,v1.id).body,v1.body);
});

test('schema 158 upgrades without changing independent takes and a later reopen preserves the manuscript',t=>{
  const dir=mkdtempSync(join(tmpdir(),'gb-chapter-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  const file=join(dir,'studio.sqlite'),initial=openStudio(file);
  const p=initial.createProject(project);
  const take=initial.storyLab.save(p,{id:uuid(),parent:null,fact:null,scene:sceneExample});
  initial.close();
  const db=new DatabaseSync(file);
  try{
    db.exec('DROP TABLE beat_passage; DROP TABLE chapter_decision; DROP TABLE chapter_version; PRAGMA user_version=158;');
  }finally{db.close()}
  const next=openStudio(file);
  let saved;
  try{
    assert.deepEqual(next.storyLab.open(p,take.id),take);
    const chapter=next.manuscript.save(p,draft());
    saved=next.manuscript.decide(p,choose(chapter.id));
  }finally{next.close()}
  const reopened=openStudio(file);
  try{
    assert.deepEqual(reopened.storyLab.open(p,take.id),take);
    assert.deepEqual(reopened.manuscript.open(p,saved.id),saved);
  }finally{reopened.close()}
});

test('a reading preview and both formats use the same private selection without granting adaptation rights',async t=>{
  const {p,q,lab,book,send,home}=await serverFor(t),url=home+'/reading';
  assert.equal((await send(url,undefined,false)).status,303);
  assert.match(await (await send(url)).text(),/Write a chapter/);
  const a=book.save(p,draft()),b=book.save(p,{...draft(),title:'Hold back',body:'Unchosen'});
  const decided=book.decide(p,choose(b.id));
  const other=book.save(q,draft());
  const view=await (await send(url)).text();
  assert.match(view,/Reading copy/);
  assert.doesNotMatch(view,/Private notes|Unchosen/);
  const fields={title:'A > B',byline:'Author & Co',language:'en',selection:JSON.stringify([a.id])};
  const preview=url+'/preview';
  assert.equal((await send(preview)).status,405);
  assert.equal((await send(preview,fields,false)).status,401);
  assert.equal((await send(preview,fields,true,'https://another.example')).status,403);
  assert.equal((await send(preview+'?t='+a.id,fields)).status,400);
  assert.equal((await send(preview,{...fields,selection:JSON.stringify([other.id])})).status,404);
  assert.equal((await send(preview,{...fields,extra:'no'})).status,400);
  assert.equal((await send(preview,{...fields,byline:'a'.repeat(50000)})).status,413);
  const review=await send(preview,fields);
  assert.equal(review.status,200);
  assert.match(review.headers.get('cache-control'),/no-store/);
  const html=await review.text();
  assert.match(html,/Private notes/);
  assert.doesNotMatch(html,/Hold back|Unchosen/);
  const checked={...fields,review:html.match(/name="review" value="([0-9a-f]{64})"/u)[1]};
  assert.equal((await send(url+'/save',checked,false)).status,401);
  assert.equal((await send(url+'/save',checked,true,'https://another.example')).status,403);
  assert.equal((await send(url+'/save',{...checked,title:'Another name'})).status,409);
  assert.equal((await send(url+'/save',{...checked,selection:'["'+b.id+'"]'})).status,409);
  assert.equal((await send(url+'/save',checked)).status,303);
  const location=(await send(url+'/save',checked)).headers.get('location');
  assert.equal(book.editions.list(p).length,1);
  assert.equal((await send(location.replace(p,q))).status,404);
  assert.equal((await send(location+'&outline='+a.id)).status,400);
  assert.equal((await send(location+'&edition='+b.id)).status,400);
  assert.equal((await send(location+'&against='+b.id)).status,404);
  book.save(p,{...draft(a.id),title:'Newest',body:'Later changes'});
  const savedText=await (await send(location)).text();
  assert.match(savedText,/1 newer chapter draft/);
  assert.doesNotMatch(savedText,/Unchosen|Later changes/);
  for(const type of ['html','epub']){
    const path=url+'/'+type;
    assert.equal((await send(path)).status,405);
    assert.equal((await send(path,checked,false)).status,401);
    assert.equal((await send(path,checked,true,'https://another.example')).status,403);
    assert.equal((await send(path,fields)).status,400);
    assert.equal((await send(path,{...checked,byline:'Substitute'})).status,409);
    assert.equal((await send(path.replace(p,q),checked)).status,404);
    const response=await send(path,checked);
    assert.equal(response.status,200);
    assert.match(response.headers.get('cache-control'),/no-store/);
    assert.equal(response.headers.get('content-disposition'),'attachment; filename="reading-copy.'+type+'"');
    if(type==='html'){
      assert.match(response.headers.get('content-type'),/^text\/html/u);
      const out=await response.text();
      assert.match(out,/Private notes/);
      assert.doesNotMatch(out,/Hold back|Unchosen|Later changes/);
    }else{
      assert.equal(response.headers.get('content-type'),'application/epub+zip');
      assert.equal(Buffer.from(await response.arrayBuffer()).subarray(30,38).toString(),'mimetype');
    }
  }
  assert.equal(book.open(p,a.id).accepted,null);
  assert.deepEqual(book.open(p,b.id).accepted,decided.accepted);
  assert.deepEqual(lab.list(p),[]);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('draft comparisons preserve the precise pair, prior approval and a private choice across schema 232 and reopen',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'gb-draft-pair-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  const file=join(dir,'studio.sqlite'),initial=openStudio(file);
  let p,q,first,second,approval,other;
  try{
    p=initial.createProject(project);
    q=initial.createProject(project);
    first=initial.manuscript.save(p,draft());
    approval=initial.manuscript.decide(p,choose(first.id)).accepted;
    second=initial.manuscript.save(p,{...draft(first.id),body:'The lift stops.'});
    other=initial.manuscript.save(q,draft());
  }finally{initial.close();}
  const db=new DatabaseSync(file);
  try{db.exec('DROP TABLE chapter_comparison; PRAGMA user_version=232;');}finally{db.close();}
  const data={...draft(second.id),body:'The lift stops.\n\n'+passage,first:first.id,second:second.id,reason:'Private pace note.'};
  const store=openStudio(file),book=store.manuscript;
  try{
    assert.throws(()=>book.combine(p,{...data,second:other.id}),status(404));
    assert.throws(()=>book.combine(p,{...data,second:first.id}),status(400));
    assert.throws(()=>book.combine(p,{...data,reason:'a'.repeat(1201)}),status(400));
    assert.throws(()=>book.combine(p,{...data,id:second.id}),status(409));
    assert.throws(()=>book.combine(p,{...data,parent:first.id}),status(409));
    assert.equal(book.open(p,first.id).latest,second.id);
    const combined=book.combine(p,data);
    assert.deepEqual(book.combine(p,data),combined);
    assert.deepEqual(combined.accepted,approval);
    assert.throws(()=>book.combine(p,{...data,reason:'Different'}),status(409));
    const otherChapter=book.save(p,draft());
    assert.throws(()=>book.combine(p,{...data,id:uuid(),parent:otherChapter.id,second:otherChapter.id}),status(400));
    const separate=book.combine(p,{...data,id:uuid(),second:otherChapter.id,parent:null});
    assert.equal(separate.version,1);
    assert.equal(book.open(p,otherChapter.id).latest,otherChapter.id);
    assert.equal(book.comparison(q,combined.id),undefined);
  }finally{store.close();}
  const reopened=openStudio(file);
  try{
    const saved=reopened.manuscript,third=saved.open(p,data.id);
    assert.equal(saved.open(p,first.id).body,first.body);
    assert.equal(saved.open(p,second.id).body,second.body);
    assert.equal(third.body,data.body);
    assert.equal(third.version,3);
    assert.deepEqual(third.accepted,approval);
    assert.equal(saved.comparison(p,third.id).reason,data.reason);
    assert.equal(saved.comparison(p,third.id).second,second.id);
    assert.equal(JSON.stringify([third,saved.catalog(p),saved.list(p)]).includes(data.reason),false);
  }finally{reopened.close();}
});

test('draft comparisons keep ambiguous repeats together and find later differences in long texts',async()=>{
  const {differences}=await import('../src/manuscript/draft-differences.mjs');
  assert.deepEqual(differences('a\n\nb','a\n\nb'),[]);
  const rows=differences('A\nx\nx\nB\nend','A\nq\nx\nB\nnew');
  assert.deepEqual(rows.map(({a,b,fromA})=>[a,b,fromA]),[['x','q',2],['end','new',5]]);
  assert.deepEqual(differences('A\nA','A').map(x=>[x.linesA,x.linesB]),[[1,0]]);
  const many='x\n'.repeat(29990);
  assert.equal(differences(many+'✦',many+'—')[0].fromA,29991);
  assert.deepEqual(differences('A\nB','A\n\nB').map(x=>[x.linesA,x.linesB]),[[0,1]]);
});

test('a phone compares two of six alternatives and saves an edited third draft without approving it',
 {skip:!chrome,timeout:38000},async t=>{
  const {studio,p,q,book,home,send,origin,key}=await serverFor(t);
  assert.match(await (await send(home)).text(),/data-compose/);
  assert.match(await (await send(home+'/new')).text(),/data-compose/);
  const title='The last crossing';
  const a=book.save(p,{...draft(),title,body:'The ferry pulled away.\n\nI kept the second ticket.\n\nThe pier fell quiet.'});
  const approval=book.decide(p,choose(a.id)).accepted;
  const b=book.save(p,{...draft(a.id),title,body:'The ferry pulled away.\n\nShe waved from the far bank.\n\nThe pier fell quiet.'});
  const extras=Array.from({length:4},(_,i)=>book.save(p,{...draft(),title:'Alternate '+i,body:'Private unused alternative '+i}));
  const other=book.save(q,draft());
  const path=home+'/'+b.id+'/drafts';
  assert.equal((await send(path+'?with='+other.id)).status,404);
  assert.equal((await send(path+'?with='+a.id+'&with='+b.id)).status,400);
  const pair=await (await send(path)).text();
  assert.ok(!pair.includes('Private unused alternative'));
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  const failures=[],posts=[];
  page.on('pageerror',e=>failures.push(e.message));
  page.setDefaultTimeout(6000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key},maxRedirects:0});
  page.on('request',r=>{
    if(!r.url().startsWith(origin+'/'))failures.push('Unexpected request');
    if(r.method()!=='GET')posts.push(new URL(r.url()).pathname);
  });
  const at=q=>page.locator(q),tap=name=>page.getByRole('button',{name,exact:true}).tap();
  await page.goto(origin+home+'/'+b.id);
  await page.getByRole('link',{name:'Compare drafts'}).tap();
  await at('[data-draft-desk]').waitFor();
  assert.equal(await at('[name=with] option').count(),5);
  assert.equal(await at('[name=parent]').inputValue(),b.id);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await tap('Next change');
  assert.equal(await at('[data-source=A] textarea').inputValue(),'She waved from the far bank.');
  await tap('Add change A');
  await tap('Add change B');
  await tap('Undo addition');
  await tap('Both in full');
  await at('[data-source=B] textarea').evaluate(el=>{
    el.setSelectionRange(el.value.indexOf('I kept'),el.value.indexOf('ticket.')+7);
    el.dispatchEvent(new Event('select'));
  });
  await tap('Add selection B');
  const combined='She waved from the far bank.\n\nI kept the second ticket.';
  assert.equal(await at('[name=body]').inputValue(),combined);
  const revised=combined+' For tomorrow.';
  await at('[name=body]').fill(revised);
  assert.ok(await at('[data-revert]').isDisabled());
  await at('.md-note summary').tap();
  await at('[name=reason]').fill('Private note on the rhythm.');
  assert.deepEqual(posts,[]);
  await tap('Save private draft');
  await at('[data-body]').waitFor();
  const third=book.open(p,book.list(p)[0].id);
  assert.equal(third.version,3);
  assert.equal(third.body,revised);
  assert.deepEqual(third.accepted,approval);
  assert.deepEqual(posts,[path]);
  assert.equal(studio.missions.list(p,1).length,0);
  await at('.md-history summary').tap();
  assert.match(await at('.md-history').innerText(),/Private note on the rhythm/);
  await page.getByRole('link',{name:'Reopen this comparison'}).tap();
  assert.equal(await at('[data-source=A] textarea').inputValue(),b.body);
  assert.equal(await at('[data-source=B] textarea').inputValue(),a.body);
  await at('.md-choose summary').tap();
  await at('[name=with]').selectOption(extras[0].id);
  await tap('Open pair');
  await page.waitForURL('**/drafts?with='+extras[0].id);
  assert.equal(await at('[name=parent]').inputValue(),'');
  assert.equal(await at('[data-source=B] textarea').inputValue(),extras[0].body);
  assert.deepEqual(failures,[]);
});

test('a writer can begin from Studio, recover a failed save and find the private chapter again on a phone',
  {skip:!chrome,timeout:45000},async t=>{
  const {studio,book,origin,key}=await serverFor(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:675},isMobile:true,hasTouch:true});
  const at=s=>page.locator(s),write=text=>at('[name=body]').fill(text);
  const failures=[],posts=[];
  page.on('pageerror',e=>failures.push(e.message));
  page.setDefaultTimeout(6000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key},maxRedirects:0});
  page.on('request',r=>{
    if(!r.url().startsWith(origin+'/'))failures.push('Unexpected request');
    if(r.method()!=='GET')posts.push(new URL(r.url()).pathname);
  });
  await page.goto(origin+'/studio');
  await page.getByRole('link',{name:'Start a book',exact:true}).tap();
  await page.waitForURL(origin+newBook);
  await at('[name=work]').fill('Last Station');
  await at('[name=title]').fill('The platform');
  const prose='The conductor let me hold his ticket.\n\n'+passage;
  await write(prose);
  assert.deepEqual(posts,[]);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const save=at('[data-compose] [type=submit]');
  await page.route('**'+newBook,route=>route.fulfill({status:401,contentType:'application/json',body:'{}'}),{times:1});
  await save.tap();
  await page.getByText(/Sign in again in a new tab/).waitFor();
  assert.equal(await at('[name=body]').inputValue(),prose);
  await save.tap();
  await at('[data-body]').waitFor();
  const p=new URL(page.url()).pathname.split('/')[3];
  assert.equal(await at('[data-body]').inputValue(),prose);
  await at('[data-body]').evaluate(area=>area.setSelectionRange(0,'The conductor'.length));
  await at('.gb-coach').tap();
  assert.equal(await at('.gb-moment strong').textContent(),'Selection · 2 words');
  await at('.gb-moment button').tap();
  assert.doesNotMatch(await at('.gb-specialist textarea').inputValue(),/conductor|Last Station|platform|ticket/);
  await page.keyboard.press('Escape');
  assert.equal(await at('[data-body]').inputValue(),prose);
  assert.equal(studio.project(p).title,'Last Station');
  assert.equal(book.open(p,book.list(p)[0].id).accepted,null);
  await page.goto(origin+'/studio');
  await page.locator('a[href="/studio/projects/'+p+'/manuscript"]').tap();
  assert.equal(await at('[data-body]').inputValue(),prose);
  assert.deepEqual(posts,[newBook,newBook]);
  assert.deepEqual(failures,[]);
});

test('finishing a local read during a save cannot change the submitted words and unlocks after a failed save',
  {skip:!chrome,timeout:35000},async t=>{
  const {origin,key}=await serverFor(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage(),at=s=>page.locator(s);
  page.setDefaultTimeout(5000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key},maxRedirects:0});
  await page.addInitScript(()=>{
    const read=File.prototype.arrayBuffer;
    File.prototype.arrayBuffer=async function(){
      await new Promise(resolve=>{window.finishReading=resolve});
      return read.call(this);
    };
  });
  await page.goto(origin+newBook);
  await at('[name=work]').fill('Last Station');
  await at('[name=title]').fill('Next stop');
  await at('[name=body]').fill(passage);
  await at('[data-file-desk] summary').click();
  await at('[data-file]').setInputFiles({name:'draft.md',mimeType:'text/plain',buffer:Buffer.from('Another line.')});
  await page.waitForFunction(()=>!!window.finishReading);
  const saving=Promise.withResolvers(),reply=Promise.withResolvers();
  await page.route('**'+newBook,async route=>{
    saving.resolve(new URLSearchParams(route.request().postData()).get('body'));
    await reply.promise;
    await route.fulfill({status:409,contentType:'application/json',body:'{}'});
  },{times:1});
  const add=at('[data-file-add]');
  try{
    await at('[data-compose] [type=submit]').click();
    assert.equal(await saving.promise,passage);
    await page.evaluate(()=>window.finishReading());
    await add.waitFor();
    assert.ok(await add.isDisabled());
    await add.evaluate(button=>button.dispatchEvent(new MouseEvent('click')));
    assert.equal(await at('[name=body]').inputValue(),passage);
  }finally{reply.resolve()}
  await page.getByText(/Your entries are still here/).waitFor();
  await add.click();
  assert.equal(await at('[name=body]').inputValue(),passage+'\n\nAnother line.');
});

test('text file review stays in the browser and only the chosen words join the draft after an explicit addition',
  {skip:!chrome,timeout:50000},async t=>{
  const {book,studio,origin,key}=await serverFor(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:750}});
  const at=s=>page.locator(s),area=at('textarea[name=body]'),region=at('[data-file-desk]');
  const open=()=>region.locator('summary').click(),add=at('[data-file-add]'),undo=at('[data-file-undo]');
  const file=region.locator('input[type=file]'),source=at('[data-file-text]'),note=at('[data-file-status]');
  const pick=(content,name='author-private.md')=>file.setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from(content)});
  const failures=[],posts=[];
  page.on('pageerror',e=>failures.push(e.message));
  page.setDefaultTimeout(6000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key},maxRedirects:0});
  page.on('request',r=>{
    if(!r.url().startsWith(origin+'/'))failures.push(r.url());
    if(r.method()!=='GET')posts.push(new URLSearchParams(r.postData()));
  });
  await page.goto(origin+newBook);
  await at('[name=work]').fill('The Third Chime');
  await at('[name=title]').fill('Opening');
  await area.fill('My first sentence.');
  await open();
  for(const [data,name,message] of [
    ['Small','notes.exe',/\.txt/i],
    [Buffer.from([0xff,0x61]),'invalid.txt',/UTF-8/],
    ['NUL\0Byte','binary.md',/plain text/i],
    [' '.repeat(7),'empty.md',/empty/i],
    [Buffer.alloc(4*1024*1024+1,97),'huge.md',/4 MB/]
  ]){
    await pick(data,name);
    await note.filter({hasText:message}).waitFor();
    assert.ok(!await add.isVisible()||await add.isDisabled());
    assert.equal(await area.inputValue(),'My first sentence.');
  }
  const before='Never send this preface.\n'.repeat(3000);
  const selected='“もう一度,” she said. 🕰\n\n</textarea><script>throw Error()</script> [linked](https://outside.invalid/)';
  await pick('\uFEFF'+before+selected.replaceAll('\n','\r\n')+'\r\nPrivate afterword.\n');
  await note.filter({hasText:/shorter|select|choose part/i}).waitFor();
  assert.ok(await add.isDisabled());
  assert.ok((await source.inputValue()).startsWith(before));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await source.evaluate((area,[i,n])=>{area.focus();area.setSelectionRange(i,i+n)},[before.length,selected.length]);
  await add.click();
  const combined='My first sentence.\n\n'+selected;
  assert.equal(await area.inputValue(),combined);
  await source.evaluate(s=>s.dispatchEvent(new Event('selectionchange')));
  assert.match(await note.innerText(),/Added/);
  await undo.click();
  assert.equal(await area.inputValue(),'My first sentence.');
  await add.click();
  assert.equal(await area.inputValue(),combined);
  await area.fill(combined+'!');
  assert.ok(!await undo.isVisible());
  assert.deepEqual(posts,[]);
  await at('[data-compose] [type=submit]').click();
  await at('[data-body]').waitFor();
  assert.equal(posts.length,1);
  assert.deepEqual([...posts[0].keys()].sort(),['body','id','title','work']);
  assert.doesNotMatch(posts[0].toString(),/author-private|preface|afterword/);
  const p=new URL(page.url()).pathname.split('/')[3];
  const first=book.open(p,book.list(p)[0].id);
  assert.equal(first.body,combined+'!');
  assert.equal(first.accepted,null);
  assert.equal(studio.studioOverview().projects.rows.length,3);
  await page.getByRole('link',{name:'Revise chapter'}).click();
  await open();
  await pick('Final line.','plain.txt');
  await add.click();
  assert.equal(await area.inputValue(),combined+'!\n\nFinal line.');
  await pick('Bad\0','bad.md');
  await note.filter({hasText:/plain text/i}).waitFor();
  assert.ok(await undo.isVisible());
  await undo.click();
  assert.equal(await area.inputValue(),combined+'!');
  await pick('Final line.','plain.txt');
  await add.click();
  await at('[data-compose] [type=submit]').click();
  await at('[data-body]').waitFor();
  assert.equal(book.list(p)[0].version,2);
  assert.equal(book.open(p,first.id).body,combined+'!');
  assert.deepEqual(failures,[]);
});

test('a phone assembles specific drafts, checks them and reads the downloaded book with no server',{skip:!chrome},async t=>{
  const {key,origin,p,home,book}=await serverFor(t);
  const one=book.save(p,{...draft(),title:'Before the lift',body:'A lantern.\n\nBack at noon.\n\n'+
    'A morning ferry was waiting in the mist. The bell rang twice before she stepped aboard.\n\n'.repeat(30)+'Across.'});
  book.save(p,{...draft(one.id),title:'An unchosen revision',body:'Do not export this text'});
  const two=book.save(p,{...draft(),title:'The pier <script> & '+('雨'.repeat(67)),body:'What the girl saw.\n\n'+'In the distance.\n\n'.repeat(30)+'Fog.'});
  const three=book.save(p,{...draft(),title:'Dawn',body:'One gull.'});
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:320,height:810}});
  ui.setDefaultTimeout(8000);
  const errors=[],find=s=>ui.locator(s),click=name=>ui.getByRole('button',{name,exact:true}).click();
  const fits=async width=>{
    await ui.setViewportSize({width,height:812});
    assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  };
  ui.on('pageerror',err=>errors.push(err.message));
  ui.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('file:'))errors.push('Unexpected host')});
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await ui.goto(origin+home);
  await ui.getByRole('link',{name:'Reading copy'}).click();
  await fits(320);
  await click('Open Studio guide');
  assert.match(await find('dialog.gb-tutor').innerText(),/Choose your draft/);
  await ui.keyboard.press('Escape');
  assert.equal(await find('[data-book-form] [type=submit]').isEnabled(),false);
  await find('[name=title]').fill('Lift & sea <script>');
  await find('[name=byline]').fill('R. Martin');
  await find('[data-remaining] select').first().selectOption(one.id);
  await find('[data-add]').first().click();
  await click('Add all');
  await find('[data-down]').first().click();
  await find('[data-up]').last().click();
  await find('[data-included] [data-remove]').nth(1).click();
  const chosen=JSON.stringify([two.id,one.id]);
  assert.equal(await find('[name=selection]').inputValue(),chosen);
  assert.equal(await find('[data-remaining] select').inputValue(),three.id);
  for(const width of [320,375,800,910,1280])await fits(width);
  await fits(375);
  await click('Preview reading copy');
  await find('[data-preview-text] summary').first().click();
  assert.equal(await find('[data-preview-text] .ms-quote').first().innerText(),two.body);
  await click('Open Studio guide');
  assert.match(await find('dialog.gb-tutor').innerText(),/Read a chapter/);
  await ui.keyboard.press('Escape');
  await click('Change selection');
  assert.equal(await find('[name=selection]').inputValue(),chosen);
  assert.equal(await find('[name=byline]').inputValue(),'R. Martin');
  await click('Preview reading copy');
  await fits(320);
  await click('Save private edition');
  await find('.ms-edition').waitFor();
  const savedEdition=ui.url();
  assert.ok(savedEdition.includes('/reading?edition='));
  assert.match(await find('.ms-edition').innerText(),/1 newer chapter draft/);
  await click('Make another edition');
  assert.equal(await find('[name=selection]').inputValue(),chosen);
  await find('[data-included] [data-up]').last().click();
  await find('[data-included] select').first().selectOption({index:0});
  await find('[name=title]').fill('Later crossing');
  await click('Preview reading copy');
  await click('Save private edition');
  await click('Compare');
  const diff=find('[data-book-diff]');
  assert.match(await diff.innerText(),/2 changed or added/);
  await ui.getByRole('link',{name:'First change'}).click();
  assert.ok(ui.url().endsWith('#chapter-1'));
  await ui.getByRole('link',{name:'Next change'}).click();
  assert.ok(ui.url().endsWith('#chapter-2'));
  assert.match(await diff.innerText(),/details changed · title/);
  assert.match(await find('[data-preview-text] .ms-edition-actions').first().innerText(),/From chapter 2 · Retitled · v1 → v2/);
  for(const width of [320,375,800,1280])await fits(width);
  await ui.getByRole('link',{name:'See the other side'}).click();
  assert.match(await diff.innerText(),/Edition 1 compared with edition 2/);
  await ui.getByRole('link',{name:'Choose chapters'}).click();
  await find('.ms-editions select').selectOption({index:1});
  await click('Open edition');
  await ui.waitForURL(savedEdition);
  assert.match(await find('[data-preview-text]').innerText(),/Before the lift/);
  await fits(320);
  const tmp=mkdtempSync(join(tmpdir(),'gb-reader-'));
  t.after(()=>rmSync(tmp,{recursive:true,force:true}));
  for(const type of ['EPUB','HTML']){
    const saved=ui.waitForEvent('download');
    await click('Download '+type);
    const file=await saved;
    assert.equal(file.suggestedFilename(),'reading-copy.'+type.toLowerCase());
    await file.saveAs(join(tmp,file.suggestedFilename()));
  }
  const outside=[];
  ui.on('request',r=>{if(!r.url().startsWith('file:'))outside.push(r.url())});
  await ui.context().setOffline(true);
  await ui.goto(pathToFileURL(join(tmp,'reading-copy.html')).href);
  assert.equal(await ui.title(),'Lift & sea <script>');
  assert.equal(await find('script').count(),1);
  assert.equal(await find('article').count(),2);
  assert.equal(await find('article h2').first().innerText(),two.title);
  assert.doesNotMatch(await find('body').innerText(),/One gull|unchosen|Do not export/i);
  await find('#large').check();
  await find('#night').check();
  for(const width of [320,375,1280])await fits(width);
  await find('.begin').click();
  assert.ok(ui.url().endsWith('#ch1'));
  await ui.getByText('Next chapter',{exact:true}).click();
  assert.ok(ui.url().endsWith('#ch2'));
  await fits(375);
  const line=find('#ch2 .text p').nth(12);
  await line.evaluate(node=>node.scrollIntoView());
  const font=()=>line.evaluate(node=>parseFloat(getComputedStyle(node).fontSize));
  const size=await font();
  const toggle=await find('#large').boundingBox();
  const changeSize=()=>ui.mouse.click(toggle.x+5,toggle.y+5);
  await changeSize();
  assert.ok(await font()<size);
  const place=()=>line.evaluate(node=>node.getBoundingClientRect().top);
  assert.ok(Math.abs(await place()-72)<64,'Keep the visible line when shrinking the text');
  await changeSize();
  assert.ok(Math.abs(await place()-72)<64,'Keep the visible line when enlarging the text');
  await ui.getByText('Previous',{exact:true}).click();
  assert.ok(ui.url().endsWith('#ch1'));
  await ui.emulateMedia({media:'print'});
  assert.equal(await find('.tools').isVisible(),false);
  assert.deepEqual(errors,[]);
  assert.deepEqual(outside,[]);
});

test('a phone can write, choose a repeated passage, watch, play after Skip and move an edited scene to a new chapter version',{skip:!chrome},async t=>{
  const {key,home,origin,p,base,book,lab}=await serverFor(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812}});
  ui.setDefaultTimeout(12000);
  const errors=[],find=s=>ui.locator(s);
  ui.on('pageerror',err=>errors.push(err.message));
  ui.on('request',r=>{if(!r.url().startsWith(origin+'/'))errors.push('Unexpected host')});
  const fits=async()=>{
    assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  };
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await ui.goto(origin+base);
  await ui.getByText('All project tools',{exact:true}).click();
  await find('a[href="'+home+'"]').first().click();
  await find('[data-compose] input[name=title]').fill('A stop between floors');
  await find('[name=body]').fill('\n'+draft().body);
  await fits();
  await find('[data-compose] button[type=submit]').click();
  await find('.ms-decision button').waitFor();
  const original=book.open(p,book.list(p)[0].id);
  assert.equal(original.body[0],'\n');
  assert.equal(await find('[data-body]').inputValue(),original.body);
  await find('.ms-decision button').click();
  await find('[data-adapt] button[type=submit]:enabled').waitFor();
  await fits();
  await ui.getByRole('button',{name:'Open Studio guide'}).click();
  assert.match(await find('dialog.gb-tutor').innerText(),/Choose a passage/);
  await ui.keyboard.press('Escape');
  await find('[data-adapt] [data-next]').click();
  assert.equal(await find('[data-excerpt]').innerText(),passage);
  await find('[data-body]').selectText();
  await find('[data-body]').evaluate(el=>el.setSelectionRange(el.value.lastIndexOf('The arrow'),el.value.length));
  await ui.waitForFunction(()=>document.querySelector('[name=start]').value===String(document.querySelector('[data-body]').value.lastIndexOf('The arrow')));
  for(const [field,value] of Object.entries(sketch)){
    if(field==='film')await find('[name=film][value='+value+']').check();
    else await find('[data-adapt] [name='+field+']').fill(value);
  }
  await find('[name=right]').fill(sketch.left);
  await find('[data-adapt] button[type=submit]').click();
  await find('[data-adapt] [role=status]').filter({hasText:/distinct choices/}).waitFor();
  assert.equal(await find('[name=rightLater]').inputValue(),sketch.rightLater);
  await find('[name=right]').fill(sketch.right);
  await find('[data-adapt] button[type=submit]').click();
  await find('[data-passage]').waitFor();
  const originalURL=ui.url(),take=lab.open(p,lab.list(p)[0].id);
  assert.equal(take.passage.start,original.body.lastIndexOf(passage));
  await fits();
  await find('[data-begin=film]').click();
  for(let i=0;i<3;i++)await find('[data-next-beat]').click();
  assert.equal(await find('[data-line]').innerText(),sketch.rightLater);
  await find('[data-begin=play]').click();
  await find('[data-skip]').click();
  assert.equal(await find('[data-clue]').innerText(),sketch.clue);
  await find('[data-choice=left]').click();
  await find('[data-next-beat]').click();
  assert.equal(await find('[data-line]').innerText(),sketch.leftLater);
  await find('[data-passage] > a').first().click();
  await ui.getByRole('link',{name:'Revise chapter'}).click();
  await find('[name=body]').fill('A bell rings at the lost floor.');
  await find('[data-compose] button[type=submit]').click();
  await find('.ms-decision button').click();
  await find('[data-adapt]').waitFor();
  await ui.goto(originalURL);
  await find('[data-changed]').waitFor();
  assert.equal(await find('[data-edit]').count(),0);
  await ui.getByRole('link',{name:'Choose a new passage'}).click();
  await ui.setViewportSize({width:320,height:690});
  await fits();
  await find('[data-adapt] button[type=submit]').click();
  await find('[data-passage]').waitFor();
  const newTake=lab.open(p,lab.list(p)[0].id);
  assert.equal(newTake.version,2);
  assert.equal(newTake.passage.text,'A bell rings at the lost floor.');
  assert.equal(newTake.scene.prose,passage);
  assert.deepEqual(errors,[]);
});
