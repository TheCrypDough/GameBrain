import { extname } from 'node:path';
import { choice, required, StudioError } from './studio-fields.mjs';

export const browserAssetDirectory = 'gamebrain-assets';
export const browserAssetPathLimit = 200;
export const stationControls = {
  pulse: 'Send a pulse', reset: 'Reset station', radio: 'Station radio', restored: 'Signal restored'
};

export function stationControlPath(slot, asset) {
  if (!/\.png$/iu.test(asset?.filename)) throw new StudioError('Choose a pinned PNG for a station control.');
  return 'controls/' + choice(slot, stationControls, 'station control') + '.png';
}
const types = new Set(['.glb', '.ktx2', '.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.mp3', '.wav', '.ogg', '.mp4', '.webm', '.woff', '.woff2', '.ttf']);
const ordinaryName = /^[a-z0-9_-][a-z0-9_.-]*$/iu;
const deviceName = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu;

export function isBrowserAsset(filename) {
  return types.has(extname(filename).toLowerCase());
}

export function browserAssetPath(input, filename) {
  const path = required(input, 'Browser asset path', browserAssetPathLimit);
  const segments = path.split('/');
  if (segments.length > 20 || segments.some(part => !ordinaryName.test(part) || part.endsWith('.') || deviceName.test(part))
      || !isBrowserAsset(filename) || extname(path).toLowerCase() !== extname(filename).toLowerCase()) {
    throw new StudioError('Use a relative asset path with ordinary names and the same file extension as the pinned version.');
  }
  return `${browserAssetDirectory}/${segments.join('/')}`;
}

export function browserAssetSelection(fields, findVersion) {
  const indexes = new Set(Object.keys(fields).map(key => /^(?:asset|path)-(\d{1,4})$/u.exec(key)?.[1]).filter(Boolean));
  const selected = new Set();
  const assets = [...indexes].map(index => {
    const version = findVersion(required(fields[`asset-${index}`], 'Pinned asset version', 36));
    const path = browserAssetPath(fields[`path-${index}`], version.filename);
    const portable = path.toLowerCase();
    if (selected.has(portable)) throw new StudioError('Give each asset a distinct browser path.');
    selected.add(portable);
    return { path, ...version };
  });
  if (!assets.length) throw new StudioError('Select at least one pinned asset.');
  return assets.sort((a, b) => a.path.localeCompare(b.path, 'en'));
}
