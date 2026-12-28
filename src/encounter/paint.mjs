import {position,span,ended} from './rules.mjs';
import {rival} from './rival.mjs';

const pigments={Gold:'#ffce59',Ice:'#81f6ff',Orchid:'#f89ced'};
const tau=Math.PI*2;
function shape(g,points,fill,stroke,width=2){
  g.beginPath();
  points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));
  g.closePath();
  if(fill){g.fillStyle=fill;g.fill();}
  if(stroke){g.lineWidth=width;g.strokeStyle=stroke;g.stroke();}
}
function oval(g,x,y,w,h,color,line=0){
  g.beginPath();g.ellipse(x,y,w,h,0,0,tau);
  if(line){g.lineWidth=line;g.strokeStyle=color;g.stroke();}
  else{g.fillStyle=color;g.fill();}
}
function backdrop(){
  const canvas=document.createElement('canvas');canvas.width=960;canvas.height=600;
  const g=canvas.getContext('2d'),sky=g.createLinearGradient(0,0,0,600);
  sky.addColorStop(0,'#10233f');sky.addColorStop(.23,'#286779');sky.addColorStop(.4,'#f6a466');
  sky.addColorStop(.41,'#204f5c');sky.addColorStop(.86,'#0d2230');sky.addColorStop(1,'#06131f');
  g.fillStyle=sky;g.fillRect(0,0,960,600);
  for(let i=0;i<120;i++){
    const x=(i*377)%967,y=13+(i*i*123)%163;
    oval(g,x,y,1.6,1.6,i%3?'#bde8e473':'#edffd0');
  }
  oval(g,717,125,63,63,'#fce2ae');
  oval(g,717,125,71,71,'#ffc8954a',4);
  for(let j=0;j<3;j++)for(let i=0;i<18;i++){
    const x=i*77-80-j*31,y=152+j*33+54*Math.sin(i*8.31+3*j);
    const c=['#537c81','#214b61','#122d40'][j];
    shape(g,[[x-109,240],[x,y],[x+134,240]],c);
    shape(g,[[x-16,240],[x,y],[x+134,240]],'#11273c50');
  }
  for(let i=0;i<69;i++){
    const x=(i*107)%972,y=245+(i*i*53)%286;
    g.fillStyle=i%3?'#b5efeb22':'#ffc48638';g.fillRect(x,y,(i%7+1)*14,2);
  }
  for(const side of [-1,1]){
    g.save();g.translate(480,0);g.scale(side,1);
    for(const [x,y] of [[318,159],[407,124],[477,108]]){
      shape(g,[[x-18,y-28],[x+18,y-28],[x+30,362],[x-28,362]],'#081d2a','#244353',3);
      g.fillStyle='#264754';g.fillRect(x-32,y,64,17);g.fillRect(x-37,y+18,74,6);
      g.fillStyle='#9c633f';g.fillRect(x-21,y+32,42,5);
      oval(g,x,y-41,17,16,'#f9b766');oval(g,x,y-41,30,33,'#ffcc7443');
      shape(g,[[x-26,y-60],[x,y-75],[x+26,y-60]],'#142536','#cf9960',2);
    }
    g.restore();
  }
  shape(g,[[329,226],[631,226],[1020,600],[-60,600]],'#101d32','#72584e',12);
  for(let i=0;i<9;i++){
    const y=229+5.65*i*i,w=151+y-226;
    shape(g,[[480-w,y],[480+w,y],[480+w,y+2],[480-w,y+2]],'#24404e');
  }
  return canvas;
}
const center=(lane,f)=>480+(lane-1)*(88+169*f);
function lanes(g,state,accent){
  for(let i=0;i<3;i++){
    const marked=state.target.includes(i),active=marked&&state.phase==='impact';
    const warning=marked&&state.phase==='warning';
    const front=center(i,1),back=center(i,0);
    const fill=active?accent:warning?accent+'63':i===state.x?'#285971bb':'#25435488';
    shape(g,[[back-40,237],[back+40,237],[front+120,553],[front-120,553]],fill,
      active||warning?accent:'#648887',active?6:2);
    if(warning||active){
      for(let j=0;j<5;j++){
        const f=(.18*j+state.total*.008)%1,w=22+31*f,y=239+292*f,x=center(i,f);
        shape(g,[[x-w,y],[x,y+14],[x+w,y],[x+w,y+6],[x,y+21],[x-w,y+6]],active?'#422732':'#fff1c4');
      }
    }
    const hero=i===state.x;
    oval(g,front,571,hero?11:7,hero?8:5,hero?'#fff4cf':'#608084');
  }
}
function standIn(g){
  shape(g,[[-42,0],[-28,-148],[28,-148],[42,0],[0,-23]],'#315477','#a2decd',4);
  oval(g,0,-162,34,34,'#fff2cd');oval(g,0,-175,37,26,'#210f27');
  g.fillStyle='#f4a350';g.fillRect(-35,-137,70,15);
}
export const playerCenter=state=>center(position(state),.82);

export function encounterPicture(canvas){
  const g=canvas.getContext('2d',{alpha:false}),background=backdrop();
  return function draw(state,config,player,hud=true,subject='both'){
    const t=state.total/60,impact=state.phase==='impact',warn=state.phase==='warning';
    const rest=state.phase==='recovery',signal=pigments[config.glow];
    const charge=warn?state.frame/span(state,config):0;
    const hit=impact?Math.sin(Math.PI*(state.frame+.5)/config.impact):0;
    const recover=rest?1-state.frame/config.recovery:0;
    g.drawImage(background,0,0);
    lanes(g,state,signal);
    if(subject!=='player')rival(g,config.creature,config.pose,signal,t,charge,hit,recover,state.countered);
    if(subject==='rival')return;
    const x=playerCenter(state);
    const y=496-(state.travel?Math.sin(state.travel*Math.PI/9)*12:0);
    const block=warn&&state.shield>=0&&state.frame-state.shield<config.guard||impact&&state.result==='Guarded';
    g.save();g.translate(x,y);
    oval(g,0,4,68,14,'#04081cbb');
    if(player)g.drawImage(player,-128,-226,256,256);
    else standIn(g);
    if(block){
      oval(g,0,-96,103,126,'#8cf7ef26');
      oval(g,0,-96,103,126,'#a0fff9',6);
    }
    g.restore();
    if(state.countered){
      g.save();g.lineCap='round';
      for(const width of [26,7]){
        g.beginPath();g.moveTo(x+20,y-128);g.lineTo(480,147);
        g.lineWidth=width;g.strokeStyle=width>10?'#63f4fd77':'#fffce4';g.stroke();
      }
      g.restore();
    }
    if(!hud)return;
    if(impact&&state.hit){
      g.strokeStyle='#fd866e';g.lineWidth=16;g.strokeRect(0,0,960,600);
    }
    function marks(label,x,y,current,max,fill){
      g.fillStyle='#f9f6df';g.font='bold 19px system-ui';g.fillText(label,x,y);
      for(let i=0;i<max;i++){
        g.fillStyle=i<current?fill:'#5d7584';g.fillRect(x+36*i,y+10,30,9);
      }
    }
    marks('HEARTS',35,40,state.health,3,'#ff906f');
    marks('COUNTERS',756,40,state.points,config.goal,'#a3ffd6');
    if(ended(state)){
      g.fillStyle='#081921ad';g.fillRect(0,0,960,600);
      g.fillStyle='#fffbed';g.font='bold 50px system-ui';g.textAlign='center';
      g.fillText(state.phase==='win'?'Encounter cleared':'Out of hearts',480,302);
      g.textAlign='left';
    }
  };
}
