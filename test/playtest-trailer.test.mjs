import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { openStudio, studioSchemaVersion } from '../src/studio-store.mjs';
import { webVtt } from '../src/captions.mjs';

const project = { title: 'Low water', creator: 'Rescue club', media: 'game', description: 'Bring a light home.' };
const draft = { title: project.title, brand: project.creator, hook: 'Which light is moving?', action: 'Try a rescue',
  start: '0.333', end: '2.334', framing: 'fit', focus: '50', format: 'portrait', palette: 'coral',
  sound: 'score', voice: '', insert: '', at: '0.5', length: '0.5', from: '0', burn: 'yes',
  text: '00:00.200 --> 00:00.750\nThe <bay> & the pier.\n\n00:01.100 --> 00:01.900\nGo!', language: 'en' };
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const video = () => ({ id: randomUUID(), size: 10, sha256: digest(randomUUID()), kind: 'video', preview: 'video/mp4', filename: 'clip.mp4' });

function seed(store, who = project) {
  const p = store.createProject(who);
  const r = store.addRevision(p, { label: 'Playtest', destination: 'external', url: 'https://example.test/boat', notes: 'Capture one rescue.' });
  return { p, r, root: '/studio/projects/' + p };
}

test('schema 130 upgrades once with the old recording available for a draft and no new publication', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'gb-trailer-'));
  const path = join(dir, 'studio.sqlite');
  t.after(() => rm(dir, { recursive: true, force: true }));
  const original = openStudio(path);
  const { p, r } = seed(original);
  const { versionId } = original.library.saveGameplayFootage(p, r, video(), { inputSha256: digest(randomUUID()), durationSeconds: 3 });
  original.close();
  const legacy = new DatabaseSync(path);
  try { legacy.exec('DROP TABLE playtest_trailer; PRAGMA user_version=130;'); }
  finally { legacy.close(); }
  const current = openStudio(path);
  let id;
  try {
    assert.equal(current.latestRevision(p).id, r);
    assert.equal(current.catalog().length, 0);
    id = current.trailers.save(p, versionId, draft);
  } finally { current.close(); }
  const check = new DatabaseSync(path, { readOnly: true });
  try {
    assert.equal(check.prepare('PRAGMA user_version').get().user_version, studioSchemaVersion);
    assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(), []);
  } finally { check.close(); }
  const later = openStudio(path);
  try { assert.equal(later.trailers.save(p, versionId, draft), id); }
  finally { later.close(); }
});

