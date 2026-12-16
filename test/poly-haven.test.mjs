import assert from 'node:assert/strict';
import { exec } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { crc32, deflateSync } from 'node:zlib';
import { browserBuildSpecialist, createBrowserBuildRunner } from '../src/browser-build-runner.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createPolyHaven, stationMaterial } from '../src/poly-haven.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

const hash = (bytes, algorithm = 'sha256') => createHash(algorithm).update(bytes).digest('hex');
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const id = 'concrete_floor_01';
const cdn = 'https://dl.polyhaven.org/file/ph-assets/Textures/png/1k/' + id + '/';
const preview = 'https://cdn.polyhaven.com/asset_img/thumbs/' + id + '.png?width=256&height=256&format=webp&v=a8123741';

function texture(value, height = 1024) {
  const chunk = (type, data) => {
    const bytes = Buffer.alloc(data.length + 12);
    bytes.writeUInt32BE(data.length);
    bytes.write(type, 4);
    data.copy(bytes, 8);
    bytes.writeUInt32BE(crc32(bytes.subarray(4, -4)), bytes.length - 4);
    return bytes;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1024);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  const pixels = Buffer.alloc(1025 * height, value);
  for (let i = 0; i < height; i++) pixels[i * 1025] = 0;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0))]);
}

function provider() {
  const calls = [];
  const maps = {};
  const buffers = new Map();
  const asset = { type: 1, name: 'Concrete Floor 01', tags: ['privatequery', 'rough'], authors: { 'Original fixture': 'All' },
    dimensions: [2000, 2000], thumbnail_url: preview, img_version: 'a8123741' };
  function set(key, suffix, bytes) {
    const url = cdn + id + '_' + suffix + '_1k.png';
    maps[key] = { '1k': { png: { size: bytes.length, url, md5: hash(bytes, 'md5') } } };
    buffers.set(url, bytes);
  }
  set('Diffuse', 'diff', texture(90));
  set('Rough', 'rough', texture(150));
  set('nor_gl', 'nor_gl', texture(192));
  async function request(url, options) {
    calls.push({ url, options });
    if (url === 'https://api.polyhaven.com/assets?t=textures') {
      return Response.json({ clay_floor_001: { type: 1, name: 'Clay Floor 001', tags: ['concrete'] },
        [id]: asset, other: { type: 2 }, '../private': asset });
    }
    if (url === 'https://api.polyhaven.com/files/' + id) return Response.json(maps);
    if (url === preview) {
      return new Response(Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64'),
        { headers: { 'content-type': 'image/webp' } });
    }
    const bytes = buffers.get(url);
    if (!bytes) throw new Error('Unexpected endpoint');
    return new Response(bytes, { headers: { 'content-type': 'image/png' } });
  }
  return { calls, asset, maps, set, buffers, request };
}

test('the scout searches locally and never follows unreviewed media hosts', async () => {
  const fake = provider();
  const scout = createPolyHaven(fake);
  await assert.rejects(scout.inspect('../private'), /Select a texture/u);
  await assert.rejects(scout.thumbnail(id), /unavailable/u);
  assert.equal(fake.calls.length, 0);
  const results = await Promise.all([scout.search('privatequery'), scout.search('concrete floor')]);
  assert.equal(results[0].total, 1);
  assert.equal(results[1].total, 2);
  assert.equal((await scout.search(id)).items[0].id, id);
  assert.equal(fake.calls.length, 1);
  const plan = await scout.inspect(id);
  fake.maps.Diffuse['1k'].png.url = 'https://unlisted.example/from-project.png';
  await assert.rejects(scout.download(id, plan.digest, ['Diffuse']), /changed/u);
  await assert.rejects(scout.download(id, plan.digest, ['Rough', 'Rough']), /distinct/u);
  assert.equal(fake.calls.some(call => !call.url.startsWith('https://api.polyhaven.com/')), false);
  fake.asset.thumbnail_url = 'https://unlisted.example/image.webp';
  const other = createPolyHaven(fake);
  await other.search('');
  await assert.rejects(other.thumbnail(id), /unavailable/u);
  for (const { url, options } of fake.calls) {
    assert.doesNotMatch(url + JSON.stringify(options), /privatequery|unlisted|private-folder/u);
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    assert.match(options.headers['User-Agent'], /GameBrain/u);
    assert.deepEqual(Object.keys(options.headers).sort(), ['Accept', 'User-Agent']);
  }
});

