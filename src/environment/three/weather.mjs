import * as THREE from 'three';
import { environmentWaves, sampleEnvironment, sampleRegionalDepth, sampleWater, stormCoverage, stormFlash, stormPeriod, stormStrike } from './environment-sampler.mjs';
import clouds from './storm-clouds.mjs';
import waveSurface from './water-surface.mjs';
import shore from './shore.mjs';
import { directedFov, shotCamera } from './shot-camera.mjs';
import { seaDetail } from './sea-detail.mjs';
import { launchWake, wakeBed, wakeSide } from './launch-wake.mjs';

const tau = 2 * Math.PI;
const cap = value => Math.max(0, Math.min(1, value));

function randomStream(seed) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(1664525, value) + 1013904223) >>> 0;
    return value / 2 ** 32;
  };
}

function stormPass(renderer, scene, profile) {
  const target = new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
  const pass = new THREE.Scene();
  const plane = new THREE.PlaneGeometry(2, 2);
  const eye = new THREE.Camera();
  const uniforms = {
    image: { value: target.texture }, depthMap: { value: target.depthTexture },
    cameraWorld: { value: new THREE.Matrix4() }, projectionInverse: { value: new THREE.Matrix4() },
    cloud_base: { value: profile.waterLevel + profile.storm.base }, cloud_depth: { value: profile.storm.depth },
    coverage: { value: 0 }, seed_phase: { value: profile.seed % 997 / 997 * 17 },
    field_offset: { value: new THREE.Vector2() }, bolt: { value: new THREE.Vector3() },
    flash: { value: 0 }, horizon: { value: new THREE.Color() }
  };
  const material = new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){vUv = uv; gl_Position = vec4(position.xy,0.,1.);}',
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D image, depthMap;
      uniform mat4 cameraWorld, projectionInverse;
      uniform float cloud_base, cloud_depth, coverage, seed_phase, flash;
      uniform vec2 field_offset;
      uniform vec3 bolt, horizon;
      ${clouds}
      void main() {
        float depth = texture2D(depthMap, vUv).r;
        vec4 viewEnd = projectionInverse * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
        vec3 viewPoint = viewEnd.xyz / viewEnd.w;
        vec3 ray = normalize((cameraWorld * vec4(viewPoint, 0.0)).xyz);
        bool sky = depth >= 1.0;
        float limit = sky ? 6500.0 : min(6500.0, length(viewPoint));
        vec4 field = volume(cameraWorld[3].xyz, ray, limit);
        vec3 background = texture2D(image, vUv).rgb;
        if (sky) {
          vec3 zenith = mix(vec3(0.27, 0.48, 0.68), vec3(0.14, 0.20, 0.29), coverage);
          background = mix(horizon, zenith, smoothstep(0.0, 0.75, ray.y));
          background += flash * vec3(0.13, 0.16, 0.23);
        }
        gl_FragColor = vec4(field.rgb + (1.0 - field.a) * background, 1.0);
        #include <colorspace_fragment>
      }
    `
  });
  const screen = new THREE.Mesh(plane, material);
  screen.frustumCulled = false;
  pass.add(screen);
  const pixels = new THREE.Vector2();
  return {
    uniforms,
    resize() {
      renderer.getDrawingBufferSize(pixels);
      target.setSize(pixels.x, pixels.y);
    },
    draw(camera) {
      uniforms.cameraWorld.value.copy(camera.matrixWorld);
      uniforms.projectionInverse.value.copy(camera.projectionMatrixInverse);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(pass, eye);
    }
  };
}

function thunderAudio(seed) {
  let audio, buffer;
  const voices = new Set();
  return {
    unlock() {
      const Context = window.AudioContext ?? window.webkitAudioContext;
      if (!Context) return;
      if (!audio) {
        audio = new Context();
        const random = randomStream(seed);
        buffer = audio.createBuffer(1, Math.round(audio.sampleRate * 2.65), audio.sampleRate);
        const pcm = buffer.getChannelData(0);
        let rumble = 0;
        let crack = 0;
        for (let i = 0; i < pcm.length; i++) {
          const t = i / audio.sampleRate;
          const noise = random() * 2 - 1;
          rumble += (noise - rumble) * 0.031;
          crack += (noise - crack) * 0.18;
          const roll = Math.sin(Math.PI * cap(t / 2.65)) * Math.exp(-t * 1.1);
          const snap = (Math.exp(-t * 14) + Math.exp(-Math.abs(t - 0.25) * 11) * 0.43) * Math.min(1, t * 85);
          pcm[i] = Math.max(-0.95, Math.min(0.95, rumble * roll * 3.3 + crack * snap * 0.6));
        }
      }
      if (audio.state !== 'running') void audio.resume().catch(() => {});
    },
    listen(camera) {
      if (audio?.state !== 'running') return;
      const { x, y, z } = camera.position;
      const forward = camera.getWorldDirection(new THREE.Vector3());
      const listener = audio.listener;
      if (listener.positionX) {
        listener.positionX.value = x;
        listener.positionY.value = y;
        listener.positionZ.value = z;
        listener.forwardX.value = forward.x;
        listener.forwardY.value = forward.y;
        listener.forwardZ.value = forward.z;
      } else {
        listener.setPosition(x, y, z);
        listener.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0);
      }
    },
    play(point, strength) {
      if (audio?.state !== 'running') return false;
      const clip = audio.createBufferSource();
      const place = audio.createPanner();
      const gain = audio.createGain();
      clip.buffer = buffer;
      place.refDistance = 550;
      place.maxDistance = 9000;
      place.setPosition(point.x, point.y, point.z);
      gain.gain.value = 0.75 * strength;
      clip.connect(place).connect(gain).connect(audio.destination);
      voices.add(clip);
      clip.onended = () => {
        voices.delete(clip);
        clip.disconnect();
        place.disconnect();
        gain.disconnect();
      };
      clip.start();
      return true;
    },
    reset() {
      for (const clip of voices) clip.stop();
      voices.clear();
    }
  };
}

function waveTextures(coast) {
  if (!coast) return [null, null];
  return [0, coast.samples ** 2 * 4].map(offset => {
    const components = coast.samples ** 2 * 4;
    const pixels = new Float32Array(components);
    for (let i = 0; i < components; i++) pixels[i] = coast.data.getFloat32((offset + i) * 4, true);
    const texture = new THREE.DataTexture(pixels, coast.samples, coast.samples, THREE.RGBAFormat, THREE.FloatType);
    texture.needsUpdate = true;
    return texture;
  });
}

function waterSurface(scene, size, profile, waves, coast, region) {
  const spacing = coast ? 0.30 : 0.57;
  const segments = length => Math.max(48, Math.min(512, Math.ceil(length / spacing)));
  const surface = (region ? new THREE.PlaneGeometry(2, 2, 320, 320)
    : new THREE.PlaneGeometry(size.x, size.y, segments(size.x), segments(size.y))).rotateX(-Math.PI / 2);
  let bed = null;
  if (region) {
    const depths = new Float32Array(region.columns * region.rows);
    for (let i = 0; i < depths.length; i++) depths[i] = region.data.getFloat32(i * 4, true);
    bed = new THREE.DataTexture(depths, region.columns, region.rows, THREE.RedFormat, THREE.FloatType);
    bed.needsUpdate = true;
  }
  const [phase, gain] = waveTextures(coast);
  const depths = wakeBed(coast, region);
  const wake = launchWake(depths && ((x, north) => sampleRegionalDepth(depths, x, north)));
  const wash = new THREE.DataTexture(wake.pixels, wakeSide, wakeSide);
  wash.minFilter = wash.magFilter = THREE.LinearFilter;
  wash.needsUpdate = true;
  let ocean;
  const uniforms = {
    underway: { value: false }, open_sea: { value: false },
    wake_field: { value: wash }, wake_center: { value: new THREE.Vector2() },
    time_seconds: { value: 0 }, wave_height: { value: 0 }, wind_chop: { value: 0 }, rainfall: { value: 0 },
    water_drift: { value: new THREE.Vector2() },
    phase_offsets: { value: new THREE.Vector3(...waves.map(band => band.phase)) },
    shares: { value: new THREE.Vector3(...waves.map(band => band.share)) },
    coastal_phase: { value: phase }, coastal_gain: { value: gain },
    regional_bed: { value: bed }, water_focus: { value: new THREE.Vector2() },
    hull_motion: { value: new THREE.Vector4() },
    water_rect: { value: region ? new THREE.Vector4(region.west, region.south, region.width, region.length) : new THREE.Vector4() },
    coastal_span: { value: coast?.span ?? 1 }, coastal_width: { value: coast?.samples ?? 1 }
  };
  for (const [index, band] of waves.entries()) {
    uniforms[['wave_a', 'wave_b', 'wave_c'][index]] = { value: new THREE.Vector4(band.east, band.north, band.waveNumber, band.radiansPerSecond) };
  }
  const material = new THREE.MeshStandardMaterial({ color: 0x217276, roughness: 0.38, metalness: 0.14, flatShading: true });
  material.customProgramCacheKey = () => 'water-' + Boolean(region) + '-' + Boolean(coast);
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    const shared = `
      #define GAMEBRAIN_FLOAT_NEAREST
      const bool regional_enabled = ${Boolean(region)};
      const bool coastal_enabled = ${Boolean(coast)};
      uniform sampler2D regional_bed;
      uniform vec2 water_focus;
      uniform vec4 water_rect, hull_motion;
      uniform bool underway, open_sea;
      uniform vec2 wake_center;
      uniform sampler2D wake_field;
      vec2 wash_at(vec2 point) {
        vec2 offset = (point * vec2(1., -1.) - wake_center) / ${wake.span.toFixed(4)};
        if (max(abs(offset.x), abs(offset.y)) >= .5) return vec2(0.);
        vec2 texel = texture2D(wake_field, .5 + offset * ${((wakeSide - 1) / wakeSide).toFixed(7)}).rg;
        return vec2((texel.r * 255. - 128.) / 310., texel.g);
      }
      varying vec2 water_position;
      uniform float time_seconds, wave_height, wind_chop, coastal_span, coastal_width;
      uniform vec2 water_drift;
      uniform vec3 phase_offsets, shares;
      uniform vec4 wave_a, wave_b, wave_c;
      uniform sampler2D coastal_phase, coastal_gain;
      varying vec3 wave_data;
      ${waveSurface}
      `;
    shader.vertexShader = shared + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec2 point = vec2(position.x, -position.z);
      if (open_sea) {
        vec2 edge = max(abs(point) - .60, 0.) / .40;
        point = water_focus + point * 49. + sign(point) * 3000. * edge * edge * edge * edge;
        transformed.xz = vec2(point.x, -point.y);
      } else if (regional_enabled) {
        point = regional_point(point);
        transformed.xz = vec2(point.x, -point.y);
      }
      water_position = point;
      vec3 amplitudes = (wave_height * shares + vec3(0.0,0.0,wind_chop)) * 0.5;
      ${coast || region ? 'wave_data = mapped_surface(point, amplitudes);' : `
        wave_data = vec3(wave(wave_a, phase_offsets.x, amplitudes.x, point).x
          + wave(wave_b, phase_offsets.y, amplitudes.y, point).x
          + wave(wave_c, phase_offsets.z, amplitudes.z, point).x, 1.0, 0.0);`}
      if (open_sea) wave_data.x *= 1. - smoothstep(34., 85., distance(point, water_focus));
      if (underway) {
        wave_data.x += wash_at(point).x;
        if (regional_enabled || coastal_enabled) {
          float limit = max(0., wave_data.y) * .39;
          wave_data.x = clamp(wave_data.x, -limit, limit);
        }
      }
      transformed.y += wave_data.x;
      wave_data.x /= max(wave_height * 0.5, underway ? .22 : .01);
      `);
    shader.fragmentShader = shared + 'uniform float rainfall;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      if (regional_enabled) {
        float bed_depth = regional_depth(water_position);
        if (bed_depth <= 0.0) discard;
        diffuseColor.rgb = regional_color(diffuseColor.rgb, water_position, bed_depth, wave_data.x);
      } else if (coastal_enabled && wave_data.y <= 0.0) discard;
      if (underway && !regional_enabled) {
        diffuseColor.rgb = regional_color(diffuseColor.rgb, water_position, coastal_enabled ? wave_data.y : 12., wave_data.x);
      }
      float foam = smoothstep(0.72, 1.0, wave_data.x) * clamp(wave_height * 0.45, 0.0, 0.75)
        + wave_data.z * smoothstep(-0.16, 0.14, wave_data.x) * 0.8;
      if (regional_enabled) foam *= smoothstep(0.0, 1.2, wave_height) * water_noise(water_position * 1.9 - water_drift);
      if (underway) {
        vec3 normal_w = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
        float reflection = pow(1. - clamp(abs(dot(normalize(vViewPosition), normal_w)), 0., 1.), 3.);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.23, .43, .54), reflection * .87);
        if (open_sea) {
          vec3 sky_ray = inverseTransformDirection(reflect(-normalize(vViewPosition), normal_w), viewMatrix);
          float glint = max(0., dot(sky_ray, normalize(vec3(-.37,.142,-1.))));
          diffuseColor.rgb *= vec3(.42, .86, 1.);
          diffuseColor.rgb += vec3(1.,.61,.23) * (pow(glint, 130.) * .52 + pow(glint, 2100.) * 2.)
            * max(0., 1. - rainfall / 38.) * ${profile.storm ? '0.' : '1.'};
        }
        float trail = wash_at(water_position).y;
        foam += smoothstep(.02, .68, trail) * (.32 + .92 * water_noise((water_position - water_drift) * 4.));
      }
      diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - min(rainfall / 190.0, 0.35)), vec3(0.57, 0.82, 0.82), clamp(foam, 0.0, 1.0));
      `);
  };
  const sea = new THREE.Mesh(surface, material);
  sea.name = 'Water surface';
  sea.position.y = profile.waterLevel;
  if (region) sea.frustumCulled = false;
  surface.computeBoundingSphere();
  surface.boundingSphere.radius += 6;
  scene.add(sea);
  function launch(hull, state, delta, offshore, subdivisions) {
    uniforms.underway.value = Boolean(hull);
    uniforms.open_sea.value = Boolean(hull && offshore);
    if (hull && offshore && ocean?.parameters.widthSegments !== subdivisions) {
      ocean?.dispose();
      ocean = new THREE.PlaneGeometry(2, 2, subdivisions, subdivisions).rotateX(-Math.PI / 2);
    }
    sea.geometry = hull && offshore ? ocean : surface;
    sea.frustumCulled = !region && !uniforms.open_sea.value;
    if (!hull) { wake.reset(); return; }
    if (wake.update(hull, state, delta)) wash.needsUpdate = true;
    uniforms.wake_center.value.set(wake.east, wake.south);
    uniforms.water_focus.value.set(hull.x, -hull.z);
    uniforms.hull_motion.value.set(0, 0, 0, 0);
  }
  function update(state, focus, buoy, velocity) {
    if (region) {
      uniforms.water_focus.value.set(focus.x, -focus.z);
      uniforms.hull_motion.value.set(buoy.x, -buoy.z, velocity.x - state.currentEast, -velocity.y - state.currentNorth);
    }
    uniforms.time_seconds.value = state.time;
    uniforms.wave_height.value = state.waveHeight;
    uniforms.wind_chop.value = state.windChop;
    uniforms.rainfall.value = state.rain;
    uniforms.water_drift.value.set(state.driftEast, state.driftNorth);
  }
  return { launch, update };
}

function shoreMaterial(mesh, level) {
  const material = new THREE.MeshStandardMaterial({ roughness: .94 });
  material.onBeforeCompile = shader => {
    shader.uniforms.still_level = { value: level };
    const varyings = 'varying vec3 shore_point; varying float shore_up;\n';
    shader.vertexShader = varyings + 'uniform float still_level;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      shore_point = (modelMatrix * vec4(transformed, 1.)).xyz;
      shore_point.y -= still_level;
      shore_up = normalize(mat3(modelMatrix) * objectNormal).y;`);
    shader.fragmentShader = varyings + shore + '\n' + shader.fragmentShader.replace('#include <color_fragment>',
      'diffuseColor.rgb = shore_color(shore_point, shore_up);');
  };
  mesh.material = material;
}

