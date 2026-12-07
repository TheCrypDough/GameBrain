import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { promisify } from 'node:util';
import { createKimodoRunner, kimodoDraft, kimodoModel, kimodoSpecialist } from '../src/kimodo-runner.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const runFile = promisify(execFile);
const blender = process.env.GAMEBRAIN_TEST_BLENDER;
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fields = { title: 'Station Blocking', prompt: 'Walk forward. Turn left.', durations: '0.5 0.6', seed: '41' };

test('Kimodo freezes its model, seed and expected samples from reviewed motion beats', () => {
  assert.deepEqual(kimodoDraft(fields), { ...fields, model: kimodoModel, frames: 33 });
  assert.equal(kimodoDraft({ ...fields, durations: '0.5' }).frames, 30);
  for (const overrides of [{ durations: '0.5 2 4' }, { durations: '10.1 0.5' }, { durations: '20', prompt: 'Walk forward.' },
    { durations: '10 10 1', prompt: 'Walk forward. Turn left. Stop.' }, { seed: '4e9' }, { seed: '4294967296' },
    { durations: '0.3' }, { prompt: '...' }, { prompt: 'Move\0away.' }]) {
    assert.throws(() => kimodoDraft({ ...fields, ...overrides }));
  }
});

test('an approved Kimodo command uses local settings and yields exact private BVH and Blender snapshots', {
  timeout: 120_000, skip: !blender && 'Set GAMEBRAIN_TEST_BLENDER for the native Kimodo export workflow.'
}, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'gamebrain-kimodo-'));
  const managed = join(directory, 'library');
  const scratchRoot = join(directory, 'scratch');
  const commandLog = join(directory, 'kimodo-invocations.jsonl');
  const fixture = join(directory, 'kimodo-cli.mjs');
  await writeFile(fixture, String.raw`import { appendFile, writeFile } from 'node:fs/promises';
const args = process.argv.slice(2);
if (args[0] === '--help') { process.stdout.write('--seed --bvh_standard_tpose'); process.exit(0); }
if (process.env.HF_HUB_OFFLINE !== '1' || process.env.TRANSFORMERS_OFFLINE !== '1' || process.env.TEXT_ENCODER_MODE !== 'local') process.exit(3);
await appendFile(${JSON.stringify(commandLog)}, JSON.stringify(args) + '\n');
const duration = args[args.indexOf('--duration') + 1].split(' ').map(Number);
const seed = args[args.indexOf('--seed') + 1];
const frames = seed === '7' ? 2 : duration.reduce((sum, item) => sum + Math.floor(item * 30), 0);
const joints = Array.from({length: 76}, (_, i) => 'JOINT TestBone' + i + '\n {\n OFFSET 0 2 0\n CHANNELS 3 Zrotation Yrotation Xrotation\n End Site\n {\n OFFSET 0 1 0\n }\n }\n').join('');
const heading = 'HIERARCHY\nROOT Root\n {\n OFFSET 0 0 0\n CHANNELS 6 Xposition Yposition Zposition Zrotation Yrotation Xrotation\n JOINT Hips\n {\n OFFSET 0 100 0\n CHANNELS 3 Zrotation Yrotation Xrotation\n' + joints + '}\n}\nMOTION\nFrames: ' + frames + '\nFrame Time: 0.03333333333333333\n';
const samples = Array.from({length: frames}, (_, frame) => '0 0 ' + frame + ' 0 0 0 ' + '0 0 0 '.repeat(77).trimEnd()).join('\n');
await writeFile('motion.bvh', heading + samples + '\n');
await writeFile('motion.npz', 'local scratch output');
`);

  const database = join(directory, 'studio.sqlite');
  const store = openStudio(database);
  const libraryFiles = createLibraryFiles({ storageDirectory: managed });
  const native = createKimodoRunner({ jobs: store.kimodoJobs, executable: process.execPath, blender, scratchRoot, libraryFiles,
    execute: (file, args, options) => runFile(file, [fixture, ...args], options) });
  const runner = createProductionRunner({ openBot: { listAgents: async () => [] }, kimodo: native });
  const key = 'kimodo-private-studio-fixture-key';
  const server = createStudioServer({ store, accessKey: key, libraryFiles, runner });
  let clock = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
  t.after(async () => {
    try { await worker.stop(); await runner.stop(); }
    finally {
      if (server.listening) await new Promise(resolve => server.close(resolve));
      store.close();
      await rm(directory, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
    }
  });
  assert.equal(await native.ready(), true);
  assert.ok((await runner.listAgents()).some(agent => agent.id === kimodoSpecialist.id));
  const projectFields = { title: 'Station', creator: 'Studio', media: 'game', description: 'Motion fixture project.' };
  const project = store.createProject(projectFields);
  const other = store.createProject(projectFields);
  const base = `/studio/projects/${project}`;
  const route = `${base}/content/motion/generate`;
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const send = (url, values, { anonymous = false } = {}) => fetch(origin + url, {
    method: values ? 'POST' : 'GET', redirect: 'manual',
    headers: { Origin: origin, Cookie: anonymous ? '' : cookie }, body: values && new URLSearchParams(values)
  });
  const login = await send('/studio/sign-in', { key });
  cookie = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await send(route, fields, { anonymous: true })).status, 401);
  assert.equal((await send(route, fields)).status, 409);
  store.missions.saveScope(project, { workspace: directory, mode: 'mission', agentIds: [kimodoSpecialist.id], actions: ['build'] });
  const draft = await send(route, fields);
  assert.equal(draft.status, 303, await draft.text());
  const missionUrl = draft.headers.get('location');
  const missionId = missionUrl.split('/').at(-1);
  const reviewed = store.missions.details(project, missionId);
  assert.equal(reviewed.state, 'draft');
  assert.deepEqual(JSON.parse(reviewed.tasks[0].input).kimodoMotion, kimodoDraft(fields));
  assert.equal(await worker.tick(), false);
  await assert.rejects(readFile(commandLog), { code: 'ENOENT' });

  async function approveAndExecute(url) {
    const id = url.split('/').at(-1);
    assert.equal((await send(`${url}/authorize`, { mode: 'mission', reviewed: store.missions.details(project, id).reviewKey })).status, 303);
    assert.equal(await worker.tick(), true);
    for (let attempt = 0; attempt < 70; attempt++) {
      await setTimeout(250);
      clock += 4000;
      await worker.tick();
      const task = store.missions.details(project, id).tasks[0];
      if (['completed', 'failed'].includes(task.run_state)) return task;
    }
    assert.fail('Kimodo did not finish its approved delivery.');
  }
  const task = await approveAndExecute(missionUrl);
  assert.equal(task.run_state, 'completed', task.answer);
  const [saved] = store.content.kimodoMotions(project);
  assert.deepEqual([saved.blender.frames, saved.blender.joints, saved.seed, saved.blender.seconds], [33, 78, '41', 1 / 30]);
  const commands = (await readFile(commandLog, 'utf8')).trim().split('\n').map(JSON.parse);
  assert.deepEqual(commands, [['--model', kimodoModel, '--duration', '0.5 0.6', '--seed', '41', '--num_samples', '1',
    '--output', 'motion', '--bvh', '--bvh_standard_tpose', '--', fields.prompt]]);
  assert.equal((await send(`${route}/${saved.id}/bvh`, undefined, { anonymous: true })).status, 401);
  assert.equal((await send(`${route.replace(project, other)}/${saved.id}/blend`)).status, 404);
  assert.equal(hash(Buffer.from(await (await send(`${route}/${saved.id}/bvh`)).arrayBuffer())), saved.bvh.sha256);
  const blend = Buffer.from(await (await send(`${route}/${saved.id}/blend`)).arrayBuffer());
  assert.equal(hash(blend), saved.blend.sha256);

  let link;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    try {
      const browserSession = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await browserSession.addCookies([{ name, value, url: origin }]);
      const page = await browserSession.newPage();
      await page.goto(origin + missionUrl);
      await page.getByText(fields.prompt, { exact: true }).waitFor();
      await page.getByRole('link', { name: 'Review generated motion' }).click();
      await page.getByRole('link', { name: 'Download Blender motion' }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.getByRole('button', { name: 'Pin motion to Library' }).click();
      await page.getByRole('link', { name: 'Source Kimodo mission' }).waitFor();
      link = page.url().slice(origin.length);
    } finally { await browser.close(); }
  } else {
    const pin = await send(`${route}/${saved.id}/library`, {});
    assert.equal(pin.status, 303, await pin.text());
    link = pin.headers.get('location');
  }
  assert.equal((await send(`${route}/${saved.id}/library`, {})).headers.get('location'), link);
  assert.equal(store.library.pinnedSomaMotions(project)[0].sha256, saved.blend.sha256);
  assert.equal(store.library.projectAssets(project).length, 2);
  assert.equal((await readdir(managed)).length, 2);
  const invalidDraft = await send(route, { ...fields, seed: '7' });
  const failed = await approveAndExecute(invalidDraft.headers.get('location'));
  assert.equal(failed.run_state, 'failed');
  assert.match(failed.answer, /Expected 33 frames/u);
  assert.deepEqual(await readdir(scratchRoot), []);
  assert.equal(store.content.kimodoMotions(project).length, 1);
  assert.equal((await readdir(managed)).length, 2);
});
