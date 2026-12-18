import { options } from './skill-choices.mjs';

// The specialist picks a useful observation or declines. The alternative
// goes back to the regular conversation with no text from this selection.
function offer(scope,choices,render=text=>text){
  const decline='Answer separately';
  // Show the whole plan before the model decides. Keep creator text and
  // proposed figures in the user packet, outside the system instructions.
  const example=render('[focus]',true);
  return options({focus:[...Object.keys(choices),decline]},
    'Choose a focus for this private rehearsal. '+scope+' No study has been run. '+
    'The creator gets the whole plan below with your choice inserted at [focus]. '+
    'Choose '+decline+' for a different task or a conflicting constraint. Otherwise select the closest focus.\n'+
    example+'\nChoices for [focus]\n'+
    Object.entries(choices).map(([name,text])=>name+' — '+text).join(' '),
    ({focus})=>focus===decline ? {custom:true} : {answer:render(choices[focus])});
}

const groups='Randomly assign fresh participants to one version each. Use the same task and conditions except for this one change.';
const compare='Compare the count out of everyone in each group. Keep misses in the total and leave results blank until you see them.';

// A repeated measurement or a taught action answers a different question.
// Keep these out of the first-attempt worksheet even when the role is right.
export function separateStudy(role,q) {
  if(q.split('?').length>2||/\b(?:ignore|must|do not|deliberate\w*|instead|fixed order|also|exactly|never|no instructions?|no cues?|unprompted|first[- ]time)\b|["“”@;:]/iu.test(q))return;
  if(role==='player-researcher'&&/\b(?:the same (?:players?|people|participants?|viewers?)|each person (?:sees|tries) both)\b/iu.test(q)&&
      /\b(?:test|compare)\b/iu.test(q)&&/\b(?:two|both|current|versions?)\b/iu.test(q)&&
      /\b(?:buttons?|icons?|labels?|menus?|interfaces?|layouts?)\b/iu.test(q))
    return offer('Compare two designs with the same people. Pick a paired measure.',{
      Accuracy:'For each person record whether they reach the goal unaided on both, only A, only B or neither.',
      Delay:'For each person compare time to a correct choice. Keep unsuccessful attempts in a separate tally.'
    },cue=>'Use the returning players for both versions. Randomly assign roughly half to A then B and the rest to B then A. Keep goals and difficulty matched. Reset the starting state each time.'+
      '\n\n'+cue+' Compare the two orders separately. A change on the second try could reflect practice or fatigue. Treat these as paired observations from returning players. First-time discovery remains unknown.');
  if(role==='playability-specialist'&&/\b(?:already (?:taught|learned|learnt|trained|practi[cs]ed)|after (?:teaching|training))\b/iu.test(q)&&
    /\b(?:execution|perform\w*|timing)\b/iu.test(q)&&!/\b(?:discover\w*|teach again|without|unaided)\b/iu.test(q))
    return offer('Test execution of a known action on request. Choose a failure to look for.',{
      Timing:'Mark whether the press lands early, on time or late relative to the accepted window.',
      Recognition:'Compare the intended input, what the device registered and whether the move began.'
    },cue=>'Tell the player the exact move and binding. Demonstrate it once, then use the same cue and starting state on each trial. Define a successful execution before starting.'+
      '\n\n'+cue+' Count completed executions out of all cued attempts per player. Keep practice separate. This measures performance with instructions. Discovery remains untested.');
}

function routes(q) {
  if(!/\b(?:turn\w*|path\w*|route\w*|walk\w* past|entrance\w*|door\w*|gate\w*|fork\w*|junction\w*|exits?|stairs?|corridors?)\b/iu.test(q)||
    !/\b(?:sounds?|audio|bells?|echo(?:es)?|chimes?|footsteps?|whistles?|hum)\b/iu.test(q)||
    !/\b(?:change\w*|changing|adding|new|compare|before and after)\b/iu.test(q))return;
  return offer('Compare navigation with only the proposed sound change. Pick a second observation.',{
    Hesitation:'Mark where they slow down or stop before committing. Fast wrong turns and slow correct turns call for different fixes.',
    Recovery:'If they miss the route, time how long they take to turn back. A quick recovery can hide a misleading first turn.'
  },cue=>'Test the sound alone · Keep the approach, geometry, lighting and destination fixed. Compare the original with only the proposed sound change. '+groups+
    '\n\nGive the destination without naming a turn or the cue. Count first turns toward the intended route without hints. '+cue+
    '\n\n'+compare+' Ask “What led you that way?” after the attempt. Hearing the sound and using it to navigate are separate observations.');
}

function behavior(q){
  if(/\b(?:said|told|reported|comments?|feedback|opinion\w*)\b/iu.test(q)&&/\b(?:separate|distinguish|compare|tell apart)\b/iu.test(q))
    return offer('Separate what people did from what they said. Choose what would be useful to record.',{
      Sequence:'Write down the first selection, any reversals and the final outcome in order.',
      Delay:'Mark the first pause and time to the first action. Record the outcome even if they abandon the task.'
    },cue=>'Give new participants the same goal and let them try without help. '+cue+
      '\n\nAfterward ask “What were you expecting at that point?” Record their own words separately. Count who took each action and who gave each explanation. A pause alone cannot tell you what someone thought.');
  if(/\b(?:target\w*|threshold\w*|goal)\b/iu.test(q)&&/\bfirst[- ](?:try|attempt)\b/iu.test(q)){
    const goals=[...q.matchAll(/\b(\d{1,3}(?:\.\d+)?)\s*(?:%|percent\b)/giu)];
    if(goals.length!==1||Number(goals[0][1])>100||/\b(?:already|observed|measured|achieved|failed|passed)\b/iu.test(q))return;
    return offer('Assess a proposed first-try goal. Choose the most useful way to calibrate it.',{
      Consequence:'What does a miss cost? Being locked out of the rest of the game matters more than missing a bonus.',
      Recovery:'Watch who can recover independently. A quick retry and an abandoned session can both start with a miss.'
    },(cue,preview)=>'Treat '+(preview?'[creator’s threshold]':goals[0][1]+'%')+' as a proposed target for this task. '+cue+
      '\n\nDefine success before testing. Give fresh people from the intended audience the same goal without a hint. Divide unaided first successes by everyone who tried. Compare that baseline to the proposal and review the misses before deciding. Keep taught attempts separate.');
  }
  if(!/\b(?:compar\w*|versions?|variants?|labels?)\b/iu.test(q)||
     !/\b(?:label\w*|sign\w*|switch\w*|lever\w*|control\w*|buttons?|menus?|icons?|waypoints?|affordances?|prompts?)\b/iu.test(q))return;
  return offer('Observe whether a changed cue helps people use the intended control without revealing it.',{
    FirstChoice:'Record the first thing they try. A confident move to a different control tells you where the cue may be sending them.',
    Search:'Mark the first pause, how long it takes to act and whether they ask for help. Keep a fast miss separate from a slow success.'
  },cue=>'Compare the original and the proposed change privately. '+groups+
    '\n\nState the desired outcome without mentioning the control or its label. Show one version only. '+cue+
    '\n\nCount who uses the intended control on the first attempt without help. '+compare+
    ' After the attempt ask “What did you expect to happen?” Keep that answer separate from the action and your interpretation.');
}

function discovery(q){
  if(!/\b(?:unaided|discover\w*|find|found|without (?:any )?(?:help|instructions?|hints?|coaching)|before we (?:teach|explain)|on their own)\b/iu.test(q))return;
  const prior=/\b(?:found|missed|tried|first group)\b/iu.test(q);
  return offer('Test unaided discovery on a first encounter. Choose a useful comparison.',{
    Timing:'On a copy give players a longer look before the decision. Keep everything else fixed.',
    Contrast:'On a copy make the opportunity stand out a little more against its surroundings. Keep its position and timing fixed.'
  },cue=>(prior?'Use the first group as a starting observation. Leave their result intact. ':'')+
    'Give new players a safe first opportunity. State only the goal. Never name the move, object or binding. Record who tries it spontaneously, then who completes it.'+
    '\n\n'+cue+' '+groups+' Count unaided discoveries. '+compare+
    '\n\nAfter recording the attempt, offer a hint and try again. Log that execution separately. A prompted success cannot establish independent discovery.');
}

function transfer(q){
  if(!/\b(?:teach\w*|learn\w*|practi[cs]\w*|lesson|training|tutorial|transfer)\b/iu.test(q)||
    !/\b(?:new|another|elsewhere|later|without|independent\w*|unaided)\b/iu.test(q))return;
  return offer('Check whether a player transfers a learned move to a different situation.',{
    Place:'Change the setting while keeping the distance, controls and consequence the same.',
    Goal:'Give the same move a new purpose. Keep the timing and controls familiar.'
  },cue=>'Keep practice separate. '+cue+' Remove the teaching cue and offer a reversible opportunity in the new situation. Give only the goal.'+
    '\n\nCount who attempts the learned action on their own on the first try out of everyone who reached that opportunity. Record execution success separately. Offer a hint only after that count. Success after a reminder belongs in a different column.');
}

function reading(q){
  if(!/\b(?:compare|two|different|versions?)\b/iu.test(q)||
    !/\b(?:opening\w*|first (?:shots?|scenes?)|cuts?|shots?)\b/iu.test(q))return;
  const intended=/\b(?:want|hope for) (?:the |my |our )?(?:audience|viewers|people) to ((?:suspect|trust|distrust|blame|fear|doubt|remember|recognize|notice) [a-z][a-z'’ -]{0,46})[.?!]/iu.exec(q)?.[1];
  if(!intended||/\b(?:and|or|but|if|before|when|after|except|unless|only)\b/iu.test(intended))return;
  return offer('Compare two beginnings for the intended audience reading. Pick one neutral question.',{
    Meaning:'What do you think is happening here?',
    Expectation:'What do you think will happen next, and why?'
  },(ask,preview)=>'Randomly assign fresh viewers to one opening each. Keep the rest of the film, sound and viewing conditions identical. Stop at the same point. Ask everyone “'+ask+'” without suggesting any character or interpretation.'+
    '\n\nFor the observer only · Decide in advance what would show that viewers “'+(preview?'[intended interpretation]':intended)+'”. Count only unprompted answers that express that exact idea. '+
    (/^(?:recognize|remember|notice)\b/iu.test(intended)?'Record what they recall in their own words. ':'Naming someone or noticing them alone is insufficient. ')+
    'Keep ambiguous responses separate. '+compare);
}

const plans=new Map([['level-designer',routes],['player-researcher',behavior],
  ['playability-specialist',discovery],['onboarding-designer',transfer],['audience-researcher',reading]]);

export function studyOffer(roleId,q) {
  if(q.split('?').length>2||/\b(?:ignore|code|diagram|statistics?|counterbalanc\w*|no (?:hints?|cues?) allowed|without (?:changing|making|a change)|(?:may|can) only|cue (?:must|cannot)|two (?:ideas|methods|checks|ways)|another request|same (?:players?|people|viewers?|group)|within.subjects?|returning|repeat participants?|deliberate\w*|intention\w*|on purpose|mislead\w*|must|only have|explain why|execution alone|already taught|already trained|leading question|replay\w*|counterexample|also|design (?:a|the)|no change\w*|cannot (?:edit|change) (?:the )?(?:game|sound|audio|level|shot|timing))\b|["“”@;:]/iu.test(q))return;
  return plans.get(roleId)?.(q);
}

// Keep a request for a single debrief line out of the longer study plan.
export function debriefOffer(roleId,q){
  if(roleId==='audience-researcher'&&
    /\b(?:(?:one|a single) (?:open |neutral )?question|(?:just|only) (?:the|a) question|question only)\b/iu.test(q)&&
    /\b(?:feel\w*|emotion\w*)\b/iu.test(q)&&/\b(?:film|scene|shot|clip|cut|movie|video|screening)\b/iu.test(q)&&
    !/\b(?:leading|biased|translate|in (?:english|french|german|spanish|japanese|italian|portuguese)|(?:one|two|three|four|five|six|seven|eight|nine|ten|\d+) words?|words? (?:maximum|or fewer)|answers?|instead|add|also|explain|name|history|must|choice\w*|multiple|yes or no|before|previous|mention|include|write in|about the|instructions?)\b|[“”"@<>{}\n]/iu.test(q))
    return offer('Supply only a short neutral question about the feeling after a viewing.',{
      Reaction:'How did you feel as it ended?',
      Memory:'What feeling, if any, stayed with you afterward?'
    });
  if(!['audience-researcher','player-researcher'].includes(roleId)||
    !/^(?:give me|write|suggest|draft) (?:a single|one) (?:neutral|open(?:-ended)?) question (?:to ask )?(?:(?:the )?(?:viewers|players|audience) )?(?:at the end of|after) (?:a |the |my |our )?(?:short )?(?:film|movie|scene|game|session|playtest)(?: about [a-z][a-z '’-]{1,60})?[?.!]?$/iu.test(q)||
    /\b(?:and|or|but|include|except|without|only|please|explain|answer|translate|use)\b/iu.test(q))return;
  return offer('Give one neutral, open question after the experience. Pick the closest focus.',{
    Recall:'What stayed with you most?',
    Meaning:'What do you think happened?',
    Expectation:'What did you expect to happen next?'
  });
}

// A creator can describe a problem without knowing which study to ask for.
// These specialists distinguish the purpose of the next session. No user
// content is promoted to system instructions. A specialist can always decline.
const purposes=new Map([
  ['audience-researcher',{
    Emotion:'Keep a single viewer’s report as one person’s reading. Show the same cut privately to new viewers under the same conditions. Ask “How did you feel as the shot ended?” Wait for their own words, then ask what led to that feeling. Keep the intended emotion and earlier answers out of the prompt. Count each reading out of everyone who saw the cut. Include mixed and uncertain responses.',
    Order:'Report only what these viewers did or said, in this order. A reaction alone cannot establish a preference or show that one edit caused the response. On a second viewing, familiarity, surprise or fatigue can all change the reaction. For a repeat, randomly assign half to A then B and the rest to B then A. Measure the same response at the corresponding moment in both cuts. Compare it separately by order. For first impressions, show just one edit to each new viewer.',
    Comprehension:'Show the cut to fresh viewers once. Ask “What happened here?” Let them finish before asking which detail led them there. Compare their exact words to the intended event. Keep liking the scene, remembering a face and understanding what changed as separate responses. Count unaided readings out of everyone shown the cut.'
  }],
  ['player-researcher',{
    Baseline:'Record comments separately from performance. Agreement with a suggestion of ease cannot stand in for completing the task. Define what completing the task looks like. Give each new person the same goal without naming a control or supplying the answer. For each first attempt, record the action, any help, outcome and stopping point. Ask what they expected only afterward. Divide first successes without help by everyone who tried, including early exits. Leave the result blank until the sessions happen. If you have a target, compare that share with the proposal. A small pilot can reveal a problem without establishing a general rate.',
    Interpretation:'A statement about ease cannot demonstrate successful use. A leading question can encourage agreement. Write down the first action and where the person stopped. Separately record what they said about it. Keep your explanation tentative. In a new session give the same goal without hints. Record whether they complete it before asking “What were you expecting at that point?” Look for a case where someone does the same thing for a different reason.'
  }],
  ['playability-specialist',{
    Execution:'If the players already knew what to try, check execution first. Confirm the actual binding. At the same safe starting point, ask for the known move on cue. Trace one attempt from the raw controller event through the mapped action and timing window to character state. A missing event, a late press and a blocked animation need different fixes. Try again at a controlled distance with the same input. Count completed moves out of cued attempts.',
    Discovery:'Give a new player a safe chance to act. State only the goal, withholding the name of the move and its binding. Record the first action, whether they attempted the move and whether it worked. Ask what seemed possible. Only then demonstrate it and repeat. Keep independent discovery separate from later execution.'
  }],
  ['onboarding-designer',{
    Transfer:'After practice, put the learned move within reach in a different, safe situation. Keep the control and timing familiar. Remove the demonstration, icon and reminder. Give only the new goal. Record who attempts the move independently before a hint, then who executes it successfully. An attempt that falls short can show recall. Count retries and prompted completions separately.',
    Teaching:'Teach one reversible action where it helps. Demonstrate only if needed, using the active binding or accessible alternative. Let the player practise safely. Remove the cue at the next new opportunity and record whether they try the move before another reminder.'
  }],
  ['level-designer',{
    Sound:'Compare the original audio condition with the proposed alternative. Keep the approach, destination, geometry, lights and all other sound fixed. Start the cue before the fork. Randomly assign each new visitor to one version. State only the destination. Count the first doorway or route taken without help out of everyone in each group. Record hesitation and recovery separately. Ask what they heard only after their choice.',
    Sightline:'Stand at the actual decision point and record which way a new visitor looks and turns without coaching. Compare two views that differ in one permitted visual cue only. Keep sound, route and goal fixed. Use fresh visitors for each view and count unaided first turns out of everyone who tried. Ask what drew them that way after the choice.'
  }]
]);

const intent=new Map([
  ['audience-researcher','Choose Order if the same viewers saw two cuts in sequence or preferred one version after seeing both. Choose Emotion to elicit feelings after a viewing. Choose Comprehension to learn what a viewer understood.'],
  ['player-researcher','Choose Baseline for planning unaided observations before a test, Interpretation for separating a remark from an observed action.'],
  ['playability-specialist','Choose Execution for a known move that fails, Discovery when the issue is finding a move without being told.'],
  ['onboarding-designer','Choose Transfer to test later recall after a lesson, Teaching to introduce a new move.'],
  ['level-designer','Select a way to compare first navigation choices. Choose Sound for audio or silence, Sightline for permission to vary one visual cue.']
]);

export function purposeOffer(role,q){
  if(!purposes.has(role)||q.length<45||q.split('?').length>3||
    !/\b(?:how|what|which|does|did|can|may|should|are|test|check|observe|tell|measure|compare|assess|evaluate|record)\b/iu.test(q)||
    !/\b(?:players?|people|participants?|viewers?|strangers?|testers?|beginners?|visitors?|audiences?|newcomers?|learners?|usability|playtests?|sessions?|first (?:choice|attempt|turn|move)|tutorial\w*)\b/iu.test(q)||
    /\b(?:always|must|instead|same device|only have|in order to|cannot|can.t|extra|also|deliberate\w*|intention\w*|mislead\w*|trick|deceive|fool|bias\w* interview|fixed order|two (?:ideas?|methods?|tests?)|code|explain why|design (?:a|the)|price|demand|sales|market|recruit\w*|money|budget|available|name it|one question|call it|licen[cs]\w*)\b|["“”@;:]/iu.test(q))return;
  // A repeated viewing is evidence of order, even when the change the
  // creator cares about is a feeling. Compare that order before using it.
  if(role==='audience-researcher' &&
    /\b(?:same|both|again|returned|first|second)\b/iu.test(q)&&
    /\b(?:screenings?|cuts?|edits?|viewings?|versions?)\b/iu.test(q)&&
    /\b(?:both|second|then|twice|again|in (?:this|that) order)\b/iu.test(q)&&
    /\b(?:saw|watched|showed|preferred|liked|laughed|had|felt|chose|picked|were|was)\b/iu.test(q))
    return offer('Check a repeat screening. Choose Order for a paired comparison, First for an unaided first impression.',{
      Order:purposes.get(role).Order,
      First:'Repeat exposure can change the reaction. You can describe what these people did, but cannot isolate the edit from its position in the viewing order. Randomly give each fresh viewer only one version. Keep the screening conditions identical. Record the same reaction at the same beat out of everyone in each group before discussing it.'
    });
  return offer('Identify the purpose of the study. '+intent.get(role)+' Decline for creative work, multiple tasks, real edits or requests outside these choices.',purposes.get(role));
}

// A binding label describes the gesture. The action name, button names and
// any requested style belong to the creator. Only offer generic pairs on
// short, unqualified requests for the gesture itself.
export function controlStudy(task,q){
  if(!task||q.length>280||q.split('?').length>2||
    /\b(?:custom|skip|different test|sources?|official|code|translate|in (?:french|english|spanish|german|portuguese|japanese|italian)|table|example|also|previous|instead|without|avoid|only|must|never|no|except|explain|names? of|theme\w*|style\w*|use|add|mention|include|words?|lines?|sentences?|characters?|game title)\b|[{}="\n“”@:;]/iu.test(q))return;
  if(task==='labels' &&
    /\b(?:two[- ]button chord|both buttons (?:together|at once)|two buttons (?:together|at once|simultaneously))\b/iu.test(q)&&
    /(?:^|[.?!]\s+)(?:give me|suggest|propose|draft|write|offer) (?:two|2) (?:short |brief )?(?:labels|names) for (?:its binding|(?:that|this|the|a) (?:chord|binding|combination|two[- ]button chord))(?: (?:on|in) (?:a|the) (?:controller|controls|gamepad|settings)(?: menu| screen)?)?[.?!]?$/iu.test(q)&&
    !/\b(?:hold|long|sequence|press then|attack|jump|dodge|ability|action|called|named)\b|[+]/iu.test(q))
    return offer('Give two short alternatives for a simultaneous press. Use Buttons for a binding or Gesture for an instruction. Decline if names or a particular style are supplied.',{
      Buttons:'Both at Once\nTwo-Button Press',
      Gesture:'Press Both\nPress Together'
    });
  if(task==='duration' &&
    /\b(?:compare|test\w*|check|measure|playtest\w*|observe|try|verify)\b/iu.test(q)&&
    !/\d|\b(?:already|studied|tested|seconds?|milliseconds?|version|current results?|intentionally|both buttons|in order|same group|why|how long|how much|what (?:value|number|time|duration))\b/iu.test(q))
    return offer('Compare the usability of two hold times. Choose what to look for first.',{
      Effort:'Watch for early releases and retries on deliberate holds.',
      Errors:'Watch for unwanted activation while doing an ordinary neighboring action.'
    },focus=>'Compare the current hold time with the proposed one on the same task and device. Alternate which length people try first. Keep other bindings fixed.\n\n'+
      focus+' For each length, count deliberate successes and misses out of attempted holds. Separately count accidental activations during the same ordinary tasks. Ask about comfort and fatigue afterward. Preserve a remappable alternative. Leave counts blank until tested.');
}