test('one immutable cut list per recording, exact sources and frames, timed text and a separate private render', t => {
  const store = openStudio(':memory:');
  t.after(() => store.close());
  const { p, r } = seed(store), { p: other, r: elsewhere } = seed(store);
  const record = (pid, rid) => store.library.saveGameplayFootage(pid, rid, video(), {
    inputSha256: digest(randomUUID()), durationSeconds: 4.1
  });
  const a = record(p, r), b = record(p, r), c = record(other, elsewhere);
  const desk = store.trailers, v = a.versionId;
  const fields = { ...draft, insert: b.versionId };
  const save = extras => desk.save(p, v, { ...fields, ...extras });
  assert.throws(() => desk.save(other, v, fields), /recording/i);
  assert.throws(() => save({ insert: c.versionId }), /cutaway/i);
  assert.throws(() => save({ insert: v }), /cutaway/i);
  assert.throws(() => save({ voice: c.versionId }), /voice/i);
  for (const extras of [{ start: '1e0' }, { end: '4.15' }, { end: '0.6' }, { text: '00:00.500 --> 00:02.001\nBad.' },
    { text: '00:00.500 --> 00:01.100\nBad.\n\n00:01.000 --> 00:01.800\nOverlap' }, { language: 'x y' },
    { format: 'pair' }, { sound: 'stream' }, { at: '1.5' }, { length: '0' }, { from: '-1' }]) assert.throws(() => save(extras));
  const id = save();
  assert.equal(save({ start: '0.334' }), id);
  const take = desk.open(p, id), { plan } = take;
  assert.equal(plan.first, 10);
  assert.equal(plan.frames, 60);
  assert.equal(plan.insert.version_id, b.versionId);
  assert.equal(plan.insert.at, 15);
  assert.deepEqual(plan.captions.cues.map(c => [c.start, c.end]), [[1800,2350],[2700,3500]]);
  assert.throws(() => desk.open(other, id));
  assert.equal(desk.save(p, v, take.fields), id);
  const two = save({ text: 'Turn left', burn: 'no', insert: '' });
  assert.notEqual(two, id);
  assert.equal(desk.list(p, v).length, 2);
  assert.equal(desk.open(p, two).plan.captions.cues[0].end, 3600);
  const file = video();
  assert.throws(() => desk.finish(p, id, 'changed', file));
  store.library.unpin(p, b.versionId);
  assert.throws(() => desk.finish(p, id, take.digest, file), /pin/i);
  assert.equal(store.library.videoSources(p).length, 1);
  store.library.pin(p, b.assetId, b.versionId);
  const result = desk.finish(p, id, take.digest, file);
  assert.equal(result.versionId, file.id);
  assert.equal(desk.finish(p, id, take.digest, video()).versionId, file.id);
  const track = store.content.trailerTrack(p, file.id);
  assert.equal(track.burned, true);
  assert.equal(track.renderId, id);
  assert.match(webVtt(track), /The &lt;bay&gt; &amp; the pier/);
  assert.equal(store.content.trailerTrack(other, file.id), null);
  assert.equal(store.announcements.details(p).draft, undefined);
  assert.throws(() => store.announcements.publicTrailerCaptions(p, file.id));
  store.library.unpin(p, file.id);
  assert.equal(store.content.trailerTrack(p, file.id), null);
  assert.throws(() => desk.finish(p, id, take.digest, video()), /pin/i);
});

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspectMedia } from '../src/inspect-media.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createTrailerPrinter } from '../src/playtest-trailers/print.mjs';

const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const ff = args => promisify(execFile)(process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg', ['-hide_banner', '-v', 'error', ...args],
  { encoding: 'buffer', windowsHide: true, timeout: 30000, maxBuffer: 4 * 1024 * 1024 }).then(r => r.stdout);

import {savedCards} from './fixtures/trailer-cards.mjs';

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'gb-trailer-'));
  const scratchRoot = join(dir, 'work'), storageDirectory = join(dir, 'assets');
  const libraryFiles = createLibraryFiles({ storageDirectory });
  const db = join(dir, 'studio.sqlite');
  const store = openStudio(db);
  t.after(async () => {
    store.close();
    await rm(dir, { recursive: true, force: true });
  });
  const { p, r, root } = seed(store);
  async function generate(filename, signal, type) {
    const path = join(dir, filename);
    await ff(['-f', 'lavfi', '-i', signal, ...(type === 'wav' ? [] : ['-pix_fmt', 'yuv420p', '-threads', '1', '-c:v', 'libx264']), path]);
    return { filename, path };
  }
  const footage = async (name, signal) => libraryFiles.retainFilePair(await generate(name, signal), null, file =>
    store.library.saveGameplayFootage(p, r, file, { inputSha256: file.sha256, durationSeconds: 3 }));
  const a = await footage('water.mp4', 'color=blue:s=320x180:d=3:r=30,drawbox=x=40:y=90:w=40:h=40:t=fill:color=yellow');
  const b = await footage('lamp.mp4', 'color=red:s=120x180:d=3:r=24');
  const c = await libraryFiles.retainFilePair(await generate('call.wav','sine=frequency=772:d=1.5','wav'), null, file =>
    store.library.saveRecording(p, { title: 'Call out', duration: 1.5 }, file));
  const printer = createTrailerPrinter({ libraryFiles, scratchRoot });
  const file = version => join(storageDirectory, version);
  return { db, root, p, r, a, b, c, file, store, printer, libraryFiles, storageDirectory, scratchRoot };
}

