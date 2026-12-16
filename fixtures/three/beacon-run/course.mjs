import * as T from 'three';

const canvas = document.querySelector('canvas');
const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(51, 1, 0.1, 130);
camera.position.set(0, 5.5, 12);
camera.lookAt(0, 2, -6);
scene.fog = new T.FogExp2(0xa994b6, 0.024);
scene.add(new T.HemisphereLight(0xffdae5, 0x689cca, 1.8));
const sun = new T.DirectionalLight(0xffbe91, 2.4);
sun.position.set(-12, 6, -5);
scene.add(sun);
let seed = 635;
function random() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
const materials = new Map();
function mesh(parent, geometry, color, x, y, z, lit = true) {
  const key = color + '/' + lit;
  if (!materials.has(key)) materials.set(key, lit ? new T.MeshStandardMaterial({ color, flatShading: true })
    : new T.MeshBasicMaterial({ color, fog: false }));
  const object = new T.Mesh(geometry, materials.get(key));
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}
function cylinder(parent, top, base, height, color, y, lit) {
  return mesh(parent, new T.CylinderGeometry(top, base, height, 12), color, 0, y, 0, lit);
}

// The shoreline narrows toward the striped light at the far end of the inlet.
const shore = new T.Group();
scene.add(shore);
for (const side of [-1, 1]) {
  for (let i = 0; i < 24; i++) {
    const z = -3 - i * 2.2;
    const x = side * (7 + 3.6 * random() - z * 0.08);
    const h = 1 + random() * 5.8 + Math.max(0, -z - 21) * 0.24;
    const rock = mesh(shore, new T.DodecahedronGeometry(1), i % 3 ? 0x244065 : 0x162d4d, x, -0.5, z);
    rock.scale.set(3.8, h, 3.4);
    rock.rotation.y = random() * Math.PI;
    for (let j = 0; j < 3; j++) {
      const pine = mesh(shore, new T.ConeGeometry(0.45, 2.7, 6), 0x102844,
        x + random() * 2 - 1, h - 0.28, z + random());
      pine.scale.y = 0.7 + random();
    }
  }
}
const tower = new T.Group();
shore.add(tower);
tower.position.set(0.4, 0, -29);
const reef = mesh(tower, new T.DodecahedronGeometry(1), 0x203859, 0, -0.6, 0);
reef.scale.set(6, 2.8, 3.5);
for (let i = 0; i < 5; i++) cylinder(tower, 1.2 - i * 0.12, 1.32 - i * 0.12, 1.55, i % 2 ? 0xba4c43 : 0xf5ede4, 2.4 + i * 1.54);
cylinder(tower, 1.35, 1, 0.4, 0x14233e, 9.6);
cylinder(tower, 0.72, 0.72, 1.2, 0xffead3, 10.37, false);
cylinder(tower, 0.08, 1.18, 1.05, 0x14233e, 11.48);
mesh(scene, new T.SphereGeometry(3.2, 32, 20), 0xffe6cf, -7.2, 14, -50, false);
const stars = [];
for (let i = 0; i < 420; i++) stars.push(random() * 100 - 50, random() * 22 + 5, -63);
scene.add(new T.Points(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(stars, 3)),
  new T.PointsMaterial({ size: 0.125, color: 0xffeedc, fog: false })));

const sea = new T.PlaneGeometry(100, 82, 68, 82);
sea.rotateX(-Math.PI / 2);
const water = new T.Mesh(sea, new T.MeshPhongMaterial({ color: 0x115777, specular: 0xa2e5fb, shininess: 16, flatShading: true }));
water.position.z = -24;
scene.add(water);
function wave(x, z, time) {
  return 0.09 * Math.sin(x * 1.4 + z * 2.2 + time) + 0.08 * Math.sin(z * 1.2 - x * 0.85 - time * 1.4);
}

const lamps = Array.from({ length: 3 }, () => {
  const buoy = new T.Group();
  scene.add(buoy);
  cylinder(buoy, 0.52, 0.36, 0.46, 0x12243c, 0.22);
  cylinder(buoy, 0.32, 0.47, 0.18, 0xd7f2eb, 0.53);
  cylinder(buoy, 0.1, 0.19, 1.15, 0x203142, 1);
  const lamp = mesh(buoy, new T.OctahedronGeometry(0.59), 0xffdc22, 0, 1.8, 0, false);
  lamp.material = lamp.material.clone();
  lamp.scale.y = 1.35;
  const ring = mesh(buoy, new T.TorusGeometry(0.84, 0.025, 6, 40), 0xffdc22, 0, 1.8, 0, false);
  ring.material = lamp.material;
  return { buoy, lamp };
});

