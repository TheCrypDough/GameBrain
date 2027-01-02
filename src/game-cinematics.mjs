import { createHash } from 'node:crypto';
import {samplerShell} from './worlds/sampler.mjs';
import { levelFootage } from './levels/events.mjs';
import { isDeepStrictEqual } from 'node:util';
import { readFile } from 'node:fs/promises';
import { installCinematics, isGameEvent, observeReturns, returnPlayer } from './cinematic-player.mjs';
import { createStoryAudio } from './story-audio.js';
import { isStoryBuild, readStory } from './story-game.mjs';
import { cueLine, returnAnchors, returnSounds } from './transition-cues.mjs';
import { isThreeGame } from './three-game.mjs';
import { courierGame, courierOf } from './sky-courier.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';
import { copyAsset, webBuildFingerprint } from './web-build.mjs';
import { webVtt } from './captions.mjs';

const directory = 'gb-cinematics';

// Only a scene packaged at this exact event can open a Studio discussion.
export function savedCinematic(build, event) {
  const cue = build.cinematic?.cues.find(item => item.event === event);
  if (cue?.scene && build.files.some(item => item.path === directory + '/' + cue.file && item.sha256 === cue.sha256)) {
    return cue;
  }
}
const loader = `<script src="${directory}/player.js"></script>`;
export const maxCues = 12;

// Runs only inside the isolated copy of the original game. Keep the unbound
// player contract, even if a game tries to send an unusable name or a move.
function listenForEvents(valid) {
  const seen = new Set();
  function send(name) {
    if (parent !== window) parent.postMessage({ type: 'gamebrain:rehearsal', name }, location.origin);
  }
  window.GameBrainCinematics = Object.freeze({
    active: false, finished: undefined, reportMove() {},
    async play(name) {
      if (seen.size < 24 && valid(name) && !seen.has(name)) {
        seen.add(name);
        send(name);
      }
      return 'unbound';
    }
  });
  send(null);
}

export async function rehearsalEntry(webBuilds, build) {
  const source = await cinematicSource(webBuilds, build, 'custom');
  if (source.kind !== 'custom') throw new StudioError('Use the event list for this game.', 409);
  return source.content.replace(loader, () => `<script>(${listenForEvents.toString()})(${isGameEvent.toString()});</script>`);
}

// Hand the local reviewer the creator's goal, never the game export, its
// Library pins or the rest of the rehearsal. The source picker sets file scope.
export function cinematicReview(fields) {
  const name = required(fields.eventName, 'Cinematic event', 64);
  if (!isGameEvent(name)) throw new StudioError('Start the event with a letter. Use letters, numbers, dots, hyphens or underscores.');
  const goal = required(fields.moment, 'Game moment', 220);
  const question = `Play a scene here. ${goal}\n` +
    `At the accepted state change call window.GameBrainCinematics?.play('${name}') once. Use the engine’s browser bridge if needed. ` +
    'Guard input and pause gameplay and sound while active. Resume on completion, skip or error. Keep normal play without a clip. ' +
    'Preserve existing hooks. Explain the edit and how to test the next move. If the file lacks this transition, explain what is missing.';
  return { ...fields, question, proposeChange: 'yes', eventCheck: name };
}

export function checkedGameEvent(report, id, source) {
  const step = report.steps.at(-1);
  if (source.kind !== 'custom' || report.outcome !== 'passed' || report.revisionId !== id ||
      report.manifestSha256 !== source.fingerprint || report.passed !== report.steps.length || report.total !== report.passed ||
      step?.operation !== 'expect event' || !isGameEvent(step.value)) {
    throw new StudioError('Open a passing event check on this exact game revision.', 409);
  }
  return step.value;
}

const keeper = (await readFile(new URL('./signal-keeper.html', import.meta.url), 'utf8')).replaceAll('\r\n', '\n');

// Only the embedded rehearsal records the first move in the parent tab.
// No listener, network calls or project details travel with the offline game.
function firstMove() {
  let exit;
  return {
    begin() { exit = null; },
    show(_, reason, muted) { exit = { reason, muted }; },
    reportMove(action, result) {
      if (!exit) return;
      window.frameElement?.dispatchEvent(new CustomEvent('firstmove', { detail: { ...exit, action, result } }));
      exit = null;
    }
  };
}

