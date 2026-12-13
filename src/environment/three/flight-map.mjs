import * as THREE from 'three';

// Render the pinned mesh once. WebGL readback starts at the bottom, so put north in row zero.
export function drawRelief(renderer, canvas, land) {
  const { bounds, origin, relief } = land;
  const size = bounds.getSize(new THREE.Vector2());
  const scale = 768 / Math.max(size.x, size.y);
  const width = Math.round(size.x * scale), height = Math.round(size.y * scale);
  const box = new THREE.Box3();
  for (const geometry of relief) {
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    box.union(geometry.boundingBox);
  }
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      corner: { value: new THREE.Vector2(bounds.min.x + origin.east, bounds.min.y - origin.north) },
      span: { value: size },
      low: { value: box.min.y },
      range: { value: Math.max(0.01, box.max.y - box.min.y) }
    },
    vertexShader: `
      uniform vec2 corner, span;
      uniform float low, range;
      varying float elevation;
      void main() {
        elevation = (position.y - low) / range;
        gl_Position = vec4(2.0 * (position.xz - corner) / span - 1.0, 0.9 - 1.8 * elevation, 1.0);
      }`,
    fragmentShader: `
      varying float elevation;
      void main() {
        vec3 tint = mix(vec3(.086,.298,.38), vec3(.384,.663,.54), smoothstep(0.0,.57,elevation));
        tint = mix(tint, vec3(.882,.788,.57), smoothstep(.57,.9,elevation));
        tint = mix(tint, vec3(1.0,.97,.89), smoothstep(.9,1.0,elevation));
        vec2 slope = vec2(dFdx(elevation), dFdy(elevation));
        float sun = clamp(dot(slope, vec2(55.0, 55.0)), -.38, .25);
        float contour = abs(fract(elevation * 16.0 + .5) - .5);
        float line = smoothstep(.0, max(.001, fwidth(elevation) * 28.0), contour);
        if (fwidth(elevation) < .00001) line = 1.0;
        gl_FragColor = vec4(tint * (1.0 + sun) * mix(.7, 1.0, line), 1.0);
      }`
  });
  const scene = new THREE.Scene();
  for (const geometry of relief) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  const target = new THREE.WebGLRenderTarget(width, height);
  const previous = renderer.getRenderTarget();
  try {
    const pixels = new Uint8Array(width * height * 4);
    renderer.setRenderTarget(target);
    renderer.render(scene, new THREE.Camera());
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), width, height), 0, 0);
  } finally {
    renderer.setRenderTarget(previous);
    target.dispose();
    material.dispose();
  }
}

export function flightMap(renderer, land, location, arrive, relief) {
  const dialog = document.getElementById('flight-map');
  if (!relief && !land.relief.length) return;
  const open = document.getElementById('map-open');
  const surface = document.getElementById('map-surface');
  const canvas = document.getElementById('relief');
  const target = document.getElementById('map-target');
  const east = document.getElementById('map-east');
  const north = document.getElementById('map-north');
  const travel = document.getElementById('map-travel');
  const status = document.getElementById('map-status');
  const { min, max } = land.bounds;
  const width = max.x - min.x, height = max.y - min.y;
  let drawn = false;
  let request;
  east.min = min.x;
  east.max = max.x;
  north.min = -max.y;
  north.max = -min.y;
  surface.style.aspectRatio = width + ' / ' + height;
  surface.style.width = 'min(100%, ' + (38 * width / height) + 'dvh)';
  document.getElementById('map-size').textContent = Math.round(width) + ' × ' + Math.round(height) + ' m';

  function mark(marker, x, z) {
    marker.style.left = (x - min.x) / width * 100 + '%';
    marker.style.top = (z - min.y) / height * 100 + '%';
  }

  function select(x, z) {
    east.value = THREE.MathUtils.clamp(Number(x.toFixed(2)), min.x, max.x);
    north.value = THREE.MathUtils.clamp(Number((-z).toFixed(2)), -max.y, -min.y);
    update();
  }

  function update(message = '') {
    request = null;
    travel.disabled = false;
    status.textContent = message;
    target.hidden = !east.validity.valid || !north.validity.valid;
    if (!target.hidden) {
      const x = east.valueAsNumber, y = north.valueAsNumber;
      mark(target, x, -y);
      const distance = Math.round(Math.hypot(x, y));
      const bearing = (Math.round(Math.atan2(x, y) * 180 / Math.PI) + 360) % 360;
      if (!message) status.textContent = distance ? distance + ' m from launch · ' + String(bearing).padStart(3, '0') + '°' : 'At launch';
    }
  }

  open.hidden = false;
  land.mapImage = () => {
    if (!drawn) {
      if (relief) {
        canvas.width = relief.width;
        canvas.height = relief.height;
        canvas.getContext('2d').drawImage(relief, 0, 0);
        relief.close();
      } else drawRelief(renderer, canvas, land);
      mark(document.getElementById('map-launch'), 0, 0);
      drawn = true;
    }
    return canvas;
  };
  open.addEventListener('click', () => {
    land.mapImage();
    const { x, z } = location();
    select(x, z);
    dialog.showModal();
  });
  document.getElementById('map-close').addEventListener('click', () => dialog.close());
  canvas.addEventListener('click', event => {
    const rect = canvas.getBoundingClientRect();
    select(min.x + width * (event.clientX - rect.left) / rect.width,
      min.y + height * (event.clientY - rect.top) / rect.height);
  });
  dialog.addEventListener('input', () => update());
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.target === east || event.target === north)) travel.click();
  });
  travel.addEventListener('click', () => {
    if (!east.reportValidity() || !north.reportValidity()) return;
    const x = east.valueAsNumber, z = -north.valueAsNumber;
    const tiles = land.destination(x, z);
    if (!tiles) return update('Choose a point inside the landscape.');
    request = { tiles, x, z };
    status.textContent = 'Loading destination…';
    travel.disabled = true;
  });

  return () => {
    if (!request) return;
    const { tiles, x, z } = request;
    const { ready, failed } = land.stream(location(), tiles);
    if (!failed && !ready) return;
    if (failed) return update('Could not load the destination. Try again or choose a different point.');
    const ground = land.landingHeight(x, z, tiles);
    if (!Number.isFinite(ground)) return update('No ground at this point. Choose a different destination.');
    arrive(x, ground, z);
    dialog.close();
  };
}
