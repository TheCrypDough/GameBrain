import { delegationReport } from './creative-guide.mjs';

// The creator supplies the action and the observable detail. Team members
// decide how to investigate them without supplying new facts about the build.
const questions = {
  timing: ['When do you first notice it?', 'Timing alone cannot explain the cause.'],
  consistency: ['Does it happen the same way twice?', 'Two attempts can still miss an intermittent issue.'],
  clarity: ['Can you tell what changed without help?', 'Knowing what to look for can make it easier to notice.'],
  order: ['What happens just before and just after?', 'The order of events alone cannot establish a cause.']
};
const priorities = [
  'Establish what happens before changing the conditions.',
  'Check whether the observation repeats reliably.',
  'Find out whether one change makes the detail easier to notice.',
  'Separate the timing of the response from noticing it.'
];
const select = values => ({ type: 'string', enum: values });
const focus = select(Object.keys(questions));
function decision(properties, render) {
  const names = Object.keys(properties);
  return {
    format: { type: 'object', additionalProperties: false, properties, required: names },
    read(raw) {
      try {
        const values = JSON.parse(raw);
        if (Object.keys(values).length !== names.length ||
            !names.every(key => properties[key].enum.includes(values[key]))) throw new Error();
        return render(values);
      } catch {
        throw new Error('Use only the listed investigation choices. Keep the creator’s detail and action unchanged.');
      }
    }
  };
}

export function reportAdvice({ crew, roleId, canvasSource: { investigation: { detail, roles, changes } } }) {
  if (crew) {
    return decision({ [roles[0]]: select(['timing', 'order', 'consistency']),
      [roles[1]]: select(['clarity', 'timing', 'consistency']) }, picks => {
      const jobs = [
        `Check “${detail}” under the original conditions. ${questions[picks[roles[0]]][0]}`,
        `Choose one variation for “${detail}”. ${questions[picks[roles[1]]][0]}`
      ];
      return delegationReport(crew, JSON.stringify(Object.fromEntries(roles.map((role, i) => [role, jobs[i]]))));
    });
  }
  const vary = roleId === roles[1];
  if (!vary && roleId !== roles[0]) throw new Error('Check the assigned investigation team.');
  return decision({ focus, ...(vary && { change: select(changes) }) }, result => {
    const [ask, limit] = questions[result.focus];
    const step = vary ? 'After the first attempt, vary one thing. ' + result.change : 'Repeat the action without changing the setup.';
    return { status: 'completed', answer: `${step}\nFocus on “${detail}”. ${ask}\n${limit}` };
  });
}

export function reportDecision({ detail, changes }) {
  return decision({ repeat: focus, vary: focus, change: select(changes),
    recommendation: { type: 'integer', enum: [1, 2] }, rationale: select(priorities) }, result => {
    const step = focus => ({ watchFor: `${detail} · ${questions[focus][0]}`, limitation: questions[focus][1] });
    return { repeat: step(result.repeat), vary: { ...step(result.vary), change: result.change },
      recommendation: result.recommendation, rationale: result.rationale };
  });
}
