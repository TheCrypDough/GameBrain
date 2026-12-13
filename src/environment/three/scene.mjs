import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadCoastalWaves, loadRegionalWater, parseEnvironment, sampleEnvironment, sampleRegionalDepth, sampleWind } from './environment-sampler.mjs';
import { landscape } from './landscape.mjs';
import { flightMap } from './flight-map.mjs';
import { createFlightGame } from './flight-game.mjs';
import { pilot } from './pilot.mjs';
import { weather } from './weather.mjs';
import { wearableCloth } from './live-cloth.mjs';
import { garmentFittingObject } from './garment-fitting.mjs';

const element = id => document.getElementById(id);
const status = element('status');
const controls = document.querySelectorAll('button, input');
for (const control of controls) control.disabled = true;

const embedded = Boolean(element('file:environment-build.json'));
function embeddedFile(name) {
  const source = element('file:' + name);
  if (!source) throw new Error('Missing embedded file ' + name);
  const encoded = source.textContent;
  const chunks = [];
  for (let start = 0; start < encoded.length; start += 65536) {
    const data = atob(encoded.slice(start, start + 65536));
    const bytes = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i);
    chunks.push(bytes);
  }
  return new Blob(chunks, { type: name.endsWith('.png') ? 'image/png' : 'application/octet-stream' });
}

if (embedded) {
  const models = new Map();
  THREE.DefaultLoadingManager.setURLModifier(url => {
    if (!url.endsWith('.glb')) return url;
    const name = url.replace(/^\.\//u, '');
    if (!models.has(name)) models.set(name, URL.createObjectURL(embeddedFile(name)));
    return models.get(name);
  });
}

async function read(name, type = 'json') {
  const result = embedded ? new Response(embeddedFile(name)) : await fetch('./' + name);
  if (!result.ok) throw new Error('Could not load ' + name + '.');
  return result[type]();
}

function compareWeather(profile, other, time) {
  const takes = [profile.keyframes, parseEnvironment(JSON.stringify({ ...profile, keyframes: other })).keyframes];
  const buttons = [element('primary-take'), element('other-take')];
  function choose(index) {
    const keys = takes[index];
    profile.keyframes = keys;
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
    const peak = field => keys.reduce((a, b) => b[field] > a[field] ? b : a).at;
    const end = keys.at(-1).at;
    const cues = new Map([[0, 'Start']]);
    if (peak('rain') > 0) cues.set(peak('rain'), 'Peak rain');
    if (!cues.has(peak('waveHeight'))) cues.set(peak('waveHeight'), 'High waves');
    if (cues.size < 3 && !cues.has(end)) cues.set(end, 'End');
    element('cues').replaceChildren(...[...cues].sort(([a], [b]) => a - b).map(([at, label]) => {
      const button = document.createElement('button');
      button.textContent = label;
      button.title = at + ' seconds';
      button.addEventListener('click', () => {
        time.value = at;
        time.dispatchEvent(new Event('input'));
      });
      return button;
    }));
  }
  buttons.forEach((button, i) => button.addEventListener('click', () => {
    choose(i);
    time.dispatchEvent(new Event('input'));
  }));
  choose(0);
  element('takes').hidden = false;
}

function createBuoy(wearer) {
  const boat = new THREE.Group();
  const hull = new THREE.Mesh(wearer ? new THREE.BoxGeometry(1.30, .48, 1.80) : new THREE.BoxGeometry(1.02, 0.49, 1.52),
    new THREE.MeshStandardMaterial({ color: 0xdc733d, roughness: 0.57 }));
  boat.add(hull);
  if (wearer) {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.30, .14, 1.80),
      new THREE.MeshStandardMaterial({ color: 0xb6a185, roughness: .83 }));
    deck.position.y = .285;
    boat.add(deck);
    return boat;
  }
  const cue = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 1.25, 7), new THREE.MeshStandardMaterial({ color: 0xffffff }));
  cue.position.y = 0.74;
  boat.add(cue);
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 6), new THREE.MeshBasicMaterial({ color: 0xfcc876 }));
  light.position.y = 1.3;
  boat.add(light);
  return boat;
}

