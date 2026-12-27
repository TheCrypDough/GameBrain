import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID as uuid} from 'node:crypto';
import {buffer} from 'node:stream/consumers';
import yauzl from 'yauzl';
import {openStudio} from '../../src/studio-store.mjs';
import {createStudioServer} from '../../src/studio-server.mjs';
import {borrowedHour,tideMarks} from '../../src/story-lab/borrowed-hour.mjs';
import {rubric} from '../../src/story-lab/scene.mjs';

export async function studio(t,options={}){
  const store=openStudio(':memory:'),key=uuid();
  const server=createStudioServer({store,accessKey:key,runner:{},...options}).listen(0,'127.0.0.1');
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
  return {p,other,lab,store,base,send,save,approve};
}

export async function unpack(response,engine='godot'){
  assert.equal(response.status,200);
  assert.equal(response.headers.get('content-type'),'application/zip');
  assert.equal(response.headers.get('cache-control'),'no-store');
  const name=response.headers.get('content-disposition');
  assert.equal(/^attachment; filename="story-(godot|three|blender)-v\d+\.zip"$/u.exec(name)?.[1],engine);
  const zip=await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()),{strictFileNames:true});
  const files={};
  try{
    for await(const entry of zip.eachEntry()){
      const name=entry.fileName;
      const file=/^[a-zA-Z0-9_-]+\.[a-z]+$/u;
      assert.match(name,engine==='three'?/^(?:project\/(?:(?:public|runtime)\/)?)?[a-zA-Z0-9_-]+\.[a-z]+$/u:file);
      assert.ok(!Object.hasOwn(files,name));
      files[name]=await buffer(await zip.openReadStreamPromise(entry));
    }
  }finally{zip.close()}
  return files;
}
