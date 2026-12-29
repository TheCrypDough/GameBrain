import {exposureSteps,drawingAt,joints} from './inbetweens.mjs';
import {together} from './duet.mjs';
import {freshPose,newClip,readClip} from './model.mjs';
import {surface,backdrop,palettes} from './study.mjs';
import {cast,actions,expressions} from './blocking.mjs';

// Ground height, compression, head lead, stride, gaze, then two arm
// rotations in degrees from the downward vertical. Positive looks right.
const keys={
  rest:    [  0, 0,  0,  0, .5, -25, 12,  24,  -4,'alert'],
  look:    [  0, 4,-13, -4,-1,  -39,  6,  15, -48,'alert'],
  listen:  [  0, 0, 12,  0,  1, -18, 20,  89, 149,'surprise'],
  bow:     [  0,15, 58, -6, .7,  40, 42, -14,  12,'blink'],
  crouch:  [  0,60, 37, 10, .8, -88,-40, -47,  20,'focus'],
  launch:  [ 17, 0, 30, 21,  1, -42,-64,  87, 128,'focus'],
  rise:    [ 86, 5, 17, 40, .8, -68,-43, 108, 138,'focus'],
  air:     [124,15,  0, 56, .5,-100,-66, 110, 135,'smile'],
  reach:   [  0, 0, 31, 22, .9, -52, -9, 102,  86,'focus'],
  catch:   [123, 9, 21, 44,  1,  69,131, 102, 132,'surprise'],
  fall:    [ 61,11,-13, 23, .4,-106,-74,  55,  10,'surprise'],
  land:    [  0,58,  8, 16, .5, -82,-37,  64,   4,'blink'],
  recover: [  0, 8,  4,  3, .6, -31,  4,  35,   2,'smile'],
  wave:    [  0, 0, -6,  7, .2, -26,  8,  84, 148,'smile'],
  step:    [ 10,17, 33,-84,  1, -64,-20,  62, 121,'focus'],
  cross:   [  0, 4, 25,-19,  1, -25, 45,   0,  69,'focus'],
  run:     [ 10,17, 33, 42,  1,  82,120, -62, -14,'focus'],
  stop:    [  0,28,-37, 34,  1, -40,-63,  60,  98,'surprise'],
  point:   [  0, 0, 11, 18,  1, -50, 69,  90,  90,'alert'],
  cheer:   [ 24, 6, -4, 14, .1,-107,-135,107, 132,'smile'],
  blink:   [  0, 3,  0,  0, .4, -23,  8,  19,  -2,'blink']
};
const radians=angle=>angle*Math.PI/180;
function elbow([x,y],arm,forearm){
  const a=radians(arm),b=radians(forearm);
  const u=x+Math.sin(a)*51,v=y+Math.cos(a)*51;
  return [x,y,u,v,u+Math.sin(b)*47,v+Math.cos(b)*47];
}
// Keep both feet locked when the body folds. The intersection of the two
// bone circles gives a forward knee through compression and recovery.
function leg(x,y,u,v){
  const dx=u-x,dy=v-y,len=Math.hypot(dx,dy)||1;
  const d=Math.sqrt(Math.max(0,69**2-len**2/4));
  return [x,y,x+dx/2+dy*d/len,y+dy/2-dx*d/len,u,v];
}
function stance(desk,row){
  const [height,fold,lean,stride,look,back,backHand,near,nearHand,mood]=joints(keys,row);
  const offset=row.x*(desk.width/2-180)/100;
  const foot=218-height-row.lift,hip=foot-149+fold,neck=hip-93+fold*.29+Math.abs(lean)*.36;
  return {height,fold,lean,stride,look,back,backHand,mood,offset,foot,hip,neck,
    arm:elbow([lean+23,neck+15],near,nearHand)};
}
function frame(desk,theme,kind,row,prop,flight){
  const [,outline,shadow,coat,gold,white,glow]=palettes[theme];
  const {action,flip,face,hold,note}=row;
  const {height,fold,lean,stride,look,back,backHand,mood,offset,foot,hip,neck,arm:forward}=stance(desk,row);
  const expression=face==='auto'?mood:face;
  const pose=freshPose(hold,note);
  const sx=u=>offset+(flip?-u:u);
  const layer=marks=>{
    const {oval,line,box}=desk.marks(marks);
    return {
      oval:(c,u,v,rx,ry)=>oval(c,sx(u),v,rx,ry),
      line:(c,w,...pts)=>line(c,w,...pts.map((u,i)=>i%2?u:sx(u))),
      box:(c,u,v,r,b)=>box(c,sx(u),v,sx(r),b)
    };
  };
  const p=layer(pose.paint),i=layer(pose.ink);
  const hx=lean+look*6,hy=neck-61+fold*.12;
  const bird=kind==='bird',cat=kind==='pip';
  const fur=bird?white:cat?gold:'#ffbd8a';
  const shade=bird?'#b8c9dc':cat?'#e88c51':'#d78472';
  const rim=(l,c,w,...ps)=>{l.line(outline,w+7,...ps);l.line(c,w,...ps);};
  p.oval(shadow,0,223,85-height*.34,8-height*.032);
  if(cat){
    rim(p,gold,21,-21,hip-15,-83,hip-4,-143,hip-59+lean,-107,hip-87+lean,-92,hip-72+lean);
    p.line(coat,23,-110,hip-27+lean*.4,-117,hip-37+lean*.49);
  }
  for(const side of [-1,1]){
    const front=side>0;
    const moving=height>0||action==='cross'||action==='stop';
    const fx=side*(24+(moving?stride:0));
    const fy=foot-16-(moving?Math.max(0,-side*stride)*(front?.73:1.23):0)-(action==='cross'&&front?42:0);
    const [u,v,kx,ky,tx,ty]=leg(side*15,hip,fx,fy);
    const w=bird?12:20;
    p.line(outline,w+8,u,v,kx,ky);
    p.line(outline,w+8,kx,ky,tx,ty);
    p.line(front?shadow:outline,w,u,v,kx,ky);
    p.line(front?fur:shade,w-1,kx,ky,tx,ty);
    p.line(gold,w+2,kx*.25+tx*.75,ky*.25+ty*.75,tx,ty);
    rim(p,front?coat:shadow,21,tx,ty-2,tx+7,ty+3,tx+24,ty+4);
    p.line(white,5,tx-8,ty+12,tx+31,ty+12);
  }
  const gust=lean+height*.6;
  rim(p,coat,24,lean,neck+5,-68,neck-17,-107,neck+28-gust*.7,-151,neck+16-gust*.7);
  p.line(gold,4,lean,neck,-68,neck-22,-107,neck+23-gust*.7,-151,neck+11-gust*.7);
  let hand;
  function arm(fg){
    const [u,v,ex,ey,ax,ay]=fg?forward:elbow([lean-23,neck+15],back,backHand);
    const color=fg?coat:shadow;
    if(fg)hand=[ax,ay];
    rim(p,fur,17,ex,ey,ax,ay);
    rim(p,color,29,u,v,ex,ey);
    p.line(gold,30,ex,ey,ex*.9+u*.1,ey*.9+v*.1);
    if(fg)rim(p,fur,7,ax,ay,ax+(action==='point'?24:0),ay-3);
    p.oval(outline,ax,ay,16,16);
    p.oval(fur,ax,ay-1,12,12);
    p.oval(white,ax-3,ay-6,5,2);
  }
  arm(false);
  rim(p,shadow,61,lean,neck+28,0,hip-12);
  p.line(coat,47,lean+6,neck+28,6,hip-14);
  p.line(gold,5,lean+10,neck+20,9,hip-12);
  p.line(outline,11,-28,hip,27,hip);
  p.line(gold,6,-26,hip-4,28,hip-4);
  p.line(outline,16,lean-30,neck+14,18,hip-9);
  p.line(white,7,lean-30,neck+14,18,hip-9);
  p.oval(outline,9,hip-19,11,11);
  p.oval(gold,9,hip-19,8,8);
  arm(true);
  rim(p,gold,17,lean-28,neck+2,lean-3,neck+24,lean+32,neck+5);

  const wide=cat?79:bird?56:68;
  const tall=bird?66:62;
  const faceX=hx+look*12;
  if(cat){
    for(const side of [-1,1]){
      const ear=hx+side*49;
      rim(i,gold,40,ear,hy-31,ear+side*13,hy-63,ear+side*12,hy-67);
      i.line(shade,17,ear,hy-35,ear+side*12,hy-64);
    }
  }
  if(bird){
    rim(i,coat,10,hx-11,hy-26,hx-67,hy-55,hx-73,hy-78);
    rim(i,gold,7,hx-17,hy-28,hx-77,hy-28,hx-91,hy-46);
  }
  i.oval(outline,hx,hy,wide+5,tall+5);
  i.oval(shade,hx,hy,wide,tall);
  i.oval(fur,hx+look*4,hy-3,wide-4,tall-3);
  if(!cat&&!bird){
    const drift=Math.min(70,Math.max(-30,lean+height*.23));
    i.oval(outline,hx-69,hy-26,29,34);
    i.line(outline,28,hx-68,hy-19,hx-107,hy-4-drift,hx-118,hy+25-drift);
    i.line(shadow,8,hx-72,hy-27,hx-105,hy-9-drift,hx-113,hy+18-drift);
    i.line(gold,11,hx-55,hy-42,hx-78,hy-14);
    i.line(outline,44,hx-44,hy+10,hx-54,hy-51,hx,hy-56,hx+35,hy-51,hx+54,hy-26);
    i.line(shadow,25,hx-52,hy-3,hx-54,hy-48,hx-7,hy-61,hx+30,hy-51);
    i.line(outline,23,hx-11,hy-40,hx-28,hy-20,hx-49,hy-18);
    i.line(outline,15,hx+9,hy-54,hx+21,hy-31,hx+48,hy-24);
    i.line(gold,6,hx-58,hy-29,hx-38,hy-21);
    i.line(gold,5,hx-59,hy-20,hx-42,hy-14);
    i.line(white,4,hx-34,hy-59,hx-12,hy-64);
    i.oval(outline,hx-53,hy+22,14,21);
    i.oval(fur,hx-53,hy+22,10,17);
    i.oval(glow,hx-54,hy+36,5,7);
  }
  const open=expression==='blink'?0:expression==='surprise'?1.2:expression==='focus'?.67:1;
  const dy=hy+7-(action==='catch'||action==='rise'?4:0);
  for(const side of [-1,1]){
    const xx=faceX+side*(bird?19:26);
    const brow=expression==='focus'?8:expression==='surprise'?-4:1;
    i.oval(outline,xx,dy,12,16*open+.4);
    i.oval(white,xx,dy+1,10,13*open+.3);
    i.oval(outline,xx+look*4,dy,7.8,13*open+.2);
    i.oval(cat?coat:shadow,xx+look*4,dy+3*open,6,8*open+.1);
    i.oval(white,xx+look*4-2,dy-5*open,3*open+.2,4*open+.1);
    i.line(outline,4,xx-side*11,dy-10*open,xx,dy-20*open,xx+side*15,dy-13*open);
    i.line(outline,4,xx-side*8,dy-18*open+brow,xx+side*9,dy-21*open);
    if(cat){
      i.line(outline,3,hx+side*47,hy+20,hx+side*92,hy+17);
      i.line(outline,3,hx+side*47,hy+25,hx+side*89,hy+35);
    }else if(!bird)i.oval('#ef7c6e',xx+side*4,hy+27,9,3);
  }
  const mouth=hy+35;
  if(bird){
    const tip=faceX+19+47*look;
    rim(i,gold,15,faceX,hy+25,tip,hy+28);
    i.line(outline,3,faceX,hy+28,tip,hy+(expression==='smile'?24:28));
  }else{
    if(cat)i.oval(outline,faceX,hy+23,7,4);
    const grin=expression==='smile';
    i.oval(outline,faceX,mouth+3,grin?11:6,expression==='surprise'?10:grin?6:1);
    i.line(outline,4,faceX-10,mouth-(grin?5:0),faceX,mouth+(grin?9:2),faceX+11,mouth-(grin?5:0));
    i.oval(grin?white:outline,faceX,mouth+1,grin?8:2,grin?2:.6);
  }
  if(prop!=='none'){
    // The prop stays on the ink layer so a creator can repaint it
    // independently of either arm. Attach to the forward hand.
    const [px,py]=hand;
    // Convert the free prop from stage space back to this drawing's local space.
    const dx=flight?(flight.x-offset)*(flip?-1:1):px+13,dy=flight?flight.y:py-11;
    if(prop==='letter'){
      i.box(outline,dx-29,dy-19,dx+29,dy+19);
      i.box(white,dx-25,dy-15,dx+25,dy+15);
      i.line(outline,3,dx-25,dy-15,dx,dy+12,dx+25,dy-15);
      i.oval(coat,dx,dy,6,6);
    }else{
      i.oval(outline,dx,dy,26,26);
      i.oval(glow,dx,dy,22,22);
      i.oval(white,dx-7,dy-10,9,5);
      i.line(white,4,dx+11,dy+10,dx+13,dy+7);
    }
  }
  return pose;
}

