import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash,randomUUID as id} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rm,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {studio} from './fixtures/scene-studio.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {beats,findChanges} from '../src/register/changes.mjs';
import {samples} from '../src/register/strip.mjs';
import {cueShots} from '../src/review-copy/moment.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';

const input=(file,extra={})=>({request:id(),file,reference:'',stage:'test',delta:'Hold one beat.',start:'0.25',end:'1.25',...extra});
const decision=(extra={})=>({request:id(),decision:'keep',note:'Hand comes into light.',mark:'0',expected:'0',...extra});
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const noop=()=>{};
function slate(store,p,picture='Look at the light.'){
  const b=store.storyboards;
  const board=b.create(p,{requestId:id(),title:'Bridge',format:'landscape',intent:'Wait for the signal.'});
  const shot=id(),reverse=id();
  b.update(p,board,'add',shot,{expected:'1',title:'Signal',picture,notes:'Hold the wind.'});
  b.update(p,board,'add',reverse,{expected:'2',title:'Reverse',picture:'One hand.'});
  const anchor={board,shot,version:3};
  const set=store.references.save(p,{id:id(),title:'North light',method:'hybrid',action:'Wait.',
    keep:'Lamp left.',avoid:'Crowds',rows:[],anchor});
  function pin(title,bytes=Buffer.from(title)){
    const file=id();
    const {assetId}=store.library.save(null,{title,credit:'Author',label:'Work print',rights:'Original'},
      {id:file,filename:'private-name.mp4',kind:'video',preview:'video/mp4',size:bytes.length,
        sha256:createHash('sha256').update(bytes).digest('hex')});
    store.library.pin(p,assetId,file);
    return file;
  }
  return {anchor,board,b,shot,reverse,pin,set,log:store.takes};
}

test('project footage distinguishes the exact version, cuts, latest take decision, variants and notebook',async t=>{
  const {store,p,send,other}=await studio(t);
  const {log,pin,anchor}=slate(store,p,'Private camera direction.');
  const path='/studio/projects/'+p+'/content/footage';
  const view=()=>store.content.assembly.footage(p);
  assert.match(await (await send(path)).text(),/Bring in a first shot/);
  assert.equal((await send(path,{},true)).status,405);
  assert.equal((await send(path+'?clip=x')).status,400);
  const visitor=await send(path,null,false);
  assert.equal(visitor.status,303);
  assert.equal(visitor.headers.get('location'),'/studio/sign-in');
  const file=pin('Bird <img>'),sameBytes=pin('Another shot',Buffer.from('Bird <img>'));
  const {asset_id,sha256}=store.library.videoSource(p,file);
  store.library.pin(other,asset_id,file);
  const room=store.content.create(other,{title:'Another project only',format:'portrait'});
  store.content.addClip(other,room,{versionId:file,start:'0',end:'1'});
  const shot=await log.log(p,anchor,input(file),noop,noop);
  log.review(p,shot.id,decision({decision:'fix'}));
  log.review(p,shot.id,decision({expected:'1'}));
  const notes=store.frameNotes.save(p,file,{digest:sha256,parent:null,clock:{fps:24,frames:48,width:1280,height:720,duration:2},
    notes:[{id:'note-1',frame:23,category:'audio',text:'Private words.',resolved:false,marks:[]}]});
  const first=store.assetRegister.save(p,{request:id(),mode:'add',role:'plate',name:'Night sky',
    file,prior:'',state:'Clouds',cue:'Preserve the blue.'});
  store.assetRegister.save(p,{request:id(),mode:'update',role:'plate',name:'Night sky',
    file:sameBytes,prior:first.id,state:'Storm',cue:'Keep the horizon.'});
  const cut=store.content.create(p,{title:'Storm front',format:'landscape'});
  for(const [versionId,start,end] of [[file,'0','0.5'],[sameBytes,'1','1.4'],[file,'1.5','2']])
    store.content.addClip(p,cut,{versionId,start,end});
  const rows=view(),a=rows.find(r=>r.id===file),b=rows.find(r=>r.id===sameBytes);
  assert.equal(rows.length,2);
  assert.deepEqual(a.cuts.map(c=>[c.position,c.start,c.end]),[[1,0,500],[3,1500,2000]]);
  assert.deepEqual(a.takes.map(t=>[t.slate,t.shotTitle,t.status]),[['S01-C01-T01','Signal','Keeper']]);
  assert.equal(a.review.id,notes.id);
  assert.deepEqual(a.variants.map(v=>v.code),['PL01 v1']);
  assert.deepEqual(b.variants.map(v=>v.code),['PL01 v2']);
  assert.ok(!b.takes.length&&!b.review&&!b.mark);
  assert.equal(b.cuts.length,1);
  const html=await (await send(path)).text();
  assert.doesNotMatch(html,/Another project only|Private words|Hand comes|Preserve the blue|Private camera direction|Bird <img>/);
  assert.doesNotMatch(JSON.stringify(store.content.assembly.footage(other)),/PL01|Storm front|S01-C01/);
  store.library.unpin(p,file);
  assert.deepEqual(view().map(f=>f.id),[sameBytes]);
});

test('search project footage offline in the tab and load only the chosen marked video on mobile',
  {skip:!chrome||!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:45000},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-footage-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const libraryFiles=createLibraryFiles({storageDirectory:dir});
  const {origin,p,store,accessKey}=await studio(t,{libraryFiles});
  const {log,pin,anchor}=slate(store,p);
  const file=id(),path=join(dir,file);
  await promisify(execFile)('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=24',
    '-frames:v','24','-threads','2','-c:v','libx264','-f','mp4',path]);
  const bytes=await readFile(path),sha256=createHash('sha256').update(bytes).digest('hex');
  store.library.pinReviewedMovie(p,{label:'24 frames · 24 fps · silent',title:'Beacon',tool:'GameBrain · First pass upload',
    credit:'First pass · Reference f14 · MP4 '+sha256,rights:'Private'},
    {id:file,kind:'video',filename:'first-pass.mp4',preview:'video/mp4',size:bytes.length,sha256},noop);
  const shot=await log.log(p,anchor,input(file,{start:'0',end:'1'}),noop,noop);
  log.review(p,shot.id,decision());
  const cut=store.content.create(p,{title:'Dawn',format:'landscape'});
  for(const start of ['0','0.2'])store.content.addClip(p,cut,{versionId:file,start,end:'0.9'});
  store.library.pinReviewedMovie(p,{label:'3 frames · 60 fps · silent',title:'Blink',tool:'GameBrain · Titles and captions',
    credit:'Captioned preview · First hold f1 · MP4 '+sha256,rights:'Private'},
    {id:id(),kind:'video',filename:'captioned.mp4',preview:'video/mp4',size:bytes.length,sha256},noop);
  for(let i=0;i<240;i++)pin('Camera '+i);
  const browser=await (await import('playwright-core')).chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const errors=[],seen=[],get=k=>page.locator('[data-fp-'+k+']');
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/studio/projects/'+p+'/content/footage');
  page.on('request',r=>seen.push(r.url()));
  await get('count').filter({hasText:'242 clips'}).waitFor();
  await get('next').tap();
  assert.match(await get('count').innerText(),/11–20/);
  await get('search').fill('Blink');
  await get('list').getByText('Blink').tap();
  assert.equal(await get('work').getByText('Start a cut').count(),0);
  assert.match(await get('status').innerText(),/at least 0\.1 seconds/);
  await get('back').tap();
  await get('search').fill('Dawn S01-c01-t01');
  await get('filter').selectOption('keep');
  assert.equal(await get('count').innerText(),'1 clip');
  await get('list').getByText('Beacon').tap();
  assert.equal(await get('uses').locator('li').count(),3);
  assert.ok(await get('uses').getByText('S01-C01-T01 · Signal').getAttribute('href').then(x=>x.endsWith('#take-'+shot.id)));
  assert.deepEqual(seen,[]);
  await get('screen').getByText('See frame 15').tap();
  await get('status').filter({hasText:'Marked frame 15 of 24'}).waitFor();
  const film=get('screen').locator('video');
  assert.equal(await film.evaluate(v=>Math.floor(v.currentTime*24)),14);
  assert.ok(seen.length&&seen.every(url=>url.endsWith('/'+file+'/preview')));
  await get('back').tap();
  assert.equal(await film.count(),0);
  assert.ok(await get('list').locator('button').evaluate(el=>el===document.activeElement));
  await get('filter').selectOption('new');
  assert.ok(await get('empty').isVisible());
  await get('reset').tap();
  await page.setViewportSize({width:1280,height:812});
  await get('filter').selectOption('many');
  assert.equal(await get('title').innerText(),'Beacon');
  assert.equal(await film.count(),0);
  await page.setViewportSize({width:320,height:740});
  await get('list').getByText('Beacon').tap();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
});

test('contact sheet reads one visible page, distinguishes the saved frame from the midpoint and forgets old pictures',
  {skip:!chrome||!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:36000},async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-frames-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const libraryFiles=createLibraryFiles({storageDirectory:root});
  const {p,store,origin,accessKey}=await studio(t,{libraryFiles});
  const movie=join(root,'color.mp4');
  await promisify(execFile)('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','color=blue:r=24:s=1280x720:d=1',
    '-vf','drawbox=color=red:t=fill:enable=lt(n\\,8)','-threads','2','-c:v','libx264',movie]);
  const data=await readFile(movie),hash=createHash('sha256').update(data).digest('hex');
  const add=async(title,mark=false)=>{
    const file=id();
    await writeFile(join(root,file),data);
    const meta={title,label:'24 frames · 24 fps · silent',tool:'GameBrain · First pass upload',
      credit:'First pass · Reference f3 · MP4 '+hash,rights:'Original'};
    store.library.pinReviewedMovie(p,meta,{id:file,filename:mark?'first-pass.mp4':'preview.mp4',kind:'video',
      preview:'video/mp4',size:data.length,sha256:hash},noop);
    return file;
  };
  const last=await add('Oldest');
  for(let i=0;i<8;i++)await add('Angle '+i);
  const mid=await add('Dawn'),mark=await add('Sky',true);
  const browser=await (await import('playwright-core')).chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:720},hasTouch:true});
  page.setDefaultTimeout(6500);
  const get=k=>page.locator('[data-fp-'+k+']'),pictures=get('list').locator('canvas');
  const errors=[],views=new Set();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.url().endsWith('/preview'))views.add(r.url().split('/').at(-2))});
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+'/studio/projects/'+p+'/content/footage');
  await get('count').filter({hasText:'11 clips'}).waitFor();
  assert.equal(views.size,0);
  await get('frames').tap();
  await pictures.nth(9).waitFor();
  assert.deepEqual([...views].slice(0,2),[mark,mid]);
  assert.equal(views.size,10);
  assert.ok(!views.has(last));
  const colors=await pictures.evaluateAll(list=>list.map(c=>{
    const [r,,b]=c.getContext('2d').getImageData(10,10,1,1).data;
    return r>200?'red':b>200?'blue':'other';
  }));
  assert.deepEqual(colors,['red',...Array(9).fill('blue')]);
  assert.ok(await page.evaluate(()=>innerWidth>=document.documentElement.scrollWidth));
  await get('next').tap();
  await pictures.first().waitFor();
  assert.equal(await pictures.count(),1);
  assert.ok(views.has(last));
  await get('prev').tap();
  await get('search').fill('Dawn');
  await pictures.first().waitFor();
  assert.equal(await pictures.count(),1);
  assert.equal(await get('list').locator('button').count(),1);
  await get('frames').tap();
  assert.equal(await pictures.count(),0);
  assert.deepEqual(errors,[]);
});

test('hold across bins, match two marked frames and file the intended side on a phone',
  {skip:!chrome||!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:35000},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-hold-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const libraryFiles=createLibraryFiles({storageDirectory:dir});
  const {origin,p,store,accessKey}=await studio(t,{libraryFiles});
  const {bins}=store.content.assembly;
  const path=join(dir,'pair.mp4');
  await promisify(execFile)('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=24',
    '-frames:v','48','-threads','2','-c:v','libx264',path]);
  const bytes=await readFile(path),sha256=createHash('sha256').update(bytes).digest('hex');
  const put=async(title,mark)=>{
    const file=id(),bin=id();
    await writeFile(join(dir,file),bytes);
    store.library.pinReviewedMovie(p,{label:'48 frames · 24 fps · silent',title,tool:'GameBrain · First pass upload',
      credit:'First pass · Reference f'+mark+' · MP4 '+sha256,rights:'Original'},
      {id:file,kind:'video',filename:'first-pass.mp4',preview:'video/mp4',size:bytes.length,sha256},noop);
    bins.change(p,{id:bin,name:title,files:JSON.stringify([file]),action:'create',expected:'0'});
    return {file,bin};
  };
  const first=await put('Alpha',3),second=await put('Beta',25);
  const browser=await (await import('playwright-core')).chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:740},hasTouch:true});
  page.setDefaultTimeout(5500);
  const errors=[],views=[],get=k=>page.locator('[data-fp-'+k+']');
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.url().endsWith('/preview'))views.push(r.url())});
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+'/studio/projects/'+p+'/content/footage');
  for(const {bin} of [first,second]){
    await get('bin').selectOption(bin);
    await get('list').locator('button').tap();
    if(bin===second.bin)assert.deepEqual(views,[]);
    await get('compare').tap();
  }
  const pair=get('pair'),side=k=>pair.locator('[data-'+k+']'),movies=pair.locator('video');
  await get('match').tap();
  assert.match(await side('clock').innerText(),/A 0.135 s · B 1.052 s/);
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('[data-fp-pair] video'))
    .every((v,i)=>!v.seeking&&Math.floor(v.currentTime*24)===(i?25:3)));
  assert.equal(await side('scrub').getAttribute('max'),'1082');
  for(const mode of ['wipe','blend','difference','pair']){
    await pair.locator('[data-look="'+mode+'"]').tap();
    assert.ok(await pair.evaluate(el=>el.scrollWidth<=el.clientWidth),mode);
  }
  const listen=side('listen');
  await listen.nth(0).tap();await listen.nth(1).tap();
  assert.deepEqual(await movies.evaluateAll(vs=>vs.map(v=>v.muted)),[true,false]);
  await side('play').tap();
  await page.waitForFunction(()=>document.querySelector('[data-fp-pair] video').currentTime>.28);
  await side('file-side').first().tap();
  assert.ok(await movies.evaluateAll(vs=>vs.every(v=>v.paused)));
  assert.match(await get('summary').innerText(),/Alpha/);
  await get('to').selectOption('');
  await get('name').fill('Favorites');
  await get('save-bin').tap();
  await side('monitor-status').filter({hasText:'Favorites'}).waitFor();
  assert.deepEqual(bins.list(p).find(b=>b.name==='Favorites').files,[first.file]);
  assert.equal(await get('title').innerText(),'Beta');
  await get('match').tap();
  assert.equal(await side('clock').textContent(),'0.000 s');
  await get('dismiss').tap();
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('[data-fp-pair] video')).every(v=>v.paused&&!v.getAttribute('src')));
  await get('compare').tap();
  await get('match').waitFor();
  await page.keyboard.press('Escape');
  await pair.waitFor({state:'hidden'});
  await get('back').tap();
  await get('release').tap();
  assert.ok(await get('anchor').isHidden());
  assert.deepEqual(errors,[]);
});

test('a selected pin can start a shot once and suggests a time only inside the chosen trim',async t=>{
  const {p,other,store,send}=await studio(t,{libraryFiles:{checkFootage:async()=>{}}});
  const {pin}=slate(store,p),video=pin('Camera take'),another=pin('Other');
  const base='/studio/projects/'+p+'/content/takes';
  const token=video+'.13.25.50',query='?from='+token,path=base+query;
  const info={requestId:id(),title:'Scene',format:'portrait',intent:'A surprise.',name:'Turn',picture:'She turns.'};
  assert.equal((await send(path+'&from='+token)).status,400);
  assert.equal((await send(path.replace(p,other),info)).status,409);
  assert.equal((await send(path,info,true,'https://outside.invalid')).status,403);
  assert.equal((await send(path,{...info,picture:''})).status,400);
  const before=store.storyboards.list(p).length;
  const location=(await send(path,info)).headers.get('location');
  assert.ok(location?.endsWith(query+'#log'));
  assert.equal((await send(path,info)).headers.get('location'),location);
  assert.equal((await send(path,{...info,name:'Different'})).status,409);
  assert.equal(store.storyboards.list(p).length,before+1);
  const shot=location.split('?')[0];
  for(const fields of [input(video,{end:'0.52'}),input(video,{start:'0.521'}),input(another)]){
    const result=await send(shot+query,fields);
    assert.equal(result.headers.get('location'),shot+'#take-'+fields.request);
    assert.equal((await send(shot+query+'&take='+fields.request)).status,400);
  }
  const inRange=input(video,{start:'0.52'});
  const target=(await send(shot+query,inRange)).headers.get('location');
  assert.equal(target,shot+query+'&take='+inRange.request+'#take-'+inRange.request);
  assert.match(await (await send(target)).text(),/data-jump="0">Watch frame 14/);
  assert.equal(store.takes.index(p).rows[0].review,0);
  store.library.unpin(p,video);
  assert.equal((await send(path)).status,409);
  assert.equal((await send(shot+query,input(video))).status,409);
});

