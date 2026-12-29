import {cameraRanges,keyAt,sample,limits,readShot} from './model.mjs';

export function cameraAnchor(shot,frame,layer){
  if(!Number.isInteger(frame)||frame<0||frame>=shot.frames)throw new Error('Pick a frame in this take.');
  const plate=shot.layers[layer];
  if(!Number.isInteger(layer)||!plate?.visible)throw new Error('Select a visible plane to frame.');
  const point=sample(plate.keys,frame);
  if(!point.opacity||plate.source.kind==='drawing'&&frame<plate.source.start)
    throw new Error('This plane is not on yet. Pick another frame or layer.');
  const key=shot.camera.find(c=>c.frame===frame);
  if(!key&&shot.camera.length>=limits.keys)throw new Error('Choose an existing camera key or make room for a new one.');
  const pose=sample(shot.camera,frame);
  const rounded={};
  for(const prop of Object.keys(cameraRanges))rounded[prop]=Math.round(pose[prop]);
  return {point:{x:Math.round(point.x),y:Math.round(point.y),depth:plate.depth},base:{...rounded,ease:pose.ease},hasKey:!!key};
}
export function cameraFacts(shot,frame,layer){
  const {point,base,hasKey}=cameraAnchor(shot,frame,layer);
  const frames=shot.camera.map(k=>k.frame),prev=frames.filter(n=>n<frame).at(-1),next=frames.find(n=>n>frame);
  return `Frame ${frame} (0-based) of ${shot.frames} at ${shot.fps} fps, ${shot.size}. ${hasKey?'Existing key':'New key'}. Adjacent ${prev??'none'} / ${next??'none'}. Camera cm ${base.x},${base.y},${base.z} (right,up,in). Lens ${base.lens} mm. Focus ${base.focus} cm, blur ${base.blur} px. Chosen pivot cm ${point.x},${point.y},${point.depth}.`;
}

// Always start from the reviewed frame. A second try must not compound
// a truck, dolly or lift. Resolve focus after changing the camera depth.
export function cameraProposal(shot,frame,layer,selected){
  const {base,point,hasKey}=cameraAnchor(shot,frame,layer);
  const next={...base},used=new Set();
  let focus;
  for(const {control,value} of selected){
    if(!Object.hasOwn(base,control)||used.has(control))throw new Error('Choose one option for each camera control.');
    used.add(control);
    if(value===null)continue;
    if(control==='focus')focus=value;
    else if(['x','y','z'].includes(control))next[control]=value==='center'?point[control]:base[control]+value;
    else next[control]=value;
  }
  if(focus){
    const depths=shot.layers.filter(row=>row.visible&&sample(row.keys,frame).opacity>0&&
      (row.source.kind!=='drawing'||frame>=row.source.start)).map(row=>row.depth);
    next.focus=(focus==='subject'?point.depth:focus==='near'?Math.min(...depths):Math.max(...depths))-next.z;
  }
  const changes=[];
  for(const [prop,[name,min,max,unit]] of Object.entries(cameraRanges)){
    if(next[prop]<min||next[prop]>max)throw new Error(name+' would be outside '+min+' to '+max+' '+unit+'. Clear that suggestion.');
    if(next[prop]!==base[prop])changes.push(name+' '+base[prop]+' → '+next[prop]+' '+unit);
  }
  if(next.ease!==base.ease)changes.push('Curve '+base.ease+' → '+next.ease);
  const proposal=structuredClone(shot);
  if(changes.length)keyAt(proposal.camera,frame,next);
  readShot(proposal);
  return {proposal,changes,hasKey};
}
