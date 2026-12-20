import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {sceneExample,sceneFields,rubric,forecast,storyChecks,publicScene,storyShots} from '../src/story-lab/scene.mjs';
import {begin,tick,skip,choose,readScene,trace} from '../src/story-lab/rehearsal.mjs';

const status=code=>err=>err.status===code;
const scene=(patch={})=>({...sceneExample,...patch});
const payload=(patch={},parent=null,fact=null)=>({id:randomUUID(),parent,fact,scene:scene(patch)});
function approve(input={}){
  return {id:randomUUID(),decision:'approve',note:'I tested both routes.',
    answers:Object.fromEntries(Object.keys(rubric).map(id=>[id,'holds'])),...input};
}
function fixture(t){
  const store=openStudio(':memory:');
  const project=store.createProject({title:'Night passage',creator:'Studio',media:'film',description:'One beat.'});
  const other=store.createProject({title:'Space',creator:'Studio',media:'game',description:'Another beat.'});
  const decide=(p,more={})=>store.projectDecisions.record(p,{id:randomUUID(),title:'Signal code',outcome:'accepted',
    direction:'In this district light carries a warning.',rationale:'Private notes.',...more});
  function keep(p,more={}){
    const decision=decide(p),entry=randomUUID();
    store.storyBible.save(p,{version:String(store.storyBible.read(p).version),action:'keep',requestId:entry,entry:'',
      decision,topic:'world',medium:'both',where:'project',...more});
    const found=store.storyBible.read(p).facts.find(f=>f.id===entry);
    return {ref:{id:entry,version:found.version},decision};
  }
  t.after(()=>store.close());
  return {store,project,other,decide,keep,lab:store.storyLab};
}
test('a film chooses its own cut. Play and Skip give control before a decision, reveal the same clue and remember both consequences',()=>{
  const p=publicScene(scene({film:'right',secret:'secret signal',want:'private worry',prose:'private author text'}));
  assert.doesNotMatch(JSON.stringify(p),/secret signal|private worry|private author text/);
  const first=begin(p,'play');
  assert.equal(readScene(p,first).control,false);
  assert.throws(()=>choose(p,first,'right'));
  const watch=tick(p,first,p.handoff-1);
  assert.equal(readScene(p,watch).control,false);
  assert.equal(readScene(p,watch).clue,p.clue);
  const held=tick(p,watch,1000);
  assert.equal(held.frame,p.handoff);
  assert.equal(readScene(p,held).control,true);
  assert.equal(readScene(p,skip(p,first)).clue,p.clue);
  assert.equal(readScene(p,skip(p,first)).line,p.reminder);
  assert.equal(held.branch,null);
  assert.throws(()=>choose(p,held,'__proto__'));
  assert.throws(()=>skip(p,begin(p,'film')));
  const finish=trace(p,'film');
  assert.equal(finish.branch,'right');
  assert.equal(finish.observedControl,false);
  assert.equal(finish.paid,p.rightLater);
  for(const branch of ['left','right']){
    const through=trace(p,'play',branch),jump=trace(p,'skip',branch);
    assert.equal(through.observedControl,true);
    assert.equal(through.clue,p.clue);
    assert.equal(jump.clue,p.clue);
    assert.equal(through.paid,p[branch+'Later']);
    assert.equal(jump.paid,through.paid);
    assert.equal(jump.value,through.value);
    assert.notEqual(jump.value,trace(p,'play',branch==='left'?'right':'left').value);
    const chosen=choose(p,held,branch);
    assert.throws(()=>choose(p,chosen,branch));
    assert.equal(chosen.frame,p.handoff);
    assert.equal(readScene(p,chosen).control,false);
    assert.equal(readScene(p,tick(p,chosen,p.reaction)).line,p[branch+'Later']);
  }
  assert.equal(storyChecks(scene()).blocks.length,0);
  assert.equal(storyChecks(scene()).paths.length,5);
});

