import * as THREE from 'three';

const dt = 1 / 120;
const iterations = 6;
const v3 = values => new THREE.Vector3(...values);

export function clothSimulation(model, fitting) {
  if (model.schema !== 1 || (!fitting && model.positions.length !== model.rows * model.columns)) throw new Error('Invalid live cloth geometry.');
  const { positions: rest, columns, links, fabric, collider, area } = model;
  const scale = model.mount?.scale ?? 1;
  const points = rest.map(v3);
  const previous = rest.map(v3);
  const velocity = rest.map(() => new THREE.Vector3());
  const force = rest.map(() => new THREE.Vector3());
  const movable = rest.map((_, i) => i).filter(i => fitting ? !fitting.pins.has(i) : i >= columns);
  const normals = fitting ? rest.map(() => new THREE.Vector3()) : null;
  const inverseMass = new Float64Array(points.length);
  const lambda = new Float64Array(links.length);
  const contact = new Uint8Array(points.length);
  const normal = new THREE.Vector3(), tangent = new THREE.Vector3(), flow = new THREE.Vector3(), edge = new THREE.Vector3();
  let carry = 0, wetness = 0, contacts = 0;

  function reset(rain = 0) {
    wetness = THREE.MathUtils.clamp(rain / 62, 0, 1);
    carry = 0;
    contacts = 0;
    for (let i = 0; i < rest.length; i++) {
      points[i].fromArray(rest[i]);
      velocity[i].set(0, 0, 0);
    }
    fitting?.pose(0, points, true);
    for (const i of movable) collide(points[i]);
  }

  function collide(point) {
    if (fitting) return fitting.contact(point);
    const side = collider.halfWidth - Math.abs(point.x);
    const end = collider.halfLength - Math.abs(point.z);
    const top = collider.deck - point.y;
    const bottom = point.y - collider.bottom;
    const penetration = Math.min(side, end, top, bottom);
    if (penetration > 0) {
      if (penetration === top) point.y = collider.deck;
      else if (penetration === bottom) point.y = collider.bottom;
      else if (penetration === side) point.x = (point.x < 0 ? -1 : 1) * collider.halfWidth;
      else point.z = (point.z < 0 ? -1 : 1) * collider.halfLength;
    }
    const x = point.x - collider.x, z = point.z - collider.z;
    const y = point.y - THREE.MathUtils.clamp(point.y, collider.low, collider.high);
    const distance = Math.hypot(x, y, z);
    if (distance >= collider.radius) return penetration > 0;
    const offset = collider.radius / Math.max(distance, 1e-8) - 1;
    if ((point.y >= collider.deck && point.y + y * offset < collider.deck) || distance < 1e-8) {
      const slice = Math.sqrt(collider.radius ** 2 - y ** 2);
      const horizontal = Math.hypot(x, z);
      point.x = collider.x + (horizontal > 1e-8 ? x * slice / horizontal : 0);
      point.z = collider.z + (horizontal > 1e-8 ? z * slice / horizontal : slice);
    } else {
      point.addScaledVector(edge.set(x, y, z), offset);
    }
    return true;
  }

  function substep(wind, gravity, rain) {
    const target = THREE.MathUtils.clamp(rain / 62, 0, 1);
    wetness += (target - wetness) * (1 - Math.exp(-(target > wetness ? fabric.absorption : .12) * dt));
    const density = fabric.density * (1 + fabric.wetGain * wetness);
    const loss = Math.exp(-(1.9 + wetness * .75) * dt);
    if (fitting) {
      fitting.pose(dt, points);
      for (const value of normals) value.set(0, 0, 0);
      for (const [a, b, c] of model.triangles) {
        normal.subVectors(points[b], points[a]).cross(tangent.subVectors(points[c], points[a]));
        normals[a].add(normal);
        normals[b].add(normal);
        normals[c].add(normal);
      }
    }
    for (const i of movable) {
      const at = points[i];
      if (fitting) normal.copy(normals[i]).normalize();
      else {
        const col = i % columns;
        normal.subVectors(points[col === columns - 1 ? i : i + 1], points[col === 0 ? i : i - 1]);
        tangent.subVectors(points[Math.min(i + columns, points.length - columns + col)], points[i - columns]);
        normal.cross(tangent).normalize();
      }
      // Wind and gravity arrive in deck-local meters. The mesh and its velocities stay in source units.
      flow.copy(wind).addScaledVector(velocity[i], -scale).clampLength(0, 31);
      const incidence = normal.dot(flow);
      force[i].copy(normal).multiplyScalar(.44 * incidence * Math.abs(incidence) / density)
        .addScaledVector(flow, .077 * flow.length() / density).clampLength(0, 36).divideScalar(scale);
      inverseMass[i] = 1 / (area[i] * scale ** 2 * density);
      previous[i].copy(at);
    }
    for (const i of movable) {
      velocity[i].multiplyScalar(loss).addScaledVector(force[i], dt).addScaledVector(gravity, dt / scale);
      points[i].addScaledVector(velocity[i], dt);
    }
    contact.fill(0);
    lambda.fill(0);
    for (let pass = 0; pass < iterations; pass++) {
      for (let i = 0; i < links.length; i++) {
        const [a, b, length, compliance] = links[i];
        const difference = edge.subVectors(points[a], points[b]);
        const distance = difference.length();
        if (distance < 1e-7 || (inverseMass[a] === 0 && inverseMass[b] === 0)) continue;
        const alpha = compliance / (dt * dt);
        const correction = (length - distance - alpha * lambda[i]) / (inverseMass[a] + inverseMass[b] + alpha);
        lambda[i] += correction;
        points[a].addScaledVector(difference, inverseMass[a] * correction / distance);
        points[b].addScaledVector(difference, -inverseMass[b] * correction / distance);
      }
      if (!fitting || pass === 0 || pass === iterations - 1) {
        for (const i of movable) {
          if (collide(points[i])) contact[i] = 1;
        }
      }
    }
    contacts = 0;
    for (const i of movable) {
      contacts += contact[i];
      velocity[i].subVectors(points[i], previous[i]).multiplyScalar((contact[i] ? .76 : 1) / dt).clampLength(0, 12 / scale);
    }
  }

  reset();
  return {
    points, reset,
    advance(delta, wind, gravity, rain) {
      carry += THREE.MathUtils.clamp(delta, 0, .075);
      let stepped = false;
      while (carry + 1e-9 >= dt) {
        carry -= dt;
        substep(wind, gravity, rain);
        stepped = true;
      }
      return stepped;
    },
    get wetness() { return wetness; },
    get contacts() { return contacts; }
  };
}

