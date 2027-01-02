import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cutToObject} from '../src/figure/stage-insert.mjs';
import {stageLayout,prop} from '../src/figure/stage-dressing.mjs';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {join,dirname} from 'node:path';
import {buffer} from 'node:stream/consumers';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import yauzl from 'yauzl';
import {landKind,originalLand} from '../src/landscape/plan.mjs';
import {siteFor} from '../src/figure/stage-site.mjs';
import {stageHost} from './fixtures/stage-host.mjs';
import {rubric,sceneExample} from '../src/story-lab/scene.mjs';
import {insidePage} from '../src/studio-pages.mjs';
import {serveFilmStage} from '../src/figure/stage-route.mjs';
import {stageStory,blockingFor} from '../src/figure/stage-story.mjs';
import {storyRange} from '../src/figure/inside-story.mjs';
import {stageTime,coverage,shot,plateFor,avatarFor,pieceFor} from '../src/figure/stage.mjs';
import {firstPlay} from '../src/figure/inside-rules.mjs';
import {linePin} from '../src/figure/inside-voice.mjs';
import {voiceFor} from '../src/figure/stage-voice.mjs';
import {newBeat} from '../src/figure/stage-acting.mjs';
import {waveBlob} from '../src/voice-wave.js';
import {defaultFigure} from '../src/figure/recipe.mjs';
import {previewSettings} from './fixtures/bloodshot.mjs';
import {motionTools} from '../src/bloodshot/direct.mjs';
import {wave} from '../src/bloodshot/pose-take.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {renderGlb} from '../src/cast/glb-worker.mjs';
import {encodePng} from '../src/png.mjs';
import {unpackFilm} from '../src/figure/film-media.mjs';

const godot=process.env.GAMEBRAIN_TEST_GODOT;

async function unpack(response,hidden,dir){
  assert.equal(response.status,200,response.ok?'':await response.text());
  assert.equal(response.headers.get('content-type'),'application/zip');
  assert.match(response.headers.get('cache-control'),/no-store/u);
  const zip=await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()),{strictFileNames:true});
  const files=new Map();
  try{
    for await(const entry of zip.eachEntry()){
      const name=entry.fileName;
      assert.match(name,/^(?:README\.md|godot\/(?:project\.godot|film\.json|[A-Za-z0-9-]+\.(?:gd|tscn|gdshader|gdshaderinc)|media\/item\d+\.(?:glb|wav|png)))$/u);
      assert.ok(!files.has(name));
      const data=await buffer(await promisify(zip.openReadStream.bind(zip))(entry));
      for(const text of hidden)assert.ok(!data.includes(Buffer.from(text)),name+' contains '+text);
      files.set(name,data);
      if(dir){
        const path=join(dir,name);
        await mkdir(dirname(path),{recursive:true});
        await writeFile(path,data);
      }
    }
  }finally{zip.close();}
  assert.ok(files.has('godot/Film.tscn')&&files.has('godot/Stage01.tscn'));
  return {film:JSON.parse(files.get('godot/film.json')),files};
}

async function engine(dir,script='playable-film.gd',success=/Both paths played/u){
  const home=join(dir,'godot');
  async function invoke(...args){
    const {stdout,stderr}=await promisify(execFile)(godot,['--headless','--path',home,...args],
      {timeout:30000,windowsHide:true});
    assert.doesNotMatch(stdout+stderr,/SCRIPT ERROR|Parse Error|ERROR:/u);
    return stdout;
  }
  await invoke('--import');
  await writeFile(join(home,'Check.gd'),await readFile(new URL('fixtures/'+script,import.meta.url)));
  assert.match(await invoke('--script','Check.gd','--quit-after','950'),success);
}

