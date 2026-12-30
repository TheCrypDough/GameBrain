// Keep every original game movement. Add one editable animation for
// the filmed part, sampled from the same mixer and gesture layer. Travel
// is applied once by the engine on its parent node. Lips stay separate.
export function filmedAction(T,{rig,clip},place,frames,fps){
  const channels=clip.tracks.map(track=>{
    const [name,property]=track.name.split('.');
    const node=rig.base.getObjectByName(name);
    if(!node)throw Error('Check the actor joints before exporting.');
    return {name:track.name,node,property,values:[],Track:track.constructor};
  });
  const names=new Set(channels.map(c=>c.name));
  for(const node of rig.gaze){
    const name=node.name+'.position';
    if(!names.has(name))channels.push({node,property:'position',name,values:[],Track:T.VectorKeyframeTrack});
  }
  let expressions=channels.some(c=>c.property==='morphTargetInfluences');
  const times=[];
  for(let i=0;i<=frames;i++){
    place(Math.min(i,frames-1));
    // A line can be the only reason an otherwise neutral actor has face
    // shapes. Its first reaction can arrive well into the cut.
    if(rig.expression&&!expressions){
      for(const node of [...rig.expression.brows,...rig.expression.lips]){
        const property='morphTargetInfluences',name=node.name+'.'+property;
        channels.push({node,property,name,values:Array(i*node[property].length).fill(0),Track:T.NumberKeyframeTrack});
      }
      expressions=true;
    }
    times.push(i/fps);
    for(const c of channels){
      if(c.node===rig.frame&&c.property==='position')c.values.push(0,0,0);
      else if(c.property==='morphTargetInfluences')c.values.push(...c.node[c.property]);
      else c.values.push(...c.node[c.property].toArray());
    }
  }
  const tracks=channels.map(({name,values,Track})=>new Track(name,times,values));
  return new T.AnimationClip('Dialogue',frames/fps,tracks);
}
