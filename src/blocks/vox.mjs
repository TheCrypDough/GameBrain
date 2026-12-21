import {palette} from './palette.mjs';

// One VOX 150 model. X east, Y north, Z up. Palette entry 0 in the
// file denotes in-memory color 1. Air is never written as a solid.
export function vox(world){
  const [nx,ny,nz]=world.size;
  let count=0;
  for(const v of world.data)if(v)count++;
  if(!count)throw new Error('Add a block before exporting a model.');
  const children=24+16+count*4+12+1024;
  const out=new Uint8Array(20+children);
  const view=new DataView(out.buffer);
  let i=0;
  function tag(s){for(const c of s)out[i++]=c.charCodeAt(0);}
  function int(n){view.setInt32(i,n,true);i+=4;}
  tag('VOX ');int(150);
  tag('MAIN');int(0);int(children);
  tag('SIZE');int(12);int(0);int(nx);int(nz);int(ny);
  tag('XYZI');int(count*4+4);int(0);int(count);
  for(let z=0;z<nz;z++)for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
    const c=world.get(x,y,z);
    if(!c)continue;
    out[i++]=x;out[i++]=nz-1-z;out[i++]=y;out[i++]=c;
  }
  tag('RGBA');int(1024);int(0);
  for(let n=1;n<=256;n++){
    const rgb=palette[n]||0;
    out[i++]=rgb>>16;out[i++]=(rgb>>8)&255;out[i++]=rgb&255;out[i++]=255;
  }
  return out;
}
