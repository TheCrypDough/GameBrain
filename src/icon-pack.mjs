import { setImmediate } from 'node:timers/promises';
import { ZipFile } from 'yazl';
import { iconDesign, iconSizes, iconStyles, palettes, renderIcon, symbols } from './icon-workshop.mjs';

export async function iconPack(input, check = () => {}) {
  const { palette, style } = iconDesign(input);
  const title = `GameBrain icons · ${palettes[palette][0]} · ${iconStyles[style]}`;
  const files = [];
  const archive = new ZipFile();
  archive.on('error', error => archive.outputStream.destroy(error));
  const mtime = new Date('2026-12-16T12:00:00Z');
  const add = (bytes, path) => archive.addBuffer(bytes, path, { mtime, compress: false });
  try {
    for (const symbol of Object.keys(symbols)) {
      for (const size of iconSizes) {
        // Return control between sizes so the Studio host can renew live jobs.
        await setImmediate();
        check();
        const result = renderIcon({ symbol, palette, style }, size);
        const path = size + '/' + symbol + '.png';
        files.push({ path, symbol, title: symbols[symbol], sha256: result.sha256, ...result.measurement });
        add(result.bytes, path);
      }
    }
    const guide = [
      title, '', 'Use these original transparent PNGs in a game, menu or video overlay.',
      'Choose the folder matching your target size in pixels. Every image is square with straight alpha.',
      'Preview on your actual background. Give interactive icons text labels or accessible names in your project.',
      'icons.json lists each file, SHA-256 digest, alpha counts and smallest clear margin in pixels.',
      'Highlights count pixels that are at least half accent color.', '',
      ...Object.entries(symbols).map(([id, name]) => id + '.png — ' + name), ''
    ];
    add(Buffer.from(guide.join('\n')), 'README.txt');
    add(Buffer.from(JSON.stringify({ title, palette, style, sizes: iconSizes, files }, null, 2) + '\n'), 'icons.json');
    archive.end();
    const chunks = [];
    for await (const chunk of archive.outputStream) chunks.push(chunk);
    return { bytes: Buffer.concat(chunks), file: `gamebrain-${palette}-${style}-icons.zip` };
  } finally {
    archive.outputStream.destroy();
  }
}
