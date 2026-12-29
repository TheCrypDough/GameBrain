import {openHolds} from '../light-table/open-holds.mjs';
import {targetLine,validTarget,matched,fitHolds} from './target.mjs';
import {movementNames,readPairSheet} from './duet-roles.mjs';
import {timingPlan,maxPoses} from './model.mjs';

// With no fixed counts, the animator proposes a rhythm. Keep numbers out of
// the drawing names and never concatenate competing time bases. Downstream
// editors and receivers still get the same ordinary, editable exposure sheet.
function suggestedSheet(limit,duet=false,miniature=false){
  const instructions='Propose one timing object for the whole action. Supply one fps and an ordered poses array. '+
    'Respect requested drawing counts, rates and holds. For an open brief prefer 4–8 key drawings. Use one or two words per name. ' +
    'The entire sheet must fit '+limit+' characters. Use very short labels for a long sequence. '+
    'Only name the action in name. No frame numbers or punctuation. Set hold to its duration in frames, not its frame index. '+
    'Match keys to these actions in order. Give the last drawing time to read. Leave all numbers out of keys. '+
    'If the creator wants another pace, use the shared exposure sheet as a starting point. Change the holds to fit the request. '+
    'Keep the same frame rate and action names unless asked otherwise. For a faster pass, the total duration must be shorter. '+
    'Do not copy the previous hold lengths and call that a variation. Use spaces within a movement label.';
  const format=(base,local)=>{
    if(!base.required.includes('timing'))return base;
    const label=duet?{type:'string',enum:movementNames}:{type:'string',minLength:1,maxLength:40,...(local?{pattern:'^[^"\\\\0-9:|\\r\\n,{}]{1,40}$'}:{})};
    const timing={type:'object',additionalProperties:false,required:['fps','poses'],properties:{
      fps:{type:'integer',minimum:1,maximum:60},
      poses:{type:'array',minItems:duet?3:miniature?2:1,maxItems:duet?12:maxPoses,items:{
        type:'object',additionalProperties:false,required:['name','hold'],
        properties:{name:label,hold:{type:'integer',minimum:1,maximum:240}}
      }}
    }};
    return {...base,properties:{...base.properties,timing}};
  };
  const pair=obj=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===2;
  function read(raw){
    const t=raw.timing;
    if(!pair(t)||!Number.isInteger(t.fps)||!Array.isArray(t.poses)||t.poses.length<1||t.poses.length>maxPoses)
      throw new Error('Check this proposed frame rate and pose count.');
    const rows=t.poses.map(pose=>{
      if(!pair(pose)||typeof pose.name!=='string'||pose.name.length>40||!/\p{L}/u.test(pose.name)||
        /[\p{N}\p{C}|:]/u.test(pose.name)||!Number.isInteger(pose.hold))
        throw new Error('Check each proposed movement and hold.');
      return pose.hold+': '+pose.name.trim();
    });
    const parts=[t.fps+' fps',...rows];
    let timing=parts.join(' | ');
    if(timing.length>limit)timing=parts.join('|').replaceAll(': ',':');
    if(timing.length>limit||timingPlan(timing).fps!==t.fps)throw new Error('Check this proposed exposure sheet.');
    if(duet)readPairSheet(timing);
    return {...raw,timing};
  }
  return {format,read,instructions:duet?instructions+
    ' Use 3 to 12 drawings of the FIRST actor only. Each name must be an exact movement from the menu. For a handoff, place Reach near the turn.':miniature?instructions+
    ' Each name is one pose to photograph. Match the requested picture count. Plan 2–48 pictures, 1,200 frames total at most.':instructions};
}

// Keep the persisted delivery as the same readable "timing" field. Only
// the new request is structured, one name and a length for each drawing.
export function poseAssignment(approved){
  if(approved.pace){
    if(approved.shape!=='miniatureMotion'||approved.role!=='animator'||approved.timing)throw new Error('Review the miniature assignment.');
    return openHolds(approved);
  }
  if(approved.shape==='miniatureMotion'&&approved.role==='animator'&&!approved.timing)return suggestedSheet(240,false,true);
  if(approved.shape==='pairMotion'&&approved.role==='cel-animator'&&!approved.timing)return suggestedSheet(240,true);
  if(!approved.timing){
    if(approved.role!=='cel-animator'||approved.revision)return;
    if(approved.shape==='animation')return suggestedSheet(240);
    if(approved.shape==='craft-cel-animator')return suggestedSheet(238);
    return;
  }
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
