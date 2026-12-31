// Normalized selection, output pixels and frame numbers are the only
// coordinates we exchange. The browser and the renderer use the same box.
export function trackBox(width,height,x,y,size){
  const edge=Math.max(2,Math.round(Math.min(width,height)*size/200)*2);
  const left=Math.round(Math.max(0,Math.min(width-edge,x*width/1000-edge/2)));
  const top=Math.round(Math.max(0,Math.min(height-edge,y*height/1000-edge/2)));
  return [left,top,edge,edge];
}

// Surface endpoints are pixel centers and both ends must lie inside the frame.
export function surfaceBox(width,height,x,y,size){
  const edge=Math.min(width-1,height-1,Math.max(128,trackBox(width,height,x,y,size)[2]));
  const place=(total,where)=>Math.max(0,Math.min(total-edge-1,Math.round(total*where/1000-edge/2)));
  return [place(width,x),place(height,y),edge,edge];
}

export function trackingWindow(project,mark,selection){
  const match=typeof selection==='string'&&/^(0|[1-9]\d{0,2}|1000),(0|[1-9]\d{0,2}|1000),(12|20|32|48|64)(?:,(turn|plane|compare|surface))?$/u.exec(selection);
  const fps=Number(project.rate);
  if(!match||!Number.isInteger(mark)||mark<0||!Number.isInteger(fps)||fps<1)return;
  let from=0,to=Infinity,main=false;
  // Stop at picture changes, including a presenter appearing or leaving.
  // Audio cues are independent of the picture.
  for(const clip of project.clips){
    if(clip.video===false)continue;
    if(clip.track===0&&clip.at<=mark&&mark<clip.at+clip.duration)main=true;
    for(const boundary of [clip.at,clip.at+clip.duration]){
      if(boundary<=mark)from=Math.max(from,boundary);
      else to=Math.min(to,boundary);
    }
  }
  if(!main||to-from<2)return;
  const frames=Math.min(180,fps*6,to-from);
  const first=Math.max(from,Math.min(mark-Math.floor(frames/2),to-frames));
  const roi=(match[4]==='surface'?surfaceBox:trackBox)(...project.size,...match.slice(1,4).map(Number));
  return {first,until:first+frames,frames,fps,mark,roi,...match[4]&&{method:match[4]}};
}

// A browser may truncate an exact frame boundary to whole microseconds.
// Allow that fraction of a second on both 24 and 30 fps clocks.
export function pictureFrame(seconds,fps){
  return Math.floor((seconds+.000001)*fps);
}

export function clipRange(duration,mark,fps,seconds){
  const total=pictureFrame(duration,fps);
  if(!Number.isSafeInteger(total)||total<2||mark<0||mark>=total)return null;
  const frames=Math.min(total,seconds*fps);
  const first=Math.max(0,Math.min(mark-Math.floor(frames/2),total-frames));
  return {first,until:first+frames,frames,fps,mark};
}
