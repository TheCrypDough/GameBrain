import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { fingerprintFile, saveSnapshot } from './private-media.mjs';
import { regularFile } from './studio-files.mjs';

const templateLimit = 2 * 1024 ** 3;

export function godotAppleTemplatePath(version, platform, override) {
  const release = /^4\.\d+(?:\.\d+)?\.[a-z0-9]+(?:\.mono)?/u.exec(version)?.[0];
  if (!release) throw new Error(`Use a Godot 4 editor with a matching ${platform} export template.`);
  return override ?? join(homedir(), 'Library', 'Application Support', 'Godot', 'export_templates', release, platform + '.zip');
}

export async function godotAppleTemplate(path, platform, stagedPath) {
  if (!isAbsolute(path)) throw new Error(`Use an absolute path for the worker's ${platform} template.`);
  const file = await regularFile(path).catch(() => null);
  if (!file) throw new Error(`Install the matching Godot ${platform} template or set GAMEBRAIN_GODOT_${platform.toUpperCase()}_TEMPLATE.`);
  try {
    if (!file.info.size || file.info.size > templateLimit) throw new Error(`Use a nonempty ${platform} template of up to 2 GiB.`);
    return stagedPath ? await saveSnapshot(file.handle, file.info, stagedPath) : await fingerprintFile(file.handle, file.info);
  } finally {
    await file.handle.close();
  }
}
