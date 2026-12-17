import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import yauzl from 'yauzl';
import { mix as ambientMix, score as soundBed } from '../src/cast/gust-sound.mjs';
import { blenderSpecialist, createBlenderRunner } from '../src/blender-runner.mjs';
import { createFilmRunner, ffmpegSpecialist } from '../src/film-runner.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { scoreFile } from '../src/score-output.mjs';
import { instruments, scoreSketch, melodyText } from '../src/score-sketch.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { backupStudio, restoreStudioBackup } from '../src/studio-recovery.mjs';
import { openStudio } from '../src/studio-store.mjs';

const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const blenderPath = process.env.GAMEBRAIN_TEST_BLENDER;
const ffmpeg = process.env.GAMEBRAIN_TEST_FFMPEG === '1';
const run = promisify(execFile);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const choices = {
  key: 'D', mode: 'minor', instrument: 'bow', rhythm: 'breath', dynamics: 'arch',
  opening: 'one', answer: 'five', pivot: 'four', return: 'three', landing: 'two', variation: 'ending'
};

function readMidi(bytes) {
  assert.equal(bytes.subarray(0, 18).toString('hex'), '4d546864000000060000000101e04d54726b');
  assert.equal(bytes.readUInt32BE(18), bytes.length - 22);
  let at = 22, tick = 0;
  const notes = [], programs = [];
  while (at < bytes.length) {
    let n = 0;
    do {
      assert.ok(at < bytes.length);
      n = n * 128 + (bytes[at] & 127);
    } while (bytes[at++] >= 128);
    tick += n;
    assert.equal(tick % 40, 0);
    const status = bytes[at++];
    if (status === 255) {
      const type = bytes[at++];
      const size = bytes[at++];
      const data = [...bytes.subarray(at, at + size)];
      at += size;
      if (type === 81) assert.deepEqual(data, [7, 161, 32]);
      else if (type === 88) assert.deepEqual(data, [3, 2, 24, 8]);
      else {
        assert.deepEqual([type, tick, size, at], [47, 2880, 0, bytes.length]);
        return { notes, programs };
      }
    } else if (status === 192 || status === 193) {
      programs[status & 1] = bytes[at++];
    } else {
      assert.ok([128, 129, 144, 145].includes(status));
      const pitch = bytes[at++], velocity = bytes[at++], part = status & 1 ? 'bass' : 'tune';
      if (status >= 144) notes.push({ part, pitch, start: tick / 40, velocity });
      else {
        const note = notes.find(n => n.pitch === pitch && n.part === part && n.end === undefined);
        assert.ok(note);
        note.end = tick / 40;
      }
    }
  }
  assert.fail('No end-of-track event');
}

test('the audible score and the editable notes follow one frame clock and one change per take', () => {
  const { A, B } = scoreSketch(choices);
  assert.deepEqual(A.events.map(n => n.pitch), [62, 69, 67, 65, 64, 50, 57]);
  assert.deepEqual(B.events.map(n => n.pitch), [62, 69, 67, 65, 62, 50, 57]);
  assert.ok(melodyText(A).includes('E4'));
  for (const [index, variation] of ['ending', 'solo', 'space', 'register', 'instrument'].entries()) {
    const params = { ...choices, instrument: Object.keys(instruments)[index], variation };
    const pair = scoreSketch(params);
    if (variation === 'solo') assert.deepEqual(pair.B.events, pair.A.events.slice(0, 5));
    if (variation === 'space') assert.deepEqual(pair.B.events, [0, 2, 4, 5, 6].map(i => pair.A.events[i]));
    if (variation === 'register') assert.deepEqual(pair.B.events,
      pair.A.events.map(n => ({ ...n, pitch: n.pitch + (n.part === 'tune' ? 12 : 0) })));
    if (variation === 'instrument') {
      assert.deepEqual(pair.A.events, pair.B.events);
      assert.notEqual(pair.A.instrument, pair.B.instrument);
    }
    for (const side of ['A', 'B']) {
      const { notes, programs } = readMidi(scoreFile(params, side, 'mid'));
      assert.deepEqual(programs, [instruments[pair[side].instrument].program, 42]);
      assert.deepEqual(notes, pair[side].events.slice().sort((a, b) => a.start - b.start));
    }
  }
  for (const invalid of [{ extra: 'surprise' }, { instrument: 'constructor' }, { mode: null }, { landing: 3 },
    { answer: 'one', pivot: 'one', return: 'one', landing: 'one' }]) {
    assert.throws(() => scoreSketch({ ...choices, ...invalid }));
  }
  assert.throws(() => scoreFile(choices, 'Z', 'wav'));
  const wave = scoreFile(choices, 'A', 'wav');
  assert.deepEqual(scoreFile(choices, 'A', 'wav'), wave);
  const other = scoreFile(choices, 'B', 'wav');
  const finalNote = 44 + 2 * 48000 * 6;
  assert.equal(wave.length, 864044);
  assert.deepEqual([wave.readUInt16LE(22), wave.readUInt32LE(24), wave.readUInt16LE(34)], [2, 48000, 24]);
  assert.ok(wave.subarray(44, finalNote).some(Boolean));
  assert.ok(wave.subarray(0, finalNote).equals(other.subarray(0, finalNote)));
  assert.ok(!wave.equals(other));
  assert.deepEqual(wave.subarray(-6), Buffer.alloc(6));
});

