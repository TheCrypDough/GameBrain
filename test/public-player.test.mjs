import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

test('isolates the published web player hostname and follows exact release availability', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-public-player-'));
  const incoming = join(root, 'incoming');
  const firstFolder = join(incoming, 'first');
  const secondFolder = join(incoming, 'second');
  const player = 'play.gamebrain.test';
  const catalog = 'studio.gamebrain.test';
  const key = 'fixture-public-player-studio-key';
  const browserPath = process.env.GAMEBRAIN_TEST_CHROMIUM;
  const openssl = process.env.GAMEBRAIN_TEST_OPENSSL;
  const webBuilds = createWebBuilds({ sourceDirectory: incoming, storageDirectory: join(root, 'web-builds') });
  const store = openStudio(':memory:');
  let relay, studio, browser;
  t.after(async () => {
    await browser?.close();
    if (relay?.listening) await new Promise(resolve => relay.close(resolve));
    if (studio?.listening) await new Promise(resolve => studio.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  const relayed = [];
  if (browserPath && openssl) {
    const cert = join(root, 'relay.pem');
    const tlsKey = join(root, 'relay-key.pem');
    execFileSync(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-noenc', '-days', '1', '-subj',
      `/CN=${player}`, '-addext', `subjectAltName=DNS:${player},DNS:${catalog}`, '-keyout', tlsKey, '-out', cert],
    { stdio: 'ignore', timeout: 10_000 });
    relay = createHttpsServer({ key: await readFile(tlsKey), cert: await readFile(cert) }, (request, response) => {
      relayed.push({ url: request.url, host: request.headers.host, hasCookie: Boolean(request.headers.cookie) });
      const backend = httpRequest({ host: '127.0.0.1', port: studio.address().port, path: request.url,
        method: request.method, headers: request.headers }, upstream => {
        response.writeHead(upstream.statusCode, upstream.headers);
        upstream.pipe(response);
      });
      backend.on('error', () => response.writeHead(502).end());
      request.pipe(backend);
    }).listen(0, '127.0.0.1');
    await once(relay, 'listening');
  }
  const relayPort = relay?.address().port ?? 4443;
  const publicOrigin = `https://${player}:${relayPort}`;
  const site = `https://${catalog}:${relayPort}`;
  const options = { store, accessKey: key, webBuilds, privateOrigin: site };
  assert.throws(() => createStudioServer({ ...options, publicPlayerOrigin: `https://${catalog}:8443` }), /different hostname/u);
  assert.throws(() => createStudioServer({ ...options, publicPlayerOrigin: `https://${catalog}.` }), /different hostname/u);
  assert.throws(() => createStudioServer({ ...options, publicPlayerOrigin: 'https://localhost:4443' }), /different hostname/u);
  assert.throws(() => createStudioServer({ ...options, publicPlayerOrigin: publicOrigin + '/games' }), /HTTPS origin without a path/u);
  studio = createStudioServer({ ...options, publicPlayerOrigin: publicOrigin }).listen(0, '127.0.0.1');
  await once(studio, 'listening');
  const origin = `http://127.0.0.1:${studio.address().port}`;
  const host = new URL(publicOrigin).host;
  const send = (path, settings = {}) => new Promise((resolve, reject) => {
    const request = httpRequest(origin + path, {
      method: settings.method ?? 'GET', headers: { Host: settings.host ?? new URL(origin).host }
    }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('error', reject);
      response.on('end', () => resolve(new Response(Buffer.concat(chunks), {
        status: response.statusCode, headers: response.headers
      })));
    });
    request.on('error', reject);
    request.end();
  });

  const oldHtml = '<!doctype html><title>Relay build one</title><button id="pulse">Pulse</button><p id="status">Ready</p><script type="module" src="./game.js"></script>';
  const updatedHtml = oldHtml.replace('Relay build one', 'Relay build two');
  const script = "document.querySelector('#pulse').onclick = () => document.querySelector('#status').textContent = 'Signal restored.';";
  await Promise.all([firstFolder, secondFolder].map(path => mkdir(path, { recursive: true })));
  for (const [folder, html] of [[firstFolder, oldHtml], [secondFolder, updatedHtml]]) {
    await writeFile(join(folder, 'index.html'), html);
    await writeFile(join(folder, 'game.js'), script);
  }
  const project = store.createProject({ title: 'Isolated Relay', media: 'game', creator: 'Fixture', description: 'Restore the signal.' });
  async function publish(folder, label) {
    const revision = await webBuilds.attach(folder, build => store.addRevision(project,
      { destination: 'browser', label, notes: 'Verified fixture.' }, null, null, build));
    assert.equal((await send(`/play-assets/${revision}/`, { host })).status, 404);
    store.review(project, revision, { decision: 'accepted', evidence: 'Played in review.', reviewer: 'Fixture' });
    return { revision, release: store.publish(project, revision) };
  }
  const first = await publish('first', '0.1');
  const oldBuild = `/play-assets/${first.release}/`;
  const oldPlay = `/releases/${first.release}/play`;
  const wrapper = await send(oldPlay);
  assert.ok((await wrapper.text()).includes(`src="${publicOrigin}${oldBuild}"`));
  assert.ok(wrapper.headers.get('content-security-policy').includes(`frame-src ${publicOrigin}`));
  const moved = await send(oldBuild + 'game.js?v=1');
  assert.equal(moved.status, 307);
  assert.equal(moved.headers.get('location'), publicOrigin + oldBuild + 'game.js?v=1');
  const hosted = await send(oldBuild, { host });
  assert.equal(await hosted.text(), oldHtml);
  assert.equal(hosted.headers.get('set-cookie'), null);
  assert.equal(hosted.headers.get('cache-control'), 'no-store');
  assert.ok(hosted.headers.get('content-security-policy').includes(
    `frame-ancestors ${origin} http://localhost:${studio.address().port} ${site}`));
  assert.ok(hosted.headers.get('content-security-policy').includes(`script-src ${publicOrigin}${oldBuild}`));
  assert.equal((await send(oldBuild + 'game.js', { method: 'HEAD', host })).status, 200);
  assert.equal((await send(oldBuild, { method: 'POST', host })).status, 405);
  for (const path of ['/', '/studio/sign-in', '/community', oldPlay, '/screen-assets/abcdefghijklmnopqrstuv/']) {
    const response = await send(path, { host });
    assert.equal(response.status, 404);
    assert.equal(await response.text(), 'Player asset not found.');
  }
  assert.equal((await send(oldBuild, { host: 'unconfigured.gamebrain.test' })).status, 400);

  await t.test('plays the saved build over a separate HTTPS relay in Chrome', { skip: !relay }, async () => {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: browserPath, chromiumSandbox: true,
      args: ['--no-proxy-server', `--host-resolver-rules=MAP ${player} 127.0.0.1, MAP ${catalog} 127.0.0.1`] });
    const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 },
      isMobile: true, hasTouch: true });
    const page = await context.newPage();
    await page.goto(site + '/studio/sign-in');
    await page.getByLabel('Studio access key').fill(key);
    await page.getByRole('button', { name: 'Open Studio' }).click();
    await page.waitForURL(site + '/studio');
    assert.ok((await context.cookies(site)).some(cookie => cookie.name === '__Host-gb_studio'));
    await page.goto(site + `/studio/projects/${project}/revisions/${first.revision}/play`);
    const privateFrame = await page.locator('iframe.web-player').getAttribute('src');
    assert.match(privateFrame, /^\/screen-assets\//u);
    assert.equal((await send(privateFrame, { host })).status, 404);
    await page.goto(site + oldPlay);
    const game = page.frameLocator('iframe.web-player');
    await game.getByRole('button', { name: 'Pulse' }).tap();
    assert.equal(await game.locator('#status').textContent(), 'Signal restored.');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    const playRequests = relayed.filter(request => request.host === host);
    assert.ok(playRequests.some(request => request.url === oldBuild));
    assert.ok(playRequests.some(request => request.url === oldBuild + 'game.js'));
    assert.ok(playRequests.every(request => !request.hasCookie));
    await browser.close();
    browser = undefined;
  });

  const current = await publish('second', '0.2');
  assert.equal(await (await send(oldBuild, { host })).text(), oldHtml);
  assert.equal(await (await send(`/play-assets/${current.release}/`, { host })).text(), updatedHtml);
  const member = await store.community.register({ handle: 'fixture-player', password: 'Fixture test password' }, origin);
  const reporter = store.community.viewer(origin, member.split(';')[0]);
  store.moderation.fileReport(first.release, reporter.id, { category: 'rights', details: 'Review this fixture release.' });
  const [report] = store.moderation.dashboard().pending.rows;
  store.moderation.decide(report.id, { action: 'hold', note: 'Hold the old build for review.' });
  assert.equal((await send(oldBuild, { host })).status, 404);
  assert.equal((await send(oldBuild)).status, 404);
  const [hold] = store.moderation.dashboard().holds.rows;
  store.moderation.restore(first.revision, { heldBy: hold.id, note: 'Approved for players.' });
  assert.equal((await send(oldBuild, { host })).status, 200);
  store.withdraw(project, current.release);
  assert.equal((await send(oldBuild, { host, method: 'HEAD' })).status, 404);
  assert.equal((await send(`/play-assets/${current.release}/`, { host })).status, 404);
});
