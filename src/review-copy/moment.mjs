import {editClock} from '../joins/timing.mjs';

export function pictureDuration({clips,frameRate}){
  if(frameRate===24||frameRate===30)return Math.ceil(editClock(clips,frameRate).frames*1000/frameRate-.5);
  return clips.reduce((ms,clip)=>ms+clip.end_ms-clip.start_ms,0);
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
