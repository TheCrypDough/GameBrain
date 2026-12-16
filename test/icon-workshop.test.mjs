import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { fromBuffer } from 'yauzl';
import { checkedIconOptions, iconAdvice, iconCrew } from '../src/icon-crew.mjs';
import { iconSize, iconSizes, iconStyles, palettes, renderIcon, symbols } from '../src/icon-workshop.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createLmStudioModel } from '../src/lm-studio-model.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOpenBotTextBackend } from '../src/openbot-text-backend.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const model = process.env.GAMEBRAIN_TEST_ICON_LM_STUDIO;
const sample = { symbol: 'case', palette: 'brass', style: 'detail' };

test('each icon is distinct at 16 px and leaves a clear border on every side', () => {
  const seen = new Set();
  for (const symbol of Object.keys(symbols)) {
    for (const palette of Object.keys(palettes)) {
      for (const style of Object.keys(iconStyles)) {
        const { measurement, pixelHash } = renderIcon({ symbol, palette, style }, 16);
        assert.equal(seen.has(pixelHash), false);
        seen.add(pixelHash);
        const { edge, partial, transparent, opaque, highlights } = measurement;
        assert.ok(edge > 0 && transparent > 0 && partial > 0 && opaque > 0, symbol);
        assert.equal(opaque + partial + transparent, 256);
        assert.equal(highlights > 0, style === 'detail', symbol);
      }
    }
  }
  assert.equal(seen.size, 144);
  for (const invalid of ['16.0', '999', '01', 'constructor', '2048']) assert.throws(() => iconSize(invalid));
  assert.throws(() => renderIcon({ ...sample, palette: '__proto__' }, 32));
  assert.throws(() => renderIcon(sample, 4096));
});

test('HUD can vary one feature, the lead chooses from real proposals, and invented evidence fails', () => {
  const size = 32;
  const artist = iconAdvice('icon-artist', { size });
  assert.throws(() => artist.read('{"symbol":"key","palette":"glass","style":"detail"}'));
  const a = artist.read(JSON.stringify(sample)).data.iconProposal;
  const options = checkedIconOptions([a], size);
  const hud = iconAdvice('menu-and-hud-specialist', { size, options });
  assert.throws(() => hud.read('{"change":"brass"}'));
  assert.throws(() => hud.read('{"change":"detail","claim":"I saw the menu."}'));
  const b = hud.read('{"change":"tide"}').data.iconProposal;
  assert.throws(() => checkedIconOptions([a, a], size));
  assert.throws(() => checkedIconOptions([a, { ...b, pixelHash: a.pixelHash }], size));
  assert.throws(() => checkedIconOptions([a, b], 16));
  assert.throws(() => checkedIconOptions([{ ...a, measurement: { ...a.measurement, edge: -1 } }], size));
  const c = artist.read(JSON.stringify({ ...sample, symbol: 'speech' })).data.iconProposal;
  assert.throws(() => checkedIconOptions([a, c], size));
  const lead = iconAdvice('art-assets-lead', { size, options: checkedIconOptions([a, b], size) });
  assert.throws(() => lead.read('{"pick":"C","check":"edges"}'));
  assert.throws(() => checkedIconOptions([a, b, { pick: 'constructor', check: 'edges' }], size));
  assert.throws(() => checkedIconOptions([a, b, { pick: 'A', check: 'edges', approve: true }], size));
  assert.match(lead.read('{"pick":"B","check":"edges"}').answer, /dark one/u);
});

