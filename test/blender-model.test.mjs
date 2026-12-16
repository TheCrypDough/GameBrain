import assert from 'node:assert/strict';
import { exec, execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { access, cp, mkdir, mkdtemp, readFile, realpath, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { promisify } from 'node:util';
import { blenderModelSpecialist, createBlenderModelRunner } from '../src/blender-model-runner.mjs';
import { browserBuildSpecialist, createBrowserBuildRunner } from '../src/browser-build-runner.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createSomaIntake } from '../src/soma-motion.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

const runFile = promisify(execFile);
const runShell = promisify(exec);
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

const godotMotionCheck = `extends SceneTree

func _initialize() -> void:
    call_deferred("check_motion")

func check_motion() -> void:
    var state := GLTFState.new()
    var importer := GLTFDocument.new()
    if importer.append_from_file(OS.get_cmdline_user_args()[0], state) != OK:
        quit(1)
        return
    var model := importer.generate_scene(state)
    if not model:
        quit(2)
        return
    root.add_child(model)
    var meshes := model.find_children("*", "MeshInstance3D", true, false)
    var rigs := model.find_children("*", "Skeleton3D", true, false)
    var players := model.find_children("*", "AnimationPlayer", true, false)
    if meshes.size() != 1 or rigs.size() != 1 or players.size() != 1 or not (meshes[0] as MeshInstance3D).skin:
        quit(3)
        return
    var rig := rigs[0] as Skeleton3D
    var player := players[0] as AnimationPlayer
    var bone := rig.find_bone("BeaconBone")
    if bone < 0 or rig.get_bone_count() != 1 or not player.has_animation("Retargeted Motion"):
        quit(4)
        return
    var duration := player.get_animation("Retargeted Motion").length
    player.play("Retargeted Motion")
    player.seek(0.0, true)
    var start_position := rig.get_bone_pose_position(bone)
    var start_rotation := rig.get_bone_pose_rotation(bone)
    player.seek(duration, true)
    var travel := start_position.distance_to(rig.get_bone_pose_position(bone))
    var turn := start_rotation.angle_to(rig.get_bone_pose_rotation(bone))
    var passed := absf(duration - 0.0667333333334) < 0.001 and absf(travel - 0.6) < 0.01 and absf(turn - PI/4.0) < 0.01
    print("Retargeted rig playback: ", passed, " · seconds=", duration, " · meters=", travel, " · radians=", turn)
    model.free()
    quit(0 if passed else 5)
`;

function animationSamples(bytes, model, index) {
  const accessor = model.accessors[index];
  const components = { SCALAR: 1, VEC3: 3, VEC4: 4 }[accessor.type];
  assert.equal(accessor.componentType, 5126);
  const view = model.bufferViews[accessor.bufferView];
  const offset = 28 + bytes.readUInt32LE(12) + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const stride = view.byteStride ?? 4 * components;
  return Array.from({ length: accessor.count }, (_, sample) =>
    Array.from({ length: components }, (_, component) => bytes.readFloatLE(offset + stride * sample + component * 4)));
}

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
    loadSource: store.content.blenderSource, loadMotion: store.library.pinnedSomaMotion });
  const key = 'blender-model-studio-fixture-key';
  const withVite = process.env.GAMEBRAIN_TEST_VITE === '1';
  const studioState = join(root, 'browser-state');
  const webBuilds = withVite ? createWebBuilds({ storageDirectory: join(studioState, 'builds') }) : undefined;
  const browserBuild = withVite ? createBrowserBuildRunner({ jobs: store.browserBuildJobs, studioState, webBuilds, libraryFiles,
    loadAsset: store.library.browserAsset, scratchRoot: join(studioState, 'scratch') }) : undefined;
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, blenderModel, browserBuild });
  const motion = createSomaIntake({ scratchRoot, executable: blenderExecutable });
  const server = createStudioServer({ store, accessKey: key, libraryFiles, webBuilds, runner, motion });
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
    return fetch(origin + path, { method, redirect: 'manual', body: fields instanceof FormData ? fields : fields && new URLSearchParams(fields),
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
  const [measurement] = store.missions.researchOptions(project, missionId).records;
  assert.equal(measurement.roleId, 'blender-build-specialist');
  assert.equal(measurement.triangles, 12);
  assert.equal(measurement.source, sha256(original));
  assert.equal(measurement.outcome, 'exported');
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
  if (withVite) {
    const browserSource = join(root, 'browser-source');
    await cp(new URL('../fixtures/three/weather-signal/', import.meta.url), browserSource, {
      recursive: true, filter: name => !/(?:^|[/\\])(?:node_modules|dist)$/u.test(name)
    });
    await runShell('npm ci --ignore-scripts --no-audit --no-fund', { cwd: browserSource, timeout: 120_000 });
    const modelsBefore = await readFile(join(browserSource, 'station.mjs'), 'utf8');
    store.missions.saveScope(project, { workspace: browserSource, mode: 'mission', agentIds: [browserBuildSpecialist.id], actions: ['build'] });
    const assets = `${base}/missions/browser-assets`;
    assert.equal((await send(assets, { fields: { 'asset-0': versionId, 'path-0': '../beacon.glb' }, cookie })).status, 400);
    assert.equal((await send(assets, { fields: { 'asset-0': versionId, 'path-0': 'beacon.glb', 'asset-1': versionId, 'path-1': 'Beacon.glb' }, cookie })).status, 400);

    let buildMission;
    if (browserPath) {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: browserPath, chromiumSandbox: true });
      try {
        const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        await phone.goto(origin + `${base}/missions`);
        await phone.getByLabel('Studio access key').fill(key);
        await phone.getByRole('button', { name: 'Open Studio' }).click();
        await phone.goto(origin + `${base}/missions`);
        await phone.getByRole('link', { name: 'Build with Library assets' }).click();
        await phone.getByLabel('Pinned asset version').selectOption(versionId);
        await phone.getByLabel('Path inside gamebrain-assets').fill('beacon.glb');
        await phone.getByRole('button', { name: 'Add another asset' }).click();
        await phone.getByLabel('Pinned asset version').nth(1).selectOption(versionId);
        await phone.getByLabel('Path inside gamebrain-assets').nth(1).fill('comparison/beacon.glb');
        await phone.getByRole('button', { name: 'Draft browser build', exact: true }).click();
        await phone.getByText('Library assets in this build', { exact: true }).waitFor();
        assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        buildMission = phone.url().slice(origin.length);
      } finally { await browser.close(); }
    } else {
      const next = await send(assets, { fields: { 'asset-0': versionId, 'path-0': 'beacon.glb',
        'asset-1': versionId, 'path-1': 'comparison/beacon.glb' }, cookie });
      assert.equal(next.status, 303, await next.text());
      buildMission = next.headers.get('location');
    }

    const buildId = buildMission.split('/').at(-1);
    assert.equal((await send(`${buildMission}/authorize`, { cookie,
      fields: { mode: 'mission', reviewed: store.missions.details(project, buildId).reviewKey } })).status, 303);
    const buildTask = await waitForTask(buildId);
    assert.equal(buildTask.run_state, 'completed', buildTask.answer);
    const receipt = store.browserBuildJobs.get(project, buildTask.delivery_id).build;
    const link = 'gamebrain-assets/beacon.glb';
    assert.equal(receipt.files.find(file => file.path === link).sha256, sha256(bytes));
    assert.deepEqual(receipt.provenance.libraryAssets.map(asset => [asset.version_id, asset.path]),
      [[versionId, link], [versionId, 'gamebrain-assets/comparison/beacon.glb']]);
    assert.equal(await access(join(browserSource, 'public')).then(() => true, () => false), false);
    assert.equal(await readFile(join(browserSource, 'station.mjs'), 'utf8'), modelsBefore);

    const created = await send(`${base}/revisions`, { cookie, fields: { label: 'Beacon in play', destination: 'browser',
      notes: 'Play the station with the verified model.', browserBuildId: buildTask.delivery_id } });
    assert.equal(created.status, 303, await created.text());
    const [revision] = store.projectDetails(project).revisions;
    assert.equal(revision.browserBuild.libraryAssets[0].sha256, sha256(bytes));
    const revisionPath = `${base}/revisions/${revision.id}`;
    const preview = await send(`${revisionPath}/play`, { cookie });
    const privateAssets = (await preview.text()).match(/src="(\/screen-assets\/[^"/]+\/)"/u)?.[1];
    assert.ok(privateAssets);
    assert.equal(sha256(Buffer.from(await (await send(privateAssets + link)).arrayBuffer())), sha256(bytes));
    assert.equal((await send(`${revisionPath}/publish`, { fields: {}, cookie })).status, 409);
    assert.equal((await send(`${revisionPath}/review`, { cookie,
      fields: { reviewer: 'QA', decision: 'accepted', evidence: 'Verified the model and controls.' } })).status, 303);
    assert.equal((await send(`${revisionPath}/publish`, { fields: {}, cookie })).status, 303);
    const releaseId = store.projectDetails(project).listing.release_id;
    assert.equal(sha256(Buffer.from(await (await send(`/play-assets/${releaseId}/${link}`)).arrayBuffer())), sha256(bytes));
    assert.doesNotMatch(await (await send(`/releases/${releaseId}/export`)).text(), /Fixture artist|Original game fixture/u);
    if (browserPath) {
      const { chromium } = await import('playwright-core');
      const browser = await chromium.launch({ executablePath: browserPath, chromiumSandbox: true });
      try {
        const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const errors = [];
        phone.on('pageerror', error => errors.push(error.message));
        await phone.goto(`${origin}/releases/${releaseId}/play`);
        const game = phone.frameLocator('iframe');
        await game.locator('#scene[data-beacon="loaded"]').waitFor();
        await game.getByRole('button', { name: 'Send a pulse' }).tap();
        await game.getByText('Pulse lost.', { exact: false }).waitFor();
        await game.getByLabel('Channel').selectOption('7');
        for (let pulse = 0; pulse < 3; pulse += 1) await game.getByRole('button', { name: 'Send a pulse' }).tap();
        await game.getByText('Signal restored.', { exact: true }).waitFor();
        assert.deepEqual(errors, []);
        assert.equal(await game.locator('#scene').evaluate(async () => {
          try { await fetch(`${location.origin}/studio`); return true; }
          catch { return false; }
        }), false);
        t.diagnostic('Verified the pinned Blender GLB and gameplay controls in the published Weather Signal browser build.');
      } finally { await browser.close(); }
    }
    const staleAsset = await send(assets, { fields: { 'asset-0': versionId, 'path-0': 'beacon.glb' }, cookie });
    assert.equal(staleAsset.status, 303);
    const staleBuild = staleAsset.headers.get('location');
    const staleBuildId = staleBuild.split('/').at(-1);
    assert.equal((await send(`${staleBuild}/authorize`, { cookie,
      fields: { mode: 'mission', reviewed: store.missions.details(project, staleBuildId).reviewKey } })).status, 303);
    store.library.unpin(project, versionId);
    const staleAssetTask = await waitForTask(staleBuildId);
    assert.equal(staleAssetTask.run_state, 'failed');
    assert.match(staleAssetTask.answer, /Pin a supported browser asset version/u);
    assert.equal(sha256(Buffer.from(await (await send(`/play-assets/${releaseId}/${link}`)).arrayBuffer())), sha256(bytes));
    store.library.pin(project, assetId, versionId);
    store.missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [blenderModelSpecialist.id], actions: ['build'] });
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

  await t.test('bakes approved SOMA motion onto a differently oriented project rig and plays its GLB in Godot', async () => {
    const rigPath = join(sourceDirectory, 'rig.blend');
    await writeFile(script, sceneFixture.replace('bone.tail = (0, 0, 1)', 'bone.tail = (0.6, 0, 1.5)')
      .replace('group = mesh.vertex_groups', 'armature.bones["BeaconBone"].use_local_location = False\ngroup = mesh.vertex_groups'));
    await runFile(blenderExecutable, ['--background', '--factory-startup', '--python-exit-code', '1', '--python', script, '--', rigPath],
      { timeout: 45_000, windowsHide: true });
    const rigBytes = await readFile(rigPath);
    const rig = await libraryFiles.attach('rig.blend', snapshot => store.library.save(null,
      { ...rights, title: 'Project rig', label: 'Asymmetric rig' }, snapshot));
    store.library.pin(project, rig.assetId, rig.versionId);
    store.library.pin(other, rig.assetId, rig.versionId);

    const form = new FormData();
    const bvh = await readFile(new URL('../fixtures/soma/station-walk.bvh', import.meta.url));
    form.set('title', 'Station walk');
    form.set('tool', 'kimodo');
    form.set('rights', 'Original motion for this project');
    form.set('clip', new Blob([bvh]), 'station-walk.bvh');
    const intake = await send(`${base}/content/motion`, { cookie, fields: form });
    assert.equal(intake.status, 303, await intake.text());
    const [source] = store.library.pinnedSomaMotions(project);
    const retarget = { ...request, versionId: rig.versionId, title: 'Station walk on the project rig',
      motionVersionId: source.id, targetArmature: 'Beacon Rig', boneMap: 'Hips = BeaconBone', sourceRoot: 'Hips', targetRoot: 'BeaconBone', travelScale: '1' };
    assert.equal((await send(`/studio/projects/${other}/content/models`, { cookie, fields: retarget })).status, 409);
    store.library.pin(other, source.asset_id, source.id);
    assert.equal(store.library.pinnedSomaMotions(other)[0].id, source.id);
    assert.equal(store.content.blenderModelRequest(other, retarget).motion.source.sha256, source.sha256);
    assert.equal((await send(path, { cookie, fields: { ...retarget, boneMap: 'Hips = BeaconBone\nRoot = BeaconBone' } })).status, 400);
    assert.equal((await send(path, { cookie, fields: { ...retarget, travelScale: '0' } })).status, 400);

    async function draftAndApprove(modelFields, { fromBrowser = false } = {}) {
      let location;
      if (fromBrowser && browserPath) {
        const { chromium } = await import('playwright-core');
        const browser = await chromium.launch({ executablePath: browserPath, chromiumSandbox: true });
        try {
          const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
          const [name, value] = cookie.split('=');
          await context.addCookies([{ name, value, url: origin }]);
          const page = await context.newPage();
          await page.goto(origin + path);
          await page.locator('[name=versionId]').selectOption(rig.versionId);
          await page.getByLabel('Model title').fill(modelFields.title);
          await page.getByLabel('Scene name (optional)').fill(modelFields.scene);
          await page.getByLabel('Collection name').fill(modelFields.collection);
          await page.getByText('Retarget a SOMA motion', { exact: true }).click();
          await page.getByLabel('Pinned motion', { exact: true }).selectOption(source.id);
          await page.getByLabel('Target armature', { exact: true }).fill(modelFields.targetArmature);
          await page.getByLabel('Bone map', { exact: true }).fill(modelFields.boneMap);
          await page.getByLabel('Source travel bone').fill(modelFields.sourceRoot);
          await page.getByLabel('Target root bone').fill(modelFields.targetRoot);
          await page.getByLabel('Root travel scale').fill(modelFields.travelScale);
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
          const [posted] = await Promise.all([
            page.waitForResponse(response => response.request().method() === 'POST' && response.url() === origin + path),
            page.getByRole('button', { name: 'Draft Blender model export' }).click()
          ]);
          assert.equal(posted.status(), 303, posted.status() === 303 ? '' : await posted.text());
          location = (await posted.allHeaders()).location;
          await page.getByRole('heading', { name: 'Reviewed motion' }).waitFor();
          await page.getByText('Bone map', { exact: true }).click();
          await page.getByText('Hips → BeaconBone', { exact: true }).waitFor();
        } finally { await browser.close(); }
      } else {
        const result = await send(path, { cookie, fields: modelFields });
        assert.equal(result.status, 303, await result.text());
        location = result.headers.get('location');
      }
      const id = location.split('/').at(-1);
      const details = store.missions.details(project, id);
      assert.equal(details.state, 'draft');
      const approved = JSON.parse(details.tasks[0].input).blenderModel;
      assert.equal(approved.source.sha256, sha256(rigBytes));
      assert.equal(approved.motion.source.sha256, source.sha256);
      assert.deepEqual(approved.motion.mapping, [['Hips', 'BeaconBone']]);
      assert.equal((await send(`${location}/authorize`, { cookie, fields: { mode: 'mission', reviewed: details.reviewKey } })).status, 303);
      return id;
    }

    const animatedTask = await waitForTask(await draftAndApprove(retarget, { fromBrowser: true }));
    assert.equal(animatedTask.run_state, 'completed', animatedTask.answer);
    const baked = store.content.blenderModel(project, animatedTask.delivery_id);
    assert.deepEqual([baked.blender.skins, baked.blender.animations, baked.blender.motion.frames, baked.motion.sha256],
      [1, 1, 3, source.sha256]);
    const glb = Buffer.from(await (await send(`${path}/${baked.id}/download`, { cookie })).arrayBuffer());
    const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
    assert.equal(sha256(glb), baked.snapshot.sha256);
    assert.equal(json.animations[0].name, 'Retargeted Motion');
    assert.ok(!json.nodes.some(node => node.name === 'SOMA Armature' || node.name === 'Other Scene Object'));
    const rotation = json.animations[0].channels.find(channel => channel.target.path === 'rotation' && json.nodes[channel.target.node].name === 'BeaconBone');
    const translation = json.animations[0].channels.find(channel => channel.target.path === 'translation' && json.nodes[channel.target.node].name === 'BeaconBone');
    const times = animationSamples(glb, json, json.animations[0].samplers[rotation.sampler].input).flat();
    const samples = animationSamples(glb, json, json.animations[0].samplers[rotation.sampler].output);
    const coordinates = animationSamples(glb, json, json.animations[0].samplers[translation.sampler].output);
    assert.ok(Math.abs(times.at(-1) - 0.0667333333334) < 1e-6 && times[0] === 0);
    const dot = Math.abs(samples[0].reduce((sum, component, axis) => sum + component * samples.at(-1)[axis], 0));
    assert.ok(Math.abs(2 * Math.acos(Math.min(dot, 1)) - Math.PI / 4) < 1e-4);
    const displacement = coordinates.at(-1).map((value, axis) => value - coordinates[0][axis]);
    assert.ok(Math.hypot(...displacement.map((value, axis) => value - [0, 0, -0.6][axis])) < 1e-4);

    const pin = await send(`${path}/${baked.id}/library`, { fields: {}, cookie });
    assert.equal(pin.status, 303);
    const pinnedPage = (pin.headers.get('location')).split('#')[0];
    const library = await (await send(pinnedPage, { cookie })).text();
    assert.match(library, /Pinned motion source.*Station walk/u);
    assert.match(library, /Motion usage rights · Original motion for this project/u);
    assert.deepEqual(await readFile(rigPath), rigBytes);

    if (godotExecutable) {
      const engine = join(root, 'retarget-engine');
      await mkdir(engine);
      const modelPath = join(engine, 'retargeted.glb');
      await writeFile(modelPath, glb);
      await writeFile(join(engine, 'project.godot'), 'config_version=5\n[application]\nconfig/name="Retarget motion proof"\n');
      await writeFile(join(engine, 'playback.gd'), godotMotionCheck);
      const imported = await runFile(godotExecutable, ['--headless', '--path', engine, '--script', 'playback.gd', '--', modelPath],
        { timeout: 45_000, windowsHide: true });
      assert.match(imported.stdout, /Retargeted rig playback: true/u);
      t.diagnostic(imported.stdout.trim());
    }

    const inPlaceTask = await waitForTask(await draftAndApprove({ ...retarget, title: 'Station walk in place', sourceRoot: '', targetRoot: '', travelScale: '0' }));
    assert.equal(inPlaceTask.run_state, 'completed', inPlaceTask.answer);
    const inPlace = Buffer.from(await (await send(`${path}/${inPlaceTask.delivery_id}/download`, { cookie })).arrayBuffer());
    const inPlaceJson = JSON.parse(inPlace.subarray(20, 20 + inPlace.readUInt32LE(12)).toString('utf8'));
    const inPlaceTurn = inPlaceJson.animations[0].channels.find(channel => channel.target.path === 'rotation');
    assert.deepEqual(animationSamples(inPlace, inPlaceJson, inPlaceJson.animations[0].samplers[inPlaceTurn.sampler].output), samples);
    for (const track of inPlaceJson.animations[0].channels.filter(channel => channel.target.path === 'translation')) {
      const points = animationSamples(inPlace, inPlaceJson, inPlaceJson.animations[0].samplers[track.sampler].output);
      assert.ok(points.every(point => Math.hypot(...point.map((value, axis) => value - points[0][axis])) < 1e-5));
    }

    const revoked = await draftAndApprove(retarget);
    store.library.unpin(project, source.id);
    const failed = await waitForTask(revoked);
    assert.equal(failed.run_state, 'failed');
    assert.match(failed.answer, /imported SOMA motion version pinned/u);
    assert.deepEqual(await readdir(scratchRoot), []);
  });
});
