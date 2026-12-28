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
import {createWebBuilds} from '../src/web-build.mjs';
import {DatabaseSync} from 'node:sqlite';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {systemKit,gameHTML} from '../src/systems/export.mjs';
import {starter} from '../src/systems/starters.mjs';
import {readRules,act,start} from '../src/systems/rules.mjs';
const run=promisify(execFile);
async function folder(t){
  const root=await mkdtemp(join(tmpdir(),'gb-rule-kit-'));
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
const create=(s,media='game')=>s.createProject({title:'Play lab',creator:'Studio',media,description:'Private'});
function crew(s,p,key='systems'){
  const {lead,jobs,goal,test}=workflows.get(key);
  return s.workflows.save(p,{plan:{key,lead,jobs,goal,test,brief:'A private request.'},request:randomUUID(),parent:null}).id;
}

async function visit(t,s,p,id,webBuilds){
  const {chromium}=await import('playwright-core');
  const key=randomUUID();
  const server=createStudioServer({store:s,webBuilds,accessKey:key,missionDispatch:false,
    runner:{validateTask(){},localTextConfigured:true}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},acceptDownloads:true});
  page.setDefaultTimeout(5000);
  await page.context().addCookies([{name,value,url:origin}]);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/studio/projects/'+p+'/workspace/'+id);
  return {page,errors};
}



test('a rules kit is deterministic, carries no run and treats titles and item names as data',async()=>{
  const rules=starter('craft');
  rules.title='</script><script>alert(1)</script> 🪁 $& ##style##';
  rules.stock[0].name='<img src=x onerror=alert(1)>';
  const files=await systemKit(rules);
  assert.equal(Object.keys(files).length,9);
  assert.equal(files['index.html'],await gameHTML(rules));
  assert.doesNotMatch(files['index.html'],/<script>alert|<img src|<iframe|sessionStorage/iu);
  assert.deepEqual(readRules(JSON.parse(files['godot/rules.json'])),rules);
  await assert.rejects(gameHTML({...rules,script:'bad'}));
});

test('from saved rules to private Canvas play, a separate release decision and a relocated build',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:32000},async t=>{
  const root=await folder(t),dir=join(root,'original'),to=join(root,'restored'),archive=join(root,'backup');
  await mkdir(join(dir,'library'),{recursive:true});
  const file=join(dir,'studio.sqlite');
  const initial=openStudio(file),p=create(initial),q=create(initial,'film'),workflow=crew(initial,p);
  const rules=starter('craft');
  const original=initial.systems.save(p,{id:randomUUID(),previous:null,workflow,rules,steps:[1]});
  initial.close();
  const pre=new DatabaseSync(file);
  pre.exec('DROP TABLE system_build; PRAGMA user_version=179;');pre.close();
  const s=openStudio(file);
  let closed=false;
  t.after(()=>{if(!closed)s.close();});
  const builds=createWebBuilds({storageDirectory:join(dir,'web-builds')});
  const {page,errors}=await visit(t,s,p,workflow,builds);
  const origin=new URL(page.url()).origin;
  const base=project=>origin+'/studio/projects/'+project;
  const path=project=>base(project)+'/systems/'+original.id;
  const post=(id,payload)=>page.request.post(path(id)+'/build',{form:{data:JSON.stringify(payload)},headers:{origin}});
  const label='Rainy workshop';
  assert.ok(!(await post(q,{label})).ok());
  assert.ok(!(await post(p,{label,include:'private'})).ok());
  assert.ok(!(await page.request.get(path(p)+'/build')).ok());
  assert.equal(s.systems.built(p,original.id),null);
  await page.goto(path(p));
  const at=key=>page.locator('[data-sy="'+key+'"]');
  await at('build').click();
  await at('label').fill(label);
  await page.getByText('Create private revision').click();
  await at('review').waitFor();
  const href=await at('review').getAttribute('href');
  const rid=s.systems.built(p,original.id);
  assert.equal(href,'/studio/projects/'+p+'/canvas?revision='+rid);
  assert.equal(s.systems.built(q,original.id),null);
  const review=await at('release').getAttribute('href');
  assert.equal(review,'/studio/projects/'+p+'#revision-'+rid);
  assert.equal((await post(p,{label})).status(),200);
  assert.equal((await post(p,{label:'Alternate'})).status(),409);
  assert.equal(s.latestRevision(p).id,rid);
  const {build}=s.revisionWebBuild(p,rid);
  assert.equal(build.files.length,1);
  const html=await readFile(join(dir,'web-builds',build.id,'index.html'),'utf8');
  assert.equal(html,await gameHTML(rules));
  assert.doesNotMatch(html,/private request|Rainy workshop/iu);
  assert.throws(()=>s.publish(p,rid),/acceptance/);
  await page.goto(origin+href);
  const player=page.frameLocator('iframe.web-player');
  await player.locator('#round').waitFor();
  assert.equal(await player.locator('#round').textContent(),'Turn 0');
  for(const i of [1,0,1,2])await player.locator('[data-move="'+i+'"]').click();
  assert.match(await player.getByRole('status').textContent(),/Goal reached/);
  await page.goto(origin+review);
  await page.getByRole('link',{name:'Open the source rules in Systems lab'}).click();
  assert.equal(page.url(),path(p));
  await at('build').click();
  assert.equal(await at('review').getAttribute('href'),href);
  assert.equal(await at('make-revision').isHidden(),true);
  assert.deepEqual(errors,[]);
  await page.close();
  s.review(p,rid,{decision:'accepted',reviewer:'QA',evidence:'Synthetic four turn route reviewed.'});
  const release=s.publish(p,rid);
  assert.ok(release);
  s.close();closed=true;
  await backupStudio(dir,archive);
  await restoreStudioBackup(archive,to);
  const copy=openStudio(join(to,'studio.sqlite'));
  try{
    assert.equal(copy.systems.built(p,original.id),rid);
    assert.deepEqual(copy.systems.open(p,original.id),original);
    const restored=copy.revisionWebBuild(p,rid).build;
    assert.deepEqual(restored,build);
    await createWebBuilds({storageDirectory:join(to,'web-builds')}).verify(restored);
  }finally{copy.close();}
});