test('a captured player keeps movement through the cut in signed-in, offline and Godot editions',
  {skip:!previewSettings.executable,timeout:100000},async t=>{
  const {s,p,base,send,tmp,cookie,builds}=await stageHost(t,tmp=>motionTools({...previewSettings,
    scratchRoot:join(tmp,'scratch'),libraryFiles:createLibraryFiles({storageDirectory:join(tmp,'library')})}));
  const {origin}=new URL(base);
  const post=(path,fields)=>fetch(base+path,{method:'POST',headers:{origin,cookie},redirect:'manual',
    body:new URLSearchParams(fields)});
  const capture='/content/motion/perform';
  const fields={take:JSON.stringify(wave()),style:'steady'};
  const fit=await(await post(capture,fields)).json();
  const {versionId:performance}=await(await post(capture,{...fields,keep:fit.digest,title:'Secret signal'})).json();
  const pin='/actors/practice/game/film';
  assert.equal((await post(pin,{performance,moves:'maybe'})).status,400);
  const single=await post(pin,{performance});
  const result=await post(pin,{performance,moves:'six'});
  assert.equal(result.status,303);
  const version=r=>new URL(r.headers.get('location'),origin).searchParams.get('gesture');
  const player=version(result);
  assert.notEqual(version(single),player);
  assert.equal(s.filmStage.hasControls(p,version(single)),false);
  assert.equal(s.filmStage.hasControls(p,player),true);
  assert.equal(version(await post(pin,{performance,moves:'six'})),player);
  assert.equal(s.library.projectAssets(p).length,3);
  const config=html=>JSON.parse(html.match(/data-film-stage="([^"]+)"/u)[1].replaceAll('&quot;','"'));
  const page=await(await send(origin+result.headers.get('location'))).text();
  assert.ok(page.includes('value="'+player+'" data-player-clips'));
  const {plan}=config(page);
  assert.equal(plan.a.avatar.motion,5);
  assert.deepEqual(plan.shots,[{...shot('stage',72),size:'room'}]);
  plan.set='nightcourt';
  plan.dressing=[...stageLayout('grove'),prop('chair',152,-146,'red')];
  plan.dressing[10]={...plan.dressing[10],x:-165,z:-160,role:'left',response:'detail'};
  plan.dressing[12].role='right';
  plan.dressing.push({...prop('crate',-118,-14),role:'block',response:'left'},
    {...prop('clock',238,-220),response:'control'},{...prop('door',-63,-322),response:'right'},
    {...prop('books',217,-340),response:'film',cue:{at:12,span:12}},
    {...prop('barrier',-460,-320),response:'film',cue:{at:12,span:12}},
    {...prop('window',460,-320),response:'film',cue:{at:12,span:24}});
  const opening=firstPlay(plan);
  const insert={...shot('detail',12),size:'full',lens:32,target:[1520,486,-1460,524,972,528]};
  plan.shots=cutToObject(plan.shots,0,insert,24,12).shots;
  assert.deepEqual(firstPlay(plan),opening);
  const {take,id}=s.filmStage.firstScene(p,null,{id:randomUUID(),partner:null,plan});
  const url=base+'/actors/'+take+'/stage/'+id+'/inside';
  s.library.unpin(p,performance);
  const edit=await(await send(url)).text();
  assert.match(edit,/&quot;controls&quot;/u);
  const request={request:randomUUID(),label:'Private sequence',settings:firstPlay(plan)};
  assert.equal((await send(url,request)).status,400);
  const revision=await send(url,{...request,include:true});
  assert.equal(revision.status,201,revision.ok?'':await revision.text());
  const saved=(await revision.json()).id;
  const file=join(builds,s.revisionWebBuild(p,saved).build.id,'index.html');
  const data=await readFile(file);
  const hidden=[take,id,p,player,performance,'Secret signal','Private sequence','gamebrainStride'];
  for(const item of hidden)assert.ok(!data.includes(Buffer.from(item)));
  const {film,files}=await unpack(await send(url+'?godot='+saved),hidden,tmp);
  const set=files.get('godot/Stage01.tscn').toString();
  assert.deepEqual(unpackFilm(data,false).packets[0].scene.plan.dressing,plan.dressing);
  assert.deepEqual(film.scenes[0].plan.dressing,plan.dressing);
  assert.deepEqual(unpackFilm(data,false).packets[0].scene.plan.shots[1].target,plan.shots[1].target);
  assert.equal(film.scenes[0].camera[24][0],1.52);
  assert.deepEqual(film.scenes[0].floor.routes.left.to,[-2,-.8]);
  assert.deepEqual(film.scenes[0].floor.routes.right.to,[2,-.7]);
  assert.deepEqual(film.scenes[0].camera[23],film.scenes[0].camera[36]);
  assert.equal(film.scenes[0].night.lanterns.length,2);
  assert.equal(set.match(/type="OmniLight3D"/gu)?.length,2);
  const actor=film.scenes[0].cast[0];
  assert.equal(actor.motion,'Take5');
  assert.deepEqual(actor.clips.greet,{action:5,seconds:3});
  assert.ok(actor.clips.walk.stride>0&&actor.clips.walk.stride<2);
  assert.equal(actor.clips.walk.action,2);
  assert.equal(actor.clips.guard.action,6);
  await t.test('Godot walks after watching and after skipping, then plays each reaction',
    {skip:!godot},()=>engine(tmp,'gesture-film.gd'));
});

