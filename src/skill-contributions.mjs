import { options } from './skill-choices.mjs';

// Responsibilities that often cross a department boundary. Keep these
// independent of the particular scene. A role can contribute its own work
// without implicitly taking charge of the rest of the project.
const deliverables=new Map([
  ['level-designer','Place one physical change along the player’s route. Test what is visible before reaching it.'],
  ['encounter-designer','Keep the character controls fixed. Vary one threat, cue or route. Compare the available response window before and after that change.'],
  ['map-designer','Specify the map marks at departure and arrival, the connection between them and a way to verify orientation. Keep the actual world fixed.'],
  ['game-writer','Write the missing story beat and say when it plays. Account for interruptions and for players who already heard it.'],
  ['gameplay-designer','Define a rule in terms of the player input, when it is accepted or blocked, distinct feedback and how to retry. Keep the surrounding encounter fixed.'],
  ['film-director','Place the camera and the actors. Show exactly how the audience sees the key action and what each actor can see from their position.'],
  ['screenwriter','Draft a brief scene. Give the characters a reason for their actions. Show a choice that changes the next action. Keep the original participants, objects and outcome.'],
  ['npc-behavior-engineer','Specify the state transition, who may take it, what prevents a conflict and when the actor releases or retries a failed action.'],
  ['playability-specialist','Describe an uncoached first attempt, what the observer logs and how to distinguish a recovery from outside help. Preserve the current design for that study.'],
  ['audio-mixer','Choose one mix control. Compare before and after on the affected system with every other control fixed. Give a listening test for each sound.'],
  ['audio-performance-lead','Divide the work between performers or editors. Say how their timing fits together and how a listener will check each intention.'],
  ['cinematics-editorial-lead','Stage the edit so the audience can follow the action. Choose the shot or transition and describe how to test the reading.'],
  ['continuity-editor','Compare the frames on either side of the join. Name a visible detail to track along with position and motion.'],
  ['qa-playtest-lead','Decide whether review should continue. Explain the risk, assign a retest and name the stop condition.'],
  ['test-engineer','Specify one repeatable regression case. Choose an unmistakable starting value, repeat the reported actions and assert the exact expected value afterward. Include a control.'],
  ['publishing-coordinator','Inspect the destination form. List the exact version, metadata and companion files to reconcile before anyone submits.'],
  ['release-distribution-lead','Give each named item its own status and verification step. End with who must authorize the exact file for its destination and audience.'],
  ['launch-producer','Assign a blocking check to its owner. Keep an alternative message private and undated until the creator can review the result.'],
  ['dialogue-performance-director','Direct one actor toward the listener. Choose one specific stress or pause to produce the requested effect and avoid the unwanted reading. Keep the wording fixed.'],
  ['dialogue-specialist','Supply a short replacement line in the speaker’s voice that achieves the intended change in the listener. Do not reinforce the problem the creator wants removed.'],
  ['onboarding-designer','Build a safe first attempt into play and a later opportunity to repeat it without the teaching aid.'],
  ['marketing-audience-lead','Describe a small private test with the intended audience. Specify the promise to show and one observable response to compare.'],
  ['positioning-strategist','Write one short audience-facing sentence. Promise only the exact experience or action the creator described. Preserve what the audience can and cannot control.'],
  ['environment-simulation-lead','Coordinate the simulations. Compare two affected layers at a shared point and time under a common driver. Separate simulation from visible response.'],
  ['wind-systems-specialist','Place wind probes along the route. Test arrival against distance divided by propagation speed before tuning local material response. Leave unknown values symbolic.'],
  ['accessibility-qa-specialist','Reproduce the barrier before changing it. Repeat the task on each requested input or setting. Record the first lost cue or focus target, the next action and recovery.'],
  ['accessibility-specialist','Propose an alternative way to get the same information at the same moment. Preserve challenge and reveal nothing extra.'],
  ['ui-ux-accessibility-lead','Specify the intended interaction before and after each transition. Assign equivalent focus and recovery behavior across the requested inputs.']
]);