test('the project shoot uses current boards, keeps shot ids local and excludes old placements and dropped pins',async t=>{
  const {store,p,other}=await studio(t);
  const {board,b,pin,shot,reverse,log,anchor}=slate(store,p);
  const file=pin('Footage');
  const first=await log.log(p,anchor,input(file),noop,noop);
  log.review(p,first.id,decision());
  const second=b.create(p,{requestId:id(),title:'Signal return',format:'landscape',intent:'The promise.'});
  b.update(p,second,'add',shot,{expected:'1',title:'Lower hand',picture:'End.',videoId:file,start:'1',end:'1.875'});
  b.update(p,board,'save',reverse,{expected:'3',title:'Response',picture:'The echo.',videoId:file,start:'0',end:'1.125'});
  const index=()=>store.matches.index(p);
  const list=id=>index().boards.find(b=>b.id===id).rows;
  assert.deepEqual(index().counts,{shots:3,clips:2,ms:2000,logged:1});
  assert.equal(list(board)[0].slate,first.slate);
  assert.equal(list(second)[0].state,'clip');
  assert.equal(list(second)[0].logged,0);
  assert.equal(store.matches.index(other).boards.length,0);
  assert.doesNotMatch(JSON.stringify(index()),/Footage|The promise|Hand comes|One hand|Lamp left/u);
  store.library.unpin(p,file);
  assert.deepEqual(list(board).map(r=>r.state),['gap','pin']);
  assert.deepEqual(index().counts,{shots:3,clips:0,ms:0,logged:1});
  b.update(p,board,'remove',shot,{expected:'4'});
  assert.equal(index().counts.logged,0);
  assert.equal(log.get(p,first.id).slate,first.slate);
});

test('guide carries the chosen shot, reference set and exact board into a rough cut review without posting',
  {skip:!chrome},async t=>{
    const {store,p,origin,accessKey}=await studio(t);
    const {board,b,shot,reverse,set}=slate(store,p);
    const root='/studio/projects/'+p;
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:320,height:780},hasTouch:true});
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    page.setDefaultTimeout(6500);
    const errors=[],writes=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.method()==='POST')writes.push(r.url())});
    const el=s=>page.locator(s);
    const walk=el('.gb-walk'),coach=()=>el('.gb-coach').tap();
    const next=()=>walk.locator('.gb-walk-nav button').last().tap();
    const url=root+'/content/storyboards/'+board+'/3';
    await page.goto(origin+url);
    await coach();
    await walk.locator('summary').tap();
    await walk.locator('[data-walk=shoot]').tap();
    await next();
    const choice=walk.getByLabel('Storyboard shot');
    assert.equal(await choice.inputValue(),'');
    assert.equal(await walk.locator('a:visible').count(),0);
    await choice.selectOption('1');
    assert.equal(await walk.locator('a').evaluate(a=>new URL(a.href).searchParams.get('shot')),reverse);
    await choice.selectOption('0');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await walk.locator('a').tap();
    await page.waitForURL(origin+root+'/content/references?board='+board+'&version=3&shot='+shot);
    await page.goto(origin+root+'/content/references/'+set.id+'#review');
    await coach();
    await next();
    await walk.locator('a').tap();
    await page.waitForURL(origin+root+'/content/takes/'+board+'/3/'+shot+'?reference='+set.id+'#log');
    b.update(p,board,'up',reverse,{expected:'3'});
    await coach();
    await next();
    await walk.locator('a').tap();
    await page.waitForURL(origin+root+'/content/matches/'+board+'/3');
    await coach();
    await next();
    await walk.locator('a').tap();
    await page.waitForURL(origin+url);
    await coach();
    assert.match(await walk.innerText(),/Organize a shoot · 5 of 5/u);
    await walk.getByText('Finish guide').tap();
    assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),'gamebrain.walk.v1'+root),null);
    assert.deepEqual(writes,[]);
    assert.deepEqual(errors,[]);
});

test('a phone finds one keeper in hundreds of shots, clears filters and jumps to the precise gap',
  {skip:!chrome},async t=>{
    const {store,p,origin,accessKey}=await studio(t);
    const {b,board,pin,log,anchor,shot}=slate(store,p);
    const file=pin('Play');
    const other=pin('Unavailable clip');
    const first=await log.log(p,anchor,input(file),noop,noop);
    log.review(p,first.id,decision());
    b.update(p,board,'down',shot,{expected:'3'});
    const blank=b.create(p,{requestId:id(),title:'Coming soon',format:'landscape',intent:'A curtain.'});
    for(let i=1;i<=20;i++){
      const id2=b.create(p,{requestId:id(),title:'Harbor '+i+' at dusk',format:'landscape',intent:'One long evening.'});
      for(let j=1;j<=12;j++){
        const location={board:id2,version:j+1,shot:id()};
        const videoId=i===17&&j===10?other:file;
        b.update(p,id2,'add',location.shot,{expected:String(j),title:'Barge '+j,picture:'Keep it still.',videoId,start:'0',end:'1'});
        await log.log(p,location,input(videoId),noop,noop);
      }
    }
    store.library.unpin(p,other);
    const root=origin+'/studio/projects/'+p;
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:320,height:764},hasTouch:true});
    page.setDefaultTimeout(8500);
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    const el=s=>page.locator(s);
    const errors=[],wrote=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.method()!=='GET'||!r.url().startsWith(origin))wrote.push(r.method())});
    await page.goto(root+'/content/storyboards');
    await page.getByRole('link',{name:'Shoot progress'}).tap();
    await el('.mc-search input').waitFor();
    const filter=el('.mc-search select'),find=el('.mc-search input');
    assert.match(await el('.mc-tally').innerText(),/239\/242 with pinned footage/u);
    assert.match(await el('.mc-tally').innerText(),/241 logged takes/u);
    assert.equal(await el('.mc-boards [data-sequence]:visible').count(),22);
    await find.fill('Coming soon');
    assert.equal(await el('.mc-boards li:visible a').last().getAttribute('href'),'/studio/projects/'+p+'/content/storyboards/'+blank);
    await find.fill('Harbor 17 Barge 10');
    await filter.selectOption('pin');
    assert.equal(await el('[data-status]:visible').count(),1);
    assert.match(await el('[data-status]:visible').innerText(),/Shot 10/u);
    assert.match(await el('[data-sequence]:visible summary').innerText(),/1 of 12/u);
    await filter.selectOption('gap');
    assert.match(await el('[data-mc-count]').innerText(),/No matches/u);
    await el('.mc-search button').tap();
    assert.equal(await el('[data-sequence] details[open]').count(),0);
    await filter.selectOption('keeper');
    await find.fill('Bridge '+first.code.toLowerCase());
    assert.equal(await el('[data-status]:visible').count(),1);
    assert.match(await el('[data-status]:visible').innerText(),/Shot 2/u);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await el('[data-status]:visible a').tap();
    await page.waitForURL(root+'/content/matches/'+board+'/4#shoot-2');
    assert.match(await el('#shoot-2').innerText(),/Signal/u);
    await page.goto(root+'/content/takes');
    const search=el('[data-shot-find]'),list=el('[data-choose-shot] [name=shot]');
    await search.fill('harbor 17 Barge');
    assert.equal(await list.locator('option').count(),12);
    await search.fill('not a shot');
    assert.equal(await list.isDisabled(),true);
    await search.fill('');
    assert.equal(await list.locator('option').count(),242);
    await search.fill('bridge '+first.code.toLowerCase());
    assert.equal(await list.locator('option').count(),1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await el('[data-choose-shot] button').tap();
    await page.waitForURL(root+'/content/takes/'+board+'/4/'+shot);
    assert.deepEqual(errors,[]);
    assert.deepEqual(wrote,[]);
});

test('screen keepers in order, preserve on-board trims and choose motion tests separately',
  {skip:!chrome||!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:40000},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-keepers-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const libraryFiles=createLibraryFiles({storageDirectory:dir});
  const {origin,p,store,accessKey}=await studio(t,{libraryFiles});
  const {log,pin,board,b,anchor,set,reverse}=slate(store,p);
  const path=join(dir,'test.mp4');
  await promisify(execFile)('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=24',
    '-frames:v','72','-threads','2','-c:v','libx264',path]);
  const bytes=await readFile(path),file=pin('Under the bridge',bytes),test=pin('Practice',bytes);
  for(const key of [file,test])await writeFile(join(dir,key),bytes);
  const one=await log.log(p,anchor,input(file,{reference:set.id,stage:'finish'}),noop,noop);
  log.review(p,one.id,decision({mark:'0.4'}));
  b.update(p,board,'save',reverse,{expected:'3',title:'Reverse',picture:'One hand.',videoId:file,start:'1.5',end:'2'});
  const third=id();
  b.update(p,board,'add',third,{expected:'4',title:'Crossing',picture:'Over the water.'});
  b.update(p,board,'add',id(),{expected:'5',title:'The far bank',picture:'Cut to shore.'});
  const two=await log.log(p,{board,shot:third,version:5},input(test),noop,noop);
  log.review(p,two.id,decision());
  const base=origin+'/studio/projects/'+p+'/content/matches/'+board+'/6';
  const browser=await (await import('playwright-core')).chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(7000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const errors=[],seen=[],posts=[],at=q=>page.locator('[data-keepers] '+q);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{
    if(r.url().endsWith('/preview'))seen.push(r.url());
    if(r.method()==='POST')posts.push(r.url());
  });
  const home=origin+'/studio/projects/'+p;
  await page.goto(home);
  const next=page.locator('.pj-action');
  assert.match(await next.innerText(),/2 keepers ready to screen/);
  assert.match(await next.innerText(),/Board v6/);
  assert.ok((await next.getByRole('link',{name:'Resume work'}).getAttribute('href')).includes('#decision-'));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await next.getByRole('link',{name:'Screen keepers'}).tap();
  await page.waitForURL(base+'?keepers=1');
  await page.goto(base);
  await page.getByRole('link',{name:'Screen keepers →'}).tap();
  await page.waitForURL(base+'?keepers=1');
  await at('[data-full]').tap();
  assert.equal(await at('input:checked').count(),1);
  assert.equal(await at('video').count(),0);
  assert.match(await at('[data-count]').innerText(),/2 of 4 shots · 1.5 s/u);
  assert.deepEqual(seen,[]);
  await page.evaluate(()=>{
    window.clips=[];
    document.addEventListener('playing',e=>window.clips.push(e.target.currentTime),true);
  });
  await at('[data-play]').tap();
  await page.waitForFunction(()=>document.querySelector('.kr-now').textContent.includes('Finished'));
  const run=await page.evaluate(()=>window.clips);
  assert.equal(run.length,2);
  assert.ok(await at('video').evaluate(el=>el.paused&&el.currentTime<2));
  assert.ok(await at('[data-pause]').evaluate(el=>el.offsetHeight<55));
  assert.ok(run[0]>=0.24&&run[0]<1.25&&run[1]>=1.49&&run[1]<2,JSON.stringify(run));
  assert.ok(seen.length&&seen.every(url=>url.endsWith('/'+file+'/preview')));
  await at('li:first-child summary').tap();
  assert.ok((await at('li:first-child details a').first().getAttribute('href')).endsWith('/'+set.id+'#review'));
  await at('li:first-child [data-mark]').tap();
  await page.waitForFunction(()=>window.clips.length===3);
  assert.ok(await page.evaluate(()=>window.clips[2]>=0.64));
  await at('[data-kind=test] input').check();
  assert.match(await at('[data-count]').innerText(),/3 of 4 shots · 2.5 s · Motion tests included · 1/);
  await at('[data-kind=test] [data-solo]').tap();
  await page.waitForFunction(()=>window.clips.length===4);
  assert.ok(seen.at(-1).endsWith('/'+test+'/preview'));
  await at('[data-clear]').tap();
  assert.equal(await at('video').count(),0);
  assert.match(await at('[data-count]').innerText(),/1 of 4 shots · 0.5 s/);
  for(const width of [320,1280]){
    await page.setViewportSize({width,height:820});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(posts,[]);
  assert.equal(b.get(p,board).version,6);
  await page.setViewportSize({width:375,height:812});
  const place=at('[data-place] button');
  assert.ok(await place.isDisabled());
  await at('[data-full]').tap();
  assert.equal(await place.innerText(),'Place 1 keeper on a new version');
  await at('[data-kind=test] input').check();
  assert.equal(await place.innerText(),'Place 2 keepers on a new version');
  await place.tap();
  await page.waitForURL(base.slice(0,-1)+'7#shoot');
  assert.equal(posts.length,1);
  const edit=b.get(p,board);
  assert.equal(edit.version,7);
  assert.deepEqual(edit.shots.map(s=>s.video?.id),[file,file,test,undefined]);
  assert.deepEqual(edit.shots[1],b.get(p,board,6).shots[1]);
  assert.deepEqual(edit.shots.filter(s=>s.video).map(s=>[s.video.start,s.video.end]),[[250,1250],[1500,2000],[250,1250]]);
  const records=store.matches.open(p,board,7).shots;
  assert.equal(records[0].set.id,set.id);
  assert.equal(records[2].take.id,two.id);
  const newBoard=page.url();
  await page.goto(home);
  assert.match(await next.innerText(),/Play the shots together/);
  assert.equal(await next.locator('.action').first().getAttribute('href'),newBoard.slice(origin.length).split('#')[0]+'?keepers=1');
  await page.goto(newBoard);
  await page.getByRole('link',{name:'Screen board →'}).tap();
  await at('.kr-edit').waitFor();
  assert.match(await at('.kr-edit').innerText(),/Choose pinned footage for every shot/);
  assert.match(await at('[data-count]').innerText(),/Motion tests included · 1/);
  assert.equal(await at('[data-place]').count(),0);
  b.update(p,board,'save',edit.shots[3].id,{expected:'7',videoId:file,title:'The far bank',picture:'Cut to shore.',start:'2',end:'2.5'});
  const complete=base.slice(0,-1)+'8?keepers=1';
  await page.goto(complete);
  await at('[data-play]').tap();
  await page.waitForFunction(()=>document.querySelector('.kr-now').textContent.includes('Shot 4'));
  await at('.kr-edit button').tap();
  await page.waitForURL('**/content/cuts/*');
  const cut=page.url().split('/').at(-1);
  const info=store.content.details(p,cut);
  assert.equal(info.storyboard.version,8);
  const source=page.locator('#timeline [data-shot-source]');
  assert.equal(await source.count(),4);
  assert.match(await source.first().innerText(),/Shot 1 · Signal · Board v8/);
  assert.match(await source.first().innerText(),/Mark at 0.4 s in cut/);
  assert.match(await source.nth(2).innerText(),/Motion test/);
  assert.ok((await source.first().getByText('Original references').getAttribute('href')).endsWith('/'+set.id+'#review'));
  assert.ok((await source.first().getByText(/Decision 1/).getAttribute('href')).endsWith('#decision-'+log.get(p,one.id).review_id));
  assert.deepEqual(info.clips.map(c=>[c.version_id,c.start_ms,c.end_ms]),[[file,250,1250],[file,1500,2000],[test,250,1250],[file,2000,2500]]);
  store.content.trimClip(p,cut,info.clips[0].id,{start:'0.5',end:'1'});
  await page.goto(complete);
  assert.equal(await at('.kr-edit a').innerText(),'Open rough cut →');
  assert.equal((await at('.kr-edit a').getAttribute('href')).split('/').at(-1),cut);
  assert.equal(b.get(p,board).shots[0].video.start,250);
  assert.equal(store.content.fromStoryboard(p,board,8),cut);
  assert.equal(store.content.details(p,cut).clips[0].start_ms,500);
  await at('.kr-edit a').click();
  assert.match(await source.first().innerText(),/Mark at 0.15 s in cut/);
  assert.match(await source.first().innerText(),/Original trim 0.25–1.25 s/);
  store.content.trimClip(p,cut,info.clips[0].id,{start:'0.25',end:'0.367'});
  store.content.moveClip(p,cut,info.clips[2].id,'up');
  await page.reload();
  assert.match(await source.first().innerText(),/Mark outside this trim/);
  assert.match(await source.nth(1).innerText(),/Mark at 0.133 s in cut · 30 fps/);
  assert.deepEqual(errors,[]);
});

