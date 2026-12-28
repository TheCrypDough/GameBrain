import {center,columns,height,yawFor} from './track.mjs';
import {aim,hz,accuracy,wrap,beaconAt} from './physics.mjs';
import {skies} from './palette.mjs';

const circle=Math.PI*2,ink='#05142a',white='#f4fffe',amber='#ffb045',green='#55ffca';
function disk(c,x,y,r,color){
  c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,circle);c.fill();
}
function path(c,color,...points){
  c.fillStyle=color;c.beginPath();
  for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
  c.closePath();c.fill();
}
function box(c,x,y,w,h,color,r=3){
  c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
}
function text(c,x,y,value,size=16,color=white,align='left'){
  c.font='700 '+size+'px system-ui';c.textAlign=align;c.textBaseline='middle';
  c.fillStyle=color;c.fillText(value,x,y);
}
function arrow(c,x,y,size,yaw){
  c.save();c.translate(x,y);c.rotate(yaw);c.scale(size,size);
  path(c,ink,1.33,0,-1,-1,-.61,0,-1,1);
  path(c,white,1,0,-.75,-.7,-.45,0,-.75,.7);c.restore();
}
function plan(c,w,p,small=false,run=null){
  const scale=small?8:40;
  c.fillStyle=small?ink+'d6':p.base;c.fillRect(0,0,scale*columns,scale*height);
  for(let y=0;y<height;y++)for(let x=0;x<columns;x++){
    const u=x*scale,v=y*scale,kind=w.map[y][x];
    if(!small){
      const alternate=(x+y)%3===0;
      c.fillStyle=alternate?p.deck:p.floor;c.fillRect(u,v,scale,scale);
      c.fillStyle=p.base+'77';c.fillRect(u+4,v+3,3,3);c.fillRect(u+33,v+3,3,3);
    }
    if(kind==='#'||kind==='='){
      c.fillStyle=kind==='#'?(small?'#acceeb':p.paint):small?'#4b7790':p.rim;
      c.fillRect(u+1,v+1,scale-1,scale-1);
      if(small)continue;
      c.fillStyle=p.dark;c.fillRect(u+1,v+33,39,7);
      c.fillStyle=p.stripe;c.fillRect(u+1,v+28,39,5);
      c.fillStyle=kind==='#'?p.dark:p.edge;
      c.fillRect(u+10,v+14,20,5);
      if(kind==='=')c.fillRect(u+10,v+6,20,4);
    }
  }
  for(const b of w.beacons){
    if(run?.lit.has(b.k))continue;
    const x=b.x*scale,y=b.y*scale;
    if(small){disk(c,x,y,3.2,amber);continue;}
    disk(c,x,y,16,ink);disk(c,x,y,13,p.flash);disk(c,x,y,10,white);
    disk(c,x,y,7,p.flash);disk(c,x,y,3,white);
  }
  const g=center(w.gate);
  if(small)box(c,g.x*scale-4,g.y*scale-4,8,8,green,1);
  else{
    box(c,g.x*40-17,g.y*40-17,34,34,ink);
    box(c,g.x*40-14,g.y*40-14,28,28,green);
    text(c,g.x*40,g.y*40,'↗',22,ink,'center');
  }
}

function cone(c,world,at,yaw,fov){
  // Clip the starting camera guide to full-height walls at eye level.
  const spread=Math.atan(960/560*Math.tan(fov*Math.PI/360));
  c.beginPath();c.moveTo(at.x*40,at.y*40);
  for(let i=0;i<=112;i++){
    const angle=yaw-spread+2*spread*i/112;
    let x=at.x,y=at.y;
    for(let n=0;n<260;n++){
      x+=Math.cos(angle)*.05;y+=Math.sin(angle)*.05;
      if(x<0||x>=columns||y<0||y>=height||world.map[Math.floor(y)][Math.floor(x)]==='#')break;
    }
    c.lineTo(x*40,y*40);
  }
  c.closePath();c.fillStyle='#b7f7ff35';c.fill();c.lineWidth=2;c.strokeStyle='#ecffff90';c.stroke();
}
export function paint(canvas,d,w,camera,{cursor,grid,arcOn}){
  const c=canvas.getContext('2d'),p=skies[d.theme],at=center(d.start),yaw=yawFor(d.heading);
  plan(c,w,p);
  if(arcOn)cone(c,w,at,yaw,d.fov);
  if(grid){
    c.fillStyle='#05142a40';
    for(let i=1;i<columns;i++)c.fillRect(i*40,0,1,560);
    for(let i=1;i<height;i++)c.fillRect(0,i*40,960,1);
  }
  const x=at.x*40,y=at.y*40;
  disk(c,x,y,19,ink);arrow(c,x,y,16,yaw);
  const top=y>45?y-37:y+37;
  box(c,Math.max(0,Math.min(892,x-34)),top-13,68,26,white);
  text(c,Math.max(34,Math.min(926,x)),top,'Start',15,ink,'center');
  c.lineWidth=2;c.strokeStyle=white;c.strokeRect(cursor.x*40+2,cursor.y*40+2,36,36);
}

