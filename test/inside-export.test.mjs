import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {createWebBuilds} from '../src/web-build.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {renderGlb} from '../src/cast/glb-worker.mjs';
import {encodePng} from '../src/png.mjs';
import {connectScenes,alternatives,sceneMemory,recall} from '../src/figure/branch-rules.mjs';
import {waveBlob} from '../src/voice-wave.js';
import {cueKeys,linePin,readLines,spokenPart} from '../src/figure/inside-voice.mjs';
import {audibleFrames} from '../src/figure/inside-save.mjs';
import {firstPlay} from '../src/figure/inside-rules.mjs';
import {defaultFigure} from '../src/figure/recipe.mjs';
import {coverage,shot,stageTime,avatarFor,plateFor} from '../src/figure/stage.mjs';
import {siteFor,publicSite} from '../src/figure/stage-site.mjs';
import {locationGround,openBearing} from '../src/figure/stage-ground.mjs';
import {landKind,originalLand} from '../src/landscape/plan.mjs';
import {readStage,shotList} from '../src/figure/stage.mjs';
import {stageProfile} from '../src/figure/stage-style.mjs';

test('dialogue outside the playable frame ranges is omitted',()=>{
  const plan={...coverage(),shots:[shot('a',5),shot('a',4),shot('a',3)]};
  const play=firstPlay(plan);
  play.at=2;
  play.left.first=play.left.last=-1;
  assert.deepEqual([...audibleFrames(stageTime(plan),play)],[1,1,1,0,0,0,0,0,0,1,1,1]);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
async function stageHost(t){
  const s=openStudio(':memory:'),key=randomUUID();
  const tmp=await mkdtemp(join(tmpdir(),'gb-inside-'));
  const builds=join(tmp,'builds'),webBuilds=createWebBuilds({storageDirectory:builds});
  const libraryFiles=createLibraryFiles({storageDirectory:join(tmp,'library')});
  const server=createStudioServer({store:s,accessKey:key,webBuilds,libraryFiles,missionDispatch:false}).listen(0,'127.0.0.1');
  let app;
  t.after(async()=>{
    try{await app?.close();}finally{
      server.closeAllConnections();server.close();s.close();
      await rm(tmp,{recursive:true,force:true,maxRetries:4});
    }
  });
  await once(server,'listening');
  const create=()=>s.createProject({title:'Private scene',creator:'Creator',description:'Private notes',media:'film'});
  const p=create(),other=create();
  const origin='http://127.0.0.1:'+server.address().port;
  const login=await fetch(origin+'/studio/sign-in',{method:'POST',redirect:'manual',headers:{origin},body:new URLSearchParams({key})});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const base=origin+'/studio/projects/'+p;
  const send=(target,body)=>fetch(target,{method:body?'POST':'GET',redirect:'manual',headers:{origin,cookie,accept:'application/json'},
    ...(body&&{body:new URLSearchParams({data:JSON.stringify(body)})})});
  const launch=async()=>{
    const {chromium}=await import('playwright-core');
    app=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
    return app;
  };
  return {s,p,other,tmp,libraryFiles,builds,base,send,launch,cookie};
}

test('a saved rehearsal keeps an unfinished line and private note without approving or publishing them',
  {skip:!chrome,timeout:43000},async t=>{
  const {s,p,other,base,send,launch,cookie}=await stageHost(t);
  const make=()=>s.filmStage.firstScene(p,null,{id:randomUUID(),partner:'stand-in',plan:coverage(true)});
  const a=make(),b=make(),entry=v=>base+'/actors/'+v.take+'/stage/'+v.id+'/inside';
  const app=await launch(),page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(9500);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:new URL(base).origin}]);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const at=k=>page.locator('[data-ip-'+k+']');
  const note=at('invite').locator('textarea'),line=page.locator('[data-dialogue=return]');
  const brief='Keep this note private <b>here</b>.\nWhat changes on return?';
  const title='Ferry <script>one</script>';
  await page.goto(entry(a));
  await at('mode=ready').waitFor();
  await page.locator('[data-edit=name]').fill(title);
  await at('visits').locator(':scope > summary').tap();
  await page.locator('[data-edit=speak]').check();
  await at('example').tap();
  await at('crew').tap();
  await at('department').selectOption('meeting');
  await note.fill(brief);
  await Promise.all([page.waitForEvent('download'),at('save').tap()]);
  assert.ok(await page.evaluate(()=>!dispatchEvent(new Event('beforeunload',{cancelable:true}))));
  await page.locator('[data-ip-hold=greeting]').check();
  await line.fill('');
  const write=async n=>{
    await at('save-draft').tap();
    await page.waitForFunction(n=>document.querySelector('[data-ip-kept]').textContent.startsWith('Saved v'+n),n);
    return page.url();
  };
  const first=await write(1);
  const id=new URL(first).searchParams.get('rehearsal');
  const drafts=s.filmStage.rehearsals;
  assert.equal(drafts.open(p,a.id,id).note,brief);
  assert.equal(drafts.list(p,a.id)[0].incomplete,1);
  assert.equal(s.filmStage.interactive(p,a.take,a.id).length,0);
  assert.equal((await send(first.replace(p,other))).status,404);
  assert.equal((await send(entry(b)+'?rehearsal='+id)).status,404);
  const payload={id,parent:null,note:brief,settings:drafts.open(p,a.id,id).settings,department:'meeting'};
  const path=entry(a)+'?rehearsal=save';
  assert.equal((await send(path,payload)).status,201);
  assert.equal((await send(path,{...payload,note:'Altered'})).status,409);
  assert.equal((await send(path,{...payload,id:randomUUID(),parent:randomUUID()})).status,404);
  assert.equal((await send(path,{...payload,id:randomUUID(),settings:{...payload.settings,at:987654}})).status,400);
  assert.equal((await send(entry(a),{settings:payload.settings,label:'Too soon',request:randomUUID()})).status,400);
  await page.reload();
  await at('mode=ready').waitFor();
  assert.equal(await line.inputValue(),'');
  assert.equal(await note.inputValue(),brief);
  assert.equal(await at('department').inputValue(),'meeting');
  assert.equal(await page.locator('[data-ip-hold]:checked').count(),0);
  assert.ok(await at('play').isDisabled());
  assert.equal(await page.locator('[data-edit=name]').inputValue(),title);
  await line.fill('A boat answered your signal.');
  assert.ok(await at('play').isEnabled());
  const second=await write(2);
  const next=new URL(second).searchParams.get('rehearsal');
  assert.equal(drafts.open(p,a.id,next).parent,id);
  await page.reload();
  await at('mode=ready').waitFor();
  assert.equal(await line.inputValue(),'A boat answered your signal.');
  assert.equal(await at('versions').locator('a').count(),2);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const home=await (await send(base+'/film-stage')).text();
  assert.ok(home.includes('?rehearsal='+next)&&!home.includes(brief.split('\n')[0]));
  await page.goto(first);
  await at('mode=ready').waitFor();
  await page.locator('[data-edit=speak]').uncheck();
  await write(3);
  await page.reload();
  await at('mode=ready').waitFor();
  assert.equal(await page.locator('[data-edit=speak]').isChecked(),false);
  assert.ok((await page.locator('[data-dialogue=greeting]').inputValue()).includes('brother'));
  assert.equal(drafts.list(p,a.id)[0].parent,id);
  assert.equal(drafts.open(p,a.id,next).settings.talk.return,'A boat answered your signal.');
  assert.deepEqual(errors,[]);
});

