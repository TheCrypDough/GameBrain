import { fps, firstBell, secondBell, endFrame, shotLength } from './gust-motion.mjs';

export const offsetLabel = frame => {
  const delta=frame-secondBell;
  if (delta===0) return 'On the second bell';
  const n=Math.abs(delta);
  return n+(n===1?' frame ':' frames ')+(delta<0?'before':'after');
};

export function caption(frame,trigger) {
  const chime=frame>=secondBell ? (frame<secondBell+28 ? 'Second bell' : '') :
    (frame>=firstBell && frame<firstBell+28 ? 'First bell' : '');
  const turn=trigger===null ? -1 : frame-trigger;
  const pose=turn<0 ? (frame>=secondBell ? 'Mina waits' : '') : turn<26 ? 'Mina turns in a gust' : 'Mina looks to starboard';
  return [chime,pose].filter(Boolean).join(' · ') || 'Rain on deck';
}

export function timing() {
  let mode='film', state='ready', cue=secondBell, start=0, offset=0;
  let number=0, change=null;
  // Keep an uninterrupted timeline. At the second bell the camera can
  // change, but the character never moves without another gesture.
  function release(frame, cause) {
    mode='game';
    change={frame,cause};
  }
  const takes=[];
  function at(now) {
    const seconds=offset+(state==='running' ? Math.max(0,now-start)/1000 : 0);
    const elapsed=Math.floor(seconds*fps+1e-7);
    if (mode==='intro' && elapsed>=secondBell) release(secondBell,'bell');
    const waiting=cue===null && mode==='game';
    const length=waiting ? Math.max(elapsed+1,endFrame) : shotLength(cue);
    if(state==='running' && !waiting && elapsed>=length){
      offset=(length-1)/fps;
      state='ended';
    }
    return {mode,state,cue,length,...(change && {change}),frame:Math.min(elapsed,length-1),seconds:state==='ended'?offset:seconds};
  }
  function play(now, kind, take) {
    if (kind==='replay' && !takes.includes(take)) return at(now);
    mode=kind;
    change=kind==='replay'?take.change??null:null;
    cue=mode==='film' ? secondBell : mode==='replay' ? take.frame : null;
    state='running'; start=now; offset=0;
    return at(now);
  }
  // A directed test is never a player's turn. A silent wait ends with the
  // shot, and a long delay starts three seconds before the movement.
  function exercise(now,frame) {
    if (frame!==null && (!Number.isSafeInteger(frame) || frame<0 || frame>999999999)) return at(now);
    change=null;
    mode='exercise';
    cue=frame;
    state='running';
    start=now;
    offset=exerciseStart();
    return at(now);
  }
  const exerciseStart=()=>mode==='exercise' && cue!==null && cue>=endFrame ? cue/fps-3 : 0;
  function pause(now) {
    const current=at(now);
    if(state==='running'){
      offset=current.seconds;
      state='paused';
    }
    return at(now);
  }
  function resume(now) {
    if(state==='ended') offset=exerciseStart();
    state='running';
    start=now;
    return at(now);
  }
  function seek(now,frame) {
    if ((cue!==null || mode==='exercise') && Number.isInteger(frame) && frame>=0 && frame<shotLength(cue)) {
      state='paused';
      offset=frame/fps;
    }
    return at(now);
  }
  function skip(now) {
    const view=at(now);
    if (view.mode==='intro' && view.state==='running') release(view.frame,'skip');
    return at(now);
  }
  function turn(now,secured) {
    if (mode==='game' && cue===null && state==='running') {
      cue=at(now).frame;
      takes.push({number:++number,frame:cue,secured,...(change && {change})});
      if (takes.length>2) takes.shift();
    }
    return at(now);
  }
  return {at, play, exercise, skip, turn, pause, resume, seek, takes};
}
