import {transform} from './grade.mjs';
import {limits} from './light-meters.mjs';

export function regionAt(meters,{row,rows,col,cols}){
  if(!row)return -1;
  if(cols!==meters.cols||rows!==meters.rows)return null;
  return (row-1)*cols+col-1;
}

// Estimate on a bounded sample. Some spatial effects cannot be represented
// by a point transform. The viewer re-renders the full picture and checks
// the actual counts before offering the change.
export function proposeExposure(image,look,meters,index){
  const region=index<0?meters.all:meters.areas[index];
  if(!region?.clipped)return null;
  const {cols,rows}=meters,{width,height,data}=image;
  const col=index%cols,row=Math.floor(index/cols);
  const x1=index<0?0:Math.ceil(col*width/cols),x2=index<0?width:Math.ceil((col+1)*width/cols);
  const y1=index<0?0:Math.ceil(row*height/rows),y2=index<0?height:Math.ceil((row+1)*height/rows);
  const step=Math.max(1,Math.ceil(Math.sqrt((x2-x1)*(y2-y1)/8192)));
  const offsets=[];
  for(let y=y1;y<y2;y+=step)for(let x=x1;x<x2;x+=step){
    const off=4*(y*width+x);
    if(data[off+3]>=16)offsets.push(off);
  }
  if(!offsets.length)return null;
  const {light,warmth}=look.grade;
  const sign=region.high>=region.low?-1:1;
  let best;
  const out=new Uint8ClampedArray(4),pixel=new Uint8ClampedArray(4);
  for(const w of new Set([warmth,Math.round(warmth*.75),Math.round(warmth/2),0])){
    for(const shift of [0,1,3,6,10,15]){
      const l=light+sign*shift;
      if(Math.abs(l)>50||w===warmth&&l===light)continue;
      const paint=transform({...look,grade:{...look.grade,light:l,warmth:w}});
      let hits=0;
      for(const i of offsets){
        pixel[0]=data[i];pixel[1]=data[i+1];pixel[2]=data[i+2];
        paint(pixel[0],pixel[1],pixel[2],out,0);
        if(limits(pixel,out,0))hits++;
      }
      const cost=shift+Math.abs(warmth-w)*.8;
      if(!best||hits<best.hits||hits===best.hits&&cost<best.cost)best={hits,cost,light:l,warmth:w};
    }
  }
  return best?{light:best.light,warmth:best.warmth}:null;
}

export function improves(before,after,index){
  const a=index<0?before.all:before.areas[index];
  const b=index<0?after.all:after.areas[index];
  return a.count===b.count&&b.clipped<a.clipped&&after.all.clipped<=before.all.clipped;
}
