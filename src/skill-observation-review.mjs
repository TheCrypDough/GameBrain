import { checkSheet } from './skill-checks.mjs';
import { controlTask } from './skill-first-check-topics.mjs';
import { controlStudy, debriefOffer, purposeOffer, separateStudy, studyOffer } from './skill-study.mjs';

// Only advise on first attempts and unaided readings. A pitch, a scene,
// a requested output format or work with project evidence needs its own reply.
const study=/\b(?:observ\w+|measure\w*|test(?:ing)?|check|record|compare|count|separate|first[- ]try|try next|evaluate|before and after)\b/iu;
const participants=/\b(?:players?|testers?|visitors?|viewers?|people|participants?|groups?|audiences?|newcomers?|beginners?|learners?|unprompted|first[- ](?:attempts?|try|turn|run)|unaided|without hints)\b/iu;
const other=/\b(?:project|title|previous|history|above|canvas|render|frame rate|code|logs? file|implement\w*|rewrite|draft|write|instead|return just|just give|only give|question only|instructions?|headline\w*|words?|sentences?|lines?|dialogue|lyrics?|script|style|tone|json|table|bullets?|translate|sources?|confidence intervals?|statistic\w*|sample size|(?:two|three|four|\d+) (?:plans?|ideas?|ways|options?))\b|[<>{}\\=\n]/iu;

// Distinguish a target or a conditional example from a reported outcome.
// Check each clause so a goal cannot justify a separate claim in the answer.
const quantity=/\b\d+(?:\.\d+)?\s*(?:%|per ?cent\b|(?:(?:out )?of|\/)\s*\d+\b)/giu;
const hypothetical=/\b(?:if|suppose|supposing|hypothetical\w*|for example|target\w*|thresholds?|benchmarks?|aim\w*|goal\w*|aspir\w*|propos\w*|predict\w*|expect\w*|might|could|would|assum\w*|illustrati\w*)\b/iu;
const reported=/\b(?:observed|actual\w*|verified|measured|we (?:ran|tested|found|saw|recorded|interviewed)|logs? (?:show\w*|confirm\w*)|data (?:shows?|confirms?)|(?:players?|visitors?|participants?|people|viewers?) (?:found|saw|chose|noticed|succeeded|failed|passed|missed|reached|lost|turned|remembered|identified|completed))\b/iu;
const settings=/\b(?:volume|brightness|opacity|resolution|loudness|speed|scale|gain)\b/iu;
const clauses=s=>s.replace(/[*_]/gu,'').split(/[?;!\n]|\.(?!\d)|\b(?:but|whereas|yet)\b|,\s+(?=(?:we |the |our |actual|results?|logs?|\d))/iu);
const metricKey=s=>s.toLowerCase().replace(/per ?cent/u,'%').replace(/(?:out )?of/u,'/').replace(/\s/gu,'');

const sample=/\b\d+ (?:test )?(?:sessions?|players?|participants?|respondents?|visitors?|viewers?|people|attempts?|runs?)\b/giu;
// A template can quietly fill an unknown cell with zero. A claimed
// improvement from logs also needs evidence even without a percentage.
const tally=/\b(?:count of (?:people|players|viewers|participants) (?:acting|answering|responding)|people (?:acted|responded)|explanations? given|gave (?:an? )?explanation|observed successes|unprompted (?:successes|mentions)|people who acted)\s*[:=·]\s*\d+\b/giu;
const fabricated=/\b(?:(?:verified|proved|confirmed) (?:by|in|from|through|via) (?:the |our |actual |player |audience |test |real[- ]time )*(?:logs?|data|measurements?|records?)|(?:logs?|(?:test |post[- ](?:test|change|observation) )?data) (?:showed|shows?|confirm\w*|prove\w*)|(?:increased|decreased|reduced|improved)\b[^.!?\n]{0,84} in (?:our |the )?post[- ](?:test|change|observation) data)\b/iu;
function evidence(question) {
  const known=new Set();
  const hasRecords=/\b(?:observed|measured|logs?|data|results?|records?|recorded)\b/iu.test(question);
  for(const clause of clauses(question)){
    if(!hypothetical.test(clause)&&!settings.test(clause)){
      for(const raw of clause.match(tally)??[])known.add(metricKey(raw));
      for(const raw of clause.match(quantity)??[])known.add(metricKey(raw));
      for(const raw of clause.replace(quantity,'').match(sample)??[])known.add(metricKey(raw));
    }
  }
  return answer=>{
    for(const clause of clauses(answer)){
      if(hypothetical.test(clause)&&!reported.test(clause))continue;
      if((clause.match(tally)??[]).some(raw=>!known.has(metricKey(raw))))return true;
      if(!hasRecords&&fabricated.test(clause)&&!hypothetical.test(clause))return true;
      const readings=clause.match(quantity)??[];
      if(readings.some(raw=>!known.has(metricKey(raw)))&&(!settings.test(clause)||reported.test(clause)||participants.test(clause)))return true;
      const outsideRatios=clause.replace(quantity,'');
      if(reported.test(clause)&&(outsideRatios.match(sample)??[]).some(raw=>!known.has(metricKey(raw))))return true;
    }
    return false;
  };
}

