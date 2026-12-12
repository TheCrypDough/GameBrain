import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const source = url => readFileSync(url, 'utf8').replaceAll('\r\n', '\n');
const three = new URL(import.meta.resolve('three'));
const license = readFileSync(new URL('../LICENSE', three), 'utf8');

// Compile only Studio-owned player modules. Insert the game after the bundle is closed.
// Loading a Studio that only has other kinds of projects should not start Rollup.
export function threePlayer(templateUrl, moduleUrl, { dependencies = [], dynamic = false } = {}) {
  const template = source(templateUrl);
  const game = source(moduleUrl);
  const digest = createHash('sha256').update(template).update(game);
  if (dynamic) digest.update('dynamic');
  const sources = new Map([[fileURLToPath(moduleUrl), game]]);
  for (const url of dependencies) {
    const text = source(url);
    sources.set(fileURLToPath(url), text);
    digest.update(text);
  }
  for (const file of [three, new URL('./three.core.js', three)]) digest.update(readFileSync(file));
  const version = digest.digest('hex');
  const entry = fileURLToPath(moduleUrl);
  async function build() {
    const { rollup } = await import('@rollup/wasm-node');
    // Custom games mutate scene state through a separate script. Its writes are invisible to Rollup.
    const bundle = await rollup({ input: entry, treeshake: !dynamic, plugins: [{ name: 'local-three',
      resolveId(id) { if (id === 'three') return fileURLToPath(three); },
      load(id) { return sources.get(id); }
    }] });
    try {
      const { output: [{ code }] } = await bundle.generate({ format: 'iife', compact: true });
      const script = `<script>/* Three.js\n${license} */\n${code.replace(/<\/script/giu, '<\\/script')}</script>`;
      return template.replace('<!-- engine -->', () => script);
    } finally { await bundle.close(); }
  }
  let engine;
  return { version, html() {
    engine ??= build().catch(error => { engine = undefined; throw error; });
    return engine;
  } };
}
