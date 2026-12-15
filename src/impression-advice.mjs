import { delegationReport } from './creative-guide.mjs';
import { editorialChoices } from './film-feedback.mjs';
import { StudioError } from './studio-fields.mjs';

export function impressionSource(saved, pair) {
  const game = pair.medium === 'game';
  const describe = (side, reply) => {
    const setting = game ? [reply.cue, reply.exit, reply.reaction, reply.move ? 'Reported move · ' + reply.move : 'No move shared']
      : [(reply.ms / 1000).toFixed(3) + ' s', reply.playback];
    return `${side} · ${setting.join(' · ')}\nGuest wrote ${JSON.stringify(reply.observation)}`;
  };
  return { kind: 'direct', author: 'Two private responses', impressionId: pair.id, impressionComparison: saved.id,
    impressionMedium: pair.medium,
    body: [saved.criterion, describe('A', pair.a), describe('B', pair.b), ...pair.differences, pair.check].join('\n') };
}

// The model selects a follow-up from each craft. Playback conditions and
// actual quotes are always rendered from the two saved responses.
export function impressionAdvice({ roleId, canvasSource, crew, delegatedTask }) {
  const game = canvasSource.impressionMedium === 'game';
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
      'gameplay-designer': `Choose how to observe ${focus} without coaching.`,
      'playability-specialist': `${limit} Decide how to check ${focus}.`
    } : {
      'film-director': `Choose a neutral question about ${focus}.`,
      editor: `${limit} Identify where to start the replay for that question.`,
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
    const questions = game ? {
      expectation: { result: 'What did you expect that action to do?', plan: 'What were you trying to make happen?' },
      hint: { attention: 'What caught your attention first?', cue: 'What helped you decide where to go?' },
      recovery: { retry: 'What did you try next?', reason: 'How did you decide what to try next?' }
    } : {
      sequence: { action: 'What do you think just happened?', order: 'In what order did things happen?' },
      cause: { reason: 'Why do you think that happened?', trigger: 'What do you think set that in motion?' },
      prediction: { next: 'What do you expect to happen next?', guess: 'Where do you think the story goes from here?' }
    };
    const focus = delegatedTask?.impressionFocus;
    if (!Object.hasOwn(questions, focus)) throw new StudioError('Reopen the lead’s assignment for this pair.', 409);
    const ask = questions[focus];
    return game ? editorialChoices({
      input: { first: 'Wait for the first input before asking anything.', retry: 'Give them a second attempt if the first result surprises them.' },
      ask
    }, (input, question) => `${input} Ask “${question}”`) : editorialChoices({
      ask, follow: { detail: 'Ask which detail led to the answer.', doubt: 'Ask which part felt uncertain.' }
    }, (question, follow) => `Ask “${question}” ${follow}`);
  }
  if (roleId === 'editor') return editorialChoices({
    start: { whole: 'Show the entire cut.', lead: 'Start at the same story beat before the action in both cuts.' },
    compare: { beat: 'Check whether they mark the same action, even if it moved in time.', context: 'Check whether both groups mention the setup.' }
  }, (start, compare) => `${start} Let viewers choose their own marks. ${compare}`);
  if (roleId === 'sound-effects-designer' || roleId === 'playability-specialist') return editorialChoices({
    controls: game ? {
      full: 'Have both groups watch to the end with the same sound setting.',
      skip: 'Have both groups skip at the same opportunity with the same sound setting.'
    } : {
      settings: 'Set the same volume and caption mode on both cuts.',
      silent: 'Try both cuts muted with matching caption settings to isolate the picture.'
    },
    record: {
      detail: 'Record the first detail each person mentions without prompting.',
      reason: 'Write down the reason for each answer before explaining your intent.',
      doubt: 'Keep uncertainty in their own words, even when they guessed correctly.'
    }
  }, (controls, record) => `${controls} ${record}`);
  throw new StudioError('Reopen the team for this response pair.', 409);
}
