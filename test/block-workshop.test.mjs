import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {observatory} from '../src/rooms/practice.mjs';
import {layout,empty,addRoom,addOpening,addProp} from '../src/rooms/plan.mjs';
import {exportPlan} from '../src/rooms/transfer.mjs';
import {buildIsland} from '../src/blocks/island.mjs';
import {Volume,chunkSize,hits,edit,restore,snapshot} from '../src/blocks/volume.mjs';
import {surface} from '../src/blocks/surface.mjs';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

function mesh(world,previous=new Map()){
  for(const key of world.takeDirty()){
    const result=surface(world,key);
    if(result.count)previous.set(key,result);else previous.delete(key);
  }
  return previous;
}
const describe=meshes=>[...meshes].sort(([a],[b])=>a-b).map(([key,g])=>
  [key,g.count,digest(g.position),digest(g.normal),digest(g.color)]);

test('a boundary edit exposes adjacent geometry, retains corner shading and survives a reload',()=>{
  const s=chunkSize,w=new Volume(2*s,2*s,2*s);
  w.set(s-1,s-1,s-1,1);w.set(s,s-1,s-1,1);
  const meshes=mesh(w);
  assert.equal([...meshes.values()].reduce((sum,m)=>sum+m.count,0),10);
  w.set(s-1,s-1,s-1,0);
  assert.equal(w.get(s-1,s-1,s-1),0);
  mesh(w,meshes);
  assert.equal(meshes.size,1);
  assert.equal([...meshes.values()][0].count,6);
  for(let x=s-1;x<=s;x++)for(let y=s-1;y<=s;y++)for(let z=s-1;z<=s;z++)
    w.set(x,y,z,3);
  mesh(w,meshes);
  assert.equal(meshes.size,8);
  assert.equal([...meshes.values()].reduce((sum,m)=>sum+m.count,0),24);
  const saved=snapshot(w),result=restore(saved);
  assert.deepEqual(describe(mesh(result)),describe(meshes));
  assert.deepEqual(snapshot(result),saved);
  assert.equal(w.get(-1,0,0),0);
  assert.throws(()=>restore({...saved,size:[-1,2,3]}));
  assert.throws(()=>restore({...saved,size:[9000,9000,9000]}));
  assert.throws(()=>restore({...saved,runs:[1,3,0,2]}));
  assert.throws(()=>restore({...saved,runs:[w.data.length,9999]}));
  assert.throws(()=>restore({...saved,runs:[w.data.length+1,1]}));
});

test('cut and build from the same hit and step through the new opening',()=>{
  const w=new Volume(16,16,16);
  for(let x=3;x<=12;x++)for(let y=1;y<11;y++)w.set(x,y,4,3);
  const aim=()=>hits(w,[7.5,6.5,20],[0,0,-1]);
  const first=aim();
  assert.deepEqual(first.cell,[7,6,4]);assert.deepEqual(first.normal,[0,0,1]);
  assert.equal(hits(w,[7,6,20],[0,0,1]),null);
  const before=snapshot(w);
  const cut=edit(w,first,'cut',1,0);
  assert.equal(cut.length,1);
  assert.equal(aim(),null);
  assert.deepEqual(hits(w,[7.5,6.5,4.5],[-1,0,0]).cell,[6,6,4]);
  edit(w,hits(w,[7.5,6.5,4.5],[-1,0,0]),'add',3,0);
  assert.deepEqual(snapshot(w),before);
});

test('the room becomes a clipped island with an open door and two camera heights',()=>{
  const room=empty();
  addRoom(room,[-4,-3],[4,3]);
  const door=addOpening(room,'w1',4,'door');
  door.width=1.8;door.height=2.6;
  const {world,cell,origin}=buildIsland(exportPlan(room));
  function block(east,height,north){
    return [east,height,-north].map((v,i)=>Math.floor((v-origin[i])/cell));
  }
  const value=(...p)=>world.get(...block(...p));
  assert.equal(value(0,1.6,-3),0);
  assert.ok(value(1.7,1.6,-3));
  assert.ok(value(0,2.85,-3));
  assert.ok(value(2,-.05,0));
  assert.equal(value(0,2,0),0);
  assert.equal(value(0,3.5,0),0);
  assert.ok(world.data.length<=128*96*128);
  const rebuilt=buildIsland(exportPlan(room));
  assert.equal(digest(rebuilt.world.data),digest(world.data));
});

