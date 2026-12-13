#!/usr/bin/env node
// Linux process fixture for testing the actual worker and its SDK boundaries.
// Mobile services and APK bytes are simulated. A real Godot executable can
// separately import, smoke-test, export and boot the Android resource pack.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, createWriteStream, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { ZipFile } from 'yazl';

const [, tool, ...args] = process.argv;
const dir = dirname(tool);
const mode = readFileSync(join(dir, 'mode'), 'utf8');
const meta = join(dir, 'application.json');
const read = () => JSON.parse(readFileSync(meta, 'utf8'));
const engine = process.env.GAMEBRAIN_TEST_PLAYER_PACK;
async function fixtureApk(project, output) {
  const archive = new ZipFile();
  const add = (name, bytes) => archive.addBuffer(Buffer.from(bytes), 'assets/' + name);
  add('project.binary', 'fixture only');
  for (const name of readdirSync(project, { recursive: true })) {
    if (name.startsWith('.') || name === 'smoke.gd') continue;
    if (/\.(?:glb|png|wav|svg)$/u.test(name)) {
      const type = name.endsWith('.glb') ? 'scn' : name.endsWith('.wav') ? 'sample' : 'ctex';
      const target = '.godot/imported/' + basename(name) + '-fixture.' + type;
      add(name + '.import', '[remap]\npath="res://' + target + '"\n');
      if (mode !== 'missing-sound' || name !== 'sounds/bell.wav') add(target, 'cooked');
    } else if (/\.(?:gd|tscn|json|bin|gdshader|gdshaderinc)$/u.test(name) || name === 'terrain-credits.txt') {
      if (mode === 'missing-data' && name === 'story.json') continue;
      const bytes = readFileSync(join(project, name));
      if (mode === 'changed-data' && name === 'story.json') bytes[0] ^= 1;
      add(name, bytes);
      if (mode === 'duplicate-data' && name === 'story.json') add(name, bytes);
    }
  }
  if (mode === 'extra-data') add('alternate-weather.json', '[]');
  archive.end();
  await pipeline(archive.outputStream, createWriteStream(output, { flags: 'wx' }));
}
const godot = (flags, cwd = dir) => {
  const text = execFileSync(engine, flags, { encoding: 'utf8', cwd, timeout: 90_000, maxBuffer: 4194304 });
  assert.doesNotMatch(text, /^(?:SCRIPT ERROR|ERROR):/mu);
  return text;
};
switch (basename(tool)) {
  case 'godot.mjs': {
    if (!args.includes('--export-debug')) {
      if (engine) process.stdout.write(godot(args, process.cwd()));
      else if (args.includes('--version')) console.log('4.7.fixture');
      else if (args.includes('res://preset-check.gd')) console.log('GameBrain verified the Godot export preset.');
      else assert.ok(args.includes('--import') || args.includes('res://smoke.gd'));
      break;
    }
    assert.equal(args.at(-2), 'Android');
    const project = args[args.indexOf('--path') + 1];
    const { startupMarker } = JSON.parse(readFileSync(join(project, 'gamebrain-godot.json')));
    const preset = readFileSync(join(project, 'export_presets.cfg'), 'utf8').split('[preset.2]')[1];
    assert.ok(preset.includes('platform="Android"') && preset.includes('package/signed=true'));
    const id = preset.match(/package\/unique_name="([^"]+)"/u)[1];
    if (engine && mode === 'normal') {
      const pack = join(dir, 'mobile.pck');
      godot(['--headless', '--path', project, '--export-pack', 'Android', pack]);
      const log = godot(['--headless', '--main-pack', pack, '--quit-after', '12']);
      assert.ok(log.includes(startupMarker), log);
      appendFileSync(join(dir, 'packs'), startupMarker + '\n');
    }
    const data = JSON.stringify({ id, startupMarker, type: 'fixture only' });
    writeFileSync(meta, data);
    await fixtureApk(project, args.at(-1));
    break;
  }
  case 'aapt2.mjs':
    console.log("package: name='" + (mode === 'wrong-app' ? 'dev.gamebrain.wrong' : read().id) + "'");
    console.log("native-code: 'x86_64'" + (mode === 'missing-arm' ? '' : " 'arm64-v8a'") + '\napplication-debuggable');
    break;
  case 'apksigner.mjs':
    console.log('Signer #1 certificate SHA-256 digest: ' + 'a'.repeat(64));
    break;
  case 'adb.mjs': {
    assert.deepEqual(args.slice(0, 2), ['-s', 'emulator-5584']);
    const call = args.slice(2).join(' ');
    const properties = { 'ro.kernel.qemu': '1', 'sys.boot_completed': '1', 'ro.product.cpu.abi': 'x86_64',
      'ro.build.version.sdk': mode === 'changed-api' ? '31' : '30' };
    if (mode === 'unsupported-abi') properties['ro.product.cpu.abi'] = 'x86';
    if (call.startsWith('shell getprop ')) console.log(properties[args.at(-1)]);
    else if (call.startsWith('shell pm list packages ')) {
      if (mode === 'occupied') console.log('package:' + read().id);
    } else if (call.startsWith('install --no-streaming ') || call === 'uninstall ' + read().id) {
      appendFileSync(join(dir, 'installations'), args[2] + ' ' + read().id + '\n');
      console.log('Success');
    } else if (call.startsWith('shell cmd package resolve-activity')) console.log(read().id + '/.Main');
    else if (call.startsWith('shell am start -W')) console.log('Status: ok');
    else if (call.startsWith('shell pidof -s')) console.log('401');
    else if (call.startsWith('logcat -d --pid 401')) console.log(mode === 'crash' ? 'ERROR: fixture failure' : read().startupMarker);
    else throw new Error(call);
    break;
  }
  default: throw new Error('Unexpected fixture tool.');
}
