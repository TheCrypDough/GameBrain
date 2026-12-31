import {protectPixels} from './foreground.mjs';

// Shared by the editor and local output. The Bloodshot grid is expressed
// in pixel centers. Each cell splits from top left to bottom right.
export function surfaceBounds(vertices,width,height){
  if(!vertices)return;
  const xs=vertices.map(p=>p[0]),ys=vertices.map(p=>p[1]);
  const x=Math.max(0,Math.floor(Math.min(...xs))),y=Math.max(0,Math.floor(Math.min(...ys)));
  const w=Math.min(width,Math.ceil(Math.max(...xs))+1)-x,h=Math.min(height,Math.ceil(Math.max(...ys))+1)-y;
  if(w>0&&h>0)return {x,y,w,h};
}

// Scale to fit, retaining the PNG's aspect ratio. The position controls
// cover the remaining margin inside the moving patch.
export function inkTransform(art,{scale,across,down}){
  const size=scale/100/Math.max(art.width,art.height);
  return {step:1/size,x:across/100*(1-art.width*size),y:down/100*(1-art.height*size)};
}

export function surfaceTriangles(vertices,art,options,visit){
  const {x,y,step}=inkTransform(art,options);
  const uv=vertices.map(([a,b],i)=>[a,b,(i%5/4-x)*step,(Math.floor(i/5)/4-y)*step]);
  for(let i=0;i<20;i++)if(i%5!==4){
    visit(uv[i],uv[i+1],uv[i+6]);
    visit(uv[i],uv[i+6],uv[i+5]);
  }
}

// Interpolate in material coordinates. Transparent pixels show the plate.
// A visited bit gives the shared diagonal exactly one coat of ink.
export function printInk(pixels,{x,y,w,h},vertices,art,options,mask,cover){
  if(!vertices||!options.opacity)return;
  const touched=new Uint8Array(w*h);
  protectPixels(touched,{x,y,w,h},cover);
  let painted=false;
  const {data,width,height}=art;
  const opacity=options.opacity/25500,shade=options.shade/100;
  surfaceTriangles(vertices,art,options,(a,b,c)=>{
    const [ax,ay,u,v]=a;
    const bx=b[0]-ax,by=b[1]-ay,cx=c[0]-ax,cy=c[1]-ay;
    const det=bx*cy-by*cx;
    if(!(det>0))return;
    const left=Math.max(x,Math.ceil(Math.min(ax,b[0],c[0]))),top=Math.max(y,Math.ceil(Math.min(ay,b[1],c[1])));
    const endX=Math.min(x+w-1,Math.max(ax,b[0],c[0])),endY=Math.min(y+h-1,Math.max(ay,b[1],c[1]));
    for(let py=top;py<=endY;py++){
      for(let px=left;px<=endX;px++){
        const pos=(py-y)*w+px-x;
        if(touched[pos])continue;
        const s=((px-ax)*cy-(py-ay)*cx)/det;
        const t=(bx*(py-ay)-by*(px-ax))/det;
        if(s< -1e-7||t< -1e-7||s+t>1.0000001)continue;
        touched[pos]=1;
        const fx=u+s*(b[2]-u)+t*(c[2]-u),fy=v+s*(b[3]-v)+t*(c[3]-v);
        if(fx<0||fy<0||fx>=width||fy>=height)continue;
        const src=4*(Math.floor(fy)*width+Math.floor(fx));
        const alpha=data[src+3]*opacity;
        if(!alpha)continue;
        painted=true;
        if(mask&&alpha>=.04)mask[pos>>3]|=1<<(pos&7);
        const dst=pos*4;
        const luma=pixels[dst]*.2126+pixels[dst+1]*.7152+pixels[dst+2]*.0722;
        const gain=1+shade*(luma/255-.54);
        for(let i=0;i<3;i++)
          pixels[dst+i]=Math.min(255,Math.round(pixels[dst+i]*(1-alpha)+data[src+i]*gain*alpha));
      }
    }
  });
  return painted;
}

// A lost grid leaves the clean plate in place in both preview and export.
export function paintPrint(brush,points,texture,options,hit,cover){
  const {width,height}=brush.canvas;
  const patch=surfaceBounds(points,width,height);
  if(!patch)return false;
  const {x,y,w,h}=patch;
  const pixels=brush.getImageData(x,y,w,h);
  const mask=hit?new Uint8Array(Math.ceil(w*h/8)):null;
  if(!printInk(pixels.data,patch,points,texture,options,mask,cover))return false;
  if(mask?.some(Boolean)){
    // One bit per rendered pixel in the tracked bounds. Only this hit
    // area and the finished movie leave the editor in a playable file.
    let bytes='';
    for(let i=0;i<mask.length;i+=8192)bytes+=String.fromCharCode(...mask.subarray(i,i+8192));
    hit({...patch,bits:btoa(bytes)});
  }
  brush.putImageData(pixels,x,y);
  return true;
}
