import {extname} from 'node:path';
import {StudioError} from '../studio-fields.mjs';

export const clipFields=['from1','from2','from3','sound1','sound2','sound3'];
const invalid=()=>{throw new StudioError('Choose a pinned clip, a whole start frame and whether to keep its sound.')};
export function readChoices(fields){
  return [1,2,3].map(n=>{
    const value=fields['still'+n],from=fields['from'+n],sound=fields['sound'+n];
    if(!value.startsWith('clip:')){
      if(from!==undefined||sound!==undefined)invalid();
      return value;
    }
    if(from!==undefined&&!/^(0|[1-9]\d{0,5})$/u.test(from)||sound!==undefined&&sound!=='on')invalid();
    return {clip:value.slice(5),from:Number(from??0),sound:sound==='on'};
  });
}

export function clipPlan(choice,p,library){
  const {clip:id,from,sound}=choice;
  if(Object.keys(choice).length!==3||!['clip','from','sound'].every(key=>Object.hasOwn(choice,key))||
    typeof id!=='string'||!Number.isInteger(from)||from<0||from>999999||typeof sound!=='boolean')invalid();
  const {filename,sha256,size}=library.videoSource(p,id);
  const extension=extname(filename).toLowerCase();
  if(!['.mp4','.webm'].includes(extension))invalid();
  return {id,sha256,size,container:extension==='.mp4'?'mov':'matroska',from,sound};
}
