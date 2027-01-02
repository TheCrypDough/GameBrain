import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {mkdtemp,mkdir,rm,readFile,readdir} from 'node:fs/promises';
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
import {newClip,readClip,freshPose,reframe,exposures,addTiming,moveMarks,between} from '../src/cels/model.mjs';
import {actions,study,firstAction,retime} from '../src/cels/study.mjs';
import {exchange,responses} from '../src/cels/duet.mjs';
import {blocking,cast,actions as directions,positionAt,samples} from '../src/cels/blocking.mjs';
import {drawCast} from '../src/cels/cast-drawing.mjs';
import {places} from '../src/cels/places.mjs';
import {downloadStarter} from '../src/production/portable-start.mjs';
import {drawnSetup,drawnStart} from '../src/cels/pitch.mjs';
import {layout} from '../src/cels/export.mjs';
import {workflowReview} from '../src/workspace/store.mjs';
import {workflows} from '../src/workspace/workflows.mjs';

const project=(s,media)=>s.createProject({media,title:'Animation',creator:'Crew',description:'A moment in motion'});
const payload=(clip=newClip(),previous=null,workflow=null)=>({id:randomUUID(),previous,workflow,clip});
const pose=()=>({...freshPose(3),ink:[{tool:'line',color:'#123456',width:4,xy:[100,500,2000,2750]}]});
function savePlan(s,p,key){
  const {lead,jobs,goal,test}=workflows.get(key);
  return s.workflows.save(p,{plan:{key,lead,jobs,goal,test,brief:'Time a lift.'},request:randomUUID(),parent:null}).id;
}

test('an earlier saved animation job keeps its delivery form and a custom request remains open',t=>{
  const studio=openStudio(':memory:'),p=project(studio,'game');
  t.after(()=>studio.close());
  const {lead,jobs,goal,test}=workflows.get('cel');
  function reply(text){
    const plan={key:'cel',lead,goal,test,brief:'Change direction at the corner.',
      jobs:jobs.map(([role,job])=>[role,role==='cel-animator'?text:job])};
    const {id}=studio.workflows.save(p,{plan,request:randomUUID(),parent:null});
    return workflowReview.view(studio,p,id).shapes['cel-animator'];
  }
  const previous='Number key drawings, breakdowns and holds. Specify the total frames and contact drawing.';
  assert.equal(reply(previous),'animation');
  assert.equal(reply(previous+' Include an alternate treatment.'),'piece');
});

test('the animator’s timing becomes editable exposures and movement in one pose leaves another intact',()=>{
  const input=newClip();
  const a=addTiming(input,'24 fps | 4: Ready | 2: Lift | 6: Settle.');
  assert.equal(input.poses.length,1);
  assert.equal(exposures(a).frames,12);
  assert.deepEqual(exposures(a).poses.map(x=>x.start),[0,4,6]);
  assert.equal(a.poses[1].note,'Lift');
  const b=addTiming(a,'24 fps\n5: Look back.');
  assert.equal(exposures(b).frames,17);
  assert.throws(()=>addTiming(a,'12 fps | 4: Quiet.'),/Match/);
  assert.throws(()=>addTiming(a,'24 fps | no hold'),/hold/);
  const ranges=addTiming(input,'24 fps | 1: Ready | 2: Lean | 3-6: Lift | 7–12: Settle.');
  assert.deepEqual(ranges.poses.map(x=>x.hold),[1,1,4,6]);
  assert.throws(()=>addTiming(input,'24 fps | 1-4: Wait | 4-5: Lift'),/overlaps/);
  assert.throws(()=>addTiming(input,'24 fps | 1: Wait | 3-5: Lift'),/gaps/);
  const c=pose(),other={...c,ink:moveMarks(c.ink,6000,300)};
  const result=between(c,other,3,'smooth');
  assert.deepEqual(result[1].ink[0].xy,[3100,650,5000,2900]);
  assert.equal(result[0].hold,1);
  assert.ok(result[0].ink[0].xy[0]<1600);
  assert.equal(c.ink[0].xy[0],100);
  assert.throws(()=>between(c,freshPose(),3,'smooth'),/matching/);
  const clip=readClip({...newClip(),poses:[c,...result,other]});
  const square=readClip(reframe(clip,'square'));
  assert.equal(square.poses[0].ink[0].xy[0],100);
  assert.equal(square.poses[0].ink[0].xy[1],2469);
  assert.equal(exposures(square).frames,9);
  const sheet=layout(clip,256);
  assert.equal(sheet.poses[1].start,3);
  assert.equal(sheet.frameHeight,144);
  assert.doesNotMatch(JSON.stringify(sheet),/note|ink|paper/);
  for(const size of ['square','scope','portrait','sprite','wide']){
    const big=layout({...input,size,poses:Array.from({length:48},()=>freshPose())},1920);
    assert.ok(big.width<=4096&&big.height<=4096&&big.width*big.height<=15000000);
    assert.equal(new Set(big.poses.map(x=>[x.x,x.y].join(','))).size,48);
  }
});

