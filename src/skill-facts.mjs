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
const uncertain=/\b(?:should|not|nobody|no|never|pretend\w*|wish\w*|unfinished|planned|plans?|planning|expect\w*|concept\w*|prototype\w*|ideas?|mock\w*|sketch\w*|placeholders?|might|could|would|may|will|without|except|and|or|unless|if|propos\w*|notional|maybe|perhaps|promise\w*|set to|hop\w+ to|don['’]t|can['’]t|isn['’]t)\b/iu;

function demonstratedBrief(q) {
  const parts=q.split(/\.\s+/u);
  if(parts.length===4 && /^(?:we(?:['’]re| are)|I(?:['’]m| am)) (?:cutting|making|planning|preparing|editing) (?:a|the|our|my) (?:clip|teaser|trailer|promo|ad)$/iu.test(parts[0]))parts.shift();
  if(parts.length!==3)return;
  const [now,later,request]=parts;
  const shown=/^(?:(?:our|the|this) (?:demo|clip|cut|film|footage|trailer) (?:shows|features|depicts)|(?:our|my|the) (?:only |available |recorded )?(?:clip|footage|shot|recording) (?:is|shows)|(?:we|i|our team) (?:already )?(?:recorded|filmed|captured|shot)|(?:the (?:only )?(?:thing|clip|shot|footage) )?(?:we|i) can (?:screen|show|play)(?: today| now)? is) ([a-z][a-z '’-]{2,85})$/iu.exec(now)?.[1];
  const planned=/^[a-z][a-z '’-]{1,55} (?:is|are|remains?|exists?) (?:still (?:(?:only|just) )?|(?:only|just) )(?:in (?:our |the )?plans|on (?:our |the )?roadmap|(?:a |an )?(?:plan|proposal|idea|concept|design note))$/iu;
  const paperwork=/^[a-z][a-z '’-]{1,55} (?:is|are|remains?|appears?|exists?) (?:still |only |just )?(?:in|on) (?:a |the |our |my )?(?:pitch deck|storyboard|wish list|design notes?|roadmap|concept art|plans?)(?: somewhere)?$/iu;
  if(!shown||(!planned.test(later)&&!paperwork.test(later)))return;
  return {shown,request};
}

// An article plus a short subject can also be a complete headline brief.
// Restrict framing to the available word budget. Never complete a headline
// with a prop, character or promise from the pitch or the future feature.
function subjectHeadline(q) {
  const brief=demonstratedBrief(q);
  if(!brief || uncertain.test(brief.shown))return;
  const match=/^(?:give (?:me|us)|write|draft|suggest) (?:a|one) (two|three|four|five|six|[2-6])[- ]word (?:headline|title) (?:about|for) (?:the |this )?([a-z]+(?: [a-z]+){0,3})[.!]?$/iu.exec(brief.request);
  const subject=/^(?:a|an|the) ([a-z]+(?: [a-z]+){0,3})$/iu.exec(brief.shown)?.[1];
  if(!match||!subject||/\b(?:on|to|by|that|with|for|from|of|in|is|at|under|but|only|can|ignore|write|include|show|featuring)\b/iu.test(subject))return;
  const topic=match[2].toLowerCase();
  if(!(' '+subject.toLowerCase()).endsWith(' '+topic))return;
  const total=Number(match[1])||['zero','one','two','three','four','five','six'].indexOf(match[1].toLowerCase());
  const title=subject.replace(/\b[a-z]/gu,c=>c.toUpperCase());
  const frames=[
    {subject:title},
    {label:'The '+title,invitation:title+', Anyone?'},
    {feature:'Inside the '+title,invitation:'Meet the '+title},
    {feature:'A Look at '+title,invitation:'A Glimpse of '+title}
  ][total-title.split(' ').length];
  if(!frames)return;
  return fixed({frame:Object.keys(frames)},'Pick a label for a direct name, an invitation to address the audience, or a feature for an editorial headline. Use subject for the bare name.',({frame})=>frames[frame]);
}

function shownMoment(q) {
  const brief=demonstratedBrief(q);
  if(!brief)return;
  const {shown,request}=brief;
  const pitch=/^what (?:can|could|should) (?:our|the|this) (?:first |initial )?(?:marketing )?(?:campaign|pitch|trailer) (?:show|promise|highlight|lead with)(?:,? and how (?:can|could|should|would|do) (?:we|you|I) (?:test|tell|check|measure|know)\b[ a-z'-]{0,34})?\?$/iu;
  const test=/^how (?:can|could|should|would|do) (?:I|we|you) (?:measure|test|check) (?:what )?(?:the|our|this) (?:first )?(?:campaign|trailer|pitch) (?:actually )?(?:promises?|communicates?|shows?)\?$/iu;
  const clip=/^what (?:exactly )?(?:do|can|could|should|would) (?:we|you|I) (?:show|include|lead with) in (?:a|an|our|my|the|this) (?:(?:launch|announcement|first|promotion(?:al)?) )?(?:promo|clip|trailer|preview|teaser|ad)\?$/iu;
  const teaser=/^what (?:can|could|should|would) (?:we|you|I) (?:(?:safely|honestly|actually) )?(?:tease|show|promise|highlight)(?: (?:here|now|today|in the teaser))?\?$/iu;
  const introduction=/^how (?:do|could|can|should|would) (?:i|we|you) (?:introduce|present|frame|show) (?:this|it|the clip|the footage) (?:privately|(?:at|for) a private (?:viewing|showing|screening|preview))\?$/iu;
  if(![pitch,test,clip,teaser,introduction].some(pattern=>pattern.test(request)))return;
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
  if(!fact || uncertain.test(fact))return;
  if(/\b(?:privately|private (?:viewing|showing|screening|preview))\b/iu.test(q)){
    const intro={
      viewing:'I’d like to show you this early footage privately. What do you notice first?',
      meaning:'Here’s a private first look. Tell me what you think happened when the clip ends.'
    };
    return fixed({focus:Object.keys(intro)},'Pick a viewing invitation for a first impression or meaning for an interpretation. Only the confirmed footage can be shown.',
      ({focus})=>'Private introduction · “'+intro[focus]+'”\n\nShow only the material you described · “'+fact+'”. Stop at the end of that recording. Leave proposed shots, sound and features out. Ask the viewer for their reading before sharing your intentions.');
  }
  if(/\b(?:film|filmed|shot|captured|recorded|footage|clip|cut|announcement|teaser|trailer)\b/iu.test(q)){
    const edit={
      cause:'Begin just before the action. Stay with it long enough to show what visibly changes.',
      intent:'Start at the first frame where the goal reads. Carry the action through to its visible result.'
    };
    return fixed({emphasis:Object.keys(edit)},'For the recorded action, pick cause for its consequence or intent for its goal. Keep plans out.',
      ({emphasis})=>'Lead with the demonstrated moment · “'+fact[0].toUpperCase()+fact.slice(1)+
        '.” Keep the planned feature out of the clip.\n\n'+edit[emphasis]+
        ' Use only what is visible in the available footage. Show the cut privately without explaining it.\n\nAsk “What just happened?” Count who describes the demonstrated action out of everyone asked. If viewers expect an unshown feature, check the cut and wording before using it.');
  }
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

// A first pitch can name a demonstrated action. Never let the model replace
// the verb with a new control or invent what happens after the choice.
function playerPromise(q) {
  const parts=q.split(/[.!]\s+/u);
  const request=parts.pop();
  if(parts.length<1||parts.length>2||
     !/^(?:in your role,? )?what (?:would|could|can) you (?:contribute|say|propose|lead with|do)(?: first)?(?: (?:in|from) your role)?\?$/iu.test(request))return;
  const premise=parts.join('. ');
  if(!/\b(?:films?|movies?|experience|playable|interactive|shorts?|games?)\b/iu.test(premise) ||
     uncertain.test(premise) || /\b(?:later|once|if|although|except|only|but|before|after|requires?|ignore|imagine|suppose|conditional|perhaps|possibly|eventually|claim\w*|unbuilt|unverified|unfinished|unavailable|idea|goal|pitch|roadmap|draft|wish|hope|target|mockup|imagined|false)\b/iu.test(premise))return;
  const action=/^(?:(?:in|during) (?:a|an|the|our) [a-z -]{2,55},? )?(?:(?:the|a|each) (?:player|viewer|visitor) can|(?:players|viewers|visitors) can|(?:a|an|the|our) [a-z -]{2,55} lets (?:players|viewers|visitors|families)) ([a-z][a-z ’'-]{2,65})$/iu;
  const shown=action.exec(parts[0])?.[1];
  if(!shown || (premise.match(/\b(?:can|lets)\b/giu)??[]).length!==1 ||
     /\b(?:can|let|make|tell|guarantee|promise|offer|generate|write|ask|include)\b/iu.test(shown) ||
     !/^[a-z]+ (?:an? |the )?[a-z'-]+(?: [a-z'-]+){0,5}$/u.test(shown))return;
  return fixed({lead:['invitation','statement']},'Choose whether the audience should hear a question or a direct statement. The creator supplies the exact action.',
    ({lead})=>'“'+(lead==='invitation'?'Will you '+shown+'?':'You can '+shown+'.')+'”\n\nShow a fresh viewer the moment before that choice. Ask what they expect to control. Remove any implication the current version cannot demonstrate. Keep this draft private.');
}

function positioning(q) {
  const promise=playerPromise(q);
  if(promise)return promise;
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

// A private line for concept art is a writing task. Keep the project
// backstory and the campaign worksheet out of this reply.
function privateConcept(q){
  if(!/\b(?:sketch(?:es)?|drawings?|concept art|storyboards?)\b/iu.test(q)||
    !/\b(?:private|privately|internal)\b/iu.test(q)||
    !/\b(?:one|a single|1) (?:[a-z-]+ ){0,2}(?:line|sentence|caption|invitation|tagline)\b/iu.test(q)||
    !/\b(?:no|without|no usable|do not have|don['’]t have) (?:a |any )?(?:finished |working |playable )?(?:recording|video|clip|footage|build|demo|game)\b/iu.test(q)||
    /\b(?:only if|unless|posted|publish\w*|share it|also|quote|words?|translate|in (?:english|french|german|spanish|japanese|italian|portuguese)|together with|instructions?|previous|project|must|include|then|history|explain|alternative\w*|json|markdown)\b|[“”"@<>{}\n]/iu.test(q))return;
  const medium=/\b(?:we|i) (?:only |just )?(?:have|made|prepared|drew) (?:a few |some |a |one )?((?:pencil )?sketch(?:es)?|drawings?|concept art|storyboards?)\b/iu.exec(q)?.[1].toLowerCase();
  if(!medium||/\b(?:lost|missing|permission|cannot use|unavailable|unapproved|private notes|not (?:ours|mine)|tone|style|funny|puns?|rhyme\w*|names?|named|mention|using|exact)\b/iu.test(q))return;
  const genre=/\b(?:a|the|my|our|this) (sci-fi|science fiction|fantasy|mystery|comedy|adventure|horror|western|drama) (?:concept|idea|project|film|game)\b/iu.exec(q)?.[1].toLowerCase();
  const idea=genre ? 'our '+genre+' concept' : 'the idea';
  const lines={
    invitation:'Join me for a private first look at '+idea+' through the '+medium+'.',
    process:'A private look at the '+medium+' behind '+idea+'.'
  };
  return fixed({focus:Object.keys(lines)},
    'Select invitation to speak directly to a guest or process to foreground the art. No visual content has been verified.',
    ({focus})=>lines[focus]);
}

const roles=new Map([['gdd-specialist',sharedResource],['marketing-audience-lead',campaign],['positioning-strategist',positioning]]);
export function factReview(roleId,question,{limit,guides,brief,decisions,history}={}) {
  if(!roles.has(roleId)||limit||brief||guides?.length||decisions?.length||history?.length||
    question.length>360||question.split('?').length>2)return;
  if(roleId==='marketing-audience-lead'){
    const line=subjectHeadline(question.trim()) ?? privateConcept(question);
    if(line)return line;
  }
  // “Only a plan” describes evidence. “Only a headline” specifies a form.
  const instructions=roleId==='marketing-audience-lead'
    ? question.replace(/\bonly (an? (?:plan|proposal|idea|concept|design note))(?=[.!?])/giu,'$1')
    : question;
  if(standalone.test(instructions))return;
  return roles.get(roleId)(question.trim());
}
