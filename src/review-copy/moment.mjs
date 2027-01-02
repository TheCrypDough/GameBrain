import {editClock} from '../joins/timing.mjs';

export function pictureDuration({clips,frameRate}){
  if(frameRate===24||frameRate===30)return Math.ceil(editClock(clips,frameRate).frames*1000/frameRate-.5);
  return clips.reduce((ms,clip)=>ms+clip.end_ms-clip.start_ms,0);
}

// Replays and sound comparisons share the same picture boundaries as
// timed Canvas notes. Legacy cuts without a frame rate use source time.
export function pictureStarts({clips,frameRate:rate}){
  if(rate===24||rate===30)
    return editClock(clips,rate).shots.map(({first})=>Math.round(first*1000/rate));
  let next=0;
  return clips.map(c=>{
    const start=next;
    next+=c.end_ms-c.start_ms;
    return start;
  });
}

// Never borrow another shot’s instructions on a repeat. On old
// screenings only retain an unambiguous, unchanged positional match.
export function cueShots(board,clips,placements){
  const same=(shot,clip)=>shot?.video?.id===clip.version_id&&shot.video.start===clip.start_ms&&shot.video.end===clip.end_ms;
  return clips.map((clip,i)=>{
    if(placements){
      const slot=placements.get(clip.id);
      if(!slot||slot.board!==board.id||slot.version!==board.version||slot.video!==clip.version_id)return;
      const shot=board.shots.find(s=>s.id===slot.shot);
      return same(shot,clip)?shot:undefined;
    }
    const shot=board.shots[i];
    if(same(shot,clip)&&board.shots.filter(s=>same(s,clip)).length===1&&clips.filter(c=>same(shot,c)).length===1)
      return shot;
  });
}

// A viewer's position is rounded to the nearest millisecond. The picture
// follows cumulative frame boundaries, even when the source times don't.
// Keep the note time independent of where the corresponding shot begins.
export function screenedMoment({clips,frameRate:rate},ms){
  if(rate===24||rate===30){
    const clock=editClock(clips,rate);
    const frame=Math.floor((ms+.5)*rate/1000);
    const index=clock.shots.findIndex(shot=>frame<shot.until);
    if(index<0)return;
    const {first}=clock.shots[index],clip=clips[index];
    const offset=ms-Math.round(first*1000/rate);
    return {clip:index+1,sourceMs:Math.min(clip.end_ms-1,clip.start_ms+Math.max(0,offset)),
      // Bloodshot takes a millisecond offset and rounds down to a frame.
      focus:{rate,frame,offset:Math.ceil((frame-first)*1000/rate)}};
  }
  // Legacy screenings have no recorded frame grid.
  let time=0;
  for(const [i,clip] of clips.entries()){
    const end=time+clip.end_ms-clip.start_ms;
    if(ms<end)return {clip:i+1,sourceMs:clip.start_ms+ms-time};
    time=end;
  }
}

export function samePicture(original,copy){
  return original.length===copy.length&&original.every((clip,i)=>['version_id','sha256','start_ms','end_ms'].every(k=>clip[k]===copy[i][k]));
}
