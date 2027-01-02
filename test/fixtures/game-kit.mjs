import assert from 'node:assert/strict';
import {buffer} from 'node:stream/consumers';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import yauzl from 'yauzl';

export async function gameKit(source){
  if(typeof source!=='string'){
    assert.equal(source.status,200);
    assert.equal(source.headers.get('content-type'),'application/zip');
  }
  const bytes=typeof source==='string'?await readFile(source):Buffer.from(await source.arrayBuffer());
  const zip=await yauzl.fromBufferPromise(bytes,{strictFileNames:true});
  const files=Object.create(null);
  try{
    for await(const entry of zip.eachEntry()){
      assert.ok(!Object.hasOwn(files,entry.fileName));
      files[entry.fileName]=await buffer(await zip.openReadStreamPromise(entry));
    }
  }finally{zip.close();}
  for(const name of ['godot/project.godot','godot/gamebrain-godot.json','godot/export_presets.cfg','godot/Ready.gd','godot/smoke.gd','index.html','README.md'])assert.ok(files[name]?.length,name);
  return files;
}

// All bytes come from our local generated kit. Never run an uploaded project.
export async function launchGame(files){
  const godot=process.env.GAMEBRAIN_TEST_GODOT;
  if(!godot)return;
  const dir=await mkdtemp(join(tmpdir(),'gb-first-engine-'));
  try{
    for(const [name,body] of Object.entries(files))if(name.startsWith('godot/')){
      assert.match(name,/^godot\/[a-z0-9_-]+\.[a-z0-9]+$/iu);
      await writeFile(join(dir,name.slice(6)),body);
    }
    const run=async args=>{
      const {stdout,stderr}=await promisify(execFile)(godot,['--headless','--path',dir,...args],{windowsHide:true,timeout:25000});
      assert.doesNotMatch(stdout+stderr,/SCRIPT ERROR|ERROR:|Parse Error/);
      return stdout;
    };
    if(Object.keys(files).some(name=>/\.(?:glb|png)$/iu.test(name)))await run(['--import']);
    const {smokeScript,startupMarker}=JSON.parse(files['godot/gamebrain-godot.json']);
    assert.match(await run(['--script',smokeScript,'--quit-after','30']),/Starter game source opened/);
    assert.ok((await run(['--quit-after','5'])).split(/\r?\n/u).includes(startupMarker));
  }finally{await rm(dir,{recursive:true,force:true,maxRetries:3});}
}
