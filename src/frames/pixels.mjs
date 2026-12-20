import { encodePng } from '../png.mjs';

import { keyPixel } from './key.mjs';
export { keyPixel } from './key.mjs';

function difference(bytes,left,right){
  const a=bytes[left+3],b=bytes[right+3];
  let sum=Math.abs(a-b);
  for(let i=0;i<3;i++)sum+=Math.abs(bytes[left+i]*a-bytes[right+i]*b)/255;
  return sum/4;
}
function describe(sheet,pixels){
  const empty=[],edges=[],seams=[];
  const stride=sheet.atlas.width*4;
  for(const {cell,packed:{x,y,w,h}} of sheet.parts){
    let filled=false,edge=false,horizontal=0,vertical=0;
    const start=(y*sheet.atlas.width+x)*4;
    for(let row=0;row<h;row++){
      const base=start+row*stride;
      horizontal+=difference(pixels,base,base+(w-1)*4);
      if(pixels[base+3]||pixels[base+w*4-1])edge=true;
      for(let i=base+3;i<base+w*4;i+=4)if(pixels[i]){
        filled=true;
        if(!row||row===h-1)edge=true;
        break;
      }
    }
    for(let col=0;col<w;col++){
      const base=start+col*4;
      vertical+=difference(pixels,base,base+(h-1)*stride);
    }
    if(!filled)empty.push(cell);
    if(edge)edges.push(cell);
    seams.push({cell,horizontal:Number((horizontal/h).toFixed(3)),vertical:Number((vertical/w).toFixed(3))});
  }
  return {empty,edges,seams,rgbaBytes:pixels.length};
}

// A still is one source raster with margins. A video is decoded directly to
// consecutive, already cropped cell rasters with an exact, checked byte count.
export function packFrames(sheet,source){
  const {media,atlas,parts,plan}=sheet;
  const sample=plan.mode==='flipbook';
  const expected=4*(sample?atlas.width*atlas.height:media.width*media.height);
  if(source.length!==expected)throw new Error('Check the number and size of the decoded frames.');
  const pixels=Buffer.alloc(atlas.width*atlas.height*4);
  for(const {cell,rect,packed:{x,y,w,h}} of parts){
    for(let row=0;row<h;row++){
      const from=(sample?((cell-1)*h+row)*w:(rect.y+row)*media.width+rect.x)*4;
      const to=((y+row)*atlas.width+x)*4;
      source.copy(pixels,to,from,from+w*4);
    }
  }
  if(plan.key!=='keep')for(let i=0;i<pixels.length;i+=4){
    const [r,g,b,a]=keyPixel([pixels[i],pixels[i+1],pixels[i+2],pixels[i+3]],plan.key);
    pixels[i]=r;pixels[i+1]=g;pixels[i+2]=b;pixels[i+3]=a;
  }
  return {pixels,report:describe(sheet,pixels)};
}

export function png({width,height},rgba){
  const bytes=width*4,rows=Buffer.alloc((bytes+1)*height);
  if(rgba.length!==width*height*4)throw new Error('Check the sprite dimensions.');
  for(let y=0;y<height;y++)rgba.copy(rows,y*(bytes+1)+1,y*bytes,(y+1)*bytes);
  return encodePng(width,height,rows,4);
}
