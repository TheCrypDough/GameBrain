import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {timingFiles} from '../src/workspace/timing-kit.mjs';

const settings={frames:60,fps:30,proposed:30};
const input={mode:'input',cue:32,tap:29,buffer:2,skip:false};

test('the timing kit reuses the rehearsal clock, coalesces coincident markers and excludes arbitrary text',()=>{
  const files=timingFiles(settings,input);
  const {tests,markers}=JSON.parse(files['timing.json']);
  assert.equal(JSON.parse(files['timing.json']).lastEligible,31);
  assert.deepEqual(tests.filter(t=>t.label==='rehearsal').map(t=>t.expected),[30,-1]);
  assert.deepEqual(markers.map(m=>m.frame),[29,30,32]);
  assert.match(String(files['edit/cues.vtt']),/00:00:01\.000 --> 00:00:01\.033\nFrame 30 · A proposal \/ A action/u);
  for(const invalid of [{private:'caption'},{mode:'film'},{mode:'action'},{skip:1},{cue:-1},{tap:'4'},{buffer:1.1},{cue:60}])
    assert.throws(()=>timingFiles(settings,{...input,...invalid}),{status:400});
  const film=timingFiles(settings,{mode:'film',cue:30});
  assert.equal(Object.keys(film).length,5);
  assert.deepEqual(JSON.parse(film['timing.json']).markers,[{frame:30,seconds:1,labels:['A proposal','B test']}]);
  assert.ok(!Object.hasOwn(film,'web/press.mjs'));
  const skip=timingFiles({frames:1,fps:23.976,proposed:0},{...input,cue:0,tap:0,buffer:0,skip:true});
  const line=JSON.parse(skip['timing.json']).markers[0];
  assert.deepEqual(line,{frame:0,seconds:0,labels:['A proposal','B test','Skip consumes press']});
});

const run=promisify(execFile);
const blender=process.env.GAMEBRAIN_TEST_BLENDER;
const godot=process.env.GAMEBRAIN_TEST_GODOT;
const cxx=process.env.GAMEBRAIN_TEST_CXX;
const pwsh=process.env.GAMEBRAIN_TEST_PWSH||(process.platform==='win32'&&'pwsh.exe');

async function unpack(t){
  const root=await mkdtemp(join(tmpdir(),'gb-timing-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const files=timingFiles(settings,input);
  for(const [name,bytes] of Object.entries(files)){
    await mkdir(join(root,dirname(name)),{recursive:true});
    await writeFile(join(root,name),bytes,{flag:'wx'});
  }
  return {root,options:{cwd:root,windowsHide:true,timeout:45000}};
}

test('the web timing kit checks both cues and consumes a buffered action only once',async t=>{
  const {root,options}=await unpack(t);
  const {stdout}=await run(process.execPath,['web/check.mjs'],options);
  assert.match(stdout,/12 timing cases passed/u);
  const {pathToFileURL}=await import('node:url');
  const {GameBrainPress}=await import(pathToFileURL(join(root,'web/press.mjs')).href);
  const edge=new GameBrainPress(30,29);
  assert.equal(edge.step(29),false);
  assert.equal(edge.step(31),true);
  assert.equal(edge.step(32),false);
  assert.equal(new GameBrainPress(30,29).step(60),false);
});

test('the Godot timing kit checks both cues headlessly',{skip:!godot},async t=>{
  const {options}=await unpack(t);
  const {stdout}=await run(godot,['--headless','--path','godot','--script','res://check.gd'],options);
  assert.match(stdout,/12 timing cases passed/u);
});

test('the C# timing kit compiles and runs the same checks',{skip:!pwsh},async t=>{
  const {options}=await unpack(t);
  const {stdout}=await run(pwsh,['-NoProfile','-NonInteractive','-Command',
    "$ErrorActionPreference='Stop'; Add-Type -Path './dotnet/GameBrainPress.cs'; [GameBrainPress]::Check()"],options);
  assert.equal(stdout.trim(),'True');
});

test('the portable C++ timing kit compiles and runs the same checks',{skip:!cxx},async t=>{
  const {root,options}=await unpack(t);
  const exe=join(root,process.platform==='win32'?'probe.exe':'probe');
  await writeFile(join(root,'probe.cpp'),'#include "cpp/GameBrainPress.h"\nint main(){return GameBrainPress::Check() ? 0 : 1;}\n');
  await run(cxx,['-std=c++20','-Wall','-Wextra','-Werror','probe.cpp','-o',exe],options);
  await run(exe,[],options);
});

test('Blender timing markers respect the scene start, preserve existing markers and reopen without duplicates',
  {skip:!blender},async t=>{
    const {root,options}=await unpack(t);
    await writeFile(join(root,'probe.py'),`import bpy
import runpy

scene = bpy.context.scene
scene.frame_start = 10
scene.render.fps = 24
scene.timeline_markers.new("Original", frame=20)
try:
    runpy.run_path("edit/blender_markers.py")
    raise AssertionError("wrong fps accepted")
except ValueError:
    assert len(scene.timeline_markers) == 1

scene.render.fps = 30
for _ in range(2):
    runpy.run_path("edit/blender_markers.py")
assert sorted(m.frame for m in scene.timeline_markers) == [20, 39, 40, 42]
assert scene.timeline_markers["Original"].frame == 20
print("Cues in place")
`);
    const {stdout}=await run(blender,['--background','--factory-startup','--disable-autoexec','--python-exit-code','1','--python','probe.py'],options);
    assert.match(stdout,/Cues in place/u);
  });
