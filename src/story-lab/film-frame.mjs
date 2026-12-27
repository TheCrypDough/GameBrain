// This module runs on a fresh, offline page. Audience copy is drawn as text.
import {signalRoom} from './room.mjs';
import {stageCamera} from './story-stage.mjs';

const w=1280,h=720;
function canvas(){
  const element=document.createElement('canvas');
  element.width=w;element.height=h;
  return element;
}
function gradient(ctx,y1,y2,...colors){
  const fill=ctx.createLinearGradient(0,y1,0,y2);
  colors.forEach((color,i)=>fill.addColorStop(i/(colors.length-1),color));
  return fill;
}

function wrap(ctx,text,width){
  const lines=[];
  const segments=new Intl.Segmenter(undefined,{granularity:'grapheme'});
  let line='';
  for(const word of text.split(/\s+/u)){
    const candidate=line?line+' '+word:word;
    if(ctx.measureText(candidate).width<=width){line=candidate;continue}
    if(line)lines.push(line);
    line='';
    for(const {segment} of segments.segment(word)){
      if(line&&ctx.measureText(line+segment).width>width){lines.push(line);line=''}
      line+=segment;
    }
  }
  if(line)lines.push(line);
  return lines;
}
function fit(ctx,shot,cards){
  for(let size=cards?54:38;size>=18;size-=2){
    const body='600 '+size+'px sans-serif',detail='500 '+Math.round(size*.85)+'px sans-serif';
    const space=cards?1020:1120;
    ctx.font=body;
    const main=wrap(ctx,shot.line,space);
    ctx.font=detail;
    const clue=wrap(ctx,shot.clue,space);
    const first=Math.ceil(size*1.25),second=Math.ceil(size*1.1);
    const total=main.length*first+(clue.length?14+clue.length*second:0);
    if(total<=(cards?520:306))return {body,detail,first,second,main,clue,total};
  }
  throw new Error('The shot needs shorter captions.');
}
function vignette(ctx){
  const edges=ctx.createRadialGradient(w/2,h*.43,h*.31,w/2,h*.43,w*.62);
  edges.addColorStop(0,'#03091200');edges.addColorStop(1,'#0107118c');
  ctx.fillStyle=edges;
  ctx.fillRect(0,0,w,h);
}
function setCard(ctx,index,progress){
  const hues=[['#101e2d','#123f4c'],['#122c39','#623c28'],['#17243c','#12565c'],['#191e28','#784328']];
  ctx.fillStyle=gradient(ctx,0,h,...hues[index]);
  ctx.fillRect(0,0,w,h);
  const light=ctx.createRadialGradient(220+progress*260,530,0,320,540,660);
  light.addColorStop(0,'#ffd59221');light.addColorStop(1,'#86edfc00');
  ctx.fillStyle=light;
  ctx.fillRect(0,0,w,h);
  for(let i=0;i<4;i++){
    ctx.fillStyle=i===index?'#f6ce8b':'#fbf2df46';
    ctx.fillRect(w/2-103+i*54,65,44,3);
  }
}
export function setup(plan){
  if(plan.segments){
    const [first,next]=plan.segments.map(setup);
    const cut=plan.segments[0].frames;
    return frame=>frame<cut?first(frame):next(frame-cut);
  }
  const print=canvas(),ctx=print.getContext('2d',{alpha:false});
  const cards=!plan.set&&plan.style==='cards';
  const picture=canvas();
  let stage;
  if(!cards){
    document.body.append(picture);
    stage=plan.set?stageCamera(picture,plan.set):signalRoom(picture);
  }
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  const text=plan.clean?[]:plan.shots.map(shot=>fit(ctx,shot,cards));
  return frame=>{
    const index=plan.shots.findIndex(s=>frame<s.end);
    const shot=plan.shots[index];
    if(cards)setCard(ctx,index,(frame-shot.start)/(shot.end-shot.start));
    else{
      stage.draw({frame,scene:plan,view:shot.stage,branch:frame>=plan.handoff?plan.branch:null,reduced:false});
      ctx.drawImage(picture,0,0,w,h);
      if(plan.clean)return print;
    }
    vignette(ctx);
    const {body,detail,first,second,main,clue,total}=text[index];
    let y=cards?(h-total)/2:h-52-total;
    if(!cards){
      ctx.fillStyle=gradient(ctx,y-113,h,'#02071200','#020711b3','#020712ed');
      ctx.fillRect(0,y-113,w,h);
    }
    ctx.save();
    ctx.shadowColor='#01050b';ctx.shadowBlur=7;ctx.shadowOffsetY=1;
    ctx.fillStyle='#fff9ed';ctx.font=body;
    for(const line of main){
      ctx.fillText(line,w/2,y+first/2);
      y+=first;
    }
    y+=14;
    ctx.fillStyle='#ffda9e';ctx.font=detail;
    for(const line of clue){
      ctx.fillText(line,w/2,y+second/2);
      y+=second;
    }
    ctx.restore();
    return print;
  };
}
