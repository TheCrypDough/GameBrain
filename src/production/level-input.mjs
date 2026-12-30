// A rehearsal replays the same inputs through each editor's real rules.
// It has no storage, audio, progression or editor callbacks.
export const exercises={
  scroll:['Run right with full jumps','Run right with short hops','Run to the first drop'],
  stealth:['Stand still and follow the patrol','Run right, then up','Creep right, then up'],
  shooter:['Sweep the starting view and pulse','Move forward and pulse','Hold position and pulse'],
  life:['Let each resident choose','Both try to make something first','Both try to meet at noon'],
  quest:['Maker · first choice','Maker · second choice','Envoy · first choice','Envoy · second choice'],
  voxel:['Walk the route to every light']
};

export function inputAt(genre,exercise,i,data){
  if(genre==='scroll'){
    const phase=i%72;
    return {axis:1,press:exercise!==2&&phase===14,held:exercise===0&&phase>=14&&phase<62};
  }
  if(genre==='stealth'){
    if(!exercise)return {};
    return {axis:Number(i<120),vertical:i>=120&&i<240?-1:0,quiet:exercise===2};
  }
  if(genre==='shooter'){
    const turn=exercise===0?Math.cos(i*Math.PI/180)*data.turn*Math.PI/18000:0;
    return {fire:true,forward:exercise===1&&i<180?1:0,turn};
  }
  if(genre==='life'){
    const action=exercise===1&&i===0?'Make':exercise===2&&i===4?'Meet':'Auto';
    return [action,action];
  }
  throw Error('Choose a timed exercise.');
}

// Advances at the game's fixed tick rate, even on a slow screen. Reset and
// replay on a backwards seek. Retain only the current simulation state.
export function replayInputs({begin,step},genre,data,world,exercise){
  let state,index;
  return n=>{
    if(!state||n<index){
      state=genre==='life'?begin(data):begin(data,world);
      index=0;
    }
    while(index<n){
      const input=inputAt(genre,exercise,index++,data);
      if(genre==='life')step(data,state,input);
      else step(state,input);
    }
    return state;
  };
}
