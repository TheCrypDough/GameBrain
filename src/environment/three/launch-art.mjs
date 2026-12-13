import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const navy = 0x102232, orange = 0xff581b, yellow = 0xffbb29, ivory = 0xfff1d4, glass = 0x18475d;

// Bake each rigid assembly into one coloured mesh so the stanchions,
// instruments and safety stripes do not cost a draw call apiece.
function assembly() {
  const pieces = [];
  function add(geometry, color, x, y, z, rx = 0, ry = 0, rz = 0) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.deleteAttribute('uv');
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    const values = new Float32Array(g.attributes.position.count * 3);
    const paint = new THREE.Color(color);
    for (let i = 0; i < values.length; i += 3) paint.toArray(values, i);
    g.setAttribute('color', new THREE.BufferAttribute(values, 3));
    pieces.push(g);
  }
  return {
    add,
    box(w, h, d, color, ...pose) { add(new THREE.BoxGeometry(w, h, d), color, ...pose); },
    post(radius, height, color, ...pose) { add(new THREE.CylinderGeometry(radius, radius, height, 10), color, ...pose); },
    mesh() {
      const geometry = mergeGeometries(pieces);
      for (const piece of pieces) piece.dispose();
      return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .58, flatShading: true }));
    }
  };
}

export function rescueLaunch() {
  const { box, post, add, mesh } = assembly();
  // Chine, rubbing strip, deck and tapered bow.
  const section = new THREE.Shape();
  section.moveTo(-.81, 1.86);
  for (const [x, z] of [[-.88, -.83], [-.54, -1.68], [0, -2.17], [.54, -1.68], [.88, -.83], [.81, 1.86]]) section.lineTo(x, z);
  section.closePath();
  add(new THREE.ExtrudeGeometry(section, { depth: .28, bevelSize: .08, bevelThickness: .14, bevelSegments: 1 }), navy, 0, .045, 0, Math.PI / 2);
  box(1.54, .12, 2.85, 0x81949a, 0, .2, .26);
  for (const sign of [-1, 1]) {
    post(.225, 3.14, orange, sign * .91, .23, .48, Math.PI / 2);
    post(.228, 1.27, orange, sign * .683, .29, -1.56, Math.PI / 2 + .09, sign * .38);
    post(.22, .72, orange, sign * .26, .37, -2.10, Math.PI / 2, sign * .96);
    for (const z of [-.71, .16, 1.48, 1.99]) post(.236, .115, z > 1.6 ? navy : ivory, sign * .91, .23, z, Math.PI / 2);
    post(.026, 2.79, navy, sign * 1.118, .36, .45, Math.PI / 2);
    // Twin outboards, grab rails and running lights.
    box(.35, .59, .47, navy, sign * .32, .24, 2.04, -.16);
    box(.36, .068, .49, 0x779296, sign * .32, .41, 2.01, -.16);
    post(.033, .39, ivory, sign * .71, .54, 1.54);
    post(.033, .39, ivory, sign * .71, .54, .82);
    post(.033, .8, ivory, sign * .71, .73, 1.18, Math.PI / 2);
    box(.10, .09, .16, sign < 0 ? 0xfe263a : 0x16f39e, sign * .72, 1.56, -.2);
    box(.08, .6, .085, ivory, sign * .59, 1.17, .36);
    box(.06, .45, 1.03, glass, sign * .59, 1.15, -.25);
    for (const z of [-.68, -.18, .24]) box(.075, .48, .046, navy, sign * .59, 1.16, z);
  }
  box(1.24, .66, 1.38, ivory, 0, .6, -.29);
  box(1.16, .58, .085, glass, 0, 1.16, -.83, .33);
  box(1.23, .105, 1.28, navy, 0, 1.41, -.20);
  box(1.41, .106, 1.52, orange, 0, 1.495, -.22);
  box(.44, .19, .51, ivory, 0, 1.61, -.33);
  post(.038, .58, navy, 0, 1.93, -.35);
  post(.087, .13, ivory, 0, 2.23, -.35);
  post(.013, .89, navy, .49, 1.94, .19, .16);
  // Helmsman and a stowed life ring.
  box(.42, .49, .31, yellow, -.22, .93, .15);
  box(.43, .085, .32, ivory, -.22, .99, .15);
  add(new THREE.SphereGeometry(.155, 10, 8), navy, -.22, 1.29, .1);
  box(.93, .28, .52, 0x3d6272, 0, .4, 1.14);
  add(new THREE.TorusGeometry(.268, .074, 8, 20), orange, 0, .62, 1.14, Math.PI / 2);
  for (const side of [-1, 1]) box(.083, .157, .157, ivory, .268 * side, .62, 1.14);
  return mesh();
}

