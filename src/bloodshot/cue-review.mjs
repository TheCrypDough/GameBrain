import {createHash} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {cueReading} from './listening.mjs';
import {cueTrack} from './cue-track.mjs';

const stale=()=>new StudioError('The excerpt or sound changed. Review this preview again before saving.',409);
const hash=value=>createHash('sha256').update(value).digest('hex');

export function cueReview(fields,p,origin,details,files){
  const {cueAt,keep}=fields;
  const pin=cueAt!==undefined||keep!==undefined;
  if(pin&&(!details||!origin||keep===undefined||typeof cueAt!=='string'||!/^(?:0|[1-9]\d{0,5})$/u.test(cueAt)))
    throw new StudioError('Choose a frame from the sound preview before saving.');
  if(!details||!origin)return;
  return async({handle,range,project,current,bytes,envelope})=>{
    const {first,frames,fps,until}=range;
    if(frames<2||frames>Math.min(180,6*fps)||bytes>24*1024*1024||!envelope?.startsWith('v1.')){
      if(pin)throw stale();
      return {};
    }
    if(pin&&(+cueAt<first||+cueAt>=until))throw new StudioError('Choose a frame inside the preview.');
    const [width,height]=project.size;
    const cuts=[...new Set(project.clips.filter(c=>c.video!==false)
      .flatMap(c=>[c.at-first,c.at+c.duration-first]).filter(i=>i>0&&i<frames))].sort((a,b)=>a-b);
    const movie=await handle.readFile();
    current();
    if(movie.length!==bytes)throw stale();
    const digest=hash(movie);
    const proof=hash(JSON.stringify(['cue-v1',p,origin,first,frames,fps,width,height,cuts,digest,envelope]));
    const receipt={width,height,cuts,digest,proof};
    if(!pin)return {action:JSON.stringify(receipt)};
    // The ordinary playable-detail store validates proof, copy, span and
    // every editable pin before it writes. A retried save is idempotent.
    const track=cueTrack(receipt,range,+cueAt);
    const reading={...track,cueReading:cueReading(track,cuts,envelope),movie:movie.toString('base64')};
    const {id,version}=await details.start(files,p,{...origin,cue:+cueAt},reading,keep,current);
    return {saved:{id,version,link:'/studio/projects/'+p+'/content/details/'+id}};
  };
}
