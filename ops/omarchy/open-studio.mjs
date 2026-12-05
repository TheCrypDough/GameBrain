import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { setTimeout } from 'node:timers/promises';

const unit = 'gamebrain.service';

async function launch() {
  const runtime = process.env.XDG_RUNTIME_DIR;
  if (!runtime || !isAbsolute(runtime)) throw new Error('Open the launcher from your Linux desktop session.');

  const options = { encoding: 'utf8', timeout: 15_000 };
  execFileSync('systemctl', ['--user', 'start', unit], options);
  const marker = join(runtime, 'gamebrain', 'studio.ready');
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const info = await readFile(marker, 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return '';
    });
    const ready = /^(\d+) ([1-9]\d{0,4})\n$/u.exec(info);
    if (ready && Number(ready[2]) <= 65535) {
      const pid = execFileSync('systemctl', ['--user', 'show', '--property=MainPID', '--value', unit], options).trim();
      if (pid !== '0' && pid === ready[1]) {
        execFileSync('xdg-open', [`http://127.0.0.1:${ready[2]}/studio`], { stdio: 'inherit' });
        return;
      }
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
