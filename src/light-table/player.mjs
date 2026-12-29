import {edge,fitPlayer} from '../cels/game-raster.mjs';
import {keyPixel} from '../frames/key.mjs';
import {unpack} from './file.mjs';
import {readRaster} from './stock.mjs';
import {timeline,bounds} from './sequence.mjs';

export async function photograph({bytes,key,pose=0}){
  const {plan,pictures}=await unpack(new Blob([bytes]));
  const {width,height,exposures,fps,fit}=timeline(plan,pictures.length);
  const scale=4*edge/Math.max(width,height);
  const w=Math.round(width*scale),h=Math.round(height*scale);
  const drawings=[];
  // Decode one original at a time, even when it appears at several positions.
  // Respect each pose's registration before cropping the whole sequence.
  for(const [index,picture] of pictures.entries()){
    const {pixels,channels}=await readRaster(picture);
    for(const row of exposures){
      if(row.source!==index)continue;
      const [left,top,cw,ch]=bounds(w,h,picture.width,picture.height,row,fit);
      const grid=new Uint32Array(w*h);
      for(let y=0;y<h;y++){
        const sy=Math.floor((y+.5-top)*picture.height/ch);
        if(sy<0||sy>=picture.height)continue;
        for(let x=0;x<w;x++){
          const sx=Math.floor((x+.5-left)*picture.width/cw);
          if(sx<0||sx>=picture.width)continue;
          const pos=channels*(sy*picture.width+sx);
          const [r,g,b,a]=keyPixel([pixels[pos],pixels[pos+1],pixels[pos+2],
            channels===4?pixels[pos+3]:255],key);
          if(a)grid[y*w+x]=a<<24|r<<16|g<<8|b;
        }
      }
      drawings[row.index]=grid;
    }
  }
  // Fit the whole move first. A held pose uses the same crop as the loop,
  // so its feet and scale stay put when control passes to the player.
  const sprite=fitPlayer(drawings,w,h,exposures,fps,'Change the background removal or move the subject into the frame.');
  if(!pose)return sprite;
  if(!Number.isInteger(pose)||pose<1||pose>exposures.length)throw new Error('Choose a step in this action.');
  const bytesPerPose=edge*edge*4;
  return {...sprite,holds:[1],rgba:sprite.rgba.subarray((pose-1)*bytesPerPose,pose*bytesPerPose)};
}
