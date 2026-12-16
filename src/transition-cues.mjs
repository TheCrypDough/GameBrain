import { delegationReport } from './creative-guide.mjs';
import { storySounds } from './story-game.mjs';
import { choice, required } from './studio-fields.mjs';

export const returnSounds = Object.fromEntries(Object.entries(storySounds).filter(([key]) => key !== 'none'));
export const returnAnchors = ['top', 'middle', 'bottom'].flatMap(row =>
  ['left', 'center', 'right'].map(col => row + '-' + col));

const assignments = {
  editor: [
    'Name the next destination in a marker and choose its position.',
    'Write the next action as a marker and choose where to show it.'
  ],
  'sound-effects-designer': [
    'Choose a preset for the destination and describe its source in a caption for muted play.',
    'Pick a preset to draw attention and echo the editor’s next action in the caption.'
  ],
  'playability-specialist': [
    'Compare the first input after Skip and full playback. Include a muted pass.',
    'Check whether the caption alone guides the same action as the marker. Test both exits.'
  ]
};
const checks = {
  input: 'Record the first input. Did it take you where you expected?',
  hesitation: 'Count how long you needed to choose your next action. Which hint helped sooner?',
  direction: 'Name the next destination before touching the controls. Was it clear both times?'
};
const guestChecks = {
  expectation: 'After they act, ask “What did you expect to happen?” Compare the answer with the result.',
  attention: 'Ask “What caught your attention first?” Let them point before you mention either cue.',
  recovery: 'If they hesitate, wait for a second attempt. Ask “What did you try differently?”'
};
const oneOf = values => ({ type: 'string', enum: values });
const label = { type: 'string', minLength: 1, maxLength: 60, description: 'Short text shown directly to the player.' };
export const cueLine = (value, name) => required(value, name, 60).replace(/\s+/gu, ' ');

// Make the decisions in the model. Render technical facts from the same
// catalog as the player so an invented setting cannot become a handoff.
export function transitionAdvice({ roleId, crew, canvasSource }) {
  const words = canvasSource?.returnLabels;
  const guest = canvasSource?.firstPlayId || canvasSource?.exitReplyId;
  const tests = guest ? guestChecks : checks;
  const properties = crew ? Object.fromEntries(crew.map(id => [id, oneOf(assignments[id])]))
    : roleId === 'editor' ? { landmark: words ? oneOf([words.landmark]) : label, position: oneOf(returnAnchors) }
    : roleId === 'sound-effects-designer' ? { sound: oneOf(words?.sound ? [words.sound] : Object.keys(returnSounds)), caption: words ? oneOf([words.caption]) : label }
    : roleId === 'playability-specialist' ? { check: oneOf(Object.keys(tests)), first: oneOf(['Skip', 'full playback']) } : null;
  if (!properties) throw new Error('Reopen the transition discussion with the saved team.');
  const format = { type: 'object', additionalProperties: false, properties, required: Object.keys(properties) };
  return { format, read(raw) {
    try {
      const values = JSON.parse(raw);
      if (Object.keys(values).length !== format.required.length) throw new Error();
      for (const [name, field] of Object.entries(properties)) {
        if (field.enum && !field.enum.includes(values[name])) throw new Error();
      }
      if (crew) return delegationReport(crew, raw);
      const answer = roleId === 'editor'
        ? `Try “${cueLine(values.landmark, 'Marker')}” at the ${values.position.replace('-', ' ')}. Check that the marker leaves the next action visible.`
        : roleId === 'sound-effects-designer'
        ? `Try ${returnSounds[values.sound]} with “${cueLine(values.caption, 'Caption')}”. Listen after Skip and full playback. On mute, check the caption alone.`
        : guest
        ? `With a new player, let them choose how to play. ${tests[values.check]} Then test ${values.first} yourself.`
        : `Start with ${values.first}, then try ${values.first === 'Skip' ? 'full playback' : 'Skip'} for each cue. ${tests[values.check]} Repeat on mute using the caption alone for the sound version.`;
      const checksToTry = roleId === 'playability-specialist' && (canvasSource?.returnComparisonId || canvasSource?.exitReplyId)
        ? [canvasSource.playerCheck, canvasSource.firstMoveCheck, canvasSource.recutCheck] : [];
      return { status: 'completed', answer: [...checksToTry, answer].filter(Boolean).join('\n') };
    } catch {
      throw new Error('Use the listed choices and short player-facing labels in the required JSON format.');
    }
  } };
}
