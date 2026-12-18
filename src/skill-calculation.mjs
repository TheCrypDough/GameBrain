import { checkSheet, measureSkill } from './skill-checks.mjs';

// Ordinary craft questions still go to the selected specialist. When a
// creator supplies positions or funnel counts, the model can classify only
// the literal quantities in that question. Studio does the arithmetic.
const syncId = 'lip-sync-timing-specialist';
const startsId = 'campaign-analyst';
const words = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ');
const literal = /(?<![\w./])(?:\d{1,3}(?:,\d{3})+|\d+(?:\.\d+|\/\d+)?|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?=\b|k?hz\b|fps\b)/giu;
const shrink = /\b(?:(?:trim|shorten|reduc|remov|cutting|shorter)\w*|frames? earlier)\b/iu;
const expand = /\b(?:(?:lengthen|extend|insert|longer)\w*|frames? later|add\w* (?:\w+ )?frames?)\b/iu;
const token = (...items) => ({ type:'string', enum:items });

function matchesRequest(role, question) {
  if (role === 'editor') return /\bsource (?:frame|in)/iu.test(question) && /\bframes?\b/iu.test(question);
  if (role === syncId) return /\bsamples?\b/iu.test(question) && /\b(?:frames?|fps)\b/iu.test(question) &&
    /\b(?:markers?|closures?|landmarks?|sync|offsets?|drift|export|render)\b/iu.test(question);
  return role === startsId && /\bvisits?\b/iu.test(question) && /\b(?:starts?|plays?|conversions?|rates?)\b/iu.test(question);
}
// Limit choices by units present beside a number. A frame rate is never
// a trim length. Bind explicitly labelled cells instead of making the
// model transcribe punctuation in a second pass.
function ledger(question) {
  const entries = [...question.matchAll(literal)].map(match=>({
    raw:match[0], left:question.slice(0,match.index).trimEnd(),
    right:question.slice(match.index+match[0].length).trimStart()
  }));
  const one = test => {
    const selected = entries.filter(test);
    return selected.length === 1 ? selected[0].raw : undefined;
  };
  const rate = entries.find(e=>/^k?hz\b/iu.test(e.right));
  const hz = one(e=>/^k?hz\b/iu.test(e.right));
  const fps = one(e=>/^fps\b/iu.test(e.right));
  const unit = hz && (/^khz\b/iu.test(rate.right)?'kHz':'Hz');
  const changeBy = one(e=>/\bby$/iu.test(e.left) && /^frames?\b/iu.test(e.right));
  const sourceIn = one(e=>/\b(?:start\w* (?:at|on) source frame|first source frame(?: is)?|source in(?: is)?)$/iu.test(e.left) ||
    /^is the in point\b/iu.test(e.right));
  const duration = one(e=>/^-frame (?:\w+ ){0,2}(?:shot|clip|placement)\b/iu.test(e.right) ||
    /\b(?:lasts|runs|is|for)$/iu.test(e.left) && /\bsource frame\b/iu.test(e.left) && /^frames?\b/iu.test(e.right));
  const sourceCue = one(e=>/\b(?:cue|marker|beat)\s+(?:at|on) source frame$/iu.test(e.left));
  const sequenceStartFrame = one(e=>/\b(?:sequence|timeline) frame$/iu.test(e.left));
  const trackedVisits = one(e=>/^(?:tracked )?(?:store |demo )?visits?\b/iu.test(e.right));
  const startsLinkedToThoseVisits = one(e=>/^(?:(?:distinct|unique|first) )+(?:game )?starts?\b/iu.test(e.right));
  const unattributedPurchases = one(e=>/^(?:(?:unlinked|unattributed|total|store) )*(?:purchases?|sales?)\b/iu.test(e.right));
  const preceding = one(e=>/\bbefore (?:it|this shot) (?:are|is)$/iu.test(e.left) && /^frames?\b/iu.test(e.right));
  // Durations in an explicit opening list belong together. They must
  // not disappear from the calculation when the model returns an empty list.
  const group = question.match(/\b(?:shots|clips|placements)\s+(?:last|run|of|take|are|lasting)\s+([\d ,]+(?:and\s+\d+)?)\s+frames\b/iu);
  const previous = group && !/\d,\d/u.test(group[1]) && !/\bsource frame\b/iu.test(question.slice(0,group.index))
    ? group[1].match(/\d+/gu) : preceding ? [preceding] : undefined;
  return {given:entries.map(e=>e.raw),previous, fixed:{
    sampleRate:hz,unit,fps,changeBy,sourceIn,sourceCue,duration,sequenceStartFrame,trackedVisits,startsLinkedToThoseVisits,unattributedPurchases
  }};
}
function fields(role, options) {
  const v = token('?',...options);
  const list = {type:'array',items:v,maxItems:12};
  if (role === 'editor') return { previousDurations:list,sourceIn:v,duration:v,sourceCue:v,
    earlierClipChange:token('none','trim','extend','other'), changeBy:v };
  if (role === startsId) return {trackedVisits:v, startsLinkedToThoseVisits:v, unattributedPurchases:v};
  return {sampleRate:v,unit:token('Hz','kHz','?'),fps:v,frontTrimSamples:v,sequenceStartFrame:v,
    sourceSampleNumbers:list,exportFrameNumbers:list};
}
function readFields(text, properties) {
  let data;
  try { data = JSON.parse(text); } catch { return; }
  if (!data || typeof data !== 'object' || Object.keys(data).length !== Object.keys(properties).length) return;
  for (const [key,rule] of Object.entries(properties)) {
    const v = data[key];
    if (rule.enum ? !rule.enum.includes(v) :
      !Array.isArray(v) || v.length>rule.maxItems || !v.every(item=>rule.items.enum.includes(item))) return;
  }
  return data;
}
function digits(s) {
  const index = words.indexOf(s.toLowerCase());
  return index >= 0 ? String(index) : s === '?' ? '' : s.replaceAll(',','');
}
function listOf(values) {
  return values.some(v=>v==='?') ? '' : values.map(digits).join(' ');
}
function hasValues(used, given) {
  const available = given.slice();
  for (const v of used) {
    if (v==='?') continue;
    const at = available.indexOf(v);
    if (at<0) return false;
    available.splice(at,1);
  }
  return true;
}

