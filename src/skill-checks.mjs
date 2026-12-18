import { replaySheet, awardSheet, resultSheet, bellSheet, awardCheck, resultCheck, bellCheck } from './skill-replay.mjs';
import { traceSheet, compareTrace } from './skill-traces.mjs';

// The Studio page and the local specialist use the same arithmetic. Values
// come from this one check. No project, global settings, media or network I/O.
const edit = {
  title: 'Find a cue across two cuts',
  help: 'Use zero-based frames at normal speed, with one frame rate, no gaps and no overlaps. Separate earlier shot lengths with spaces. Enter 0 for the first shot.',
  fields: [
    ['previous', 'Frames in each earlier shot', '48 72'],
    ['sourceIn', 'First source frame of this shot', '60'],
    ['duration', 'Shot length in frames', '36'],
    ['sourceCue', 'Source frame of the cue', '67'],
    ['change', 'Change to this shot’s start in frames · optional', '-2', 'Use −2 for two frames earlier or +2 for two frames later. Keep the same source in point.']
  ]
};
const timingSheet = {
  title: 'Count frames across a cut',
  help: 'Use one constant rate with no gaps or overlap. Enter each shot length except the last. The last gets all remaining frames. Check source lengths before you cut.',
  fields: [
    ['seconds', 'Target duration in seconds', '10', 'Use up to six decimal places.'],
    ['fps', 'Timeline frames per second', '24', 'For a fractional rate use the exact ratio, such as 24000/1001.'],
    ['start', 'First frame number', '0', 'Use 1 if your editor starts at frame 1.'],
    ['lengths', 'Earlier shot lengths in frames · optional', '96', 'Separate up to 11 lengths with spaces. Leave blank for one shot.']
  ]
};
const sync = {
  title: 'Compare speech to the picture',
  help: 'Use constant speed and zero-based positions. Enter one to six matching landmarks in order, separated by spaces. Use an exact rate such as 24000/1001 when needed.',
  fields: [
    ['hz', 'Source sample rate in Hz', '48000'],
    ['fps', 'Timeline frames per second', '25'],
    ['trim', 'Samples trimmed from the front', '9600'],
    ['start', 'Sequence frame where the take starts', '100'],
    ['samples', 'Original sample positions', '19200 192000'],
    ['frames', 'Matching frames in the export', '108 198']
  ]
};
const deliverySheet = {
  title:'Find where sound slips out of sync',
  help:'Match three cues in order near the start, middle and end. Enter sound time minus picture time in milliseconds. Positive means late. You can also enter picture/sound clock readings for each cue, such as 1000/1020 for 20 ms late. Keep both clocks on the same timebase. For a first message, try “Compare sync in ms. Master 10 10 10. File 10 30 50.”',
  examples:{
    note:'Follow a tap at the start, middle and end. The master places each tap 10 ms after its flash except in the first example, where two taps lead the picture. Compare each file with its master, then each player with the file.',
    sets:[
      ['Intentional lead',{master:'-12 10 -5',file:'-12 10 -5',playerA:'-12 10 -5',playerB:'-12 10 -5'}],
      ['Fixed delay',{master:'10 10 10',file:'45 45 45',playerA:'45 45 45',playerB:'45 45 45'}],
      ['Growing offset',{master:'10 10 10',file:'10 30 50',playerA:'10 30 50',playerB:'10 30 50'}],
      ['One cut',{master:'10 10 10',file:'10 -30 10',playerA:'10 -30 10',playerB:'10 -30 10'}],
      ['One player',{master:'10 10 10',file:'10 10 10',playerA:'10 10 10',playerB:'10 30 50'}]
    ]
  },
  fields: [
    ['master','Approved cut · three offsets','10 10 10','Keep intentional timing in the master. A sound may deliberately lead the picture.'],
    ['file','Encoded file · same cues','10 30 50','Use the timestamps in the file. A frame rate label cannot measure an offset.'],
    ['playerA','Player A · optional','10 30 50','Measure the same file as played, using a common capture clock.'],
    ['playerB','Player B · optional','10 30 50','Try a second independent player on the same file.']
  ]
};
const starts = {
  title: 'Check the visit-to-start rate',
  help: 'Use one reporting window. Count a visit once and include only first starts linked to those visits. Blank means unknown.',
  fields: [
    ['visits', 'Tracked visits', '160'],
    ['linked', 'First starts linked to those visits · optional', '24'],
    ['unlinked', 'Store purchases without attribution · optional', '5']
  ]
};

