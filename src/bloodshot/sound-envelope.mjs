// Analysis runs on the AAC in the verified delivery, with frame zero local
// to the clip. Bloodshot includes a private absolute input path in stdout.
// Only the validated, quantized envelope can travel with this exact movie.
export function packEnvelope(report,{fps,frames}){
  const keys=report?.keys;
  if(!Number.isInteger(frames)||frames<1||frames>1800||report?.ok!==true||
    report.rate!==String(fps)||report.start!==0||report.end!==frames||
    report.capped!==false||report.max_error!==0||!Array.isArray(keys)||
    !keys.length||keys.length>frames||keys[0]?.at!==0||
    (keys.length>1&&keys.at(-1)?.at!==frames-1))return;
  const bytes=Buffer.alloc(frames*2);
  let last=-1;
  for(const k of keys){
    if(!Number.isInteger(k?.at)||k.at<=last||!Number.isFinite(k.value)||k.value<0||k.value>1)return;
    last=k.at;
  }
  // A constant curve has one key. Collinear spans omit interior keys.
  let right=0;
  for(let i=0;i<frames;i++){
    if(right+1<keys.length&&keys[right].at<i)right++;
    const b=keys[right],a=keys[right-1];
    const unit=a?a.value+(b.value-a.value)*(i-a.at)/(b.at-a.at):b.value;
    bytes.writeUInt16BE(Math.round(unit*65535),2*i);
  }
  return 'v1.'+bytes.toString('base64url');
}

export async function soundEnvelope(command,range,audio){
  if(!audio)return 'silent';
  try{
    const report=await command(['project','audio-keys','review.mp4','--rate',String(range.fps),
      '--from','f0','--to','f'+range.frames,'--range','0','1','--limit','1800','--error','0',
      '--sensitivity','1','--attack-ms','0','--release-ms','40']);
    return packEnvelope(report,range)??'unavailable';
  }catch{
    // Failed optional analysis must leave the verified movie usable.
    return 'unavailable';
  }
}