const ownWork=/\b(?:(?:in|from|for|within) your (?:own )?(?:role|department|discipline|field|part of the \w+|area of expertise)|your (?:contribution|first move|responsibility|specialty|perspective)|what (?:would|could|can|will) you (?:personally |actually )?(?:contribute|take on|deliver|bring to|take charge of))\b/iu;
const separate=/[<>{}\n]|\b(?:code|pseudocode|commands?|script|sql|lyrics?|write|rewrite|translate|draft|in character|monologue|first person|pretend|quoted?|json|csv|markdown|steps only|bullets?|sentences?|paragraphs?|(?:one|two|three|\d+) words?|checklists?|tables?|diagram\w*|numbered|outline|format\w*|instead|ignore|roles? of|two (?:ways|ideas|options|choices|versions))\b/iu;

export const asksForContribution=question=>ownWork.test(question) && question.length<=500 && !separate.test(question);

// A text consultant cannot supply a first-hand observation. Narrow this to
// reports of completed work. Leave requested dialogue, the owner's report
// and conditional instructions such as "if I tested" alone.
function claimsExecution(answer) {
  const plain=answer.normalize('NFKC').replace(/[*~_`\u200b-\u200d]/gu,'').replace(/[ \t]+/gu,' ');
  const action=/\b(?:i|we)(?:['’]ve| have| had)? (?:already |just |also |personally |successfully )?(?:tested|retested|ran|verified|confirmed|measured|observed|checked|reproduced|fixed|deployed|shipped|published|uploaded|implemented|installed|recorded|played back|opened|applied|edited|updated|modified|added|changed)\b/iu;
  const reported=/(?:^|[.!?]\s+)(?:verified|tested|confirmed|measured|reproduced) (?:with|on|by|in|using)\b|\b(?:observed|measured|recorded) at (?:frame )?\d/imu;
  return plain.split(/(?<=[.!?])\s+|\n/gu).some(part=>{
    if (reported.test(part))return true;
    const start=action.exec(part)?.index;
    if(start===undefined)return false;
    return !/\b(?:if|suppose|imagine|assuming|had|unless|when you said|you (?:wrote|said))\s*$/iu.test(part.slice(0,start));
  });
}

// The shared thread can contain sample lines, including dialogue and quotes
// from the owner. Check a consultant's own account of completed work.
export function canvasAdviceReview(role,question){
  if(['screenwriter','dialogue-specialist','game-writer'].includes(role.id)||
    /\b(?:in character|first[- ]person (?:narration|dialogue|story)|write (?:a |the )?(?:scene|monologue|line|speech))\b/iu.test(question))return;
  return {
    guidance:'You have only the text supplied here. Suggest a check the creator can do. Never claim you performed work, saw a playback, or ran a test.',
    check(answer){
      const advice=answer.replace(/“[^”\n]*”|"[^"\n]*"|‘[^’\n]*’/gu,'')
        .replace(/\b(?:I|we) ran (?:across|toward|through|out of|along|into|past)\b/giu,'');
      if(claimsExecution(advice))return 'Replace claims of work or measurements with a proposal and a check the creator could try.';
    }
  };
}

export const visibleCueChecks = Object.freeze({
  wording: 'pause as the message appears and compare every character, including punctuation.',
  timing: 'step through the change and note the first frame where the full message is visible.',
  readability: 'ask someone watching for the first time to read the message aloud without a hint.'
});

// Keep a single quoted cue, its trigger and the listening condition under
// creator control. The QA lead chooses the most informative observation.
// Leave custom test requirements, revisions and alternatives open-ended.
export function exactCueReview(role, question) {
  if (role !== 'qa-playtest-lead' || !question || question.length > 500) return;
  const cue = /^(?:please\s+)?(?:recommend|keep|use|show|preserve) (?:the )?exact (?:(?:visible|on[- ]screen) )?(?:acknowledg(?:e)?ment|message|cue|caption|label|text|wording) (?:"([^"“”\n\r]{1,120})"|“([^"“”\n\r]{1,120})”)([^"“”\n\r]*)$/iu.exec(question.trim());
  if (!cue) return;
  const literal = cue[1] ?? cue[2];
  const request = cue[3].trim().replace(/\. (?:keep the answer to|use|in) two (?:short )?sentences\.?$/iu, '.');
  const test = /\b(?:test|check|verify|playtest)(?: (?:it|this))?( (?:with (?:the )?(?:audio|sound) (?:off|muted)|without (?:audio|sound)|on mute))?[.?!]?$/iu.exec(request);
  if (!literal.trim() || !test) return;
  const when = request.slice(0, test.index).trim()
    .replace(/\b(?:describe|suggest|give|propose|explain) (?:a|one|how)(?: way to| to)?$/iu, '').trim()
    .replace(/\b(?:then|and)$/iu, '').trim().replace(/[,.;]$/u, '');
  if (when && (!/^(?:after|at|on|as|before|when|during|once) [^.,;!?]{1,64}$/iu.test(when) ||
      /\b(?:and|or|not|never|don['’]t|instead|then|avoid|rewrite|replace|ignore|compare|check|test)\b/iu.test(when))) return;
  const start = when ? when[0].toUpperCase() + when.slice(1) + ', show ' : 'Show ';
  const expected = start + '“' + literal + '”' + (/[.!?…。！？]$/u.test(literal) ? '' : '.');
  const tests = visibleCueChecks;
  return options({ check: Object.keys(tests) },
    'Choose the best first check for this cue. Pick wording for an exact match, timing for a delayed cue or readability for a missed message.',
    ({ check }) => expected + ' ' + (test[1] ? 'With sound off, ' + tests[check] : tests[check][0].toUpperCase() + tests[check].slice(1)));
}

// For a short, single request about a lost control or signal, offer a pair
// of checks. The agent chooses the first variable. Studio keeps the control
// condition fixed. Custom requests still go through the normal conversation.
function singleCheck(id,q){
  if(q.split('?').length>2 || /["“”#<>=;:\n]|\b(?:why|source\w*|settings? for|private|prototype|links?|version|manual|examples?|story|history|intentional\w*|on purpose|deliberate\w*|meant to|want (?:it|them) to|keep it|ignore|instead|cannot use|(?:blind|deaf|hearing|vision|flashing|non-?visual|noisy|mute\w*|silent)|without (?:any |using )?(?:sound|audio|visual\w*|graphics|light\w*|hints?)|change (?:only|nothing)|no (?:changes|tests|flashes|sound|audio|graphics)|do not|don['’]t|avoid|except|limit|must|only give|just give|list|tutorial text|options?|compare|campaign|timing diagram|feedback on)\b/iu.test(q))return;

  const check=(choices,finish)=>{
    const list=Object.keys(choices);
    return {...options({start:list},'Pick the most informative first test for the reported problem. No tests have run.\n'+
      list.map(name=>name+' · '+choices[name]).join('\n'),({start})=>choices[start]+'\n\n'+finish),
      omitProject:true};
  };

  const qa=id==='accessibility-qa-specialist';
  if((qa||id==='accessibility-specialist') &&
      /\b(?:haptics?|rumble|vibrat\w*)\b/iu.test(q) &&
      /\b(?:off|disable\w*|turn\w* off|without|alone|only|miss\w*|lose[sd]?|lost)\b/iu.test(q) &&
      /\b(?:cue\w*|tell\w*|signals?|moment|confirm\w*|tim\w*|feel\w*|buzz\w*|feedback|indicat\w*)\b/iu.test(q)){
    if(qa)return check({
      timing:'Mark when the action resolves and when a player can first tell. Compare those two moments with vibration on and off.',
      information:'Write down precisely what the vibration tells the player. Check whether a substitute preserves that information without revealing a later choice.'
    },'From one checkpoint disable vibration before entry. Record the first unaided attempt, then reset and repeat. Log the build, controller, setting, earliest missed cue, next action and any extra clues. If no alternative exists, report that barrier.');
    return check({
      visual:'At the exact instant the vibration would start, change the shape of the current indicator briefly. Keep the feedback visible without relying on color.',
      audio:'Play one short, distinct confirmation tone at the same instant as the original vibration. Keep pitch independent of the next action.'
    },'Offer the cue independently of vibration. Indicate only the event the player just triggered. Leave the next choice hidden. Check whether the player can identify that moment with vibration off.');
  }
  if((qa||id==='ui-ux-accessibility-lead') &&
      /\b(?:focus|selection|highlight\w*)\b/iu.test(q) &&
      /\b(?:modal|dialog\w*|pop[- ]?up|overlay|panel)\b/iu.test(q) &&
      /\b(?:clos\w*|dismiss\w*|return\w*|vanish\w*|disappear\w*|hidden|lost)\b/iu.test(q) &&
      /\b(?:controller|gamepad|d-pad)\b/iu.test(q) && /\b(?:keyboard|tab key)\b/iu.test(q)){
    return qa?check({
      target:'Trace the actual focus target. Look for a hidden item or a selection still trapped inside the dismissed panel.',
      visibility:'Compare the platform focus trace with the visible highlight to distinguish a lost selection from a drawing fault.'
    },'Start on a known item. Record focus before opening, inside, on dismissal and after one move. Repeat from the same item with keyboard and controller separately. Record build, input, first difference and whether recovery needed help.'):
      check({
        return:'Define dismissal as a return to the visible control that opened the dialog.',
        recovery:'Save the invoking item. If it disappears, choose the nearest enabled item in the original group and announce the change.'
      },'Assign the menu owner one rule for keyboard and controller. Return to the invoking item if available, otherwise a visible, enabled neighbor. Show focus immediately. Ask QA to move and activate once on each input without reopening the panel.');
  }

  if(/\b(?:there is no|no (?:recovery|rest|refill|regen\w*)|can.t|cannot|can not|never|doesn.t|not|irreversible|permanent\w*|finite|one[- ]use|limited supply|collectible\w*|pick-?ups?|tokens?|batteries|pay\w*|refund\w*|multiplayer|network|server|timer|equation)\b/iu.test(q))return;
  const resources=new Set(q.toLowerCase().match(/\b(?:stamina|energy|fuel|mana|oxygen|breath|charge)\b/gu));
  if(resources.size!==1)return;
  const [resource]=resources;
  if(['gameplay-designer','onboarding-designer'].includes(id) &&
      /\b(?:deplet\w*|uses? up|empt\w*|out of|last|spen[dt]\w*|exhaust\w*|drain\w*)\b/iu.test(q) &&
      /\b(?:repeat\w*|retry|twice|again|immediately|second|too soon|right away)\b/iu.test(q)){
    return id==='gameplay-designer'?check({
      cost:'Charge '+resource+' only for an accepted action. Preview its cost on the meter and mark the minimum needed for another use.',
      recovery:'Show the next affordable point on the '+resource+' meter. Give an unmistakable ready signal as the refill crosses that point.'
    },'Spend the indicated amount once. Below that threshold, acknowledge the input with an empty cue and spend nothing. Allow the next use only when enough has returned. Try just below and at the threshold.'):
      check({
        discovery:'Place a safe practice space before the hazard. Let a newcomer spend the last '+resource+' and try again there without penalty.',
        recognition:'Introduce a harmless practice obstacle. Show the '+resource+' refill after a use, then let the player discover when another attempt becomes possible.'
      },'Let the player see an empty attempt, wait for the ready cue and succeed safely. Remove the lesson prompt. At a later obstacle, observe whether they wait for a refill unaided.');
  }
}

export function contributionReview(role,question,review,context={}) {
  const {limit,brief,history,guides,decisions}=context;
  if (limit || brief || history?.length || guides?.length || decisions?.length || review?.format ||
      !asksForContribution(question))return review;
  // A general study can also match a concrete teaching problem just because
  // the creator mentioned beginners. Keep specific studies and evidence checks.
  const generalLesson=role.id==='onboarding-designer' && review?.nextStudy && !review.offer &&
    !/\b(?:measure|test|study|observ\w*|compar\w*|participants?|returning|previously|already trained)\b/iu.test(question);
  if(!review||generalLesson){
    const offer=singleCheck(role.id,question);
    if(offer)return review?{...offer,check:review.check,guidance:offer.guidance+' '+review.guidance}:offer;
  }
  const instruction=deliverables.get(role.id);
  const writing=['screenwriter','dialogue-specialist','game-writer'].includes(role.id);
  const guidance=[
    review?.guidance,
    instruction && 'Apply this responsibility to the given problem only. '+instruction,
    'Use the creator’s language. Give the specific next move in about 55 words. Preserve the situation. Phrase checks as proposals. Do not claim to have run tests, changed anything, collected feedback or observed results.'
  ].filter(Boolean).join(' ');
  return {...review,allowFirstCheck:review?review.allowFirstCheck:true,guidance,
    check(answer){
      if(!writing && claimsExecution(answer))return 'You have no tools. Give a proposal only. Replace every claim of work or measurements with a proposed action and a check.';
      return review?.check?.(answer);
    }};
}
