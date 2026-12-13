import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { Quaternion, Vector3 } from 'three';
import { checkedMove, checkedSequence, defaultMove, sequencePosition, shotPose } from '../src/environment/three/camera-move.mjs';
import { crewHandoff, crewSequence } from '../src/camera-crew.mjs';
import { directedFov, frameCrop } from '../src/environment/three/shot-camera.mjs';
import { cameraGltf } from '../src/environment/three/camera-gltf.mjs';

const bounds = { min: { x: -100, y: -100 }, max: { x: 100, y: 100 } };
const origin = { east: 300, north: -60, up: 12 };
const raw = { ...defaultMove(bounds, 7, 5), frame: 'wide', duration: 10 };
const orbit = checkedMove({ ...raw, move: 'orbit', sweep: -180, from: { east: 0, north: -40, height: 15 },
  aim: { east: 0, north: 0, height: 6 } }, bounds, 50);

test('flight, tracking and orbit camera positions are independent of frame count and window shape', () => {
  const start = shotPose(raw, -1), end = shotPose(raw, 2);
  assert.deepEqual(start.eye, raw.from);
  assert.deepEqual(end.eye, raw.to);
  assert.ok(start.target.height < start.eye.height);
  const eased = shotPose(raw, .25).eye;
  const even = shotPose({ ...raw, ease: false }, .25).eye;
  assert.ok(eased.east > raw.from.east && eased.east < even.east);
  const track = checkedMove({ ...raw, move: 'track', aim: { east: 54, north: 0, height: 2 } }, bounds, 50);
  for (const t of [0,.25,.5,1]) assert.deepEqual(shotPose(track, t).target, track.aim);
  assert.equal(shotPose(orbit, .5).eye.east, 40);
  assert.equal(shotPose(orbit, 1).eye.north, 40);
  for (const aspect of [1,16/9,9/16]) for (const [w,h] of [[375,812], [1920,1080], [800,800]]) {
    const [, , , crop] = frameCrop(w,h,aspect);
    const tangent = Math.tan(directedFov(59, w/h, aspect) * Math.PI / 360) * crop/h;
    assert.ok(Math.abs(tangent - Math.tan(59 * Math.PI / 360)) < 1e-10);
  }
});

test('plan validation rejects a singular view, invalid cue or coordinates and discards unrelated data', () => {
  const reverse = { ...orbit.from, north: 40 };
  for (const bad of [{ move: 'track', to: reverse }, { aim: orbit.from }, { angle: 90 }, { sweep: -362 },
    { sweep: null }, { frame: 'portrait' }, { cue: 55 }, { from: { ...orbit.from, height: 0 } },
    { duration: 1800 }, { from: { ...orbit.from, east: 200 } }, { to: { ...orbit.to, north: NaN } }]) {
    assert.throws(() => checkedMove({ ...orbit, ...bad }, bounds, 50));
  }
  assert.deepEqual(checkedMove({ ...orbit, notes: 'private', aim: { ...orbit.aim, secret: true } }, bounds, 50), orbit);
});

test('cuts have exact boundaries and imported sequences cannot control other player state', () => {
  const a = { alternate: false, plan: { ...raw, duration: 5 } };
  const b = { alternate: true, plan: orbit };
  const sequence = checkedSequence({ version: 1, shots: [a, { ...b, private: true }, b], duration: 100, extra: 'ignored' }, bounds, 50, true);
  assert.deepEqual(sequence, { version: 1, shots: [a,b,b], duration: 25 });
  for (const [time, index, progress] of [[-1,0,0], [5,1,0], [10,1,.5], [15,2,0], [25,2,1], [28,2,1]]) {
    assert.deepEqual(sequencePosition(sequence, time/25), { ...sequence.shots[index], index, progress });
  }
  assert.throws(() => checkedSequence(sequence, bounds, 50, false));
  for (const shots of [[a,b], [a,a,a,a], [b,b,b], [a,b,{ ...a, alternate: 'yes' }],
    [a,b,{ ...a, plan: { ...orbit, frame: 'tall' } }]]) {
    assert.throws(() => checkedSequence({ version: 1, shots }, bounds, 50, true));
  }
});

