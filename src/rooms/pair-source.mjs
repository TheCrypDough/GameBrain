import { StudioError } from '../studio-fields.mjs';
import { profiles } from '../survey/angles.mjs';
import { fit } from '../survey/frame.mjs';
import { layoutAnchor,localFrame } from '../survey/passage.mjs';
import { doors,matchDoors } from './join.mjs';
import { degree } from './geometry.mjs';

// Resolve through the host project on every read. Even the preview gets no
// donor URLs, source filenames, sighting coordinates or unconstrained matrices.
export function pairSource(p,key,input,{resolve,reconstruction}){
  try{
    const {pair,...expected}=layoutAnchor(input);
    if(!pair)throw Error('Choose the two saved photo layouts.');
    const {primary,secondary,doorA,doorB,sideA,sideB}=pair;
    const [a,b]=[primary,secondary].map(id=>resolve(p,id));
    if(a.space!==key||JSON.stringify(a.plan.anchor)!==JSON.stringify(expected)||!b.plan.anchor||b.plan.anchor.pair)
      throw Error('Use the original two saved layouts with their own floor measurements.');
    const sources=[a,b].map(({space,plan})=>reconstruction.get(p,space,plan.anchor.capture));
    if(sources[0].capture===sources[1].capture)throw Error('Choose a different photo model for the second room.');
    const frames=sources.map((v,i)=>fit(v,[a,b][i].plan.anchor));
    if(!frames.every(f=>f.metric))throw Error('Supply a measured distance in each original photo layout first.');
    const d=doors(a.plan)[doorA],e=doors(b.plan)[doorB];
    const {frame}=matchDoors(d,e,sideA,sideB);
    const cut={x:d.center[0],z:-d.center[1],nx:-Math.sin(d.angle*degree)*sideA,nz:-Math.cos(d.angle*degree)*sideA};
    const first=localFrame(frames[0],{from:[0,0],to:[0,0],turn:0});
    const aligned=[first,localFrame(frames[1],frame)];
    const cameras=sources.map((v,i)=>profiles(v.report,aligned[i]));
    return {pins:sources.map(v=>v.pin),cut,frames:aligned,cameras};
  }catch(error){
    if(error instanceof StudioError)throw error;
    throw new StudioError(error.message,409);
  }
}
