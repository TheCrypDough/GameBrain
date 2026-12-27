// Time is counted in whole 24 fps frames. Choosing a route is a separate
// operation. A large tick can never spend the player's decision for them.
export const fps=24;
export const movieWaitSeconds=5;
export const routes=['left','right'];
export function endFrame(p){return p.handoff+p.reaction+p.payoff}
export function begin(p,mode){
  if(!['film','play'].includes(mode))throw new Error('Choose Film or Play.');
  return {mode,frame:0,branch:null,value:null,skipped:false};
}
function decide(p,state,branch){
  if(!routes.includes(branch))throw new Error('Choose an available response.');
  return {...state,branch,value:p[branch+'Value']};
}
export function tick(p,state,frames){
  if(!Number.isSafeInteger(frames)||frames<0)throw new Error('Use a whole number of frames.');
  const wait=state.mode==='play'&&state.branch===null;
  const frame=Math.min(wait?p.handoff:endFrame(p),state.frame+frames);
  const next={...state,frame};
  return state.mode==='film'&&frame>=p.handoff&&state.branch===null?decide(p,next,p.film):next;
}
export function skip(p,state){
  if(state.mode!=='play'||state.branch!==null||state.frame>=p.handoff)throw new Error('Skip the opening before making a choice.');
  return {...state,frame:p.handoff,skipped:true};
}
export function choose(p,state,branch){
  if(state.mode!=='play'||state.branch!==null||state.frame!==p.handoff)throw new Error('Wait until the audience has control.');
  return decide(p,state,branch);
}
export function readScene(p,state){
  const {frame,branch,mode,skipped,value}=state;
  const control=mode==='play'&&frame===p.handoff&&branch===null;
  const ended=frame>=endFrame(p);
  if(frame<p.reveal)return {stage:'opening',line:p.opening,clue:'',control,ended};
  if(frame<p.handoff||control)return {stage:control?'choice':'reveal',line:control&&skipped?p.reminder:p.line,
    clue:p.clue,control,ended};
  if(frame<p.handoff+p.reaction)return {stage:'reaction',line:p[branch+'Reply'],clue:p.echo,control,ended};
  // The later beat reads the world state left by the choice.
  const result=routes.find(key=>p[key+'Value']===value);
  return {stage:'payoff',line:result?p[result+'Later']:'',clue:'',control,ended};
}

export function trace(p,path,choice){
  let state=begin(p,path==='film'?'film':'play');
  if(path==='skip')state=skip(p,state);
  else if(path==='play'||path==='film')state=tick(p,state,p.handoff);
  else throw new Error('Choose a rehearsal path.');
  const encounter=readScene(p,state);
  if(path!=='film')state=choose(p,state,choice);
  const reply=readScene(p,state);
  const end=readScene(p,tick(p,state,p.reaction+p.payoff));
  return {path,observedControl:encounter.control,clue:encounter.clue,branch:state.branch,
    value:state.value,echo:reply.clue,paid:end.line};
}
