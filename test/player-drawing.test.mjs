import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {DatabaseSync} from 'node:sqlite';
import {playerHints} from '../src/levels/player-store.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import {startingStyle} from '../src/levels/player-roles.mjs';
import {drawPlayerActions,actionNames} from '../src/levels/player-actions.mjs';
import {newClip,freshPose} from '../src/cels/model.mjs';
import {rasterAction} from '../src/cels/game-raster.mjs';
import {initial} from '../src/levels/track.mjs';
import {gameArt} from '../src/levels/actor.mjs';
import {boardFiles} from '../src/levels/board-kit.mjs';
import {advanceAction,frameAt} from '../src/levels/player-drawing.mjs';
import {platformHTML} from '../src/levels/route.mjs';

const box=(color='#fa0166',xy=[4000,2000,6000,8000])=>({tool:'fillBox',xy,color,width:5});
const clip=()=>({...newClip(),name:'Private reference',fps:12,back:[box('#18acdc',[0,0,10000,10000])],
  poses:[{...freshPose(2,'A note behind the scenes'),paint:[box()]},{...freshPose(4),ink:[box('#00ff88',[4200,5000,5800,8000])]}]});
function create(t){
  const s=openStudio(':memory:');t.after(()=>s.close());
  const project=()=>s.createProject({title:'New player',creator:'Animation',description:'Private',media:'game'});
  const p=project(),q=project();
  const action=(c=clip(),previous=null)=>s.cels.save(p,{id:randomUUID(),workflow:null,previous,clip:c}).id;
  return {s,p,q,action};
}
test('rendered pixels respect holds, ink erasers, background privacy and a common action crop',()=>{
  const art=clip();
  art.poses[0].ink=[box('#984cb8'),{tool:'eraser',xy:[5000,5000],color:'#fefefe',width:80}];
  const {edge,rgba,holds}=rasterAction(art);
  const pixel=(x,y)=>[...rgba.subarray((y*edge+x)*4,(y*edge+x+1)*4)];
  assert.deepEqual(holds,[2,4]);
  assert.deepEqual(pixel(48,48),[250,1,102,255]);
  assert.deepEqual(pixel(48,26),[152,76,184,255]);
  assert.deepEqual(pixel(48,edge+26),[0,0,0,0]);
  assert.deepEqual(pixel(48,edge+67),[0,255,136,255]);
  assert.deepEqual(pixel(1,40),[0,0,0,0]);
  assert.throws(()=>rasterAction(newClip()),/Pose 1 is empty/u);
  assert.deepEqual([0,9,10,29,30].map(t=>frameAt({fps:12,holds},t,true)),[0,0,1,1,0]);
  assert.equal(frameAt({fps:12,holds},90,false),1);
  const run={tick:1,dx:-1,onFloor:true,retries:0},slots={idle:0,run:1,jump:2,fall:-1};
  const idle={...run,dx:0};
  advanceAction(idle,slots);assert.equal(idle.actionAt,0);
  advanceAction(run,slots);
  assert.equal(run.action,'run');
  Object.assign(run,{tick:6,vy:-1,onFloor:false});advanceAction(run,slots);
  assert.equal(run.action,'jump');
  run.tick=14;run.vy=2;advanceAction(run,slots);assert.equal(run.actionAt,6);
  advanceAction(run,{...slots,fall:0});assert.equal(run.action,'fall');assert.equal(run.actionAt,14);
});

test('a take pins the exact local actions, keeps credit boundaries and shares only pixels with both games',async t=>{
  const {s,p,q,action}=create(t);
  const id=action(),actor={idle:id,run:id,jump:null,fall:null};
  const body={id:randomUUID(),data:initial,workflow:null,copied:null,previous:null,sources:[],actor};
  const level=s.levels.save(p,body),a=await gameArt(s,p,level.actor);
  assert.equal(a.actions.length,1);
  assert.deepEqual(s.levels.save(p,body),level);
  assert.throws(()=>s.levels.save(q,{...body,id:randomUUID()}),{status:404});
  assert.throws(()=>s.levels.save(p,{...body,id:randomUUID(),actor:{...actor,sneak:id}}),{status:400});
  assert.throws(()=>s.levels.save(p,{...body,actor:null}),{status:409});
  const newer=action(clip(),id);
  assert.deepEqual(s.levels.open(p,level.id).actor,actor);
  const clone=s.levels.save(p,{...body,copied:level.id,id:randomUUID(),actor:{...actor,run:newer}});
  assert.equal(clone.actor.run,newer);
  const html=await platformHTML(level.data,a);
  const {profile,assets}=boardFiles({genre:'scroll',art:a},{map:[['.']],total:0,ferries:[]},{});
  assert.deepEqual(profile.actor.slots,{idle:0,run:0,jump:-1,fall:-1});
  assert.deepEqual(Object.keys(assets),['godot/player_1.png']);
  assert.equal(assets['godot/player_1.png'].readUInt32BE(16),192);
  for(const secret of [id,newer,p,level.id,clip().name,clip().poses[0].note,'#18acdc','#fa0166']){
    assert.equal((html+JSON.stringify(profile)).includes(secret),false,secret);
  }
  await assert.rejects(gameArt(s,p,{...actor,idle:action(newClip())}),/empty/u);
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a named character can start a draft without fixing an ambiguous or excluded choice',()=>{
  const plan=workflows.get('sprites');
  const match=(brief,locks)=>playerHints({...plan,brief,locks}).map(row=>[row.key,row.value,row.fixed]);
  assert.deepEqual(match('A cartoon kitten brings medicine home before the storm.'),[['character','Kitten',false]]);
  assert.deepEqual(match('A heron or a kitten'),[]);
  assert.deepEqual(match('Do not use a kitten.'),[]);
  assert.deepEqual(match('Make a heron, no kitten.'),[['character','Heron',false]]);
  assert.deepEqual(match('A heron.',[{role:'concept-artist',key:'character',value:'Courier'}]),[['character','Courier',true]]);
});

