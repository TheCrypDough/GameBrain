import { readFile } from 'node:fs/promises';
import { godotEnvironmentRuntime } from './environment-kit.mjs';
import { rescueLaunch, survivalRaft } from './environment/three/launch-art.mjs';
import { defaultRescue } from './environment/three/launch-physics.mjs';
import { encodeGlbDocument } from './glb-model.mjs';

// Bake the same rigid assemblies as the browser player. Retain linear vertex
// colours, normals and metre scale, with no WebGL or DOM dependency.
function vessel(name, { geometry }) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const chunks = ['position', 'normal', 'color'].map(key => Buffer.from(geometry.attributes[key].array.buffer));
  const binary = Buffer.concat(chunks);
  const count = geometry.attributes.position.count;
  return encodeGlbDocument({
    asset: { version: '2.0', generator: 'GameBrain' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 }, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.58 } }],
    accessors: chunks.map((_, bufferView) => ({ bufferView, componentType: 5126, count, type: 'VEC3',
      ...(!bufferView && { min: min.toArray(), max: max.toArray() }) })),
    bufferViews: chunks.map(({ byteLength }, i) => ({ buffer: 0, byteOffset: i * byteLength, byteLength, target: 34962 })),
    buffers: [{ byteLength: binary.length }]
  }, binary);
}

export async function godotLaunchRuntime(fitted, mapped, rescue) {
  const runtime = await godotEnvironmentRuntime(fitted);
  for (const name of ['launch.gd', 'launch.tscn', 'helm.gd', 'launch-physics.gd', 'launch-wake.gd', 'offshore.gdshader', 'launch-smoke.gd']) {
    runtime[name === 'launch-smoke.gd' ? 'smoke.gd' : name] = await readFile(new URL('./environment/godot/' + name, import.meta.url));
  }
  runtime['launch.glb'] = vessel('Launch', rescueLaunch());
  if (!mapped || rescue) runtime['raft.glb'] = vessel('Raft', survivalRaft());
  const mission = mapped ? rescue ? { ...rescue, moored: true } : { ...defaultRescue(), rafts: [] } : rescue ?? defaultRescue();
  runtime['launch.json'] = Buffer.from(JSON.stringify(mission, null, 2) + '\n');
  runtime['gamebrain-godot.json'] = Buffer.from(JSON.stringify({ smokeScript: 'smoke.gd', startupMarker: 'GameBrain launch ready.' }) + '\n');
  runtime['project.godot'] = Buffer.from(runtime['project.godot'].toString()
    .replace('GameBrain Environment', mapped ? rescue ? 'Coastal Rescue' : 'Coastal Launch' : 'Breakwater Rescue').replace('res://environment.tscn', 'res://launch.tscn')
    .replace('[rendering]', '[rendering]\nanti_aliasing/quality/msaa_3d=1'));
  runtime['export_presets.cfg'] = Buffer.from(runtime['export_presets.cfg'].toString()
    .replaceAll('include_filter="', 'include_filter="launch.json,alternate-weather.json,'));
  return runtime;
}
