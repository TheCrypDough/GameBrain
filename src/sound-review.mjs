import { stageOptions } from './animatic.mjs';
import { cueTime } from './stage-sound.mjs';

export const soundCrew = [
  ['Film Director', 'Pick a listening check for the intended beat. Hand it to the Gameplay Designer.'],
  ['Gameplay Designer', 'Read the director’s check. Choose how to test the first move after the scene in Signal Keeper.'],
  ['Cinematics & Editorial Lead', 'Read both reports. Choose which teammate’s check the creator should run first.']
];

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
export function soundExercises(role, reports) {
  const lead = role === 'cinematics-editorial-lead';
  const options = lead ? reports?.map(report => report.report) : exercises[role]?.map(([, text]) => text);
  if (options?.length !== 2 || options.some(text => !text)) throw new Error('Check the sound team handoff.');
  const properties = { soundCheck: { type: 'integer', enum: [1, 2] } };
  if (!lead) properties.firstTake = { type: 'string', enum: ['A', 'B'] };
  const format = { type: 'object', additionalProperties: false, properties, required: Object.keys(properties) };
  const guidance = 'You have text and timing only. Choose a test to answer the creator’s question. ' +
    (lead ? 'Choose the more useful of these two handoffs to run first. Return its number as soundCheck.' :
      'Choose one exercise as soundCheck and choose which recording to try first as firstTake (A or B).') +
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
