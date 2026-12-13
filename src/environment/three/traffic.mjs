import * as THREE from 'three';

// Integrate speed over the interpolated rain, so pause, seeking and changing weather takes
// give the same fleet position as replaying from the start.
export function trafficClock(keys, seconds) {
  let elapsed = 0;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i-1], b = keys[i];
    const dt = Math.min(seconds, b.at) - a.at;
    const end = a.rain + (b.rain - a.rain) * dt / (b.at - a.at);
    const low = Math.min(a.rain, end) / 46, high = Math.max(a.rain, end) / 46;
    // Across the cap subtract the triangular area below full wetness.
    const wet = high <= 1 ? (low + high) / 2 : low >= 1 ? 1 : 1 - (1-low) ** 2 / (2 * (high-low));
    elapsed += dt * (1 - .38 * wet);
    if (seconds <= b.at) return elapsed;
  }
  return elapsed + (seconds - keys.at(-1).at) * (1 - .38 * Math.min(1, keys.at(-1).rain / 46));
}

export function routePoint(track, seconds, out) {
  const period = track[track.length - 4];
  const t = seconds - Math.floor(seconds / period) * period;
  let low = 0, high = track.length / 4 - 1;
  while (high - low > 1) {
    const mid = (high + low) >> 1;
    if (track[mid * 4] <= t) low = mid;
    else high = mid;
  }
  const i = low * 4;
  const ratio = (t - track[i]) / (track[i + 4] - track[i]);
  return out.set(track[i+1] + ratio * (track[i+5] - track[i+1]), track[i+2] + ratio * (track[i+6] - track[i+2]),
    track[i+3] + ratio * (track[i+7] - track[i+3]));
}

export function cityTraffic(scene, fleet, plan, resident, controls) {
  const models = ['Taxi', 'Van', 'Coupe'].map(name => {
    const source = fleet.getObjectByName(name);
    if (!source?.isMesh) throw new Error('Missing traffic model ' + name);
    const cars = new THREE.InstancedMesh(source.geometry, source.material, Math.ceil(plan.count / 3));
    cars.name = name;
    cars.frustumCulled = false;
    cars.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    cars.count = 0;
    scene.add(cars);
    return cars;
  });
  const pose = new THREE.Object3D(), before = new THREE.Vector3(), after = new THREE.Vector3();
  pose.scale.setScalar(plan.scale);
  const camera = { focus: null };
  const focus = new THREE.Vector3(), eye = new THREE.Vector3(), target = new THREE.Vector3();
  function update(keys, seconds) {
    const clock = trafficClock(keys, seconds);
    camera.focus = null;
    for (const model of models) model.count = 0;
    let index = 0;
    for (const { points, phase } of plan.routes) {
      const period = points[points.length - 4];
      for (let i = 0; i < plan.perRoute; i++) {
        const model = models[index++ % models.length];
        const t = clock + (phase + i / plan.perRoute) * period;
        routePoint(points, t, pose.position);
        if (controls?.selected === index - 1) {
          camera.focus = focus.copy(pose.position);
          // Find a position on the same bend at a fixed distance. Fixed time offsets
          // would put the camera inside a vehicle when it brakes at a junction.
          const setback = controls.portrait ? 13 : 10.8;
          let near = 0, far = 6;
          for (let search = 0; search < 13; search++) {
            const dt = (near + far) / 2;
            routePoint(points, controls.angle === 'lead' ? t + dt : t - dt, eye);
            if (focus.distanceToSquared(eye) < setback * setback) near = dt;
            else far = dt;
          }
          target.copy(focus).lerp(eye, -.22);
          target.y += 1.15;
          eye.y += controls.angle === 'lead' ? 2.9 : 4.8;
          if (controls.angle === 'sky') {
            target.copy(focus);
            eye.set(focus.x, focus.y + 27, focus.z + .5);
          }
          controls.caption(model.name, Math.floor((index - 1) / plan.perRoute) + 1, resident(focus.x, focus.z));
        }
        if (!resident(pose.position.x, pose.position.z)) continue;
        routePoint(points, t - .1, before);
        routePoint(points, t + .1, after);
        pose.lookAt(after.sub(before).add(pose.position));
        pose.updateMatrix();
        model.setMatrixAt(model.count++, pose.matrix);
      }
    }
    for (const model of models) model.instanceMatrix.needsUpdate = true;
  }
  return { camera, update, frame(view) {
    if (!camera.focus || !resident(focus.x, focus.z)) return;
    view.position.copy(eye);
    view.lookAt(target);
    view.updateMatrixWorld();
  } };
}

export function rideControls(count) {
  const ride = document.getElementById('ride'), next = document.getElementById('next-car');
  const info = document.getElementById('ride-info');
  const angle = document.getElementById('angle');
  const controls = { selected: -1, angle: 'chase',
    get portrait() { return window.innerWidth < window.innerHeight; },
    caption(name, block, loaded) {
      const message = loaded ? `${name} · Loop ${block} · Car ${controls.selected + 1} of ${count}` : 'Loading street…';
      if (info.textContent !== message) info.textContent = message;
    }
  };
  function setActive(enabled) {
    controls.selected = enabled ? 0 : -1;
    document.body.toggleAttribute('data-ride', enabled);
    ride.setAttribute('aria-pressed', String(enabled));
    ride.textContent = enabled ? 'Exit ride' : 'Ride along';
    info.hidden = next.hidden = angle.hidden = !enabled;
  }
  ride.hidden = false;
  angle.querySelector('select').addEventListener('change', event => { controls.angle = event.target.value; });
  ride.addEventListener('click', () => setActive(controls.selected < 0));
  next.addEventListener('click', () => { controls.selected = (controls.selected + 1) % count; });
  for (const id of ['trial-enter', 'reset', 'map-open', 'view-mode', 'cloth-view']) {
    document.getElementById(id).addEventListener('click', () => setActive(false));
  }
  window.addEventListener('keydown', event => {
    if (controls.selected >= 0 && !event.target.matches?.('input,select') &&
      /^(Arrow\w+|Key[WASDFCMR]|Escape)$/u.test(event.code)) setActive(false);
  });
  return controls;
}
