import {targetLine,validTarget,matched} from './target.mjs';
import {timingPlan} from './model.mjs';

// Preserve the relative rhythm given by the animator while fitting the
// requested span. A fixed ending does not compete for any of these frames.
// Allocate whole frames to the largest remaining deficit, with ties in order.
function fitHolds(t,holds){
  if(!t.frames||t.frames===holds.reduce((n,x)=>n+x,0))return holds;
  const span=t.frames-(t.last??0);
  const weights=t.last?holds.slice(0,-1):holds;
  const total=weights.reduce((n,x)=>n+x,0);
  const lengths=weights.map(()=>1);
  for(let assigned=lengths.length;assigned<span;assigned++){
    let best=-Infinity,pick=-1;
    for(let i=0;i<weights.length;i++){
      const deficit=weights[i]*span-lengths[i]*total;
      if(lengths[i]<240&&deficit>best){best=deficit;pick=i;}
    }
    lengths[pick]++;
  }
  if(t.last)lengths.push(t.last);
  return lengths;
}

// Keep the persisted delivery as the same readable "timing" field. Only
// the new request is structured, one name and a length for each drawing.
export function poseAssignment(approved){
  if(!approved.timing)return;
  const t=approved.timing;
  if(!validTarget(t)||approved.role!=='cel-animator'||approved.shape!=='animation'||
    !approved.shared.split('\n').includes(targetLine(t))||approved.revision)throw new Error('Review the drawing plan.');
  const stems=Array.from({length:t.count},(_,i)=>i+1);
  const nameMax=Math.min(40,Math.floor((240-6)/t.count)-8);
  const holdMax=Math.min(240,Math.floor((1440-(t.last??0))/(t.count-(t.last?1:0))));
  const spec={};
  for(const i of stems){
    spec['pose'+i]={type:'string',minLength:1,maxLength:nameMax,description:
      'Brief visual action for drawing '+i+'. Use distinct labels with no vertical bars, counts or frame ranges.'};
    if(i!==t.count||t.last===null)spec['hold'+i]={type:'integer',minimum:1,maximum:holdMax,
      description:'Length of drawing '+i+' in frames, not a frame number.'};
  }
  const instructions=`Fill pose1 through pose${t.count} in order. Give each a different short movement label of one or two words (up to ${nameMax} characters). `+
    'A pose value looks like "Lean" or "Glance left". No numbers, ranges, frame counts, colons, newlines or punctuation in these labels. '+
    `Use hold fields for timing. Each is an integer from 1 to ${holdMax}. `+
    'Use the subjects and direction in the brief. Studio supplies the requested frame rate and any fixed final hold.'+
    (t.frames?' Studio fits your relative timing to the stated duration.':'');
  function format(base,local=false){
    if(!base.required.includes('timing'))return base;
    const {timing,...rest}=base.properties;
    const properties={...rest,...spec};
    // Keep durations in the numeric hold slots. Local constrained decoding
    // otherwise tends to copy an entire frame range into the short label.
    if(local)for(const i of stems){
      const key='pose'+i;
      properties[key]={...spec[key],pattern:`^[^"\\\\0-9:|\\r\\n,{}]{1,${nameMax}}$`};
    }
    return {...base,properties,required:Object.keys(properties)};
  }
  function read(raw){
    const result={...raw};
    const labels=new Set();
    const holds=[];
    const names=stems.map(i=>{
      const word=result['pose'+i];
      const hold=i===t.count&&t.last!==null?t.last:result['hold'+i];
      delete result['pose'+i];delete result['hold'+i];
      if(typeof word!=='string'||!/\p{L}/u.test(word)||word.length>nameMax||/[|:\p{Cc}\p{Cs}]|\b\d+\s*[-–]\s*\d+\b/u.test(word)||
        labels.has(word.trim().toLowerCase())||!Number.isInteger(hold)||hold<1||hold>(spec['hold'+i]?.maximum??240))
        throw new Error('Check these drawings and holds.');
      labels.add(word.trim().toLowerCase());
      holds.push(hold);
      return word.trim();
    });
    const rows=fitHolds(t,holds).map((n,i)=>n+': '+names[i]);
    result.timing=[t.fps+' fps',...rows].join(' | ');
    if(!matched(t,timingPlan(result.timing)))throw new Error('Check the drawing count and rate.');
    return result;
  }
  return {instructions,format,read};
}
