import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {studioWorkReview} from '../src/creative-review.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {studioLead} from '../src/lead-review.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {readyForTouch} from '../src/browser-qa-runner.mjs';
import {levelKind} from '../src/levels/kinds.mjs';
import {createWebBuilds,webBuildFingerprint} from '../src/web-build.mjs';
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buffer} from 'node:stream/consumers';
import {promisify} from 'node:util';
import test from 'node:test';
import yauzl from 'yauzl';
import {studio} from './fixtures/scene-studio.mjs';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {createReviewMedia} from '../src/review-media.mjs';
import {createFilmRunner,ffmpegSpecialist} from '../src/film-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';

const run=promisify(execFile);
const video=process.env.GAMEBRAIN_TEST_FFMPEG;
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const sample='private-harbor.webm';
const mark={kind:'landmark',anchor:'top-right',label:'Find the light'};
const sound={kind:'sound',sound:'knock',label:'Go to the door'};

async function project(t,real){
  const root=await mkdtemp(join(tmpdir(),'gb-set-'));
  const from=join(root,'from');
  await mkdir(from);
  const libraryFiles=createLibraryFiles({storageDirectory:join(from,'library'),sourceDirectory:root});
  const webBuilds=createWebBuilds({storageDirectory:join(from,'web-builds')});
  const reviewMedia=createReviewMedia({storageDirectory:join(from,'review-media')});
  let runner;
  const context=await studio(t,store=>{
    const ffmpeg=createFilmRunner({jobs:store.ffmpegJobs,scratchRoot:join(root,'jobs'),libraryFiles,reviewMedia});
    runner=createProductionRunner({openBot:{async listAgents(){return [];}},ffmpeg});
    return {runner,webBuilds,libraryFiles,reviewMedia,environmentScratchRoot:join(root,'exports')};
  },join(from,'studio.sqlite'));
  t.after(()=>runner.stop());
  t.after(()=>rm(root,{force:true,recursive:true,maxRetries:4}));
  const {store,send,p}=context;
  const base='/studio/projects/'+p;
  const path=base+'/content/scenes';
  if(real)await run(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-nostdin','-v','error','-f','lavfi','-i',
    'testsrc2=size=320x180:rate=24:duration=1.8','-c:v','libvpx-vp9','-threads','1',join(root,sample)],{windowsHide:true,timeout:12000});
  else await writeFile(join(root,sample),'stub');
  const {assetId,versionId}=await libraryFiles.attach(sample,source=>store.library.save(null,
    {title:'Lantern & wake',label:'Private version label',credit:'Private staff'},source));
  store.library.pin(p,assetId,versionId);
  const pin=store.sceneSets.options(p)[0].source;
  const post=async (url,fields)=>{
    const res=await send(url,fields);
    if(res.status!==303)assert.fail(res.status+' '+(await res.text()).slice(-280));
    return res.headers.get('location');
  };
  async function render(){
    store.missions.saveScope(p,{mode:'mission',workspace:root,agentIds:[ffmpegSpecialist.id],actions:['render']});
    const where=await post(base+'/content/cuts',{title:'Private cut',format:'landscape'});
    const cutId=where.split('/').at(-1);
    await post(where+'/clips',{versionId,start:'0',end:'1.5'});
    await post(where+'/captions',{label:'Internal track',language:'en',cues:'00:00.000 --> 00:01.100\nTurn <east> & wait.'});
    const mission=await post(where+'/render',{frameRate:'24'});
    const state=()=>store.missions.details(p,mission.split('/').at(-1));
    let clock=Date.now();
    const worker=createMissionWorker({missions:store.missions,runner,clock:()=>clock});
    await post(mission+'/authorize',{mode:'mission',reviewed:state().reviewKey});
    for(let i=0;i<2*state().tasks.length;i++){
      assert.ok(await worker.tick());
      await runner.stop();
      clock+=4000;
    }
    const [take]=store.content.renders(p,cutId);
    assert.ok(take,JSON.stringify(state().tasks.map(t=>t.answer)));
    return {take,where};
  }
  const save=(entries,at=path)=>send(at,{data:JSON.stringify({title:'Private scene set',entries})});
  return {...context,root,from,webBuilds,libraryFiles,reviewMedia,assetId,versionId,pin,base,path,render,post,save};
}

async function unpack(response){
  if(response.status!==200)assert.fail(response.status+' '+(await response.text()).slice(-315));
  assert.equal(response.headers.get('cache-control'),'no-store');
  const files=new Map();
  const zip=await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()),{strictFileNames:true});
  try{
    for await(const entry of zip.eachEntry())
      files.set(entry.fileName,await buffer(await zip.openReadStreamPromise(entry)));
  }finally{zip.close();}
  return files;
}

