import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import {initial} from '../src/levels/track.mjs';
import {newClip} from '../src/cels/model.mjs';
import {defaultFigure} from '../src/figure/recipe.mjs';
import {coverage} from '../src/figure/stage.mjs';
import {firstShot} from '../src/figure/shot.mjs';
import { mkdtemp,realpath,rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { createReviewMedia } from '../src/review-media.mjs';
import { parseCaptions } from '../src/captions.mjs';
import { chromium } from 'playwright-core';
import { openStudio } from '../src/studio-store.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;

const sample=(title,media='game')=>({title,media,creator:'Hale',description:'Test the approach.'});
const revision={label:'Storm rehearsal',destination:'browser',notes:'Keep the light bright.'};
const task={agentId:'planner',action:'plan',specialist:'NPC Writer',instructions:'Only the private direction.'};
const brief={title:'First throw',goal:'Can I carry the lantern?'};
const open=(t,path=':memory:')=>{
  const studio=openStudio(path);
  t.after(()=>studio.close());
  return studio;
};
async function withClaim(t){
  const folder=await realpath(await mkdtemp(join(tmpdir(),'gb-room-')));
  const file=join(folder,'studio.sqlite');
  const studio=open(t,file);
  const project=studio.createProject(sample('The forecast'));
  const {missions}=studio;
  missions.saveScope(project,{workspace:folder,mode:'mission',agentIds:['planner'],actions:['plan']});
  const id=missions.create(project,brief);
  for(const specialist of ['NPC Writer','Creative Director'])missions.addTask(project,id,{...task,specialist});
  missions.authorize(project,id,'mission',missions.details(project,id).reviewKey);
  const at=Date.now();
  const claim=missions.claim(at);
  const db=new DatabaseSync(file,{readOnly:true});
  t.after(()=>db.close());
  t.after(()=>rm(folder,{recursive:true}));
  const record=()=>db.prepare('SELECT * FROM mission_run').all();
  return {studio,project,id,at,claim,record,folder};
}

test('project home returns to the right take, scene and draft without starting a mission',async t=>{
  const s=open(t),p=s.createProject(sample('North < Bay','film'));
  const q=s.createProject(sample('Another room'));
  const actor=s.actors.save(p,{id:randomUUID(),data:defaultFigure,design:null,previous:null,workflow:null});
  const level=data=>s.levels.save(p,{id:randomUUID(),previous:null,copied:null,workflow:null,data,sources:[]});
  const first=level(initial),second=level({...initial,route:'Islands'});
  const cel=s.cels.save(p,{id:randomUUID(),previous:null,workflow:null,clip:newClip()});
  const shot=randomUUID();
  s.actorShots.save(p,actor.id,{id:shot,shot:firstShot});
  const scene=s.filmStage.save(p,actor.id,{id:randomUUID(),partner:null,plan:coverage()});
  const m=s.missions.create(p,brief);
  s.missions.addTask(p,m,task);
  const activity=s.projectActivity(p);
  assert.equal(activity.tasks[0].status,'Draft');
  assert.equal(activity.tasks[0].mission,m);
  assert.deepEqual(activity.recent,s.floor().rooms[0].recent);
  assert.deepEqual(activity.recent.map(r=>r.path).sort(),[
    '/levels/'+second.id,'/actors/'+actor.id,'/cels/'+cel.id,
    '/actors/'+actor.id+'/stage/'+scene,'/actors/'+actor.id+'/film/'+shot
  ].sort());
  assert.equal(s.projectActivity(q).recent.length,0);
  assert.throws(()=>s.projectActivity(randomUUID()),{status:404});
  const {enter}=await serving(t,s);
  const get=await enter(),base='/studio/projects/'+p;
  const html=await (await get(base)).text();
  const home=html.split('id="canvas"')[0];
  assert.ok(home.includes('Mission dispatch held'));
  assert.ok(home.includes('North &lt; Bay'));
  assert.ok(home.includes('Resume work'));
  assert.ok(home.includes('/missions/'+m+'#task-'+activity.tasks[0].id));
  assert.equal(home.includes(first.id),false);
  assert.doesNotMatch(home,/Only the private direction|Another room/);
  for(const item of activity.recent){
    assert.ok(home.includes('href="'+base+item.path+'"'));
    const response=await get(base+item.path);
    assert.equal(response.status,200,item.label);
    await response.text();
  }
  assert.deepEqual(s.projectActivity(p),activity);
  const id=s.addRevision(p,{...revision,url:'https://example.org/build'});
  assert.ok((await (await get(base)).text()).includes('href="#revision-'+id+'">Review revision'));
});

test('recent writing, location and production versions reopen without copying their private titles to the floor',async t=>{
  const s=open(t),p=s.createProject(sample('North Bay','film'));
  const q=s.createProject(sample('Other project'));
  const title='Unsent title for the crew',uuid=randomUUID;
  const {firstOutput}=await import('../src/production/plan.mjs');
  const {landKind,originalLand}=await import('../src/landscape/plan.mjs');
  const {sources,loadScene}=await import('../src/scout/scene.mjs');
  const src=sources(s.library,p,'bell-hill'),data=await loadScene(src);
  const fields={id:uuid(),stamp:src.digest,key:src.key,latest:'',from:'',permissions:'',plan:JSON.stringify(data.scene.plan)};
  s.scouts.save(p,fields,data);
  const landscape=s.landscapes.save(p,{id:uuid(),previous:null,copied:null,workflow:null,title,
    sources:[],data:{kind:landKind,land:originalLand,surface:'autumn',frame:{clock:13,tilt:14,turn:-18,distance:225}}});
  const output={...firstOutput('mmo'),name:'Harbor',tool:'Unreal Engine',target:'Android',channel:'Steam'};
  const plan=s.production.save(p,{id:uuid(),parent:null,vision:title,outputs:[output]});
  const script=s.screenplays.save(p,{id:uuid(),parent:null,fork:false,title,
    scenes:[{key:uuid(),heading:'EXT. WHARF - DUSK',body:'The wind rises.',notes:title,source:null}]});
  const outline=uuid();
  s.manuscript.outlines.save(p,{id:outline,parent:null,fork:false,note:title,medium:'all',title,
    steps:[{key:uuid(),title:'Call',detail:'The door swings.',revision:null,needs:null},
           {key:uuid(),title:'Listen',detail:'Hold still.',revision:null,needs:null}]});
  const item=s.manuscript.continuity.save(p,{id:uuid(),parent:null,kind:'setup',name:title,medium:'all',
    guidance:'Tie the bell rope before night.',follows:null,note:title,anchor:null});
  const floor=s.floor(),active=s.projectActivity(p);
  assert.ok(!JSON.stringify(floor).includes(title));
  assert.deepEqual(active.recent,floor.rooms.find(room=>room.id===p).recent);
  assert.equal(s.projectActivity(q).recent.length,0);
  const paths=active.recent.map(r=>r.path);
  for(const path of ['/scout/'+fields.id,'/landscape/'+landscape.id,'/manuscript/screenplays?script='+script,
    '/manuscript/outlines?plan='+outline,'/manuscript/continuity?ref='+item+'#reference'])assert.ok(paths.includes(path),path);
  assert.ok(paths.some(x=>x.startsWith('/production/'+plan.id+'/')));
  const {enter}=await serving(t,s),get=await enter();
  for(const path of paths){
    const res=await get('/studio/projects/'+p+path);
    assert.equal(res.status,200,path);
    await res.text();
  }
});

test('project coaching resumes a private rehearsal and offers teaching or a department meeting',
  {skip:!chrome,timeout:30000},async t=>{
  const s=open(t),p=s.createProject(sample('Harbor lights','film'));
  const {firstPlay}=await import('../src/figure/inside-rules.mjs');
  const plan=coverage(true);
  const {take,id}=s.filmStage.firstScene(p,null,{id:randomUUID(),partner:'stand-in',plan});
  const {ui,go,errors,origin}=await browser(t,s),base='/studio/projects/'+p;
  const path=base+'/actors/'+take+'/stage/'+id+'/inside';
  const rehearsal=randomUUID(),note='Only I should see this line.';
  const settings={...firstPlay(plan),question:'',name:'Private rehearsal'};
  const saved=await ui.request.post(origin+path+'?rehearsal=save',{headers:{origin},
    form:{data:JSON.stringify({id:rehearsal,parent:null,note,settings,department:'meeting'})}});
  assert.equal(saved.status(),201);
  const before=s.projectActivity(p);
  assert.equal(before.recent[0].desk,'performance_rehearsal');
  assert.ok(!JSON.stringify(s.floor()).includes(note));
  await go(base);
  const panel=ui.locator('[data-pj-coach]');
  assert.equal(await ui.locator('.pj-action a.action').getAttribute('href'),path+'?rehearsal='+rehearsal);
  assert.match(await ui.locator('.pj-action>p').innerText(),/missing lines/);
  await panel.locator('summary').tap();
  for(const width of [320,360,768,1280,375]){
    await ui.setViewportSize({width,height:812});
    assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  const request='How might a character make a promise through a gesture?';
  await panel.locator('select').selectOption('@dialogue-specialist');
  await panel.locator('textarea').fill(request);
  for(const purpose of ['teach','work','heads']){
    const [next]=await Promise.all([ui.context().waitForEvent('page'),panel.locator('button[value='+purpose+']').tap()]);
    await next.waitForLoadState('domcontentloaded');
    assert.equal(next.url(),origin+base+'/workspace');
    assert.ok(!await next.evaluate(()=>window.opener));
    assert.ok(!(await next.content()).includes(note));
    if(purpose!=='heads'){
      assert.equal(await next.locator('[data-ws-solo]').getAttribute('data-ws-solo'),'dialogue-specialist');
      assert.equal(await next.locator('[data-ws-purpose]').inputValue(),purpose);
      assert.equal(await next.locator('#ws-brief').inputValue(),request);
    }else assert.ok((await next.content()).includes(request));
    await next.close();
  }
  assert.deepEqual(s.projectActivity(p),before);
  assert.deepEqual(errors,[]);
});

test('a held task needing a decision outranks a newer draft or revision',async t=>{
  const {studio,project,at,claim}=await withClaim(t);
  const {enter}=await serving(t,studio);
  const get=await enter();
  assert.ok(studio.missions.confirmSend(claim,at));
  assert.ok(studio.missions.record(claim,{state:'running',attentionCount:1,deliveryId:'private-key',nextAt:at+50},at+1));
  studio.addRevision(project,{...revision,url:'https://example.org/build'});
  studio.cels.save(project,{id:randomUUID(),previous:null,workflow:null,clip:newClip()});
  const page=await (await get('/studio/projects/'+project)).text();
  assert.ok(page.includes('Mission dispatch held'));
  assert.ok(page.includes('NPC Writer needs a check'));
  assert.ok(page.includes('Check task'));
  assert.ok(!page.includes('private-key'));
});

test('rooms have fixed numbers across new arrivals and levels, with a bounded projection',t=>{
  const studio=open(t);
  assert.deepEqual(studio.floor().rooms,[]);
  const ids=Array.from({length:13},(_,i)=>studio.createProject(sample('Project '+i)));
  const first=studio.floor(),second=studio.floor(2),third=studio.floor('3');
  assert.deepEqual(first.rooms.map(item=>item.id),ids.slice(0,6));
  assert.deepEqual(second.rooms.map(item=>item.number),[7,8,9,10,11,12]);
  assert.deepEqual(third.rooms.map(item=>item.id),ids.slice(12));
  assert.equal(third.count,13);
  assert.deepEqual(studio.floor(null,ids[12]),third);
  assert.throws(()=>studio.floor(null,randomUUID()),{status:404});
  studio.createProject(sample('Another'));
  assert.deepEqual(studio.floor().rooms,first.rooms);
  for(const level of [0,-1,1.2,'','+1','1e0',4,Number.MAX_SAFE_INTEGER]){
    assert.throws(()=>studio.floor(level),/floor/i);
  }
});

test('a room links to exact work, private previews and revisions without sending external destinations',t=>{
  const studio=open(t);
  const project=studio.createProject(sample('Homecoming','film'));
  const m=studio.missions.create(project,brief);
  studio.missions.addTask(project,m,task);
  assert.equal(studio.floor().rooms[0].tasks[0].status,'Draft');
  const a=studio.addRevision(project,revision,null,
    {type:'video/mp4',size:100,id:randomUUID(),sha256:'3'.repeat(64)},{test:true});
  const b=studio.addRevision(project,{...revision,label:'Offsite',url:'https://example.org/secret'});
  const room=studio.floor().rooms[0];
  assert.equal(room.revision.id,b);
  assert.equal(room.watch.id,a);
  assert.equal(room.play.id,a);
  assert.equal(room.tasks[0].role,'npc-writer');
  assert.equal(room.tasks[0].mission,m);
  assert.equal(room.tasks[0].id,studio.missions.details(project,m).tasks[0].id);
  assert.doesNotMatch(JSON.stringify(room),/secret|Only the private|3{64}|Keep the light/);
});

test('the floor reads real held, running, attention and paused work without taking the lease',async t=>{
  const {studio,project,id,at,record,claim,folder}=await withClaim(t);
  const saved=record();
  const state=()=>studio.floor().rooms[0];
  assert.equal(saved[0].lease_token.length>0,true);
  assert.equal(state().tasks[0].status,'Preparing');
  assert.deepEqual(record(),saved);
  assert.equal(studio.missions.confirmSend(claim,at),true);
  assert.ok(studio.missions.record(claim,{state:'running',attentionCount:1,deliveryId:'private-key',nextAt:at+50},at+1));
  const room=state();
  assert.equal(room.tasks[0].status,'Request open');
  assert.equal(room.tasks[0].id,claim.id);
  assert.equal(room.tasks[0].attention,true);
  assert.equal(room.tasks[1].status,'Waiting');
  assert.equal(JSON.stringify(room).includes(folder),false);
  assert.doesNotMatch(JSON.stringify(room),/private-key|lease_token|next_at|agent_id/);
  const send=studio.missions.claim(at+55);
  studio.missions.record(send,{state:'running',nextAt:at+60},at+55);
  assert.equal(state().tasks[0].status,'Running');
  studio.missions.setPaused(project,id,true);
  assert.equal(state().tasks[0].status,'Running');
  assert.equal(state().tasks[0].paused,true);
  assert.equal(state().tasks[1].status,'Paused');
  studio.missions.record(studio.missions.claim(at+61),{state:'completed',answer:'Secret answer',nextAt:at+62},at+61);
  assert.doesNotMatch(JSON.stringify(state()),/Secret answer/);
  assert.equal(state().tasks.some(item=>item.status==='Completed'),true);
});

async function serving(t,store,extra={}) {
  const accessKey=randomUUID();
  const host=createStudioServer({store,accessKey,runner:{},missionDispatch:false,...extra}).listen(0,'127.0.0.1');
  await once(host,'listening');
  const origin='http://127.0.0.1:'+host.address().port;
  t.after(async()=>{const end=once(host,'close');host.close();host.closeAllConnections();await end});
  async function enter(){
    const started=await fetch(origin+'/studio/sign-in',{method:'POST',body:new URLSearchParams({key:accessKey}),
      headers:{origin},redirect:'manual'});
    const cookie=started.headers.get('set-cookie').split(';')[0];
    return (path,method='GET')=>fetch(origin+path,{method,headers:{cookie,origin},redirect:'manual'});
  }
  return {origin,accessKey,enter};
}

test('only the signed-in owner can see rooms and changes, with no posting or active external content',async t=>{
  const studio=open(t);
  const {origin,enter}=await serving(t,studio);
  for(const path of ['/studio/floor','/studio/floor?check=1']){
    const response=await fetch(origin+path,{redirect:'manual'});
    assert.equal(response.status,303);
    assert.equal(response.headers.get('location'),'/studio/sign-in');
  }
  const get=await enter();
  assert.match(await(await get('/studio/floor')).text(),/Your first room/);
  const injection='<img src="https://example.org/secret" onerror=alert(1)>';
  const project=studio.exploreIdea({requestId:randomUUID(),brief:injection});
  const body=await get('/studio/floor');
  assert.equal(body.headers.get('cache-control'),'no-store');
  assert.match(body.headers.get('content-security-policy'),/media-src 'self'/);
  const markup=await body.text();
  assert.ok(!markup.includes(injection));
  assert.ok(markup.includes('&lt;img'));
  assert.ok(markup.includes('/studio/projects/'+project+'/idea'));
  assert.match(markup,/Mission dispatch is held/);
  const check='/studio/floor?check='+studio.floor().stamp;
  assert.deepEqual(await(await get(check)).json(),{changed:false});
  studio.createProject(sample('The wires'));
  assert.deepEqual(await(await get(check)).json(),{changed:true});
  assert.equal((await get('/studio/floor?room='+randomUUID())).status,404);
  assert.equal((await get('/studio/floor?level=0')).status,400);
  assert.equal((await get('/studio/floor','POST')).status,405);
});

async function browser(t,studio,extra={}) {
  const {origin,accessKey}=await serving(t,studio,extra);
  const b=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>b.close());
  const ui=await b.newPage({viewport:{width:375,height:812},hasTouch:true});
  ui.setDefaultTimeout(5000);
  const errors=[],requests=[];
  ui.on('pageerror',err=>errors.push(err.message));
  ui.on('request',r=>{
    if (!r.url().startsWith(origin+'/'))errors.push('unexpected network');
    requests.push({path:r.url().slice(origin.length),method:r.method()});
  });
  await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey},maxRedirects:0});
  const go=async path=>{
    const response=await ui.goto(origin+path);
    assert.equal(response.status(),200);
  };
  return {ui,origin,go,errors,requests};
}