export function wearableCloth(boat, model) {
  const sim = clothSimulation(model);
  const geometry = new THREE.BufferGeometry();
  const vertices = new THREE.Float32BufferAttribute(new Float32Array(sim.points.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', vertices);
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(model.uv.flat(), 2));
  geometry.setIndex(model.triangles);
  const fabric = new THREE.MeshStandardMaterial({ color: model.fabric.color, roughness: .89, side: THREE.DoubleSide });
  const dry = fabric.color.clone();
  const cape = new THREE.Mesh(geometry, fabric);
  cape.frustumCulled = false;
  boat.add(cape);
  const suit = new THREE.MeshStandardMaterial({ color: '#263c44', roughness: .76 });
  const equipment = new THREE.MeshStandardMaterial({ color: '#e4ded1', roughness: .57 });
  function part(shape, material, x, y, z) {
    const mesh = new THREE.Mesh(shape, material);
    mesh.position.set(x, y, z);
    boat.add(mesh);
    return mesh;
  }
  const { collider } = model;
  part(new THREE.CapsuleGeometry(collider.radius, collider.high - collider.low, 6, 16), suit,
    collider.x, (collider.low + collider.high) / 2, collider.z);
  part(new THREE.SphereGeometry(.162, 16, 10), equipment, 0, 1.47, -.12);
  part(new THREE.SphereGeometry(.171, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), suit, 0, 1.5, -.12);
  for (const x of [-.16, .16]) part(new THREE.CapsuleGeometry(.095, .24, 4, 10), suit, x, .43, -.08);

  // The open U-shaped hem follows both sides and the lower row.
  const outline = [...Array.from({ length: model.rows }, (_, row) => row * model.columns),
    ...Array.from({ length: model.columns - 1 }, (_, column) => (model.rows - 1) * model.columns + column + 1),
    ...Array.from({ length: model.rows - 1 }, (_, row) => (model.rows - 1 - row) * model.columns - 1)];
  const seamGeometry = new THREE.BufferGeometry();
  const ribbon = new THREE.Float32BufferAttribute(new Float32Array(outline.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
  seamGeometry.setAttribute('position', ribbon);
  const seam = new THREE.Line(seamGeometry, new THREE.LineBasicMaterial({ color: '#574019' }));
  seam.frustumCulled = false;
  boat.add(seam);
  function paint() {
    sim.points.forEach((point, index) => vertices.setXYZ(index, point.x, point.y, point.z));
    outline.forEach((index, i) => {
      const point = sim.points[index];
      ribbon.setXYZ(i, point.x, point.y, point.z + .003);
    });
    ribbon.needsUpdate = true;
    vertices.needsUpdate = true;
    geometry.computeVertexNormals();
    fabric.color.copy(dry).multiplyScalar(1 - sim.wetness * .34);
    fabric.roughness = .89 - sim.wetness * .33;
  }
  paint();
  return { sim, paint };
}
