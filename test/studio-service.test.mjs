import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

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