test('the downloaded game plays offline on a phone with no Studio or private state',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:24000},async t=>{
  const s=openStudio(':memory:'),p=create(s),q=create(s,'film'),workflow=crew(s,p);
  t.after(()=>s.close());
  const rules=starter('craft'),root=await folder(t);
  rules.title='雪 </script><img src=x> $& ##data##';
  const saved=s.systems.save(p,{id:randomUUID(),workflow,previous:null,rules,steps:[1,0]});
  const {page,errors}=await visit(t,s,p,workflow);
  const origin=new URL(page.url()).origin;
  const kit='/systems/'+saved.id+'/kit';
  const target=id=>origin+'/studio/projects/'+id+kit;
  assert.ok(!(await page.request.get(target(q))).ok());
  assert.ok(!(await page.request.get(target(p)+'?extra=yes')).ok());
  assert.notEqual((await fetch(target(p),{redirect:'manual'})).status,200);
  await page.getByRole('link',{name:/雪/}).first().click();
  await page.locator('[data-sy=build]').click();
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('[data-sy=kit]').click()]);
  const files={},archive=await yauzl.fromBufferPromise(await readFile(await download.path()),{strictFileNames:true});
  try{
    for await(const entry of archive.eachEntry()){
      const stream=await promisify(archive.openReadStream.bind(archive))(entry);
      const parts=[];
      for await(const part of stream)parts.push(part);
      files[entry.fileName]=Buffer.concat(parts).toString('utf8');
    }
  }finally{archive.close()}
  assert.deepEqual(files,await systemKit(rules));
  assert.doesNotMatch(JSON.stringify(files),new RegExp('private request|'+[p,workflow,saved.id].join('|'),'i'));
  await unpack(root,files);
  await page.context().setOffline(true);
  const requests=[];
  page.on('request',r=>{if(!r.url().startsWith('file:'))requests.push(r.url());});
  await page.goto(pathToFileURL(join(root,'index.html')).href);
  assert.equal(await page.locator('h1').textContent(),rules.title);
  assert.equal(await page.locator('img').count(),0);
  assert.equal(await page.locator('#round').textContent(),'Turn 0');
  const move=i=>page.locator('[data-move="'+i+'"]');
  assert.equal(await move(2).isDisabled(),true);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  let state=start(rules);
  for(const i of [1,0,1,2]){
    state=act(rules,state,i);
    if(i===0)await page.keyboard.press('1');
    else await move(i).click();
    assert.equal(await page.locator('#earned').textContent(),state.xp+' XP');
    assert.deepEqual(await page.locator('progress').evaluateAll(nodes=>nodes.map(n=>n.value)),state.items);
  }
  assert.match(await page.getByRole('status').textContent(),/Goal reached in 4/);
  await page.locator('#back').click();
  assert.equal(await move(2).isEnabled(),true);
  await move(2).click();
  await page.getByText('Play again').click();
  assert.equal(await page.locator('#round').textContent(),'Turn 0');
  assert.deepEqual(requests,[]);
  assert.deepEqual(errors,[]);
});
const godot=process.env.GAMEBRAIN_TEST_GODOT;
test('the Godot project plays the same costs, XP gate and win with undo and reset',
 {skip:!godot,timeout:42000},async t=>{
  const root=await folder(t);
  await unpack(root,await systemKit(starter('craft')));
  const dir=join(root,'godot');
  const invoke=async args=>{
    const {stdout,stderr}=await run(godot,['--headless','--path',dir,...args],{windowsHide:true,timeout:17500});
    assert.doesNotMatch(stdout+stderr,/SCRIPT ERROR|Parse Error|ERROR:/u);
    return stdout;
  };
  await invoke(['--import']);
  await writeFile(join(dir,'test.gd'),`extends SceneTree
func _initialize() -> void:
    call_deferred("play")
func play() -> void:
    var room = load("res://Workbench.tscn").instantiate()
    root.add_child(room)
    var game = room.game
    if game.take(2, 0) or not game.take(1, 0) or game.take(0, 0):
        quit(1)
        return
    if game.items[0] != 0 or game.items[1] != 1 or game.xp != 5:
        quit(2)
        return
    for index in [0, 1, 2]:
        room._play(index)
    if not game.goal_reached() or game.turn != 4 or game.xp != 10 or game.take(0, 4):
        quit(3)
        return
    room._undo()
    if game.goal_reached() or game.items[1] != 2 or room.actions[2].disabled:
        quit(4)
        return
    room._restart()
    if game.xp or game.turn or game.items[0] != 2:
        quit(5)
        return
    print("Game passed.")
    quit()
`);
  assert.match(await invoke(['--script','res://test.gd']),/Game passed/);
});