test('a rotated film location places snowfall around the actors in the same wind field',async t=>{
  const {s,p,tmp,base,send}=await stageHost(t);
  const place=s.landscapes.save(p,{id:randomUUID(),previous:null,copied:null,workflow:null,title:'Private ridge',
    sources:[],data:{kind:landKind,land:{...originalLand,weather:'flurry',bearing:'west'},surface:'alpine',
      frame:{clock:4,tilt:14,turn:-18,distance:225}}});
  const site={...siteFor(s.landscapes.open(p,place.id)),point:'shore',bearing:150};
  const plan={...coverage(true),set:'location',site,
    shots:[{...shot('a',9),section:1},{...shot('stage',8),section:1},shot('b',10)]};
  const film=s.filmStage.firstScene(p,null,{id:randomUUID(),partner:'stand-in',plan});
  const url=base+'/actors/'+film.take+'/stage/'+film.id+'/inside';
  const result=await send(url,{request:randomUUID(),settings:firstPlay(plan),label:'Private snow',include:true});
  assert.equal(result.status,201);
  const {id}=await result.json();
  const pack=await unpack(await send(url+'?godot='+id),[p,film.id,place.id,'Private snow','Private ridge'],tmp);
  const {weather}=pack.film.scenes[0];
  assert.deepEqual(weather.snow,[.16,.48,.19]);
  assert.equal(weather.bearing,150);
  assert.ok(Number.isFinite(weather.height));
  assert.ok(pack.files.has('godot/Snow.gdshader'));
  await t.test('snow pauses with the picture and resumes over a shot change',{skip:!godot},
    ()=>engine(tmp,'snow-film.gd',/Snow followed the cut/u));
});

