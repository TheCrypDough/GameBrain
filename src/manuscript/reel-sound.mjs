// Both renders are from v1 of this storyboard. A sound comparison only makes
// sense when every source frame is the same, including the clip's in point.
export function soundChanges(a,b,timing){
  const changes=[];
  const names=new Map();
  function cueName(effect){
    if(!names.has(effect.id))names.set(effect.id,names.size+1);
    return 'Cue '+names.get(effect.id);
  }
  function describe(clip,fx,start){
    const tracks=[];
    if(clip.sound)tracks.push('Recorded sound');
    if(fx)tracks.push(cueName(fx)+' at F'+(start+fx.at)+' · '+fx.level+'%');
    return tracks.join(' + ')||'Silence';
  }
  for(const [i,{start}] of timing.entries()){
    const left=a[i].picture??a[i],right=b[i].picture??b[i];
    if(left!==right&&(!left.clip||left.clip!==right.clip||left.from!==right.from))return [];
    const x=a[i].effect,y=b[i].effect;
    const clipChanged=!!left.sound!==!!right.sound;
    if(!clipChanged&&x?.id===y?.id&&x?.at===y?.at&&x?.level===y?.level)continue;
    const at=clipChanged?0:Math.min(x?.at??Infinity,y?.at??Infinity);
    changes.push({shot:i+1,frame:start+at,a:describe(left,x,start),b:describe(right,y,start)});
  }
  return changes;
}
