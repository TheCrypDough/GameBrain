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
import {starter} from '../src/systems/starters.mjs';
import {reelPlan,captions} from '../src/systems/reel.mjs';
import {techniques} from '../src/look/profiles.mjs';
const project=(s,media)=>s.createProject({media,title:'Closed playtest',creator:'Studio',description:'Private'});
const game=()=>({id:randomUUID(),previous:null,workflow:null,rules:starter('craft'),steps:[1,0,1,2]});
const direction=()=>({title:'Go',ending:'What next?',first:2,last:4,hold:24,format:'landscape',mode:'glass',palette:techniques.anime.palette});
const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;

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
  return {s,p,q,cookie,origin,send,path:'/studio/projects/'+p+'/systems'};
}

test('the animated cut retains pre-roll state, whole frames, captions and a precise ending',()=>{
  const movie=reelPlan(game(),direction());
  assert.deepEqual(movie.shots.map(shot=>shot.start),[0,48,72,96,120]);
  assert.equal(movie.frames,168);
  assert.equal(movie.shots[2].detail,'Alloy   1 → 2   ·   10 XP');
  assert.equal(movie.shots.at(-1).kicker,'Goal reached');
  assert.match(captions(movie),/00:00:04,000 --> 00:00:05,000\nTurn 04 · Build core/);
  const literal=reelPlan(game(),{...direction(),title:'Use <b>this</b> & that'});
  assert.match(captions(literal),/Use &lt;b&gt;this&lt;\/b&gt; &amp; that/);
  const portrait=reelPlan(game(),{...direction(),last:3,format:'portrait'});
  assert.equal(portrait.shots.at(-1).kicker,'After turn 3');
  assert.equal(portrait.width,720);
  assert.equal(portrait.height,1280);
  for(const patch of [{title:''},{ending:'a\nb'},{palette:['#fff']},{palette:Array(5).fill('red')},{first:0},{last:6},
    {first:4,last:3},{extra:1},{mode:'__proto__'},{format:'toString'},{hold:72.5},{hold:100}]){
    assert.throws(()=>reelPlan(game(),{...direction(),...patch}));
  }
});

test('private edits and film history restore against their own recorded playtest',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-reel-'));
  t.after(()=>rm(root,{force:true,recursive:true,maxRetries:3}));
  const from=join(root,'source'),to=join(root,'destination'),archive=join(root,'backup'),file=join(from,'studio.sqlite');
  await mkdir(join(from,'library'),{recursive:true});
  const original=openStudio(file),p=project(original,'film'),q=project(original,'game');
  const saved=original.systems.save(p,game()),other=original.systems.save(p,game());
  original.close();
  const prior=new DatabaseSync(file);
  prior.exec('DROP TABLE system_movie; DROP TABLE system_reel; PRAGMA user_version=180;');prior.close();
  const s=openStudio(file);
  const payload={id:randomUUID(),settings:direction()};
  const film=s.systemReels.save(p,saved.id,payload);
  assert.deepEqual(s.systemReels.save(p,saved.id,payload),film);
  assert.throws(()=>s.systemReels.save(p,other.id,payload),{status:409});
  assert.throws(()=>s.systemReels.open(p,other.id,film.id),{status:404});
  assert.throws(()=>s.systemReels.open(q,saved.id,film.id),{status:404});
  for(let i=0;i<24;i++)s.systemReels.save(p,saved.id,{id:randomUUID(),settings:{...direction(),title:'Shot '+i}});
  assert.equal(s.systemReels.list(saved,Number.MAX_SAFE_INTEGER).before,2);
  assert.equal(s.systemReels.list(saved,2).rows[0].id,film.id);
  s.close();
  assert.equal((await backupStudio(from,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,to);
  const copy=openStudio(join(to,'studio.sqlite'));
  try{assert.deepEqual(copy.systemReels.open(p,saved.id,film.id),film);}finally{copy.close();}
});

test('a saved playthrough becomes a private 24 fps portrait movie and one editable clip per shot',
 {skip:!browser||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:85000},async t=>{
  const temp=await mkdtemp(join(tmpdir(),'gb-play-film-'));
  t.after(()=>rm(temp,{recursive:true,force:true,maxRetries:3}));
  const storageDirectory=join(temp,'library'),scratchRoot=join(temp,'work');
  const libraryFiles=createLibraryFiles({storageDirectory});
  const filmPrinter=createFilmPrinter({browser,scratchRoot,enabled:true});
  const {s,p,q,cookie,origin,path,send}=await host(t,{libraryFiles,filmPrinter});
  const source=s.systems.save(p,game());
  const settings={...direction(),last:2,hold:18,format:'portrait'};
  const saved=s.systemReels.save(p,source.id,{id:randomUUID(),settings});
  const url=path+'/'+source.id+'/film?film='+saved.id,post=action=>send(url,{action});
  assert.equal((await post('cut')).status,409);
  assert.equal((await send(url.replace(p,q),{action:'print'})).status,404);
  assert.equal((await send(url,{action:'print'},'https://example.org')).status,403);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,acceptDownloads:true});
  page.setDefaultTimeout(46000);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name,value}]);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+url);
  const at=k=>page.locator('[data-rl="'+k+'"]');
  await at('title').fill('New words');
  assert.equal(await at('print').isDisabled(),true);
  await at('title').fill('Go');
  await at('print').click({timeout:4000});
  try{await at('download').waitFor();}catch(err){t.diagnostic(await at('render-status').innerText());throw err;}
  const movie=s.systemMovies.find(p,source.id,saved.id);
  const file=join(storageDirectory,movie.id);
  await libraryFiles.verify(movie);
  assert.equal(movie.pinned,1);
  assert.equal(s.systemMovies.find(q,source.id,saved.id),null);
  const {streams:[video]}=await inspectMedia(file,{formatWhitelist:'mov'});
  assert.deepEqual([video.width,video.height,video.frameCount,video.frameRate],[720,1280,114,'24/1']);
  const {stdout}=await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',
    ['-nostdin','-v','error','-i',file,'-vf','scale=16:16','-f','rawvideo','-pix_fmt','gray','pipe:1'],
    {encoding:'buffer',timeout:14000,windowsHide:true});
  assert.equal(stdout.length,114*256);
  const frame=i=>stdout.subarray(i*256,(i+1)*256);
  assert.notDeepEqual(frame(2),frame(44));
  assert.notDeepEqual(frame(49),frame(70));
  assert.equal((await (await post('print')).json()).id,movie.id);
  await at('cut').click();
  await at('edit').waitFor({timeout:3500});
  const cut=s.systemMovies.find(p,source.id,saved.id).cut;
  assert.equal((await (await post('cut')).json()).cut,cut);
  const detail=s.content.details(p,cut);
  assert.deepEqual(detail.clips.map(x=>[x.start_ms,x.end_ms]),[[0,2000],[2000,2750],[2750,4750]]);
  assert.ok(detail.clips.every(x=>x.version_id===movie.id));
  assert.equal(detail.sourceFrameRate,24);
  const link=await at('edit').getAttribute('href');
  assert.equal(link,path.replace('/systems','/content/cuts/'+cut));
  assert.equal((await send(link)).status,200);
  s.library.unpin(p,movie.id);
  assert.equal((await post('cut')).status,409);
  assert.equal((await (await post('pin')).json()).pinned,1);
  const other=s.systemReels.save(p,source.id,{id:randomUUID(),settings:{...settings,title:'New'}});
  assert.equal(s.systemMovies.find(p,source.id,other.id),null);
  assert.deepEqual(await readdir(scratchRoot),[]);
  assert.deepEqual(errors,[]);
});