test('dependency review names the later writing to revisit. It never rewrites the author’s text or invents a semantic verdict',()=>{
  const a=scene(),b=scene({want:'Protect the signal at all costs.'});
  const {changed,revisit}=forecast(a,b);
  assert.deepEqual(changed,['want']);
  assert.ok(['line','leftReply','rightLater','leftLater'].every(key=>revisit.includes(key)));
  assert.equal(b.line,a.line);
  const {revisit:other}=forecast(a,scene({leftValue:'The keeper gets home'}));
  assert.ok(other.includes('leftLater'));
  assert.ok(!other.includes('rightLater'));
  assert.equal(Object.keys(rubric).length,7);
  assert.ok(storyChecks(scene({rightLater:' '+a.leftLater.toLowerCase()+' '})).blocks.length);
  assert.ok(storyChecks(scene({clue:''})).blocks.length);
  assert.ok(storyChecks(scene({reminder:''})).blocks.length);
  assert.ok(storyChecks(scene({forbidden:'door',line:'Open the door!'})).blocks.length);
  assert.ok(storyChecks(scene({reveal:a.handoff})).blocks.length);
  assert.ok(storyChecks(scene({rightValue:a.leftValue})).blocks.length);
  assert.ok(storyChecks(scene({right:a.left})).blocks.length);
  assert.ok(storyChecks(scene({handoff:36,reveal:32})).warnings.length);
  assert.deepEqual(Object.keys(sceneFields).sort(),Object.keys(a).sort());
});

test('a proposal can be tried privately. Only explicit review turns this exact version into a linked storyboard',t=>{
  const {store,lab,project,other,keep}=fixture(t);
  const {ref}=keep(project),fields=payload({secret:'Do not send me.',line:'We have ten breaths.'},null,ref);
  const a=lab.save(project,fields);
  assert.equal(a.status,'draft');
  assert.equal(a.source.direction,'In this district light carries a warning.');
  assert.deepEqual(lab.save(project,fields),a);
  assert.throws(()=>lab.open(other,a.id),status(404));
  assert.throws(()=>lab.save(project,{...fields,scene:scene()}),status(409));
  assert.throws(()=>lab.save(other,payload({},null,ref)),status(409));
  assert.throws(()=>lab.board(project,a.id),status(409));
  assert.throws(()=>lab.review(other,a.id,approve()),status(404));
  assert.throws(()=>lab.review(project,a.id,approve({answers:{}})),status(400));
  const hold=approve({decision:'revise',note:'Test the first line again.'});
  hold.answers.voice='question';
  lab.review(project,a.id,hold);
  assert.equal(lab.open(project,a.id).status,'revise');
  assert.throws(()=>lab.review(project,a.id,{...hold,decision:'approve'}),status(409));
  const check=approve();
  check.prior=hold.id;
  check.answers.theme='exception';
  assert.throws(()=>lab.review(project,a.id,{...check,note:''}),status(400));
  lab.review(project,a.id,check);
  lab.review(project,a.id,check);
  const after=lab.open(project,a.id);
  assert.equal(after.reviews.length,2);
  assert.equal(after.status,'approved');
  const board=lab.board(project,a.id);
  assert.deepEqual(lab.board(project,a.id),board);
  const saved=store.storyboards.get(project,board.id,1);
  assert.equal(saved.shots.length,4);
  assert.equal(new Set(saved.shots.map(s=>s.id)).size,4);
  assert.match(saved.shots[1].picture,/light|gold|sill/i);
  assert.ok(saved.shots.at(-1).picture.includes(sceneExample.leftLater));
  assert.doesNotMatch(JSON.stringify(saved),/Do not send|Private notes|In this district/);
  assert.equal(lab.origin(project,board.id).take,a.id);
  store.storyboards.update(project,board.id,'up',saved.shots[1].id,{expected:'1'});
  assert.equal(lab.board(project,a.id).version,1);
  assert.equal(store.storyboards.get(project,board.id).version,2);
  const v2=lab.save(project,payload({want:'Destroy the lens.'},a.id,ref));
  assert.equal(v2.status,'draft');
  assert.equal(v2.version,2);
  assert.ok(v2.impact.revisit.includes('leftLater'));
  assert.equal(lab.open(project,a.id).status,'approved');
  assert.throws(()=>lab.save(project,payload({},a.id)),status(409));
  assert.throws(()=>lab.review(project,a.id,approve()),status(409));
  assert.equal(store.missions.list(project,4).length,0);
  const review=studioWorkReview(store,project,'beat.'+a.id);
  assert.match(review.question,/Skip/);
  assert.doesNotMatch(review.question,/ten breaths|Do not send|district|Private notes/);
  assert.ok(review.direction.includes('ten breaths'));
  assert.doesNotMatch(review.direction,/Do not send|district|Private notes|night keeper|brother’s boat|under her breath/);
  assert.equal(storyShots(fields.scene).length,4);
});

