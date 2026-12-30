import {StudioError} from '../studio-fields.mjs';
import {roles,outfit} from './costume.mjs';

// Only private level settings carry performance IDs. Every selected take is
// resolved in this project, including versions older than the first page.
export function readQuestCast(actors,p,genre,value){
  if(genre!=='quest')throw new StudioError('Cast travelers in an RPG quest.');
  if(value===null)return null;
  if(!value||typeof value!=='object'||Array.isArray(value)||
    Object.keys(value).some(role=>!roles.includes(role))||
    !roles.every(role=>!Object.hasOwn(value,role)?role==='keeper':
      (value[role]===null||typeof value[role]==='string'&&value[role].length===36)))
    throw new StudioError('Choose the performance for each quest role.');
  const result={};
  for(const role of roles){
    const id=value[role];
    if(role==='keeper'&&id==null)continue; // Preserve earlier three-role saves.
    result[role]=id===null?null:actors.open(p,id).id;
  }
  return roles.some(k=>result[k])?result:null;
}

export function questPlayers(actors,p,cursor,selected=null,offer=null){
  if(cursor!=='start'&&!/^[1-9][0-9]{0,15}$/u.test(cursor))throw new StudioError('Open the next page of performances.');
  const {rows,before}=actors.page(p,cursor==='start'?null:Number(cursor));
  const ids=new Set([...rows.map(r=>r.id),...Object.values(selected??{}).filter(Boolean),...(offer?[offer]:[])]);
  const options=[...ids].map(id=>{
    const {name,version,data}=actors.open(p,id);
    return {id,name,version,figure:outfit(data)};
  });
  return {options,before,selected};
}

export function travelerArt(actors,p,selected){
  if(!selected)return null;
  const cast={};
  for(const role of roles){
    const id=selected[role];
    if(id)cast[role]=outfit(actors.open(p,id).data);
  }
  return cast;
}
