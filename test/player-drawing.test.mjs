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
test('from the drawing desk to a mobile player, undo, exact save, offline jump and route replay',
  {skip:!browser,timeout:45000},async t=>{
  const {s,p,q,action}=create(t),id=action(),jump=action({...clip(),name:'Jump'}),
    key=randomUUID(),tmp=await mkdtemp(join(tmpdir(),'gb-cel-level-'));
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