test('a keeper group rechecks the latest direction, choice, session and pin before one all-or-nothing save',async t=>{
  const probes=[];
  let interrupt=noop;
  const {store,p,other,send}=await studio(t,{libraryFiles:{checkFootage(source,end,probe){
    probes.push([source.id,end,probe]);
    interrupt();
  }}});
  const {anchor,board,reverse,b,pin,set,log}=slate(store,p);
  const file=pin('One day');
  const a=await log.log(p,anchor,input(file,{reference:set.id,stage:'finish'}),noop,noop);
  const loc={...anchor,shot:reverse};
  const second=await log.log(p,loc,input(file,{end:'2'}),noop,noop);
  const a1=log.review(p,a.id,decision()).review_id;
  const b1=log.review(p,second.id,decision()).review_id;
  const fields={request:id(),selected:a1+','+b1};
  const base='/studio/projects/'+p+'/content/matches/'+board+'/3?keepers=1';
  const sendGroup=(action=fields)=>send(base,action);
  const latest=()=>b.get(p,board).version;
  assert.equal((await send(base.replace(p,other),fields)).status,404);
  assert.equal((await sendGroup({...fields,selected:'*'})).status,400);
  assert.equal((await sendGroup({...fields,selected:a1+','+a1})).status,400);
  assert.equal((await sendGroup({...fields,selected:b1+','+a1})).status,409);
  assert.equal((await send(base,fields,true,'https://example.org')).status,403);
  assert.deepEqual(probes,[]);
  let valid=true;
  await assert.rejects(log.placeKeepers(p,board,3,fields,()=>{valid=false},()=>{
    if(!valid)throw new Error('Expired');
  }),/Expired/);
  assert.equal(latest(),3);
  interrupt=()=>log.review(p,second.id,decision({expected:'1',decision:'hold'}));
  assert.equal((await sendGroup()).status,409);
  assert.equal(latest(),3);
  const b2=log.review(p,second.id,decision({expected:'2'})).review_id;
  assert.equal((await sendGroup()).status,409);
  fields.selected=a1+','+b2;
  const next=await log.log(p,loc,input(file,{end:'3'}),noop,noop);
  interrupt=()=>log.review(p,next.id,decision());
  assert.equal((await sendGroup()).status,409);
  assert.equal(latest(),3);
  log.review(p,next.id,decision({expected:'1',decision:'hold'}));
  interrupt=()=>store.library.unpin(p,file);
  assert.equal((await sendGroup()).status,409);
  assert.equal(latest(),3);
  interrupt=noop;
  store.library.pin(p,log.get(p,a.id).asset_id,file);
  probes.length=0;
  const saved=await sendGroup();
  assert.equal(saved.status,303);
  assert.equal(saved.headers.get('location'),base.split('3?keepers=1')[0]+'4#shoot');
  assert.deepEqual(probes,[[file,2000,true]]);
  assert.equal(latest(),4);
  assert.deepEqual(b.get(p,board,3).shots.map(s=>!!s.video),[false,false]);
  const records=store.matches.open(p,board,4).shots;
  assert.deepEqual(records.map(s=>s.take.decision),[a1,b2]);
  assert.equal(records[0].set.id,set.id);
  log.review(p,a.id,decision({expected:'1',decision:'hold'}));
  assert.equal((await sendGroup()).headers.get('location'),saved.headers.get('location'));
  assert.equal((await sendGroup({...fields,selected:a1})).status,409);
  assert.equal((await sendGroup({...fields,request:id()})).status,409);
  assert.equal(latest(),4);
  assert.deepEqual(probes,[[file,2000,true]]);
  assert.equal((await send(base.replace('3?','4?'),fields)).status,409);
});

test('shoot progress distinguishes two trims, a missing pin and an actual gap before offering the cut',async t=>{
  const {store,p,send}=await studio(t);
  const {board,b,shot,reverse,pin}=slate(store,p);
  const videoId=pin('North gate');
  const clip={videoId,title:'Reaction',picture:'One hand.',start:'0.02',end:'1.025'};
  b.update(p,board,'save',shot,{...clip,expected:'3'});
  b.update(p,board,'save',reverse,{...clip,start:'1',end:'2',expected:'4'});
  const strip=async v=>{
    const response=await send('/studio/projects/'+p+'/content/matches/'+board+'/'+v);
    assert.equal(response.status,200);
    return (await response.text()).split('id="shoot"')[1].split('</section>')[0];
  };
  assert.doesNotMatch(await strip(4),/Rough cut options/u);
  const all=await strip(5);
  assert.match(all,/2\/2<\/b> with pinned footage · 2.005 s/u);
  assert.match(all,/5#sequence-actions/u);
  store.library.unpin(p,videoId);
  const missing=await strip(5);
  assert.match(missing,/2 missing a pin/u);
  assert.ok(missing.includes('#version-'+videoId));
  assert.doesNotMatch(missing,/Rough cut options/u);
});

test('shoot progress follows the current direction, latest decision and pin across gaps, edits and reorders',async t=>{
  const {store,p}=await studio(t);
  const {anchor,board,b,shot,reverse,pin,log}=slate(store,p);
  const progress=v=>store.matches.open(p,board,v).shots.find(s=>s.shot.id===shot);
  const one=await log.log(p,anchor,input(pin('First')),noop,noop);
  const two=await log.log(p,anchor,input(pin('Second')),noop,noop);
  const keep=log.review(p,one.id,decision());
  log.review(p,two.id,decision());
  assert.equal(progress(3).keeper.id,two.id);
  log.review(p,two.id,decision({expected:'1',decision:'hold'}));
  assert.equal(progress(3).keeper.id,one.id);
  b.update(p,board,'up',reverse,{expected:'3'});
  assert.equal(progress(4).number,2);
  assert.equal(progress(4).keeper.id,one.id);
  assert.equal(progress(3).keeper,null);
  await log.place(p,one.id,{request:id(),expected:'4',review:keep.review_id},noop,noop);
  assert.equal(progress(5).keeper,null);
  const fix=log.review(p,one.id,decision({expected:'1',decision:'fix'}));
  assert.equal(progress(5).take.recent,fix.review_id);
  assert.equal(progress(5).take.status,'fix');
  assert.equal(progress(5).take.decision,keep.review_id);
  store.library.unpin(p,one.file);
  assert.ok(progress(5).missingPin);
  b.update(p,board,'save',shot,{expected:'5',title:'Changed',picture:'Face away.'});
  log.review(p,two.id,decision({expected:'2'}));
  assert.equal(progress(6).keeper,null);
  const prompt=()=>store.projectActivity(p).prompt;
  assert.equal(prompt(),undefined);
  const three=await log.log(p,{...anchor,version:6},input(pin('Third')),noop,noop);
  log.review(p,three.id,decision());
  assert.equal(progress(6).keeper.id,three.id);
  assert.equal(prompt().path,'/content/matches/'+board+'/6?keepers=1');
  assert.match(prompt().note,/Select the motion tests/);
  assert.equal(progress(6).logged,3);
  assert.equal(progress(5).logged,2);
  store.library.unpin(p,three.file);
  assert.equal(progress(6).keeper,null);
  assert.equal(prompt(),undefined);
});

test('the same shot holds both trims across reorders, editor changes, retries and revised decisions',async t=>{
  const {store,p,other}=await studio(t);
  const {anchor,board,b,shot,reverse,pin,set,log}=slate(store,p);
  const first=pin('Before'),second=pin('After');
  const a=input(first,{reference:set.id});
  const save=(fields,loc=anchor)=>log.log(p,loc,fields,noop,noop);
  const one=await save(a),two=await save(input(second));
  assert.equal(one.slate,'S01-C01-T01');
  assert.equal((await save(a)).id,one.id);
  assert.equal(two.slate,'S01-C01-T02');
  assert.equal(log.open(p,anchor,set.id).selected,set.id);
  assert.throws(()=>log.get(other,one.id),e=>e.status===404);
  assert.throws(()=>log.open(p,{...anchor,shot:reverse},set.id),e=>e.status===409);
  await assert.rejects(save({...a,delta:'Changed'}),e=>e.status===409);
  await assert.rejects(save(input(second,{end:'0.349'})),/0.1 seconds/u);
  await assert.rejects(save(input(second,{reference:set.id}),{...anchor,version:2}),e=>e.status===409);
  assert.throws(()=>log.review(p,one.id,decision({mark:'1'})),/inside/u);
  const fixes=decision({decision:'fix',mark:'0.999',note:'Move the light.'});
  const check=log.review(p,one.id,fixes);
  assert.equal(check.mark_ms,999);
  assert.equal(log.review(p,one.id,fixes).review,1);
  assert.throws(()=>log.review(p,one.id,decision()),e=>e.status===409);
  const use=(row,expected)=>({request:id(),review:row.review_id,expected:String(expected)});
  const place=(row,fields)=>log.place(p,row.id,fields,noop,noop);
  await assert.rejects(place(check,use(check,3)),e=>e.status===409);
  const keep=log.review(p,one.id,decision({expected:'1'}));
  assert.equal(log.open(p,anchor).rows[1].history[1].note,fixes.note);
  assert.equal(b.get(p,board).version,3);
  b.update(p,board,'up',reverse,{expected:'3'});
  await assert.rejects(place(keep,use(keep,3)),e=>e.status===409);
  const next={...anchor,version:4};
  assert.equal(log.open(p,next).code,'S01-C01');
  assert.equal(log.open(p,{...next,shot:reverse}).code,'S01-C02');
  const order=use(keep,4);
  const saved=await place(keep,order);
  assert.deepEqual(saved,{board,version:5,shot});
  const edit=b.get(p,board);
  assert.deepEqual(edit.shots[0],b.get(p,board,3).shots[1]);
  assert.equal(edit.shots[1].video.id,first);
  assert.equal(edit.shots[1].video.start,250);
  assert.equal(edit.shots[1].notes,'Hold the wind.');
  assert.equal(b.get(p,board,3).shots[0].video,null);
  assert.equal((await place(keep,use(keep,5))).version,5);
  const newer=log.review(p,two.id,decision());
  const useTwo=use(newer,5);
  await assert.rejects(log.place(p,two.id,useTwo,()=>log.review(p,two.id,decision({expected:'1',decision:'hold'})),noop),e=>e.status===409);
  assert.equal(b.get(p,board).version,5);
  const secondKeeper=log.review(p,two.id,decision({expected:'2'}));
  await place(secondKeeper,use(secondKeeper,5));
  assert.equal((await place(keep,order)).version,5);
  assert.equal(b.get(p,board).shots[1].video.id,second);
  b.update(p,board,'save',shot,{expected:'6',title:'Changed',picture:'Another direction.'});
  await assert.rejects(place(keep,use(keep,7)),e=>e.status===409);
  assert.equal(log.open(p,anchor).rows[0].compatible,false);
  assert.equal(log.get(p,one.id).set_title,'North light');
  const changed=await save(input(first),{...anchor,version:7});
  assert.equal(changed.slate,'S01-C01-T03');
  store.library.unpin(p,first);
  assert.equal(log.get(p,changed.id).pinned,0);
  await assert.rejects(save(input(first)),e=>e.status===409);
  await assert.rejects(log.log(p,anchor,input(second),()=>store.library.unpin(p,second),noop),e=>e.status===409);
  assert.equal(log.index(p).rows.length,3);
});

test('finishing retains one current test decision and reference, even if later reviews change',async t=>{
  const {store,p,send,other}=await studio(t);
  const {anchor,board,b,reverse,shot,pin,set,log}=slate(store,p);
  const low=pin('Motion test'),high=pin('Full take');
  const test=await log.log(p,anchor,input(low,{reference:set.id}),noop,noop);
  const choice=log.review(p,test.id,decision({note:'Hold this motion.',mark:'0.56'}));
  const fields=input(high,{stage:'finish',finish:choice.review_id,reference:set.id});
  const path='/studio/projects/'+p+'/content/takes/'+board+'/3/'+shot+'?finish='+choice.review_id;
  const finish=(edit={},verify=noop)=>log.log(p,anchor,{...fields,...edit},verify,noop);
  assert.equal(log.open(p,anchor,null,fields.finish).selected,set.id);
  for(const loc of [{...anchor,version:2},{...anchor,shot:reverse}])
    assert.throws(()=>log.open(p,loc,null,fields.finish),/motion test/);
  assert.equal((await send(path+'&reference='+set.id)).status,400);
  assert.ok([404,409].includes((await send(path.replace(p,other))).status));
  for(const change of [{stage:'test'},{file:low},{reference:''},{finish:id()},{finish:''}])
    await assert.rejects(finish(change),e=>e.status===409);
  const row=await finish();
  assert.equal(row.test_review,choice.review_id);
  assert.equal(row.reference_id,set.id);
  assert.equal(row.test_take,test.id);
  assert.equal(row.review,0);
  const later=await finish({request:id(),delta:'Alternate lighting.'});
  assert.notEqual(later.id,row.id);
  assert.equal(later.test_review,row.test_review);
  const otherTest=log.review(p,later.id,decision());
  assert.throws(()=>log.open(p,anchor,null,otherTest.review_id),/motion test/);
  await assert.rejects(finish({finish:undefined}),e=>e.status===409);
  const change=()=>log.review(p,test.id,decision({expected:'1',decision:'hold',mark:'0.1'}));
  await assert.rejects(finish({request:id()},change),/keeper decision/);
  assert.equal((await send(path)).status,409);
  assert.equal((await finish()).id,row.id);
  assert.deepEqual(log.open(p,anchor).rows[1].motion,{id:test.id,slate:test.slate,pinned:1,
    revision:1,mark:560,current:false});
  assert.equal(b.get(p,board).version,3);
  const next=log.review(p,test.id,decision({expected:'2'}));
  await assert.rejects(finish({finish:next.review_id}),e=>e.status===409);
  await assert.rejects(finish({request:id(),finish:next.review_id},()=>store.library.unpin(p,low)),/Pin that video/);
  assert.equal(log.open(p,anchor).rows[0].motion.pinned,0);
  assert.equal(log.open(p,anchor).rows.length,3);
});

test('two identical clips retain distinct shot sources across a trim, reorder, new review and relocated restore',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-shot-source-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const host=join(root,'host'),db=join(host,'studio.sqlite'),backup=join(root,'backup'),other=join(root,'other');
  await mkdir(join(host,'library'),{recursive:true});
  let app=openStudio(db);
  const p=app.createProject({title:'One',creator:'Maker',media:'film',description:'Shot one.'});
  const {anchor,pin,set,board,reverse,log}=slate(app,p);
  const file=pin('Signal');
  await writeFile(join(host,'library',file),'Signal');
  const one=await log.log(p,anchor,input(file,{reference:set.id}),noop,noop);
  const two=await log.log(p,{...anchor,shot:reverse},input(file),noop,noop);
  const decisions=[one,two].map(r=>log.review(p,r.id,decision({mark:'0.4'})).review_id);
  await log.placeKeepers(p,board,3,{request:id(),selected:decisions.join(',')},noop,noop);
  const oldCut=app.content.fromStoryboard(p,board,4);
  app.close();
  const old=new DatabaseSync(db);
  try{old.exec('DROP TABLE cut_clip_source; PRAGMA user_version=283;')}finally{old.close()}
  app=openStudio(db);
  let working,alternate;
  try{
    const c=app.content;
    assert.equal(c.fromStoryboard(p,board,4),oldCut);
    assert.equal(c.clipSources(p,oldCut).size,0);
    app.storyboards.update(p,board,'down',anchor.shot,{expected:'4'});
    working=c.fromStoryboard(p,board,5);
    const [b,a]=c.details(p,working).clips;
    assert.equal(c.clipSources(p,working).get(b.id).shot,reverse);
    assert.equal(c.clipSources(p,working).get(a.id).set,set.id);
    c.moveClip(p,working,a.id,'up');
    const recorded=c.recipe(p,working);
    const directions=app.storyboards.get(p,board,5);
    const cues=()=>cueShots(directions,recorded.clips,c.screeningPlacements(p,working)).map(s=>s?.id);
    assert.deepEqual(cues(),[anchor.shot,reverse]);
    assert.deepEqual(cueShots(directions,recorded.clips,c.screeningPlacements(p,oldCut)),[undefined,undefined]);
    c.trimClip(p,working,b.id,{start:'0.5',end:'0.9'});
    const {stamp,rate}=c.joins.open(p,working);
    alternate=c.joins.save(p,working,{request:id(),title:'Tight',trims:[[1,1]],rate,stamp,copyTracks:false});
    // A new decision placed over exactly the same file and trim is a
    // no-op on the board. It still must not relabel the earlier edit.
    const recent=app.takes.review(p,one.id,decision({expected:'1',mark:'0.8'}));
    await app.takes.place(p,one.id,{expected:'5',review:recent.review_id,request:id()},noop,noop);
    assert.equal(app.storyboards.get(p,board).version,5);
    assert.equal(app.matches.open(p,board,5).shots[1].take.decision,recent.review_id);
    c.removeClip(p,working,a.id);
    c.addClip(p,working,{versionId:file,start:'0.25',end:'1.25'});
    assert.equal(c.clipSources(p,working).size,1);
    assert.equal(c.clipSources(p,working).get(b.id).shot,reverse);
    assert.deepEqual(cues(),[anchor.shot,reverse]);
    const current=c.recipe(p,working);
    assert.deepEqual(cueShots(directions,current.clips,c.screeningPlacements(p,working)),[undefined,undefined]);
    const recipe=JSON.stringify(current);
    assert.ok(!recipe.includes(decisions[1])&&!recipe.includes(reverse));
  }finally{app.close()}
  assert.equal((await backupStudio(host,backup)).schema>=284,true);
  await restoreStudioBackup(backup,other);
  app=openStudio(join(other,'studio.sqlite'));
  try{
    const c=app.content;
    const clips=c.details(p,alternate).clips;
    const links=c.clipSources(p,alternate);
    assert.deepEqual(clips.map(row=>links.get(row.id).review),decisions);
    const first=links.get(clips[0].id);
    assert.equal(first.take,one.id);
    assert.equal(first.mark,650);
    assert.equal(first.latest,2);
    assert.equal(first.revision,1);
    assert.equal(first.number,2);
    assert.equal(first.version,5);
    assert.equal(first.logged,3);
    assert.equal(first.set,set.id);
    assert.equal(links.get(clips[1].id).take,two.id);
    assert.equal(c.clipSources(p,working).size,1);
    assert.equal(c.clipSources(p,oldCut).size,0);
    assert.equal(await readFile(join(other,'library',file),'utf8'),'Signal');
  }finally{app.close()}
});

