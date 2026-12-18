import { options } from './skill-choices.mjs';

// The goal belongs to the creator. Only select ways to try to break the
// transition. A clock rule in one Studio player is not a rule for all games.
const roles=new Set(['playable-film-assembly-specialist','test-engineer','gameplay-systems-engineer']);
const custom=/\b(?:implement\w*|(?:write|draft|give me) (?:a |the )?(?:test|code|script|dialogue|scene)|code|shader|pseudocode|api|sql|translat\w*|in (?:french|german|spanish|japanese)|sources?|official|manual|json|markdown|essay|step.by.step|(?:one|two|three|\d+) steps?|lines?|sentences?|words?|bullets?|guide|previous|already decided|explain why|as above|music mix|trailer|multiplayer|network\w*|server|rollback|slow motion|ignore (?:our|the) rules|storyboard|shot list|creative (?:ideas?|options?)|(?:two|three|four|\d+) (?:ideas?|options?|tests?|examples?))\b|[<>{}`=]|https?:/iu;
const test=/\b(?:test\w*|checks?|trace|assert\w*|verif\w*|reproduce|regression|evidence|how (?:should|can|do)|what (?:should|owns?|happens|to|do|could|input|mode|state|control))\b/iu;
const clock=/\b(?:times?[- ]?out|time[- ]limit|countdown|deadlines?|cutoff|expiry|expire\w*|boundary|last (?:frame|tick|moment|second)|final (?:frame|tick|second)|same (?:tick|frame|instant))\b/iu;
const film=/\b(?:films?|movies?|clips?|sequences?|cinematics?|cut[- ]?scenes?|video|endings?)\b/iu;
const outcome=/\b(?:choos\w*|choices?|select\w*|branches|input\w*|buttons?|click\w*|tap\w*|press\w*|endings?|decisions?|skip\w*)\b/iu;
const prose=new Intl.Segmenter('en',{granularity:'sentence'});
const words='zero one two three four five six seven eight nine ten'.split(' ');
const count=s=>Number(s)||words.indexOf(s.toLowerCase());

function rehearsal(fixed,tests) {
  const render=({probe})=>fixed+'\n\nTry this first · '+tests[probe];
  const ids=Object.keys(tests);
  return {...options({probe:ids},'The creator sets the rule. Choose the most revealing test to run first. '+
    ids.map(id=>id+' — '+tests[id]).join(' '),render),
    fallback:'Studio starter\n\n'+render({probe:ids[0]})};
}

function filmCheck(q) {
  if (!film.test(q) || !clock.test(q) || !/\bskip\w*\b/iu.test(q)) return;
  // Preserve complete sentences and their order, including cross-references
  // such as “do that too”. Never turn an implicit wait into a button press.
  const parts=[...prose.segment(q)].map(r=>r.segment.trim());
  if (parts.length<2 || parts.length>7 || !test.test(parts.at(-1))) return;
  const rules=parts.slice(0,-1);
  if (rules.some(s=>s.length>190||s.includes('?')) ||
      !rules.some(s=>/\b(?:finish\w*|complet\w*|end\w*)\b/iu.test(s)) ||
      !rules.some(s=>/\bskip\w*\b/iu.test(s)))return;
  const keep=rules.map(line=>'“'+line+'”').join('\n');
  return rehearsal('Keep your rules\n'+keep+
    '\n\nStart clean for each route. Record the expected and observed result separately for finish, skip, a deliberate wait and no input. Leave unspecified results open.'+
    ' Try skip one frame before, on and after the cut. At the cut deliver skip and finish in both orders. Follow the agreed priority or ask which wins. Commit only one outcome and one set of effects. A late skip cannot change a committed result.',{
    join:'Check the first frame after each join. Count the sound cue, clear the old captions and record who owns the next input.',
    replay:'Repeat the winning event, then the losing one. Count writes and cue starts, even if both paths reach the same picture.',
    return:'Reload the chosen branch. Check the state, active controls and audio against one uninterrupted run.'
  });
}

// A count stated before “instead of” describes the failure, not the target.
// Accept one explicit pair with the same unit. No inferred delay or action.
function countCheck(q) {
  if (!/\bregression\b/iu.test(q) || /\b(?:seconds?|milliseconds?|frames?|ms|within|sometimes|(?:can|will|would|might|could) (?:change|trigger|open)|hold\w*|held|not|should|expect\w*|want\w*|intended|maybe|unless|actually|revers\w*)\b/iu.test(q))return;
  const parts=[...prose.segment(q)].map(s=>s.segment.trim());
  if (parts.length!==2||parts[0].includes('?')||parts[0].length>165||!test.test(parts[1])||
      (q.match(/\binstead of\b/giu)??[]).length!==1)return;
  const match=/\bafter (one|two|three|four|five|six|seven|eight|nine|ten|[1-9]\d?) (tap|click|press)(?:es|s)? instead of (one|two|three|four|five|six|seven|eight|nine|ten|[1-9]\d?)(?: (tap|click|press)(?:es|s)?)?[.!]?$/iu.exec(parts[0]);
  if(!match||match[4]&&match[2].toLowerCase()!==match[4].toLowerCase())return;
  const observed=count(match[1]),target=count(match[3]),unit=match[2].toLowerCase();
  if(observed===target)return;
  const expected=target===1?'Require the change on the first '+unit+'.':
    'Leave the state unchanged through '+unit+' '+(target-1)+'. Require the change on '+unit+' '+target+'.';
  return rehearsal('Reported failure · “'+parts[0]+'”\n\nReset the fixture to its known starting state and zero inputs. Send one fresh '+unit+
    ' at a time. Check the state and effect count after each. '+expected+
    ' Check for exactly one effect. Record the actual first change separately.'+
    '\n\nA test double that changes on '+unit+' '+observed+' must fail at '+unit+' '+Math.min(observed,target)+'. Repeat from reset with the intended rule.',{
      held:'Keep one press held across several updates. Distinguish a new physical input from a repeated callback.',
      replay:'Run the same input sequence twice from separate clean starts. Compare counts immediately after each action.',
      signal:'Observe the state change and its visible or audible cue separately. Check that a duplicate cue cannot mask a wrong count.'
    });
}

function graceCheck(q) {
  // Use offsets from the display event. Never infer a grace period from
  // a late press, and never turn real-time milliseconds into game ticks.
  if ((q.match(/\bgrace\b/giu)??[]).length!==1 ||
      /\b(?:no|not|without|before|maybe|optional|additional delay|inclusive|exclusive|instead|unless|milliseconds?|seconds?|either|or)\b/iu.test(q))return;
  const grace=/\b([1-9]\d?|one|two|three|four|five|six|seven|eight|nine|ten)[- ](?:full )?ticks?(?: of)? grace(?: period)? after (?:the )?(?:displayed |visible |on-screen )?(?:timeout|deadline|countdown)\b/iu.exec(q);
  if (!grace)return;
  const n=count(grace[1]);
  return rehearsal('Reset between attempts. Let T be the displayed timeout. Confirm that grace means '+n+' full ticks after T. Keep the decision open at T.'+
    '\n\nT+1 · Accept an otherwise valid choice.'+
    (n===1?' This is also the last grace tick.':'\nT+'+n+' · Accept the last valid choice.')+
    '\nT+'+(n+1)+' · With no earlier choice, take the automatic route once. Ignore late input.'+
    '\n\nCompare both callback orders at each edge. Check one outcome and one set of effects, even after a duplicate. Record expected and observed results separately.',{
      grace:'Press during grace after the displayed timer reaches zero. The decision must still accept the input.',
      missing:'Wait through the whole grace period. Check that the action and sound start only at the first expired tick.',
      duplicate:'Replay the last accepted press after the cutoff. Count the branch, sound and persistent writes again.'
    });
}

function deadlineCheck(q) {
  if(!clock.test(q)||!outcome.test(q)||!/\b(?:countdown|deadline|times?[- ]?out|expir\w*|automatic|default)\b/iu.test(q)||
     /\b(?:buffer\w*|overtime|extend\w*|queue\w*|accept late|still valid|late (?:input|press|choice) (?:counts|wins)|undo|rewind\w*|backdat\w*)\b/iu.test(q)) return;
  if (/\bgrace\b/iu.test(q))return graceCheck(q);
  const priority=[...prose.segment(q)].map(x=>x.segment.trim()).filter(line=>
    !line.includes('?')&&line.length<=160&&/\b(?:tie|at (?:the )?(?:cutoff|deadline))\b/iu.test(line)&&
    /\b(?:wins?|takes? priority|has priority|takes? precedence)\b/iu.test(line));
  if (priority.length>1)return;
  const tie=priority.length?'Your rule · “'+priority[0]+'”':'Use the stated tie rule. If none exists, leave the winner open until you decide.';
  return rehearsal('Reset to the same scene and build before each attempt. Write down the cutoff and the intended rule. Compare expected and actual results.'+
    '\n\nOne tick before · Accept the valid choice.'+
    '\nAt the cutoff · Deliver choice and timeout in both orders. '+tie+
    '\nOne tick after · Only the timeout can win. Ignore the late choice.'+
    '\n\nCount one committed outcome and one set of effects per run. Replay both events, then reload. Neither may commit again.',{
    delay:'Let the timer notification arrive late. Press after the cutoff but before the notification. Check that the deadline still wins.',
    duplicate:'Record the branch, save write, cue and reward separately. Invoke each callback twice. Compare counts to one clean run.',
    control:'Run the same trace with the guard removed on a disposable test double. Verify the check detects a second write before the final screen.'
  });
}

function pauseCheck(q) {
  if(!film.test(q)||!/\b(?:paus\w*|resum\w*)\b/iu.test(q)||
     !/\b(?:skip\w*|controls?|inputs?|owns?|owner\w*|mov\w*|walk\w*|press\w*|buttons?)\b/iu.test(q)||
     /\b(?:simultaneous control|keep (?:moving|walking)|background playback|photo mode|two players|cannot pause|unpausable)\b/iu.test(q))return;
  if (/\binteractive\b/iu.test(q) && /\b(?:must|can|may|should) (?:still )?(?:move|walk|steer)\b/iu.test(q)) {
    return rehearsal('Keep movement available to the interactive scene. Route its permitted actions through one active owner.'+
      '\n\nPause · Save the scene, position, velocity and playhead. Freeze the simulation and give the menu sole input.'+
      '\nResume · Consume the resume event. Restore the same playable owner if still valid. Reset the clock reference, discard paused input and sample movement afresh. Never integrate the paused time or turn resume into a skip.',{
      displacement:'Pause for two different durations at the same position. Compare displacement on the first simulation tick after each resume.',
      held:'Hold forward, pause, release while paused and resume. Count zero unintended steps. Then try a fresh movement press.',
      time:'Compare one uninterrupted tick with one resumed tick from the same state and movement input. Check the camera as well as the character.'
    });
  }
  if (/\b(?:interactive|(?:must|can|may|should) (?:still )?(?:continue|move|walk|allow)|allow\w* movement|remain playable)\b/iu.test(q))return;
  return rehearsal('For a cutscene that blocks movement, give one mode control at a time.'+
    '\n\nCutscene · Only the scene handles skip. Movement is off.'+
    '\nPause · Save the scene owner, freeze playback and give the menu sole control. Consume the pause and resume presses.'+
    '\nResume · Restore only the same scene if it is still active. Require release and a fresh press for skip.'+
    '\nExit · If the scene finished or was skipped, give control to its successor once. Allow walking only in gameplay after a fresh press.',{
    held:'Hold a direction and skip through pause and resume. Log the owner and action count on each transition. Expect no movement or skip until a valid new press.',
    edge:'Pause on the final frame. Deliver completion before and after resume. Never restore an ended scene. Count one handoff and no leaked movement.',
    restore:'Reload while paused. Check that only the menu owns input. Resume, release, then press skip once. Count one exit and no movement.'
  });
}

export function boundaryReview(roleId,question,{limit,brief,guides,decisions,history}={}) {
  if (!roles.has(roleId)||limit||brief||guides?.length||decisions?.length||history?.length||
      question.length>650||custom.test(question)||!test.test(question))return;
  const q=question.trim();
  if (roleId==='playable-film-assembly-specialist')return filmCheck(q);
  if (roleId==='test-engineer')return deadlineCheck(q)??countCheck(q);
  return pauseCheck(q);
}