// A first-time filmmaker can test both exits before owning a game. Only the
// bundled game runs on Studio's origin. Never insert a creator's game code.
export function sceneRehearsal(projectId, render, { embedded = false, recording } = {}) {
  const path = '/studio/projects/' + projectId + '/content/renders/' + render.id;
  const opening = { file: recording ? 'data:video/mp4;base64,' + recording : path + '/preview' };
  if (recording && (render.captions || embedded)) throw new StudioError('Only single rehearsal scenes can be played offline.', 409);
  if (render.captions) opening.captions = { file: path + '/captions', label: 'Captions', language: render.captions.language };
  const bindings = JSON.stringify([['shift.start', opening]]).replaceAll('<', '\\u003c');
  return keeperGame(bindings,embedded,Boolean(recording));
}

// A same-origin rehearsal receives a temporary movie URL from its Studio
// frame. No creator text, player code or media link is baked into the page.
export function takeRehearsal() {
  const source = `window.frameElement?.dataset.movie`;
  return keeperGame(`[['shift.start',{file:${source}}]]`,true,false,'blob:');
}

export function storySampler(bytes,words) {
  const source=samplerShell(keeper,bytes,words);
  const bindings="[['shift.start',{file:document.getElementById('picture').src}]]";
  return keeperGame(bindings,false,true,'data:',source);
}

function keeperGame(bindings,embedded,recording,media=recording?'data:':"'self'",source=keeper) {
  const observer = embedded ? `, (${firstMove.toString()})()` : '';
  const player = `(${installCinematics.toString()})(${bindings}${observer});`.replaceAll('\r\n', '\n');
  const html = source.replace('<script>', () => `<script>${player}</script><script>`);
  const hashes = pattern => [...html.matchAll(pattern)].map(([, text]) =>
    "'sha256-" + createHash('sha256').update(text).digest('base64') + "'").join(' ');
  // Include the player dialog's embedded stylesheet.
  const style = hashes(/<style>([\s\S]*?)<\/style>/gu);
  const scripts = hashes(/<script>([\s\S]*?)<\/script>/gu);
  const rules = `default-src 'none'; form-action 'none'; base-uri 'none'; media-src ${media}; style-src ${style}; script-src ${scripts}`;
  return { html: recording ? html.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${rules}">`) : html,
    policy: rules + `; frame-ancestors '${embedded ? 'self' : 'none'}'` };
}

function playerScript(cues) {
  // Package only playback settings. Keep proposal text, creator observations
  // and all Studio identifiers out of game code and the downloaded archive.
  const runtime = cues.map(({ event, file, scene }) => {
    const track = scene?.captions;
    return [event, track ? { file, captions: { file: track.file, language: track.language, label: track.language } } : file];
  });
  const returns = cues.filter(cue => cue.returnCue).map(({ event, returnCue }) => [event, returnCue]);
  const effects = returns.length ? `, (${returnPlayer.toString()})(${JSON.stringify(returns)}, ${createStoryAudio.toString()})` : '';
  const observer = `(${observeReturns.toString()})(${JSON.stringify(cues.map(cue => cue.event))}${effects})`;
  const script = `(${installCinematics.toString()})(${JSON.stringify(runtime)}, ${observer});`;
  return Buffer.from(script.replaceAll('\r\n', '\n'));
}


function insertOnce(source, match, replacement) {
  if (!source.includes(match) || source.indexOf(match) !== source.lastIndexOf(match)) {
    throw new StudioError('This game uses a different player. Choose a compatible build before adding a cinematic.', 409);
  }
  return source.replace(match, () => replacement);
}

// Existing Sky Courier builds include their route and scenery seed. Recognize
// an exported flight without Studio metadata only if the entire player matches.
async function isFlight(build, html) {
  const course = courierOf(build);
  if (course) {
    if (html === await courierGame(course, build.modelTrial.courierSeed)) return true;
    throw new StudioError('The saved flight differs from its course. Reopen the original game.', 409);
  }
  const data = html.match(/<script type="application\/json" id="route">([^<]{1,4096})<\/script>/u);
  if (!data) return false;
  try {
    const route = JSON.parse(data[1]);
    return html === await courierGame(route, route.seed);
  } catch { return false; }
}

