import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, request as upstreamRequest } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { desktopId, unit } from '../ops/omarchy/desktop-runtime.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('Studio starts with a private key file and restores service-managed project state', async () => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-service-test-'));
  const credential = join(root, 'studio.key');
  const runtime = join(root, 'runtime');
  const key = 'fixture-for-service-key-file';
  const inheritedKey = 'fixture-inherited-studio-key';
  let child;
  let output = '';
  async function stop() {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, 'exit');
    child.kill();
    await exited;
  }
  async function start() {
    const env = { ...process.env, GAMEBRAIN_PORT: '0', STATE_DIRECTORY: join(root, 'persistent'),
      GAMEBRAIN_STUDIO_KEY: inheritedKey, GAMEBRAIN_STUDIO_KEY_FILE: credential, GAMEBRAIN_DESKTOP_RUNTIME: runtime };
    delete env.GAMEBRAIN_DATA_DIR;
    child = spawn(process.execPath, [fileURLToPath(new URL('../src/studio-server.mjs', import.meta.url))], {
      cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 15_000
    });
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    const lines = createInterface({ input: child.stdout });
    for await (const line of lines) {
      const startup = /^GameBrain is running at (http:\/\/127\.0\.0\.1:\d+)$/u.exec(line);
      if (startup) {
        const address = new URL(startup[1]);
        assert.equal(await readFile(join(runtime, 'studio.ready'), 'utf8'), `${child.pid} ${address.port}\n`);
        return address.origin;
      }
    }
    assert.fail(`Studio did not start.\n${output}`);
  }
  const signIn = async (origin, submittedKey) => fetch(`${origin}/studio/sign-in`, { method: 'POST', redirect: 'manual',
    headers: { Origin: origin }, body: new URLSearchParams({ key: submittedKey }) });

  try {
    await mkdir(runtime, { mode: 0o700 });
    await writeFile(credential, `${key}\r\n`, { mode: 0o600 });
    let origin = await start();
    assert.equal((await signIn(origin, inheritedKey)).status, 401);
    const login = await signIn(origin, key);
    assert.equal(login.status, 303);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const created = await fetch(`${origin}/studio/projects`, { method: 'POST', redirect: 'manual',
      headers: { Cookie: cookie, Origin: origin }, body: new URLSearchParams({
        title: 'Persistent Studio project', creator: 'GameBrain', media: 'game', description: 'Retained after restart.'
      }) });
    assert.equal(created.status, 303);
    await stop();

    origin = await start();
    const next = await signIn(origin, key);
    const session = next.headers.get('set-cookie').split(';')[0];
    const project = await fetch(origin + created.headers.get('location'), { headers: { Cookie: session } });
    assert.match(await project.text(), /Persistent Studio project/u);
    await stop();
    assert.doesNotMatch(output, /Studio access key:|fixture-for-service-key-file|fixture-inherited-studio-key/u);
  } finally {
    await stop();
    await rm(root, { recursive: true, force: true });
  }
});