async function studio(t, media = 'film', withRender = false, native = false) {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-score-'));
  let cleanup;
  t.after(async () => {
    try { await cleanup?.(); } finally { await rm(root, { force: true, recursive: true }); }
  });
  const database = join(root, 'studio.sqlite');
  const store = openStudio(database);
  cleanup = () => store.close();
  const { missions } = store;
  const storageDirectory = join(root, 'previews');
  const reviewMedia = createReviewMedia({ sourceDirectory: root, storageDirectory });
  const libraryFiles = createLibraryFiles({ sourceDirectory: root, storageDirectory: join(root, 'library') });
  const packets = [];
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, backend: {
    provider: 'ollama', model: 'composer:test', async installedDigest() { return 'c'.repeat(64); },
    async complete({ messages }) {
      const part = JSON.parse(messages[1].content);
      packets.push(part);
      const answer = part.selectedDirection ? {
        film: { size: 'medium', focus: 'center', move: 'pull' }, play: { size: 'close', focus: 'left', move: 'still' }
      } : part.crew ? { editor: 'Cut on the sound.', 'gameplay-designer': 'Wait for input to reveal the musical clue.' } :
        part.scoreBrief ? choices : part.delegatedTask.previous ?
          { response: 'keep', playerResponse: 'Let the room hum until the hand moves.',
            filmDirection: 'Lay the music over the opening door.', reason: 'Cool light could reveal too much.', next: 'wait' } :
          { response: 'change', playerResponse: 'Lift the bow to the first string.',
            filmDirection: 'Cut down to the bow on deck.', reason: 'The figure could disappear into the background.',
            next: 'Let the player decide to make the turn.' };
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(answer) } };
    }
  } });
  const film = withRender ? createFilmRunner({ jobs: store.ffmpegJobs, scratchRoot: join(root, 'work'), libraryFiles, reviewMedia }) : undefined;
  const blender = native === true && blenderPath ? createBlenderRunner({
    executable: blenderPath, libraryFiles, reviewMedia, scratchRoot: join(root, 'blender'), jobs: store.blenderJobs
  }) : undefined;
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, localText, ffmpeg: film, blender });
  if (typeof native === 'function') runner.rehearsalScene = native;
  const worker = createMissionWorker({ missions, runner, interval: 0 });
  const key = randomUUID();
  const server = createStudioServer({ store, runner, reviewMedia, libraryFiles, accessKey: key }).listen(0, '127.0.0.1');
  let browser, cookie;
  cleanup = async () => {
    await browser?.close();
    await new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections();
    });
    await worker.stop();
    await runner.stop();
    store.close();
  };
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const send = (path, fields, headers = {}, method = fields ? 'POST' : 'GET') =>
    fetch(origin + path, { method, redirect: 'manual', body: fields && new URLSearchParams(fields),
      headers: { Origin: origin, Cookie: cookie ?? '', Accept: 'application/json', ...headers } });
  const post = async (path, fields) => {
    const res = await send(path, fields);
    assert.equal(res.status, 303, (await res.text()).slice(-400));
    return res.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const create = title => store.createProject({ title, media, creator: 'Studio', description: 'An empty ferry.' });
  const project = create('Private score project'), other = create('Another project');
  const base = '/studio/projects/' + project;
  const path = base + '/content/score';
  const scope = mode => missions.saveScope(project, { workspace: root, mode,
    agentIds: [specialistConsultant.id, ...(film ? [ffmpegSpecialist.id] : []), ...(blender ? [blenderSpecialist.id] : [])],
    actions: ['plan', ...(film || blender ? ['render'] : [])] });
  const scopeId = scope('mission');
  const complete = async (id, approve = true) => {
    const get = () => missions.details(project, id);
    const draft = get();
    if (approve) {
      assert.equal(draft.state, 'draft');
      await post(base + '/missions/' + id + '/authorize', { mode: 'mission', reviewed: draft.reviewKey });
    }
    for (const task of draft.tasks) {
      assert.ok(await worker.tick());
      await runner.stop();
      assert.ok(await worker.tick());
      await runner.stop();
      const done = get().tasks.find(item => item.id === task.id);
      assert.equal(done.run_state, 'completed', done.last_error ?? done.answer);
    }
    return get();
  };
  const page = async (width, login = true) => {
    const { chromium } = await import('playwright-core');
    browser ??= await chromium.launch({ executablePath: chrome });
    const tab = await browser.newPage({ viewport: { width, height: 845 }, hasTouch: width <= 600 });
    tab.setDefaultTimeout(10000);
    const [name, value] = cookie.split('=');
    if (login) await tab.context().addCookies([{ name, value, url: origin }]);
    return tab;
  };
  const crew = async () => {
    const payload = { id: randomUUID(), scopeId, askTeam: 'yes', handoffLead: 'creative-director',
      'role-editor': 'yes', 'role-gameplay-designer': 'yes',
      brief: 'The tide brings a bow back without the violin. Let the score give us a clue.',
      watchPlay: 'yes', filmCue: 'At the second bell', playCue: 'Only when I turn' };
    const res = await send(base + '/canvas', payload);
    assert.equal(res.status, 201, await res.clone().text());
    const id = (await res.json()).id;
    await complete(id);
    return missions.scores.handoff(project, id);
  };
  return { root, store, database, storageDirectory, missions, packets, scope, scopeId, project, other,
    origin, base, path, send, post, page, complete, crew, shutdown: async () => { await cleanup(); cleanup = undefined; } };
}

const brief = 'Try bowed strings in D minor. What if the last note stays unresolved?';