// Keep the observation specific to the role. A correct first turn, an
// unaided control discovery and a viewer's first reading are different events.
const observationSheets = new Map([
  ['level-designer','Count first turns toward the intended route. Keep the same goal and approach. Ask about the choice after the attempt.'],
  ['player-researcher','Define a visible action before testing. Count who did it. Keep what they told you afterward in a separate record.'],
  ['playability-specialist','Count who discovered the action unaided. Keep hinted retries, successful execution and preference separate.'],
  ['onboarding-designer','Count who applies the lesson on the first try in a new situation. Keep practice runs and later hints separate.'],
  ['audience-researcher','Show each viewer one cut. Ask the same open question and count who mentions the chosen detail without prompting.'],
  ['marketing-audience-lead','Count who describes the demonstrated action after one private viewing. Keep planned features, purchases and sales forecasts separate.']
].map(([id,task])=>[id,{
  title:'Compare first attempts', observation:task,
  help:task+' Change one thing. Use fresh, comparable groups and the same counting rule. Include everyone who tried, even when nobody succeeded.',
  examples:{
    note:'Try these fictional counts, then clear them to enter your own. One private question can use “Compare first attempts. Original 3 of 10. Variant 8 of 20.”',
    sets:[
      ['Different group sizes',{original:'3',originalTotal:'10',variant:'8',variantTotal:'20'}],
      ['Same rate',{original:'2',originalTotal:'5',variant:'6',variantTotal:'15'}],
      ['More hits, lower rate',{original:'4',originalTotal:'5',variant:'6',variantTotal:'10'}],
      ['Starting at zero',{original:'0',originalTotal:'10',variant:'2',variantTotal:'10'}]
    ]
  },
  fields:[
    ['original','Original · met the criterion','3'],
    ['originalTotal','Original · everyone tested','10'],
    ['variant','Variant · met the criterion','8'],
    ['variantTotal','Variant · everyone tested','20']
  ]
}]));

const modifiers = {
  title: 'Check an equipment bonus',
  help: 'Enter the base stat and the flat contribution from each equipped item, in order. Use spaces between whole numbers. Count identical copies as separate items. This compares additive and strongest-only rules.',
  fields: [
    ['base', 'Stat with all items removed', '10'],
    ['bonuses', 'Flat item bonuses in slot order', '3 3'],
    ['remove', 'Slot to remove · count from 1', '1']
  ]
};
const recipe = {
  title: 'Check a cancellation and refund',
  help: 'Try one ingredient in a single craft with a single outcome. Start before reservation. Only the winning event can change the inventory.',
  fields: [
    ['stock', 'Units before crafting', '5'],
    ['cost', 'Units reserved for one craft', '2'],
    ['unlocked', 'Units of output for one completed craft', '1']
  ]
};

export function checkSheet(roleId) {
  if (roleId === 'rpg-specialist') return modifiers;
  if (roleId === 'crafting-designer') return recipe;
  if (roleId === 'editor') return edit;
  if (roleId === 'trailer-and-shorts-producer') return timingSheet;
  if (roleId === 'lip-sync-timing-specialist') return sync;
  if (roleId === 'film-delivery-specialist') return deliverySheet;
  if (roleId === 'campaign-analyst') return starts;
  return observationSheets.get(roleId) ?? replaySheet(roleId) ?? traceSheet(roleId);
}

