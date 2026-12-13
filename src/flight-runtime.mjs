import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { StudioError } from './studio-fields.mjs';
import { webBuildFingerprint } from './web-build.mjs';

const modules = ['flight-course.mjs', 'environment-sampler.mjs', 'flight-game.mjs', 'scene.mjs'];
const normalize = bytes => bytes.toString('utf8').replaceAll('\r\n', '\n');
async function digestRules(load) {
  const hash = createHash('sha256');
  for (const name of modules) hash.update(normalize(await load(name))).update('\0');
  return hash.digest('hex');
}

export const flightRuleSha256 = await digestRules(name => readFile(new URL(
  name === 'environment-sampler.mjs' ? './' + name : './environment/three/' + name, import.meta.url)));
export const simulatorSha256 = createHash('sha256').update(flightRuleSha256)
  .update(normalize(await readFile(new URL('./flight-rehearsal.mjs', import.meta.url)))).digest('hex');

export class FlightRuntimeMismatch extends StudioError {}
const incompatible = () => new FlightRuntimeMismatch('The saved player and Studio flight rules do not match. Use the original player to test this revision.', 409);

export async function stagedFlightRules(directory) {
  const hash = await digestRules(name => readFile(join(directory, name)));
  if (hash !== flightRuleSha256) throw incompatible();
  return hash;
}

// Before Studio stamped the module set, its offline exporter shipped one known Rollup
// player. Pair the exact script with its rules. The course and models sit outside it.
const initialPlayer = 'a85cd0def3fd5b6631a3f37c7ae3353f1842bac92c3e0bdb5989284fa9d040c5';
const initialRules = 'c3d566ffbb712762cef292704ec19d76f6b739e26a1a205a854e96c041377bf4';

// The boat is an explorer mode after the early return for an active flight.
// Only this exact module set preserves the original flight loop and inputs.
// A future change to any of the four modules requires a fresh comparison.
const boatExplorerRules = '41f35b7cbbfa104e2655ea150dc238a58bd1a22bb2ef4c5003b5e7385ccfde08';
function compatible(rules) {
  return rules === flightRuleSha256 || (rules === initialRules && flightRuleSha256 === boatExplorerRules);
}

export async function checkFlightRuntime(build, webBuilds) {
  // The private receipt binds the actual staged modules to this verified manifest.
  if (build.flightRuntime) {
    if (!compatible(build.flightRuntime.rules) || build.flightRuntime.manifest !== webBuildFingerprint(build)) throw incompatible();
    return;
  }
  if (!build.provenance.offlineHtml) {
    const rules = await digestRules(async name => {
      const asset = build.files.find(file => file.path === name);
      if (!asset || asset.bytes > 128 * 1024) throw incompatible();
      const chunks = [];
      for await (const chunk of webBuilds.archiveChunks(build, asset)) chunks.push(chunk);
      return Buffer.concat(chunks);
    });
    if (!compatible(rules)) throw incompatible();
    return;
  }
  if (!compatible(initialRules) || build.files.length !== 1) throw incompatible();
  const start = '<script>';
  const code = [];
  let bytes = 0, tail = '';
  for await (const chunk of webBuilds.archiveChunks(build, build.files[0])) {
    let text = chunk.toString('latin1');
    if (!code.length) {
      text = tail + text;
      const at = text.indexOf(start);
      if (at < 0) { tail = text.slice(1 - start.length); continue; }
      text = text.slice(at + start.length);
    }
    if ((bytes += text.length) > 4 * 1024 * 1024) throw incompatible();
    code.push(text);
  }
  const script = normalize(Buffer.from(code.join(''), 'latin1'));
  const closing = '</script>\n</body></html>';
  if (!script.endsWith(closing) || createHash('sha256').update(script.slice(0, -closing.length)).digest('hex') !== initialPlayer) throw incompatible();
}