async function checkArchive(bytes, page) {
  const zip = await promisify(fromBuffer)(bytes, { lazyEntries: true });
  assert.equal(zip.entryCount, 98);
  const files = new Map();
  for (let i = 0; i < zip.entryCount; i++) {
    const next = once(zip, 'entry');
    zip.readEntry();
    const [entry] = await next;
    assert.ok(!files.has(entry.fileName));
    const stream = await promisify(zip.openReadStream.bind(zip))(entry);
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    files.set(entry.fileName, Buffer.concat(chunks));
  }
  zip.close();
  assert.match(files.get('README.txt').toString(), /straight alpha/u);
  const index = JSON.parse(files.get('icons.json').toString());
  assert.equal(index.files.length, 96);
  assert.equal(new Set(index.files.map(f => f.path)).size, 96);
  for (const row of index.files) {
    const content = files.get(row.path);
    assert.equal(row.path, row.size + '/' + row.symbol + '.png');
    assert.equal(createHash('sha256').update(content).digest('hex'), row.sha256);
    assert.ok(row.edge >= 1);
    if (!page) continue;
    const result = await page.evaluate(async encoded => {
      const png = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
      const image = await createImageBitmap(new Blob([png], { type: 'image/png' }));
      const { width, height } = image;
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      image.close();
      const sample = ctx.getImageData(0, 0, width, height).data;
      let opaque = 0, partial = 0, transparent = 0, edge = width;
      for (let i = 0; i < width * height; i++) {
        const alpha = sample[4 * i + 3];
        if (!alpha) { transparent++; continue; }
        if (alpha < 255) partial++;
        else opaque++;
        const x = i % width, y = Math.floor(i / width);
        edge = Math.min(edge, x, y, width - 1 - x, height - 1 - y);
      }
      return [width, height, opaque, partial, transparent, edge];
    }, content.toString('base64'));
    assert.deepEqual(result, [row.size, row.size, row.opaque, row.partial, row.transparent, row.edge]);
  }
  return index;
}

