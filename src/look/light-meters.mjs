// Both sides use the same visible positions in the paused display frame.
// Count a pixel once per limit even when two of its channels reach it.
export function limits(a,b,i){
  let bits=0;
  for(let c=i;c<i+3;c++){
    if(a[c]>0&&b[c]===0)bits|=1;
    if(a[c]<255&&b[c]===255)bits|=2;
  }
  return bits;
}
const luma=(d,i)=>.2126*d[i]+.7152*d[i+1]+.0722*d[i+2];
const reading=()=>({count:0,before:0,after:0,change:0,high:0,low:0,clipped:0,
  a:new Uint32Array(64),b:new Uint32Array(64)});
function include(r,y,z,change,level){
  r.count++;
  r.before+=y;r.after+=z;r.change+=change;
  if(level&1)r.low++;
  if(level&2)r.high++;
  if(level)r.clipped++;
  r.a[Math.round(y)>>2]++;
  r.b[Math.round(z)>>2]++;
}

export function lightMeters({width,height,data:a},b){
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<=0||height<=0||
     width*height*4!==a.length||a.length!==b.length)throw new Error('Choose two sides of the same frame.');
  const cols=Math.min(width,width>height?4:3),rows=Math.min(height,width>height?3:4);
  const all=reading(),areas=Array.from({length:cols*rows},reading);
  for(let y=0;y<height;y++){
    const row=Math.floor(y*rows/height)*cols;
    for(let x=0;x<width;x++){
      const i=(y*width+x)*4;
      if(a[i+3]<16||b[i+3]<16)continue;
      const area=areas[row+Math.floor(x*cols/width)];
      const u=luma(a,i),v=luma(b,i),bits=limits(a,b,i);
      const mae=(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]))/3;
      include(area,u,v,mae,bits);
      include(all,u,v,mae,bits);
    }
  }
  let peak=-1;
  for(const [i,r] of areas.entries()){
    if(!r.count)continue;
    if(peak<0||r.clipped>areas[peak].clipped||
        r.clipped===areas[peak].clipped&&r.change/r.count>areas[peak].change/areas[peak].count)peak=i;
  }
  return {cols,rows,areas,all,peak};
}

export function lightValues({count,before,after,high,low,change,clipped}){
  if(!count)return null;
  const percent=n=>Math.round(1000*n/count)/10;
  return {before:Math.round(before/count),after:Math.round(after/count),high:percent(high),low:percent(low),
    change:Math.round(change/count),clipped:percent(clipped)};
}

export function proofView(a,b,mode){
  if(mode==='color')return b;
  const out=new Uint8ClampedArray(a.length);
  for(let i=0;i<a.length;i+=4){
    if(b[i+3]<16||a[i+3]<16)continue;
    out[i+3]=b[i+3];
    const y=luma(b,i);
    if(mode==='mono'){
      out[i]=out[i+1]=out[i+2]=y;
    }else if(mode==='clip'){
      const bits=limits(a,b,i);
      if(bits){
        out[i]=bits===1?44:255;
        out[i+1]=bits===1?222:bits===2?137:74;
        out[i+2]=bits===2?48:240;
      }else out[i]=out[i+1]=out[i+2]=y*.58;
    }else{
      const value=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
      const heat=Math.min(1,Math.sqrt(value/765));
      out[i]=14+241*heat;
      out[i+1]=17+186*heat;
      out[i+2]=27+48*heat;
    }
  }
  return out;
}
