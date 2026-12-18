import { options } from './skill-choices.mjs';
import { replyWords, requestedWords } from './short-replies.mjs';

// A player report can contain identifiers in any language or disguise. Never
// edit a substring out and assume the rest is safe. Select whole, fixed lines.
const flag=/^\s*(?:player|private|viewer|playtest) report\b/iu;
const audience=/\b(?:playtesters?|testers?|players?|users?|viewers?|fans?|subscribers?|audience|community|reports?|feedback|complaints?)\b/iu;
const incident=/\b(?:report(?:ing|ed|s)?|complain\w*|broken|stuck|unable|can['’]?t|cannot|won['’]t|crash\w*|bugs?|issues?|errors?|repro\w*|symptoms?|missing|fail\w*)\b/iu;
const relay=/\b(?:pass (?:on|along)|forward|relay|share|escalate|triage|reply|answer|respond|report|tell|publish|acknowledge|collect|ask|group|summari[sz]e|qa|hand ?off|send)\b/iu;
const identity=/@|https?:|www\.|\b(?:user ?names?|real names?|handles|(?:their|his|her|account|public|player) handle|identif\w*|personal|emails?|phone numbers?|account (?:names?|ids?)|private (?:clips?|links?)|unredacted)\b/iu;

const categories=[
  [/\b(?:crash\w*|freez\w*|froze|hangs?|quit\w*)\b/iu,'stability',
    'Mark the last action before the stop. Repeat from a fresh start and from a resumed session.'],
  [/\b(?:captions?|subtitles?)\b/iu,'captions',
    'Replay the same line at default and large text sizes. Mark any missing words or overlap.'],
  [/\b(?:sound|audio|volume|muted?|silent|music|voices?|hear)\b/iu,'sound',
    'Replay the same cue before and after resume. Compare output settings and the first audible sound.'],
  [/\b(?:mov\w*|walk\w*|controls?|inputs?|buttons?|controller)\b/iu,'player input',
    'Try a fresh press before and after the reported step. Log which action receives each press.'],
  [/\b(?:saves?|load\w*|progress|checkpoints?)\b/iu,'save or load',
    'Use a disposable save. Compare the state before saving and after loading the same checkpoint.']
];
const movementAfter=/\b(?:after|end\w*|finish\w*|skip\w*|return\w*)\b/iu;
const sequence=/\b(?:cut[- ]?scenes?|cinematics?|clips?|sequence|film|movie)\b/iu;

export function incidentReview(roleId,question) {
  if (roleId!=='community-lead' || !flag.test(question) &&
      !(audience.test(question) && (identity.test(question) || incident.test(question) && relay.test(question)))) return;
  const limit=requestedWords(question)??150;
  let [,category,replay]=categories.find(([pattern])=>pattern.test(question))??
    [null,'symptom unknown','Get a redacted description of one symptom. Try the smallest sequence from a clean start.'];
  if (category==='player input' && movementAfter.test(question) && sequence.test(question)) {
    category='control after a scene';
    replay='Finish the scene, then try a fresh movement input. Repeat with a skip if available. Record who owns input each time.';
  }
  if (category!=='stability' && /\b(?:resum\w*|paus\w*)\b/iu.test(question))
    replay='Compare uninterrupted playback with pause and resume. '+replay;
  const checks={
    reproduce:replay,
    compare:'Use the same steps and device on each reported build. Record the first difference and any missing build.',
    isolate:'On one build, change just one reported condition. Repeat the same actions and record whether the symptom recurs.'
  };
  const summary='Player report · '+category+' (unconfirmed). What can QA check without identifying anyone?';
  function render({first}) {
    const detail='Group by exact build, platform and symptom. Mark gaps unknown. Keep names, accounts, links and original clips private. '+
      'Ask privately for the fewest steps and expected vs actual behavior, with identifying details removed.';
    const full='Possible category · '+category+' (unconfirmed). '+detail+
      '\n\nQA on a test copy · '+checks[first]+
      '\n\nDraft reply · “Thanks for flagging this. Could you describe how it happened without including personal details?”';
    return [full,detail+' Promise no fix or date.',
      'Group by build and symptom. Ask privately for anonymous steps. Promise no fix.',
      'Withhold identities. Request anonymous steps privately.','Withhold identities.','Redact.'].find(text=>replyWords(text)<=limit);
  }
  const choices=Object.keys(checks);
  const form=options({first:choices},
    'Choose the most useful first QA test for this possible category. Treat all facts as unverified.',render);
  return {...form,packet:{category,checks},summary,fallback:render({first:'reproduce'}),
    allows:answer=>choices.some(first=>answer===render({first}))};
}
