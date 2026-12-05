import assert from 'node:assert/strict';
import { once } from 'node:events';
import { appendFile, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { createGodotRunner } from '../src/godot-runner.mjs';
import { draftGodotScenePlacement } from '../src/godot-scene-placement.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const original = [
  '[gd_scene format=3]', '',
  '[node name="Relay" type="Node2D"]', '',
  '[node name="Props" type="Node2D" parent="."]', '',
  '[node name="Beacon" type="Marker2D" parent="Props"]',
  'position = Vector2(6, -2.5)', 'rotation = 0.25', '',
  '[node name="Reference" type="Marker2D" parent="Props"]', 'position = Vector2(2, 3)', '',
  '[node name="Stage" type="Node3D" parent="."]', '',
  '[node name="Camera" type="Camera3D" parent="Stage"]',
  'transform = Transform3D(0, 0, -1, 0, 1, 0, 1, 0, 0, 2, 3, 4)', ''
].join('\r\n');

const smoke = `extends SceneTree
func _initialize() -> void:
	var stage := (load("res://relay.tscn") as PackedScene).instantiate()
	var beacon := stage.get_node("Props/Beacon") as Marker2D
	var reference := stage.get_node("Props/Reference") as Marker2D
	var camera := stage.get_node("Stage/Camera") as Camera3D
	var ok := beacon.position.y < 40 and reference.position == Vector2(2, 3)
	ok = ok and camera.basis.x == Vector3(0, 0, 1)
	stage.free()
	if not ok:
		push_error("The relay positions or reference geometry failed gameplay QA.")
		quit(1)
		return
	print("Relay layout smoke passed.")
	quit(0)
`;

async function fixture(t) {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-scene-test-')));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const scene = join(workspace, 'relay.tscn');
  await Promise.all([
    writeFile(scene, original),
    writeFile(join(workspace, 'project.godot'),
      'config_version=5\n[application]\nconfig/name="Relay Layout"\n[debug]\nfile_logging/enable_file_logging.pc=false\n'),
    writeFile(join(workspace, 'gamebrain-godot.json'), '{"smokeScript":"smoke.gd"}\n'),
    writeFile(join(workspace, 'smoke.gd'), smoke)
  ]);
  return { workspace, scene };
}

const first = { scene: 'relay.tscn', node: 'Props/Beacon', position: '12, -3.25' };

test('scene placement drafts the exact reviewed edit without starting an editor or touching the source', async t => {
  const { workspace, scene } = await fixture(t);
  const draft = await draftGodotScenePlacement(workspace, first);
  assert.deepEqual(draft.before, [6, -2.5]);
  assert.deepEqual(draft.after, [12, -3.25]);
  assert.match(draft.baseHash, /^[a-f0-9]{64}$/u);
  assert.deepEqual((await draftGodotScenePlacement(workspace, { ...first, node: 'Stage/Camera', position: '2, 3, -5' })).before, [2, 3, 4]);
  await assert.rejects(draftGodotScenePlacement(workspace, { ...first, scene: '../relay.tscn' }), /project-relative/u);
  await assert.rejects(draftGodotScenePlacement(workspace, { ...first, node: 'Missing' }), /node path/u);
  await assert.rejects(draftGodotScenePlacement(workspace, { ...first, position: '6, -2.5' }), /different local position/u);
  await assert.rejects(draftGodotScenePlacement(workspace, { ...first, position: '3, Infinity' }), /coordinates/u);
  assert.equal(await readFile(scene, 'utf8'), original);
});

