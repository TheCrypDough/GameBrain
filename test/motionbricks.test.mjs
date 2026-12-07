import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createMotionBricksRunner, motionbricksDraft, motionbricksSpecialist } from '../src/motionbricks-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createSomaIntake, somaMotion } from '../src/soma-motion.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const run = promisify(execFile);
const blender = process.env.GAMEBRAIN_TEST_BLENDER;
const python = process.env.GAMEBRAIN_TEST_MOTIONBRICKS_PYTHON;
const realClip = process.env.GAMEBRAIN_TEST_MOTIONBRICKS_BVH;
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fields = { title: 'Station approach', startClip: 'walk', targetClip: 'walk', startSeconds: '1', targetSeconds: '1.8' };

function fixture(frames) {
  const joints = Array.from({ length: 76 }, (_, i) =>
    `JOINT TestBone${i} { OFFSET 0 2 0 CHANNELS 3 Zrotation Yrotation Xrotation End Site { OFFSET 0 1 0 } }`).join('\n');
  const header = `HIERARCHY\nROOT Root { OFFSET 0 0 0\nCHANNELS 6 Xposition Yposition Zposition Zrotation Yrotation Xrotation\n` +
    `JOINT Hips { OFFSET 0 100 0\nCHANNELS 3 Zrotation Yrotation Xrotation\n${joints}\n}\n}\n`;
  // Blender expects the brace and clauses on separate lines.
  const hierarchy = header.replace(/\s*([{}])\s*/gu, '\n$1\n')
    .replace(/(OFFSET [^\n]+?) (CHANNELS|End Site)/gu, '$1\n$2')
    .replace(/(Zrotation Yrotation Xrotation) (End Site)/gu, '$1\n$2').replaceAll(/\n{2,}/gu, '\n');
  const samples = Array.from({ length: frames }, (_, i) => `0 0 ${i} 0 0 0 ${'0 0 0 '.repeat(77).trimEnd()}`).join('\n');
  return Buffer.from(`${hierarchy}MOTION\nFrames: ${frames}\nFrame Time: 0.033333333333\n${samples}\n`);
}

function shiftIntoWrapper(sample) {
  const text = sample.toString('utf8');
  const timing = /^Frame Time:[^\r\n]+\r?\n/mu.exec(text);
  const start = timing.index + timing[0].length;
  const rows = text.slice(start).trim().split(/\r?\n/u).map(row => {
    const values = row.trim().split(/\s+/u);
    values[0] = '30';
    values[2] = '60';
    values[6] = String(Number(values[6]) - 30);
    values[8] = String(Number(values[8]) - 60);
    return values.join(' ');
  });
  return Buffer.from(text.slice(0, start) + rows.join('\n') + '\n');
}

test('MotionBricks freezes two exact BVHs and refuses a partial pose window', () => {
  const clip = { frames: 60, frameTime: 1 / 30, sha256: 'reviewed' };
  const loadClip = (project, id) => ({ ...clip, version_id: project + id });
  const input = motionbricksDraft('project', { ...fields, startSeconds: '0.100', targetSeconds: '0' }, loadClip);
  assert.deepEqual([input.start.seconds, input.target.seconds, input.start.clip.version_id], [0.1, 0, 'projectwalk']);
  assert.throws(() => motionbricksDraft('project', { ...fields, startSeconds: '0.099' }, loadClip), /preceding/u);
  assert.throws(() => motionbricksDraft('project', { ...fields, targetSeconds: '1.867' }, loadClip), /following/u);
  assert.throws(() => motionbricksDraft('project', { ...fields, targetSeconds: '1e0' }, loadClip), /decimal/u);
});

