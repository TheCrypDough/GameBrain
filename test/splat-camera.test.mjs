import test from 'node:test';
import assert from 'node:assert/strict';
import { spzFixture } from './fixtures/spz.mjs';
import { decodeSpz } from '../src/splats/spz.mjs';
import { decode,drawLimit } from '../src/splats/input.mjs';

function binary() {
  const b=Buffer.alloc(32);
  [1.5,-1.1,-4,.125,.06,.01].forEach((v,i)=>b.writeFloatLE(v,i*4));
  b.set([64,128,255,255,255,128,128,128],24);
  return b;
}
function ply() {
  const names='opacity x scale_2 y z nx rot_3 rot_1 rot_0 rot_2 f_dc_0 f_dc_2 f_dc_1 scale_0 scale_1 f_rest_0'.split(' ');
  const header=['ply','format binary_little_endian 1.0','comment Example','element vertex 1',
    ...names.map(k=>'property float '+k),'end_header',''].join('\r\n');
  const b=Buffer.alloc(names.length*4);
  [0,1.5,Math.log(.01),-1.1,-4,0,0,0,2,0,-.5,1.25,.3,Math.log(.125),Math.log(.06),.4].forEach((v,i)=>b.writeFloatLE(v,i*4));
  return Buffer.concat([Buffer.from(header),b]);
}
const close=(a,b,tol=1e-5)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);

test('two common Gaussian encodings preserve anisotropy, orientation, opacity and DC color',()=>{
  const file=decode(ply(),'capture.PLY'), compact=decode(binary(),'capture.splat');
  assert.equal(file.directional,true);
  assert.equal(compact.directional,false);
  const a=file.points,b=compact.points;
  assert.equal(a.length,14);
  for(let i=0;i<6;i++)close(a[i],b[i]);
  close(a[9],1);close(b[9],1,.001);
  close(a[10],.5-.5*.28209479);
  close(a[11],.5+.3*.28209479);
  close(a[12],.5+1.25*.28209479);
  close(a[13],.5);close(b[13],1);
  close(b[10],64/255);
});
test('a regular mesh, truncated record, bogus transform or missing channel cannot enter the camera room',()=>{
  for (const key of ['rot_3','scale_2','opacity','f_dc_2','format binary_little_endian','element vertex 1']){
    const b=ply();
    b[b.indexOf(key)]=88;
    assert.throws(()=>decode(b,'file.ply'));
  }
  for(const b of [Buffer.alloc(0),Buffer.alloc(31),Buffer.alloc(32),Buffer.alloc(33),binary().fill(0,12,16)])
    assert.throws(()=>decode(b,'file.splat'));
  const corrupted=binary();
  corrupted.writeFloatLE(NaN,0);
  assert.throws(()=>decode(corrupted,'file.splat'));
  assert.throws(()=>decode(ply().subarray(0,-1),'file.ply'));
  assert.throws(()=>decode(binary(),'scan.obj'));
});

test('larger captures have a repeatable sample and invalid points between samples stop import',()=>{
  const rows=drawLimit+1000;
  const b=Buffer.alloc(rows*32);
  for(let i=0;i<rows;i++){binary().copy(b,i*32);b.writeFloatLE(i*.1,i*32);}
  const a=decode(b,'one.splat');
  assert.equal(a.count,rows);
  assert.equal(a.points.length,drawLimit*14);
  assert.deepEqual(a.points,decode(b,'two.splat').points);
  assert.ok(a.points.at(-14)>rows*.099);
  b.writeFloatLE(Infinity,3200);
  assert.throws(()=>decode(b,'one.splat'));
});

import { aligned,alignment,defaults,extent } from '../src/splats/align.mjs';
test('an up-axis correction rotates the ellipsoid, preserves handedness and leaves the source alone',()=>{
  const points=decode(ply(),'tiny.ply').points;
  const data=new Float32Array([...points,...points]);
  data[14]+=2;data[15]+=4;data[16]+=1;
  const copy=data.slice();
  const model=aligned(data,{...defaults,axis:'z',unit:2,lift:.3});
  [4,2,8].forEach((n,i)=>close(model.size[i],n));
  close(model.data[0],-2);
  close(model.data[1],.3);
  close(model.data[2],4);
  close(model.data[4],.25);
  close(model.data[10],-.12);
  close(model.data[13],.02);
  assert.deepEqual(data,copy);
  const bigger=new Float32Array([...points,...points,...points]);
  for(const patch of [{axis:'toString'},{unit:0},{lift:Infinity},{alpha:-1}])
    assert.throws(()=>alignment({...defaults,...patch}));
  assert.throws(()=>aligned(bigger,{...defaults,alpha:80}),/cutoff/);
  assert.deepEqual(extent(data,'y').start,[points[0],points[1],points[2]]);
});

import { cameraBasis,sortFor,radiusLimit } from '../src/splats/renderer.mjs';
test('a few broad surfaces keep their support in a detailed capture without giving unbounded work to a dense pile',()=>{
  const pose=cameraBasis({east:0,north:0,up:0,pitch:0,heading:0});
  const count=36000,values=new Float32Array(count*16);
  for(let i=0;i<count;i++)values.set([0,0,-2,.93,.001,0,0,1,0,.001,0,1,0,0,.001,1],i*16);
  for(let i=0;i<100;i++){values[i*16+4]=.18;values[i*16+9]=.21;}
  const order=sortFor(values)(pose);
  const limit=()=>radiusLimit(values,order,pose,720,480,465);
  assert.ok(limit()>=146);
  for(let i=0;i<count;i++){values[i*16+4]=19;values[i*16+9]=19;}
  assert.ok(4*limit()**2*count<=720*480*230);
  for(let i=0;i<count;i++)values.set([0,0,-2,.9,707106.75,707106.75,0,1,-.0007071068,.0007071068,0,1,0,0,.001,1],i*16);
  assert.ok(4*limit()**2*count<=720*480*230,'a long diagonal cannot escape the cap by cancellation');
  for(let i=1;i<count;i++)values[i*16]=1200;
  assert.ok(limit()>=146);
  assert.ok(Number.isFinite(radiusLimit(values,new Uint32Array(),pose,720,480,465)));
});
test('the camera looks north, then east, sorting far to near with stable ties and no points behind',()=>{
  const data=new Float32Array(16*6);
  [[5,0,-6],[4,0,-9],[2,0,-6],[2,0,1],[5,0,0],[-2,0,-4]].forEach((p,i)=>data.set(p,16*i));
  const pose={east:0,north:0,up:0,pitch:0,heading:0};
  const sort=sortFor(data);
  assert.deepEqual([...sort(cameraBasis(pose))],[1,0,2,5]);
  const east=cameraBasis({...pose,heading:90});
  assert.deepEqual([...sort(east)],[0,4,1,2,3]);
  assert.deepEqual([...sort(cameraBasis({...pose,heading:90,east:4.1}))],[0,4]);
  const pitched=cameraBasis({...pose,pitch:30,up:5,north:-4});
  close(pitched.forward[1],.5);
  close(pitched.up[2],.5);
  close(pitched.eye[2],4);
});

import { preview,cameraPlan,firstWalk,surfaces } from '../src/splats/plan.mjs';
test('frame numbers, footsteps and the picture use one calibrated clock, even when the user changes surface',()=>{
  const plan=cameraPlan(firstWalk([14,7,14],true));
  plan.stops[0].surface='wood';plan.stops[1].surface='stone';
  const {images,contacts,stops,distance}=preview(plan);
  assert.equal(images.length,24*12);
  assert.equal(stops.length,4);
  assert.equal(stops[2],192);
  assert.equal(stops.at(-1),287);
  for(const [i,frame] of stops.entries()){
    const pos=images[frame],mark=plan.stops[i];
    for(const k of ['east','north','pitch','fov','heading'])close(pos[k],mark[k]);
    close(pos.up,mark.height);
  }
  assert.ok(distance>5);
  assert.ok(contacts.length>6);
  assert.ok(contacts.some(c=>c.surface==='wood'));
  assert.ok(contacts.some(c=>c.surface==='stone'));
  for(const c of contacts){
    assert.equal(plan.stops[images[c.frame].leg].surface,c.surface);
    assert.ok(surfaces[c.surface]);
  }
  assert.deepEqual(preview(plan).images,images);
  assert.notDeepEqual(preview({...plan,motion:0}).images,images);
  for(const mod of [{stride:0},{motion:150},{exposure:4},{stops:[plan.stops[0]]}])
    assert.throws(()=>cameraPlan({...plan,...mod}));
  assert.throws(()=>cameraPlan({...plan,stops:plan.stops.map(stop=>({...stop,surface:'toString'}))}));
  assert.throws(()=>cameraPlan({...plan,stops:plan.stops.map(stop=>({...stop,seconds:10}))}));
});

