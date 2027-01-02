import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID as uuid} from 'node:crypto';
import {buffer} from 'node:stream/consumers';
import {mkdir,mkdtemp,realpath,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import yauzl from 'yauzl';
import {openStudio} from '../../src/studio-store.mjs';
import {createStudioServer} from '../../src/studio-server.mjs';
import {borrowedHour,tideMarks} from '../../src/story-lab/borrowed-hour.mjs';
import {rubric} from '../../src/story-lab/scene.mjs';

export async function studio(t,options={},database=':memory:'){
  const store=openStudio(database),key=uuid();
  const server=createStudioServer({store,accessKey:key,runner:{},...(typeof options==='function'?options(store):options)}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    const done=once(server,'close');
    server.close();
    server.closeAllConnections();
    await done;
    store.close();
  });
  const origin='http://127.0.0.1:'+server.address().port;
  const project=title=>store.createProject({title,creator:'Private author',media:'content',description:'Secret ending.'});
  const p=project('Private book'),other=project('Wrong project'),lab=store.storyLab;
  const base='/studio/projects/'+p+'/story-lab';
  let cookie='';
  const send=(path,fields,auth=true,from=origin)=>fetch(origin+path,{headers:{Origin:from,Cookie:auth?cookie:''},redirect:'manual',
    ...(fields?{method:'POST',body:new URLSearchParams(fields)}:{})});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  function save(scene=borrowedHour,where=tideMarks,parent=null){
    return lab.save(p,{id:uuid(),parent,scene,fact:null},where);
  }
  function approve(take){
    const id=uuid();
    lab.review(p,take.id,{id,prior:null,decision:'approve',note:'Hidden author notes.',
      answers:Object.fromEntries(Object.keys(rubric).map(k=>[k,'holds']))});
    return id;
  }
  return {p,other,lab,store,base,send,save,approve,origin,accessKey:key};
}

export async function unpack(response,engine='godot',linked=false){
  assert.equal(response.status,200);
  assert.equal(response.headers.get('content-type'),'application/zip');
  assert.equal(response.headers.get('cache-control'),'no-store');
  const name=response.headers.get('content-disposition');
  const result=/^attachment; filename="(story|paths)-(godot|three|unity|unreal|blender)-v\d+\.zip"$/u.exec(name);
  assert.deepEqual(result?.slice(1),[linked?'paths':'story',engine]);
  const nested={
    unreal:/^(?:project\/(?:(?:Config|Build\/GameBrain\/Input|Content\/(?:Python|GameBrainData)|Source(?:\/GameBrainStory)?)\/)?)?[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.[a-z]+$/u,
    three:/^(?:project\/(?:(?:public|runtime)\/)?)?[a-zA-Z0-9_-]+\.[a-z]+$/u,
    unity:/^(?:project\/(?:(?:Packages|ProjectSettings|Assets\/GameBrain(?:\/(?:Runtime|Editor|SceneData|Tests))?)\/)?)?[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.[a-z]+$/u
  };
  return unzip(response,nested[engine]??/^[a-zA-Z0-9_-]+\.[a-z]+$/u);
}

export async function unzip(result,allowed){
  const zip=await yauzl.fromBufferPromise(Buffer.from(await result.arrayBuffer()),{strictFileNames:true});
  const files={};
  try{
    for await(const entry of zip.eachEntry()){
      const name=entry.fileName;
      assert.match(name,allowed);
      assert.ok(!Object.hasOwn(files,name));
      files[name]=await buffer(await zip.openReadStreamPromise(entry));
    }
  }finally{zip.close()}
  return files;
}

// Use only the paths accepted by unpack above. Never extract an external ZIP.
export async function extract(t,files){
  const root=await realpath(await mkdtemp(join(tmpdir(),'gb-editor-scene-')));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  for(const [name,body] of Object.entries(files)){
    const target=join(root,name);
    await mkdir(dirname(target),{recursive:true});
    await writeFile(target,body,{flag:'wx'});
  }
  return {root,workspace:join(root,'project')};
}