// Keep input integers comfortably within safe ranges, including sums and
// rates. Compute the actual ratios as integers until the final display step.
function demand(ok, message) {
  if (!ok) throw new RangeError(message);
}
function count(value, name, signed = false) {
  const s = String(value ?? '').trim().replace(/^−/u, '-');
  const unsigned = signed ? s.replace(/^[+-]/u,'') : s;
  demand(/^(?:\d{1,12}|\d{1,3}(?:,\d{3}){1,3})$/u.test(unsigned),
    `Check ${name}. Enter a ${signed ? 'whole' : 'non-negative whole'} number of up to 12 digits.`);
  return Number(s.replaceAll(',', ''));
}
function positions(text, name, limit) {
  const entries = String(text ?? '').trim().split(/\s+/u);
  demand(entries.length <= limit, `Enter up to ${limit} values for ${name}.`);
  return entries.map(v => count(v, name));
}
function fpsRatio(text) {
  const match = /^(\d{1,8})(?:\/(\d{1,8})|\.(\d{1,6}))?$/u.exec(String(text ?? '').trim());
  demand(match, 'Use a frame rate such as 24, 25 or 30000/1001.');
  const [, whole, denominator, decimal = ''] = match;
  const top = BigInt(whole + decimal);
  const bottom = BigInt(denominator ?? 10 ** decimal.length);
  demand(bottom > 0n && top > 0n && top <= 1000n * bottom, 'Use a positive frame rate up to 1,000 fps.');
  return [top, bottom];
}

// Nearest frame with half frames going to the even frame number. Inputs
// and the expected sequence frame are non-negative.
function nearest(top, bottom) {
  const whole = top / bottom;
  const rest = 2n * (top % bottom);
  return rest > bottom || (rest === bottom && whole % 2n) ? whole + 1n : whole;
}
function display(top, bottom) {
  const absolute = top < 0n ? -top : top;
  const rounded = nearest(absolute * 1000n, bottom);
  if (absolute && !rounded) return top < 0n ? 'above −0.001' : 'under 0.001';
  const value = String(rounded / 1000n);
  const fraction = String(rounded % 1000n).padStart(3,'0').replace(/0+$/u,'');
  return (top < 0n ? '−' : '') + value + (fraction ? '.' + fraction : '');
}

// Work in half-open intervals. The displayed last image is one before
// each out point. Round once for the entire edit, never once per shot.
export function countedCut(data) {
  const seconds = /^(\d{1,12})(?:\.(\d{1,6}))?$/u.exec(String(data.seconds ?? '').trim());
  demand(seconds, 'Enter seconds with up to six decimal places.');
  const fraction = seconds[2] ?? '';
  const units = BigInt(seconds[1] + fraction);
  demand(units>0n, 'Enter a positive duration.');
  const [top, bottom] = fpsRatio(data.fps);
  const exact = units * top;
  const divisor = bottom * 10n ** BigInt(fraction.length);
  const total = nearest(exact,divisor);
  demand(total>0n, 'The requested cut rounds to zero frames at this rate.');
  const start = BigInt(count(data.start,'first frame number'));
  const lengths = String(data.lengths ?? '').trim()
    ? positions(data.lengths,'earlier shot lengths',11).map(n=>BigInt(n)) : [];
  demand(lengths.every(n=>n>0n), 'Every earlier shot needs at least one frame.');
  const used = lengths.reduce((sum,n)=>sum+n,0n);
  demand(used<total, `The cut has ${total} frames and earlier shots use ${used}. Leave at least one frame for the last shot.`);
  let cursor = start;
  const shots = [...lengths,total-used].map(n=>{
    const first = cursor;
    cursor += n;
    return { first, out:cursor, length:n };
  });
  return { shots, total, exact:exact===total*divisor, duration:display(total*bottom,top) };
}
function timingCheck(data) {
  const {shots,total,exact,duration} = countedCut(data);
  const end = shots.at(-1).out;
  const basis = shots.map(({first,out,length},i)=>
    `Shot ${i+1} · ${first}–${out-1n} (${length}f)`).join(' / ');
  const rounded = exact ? '' : ` Nearest whole frame, with ties to even. Actual duration is about ${duration} seconds.`;
  return {
    headline: `${total} frames · Last image ${end-1n} · Exclusive out ${end}`,
    basis,
    note: `${data.seconds.trim()} seconds × ${data.fps.trim()} fps.${rounded} Both ends shown for each shot are included. Count the last frame minus the first plus one.`
  };
}

