import {StudioError} from '../studio-fields.mjs';
import {auditionLine} from '../voice-direction.mjs';
import {dialogueCues} from './format.mjs';
import {readScriptSelection,scriptHref} from './shots.mjs';

export function scriptReading(db,p,path,history=false){
  const pin=readScriptSelection(db,p,path,history);
  const {revision,key,start,end}=pin;
  const {body}=db.prepare('SELECT body FROM screenplay_scene WHERE revision=? AND key=?').get(revision,key);
  const cue=dialogueCues(body).find(v=>v.start===start&&v.end===end);
  if(!cue||!cue.name||cue.name.length>80||cue.text!==pin.excerpt)
    throw new StudioError('Choose a complete spoken line with a character name of up to 80 characters.',409);
  return {name:cue.name,line:auditionLine(cue.text),scriptCue:path,
    script:{current:pin.current,version:pin.version,link:scriptHref('/studio/projects/'+p,pin)}};
}
