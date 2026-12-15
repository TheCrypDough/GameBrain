import { findSpecialist } from './specialist-roster.mjs';

export const transitionTeam = ['editor', 'sound-effects-designer', 'playability-specialist'];

// Editable starting points for existing Canvas questions. These descriptions
// are examples of the work to ask for, never simulated agent replies.
export const creativeGuides = {
  game: {
    lead: 'game-systems-lead',
    name: 'Game', title: 'What will the player try first?',
    lesson: 'Start with one action and a visible response. If a new player can tell what changed, you have a mechanic worth testing.',
    team: [
      ['gameplay-designer', 'Define the first move and how the world responds.'],
      ['playability-specialist', 'Find where a first-time player might get stuck.']
    ],
    question: 'Use my brief to teach me how to design the first playable moment. From your own specialty, describe one move, the feedback it needs and one thing to watch for in a first playtest. Explain why it matters in plain language.',
    focus: 'Compare two ways to prototype the first action. Name each option for the control or feedback that changes. Give each one short planning task. Say what the tester should try and how I can judge the result.'
  },
  film: {
    lead: 'cinematics-editorial-lead',
    name: 'Film or video', title: 'What should the audience notice?',
    lesson: 'Try a cut just before a sound, then just after it. The first can build anticipation. The second gives the viewer time to react.',
    team: [
      ['film-director', 'Choose what the viewer should see and feel.'],
      ['editor', 'Decide when to cut and what changes if you wait.'],
      ['sound-effects-designer', 'Place a sound or a moment of silence against the cut.']
    ],
    question: 'Using my brief, teach me how to stage one moment. From your specialty, suggest a specific shot, edit or sound cue. Explain its effect in plain language and tell me what to look or listen for when I compare it with another version.',
    focus: 'Compare two cuts titled “Picture first” and “Sound first”. Give each one short planning task. Say what to pass to the other craft and what to watch or listen for when I compare them.'
  },
  audience: {
    lead: 'marketing-audience-lead',
    name: 'Audience', title: 'Who would want to see more?',
    lesson: 'Try two ways to describe the same moment. Ask what someone expects to do or see next. Their answer tells you whether your pitch fits the idea.',
    team: [
      ['audience-researcher', 'Suggest who might care and what would change your mind.'],
      ['positioning-strategist', 'Turn a specific moment into a promise you can test.']
    ],
    question: 'Who might want to see or play my idea? Quote one moment exactly. Explain what question it raises for that audience. Keep only the people, actions, sights and sounds in my brief. Help me test a pitch alone. Treat interest as a guess.',
    focus: 'Compare two audiences by what they enjoy. For each pitch, quote one moment from this brief and ask a question about it. Leave invented details out. Recommend one angle and explain the tradeoff.'
  },
  interactive: {
    lead: 'cinematics-editorial-lead',
    name: 'Playable film', title: 'When does the viewer take control?',
    lesson: 'Give the audience time to read the scene before asking for a choice. Try the scene twice and check that the consequence is visible on both paths.',
    team: [
      ['film-director', 'Set up the choice through framing and performance.'],
      ['gameplay-designer', 'Connect each input to a different consequence.'],
      ['playability-specialist', 'Check that both paths make sense and return control.']
    ],
    question: 'From your specialty, show me where this scene could become playable. Start with two lines, one per path. For each, name the viewer action and its visible result using the exact words from my brief when given. Then explain one timing tradeoff and how to test both paths. If waiting is a choice, leave the controls untouched.',
    focus: 'Compare “Pause for input” and “Keep the scene moving”. Each version needs one short planning task. In each task, specify BOTH actions and their different visible results using the words of my original brief. Test both paths in both versions. If waiting is a choice it requires no input.'
  }
};

// Only the creator supplies the observation. The prompts describe experiments,
// never what a particular reporter saw or what caused it.
export const repeatGuides = {
  game: {
    roles: ['gameplay-designer', 'playability-specialist'],
    changes: ['Pause between taps.', 'Try the same move more slowly.', 'Play with the sound off.'],
    lesson: 'Try the same move twice, once slowly and once in a rush. Watch whether the game responds and whether the player notices.',
    action: 'Tap reset twice in quick succession.',
    detail: 'The lamp after the second tap',
    example: 'The lamp stays dark. Did the game miss the second tap?'
  },
  film: {
    roles: ['editor', 'sound-effects-designer'],
    changes: ['Use a lower volume.', 'Watch without sound.', 'Listen with your eyes closed.'],
    lesson: 'Watch once with the sound off, then listen without the picture. Notice which cue tells you the moment has changed.',
    action: 'Play through the cut with headphones.',
    detail: 'The last chime at the cut',
    example: 'The bell seems to stop before the doors open.'
  },
  interactive: {
    roles: ['editor', 'playability-specialist'],
    changes: ['Use a lower volume.', 'Choose the same path earlier.', 'Wait briefly before choosing.'],
    lesson: 'Try a choice as soon as it appears, then just before it disappears. Look for the first frame that tells you which path you took.',
    action: 'Choose the left path at the last moment.',
    detail: 'The first frame after choosing',
    example: 'The next scene starts before I know which path I took.'
  },
  content: {
    roles: ['audience-researcher', 'independent-evidence-reviewer'],
    changes: ['Ask a first-time viewer to try.', 'Try without instructions.', 'Take more time on each step.'],
    lesson: 'Ask someone new to try it without instructions. Compare the first thing they notice with the thing you checked.',
    action: 'Open the example from the introduction.',
    detail: 'The next instruction',
    example: 'People find the example but miss the next step.'
  }
};

// Keep all assignments within a single structured local model response.
export const guidedCrewLimit = 6;

export function delegationFormat(crew) {
  return { type: 'object', additionalProperties: false, required: crew,
    properties: Object.fromEntries(crew.map(id => [id, { type: 'string', minLength: 1, maxLength: 240,
      description: 'One short sentence in plain language for this specialist.' }])) };
}

export function delegationReport(crew, raw) {
  let result;
  try { result = JSON.parse(raw); } catch { result = null; }
  const valid = result && !Array.isArray(result) && typeof result === 'object' &&
    Object.keys(result).length === crew.length && crew.every(id => Object.hasOwn(result, id) &&
      typeof result[id] === 'string' && result[id].trim() && result[id].length <= 240);
  if (!valid) throw new Error('The lead must give each selected specialist one short assignment. No other recipients are allowed.');
  const delegation = crew.map(id => ({ id, assignment: result[id].trim().replace(/\s+/gu, ' ') }));
  if (delegation.some(job => /^[{\[]/u.test(job.assignment)) ||
      new Set(delegation.map(job => job.assignment.toLowerCase())).size !== crew.length) {
    throw new Error('Give each specialist a different plain sentence. Do not put JSON or lists inside an assignment.');
  }
  const answer = delegation.map(({ id, assignment }) => findSpecialist(id).name + ' — ' + assignment).join('\n');
  return { status: 'completed', answer, data: { delegation } };
}
