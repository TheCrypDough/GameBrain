import {move as report,playEvents} from '../levels/film.mjs';

// Match only committed game actions. Previewing a route or loading an
// editor replay never starts a movie. Hints, raw input and private words
// are not passed to the cinematic player.
export function eventsFor(key,action,state){
  if(!action||action==='start-over'||action==='undo')return [];
  const won=state.signal==='won',lost=state.signal==='lost';
  switch(key){
    case 'puzzle':
      return [state.steps===1?'first-switch':null,won?'solved':null].filter(Boolean);
    case 'tactics':
      if(action!=='confirm')return [];
      if(state.chosen==='wait')return state.exposed?['wait','exposed']:['wait'];
      return [state.exposed?'exposed':'safe'];
    case 'squad':
      if(lost)return ['missed-order'];
      return [action.startsWith('recall-')?'recall':null,won?'across':null].filter(Boolean);
    case 'survival':
      if(lost)return ['shortage'];
      if(action==='buy'||action==='save')return [action];
      return won?['home']:[];
    case 'runmap':
      if(action==='go'&&state.layout[state.at-1]==='Key')return ['key'];
      return ['claim','skip','unlock','restart','resume'].includes(action)?[action]:[];
    case 'racing':
      if(action==='reset')return ['rejoin'];
      if(action==='gear')return [];
      return state.miss?['missed-gate']:won?['lap']:state.progress.index===1?['first-gate']:[];
  }
  return [];
}

export function cut(key,action,state,resume){
  if(!action)return false;
  const type=action==='start-over'?'Restart':action==='undo'?'Undo':'Play';
  const result=state.signal==='won'?'Complete':state.signal==='lost'?'Setback':'In play';
  report(type,result);
  return playEvents(eventsFor(key,action,state),resume);
}
