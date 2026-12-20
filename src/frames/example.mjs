import { defaults } from './spec.mjs';

export function examplePlan(){
  return {...defaults('sprites'),title:'Wick · Night courier',pivotY:76,expected:['idle','fly','dash','land'],
    states:['idle','fly','dash','land'].map((name,i)=>({
      name,first:i*4+1,last:i*4+4,speed:[4,9,11,7][i],loop:i<2
    }))};
}

// Original 64 px sprite. A moving wick, brass housing, enamel faceplate,
// scarf, paddles and landing feet share one pivot throughout the four takes.
export function exampleSheet(){
  const width=256,height=256,pixels=Buffer.alloc(width*height*4);
  const ink=0x0e1527,rim=0x293455,blue=0x26658a,sea=0x32c5c2,mint=0xb0fff0;
  const brass=0xd77e35,gold=0xffc961,flare=0xfff7aa,red=0xe54439;
  for(let cell=0;cell<16;cell++){
    const pose=Math.floor(cell/4),i=cell%4,bob=[0,1,0,-1][i];
    const left=i*64,top=pose*64;
    function point(x,y,c){
      x=Math.round(x);y=Math.round(y);
      if(x<0||x>=64||y<0||y>=64)return;
      const k=((top+y)*width+left+x)*4;
      pixels[k]=c>>>16;pixels[k+1]=(c>>>8)&255;pixels[k+2]=c&255;pixels[k+3]=255;
    }
    function oval(x,y,a,b,c){
      for(let j=-b;j<=b;j++)for(let k=-a;k<=a;k++)if(k*k*b*b+j*j*a*a<=a*a*b*b)point(x+k,y+j,c);
    }
    function stroke(x,y,u,v,r,c){
      const n=Math.max(1,Math.abs(x-u),Math.abs(y-v));
      for(let j=0;j<=n;j++)oval(x+(u-x)*j/n,y+(v-y)*j/n,r,r,c);
    }
    const dash=pose===2,land=pose===3;
    const x=34+(dash?[0,4,5,1][i]:0);
    const y=29+(land?[-6,1,4,1][i]:bob);
    const wing=pose===1?[9,0,-8,1][i]:dash?0:5+bob;
    const wind=dash?8:i;
    if(dash)for(let k=0;k<3;k++)stroke(3+i+k,y-4+7*k,12+i*2,y-4+7*k,k===1?1:0,[sea,flare,gold][k]);
    for(let layer=0;layer<2;layer++){
      const r=layer?2:4,c=layer?red:ink;
      stroke(x-6,y+9,x-16,y+11+3*bob,r,c);
      stroke(x-16,y+11+3*bob,x-21-wind,y+6+2*bob,r,c);
    }
    stroke(x-21-wind,y+5+2*bob,x-16,y+10+3*bob,0,gold);
    for(const sign of [-1,1]){
      const footX=x+sign*6-(dash?6:0),footY=land?48:y+17+(pose===1?sign*bob:0);
      stroke(x+sign*4,y+10,footX,footY-2,2,ink);
      oval(footX,footY,4,2,ink);oval(footX+1,footY-1,2,1,brass);
    }
    oval(x,y+10,9,6,ink);oval(x,y+10,7,4,blue);
    stroke(x+1,y+11,x+3,y+11,1,gold);
    const tailX=x-2-bob*2;
    stroke(x+1,y-9,tailX,y-17,1,ink);
    oval(tailX,y-18,4,4,ink);oval(tailX,y-18,3,3,brass);oval(tailX+1,y-19,2,2,flare);
    oval(x,y,15,13,ink);oval(x,y-1,13,11,brass);oval(x+1,y-2,12,10,gold);
    oval(x+3,y,11,9,rim);oval(x+4,y,10,8,sea);oval(x+5,y+1,9,7,ink);
    stroke(x-7,y-8,x-3,y-10,1,flare);
    stroke(x+3,y-6,x+8,y-5,0,mint);
    for(const offset of [2,10]){
      if(i===2&&(land||!pose))stroke(x+offset-1,y+1,x+offset+1,y+1,0,mint);
      else{oval(x+offset,y+1,1,dash?1:2,mint);point(x+offset,y,0xffffff)}
    }
    oval(x+6,y+5,1,0,gold);
    oval(x-10,y+2,5,5,ink);oval(x-10,y+2,4,4,rim);
    stroke(x-10,y+3,x-18,y-wing,3,ink);stroke(x-10,y+3,x-18,y-wing,2,blue);
    stroke(x-11,y+2,x-18,y-wing-1,0,mint);
    oval(x-10,y+2,2,2,brass);point(x-10,y+1,flare);
    if(land&&i>=1&&i<=2)for(const sign of [-1,1]){
      stroke(x+9*sign,49,x+(11+i*3)*sign,49-i,1,sea);
      point(x+16*sign,44+i,flare);
    }
  }
  return {width,height,kind:'image',pixels};
}