test('scene sets bind the exact project, versions, event names and hints before a game exists',async t=>{
  const {assetId,versionId,pin,path,p,other,save,send,store,root,from}=await project(t,false);
  const entry={source:pin,event:'Harbor.Open',returnCue:mark};
  assert.equal((await send(path,undefined,false)).status,303);
  assert.equal((await send(path,{},false)).status,401);
  assert.equal((await send(path,{},true,'https://outside.invalid')).status,403);
  for(const entries of [[],[entry,entry],[{...entry,event:'1/escape'}],[{...entry,returnCue:{...mark,anchor:'left'}}],
    [{...entry,returnCue:{...sound,sound:'music'}}],Array.from({length:13},(_,i)=>({...entry,event:'Go'+i}))]){
    assert.equal((await save(entries)).status,400);
  }
  assert.equal((await save([{...entry,source:pin+'stale'}])).status,409);
  assert.equal((await save([entry],path.replace(p,other))).status,409);
  assert.equal(store.sceneSets.history(p).length,0);
  const {location}=await (await save([entry])).json();
  assert.equal((await (await save([entry])).json()).location,location);
  assert.equal((await send(location.replace(p,other))).status,404);
  assert.equal((await send(location+'/download')).status,405);
  assert.equal((await send(location+'/download',{format:'godot-film'})).status,400);
  assert.equal((await send(location+'/download',{format:'film-pack',extra:'key'})).status,400);
  const again=await (await save([{...entry,returnCue:sound}],location+'/edit')).json();
  const id=again.location.split('/').at(-1);
  const v2=store.sceneSets.get(p,id);
  assert.equal(v2.number,2);
  assert.deepEqual(store.sceneSets.get(p,v2.previous).entries[0].returnCue,mark);
  assert.deepEqual(v2.entries[0].returnCue,sound);
  store.library.unpin(p,versionId);
  const download=()=>send(again.location+'/download',{format:'film-pack'});
  assert.equal((await download()).status,409);
  store.library.pin(p,assetId,versionId);
  assert.equal((await unpack(await download())).get('GameBrainFilm/clip-1.webm').toString(),'stub');
  const archive=join(root,'backup'),to=join(root,'relocated');
  assert.equal((await backupStudio(from,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,to);
  const copy=openStudio(join(to,'studio.sqlite'));
  try{
    assert.deepEqual(copy.sceneSets.get(p,id),v2);
    const [ref]=copy.sceneSets.plan(p,null,v2).sources.values();
    await createLibraryFiles({storageDirectory:join(to,'library')}).verify(ref.media);
  }finally{copy.close();}
  await writeFile(join(from,'library',versionId),'changed');
  const bad=await download();
  assert.ok(bad.status>=400);
  assert.equal(bad.headers.get('content-disposition'),null);
});

test('a finished private cut and a pin become one scene set for four players without a game',
  {skip:!video,timeout:60000},async t=>{
  const {base,path,p,other,versionId,pin,store,render,save,send}=await project(t,true);
  const {take,where}=await render();
  assert.ok((await (await send(base+'/content')).text()).includes('href="'+path+'"'));
  assert.ok((await (await send(where)).text()).includes('href="'+path+'?render='+take.id+'"'));
  assert.equal((await send(path+'?render='+versionId)).status,404);
  assert.equal((await send(path.replace(p,other)+'?render='+take.id)).status,404);
  const frame=store.sceneSets.options(p).find(o=>o.kind==='render'&&o.id===take.id);
  assert.equal(frame.language,'en');
  const entries=[{event:'See.Lamp',source:frame.source,returnCue:mark},{event:'Sail',source:pin,returnCue:sound},
    {event:'Another',source:frame.source}];
  const result=await save(entries);
  if(result.status!==201)assert.fail((await result.text()).slice(-345));
  const {location}=await result.json();
  for(const [format,folder,ext] of [['film-pack','GameBrainFilm/','.mp4'],['godot-scenes','GameBrainFilm/','.ogv'],
    ['unity-scenes','project/Assets/GameBrainFilm/Resources/GameBrainFilm/','.webm'],
    ['unreal-scenes','project/Plugins/GameBrainFilm/Resources/Scenes/','.webm']]){
    const files=await unpack(await send(location+'/download',{format}));
    for(const [name,bytes] of files)for(const secret of [take.id,p,versionId,'Private version label','Internal track','Private cut','Private scene set',sample])
      assert.ok(!bytes.includes(Buffer.from(secret)),name+' · '+secret);
    const {events}=JSON.parse(files.get(folder+'events.json'));
    assert.deepEqual(events.map(e=>e.event??e.name),entries.map(row=>row.event));
    assert.ok(files.get(folder+'events.json').includes('Turn <east> & wait.'));
    assert.ok(files.has(folder+'clip-1'+ext));
    assert.equal([...files.keys()].filter(path=>/\.(?:webm|mp4|ogv)$/u.test(path)).length,2);
    if(format==='film-pack'){
      assert.equal(events[0].sha256,take.preview.sha256);
      assert.equal(events[0].file,events[2].file);
      assert.ok(files.get(folder+'clip-1.vtt').includes('Turn &lt;east&gt; &amp; wait.'));
      assert.equal(events[1].captions,undefined);
    }
  }
});

test('choose a cut, try the next tap, rearrange the scenes and save another version on a phone',
  {skip:!video||!chrome,timeout:70000},async t=>{
  const {path,render,pin,p,accessKey,origin,store}=await project(t,true);
  const {take}=await render();
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  try{
    const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
    await page.request.post(origin+'/studio/sign-in',{headers:{Origin:origin},form:{key:accessKey}});
    const open=await page.goto(origin+path+'?render='+take.id);
    assert.equal(open.status(),200);
    const el=name=>page.locator('#gbset-'+name);
    const fullWidth=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.locator('#gbset-save:enabled').waitFor();
    await fullWidth();
    assert.equal(await el('title').inputValue(),'Private cut');
    await el('title').fill('Lantern crossing');
    await el('event').fill('Light.On');
    await page.locator('input[value="landmark"]').check();
    await el('label').fill(mark.label);
    await el('anchor').selectOption(mark.anchor);
    await el('play').tap();
    await page.waitForFunction(()=>document.querySelector('#gbset-film')?.textTracks[0]?.cues?.length===1);
    await el('step').waitFor();
    assert.match(await el('result').innerText(),/Ended/u);
    assert.equal(await el('marker').innerText(),mark.label);
    await el('step').tap();
    await el('add').tap();
    await el('source').selectOption(pin);
    await el('event').fill('Landing.Quiet');
    await page.locator('input[value="sound"]').check();
    await el('label').fill(sound.label);
    await el('up').tap();
    await el('play').tap();
    await page.waitForFunction(()=>!document.querySelector('#gbset-film').paused);
    await el('skip').tap();
    assert.equal(await el('marker').innerText(),sound.label);
    assert.match(await el('result').innerText(),/Skipped/u);
    await el('step').tap();
    assert.match(await el('result').innerText(),/Step 2 accepted/u);
    await fullWidth();
    await el('save').tap();
    await page.locator('#gbset-download:enabled').waitFor();
    const id=new URL(page.url()).pathname.split('/').at(-1);
    assert.deepEqual(store.sceneSets.get(p,id).entries.map(row=>row.returnCue),[sound,mark]);
    await el('format').selectOption('unreal-scenes');
    assert.match(await el('format-info').innerText(),/Blueprints/u);
    await el('list').locator('button').last().tap();
    assert.equal(await el('event').innerText(),'Light.On');
    await el('edit').tap();
    await page.locator('#gbset-save:enabled').waitFor();
    assert.equal(await el('event').inputValue(),'Light.On');
    await el('event').fill('Landing.Quiet');
    await el('save').tap();
    assert.match(await el('error').innerText(),/different event/u);
    await el('event').fill('Lamp.Lit');
    await el('save').tap();
    await page.locator('#gbset-download:enabled').waitFor();
    const latest=store.sceneSets.get(p,new URL(page.url()).pathname.split('/').at(-1));
    assert.equal(await el('event').innerText(),'Lamp.Lit');
    assert.equal(latest.number,2);
    assert.equal(latest.previous,id);
    assert.equal(latest.entries[1].event,'Lamp.Lit');
    assert.equal(store.sceneSets.get(p,id).entries[1].event,'Light.On');
    await fullWidth();
    await page.locator('.gbset-crew summary').tap();
    const form=el('ask');
    const fields=talk(1);
    for(const key of ['scene','a','b','fact','alternate'])await form.locator('[name='+key+']').fill(fields[key]);
    await el('list').locator('button').first().tap();
    assert.equal(await form.locator('[name=scene]').inputValue(),'');
    await el('list').locator('button').last().tap();
    assert.equal(await form.locator('[name=scene]').inputValue(),fields.scene);
    await form.locator('button').tap();
    await page.locator('[data-cut-try="B"]').waitFor();
    await page.locator('[data-cut-try="B"]').tap();
    await page.locator('#gbset-save:enabled').waitFor();
    assert.equal(await el('event').inputValue(),fields.alternate);
    assert.equal(await el('label').inputValue(),mark.label);
    assert.ok((await page.locator('.gbset-proposal').innerText()).includes(fields.fact));
    await el('save').tap();
    await page.locator('#gbset-download:enabled').waitFor();
    await el('list').locator('button').last().tap();
    await el('origin').waitFor();
    assert.equal(await el('event').innerText(),fields.alternate);
    assert.equal((await el('origin').innerText()),'Why moment B?');
    await fullWidth();
    assert.deepEqual(errors,[]);
  }finally{await app.close();}
});

const talk=(slot=0)=>({request:randomUUID(),slot:String(slot),original:'Door.Release',alternate:'Dock.Exit',
  scene:'At dusk the last boat departs without its captain.',
  a:'The player unties the boat',b:'The player reaches the far shore',
  fact:'The captain stayed on the dock.'});

async function discussion(t,real=false){
  const context=await project(t,real);
  const {save,pin}=context;
  const row={source:pin,event:'Door.Release',returnCue:sound};
  const rows=[row,{source:pin,event:'Light.On',returnCue:mark}];
  const {location}=await (await save(rows)).json();
  const fields=talk();
  const ask=change=>context.post(location+'/crew',{...fields,...change});
  return {...context,location,fields,ask,row,rows};
}

test('a film crew compares only the described moments and keeps its decision link out of the package',async t=>{
  const {store,p,other,send,save,location,fields,ask,rows,versionId,pin}=await discussion(t);
  assert.equal((await send(location+'/crew')).status,405);
  assert.equal((await send(location.replace(p,other)+'/crew',fields)).status,404);
  for(const change of [{slot:'1'},{slot:'-1'},{original:'Light.On'},{alternate:'Light.On'},{alternate:'bad event'},
    {alternate:fields.original},{scene:' '},{a:fields.b},{fact:'X'.repeat(121)},{extra:'another clue'}]){
    assert.ok((await send(location+'/crew',{...fields,...change})).status>=400);
  }
  const link=await ask({});
  assert.equal(await ask({}),link);
  assert.equal((await send(location+'/crew',{...fields,b:'A different trigger'})).status,409);
  const id=link.split('/').at(-1);
  const review=studioWorkReview(store,p,'workflow.'+id);
  assert.equal(review.crew.length,6);
  assert.equal(review.lead,'cinematics-editorial-lead');
  const {plan}=store.workflows.open(p,id);
  assert.equal(plan.sequence.length,6);
  assert.equal(plan.cut.sceneSet.id,location.split('/').at(-1));
  assert.equal(plan.cut.options.B.event,fields.alternate);
  for(const text of [fields.scene,fields.a,fields.b,fields.fact])assert.ok(review.question.includes(text),text);
  for(const hidden of [p,versionId,pin,fields.original,fields.alternate,sound.label,mark.label,'Private scene set','Lantern & wake',sample])
    assert.ok(!JSON.stringify(review).includes(hidden),hidden);
  const html=await (await send(link)).text();
  assert.ok(html.includes(location+'/edit?crew='+id+'&amp;moment=A'));
  assert.ok(html.includes(location+'/edit?crew='+id+'&amp;moment=B'));
  assert.ok(!html.includes('revision=undefined'));
  assert.ok(!html.includes('Make playable comparison'));
  assert.equal(store.missions.list(p,1).length,0);
  const tryB=location+'/edit?crew='+id+'&moment=B';
  const trial=await (await send(tryB)).text();
  assert.ok(trial.includes(fields.fact));
  assert.equal((await send(tryB+'&moment=A')).status,409);
  const changed=[rows[1],{...rows[0],event:fields.alternate}];
  const {location:next}=await (await save(changed,tryB)).json();
  const take=store.sceneSets.get(p,next.split('/').at(-1));
  assert.equal(take.number,2);
  assert.equal(take.entries[0].discussion,undefined);
  assert.deepEqual(take.entries[1].discussion,{id,choice:'B'});
  assert.equal((await send(tryB.replace(location,next))).status,409);
  const edited={...changed[1],event:'Other',discussion:{id,choice:'A'}};
  const {location:third}=await (await save([edited],tryB)).json();
  assert.equal(store.sceneSets.get(p,third.split('/').at(-1)).entries[0].discussion,undefined);
  const files=await unpack(await send(next+'/download',{format:'film-pack'}));
  for(const bytes of files.values())for(const hidden of [id,fields.scene,fields.a,fields.b,fields.fact,fields.original])
    assert.ok(!bytes.includes(Buffer.from(hidden)),hidden);
  assert.equal(JSON.parse(files.get('GameBrainFilm/events.json')).events[1].event,fields.alternate);
  assert.equal(store.sceneSets.get(p,take.previous).entries[0].event,fields.original);
});

test('an approved lead and six specialists pass the saved continuity fact through a film-first discussion',
  {timeout:240000},async t=>{
  const {store,p,ask,root,fields,send}=await discussion(t);
  const link=await ask({});
  const {missions,workflows}=store;
  const id=link.split('/').at(-1);
  const packets=[];
  const backend={provider:'ollama',model:'fixture',async installedDigest(){return 'a'.repeat(64);},
    async complete({messages,format}){
      packets.push(messages[1].content);
      const facts={...Object.fromEntries(workflows.open(p,id).plan.jobs),
        check:'Look for the captain.',handoff:'Can the player find the captain?',moment:'A',reason:'Keep the dock in view.',
        action:'Untie the boat.',reveal:'The empty seat.',cut:'Hold on the dock.',memory:'The captain is home.',
        rejoin:'Look at the dock.',risk:'The departure may obscure the captain.'};
      const answers=Object.fromEntries(format.required.map(k=>[k,format.properties[k].enum?.length===2?
        format.properties[k].enum[1]:facts[k]]));
      return {complete:true,message:{role:'assistant',content:JSON.stringify(answers)}};
    }};
  const runner=createProductionRunner({openBot:{async listAgents(){return [];}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
  const worker=createMissionWorker({missions,runner,interval:0});
  const scopeId=missions.saveScope(p,{mode:'mission',workspace:root,agentIds:[specialistConsultant.id,studioLead.id],actions:['plan']});
  const subject='workflow.'+id,review=studioWorkReview(store,p,subject);
  const mission=missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),roleIds:review.crew,
    handoffLead:review.lead,studioWork:subject,reviewDraft:review,question:review.question},
    (a,i)=>runner.validateTask(a,i));
  assert.equal(await worker.tick(),false);
  missions.authorize(p,mission,'mission',missions.details(p,mission).reviewKey);
  for(let i=0;i<21&&await worker.tick();i++)await runner.stop();
  const thread=workflows.details(p,id).threads[0];
  assert.ok(thread.connected?.jobs&&thread.tasks.every(t=>t.state==='completed'),
    JSON.stringify(missions.details(p,mission).tasks.map(t=>[t.run_state,t.last_error])));
  assert.equal(thread.tasks.find(t=>t.role==='narrative-continuity-specialist').contribution.fields.memory,fields.fact);
  assert.equal(packets.length,7);
  for(const packet of packets)for(const hidden of [p,fields.original,fields.alternate,'Private scene set',sound.label,sample])
    assert.ok(!packet.includes(hidden));
  const page=await (await send(link)).text();
  assert.ok(page.includes('What the crew recommends'));
  assert.ok(page.includes(fields.fact));
});

async function playableSet(t,real=false){
  const context=await project(t,real);
  const {store,send,p,save,render,pin}=context;
  const target=store.createProject({title:'Lantern Crossing',media:'game',creator:'Test creator',description:'Test both routes.'});
  const data=levelKind('quest').initial;
  const level=store.levels.save(target,{id:randomUUID(),workflow:null,previous:null,copied:null,data,sources:[]});
  const home='/studio/projects/'+target;
  const response=await send(home+'/levels/'+level.id+'/build',{data:JSON.stringify({label:'The crossing'})});
  if(response.status!==201)assert.fail((await response.text()).slice(-450));
  const {id}=await response.json();
  const movie=real?(await render()).take:null;
  const footage=real?store.sceneSets.options(p).find(o=>o.kind==='render'&&o.id===movie.id).source:pin;
  const records=[{source:footage,event:'Meet.Maker',returnCue:mark},{source:pin,event:'Go.Downriver',returnCue:sound}];
  const {location}=await (await save(records)).json();
  const key=location.split('/').at(-1);
  const get=id=>store.revisionWebBuild(target,id).build;
  const apply=(game=id)=>location+'/game?game='+target+'/'+game;
  const form=(game=id)=>({fingerprint:webBuildFingerprint(get(game)),label:'Two roles',when0:'maker',when1:'envoy'});
  return {...context,target,data,home,id,movie,records,location,key,get,apply,form};
}

test('a private scene set moves to game actions atomically and leaves other actions intact',async t=>{
  const {id,home,get,form,location,apply,key,store,send,p,other,post,target,versionId,assetId}=await playableSet(t);
  const initial=get(id),path=apply(),fields=form();
  assert.equal((await send(path,fields,false)).status,401);
  assert.equal((await send(path,fields,true,'https://outside.invalid')).status,403);
  assert.equal((await send(path.replace(p,other))).status,404);
  assert.equal((await send(path.replace(target,other))).status,409);
  assert.equal((await send(path,{...fields,fingerprint:'stale'})).status,409);
  for(const patch of [{when0:'envoy'},{when1:'not-real'},{when0:'',when1:''},{secret:'no'},{clip0:versionId}]){
    assert.equal((await send(path,{...fields,...patch})).status,400);
  }
  assert.deepEqual(store.library.projectAssets(target),[]);
  store.library.unpin(p,versionId);
  assert.equal((await send(path,fields)).status,409);
  store.library.pin(p,assetId,versionId);
  const copy=(await post(path,fields)).split('=').at(-1);
  assert.deepEqual(get(id),initial);
  const built=get(copy);
  const moments=build=>build.cinematic.cues.map(cue=>[cue.event,cue.returnCue]);
  assert.deepEqual(moments(built),[['maker',mark],['envoy',sound]]);
  assert.equal(built.cinematic.revisionId,id);
  assert.equal(store.library.projectAssets(target).length,1);
  assert.equal(store.sceneSets.copies(p,key)[0].id,copy);
  const studio=await (await send(location)).text();
  assert.ok(studio.includes(home+'/canvas?revision='+copy));
  const editor=await (await send(home+'/revisions/'+copy+'/cinematics')).text();
  assert.ok(editor.includes(location+'#scene-2'));
  const change={...form(copy),when0:'',when1:'maker',label:'Only one change'};
  assert.equal((await send(apply(copy),change)).status,409);
  assert.equal((await send(apply(copy),{...change,replace1:'maker'})).status,409);
  const edited=(await post(apply(copy),{...change,replace0:'maker'})).split('=').at(-1);
  assert.deepEqual(moments(get(edited)),[['envoy',sound],['maker',sound]]);
  assert.equal(get(edited).cinematic.revisionId,id);
  assert.deepEqual(get(copy),built);
  const links=id=>store.sceneSets.origins(target,id).map(x=>[x.slot,x.event,x.id]);
  assert.deepEqual(links(edited),[[1,'envoy',key],[1,'maker',key]]);
  const next=await post(home+'/revisions/'+edited+'/cinematics',{label:'Just one',
    fingerprint:webBuildFingerprint(initial),clip0:versionId,when0:'envoy'});
  assert.deepEqual(links(next.split('=').at(-1)),[[1,'envoy',key]]);
});

test('a phone maps finished scenes to a game, keeps captions, skips and returns to play',
  {skip:!chrome||!video,timeout:60000},async t=>{
  const c=await playableSet(t,true);
  const {accessKey,origin,store,p,from,root,home,data,id,key,movie,get,target,form,apply,location,send,webBuilds}=c;
  const original=get(id);
  const stored=()=>Promise.all(['library','web-builds'].map(async name=>(await readdir(join(from,name))).sort()));
  const before=await stored();
  const bad=await send(apply(),{...form(),label:'The crossing'});
  assert.equal(bad.status,409,(await bad.text()).slice(-365));
  assert.deepEqual(await stored(),before);
  assert.equal(store.library.savedRender(movie.id,movie.preview),null);
  assert.deepEqual(store.library.projectAssets(target),[]);
  assert.deepEqual(store.sceneSets.copies(p,key),[]);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  try{
    const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(11000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.request.post(origin+'/studio/sign-in',{headers:{Origin:origin},form:{key:accessKey}});
    await page.goto(origin+location);
    const picker=page.locator('.gbset-pick');
    await picker.locator('select').selectOption(target+'/'+id);
    await picker.locator('button').tap();
    const panel=page.locator('.gbset-match');
    await panel.waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    for(const [slot,name] of ['maker','envoy'].entries())await panel.locator('[name=when'+slot+']').selectOption(name);
    await panel.locator('button').tap();
    await page.waitForURL(origin+home+'/canvas?revision=*');
    const copy=new URL(page.url()).searchParams.get('revision');
    assert.deepEqual(get(id),original);
    const game=get(copy);
    const [first,second]=game.cinematic.cues;
    assert.equal(first.scene.captions.sha256,movie.captions.sha256);
    assert.equal(second.scene,undefined);
    assert.equal(store.content.gameScene(target,first.versionId).captions.sha256,movie.captions.sha256);
    assert.equal(store.library.projectAssets(target).length,2);
    for(const file of game.files.filter(f=>/\.(js|html|vtt)$/u.test(f.path))){
      const text=(await buffer(webBuilds.archiveChunks(game,file))).toString();
      for(const word of [movie.id,first.versionId,key,p,'Private cut','Private scene set','Meet.Maker','Internal track',sample])
        assert.ok(!text.includes(word),file.path+' contains '+word);
    }
    await readyForTouch(page);
    const frame=page.frameLocator('iframe.web-player');
    const dialog=frame.locator('#gb-cinematic[data-gb-event="maker"]');
    for(const skip of [true,false]){
      await frame.locator('[data-q-action=maker]').tap();
      await dialog.waitFor();
      const film=dialog.locator('video');
      await film.evaluate(v=>v.play());
      await film.evaluate(v=>new Promise((resolve,reject)=>{
        const until=performance.now()+4000;
        function check(){
          if(v.textTracks[0]?.cues?.length)resolve();
          else if(performance.now()>until)reject(new Error('Missing caption track'));
          else requestAnimationFrame(check);
        }
        check();
      }));
      if(skip)await dialog.locator('#gb-skip').tap();
      await dialog.waitFor({state:'detached'});
      assert.ok((await frame.locator('[data-q-bag]').innerText()).includes(data.maker));
      await frame.locator('[data-q-back]').tap();
    }
    await frame.locator('[data-q-action=envoy]').tap();
    await frame.locator('#gb-cinematic[data-gb-event="envoy"] #gb-skip').tap();
    assert.deepEqual(errors,[]);
    const revised=await send(home+'/revisions/'+copy+'/cinematics');
    assert.ok((await revised.text()).includes(location+'#scene-1'));
    const to=join(root,'restored'),backup=join(root,'backup');
    await backupStudio(from,backup);
    await restoreStudioBackup(backup,to);
    const recovered=openStudio(join(to,'studio.sqlite'));
    try{
      assert.equal(recovered.sceneSets.copies(p,key)[0].id,copy);
      assert.equal(recovered.content.gameScene(target,first.versionId).captions.sha256,movie.captions.sha256);
      assert.deepEqual(recovered.revisionWebBuild(target,copy).build,game);
    }finally{recovered.close();}
  }finally{await app.close();}
});

test('named exports and numbered moves use their own event types and reject a pin lost during assembly',async t=>{
  const {webBuilds,store,target,apply,send,form,get,post,p,versionId}=await playableSet(t);
  const game=(label,script)=>webBuilds.assemble([{path:'index.html',
    content:Buffer.from('<!doctype html><html><head></head><body><script>'+script+'</script></body></html>')}],
    build=>store.addRevision(target,{label,notes:'Own game',destination:'browser'},null,null,build));
  const custom=await game('Named','window.GameBrainCinematics?.play("Meet.Maker");');
  const fields={...form(custom),when0:'custom',when1:'',event0:'Meet.Maker',event1:''};
  assert.equal((await send(apply(custom),{...fields,event0:'not an event'})).status,400);
  const named=(await post(apply(custom),fields)).split('=').at(-1);
  assert.deepEqual(get(named).cinematic.cues.map(x=>x.event),['Meet.Maker']);
  const guided=await game('Guided',`get("status").textContent=play(turn,art.getElementById("scene"));
    get("action").onclick=()=>{turn++;render()};get("reset").onclick=()=>{turn=0};`);
  const moves={...form(guided),label:'Moves',when0:'',move0:'',when1:'move',move1:'7'};
  assert.equal((await send(apply(guided),{...moves,move1:'0'})).status,400);
  const mapped=(await post(apply(guided),moves)).split('=').at(-1);
  assert.deepEqual(get(mapped).cinematic.cues.map(x=>x.event),['move-7']);
  const assemble=webBuilds.assemble;
  try{
    webBuilds.assemble=(entries,keep)=>assemble(entries,build=>{
      store.library.unpin(p,versionId);
      return keep(build);
    });
    const response=await send(apply(custom),{...fields,label:'Late pin'});
    assert.equal(response.status,409);
    assert.ok(!store.cinematicGames(target).some(item=>item.label==='Late pin'));
  }finally{webBuilds.assemble=assemble;}
});

async function filmedChoice(t,real=false,span){
  const host=await project(t,real);
  const {libraryFiles,store,p,root,path,base,pin}=host;
  const source={kind:'cut',id:randomUUID(),sound:'silent',stamp:randomUUID()};
  if(real)await run('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i',
    'testsrc2=size=320x180:rate=24:duration=2','-c:v','libx264','-threads','1',join(root,'open.mp4')],{windowsHide:true});
  const bytes=real?await readFile(join(root,'open.mp4')):Buffer.from('Storage test');
  const points=Array.from({length:48},(_,i)=>i>=32?null:{x:30+i*4,y:90,confidence:.95});
  const reading={movie:bytes.toString('base64'),digest:createHash('sha256').update(bytes).digest('hex'),proof:randomUUID(),
    width:320,height:180,frames:48,fps:24,first:12,mark:31,roi:[52,24,25,25],points};
  const copy={prompt:'Flash for the ferry?',found:'The gate opens. </script><script>window.stolen=true</script>',missed:'A light flashes back.'};
  const body=JSON.stringify({proof:reading.proof,span,path:points.map((_,i)=>i===0?[95,70,'pin']:false),title:'Unsent label',copy});
  const {id}=await store.library.playable.start(libraryFiles,p,source,reading,body,()=>{});
  const open=base+'/content/details/'+id,edit=path+'?detail='+id;
  const fields={action:'save',title:'Private film title',found:pin,missed:pin};
  return {...host,id,open,edit,fields,copy};
}

test('a filmed choice exports only the playable frames and keeps the hidden correction in Studio',async t=>{
  const {send,post,edit,fields,p,store,id}=await filmedChoice(t,false,[3,15]);
  const location=await post(edit,fields);
  const files=await unpack(await send(location+'/download',{format:'film-pack'}));
  const {points}=JSON.parse(files.get('GameBrainFilm/choice.json'));
  assert.equal(points.length,48);
  assert.equal(points.filter(Boolean).length,13);
  assert.equal(points[0],null);
  assert.equal(points[2],null);
  assert.deepEqual(points[3],{x:42,y:90});
  assert.deepEqual(points[15],{x:90,y:90});
  assert.equal(points[16],null);
  const read=store.library.playable.source(p,id);
  assert.deepEqual(read.positions[0],[95,70,'pin']);
  assert.equal(read.path[0],null);
});

test('a moving detail and two selected clips stay bound to the saved private revision and export only audience data',async t=>{
  const {store,p,other,send,post,id,fields,open,edit,assetId,versionId,save}=await filmedChoice(t);
  assert.equal((await send(edit.replace(p,other))).status,404);
  assert.equal((await send(edit,fields,false)).status,401);
  assert.equal((await send(edit,{...fields,missed:'pin:earlier'})).status,409);
  assert.equal((await send(edit,{...fields,until:'9'})).status,400);
  const location=await post(edit,fields);
  assert.equal(await post(edit,fields),location);
  const key=location.split('/').at(-1);
  const book=store.sceneSets.get(p,key);
  assert.equal(book.entries[0].detail,id);
  assert.deepEqual(book.entries.map(r=>r.event),['Choice','Found','Passed']);
  assert.match(await (await send(open)).text(),/Filmed choices · 1/);
  const version=await post(location+'/edit',{...fields,title:'Another film'});
  assert.notEqual(version,location);
  assert.equal(store.sceneSets.get(p,version.split('/').at(-1)).previous,key);
  const plain=await (await save(book.entries)).json();
  assert.ok(!store.sceneSets.get(p,plain.location.split('/').at(-1)).entries[0].detail);
  assert.equal((await send(location+'/edit',{data:JSON.stringify({title:'Change',entries:book.entries})})).status,400);
  const download=()=>send(location+'/download',{format:'film-pack'});
  const files=await unpack(await download()),card=JSON.parse(files.get('GameBrainFilm/choice.json'));
  assert.deepEqual(card.points[0],{x:95,y:70});
  assert.equal(card.points[32],null);
  assert.equal(card.found.file,card.missed.file);
  assert.equal(card.opening.file,'clip-1.mp4');
  for(const [name,value] of files){
    if(/\.(mp4|webm)$/u.test(name))continue;
    assert.ok(!value.includes(p)&&!value.includes(id)&&!value.includes(key)&&!value.includes(versionId));
    assert.doesNotMatch(value.toString(),/Unsent label|Private film title|private-harbor|Private staff|Private version label|Private book|Secret ending/);
  }
  store.library.unpin(p,versionId);
  assert.equal((await download()).status,409);
  assert.equal((await send(location,{action:'play'})).status,409);
  assert.match(await (await send(location)).text(),/Missing clip/);
  store.library.pin(p,assetId,versionId);
  assert.equal((await send(location,{action:'play'})).status,200);
  assert.equal(store.sceneSets.history(p).length,2);
});

test('frame pick and pass lead to different films in Studio and the extracted offline browser player',
  {skip:!chrome||!video,timeout:85000},async t=>{
  const {chromium}=await import('playwright-core');
  const {store,p,accessKey,origin,root,send,open,edit,pin,copy,render}=await filmedChoice(t,true);
  const {take}=await render();
  const found=store.sceneSets.options(p).find(c=>c.id===take.id).source;
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const size={viewport:{width:375,height:812},hasTouch:true,isMobile:true};
  const page=await browser.newPage(size),errors=[];
  const watch=tab=>{
    tab.setDefaultTimeout(11500);
    tab.on('pageerror',e=>errors.push(e.message));
    tab.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,115))});
  };
  const fit=async tab=>assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  watch(page);
  const field=k=>page.locator('[data-film-'+k+']');
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+open);
  await page.getByRole('link',{name:'Film both endings'}).tap();
  await page.waitForURL(origin+edit);
  await field('end').nth(0).selectOption(found);
  await field('end').nth(1).selectOption(pin);
  await fit(page);
  const select=async (tab,branch,skip)=>{
    const dlg=tab.locator('dialog[open].gbc-screen');
    await dlg.waitFor();
    const by=k=>dlg.locator('[data-choice-'+k+']');
    if(branch==='found'){
      await dlg.locator('[data-dot-target]').waitFor();
      await dlg.locator('[data-dot-target]').focus();
      await tab.keyboard.press('Enter');
    }else await dlg.locator('[data-dot-pass]').tap();
    await by('end').waitFor();
    assert.equal(await by('result').textContent(),copy[branch]);
    await tab.waitForFunction(()=>document.querySelector('dialog[open] [data-choice-movie]').readyState>=2);
    const count=await by('movie').evaluate(el=>el.textTracks.length);
    assert.equal(count,branch==='found'?1:0);
    assert.ok(await dlg.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    assert.equal(await tab.evaluate(()=>!!window.stolen),false);
    await by(skip?'skip':'continue').tap();
    await dlg.waitFor({state:'hidden'});
    await fit(tab);
  };
  await field('play').tap();
  await select(page,'found',true);
  assert.match(await field('status').innerText(),/Found · Skipped/);
  await field('play').tap();
  await select(page,'missed',false);
  assert.match(await field('status').innerText(),/Passed · Reached/);
  await page.getByRole('button',{name:'Save private movie'}).tap();
  await page.waitForURL('**/content/scenes/*');
  const location=new URL(page.url()).pathname;
  await field('play').tap();
  await select(page,'found',false);
  await fit(page);
  const archive=await unpack(await send(location+'/download',{format:'film-pack'}));
  const folder=join(root,'Offline movie');
  await mkdir(join(folder,'GameBrainFilm'),{recursive:true});
  for(const [file,bytes] of archive){
    assert.ok(/^(GameBrainFilm\/)?[a-z\d-]+\.\w+$/iu.test(file));
    await writeFile(join(folder,file),bytes);
  }
  const offline=await browser.newPage({...size,offline:true,viewport:{width:320,height:740}});
  watch(offline);
  offline.on('request',r=>{if(!['file:','blob:'].includes(new URL(r.url()).protocol))errors.push(r.url().slice(0,80))});
  await offline.goto(pathToFileURL(join(folder,'index.html')).href);
  for(const branch of ['found','missed']){
    await offline.locator('#start').tap();
    assert.ok(await offline.evaluate(()=>GameBrainChoice.active&&GameBrainChoice.play()===GameBrainChoice.play()));
    await select(offline,branch,branch==='missed');
    await offline.locator('#act').tap();
    assert.match(await offline.locator('#result').innerText(),new RegExp((branch==='found'?'Found':'Passed')+' · Input received'));
  }
  await offline.locator('#start').tap();
  await offline.keyboard.press('Escape');
  await offline.waitForFunction(()=>!window.GameBrainChoice.active);
  assert.ok(await offline.locator('#act').isHidden());
  const html=await send(location+'/download',{format:'choice-html'});
  assert.equal(html.status,200);
  const source=await html.text();
  assert.doesNotMatch(source,/private-harbor|Unsent label|Private version|<script>window\.stolen|\/studio\//u);
  await writeFile(join(folder,'Offline.html'),source);
  await offline.goto(pathToFileURL(join(folder,'Offline.html')).href);
  assert.equal(await offline.locator('h1').textContent(),copy.prompt);
  await offline.locator('#start').tap();
  await select(offline,'found',true);
  await offline.locator('#act').tap();
  await offline.locator('#start').tap();
  await select(offline,'missed',false);
  assert.deepEqual(errors,[]);
});

