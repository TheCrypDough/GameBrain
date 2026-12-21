import { countedCut } from './skill-checks.mjs';
import { options } from './skill-choices.mjs';

// A paper edit uses half-open ranges. Use true frame counts if the editor
// supplied a rate. Otherwise keep whole seconds and never invent a rate.
export function timeEdit({seconds,rate,shots,held,at,span},lead,emphasis){
  if(!Array.isArray(shots))throw new RangeError('List the shots in the edit.');
  const free=shots.filter(shot=>shot!==held);
  const count=shots.length;
  if(![2,3].includes(count)||new Set(shots).size!==count||!shots.includes(held)||
    shots.some(s=>typeof s!=='string'||!s.trim())||!Number.isSafeInteger(at)||at<0||at>=count||!free.includes(lead)||
    !Number.isSafeInteger(seconds)||seconds<=0||seconds>600||
    !Number.isSafeInteger(span)||span<=0||span>=seconds||
    (rate!==undefined&&(!Number.isSafeInteger(rate)||rate<1||rate>240))||
    !['even','early','late'].includes(emphasis))throw new RangeError('Check the available shots and the timing lock.');
  const total=seconds*(rate??1),fixed=span*(rate??1),rest=total-fixed;
  if(rest<free.length)throw new RangeError('There is no time for every remaining shot.');
  const opening=free.length===1?rest:Math.max(1,Math.min(rest-1,
    Math.round(rest*(emphasis==='even' ? .5 : emphasis==='early' ? .6 : .4))));
  const others=[lead,...free.filter(shot=>shot!==lead)];
  others.splice(at,0,held);
  let start=0;
  return others.map(shot=>{
    const length=shot===held?fixed:shot===lead?opening:rest-opening;
    const row={shot,start,end:start+length};
    start=row.end;
    return row;
  });
}

export function availableTime(sources,wanted){
  if(!Array.isArray(sources)||sources.length<1||sources.length>24||
     ![wanted,...sources].every(n=>Number.isSafeInteger(n)&&n>0&&n<=3600))
    throw new RangeError('Give the usable length of each shot and the requested duration in whole seconds.');
  const total=sources.reduce((sum,n)=>sum+n,0);
  return {total,wanted,missing:Math.max(0,wanted-total)};
}

const small='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
const numeral=s=>/^\d+$/u.test(s)?Number(s):small.indexOf(s.toLowerCase());
const seconds=/\b(\d{1,3}|[a-z]+)[ -]seconds?\b/giu;
const clipName=/\b(?:teaser|promo|clip|trailer|cut|short)\b/iu;
const normalize=s=>s.trim().toLowerCase().replace(/^(?:a|the|an) /u,'');

// Count distinct, non-overlapping usable lengths once at original speed.
// Requests involving another strategy, an unknown duration, a rate change
// or more than one deliverable need an ordinary conversation.
function shortfall(q){
  const parts=q.split(/[.?!;]/u).map(s=>s.trim()).filter(Boolean);
  const available=parts.find(s=>/^(?:(?:we|i) have|available (?:footage|clips)|usable footage)\b/iu.test(s));
  const goal=parts.find(s=>clipName.test(s) && s!==available);
  const limits=parts.find(s=>/^no (?:repeats?|loops?)[, ]+holds?(?:,? (?:or|and)) (?:speed changes|retiming|stretching)$/iu.test(s));
  if(!available||!goal||!limits||new Set(parts).size!==parts.length||parts.some(s=>![available,goal,limits].includes(s) && !/^is (?:that|this|it) possible$/iu.test(s)))return;
  const target=[...goal.matchAll(seconds)];
  if(target.length!==1 || !plainTitle(goal.replace(target[0][0],' ')))return;
  const items=available.replace(/^(?:(?:we|i) have|available (?:footage|clips)|usable footage)\s*:?\s*/iu,'')
    .split(/, ?(?:and )?| and /iu).map(s=>s.match(/^(\d{1,3}|[a-z]+) seconds? of ([\p{L} -]+)$/iu));
  if(!items.length||items.length>24||items.some(m=>!m || numeral(m[1])<1 || /\b(?:or|each|combined|overlap\w*|either|about|roughly|maybe|only)\b/iu.test(m[2])))return;
  if(new Set(items.map(m=>normalize(m[2]))).size!==items.length)return;
  const wanted=numeral(target[0][1]);
  if(wanted<1)return;
  const counts=items.map(m=>numeral(m[1]));
  const {total,missing}=availableTime(counts,wanted);
  if(!missing)return;
  const second=n=>n+(n===1?' second':' seconds');
  const follow={
    shorten:'Rehearse the shorter cut at '+second(total)+', using each source once at the supplied speed.',
    extend:'Keep the requested runtime and ask for at least '+second(missing)+' of additional usable material.'
  };
  return options({proposal:Object.keys(follow)},'There is not enough footage. Choose a shorter cut or request another approved source.',
    ({proposal})=>'No. At normal speed the supplied shots total '+second(total)+' ('+counts.join(' + ')+'). The '+wanted+
      '-second cut is short by '+second(missing)+'. '+follow[proposal]);
}

