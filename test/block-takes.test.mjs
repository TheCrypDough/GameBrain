import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {observatory} from '../src/rooms/practice.mjs';
import {exportPlan} from '../src/rooms/transfer.mjs';
import {buildIsland} from '../src/blocks/island.mjs';
import {snapshot} from '../src/blocks/volume.mjs';
import {blockFilm,blockStamp} from '../src/blocks/film.mjs';

function project(store,media='film'){
  return store.createProject({media,title:'Private set',creator:'Studio',description:'A rehearsal'});
}
function testSet(store){
  const p=project(store);
  const plan=observatory();plan.name='Private name';plan.source='Private source';
  const parent=store.library.places.rooms.save(p,'design','',JSON.stringify(plan));
  const base=buildIsland(exportPlan(plan));
  const {world}=base;
  world.set(20,13,40,21);
  const request={blocks:snapshot(world),light:'warm',score:true,camera:{yaw:2.5,tilt:.65,scale:1},test:null};
  return {p,parent,request};
}

test('a take survives a schema upgrade, retries, a new layout and a relocated reopen',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-block-save-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:4}));
  const filename=join(dir,'studio.sqlite');
  const before=openStudio(filename);
  let fixture;
  try{fixture=testSet(before);}finally{before.close();}
  const {p,parent,request}=fixture;
  const db=new DatabaseSync(filename);
  db.exec('DROP TABLE block_movie; DROP TABLE block_take; PRAGMA user_version=144;');
  db.close();
  assert.ok(studioSchemaVersion>=145);
  const store=openStudio(filename);
  let saved;
  try{
    const other=project(store,'game');
    saved=await store.blocks.save(p,'design',parent.id,request);
    assert.equal(saved.version,1);
    assert.equal((await store.blocks.save(p,'design',parent.id,request)).id,saved.id);
    assert.throws(()=>store.blocks.open(other,saved.id),/project/);
    await assert.rejects(store.blocks.save(other,'design',parent.id,request));
    assert.throws(()=>store.blocks.open(p,saved.id,randomUUID()));
    assert.equal(store.blocks.history(other,'design').length,0);
    assert.equal((await store.blocks.save(p,'design',parent.id,{...request,score:false})).version,2);
    const rooms=store.library.places.rooms;
    rooms.save(p,'design',parent.id,JSON.stringify({...parent.plan,name:'A new study'}));
    assert.equal(store.blocks.open(p,saved.id).layout,1);
    assert.equal(store.blocks.history(p,'design').length,2);
    const packet=studioWorkReview(store,p,'blocks.'+saved.id);
    assert.deepEqual(packet.crew.slice(0,2),['voxel-specialist','terrain-generation-specialist']);
    assert.doesNotMatch(packet.question,/Private name|Private source|yaw|runs/);
    assert.ok(packet.link.includes(saved.id));
    assert.equal(packet.version,saved.version);
    const plan=blockFilm(saved.record);
    assert.equal(plan.frames,240);
    assert.equal(plan.fps,24);
    assert.notEqual(blockStamp(plan),blockStamp({...plan,score:false}));
  }finally{store.close();}
  const moved=join(dir,'second.sqlite');
  await (await import('node:fs/promises')).copyFile(filename,moved);
  const other=openStudio(moved);
  try{assert.deepEqual(other.blocks.open(p,saved.id),saved);}finally{other.close();}
});

test('discard file labels and reported averages, recompute from samples, refuse foreign shapes and unrelated proofs',async t=>{
  const store=openStudio(':memory:');t.after(()=>store.close());
  const {p,parent,request}=testSet(store);
  const commit=patch=>store.blocks.save(p,'design',parent.id,{...request,...patch});
  for(const invalid of [
    {score:1},{light:'later'},{blocks:{size:[16,16,16],runs:[4096,1]}},
    {blocks:{size:[90,47,117],runs:[90*47*117,0]}},
    {camera:{yaw:0,tilt:2,scale:1}},{camera:{yaw:0,tilt:.1,scale:0}},
    {test:{version:1}},{blocks:{...request.blocks,runs:[Number.MAX_SAFE_INTEGER,1]}}
  ])await assert.rejects(commit(invalid));
  const test={format:'gamebrain.blocks.frames.v1',version:1,first:'full',width:640,height:480,
    lighting:'warm',target:60,size:request.blocks.size,differentPixels:0,secret:'host-private',
    trials:['full','nearby'].map(strategy=>({strategy,samples:['Idle','Moving cuts','Mass cut'].map(
      (label,i)=>({label,intervalsMs:Array(i===1?36:30).fill(12),report:{p95:345678},removed:999999}))}))};
  await assert.rejects(commit({test:{...test,lighting:'cool'}}));
  const entry=await commit({test});
  assert.equal(entry.record.test.trials[0].samples[0].report.p95,12);
  assert.doesNotMatch(JSON.stringify(entry),/host-private|345678|999999/);
  assert.match(studioWorkReview(store,p,'blocks.'+entry.id).question,/12.0 ms/);
  assert.equal((await commit({test:entry.record.test})).id,entry.id);
});
