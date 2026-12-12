import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { choice, required } from './studio-fields.mjs';

const source = path => readFileSync(new URL(path, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const template = source('./courier/index.html');
const course = source('./courier/course.mjs');
const three = new URL(import.meta.resolve('three'));
const license = readFileSync(new URL('../LICENSE', three), 'utf8');
const digest = createHash('sha256').update(template).update(course);
for (const file of [three, new URL('./three.core.js', three)]) digest.update(readFileSync(file));
export const courierVersion = digest.digest('hex');

export const courierSkies = { sunset: 'Sunset', polar: 'Polar night', sunrise: 'Sunrise' };
export const courierWorlds = { islands: 'Islands', city: 'City', glacier: 'Glacier' };
const skies = Object.keys(courierSkies);
const worlds = Object.keys(courierWorlds);
const lanes = ['left', 'center', 'right'];
const text = { type: 'string' };
const properties = { title: text, delivery: text, world: { ...text, enum: worlds }, sky: { ...text, enum: skies },
  gates: { type: 'array', minItems: 6, maxItems: 6, items: { ...text, enum: lanes } }, ending: text };
export const courierFormat = { type: 'object', required: Object.keys(properties), additionalProperties: false, properties };
export const courierTargets = {
  gates: 'Gate sequence', world: 'Landscape', sky: 'Sky', title: 'Title', delivery: 'Cargo and destination', ending: 'Ending'
};
export const courierOf = build => build?.modelTrial?.courierVersion === courierVersion && build.modelTrial.courier;
export const courierPart = (course, key) => key === 'gates' ? course.gates.join(' → ') : course[key];
export function courierSettings({ world, sky } = {}) {
  return {
    ...(world && { world: choice(world, courierWorlds, 'courier landscape') }),
    ...(sky && { sky: choice(sky, courierSkies, 'courier sky') })
  };
}
export function sceneryDirection({ world, sky }) {
  return (world ? ' Use the ' + courierWorlds[world] + ' landscape.' : '') +
    (sky ? ' Set the sky to ' + courierSkies[sky] + '.' : '');
}
export const courierDirection = 'Design an original 3D air courier game from the owner’s brief. Return JSON only. ' +
  'Write a short title under 28 characters. In delivery name a vivid cargo and destination in under 70 characters. ' +
  'Choose one world (islands, city, glacier) and sky (sunset, polar night called polar, sunrise). ' +
  'Place six gates in order using left, center and right lanes. Use at least two lanes. A player can reach any lane on each leg. ' +
  'Two misses end the flight. Write a vivid ending showing the impact of the delivery in under 100 characters. ' +
  'Use team handoffs as advice. No code or markup.';

const select = (value, values) => choice(value, Object.fromEntries(values.map(key => [key, true])), 'flight setting');
export function validateCourier(input) {
  if (!Array.isArray(input?.gates) || input.gates.length !== 6 || new Set(input.gates).size < 2) {
    throw new Error('A courier route needs six gates across at least two lanes.');
  }
  return { title: required(input.title, 'Title', 48), delivery: required(input.delivery, 'Delivery', 100),
    world: select(input.world, worlds), sky: select(input.sky, skies), gates: input.gates.map(lane => select(lane, lanes)),
    ending: required(input.ending, 'Ending', 160) };
}

// Inline the local engine once. No module fetches, external textures or model-authored script.
let engine;
async function bundleEngine() {
  const { rollup } = await import('@rollup/wasm-node');
  const entry = fileURLToPath(new URL('./courier/course.mjs', import.meta.url));
  const bundle = await rollup({ input: entry, plugins: [{ name: 'courier',
    resolveId(id) { if (id === 'three') return fileURLToPath(three); },
    load(id) { if (id === entry) return course; }
  }] });
  try {
    const { output: [{ code }] } = await bundle.generate({ format: 'iife', compact: true });
    return `<script>/* Three.js\n${license} */\n${code.replace(/<\/script/giu, '<\\/script')}</script>`;
  } finally { await bundle.close(); }
}

// A title gives a new game a repeatable skyline. Later edits keep the number only.
export function courierSeed(title) {
  let seed = 13589;
  for (const c of title) seed = (seed * 31 + c.codePointAt(0)) % 2147483647;
  return seed || 1;
}

export async function courierGame(input, seed = courierSeed(input.title)) {
  if (!Number.isInteger(seed) || seed < 1 || seed >= 2147483647) throw new Error('Invalid courier scenery seed.');
  const json = JSON.stringify({ ...validateCourier(input), seed }).replaceAll('<', '\\u003c');
  engine ??= bundleEngine().catch(error => { engine = undefined; throw error; });
  const script = await engine;
  return template.replace('<!-- engine -->', () => script).replace('<!-- route -->', () => json);
}

export const courierRuns = {
  restart: 'Check all steering targets, miss twice, restart and verify the shields and course reset.',
  delivery: 'Fly the six gates in order and verify a perfect delivery.'
};

export function courierChecks(input, run) {
  const { gates } = validateCourier(input);
  choice(run, courierRuns, 'courier check');
  const tap = id => ({ operation: 'tap', selector: '#' + id });
  const expect = (id, value) => ({ operation: 'expect text', selector: '#' + id, value });
  const status = i => expect('status', 'Gate ' + (i + 1) + ' of 6');
  const miss = i => tap(lanes.find(lane => lane !== gates[i]));
  return run === 'restart' ? [
    ...[...lanes, 'reset'].map(id => ({ operation: 'expect touch', selector: '#' + id })),
    status(0), miss(0), status(1), expect('shields', '1'), miss(1), expect('status', 'Grounded'),
    tap('reset'), status(0), expect('shields', '2'), expect('score', '0')
  ] : [status(0), ...gates.flatMap((lane, i) => [tap(lane), i < 5 ? status(i + 1) : expect('status', 'Delivered')]),
    expect('shields', '2'), expect('score', '2100')];
}