test('private icon crew and downloads work with scoped approval, YOLO and the project Library',
  { timeout: model ? 640000 : 90000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-icon-'));
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory: join(root, 'library') });
  const packets = [];
  const live = model && createOpenBotTextBackend({ scratchRoot: join(root, 'text'),
    executable: process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE,
    backend: createLmStudioModel({ model, address: process.env.GAMEBRAIN_LM_STUDIO_ORIGIN }) });
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, backend: {
    provider: live?.provider ?? 'ollama', model: live?.model ?? 'fixture-icons',
    async installedDigest() { return live ? live.installedDigest() : 'a'.repeat(64); },
    async complete(request) {
      packets.push(JSON.parse(request.messages[1].content));
      assert.match(request.messages[0].content, /cannot see the icon/u);
      if (live) return live.complete(request);
      const choice = request.format.required.includes('symbol') ? sample
        : request.format.required.includes('change') ? { change: 'detail' } : { pick: 'B', check: 'meaning' };
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(choice) } };
    }
  } });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, localText });
  const accessKey = randomUUID();
  const server = createStudioServer({ store, runner, accessKey, libraryFiles });
  let clock = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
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
  let cookie = '';
  const send = (path, fields) => fetch(origin + path, {
    method: fields ? 'POST' : 'GET', redirect: 'manual', body: fields && new URLSearchParams(fields), headers: { Origin: origin, Cookie: cookie }
  });
  const post = async (path, fields) => {
    const response = await send(path, fields);
    assert.equal(response.status, 303, (await response.text()).slice(-600));
    return response.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Last Train', media: 'film', creator: 'Studio', description: 'A station at closing time.' });
  const base = '/studio/projects/' + project;
  const scope = mode => store.missions.saveScope(project, { mode, workspace: root,
    agentIds: [specialistConsultant.id], actions: ['plan'] });
  const finish = async (path, draft = true) => {
    const details = () => store.missions.details(project, path.split('/').at(-1));
    if (draft) {
      assert.equal(await worker.tick(), false);
      await post(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
    }
    for (let i = 0; i < 2 * details().tasks.length; i++) {
      assert.ok(await worker.tick(), JSON.stringify(details().tasks.map(task => task.answer)));
      await runner.stop();
      clock += 4000;
    }
    for (const task of details().tasks) assert.equal(task.run_state, 'completed', task.answer);
    return details();
  };
  const workshop = base + '/art-direction/icons';
  const other = store.createProject({ title: 'Station game', media: 'game', creator: 'Studio', description: 'Collect tickets.' });
  const forGame = workshop.replace(project, other);
  assert.equal((await fetch(origin + workshop + '/image?' + new URLSearchParams({ ...sample, size: '64' }))).status, 401);
  for (const path of [base + '/team/icon-artist', base + '/team/menu-and-hud-specialist', base + '/art-direction', base + '/content']) {
    assert.ok((await (await send(path)).text()).includes(workshop), path);
  }
  assert.match(await (await send(forGame)).text(), /Connect local specialists/u);
  assert.equal((await send(workshop + '?symbol=__proto__')).status, 400);
  const ask = { intent: 'ask', requestId: randomUUID(), size: '24',
    goal: 'A brass suitcase to open the inventory. Private note <Keep me>.' };
  assert.equal((await send(workshop, ask)).status, 409);
  ask.scopeId = scope('mission');
  assert.equal((await send(workshop, { ...ask, size: '512' })).status, 400);
  const path = await post(workshop, ask);
  assert.equal(await post(workshop, ask), path);
  assert.equal((await send(workshop, { ...ask, size: '32' })).status, 409);
  const mid = path.split('/').at(-1);
  const draft = store.missions.details(project, mid);
  assert.deepEqual(draft.tasks.map(task => task.specialist), iconCrew.map(([name]) => name));
  assert.equal((await send(path + '/tasks/' + draft.tasks[1].id + '/remove', {})).status, 409);
  assert.equal((await send(forGame + '?mission=' + mid)).status, 404);
  const completed = await finish(path);
  if (model) t.diagnostic(completed.tasks.map(row => row.answer).join(' '));
  const pagePath = workshop + '?mission=' + mid;
  assert.ok((await (await send(path)).text()).includes(pagePath));
  const results = store.missions.iconDiscussion(project, mid);
  const { A, B } = results.options;
  assert.deepEqual(packets[0].comparison.options, {});
  assert.deepEqual(packets[1].comparison.options, { A });
  assert.equal(packets[1].priorHandoff, results.replies[0].answer);
  assert.deepEqual(packets[2].comparison.options, { A, B });
  assert.deepEqual(packets[2].specialistReports.map(r => r.report), results.replies.slice(0, 2).map(r => r.answer));
  assert.equal(A.design.symbol, B.design.symbol);
  assert.notEqual(A.pixelHash, B.pixelHash);
  assert.ok(['A', 'B'].includes(results.recommendation.pick));
  assert.match(await (await send(pagePath)).text(), /&lt;Keep me&gt;/u);
  assert.equal((await send(pagePath + '&take=C')).status, 409);
  assert.deepEqual(store.library.projectAssets(project), []);
  const imagePath = workshop + '/image?' + new URLSearchParams({ ...sample, size: '64', download: '1' });
  const output = await send(imagePath);
  assert.match(output.headers.get('content-disposition'), /case-brass-detail-64\.png/u);
  const source = renderIcon(sample, 64);
  assert.deepEqual(Buffer.from(await output.arrayBuffer()), source.bytes);
  const pin = { intent: 'pin', ...sample, size: '64', fingerprint: source.pixelHash };
  assert.equal((await send(workshop, { ...pin, style: 'bold' })).status, 409);
  assert.equal((await send(workshop, { ...pin, size: '9999' })).status, 400);
  const [art, repeat] = await Promise.all([post(workshop, pin), post(workshop, pin)]);
  assert.equal(art, repeat);
  assert.deepEqual(await readdir(join(root, 'library')), [art.split('/').at(-1)]);
  const saved = store.artDirection.pinnedImage(project, art.split('/').at(-1));
  assert.equal(saved.sha256, source.sha256);
  assert.equal(saved.preview, 'image/png');
  assert.equal(saved.decision, null);
  assert.deepEqual(await libraryFiles.readImage(saved), source.bytes);
  assert.deepEqual(store.library.projectAssets(other), []);
  const auto = scope('yolo');
  assert.equal((await send(workshop, { ...ask, requestId: randomUUID() })).status, 409);
  await finish(await post(workshop, { ...ask, scopeId: auto, requestId: randomUUID(), size: '16', goal: 'Dialogue choice' }), false);
  assert.equal(store.missions.iconMissions(project).length, 2);
  let page;
  let bytes;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + pagePath);
    assert.equal(await page.locator('.icon-pair a').count(), 2);
    const requested = page.getByLabel('What should this icon tell people?');
    const original = await requested.inputValue();
    const practice = page.locator('.icon-test');
    const details = page.locator('[data-icon-start]');
    await details.click();
    assert.equal(await practice.isVisible(), true);
    assert.equal(await practice.locator('[data-answer]').count(), 4);
    assert.equal(await practice.locator('[data-icon-next]').isVisible(), false);
    await page.getByRole('button', { name: 'Switch to light' }).click();
    const target = await practice.getAttribute('data-target');
    await practice.locator('[data-answer]:not([data-answer="' + target + '"])').first().click();
    assert.match(await practice.getByRole('status').innerText(), /You chose/u);
    assert.equal(await requested.inputValue(), original);
    await practice.getByRole('button', { name: 'Try again' }).click();
    await practice.locator('[data-answer="' + target + '"]').click();
    assert.match(await practice.getByRole('status').innerText(), /You found it/u);
    await practice.getByRole('button', { name: 'Add to brief' }).click();
    assert.equal(await practice.isVisible(), false);
    assert.ok((await requested.inputValue()).startsWith(original));
    assert.match(await requested.inputValue(), /24 px on light/u);
    assert.equal(store.missions.iconMissions(project).length, 2);
    const revised = await requested.inputValue();
    const previewRequests = [];
    page.on('request', request => {
      if (request.resourceType() === 'fetch') previewRequests.push(request);
    });
    for (const letter of ['A', 'B']) {
      await page.locator('.icon-pair a').filter({ hasText: letter + ' ·' }).click();
      await page.waitForURL('**&take=' + letter);
      assert.ok((await page.locator('.icon-current > h2').innerText()).startsWith(letter + ' ·'));
      assert.equal(await requested.inputValue(), revised);
    }
    await page.locator('.icon-symbols a', { hasText: 'Camera' }).click();
    await page.waitForFunction(() => document.querySelector('.icon-current > h2').textContent.startsWith('Camera'));
    assert.equal(await requested.inputValue(), revised);
    await page.goBack();
    await page.waitForFunction(() => document.querySelector('.icon-current > h2').textContent.startsWith('B ·'));
    assert.equal(await requested.inputValue(), revised);
    assert.equal(previewRequests.length, 4);
    // Return to B before a slow Back response for A can replace it.
    const held = Promise.withResolvers();
    const intercept = '**&take=A';
    await page.route(intercept, route => held.resolve(route));
    await page.goBack();
    const pending = await held.promise;
    await page.goForward();
    await page.waitForURL('**&take=B');
    await pending.continue();
    await page.unroute(intercept);
    await page.waitForSelector('.icon-workshop[aria-busy]', { state: 'detached' });
    assert.ok((await page.locator('.icon-current > h2').innerText()).startsWith('B ·'));
    assert.equal(await requested.inputValue(), revised);
    for (const r of previewRequests) {
      assert.doesNotMatch(decodeURIComponent(r.url()), /Private|24 px|suitcase/iu);
      assert.equal(r.postData(), null);
    }
    await page.waitForFunction(() => [...document.images].every(img => img.naturalWidth > 0));
    for (const width of [1280, 375, 320]) {
      await page.setViewportSize({ width, height: 812 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.ok(await page.evaluate(() => [...document.images].every(i => i.complete && i.naturalWidth === Number(i.getAttribute('width')))));
    }
    await page.goto(origin + workshop);
    const trigger = async title => {
      const pending = page.waitForEvent('download');
      await page.getByRole('button', { name: title, exact: true }).click();
      return pending;
    };
    const download = await trigger('Download PNG');
    assert.deepEqual(await readFile(await download.path()), source.bytes);
    const bundle = await trigger('Download all 12 symbols');
    assert.equal(bundle.suggestedFilename(), 'gamebrain-brass-detail-icons.zip');
    bytes = await readFile(await bundle.path());
    await page.getByRole('button', { name: 'Pin to Library' }).click();
    assert.equal(new URL(page.url()).pathname, art);
    assert.equal(await page.locator('h1').textContent(), 'Suitcase icon');
  } else {
    const download = await send(workshop, { ...pin, intent: 'kit' });
    assert.equal(download.status, 200);
    bytes = Buffer.from(await download.arrayBuffer());
  }
  const index = await checkArchive(bytes, page);
  assert.deepEqual(index.sizes, iconSizes);
  assert.doesNotMatch(bytes.toString('latin1'), /Last Train|Private note|Keep me|studio\.sqlite|\/studio\/projects\//u);
});
