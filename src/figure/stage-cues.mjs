// The stage clock stays at 24 fps. One cue is always anchored to a frame
// of the scene, independent of cuts, camera changes and character playback.
import {signals,signalVoice} from './signals.mjs';

export const cueLimit=8;
export const cueTypes={
  step:['Footstep',9,72],catch:['Latch',7,65],hit:['Heavy impact',18,70],
  rush:['Pass by',16,64],rain:['Rain',0,42],wind:['Wind',0,44],
  surf:['Breaking waves',0,48],embers:['Crackling fire',0,46],
  ...signals,
  clip:['Library clip',0,70],bed:['Score or ambience',0,55]
};
const own=kind=>kind==='clip'||kind==='bed';
const number=(value,a,b)=>Number.isInteger(value)&&a<=value&&value<=b;
export function cueFor(kind,at,frames,version){
  const [,span,volume]=cueTypes[kind];
  const length=Math.max(1,Math.min(span||576,frames-at));
  const fade=span||kind==='clip'?0:Math.min(8,Math.floor(length/4));
  return {kind,at,length,volume,fadeIn:fade,fadeOut:fade,duck:!span,muted:false,
    ...(own(kind)&&{version,trim:0,loop:false})};
}
export function readCues(cues){
  if(!Array.isArray(cues)||!cues.length||cues.length>cueLimit)throw Error('Use one to eight sound cues.');
  const ids=new Set();
  return Array.from(cues,c=>{
    if(typeof c?.kind!=='string'||!Object.hasOwn(cueTypes,c.kind))throw Error('Choose a sound on this stage.');
    const keys=Object.keys(cueFor(c.kind,0,1));
    if(Object.keys(c).length!==keys.length||!keys.every(k=>Object.hasOwn(c,k))||
      !number(c.at,0,575)||!number(c.length,1,576)||!number(c.volume,0,150)||
      !number(c.fadeIn,0,96)||!number(c.fadeOut,0,96)||typeof c.duck!=='boolean'||typeof c.muted!=='boolean')
      throw Error('Check the frame, length, fades and level of each sound.');
    if(own(c.kind)){
      if(typeof c.version!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(c.version)||
        !number(c.trim,0,1439)||typeof c.loop!=='boolean')
        throw Error('Choose a pinned WAV or MP3. Use a starting frame within the first minute.');
      ids.add(c.version);
      if(ids.size>2)throw Error('Use up to two Library sources across the sound cues. Each can play more than once.');
    }
    return {...c};
  });
}

export function recordings(sound,cues){
  return [...Object.values(sound??{}),...(cues??[]).filter(c=>c.version)];
}

export function cueSamples(c,take,perFrame){
  if(!c.version)return c.length*perFrame;
  const count=take?.pcm.length-c.trim*perFrame;
  if(!(count>0))throw Error('Move the start inside the Library recording.');
  return c.loop?c.length*perFrame:Math.min(c.length*perFrame,count);
}

// Fixed seeds and local filters make scrubbing, revisiting a scene and
// rendering reproduce the same noise, transients and changes in texture.
function foley(kind,count){
  if(Object.hasOwn(signals,kind))return signalVoice(kind);
  let seed=893173,low=0,mid=0,dust=0,burst=0,swell=0,depth=0;
  const noise=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2147483648-1);
  if(kind==='step'||kind==='catch'||kind==='hit'){
    const [body,tip,echo,wait]=kind==='catch'?[.036,.55,.85,2040]:
      kind==='step'?[.018,.27,.44,3320]:[.008,.065,.21,4920];
    return i=>{
      const x=noise();
      low+=body*(x-low);
      mid+=tip*(x-mid);
      const energy=1/(1+i*body*.04);
      const tail=i<wait?0:echo/(1+(i-wait)*body*.04);
      dust+=.15*(mid-dust);
      return (energy+tail)*(low*4.3+mid*.45+(mid-dust)*.3);
    };
  }
  if(kind==='rush')return i=>{
    const phase=i/count,shape=4*phase*(1-phase),x=noise();
    mid+=(.018+.24*shape**3)*(x-mid);
    low+=.016*(mid-low);
    return shape*shape*(mid*.65+low*1.5);
  };
  return i=>{
    if(i%3600===0)depth=noise();
    swell+=(depth-swell)*.0003;
    const x=noise();
    low+=.009*(x-low);
    mid+=.09*(x-mid);
    if(kind==='wind')return (1.6+swell*.8)*low+.13*mid;
    if(kind==='surf'){
      const strength=.5+.34*Math.sin(.000036*i-.9)+.13*swell;
      return (low*1.9+mid*.75+(x-mid)*.09)*strength;
    }
    if(kind==='rain'){
      burst=x>.996? .21:burst*.986;
      return (mid*.44+x*(.1+burst))*(.93+swell*.14);
    }
    burst=x>.9994? .67:burst*.993;
    dust+=.012*(x-dust);
    return (low+.12*mid)*(.66+swell*.15)+(x-dust)*burst;
  };
}

// Measure only the voices for ducking. A loud effect cannot lower another
// cue or drive either actor's mouth. Attack is quicker than release.
function dialogueGain(mix,perFrame){
  const gain=new Float32Array(mix.length);
  let volume=1;
  for(let start=0;start<mix.length;start+=perFrame){
    const end=start+perFrame;
    let active=false;
    for(let i=start;i<end;i++)if(Math.abs(mix[i])>400){active=true;break;}
    const target=active? .30:1;
    for(let i=start;i<end;i++){
      volume+=(target-volume)*(active? .002:.00019);
      gain[i]=volume;
    }
  }
  return gain;
}

export function mixCues(mix,cues,sources,perFrame){
  const gain=cues.some(c=>c.duck&&!c.muted)?dialogueGain(mix,perFrame):null;
  for(const c of cues){
    const start=c.at*perFrame,take=sources.get(c.version);
    const duration=cueSamples(c,take,perFrame);
    const count=Math.min(duration,mix.length-start);
    if(c.muted||!c.volume||count<=0)continue;
    const mic=c.version?take.pcm:null;
    const skip=mic?c.trim*perFrame:0,length=mic?mic.length-skip:0;
    const make=mic?null:foley(c.kind,duration);
    const rise=Math.max(72,c.fadeIn*perFrame),fall=Math.max(160,c.fadeOut*perFrame);
    for(let i=0;i<count;i++){
      const local=mic?i%length:0;
      const seam=c.loop?Math.min(1,(local+1)/96,(length-local)/96):1;
      const sample=mic?mic[skip+local]*seam:make(i)*23100;
      const envelope=Math.min(1,i/rise,(count-1-i)/fall);
      mix[start+i]+=sample*c.volume*.01*envelope*(c.duck?gain[start+i]:1);
    }
  }
}
