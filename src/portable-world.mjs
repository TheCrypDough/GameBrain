import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Worker } from 'node:worker_threads';
import { StudioError } from './studio-fields.mjs';

// Only the Studio templates and installed vendor modules can be bundled. Project
// data enters as inert base64 and never participates in module resolution.
let compiling = false;
export async function playerScript(directory, modules, entry='scene.mjs') {
  if (compiling) throw new StudioError('A portable player is compiling. Try again shortly.', 409);
  compiling = true;
  try {
    const code = await new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./portable-world-bundle.mjs', import.meta.url), {
        workerData: { directory, modules, entry }, execArgv: []
      });
      let result;
      worker.once('message', value => { result = value; });
      worker.once('error', reject);
      worker.once('exit', status => status === 0 && result ? resolve(result) : reject(new Error('Player bundling failed.')));
    });
    if (/<\/script/iu.test(code)) throw new Error('Unexpected script delimiter in player.');
    return code;
  } finally {
    compiling = false;
  }
}

async function* base64(file) {
  let tail = Buffer.alloc(0);
  for await (const chunk of createReadStream(file)) {
    const bytes = tail.length ? Buffer.concat([tail, chunk]) : chunk;
    const end = bytes.length - bytes.length % 3;
    yield bytes.toString('base64', 0, end);
    tail = bytes.subarray(end);
  }
  if (tail.length) yield tail.toString('base64');
}

export async function portableWorld({ directory, scratch, files, modules, entry }) {
  const output = join(scratch, 'portable');
  const [html, css, ...licenses] = await Promise.all(['index.html', 'player.css', 'THREE-LICENSE.txt', 'THREE-MESH-BVH-LICENSE.txt']
    .map(file => readFile(join(directory, file), 'utf8')));
  const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src blob:; connect-src blob:; base-uri 'none'; form-action 'none'";
  const page = html.replace(/<link rel="stylesheet".*?>/u, () => `<meta http-equiv="Content-Security-Policy" content="${policy}">\n<style>${css}</style>`)
    .replace(/<script type="importmap">.*?<\/script>/u, '').replace('<script type="module" src="./scene.mjs"></script>', '')
    .replace('</body>', '').replace('</html>', '');
  if (!page.includes(policy) || /<script|<\/body>|<\/html>/iu.test(page)) throw new Error('Unexpected portable player template.');
  const sizes = await Promise.all(files.map(async file => {
    if (!/^[a-z0-9-]+\.(json|png|glb|bin|txt)$/u.test(file)) throw new Error('Unexpected portable world file.');
    return Math.ceil((await stat(join(directory, file))).size / 3) * 4;
  }));
  const code = await playerScript(directory, modules, entry);
  const notices = licenses.map(text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')).join('\n');
  const footer = `<template id="third-party-licenses">${notices}</template>\n<script>${code}</script>\n</body></html>`;
  const tag = name => `<script type="application/octet-stream" id="file:${name}">`;
  const close = '</script>\n';
  const total = files.reduce((sum, file, i) => sum + tag(file).length + sizes[i] + close.length,
    Buffer.byteLength(page) + Buffer.byteLength(footer));
  if (total > 512 * 1024 * 1024) {
    throw new StudioError('This single file exceeds 512 MiB. Use the standard Three.js build for this region.', 413);
  }
  async function* content() {
    yield page;
    for (const name of files) {
      yield tag(name);
      yield* base64(join(directory, name));
      yield close;
    }
    yield footer;
  }
  await mkdir(output);
  await pipeline(content(), createWriteStream(join(output, 'index.html'), { flags: 'wx', mode: 0o600 }));
  return output;
}