function cueCheck(data) {
  const sourceIn = count(data.sourceIn,'first source frame');
  const duration = count(data.duration,'shot length');
  const sourceCue = count(data.sourceCue,'source marker');
  demand(duration > 0,'A shot needs at least one frame.');
  const offset = sourceCue - sourceIn;
  demand(offset >= 0 && offset < duration,
    `Source frame ${sourceCue} falls outside this shot. Its included frames run from ${sourceIn} through ${sourceIn + duration - 1}.`);
  const previous = positions(data.previous,'earlier shot lengths',12);
  demand(previous.length === 1 || previous.every(v=>v>0), 'Enter positive lengths or a single 0 for the first shot.');
  const start = previous.reduce((a,b)=>a+b,0);
  const change = String(data.change ?? '').trim() ? count(data.change,'change in start',true) : 0;
  demand(start + change >= 0,'The proposed start falls before sequence frame 0.');
  const current = start + offset;
  const headline = `Audition frame ${current}` + (change ? ` now and frame ${current + change} in the proposed cut.` : '.');
  const basis = `Source frame ${sourceCue} minus ${sourceIn} gives local offset ${offset} in this ${duration}-frame shot. ` +
    `Earlier lengths (${previous.join(' + ')}) put its start at ${start}` + (change ? `, moving to ${start+change}.` : '.');
  return { headline, basis, note: 'Check the same gesture and sound at normal speed. These are zero-based frames at matching rates.' };
}

function syncCheck(data) {
  const samples = positions(data.samples,'source samples',6);
  const frames = positions(data.frames,'exported frames',6);
  demand(samples.length === frames.length, 'Match every sample to one exported frame, in order.');
  demand(samples.every((s,i)=>!i || s>samples[i-1]) && frames.every((f,i)=>!i || f>=frames[i-1]),
    'Use distinct source markers in time order with their corresponding export frames.');
  const trim = count(data.trim,'front trim');
  const start = count(data.start,'sequence start');
  const hz = count(data.hz,'sample rate');
  demand(hz > 0 && hz <= 1000000,'Enter the source rate in Hz, for example 44100 or 48000.');
  const [num, den] = fpsRatio(data.fps);
  const divisor = den * BigInt(hz);
  const offsets = [];
  const rows = samples.map((marker,i)=>{
    demand(marker >= trim, `Sample ${marker} was removed by the front trim. Use a retained landmark.`);
    const exact = BigInt(start) * divisor + BigInt(marker - trim) * num;
    const expected = nearest(exact, divisor);
    const delta = BigInt(frames[i]) - expected;
    offsets.push(delta);
    const change = delta ? `${delta>0n?'+':''}${delta} fr (${display(delta * 1000n * den,num)} ms)` : 'aligned';
    return `Sample ${marker} → frame ${expected} expected, ${frames[i]} exported · ${change}`;
  });
  const same = offsets.every(d=>d===offsets[0]);
  const headline = samples.length === 1 ? 'One marker cannot distinguish a shift from drift.' :
    !same ? 'The offset changes. Check for drift or a local edit with another marker.' :
    !offsets[0] ? 'The measured markers line up on the nearest frames.' :
    `The measured markers are equally ${offsets[0] > 0n ? 'late' : 'early'}. Check for a fixed shift.`;
  const note = `${hz} Hz at ${data.fps} fps. Remove ${trim} samples, then place at frame ${start}. ` +
    'Round to the nearest timeline frame, ties to even. Check tolerance and a middle marker before accepting.';
  return { headline, basis:rows.join('\n'), note };
}