// Reject unsupported time maps and ambiguous cohorts instead of trying
// to repair missing evidence with a number from a different field.
function editValues(x, question, given) {
  if (/\b(?:re[- ]?tim\w*|reverse\w*|crossfade\w*|overlap\w*|dissolve\w*|speed ramp\w*|mixed rates?|variable speed|one[- ]based|time remap\w*)\b|\d\s*(?:[%×]|x\b)/iu.test(question)) return;
  const change = x.earlierClipChange;
  if (change==='other' || (change==='none') !== (x.changeBy==='?')) return;
  const {previous,fixed}=ledger(question);
  const eligible = given.slice();
  if (fixed.fps) eligible.splice(eligible.indexOf(fixed.fps),1);
  if (previous?.length && x.previousDurations.length && listOf(previous)!==listOf(x.previousDurations)) return;
  const lengths=previous?.length ? previous : x.previousDurations;
  if (!hasValues([...lengths,x.sourceIn,x.duration,x.sourceCue,x.changeBy],eligible)) return;
  // Catch an omitted alternative and changes in the wrong direction.
  if (shrink.test(question) && change!=='trim' || expand.test(question) && change!=='extend') return;
  if (change!=='none' && !(change==='trim' ? shrink : expand).test(question)) return;
  return {previous:listOf(lengths),sourceIn:digits(x.sourceIn),duration:digits(x.duration),
    sourceCue:digits(x.sourceCue), change:(change==='trim'?'-':'')+digits(x.changeBy)};
}