test('a schema 266 storyboard can log, review, place and reopen the same decision after a relocated restore',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-film-log-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const host=join(root,'host'),db=join(host,'studio.sqlite'),backup=join(root,'backup'),other=join(root,'other');
  await mkdir(join(host,'library'),{recursive:true});
  let app=openStudio(db);
  const p=app.createProject({title:'One',creator:'Maker',media:'film',description:'Shot one.'});
  const {anchor,pin,set}=slate(app,p);
  const version=pin('One');
  await writeFile(join(host,'library',version),'One');
  app.close();
  const old=new DatabaseSync(db);
  try{old.exec('DROP TABLE story_preview; DROP TABLE shot_take_finish; DROP TABLE shot_take_use; DROP TABLE shot_take_review; DROP TABLE shot_take; PRAGMA user_version=266;')}finally{old.close()}
  app=openStudio(db);
  const row=await app.takes.log(p,anchor,input(version,{reference:set.id}),noop,noop);
  const keeper=app.takes.review(p,row.id,decision());
  const master=app.library.save(null,{title:'Full take',credit:'Author',label:'V2',rights:'Original'},
    {id:id(),filename:'master.mp4',kind:'video',preview:'video/mp4',size:4,sha256:createHash('sha256').update('Full').digest('hex')});
  app.library.pin(p,master.assetId,master.versionId);
  await writeFile(join(host,'library',master.versionId),'Full');
  app.close();
  const before=new DatabaseSync(db);
  try{before.exec('DROP TABLE shot_take_finish; PRAGMA user_version=274;')}finally{before.close()}
  app=openStudio(db);
  const full=await app.takes.log(p,anchor,input(master.versionId,{stage:'finish',finish:keeper.review_id,reference:set.id}),noop,noop);
  await app.takes.place(p,row.id,{request:id(),expected:'3',review:keeper.review_id},noop,noop);
  const saved=app.storyPreviews.keep(p,full.id,{title:'Night shift',passage:'One train.',credit:'',ending:'Sunrise.',latest:'',previous:''});
  app.close();
  await backupStudio(host,backup);
  await restoreStudioBackup(backup,other);
  app=openStudio(join(other,'studio.sqlite'));
  try{
    assert.equal(app.takes.get(p,row.id).review_id,keeper.review_id);
    assert.equal(app.takes.get(p,full.id).test_review,keeper.review_id);
    assert.equal(app.storyPreviews.open(p,full.id,null).saved.id,saved);
    assert.equal(app.storyPreviews.get(p,saved).ending,'Sunrise.');
    assert.equal(app.takes.open(p,anchor).rows[0].motion.id,row.id);
    assert.equal(await readFile(join(other,'library',master.versionId),'utf8'),'Full');
    assert.equal(app.takes.open(p,anchor).rows[0].reference_id,set.id);
    assert.equal(app.storyboards.get(p,anchor.board).shots[0].video.start,250);
    assert.equal(app.storyboards.get(p,anchor.board,3).shots[0].video,null);
    assert.equal(await readFile(join(other,'library',version),'utf8'),'One');
  }finally{app.close()}
});

test('a motion strip samples the overlap without passing the out point or losing a close mark',()=>{
  assert.deepEqual(samples(0),[0]);
  assert.deepEqual(samples(3),[0,1,2,3]);
  assert.deepEqual(samples(999),[0,250,500,749,999]);
  for(const center of [0,1,3,157,500,978,999,1000]){
    const times=samples(1000,center);
    assert.ok(times.includes(center)&&times.length<=5);
    assert.ok(times.every((ms,i)=>ms>=0&&ms<=1000&&Math.abs(center-ms)<=500&&(!i||ms>times[i-1])));
  }
});

test('brief changes retain the requested time and separate a local reversal from a fade or a cut',()=>{
  for(const at of [0,4,109,500,1500,1999]){
    const times=beats(1999,at);
    assert.ok(times.length<=31&&times.includes(at));
    assert.ok(times.every((t,i)=>Math.abs(t-at)<=500&&t>=0&&t<=1999&&(!i||times[i-1]<t)));
  }
  const dark=new Uint8Array(90*54*4),glow=dark.map(()=>47),bright=dark.map(()=>250);
  const flash=dark.slice();
  for(let y=6;y<12;y++)for(let x=70;x<80;x++)flash[(y*90+x)*4]=255;
  const find=(a,b,c)=>findChanges([a,b,c],[0,33,67],33);
  for(const still of [dark,glow,bright])assert.ok(find(dark,still,bright).every(x=>!x));
  const one=find(dark,flash,dark);
  assert.equal(one[0].area,2);
  assert.equal(one[0],one[3]);
  assert.equal(one[0].broad,false);
  assert.ok(find(dark,bright,dark)[0].broad);
});

test('watch or skip the actual trimmed take before a first move in the game and play it offline',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:60000},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-take-game-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const scratch=join(dir,'scratch');
  const {store,p,origin,send,other,accessKey}=await studio(t,{environmentScratchRoot:scratch,
    libraryFiles:createLibraryFiles({storageDirectory:dir})});
  const {pin,log,anchor}=slate(store,p);
  const path=join(dir,'source.mp4');
  await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-v','error','-f','lavfi','-i',
    'color=size=384x216:rate=24:duration=3:color=red','-vf',
    "drawbox=x=0:y=0:w=384:h=216:c=0x102d54:t=fill:enable='between(n,12,59)'",
    '-metadata','title=Hidden private footage','-metadata:s:v','handler_name=Hidden private handler','-c:v','libx264','-threads','1',path],{windowsHide:true});
  const bytes=await readFile(path),file=pin('Private scene',bytes);
  await writeFile(join(dir,file),bytes);
  const a=await log.log(p,anchor,input(file,{start:'0.5',end:'2.5'}),noop,noop);
  const base='/studio/projects/'+p+'/content/takes/',url=base+a.id+'/rehearse';
  const preview={mode:'preview'};
  assert.equal((await send(url,preview,false)).status,401);
  assert.equal((await send(url,preview,true,'https://other.invalid')).status,403);
  assert.equal((await send(url.replace(p,other),preview)).status,404);
  assert.equal((await send(url,{...preview,clip:'anything'})).status,400);
  assert.equal((await send(url,{mode:'unknown'})).status,409);
  const prepared=await send(url,preview);
  assert.equal(prepared.status,200,prepared.status===200?'':(await prepared.text()).slice(-320));
  assert.equal(prepared.headers.get('cache-control'),'no-store');
  assert.equal(prepared.headers.get('content-type'),'video/mp4');
  const copy=join(dir,'copy.mp4');
  const movie=Buffer.from(await prepared.arrayBuffer());
  await writeFile(copy,movie);
  assert.ok(!movie.includes('Hidden private'));
  const {stdout}=await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-v','error','-i',copy,
    '-vf','scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{windowsHide:true,encoding:'buffer'});
  assert.equal(stdout.length,48*3);
  for(let i=0;i<stdout.length;i+=3)assert.ok(stdout[i+2]>stdout[i]+40,'only the blue trim');
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,acceptDownloads:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(11000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.url().startsWith('http')&&(!r.url().startsWith(origin+'/')||r.method()==='POST'))requests.push(r.url())});
  const el=s=>page.locator(s),d=key=>el('[data-trial-'+key+']');
  await page.goto(origin+base+anchor.board+'/3/'+anchor.shot);
  await el('[data-scrub]').fill('321');
  const note=el('[name=note]');
  await note.fill('Keep this line.');
  await el('[data-try-take]').tap();
  const game=page.frameLocator('[data-trial-host] iframe');
  await game.locator('#action').tap();
  await game.locator('#gb-skip').waitFor();
  await game.locator('#A').tap();
  await d('record').filter({hasText:'Watched'}).waitFor();
  await d('again').tap();
  await game.locator('#action').tap();
  await game.locator('#gb-skip').tap();
  await game.locator('#A').tap();
  await d('record').filter({hasText:'Skipped'}).waitFor();
  assert.match(await d('status').innerText(),/Same first move and route/);
  assert.ok(await el('[data-take-trial]').evaluate(x=>x.scrollWidth<=x.clientWidth));
  const downloading=page.waitForEvent('download');
  await d('save').tap();
  const download=await downloading,offline=join(dir,'game.html');
  await download.saveAs(offline);
  await download.delete();
  await d('add').tap();
  assert.equal(await el('[data-trial-host] iframe').count(),0);
  assert.match(await note.inputValue(),/^Keep this line\.\nSignal Keeper rehearsal\..*Watched.*Skipped/);
  assert.equal(await el('[data-scrub]').inputValue(),'321');
  assert.equal(log.get(p,a.id).review,0);
  assert.deepEqual(requests,[origin+url,origin+url]);
  const html=await readFile(offline,'utf8');
  for(const secret of [file,anchor.board,a.id,p,'Private scene','Hold one beat.',origin,'firstmove','/studio/'])assert.ok(!html.includes(secret),secret);
  const {pathToFileURL}=await import('node:url');
  await page.goto(pathToFileURL(offline).href);
  await el('#action').tap();
  await el('#gb-skip').tap();
  await el('#A').tap();
  assert.deepEqual(errors,[]);
  assert.deepEqual(requests,[origin+url,origin+url]);
  store.library.unpin(p,file);
  assert.equal((await send(url,preview)).status,409);
  assert.equal((await send(url)).status,409);
  assert.deepEqual(await (await import('node:fs/promises')).readdir(scratch),[]);
});

async function storyFixture(t,runner={}){
  const dir=await mkdtemp(join(tmpdir(),'gb-take-story-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const context=await studio(t,{runner,environmentScratchRoot:join(dir,'work'),
    libraryFiles:createLibraryFiles({storageDirectory:dir})});
  const {store,p}=context;
  const {pin,log,anchor}=slate(store,p);
  const path=join(dir,'clip.mp4');
  await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-v','error','-f','lavfi','-i',
    'color=size=384x216:rate=24:duration=3:color=gold','-threads','1','-c:v','libx264',path],{windowsHide:true});
  const bytes=await readFile(path),file=pin('Private production',bytes);
  await writeFile(join(dir,file),bytes);
  const a=await log.log(p,anchor,input(file,{start:'0.25',end:'2.75',delta:'Do not share this direction'}),noop,noop);
  const base='/studio/projects/'+p+'/content/takes/',url=base+a.id+'/story';
  return {...context,dir,file,a,log,base,url,anchor};
}

async function screening(page,url,words,scene){
  const el=s=>page.locator(s);
  const reply=page.waitForResponse(r=>r.url().endsWith(url+'?screen=private'));
  await el('[data-screen-story]').tap();
  const response=await reply;
  assert.equal(response.status(),200);
  assert.match(response.headers()['content-security-policy'],/sandbox allow-scripts; frame-ancestors 'self'/u);
  assert.match(response.headers()['cache-control'],/no-store/u);
  assert.equal(response.headers()['content-disposition'],undefined);
  const played=await response.text();
  const frame=page.frameLocator('.story-screen iframe');
  assert.equal(await frame.locator('#story .prose').textContent(),words.passage);
  assert.ok(await frame.locator('body').evaluate(()=>{
    try{return !parent.document}catch(e){return e.name==='SecurityError'}
  }));
  await frame.locator('[data-way=play]').tap();
  if(scene){
    await frame.locator('#skip').tap();
    assert.equal(await frame.locator('#cue').innerText(),scene.clue);
    await frame.locator('#right').tap();
    await frame.locator('#later').tap();
    assert.equal(await frame.locator('#payoff').innerText(),scene.rightLater);
  }else{
    await frame.locator('#action').tap();
    await frame.locator('#gb-skip').tap();
    await frame.locator('#A').tap();
    assert.match(await frame.locator('#A').innerText(),/Down/u);
  }
  await el('[data-end-story]').tap();
  assert.equal(await el('.story-screen iframe').count(),0);
  assert.equal(await el('[name=passage]').inputValue(),words.passage);
  assert.ok(page.url().endsWith(url));
  return played;
}

test('make one offline story from a take, read it, watch the clip and earn the last lines',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:50000},async t=>{
  const {dir,store,p,origin,send,accessKey,other,file,a,log,base,url,anchor}=await storyFixture(t);
  const words={title:'Last $& <light>',credit:'A “reader”',passage:'Four. Two. Three.\n\n</script><script>alert(1)</script>',ending:'They came home. $&'};
  const data={...words,consent:'include'};
  assert.equal((await send(url,data,false)).status,401);
  assert.equal((await send(url.replace(p,other),data)).status,404);
  assert.equal((await send(url,{...data,consent:''})).status,400);
  assert.equal((await send(url,{...data,passage:'x'.repeat(4001)})).status,400);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,acceptDownloads:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(9000);
  const issues=[],el=s=>page.locator(s);
  const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  page.on('pageerror',err=>issues.push(err.message));
  page.on('dialog',d=>{issues.push(d.message());d.dismiss()});
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+base+anchor.board+'/3/'+anchor.shot);
  await page.getByText('Make an offline story',{exact:true}).tap();
  await page.waitForURL(origin+url);
  await el('[data-load]').tap();
  await el('video[data-preview]').waitFor();
  await page.waitForFunction(()=>document.querySelector('video[data-preview]').readyState>=1);
  assert.equal(await el('video').evaluate(v=>v.duration),2.5);
  for(const [name,value] of Object.entries(words))await el('[name='+name+']').fill(value);
  await el('[data-screen-story]').tap();
  assert.equal(await el('.story-screen iframe').count(),0);
  await el('[name=consent]').check();
  const played=await screening(page,url,words);
  await fits();
  const pending=page.waitForEvent('download');
  await el('[data-download]').tap();
  const result=await pending,out=join(dir,'story.html');
  await result.saveAs(out);
  await result.delete();
  const source=await readFile(out,'utf8');
  assert.ok(played===source,'Played and downloaded documents differ');
  assert.equal(source.split('data:video/mp4;base64,').length,2);
  for(const value of [origin,p,file,a.id,'Private production','Do not share this direction','firstmove','/studio/','<script>alert(1)'])
    assert.ok(!source.includes(value),value);
  await page.context().setOffline(true);
  page.on('request',r=>{if(/https?:/.test(r.url().slice(0,7)))issues.push('Network access')});
  const {pathToFileURL}=await import('node:url');
  await page.goto(pathToFileURL(out).href);
  await fits();
  assert.equal(await el('#story article h1').textContent(),words.title);
  assert.equal(await el('#story .prose').textContent(),words.passage);
  await el('[data-way=watch]').tap();
  await page.waitForFunction(()=>!document.getElementById('picture').paused);
  await el('[data-way=play]').tap();
  assert.ok(await el('#picture').evaluate(v=>v.paused));
  await el('#action').tap();
  await el('#gb-skip').tap();
  await el('#A').tap();
  await el('[data-way=read]').tap();
  await page.keyboard.press('a');
  await el('#enter').tap();
  assert.match(await el('#A').innerText(),/Down/);
  assert.ok(!await el('#epilogue').isVisible());
  for(const key of ['C','action','A','B','action','A','C','action'])await el('#'+key).tap();
  await el('#epilogue').waitFor();
  assert.equal(await el('#epilogue p').textContent(),words.ending);
  assert.match(await el('#status').innerText(),/Perfect shift/);
  await fits();
  assert.deepEqual(issues,[]);
  assert.equal(log.get(p,a.id).review,0);
  store.library.unpin(p,file);
  assert.equal((await send(url,data)).status,409);
});

