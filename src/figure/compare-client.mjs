import {exposure} from './stage-style.mjs';
import {timing} from './recipe.mjs';

// The right side is always the editable performance. The other rig shares
// the camera, never the editable data, pose keys or contribution credits.
export function comparePerformances({$,data,baseTake,camera,trial,treatment,make,reset,adopt,issue}){
  const opening=$('left-label').textContent;
  const originalLabel=$('reference').getAttribute('aria-label');
  const speed=$('pace');
  let mode=null,pair,other,duration,style;
  speed.value=data.tempo===100?85:100;
  const realTime=()=>mode==='pace'||mode==='take'&&!$('sync').checked&&$('elapsed').checked;
  function frames(main){
    return realTime()?Math.max(main,duration.frames):main;
  }
  function prepare(retime=false){
    if(!mode)return;
    const pace=mode==='pace';
    style=mode==='fit'?treatment():null;
    other=mode==='fit'?trial():structuredClone(pace?data:baseTake);
    if(pace){
      other.tempo=speed.valueAsNumber;
    }else if(mode==='take'&&$('sync').checked){
      for(const key of ['motion','power','travel','tempo','face','light'])other[key]=data[key];
      if(data.poses)other.poses=structuredClone(data.poses);
      else delete other.poses;
    }
    duration=timing(other);
    if(retime)pair.retime(other);
    else pair.build(other);
    $('elapsed-wrap').hidden=$('sync').checked;
    $('reference').setAttribute('aria-label',mode==='fit'?'Proposed fitting at the same point in the gesture':pace?'Same actor at '+other.tempo+'% speed':
      realTime()?'Reference actor at the same elapsed time':originalLabel);
    if(!pace)return;
    $('pace-read').textContent=other.tempo+'%';
    $('use-pace').textContent='Use '+other.tempo+'%';
    $('use-pace').disabled=other.tempo===data.tempo;
    const diff=duration.frames-timing(data).frames;
    $('pace-gap').textContent=diff===0?'Same frame count at 24 fps. Try a larger difference.':
      'Left finishes '+Math.abs(diff)+' frame'+(Math.abs(diff)===1?'':'s')+(diff>0?' later.':' earlier.')+
      ' The faster side holds until both restart.';
    for(const pct of [85,100,115])$('pace-'+pct).setAttribute('aria-pressed',pct===other.tempo);
  }
  function show(at,main){
    if(!mode)return;
    const elapsed=realTime();
    const time=style&&!camera.ink?exposure(at,{delay:0},style.step)/24:
      elapsed?Math.min(at,duration.frames-1)/24:at/main*duration.seconds;
    const caption=(actor,count)=>actor.tempo+'% · '+(at>=count?'Hold':(at+1)+' / '+count);
    $('left-label').textContent=mode==='fit'?'Fitting':elapsed?caption(other,duration.frames):opening;
    $('right').textContent=elapsed?caption(data,main):'Current';
    $('left').dataset.acLeft=camera.ink?'ink':other.light;
    pair.draw(other,{...camera,time,style});
  }
  function select(next){
    mode=next;
    $('stage').classList.toggle('ac-split',!!mode);
    $('stage').classList.toggle('ac-trying',mode==='fit');
    $('left').hidden=$('right').hidden=!mode;
    $('pair').hidden=mode!=='take';
    $('two').hidden=mode!=='pace';
    $('compare-take').setAttribute('aria-pressed',mode==='take');
    $('compare-pace').setAttribute('aria-pressed',mode==='pace');
    $('compare-fit').setAttribute('aria-pressed',mode==='fit');
    $('fit-side').hidden=mode!=='fit';
    if(mode){
      pair??=make($('reference'));
      prepare();
    }
  }
  function open(next){
    try{
      if(next==='pace'&&speed.valueAsNumber===data.tempo)speed.value=data.tempo===100?85:100;
      select(next);
      reset();
    }catch{
      pair?.close();pair=null;
      select(null);reset();
      issue(new Error('A second 3D view is unavailable. Close another preview and retry.'));
    }
  }
  for(const key of ['take','pace','fit'])$('compare-'+key).onclick=()=>open(mode===key?null:key);
  $('sync').onchange=()=>{prepare();reset();};
  $('elapsed').onchange=()=>{prepare();reset();};
  speed.oninput=()=>{prepare(true);reset();};
  for(const pct of [85,100,115])$('pace-'+pct).onclick=()=>{
    speed.value=pct;
    speed.oninput();
  };
  $('use-pace').onclick=()=>{
    const next=speed.valueAsNumber;
    speed.value=data.tempo;
    adopt(next);
  };
  return {frames,show,prepare,realTime,
    tryFit(){if(!$('compare-fit').disabled)open('fit');},
    endFit(){if(mode==='fit')open(null);},close:()=>pair?.close()};
}