test('the selected set rejects a bad PNG, wrong dimensions, stale hashes and swapped downloads', async () => {
  const fake = provider();
  const scout = createPolyHaven(fake);
  const check = async () => {
    const { digest } = await scout.inspect(id);
    await assert.rejects(scout.download(id, digest, ['Diffuse', 'Rough']), /did not match|could not supply/u);
  };
  const bytes = texture(150);
  bytes[47] ^= 1;
  fake.set('Rough', 'rough', bytes);
  await check();
  fake.set('Rough', 'rough', texture(120, 512));
  await check();
  fake.maps.Rough['1k'].png.md5 = 'a'.repeat(32);
  await check();
  fake.buffers.set(fake.maps.Rough['1k'].png.url, Buffer.alloc(31000));
  await check();
  const wrong = createPolyHaven({ request: async () => new Response('[]', { headers: { 'content-type': 'text/html' } }) });
  await assert.rejects(wrong.search('anything'), /could not supply/u);
});

test('station presets skip ambiguous or unrelated versions', () => {
  const source = 'https://polyhaven.com/a/' + id;
  const color = { source, filename: id + '_diff_1k.png', id: 'color' };
  const rough = { source, filename: id + '_rough_1k.png', id: 'rough' };
  const wrong = { filename: id + '_nor_gl_1k.png', source: 'https://polyhaven.com/a/other', id: 'normal' };
  assert.deepEqual(stationMaterial([color, rough, wrong, { ...rough, id: 'rough2' }], color.id),
    [{ version: 'color', path: 'station/color.png' }]);
  assert.throws(() => stationMaterial([color], wrong.id), /base color/u);
});

test('old pins stay addressable and a second revision off the shelf prevents accidental matching', t => {
  const store = openStudio(':memory:');
  t.after(() => store.close());
  const project = store.createProject({ title: 'Station', media: 'game', creator: 'Studio', description: 'Tin roof.' });
  function pin(key, material, suffix) {
    const asset = { name: material, source: 'https://polyhaven.com/a/' + material, credit: 'Original fixture' };
    const snapshot = { id: key, filename: material + '_' + suffix + '_1k.png', sha256: hash(key),
      preview: 'image/png', kind: 'image', size: 123 };
    store.library.saveMaterialMaps(project, { asset, files: [{ title: suffix, space: 'Data' }] }, [snapshot], new Set());
  }
  pin('color', id, 'diff');
  pin('old', id, 'rough');
  for (let i = 0; i < 48; i++) pin('pin-' + i, 'other_' + i, 'diff');
  pin('new', id, 'rough');
  assert.equal(store.library.materialMaps(project).some(v => v.id === 'color'), false);
  assert.equal(store.library.materialMaps(project, { focus: 'color' })[0].id, 'color');
  const matches = store.library.materialMaps(project, { focus: 'color', companions: true });
  assert.equal(matches.length, 3);
  assert.deepEqual(stationMaterial(matches, 'color'), [{ version: 'color', path: 'station/color.png' }]);
});

