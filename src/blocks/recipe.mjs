import {createHash} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {restore,snapshot} from './volume.mjs';
import {captures,frameReport} from '../rooms/frame-budget.mjs';

export const failed=()=>new StudioError('Check the saved set, view and timing file for this layout.',409);
export const stamp=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');

export function cameraSettings(input){
  const {yaw,tilt,scale}=input??{};
  if(![yaw,tilt,scale].every(Number.isFinite)||Math.abs(yaw)>Math.PI*2+.00001||
    tilt<.09||tilt>1.52||scale<.23||scale>1.55)throw failed();
  return {yaw,tilt,scale};
}
export function style(input){
  const {light,score}=input;
  if(!['clear','warm','cool'].includes(light)||typeof score!=='boolean')throw failed();
  return {camera:cameraSettings(input.camera),light,score};
}

function testReceipt(input,size,light){
  if(input===null)return null;
  const {first,width,height,lighting,target,differentPixels}=input;
  if(!['full','nearby'].includes(first)||lighting!==light||
    ![30,60,90,120].includes(target)||!Number.isInteger(differentPixels)||differentPixels<0||
    differentPixels>3*472*230||!size.every((v,i)=>v===input.size?.[i])||input.size.length!==3)throw failed();
  // Store only the six input sequences and independently derived statistics.
  // The device supplies timings. These are observations, never acceptance.
  const format='gamebrain.blocks.frames.v1';
  if(input.format!==format)throw failed();
  const passes=captures(JSON.stringify(input));
  const trials=['full','nearby'].map((strategy,i)=>({strategy,samples:passes.slice(i*3,i*3+3)
    .map(({exercise,frames})=>({label:exercise,intervalsMs:frames,report:frameReport(frames,target)}))}));
  return {format,version:1,first,width,height,lighting,target,differentPixels,size,trials};
}

// Bound rendering work even for alternating air and solid cells.
export function screen(world){
  const {nx,ny,data}=world,slice=nx*ny;
  let faces=0,count=0;
  for(let i=0;i<data.length;i++){
    if(!data[i])continue;
    ++count;faces+=6;
    if(i%nx&&data[i-1])faces-=2;
    if(i%slice>=nx&&data[i-nx])faces-=2;
    if(i>=slice&&data[i-slice])faces-=2;
  }
  if(!count||faces>160000)throw failed();
  return count;
}

export function takeData(input,base){
  if(input?.blocks?.runs?.length>320000)
    throw new StudioError('Save an offline HTML copy first. Simplify some painted areas to keep this version in Studio.',413);
  try{
    const {blocks,cell}=base;
    if(!blocks.size.every((v,i)=>v===input.blocks?.size?.[i]))throw failed();
    const settings=style(input);
    const world=restore(input.blocks);
    const count=screen(world);
    return {version:1,blocks:snapshot(world),cell,count,...settings,
      test:testReceipt(input.test,world.size,settings.light)};
  }catch{throw failed();}
}
