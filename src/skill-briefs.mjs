import { options } from './skill-choices.mjs';

// In a self-contained writing brief the working title and project pitch can
// introduce unapproved story facts. Keep those out of the draft. Leave briefs
// with explicit project references and attached direction on the normal path.
const needsContext=/\b(?:project|title|description|canvas|above|previous|earlier|history|continue|rewrite|revise|edit my|use my|explain|review|links?|sources?)\b/iu;
const customForm=/\b(?:quote exactly|verbatim|steps?|multiple|options|versions|variants|alternatives|headline|tagline|captions?|hashtags?|json|markdown)\b/iu;
const style=/\b(?:rhym\w*|poem|haiku|language|translate|tense|in character|mood|style|tone|formal|witty|poetic|funny|dramatic|punchy)\b/iu;
const translation=/\b(?:in(?:to)? (?:spanish|french|german|chinese|japanese|latin|italian|portuguese|korean|arabic|russian)|english only)\b/iu;
const one=/\b(?:one|1|a single|single)\s+(?:(?:short|spoken|voice[- ]?over|store|brief|narration|storefront|store page|opening)\s+){0,3}(?:line|sentence)\b/iu;
const sentence=new Intl.Segmenter('en',{granularity:'sentence'});

function plan(fields,guidance,compose) {
  return {
    ...options(fields,guidance+' The question is your entire source.',compose),
    omitProject:true,
    failure:'I couldn’t verify that one line against the supplied facts. Give the essential fact or activity in its own sentence.'
  };
}

const terms=s=>s.toLowerCase().match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)??[];
function storeSentence(q) {
  const unsupported=/\b(?:co[- ]?op|multiplayer|or|released?|preorder|wishlist|coming|sale|price|online|cast|film|trailer|available|finished)\b/iu;
  const speculative=/\b(?:will|can|could|might|assume|may|plans?|planned|planning|maybe|future|tentative|possible|was|used to|would|intend\w*|consider\w*)\b/iu;
  const constraint=/\b(?:include|exclude|mention|except|avoid|not|never|no longer|don['’]t|isn['’]t|ignore|instead|without|neither|nor)\b/iu;
  if (unsupported.test(q) || speculative.test(q) || constraint.test(q)) return;
  const modes=q.match(/\b(?:single[- ]player|solo)\b/giu);
  const states=q.match(/\b(?:unfinished|prototype|in development|work in progress)\b/giu);
  if (modes?.length!==1 || states?.length!==1) return;
  const mode=modes[0].toLowerCase().replace(' ','-'),status=states[0].toLowerCase();
  const subject=status==='prototype'?mode+' prototype':status==='unfinished'?'unfinished '+mode+' game':
    mode+' game '+(status==='in development'?'in development':'in progress');
  // Keep the full object and location, including articles. Only the first
  // verb may be inflected. A different verb can promise a different game.
  const phrases=[...q.matchAll(/(?:\b(about) |\b(?:where|in which) you |(?:^|[.?!]\s+)you )([a-z]{2,30}) ([\p{L}\p{N} ’\x27-]{2,125})(?=[.!?]|$)/giu)];
  if (phrases.length!==1) return;
  const [,about,source,tail]=phrases[0];
  const indirect=/^(?:are|were|have|had|must|should|try|actually|only|just|really|also|already|always|want|play|need|wish|might|like|prefer|buy|own|start|imagine|think|mean|first|then|now)$/iu;
  const qualifier=/\b(?:you|your|game|store|players?|play|development|prototype|single[- ]player|solo|unfinished|but|only|without|words?|claims?|features?|write|sentence|description|please|no|not)\b/iu;
  if ((about && !/ing$/iu.test(source)) || indirect.test(source) || qualifier.test(tail)) return;
  const word=source.toLowerCase();
  return plan({verb:about?null:[word],opening:['action','status']},
    'Keep the exact activity from the question. Put the first verb alone in verb, in the imperative. Convert a gerund to the base verb. Studio appends the complete object and setting as written and adds the supplied '+subject+'. Choose action or status for the opening.',
    ({verb,opening})=>{
      const v=verb.toLowerCase();
      if (!/^[a-z]{2,30}$/u.test(v)) return;
      if (about && ![v+'ing',v.replace(/e$/u,'')+'ing',v+v.at(-1)+'ing',v.replace(/ie$/u,'y')+'ing'].includes(word)) return;
      const phrase=v+' '+tail.trim();
      return opening==='action' && !/\bin\b/iu.test(tail)?phrase[0].toUpperCase()+phrase.slice(1)+' in this '+subject+'.':
        'In this '+subject+', '+phrase+'.';
    });
}