test('a scoped MotionBricks mission uses two reviewed pose windows and pins its checked Blender action and BVH', {
  timeout: 240_000, skip: !blender && 'Set GAMEBRAIN_TEST_BLENDER for the MotionBricks workflow.'
}, async t => {
  assert.equal(Boolean(python), Boolean(realClip), 'Set both NVIDIA runtime fixture variables for native inference.');
  const directory = await mkdtemp(join(tmpdir(), 'gamebrain-motionbricks-test-'));
  const managed = join(directory, 'library');
  const scratchRoot = join(directory, 'scratch');
  const cache = process.env.GAMEBRAIN_TEST_MOTIONBRICKS_CACHE ?? join(directory, 'cache');
  const store = openStudio(join(directory, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory: managed });
  const source = realClip ? await readFile(realClip) : fixture(70);
  const targetSource = realClip ? shiftIntoWrapper(source) : fixture(72);
  let submitted = 0;
  const execute = async (file, args, options) => {
    assert.equal(file, python ?? process.execPath);
    assert.equal(options.env.WARP_CACHE_PATH, join(cache, 'warp'));
    if (args.includes('--check')) {
      return python ? run(file, args, options) : { stdout: 'GameBrain MotionBricks SOMA N1 FP16' };
    }
    const value = flag => args[args.indexOf(flag) + 1];
    assert.equal(value('--start-seconds'), '1');
    assert.equal(value('--target-seconds'), '1.8');
    assert.deepEqual(await readFile(value('--start')), source);
    assert.notEqual(value('--start'), value('--target'));
    assert.deepEqual(await readFile(value('--target')), targetSource);
    submitted++;
    if (python) return run(file, args, options);
    await writeFile(value('--output'), fixture(26));
  };
  const motionbricks = createMotionBricksRunner({ jobs: store.motionbricksJobs, python: python ?? process.execPath, blender, libraryFiles,
    scratchRoot, cache, loadClip: store.library.pinnedSomaBvh, execute });
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, motionbricks });
  const motion = createSomaIntake({ scratchRoot, executable: blender });
  const key = 'motionbricks-private-studio-fixture';
  const server = createStudioServer({ store, accessKey: key, libraryFiles, runner, motion }).listen(0, '127.0.0.1');
  let clock = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
  let browser;
  t.after(async () => {
    try { await browser?.close(); await worker.stop(); await runner.stop(); }
    finally {
      if (server.listening) await new Promise(resolve => server.close(resolve));
      store.close();
      await rm(directory, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
    }
  });
  await once(server, 'listening');
  assert.ok((await runner.listAgents()).some(agent => agent.id === motionbricksSpecialist.id));
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, body, anonymous = false) => fetch(origin + path, {
    method: body ? 'POST' : 'GET', redirect: 'manual', headers: { Origin: origin, Cookie: anonymous ? '' : cookie },
    body: body instanceof FormData ? body : body && new URLSearchParams(body)
  });
  async function post(path, body) {
    const response = await send(path, body);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const projectFields = { title: 'Station', creator: 'Studio', media: 'game', description: 'Motion fixture project.' };
  const project = store.createProject(projectFields);
  const other = store.createProject(projectFields);
  const path = `/studio/projects/${project}/content/motion`;
  const transition = path + '/transition';
  const body = new FormData();
  body.set('title', 'Station walk');
  body.set('tool', 'motionbricks');
  body.set('credit', realClip ? 'NVIDIA' : 'Studio fixture');
  body.set('rights', realClip ? 'NVIDIA Sample Data Evaluation License' : 'Test fixture');
  body.set('clip', new Blob([source]), 'walk.bvh');
  await post(path, body);
  body.set('title', 'Station target');
  body.set('clip', new Blob([targetSource]), 'walk-target.bvh');
  await post(path, body);
  const [targetClip, clip] = store.library.pinnedSomaBvhs(project);
  assert.equal(clip.sha256, hash(source));
  assert.equal(targetClip.sha256, hash(targetSource));
  const selected = { ...fields, startClip: clip.scene_id, targetClip: targetClip.scene_id };
  assert.equal((await send(transition, selected, true)).status, 401);
  assert.equal((await send(transition, selected)).status, 409);
  store.missions.saveScope(project, { workspace: directory, mode: 'mission', agentIds: [motionbricksSpecialist.id], actions: ['build'] });
  store.missions.saveScope(other, { workspace: directory, mode: 'mission', agentIds: [motionbricksSpecialist.id], actions: ['build'] });
  assert.equal((await send(transition.replace(project, other), selected)).status, 409);
  await post(transition, { ...selected, title: 'a'.repeat(100) });

  let page;
  let mission;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + transition);
    await page.getByLabel('Transition title').fill(selected.title);
    await page.getByLabel('Start clip').selectOption(selected.startClip);
    await page.getByLabel('Target clip').selectOption(selected.targetClip);
    await page.getByLabel('Start time in seconds').fill(selected.startSeconds);
    await page.getByLabel('Target time in seconds').fill(selected.targetSeconds);
    await page.getByRole('button', { name: 'Draft MotionBricks transition' }).click();
    await page.waitForURL('**/missions/*');
    await page.getByText('Reviewed MotionBricks transition', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    mission = new URL(page.url()).pathname;
  } else mission = await post(transition, selected);
  const details = url => store.missions.details(project, url.split('/').at(-1));
  assert.equal(details(mission).state, 'draft');
  assert.deepEqual(JSON.parse(details(mission).tasks[0].input).motionbricksTransition, motionbricksDraft(project, selected, store.library.pinnedSomaBvh));
  assert.equal(await worker.tick(), false);
  assert.equal(submitted, 0);
  assert.equal((await send(mission + '/tasks/' + details(mission).tasks[0].id + '/remove', {})).status, 409);
  async function approve(url) {
    await post(url + '/authorize', { mode: 'mission', reviewed: details(url).reviewKey });
  }
  async function executeMission() {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    clock += 180_000;
    assert.equal(await worker.tick(), true);
  }
  await approve(mission);
  await executeMission();
  const [task] = details(mission).tasks;
  assert.equal(task.run_state, 'completed', task.answer);
  const [result] = store.content.motionbricksMotions(project);
  const generated = transition + '/' + result.id;
  assert.equal((await send(generated + '/blend', undefined, true)).status, 401);
  assert.equal((await send(generated.replace(project, other) + '/blend')).status, 404);
  assert.equal((await send(generated.replace('/transition/', '/generate/') + '/blend')).status, 404);
  const bvh = Buffer.from(await (await send(generated + '/bvh')).arrayBuffer());
  const blend = Buffer.from(await (await send(generated + '/blend')).arrayBuffer());
  assert.deepEqual([hash(bvh), hash(blend)], [result.bvh.sha256, result.blend.sha256]);
  const resultInfo = somaMotion(bvh);
  assert.deepEqual([resultInfo.joints, resultInfo.seconds], [78, 0.033333333333]);
  assert.ok(resultInfo.frames >= 18 && resultInfo.frames <= 58);
  if (page) {
    await page.goto(origin + mission);
    await page.getByRole('link', { name: 'Review generated transition' }).click();
    await page.getByRole('button', { name: 'Pin motion to Library' }).click();
    await page.getByRole('link', { name: 'Source MotionBricks mission' }).waitFor();
  }
  const pin = await post(generated + '/library', {});
  assert.equal(await post(generated + '/library', {}), pin);
  assert.equal(store.library.pinnedSomaBvhs(project)[0].sha256, result.bvh.sha256);
  assert.equal(store.library.pinnedSomaMotions(project)[0].sha256, result.blend.sha256);
  assert.equal(store.library.pinnedSomaMotions(project)[0].rights, clip.rights);

  if (python) {
    const output = join(directory, 'checked.blend');
    await writeFile(output, blend);
    const measure = `import bpy,json\ns=bpy.context.scene\na=bpy.data.objects['SOMA Armature']\n` +
      `points=[]\nfor f in (s.frame_start,s.frame_end):\n s.frame_set(f)\n points.append(list(a.matrix_world @ a.pose.bones['Hips'].head))\n` +
      `print('MEASURE '+json.dumps(points))`;
    const { stdout } = await run(blender, ['--background', output, '--python-expr', measure], { timeout: 30_000, windowsHide: true });
    const [start, end] = JSON.parse(/^MEASURE (.+)$/mu.exec(stdout)[1]);
    assert.ok(start[2] > 0.75 && start[2] < 1.25);
    const travel = Math.hypot(end[0] - start[0], end[1] - start[1]);
    assert.ok(travel > 0.9 && travel < 1.35, `Unexpected horizontal travel: ${travel}m`);
    t.diagnostic(`Native NVIDIA generated ${resultInfo.frames} frames with ${travel.toFixed(3)} m of horizontal root travel in Blender.`);
  }
  const revoked = await post(transition, selected);
  await approve(revoked);
  store.library.unpin(project, targetClip.version_id);
  await executeMission();
  assert.equal(details(revoked).tasks[0].run_state, 'failed');
  assert.match(details(revoked).tasks[0].answer, /BVH source pinned to this project/u);
  assert.equal(submitted, 1);
  assert.deepEqual(await readdir(scratchRoot), []);
});