function syncValues(x, question, given) {
  if (!hasValues([x.sampleRate,x.fps,x.frontTrimSamples,x.sequenceStartFrame,...x.sourceSampleNumbers,...x.exportFrameNumbers],given)) return;
  const rate = digits(x.sampleRate);
  const fps = digits(x.fps);
  const {fixed} = ledger(question);
  if (!fixed.fps || !fixed.sampleRate || !rate || !fps || /\b(?:re[- ]?tim\w*|speed ramp|variable frame|one[- ]based)\b/iu.test(question)) return;
  if (!/^\d+(?:\.\d{1,3})?$/u.test(rate)) return;
  const hz = x.unit==='kHz' ? String(Math.round(Number(rate)*1000)) : rate;
  return {hz, fps, trim:digits(x.frontTrimSamples), start:digits(x.sequenceStartFrame),
    samples:listOf(x.sourceSampleNumbers), frames:listOf(x.exportFrameNumbers)};
}
function startValues(x, question, given) {
  const {trackedVisits:visits,startsLinkedToThoseVisits:linked,unattributedPurchases:purchases} = x;
  if (!hasValues([visits,linked,purchases],given)) return;
  // An event total and a visit count don't by themselves define a cohort.
  const same = /\b(?:(?:from|of|among|out of) (?:those|the same|these|the tracked) visits|of (?:the )?[\d,]+ (?:tracked )?visits\b[^.!?]{0,60}\b(?:became|had|led|resulted|converted)|visits (?:led to|generated|resulted in))\b/iu.test(question);
  const mixed = /\b(?:different|disjoint|mixed|unrelated|separate) (?:date|time|reporting|platform|period|cohort|range|source|window)|\b(?:no|without) (?:direct )?link\b|\b(?:not|never|didn['’]t|weren['’]t)\b[^.!?]{0,36}\b(?:from|linked|these|those|same)\b/iu.test(question);
  const first = /\b(?:unique|first|distinct)\s+(?:game\s+)?starts?\b/iu.test(question);
  const notCredited = /\b(?:unlinked|unattributed|unknown source|no (?:referring|campaign|source|referral)|cannot attribute|without attribution)\b/iu.test(question);
  return {visits:digits(visits),linked:same && !mixed && first ? digits(linked) : '',
    unlinked:notCredited ? digits(purchases) : ''};
}

export function skillCalculation(roleId, question) {
  const sheet = checkSheet(roleId);
  if (roleId==='rpg-specialist' || roleId==='crafting-designer') return inventoryExercise(roleId,question);
  if (!sheet || !matchesRequest(roleId,question)) return;
  const {given,fixed} = ledger(question);
  if (given.length < 2) return;
  const properties = fields(roleId, [...new Set(given)].slice(0,32));
  for (const [key,value] of Object.entries(fixed)) {
    if (value && Object.hasOwn(properties,key)) properties[key]=token(value);
  }
  if (roleId==='editor' && !shrink.test(question) && !expand.test(question) && !fixed.changeBy &&
      !/\b(?:change\w*|move\w*|shift\w*|adjust\w*|earlier|later|alternate|alternate cut|replace\w*)\b/iu.test(question)) {
    properties.earlierClipChange=token('none');
    properties.changeBy=token('?');
  }
  const guidance = 'For this question, Studio will do the arithmetic. Only classify the quantities in question. ' +
    'Copy literals exactly as written, preserving order, including number words and commas. Return only the requested JSON. ' +
    'Use ? or an empty list for unknowns. No sums, calculations, guesses or values from examples or history. ' +
    (roleId==='editor' ? 'List all earlier shot lengths. Use the marked shot’s own frame count for duration. A proposed shortening of any previous shot is trim, lengthening is extend. Copy the amount of that change.' :
      roleId===syncId ? 'Copy the original source sample positions and corresponding export frames. The sequence start is the placement after trimming.' :
      'A linked first start must explicitly come from a tracked visit. Leave it unknown for unrelated counts.');
  const read = text => {
    const x = readFields(text, properties);
    const unknown = {status:'completed', answer:`I couldn’t confirm all the values needed for this check. Open “${sheet.title}” and enter the matching numbers. ${sheet.help}`};
    if (!x || given.length > 32 || /(?:^|\s)[−-]\s*\d/u.test(question)) return unknown;
    const data = (roleId==='editor' ? editValues : roleId===syncId ? syncValues : startValues)(x,question,given);
    if (!data) return unknown;
    try {
      const {headline, basis, note} = measureSkill(roleId,data);
      return {status:'completed', answer:`With the values I read from your question\n${headline}\n\n${basis}\n\n${note}`,
        data:{skillInputs:data}};
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return {status:'completed',answer:`${error.message} Check the values in “${sheet.title}”.`};
    }
  };
  return {format:{type:'object',additionalProperties:false,properties,required:Object.keys(properties)}, guidance, read};
}

