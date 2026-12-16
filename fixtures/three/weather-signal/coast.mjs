import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The boats and the shader use the same directions, wavenumbers and amplitudes.
const waves = [[.8, .6, 2.5, .05], [-.28, .96, 4.4, .022], [.6, -.8, 6.9, .014]];
export function waterHeight(x, z, time) {
  let height = -.14;
  for (const [dx, dz, k, amplitude] of waves) {
    height += amplitude * Math.sin(k * (x * dx + z * dz) - Math.sqrt(9.81 * k) * time);
  }
  return height;
}

// At sea level each wave's angular frequency follows the deep water relation
// omega² = g k. The island stays fixed while the crests travel past the jetty.
function sea(scene, time) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(94, 94, 158, 158), new THREE.ShaderMaterial({
    uniforms: { time, waves: { value: waves.map(params => new THREE.Vector4(...params)) } },
    vertexShader: `
      uniform float time;
      uniform vec4 waves[3];
      varying vec3 point;
      varying vec2 slope;
      void swell(vec2 d, float k, float a) {
        float phase = k * dot(point.xz, d) - sqrt(9.81*k) * time;
        point.y += a * sin(phase);
        slope += a*k * d*cos(phase);
      }
      void main() {
        point = vec3(position.x, -0.14, -position.y);
        slope = vec2(0.0);
        for (int i = 0; i < 3; i++) swell(waves[i].xy, waves[i].z, waves[i].w);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(point,1.0);
      }`,
    fragmentShader: `
      uniform float time;
      varying vec3 point;
      varying vec2 slope;
      void main() {
        vec3 v = normalize(cameraPosition - point);
        vec2 s = slope;
        s.y += 0.025 * cos(22.0*point.z + 5.0*point.x - 3.0*time);
        vec3 n = normalize(vec3(-s.x, 1., -s.y));
        float rim = pow(1.-max(0., dot(v,n)), 2.6);
        float dist = length(point.xz);
        float wake = sin(10.0*dist - 2.5*time + point.y*36.);
        float foam = (1.-smoothstep(1.45,2.05,dist))*smoothstep(.66,1.,wake);
        vec3 ink = vec3(.006,.05,.093);
        vec3 color = mix(ink, vec3(.04,.27,.33), rim + .6*point.y+.09);
        color *= mix(.38,1.,smoothstep(1.15,2.2,dist));
        float glint = dot(reflect(-v,n), normalize(vec3(.07,.18,-1.)));
        color += vec3(1.,.48,.19) * pow(max(0.,glint),52.) * smoothstep(2.,6.,dist);
        color += vec3(.15,.47,.46)*foam;
        color = mix(color, vec3(.46,.38,.36), smoothstep(6.,34.,dist));
        gl_FragColor = vec4(color,1.);
        #include <colorspace_fragment>
      }`
  }));
  mesh.frustumCulled = false;
  scene.add(mesh);
}

