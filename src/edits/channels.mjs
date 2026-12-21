import {clipAt} from './timeline.mjs';

// Stay on the source clock even when the microphone has a different start.
// A camera switch may split one continuous interval of speech into clips.
export function channelWindow(edit,at){
  const {clips,plan:{fps}}=edit;
  const here=Number.isSafeInteger(at)&&clipAt(edit,at);
  if(!here||here.muted)throw Error('Move to a kept frame with speech enabled.');
  let {start,end}=here;
  const index=clips.indexOf(here);
  for(let i=index-1;i>=0&&clips[i].end===start&&!clips[i].muted;i--)start=clips[i].start;
  for(let i=index+1;i<clips.length&&clips[i].start===end&&!clips[i].muted;i++)end=clips[i].end;
  const from=Math.max(start,Math.min(at-2*fps,end-4*fps));
  return {from,to:Math.min(end,from+4*fps)};
}

// Short-term level contrast is only a prompt to listen. It cannot tell
// which side carries dialogue or whether the stereo placement was intended.
export function channelLevels(samples){
  const db=n=>n?Math.round(20*Math.log10(n)):null;
  function measure(values){
    let peak=0,square=0;
    for(const value of values){
      peak=Math.max(peak,Math.abs(value));
      square+=value*value;
    }
    return {peak:db(peak),rms:db(Math.sqrt(square/values.length))};
  }
  const [left,right]=samples.map(measure);
  const l=left.rms??-Infinity,r=right.rms??-Infinity;
  const state=Math.max(l,r)<-48?'quiet':l-r>=18?'left':r-l>=18?'right':'both';
  return {left,right,state};
}

// Play the chosen side at its recorded level, without summing or normalizing.
export function routeSamples(samples,choice){
  if(choice==='')return samples;
  if(choice!=='left'&&choice!=='right')throw Error('Choose a recorded side.');
  const side=samples[choice==='left'?0:1];
  return [side,side];
}