test('my approved decision can change the film ending offline and keeps the clue after Skip',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:50000},async t=>{
  const {dir,origin,p,send,accessKey,url,save,approve,lab}=await storyFixture(t);
  const {borrowedHour,tideMarks}=await import('../src/story-lab/borrowed-hour.mjs');
  const first=save({...borrowedHour,leftReply:'The ferry ties up. </script><script>alert(1)</script>'});
  const chosen=()=>send(url+'?choice='+first.id);
  assert.equal((await chosen()).status,409);
  const decision=approve(first);
  const scene=lab.open(p,first.id).scene;
  const words={title:'An hour',credit:'Anon',passage:'The last bell.',consent:'include',
    choice:first.id,decision,includeChoices:'include'};
  assert.equal((await send(url,{...words,decision:''})).status,400);
  assert.equal((await send(url,{...words,includeChoices:''})).status,400);
  assert.equal((await send(url,{...words,ending:'A different ending.'})).status,400);
  const wrong=await send(url,{...words,decision:first.id});
  assert.equal(wrong.status,409);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:812},hasTouch:true,acceptDownloads:true,reducedMotion:'reduce'});
  const issues=[],el=s=>page.locator(s);
  page.setDefaultTimeout(8500);
  page.on('pageerror',err=>issues.push(err.message));
  page.on('dialog',d=>{issues.push(d.message());d.dismiss()});
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+url);
  for(const name of ['title','credit','passage'])await el('[name='+name+']').fill(words[name]);
  await el('[data-choice]').selectOption(first.id);
  await el('[data-route]').waitFor();
  assert.equal(await el('[data-train]').isVisible(),false);
  assert.match(await el('[data-route]').innerText(),/Film route[\s\S]*Walk away/);
  await el('[name=includeChoices]').check();
  await el('[name=consent]').check();
  const played=await screening(page,url,words,scene);
  const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await fits();
  const pending=page.waitForEvent('download');
  await el('[data-download]').tap();
  const result=await pending,out=join(dir,'choice.html');
  await result.saveAs(out);
  await result.delete();
  const html=await readFile(out,'utf8');
  assert.ok(played===html,'Played and downloaded documents differ');
  assert.equal(html.split('data:video/mp4;base64,').length,2);
  for(const secret of [origin,decision,p,first.id,'Hidden author notes.',scene.title,scene.prose,scene.want,
      scene.secret,scene.picture,scene.voice,scene.pov,scene.leftValue,'Signal Keeper','<script>alert(1)'])
    assert.ok(!html.includes(secret),secret);
  save({...borrowedHour,leftReply:'The boat departs.'},tideMarks,first.id);
  assert.equal((await chosen()).status,409);
  assert.equal((await send(url,words)).status,409);
  await page.context().setOffline(true);
  const {pathToFileURL}=await import('node:url');
  await page.goto(pathToFileURL(out).href);
  await fits();
  await el('[data-way=watch]').tap();
  await el('#play-it').waitFor();
  assert.equal(await el('#payoff').innerText(),scene.rightLater);
  await el('#play-it').tap();
  await el('#skip').tap();
  await el('#choose').waitFor();
  assert.equal(await el('#cue').innerText(),scene.clue);
  assert.equal(await el('#context').innerText(),scene.reminder);
  await el('#left').tap();
  assert.equal(await el('#reply').innerText(),scene.leftReply);
  assert.ok(!await el('#payoff').isVisible());
  await el('#later').tap();
  assert.equal(await el('#payoff').innerText(),scene.leftLater);
  await fits();
  await el('#again').tap();
  await el('#right').tap();
  await el('#later').tap();
  assert.equal(await el('#payoff').innerText(),scene.rightLater);
  await el('#replay').tap();
  await el('#choose').waitFor();
  assert.equal(await el('#context').innerText(),scene.line);
  assert.equal(await el('#cue').innerText(),scene.clue);
  await el('[data-way=read]').tap();
  assert.equal(await el('#story .prose').innerText(),words.passage);
  assert.deepEqual(issues,[]);
});

test('save editable offline previews without changing the book, the other shot or an earlier draft',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:40000},async t=>{
  const {store,origin,p,other,send,accessKey,url,lab,approve,a,anchor,log,file}=await storyFixture(t);
  const {sceneExample}=await import('../src/story-lab/scene.mjs');
  const passage='The town fell quiet. A signal came across the water.';
  const book=store.manuscript,versions=store.storyPreviews;
  const chapter=book.save(p,{id:id(),parent:null,title:'Private chapter',body:passage+'\n\nKeep this hidden.\n\n'+passage});
  const decision=id();
  book.decide(p,{id:decision,prior:null,revision:chapter.id,action:'approve'});
  const start=chapter.body.lastIndexOf(passage);
  const scene=lab.save(p,{id:id(),parent:null,fact:null,scene:{...sceneExample,prose:passage},
    passage:{decision,start,end:start+passage.length}});
  const approved=approve(scene);
  const reading=url+'?choice='+scene.id+'&passage='+approved;
  const offered=await send(reading);
  assert.deepEqual(await offered.json(),{text:passage});
  assert.equal((await send(reading,undefined,false)).status,303);
  assert.equal((await send(reading.replace(p,other))).status,404);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(8000);
  const el=s=>page.locator(s),errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+url);
  const text=el('[name=passage]');
  await el('[name=title]').fill('A quiet hour');
  await text.fill('My other opening');
  await el('[data-choice]').selectOption(scene.id);
  await el('[data-insert]').waitFor();
  assert.equal(await el('[data-undo]').isVisible(),false);
  await el('[data-insert]').tap();
  await el('[data-undo]').waitFor();
  assert.equal(await text.inputValue(),passage);
  assert.equal(await el('[name=consent]').isChecked(),false);
  await el('[data-undo]').tap();
  assert.equal(await el('[data-undo]').isVisible(),false);
  assert.equal(await text.inputValue(),'My other opening');
  await el('[data-insert]').tap();
  await el('[data-undo]').waitFor();
  const save=async n=>{
    await el('[data-keep-story]').tap();
    await el('.story-history strong').filter({hasText:'Private version '+n}).waitFor();
    await el('[data-route]').waitFor();
    assert.ok(!await el('[name=includeChoices]').isChecked());
    assert.ok(!await el('[name=consent]').isChecked());
    return new URL(page.url()).searchParams.get('draft');
  };
  const first=await save(1);
  assert.equal(versions.get(p,first).passage,passage);
  assert.equal(versions.get(p,first).decision,approved);
  assert.throws(()=>versions.get(other,first),e=>e.status===404);
  const otherTrim=await log.log(p,anchor,input(file,{start:'0.5',end:'2.0'}),noop,noop);
  assert.throws(()=>versions.open(p,otherTrim.id,first),e=>e.status===404);
  const again={title:'A quiet hour',passage,credit:'',choice:scene.id,decision:approved,latest:first,previous:first};
  assert.equal(versions.keep(p,a.id,again),first);
  await text.fill('New opening');
  const second=await save(2);
  assert.equal((await send(url+'?keep=draft',again)).status,409);
  await el('.story-history summary').tap();
  await el('.story-history a').filter({hasText:'1 · A quiet hour'}).tap();
  await el('.story-history strong').filter({hasText:'Private version 1'}).waitFor();
  await el('[data-route]').waitFor();
  assert.equal(await text.inputValue(),passage);
  await text.fill('A third possibility');
  const third=await save(3);
  assert.equal(versions.get(p,second).passage,'New opening');
  assert.equal(versions.get(p,third).previous,first);
  assert.equal(book.open(p,chapter.id).body,chapter.body);
  assert.ok(await page.evaluate(()=>innerWidth>=document.documentElement.scrollWidth));
  assert.equal(store.projectActivity(p).prompt.path,'/film-stage?playScene='+third);
  book.decide(p,{id:id(),prior:decision,revision:chapter.id,action:'withdraw'});
  assert.equal(store.projectActivity(p).prompt.path,'/film-stage?firstShot='+third);
  assert.match(store.projectActivity(p).prompt.note,/new approval/);
  assert.equal((await send(reading)).status,409);
  await page.reload();
  await el('option[value=expired]').waitFor({state:'attached'});
  assert.ok(!await el('[data-choice]').evaluate(x=>x.checkValidity()));
  assert.equal(await text.inputValue(),'A third possibility');
  assert.equal((await send(url+'?keep=draft',{...again,latest:third})).status,409);
  store.library.unpin(p,file);
  await page.goto(origin+url+'?draft='+second);
  assert.equal(await text.inputValue(),'New opening');
  assert.ok(await el('[data-download]').isDisabled());
  assert.deepEqual(errors,[]);
});

test('stage the saved opening to a trim or the author clock and skip to the original clue',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:75000},async t=>{
  const {store,origin,p,other,send,accessKey,url,save,approve,a}=await storyFixture(t);
  const {sceneExample}=await import('../src/story-lab/scene.mjs');
  const {endFrame}=await import('../src/story-lab/rehearsal.mjs');
  const scene=save(sceneExample);
  const decision=approve(scene);
  const passage='A runner runs across a roof at night. An anime close-up. My private working passage.';
  const v=store.storyPreviews;
  const first=v.keep(p,a.id,{title:'Private run',passage,credit:'Author credit',choice:scene.id,decision,latest:''});
  const home='/studio/projects/'+p,stage=home+'/film-stage?';
  const start=store.projectActivity(p);
  assert.equal(home+start.prompt.path,stage+'playScene='+first);
  assert.equal(home+start.recent[0].path,url+'?draft='+first);
  assert.equal(start.prompt.follow[0],'/canvas?studioWork=staging.'+first);
  assert.equal(store.projectActivity(other).prompt,undefined);
  const next=v.keep(p,a.id,{title:'Next day',passage:'A guard in sunlight.',credit:'',latest:first,previous:first});
  assert.ok(!JSON.stringify(store.floor()).includes('A guard in sunlight.'));
  assert.equal(home+store.projectActivity(p).prompt.path,stage+'firstShot='+next);
  assert.equal((await send(stage+'playScene='+next)).status,409);
  assert.equal((await send(stage.replace(p,other)+'firstShot='+first)).status,404);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(16000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+home);
  const up=page.locator('.pj-action');
  assert.equal(await up.getByRole('link',{name:'Stage the opening'}).getAttribute('href'),stage+'firstShot='+next);
  assert.equal(await up.getByRole('link',{name:'Ask the art department'}).getAttribute('href'),home+'/canvas?studioWork=staging.'+next);
  await up.getByRole('link',{name:'Resume work'}).tap();
  await page.waitForURL(origin+url+'?draft='+next);
  await page.goto(origin+url+'?draft='+first);
  await page.locator('#stage-opening summary').tap();
  for(const mode of ['firstShot','playScene']){
    const [scenePage]=await Promise.all([page.waitForEvent('popup'),page.locator('#stage-opening a[href*="'+mode+'="]').tap()]);
    scenePage.on('pageerror',e=>errors.push(e.message));
    scenePage.setDefaultTimeout(16000);
    const el=s=>scenePage.locator(s);
    await el('[data-film-stage]:not([inert])').waitFor();
    const html=await scenePage.content();
    for(const key of ['My private working passage','Private run','Author credit','Do not share this direction'])
      assert.ok(!html.includes(key),key);
    const config=JSON.parse(await el('[data-film-stage]').getAttribute('data-film-stage'));
    assert.equal(config.plan.set,'nightroof');
    assert.equal(config.lead.data.motion,'run');
    assert.match(await el('[data-fs-pitch]').innerText(),/Anime/u);
    assert.equal(config.plan.shots.reduce((n,s)=>n+s.frames,0),mode==='firstShot'?60:endFrame(sceneExample));
    assert.equal(await el('[data-fs-pitch] a').getAttribute('href'),url+'?draft='+first+'#stage-opening');
    if(mode==='playScene'){
      assert.equal(config.story.key,scene.id+'.'+decision);
      await el('[data-fs-place-actions]').tap();
      const left=el('[data-dress-target-left]'),right=el('[data-dress-target-right]');
      await left.selectOption('barrier');
      await right.selectOption('window');
      await el('[data-dress-pair]').tap();
      assert.match(await el('[data-dress-placed]').innerText(),/Both paths are open/u);
      assert.equal(await el('[data-dress-choice] option').count(),2);
      await el('[data-fs-undo]').tap();
      assert.equal(await el('[data-dress-choice] option').count(),0);
      assert.ok(!await el('[data-dress-try]').isVisible());
      await el('[data-fs-redo]').tap();
      assert.equal(await left.inputValue(),'barrier');
      assert.equal(await right.inputValue(),'window');
      await el('[data-dress-pair]').tap();
      assert.equal(await el('[data-dress-choice] option').count(),2);
      await el('[data-dress-try]').tap();
      await el('[data-ip-mode="ready"]').waitFor();
      await el('[data-ip-skip]').tap();
      await el('[data-ip-mode="move"]').waitFor();
      assert.equal(await el('[data-ip-clue]').innerText(),sceneExample.clue);
      assert.equal(await el('[data-ip-caption]').innerText(),sceneExample.reminder);
      await el('[data-ip-left]').tap();
      await scenePage.waitForFunction(()=>!document.querySelector('[data-ip-choose]').disabled);
      await el('[data-ip-choose]').tap();
      await el('[data-ip-mode="done"]').waitFor();
      assert.equal(await el('[data-ip-caption]').innerText(),sceneExample.leftLater);
    }else{
      assert.ok(!config.story);
      await el('[data-fs-play]').tap();
    }
    await scenePage.close();
  }
  assert.equal(store.actors.page(p).rows.length,0);
  assert.equal(v.open(p,a.id,null).saved.id,next);
  save({...sceneExample,clue:'Changed clue.'},undefined,scene.id);
  assert.equal((await send(stage+'playScene='+first)).status,409);
  await page.reload();
  assert.equal(await page.locator('[href*="playScene="]').count(),0);
  assert.deepEqual(errors,[]);
});

test('opening cameras use a legal number of whole frames for every supported trim',async()=>{
  const {fitShots}=await import('../src/worlds/blocking.mjs');
  const {coverage}=await import('../src/figure/stage.mjs');
  const {shots}=coverage();
  assert.equal(fitShots(shots,2),undefined);
  assert.equal(fitShots(shots,577),undefined);
  for(const count of [1,2,3])for(let frames=3;frames<=576;frames++){
    const out=fitShots(shots.slice(0,count),frames);
    assert.ok(out.every(s=>Number.isInteger(s.frames)&&s.frames>=3&&s.frames<=240));
    assert.equal(out.reduce((n,s)=>n+s.frames,0),frames);
  }
});

test('find a two-frame change in the right area, try the moment and draft a review without sending anything',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:50000},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-change-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const {store,p,origin,accessKey}=await studio(t,{libraryFiles:createLibraryFiles({storageDirectory:dir})});
  const {pin,log,anchor}=slate(store,p);
  const path=join(dir,'preview.mp4');
  const patch='drawbox=x=206:y=49:w=72:h=46:c=0x334851:t=fill';
  await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-v','error','-f','lavfi','-i',
    'color=size=320x180:rate=24:duration=2:color=0x182431','-vf',
    patch+",drawbox=x=225:y=20:w=45:h=38:c=0xf3ba59:t=fill:enable='between(n,23,24)'",
    '-c:v','libx264','-threads','1',path],{windowsHide:true});
  const bytes=await readFile(path),file=pin('Window reflection',bytes);
  await writeFile(join(dir,file),bytes);
  const a=await log.log(p,anchor,input(file,{end:'1.75'}),noop,noop);
  const b=await log.log(p,anchor,input(file,{start:'0',end:'1.5'}),noop,noop);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:780},hasTouch:true});
  page.setDefaultTimeout(12000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const errors=[],sent=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()!=='GET'||!r.url().startsWith(origin+'/'))sent.push(r.url())});
  const el=s=>page.locator(s);
  await page.goto(origin+'/studio/projects/'+p+'/content/takes/'+anchor.board+'/3/'+anchor.shot);
  await el('[data-side="0"] select').selectOption(b.id);
  await el('[data-side="1"] select').selectOption(a.id);
  await el('[data-scrub]').fill('860');
  await el('[data-strip] summary').tap();
  const scan=el('[data-flash]'),box=el('[data-changes]'),target=el('[data-draft-check=B]');
  await scan.tap();
  await target.waitFor();
  assert.equal(await box.locator('canvas').count(),6);
  assert.equal(await el('[data-scrub]').inputValue(),'860');
  assert.match(await box.innerText(),/Upper right/);
  await el('[data-zone] select').selectOption('7');
  assert.equal(await box.locator('canvas').count(),0);
  await el('[data-zone] select').selectOption('3');
  assert.equal(await box.locator('canvas').count(),6);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const closer=el('[data-detail-zoom=B]');
  const middle=box.locator('canvas').nth(4);
  const raw=await middle.evaluate(c=>c.toDataURL());
  await closer.tap();
  assert.notEqual(await middle.evaluate(c=>c.toDataURL()),raw);
  assert.equal(await closer.getAttribute('aria-pressed'),'true');
  await box.locator('[data-beat]').nth(4).tap();
  const time=Number(await el('[data-scrub]').inputValue());
  assert.ok(time>=708&&time<792,'B changes at about three quarters of a second · '+time);
  const card=el('#take-'+a.id),note=card.locator('[name=note]'),mark=card.locator('[name=mark]');
  await note.fill('Keep my timing.');
  await mark.fill('0.11');
  await target.tap();
  assert.match(await note.inputValue(),/^Keep my timing\.\nCheck the upper right/);
  assert.equal(await mark.inputValue(),String(time/1000));
  assert.equal(await el('#take-'+b.id+' [name=mark]').inputValue(),'');
  await card.locator('[data-undo-scan]').tap();
  assert.equal(await note.inputValue(),'Keep my timing.');
  assert.equal(await mark.inputValue(),'0.11');
  await target.tap();
  await note.fill('My own line.');
  assert.equal(await card.locator('[data-undo-scan]').isVisible(),false);
  assert.equal(log.get(p,a.id).review,0);
  await el('[data-side="1"] select').selectOption('');
  assert.equal(await box.locator('canvas').count(),0);
  assert.equal(await el('[data-zone]').isVisible(),false);
  assert.deepEqual(sent,[]);
  assert.deepEqual(errors,[]);
});