test('crew stages around a landmark at the edge and rejects invented subjects, weather or unassigned fields', () => {
  const scene = { bounds, end: 50, roof: 100, subjects: { street: { east: -100, north: 100, height: 1 } }, weather: { main: {} } };
  const shot = { move: 'track', subject: 'street', weather: 'main', cue: 0, intent: 'Arrival' };
  const director = { opening: shot, turn: { ...shot, move: 'travel' }, ending: { ...shot, move: 'orbit' }, note: 'Three views' };
  const side = { side: 'west', framing: 'wide', direction: 'counterclockwise' };
  const camera = { opening: side, turn: side, ending: side, note: 'From the side' };
  const edit = { opening: 'even', turn: 'even', ending: 'ease', rhythm: '5-10-5', note: 'Hold the arrival' };
  for (const bad of [{ subject: 'tower' }, { weather: 'alternate' }, { cue: 51 }, { side: 'south' }]) {
    assert.throws(() => crewHandoff({ scene, stage: 0 }, JSON.stringify({ ...director, opening: { ...shot, ...bad } })));
  }
  const { sequence } = crewSequence({ scene, frame: 'tall' }, [director, camera, edit]);
  assert.equal(sequence.duration, 20);
  assert.ok(sequence.shots.every(s => s.plan.from.height > scene.roof && s.plan.frame === 'tall'));
});

test('camera glTF preserves the world offset, aim and quaternion continuity across the complete arc', () => {
  const gltf = cameraGltf(orbit, origin, 3);
  const bytes = Buffer.from(gltf.buffers[0].uri.split(',')[1], 'base64');
  const [time, position, rotation] = gltf.bufferViews.map(v =>
    new Float32Array(bytes.buffer, bytes.byteOffset + v.byteOffset, v.byteLength / 4));
  assert.equal(time.length, 301);
  assert.equal(time.at(-1), 10);
  const last = new Quaternion();
  time.forEach((seconds, i) => {
    const pos = new Vector3().fromArray(position, i * 3);
    const q = new Quaternion().fromArray(rotation, i * 4);
    const expected = shotPose(orbit, seconds / 10).eye;
    assert.ok(pos.distanceTo(new Vector3(expected.east + 300, 30, 60 - expected.north)) < .0001);
    const direction = new Vector3(300, 21, 60).sub(pos).normalize();
    assert.ok(new Vector3(0,0,-1).applyQuaternion(q).dot(direction) > .99999);
    if (i) assert.ok(q.dot(last) > .999);
    last.copy(q);
  });
});

const blender = process.env.GAMEBRAIN_TEST_BLENDER;
test('Blender imports the orbit as editable camera keys in the original geographic frame', { skip: !blender }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-camera-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, 'move.gltf');
  await writeFile(file, JSON.stringify(cameraGltf(orbit, origin, 3)));
  const code = `import bpy,sys,math
from mathutils import Vector
scene = bpy.context.scene
before = set(scene.objects)
assert bpy.ops.import_scene.gltf(filepath=sys.argv[-1]) == {'FINISHED'}
cam = next(obj for obj in scene.objects if obj not in before and obj.type == 'CAMERA')
start, end = cam.animation_data.action.frame_range
assert abs(end-start-10*scene.render.fps/scene.render.fps_base) < .01
for t, expected in [(0,(300,-100,30)),(.5,(340,-60,30)),(1,(300,-20,30))]:
    scene.frame_set(round(start+(end-start)*t))
    pos = cam.matrix_world.translation
    assert (pos-Vector(expected)).length < .01
    forward = cam.matrix_world.to_quaternion() @ Vector((0,0,-1))
    assert forward.dot((Vector((300,-60,21))-pos).normalized()) > .99999
print("GameBrain camera verified")`;
  const result = await promisify(execFile)(blender, ['--background', '--factory-startup', '--disable-autoexec',
    '--python-exit-code', '2', '--python-expr', code, '--', file], { timeout: 45000, windowsHide: true });
  assert.match(result.stdout, /GameBrain camera verified/u);
});