test('a real edit uses the chosen picture on exact frames, mixes only requested sound and reopens with its caption receipt',
  { skip: !process.env.GAMEBRAIN_TEST_FFMPEG }, async t => {
    const { p, a, b, c, file, store, printer, scratchRoot, db, storageDirectory } = await fixture(t);
    const v = a.versionId, desk = store.trailers;
    const save = fields => desk.save(p, v, { ...draft, ...fields });
    const print = (id, check = () => {}) => printer(desk, p, id, desk.open(p, id).digest, check);
    const id = save({ insert: b.versionId, from: '0.5', voice: c.versionId });
    const before = await readdir(storageDirectory);
    await assert.rejects(print(save({ sound: 'original' })), /sound/i);
    await assert.rejects(print(save({ insert: b.versionId, from: '2.8' })), /cutaway/i);
    await assert.rejects(print(save({ voice: c.versionId, end: '1.4', text: '' })), /voice/i);
    await assert.rejects(print(id, () => { throw Error('session ended'); }), /session ended/);
    assert.deepEqual(await readdir(storageDirectory), before);
    const started = print(id);
    await assert.rejects(print(id), /progress|busy/i);
    const { versionId } = await started;
    assert.equal((await print(id)).versionId, versionId);
    const path = file(versionId), media = await inspectMedia(path);
    const [video, audio] = media.streams;
    assert.deepEqual([video.width, video.height, video.frameCount, video.frameRate], [720, 1280, 174, '30/1']);
    assert.equal(audio.sampleRate, 48000);
    assert.equal(audio.channels, 2);
    const rgb = await ff(['-i', path, '-an', '-vf', 'crop=20:20:(iw-20)/2:(ih-20)/2,scale=1:1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
    assert.equal(rgb.length, 174 * 3);
    for (let n = 48; n < 108; n++) {
      const red = n >= 63 && n < 78;
      assert.ok(rgb[n * 3 + (red ? 0 : 2)] > 200, 'frame ' + n);
    }
    const pcm = async path => ff(['-i', path, '-vn', '-f', 's16le', '-ac', '1', '-ar', '48000', '-']);
    const samples = await pcm(path);
    function power(time, frequency) {
      let x = 0, y = 0;
      for (let n = 0; n < 4800; n++) {
        const z = samples.readInt16LE(2 * (Math.round(time * 48000) + n));
        x += z * Math.cos(n * frequency * Math.PI / 24000);
        y += z * Math.sin(n * frequency * Math.PI / 24000);
      }
      return Math.hypot(x,y) / 4800;
    }
    assert.ok(power(2, 772) > 500 && power(1, 772) < 80 && power(3.3, 772) < 80);
    assert.ok(power(0.7,73) > 100 && power(4.5,110) > 100);
    const second = openStudio(db);
    try {
      assert.equal(second.trailers.open(p, id).result.sha256, digest(await readFile(path)));
      assert.equal(second.content.trailerTrack(p, versionId).sha256, desk.open(p, id).plan.captions.sha256);
    } finally { second.close(); }
    const silent = await print(save({ sound: 'silent', text: '', format: 'square', framing: 'fill' }));
    assert.ok((await pcm(file(silent.versionId))).every(x => x === 0));
    const feed = await print(save({ sound: 'silent', format: 'feed', framing: 'fit' }));
    const [post] = (await inspectMedia(file(feed.versionId))).streams;
    assert.deepEqual([post.width, post.height, post.frameCount, post.frameRate], [1080, 1350, 174, '30/1']);
    await writeFile(file(v), 'bad');
    await assert.rejects(print(save({ text: 'Try again' })), /source|pinned/i);
    await writeFile(path, 'changed');
    await assert.rejects(print(id));
    assert.deepEqual(await readdir(scratchRoot), []);
  });

import { once } from 'node:events';
import { createStudioServer } from '../src/studio-server.mjs';

test('phone takes a gameplay recording to a private MP4 and a captioned announcement with a separate publish decision',
  { skip: !chrome || !process.env.GAMEBRAIN_TEST_FFMPEG, timeout: 90000 }, async t => {
    const { root, p, r, a, b, c, store, printer, libraryFiles } = await fixture(t);
    const accessKey = randomUUID();
    const server = createStudioServer({ accessKey, store, libraryFiles, trailerPrinter: printer, runner: {} }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(async () => {
      const done = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await done;
    });
    const origin = 'http://127.0.0.1:' + server.address().port;
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    t.after(() => browser.close());
    const ui = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    const errors = [];
    ui.on('pageerror', e => errors.push(e.message));
    ui.setDefaultTimeout(10000);
    const by = name => ui.locator(name);
    const tap = name => ui.getByRole('button', { name, exact: true }).tap();
    const field = name => by('[name="' + name + '"]');
    const newDraft = origin + root + '/playtest-trailers/new/' + a.versionId;
    const fits = async () => assert.ok(await ui.evaluate(() => document.body.scrollWidth <= innerWidth));
    const login = await ui.request.post(origin + '/studio/sign-in', { form: { key: accessKey }, headers: { origin }, maxRedirects: 0 });
    assert.equal(login.status(), 303);
    assert.equal((await fetch(newDraft, { method: 'POST', redirect: 'manual', headers: { origin }, body: new URLSearchParams(draft) })).status, 401);
    assert.equal((await ui.request.post(newDraft, { headers: { origin: 'https://elsewhere.test' }, form: draft })).status(), 403);
    await ui.goto(origin + root + '/revisions/' + r + '/gameplay');
    await by('a[href$="/new/' + a.versionId + '"]').tap();
    await by('[data-strip]').waitFor();
    await fits();
    await ui.waitForFunction(() => document.querySelector('[data-play]')?.readyState >= 1);
    await by('[data-play]').evaluate(v => { v.currentTime = 0.3; });
    await tap('Set start here');
    assert.equal(await field('start').inputValue(), '0.3');
    const cards=savedCards(store,p,13);
    const rows=store.workflowOutputs.trailerChoices(p,cards.first).rows;
    assert.equal(rows.length,13);
    assert.equal(rows[0].id,cards.first);
    assert.doesNotMatch(JSON.stringify(rows),/Private viewer note|Private evidence note/);
    await ui.goto(origin+cards.path);
    await by('a[href$="/new/'+a.versionId+'?cards='+cards.first+'#saved-cards"]').tap();
    await by('[data-try-cards]').waitFor();
    assert.equal(await by('[data-card-package]').inputValue(),cards.first);
    assert.doesNotMatch(await ui.content(),/Private viewer note|Private evidence note/);
    await field('start').fill('0.3');
    await field('hook').fill('Before');
    await by('[data-take=hook]').tap();
    assert.equal(await field('hook').inputValue(),cards.fields.hook);
    assert.equal(await field('format').inputValue(),'portrait');
    await field('title').fill('Mine');
    await by('[data-untry]').tap();
    assert.equal(await field('hook').inputValue(),'Before');
    assert.equal(await field('title').inputValue(),'Mine');
    assert.equal(await field('format').inputValue(),'landscape');
    await by('[data-opening-only]').check();
    await by('[data-take=other]').tap();
    assert.equal(await by('[data-card] strong').innerText(),cards.fields.other);
    assert.equal(await field('format').inputValue(),'landscape');
    await by('[data-opening-only]').uncheck();
    await by('[data-take=hook]').tap();
    assert.equal(await field('start').inputValue(),'0.3');
    await fits();
    await field('format').selectOption('feed');
    const monitor=by('[data-format="feed"]');
    assert.ok(await monitor.evaluate(el=>Math.abs(el.clientWidth/el.clientHeight-0.8)<0.01));
    await field('format').selectOption('portrait');
    await field('hook').fill('Follow the <lantern> & rescue 100%');
    await by('[data-mode=open]').tap();
    assert.match(await by('[data-card] strong').innerText(), /<lantern>/);
    await by('[data-mode=play]').tap();
    await tap('Play range');
    await ui.waitForFunction(() => !document.querySelector('[data-play]').paused);
    await by('[data-play]').evaluate(v => v.pause());
    await ui.getByText('Cut away to a second shot', { exact: true }).tap();
    await field('insert').selectOption(b.versionId);
    await by('[data-insert]').waitFor();
    await ui.getByText('Narration and captions', { exact: true }).tap();
    await field('voice').selectOption(c.versionId);
    await field('text').fill('00:00.000 --> 00:05.000\nRun!');
    await tap('Review trailer plan');
    await by('.pt-error').waitFor();
    assert.equal(await field('voice').inputValue(), c.versionId);
    assert.equal(await field('insert').inputValue(), b.versionId);
    await field('text').fill('Turn <left> & wait');
    await field('burn').selectOption('no');
    await fits();
    await tap('Review trailer plan');
    await by('[data-render] button').waitFor();
    await fits();
    const saved = ui.url();
    const id = saved.split('/').pop();
    const approved=store.trailers.open(p,id).plan;
    assert.equal(approved.cards.hook,'Follow the <lantern> & rescue 100%');
    assert.equal(approved.cards.action,cards.fields.action);
    assert.equal(approved.palette,'coral');
    assert.equal(approved.focus,25);
    assert.doesNotMatch(JSON.stringify(approved),/Private viewer note|Private evidence note/);
    assert.equal((await ui.request.get(saved + '/captions')).status(), 404);
    await ui.getByText('Ask the trailer team', { exact: true }).tap();
    await by('[data-reference-crew]').tap();
    const question = await by('#lc-text').inputValue();
    assert.match(question, /Cutaway and Sequence Planner/);
    assert.doesNotMatch(question, /lantern|left|lamp\.mp4|call\.wav/);
    assert.equal(store.missions.list(p, 3).length, 0);
    await ui.goto(saved);
    await field('confirm').check();
    await tap('Render trailer');
    await by('#watch [aria-label="Finished trailer"]').waitFor({ timeout: 30000 });
    await fits();
    const result = store.trailers.open(p, id).result;
    const mp4 = await ui.request.get(await by('a[download]').first().getAttribute('href').then(href => origin + href));
    assert.equal(digest(await mp4.body()), result.sha256);
    const waitForText = async selector => ui.waitForFunction(sel => document.querySelector(sel + ' track')?.track?.cues?.length === 1, selector);
    await waitForText('#watch');
    assert.equal((await fetch(saved + '/captions', { redirect: 'manual' })).status, 303);
    const publicPath = origin + '/projects/' + p + '/trailer/' + result.version_id + '/captions';
    const opener = by('[data-opening-check]'), screen = by('dialog.opening-check');
    const main = by('#watch video');
    await main.evaluate(v => { v.currentTime = 1.35; });
    await ui.waitForFunction(() => !document.querySelector('#watch video').seeking);
    const mark = await main.evaluate(v => v.currentTime);
    await opener.tap();
    await screen.locator('video').waitFor();
    assert.equal(await screen.locator('video').evaluate(v => v.muted && v.src.endsWith('#t=0,2')), true);
    assert.equal(await screen.locator('track').count(), 1);
    await screen.getByText('What do you expect next?').waitFor({timeout:10000});
    assert.match(await screen.getByRole('status').innerText(), /Muted · 2 s/);
    assert.equal(await screen.evaluate(d => d.scrollWidth <= d.clientWidth), true);
    assert.equal(await main.evaluate(v => v.currentTime), mark);
    await screen.locator('select').selectOption('1');
    await tap('Play with sound');
    assert.equal(await screen.locator('video').evaluate(v => !v.muted && v.src.endsWith('#t=0,1')), true);
    await screen.getByText('What do you expect next?').waitFor({timeout:10000});
    assert.match(await screen.getByRole('status').innerText(), /Sound on · 1 s/);
    await screen.locator('summary').tap();
    const note = screen.locator('textarea');
    assert.match(await note.inputValue(), /9:16/);
    assert.doesNotMatch(await note.inputValue(), /lantern|lamp\.mp4|call\.wav|http|\/studio/i);
    const observation = 'I noticed a hand moving first. Which way is it going?';
    await note.fill(observation);
    await ui.keyboard.press('Escape');
    assert.equal(await screen.count(), 0);
    assert.equal(await opener.evaluate(b => b === document.activeElement), true);
    await opener.tap();
    await tap('Stop playback');
    await screen.locator('summary').tap();
    assert.equal(await note.inputValue(), observation);
    const [team] = await Promise.all([ui.context().waitForEvent('page'), tap('Open team draft in a new tab')]);
    await team.waitForURL(origin + root + '/workspace');
    assert.equal(await team.locator('#ws-intent').inputValue(), observation);
    await team.locator('[data-ws-title]').filter({hasText:'Compare two trailer openings'}).waitFor({timeout:10000});
    await team.close();
    await screen.locator('[data-close]').tap();
    assert.equal(await main.evaluate(v => v.paused && Math.abs(v.currentTime - 1.35) < .001), true);
    assert.equal(store.missions.list(p, 3).length, 0);
    assert.equal((await fetch(publicPath)).status, 404);
    await ui.setViewportSize({width:320,height:670});
    await ui.getByText('Preview in announcement →').tap();
    await waitForText('[aria-label="Incoming trailer"]');
    assert.equal(store.announcements.details(p).draft, undefined);
    await field('pitch').fill('Choose one light to follow.');
    await tap('Save announcement draft');
    await waitForText('[aria-label="Draft trailer"]');
    assert.equal((await fetch(publicPath)).status, 404);
    await tap('Publish announcement');
    await ui.getByLabel('Published announcement link').waitFor();
    const published = await fetch(publicPath);
    assert.equal(published.status, 200);
    const body = await published.text();
    assert.match(body, /00:00:01.600 --> 00:00:04.300/);
    assert.match(body, /Turn &lt;left&gt; &amp; wait/);
    assert.doesNotMatch(body, /low water|call\.wav|lamp\.mp4|Gameplay|private/i);
    store.announcements.withdraw(p, '2');
    assert.equal((await fetch(publicPath)).status, 404);
    assert.deepEqual(errors, []);
  });

test('uploaded game sound follows a nonzero trim through a cutaway and does not enter either title card',
  { skip: !process.env.GAMEBRAIN_TEST_FFMPEG }, async t => {
    const { p, r, b, printer, store, libraryFiles, file, scratchRoot } = await fixture(t);
    const path = join(scratchRoot, '..', 'recording.mp4');
    await ff(['-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=3',
      '-f', 'lavfi', '-i', 'sine=frequency=1100:duration=3', '-af', "volume=enable='lt(t,1)':volume=0",
      '-c:a', 'aac', '-ar', '48000', '-c:v', 'libx264', '-threads', '1', path]);
    const saved = await libraryFiles.retainFilePair({ path, filename: 'play.mp4' }, null, source =>
      store.library.saveGameplayFootage(p, r, source, { inputSha256: source.sha256, durationSeconds: 3 }));
    const id = store.trailers.save(p, saved.versionId, { ...draft, start: '1', end: '3', sound: 'original',
      format: 'landscape', insert: b.versionId, text: '', focus: '70', framing: 'fill' });
    const result = await printer(store.trailers, p, id, store.trailers.open(p, id).digest, () => {});
    const bytes = await ff(['-i', file(result.versionId), '-vn', '-ac', '1', '-ar', '48000', '-f', 's16le', '-']);
    const level = s => {
      let sum = 0;
      for (let j = 0; j < 4800; j++) sum += Math.abs(bytes.readInt16LE(2 * (Math.round(s * 48000) + j)));
      return sum / 4800;
    };
    for (const s of [0.2, 1.3, 3.8, 5.2]) assert.ok(level(s) < 8, 'silent at ' + s);
    for (const s of [1.7, 2.3, 3.3]) assert.ok(level(s) > 1000, 'play at ' + s);
  });