const godot=process.env.GAMEBRAIN_TEST_GODOT;

test('Godot follows the saved motion, commits only the chosen film and returns control on both paths',
  {skip:!video||!godot,timeout:75000},async t=>{
  const {root,send,post,edit,fields,p,store,render,id,copy}=await filmedChoice(t,true);
  const {take}=await render();
  const found=store.sceneSets.options(p).find(c=>c.id===take.id).source;
  const location=await post(edit,{...fields,found});
  const files=await unpack(await send(location+'/download',{format:'godot-scenes'}));
  const dir=join(root,'One movie');
  await mkdir(join(dir,'GameBrainFilm'),{recursive:true});
  for(const [path,bytes] of files){
    assert.ok(/^(GameBrainFilm\/)?[a-z\d-]+\.\w+$/iu.test(path));
    for(const key of [p,id,'Unsent label','Private film title','private-harbor'])
      assert.ok(!bytes.includes(Buffer.from(key)),path+' · '+key);
    await writeFile(join(dir,path),bytes);
  }
  const book=JSON.parse(files.get('GameBrainFilm/events.json'));
  assert.deepEqual(book.choice.copy,copy);
  assert.deepEqual(book.choice.points[0],{x:95,y:70});
  assert.equal(book.choice.points[32],null);
  assert.deepEqual(book.events.map(r=>r.file),['clip-1.ogv','clip-2.ogv','clip-3.ogv']);
  const invoke=async args=>{
    const {stdout,stderr}=await run(godot,['--headless','--path',dir,...args],{windowsHide:true,timeout:23000});
    assert.doesNotMatch(stdout+stderr,/SCRIPT ERROR|Parse Error|ERROR:/u);
    return stdout;
  };
  await invoke(['--import']);
  await writeFile(join(dir,'check.gd'),`extends SceneTree

func _initialize() -> void:
    test_choice.call_deferred()

func press(key: int) -> void:
    var input := InputEventKey.new()
    input.pressed = true
    input.keycode = key
    root.push_input(input)
    input.pressed = false
    root.push_input(input)

func test_choice() -> void:
    var demo = load("res://Demo.tscn").instantiate()
    root.add_child(demo)
    var player = demo.film
    await process_frame
    var route = {"seen": 0}
    player.resolved.connect(func(_reason): route.seen += 1)
    create_timer(0.25).timeout.connect(func():
        assert(paused and player.ring.visible and player.current.event == "Choice")
        assert((await player.play_choice()).reason == "busy")
        press(KEY_P)
        var frame := floori(player.film.stream_position * 24.0 + 0.00001)
        var pos = player.decision.points[frame]
        var expect := Vector2(pos.x / 320.0, pos.y / 180.0)
        assert((player.ring.position + player.ring.size / 2.0).distance_to(player.film.size * expect) < 0.1)
        press(KEY_F)
        assert(paused and player.current.event == "Found" and not player.ring.visible)
        assert(not player.film.paused and route.seen == 0)
        press(KEY_S)
    )
    await demo.start()
    assert(not paused and demo.path == "found" and route.seen == 1)
    assert(demo.step.has_focus() and not demo.step.disabled)
    demo.step.pressed.emit()
    assert(demo.distance == 1)
    create_timer(1.62).timeout.connect(func():
        assert(paused and not player.ring.visible and player.current.event == "Choice")
        press(KEY_F)
        assert(player.current.event == "Choice")
    )
    await demo.start()
    assert(not paused and demo.path == "missed" and route.seen == 2 and player.current.event == "Passed")
    demo.step.pressed.emit()
    assert(demo.visited.size() == 2 and demo.distance == 1)
    create_timer(0.28).timeout.connect(func():
        press(KEY_ESCAPE)
    )
    await demo.start()
    assert(not paused and demo.distance == 1 and demo.path == "missed" and route.seen == 3)
    create_timer(0.2).timeout.connect(func():
        player.ring.pressed.emit()
        assert(player.current.event == "Found")
        player.leave.pressed.emit()
    )
    var cancel: Dictionary = await player.play_choice()
    assert(not paused and cancel.reason == "cancelled" and cancel.choice == "found")
    create_timer(0.18).timeout.connect(func():
        player.skip.pressed.emit()
        assert(player.current.event == "Passed")
        player.skip.pressed.emit()
    )
    var passed: Dictionary = await player.play_choice()
    assert(not paused and passed == {"choice": "missed", "event": "Passed", "reason": "skipped"})
    assert(await player.play("Passed") == "ended")
    player.bindings["Found"].file = "clip-12.ogv"
    assert((await player.play_choice()).reason == "error" and not paused)
    player.bindings["Found"].file = "clip-2.ogv"
    demo.start()
    assert(paused and player.interactive)
    root.remove_child(demo)
    assert(not paused and not player.playing)
    demo.free()
    print("choice-paths-ok")
    quit()
`);
  assert.match(await invoke(['--max-fps','60','--script','check.gd','--quit-after','850']),/choice-paths-ok/);
});

