import { installCinematics } from './cinematic-player.mjs';
import { isStoryBuild, readStory } from './story-game.mjs';
import { isThreeGame } from './three-game.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { webBuildFingerprint } from './web-build.mjs';

const directory = 'gb-cinematics';
const loader = `<script src="${directory}/player.js"></script>`;
export const maxCues = 12;

function insertOnce(source, match, replacement) {
  if (!source.includes(match) || source.indexOf(match) !== source.lastIndexOf(match)) {
    throw new StudioError('This game uses a different player. Choose a compatible build before adding a cinematic.', 409);
  }
  return source.replace(match, () => replacement);
}

// Hook the actual state transition in a copy. Guessing from labels, button
// coordinates or elapsed time would also fire for ignored inputs.
function builtIn(source, kind) {
  const player = 'window.GameBrainCinematics';
  if (kind === 'story') {
    const step = "show(advances ? '' : turn.setback);";
    const story = insertOnce(source, step, step + '\n' +
      `      ${player}?.play(!lives ? 'lost' : index === count ? 'won' : advances ? 'advance-' + index : 'setback');`);
    if (!story.includes('function sceneAudio()')) return story;
    // The scene observer fires after show(). Stop any preceding cue, then
    // give the new clue its own space as control comes back to the player.
    const update = 'function update() {';
    return insertOnce(story, update, update + `
    if (${player}?.active) {
      player?.stop();
      ${player}.finished.then(update);
      return;
    }`);
  }
  if (kind === 'guided') {
    const step = 'get("action").onclick=()=>{turn++;render()};';
    return insertOnce(source, step, `get("action").onclick=()=>{turn++;render();${player}?.play('move-' + turn)};`);
  }
  if (kind === 'three') {
    const finish = "document.body.classList.add('done');";
    const move = "if (!done) el('result').textContent = 'Playing';";
    const clock = 'function frame(time) {';
    // The stock standalone Three player allows only inline code. Open its
    // own package for the player and video, leaving the host sandbox intact.
    const local = insertOnce(source, "default-src 'none'; script-src 'unsafe-inline';",
      "default-src 'none'; media-src 'self'; script-src 'self' 'unsafe-inline';");
    const withEnding = insertOnce(local, finish, finish +
      `\n    if (state === 'Won' || state === 'Lost') ${player}?.play(state.toLowerCase());`);
    const withMove = insertOnce(withEnding, move, `if (!done) {
        el('result').textContent = 'Playing';
        ${player}?.play('move-' + moves);
        if (${player}?.active) releaseAll();
      }`);
    return insertOnce(withMove, clock, clock + `\n    if (${player}?.active) { lastTime = time; return; }`);
  }
  return source;
}

export async function cinematicSource(webBuilds, build) {
  if (build.playableFilm || build.cinematic) throw new StudioError('Choose the original browser game.', 409);
  if (build.files.some(file => file.path.split('/')[0].toLowerCase() === directory)) {
    throw new StudioError('This export already contains the reserved gb-cinematics folder.', 409);
  }
  const index = build.files.find(file => file.path === 'index.html');
  if (!index || index.bytes > 8 * 1024 * 1024) throw new StudioError('Use a UTF-8 game entry page up to 8 MiB with separate assets.', 409);
  const chunks = [];
  for await (const chunk of webBuilds.archiveChunks(build, index)) chunks.push(chunk);
  let html;
  try { html = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)); }
  catch { throw new StudioError('Use a UTF-8 game entry page.', 409); }
  const head = /<head(?:\s[^>]*)?>/iu.exec(html);
  if (!head || /<script\b/iu.test(html.slice(0, head.index))) {
    throw new StudioError('Use an export with a head element before the game scripts.', 409);
  }
  const events = new Map();
  let kind = 'custom';
  if (isStoryBuild(build)) {
    kind = 'story';
    const game = await readStory(webBuilds, build);
    game.turns.slice(0, -1).forEach((turn, i) => events.set('advance-' + (i + 1), `Decision ${i + 1} · ${turn.advance}`));
    events.set('setback', 'Lose a chance and try again');
  } else if (isThreeGame(build)) {
    kind = 'three';
  } else if (html.includes('get("status").textContent=play(turn,art.getElementById("scene"));') &&
      html.includes('get("action").onclick=()=>{turn++;render()};')) {
    kind = 'guided';
  }
  if (kind === 'three' || kind === 'guided') events.set('move', 'After a move');
  if (kind === 'three' || kind === 'story') {
    events.set('won', 'Win the game');
    events.set('lost', 'Lose the game');
  }
  if (kind === 'custom') events.set('custom', 'Event from the game');
  const offset = html.search(/<script\b|<\/head\s*>/iu);
  if (offset < head.index + head[0].length) throw new StudioError('Use a game with a complete HTML head.', 409);
  const content = builtIn(html.slice(0, offset) + loader + html.slice(offset), kind);
  return { kind, events, content, fingerprint: webBuildFingerprint(build) };
}

