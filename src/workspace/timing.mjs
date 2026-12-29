// A single button-down edge. The frame of contact is inclusive. A press
// used for Skip is consumed by the film and cannot act again in gameplay.
export function trial(cue,tap,buffer,skip){
  if(skip)return {outcome:'skip',trigger:null};
  if(tap>=cue)return {outcome:'live',trigger:tap};
  if(cue-tap<=buffer)return {outcome:'queued',trigger:cue};
  return {outcome:'early',trigger:null};
}

export function trialText(result){
  switch(result.outcome){
    case 'skip':return 'Skip consumes the press. A new press is needed to act.';
    case 'live':return 'In control. Act once on frame '+result.trigger+'.';
    case 'queued':return 'Buffered. Act once on frame '+result.trigger+'.';
    case 'early':return 'Too early. No action.';
  }
}

export function compare({proposed,cue,mode,tap,buffer,skip}){
  const gap=cue-proposed;
  const change=gap===0?'Same frame':Math.abs(gap)+' frame'+(Math.abs(gap)===1?'':'s')+(gap<0?' earlier':' later');
  if(mode==='film')return {change,a:'Cue at '+proposed+'.',b:'Cue at '+cue+'.'};
  const a=trial(proposed,tap,buffer,skip),b=trial(cue,tap,buffer,skip);
  return {change,a:trialText(a),b:trialText(b),input:{a,b}};
}

export function summary(state){
  const {frames,fps,proposed,cue,tap,buffer,skip,mode}=state;
  const {change,input}=compare(state);
  const span=`Frames 0–${frames-1} at ${fps} fps. Proposed cue ${proposed}. Test cue ${cue} (${change.toLowerCase()}).`;
  if(mode==='film')return span;
  const expected=({trigger,outcome})=>outcome==='skip'?'Expect no action because Skip consumed the press.':
    trigger===null?'Expect no action because the press expired.':'Expect one action on '+trigger+'.';
  const last=skip?'':`Last eligible cue in the shot is ${Math.min(frames-1,tap+buffer)}. `;
  return `Both trials use frames 0–${frames-1} at ${fps} fps. Press on ${tap} with a ${buffer}-frame buffer. ${last}`+
    `A (proposal), control starts at ${proposed}. ${expected(input.a)} B (test), control starts at ${cue}. ${expected(input.b)}`;
}

export function instant(frame,fps){
  return Number((frame/fps).toFixed(6));
}

// Display only a bounded local window. The scrubber covers the full shot.
export function windowAt(frame,frames,width){
  const count=Math.min(frames,Math.max(5,Math.floor((width-30)/40)));
  const first=Math.max(0,Math.min(frames-count,frame-Math.floor(count/2)));
  return {count,first};
}
