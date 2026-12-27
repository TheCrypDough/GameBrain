import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFile} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {basename,dirname,join} from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {stagedProject,checkEditorAccess,checkApprovedContent,linkedProject,checkLinkedAccess,checkLinkedData} from './fixtures/staged-editor.mjs';
import {begin,tick,readScene,choose,skip} from '../src/story-lab/rehearsal.mjs';
import {editorTarget} from '../src/engine-releases.mjs';
import {unrealDesktopPlan,checkUnrealDesktopAssembly,unrealInvocation} from '../src/unreal-desktop.mjs';
import {evaluateUnrealReport} from '../src/editor-tests.mjs';

const data='project/Build/GameBrain/Input/';
const story='project/Content/GameBrainData/story.json';
const run=promisify(execFile);
const python=process.env.GAMEBRAIN_TEST_PYTHON;
const blender=process.env.GAMEBRAIN_TEST_BLENDER;
const compiler=process.env.GAMEBRAIN_TEST_SCENE_CXX||process.env.GAMEBRAIN_TEST_CXX;
const editor=process.env.GAMEBRAIN_TEST_SCENE_UNREAL;
const fixture=name=>fileURLToPath(new URL('./fixtures/'+name,import.meta.url));

test('the Unreal kit needs a current approval for this staged take and this project',t=>checkEditorAccess(t,'unreal'));