test('an upgrade keeps existing cels and a failed third drawing rolls the whole set back',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'gb-player-set-'));
  t.after(()=>rm(folder,{recursive:true,force:true,maxRetries:3}));
  const file=join(folder,'studio.sqlite');
  let s=openStudio(file);
  const p=s.createProject({title:'A first player',creator:'Artist',description:'Private',media:'game'});
  const q=s.createProject({title:'A second game',creator:'Artist',description:'Private',media:'game'});
  const earlier=s.cels.save(p,{id:randomUUID(),previous:null,workflow:null,clip:clip()});
  s.close();
  const prior=new DatabaseSync(file);
  prior.exec("DROP TABLE player_set; PRAGMA user_version=207; CREATE TRIGGER third BEFORE INSERT ON cel_version WHEN NEW.name LIKE '%Jumping' BEGIN SELECT RAISE(ABORT,'third drawing'); END;");
  prior.close();
  const request={id:randomUUID(),name:'Scout',parent:null,data:startingStyle,sources:[],workflow:null};
  s=openStudio(file);
  try{
    assert.throws(()=>s.players.save(p,request),/third drawing/);
    assert.equal(s.players.choices(p).rows.length,0);
    assert.deepEqual(s.cels.page(p).rows.map(row=>row.id),[earlier.id]);
  }finally{s.close();}
  const next=new DatabaseSync(file);
  next.exec('DROP TRIGGER third');next.close();
  s=openStudio(file);
  try{
    assert.throws(()=>s.players.save(p,{...request,data:{...startingStyle,character:'Unknown'}}),{status:400});
    const result=s.players.save(p,request);
    assert.deepEqual(s.players.save(p,request),result);
    assert.throws(()=>s.players.save(p,{...request,name:'Renamed'}),{status:409});
    assert.throws(()=>s.players.open(q,result.id),{status:404});
    assert.throws(()=>s.players.save(q,request),{status:409});
    assert.equal(s.cels.page(p).rows.length,5);
    assert.equal(s.cels.page(q).rows.length,0);
    for(const [slot,id] of Object.entries(result.actor)){
      assert.equal(s.cels.open(p,id).clip.name,'Scout · '+actionNames[slot]);
      assert.throws(()=>s.cels.open(q,id),{status:404});
    }
    for(const [i,character] of ['Courier','Kitten','Heron'].entries()){
      const data={...startingStyle,character,descent:['Balance','Brace','Glide'][i],takeoff:['Tuck','Spread','Reach'][i]};
      for(const c of Object.values(drawPlayerActions(data,'Player')))assert.ok(rasterAction(c).rgba.some(v=>v));
    }
  }finally{s.close();}
});

async function phone(t){
  const {s,p,q,action}=create(t),key=randomUUID(),tmp=await mkdtemp(join(tmpdir(),'gb-cel-level-'));
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false}).listen(0,'127.0.0.1');
  let app;
  t.after(async()=>{
    await app?.close();server.closeAllConnections();server.close();
    await rm(tmp,{recursive:true,force:true,maxRetries:3});
  });
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port,base=origin+'/studio/projects/'+p;
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  const {chromium}=await import('playwright-core');
  app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  const page=await app.newPage({acceptDownloads:true,hasTouch:true,viewport:{width:375,height:812}});
  page.setDefaultTimeout(9000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.context().addCookies([{name,value,url:origin}]);
  const at=k=>page.locator('[data-lv-'+k+']');
  return {s,p,q,action,base,page,at,errors,tmp};
}

