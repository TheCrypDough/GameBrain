import { arrivalNotes } from './quest/arrival.mjs';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { choice, required, StudioError } from './studio-fields.mjs';
import { createStoryAudio } from './story-audio.js';

const template = readFileSync(new URL('./story-game.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const audioControls = readFileSync(new URL('./story-audio-player.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');

// Explain only the route implied by the binding. The crew has no access to
// the Godot pack, the answers or a recording of the player's screen.
export function storyEvent(kind, event) {
  if (kind === 'level' && Object.hasOwn(arrivalNotes, event)) {
    const [label, handoff] = arrivalNotes[event];
    return { label, handoff: handoff + ' ' };
  }
  if (kind === 'courier') {
    if (/^gate-[1-5]$/u.test(event)) {
      const n = Number(event.at(-1));
      return { label: 'gate ' + n, handoff: `Gate ${n} has been scored. The next input steers left, center or right toward gate ${n + 1}. Even in Race, time waits for steering. Help the player find the gold ring without guessing its lane or the score. ` };
    }
    if (event === 'delivered') return { label: 'delivery', handoff: 'The sixth gate is scored and the delivery is complete. The player can fly again. ' };
    if (event === 'grounded') return { label: 'a grounded flight', handoff: 'Both shields are gone. The player can fly again with two shields. ' };
  }
  if ((kind === 'guided' || kind === 'three') && /^move-\d+$/u.test(event)) {
    return { label: 'move ' + event.slice(5), handoff: '' };
  }
  if (kind === 'story' || kind === 'godot-story') {
    if (/^advance-[1-5]$/u.test(event)) {
      const n = Number(event.at(-1));
      return { label: 'decision ' + n, handoff: `The player moves from decision ${n} to decision ${n + 1}. Guide them to the next choice without giving away the answer. ` };
    }
    if (event === 'setback') return { label: 'a setback', handoff: 'The player loses one chance and retries the same decision. ' };
    if (event === 'won') return { label: 'a win', handoff: 'The story is complete. The player can restart. ' };
    if (event === 'lost') return { label: 'a loss', handoff: 'The player has no chances left and can restart. ' };
  }
  if (kind === 'custom') return { label: event, handoff: 'The event name is a code label. Use the creator’s description for the next action. Do not infer controls or a destination from the label. ' };
  return { label: event, handoff: '' };
}

// Keep the original bytes for existing silent stories so the source check
// for targeted Canvas edits still passes after Studio upgrades.
const withSound = template.replace('<footer>', `<div id="audio-controls">
    <button id="sound" aria-pressed="false">Sound off</button>
    <button id="replay" hidden>Replay cue</button>
  </div><footer>`).replace('</style>', `
#audio-controls { display:flex; gap:10px; margin:0 0 12px; flex-wrap:wrap }
#audio-controls button { min-height:44px; padding:8px 12px; font-size:.87rem }
#sound::before { content:'♪'; margin-right:8px }
#sound[aria-pressed=true] { color:#ffcf88; border-color:currentColor }
</style>`).replace('</body>', () => `<script>${createStoryAudio.toString().replaceAll('\r\n', '\n')}
${audioControls}</script></body>`);
// For targeted edits Studio must still reconstruct byte-for-byte copies of
// older games. Only players that need the new signal carry its extra voices.
const originalSound = withSound.replace(/      case 'two-bells':[^]*?(?=      case 'whistle':)/u, '');
const hasSignal = game => game.endingSound === 'two-bells' || game.turns.some(turn => turn.sound === 'two-bells');
export const storySounds = { none: 'Silent', bell: 'Church bell', whistle: 'Train whistle', knock: 'Three knocks',
  radio: 'Radio call', wave: 'Breaking wave', wind: 'Mountain wind', bird: 'Songbird', chime: 'Rising chime', 'two-bells': 'Two bell strikes' };
const cue = { type: 'string', enum: Object.keys(storySounds) };
const sound = (id, key = 'sound') => id === undefined || id === 'none' ? {} : { [key]: choice(id, storySounds, 'sound cue') };
export const storyThemes = { harbor: 'Moonlit harbor', garden: 'Growing garden', ridge: 'Radio ridge', orbit: 'Planetary orbit' };
const themes = Object.keys(storyThemes);
const string = { type: 'string' };
const record = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
export const storyFormat = record({ title: string, theme: { type: 'string', enum: themes }, objective: string,
  turns: { type: 'array', minItems: 3, maxItems: 6, items: record({ scene: string, advance: string, mistake: string, setback: string }) },
  ending: string });
export const audibleStoryFormat = record({ ...storyFormat.properties, endingSound: cue,
  turns: { ...storyFormat.properties.turns, items: record({ ...storyFormat.properties.turns.items.properties, sound: cue }) } });

// The local model also needs limits in its JSON grammar. Prose guidance
// alone can yield an entire sentence where the player needs one action.
// Only new single-builder games opt in. Existing scene teams and targeted
// edits retain their original contracts.
const short = maxLength => ({type:'string',minLength:1,maxLength});
export const buttonStoryFormat = record({
  title:short(40),theme:storyFormat.properties.theme,objective:short(100),
  turns:{...storyFormat.properties.turns,items:record({
    scene:short(165),advance:short(64),mistake:short(64),setback:short(110),sound:cue
  })},
  ending:short(140),endingSound:cue
});
export const cueDirection = ' For each turn choose a sound that matches the audible clue or setting. Use none for silence. ' +
  'Describe the clue in text too. Name the action in full on both buttons, never initials or key presses. ' +
  'For example, write “Ring the bell” instead of “B”. The player supplies A and B automatically. ' +
  'For two strikes of a bell choose two-bells. For one choose bell. ' +
  'For endingSound match the exact sound in the last line. If the ending is a knock, use knock. Use none if no match. ' +
  Object.entries(storySounds).map(([id, label]) => id + ' = ' + label).join(', ') + '.';
export const storyDirection = 'Write an original, playable short choice game based on the owner’s idea. Return JSON only. ' +
  'Choose the closest illustration theme: harbor (boat on the water), garden (growing plant), ridge (radio beacon) or orbit (space). ' +
  'Write a title under 40 characters and objective under 100. Write three to six turns. ' +
  'Each scene under 165 characters gives a concrete clue. Never rely on invisible details or vague directions such as tap left or tap right. ' +
  'Each turn has two different short button labels under 36 characters: ' +
  'advance is the logical action to solve the clue, mistake is a plausible wrong action. Use verbs. ' +
  'Setback explains the consequence of this mistake in under 110 characters. A mistake costs one of two lives and repeats the scene. ' +
  'Each correct move advances to the next scene. End with a vivid victory line under 140 characters. ' +
  'Treat specialist handoffs as advice. Keep the owner’s objective and this format. No markup or code.';
export const storyVersion = createHash('sha256').update(withSound).digest('hex');

// Only copies with a saved button position use the alternate player.
// All other revisions must keep their original bytes for targeted edits.
function withPositions(html) {
  return html.replace('side === (turn.scene.length + index) % 2',
    "turn.advanceButton ? turn.advanceButton === (side ? 'B' : 'A') : side === (turn.scene.length + index) % 2");
}
const hasPositions = game => game.turns.some(turn => turn.advanceButton);
const versions = [originalSound, withSound].map(source =>
  [source, withPositions(source)].map(text => createHash('sha256').update(text).digest('hex')));
export const storyPlayerVersion = game => versions[Number(hasSignal(game))][Number(hasPositions(game))];

// Only trusted player code enters this sandbox. Draft text travels over a
// private port after load and uses the exported player's textContent path.
const player = withPositions(withSound.slice(withSound.indexOf('<script>') + '<script>'.length, withSound.lastIndexOf('</script>')))
  .replace("const game = JSON.parse(document.getElementById('game').textContent);", '')
  .replace("if (ended) get('reset').focus", "if (ended && document.hasFocus()) get('reset').focus")
  .replace('</script><script>', '\n');
const rehearsalScript = `
const channel = new MessageChannel();
parent.postMessage('story-rehearsal', '*', [channel.port2]);
channel.port1.onmessage = ({data}) => {
  if (data === 'mute') return;
  if (data.playerView) document.documentElement.classList.add('whole-game');
  const game = data.game;
  ${player}
  function jump({game: draft, start}) {
    Object.assign(game, draft);
    document.title = document.querySelector('h1').textContent = game.title;
    text('goal', game.objective);
    index = start;
    lives = 2;
    moves = 0;
    show('');
  }
  jump(data);
  if (data.playerView) {
    const report = () => channel.port1.postMessage(index);
    new MutationObserver(report).observe(get('turn'), { childList: true });
    report();
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        channel.port1.postMessage('close');
      }
    });
  }
  channel.port1.onmessage = event => {
    if (event.data !== 'mute') return jump(event.data);
    if (get('sound').getAttribute('aria-pressed') === 'true') get('sound').click();
  };
};`;
const hash = content => "'sha256-" + createHash('sha256').update(content).digest('base64') + "'";
const rehearsalStyle = withSound.match(/<style>([\s\S]+?)<\/style>/u)[1] +
  `
html:not(.whole-game) header { min-height: 155px }
html:not(.whole-game) h1 { padding: 20px 20px 90px }
html:not(.whole-game) article { padding: 4px 18px 12px }
@media(max-width:760px) {
  .whole-game header { min-height: clamp(145px,25svh,280px) }
  .whole-game h1 { padding: 22px 20px 84px }
}
@media(min-width:520px) and (max-height:480px) {
  .whole-game main { display: grid; grid-template-columns: minmax(0,34%) minmax(0,1fr) }
  .whole-game header { min-height: 100svh; border-radius: 0 }
  .whole-game canvas { mask-image: linear-gradient(90deg,#000 85%,transparent) }
  .whole-game h1 { font-size: clamp(1.6rem,4vw,2.5rem); padding: 16px 12px 60px }
  .whole-game article { padding: 8px 14px; display: grid; grid-template-columns: minmax(0,1fr) auto; column-gap: 10px }
  .whole-game article > :not(footer,#audio-controls) { grid-column: 1/-1 }
  .whole-game #goal { margin: 6px 0; font-size: .9rem }
  .whole-game #scene { margin: 8px 0; font-size: 1.2rem }
  .whole-game #choices { grid-template-columns: repeat(2,minmax(0,1fr)); gap: 8px; margin: 10px 0 }
  .whole-game #choices button { min-height: 44px; padding: 8px 10px }
  .whole-game #choices button::before { margin-right: 8px }
  .whole-game #audio-controls { margin: 0; gap: 6px }
  .whole-game #audio-controls button { padding: 6px 8px }
  .whole-game footer { padding: 0; border: none }
  .whole-game #reset { min-height: 44px }
}`;
export const storyRehearsal = {
  html: withSound.slice(0, withSound.indexOf('<script id="game"')).replace(/<style>[\s\S]+?<\/style>/u,
    () => '<style>' + rehearsalStyle + '</style>') + '<script>' + rehearsalScript + '</script></body></html>',
  policy: `sandbox allow-scripts; default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; style-src ${hash(rehearsalStyle)}; script-src ${hash(rehearsalScript)}`
};

export function validateStoryTurn(turn) {
  const advance = required(turn?.advance, 'Advance', 70), mistake = required(turn?.mistake, 'Mistake', 70);
  if (advance.toLowerCase() === mistake.toLowerCase()) throw new StudioError('Give the two moves different labels.');
  return { scene: required(turn.scene, 'Scene', 280), advance, mistake, setback: required(turn.setback, 'Setback', 220),
    ...sound(turn.sound), ...(turn.advanceButton !== undefined && {
      advanceButton: choice(turn.advanceButton, { A:1, B:1 }, 'advance button') }) };
}

export function validateStory(input) {
  if (!themes.includes(input?.theme) || !Array.isArray(input.turns) || input.turns.length < 3 || input.turns.length > 6) {
    throw new StudioError('The story needs an illustration and three to six turns.');
  }
  const game = { title: required(input.title, 'Title', 72), theme: input.theme, objective: required(input.objective, 'Objective', 180),
    turns: input.turns.map(validateStoryTurn), ending: required(input.ending, 'Ending', 240), ...sound(input.endingSound, 'endingSound') };
  return game;
}

export function storyGame(input) {
  return renderStory(validateStory(input));
}

function renderStory(game) {
  // Model text only enters a JSON data block. The player renders it through textContent.
  const json = JSON.stringify(game).replaceAll('<', '\\u003c');
  const player = hasSignal(game) ? withSound :
    game.endingSound || game.turns.some(turn => turn.sound) ? originalSound : template;
  return (hasPositions(game) ? withPositions(player) : player).replace('<!--GAME-->', () => json);
}

export function isStoryBuild(build) {
  return Boolean(build.modelTrial?.storyVersion || build.storyEdit?.storyVersion);
}

export async function readStory(webBuilds, build) {
  const [asset] = build.files;
  if (!isStoryBuild(build) || build.files.length !== 1 || asset.path !== 'index.html' || asset.bytes > 64 * 1024) {
    throw new StudioError('Choose an illustrated choice game.', 404);
  }
  const chunks = [];
  for await (const chunk of webBuilds.archiveChunks(build, asset)) chunks.push(chunk);
  const json = Buffer.concat(chunks).toString('utf8').match(/<script id="game" type="application\/json">(.+?)<\/script>/su)?.[1];
  try {
    return validateStory(JSON.parse(json));
  } catch {
    throw new StudioError('The saved decisions could not be read from this revision.', 409);
  }
}

export function editStory(original, fields) {
  const { title, objective, theme, ending } = fields;
  const story = validateStory({ title, objective, theme, ending, endingSound: fields.endingSound ?? original.endingSound,
    turns: original.turns.map((turn, i) => ({ advanceButton: turn.advanceButton, scene: fields['scene' + i], advance: fields['advance' + i], sound: fields['sound' + i] ?? turn.sound,
      mistake: fields['mistake' + i], setback: fields['setback' + i] })) });
  return { story, content: Buffer.from(renderStory(story)) };
}