function scope(c,r){
  const ready=r.cool===0,locked=aim(r)!=null;
  const x=480,y=280;
  const highlight=locked?green:white;
  c.save();c.translate(x,y);c.lineCap='round';
  for(const back of [true,false]){
    c.lineWidth=back?5:2;c.strokeStyle=back?ink:highlight;
    c.beginPath();
    if(r.data.reticle==='Circle')c.arc(0,0,12,0,circle);
    else for(let i=0;i<4;i++){
      if(r.data.reticle==='Cross'){c.moveTo(0,-7);c.lineTo(0,-17);}
      else{c.moveTo(-14,-7);c.lineTo(-14,-14);c.lineTo(-7,-14);}
      c.rotate(Math.PI/2);
    }
    c.stroke();
  }
  if(!ready){
    c.beginPath();c.arc(0,0,22,-Math.PI/2,circle*(1-r.cool/(hz*r.data.recharge))-Math.PI/2);
    c.lineWidth=5;c.strokeStyle=ink;c.stroke();c.lineWidth=3;c.strokeStyle=amber;c.stroke();
  }
  disk(c,0,0,4,ink);disk(c,0,0,2.5,locked?green:white);
  if(r.flash||locked){
    const caption=r.flash?r.signal:ready?'Pulse':'Charging';
    box(c,-45,29,90,29,ink+'e8',7);
    text(c,0,44,caption,17,r.signal==='Hit'&&r.flash||locked?green:white,'center');
  }
  c.restore();
}
function instrument(c,r,p,still){
  const sway=!still&&r.data.comfort==='Bob';
  const recoil=sway?r.flash:0;
  c.save();
  c.translate(690+(sway?Math.sin(r.walked*5)*7*r.moving:0),512+recoil+(sway?Math.cos(r.walked*10)*4*r.moving:0));
  path(c,p.dark,-71,-81,-46,-111,-8,-122,38,-97,168,45,63,102,-33,22);
  path(c,p.stripe,-57,-70,-31,-101,0,-111,45,-89,105,-22,-1,17);
  path(c,p.paint,-65,-68,-38,-95,-2,-104,40,-84,120,-6,6,49,-59,4);
  path(c,p.rim,-65,-68,-11,-38,6,49,-59,4);
  path(c,p.dark,-42,-75,-19,-92,4,-95,52,-69,72,-45,4,-28);
  path(c,p.core,-33,-72,-10,-89,3,-90,40,-69,49,-55,4,-41);
  path(c,r.cool?amber:p.lit,-21,-70,-7,-83,4,-84,34,-65,38,-58,5,-49);
  path(c,p.dark,-12,-14,22,-39,81,-55,151,0,234,96,-2,98);
  path(c,p.stripe,-4,0,31,-28,78,-43,149,14,192,82,20,85);
  path(c,p.paint,3,13,33,-17,77,-31,112,-8,162,59,24,72);
  disk(c,58,19,32,p.dark);disk(c,58,19,25,p.base);
  c.lineWidth=5;c.strokeStyle=r.cool?amber:p.lit;c.beginPath();
  c.arc(58,19,20,-Math.PI/2,circle*(1-r.cool/(hz*r.data.recharge))-Math.PI/2);c.stroke();
  text(c,58,20,r.cool?'…':'✧',20,white,'center');
  if(r.flash>8){
    c.globalAlpha=.35;
    path(c,p.lit,-46,-111,-12,-123,-209,-227);
  }
  c.restore();
}
function cue(c,r){
  let target=center(r.world.gate),nearest=Infinity;
  for(const beacon of r.world.beacons){
    if(r.lit.has(beacon.k))continue;
    const pos=beaconAt(r,beacon),d=Math.hypot(pos.x-r.x,pos.y-r.y);
    if(d<nearest){nearest=d;target=pos;}
  }
  const angle=wrap(Math.atan2(target.y-r.y,target.x-r.x)-r.yaw);
  const word=nearest===Infinity?'Exit':'Nearest';
  const sign=Math.abs(angle)<.14?'↑':Math.abs(angle)>2.7?'↓':angle<0?'←':'→';
  box(c,390,17,180,37,ink+'d8',16);
  text(c,480,36,word+'  '+sign,18,white,'center');
}
export function overlay(c,r,still){
  const p=skies[r.data.theme];
  c.clearRect(0,0,960,560);
  box(c,16,16,186,63,ink+'df',9);
  const finished=r.lit.size===r.world.total;
  text(c,31,37,finished?'Find the exit':r.lit.size+' / '+r.world.total+' lit',21,finished?green:white);
  text(c,31,63,r.cool?'Charging':'Ready',16,r.cool?amber:green);
  if(r.data.feedback==='Detailed'){
    c.save();c.translate(750,18);
    plan(c,r.world,p,true,r);
    arrow(c,r.x*8,r.y*8,8,r.yaw);
    c.restore();
    cue(c,r);
  }
  instrument(c,r,p,still);
  scope(c,r);
  if(r.won){
    box(c,0,0,960,560,'#040d1a99');
    box(c,230,198,500,165,ink+'f4',19);
    text(c,480,248,'Course complete',36,green,'center');
    text(c,480,312,(r.tick/hz).toFixed(2)+' s · '+r.shots+' pulses · '+accuracy(r)+'% accuracy',22,white,'center');
  }
}