import { openStudio } from '../src/studio-store.mjs';
import { randomUUID } from 'node:crypto';
// Compare the rendered pixels without the browser's scaling, clock overlay
// or focus effects. A failed comparison reports only two short values.
const pictureHash=locator=>locator.evaluate(async canvas=>{
  // Offline take switches schedule a draw for the next paint.
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const gl=canvas.getContext('webgl2');
  const pixels=new Uint8Array(canvas.width*canvas.height*4);
  gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  const digest=await crypto.subtle.digest('SHA-256',pixels);
  return Array.from(new Uint8Array(digest)).join('.');
});
import { studioWorkReview } from '../src/creative-review.mjs';
import { orrery } from '../src/splats/example.mjs';
const project=(s,media)=>s.createProject({media,title:'Observatory',description:'The night shift',creator:'Studio'});
test('the camera review follows the exact frame, pass and pin. Revising gets a clean review',()=>{
  const store=openStudio(':memory:');
  try{
    const p=project(store,'game'),q=project(store,'film');
    const s=store.captures,src=s.source(p,'orrery');
    const data=decode(orrery(),'scene.splat');
    assert.ok(data.count>60000);
    const fields={id:randomUUID(),latest:'',from:'',key:src.key,stamp:src.stamp,
      plan:JSON.stringify({...firstWalk([14,7,14],true),name:'The secret clock'})};
    const saved=s.save(p,fields,data);
    assert.equal(saved.report.frames,288);
    assert.equal(s.save(p,fields,data).id,saved.id);
    assert.throws(()=>s.save(p,{...fields,id:randomUUID()},data),/changed/);
    assert.throws(()=>s.open(q,saved.id),/project/);
    const note={id:randomUUID(),previous:'',digest:saved.digest,frame:'127',note:'Check the hidden face',decision:'hold'};
    for(const changes of [{frame:'-1'},{frame:'288'},{decision:'approve'},{digest:'x'},{decision:'pass'}])
      assert.throws(()=>s.review(p,saved.id,{...note,...changes}));
    s.review(p,saved.id,note);
    s.review(p,saved.id,note);
    assert.equal(s.notes(p,saved.id).length,1);
    assert.equal(store.projectActivity(p).recent[0].path,'/splats/'+saved.id);
    assert.equal(store.projectActivity(p).coach,undefined);
    assert.deepEqual(store.projectActivity(q).recent,[]);
    assert.doesNotMatch(JSON.stringify(store.floor()),/hidden face|secret clock/);
    assert.throws(()=>s.review(p,saved.id,{...note,id:randomUUID()}),/changed/);
    s.review(p,saved.id,{...note,id:randomUUID(),previous:note.id,note:'Clear',frame:'287',decision:'approve',checked:'yes'});
    assert.equal(s.notes(p,saved.id)[0].decision,'approve');
    assert.equal(store.projectActivity(p).coach,'approved_pass');
    const review=studioWorkReview(store,p,'splat.'+saved.id);
    assert.equal(review.crew.length,4);
    assert.doesNotMatch(JSON.stringify(review),/hidden face|secret clock/);
    const copy=s.save(p,{...fields,latest:saved.id,from:saved.id,id:randomUUID()},data);
    assert.equal(copy.parent,saved.id);
    assert.deepEqual(s.notes(p,copy.id),[]);
    assert.equal(s.notes(p,saved.id)[1].frame,127);
    assert.throws(()=>s.notes(q,saved.id));
  }finally{store.close();}
});

import { once } from 'node:events';
import { mkdtemp,rm,readFile,writeFile,readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createStudioServer } from '../src/studio-server.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { studioLead } from '../src/lead-review.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';

import {createWebBuilds} from '../src/web-build.mjs';
async function host(t,executable,builds=false) {
  const dir=await mkdtemp(join(tmpdir(),'gb-splat-'));
  const store=openStudio(join(dir,'studio.sqlite'));
  const libraryFiles=createLibraryFiles({storageDirectory:join(dir,'library')});
  const accessKey=randomUUID();
  const layoutExporter=createLayoutExporter({libraryFiles,executable,scratchRoot:join(dir,'export')});
  const webBuilds=builds?createWebBuilds({storageDirectory:join(dir,'web')}):undefined;
  const runner={async listAgents(){return [specialistConsultant,studioLead];},validateTask(){}};
  const server=createStudioServer({store,libraryFiles,webBuilds,layoutExporter,accessKey,runner,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    const done=once(server,'close');
    server.close();server.closeAllConnections();
    await done;store.close();
    await rm(dir,{recursive:true,force:true,maxRetries:4});
  });
  const origin='http://127.0.0.1:'+server.address().port;
  const p=project(store,'film'),base='/studio/projects/'+p+'/splats';
  const send=(path,data,cookie='',from=origin)=>fetch(origin+path,{redirect:'manual',headers:{Origin:from,cookie},
    ...(data!==undefined&&{method:'POST',body:data instanceof FormData?data:new URLSearchParams(data)})});
  const signed=await send('/studio/sign-in',{key:accessKey});
  const cookie=signed.headers.get('set-cookie').split(';')[0];
  return {store,dir,p,base,origin,send,accessKey,cookie};
}

for(const [extension,fixture] of [['ply',ply],['spz',spzFixture]])
test(extension+' · only a verified private pin opens, writes or exports. Missing rights, changed bytes and cross-project reuse fail closed',async t=>{
  const bytes=fixture(),name='original-private-name.'+extension.toUpperCase();
  const {dir,p,base,send,cookie,store}=await host(t);
  const form=new FormData();
  form.set('title','Private title');
  form.set('credit','Example studio');
  form.set('rights','Local tests only');
  const path=base+'/import';
  form.set('file',new File([bytes],name));
  assert.equal((await send(path,form)).status,401);
  assert.equal((await send(path,form,cookie,'https://elsewhere.invalid')).status,403);
  assert.equal((await send(path,form,cookie)).status,400);
  form.set('clear','yes');
  form.set('file',new File([Buffer.alloc(20)],name));
  assert.equal((await send(path,form,cookie)).status,422);
  form.set('file',new File([bytes],name));
  const saved=await send(path,form,cookie);
  assert.equal(saved.status,303);
  assert.equal((await send(path,form,cookie)).headers.get('location'),saved.headers.get('location'));
  const key=saved.headers.get('location').split('?source=')[1];
  const {stamp,pin}=store.captures.source(p,key);
  assert.equal(pin.filename,'capture.'+extension);
  const folder=join(dir,'library');
  assert.deepEqual(await readdir(folder),[key]);
  const file=join(folder,key);
  assert.deepEqual(await readFile(file),bytes);
  const points=base+'/points?source='+key+'&stamp='+stamp;
  assert.equal((await send(points)).headers.get('location'),'/studio/sign-in');
  const decoded=await send(points,undefined,cookie);
  assert.equal(decoded.status,200);
  assert.equal(decoded.headers.get('cache-control'),'no-store');
  assert.equal(decoded.headers.get('x-directional'),'yes');
  const model=extension==='spz'?await decodeSpz(bytes):decode(bytes,'test.ply');
  assert.deepEqual(new Float32Array(await decoded.arrayBuffer()),model.points);
  if(model.degree){
    const sh=await send(points+'&color=sh',undefined,cookie);
    assert.equal(sh.headers.get('x-harmonics'),String(model.degree));
    const viewed=new Float32Array(await sh.arrayBuffer());
    assert.deepEqual(viewed.subarray(0,model.points.length),model.points);
    assert.deepEqual(viewed.subarray(model.points.length),model.color);
  }
  const q=project(store,'game');
  assert.equal((await send(points.replace(p,q),undefined,cookie)).status,409);
  assert.equal((await send(points+'x',undefined,cookie)).status,409);
  const plan=firstWalk([1,1,1]);
  const fields={id:randomUUID(),latest:'',from:'',key,stamp,plan:JSON.stringify(plan)};
  assert.equal((await send(base,fields,cookie)).status,400);
  fields.permissions='yes';
  assert.equal((await send(base,fields,cookie)).status,303);
  const walk=base+'/'+fields.id;
  const {digest,renderer}=store.captures.open(p,fields.id);
  assert.equal(renderer,model.degree?3:2);
  const check={id:randomUUID(),digest,previous:'',frame:16,note:'A private note',decision:'hold'};
  assert.equal((await send(walk+'/review',check,cookie)).status,303);
  const out=await send(walk+'/path.json',undefined,cookie);
  assert.equal(out.status,200);
  const report=await out.json();
  assert.equal(report.images.length,192);
  assert.equal(report.source.sha256,pin.sha256);
  assert.equal(report.source.credit,'Example studio');
  for(const s of [check.note,key,'Private title','original-private-name','Example\n',fields.id,p,plan.name])
    assert.ok(!JSON.stringify(report).includes(s));
  store.library.unpin(p,key);
  const repair=await send(walk+'?frame=16',undefined,cookie);
  assert.equal(repair.status,409);
  const missing=await repair.text();
  assert.ok(missing.includes('#version-'+key));
  assert.ok(missing.includes(walk+'?frame=16'));
  store.library.pin(p,pin.asset_id,key);
  await writeFile(file,bytes.fill(12,bytes.length-8));
  const approve={...check,previous:check.id,id:randomUUID(),decision:'approve',checked:'yes'};
  for(const [path,form] of [[points],[walk+'/path.json'],[walk+'/review',approve]])
    assert.equal((await send(path,form,cookie)).status,409);
  assert.equal(store.captures.notes(p,fields.id).length,1);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
async function cameraDisplay(t,viewport,executable,builds=false) {
  const setup=await host(t,executable,builds);
  const {origin,accessKey}=setup;
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport,isMobile:true,hasTouch:true});
  page.setDefaultTimeout(12000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>{
    if(new URL(r.request().url()).origin===origin)return r.continue();
    errors.push('off-host request');return r.abort();
  });
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const by=k=>page.locator('[data-splats] [data-'+k+']');
  return {...setup,page,errors,by};
}

import {course,guidance,playerTake} from '../src/splats/trail.mjs';
import {pathToFileURL} from 'node:url';

test('camera objectives measure the shortest turn and cannot be claimed through a wall',()=>{
  const plan=firstWalk([14,7,14],true);
  const {goals,world}=course(plan);
  const here={...goals[0],heading:359};
  const target={...here,heading:2};
  assert.equal(guidance(world,here,target).turn,3);
  assert.equal(guidance(world,here,target).ready,true);
  assert.equal(guidance(world,here,{...target,pitch:here.pitch+10}).ready,false);
  assert.equal(guidance(world,here,{...target,north:here.north+.5}).ready,false);
  assert.throws(()=>course({...plan,walls:[[2,-7,2,-4]]}),/player wall/);
  assert.throws(()=>course({...plan,stops:[{...plan.stops[0],east:502},plan.stops[1]]}),/500 m/);
  const withWall=course({...plan,walls:[[1,1,1,3]]});
  assert.equal(guidance(withWall.world,{...here,east:.7,north:2},{...target,east:1.05,north:2}).ready,false);
});