test('a game crew hands one chosen reply to the composer and never transfers a prior approval', async t => {
  const { missions, project, other, path, base, scope, scopeId, post, send, crew, packets, complete, database } = await studio(t, 'game');
  const group = await crew();
  const target = path + '?handoff=' + group.id;
  const request = { scopeId, requestId: randomUUID(), brief, stamp: group.stamp, reply: group.replies[0].task };
  const read = await (await send(target)).text();
  assert.match(read, /Include Editor/u);
  assert.match(read, /Include Gameplay Designer/u);
  for (const item of group.replies) assert.ok(read.includes(item.task));
  assert.equal((await send(target.replace(project, other))).status, 404);
  assert.equal((await send(target + '&handoff=' + group.id)).status, 400);
  assert.equal((await send(target, request, { Cookie: '' })).status, 401);
  for (const edit of [{ stamp: 'incorrect' }, { reply: randomUUID() }, { scopeId: 'old' }]) {
    assert.equal((await send(target, { ...request, ...edit })).status, 409);
  }
  assert.equal((await send(target, { ...request, script: 'bad' })).status, 400);
  const next = await post(target, request);
  const id = next.split('/').at(-1);
  assert.equal(await post(target, request), next);
  assert.equal((await send(target, { ...request, reply: group.replies[1].task })).status, 409);
  assert.equal((await send(path + '/' + id)).status, 404);
  assert.equal(missions.details(project, id).state, 'draft');
  assert.equal(packets.length, 3);
  const result = await complete(id);
  assert.equal(result.tasks[0].specialist, 'Score Composer');
  const { scoreBrief } = packets.at(-1);
  assert.deepEqual(scoreBrief, { question: brief, direction: { brief: group.brief, cues: group.cues,
    author: 'Editor', advice: group.replies[0].answer } });
  const sent = JSON.stringify(packets.at(-1));
  for (const value of [project, group.id, request.reply, group.replies[1].answer, request.stamp]) assert.ok(!sent.includes(value));
  const link = path + '/' + id;
  assert.ok((await (await send(base + '/missions/' + id)).text()).includes(link));
  assert.ok((await (await send(path)).text()).includes(link));
  const job = missions.scores.proposal(project, id);
  assert.deepEqual(job.params, choices);
  for (const file of ['A.wav', 'B.wav', 'A.mid', 'B.mid']) {
    const url = link + '/' + file;
    const [side, kind] = file.split('.');
    const bytes = scoreFile(choices, side, kind);
    const res = await send(url);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), kind === 'mid' ? 'audio/midi' : 'audio/wav');
    assert.ok(Buffer.from(await res.arrayBuffer()).equals(bytes));
    assert.equal((await send(url.replace(project, other))).status, 404);
    assert.equal((await send(url, undefined, { Cookie: '' })).status, 401);
    const head = await send(url, undefined, {}, 'HEAD');
    assert.equal(head.headers.get('content-length'), String(bytes.length));
    assert.equal((await head.arrayBuffer()).byteLength, 0);
    const part = await send(url, undefined, { Range: 'bytes=7-14' });
    assert.equal(part.status, 206);
    assert.deepEqual(Buffer.from(await part.arrayBuffer()), bytes.subarray(7, 15));
    assert.equal((await send(url, undefined, { Range: 'bytes=99999999-' })).status, 416);
  }
  assert.equal((await send(link + '/scene', { stamp: 'old' })).status, 409);
  const auto = scope('yolo');
  const fresh = { scopeId: auto, requestId: randomUUID(), brief };
  assert.equal((await send(path, { ...fresh, scopeId })).status, 409);
  const direct = await post(path, fresh);
  assert.equal(await post(path, fresh), direct);
  await complete(direct.split('/').at(-1), false);
  assert.deepEqual(packets.at(-1).scoreBrief, { question: brief });
  const db = new DatabaseSync(database);
  try {
    db.prepare("UPDATE local_job SET result=json_set(result,'$.scoreProposal.params.mode','major') WHERE task_id=?")
      .run(result.tasks[0].id);
  } finally { db.close(); }
  assert.equal((await send(link + '/A.wav')).status, 409);
  assert.equal((await send(link + '/library', { stamp: job.stamp, side: 'A' })).status, 409);
});

