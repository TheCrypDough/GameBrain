import {looks} from '../cast/look.mjs';
import {bodies,lights,suits,moves,draped,weaves} from './recipe.mjs';

// Render the same instant through each camera. Keep project names and
// private source references out of a sheet intended to pass between teams.
export function fittingSheet(stage,canvas,data,index){
  const paper=document.createElement('canvas');
  paper.width=2400;paper.height=1500;
  const g=paper.getContext('2d');
  const ink='#18252a',cream='#f5f1e9',key='#f7c263';
  const box=(color,x,y,w,h)=>{g.fillStyle=color;g.fillRect(x,y,w,h);};
  function type(text,size,x,y,tint=ink,max=2140,weight=620){
    g.fillStyle=tint;g.font=weight+' '+size+'px system-ui, sans-serif';g.fillText(text,x,y,max);
  }
  function view(x,y,w,h,yaw,zoom=1,ink=false,portrait=false){
    const gradient=g.createLinearGradient(0,y,0,y+h);
    gradient.addColorStop(0,ink?'#eeebe5':'#d9d9d6');
    gradient.addColorStop(1,ink?'#d9d9d6':'#b9bbba');
    box(gradient,x,y,w,h);
    stage.draw(data,{yaw,pitch:2,zoom,guides:false,ink,portrait,time:index/24},{w,h},true);
    g.drawImage(canvas,x,y,w,h);
  }
  const frame=String(index+1).padStart(3,'0');
  box(cream,0,0,2400,1500);
  box(ink,0,0,2400,180);
  type('GAMEBRAIN     /     COSTUME & PERFORMANCE',30,68,57,key,1420,680);
  type(suits[data.suit]+'   /   '+bodies[data.body][0],60,65,132,cream,1550);
  type('FRAME   '+frame+'    ·    24 FPS',32,1750,60,key,568);
  type(moves[data.motion][0]+'   ·   '+lights[data.light],43,1748,130,cream,565);
  for(const [n,angle] of [0,90,180].entries()){
    const x=66+n*530;
    view(x,214,512,923,angle,1.14);
    type(['01     Front','02     Profile','03     Back'][n],33,x,1188);
  }
  view(1656,214,678,535,13,1,false,true);
  type('04     '+looks.makeup[data.look.makeup][0]+'   ·   '+looks.expression[data.look.expression][0],33,1656,799,ink,678);
  view(1656,834,330,303,35,.92,true);
  view(2004,834,330,303,-38,.92,true);
  type('05     Silhouette',33,1656,1188);
  box('#cbc7bd',66,1232,2268,3);
  for(const [i,[kind,caption]] of [['fabric','FABRIC'],['trim','TRIM'],['pants','TROUSERS']].entries()){
    const x=66+i*530;
    box(data[kind],x,1296,148,131);
    type(caption,27,x+176,1343,'#486060');
    type(data[kind].toUpperCase(),38,x+176,1403);
  }
  type(draped(data.suit)?'DRAPE & CROSSWIND':'CHECK THE FIT',27,1656,1343,'#486060');
  type(draped(data.suit)?weaves[data.weave]+'   /   '+(data.breeze?Math.abs(data.breeze)+'% '+(data.breeze<0?'left':'right'):'Still air'):
    'Compare seams at motion extremes.',34,1656,1403,678,500);
  return paper;
}
