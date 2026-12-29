import {screens,bounds} from '../light-table/sequence.mjs';
import {sampleArt} from './art-model.mjs';

const ink='#132039',ivory='#fff0d2',mint='#64dbc0',gold='#ffbc56',red='#e75643';
const tau=Math.PI*2,ease=t=>t*t*(3-2*t);

export function pictureSize(screen){
  const [,w,h]=screens[screen];
  return [w*3/4,h*3/4];
}

// The center of the creator's chosen pixel remains at frame center.
// Even integer zoom keeps all pixel boundaries aligned at any pivot.
export function spriteFrame(s,w,h){
  const x=s.x+.5,y=s.y+.5;
  const fit=Math.min(w*.44/Math.max(x,s.width-x),h*.44/Math.max(y,s.height-y));
  const u=2*Math.max(1,Math.floor(fit/2));
  return {u,sx:w/2-u*x,sy:h/2-u*y};
}

function courier(c,s,cell,sx,sy,u){
  const box=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
  const art=[
    '................','.....BBBBB......','....BRRRRRB.....','...BRRRRRRRB....',
    '...BYYYYYYYYBB..','...BKKKKKKKKKB..','..BBKWWKKKWWKB..','..BBKWTKKKWTKB..',
    '..BBKKKKKKKKKB..','..B.BBBBBBBBB...','..BTTTTYYTTB....','..BTTTTYYTTB....',
    '..BBTTTTTTTB....','..BBTTTTTTTB....','....BBBBBBB.....','....BTTBBTB.....',
    '....BTTBBTB.....','...BBBBBBBBB....','...BBBBBBBBB....','................'];
  const colors={B:ink,R:red,Y:gold,K:'#23536c',W:ivory,T:mint};
  const px=Math.floor((s.width-16)/2),py=s.height-20;
  const at=(a,b,color)=>box(sx+(px+a)*u,sy+(py+b)*u,u,u,color);
  for(const [b,row] of art.entries())for(const [a,k] of [...row].entries())if(colors[k])at(a,b,colors[k]);
  const lift=cell.phase===1?[2,4,5,4,3][cell.index]:0;
  for(let n=0;n<=lift;n++)at(12,12-n,ink);
  for(let col=12;col<16;col++)for(let row=0;row<3;row++)at(col,11+row-lift,red);
  at(13,12-lift,ivory);at(14,12-lift,ivory);
}

function paintPose(c,pose,fit,w,h){
  if(!pose)return;
  const {picture}=pose;
  const rect=bounds(w,h,picture.width,picture.height,pose,fit);
  c.drawImage(picture.canvas,...rect);
}

// Render the sprite at its exact exported resolution before enlarging
// it for the pivot preview. Only the scene includes the backdrop.
function paintSprite(c,art,trial,cell,x){
  const {width,height}=trial.settings;
  c.save();
  c.translate(x,0);
  c.beginPath();
  c.rect(0,0,width,height);
  c.clip();
  c.imageSmoothingEnabled=false;
  paintPose(c,sampleArt(art,trial,cell)?.pose,art.fit,width,height);
  c.restore();
}

let sprite;
function paintArt(c,art,key,trial,cell,guides,w,h){
  paintPose(c,art.tracks.get('background')?.[0],'cover',w,h);
  if(key!=='spritegrid'){
    paintPose(c,sampleArt(art,trial,cell)?.pose,art.fit,w,h);
    return;
  }
  const s=trial.settings;
  const {u,sx,sy}=spriteFrame(s,w,h);
  sprite??=document.createElement('canvas');
  sprite.width=s.width;
  sprite.height=s.height;
  paintSprite(sprite.getContext('2d'),art,trial,cell,0);
  c.imageSmoothingEnabled=false;
  c.drawImage(sprite,sx,sy,s.width*u,s.height*u);
  if(!guides)return;
  c.lineWidth=2;
  c.strokeStyle='#f9b945';
  c.strokeRect(sx,sy,s.width*u,s.height*u);
  c.fillStyle='#f9b945';
  c.fillRect(w/2-12,h/2-1,24,2);
  c.fillRect(w/2-1,h/2-12,2,24);
}

