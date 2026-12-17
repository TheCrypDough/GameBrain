import * as T from 'three';
import { makeCharacter, performance as animate } from './model.mjs';
import { unpack } from './portable-data.mjs';

const data = JSON.parse(new TextDecoder().decode(unpack('readings.json')));
const el = id => document.getElementById(id);
const tracks = [data.source, data.other];
const opening = track => track.opening ?? track;
const canvas = document.querySelector('canvas');
const audio = document.querySelector('audio');
const slider = el('frame');
const transport = el('play');
const loop = el('clip');
const sound = el('sound');
const view = el('view');
let zoomed = false;
let frame = data.focus;
const format = n => String(n).padStart(2,'0');

// Use a single WebGL context for the two rigs. Both mixers are sampled on
// the same clock so only the measured mouth tracks differ.
function setup() {
  const renderer = new T.WebGLRenderer({ canvas, antialias:true, alpha:true });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.setScissorTest(true);
  const camera = new T.OrthographicCamera(-1,1,3.3,.2,.1,30);
  camera.position.z = 9;
  const scenes = tracks.map(track => {
    const scene = new T.Scene();
    const rig = makeCharacter(T,data.look);
    rig.base.rotation.y = -.09;
    scene.add(rig.base, new T.HemisphereLight('#fff3da','#6679a8',1.3));
    for (const [color, intensity, x, y, z] of [
      ['#ffe5c6',2.3,-3.5,4,5], ['#ffbf57',3.6,-3.4,2,-3.2], ['#91dcff',3,3.4,1,-2]
    ]) {
      const light = new T.DirectionalLight(color,intensity);
      light.position.set(x,y,z);
      scene.add(light);
    }
    const mixer = new T.AnimationMixer(rig.base);
    mixer.clipAction(animate(T,rig,data.pose,track)).play();
    return { scene, mixer };
  });
  function draw() {
    const density = Math.min(2,window.devicePixelRatio || 1);
    const w = Math.max(1,Math.round(canvas.clientWidth * density / 2));
    const h = Math.max(1,Math.round(canvas.clientHeight * density));
    if (canvas.width !== w*2 || canvas.height !== h) renderer.setSize(w*2,h,false);
    const aspect = w/h;
    const height = Math.max(zoomed ? .94 : 1.93, (zoomed ? .95 : 1.76)/aspect);
    const center = zoomed ? 1.81 : 1.96;
    camera.left = -height*aspect/2;
    camera.right = -camera.left;
    camera.top = center+height/2;
    camera.bottom = center-height/2;
    camera.updateProjectionMatrix();
    for (const [i,{scene,mixer}] of scenes.entries()) {
      renderer.setViewport(i*w,0,w,h);
      renderer.setScissor(i*w,0,w,h);
      mixer.setTime((frame-1)/24);
      renderer.render(scene,camera);
    }
  }
  return draw;
}

function track() {
  const base = [];
  const changed = [];
  for (let i=0;i<96;i++) {
    const a = opening(data.source)[i];
    const b = opening(data.other)[i];
    const difference = a !== b || data.source.width?.[i] !== data.other.width?.[i];
    (difference ? changed : base).push('M' + (i*10+5) + ' 60v-' + (3 + Math.max(a,b)*.52));
  }
  el('baseline').setAttribute('d',base.join(''));
  el('different').setAttribute('d',changed.join(''));
}

let draw = () => {};
function fallback() {
  el('notice').textContent = '3D preview unavailable. Step through the measurements using the timeline.';
  canvas.closest('.screen').hidden = true;
  view.hidden = true;
  draw = () => {};
}
try {
  draw = setup();
  canvas.addEventListener('webglcontextlost',fallback);
  new ResizeObserver(() => draw()).observe(canvas);
} catch { fallback(); }

function show(at) {
  frame = Math.min(96,Math.max(at,1));
  slider.value = frame;
  slider.setAttribute('aria-valuetext','Frame ' + frame + ' of 96');
  el('counter').textContent = format(frame) + ' / 96';
  for (const [i, key] of ['a','b'].entries()) {
    el(key).textContent = opening(tracks[i])[frame-1] + '% open';
    if (tracks[i].width) el(key+'w').textContent = tracks[i].width[frame-1] + '% wide';
  }
  el('back').disabled = frame === 1;
  el('next').disabled = frame === 96;
  draw();
}

