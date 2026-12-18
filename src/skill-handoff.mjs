import { options } from './skill-choices.mjs';

// A stand-in can go to several departments. Give the receiving team a
// concrete test, one way to tell if it is useful and a separate final check.
const crafts=[
  [/sound|audio|foley/iu,{
    movement:'Play the movement twice. Mark where a footstep, impact or clothing rustle should begin. Leave the actual sound temporary.',
    placement:'Compare two listening positions. Mark where distance or an obstruction should change what we hear.',
    timing:'Mark the first audible cue against the nearest visible action. Try triggering it early and late. Which one feels detached?'
  },'Record or render with the final material. Compare timing, level and masking in the actual mix.'],
  [/scor(?:e|ing)|music|composer/iu,{
    tempo:'Try a temporary pulse against two picture changes. Check where it starts to rush the second change.',
    cue:'Try starting a temporary cue on each side of a pause. Listen for the point where it obscures the line.',
    motif:'Play a short theme against the rough cut twice, then leave it out. Which version makes the intended turn clearer?'
  },'After picture lock, check the cue against the final dialogue and cut frames before committing the recording.'],
  [/camera|cinematography/iu,{
    framing:'Match the intended height on the mark. Frame the widest pose and note the headroom and both side edges.',
    clearance:'Rehearse the proposed move with the proxy. Check where the subject first slips out of frame.',
    angle:'Compare two camera heights from the same mark. Which one keeps the important detail clear of the background?'
  },'Match the mark and lens with the finished subject. Recheck the full outline and focus before keeping the framing.'],
  [/lighting|gaffer/iu,{
    silhouette:'Compare the outline with and without a rim light. Mark where the edge disappears into the background.',
    shadow:'Keep the proxy on its mark. Compare the shadow edge with the key high and low. Ignore surface detail.',
    placement:'Move the key from front to side. Mark where the main cast shadow crosses the nearest surface.'
  },'Repeat with the final material. Check highlights, shadows and exposure on the actual surface.'],
  [/animation|animators?/iu,{
    clipping:'Scrub a tight turn. Mark the first frame where parts intersect. Use it to adjust the pose.',
    silhouette:'Block a turn and a stop. Check the outline at the fastest point and mark any shape that disappears.',
    timing:'Block the main movement at preview speed. Mark the first and last poses and check the silhouette at each one.'
  },'Replay that movement with the final rig and simulation. Check intersections, drag and settling before judging motion.'],
  [/gameplay|game design/iu,{
    spacing:'Play the same route twice. Vary the starting gap and mark where the second actor catches up or falls behind.',
    readability:'Run the route at play speed. Mark where a turn hides the target and whether there is time to react.',
    collision:'Replay one approach at two speeds. Compare the narrowest clearances and mark any snag that changes the spacing.'
  },'Repeat with final geometry and collisions. Compare clearance, spacing and line of sight at the same point.'],
  [/stunts?|stunt coordination/iu,{
    access:'Mark the planned access route and note any obstruction on the drawing.',
    clearance:'Mark the footprint on the plan and flag the narrowest gap for measurement.'
  },'Leave a fresh dimensions and load review of the real items to the qualified crew. This paper exercise authorizes no action.']
];
const names=crafts.map(([name])=>name.source).join('|');
const request=new RegExp('\\b('+names+')\\b(?: department| team)?\\s+(?:needs?|wants?(?! to wait)|has (?:the |a )?(?:stage|set|location|time|access)|can (?:try|use|test|check|review|rehearse))\\b','giu');
// Attribute material only to a supplier named on the same line.
const available=/\b((?:the |our )?(?:levels?|level design|wardrobe|costume|editorial|editing|engine|props|art|rigging|modeling|modelling|animation|sound|music|design|camera|lighting|environment|gameplay)(?: department| team)?) (?:can (?:share|supply|provide|send|offer)|has|have|made|prepared|built|finished|provides?|offers?)\b/giu;
const temporary=/\b(?:animatic|(?:gray|grey)box|stand[- ]in|substitute|placeholder|mock[- ]?up|blockout|provisional|rough|temporary|proxy|prototype|foam|plain (?:head|mesh|model)|test mesh)\b/iu;
const differentTask=/\b(?:send (?:it|a message|an email)|write|prose|script|tutorial|approve|authorize|calendar|budget|money|estimate|code|commands?|translate|compare|publish|post to|payment|schedules?|deadlines?|price|compensation|instructions? for|explain|why|what is|how (?:to|much|long))\b/iu;
const custom=/\b(?:steps?|versions?|project|earlier|as above|first person|dialogue lines?|json|markdown|bullets?|sentences?|words?|examples?|multiple|(?:two|three|\d+) (?:plans|options|ideas|tests)|different team|avoid|never|cannot(?! be mistaken)|do not|don['’]t|except|urgent|no tests?)\b|https?:|[<>=#{}$]/iu;
const asks=/\?|\b(?:coordinate|organize|arrange|plan|hand[- ]?off|suggest|propose|recommend|exchange)\b/iu;
const label=s=>s.replace(/^(?:the|our) /iu,'').replace(/^./u,c=>c.toUpperCase());

const hazards={
  fit:'If the substitute differs in a way that affects this test, stop and ask for that property to match.',
  repeat:'Run it twice with the same setup. If the result moves, return the mismatch before relying on it.',
  compare:'Change just one condition. If the difference disappears, flag which part of the stand-in needs replacing.'
};

function focusFor(tests,q,source){
  const all=Object.keys(tests);
  const wanted=all.filter(id=>new RegExp('\\b'+id+'\\b','iu').test(q));
  if(wanted.length)return wanted;
  if(tests.clearance && /\b(?:aisle|measure\w*|fit|dimensions?|width)\b/iu.test(q))return ['clearance'];
  if(tests.spacing && /\b(?:pursuit|chase|timing|catch\w*|gaps?)\b/iu.test(q))return ['spacing','collision'];
  if(tests.placement && /\b(?:map|level|scene|room|space|environment)\b/iu.test(source))
    return tests.timing?['placement','timing']:['placement','shadow'];
  return all;
}

function suppliers(fact){
  if(/\b(?:costume|garment|cape|wardrobe|sleeve)\b/iu.test(fact))return ['Wardrobe','Costume'];
  if(/\b(?:prop|puppet|head|mask|crates?|foam)\b/iu.test(fact))return ['Props','Art'];
  if(/\b(?:animatic|cut|edit)\b/iu.test(fact))return ['Editorial','Animation'];
  if(/\b(?:map|level|blockout|staircase)\b/iu.test(fact))return ['Levels','Environment Art'];
  return ['Art','Production'];
}

const missing=/\b(?:not|no|never|waiting|missing|without|isn['’]t|can['’]t|don['’]t|haven['’]t|didn['’]t|unavailable|refuses?|if|maybe|might|could|would|unless|expects?|only tomorrow|later|will (?:have|supply|provide|send)|not yet)\b/iu;
const inHand=/^(?:(?:we|i) (?:have|made|built)|here is|there is|(?:our|my|a|the|an) .{1,74}? (?:is (?:a |an |ready|available)|was built))\b/iu;
const unknownSource=/\b(?:from (?!our own)|provided by|supplied by|offered by|on loan|waiting for)\b/iu;

// Carry the creator's exact description rather than guessing a deadline,
// a drawing scale, a clearance or what material has already been approved.
export function provisionalTransfer(id,question,{guides,decisions,brief,limit,history}={}) {
  if(id!=='producer-coordinator'||limit||brief||guides?.length||decisions?.length||history?.length||
     question.length>540||differentTask.test(question)||custom.test(question)||!asks.test(question))return;
  const needs=[...question.matchAll(request)];
  if(needs.length!==1)return;
  const requestAt=needs[0].index;
  const facts=question.split(/[.!?;\n]/u).map(s=>s.trim()).filter(s=>temporary.test(s));
  if(facts.length!==1 || facts[0].length>150)return;
  const fact=facts[0];
  if(fact.includes(needs[0][0]) || missing.test(fact) || unknownSource.test(fact) ||
     question.includes(fact+'?'))return;
  const to=label(needs[0][1]);
  const [,tests,recheck]=crafts.find(([pattern])=>pattern.test(to));
  const providers=[...fact.matchAll(available)];
  if(providers.length>1 || (providers.length ? providers[0].index!==0 : !inHand.test(fact)))return;
  const supplier=providers.length?label(providers[0][1]):undefined;
  if(supplier?.toLowerCase()===to.toLowerCase())return;
  const team=supplier?[supplier]:suppliers(fact).filter(name=>name.toLowerCase()!==to.toLowerCase());
  const choices=focusFor(tests,question.slice(requestAt).split(/[.!?;\n]/u)[0],fact);
  const checks=Object.keys(hazards);
  const proposal=options({from:team,focus:choices,ifUncertain:checks},
    'Choose a supplier and a useful provisional test for '+to+'. '+
      choices.map(key=>key+' means '+tests[key]).join(' ')+
      ' Choose how to handle a doubtful result. Check the fit of the substitute, repeat the setup or compare one change.',
    ({from,focus,ifUncertain})=>'Proposed handoff · '+from+' → '+to+'\nTemporary material · “'+fact+'”\n\nTry now · '+label(focus)+
      '\n'+tests[focus]+' '+hazards[ifUncertain]+'\n\nWith the final material · '+recheck);
  return {...proposal,omitProject:true};
}
