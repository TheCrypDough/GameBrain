import { encodePng } from '../png.mjs';
import { decode } from './input.mjs';
import { alignmentInfo,extent,defaults } from './align.mjs';
import { cameraPlan } from './plan.mjs';

export const gridLimit=115200;
const invalid=()=>new Error('The photo worker returned an invalid depth grid.');
export function readGrid(bytes){
  if(!Buffer.isBuffer(bytes)||bytes.length<20||bytes.toString('latin1',0,4)!=='GBD1')throw invalid();
  const [width,height,w,h]=[4,8,12,16].map(i=>bytes.readUInt32LE(i));
  if(Math.min(w,h)<32||width<w||height<h||width*height>24_000_000||
    Math.max(width/height,height/width)>4||w*h>gridLimit||
    Math.abs(w/width-h/height)>1/width+1/height||bytes.length!==20+6*w*h)throw invalid();
  return {width,height,w,h,rgba:bytes.subarray(20,20+w*h*4),map:bytes.subarray(20+w*h*4)};
}

const fields='x y z nx ny nz f_dc_0 f_dc_1 f_dc_2 opacity scale_0 scale_1 scale_2 rot_0 rot_1 rot_2 rot_3'.split(' ');
function header(count){
  return Buffer.from(['ply','format binary_little_endian 1.0','comment GameBrain single-view relief, estimated scale',
    'element vertex '+count,...fields.map(key=>'property float '+key),'end_header',''].join('\n'),'ascii');
}

// A single layer of ellipsoids, not a trained radiance field. Focal length is
// in grid pixels, fitting the entire photograph into the 16:9 film gate.
export function makeCloud({width,height,w,h,rgba,map},{amount,fov,reverse}){
  if(!Number.isSafeInteger(amount)||amount<0||amount>100||!Number.isSafeInteger(fov)||fov<25||fov>100||typeof reverse!=='boolean')
    throw new Error('Choose depth from 0 to 100 and a lens angle from 25 to 100 degrees.');
  const focal=Math.max(w,h*16/9)/(2*Math.tan(fov*Math.PI/360));
  const body=Buffer.alloc(w*h*fields.length*4);
  const grayscale=Buffer.alloc(h*(w*3+1));
  const near=2.5,far=near*(1+amount*.04);
  let at=0;
  for(let i=0;i<w*h;i++){
    const u=i%w,v=Math.floor(i/w);
    const z=map.readUInt16LE(2*i)/65535;
    const closeness=reverse?1-z:z;
    const pixel=v*(3*w+1)+u*3+1;
    grayscale.fill(Math.round(closeness*255),pixel,pixel+3);
    const alpha=Math.min(.998,rgba[4*i+3]/255);
    if(alpha<.02)continue;
    // Inverse depth interpolates disparity. The camera faces -Z with Y up.
    const d=1/(closeness/near+(1-closeness)/far);
    const pitch=d/focal;
    body.writeFloatLE((u+.5-w/2)*pitch,at);
    body.writeFloatLE((h/2-v-.5)*pitch,at+4);
    body.writeFloatLE(-d,at+8);
    for(let c=0;c<3;c++)body.writeFloatLE((rgba[4*i+c]/255-.5)/.28209479177387814,at+24+c*4);
    body.writeFloatLE(Math.log(alpha/(1-alpha)),at+36);
    body.writeFloatLE(Math.log(.78*pitch),at+40);
    body.writeFloatLE(Math.log(.78*pitch),at+44);
    body.writeFloatLE(Math.log(.12*pitch),at+48);
    body.writeFloatLE(1,at+52);
    at+=fields.length*4;
  }
  if(!at)throw new Error('Choose an image with visible pixels.');
  const count=at/(fields.length*4);
  const ply=Buffer.concat([header(count),body.subarray(0,at)]);
  const range=extent(decode(ply,'photo.ply').points,'y');
  const scale={...defaults,lift:range.start[1]+1.65};
  const {center}=alignmentInfo(range,scale);
  const drift=.012*near*Math.tan(fov*Math.PI/360);
  const stops=[0,1,-1,0].map((k,i)=>({
    east:-center[0]+drift*k,north:center[2]+Math.abs(k)*.042,height:1.65,heading:0,pitch:0,
    fov,seconds:i===1?4:2,surface:'silent'
  }));
  const plan=cameraPlan({name:'Photo study',scale,stops,motion:0,stride:.7,exposure:0});
  const record={format:1,width,height,w,h,count,amount,fov,reverse,focal,plan};
  return {ply,depth:encodePng(w,h,grayscale),record};
}