export function weather(renderer, scene, profile, landscape, coast, region) {
  if (coast || region) landscape.shadeTerrain(mesh => shoreMaterial(mesh, profile.waterLevel));
  const cameraRoll = shotCamera(renderer.domElement, landscape, profile);
  const filmCamera = new THREE.PerspectiveCamera();
  let poseForShot;
  const origin = landscape.origin;
  const sky = new THREE.Color();
  const sun = new THREE.DirectionalLight(0xfff1d9, 2.7);
  sun.position.set(-80, 120, 60);
  scene.add(sun, new THREE.HemisphereLight(0xc6e1ed, 0x675b40, 1.6));
  scene.fog = new THREE.Fog(0x9db8c0, 20, 300);
  const landSize = landscape.water.getSize(new THREE.Vector2());
  const waves = environmentWaves(profile.seed, origin.east, origin.north);
  const surface = waterSurface(scene, landSize, profile, waves, coast, region);
  const rain = new THREE.InstancedMesh(new THREE.BoxGeometry(0.034, 0.49, 0.034),
    new THREE.MeshBasicMaterial({ color: 0xaec6d6 }), 160);
  const random = randomStream(profile.seed);
  const drops = Array.from({ length: 160 }, () => [random(), random(), random()]);
  const pose = new THREE.Object3D();
  const wrap = value => value - Math.floor(value);
  rain.frustumCulled = false;
  scene.add(rain);
  const cloudsPass = profile.storm && stormPass(renderer, scene, profile);
  const detail = seaDetail(renderer, () => cloudsPass?.resize(), document.getElementById('sea-detail'));
  const thunder = profile.storm?.thunder && thunderAudio(profile.seed);
  const flashLine = thunder && new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xbbd5ff }));
  if (flashLine) scene.add(flashLine);
  const strikes = new Map();
  const played = new Set();
  let slot = -1;
  let waterState;

  function waveAt(east, north) {
    return sampleWater(profile, waves, waterState, east, north, coast, region);
  }

  function update(state, camera, running, focus, buoy, velocity) {
    poseForShot = cameraRoll?.pose();
    if (poseForShot) {
      const { eye, target, time } = poseForShot;
      // The explorer uses this same per-frame sample for current, wind and
      // garment wetness after update(). Keep their forces on the shot cue.
      Object.assign(state, sampleEnvironment(profile, time));
      filmCamera.copy(camera, false);
      filmCamera.fov = directedFov(camera.fov, camera.aspect, poseForShot.aspect);
      filmCamera.updateProjectionMatrix();
      filmCamera.position.set(eye.east, eye.height + profile.waterLevel, -eye.north);
      filmCamera.lookAt(target.east, target.height + profile.waterLevel, -target.north);
      filmCamera.updateMatrixWorld();
      camera = filmCamera;
      focus = camera.position;
    }
    waterState = state;
    const wet = cap(state.rain / 46);
    sky.set(0xa9bfc4).lerp(new THREE.Color(0x4b656e), wet);
    renderer.setClearColor(sky);
    scene.fog.color.copy(sky);
    scene.fog.near = state.visibility * 0.13;
    scene.fog.far = state.visibility * 1.6;
    sun.intensity = 2.7 - wet * 1.76;
    landscape.wind(profile, state);
    if (!poseForShot) landscape.traffic?.frame(camera);
    surface.update(state, poseForShot ? focus : landscape.traffic?.camera.focus ?? focus, buoy, velocity);
    rain.count = Math.round(drops.length * wet);
    const center = camera.position;
    for (let i = 0; i < rain.count; i++) {
      const [x, y, z] = drops[i];
      pose.position.set(center.x + (wrap(x + state.windDriftEast * 0.014) - 0.5) * 64,
        center.y + (wrap(y - state.time * 0.92) - 0.65) * 23,
        center.z + (wrap(z - state.windDriftNorth * 0.014) - 0.5) * 64);
      pose.rotation.set(-state.windNorth * 0.019, 0, state.windEast * 0.019);
      pose.updateMatrix();
      rain.setMatrixAt(i, pose.matrix);
    }
    rain.instanceMatrix.needsUpdate = true;
    if (!cloudsPass) return;
    const { uniforms } = cloudsPass;
    uniforms.horizon.value.copy(sky);
    uniforms.coverage.value = stormCoverage(profile.storm, state);
    uniforms.field_offset.value.set(origin.east - state.windDriftEast, state.windDriftNorth - origin.north);
    if (!thunder) return;
    const nextSlot = Math.floor(state.time / stormPeriod);
    if (slot !== nextSlot) {
      slot = nextSlot;
      for (const index of strikes.keys()) if (index < slot - 4 || index > slot) strikes.delete(index);
      for (const index of played) if (index < slot - 4) played.delete(index);
      for (let index = Math.max(0, slot - 4); index <= slot; index++) {
        if (strikes.has(index)) continue;
        const event = stormStrike(profile, index);
        strikes.set(index, event && { ...event, point: new THREE.Vector3(event.east, event.up + profile.waterLevel, -event.north) });
      }
      const event = strikes.get(slot);
      if (event) {
        uniforms.bolt.value.copy(event.point);
        const direction = new THREE.Vector3(Math.cos(event.tilt), -0.28, Math.sin(event.tilt));
        const jitter = randomStream(profile.seed + slot * 31);
        const path = Array.from({ length: 13 }, (_, i) => event.point.clone().addScaledVector(direction, i * 27 - 160)
          .add(new THREE.Vector3(jitter() * 28 - 14, jitter() * 36 - 18, jitter() * 28 - 14)));
        flashLine.geometry.dispose();
        flashLine.geometry = new THREE.BufferGeometry().setFromPoints(path);
      }
    }
    const flash = stormFlash(strikes.get(slot), state.time);
    uniforms.flash.value = flash;
    flashLine.visible = flash > 0.065;
    sun.intensity += flash * 3.1;
    if (running) {
      thunder.listen(camera);
      for (const [index, strike] of strikes) {
        if (!strike || played.has(index)) continue;
        const distance = strike.point.distanceTo(camera.position);
        const lateness = state.time - strike.time - distance / 343;
        if (distance < 9000 && lateness >= 0 && lateness <= 0.18 && thunder.play(strike.point, strike.strength)) played.add(index);
      }
    }
  }

  return {
    update, waveAt,
    launch(hull, state, delta, offshore) {
      const subdivisions = detail(Boolean(hull && offshore), cameraRoll?.active, performance.now());
      surface.launch(hull, state, delta, offshore, subdivisions);
    },
    draw(camera) {
      if (poseForShot) camera = filmCamera;
      else landscape.traffic?.frame(camera);
      if (cloudsPass) cloudsPass.draw(camera);
      else renderer.render(scene, camera);
      cameraRoll?.frame();
    },
    resize: () => cloudsPass?.resize(),
    unlock: () => thunder && thunder.unlock(),
    seek() {
      if (thunder) thunder.reset();
      played.clear();
      strikes.clear();
      slot = -1;
    }
  };
}
