// A finding is a pair of changes in a short preview, never a sync verdict.
// Limit what can cross tabs to one project frame and a signed millisecond gap.
export function cueNote(raw,frame,rate){
  const parsed=/^(0|[1-9]\d{0,5})-([pm])(0|[1-9]\d{0,2})$/u.exec(raw);
  if(!parsed)return;
  const picture=Number(parsed[1]),delta=(parsed[2]==='m'?-1:1)*Number(parsed[3]);
  const video=(picture-frame)*1000/rate;
  if(!Number.isFinite(video)||Math.abs(video)>151||Math.abs(video+delta)>151)return;
  const gap=delta?Math.abs(delta)+' ms '+(delta>0?'later':'earlier'):'in the same millisecond';
  return 'The preview check found a brightness change at frame '+picture+' and a sound onset '+gap+'. These could be different events.';
}

export function inspectionRange(total,rate,at){
  if(!Number.isInteger(at)||at<0||at>=total)return;
  const frames=Math.min(rate,total);
  const first=Math.max(0,Math.min(at-Math.floor(frames/2),total-frames));
  return {first,until:first+frames,frames,fps:rate,mark:at};
}
