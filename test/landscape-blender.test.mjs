import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {mkdtemp,readdir,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {createLandscapeExporter} from '../src/landscape/native.mjs';
import {landKind,originalLand} from '../src/landscape/plan.mjs';

const input={kind:landKind,land:originalLand,mode:'bare',surface:'classic',frame:{tilt:14,turn:-18,distance:225,clock:12}};
async function host(t,landscapeExporter){
  const store=openStudio(':memory:'),key=randomUUID();
  const p=store.createProject({media:'game',title:'Personal',description:'Private idea.',creator:'Studio'});
  const server=createStudioServer({store,accessKey:key,landscapeExporter,missionDispatch:false,runner:{}}).listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close();store.close();});
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/studio/projects/'+p+'/landscape';
  const login=await fetch(origin+'/studio/sign-in',{method:'POST',headers:{origin},redirect:'manual',body:new URLSearchParams({key})});
  const headers={origin,cookie:login.headers.get('set-cookie').split(';')[0],accept:'application/json'};
  const send=(extra='',auth=headers)=>fetch(url+'/blender'+extra,{headers:auth,method:'POST',redirect:'manual',
    body:new URLSearchParams({data:JSON.stringify(input)})});
  return {url,send,headers,origin};
}

test('the Blender scene shortcut appears on connected hosts and checks the session again after building',{timeout:15000},async t=>{
  const off=await host(t,undefined);
  assert.equal((await off.send()).status,409);
  assert.doesNotMatch(await (await fetch(off.url,{headers:off.headers})).text(),/data-ls-native/);
  let calls=0;
  const started=Promise.withResolvers(),finish=Promise.withResolvers();
  const {url,send,headers,origin}=await host(t,async(data,check)=>{
    calls++;check();
    assert.deepEqual(JSON.parse(data),input);
    if(calls===2){started.resolve();await finish.promise;}
    return {bytes:Buffer.from('BLENDER synthetic scene'),version:'5.3.1'};
  });
  assert.match(await (await fetch(url,{headers})).text(),/data-ls-native/);
  assert.notEqual((await send('?path=invalid')).status,200);
  assert.notEqual((await send('',{origin})).status,200);
  assert.equal(calls,0);
  const download=await send();
  assert.equal(download.status,200);
  assert.equal(download.headers.get('content-disposition'),'attachment; filename="Landscape.blend"');
  assert.equal(download.headers.get('x-gamebrain-blender'),'5.3.1');
  assert.equal(await download.text(),'BLENDER synthetic scene');
  const pending=send();
  await started.promise;
  try{
    await fetch(origin+'/studio/sign-out',{method:'POST',headers,redirect:'manual'});
  }finally{finish.resolve();}
  const reply=await pending;
  assert.equal(reply.status,401);
  assert.doesNotMatch(await reply.text(),/BLENDER synthetic scene/);
});

test('a direct build rejects invalid settings without starting Blender or creating a work folder',async()=>{
  const build=createLandscapeExporter({executable:'blender',scratchRoot:'unused'});
  for(const patch of [{frame:null},{mode:'file'},{surface:'unknown'},{land:{}},{shots:[{script:'ignore'}]}]){
    await assert.rejects(build(JSON.stringify({...input,...patch}),()=>assert.fail()),{status:400});
  }
});

const executable=process.env.GAMEBRAIN_TEST_BLENDER;
test('native landscape builds use only generated data and remove the scratch scene after delivery',
  {skip:!executable,timeout:165000},async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-land-blend-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const build=createLandscapeExporter({executable,scratchRoot:root});
  const start={east:10,north:12,up:44,heading:352,pitch:-4,lens:50};
  const data=JSON.stringify({...input,private:'Never in the scene',path:root,shots:[
    {start,end:{...start,heading:14,lens:85},motion:'ease',frames:24}
  ]});
  const active=build(data,()=>{});
  await assert.rejects(build(data,()=>{}),{status:409});
  const {version,bytes}=await active;
  assert.match(version,/^\d+\.\d+/u);
  assert.equal(bytes.subarray(0,7).toString(),'BLENDER');
  assert.ok(bytes.includes('Shot 01'));
  assert.ok(!bytes.includes('Never in the scene'));
  assert.ok(!bytes.includes(root));
  assert.deepEqual(await readdir(root),[]);
});
