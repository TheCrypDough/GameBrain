import * as THREE from 'three';
import { fly, newFlight } from './flight-course.mjs';
import { sampleEnvironment, sampleWind } from './environment-sampler.mjs';

const el = name => document.getElementById('trial-' + name);
const seconds = value => value.toFixed(1) + ' s';
const directions = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
const paceName = { easy: 'Relaxed', normal: 'Standard', expert: 'Expert' };

function aircraft() {
  const hull = new THREE.Group();
  const rotors = [];
  const lit = color => new THREE.MeshStandardMaterial({ color, roughness: 0.45, fog: false });
  const glow = color => new THREE.MeshBasicMaterial({ color, fog: false });
  const orange = glow(0xff7132), shell = lit(0xfff1d3), dark = lit(0x122a39), lamp = glow(0x63fff1);
  function part(geometry, material, x, y, z) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    hull.add(mesh);
    return mesh;
  }
  const oval = new THREE.SphereGeometry(1, 24, 14);
  part(oval, orange, 0, 0, 0).scale.set(0.29, 0.24, 0.81);
  part(oval, dark, 0, 0.12, -0.27).scale.set(0.25, 0.2, 0.43);
  part(oval, shell, 0, 0.13, 0.33).scale.set(0.22, 0.15, 0.33);
  part(new THREE.BoxGeometry(1.28, 0.14, 0.27), shell, 0, 0, 0);
  for (const side of [-1, 1]) {
    const x = 0.71 * side;
    part(new THREE.TorusGeometry(0.38, 0.073, 8, 36), dark, x, 0, 0).rotation.x = Math.PI / 2;
    part(new THREE.TorusGeometry(0.38, 0.028, 6, 36), shell, x, 0.06, 0).rotation.x = Math.PI / 2;
    rotors.push(part(new THREE.BoxGeometry(0.68, 0.04, 0.08), shell, x, 0, 0));
    part(oval, lamp, x, 0.04, 0).scale.setScalar(0.09);
    const tail = part(new THREE.BoxGeometry(0.075, 0.33, 0.3), orange, side * 0.2, 0.17, 0.59);
    tail.rotation.set(0.45, 0, -side * 0.32);
    part(oval, lamp, side * 0.16, 0.08, -0.64).scale.set(0.07, 0.07, 0.13);
  }
  return { hull, rotors };
}

function beacon() {
  const group = new THREE.Group();
  const gold = new THREE.MeshBasicMaterial({ color: 0xffc337, fog: false });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.052, 8, 60), gold);
  ring.rotation.x = Math.PI / 2;
  const column = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 2.4, 48, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffb733, transparent: true, opacity: 0.21, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.27), gold);
  group.add(ring, column, gem);
  return { group, gem };
}

function drawRoute(course, relief, run) {
  const canvas = el('radar').querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const { west, east, south, north } = course.bounds;
  const scale = Math.min((canvas.width - 36) / (east - west), (canvas.height - 36) / (north - south));
  const x = e => canvas.width / 2 + (e - (west + east) / 2) * scale;
  const y = n => canvas.height / 2 - (n - (north + south) / 2) * scale;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#205266';
  ctx.fillRect(x(west), y(north), x(east) - x(west), y(south) - y(north));
  if (relief) ctx.drawImage(relief, x(west), y(north), x(east) - x(west), y(south) - y(north));
  ctx.beginPath();
  ctx.moveTo(x(0), y(0));
  for (const [e, n] of course.gates) ctx.lineTo(x(e), y(n));
  ctx.strokeStyle = '#082637';
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#ffdd8b';
  ctx.stroke();
  ctx.font = 'bold 20px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  course.gates.forEach(([e, n], i) => {
    ctx.beginPath();
    ctx.arc(x(e), y(n), 15, 0, Math.PI * 2);
    ctx.fillStyle = i < run.reached ? '#7fe2cc' : i === run.reached ? '#ffbd48' : '#eee8ce';
    ctx.fill();
    ctx.fillStyle = '#052735';
    ctx.fillText(i + 1, x(e), y(n));
  });
  ctx.beginPath();
  ctx.arc(x(run.east), y(run.north), 9, 0, Math.PI * 2);
  ctx.strokeStyle = '#082637';
  ctx.stroke();
  ctx.fillStyle = '#52fffa';
  ctx.fill();
}