test('a phone compares real trims, marks a moment and places the keeper without losing the other shot',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1'},async t=>{
    const folder=await mkdtemp(join(tmpdir(),'gb-log-browser-'));
    t.after(()=>rm(folder,{recursive:true,force:true,maxRetries:3}));
    const libraryFiles=createLibraryFiles({storageDirectory:folder});
    const {p,other,store,origin,send,accessKey}=await studio(t,{libraryFiles});
    const {b,anchor,board,shot,set,log,pin}=slate(store,p);
    const original=join(folder,'clip.mp4');
    await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-v','error','-f','lavfi','-i',
      'testsrc2=size=352x198:rate=24:duration=3','-c:v','libx264','-threads','1',original],{windowsHide:true});
    const bytes=await readFile(original);
    const file=pin('Gesture',bytes);
    await writeFile(join(folder,file),bytes);
    const base='/studio/projects/'+p+'/content',home=base+'/takes',url=home+'/'+board+'/3/'+shot;
    assert.equal((await send(url,undefined,false)).headers.get('location'),'/studio/sign-in');
    assert.equal((await send(url.replace(p,other))).status,404);
    assert.equal((await send(url,input(file),true,'https://elsewhere.test')).status,403);
    assert.equal((await send(url,input(file,{end:'3.001'}))).status,409);
    assert.equal((await send(url,input(file,{status:'keep'}))).status,400);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:320,height:780},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(10000);
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    const errors=[],net=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(!r.url().startsWith(origin))net.push(r.url())});
    const el=selector=>page.locator(selector);
    const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.goto(origin+base+'/references/'+set.id+'#review');
    await el('a[href*="/content/takes/"]').tap();
    await el('[data-tk-save]').waitFor();
    const record=key=>el('[data-tk-save] [name='+key+']');
    assert.equal(await record('reference').inputValue(),set.id);
    await record('file').selectOption(file);
    await el('[data-measure]').tap();
    await page.waitForFunction(()=>document.querySelector('[name=end]').value==='3');
    await record('delta').fill('Lift the lantern slowly.');
    await fits();
    await el('[data-tk-save] .action').tap();
    await el('[data-take]').waitFor();
    const [first]=log.index(p).rows;
    assert.equal(first.end_ms,3000);
    assert.equal(first.reference_id,set.id);
    await page.goto(origin+base+'/storyboards/'+board+'/3');
    await el('#shot-'+shot+' a[href*="/content/takes/"]').tap();
    await el('#log summary').tap();
    await record('file').selectOption(file);
    await record('start').fill('0.5');
    await record('end').fill('2.5');
    await record('delta').fill('Turn away.');
    await el('[data-tk-save] .action').tap();
    await el('[data-side="1"]').waitFor();
    const [second]=log.index(p).rows;
    assert.equal(second.slate,'S01-C01-T02');
    await page.goto(origin+'/studio/projects/'+p);
    await el('.pj-action a[href$="#watch-'+second.id+'"]').tap();
    await el('[data-play]').waitFor();
    assert.equal(await el('[data-side="0"] select').inputValue(),second.id);
    assert.equal(await el('[data-side="1"] select').inputValue(),'');
    const panel=el('[data-strip]'),sample=el('[data-moment]');
    const scan=async mode=>{
      await panel.locator('[data-'+mode+']').tap();
      await page.waitForFunction(()=>document.querySelector('[data-moment]')||document.querySelector('[data-strip] [role=status]').textContent.includes('Cannot'));
      assert.equal(await sample.count(),5,await panel.innerText());
      await fits();
    };
    await panel.locator('summary').tap();
    assert.equal(await sample.count(),0);
    await scan('wide');
    assert.equal(await panel.locator('canvas').count(),5);
    assert.deepEqual(await sample.evaluateAll(nodes=>nodes.map(n=>+n.dataset.moment)),[0,500,1000,1499,1999]);
    await panel.locator('summary').tap();
    await sample.first().waitFor({state:'detached'});
    await fits();
    await page.goto(origin+url);
    await fits();
    await el('[data-play]').tap();
    await page.waitForFunction(()=>Number(document.querySelector('[data-scrub]').value)>180);
    await el('[data-play]').tap();
    await el('[data-scrub]').evaluate(el=>{el.value='676';el.dispatchEvent(new Event('input'))});
    await page.waitForFunction(()=>[...document.querySelectorAll('[data-side] video')].every(v=>!v.seeking&&v.paused&&v.videoWidth>0));
    const look=mode=>el('[data-look="'+mode+'"]').tap();
    const settled=()=>page.waitForFunction(()=>[...document.querySelectorAll('[data-side] video')].every(v=>!v.seeking&&v.paused&&v.videoWidth>0));
    const position=()=>el('[data-side] video').evaluateAll(items=>items.map(el=>Math.round(el.currentTime*1000)));
    const setTime=ms=>el('[data-scrub]').evaluate((e,ms)=>{e.value=ms;e.dispatchEvent(new Event('input'))},ms);
    const layer=el('[data-side="1"] .tk-picture');
    await look('wipe');await fits();
    const area=el('[data-focus-area]'),box=await area.boundingBox();
    await area.tap({position:{x:Math.round(box.width*.75),y:30}});
    assert.ok(Math.abs(Number(await el('[data-mix]').inputValue())-75)<2);
    assert.match(await layer.evaluate(e=>getComputedStyle(e).clipPath),/7[456]%/u);
    await el('[data-magnify]').tap();
    await area.press('ArrowLeft');
    assert.equal(await el('[data-look-mode]').evaluate(e=>e.style.getPropertyValue('--x')),'45%');
    assert.ok(await layer.locator('video').evaluate(e=>getComputedStyle(e).transform.startsWith('matrix(2,')));
    await area.press('Escape');
    assert.equal(await el('[data-magnify]').getAttribute('aria-pressed'),'false');
    await look('blend');
    const opacity=await layer.evaluate(e=>Number(getComputedStyle(e).opacity));
    assert.ok(Math.abs(opacity-.75)<.02);
    await look('difference');
    assert.equal(await layer.evaluate(e=>getComputedStyle(e).mixBlendMode),'difference');
    await el('[data-sync] summary').tap();
    await el('[data-sync-now="0"]').tap();
    assert.equal(await el('[data-cue="0"]').inputValue(),'0.676');
    await el('[data-cue="1"]').fill('3');
    await el('[data-align]').tap();
    assert.match(await el('[data-sync-note]').textContent(),/inside/u);
    await el('[data-cue="1"]').fill('1.176');
    await el('[data-align]').tap();
    await settled();
    assert.equal(await el('[data-scrub]').getAttribute('max'),'1999');
    assert.deepEqual(await position(),[1176,1176]);
    assert.match(await el('[data-clock]').textContent(),/A 0.676 s · B 1.176 s/u);
    await panel.locator('summary').tap();
    await scan('close-up');
    assert.equal(await panel.locator('canvas').count(),10);
    assert.deepEqual(await sample.evaluateAll(nodes=>nodes.map(n=>+n.dataset.moment)),[176,426,676,926,1176]);
    const pictures=await sample.evaluateAll(nodes=>nodes.map(n=>Array.from(n.querySelectorAll('canvas'),c=>c.toDataURL())));
    assert.ok(pictures.every(([a,b])=>a===b));
    assert.equal(new Set(pictures.map(pair=>pair[0])).size,5);
    assert.deepEqual(await position(),[1176,1176]);
    assert.equal(await el('[data-look-mode]').getAttribute('data-look-mode'),'difference');
    await sample.nth(1).tap();
    await settled();
    assert.deepEqual(await position(),[926,926]);
    assert.match(await el('[data-clock]').textContent(),/A 0.426 s · B 0.926 s/u);
    await sample.nth(2).tap();
    await settled();
    assert.deepEqual(await position(),[1176,1176]);
    await panel.locator('summary').tap();
    await el('[data-magnify]').tap();
    await area.press('ArrowUp');
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw new Error('Manual copy')}}}));
    await el('[data-pair-link] button').tap();
    const link=await el('[data-pair-link] input').inputValue();
    assert.equal(link,origin+url+'#pair/'+second.id+'/'+first.id+'/676/1176/difference/'+await el('[data-mix]').inputValue()+'/50/45');
    await page.goto(origin+url+'#pair/'+id()+'/'+first.id+'/676/1176/pair/50/-/-');
    assert.match(await el('[data-pair-status]').innerText(),/Could not restore/u);
    await page.goto('about:blank');
    await page.goto(link);
    await settled();
    await fits();
    assert.deepEqual(await position(),[1176,1176]);
    assert.equal(await el('[data-look-mode]').getAttribute('data-look-mode'),'difference');
    assert.equal(await el('[data-look-mode]').evaluate(e=>e.style.getPropertyValue('--y')),'45%');
    assert.equal(await el('[data-cue="0"]').inputValue(),'0.676');
    assert.deepEqual(await el('[data-side] video').evaluateAll(items=>items.map(el=>el.muted)),[true,true]);
    await el('[data-sync] summary').tap();
    const reviewB=el('#take-'+first.id);
    await reviewB.locator('[data-mark]').tap();
    assert.equal(await reviewB.locator('[name=mark]').inputValue(),'1.176');
    await fits();
    await el('[data-play]').tap();
    await page.waitForFunction(()=>Number(document.querySelector('[data-scrub]').value)>855);
    await el('[data-play]').tap();
    await el('[data-cue="0"]').fill('1.7');
    await el('[data-cue="1"]').fill('0.9');
    await panel.locator('summary').tap();
    // A change while the first decoder is opening must clear the pending strip.
    await page.evaluate(()=>{
      document.querySelector('[data-strip] [data-wide]').click();
      document.querySelector('[data-align]').click();
    });
    assert.equal(await panel.locator('[role=status]').innerText(),'');
    assert.equal(await sample.count(),0);
    await panel.locator('summary').tap();
    assert.equal(await el('[data-scrub]').getAttribute('max'),'1199');
    await settled();
    assert.deepEqual(await position(),[2200,900]);
    await el('[data-unlock]').tap();
    await el('[data-sync] summary').tap();
    await look('pair');
    await setTime(676);
    await settled();
    const actual=await el('[data-side] video').evaluateAll(items=>items.map(el=>Math.round(el.currentTime*1000)));
    assert.deepEqual(actual,[1176,676]);
    await el('[data-shift="-100"]').tap();
    assert.equal(await el('[data-scrub]').inputValue(),'576');
    await el('[data-shift="100"]').tap();
    await el('[data-listen]').first().tap();
    assert.deepEqual(await el('[data-side] video').evaluateAll(items=>items.map(el=>el.muted)),[false,true]);
    const card=el('#take-'+second.id);
    await card.locator('[data-mark]').tap();
    assert.equal(await card.locator('[name=mark]').inputValue(),'0.676');
    await card.locator('[name=decision]').selectOption('keep');
    await card.locator('[name=note]').fill('Private lantern placement');
    await card.getByText('Save decision',{exact:true}).tap();
    const place=card.getByText('Place on board v4',{exact:true});
    await place.waitFor();
    assert.equal(log.get(p,second.id).mark_ms,676);
    assert.equal(b.get(p,board).version,3);
    await card.locator('[data-jump]').tap();
    assert.equal(await el('[data-scrub]').inputValue(),'676');
    assert.equal(await el('[data-side="1"] select').inputValue(),'');
    await fits();
    await page.goto(origin+base+'/storyboards/'+board+'/3');
    await page.getByRole('link',{name:'Shoot progress',exact:true}).tap();
    await el('#shoot').waitFor();
    assert.match(await el('#shoot').innerText(),/0\/2 with pinned footage/u);
    assert.match(await el('#shoot [data-progress=keep]').innerText(),/S01-C01-T02/u);
    assert.doesNotMatch(await el('#shoot').innerText(),/Private lantern placement/u);
    await fits();
    await el('#shoot').getByText('Keeper waiting').tap();
    await page.waitForURL(origin+url+'#take-'+second.id);
    await place.tap();
    await page.waitForURL(origin+base+'/storyboards/'+board+'/4#shot-'+shot);
    assert.equal(b.get(p,board).shots[0].video.start,500);
    await page.getByRole('link',{name:'Shoot progress',exact:true}).tap();
    await el('#shoot [data-progress=clip]').waitFor();
    assert.match(await el('#shoot').innerText(),/1\/2 with pinned footage · 2 s/u);
    assert.equal(await el('#shoot [data-progress=keep]').count(),0);
    assert.equal(await el('#shoot [href*="sequence-actions"]').count(),0);
    await el('#shoot').getByText('Watch',{exact:false}).tap();
    await page.waitForURL(origin+home+'/'+board+'/4/'+shot+'#watch-'+second.id);
    assert.equal(await el('[data-side="0"] select').inputValue(),second.id);
    await page.goto(origin+url+'#watch-'+first.id);
    assert.equal(await el('[data-side="0"] select').inputValue(),first.id);
    assert.equal(await el('[data-side="1"] select').inputValue(),'');
    assert.equal(b.get(p,board).shots[0].video.start,500);
    await page.goto(origin+home);
    await el('[data-tk-filter]').selectOption('board');
    assert.equal(await el('[data-tk-find]:visible').count(),1);
    await el('[data-tk-filter]').selectOption('');
    await el('[data-tk-search]').fill('lantern slowly');
    assert.equal(await el('[data-tk-find]:visible').count(),1);
    assert.match(await el('[data-tk-find]:visible').innerText(),/S01-C01-T01/u);
    await fits();
    const fullFile=pin('Finished gesture',bytes);
    await writeFile(join(folder,fullFile),bytes);
    await page.goto(origin+url+'#take-'+second.id);
    await card.locator('.tk-full').tap();
    const motion=log.get(p,second.id).review_id;
    await page.waitForURL(origin+url+'?finish='+motion+'#log');
    assert.equal(await record('stage').inputValue(),'finish');
    assert.equal(await record('file').inputValue(),'');
    assert.equal(await record('file').locator('option[value="'+file+'"]').count(),0);
    await record('file').selectOption(fullFile);
    await el('[data-measure]').tap();
    await page.waitForFunction(()=>document.querySelector('[name=end]').value==='3');
    await record('delta').fill('Keep the lantern in view.');
    await fits();
    await el('[data-tk-save] .action').tap();
    await el('[data-finish-pair]').waitFor();
    const full=log.open(p,anchor).rows[0];
    assert.equal(full.test_review,motion);
    assert.equal(full.review,0);
    assert.equal(b.get(p,board).version,4);
    const comparison=el('[data-finish-pair]');
    await comparison.tap();
    await settled();
    assert.deepEqual(await position(),[500,0]);
    const finishCard=el('#take-'+full.id);
    await finishCard.locator('[name=mark]').fill('1.176');
    await finishCard.getByText('Save decision',{exact:true}).tap();
    await page.waitForURL(origin+url+'#take-'+full.id);
    await card.locator('[data-note] summary').tap();
    await card.locator('[name=decision]').selectOption('hold');
    await card.locator('[name=mark]').fill('0.2');
    await card.getByText('Save decision',{exact:true}).tap();
    await page.waitForURL(origin+url+'#take-'+second.id);
    assert.match(await el('#take-'+full.id+' .tk-finish').innerText(),/Later decision on test/);
    await comparison.tap();
    await settled();
    assert.deepEqual(await position(),[1176,1176]);
    await setTime(0);
    await comparison.tap();
    await settled();
    assert.deepEqual(await position(),[1176,1176]);
    await fits();
    await el('#take-'+full.id+' .tk-finish a[href^="#decision-"]').tap();
    await page.waitForURL(origin+url+'#decision-'+motion);
    assert.ok(await el('#decision-'+motion).isVisible());
    assert.equal(await el('[data-scrub]').inputValue(),'676');
    await writeFile(join(folder,file),Buffer.alloc(bytes.length));
    assert.equal((await send(url,input(file))).status,409);
    assert.equal(log.open(p,anchor).rows.length,3);
    assert.deepEqual(errors,[]);
    assert.deepEqual(net,[]);
});

