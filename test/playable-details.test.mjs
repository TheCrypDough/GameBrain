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
  try{before.exec('DROP TABLE detail_edit; DROP TABLE playable_detail; PRAGMA user_version=258;')}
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
    assert.deepEqual(await readFile(join(backup,'library',media.id)),bytes);
    await createLibraryFiles({storageDirectory:join(backup,'library')}).verify(media);
  }finally{moved.close()}
});
