import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uid} from 'node:crypto';
import {once} from 'node:events';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,readdir,readFile,writeFile,rm} from 'node:fs/promises';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {inspectMedia} from '../src/inspect-media.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {atFrame} from '../src/story-lab/first-look.mjs';
import {openingFilm} from '../src/story-lab/first-cut.mjs';
import {filmCaptions,filmStamp} from '../src/story-lab/film.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const active=!!chrome&&process.env.GAMEBRAIN_TEST_FFMPEG==='1';
const example={opening:'Before <the rain>.',clue:'The sky blinked & sighed.',look:'coast',frames:49};

test('the same reveal frame opens the second shot, caption and player view',()=>{
  const plan=openingFilm({...example,private:'studio notes'});
  assert.ok(!JSON.stringify(plan).includes('studio notes'));
  assert.equal(plan.frames,121);
  assert.equal(plan.fps,24);
  for(const s of plan.shots){
    assert.equal(atFrame(plan.clip,s.start).line,s.line);
    assert.equal(atFrame(plan.clip,s.end-1).line,s.line);
  }
  assert.equal(filmCaptions(plan),'WEBVTT\n\n1\n00:00:00.000 --> 00:00:02.042\nBefore &lt;the rain&gt;.\n\n'+
    '2\n00:00:02.042 --> 00:00:05.042\nThe sky blinked &amp; sighed.\n');
  assert.equal(openingFilm({...example,frames:360}).frames,432);
});

async function fixture(t,worker){
  const folder=await mkdtemp(join(tmpdir(),'gb-first-film-'));
  const store=openStudio(':memory:'),key=uid();
  const p=store.exploreIdea({requestId:uid(),brief:'Private opening. A private reveal. Do not send this.'});
  const scratchRoot=join(folder,'work');
  const filmPrinter=worker??createFilmPrinter({enabled:active,browser:chrome,scratchRoot});
  const server=createStudioServer({store,filmPrinter,accessKey:key,runner:{}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    const done=once(server,'close');
    server.close();server.closeAllConnections();await done;store.close();
    await rm(folder,{recursive:true,force:true,maxRetries:3});
  });
  const origin='http://127.0.0.1:'+server.address().port,desk='/studio/projects/'+p+'/story-lab/moment',url=desk+'/film';
  let cookie='';
  const send=(path,fields,auth=true,from=origin)=>fetch(origin+path,{method:fields?'POST':'GET',
    headers:{cookie:auth?cookie:'',Origin:from},redirect:'manual',body:fields&&new URLSearchParams(fields)});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  const room=async(width=320)=>{
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width,height:760},hasTouch:true,isMobile:width<700});
    const errors=[],posts=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('request',req=>{
      if(!req.url().startsWith(origin+'/'))errors.push('Outside connection.');
      if(req.method()==='POST')posts.push([req.url(),Object.fromEntries(new URLSearchParams(req.postData()))]);
    });
    page.setDefaultTimeout(8000);
    await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
    await page.goto(origin+desk+'#opening');
    const get=k=>page.locator('[data-print-'+k+']'),field=k=>page.locator('[data-look-'+k+']');
    await field('first').fill(example.opening);
    await field('last').fill(example.clue);
    await field('delay').fill(String(example.frames));
    await page.locator('.look-export summary').tap();
    return {page,field,get,errors,posts};
  };
  return {store,p,origin,desk,url,send,folder,filmPrinter,scratchRoot,room};
}

test('only the owner can request this private film and only a matching receipt can return a file',async t=>{
  const id=uid(),fields={id,...example},jobs=[];
  let current;
  const worker={ready:true,progress:key=>key===current?{done:2,total:121}:null,print:async task=>{
    task.check();
    current=task.key;
    jobs.push(task);
    const path=join(folder,'stub.mp4');
    await writeFile(path,'fixture');
    const report={version:1,status:'verified',closed:true,elapsed:5,runtime:'Chromium 129',budget:1000,
      stamp:filmStamp(task.plan),frames:121,fps:24,branch:'opening',bytes:7};
    if(jobs.length===1)report.stamp='mismatched';
    return task.save({path},report);
  }};
  const {store,send,url,p,folder}=await fixture(t,worker);
  const progress=url+'?progress='+id;
  assert.notEqual((await send(url,fields,false)).status,200);
  assert.notEqual((await send(progress,undefined,false)).status,200);
  assert.notEqual((await send(url,fields,true,'https://example.invalid')).status,200);
  assert.equal((await send(progress,fields)).status,405);
  assert.equal((await send(url)).status,400);
  for(const changes of [{id:'a'},{frames:'49.0'},{frames:'049'},{frames:11},{frames:361},{look:'other'},{clue:''},
      {opening:' '.repeat(4)},{opening:'x'.repeat(131)},{brief:'Private'}, {clue:'One\u0000'}])
    assert.equal((await send(url,{...fields,...changes})).status,400);
  assert.deepEqual(jobs,[]);
  assert.equal((await send(url,fields)).status,409);
  const result=await send(url,fields);
  assert.equal(result.status,200);
  assert.equal(result.headers.get('content-type'),'video/mp4');
  assert.equal(result.headers.get('cache-control'),'no-store');
  assert.equal(result.headers.get('x-gamebrain-frames'),'121');
  assert.equal(await result.text(),'fixture');
  assert.equal(jobs[1].source,'opening');
  assert.deepEqual(jobs[1].plan,openingFilm(example));
  assert.equal(current,'opening/'+p+'/'+id);
  assert.deepEqual(await (await send(progress)).json(),{done:2,total:121});
  assert.equal(await (await send(url+'?progress='+uid())).json(),null);
  assert.deepEqual(store.storyLab.list(p),[]);
  assert.deepEqual(store.missions.list(p),[]);
});