test('an upgraded and relocated project keeps drawings, version parents and the linked animation crew',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-cel-'));
  t.after(()=>rm(root,{force:true,recursive:true,maxRetries:3}));
  const from=join(root,'source'),to=join(root,'destination'),archive=join(root,'backup'),path=join(from,'studio.sqlite');
  await mkdir(join(from,'library'),{recursive:true});
  const old=openStudio(path),p=project(old,'film'),other=project(old,'game');
  const workflow=savePlan(old,p,'cel'),another=savePlan(old,other,'cel');
  old.close();
  const prior=new DatabaseSync(path);
  prior.exec('DROP TABLE cel_movie; DROP TABLE cel_version; PRAGMA user_version=175;');prior.close();
  const studio=openStudio(path);
  const {cels}=studio;
  const first=payload({...newClip(),poses:[pose()]},null,workflow);
  const one=cels.save(p,first);
  assert.equal(cels.view(p,one.id,null).crew.brief,'Time a lift.');
  const two=cels.save(p,payload({...first.clip,name:'Later'},one.id,workflow));
  assert.equal(cels.save(p,first).latest,two.id);
  assert.equal(two.action_id,one.id);assert.equal(two.version,2);
  assert.throws(()=>cels.save(p,payload(first.clip,one.id,workflow)),{status:409});
  assert.throws(()=>cels.save(p,payload(first.clip,two.id)),{status:400});
  assert.throws(()=>cels.save(p,{...first,clip:newClip()}),{status:409});
  assert.throws(()=>cels.save(p,payload(first.clip,null,another)),{status:404});
  assert.throws(()=>cels.save(other,payload(first.clip,one.id)),{status:404});
  assert.throws(()=>cels.open(other,one.id),{status:404});
  assert.equal(cels.page(p).rows.length,2);
  studio.close();
  assert.equal((await backupStudio(from,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,to);
  const copy=openStudio(join(to,'studio.sqlite'));
  try{
    assert.deepEqual(copy.cels.open(p,two.id),two);
    assert.deepEqual(copy.cels.open(p,two.previous).clip,first.clip);
    assert.equal(copy.cels.view(p,two.id,null).crew.id,workflow);
  }finally{copy.close();}
});

test('a timing study makes editable drawings without replacing an action, its art or a pitch',()=>{
  const start=drawnStart({body:'Create a vertical anime shot of a character running at 8 poses per second. Name Alex.'},'film');
  assert.equal(start.step,3);
  assert.equal(start.size,'portrait');
  assert.equal(start.kind,'dash');
  assert.ok(!JSON.stringify(start).includes('Alex'));
  const clip=firstAction(start);
  assert.equal(exposures(clip).frames,36);
  assert.ok(clip.back.length&&clip.poses.every(p=>p.paint.length&&p.ink.length));
  const holds='24 fps | 2: Rise | 5: Look | 4: Return';
  for(const kind of Object.keys(actions)){
    const segment=study(clip,{kind,theme:'ink'},holds);
    assert.equal(segment.insert,12);
    assert.equal(segment.clip.back,clip.back);
    assert.equal(segment.clip.poses[4],clip.poses[4]);
    assert.equal(segment.clip.poses[13].note,'Look');
    assert.equal(segment.clip.poses[13].hold,5);
    assert.ok(between(segment.clip.poses.at(-2),segment.clip.poses.at(-1),1,'smooth').length);
  }
  assert.throws(()=>retime(clip,holds),/one timing row/);
  const moved=retime(clip,'12 fps | '+'3: Step | '.repeat(12));
  assert.equal(moved.poses[0].note,clip.poses[0].note);
  assert.equal(moved.poses[11].ink,clip.poses[11].ink);
  assert.equal(moved.back,clip.back);
  assert.equal(moved.fps,12);
  assert.equal(clip.fps,24);
  assert.throws(()=>study(clip,start,'12 fps|5: Slow'),/frame rate/);
  const sprite=firstAction(drawnStart({body:'A cartoon wave as a transparent sprite.'},'content'));
  assert.equal(sprite.size,'sprite');assert.equal(sprite.back.length,0);
  const long=study(newClip(),start,'24 fps | '+'1: Gesture | '.repeat(48));
  assert.equal(long.clip.poses.length,48);
  assert.ok(long.clip.back.length);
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
  return {s,p,q,cookie,origin,send,path:'/studio/projects/'+p+'/cels'};
}
test('the desk accepts only private same-origin, bounded drawing versions linked to the correct crew',async t=>{
  const {s,p,q,path,origin,send}=await host(t);
  assert.equal((await fetch(origin+path,{redirect:'manual'})).status,303);
  const submit=obj=>({data:JSON.stringify(obj)});
  const data=payload();
  assert.equal((await send(path,submit(data),'https://example.org')).status,403);
  for(const patch of [{size:'__proto__'},{name:'\u0000'},{name:' '},{fps:61},{fps:1.5},{src:'file'},
    {poses:[freshPose(0)]},{poses:Array.from({length:49},()=>freshPose())},{poses:Array.from({length:7},()=>freshPose(240))},
    {back:[{...pose().ink[0],xy:[1,2,3]}]},{back:[{...pose().ink[0],tool:'pen',xy:Array(80002).fill(0)}]},
    {paper:'red'},{transparent:0},{poses:[{...pose(),ref:'https://example.org'}]}]){
    const changed=payload({...newClip(),...patch});
    assert.equal((await send(path,submit(changed))).status,400);
  }
  assert.equal((await send(path+'?from='+savePlan(s,p,'characters'))).status,400);
  assert.equal((await send(path+'?from='+savePlan(s,q,'cel'))).status,404);
  assert.equal(s.cels.page(p).rows.length,0);
  const response=await send(path,submit(data));
  assert.equal((await response.json()).id,data.id);
  for(let i=1;i<=26;i++)s.cels.save(p,payload());
  const page=s.cels.page(p);
  assert.equal(page.rows.length,24);
  const older=await (await send(path+'/history/'+page.before)).json();
  assert.equal(older.rows.length,3);assert.equal(older.rows.at(-1).id,data.id);
  assert.equal((await send(path+'/'+data.id)).status,200);
  assert.equal((await send(path.replace(p,q)+'/'+data.id)).status,404);
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;

test('only the exact pinned movie can start a cut, with its own time and version identity',async t=>{
  const {s,p,q,send,path}=await host(t);
  const one=s.cels.save(p,payload());
  const file={id:randomUUID(),kind:'video',preview:'video/mp4',filename:'animation.mp4',size:321,sha256:'a'.repeat(64)};
  const report={id:one.id,frames:2,fps:24,width:1280,height:720,bytes:321};
  assert.equal((await send(path+'/'+one.id+'/movie',{action:'print'})).status,409);
  assert.throws(()=>s.celMovies.keep(p,one.id,file,{...report,frames:9}),{status:409});
  assert.equal(s.library.projectAssets(p).length,0);
  s.celMovies.keep(p,one.id,file,report);
  assert.equal(s.celMovies.find(q,one.id),null);
  assert.throws(()=>s.content.fromCel(p,one.id),/tenth/);
  assert.throws(()=>s.content.fromCel(q,one.id),/Pin/);
  assert.equal(s.celMovies.find(p,one.id).cut,null);
});

test('print the saved exposures to MP4, verify frame transitions and open the same private cut after editing',
  {skip:!browser||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:60000},async t=>{
  const temp=await mkdtemp(join(tmpdir(),'gb-cel-print-'));
  t.after(()=>rm(temp,{recursive:true,force:true,maxRetries:3}));
  const storageDirectory=join(temp,'library'),scratchRoot=join(temp,'work');
  const libraryFiles=createLibraryFiles({storageDirectory});
  const filmPrinter=createFilmPrinter({browser,scratchRoot,enabled:true});
  const {s,p,q,cookie,origin,path,send}=await host(t,{libraryFiles,filmPrinter});
  const clip={...newClip(),size:'portrait',paper:'#ffffff',poses:[freshPose(3),{...freshPose(9),
    ink:[{tool:'fillBox',color:'#000000',xy:[0,0,10000,10000],width:5}]}]};
  const saved=s.cels.save(p,payload(clip));
  const url=path+'/'+saved.id,print=action=>send(url+'/movie',{action});
  assert.equal((await send(url+'/movie')).status,405);
  assert.equal((await send(url.replace(p,q)+'/movie',{action:'print'})).status,404);
  assert.equal((await send(url+'/movie',{action:'print'},'https://example.org')).status,403);
  assert.equal((await print('cut')).status,409);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,acceptDownloads:true});
  page.setDefaultTimeout(14000);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name,value}]);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+url);
  const el=k=>page.locator('[data-cel="'+k+'"]');
  await page.locator('#export summary').click();
  await el('print').click();
  try{await el('mp4').waitFor();}catch(err){t.diagnostic(await el('film-status').innerText());throw err;}
  const movie=s.celMovies.find(p,saved.id);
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
  const cut=s.celMovies.find(p,saved.id).cut;
  assert.equal((await (await print('cut')).json()).cut,cut);
  const detail=s.content.details(p,cut);
  assert.equal(detail.clips[0].end_ms,500);
  assert.equal(detail.clips[0].version_id,movie.id);
  assert.equal(detail.sourceFrameRate,24);
  await el('cut-link').click();
  await page.waitForURL(origin+path.replace('/cels','/content/cuts/'+cut));
  assert.equal((await send(path.replace('/cels','/content/cuts/'+cut))).status,200);
  s.library.unpin(p,movie.id);
  assert.equal((await print('cut')).status,409);
  assert.equal((await (await print('pin')).json()).pinned,1);
  const two=s.cels.save(p,payload({...clip,fps:23},saved.id));
  assert.equal(s.celMovies.find(p,two.id),null);
  const other=await send(path+'/'+two.id+'/movie',{action:'print'});
  assert.equal(other.status,200);
  const copy=await other.json();
  assert.notEqual(copy.id,movie.id);assert.equal(copy.cut,null);
  assert.equal(s.celMovies.find(p,saved.id).cut,cut);
  assert.deepEqual(await readdir(scratchRoot),[]);
  assert.deepEqual(errors,[]);
});

