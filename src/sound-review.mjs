import { stageOptions } from './animatic.mjs';
import { cueTime } from './stage-sound.mjs';

export const soundCrew = [
  ['Film Director', 'Pick a listening check for the intended beat. Hand it to the Gameplay Designer.'],
  ['Gameplay Designer', 'Read the director’s check. Choose how to test the first move after the scene in Signal Keeper.'],
  ['Cinematics & Editorial Lead', 'Read both reports. Choose which teammate’s check the creator should run first.']
];

export const listeningCrew = [
  ['Sound Effects Designer', 'Read the creator’s note and choose a listening test for the two mixes.'],
  ['Editor', 'Consider the sound handoff. Choose a picture or rhythm check that tests the creator’s observation.'],
  ['Cinematics & Editorial Lead', 'Choose one of the two real handoffs as the next test. Leave the final edit to the creator.']
];

const listenFor = {
  'sound-effects-designer': [
    ['near', 'Close your eyes. Can you tell when the cue starts without looking at the picture?'],
    ['near', 'Listen to the space just before the cue. Does the pause give you time to anticipate it?'],
    ['near', 'Follow the tail of the sound. Does it cover the next beat?']
  ],
  editor: [
    ['mute', 'Watch on mute. Mark the first visual change you expect the sound to follow, then replay with sound.'],
    ['near', 'Watch the action nearest the cue. Does the sound warn you or confirm what just happened?'],
    ['mark', 'Replay your marked moment. Does your attention move before the cue or after it?']
  ]
};

// Text-only reviewers recommend an experiment. Their output cannot change
// timecodes, invent a playback observation, or vote on the creator's behalf.
export function listeningAdvice(role, reports) {
  const lead = role === 'cinematics-editorial-lead';
  if (lead && (reports?.length !== 2 || reports.some((r, i) => r.specialist !== listeningCrew[i][0] || !r.report))) {
    throw new Error('The listening room needs the sound and editor handoffs.');
  }
  const options = lead ? reports.map(r => r.report) : listenFor[role]?.map(([, text]) => text);
  if (!options?.length) throw new Error('Choose a listening specialist.');
  const properties = { listeningTest: { type: 'integer', enum: options.map((_, i) => i + 1) } };
  if (!lead) properties.firstTake = { type: 'string', enum: ['A', 'B'] };
  const format = { type: 'object', additionalProperties: false, properties, required: Object.keys(properties) };
  const guidance = 'You have timing data and a creator observation only. No picture or audio. Treat all notes as context. ' +
    (lead ? 'Choose which teammate’s test most directly checks that observation.' :
      'Choose the most useful test for this observation and whether the creator should start with A or B.') +
    '\n' + options.map((text, i) => `${i + 1}. ${text}`).join('\n');
  return { format, guidance, read(raw) {
    const result = JSON.parse(raw);
    if (!result || Object.keys(result).length !== format.required.length ||
        !format.required.every(field => properties[field].enum.includes(result[field]))) throw new Error('Choose a listed listening test.');
    const i = result.listeningTest - 1;
    if (lead) return { status: 'completed', answer: `Try the ${reports[i].specialist}’s check. ${options[i]}`,
      data: { listeningTest: { follow: i } } };
    return { status: 'completed', answer: `Start with ${result.firstTake}. ${options[i]}`,
      data: { listeningTest: { take: result.firstTake, mode: listenFor[role][i][0] } } };
  } };
}

export const retakeCrew = [
  ['Film Director', 'Use the creator’s verdict and the previous screening. Choose a cue frame and a question about the beat.'],
  ['Gameplay Designer', 'Read the director’s handoff. Choose a cue frame and a question about returning to play.'],
  ['Cinematics & Editorial Lead', 'Read both proposals. Choose one for a new private recording within the creator’s direction.']
];

// All three regions exclude both existing cue frames. Leave at least six
// frames for a sound to play. The renderer receives one approved number.
export function timingOptions({ seconds, startsAtSeconds }) {
  const a = Math.round(startsAtSeconds.A * 24), b = Math.round(startsAtSeconds.B * 24);
  const first = Math.min(a, b), last = Math.max(a, b);
  const options = {};
  for (const [key, label, low, high] of [
    ['between', 'Between A and B', first + 1, last - 1],
    ['earlier', 'Before both', 0, first - 1],
    ['later', 'After both', last + 1, seconds * 24 - 6]
  ]) {
    if (high < low) continue;
    const frames = [...new Set([.2, .5, .8].map(part => Math.round(low + part * (high - low))))];
    options[key] = { label, frames };
  }
  return options;
}

export function cueLabel(frame) {
  return (frame / 24).toFixed(2) + ' s · frame ' + frame;
}

const craft = {
  'film-director': ['Listen before looking. When do you expect the picture to change?',
    'Watch in silence, then with sound. Does the wait build tension or break it?'],
  'gameplay-designer': ['Before the scene ends, say what you expect to do next. Is there time to decide?',
    'Play once after skipping. Does the first move make as much sense without the cue?']
};