test('a Film stage revision keeps its choices and plays offline with a background and shared GLB',
  {skip:!chrome||!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:96000},async t=>{
  const {s,p,other,tmp,libraryFiles,builds,base,send,launch}=await stageHost(t);
  async function pin(filename,bytes){
    const [pin]=await libraryFiles.retainGeneratedSet([{filename,bytes}],([file])=>[
      s.library.save(null,{title:'Private library',label:'Raw take'},file)]);
    s.library.pin(p,pin.assetId,pin.versionId);
    return pin.versionId;
  }
  const photo=await pin('hidden.png',Buffer.concat([encodePng(16,8,Buffer.alloc((16*3+1)*8)),Buffer.from('PRIVATE_PIXELS_SUFFIX')]));
  const actor=await pin('hidden.glb',await renderGlb({figure:{...defaultFigure,motion:'run'},game:true}));
  const cast=k=>s.actors.save(p,{id:randomUUID(),data:{...s.filmStage.standIn(k).data,name:'Private name '+k},workflow:null,design:null,previous:null}).id;
  const a=cast('a'),b=cast('b'),plan=coverage(true);
  plan.shots=[shot('a',9),shot('stage',8),shot('b',10)];
  plan.title='Private film title';plan.set='photo';plan.plate=plateFor(photo);
  plan.a.avatar={...avatarFor(actor),motion:1};
  plan.b.avatar={...avatarFor(actor),motion:2};
  plan.style=stageProfile('anime');
  const scene=s.filmStage.save(p,a,{id:randomUUID(),plan,partner:b});
  const entry=base+'/actors/'+a+'/stage/'+scene+'/inside';
  const settings=firstPlay(plan);
  settings.name='A </script> & <b>different</b> ending';
  const body={request:randomUUID(),settings,label:'Private label',include:true};
  assert.equal((await send(entry.replace(p,other),body)).status,404);
  assert.equal((await send(entry,{...body,include:false})).status,400);
  assert.equal((await send(entry,{...body,settings:{...settings,at:28}})).status,400);
  const result=await send(entry,body);
  const message=await result.text();
  assert.equal(result.status,201,message.slice(-250));
  const {id}=JSON.parse(message);
  assert.equal((await (await send(entry,body)).json()).id,id);
  assert.equal((await send(entry,{...body,label:'Different'})).status,409);
  assert.equal(s.filmStage.interactive(p,a,scene).length,1);
  const second=s.filmStage.save(p,a,{id:randomUUID(),plan,partner:b});
  assert.equal((await send(entry.replace(scene,second)+'?revision='+id)).status,404);
  const saved=s.revisionWebBuild(p,id);
  assert.deepEqual(saved.build.inside.settings,settings);
  assert.equal(saved.build.provenance.offlineHtml,true);
  const file=join(tmp,'interactive.html');
  const asset=await send(base+'/revisions/'+id+'/play/export?format=html');
  assert.equal(asset.status,200);
  const bytes=Buffer.from(await asset.arrayBuffer());
  assert.ok(bytes.equals(await readFile(join(builds,saved.build.id,'index.html'))));
  await writeFile(file,bytes);
  const html=bytes.toString();
  assert.equal(html.match(/data-slot="a b"/gu)?.length,1);
  const image=html.match(/data-slot="plate" data-type="image\/png">([^<]+)</u);
  assert.ok(image&&!Buffer.from(image[1],'base64').includes('PRIVATE_PIXELS_SUFFIX'));
  for(const value of [p,scene,a,b,photo,actor,id,body.request,body.label,plan.title,'Private name','Private library',
    'hidden.png','hidden.glb','A </script>','unsafe-inline'])assert.ok(!html.includes(value),value);
  await playOffline(launch,file,settings);
});

function location(s,p,weather='fair'){
  const {id}=s.landscapes.save(p,{id:randomUUID(),previous:null,copied:null,workflow:null,title:'Private site',
    sources:[],data:{kind:landKind,land:{...originalLand,weather},surface:'autumn',
      frame:{clock:13,tilt:14,turn:-18,distance:225}}});
  return {...siteFor(s.landscapes.open(p,id)),point:'shore',bearing:150};
}

