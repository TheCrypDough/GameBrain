import {StudioError} from '../studio-fields.mjs';

// The link suggests a clip and a time. A GET never proves footage, makes a
// shot, or records a review. A save still checks the pin, bytes and duration.
const uuid='[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
const code=new RegExp('^('+uuid+')\\.(0|[1-9]\\d{0,5})\\.(24|25|30|48|50|60)\\.([1-9]\\d{0,5})$','u');
const invalid=()=>new StudioError('Choose a clip from this project and a frame inside it.');

function timing(token){
  const parts=code.exec(token);
  if(!parts)return;
  const [frame,fps,frames]=parts.slice(2).map(Number);
  const end=Math.floor(1000*frames/fps);
  if(end<100||end>3600000||frame>=frames)return;
  // A millisecond just inside the frame, even at a fractional boundary.
  return {token,clip:parts[1],frame,fps,frames,end,ms:Math.ceil(1000*frame/fps)};
}

export function takeLink(p,version,frame,fps,frames){
  const token=[version,frame,fps,frames].join('.');
  return timing(token)?{take:'/studio/projects/'+p+'/content/takes?from='+token}:{};
}

export function fromPin(store,p,query){
  const source=timing(query.get('from'));
  if(!source||query.size!==(query.has('take')?2:1))throw invalid();
  const {title,label,asset_id}=store.library.videoSource(p,source.clip);
  return {...source,title,label,asset:asset_id};
}

export function includesCue(row,source){
  return source&&row.file===source.clip&&row.start_ms<=source.ms&&source.ms<row.end_ms;
}

export function draftCue(rows,anchor,source,id){
  const row=rows.find(r=>r.id===id);
  if(!row||row.version!==anchor.version||!includesCue(row,source))throw invalid();
  // A bookmarked suggestion must never override a decision.
  if(!row.review)return {...source,id,mark:source.ms-row.start_ms};
}