test('the exact pinned B take plays in the middle of a rendered film', { skip: !ffmpeg }, async t => {
  const { root, storageDirectory, base, path, project, other, store, missions, scopeId, send, post, complete } =
    await studio(t, 'film', true);
  const mission = await post(path, { scopeId, requestId: randomUUID(), brief });
  const id = mission.split('/').at(-1);
  await complete(id);
  const { stamp } = missions.scores.proposal(project, id);
  const pin = path + '/' + id + '/library';
  const add = { side: 'B', stamp };
  assert.equal((await send(pin, { ...add, side: 'C' })).status, 409);
  assert.equal((await send(pin, { ...add, stamp: 'wrong' })).status, 409);
  assert.equal((await send(pin.replace(project, other), add)).status, 404);
  assert.equal((await send(pin, add, { Cookie: '' })).status, 401);
  assert.equal(store.library.projectAssets(project).length, 0);
  const chosen = await post(pin, add);
  assert.equal(await post(pin, add), chosen);
  assert.equal(store.library.projectAssets(project).length, 1);
  assert.equal(store.library.projectAssets(other).length, 0);
  const [asset, versionId] = chosen.split('#version-');
  const wav = scoreFile(choices, 'B', 'wav');
  const saved = await send(asset + '/versions/' + versionId + '/download');
  assert.ok(Buffer.from(await saved.arrayBuffer()).equals(wav));
  const tool = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg';
  await run(tool, ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'color=blue:s=160x120:r=24:d=4.1',
    '-c:v', 'libx264', '-threads', '1', '-an', join(root, 'film.mp4')]);
  const [clip, picture] = (await post('/studio/library/assets', { title: 'Picture', label: 'Original', file: 'film.mp4' })).split('#version-');
  await post(clip + '/versions/' + picture + '/pin', { projectId: project });
  const cut = await post(base + '/content/cuts', { title: 'Score study', format: 'landscape' });
  await post(cut + '/clips', { versionId: picture, start: '0', end: '4' });
  await post(cut + '/audio-cues', { versionId, kind: 'music', at: '0.5', start: '0', end: '3',
    level: '75', fadeIn: '0', fadeOut: '0.05' });
  const render = await post(cut + '/render', { frameRate: '24' });
  await complete(render.split('/').at(-1));
  const [mixed] = store.content.renders(project);
  assert.deepEqual([mixed.frameRate, mixed.frameCount], [24, 96]);
  assert.deepEqual(mixed.audioCues.map(item => [item.kind, item.version_id, item.sha256]), [['music', versionId, digest(wav)]]);
  const { stdout } = await run(tool, ['-nostdin', '-v', 'error', '-i', join(storageDirectory, mixed.preview.id),
    '-map', '0:a:0', '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], { encoding: 'buffer' });
  function audible(from, to) {
    assert.ok(stdout.length >= to * 96);
    for (let offset = from * 96; offset < to * 96; offset += 2) if (Math.abs(stdout.readInt16LE(offset)) > 100) return true;
    return false;
  }
  assert.equal(audible(0, 460), false);
  assert.equal(audible(520, 980), true);
  assert.equal(audible(2560, 2980), true);
  assert.equal(audible(3560, 3950), false);
});

test('choose one reply on a phone, compare takes and rehearse a late turn with or without music offline',
  { skip: !chrome, timeout: 120_000 }, async t => {
    const { root, origin, base, path, project, page, crew, complete, store, send } = await studio(t, 'game');
    const group = await crew();
    const errors = [], traffic = [];
    const watchErrors = tab => {
      tab.on('pageerror', e => errors.push(e.message));
      tab.on('console', msg => { if (/shader error|content security policy/iu.test(msg.text())) errors.push(msg.text()); });
    };
    const fit = async tab => assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const view = await page(320);
    watchErrors(view);
    await view.goto(origin + base + '/missions/' + group.id);
    await view.getByText('Bring a reply to the Score Composer').tap();
    await view.waitForURL(origin + path + '?handoff=' + group.id);
    await fit(view);
    assert.equal(await view.locator('input[name=reply]:checked').count(), 0);
    await view.getByLabel('Include Editor', { exact: true }).check();
    await view.locator('[name=brief]').fill(brief);
    await view.getByRole('button', { name: 'Draft score mission' }).tap();
    await view.waitForURL(origin + base + '/missions/*');
    const id = view.url().split('/').at(-1);
    await complete(id);
    await view.reload();
    await view.getByText('Listen to the score').tap();
    const url = path + '/' + id;
    await view.waitForURL(origin + url);
    await fit(view);
    const players = view.locator('audio');
    await players.first().evaluate(node => node.play());
    await view.waitForFunction(() => document.querySelector('audio').currentTime > .05);
    assert.equal(await players.first().evaluate(node => node.duration), 3);
    await players.last().evaluate(node => node.play());
    await view.waitForFunction(() => document.querySelector('audio').paused &&
      document.querySelector('audio[aria-label="Play B"]').currentTime > .05);
    assert.equal(await view.locator('.sc-take[data-active]').count(), 1);
    assert.equal(await view.locator('.sc-take[data-active] audio').getAttribute('aria-label'), 'Play B');
    await view.getByRole('button', { name: 'Pin B to Library' }).tap();
    await view.waitForURL('**/studio/library/assets/**');
    assert.equal(store.library.projectAssets(project).length, 1);
    await view.goto(origin + url);
    await view.getByRole('link', { name: 'Try the score' }).tap();
    await view.waitForURL(origin + url + '/scene');
    const file = join(root, 'rehearsal.html');
    const download = view.waitForEvent('download');
    await view.getByRole('button', { name: 'Download scene with A and B' }).tap();
    await (await download).saveAs(file);
    const html = await readFile(file, 'utf8');
    for (const secret of [project, id, root, group.id, group.brief, group.replies[0].answer, brief, origin, '/studio/projects/']) {
      assert.ok(!html.includes(secret));
    }
    assert.equal((await send(url + '/scene', undefined, { Cookie: '' })).headers.get('content-disposition'), null);
    const rehearsal = await page(375, false);
    watchErrors(rehearsal);
    rehearsal.on('request', q => { if (/^https?:/u.test(q.url())) traffic.push(q.url()); });
    await rehearsal.context().setOffline(true);
    await rehearsal.addInitScript(() => {
      const begin = AudioBufferSourceNode.prototype.start;
      window.music = [];
      AudioBufferSourceNode.prototype.start = function (when, offset, ...rest) {
        if (this.buffer?.numberOfChannels === 2) {
          window.music.push({ delay: when - this.context.currentTime, offset, frames: this.buffer.length,
            sample: this.buffer.getChannelData(0)[105000] });
        }
        return begin.call(this, when, offset, ...rest);
      };
    });
    await rehearsal.goto(pathToFileURL(file).href);
    await rehearsal.waitForFunction(() => document.querySelector('#position')?.max === '143');
    assert.ok(await rehearsal.locator('canvas').isVisible());
    assert.equal(await rehearsal.locator('form').count(), 0);
    for (const [width, height] of [[1280, 812], [844, 390], [320, 812], [375, 812]]) {
      await rehearsal.setViewportSize({ width, height });
      await fit(rehearsal);
    }
    const starts = () => rehearsal.evaluate(() => window.music);
    const sample = side => scoreFile(choices, side, 'wav').readIntLE(44 + 105000 * 6, 3) / 8388608;
    assert.notEqual(sample('A'), sample('B'));
    assert.deepEqual(await starts(), []);
    await rehearsal.locator('#watch').tap();
    const [first] = await starts();
    assert.equal(first.frames, 144000);
    assert.equal(first.sample, sample('A'));
    assert.equal(first.offset, 0);
    assert.ok(Math.abs(first.delay - 54 / 24) < .05);
    await rehearsal.locator('#play').tap();
    await rehearsal.locator('#side-b').tap();
    await rehearsal.waitForFunction(() => document.querySelector('#position').valueAsNumber > 54);
    assert.equal((await starts()).length, 1);
    await rehearsal.locator('#turn').tap();
    const after = await starts();
    assert.equal(after.length, 2);
    assert.equal(after[1].sample, sample('B'));
    assert.ok(Math.abs(after[1].delay) < .05);
    assert.equal(after[1].offset, 0);
    const replay = rehearsal.locator('#records button').first();
    await replay.waitFor();
    const turn = await replay.textContent();
    await rehearsal.locator('#position').press('Home');
    await rehearsal.locator('#no-score').tap();
    await replay.tap();
    // Listen past this recorded turn before changing the active score.
    await rehearsal.waitForFunction(() => document.querySelector('#caption').textContent.includes('Mina turns') ||
      document.querySelector('#caption').textContent.includes('Mina looks'));
    assert.equal((await starts()).length, 2);
    assert.equal(await replay.textContent(), turn);
    await rehearsal.locator('#position').press('Home');
    assert.equal(await rehearsal.locator('#pause').textContent(), 'Resume');
    await rehearsal.locator('#side-a').tap();
    await replay.tap();
    const final = await starts();
    assert.equal(final.length, 3);
    assert.ok(final[2].delay > first.delay);
    assert.equal(final[2].sample, sample('A'));
    assert.deepEqual(errors, []);
    assert.deepEqual(traffic, []);
  });

test('combine only a selected in-project score and storyboard pair into an editable take', { timeout: 180_000 }, async t => {
  const { store, project, other, base, path, send, post, scopeId, complete, missions, origin, page, root } = await studio(t, 'film', false, true);
  const artist = base + '/team/storyboard-artist';
  const panel = randomUUID(), messageId = randomUUID();
  const title = 'An unlit ferry at dusk';
  store.projectDecisions.record(project, { id: panel, title, outcome: 'accepted',
    direction: 'Film · At the second bell\nPlay · Only when I turn\nKeep the violin hidden.',
    rationale: 'The player may wait.' });
  await post(artist, { id: messageId, panel, message: 'Give one board panel each for Film and Play. Under 35 words.' });
  const [board] = missions.consultations.thread(project, 'storyboard-artist', 1).messages;
  await complete(board.mission_id);
  assert.deepEqual(missions.consultations.recentPanels(other), []);
  const camera = artist + '/' + messageId + '/camera';
  const bare = await (await send(camera)).text();
  const stampOf = text => /name="stamp" value="([a-f0-9]{64})"/u.exec(text)?.[1];
  const original = stampOf(bare);
  assert.ok(original);
  assert.ok(!bare.includes('Rehearse with score'));
  const mission = await post(path, { scopeId, requestId: randomUUID(), brief });
  const id = mission.split('/').at(-1);
  const linked = camera + '?score=' + id;
  assert.equal((await send(linked)).status, 404);
  await complete(id);
  const fromScore = await (await send(path + '/' + id)).text();
  assert.ok(fromScore.includes(linked));
  assert.ok(fromScore.includes(title));
  assert.match(await (await send(camera)).text(), /Rehearse with score/u);
  const both = await (await send(linked)).text();
  const stamp = stampOf(both);
  assert.ok(stamp && stamp !== original);
  for (const shown of ['Camera and score', 'Medium · Center · Pull back', 'Close · Left · Hold', 'D minor']) assert.ok(both.includes(shown));
  const kit = camera + '/kit?score=' + id;
  const otherScore = await send(camera + '?score=' + randomUUID());
  assert.equal(otherScore.status, 404);
  assert.equal((await send(linked + '&score=' + id)).status, 400);
  assert.equal((await send(linked.replace(project, other))).status, 404);
  assert.equal((await send(kit, { stamp, side: 'X' })).status, 409);
  assert.equal((await send(kit, { stamp: original, side: 'A' })).status, 409);
  assert.equal((await send(kit, { stamp, side: 'A' }, { Cookie: '' })).status, 401);
  assert.equal((await send(camera, { stamp })).status, 409);
  assert.equal((await send(linked, { stamp, side: 'B' })).status, 400);
  const build = camera + '/blender?score=' + id;
  assert.equal((await send(build)).status, 405);
  assert.equal((await send(build, { stamp, side: 'B' }, { Cookie: '' })).status, 401);
  assert.equal((await send(build.replace(project, other), { stamp, side: 'B' })).status, 404);
  assert.equal((await send(build, { stamp: original, side: 'B' })).status, 409);
  assert.equal((await send(build, { stamp, side: 'off' })).status, 409);
  assert.equal(both.includes('Build and download .blend'), Boolean(blenderPath));
  if (!blenderPath) {
    assert.equal((await send(build, { stamp, side: 'B' })).status, 409);
    assert.equal((await send(camera + '/blender/keep?score=' + id, { stamp, side: 'B' })).status, 409);
    assert.ok(!both.includes('Save scene and mix to Library'));
  }
  const bundle = await send(kit, { stamp, side: 'B' });
  assert.equal(bundle.status, 200);
  assert.match(bundle.headers.get('content-disposition'), /score-B\.zip/u);
  const archive = await yauzl.fromBufferPromise(Buffer.from(await bundle.arrayBuffer()), { strictFileNames: true });
  const files = {};
  const secrets = [project, panel, messageId, id, title, brief, 'Only when I turn', stamp, root, origin, 'Keep the violin hidden'];
  try {
    for await (const entry of archive.eachEntry()) {
      const stream = await promisify(archive.openReadStream.bind(archive))(entry);
      const data = Buffer.from(await new Response(stream).arrayBuffer());
      for (const secret of secrets) assert.ok(!data.includes(secret), entry.fileName);
      assert.ok(!Object.hasOwn(files, entry.fileName));
      files[entry.fileName] = data;
    }
  } finally { archive.close(); }
  assert.deepEqual(Object.keys(files).sort(), ['README.md', 'bells.wav', 'coast.gdshader', 'film.wav', 'harbor.glb',
    'harbor.glb.import', 'main.gd', 'main.tscn', 'music.mid', 'music.wav', 'project.godot', 'sea.wav', 'wind.wav']);
  assert.match(files['README.md'].toString(), /Score B · Bowed strings/u);
  assert.match(files['main.tscn'].toString(), /res:\/\/music.wav/u);
  assert.ok(files['music.mid'].equals(scoreFile(choices, 'B', 'mid')));
  const music = scoreFile(choices, 'B', 'wav');
  assert.ok(files['music.wav'].equals(music));
  const mix = files['film.wav'];
  assert.equal(mix.length, 44 + 2 * 3 * 48000 * 6);
  assert.deepEqual([mix.readUInt16LE(22), mix.readUInt32LE(24), mix.readUInt16LE(34)], [2, 48000, 24]);
  const { sea, bells, wind } = soundBed();
  for (let i = 0; i < sea.length; i += 127) {
    const at = i - 108000;
    const ambient = sea[i] + bells[i] + (wind[at] ?? 0);
    for (const channel of [0, 3]) {
      const sample = at < 0 || at >= 144000 ? 0 : music.readIntLE(44 + at * 6 + channel, 3);
      assert.equal(mix.readIntLE(44 + i * 6 + channel, 3), Math.round(.71 * (ambient * 8388608 + sample)));
    }
  }
  if (blenderPath) {
    assert.equal((await send(build, { stamp, side: 'B', filename: 'another.blend' })).status, 400);
    for (const scored of [false, true]) {
      const reply = scored ? await send(build, { stamp, side: 'B' }) : await send(camera + '/blender', { stamp: original });
      assert.equal(reply.status, 200);
      assert.equal(reply.headers.get('content-type'), 'application/octet-stream');
      assert.match(reply.headers.get('content-disposition'), scored ? /score-B\.blend/u : /cameras\.blend/u);
      const scene = Buffer.from(await reply.arrayBuffer());
      assert.equal(scene.subarray(0, 7).toString(), 'BLENDER');
      assert.equal(scene.includes(music), scored);
      assert.equal(scene.includes(scoreFile(choices, 'A', 'wav')), false);
      for (const name of ['sea.wav', 'bells.wav', 'wind.wav']) assert.ok(scene.includes(files[name]));
      for (const secret of [...secrets, 'gb-rehearsal-', homedir(), process.cwd()]) {
        if (secret.length >= 4) assert.ok(!scene.includes(secret) && !scene.includes(secret.replaceAll('\\', '/')));
      }
      const file = join(root, scored ? 'music.blend' : 'plain.blend');
      await writeFile(file, scene, { flag: 'wx' });
      const script = fileURLToPath(new URL('./fixtures/packed-rehearsal.py', import.meta.url));
      const { stdout, stderr } = await run(blenderPath, ['--background', '--factory-startup', '--disable-autoexec', '--threads', '2',
        '--python-exit-code', '1', '--python', script, '--', file, scored ? 'B' : 'off'], { cwd: root, timeout: 60_000 });
      assert.match(stdout, /GameBrain checked the relocated scene/u);
      assert.doesNotMatch(stderr, /traceback|missing file/iu);
      if (ffmpeg) {
        const decode = async path => (await run(process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg', [
          '-nostdin', '-v', 'error', '-i', path, '-ar', '48000', '-ac', '2', '-f', 'f32le', '-'
        ], { encoding: 'buffer', maxBuffer: 4 * 1024 * 1024 })).stdout;
        const actual = await decode(file + '.wav');
        const reference = join(root, 'reference-' + scored + '.wav');
        if (scored) await writeFile(reference, files['film.wav']);
        const expected = scored ? await decode(reference) : ambientMix();
        const count = 6 * 48000;
        assert.equal(expected.length, scored ? count * 8 : count);
        // Some Blender builds add a partial block of silence to the tail.
        assert.ok(actual.length >= count * 8 && actual.length < (count + 2048) * 8);
        let largest = 0;
        for (let i = 0; i < count * 8; i += 4) {
          const level = scored ? expected.readFloatLE(i) : expected[Math.floor(i / 8)];
          largest = Math.max(largest, Math.abs(level - actual.readFloatLE(i)));
        }
        assert.ok(largest < .00015, 'Reopened stereo mix differs by ' + largest);
      }
    }
    assert.deepEqual(store.library.projectAssets(project), []);
  }
  const portable = await send(linked, { stamp });
  const html = await portable.text();
  assert.equal(portable.status, 200);
  for (const text of ['data-camera="film"', 'data-camera="play"', 'data-placement="score"', 'Medium · Center · Pull back']) {
    assert.ok(html.includes(text), text);
  }
  for (const secret of secrets) assert.ok(!html.includes(secret));
  if (!chrome) return;
  const tab = await page(320);
  const errors = [];
  tab.on('pageerror', err => errors.push(err.message));
  await tab.goto(origin + camera);
  await tab.getByLabel('Try a score on this turn').selectOption(id);
  await tab.getByText('Rehearse with score').tap();
  await tab.waitForURL(origin + linked);
  assert.equal(await tab.locator('[data-camera=film]').getAttribute('aria-pressed'), 'true');
  await tab.locator('#side-b').tap();
  await tab.locator('#play').tap();
  assert.equal(await tab.locator('[data-camera=play]').getAttribute('aria-pressed'), 'true');
  await tab.locator('#turn').tap();
  await tab.locator('[data-camera=film]').tap();
  assert.equal(await tab.locator('#pause').textContent(), 'Resume');
  assert.equal(await tab.locator('#side-b').getAttribute('aria-pressed'), 'true');
  const repeat = tab.getByRole('button', { name: 'Replay last turn' });
  assert.ok(await repeat.isVisible());
  await tab.locator('#no-score').tap();
  await repeat.tap();
  await tab.waitForFunction(() => document.querySelector('#mode').textContent.startsWith('Replay'));
  assert.equal(await tab.locator('#no-score').getAttribute('aria-pressed'), 'true');
  assert.ok(await tab.locator('figure').evaluate(node => node.getBoundingClientRect().top >= -1));
  await tab.locator('#side-b').tap();
  const [download] = await Promise.all([tab.waitForEvent('download'), tab.getByRole('button', { name: 'Camera kit with B' }).tap()]);
  assert.equal(download.suggestedFilename(), 'the-second-bell-score-B.zip');
  if (blenderPath) {
    const select = tab.getByLabel('Pack score');
    const pack = tab.getByRole('button', { name: 'Build and download .blend' });
    assert.equal(await select.inputValue(), '');
    await select.selectOption('B');
    const [take] = await Promise.all([tab.waitForEvent('download'), pack.tap()]);
    assert.equal(take.suggestedFilename(), 'the-second-bell-score-B.blend');
    const bytes = await readFile(await take.path());
    assert.ok(bytes.includes(music));
    assert.ok(!bytes.includes(scoreFile(choices, 'A', 'wav')));
    assert.deepEqual(store.library.projectAssets(project), []);
  }
  for (const [width, height] of [[320, 812], [844, 390], [1280, 800]]) {
    await tab.setViewportSize({ width, height });
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  if (blenderPath) {
    await tab.setViewportSize({ width: 320, height: 812 });
    await tab.getByRole('button', { name: 'Save scene and mix to Library' }).tap();
    await tab.waitForURL(origin + linked + '#library-B', { timeout: 45000 });
    const [take] = store.library.rehearsals.forCamera(project, stamp);
    const scene = await readFile(join(root, 'library', take.scene_version));
    assert.ok(scene.includes(music) && !scene.includes(scoreFile(choices, 'A', 'wav')));
    assert.ok((await readFile(join(root, 'library', take.mix_version))).equals(files['film.wav']));
    assert.equal(await tab.locator('#library-B').count(), 1);
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await tab.getByRole('link', { name: 'Frame the turn in Blender shots' }).tap();
    await tab.waitForURL(origin + base + '/content/shots?rehearsal=' + take.scene_version);
    assert.equal(await tab.locator('select[name=versionId]').inputValue(), take.scene_version);
    assert.equal(await tab.locator('input[name=camera]').inputValue(), 'FilmCamera');
    assert.equal(await tab.locator('input[name=startFrame]').inputValue(), '54');
    assert.equal(await tab.locator('input[name=endFrame]').inputValue(), '77');
    assert.equal(await tab.locator('select[name=format]').inputValue(), 'landscape');
    if (ffmpeg) {
      const shotMission = await post(base + '/content/shots', {
        versionId: take.scene_version, title: 'The second bell', camera: 'FilmCamera', scene: '',
        format: 'landscape', startFrame: '54', endFrame: '55'
      });
      assert.equal(store.content.blenderRenders(project).length, 0);
      const result = await complete(shotMission.split('/').at(-1));
      assert.equal(result.complete, true);
      const [render] = store.content.blenderRenders(project);
      assert.equal(render.blender.startFrame, 54);
      assert.equal(render.blender.endFrame, 55);
      assert.equal(render.blender.cuts[0].camera, 'FilmCamera');
      assert.equal(render.preview.type, 'video/mp4');
    }
    await tab.getByRole('link', { name: 'Return to the rehearsal' }).tap();
    await tab.waitForURL(origin + linked + '#library-B');
  }
  await tab.getByRole('link', { name: 'Remove score' }).click();
  await tab.waitForURL(origin + camera);
  assert.equal(await tab.locator('#comparison').count(), 0);
  assert.deepEqual(errors, []);
});

test('a private rehearsal saves two exact versions, reuses verified files and travels with its project', { timeout: 90000 }, async t => {
  const builds = [];
  const compile = async (dir, file, [, side]) => {
    builds.push(side);
    const tracks = ['sea', 'wind', 'bells', ...(side === 'off' ? [] : ['music'])];
    const data = await Promise.all(tracks.map(name => readFile(join(dir, name + '.wav'))));
    await writeFile(file, Buffer.concat([Buffer.from('BLENDER' + side), ...data]), { flag: 'wx' });
    return '5.3.1';
  };
  const { root, store, project, other, base, path, send, post, scopeId, complete, shutdown } = await studio(t, 'film', false, compile);
  const board = randomUUID(), message = randomUUID();
  const artist = base + '/team/storyboard-artist';
  store.projectDecisions.record(project, { id: board, title: 'Keep these directions private', outcome: 'accepted',
    direction: 'Film · At the second bell\nPlay · Only when I turn\nKeep the violin hidden.', rationale: 'Wait.' });
  await post(artist, { id: message, panel: board, message: 'Give one board panel each for Film and Play. Under 35 words.' });
  await complete(store.missions.consultations.thread(project, 'storyboard-artist', 1).messages[0].mission_id);
  const camera = artist + '/' + message + '/camera';
  const score = (await post(path, { scopeId, requestId: randomUUID(), brief })).split('/').at(-1);
  await complete(score);
  const linked = camera + '?score=' + score;
  const keep = camera + '/blender/keep';
  const scored = keep + '?score=' + score;
  const token = async link => /name="stamp" value="([0-9a-f]{64})"/u.exec(await (await send(link)).text())?.[1];
  const plain = await token(camera), stamp = await token(linked);
  assert.ok(plain && stamp && plain !== stamp);
  const fields = { stamp, side: 'A' };
  const assets = () => store.library.projectAssets(project);
  assert.equal((await send(scored)).status, 405);
  assert.equal((await send(scored, fields, { Cookie: '' })).status, 401);
  assert.equal((await send(scored.replace(project, other), fields)).status, 404);
  assert.equal((await send(scored, { ...fields, stamp: plain })).status, 409);
  assert.equal((await send(scored, { stamp })).status, 400);
  assert.equal((await send(scored, { ...fields, side: 'C' })).status, 409);
  assert.equal((await send(keep, { ...fields, stamp: plain })).status, 400);
  assert.deepEqual(builds, []);
  assert.deepEqual(assets(), []);
  assert.equal(await post(scored, fields), linked + '#library-A');
  assert.equal(assets().length, 2);
  assert.deepEqual(store.library.rehearsals.forCamera(other, stamp), []);
  const [pair] = store.library.rehearsals.forCamera(project, stamp);
  const { scene_asset: scene, scene_version: take, mix_asset: mix, mix_version: audio } = pair;
  assert.equal(pair.score_mission, score);
  assert.equal(pair.camera_message, message);
  assert.equal(pair.blender, '5.3.1');
  const stem = join(root, 'library');
  const read = id => readFile(join(stem, id));
  const original = await read(take);
  const wave = await read(audio);
  assert.ok(original.includes(scoreFile(choices, 'A', 'wav')));
  assert.ok(!original.includes(scoreFile(choices, 'B', 'wav')));
  assert.ok(!original.includes('Keep these directions'));
  assert.equal(wave.readUInt16LE(22), 2);
  assert.equal(wave.readUInt32LE(24), 48000);
  assert.equal(wave.length, 44 + 6 * 48000 * 6);
  const asset = '/studio/library/assets/';
  for (const [id, url] of [[scene, asset + mix + '#version-' + audio], [mix, asset + scene + '#version-' + take]]) {
    const page = await (await send(asset + id)).text();
    assert.ok(page.includes(url) && page.includes(linked));
  }
  const shot = base + '/content/shots?rehearsal=' + take;
  assert.equal((await send(shot)).status, 200);
  assert.equal((await send(shot.replace(project, other))).status, 409);
  assert.equal((await send(shot.replace(take, audio))).status, 409);
  assert.equal((await send(shot + '&sequence=' + take)).status, 400);
  assert.equal(await post(scored, fields), linked + '#library-A');
  store.library.unpin(project, take);
  assert.equal((await send(shot)).status, 409);
  assert.match(await (await send(linked)).text(), /Pin both again/u);
  assert.equal(await post(scored, fields), linked + '#library-A');
  assert.equal(assets().length, 2);
  assert.deepEqual(builds, ['A']);
  assert.deepEqual((await readdir(stem)).sort(), [take, audio].sort());
  // An interrupted pair must leave neither a new asset nor an orphaned file.
  const database = new DatabaseSync(join(root, 'studio.sqlite'));
  try {
    database.exec("CREATE TRIGGER interrupt_pin BEFORE INSERT ON library_rehearsal BEGIN SELECT RAISE(ABORT, 'Test interruption'); END;");
    assert.equal((await send(scored, { stamp, side: 'B' })).status, 500);
    assert.equal(assets().length, 2);
    assert.deepEqual((await readdir(stem)).sort(), [take, audio].sort());
    assert.equal(database.prepare('SELECT COUNT(*) AS n FROM library_version').get().n, 2);
    database.exec('DROP TRIGGER interrupt_pin;');
  } finally { database.close(); }
  await post(scored, { stamp, side: 'B' });
  await post(keep, { stamp: plain });
  assert.equal(assets().length, 6);
  assert.deepEqual(builds, ['A', 'B', 'B', 'off']);
  assert.deepEqual(store.library.rehearsals.forCamera(project, stamp).map(row => row.side), ['A', 'B']);
  assert.equal(store.library.rehearsals.forCamera(project, plain)[0].score_mission, null);
  store.library.unpin(project, audio);
  const altered = Buffer.from(wave);
  altered[104] ^= 1;
  await writeFile(join(stem, audio), altered);
  assert.equal((await send(scored, fields)).status, 409);
  assert.equal(assets().length, 5);
  assert.deepEqual(builds, ['A', 'B', 'B', 'off']);
  await writeFile(join(stem, audio), wave);
  await post(scored, fields);
  assert.equal(assets().length, 6);
  assert.equal((await readdir(stem)).length, 6);
  await shutdown();

  const recovery = await mkdtemp(join(tmpdir(), 'gamebrain-recover-take-'));
  t.after(() => rm(recovery, { recursive: true, force: true }));
  const backup = join(recovery, 'backup'), target = join(recovery, 'new-host');
  await backupStudio(root, backup);
  await restoreStudioBackup(backup, target);
  const again = openStudio(join(target, 'studio.sqlite'));
  try {
    assert.deepEqual(again.library.rehearsals.preview(project, take), pair);
    assert.equal(again.missions.consultations.panelPair(project, message).id, message);
    assert.equal(again.missions.scores.proposal(project, score).id, score);
    assert.ok((await readFile(join(target, 'library', audio))).equals(wave));
    assert.ok((await readFile(join(target, 'library', take))).equals(original));
  } finally { again.close(); }
});