test('outdoor staging uses one real stop and pins the source landscape without editing it',async t=>{
  const {s,p,other}=await stageHost(t);
  const site=location(s,p),plan={...coverage(true),set:'location',site};
  const source=s.landscapes.open(p,site.id).data;
  const save=patch=>s.filmStage.firstScene(p,null,{id:randomUUID(),partner:'stand-in',plan:{...plan,site:{...site,...patch}}});
  assert.deepEqual(readStage(plan,true),plan);
  assert.deepEqual(shotList(plan,true).site,publicSite(site));
  assert.throws(()=>readStage({...plan,set:'studio'},true));
  for(const patch of [{bearing:360},{bearing:1.5},{clock:17},{id:'url'},{point:'constructor'},{title:'Private site'}])
    assert.throws(()=>readStage({...plan,site:{...site,...patch}},true));
  assert.throws(()=>save({id:location(s,other).id}),/from this project/);
  assert.throws(()=>save({land:{...site.land,seed:11}}),/differs/);
  assert.throws(()=>save({clock:12}),/differs/);
  assert.throws(()=>save({surface:'classic'}),/differs/);
  const stops=new Set();
  for(const point of ['start','shore','high','far']){
    const ground=locationGround({...site,point});
    const {east,north,pier,roots}=ground;
    assert.ok(roots.every(([,x,y])=>Math.hypot(x-east,y-north)>14));
    const heading=openBearing(ground);
    assert.ok(heading>=0&&heading<360&&heading%15===0);
    if(point==='shore')assert.ok(pier);
    if(point==='high')assert.ok(!pier);
    stops.add(east+','+north);
  }
  assert.equal(stops.size,4);
  const film=save({});
  location(s,p,'storm');
  assert.deepEqual(s.filmStage.open(p,film.take,film.id).plan,plan);
  assert.deepEqual(s.landscapes.open(p,site.id).data,source);
});

test('a portable playable scene keeps a three-dimensional location with no private source identifiers',
  {skip:!chrome,timeout:90000},async t=>{
  const {s,p,tmp,base,send,launch}=await stageHost(t);
  const site=location(s,p),plan={...coverage(true),set:'location',site,shots:[shot('a',9),shot('stage',8),shot('b',10)]};
  const film=s.filmStage.firstScene(p,null,{id:randomUUID(),partner:'stand-in',plan});
  const settings=firstPlay(plan);
  const entry=base+'/actors/'+film.take+'/stage/'+film.id+'/inside';
  const result=await send(entry,{request:randomUUID(),settings,label:'Location play',include:true});
  const message=await result.text();
  assert.equal(result.status,201,message.slice(-250));
  const {id}=JSON.parse(message);
  const asset=await send(base+'/revisions/'+id+'/play/export?format=html');
  assert.equal(asset.status,200);
  const file=join(tmp,'location.html'),html=await asset.text();
  for(const value of [p,site.id,'Private site',film.id,film.take])assert.ok(!html.includes(value),value);
  await writeFile(file,html);
  await playOffline(launch,file,settings);
});

async function playOffline(launch,file,settings){
  const app=await launch();
  const page=await app.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(26000);
  const issues=[];
  page.on('request',r=>{if(/^https?:/u.test(r.url()))issues.push(r.url());});
  page.on('pageerror',e=>issues.push(e.message));
  page.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(0,180));});
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(file).href);
  await page.waitForFunction(()=>document.querySelector('[data-ip-mode]')||document.querySelector('[data-ip-problem]').textContent);
  assert.equal(await page.locator('[data-ip-problem]').innerText(),'',issues.join(' '));
  assert.equal(await page.title(),settings.name);
  await page.locator('[data-ip-skip]').tap();
  await page.locator('[data-ip-left]').tap();
  await page.waitForFunction(()=>!document.querySelector('[data-ip-choose]').disabled);
  await page.locator('[data-ip-choose]').tap();
  await page.locator('[data-ip-mode=done]').waitFor();
  assert.ok((await page.locator('[data-ip-clock]').innerText()).includes('Shot 2'));
  assert.deepEqual(issues,[]);
}

async function movieGuest(s,p,name){
  const {workflows}=await import('../src/workspace/workflows.mjs');
  const {lead,jobs,goal,test}=workflows.get('characters');
  const {id}=s.workflows.save(p,{plan:{key:'characters',brief:'Private brief',lead,jobs,goal,test},request:randomUUID(),parent:null});
  const fields={name,persona:'Unpublished motive',canon:'Private secret',greeting:'Where is the lighthouse?',fallback:'The tide is turning.',
    choice:'I lit the lamp.',return:'You lit the lamp.\n \t \n\nThe boats came home.',trigger:'Private entrance cue',
    reaction:'Private prop',interrupt:'Private blocking',remember:'Private memory',forget:'Private boundary',offline:'Private advice'};
  const output=s.workflowOutputs.save(p,id,{request:randomUUID(),previous:0,sources:{},fields});
  return {id,output};
}

