// Carry the decision into your game here. A replay can make a new choice.
// Watching a film also has a result. Check mode before changing a game save.
export function connectStory(scene,receive){
  let sent=false;
  return ({stage,mode,branch,skipped})=>{
    if(stage==='opening')sent=false;
    if(sent||!branch||!['reaction','payoff'].includes(stage))return;
    sent=true;
    receive({mode,branch,skipped,action:scene[branch],value:scene[branch+'Value'],later:scene[branch+'Later']});
  };
}
