import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID as uuid} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {sceneExample,publicScene,rubric} from '../src/story-lab/scene.mjs';
import {filmPlan,filmStamp} from '../src/story-lab/film.mjs';
import {begin,choose,readScene,skip,tick} from '../src/story-lab/rehearsal.mjs';
import {observatory} from '../src/rooms/practice.mjs';
import {compile,walk} from '../src/rooms/navigation.mjs';
import {shotPaths,markAt,closestAction} from '../src/rooms/story-path.mjs';
import {borrowedHour} from '../src/story-lab/borrowed-hour.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';

const status=n=>error=>error.status===n;
const assignment=(source='tide',patch={})=>({source,control:'3',left:'4',right:'2',light:'sunset',...patch});
function fixture(t){
  const store=openStudio(':memory:');
  t.after(()=>store.close());
  const project=title=>store.createProject({media:'content',title,creator:'Studio',description:'Private.'});
  const p=project('The extra hour'),other=project('Another world'),lab=store.storyLab;
  const take=lab.save(p,{id:uuid(),parent:null,fact:null,scene:{...sceneExample,style:'cards',prose:'Unreleased author draft.'}});
  const direct=(selection={},parent=take.id,id=uuid())=>lab.direct(p,parent,{id,...assignment(),...selection});
  return {store,rooms:store.library.places.rooms,lab,p,other,take,direct};
}
function approve(lab,p,id){
  const review=uuid();
  lab.review(p,id,{id:review,prior:null,note:'Rehearsed both choices and the film.',
    answers:Object.fromEntries(Object.keys(rubric).map(key=>[key,'holds'])),decision:'approve'});
  return review;
}
const fields=({east,north,heading,pitch,height,fov})=>({east,north,heading,pitch,height,fov});

test('film, play and Skip share one interior handoff and leave by the chosen camera path',t=>{
  const {lab,p,take,direct}=fixture(t);
  const reviewed=approve(lab,p,take.id);
  const result=direct(),{scene,location}=result;
  assert.equal(result.status,'draft');
  assert.equal(result.version,2);
  assert.equal(lab.open(p,take.id).status,'approved');
  assert.throws(()=>lab.approved(p,result.id,reviewed),status(409));
  assert.deepEqual(scene,take.scene);
  const theater=publicScene(scene,location);
  const paths=shotPaths(theater.set);
  const sample=(frame,branch)=>fields(markAt(paths,scene,frame,branch));
  const place=observatory();
  assert.deepEqual(sample(0,null),fields(place.stops[0]));
  const start=sample(scene.handoff,null);
  assert.deepEqual(start,fields(place.stops[2]));
  assert.equal(closestAction(theater.set,start),null);
  assert.equal(closestAction(theater.set,place.stops[3]),'left');
  assert.equal(closestAction(theater.set,place.stops[1]),'right');
  const walked=walk(compile(theater.set.plan),{...start,heading:0},12,0);
  assert.ok(walked.north>start.north+1&&walked.north<8.8,'stop at the actual instrument');
  for(const [branch,stop] of [['left',3],['right',1]]){
    const end=sample(scene.handoff+scene.reaction,branch);
    assert.deepEqual(end,fields(place.stops[stop]));
    for(const entrance of [skip(theater,begin(theater,'play')),tick(theater,begin(theater,'play'),10000)]){
      assert.equal(readScene(theater,entrance).clue,scene.clue);
      const chosen=choose(theater,entrance,branch);
      assert.equal(readScene(theater,tick(theater,chosen,10000)).line,scene[branch+'Later']);
    }
  }
  const plan=filmPlan(scene,location);
  assert.deepEqual(plan.set,theater.set);
  assert.equal(plan.frames,scene.handoff+scene.reaction+scene.payoff);
  assert.notEqual(filmStamp(plan),filmStamp(filmPlan(scene)));
  assert.deepEqual(plan.shots,filmPlan(scene).shots);
  assert.equal(JSON.stringify(plan).includes('Unreleased author draft'),false);
  assert.equal(JSON.stringify(plan).includes(scene.rightLater),false);
});

