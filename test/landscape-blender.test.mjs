import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {mkdtemp,readdir,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {createLandscapeExporter} from '../src/landscape/native.mjs';
import {landKind,originalLand,landSettings,snowAt} from '../src/landscape/plan.mjs';
import {sampleEnvironment} from '../src/environment-sampler.mjs';
import {createPerformanceExporter} from '../src/figure/stage-blender.mjs';
import {coverage,shot} from '../src/figure/stage.mjs';
import {siteFor} from '../src/figure/stage-site.mjs';
import {stageHost} from './fixtures/stage-host.mjs';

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
test('falling snow follows cameras in editable landscape and performance files after relocation',
  {skip:!executable,timeout:150000},async t=>{
  const {s,p,base,tmp,cookie}=await stageHost(t,root=>({
    performanceExporter:createPerformanceExporter({executable,scratchRoot:join(root,'build')})
  }));
  const land={...originalLand,weather:'flurry',bearing:'west'};
  const plan=landSettings(land),frame={...input.frame,clock:15.5};
  const check=async(name,bytes)=>{
    const file=join(tmp,name+'.blend');
    assert.ok(bytes.includes('Snowfall')&&!bytes.includes(tmp));
    await writeFile(file,bytes);
    const proof=fileURLToPath(new URL('fixtures/check_snow.py',import.meta.url));
    const state=sampleEnvironment(plan.profile,frame.clock+17/24);
    const {stdout}=await promisify(execFile)(executable,['--background','--factory-startup','--disable-autoexec',
      '--python-exit-code','1','--python',proof,'--',file,String(state.windDriftEast),String(snowAt(plan,state.time))],
      {timeout:40000,windowsHide:true});
    assert.match(stdout,/Snow on both sides of the cut/u);
  };
  const build=createLandscapeExporter({executable,scratchRoot:join(tmp,'build')});
  const start={east:-80,north:20,up:50,heading:350,pitch:-6,lens:35};
  const data={...input,land,frame,surface:'alpine',shots:[
    {start,frames:13,motion:'ease'},{start:{...start,east:80},frames:15,motion:'linear'}]};
  await check('Landscape',(await build(JSON.stringify(data),()=>{})).bytes);
  const place=s.landscapes.save(p,{id:randomUUID(),previous:null,copied:null,workflow:null,title:'Hidden location',
    sources:[],data:{kind:landKind,land,frame,surface:'alpine'}});
  const site={...siteFor(s.landscapes.open(p,place.id)),point:'shore',bearing:150};
  const performance=s.filmStage.firstScene(p,null,{id:randomUUID(),partner:'stand-in',plan:{
    ...coverage(true),set:'location',site,shots:[shot('stage',13),shot('b',15)]}});
  const url=base+'/actors/'+performance.take+'/stage/'+performance.id+'?export=blender';
  const file=await fetch(url,{method:'POST',headers:{origin:new URL(base).origin,cookie,accept:'application/json'},
    body:new URLSearchParams({format:'blend',include:'yes'})});
  assert.equal(file.status,200,file.ok?'':await file.text());
  await check('Performance',Buffer.from(await file.arrayBuffer()));
});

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