export function survivalRaft() {
  const { box, post, add, mesh } = assembly();
  add(new THREE.TorusGeometry(1, .24, 7, 12), yellow, 0, .11, 0, Math.PI / 2);
  post(.93, .24, navy, 0, .09, 0);
  add(new THREE.SphereGeometry(1, 12, 5, 0, Math.PI * 2, 0, 1.43), orange, 0, .19, 0);
  box(.64, .57, .21, navy, 0, .56, .82);
  post(.045, 2.3, ivory, 0, 1.3, 0);
  box(.87, .45, .04, yellow, .41, 2.18, 0);
  return mesh();
}

// A distant headland and a low sun on the sky dome. The dome follows the
// camera so this backdrop never interferes with navigable water or depth.
export function offshoreSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { rain: { value: 0 }, drift: { value: new THREE.Vector2() } },
    vertexShader: `
      varying vec3 ray;
      void main(){
        ray = position;
        vec4 screen = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
        gl_Position = screen.xyww;
      }`,
    fragmentShader: `
      varying vec3 ray;
      uniform float rain;
      uniform vec2 drift;
      float hash(vec2 p) {
        vec3 n = fract(p.xyx * vec3(.1099,.127,.103));
        n += dot(n, n.zxy + 17.91);
        return fract((n.x+n.z)*n.y);
      }
      float field(vec2 p) {
        vec2 i = floor(p), a = smoothstep(vec2(0.),vec2(1.),fract(p));
        return mix(mix(hash(i),hash(i+vec2(1,0)),a.x), mix(hash(i+vec2(0,1)),hash(i+1.),a.x),a.y);
      }
      float ridge(vec2 p) {
        return field(p)*.63 + field(p*2.31)*.24 + field(p*5.9)*.1 + field(p*14.)*.03;
      }
      void main(){
        vec3 d = normalize(ray);
        vec3 sun = normalize(vec3(-.37,.142,-1.));
        float r = length(d-sun);
        vec3 sky = mix(vec3(1.,.58,.33),vec3(.092,.38,.61),smoothstep(.0,.32,d.y));
        vec2 p = d.xz * 1.7 / max(.04,d.y) - drift * .0018;
        float vapor = smoothstep(.4 - .28*rain,.73,ridge(p*vec2(.6,1.7)));
        sky = mix(sky, mix(vec3(1.,.77,.59),vec3(.63,.69,.74),vapor),vapor*smoothstep(.03,.12,d.y));
        sky += vec3(1.,.74,.33)*(.32*exp(-6.*r)+.32*exp(-19.*r));
        sky = mix(sky,vec3(1.,.99,.77),1.-smoothstep(.029,.031,r));
        float horizon = max(0.,ridge(d.xz*9.)-.28) * .16;
        sky = mix(sky,vec3(.24,.32,.4),1.-smoothstep(horizon,horizon+.0015,d.y));
        float shore = max(0.,ridge(d.xz*14.+.12)-.34) * .115;
        sky = mix(sky,vec3(.085,.17,.24),1.-smoothstep(shore,shore+.001,d.y));
        sky = mix(sky,vec3(.20,.28,.34),rain);
        gl_FragColor = vec4(sky,1.);
        #include <colorspace_fragment>
      }`
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), material);
  dome.frustumCulled = false;
  return dome;
}

export function sprayCloud() {
  const count = 256;
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  geometry.setAttribute('position', positions);
  const mist = new THREE.Points(geometry, new THREE.PointsMaterial({
    color: 0xdbffff, size: .058, transparent: true, opacity: .78, depthWrite: false
  }));
  mist.frustumCulled = false;
  const drops = Array.from({ length: count }, () => ({ life: 0 }));
  let cursor = 0, budget = 0;
  function step(hull, delta, state) {
    const s = Math.sin(hull.heading), c = Math.cos(hull.heading);
    const power = Math.min(1, Math.max(0, (hull.speed - 2) / 9) + hull.impact / 24);
    budget += power * delta * 380;
    while (budget >= 1) {
      budget--;
      const side = cursor % 2 ? -1 : 1;
      const drop = drops[cursor];
      cursor = (cursor + 1) % count;
      const along = .25 + Math.random() * 1.15, lateral = side * (.7 + Math.random() * .24);
      const force = side * (1.2 + Math.random() * 3.2) * power;
      drop.x = hull.x + c * lateral + s * along;
      drop.z = hull.z + s * lateral - c * along;
      drop.y = hull.y + hull.pitch * along;
      drop.vx = force * c + hull.vx * .4 + state.windEast * .08;
      drop.vz = force * s + hull.vz * .4 - state.windNorth * .08;
      drop.vy = 1 + Math.random() * power * 3.2;
      drop.life = .52;
    }
    let visible = 0;
    for (const drop of drops) {
      if (drop.life <= 0) continue;
      drop.life -= delta;
      drop.vy -= 9.81 * delta;
      drop.x += drop.vx * delta;
      drop.y += drop.vy * delta;
      drop.z += drop.vz * delta;
      positions.setXYZ(visible++, drop.x, drop.y, drop.z);
    }
    geometry.setDrawRange(0, visible);
    positions.needsUpdate = true;
  }
  return { mist, step, reset() { for (const drop of drops) drop.life = 0; budget = 0; } };
}
