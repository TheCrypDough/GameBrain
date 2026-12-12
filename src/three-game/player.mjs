import * as T from 'three';
import { scenery } from './scenery.mjs';

// gameOptions and makeGame live in a separate, replaceable script in the game frame.
const el = id => document.getElementById(id);
const keys = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'action', ArrowUp: 'action', KeyW: 'action' };
const controls = ['left', 'action', 'right'];
const palettes = {
  dusk: ['#292162','#ac5078','#fdaf76','#503764','#ffdd85'],
  lagoon: ['#063757','#127888','#8ddfc1','#114762','#ffe586'],
  space: ['#060e2d','#34265c','#7c599a','#201b49','#85faed'],
  dawn: ['#35478b','#df8785','#ffdca2','#52608f','#fff1ad']
};

const canvas = el('world');
const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
if (gl) start(new T.WebGLRenderer({ canvas, context: gl, antialias: true }));
else {
  el('result').textContent = '3D unavailable';
  el('status').textContent = 'Use a browser with WebGL 2 and graphics acceleration.';
  el('reset').disabled = true;
}

function background(colors) {
  const sheet = document.createElement('canvas');
  sheet.width = 1440; sheet.height = 960;
  const ctx = sheet.getContext('2d');
  const sky = ctx.createLinearGradient(0, 0, 0, 960);
  [0,.37,.63,1].forEach((stop, i) => sky.addColorStop(stop, colors[i]));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1440, 960);
  let seed = 231;
  function rand() { seed = seed * 48271 % 2147483647; return seed / 2147483647; }
  for (let i = 0; i < 560; i++) {
    ctx.fillStyle = rand() < .12 ? '#fff9d9aa' : '#fff9d963';
    ctx.beginPath(); ctx.arc(rand()*1440, rand()*650, .45 + rand()*1.25, 0, Math.PI*2); ctx.fill();
  }
  for (let layer = 0; layer < 5; layer++) {
    ctx.beginPath(); ctx.moveTo(0, 960);
    for (let i = 0; i <= 48; i++) {
      const x = i/48;
      const y = 620 + layer*60 - Math.abs(x-.5)*460 + Math.sin(x*20 + layer*3)*35 - rand()*68;
      ctx.lineTo(x*1440, y);
    }
    ctx.lineTo(1440,960);
    ctx.fillStyle = colors[3] + (layer < 2 ? '4a' : '70');
    ctx.fill();
  }
  const texture = new T.CanvasTexture(sheet);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

