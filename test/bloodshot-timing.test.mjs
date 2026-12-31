import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {timingFiles} from '../src/bloodshot/timing-files.mjs';
import {timingSheet} from '../src/bloodshot/pulse.mjs';

const run=promisify(execFile);
const {GAMEBRAIN_TEST_BLENDER:blender,GAMEBRAIN_TEST_GODOT:godot,GAMEBRAIN_TEST_BLOODSHOT:bloodshot}=process.env;
const ff=process.env.GAMEBRAIN_TEST_FFMPEG==='1';
const levels=Array.from({length:72},(_,i)=>i===36?.7:.12);
const sheet=timingSheet(levels,{start:85,fps:24},new Map([[36,'control'],[0,'light'],[71,'cut']]));
const files=timingFiles(sheet,[320,180]);

test('the timing project keeps both frame clocks and uses only the chosen preview',()=>{
  const {markers,media,clips}=JSON.parse(files['cut.json']);
  assert.deepEqual(media,{preview:'preview.mp4'});
  assert.equal(clips[0].duration,72);
  assert.equal(markers.Player_action_f121.offset,36);
  assert.equal(markers.Light_f85.offset,0);
  assert.equal(markers.Cut_f156.offset,71);
  assert.deepEqual(JSON.parse(files['timing.json']),sheet);
  assert.match(files['markers.csv'],/Player_action_f121,121,36,1\.5,control\r\n/);
  assert.doesNotMatch(Object.values(files).join(''),/source01|[\\/]studio[\\/]|https?:/u);
  const empty=timingFiles(timingSheet(Array(1800).fill(.05),{start:0,fps:60},new Map()),[1280,720]);
  assert.equal(JSON.parse(empty['cut.json']).clips[0].duration,1800);
  assert.match(empty['SoundCues.tscn'],/markers = \[\]/);
});