function startCheck(data) {
  const visits = count(data.visits,'tracked visits');
  const linked = String(data.linked ?? '').trim() ? count(data.linked,'linked first starts') : undefined;
  const purchases = String(data.unlinked ?? '').trim() ? count(data.unlinked,'unattributed purchases') : undefined;
  demand(linked === undefined || linked <= visits, 'Linked first starts exceed visits. Check the reporting period and remove duplicate starts.');
  const measurable = visits > 0 && linked !== undefined;
  const percent = measurable && display(BigInt(linked) * 100n,BigInt(visits));
  const rate = percent==='100' && linked<visits ? 'over 99.999' : percent;
  const headline = measurable ? `${rate}% of tracked visits led to a first start.` :
    'No visit-to-start rate can be established.';
  const basis = !visits ? 'A rate needs at least one tracked visit.' :
    !measurable ? `Of ${visits} tracked visits, the number with a confirmed first start is unknown.` :
    `${linked} linked first starts ÷ ${visits} tracked visits × 100. Count one start per visit in the same window.`;
  const note = (purchases === undefined ? '' : `Leave the ${purchases} unattributed store purchase${purchases === 1 ? '' : 's'} out. `) +
    'This does not establish a purchase rate or a causal lift.';
  return { headline, basis, note };
}

function equipmentCheck(data) {
  const base = count(data.base,'base stat');
  const bonuses = positions(data.bonuses,'per-item bonuses',16);
  const remove = count(data.remove,'selected slot');
  demand(remove > 0 && remove <= bonuses.length,`Choose a slot between 1 and ${bonuses.length}.`);
  const remaining = bonuses.filter((_,index)=>index!==remove-1);
  const total = list=>list.reduce((sum,value)=>sum+value,base);
  const strongest = list=>base+Math.max(0,...list);
  const rest = remaining.length ? remaining.join(', ') : 'none';
  return {
    headline:`Remove slot ${remove} (+${bonuses[remove-1]}). Remaining bonuses · ${rest}.`,
    basis:`Base ${base}, equipped bonuses [${bonuses.join(', ')}].\nAdditive · ${total(bonuses)} → ${total(remaining)}\nStrongest only · ${strongest(bonuses)} → ${strongest(remaining)}`,
    note:'Use the game’s stacking rule. Remove only the selected item ID. Save and reload, then compare the remaining IDs and stat. Repeat the removal to check it has no second effect.'
  };
}

function recipeCheck(data) {
  const units = n=>n+' unit'+(n===1?'':'s');
  const stock = count(data.stock,'starting units');
  const cost = count(data.cost,'recipe cost');
  const yieldCount = count(data.unlocked,'output count');
  demand(cost>0 && yieldCount>0,'Use a positive recipe cost and output.');
  if (stock < cost) return {
    headline:`Short by ${cost-stock}. Refuse the reservation.`,
    basis:`Started with ${units(stock)}. The recipe requires ${cost}. Keep ${units(stock)} and grant 0 output.`,
    note:'Try again after replenishing stock. Cancelling a refused request must change nothing.'
  };
  const left=stock-cost;
  return {
    headline:`${cost} reserved from ${stock} leaves ${left} available.`,
    basis:`Cancel first · restore ${cost} once. End with ${units(stock)} and no output.\nFinish first · consume ${cost} once. End with ${units(left)} and ${yieldCount} crafted. No refund.`,
    note:'Use one craft ID. For a tie choose one outcome by the game’s rule. Replay both events and reload. The winning result must stay unchanged.'
  };
}

// Compare the unrounded fractions. Multiplying two valid counts can exceed
// Number's safe integer range. A tiny difference cannot be reported as a tie.
function observedShare(hits,total) {
  const units = (hits * 20000n + total) / (2n * total);
  if (hits && !units) return 'less than 0.01';
  if (hits < total && units === 10000n) return 'over 99.99';
  return String(Number(units) / 100);
}

