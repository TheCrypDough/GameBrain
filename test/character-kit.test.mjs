import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {readFile,mkdir,writeFile,rm,mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import yauzl from 'yauzl';
import {createStudioServer} from '../src/studio-server.mjs';
import {DatabaseSync} from 'node:sqlite';
import {createWebBuilds} from '../src/web-build.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import {dialogueGraph} from '../src/workspace/dialogue.mjs';
import {kitDocuments} from '../src/workspace/dialogue-export.mjs';

import {visitState,waypoint} from '../src/figure/game-visit.mjs';
import {defaultFigure} from '../src/figure/recipe.mjs';
import {start,movement,radius,islands} from '../src/figure/game-motion.mjs';
const run=promisify(execFile);
const fields={
  name:'Rae <b>& "Tide"</b>',persona:'Unpublished motive',canon:'Private secret',
  greeting:'Where is the lighthouse?',fallback:'The tide is turning.',
  choice:'I lit the lamp.',return:'You lit the lamp. The boats came home.',
  trigger:'Private entrance cue',reaction:'Private prop',interrupt:'Private blocking',
  remember:'Private memory',forget:'Private boundary',offline:'Private advice'
};
const card={kind:'characters',fields};
const graph=dialogueGraph(card);
const multiline={...fields,return:'You lit the lamp.\n \t \n\nThe boats came home.'};
function make(s){
  const p=s.createProject({title:'In development',creator:'Private creator',media:'game',description:'Private about'});
  const {lead,jobs,goal,test}=workflows.get('characters');
  const {id}=s.workflows.save(p,{plan:{key:'characters',brief:'Private brief',lead,jobs,goal,test},request:randomUUID(),parent:null});
  const output=s.workflowOutputs.save(p,id,{request:randomUUID(),previous:0,sources:{},fields:multiline});
  return {p,path:'/studio/projects/'+p+'/workspace/'+id+'/output/'+output};
}
async function folder(t){
  const root=await mkdtemp(join(tmpdir(),'gamebrain-conversation-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  return root;
}
async function unpack(root,files){
  for(const [name,data] of Object.entries(files)){
    assert.match(name,/^[\w-]+(?:\/[\w-]+)?\.[\w]+$/u);
    const dst=join(root,name);
    await mkdir(dirname(dst),{recursive:true});
    await writeFile(dst,data);
  }
}
function check(item){
  const known=new Map(item.nodes.map(node=>[node.id,node]));
  const seen=new Set([item.start]);
  for(const id of seen){
    const node=known.get(id);
    assert.ok(node);
    assert.ok(node.options.length);
    assert.equal(node.options.length,new Set(node.options.map(o=>o.id)).size);
    for(const option of node.options)seen.add(option.to);
  }
  assert.equal(seen.size,item.nodes.length);
}

test('a choice requires its own changed line and the kit carries just the playable graph and runtime',async()=>{
  check(graph);
  for(const key of ['choice','return']){
    const plain=dialogueGraph({...card,fields:{...fields,[key]:''}});
    check(plain);
    assert.ok(!plain.nodes.some(n=>n.memory));
    assert.doesNotMatch(JSON.stringify(plain),/lit the lamp/);
  }
  assert.throws(()=>dialogueGraph({kind:'board'}),{status:404});
  const docs=await kitDocuments(card);
  assert.deepEqual(JSON.parse(docs['godot/dialogue.json']),graph);
  for(const value of Object.values(docs))assert.doesNotMatch(value,/Unpublished motive|Private |\/studio\//u);
  assert.match(docs['index.html'],/&lt;b&gt;&amp;/u);
  assert.doesNotMatch(docs['index.html'],/<b>&/u);
});

const chromiumPath=process.env.GAMEBRAIN_TEST_CHROMIUM;

test('a remembered choice brings a companion back, following until asked to wait',()=>{
  const player=start(),clips=movement(defaultFigure);
  const meeting=visitState({graph,after:'follow',figure:defaultFigure},player);
  const {action,status,guest,distance}=meeting;
  const walk=(dx=0,dz=0,frames=180)=>{
    for(let i=0;i<frames;i++){
      meeting.update(dx,dz,false,1/60,clips);
      assert.ok(distance()>=.82);
      for(const actor of [player,guest])for(const [x,z] of islands)
        assert.ok(Math.hypot(actor.x-x,actor.z-z)>=radius-.000001);
    }
  };
  action('talk');
  assert.equal(status().line,fields.greeting);
  action('ask');assert.equal(status().line,fields.fallback);
  action('choose');assert.ok(status().remembered);
  action('leave');walk();
  assert.equal(status().text,'Away');assert.ok(distance()>2.5);
  action('return');walk();
  assert.equal(status().line,fields.return);
  assert.ok(status().following);
  const x=guest.x;
  walk(1,0,120);walk();
  assert.ok(guest.x>x+.1&&distance()<1.95);
  action('wait');
  const stop=guest.x;
  walk(-1,-1,240);
  assert.equal(guest.x,stop);
  assert.equal(status().text,'Away');
  action('forget');walk(0,0,800);
  assert.equal(status().line,fields.greeting);
  assert.ok(!status().remembered&&!status().following);
  assert.equal(player.marked,0);
  assert.notDeepEqual(waypoint({x:1,z:1.6},{x:6,z:1.6}),{x:6,z:1.6});
});

test('visit gestures and offline interruptions use the saved graph without inventing replies',()=>{
  for(const after of ['jump','guard','greet']){
    const player=start(),clips=movement(defaultFigure);
    const {action,status,update,guest}=visitState({graph,after,figure:defaultFigure},player);
    action('talk');action('interrupt');action('resume');action('choose');
    action('leave');action('cancel');action('offline');
    assert.equal(status().line,fields.fallback);assert.ok(status().remembered);
    action('reconnect');assert.equal(guest.motion,after);assert.equal(status().line,fields.return);
    for(let i=0;i<180;i++)update(1,0,true,1/60,clips);
    assert.equal(status().text,'Away');
  }
  const simple=dialogueGraph({...card,fields:{...fields,choice:'',return:''}});
  const visit=visitState({graph:simple,after:'follow',figure:defaultFigure},start());
  visit.action('talk');visit.action('choose');
  assert.equal(visit.status().line,fields.greeting);
  assert.ok(!visit.status().remembered);
});

test('the errand must be completed before the return, or explicitly abandoned',()=>{
  for(const step of [1/15,1/60]){
    const player=start(),clips=movement(defaultFigure);
    const {action,status,guest,update}=visitState({graph,after:'jump',task:'two',approach:'auto',hello:'guard',
      refusal:'still',figure:defaultFigure},player);
    assert.equal(status().line,fields.greeting);assert.equal(guest.motion,'guard');
    action('ask');assert.equal(guest.motion,'still');
    action('choose');action('leave');action('return');
    assert.equal(status().text,'Beacon 1 of 2');
    const approach=id=>{
      action(id);
      for(let i=0;i<14/step&&status().options[0].id==='cancel';i++)update(0,0,false,step,clips);
    };
    assert.deepEqual(status().options.map(r=>r.id),['beacon','forget']);
    const first=player.visitTarget;
    approach('beacon');
    assert.equal(status().text,'Beacon 2 of 2');
    assert.notDeepEqual(first,player.visitTarget);
    approach('beacon');
    assert.equal(player.visitTarget,null);
    assert.equal(status().notice,'Promise kept.');
    approach('return');
    assert.equal(status().line,fields.return);assert.equal(guest.motion,'jump');
    action('leave');action('cancel');
    assert.equal(status().options[0].id,'return');
    approach('forget');action('choose');action('leave');
    assert.ok(player.visitTarget);
    approach('forget');assert.equal(player.visitTarget,null);
    assert.equal(status().line,fields.greeting);
  }
});

test('the character clears memory and stops following on the chosen boundary only',()=>{
  for(const [forget,actionName] of [['interrupt','interrupt'],['offline','offline'],['once','leave']]){
    const {action,status}=visitState({graph,after:'follow',forget,figure:defaultFigure},start());
    action('talk');action('choose');action('leave');action('cancel');
    assert.ok(status().remembered);
    action('return');assert.ok(status().following);
    action(actionName);action('cancel');
    assert.ok(status().notice&&!status().remembered&&!status().following);
    action(({interrupt:'resume',offline:'reconnect',once:'return'})[forget]);
    assert.equal(status().line,fields.greeting);
  }
});

test('save private visits, review the exact game on Canvas and recover after a move',
  {skip:!chromiumPath,timeout:60000},async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'gb-meet-'));
  const dir=join(tmp,'home'),archive=join(tmp,'archive'),to=join(tmp,'restore');
  const dbPath=join(dir,'studio.sqlite'),storageDirectory=join(dir,'web-builds');
  await mkdir(dir);
  let s,server,browser;
  const close=async()=>{
    if(browser){await browser.close();browser=null;}
    if(server){server.closeAllConnections();server.close();server=null;}
    if(s){s.close();s=null;}
  };
  t.after(async()=>{try{await close();}finally{await rm(tmp,{recursive:true,force:true,maxRetries:4});}});
  openStudio(dbPath).close();
  const prior=new DatabaseSync(dbPath);
  prior.exec('DROP TABLE character_visit; PRAGMA user_version=201;');
  prior.close();
  const webBuilds=createWebBuilds({storageDirectory}),key=randomUUID();
  s=openStudio(dbPath);
  const {p,path}=make(s),q=make(s);
  const [workflow,,output]=path.split('/workspace/')[1].split('/');
  const actor=s.actors.save(p,{id:randomUUID(),data:{...defaultFigure,name:'Private costume',fabric:'#efcd98'},
    design:null,previous:null,workflow:null});
  server=createStudioServer({store:s,accessKey:key,webBuilds,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const [name,value]=cookie.split('=');
  const {chromium}=await import('playwright-core');
  browser=await chromium.launch({executablePath:chromiumPath,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(12000);
  await page.context().addCookies([{name,value,url:origin}]);
  const url=origin+path+'/meet';
  await page.goto(url);
  await page.selectOption('[name=guest]',actor.id);await page.selectOption('[name=task]','one');
  await page.locator('[data-visit-save]').tap();
  await page.waitForURL(u=>u.searchParams.has('version'));
  const first=page.url(),id=new URL(first).searchParams.get('version');
  const saved=s.visits.open(p,id);
  assert.equal(saved.spec.figure.fabric,actor.data.fabric);
  assert.equal(saved.spec.task,'one');
  assert.equal(s.visits.save(p,workflow,output,saved.selection),id);
  assert.throws(()=>s.visits.open(q.p,id),{status:404});
  assert.throws(()=>s.visits.save(p,workflow,output,{...saved.selection,task:'custom'}),{status:400});
  const get=path=>fetch(path,{headers:{cookie}});
  assert.equal((await get(first+'&task=two')).status,400);
  assert.equal((await get(first.replace(path,q.path))).status,404);
  await page.selectOption('[name=task]','two');
  await page.locator('[data-visit-save]').tap();
  await page.waitForURL(u=>u.href!==first&&u.searchParams.has('version'));
  assert.equal(s.visits.page(p,output).rows.length,2);
  await page.locator('.ag-versions summary').tap();
  await page.locator('[data-visit-version]').last().tap();
  await page.waitForURL(first);
  assert.equal(await page.locator('[name=task]').inputValue(),'one');
  await page.locator('[data-visit-build] button').tap();
  await page.locator('[data-visit-canvas]').waitFor();
  assert.equal(await page.getByRole('link',{name:'Add a film scene'}).count(),0);
  const rid=s.visits.built(p,id);
  const {build}=s.revisionWebBuild(p,rid);
  const retry=(path,label)=>fetch(path+'/meet-build?version='+id,{method:'POST',redirect:'manual',
    headers:{cookie,origin},body:new URLSearchParams({label})});
  assert.equal((await retry(origin+path,'Character visit · v1')).status,303);
  assert.equal((await retry(origin+path,'Wrong')).status,409);
  assert.equal((await retry(origin+q.path,'Wrong')).status,404);
  const html=await readFile(join(storageDirectory,build.id,'index.html'),'utf8');
  assert.equal(await (await get(url+'.html?version='+id)).text(),html);
  assert.ok(!html.includes('Private costume')&&!html.includes(fields.persona)&&!html.includes(id));
  assert.throws(()=>s.publish(p,rid),/acceptance/);
  const back=await page.locator('[data-visit-revision]').getAttribute('href');
  await page.locator('[data-visit-canvas]').click();
  const player=page.frameLocator('iframe.web-player');
  await player.locator('[data-visit-action=talk]').tap();
  await player.locator('[data-visit-action=choose]').tap();
  await player.locator('[data-visit-action=leave]').tap();
  await player.locator('[data-visit-action=beacon]').tap();
  await player.locator('[data-visit-action=return]').tap();
  await player.locator('[data-visit-action=wait]').waitFor();
  assert.equal(await player.locator('[data-visit-line]').textContent(),multiline.return);
  await page.goto(origin+back);
  await page.getByRole('link',{name:'Open the saved character visit'}).click();
  assert.equal(page.url(),first);
  await close();
  await backupStudio(dir,archive);
  await restoreStudioBackup(archive,to);
  s=openStudio(join(to,'studio.sqlite'));
  assert.deepEqual(s.visits.open(p,id),{...saved,revision:rid});
  const moved=s.revisionWebBuild(p,rid).build;
  assert.deepEqual(moved,build);
  await createWebBuilds({storageDirectory:join(to,'web-builds')}).verify(moved);
});

test('walk up to a saved character in Studio and on a phone offline',
  {skip:!chromiumPath,timeout:50000},async t=>{
  const root=await folder(t);
  const {chromium}=await import('playwright-core');
  const s=openStudio(':memory:'),key=randomUUID();
  const {p,path}=make(s),q=make(s).p;
  const cast=(p,name)=>s.actors.save(p,{id:randomUUID(),data:{...defaultFigure,name,fabric:'#441188'},
    design:null,previous:null,workflow:null}).id;
  const me=cast(p,'Private player take'),npc=cast(p,'Private cast title'),other=cast(q,'Unrelated take');
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();s.close()});
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+path+'/meet';
  assert.notEqual((await fetch(url,{redirect:'manual'})).status,200);
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const [name,value]=cookie.split('=');
  const read=href=>fetch(href,{headers:{cookie}});
  assert.equal((await read(url.replace(p,q))).status,404);
  assert.equal((await read(url+'.html?guest='+other)).status,404);
  for(const query of ['?guest='+npc+'&guest='+me,'?name=who','?after=__proto__','?task=xyz','?pace=wrong','?forget=never','?before=-1'])
    assert.equal((await read(url+query)).status,400);
  const browser=await chromium.launch({executablePath:chromiumPath,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(8500);
  await page.context().addCookies([{name,value,url:origin}]);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const play=action=>page.locator('[data-visit-action='+action+']').tap();
  await page.goto(origin+path);
  await page.locator('[data-visit-game]').click();
  await page.locator('[data-visit-action=talk]').waitFor();
  assert.equal(await page.url(),url);
  await page.selectOption('[name=player]',me);await page.selectOption('[name=guest]',npc);
  await page.selectOption('[name=after]','jump');
  await page.selectOption('[name=task]','one');
  await page.selectOption('[name=forget]','interrupt');
  await page.locator('.ag-cast [type=submit]').first().click();
  await page.waitForURL(u=>u.searchParams.get('after')==='jump'&&u.searchParams.get('task')==='one');
  await page.locator('[data-visit-action=talk]').waitFor();
  assert.equal(await page.evaluate(()=>JSON.parse(document.querySelector('[data-visitor]').dataset.visitor).figure.fabric),'#441188');
  assert.equal(await page.locator('.ag-speech bdi').textContent(),fields.name);
  await page.keyboard.press('f');await play('choose');
  await page.locator('[data-game-view=above]').tap();
  await page.locator('[data-visit-action=undo]').waitFor();
  assert.ok(await page.locator('[data-visit-memory]').isVisible());
  await play('leave');await play('beacon');await play('return');
  await page.waitForFunction(line=>document.querySelector('[data-visit-line]').textContent===line,multiline.return);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await play('interrupt');await play('resume');
  await page.waitForFunction(line=>document.querySelector('[data-visit-line]').textContent===line,fields.greeting);
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('[data-visit-download]').click()]);
  const filename=join(root,'meet.html');
  await download.saveAs(filename);
  const html=await readFile(filename,'utf8');
  for(const value of [p,npc,me,'Private player take','Private cast title',fields.canon,fields.persona,
    fields.remember,fields.trigger,'/studio/projects/'])assert.ok(!html.includes(value),value);
  await page.goto('about:blank');
  const requests=[];
  page.on('request',request=>requests.push(request.url()));
  await page.context().setOffline(true);
  const file=pathToFileURL(filename).href;
  await page.goto(file);
  await play('talk');await play('choose');await play('leave');
  await page.locator('[data-visit-action=beacon]').waitFor();await play('forget');
  await page.waitForFunction(line=>document.querySelector('[data-visit-line]').textContent===line,fields.greeting);
  await play('choose');await page.locator('[data-game-reset]').tap();
  await page.locator('[data-visit-action=talk]').waitFor();
  assert.ok(!await page.locator('[data-visit-memory]').isVisible());
  assert.deepEqual(requests,[file]);assert.deepEqual(errors,[]);
});
test('private character, mobile scene, offline replay and timed dialogue all use the saved copy',
  {skip:!chromiumPath,timeout:30000},async t=>{
  const root=await folder(t);
  const {chromium}=await import('playwright-core');
  const s=openStudio(':memory:'),key=randomUUID();
  const {p,path}=make(s),q=make(s).p;
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();s.close()});
  const origin='http://127.0.0.1:'+server.address().port;
  const kit=origin+path+'/kit';
  assert.notEqual((await fetch(kit,{redirect:'manual'})).status,200);
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const [name,value]=cookie.split('=');
  const get=href=>fetch(href,{headers:{cookie}});
  assert.equal((await get(kit.replace(p,q))).status,404);
  assert.equal((await get(kit+'?name=other')).status,400);
  const browser=await chromium.launch({executablePath:chromiumPath,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:340,height:750}});
  page.setDefaultTimeout(4000);
  await page.context().addCookies([{name,value,url:origin}]);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const play=async action=>page.locator('[data-take-action='+action+']').click();
  const said=async line=>assert.equal(await page.locator('[data-say]').textContent(),line);
  await page.goto(origin+path);
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('[data-dialogue-kit]').click()]);
  const files={},archive=await yauzl.fromBufferPromise(await readFile(await download.path()),{strictFileNames:true});
  try{
    for await(const entry of archive.eachEntry()){
      const stream=await promisify(archive.openReadStream.bind(archive))(entry);
      const parts=[];
      for await(const part of stream)parts.push(part);
      files[entry.fileName]=Buffer.concat(parts).toString('utf8');
    }
  }finally{archive.close()}
  assert.deepEqual(files,await kitDocuments({...card,fields:multiline}));
  await unpack(root,files);
  for(const local of [false,true]){
    if(local){
      await page.context().setOffline(true);
      await page.goto(pathToFileURL(join(root,'index.html')).href);
      assert.equal(await page.locator('h1').textContent(),fields.name);
    }
    await said(fields.greeting);
    await play('ask');await said(fields.fallback);
    await play('interrupt');
    if(!local)assert.equal(await page.locator('[data-cue=pause]').isVisible(),true);
    await play('resume');
    await play('choose');
    await play('leave');
    await play('return');await said(multiline.return);
    await play('offline');await said(fields.fallback);
    await play('reconnect');await said(multiline.return);
    await play('leave');
    await play('forget');await said(fields.greeting);
    await page.locator('[data-reset]').click();
    await play('choose');await play('leave');await play('return');
    await page.locator('[data-reading] summary').click();
    const timed=page.locator('[data-record] input');
    assert.equal(await timed.count(),2);
    await timed.first().fill('2.2');
    await timed.last().fill('4');
    const [captions]=await Promise.all([page.waitForEvent('download'),page.locator('[data-subtitles]').click()]);
    const file=await readFile(await captions.path(),'utf8');
    assert.match(file,/00:00:02,200 --> 00:00:06,200\r\nYou lit the lamp\.\r\nThe boats came home\./u);
    assert.doesNotMatch(file,/Private|Rae|I lit the lamp/);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),340);
  }
  assert.deepEqual(errors,[]);
});

