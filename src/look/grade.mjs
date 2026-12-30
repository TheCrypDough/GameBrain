import {rgb} from './profiles.mjs';

const clamp=n=>Math.max(0,Math.min(255,n));
const luma=(r,g,b)=>.2126*r+.7152*g+.0722*b;

// Keep the original chroma in the same proportion for the player and monitor.
export function detailGain(g){
  return (g.color/100)*(2**(g.light/50)*(1+g.contrast*.012))*(1-.32*(g.bands/100))*(1-g.tint/100);
}

// Use one transform for the local preview, clean PNG and exported RGB LUT.
// Work on display RGB. Do not silently bake spatial effects into a 3D table.
export function transform({grade,palette}){
  const exposure=2**(grade.light/50),gain=1+grade.contrast*.012;
  const slope=exposure*gain,lift=118*(1-gain),detail=detailGain(grade),heat=grade.warmth*.72;
  const tint=grade.tint/100,bands=grade.bands/100,count=12-Math.round(bands*9);
  const shades=palette.map(rgb);
  const curve=new Float32Array(256*3);
  for(let i=0;i<256;i++){
    const x=i/255*(shades.length-1),lo=Math.min(shades.length-2,Math.floor(x));
    for(let c=0;c<3;c++)curve[i*3+c]=shades[lo][c]+(shades[lo+1][c]-shades[lo][c])*(x-lo);
  }
  return (r,g,b,out,index)=>{
    const y=luma(r,g,b),v=clamp(y*slope+lift);
    const mapped=v+bands*(Math.round(v*count/255)*255/count-v);
    const p=Math.round(mapped)*3;

    const base=mapped*(1-tint);
    out[index]=clamp(base+(r-y)*detail+curve[p]*tint+heat);
    out[index+1]=clamp(base+(g-y)*detail+curve[p+1]*tint+heat*.12);
    out[index+2]=clamp(base+(b-y)*detail+curve[p+2]*tint-heat);
  };
}

function brightPass(light,width,height){
  const radius=Math.max(2,Math.floor(Math.min(width,height)/32)),stride=width+1;
  const integral=new Float64Array((height+1)*stride);
  for(let y=0;y<height;y++){
    let sum=0;
    for(let x=0;x<width;x++){
      sum+=Math.max(light[y*width+x]-168,0);
      integral[(y+1)*stride+x+1]=integral[y*stride+x+1]+sum;
    }
  }
  return (x,y)=>{
    const x0=Math.max(0,x-radius),x1=Math.min(width,x+radius+1);
    const y0=Math.max(0,y-radius),y1=Math.min(height,y+radius+1);
    return (integral[y1*stride+x1]-integral[y1*stride+x0]-integral[y0*stride+x1]+integral[y0*stride+x0])/((x1-x0)*(y1-y0));
  };
}

export function gradePixels(source,width,height,look){
  const color=transform(look),g=look.grade;
  const ink=rgb(look.palette[0]),strength=g.ink/100;
  const dest=new Uint8ClampedArray(source.length),step=g.grid;
  const size=width*height,light=new Float32Array(size);
  for(let i=0;i<size;i++){
    const p=i*4;
    light[i]=luma(source[p],source[p+1],source[p+2])*source[p+3]/255;
  }
  const halo=g.glow?brightPass(light,width,height):null;
  for(let y=0;y<height;y+=step){
    for(let x=0;x<width;x+=step){
      const X=Math.min(width-1,x+(step>>1)),Y=Math.min(height-1,y+(step>>1)),i=Y*width+X;
      const p=4*i,q=4*(y*width+x);
      color(source[p],source[p+1],source[p+2],dest,q);
      const dx=light[i+(X<width-1?1:0)]-light[i-(X?1:0)];
      const dy=light[i+(Y<height-1?width:0)]-light[i-(Y?width:0)];
      const edge=Math.min(1,Math.max(0,(Math.abs(dx)+Math.abs(dy)-14)/72))*strength;
      // Keep the grain fixed between parameter changes.
      let seed=Math.imul(i+101,0x45d9f3b);
      seed=Math.imul(seed^(seed>>>16),0x45d9f3b);
      const glow=halo?halo(X,Y)*g.glow*.014:0;
      const noise=((seed&1023)/1023-.5)*g.grain;
      for(let c=0;c<3;c++)dest[q+c]=dest[q+c]*(1-edge)+ink[c]*edge+noise+glow;
      dest[q+3]=source[p+3];
      if(step>1){
        for(let row=y;row<Math.min(y+step,height);row++){
          for(let col=x;col<Math.min(x+step,width);col++){
            const o=(row*width+col)*4;
            dest[o]=dest[q];dest[o+1]=dest[q+1];dest[o+2]=dest[q+2];
            dest[o+3]=source[o+3];
          }
        }
      }
    }
  }
  return dest;
}

export function colorCube(look,edge=33){
  const lines=['TITLE "GameBrain display RGB"','# RGB grade only. Contour ink, glow, grain and pixel size are spatial.','LUT_3D_SIZE '+edge,
    'DOMAIN_MIN 0.0 0.0 0.0','DOMAIN_MAX 1.0 1.0 1.0'];
  const color=transform(look),out=[0,0,0],step=255/(edge-1);
  for(let b=0;b<edge;b++)for(let g=0;g<edge;g++)for(let r=0;r<edge;r++){
    color(r*step,g*step,b*step,out,0);
    lines.push(out.map(c=>(c/255).toFixed(6)).join(' '));
  }
  return lines.join('\n')+'\n';
}
