import * as THREE from 'three';
import { coast, model, waterHeight } from './coast.mjs';

const beaconPath = 'gamebrain-assets/beacon.glb';

function fishingBoat(scene, color) {
  const parts = model(scene);
  parts.cone(color, 0, .039, 0, .54, .392, .24);
  parts.cone('#ffc776', 0, .17, 0, .54, .54, .047);
  parts.box('#fff2cb', 0, .326, -.06, .63, .25, .42);
  parts.box('#143953', 0, .363, -.05, .652, .102, .43);
  parts.box('#173443', 0, .469, -.06, .77, .046, .52);
  parts.cone('#543531', 0, .608, -.171, .02, .028, .43, 6);
  parts.box(color, 0, .773, -.285, .034, .125, .223);
  const boat = parts.build();
  boat.scale.set(.63, 1.15, 1.15);
  boat.rotation.order = 'YXZ';
  return boat;
}

function fleet(scene) {
  const boats = ['#ea502b', '#2a826c', '#ee9b27'].map(color => fishingBoat(scene, color));
  // Run down the channel before spreading to the two sides of the pier.
  const tracks = [[11, 2.65, .28, 2.54], [13, 3.95, -.33, -2.81], [15, 6.9, .35, .55]];
  return (time, arrival) => {
    for (const [i, boat] of boats.entries()) {
      const t = THREE.MathUtils.smoothstep(arrival, i * .06, 1);
      const [start, end, left, right] = tracks[i];
      const dist = start + (end - start) * t;
      const offset = left + (right - left) * t * t;
      const x = -.477 * dist + .879 * offset;
      const z = -.879 * dist - .477 * offset;
      const yaw = .497 + Math.atan2((right - left) * 2 * t, start - end);
      const dx = .49 * Math.sin(yaw), dz = .49 * Math.cos(yaw);
      const y = waterHeight(x, z, time);
      const bow = waterHeight(x + dx, z + dz, time);
      const stern = waterHeight(x - dx, z - dz, time);
      const port = waterHeight(x + dz / 2, z - dx / 2, time);
      const starboard = waterHeight(x - dz / 2, z + dx / 2, time);
      boat.position.set(x, .5 * y + .25 * (bow + stern), z);
      boat.rotation.set(Math.atan2(stern - bow, .98), yaw, Math.atan2(port - starboard, .49));
    }
  };
}

export function createStationPreview(container, suppliedAssets) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0b1512');
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 110);
  camera.position.set(3.2, 2.72, 5.9);
  camera.lookAt(0, 1.38, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
  scene.fog = new THREE.Fog('#bb9f92', 12, 38);
  renderer.domElement.setAttribute('aria-hidden', 'true');
  container.prepend(renderer.domElement);

  scene.add(new THREE.HemisphereLight('#c1d8ff', '#44496b', 2.21));
  const key = new THREE.DirectionalLight('#ffddab', 2.74);
  key.position.set(4, 4.8, -1.5);
  scene.add(key);
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.6, 1.7), new THREE.MeshStandardMaterial({ color: '#385768' }));
  hull.position.y = 0.3;
  scene.add(hull);
  const setting = coast(scene);
  const sail = fleet(scene);
  sail(0, 0);
  setting.frame(0, 1, 0);
  const rings = Array.from({ length: 3 }, (_, index) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.042, 10, 32), new THREE.MeshBasicMaterial({ color: '#172f41' }));
    ring.position.set(index * 0.65 - 0.65, 0.65, 0.48);
    ring.rotation.x = -Math.PI / 2;
    scene.add(ring);
    return ring;
  });

  function render() {
    const { clientWidth: width, clientHeight: height } = container;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.zoom = Math.min(.94, camera.aspect / 1.21);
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

  if (!import.meta.env.GAMEBRAIN_OFFLINE && suppliedAssets.includes(beaconPath)) {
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
      setting.replaceHut();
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
  let frame, seaTime = 0;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  return charge => {
    if (charge === stationCharge) return;
    cancelAnimationFrame(frame);
    const from = seaTime;
    const start = performance.now();
    stationCharge = charge;
    poseBeacon();
    for (const [index, ring] of rings.entries()) ring.material.color.set(index < charge ? '#ffd678' : '#172f41');
    function animate(now) {
      const seconds = charge === 3 ? 3.2 : 1.8;
      const progress = reducedMotion.matches || document.hidden ? 1 : Math.max(0, Math.min(1, (now - start) / (seconds * 1000)));
      seaTime = from + (!reducedMotion.matches ? seconds * progress : 0);
      setting.frame(seaTime, progress, stationCharge);
      sail(seaTime, charge === 3 ? progress : 0);
      container.dataset.fleet = charge === 3 ? progress === 1 ? 'home' : 'returning' : 'away';
      renderer.render(scene, camera);
      if (progress < 1) frame = requestAnimationFrame(animate);
    }
    animate(start);
  };
}