test('a phone creator can frame recorded choices, move by shot and keep a private film, frame and captions',
 {skip:!browser,timeout:22000},async t=>{
  const {s,p,q,origin,path,send,cookie}=await host(t);
  const empty=s.systems.save(p,{...game(),steps:[]});
  const saved=s.systems.save(p,game());
  assert.equal((await send(path+'/'+empty.id+'/film')).status,409);
  assert.equal((await send(path.replace(p,q)+'/'+saved.id+'/film')).status,404);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},acceptDownloads:true});
  page.setDefaultTimeout(4300);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name,value}]);
  await page.goto(origin+path+'/'+saved.id);
  await page.getByRole('button',{name:'Film this run'}).click();
  const url=await page.locator('[data-sy=film-open]').getAttribute('href');
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+url);
  const at=k=>page.locator('[data-rl="'+k+'"]');
  await at('shots').locator('button').first().waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await at('first').fill('2');
  await at('hold').selectOption('24');
  await at('format').selectOption('portrait');
  await at('mode').selectOption('paper');
  await at('ending').fill('Take it further');
  await at('shots').getByText('Build core').click();
  assert.equal(await at('time').inputValue(),'96');
  assert.equal(await at('stage').getAttribute('height'),'1280');
  const download=async key=>{
    const [item]=await Promise.all([page.waitForEvent('download'),at(key).click()]);
    return readFile(await item.path());
  };
  const png=await download('still');
  assert.equal(png.readUInt32BE(16),720);
  assert.equal(png.readUInt32BE(20),1280);
  const subtitle=(await download('captions')).toString();
  assert.match(subtitle,/Take it further/);assert.doesNotMatch(subtitle,/Closed playtest|Private/);
  await at('play').click();
  await page.waitForFunction(()=>document.querySelector('[data-rl=time]').valueAsNumber>100);
  await at('play').click();
  await at('save').click();
  await page.waitForURL('**/film?film=*');
  await at('shots').locator('button').first().waitFor();
  assert.equal(await at('save').isDisabled(),true);
  assert.equal(await at('ending').inputValue(),'Take it further');
  assert.equal(await at('mode').inputValue(),'paper');
  assert.deepEqual(errors,[]);
});