test('camera edits pin the exact project layout, strip references and keep earlier choices recoverable',t=>{
  const {rooms,lab,p,other,take,direct}=fixture(t);
  const layout=observatory();
  layout.source='PRIVATE SURVEY LOG';
  layout.name='PRIVATE HOUSE';
  layout.walls[0].id='private-wall';
  const save=(project,parent='')=>rooms.save(project,'design',parent,JSON.stringify(layout));
  const foreign=save(other);
  assert.throws(()=>direct(assignment(foreign.id)),status(404));
  const a=save(p),input=assignment(a.id),id=uuid();
  assert.ok(lab.locations(p).some(row=>row.id===a.id&&row.marks===5));
  assert.ok(!lab.locations(p).some(row=>row.id===foreign.id));
  const first=direct(input,take.id,id);
  assert.deepEqual(direct(input,take.id,id),first);
  assert.equal(first.location.revision,1);
  assert.equal(first.location.source,a.id);
  const print=JSON.stringify(publicScene(first.scene,first.location));
  for(const value of ['PRIVATE','private-wall','Unreleased',a.id,p,'Tide Room'])assert.ok(!print.includes(value));
  layout.stops[2].east+=.15;
  const b=save(p,a.id);
  assert.deepEqual(lab.open(p,id).location,first.location);
  assert.throws(()=>direct(assignment(b.id),take.id,id),status(409));
  assert.throws(()=>direct(assignment(b.id)),status(409));
  const retake=lab.save(p,{id:uuid(),parent:id,fact:null,scene:{...first.scene,clue:'One more turn.'}});
  assert.deepEqual(retake.location,first.location);
  const second=direct(assignment(b.id,{light:'blue'}),retake.id);
  assert.equal(second.location.revision,2);
  assert.notEqual(filmStamp(filmPlan(second.scene,second.location)),filmStamp(filmPlan(first.scene,first.location)));
  const clear=lab.direct(p,second.id,{source:'none',id:uuid()});
  assert.equal(clear.location,null);
  assert.deepEqual(clear.scene,second.scene);
  assert.deepEqual(lab.open(p,second.id).location,second.location);
});

test('a retake can keep its own layout even after 100 more designs have been saved',t=>{
  const {rooms,lab,p,direct}=fixture(t);
  const plan=observatory();
  let latest=rooms.save(p,'design','',JSON.stringify(plan));
  const first=direct(assignment(latest.id));
  for(let i=0;i<100;i++)latest=rooms.save(p,'design',latest.id,JSON.stringify({...plan,name:'Design '+i}));
  const pinned=first.location.source;
  assert.ok(!lab.locations(p).some(row=>row.id===pinned));
  const rows=lab.locations(p,pinned);
  assert.equal(rows.length,103);
  assert.deepEqual(rows.slice(0,3).map(row=>row.id),['tide','schoolhouse','post-office']);
  assert.equal(rows[3].id,pinned);
});

test('the scene crew sees only timing and mark numbers by default, with the filmed marks on the private board',t=>{
  const {store,p,rooms,lab,direct}=fixture(t);
  const plan=observatory();
  plan.name='PRIVATE FRONT HALL';
  plan.source='SURVEY RECEIPT';
  const location=rooms.save(p,'design','',JSON.stringify(plan));
  const take=direct(assignment(location.id));
  const advice=studioWorkReview(store,p,'beat.'+take.id);
  assert.match(advice.question,/control at mark 3/i);
  assert.match(advice.question,/2/);
  assert.ok(advice.question.length<=600);
  assert.ok(advice.crew.includes('gameplay-designer')&&advice.crew.includes('film-director'));
  for(const text of [location.id,plan.name,plan.source,take.scene.prose,take.scene.secret,take.scene.rightLater,'east','walls'])
    assert.ok(!advice.question.includes(text));
  approve(lab,p,take.id);
  const board=lab.board(p,take.id);
  const {shots}=store.storyboards.get(p,board.id,1);
  assert.match(shots[0].notes,/mark 1/i);
  assert.match(shots[1].notes,/mark 3/i);
  assert.match(shots[2].notes,/mark 4/i);
  assert.ok(shots.every(s=>s.notes.length<=240&&!s.notes.includes(plan.name)));
});

