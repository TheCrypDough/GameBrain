import {paintPlace,places} from './places.mjs';
import {formats,freshPose,newClip,readClip,timingPlan} from './model.mjs';

// Every part is a normal brush stroke on the existing ink, paint or
// backdrop layer. Keeping the stroke order stable also enables in-betweens.
export const actions={
  jump:'Jump and land',dash:'Run cycle',wave:'Wave hello',turn:'Look around'
};
export const palettes={
  sun:['Sunrise','#211d39','#514576','#f35c3d','#ffd15e','#fff9de','#47ded7','#ffdfaf','#f19774','#bd5c65'],
  night:['Blue hour','#171530','#393058','#ea4770','#ffc459','#fff4d4','#4be9e2','#463775','#fc9283','#322752'],
  ink:['Ink & paper','#151b29','#535762','#676d74','#b8b1a3','#fffbee','#ffffff','#fffbea','#d9d0bc','#797777'],
  moss:['Woodland','#102c30','#17474d','#27906d','#ffbb46','#fff0c6','#ffcd48','#abdbc8','#e2ebaf','#589482'],
  plum:['Electric violet','#151232','#2c2f68','#634edd','#f76cbc','#fceaff','#51fbd8','#221754','#aa4ea0','#352162']
};
const clamp=x=>Math.max(0,Math.min(1,x));
const ease=x=>clamp(x)**2*(3-2*clamp(x));
const tau=Math.PI*2;
const phase=(t,start,end)=>ease((t-start)/(end-start));
const hill=(t,a,b,c)=>phase(t,a,b)-phase(t,b,c);
const mix=(a,b,t)=>'#'+[1,3,5].map(i=>{
  const f=s=>parseInt(s.slice(i,i+2),16);
  return Math.round(f(a)+(f(b)-f(a))*t).toString(16).padStart(2,'0');
}).join('');

export function surface(size){
  const [w,h]=formats[size],scale=720/Math.min(w,h);
  // Work in units of a 720px short edge, anchored to the centre.
  const width=w*scale,height=h*scale;
  const xy=list=>list.map((n,i)=>Math.round(5000+n*10000/(i%2?height:width)));
  function marks(out){
    const push=(tool,color,width,p)=>out.push({tool,color,width,xy:xy(p)});
    const line=(color,weight,...p)=>push('pen',color,weight,p);
    const oval=(color,x,y,rx,ry)=>push('fillOval',color,1,[x-rx,y-ry,x+rx,y+ry]);
    const box=(color,x1,y1,x2,y2)=>push('fillBox',color,1,[x1,y1,x2,y2]);
    return {line,oval,box};
  }
  return {width,height,marks};
}

export function backdrop(desk,theme,place='city'){
  if(!Object.hasOwn(places,place)||!Object.hasOwn(palettes,theme))throw new Error('Choose a backdrop and colors.');
  if(place!=='city')return paintPlace(desk,palettes[theme],place,mix);
  const [,dark,shade,,,paper,,sky,haze,hills]=palettes[theme];
  const marks=[],{box,oval,line}=desk.marks(marks);
  const left=-desk.width/2,top=-desk.height/2;
  const horizon=162,step=(horizon-top)/24;
  for(let n=0;n<24;n++){
    box(mix(sky,haze,n/23),left-1,top+n*step,-left+1,top+(n+1)*step+2);
  }
  const sunX=desk.width*.29,sunY=top*.56;
  oval(mix(haze,paper,.45),sunX,sunY,104,104);
  oval(paper,sunX,sunY,86,86);
  for(let n=0;n<10;n++){
    const y=top*.47+Math.sin(n*7)*68,x=left+.105*n*desk.width;
    line(mix(haze,paper,.45),n%3===0?7:3,x,y,x+49+n%4*46,y);
  }
  for(let n=0;n<14;n++){
    const x=left+desk.width*n/13;
    const rise=65+35*(1+Math.sin(n*13.1))+53*(1+Math.cos(n*29));
    box(mix(hills,haze,.41),x,horizon-rise,x+desk.width/11,horizon+4);
    if(n%2===0)line(hills,3,x+13,horizon-rise,x+13,horizon-rise-19);
  }
  for(let n=0;n<10;n++){
    const x=left+desk.width*n/10,h=33+61*(1+Math.cos(n*1.9));
    box(hills,x,horizon-h,x+desk.width/10+1,horizon+5);
    for(let k=0;k<2;k++)box(k===1?haze:sky,x+9+12*k,horizon-h+14,x+15+12*k,horizon-h+18);
  }
  box(shade,left-1,horizon,-left+1,-top+1);
  box(mix(shade,hills,.55),left-1,horizon,-left+1,210);
  line(haze,4,left,horizon,-left,horizon);
  for(let i=-4;i<=4;i++)line(mix(shade,dark,.39),3,i*134,215,i*desk.width/4,-top);
  line(dark,3,left,281,-left,281);
  return marks;
}

