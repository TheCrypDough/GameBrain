import {columns,visible,height} from './track.mjs';
import {drawPlayer} from './player-drawing.mjs';
import {arc,ferryX} from './physics.mjs';

const palettes={
  Apricot:['#554883','#f59a74','#ffe6a6','#c37678','#814962','#412f50','#291f40','#574464','#e59574','#fee098','#80f4ec'],
  Moonrise:['#14173f','#41468a','#ff989f','#65488e','#3d3774','#292450','#141638','#2e3363','#9172f5','#cfa6ff','#60ffe3'],
  Rainforest:['#195568','#74b599','#fbebaa','#549884','#306b6d','#174152','#0e2339','#24455a','#5dba8e','#c8f398','#ffcb69']
};
const unit=40;
const noise=n=>Math.abs(Math.sin(n*94.981+29.76)*3141.59)%1;
const rectangle=(g,c,x,y,w,h)=>{g.fillStyle=c;g.fillRect(x,y,w,h);};
function shape(g,c,...points){
  g.fillStyle=c;g.beginPath();g.moveTo(points[0],points[1]);
  for(let i=2;i<points.length;i+=2)g.lineTo(points[i],points[i+1]);
  g.closePath();g.fill();
}
function disc(g,c,x,y,r){
  g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();
}
function valley(g,p,camera,time){
  const [top,sky,gold,ridge,hill,rock,shade]=p;
  const fade=g.createLinearGradient(0,0,0,11);
  fade.addColorStop(0,top);fade.addColorStop(.64,sky);fade.addColorStop(1,gold);
  rectangle(g,fade,0,0,visible,height);
  const sun=17-camera*.05;
  disc(g,'#fffabe12',sun,4.05,3.94);
  disc(g,'#fffabe32',sun,4.05,2.68);
  disc(g,'#fff6ce',sun,4.05,2.18);
  for(let i=0;i<84;i++){
    const x=(noise(i)*31-camera*.07+31)%31,y=noise(i+462)*5;
    disc(g,'#fffbe1ae',x,y,.013+noise(i*55)*.022);
  }
  for(let i=0;i<18;i++){
    const x=noise(i+205)*37-5-camera*.12,y=noise(i+180)*6+1;
    const w=1.4+noise(i*4)*4;
    shape(g,'#ffecd228',x,y,x+w*.6,y-.25,x+w*.64,y-.19,x+w,y);
    rectangle(g,'#fff5dd33',x+.41,y+.1,w*.64,.046);
  }
  for(const [i,c] of [ridge,hill,rock].entries()){
    const scale=3.5-i*.67;
    const dx=camera*(.13+i*.115);
    for(let j=-2;j<28;j++){
      const x=scale*j-dx;
      const y=4.4+i*2.54+noise(j*3+i*17)*3.8;
      const w=scale*1.08;
      shape(g,c,x-5,14,x,y,x+1.05,y+.05,x+w+2.7,14);
      shape(g,'#ffffff12',x,y,x+1.05,y+.05,x+w+2.7,14,x+2.2,14);
      if(i===0&&j%2===0){
        rectangle(g,c,x+.16,y-1,.32,1.15);
        rectangle(g,c,x+.61,y-.53,.15,.65);
        shape(g,c,x+.08,y-1,x+.34,y-1.8,x+.55,y-1);
        rectangle(g,gold,x+.25,y-.69,.073,.22);
      }
    }
  }
  for(let i=0;i<6;i++){
    const x=i*11-5-camera*.51,y=9.2-noise(i+5)*3.6;
    rectangle(g,rock,x,y,.32,12);rectangle(g,rock,x+.62,y+.45,.26,12);
    rectangle(g,rock,x-.28,y,1.03,.23);
    shape(g,rock,x+.07,y,x+.1,y-1.25,x+.16,y);
    shape(g,sky,x+.14,y-1.2,x+1.37,y-1.07,x+.65,y-.87,x+.14,y-.84);
    for(let n=0;n<11;n++){
      const a=x+n+Math.min(.3,n*.11);
      rectangle(g,shade,a,y+1.5+.2*Math.sin(n*.29),1.25,.09);
    }
  }
  const mist=g.createLinearGradient(0,9,0,14);
  mist.addColorStop(0,sky+'00');mist.addColorStop(1,sky+'7a');
  rectangle(g,mist,0,9,visible,5);
  for(let i=0;i<40;i++){
    const x=(i*3.77-camera*.8+64)%27;
    const y=3+noise(i*11)*11+Math.sin(time*.02+i)*.35;
    disc(g,gold,x,y,.019+noise(i+3)*.025);
  }
}