test('unreachable routes, missing stops, ambiguous choices and injected set data never stage a take',t=>{
  const {rooms,lab,p,take,direct}=fixture(t);
  for(const change of [{source:'none'},{source:'overseas'},{plan:{}},{light:'nope'},{left:'0'},{control:'1'},
    {right:'4'},{right:'3'},{right:'02'},{left:'6'}]){
    assert.throws(()=>direct(change));
    assert.equal(lab.open(p,take.id).latest,take.id);
  }
  const plan=observatory();
  plan.walls[0].openings=plan.walls[0].openings.filter(o=>o.kind!=='door');
  const jammed=rooms.save(p,'design','',JSON.stringify(plan));
  assert.throws(()=>direct(assignment(jammed.id)),/camera|wall|door|route/i);
  const overlap=observatory();
  overlap.stops[3]={...overlap.stops[2],north:overlap.stops[2].north+.08};
  const near=rooms.save(p,'design',jammed.id,JSON.stringify(overlap));
  assert.throws(()=>direct(assignment(near.id)),/apart|separate/i);
  assert.equal(lab.open(p,take.id).latest,take.id);
});

test('a schema 160 chapter keeps its approved words on a staged take after a restart and holds production after withdrawal',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-on-set-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const file=join(dir,'studio.sqlite');
  const before=openStudio(file);
  const p=before.createProject({title:'Keeper',creator:'Studio',description:'First draft.',media:'content'});
  const book=before.manuscript,chapter=uuid(),approval=uuid(),take=uuid();
  const prose='A note for the author only. The boat turned around.';
  try{
    book.save(p,{id:chapter,parent:null,title:'One',body:prose});
    book.decide(p,{id:approval,revision:chapter,prior:null,action:'approve'});
    before.storyLab.save(p,{id:take,parent:null,fact:null,scene:{...sceneExample,prose:prose.slice(28)},
      passage:{decision:approval,start:28,end:prose.length}});
  }finally{before.close()}
  const old=new DatabaseSync(file);
  try{old.exec('DROP TABLE beat_location; PRAGMA user_version=160;')}finally{old.close()}
  const updated=openStudio(file);
  let staged,review;
  try{
    const lab=updated.storyLab;
    assert.equal(lab.open(p,take).location,null);
    staged=lab.direct(p,take,{id:uuid(),...assignment()});
    review=approve(lab,p,staged.id);
  }finally{updated.close()}
  const restored=openStudio(file);
  try{
    const lab=restored.storyLab;
    const result=lab.approved(p,staged.id,review);
    assert.deepEqual(result.location,staged.location);
    assert.equal(result.passage.text,prose.slice(28));
    restored.manuscript.decide(p,{id:uuid(),revision:chapter,prior:approval,action:'withdraw'});
    assert.equal(lab.open(p,staged.id).status,'source-changed');
    assert.throws(()=>lab.approved(p,staged.id,review),status(409));
    assert.throws(()=>lab.direct(p,staged.id,{id:uuid(),...assignment()}),status(409));
  }finally{restored.close()}
});

async function hosted(t){
  const context=fixture(t),{store,p}=context,key=uuid();
  const server=createStudioServer({store,accessKey:key,runner:{}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    const done=once(server,'close');
    server.close();server.closeAllConnections();
    await done;
  });
  const origin='http://127.0.0.1:'+server.address().port;
  const base='/studio/projects/'+p+'/story-lab';
  let cookie='';
  const send=(path,fields,auth=true,from=origin)=>fetch(origin+path,{redirect:'manual',method:fields?'POST':'GET',
    headers:{cookie:auth?cookie:'',Origin:from},body:fields&&new URLSearchParams(fields)});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {...context,key,base,origin,send};
}