test('a player can direct another take across north, with an angles-only fallback at a corner',()=>{
  const plan=firstWalk([14,7,14],true);
  const stops=[-2,2].map(east=>({...plan.stops[0],east,north:-.4,heading:358}));
  const base={...plan,stops,motion:0};
  for(const walls of [[],[[0,0,0,2]]]){
    const route=course({...base,walls});
    const [a,b]=route.goals;
    const shift={...b,north:0,heading:3,pitch:b.pitch-3};
    const take=playerTake(route,[a,shift]);
    assert.equal(take.anglesOnly,!!walls.length);
    assert.equal(take.images.at(-1).heading,3);
    assert.equal(take.images.at(-1).pitch,shift.pitch);
    assert.equal(take.images.at(-1).north,walls.length?-.4:0);
    assert.ok(take.images.every(p=>p.heading>=358||p.heading<=3));
    assert.deepEqual(take.stops,route.path.stops);
    assert.throws(()=>playerTake(route,[a,{...b,heading:90}]),/Match each/);
    assert.equal(route.goals[1].north,-.4);
  }
});

import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createLayoutExporter} from '../src/rooms/export.mjs';
import {cameraMatch,scanSample} from '../src/splats/scan-kit.mjs';
import {cameraReturn} from '../src/splats/plan.mjs';
import {onFoot} from '../src/splats/foot.mjs';

test('a returned camera must match the approved parent, timing, alignment and floor',()=>{
  const store=openStudio(':memory:');
  try{
    const p=project(store,'game'),s=store.captures,src=s.source(p,'orrery');
    const data=decode(orrery(),'scene.splat');
    const fields={id:randomUUID(),latest:'',from:'',key:src.key,stamp:src.stamp,
      plan:JSON.stringify(firstWalk([14,7,14],true))};
    const saved=s.save(p,fields,data),source=cameraMatch(saved);
    const frames=preview(saved.plan).images.map(a=>[a.east,a.north,a.up,a.heading,a.pitch,a.fov]);
    const payload={format:'gamebrain.scan-camera.v1',fps:24,frames,source};
    for(const bad of [{frames:null},{frames:frames.slice(1)},{fps:30},{source:'a'.repeat(64)},{format:'unknown'}])
      assert.throws(()=>cameraReturn(saved.plan,{...payload,...bad},source));
    for(const row of [null,[],[0,1,-1,0,0,65],[NaN,1,1,0,0,65],[0,1,1,0,0,65,7],[0,1,1,0,90,65],[0,1,1,0,0,101]])
      assert.throws(()=>cameraReturn(saved.plan,{...payload,frames:[row,...frames.slice(1)]},source));
    const proposal=cameraReturn(saved.plan,payload,source);
    const apply=(plan,from=saved.id)=>s.save(p,{...fields,from,id:randomUUID(),latest:saved.id,plan:JSON.stringify(plan)},data);
    assert.throws(()=>apply(proposal),/approval/);
    const approved={id:randomUUID(),previous:'',digest:saved.digest,checked:'yes',frame:'127',note:'Check',decision:'approve'};
    s.review(p,saved.id,approved);
    assert.throws(()=>apply(proposal,''),/approval/);
    assert.throws(()=>apply({...proposal,scale:{...proposal.scale,unit:2}}),/approval/);
    assert.throws(()=>apply({...proposal,track:{...proposal.track,source:'c'.repeat(64)}}),/approval/);
    const stops=structuredClone(proposal.stops);stops[0].seconds++;stops[1].seconds--;
    assert.throws(()=>apply({...proposal,stops}),/approval/);
    const trip=onFoot(proposal,preview(proposal).images[127]);
    trip.advance({forward:.2,right:0});
    trip.remember();
    assert.ok(!trip.draft().next.track);
    s.review(p,saved.id,{...approved,id:randomUUID(),previous:approved.id,decision:'hold'});
    assert.throws(()=>apply(proposal),/approval/);
  }finally{store.close();}
});

const blender=process.env.GAMEBRAIN_TEST_BLENDER;
test('an editable scan keeps the display sample, original ellipsoids and directional color without the source origin',async()=>{
  for(const degree of [0,1,2,3]){
    const data=await decodeSpz(spzFixture({degree,change:(h,parts)=>{parts[1][2]=0;}}));
    const scale={axis:'nx',unit:.35,lift:2,alpha:10};
    const {center,data:visible}=aligned(data.points,scale);
    const {ply,scan}=scanSample(data,{renderer:degree?3:2,plan:{scale},report:{center,visible:visible.length/16}});
    const round=decode(ply,'new.ply');
    assert.equal(round.count,159);
    assert.equal(round.degree,degree);
    assert.deepEqual(scan.origin,[0,0,0]);
    const k=3*(1+degree)**2;
    for(let j=0;j<round.count;j++){
      const src=j<2?j:j+1;
      if(degree){
        for(let i=0;i<3;i++)close(round.color[j*k+i],data.color[src*k+i],1e-7);
        assert.deepEqual(round.color.slice(j*k+3,(j+1)*k),data.color.slice(src*k+3,(src+1)*k));
      }
      for(let i=0;i<3;i++)close(scan.rows[i].reduce((n,v,t)=>n+v*round.points[14*j+t],0)*scale.unit,visible[16*j+i]);
      for(let i=3;i<14;i++)close(round.points[j*14+i],data.points[src*14+i]);
    }
  }
});

import {insertLift} from '../src/splats/storeys.mjs';
import {setGuides} from '../src/splats/set-guides.mjs';

test('a guided Blender shot exports only marked geometry in local camera coordinates',()=>{
  const plan={...firstWalk([8,4,8]),name:'Private angle'};
  assert.deepEqual(setGuides(plan),[]);
  plan.climbs=[{east:1,north:2,x:1,y:6,rise:1,width:2,landing:1,steps:0}];
  plan.walls=[[2,2,2,6],[2,2,2,6,-3.5]];
  const [wall,lower,ramp]=setGuides(plan);
  assert.deepEqual(wall.vertices.at(-2),[2,1,-6]);
  assert.deepEqual(lower.vertices.at(-2),[2,-3.5,-6]);
  assert.deepEqual(ramp.vertices.at(-1),[0,1,-7]);
  assert.doesNotMatch(JSON.stringify([wall,lower,ramp]),/Private angle/);
});

test('Blender reopens the camera with keyed climbing frames and only the model and guides explicitly selected',
  {skip:!blender,timeout:180000},async t=>{
    const {p,base,send,cookie,store,dir}=await host(t,blender);
    const bytes=spzFixture({degree:3}),form=new FormData();
    for(const [k,v] of Object.entries({title:'Private master',clear:'yes',credit:'Creator credit',rights:'Owner preview'}))form.set(k,v);
    form.set('file',new File([bytes],'source.spz'));
    const response=await send(base+'/import',form,cookie);
    const key=response.headers.get('location').split('?source=')[1];
    const {stamp}=store.captures.source(p,key),data=await decodeSpz(bytes);
    const plan=insertLift(firstWalk([14,7,14],true),3,3.2);
    plan.walls=[[8,8,10,8],[8,8,10,8,3.2]];
    plan.name='Unreleased footage';
    plan.scale={axis:'z',unit:2,lift:.7,alpha:1};
    plan.climbs=[{east:2.85,north:-5.28,x:.7,y:-5.31,rise:.5,steps:3,width:2,landing:3}];
    const take=store.captures.save(p,{id:randomUUID(),key,stamp,latest:'',from:'',permissions:'yes',plan:JSON.stringify(plan)},data);
    const check={id:randomUUID(),previous:'',decision:'approve',digest:take.digest,checked:'yes',frame:'0',note:'Private review'};
    const url=base+'/'+take.id+'/blender',fields={include:'camera',digest:take.digest,review:check.id};
    assert.equal((await send(url,fields,cookie)).status,409);
    store.captures.review(p,take.id,check);
    assert.equal((await send(url,fields)).status,401);
    assert.equal((await send(url,fields,cookie,'https://example.invalid')).status,403);
    assert.equal((await send(url,{...fields,include:'model'},cookie)).status,400);
    assert.equal((await send(url,{...fields,include:'model-guides'},cookie)).status,400);
    assert.equal((await send(url,{...fields,include:'all'},cookie)).status,400);
    assert.equal((await send(url,{...fields,review:randomUUID()},cookie)).status,409);
    const {images,stops}=preview(plan);
    const expected=aligned(data.points,plan.scale).data;
    const first=[expected[0],-expected[2],expected[1]];
    await writeFile(join(dir,'check.json'),JSON.stringify({images,stops,first}));
    for(const include of ['camera','model','camera-guides','model-guides']){
      const model=include.startsWith('model'),guides=include.endsWith('-guides');
      const r=await send(url,{...fields,include,...(model&&{permission:'yes'})},cookie);
      assert.equal(r.status,200);
      assert.equal(r.headers.get('cache-control'),'no-store');
      assert.match(r.headers.get('content-disposition'),guides?/Camera-guides-v1\.blend/:/Camera-v1\.blend/);
      const file=Buffer.from(await r.arrayBuffer());
      for(const word of [key,take.id,check.note,p,plan.name,'Private master',dir,process.env.USERPROFILE,process.env.HOME].filter(v=>v&&v.length>4))
        for(const path of [word,word.replaceAll('\\','/')])assert.ok(!file.includes(Buffer.from(path)),path);
      assert.equal(file.includes(Buffer.from('Creator credit')),model);
      assert.deepEqual(await readdir(join(dir,'export')),[]);
      const name=join(dir,model?'Full.blend':'Camera.blend');
      await writeFile(name,file);
      const code=`import bpy, math, json
from mathutils import Vector
s = bpy.context.scene
d = json.load(open("check.json"))
c = s.camera
assert s.render.fps == 24 and (s.frame_start,s.frame_end)==(1,len(d['images']))
assert sorted(m.frame-1 for m in s.timeline_markers)==d["stops"]
for i, p in enumerate(d['images']):
    s.frame_set(i+1)
    assert (c.location-Vector((p['east'],p['north'],p['up']))).length < .0001
    b, h = math.radians(p['pitch']), math.radians(p['heading'])
    expected = Vector((math.cos(b)*math.sin(h), math.cos(b)*math.cos(h), math.sin(b)))
    assert (c.rotation_quaternion @ Vector((0,0,-1))-expected).length < .0001
    assert abs(math.degrees(c.data.angle_x)-p['fov']) < .0001
models = [o for o in s.objects if o.type == 'POINTCLOUD']
assert len(models) == ${Number(model)}
layer = s.collection.children.get("Set guides")
assert bool(layer) == ${Number(guides)}
if layer:
    assert layer.hide_render and len(layer.objects)==4
    assert all(o.hide_render and o.type=="MESH" and o.display_type=="WIRE" for o in layer.objects)
    assert (layer.objects["Wall 2 at 3.2 m"].data.vertices[0].co-Vector((8,8,3.2))).length < .0001
    assert len(layer.objects["Stairs 1"].data.vertices)==10
    lift = layer.objects["Lift at stop 4"]
    assert len(lift.data.edges)==48
    assert (lift.data.vertices[1].co-Vector((-2.58,-2.5,3.2))).length < .0001
if models:
    obj = models[0]
    assert obj.data.type == "GAUSSIAN_SPLAT" and len(obj.data.points) == 160
    assert (obj.matrix_world @ obj.data.points[0].co - Vector(d['first'])).length < .0001
assert "Studio frame" in bpy.data.texts["Foot cues.csv"].as_string()
print("Scan camera reopened")`;
      const result=await promisify(execFile)(blender,['--background','--factory-startup','--disable-autoexec',
        name,'--python-exit-code','1','--python-expr',code],{cwd:dir,windowsHide:true,timeout:60000});
      assert.match(result.stdout,/Scan camera reopened/);
    }
    store.captures.review(p,take.id,{...check,id:randomUUID(),previous:check.id,decision:'hold'});
    assert.equal((await send(url,fields,cookie)).status,409);
  });

