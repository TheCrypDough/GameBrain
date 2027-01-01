import assert from 'node:assert/strict';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID as uuid} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {recipe,exposures,reveal,moves,durations} from '../src/titles/motion.mjs';
import {createWebBuilds} from '../src/web-build.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {studioLead} from '../src/lead-review.mjs';
import {studio} from './fixtures/scene-studio.mjs';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {png} from '../src/frames/pixels.mjs';
import {openingLead} from '../src/game-playtest.mjs';
import {levelKind} from '../src/levels/kinds.mjs';
import {initial} from '../src/levels/track.mjs';
import {first,readDesign,width,height} from '../src/titles/model.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const pixels=Buffer.alloc(width*height*4,255);
const privateTitle='Gale & Moon <script>throw 42</script>';
const card={...first,title:privateTitle};
const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
async function sandbox(t){
  const dir=await mkdtemp(join(tmpdir(),'gb-title-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:4}));
  return dir;
}
async function host(t,render=false,canvas=false){
  const dir=await sandbox(t);
  const filmPrinter=render?createFilmPrinter({enabled:true,scratchRoot:join(dir,'worker'),browser}):null;
  const runner={async listAgents(){return [specialistConsultant,studioLead];},validateTask(){}};
  const webBuilds=canvas?createWebBuilds({storageDirectory:join(dir,'web')}):undefined;
  const ctx=await studio(t,{filmPrinter,runner,webBuilds,missionDispatch:false,libraryFiles:createLibraryFiles({storageDirectory:dir})});
  if(canvas)ctx.p=ctx.store.createProject({title:'Private game',creator:'Author',media:'game',description:'Secret idea.'});
  const {store,p,origin,accessKey}=ctx;
  const root='/studio/projects/'+p,path=root+'/titles';
  const cookie=(await fetch(origin+'/studio/sign-in',{method:'POST',headers:{origin},redirect:'manual',
    body:new URLSearchParams({key:accessKey})})).headers.get('set-cookie').split(';')[0];
  function post(data,frame=pixels){
    const body=new FormData();
    body.set('data',JSON.stringify(data));
    body.set('frame',new Blob([frame],{type:'application/octet-stream'}),'private-original.txt');
    return fetch(origin+path,{method:'POST',body,headers:{origin,cookie,accept:'application/json'},redirect:'manual'});
  }
  const level=store.levels.save(p,{id:uuid(),previous:null,copied:null,workflow:null,data:initial,sources:[]});
  return {...ctx,dir,root,path,post,level};
}

test('the design carries only title settings and rejects malformed input',()=>{
  assert.deepEqual(readDesign({...card,title:'  '+privateTitle,notes:'secret',help:'test'}),card);
  for(const changes of [{kind:'clip'},{kind:'game'},{image:'bad'},{image:{}},{kind:'film',target:[]},
    {target:uuid()},{title:'  '},{title:'a\nb'},{title:'too'.repeat(25)},{theme:{toString:null}},
    {align:'constructor'},{strength:0},{zoom:220.1},{y:-1},{credit:'\u202e'},{line:'\ud800'}]){
    assert.equal(readDesign({...card,...changes}),null);
  }
});

test('a private title versions exact pixels and saved play, retries safely and links back to missing pins',async t=>{
  const {store,dir,path,send,p,other,level,post}=await host(t);
  assert.ok([302,303,401].includes((await send(path,null,false)).status));
  assert.equal((await send(path+'?level='+level.id+'&level='+level.id)).status,400);
  assert.equal((await send(path+'?level='+level.id+'&movie='+uuid())).status,400);
  const home='/studio/projects/'+p;
  assert.ok((await (await send(home)).text()).includes(path+'?level='+level.id));
  const data={id:uuid(),parent:null,design:card};
  assert.equal((await post(data,Buffer.alloc(31))).status,400);
  assert.equal((await post({...data,design:{...card,image:uuid()}})).ok,false);
  assert.equal((await post(data)).status,201);
  const a=store.titles.open(p,data.id);
  assert.equal((await post(data)).status,201);
  assert.equal((await post(data,Buffer.alloc(pixels.length))).status,409);
  assert.equal((await post({...data,design:{...card,title:'changed'}})).status,409);
  assert.deepEqual(await readdir(dir),[a.picture.id]);
  assert.deepEqual(await readFile(join(dir,a.picture.id)),png({width,height},pixels));
  assert.equal((await send(path+'/'+a.id+'/start.html')).status,400);
  assert.equal((await send(path.replace(p,other)+'/'+a.id)).status,404);
  const next={id:uuid(),parent:a.id,design:{...card,image:a.picture.id,kind:'game',target:level.id,
    title:'Night',help:'Jump',credit:'Stars & <script>throw 1</script>'}};
  assert.equal((await post(next)).status,201);
  const b=store.titles.open(p,next.id);
  const activity=store.projectActivity(p);
  assert.equal(activity.recent[0].path,'/titles/'+b.id);
  assert.equal(activity.coach,'game_opening');
  assert.equal(store.projectActivity(other).recent.length,0);
  assert.equal(JSON.stringify(store.floor()).includes(privateTitle),false);
  const resume=await (await send(home)).text();
  assert.ok(resume.includes(path+'/'+b.id+'#motion=fade-4'));
  assert.match(resume,/@menu-and-hud-specialist/);
  assert.equal(b.number,2);
  assert.equal(b.parent,a.id);
  assert.equal(store.titles.open(p,a.id).design.title,privateTitle);
  const saved=path+'/'+b.id,exported=saved+'/start.html';
  const file=await send(exported);
  assert.equal(file.status,200);
  const html=await file.text();
  assert.match(html,/Stars &amp; &lt;script&gt;/u);
  for(const secret of [p,a.id,a.picture.id,b.id,b.picture.id,level.id,'Private book','private-original','<script>throw'])
    assert.equal(html.includes(secret),false,secret);
  store.library.unpin(p,a.picture.id);
  assert.equal((await send(exported)).status,409);
  assert.ok((await (await send(saved)).text()).includes('#version-'+a.picture.id));
  store.library.pin(p,a.picture.asset,a.picture.id);
  assert.equal(await (await send(exported)).text(),html);
  store.library.unpin(p,b.picture.id);
  assert.equal((await send(exported)).status,409);
  store.library.pin(p,b.picture.asset,b.picture.id);
  await writeFile(join(dir,b.picture.id),'wrong');
  assert.equal((await send(exported)).ok,false);
});

test('an offline schema 262 upgrade and relocated restore reopen the same title and picture',async t=>{
  const dir=await sandbox(t);
  const source=join(dir,'source'),db=join(source,'studio.sqlite'),archive=join(dir,'archive'),copy=join(dir,'copy');
  await mkdir(join(source,'library'),{recursive:true});
  const s=openStudio(db),p=s.createProject({media:'film',title:'Private project',creator:'Author',description:'Private'});
  s.close();
  const old=new DatabaseSync(db);
  old.exec('DROP TABLE title_movie; DROP TABLE opening_title; PRAGMA user_version=262');old.close();
  const fresh=openStudio(db),data={id:uuid(),parent:null,design:card};
  const bytes=png({width,height},pixels);
  const file={id:uuid(),filename:'title-card.png',kind:'image',preview:'image/png',size:bytes.length,sha256:sha(bytes)};
  try{
    fresh.titles.keep(p,data,file,fresh.titles.validate(p,data).source);
    await writeFile(join(source,'library',file.id),bytes);
  }finally{fresh.close();}
  assert.equal((await backupStudio(source,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,copy);
  const restored=openStudio(join(copy,'studio.sqlite'));
  try{
    const row=restored.titles.open(p,data.id);
    assert.equal(row.design.title,privateTitle);
    assert.deepEqual(await createLibraryFiles({storageDirectory:join(copy,'library')}).readImage(row.picture),bytes);
  }finally{restored.close();}
});

async function device(t,ctx){
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(()=>app.close());
  const ui=await app.newPage({viewport:{width:320,height:812},hasTouch:true});
  ui.setDefaultTimeout(12500);
  const errors=[];
  ui.on('pageerror',e=>errors.push(e.message));
  ui.on('request',r=>{
    if(!/^(?:blob:|file:|data:)/u.test(r.url())&&(!r.url().startsWith(ctx.origin)||ui.url().startsWith('file:')))
      errors.push(r.url());
  });
  await ui.request.post(ctx.origin+'/studio/sign-in',{form:{key:ctx.accessKey},headers:{origin:ctx.origin}});
  const ot=k=>ui.locator('[data-ot-'+k+']');
  async function save(){
    const before=ui.url();
    await ot('save').tap();
    await ui.waitForURL(url=>url.href!==before);
    await ui.locator('[data-ot-form]:not([inert])').waitFor();
    await ot('export').waitFor();
    assert.equal(await ui.evaluate(()=>document.body.scrollWidth),320);
    return ctx.store.titles.open(ctx.p,new URL(ui.url()).pathname.split('/').at(-1));
  }
  async function play(){
    const [dl]=await Promise.all([ui.waitForEvent('download'),ot('export').locator('a[download]').first().click()]);
    const file=join(ctx.dir,'start.html');
    await dl.saveAs(file);
    await ui.goto(pathToFileURL(file).href);
    await ui.locator('#op-start').waitFor();
  }
  return {ui,ot,save,play,errors};
}
test('walk through a game on a phone and take the exact saved level into its opening',
  {skip:!browser,timeout:45000},async t=>{
    const ctx=await host(t,false,true);
    const {store,p,origin,root,level}=ctx;
    const {ui,errors,save,ot}=await device(t,ctx);
    const writes=[];
    ui.on('request',req=>{if(req.method()==='POST')writes.push(req.url());});
    await ui.goto(origin+root);
    await ui.locator('.gb-walk-start').tap();
    const guide=ui.locator('.gb-tutor'),walk=guide.locator('.gb-walk'),ask=guide.locator('.gb-specialist');
    const open=async()=>{await ui.locator('.gb-coach').tap();await walk.locator('summary').waitFor();};
    const close=()=>guide.locator('[data-close]').tap();
    const next=()=>walk.locator('.gb-walk-nav button').last().tap();
    assert.equal(await walk.locator('[data-walk]').count(),7);
    await walk.locator('[data-walk=game]').tap();
    assert.equal(await walk.locator('a').getAttribute('href'),root+'/levels');
    await walk.locator('a').tap();
    await ui.waitForURL(origin+root+'/levels');
    await open();
    assert.match(await walk.innerText(),/Make a game · 1 of 4/u);
    assert.equal(await guide.locator('.gb-part').isVisible(),false);
    await walk.getByText('Point it out').tap();
    assert.equal(await ui.locator('[data-lv-start].gb-point').count(),1);
    await open();
    await walk.getByText('Ask the Gameplay Designer').tap();
    assert.equal(await ask.locator('select').inputValue(),'@gameplay-designer');
    assert.match(await ask.locator('textarea').inputValue(),/teach one move/);
    await ask.locator('textarea').fill(privateTitle);
    await walk.locator('summary').tap();
    await walk.getByText('Ask the Gameplay Designer').tap();
    assert.ok((await ask.locator('textarea').inputValue()).startsWith(privateTitle));
    await walk.locator('summary').tap();
    await next();
    await close();
    await ui.goto(origin+root+'/levels/'+level.id);
    await open();
    assert.match(await walk.innerText(),/Make a game · 2 of 4/u);
    await next();
    assert.equal(await walk.locator('a').evaluate(a=>a.href),origin+root+'/titles?level='+level.id);
    await walk.locator('a').tap();
    await ui.waitForURL(origin+root+'/titles?level='+level.id);
    await open();
    assert.match(await walk.innerText(),/Make a game · 3 of 4/u);
    assert.equal(await guide.evaluate(d=>d.scrollWidth>d.clientWidth),false);
    await walk.getByText('Lessons for this tool').tap();
    assert.equal(await guide.locator('.gb-part').isVisible(),true);
    assert.deepEqual(writes,[]);
    await close();
    await ui.fill('[name=title]','Through the tunnel');
    assert.equal((await save()).design.target,level.id);
    await ot('build').tap();
    await ui.waitForURL('**/canvas?revision=*');
    await open();
    assert.match(await walk.innerText(),/Make a game · 3 of 4/u);
    await next();
    assert.match(await walk.innerText(),/Watch a fresh start/u);
    const memory=()=>ui.evaluate(()=>Object.entries(sessionStorage).filter(([k])=>k.startsWith('gamebrain.walk.')));
    assert.deepEqual(await memory(),[['gamebrain.walk.v1'+root,'game:3']]);
    await ui.goto(origin+'/studio/projects/'+ctx.other);
    assert.equal(await ui.locator('.gb-walk-start').textContent(),'Walk me through a project');
    await ui.goto(origin+root);
    await ui.locator('.gb-walk-start').tap();
    await next();
    assert.match(await walk.innerText(),/Walkthrough finished/);
    assert.deepEqual(await memory(),[]);
    assert.deepEqual(store.missions.list(p),[]);
    assert.deepEqual(errors,[]);
  });

test('phone edit, saved pixels, changed credits and offline level launch with a touch return',
  {skip:!browser,timeout:60000},async t=>{
    const ctx=await host(t);
    const {ui,ot,save,play,errors}=await device(t,ctx);
    await ui.goto(ctx.origin+ctx.path+'?level='+ctx.level.id);
    await ui.fill('[name=title]','After the Tide');
    await ui.locator('#ot-t1').tap();
    await ui.locator('[value=tide]').tap();
    await ui.selectOption('[name=align]','left');
    await ot('play').tap();
    assert.equal(await ui.evaluate(()=>document.activeElement.name),'target');
    await ui.fill('[name=help]','Use the arrows.');
    const a=await save();
    await ui.locator('#ot-t2').tap();
    await ui.fill('[name=credit]',privateTitle);
    assert.equal(await ot('export').isVisible(),false);
    const b=await save();
    assert.equal(b.parent,a.id);
    assert.equal(b.picture.sha256,a.picture.sha256);
    assert.equal(a.design.credit,'');
    await play();
    assert.equal(await ui.locator('#op-level').isVisible(),false);
    await ui.getByText('Credits',{exact:true}).tap();
    await ui.getByText(privateTitle,{exact:true}).waitFor();
    await ui.locator('#op-start').tap();
    await ui.locator('#op-level').waitFor();
    await ui.locator('.op-return summary').tap();
    await ui.locator('#op-again').tap();
    await ui.locator('#op-start').waitFor();
    assert.deepEqual(errors,[]);
  });

test('play the titled build on Canvas, draft a first-decision review and download exactly what the player saw',
  {skip:!browser,timeout:50000},async t=>{
    const ctx=await host(t,false,true);
    const {ui,ot,save,errors}=await device(t,ctx);
    const {store,p,other,dir,send,level,path,root,origin}=ctx;
    store.missions.saveScope(p,{workspace:dir,agentIds:[specialistConsultant.id,studioLead.id],actions:['plan'],mode:'mission'});
    await ui.goto(origin+path+'?level='+level.id);
    await ui.fill('[name=title]','Keep the high ground');
    await ui.locator('#ot-t2').tap();
    await ui.fill('[name=help]','Arrows walk and space jumps.');
    await ui.fill('[name=credit]','A completely separate credit');
    const saved=await save();
    const url=path+'/'+saved.id;
    const raw=await (await send(url+'/start.html')).text();
    const label='Private title release';
    assert.equal((await send(url+'/canvas')).status,405);
    assert.equal((await send(url.replace(p,other)+'/canvas',{label})).status,404);
    assert.equal((await send(url+'/canvas',{label:'   '})).status,400);
    await ot('label').fill(label);
    await ot('build').tap();
    await ui.waitForURL('**/canvas?revision=*');
    const id=new URL(ui.url()).searchParams.get('revision');
    const player=ui.frameLocator('iframe.web-player');
    await player.locator('#op-start').tap();
    await player.locator('#op-level').waitFor();
    await player.locator('.op-return summary').tap();
    await player.locator('#op-again').tap();
    await player.locator('#op-start').waitFor();
    assert.equal(store.titles.games(p,saved.id)[0].id,id);
    assert.equal(store.levels.built(p,level.id),null);
    assert.equal((await (await send(url+'/canvas',{label})).json()).id,id);
    assert.equal(store.titles.games(p,saved.id).length,1);
    assert.throws(()=>store.publish(p,id),/acceptance/);
    const review=ui.locator('[data-crew-review]');
    await review.locator(':scope > summary').tap();
    assert.match(await review.innerText(),/Press Jump and watch for takeoff.*Read Controls before trying again/);
    await review.getByLabel(/What did you try first/).fill('I was unsure what the first move should be.');
    await review.getByRole('button',{name:'Draft team review'}).tap();
    await review.getByText(/Approve the draft to start/).waitFor();
    const team=store.missions.revisionCrew.resolve(p,id,'web');
    assert.deepEqual(team.roles,['menu-and-hud-specialist','onboarding-designer','playability-specialist']);
    const [draft]=store.missions.list(p),task=store.missions.details(p,draft.id);
    assert.equal(task.state,'draft');
    assert.equal(task.canvasReference.revisionId,id);
    assert.equal(task.tasks.length,5);
    assert.doesNotMatch(JSON.stringify(task.tasks),/Keep the high ground|Arrows walk|A completely separate credit/u);
    const html=await (await send(root+'/revisions/'+id+'/play/export?format=html')).text();
    assert.ok(raw===html);
    for(const str of [label,id,p,level.id,saved.id,saved.proof,saved.picture.id])assert.equal(html.includes(str),false);
    await ui.goto(origin+root);
    await ui.getByRole('link',{name:'Open the source title'}).tap();
    await ui.waitForURL(origin+url);
    await ui.getByRole('link',{name:'Play '+label}).waitFor();
    assert.deepEqual(errors,[]);
    store.library.unpin(p,saved.picture.id);
    assert.equal((await send(url+'/canvas',{label:'New'})).status,409);
    assert.ok(await (await send(root+'/revisions/'+id+'/play/export?format=html')).text()===html);
  });

test('the crew gets an actual first control from each of six exported game types', {skip:!browser,timeout:75000},async t=>{
  const ctx=await host(t,false,true);
  const {ui,errors}=await device(t,ctx);
  for(const [genre,button,term] of [
    ['scroll','[data-lv-pad=jump]','Jump'],['stealth','[data-lv-pad=decoy]','Decoy'],
    ['shooter','[data-rg-pulse]','Pulse'],['life','[data-life-step]','Next hour'],
    ['voxel','[data-vx-right]','Rotate view right'],['quest','[data-q-view]','Explore in 3D']
  ]){
    const data=levelKind(genre).initial;
    const level=ctx.store.levels.save(ctx.p,{id:uuid(),previous:null,copied:null,workflow:null,data,sources:[]});
    const id=uuid(),design={...card,kind:'game',target:level.id};
    assert.equal((await ctx.post({id,parent:null,design})).status,201,genre);
    const reply=await ctx.send(ctx.path+'/'+id+'/canvas',{label:genre});
    assert.equal(reply.status,201,genre);
    const revision=(await reply.json()).id;
    const crew=ctx.store.missions.revisionCrew.resolve(ctx.p,revision,'web');
    assert.ok(crew.goal.includes(term),crew.goal);
    const reviewer=openingLead({crew:crew.roles,canvasSource:{revisionReview:{
      playtest:crew.playtest,openingGenre:crew.openingGenre}}});
    const assignments=crew.roles.map(id=>({id,assignment:reviewer.directions[id][0]}));
    assert.ok(assignments[1].assignment.includes(term));
    reviewer.validate(assignments);
    assignments[2].assignment='Count remaining resources.';
    assert.throws(()=>reviewer.validate(assignments),/first-move/);
    assert.match(crew.goal,/Try again without help/);
    await ui.goto(ctx.origin+ctx.root+'/canvas?revision='+revision);
    const player=ui.frameLocator('iframe.web-player');
    await player.locator('#op-start').tap();
    await player.locator(button).tap();
    await player.locator('.op-return summary').tap();
    await player.locator('#op-again').tap();
    await player.locator('#op-start').waitFor();
  }
  assert.deepEqual(errors,[]);
});

async function fixtureMovie({dir,store,p}){
  const id=uuid(),file=join(dir,id);
  await promisify(execFile)('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=24:duration=3',
    '-an','-c:v','libx264','-f','mp4',file]);
  const bytes=await readFile(file);
  const {assetId}=store.library.save(null,{title:'Unreleased reel',label:'Latest',credit:'Author',rights:'Private'},
    {id,filename:'private.mp4',kind:'video',preview:'video/mp4',size:bytes.length,sha256:sha(bytes)});
  store.library.pin(p,assetId,id);
  return {id,file,assetId,bytes};
}

test('each title reveal holds the exact picture, with exposures covering every frame exactly once',()=>{
  for(const move of Object.keys(moves))for(const seconds of durations){
    const plan=recipe(move,seconds);
    let n=0;
    for(const pose of exposures(plan)){
      assert.equal(pose.start,n);
      assert.ok(pose.end>n);
      for(;n<pose.end;n++)assert.equal(reveal(plan,n),reveal(plan,pose.index));
    }
    assert.equal(n,24*seconds);
    assert.equal(reveal(plan,n/2),1);
    assert.equal(reveal(plan,0),move==='hold'?1:0);
    assert.equal(reveal(plan,n-1),reveal(plan,0));
  }
  assert.equal(recipe('constructor',2),null);
  assert.equal(recipe('fade',12),null);
});

test('scrubbing the reveal never changes the saved PNG. Render an MP4, edit it alone or before the pinned film, return to its settings',
  {skip:!(browser&&process.env.GAMEBRAIN_TEST_FFMPEG),timeout:90000},async t=>{
    const ctx=await host(t,true),{store,p,dir}=ctx;
    const {ui,ot,save,errors}=await device(t,ctx);
    await fixtureMovie(ctx);
    const movie=store.titles.choices(p).movies[0];
    await ui.goto(ctx.origin+ctx.path+'?movie='+movie.id);
    await ui.fill('[name=title]','Painted Lake');
    const read=()=>ot('view').evaluate(c=>Array.from(c.getContext('2d').getImageData(0,0,1280,1).data));
    const top=await read();
    const tm=k=>ui.locator('[data-tm-'+k+']');
    await ui.locator('#ot-t3').tap();
    await tm('time').selectOption('2');
    await tm('move').selectOption('iris');
    await tm('scrub').evaluate(x=>{x.value=0;x.dispatchEvent(new Event('input',{bubbles:true}));});
    assert.notDeepEqual(await read(),top);
    const saved=await save();
    assert.deepEqual(await read(),top);
    assert.equal(await tm('time').inputValue(),'2');
    await tm('print').tap();
    await tm('download').waitFor({timeout:45000});
    const find=()=>store.titleMovies.find(p,saved.id,'iris',2);
    const clip=find();
    const resume=store.projectActivity(p).recent[0];
    assert.equal(resume.path,'/titles/'+saved.id+'#motion=iris-2');
    assert.equal((await ctx.send(ctx.root)).status,200);
    const probe=await promisify(execFile)('ffprobe',['-v','error','-select_streams','v:0','-show_entries',
      'stream=width,height,nb_frames,r_frame_rate','-of','json',join(dir,clip.id)]);
    assert.deepEqual(JSON.parse(probe.stdout).streams[0],{width:1280,height:720,nb_frames:'48',r_frame_rate:'24/1'});
    const url=ctx.path+'/'+saved.id+'/motion/iris/2';
    assert.equal((await ctx.send(url.replace(p,ctx.other),{action:'print'})).status,404);
    assert.equal((await ctx.send(url.replace('/iris/2','/iris/9'),{action:'print'})).status,400);
    assert.equal((await (await ctx.send(url,{action:'print'})).json()).id,clip.id);
    assert.equal(store.titleMovies.all(p,saved.id).length,1);
    store.library.unpin(p,clip.id);
    assert.equal((await ctx.send(url,{action:'cut'})).status,409);
    await ui.reload();
    await tm('pin').tap();
    await tm('cut').tap();
    await tm('edit').waitFor();
    const firstCut=find().cut;
    const one=store.content.details(p,firstCut);
    assert.equal(one.sourceFrameRate,24);
    assert.deepEqual(one.clips.map(c=>[c.version_id,c.start_ms,c.end_ms]),[[clip.id,0,2000]]);
    await tm('join').tap();
    await tm('full').waitFor();
    const lead=find().lead;
    assert.notEqual(lead,firstCut);
    assert.equal((await (await ctx.send(url,{action:'join'})).json()).lead,lead);
    assert.deepEqual(store.content.details(p,lead).clips.map(c=>[c.version_id,c.start_ms,c.end_ms]),
      [[clip.id,0,2000],[movie.id,0,3000]]);
    await tm('full').tap();
    await ui.getByRole('link',{name:/Source title/u}).tap();
    await ui.locator('[data-ot-form]:not([inert])').waitFor();
    await tm('move').waitFor();
    assert.ok(ui.url().endsWith('#motion=iris-2'));
    assert.equal(await tm('move').inputValue(),'iris');
    assert.equal(await tm('time').inputValue(),'2');
    assert.equal(await ui.evaluate(()=>document.body.scrollWidth),320);
    assert.deepEqual(errors,[]);
    await writeFile(join(dir,clip.id),Buffer.alloc(clip.size));
    assert.equal((await ctx.send(url,{action:'cut'})).ok,false);
  });

test('a film opening starts and returns offline and rejects an unpinned or modified movie',
  {skip:!(browser&&process.env.GAMEBRAIN_TEST_FFMPEG),timeout:60000},async t=>{
    const ctx=await host(t),{store,p,dir}=ctx;
    const {ui,save,play,errors}=await device(t,ctx);
    const {id,file,assetId,bytes}=await fixtureMovie(ctx);
    await ui.goto(ctx.origin+ctx.path+'?movie='+id);
    await ui.fill('[name=title]','Dawn');
    const saved=await save();
    await play();
    await ui.locator('#op-start').tap();
    await ui.waitForFunction(()=>document.querySelector('video').currentTime>.15);
    await ui.locator('.op-film button').tap();
    await ui.locator('#op-start').waitFor();
    assert.deepEqual(errors,[]);
    const path=ctx.path+'/'+saved.id+'/start.html';
    store.library.unpin(p,id);
    assert.equal((await ctx.send(path)).status,409);
    store.library.pin(p,assetId,id);
    await writeFile(file,Buffer.alloc(bytes.length));
    assert.equal((await ctx.send(path)).ok,false);
  });
