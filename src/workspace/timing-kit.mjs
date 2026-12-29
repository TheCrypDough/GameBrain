import {StudioError} from '../studio-fields.mjs';
import {writeProjectZip} from '../library-kit.mjs';
import {captionText} from '../captions.mjs';
import {instant,trial,summary} from './timing.mjs';
import {gameScripts} from './timing-ports.mjs';

// Regenerate from the actual frame proposal and a strict set of typed
// controls. Never put a name, ID, free text or uploaded file in this kit.
export function timingFiles(settings,input){
  const {proposed,fps,frames}=settings;
  const {mode,cue,tap,buffer,skip}=input??{};
  const frame=n=>Number.isInteger(n)&&n>=0&&n<frames;
  const game=mode==='input';
  if(!input||typeof input!=='object'||Array.isArray(input)||!frame(cue)||
     !Number.isInteger(frames)||frames<1||frames>1000000||!frame(proposed)||
     !Number.isFinite(fps)||fps<1||fps>240||Number(fps.toFixed(3))!==fps||
     (game?Object.keys(input).length!==5||!frame(tap)||!frame(buffer)||typeof skip!=='boolean':
       mode!=='film'||Object.keys(input).length!==2))throw new StudioError('Review the test values and open this cue again.');
  const state={frames,fps,proposed,cue,mode,...(game&&{tap,buffer,skip,lastEligible:skip?null:Math.min(frames-1,tap+buffer)})};
  const marks=new Map();
  const add=(at,label)=>{
    if(at==null)return;
    if(!marks.has(at))marks.set(at,[]);
    marks.get(at).push(label);
  };
  add(proposed,'A proposal');
  add(cue,'B test');
  let tests;
  if(game){
    add(tap,skip?'Skip consumes press':'Press');
    for(const [id,at] of [['A',proposed],['B',cue]])
      add(trial(at,tap,buffer,skip).trigger,id+' action');
    tests=cases(state);
  }
  const markers=[...marks].sort(([a],[b])=>a-b).map(([frame,labels])=>
    ({frame,seconds:instant(frame,fps),labels}));
  const cues=markers.map(({frame,labels})=>({
    start:Math.round(frame*1000/fps),end:Math.round((frame+1)*1000/fps),
    text:'Frame '+frame+' · '+labels.join(' / ')}));
  const files={
    'README.md':instructions(state),
    'timing.json':JSON.stringify({format:'gamebrain-timing-1',...state,markers,tests},null,2)+'\n',
    'edit/markers.csv':'frame,seconds,fps,label\r\n'+markers.map(m=>
      m.frame+','+m.seconds+','+fps+','+m.labels.join(' / ')+'\r\n').join(''),
    'edit/cues.vtt':'WEBVTT\n\n'+captionText(cues)+'\n',
    'edit/blender_markers.py':blender(fps,markers),
    ...(game&&gameScripts(state,tests))
  };
  return Object.fromEntries(Object.entries(files).map(([key,value])=>[key,Buffer.from(value)]));
}

function cases({frames,proposed,cue,tap,buffer,skip}){
  const tests=[];
  for(const [version,at] of [['A',proposed],['B',cue]]){
    const push=(label,press,consumed)=>{
      if(press<0||press>=frames)return;
      const {trigger}=trial(at,press,buffer,consumed);
      tests.push({version,label,cue:at,press,skip:consumed,expected:trigger??-1});
    };
    push('rehearsal',tap,skip);
    push('on cue',at,false);
    push('consumed',at,true);
    push('after',at+1,false);
    push('first accepted',at-buffer,false);
    push('too early',at-buffer-1,false);
  }
  return tests;
}

function blender(fps,markers){
  return `"""Add missing markers to the active scene. No file writes or frame rate changes."""
import bpy

scene = bpy.context.scene
rate = scene.render.fps / scene.render.fps_base
if abs(rate - ${fps}) > 0.0005:
    raise ValueError("Set a copy of the scene to ${fps} fps before adding these markers")

points = ${JSON.stringify(markers.map(m=>[m.frame,'GB '+m.labels.join(' / ')]))}
placements = [(scene.frame_start + offset, name) for offset, name in points]
if any(at > scene.frame_end for at, _ in placements):
    raise ValueError("Extend the scene end to include all markers")
existing = {(marker.frame, marker.name) for marker in scene.timeline_markers}
for at, name in placements:
    if (at, name) not in existing:
        scene.timeline_markers.new(name, frame=at)
`;
}

function instructions(state){
  return `# GameBrain cue rehearsal

${summary(state)}

All times use the start of the shot as frame zero. The shot contains ${state.frames} frames.
A is the proposal. B is the alternative you chose to test. Neither is an approval.
Use timing.json for integer frame numbers. The rate is the decimal you entered.
Seconds and WebVTT timestamps are rounded for display.

## Editing

- Read edit/markers.csv in frame order. Multiple events can share a frame.
- Load edit/cues.vtt as a temporary subtitle track. Each marker lasts one frame.
- In a copy of your Blender scene, set the start frame, end frame and rate first.
  Open edit/blender_markers.py in the Text Editor. Review and run the script.
  The script maps frame zero to the scene start, checks the rate and adds missing markers.
  It leaves existing markers alone and does not save the scene.
${state.mode==='input'?`
## Game controls

These are single-press rules for your engine. The times are shot frames, independent of physics ticks.
In the active shot, create one GameBrainPress for each new button-down edge.
Pass the cue, press frame, buffer and whether Skip consumed that press.
Call the step method with the current shot frame. A true result means perform one action now.
If playback crosses a frame between polls, the event is delivered on the next poll within the shot.
Retire the object at the end of the shot. Start a fresh one after a seek or replay.
The test cases use -1 for a dropped press.

- Web or Three.js · import web/press.mjs. Run node web/check.mjs to check both versions.
- Godot 4 · copy godot/press.gd or run godot --headless --path godot --script res://check.gd here.
- Unity · add dotnet/GameBrainPress.cs. Call GameBrainPress.Check() in an isolated C# test.
- Unreal · include cpp/GameBrainPress.h. Call GameBrainPress::Check() in a C++ test.
  The portable header has no Unreal or platform dependencies.

Check the controls on actual devices. These checks operate on your timing model and have no access to game code or input hardware.
`:''}`;
}

export async function sendTiming(response,settings,body){
  const files=timingFiles(settings,body);
  response.writeHead(200,{'Content-Type':'application/zip','Content-Disposition':'attachment; filename="GameBrain-timing.zip"'});
  await writeProjectZip(response,files);
}