test('the practice camera opens the native model on a phone and brings back an edit between stops',
  {skip:!chrome||!blender,timeout:135000},async t=>{
    const {origin,base,p,store,page,errors,by,dir}=await cameraDisplay(t,{width:320,height:720},blender);
    const {key,stamp}=store.captures.source(p,'orrery');
    const plan={...firstWalk([14,7,14],true),walls:[[7,7,7,8]]};
    const take=store.captures.save(p,{id:randomUUID(),key,stamp,latest:'',from:'',plan:JSON.stringify(plan)},decode(orrery(),'test.splat'));
    const link=origin+base+'/'+take.id;
    await page.goto(link);
    assert.equal(await by('blender').count(),0);
    store.captures.review(p,take.id,{id:randomUUID(),previous:'',decision:'approve',digest:take.digest,checked:'yes',frame:'127',note:'Hold the cut'});
    await page.goto(link+'?frame=127');
    const desk=by('blender');
    await desk.locator('summary').tap();
    assert.ok(await desk.locator('[value=model-guides]').isVisible());
    assert.ok(await desk.locator('[value=camera-guides]').isVisible());
    await by('blender-frame').filter({hasText:'Studio frame 127 → Blender frame 128'}).waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    const [file]=await Promise.all([page.waitForEvent('download',{timeout:120000}),desk.locator('[value=model]').tap({timeout:120000})]);
    assert.equal(file.suggestedFilename(),'Camera-v1.blend');
    const bytes=await readFile(await file.path());
    assert.equal(bytes.toString('ascii',0,7),'BLENDER');
    assert.ok(bytes.includes(Buffer.from('The Orrery')));
    assert.equal(await by('frame').inputValue(),'127');
    // Edit a frame between stops in the downloaded project. Run the same
    // bundled camera helper as the creator, with auto-execution disabled.
    const moved=join(dir,'New filename.blend');
    await writeFile(moved,bytes);
    const code=`import bpy, math
s = bpy.context.scene
c = s.camera
s.frame_set(128)
c.location.x += 0.75
c.keyframe_insert(data_path="location", frame=128)
c.data.angle_x = math.radians(49.25)
c.data.keyframe_insert(data_path="lens", frame=128)
script = bpy.data.texts["Return scan camera.py"]
assert not script.use_module
for _ in range(2):
    exec(script.as_string(), {"__name__": "__main__"})
    assert s.frame_current == 128
`;
    await promisify(execFile)(blender,['--background','--factory-startup','--disable-autoexec',
      moved,'--python-exit-code','1','--python-expr',code],{cwd:dir,windowsHide:true,timeout:60000});
    const json=await readFile(join(dir,'Scan camera.json'),'utf8');
    assert.equal(json,await readFile(join(dir,'Scan camera-002.json'),'utf8'));
    const incoming=JSON.parse(json),path=preview(plan);
    assert.equal(incoming.frames.length,288);
    for(const [f,[east,north,up,heading,pitch,fov]] of incoming.frames.entries()){
      const original=path.images[f];
      close(east,original.east+(f===127?.75:0));
      close(north,original.north);close(up,original.up);
      close(heading,original.heading,.0001);close(pitch,original.pitch,.0001);
      close(fov,f===127?49.25:original.fov,.0001);
    }
    await by('camera-reopen').tap();
    const input=by('camera-file');
    await page.waitForFunction(()=>!document.querySelector('[data-camera-file]')?.disabled);
    assert.equal(await by('frame').inputValue(),'127');
    await input.setInputFiles({name:'other.json',mimeType:'application/json',buffer:Buffer.from(json.replace(incoming.source,'0'.repeat(64)))});
    await by('camera-status').filter({hasText:'exact Studio pass'}).waitFor();
    await input.setInputFiles(join(dir,'Scan camera.json'));
    await by('camera-status').filter({hasText:'frame 127'}).waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    assert.equal(await by('key=heading').isDisabled(),true);
    const sample=()=>pictureHash(by('view'));
    assert.match(await by('frame-change').innerText(),/Moved 0.75 m.*49.25°/u);
    const visible=await page.evaluate(()=>{
      const y=k=>document.querySelector('[data-splats] [data-'+k+']').getBoundingClientRect();
      return y('view').top>=-1&&y('first-change').bottom<innerHeight;
    });
    assert.ok(visible);
    const altered=await sample();
    await by('before-camera').tap();
    assert.equal(await by('submit').isDisabled(),true);
    assert.equal(await by('explore').isDisabled(),true);
    assert.notDeepEqual(await sample(),altered);
    await by('frame').fill('0');
    await by('first-change').tap();
    assert.equal(await by('frame').inputValue(),'127');
    await by('after-camera').tap();
    assert.deepEqual(await sample(),altered);
    await by('unpack-camera').tap();
    assert.equal(await by('key=heading').isDisabled(),false);
    await by('undo').tap();
    assert.deepEqual(await sample(),altered);
    await by('submit').tap();
    await by('note').waitFor();
    const next=store.captures.open(p,store.captures.list(p)[0].id);
    assert.equal(next.parent,take.id);
    assert.equal(store.captures.notes(p,next.id).length,0);
    assert.equal(store.captures.open(p,take.id).plan.track,undefined);
    assert.equal(store.captures.notes(p,take.id)[0].frame,127);
    const views=course(next.plan);
    close(views.path.images[127].east,path.images[127].east+.75);
    const shot=playerTake(views,views.goals);
    close(shot.images[127].fov,49.25,.0001);
    store.captures.review(p,next.id,{id:randomUUID(),previous:'',decision:'approve',digest:next.digest,checked:'yes',frame:'127',note:'Check framing'});
    await page.reload();
    await by('trail').locator('summary').tap();
    const [game]=await Promise.all([page.waitForEvent('download'),by('trail').locator('[value=download]').tap()]);
    const html=await readFile(await game.path(),'utf8');
    const scene=JSON.parse(Buffer.from(html.split('id="file:settings">')[1].split('</script>')[0],'base64'));
    assert.deepEqual(scene.plan.track,{frames:incoming.frames});
    assert.equal(html.includes(incoming.source),false);
    close(course(scene.plan).path.images[127].east,views.path.images[127].east);
    assert.deepEqual(errors,[]);
  });