function ground(g,p,x,y,top,left){
  const [,,,,,,shadow,wall,lip,grass]=p;
  rectangle(g,shadow,x,y,1.02,1.02);
  const n=noise(31*x+y);
  const shift=(y%2)*.21;
  shape(g,wall,x+.03,y+.03,x+.93,y+.055,x+.99,y+.72+n*.22,x+.1,y+.98);
  shape(g,shadow,x+.04,y+.36+shift,x+.82,y+.84,x+.21,y+.97);
  if(left)rectangle(g,lip,x,y,.055,.96);
  if(!top)return;
  shape(g,lip,x,y,x+1.01,y,x+1.01,y+.18,x+.71,y+.22,x+.56,y+.44,x+.33,y+.26,x,y+.33);
  rectangle(g,grass,x,y,1.015,.095);
  for(let i=0;i<5;i++){
    const end=x+i*.16+.13,h=.045+noise(11*i+x)*.18;
    shape(g,grass,end,y+.07,end+h*.65,y-h,end+.15,y);
  }
  if(n>.72){
    for(let i=0;i<3;i++){
      const root=x+.37,h=.26+noise(i+19*x)*.49;
      shape(g,lip,root,y,root+(i-1)*.49,y-h,root+.09,y);
    }
    disc(g,'#fff097',x+.4,y-.55,.1);
  }
}

function spark(g,x,y,scale){
  g.save();g.translate(x,y);g.scale(scale,scale);
  disc(g,'#ffec7640',0,0,.44);
  shape(g,'#793920',0,-.37,.26,0,0,.37,-.26,0);
  shape(g,'#ffdd50',0,-.34,.228,0,0,.34,-.228,0);
  shape(g,'#fffce0',-.017,-.28,.04,-.03,.18,0,0,.08,-.05,.21,-.066,.06,-.2,0,-.052,-.04);
  g.restore();
}
function runner(g,p,r,x,y){
  const {onFloor,dx,facing,vy,tick,flash}=r??{onFloor:true,dx:0,facing:1,vy:0,tick:0,flash:0};
  const stride=onFloor?(dx?Math.sin(tick*.45)*.19:0):.13;
  const bob=onFloor?(dx?Math.abs(stride)*.3:0):vy>0?.035:0;
  g.save();g.translate(x,y);g.scale(facing,1);
  if(flash%5>=3)g.globalAlpha=.55;
  if(onFloor){
    g.save();g.scale(1,.18);disc(g,'#20153285',0,0,.42);g.restore();
  }
  const ink='#16122e',boot='#4a3055';
  for(const sign of [-1,1]){
    const foot=sign*(.112+stride),down=sign*stride>0?-.085:0;
    shape(g,ink,-.18,-.34+bob,.1,-.34+bob,foot+.11,down,foot-.09,down);
    rectangle(g,boot,foot-.07,down-.086,.198,.067);
  }
  g.translate(0,bob);
  shape(g,ink,-.24,-.61,.19,-.61,.255,-.16,-.27,-.16);
  shape(g,'#ff633d',-.2,-.59,.166,-.57,.189,-.22,-.21,-.215);
  const tail=dx?1:.64;
  shape(g,'#ffe475',-.15,-.56,-.6*tail,-.56,-.96*tail,-.71+Math.sin(tick*.2)*.085,-.84*tail,-.51,-.96*tail,-.39,-.58*tail,-.399,-.21,-.446);
  disc(g,ink,.035,-.72,.36);
  disc(g,'#f8e8c2',.035,-.733,.304);
  disc(g,ink,.118,-.718,.229);
  rectangle(g,'#8affff',.196,-.792,.058,.132);
  rectangle(g,'#8affff',.051,-.792,.067,.132);
  rectangle(g,'#ff6235',-.34,-.79,.125,.183);
  rectangle(g,'#ffe371',-.24,-.506,.478,.07);
  g.restore();
}