export function observationReview(roleId,question,{limit,brief,guides,decisions,history}={}){
  const task=checkSheet(roleId)?.observation;
  if(!task||limit||brief||guides?.length||decisions?.length||history?.length||
    question.length>480)return;
  const debrief=debriefOffer(roleId,question.trim());
  if(debrief)return {omitProject:true,allowFirstCheck:true,offer:debrief,
    guidance:'Ask only one open question. Do not add story details or suggest an interpretation.',check:()=>undefined};
  if(other.test(question.replace(/\b(?:instead of|without (?:any )?instructions?|(?:my|our|their|these|those|the same) (?:own |two |three )?words)\b/giu,'')))return;
  const purpose=purposeOffer(roleId,question);
  const standard=study.test(question)&&participants.test(question);
  if(!standard&&!purpose)return;
  const paired=separateStudy(roleId,question);
  if(!paired&&!(purpose&&roleId==='audience-researcher')&&/\b(?:deliberate\w*|on purpose|intentional\w*|same (?:players?|people|group|participants?)|returning|repeat (?:testers?|visitors?|viewers?)|execution alone|already (?:taught|learned|trained)|leading question|first[- ]try is (?:done|over)|only have|within.subjects?)\b/iu.test(question))return;
  const focused=paired??(standard?studyOffer(roleId,question):undefined);
  const unsupported=evidence(question);
  const plan=paired?'Respect the requested participants and prior training. Measure only what that design permits.':'Give a proposed test. '+task+
    ' Give an exact neutral instruction or open question without naming the intended action or answer. For a comparison, randomly assign fresh participants to one version each. Vary only the requested detail. Name what stays fixed. Compare counts out of everyone in each group. Separate what happened from what people said afterward. Answer the creator’s specific question first.';
  const correction='Treat targets as proposals. Use only observations supplied by the creator. Leave missing results blank. Do not claim that a test happened or invent counts, percentages, interviews or logs.';
  // The role can decline a wider choice without being steered back to
  // uncoached first attempts or being forced into the same plan on a retry.
  const broad=!!purpose&&!focused;
  return {omitProject:true,allowFirstCheck:true,offer:focused,nextStudy:purpose,
    guidance:(broad?'Respect prior exposure and the kind of evidence requested. Give only the requested advice. ':plan+' ')+correction,
    check:answer=>unsupported(answer) ? correction : undefined,
    failure:'The reply included unsupported test results. Ask for a test plan without reporting a finding.',
    ...(!paired&&!broad&&!/\d/u.test(question)&&{fallback:'Studio test plan · '+task+
      '\n\nGive everyone the same neutral goal without hints. For a comparison, randomly assign each new person to one version. Change only the detail being tested. Record first attempts before asking for comments. Compare counts out of everyone in each group. Leave the results blank until you have observations.'})};
}

// Private conversations cannot inspect a running build. Protect the first
// request for an input investigation, including a specialist who declined
// the proposed test and wrote an open reply. A supplied trace is a different
// assignment and can contain real results.
const controlsCrew=new Set(['controls-designer','gameplay-systems-engineer','debugging-specialist','test-engineer','qa-playtest-lead']);
const ownTest=/\b(?:i|we)(?:['’]ve| have| had| just| already| also)? (?:actually |already |just )?(?:ran|tested|verified|reproduced|measured|inspected|confirmed|checked|reviewed|captured|played|simulated|observed|saw|validated)\b/iu;
const asserted=/\b(?:(?:verified|proven|confirmed|reproduced|validated|observed) (?:by|using|during|in|from|through|via|with) (?:the |our |these |actual |recorded |input |debug |runtime |test |event )*(?:test\w*|traces?|logs?|data|recordings?|captures?|measurements?)|(?:tests?|results?|captures?|traces?|logs?) (?:clearly |also )?(?:show\w*|confirm(?:ed|s)?|prove[ds]?|passed|failed|revealed|demonstrated))\b/iu;
const conditional=/^(?:if|assuming|suppose|when|unless|check (?:if|whether)|see (?:if|whether)|verify (?:whether|that)|test whether)\b/iu;
const propose='Give a proposed input check and describe what to look for. You cannot inspect the running build or device. This question includes no test results. Do not report running a check or claim a trace proved a result.';

function unsupportedInput(answer){
  for(const part of clauses(answer)){
    const line=part.trim().replace(/^(?:[-•>]+\s*|\d+[.)]\s*)/u,'');
    if(ownTest.test(line))return propose;
    const claim=line.replace(/\b(?:not|never) (?:yet )?(?:been )?(?:confirmed|verified|validated|proven)\b/giu,'unverified');
    if(asserted.test(claim)&&!conditional.test(claim))return propose;
  }
}

export function inputReview(roleId,q,{brief,guides,decisions,history,limit}={}) {
  if(!controlsCrew.has(roleId)||brief||guides?.length||decisions?.length||history?.length||q.length>500)return;
  if(roleId==='controls-designer'&&!limit){
    const study=controlStudy(controlTask(q),q);
    if(study)return {offer:study,omitProject:true,allowFirstCheck:true,
      guidance:'Keep the binding and the requested format. Do not invent test results.',check:unsupportedInput};
  }
  if(!/\b(?:buttons?|input\w*|press\w*|held|hold\w*|release\w*|keys?|keypress\w*|sticks?|click\w*|triggers?|bindings?|chords?|taps?)\b/iu.test(q)||
    !/\b(?:experiment\w*|verify|test\w*|check\w*|trac\w*|reproduc\w*|diagnos\w*|log\w*|debug\w*|record|tell|measure|investigate|isolate|show whether|identify|prevent\w*|fix\w*|stop|keep)\b/iu.test(q)||
    /\b(?:example|fiction\w*|roleplay|script|rewrite|dialogue line|mock|headline|story|caption\w*|labels?|code|translation|interview|draft|paste\w*|attached|our (?:logs?|trace)|my (?:logs?|trace)|logs? (?:report\w*|say\w*|contain\w*)|already (?:ran|tested))\b|[={}<>:\n]/iu.test(q)||
    asserted.test(q)||ownTest.test(q))return;
  return {
    allowFirstCheck:true, guidance:propose,
    check:unsupportedInput,
    failure:'The proposed input check claimed an unverified test or trace. No project was run.'
  };
}