// Make two speakable readings of one explicit off-screen fact. Change
// emphasis, never convert an absence into the date when the event happened.
// “First concert in seven years” and “first concert seven years ago” differ.
const span=String.raw`(?:[1-9]\d{0,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty) (?:years?|months?|winters?|summers?|days?|weeks?|decades?)`;
const elapsed=new RegExp(`\\b${span}\\b`,'giu');
const endTime=new RegExp(`^(.+) ((?:for the first time in |after |for )${span}(?: away)?|${span} (?:ago|late))\\.$`,'iu');
const startTime=new RegExp(`^(After ${span}(?: of [a-z ]{1,30})?), (.+)\\.$`,'iu');
const present=new RegExp(`^This is ((?:the|his|her|their) first [a-z ]{1,40} in ${span})\\.$`,'iu');
const up=s=>s.charAt(0).toUpperCase()+s.slice(1);
const down=s=>s.replace(/^(?:A|An|The|This|Her|His|Their|Our|Its|She|He|We|They|After|For|It|My)\b/u,t=>t.toLowerCase());
function alternate(fact) {
  const intro=fact.match(startTime);
  if (intro) return up(intro[2])+' '+down(intro[1])+'.';
  const ending=fact.match(endTime);
  if (ending) {
    // Don't strand a copula, modifier or part of a multi-word number.
    const clause=ending[1];
    if (!clause.includes(' ') || /,|\b(?:was|were|is|are|about|around|at|before|over|since|only|by|than|almost|just|exactly|ago|roughly|nearly|some|under|perhaps|maybe|\d+|\w+ty|hundred|thousand)$/iu.test(clause)) return;
    return up(ending[2])+', '+down(clause)+'.';
  }
  const now=fact.match(present);
  if (now) return up(now[1])+'.';
}

function narration(q) {
  if (!/\b(?:voice[- ]?over|narration|narrate|silent shot|on screen|over (?:the |a )?shot)\b/iu.test(q) ||
      /\b(?:avoid|omit|skip|leave out the|exclude|except|instead|change|hide|keep secret|use|without mentioning|reveal)\b/iu.test(q) ||
      /\b(?:rhythm|person|perspective|metaphor|seconds?|words?|negative|positive|imply|subtext)\b/iu.test(q)) return;
  const spans=q.match(elapsed);
  if (spans?.length!==1) return;
  const segments=[...sentence.segment(q)].map(s=>s.segment.trim());
  const index=segments.findIndex(s=>s.includes(spans[0]));
  const fact=segments[index];
  if (!fact || index>1 || fact.length>150 || !/^[\p{Lu}][\p{L}\d ,'-]+\.$/u.test(fact) ||
      /\b(?:mention|write|give|must|need|never|not|tell|say|speak|should|ignore|secret|narrate|read|want|pretend)\b/iu.test(fact) ||
      /\b(?:voiceover|line|caption|include|picture|story|screen|see|show|action|because|where|but|if|and|who|that|which|then|until|when|while)\b/iu.test(fact)) return;
  const rest=segments.filter(s=>s!==fact).join(' ');
  if (!one.test(rest)) return;
  const exclusions=[...rest.matchAll(/\b(?:do not|don['’]t|never) mention (?:the |a )?([\p{L}]+)[.!?]/giu)];
  if ((rest.match(/\b(?:do not|don['’]t|never)\b/giu)??[]).length!==exclusions.length ||
    exclusions.some(([,term])=>terms(fact).includes(term.toLowerCase()))) return;
  const second=alternate(fact);
  if (!second) return;
  const choices=[second,fact];
  return plan({reading:choices},
    'Pick the most natural spoken reading for the picture. Both readings keep the same event and interval. Let the audience hear the new information where it will land best. Do not read the visible action aloud.',
    ({reading})=>reading);
}
export function briefReview(role,question,{limit,guides,decisions,brief}={}) {
  if (!['store-copywriter','narrator'].includes(role) || guides?.length || decisions?.length || brief ||
      limit || question.length>700 || !one.test(question) || needsContext.test(question) || customForm.test(question) ||
      style.test(question) || translation.test(question) || /https?:|[<>{}`=]/iu.test(question)) return;
  return role==='store-copywriter'?storeSentence(question):narration(question);
}
