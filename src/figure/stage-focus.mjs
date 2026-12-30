// The focus plane travels in optical power (inverse metres) between the
// performers. Per-frame weights keep an interrupted pull exact across cuts.
export const attention={holdA:'Follow A',holdB:'Follow B',rackAB:'A to B',rackBA:'B to A'};
export const needsPair=key=>['holdB','rackAB','rackBA'].includes(key);
export const rack=key=>key==='rackAB'||key==='rackBA';
const max=10000;
export function focusMode(shot){
  const p=shot.pull;
  if(!p)return shot.track?'returned':shot.focus;
  if(p.at(-1)===p[0])return p[0]===0?'holdA':p[0]===max?'holdB':'partial';
  return p.at(-1)>p[0]?'rackAB':'rackBA';
}

export function readPull(samples,frames,pair){
  if(!Array.isArray(samples)||samples.length!==frames||
      !Array.from(samples).every(n=>Number.isInteger(n)&&n>=0&&n<=max))
    throw Error('Give the focus pull one valid distance weight per frame.');
  if(!pair&&samples.some(n=>n!==0))throw Error('A focus shift to B needs two performances.');
  if(!samples.every((n,i)=>!i||n>=samples[i-1])&&!samples.every((n,i)=>!i||n<=samples[i-1]))
    throw Error('Shift focus in one direction within this shot.');
  return [...samples];
}

export function focusWindow(shot){
  const {pull,frames}=shot;
  if(!pull||!rack(focusMode(shot))){
    const pad=Math.floor((frames-1)/4);
    return [pad,frames-1-pad];
  }
  return [pull.findIndex(n=>n!==pull[0])-1,pull.findLastIndex(n=>n!==pull.at(-1))+1];
}

export function directFocus(shot,value,window){
  if(!Object.hasOwn(attention,value)){
    delete shot.pull;
    if(value!=='returned')shot.focus=value;
    return;
  }
  if(!rack(value)){
    shot.pull=Array(shot.frames).fill(value==='holdA'?0:max);
    return;
  }
  const [first,last]=window??focusWindow(shot);
  const reverse=value==='rackBA';
  shot.pull=Array.from({length:shot.frames},(_,i)=>{
    const t=Math.min(1,Math.max(0,(i-first)/(last-first)));
    const position=Math.round(t*t*(3-2*t)*max);
    return reverse?max-position:position;
  });
}
export function retimePull(pull,frames){
  return Array.from({length:frames},(_,i)=>{
    const u=i*(pull.length-1)/(frames-1),left=Math.floor(u);
    return Math.round(pull[left]+(pull[Math.ceil(u)]-pull[left])*(u-left));
  });
}

export function actorFocus(T,camera,actors,weight){
  const forward=camera.getWorldDirection(new T.Vector3());
  const plane=subject=>Math.min(2600,Math.max(.04,forward.dot(subject.face)-forward.dot(camera.position)));
  const a=plane(actors[0]),b=actors[1]?plane(actors[1]):a;
  const t=weight/max;
  const inFrame=subject=>{
    const p=subject.face.clone().project(camera);
    return Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))<=1;
  };
  return {distance:1/((1-t)/a+t/b),strength:10,a,b:actors[1]?b:null,
    visibleA:inFrame(actors[0]),visibleB:actors[1]?inFrame(actors[1]):false};
}

export function focusReadout(report,mode){
  if(!report||report.a===undefined)return '';
  const {a,b,distance,visibleA,visibleB}=report;
  const text='Focus '+distance.toFixed(2)+' m · A '+a.toFixed(2)+' m'+(b===null?'':' · B '+b.toFixed(2)+' m');
  const missed=!visibleA&&mode!=='holdB'?'A':(!visibleB&&needsPair(mode)?'B':'');
  const hint=missed?'Bring '+missed+' into frame to see the change.':
    rack(mode)&&Math.abs(a-b)<.34?'Similar depth. Try an angled two-shot for a clearer shift.':'';
  return hint?text+'. '+hint:text;
}
