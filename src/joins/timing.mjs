// Shared with the local render worker. Round the boundaries of the whole
// edit. Only the last frame must last through the final cue.
export function cutFrameCount(milliseconds, rate, end = true) {
  return end ? Math.ceil((milliseconds - 0.5) * rate / 1000) : Math.round(milliseconds * rate / 1000);
}

// A suggested edit rate for untagged clips, never a camera measurement.
// Retain the standard 30 fps when both grids fit or neither does.
export function defaultEditRate(clips,savedRate){
  return savedRate??(editClock(clips,24).exact&&!editClock(clips,30).exact?24:30);
}

// A cut can use several disjoint pieces of the same shot. Seven frames
// at 24 fps can be written as either 291 or 292 ms. If every endpoint
// came from the frame grid, recover those integers before adding them.
// Preserve the millisecond clock for hand-entered, off-grid times.
export function editClock(clips,rate){
  const frame=ms=>Math.round(ms*rate/1000);
  const aligned=ms=>Math.round(frame(ms)*1000/rate)===ms;
  const exact=clips.every(c=>aligned(c.start_ms)&&aligned(c.end_ms));
  let time=0,frames=0;
  const shots=clips.map((c,i)=>{
    const first=frames;
    time+=c.end_ms-c.start_ms;
    frames=exact?first+frame(c.end_ms)-frame(c.start_ms):cutFrameCount(time,rate,i===clips.length-1);
    return {first,until:frames};
  });
  return {time,frames,exact,shots};
}

// When a saved boundary came from a whole frame (e.g. 8f = 333ms),
// keep it on that grid. Retain any offset the creator entered by hand.
function move(ms,frames,rate){
  const at=Math.round(ms*rate/1000);
  const time=f=>Math.round(f*1000/rate);
  return ms+time(at+frames)-time(at);
}

export const blankTrims=clips=>clips.slice(1).map(()=>[0,0]);

export function limits(clips,trims,rate,index){
  const a=clips[index],b=clips[index+1];
  const start=move(a.start_ms,trims[index-1]?.[1]??0,rate);
  const end=move(b.end_ms,-(trims[index+1]?.[0]??0),rate);
  function max(ms,dir,bound){
    let n=Math.max(0,Math.floor((Math.abs(bound-ms)-100)*rate/1000));
    const valid=k=>(bound-move(ms,dir*k,rate))*dir>=100;
    while(n>0&&!valid(n))n--;
    while(valid(n+1))n++;
    return n;
  }
  return [max(a.end_ms,-1,start),max(b.start_ms,1,end)];
}

export function trimmed(clips,trims,rate){
  if(![24,30].includes(rate)||clips.length<2||!Array.isArray(trims)||trims.length!==clips.length-1||
    !trims.every(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=108000)))return;
  const shots=[];
  for(let i=0;i<clips.length;i++){
    const c=clips[i],start_ms=move(c.start_ms,trims[i-1]?.[1]??0,rate);
    const end_ms=move(c.end_ms,-(trims[i]?.[0]??0),rate);
    if(end_ms-start_ms<100)return;
    shots.push({...c,start_ms,end_ms});
  }
  const clock=editClock(shots,rate);
  return {shots:shots.map((c,i)=>({...c,...clock.shots[i]})),time:clock.time,frames:clock.frames};
}

export function trackWarning(tracks,time){
  if(tracks.captionEnd>time)return 'A caption would run past the new ending.';
  if(tracks.cueEnd>time)return 'A sound cue would run past the new ending.';
  return '';
}