for(const custom of [false,true]){
  const label=custom?'custom set':'moving boats';

  test('the Unreal ZIP preserves the approved '+label+' and requires a verified story map',async t=>{
    const kit=await stagedProject(t,'unreal',custom);
    const {workspace,files,root}=kit;
    checkApprovedContent(kit,custom,data,story);
    const {version,channel}=editorTarget('unreal');
    assert.deepEqual(JSON.parse(files['project/gamebrain-unreal.json']),{project:'GameBrainStory.uproject',
      editorVersion:version,editorChannel:channel,editorTarget:'GameBrainStoryEditor',testSuite:'GameBrain.Story'});
    assert.ok(files['README.md'].includes(version));
    assert.ok(files['project/Source/GameBrainStory/StoryAutomation.cpp'].includes('GameBrain.Story.ApprovedTake'));
    const platform=custom?'linux':'windows',host=custom?'Linux':'Win64';
    const installed=join(root,'UE fixture','Engine','Binaries',host,'UnrealEditor');
    const build=join(root,'UE fixture','Engine','Build');
    await mkdir(dirname(installed),{recursive:true});
    await mkdir(build);
    await writeFile(installed,'editor path fixture');
    await writeFile(join(build,'Build.version'),JSON.stringify({MajorVersion:5,MinorVersion:9,PatchVersion:0}));
    const plan=await unrealDesktopPlan(workspace,platform,installed);
    assert.equal(plan.version,version);
    assert.ok(plan.unrealDesktop.playableScene);
    assert.deepEqual(plan.commands.build.map(v=>v.tool),['unreal-compile','unreal-editor','unreal']);
    assert.deepEqual(plan.commands.build[0].args.slice(0,2),['GameBrainStoryEditor',host]);
    assert.match(plan.commands.build[1].args.at(-1),/Paths\.project_dir\(\).*Content\/Python\/AssembleStory\.py/u);
    const output=join(workspace,'Saved/GameBrain'),content=join(workspace,'Content/GameBrain');
    await mkdir(output,{recursive:true});await mkdir(content);
    const check=()=>checkUnrealDesktopAssembly(workspace,plan.unrealDesktop);
    const receipt=join(output,'StoryAssembly.json'),map=join(content,'PlayableScene.umap');
    await assert.rejects(check(),/did not confirm/u);
    await writeFile(receipt,JSON.stringify({schema:1,map:'/Game/GameBrain/PinnedEnvironment'}));
    await assert.rejects(check(),/did not confirm/u);
    await writeFile(receipt,JSON.stringify({schema:1,map:'/Game/GameBrain/PlayableScene'}));
    await assert.rejects(check(),/did not produce/u);
    await writeFile(map,'');
    await assert.rejects(check(),/empty/u);
    await writeFile(map,'assembled map fixture');
    await check();
    const config=join(workspace,'gamebrain-unreal.json'),settings=files['project/gamebrain-unreal.json'];
    await writeFile(config,JSON.stringify({...JSON.parse(settings),editorChannel:'preview'}));
    await assert.rejects(unrealDesktopPlan(workspace,platform,installed),/supported GameBrain Unreal story/u);
    await writeFile(config,settings);
    await writeFile(join(workspace,'Config/GameBrainStoryBuild.json'),'{"schema":1,"recipe":"custom"}');
    await assert.rejects(unrealDesktopPlan(workspace,platform,installed),/supported GameBrain Unreal story/u);
    await writeFile(join(workspace,'Config/GameBrainEnvironmentBuild.json'),'{}');
    await assert.rejects(unrealDesktopPlan(workspace,platform,installed),/one GameBrain desktop/u);
  });

  test('Unreal import preparation checks every pivot and proxy in the '+label,{skip:!python},async t=>{
    const {workspace,files}=await stagedProject(t,'unreal',custom);
    const {stdout}=await run(python,['-I','-B',fixture('story-import.py'),workspace],{windowsHide:true,timeout:30000});
    const manifest=JSON.parse(files[data+'layout.json']);
    assert.ok(stdout.includes('layout.glb '+manifest.geometry.objects));
    assert.ok(stdout.includes('collision.glb '+manifest.collision.objects));
    assert.ok(stdout.includes('GameBrain playable scene ready.'));
  });

  test('Blender verifies world positions before and after preparing the '+label+' for Unreal',{skip:!blender},async t=>{
    const {workspace,files}=await stagedProject(t,'unreal',custom);
    const {stdout}=await run(blender,['--background','--factory-startup','--disable-autoexec','-t','2',
      '--python-exit-code','12','--python',fixture('story-interchange.py'),'--',workspace],{windowsHide:true,timeout:75000});
    const manifest=JSON.parse(files[data+'layout.json']);
    assert.ok(stdout.includes('Checked every vertex of layout.glb '+manifest.geometry.objects));
    assert.ok(stdout.includes('Checked every vertex of collision.glb '+manifest.collision.objects));
  });

  test('Unreal C++ clock selects the browser frame and words throughout the '+label,{skip:!compiler},async t=>{
    const {root,workspace,files}=await stagedProject(t,'unreal',custom);
    const {scene}=JSON.parse(files[story]);
    const header=join(workspace,'Source/GameBrainStory');
    const exe=join(root,process.platform==='win32'?'probe.exe':'probe');
    const entry=fixture('story-clock.cpp');
    const args=/^cl(?:\.exe)?$/iu.test(basename(compiler))?
      ['/nologo','/std:c++20','/W4','/WX','/EHsc','/I'+header,entry,'/Fe:'+exe]:
      ['-std=c++20','-Wall','-Wextra','-Werror','-I',header,entry,'-o',exe];
    await run(compiler,args,{cwd:root,timeout:45000,windowsHide:true});
    const {stdout}=await run(exe,[scene.reveal,scene.handoff,scene.reaction,scene.payoff,scene.film].map(String),
      {cwd:root,timeout:10000,windowsHide:true});
    const expected=[];
    for(const [mode,branch] of [['film',null],['play','left'],['play','right'],['skip','left'],['skip','right']]){
      let state=begin(scene,mode==='film'?'film':'play');
      if(mode==='skip')state=skip(scene,state);
      for(;;){
        const {stage,control,ended,line}=readScene(scene,state);
        const route=[null,'left','right'].indexOf(state.branch);
        const track=control?1:route?route+1:0;
        const index=control?0:state.frame-(ended?1:0)-(route?scene.handoff:0);
        const words=control?(mode==='skip'?2:1):{opening:0,reveal:1,reaction:3,payoff:4}[stage];
        assert.equal(line,scene[['opening','line','reminder',state.branch+'Reply',state.branch+'Later'][words]]);
        expected.push([state.frame,track,index,words,route].join(' '));
        if(ended)break;
        state=control?choose(scene,state,branch):tick(scene,state,1);
      }
    }
    assert.deepEqual(stdout.trim().split(/\r?\n/u),expected);
  });
}