function compareAttempts(data) {
  const group = (key,label) => {
    const hits = BigInt(count(data[key],label+' count'));
    const total = BigInt(count(data[key+'Total'],label+' group size'));
    demand(total > 0n, label+' needs at least one person. A group of zero has no rate.');
    demand(hits <= total, label+' cannot have more first successes than people tested.');
    return {hits,total,summary:label+' · '+hits+' of '+total+' ('+observedShare(hits,total)+'%)'};
  };
  const a=group('original','Original'), b=group('variant','Variant');
  const delta = b.hits*a.total - a.hits*b.total;
  const distance = observedShare(delta<0n ? -delta : delta, a.total*b.total);
  const headline = delta===0n ? 'Both groups had the same observed rate.' :
    'The variant was '+distance+' percentage point'+(distance==='1'?'':'s')+(delta>0n?' higher.':' lower.');
  return {
    headline, basis:a.summary+' / '+b.summary,
    note:'These counts describe these two groups. Check the same task, comparable participants and one change before drawing conclusions. The difference alone cannot establish a cause.'
  };
}

export function measureSkill(roleId, data) {
  const spec = checkSheet(roleId);
  demand(spec && data && typeof data === 'object' && !Array.isArray(data) &&
    Object.keys(data).every(key=>spec.fields.some(([name])=>name===key)) &&
    Object.values(data).every(value=>typeof value==='string' && value.length <= 240),
    'Check the fields for this specialist.');
  if (observationSheets.has(roleId)) return compareAttempts(data);
  if (spec === awardSheet) return awardCheck(data);
  if (spec === resultSheet) return resultCheck(data);
  if (spec === bellSheet) return bellCheck(data);
  if (spec.trace) return compareTrace(spec.trace,data);
  if (spec === modifiers) return equipmentCheck(data);
  if (spec === recipe) return recipeCheck(data);
  if (spec === edit) return cueCheck(data);
  if (spec === timingSheet) return timingCheck(data);
  if (spec === sync) return syncCheck(data);
  if (spec === deliverySheet) return compareDelivery(data);
  return startCheck(data);
}

// Keep signed microseconds until display. Player measurements describe
// playback of the encoded file. An offset in the approved cut is intentional
// for this comparison, even if the timing varies from one beat to the next.
function compareDelivery(data) {
  const parse=(row,name)=>{
    const fields=String(row??'').trim().replaceAll('−','-').split(/\s+/u);
    const clock=fields[0].includes('/');
    const fail=`Check ${name}. Enter three offsets in ms or three picture/sound pairs. Use spaces between cues and up to three decimal places per reading.`;
    demand(fields.length===3,fail);
    const millis=text=>{
      demand(/^[+-]?\d{1,9}(?:\.\d{1,3})?$/u.test(text),fail);
      return Math.round(Number(text)*1000);
    };
    let picture=-Infinity,sound=-Infinity;
    return fields.map(item=>{
      if(!clock)return millis(item);
      const pair=item.split('/');
      demand(pair.length===2,fail);
      const [p,s]=pair.map(millis);
      demand(p>picture && s>sound,`Check cue order for ${name}. Picture and sound readings must each increase.`);
      picture=p;
      sound=s;
      return s-p;
    });
  };
  const master=parse(data.master,'the approved cut'),file=parse(data.file,'the encoded file');
  const ms=values=>values.map(n=>(n>0?'+':'')+String(n/1000)).join('  ')+' ms';
  const compare=(name,signals,reference,from)=>{
    const values=signals.map((n,i)=>n-reference[i]);
    const [a,b,c]=values;
    const same=a===b && b===c;
    const shape=same?(a===0?'match':'fixed shift'):(a<b && b<c || a>b && b>c)?'steady direction':'mixed changes';
    return {name,values,shape,line:`${name} minus ${from} · ${ms(values)} · ${shape}`};
  };
  const encoded=compare('File',file,master,'master');
  const players=[];
  for (const [key,name] of [['playerA','Player A'],['playerB','Player B']]) {
    if(data[key]?.trim())players.push(compare(name,parse(data[key],name),file,'file'));
  }
  const changed=players.filter(p=>p.shape!=='match');
  const first=encoded.shape!=='match'?encoded:changed[0];
  const basis=['Master · '+ms(master),'File · '+ms(file),encoded.line,...players.map(p=>p.line)].join('\n');
  let headline='The three file offsets match the approved cut.';
  let note='The sampled cues alone cannot prove the whole film is in sync.';
  const disagreement=changed.length===2 && changed[0].values.some((n,i)=>n!==changed[1].values[i]);
  if(first && first!==encoded && disagreement) {
    headline='Both players depart from the file in different ways.';
    note='Check each player and capture path separately before changing the file.';
  } else if(first) {
    const place=first===encoded?'In the encoded file':'In playback';
    if(first.shape==='fixed shift'){
      headline=`${place}, sound shifts ${Math.abs(first.values[0])/1000} ms ${first.values[0]>0?'later':'earlier'}.`;
      note='Compare the first audio and video timestamps. Check a fixed delay before changing the playback rate.';
    } else if(first.shape==='steady direction') {
      headline=`${place}, the offset moves in one direction.`;
      note='Possible drift. Check the presentation clocks, speed and sample rate. Measure another cue before assuming a rate error.';
    } else {
      headline=`${place}, the timing changes unevenly.`;
      note='Check nearby cuts and ensure each mark identifies the same event. A single delay cannot account for all three values.';
    }
  }
  if(first===encoded && changed.length)note+=' Playback also departs from the file. Isolate that change separately.';
  if(players.length<2)note+=' Compare the same file in two players before assigning the cause.';
  else if(changed.length===1)note+=' Only '+changed[0].name+' differs from the file. Recheck that playback and capture path.';
  return {headline,basis,note,comparisons:[encoded,...players]};
}


