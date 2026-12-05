import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

export const unit = 'gamebrain.service';
export const desktopId = 'com.github.TheCrypDough.GameBrain.desktop';

export async function studioUrl(runtime, pid) {
  if (!runtime || !isAbsolute(runtime) || !/^[1-9]\d*$/u.test(pid ?? '')) return null;
  const marker = await readFile(join(runtime, 'gamebrain', 'studio.ready'), 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  });
  const ready = /^(\d+) ([1-9]\d{0,4})\n$/u.exec(marker);
  if (ready && ready[1] === pid && Number(ready[2]) <= 65535) return `http://127.0.0.1:${ready[2]}/studio`;
  return null;
}