test('a saved scene and film produce editable, private Godot projects with voiced visits and reversible branches',
  {skip:!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:120000},async t=>{
  const {s,p,other,base,tmp,builds,libraryFiles,send}=await stageHost(t);
  async function pin(filename,bytes){
    const [row]=await libraryFiles.retainGeneratedSet([{filename,bytes}],([file])=>[
      s.library.save(null,{title:'Secret title',label:'Private take',rights:'Generated test'},file)]);
    s.library.pin(p,row.assetId,row.versionId);
    return row.versionId;
  }
  async function save(url,value){
    const response=await send(url,{request:randomUUID(),label:'Secret revision '+randomUUID(),include:true,...value});
    assert.equal(response.status,201,response.ok?'':await response.text());
    return (await response.json()).id;
  }
  const pcm=Int16Array.from({length:72000},(_,j)=>j<10000?(j*97%12345)-6172:0);
  const speech=await pin('secret.wav',Buffer.from(await waveBlob(pcm,48000).arrayBuffer()));
  const place=s.landscapes.save(p,{id:randomUUID(),previous:null,copied:null,workflow:null,title:'Private location',
    sources:[],data:{kind:landKind,land:{...originalLand,weather:'storm'},surface:'autumn',
      frame:{clock:13,tilt:14,turn:-18,distance:225}}});
  const site={...siteFor(s.landscapes.open(p,place.id)),point:'shore',bearing:150};
  const plan={...coverage(true),title:'Private stage',set:'location',site,shots:[{...shot('stage',9),endLens:90},shot('a',9),shot('b',10)]};
  plan.a.glance={point:[2400,550,-1650],at:6,span:12};
  plan.sound={a:{...voiceFor(speech),beat:{...newBeat(),speaker:'lean',listener:'nod',listenerFace:'grin',span:40}}};
  const take=s.actors.save(p,{id:randomUUID(),previous:null,workflow:null,design:null,
    data:{...defaultFigure,name:'Private character',motion:'still',poses:{still:{frames:96,keys:[
      [0,'smooth',...Array(15).fill(0)],
      [8,'smooth',...Array(11).fill(0),20,90,-40,50],
      [20,'smooth',...Array(15).fill(0)]
    ]}}}}).id;
  const {id}=s.filmStage.firstScene(p,take,{id:randomUUID(),partner:'stand-in',plan});
  const url=base+'/actors/'+take+'/stage/'+id+'/inside';
  const settings={...firstPlay(plan),slot:'b',name:'A </script> [1,2] "visitor"',talk:{
    name:'Ari',greeting:'I remember you.',choice:'I will return.',fallback:'Not today.',return:'It is yours.',gate:'right'}};
  const lines=Object.fromEntries(['greeting','choice'].map(k=>[k,linePin(settings,k,speech)]));
  const first=await save(url,{settings,lines,includeLines:true});
  const offer=url+'?godot='+first;
  assert.equal((await fetch(offer,{redirect:'manual'})).status,303);
  assert.equal((await send(offer.replace(p,other))).status,404);
  assert.equal((await send(offer+'&godot='+first)).status,404);
  assert.equal((await send(offer,{})).status,404);
  assert.ok((await (await send(url+'?revision='+first)).text()).includes('?godot='+first));
  const hidden=[p,id,place.id,'Private location',first,take,speech,'Secret title','Private stage','Secret revision','secret.wav'];
  const single=await unpack(await send(offer),hidden);
  assert.deepEqual(single.film.targets,[[-1,-1]]);
  const start=single.film.scenes[0];
  assert.equal(start.camera.length,28);
  const focal=i=>10.125/Math.tan(start.camera[i][7]*Math.PI/360);
  assert.deepEqual([0,4,8].map(i=>Math.round(focal(i))),[40,65,90]);
  assert.deepEqual(start.settings,settings);
  assert.equal(start.cast[1].samples.length,28);
  assert.deepEqual(start.cast.map(v=>v.motion),['Dialogue','Dialogue']);
  assert.equal(start.plan.acting.b[0].peak,14);
  assert.deepEqual(start.plan.a.glance,plan.a.glance);
  assert.ok(start.cast[0].mark>70);
  assert.ok(!start.plan.sound);
  assert.notEqual(start.cast[0].file,start.cast[1].file);
  const wav=single.files.get('godot/'+start.files['say-greeting']);
  assert.equal(wav.readUInt32LE(24),48000);
  assert.equal(wav.readUInt32LE(40),wav.length-44);

  const image=await pin('secret.png',encodePng(16,8,Buffer.alloc((16*3+1)*8)));
  const glb=await pin('secret.glb',await renderGlb({figure:defaultFigure,game:true}));
  const reverse={...coverage(false),set:'photo',plate:plateFor(image),piece:pieceFor(glb)};
  reverse.plate.front=[[[1300,9800],[1600,4800],[4400,4800],[4400,6200],[9000,6200],[9600,9500]]];
  reverse.a.avatar={...avatarFor(glb),motion:2};
  const end=s.filmStage.save(p,take,{id:randomUUID(),plan:reverse,partner:null});
  const later={...firstPlay(reverse),question:'Keep going?'};
  later.left.first=later.left.last=-1;
  const second=await save(url.replace(id,end),{settings:later});
  const route=base+'/branching-film';
  const movie=await save(route,{title:'Two scenes',rows:[
    {id:first,left:second,right:second},{id:second,left:null,right:null}],
    memories:[{from:first,target:second,side:'returned',question:'You came back.',left:'The letter arrives.',right:''}]});
  assert.ok((await (await send(route+'?revision='+movie)).text()).includes('?godot='+movie));
  for(const link of [url+'?godot='+movie,url+'?godot='+second,route+'?godot='+first,route+'?godot=bad'])
    assert.equal((await send(link)).status,404);
  const {files,film}=await unpack(await send(route+'?godot='+movie),
    [...hidden,end,image,glb,second,movie,'secret.glb','secret.png'],tmp);
  assert.equal(film.format,'gamebrain.playable-film.v1');
  assert.deepEqual(film.targets,[[1,1],[-1,-1]]);
  assert.deepEqual(film.scenes[0],start);
  assert.equal(film.scenes[1].cast[0].file,film.scenes[1].prop.file);
  assert.ok(files.has('godot/Stage02.tscn'));
  assert.deepEqual(film.scenes[1].plan.plate.front,reverse.plate.front);
  await t.test('Godot imports the real download and plays both paths',{skip:!godot},()=>engine(tmp));

  const {build}=s.revisionWebBuild(p,movie);
  const path=join(builds,build.id,'index.html');
  const bytes=await readFile(path);
  assert.throws(()=>unpackFilm(bytes,false));
  bytes[600]^=1;
  await writeFile(path,bytes);
  assert.equal((await send(route+'?godot='+movie)).status,409);
});