// Act on one explicitly labelled measurement. Questions about causes,
// follow-ups, uncertain units or additional work still go to the specialist.
export function deliveryRequest(roleId, question) {
  if(roleId!=='film-delivery-specialist'||question.length>640)return;
  const parts=question.trim().split(/[;\n]+|\.(?=\s|$)/u).map(s=>s.trim()).filter(Boolean);
  if(!/^(?:check|compare|measure) (?:sound |audio )?sync in (?:ms|milliseconds)$/iu.test(parts[0]))return;
  const names={master:'master',file:'file','player a':'playerA','player b':'playerB'};
  const values={master:'',file:'',playerA:'',playerB:''};
  const used=new Set();
  for(const part of parts.slice(1)){
    const m=/^(master|file|player [ab])\s*:?\s+([+\-−.0-9/ \t]+)$/iu.exec(part);
    if(!m || !m[2].trim())return;
    const key=names[m[1].toLowerCase()];
    if(used.has(key))return;
    used.add(key);
    values[key]=m[2].trim().replace(/[ \t]+/gu,' ');
  }
  if(!values.master||!values.file)return;
  return measurement(roleId,values);
}

// Only a complete, labelled pair is a measurement request. Do not mine
// guesses, percentages, release figures or story details for participants.
export function firstAttemptRequest(roleId, question) {
  if (!observationSheets.has(roleId) || question.length>240) return;
  const parts=question.trim().split(/[;\n]+|\.(?=\s|$)/u).map(p=>p.trim()).filter(Boolean);
  if(parts.length!==3 || !/^compare first attempts$/iu.test(parts[0]))return;
  const values={};
  for(const part of parts.slice(1)){
    const match=/^(original|variant)\s*:?\s+([−+\d,.-]+)\s+of\s+([−+\d,.-]+)$/iu.exec(part);
    if(!match)return;
    const key=match[1].toLowerCase();
    if(Object.hasOwn(values,key))return;
    values[key]=match[2];
    values[key+'Total']=match[3];
  }
  return measurement(roleId,values);
}

function measurement(roleId,values) {
  try{
    const {headline,basis,note}=measureSkill(roleId,values);
    return {answer:headline+'\n\n'+basis+'\n\n'+note,values};
  }catch(error){
    if(!(error instanceof RangeError))throw error;
    return {answer:error.message};
  }
}
