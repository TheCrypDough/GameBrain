import {endFrame,readScene} from '../story-lab/rehearsal.mjs';

// Both branches can use the same closing camera moves. The gesture,
// reaction and payoff depend on the action the player actually takes.
export function storyRange(cues,clock){
  if(!cues)return null;
  const first=clock.shots.findIndex(s=>s.start===cues.handoff);
  const last=clock.shots.findIndex(s=>s.end===endFrame(cues));
  return first<0||last<first?null:{first,last};
}

export function followsStory(cues,clock,play){
  const range=storyRange(cues,clock);
  return !!range&&play.at+1===cues.handoff&&['left','right'].every(side=>{
    const route=play[side];
    return route.first===range.first&&route.last===range.last&&
      route.label===cues[side]&&route.reply===cues[side+'Reply'];
  });
}

export function storyCaptions(el,cues,clock){
  const panel=el('story'),label=el('beat'),line=el('caption'),clue=el('clue');
  let match,last;
  function display(title,text,hint=''){
    if(!panel.hidden&&last===title&&line.textContent===text&&clue.textContent===hint)return;
    last=label.textContent=title;
    line.textContent=text;
    clue.textContent=hint;
    panel.hidden=false;
  }
  return {
    bind(play){
      match=followsStory(cues,clock,play);
      if(!match)display('Adaptation','Story captions are off. The actions, results or timing changed.');
    },
    show(phase,frame,side,skipped){
      if(!match)return;
      if(phase==='ready')return display('Story Lab','Play to see the clue or take control to test the reminder.');
      const branch=['ending','done'].includes(phase)?side:null;
      const state={frame:phase==='move'?cues.handoff:frame,mode:'play',skipped,branch,
        value:branch?cues[branch+'Value']:null};
      const view=readScene(cues,state);
      const name={opening:'Opening',reveal:'The clue',choice:skipped?'After skip':'Your move',
        reaction:'Reaction',payoff:'Later'}[view.stage];
      display(name,view.line,view.clue);
    }
  };
}
