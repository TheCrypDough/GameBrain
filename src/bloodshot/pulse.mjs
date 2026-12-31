export function readEnvelope(header,frames){
  if(!Number.isInteger(frames)||frames<1||frames>1800||
     typeof header!=='string'||header.length!==3+Math.ceil(frames*8/3)||
     !/^v1\.[A-Za-z0-9_-]+$/u.test(header))return;
  const binary=atob(header.slice(3).replaceAll('-','+').replaceAll('_','/'));
  return Array.from({length:frames},(_,i)=>(256*binary.charCodeAt(2*i)+binary.charCodeAt(2*i+1))/65535);
}

// Suggest the sharpest rises, in playing order. A peak inside a sustained
// sound can be loud without a sharp attack. Avoid inventing an attack at
// the head of a cropped movie where there is no preceding frame to hear.
export function findRises(levels,fps){
  const threshold=Math.max(.003,Math.max(...levels)*.08);
  const candidates=[];
  for(let i=1;i<levels.length;i++){
    const delta=levels[i]-levels[i-1];
    if(delta>=threshold)candidates.push({i,delta});
  }
  const selected=[];
  for(const {i} of candidates.sort((a,b)=>b.delta-a.delta)){
    if(selected.every(frame=>Math.abs(i-frame)>=Math.ceil(fps*.3)))selected.push(i);
    if(selected.length>=8)break;
  }
  return selected.sort((a,b)=>a-b);
}

export const cueKinds={cut:'Cut',light:'Light',motion:'Movement',sound:'Sound',control:'Player action'};
export function timingSheet(levels,{start,fps},pins){
  return {
    format:'gamebrain.sound-cues.v1',fps,first:start,until:start+levels.length,
    signal:{source:'preview mix',attackMs:0,releaseMs:40,unit:'linear',
      levels:levels.map(v=>+v.toFixed(6))},
    cues:[...pins].sort(([a],[b])=>a-b).map(([offset,kind])=>({frame:start+offset,offset,kind}))
  };
}