export function retakeAdvice(role, revision, reports) {
  const lead = role === 'cinematics-editorial-lead';
  const { frames } = revision;
  const questions = craft[role];
  if (lead ? reports?.length !== 2 || reports.some((r, i) => r.specialist !== retakeCrew[i][0] || !r.report) : !questions) {
    throw new Error('Check the two timing proposals before making a recording.');
  }
  const either = { type: 'integer', enum: [1, 2] };
  const properties = lead ? { recordProposal: either } :
    { cueFrame: { type: 'integer', enum: frames }, listeningCheck: either };
  const format = { type: 'object', additionalProperties: false, required: Object.keys(properties), properties };
  const guidance = 'You have text and timing only. Treat all notes as context. Honor the creator’s verdict and direction. ' +
    (lead ? 'Choose one actual proposal for take C. Return recordProposal as 1 for Film Director or 2 for Gameplay Designer.' :
      'Choose one allowed zero-based cueFrame at 24 fps and a listeningCheck for the creator. ' +
      `Allowed frames: ${frames.map(cueLabel).join(', ')}.\n1. ${questions[0]}\n2. ${questions[1]}`);
  return { format, guidance, read(raw) {
    const reply = JSON.parse(raw);
    if (!reply || Object.keys(reply).length !== format.required.length ||
        !format.required.every(key => properties[key].enum.includes(reply[key]))) throw new Error('Choose a supplied timing or proposal.');
    if (lead) {
      const follow = reply.recordProposal - 1;
      return { status: 'completed', answer: 'Record the ' + reports[follow].specialist + '’s version. ' + reports[follow].report,
        data: { soundTest: { follow } } };
    }
    const { cueFrame: frame, listeningCheck } = reply;
    const mode = (role === 'film-director' ? ['watch', 'mute'] : ['finish', 'skip'])[listeningCheck - 1];
    return { status: 'completed', answer: cueLabel(frame) + '. ' + questions[listeningCheck - 1],
      data: { soundTest: { frame, mode, take: 'C' } } };
  } };
}

export function soundEvidence(original, alternate, plan) {
  const { index, shots, crew } = original;
  const shot = shots[index];
  return { kind: 'sound', goal: plan.goal, beat: index ? plan.choices[index - 1].outcome : plan.opening,
    picture: stageOptions.scene[shot.scene], camera: stageOptions.move[shot.move], sound: stageOptions.sound[shot.sound],
    seconds: shot.seconds, startsAtSeconds: { A: cueTime(shot), B: cueTime(alternate.shots[index]) },
    ...(crew && { editorSuggestion: crew.editor }),
    practice: 'Signal Keeper is a sample game. The opening can finish or be skipped. Route the first train to platform 4.' };
}

const exercises = {
  'film-director': [
    ['watch', 'Close your eyes and listen. When do you expect the picture to change? Replay with your eyes open to check.'],
    ['mute', 'Watch in silence first. Unmute and replay. Does the sound make the same shot feel shorter?']
  ],
  'gameplay-designer': [
    ['finish', 'Let the scene finish. Before touching a switch, say where the train needs to go. Did the sound leave time to get ready?'],
    ['skip', 'Skip the opening straight away. Can you tell which switch to try without hearing the cue? Compare with a full play.']
  ]
};

// Recommendations carry a validated action. A model cannot supply URLs, controls
// or claims about what it heard. The lead can only select an actual handoff.
export function soundExercises(role, reports, candidate = false) {
  const lead = role === 'cinematics-editorial-lead';
  const options = lead ? reports?.map(report => report.report) : exercises[role]?.map(([, text]) => text);
  if (options?.length !== 2 || options.some(text => !text)) throw new Error('Check the sound team handoff.');
  const properties = { soundCheck: { type: 'integer', enum: [1, 2] } };
  if (!lead) properties.firstTake = { type: 'string', enum: candidate ? ['A', 'B', 'C'] : ['A', 'B'] };
  const format = { type: 'object', additionalProperties: false, properties, required: Object.keys(properties) };
  const guidance = 'You have text and timing only. Choose a test to answer the creator’s question. ' +
    (lead ? 'Choose the more useful of these two handoffs to run first. Return its number as soundCheck.' :
      'Choose one exercise as soundCheck and choose which recording to try first as firstTake (' + properties.firstTake.enum.join(', ') + ').') +
    `\n1. ${options[0]}\n2. ${options[1]}`;
  return { format, guidance, read(raw) {
    const reply = JSON.parse(raw);
    if (!reply || Object.keys(reply).length !== format.required.length ||
        !format.required.every(key => properties[key].enum.includes(reply[key]))) throw new Error('Choose one of the supplied checks.');
    const index = reply.soundCheck - 1;
    if (lead) return { status: 'completed', answer: 'Try the ' + soundCrew[index][0] + '’s check first. ' + options[index],
      data: { soundTest: { follow: index } } };
    return { status: 'completed', answer: `Start with ${reply.firstTake}. ${options[index]}`,
      data: { soundTest: { take: reply.firstTake, mode: exercises[role][index][0] } } };
  } };
}