test('a location in the pitch creates an editable, portable set without the private text',async()=>{
  const brief='A short anime film in a ruined cathedral at sunrise. Secret script notes.';
  const start=drawnSetup(brief),classic=drawnSetup(brief,true);
  assert.equal(start.place,'ruins');
  assert.equal(start.theme,'sun');
  assert.equal(classic.place,undefined);
  assert.equal(drawnSetup('Anime at a lighthouse without a cathedral').place,'bay');
  assert.equal(drawnSetup('Sprite in outer space').place,undefined);
  assert.equal(drawnSetup('A transparent animation at the coast').place,undefined);
  assert.equal(drawnSetup('Outer space').place,'orbit');
  assert.equal(drawnSetup('Walk in the woods').place,'grove');
  for(const size of ['portrait','wide','square','scope']){
    const original=firstAction({...start,size,place:'city'});
    for(const place of Object.keys(places)){
      const clip=firstAction({...start,size,place});
      assert.ok(clip.back.length>0);
      assert.deepEqual(clip.poses,original.poses);
      if(place!=='city')assert.notDeepEqual(clip.back,original.back);
      const next=study(clip,{...start,place:'bay'}).clip;
      assert.equal(next.back,clip.back);
      assert.ok(!JSON.stringify(clip).includes('Secret script'));
    }
  }
  const html=await downloadStarter(null,{writeHead(status){assert.equal(status,200)},end:body=>body},
    ()=>({kind:'drawing',study:start}));
  assert.ok(html.includes('Ruined cathedral')&&!html.includes('Secret script'));
});