function gesture(kind,t){
  const jump=kind==='jump',run=kind==='dash',wave=kind==='wave';
  const launch=hill(t,.04,.16,.26),recover=hill(t,.69,.78,.97);
  const squeeze=jump?.27*launch+.21*recover-.14*hill(t,.16,.26,.42):0;
  const flight=clamp((t-.2)/.54);
  const lift=jump?4*flight*(1-flight)*196:run?18*Math.sin(t*tau)**2:0;
  const turn=kind==='turn'?2*hill(t,.14,.33,.66)-hill(t,.55,.71,.94):.42;
  const greet=wave?hill(t,.08,.37,.87):0;
  const blink=hill(t,.09,.16,.23)+hill(t,.72,.8,.89);
  const lean=(run?28:jump?20*launch-14*recover:8*Math.sin(t*tau))+turn*5;
  const reach=run?Math.sin(t*tau+.5):jump?Math.sin(flight*Math.PI):0;
  return {lift,squeeze,turn,greet,blink,lean,reach,run};
}

function draw(desk,theme,kind,t,pose){
  const [,dark,shade,jacket,trim,paper,glow]=palettes[theme];
  const {lift,squeeze,turn,greet,blink,lean,reach,run}=gesture(kind,t);
  const {line,oval}=desk.marks(pose.paint),ink=desk.marks(pose.ink);
  const x=kind==='jump'?244*(ease((t-.15)/.65)-.5):0;
  const y=208-lift,hip=y-76+42*squeeze;
  const neck=hip-72+99*squeeze+4*Math.sin(t*tau);
  const headX=x+lean,headY=neck-61+35*squeeze;
  const rx=100*(1+squeeze*.6),ry=85*(1-squeeze*.65);
  oval(dark,x,212,98-lift*.26,14-lift*.04);
  for(const side of [-1,1]){
    const front=side===1,foot=x+side*(36+56*reach);
    const up=run?Math.max(0,-side*Math.cos(t*tau+.5))*50:lift*(front?.07:.18);
    line(dark,32,x+side*18,hip-8,x+side*35+28*squeeze,hip+36,foot,y-up-20);
    if(front)line(shade,21,x+side*18,hip-8,x+side*35+28*squeeze,hip+36,foot,y-up-20);
    line(dark,34,foot-7,y-15-up,foot+19,y-15-up);
    line(front?trim:jacket,20,foot-6,y-19-up,foot+15,y-19-up);
    line(paper,5,foot-16,y-3-up,foot+28,y-3-up);
  }
  // Loose scarf follows the torso with a small delay.
  const tail=neck+21*Math.sin(t*tau*2-1)+(run?-7:18);
  line(jacket,25,headX-26,neck,x-99,tail-10,x-150,tail+15,x-183,tail);
  line(trim,5,headX-26,neck-8,x-99,tail-18,x-150,tail+7,x-183,tail-8);
  const hand=(side,raise)=>{
    const swing=(run?reach*side*.76:0)+raise;
    const hx=x+side*(99+68*raise+24*Math.sin(t*tau*3)*greet)+swing*69;
    const hy=neck+47-143*raise+(run?28*side*reach:0);
    line(dark,36,x+side*43,neck+15,x+side*89,neck+53-53*raise,hx,hy);
    line(shade,22,x+side*43,neck+15,x+side*89,neck+53-53*raise,hx,hy);
    oval(dark,hx,hy,24,24);oval(trim,hx,hy-3,18,18);
  };
  hand(-1,run?0:reach*.7);
  oval(dark,x,hip-36+42*squeeze,64,65-39*squeeze);
  oval(jacket,x,hip-36+42*squeeze,56,58-39*squeeze);
  oval(paper,x+turn*12,hip-32,16,16);
  line(shade,6,x+turn*12-5,hip-31,x+turn*12+5,hip-36);
  hand(1,greet*.95+(run?0:reach*.38));
  line(trim,18,headX-59,neck+11,headX,neck+29,headX+55,neck+8);
  const dx=headX-39-18*Math.cos(t*tau),dy=headY-ry-29;
  ink.line(dark,8,headX-19,headY-ry*.8,dx,dy);
  ink.oval(trim,dx,dy,12,12);
  ink.oval(dark,headX,headY,rx+6,ry+6);
  ink.oval(trim,headX,headY,rx,ry);
  ink.oval(paper,headX-3,headY-7,rx-4,ry-8);
  const face=headX+turn*12;
  ink.oval(dark,face,headY+5,rx*.83,ry*.71);
  for(const side of [-1,1]){
    const eye=face+side*32+turn*10,base=headY+4-10*greet;
    ink.line(glow,13,eye,base-12*(1-blink),eye,base+12*(1-blink));
  }
  ink.line(paper,5,face-10,headY+27,face,headY+31+8*greet,face+10,headY+27);
  ink.line(paper,7,headX-rx*.67,headY-ry*.74,headX-rx*.43,headY-ry*.92,headX-rx*.13,headY-ry*.95);
  return pose;
}