test('a creator tries four drawings, opens a version for editing and brings the complete set into an existing platformer',
  {skip:!browser,timeout:40000},async t=>{
  const {s,p,q,base,page,at,errors}=await phone(t);
  const pd=k=>page.locator('[data-pd-'+k+']');
  const original=s.levels.save(p,{id:randomUUID(),previous:null,copied:null,workflow:null,data:initial,sources:[]});
  await page.goto(base+'/levels?designer=new');
  await pd('name').fill('Scout');
  await pd('choice="character"').selectOption('Kitten');
  await pd('choice="stride"').selectOption('Quick');
  await pd('choice="gesture"').selectOption('Cheer');
  await pd('shot="jump"').tap();
  await pd('frame').fill('3');
  assert.match(await pd('time').textContent(),/^3 \/ 9/u);
  assert.equal(await page.evaluate(()=>document.body.scrollWidth),375);
  const main=page.locator('[data-ac-canvas]'),thumb=pd('shot="run"').locator('canvas');
  assert.ok((await main.boundingBox()).y+(await main.boundingBox()).height<=(await thumb.boundingBox()).y);
  await pd('sequence').tap();
  const sent=[];
  await page.route('**/levels?designer=new',async route=>{
    sent.push(JSON.parse(new URLSearchParams(route.request().postData()).get('data')).id);
    if(sent.length===1)await route.fetch();
    if(sent.length<=2)await route.fulfill({status:200,json:sent.length===1?{}:{id:randomUUID()}});
    else await route.continue();
  });
  for(let i=0;i<2;i++){
    await pd('save').tap();await page.waitForFunction(()=>document.querySelector('[data-pd-error]')?.textContent.includes('receipt'));
    assert.ok(page.url().endsWith('?designer=new'));
    assert.equal(await pd('name').inputValue(),'Scout');
  }
  await pd('save').tap();await pd('level').waitFor();
  assert.equal(new Set(sent).size,1);
  assert.equal(s.players.choices(p).rows.length,1);
  const id=new URL(page.url()).searchParams.get('designer');
  const saved=s.players.open(p,id);
  assert.equal(saved.data.character,'Kitten');
  assert.equal(s.cels.open(p,saved.actor.run).frames,6);
  assert.equal((await page.request.get(base.replace(p,q)+'/levels?actions='+id)).status(),404);
  await pd('shot="fall"').tap();
  assert.ok((await pd('edit').getAttribute('href')).endsWith('/cels/'+saved.actor.fall));
  await pd('level').tap();await at('preview').waitFor();
  for(const [slot,key] of Object.entries(saved.actor))assert.equal(await at('move="'+slot+'"').inputValue(),key);
  await at('undo').tap();
  assert.equal(await at('move="idle"').inputValue(),'');
  await page.goto(base+'/levels/'+original.id);
  await at('tab="player"').tap();await at('set-choice').selectOption(id);
  await at('preview').waitFor();await at('save').tap();await at('html').waitFor();
  const changed=s.levels.open(p,page.url().split('/').at(-1));
  assert.deepEqual(changed.actor,saved.actor);
  assert.equal(changed.previous,original.id);
  assert.ok(!s.levels.open(p,original.id).actor);
  assert.deepEqual(errors,[]);
});

test('from the drawing desk to a mobile player, undo, exact save, offline jump and route replay',
  {skip:!browser,timeout:45000},async t=>{
  const {s,p,q,action,base,page,at,errors,tmp}=await phone(t),id=action(),jump=action({...clip(),name:'Jump'});
  await page.goto(base+'/cels/'+id);
  await page.locator('[data-cel="game"]').tap();
  await at('preview').waitFor();
  assert.equal(await at('move="idle"').inputValue(),id);
  assert.equal((await page.request.get(base.replace(p,q)+'/cels/'+id+'/sprite')).status(),404);
  await at('move="jump"').selectOption(jump);
  await at('undo').tap();
  assert.equal(await at('move="jump"').inputValue(),'');
  await at('redo').tap();
  await at('save').tap();
  await at('html').waitFor();
  assert.equal(await at('move="jump"').inputValue(),jump);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  const saved=s.levels.open(p,page.url().split('/').at(-1));
  assert.deepEqual(saved.actor,{idle:id,run:null,jump,fall:null});
  const local=join(tmp,'platform.html');
  const [download]=await Promise.all([page.waitForEvent('download'),at('html').click()]);
  await download.saveAs(local);
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(local).href);
  await at('pause').tap();
  await at('find').tap();
  await at('watch').tap();
  await at('seek').fill('6');
  assert.match(await at('tick').innerText(),/^Tick 6 /);
  await at('take').tap();
  await at('pad="jump"').tap();
  await at('pause').tap();
  assert.deepEqual(errors,[]);
});