test('a private animation idea can play, save and reopen before a crew adjusts the timing',
  {skip:!browser,timeout:30000},async t=>{
  const {s,cookie,origin,send}=await host(t);
  const brief='An anime about a character jumping in a ruined cathedral under the stars. These words are private.';
  const p=s.exploreIdea({requestId:randomUUID(),brief});
  const base='/studio/projects/'+p;
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name,value}]);
  page.setDefaultTimeout(7500);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const el=k=>page.locator('[data-cel="'+k+'"]');
  await page.goto(origin+base+'/idea');
  await page.locator('[data-idea-editor]').tap();
  await el('strip').locator('button').first().waitFor();
  assert.equal(s.cels.page(p).rows.length,0);
  assert.equal(await el('name').inputValue(),'Jump and land');
  await page.locator('#moves summary').tap();
  assert.equal(await el('place').inputValue(),'ruins');
  // Compare a spread of interior colors. Repainting antialiased edges
  // can change PNG bytes. The saved vector marks are checked exactly below.
  const picture=()=>el('pad').evaluate(canvas=>{
    const {width:w,height:h}=canvas;
    const data=canvas.getContext('2d').getImageData(0,0,w,h).data;
    const rgb=[];
    for(let y=12;y<h;y+=24)for(let x=12;x<w;x+=24){
      const i=4*(y*w+x);
      rgb.push(data[i],data[i+1],data[i+2]);
    }
    return rgb;
  });
  const original=await picture();
  await el('place').selectOption('bay');
  assert.ok((await el('place-preview').getAttribute('aria-label')).includes('Lighthouse bay'));
  const difference=async()=>{
    const rgb=await picture();
    assert.equal(rgb.length,original.length);
    return rgb.reduce((sum,v,i)=>sum+Math.abs(v-original[i]),0)/rgb.length;
  };
  assert.equal(await difference(),0);
  await el('apply-place').tap();
  assert.ok(await difference()>10);
  await el('undo').tap();
  assert.ok(await difference()<1);
  await page.locator('#moves summary').tap();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await el('play').tap();
  await page.waitForFunction(()=>document.querySelector('[data-cel="seek"]').valueAsNumber>1);
  await el('play').tap();
  await el('save').tap();
  await page.waitForURL('**/cels/*');
  const id=page.url().split('/').at(-1),saved=s.cels.open(p,id).clip;
  assert.equal(saved.poses.length,16);
  assert.deepEqual(saved.back,firstAction(drawnSetup(brief)).back);
  assert.ok(!JSON.stringify(saved).includes('These words'));
  assert.equal((await send(base+'/cels/'+id+'?idea=1')).status,400);
  assert.equal((await send(base+'/cels?idea=0')).status,400);
  const from=savePlan(s,p,'cel');
  await page.goto(origin+base+'/cels?from='+from);
  await el('crew').tap();
  await el('plan').fill('24 fps | 3: Wait | 6: Hello | 4: Return');
  await page.locator('a[href="#moves"]').first().tap();
  await el('movement').selectOption('wave');
  await el('draw-plan').tap();
  assert.equal(await el('name').inputValue(),'Wave hello');
  assert.equal(await el('note').inputValue(),'Wait');
  await el('plan').fill('12 fps | 5: A | 4: B | 3: C');
  await el('retime').tap();
  assert.equal(await el('hold').inputValue(),'5');
  await el('undo').tap();
  assert.equal(await el('hold').inputValue(),'3');
  await el('redo').tap();
  await el('save').tap();
  await page.waitForURL('**/cels/*');
  await page.reload();
  await el('strip').locator('button').first().waitFor();
  assert.equal(await el('note').inputValue(),'Wait');
  const result=s.cels.open(p,page.url().split('/').at(-1));
  assert.equal(result.fps,12);
  assert.equal(result.frames,12);
  assert.equal(result.workflow,from);
  assert.equal(s.missions.list(p,5).length,0);
  assert.deepEqual(errors,[]);
});

