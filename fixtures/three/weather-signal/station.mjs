import * as THREE from 'three';
import './radio.mjs';

const beaconPath = 'gamebrain-assets/beacon.glb';
const suppliedAssets = JSON.parse(import.meta.env.VITE_GAMEBRAIN_ASSETS ?? '[]');

function createStationPreview(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0b1512');
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 30);
  camera.position.set(4, 4, 6);
  camera.lookAt(0, 0.8, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.domElement.setAttribute('aria-hidden', 'true');
  container.prepend(renderer.domElement);

  scene.add(new THREE.HemisphereLight('#e0ffef', '#263a33', 3.2));
  const key = new THREE.DirectionalLight('#eefdfa', 2.5);
  key.position.set(2, 6, 4);
  scene.add(key);
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.6, 1.7), new THREE.MeshStandardMaterial({ color: '#40564d' }));
  hull.position.y = 0.3;
  scene.add(hull);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.6), new THREE.MeshStandardMaterial({ color: '#809484' }));
  antenna.position.set(-0.72, 1.2, -0.45);
  scene.add(antenna);
  const rings = Array.from({ length: 3 }, (_, index) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.047, 12, 32), new THREE.MeshBasicMaterial({ color: '#556361' }));
    ring.position.set(index * 0.65 - 0.65, 0.65, 0.48);
    ring.rotation.x = -Math.PI / 2;
    scene.add(ring);
    return ring;
  });

  function render() {
    const { clientWidth: width, clientHeight: height } = container;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, true);
    renderer.render(scene, camera);
  }

  let beaconAnimation;
  if (suppliedAssets.includes('gamebrain-assets/station/color.png')) {
    const loader = new THREE.TextureLoader();
    const maps = [['color', 'map'], ['roughness', 'roughnessMap'], ['normal', 'normalMap'], ['metalness', 'metalnessMap']];
    const surface = new THREE.MeshStandardMaterial({ roughness: 0.74 });
    const assigned = maps.filter(([name]) => suppliedAssets.includes('gamebrain-assets/station/' + name + '.png'));
    Promise.allSettled(assigned.map(async ([name, slot]) => {
      const texture = await loader.loadAsync(import.meta.env.BASE_URL + 'gamebrain-assets/station/' + name + '.png');
      if (slot === 'map') texture.colorSpace = THREE.SRGBColorSpace;
      if (slot === 'roughnessMap') surface.roughness = 1;
      if (slot === 'metalnessMap') surface.metalness = 1;
      surface[slot] = texture;
    })).then(results => {
      if (results.some(result => result.status === 'rejected')) {
        for (const [, slot] of assigned) surface[slot]?.dispose();
        surface.dispose();
        container.dataset.surface = 'fallback';
        return;
      }
      hull.material.dispose();
      hull.material = surface;
      render();
      container.dataset.surface = 'loaded';
    });
  }
  let stationCharge = 0;
  function poseBeacon() {
    if (beaconAnimation) beaconAnimation.action.time = beaconAnimation.duration * stationCharge / 3 * 0.98;
    beaconAnimation?.mixer.update(0);
  }

  if (suppliedAssets.includes(beaconPath)) {
    import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) =>
      new GLTFLoader().loadAsync(import.meta.env.BASE_URL + beaconPath)
    ).then(({ scene: beacon, animations }) => {
      const box = new THREE.Box3().setFromObject(beacon);
      const size = box.getSize(new THREE.Vector3());
      const longest = Math.max(size.x, size.y, size.z);
      if (!Number.isFinite(longest) || longest <= 0) throw new Error('The beacon has no visible geometry.');
      const scale = 0.8 / longest;
      beacon.scale.multiplyScalar(scale);
      const center = box.getCenter(new THREE.Vector3()).multiplyScalar(scale);
      beacon.position.add(new THREE.Vector3(0.57 - center.x, 0.63 - box.min.y * scale, -0.24 - center.z));
      scene.add(beacon);
      if (animations.length) {
        const clip = animations[0];
        const mixer = new THREE.AnimationMixer(beacon);
        const action = mixer.clipAction(clip).play();
        action.paused = true;
        beaconAnimation = { action, mixer, duration: clip.duration };
        poseBeacon();
      }
      container.dataset.beacon = 'loaded';
      container.setAttribute('aria-label', '3D station preview with Library beacon');
      render();
    }).catch(error => {
      container.dataset.beacon = 'unavailable';
      const notice = document.querySelector('#renderer-status');
      notice.hidden = false;
      notice.textContent = 'The beacon model could not load. The station controls still work.';
      console.warn(error);
    });
  }

  new ResizeObserver(render).observe(container);
  render();
  window.addEventListener('message', event => {
    if (window.parent === window || event.source !== window.parent || event.origin !== location.origin
      || event.data?.type !== 'gamebrain:capture-frame' || typeof event.data.token !== 'string'
      || !/^[a-f0-9-]{36}$/u.test(event.data.token)) return;
    const { token } = event.data;
    renderer.render(scene, camera);
    renderer.domElement.toBlob(blob => event.source.postMessage({
      type: 'gamebrain:captured-frame', token, blob
    }, event.origin), 'image/jpeg', 0.87);
  });
  return charge => {
    stationCharge = charge;
    poseBeacon();
    for (const [index, ring] of rings.entries()) ring.material.color.set(index < charge ? '#9dfab7' : '#556361');
    renderer.render(scene, camera);
  };
}

