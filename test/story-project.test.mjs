import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { runGodotSmoke } from '../src/godot-smoke.mjs';
import { storyGame, storySounds, storyThemes, storyVersion } from '../src/story-game.mjs';
import { storyProject } from '../src/story-project.mjs';
import { storyWave } from '../src/story-wave.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

const executable = process.env.GAMEBRAIN_TEST_GODOT_MODEL;
const cues = Object.keys(storySounds).filter(cue => cue !== 'none');

test('illustrated story WAV exports cover every scored cue without clipping or silent replacements', () => {
  const fingerprints = new Set();
  for (const cue of cues) {
    const wav = storyWave(cue);
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
    assert.equal(wav.readUInt32LE(4), wav.length - 8);
    assert.equal(wav.toString('ascii', 8, 16), 'WAVEfmt ');
    assert.equal(wav.readUInt16LE(20), 1);
    assert.equal(wav.readUInt16LE(22), 1);
    assert.equal(wav.readUInt32LE(24), 24000);
    assert.equal(wav.readUInt16LE(34), 16);
    assert.equal(wav.readUInt32LE(40), wav.length - 44);
    let peak = 0;
    for (let offset = 44; offset < wav.length; offset += 2) peak = Math.max(peak, Math.abs(wav.readInt16LE(offset)));
    assert.ok(peak > 500 && peak < 32767, cue);
    fingerprints.add(createHash('sha256').update(wav).digest('hex'));
  }
  assert.equal(fingerprints.size, cues.length);
  assert.throws(() => storyWave('../anything'), /Unknown story sound/u);
});

test('Godot opens the private kit without import and exercises 3–6 decisions across all illustrated settings', { skip: !executable }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-native-story-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 4 }));
  const builds = createWebBuilds({ storageDirectory: join(root, 'web') });
  const included = new Set();
  for (const [i, theme] of Object.keys(storyThemes).entries()) {
    const game = { title: 'A "star" ' + theme, theme, objective: 'Light the beacon.', ending: 'Dawn breaks over the hill.',
      turns: Array.from({ length: i + 3 }, (_, n) => ({
        scene: n === 0 ? '🌕' : 'Window ' + n + ' is lit.',
        advance: 'Open ' + n, mistake: 'Wait ' + n, setback: 'The night grows colder.',
        ...(i && { sound: cues[(i * 3 + n) % cues.length] })
      })), ...(i && { endingSound: cues[i] }) };
    const build = await builds.assemble([{ path: 'index.html', content: Buffer.from(storyGame(game)) }],
      source => ({ ...source, storyEdit: { storyVersion } }));
    const { files } = await storyProject(builds, build, true);
    const directory = join(root, theme);
    for (const [name, content] of Object.entries(files)) {
      if (name.startsWith('sounds/')) included.add(name);
      const path = join(directory, name);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, content, { flag: 'wx' });
    }
    const config = JSON.parse(files['gamebrain-godot.json']);
    const checked = await runGodotSmoke({ directory, entry: config.smokeScript, executable });
    assert.ok(checked.output.includes(config.startupMarker));
    assert.ok(checked.output.includes(`${game.turns.length} decisions, ${theme}.`));
  }
  assert.deepEqual(included, new Set(cues.map(cue => 'sounds/' + cue + '.wav')));
});