test('on a phone, room selection, lighting, movement, checks and links preserve a real lease', {skip:!chrome},async t=>{
  const {studio,project,claim,record,id}=await withClaim(t);
  const lease=record();
  const long='Unbroken'.repeat(15);
  for(const title of ['Night flight','Eaves','Crown','Thirty two','Harbor',long])studio.createProject(sample(title,'film'));
  const {ui,origin,go,errors,requests}=await browser(t,studio);
  await ui.clock.install();
  await go('/studio');
  await ui.getByRole('link',{name:'Studio floor',exact:true}).click();
  const selected=ui.locator('.fl-room[aria-current]');
  const detail=ui.locator('.fl-info:visible');
  assert.equal(await selected.getAttribute('data-room'),project);
  const shortcut=ui.getByRole('link',{name:'Open NPC Writer task for The forecast'});
  assert.equal(await shortcut.getAttribute('href'),'/studio/projects/'+project+'/missions/'+id+'#task-'+claim.id);
  for(const width of [320,375,430,760,860,1280,375]){
    await ui.setViewportSize({width,height:812});
    assert.equal(await ui.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
  }
  await ui.locator('.fl-room').nth(2).tap();
  assert.match(await detail.locator('h2').innerText(),/Eaves/);
  const top=(await detail.boundingBox()).y;
  assert.ok(top<510,top);
  await ui.getByRole('link',{name:/Back to rooms/}).tap();
  await ui.locator('.fl-room').first().press('Enter');
  assert.equal(await ui.evaluate(()=>document.activeElement.dataset.detail),project);
  await detail.locator('.fl-arrange summary').click();
  await detail.getByRole('button',{name:'Plum'}).click();
  await detail.getByRole('button',{name:'Window'}).click();
  assert.equal(await selected.getAttribute('data-colour'),'plum');
  assert.equal(await selected.getAttribute('data-seat'),'0');
  assert.ok(await ui.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('gamebrain:room:'))
    .every(k=>localStorage.getItem(k)==='{"colour":"plum","place":"0"}')));
  await ui.reload();
  assert.equal(await selected.getAttribute('data-seat'),'0');
  assert.equal(await selected.getAttribute('data-colour'),'plum');
  assert.deepEqual(record(),lease);
  assert.equal(requests.some(r=>r.method!=='GET'||r.path.includes('check=')),false);
  await ui.getByRole('button',{name:'Watch for changes'}).click();
  studio.createProject(sample('New film','film'));
  const refresh=ui.waitForResponse(r=>r.url().includes('floor?level=1&check='));
  await ui.clock.fastForward(15050);
  assert.deepEqual(await(await refresh).json(),{changed:true});
  await ui.locator('a.fl-ready').waitFor();
  assert.match(await ui.locator('.fl-update').innerText(),/Work changed/);
  await ui.clock.fastForward(620000);
  assert.equal(requests.filter(r=>r.path.includes('check=')).length,1);
  assert.equal(await selected.getAttribute('data-room'),project);
  await detail.getByRole('link',{name:'Meet NPC Writer'}).click();
  await ui.waitForURL(origin+'/studio/projects/'+project+'/team/npc-writer');
  assert.match(await ui.locator('h1').textContent(),/NPC Writer/);
  await ui.goBack();
  await detail.locator('.fl-task').first().click();
  await ui.waitForURL(origin+'/studio/projects/'+project+'/missions/'+id+'#task-'+claim.id);
  await ui.locator('#task-'+claim.id).waitFor();
  assert.deepEqual(record(),lease);
  await ui.goBack();
  await ui.getByRole('link',{name:'Next floor'}).click();
  await ui.waitForURL(origin+'/studio/floor?level=2',{waitUntil:'load'});
  assert.equal(await selected.locator('.fl-name').textContent(),long);
  assert.equal(await ui.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
});