test('the walkable example creates only a requested private copy and a staging form takes no raw plan',async t=>{
  const {p,other,store,lab,base,send}=await hosted(t);
  const path=base+'/tide',id=uuid();
  assert.notEqual((await send(path,undefined,false)).status,200);
  const page=await (await send(path)).text();
  assert.ok(page.includes(borrowedHour.title));
  assert.ok(!page.includes('Unreleased author draft.'));
  assert.equal(lab.list(p).length,1);
  assert.equal((await send(path,{id},false)).status,401);
  assert.equal((await send(path,{id},true,'https://example.invalid')).status,403);
  assert.equal((await send(path,{id,source:'secret'})).status,400);
  for(let i=0;i<2;i++)assert.equal((await send(path,{id})).headers.get('location'),base+'/'+id);
  assert.equal(lab.list(p).length,2);
  assert.equal(lab.open(p,id).status,'draft');
  const direct=base+'/'+id+'/location';
  assert.equal(lab.open(p,id).location.set.event,'ferries');
  const change={id:uuid(),...assignment('tide',{light:'blue'})};
  assert.equal((await send(direct,change,false)).status,401);
  assert.equal((await send(direct.replace(p,other),change)).status,404);
  assert.equal((await send(direct,{...change,plan:'custom'})).status,400);
  assert.equal((await send(direct,{...change,event:'custom'})).status,400);
  assert.equal((await send(direct,change)).status,303);
  assert.equal(lab.open(p,change.id).location.set.light,'blue');
  assert.equal(lab.open(p,change.id).location.set.event,undefined);
  assert.match(await (await send(base+'/'+change.id)).text(),/data-set-change[\s\S]*sunset[\s\S]*blue/u);
  const remove=base+'/'+change.id+'/location',cleared=uuid();
  assert.equal((await send(remove,{id:cleared,source:'tide'})).status,400);
  assert.equal((await send(remove,{id:cleared,source:'none',left:'1'})).status,400);
  assert.equal((await send(remove,{id:cleared,source:'none',event:'none'})).status,400);
  assert.equal((await send(remove,{id:cleared,source:'none'})).headers.get('location'),base+'/'+cleared);
  assert.equal(lab.open(p,cleared).location,null);
  assert.equal(lab.open(p,change.id).location.set.light,'blue');
  assert.equal(store.missions.list(p).length,0);
  assert.equal(store.latestRevision(p),undefined);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('walking stays under player control on phone and desktop, with an editable copy and the same two routes offline',
  {skip:!chrome,timeout:100000},async t=>{
  const {send,lab,p,base,origin,key,rooms}=await hosted(t);
  const custom=rooms.save(p,'design','',JSON.stringify(observatory()));
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const at=q=>page.locator(q);
  assert.equal((await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{Origin:origin},maxRedirects:0})).status(),303);
  await page.goto(origin+base+'/tide');
  const picture=at('[data-stage-picture]');
  await at('[data-stage-picture][data-view]').waitFor();
  assert.equal(await picture.getAttribute('data-view'),'world');
  assert.equal(lab.list(p).length,1);
  await at('[data-begin=film]').tap();
  for(let i=0;i<4;i++)await at('[data-next-beat]').tap();
  assert.equal(await at('[data-line]').textContent(),borrowedHour.rightLater);
  for(const width of [320,375,1280]){
    await page.setViewportSize({width,height:812});
    await at('[data-begin=play]').tap();
    await at('[data-skip]').tap();
    assert.equal(await at('[data-frame]').textContent(),'F228');
    assert.equal(await at('[data-line]').textContent(),borrowedHour.reminder);
    assert.equal(await at('[data-clue]').textContent(),borrowedHour.clue);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.equal(await at('[data-choice=right]').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight),true);
  }
  const left=at('[data-choice=left]'),initial=await left.getAttribute('data-bearing');
  const moved=()=>page.waitForFunction(before=>document.querySelector('[data-choice=left]').dataset.bearing!==before,initial);
  await picture.focus();
  await page.keyboard.down('w');
  await moved();
  await page.keyboard.up('w');
  await at('[data-return]').tap();
  assert.equal(await left.getAttribute('data-bearing'),initial);
  const pad=await at('[data-pad]').boundingBox();
  await page.mouse.move(pad.x+pad.width/2,pad.y+8);
  await page.mouse.down();
  await moved();
  await page.mouse.up();
  await left.tap();
  assert.equal(await at('[data-walk]').isVisible(),false);
  await at('[data-next-beat]').tap();
  assert.equal(await at('[data-line]').textContent(),borrowedHour.leftLater);
  await at('[data-keep-example]').tap();
  await at('[data-staging]').waitFor();
  const id=page.url().split('/').at(-1);
  assert.equal(lab.open(p,id).status,'draft');
  await at('[data-direct] summary').tap();
  const effect=at('[data-set-event] select');
  await at('[data-save-location]:enabled').waitFor();
  assert.equal(await effect.inputValue(),'ferries');
  const source=at('[data-stage-form] [name=source]');
  await source.selectOption(custom.id);
  assert.equal(await effect.isEnabled(),false);
  assert.equal(await effect.isVisible(),false);
  await source.selectOption('tide');
  assert.equal(await effect.inputValue(),'ferries');
  assert.equal(await effect.isEnabled(),true);
  await at('[data-stage-form] [name=control]').selectOption('4');
  await at('[data-save-location]').tap();
  await at('[data-stage-form] [role=status]').filter({hasText:'different marks'}).waitFor();
  await at('[data-stage-form] [name=control]').selectOption('3');
  await at('[data-stage-form] [name=light]').selectOption('blue');
  await at('[data-save-location]').tap();
  await page.waitForURL(u=>!u.pathname.endsWith(id));
  await at('[data-staging]').filter({hasText:'blue'}).waitFor();
  const next=page.url().split('/').at(-1);
  assert.equal(lab.open(p,next).parent,id);
  assert.equal(lab.open(p,next).location.set.event,'ferries');
  assert.equal(lab.open(p,id).location.set.light,'sunset');
  const review=approve(lab,p,next);
  const download=await send(base+'/'+next+'/export',{review});
  assert.equal(download.status,200);
  const html=await download.text();
  const payload=JSON.parse(Buffer.from(html.match(/id="file:scene.json">([a-zA-Z0-9+/=]+)/u)[1],'base64').toString());
  assert.deepEqual(payload,publicScene(borrowedHour,lab.open(p,next).location));
  for(const value of [borrowedHour.prose,borrowedHour.secret,p,next,key,'The Tide Room'])assert.ok(!JSON.stringify(payload).includes(value));
  await at('[data-direct] summary').tap();
  await page.getByRole('button',{name:'Make a take without the set'}).tap();
  await page.waitForURL(u=>!u.pathname.endsWith(next));
  assert.equal(await at('[data-staging]').count(),0);
  assert.equal(lab.open(p,page.url().split('/').at(-1)).location,null);
  await page.goto('about:blank');
  await page.context().setOffline(true);
  const attempts=[];
  page.on('request',r=>attempts.push(r.url().slice(0,100)));
  await page.setContent(html);
  await at('[data-stage-picture][data-view]').waitFor();
  assert.equal(await picture.getAttribute('data-view'),'world');
  for(const branch of ['left','right']){
    await at('[data-begin=play]').tap();
    if(branch==='left')await at('[data-skip]').tap();
    else for(let i=0;i<2;i++)await at('[data-next-beat]').tap();
    assert.equal(await at('[data-frame]').textContent(),'F228');
    await at('[data-choice='+branch+']').tap();
    await at('[data-next-beat]').tap();
    assert.equal(await at('[data-line]').textContent(),borrowedHour[branch+'Later']);
  }
  assert.deepEqual(attempts,[]);
  assert.deepEqual(errors,[]);
});

test('a measured room carries the same light from a shot to player control',t=>{
  const {rooms,lab,p,take,direct}=fixture(t);
  const daylight={sun:null,fill:[1,1,1],exposure:Math.PI,turn:0,stops:.5};
  const save=plan=>rooms.save(p,'design','',JSON.stringify(plan));
  assert.throws(()=>direct(assignment('tide',{light:'measured'})),status(400));
  const a=save({...observatory(),daylight});
  assert.ok(lab.locations(p).find(r=>r.id===a.id).measured);
  const first=direct(assignment(a.id,{light:'measured'}),take.id,uuid());
  assert.equal(first.location.set.light,'measured');
  assert.deepEqual(first.location.set.plan.daylight,daylight);
  assert.deepEqual(publicScene(first.scene,first.location).set.plan.daylight,daylight);
});