test('a saved output can cast its exact player lines without exposing the private character or changing the film',
  {skip:!chrome,timeout:100000},async t=>{
  const {s,p,other,base,send,launch,cookie}=await stageHost(t);
  const {id,output}=await movieGuest(s,p,'Rae <b>& "Tide"</b>');
  const foreign=await movieGuest(s,other,'Foreign name');
  const stage=base+'/film-stage?conversation=';
  assert.equal((await send(stage+foreign.output)).status,404);
  assert.equal((await send(stage+'not-an-id')).status,404);
  const row=s.workflowOutputs.speaker(p,output);
  assert.equal(row.words.return,'You lit the lamp. The boats came home.');
  const app=await launch(),page=await app.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(18000);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:new URL(base).origin}]);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const at=k=>page.locator('[data-ip-'+k+']');
  const word=k=>page.locator('[data-dialogue="'+k+'"]');
  const outputURL=base+'/workspace/'+id+'/output/'+output;
  await page.goto(outputURL);
  await page.locator('[data-movie-character]').tap();
  await page.locator('[data-film-stage]:not([inert])').waitFor();
  assert.equal(page.url(),stage+output);
  assert.equal(s.filmStage.history(p).rows.length,0);
  assert.ok((await page.locator('[data-fs-guest]').innerText()).includes(row.words.name));
  await page.locator('[data-fs-save]').tap();
  await page.locator('[data-ip-mode=ready]').waitFor();
  const entry=page.url().split('?')[0];
  assert.equal(s.filmStage.history(p).rows.length,1);
  assert.ok(await page.locator('[data-edit=speak]').isChecked());
  assert.equal(await word('name').inputValue(),row.words.name);
  assert.equal(await word('return').inputValue(),row.words.return);
  assert.equal(await at('original').evaluate(a=>a.href),outputURL);
  const hidden=['Unpublished motive','Private secret','Private memory','Private blocking','Private brief','Foreign name'];
  for(const detail of hidden)assert.ok(!(await page.content()).includes(detail));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  for(let i=0;i<12;i++)await movieGuest(s,p,'Guest '+i);
  const later=await movieGuest(s,p,'Next guest');
  assert.ok(!s.workflowOutputs.castChoices(p).some(r=>r.id===output));
  await at('load-lines').tap();
  await page.waitForFunction(id=>document.querySelector('[data-ip-candidate]').value===id,later.output);
  assert.equal(await word('name').inputValue(),row.words.name);
  await word('gate').selectOption('right');
  await at('use-words').tap();
  assert.equal(await word('name').inputValue(),'Next guest');
  await at('restore-words').tap();
  assert.equal(await word('gate').inputValue(),'right');
  assert.equal(await word('name').inputValue(),row.words.name);
  await word('return').fill('You lit the beacon.');
  assert.match(await at('credit-state').innerText(),/paused/);
  await word('return').fill(row.words.return);
  assert.match(await at('credit-state').innerText(),/credited/);
  await at('prepare').tap();
  await at('build').locator('[name=label]').fill('My first playable scene');
  await at('build').locator('button').tap();
  await at('download').waitFor();
  await at('credited').waitFor();
  const revision=new URL(page.url()).searchParams.get('revision');
  const saved=s.revisionWebBuild(p,revision).build.inside;
  assert.equal(saved.speaker,output);
  assert.equal(saved.settings.talk.gate,'right');
  assert.equal(await at('original').evaluate(a=>a.href),outputURL);
  const html=await (await send(base+'/revisions/'+revision+'/play/export?format=html')).text();
  for(const item of [...hidden,id,p,output,later.output,revision])assert.ok(!html.includes(item));
  assert.ok(html.includes(row.words.return));
  const body={label:'Another reading',settings:saved.settings,speaker:output,request:randomUUID()};
  assert.equal((await send(entry,{...body,speaker:foreign.output})).status,404);
  assert.equal((await send(entry,{...body,request:saved.request,speaker:undefined})).status,409);
  const edit=structuredClone(body);edit.settings.talk.choice='I did not.';
  assert.equal((await send(entry,edit)).status,409);
  assert.equal((await send(entry+'?crew=prepare',{...edit,note:'A late arrival.'})).status,409);
  const invite=await send(entry+'?crew=prepare',{...body,note:'A late arrival.'});
  assert.equal(invite.status,201);
  const crew=await invite.json();
  assert.equal(s.workflows.details(p,crew.id).entry.plan.inside.speaker,output);
  await page.goto(entry+'?crew='+crew.id);
  await at('credited').waitFor();
  assert.equal(await at('original').evaluate(a=>a.href),outputURL);
  await page.goto(stage+output);
  await page.locator('[data-fs-guest] summary').tap();
  await page.locator('[data-fs-guest] details a').tap();
  await at('credited').waitFor();
  assert.equal(await word('name').inputValue(),row.words.name);
  assert.equal(s.filmStage.history(p).rows.length,1);
  assert.deepEqual(errors,[]);
});

test('the second visit opens one ending in an offline film with a game character',
  {skip:!chrome,timeout:115000},async t=>{
  const {s,p,tmp,base,send,launch}=await stageHost(t);
  const plan={...coverage(true),shots:[shot('stage',36),shot('a',29),shot('b',32)]};
  const film=s.filmStage.firstScene(p,null,{id:randomUUID(),partner:'stand-in',plan});
  const settings=firstPlay(plan);
  settings.name='A light for the ferry';
  settings.question='The ferry is casting off. Do you stay?';
  Object.assign(settings.left,{label:'Board the ferry',reply:'The lamp goes dark. Nobody answers your wave.'});
  Object.assign(settings.right,{label:'Light the signal',reply:'Two flashes from the far bank. She made it.'});
  const talk=settings.talk={name:'June',gate:'right',greeting:'There’s an empty seat on that boat. My sister should be in it.',
    fallback:'No. I won’t tell you where she’s hiding.',choice:'I’ll stay and signal her.',
    return:'Two short flashes. She’ll know it’s me. Here’s the key.'};
  const entry=base+'/actors/'+film.take+'/stage/'+film.id+'/inside';
  const payload={request:randomUUID(),settings,label:'Private rehearsal',include:true};
  const bad={...settings,talk:{...talk,persona:'Secret note'}};
  assert.equal((await send(entry,{...payload,settings:bad})).status,400);
  const result=await send(entry,payload);
  assert.equal(result.status,201);
  const {id}=await result.json();
  const file=join(tmp,'ferry.html');
  const html=await (await send(base+'/revisions/'+id+'/play/export?format=html')).text();
  for(const value of [p,film.take,film.id,id,payload.request,payload.label,'Private notes'])assert.ok(!html.includes(value));
  await writeFile(file,html);
  const app=await launch();
  const page=await app.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(24000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/u.test(r.url()))errors.push(r.url());});
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(file).href);
  const at=k=>page.locator('[data-ip-'+k+']');
  const done=()=>page.locator('[data-ip-mode=done]').waitFor();
  await at('skip').tap();
  await at('right').tap();
  await page.waitForFunction(()=>document.querySelector('[data-ip-prompt]').textContent.includes('Make a promise'));
  assert.ok(await at('choose').isDisabled());
  await at('talk').tap();await at('promise').waitFor();
  assert.equal(await at('line').innerText(),talk.greeting);
  await at('promise').tap();
  await at('away').tap();
  assert.match(await at('right').innerText(),/Locked/);
  await at('talk').tap();
  await at('exchange').waitFor();
  assert.equal(await at('line').innerText(),talk.return);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await at('away').tap();
  assert.doesNotMatch(await at('right').innerText(),/Locked/);
  await at('right').tap();await at('choose').tap();await done();
  assert.equal(await at('outcome').innerText(),settings.right.reply);
  await at('play').tap();
  await at('left').waitFor();
  assert.match(await at('right').innerText(),/Locked/);
  await at('left').tap();await at('choose').tap();await done();
  assert.equal(await at('outcome').innerText(),settings.left.reply);
  assert.deepEqual(errors,[]);
});