export function spriteStrip(canvas,trial,art){
  const {settings:s,cells}=trial;
  canvas.width=s.width*cells.length;
  canvas.height=s.height;
  const c=canvas.getContext('2d');
  cells.forEach((cell,index)=>art?.tracks.size?paintSprite(c,art,trial,cell,index*s.width):courier(c,s,cell,index*s.width,0,1));
}

export function spriteMap({settings:s,cells}){
  return {image:'courier.png',fps:s.fps,total:s.total,unit:'pixel',origin:'top-left',
    pivot:{column:s.x,row:s.y,x:s.x+.5,y:s.y+.5},
    frames:cells.map(({start,end},i)=>({x:s.width*i,y:0,width:s.width,height:s.height,start,hold:end-start}))};
}

// All seven studies paint the same exposure in the editor and in a file.
// Export backgrounds, guides and type are independent of the source brief.
export function paint(canvas,key,trial,cell,guides=false,art){
  const s=trial.settings;
  const [w,h]=pictureSize(s.screen);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  const c=canvas.getContext('2d');
  c.save();
  c.clearRect(0,0,w,h);
  if(art?.tracks.size){
    paintArt(c,art,key,trial,cell,guides,w,h);
    c.restore();
    return;
  }
  c.lineCap='round';c.lineJoin='round';
  const phase=trial.phases[cell.phase],p=phase.name;
  const t=cell.count>1?cell.index/(cell.count-1):1;
  const scale=Math.min(w/484,h/540),left=-w/(2*scale),top=-h/(2*scale);
  function fill(color,stroke,weight){
    if(color){c.fillStyle=color;c.fill();}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=weight;c.stroke();}
  }
  function oval(x,y,rx,ry,color,stroke,weight=4,angle=0){
    c.beginPath();c.ellipse(x,y,rx,ry,angle,0,tau);fill(color,stroke,weight);
  }
  function line(x,y,a,b,width,color){
    c.beginPath();c.moveTo(x,y);c.lineTo(a,b);fill(null,color,width);
  }
  function box(x,y,width,height,color,radius=0,stroke,weight=4){
    c.beginPath();c.roundRect(x,y,width,height,radius);fill(color,stroke,weight);
  }
  function path(d,color,stroke,weight=4){
    const shape=new Path2D(d);
    if(color){c.fillStyle=color;c.fill(shape);}
    if(stroke){c.lineWidth=weight;c.strokeStyle=stroke;c.stroke(shape);}
  }
  function gradient(x,y,a,b,...colors){
    const g=c.createLinearGradient(x,y,a,b);
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));return g;
  }
  const studio=(light,dark)=>{
    box(left,top,-left*2,-top*2,gradient(0,top,0,190,dark,light));
    oval(70,-80,254,254,'#fff5d524');
    oval(70,-80,232,232,null,'#fff2d33d',2);
    for(let i=-4;i<=4;i++){
      const x=i*141+35;
      line(x,-120,x,170,2,'#fff9d821');
      oval(x,-120,4,4,'#fff9d87d');
    }
    box(left,164,-left*2,165-top,gradient(0,164,0,290,dark,ink));
    line(left,164,-left,164,4,'#ffefbeaa');
    oval(0,190,171,14,'#10142762');
  };
  const marker=(x,y,color=ivory)=>{
    if(!guides)return;
    oval(x,y,12,12,'#172038aa',color,2);
    line(x-18,y,x+18,y,1.8,color);line(x,y-18,x,y+18,1.8,color);
  };

  function title(){
    const dark=s.preset!=='paper';
    if(s.preset!=='glass'){
      box(0,0,w,h,dark?gradient(0,h,w,0,'#100d25','#183b51','#227674'):gradient(0,0,w,h,'#ffedc7','#f5b988'));
      const r=Math.min(w,h);
      oval(w*.76,h*.37,r*.25,r*.25,dark?'#56ffe01a':'#fff8dc55');
      for(let i=0;i<8;i++)oval(w*.76,h*.37,r*(.26+i*.038),r*(.26+i*.038),null,dark?'#8de5da36':'#67431231',1.25);
    }
    const x=w/2,y=h*({high:.29,center:.5,low:.71})[s.layout];
    const f=p==='Read'?1:p==='Entrance'?ease(cell.index/cell.count):ease(1-(cell.index+1)/cell.count);
    c.save();c.globalAlpha=f;c.translate(x,y+(1-f)*h*.09);c.textAlign='center';c.textBaseline='middle';
    const style='900 100px system-ui, sans-serif';
    c.font=style;
    const size=Math.min(h*.19,w*.17,100*w*.84/Math.max(1,c.measureText(s.text).width));
    c.font=style.replace('100px',size+'px');
    c.fillStyle=dark?'#fffbeb':'#292031';
    c.fillText(s.text,0,0,w*.86);
    c.restore();
    if(guides){
      c.save();c.setLineDash([5,6]);
      box(w*.06,h*.08,w*.88,h*.79,null,0,dark?'#ecffef99':'#33113088',1.5);
      c.restore();
    }
  }

  function cartoon(){
    studio('#ed8651','#805077');
    const press=cell.phase===0?ease(t):0;
    const accent=cell.phase===1?1.06-.14*t:0;
    const react=cell.phase===2?1:0;
    const settle=react*Math.sin(t*Math.PI)*(1-t);
    const squash=press*.29-accent*.33+settle*.22;
    const anchor=s.anchor;
    const chin=anchor==='chin',heel=anchor==='heel';
    const faceHeight=92*(1-squash);
    const floor=197,counter=91;
    const x=chin?0:18*press-12*accent;
    const y=chin?counter-faceHeight:-19+press*32-accent*50+settle*33;
    if(!heel){
      box(left,counter, -left*2,200-top,'#662f46');
      box(left,counter,-left*2,19,gold,5,ink,4);
      line(left,counter+24,-left,counter+24,5,'#af4d49');
    }else{
      for(const sign of [-1,1]){
        line(sign*41,91,sign*61,floor-18,30,ink);
        box(sign*61-33,floor-30,68,30,ivory,12,ink,6);
      }
    }
    if(!chin){
      box(-76,26,151,heel?116:61,red,25,ink,7);
      box(-30,46,60,29,ivory,10,ink,4);
      oval(0,59,8,8,gold,ink);
    }
    const elbow=[-139,counter-21];
    const end=[x-64*(1+Math.max(-.28,squash*.8)),y+36*(1-squash)];
    if(!heel&&!chin){
      line(-54,64,...elbow,34,ink);
      line(...elbow,...end,32,ink);
      line(-54,64,...elbow,24,ivory);line(...elbow,...end,22,ivory);
      oval(...elbow,21,21,red,ink,5);
    }
    c.save();c.translate(x,y);c.scale(1+Math.max(-.28,squash*.8),1-squash);
    for(const sign of [-1,1]){
      oval(sign*83,-55,35,39,gold,ink,7);
      oval(sign*84,-55,19,21,'#bc4c42');
    }
    oval(0,0,103,92,gold,ink,7);
    oval(0,19,86,60,ivory);
    for(const sign of [-1,1]){
      const ry=Math.max(6,31+accent*13+react*8-press*28);
      oval(sign*32,-10,24,ry,'white',ink,5);
      oval(sign*29+5,-9-7*react,6,Math.min(ry*.8,12-4*react),ink);
      line(sign*14,-52-react*14-accent*16,sign*48,-55+press*15-accent*3,7,ink);
    }
    oval(0,21,13,9,ink);
    if(accent||react)oval(0,48,13+accent*7,14+accent*4,ink);
    else path('M-23 43 Q0 60 23 43',null,ink,5);
    c.restore();
    if(!heel&&!chin){
      oval(end[0]-9,end[1],19,17,ivory,ink,5);
      line(end[0]-16,end[1]-15,end[0]-14,end[1]-6,3,ink);
      line(end[0]-5,end[1]-16,end[0]-3,end[1]-6,3,ink);
    }
    if(heel)marker(-61,floor);
    else if(chin)marker(0,counter);
    else marker(elbow[0],counter);
    if(accent)for(const sign of [-1,1]){
      line(sign*139,-137,sign*176,-171,8,ivory);
      line(sign*152,-102,sign*198,-111,7,ivory);
    }
  }

  function anime(){
    box(left,top,-left*2,-top*2,gradient(0,-230,0,220,'#303567','#d78a7a','#f8ce92'));
    oval(142,-115,83,83,'#ffe7a6');
    for(let i=-11;i<12;i++){
      const x=i*55,h=65+(i*i*11)%155;
      box(x,h-40,56,180-top,'#35375595');
      for(let j=0;j<4;j++)box(x+13+j*10,h-12,5,9,'#ffe7a6');
    }
    for(const x of [-206,238])line(x,top,x,-top,19,'#232a46');
    line(left,146,-left,146,22,'#242941');
    if(s.side==='left')c.scale(-1,1);
    path('M-128 -111 Q-97 -224 36 -190 Q130 -170 110 -42 Q88 32 112 156 L-180 167 Q-127 63 -128 -111Z','#161a34');
    path('M-31 36 L-19 102 L56 116 L57 42Z','#b75c54');
    path('M-78 -119 Q-22 -207 89 -119 L101 -42 L120 3 L101 13 L90 50 Q72 82 34 70 L-61 26Z','#fac3a0','#31253f',4);
    path('M-77 -101 Q-15 -191 73 -136 L5 -66 L-7 13 L43 67 L-72 47Z','#cc776b');
    path('M-91 32 Q-38 144 39 25 L37 -31 Q-1 50 -49 -27Z','#292240');
    path('M-147 -46 Q-168 -170 -53 -195 Q58 -234 119 -108 L20 -139 L66 -79 L-22 -123 L-71 19 L-111 53Z','#24213f');
    path('M-124 -112 Q-56 -225 53 -170 L-4 -164 L18 -147 Q-72 -177 -124 -112Z','#6e4a6c');
    path('M87 -96 L111 -79 L117 -110 L36 -161Z','#ffb57f');
    path('M18 -26 Q51 -59 85 -38 Q70 -3 40 -8Z',ivory);
    const eye=cell.phase?65:45;
    oval(eye,-27,13,17,'#195060');
    oval(eye,-30,8,13,ink);
    oval(eye+4,-33,4,4,'#fff');
    path('M9 -43 Q47 -61 87 -39 Q48 -48 19 -25Z',ink);
    path('M16 -71 Q48 -82 83 -66',null,ink,5);
    line(66,27,87,25,3,'#833f4c');
    path('M-150 103 Q-30 45 102 108 L162 291 L-196 291Z',ink);
    path('M-73 111 L41 131 L-46 159 L29 260 L-57 276Z','#475773');
    const count=s.drawings-3;
    const i=cell.phase===0?0:cell.phase===1?cell.index:count-1;
    const b=count===1?0:i/(count-1);
    const tip=96-132*b,knee=75+Math.sin(b*5)*41;
    path(`M-19 81 Q-120 ${knee} -165 ${tip} T-316 ${tip+43} L-307 ${tip+110} Q-204 ${tip+31} -135 ${tip+56} Q-85 142 -10 113Z`,red,ink,4);
    path('M-110 56 Q-16 107 102 68 L104 116 Q-2 160 -124 97Z',red,ink,5);
    path('M-108 84 Q-5 135 102 92 L103 107 Q-5 152 -112 98Z','#9a3046');
  }

  function feature(){
    studio('#94ceb7','#2b526b');
    const side=s.side==='left'?-1:1;
    const gaze=cell.phase?1:ease(t);
    const shift=cell.phase===0?0:cell.phase===1?ease(t):1;
    const drop=cell.phase===1?Math.sin(t*Math.PI):0;
    const settle=cell.phase===2?Math.sin(t*Math.PI*2)*(1-t):0;
    const center=[side*(shift*57-8),46+drop*23+settle*10,24+shift*12];
    // World-space ball joints, two-link legs with fixed ground contacts
    // and a perspective camera. A blocking proxy has no skin or final rig.
    const project=([x,y,z])=>{
      const k=770/(792-z);return [x*k,(y+z*.135)*k,k];
    };
    function bead(point,r,bright,dark){
      const [x,y,k]=project(point);
      const g=c.createRadialGradient(x-.36*r*k,y-.53*r*k,.03*r*k,x,y,r*k);
      g.addColorStop(0,bright);g.addColorStop(.7,dark);g.addColorStop(1,ink);
      oval(x,y,r*k,r*k,g);
    }
    function bone(from,to,r,color){
      const [x,y]=project(from),[a,b]=project(to);
      line(x,y,a,b,r+6,ink);line(x,y,a,b,r,color);line(x-4,y-1,a-4,b-1,3,'#fff3');
    }
    for(const sign of [-1,1]){
      const hip=[center[0]+sign*31,center[1]+2,center[2]];
      const ankle=[sign*63,177,sign*14];
      const [dx,dy,dz]=ankle.map((v,i)=>v-hip[i]);
      const d=Math.hypot(dx,dy,dz);
      const bend=Math.sqrt(94*94-d*d/4);
      const length=Math.hypot(dy,dz);
      const knee=[(ankle[0]+hip[0])/2,(ankle[1]+hip[1])/2-bend*dz/length,(ankle[2]+hip[2])/2+bend*dy/length];
      bone(hip,knee,28,'#376383');bone(knee,ankle,24,'#294167');
      bead(knee,19,ivory,'#358796');bead(ankle,26,ivory,'#348c9e');
      if(sign===side){const [a,b]=project(ankle);marker(a,b+26);}
    }
    const chest=[center[0]-side*settle*9,center[1]-52+settle*6,center[2]+10];
    bead(center,55,'#ffe3ae','#cb5538');
    bead(chest,69,'#fff8e0','#dd773d');
    const face=[chest[0]+side*(6*gaze-12*settle),chest[1]-111+settle*9,chest[2]+4];
    bead(face,73,'#ffffee','#53aebb');
    const turn=side*(shift*.42-.16);
    for(const sign of [-1,1]){
      const angle=turn+sign*.39;
      const eye=[face[0]+Math.sin(angle)*60,face[1]-8,face[2]+Math.cos(angle)*60];
      bead(eye,19,'#fff','#fff3dc');
      bead([eye[0]+side*(gaze*12-5),eye[1]-3,eye[2]+15],9,'#425978','#101c39');
      const shoulder=[chest[0]+sign*56,chest[1]-8,chest[2]];
      const elbow=[shoulder[0]+sign*(34-19*shift),shoulder[1]+54,shoulder[2]+22];
      const hand=[elbow[0]-sign*(39+shift*14),elbow[1]-(23+shift*15),elbow[2]+42-11*shift];
      bone(shoulder,elbow,23,'#33778d');bone(elbow,hand,20,'#26596c');
      bead(elbow,17,ivory,'#426392');bead(hand,21,ivory,'#4399a4');
    }
  }

  function puppet(){
    studio('#f8c379','#9d6653');
    const index=cell.phase;
    const distance=phase.mm;
    const x=-128+256*distance/s.travel,y=93+7*Math.cos(index*Math.PI);
    for(let i=0;i<=10;i++)line(-128+i*25.6,202,-128+i*25.6,i%5?211:222,3,ivory);
    for(let i=0;i<4;i++){
      const off=(i-1.5)*29,tip=x+off+13*Math.sin(index*Math.PI*.8+i*3);
      line(x+off,y+13,tip,176,10,ink);oval(tip,178,15,7,ink);
    }
    oval(x-11,y,73,59,gradient(x-50,y-55,x+35,y+50,'#fb994d',red,'#682638'),ink,5);
    for(const [a,b] of [[-59,-3],[-17,-29],[10,18]])oval(x+a,y+b,10,12,ink);
    line(x+31,y-18,x+60,y-77,5,ink);oval(x+60,y-77,9,9,ink);
    oval(x+47,y-7,35,39,ink);
    if(index>=s.replaceAt-1)oval(x+61,y-22,13,16,ivory);
    else line(x+49,y-22,x+68,y-22,5,ivory);
    if(index>=s.replaceAt-1)oval(x+66,y-21,5,8,ink);
    marker(x,202);
  }

  function paper(){
    studio('#588fb0','#2f3459');
    const cross=cell.phase===0?t:cell.phase===1?1+.5*Math.sin(t*Math.PI):1-t;
    const lead=s.front==='right'?1:-1;
    const front=cell.phase===1?lead:-lead;
    box(-84,-42,168,202,'#4c7187',36,ink,5);
    line(0,-5,0,146,3,'#e3ae63');
    oval(0,-103,76,77,'#f2a778',ink,5);
    path('M-85 -91 Q-91 -204 0 -204 Q87 -204 85 -88 L28 -118 L-9 -105 L-49 -133 Z',ink);
    for(const sign of [-1,1])oval(sign*30+lead*(cross*11-6),-88,6,9,ink);
    const hand=sign=>[sign*(91-91*cross),63+sign*7*(1-cross)-22*cross];
    const hold=cell.phase===0?-lead:lead;
    const [x,y]=hand(hold);
    const knot=[x,y];
    const kiteX=136+6*Math.sin(cross*2);
    line(knot[0],knot[1],kiteX,-136,2,ivory);
    c.save();c.translate(kiteX,-165);c.rotate(.19*cross);
    path('M0 -48 L40 0 L0 59 L-40 0Z',red,ink,4);
    path('M0 -48 L40 0 L0 59Z',gold);line(0,-48,0,58,2,ink);c.restore();
    for(const sign of [-front,front]){
      const [hx,hy]=hand(sign);
      const shoulder=[sign*78,2];
      const elbow=[sign*(136-42*cross),73+36*cross];
      const color=sign===1?mint:gold;
      for(const [a,b] of [[shoulder,elbow],[elbow,[hx,hy]]]){
        line(...a,...b,47,ink);line(...a,...b,38,color);
      }
      oval(...elbow,15,15,'#433257',ivory,2);
      oval(hx,hy,24,19,'#f3ac80',ink,5);
      marker(...elbow);
    }
    oval(...knot,8,8,red,ivory,3);
  }

  function pixel(){
    const {u,sx,sy}=spriteFrame(s,w,h);
    if(guides){
      box(0,0,w,h,'#0c1625');
      for(let row=0;row<s.height;row++)for(let col=0;col<s.width;col++){
        const x=sx+col*u,y=sy+row*u;
        box(x,y,u,u,(row+col)%2?'#304462':'#394e6c');
      }
    }
    courier(c,s,cell,sx,sy,u);
    if(guides)marker(w/2,h/2,gold);
  }
  try{
    if(key==='titlemove')title();
    else if(key==='spritegrid')pixel();
    else{
      c.translate(w/2,h/2);c.scale(scale,scale);
      ({toonacting:cartoon,animecut:anime,featurepose:feature,claytake:puppet,paperjoint:paper})[key]();
    }
  }finally{c.restore();}
}
