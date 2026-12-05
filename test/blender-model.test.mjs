import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, realpath, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { promisify } from 'node:util';
import { blenderModelSpecialist, createBlenderModelRunner } from '../src/blender-model-runner.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const runFile = promisify(execFile);
const blenderExecutable = process.env.GAMEBRAIN_TEST_BLENDER;
const godotExecutable = process.env.GAMEBRAIN_TEST_GODOT_MODEL;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

const sceneFixture = `
import bpy
import sys

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = "Packing Scene"
kit = bpy.data.collections.new("Beacon Kit")
scene.collection.children.link(kit)

bpy.ops.mesh.primitive_cube_add(size=1)
mesh = bpy.context.object
mesh.name = "Beacon Mesh"
for collection in list(mesh.users_collection):
    collection.objects.unlink(mesh)
kit.objects.link(mesh)
material = bpy.data.materials.new("Beacon paint")
material.use_nodes = True
image = bpy.data.images.new("Beacon pixels", 4, 4)
image.pixels[:] = [0.1, 0.5, 0.7, 1.0] * 16
image.pack()
texture = material.node_tree.nodes.new("ShaderNodeTexImage")
texture.image = image
material.node_tree.links.new(texture.outputs["Color"], material.node_tree.nodes.get("Principled BSDF").inputs["Base Color"])
mesh.data.materials.append(material)

armature = bpy.data.armatures.new("Beacon Armature")
rig = bpy.data.objects.new("Beacon Rig", armature)
kit.objects.link(rig)
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
bone = armature.edit_bones.new("BeaconBone")
bone.head = (0, 0, 0)
bone.tail = (0, 0, 1)
bpy.ops.object.mode_set(mode="OBJECT")
group = mesh.vertex_groups.new(name="BeaconBone")
group.add([vertex.index for vertex in mesh.data.vertices], 1.0, "REPLACE")
skin = mesh.modifiers.new("Beacon Skin", "ARMATURE")
skin.object = rig
mesh.parent = rig
pose = rig.pose.bones["BeaconBone"]
pose.rotation_mode = "XYZ"
pose.rotation_euler.z = 0
pose.keyframe_insert(data_path="rotation_euler", frame=1)
pose.rotation_euler.z = 0.8
pose.keyframe_insert(data_path="rotation_euler", frame=12)
rig.animation_data.action.name = "BeaconTurn"
scene.frame_end = 12

bpy.ops.mesh.primitive_cube_add(size=3)
bpy.context.object.name = "Other Scene Object"
bpy.ops.wm.save_as_mainfile(filepath=sys.argv[sys.argv.index("--") + 1])
`;

const godotFixture = `extends SceneTree

func _initialize() -> void:
    var state := GLTFState.new()
    var importer := GLTFDocument.new()
    if importer.append_from_file(OS.get_cmdline_user_args()[0], state) != OK:
        quit(1)
        return
    var model := importer.generate_scene(state)
    if not model:
        quit(2)
        return
    var meshes := model.find_children("*", "MeshInstance3D", true, false)
    var players := model.find_children("*", "AnimationPlayer", true, false)
    if meshes.size() != 1 or players.size() != 1:
        model.free()
        quit(3)
        return
    var beacon := meshes[0] as MeshInstance3D
    var paint := beacon.mesh.surface_get_material(0) as StandardMaterial3D
    var animation := players[0] as AnimationPlayer
    var passed: bool = beacon.skin != null and paint != null and paint.albedo_texture != null and animation.has_animation("BeaconTurn")
    print("Imported one textured, skinned and animated Beacon mesh: ", passed, " ", animation.get_animation_list())
    model.free()
    quit(0 if passed else 4)
`;

test('Blender model request retains a single pinned version and requires the dedicated Build scope', () => {
  const store = openStudio(':memory:');
  try {
    const project = store.createProject({ title: 'Beacon', creator: 'Studio', media: 'game', description: 'Test project.' });
    const other = store.createProject({ title: 'Other', creator: 'Studio', media: 'game', description: 'Unrelated project.' });
    const source = store.library.save(null, { title: 'Beacon source', label: 'Model v1' }, {
      id: '79eb81c1-c928-470d-acca-c6e2be445d01', filename: 'beacon.blend', kind: 'model', preview: null, size: 1, sha256: 'a'.repeat(64)
    });
    store.library.pin(project, source.assetId, source.versionId);
    const fields = { versionId: source.versionId, title: 'Beacon', collection: 'Beacon Kit', animations: 'yes' };
    assert.throws(() => store.content.blenderModelRequest(other, fields), /Pin the .blend/u);
    const model = store.content.blenderModelRequest(project, fields);
    assert.throws(() => store.missions.draftBlenderModel(project, model), /Allow Build/u);
    store.missions.saveScope(project, { workspace: tmpdir(), mode: 'yolo', agentIds: [blenderModelSpecialist.id], actions: ['build'] });
    const draft = store.missions.details(project, store.missions.draftBlenderModel(project, model));
    assert.equal(draft.state, 'draft');
    assert.deepEqual(JSON.parse(draft.tasks[0].input).blenderModel, { ...model, source: { ...model.source } });
  } finally { store.close(); }
});