// A reported duplication is often exactly the wrong outcome. Show both legal outcomes on a clearly labelled, editable test case.
function inventoryExercise(roleId, question) {
  const items = roleId === 'rpg-specialist' && /\b(?:remov\w+|unequip\w*|sell\w*)\b/iu.test(question) &&
    /\b(?:stack\w*|bonuses|bonus|modifier\w*|stats?|buffs?)\b/iu.test(question);
  const craft = roleId === 'crafting-designer' && /\b(?:cancel\w*|refund\w*)\b/iu.test(question) &&
    /\b(?:craft\w*|ingredients?|inventor\w+|recipe\w*|reserv\w*)\b/iu.test(question);
  if (!items && !craft) return;
  if (items && /[%×]|\b(?:multipli\w*|percentage|debuff\w*)\b/iu.test(question)) return;
  const sample = Object.fromEntries(checkSheet(roleId).fields.map(([key,,value])=>[key,value]));
  if (craft) Object.assign(sample,{stock:'1',cost:'1'});
  const choices = items ? {
    source:'Log the equipment slot, item instance ID and contribution for each copy. Remove one ID and compare the remaining sources.',
    reload:'Record the remaining item IDs and total. Save, reload and compare every contribution to the same IDs before removing anything else.',
    repeat:'Remove one source twice using the same item ID. Only the first request can affect the stat.'
  } : {
    reservation:'Compare the ingredient count before reservation, while reserved and after cancellation. A refund restores exactly the amount reserved.',
    boundary:'At the last tick try cancellation first, then completion first. Only one outcome may commit for the same craft.',
    repeat:'Repeat the cancellation and reload. An already cancelled craft cannot return ingredients twice.'
  };
  const format = {type:'object',required:['test'],additionalProperties:false,properties:{test:token(...Object.keys(choices),'other')}};
  const guidance = 'Select the first inventory test that best addresses the question. '+
    (items ? 'Use source for removing one of several items, reload to test a save or repeat to test duplicate actions.' :
      'Use reservation to trace ingredients, boundary for a timing race or repeat for duplicate refunds.')+
    ' Choose other only for an incompatible rule. Return only the required JSON.';
  const read = text => {
    let picked;
    try {picked=JSON.parse(text);} catch { /* Offer the worksheet without a guessed selection. */ }
    if (picked?.test==='other' && Object.keys(picked).length===1) {
      return {status:'completed',answer:`One comparison you can try with illustrative values. Check your own game rules first.\n\n`+
        Object.values(measureSkill(roleId,sample)).join('\n'),data:{skillInputs:sample}};
    }
    if (!picked || typeof picked.test!=='string' || Object.keys(picked).length!==1 || !Object.hasOwn(choices,picked.test)) {
      return {status:'completed',answer:`Check the exact project rules first. For a simple case use “${checkSheet(roleId).title}” with your values.`};
    }
    const {headline,basis,note}=measureSkill(roleId,sample);
    return {status:'completed',answer:`${choices[picked.test]}\n\nIllustrative numbers only · change these to match your project.\n${headline}\n${basis}\n\n${note}`,
      data:{skillInputs:sample}};
  };
  return {format,guidance,read};
}
