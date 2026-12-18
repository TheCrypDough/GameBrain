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

export function contributionReview(role,question,review,context={}) {
  const {limit,brief,history,guides,decisions}=context;
  if (limit || brief || history?.length || guides?.length || decisions?.length || review?.format ||
      !asksForContribution(question))return review;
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
