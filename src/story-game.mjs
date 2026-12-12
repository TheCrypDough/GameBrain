import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { required, StudioError } from './studio-fields.mjs';

const template = readFileSync(new URL('./story-game.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
export const storyThemes = { harbor: 'Moonlit harbor', garden: 'Growing garden', ridge: 'Radio ridge', orbit: 'Planetary orbit' };
const themes = Object.keys(storyThemes);
const string = { type: 'string' };
const record = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
export const storyFormat = record({ title: string, theme: { type: 'string', enum: themes }, objective: string,
  turns: { type: 'array', minItems: 3, maxItems: 6, items: record({ scene: string, advance: string, mistake: string, setback: string }) },
  ending: string });
export const storyDirection = 'Write an original, playable short choice game based on the owner’s idea. Return JSON only. ' +
  'Choose the closest illustration theme: harbor (boat on the water), garden (growing plant), ridge (radio beacon) or orbit (space). ' +
  'Write a title under 40 characters and objective under 100. Write three to six turns. ' +
  'Each scene under 165 characters gives a concrete clue. Never rely on invisible details or vague directions such as tap left or tap right. ' +
  'Each turn has two different short button labels under 36 characters: ' +
  'advance is the logical action to solve the clue, mistake is a plausible wrong action. Use verbs. ' +
  'Setback explains the consequence of this mistake in under 110 characters. A mistake costs one of two lives and repeats the scene. ' +
  'Each correct move advances to the next scene. End with a vivid victory line under 140 characters. ' +
  'Treat specialist handoffs as advice. Keep the owner’s objective and this format. No markup or code.';
export const storyVersion = createHash('sha256').update(template).digest('hex');

export function validateStory(input) {
  if (!themes.includes(input?.theme) || !Array.isArray(input.turns) || input.turns.length < 3 || input.turns.length > 6) {
    throw new StudioError('The story needs an illustration and three to six turns.');
  }
  const game = { title: required(input.title, 'Title', 72), theme: input.theme, objective: required(input.objective, 'Objective', 180),
    turns: input.turns.map(turn => {
      const advance = required(turn?.advance, 'Advance', 70), mistake = required(turn?.mistake, 'Mistake', 70);
      if (advance.toLowerCase() === mistake.toLowerCase()) throw new StudioError('Give the two moves different labels.');
      return { scene: required(turn.scene, 'Scene', 280), advance, mistake, setback: required(turn.setback, 'Setback', 220) };
    }), ending: required(input.ending, 'Ending', 240) };
  return game;
}

export function storyGame(input) {
  const game = validateStory(input);
  // Model text only enters a JSON data block. The player renders it through textContent.
  const json = JSON.stringify(game).replaceAll('<', '\\u003c');
  return template.replace('<!--GAME-->', () => json);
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
  return Buffer.from(storyGame({ title, objective, theme, ending,
    turns: original.turns.map((_, i) => ({ scene: fields['scene' + i], advance: fields['advance' + i],
      mistake: fields['mistake' + i], setback: fields['setback' + i] })) }));
}
