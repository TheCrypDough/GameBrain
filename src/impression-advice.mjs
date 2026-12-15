import { delegationReport } from './creative-guide.mjs';
import { editorialChoices } from './film-feedback.mjs';
import { StudioError } from './studio-fields.mjs';
import { checkRetest, retestQuestions, retestSettings } from './impression-retests.mjs';

// Preserve the specialist's structured choice for the creator to review.
// Never parse a question or a setting out of the displayed conversation.
function suggestion(options, field, value) {
  return { ...options, read(raw) {
    const report = options.read(raw);
    return { ...report, data: { ...report.data, [field]: value(JSON.parse(raw)) } };
  } };
}

export function impressionSource(saved, pair, trial, edits = []) {
  const game = pair.medium === 'game';
  const describe = (side, reply) => {
    const setting = game ? [reply.cue, reply.exit, reply.reaction, reply.move ? 'Reported move · ' + reply.move : 'No move shared']
      : [(reply.ms / 1000).toFixed(3) + ' s', reply.playback];
    return [`${side} · ${setting.join(' · ')}`, reply.question, `Guest wrote ${JSON.stringify(reply.observation)}`].filter(Boolean).join('\n');
  };
  const plan = trial ? ['Requested playback · ' + retestSettings[pair.medium][trial.playback],
    checkRetest(trial.playback, pair) ?? 'Reported settings match the plan.'] : [];
  return { kind: 'direct', author: 'Two private responses', impressionId: pair.id, impressionComparison: saved.id,
    impressionMedium: pair.medium, ...(edits.length && { impressionEdits: edits }),
    body: [saved.criterion, ...plan, describe('A', pair.a), describe('B', pair.b), ...pair.differences, pair.check].join('\n') };
}

// The model selects a follow-up from each craft. Playback conditions and
// actual quotes are always rendered from the two saved responses.
export function impressionAdvice({ roleId, canvasSource, crew, delegatedTask }) {
  const game = canvasSource.impressionMedium === 'game';
  const edits = canvasSource.impressionEdits;
  const change = edits?.length && Object.fromEntries([
    ...edits.map(({ key, label }) => [key, 'Try one change on a copy. ' + label + '.']),
    ['hold', 'Keep both versions as they are until a retest clarifies what to change.']
  ]);
  const experiment = options => change ? suggestion(options, 'impressionEdit', answer => answer.change) : options;
  const propose = change ? ' Suggest one small experiment or hold if the reports are inconclusive.' : '';
  if (crew) {
    const lead = editorialChoices({
      focus: game ? {
        expectation: 'what the player expects the first action to do',
        hint: 'which cue first draws attention',
        recovery: 'what the player tries after a surprise'
      } : {
        sequence: 'which action seems to have happened already',
        cause: 'what the viewer thinks caused the change',
        prediction: 'what the viewer expects to happen next'
      },
      limit: {
        order: 'Show each person just one version to avoid familiarity.',
        prompt: 'Use identical instructions and leave the answer out of the question.',
        prior: 'Find out whether each person has seen the scene before.'
      }
    }, (focus, limit) => JSON.stringify(game ? {
      'gameplay-designer': `Choose how to observe ${focus} without coaching.${propose}`,
      'playability-specialist': `${limit} Decide how to check ${focus}.`
    } : {
      'film-director': `Choose a neutral question about ${focus}.`,
      editor: `${limit} Identify where to start the replay for that question.${propose}`,
      'sound-effects-designer': 'Hold the playback settings steady and decide what to listen for in the answers.'
    }));
    return { ...lead, read(raw) {
      const report = delegationReport(crew, lead.read(raw).answer);
      // Pass the validated choice alongside the assignment. The next role
      // should never need to infer it from a guest quote or generated prose.
      report.data.delegation[0].impressionFocus = JSON.parse(raw).focus;
      return report;
    } };
  }
  if (roleId === 'film-director' || roleId === 'gameplay-designer') {
    const questions = retestQuestions[canvasSource.impressionMedium];
    const focus = delegatedTask?.impressionFocus;
    if (!Object.hasOwn(questions, focus)) throw new StudioError('Reopen the lead’s assignment for this pair.', 409);
    const ask = questions[focus];
    const options = game ? editorialChoices({
      input: { first: 'Wait for the first input before asking anything.', retry: 'Give them a second attempt if the first result surprises them.' },
      ask, ...(change && { change })
    }, (input, question, edit) => [input, `Ask “${question}”`, edit].filter(Boolean).join(' ')) : editorialChoices({
      ask, follow: { detail: 'Ask which detail led to the answer.', doubt: 'Ask which part felt uncertain.' }
    }, (question, follow) => `Ask “${question}” ${follow}`);
    return suggestion(game ? experiment(options) : options, 'retestQuestion', answer => ask[answer.ask]);
  }
  if (roleId === 'editor') return experiment(editorialChoices({
    start: { whole: 'Show the entire cut.', lead: 'Start at the same story beat before the action in both cuts.' },
    compare: { beat: 'Check whether they mark the same action, even if it moved in time.', context: 'Check whether both groups mention the setup.' },
    ...(change && { change })
  }, (start, compare, edit) => [start, 'Let viewers choose their own marks.', compare, edit].filter(Boolean).join(' ')));
  if (roleId === 'sound-effects-designer' || roleId === 'playability-specialist') return suggestion(editorialChoices({
    controls: game ? {
      full: 'Have both groups watch to the end with the same sound setting.',
      skip: 'Have both groups skip at the same opportunity with the same sound setting.'
    } : {
      settings: 'Use sound on with matching volume and caption mode on both cuts.',
      silent: 'Try both cuts muted with matching caption settings. Check which clues still come through without sound.'
    },
    record: {
      detail: 'Record the first detail each person mentions without prompting.',
      reason: 'Write down the reason for each answer before explaining your intent.',
      doubt: 'Keep uncertainty in their own words, even when they guessed correctly.'
    }
  }, (controls, record) => `${controls} ${record}`), 'retestPlayback', answer => answer.controls);
  throw new StudioError('Reopen the team for this response pair.', 409);
}
