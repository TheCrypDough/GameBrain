import { exampleSheet } from './example.mjs';
import { png } from './pixels.mjs';

// Four short, simultaneous shots, using the same sprite cells as the game kit.
// Each shot has a separate lens, palette and action on one 24 fps clock.
const wick=exampleSheet();
const night=[
  [0x101737,0x5c678b,0xfbd2a6,0x414473,0x252748,0x14182d,0xffd57e],
  [0x121836,0x288095,0xffc588,0x236076,0x1c3a5c,0x12233e,0xffe1ab],
  [0x331f59,0xbf5c79,0xfba866,0x944367,0x5c345d,0x2c234c,0xffe09c],
  [0x163451,0x5ca5a8,0xffe2ad,0x438193,0x285564,0x162942,0xffcb66]
];
const rnd=n=>{const v=Math.sin(n*17.69+12)*8321.13;return v-Math.floor(v)};
const lerp=(x,y,t)=>Math.round(x*(1-t)+y*t);
const mix=(a,b,t)=>lerp(a>>16,b>>16,t)<<16|lerp((a>>8)&255,(b>>8)&255,t)<<8|lerp(a&255,b&255,t);
function draw(bytes,shot,frame){
  const ox=(shot%2)*320,oy=Math.floor(shot/2)*180;
  const time=frame/24,t=frame/71;
  const [sky,haze,edge,far,near,ground,lamp]=night[shot];
  function rect(x,y,w,h,c){
    const l=Math.max(0,Math.round(x)),r=Math.min(320,Math.round(x+w));
    const top=Math.max(0,Math.round(y)),end=Math.min(180,Math.round(y+h));
    for(let j=top;j<end;j++){
      let at=((j+oy)*640+ox+l)*4;
      for(let i=l;i<r;i++){
        bytes[at++]=c>>16;bytes[at++]=c>>8&255;bytes[at++]=c&255;bytes[at++]=255;
      }
    }
  }
  function disc(x,y,r,c){
    for(let i=-r;i<=r;i++){
      const radius=Math.round(Math.sqrt(r*r-i*i));
      rect(x-radius,y+i,radius*2+1,1,c);
    }
  }
  for(let y=0;y<180;y++)rect(0,y,320,1,y<89?mix(sky,haze,y/89):mix(haze,edge,Math.min(1,(y-89)/55)));
  for(let i=0;i<110;i++){
    const x=Math.round(rnd(i+57)*320),y=Math.round(rnd(i)*92);
    rect(x,y,i%13===0?2:1,1,mix(haze,0xfff8da,.45+.4*Math.sin(i+time*3)));
  }
  const speed=[3,90,182,10][shot],moonX=[220,95,210,55][shot]-speed*time*.02;
  const moonY=[44,58,73,42][shot],radius=[23,34,40,18][shot];
  disc(moonX,moonY,radius+3,mix(haze,edge,.28));
  disc(moonX,moonY,radius,0xffecc3);
  disc(moonX-3,moonY+7,Math.floor(radius*.19),0xffdfaf);
  disc(moonX+9,moonY-3,Math.floor(radius*.12),0xffdfaf);
  for(let i=0;i<14;i++){
    const x=(rnd(i)*480+900-time*(5+speed*.18))%450-90;
    const y=53+Math.floor(rnd(i+101)*56),color=mix(haze,edge,.48);
    rect(x,y,30+rnd(i+22)*40,1,color);
    rect(x+8,y-2,20+rnd(i+22)*15,2,color);
  }
  function skyline(layer,color,block,level){
    const shift=frame*layer*speed/24;
    const first=Math.floor(shift/block)-1;
    for(let i=first;i<first+Math.ceil(320/block)+3;i++){
      const x=i*block-shift,y=level-Math.floor(rnd(i+layer*52+shot)*38),w=block-1;
      rect(x,y,w,180-y,color);
      rect(x+4,y-5,w*.32,5,color);
      if(i%4===0){
        rect(x+3,y-12,2,12,color);
        rect(x+3,y-13,2,1,lamp);
      }
      for(let wy=y+5;wy<176;wy+=8)for(let wx=3;wx<w-2;wx+=6){
        if(rnd(7*i+wy+wx*23)>.54)rect(x+wx,wy,2,3,mix(color,lamp,.26+.37*rnd(wy+3)));
      }
    }
  }
  skyline(.19,far,16,132);
  skyline(.44,near,26,157);
  const tower=(x,y)=>{
    rect(x-17,y+26,34,120,ground);rect(x-13,y+34,3,65,near);
    rect(x-21,y+23,42,5,ground);rect(x-20,y+23,40,1,edge);
    rect(x-14,y+4,28,19,ground);
    for(const dx of [-11,-3,5])rect(x+dx,y+7,6,15,lamp);
    for(let k=0;k<17;k++)rect(x-k,y-11+k,k*2+1,1,ground);
    rect(x-1,y-24,2,18,ground);disc(x,y-23,2,lamp);
    for(let k=0;k<2;k++)rect(x+3,y+40+k*17,4,8,edge);
  };
  if(shot===0)tower(256-t*6,77);
  if(shot===1)tower(301-time*65,62);
  if(shot===2)tower(395-time*125,68);
  if(shot===3)tower(113-t*4,69);
  if(shot===0||shot===3){
    const x=shot===0?0:125,top=shot===0?148:145;
    rect(x,top,185,44,ground);rect(x,top,185,3,lamp);rect(x+4,top+4,177,4,near);
    for(let k=0;k<10;k++)rect(x+k*19+6,top+11,6,30,near);
    rect(x+153,top-31,5,31,ground);rect(x+139,top-35,30,15,ground);
    rect(x+141,top-33,26,11,shot===3&&t>.61?lamp:far);rect(x+144,top-29,19,3,ground);
    if(shot===3&&t>.61)for(let j=0;j<6;j++){
      const angle=j*Math.PI/3,d=8+(t-.61)*50;
      rect(x+154+Math.cos(angle)*d,top-27+Math.sin(angle)*d,3,2,lamp);
    }
  }
  let pose,i,x,y;
  if(shot===0){
    pose=t<.55?0:1;i=Math.floor(time*(pose?8:4))%4;
    x=85+Math.max(0,t-.55)**2*550;y=110-Math.max(0,t-.55)**2*360;
  }else if(shot===1){
    pose=1;i=Math.floor(time*9)%4;x=77+86*t;y=76+Math.sin(time*3)*9;
  }else if(shot===2){
    pose=t<.23?1:2;i=Math.floor(time*11)%4;x=38+250*t*t;y=73-16*t;
    if(t>.23)for(let k=0;k<16;k++)rect(x-42-rnd(k+frame)*140,y-15+30*rnd(k),12+18*rnd(k+5),1,k%2?lamp:haze);
  }else{
    pose=t<.45?1:t<.62?3:0;i=pose===3?Math.min(3,Math.floor((t-.45)*24)):Math.floor(time*6)%4;
    x=32+174*Math.min(1,t/.45);y=113-55*Math.max(0,1-t/.45);
  }
  const size=shot===0||shot===2?2:1.5;
  for(let yy=0;yy<64;yy++)for(let xx=0;xx<64;xx++){
    const p=((yy+64*pose)*wick.width+xx+64*i)*4;
    if(!wick.pixels[p+3])continue;
    rect(x+(xx-32)*size,y+(yy-30)*size,size,size,wick.pixels[p]<<16|wick.pixels[p+1]<<8|wick.pixels[p+2]);
  }
  if(shot===1||shot===2){
    const scroll=(time*speed*1.8)%640;
    for(let i=0;i<4;i++){
      const x=240*i-scroll;
      rect(x,154,85,32,ground);rect(x+22,132,13,44,ground);
      rect(x+16,129,25,5,ground);rect(x+16,129,25,1,haze);
    }
  }
}

export function shortFrame(frame){
  const pixels=Buffer.alloc(640*360*4);
  for(let s=0;s<4;s++)draw(pixels,s,frame);
  return png({width:640,height:360},pixels);
}