test('spoken encounters bind the words to the right speaker and measure the whole recording',()=>{
  const play={slot:'a',talk:{name:'June',greeting:'Hello.',choice:'I promise.',fallback:'Not yet.',return:'Thank you.'}};
  const pins=Object.fromEntries(cueKeys.map(key=>[key,linePin(play,key,randomUUID())]));
  assert.deepEqual(readLines(play,pins),pins);
  assert.equal(pins.greeting.slot,'b');
  assert.equal(pins.choice.slot,'a');
  for(const v of [null,[],{},{first:pins.greeting},{choice:pins.greeting},{greeting:{...pins.greeting,extra:'bad'}}])
    assert.throws(()=>readLines(play,v));
  assert.throws(()=>readLines({...play,slot:'b'},pins));
  assert.throws(()=>readLines({...play,talk:{...play.talk,name:'May'}},pins));
  const mix=spokenPart(new Int16Array(4001).fill(2800));
  assert.equal(mix.mouths.length,3);
  assert.ok(mix.mouths[0][0]>0);
  assert.equal(mix.pcm.length,6000);
  assert.throws(()=>spokenPart(new Int16Array(24*48000+1)));
});

test('a voiced meeting plays each exact response offline and travels into a branching movie',
  {skip:!chrome||!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:120000},async t=>{
  const {s,p,other,tmp,base,send,launch,cookie,libraryFiles}=await stageHost(t);
  const plan={...coverage(true),shots:[shot('stage',19),shot('a',21)]};
  const film=s.filmStage.firstScene(p,null,{id:randomUUID(),partner:'stand-in',plan});
  const entry=base+'/actors/'+film.take+'/stage/'+film.id+'/inside';
  const versions=[];
  // Distinguishable non-musical audio envelopes, one for each dialogue state.
  for(const [i,key] of [...cueKeys,'foreign'].entries()){
    const pcm=Int16Array.from({length:48000*(i+2)},(_,n)=>((n*103)%6553)-3277);
    const bytes=Buffer.from(await waveBlob(pcm,48000).arrayBuffer());
    const [pin]=await libraryFiles.retainGeneratedSet([{filename:'private-'+key+'.wav',bytes}],([file])=>[
      s.library.save(null,{title:'Private reading '+i,label:'Hidden directions · '+key,rights:'Synthetic test'},file)]);
    s.library.pin(i===4?other:p,pin.assetId,pin.versionId);
    versions.push(pin.versionId);
  }
  const app=await launch();
  const page=await app.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(14000);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:new URL(base).origin}]);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const at=k=>page.locator('[data-ip-'+k+']');
  const word=k=>page.locator('[data-dialogue="'+k+'"]');
  await page.goto(entry);
  await page.locator('[data-ip-mode=ready]').waitFor();
  await at('visits').locator('summary').first().tap();
  await page.locator('[data-edit=speak]').check();
  await at('example').tap();
  await at('booth').locator(':scope > summary').tap();
  for(const [i,key] of cueKeys.entries()){
    await at('part').selectOption(key);
    await at('sample').selectOption(versions[i]);
    assert.ok(await at('assign').isDisabled());
    await at('hear').tap();
    await at('assign').tap();
    assert.match(await at('using').innerText(),/In use/);
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.doesNotMatch(await at('sample').innerText(),/Private reading 4/);
  const permission=at('build').locator('[name=includeLines]');
  await at('prepare').tap();
  await permission.check();
  const before=await word('return').inputValue();
  await word('return').fill('Other words.');
  assert.match(await at('spoken').innerText(),/3 of 4/);
  assert.ok(!await permission.isChecked());
  await word('return').fill(before);
  assert.match(await at('spoken').innerText(),/4 of 4/);
  await page.locator('[data-edit=slot]').selectOption('b');
  assert.match(await at('spoken').innerText(),/0 of 4/);
  assert.ok(!await permission.isVisible());
  await page.locator('[data-edit=slot]').selectOption('a');
  assert.ok(!await permission.isChecked());
  await at('prepare').tap();
  await permission.check();
  await at('save-draft').tap();
  await page.waitForURL(url=>url.searchParams.has('rehearsal'));
  await page.reload();
  await page.locator('[data-ip-mode=ready]').waitFor();
  assert.match(await at('spoken').innerText(),/4 of 4/);
  await at('prepare').tap();
  assert.equal(await permission.isChecked(),false);
  await permission.check();
  await at('build').locator('[name=label]').fill('Private voiced meeting');
  await at('build').locator('button').tap();
  await at('download').waitFor();
  await page.locator('[data-ip-mode=ready]').waitFor();
  assert.match(await at('spoken').innerText(),/4 of 4/);
  const id=new URL(page.url()).searchParams.get('revision');
  const {settings,lines,request}=s.revisionWebBuild(p,id).build.inside;
  assert.deepEqual(cueKeys.map(key=>lines[key].version),versions.slice(0,4));
  const body={label:'Private voiced meeting',settings,lines,includeLines:true,request};
  assert.equal((await send(entry,body)).status,200);
  assert.equal((await send(entry,{...body,includeLines:false})).status,400);
  assert.equal((await send(entry,{...body,lines:undefined})).status,409);
  assert.equal((await send(entry,{...body,lines:{choice:{...lines.choice,version:versions[4]}}})).status,409);
  assert.equal((await send(entry,{...body,lines:{choice:{...lines.choice,speaker:'June'}}})).status,400);
  const otherBuild=await send(entry,{label:'Plain ending',settings:firstPlay(plan),request:randomUUID()});
  const next=(await otherBuild.json()).id;
  const branch={label:'Private branches',title:'Meet again',request:randomUUID(),
    rows:[{id,left:next,right:null},{id:next,left:null,right:null}]};
  const route=base+'/branching-film';
  assert.match(await (await send(route+'?source='+id)).text(),/selected recordings/);
  assert.equal((await send(route,branch)).status,400);
  const built=await send(route,{...branch,include:true});
  assert.equal(built.status,201,built.ok?'':await built.text());
  const html=await (await send(base+'/revisions/'+(await built.json()).id+'/play/export?format=html')).text();
  for(const value of [p,id,...versions,film.take,request,'Private reading','Hidden directions','private-choice.wav'])assert.ok(!html.includes(value));
  const file=join(tmp,'spoken.html');
  await writeFile(file,html);
  await page.addInitScript(()=>{
    window.events=[];
    const {start,stop}=AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start=function(...args){
      events.push(['play',this.buffer.length,args[1]]);
      return start.apply(this,args);
    };
    AudioBufferSourceNode.prototype.stop=function(...args){
      events.push(['stop',this.buffer.length]);
      return stop.apply(this,args);
    };
  });
  page.on('request',r=>{if(/^https?:/u.test(r.url()))errors.push(r.url());});
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(file).href);
  const last=()=>page.evaluate(()=>events.at(-1));
  const check=async i=>assert.deepEqual(await last(),['play',(i+2)*48000,0]);
  await at('skip').tap();await at('talk').tap();await at('exchange').waitFor();
  await check(0);
  await at('ask').tap();await check(2);
  await at('promise').tap();await check(1);
  await at('repeat').tap();await check(1);
  await page.waitForTimeout(135);
  await at('play').tap();
  assert.deepEqual(await last(),['stop',3*48000]);
  await at('play').tap();
  assert.ok((await last())[2]>0);
  await at('mute').tap();
  assert.equal(await at('mute').innerText(),'Unmute');
  await at('away').tap();
  assert.deepEqual(await last(),['stop',3*48000]);
  await at('talk').tap();await at('exchange').waitFor();await check(3);
  await at('away').tap();await at('left').tap();await at('choose').tap();
  await at('next').tap();
  await at('left').waitFor();
  assert.ok(await at('mute').isHidden());
  await at('previous').tap();await at('talk').tap();
  await at('exchange').waitFor();
  assert.equal(await at('mute').innerText(),'Unmute');
  await check(0);
  assert.deepEqual(errors,[]);
});