const csc=process.env.GAMEBRAIN_TEST_CSC;
if(csc)test('C# reads the engine-neutral rules in isolated sessions and observes XP, caps and turns',async t=>{
  const root=await folder(t);
  await unpack(root,await systemKit(starter('craft')));
  await writeFile(join(root,'Program.cs'),`using System;
using System.Web.Script.Serialization;
using GameBrain.Rules;
class Playback {
    public static int Main(string[] args) {
        Definition data = new JavaScriptSerializer().Deserialize<Definition>(System.IO.File.ReadAllText(args[0]));
        Session a = new Session(data);
        Session b = new Session(data);
        if (a.Take(2, 0) || !a.Take(1, 0) || a.Take(0, 0) || a.XP != 5 || a.Count(0) != 0 || a.Count(1) != 1) return 1;
        if (!a.Take(0, 1) || !a.Take(1, 2) || !a.Take(2, 3) || !a.Won || a.Take(0, 4) || a.XP != 10) return 2;
        if (!a.Undo() || a.Count(1) != 2 || a.Won || b.Turn != 0) return 3;
        a.Reset();
        if (a.Turn != 0 || a.XP != 0 || a.Count(0) != 2) return 4;
        for (int i = 0; i < 3; i++) if (!b.Take(0, i)) return 5;
        if (b.Take(0, 3) || b.Count(0) != 8) return 6;
        Console.WriteLine("Game passed.");
        return 0;
    }
}
`);
  const exe=join(root,'Test.exe');
  const args={cwd:root,timeout:7500,windowsHide:true};
  await run(csc,['/nologo','/target:exe','/reference:System.Web.Extensions.dll','/out:'+exe,join(root,'csharp','RuleSession.cs'),join(root,'Program.cs')],args);
  const {stdout}=await run(exe,['godot/rules.json'],args);
  assert.match(stdout,/Game passed/);
});
