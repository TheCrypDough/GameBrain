import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { clothSimulation } from './live-cloth.mjs';

const stepTime = 1 / 30;
const thickness = .004;

export function movingBodyFitting(model, motion) {
  const { body, anchors } = model;
  const stride = body.vertices * 3;
  if (body.fps !== 30 || motion.length !== stride * body.frames) throw new Error('The sampled body motion is incomplete.');
  const positions = motion.slice(0, stride);
  const geometry = new THREE.BufferGeometry();
  const attribute = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', attribute);
  geometry.setIndex(body.triangles.flat());
  const tree = new MeshBVH(geometry, { indirect: true });
  const duration = (body.frames - 1) * stepTime;
  const bounds = new THREE.Box3();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const tangent = new THREE.Vector3(), side = new THREE.Vector3(), normal = new THREE.Vector3();
  const nearest = { point: new THREE.Vector3() };
  let clock = 0, lastPose = -1, moving = true;

  function triangle([first, second, third]) {
    a.fromBufferAttribute(attribute, first);
    b.fromBufferAttribute(attribute, second);
    c.fromBufferAttribute(attribute, third);
    tangent.subVectors(b, a);
    normal.crossVectors(tangent, side.subVectors(c, a)).normalize();
  }

  const driver = {
    pins: new Set(anchors.map(anchor => anchor.point)),
    pose(dt, points, reset) {
      if (reset) clock = 0;
      else if (moving) clock = (clock + dt) % (duration * 2);
      const time = Math.min(clock, duration * 2 - clock);
      if (time === lastPose && !reset) return;
      lastPose = time;
      const frame = time / stepTime;
      const from = Math.min(Math.floor(frame), body.frames - 2);
      const blend = frame - from;
      const start = from * stride;
      for (let i = 0; i < stride; i++) positions[i] = THREE.MathUtils.lerp(motion[start + i], motion[start + stride + i], blend);
      tree.refit();
      tree.getBoundingBox(bounds).expandByScalar(.15);
      attribute.needsUpdate = true;
      for (const { point, face, weight, offset } of anchors) {
        triangle(face);
        tangent.normalize();
        side.crossVectors(normal, tangent);
        points[point].copy(a).multiplyScalar(weight[0]).addScaledVector(b, weight[1]).addScaledVector(c, weight[2])
          .addScaledVector(tangent, offset[0]).addScaledVector(side, offset[1]).addScaledVector(normal, offset[2]);
      }
    },
    contact(point) {
      if (!bounds.containsPoint(point) || !tree.closestPointToPoint(point, nearest, 0, .15) || nearest.distance >= .15) return false;
      triangle(body.triangles[nearest.faceIndex]);
      const penetration = thickness - side.subVectors(point, nearest.point).dot(normal);
      if (penetration <= 0 || normal.lengthSq() < .5) return false;
      point.addScaledVector(normal, penetration);
      return true;
    }
  };
  const simulation = clothSimulation(model, driver);
  return { simulation, geometry, pins: driver.pins, setMoving(value) { moving = value; } };
}

export function bindGarment(root, fitted) {
  const tolerance = .00001;
  const grid = new Map();
  const cell = value => Math.floor(value / tolerance);
  fitted.forEach(([x, y, z], i) => {
    const key = [cell(x), cell(y), cell(z)].join(',');
    const indices = grid.get(key) ?? [];
    indices.push(i);
    grid.set(key, indices);
  });
  const value = new THREE.Vector3(), target = new THREE.Vector3();
  const bindings = [];
  root.updateMatrixWorld(true);
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    mesh.geometry = mesh.geometry.clone();
    const position = mesh.geometry.getAttribute('position');
    position.setUsage(THREE.DynamicDrawUsage);
    const inverse = mesh.matrixWorld.clone().invert();
    const map = Array.from({ length: position.count }, (_, i) => {
      value.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      const x = cell(value.x), y = cell(value.y), z = cell(value.z);
      let closest = -1, distance = tolerance ** 2;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -1; dz <= 1; dz++) {
            for (const node of grid.get([x + dx, y + dy, z + dz].join(',')) ?? []) {
              const delta = value.distanceToSquared(target.fromArray(fitted[node]));
              if (delta < distance) {
                distance = delta;
                closest = node;
              }
            }
          }
        }
      }
      if (closest === -1) throw new Error('A surface vertex could not be joined to the saved fitting.');
      return closest;
    });
    mesh.frustumCulled = false;
    bindings.push({ mesh, position, inverse, map });
  });
  if (!bindings.length) throw new Error('The fitting has no visible garment mesh.');
  return points => {
    for (const { mesh, position, inverse, map } of bindings) {
      for (let i = 0; i < map.length; i++) {
        value.copy(points[map[i]]).applyMatrix4(inverse);
        position.setXYZ(i, value.x, value.y, value.z);
      }
      position.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
    }
  };
}