const godot=process.env.GAMEBRAIN_TEST_GODOT;
test('Godot opens the exported conversation and follows the remembered and forgotten paths',
  {skip:!godot,timeout:38000},async t=>{
  const root=await folder(t);
  await unpack(root,await kitDocuments(card));
  const dir=join(root,'godot');
  const invoke=async args=>{
    const {stdout,stderr}=await run(godot,['--headless','--path',dir,...args],{windowsHide:true,timeout:17000});
    assert.doesNotMatch(stdout+stderr,/SCRIPT ERROR|Parse Error|ERROR:/u);
    return stdout;
  };
  await invoke(['--import']);
  await writeFile(join(dir,'test.gd'),`extends SceneTree
func _initialize() -> void:
    call_deferred("play")
func play() -> void:
    var room = load("res://Conversation.tscn").instantiate()
    root.add_child(room)
    if room.choose("bad") or not room.choose("choose"):
        quit(1)
        return
    room.choose("leave")
    room.choose("return")
    if not room.current.memory or room.words.text != "You lit the lamp. The boats came home.":
        quit(2)
        return
    room.choose("leave")
    room.choose("forget")
    if room.current.memory or room.words.text != "Where is the lighthouse?":
        quit(3)
        return
    print("Two paths passed.")
    quit()
`);
  assert.match(await invoke(['--script','res://test.gd']),/Two paths passed/);
});

