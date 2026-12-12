import * as T from 'three';

const el = id => document.getElementById(id);
const route = JSON.parse(el('route').textContent);
document.title = el('title').textContent = route.title;
el('delivery').textContent = route.delivery;
el('region').textContent = route.world + '  /  ' + route.sky;
const lanes = ['left', 'center', 'right'];
const controls = lanes.map(el);
const marks = route.gates.map(() => el('trail').appendChild(document.createElement('i')));
const canvas = el('sky');
const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
if (!gl) {
  el('cue').textContent = 'This flight needs WebGL 2. Enable graphics acceleration or try another browser.';
  for (const button of document.querySelectorAll('button')) button.disabled = true;
} else {
  start(new T.WebGLRenderer({ canvas, context: gl, antialias: true }));
}

function start(renderer) {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(50, 1, .1, 225);
  const night = route.sky === 'polar', ice = route.world === 'glacier', city = route.world === 'city';
  const [zenith, horizon, glow, mist, sea, ridge] = {
    sunset: ['#394383','#fd8780','#ffdf91','#ffb88c','#145575','#474970'],
    sunrise: ['#297ba2','#ffccb5','#fff4b2','#ffd6a4','#0d8092','#346377'],
    polar: ['#090f38','#37609a','#b8fff2','#6798bd','#093865','#23395b']
  }[route.sky];
  let seed = 13589;
  for (const c of route.title) seed = (seed * 31 + c.codePointAt(0)) % 2147483647;
  function random() { seed = seed * 16807 % 2147483647; return seed / 2147483647; }

  // Paint a distant sky at the viewport aspect ratio so the solar disc stays round.
  const sky = document.createElement('canvas');
  const texture = new T.CanvasTexture(sky);
  texture.colorSpace = T.SRGBColorSpace;
  scene.background = texture;
  const backdropSeed = seed;
  function backdrop() {
    seed = backdropSeed;
    // WebGL textures have immutable dimensions. Reallocate after turning the phone.
    texture.dispose();
    const w = sky.width = Math.round(Math.min(1920, innerWidth * 1.4));
    const h = sky.height = Math.round(Math.min(1920, innerHeight * 1.4));
    const ctx = sky.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 0, h * .445);
    gradient.addColorStop(0, zenith);
    gradient.addColorStop(.66, horizon);
    gradient.addColorStop(1, mist);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    const x = w * .61, y = h * .305, r = Math.min(w * .088, h * .075);
    const halo = ctx.createRadialGradient(x, y, r, x, y, r * 3.4);
    halo.addColorStop(0, glow + 'b0');
    halo.addColorStop(1, glow + '00');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    if (night) {
      for (let i = 0; i < 230; i++) {
        ctx.fillStyle = random() > .75 ? '#fffa' : '#fff5';
        ctx.fillRect(random() * w, random() * h * .32, 1.7, 1.7);
      }
      for (let i = 0; i < w; i += 2) {
        const v = .18 + .045 * Math.cos(i / w * 8) + .025 * Math.cos(i / w * 17);
        const ribbon = ctx.createLinearGradient(0, (v - .16) * h, 0, (v + .03) * h);
        ribbon.addColorStop(0, '#44efcc00'); ribbon.addColorStop(.78, '#59ffcd66'); ribbon.addColorStop(1, '#44efcc00');
        ctx.fillStyle = ribbon; ctx.fillRect(i, 0, 2, h * .4);
      }
    }
    for (let i = 0; i < 42; i++) {
      ctx.fillStyle = random() > .5 ? glow + '3c' : zenith + '33';
      const cx = random() * w, cy = (.12 + random() * .23) * h;
      const length = (.04 + random() * .12) * w;
      ctx.beginPath();
      ctx.moveTo(cx - length, cy); ctx.lineTo(cx, cy - random() * h * .012);
      ctx.lineTo(cx + length, cy); ctx.lineTo(cx, cy + h * .003); ctx.fill();
    }
    for (let j = 0; j < 3; j++) {
      ctx.fillStyle = ridge + ['55','77','bb'][j];
      ctx.beginPath(); ctx.moveTo(0, h);
      for (let i = 0; i <= 46; i++) {
        const side = Math.abs(i / 46 - .5);
        ctx.lineTo(w * i / 46, (.39 + j * .026 - side * (.17 + random() * .25) - random() * .04) * h);
      }
      ctx.lineTo(w, h); ctx.fill();
    }
    texture.needsUpdate = true;
  }

  scene.fog = new T.FogExp2(mist, .023);
  scene.add(new T.HemisphereLight(0xfff3fd, 0x7592bb, night ? 1.3 : 1.8));
  const sun = new T.DirectionalLight(glow, night ? 2.2 : 3);
  sun.position.set(12, 10, -9);
  scene.add(sun);
  const front = new T.DirectionalLight(0xffead5, 1.6);
  front.position.set(-3, 8, 4);
  scene.add(front);

  // Batch the static shoreline into two meshes, including lit windows and channel markers.
  const cube = new T.BoxGeometry(), stone = new T.DodecahedronGeometry(1, 0);
  const cone = new T.ConeGeometry(1, 1, 6), peak = new T.ConeGeometry(1, 1, 5);
  const land = [[], []];
  const matrix = new T.Object3D(), vector = new T.Vector3();
  function solid(shape, color, x, y, z, width, height, depth, angle = 0, bright = false) {
    const positions = shape.attributes.position, c = new T.Color(color);
    matrix.position.set(x, y, z); matrix.scale.set(width, height, depth); matrix.rotation.set(0, angle, 0); matrix.updateMatrix();
    const batch = land[Number(bright)];
    for (let i = 0; i < (shape.index?.count ?? positions.count); i++) {
      vector.fromBufferAttribute(positions, shape.index ? shape.index.getX(i) : i).applyMatrix4(matrix.matrix);
      batch.push(vector.x, vector.y, vector.z, c.r, c.g, c.b);
    }
  }
  const spacing = 18, span = 3.1;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 67; i++) {
      const z = 12 - i * 2.65, x = side * (9 + random() * 5 + Math.sin(i * .42) * 1.5);
      const h = 1 + random() * 3;
      solid(stone, ice ? 0x88cfe6 : 0x203958, x, -.5, z, 3.1, h, 3.4, random());
      if (city) {
        const floors = 3 + Math.floor(random() * 9);
        solid(cube, i % 2 ? 0x224665 : 0x45375a, x, floors * .5, z, 2.6, floors, 2.4);
        for (let j = 2; j < floors; j++) {
          if (random() > .4) solid(cube, j % 3 ? 0xffcf7f : 0x60e4fa, x, j + .32, z, 2.63, .16, 2.43, 0, true);
        }
        solid(cube, 0x164369, x, floors, z, 1, 1.6, 1.1);
      } else if (ice) {
        solid(peak, i % 3 ? 0x71d4ec : 0xe8f4ff, x, h * .87, z, 2.35, h * 2.8, 2.25, random());
      } else {
        for (let n = 0; n < 4; n++) {
          const px = x + random() * 2 - 1, pz = z + random() * 2 - 1;
          const size = .7 + random() * 2.2;
          solid(cone, 0x123952, px, h - .8 + .3 * size, pz, .29 * size, size, .29 * size);
          solid(cone, 0x175264, px, h - .8 + .59 * size, pz, .21 * size, size * .8, .21 * size);
        }
      }
      if (i % 3 === 0) {
        const high = 8 + random() * 22, far = side * (23 + random() * 24), turn = random() * 2;
        solid(peak, ridge, far, 0, z, 14, high * 2, 13, turn);
        if (!city) solid(peak, 0xffede0, far, high * .87, z, 3.92, high * .28, 3.64, turn);
      }
    }
  }
  for (const [index, batch] of land.entries()) {
    if (!batch.length) continue;
    const geometry = new T.BufferGeometry();
    const buffer = new T.InterleavedBuffer(new Float32Array(batch), 6);
    geometry.setAttribute('position', new T.InterleavedBufferAttribute(buffer, 3, 0));
    geometry.setAttribute('color', new T.InterleavedBufferAttribute(buffer, 3, 3));
    geometry.computeVertexNormals();
    const Material = index ? T.MeshBasicMaterial : T.MeshLambertMaterial;
    scene.add(new T.Mesh(geometry, new Material({ vertexColors: true })));
  }

  const clock = { value: 0 };
  const water = new T.Mesh(new T.PlaneGeometry(260, 280, 144, 188), new T.ShaderMaterial({
    uniforms: { t: clock, deep: { value: new T.Color(sea) }, haze: { value: new T.Color(mist) }, glint: { value: new T.Color(glow) } },
    vertexShader: `uniform float t; varying vec3 v;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        p.y+=.075*sin(1.7*p.x+t)*cos(2.3*p.z+t*1.5)+.055*sin(1.2*p.z+.35*p.x+t);
        v=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader: `varying vec3 v;uniform float t;uniform vec3 deep,haze,glint;
      void main(){
        vec3 delta=v-cameraPosition;
        float z=abs(delta.z);
        float wave=sin(4.*v.z+t*2.1+cos(2.7*v.x+t))+.6*cos(7.*v.z-v.x*.7+t*3.);
        float path=abs(delta.x-z*.115+wave*.56);
        float shine=(1.-smoothstep(.0,z*.15,path))*smoothstep(.16,1.38,wave);
        vec3 rgb=mix(deep,haze,.18+.08*wave+.16*sin(v.x*.8+v.z*.25+t));
        rgb+=glint*(shine*.93+.2*smoothstep(1.38,1.59,wave));
        gl_FragColor=vec4(mix(rgb,haze,smoothstep(17.,75.,z)),1.);
        #include <colorspace_fragment>
      }`
  }));
  water.rotation.x = -Math.PI / 2;
  water.position.z = -95;
  scene.add(water);

  function mesh(parent, geometry, color, x, y, z, a = 1, b = 1, c = 1, bright = false) {
    const material = bright ? new T.MeshBasicMaterial({ color, fog: false }) : new T.MeshStandardMaterial({ color, flatShading: true });
    const item = new T.Mesh(geometry, material);
    item.position.set(x, y, z);
    item.scale.set(a, b, c);
    parent.add(item);
    return item;
  }
  // A little twin-boom mail plane. Engine pods sit outboard of the cockpit.
  const plane = new T.Group();
  scene.add(plane);
  const sphere = new T.SphereGeometry(1, 16, 10);
  const red = 0xeb402c, cream = 0xffedc7, petrol = 0x16304c, yellow = 0xffad31;
  mesh(plane, sphere, red, 0, .02, 0, .32, .3, 1.02);
  mesh(plane, sphere, petrol, 0, .2, -.2, .245, .255, .51);
  mesh(plane, cube, yellow, 0, .33, .19, .33, .045, .13);
  mesh(plane, cube, cream, 0, .04, .76, 1.52, .07, .31);
  const props = [], ribbons = [];
  for (const side of [-1, 1]) {
    const wing = new T.Group();
    wing.rotation.z = side * .075;
    wing.rotation.y = side * -.17;
    plane.add(wing);
    mesh(wing, sphere, red, side * .89, 0, -.05, .98, .095, .38);
    for (const n of [1.25, 1.48]) mesh(wing, cube, cream, side * n, 0, -.05, .108, .178 - (n - 1.25) * .13, .72 - (n - 1.25) * .61);
    mesh(wing, sphere, yellow, side * 1.73, .01, -.05, .18, .072, .21);
    mesh(wing, sphere, side > 0 ? 0x60fff0 : 0xff5439, side * 1.88, 0, -.05, .055, .043, .069, true);
    const x = side * .64;
    mesh(plane, sphere, petrol, x, .01, -.02, .125, .145, .88);
    mesh(plane, sphere, red, x, .04, -.5, .15, .16, .4);
    const prop = mesh(plane, cube, 0x1d3146, x, .06, -.85, .042, .8, .024);
    prop.material.transparent = true; prop.material.opacity = .45; props.push(prop);
    mesh(plane, sphere, red, x, .19, .79, .055, .38, .26).rotation.x = .38;
    mesh(plane, cube, yellow, x, .4, .89, .098, .078, .35);
    const tail = mesh(plane, cube, 0xffefc8, side * 1.77, .135, 1.58, .018, .011, 2.45, true);
    tail.material.transparent = true;
    ribbons.push(tail);
  }
  const hoops = route.gates.map((lane, i) => {
    const hoop = new T.Group();
    hoop.position.set((lanes.indexOf(lane) - 1) * span, 3.2, -i * spacing - 13);
    scene.add(hoop);
    mesh(hoop, new T.TorusGeometry(1.95, .151, 8, 64), 0x943820, 0, 0, 0);
    mesh(hoop, new T.TorusGeometry(1.95, .102, 8, 64), 0xffce39, 0, 0, .073, 1, 1, 1, true);
    mesh(hoop, new T.TorusGeometry(1.73, .018, 6, 64), 0xfff5aa, 0, 0, .1, 1, 1, 1, true);
    for (let j = 0; j < 12; j++) {
      const a = j * Math.PI / 6;
      const tick = mesh(hoop, cube, 0xfff7c1, Math.cos(a) * 1.96, Math.sin(a) * 1.96, .13, j % 3 ? .17 : .48, .094, .16, true);
      tick.rotation.z = a;
    }
    const star = mesh(hoop, new T.OctahedronGeometry(.42), 0xffde67, 0, 0, 0, 1, 1.32, 1, true);
    return { hoop, star };
  });

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let gate, shields, combo, score, active, finished, race = false, sound, current, target, startTime, crossing;
  function cue(frequency) {
    if (!sound || sound.state !== 'running') return;
    const oscillator = sound.createOscillator(), volume = sound.createGain();
    const now = sound.currentTime;
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(frequency, now);
    volume.gain.setValueAtTime(.095, now);
    volume.gain.exponentialRampToValueAtTime(.001, now + .33);
    oscillator.connect(volume).connect(sound.destination);
    oscillator.start(); oscillator.stop(now + .34);
  }
  el('sound').onclick = async () => {
    sound ??= new AudioContext();
    if (el('sound').ariaPressed === 'true') await sound.suspend();
    else await sound.resume();
    el('sound').ariaPressed = String(sound.state === 'running');
    cue(660);
  };
  function drawHud(message) {
    el('score').textContent = score;
    el('shields').textContent = shields;
    el('status').textContent = finished ? (shields ? 'Delivered' : 'Grounded') : 'Gate ' + (gate + 1) + ' of 6';
    el('status').setAttribute('aria-busy', String(active));
    el('cue').textContent = finished || active ? message : message + '  ·  Gold ring ' + route.gates[gate];
    marks.forEach((mark, i) => mark.classList.toggle('next', i === gate && !finished));
    for (const [i, button] of controls.entries()) {
      button.disabled = finished || (active && !race);
      button.classList.toggle('aim', active && i === target);
    }
  }
  function reset() {
    gate = score = combo = 0; shields = 2; current = target = 1;
    active = finished = false;
    el('result').hidden = true;
    for (const mark of marks) mark.className = '';
    crossing = null;
    drawHud(race ? 'Steer to start racing' : 'Pick a lane to fly');
    frame(performance.now());
  }
  function steer(index) {
    if (finished || (active && !race)) return;
    target = index;
    if (!active) { active = true; startTime = performance.now(); }
    drawHud(race ? 'Steer for the next ring' : 'In flight');
  }
  controls.forEach((button, i) => { button.onclick = () => steer(i); });
  el('race').onclick = () => { race = !race; el('race').ariaPressed = String(race); reset(); };
  el('again').onclick = el('reset').onclick = reset;
  const keys = { ArrowLeft: 0, ArrowUp: 1, ArrowRight: 2, KeyA: 0, KeyW: 1, KeyD: 2 };
  addEventListener('keydown', event => {
    if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'KeyR') reset();
    if (Object.hasOwn(keys, event.code)) { event.preventDefault(); steer(keys[event.code]); }
  });
  function cross(time) {
    const hit = crossing;
    crossing = null;
    marks[gate].className = hit ? 'hit' : 'miss';
    if (hit) { score += ++combo * 100; cue(392 * 2 ** (combo / 6)); }
    else { shields--; combo = 0; cue(95); }
    gate++;
    finished = shields === 0 || gate === hoops.length;
    active = race && !finished;
    current = target; startTime = time;
    drawHud(finished ? (shields ? 'Delivery complete' : 'Two missed rings') :
      hit ? '+' + combo * 100 + '  ·  ' + (combo === 1 ? 'Through the ring' : combo + ' in a row') : 'Missed! One shield left');
    if (finished) {
      el('rank').textContent = (race ? 'Race' : 'Flight') + '  /  ' + score + ' points';
      el('banner').textContent = shields ? (shields === 2 ? 'Perfect delivery' : 'Delivered') : 'Grounded';
      el('message').textContent = shields ? route.ending : 'Line up with each gold ring. Two misses ground the flight.';
      el('result').hidden = false;
    }
  }
  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / Math.max(1, innerHeight);
    camera.fov = Math.max(49, T.MathUtils.radToDeg(2 * Math.atan(.36 / camera.aspect)));
    camera.updateProjectionMatrix();
    backdrop();
  }
  addEventListener('resize', resize);
  let lastTime = performance.now(), pausedAt;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pausedAt = performance.now();
    else if (active && pausedAt) startTime += performance.now() - pausedAt;
  });
  function frame(time) {
    const t = time / 1000;
    const dt = Math.max(0, Math.min(.1, (time - lastTime) / 1000));
    lastTime = time;
    const ratio = active ? T.MathUtils.clamp((time - startTime) / (race ? 1500 - gate * 90 : 840), 0, 1) : 0;
    const aim = (target - 1) * span, prior = (current - 1) * span;
    const progress = T.MathUtils.smootherstep(ratio, 0, .88);
    const x = active && race ? T.MathUtils.damp(plane.position.x, aim, 9, dt) : T.MathUtils.lerp(prior, aim, progress);
    const z = -(gate + (race ? ratio : T.MathUtils.smootherstep(ratio, 0, 1))) * spacing;
    const roll = active ? T.MathUtils.clamp((x - aim) * .25, -.69, .69) * Math.min(1, ratio * 8) : 0;
    plane.position.set(x, 2.48 + (reduced ? 0 : .065 * Math.sin(t * 2.3)) + .86 * Math.sin(Math.PI * ratio), z);
    plane.rotation.set(.06 * Math.cos(ratio * Math.PI), roll * .41, roll + (reduced ? 0 : .034 * Math.sin(t * 1.5)));
    for (const prop of props) prop.rotation.z = t * 35;
    for (const tail of ribbons) tail.material.opacity = active ? .55 : .06;
    for (const [i, { hoop, star }] of hoops.entries()) {
      hoop.visible = i >= gate && i <= gate + 1;
      star.visible = i === gate;
      star.rotation.y = t * 2;
    }
    camera.position.set(x * .96, 5.55, z + 10);
    camera.lookAt(x * .12, 3.6, z - 10);
    clock.value = t;
    if (active && crossing === null && z <= hoops[gate].hoop.position.z) {
      crossing = Math.abs(x - hoops[gate].hoop.position.x) < 1.73;
    }
    if (ratio === 1) cross(time);
    renderer.render(scene, camera);
  }
  resize(); reset();
  renderer.setAnimationLoop(frame);
}
