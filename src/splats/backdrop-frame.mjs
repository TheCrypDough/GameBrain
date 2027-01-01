import {cameraFor} from './pass.mjs';
import {panorama} from './panorama.mjs';

export function setup(plan){
  const plane=document.createElement('canvas'),sphere=plan.projection==='sphere';
  plane.width=sphere?1024:1280;
  plane.height=sphere?1024:720;
  const camera=cameraFor(plane,plan),pose=plan.images[0];
  return ()=>{
    if(!camera.draw(pose))throw Error('Empty view');
    if(!sphere)return plane;
    const out=document.createElement('canvas');
    out.width=3072;out.height=1536;
    return panorama(camera,plane,pose,out);
  };
}
