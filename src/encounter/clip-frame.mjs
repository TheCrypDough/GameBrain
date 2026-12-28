import {actorLayer} from './player.mjs';
import {encounterPicture,playerCenter} from './paint.mjs';
import {replay} from './replay.mjs';
import {labels} from './rules.mjs';
import {clipTime,tickAt} from './clip.mjs';

function textLine(ctx,x,y,max,value,size,color,align='left'){
  ctx.font='bold '+size+'px system-ui';
  ctx.textAlign=align;
  ctx.fillStyle=color;ctx.fillText(value,x,y,max);
}

function decorate(g,state,config,style,w,h){
  if(style==='clean')return;
  const {turn,phase,frame,points,health,total}=state;
  const tall=h>w;
  const dim=g.createLinearGradient(0,0,0,112);
  dim.addColorStop(0,'#03111eee');dim.addColorStop(1,'#03111e00');
  g.fillStyle=dim;g.fillRect(0,0,w,112);
  if(style==='match'){
    for(const [name,x,max,count,tint] of [['HEARTS',32,3,health,'#fd8c77'],['COUNTERS',w-215,config.goal,points,'#80efdb']]){
      textLine(g,x,42,184,name,24,'#fff9e7');
      for(let i=0;i<max;i++){
        g.fillStyle=i<count?tint:'#53707e';g.fillRect(x+38*i,56,32,10);
      }
    }
  }else{
    textLine(g,28,46,w*.5,'ROUND '+turn+'    /    '+total+'t',tall?23:26,'#fffbea');
    textLine(g,w-28,46,w*.44,labels[phase]+' +'+frame,tall?25:28,'#8fffe7','right');
    const shade=g.createLinearGradient(0,h-142,0,h);
    shade.addColorStop(0,'#04131b00');shade.addColorStop(1,'#04131bf5');
    g.fillStyle=shade;g.fillRect(0,h-142,w,142);
    const first=config.warning+(turn===1?30:0)-config.guard;
    const prompt=phase==='warning'?state.shield>=0?state.shield>=first?'Guard ready':'Early guard':
      frame>=first?'Guard now':`Guard opens in ${first-frame} ticks`:
      state.result||labels[phase];
    textLine(g,w/2,h-54,w-70,prompt,tall?38:32,'#fffcec','center');
    if(phase==='warning'){
      const width=w-84,ratio=first/(first+config.guard);
      g.fillStyle='#637384';g.fillRect(42,h-32,width,7);
      g.fillStyle='#78f6c4';g.fillRect(42+width*ratio,h-32,width*(1-ratio),7);
      g.fillStyle='#fff';g.fillRect(40+width*frame/(first+config.guard),h-40,5,22);
    }
  }
  if(phase==='win'||phase==='loss'){
    g.fillStyle='#071e2ccc';g.fillRect(0,h/2-45,w,90);
    textLine(g,w/2,h/2+14,w-64,phase==='win'?'Encounter cleared':'Out of hearts',42,'#fff7dc','center');
  }
}

// One performance photographed in two ways. Both views of the vertical
// split are drawn from the same tick and the lower camera tracks the actor.
export function setup({config,data,figure,clip},canvas=document.createElement('canvas')){
  const source=document.createElement('canvas');source.width=960;source.height=600;
  const upper=source.cloneNode();
  const paintRival=encounterPicture(upper);
  const paint=encounterPicture(source),player=actorLayer(),run=replay(config,data);
  const g=canvas.getContext('2d',{alpha:false});
  let latest=null;
  function picture(index,settings=clip){
    const {width:w,height:h}=clipTime(settings);
    const tick=tickAt(settings,index),state=run.frames[tick];
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const vertical=settings.format==='portrait',key=settings.format+tick;
    if(latest!==key){
      if(vertical)paintRival(state,config,null,false,'rival');
      paint(state,config,player.draw(figure,state),false,vertical?'player':'both');
      latest=key;
    }
    g.imageSmoothingQuality='high';
    if(vertical){
      g.drawImage(upper,246,0,468,325,0,0,w,500);
      const x=playerCenter(state);
      g.drawImage(source,x-180,210,360,390,0,500,w,780);
      g.fillStyle='#0b1620';g.fillRect(0,496,w,8);
      g.fillStyle='#ffe4aa';g.fillRect(0,499,w,2);
    }else g.drawImage(source,0,22,960,540,0,0,w,h);
    decorate(g,state,config,settings.overlay,w,h);
    return canvas;
  }
  picture.close=player.close;
  return picture;
}