function sky(scene) {
  const background = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.) * mat3(viewMatrix);
        gl_Position = vec4(position.xy, 1., 1.);
      }`,
    fragmentShader: `
      varying vec3 ray;
      void main() {
        vec3 r = normalize(ray);
        float h = max(r.y,0.);
        vec3 sky = mix(vec3(.87,.47,.26),vec3(.12,.22,.34),smoothstep(0.,.18,h));
        float d = length(r - normalize(vec3(-.265,.055,-1.)));
        sky += vec3(.86,.39,.12)*exp(-d*13.);
        sky = mix(sky,vec3(1.,.90,.60),1.-smoothstep(.024,.0255,d));
        float bank = sin(19.*r.x)+.5*sin(61.*r.x+1.8);
        float high = .014+.017*bank+.05*abs(r.x+.38);
        if (r.y < high) sky = vec3(.22,.24,.31);
        if (r.y < .014+.009*cos(r.x*37.)-.003*bank) sky = vec3(.13,.18,.25);
        if (r.y < 0.) sky = mix(vec3(.33,.31,.33),vec3(.46,.38,.36),smoothstep(0.,.044,-r.y));
        gl_FragColor = vec4(sky,1.);
        #include <colorspace_fragment>
      }`
  }));
  background.frustumCulled = false;
  background.renderOrder = -10;
  scene.add(background);
}

// Merge the static parts by material to keep the number of draw calls small.
export function model(parent) {
  const shapes = [];
  const place = (geometry, color, x, y, z, rotation = []) => {
    const geo = geometry.index ? geometry.toNonIndexed() : geometry;
    geo.deleteAttribute('uv');
    geo.rotateX(rotation[0] || 0);
    geo.rotateZ(rotation[2] || 0);
    geo.rotateY(rotation[1] || 0);
    geo.translate(x, y, z);
    const rgb = new THREE.Color(color);
    const colors = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    shapes.push(geo);
  };
  return {
    box: (color, x, y, z, w, h, d, rotation) => place(new THREE.BoxGeometry(w, h, d), color, x, y, z, rotation),
    cone: (color, x, y, z, top, bottom, height, n = 12, rotation) =>
      place(new THREE.CylinderGeometry(top, bottom, height, n), color, x, y, z, rotation),
    stone: (color, x, y, z, radius, rotation) => place(new THREE.DodecahedronGeometry(radius), color, x, y, z, rotation),
    build() {
      const geometry = mergeGeometries(shapes);
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82, flatShading: true }));
      parent.add(mesh);
      shapes.forEach(shape => shape.dispose());
      return mesh;
    }
  };
}

function halo(scene, x, y, z) {
  const material = new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    uniforms: { intensity: { value: 0 } },
    vertexShader: `
      varying vec2 xy;
      void main(){
        xy = position.xy*2.;
        vec4 center = modelViewMatrix * vec4(0.,0.,0.,1.);
        center.xy += position.xy;
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `
      varying vec2 xy;
      uniform float intensity;
      void main(){
        gl_FragColor = vec4(1.,.56,.18, intensity * pow(max(0.,1.-length(xy)),3.));
      }`
  });
  const flare = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  flare.position.set(x, y, z);
  scene.add(flare);
  return material.uniforms.intensity;
}

