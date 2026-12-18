import { options } from './skill-choices.mjs';

// These compact briefs already contain the two actions or the whole promise.
// Let a specialist design a test or choose emphasis without paraphrasing the
// player action, borrowing a story detail or promoting a future mode.
const standalone=/\b(?:project|title|previous|previously|continue|canvas|above|history|rewrite|instead|only return|compare to|code|implement\w*|instructions?|ignore|only if|never|except|unless|but also|step by step|only give|only a|return just|just a|include|style|tone|formal|funn\w*|poet\w*|rhyme\w*|headlines?|taglines?|hashtags?|questions only|specific|explain why|compare|alternat\w*|references?|sources?|markdown|json|table|bullets?|captions?|words?|sentences?|lines?|translate|in (?:english|french|spanish|japanese|german)|(?:two|three|four|\d+) (?:examples?|plans?|versions?|ideas?|ways|variants?|options?))\b|["“”<>{}/\\:;=\n]/iu;

function fixed(fields,guidance,compose) {
  return {...options(fields,guidance+' Use the supplied facts only.',compose),omitProject:true,
    failure:'The answer did not preserve the approved actions. Check the exact choices and ask again.'};
}

const once=/\b(?:change (?:their|her|his|my|your) mind|switch(?: sides)?|reverse (?:it|the choice|their choice)|change (?:the|their|your) choice) (?:only |just )?(?:once|one time)(?=[.!?]|$)/iu;
const action=/^(activate|award|charge|connect|drive|enable|feed|fill|fuel|heat|illuminate|light|open|operate|power|run|start|supply|turn on|warm) (?:a |an |the )?[a-z][a-z '’-]{1,43}$/iu;

function sharedResource(q) {
  if(!once.test(q)||(q.match(/\bonce\b/giu)??[]).length>1||!/\b(?:gdd|design|spec(?:ification)?|rule|state|acceptance)\b/iu.test(q) ||
    /\b(?:after|before|during|only when|when|if|then|either way|per|until|both|timer|seconds?|cost|costs|penalty|cooldown|simultaneous\w*|cannot|can't|no|not|without|and|lose|loses|also|later|more than)\b/iu.test(q) ||
    (q.match(/\bor\b/giu)??[]).length!==1)return;
  const pair=/(?:^|[.?!]\s+)(?:you can |a player can |the player can |either )?([a-z][a-z '’-]{2,52}?) or ([a-z][a-z '’-]{2,52}?) (?:with|using|from) ((?:the same|one|a single) [a-z][a-z -]{1,35})[.?!]/iu.exec(q);
  if(!pair)return;
  const [,a,b,resource]=pair;
  if(!action.test(a)||!action.test(b)||a.toLowerCase()===b.toLowerCase()||
    /\b(?:but|because|must|may|will|with|using|for|change|make)\b/iu.test(a+' '+b+' '+resource))return;
  const feedback={
    route:'Show the live connection moving from the old target to the new one. Keep a visible mark where it will land.',
    state:'Show a different shape for the active target and the inactive one. Swap them together when control changes.'
  };
  return fixed({feedback:Object.keys(feedback),start:['first','second']},
    'Choose route for a visible transfer or state for a status change. Decide which target to test first. Studio will also exercise the reverse order.',
    ({feedback:display,start})=>{
      const [first,next]=start==='first'?[a,b]:[b,a];
      return 'Proposed rule · Use '+resource+' for one target at a time. Start with both inactive and one switch available.\n\n'+
        'First choice · “'+a+'” or “'+b+'”. Activate that target immediately. Choosing it again changes nothing.\n\n'+
        'Switch · Move the resource to the other target once. Deactivate the old target in the same step. Mark the switch as spent. '+feedback[display]+'\n\n'+
        'Check · Try “'+first+'”, then “'+next+'”, then try the first again. Only “'+next+'” stays active. Reset and repeat in reverse.';
    });
}

// A promise needs a demonstrable event. A second sentence can describe a
// future feature, but it never supplies words for the pitch.
function shownMoment(q) {
  const parts=q.split(/\.\s+/u);
  if(parts.length!==3)return;
  const [now,later,request]=parts;
  const shown=/^(?:our|the|this) (?:demo|clip|cut|film|footage|trailer) (?:shows|features|depicts) ([a-z][a-z '’-]{2,85})$/iu.exec(now)?.[1];
  if(!shown || !/^[a-z][a-z '’-]{1,55} (?:is|are|remains?|exists?) (?:still (?:(?:only|just) )?|(?:only|just) )(?:in (?:our |the )?plans|on (?:our |the )?roadmap|(?:a |an )?(?:plan|proposal|idea|concept|design note))$/iu.test(later))return;
  const pitch=/^what (?:can|could|should) (?:our|the|this) (?:first |initial )?(?:marketing )?(?:campaign|pitch|trailer) (?:show|promise|highlight|lead with)(?:,? and how (?:can|could|should|would|do) (?:we|you|I) (?:test|tell|check|measure|know)\b[ a-z'-]{0,34})?\?$/iu;
  const test=/^how (?:can|could|should|would|do) (?:I|we|you) (?:measure|test|check) (?:what )?(?:the|our|this) (?:first )?(?:campaign|trailer|pitch) (?:actually )?(?:promises?|communicates?|shows?)\?$/iu;
  if(!pitch.test(request) && !test.test(request))return;
  return shown;
}

function simplePremise(q) {
  if(!/\b(?:marketing|promise|pitch|campaign|promote)\b/iu.test(q))return;
  const fact=/(?:^|[.!?]\s+)(?:we can (?:show|demonstrate)|we have|our demo (?:shows|has)) ((?:a|an|the) [a-z][a-z -]{2,66})[, ]+but [a-z -]{2,45} (?:is|are|remains?) (?:only |just )?(?:an? )?(?:plan|design note|concept|prototype idea|idea|on the roadmap|planned|proposal|unbuilt|unconfirmed)[.!?]/iu.exec(q)?.[1];
  if(!fact||/\b(?:not|no|don.t|without|avoid|could|might|will|also|and|or|yet|if|claim|new|release|date|spend|price|channel|social|send|full|strategy|budget|launch|today|age|post|trailer)\b/iu.test(q))return;
  return fact;
}

function campaign(q) {
  const fact=shownMoment(q) ?? simplePremise(q);
  if(!fact || /\b(?:should|not|nobody|no|never|pretend\w*|wish\w*|unfinished|planned|plans?|planning|expect\w*|concept\w*|prototype\w*|ideas?|mock\w*|sketch\w*|placeholders?|might|could|would|may|will|without|except|and|or|unless|if|propos\w*|notional|maybe|perhaps|promise\w*|set to|hop\w+ to|don['’]t|can['’]t|isn['’]t)\b/iu.test(fact))return;
  const takes={
    cause:'Start just before one decision and let its visible result play. Can someone explain what caused the change?',
    intent:'Start on the visible goal, then show the first move toward it. Can someone tell you what they would try next?'
  };
  return fixed({emphasis:Object.keys(takes)},
    'Choose cause to make the consequence clear, or intent to make the goal clear. The unbuilt idea stays out of the promise.',
    ({emphasis})=>'Lead with the demonstrated moment · “'+fact[0].toUpperCase()+fact.slice(1)+
      '.” Keep the planned feature out of the campaign.\n\nTest the demonstration privately with people drawn to that experience. '+takes[emphasis]+
      '\n\nShow the clip without explaining it. Ask what they expect to do. Record how many describe the demonstrated activity out of everyone asked. If a different feature comes up, revise the opening and try it with fresh viewers.');
}

function positioning(q) {
  if(!/\b(?:position\w*|sell|introduce|pitch|promote)\b/iu.test(q) ||
    /\b(?:always|before|after|must|should not|do not|don.t|no longer|new|also|instead|replace|spoiler warning|teaser|trailer|explain|length|time limit|deadline|version|other|both|two|title|ending is)\b/iu.test(q))return;
  const fact=/(?:^|[.!?]\s+)(?:our|the) (?:strongest |best |main |key |central )?(?:moment|choice|hook|interaction) is (?:choosing|deciding) (?:whether )?to ([a-z][a-z '’-]{1,48}) while ((?:an? |the )[a-z][a-z '’-]{2,55})[.?!]/iu.exec(q);
  if(!fact)return;
  const [,action,event]=fact;
  if(/\b(?:if|but|when|then|or|and|still|might|may|could|except|only|unless|not)\b/iu.test(action+' '+event))return;
  if(!/\b(?:playable|interactive|film|movie|clip|game|experience|teaser|short)\b/iu.test(q))return;
  const lines={
    choice:'Do you '+action+' while '+event+'?',
    cue:'While '+event+', do you '+action+'?'
  };
  return fixed({lead:Object.keys(lines)},
    'Choose the decision or the ongoing cue as the first detail the audience should hear.',
    ({lead})=>'“'+lines[lead]+'”\n\nShow the decision itself. Cut the preview before the result. Ask a new viewer what they control and what continues either way. Keep the line only if both are clear.');
}

const roles=new Map([['gdd-specialist',sharedResource],['marketing-audience-lead',campaign],['positioning-strategist',positioning]]);
export function factReview(roleId,question,{limit,guides,brief,decisions,history}={}) {
  if(!roles.has(roleId)||limit||brief||guides?.length||decisions?.length||history?.length||
    question.length>360||question.split('?').length>2)return;
  // “Only a plan” describes evidence. “Only a headline” specifies a form.
  const instructions=roleId==='marketing-audience-lead'
    ? question.replace(/\bonly (an? (?:plan|proposal|idea|concept|design note))(?=[.!?])/giu,'$1')
    : question;
  if(standalone.test(instructions))return;
  return roles.get(roleId)(question.trim());
}