test('a furnished room can take a mass edit without any hidden chunk disagreeing',()=>{
  const plan=layout(observatory());
  plan.name=plan.source='secret';
  const {world,origin,cell}=buildIsland(exportPlan(plan));
  const before=mesh(world),saved=snapshot(world);
  assert.ok(before.size>2&&origin.every(Number.isFinite)&&cell>0);
  assert.ok(!JSON.stringify(saved).includes('secret'));
  const [nx,ny,nz]=saved.size;
  const hit={cell:[nx>>1,Math.floor(-origin[1]/cell)+3,nz>>1],normal:[0,1,0]};
  const changes=edit(world,hit,'cut',0,11);
  assert.ok(changes.length>500);
  mesh(world,before);
  const compare=mesh(restore(snapshot(world)));
  assert.deepEqual(describe(before),describe(compare));
  for(const [index,color] of changes)world.put(index,color);
  assert.deepEqual(snapshot(world),saved);
  assert.ok(ny>8);
});

import {VOXLoader} from 'three/addons/loaders/VOXLoader.js';
import {palette} from '../src/blocks/palette.mjs';
import {vox} from '../src/blocks/vox.mjs';

test('a third-party VOX reader recovers east, north, up, palette and the edited cells',()=>{
  const v=new Volume(13,11,19);
  assert.throws(()=>vox(v));
  v.set(1,2,3,4);v.set(12,9,17,1);
  const [chunk]=new VOXLoader().parse(vox(v).buffer).chunks;
  assert.deepEqual([chunk.size.x,chunk.size.y,chunk.size.z],[13,19,11]);
  assert.deepEqual(Array.from(chunk.data),[1,15,2,4,12,1,9,1]);
  const color=palette[4];
  assert.equal(chunk.palette[4]&255,color>>16);
  assert.equal((chunk.palette[4]>>8)&255,(color>>8)&255);
  assert.equal((chunk.palette[4]>>16)&255,color&255);
});

import {walker} from '../src/blocks/walker.mjs';

test('a walker stops at a wall, passes a new opening, turns and stops again after undo',()=>{
  const w=new Volume(32,36,40);
  for(let x=0;x<w.nx;x++)for(let z=0;z<w.nz;z++)w.set(x,11,z,1);
  for(let x=0;x<w.nx;x++)for(let y=12;y<=29;y++)w.set(x,y,21,2);
  const body=walker(w,.2),pose=body.spawn();
  assert.ok(pose.feet[2]>22);
  const forward=()=>{for(let i=0;i<14;i++)body.move(pose,1,0,.05);};
  forward();assert.ok(pose.feet[2]>=23);
  const cut=edit(w,{cell:[16,17,21],normal:[0,0,1]},'cut',1,7,true);
  assert.equal(w.get(16,11,21),1);
  forward();assert.ok(pose.feet[2]<20);
  assert.ok(pose.feet[1]>18);
  for(const [i,v]of cut)w.put(i,v);
  pose.yaw=Math.PI;forward();assert.ok(pose.feet[2]<21);
  const before=pose.feet.slice();
  edit(w,{cell:[16,17,19],normal:[0,0,1]},'add',6,4);
  assert.equal(body.valid(pose),false);
  assert.deepEqual(pose.feet,before);
});

import {captures,compareReports} from '../src/rooms/frame-budget.mjs';

test('the shot checker can read six local passes and quarantines incomparable capture columns',()=>{
  const trials=['full','nearby'].map(strategy=>({strategy,samples:['Idle','Moving cuts','Mass cut']
    .map((label,i)=>({label,intervalsMs:Array(i===1?36:30).fill(14)}))}));
  const pack={format:'gamebrain.blocks.frames.v1',version:1,width:640,height:480,trials};
  const all=captures(JSON.stringify(pack));
  assert.equal(all.length,6);
  assert.match(all[4].label,/Nearby.*Moving cuts/);
  assert.throws(()=>compareReports(all[0],all[5]),/same block exercise/);
  assert.throws(()=>captures(JSON.stringify({...pack,height:-1})));
  trials[1].samples[2].label='other labels';
  assert.throws(()=>captures(JSON.stringify(pack)));
});