test('branch links count paths including a reunion and reject loops, duplicates and orphans',()=>{
  const [a,b,c]=[randomUUID(),randomUUID(),randomUUID()];
  const rows=[{id:a,left:b,right:c},{id:b,left:null,right:c},{id:c,left:null,right:null}];
  assert.equal(connectScenes(rows).count,5);
  assert.deepEqual(connectScenes(rows).targets,[[1,2],[-1,2],[-1,-1]]);
  assert.throws(()=>connectScenes([...rows,rows[1]]),/once/);
  assert.throws(()=>connectScenes([{...rows[0],left:c},...rows.slice(1)]),/cannot be reached/);
  assert.throws(()=>connectScenes([rows[0],{...rows[1],right:a},rows[2]]),/loops/);
  assert.throws(()=>connectScenes([{...rows[0],right:randomUUID()},...rows.slice(1)]),/destination/);
  assert.throws(()=>connectScenes([{...rows[0],data:'unreviewed'},...rows.slice(1)]),/revision/);
});

test('an earlier choice can change the same later scene only when a second playable approach exists',()=>{
  const [a,b,c]=[randomUUID(),randomUUID(),randomUUID()];
  const graph=connectScenes([{id:a,left:b,right:c},{id:b,left:c,right:null},{id:c,left:null,right:null}]);
  const draft={target:c,from:a,side:'left',question:'You promised. Will you wait?',left:'The bus leaves.',right:''};
  assert.deepEqual(alternatives(graph,1),[]);
  const {compiled}=sceneMemory(graph,[draft]);
  const original=firstPlay(coverage(false));
  const past=[{scene:0,choice:'left'},{scene:1,choice:'left'}];
  const changed=recall(original,compiled[2],past);
  assert.equal(changed.question,draft.question);
  assert.equal(changed.left.reply,draft.left);
  assert.equal(changed.right.reply,original.right.reply);
  assert.notEqual(changed.left,original.left);
  assert.equal(recall(original,compiled[2],[{scene:0,choice:'right'}]),original);
  assert.throws(()=>sceneMemory(graph,[{...draft,target:b}]),/without/);
  assert.throws(()=>sceneMemory(graph,[{...draft,from:c}]),/without/);
  assert.throws(()=>sceneMemory(graph,[draft,draft]),/without/);
  assert.throws(()=>sceneMemory(graph,[{...draft,question:'',left:'  '}]),/question/);
  assert.throws(()=>sceneMemory(graph,[{...draft,left:'a\nb'}]),/single line/);
  assert.throws(()=>sceneMemory(graph,[{...draft,private:true}]),/lines/);
});