test('a portable SPZ game takes one reviewed pin, excludes private words and stops on a later hold',async t=>{
  const {p,base,send,cookie,store}=await host(t,undefined,true);
  const data=spzFixture({degree:3});
  const form=new FormData();
  for(const [k,v] of Object.entries({title:'Private master',clear:'yes',credit:'Local camera',rights:'Owner study'}))form.set(k,v);
  form.set('file',new File([data],'never-embed.spz'));
  const response=await send(base+'/import',form,cookie);
  const src=response.headers.get('location').split('?source=')[1];
  const {stamp,pin}=store.captures.source(p,src);
  const model=await decodeSpz(data);
  const plan=firstWalk([1,1,1]);
  const fields={id:randomUUID(),latest:'',from:'',key:src,stamp,permissions:'yes',plan:JSON.stringify(plan)};
  const take=store.captures.save(p,fields,model);
  const check={id:randomUUID(),previous:'',decision:'approve',digest:take.digest,checked:'yes',frame:'0',note:'Private approval note'};
  const url=base+'/'+take.id+'/game';
  const game={mode:'download',title:'New view',clue1:'</script><img src=x>',clue2:'Move left',digest:take.digest,review:check.id};
  assert.equal((await send(url,game)).status,401);
  assert.equal((await send(url,game,cookie,'https://wrong.invalid')).status,403);
  assert.equal((await send(url,game,cookie)).status,409);
  store.captures.review(p,take.id,check);
  assert.equal((await send(url,game,cookie)).status,400);
  game.permission='yes';
  for(const [bad,status] of [[{title:''},400],[{clue1:'a'.repeat(97)},400],[{clue8:'extra'},400],
    [{review:randomUUID()},409],[{mode:'publish'},400],[{digest:'wrong'},409]])
    assert.equal((await send(url,{...game,...bad},cookie)).status,status);
  const output=await send(url,game,cookie);
  assert.equal(output.status,200);
  assert.equal(output.headers.get('cache-control'),'no-store');
  const html=await output.text();
  assert.ok(!html.includes(game.clue1));
  const keep={...game,mode:'revision',label:'First private scan'};
  assert.equal((await send(url,{...keep,permission:''},cookie)).status,400);
  const result=await send(url,keep,cookie);
  assert.equal(result.status,303);
  const reopen=await send(url,keep,cookie);
  assert.equal(reopen.headers.get('location'),result.headers.get('location'));
  assert.equal((await send(url,{...keep,clue2:'Turn right'},cookie)).status,409);
  assert.equal(store.captures.games(p,take.id).length,1);
  const revision=store.captures.games(p,take.id)[0].id;
  const path='/studio/projects/'+p+'/revisions/'+revision+'/play/export?format=html';
  const exported=await send(path,undefined,cookie);
  assert.equal(exported.status,200);
  assert.ok(await exported.text()===html);
  const get=id=>Buffer.from(html.split('id="file:'+id+'">')[1].split('</script>')[0],'base64');
  const settings=JSON.parse(get('settings'));
  assert.equal(settings.degree,3);
  assert.equal(settings.clues[0],game.clue1);
  assert.equal(settings.credit,'Local camera');
  assert.equal(settings.rights,'Owner study');
  assert.equal(get('points').length,take.report.visible*16*4);
  assert.equal(get('color').length,take.report.visible*48*4);
  for(const word of ['Private master',plan.name,'never-embed.spz',check.note,src,p,check.id,take.id,stamp])
    assert.ok(!JSON.stringify(settings).includes(word)&&!html.includes(word));
  const other=project(store,'film');
  assert.equal((await send(url.replace(p,other),game,cookie)).status,404);
  store.library.unpin(p,src);
  assert.equal((await send(url,keep,cookie)).status,409);
  assert.equal((await send(url,game,cookie)).status,409);
  store.library.pin(p,pin.asset_id,src);
  store.captures.review(p,take.id,{...check,decision:'hold',id:randomUUID(),previous:check.id});
  assert.equal((await send(url,game,cookie)).status,409);
});

test('a private scan game goes straight from a phone into Canvas, back to the source and into offline HTML',
  {skip:!chrome,timeout:65000},async t=>{
    const {origin,base,p,dir,store,page,errors,by,send,cookie}=await cameraDisplay(t,{width:375,height:812},undefined,true);
    const capture=store.captures,src=capture.source(p,'orrery');
    const plan={...firstWalk([14,7,14],true),name:'Private camera direction'};
    const take=capture.save(p,{id:randomUUID(),latest:'',from:'',key:src.key,stamp:src.stamp,
      plan:JSON.stringify(plan)},decode(orrery(),'scene.splat'));
    capture.review(p,take.id,{id:randomUUID(),previous:'',digest:take.digest,note:'Private review note',frame:'127',decision:'approve',checked:'yes'});
    const url=origin+base+'/'+take.id;
    await page.goto(url);
    const form=by('trail');
    await form.locator('summary').tap();
    store.missions.saveScope(p,{workspace:dir,agentIds:[specialistConsultant.id,studioLead.id],actions:['plan'],mode:'mission'});
    const label='Private walk cut two';
    await form.locator('[name=title]').fill('Keep the sun in sight');
    await form.locator('[name=clue1]').fill('Watch the rings.');
    await form.locator('[name=label]').fill(label);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
    await form.locator('[value=revision]').tap();
    await page.waitForURL('**/canvas?revision=*');
    const revision=new URL(page.url()).searchParams.get('revision');
    assert.equal(capture.games(p,take.id)[0].id,revision);
    assert.throws(()=>store.publish(p,revision),/acceptance/);
    const player=page.frameLocator('iframe.web-player');
    await player.locator('#hint').filter({hasText:/ m/}).waitFor();
    assert.equal(await player.locator('#clue').textContent(),'Watch the rings.');
    await player.locator('#aim').tap();
    await player.locator('#hint').filter({hasText:/Straight ahead/}).waitFor();
    const review=page.locator('[data-crew-review]');
    await review.locator(':scope > summary').tap();
    assert.match(await review.innerText(),/I to tilt up and K to tilt down/);
    const question='When I faced the mark the target was still above me. How can I tell where to tilt?';
    const entry=review.getByLabel(/What did the tilt hint say/);
    await entry.fill(question);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
    await review.getByRole('button',{name:'Draft team review'}).tap();
    await review.getByText(/Approve the draft to start/).waitFor();
    const [draft]=store.missions.list(p);
    const report=store.missions.details(p,draft.id);
    assert.equal(report.state,'draft');
    assert.equal(report.canvasReference.revisionId,revision);
    const team=store.missions.revisionCrew.resolve(p,revision,'web');
    assert.deepEqual(team.roles,['blender-camera-and-shots-specialist','controls-designer','playability-specialist']);
    assert.equal(report.tasks.length,5);
    assert.ok(report.tasks.every(task=>task.action==='plan'));
    assert.doesNotMatch(JSON.stringify(report.tasks),/Watch the rings|Private camera direction|Private review note/u);
    const revisionPath=origin+'/studio/projects/'+p+'/revisions/'+revision;
    const exported=await page.request.get(revisionPath+'/play/export?format=html');
    assert.equal(exported.status(),200);
    const html=await exported.text();
    const {build}=store.revisionWebBuild(p,revision);
    assert.ok(html.endsWith('</html>'));
    assert.ok(html===await readFile(join(dir,'web',build.id,'index.html'),'utf8'));
    for(const word of [p,revision,take.id,take.digest,'Private camera direction','Private review note',label])
      assert.ok(!html.includes(word));
    await page.goto(origin+'/studio/projects/'+p);
    await page.getByRole('link',{name:'Open the source in Splat camera'}).tap();
    await page.waitForURL(url+'#scan-game');
    await form.locator('summary').waitFor();
    assert.ok(await form.getByText(label,{exact:false}).isVisible());
    assert.deepEqual(errors,[]);
    // The loopback rehearsal uses a temporary catalog. Saving a camera or
    // approving its picture did not approve the game or enable a download.
    assert.equal(store.catalog().length,0);
    const path=new URL(revisionPath).pathname;
    const accepted={decision:'accepted',reviewer:'QA',evidence:'Played the private walk in Canvas.'};
    assert.equal((await send(path+'/review',accepted,cookie)).status,303);
    assert.equal((await send(path+'/publish',{},cookie)).status,303);
    const id=store.catalog()[0].id;
    const download='/releases/'+id+'/download?format=html';
    assert.equal((await send(download)).status,404);
    const playerPage=await (await send('/releases/'+id+'/play')).text();
    assert.ok(playerPage.includes('/play-assets/'+id+'/')&&!playerPage.includes(take.id));
    const played=await send('/play-assets/'+id+'/index.html');
    assert.equal(played.status,200);
    assert.ok(await played.text()===html);
    assert.equal((await send(path+'/web-download',{visibility:'public'},cookie)).status,303);
    const file=await send(download);
    assert.equal(file.status,200);
    assert.ok(await file.text()===html);
    assert.equal((await send(path+'/web-download',{visibility:'private'},cookie)).status,303);
    assert.equal((await send(download)).status,404);
  });

test('a phone follows the clues, captures each view and walks out of the exported film with no network',
  {skip:!chrome,timeout:65000},async t=>{
    const {origin,base,p,dir,store,page,errors,by}=await cameraDisplay(t,{width:375,height:812});
    const capture=store.captures,src=capture.source(p,'orrery');
    const plan={...firstWalk([14,7,14],true),name:'Only for the owner',
      climbs:[{east:2.85,north:-5.28,x:.7,y:-5.31,rise:.32,steps:2,width:2,landing:3}]};
    const take=capture.save(p,{id:randomUUID(),latest:'',from:'',key:src.key,stamp:src.stamp,
      plan:JSON.stringify(plan)},decode(orrery(),'scene.splat'));
    capture.review(p,take.id,{id:randomUUID(),previous:'',digest:take.digest,note:'Private note',frame:'1',decision:'approve',checked:'yes'});
    await page.goto(origin+base+'/'+take.id);
    const form=by('trail');
    await form.locator('summary').tap();
    await form.locator('[name=clue1]').fill('Look at the star <now>.');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const [preview]=await Promise.all([page.context().waitForEvent('page'),form.locator('[value=play]').tap()]);
    await preview.locator('#hint').filter({hasText:/ m/}).waitFor({timeout:12000});
    assert.equal(await preview.locator('#clue').innerText(),'Look at the star <now>.');
    assert.equal(await preview.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
    await preview.close();
    const [file]=await Promise.all([page.waitForEvent('download'),form.locator('[value=download]').tap()]);
    const output=join(dir,'walk.html');
    await file.saveAs(output);
    const out=await page.context().browser().newPage({isMobile:true,hasTouch:true,viewport:{width:320,height:648},offline:true});
    out.setDefaultTimeout(6000);
    const at=id=>out.locator('#'+id);
    out.on('pageerror',e=>errors.push(e.message));
    out.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,130));});
    out.on('request',r=>{if(!r.url().startsWith('file:'))errors.push('remote request');});
    await out.goto(pathToFileURL(output).href);
    await at('hint').filter({hasText:/ m/}).waitFor();
    assert.equal(await at('clue').innerText(),'Look at the star <now>.');
    assert.equal(await at('capture').isDisabled(),true);
    assert.equal(await out.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
    await at('plan').tap();
    assert.ok(await at('map').isVisible());
    await out.locator('#map[aria-label*="Ground +0.00"]').waitFor();
    for(let i=1;i<=3;i++){
      await at('aim').tap();
      await at('hint').filter({hasText:/Straight ahead/}).waitFor();
      for(let n=0;n<12&&await at('aim').textContent()==='Face mark';n++){
        await at('step').tap();
        await out.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      }
      if(i===1)assert.match(await at('map').getAttribute('aria-label'),/Ground \+0\.[23]/);
      await at('aim').tap();
      await at('hint').filter({hasText:'View matched'}).waitFor();
      assert.deepEqual(await at('screen').evaluate(c=>[c.width,c.height]),[960,540]);
      await at('capture').tap();
      assert.match(await at('count').textContent(),i===3?/complete/:new RegExp('Shot '+(i+1)));
    }
    await at('compare').tap();
    await at('frame').filter({hasText:'96 / 287'}).waitFor();
    assert.equal(await at('mine').getAttribute('aria-pressed'),'true');
    assert.equal(await at('play').innerText(),'Play');
    const picture=()=>pictureHash(at('screen'));
    const alternate=await picture();
    await at('original').tap();
    assert.notDeepEqual(await picture(),alternate);
    await at('mine').tap();
    assert.deepEqual(await picture(),alternate);
    await at('next').tap();
    await at('frame').filter({hasText:'192 / 287'}).waitFor();
    assert.equal(await out.evaluate(()=>document.body.scrollWidth<=innerWidth&&document.body.scrollHeight<=innerHeight),true);
    await at('view').tap();
    await at('view').tap();
    await at('frame').filter({hasText:/\/ 287/}).waitFor();
    await at('seek').fill('127');
    await at('frame').filter({hasText:'127 / 287'}).waitFor();
    await at('walk').tap();
    await at('stage').focus();
    assert.equal(await at('timeline').isVisible(),false);
    assert.equal(await at('capture').innerText(),'Play again');
    await at('capture').tap();
    assert.equal(await at('count').textContent(),'Shot 1 of 3');
    assert.equal(await at('compare').isVisible(),false);
    await out.keyboard.press('m');
    assert.equal(await at('map').isVisible(),false);
    await at('help').tap();
    assert.match(await at('credit').textContent(),/Orrery/);
    assert.deepEqual(errors,[]);
    assert.equal(capture.notes(p,take.id).length,1);
    await out.close();
  });

