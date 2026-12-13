import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { ZipFile } from 'yazl';
import { readStory } from './story-game.mjs';
import { storyWave } from './story-wave.mjs';
import { addPlayerAndroidPreset } from './player-android.mjs';
import { webBuildFingerprint } from './web-build.mjs';

const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const runtime = ['project.godot', 'story.tscn', 'story.gd', 'illustration.gd', 'smoke.gd', 'export_presets.cfg', 'README.md'];

export async function storyProject(webBuilds, build, native, { desktopOnly = false } = {}) {
  const game = await readStory(webBuilds, build);
  // Use the browser's UTF-16 ordering once, before crossing into a Unicode code point runtime.
  const turns = game.turns.map((turn, i) => ({ ...turn, advanceButton: (turn.scene.length + i) % 2 ? 'B' : 'A' }));
  const story = json({ schema: 1, ...game, turns, chances: 2 });
  if (!native) return { story };
  const files = { 'story.json': story };
  for (const name of runtime) {
    const source = await readFile(new URL('./story-godot/' + name, import.meta.url), 'utf8');
    files[name] = Buffer.from(source.replaceAll('\r\n', '\n'));
  }
  const cues = new Set([...turns.map(turn => turn.sound), game.endingSound].filter(Boolean));
  if (!desktopOnly) addPlayerAndroidPreset(files, webBuildFingerprint(build), 'story');
  for (const cue of cues) files['sounds/' + cue + '.wav'] = storyWave(cue);
  files['gamebrain-godot.json'] = json({ smokeScript: 'smoke.gd', startupMarker: 'GameBrain story ready.' });
  files['story-build.json'] = json({ schema: 1, engine: 'Godot 4', browserFingerprint: webBuildFingerprint(build),
    sourceSha256: build.files[0].sha256, files: Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, sha(bytes)])) });
  return { story, files };
}

export async function downloadStoryProject(response, revisionId, { story, files }) {
  response.setHeader('Content-Disposition', `attachment; filename="gamebrain-story-${revisionId}.${files ? 'zip' : 'json'}"`);
  response.setHeader('Content-Type', files ? 'application/zip' : 'application/json');
  if (!files) return response.end(story);
  const archive = new ZipFile();
  archive.on('error', error => archive.outputStream.destroy(error));
  const mtime = new Date('2000-01-01T00:00:00Z');
  for (const [path, bytes] of Object.entries(files)) archive.addBuffer(bytes, path, { mtime, forceDosTimestamp: true });
  archive.end();
  await pipeline(archive.outputStream, response);
}