test('Omarchy host check verifies the installed user service and rejects a stale listener marker', {
  skip: process.platform !== 'linux' || process.arch !== 'x64' || process.getuid() === 0
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-host-check-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = join(root, 'config');
  const data = join(root, 'data');
  const runtime = join(root, 'runtime');
  const bin = join(root, 'bin');
  const env = { ...process.env, XDG_CONFIG_HOME: config, XDG_DATA_HOME: data, XDG_RUNTIME_DIR: runtime,
    PATH: `${bin}:/usr/bin:/bin`, PACKAGE_VERSION: '4.6.0-1', OMARCHY_CHANNEL: 'stable', ISOLATION: 'none' };
  const fragment = join(config, 'systemd', 'user', unit);
  const credential = join(config, 'gamebrain', 'studio.key');
  const marker = join(runtime, 'gamebrain', 'studio.ready');
  await Promise.all([bin, join(config, 'systemd', 'user'), join(config, 'gamebrain'), join(data, 'applications'),
    join(runtime, 'gamebrain')].map(path => mkdir(path, { recursive: true })));
  const key = 'fixture-omarchy-host-check-key';
  await Promise.all([
    writeFile(fragment, ''),
    writeFile(credential, key, { mode: 0o600 }),
    writeFile(join(data, 'applications', desktopId), ''),
    writeFile(join(bin, 'pacman'), '#!/bin/sh\nprintf "omarchy %s\\n" "$PACKAGE_VERSION"\n', { mode: 0o700 }),
    writeFile(join(bin, 'omarchy-version-channel'), '#!/bin/sh\nprintf "%s\\n" "$OMARCHY_CHANNEL"\n', { mode: 0o700 }),
    writeFile(join(bin, 'systemd-detect-virt'), '#!/bin/sh\nprintf "%s\\n" "$ISOLATION"\n[ "$ISOLATION" != none ]\n', { mode: 0o700 }),
    writeFile(join(bin, 'systemctl'), '#!/bin/sh\nprintf "MainPID=42\\nActiveState=active\\nFragmentPath=%s/systemd/user/gamebrain.service\\n" "$XDG_CONFIG_HOME"\n', { mode: 0o700 })
  ]);
  let location = '/studio/sign-in';
  const server = createServer((request, response) => {
    response.writeHead(request.url === '/studio' ? 303 : 404, { Location: location });
    response.end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const port = server.address().port;
  await writeFile(marker, `42 ${port}\n`);
  async function run(overrides = {}, args = []) {
    const path = fileURLToPath(new URL('../ops/omarchy/check.mjs', import.meta.url));
    const result = await new Promise(resolve => execFile(process.execPath, [path, ...args],
      { env: { ...env, ...overrides }, timeout: 15_000 },
      (error, stdout, stderr) => resolve({ status: error?.code ?? 0, stdout, stderr })));
    assert.doesNotMatch(result.stdout + result.stderr, /fixture-omarchy-host-check-key/u);
    return result;
  }
  const primary = await run();
  assert.equal(primary.status, 0);
  assert.match(primary.stdout, /PASS Omarchy stable package.*4\.6\.0.*primary/u);
  const patch = await run({ PACKAGE_VERSION: '4.6.3-1' });
  assert.match(patch.stdout, /PASS Omarchy stable package.*4\.6\.3.*primary/u);
  const compatibility = await run({ PACKAGE_VERSION: '4.5.0-1' });
  assert.equal(compatibility.status, 0);
  assert.match(compatibility.stdout, /4\.5\.0.*compatibility/u);

  await t.test('private HTTPS probe detects a relay rewriting Host or Origin', {
    skip: spawnSync('openssl', ['version'], { stdio: 'ignore', timeout: 3000 }).status !== 0
  }, async relayTest => {
    const cert = join(root, 'relay.pem');
    const tlsKey = join(root, 'relay-key.pem');
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-noenc', '-days', '1', '-subj',
      '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1', '-keyout', tlsKey, '-out', cert],
    { stdio: 'ignore', timeout: 10_000 });
    const store = openStudio(':memory:');
    let mobileStudio;
    let rewrite;
    const relay = createHttpsServer({ key: await readFile(tlsKey), cert: await readFile(cert) }, (request, response) => {
      const headers = { ...request.headers };
      const address = mobileStudio.address();
      if (rewrite === 'host') headers.host = `127.0.0.1:${address.port}`;
      if (rewrite === 'origin') headers.origin = `https://127.0.0.1:${relay.address().port}`;
      const backend = upstreamRequest({ host: '127.0.0.1', port: address.port, path: request.url,
        method: request.method, headers }, upstream => {
        response.writeHead(upstream.statusCode, upstream.headers);
        upstream.pipe(response);
      });
      backend.on('error', () => response.writeHead(502).end());
      request.pipe(backend);
    });
    relayTest.after(async () => {
      await new Promise(resolve => relay.close(resolve));
      if (mobileStudio) await new Promise(resolve => mobileStudio.close(resolve));
      store.close();
    });
    await new Promise(resolve => relay.listen(0, '127.0.0.1', resolve));
    const origin = `https://127.0.0.1:${relay.address().port}`;
    mobileStudio = createStudioServer({ store, accessKey: key, privateOrigin: origin });
    await new Promise(resolve => mobileStudio.listen(0, '127.0.0.1', resolve));
    const trust = { NODE_EXTRA_CA_CERTS: cert, NODE_TLS_REJECT_UNAUTHORIZED: '1' };
    const args = ['--private-origin', origin];

    const correct = await run(trust, args);
    assert.equal(correct.status, 0);
    assert.match(correct.stdout, /PASS Private HTTPS sign-in[\s\S]*PASS Private HTTPS forms/u);
    const untrusted = await run({ NODE_EXTRA_CA_CERTS: '', NODE_TLS_REJECT_UNAUTHORIZED: '1' }, args);
    assert.equal(untrusted.status, 1);
    assert.match(untrusted.stdout, /FAIL Private HTTPS sign-in.*trusted TLS certificate/u);
    const disabled = await run({ ...trust, NODE_TLS_REJECT_UNAUTHORIZED: '0' }, args);
    assert.equal(disabled.status, 1);
    assert.match(disabled.stdout, /FAIL Private HTTPS sign-in.*Unset NODE_TLS_REJECT_UNAUTHORIZED/u);

    rewrite = 'host';
    const wrongHost = await run(trust, args);
    assert.equal(wrongHost.status, 1);
    assert.match(wrongHost.stdout, /PASS Private HTTPS sign-in[\s\S]*FAIL Private HTTPS forms.*received 403 and 403/u);

    rewrite = 'origin';
    const wrongOrigin = await run(trust, args);
    assert.equal(wrongOrigin.status, 1);
    assert.match(wrongOrigin.stdout, /FAIL Private HTTPS forms.*received 401 and 401/u);

    const wrongUrl = await run(trust, ['--private-origin', `${origin}/studio`]);
    assert.equal(wrongUrl.status, 1);
    assert.match(wrongUrl.stderr, /Usage: npm run check:omarchy/u);
  });

  const rehearsal = await run({ ISOLATION: 'wsl', PACKAGE_VERSION: '5.0.0-1' });
  assert.equal(rehearsal.status, 1);
  assert.match(rehearsal.stdout, /FAIL Native Linux session[\s\S]*FAIL Omarchy stable package.*5\.0\.0/u);
  const edge = await run({ OMARCHY_CHANNEL: 'edge' });
  assert.equal(edge.status, 1);
  assert.match(edge.stdout, /FAIL Omarchy stable package/u);

  await chmod(credential, 0o644);
  location = '/unrelated';
  const wrongRoute = await run();
  assert.equal(wrongRoute.status, 1);
  assert.match(wrongRoute.stdout, /FAIL Studio key file[\s\S]*FAIL Local sign-in/u);
  await chmod(credential, 0o600);
  location = '/studio/sign-in';
  await writeFile(marker, `41 ${port}\n`);
  const stale = await run();
  assert.equal(stale.status, 1);
  assert.match(stale.stdout, /PASS Studio user service[\s\S]*FAIL Local sign-in/u);
});