test('a replaced or retired source holds production, while an unrelated fact leaves the take intact',t=>{
  const {lab,store,project,other,decide,keep}=fixture(t);
  const {ref,decision}=keep(project);
  const a=lab.save(project,payload({},null,ref));
  lab.review(project,a.id,approve());
  const sibling=keep(project);
  assert.equal(lab.open(project,a.id).status,'approved');
  decide(project,{supersedes:decision,direction:'The warning comes by radio instead.'});
  assert.equal(lab.open(project,a.id).status,'source-changed');
  assert.throws(()=>lab.board(project,a.id),status(409));
  assert.throws(()=>lab.review(project,a.id,approve()),status(409));
  assert.throws(()=>lab.save(project,payload({},a.id,ref)),status(409));
  const b=lab.save(project,payload({},a.id,sibling.ref));
  assert.ok(b.impact.changed.includes('fact'));
  store.storyBible.save(project,{version:'2',action:'retire',entry:sibling.ref.id,requestId:randomUUID()});
  assert.equal(lab.open(project,b.id).status,'source-changed');
  const film=keep(other,{medium:'film'});
  assert.throws(()=>lab.save(other,payload({},null,film.ref)),status(409));
  assert.equal(lab.open(project,b.id).source.direction,'In this district light carries a warning.');
});

test('multiple scenes, strict formats, distinct states and held proposals',t=>{
  const {lab,project,other,store}=fixture(t);
  const make=patch=>lab.save(project,payload(patch));
  for(const patch of [{title:' '},{film:'constructor'},{reveal:'44'},{handoff:Infinity},{reaction:0},{pov:'\0'},
    {reveal:6.2},{clue:'x'.repeat(550)},{__note:'extra'},{leftValue:[]}])assert.throws(()=>make(patch),status(400));
  const broken=make({rightLater:sceneExample.leftLater});
  assert.ok(broken.checks.blocks.length);
  assert.throws(()=>lab.review(project,broken.id,approve()),status(409));
  const different=make({title:'Two echoes'});
  assert.equal(different.version,1);
  assert.equal(lab.list(project).length,2);
  assert.equal(lab.list(other).length,0);
  const wrong=approve();
  wrong.answers.voice='question';
  assert.throws(()=>lab.review(project,different.id,wrong),status(400));
  const a=approve();
  lab.review(project,different.id,a);
  assert.throws(()=>lab.review(project,different.id,{...a,note:'different'}),status(409));
  assert.equal(store.storyBible.read(project).facts.length,0);
  assert.equal(store.projectDetails(project).revisions.length,0);
});

