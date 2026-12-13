import * as THREE from 'three';
import { advanceLaunch, fitsChannel, guideRescue, launchHull, rescueRun, transferSpeed } from './launch-physics.mjs';
import { offshoreSky, rescueLaunch, sprayCloud, survivalRaft } from './launch-art.mjs';
import { launchSound } from './launch-sound.mjs';

const el = id => document.getElementById(id);
const degrees = radians => Math.round(radians * 180 / Math.PI);
const compass = angle => String((degrees(angle) % 360 + 360) % 360).padStart(3, '0') + '°';

export function pilot({ scene, camera, land, afloat, conditions, profile, buoy, flightCourse, rescue }) {
  const button = el('helm-toggle'), hint = el('helm-hint'), view = el('stern-view');
  const beacon = el('beacon').querySelector('span');
  const label = afloat ? rescue ? 'Coastal rescue' : 'Pilot boat' : 'Sea rescue';
  const level = profile.waterLevel;
  const sound = launchSound(el('boat-audio'));
  const water = (x, z) => conditions.waveAt(x, -z);
  let hull, run, group, boat, spray, raft, flare, cameraHeight, sky;
  let underway = false, reverse = false, bearing = 0, nextHud = 0, message = '';
  button.textContent = label;
  el('helm-label').textContent = afloat ? rescue ? 'Crews safe' : 'Heading' : label;

  function create() {
    group = new THREE.Group();
    boat = rescueLaunch();
    spray = sprayCloud();
    group.add(boat, spray.mist);
    if (!afloat || rescue) {
      if (!afloat && !profile.storm) {
        sky = offshoreSky();
        group.add(sky);
      }
      raft = survivalRaft();
      flare = new THREE.Mesh(new THREE.OctahedronGeometry(.6),
        new THREE.MeshBasicMaterial({ color: 0xffdc53, fog: false }));
      group.add(raft, flare);
    }
    scene.add(group);
  }

  function reset() {
    if (!group) create();
    hull = launchHull(0, 0, level);
    if (afloat && rescue) hull.heading = Math.atan2(rescue.rafts[0].x, -rescue.rafts[0].z);
    if (afloat && !fitsChannel(0, 0, hull.heading, afloat)) {
      // A buoy fits narrower channels. Try the heading along the channel.
      hull.heading = Math.PI / 2;
      if (!fitsChannel(0, 0, hull.heading, afloat)) {
        hull = null;
        group.visible = false;
        return false;
      }
    }
    bearing = hull.heading;
    cameraHeight = level;
    run = afloat && !rescue ? null : rescueRun(hull.x, hull.z, rescue, Boolean(afloat));
    message = '';
    reverse = false;
    view.textContent = 'Bow view';
    nextHud = 0;
    underway = false;
    spray.reset();
    conditions.launch(null);
    return true;
  }

  function toggle(enabled) {
    if (enabled && !reset()) return false;
    if (!enabled) {
      conditions.launch(null);
      hull = null;
    }
    sound.available(enabled);
    group.visible = enabled;
    if (land.beach) land.beach.visible = !enabled;
    el('helm').hidden = view.hidden = !enabled;
    el('helm-tools').hidden = !enabled;
    el('helm-tools').setAttribute('aria-expanded', 'false');
    buoy.visible = !enabled;
    document.body.toggleAttribute('data-pilot', enabled);
    button.textContent = enabled ? 'Leave boat' : label;
    button.setAttribute('aria-pressed', String(enabled));
    return true;
  }

  el('helm-tools').addEventListener('click', event => {
    const expanded = event.target.getAttribute('aria-expanded') === 'true';
    event.target.setAttribute('aria-expanded', String(!expanded));
  });
  view.addEventListener('click', () => {
    reverse = !reverse;
    view.textContent = reverse ? 'Chase view' : 'Bow view';
  });

  function frame(delta) {
    const sign = reverse ? -1 : 1;
    bearing += (hull.heading - bearing) * (1 - Math.exp(-7 * delta));
    cameraHeight += (hull.y - cameraHeight) * (1 - Math.exp(-3.2 * delta));
    const back = sign * (camera.aspect < .9 ? 10.2 : 8.1);
    const x = hull.x - Math.sin(bearing) * back, z = hull.z + Math.cos(bearing) * back;
    let floor = Math.max(cameraHeight + 3.35, water(x, z) + 1.35);
    if (afloat) floor = Math.max(floor, land.height(x, z) + 1.3);
    camera.position.set(x, floor, z);
    camera.lookAt(hull.x + Math.sin(bearing) * 3 * sign, cameraHeight + 1.4, hull.z - Math.cos(bearing) * 3 * sign);
    camera.updateMatrixWorld();
  }

  function guide(direction) {
    const target = run?.rafts[run.aboard];
    if (run) {
      raft.visible = flare.visible = Boolean(target);
      if (target) {
        raft.position.set(target.x, water(target.x, target.z), target.z);
        raft.rotation.z = Math.atan(water(target.x + .5, target.z) - water(target.x - .5, target.z)) * .7;
        raft.rotation.x = Math.atan(water(target.x, target.z + .5) - water(target.x, target.z - .5)) * .7;
        flare.position.copy(raft.position);
        flare.position.y += 4 + .3 * Math.sin(hull.elapsed * 3);
        flare.rotation.y = hull.elapsed * 2;
      }
    }
    if (hull.elapsed < nextHud && !message && !run?.finished) return;
    nextHud = hull.elapsed + .08;
    el('aboard').textContent = run ? run.aboard + ' / ' + run.rafts.length : compass(hull.heading);
    const speed = transferSpeed(run, hull);
    el('knots').textContent = speed.toFixed(1) + ' m/s';
    beacon.hidden = Boolean(run?.finished);
    beacon.style.transform = 'rotate(' + (direction?.bearing ?? -hull.heading) + 'rad)';
    el('beacon').setAttribute('aria-label', run?.finished ? 'Finish time' : direction
      ? (direction.bearing < 0 ? 'Left ' : 'Right ') + Math.abs(degrees(direction.bearing)) + ' degrees'
      : 'North');
    el('bearing').textContent = run?.finished ? run.finished.toFixed(1) + ' s'
      : direction ? Math.round(direction.distance) + ' m' : 'N';
    const text = !underway ? (run ? `Follow the arrow to each raft. Slow to ${run.pickupSpeed} m/s within ${run.pickupRadius} m.` : 'Use the arrows to steer. Down brakes and reverses.')
      : hull.grounded ? 'Shallow water or map edge. Reverse and turn.'
      : run?.finished ? (run.rafts.length === 3 ? 'All three crews safe' : 'Rescue complete') + ' · Reset to play again'
      : message || (direction?.near ? speed > run.pickupSpeed ? 'Brake now · Hold ↓' : 'Taking crew aboard…'
        : direction && direction.distance < run.pickupRadius + 9 && speed > run.pickupSpeed ? 'Slow down · Hold ↓' : '');
    if (hint.textContent !== text) hint.textContent = text;
  }

  function step(input, delta, state) {
    if (sky) {
      sky.material.uniforms.rain.value = Math.min(1, state.rain / 38);
      sky.material.uniforms.drift.value.set(state.windDriftEast, -state.windDriftNorth);
    }
    if (input.lengthSq()) underway = true;
    const dt = underway ? delta : 0;
    if (underway) advanceLaunch(hull, dt, -input.y, input.x, state, water, afloat);
    else hull.y = water(hull.x, hull.z) + .17;
    boat.position.set(hull.x, hull.y, hull.z);
    boat.rotation.set(hull.pitch, -hull.heading, hull.roll, 'YXZ');
    spray.step(hull, dt, state);
    conditions.launch(hull, state, dt, !afloat);
    frame(delta);
    const previous = run?.aboard;
    const direction = run && guideRescue(run, hull, state, dt);
    if (run && previous !== run.aboard) {
      sound.rescue(Boolean(run.finished));
      message = 'Crew aboard · Follow the next signal';
      if (run.finished && !flightCourse) window.parent.postMessage({ type: 'gamebrain:experience', phase: 'complete' }, '*');
    } else if (direction && direction.distance < 30) message = '';
    guide(direction);
    sound.drive(hull, state);
    return land.stream(boat.position);
  }
  return { get active() { return Boolean(hull); }, get waiting() { return !underway; },
    get position() { return boat.position; }, step, toggle, reset };
}
