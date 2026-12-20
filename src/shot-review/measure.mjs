import {maxShots} from './plan.mjs';

export const grid={width:64,height:36};
const {width:w,height:h}=grid;
export const frameSize=w*h*3;

function gap(data,left,right){
  const end=(left+1)*frameSize;
  let sum=0;
  for(let a=left*frameSize,b=right*frameSize;a<end;a++,b++)sum+=Math.abs(data[a]-data[b]);
  return sum/frameSize;
}

function pulses(data,count,fps){
  const rise=[0],levels=[];
  for(let k=0;k<count;k++){
    let y=0;
    for(let i=k*frameSize;i<(k+1)*frameSize;i+=3)y+=data[i]*.213+data[i+1]*.715+data[i+2]*.072;
    levels.push(y/(w*h));
    if(k)rise.push(gap(data,k-1,k));
  }
  const choices=[];
  for(let k=1;k<count;k++){
    const delta=rise[k];
    if(delta<21)continue;
    const around=rise.slice(Math.max(1,k-4),Math.min(count,k+5)).sort((a,b)=>a-b);
    const baseline=around[Math.floor((around.length-1)/2)];
    if(around.length>=3&&delta<baseline*2.6)continue;
    // The frame between a pair of matching pictures can be a flash.
    const flash=Math.max(6,delta*.32);
    if(k+1<count&&gap(data,k-1,k+1)<flash||k>=2&&gap(data,k-2,k)<flash)continue;
    choices.push({frame:k,join:'Hard cut',confidence:delta>55?'High':'Review',strength:delta});
  }
  const reach=Math.max(4,Math.round(fps*.5));
  for(let k=2;k<count-2;k++){
    if(levels[k]>18||levels[k]>levels[k-1]||levels[k]>levels[k+1])continue;
    const left=levels.slice(Math.max(0,k-reach),k),right=levels.slice(k+1,k+1+reach);
    const depth=Math.min(Math.max(...left),Math.max(...right))-levels[k];
    if(depth<42)continue;
    const gradual=(a,b)=>{
      let changes=0,max=0;
      for(let f=a;f<b;f++){
        const d=Math.abs(levels[f+1]-levels[f]);
        if(d>=2)changes++;
        max=Math.max(max,d);
      }
      return changes>=3&&max<=depth*.55;
    };
    if(gradual(k-left.length,k)&&gradual(k,k+right.length)){
      choices.push({frame:k,join:'Dip to dark',confidence:'Review',strength:depth*.75});
      k+=reach-1;
    }
  }
  const ranked=[],distance=Math.max(3,Math.round(fps/8));
  for(const cue of choices.sort((a,b)=>b.strength-a.strength)){
    if(ranked.length>=maxShots)break;
    if(!ranked.some(c=>Math.abs(c.frame-cue.frame)<distance))ranked.push(cue);
  }
  return {limited:ranked.length>=maxShots,points:ranked.slice(0,maxShots-1).sort((a,b)=>a.frame-b.frame)};
}

function colors(data,start,end){
  const bins=new Map();
  let luma=0,saturation=0,samples=0;
  const count=Math.min(7,end-start);
  for(let k=0;k<count;k++){
    const index=start+Math.floor((k+.5)*(end-start)/count);
    for(let i=index*frameSize;i<(index+1)*frameSize;i+=3){
      const r=data[i],g=data[i+1],b=data[i+2];
      const key=((r>>5)<<6)+((g>>5)<<3)+(b>>5);
      if(!bins.has(key))bins.set(key,[0,0,0,0]);
      const bin=bins.get(key);
      bin[0]+=r;bin[1]+=g;bin[2]+=b;bin[3]++;
      samples++;
      luma+=r*.213+g*.715+b*.072;
      const peak=Math.max(r,g,b);
      if(peak)saturation+=(peak-Math.min(r,g,b))/peak;
    }
  }
  const selected=[];
  for(const bin of [...bins.values()].sort((a,b)=>b[3]-a[3])){
    const rgb=bin.slice(0,3).map(v=>Math.round(v/bin[3]));
    if(!selected.some(c=>Math.hypot(c[0]-rgb[0],c[1]-rgb[1],c[2]-rgb[2])<52))selected.push(rgb);
    if(selected.length===3)break;
  }
  const hex=c=>'#'+c.map(v=>v.toString(16).padStart(2,'0')).join('');
  return {palette:selected.map(hex),luma:Math.round(luma/samples),saturation:Math.round(100*saturation/samples)};
}

// Find a consistent displacement of picture detail. A subject, a pan and a
// moving backdrop can all produce the same displacement on this grid.
function displacement(data,first,second){
  const initial=first*frameSize,after=second*frameSize;
  let mean=0,square=0,n=0,base=0,min=Infinity,move;
  for(let v=-3;v<=3;v++)for(let u=-4;u<=4;u++){
    let sum=0;
    for(let y=4;y<h-4;y+=2)for(let x=5;x<w-5;x+=2){
      const p=(y*w+x)*3,q=p+(v*w+u)*3;
      const a=data[initial+p]+2*data[initial+p+1]+data[initial+p+2];
      const b=data[after+q]+2*data[after+q+1]+data[after+q+2];
      sum+=Math.abs(a-b);
      if(!v&&!u){mean+=a;square+=a*a;n++}
    }
    if(!v&&!u)base=sum;
    if(sum<min){min=sum;move=[u,v]}
  }
  if(square/n-(mean/n)**2<16*6**2)return 'Too little detail';
  if(base/(4*n)<2.2)return 'Mostly still';
  if(min>base*.63)return 'Mixed motion';
  const [u,v]=move;
  if(Math.abs(u)===Math.abs(v))return 'Mixed motion';
  return 'Image shifts '+(Math.abs(u)>Math.abs(v)?u<0?'left':'right':v<0?'up':'down');
}
function drift(data,start,end,fps){
  if(end-start<3)return 'Too brief';
  const stride=Math.min(end-start-1,Math.round(fps*.08),3);
  const pairs=Math.min(7,end-start-stride);
  const votes=new Map();
  for(let i=0;i<pairs;i++){
    const f=start+Math.floor((i+.5)*(end-start-stride)/pairs);
    const result=displacement(data,f,f+stride);
    votes.set(result,(votes.get(result)||0)+1);
  }
  const [winner,n]=[...votes].sort((a,b)=>b[1]-a[1])[0];
  return n>=pairs*.62?winner:'Mixed motion';
}

export function measure(data,{from,to,fps},marks=null){
  const total=to-from;
  if(data.length!==frameSize*total||total<1||total>fps*60)throw new Error('Incomplete analysis window.');
  const scan=marks===null?pulses(data,total,fps):null;
  const cuts=scan?scan.points.map(({frame,join,confidence})=>({from:from+frame,join,confidence,basis:'Estimate'})):
    marks.map(({frame,basis})=>({from:frame,join:'Marked boundary',basis,confidence:basis==='Creator'?'Marked':'Known'}));
  const points=[{from,join:'Start',confidence:'Known',basis:'Window'},...cuts];
  const rows=points.map((point,i)=>{
    const next=points[i+1]?.from??to;
    if(next<=point.from||next>to)throw new Error('Check the boundary list.');
    return {...point,to:next,motion:drift(data,point.from-from,next-from,fps),...colors(data,point.from-from,next-from)};
  });
  return {from,to,fps,limited:!!scan?.limited,rows};
}