function wireControls(reset, switchMode, inspect, unlock) {
  const keyboard = new Set();
  const pointers = new Map();
  const taps = new Map();
  const keys = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
    KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
  window.addEventListener('keydown', event => {
    if (element('flight-map').open || event.target.closest('input, textarea, select, [contenteditable="true"]') ||
        event.altKey || event.metaKey || event.ctrlKey) return;
    if (keys[event.code]) {
      event.preventDefault();
      keyboard.add(event.code);
    }
    if (document.body.dataset.trial) return;
    if (event.code === 'KeyR' && !event.repeat) reset();
    if (event.code === 'KeyF' && !event.repeat) switchMode();
    if (event.code === 'KeyC' && !event.repeat) inspect();
    if (event.code === 'KeyM' && !event.repeat && !document.body.hasAttribute('data-pilot') && !element('map-open').hidden) element('map-open').click();
    unlock();
  });
  window.addEventListener('keyup', event => keyboard.delete(event.code));
  window.addEventListener('blur', () => {
    keyboard.clear();
    pointers.clear();
    taps.clear();
    for (const button of document.querySelectorAll('[data-held]')) button.removeAttribute('data-held');
  });
  for (const button of document.querySelectorAll('[data-direction]')) {
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, button.dataset.direction);
      taps.set(button.dataset.direction, performance.now() + 125);
      button.setAttribute('data-held', '');
    });
    button.addEventListener('click', event => {
      if (event.detail === 0) taps.set(button.dataset.direction, performance.now() + 125);
    });
    button.addEventListener('lostpointercapture', event => {
      pointers.delete(event.pointerId);
      button.removeAttribute('data-held');
    });
  }
  window.addEventListener('pointerdown', unlock, { once: true });
  const move = new THREE.Vector2();
  return () => {
    const held = new Set([...keyboard].map(key => keys[key]).concat([...pointers.values()]));
    const now = performance.now();
    for (const [direction, until] of taps) {
      if (until > now) held.add(direction);
      else taps.delete(direction);
    }
    return move.set(Number(held.has('right')) - Number(held.has('left')), Number(held.has('down')) - Number(held.has('up')))
      .clampLength(0, 1);
  };
}

