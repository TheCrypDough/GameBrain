import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bindGarment, movingBodyFitting } from './garment-fitting.mjs';

const element = id => document.getElementById(id);
const status = element('status');

async function resource(name, type) {
  const response = await fetch('./' + name);
  if (!response.ok) throw new Error('Could not load ' + name);
  return response[type]();
}

async function openFitting() {
  const [model, bytes, build, garment] = await Promise.all([
    resource('fitting.json', 'json'), resource('body-motion.bin', 'arrayBuffer'), resource('fitting-build.json', 'json'),
    new GLTFLoader().loadAsync('./garment.glb')
  ]);
  const motion = new Float32Array(bytes);
  const { simulation, geometry, setMoving } = movingBodyFitting(model, motion);
  const deform = bindGarment(garment.scene, model.positions);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x232d36);
  const body = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x859ba9, roughness: .85 }));
  body.frustumCulled = false;
  scene.add(body, garment.scene, new THREE.HemisphereLight(0xe1f1ff, 0x8c7868, 2.1));
  const light = new THREE.DirectionalLight(0xffead3, 2.4);
  scene.add(light);
  positionMeshes();

  const bounds = new THREE.Box3(), point = new THREE.Vector3();
  for (const values of model.positions) bounds.expandByPoint(point.fromArray(values));
  for (let i = 0; i < motion.length; i += 3) bounds.expandByPoint(point.fromArray(motion, i));
  const center = bounds.getCenter(new THREE.Vector3()), extent = bounds.getSize(new THREE.Vector3());
  const radius = Math.max(.1, extent.length() / 2);
  light.position.copy(center).add(new THREE.Vector3(2, 4, 3));
  const camera = new THREE.PerspectiveCamera(38, 1, radius / 150, radius * 18);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  const view = element('view'), angle = element('view-angle');
  view.append(renderer.domElement);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  function placeCamera() {
    const azimuth = THREE.MathUtils.degToRad(Number(angle.value));
    const distance = radius * 3.5 / Math.min(1, camera.aspect);
    camera.far = Math.max(radius * 18, distance + radius * 4);
    camera.position.copy(center).addScaledVector(point.set(Math.sin(azimuth), .24, Math.cos(azimuth)), distance);
    camera.lookAt(center);
    camera.updateProjectionMatrix();
  }
  const resize = new ResizeObserver(() => {
    renderer.setSize(view.clientWidth, view.clientHeight, false);
    camera.aspect = view.clientWidth / Math.max(1, view.clientHeight);
    placeCamera();
  });
  resize.observe(view);

  element('title').textContent = build.title;
  for (const { role, title, credit, rights } of build.credits) {
    const item = document.createElement('li');
    item.textContent = `${role === 'garment' ? 'Garment' : 'Body proxy'} · ${title} · ${credit} · ${rights}`;
    element('credits').append(item);
  }
  function positionMeshes() {
    deform(simulation.points);
    geometry.computeVertexNormals();
  }

  for (const [id, update] of [['motion', setMoving], ['proxy', value => { body.visible = value; }]]) {
    const button = element(id);
    button.addEventListener('click', () => {
      const active = button.getAttribute('aria-pressed') !== 'true';
      button.setAttribute('aria-pressed', String(active));
      update(active);
    });
  }
  const wind = element('wind'), rain = element('rain');
  for (const [control, unit] of [[wind, 'm/s'], [rain, 'mm/h']]) {
    control.addEventListener('input', () => { element(control.id + '-value').textContent = `${control.value} ${unit}`; });
  }
  element('reset').addEventListener('click', () => {
    simulation.reset(Number(rain.value));
    positionMeshes();
  });
  angle.addEventListener('input', placeCamera);
  let started = false;
  function start() {
    if (started) return;
    started = true;
    window.parent.postMessage({ type: 'gamebrain:experience', phase: 'start' }, '*');
  }
  for (const event of ['pointerdown', 'keydown']) document.addEventListener(event, start, { once: true });
  element('controls').disabled = false;
  status.textContent = `${model.anchors.length} attachments · Live cloth`;
  const air = new THREE.Vector3(), gravity = new THREE.Vector3(0, -9.81, 0);
  let previous = performance.now();
  renderer.setAnimationLoop(now => {
    if (simulation.advance((now - previous) / 1000, air.set(Number(wind.value), 0, Number(wind.value) * .18), gravity, Number(rain.value))) {
      positionMeshes();
    }
    previous = now;
    renderer.render(scene, camera);
  });
}

openFitting().catch(error => { status.textContent = error.message; });