test('only a chosen preview streams the exact private movie and captions, leaving a room unloads both',
 {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1'},async t=>{
  const dir=await realpath(await mkdtemp(join(tmpdir(),'gb-floor-clip-')));
  let failed=true;
  try {
    const studio=open(t);
    const film=studio.createProject(sample('The promise','film'));
    studio.createProject(sample('Second room'));
    const reviewMedia=createReviewMedia({sourceDirectory:dir,storageDirectory:join(dir,'media')});
    const {go,ui,errors,requests,origin}=await browser(t,studio,{reviewMedia});
    t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
    failed=false;
    execFileSync('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','color=c=purple:s=320x180:r=12',
      '-c:v','libvpx-vp9','-t','3','-threads','1',join(dir,'clip.webm')],{timeout:15000,windowsHide:true});
    const captions=parseCaptions({label:'Dialogues',language:'en',cues:'00:00.010 --> 00:02.900\nThe lantern.'});
    const rid=await reviewMedia.attach('clip.webm',media=>studio.addRevision(film,{...revision,destination:'watch'},
      null,media,null,null,{captionTrack:captions}));
    const path='/studio/projects/'+film+'/revisions/'+rid+'/preview';
    assert.equal((await fetch(origin+path+'/media',{redirect:'manual'})).status,401);
    await go('/studio/floor');
    assert.equal(requests.some(r=>r.path.startsWith(path)),false);
    const video=ui.locator('.fl-screen video');
    const cue=ui.waitForResponse(r=>r.url()===origin+path+'/captions');
    await ui.getByRole('button',{name:'Watch here'}).tap();
    assert.match(await(await cue).text(),/The lantern/);
    await ui.waitForFunction(()=>document.querySelector('.fl-screen video')?.currentTime>0);
    assert.equal(await video.evaluate(v=>v.videoWidth),320);
    assert.equal(await video.evaluate(v=>v.currentSrc),origin+path+'/media');
    await ui.locator('.fl-room').nth(1).click();
    assert.deepEqual(await video.evaluate(v=>[v.paused,v.getAttribute('src'),v.querySelector('track').getAttribute('src')]),
      [true,null,null]);
    await ui.locator('.fl-room').first().click();
    await ui.locator('.fl-watch a').click();
    await ui.waitForURL(origin+path);
    assert.deepEqual(errors,[]);
  } finally {
    if(failed)await rm(dir,{recursive:true,force:true,maxRetries:3});
  }
});