test('exports only the reviewed Blender collection, verifies the GLB and pins the exact bytes with their source', {
  skip: !blenderExecutable && 'Set GAMEBRAIN_TEST_BLENDER for the native Blender model export.', timeout: 180_000
}, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-blender-model-')));
  const sourceDirectory = join(root, 'incoming');
  const storageDirectory = join(root, 'library');
  const scratchRoot = join(root, 'scratch');
  const store = openStudio(':memory:');
  const libraryFiles = createLibraryFiles({ sourceDirectory, storageDirectory });
  const blenderModel = createBlenderModelRunner({ jobs: store.blenderModelJobs, executable: blenderExecutable, scratchRoot, libraryFiles,
    loadSource: store.content.blenderSource });
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, blenderModel });
  const key = 'blender-model-studio-fixture-key';
  const server = createStudioServer({ store, accessKey: key, libraryFiles, runner });
  let clock = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
  t.after(async () => {
    try { await worker.stop(); await runner.stop(); }
    finally {
      if (server.listening) await new Promise(resolve => server.close(resolve));
      store.close();
      await rm(root, { recursive: true, force: true });
    }
  });
  await mkdir(sourceDirectory);
  const script = join(root, 'fixture.py');
  const blend = join(sourceDirectory, 'beacon.blend');
  await writeFile(script, sceneFixture);
  await runFile(blenderExecutable, ['--background', '--factory-startup', '--python-exit-code', '1', '--python', script, '--', blend],
    { timeout: 45_000, windowsHide: true });
  const original = await readFile(blend);
  const rights = { credit: 'Fixture artist', rights: 'Original game fixture', source: 'https://example.test/beacon' };
  const project = store.createProject({ title: 'Beacon', creator: 'Studio', media: 'game', description: 'Model fixture.' });
  const other = store.createProject({ title: 'Other', creator: 'Studio', media: 'game', description: 'Unrelated project.' });
  const asset = await libraryFiles.attach('beacon.blend', snapshot => store.library.save(null, { ...rights, title: 'Beacon source', label: 'Model v1' }, snapshot));
  store.library.pin(project, asset.assetId, asset.versionId);
  store.missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [blenderModelSpecialist.id], actions: ['build'] });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  function send(path, { fields, cookie = '', method = fields ? 'POST' : 'GET' } = {}) {
    return fetch(origin + path, { method, redirect: 'manual', body: fields && new URLSearchParams(fields),
      headers: { Origin: origin, Cookie: cookie, Connection: 'close' } });
  }
  const loggedIn = await send('/studio/sign-in', { fields: { key } });
  const cookie = loggedIn.headers.get('set-cookie').split(';')[0];
  const base = `/studio/projects/${project}`;
  const path = `${base}/content/models`;
  const request = { versionId: asset.versionId, title: 'Beacon GLB', scene: 'Packing Scene', collection: 'Beacon Kit', animations: 'yes' };
  assert.match(await (await send(path, { cookie })).text(), /Beacon source · Model v1/u);
  assert.equal((await send(path, { fields: request })).status, 401);
  const draft = await send(path, { fields: request, cookie });
  assert.equal(draft.status, 303, await draft.text());
  const mission = draft.headers.get('location');
  const missionId = mission.split('/').at(-1);
  assert.match(await (await send(mission, { cookie })).text(), new RegExp(sha256(original), 'u'));
  assert.equal(await worker.tick(), false);
  const newer = await libraryFiles.attach('beacon.blend', snapshot => store.library.save(asset.assetId, { ...rights, label: 'Later pin' }, snapshot));
  store.library.pin(project, newer.assetId, newer.versionId);
  const approval = await send(`${mission}/authorize`, { cookie,
    fields: { mode: 'mission', reviewed: store.missions.details(project, missionId).reviewKey } });
  assert.equal(approval.status, 303);
  async function waitForTask(id) {
    assert.equal(await worker.tick(), true);
    for (let attempt = 0; attempt < 90; attempt += 1) {
      const current = store.missions.details(project, id).tasks[0];
      if (['completed', 'failed', 'interrupted'].includes(current.run_state)) return current;
      await setTimeout(400);
      clock += 5000;
      await worker.tick();
    }
    assert.fail('The local Blender mission did not finish.');
  }
  const task = await waitForTask(missionId);
  assert.equal(task.run_state, 'completed', task.answer);
  const [model] = store.content.blenderModels(project);
  assert.equal(model.source.version_id, asset.versionId);
  assert.equal(model.source.sha256, sha256(original));
  assert.deepEqual([model.blender.meshes, model.blender.triangles, model.blender.materials, model.blender.images, model.blender.skins],
    [1, 12, 1, 1, 1]);
  assert.equal(model.blender.animations, 1);
  const download = `${path}/${model.id}/download`;
  assert.equal((await send(download)).status, 401);
  assert.equal((await send(`/studio/projects/${other}/content/models/${model.id}/download`, { cookie })).status, 404);
  const body = await send(download, { cookie });
  assert.equal(body.status, 200);
  assert.equal(body.headers.get('content-type'), 'model/gltf-binary');
  const bytes = Buffer.from(await body.arrayBuffer());
  assert.equal(bytes.subarray(0, 4).toString('ascii'), 'glTF');
  assert.equal(sha256(bytes), model.snapshot.sha256);
  const modelJson = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
  assert.ok(modelJson.nodes.some(node => node.name === 'Beacon Mesh'));
  assert.ok(!modelJson.nodes.some(node => node.name === 'Other Scene Object'));
  assert.deepEqual(await readFile(blend), original);
  assert.deepEqual(await readdir(scratchRoot), []);

  const browserPath = process.env.GAMEBRAIN_TEST_CHROMIUM;
  let libraryVersion;
  if (browserPath) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: browserPath, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await page.goto(origin + `${base}/content`);
      await page.getByLabel('Studio access key').fill(key);
      await page.getByRole('button', { name: 'Open Studio' }).click();
      await page.goto(origin + `${base}/content`);
      await page.getByRole('link', { name: 'Blender models' }).click();
      await page.getByRole('link', { name: 'Download GLB' }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.getByRole('button', { name: 'Pin model to Library' }).click();
      await page.getByRole('link', { name: 'Source Blender model mission' }).waitFor();
      libraryVersion = page.url().slice(origin.length);
    } finally { await browser.close(); }
  } else {
    const pin = await send(`${path}/${model.id}/library`, { fields: {}, cookie });
    assert.equal(pin.status, 303, await pin.text());
    libraryVersion = pin.headers.get('location');
  }
  const [assetLink, versionId] = libraryVersion.split('#version-');
  assert.equal(versionId, model.snapshot.id);
  const assetId = assetLink.split('/').at(-1);
  const version = store.library.version(assetId, versionId);
  assert.equal(version.credit, rights.credit);
  assert.equal(version.rights, rights.rights);
  const assetPage = await (await send(assetLink, { cookie })).text();
  assert.ok(assetPage.includes(`/studio/library/assets/${asset.assetId}#version-${asset.versionId}`));
  assert.match(assetPage, /Pinned Blender source/u);
  const samePin = await send(`${path}/${model.id}/library`, { fields: {}, cookie });
  assert.equal(samePin.headers.get('location'), libraryVersion);
  assert.equal(store.library.projectAssets(project).filter(item => item.version_id === versionId).length, 1);
  assert.equal((await readdir(storageDirectory)).length, 3);

  if (godotExecutable) {
    const engine = join(root, 'godot');
    await mkdir(engine);
    const glb = join(engine, 'beacon.glb');
    await writeFile(glb, bytes);
    await writeFile(join(engine, 'project.godot'), 'config_version=5\n[application]\nconfig/name="GLB model proof"\n');
    await writeFile(join(engine, 'inspect.gd'), godotFixture);
    const imported = await runFile(godotExecutable, ['--headless', '--path', engine, '--script', 'inspect.gd', '--', glb],
      { timeout: 45_000, windowsHide: true });
    assert.match(imported.stdout, /Imported one textured, skinned and animated Beacon mesh: true/u);
    t.diagnostic(imported.stdout.trim());
  }
  const changed = Buffer.from(bytes);
  changed[changed.length - 1] ^= 1;
  await writeFile(join(storageDirectory, model.snapshot.id), changed);
  assert.equal((await send(download, { cookie, method: 'HEAD' })).status, 409);
  assert.equal((await send(`${path}/${model.id}/library`, { fields: {}, cookie })).status, 409);

  const stale = await send(path, { fields: request, cookie });
  assert.equal(stale.status, 303);
  const staleMission = stale.headers.get('location');
  const staleId = staleMission.split('/').at(-1);
  const staleApproval = await send(`${staleMission}/authorize`, { cookie,
    fields: { mode: 'mission', reviewed: store.missions.details(project, staleId).reviewKey } });
  assert.equal(staleApproval.status, 303);
  store.library.unpin(project, asset.versionId);
  const rejected = await waitForTask(staleId);
  assert.equal(rejected.run_state, 'failed');
  assert.match(rejected.answer, /Pin the .blend/u);
  assert.equal((await readdir(storageDirectory)).length, 3);
});
