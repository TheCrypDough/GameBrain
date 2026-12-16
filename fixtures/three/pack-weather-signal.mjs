// Package only the bundled example. The source inventory is fixed, and the
// optional Earshot cue is validated as PCM before it can enter the archive.
import { constants, copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { readEarshotWave } from '../../src/earshot-runner.mjs';
import { stageThreeFiles } from '../../src/environment-three.mjs';
import { renderIcon } from '../../src/icon-workshop.mjs';
import { portableWorld } from '../../src/portable-world.mjs';

const example = new URL('weather-signal/', import.meta.url);
const read = path => readFile(new URL(path, example), 'utf8');
if (!process.argv[2] || !/\.html$/iu.test(process.argv[2]) || process.argv.length > 4) {
  throw new Error('Choose a new .html destination and optionally a GameBrain Earshot WAV.');
}
const output = resolve(process.argv[2]);
const scratch = await mkdtemp(join(tmpdir(), 'gamebrain-station-'));
try {
  const files = [];
  const entries = [];
  const modules = [];
  const put = (file, bytes) => writeFile(join(scratch, file), bytes);
  for (const [slot, symbol] of [['pulse', 'cloud'], ['radio', 'speech'], ['restored', 'star']]) {
    const { bytes } = renderIcon({ symbol, palette: 'brass', style: 'detail' }, 64);
    await put(slot + '.png', bytes);
    files.push(slot + '.png');
    entries.push(['gamebrain-assets/controls/' + slot + '.png', slot + '.png', 'image/png']);
  }
  if (process.argv[3]) {
    const { bytes } = await readEarshotWave(resolve(process.argv[3]));
    await put('signal.bin', bytes);
    files.push('signal.bin');
    entries.push(['gamebrain-assets/signal.wav', 'signal.bin', 'audio/wav']);
  }
  const player = (await read('index.html')).replace('src="/station.mjs"', 'src="./scene.mjs"');
  await put('index.html', player);
  await stageThreeFiles(scratch, [[new URL('station.css', example), 'player.css'], [new URL('coast.mjs', example), 'coast.mjs']], modules);
  const resources = `const embedded = Object.fromEntries(${JSON.stringify(entries)}.map(([key, id, type]) => {
    const bytes = Uint8Array.from(atob(document.getElementById('file:' + id).textContent), char => char.charCodeAt(0));
    return [key, URL.createObjectURL(new Blob([bytes], { type }))];
  }));`;
  for (const name of ['station.mjs', 'station-view.mjs', 'radio.mjs']) {
    const entry = name === 'station.mjs';
    const dest = entry ? 'scene.mjs' : name;
    const source = (entry ? resources + '\n' : '') + (await read(name))
      .replaceAll('import.meta.env.GAMEBRAIN_OFFLINE', 'true')
      .replaceAll('import.meta.env.GAMEBRAIN_SAMPLE_MEDIA', 'embedded')
      .replaceAll('import.meta.env.VITE_GAMEBRAIN_ASSETS', 'JSON.stringify(Object.keys(embedded))')
      .replaceAll('import.meta.env.BASE_URL', '"./"');
    if (source.includes('import.meta.env')) throw new Error('Review the new environment variable before packaging.');
    await put(dest, source);
    modules.push(dest);
  }
  const built = await portableWorld({ directory: scratch, scratch, files, modules });
  await copyFile(join(built, 'index.html'), output, constants.COPYFILE_EXCL);
  console.log(output);
} finally {
  await rm(scratch, { recursive: true, force: true });
}