test('the Unreal choice carries distinct public outcomes and preserves every missing position',
  {skip:!video,timeout:65000},async t=>{
  const {edit,fields,p,id,post,send,render,store,copy}=await filmedChoice(t,true);
  const {take}=await render();
  const found=store.sceneSets.options(p).find(v=>v.id===take.id).source;
  const location=await post(edit,{...fields,found});
  const files=await unpack(await send(location+'/download',{format:'unreal-scenes'}));
  const path='project/Plugins/GameBrainFilm/';
  const folder=path+'Resources/Scenes/';
  const doc=JSON.parse(files.get(folder+'events.json'));
  assert.deepEqual(doc.events.map(v=>[v.name,v.clip]),[['Choice',1],['Found',2],['Passed',3]]);
  assert.equal(doc.events[1].lines[0].text,'Turn <east> & wait.');
  assert.deepEqual(doc.choice.copy,copy);
  assert.deepEqual([doc.choice.width,doc.choice.height,doc.choice.fps,doc.choice.points.length],[320,180,24,48]);
  assert.deepEqual(doc.choice.points[0],{x:95,y:70});
  assert.deepEqual(doc.choice.points[32],{x:-1,y:-1});
  for(const n of [1,2,3])assert.ok(files.get(folder+'clip-'+n+'.webm').includes('V_VP8'));
  assert.ok(files.get(path+'Source/GameBrainFilm/Public/GameBrainCinema.h').includes('OnChoiceReturned'));
  assert.ok(files.get('project/Config/DefaultInput.ini').includes('EnhancedPlayerInput'));
  for(const bytes of files.values())for(const value of [p,id,'private-harbor','Unsent label','Private film title'])
    assert.ok(!bytes.includes(Buffer.from(value)));
});

