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
  if(!['audience-researcher','player-researcher'].includes(roleId)||
    !/^(?:give me|write|suggest|draft) (?:a single|one) (?:neutral|open(?:-ended)?) question (?:to ask )?(?:(?:the )?(?:viewers|players|audience) )?(?:at the end of|after) (?:a |the |my |our )?(?:short )?(?:film|movie|scene|game|session|playtest)(?: about [a-z][a-z '’-]{1,60})?[?.!]?$/iu.test(q)||
    /\b(?:and|or|but|include|except|without|only|please|explain|answer|translate|use)\b/iu.test(q))return;
  return offer('Give one neutral, open question after the experience. Pick the closest focus.',{
    Recall:'What stayed with you most?',
    Meaning:'What do you think happened?',
    Expectation:'What did you expect to happen next?'
  });
}
