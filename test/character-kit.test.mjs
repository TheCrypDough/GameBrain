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
import {openStudio} from '../src/studio-store.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import {dialogueGraph} from '../src/workspace/dialogue.mjs';
import {kitDocuments} from '../src/workspace/dialogue-export.mjs';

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