test('rigged in-betweens keep every key on its frame and one visible prop through each handoff',()=>{
  const scene=exchange(responses(blocking(samples.exchange[1])));
  const take={actor:'courier',partner:'pip',prop:'letter',scenery:true,theme:'night'};
  const original=drawCast(newClip(),scene,take).clip;
  for(const motion of ['twos','ones','snap'])for(const ending of ['still','continue','loop']){
    const {clip,indices}=drawCast(newClip(),scene,{...take,motion,ending});
    const {frames,poses}=exposures(clip);
    assert.equal(frames,60);
    assert.ok(poses.length>scene.poses.length&&poses.length<=48);
    for(const [i,k] of indices.entries()){
      const old=original.poses[i];
      assert.equal(poses[k].start,exposures(original).poses[i].start);
      assert.deepEqual(clip.poses[k],{...old,hold:clip.poses[k].hold});
    }
    if(ending==='still')assert.equal(clip.poses.at(-1).hold,12);
    else assert.notDeepEqual(clip.poses.at(-1).paint,original.poses.at(-1).paint);
    for(const p of clip.poses.slice(indices[3],indices[7]))
      assert.equal(p.ink.filter(m=>m.tool==='fillBox').length,2);
    assert.ok(clip.poses.every(p=>p.hold>0));
  }
  scene.poses[2].still=true;
  const {clip,indices}=drawCast(newClip(),scene,{...take,motion:'ones'});
  assert.equal(clip.poses[indices[2]].hold,6);
  assert.equal(indices[3]-indices[2],1);
  assert.notDeepEqual(clip.poses[0].ink,clip.poses[2].ink);
  const solo=drawCast(clip,blocking('24 fps | 5: Wave | 6: Rest'),{...take,partner:'none',motion:'ones'});
  assert.deepEqual(solo.clip.poses.slice(0,solo.insert),clip.poses);
  assert.equal(exposures(solo.clip).frames,71);
});

