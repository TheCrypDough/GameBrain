// Rollup parses Three.js in a worker so a large world cannot stall Studio's event loop.
import { parentPort, workerData } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { rollup } from '@rollup/wasm-node';

const aliases = new Map([['three', 'vendor/three.module.js'], ['three-mesh-bvh', 'vendor/three-mesh-bvh.js']]);
const bundle = await rollup({
  input: workerData.entry,
  plugins: [{
    name: 'gamebrain-player',
    resolveId(source, importer) {
      const id = aliases.get(source) ?? (source.startsWith('three/addons/') ? 'vendor/' + source.slice(6)
        : importer ? posix.join(posix.dirname(importer), source) : source);
      if (!workerData.modules.includes(id)) throw new Error('Unexpected environment module: ' + id);
      return id;
    },
    load(id) { return readFile(join(workerData.directory, id), 'utf8'); }
  }]
});
try {
  const { output } = await bundle.generate({ format: 'iife' });
  if (output.length !== 1 || output[0].type !== 'chunk' || output[0].imports.length || output[0].dynamicImports.length) {
    throw new Error('The player requires additional modules.');
  }
  parentPort.postMessage(output[0].code);
} finally {
  await bundle.close();
}