test('Unity C# keeps one session through both clips and releases a choice exactly once',
  {skip:!video||!process.env.GAMEBRAIN_TEST_PWSH,timeout:60000},async t=>{
  const {root,edit,fields,p,id,store,render,send,post}=await filmedChoice(t,true);
  const {take}=await render();
  const found=store.sceneSets.options(p).find(c=>c.id===take.id).source;
  const location=await post(edit,{...fields,found});
  const files=await unpack(await send(location+'/download',{format:'unity-scenes'}));
  const prefix='project/Assets/GameBrainFilm/';
  const objects=prefix+'Resources/GameBrainFilm/';
  for(const n of [1,2,3])assert.ok(files.get(objects+'clip-'+n+'.webm').includes('V_VP8'));
  for(const bytes of files.values())for(const value of [p,id,'Unsent label','private-harbor','Private film title'])
    assert.ok(!bytes.includes(Buffer.from(value)));
  for(const [name,bytes] of files){
    if(name.endsWith('.cs')||name.endsWith('/events.json'))await writeFile(join(root,name.split('/').at(-1)),bytes);
  }
  const script=`
$ErrorActionPreference='Stop'
Add-Type -Path ./FilmSession.cs
Get-ChildItem -LiteralPath . -Filter '*.cs' | ForEach-Object {
  $tree=[Microsoft.CodeAnalysis.CSharp.CSharpSyntaxTree]::ParseText([IO.File]::ReadAllText($_.FullName))
  foreach($problem in $tree.GetDiagnostics()){if($problem.Severity -eq 'Error'){throw "$($_.Name) $problem"}}
}
[GameBrain.Film.FilmCatalog]$data=Get-Content -LiteralPath ./events.json -Raw|ConvertFrom-Json
if(!$data.HasChoice -or $data.choice.fps -ne 24){throw 'catalog'}
$s=[GameBrain.Film.FilmSession]::new($data)
$replies=[Collections.Generic.List[GameBrain.Film.FilmChoiceResult]]::new()
$cb=[Action[GameBrain.Film.FilmChoiceResult]]{param($r) $replies.Add($r)}
if($s.TryBeginChoice($cb,0) -ne 'Accepted' -or !$s.Opening -or $s.Line -cne 'Flash for the ferry?'){throw 'opening'}
if($s.TryBeginChoice($cb,0) -ne 'Busy' -or $s.TryBegin('Found',$null,0) -ne 'Busy'){throw 'interrupt'}
if($s.Target(0).x -ne 95 -or $null -ne $s.Target(-1) -or $null -ne $s.Target(2)){throw 'bounds'}
if($s.Choose($true,(32/24),3) -or !$s.Opening){throw 'hidden'}
if(!$s.Choose($true,(31/24),14) -or $s.Current.name -cne 'Found' -or $s.Line -cne $data.choice.copy.found){throw 'pick'}
if($s.Choose($false,0,14) -or $s.Stalled(15,0,$false) -or $replies.Count -ne 0){throw 'premature return'}
$s.Finish('Skipped')
$s.Finish('Ended')
if($replies.Count -ne 1 -or !$replies[0].Committed -or $replies[0].Choice -cne 'found' -or $replies[0].Reason -ne 'Skipped'){throw 'skip'}
if($s.TryBeginChoice($cb,16) -ne 'Accepted' -or !$s.Choose($false,0,18)){throw 'replay'}
$s.Finish('Ended')
if(!$replies[1].Committed -or $replies[1].EventName -cne 'Passed' -or $replies[1].Choice -cne 'missed'){throw 'pass'}
if($s.TryBeginChoice($cb,20) -ne 'Accepted'){throw 'cancel start'}
$s.Finish('Cancelled')
if($replies[2].Committed -or $null -ne $replies[2].Choice){throw 'exit'}
if($s.TryBeginChoice($cb,24) -ne 'Accepted' -or !$s.Choose($true,0,25)){throw 'again'}
$s.Finish('Error')
if($replies.Count -ne 4 -or $replies[3].Committed -or $s.Interactive -or $null -ne $s.Current){throw 'error'}
$data.events[1].name='Unknown'
if($s.TryBeginChoice($cb,30) -ne 'Unavailable'){throw 'binding'}
'unity-choice-ok'
`;
  const {stdout}=await run(process.env.GAMEBRAIN_TEST_PWSH,['-NoLogo','-NoProfile','-NonInteractive','-Command',script],
    {cwd:root,windowsHide:true,timeout:16000});
  assert.ok(stdout.includes('unity-choice-ok'));
});
