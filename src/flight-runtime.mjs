import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { StudioError } from './studio-fields.mjs';
import { webBuildFingerprint } from './web-build.mjs';

const modules = ['flight-course.mjs', 'environment-sampler.mjs', 'flight-game.mjs', 'scene.mjs'];
const rescueModules = ['launch-physics.mjs', 'pilot.mjs', 'environment-sampler.mjs', 'scene.mjs'];
const normalize = bytes => bytes.toString('utf8').replaceAll('\r\n', '\n');
async function digestRules(load, names = modules) {
  const hash = createHash('sha256');
  for (const name of names) hash.update(normalize(await load(name))).update('\0');
  return hash.digest('hex');
}

const loadSource = name => readFile(new URL(
  name === 'environment-sampler.mjs' ? './' + name : './environment/three/' + name, import.meta.url));
export const flightRuleSha256 = await digestRules(loadSource);
export const rescueRuleSha256 = await digestRules(loadSource, rescueModules);
export const simulatorSha256 = createHash('sha256').update(flightRuleSha256)
  .update(normalize(await readFile(new URL('./flight-rehearsal.mjs', import.meta.url)))).digest('hex');

export class FlightRuntimeMismatch extends StudioError {}
export class RescueRuntimeMismatch extends StudioError {}
const wrongRescue = () => new RescueRuntimeMismatch('Studio cannot match this player to the rescue rules. Test the saved game directly.', 409);
const incompatible = () => new FlightRuntimeMismatch('The saved player and Studio flight rules do not match. Use the original player to test this revision.', 409);

export async function stagedFlightRules(directory) {
  const hash = await digestRules(name => readFile(join(directory, name)));
  if (hash !== flightRuleSha256) throw incompatible();
  return hash;
}

export async function stagedRescueRules(directory) {
  const hash = await digestRules(name => readFile(join(directory, name)), rescueModules);
  if (hash !== rescueRuleSha256) throw wrongRescue();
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
// Only the new argument to pilot() changed in the shared scene. The flight
// course still owns the frame until the player leaves the trial.
const editableBoatRules = 'ffdc9d2c98cafcd28742fea05ce1e67db2b2ef1f0bbea28599e586b5a08650d8';
function compatible(rules) {
  return rules === flightRuleSha256 || ([initialRules, boatExplorerRules].includes(rules) && flightRuleSha256 === editableBoatRules);
}

export const checkFlightRuntime = (build, webBuilds) => checkRuntime(build, webBuilds, {
  receipt: build.flightRuntime, names: modules, matches: compatible, failure: incompatible, scriptHash: compatible(initialRules) && initialPlayer
});

// The original fixed pickup radii, speeds and drifting raft positions are
// exactly the defaults for editable rescues. Never match on version alone.
const fixedRescue = 'a386323750c821504a8500a6f696b18a15cf7a437e3824ebea32ecc19cf8d155';
const editableRescue = 'a323ece917d1df47e9802cca8cbe5c73bab97a604e1273c49f3fe04a47dd8c7d';
// Only mapped rescues use stationary crews. The drifting transfer uses
// the same current, speed and pickup rules in these three exact players.
const mooredRescue = '913dee67ea7080640535a592572cdda74b4b4e7b2b519613337374667dac7fcb';
export function checkRescueRuntime(build, webBuilds) {
  const drifting = !build.provenance.files?.['geography.json'] && rescueRuleSha256 === mooredRescue;
  const legacy = drifting && !Object.hasOwn(build.provenance, 'rescue');
  return checkRuntime(build, webBuilds, {
    receipt: build.rescueRuntime, names: rescueModules, failure: wrongRescue,
    matches: rules => rules === rescueRuleSha256 || (drifting && rules === editableRescue) || (legacy && rules === fixedRescue),
    scriptHash: legacy && 'b45620b6be296f0f6c1fab27b3446cabf388f2e17707482c4e5f26c677eceef1'
  });
}

async function checkRuntime(build, webBuilds, { receipt, names, matches, failure, scriptHash }) {
  // The private receipt binds the actual staged modules to this verified manifest.
  if (receipt) {
    if (!matches(receipt.rules) || receipt.manifest !== webBuildFingerprint(build)) throw failure();
    return;
  }
  if (!build.provenance.offlineHtml) {
    const rules = await digestRules(async name => {
      const asset = build.files.find(file => file.path === name);
      if (!asset || asset.bytes > 128 * 1024) throw failure();
      const chunks = [];
      for await (const chunk of webBuilds.archiveChunks(build, asset)) chunks.push(chunk);
      return Buffer.concat(chunks);
    }, names);
    if (!matches(rules)) throw failure();
    return;
  }
  if (!scriptHash || build.files.length !== 1) throw failure();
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
    if ((bytes += text.length) > 4 * 1024 * 1024) throw failure();
    code.push(text);
  }
  const script = normalize(Buffer.from(code.join(''), 'latin1'));
  const closing = '</script>\n</body></html>';
  if (!script.endsWith(closing) || createHash('sha256').update(script.slice(0, -closing.length)).digest('hex') !== scriptHash) throw failure();
}