const boat = new T.Group();
scene.add(boat);
const hull = cylinder(boat, 0.66, 0.34, 0.55, 0xcb593d, 0.32);
hull.scale.z = 1.95;
const deck = cylinder(boat, 0.56, 0.56, 0.06, 0xf7d0a2, 0.61);
deck.scale.z = 1.94;
mesh(boat, new T.BoxGeometry(0.72, 0.44, 0.78), 0x315382, 0, 0.85, 0);
mesh(boat, new T.BoxGeometry(0.82, 0.12, 0.89), 0xffeee2, 0, 1.1, 0);
mesh(boat, new T.BoxGeometry(0.44, 0.16, 0.03), 0xffe7ce, 0, 0.9, 0.4, false);
boat.position.z = 3.8;
mesh(boat, new T.CylinderGeometry(0.016, 0.025, 0.52), 0x1a273f, -0.26, 1.4, -0.26);
mesh(boat, new T.SphereGeometry(0.048), 0xffeedc, -0.26, 1.68, -0.26, false);
for (const side of [-1, 1]) {
  mesh(boat, new T.BoxGeometry(0.1, 0.12, 0.12), 0xf7e6da, side * 0.38, 0.71, 0.52);
  for (let i = 0; i < 12; i++) {
    const foam = mesh(boat, new T.OctahedronGeometry(1), 0x8dbcc4, side * (0.58 + i * 0.053), 0, 0.15 + i * 0.16, false);
    foam.scale.set(0.06, 0.042, 0.16);
    foam.rotation.y = side * 0.32;
  }
}

const status = document.querySelector('#status');
const message = document.querySelector('#message');
const route = [2, 0, 1];
let stage, ended, lane;
function show() {
  ended = stage < 0 || stage === route.length;
  status.textContent = stage < 0 ? 'On the reef' : ['First light', 'Second light', 'Last light', 'Safely moored'][stage];
  message.textContent = stage < 0 ? 'Violet led to the shallows. Try again.' :
    ['Follow the yellow light. Violet marks the reef.', 'One bend behind you. Find the next yellow light.',
      'The keeper is waiting. One more crossing.', 'The tide is turning. You made the last crossing.'][stage];
  for (const [i, { buoy, lamp }] of lamps.entries()) {
    buoy.visible = !ended;
    lamp.material.color.set(i === route[stage] ? 0xffdc22 : 0xc048ff);
  }
  tower.position.z = -29 + Math.max(0, stage) * 2.6;
}
function start() {
  if (window.GameBrainCinematics?.active) return;
  if (stage !== undefined) window.GameBrainCinematics?.reportMove?.('Restart', 'First light');
  stage = 0;
  lane = 0;
  show();
}
function steer(index) {
  const film = window.GameBrainCinematics;
  if (ended || film?.active) return;
  lane = index - 1;
  stage = index === route[stage] ? stage + 1 : -1;
  show();
  film?.reportMove?.('Steer ' + ['left', 'middle', 'right'][index], status.textContent);
  const viewing = film?.play(stage < 0 ? 'Reef' : ended ? 'Harbor.arrival' : 'Light.' + stage);
  if (film?.active) viewing.then(() => (ended ? document.querySelector('button') : canvas).focus({ preventScroll: true }));
}
canvas.addEventListener('pointerdown', event => {
  const rect = canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width * 2 - 1;
  const distances = lamps.map(({ lamp }) => Math.abs(lamp.getWorldPosition(new T.Vector3()).project(camera).x - x));
  steer(distances.indexOf(Math.min(...distances)));
});
document.addEventListener('keydown', e => { if (!e.repeat && /^[123]$/u.test(e.key)) steer(Number(e.key) - 1); });
document.querySelector('button').onclick = start;
function resize() {
  const { width, height } = canvas.getBoundingClientRect();
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
  lamps.forEach(({ buoy }, i) => { buoy.position.x = (i - 1) * Math.min(3.6, camera.aspect * 4.1); });
}
start();
resize();
window.addEventListener('resize', resize);
let last = -100;
let time = 0;
function render(now) {
  requestAnimationFrame(render);
  if (window.GameBrainCinematics?.active) { last = now; return; }
  if (now - last < 40) return;
  const dt = (now - last) / 1000;
  last = now;
  time += dt;
  const p = sea.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, wave(p.getX(i), p.getZ(i) - 24, time));
  p.needsUpdate = true;
  for (const { buoy } of lamps) buoy.position.y = wave(buoy.position.x, 0, time) * 0.45;
  boat.position.x = T.MathUtils.damp(boat.position.x, lane * 1.55, 7, dt);
  boat.position.y = wave(boat.position.x, boat.position.z, time);
  boat.rotation.z = Math.sin(time * 1.7) * 0.055;
  renderer.render(scene, camera);
}
render(0);
