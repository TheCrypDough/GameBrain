import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {mkdtemp,mkdir,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {inspectMedia} from '../src/inspect-media.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {newClip,freshPose} from '../src/cels/model.mjs';
import {artLayer,drawingAt,drawingLayer,initialCamera,keyAt,ordered,projection,readShot,sample,startShot} from '../src/multiplane/model.mjs';
import {session} from '../src/multiplane/session.mjs';

const project=(s,media)=>s.createProject({media,title:'Picture',creator:'Crew',description:'A moment in motion'});
const action=(clip,previous=null)=>({id:randomUUID(),previous,clip,workflow:null});
const save=(shot,previous=null)=>({request:randomUUID(),shot,previous});
const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;

test('a frame assignment uses the saved pivot and resolves focus after a dolly without compounding the move',async()=>{
  const {cameraProposal,cameraFacts}=await import('../src/multiplane/crew-key.mjs');
  const shot=startShot(),original=structuredClone(shot),frame=58,subject=4;
  const pick=(control,value)=>({control,value});
  const choices=[pick('x','center'),pick('focus','subject'),pick('y','center'),pick('z',40),pick('lens',75)];
  const result=cameraProposal(shot,frame,subject,choices);
  assert.deepEqual(shot,original);
  assert.deepEqual(cameraProposal(shot,frame,subject,choices.toReversed()).proposal,result.proposal);
  assert.equal(result.proposal.camera.length,3);
  const target=result.proposal.camera[1],plane=shot.layers[subject];
  assert.equal(target.focus,plane.depth-target.z);
  const image=projection(target,plane,sample(plane.keys,frame),1280,720);
  assert.equal(image.blur,0);assert.ok(Math.abs(image.x-640)<2);assert.ok(Math.abs(image.y-360)<2);
  assert.deepEqual(cameraProposal(shot,frame,subject,[]).proposal,shot);
  assert.throws(()=>cameraProposal(shot,frame,subject,[pick('x',120),pick('x',40)]));
  assert.throws(()=>cameraFacts(shot,shot.frames,subject));
  assert.throws(()=>cameraFacts(shot,-1,subject));
  shot.layers[4].visible=false;
  assert.throws(()=>cameraFacts(shot,frame,subject));
  assert.doesNotMatch(cameraFacts(shot,frame,3),/Courier|Viaduct|crossing/);
  shot.camera[0].z=400;
  assert.throws(()=>cameraProposal(shot,0,3,[pick('z',40)]),/Dolly/);
  shot.camera=Array.from({length:36},(_,frame)=>({...initialCamera,frame}));
  assert.throws(()=>cameraFacts(shot,37,3),/key/);
  assert.equal(cameraProposal(shot,34,3,[pick('lens',35)]).proposal.camera.length,36);
});

test('preparing camera settings checks the exact private source and creates a draft only',async t=>{
  const {cameraFacts}=await import('../src/multiplane/crew-key.mjs');
  const {s,p,q,path,send}=await host(t);
  const {id,shot}=s.planes.save(p,save(startShot()));
  const url=path+'/'+id+'/crew';
  const body={request:randomUUID(),frame:38,layer:4,question:'Follow the hat.',facts:cameraFacts(shot,38,4),keep:['x','focus','soft']};
  const data=extra=>({data:JSON.stringify({...body,...extra})});
  assert.equal((await send(url.replace(p,q),data())).status,404);
  assert.equal((await send(url,data({frame:39}))).status,409);
  assert.equal((await send(url,data({facts:'unknown'}))).status,409);
  assert.equal((await send(url,data({keep:['x','x']}))).status,400);
  assert.equal((await send(url,data({keep:['z']}))).status,400);
  assert.equal((await send(url,data({layer:27}))).status,400);
  assert.equal((await send(url,data(),'https://elsewhere.invalid')).status,403);
  assert.equal(s.workflows.history(p).items.length,0);
  const a=await send(url,data());
  assert.equal(a.status,201);
  const first=await a.json();
  assert.deepEqual(await (await send(url,data())).json(),first);
  const entry=s.workflows.open(p,first.id);
  assert.equal(entry.plan.key,'framecamera');
  assert.equal(entry.plan.cameraTake,id);
  assert.deepEqual(entry.plan.locks.map(v=>v.key),['x','focus','blur']);
  assert.equal(s.workflows.details(p,entry.id).threads.length,0);
  assert.equal((await send(path.replace(p,q)+'?notes='+entry.id)).status,404);
  assert.equal((await send(path+'?notes='+entry.id)).status,303);
});

test('camera truck, dolly, lens, rack focus and frame holds have independent effects',()=>{
  const shot=readShot(startShot()),cam={...initialCamera,x:100,blur:10};
  const view=(layer,c=cam)=>projection(c,layer,layer.keys[0],1280,720);
  const near=artLayer('peaks',1000),far=artLayer('town',2000);
  assert.ok(Math.abs(view(near).width-1280)<1e-7);
  assert.ok(Math.abs(view(far).width-1280)<1e-7);
  assert.equal(view(near).blur,0);assert.equal(view(far).blur,5);
  assert.equal(view(far,{...cam,focus:2000}).blur,0);
  assert.ok(Math.abs(640-view(near).x-2*(640-view(far).x))<1e-7);
  const ratio=c=>view(near,c).width/view(far,c).width;
  assert.equal(ratio({...cam,lens:100}),1);assert.ok(ratio({...cam,z:350})>1);
  const keys=[{...cam,ease:'hold'},{...cam,frame:4,x:40,ease:'linear'},{...cam,frame:8,x:80}];
  assert.equal(sample(keys,3).x,100);
  keyAt(keys,6,{y:10});assert.equal(keys[2].x,60);
  assert.equal(sample(keys,7).y,5);
  assert.equal(sample(shot.camera,30).x,-130+226*.15625);
  assert.deepEqual(ordered({layers:[near,far,near]}).map(row=>row.index),[1,0,2]);
  const {source}=drawingLayer({name:'Timed drawing',id:randomUUID()});
  source.start=2;
  const clip={...newClip(),fps:12,poses:[freshPose(1),freshPose(2)]};
  const at=f=>drawingAt(source,clip,f,24);
  assert.deepEqual([1,2,3,4,7,8].map(at),[-1,0,0,1,1,0]);
  source.mode='once';assert.equal(at(99),1);
  source.mode='freeze';assert.equal(at(6),0);
  for(const changed of [{camera:keys.reverse()},{frames:130},{layers:[]},{layers:[{...near,visible:false}]},
    {layers:[{...near,depth:0}]},{layers:[{...near,source:{kind:'art',art:'constructor'}}]},
    {camera:[{...cam,focus:Infinity}]},{frames:721},{remote:'https://example.org'}]){
    assert.throws(()=>readShot({...shot,...changed}));
  }
});

test('a drag makes one undoable key. A rejected trim preserves the shot and redo history',()=>{
  const edit=session(startShot()),first=edit.state().shot;
  edit.seek(80);
  const gesture={};
  for(let i=0;i<60;i++)edit.key({x:i},gesture);
  const {camera}=edit.state().shot;
  assert.equal(camera.length,3);assert.equal(camera[1].x,59);
  edit.undo();
  assert.equal(edit.state().shot,first);assert.equal(edit.dirty(),false);
  assert.throws(()=>edit.edit(shot=>{shot.frames=10;}));
  edit.redo();assert.equal(edit.state().shot.camera,camera);
  edit.key({lens:80});
  assert.equal(edit.state().shot.camera.length,3);
  edit.select(1);
  for(let i=0;i<29;i++){
    edit.edit((shot,layer)=>{layer.source=drawingLayer({id:randomUUID(),name:'Figure'}).source;});
    assert.ok(edit.compact().size<=18);
  }
});

test('a relocated project keeps its saved marks across a schema upgrade and a new drawing version',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-planes-'));
  t.after(()=>rm(root,{force:true,recursive:true,maxRetries:3}));
  const from=join(root,'source'),to=join(root,'destination'),archive=join(root,'backup'),path=join(from,'studio.sqlite');
  await mkdir(join(from,'library'),{recursive:true});
  const old=openStudio(path),p=project(old,'film'),q=project(old,'game');
  const mark={tool:'line',color:'#123456',width:4,xy:[100,500,2000,2750]};
  const cel=old.cels.save(p,action({...newClip(),back:[mark],poses:[{...freshPose(6,'Private timing'),ink:[mark]}]}));
  old.close();
  const prior=new DatabaseSync(path);
  prior.exec('DROP TABLE plane_movie; DROP TABLE plane_take; PRAGMA user_version=214;');prior.close();
  const studio=openStudio(path);
  try{
    const desk=studio.planes;
    const first=save(desk.view(p,null,cel.id).shot);
    const row=desk.save(p,first);
    assert.equal(row.shot.layers.length,2);
    assert.equal(desk.save(p,first).id,row.id);
    assert.throws(()=>desk.save(p,{...first,previous:row.id}),{status:409});
    assert.throws(()=>desk.save(q,first),{status:404});
    assert.throws(()=>desk.save(q,save(startShot(),row.id)),{status:404});
    const revised=studio.cels.save(p,action(newClip(),cel.id));
    const other=save({...row.shot,layers:[drawingLayer(revised,600,'back')]},row.id);
    assert.throws(()=>desk.save(p,other),{status:400});
    const branch=desk.save(p,save(startShot(),row.id));
    const third=desk.save(p,save(row.shot,row.id));
    assert.equal(branch.version,2);assert.equal(third.version,3);
    assert.equal(desk.history(p,2).rows[0].id,row.id);
    assert.equal(desk.history(q).rows.length,0);
  }finally{studio.close();}
  assert.equal((await backupStudio(from,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,to);
  const restored=openStudio(join(to,'studio.sqlite'));
  try{
    const [latest,,original]=restored.planes.history(p).rows;
    const print=restored.planes.forPrint(p,latest.id);
    assert.equal(latest.previous,original.id);
    assert.deepEqual(print.drawings[cel.id].poses[0].ink,[mark]);
    assert.deepEqual(print.drawings[cel.id].back,[mark]);
    assert.doesNotMatch(JSON.stringify(print),/Private timing/);
    assert.throws(()=>restored.planes.forPrint(q,latest.id),{status:404});
  }finally{restored.close();}
});

async function host(t,options={}){
  const s=openStudio(':memory:'),p=project(s,'game'),q=project(s,'film'),key=randomUUID();
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false,...options}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();s.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  let cookie='';
  const send=(path,body,from=origin)=>fetch(origin+path,{redirect:'manual',
    headers:{cookie,origin:from,accept:'application/json'},...(body?{method:'POST',body:new URLSearchParams(body)}:{})});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {s,p,q,cookie,origin,send,path:'/studio/projects/'+p+'/multiplane'};
}

test('only private project artwork can be staged or fetched. Hidden layers stay out of render input',async t=>{
  const {s,p,q,path,send}=await host(t);
  const row=s.cels.save(p,action({...newClip(),poses:[freshPose(1,'Do not transfer this')]}));
  const request=save({...startShot(),layers:[{...drawingLayer(row),visible:false},artLayer('town')]});
  const body={data:JSON.stringify(request)};
  assert.equal((await send(path,body,'https://example.org')).status,403);
  assert.equal((await send(path.replace(p,q),body)).status,404);
  assert.equal((await send(path.replace(p,q)+'/drawings/'+row.id)).status,404);
  assert.equal((await send(path+'?cel='+row.id+'&blank=1')).status,400);
  const response=await send(path,body);
  assert.equal(response.status,200);
  const saved=await response.json();
  assert.equal(saved.request,request.request);
  assert.deepEqual(s.planes.forPrint(p,saved.id).drawings,{});
  assert.doesNotMatch(await (await send(path+'/drawings/'+row.id)).text(),/Do not transfer this/);
  assert.equal((await send(path+'/'+saved.id+'/movie',{action:'print'})).status,409);
  assert.throws(()=>s.planes.movies.keep(p,saved.id,{},{}),{status:409});
});

test('drag and undo, retry an incomplete save receipt, reuse an earlier key and reopen on a phone',
  {skip:!browser,timeout:45000},async t=>{
  const {s,p,origin,path,cookie}=await host(t);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:1400,height:888},hasTouch:true,acceptDownloads:true});
  page.setDefaultTimeout(14000);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name,value}]);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const el=k=>page.locator('[data-pl="'+k+'"]');
  await page.goto(origin+path);
  await el('play').click();await el('play').click();
  await el('frame').fill('62');await el('frame').press('Tab');
  const lens=page.locator('#pl-camera-lens');
  await lens.fill('65');await lens.press('Tab');
  const x=page.locator('#pl-camera-x');
  const before=await x.inputValue();
  const box=await el('image').boundingBox();
  await page.mouse.move(box.x+100,box.y+30);await page.mouse.down();
  await page.mouse.move(box.x+150,box.y+30,{steps:6});await page.mouse.up();
  assert.ok(+await x.inputValue()<+before);
  await el('undo').click();assert.equal(await x.inputValue(),before);
  assert.equal(await lens.inputValue(),'65');
  await el('stack').getByRole('button',{name:/Courier/}).click();
  await el('focus').click();
  await el('guide').click();assert.equal(await el('thirds').isVisible(),true);
  await page.route(origin+path,async route=>{
    const response=await route.fetch(),record=await response.json();
    await route.fulfill({response,json:{id:record.id}});
  },{times:1});
  await el('save').click();
  await page.waitForFunction(()=>document.querySelector('[data-pl="status"]').textContent.includes('confirm'));
  assert.match(await el('version').textContent(),/Edited/);
  assert.equal(page.url(),origin+path);
  await el('save').click();
  const [row]=s.planes.history(p).rows;
  await page.waitForURL(origin+path+'/'+row.id);
  assert.equal(s.planes.history(p).rows.length,1);
  const current=s.planes.open(p,row.id).shot;
  assert.equal(current.camera.length,3);assert.equal(current.camera[1].lens,65);
  await page.setViewportSize({width:320,height:740});await page.reload();
  await el('keys').getByRole('button',{name:'Key at frame 62'}).tap();
  assert.equal(await lens.inputValue(),'65');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=320));
  await el('stack').getByRole('button',{name:/Courier/}).tap();
  await el('duplicate').tap();await el('remove').tap();
  assert.equal(await el('save').isDisabled(),true);
  await el('undo').tap();
  await el('save').tap();
  await page.waitForFunction(()=>document.querySelector('[data-pl="version"]').textContent==='Take 2');
  assert.equal(s.planes.history(p).rows[0].previous,row.id);
  await el('name').fill('Pending');
  assert.equal(await page.evaluate(()=>!dispatchEvent(new Event('beforeunload',{cancelable:true}))),true);
  await el('name').fill(current.name);
  await el('name').press('Tab');
  assert.deepEqual(errors,[]);
});

