import { Matrix4, Quaternion, Vector3 } from 'three';
import { shotPose } from './camera-move.mjs';

// One camera, no scene assets. Restore the local launch offset to line up with
// the original Blender terrain, building and traffic objects.
export function cameraGltf(plan, origin, waterLevel) {
  const count = 30 * plan.duration + 1;
  const data = new Float32Array(count * 8);
  const times = data.subarray(0, count), positions = data.subarray(count, count * 4), rotations = data.subarray(count * 4);
  const eye = new Vector3(), aim = new Vector3(), up = new Vector3(0, 1, 0);
  const matrix = new Matrix4(), q = new Quaternion(), previous = new Quaternion();
  const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
  for (let i = 0; i < count; i++) {
    const pose = shotPose(plan, i / (count - 1));
    const world = (v, mark) => v.set(origin.east + mark.east, origin.up + waterLevel + mark.height, -origin.north - mark.north);
    world(eye, pose.eye);
    world(aim, pose.target);
    times[i] = i / 30;
    eye.toArray(positions, i * 3);
    for (let j = 0; j < 3; j++) {
      min[j] = Math.min(min[j], positions[i*3+j]);
      max[j] = Math.max(max[j], positions[i*3+j]);
    }
    q.setFromRotationMatrix(matrix.lookAt(eye, aim, up));
    if (i && previous.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    q.toArray(rotations, i * 4);
    previous.copy(q);
  }
  const bytes = new Uint8Array(data.buffer);
  const aspectRatio = { wide: 16 / 9, tall: 9 / 16, square: 1 }[plan.frame];
  return {
    asset: { version: '2.0', generator: 'GameBrain' }, scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ name: 'GameBrain camera', camera: 0, translation: [...positions.slice(0,3)], rotation: [...rotations.slice(0,4)] }],
    cameras: [{ type: 'perspective', perspective: { aspectRatio, yfov: 59 * Math.PI / 180, znear: .12, zfar: 6500 } }],
    animations: [{ name: 'Camera move', channels: ['translation', 'rotation'].map((path, sampler) =>
      ({ sampler, target: { node: 0, path } })), samplers: [1,2].map(output => ({ input: 0, output, interpolation: 'LINEAR' })) }],
    accessors: ['SCALAR', 'VEC3', 'VEC4'].map((type, bufferView) => ({ bufferView, componentType: 5126, count, type,
      ...[{ min: [0], max: [plan.duration] }, { min, max }, {}][bufferView] })),
    bufferViews: [times, positions, rotations].map(({ byteOffset, byteLength }) => ({ buffer: 0, byteOffset, byteLength })),
    buffers: [{ byteLength: bytes.length, uri: 'data:application/octet-stream;base64,' + btoa(String.fromCharCode(...bytes)) }],
    extras: { gamebrainCamera: plan }
  };
}
