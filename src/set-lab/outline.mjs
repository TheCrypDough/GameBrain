import {shapes,shot} from './geometry.mjs';
import {frames,rehearse} from './plan.mjs';

// Each half of the split preview is the center 480 × 540 of the same
// 960 × 540 lens. Sample pixel centers without lighting or antialiasing.
export const width=480,height=540,samples=12;
const size=width*height;
const bound=(x,limit)=>Math.min(limit,Math.max(0,Math.ceil(x-.5)));
function edge(a,b,y){
  return a.x+(b.x-a.x)*(y-a.y)/(b.y-a.y);
}
function fill(bits,a,b,c){
  if(a.y>b.y)[a,b]=[b,a];
  if(b.y>c.y)[b,c]=[c,b];
  if(a.y>b.y)[a,b]=[b,a];
  const end=bound(c.y,height);
  for(let row=bound(a.y,height);row<end;row++){
    const y=row+.5;
    const x1=edge(a,c,y),x2=y<b.y?edge(a,b,y):edge(b,c,y);
    const lo=bound(Math.min(x1,x2),width),hi=bound(Math.max(x1,x2),width);
    if(hi>lo)bits.fill(1,row*width+lo,row*width+hi);
  }
}
function paint(T,bits,parts,view){
  const origin=new T.Vector3(...view.at),inverse=view.rotation.clone().invert();
  const lens=height/(2*Math.tan(view.yfov/2));
  const a=new T.Vector3(),b=a.clone(),c=a.clone();
  function project(v,p,i){
    v.fromArray(p,i).sub(origin).applyQuaternion(inverse);
    if(v.z>=-.025)throw new Error('The model crosses the camera plane.');
    v.x=width/2-lens*v.x/v.z;
    v.y=height/2+lens*v.y/v.z;
  }
  bits.fill(0);
  for(const {position:p} of parts)for(let i=0;i<p.length;i+=9){
    project(a,p,i);project(b,p,i+3);project(c,p,i+6);
    fill(bits,a,b,c);
  }
}

// Compare the lower-detail body to its own full-detail source. The
// overlap score is intersection / union, never a playability verdict.
export function outlineScan(T,settings,far=true,picture=false){
  const near=rehearse('lowmesh',{...settings,level:'hero'});
  const low=rehearse('lowmesh',{...settings,level:'lod'});
  const hi=shapes(T,near),lo=shapes(T,low);
  const a=new Uint8Array(size),b=new Uint8Array(size);
  const views=[];
  let weakest=null,mask;
  for(let i=0;i<samples;i++){
    const frame=i*frames/samples;
    const view=shot(T,near,frame,far);
    paint(T,a,hi,view);
    paint(T,b,lo,view);
    let both=0,lost=0,extra=0;
    for(let n=0;n<size;n++){
      if(a[n]){if(b[n])both++;else lost++;}
      else if(b[n])extra++;
    }
    const union=both+lost+extra;
    if(!union)throw new Error('The model is out of view.');
    const row={frame,degrees:360*i/samples,both,lost,extra,overlap:both/union};
    views.push(row);
    if(!weakest||row.overlap<weakest.overlap){
      weakest=row;
      if(picture){
        mask??=new Uint8Array(size);
        for(let n=0;n<size;n++)mask[n]=a[n]+2*b[n];
      }
    }
  }
  return {views,weakest,distance:(far?settings.far:settings.range)/100,...(picture&&{mask})};
}

export const overlapText=score=>(100*score).toFixed(1)+'%';