// All drawings use ordinary clip strokes and a fixed topology per actor,
// including closed eyes and resting hands. Matching poses can be tweened.
export function drawCast(source,scene,{actor,theme,scenery,prop='none',partner='none',motion='hold',ending='still'}){
  const paired=partner!=='none';
  if(paired&&!Object.hasOwn(cast,partner))throw new Error('Choose a second actor.');
  const {fps,poses}=scene;
  if(!['none','letter','orb'].includes(prop)||!Object.hasOwn(cast,actor)||!Object.hasOwn(palettes,theme)||!Array.isArray(poses)||!poses.length||poses.length>12)
    throw new Error('Choose an actor, colors and up to 12 poses.');
  const desk=surface(source.size);
  // Let the first catch intercept a falling prop. Time the approach by
  // exposures so a long anticipation hold is reflected in its arc.
  const catches=poses.findIndex(row=>row.action==='catch');
  let until=0,elapsed=0,arrive;
  if(!paired&&prop!=='none'&&catches>0){
    until=poses.slice(0,catches).reduce((n,p)=>n+p.hold,0);
    const row=poses[catches];
    const {offset,arm}=stance(desk,row);
    arrive={x:offset+(row.flip?-1:1)*(arm[4]+13),y:arm[5]-11};
  }
  for(const row of poses){
    if(!Object.hasOwn(actions,row.action)||!Object.hasOwn(expressions,row.face)||
      !Number.isInteger(row.x)||Math.abs(row.x)>100||!Number.isInteger(row.lift)||Math.abs(row.lift)>40||
      typeof row.flip!=='boolean')throw new Error('Check the position and direction of this pose.');
    if(paired&&!Object.hasOwn(actions,row.reaction))throw new Error('Choose a response for the partner.');
  }
  const first=source.poses[0];
  const empty=source.poses.length===1&&!first.note&&!first.ink.length&&!first.paint.length&&first.hold===2;
  if(!empty&&source.fps!==fps)throw new Error('Match the action’s frame rate or start a new action.');
  const insert=empty?0:source.poses.length;
  const {rows,indices,limited}=exposureSteps(poses,motion,insert,ending,fps);
  const ink=rows.map(sample=>{
    const row=drawingAt(poses,sample,paired),index=sample.key;
    if(paired)return together(desk,row,{actor,partner,theme,prop},{frame,stance});
    const t=until?elapsed/until:1;
    const flight=arrive&&index<catches?{x:arrive.x*t+(1-t)*desk.width*.26,
      y:-desk.height*.42*(1-t*t)+arrive.y*t*t}:null;
    elapsed+=row.hold;
    return frame(desk,theme,actor,row,prop,flight);
  });
  const title=cast[actor].split(' · ')[0]+(paired?' and '+cast[partner].split(' · ')[0]:'');
  const name=source.name===newClip().name&&empty?title:source.name;
  return {clip:readClip({...source,name,fps,
    back:scenery&&empty&&!source.back.length?backdrop(desk,theme):source.back,
    poses:empty?ink:[...source.poses,...ink]}),insert,indices,limited,
    playback:{fps,poses:rows}};
}
