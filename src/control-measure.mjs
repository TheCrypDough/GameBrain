import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { runGodotSmoke } from './godot-smoke.mjs';
import { withStagedRuntime } from './player-desktop.mjs';

// These exact files are both the downloadable lesson and the test. Never
// stage a user path, supplied script or code from a model response here.
const names = ['project.godot', 'handoff.gd', 'README.md'];
export const controlFiles = Object.freeze(Object.fromEntries(names.map(name => [
  name, readFileSync(new URL('./control-test/' + name, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
])));
export const controlDigest = createHash('sha256').update(JSON.stringify(controlFiles)).digest('hex');
const invalid = () => new Error('The control test did not return four complete Godot input traces. Check the local Godot 4 worker.');
const devices = ['keyboard', 'gamepad'];
const prefix = 'GAMEBRAIN_HANDOFF ';
export const inputMethods = {
  poll: 'Read current state',
  wait: 'Wait for a sampled release',
  event: 'Use unhandled events'
};

function interpret(row, index) {
  const rapid = index % 2 === 1;
  const device = devices[Math.floor(index / 2)];
  const flags = row?.global, counts = row?.unhandled;
  if (row?.rapid !== rapid || row.device !== device || row.skips !== 1 ||
      !Array.isArray(flags) || flags.length !== 5 || flags.some(value => typeof value !== 'boolean') ||
      !Array.isArray(counts) || counts.length !== 5 || counts.some((n, i) =>
        !Number.isInteger(n) || n < 0 || n > 2 || n < (counts[i-1] ?? 0) ||
        n - (counts[i-1] ?? 0) > Number(i === 0 || i === (rapid ? 2 : 3)))) throw invalid();
  if (!isDeepStrictEqual(flags, [true, true, rapid, true, false])) throw invalid();
  const steps = rapid ? ['skip', 'hold', 'retap', 'hold', 'lift'] : ['skip', 'hold', 'release', 'press', 'lift'];
  const down = flags.indexOf(true);
  const up = flags.indexOf(false);
  const after = up < 0 ? -1 : flags.indexOf(true, up + 1);
  const action = at => at === -1 ? [] : [steps[at]];
  if (!isDeepStrictEqual(row, { rapid, device, skips: 1, global: flags, unhandled: counts,
    poll: action(down), wait: action(after) })) throw invalid();
  const expected = rapid ? 2 : 3;
  const when = at => at === -1 ? 'Missed' : at < expected ? 'Early' : at > expected ? 'Late' : 'Fresh press';
  return { device, rapid, poll: when(down), wait: when(after),
    event: counts[4] > 1 ? 'Repeated' : when(counts.findIndex(value => value > 0)) };
}

export function controlSummary(record) {
  const { version, platform, traces, digest } = record ?? {};
  if (digest !== controlDigest || typeof version !== 'string' || version.length > 80 ||
      !/^4\.\d+(?:\.[A-Za-z0-9-]+){0,7}$/u.test(version) || !['windows', 'linux'].includes(platform) ||
      !Array.isArray(traces) || traces.length !== 4) throw invalid();
  const results = traces.map(interpret);
  const counts = Object.fromEntries(Object.keys(inputMethods).map(method => [method,
    results.filter(row => row[method] === 'Fresh press').length]));
  return { version, platform, results, counts };
}

export function controlReading({ version, output, fixedFps }, platform) {
  if (typeof output !== 'string' || fixedFps !== 60) throw invalid();
  const rows = output.split(/\r?\n/u).filter(line => line.startsWith(prefix));
  if (rows.length !== 1 || rows[0].length > 2200) throw invalid();
  let traces;
  try { traces = JSON.parse(rows[0].slice(prefix.length)); } catch { throw invalid(); }
  const record = { version, platform, traces, digest: controlDigest };
  controlSummary(record);
  return record;
}

export function controlAnswer(record) {
  const { version, platform, counts } = controlSummary(record);
  return `Godot ${version} · ${platform} · Studio sample, simulated inputs\n` +
    'Fresh press only · ' + Object.entries(inputMethods).map(([key, name]) => name + ' ' + counts[key] + '/4').join(' · ') +
    '\nThe creator’s project and physical devices were not tested.';
}

export async function runControlTest(job, { verify, scratchRoot, executable, platform }) {
  verify(job);
  return withStagedRuntime(scratchRoot, controlFiles, async directory => {
    verify(job);
    const env = { ...process.env, HOME: directory, APPDATA: directory, LOCALAPPDATA: directory, XDG_DATA_HOME: directory,
      XDG_CONFIG_HOME: directory, XDG_CACHE_HOME: directory };
    const result = await runGodotSmoke({ directory, entry: 'handoff.gd', fixedFps: 60, executable, env })
      .catch(() => { throw invalid(); });
    const control = controlReading(result, platform);
    verify(job);
    return { status: 'completed', answer: controlAnswer(control), data: { control } };
  });
}
