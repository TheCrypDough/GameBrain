// Only completed decisions and aggregate counts from the local rehearsal.
// No pointer coordinates, private words, identities, media or asset IDs.
export function emptyPractice(){
  return {ink:0,button:0,miss:0,closed:0,pass:0,wait:0};
}
const bits=Uint8Array.from({length:256},(_,v)=>{
  let n=0;
  for(;v;v&=v-1)n++;
  return n;
});

export function inspectChoice({hits,fps,width,height},info){
  let smallest,pixels=Infinity;
  for(const [index,hit] of info.playable.entries()){
    if(!hit)continue;
    const mask=atob(hit.bits);
    let area=0;
    for(let i=0;i<mask.length;i++)area+=bits[mask.charCodeAt(i)];
    if(area<pixels){smallest=index;pixels=area;}
  }
  if(smallest===undefined)return null;
  const percent=pixels*100/(width*height);
  return {fps,frames:hits.length,first:info.playable.findIndex(Boolean),last:info.playable.findLastIndex(Boolean),
    count:info.count,longest:info.longest,smallest,pixels,share:percent<.01?'<0.01%':Number(percent.toFixed(2))+'%'};
}

export function practiceBrief(info,attempts){
  const {fps,frames,first,last,count,longest,smallest,share}=info;
  const {ink,button,miss,closed,pass,wait}=attempts;
  return [
    'Tap active ink or its enabled button to answer. Misses do nothing. Wait or pass for a different ending.',
    frames+' frames at '+fps+' fps. '+count+' active from '+(first+1)+' to '+(last+1)+', longest run '+longest+'.',
    'Least ink '+share+' at frame '+(smallest+1)+'.',
    'Rehearsal counts. Ink '+ink+', button '+button+', missed ink '+miss+', inactive taps '+closed+', pass '+pass+', waited '+wait+'.',
    'Test silently. Pause, scrub to active ink, Tab to the action and press Enter. Counts only.'
  ].join(' ');
}