const executable = process.env.GAMEBRAIN_TEST_GODOT_SCENE;
test('Studio places 2D and 3D nodes with native Godot, rejects stale drafts and restores a failed edit', {
  skip: !executable && 'Set GAMEBRAIN_TEST_GODOT_SCENE to the installed Godot editor.', timeout: 90_000
}, async t => {
  const { workspace, scene } = await fixture(t);
  const store = openStudio(':memory:');
  const godot = createGodotRunner({ jobs: store.godotJobs, outputRoot: join(workspace, 'output'), executable });
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, godot });
  const key = 'gamebrain-scene-test-key';
  const server = createStudioServer({ store, runner, accessKey: key });
  let clock = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await worker.stop();
    await runner.stop();
    await new Promise(resolve => server.close(resolve));
    store.close();
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie;
  const send = (path, fields) => fetch(origin + path, { headers: { Origin: origin, ...(cookie && { Cookie: cookie }) },
    redirect: 'manual', ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  const project = store.createProject({ title: 'Relay Layout', media: 'game', creator: 'Fixture', description: 'Verify scene placement.' });
  const index = '/studio/projects/' + project + '/missions';
  const placement = index + '/godot-scene';
  assert.equal((await send(placement, first)).status, 401);
  const login = await send('/studio/sign-in', { key });
  cookie = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await send(placement, first)).status, 409);
  const scope = { workspace, agents: 'gamebrain-godot', 'allow-improve': 'yes' };
  assert.equal((await send(index + '/scope', { ...scope, mode: 'mission' })).status, 303);
  assert.match(await (await send(index)).text(), /Draft scene placement/u);

  async function draft(fields) {
    const response = await send(placement, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }

  async function run(path, mode = 'mission') {
    const id = path.split('/').at(-1);
    const reviewed = store.missions.details(project, id).reviewKey;
    const approval = await send(path + '/authorize', { mode, reviewed });
    assert.equal(approval.status, 303, await approval.text());
    for (let attempt = 0; attempt < 100; attempt++) {
      clock += 3100;
      await worker.tick();
      const task = store.missions.details(project, id).tasks[0];
      if (['completed', 'failed', 'interrupted'].includes(task.run_state)) return task;
      await setTimeout(35);
    }
    assert.fail('Scene placement mission did not finish.');
  }

  async function firstDraft() {
    const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
    if (!chrome) return draft(first);
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
      await page.goto(origin + '/studio/sign-in');
      await page.getByLabel('Studio access key').fill(key);
      await Promise.all([page.waitForURL('**/studio'), page.getByRole('button', { name: 'Open Studio' }).click()]);
      await page.goto(origin + index);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.getByLabel('Scene file').fill(first.scene);
      await page.getByLabel('Node path inside the scene').fill(first.node);
      await page.getByLabel('New local position').fill(first.position);
      await Promise.all([page.waitForURL('**/missions/*'), page.getByRole('button', { name: 'Draft scene placement' }).click()]);
      return new URL(page.url()).pathname;
    } finally {
      await browser.close();
    }
  }

  const pending = await firstDraft();
  assert.match(await (await send(pending)).text(), /from \(6, -2\.5\) to \(12, -3\.25\)/u);
  assert.equal(await worker.tick(), false);
  assert.equal(await readFile(scene, 'utf8'), original);
  const stale = await draft({ ...first, position: '13, -3' });
  const moved = await run(pending);
  assert.equal(moved.run_state, 'completed', moved.answer);
  assert.match(moved.answer, /Godot 4\..* verified the scene position and passed/u);
  assert.match(moved.answer, /Relay layout smoke passed/u);
  const updated2d = original.replace('Vector2(6, -2.5)', 'Vector2(12, -3.25)');
  assert.equal(await readFile(scene, 'utf8'), updated2d);

  const unsupported = await run(await draft({ ...first, position: '12, -3, 2' }));
  assert.equal(unsupported.run_state, 'failed');
  assert.match(unsupported.answer, /different node type/u);
  assert.equal(await readFile(scene, 'utf8'), updated2d);

  const old = await run(stale);
  assert.equal(old.run_state, 'failed');
  assert.match(old.answer, /scene changed after review/u);
  const rollback = await run(await draft({ ...first, position: '12, 50' }));
  assert.equal(rollback.run_state, 'failed');
  assert.match(rollback.answer, /restored the original scene bytes/u);
  assert.equal(await readFile(scene, 'utf8'), updated2d);

  assert.equal((await send(index + '/scope', { ...scope, mode: 'yolo' })).status, 303);
  const camera = await draft({ ...first, node: 'Stage/Camera', position: '8, 9, -10' });
  const movedCamera = await run(camera, 'yolo');
  assert.equal(movedCamera.run_state, 'completed', movedCamera.answer);
  assert.equal(await readFile(scene, 'utf8'), updated2d.replace('1, 0, 0, 2, 3, 4)', '1, 0, 0, 8, 9, -10)'));

  const root = await draft({ ...first, node: '.', position: '1, 2' });
  const movedRoot = await run(root, 'yolo');
  assert.equal(movedRoot.run_state, 'completed', movedRoot.answer);
  assert.match(await readFile(scene, 'utf8'), /type="Node2D"\]\r\nposition = Vector2\(1, 2\)/u);
});