function flightPlayer(html) {
  // Transform only the verified game script. The creator may have typed
  // something that looks like source code in a title or delivery.
  const offset = html.indexOf('<script>/* Three.js');
  if (offset < 0) throw new StudioError('Choose a compatible flight before adding a cinematic.', 409);
  let game = html.slice(offset);
  const after = (mark, code) => { game = insertOnce(game, mark, mark + '\n' + code); };
  after('function steer(index) {', '    if (window.GameBrainCinematics?.active) return;');
  after('target = index;', `    window.GameBrainCinematics?.reportMove?.('Steer ' + lanes[index],
      'Gate ' + (gate + 1) + ' · ' + score + ' points · Shields ' + shields);`);
  after('gate = score = combo = 0; shields = 2; current = target = 1;',
    `    window.GameBrainCinematics?.reportMove?.('Restart', race ? 'Race · Gate 1' : 'Flight · Gate 1');`);
  after('function frame(time) {', '    if (window.GameBrainCinematics?.active) { lastTime = time; return; }');
  // Score exactly once, before opening the scene. A bound crossing replaces
  // the short gate tone. An unbound one keeps normal continuous Race timing.
  game = insertOnce(game, 'cue(392 * 2 ** (combo / 6));', '');
  game = insertOnce(game, 'combo = 0; cue(95);', 'combo = 0;');
  after('current = target; startTime = time;', `    const film = window.GameBrainCinematics;
    const viewing = film?.play(finished ? (shields ? 'delivered' : 'grounded') : 'gate-' + gate);
    if (film?.active) {
      active = false;
      viewing.then(() => {
        if (race && !finished) drawHud('Steer to resume race');
        (finished ? el('again') : controls[current]).focus({ preventScroll: true });
      });
    } else cue(hit ? 392 * 2 ** (combo / 6) : 95);`);
  return html.slice(0, offset) + game;
}

