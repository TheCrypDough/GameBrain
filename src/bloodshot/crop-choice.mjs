import {createHash} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {readFraming} from './framing-spec.mjs';
import {renderCrop} from './reframe-render.mjs';
import {availability,within} from './detail-window.mjs';

const wrongSource=()=>new StudioError('Reopen the saved camera take with its original source clip.',409);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

// Keep the raw matches separate from the creator’s corrections. A camera can
// keep moving when there is no mark. Its center is never evidence of a clue.
export function inCrop(track,positions,{width,height,moves}){
  function place(p,i){
    if(!p)return null;
    const x=p.x-moves[i][0],y=p.y-moves[i][1];
    if(!(x>=0&&y>=0&&x<width&&y<height))return null;
    return {...p,x:Math.round(x*1000)/1000,y:Math.round(y*1000)/1000};
  }
  const points=track.points.map(place);
  const path=positions.map((edit,i)=>{
    if(!edit)return edit;
    const p=place({x:edit[0],y:edit[1]},i);
    return p?[p.x,p.y,edit[2]]:null;
  });
  // The tracking box is defined at the original reference frame.
  let roi;
  if(track.roi){
    const [left,top]=moves[track.mark-track.first];
    const [x,y,w,h]=track.roi;
    const a=Math.max(0,x-left),b=Math.max(0,y-top);
    const right=Math.min(width,x+w-left),bottom=Math.min(height,y+h-top);
    if(right>a&&bottom>b)roi=[a,b,right-a,bottom-b];
  }
  return {points,path,roi};
}

function prepare(record,kind,library,p){
  const {settings,track,origin,row}=record;
  const input=JSON.stringify({...settings,proof:track.proof});
  const {plan}=readFraming(input,track);
  let positions=settings.path,span,copy;
  if(kind==='original'&&origin.kind==='detail'){
    const prior=library.playable.source(p,origin.id);
    if(prior.media.id!==record.media.id||prior.track.proof!==track.proof)throw wrongSource();
    positions=prior.positions;
    span=prior.span;
    copy=prior.row.copy;
  }else if(!['camera','empty'].includes(kind))throw new StudioError('Choose a starting path for this shot.');
  const cleared=kind==='empty';
  // When the camera was redirected, old tracking points may refer
  // to a completely different subject. Offer only the camera's pins.
  const pins=kind==='camera'&&settings.camera==='keys';
  if(pins)positions=positions.map(pin=>pin?.[2]==='pin'?pin:null);
  const mapped=pins?{...track,roi:undefined,points:Array(track.frames).fill(null)}:track;
  const {points,path,roi}=cleared?{points:Array(track.frames).fill(null),path:Array(track.frames).fill(false)}:
    inCrop(mapped,positions,plan);
  const {first,mark,frames,fps}=track;
  const {width,height}=plan;
  const motion={first,mark,frames,fps,width,height,points,roi};
  const active=within(path,span).map((pin,i)=>pin===false?points[i]:pin);
  const n=within(positions,span).filter((pin,i)=>pin===false?track.points[i]:pin).length;
  const {count,longest}=availability(active);
  const stats={kind,count,longest,lost:cleared?0:n-count};
  return {motion,path,span,copy,stats,plan,title:row.title};
}

export function playOptions(record,library,p){
  const kinds=record.origin.kind==='detail'?['original','camera','empty']:['camera','empty'];
  const {track:{fps,frames},row}=record;
  const choices=kinds.map(kind=>prepare(record,kind,library,p).stats);
  return {row,fps,frames,choices,pins:record.settings.camera==='keys'};
}

export async function playableCrop({dir,ffmpeg,signal,library,libraryFiles,p,current},record,fields){
  const {start,keep}=fields;
  const {motion,path,span,copy,stats,plan,title}=prepare(record,start,library,p);
  const {bytes,sound}=await renderCrop(dir,ffmpeg,signal,record.track,plan,record.settings.sound==='source');
  current();
  const origin={kind:'camera',id:record.row.id,start};
  const digest=hash(bytes);
  const proof=hash(JSON.stringify([origin,record.track.proof,digest,motion,path,span]));
  const reading={...motion,digest,proof,movie:bytes.toString('base64')};
  if(keep===undefined)return {...reading,path,span,copy,stats,sound,title};
  const saved=await library.playable.start(libraryFiles,p,origin,reading,keep,current);
  current();
  return {...saved,link:'/studio/projects/'+p+'/content/details/'+saved.id};
}