test('touch and keyboard editing, exact notes through scrubbing, pin upload and a scoped crew brief', {skip:!chrome,timeout:76000},async t=>{
  const {origin,base,p,store,page,errors,by}=await cameraDisplay(t,{width:375,height:812});
  const ready=()=>page.waitForFunction(()=>document.querySelector('[data-splats] [data-metrics]')?.textContent.includes('foot cues'));
  await page.goto(origin+base);
  await ready();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  assert.match(await by('count').innerText(),/66,303/);
  assert.equal(await by('play').isEnabled(),true,await by('status').textContent());
  await by('play').tap();
  await page.waitForFunction(()=>document.querySelector('[data-splats] [data-frame]').valueAsNumber>0);
  await by('play').tap();await by('back').tap();
  await by('lite').tap();
  assert.equal(await by('view').getAttribute('width'),'960');
  await by('view').press('ArrowRight');
  assert.equal(await by('key=heading').inputValue(),'332');
  await by('undo').tap();
  assert.equal(await by('key=heading').inputValue(),'331');
  await by('map').tap({position:{x:35,y:60}});
  assert.notEqual(await by('key=east').inputValue(),'2.85');
  await by('undo').tap();
  await by('add').tap();
  assert.equal(await by('stops').locator('button').count(),5);
  await by('remove').tap();
  assert.equal(await by('stops').locator('button').count(),4);
  await by('undo').tap();await by('undo').tap();
  await by('align').locator('summary').tap();
  await by('key=axis').selectOption('nx');
  assert.equal(await by('key=axis').inputValue(),'nx');
  await by('undo').tap();
  await by('key=surface').selectOption('wood');
  await by('title').fill('Private rehearsal');
  await by('submit').tap();
  await by('note').waitFor();
  await ready();
  const saved=page.url();
  const note=by('note').locator('[name=note]');
  await by('frame').fill('127');
  await note.fill('Check a private reflection');
  await by('frame').fill('130');
  assert.match(await by('anchor').innerText(),/127/);
  await by('note').locator('button[value=hold]').tap();
  await by('seek').waitFor();
  await ready();
  assert.equal(await by('frame').inputValue(),'127');
  await by('frame').fill('54');
  await note.fill('Checked in motion');
  await by('checked').check();
  await by('note').locator('button[value=approve]').tap();
  await page.getByText('Picture approved for sound review',{exact:false}).first().waitFor();
  await ready();
  await by('seek="127"').tap();
  assert.equal(await by('frame').inputValue(),'127');
  await page.getByRole('link',{name:'Ask the camera team'}).tap();
  const canvas=await page.locator('body').innerText();
  assert.match(canvas,/Splat camera v1/);
  assert.doesNotMatch(canvas,/private reflection|Private rehearsal/);
  await page.goto(saved+'/edit');
  await ready();
  assert.equal(await by('key=surface').inputValue(),'wood');
  await by('submit').tap();
  await page.getByText('v2 · Private rehearsal',{exact:true}).first().waitFor();
  assert.equal(await by('seek').count(),0);
  await by('source').locator('summary').first().tap();
  await by('import').locator('summary').tap();
  await by('import').locator('[name=file]').setInputFiles({name:'vault.splat',mimeType:'application/octet-stream',buffer:orrery()});
  for(const [name,value] of Object.entries({title:'Wide room',credit:'Original',rights:'Local only'}))
    await by('import').locator('[name='+name+']').fill(value);
  await by('import').locator('[name=clear]').check();
  await by('import').getByRole('button',{name:'Pin and open'}).tap();
  await page.waitForURL('**/splats?source=*');
  await ready();
  const imported=store.captures.choices(p)[0];
  assert.equal(imported.title,'Wide room');
  assert.match(await by('count').innerText(),/66,303/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await by('save').locator('[name=permissions]').check();
  await by('submit').tap();
  await page.getByText('v3 · New camera path',{exact:true}).first().waitFor();
  await ready();
  assert.deepEqual(errors,[]);
});

test('a private SPZ opens from the phone form with directional color after a reload', {skip:!chrome,timeout:45000},async t=>{
  const {origin,base,p,store,page,errors,by}=await cameraDisplay(t,{width:320,height:690});
  const ready=()=>page.waitForFunction(()=>document.querySelector('[data-splats] [data-count]')?.textContent.includes('degree 3'));
  await page.goto(origin+base);
  await by('source').locator('summary').first().tap();
  await by('import').locator('summary').tap();
  const form=by('import');
  const input=form.getByLabel('Capture file');
  assert.match(await input.getAttribute('accept'),/[.]spz/);
  await input.setInputFiles({name:'vault.SPZ',mimeType:'application/octet-stream',buffer:spzFixture({degree:4})});
  for(const [name,value] of Object.entries({title:'Lanterns',credit:'Original',rights:'Private study'}))
    await form.getByLabel(name).fill(value);
  await form.locator('[name=clear]').check();
  await form.getByRole('button',{name:'Pin and open'}).tap();
  await page.waitForURL('**/splats?source=*');
  await ready();
  await by('save').locator('[name=permissions]').check();
  await by('submit').tap();
  await page.getByText('v1 · New camera path',{exact:true}).first().waitFor();
  await page.reload();await ready();
  assert.equal(await by('play').isEnabled(),true);
  assert.equal(store.captures.choices(p)[0].filename,'capture.spz');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  assert.deepEqual(errors,[]);
});

test('mark stairs, cross the landing, update a rise and keep survey details out of a crew brief',
  {skip:!chrome,timeout:60000},async t=>{
    const {origin,base,p,store,page,errors,by}=await cameraDisplay(t,{width:320,height:712});
    await page.goto(origin+base);
    await page.waitForFunction(()=>!document.querySelector('[data-splats] [data-explore]')?.disabled);
    await by('climbs').locator('summary').first().tap();
    await by('climb-steps').fill('2');
    await by('climb-leg').tap();
    assert.match(await by('climb-instruction').innerText(),/25 cm/);
    await by('climb-steps').fill('4');
    await by('climb-leg').tap();
    assert.match(await by('climb-instruction').innerText(),/Climb 1 added/);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    await by('climb-rise').fill('0.821');
    await by('climb-list').getByText('Update').tap();
    assert.match(await by('climb-list').innerText(),/0\.821/);
    await by('climb-list').getByText('Remove').tap();
    assert.equal(await by('climb-list').innerText(),'');
    await by('undo').tap();
    await by('map').tap({position:{x:54,y:64}});
    await by('climb-cancel').tap();
    await by('climb-steps').fill('0');
    await by('map').tap({position:{x:54,y:64}});
    await by('map').tap({position:{x:128,y:74}});
    assert.match(await by('climb-list').innerText(),/Climb 2/);
    await by('undo').tap();
    await by('align').locator('summary').tap();
    await by('key=unit').fill('2');
    await by('key=unit').press('Tab');
    assert.equal(await by('climb-list').innerText(),'');
    await by('undo').tap();
    await by('frame').fill('96');
    await by('explore').tap();
    await by('room-readout').filter({hasText:'floor +0.82 m'}).waitFor();
    await by('return').tap();
    await by('submit').tap();
    await by('note').waitFor();
    const {id}=store.captures.list(p)[0],take=store.captures.open(p,id);
    assert.equal(take.plan.climbs.length,1);
    assert.equal(take.plan.climbs[0].rise,.821);
    close(preview(take.plan).images[96].up,1.66+.821);
    const topic=studioWorkReview(store,p,'splat.'+id);
    assert.match(topic.question,/1 stair flight/);
    assert.doesNotMatch(topic.question,/0\.821|-5\.31/);
    assert.deepEqual(errors,[]);
  });

import {doorway} from '../src/splats/survey.mjs';
import {roomFromScan} from '../src/splats/room.mjs';
import {empty} from '../src/rooms/plan.mjs';

function measuredFloor(){
  const sample=firstWalk([8,4,8]);
  const stops=[-2,2].map(north=>({...sample.stops[0],north,height:1.65,seconds:2}));
  return cameraPlan({...sample,name:'Private reference',walls:[...doorway([-3,0,3,0]),[-3,-3,-3,3],[3,3,3,-3]],stops});
}

test('a phone can try one approved floor in Rooms, undo it and save a separate layout',
  {skip:!chrome,timeout:45000},async t=>{
    const {origin,base,p,store,page,errors,by}=await cameraDisplay(t,{width:375,height:812});
    const capture=store.captures,src=capture.source(p,'orrery'),rooms=store.library.places.rooms;
    const before=rooms.save(p,'design','',JSON.stringify({...empty(),name:'My first layout'}));
    const source=measuredFloor();
    const take=capture.save(p,{id:randomUUID(),latest:'',from:'',key:src.key,stamp:src.stamp,
      plan:JSON.stringify(source)},decode(orrery(),'scene.splat'));
    const note={id:randomUUID(),previous:'',digest:take.digest,note:'Private detail',frame:'1',decision:'approve',checked:'yes'};
    await page.goto(origin+base+'/'+take.id);
    assert.equal(await by('to-room').count(),0);
    capture.review(p,take.id,note);
    await page.reload();
    await by('to-room').locator('summary').tap();
    const [room]=await Promise.all([page.context().waitForEvent('page'),by('to-room').locator('a').first().tap()]);
    room.setDefaultTimeout(8000);
    room.on('pageerror',e=>errors.push(e.message));
    const r=k=>room.locator('[data-rooms] [data-'+k+']');
    await r('from-scan').waitFor();
    await room.waitForLoadState('load');
    assert.deepEqual(errors,[]);
    const url=room.url();
    assert.equal(await r('title').textContent(),'Scanned floor');
    assert.ok(await room.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.doesNotMatch(await room.content(),/Private reference|Private detail/);
    assert.equal(rooms.latest(p,'design').id,before.id);
    await r('undo').tap();
    assert.equal(await r('title').textContent(),'My first layout');
    assert.ok(await r('from-scan').isHidden());
    await r('redo').tap();
    assert.ok(await r('from-scan').isVisible());
    assert.equal(await r('title').textContent(),'Scanned floor');
    await r('save').tap();
    await room.waitForURL(u=>!u.search);
    const saved=rooms.latest(p,'design');
    assert.equal(saved.revision,2);
    assert.deepEqual(saved.plan,roomFromScan(source,0).plan);
    assert.equal(rooms.latest(p,'design',before.id).plan.name,'My first layout');
    assert.equal(capture.open(p,take.id).digest,take.digest);
    capture.review(p,take.id,{...note,id:randomUUID(),previous:note.id,decision:'hold'});
    assert.equal((await page.request.get(url)).status(),409);
    const stale=await page.request.post(url,{headers:{origin},form:{record:JSON.stringify(saved.plan),parent:saved.id}});
    assert.equal(stale.status(),409);
    assert.match((await stale.json()).error,/approval/);
    assert.equal(rooms.history(p,'design').length,2);
    assert.deepEqual(errors,[]);
  });

test('on a phone, inspect the scan, try a doorway and keep only the selected wall segments',
  {skip:!chrome,timeout:45000},async t=>{
    const {origin,base,p,store,page,errors,by}=await cameraDisplay(t,{width:375,height:812});
    await page.goto(origin+base);
    const el=k=>by('trace-'+k);
    const survey=by('survey');
    await by('trace').tap();
    await survey.waitFor();
    assert.equal(await el('pick').locator('option').count(),3);
    assert.equal(await survey.evaluate(el=>el.scrollWidth===el.clientWidth),true);
    assert.equal(await el('use').isDisabled(),true);
    await el('gap').selectOption('0.9');await el('at').fill('32');
    await el('keep').tap();
    await el('zoom').tap();
    assert.equal(await el('zoom').getAttribute('aria-pressed'),'true');
    await el('close').tap();
    assert.equal(await by('wall-total').textContent(),'');
    await by('trace').tap();
    assert.equal(await el('gap').inputValue(),'0');
    await el('gap').selectOption('0.9');await el('at').fill('32');
    await el('keep').tap();await el('next').tap();await el('back').tap();
    assert.equal(await el('at').inputValue(),'32');
    await el('use').tap();
    assert.match(await by('wall-total').textContent(),/2/);
    await by('undo').tap();
    assert.equal(await by('wall-total').textContent(),'');
    await by('trace').tap();
    await el('gap').selectOption('1.1');
    await el('keep').tap();await el('use').tap();
    await by('trace').tap();
    assert.equal(await el('pick').locator('option').count(),2);
    await el('close').tap();
    await by('submit').tap();await by('note').waitFor();
    const saved=store.captures.open(p,store.captures.list(p)[0].id);
    const [a,b]=saved.plan.walls;
    assert.equal(saved.plan.walls.length,2);
    assert.ok(Math.abs(Math.hypot(a[2]-b[0],a[3]-b[1])-1.1)<.002);
    assert.doesNotMatch(JSON.stringify(saved.plan),/support|trace|sample|votes/);
    assert.deepEqual(errors,[]);
  });

test('on a phone, link two floors at one mark and complete that lift in an offline copy',
  {skip:!chrome,timeout:65000},async t=>{
    const {origin,base,p,store,dir,page,errors,by}=await cameraDisplay(t,{width:375,height:812});
    await page.goto(origin+base);
    await page.waitForFunction(()=>!document.querySelector('[data-splats] [data-explore]')?.disabled);
    await by('storeys').locator('summary').tap();
    await by('destination').fill('2.8');
    await by('add-lift').tap();
    assert.match(await by('mark').innerText(),/Stop 2 · \+2.8 m/);
    await by('walls').locator('summary').tap();
    for(const n of [-1,1]){
      await by('wall-east').fill('0');
      await by('wall-north').fill(String(n));
      await by('wall-point').tap();
    }
    assert.match(await by('wall-floor').innerText(),/Editing \+2.8 m/);
    await by('stops').locator('button').first().tap();
    assert.ok(await by('wall-clear').isDisabled());
    await by('frame').fill('24');await by('explore').tap();
    assert.match(await by('status').innerText(),/lift to arrive/);
    await by('frame').fill('0');await by('explore').tap();
    const ride=by('ride').locator('button');
    await ride.filter({hasText:'+2.8'}).tap();
    await by('room-readout').filter({hasText:'+2.8 m'}).waitFor();
    await by('unmark').tap();
    await ride.filter({hasText:'+2.8'}).tap();
    await by('use-views').tap();
    assert.equal(await by('stops').locator('button').count(),2);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await by('submit').tap();await by('note').waitFor();
    const capture=store.captures,id=capture.list(p)[0].id;
    const saved=capture.open(p,id);
    assert.equal(saved.plan.stops[1].level,2.8);
    assert.deepEqual(saved.plan.walls,[[0,-1,0,1,2.8]]);
    capture.review(p,id,{id:randomUUID(),previous:'',digest:saved.digest,note:'Private detail',frame:'1',decision:'approve',checked:'yes'});
    await page.goto(origin+base+'/'+id);
    await page.waitForFunction(()=>!document.querySelector('[data-splats] [data-explore]')?.disabled);
    const form=by('trail');
    await form.locator('summary').tap();
    const [file]=await Promise.all([page.waitForEvent('download'),form.locator('[value=download]').tap()]);
    const output=join(dir,'storeys.html');
    await file.saveAs(output);
    const out=await page.context().browser().newPage({isMobile:true,hasTouch:true,viewport:{width:320,height:648},offline:true});
    out.setDefaultTimeout(6500);
    out.on('pageerror',e=>errors.push(e.message));
    out.on('request',r=>{if(!r.url().startsWith('file:'))errors.push('unexpected request')});
    const at=k=>out.locator('#'+k);
    await out.goto(pathToFileURL(output).href);
    await at('aim').filter({hasText:'Take lift'}).waitFor();
    assert.equal(await at('capture').isDisabled(),true);
    await at('aim').tap();
    await at('hint').filter({hasText:'View matched'}).waitFor();
    await at('capture').tap();
    assert.equal(await at('count').textContent(),'Route complete');
    assert.equal(await out.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
    await at('compare').tap();
    await at('seek').fill('24');
    await out.waitForFunction(()=>document.querySelector('#walk').disabled);
    await at('seek').fill('47');
    await at('walk').tap();
    assert.deepEqual(errors,[]);
  });

test('step out of a shot, draft a move, undo and rehearse a saved wall without moving the review note',
  {skip:!chrome,timeout:60000},async t=>{
    const {origin,base,p,store,page,errors,by}=await cameraDisplay(t,{width:375,height:812});
    await page.goto(origin+base);
    await page.waitForFunction(()=>!document.querySelector('[data-splats] [data-explore]')?.disabled);
    await by('title').fill('Private doorway');
    await by('frame').fill('127');
    await by('explore').tap();
    assert.equal(await by('return').innerText(),'Back to frame 127');
    const view=await by('stage').boundingBox();
    const x=view.x+view.width/2,y=view.y+view.height/2;
    await page.waitForFunction(()=>document.querySelector('[data-direction]').textContent.includes('°'));
    const heading=await by('direction').innerText();
    await page.mouse.move(x,y);await page.mouse.down();
    await page.mouse.move(x+55,y+12,{steps:4});await page.mouse.up();
    await page.waitForFunction(value=>document.querySelector('[data-direction]').textContent!==value,heading);
    await by('return').tap();
    assert.equal(await by('frame').inputValue(),'127');
    assert.equal(await by('undo').isDisabled(),true);
    assert.equal(await by('view').evaluate(c=>c.inert),false);
    await by('explore').tap();
    const dialog=by('on-foot');
    assert.equal(await dialog.evaluate(el=>el.clientWidth===el.scrollWidth),true);
    await page.waitForFunction(()=>document.querySelector('[data-room-readout]').textContent.includes('tilt'));
    const before=await by('room-readout').textContent();
    const pad=await by('pad').boundingBox();
    await page.mouse.move(pad.x+pad.width*.5,pad.y+pad.height*.18);
    await page.mouse.down();
    await page.waitForFunction(s=>document.querySelector('[data-room-readout]').textContent!==s,before);
    await page.mouse.up();
    await by('stage').press('i');
    await by('ahead').tap();
    await by('record').tap();
    await by('use-views').tap();
    assert.equal(await by('stops').locator('button').count(),2);
    assert.equal(await by('frame').getAttribute('max'),'47');
    assert.equal(await by('title').inputValue(),'Private doorway');
    await by('undo').tap();
    assert.equal(await by('frame').inputValue(),'127');
    assert.equal(await by('stops').locator('button').count(),4);
    assert.equal(store.captures.list(p).length,0);

    await by('walls').locator('summary').tap();
    await by('map').tap({position:{x:54,y:64}});
    await by('map').tap({position:{x:85,y:55}});
    assert.match(await by('wall-instruction').innerText(),/Wall 1/);
    await by('wall-pop').tap();
    for(const n of [-7,-4]){
      await by('wall-east').fill('1.427');
      await by('wall-north').fill(String(n));
      await by('wall-point').tap();
    }
    await by('walls').locator('summary').tap();
    await by('wall-hit').tap();
    const hit=await by('frame').inputValue();
    assert.ok(+hit>0&&+hit<96);
    await by('explore').tap();
    assert.match(await by('status').innerText(),/wall/);
    assert.equal(await dialog.isVisible(),false);
    await by('align').locator('summary').tap();
    await by('key=unit').fill('2');
    await by('key=unit').press('Tab');
    assert.equal(await by('wall-hit').isVisible(),false);
    await by('undo').tap();
    assert.equal(await by('frame').inputValue(),hit);
    await by('submit').tap();
    await by('note').waitFor();
    await by('wall-hit').waitFor();
    const id=store.captures.list(p)[0].id;
    const saved=store.captures.open(p,id);
    assert.deepEqual(saved.plan.walls,[[1.427,-7,1.427,-4]]);
    await by('frame').fill('127');
    const note=by('note').locator('[name=note]');
    await note.fill('Private detail');
    await by('frame').fill('150');
    await by('explore').tap();
    assert.equal(await by('record').count(),0);
    await page.waitForFunction(()=>document.querySelector('[data-room-readout]').textContent.includes('tilt'));
    const initial=await by('room-readout').textContent();
    await page.keyboard.down('w');
    await page.waitForFunction(s=>document.querySelector('[data-room-readout]').textContent!==s,initial);
    await page.keyboard.up('w');
    await by('reset').tap();
    await page.waitForFunction(s=>document.querySelector('[data-room-readout]').textContent===s,initial);
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    assert.equal(await by('frame').inputValue(),'150');
    assert.equal(await note.inputValue(),'Private detail');
    assert.equal(await by('anchor').innerText(),'Note on frame 127');
    assert.equal(store.captures.open(p,id).digest,saved.digest);
    const discussion=studioWorkReview(store,p,'splat.'+id);
    assert.match(discussion.question,new RegExp('first contact at frame '+hit));
    assert.doesNotMatch(discussion.question,/1\.427|Private detail|Private doorway/);
    assert.deepEqual(discussion.crew,['blender-camera-and-shots-specialist','controls-designer','gameplay-designer','playability-specialist']);
    await page.getByRole('link',{name:'Ask camera and gameplay'}).tap();
    await page.getByText(/first contact at frame/).first().waitFor();
    assert.deepEqual(errors,[]);
  });

test('WebGL draws an oriented ellipse, composites the nearer point last, and supports planning without WebGL',
  {skip:!chrome,timeout:30000},async t=>{
    const {origin,accessKey,base}=await host(t);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage();
    page.setDefaultTimeout(11000);
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+base);
    const [a,b,h,v,wall,legacyWall]=await page.evaluate(async()=>{
      const {viewer}=await import('/splats/renderer.mjs');
      const c=document.createElement('canvas');c.width=301;c.height=171;
      const picture=viewer(c);
      const gl=c.getContext('webgl2');
      const read=(dx=0,dy=0)=>{
        const bytes=new Uint8Array(4);
        gl.readPixels(150+dx,85+dy,1,1,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
        return [...bytes];
      };
      const pose={east:0,up:0,north:0,pitch:0,heading:0,fov:90};
      const red=[0,0,-1,.75,.1,0,0,1,0,.008,0,0,0,0,.1,0];
      const green=[0,0,-3,1,.25,0,0,0,0,.02,0,1,0,0,.2,0];
      picture.use(new Float32Array([...red,...green]));picture.draw(pose);
      const a=read();
      picture.use(new Float32Array([...green,...red]));picture.draw(pose);
      const b=read(),h=read(14,0),v=read(0,14);
      const interior=new Float32Array(16*36000);
      interior.set([0,0,-2,1,.86,0,0,1,0,.76,0,1,0,0,.02,1]);
      for(let i=1;i<36000;i++)interior.set([.7,0,-1,.2,.001,0,0,0,0,.001,0,0,0,0,.001,0],i*16);
      picture.use(interior);picture.draw(pose);
      const wall=read(-45,0);
      picture.dispose();
      const old=viewer(c,1);old.use(interior);old.draw(pose);
      const legacy=read(-45,0);
      old.dispose();
      return [a,b,h,v,wall,legacy];
    });
    assert.deepEqual(a,b);
    assert.ok(legacyWall[0]<55,'a saved original pass preserves its previous footprint limit');
    assert.ok(wall[0]>170&&wall[1]>170,'the broad wall is still present away from its centre');
    assert.ok(a[0]>175&&a[1]>50&&a[1]<76);
    assert.ok(h[0]>90&&v[0]<12);
    await page.addInitScript(()=>{
      const context=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(k,...args){return k==='webgl2'?null:context.call(this,k,...args);};
    });
    await page.reload();
    await page.getByText('Map only').waitFor();
    assert.equal(await page.locator('[data-splats] [data-play]').isDisabled(),true);
    await page.locator('[data-splats] [data-submit]').click();
    await page.getByText('Map only').waitFor();
    await page.locator('[data-splats] [data-checked]').check();
    assert.equal(await page.getByRole('button',{name:'Approve picture'}).isDisabled(),true);
  });

test('a dense camera pass submits rows together, keeps depth ties across rows and ignores stale slots',
  {skip:!chrome,timeout:45000},async t=>{
    const {origin,accessKey,base}=await host(t);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage();
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+base);
    const rows=await page.evaluate(async maximum=>{
      const {viewer}=await import('/splats/renderer.mjs');
      const canvas=document.createElement('canvas');
      canvas.width=101;canvas.height=91;
      const camera=viewer(canvas,3),gl=canvas.getContext('webgl2');
      const read=new Uint8Array(4),rows=[];
      let issued=0;
      for(const method of ['drawArraysInstanced','drawElementsInstanced']){
        const draw=gl[method].bind(gl);
        gl[method]=(...args)=>{issued+=args.at(-1);return draw(...args);};
      }
      const pose={east:0,up:0,north:0,pitch:0,heading:0,fov:60};
      for(const n of [2,1023,1024,1025,65537,maximum,3]){
        const points=new Float32Array(16*n),values=new Float32Array(12*n);
        // Equal depth. Only the first and last have visible colour. Drawing
        // any unused slot as point zero paints over the final blue layer.
        for(let i=0;i<n;i++)points[i*16+2]=-2;
        const dot=[0,0,-2,.5,.2,0,0,0,0,.2,0,0,0,0,.1,0];
        points.set(dot);points.set(dot,(n-1)*16);
        values[0]=1;values[(n-1)*12+2]=1;
        camera.use(points,{degree:1,axes:[1,0,0,0,1,0,0,0,1],values});
        for(const heading of [0,180,0]){
          issued=0;
          camera.draw({...pose,heading});
          gl.readPixels(50,45,1,1,gl.RGBA,gl.UNSIGNED_BYTE,read);
          rows.push({n,heading,issued,pixel:[...read],bytes:camera.payloadBytes?.()});
        }
      }
      camera.dispose();
      return rows;
    },drawLimit);
    const [red,green,blue]=rows[0].pixel;
    assert.ok(red>58&&red<74&&green<8&&blue>120&&blue<144);
    for(const {n,heading,issued,pixel,bytes} of rows){
      assert.deepEqual(pixel,rows[heading?1:0].pixel,'camera '+heading+'° with '+n+' points');
      if(heading){
        assert.ok(pixel[2]<25);
        assert.equal(issued,0);
      }else{
        assert.ok(issued>0&&issued<=Math.ceil(n/1024),'submitted '+issued+' groups for '+n+' points');
        const points=Math.ceil(n/256)*16384,colors=Math.ceil(n/256)*12288;
        assert.ok(bytes>=points+colors+n*4&&bytes<=points+colors+n*4+16384);
      }
    }
  });

test('facing a model uses nearby directions and ignores the eye plane and invisible points',async()=>{
  const {towardModel}=await import('../src/splats/renderer.mjs');
  const pose={east:3,north:1,up:2,heading:130,pitch:-40,fov:50};
  const data=new Float32Array(16*10);
  const put=(i,x,y,z,alpha=1)=>data.set([x,y,z,alpha],i*16);
  put(0,3,2,-1);put(1,3,2,-1.02);put(2,-10,2,0,0);
  assert.equal(towardModel(data,pose),null);
  put(3,3.01,2,-4);put(4,2.98,2,-4);put(5,-7,2,-1);
  const view=towardModel(data,pose);
  assert.ok(view.heading<1||view.heading>359);
  assert.ok(Math.abs(view.pitch)<1);
  assert.deepEqual(Object.keys(view).sort(),['heading','pitch']);
  for(let i=6;i<10;i++)put(i,3,22,-1);
  assert.equal(towardModel(data,pose).pitch,85);
  assert.deepEqual(pose,{east:3,north:1,up:2,heading:130,pitch:-40,fov:50});
});