function tile(g,p,t,x,y,tick,lit){
  const color=p[10];
  if(t==='='){
    rectangle(g,p[6],x,y+.08,1.01,.22);
    rectangle(g,p[7],x,y,.97,.24);
    rectangle(g,p[9],x,y,.97,.1);
    rectangle(g,p[8],x+.12,y+.19,.74,.044);
  }else if(t==='~'){
    rectangle(g,'#fff7dc60',x,y+.095,3,.035);
    x=ferryX(x,tick);
    shape(g,p[6],x,y,x+1,y,x+.81,y+.36,x+.22,y+.36);
    rectangle(g,color,x,y,1,.09);
    disc(g,color,x+.5,y+.21,.094);
  }else if(t==='!'){
    for(let i=0;i<3;i++){
      const a=x+i/3;
      shape(g,'#331833',a,y+1,a+.17,y+.22,a+.34,y+1);
      shape(g,'#ff523b',a+.05,y+.94,a+.17,y+.31,a+.275,y+.94);
      shape(g,'#ffe1b1',a+.14,y+.58,a+.17,y+.24,a+.21,y+.58);
    }
  }else if(t==='+'){
    for(const j of [.08,.42,.76]){
      rectangle(g,p[6],x+j,y+.12,.14,.76);
      rectangle(g,color,x+j,y+.19,.066,.49);
    }
    rectangle(g,p[6],x,y,1,.24);
    rectangle(g,color,x,y,1,.12);
    shape(g,color,x+.29,y-.06,x+.5,y-.32,x+.71,y-.06);
    rectangle(g,p[6],x,y+.85,1,.15);
  }else if(t==='*'){
    spark(g,x+.5,y+.51+Math.sin(tick*.092+x)*.085,1);
  }else if(t==='F'){
    rectangle(g,p[6],x+.25,y-.53,.088,1.53);
    disc(g,'#fff5cd',x+.286,y-.54,.084);
    shape(g,lit?color:'#f65047',x+.32,y-.44,x+1.08,y-.32,x+.88,y-.145,x+1.1,y+.077,x+.32,y+.027);
    if(lit)disc(g,'#eafffc',x+.57,y-.22,.109);
  }else if(t==='G'){
    disc(g,p[6],x+.5,y-.42,.96);
    rectangle(g,p[6],x-.46,y-.42,1.92,1.42);
    disc(g,color,x+.5,y-.39,.72);
    rectangle(g,color,x-.22,y-.39,1.44,1.39);
    disc(g,p[5],x+.5,y-.39,.58);
    rectangle(g,p[5],x-.08,y-.39,1.16,1.39);
    shape(g,'#fff9cf',x+.27,y+.41,x+.52,y+.04,x+.27,y-.3,x+.45,y-.3,x+.77,y+.04,x+.45,y+.41);
    spark(g,x+.5,y-1.3,.62);
  }
}
export function paint(canvas,d,world,camera,{run,cursor,grid=true,arcOn=false,trace=false,cast}={}){
  const g=canvas.getContext('2d'),p=palettes[d.theme],tick=run?.tick??0;
  g.setTransform(unit,0,0,unit,0,0);
  valley(g,p,camera,tick);
  const x0=Math.max(0,Math.floor(camera)-3),x1=Math.min(columns,Math.ceil(camera)+visible+2);
  g.translate(-camera,0);
  for(let y=0;y<height;y++)for(let x=x0;x<x1;x++){
    const c=world.map[y][x],at=y*columns+x;
    if(c==='#')ground(g,p,x,y,world.map[y-1]?.[x]!=='#',world.map[y][x-1]!=='#');
    else if(c!=='.'&&!run?.stars.has(at))tile(g,p,c,x,y,tick,run?.flag===at);
  }
  tile(g,p,'G',world.gate.x,world.gate.y,tick);
  if(trace&&run){
    for(const [x,y] of run.trail)disc(g,'#fff7bca6',x,y-.2,.077);
  }
  if(!run&&grid){
    for(let i=x0;i<=x1;i++)rectangle(g,'#fffffe3b',i,0,.018,height);
    for(let i=0;i<=height;i++)rectangle(g,'#fffffe3b',x0,i,x1-x0,.018);
  }
  if(!run&&cursor){
    const {x,y}=cursor;
    rectangle(g,'#fff8cd33',x,y,1,1);
    g.lineWidth=.054;g.strokeStyle='#fff8cc';g.strokeRect(x+.04,y+.04,.92,.92);
    if(arcOn){
      const {launch,g:gravity,step}=arc(d);
      for(let j=0;j<=2*d.apex;j+=2){
        const cx=x+.5+step*j,cy=y+1+j*(gravity*j*.5-launch);
        disc(g,'#2b1b3e',cx,cy,.084);
        disc(g,p[10],cx,cy,.059);
      }
    }
  }
  const x=run?.x??world.start.x+.5,y=run?.y??world.start.y+1;
  if(cast)drawPlayer(g,cast,run,x,y);
  else runner(g,p,run,x,y);
  g.resetTransform();
}

export function mapStrip(canvas,d,world,camera,run){
  const g=canvas.getContext('2d'),p=palettes[d.theme],scale=canvas.width/columns;
  g.setTransform(scale,0,0,scale*.58,0,0);
  rectangle(g,'#181724',0,0,columns,height+1);
  for(let y=0;y<height;y++)for(let x=0;x<columns;x++){
    const c=world.map[y][x];
    if(c==='.')continue;
    rectangle(g,c==='#'?p[7]:c==='!'?'#f55747':c==='*'?'#ffe07e':p[9],x,y,1,1);
  }
  rectangle(g,p[10],world.gate.x,world.gate.y-1.5,1,2.5);
  rectangle(g,'#ffffff1f',camera,0,visible,height);
  g.lineWidth=.22;g.strokeStyle='#fff4db';g.strokeRect(camera+.12,.25,visible-.24,height-.65);
  rectangle(g,'#ff7e44',run?run.x-.5:world.start.x,run?run.y-2:world.start.y-1,1,2);
  g.resetTransform();
}