test('the print worker rejects changed shots and partial ranges before launching a browser',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'gb-no-film-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const printer=createFilmPrinter({scratchRoot:folder,browser:join(folder,'no-browser'),enabled:true});
  const task={source:'opening',plan:openingFilm(example),key:'preview',check(){assert.fail('unexpected print')}};
  await assert.rejects(printer.print({...task,plan:{...task.plan,shots:[]}}),/two-line preview/);
  await assert.rejects(printer.print({...task,range:{start:0,end:49,offset:0,total:49}}),/frame range/);
  assert.deepEqual(await readdir(folder),[]);
});

test('a phone downloads a checked film and exact captions, then invalidates both links on edit',
  {skip:!active,timeout:90000},async t=>{
  const {origin,p,store,room,folder,url,filmPrinter,scratchRoot}=await fixture(t);
  const {page,get,field,errors,posts}=await room();
  assert.equal(posts.length,0);
  await get('start').tap();
  await get('link').waitFor({state:'visible',timeout:52000});
  assert.match(await get('note').innerText(),/121 frames/u);
  assert.ok(await page.locator('.look-studio').evaluate(el=>el.scrollWidth<=el.clientWidth));
  assert.equal(posts.length,1);
  const [[endpoint,{id,...body}]]=posts;
  assert.equal(endpoint,origin+url);
  assert.deepEqual(body,{...example,frames:'49'});
  assert.match(id,/^[a-f0-9-]{36}$/u);
  const download=async(name,suffix)=>{
    const [result]=await Promise.all([page.waitForEvent('download'),get(name).tap()]);
    assert.equal(result.suggestedFilename(),'gamebrain-opening.'+suffix);
    const dest=join(folder,result.suggestedFilename());
    await result.saveAs(dest);
    return dest;
  };
  const video=await download('link','mp4');
  const captions=await download('cues','vtt');
  const [picture,sound]=(await inspectMedia(video,{formatWhitelist:'mov'})).streams;
  assert.deepEqual([picture.width,picture.height,picture.codec,picture.frameRate,picture.frameCount,sound.codec],
    [1280,720,'h264','24/1',121,'aac']);
  assert.equal(await readFile(captions,'utf8'),filmCaptions(openingFilm(example)));
  assert.equal(filmPrinter.progress('opening/'+p+'/'+id),null);
  assert.deepEqual(await readdir(scratchRoot),[]);
  await field('last').fill('Another line.');
  for(const name of ['link','cues']){
    assert.equal(await get(name).getAttribute('href'),null);
    assert.ok(await get(name).isHidden());
  }
  assert.ok(await get('start').isEnabled());
  assert.deepEqual(store.storyLab.list(p),[]);
  assert.deepEqual(store.missions.list(p),[]);
  assert.deepEqual(errors,[]);
});

test('an offline-only host explains the missing worker and can still save the editable file',
  {skip:!chrome,timeout:30000},async t=>{
  const {room}=await fixture(t,{ready:false});
  const {page,get,field,errors,posts}=await room(1210);
  assert.equal(await get('start').count(),0);
  assert.match(await page.locator('.look-export').innerText(),/local film rendering/u);
  assert.ok(await field('file').isEnabled());
  assert.deepEqual(errors,[]);
  assert.deepEqual(posts,[]);
});

test('cancel, edited cuts, sign-in expiry and incomplete replies cannot offer the wrong download',
  {skip:!chrome,timeout:42000},async t=>{
  const {room}=await fixture(t,{ready:true,progress:()=>null});
  const {page,get,field,errors}=await room(1250);
  const pending=[];
  await page.route('**/moment/film',route=>{pending.push(route)});
  async function hold(){
    const waiting=page.waitForRequest(r=>r.url().endsWith('/moment/film'));
    await get('start').click();
    await waiting;
    assert.ok(await get('stop').isVisible());
    return pending.shift();
  }
  const late=await hold();
  await field('delay').fill('72');
  const stub={body:Buffer.from('stub'),headers:{'Content-Type':'video/mp4','Content-Length':'4','X-GameBrain-Frames':'121'}};
  await late.fulfill(stub);
  assert.match(await get('note').innerText(),/preview changed/u);
  const stop=await hold();
  await get('stop').click();
  await stop.fulfill(stub);
  assert.match(await get('note').innerText(),/Stopped/u);
  await (await hold()).fulfill({status:401,body:'Expired'});
  await get('note').filter({hasText:'Sign in'}).waitFor();
  await (await hold()).fulfill(stub);
  await get('note').filter({hasText:'Could not finish'}).waitFor();
  await (await hold()).fulfill({status:409,body:'A job is already running.'});
  await get('note').filter({hasText:'busy'}).waitFor();
  assert.ok(await get('link').isHidden()&&await get('cues').isHidden());
  assert.equal(await field('delay').inputValue(),'72');
  assert.ok(await get('start').isEnabled());
  assert.deepEqual(errors,[]);
});
