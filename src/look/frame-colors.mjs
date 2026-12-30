// Work in the same display RGB space as the grade. Accumulate opacity in
// a fixed histogram, then choose actual pixels near the cluster centers.
// No filenames, frame data or locations leave the browser.
export const routes={
  scene:['Scene','Favor the largest areas of color.'],
  accent:['Accents','Give small, saturated details more weight.'],
  shade:['Shadows','Separate the quieter shades in dark areas.']
};
export const hex=(r,g,b)=>'#'+[r,g,b].map(n=>n.toString(16).padStart(2,'0')).join('');
export const brightness=([r,g,b])=>.2126*r+.7152*g+.0722*b;

function record(data){
  const bins=new Map();
  for(let i=0;i<data.length;i+=4){
    const alpha=data[i+3];
    if(alpha<16)continue;
    const r=data[i],g=data[i+1],b=data[i+2],key=(r>>3)*1024+(g>>3)*32+(b>>3);
    let bin=bins.get(key);
    if(!bin){bin={rgb:[r,g,b],amount:0,alpha};bins.set(key,bin);}
    if(bin.alpha<alpha){bin.alpha=alpha;bin.rgb=[r,g,b];}
    bin.amount+=alpha/255;
  }
  return [...bins.values()];
}

function split(points){
  if(points.length<2)return {points,score:0};
  let total=0;
  const sums=[0,0,0],squares=[0,0,0];
  for(const {rgb,weight} of points){
    total+=weight;
    for(let k=0;k<3;k++){
      sums[k]+=rgb[k]*weight;
      squares[k]+=rgb[k]*rgb[k]*weight;
    }
  }
  const error=squares.map((n,k)=>n-sums[k]*sums[k]/total);
  const channel=error.indexOf(Math.max(...error));
  return {points,channel,mid:sums[channel]/total,score:error[0]+error[1]+error[2]};
}

function nearest({points}){
  const sum=[0,0,0];
  let total=0,answer,best=Infinity;
  for(const {rgb,weight} of points){
    total+=weight;
    for(let i=0;i<3;i++)sum[i]+=weight*rgb[i];
  }
  const center=sum.map(n=>n/total);
  for(const {rgb} of points){
    const d=(rgb[0]-center[0])**2+(rgb[1]-center[1])**2+(rgb[2]-center[2])**2;
    if(d<best){answer=rgb;best=d;}
  }
  return answer;
}

function palette(points,kind){
  for(const p of points){
    const saturation=(Math.max(...p.rgb)-Math.min(...p.rgb))/255;
    const dark=1-brightness(p.rgb)/255;
    p.weight=kind==='accent'?Math.sqrt(p.amount)*(1+14*saturation**2):
      kind==='shade'?p.amount*(1+32*dark**4):p.amount;
  }
  const buckets=[split(points)];
  while(buckets.length<Math.min(5,points.length)){
    const selected=buckets.reduce((a,b)=>b.score>a.score?b:a);
    const {channel,mid}=selected,left=[],right=[];
    for(const p of selected.points)(p.rgb[channel]<=mid?left:right).push(p);
    if(!left.length||!right.length)break;
    buckets.splice(buckets.indexOf(selected),1,split(left),split(right));
  }
  const colors=buckets.map(nearest).sort((a,b)=>brightness(a)-brightness(b));
  // With fewer than five colors repeat the nearest source stop. The
  // regular grade interpolates the gamut between those exact colors.
  return Array.from({length:5},(_,i)=>hex(...colors[Math.round(i/4*(colors.length-1))]));
}

export function frameColors({data}){
  const points=record(data);
  if(!points.length)return null;
  return Object.fromEntries(Object.keys(routes).map(key=>[key,palette(points,key)]));
}

export function pixelAt({data,width,height},x,y){
  if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=width||y>=height)return null;
  const i=(y*width+x)*4;
  return data[i+3]<16?null:hex(data[i],data[i+1],data[i+2]);
}
