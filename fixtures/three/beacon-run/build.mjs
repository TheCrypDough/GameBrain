// The saved build runs offline, including from a file URL. Bundle the repository's pinned Three.js.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { rollup } from '@rollup/wasm-node';

export async function beaconRun() {
  const entry = import.meta.resolve('three');
  const bundle = await rollup({ input: fileURLToPath(new URL('./course.mjs', import.meta.url)),
    plugins: [{ name: 'local-three', resolveId(id) { if (id === 'three') return fileURLToPath(entry); } }] });
  try {
    const { output: [{ code }] } = await bundle.generate({ format: 'iife', compact: true });
    const template = await readFile(new URL('./index.html', import.meta.url), 'utf8');
    const license = await readFile(new URL('../LICENSE', entry), 'utf8');
    return template.replace('<!-- build -->', () => `<script>/* Three.js\n${license} */\n${code.replace(/<\/script/giu, '<\\/script')}</script>`);
  } finally { await bundle.close(); }
}