for(const linked of [false,true])test('the installed Unreal editor builds, assembles, reopens and checks the downloaded '+(linked?'story':'map'),
  {skip:!editor,timeout:1200000},async t=>{
    const {workspace,root}=linked?await linkedProject(t,'unreal'):await stagedProject(t,'unreal');
    const windows=process.platform==='win32',platform=windows?'windows':'linux';
    const plan=await unrealDesktopPlan(workspace,platform,editor);
    const path=value=>value.replace('{project}',()=>workspace);
    const [build,assemble]=plan.commands.build;
    const script=join(dirname(plan.unrealDesktop.versionFile),'BatchFiles',windows?'Build.bat':'Linux/Build.sh');
    const compile=unrealInvocation(platform,script,build.args.map(path),process.env);
    const options={cwd:workspace,timeout:520000,windowsHide:true,maxBuffer:16*1024*1024};
    await run(compile.file,compile.args,{...options,windowsVerbatimArguments:compile.windowsVerbatimArguments});
    await run(editor,assemble.args.map(path),options);
    await checkUnrealDesktopAssembly(workspace,plan.unrealDesktop);
    const report=join(root,'report');
    await run(editor,[join(workspace,plan.unrealDesktop.project),'-unattended','-nop4','-NullRHI','-nosound','-NoSplash',
      '-ExecCmds=Automation RunTest GameBrain.Story;Quit','-ReportExportPath='+report],options);
    assert.ok(evaluateUnrealReport(await readFile(join(report,'index.json'),'utf8'),'GameBrain.Story').passed>=2);
  });

async function checkGame({workspace,root,files}){
  const folder='project/Content/GameBrainData/';
  const links=JSON.parse(files[folder+'routes.json']);
  const slots=Array.from({length:links.rooms},(_,i)=>JSON.parse(files[folder+'story'+(i||'')+'.json']).scene);
  const header=join(workspace,'Source/GameBrainStory');
  const exe=join(root,process.platform==='win32'?'session.exe':'session');
  const entry=fixture('story-session.cpp');
  const args=/^cl(?:\.exe)?$/iu.test(basename(compiler))?
    ['/nologo','/std:c++20','/W4','/WX','/EHsc','/I'+header,entry,'/Fe:'+exe]:
    ['-std=c++20','-Wall','-Wextra','-Werror','-I',header,entry,'-o',exe];
  await run(compiler,args,{cwd:root,timeout:45000,windowsHide:true});
  const config=[links.rooms,links.left,links.right,...slots.flatMap(s=>[s.reveal,s.handoff,s.reaction,s.payoff,s.film])];
  const {stdout}=await run(exe,config.map(String),{cwd:root,timeout:10000,windowsHide:true});
  const expected=['film '+links[slots[0].film]];
  for(const [i,dest] of [links.left,links.right].entries()){
    for(const last of dest<0?[0]:[1,2])for(const mode of ['play','skip'])expected.push([mode,i+1,dest,last].join(' '));
  }
  assert.deepEqual(stdout.trim().split(/\r?\n/u),expected);
  return expected.length;
}

const storyData='project/Content/GameBrainData/';
test('the Unreal ZIP pins all the rooms and approvals in one private story',async t=>{
  const result=await checkLinkedAccess(t,'unreal');
  checkLinkedData(result,data,storyData);
  const {files}=result;
  assert.deepEqual(JSON.parse(files[storyData+'routes.json']),{format:'gamebrain.unreal.paths.v1',rooms:3,left:1,right:2});
  assert.ok(files['project/Config/DefaultGame.ini'].includes('GameBrainData'));
  assert.ok(files['project/Source/GameBrainStory/StoryStage.cpp'].includes('Completed.Broadcast(Choices)'));
});

for(const [kind,count] of [['single',5],['complete',9],['shared',9],['partial',7]]){
  test('the exported C++ session plays, changes and replays each '+kind+' story',{skip:!compiler},async t=>{
    const result=kind==='single'?await stagedProject(t,'unreal'):await linkedProject(t,'unreal',kind);
    if(kind!=='single')checkLinkedData(result,data,storyData);
    assert.equal(await checkGame(result),count);
  });
}

for(const tool of ['import','Blender']){
  test(tool+' verifies every layout and proxy for three connected Unreal rooms',{skip:!(tool==='import'?python:blender)},async t=>{
    const {workspace,files}=await linkedProject(t,'unreal');
    const {stdout}=tool==='import'?
      await run(python,['-I','-B',fixture('story-import.py'),workspace],{windowsHide:true,timeout:60000}):
      await run(blender,['--background','--factory-startup','--disable-autoexec','-t','2',
        '--python-exit-code','12','--python',fixture('story-interchange.py'),'--',workspace],{windowsHide:true,timeout:120000});
    for(const slot of ['','1','2']){
      const plan=JSON.parse(files[data+'layout'+slot+'.json']);
      for(const [prefix,total] of [['layout',plan.geometry.objects],['collision',plan.collision.objects]]){
        const message=(tool==='import'?'':'Checked every vertex of ')+prefix+slot+'.glb '+total;
        assert.ok(stdout.includes(message),message);
      }
    }
  });
}