for (const live of [false, true]) {
  test((live ? 'public catalog' : 'synthetic catalog') + ' imports only chosen Poly Haven maps into the right project',
    { skip: live && process.env.GAMEBRAIN_TEST_POLYHAVEN !== '1', timeout: 105000 }, async t => {
    const root = await mkdtemp(join(tmpdir(), 'gamebrain-material-'));
    const db = join(root, 'studio.sqlite');
    let store = openStudio(db);
    const storageDirectory = join(root, 'library');
    const libraryFiles = createLibraryFiles({ storageDirectory });
    const fake = provider();
    const polyHaven = createPolyHaven(live ? {} : fake);
    const accessKey = 'gamebrain-fixture-material-test';
    const play = chrome && process.env.GAMEBRAIN_TEST_VITE === '1';
    const studioState = join(root, 'browser-snapshots');
    if (play) await mkdir(studioState);
    const webBuilds = play ? createWebBuilds({ storageDirectory: studioState }) : undefined;
    const browserBuild = play ? createBrowserBuildRunner({ jobs: store.browserBuildJobs, studioState, libraryFiles,
      scratchRoot: join(root, 'browser-work'), webBuilds, loadAsset: store.library.browserAsset }) : undefined;
    const runner = createProductionRunner({ browserBuild, openBot: { listAgents: async () => [] } });
    const server = createStudioServer({ store, accessKey, libraryFiles, polyHaven, runner, webBuilds });
    let browser;
    t.after(async () => {
      await browser?.close();
      await runner.stop();
      if (server.listening) await new Promise(resolve => server.close(resolve));
      store.close();
      await rm(root, { recursive: true, force: true });
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    let cookie;
    const send = (path, fields, anonymous = false) => fetch(origin + path, { method: fields ? 'POST' : 'GET',
      redirect: 'manual', body: fields && new URLSearchParams(fields), headers: { Cookie: anonymous ? '' : cookie, Origin: origin } });
    cookie = (await send('/studio/sign-in', { key: accessKey }, true)).headers.get('set-cookie').split(';')[0];
    const create = media => store.createProject({ title: 'Last Train', media, creator: 'Studio', description: 'A forgotten suitcase.' });
    const project = create('game'), other = create('film');
    const base = '/studio/projects/' + project;
    const path = base + '/content/materials';
    const query = live ? 'concrete_floor_01' : 'privatequery';
    assert.equal((await send(path + '/search', { query, page: '1' }, true)).status, 401);
    assert.equal((await send(path + '/preview/' + id, undefined, true)).status, 401);
    assert.match(await (await send(path)).text(), /Search Poly Haven/u);
    assert.match(await (await send(base + '/team/free-asset-scout')).text(), /content\/materials/u);
    assert.equal(fake.calls.length, 0);
    let digest;
    if (chrome) {
      const { chromium } = await import('playwright-core');
      browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
      const phone = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await phone.addCookies([{ name, value, url: origin }]);
      const page = await phone.newPage();
      page.setDefaultTimeout(28000);
      const fit = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.goto(origin + path);
      await page.getByLabel('Find textures').fill(query);
      await page.getByRole('button', { name: 'Search Poly Haven' }).click();
      const choose = page.getByRole('button', { name: 'Review maps for Concrete Floor 01', exact: true });
      await choose.waitFor();
      await page.locator('.material-shelf li').first().locator('img').evaluate(img => img.decode());
      await fit();
      await choose.click();
      await page.getByRole('heading', { name: 'Concrete Floor 01' }).waitFor();
      await page.locator('#choose img').evaluate(img => img.decode());
      await fit();
      digest = await page.locator('input[name="digest"]').inputValue();
      await page.getByLabel('Roughness', { exact: false }).first().check();
      await page.getByRole('button', { name: 'Pin selected maps to Library' }).click();
      await page.getByRole('link', { name: 'Download PNG' }).first().waitFor();
      await fit();
      assert.match(page.url(), /#map-/u);
      if (play) {
        const workspace = join(root, 'weather-signal');
        await cp(new URL('../fixtures/three/weather-signal/', import.meta.url), workspace, {
          recursive: true, filter: file => !/(?:^|[/\\])(?:node_modules|dist)$/u.test(file)
        });
        await promisify(exec)('npm ci --ignore-scripts --no-audit --no-fund', { cwd: workspace, timeout: 60000 });
        store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [browserBuildSpecialist.id], actions: ['build'] });
        await page.getByRole('link', { name: 'Try on Weather Signal' }).click();
        const paths = page.getByLabel('Path inside gamebrain-assets');
        assert.equal(await paths.nth(0).inputValue(), 'station/color.png');
        assert.equal(await paths.nth(1).inputValue(), 'station/roughness.png');
        await page.getByRole('button', { name: 'Add another asset' }).click();
        assert.equal(await paths.nth(2).getAttribute('name'), 'path-2');
        await page.getByRole('button', { name: 'Remove this asset' }).last().click();
        await page.getByRole('button', { name: 'Draft browser build' }).click();
        await page.waitForURL(/\/missions\/[0-9a-f-]{36}$/u);
        const mission = new URL(page.url()).pathname;
        const details = () => store.missions.details(project, mission.split('/').at(-1));
        const review = await send(mission + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
        assert.equal(review.status, 303);
        let now = Date.now();
        const worker = createMissionWorker({ missions: store.missions, runner, clock: () => now });
        assert.equal(await worker.tick(), true);
        await runner.stop();
        now += 4000;
        assert.equal(await worker.tick(), true);
        const [task] = details().tasks;
        assert.equal(task.run_state, 'completed', task.answer);
        assert.equal((await send(base + '/revisions', { label: 'Platform material', destination: 'browser',
          notes: 'A material preview', browserBuildId: task.delivery_id })).status, 303);
        const [revision] = store.projectDetails(project).revisions;
        await page.goto(origin + base + '/revisions/' + revision.id + '/play');
        const screen = page.frameLocator('iframe');
        await screen.locator('#scene[data-surface="loaded"]').waitFor({ timeout: 12000 });
        await screen.locator('#frequency').selectOption('7');
        for (let i = 0; i < 3; i++) await screen.locator('#pulse').tap();
        await screen.getByText('Signal restored.', { exact: true }).waitFor();
        assert.equal(store.catalog().length, 0);
        t.diagnostic('Three.js applied both PNGs and the station returned to service in a private build.');
      }
    } else {
      const listing = await (await send(path + '/search', { query, page: '1' })).text();
      assert.match(listing, /Concrete Floor 01/u);
      const detail = await (await send(path + '/inspect', { id })).text();
      digest = /name="digest" value="([a-f0-9]{64})"/u.exec(detail)[1];
      assert.equal((await send(path + '/import', { id, digest, 'map-Diffuse': 'yes', 'map-Rough': 'yes' })).status, 303);
    }
    const maps = store.library.materialMaps(project);
    assert.equal(maps.length, 2);
    assert.equal(store.library.materialMaps(other).length, 0);
    assert.equal((await readdir(storageDirectory)).length, 2);
    for (const map of maps) {
      assert.match(map.filename, /_(diff|rough)_1k\.png$/u);
      assert.equal(map.source, 'https://polyhaven.com/a/' + id);
      assert.match(map.rights, /CC0/u);
      assert.equal(map.tool, 'Poly Haven');
      const link = '/studio/library/assets/' + map.asset_id + '/versions/' + map.id + '/download';
      assert.equal((await send(link, undefined, true)).status, 401);
      assert.equal(hash(Buffer.from(await (await send(link)).arrayBuffer())), map.sha256);
      t.diagnostic(`${map.filename} · ${map.credit} · ${map.size} bytes · ${map.sha256}`);
    }
    if (!live) {
      const fields = { id, digest, 'map-Diffuse': 'yes', 'map-Rough': 'yes' };
      assert.equal((await send(path + '/import', fields)).status, 303);
      assert.deepEqual(store.library.materialMaps(project), maps);
      assert.equal((await readdir(storageDirectory)).length, 2);
      const before = fake.maps.Rough['1k'].png.md5;
      fake.maps.Rough['1k'].png.md5 = '0'.repeat(32);
      assert.equal((await send(path + '/import', fields)).status, 409);
      fake.maps.Rough['1k'].png.md5 = before;
      const fail = await polyHaven.download(id, digest, ['nor_gl']);
      await assert.rejects(libraryFiles.retainMaterialMaps(fail.files, () => { throw new Error('Aborted transaction'); }), /Aborted/u);
      assert.equal((await readdir(storageDirectory)).length, 2);
      const otherPath = path.replace(project, other);
      await writeFile(join(storageDirectory, maps[0].id), Buffer.alloc(maps[0].size));
      assert.equal((await send(otherPath + '/import', fields)).status, 409);
      assert.equal(store.library.materialMaps(other).length, 0);
    }
    await new Promise(resolve => server.close(resolve));
    store.close();
    store = openStudio(db);
    assert.deepEqual(store.library.materialMaps(project), maps);
  });
}