export function coast(scene) {
  const time = { value: 0 };
  sea(scene, time);
  sky(scene);
  const paint = model(scene);
  const { box, cone, stone } = paint;
  const iron = '#24384a', spruce = '#295054', cream = '#ffe6b8', coral = '#d74326', amber = '#ffb238';
  const x = -.72, z = -.37;
  // A solid foundation, wave breaks, a timber pier and a boarding ladder.
  cone('#263d48', 0, -.29, 0, 1.08, 1.38, 1.05, 9);
  for (let i = 0; i < 32; i++) {
    const a = 2.39996 * i;
    const r = 1.05 + .53 * (.5 + .5 * Math.sin(29 * i));
    stone(['#416064', '#343f52', '#233d54', '#4c606c'][i % 4],
      Math.cos(a) * r, -.17, Math.sin(a) * r * .8, .25 + .13 * Math.cos(a * 8), [a, a * 2]);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) box('#bc7950', 1.23 + i * .124, .11, side * .135, .108, .08, .272);
    for (const i of [0, 1, 2]) {
      const px = 1.3 + i * .435;
      cone(iron, px, -.03, side * .24, .043, .054, .62, 8);
      cone(cream, px, .27, side * .24, .044, .044, .075, 8);
    }
    box(iron, .97, .365, .015 + side * .129, .047, .65, .036, [0, 0, .59]);
  }
  for (let i = 0; i < 5; i++) box(amber, 1.28 - i * .087, .2 + i * .092, 0, .08, .03, .31);
  for (const side of [-1, 1]) {
    box(iron, 0, .575, side * .852, 2.43, .06, .042);
    for (let i = -3; i <= 3; i++) box(i % 2 ? cream : amber, i * .33, .44, side * .852, .19, .09, .016, [0, 0, -.37]);
    box(iron, side * 1.19, .58, 0, .044, .06, 1.7);
    for (const s of [-1, 1]) {
      box(iron, side * 1.16, .32, s * .81, .115, .565, .116);
      cone(coral, side * 1.16, .68, s * .81, .036, .055, .16, 8);
      cone(cream, side * 1.16, .715, s * .81, .043, .048, .042, 8);
    }
  }
  // Red and ivory daymark below the lantern room.
  cone(iron, x, .66, z, .395, .44, .12);
  for (let i = 0; i < 5; i++) {
    cone(i % 2 ? coral : cream, x, .834 + i * .232, z, .368 - i * .031, .399 - i * .031, .232);
    if (!(i % 2)) box(iron, x, .83 + i * .232, z + .378 - i * .031, .084, .147, .04);
  }
  cone(iron, x, 1.94, z, .42, .22, .14);
  cone(coral, x, 2.012, z, .435, .435, .074);
  cone(iron, x, 2.08, z, .255, .255, .11);
  for (let i = 0; i < 12; i++) {
    const a = Math.PI * i / 6;
    cone(iron, x + .382 * Math.sin(a), 2.119, z + .382 * Math.cos(a), .01, .01, .153, 5);
    if (!(i % 2)) cone(iron, x + .226 * Math.sin(a), 2.293, z + .226 * Math.cos(a), .018, .018, .375, 6);
  }
  cone(iron, x, 2.483, z, .316, .316, .05);
  cone(coral, x, 2.591, z, .082, .326, .18);
  cone(iron, x, 2.737, z, .028, .082, .153);
  cone(amber, x, 2.85, z, .017, .017, .196, 8);
  const rail = new THREE.Mesh(new THREE.TorusGeometry(.38, .012, 5, 36), new THREE.MeshStandardMaterial({ color: iron }));
  rail.rotation.x = Math.PI / 2;
  rail.position.set(x, 2.19, z);
  scene.add(rail);
  // The station keeper's hut occupies the optional Library beacon slot.
  const hut = model(scene);
  hut.box(spruce, .54, .84, -.32, .84, .48, .67);
  hut.box(iron, .54, .65, -.32, .89, .10, .71);
  for (const dir of [-1, 1]) {
    hut.box(coral, .54, 1.157, -.32 + .21 * dir, 1.03, .07, .50, [.44 * dir]);
    hut.box(cream, .54 + dir * .383, .89, .011, .035, .377, .032);
  }
  hut.box(cream, .38, .871, .03, .33, .192, .025);
  hut.box(iron, .38, .871, .047, .022, .19, .013);
  hut.box(amber, .747, .853, .029, .158, .342, .064);
  hut.box(iron, .747, .923, .065, .103, .094, .027);
  hut.box(cream, .967, .878, -.31, .02, .177, .26);
  hut.cone(iron, .826, 1.272, -.435, .046, .05, .48, 8);
  const cabin = hut.build();

  // Stage the coast in layers so the horizon separates from the near rocks.
  for (const side of [-1, 1]) {
    for (let k = 0; k < 28; k++) {
      const distance = 8 + k * .63;
      const lateral = side * (4.2 + 2.45 * Math.sin(k * 1.81) + k * .13);
      const h = .29 + 1.31 * (.5 + .5 * Math.cos(k * 9.7));
      const px = -distance * .48 + lateral * .88;
      const pz = -distance * .88 - lateral * .48;
      stone(k < 7 ? '#465669' : '#677080', px, -.78, pz, h + .6, [k, k * .55]);
      for (const j of [-1, 0, 1]) {
        cone(k < 7 ? '#1e3b46' : '#3d5362', px + j * .22, h - .04, pz, 0, .25, 1.4 - .25 * Math.abs(j), 6);
      }
    }
  }
  paint.build();

  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(.206, .206, .329, 12), new THREE.MeshBasicMaterial());
  lamp.position.set(x, 2.302, z);
  scene.add(lamp);
  const glow = halo(scene, x + .143, 2.31, z + .238);
  const spill = new THREE.PointLight('#ffaf4a', 0, 3.4);
  spill.position.set(x + .345, 2.27, z + .38);
  scene.add(spill);
  const pulse = new THREE.Mesh(new THREE.RingGeometry(.264, .29, 48),
    new THREE.MeshBasicMaterial({ color: '#ffdb94', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  pulse.rotation.x = -Math.PI / 2;
  pulse.position.copy(lamp.position);
  scene.add(pulse);
  return {
    replaceHut: () => { cabin.visible = false; },
    frame(seconds, progress, charge) {
      time.value = seconds;
      const strength = [0, .12, .38, 1][charge];
      const flash = charge ? (1 - progress) ** 3 : 0;
      lamp.material.color.set(['#183750', '#bf7143', '#ffab42', '#ffea9e'][charge]);
      glow.value = strength * .98 + flash;
      spill.intensity = strength * 4.6 + flash * 5.4;
      pulse.material.opacity = .86 * flash;
      pulse.scale.setScalar(1 + 18 * progress);
    }
  };
}
