import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdir,mkdtemp,readdir,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStudio} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {studio} from './fixtures/scene-studio.mjs';

const bytes=Buffer.from('synthetic clip bytes for storage only');
const fields={
  digest:createHash('sha256').update(bytes).digest('hex'),
  proof:randomUUID(),movie:bytes.toString('base64'),width:100,height:60,fps:24,frames:3,first:23,mark:24,roi:[12,20,12,12],
  points:[null,{x:18,y:26,confidence:.92},{x:42,y:22,confidence:.93}]
};
const origin={kind:'cut',id:randomUUID(),stamp:randomUUID(),sound:'mix'};
const copy={prompt:'Find a light.',found:'The gate opens.',missed:'The ferry leaves.'};
const keep=(overrides={})=>JSON.stringify({proof:fields.proof,title:'Midnight passage',copy,path:[[10,15,'pin'],false,null],...overrides});
async function temporary(t){
  const dir=await mkdtemp(join(tmpdir(),'gb-detail-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  return dir;
}

test('stored details require exact media, a session, an active project pin and honest positions even when the renderer is off',async t=>{
  const dir=await temporary(t),files=createLibraryFiles({storageDirectory:dir});
  const {send,p,other,store:{library}}=await studio(t,{libraryFiles:files});
  const details=library.playable;
  const save=(body,check=()=>{})=>details.start(files,p,origin,fields,body,check);
  await assert.rejects(save(keep({proof:'earlier'})),/changed/);
  await assert.rejects(save(keep(),()=>{throw Error('signed out')}),/signed out/);
  assert.deepEqual(await readdir(dir),[]);
  const original=await save(keep());
  const retry=await save(keep());
  assert.deepEqual(retry,original);
  assert.deepEqual(await readdir(dir),[original.versionId]);
  const base='/studio/projects/'+p+'/content/details',url=base+'/'+original.id,edit=url+'/edit';
  assert.equal((await send(edit,{keep:keep()},false)).status,401);
  assert.equal((await send(edit.replace(p,other))).status,404);
  assert.doesNotMatch(await (await send(base.replace(p,other))).text(),/Midnight passage/);
  const res=await send(edit);
  assert.equal(res.status,200);
  assert.match(res.headers.get('cache-control'),/no-store/);
  const read=await res.json();
  assert.equal(read.movie,fields.movie);
  assert.deepEqual(read.points,fields.points);
  assert.deepEqual(read.path,JSON.parse(keep()).path);
  assert.deepEqual(read.copy,copy);
  for(const overrides of [
    {span:[-1,0]},{span:[2,2]},{span:[0,3]},{span:[2,1]},{span:[.5,1]},{span:null},{span:'1'},{span:[1,2,3]},
    {title:''},{title:'a\u0000b'},{copy:{...copy,missed:' '}},{path:[false]},{path:[null,null,null]},
    {path:[[2,58,'match'],false,null]},{path:[{x:0,y:0,confidence:1},null,null]},
    {path:[[100,3,'pin'],false,null]},{path:[null,[5,-1,'bridge'],false]}
  ])assert.equal((await send(edit,{keep:keep(overrides)})).status,400);
  assert.equal((await send(edit,{keep:keep({proof:'wrong clip'})})).status,409);
  const revise=async title=>(await send(edit,{keep:keep({title})})).json();
  assert.equal((await revise('Midnight passage')).id,original.id);
  const v2=await revise('Wait on shore');
  assert.equal(v2.version,2);
  assert.equal((await revise('Wait on shore')).id,v2.id);
  const v3=await revise('Call the pilot');
  assert.equal(v3.version,3);
  assert.equal(details.open(p,v3.id).parent,original.id);
  assert.equal(details.list(p).length,1);
  assert.deepEqual(await readdir(dir),[original.versionId]);
  const {media}=details.source(p,original.id);
  library.unpin(p,media.id);
  assert.equal((await send(edit)).status,409);
  assert.equal((await send(edit,{keep:keep()})).status,409);
  assert.match(await (await send(url)).text(),/pin it to this project/);
  library.pin(p,media.asset_id,media.id);
  await writeFile(join(dir,media.id),Buffer.alloc(bytes.length));
  assert.equal((await send(edit)).status,409);
  assert.equal((await send(edit,{keep:keep()})).status,409);
  assert.equal(details.list(p,details.open(p,v2.id).detail_id).length,3);
});

test('a populated schema 258 upgrades and a relocated backup reopens both edits and the single original clip',async t=>{
  const dir=await temporary(t),root=join(dir,'studio'),archive=join(dir,'archive'),backup=join(dir,'other');
  await mkdir(root);
  const path=join(root,'studio.sqlite'),db=openStudio(path);
  const p=db.createProject({title:'Night harbor',creator:'A creator',media:'content',description:'Private rehearsal.'});
  db.close();
  const before=new DatabaseSync(path);
  try{before.exec('DROP TABLE detail_window; DROP TABLE detail_edit; DROP TABLE playable_detail; PRAGMA user_version=258;')}
  finally{before.close()}
  const upgraded=openStudio(path);
  let v1,v2;
  try{
    const files=createLibraryFiles({storageDirectory:join(root,'library')});
    assert.equal(upgraded.project(p).title,'Night harbor');
    const details=upgraded.library.playable;
    v1=await details.start(files,p,origin,fields,keep(),()=>{});
    v2=details.revise(p,v1.id,keep({copy:{...copy,missed:'You wake the pilot.'}}));
  }finally{upgraded.close()}
  // Simulate a populated 259, including a hand correction on the first frame.
  const prior=new DatabaseSync(path);
  try{prior.exec('DROP TABLE detail_window; PRAGMA user_version=259;')}
  finally{prior.close()}
  const again=openStudio(path);
  let timed;
  try{
    const details=again.library.playable;
    assert.equal(details.source(p,v1.id).span,undefined);
    const narrow=()=>details.revise(p,v1.id,keep({span:[1,1]}));
    timed=narrow();
    assert.equal(narrow().id,timed.id);
    assert.equal(timed.version,3);
    assert.equal(details.revise(p,timed.id,keep({span:[1,1]})).id,timed.id);
  }finally{again.close()}
  const studio260=new DatabaseSync(path);
  try{studio260.exec('DROP TABLE reframe_take; DROP TABLE reframe_source; PRAGMA user_version=260;')}
  finally{studio260.close()}
  const current=openStudio(path);
  let camera;
  try{
    const files=createLibraryFiles({storageDirectory:join(root,'library')});
    const {media,track}=current.library.playable.source(p,timed.id);
    const {reframes}=current.library;
    const base=await reframes.start(files,p,{kind:'detail',id:timed.id},track,take(),()=>{},media);
    camera=reframes.revise(p,base.id,take({zoom:130}),()=>{});
    assert.equal(base.versionId,v1.versionId);
    assert.deepEqual(await readdir(join(root,'library')),[v1.versionId]);
  }finally{current.close()}
  await backupStudio(root,archive);
  await restoreStudioBackup(archive,backup);
  const moved=openStudio(join(backup,'studio.sqlite'));
  try{
    const details=moved.library.playable;
    const {media,track,row,path:restored}=details.source(p,v2.id);
    assert.equal(media.id,v1.versionId);
    assert.equal(row.parent,v1.id);
    assert.equal(row.copy.missed,'You wake the pilot.');
    assert.equal(details.open(p,v1.id).copy.missed,copy.missed);
    assert.deepEqual(track.points,fields.points);
    assert.deepEqual(restored,JSON.parse(keep()).path);
    const later=details.source(p,timed.id);
    const shot=moved.library.reframes.source(p,camera.id);
    assert.equal(shot.media.id,media.id);
    assert.equal(shot.settings.zoom,130);
    assert.equal(shot.row.from_version,1);
    assert.deepEqual(shot.settings.path,restored);
    assert.deepEqual(later.span,[1,1]);
    assert.deepEqual(later.path,[null,false,null]);
    assert.deepEqual(later.positions,restored);
    const full=details.revise(p,timed.id,keep({span:[0,2]}));
    assert.equal(full.version,4);
    assert.deepEqual(details.source(p,full.id).path,restored);
    assert.deepEqual(details.source(p,timed.id).path,[null,false,null]);
    assert.deepEqual(await readFile(join(backup,'library',media.id)),bytes);
    await createLibraryFiles({storageDirectory:join(backup,'library')}).verify(media);
  }finally{moved.close()}
});

const take=changes=>JSON.stringify({proof:fields.proof,title:'Over the rail',path:[[10,15,'pin'],false,null],
  ratio:'square',camera:'keys',zoom:115,sound:'silent',anchor:2,...changes});

test('saved camera takes share a verified clip, respect the project pin and reopen without render tools',async t=>{
  const dir=await temporary(t),files=createLibraryFiles({storageDirectory:dir});
  const {send,p,other,store:{library}}=await studio(t,{libraryFiles:files});
  const saved=library.reframes;
  const start=(value,check=()=>{})=>saved.start(files,p,origin,fields,value,check);
  await assert.rejects(start(take({proof:'earlier'})),/changed/);
  await assert.rejects(start(take({anchor:14})),/camera/);
  await assert.rejects(start(take(),()=>{throw Error('expired')}),/expired/);
  assert.deepEqual(await readdir(dir),[]);
  const a=await start(take());
  assert.deepEqual(await start(take()),a);
  assert.deepEqual(await readdir(dir),[a.versionId]);
  const desk='/studio/projects/'+p+'/content/reframe',url=desk+'/'+a.id;
  assert.equal((await send(url+'/edit',undefined,false)).status,401);
  assert.equal((await send(url.replace(p,other))).status,404);
  assert.equal((await send(url.replace(p,other),{take:take()})).status,404);
  assert.doesNotMatch(await (await send(desk.replace(p,other))).text(),/Over the rail/);
  assert.match(await (await send(desk)).text(),/Over the rail/);
  const editor=await (await send(url)).text();
  assert.match(editor,/can still edit/);
  assert.match(editor,/data-rf-make disabled hidden/);
  const data=await (await send(url+'/edit')).json();
  assert.deepEqual(data.path,[[10,15,'pin'],false,null]);
  assert.equal(data.settings.zoom,115);
  assert.equal(data.movie,fields.movie);
  assert.equal((await send(url,{render:take()})).status,409);
  assert.equal((await send(url,{take:take(),render:take()})).status,400);
  assert.equal((await send(url,{take:take({pin:'surprise'})})).status,400);
  const save=value=>send(url,{take:value});
  assert.equal((await (await save(take())).json()).link,url);
  const update=take({zoom:150,title:'Low sun'});
  const b=await (await save(update)).json();
  assert.equal(b.version,2);
  assert.deepEqual(await (await save(update)).json(),b);
  const c=await (await save(take({ratio:'wide'}))).json();
  assert.equal(c.version,3);
  assert.equal(saved.source(p,c.link.split('/').at(-1)).row.parent,a.id);
  assert.deepEqual(await readdir(dir),[a.versionId]);
  const {media}=saved.source(p,a.id);
  library.unpin(p,media.id);
  assert.equal((await send(url+'/edit')).status,409);
  assert.equal((await save(take())).status,409);
  assert.match(await (await send(url)).text(),/exact version of the camera source/);
  library.pin(p,media.asset_id,media.id);
  await writeFile(join(dir,media.id),Buffer.alloc(bytes.length));
  assert.equal((await save(take())).status,409);
  assert.equal((await send(url+'/edit')).status,409);
  assert.equal(saved.list(p,saved.open(p,a.id).source_id).length,3);
});
