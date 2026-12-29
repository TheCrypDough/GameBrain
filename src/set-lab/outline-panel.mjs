import * as T from '../cast/three.module.js';
import {width,height,outlineScan,overlapText} from './outline.mjs';

// Crop around the measured shape only for display. The report and
// percentages always use the original two masks at preview resolution.
function draw(canvas,mask){
  const source=document.createElement('canvas');
  source.width=width;
  source.height=height;
  const src=source.getContext('2d'),pixels=src.createImageData(width,height);
  const palette=[[0,0,0],[255,144,103],[104,177,255],[196,229,214]];
  let left=width,top=height,right=0,bottom=0;
  for(let index=0;index<mask.length;index++){
    const code=mask[index];
    if(!code)continue;
    const col=index%width,row=Math.floor(index/width);
    left=Math.min(left,col);top=Math.min(top,row);
    right=Math.max(right,col);bottom=Math.max(bottom,row);
    const color=palette[code];
    pixels.data.set(color,index*4);
    pixels.data[index*4+3]=255;
  }
  src.putImageData(pixels,0,0);
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,width,height);
  const w=right-left+1,h=bottom-top+1;
  const zoom=Math.min((width-28)/w,(height-28)/h);
  ctx.imageSmoothingEnabled=false;
  ctx.drawImage(source,left,top,w,h,(width-w*zoom)/2,(height-h*zoom)/2,w*zoom,h*zoom);
}

export function outlinePanel(get,read,jump){
  const details=get('measure'),far=get('far'),scan=get('scan');
  const canvas=get('overlay'),button=get('jump-scan'),note=get('measure-note');
  let last,frame;
  function refresh(){
    const trial=read();
    const key=trial&&[trial.settings.sides,far.checked,far.checked?trial.settings.far:trial.settings.range].join('/');
    if(last===key)return;
    scan.hidden=true;
    note.textContent='';
    if(!details.open||!trial){
      if(!trial)note.textContent='Check the settings to compare these shapes.';
      last=null;
      return;
    }
    try{
      const {mask,weakest:w,distance}=outlineScan(T,trial.settings,far.checked,true);
      draw(canvas,mask);
      const summary=overlapText(w.overlap)+' overlap at '+distance+' m';
      const detail=w.degrees+'° · '+w.lost+' pixels lost, '+w.extra+' added on the far mesh.';
      canvas.setAttribute('aria-label',summary+'. '+detail);
      get('overlap').textContent=summary;
      get('inspect').textContent=detail;
      button.textContent='Inspect frame '+w.frame;
      button.hidden=!get('bad').hidden;
      button.onclick=()=>{
        get('ink').checked=true;
        jump(w.frame);
        get('frame').scrollIntoView({block:'center'});
      };
      scan.hidden=false;
      last=key;
    }catch{note.textContent='Could not measure these outlines. Try the silhouette view above.';}
  }
  function schedule(){
    cancelAnimationFrame(frame);
    if(!details.open)return;
    frame=requestAnimationFrame(refresh);
  }
  far.addEventListener('change',schedule);
  details.ontoggle=schedule;
  return schedule;
}
