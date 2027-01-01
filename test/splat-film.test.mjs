import { once } from 'node:events';
import { mkdtemp,rm,readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash,randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { openStudio } from '../src/studio-store.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createFilmPrinter } from '../src/film-print/printer.mjs';
import { scorePass } from '../src/splats/music.mjs';
import { track,picture,attest,stamp,soundtrack } from '../src/splats/delivery.mjs';
import { orrery } from '../src/splats/example.mjs';
import { decode } from '../src/splats/input.mjs';
import { cameraPlan,firstWalk } from '../src/splats/plan.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const mix={room:'gallery',score:51,feet:75};
const project=(store,media='game')=>store.createProject({media,title:'Clock',creator:'Studio',description:'Follow a planet'});

test('different surfaces, rooms and scores leave distinct signals aligned to the selected picture',()=>{
  const sample={stops:[0,47],frames:48,contacts:[]};
  const sound=(s,room='dry',feet=75,score=0)=>scorePass({...sample,contacts:[{frame:16,left:true,surface:s}]},{room,feet,score});
  const surfaces=['stone','wood','paving','gravel'].map(s=>sound(s));
  const stone=surfaces[0];
  assert.equal(stone.sha,sound('stone').sha);
  assert.equal(new Set(surfaces.map(s=>s.sha)).size,4);
  assert.notEqual(stone.sha,sound('stone','gallery').sha);
  assert.notEqual(sound('stone','courtyard').sha,sound('stone','gallery').sha);
  assert.equal(stone.pcm.length,96000);
  assert.equal(stone.wave().length,192044);
  assert.equal(sha(stone.wave().subarray(44)),stone.sha);
  assert.equal(stone.pcm.slice(0,32000).some(Boolean),false);
  assert.ok(stone.pcm.slice(32000,33600).some(v=>Math.abs(v)>1500));
  assert.equal(sound('stone','gallery',0).audible,false);
  assert.equal(sound('stone','gallery',0,51).audible,true);
  assert.ok(sound('stone','gallery',100,100).pcm.every(x=>Math.abs(x)<29000));
  for(const patch of [{room:'constructor'},{score:'1.5'},{feet:''},{score:101},{feet:-1}]){
    assert.throws(()=>scorePass(sample,{...mix,...patch}));
  }
});

function pass(store,p,n=3,climbs) {
  const model=decode(orrery(),'test.splat'),raw=firstWalk([14,7,14],true);
  const plan=cameraPlan({...raw,climbs,name:'Private title',stops:raw.stops.slice(0,n).map(stop=>({...stop,seconds:1}))});
  const source=store.captures.source(p,'orrery');
  const take=store.captures.save(p,{id:randomUUID(),key:source.key,stamp:source.stamp,
    latest:store.captures.list(p)[0]?.id??'',from:'',plan:JSON.stringify(plan)},model);
  const fields={...mix,review:randomUUID(),digest:take.digest};
  const approve=()=>store.captures.review(p,take.id,{id:fields.review,digest:take.digest,previous:'',
    frame:'12',note:'Private observation',decision:'approve',checked:'yes'});
  return {model,take,fields,approve};
}
test('a movie belongs to the exact listened mix, picture decision, private route and verified output',()=>{
  const store=openStudio(':memory:');
  try{
    const p=project(store),q=project(store,'film');
    const {model,take,fields,approve}=pass(store,p);
    const movies=store.splatFilms;
    const current=()=>movies.approved(p,take.id,fields.review,take.digest);
    assert.throws(current);
    approve();current();
    const sound=track(take,fields);
    fields.audio=sound.digest;
    for(const changed of [{review:randomUUID()},{audio:'x'},{room:'dry'},{score:20}]){
      assert.throws(()=>picture(take,model,{...fields,...changed}));
    }
    assert.throws(()=>picture(take,{...model,count:200},fields));
    const film=picture(take,model,fields);
    assert.equal(film.version,2);
    assert.deepEqual(Object.keys(film).sort(),['branch','data','fps','frames','images','version']);
    assert.deepEqual(soundtrack(film),sound.score.pcm);
    assert.throws(()=>attest({...film}));
    assert.throws(()=>attest(film,{...fields,review:randomUUID()}));
    const file={id:randomUUID(),kind:'video',preview:'video/mp4',filename:'splat-film.mp4',size:1333,sha256:'2'.repeat(64)};
    const report={status:'verified',version:1,closed:true,runtime:'Chromium 159.0',branch:'splat',
      fps:24,frames:48,elapsed:2000,budget:90000,bytes:file.size,stamp:stamp(film)};
    const keep=(changes={},source=film)=>movies.save(p,take.id,fields,source,file,{...report,...changes});
    for(const patch of [{frames:47},{fps:25},{stamp:'0'.repeat(64)},{branch:'story'},{closed:false}])assert.throws(()=>keep(patch));
    const saved=keep();
    assert.deepEqual(keep(),saved);
    assert.throws(()=>movies.open(q,take.id));
    assert.equal(movies.open(p,take.id).id,saved.versionId);
    assert.equal(movies.open(p,take.id).pinned,1);
    assert.deepEqual(movies.open(p,take.id).mix,mix);
    store.captures.review(p,take.id,{id:randomUUID(),previous:fields.review,digest:take.digest,frame:'16',note:'Recheck',decision:'hold'});
    assert.throws(current);assert.throws(()=>keep());
    assert.equal(movies.open(p,take.id).review,fields.review);
    film.images[0].up+=1;
    assert.throws(()=>attest(film));
  }finally{store.close();}
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
async function visit(t,printer){
  const dir=await mkdtemp(join(tmpdir(),'gb-orrery-')),path=join(dir,'studio.sqlite');
  const store=openStudio(path),accessKey=randomUUID();
  const libraryFiles=createLibraryFiles({storageDirectory:join(dir,'library')});
  const filmPrinter=printer??createFilmPrinter({enabled:true,browser:chrome,scratchRoot:join(dir,'stage')});
  const server=createStudioServer({store,libraryFiles,accessKey,filmPrinter,runner:{},missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  t.after(async()=>{
    const ready=once(server,'close');server.close();server.closeAllConnections();await ready;
    store.close();await rm(dir,{recursive:true,force:true,maxRetries:3});
  });
  const p=project(store,'film'),{take,fields,approve}=pass(store,p,3,[
    {east:2.85,north:-5.28,x:.7,y:-5.31,rise:.32,width:2,landing:3,steps:2}]);
  const base='/studio/projects/'+p+'/splats/'+take.id;
  const send=(path,form,cookie='',from=origin)=>fetch(origin+path,{redirect:'manual',
    headers:{origin:from,cookie},method:'POST',body:new URLSearchParams(form)});
  const login=await send('/studio/sign-in',{key:accessKey});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  return {p,path,dir,base,store,fields,take,approve,origin,send,cookie,accessKey};
}

test('a picture hold during production prevents retention and any stale render attempt',async t=>{
  let interrupt,calls=0;
  const {p,store,base,take,fields,approve,send,cookie}=await visit(t,{ready:true,
    async print({plan,source,check}){
      assert.equal(source,'splat');assert.equal(plan.frames,48);
      calls++;check();interrupt();check();
    }});
  const path=base+'/listen';
  assert.equal((await send(path,fields,cookie)).status,409);
  approve();
  assert.equal((await send(path,fields,cookie,'https://elsewhere.invalid')).status,403);
  assert.equal((await send(path,fields)).status,401);
  const sound=await send(path,fields,cookie);
  assert.equal(sound.status,200);
  assert.equal(sound.headers.get('cache-control'),'no-store');
  const hash=sound.headers.get('x-audition');
  const bytes=Buffer.from(await sound.arrayBuffer());
  assert.equal(bytes.toString('ascii',0,4),'RIFF');
  assert.deepEqual(bytes,track(take,fields).score.wave());
  const render={...fields,audio:hash,confirm:'yes'};
  for(const patch of [{confirm:'no'},{room:'dry'},{review:randomUUID()},{digest:'bad'},{audio:'missing'}])
    assert.equal((await send(base+'/render',{...render,...patch},cookie)).status,409);
  assert.equal(calls,0);
  interrupt=()=>store.captures.review(p,take.id,{id:randomUUID(),previous:fields.review,digest:take.digest,
    frame:'16',note:'Hold that version',decision:'hold'});
  assert.equal((await send(base+'/render',render,cookie)).status,409);
  assert.equal((await send(base+'/render',render,cookie)).status,409);
  assert.equal(calls,1);
  assert.equal(store.splatFilms.open(p,take.id),null);
});

test('phone-width sound check plays to the last frame, invalidates edits, renders and opens the exact verified film',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:162000},async t=>{
    const {p,dir,path,base,store,take,approve,origin,accessKey}=await visit(t);
    approve();
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
    const errors=[];
    page.setDefaultTimeout(13000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+base);
    const by=k=>page.locator('[data-splats] [data-'+k+']');
    const confirm=by('mix').locator('[name=confirm]');
    await page.waitForFunction(()=>document.querySelector('[data-metrics]')?.textContent.includes('foot cues'));
    assert.ok(await confirm.isDisabled());
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
    // Stop on the first advancing device frame. A round trip to the test
    // controller on a software GPU can outlast this two-second sound clip.
    await page.evaluate(()=>{
      const clock=document.querySelector('[data-splats] [data-time]');
      const observer=new MutationObserver(()=>{
        const f=document.querySelector('[data-splats] [data-frame]').valueAsNumber;
        const button=document.querySelector('[data-splats] [data-play]');
        if(f>0&&button.textContent==='Stop mix'){
          observer.disconnect();button.click();
        }
      });
      observer.observe(clock,{childList:true});
    });
    await by('audition').tap();
    await page.waitForFunction(()=>document.querySelector('[data-listening]').textContent.startsWith('Stopped.'));
    assert.ok(await confirm.isDisabled());
    await by('audition').tap();
    await by('wav').waitFor();
    assert.equal(await by('frame').inputValue(),'47');
    assert.equal(await confirm.isEnabled(),true);
    await confirm.check();
    await by('mix').locator('[name=room]').selectOption('dry');
    assert.ok(await by('create').isDisabled());
    assert.ok(await confirm.isDisabled());
    await by('mix').locator('[name=feet]').fill('52');
    await by('audition').tap();
    await by('wav').waitFor();
    await confirm.check();
    await by('create').tap();
    await page.waitForFunction(()=>document.querySelector('[data-mix] [name=room]')?.disabled===true);
    await by('film-output').waitFor({timeout:108000});
    // The pause point is inside F24. Confirm the picture presented by
    // Chromium as well as the player's position on the 24 fps clock.
    await page.evaluate(()=>{
      const video=document.querySelector('[data-film-output] video');
      const presented=(_,frame)=>{
        video.dataset.presented=String(Math.round(frame.mediaTime*24));
        if(video.dataset.presented!=='24')video.requestVideoFrameCallback(presented);
      };
      video.requestVideoFrameCallback(presented);
    });
    await by('film-frame="24"').tap();
    await page.waitForFunction(()=>{
      const v=document.querySelector('[data-film-output] video');
      return v.paused&&!v.seeking&&Math.floor(v.currentTime*24)===24&&v.dataset.presented==='24';
    });
    assert.equal(await by('film-frame="24"').getAttribute('aria-pressed'),'true');
    const movie=store.splatFilms.open(p,take.id);
    assert.equal(movie.report.frames,48);assert.equal(movie.mix.room,'dry');assert.equal(movie.mix.feet,52);
    const file=await page.request.get(origin+await page.getByRole('link',{name:'Download MP4'}).getAttribute('href'));
    assert.equal(sha(await file.body()),movie.sha256);
    const again=openStudio(path);
    try{assert.deepEqual(again.splatFilms.open(p,take.id),movie);}finally{again.close();}
    assert.deepEqual(await readdir(join(dir,'stage')),[]);
    await page.getByRole('link',{name:'Edit recording',exact:true}).tap();
    await page.waitForFunction(()=>document.querySelector('[data-recording-editor] [name=to]')?.value==='48');
    assert.equal(await page.locator('[name=main]').inputValue(),movie.id);
    assert.deepEqual(errors,[]);
  });

test('reopening an approved pre-adaptive pass preserves the old viewer and movie while a copy gets a fresh review',async t=>{
  const {DatabaseSync}=await import('node:sqlite');
  const dir=await mkdtemp(join(tmpdir(),'gb-splat-history-')),path=join(dir,'studio.sqlite');
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:4}));
  const original=openStudio(path),p=project(original);
  const {model,take,fields,approve}=pass(original,p);
  assert.equal(take.renderer,2);
  approve();original.close();
  const db=new DatabaseSync(path);
  const {key,stamp:asset,plan,report,id,version,parent}=take;
  const record=JSON.stringify({key,stamp:asset,plan,report});
  const legacy=stamp([p,id,version,parent,record]);
  db.prepare('UPDATE splat_walk SET record=?,digest=? WHERE id=?').run(record,legacy,id);
  db.close();
  const store=openStudio(path);
  try{
    const s=store.captures,prior=s.open(p,id);
    assert.equal(prior.renderer,1);
    assert.equal(s.notes(p,id)[0].decision,'approve');
    const replay={...fields,digest:legacy};
    assert.throws(()=>picture(prior,model,replay),/mix changed/);
    replay.audio=track(prior,replay).digest;
    assert.equal(picture(prior,model,replay).version,1);
    const edit={id:randomUUID(),key,stamp:asset,plan:JSON.stringify(plan),latest:id,from:id};
    const copy=s.save(p,edit,model);
    assert.equal(copy.renderer,2);
    assert.deepEqual(s.notes(p,copy.id),[]);
    assert.equal(s.open(p,id).renderer,1);
    assert.equal(s.save(p,{...edit,id,from:'',latest:''},model).renderer,1);
  }finally{store.close();}
});