let charge = 0;
let showCharge = () => {};
const frequency = document.querySelector('#frequency');
const startingChannel = frequency.value;
const status = document.querySelector('#status');
const soundPath = 'gamebrain-assets/signal.wav';
let restoredSound;
if (suppliedAssets.includes(soundPath)) {
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.textContent = 'Restoration sound';
  toggle.setAttribute('aria-pressed', 'true');
  restoredSound = new Audio(import.meta.env.BASE_URL + soundPath);
  restoredSound.volume = 0.55;
  restoredSound.hidden = true;
  restoredSound.preload = 'auto';
  document.querySelector('.controls').append(toggle, restoredSound);
  toggle.addEventListener('click', () => {
    restoredSound.muted = !restoredSound.muted;
    if (restoredSound.muted) restoredSound.pause();
    toggle.setAttribute('aria-pressed', String(!restoredSound.muted));
  });
  function unavailable() {
    toggle.disabled = true;
    toggle.textContent = 'Sound unavailable';
    toggle.setAttribute('aria-pressed', 'false');
  }
  restoredSound.addEventListener('error', unavailable);
}
try {
  showCharge = createStationPreview(document.querySelector('#scene'));
} catch (error) {
  const notice = document.querySelector('#renderer-status');
  notice.hidden = false;
  notice.textContent = '3D preview unavailable. You can still play with the station controls.';
  console.warn(error);
}

function update(message) {
  status.textContent = message ?? (charge === 3 ? 'Signal restored.' : `Signal charge ${charge} / 3`);
  showCharge(charge);
}

frequency.addEventListener('change', () => {
  const ready = Number(frequency.value) === 7;
  status.textContent = ready
    ? `Channel 7 locked. Signal charge ${charge} / 3.`
    : `Channel ${frequency.value} has no carrier. Tune to channel 7.`;
});

document.querySelector('#pulse').addEventListener('click', () => {
  const ready = Number(frequency.value) === 7;
  const previous = charge;
  charge = ready ? Math.min(charge + 1, 3) : 0;
  update(ready ? undefined : 'Pulse lost. Tune to channel 7 and try again. Signal charge 0 / 3.');
  if (restoredSound && !restoredSound.muted && previous < 3 && charge === 3) {
    restoredSound.currentTime = 0;
    restoredSound.play().catch(() => {}); // The visible result also works with blocked audio.
  }
});
document.querySelector('#reset').addEventListener('click', () => {
  restoredSound?.pause();
  frequency.value = startingChannel;
  charge = 0;
  update();
});