import {studioWorkReview} from '../src/creative-review.mjs';
import {reviewPart} from '../src/review-questions.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';

import {shootExercise} from '../src/register/shoot-exercise.mjs';

test('a shot plan follows one saved position through reorder and limits each specialist to a rehearsal',async t=>{
  const {store,other}=await studio(t);
  const p=store.createProject({title:'Private game',media:'game',description:'Hidden choice',creator:'Creator'});
  const {board,b,shot,reverse,pin}=slate(store,p,'Look at the light.\r\nTurn slowly.');
  const videoId=pin('Private video');
  b.update(p,board,'save',reverse,{expected:'3',title:'Private reaction',picture:'One hand.',videoId,start:'0',end:'1.625'});
  const subject='shoot.'+board+'.4.1';
  const read=()=>studioWorkReview(store,p,subject);
  const draft=read();
  assert.equal(draft.version,4);
  assert.equal(draft.link,'/content/matches/'+board+'/4#shoot-1');
  assert.match(draft.question,/Shot 2 · clip · 1.625 s/u);
  assert.doesNotMatch(draft.question,/Look at the light/u);
  assert.match(draft.direction,/Look at the light/u);
  const browser=draft.direction.replaceAll('\r\n','\n');
  assert.ok(browser.includes('light.\nTurn slowly.'));
  for(const role of draft.crew){
    const scoped=reviewPart(draft,browser,role);
    assert.equal(scoped.kind,'shoot');
    assert.equal(scoped.ask,draft.parts.asks[role]);
    assert.ok(!scoped.shared.includes('Film Director'));
    assert.deepEqual(scoped,reviewPart(draft,browser.replaceAll('\n','\r\n'),role));
  }
  assert.deepEqual(draft.crew,['film-director','continuity-editor','asset-librarian','gameplay-designer']);
  for(const text of [draft.question,draft.direction]){
    assert.ok(text.length<1800);
    for(const secret of [board,p,shot,reverse,videoId,'Private','Hidden','Signal','One hand.','Bridge','wind'])
      assert.ok(!text.includes(secret),secret);
    for(const role of draft.crew){
      const {shared,ask,shoot}=reviewPart(draft,text,role);
      assert.equal(shared.includes('Look at the light.'),text===draft.direction);
      assert.equal(ask,draft.parts.asks[role]);
      assert.deepEqual(shoot,{number:1,version:4});
      const plan=shootExercise(role,shoot);
      assert.equal(plan.read('{"test":"approve","reason":"ok"}'),undefined);
      for(const choice of plan.format.properties.test.enum){
        const answer=plan.read(JSON.stringify({test:choice,reason:'Keep the gesture clear.'}));
        assert.ok(answer.startsWith('Shot 1 · Board v4 · '));
        if(role==='gameplay-designer')assert.match(answer,/skip/iu);
      }
    }
  }
  assert.ok(!reviewPart(draft,draft.question+' New instruction','film-director')?.shoot);
  assert.throws(()=>studioWorkReview(store,other,subject),e=>e.status===404);
  assert.throws(()=>studioWorkReview(store,p,'shoot.'+board+'.4.3'),e=>e.status===404);
  for(const part of ['4.0','4.13','4.01','04.1','4.1.foo'])
    assert.throws(()=>studioWorkReview(store,p,'shoot.'+board+'.'+part),e=>e.status===400);
  const post={id:id(),brief:draft.question};
  assert.throws(()=>store.postBrief(p,post,undefined,undefined,{studioWork:'shoot.'+board+'.4.3'}),e=>e.status===404);
  store.postBrief(p,post,undefined,undefined,{studioWork:subject});
  b.update(p,board,'up',reverse,{expected:'4'});
  assert.deepEqual(read(),draft);
  assert.equal(b.get(p,board).shots[1].id,shot);
});

test('the shot plan on a phone opens an unsent film crew draft and returns to that version',
  {skip:!chrome},async t=>{
    const {store,origin,accessKey}=await studio(t,{runner:{validateTask(){}}});
    const p=store.createProject({title:'Train platform',media:'film',description:'The final departure',creator:'Creator'});
    const dir=await mkdtemp(join(tmpdir(),'gb-board-crew-'));
    t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
    store.missions.saveScope(p,{workspace:dir,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
    const {pin,board,b,anchor,shot,log}=slate(store,p);
    const file=pin('Private waiting clip');
    const waiting=await log.log(p,anchor,input(file),noop,noop);
    log.review(p,waiting.id,decision());
    const root=origin+'/studio/projects/'+p;
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:320,height:764},hasTouch:true});
    page.setDefaultTimeout(8900);
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    const errors=[],sent=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.method()==='POST')sent.push(r.url())});
    const el=s=>page.locator(s);
    const url=root+'/content/matches/'+board+'/3';
    await page.goto(url);
    const subject='shoot.'+board+'.3.2';
    assert.equal(await el('.mc-invite select').inputValue(),subject);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await el('.mc-invite button').tap();
    await page.waitForURL(root+'/canvas?studioWork='+subject);
    assert.equal(await el('[data-use-piece]').isChecked(),false);
    await el('[data-reference-crew]').tap();
    assert.match(await el('#lc-text').inputValue(),/Plan shot 2 of 2/u);
    assert.doesNotMatch(await el('#lc-text').inputValue(),/Private|One hand|Hold the wind/u);
    assert.deepEqual(await el('[data-member]:checked').evaluateAll(nodes=>nodes.map(n=>n.dataset.member).sort()),
      ['asset-librarian','continuity-editor','film-director','supervising-sound-editor']);
    b.update(p,board,'down',shot,{expected:'3'});
    await page.keyboard.press('Escape');
    await el('a[href$="#shoot-2"]').first().tap();
    await page.waitForURL(url+'#shoot-2');
    assert.match(await el('#shoot-2').innerText(),/Reverse/u);
    assert.deepEqual(sent,[]);
    assert.deepEqual(errors,[]);
    assert.equal(store.missions.list(p,4).length,0);
});

test('a game sends one playback question to each specialist and keeps the exact decision through a reversal',async t=>{
  const {store,other}=await studio(t);
  const p=store.createProject({title:'Private game',media:'game',description:'Hidden choice',creator:'Creator'});
  const {pin,log,set,anchor}=slate(store,p);
  const file=pin('Private marker');
  const entry=store.assetRegister.save(p,{request:id(),mode:'add',prior:'',name:'Secret movement',role:'motion',
    state:'Final run',cue:'Keep the left pin still.',file});
  const {id:entryId,revision,code}=entry;
  const chosen=store.references.save(p,{id:id(),title:'Private movement',method:'hybrid',action:'Change framing',
    keep:'Lamp left.',avoid:'Crowds',anchor,rows:[{role:'motion',version:file,entry:entryId,code,revision,cue:'Show the frame.'}]});
  const one=await log.log(p,anchor,input(file,{reference:chosen.id}),noop,noop);
  const check=log.review(p,one.id,decision({decision:'fix',mark:'0.375',note:'Watch the sleeve.'}));
  const subject='slate.'+check.review_id;
  const read=()=>studioWorkReview(store,p,subject);
  const draft=read();
  assert.equal(draft.version,1);
  assert.equal(draft.crew.length,4);
  assert.match(draft.question,/Movement × 1/u);
  assert.match(draft.question,/0.375 s/u);
  assert.ok(!draft.question.includes('sleeve'));
  for(const text of [draft.question,draft.direction]){
    assert.ok(text.length<1800);
    for(const secret of [one.id,p,file,set.id,entryId,'Secret','Private','Hidden','Keep the','Lamp','Hold one beat','Show the frame'])
      assert.ok(!text.includes(secret),secret);
    for(const role of draft.crew){
      const {shared,ask}=reviewPart(draft,text,role);
      assert.equal(shared.includes('sleeve'),text===draft.direction);
      assert.equal(ask,draft.parts.asks[role]);
      if(role==='gameplay-designer')assert.match(ask,/skipping/u);
    }
  }
  assert.throws(()=>studioWorkReview(store,other,subject),e=>e.status===404);
  const post={id:id(),brief:draft.question};
  store.postBrief(p,post,undefined,undefined,{studioWork:subject});
  const changed=log.review(p,one.id,decision({expected:'1'}));
  assert.throws(()=>store.postBrief(p,post,undefined,undefined,{studioWork:'slate.'+changed.review_id}));
  assert.deepEqual(read(),draft);
  assert.equal(log.get(p,one.id).decision,'keep');
});

import {createProductionRunner} from '../src/production-runner.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';
import {realpath} from 'node:fs/promises';

async function takeCrew(t,{store,runner,p,dir,base,subject,review,send,brief=review.question,handoff=false}){
  const live=process.env.GAMEBRAIN_TEST_TAKE_OPENBOT,packets=[];
  const model=live?createOllamaBackend({model:live}):{
    provider:'ollama',model:'fixture',async installedDigest(){return 'a'.repeat(64)},
    async complete({format}){
      if(handoff){
        const choices=format.properties.proposal?.enum;
        const i=packets.length-2;
        const answer=choices?{response:'keep',reason:'The left edge needs a clear silhouette.',
          proposal:choices[[6,0,2,1][i]],next:['Keep a gap between the objects.','Leave one edge free of glare.',
            'Frame the two edge lights together.','Watch both exits on the phone.'][i]}:
          Object.fromEntries(review.crew.map((id,index)=>[id,['Place the walls.','Mark two objects.','Light both ends.','Plan a wide opening.'][index]]));
        return {complete:true,message:{role:'assistant',content:JSON.stringify(answer)}};
      }
      const check=format.properties.opening?
        {opening:'Under a copper sky, the last light trembled.',why:'Start with something we can follow.'}:
        {test:format.properties.test.enum[0],reason:'The detail may change sides.'};
      return {complete:true,message:{role:'assistant',content:JSON.stringify(check)}};
    }
  };
  const hook={...model,async complete(args){
    packets.push(args.messages[1].content);
    return model.complete(args);
  }};
  const backend=live?createOpenBotTextBackend({backend:hook,scratchRoot:dir,executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE}):hook;
  const {missions}=store;
  Object.assign(runner,createProductionRunner({openBot:{async listAgents(){return []}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})}));
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{await worker.stop();await runner.stop()});
  const scopeId=missions.saveScope(p,{workspace:dir,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  const fields={id:id(),scopeId,studioWork:subject,brief,askTeam:'yes',...(handoff&&{handoffLead:review.lead}),
    ...Object.fromEntries(review.crew.map(role=>['role-'+role,'yes']))};
  const result=await send(base+'/canvas',fields);
  assert.equal(result.status,303,result.status!==303?(await result.text()).slice(-250):'');
  const mission=result.headers.get('location').split('/').at(-1);
  const details=missions.details(p,mission);
  assert.equal(details.state,'draft');
  assert.equal(packets.length,0);
  missions.authorize(p,mission,'mission',details.reviewKey);
  for(let i=0;i<10&&await worker.tick();i++)await runner.stop();
  const {tasks}=missions.details(p,mission);
  assert.deepEqual(tasks.map(r=>r.run_state),Array(handoff?5:4).fill('completed'),tasks.map(r=>r.last_error).join(' '));
  return {packets,mission};
}

test('a proposed room leaves a walkable route for each action pair, including a second performer',async()=>{
  const {stageMenu,stagePlans}=await import('../src/worlds/set-crew.mjs');
  const {stageLayout,layouts}=await import('../src/figure/stage-dressing.mjs');
  const {dressForActions}=await import('../src/worlds/blocking.mjs');
  const role='prop-artist';
  for(const text of stageMenu(role)){
    const row={role,mission:'one',kind:'staging',body:'Why\n'+text+'\nNext'};
    const groups=stagePlans([row,{...row,mission:'two'},{...row,mission:'three',role:'film-director'},
      {...row,mission:'four',kind:'other'},{...row,mission:'five',body:'Why\ncustom\nNext'}]);
    assert.deepEqual(groups.map(x=>x.mission),['one','two']);
    const {value}=groups[0].picks[0];
    for(const name of Object.keys(layouts))for(const pair of [true,false]){
      const layout=stageLayout(name);
      const dressed=dressForActions(layout,pair,165,value,true);
      for(const side of ['left','right'])assert.equal(dressed.find(x=>x.role===side)?.kind,value[side]);
      assert.deepEqual(layout,stageLayout(name));
    }
  }
});

test('art department hands four actual staging decisions to a saved opening',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:process.env.GAMEBRAIN_TEST_TAKE_OPENBOT?300000:45000},async t=>{
  const runner={};
  const {store,dir,p,other,send,origin,accessKey,url,a,save,approve}=await storyFixture(t,runner);
  const {sceneExample}=await import('../src/story-lab/scene.mjs');
  const {fromOpening}=await import('../src/worlds/blocking.mjs');
  const {endFrame}=await import('../src/story-lab/rehearsal.mjs');
  const scene=save({...sceneExample,left:'Lift the bar',right:'Signal at the window'});
  const decision=approve(scene);
  const drafts=store.storyPreviews;
  const passage='Two guards on a rooftop. Keep the ending private.';
  const source={title:'Private standoff',credit:'Anonymous captain',passage,latest:'',choice:scene.id,decision};
  const first=drafts.keep(p,a.id,source);
  const second=drafts.keep(p,a.id,{title:'Later',credit:'',passage,previous:first,latest:first});
  const base='/studio/projects/'+p,subject='staging.'+first;
  const review=studioWorkReview(store,p,subject);
  assert.throws(()=>studioWorkReview(store,other,subject));
  assert.ok(!review.question.includes('Lift the bar'));
  assert.match(review.direction,/Left action · Lift the bar\nRight action · Signal at the window/u);
  assert.equal(review.lead,'art-assets-lead');
  const {packets,mission}=await takeCrew(t,{store,runner,p,dir,base,subject,review,send,brief:review.direction,handoff:true});
  assert.ok(packets.length>=5);
  for(const raw of packets){
    for(const key of [p,first,scene.id,dir,source.title,source.credit,passage,'Private production','Keep the ending private.'])
      assert.ok(!raw.includes(key),key);
  }
  assert.equal(drafts.open(p,a.id,second).plans.length,0);
  const [team]=drafts.open(p,a.id,first).plans;
  assert.equal(team?.mission,mission);
  assert.deepEqual(team.picks.map(x=>x.area),['room','objects','light','camera']);
  const picked=Object.fromEntries(team.picks.map(item=>[item.area,item.value]));
  const request={team:mission,use:team.picks.map(x=>x.area)};
  const before=fromOpening(store,p,first,true);
  const after=fromOpening(store,p,first,true,request);
  assert.equal(before.plan.set,'terrace');
  assert.equal(after.plan.set,'studio');
  assert.equal(after.plan.light,picked.light);
  assert.equal(after.plan.shots.reduce((n,s)=>n+s.frames,0),endFrame(sceneExample));
  assert.deepEqual(after.plan.shots.map(x=>x.frames),before.plan.shots.map(x=>x.frames));
  for(const side of ['left','right'])assert.equal(after.plan.dressing.find(x=>x.role===side)?.kind,picked.objects[side]);
  const stage=base+'/film-stage?firstShot='+first+'&team='+mission;
  for(const invalid of ['','&use=room&use=room','&use=bogus','&team='+mission+'&use=room','&use=light&playScene='+first])
    assert.ok((await send(stage+invalid)).status>=400,invalid);
  assert.equal((await send(stage.replace(first,second)+'&use=camera')).status,409);
  assert.equal((await send(stage.replace(p,other)+'&use=camera')).status,404);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(12000);
  const el=s=>page.locator(s);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+base+review.link);
  assert.equal(await el('.story-art a').getAttribute('href'),base+'/canvas?studioWork='+subject);
  assert.ok(await el('.story-art').isVisible());
  assert.equal(await el('.story-art [name=use]:checked').count(),4);
  await el('.story-art [value=room]').uncheck();
  await el('.story-art [value=objects]').uncheck();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  const [popup]=await Promise.all([page.waitForEvent('popup'),el('.story-art [name=firstShot]').tap()]);
  const host=popup.locator('[data-film-stage]:not([inert])');
  await host.waitFor({timeout:15000});
  const {plan}=JSON.parse(await host.getAttribute('data-film-stage'));
  assert.equal(plan.light,picked.light);
  assert.equal(plan.set,'terrace');
  assert.equal(plan.shots.reduce((n,x)=>n+x.frames,0),60);
  assert.deepEqual(fromOpening(store,p,first,true),before);
  assert.equal(drafts.get(p,first).passage,passage);
});