export function createFlightGame({ course, scene, land, camera, profile, conditions, motion, boat, relief, startExperience }) {
  const panel = document.getElementById('trial');
  const { gates, radius } = course;
  const { hull, rotors } = aircraft();
  const { group: marker, gem } = beacon();
  hull.scale.setScalar(radius * 0.35);
  marker.scale.setScalar(radius);
  scene.add(hull, marker);
  const still = new THREE.Vector2();
  const times = new Map();
  // The explorer consumes and closes the original bitmap the first time its map opens.
  const radar = relief && document.createElement('canvas');
  if (radar) {
    radar.width = 400;
    radar.height = 260;
    radar.getContext('2d').drawImage(relief, 0, 0, radar.width, radar.height);
  }
  let run, paused, best, loading, resumeFrame, reachedAt;

  function show(tag, title, detail, action, resume = false) {
    document.body.dataset.trial = 'menu';
    el('tag').textContent = tag;
    el('title').textContent = title;
    el('detail').textContent = detail;
    el('best').textContent = best ? 'Session best · ' + seconds(best) : '';
    el('go').textContent = action;
    el('retry').hidden = !resume;
    el('card').hidden = false;
    paused = true;
  }
  function restart() {
    conditions.seek();
    run = newFlight();
    reachedAt = -Infinity;
    hull.rotation.set(0, 0, 0, 'YXZ');
    loading = false;
  }
  function enter() {
    restart();
    best = times.get(profile.keyframes);
    panel.hidden = boat.visible = false;
    hull.visible = true;
    show('Flight time trial · ' + paceName[course.pace], course.title,
      `Reach ${gates.length} gold beacons in order. You have ${course.seconds} seconds to fly ${Math.round(course.distance)} m. Steer with WASD, arrow keys or the on-screen pad. Watch the crosswind.`,
      'Start flight');
  }
  function play() {
    startExperience();
    conditions.unlock();
    if (run.status === 'finished' || run.status === 'expired') restart();
    document.body.dataset.trial = 'playing';
    el('card').hidden = true;
    paused = false;
    resumeFrame = true;
  }
  function pause() {
    if (!paused && !panel.hidden) {
      show('Flight paused', course.title, `${run.reached} of ${gates.length} beacons · ${seconds(course.seconds - run.elapsed)} left`, 'Resume', true);
    }
  }
  function finish() {
    if (run.status === 'finished') {
      best = Math.min(best ?? Infinity, run.elapsed);
      times.set(profile.keyframes, best);
      show(course.title, 'Course complete', `All ${gates.length} beacons in ${seconds(run.elapsed)}. You had ${seconds(course.seconds - run.elapsed)} to spare.`, 'Fly again');
      // The host deduplicates successful reports and can retry a failed send on a later finish.
      window.parent.postMessage({ type: 'gamebrain:experience', phase: 'complete' }, '*');
    } else {
      show(course.title, 'Time’s up', `${run.reached} of ${gates.length} beacons reached. Start turning just before a beacon to keep your speed through the corner.`, 'Try again');
    }
  }
  el('enter').hidden = false;
  el('enter').addEventListener('click', enter);
  el('go').addEventListener('click', play);
  el('pause').addEventListener('click', pause);
  el('retry').addEventListener('click', () => { restart(); play(); });
  el('exit').addEventListener('click', () => {
    panel.hidden = boat.visible = true;
    hull.visible = marker.visible = false;
    delete document.body.dataset.trial;
    conditions.seek();
  });
  window.addEventListener('blur', pause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('keydown', event => {
    if (panel.hidden || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'KeyR') { restart(); play(); }
    if (event.code === 'Escape' || event.code === 'KeyP') {
      if (paused && !el('retry').hidden) play();
      else pause();
    }
  });
  enter();

  function step(interval) {
    const state = sampleEnvironment(profile, run.elapsed);
    const wind = sampleWind(profile, state, land.origin.east + run.east, land.origin.north + run.north);
    if (!paused) {
      const input = motion();
      loading = false;
      const before = run.reached;
      fly(course, run, { east: input.x, north: -input.y }, wind, resumeFrame ? 0 : interval, (x, y) => {
        loading = !land.resident(x, -y) || !land.loadedAt(x, -y);
        return !loading;
      });
      if (run.reached > before) reachedAt = run.elapsed;
      resumeFrame = false;
      if (run.status === 'finished' || run.status === 'expired') finish();
    }
    const altitude = (x, y) => Math.max(profile.waterLevel, land.height(x, -y)) + Math.max(2.5, radius * 1.35);
    const level = altitude(run.east, run.north);
    const previous = hull.position.y;
    hull.position.set(run.east, run.elapsed ? Math.max(level, previous - interval * 3 * radius) : level, -run.north);
    const availability = land.stream(hull.position);
    if (Math.hypot(run.ve, run.vn) > course.speed * 0.05) {
      const turn = -Math.atan2(run.ve, run.vn) - hull.rotation.y;
      hull.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, interval * 9);
      hull.rotation.z = Math.sin(turn) * 0.35;
    }
    hull.rotation.x = -0.2 * Math.hypot(run.ve, run.vn) / course.speed;
    rotors[0].rotation.y = -(rotors[1].rotation.y = run.elapsed * 42);
    marker.visible = run.reached < gates.length;
    if (marker.visible) {
      const [e, n] = gates[run.reached];
      marker.position.set(e, altitude(e, n), -n);
      gem.rotation.y = run.elapsed * 3;
      gem.position.y = Math.sin(run.elapsed * 4) * 0.22;
      el('arrow').style.transform = `rotate(${Math.atan2(e - run.east, n - run.north)}rad)`;
      el('range').textContent = `${run.reached + 1} · ${Math.ceil(Math.hypot(e - run.east, n - run.north))} m`;
    }
    const zoom = radius * Math.max(1, 0.72 / camera.aspect);
    if (paused && run.status === 'ready' && camera.aspect > 1) {
      camera.position.set(-zoom * 2, hull.position.y + zoom * 2.65, zoom * 2.25);
      camera.lookAt(run.east, hull.position.y, -zoom * 2.25);
    } else {
      camera.position.set(run.east, hull.position.y + zoom * 5, -run.north + zoom * 2.7);
      camera.lookAt(run.east, hull.position.y, -run.north - zoom * 0.6);
    }
    conditions.update(state, camera, !paused && !loading && run.status === 'running', hull.position, boat.position, still);
    // Apply weather visibility from the aircraft, allowing for the chase camera's standoff.
    const distance = camera.position.distanceTo(hull.position);
    scene.fog.near += distance;
    scene.fog.far += distance + 3 * zoom;
    conditions.draw(camera);
    el('count').textContent = run.reached + ' / ' + gates.length;
    const message = loading ? (availability.unavailable && !availability.pending ? 'Terrain unavailable. Restart or explore the world.' : 'Loading terrain · Clock paused')
      : run.status === 'ready' ? 'Steer to start the clock'
      : run.elapsed - reachedAt < 1 ? `Beacon ${run.reached} cleared · ${seconds(reachedAt)}` : '';
    if (el('message').textContent !== message) el('message').textContent = message;
    el('time').textContent = seconds(course.seconds - run.elapsed);
    el('speed').textContent = Math.hypot(run.ve, run.vn).toFixed(1) + ' m/s';
    const direction = directions[(8 + Math.round(Math.atan2(wind.east, wind.north) * 4 / Math.PI)) % 8];
    el('wind').textContent = `Wind ${direction} ${Math.hypot(wind.east, wind.north).toFixed(1)} m/s`;
    drawRoute(course, radar, run);
  }
  return { get active() { return !panel.hidden; }, step };
}