function plainTitle(s){
  const words=/^(?:plan|suggest|make|pitch|create|give|me|i|want|need|a|an|the|silent|vertical|short|portrait|promo|teaser|clip|cut|trailer|of|for|with|from|those|please)$/iu;
  const types=s.trim().match(/\b(?:teaser|promo|clip|cut|trailer|short)\b/giu)??[];
  const one=types.length===1||types.length===2&&/^cut /iu.test(s.trim());
  return one&&s.trim().split(/\s+/u).every(t=>words.test(t));
}

// Recognize one supplied list, one duration, and one position tied to a
// length. Extra creative direction stays with the specialist.
function sources(parts) {
  const requests=[];
  let list,count;
  for(let i=0;i<parts.length;i++){
    const part=parts[i];
    const joined=part.match(/^using (?:only )?(two|three|2|3) (?:fixed )?(?:shots?|clips?) of (.+), (plan|pitch|make|create|cut) (.+)$/iu);
    const separate=part.match(/^(.*) from (two|three|2|3) (?:fixed )?(?:shots?|clips?)$/iu);
    const direct=part.match(/^(?:(?:i|we) can only use|use (?:only|just)) (.+?)(?: shots?| clips?)?$/iu);
    if(!joined&&!separate&&!direct){requests.push(part);continue;}
    if(list)return;
    if(joined){
      count=numeral(joined[1]);list=joined[2];requests.push(joined[3]+' '+joined[4]);
    }else if(separate){
      count=numeral(separate[2]);requests.push(separate[1]);list=parts[++i];
    }else list=direct[1];
  }
  if(!list)return;
  const shots=list.split(/, ?(?:and )?| and /iu).map(s=>s.trim());
  if((count && shots.length!==count)||![2,3].includes(shots.length)||
    shots.some(s=>!/^\p{L}[\p{L}\p{M} '’-]{0,59}$/u.test(s)||
      /\b(?:then|and|followed|instead|before|after|or|except|also|shots?|clips?|use|first|second|last|from|with|plus|different|without)\b/iu.test(s))||
    new Set(shots.map(normalize)).size!==shots.length)return;
  return {shots,requests};
}

function holdRule(rule,shots){
  const shotFor=s=>shots.find(t=>normalize(t)===normalize(s));
  const order=rule.match(/^(?:i (?:need|want) |keep |put |show )?(.+?) (?:must )?(?:in the )?(first|last|middle|open|close) for (?:exactly )?@(\d+)(?: and cannot be reused)?$/iu);
  if(order){
    const held=shotFor(order[1]),position=order[2].toLowerCase();
    if(!held||position==='middle'&&shots.length!==3)return;
    const at=position==='middle'?1:/^(?:first|open)$/u.test(position)?0:shots.length-1;
    return {held,at,span:Number(order[3])};
  }
  const pair=rule.match(/^(?:keep|put|show) (.+?) (first|last) and (?:hold|show|keep|let us look at) (.+?) for (?:exactly )?@(\d+)$/iu);
  if(!pair || shots.length!==2)return;
  const other=shotFor(pair[1]),held=shotFor(pair[3]);
  if(held&&other&&held!==other)return {held,at:pair[2].toLowerCase()==='first'?1:0,span:Number(pair[4])};
}

export function lockedEdit(question) {
  if(question.length>550 || !/\bsilent\b/iu.test(question) || /[@+#$%:/]|[.,-]\d|\d[.]|\b(?:twenty|thirty|forty|fifty|sixty|hundred)[ -]\w+[- ]seconds?\b/iu.test(question))return;
  const q=question.trim().replace(/\s+/gu,' ').replace(seconds,(_,n)=>'@'+numeral(n));
  const only=/^(?:give me )?only the (?:timed shots|times|time ranges)$/iu;
  const parts=q.split(/[!.?;]/u).map(s=>s.trim()).filter(Boolean);
  const labels=sources(parts.filter(s=>!only.test(s)));
  if(!labels || labels.requests.length!==2 || parts.filter(s=>only.test(s)).length>1)return;
  const {shots,requests}=labels;
  const cmd=requests.find(s=>clipName.test(s));
  const rateMatch=cmd?.match(/\bat (\d{1,3}) ?fps\b/iu);
  const rate=rateMatch ? Number(rateMatch[1]) : undefined;
  const target=cmd?.match(/@(\d+)/u);
  if(!target || (rateMatch && (!rate || rate>240)) ||
     !plainTitle(cmd.replace(target[0],' ').replace(rateMatch?.[0]??'',' ')))return;
  const secondsTotal=Number(target[1]);
  const locked=holdRule(requests.find(s=>s!==cmd)??'',shots);
  if(!locked || secondsTotal<=locked.span || !locked.span || secondsTotal>600 ||
    (secondsTotal-locked.span)*(rate??1)<shots.length-1)return;
  return {seconds:secondsTotal,rate,shots,...locked,only:parts.some(s=>only.test(s)),vertical:/\b(?:vertical|portrait)\b/iu.test(cmd)};
}

function timing(plan){
  const labels=plan.shots.filter(s=>s!==plan.held);
  const checks={
    recognition:'Pause just after each cut and ask what a new viewer can name.',
    rhythm:'Play it muted. Ask where the viewer wanted to stay longer.',
    crop:'Compare both side edges with the original. Keep the detail that tells the story.'
  };
  // Drop choices that would become the same plan after rounding.
  const measures=new Set(),weights=[];
  for(const name of ['even','early','late']){
    const signature=timeEdit(plan,labels[0],name).map(p=>p.end).join('/');
    if(!measures.has(signature)){measures.add(signature);weights.push(name);}
  }
  return options({lead:labels,emphasis:weights,test:Object.keys(checks)},
    'Choose which free shot comes earlier in the available spaces. Choose even for balance, early for a longer first free shot or late for a longer last free shot. Pick a viewer test. Studio places the fixed image and counts the time.',
    ({lead,emphasis,test})=>{
      const rows=timeEdit(plan,lead,emphasis);
      const ranges=rows.map(({start,end,shot})=>plan.rate?
        'Frames '+start+'–'+(end-1)+' · '+shot+' ('+(end-start)+'f at '+plan.rate+' fps)':
        start+'–'+end+'s · '+shot).join('\n');
      return plan.only?ranges:ranges+'\n\nSilent'+(plan.vertical?' vertical':'')+' proposal · '+plan.seconds+
        ' seconds. Verify usable lengths'+(plan.vertical?' and portrait crops on a phone':'')+' before cutting. '+checks[test];
    });
}

// A short request to repeat a single approved interval and check it has
// two useful answers. The specialist picks a measurement, never a new cue.
const cueChecks={
  markers:'Mark picture changes and sound waveform starts on the same timeline, then subtract the two frame numbers.',
  step:'Step through the same timeline and count frames between cues, using visible changes for picture and waveform starts for sound.'
};
function intervalCheck(q,rules){
  if(rules.length!==1||q.length>300)return;
  const {direction,title}=rules[0];
  if(!/^[^.!?\n;]{1,140}\.?$/u.test(direction))return;
  // Recognize a request for the saved count and one check. Leave other
  // formats, named subjects and custom constraints to the conversation.
  const request=q.trim().toLowerCase().replace(/\s+/gu,' ')
    .replace(/[.?!] (?:keep|limit)(?: it| this)? to two (?:short )?sentences(?: and (?:do not|don’t) (?:invent|add) (?:new |extra )?cues)?[.!]?$/u,'');
  const [goal,check,...more]=request.split(' and ');
  if(more.length||!check||!/^(?:one|a) (?:quick |simple )?(?:check|test|way to (?:check|verify)(?: it| (?:the|this|that) timing)?)[.?!]?$/u.test(check))return;
  const topic=goal.match(/^using (?:the|our) (?:approved|accepted|saved) (.+?) timing(?: in this project)?, /u);
  if(topic&&!(' '+title.toLowerCase()+' ').includes(' '+topic[1]+' '))return;
  const ask=goal.slice(topic?.[0].length??0);
  if(!topic&&!/\b(?:approved|accepted|saved)\b/u.test(ask))return;
  if(!/^(?:please )?(?:give me|tell me|state|repeat|what is) (?:the|our) (?:(?:approved|accepted|saved) )?(?:exact )?(?:frame count|delay|gap)(?: between (?:the )?(?:two )?cues)?$/u.test(ask))return;
  const target=direction.endsWith('.')?direction:direction+'.';
  return options({method:Object.keys(cueChecks)},
    'Choose markers to compare the frame numbers of two cues, or step to count the gap frame by frame. '+
    'Studio will include the accepted target and the check for the picture or sound waveform.',
    ({method})=>target+' '+cueChecks[method]);
}

// An approved delay doesn't supply a start position. Look for an explicit
// frame or timecode in creator material, never an earlier model answer.
const numberWords=[...small,'thirty','forty','fifty','sixty','seventy','eighty','ninety'];
const countPattern=String.raw`(?:\d+|${numberWords.join('|')})`;
const frameAddress=new RegExp(String.raw`\bframes?\s*(?:(?:no\.?|number|#|:)\s*)?${countPattern}\b`,'iu');
const interval=new RegExp(String.raw`\b${countPattern}\s+frames?\s+(?:after|before|later|earlier|behind|ahead)\b`,'iu');
export const frameDelay=d=>d?.outcome==='accepted'&&interval.test(d.direction);
const position=s=>frameAddress.test(s)||/\b\d+:\d{2}:\d{2}[:;]\d+\b/iu.test(s);
function cueInterval(role,q,{decisions,history,brief,guides,project,limit}){
  if(!['editor','sound-effects-designer'].includes(role)||!decisions?.length||
     !/\b(?:timing|delay|gap|sync|(?:which|what) (?:edit )?frame|frame count|frames? (?:apart|between))\b/iu.test(q)||
     /\b(?:placements?|versions?|alternates?|timecode|hypothetical|assume|imagine|example|network|latency)\b/iu.test(q))return;
  const rules=decisions.filter(d=>d.outcome==='accepted');
  const intervals=rules.filter(frameDelay);
  if(!intervals.length)return;
  const supplied=[q,brief,project?.description,...(guides??[]).map(g=>g.text),...(history??[]).map(h=>h.question),
    ...rules.flatMap(d=>[d.title,d.direction,d.rationale])];
  const relativeOnly=!supplied.some(s=>position(s)||/#\d+|\b\d+:\d+|\b\d+(?:st|nd|rd|th) frame\b/iu.test(s));
  const exact=relativeOnly&&!limit&&intervalCheck(q,intervals);
  if(exact)return {...exact,craftMethod:'Choose a way to measure the saved timing target on the same timeline.'};
  return {
    craftMethod:'Treat a saved timing target as intent. Describe the delay relative to the named cue. You have no footage. '+
      (relativeOnly?'Give the gap in frames only. The cue positions are unknown. ':
        'If the creator supplies a matching cue position, calculate the proposed target from that position and the signed delay. '),
    guidance:'Answer only what was requested. For a quick picture and sound check, use this exact sentence if it fits the request. '+
      '“Mark the first visible change and the start of the sound waveform on the same timeline, then compare their frame difference with the target.”',
    check(answer){
      if(relativeOnly&&position(answer))
        return 'Give only the interval relative to the cue. Leave out all absolute positions.';
    },
    failure:'The specialist gave a position without a confirmed start. Supply a starting frame or ask for the gap alone.'
  };
}

export function footageReview(roleId,q,context={}){
  if(roleId!=='trailer-and-shorts-producer')return cueInterval(roleId,q,context);
  const {guides,decisions,brief,limit,history}=context;
  if(limit || brief || guides?.length ||
     decisions?.length || history?.length || q.length>550 || !clipName.test(q))return;
  const locked=lockedEdit(q);
  const plan=locked?timing(locked):shortfall(q);
  if(plan)return {...plan,omitProject:true};
}

// A complete, two-shot order with a frame lock needs counting only.
// Leave missing numbers, conflicting directions and creative briefs to
// the specialist. Never infer frame counts or a rate from other messages.
export function frameRequest(roleId, question) {
  if (roleId!=='trailer-and-shorts-producer' || question.length>550) return;
  const parts=question.trim().replace(/\s+/gu,' ').split(/[!?;]\s*|\.(?!\d)\s*/u).filter(Boolean);
  if (parts.length!==4 || /\b(?:but|exclude|unless|instead|without|except|never|avoid|not|no|also|each|neither|both|only if|either|maybe|at least|up to|more than|less than|roughly|about)\b/iu.test(question)) return;
  const ask=parts.find(p=> /^(?:give(?: me)? |show )?(?:just |only )?(?:the )?(?:(?:picture |shot )?ranges in frames|frame ranges)(?: only)?(?: and keep them adjacent)?(?:,? (?:starting (?:at|on) frame |from frame )([01]))?$/iu.test(p));
  const duration=parts.find(p=> /^(?:i (?:need|want) |make |give me |plan |cut )?(?:an? |the )?\d/iu.test(p));
  const hold=parts.find(p=> p!==ask && /^(?:hold|keep|show|put) /iu.test(p));
  const timing=duration?.match(/^(?:i (?:need|want) |make |give me |plan |cut )?(?:an? |the )?(\d{1,3})(?:s|[ -]seconds?) (?:\p{L}{1,36} ){0,2}(?:cut|spot|clip|teaser|trailer|promo|short) at (\d{1,3}) ?fps$/iu);
  const order=hold?.match(/^(?:hold|keep|show|put) (.+?) (?:in the )?(first|last) for (?:exactly )?(\d{1,6}) frames?$/iu);
  if (!ask || !timing || !order || /\b(?:overlap|overlapping|variable|retimed|reversed|transition|dissolve|alternate|multiple|separate|each|per)\b/iu.test(duration)) return;
  const rest=parts.filter(p=>p!==ask && p!==hold && p!==duration);
  if (rest.length!==1) return;
  const label=rest[0].replace(/^(?:(?:my|our|the) (?:approved |two )?(?:shots|clips) are|approved (?:shots|clips) ·) /iu,'Use only ');
  const list=sources([label]);
  if (!list || list.shots.length!==2 || list.requests.length || !Number(timing[1]) || !Number(timing[2])) return;
  const selected=list.shots.find(s=>normalize(s)===normalize(order[1]));
  if (!selected || !normalize(selected)) return;
  const other=list.shots.find(s=>s!==selected);
  if (!normalize(other)) return;
  const first=order[2].toLowerCase()==='first';
  const total=Number(timing[1])*Number(timing[2]);
  const amount=Number(order[3]);
  if (!amount || amount>=total) return;
  const values={seconds:timing[1],fps:timing[2],start:ask.match(/frame ([01])$/iu)?.[1]??'0',lengths:String(first?amount:total-amount)};
  const names=first?[selected,other]:[other,selected];
  const cut=countedCut(values);
  const answer=cut.shots.map(({first,out},i)=>'Frames '+first+'–'+(out-1n)+' · '+names[i]).join('\n');
  return {answer,values};
}
