// A short list for the crew and camera menus. The creator can dial in
// any whole millimetre from 14 to 200, including a value from Canvas.
const primes=[14,16,18,20,24,28,32,35,40,45,50,55,60,65,70,75,80,85,90,100,105,120,135,150,180,200];
export const lenses=Object.fromEntries(primes.map(n=>[n,n+' mm']));
export const lensOptions=Object.fromEntries(primes.map(n=>[n,String(n)]));
export const isLens=n=>Number.isSafeInteger(n)&&n>=14&&n<=200;

export function readOptics(s){
  const extra={};
  if(!s||typeof s!=='object')return extra;
  for(const key of ['endLens','distanceLens']){
    if(!Object.hasOwn(s,key))continue;
    const n=s[key];
    // The reference distance may come from a fractional point in a zoom.
    if(key==='distanceLens'?(!Number.isFinite(n)||n<14||n>200):!isLens(n))throw Error('Use a lens from 14 to 200 mm.');
    extra[key]=key==='distanceLens'?+n.toFixed(6):n;
  }
  if(Object.hasOwn(s,'motionWindow')){
    const v=s.motionWindow;
    if(!Array.isArray(v)||v.length!==2||!Number.isFinite(v[0])||!Number.isFinite(v[1])||
        v[0]<0||v[1]>1||v[0]>=v[1])throw Error('Check the camera move on this part of the shot.');
    extra.motionWindow=[...v];
  }
  return extra;
}

// Both the pan/dolly and the focal length use the same clock. Cutting a
// shot keeps its portion of the original ease instead of restarting it.
const progress=(shot,local)=>{
  const r=local/(shot.frames-1),span=shot.motionWindow;
  return span?span[0]+r*(span[1]-span[0]):r;
};
export function opticsAt(shot,local){
  const r=progress(shot,local),t=r*r*(3-2*r);
  const mm=shot.lens+((shot.endLens??shot.lens)-shot.lens)*t;
  return {mm,arm:shot.distanceLens??mm,t};
}
export function cutOptics(shot,tail,split,reverse){
  if(shot.endLens||shot.move!=='fixed'||shot.motionWindow){
    tail.motionWindow=[progress(shot,split),progress(shot,shot.frames-1)];
    shot.motionWindow=[progress(shot,0),progress(shot,split-1)];
  }
  if(reverse){
    delete tail.distanceLens;
    delete tail.endLens;
    delete tail.motionWindow;
  }
}

export function lensCue(shot){
  const {lens,endLens,distanceLens,motionWindow}=shot;
  const optics=endLens?lens+' → '+endLens+' mm':lens+' mm';
  return optics+(distanceLens?' · distance set at '+(+distanceLens.toFixed(1))+' mm':endLens?' · dolly zoom':'')+
    (motionWindow?' · part of a move':'');
}
export function holdDistance(s,local){
  s.distanceLens??=+opticsAt(s,local).mm.toFixed(6);
}
export function tryLens(s,mode,mm,local=0){
  if(mode==='distance'||mode==='zoom')holdDistance(s,local);
  else delete s.distanceLens;
  if(mode==='zoom'||mode==='dolly')s.endLens=mm;
  else{
    s.lens=mm;
    delete s.endLens;
  }
}