el('version').textContent = 'Godot ' + data.version.split('.').slice(0,2).join('.');
el('build').textContent = 'Test build · Godot ' + data.version;
el('difference').textContent = data.changed
  ? 'The bars show mouth opening. Amber marks a difference in opening or width. ' + data.changed + ' of 96 rounded poses changed at 30 fps.'
  : 'The bars show mouth opening. All 96 poses matched to the nearest percent.';
el('audio-help').textContent = data.voiced
  ? 'The same pinned recording accompanies both imports. The engine test itself ran without sound.'
  : 'This file includes no recording. The engine test ran without sound.';
const closed = opening(data.source)[data.focus-1] === 0 && opening(data.other)[data.focus-1] > 0;
el('direction').textContent = closed
  ? 'At frame ' + data.focus + ' the lips close only on the left. ' +
    (data.voiced ? 'Does that brief pause fit the voice?' : 'Step through the frames on either side.')
  : data.changed ? 'Watch frame ' + data.focus + '. Does the change still stand out at normal speed?'
    : 'Both imports match to the nearest percent. Watch the same gesture twice and check its timing.';
el('peak').textContent = (data.changed ? 'Peak' : 'Focus') + ' · ' + data.focus;
el('mark').textContent = 'Team mark · ' + data.mark;
el('mark').hidden = data.mark === data.focus;
track();
show(frame);

let current;
let animation;
let paused = false;
if (data.voiced) {
  const uri = URL.createObjectURL(new Blob([unpack('take.bin')],{ type:'audio/wav' }));
  audio.src = uri;
  sound.hidden = false;
  sound.addEventListener('click', () => {
    audio.muted = !audio.muted;
    sound.textContent = audio.muted ? 'Unmute' : 'Mute';
  });
  window.addEventListener('pagehide', e => { if (!e.persisted) URL.revokeObjectURL(uri); });
}

function stop() {
  cancelAnimationFrame(animation);
  audio.pause();
  current = undefined;
  paused = false;
  transport.textContent = 'Play take';
  loop.textContent = 'Replay 1 second';
}

function seek(at) {
  stop();
  show(at);
}

function tick(now) {
  if (!current) return;
  const { start, end, returnTo } = current;
  let elapsed = Math.max(0,now - current.epoch) / 1000 + start;
  if (current.audio && !audio.ended && !audio.paused && audio.readyState >= 2) {
    elapsed = audio.currentTime;
    current.epoch = now - (elapsed-start)*1000;
  }
  if (elapsed >= end) return seek(returnTo ?? 96);
  const next = Math.max(1, Math.floor(elapsed*24) + 1);
  if (next !== frame) show(next);
  animation = requestAnimationFrame(tick);
}

function run(short) {
  if (current) {
    const { returnTo } = current;
    seek(returnTo ?? frame);
    if (short === Boolean(returnTo)) {
      if (!short) {
        paused = true;
        transport.textContent = 'Resume';
      }
      return;
    }
  }
  const focus = frame;
  const first = short ? Math.max(1,Math.min(73,frame-11)) : paused ? frame : 1;
  paused = false;
  transport.textContent = 'Play take';
  const start = (first-1)/24;
  const pass = current = { start, end:short ? start+1 : 4, returnTo:short ? focus : undefined,
    epoch:performance.now(), audio:data.voiced && !(start >= audio.duration) };
  show(first);
  if (short) loop.textContent = 'Stop replay';
  else transport.textContent = 'Pause';
  if (pass.audio) {
    audio.currentTime = start;
    void audio.play().catch(() => {
      if (current !== pass) return;
      pass.audio = false;
      el('notice').textContent = 'The recording could not play. Showing the motion silently.';
    });
  }
  animation = requestAnimationFrame(tick);
}
view.addEventListener('click', () => {
  zoomed = !zoomed;
  view.setAttribute('aria-pressed',String(zoomed));
  draw();
});
transport.addEventListener('click',()=>run(false));
loop.addEventListener('click',()=>run(true));
el('next').addEventListener('click',()=>seek(frame+1));
el('back').addEventListener('click',()=>seek(frame-1));
el('peak').addEventListener('click',()=>seek(data.focus));
el('mark').addEventListener('click',()=>seek(data.mark));
slider.addEventListener('input',()=>seek(Number(slider.value)));
document.addEventListener('visibilitychange',()=>{ if (document.hidden) stop(); });
window.addEventListener('pagehide',stop);