test('the same exit can carry a meeting, promise or return when the visit is optional',()=>{
  const [a,b,c]=[randomUUID(),randomUUID(),randomUUID()];
  const settings=i=>i===0?{talk:{gate:'right'}}:{};
  const graph=connectScenes([{id:a,left:b,right:c},{id:b,left:null,right:null},{id:c,left:null,right:null}]);
  const visit=['met','promise','returned'];
  assert.deepEqual(alternatives(graph,1,settings).map(x=>x.side),visit);
  assert.deepEqual(alternatives(graph,2,settings),[]);
  const scene=firstPlay(coverage(false));
  for(const [index,side] of visit.entries()){
    const draft={target:b,from:a,side,question:'What did you see?',left:'',right:'A second witness steps forward.'};
    const {compiled}=sceneMemory(graph,[draft],false,settings);
    for(let level=0;level<=3;level++){
      const seen=recall(scene,compiled[1],[{scene:0,choice:'left',visit:level}]);
      assert.equal(seen.question,level>index?draft.question:scene.question);
    }
    assert.throws(()=>sceneMemory(graph,[draft],false,()=>({})),/without/);
    assert.throws(()=>sceneMemory(graph,[{...draft,target:c}],false,settings),/without/);
  }
});

test('a promise changes the same path after Skip, in Studio and in a portable movie',
  {skip:!chrome,timeout:95000},async t=>{
  const {s,p,tmp,base,send,launch,cookie}=await stageHost(t);
  const plan={...coverage(true),shots:[shot('stage',20),shot('a',9),shot('b',9)]};
  const {take,id}=s.filmStage.firstScene(p,null,{id:randomUUID(),partner:'stand-in',plan});
  const url=base+'/actors/'+take+'/stage/'+id+'/inside';
  const first=firstPlay(plan);
  first.name='Last boat';
  first.talk={name:'June',gate:'right',greeting:'You have a boat. My sister is missing.',
    choice:'I’ll send a signal.',fallback:'She was hiding.',return:'Use the blue flare.'};
  const later=firstPlay(plan);
  later.name='At sea';
  later.question='Watch the coast or turn back?';
  const make=async settings=>{
    const res=await send(url,{settings,label:settings.name,request:randomUUID()});
    assert.equal(res.status,201,res.ok?'':await res.text());
    return (await res.json()).id;
  };
  const a=await make(first),b=await make(later);
  const rows=[{id:a,left:b,right:null},{id:b,left:null,right:null}];
  const rule={from:a,target:b,side:'promise',question:'You gave your word. Who gets the last flare?',
    left:'The flare falls into the waves.',right:''};
  const film=base+'/branching-film';
  const body={title:'A signal at sea',label:'Private branch',rows,memories:[rule],request:randomUUID()};
  const wrong=[{id:b,left:a,right:null},{id:a,left:null,right:null}];
  assert.equal((await send(film,{...body,rows:wrong,memories:[{...rule,target:a,from:b}]})).status,400);
  const invite=await send(film+'?crew=prepare',{...body,target:b,request:randomUUID()});
  assert.equal(invite.status,201,invite.ok?'':await invite.text());
  const {plan:crew}=s.workflows.open(p,(await invite.json()).id);
  assert.match(crew.brief,/Encounter · Made a promise/);
  for(const text of Object.values(first.talk).filter(x=>x!=='right'))assert.ok(!crew.brief.includes(text));
  const saved=await send(film,body);
  assert.equal(saved.status,201,saved.ok?'':await saved.text());
  const revision=(await saved.json()).id;
  const app=await launch(),page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:new URL(base).origin}]);
  const at=k=>page.locator('[data-bf-'+k+']');
  await page.goto(film+'?revision='+revision);
  const trace=at('rehearse');
  assert.ok(await at('choose=right').isDisabled());
  await at('choose=left').tap();
  assert.ok((await trace.innerText()).includes(later.question));
  await trace.getByRole('button',{name:'Back'}).tap();
  await at('visit').selectOption('2');
  assert.ok(await at('choose=right').isDisabled());
  await at('choose=left').tap();
  assert.ok((await trace.innerText()).includes(rule.question));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const asset=await send(base+'/revisions/'+revision+'/play/export?format=html');
  const file=join(tmp,'signal.html');
  await writeFile(file,await asset.text());
  await page.context().setOffline(true);
  page.on('request',r=>{if(/^https?:/u.test(r.url()))errors.push(r.url());});
  await page.goto(pathToFileURL(file).href);
  const ui=k=>page.locator('[data-ip-'+k+']');
  const state=value=>ui('mode='+value).waitFor();
  const next=async()=>{
    await ui('left').tap();
    await page.waitForFunction(()=>!document.querySelector('[data-ip-choose]').disabled);
    await ui('choose').tap();
    await state('done');
    await ui('next').tap();
    await page.waitForFunction(()=>document.querySelector('[data-ip-route]').textContent.includes('At sea'));
    await state('move');
  };
  await ui('skip').tap();
  await ui('talk').tap();await ui('promise').tap();await ui('away').tap();
  await next();
  assert.equal(await ui('question').textContent(),rule.question);
  await ui('previous').tap();
  await page.waitForFunction(()=>document.querySelector('[data-ip-route]').textContent==='Last boat');
  await state('move');
  await next();
  assert.equal(await ui('question').textContent(),later.question);
  assert.deepEqual(errors,[]);
});