function reviewedPerformance(s,p,base,scene){
  const id=randomUUID(),review=randomUUID(),decision=id+'.'+review;
  const answers=Object.fromEntries(Object.keys(rubric).map(k=>[k,'holds']));
  s.storyLab.save(p,{id,scene,parent:null,fact:null});
  s.storyLab.review(p,id,{id:review,prior:null,decision:'approve',answers,note:scene.secret});
  const {cues}=stageStory(s.storyLab,p,decision);
  const plan=blockingFor({cues}),settings=firstPlay(plan),range=storyRange(cues,stageTime(plan));
  settings.at=scene.handoff-1;
  settings.name=scene.title;
  for(const side of ['left','right'])Object.assign(settings[side],range,{label:scene[side],reply:scene[side+'Reply']});
  const saved=s.filmStage.saveDirection(p,null,{id:randomUUID(),plan,partner:null,choice:{id:randomUUID(),decision,settings}});
  const url=base+'/actors/'+saved.take+'/stage/'+saved.id+'/inside';
  const revoke=()=>s.storyLab.review(p,id,{id:randomUUID(),prior:review,decision:'revise',answers,note:scene.secret});
  return {id,review,decision,settings,saved,url,revoke};
}

test('a reviewed scene travels as audience captions only after consent, through HTML and an editable Godot download',
  {timeout:90000},async t=>{
  const {s,p,base,tmp,launch,send,cookie}=await stageHost(t);
  const secret='Only the writer can know this detail';
  const scene={...sceneExample,prose:secret,secret,opening:'The door </script> opens.',reveal:8,handoff:24,reaction:15,payoff:15};
  const {id,review,decision,settings,saved,url,revoke}=reviewedPerformance(s,p,base,scene);
  const body={label:'First decision',settings,request:randomUUID()};
  const pageFor=async id=>Buffer.from(await (await send(base+'/revisions/'+id+'/play/export?format=html')).arrayBuffer());
  const no=await send(url,body);
  assert.equal(no.status,201);
  const plain=(await no.json()).id;
  assert.ok(!(await pageFor(plain)).includes(scene.reminder));
  const captions={source:'rehearsal.'+saved.rehearsal,decision};
  const entry={...body,includeCaptions:true,captions};
  assert.equal((await send(url,entry)).status,409);
  const yes={...entry,label:'Decision with captions',request:randomUUID()};
  for(const edit of [{includeCaptions:false},{captions:{source:plain,decision}},
    {captions:{...captions,decision:id+'.'+randomUUID()}},{settings:{...settings,at:22}},
    {settings:{...settings,left:{...settings.left,reply:'Changed.'}}}]){
    const res=await send(url,{...yes,...edit});
    assert.ok(res.status>=400&&res.status<500);
  }
  const included=await send(url,yes);
  assert.equal(included.status,201,included.ok?'':await included.text());
  const revision=(await included.json()).id;
  assert.equal((await (await send(url,yes)).json()).id,revision);
  const rehearsalOnly=await serveFilmStage([null,p,saved.take,saved.id,true],{
    request:{method:'GET'},response:{getHeader:()=>'',setHeader(){}},store:s,insidePage,
    query:new URLSearchParams({revision}),page:(_,html)=>html});
  assert.ok(rehearsalOnly.includes(scene.reminder)&&!rehearsalOnly.includes('data-ip-build'));
  const draft={id:randomUUID(),parent:null,fromRevision:revision,settings,note:'',department:'film'};
  assert.equal((await send(url+'?rehearsal=save',draft)).status,201);
  assert.equal(s.filmStage.rehearsals.open(p,saved.id,draft.id).decision,decision);
  assert.equal((await send(url+'?rehearsal=save',{...draft,id:randomUUID(),fromRevision:plain})).status,409);
  const bytes=await pageFor(revision);
  const hidden=[secret,scene.leftValue,scene.rightValue,id,p,review,revision,saved.id,saved.rehearsal,yes.request];
  for(const item of hidden)assert.ok(!bytes.includes(item),item);
  const track=unpackFilm(bytes,false).packets[0].scene.cues;
  assert.equal(track.reminder,scene.reminder);
  assert.equal(track.opening,scene.opening);
  const {film}=await unpack(await send(url+'?godot='+revision),hidden,tmp);
  assert.deepEqual(film.scenes[0].cues,track);
  await t.test('Godot keeps the cue at reveal and changes each ending on its authored frame',
    {skip:!godot},()=>engine(tmp,'story-film.gd'));
  await t.test('the creator can choose captions, then take the saved player offline and skip into the second path',
    {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async()=>{
    const app=await launch(),origin=new URL(base).origin;
    const page=await app.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
    const [name,value]=cookie.split('=');
    await page.context().addCookies([{name,value,url:origin}]);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(15000);
    await page.goto(url+'?rehearsal='+saved.rehearsal);
    await page.locator('[data-ip-editor][data-ip-mode=ready]').waitFor();
    await page.locator('[data-ip-prepare]').tap();
    const include=page.locator('[name=includeCaptions]');
    assert.ok(!await include.isChecked());
    await page.locator('.ip-captions summary').tap();
    assert.ok((await page.locator('.ip-captions').innerText()).includes(scene.rightLater));
    await include.check();
    await page.locator('[data-ip-build] [name=label]').fill('For a private screening');
    await page.locator('[data-ip-build] button').tap();
    await page.locator('[data-ip-download]').waitFor();
    const chosen=new URL(page.url()).searchParams.get('revision');
    assert.ok(chosen&&chosen!==revision);
    const file=join(tmp,'Act it out.html');
    await writeFile(file,await pageFor(chosen));
    await page.context().setOffline(true);
    await page.goto(pathToFileURL(file).href);
    const el=k=>page.locator('[data-ip-'+k+']');
    await el('skip').tap();
    assert.equal(await el('caption').innerText(),scene.reminder);
    await el('right').tap();
    await page.waitForFunction(()=>!document.querySelector('[data-ip-choose]').disabled);
    await el('choose').tap();
    await page.locator('[data-ip-mode=done]').waitFor();
    assert.equal(await el('caption').innerText(),scene.rightLater);
    assert.deepEqual(errors,[]);
    await page.close();
  });
  revoke();
  assert.equal((await send(url,{...yes,label:'Withdrawn',request:randomUUID()})).status,409);
  assert.ok((await pageFor(revision)).equals(bytes));
});

test('keep captions for selected scenes only and refuse a mismatched remembered result', {timeout:75000},async t=>{
  const {s,p,other,base,tmp,launch,send,cookie}=await stageHost(t);
  const secret='Notes outside the film.';
  async function stage(name){
    const scene={...sceneExample,prose:secret,secret,title:name,clue:name+' · behind the glass.',
      leftLater:name+' · lights return.',rightLater:name+' · the gate opens.',reveal:6,handoff:14,reaction:12,payoff:12};
    const {url,decision,saved,settings,revoke}=reviewedPerformance(s,p,base,scene);
    const result=await send(url,{label:'Private '+name,settings,request:randomUUID(),includeCaptions:true,
      captions:{source:'rehearsal.'+saved.rehearsal,decision}});
    assert.equal(result.status,201,result.ok?'':await result.text());
    return {revision:(await result.json()).id,scene,revoke};
  }
  const a=await stage('North reef'),b=await stage('South reef');
  const url=base+'/branching-film';
  const peek=target=>send(target+'?captions='+a.revision);
  assert.equal((await peek(url.replace(p,other))).status,404);
  const preview=await (await peek(url)).json();
  assert.equal(preview.leftLater,a.scene.leftLater);
  assert.ok(!JSON.stringify(preview).includes(secret));
  const rows=[{id:a.revision,left:b.revision,right:b.revision},{id:b.revision,left:null,right:null}];
  const rule={from:a.revision,target:b.revision,side:'left',question:'Do you trust the second light?',left:'',right:''};
  const body={request:randomUUID(),title:'The signal',label:'Two paths',rows,memories:[rule],captionScenes:[b.revision]};
  for(const captionScenes of [false,[a.revision,a.revision],[randomUUID()]])
    assert.equal((await send(url,{...body,captionScenes})).status,400);
  assert.equal((await send(url,{...body,memories:[{...rule,left:'Change the signal.'}]})).status,409);
  const res=await send(url,body);
  assert.equal(res.status,201,res.ok?'':await res.text());
  const {id}=await res.json();
  assert.equal((await (await send(url,body)).json()).id,id);
  assert.equal((await send(url,{...body,captionScenes:[]})).status,409);
  const {film}=await unpack(await send(url+'?godot='+id),[secret,a.scene.clue,b.scene.leftValue,a.revision,b.revision,p,id]);
  assert.ok(!film.scenes[0].cues);
  assert.equal(film.scenes[1].cues.leftLater,b.scene.leftLater);
  await t.test('trace a captioned choice at phone width, revise the memory and play the result offline',
    {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async()=>{
    const app=await launch(),origin=new URL(base).origin;
    const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
    const [name,value]=cookie.split('=');
    await page.context().addCookies([{name,value,url:origin}]);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(15000);
    await page.goto(url+'?revision='+id);
    const el=k=>page.locator('[data-bf-'+k+']');
    await page.locator('[data-bf-layout]:not([inert])').waitFor();
    assert.ok(!(await page.content()).includes(b.scene.leftLater));
    await el('picks').locator('summary').last().tap();
    const track=el('track="'+b.revision+'"');
    await track.waitFor();
    assert.ok(!await track.isChecked());
    await track.check();
    await el('choose=left').tap();
    assert.ok((await el('rehearse').innerText()).includes(b.scene.clue));
    await el('choose=right').tap();
    assert.ok((await el('rehearse').innerText()).includes(b.scene.rightLater));
    const line=el('line=right');
    await line.evaluate(n=>n.closest('details').open=true);
    await line.fill('Other answer.');
    assert.ok(await el('save').locator('button').isDisabled());
    assert.ok(await track.isChecked());
    await line.fill(b.scene.rightReply);
    assert.ok(await el('save').locator('button').isEnabled());
    await line.fill('');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await el('picks').locator('summary').first().tap();
    await el('track="'+a.revision+'"').check();
    await el('save').locator('[name=label]').fill('Two captions');
    await el('save').locator('button').tap();
    await page.waitForURL(value=>value.searchParams.has('revision')&&value.searchParams.get('revision')!==id);
    const saved=new URL(page.url()).searchParams.get('revision');
    const asset=await send(base+'/revisions/'+saved+'/play/export?format=html');
    const file=join(tmp,'Two captions.html');
    await writeFile(file,Buffer.from(await asset.arrayBuffer()));
    await page.context().setOffline(true);
    await page.goto(pathToFileURL(file).href);
    const pick=k=>page.locator('[data-ip-'+k+']');
    await pick('skip').tap();
    assert.equal(await pick('clue').innerText(),a.scene.clue);
    await pick('left').tap();
    await page.waitForFunction(()=>!document.querySelector('[data-ip-choose]').disabled);
    await pick('choose').tap();
    await pick('next').waitFor();
    assert.equal(await pick('caption').innerText(),a.scene.leftLater);
    await pick('next').tap();
    await page.waitForFunction(()=>document.querySelector('[data-ip-mode=move]'));
    assert.equal(await pick('clue').innerText(),b.scene.clue);
    assert.equal(await pick('question').innerText(),rule.question);
    assert.deepEqual(errors,[]);
    await page.close();
  });
  b.revoke();
  assert.equal((await send(url+'?captions='+b.revision)).status,409);
  assert.equal((await send(url,{...body,request:randomUUID(),label:'Revoked'})).status,409);
  assert.equal((await send(url,{...body,captionScenes:[],request:randomUUID(),label:'No captions'})).status,201);
});