function eventName(fields, i, events) {
  const type = fields['when' + i];
  if (!events.has(type)) throw new StudioError('Choose an event in this game.');
  if (type === 'move') {
    const move = fields['move' + i] ?? '';
    if (!/^[1-9]\d{0,5}$/u.test(move)) throw new StudioError('Enter a move number from 1 to 999999.');
    return 'move-' + move;
  }
  if (type === 'custom') {
    const name = fields['event' + i] ?? '';
    if (!/^[a-z][a-z0-9_.-]{0,63}$/iu.test(name)) throw new StudioError('Start the event with a letter. Use up to 64 letters, numbers, dots, hyphens or underscores.');
    return name;
  }
  return type;
}

export async function assembleCinematics({ projectId, revisionId, build, source, fields, store, webBuilds, libraryFiles }, save) {
  const label = required(fields.label, 'Revision label', 80);
  if (fields.fingerprint !== source.fingerprint) throw new StudioError('Review the saved game again.', 409);
  const entries = build.files.map(file => file.path === 'index.html' ? { path: file.path, content: Buffer.from(source.content) }
    : { path: file.path, source: { ...file, size: file.bytes },
        openVerified: (_, use) => webBuilds.withVerifiedAsset(build, file, use) });
  const files = new Map();
  const cues = [];
  if (Object.keys(fields).some(key => /^clip\d+$/u.test(key) && Number(key.slice(4)) >= maxCues)) {
    throw new StudioError(`Add up to ${maxCues} events.`);
  }
  for (let i = 0; i < maxCues; i++) {
    if (!fields['clip' + i]) continue;
    const event = eventName(fields, i, source.events);
    if (cues.some(cue => cue.event === event)) throw new StudioError('Choose a single video for each game event.');
    const versionId = fields['clip' + i];
    const pin = store.library.videoSource(projectId, versionId);
    const version = store.library.version(pin.asset_id, versionId);
    if (!files.has(versionId)) {
      const file = `clip-${files.size + 1}.${version.preview === 'video/mp4' ? 'mp4' : 'webm'}`;
      entries.push({ path: directory + '/' + file, source: version, openVerified: libraryFiles.withVerifiedVersion });
      files.set(versionId, file);
    }
    cues.push({ event, versionId, sha256: version.sha256, file: files.get(versionId) });
  }
  if (!cues.length) throw new StudioError('Pick a pinned video for at least one event.');
  const runtime = cues.map(({ event, file }) => [event, file]);
  const content = Buffer.from(`(${installCinematics.toString().replaceAll('\r\n', '\n')})(${JSON.stringify(runtime)});`);
  entries.push({ path: directory + '/player.js', content });
  return webBuilds.assemble(entries, assembled => {
    for (const { versionId, sha256 } of cues) {
      if (store.library.videoSource(projectId, versionId).sha256 !== sha256) throw new StudioError('Review the pinned video again.', 409);
    }
    return save(label, { ...assembled, cinematic: { revisionId, fingerprint: source.fingerprint, kind: source.kind, cues } });
  });
}
