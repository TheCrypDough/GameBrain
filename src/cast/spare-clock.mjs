// Both versions use the same edit and radio performance. Frames 96–191
// accept one decision. At frame 192 the window has already closed.
export const rate=24;
export const line=60;
export const first=96;
export const cutoff=192;
export const pulse=254;
export const length=336;

export function spareClock() {
  let version,phase,mark,position,outcome,unlimited;
  function reset() {
    version='watch';
    phase='ready';
    mark=0;
    position=0;
    outcome=null;
    unlimited=false;
  }
  reset();
  function state(time) {
    if (!Number.isFinite(time)) throw new RangeError('A finite clock time is required.');
    if (phase==='running') {
      const elapsed=Math.max(0,time-mark);
      mark=Math.max(mark,time);
      position=Math.min(length,position+elapsed*rate/1000);
      if (version==='play' && !outcome && position>=cutoff-1e-8) {
        if (unlimited) {
          position=cutoff-1;
          phase='holding';
        } else outcome={action:'timeout',at:cutoff};
      }
      if(position>=length-1e-8) {
        position=length;
        phase='ended';
      }
    }
    const frame=Math.min(length-1,Math.floor(position+1e-8));
    const choosing=version==='play' && !outcome && frame>=first &&
      (phase==='running'||phase==='holding');
    return {version,phase,frame,position,choosing,unlimited,outcome:outcome&&{...outcome}};
  }
  return {
    state,
    start(mode,time,wait=false) {
      if(!['play','watch'].includes(mode)||!Number.isFinite(time))throw new RangeError('Choose Watch or Play.');
      reset();
      version=mode;
      unlimited=mode==='play'&&wait===true;
      mark=time;
      phase='running';
      return state(time);
    },
    choose(action,time) {
      const now=state(time);
      if (now.choosing && (action==='turn'||action==='stay')) {
        outcome={action,at:now.frame};
        mark=time;
        phase='running';
      }
      return state(time);
    },
    pause(time) {
      state(time);
      if (phase==='running')phase='paused';
      return state(time);
    },
    resume(time) {
      if (phase==='paused') {mark=time;phase='running';}
      return state(time);
    },
    reset(){reset();return state(0);}
  };
}

export function shot(frame,outcome,cut=false) {
  const age=outcome?.action==='turn'?frame-outcome.at:-1;
  const x=Math.max(0,Math.min(1,age/46));
  const view=cut?Number(age>=1):x*x*x*(10+x*(-15+6*x));
  return {view,age,behind:view>.91};
}

export function subtitle(frame,behind) {
  if (frame<40)return '[Rain against the glass]';
  if(frame>=line-8 && frame<line+23)return 'Radio · “Wait.”';
  if(frame>=pulse-1 && frame<pulse+39)return behind?'[The second set answers]':'[Two tones behind you]';
  return '';
}
