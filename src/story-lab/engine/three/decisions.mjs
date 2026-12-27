import {connectStory} from './game.mjs';

// One event when an action takes effect. Send the completed playthrough
// separately so a changed mind never commits a partial route to a game.
export function decisions({scenes,next},receive,finish){
  let active,history=[];
  return {
    onScene(index){
      if(index===0)history=[];
      active=connectStory(scenes[index],result=>{
        const destination=index===0?next[result.branch]:null;
        const move={...result,index,destination};
        history.push(move);
        receive({...move});
      });
    },
    onCue(index,cue){active(cue)},
    onComplete(route){
      finish({route,choices:history.map(move=>({...move}))});
    }
  };
}