const csc=process.env.GAMEBRAIN_TEST_CSC;
if(csc)test('the C# reader can load the exported graph and hold independent player sessions',
  {timeout:20000},async t=>{
  const root=await folder(t);
  await unpack(root,await kitDocuments(card));
  await writeFile(join(root,'Program.cs'),`using System;
using System.Web.Script.Serialization;
using GameBrain.Dialogue;

class Playback {
    public static int Main(string[] args) {
        Graph graph = new JavaScriptSerializer().Deserialize<Graph>(System.IO.File.ReadAllText(args[0]));
        Session a = new Session(graph);
        Session b = new Session(graph);
        if (a.Choose("missing") || !a.Choose("choose") || !a.Choose("leave") || !a.Choose("return")) return 1;
        if (!a.Current.memory || b.Current.memory || a.Current.line != "You lit the lamp. The boats came home.") return 2;
        a.Reset();
        if (a.Current.memory || b.Current.line != a.Current.line) return 3;
        Console.WriteLine("Two players passed.");
        return 0;
    }
}
`);
  const exe=join(root,'Test.exe');
  const args={cwd:root,timeout:7500,windowsHide:true};
  await run(csc,['/nologo','/target:exe','/reference:System.Web.Extensions.dll','/out:'+exe,join(root,'csharp','DialogueSession.cs'),join(root,'Program.cs')],args);
  const {stdout}=await run(exe,['godot/dialogue.json'],args);
  assert.match(stdout,/Two players passed/);
});