async function prepared(t,movie=true){
  const dir=await mkdtemp(join(tmpdir(),'gb-cue-timing-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:4}));
  const options={timeout:25000,cwd:dir,windowsHide:true};
  for(const [name,body] of Object.entries(files))await writeFile(join(dir,name),body);
  if(movie)await run('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','color=size=320x180:rate=24',
    '-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','3','-c:v','libx264','-threads','2','-c:a','aac','preview.mp4'],options);
  return options;
}

test('native Bloodshot opens the relocated timing project at the player action',
  {skip:!ff||!bloodshot,timeout:48000},async t=>{
    const options=await prepared(t);
    const {stdout}=await run(bloodshot,['project','inspect','cut.json','--at','f36'],options);
    const {frames,markers,active}=JSON.parse(stdout);
    assert.deepEqual([frames,markers.Light_f85,markers.Player_action_f121,markers.Cut_f156],[72,0,36,71]);
    assert.equal(active[0].source_seconds,'3/2');
  });

test('Blender builds a separate scene on the edit clock with editable audio, video and light',
  {skip:!ff||!blender,timeout:50000},async t=>{
    const options=await prepared(t);
    const check=`import bpy
s = bpy.context.window.scene
assert len(bpy.data.scenes) == 2 and s.name == "Sound cues"
assert (s.frame_start, s.frame_end, s.render.fps) == (85,156,24)
assert (s.render.resolution_x, s.render.resolution_y) == (320,180)
assert {strip.type for strip in s.sequence_editor.strips} == {"SOUND","MOVIE"}
assert s.timeline_markers["Player_action_f121"].frame == 121
for frame, v in [(85,.12),(120,.12),(121,.7),(122,.12),(156,.12)]:
    s.frame_set(frame)
    assert abs(next(iter(s.objects)).data.energy-(35+165*v)) < .01
print("CUE_BLENDER_OK")`;
    const {stdout}=await run(blender,['-b','--factory-startup','--python-exit-code','1','--python',
      join(options.cwd,'blender_cues.py'),'--python-expr',check],options);
    assert.match(stdout,/CUE_BLENDER_OK/);
  });

test('Godot reads editable markers and the light track on the local clock',
  {skip:!godot,timeout:40000},async t=>{
    const options=await prepared(t,false);
    await writeFile(join(options.cwd,'project.godot'),'config_version=5\n');
    const check=`extends SceneTree
func _initialize():
    var rig = load("res://SoundCues.tscn").instantiate()
    root.add_child(rig)
    var player = rig.get_node("Player")
    var anim = player.get_animation("Cues")
    if anim.track_get_key_count(0) != 72 or anim.length != 3.0 or not anim.has_marker("Player_action_f121"):
        quit(2)
        return
    if anim.get_marker_time("Player_action_f121") != 1.5 or anim.track_get_path(0) != NodePath("Beacon:light_energy"):
        quit(3)
        return
    if abs(anim.value_track_interpolate(0,1.5)-1.505) > .001:
        quit(4)
        return
    print("CUE_GODOT_OK")
    quit()`;
    await writeFile(join(options.cwd,'check.gd'),check);
    const {stdout,stderr}=await run(godot,['--headless','--path',options.cwd,'--script','res://check.gd'],options);
    assert.match(stdout,/CUE_GODOT_OK/);
    assert.doesNotMatch(stderr,/ERROR:/);
  });

test('Unreal CurveTable has strictly increasing preview seconds and one flag per selected frame',()=>{
  const [header,...rows]=files['GameBrainCurves.csv'].trim().split('\r\n').map(l=>l.split(','));
  const table=Object.fromEntries(rows.map(([name,...values])=>[name,values.map(Number)]));
  assert.equal(header[0],'---');
  assert.equal(header.length,73);
  assert.equal(+header[37],1.5);
  assert.ok(header.slice(2).every((v,i)=>+v>+header[i+1]));
  assert.equal(rows.length,7);
  assert.deepEqual(table.SoundLevel,levels);
  assert.equal(table.EditFrame[36],121);
  assert.deepEqual(table.PlayerActionCue.filter(Boolean),[1]);
  assert.deepEqual([table.LightCue[0],table.PlayerActionCue[36],table.CutCue[71]],[1,1,1]);
  const full=timingFiles(timingSheet(Array(1800).fill(.15),{start:90,fps:60},new Map()),[720,1280]);
  const times=full['GameBrainCurves.csv'].split('\r\n')[0].split(',').slice(1).map(n=>Math.fround(+n));
  assert.equal(new Set(times).size,1800);
});

test('Unity cue clock emits skipped playback frames once, seeks silently and rewinds',
  {skip:!process.env.GAMEBRAIN_TEST_PWSH,timeout:30000},async t=>{
    const options=await prepared(t,false);
    const script=`
$ErrorActionPreference='Stop'
Add-Type -Path ./CueClock.cs
$tree=[Microsoft.CodeAnalysis.CSharp.CSharpSyntaxTree]::ParseText([IO.File]::ReadAllText((Resolve-Path -LiteralPath ./GameBrainCuePlayer.cs)))
foreach($issue in $tree.GetDiagnostics()){if($issue.Severity -eq 'Error'){throw "$issue"}}
[GameBrain.Timing.CueSheet]$timing=Get-Content -LiteralPath ./timing.json -Raw|ConvertFrom-Json
$clock=[GameBrain.Timing.CueClock]::new($timing)
$seen=[Collections.Generic.List[string]]::new()
$receiver=[Action[string,int]]{param($kind,$at) $seen.Add($kind+'-'+$at)}
if($clock.FrameAt(1.5) -ne 36 -or $clock.FrameAt(9) -ne 71 -or [Math]::Abs($clock.Level(36)-.7) -gt .001){throw 'time'}
$clock.Advance(0,$receiver)
$clock.Advance(40,$receiver)
$clock.Advance(40,$receiver)
$clock.Seek(71)
$clock.Advance(71,$receiver)
if(($seen -join ' ') -ne 'light-85 control-121'){throw 'seek'}
$clock.Rewind()
$seen.Clear()
$clock.Advance(90,$receiver)
if(($seen -join ' ') -ne 'light-85 control-121 cut-156'){throw 'full replay'}
$clock.Rewind()
$seen.Clear()
$clock.Advance(71,[Action[string,int]]{param($kind,$at) $seen.Add($kind); $clock.Seek(70)})
if(($seen -join ' ') -ne 'light'){throw 'interrupt'}
$timing.cues[0].offset=5
if($timing.IsValid()){throw 'bad offset'}
'UNITY_CUES_OK'
`;
    const {stdout}=await run(process.env.GAMEBRAIN_TEST_PWSH,['-NoLogo','-NoProfile','-NonInteractive','-Command',script],options);
    assert.match(stdout,/UNITY_CUES_OK/);
  });