test('only the selected direction reaches a film discussion and private notes can be reopened separately',
  {timeout:60000},async t=>{
  const {base,s,p,send}=await stageHost(t);
  const ids=[];
  for(const set of ['terrace','arcade','studio']){
    const plan={...coverage(false),set,shots:[shot('a',15)]};
    const {take,id}=s.filmStage.firstScene(p,null,{id:randomUUID(),partner:null,plan});
    const entry=base+'/actors/'+take+'/stage/'+id+'/inside';
    const response=await send(entry,{request:randomUUID(),settings:firstPlay(plan),label:'Private '+set});
    assert.equal(response.status,201,response.ok?'':await response.text());
    ids.push((await response.json()).id);
  }
  const [a,b,c]=ids;
  const rows=[{id:a,left:b,right:b},{id:b,left:c,right:c},{id:c,left:null,right:null}];
  const choices=[{target:b,from:a,side:'left'},{target:c,from:b,side:'right'}];
  const memories=choices.map(item=>({...item,question:'',left:'',right:''}));
  const directions=choices.map((item,i)=>({...item,note:i?'Other private note':'Requested line'}));
  const ask={request:randomUUID(),target:b,title:'Private title',label:'Unreleased cut',rows,memories,directions};
  const url=base+'/branching-film';
  const response=await send(url+'?crew=prepare',ask);
  const text=await response.text();
  assert.equal(response.status,201,text);
  const {id}=JSON.parse(text);
  const {plan}=s.workflows.open(p,id);
  assert.deepEqual(plan.payoff.directions,directions);
  assert.match(plan.brief,/Requested line/);
  assert.doesNotMatch(plan.brief,/Other private note|Private title|Unreleased/);
  assert.equal((await send(url+'?crew='+id)).status,200);
  assert.equal((await send(url+'?crew=prepare',{...ask,directions:[directions[0],directions[0]]})).status,400);
  assert.equal((await send(url,ask)).status,400);
  const saved=await send(url,{...ask,request:randomUUID(),memories:memories.map(row=>({...row,left:'I remember.'}))});
  assert.equal(saved.status,201,saved.ok?'':await saved.text());
  const film=(await saved.json()).id;
  assert.deepEqual(s.revisionWebBuild(p,film).build.branchFilm.directions,directions);
  const offline=await (await send(base+'/revisions/'+film+'/play/export?format=html')).text();
  assert.match(offline,/I remember\./);
  assert.doesNotMatch(offline,/Requested line|Other private note|Unreleased cut/);
});

test('a branching film pins private revisions and can change an earlier choice offline on a phone',
  {skip:!chrome,timeout:120000},async t=>{
  const {s,p,other,tmp,base,send,launch}=await stageHost(t);
  const url=base+'/branching-film';
  const ids=[];
  for(const [i,set] of ['arcade','terrace'].entries()){
    const plan={...coverage(false),set,shots:[shot('stage',15),shot('a',16)]};
    const {take,id}=s.filmStage.firstScene(p,null,{id:randomUUID(),partner:null,plan});
    const settings=firstPlay(plan);
    settings.name=i?'Upper level':'Ground floor';
    const source=base+'/actors/'+take+'/stage/'+id+'/inside';
    const response=await send(source,{request:randomUUID(),label:'Private source '+i,settings});
    assert.equal(response.status,201,response.ok?'':await response.text());
    ids.push((await response.json()).id);
  }
  const [start,finish]=ids;
  const rows=[{id:start,left:finish,right:null},{id:finish,left:null,right:null}];
  const body={request:randomUUID(),label:'Private film',title:'A </script> stair',rows};
  assert.equal((await send(url.replace(p,other),body)).status,404);
  assert.equal((await send(url,{...body,rows:[rows[0],{...rows[1],right:start}]})).status,400);
  assert.equal((await send(url+'?source='+start)).status,200);
  const result=await send(url,body);
  assert.equal(result.status,201,result.ok?'':await result.text());
  const {id}=await result.json();
  assert.equal((await (await send(url,body)).json()).id,id);
  assert.equal((await send(url,{...body,title:'Other film'})).status,409);
  assert.equal((await send(url+'?revision='+id)).status,200);
  const memories=[{target:finish,from:start,side:'left',question:'Where is the first key?',left:'Lost',right:''}];
  assert.equal((await send(url,{...body,request:randomUUID(),memories})).status,400);
  const linked={...body,request:randomUUID(),label:'Alternate cut',memories,rows:[{...rows[0],right:finish},rows[1]]};
  const alternative=await send(url,linked);
  const alternativeText=await alternative.text();
  assert.equal(alternative.status,201,alternativeText.slice(0,200));
  const otherId=JSON.parse(alternativeText).id;
  assert.equal((await send(url,{...linked,memories:[]})).status,409);
  assert.deepEqual(s.revisionWebBuild(p,otherId).build.branchFilm.memories,memories);
  assert.equal((await send(url+'?source='+id)).status,404);
  assert.deepEqual(s.revisionWebBuild(p,id).build.branchFilm.rows,rows);
  const file=join(tmp,'joined.html');
  const asset=await send(base+'/revisions/'+id+'/play/export?format=html');
  assert.equal(asset.status,200);
  const bytes=Buffer.from(await asset.arrayBuffer());
  for(const str of [p,start,finish,id,body.request,body.label,body.title,'Private source','unsafe-inline'])
    assert.ok(!bytes.includes(str),str);
  await writeFile(file,bytes);
  const app=await launch();
  const page=await app.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(26000);
  const issues=[];
  page.on('request',r=>{if(/^https?:/u.test(r.url()))issues.push(r.url());});
  page.on('pageerror',e=>issues.push(e.message));
  page.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(0,180));});
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(file).href);
  const ui=k=>page.locator('[data-ip-'+k+']');
  const mode=k=>page.locator('[data-ip-mode='+k+']').waitFor();
  const act=async key=>{
    await mode('move');
    await ui(key).tap();
    await page.waitForFunction(()=>!document.querySelector('[data-ip-choose]').disabled);
    await ui('choose').tap();await mode('done');
  };
  await mode('ready');
  assert.equal(await page.title(),body.title);
  await ui('skip').tap();
  await act('left');
  await ui('next').evaluate(button=>{
    button.click();
    window.dispatchEvent(new Event('blur'));
  });
  await mode('ready');
  await ui('play').tap();
  await mode('move');
  assert.match(await ui('route').textContent(),/Upper level/);
  await ui('previous').tap();
  await page.waitForFunction(()=>document.querySelector('[data-ip-route]').textContent==='Ground floor');
  await act('right');
  assert.equal(await ui('end').isVisible(),true);
  assert.equal(await ui('next').isVisible(),false);
  assert.deepEqual(issues,[]);
});
