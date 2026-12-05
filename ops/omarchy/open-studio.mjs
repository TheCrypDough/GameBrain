import { execFileSync } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { studioUrl, unit } from './desktop-runtime.mjs';

async function launch() {
  const runtime = process.env.XDG_RUNTIME_DIR;
  if (!runtime || !isAbsolute(runtime)) throw new Error('Open the launcher from your Linux desktop session.');

  const options = { encoding: 'utf8', timeout: 15_000 };
  execFileSync('systemctl', ['--user', 'start', unit], options);
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const pid = execFileSync('systemctl', ['--user', 'show', '--property=MainPID', '--value', unit], options).trim();
    const url = await studioUrl(runtime, pid);
    if (url) {
      execFileSync('xdg-open', [url], { stdio: 'inherit' });
      return;
    }
    await setTimeout(200);
  }
  throw new Error('Studio did not start listening. Check journalctl --user -u gamebrain.service -n 50.');
}

try {
  await launch();
} catch (error) {
  console.error(`GameBrain launcher: ${error.message}`);
  try {
    execFileSync('notify-send', ['GameBrain Studio', 'Could not open Studio. Check the gamebrain.service user journal.'],
      { stdio: 'ignore', timeout: 2000 });
  } catch { /* The launcher also works without a desktop notification daemon. */ }
  process.exitCode = 1;
}
