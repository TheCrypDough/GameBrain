import {StudioError} from '../studio-fields.mjs';
import {artwork,dimensions} from '../motion/artwork.mjs';

// Only declared, in-project image versions can reach the render host.
// Address them by slot in a game so the Library IDs never leave Studio.
export async function plateFiles(studio,p,files,slots,check,pixels=0){
  const photos=new Map();
  for(const [key,id] of slots){
    check();
    const photo=await artwork(studio,p,files,id);
    const [w,h]=dimensions(photo.bytes,photo.type);
    const scale=Math.min(1,2048/Math.max(w,h));
    pixels+=Math.max(1,Math.round(w*scale))*Math.max(1,Math.round(h*scale));
    if(pixels>48000000)throw new StudioError('Use smaller pictures or fewer poses to fit 48 megapixels of artwork.',409);
    photos.set(key,photo);
  }
  check();
  return photos.size?photos:undefined;
}