test('119 upgrade and cold reopen retain scene version, author decisions, placements and exact scope',t=>{
  const root=mkdtempSync(join(tmpdir(),'gb-story-lab-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const path=join(root,'studio.sqlite'),old=openStudio(path);
  const p=old.createProject({title:'Tower',creator:'Studio',media:'film',description:'Opening.'});
  old.close();
  const db=new DatabaseSync(path);
  db.exec('DROP TABLE beat_film; DROP TABLE beat_board; DROP TABLE beat_review; DROP TABLE beat_take; PRAGMA user_version=119;');
  db.close();
  const a=openStudio(path),take=a.storyLab.save(p,payload());
  a.storyLab.review(p,take.id,approve());
  const board=a.storyLab.board(p,take.id);
  a.close();
  const b=openStudio(path);
  try{
    assert.equal(b.storyLab.open(p,take.id).status,'approved');
    assert.deepEqual(b.storyLab.board(p,take.id),board);
    assert.equal(b.storyboards.get(p,board.id,1).shots.length,4);
  }finally{b.close()}
  const final=new DatabaseSync(path);
  try{assert.equal(final.prepare('PRAGMA user_version').get().user_version,studioSchemaVersion)}finally{final.close()}
});

import {once} from 'node:events';
import {createStudioServer} from '../src/studio-server.mjs';
import {chromium} from 'playwright-core';
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
async function serverFor(t){
  const ctx=fixture(t),{store,project,other}=ctx;
  const key=randomUUID(),server=createStudioServer({store,accessKey:key,runner:{}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{const exit=once(server,'close');server.close();server.closeAllConnections();await exit});
  const origin='http://127.0.0.1:'+server.address().port,base='/studio/projects/'+project;
  const home=base+'/story-lab',outside='/studio/projects/'+other+'/story-lab';
  let cookie='';
  function send(path,fields,auth=true,from=origin){
    return fetch(origin+path,{headers:{cookie:auth?cookie:'',Origin:from},redirect:'manual',
      ...(fields!==undefined?{method:'POST',body:new URLSearchParams(fields)}:{})});
  }
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {...ctx,send,origin,base,home,outside,key};
}
test('story lab is private across read, revision, review, staging and export. A request cannot send a private scene by itself',async t=>{
  const {home,outside,send,store,project,base,lab}=await serverFor(t);
  const form={id:randomUUID(),parent:'',fact:'',...scene({title:'Secret <script>alert(1)</script>'})};
  const url=home+'/'+form.id;
  assert.equal((await send(home,undefined,false)).status,303);
  assert.equal((await send(home,form,false)).status,401);
  assert.equal((await send(home,form,true,'https://wrong.invalid')).status,403);
  assert.equal((await send(home,{...form,reveal:'0x12'})).status,400);
  assert.equal((await send(home,{...form,approved:'yes'})).status,400);
  const saved=await send(home,form);
  assert.equal(saved.status,303);
  assert.equal(saved.headers.get('location'),url);
  assert.equal((await send(url.replace(home,outside))).status,404);
  assert.doesNotMatch(await (await send(url)).text(),/<script>alert/);
  assert.equal((await send(url+'/board',{review:randomUUID()})).status,409);
  assert.equal((await send(url+'/export',{review:randomUUID()})).status,409);
  const review=approve(),fields={...review.answers,id:review.id,prior:'',note:review.note,decision:review.decision};
  assert.equal((await send(url+'/review',fields)).status,303);
  assert.equal(lab.open(project,form.id).status,'approved');
  assert.equal((await send(url+'/board',{review:randomUUID()})).status,409);
  const board=await send(url+'/board',{review:review.id});
  assert.equal(board.status,303);
  const path=board.headers.get('location');
  assert.ok(path.startsWith(base+'/content/storyboards/'));
  assert.ok((await (await send(path)).text()).includes(url));
  assert.equal((await send(url+'/export')).status,405);
  assert.doesNotMatch(await (await send('/',undefined,false)).text(),/Secret/);
  assert.equal(store.missions.list(project,1).length,0);
});
test('private film and play rehearsal, author review, offline handoff, and stale-source recovery on mobile', {skip:!chrome},async t=>{
  const {base,home,project,origin,send,key,keep,decide,lab,store}=await serverFor(t);
  const {ref,decision}=keep(project);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812}});
  const el=s=>ui.locator(s);
  ui.setDefaultTimeout(9500);
  const errors=[];
  ui.on('pageerror',err=>errors.push(err.message));
  ui.on('request',r=>{if(!r.url().startsWith(origin+'/'))errors.push('Unexpected host')});
  const fits=()=>ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await ui.goto(origin+base+'/bible');
  await el('a[href="'+home+'"]').first().click();
  assert.ok(await fits());
  await el('[data-begin="play"]').click();
  await el('[data-skip]').click();
  await el('[data-choice="right"]').waitFor();
  assert.equal(await el('[data-clue]').innerText(),sceneExample.clue);
  await el('[data-choice="right"]').click();
  await el('[data-next-beat]').click();
  assert.equal(await el('[data-line]').innerText(),sceneExample.rightLater);
  await el('[data-begin="film"]').click();
  await el('[data-next-beat]').click();
  await el('[data-next-beat]').click();
  assert.equal(await el('[data-choice="right"]').isVisible(),false);
  assert.equal(await el('[data-line]').innerText(),sceneExample.leftReply);
  const originLink=home+'/new?fact='+ref.id+'.'+ref.version;
  await ui.goto(origin+base+'/bible');
  await el('a[href="'+originLink+'"]').click();
  assert.equal(await el('[name=fact]').inputValue(),ref.id+'.'+ref.version);
  assert.match(await el('[data-source-line]').innerText(),/district/);
  assert.equal(await el('[name=prose]').inputValue(),'');
  assert.equal(await el('[name=style]').inputValue(),'cards');
  await el('[data-preview]').click();
  assert.equal(await el('[data-actor]').evaluate(d=>d.open),true);
  assert.equal(lab.list(project).length,0);
  await ui.goto(origin+home);
  await el('[name=fact]').selectOption(ref.id+'.'+ref.version);
  await el('[name=prose]').fill('PRIVATE PROSE');
  await el('[data-save-take]').click();
  await el('[data-checks]').waitFor();
  const take=lab.list(project)[0];
  const url=home+'/'+take.id;
  assert.equal(ui.url(),origin+url);
  assert.equal(lab.open(project,take.id).source.id,ref.id);
  assert.equal(await el('[data-export]').count(),0);
  assert.equal(await el('[data-route-row]').count(),5);
  assert.ok(await fits());
  await el('[data-review] summary').click();
  for(const key of Object.keys(rubric))await el('[data-review] [name="'+key+'"]').selectOption('holds');
  await el('button[value=approve]').click();
  await el('[data-export]').waitFor();
  const approved=lab.open(project,take.id);
  const receipt=approved.reviews[0].id;
  const bible=await send(base+'/bible');
  assert.ok((await bible.text()).includes('href="'+url+'"'));
  const file=await send(url+'/export',{review:receipt});
  assert.equal(file.status,200);
  const dir=mkdtempSync(join(tmpdir(),'gb-story-exchange-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const path=join(dir,'scene.html'),html=await file.text();
  assert.doesNotMatch(html,/PRIVATE PROSE|In this district|Private notes|without telling her brother/);
  writeFileSync(path,html);
  const offline=await browser.newPage({offline:true,viewport:{width:320,height:760}});
  offline.setDefaultTimeout(8500);
  offline.on('pageerror',e=>errors.push(e.message));
  await offline.goto(pathToFileURL(path).href);
  await offline.locator('[data-begin="play"]').click();
  await offline.locator('[data-skip]').click();
  await offline.locator('[data-choice="left"]').click();
  await offline.locator('[data-next-beat]').click();
  assert.equal(await offline.locator('[data-line]').innerText(),sceneExample.leftLater);
  assert.equal(await offline.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
  await offline.close();
  await ui.setViewportSize({width:1440,height:900});
  await el('[data-board]').click();
  await el('a[href="'+url+'"]').first().click();
  await el('[data-edit]').click();
  await el('[data-actor] summary').click();
  await el('[name=want]').fill('Let the ship vanish.');
  await el('[data-save-take]').click();
  await el('[data-impact]').waitFor();
  assert.match(await el('[data-impact]').innerText(),/Later payoff/i);
  assert.equal(await el('[data-export]').count(),0);
  assert.equal(lab.list(project)[0].version,2);
  await el('[data-ask]').click();
  await el('[data-reference-crew]').click();
  assert.doesNotMatch(await el('#lc-text').inputValue(),/PRIVATE|vanish|old signal/);
  assert.equal(store.missions.list(project,4).length,0);
  decide(project,{supersedes:decision,direction:'A green flash now cancels the warning.'});
  await ui.goto(origin+url);
  await el('[data-changed]').waitFor();
  assert.equal((await send(originLink)).status,409);
  assert.equal(await el('[data-export]').count(),0);
  assert.equal((await send(url+'/export',{review:receipt})).status,409);
  assert.deepEqual(errors,[]);
});