async function start() {
  const [manifest, timeline] = await Promise.all([read('environment-build.json'), read('environment.json', 'text')]);
  const profile = parseEnvironment(timeline);
  const course = manifest.files['flight-course.json'] && await read('flight-course.json');
  const geography = manifest.files['geography.json'] ? await read('geography.json') : null;
  const [grid, plantings, coastal, regional, clothModel, fitted, relief] = await Promise.all([
    geography && read('terrain.json').then(receipt => receipt.grid),
    geography?.foliage && read('foliage.json'),
    geography?.coastalWaves && read('coastal-waves.bin', 'arrayBuffer').then(bytes => loadCoastalWaves(new Uint8Array(bytes), geography.coastalWaves)),
    geography?.regionalWater && read('regional-water.bin', 'arrayBuffer').then(bytes => loadRegionalWater(new Uint8Array(bytes), geography.regionalWater)),
    profile.cloth && read('live-cloth.json'),
    profile.garment && Promise.all([read('fitting.json'), read('body-motion.bin', 'arrayBuffer'), read('fitting-build.json'),
      new GLTFLoader().loadAsync('./garment.glb')]),
    geography?.flightMap && read('flight-map.png', 'blob').then(blob => createImageBitmap(blob))
      .catch(() => null)
  ]);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(1.35, window.devicePixelRatio || 1));
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', 'Three.js environment view');
  element('view').append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(59, 1, 0.12, 6500);
  const land = await landscape(scene, geography, grid, plantings, profile.waterLevel);
  const conditions = weather(renderer, scene, profile, land, coastal, regional);
  const boat = createBuoy(Boolean(clothModel || fitted));
  const mounted = fitted ? garmentFittingObject(fitted[0], new Float32Array(fitted[1]), fitted[3].scene) : null;
  if (mounted) boat.add(mounted.group);
  const cloth = mounted ?? (clothModel && wearableCloth(boat, clothModel));
  const clothName = mounted ? 'Garment' : 'Cape';
  const mount = fitted?.[0]?.mount;
  const windOrigin = geography?.placement ?? { east: 0, north: 0 };
  scene.add(boat);
  const flight = new THREE.Vector3();
  const velocity = new THREE.Vector2();
  const next = new THREE.Vector2();
  const limit = (regional ? land.bounds : land.water).clone().expandByScalar(-0.7);
  const skipper = pilot({ scene, camera, land, conditions, profile, buoy: boat, flightCourse: Boolean(course), rescue: manifest.rescue,
    afloat: geography && ((x, z) => {
      if (x < limit.min.x || x > limit.max.x || z < limit.min.y || z > limit.max.y || !land.loadedAt(x, z)) return false;
      const ground = land.height(x, z);
      return Number.isFinite(ground) && ground < profile.waterLevel - .3 &&
        (!regional || sampleRegionalDepth(regional, x, -z) > .3);
    }) });
  if (regional) land.trackBuoy(boat.position);
  const cameraOffset = regional ? new THREE.Vector3(6, 7, 11) : new THREE.Vector3(16, 16, 25);
  const target = new THREE.Vector3();
  const eyeOffset = new THREE.Vector3(1.92, 1.42, 3.02);
  const clothWind = new THREE.Vector3(), clothGravity = new THREE.Vector3();
  const wearPoint = new THREE.Vector3(), lastWearPoint = new THREE.Vector3();
  const wearVelocity = new THREE.Vector3(), lastWearVelocity = new THREE.Vector3();
  const wearAcceleration = new THREE.Vector3(), accelerationSample = new THREE.Vector3();
  const toLocal = new THREE.Quaternion();
  const clothView = element('cloth-view');
  const clothState = element('cloth-state');
  clothView.hidden = clothState.hidden = !cloth;
  clothState.setAttribute('aria-label', `${clothName} conditions`);
  const initial = geography ? new THREE.Vector3() : new THREE.Vector3(-7, 0, 4);
  let flying = false;
  let inspecting = false;
  updateClothView();
  let running = true;
  let time = 0;
  let then;
  let wearSamples = 0;
  let lastHud = -1;
  const slider = element('time');
  const play = element('play');
  slider.max = profile.keyframes.at(-1).at;
  if (manifest.files['alternate-weather.json']) compareWeather(profile, await read('alternate-weather.json'), slider);
  element('title').textContent = manifest.title;
  document.title = manifest.title;
  const credits = [[manifest.credit, manifest.rights], ...(fitted?.[2].credits ?? []).map(({ title, credit, rights }) => [title, credit, rights])];
  const credit = credits.map(parts => parts.filter(Boolean).join(' · ')).filter(Boolean).join('\n');
  if (credit || manifest.files['terrain-credits.txt']) {
    element('credits').hidden = false;
    element('credit-text').textContent = credit;
    if (embedded && manifest.files['terrain-credits.txt']) {
      element('credit-text').textContent += '\n' + await read('terrain-credits.txt', 'text');
    } else element('terrain-credits').hidden = !manifest.files['terrain-credits.txt'];
  }

  function cameraView() {
    if (flying) {
      camera.position.copy(flight);
      target.copy(flight).add(new THREE.Vector3(0, -43, -88));
    } else if (inspecting) {
      camera.position.copy(boat.position).add(eyeOffset);
      target.copy(boat.position).add(new THREE.Vector3(0, mount?.centreHeight ?? 1.04, .02));
    } else {
      target.set(boat.position.x, profile.storm ? profile.waterLevel + cameraOffset.y * 0.425 : boat.position.y, boat.position.z);
      camera.position.set(boat.position.x, profile.waterLevel, boat.position.z).add(cameraOffset);
    }
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }

  function updatePlay() {
    play.textContent = running ? 'Pause weather' : 'Play weather';
    play.setAttribute('aria-pressed', String(running));
  }

  function reset() {
    if (skipper.active && !skipper.reset()) skipper.toggle(false);
    resetWorld();
  }

  function resetWorld() {
    time = 0;
    then = undefined;
    slider.value = '0';
    conditions.seek();
    velocity.set(0, 0);
    boat.position.copy(initial);
    boat.position.y = profile.waterLevel + 0.07;
    boat.rotation.set(0, 0, 0);
    wearSamples = 0;
    if (cloth) { cloth.sim.reset(); cloth.paint(); }
    if (flying) flight.set(initial.x, profile.waterLevel + 92, initial.z);
    cameraView();
  }

  function switchMode() {
    if (skipper.active) return;
    flying = !flying;
    inspecting = false;
    updateClothView();
    if (flying) flight.set(boat.position.x, profile.waterLevel + 92, boat.position.z);
    element('view-mode').textContent = flying ? 'Return to buoy' : 'Fly over';
    velocity.set(0, 0);
    cameraView();
  }

  function updateClothView() {
    clothView.textContent = inspecting ? 'Return to wide view' : `Inspect ${clothName.toLowerCase()}`;
    clothView.setAttribute('aria-pressed', String(inspecting));
  }

  function inspectCloth() {
    if (skipper.active || !cloth) return;
    inspecting = !inspecting;
    flying = false;
    element('view-mode').textContent = 'Fly over';
    updateClothView();
    cameraView();
  }

  function resize() {
    const { clientWidth, clientHeight } = document.documentElement;
    if (!clientWidth || !clientHeight) return;
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(clientWidth, clientHeight, false);
    conditions.resize();
  }

  const motion = wireControls(reset, switchMode, inspectCloth, conditions.unlock);
  const map = element('flight-map');
  const navigate = flightMap(renderer, land, () => flying ? flight : boat.position, (x, ground, z) => {
    if (!flying) switchMode();
    flight.set(x, Math.max(profile.waterLevel, ground) + 92, z);
    cameraView();
  }, relief);
  let started = false;
  function startExperience() {
    if (started) return;
    started = true;
    window.parent.postMessage({ type: 'gamebrain:experience', phase: 'start' }, '*');
  }
  window.addEventListener('pointerdown', startExperience, { once: true });
  window.addEventListener('keydown', event => {
    if (/^(?:Arrow|Key[WASDFR])/u.test(event.code) || (navigate && event.code === 'KeyM') || (cloth && event.code === 'KeyC')) startExperience();
  });
  element('reset').addEventListener('click', reset);
  let channelWarning = '';
  function board() {
    if (!skipper.toggle(!skipper.active)) {
      channelWarning = 'Too shallow or narrow for this boat. Place the launch in deeper water.';
      status.textContent = channelWarning;
      return;
    }
    channelWarning = '';
    flying = inspecting = false;
    element('view-mode').textContent = 'Fly over';
    updateClothView();
    resetWorld();
  }
  element('helm-toggle').addEventListener('click', board);
  element('view-mode').addEventListener('click', switchMode);
  clothView.addEventListener('click', inspectCloth);
  play.addEventListener('click', () => {
    running = !running;
    updatePlay();
    conditions.unlock();
  });
  slider.addEventListener('input', () => {
    running = false;
    time = slider.valueAsNumber;
    conditions.seek();
    wearSamples = 0;
    if (cloth) { cloth.sim.reset(sampleEnvironment(profile, time).rain); cloth.paint(); }
    updatePlay();
  });
  window.addEventListener('resize', resize);
  for (const control of controls) control.disabled = false;
  reset();
  resize();
  status.textContent = '';
  const game = course && createFlightGame({
    course, scene, land, camera, profile, conditions, motion, boat, relief, startExperience
  });
  if (manifest.atSea && !game) board();

  function step(now) {
    const interval = then === undefined ? 0 : Math.max(0, (now - then) / 1000);
    const delta = Math.min(0.05, interval);
    then = now;
    if (game?.active) {
      game.step(interval);
      requestAnimationFrame(step);
      return;
    }
    if (map.open) {
      navigate();
      requestAnimationFrame(step);
      return;
    }
    if (running && !(skipper.active && skipper.waiting)) time += delta;
    const state = sampleEnvironment(profile, time);
    const focus = skipper.active ? skipper.position : flying ? flight : boat.position;
    conditions.update(state, camera, running, focus, boat.position, velocity);
    const input = motion();
    let availability;
    if (skipper.active) {
      availability = skipper.step(input, delta, state);
    } else if (flying && input.lengthSq()) {
      const x = THREE.MathUtils.clamp(flight.x + input.x * 145 * delta, land.bounds.min.x, land.bounds.max.x);
      const z = THREE.MathUtils.clamp(flight.z + input.y * 145 * delta, land.bounds.min.y, land.bounds.max.y);
      if (land.resident(x, z)) {
        flight.x = x;
        flight.z = z;
        const floor = Math.max(profile.waterLevel, land.height(x, z));
        flight.y = Math.max(floor + 20, THREE.MathUtils.lerp(flight.y, floor + 92, Math.min(1, delta * 3)));
      }
    } else if (!flying) {
      const blend = 1 - Math.exp(-4.5 * delta);
      velocity.x += (input.x * 5.0 + state.currentEast * 0.62 - velocity.x) * blend;
      velocity.y += (input.y * 5.0 - state.currentNorth * 0.62 - velocity.y) * blend;
      next.set(boat.position.x + velocity.x * delta, boat.position.z + velocity.y * delta).clamp(limit.min, limit.max);
      const ground = land.height(next.x, next.y);
      if (ground < profile.waterLevel - 0.19 && (!regional || (Number.isFinite(ground) &&
          land.loadedAt(next.x, next.y) && sampleRegionalDepth(regional, next.x, -next.y) > 0.19))) {
        boat.position.x = next.x;
        boat.position.z = next.y;
      } else {
        velocity.set(0, 0);
      }
      const x = boat.position.x;
      const z = boat.position.z;
      const height = conditions.waveAt(x, -z);
      boat.position.y += (height + 0.13 - boat.position.y) * Math.min(delta * 12, 1);
      boat.rotation.x = THREE.MathUtils.clamp((conditions.waveAt(x, -z - 0.55) - conditions.waveAt(x, -z + 0.55)) * 0.62, -0.42, 0.42);
      boat.rotation.z = THREE.MathUtils.clamp((conditions.waveAt(x + 0.44, -z) - conditions.waveAt(x - 0.44, -z)) * 0.74, -0.42, 0.42);
    }
    if (cloth && !skipper.active && delta > 0) {
      const wind = sampleWind(profile, state, windOrigin.east + boat.position.x, windOrigin.north - boat.position.z);
      toLocal.copy(boat.quaternion).invert();
      clothWind.set(wind.east, 0, -wind.north);
      clothGravity.set(0, -9.81, 0);
      if (mount) {
        // The raised mount rides the buoy's heave and rotation. Sample its world motion,
        // then apply relative airflow and apparent gravity in the garment frame.
        wearPoint.set(0, mount.centreHeight, 0).applyQuaternion(boat.quaternion).add(boat.position);
        if (wearSamples === 0) { wearVelocity.set(0, 0, 0); wearAcceleration.set(0, 0, 0); }
        else wearVelocity.subVectors(wearPoint, lastWearPoint).divideScalar(delta);
        if (wearSamples >= 2) {
          const blend = 1 - Math.exp(-12 * delta);
          accelerationSample.subVectors(wearVelocity, lastWearVelocity).divideScalar(delta).clampLength(0, 24);
          wearAcceleration.lerp(accelerationSample, blend);
        }
        wearSamples = Math.min(2, wearSamples + 1);
        lastWearPoint.copy(wearPoint);
        lastWearVelocity.copy(wearVelocity);
        clothWind.sub(wearVelocity);
        clothGravity.sub(wearAcceleration);
      } else {
        clothWind.x -= velocity.x;
        clothWind.z -= velocity.y;
      }
      if (cloth.sim.advance(delta, clothWind.applyQuaternion(toLocal), clothGravity.applyQuaternion(toLocal), state.rain)) cloth.paint();
    }
    if (!skipper.active) {
      cameraView();
      availability = land.stream(focus);
    }
    conditions.draw(camera);
    if (now - lastHud > 100) {
      const location = focus;
      element('conditions').textContent = `${time.toFixed(1)} s · Rain ${state.rain.toFixed(0)} mm/h · Wind ${Math.hypot(state.windEast, state.windNorth).toFixed(1)} m/s`;
      element('sea').textContent = `Visibility ${Math.round(state.visibility)} m · Waves ${state.waveHeight.toFixed(2)} m`;
      element('position').textContent = `East ${location.x.toFixed(1)} m · North ${(-location.z).toFixed(1)} m`;
      if (cloth) clothState.textContent = `${clothName} wetness ${Math.round(cloth.sim.wetness * 100)}%`;
      status.textContent = availability.unavailable ? `Unavailable terrain tiles: ${availability.unavailable}`
        : availability.pending ? 'Loading terrain…' : channelWarning;
      slider.value = Math.min(time, Number(slider.max));
      lastHud = now;
    }
    requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

start().catch(error => {
  status.textContent = error.message;
});