test('stage a drawing, render its exact held frames and cut the verified original movie',
  {skip:!browser||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:60000},async t=>{
  const temp=await mkdtemp(join(tmpdir(),'gb-planes-print-'));
  t.after(()=>rm(temp,{recursive:true,force:true,maxRetries:3}));
  const storageDirectory=join(temp,'library'),scratchRoot=join(temp,'work');
  const libraryFiles=createLibraryFiles({storageDirectory});
  const filmPrinter=createFilmPrinter({browser,scratchRoot,enabled:true});
  const {s,p,q,cookie,origin,path,send}=await host(t,{libraryFiles,filmPrinter});
  const clip={...newClip(),size:'portrait',paper:'#ffffff',poses:[freshPose(3),{...freshPose(9),
    ink:[{tool:'fillBox',color:'#000000',xy:[0,0,10000,10000],width:5}]}]};
  const drawing=s.cels.save(p,action(clip));
  const location=origin+path.replace('/multiplane','/cels/')+drawing.id;
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,acceptDownloads:true});
  page.setDefaultTimeout(14000);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name,value}]);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const el=k=>page.locator('[data-pl="'+k+'"]');
  await page.goto(location);
  let resume;
  const gate=new Promise(resolve=>{resume=resolve;});
  await page.route('**/multiplane/drawings/*',async route=>{await gate;await route.continue();});
  await page.locator('[data-cel=planes]').tap();
  assert.ok(await el('frames').isDisabled());
  resume();
  await el('frames').fill('12');await el('frames').press('Tab');
  assert.match(await el('version').textContent(),/Edited/);
  await el('save').tap();
  await page.waitForFunction(()=>document.querySelector('[data-pl="version"]').textContent==='Take 1');
  const [saved]=s.planes.history(p).rows;
  assert.equal(saved.frames,12);
  const url=path+'/'+saved.id,print=action=>send(url+'/movie',{action});
  s.cels.save(p,action(newClip(),drawing.id));
  assert.equal((await send(url.replace(p,q)+'/movie',{action:'print'})).status,404);
  assert.equal((await print('cut')).status,409);
  await el('print').click();
  try{await el('mp4').waitFor();}catch(err){t.diagnostic(await el('film-status').innerText());throw err;}
  const movie=s.planes.movies.find(p,saved.id);
  const file=join(storageDirectory,movie.id);
  await libraryFiles.verify(movie);
  assert.equal(movie.pinned,1);
  const {streams:[video]}=await inspectMedia(file,{formatWhitelist:'mov'});
  assert.deepEqual([video.width,video.height,video.frameCount,video.frameRate],[720,1280,12,'24/1']);
  const {stdout}=await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',
    ['-nostdin','-v','error','-i',file,'-vf','scale=1:1','-f','rawvideo','-pix_fmt','gray','pipe:1'],
    {encoding:'buffer',timeout:10000,windowsHide:true});
  assert.equal(stdout.length,12);
  assert.deepEqual([...stdout].map(x=>x>128),Array.from({length:12},(_,i)=>i<3));
  assert.equal((await (await print('print')).json()).id,movie.id);
  assert.equal(s.library.projectAssets(p).length,1);
  await el('film-cut').click();
  await el('cut-link').waitFor();
  const cut=s.planes.movies.find(p,saved.id).cut;
  assert.equal((await (await print('cut')).json()).cut,cut);
  const detail=s.content.details(p,cut);
  assert.equal(detail.clips[0].end_ms,500);
  assert.equal(detail.clips[0].version_id,movie.id);
  assert.equal(detail.sourceFrameRate,24);
  await el('cut-link').click();
  await page.waitForURL(origin+path.replace('/multiplane','/content/cuts/'+cut));
  assert.equal((await send(path.replace('/multiplane','/content/cuts/'+cut))).status,200);
  s.library.unpin(p,movie.id);
  assert.equal((await print('cut')).status,409);
  assert.equal((await (await print('pin')).json()).pinned,1);
  assert.equal(s.planes.movies.find(p,saved.id).cut,cut);
  assert.deepEqual(await readdir(scratchRoot),[]);
  assert.deepEqual(errors,[]);
});