test('two performers share one exposure sheet and hand off a prop across shot changes',()=>{
  const options={actor:'courier',partner:'pip',theme:'plum',scenery:true,prop:'letter'};
  const plan=exchange(responses(blocking(samples.exchange[1])));
  const seed=structuredClone(plan);
  for(const size of ['wide','portrait','square','scope','sprite']){
    const source={...newClip(),size};
    const {clip}=drawCast(source,plan,options);
    assert.deepEqual(plan,seed);
    assert.equal(clip.name,'Courier and Kitten');
    assert.equal(exposures(clip).frames,60);
    assert.deepEqual(clip.poses.map(p=>[p.hold,p.note]),plan.poses.map(p=>[p.hold,p.note]));
    const envelope=clip.poses.map(p=>p.ink.filter(mark=>mark.tool==='fillBox'));
    assert.ok(envelope.every((marks,i)=>marks.length===(i===1||i===8?0:2)));
    const center=n=>{const [a,,b]=envelope[n][0].xy;return (a+b)/2;};
    assert.ok(center(4)<center(5)&&center(5)<center(6));
    const change=structuredClone(plan);
    change.poses[7].emotion='blink';
    change.poses[8].emotion='blink';
    const other=drawCast(source,change,options).clip;
    assert.notDeepEqual(other.poses[7],clip.poses[7]);
    assert.deepEqual(other.poses[8],clip.poses[8]);
    assert.deepEqual(other.poses.slice(0,7),clip.poses.slice(0,7));
    const full=responses(blocking('12 fps'+' | 3: Reach'.repeat(12)));
    assert.equal(drawCast(source,full,{...options,partner:'courier'}).clip.poses.length,12);
    assert.deepEqual(source,{...newClip(),size});
  }
  assert.throws(()=>drawCast(newClip(),plan,{...options,partner:'missing'}));
  plan.poses[0].across=102;
  assert.throws(()=>drawCast(newClip(),plan,options));
});

test('directing a sheet keeps the actor editable, holds exact and painted work independent',()=>{
  const plan=blocking('24 fps | 6: Crouch | 3: Jump | 5: Catch | 2: Land | 4: Celebrate');
  assert.deepEqual(plan.poses.map(p=>p.action),['crouch','rise','catch','land','cheer']);
  assert.equal(positionAt(plan,5/24),0);
  assert.equal(positionAt(plan,6/24),1);
  assert.equal(positionAt(plan,20/24),0);
  assert.throws(()=>blocking('24 fps | 2: Hold'+' | 2: Jump'.repeat(12)));
  for(const actor of Object.keys(cast)){
    const opts={actor,theme:'plum',scenery:true,prop:'letter'};
    for(const [i,k] of Object.keys(directions).entries()){
      const sample=structuredClone(plan);
      Object.assign(sample.poses[1],{action:k,x:i%2?82:-94,lift:i%2?20:-30,flip:i%2===0});
      const {clip}=drawCast({...newClip(),size:i%2?'portrait':'sprite'},sample,opts);
      assert.equal(exposures(clip).frames,20);
      assert.ok(clip.back.length&&clip.poses.every(p=>p.ink.length&&p.paint.length));
      assert.equal(between(clip.poses[0],clip.poses[1],1).length,1);
    }
    const source=drawCast(newClip(),plan,opts).clip;
    const before=structuredClone(source);
    const result=drawCast(source,plan,{...opts,theme:'sun'});
    assert.equal(result.insert,5);
    assert.deepEqual(result.clip.back,before.back);
    assert.deepEqual(result.clip.poses.slice(0,5),before.poses);
    assert.deepEqual(source,before);
    assert.throws(()=>drawCast(source,{...plan,fps:12},opts),/frame rate/);
    const full=blocking('24 fps'+' | 1: Catch'.repeat(12));
    assert.equal(drawCast(newClip(),full,opts).clip.poses.length,12);
  }
});

test('the falling letter stays in stage space until the actual catching hand intercepts it',()=>{
  const scene=blocking('24 fps | 6: Watch | 2: Jump | 4: Catch | 2: Land');
  const opts={actor:'courier',theme:'night',scenery:true,prop:'letter'};
  const boxes=()=>drawCast(newClip(),scene,opts).clip.poses.map(p=>p.ink.find(s=>s.tool==='fillBox').xy);
  const midway=([x,,u])=>(x+u)/2;
  const waving=drawCast(newClip(),blocking('24 fps | 4: Wave | 5: Stand'),opts).clip;
  const height=pose=>pose.ink.find(s=>s.tool==='fillBox').xy[1];
  assert.ok(height(waving.poses[0])+1000<height(waving.poses[1]),'Wave raises the forward hand above the resting hand');
  const first=boxes();
  Object.assign(scene.poses[0],{x:100});
  Object.assign(scene.poses[1],{x:-100,flip:true});
  const second=boxes();
  for(let i=0;i<2;i++)assert.ok(Math.abs(midway(first[i])-midway(second[i]))<1);
  assert.ok(Math.abs(midway(second[1])-(midway(second[0])*.25+midway(second[2])*.75))<1);
  Object.assign(scene.poses[2],{x:80,flip:true});
  const alternate=boxes();
  assert.ok(Math.abs(midway(alternate[1])-(midway(alternate[0])*.25+midway(alternate[2])*.75))<1);
  assert.ok(alternate.flat().every(value=>value>=0&&value<=10000));
});