const beats={
  jump:['Hold','Gather weight','Push off','Rise','Hang','Fall','Contact','Recover','Settle'],
  dash:['Contact','Lower','Pass','Lift','Contact','Lower','Pass','Lift','Stride'],
  wave:['Wait','Notice','Lift','Reach','Wave','Turn wrist','Lower','Return','Rest'],
  turn:['Listen','Blink','Turn','Check','Pause','Look back','Follow','Blink','Resolve']
};
export function study(clip,{kind,theme,step=2,scenery=false,place='city'},sheet=''){
  if(!Object.hasOwn(actions,kind)||!Object.hasOwn(palettes,theme))throw new Error('Choose a movement and palette.');
  const timing=sheet.trim()?timingPlan(sheet):null;
  const [first]=clip.poses;
  const empty=clip.poses.length===1&&!first.note&&!first.ink.length&&!first.paint.length&&first.hold===2;
  const fps=timing?.fps??clip.fps;
  if(!empty&&fps!==clip.fps)throw new Error('Match the action’s frame rate or start a new action.');
  const count=timing?.poses.length??(kind==='dash'?12:16);
  const desk=surface(clip.size);
  const drawings=Array.from({length:count},(_,i)=>{
    const t=i/Math.max(1,count-(kind==='dash'?0:1));
    const {hold,note}=timing?.poses[i]??freshPose(step,beats[kind][Math.round(t*8)]);
    return draw(desk,theme,kind,t,freshPose(hold,note));
  });
  const insert=empty?0:clip.poses.length;
  const next=readClip({...clip,fps,
    name:clip.name==='Untitled action'&&empty?actions[kind]:clip.name,
    back:scenery&&empty&&!clip.back.length?backdrop(desk,theme,place):clip.back,
    poses:empty?drawings:[...clip.poses,...drawings]});
  return {clip:next,insert};
}

export function retime(clip,sheet){
  const {fps,poses}=timingPlan(sheet);
  if(poses.length!==clip.poses.length)throw new Error('Use one timing row per existing drawing to change only the holds.');
  return readClip({...clip,fps,poses:clip.poses.map((pose,i)=>({...pose,hold:poses[i].hold}))});
}

export function firstAction(options){
  return study({...newClip(),size:options.size},options).clip;
}