test('the opening crew proposes new first words on just one saved version and leaves the rest intact',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:process.env.GAMEBRAIN_TEST_TAKE_OPENBOT?240000:45000},async t=>{
  const runner={};
  const {store,dir,p,other,send,origin,accessKey,url,file,a}=await storyFixture(t,runner);
  const v=store.storyPreviews;
  const start='The last light flickered under a copper sky.';
  const tail='  Keep this secret.\nThe signal was for me.';
  const source={passage:start+tail,title:'Private entrance',credit:'Anonymous captain',ending:'Never send this.'};
  const first=v.keep(p,a.id,{...source,latest:''});
  const second=v.keep(p,a.id,{...source,passage:'Another draft.',latest:first,previous:first});
  const base='/studio/projects/'+p,subject='sampler.'+first;
  const review=studioWorkReview(store,p,subject);
  assert.throws(()=>studioWorkReview(store,other,subject));
  assert.equal(review.link,url.slice(base.length)+'?draft='+first+'#crew');
  assert.deepEqual(review.crew,['prose-writer','film-director','narrative-continuity-specialist','editor']);
  assert.ok(!review.question.includes(start));
  assert.ok(review.direction.includes(start));
  const {lockedQuestion}=await import('../src/bloodshot/word-lock.mjs');
  const locked=lockedQuestion({start},review.direction,'last light, copper sky');
  const {packets}=await takeCrew(t,{store,runner,p,dir,base,subject,review,send,brief:locked});
  assert.ok(packets.length>=4&&packets.length<=8);
  for(const body of packets){
    for(const key of [p,file,dir,first,second,'Private production',source.title,source.credit,source.ending,
      'Keep this secret','The signal was for me','Another draft','Do not share','Private book'])assert.ok(!body.includes(key),key);
    assert.equal(Object.values(review.selectedParts.asks).filter(ask=>body.includes(ask)).length,1);
    assert.ok(body.includes(start));
    assert.doesNotMatch(body,/train switch puzzle|opening characters|2\.5 s film/u);
    assert.deepEqual(JSON.parse(body).wordsToKeep,['last light','copper sky']);
  }
  assert.equal(v.open(p,a.id,null).replies.length,0);
  const replies=v.open(p,a.id,first).replies;
  assert.equal(replies.length,4);
  assert.ok(replies.every(r=>r.kind==='opening'&&
    (r.body.endsWith('Kept · last light, copper sky')||r.body.startsWith('Needs revision · '))),JSON.stringify(replies));
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:760},hasTouch:true});
  page.setDefaultTimeout(8000);
  const el=s=>page.locator(s),errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+base+review.link);
  const text=el('[name=passage]'),tryIt=el('[data-try-line]').first();
  assert.equal(await el('#crew a').getAttribute('href'),base+'/canvas?studioWork='+subject);
  const [canvas]=await Promise.all([page.waitForEvent('popup'),el('#crew a').tap()]);
  const piece=canvas.locator('[data-use-piece]');
  assert.equal(await piece.isChecked(),false);
  await canvas.locator('[data-share-piece] summary').tap();
  assert.equal(await canvas.locator('[data-piece-text]').inputValue(),review.direction);
  const terms=canvas.locator('[data-opening-terms]');
  await terms.fill('lightning');
  await piece.check();
  await canvas.locator('[data-reference-crew]').tap();
  assert.equal(await canvas.locator('#lc-text').inputValue(),'');
  assert.match(await canvas.locator('[data-piece-info]').textContent(),/different words/);
  await terms.fill('last light, copper sky');
  await canvas.locator('[data-reference-crew]').tap();
  assert.equal(await canvas.locator('#lc-text').inputValue(),locked);
  assert.deepEqual(await canvas.locator('[data-member]:checked').evaluateAll(nodes=>nodes.map(n=>n.dataset.member).sort()),
    [...review.crew].sort());
  assert.equal(store.missions.list(p,4).length,1);
  await canvas.close();
  assert.equal(await el('.story-reason strong').count(),4);
  if(!process.env.GAMEBRAIN_TEST_TAKE_OPENBOT){
    assert.equal(await el('.story-replies article').count(),1);
    assert.equal(await el('[data-try-line]').count(),1);
  }
  assert.equal(await page.evaluate(()=>document.body.scrollWidth>innerWidth),false);
  const changes=el('.opening-edits').first();
  await changes.locator('summary').tap();
  assert.deepEqual(await changes.locator('bdi').allTextContents(),[start,await tryIt.getAttribute('data-try-line')]);
  assert.ok(await changes.locator('del,ins').count()>0);
  await el('[name=consent]').check();
  await tryIt.tap();
  assert.equal(await tryIt.getAttribute('aria-pressed'),'true');
  const changed=await text.inputValue();
  assert.notEqual(changed,source.passage);
  assert.equal(changed,(await tryIt.getAttribute('data-try-line'))+tail);
  assert.ok(!await el('[name=consent]').isChecked());
  await el('[data-original-line]').tap();
  assert.equal(await tryIt.getAttribute('aria-pressed'),'false');
  assert.equal(await text.inputValue(),source.passage);
  await tryIt.tap();
  await text.fill(changed+' My edit.');
  assert.equal(await tryIt.isEnabled(),false);
  assert.equal(await el('[data-original-line]').isVisible(),false);
  await el('[data-keep-story]').tap();
  await el('.story-history strong').filter({hasText:'Private version 3 · from 1'}).waitFor();
  assert.equal(await text.inputValue(),changed+' My edit.');
  assert.equal(await el('.story-replies').count(),0);
  assert.equal(v.get(p,first).passage,source.passage);
  assert.equal(v.get(p,second).passage,'Another draft.');
  assert.deepEqual(errors,[]);
});

test('crew reads only a bounded first sentence and formats valid proposals separately from tests',async()=>{
  const {firstPhrase,openingExercise,openingSuggestion}=await import('../src/worlds/crew.mjs');
  assert.equal(firstPhrase('Only this\nNever this'), 'Only this');
  assert.equal(firstPhrase('灯りが消えた。秘密です。'),'灯りが消えた。');
  assert.equal(firstPhrase('x'.repeat(281)),undefined);
  const role='gameplay-designer';
  const test=openingExercise(role,{words:false});
  const body=test.read(JSON.stringify({exercise:'Skip and try the first move.',why:'Find a missing cue.'}));
  assert.equal(openingSuggestion({kind:'sampler',role,body}),undefined);
  const proposal=openingExercise(role,{words:true});
  assert.equal(proposal.read(JSON.stringify({opening:'First\nWhy · misleading',why:'Check it.'})),undefined);
  const reply=proposal.read(JSON.stringify({opening:'The lever shook.',why:'It draws the eye.'}));
  assert.equal(openingSuggestion({kind:'opening',role,body:reply}),'The lever shook.');
  assert.equal(openingSuggestion({kind:'sampler',role,body:reply}),undefined);
  const keep=openingExercise(role,{words:true,terms:['lever']});
  const wrong=keep.read(JSON.stringify({opening:'The handle shook.',why:'It draws the eye.'}));
  assert.match(wrong,/Missing · lever/u);
  assert.equal(openingSuggestion({kind:'opening',role,body:wrong}),undefined);
  const {compareWords}=await import('../src/worlds/change-words.mjs');
  const before='Ice, ice 🧊 茶と水!',after='ice 🧊 and 水!';
  const {original,suggestion}=compareWords(before,after);
  const render=parts=>parts.map(part=>part.text).join('');
  const kept=parts=>render(parts.filter(x=>!x.changed));
  assert.equal(render(original),before);
  assert.equal(render(suggestion),after);
  assert.equal(kept(original),kept(suggestion));
  assert.ok(kept(original).includes('🧊'));
  assert.throws(()=>compareWords('a'.repeat(281),after));
});

test('crew replies compare the reviewed trim after another decision without disturbing the main pair',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:process.env.GAMEBRAIN_TEST_TAKE_OPENBOT?240000:45000},async t=>{
  const dir=await realpath(await mkdtemp(join(tmpdir(),'gb-take-replies-')));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const runner={},libraryFiles=createLibraryFiles({storageDirectory:dir});
  const {store,other,send,origin,accessKey}=await studio(t,{runner,libraryFiles});
  const p=store.createProject({title:'Private project',media:'game',description:'Wait here.',creator:'Author'});
  const {log,anchor,pin,set,b,shot}=slate(store,p);
  const original=join(dir,'private.mp4');
  await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-v','error','-f','lavfi','-i',
    'testsrc2=size=320x180:rate=24:duration=2','-c:v','libx264','-threads','1',original],{windowsHide:true});
  const bytes=await readFile(original),file=pin('Private film',bytes);
  await writeFile(join(dir,file),bytes);
  const take=await log.log(p,anchor,input(file,{reference:set.id}),noop,noop);
  const peer=await log.log(p,anchor,input(file,{start:'0'}),noop,noop);
  const old=log.review(p,take.id,decision({decision:'fix',mark:'0.625',note:'Watch for a change in the sleeve.'}));
  const subject='slate.'+old.review_id,review=studioWorkReview(store,p,subject);
  const base='/studio/projects/'+p,home=base+'/content/takes/'+anchor.board+'/3/'+anchor.shot;
  const route=home+'?crew='+old.review_id;
  assert.deepEqual((await (await send(route)).json()).rows,[]);
  const {packets}=await takeCrew(t,{store,runner,p,dir,base,subject,review,send});
  assert.ok(packets.length>=4&&packets.length<=8);
  for(const body of packets){
    assert.ok(![p,file,old.id,old.review_id,anchor.board,dir,'Private film','change in the sleeve','North light'].some(item=>body.includes(item)));
    assert.equal(Object.values(review.parts.asks).filter(ask=>body.includes(ask)).length,1);
    assert.match(body,/0\.625 s/);
  }
  const later=log.review(p,take.id,decision({expected:'1',mark:'0.015'}));
  b.update(p,anchor.board,'down',shot,{expected:'3'});
  for(const path of [route.replace('/3/','/4/'),route.replace(p,other),route.replace(shot,id())])
    assert.equal((await send(path)).status,404);
  assert.deepEqual((await (await send(home+'?crew='+later.review_id)).json()).rows,[]);
  const r=await send(route),data=await r.json();
  assert.match(r.headers.get('cache-control'),/no-store/);
  assert.equal(data.mark,625);
  assert.equal(data.take,take.id);
  assert.equal(data.rows.length,4);
  assert.ok(data.rows.every(row=>row.check),JSON.stringify(data.rows));
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:780},hasTouch:true});
  page.setDefaultTimeout(12000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()!=='GET'||!r.url().startsWith(origin+'/'))posts.push(r.url())});
  const el=s=>page.locator(s),box=el('#decision-'+old.review_id);
  await page.goto(origin+home.replace('/3/','/4/')+'#decision-'+old.review_id);
  await page.waitForFunction(()=>document.querySelector('[data-scrub]').value==='625');
  // B is on Solo A. Trying A again should leave exactly one enabled player.
  await el('[data-side="1"] select').selectOption(take.id);
  assert.equal(await el('[data-side="0"] select').inputValue(),take.id);
  assert.equal(await el('[data-side="1"] select').inputValue(),'');
  await el('[data-side="1"] select').selectOption(peer.id);
  await el('[data-scrub]').fill('311');
  const card=el('#take-'+take.id);
  await card.locator('[data-note] summary').tap();
  await card.locator('[name=note]').fill('Keep my own draft.');
  await box.locator('[data-responses]').tap();
  await box.locator('.tk-answers b').first().waitFor();
  assert.equal(await box.locator('.tk-answers section').count(),4);
  const play=box.getByRole('button',{name:'Compare at mark'});
  assert.equal(await play.count(),2);
  await play.first().tap();
  await box.locator('figcaption').filter({hasText:'0.625 s · Saved mark'}).waitFor();
  await box.locator('[aria-pressed=false]').first().tap();
  assert.doesNotMatch(await box.locator('figcaption').innerText(),/0\.625 s/);
  await box.getByRole('button',{name:'Inspect the ending'}).tap();
  await box.locator('figcaption').nth(1).waitFor();
  assert.equal(await box.locator('figure').count(),2);
  assert.equal(await el('[data-scrub]').inputValue(),'311');
  assert.equal(await card.locator('[name=note]').inputValue(),'Keep my own draft.');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await box.locator('[data-responses]').tap();
  assert.equal(await box.locator('canvas').count(),0);
  store.library.unpin(p,file);
  await box.locator('[data-responses]').tap();
  await box.locator('.tk-answers b').first().waitFor();
  assert.equal(await play.count(),0);
  assert.deepEqual(errors,[]);
  assert.deepEqual(posts,[]);
});

test('a phone can return from Canvas to the old note and mark after a different decision',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1'},async t=>{
    const dir=await mkdtemp(join(tmpdir(),'gb-slate-review-'));
    t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
    const {store,p,origin,send,other,accessKey}=await studio(t,{runner:{validateTask(){}},
      libraryFiles:createLibraryFiles({storageDirectory:dir})});
    const {pin,log,anchor}=slate(store,p);
    const root='/studio/projects/'+p;
    const movie=join(dir,'private.mp4');
    await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-v','error','-f','lavfi','-i',
      'testsrc2=size=320x180:rate=24:duration=2','-c:v','libx264','-threads','1',movie],{windowsHide:true});
    const bytes=await readFile(movie),file=pin('Private motion',bytes);
    await writeFile(join(dir,file),bytes);
    const one=await log.log(p,anchor,input(file),noop,noop);
    const fix=log.review(p,one.id,decision({decision:'fix',mark:'0.625',note:'Check for a private mark on the button.'}));
    const subject='slate.'+fix.review_id;
    const path=root+'/canvas?studioWork='+subject;
    const scopeId=store.missions.saveScope(p,{workspace:dir,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
    assert.equal((await send(path.replace(p,other))).status,404);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:320,height:764},hasTouch:true});
    page.setDefaultTimeout(8900);
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    const errors=[],sent=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.method()==='POST')sent.push(r.url())});
    const el=s=>page.locator(s);
    const detail=origin+root+'/content/takes/'+anchor.board+'/3/'+anchor.shot;
    await page.goto(detail);
    await el('.tk-saved a[href*="studioWork=slate."]').tap();
    await page.waitForURL(origin+path);
    assert.equal(await el('[data-use-piece]').isChecked(),false);
    await el('[data-reference-crew]').tap();
    const question=await el('#lc-text').inputValue();
    assert.match(question,/0.625 s.*trim/u);
    assert.doesNotMatch(question,/private mark|Private motion/u);
    assert.deepEqual(await el('[data-member]:checked').evaluateAll(nodes=>nodes.map(n=>n.dataset.member).sort()),
      ['asset-librarian','continuity-editor','film-director']);
    assert.equal(store.missions.list(p,4).length,0);
    assert.deepEqual(sent,[]);
    const ask={id:id(),brief:question,studioWork:subject,scopeId,askTeam:'yes','role-continuity-editor':'yes'};
    assert.equal((await send(root+'/canvas',ask)).status,303);
    const changed=log.review(p,one.id,decision({expected:'1',mark:'0.111'}));
    assert.equal((await send(root+'/canvas',{...ask,studioWork:'slate.'+changed.review_id})).status,409);
    await page.goto(origin+path);
    await el('[data-share-piece] summary').tap();
    await el('[data-use-piece]').check();
    await el('[data-reference-crew]').tap();
    assert.match(await el('#lc-text').inputValue(),/private mark/u);
    await page.keyboard.press('Escape');
    await el('a[href*="#decision-"]').first().tap();
    await page.waitForURL(detail+'#decision-'+fix.review_id);
    assert.ok(await el('#decision-'+fix.review_id).isVisible());
    assert.equal(await el('[data-scrub]').inputValue(),'625');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.equal(log.get(p,one.id).review,2);
    assert.deepEqual(errors,[]);
});

test('an earlier take can teach a rule while retaining the exact trim mark and private note',async t=>{
  const {store,p,other}=await studio(t);
  const {anchor,pin,log}=slate(store,p);
  const one=await log.log(p,anchor,input(pin('Private marker')),noop,noop);
  const first=log.review(p,one.id,decision({mark:'0.375',note:'Unaired detail.'}));
  const token='take.'+first.review_id;
  const decisions=store.projectDecisions;
  const source=decisions.fromShot(p,token);
  assert.match(source.label,/0.375 s/u);
  assert.ok(source.path.endsWith('#decision-'+first.review_id));
  assert.throws(()=>decisions.fromShot(other,token),{status:404});
  const rule={id:id(),title:'First glance',outcome:'accepted',direction:'Hold one beat.',rationale:'See the shift.',
    digest:source.digest,shot:token};
  decisions.record(p,rule);
  const next=log.review(p,one.id,decision({expected:'1',mark:'0',note:'Later suggestion.'}));
  const earlier=decisions.fromShot(p,token);
  assert.equal(earlier.current.id,rule.id);
  assert.equal(earlier.newer,'take.'+next.review_id);
  assert.equal(earlier.note,'Unaired detail.');
  assert.equal(earlier.digest,source.digest);
  assert.deepEqual(earlier.others.map(r=>r.note),['Later suggestion.']);
  assert.ok(!JSON.stringify(decisions.context(p)).includes('Unaired detail.'));
});