test('a phone can direct one exposure, cancel, add in a single undo and reopen saved drawings',
  {skip:!browser,timeout:35000},async t=>{
    const {s,p,cookie,origin,path}=await host(t);
    const {chromium}=await import('playwright-core');
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
    t.after(()=>app.close());
    const page=await app.newPage({viewport:{width:360,height:800},hasTouch:true});
    const [name,value]=cookie.split('='),errors=[];
    await page.context().addCookies([{url:origin,name,value}]);
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(6000);
    const cel=k=>page.locator('[data-cel="'+k+'"]');
    const el=k=>page.locator('[data-act="'+k+'"]');
    const dialog=page.locator('dialog[data-performer]');
    const fits=async()=>assert.ok(await dialog.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    const from=savePlan(s,p,'cel');
    await page.goto(origin+path+'?from='+from);
    await cel('crew').tap();
    const sheet='12 fps | 3: Crouch | 3: Jump | 2: Contact | 4: Land';
    await cel('plan').fill(sheet);
    await cel('direct-sheet').tap();
    await dialog.waitFor();
    await fits();
    assert.ok(await el('strip').locator('button').first().evaluate(b=>
      b.lastChild.getBoundingClientRect().top>=b.firstChild.getBoundingClientRect().bottom));
    await el('actor').selectOption('pip');
    await el('prop').selectOption('letter');
    await el('strip').locator('button').nth(2).tap();
    await el('action').selectOption('catch');
    await el('hold').fill('0');
    assert.ok(await el('add').isDisabled());
    await el('hold').fill('3');
    await el('flip').check();
    await el('duplicate').tap();
    assert.equal(await el('strip').locator('button').count(),5);
    await el('undo').tap();
    assert.equal(await el('strip').locator('button').count(),4);
    await el('cancel').tap();
    assert.equal(await cel('plan').inputValue(),sheet);
    assert.ok(await cel('undo').isDisabled());
    await cel('direct-sheet').tap();
    assert.equal(await el('action').inputValue(),'catch');
    await el('play').tap();
    assert.equal(await el('play').innerText(),'Pause');
    await el('add').tap();
    await dialog.waitFor({state:'hidden'});
    await cel('undo').tap();
    assert.ok(await cel('undo').isDisabled());
    await cel('redo').tap();
    await cel('save').tap();
    await page.waitForURL(/cels\/[^/]{36}$/);
    const saved=s.cels.open(p,page.url().split('/').at(-1));
    assert.equal(saved.workflow,from);
    assert.deepEqual(saved.clip.poses.map(p=>p.hold),[3,3,3,4]);
    assert.equal(saved.clip.poses[2].note,'Contact');
    assert.ok(saved.clip.poses.every(p=>p.ink.length&&p.paint.length));
    await page.reload();
    assert.equal(await cel('name').inputValue(),'Kitten');
    assert.deepEqual(errors,[]);
  });

test('draw, duplicate, animate, reopen and export exact transparent pixels and timing across desktop and phone',
  {skip:!browser,timeout:36000},async t=>{
  const {s,p,cookie,origin,path}=await host(t);
  const from=savePlan(s,p,'cel');
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:1360,height:850},hasTouch:true,acceptDownloads:true});
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name,value}]);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(4800);
  const el=k=>page.locator('[data-cel="'+k+'"]');
  const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const drag=async(tool,x0,y0,x1,y1)=>{
    await page.locator('[data-tool="'+tool+'"]').click();
    const b=await el('pad').boundingBox();
    await page.mouse.move(b.x+b.width*x0,b.y+b.height*y0);
    await page.mouse.down();
    await page.mouse.move(b.x+b.width*x1,b.y+b.height*y1,{steps:6});
    await page.mouse.up();
  };
  const download=async key=>{
    const item=page.waitForEvent('download');
    await page.locator('[data-file="'+key+'"]').click();
    return readFile(await (await item).path());
  };
  await page.goto(origin+path.replace('/cels','/workspace/')+from);
  await page.getByRole('link',{name:'Open Cel Studio'}).click();
  await page.waitForURL(origin+path+'?from='+from);
  await fits();
  await el('name').fill('Line of action');await el('name').blur();
  await drag('fillOval',.19,.38,.31,.62);
  await el('copy').click();await drag('move',.25,.5,.75,.5);
  await el('prev').click();
  await page.locator('.ce-tween summary').click();
  await el('count').fill('3');await el('tween').click();
  const count=async n=>assert.equal(await el('strip').locator('button').count(),n);
  await count(5);await el('undo').click();await count(2);await el('redo').click();await count(5);
  await el('play').click();await page.waitForFunction(()=>document.querySelector('[data-cel=seek]').value!=='1');
  await el('play').click();
  await el('save').click();
  await page.waitForURL(/cels\/[^/]{36}$/);
  const saved=s.cels.open(p,page.url().split('/').at(-1));
  assert.equal(saved.frames,7);assert.equal(saved.workflow,from);
  assert.equal(saved.clip.name,'Line of action');
  await page.reload();await el('strip').locator('button').first().waitFor();
  await count(5);
  await el('grid').click();
  await page.locator('#export summary').click();
  const file=await download('editable');
  assert.deepEqual(JSON.parse(file),saved.clip);
  const atlas=JSON.parse(await download('atlas'));
  assert.deepEqual(atlas.poses.map(x=>x.hold),[2,1,1,1,2]);
  const png=await download('sheet');
  const result=await page.evaluate(async({data,atlas})=>{
    const image=await createImageBitmap(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt())]));
    const sheet=document.createElement('canvas');sheet.width=image.width;sheet.height=image.height;
    const ctx=sheet.getContext('2d');ctx.drawImage(image,0,0);
    const alpha=(i,x)=>ctx.getImageData(atlas.poses[i].x+x,atlas.poses[i].y+72,1,1).data[3];
    return [image.width,image.height,alpha(0,64),alpha(0,128),alpha(2,128),alpha(4,192),alpha(4,64)];
  },{data:png.toString('base64'),atlas});
  assert.deepEqual(result,[atlas.width,atlas.height,255,0,255,255,0]);
  await page.setViewportSize({width:375,height:812});
  await fits();
  await el('focus').click();
  await page.locator('[data-tool=pen]').click();
  await el('pad').tap();
  await el('undo').click();
  await el('focus').click();
  await el('crew').click();
  await el('plan').fill('24 fps | 6: Arc | 4: Settle');
  assert.match(await el('timing').innerText(),/2 drawings · 10 frames/);
  await el('apply').click();await count(7);
  assert.equal(await el('note').inputValue(),'Arc');
  await el('hold').fill('9');await el('hold').blur();
  await el('save').click();
  await page.waitForURL(u=>u.pathname.startsWith(path+'/')&&!u.pathname.endsWith(saved.id));
  assert.equal(s.cels.open(p,page.url().split('/').at(-1)).frames,20);
  await el('file').setInputFiles({name:'action.cels.json',mimeType:'application/json',buffer:file});
  await page.waitForFunction(()=>document.querySelector('[data-cel=strip]').children.length===5);
  await el('save').click();
  await page.waitForURL(/cels\/[^/]{36}$/);
  assert.equal(s.cels.page(p).rows[0].version,1);
  await fits();

  // Late imports cannot replace a more recent save or erase active work.
  await page.evaluate(()=>{
    const read=File.prototype.text;
    File.prototype.text=function(){
      if(this.name!=='slow.json')return read.call(this);
      return new Promise(resolve=>{
        window.resumeRead=()=>read.call(this).then(value=>{
          resolve(value);
          return new Promise(done=>requestAnimationFrame(()=>done()));
        });
      });
    };
  });
  const open=async(name,caption)=>el('file').setInputFiles({name,mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({...newClip(),name:caption}))});
  await open('slow.json','Stale import');
  await open('fast.json','Selected action');
  await page.waitForFunction(()=>document.querySelector('[data-cel=name]').value==='Selected action');
  await el('save').click();await page.waitForURL(/cels\/[^/]{36}$/);
  await page.evaluate(()=>window.resumeRead());
  assert.equal(await el('name').inputValue(),'Selected action');
  let prompts=0;
  page.on('dialog',async dialog=>{prompts++;await dialog.dismiss();});
  await open('slow.json','Second stale import');
  await el('name').fill('Keep typing');
  await page.evaluate(()=>window.resumeRead());
  assert.equal(prompts,1);
  assert.equal(await el('name').inputValue(),'Keep typing');
  assert.deepEqual(errors,[]);
});