// Hook the actual state transition in a copy. Guessing from labels, button
// coordinates or elapsed time would also fire for ignored inputs.
function builtIn(source, kind) {
  if (kind === 'courier') return flightPlayer(source);
  const player = 'window.GameBrainCinematics';
  const report = player + '?.reportMove?.';
  const restart = `${report}('Restart', 'Back at start');`;
  // Earlier exports can lack the optional action hooks. Leave those games playable.
  const onReset = (html, reset) => html.includes(reset) ? insertOnce(html, reset, reset + restart) : html;
  if (kind === 'story') {
    const step = "show(advances ? '' : turn.setback);";
    const reset = 'function restart() {';
    const story = insertOnce(onReset(source, reset), step, step + `
      ${report}(advances ? turn.advance : turn.mistake, !lives ? 'Lost' : index === count ? 'Won' :
        advances ? 'Decision ' + (index + 1) : 'Lost a chance');
      ${player}?.play(!lives ? 'lost' : index === count ? 'won' : advances ? 'advance-' + index : 'setback');`);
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
    const reset = 'get("reset").onclick=()=>{';
    return insertOnce(onReset(source, reset), step, `get("action").onclick=()=>{
      turn++;render();${report}(get("action").textContent, 'Move ' + turn);${player}?.play('move-' + turn)
    };`);
  }
  if (kind === 'three') {
    const finish = "document.body.classList.add('done');";
    const move = "if (!done) el('result').textContent = 'Playing';";
    const clock = 'function frame(time) {';
    // The stock standalone Three player allows only inline code. Open its
    // own package for the player and video, leaving the host sandbox intact.
    const local = insertOnce(source, "default-src 'none'; script-src 'unsafe-inline';",
      "default-src 'none'; media-src 'self'; script-src 'self' 'unsafe-inline';");
    // A move can win or lose inside its handler, before the move counter advances.
    const act = 'g[name](...args);';
    // Three itself has several reset functions. Target the game that releases
    // held controls, leaving the renderer and its counters untouched.
    const reset = local.match(/function reset\(\) \{\r?\n    releaseAll\(\);/u)?.[0];
    const withReset = reset ? onReset(local, reset) : local;
    const tracked = insertOnce(withReset, clock, 'let cueAction; ' + clock);
    const withAction = tracked.includes(act) ? insertOnce(tracked, act,
      `cueAction = name === 'tap' ? 'Tap scene' : el(name)?.textContent; ${act}`) : tracked;
    const withEnding = insertOnce(withAction, finish, finish + `
    if (state === 'Won' || state === 'Lost') {
      if (cueAction) ${report}(cueAction, state);
      ${player}?.play(state.toLowerCase());
    }`);
    const withMove = insertOnce(withEnding, move, `if (!done) {
        el('result').textContent = 'Playing';
        ${report}(cueAction, 'Move ' + moves);
        ${player}?.play('move-' + moves);
        if (${player}?.active) releaseAll();
      }
      cueAction = undefined;`);
    return insertOnce(withMove, clock, clock + `\n    if (${player}?.active) { lastTime = time; return; }`);
  }
  return source;
}

export async function cinematicSource(webBuilds, build, previousKind) {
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
  // Godot's Web template declares the story length. Treat this as a menu
  // hint only. Its own GDScript sends the events without an HTML rewrite.
  const headEnd = html.search(/<\/head\s*>/iu);
  const godotStory = headEnd > head.index && build.files.some(file => file.path === 'index.pck') &&
    build.files.some(file => file.path === 'index.wasm') &&
    html.slice(head.index, headEnd).match(/<meta name='gamebrain-story-v1' content='([3-6])'>/u);
  // Like the Godot marker this is a vocabulary hint only. Never grant
  // permissions, alter a game's content policy or claim an event was seen.
  const registered=headEnd>head.index&&html.slice(head.index,headEnd)
    .match(/<meta name="gamebrain-level-v1" content="([a-z]+)">/u);
  const level=registered&&levelFootage(registered[1]);
  let kind = 'custom';
  if (isStoryBuild(build)) {
    kind = 'story';
    const game = await readStory(webBuilds, build);
    game.turns.slice(0, -1).forEach((turn, i) => events.set('advance-' + (i + 1), `Decision ${i + 1} · ${turn.advance}`));
    events.set('setback', 'Lose a chance and try again');
  } else if (godotStory) {
    kind = 'godot-story';
    for (let i = 1; i < Number(godotStory[1]); i++) events.set('advance-' + i, `Decision ${i} · Reach decision ${i + 1}`);
    events.set('setback', 'Lose a chance and try again');
  } else if (level) {
    kind = 'level';
    for (const [event,label] of level) events.set(event,label);
  } else if (isThreeGame(build)) {
    kind = 'three';
  } else if (previousKind !== 'custom' && await isFlight(build, html)) {
    kind = 'courier';
    for (let gate = 1; gate <= 5; gate++) events.set('gate-' + gate, `Gate ${gate} · Before gate ${gate + 1}`);
    events.set('delivered', 'Delivery complete');
    events.set('grounded', 'Grounded · Both shields lost');
  } else if (html.includes('get("status").textContent=play(turn,art.getElementById("scene"));') &&
      html.includes('get("action").onclick=()=>{turn++;render()};')) {
    kind = 'guided';
  }
  if (kind === 'three' || kind === 'guided') events.set('move', 'After a move');
  if (kind === 'three' || kind === 'story' || kind === 'godot-story') {
    events.set('won', 'Win the game');
    events.set('lost', 'Lose the game');
  }
  if (kind === 'custom') events.set('custom', 'Event from the game');
  const offset = html.search(/<script\b|<\/head\s*>/iu);
  if (offset < head.index + head[0].length) throw new StudioError('Use a game with a complete HTML head.', 409);
  const content = builtIn(html.slice(0, offset) + loader + html.slice(offset), kind);
  return { kind, events, content, fingerprint: webBuildFingerprint(build) };
}

export function cinematicEvent(fields, i, events) {
  const type = fields['when' + i];
  if (!events.has(type)) throw new StudioError('Choose an event in this game.');
  if (type === 'move') {
    const move = fields['move' + i] ?? '';
    if (!/^[1-9]\d{0,5}$/u.test(move)) throw new StudioError('Enter a move number from 1 to 999999.');
    return 'move-' + move;
  }
  if (type === 'custom') {
    const name = fields['event' + i] ?? '';
    if (!isGameEvent(name)) throw new StudioError('Start the event with a letter. Use up to 64 letters, numbers, dots, hyphens or underscores.');
    return name;
  }
  return type;
}

export function cinematicScenes(store, projectId, previous, incoming, track) {
  const scenes = new Map();
  function include(id, expected) {
    const scene = store.content.gameScene(projectId, id);
    if ((scene.captions?.sha256 ?? '') !== (expected ?? '')) {
      throw new StudioError('The caption track does not match. Reopen the finished cut.', 409);
    }
    scenes.set(id, scene);
  }
  for (const cue of previous?.cues ?? []) {
    if (cue.scene && !scenes.has(cue.versionId) && store.library.videoSource(projectId, cue.versionId, { optional: true })) {
      include(cue.versionId, cue.scene.captions?.sha256);
    }
  }
  if (incoming) include(incoming, track);
  return scenes;
}

export async function assembleCinematics({ projectId, revisionId, build, source, fields, store, webBuilds, libraryFiles, previous, scenes, pendingVideos }, save) {
  const label = required(fields.label, 'Revision label', 80);
  if (fields.fingerprint !== source.fingerprint) throw new StudioError('Review the saved game again.', 409);
  const entries = build.files.map(file => file.path === 'index.html' ? { path: file.path, content: Buffer.from(source.content) }
    : copyAsset(webBuilds, build, file));
  const files = new Map();
  const included = new Map();
  const offlineTracks = {};
  const cues = [];
  if (Object.keys(fields).some(key => /^clip\d+$/u.test(key) && Number(key.slice(4)) >= maxCues)) {
    throw new StudioError(`Add up to ${maxCues} events.`);
  }
  for (let i = 0; i < maxCues; i++) {
    if (!fields['clip' + i]) continue;
    const event = cinematicEvent(fields, i, source.events);
    if (cues.some(cue => cue.event === event)) throw new StudioError('Choose a single video for each game event.');
    const versionId = fields['clip' + i];
    // An incoming set is staged on disk. Its pins and revision are committed together by keepGame.
    const pending = pendingVideos?.get(versionId);
    const pin = pending ? null : store.library.videoSource(projectId, versionId);
    const version = pending ?? store.library.version(pin.asset_id, versionId);
    if (!files.has(versionId)) {
      const file = `clip-${files.size + 1}.${version.preview === 'video/mp4' ? 'mp4' : 'webm'}`;
      entries.push({ path: directory + '/' + file, source: version, openVerified: libraryFiles.withVerifiedVersion });
      files.set(versionId, file);
      const scene = scenes?.get(versionId);
      if (scene) {
        const snapshot = { durationSeconds: scene.durationSeconds };
        if (scene.captions) {
          const { language, label, sha256 } = scene.captions;
          const name = 'clip-' + files.size + '.vtt';
          entries.push({ path: directory + '/' + name, content: Buffer.from(webVtt(scene.captions)) });
          offlineTracks[name] = scene.captions.cues.map(cue => [cue.start, cue.end, cue.text]);
          snapshot.captions = { file: name, language, label, sha256 };
        }
        included.set(versionId, snapshot);
      }
    }
    const returnCue = fields.clearCues !== 'yes' && previous?.cues.find(item => item.event === event)?.returnCue;
    const scene = included.get(versionId);
    cues.push({ event, versionId, sha256: version.sha256, file: files.get(versionId),
      ...(scene && { scene }), ...(returnCue && { returnCue }) });
  }
  if (!cues.length) throw new StudioError('Pick a pinned video for at least one event.');
  // Browsers can block adjacent VTT files when opening an export from disk.
  // Keep timed text in the entry page so a return-cue variant also retains it.
  if (Object.keys(offlineTracks).length) {
    const data = JSON.stringify(offlineTracks).replaceAll('<', '\\u003c');
    const entry = entries.find(file => file.path === 'index.html');
    entry.content = Buffer.from(source.content.replace(loader, () =>
      '<script type="application/json" id="gb-cinematic-tracks">' + data + '</script>' + loader));
  }
  entries.push({ path: directory + '/player.js', content: playerScript(cues) });
  return webBuilds.assemble(entries, assembled => {
    for (const { versionId, sha256 } of cues) {
      if ((pendingVideos?.get(versionId) ?? store.library.videoSource(projectId, versionId)).sha256 !== sha256) throw new StudioError('Review the pinned video again.', 409);
    }
    return save(label, { ...assembled, cinematic: { revisionId, fingerprint: source.fingerprint, kind: source.kind, cues } });
  });
}

export function returnProposal(store, projectId, revisionId, { fromMission, fromTask }) {
  if (!fromMission && !fromTask) return;
  if (!fromMission || !fromTask) throw new StudioError('Choose a complete transition proposal.', 409);
  const options = ['0', '1'].map(option => store.missions.canvasOption(projectId, { fromMission, fromTask, option }));
  const { source, team } = options[0].canvasReplyPlan;
  if (!source.transition || source.canvasReference?.revisionId !== revisionId || team?.missionId !== fromMission) {
    throw new StudioError('Open the transition discussion on this game revision.', 409);
  }
  return { fromMission, fromTask, event: source.transition, options: options.map(item => item.selected) };
}

// Offer a controlled replay only when one event changed. Clip numbers
// depend on packaging order, so compare the media and timed text by digest.
export function revisedScene(previous, next) {
  if (!previous || previous.revisionId !== next.revisionId || previous.fingerprint !== next.fingerprint ||
      previous.kind !== next.kind || previous.cues.length !== next.cues.length) return;
  let change;
  for (const cue of next.cues) {
    const old = previous.cues.find(item => item.event === cue.event);
    if (!old || !isDeepStrictEqual(old.returnCue, cue.returnCue)) return;
    const picture = old.sha256 !== cue.sha256;
    const captions = old.scene?.captions?.sha256 !== cue.scene?.captions?.sha256;
    if (!picture && !captions) continue;
    if (change) return;
    change = { event: cue.event, picture, captions, before: old.scene?.durationSeconds, after: cue.scene?.durationSeconds };
  }
  return change;
}

export function returnPlan({ revisionId, build, proposal, fields, earlier }) {
  const change = build.cinematic?.recut;
  if (fields.retestOf !== undefined) {
    if (!earlier || proposal || fields.retestOf !== change?.id || earlier.id !== change.id || earlier.event !== change.event ||
        Object.keys(fields).some(key => !['retestOf', 'name', 'fingerprint', 'id'].includes(key))) {
      throw new StudioError('Reopen the revised scene to repeat the saved test.', 409);
    }
    fields = { ...fields, event: earlier.event, landmark: earlier.visual.label, anchor: earlier.visual.anchor,
      sound: earlier.audio.sound, caption: earlier.audio.label };
  }
  const { id, event } = fields;
  const fingerprint = webBuildFingerprint(build);
  if (fields.fingerprint !== fingerprint || !build.cinematic?.cues.some(item => item.event === event) ||
      (proposal && proposal.event !== event)) throw new StudioError('Choose an event from this saved game.', 409);
  const name = cueLine(fields.name, 'Comparison name');
  if (!returnAnchors.includes(fields.anchor)) throw new StudioError('Choose a marker position.');
  const visual = { kind: 'landmark', label: cueLine(fields.landmark, 'Marker text'), anchor: fields.anchor };
  const audio = { kind: 'sound', label: cueLine(fields.caption, 'Caption'),
    sound: choice(fields.sound, returnSounds, 'sound cue') };
  const origin = { id, revisionId, fingerprint, event, ...(fields.retestOf && { recut: change }), ...(proposal &&
    { fromMission: proposal.fromMission, fromTask: proposal.fromTask }) };
  const signature = createHash('sha256').update(JSON.stringify([origin, name, visual, audio])).digest('hex');
  return { pair: { ...origin, signature }, name, visual, audio };
}

// Use the exact packaged clip, even after its Library pin changes. The nested
// assembly retains both snapshots only when the single SQLite write succeeds.
export async function assembleReturnPair(webBuilds, build, { pair, visual, audio }, save) {
  await webBuilds.verify(build);
  const variant = (returnCue, done) => assembleReturnCue(webBuilds, build, pair.event, returnCue, done, pair);
  return variant(visual, left => variant(audio, right => save(left, right)));
}

// The caller verifies the source build. A single change has its own
// comparison and must never inherit the marker-vs-sound scoring form.
export function assembleReturnCue(webBuilds, build, event, returnCue, save, pair) {
  const script = directory + '/player.js';
  if (!build.files.some(item => item.path === script)) throw new StudioError('The cinematic player is missing.', 409);
  const { recut, pair: previous, ...cinematic } = build.cinematic;
  const cues = cinematic.cues.map(cue => cue.event === event ? { ...cue, returnCue } : cue);
  const entries = build.files.map(file => file.path === script
    ? { path: script, content: playerScript(cues) } : copyAsset(webBuilds, build, file));
  return webBuilds.assemble(entries, candidate => save({ ...candidate, cinematic: { ...cinematic, cues, ...(pair && { pair }) } }));
}