function start(renderer) {
  const colors = palettes[gameOptions.palette];
  document.documentElement.style.setProperty('--accent', colors[4]);
  document.title = el('title').textContent = gameOptions.title;
  el('goal').textContent = gameOptions.goal;
  for (const name of controls) el(name).textContent = gameOptions[name];
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const sky = background(colors);
  let g, scene, camera, done, moves, lastTime, elapsed, stage;
  const press = new Map();
  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65));
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / Math.max(1, innerHeight);
    camera.fov = Math.max(45, T.MathUtils.radToDeg(2 * Math.atan(.35 / camera.aspect)));
    camera.updateProjectionMatrix();
  }
  function release(key) {
    const name = press.get(key);
    press.delete(key);
    if (name && ![...press.values()].includes(name)) {
      g.held[name] = false; el(name).classList.remove('pressed');
    }
  }
  function releaseAll() { for (const key of press.keys()) release(key); }
  function finish(state, text) {
    if (done) return;
    done = true;
    releaseAll();
    el('result').textContent = state;
    el('status').textContent = String(text || (state === 'Won' ? 'You did it!' : 'Try again')).slice(0, 200);
    document.body.classList.add('done');
    for (const name of controls) el(name).disabled = true;
  }
  function problem(error) {
    stage = null;
    done = false;
    finish('Game error', String(error?.message || error));
    // Expose runtime faults to the independent browser check, including faults inside an input.
    throw error;
  }
  function dispose() {
    if (!scene) return;
    const resources = new Set();
    scene.traverse(obj => {
      if (obj.geometry) resources.add(obj.geometry);
      if (obj.shadow) resources.add(obj.shadow);
      if (obj.material) for (const mat of [obj.material].flat()) {
        if (!mat) continue;
        resources.add(mat);
        for (const tex of Object.values(mat)) if (tex?.isTexture && tex !== sky) resources.add(tex);
      }
    });
    for (const resource of resources) resource.dispose();
  }
  function mesh(geometry,x,y,z,color) {
    const material = new T.MeshStandardMaterial({ color, roughness: .64, metalness: .06, flatShading: true });
    const object = new T.Mesh(geometry, material);
    object.position.set(x,y,z);
    object.castShadow = object.receiveShadow = true;
    scene.add(object);
    return object;
  }
  function reset() {
    releaseAll();
    dispose();
    done = false; moves = 0; elapsed = 0;
    document.body.classList.remove('done');
    el('moves').textContent = '0';
    el('score').textContent = '0';
    el('result').textContent = 'Ready';
    el('status').textContent = '';
    scene = new T.Scene();
    scene.background = sky;
    camera = new T.PerspectiveCamera(45, 1, .05, 400);
    camera.position.set(0, 7, 11);
    camera.lookAt(0, 1.7, 0);
    resize();
    const sun = new T.DirectionalLight(0xffedd9, 2.35);
    sun.position.set(5,9,5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(512,512);
    sun.shadow.normalBias = .025;
    sun.shadow.bias = -.00025;
    const rim = new T.DirectionalLight(colors[2], 3);
    rim.position.set(-4,4,-5);
    scene.add(sun, rim, new T.HemisphereLight(0xfff6ff, 0x9788c8, 1.65));
    g = { scene, camera, held: { left: false, right: false, action: false },
      box: (x,y,z,w,h,d,color) => mesh(new T.BoxGeometry(w,h,d),x,y,z,color),
      ball: (x,y,z,r,color) => mesh(new T.SphereGeometry(r,20,14),x,y,z,color),
      cone: (x,y,z,r,h,color) => mesh(new T.ConeGeometry(r,h,12),x,y,z,color),
      cylinder: (x,y,z,r1,r2,h,color) => mesh(new T.CylinderGeometry(r1,r2,h,24),x,y,z,color),
      say: value => { if (!done) el('status').textContent = String(value).slice(0,160); },
      score: value => { el('score').textContent = String(value).slice(0,9); },
      win: text => finish('Won', text), lose: text => finish('Lost', text) };
    stage = scenery(g);
    try {
      makeGame(g, T);
      stage.sync();
      if (done) throw new Error('The game ended before its first move.');
      if (!controls.every(key => typeof g[key] === 'function')) throw new Error('Define g.left, g.action and g.right.');
      let drawn = false;
      scene.traverseVisible(obj => { if (obj.isMesh || obj.isPoints || obj.isLine || obj.isSprite) drawn = true; });
      if (!drawn) throw new Error('Add visible objects to the scene.');
      renderer.render(scene, camera);
      for (const name of controls) el(name).disabled = false;
      lastTime = performance.now();
    } catch (error) { problem(error); }
  }
  function act(name, ...args) {
    if (done || !g[name]) return;
    try {
      g[name](...args);
      stage.sync();
      renderer.render(scene, camera);
      el('moves').textContent = ++moves;
      if (!done) el('result').textContent = 'Playing';
    } catch (error) { problem(error); }
  }
  function hold(key, name) {
    if (done) return;
    press.set(key, name); g.held[name] = true; el(name).classList.add('pressed');
  }
  function frame(time) {
    if (!stage?.moving && (done || !g.update)) return;
    try {
      const dt = Math.min(.05, Math.max(0, (time - lastTime)/1000));
      lastTime = time;
      elapsed += dt;
      if (!done && g.update) {
        g.update(dt, elapsed);
        stage.sync();
      }
      stage?.animate(dt, elapsed);
      renderer.render(scene, camera);
    } catch (error) { problem(error); }
  }
  for (const name of controls) {
    const button = el(name);
    button.onpointerdown = event => hold(event.pointerId, name);
    button.onclick = () => act(name);
  }
  addEventListener('pointerup', event => release(event.pointerId));
  addEventListener('pointercancel', event => release(event.pointerId));
  addEventListener('keyup', event => release(event.code));
  addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'KeyR' && !event.repeat) reset();
    const name = keys[event.code];
    if (!name) return;
    event.preventDefault();
    if (!event.repeat) { hold(event.code, name); act(name); }
  });
  canvas.onpointerdown = event => {
    canvas.focus();
    act('tap', event.clientX / innerWidth * 2 - 1, 1 - event.clientY / innerHeight * 2);
  };
  el('reset').onclick = reset;
  addEventListener('blur', releaseAll);
  addEventListener('resize', () => { resize(); renderer.render(scene, camera); });
  reset();
  renderer.setAnimationLoop(frame);
}
