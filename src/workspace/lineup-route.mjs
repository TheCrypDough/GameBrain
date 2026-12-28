import {StudioError} from '../studio-fields.mjs';
import {guideFor} from '../production/plan.mjs';
import {labels} from './paths.mjs';
import {workflows} from './workflows.mjs';

function valid(ok){
  if(!ok)throw new StudioError('Choose a team lineup in this project.');
}

export function lineupView(store,project,query){
  const {lineups}=store.workflows,p=project.id;
  const id=query.get('open'),copy=query.get('copy'),kind=query.get('kind');
  const before=query.get('before'),piece=query.get('piece');
  valid(query.size===[id,copy,kind,before,piece].filter(k=>k!==null).length);
  if(id!==null||copy!==null){
    valid(query.size===1);
    const entry=lineups.open(p,id??copy);
    if(id!==null)return {entry};
    return {copy:entry,kind:entry.kind,title:entry.title,piece:entry.piece};
  }
  if(kind!==null)valid(Object.hasOwn(labels,kind)&&query.size===1);
  if(before!==null)valid(/^[1-9]\d{0,15}$/u.test(before));
  const selected=piece!==null?store.production.output(p,piece):null;
  const targets=selected?guideFor(selected).roles.filter(role=>workflows.has(role)):[];
  return {kind:kind??selected?.kind??(project.media==='content'?'short':project.media),piece,selected,targets,before,
    history:lineups.history(p,before===null?null:Number(before),piece)};
}

export function draftStep(book,p,query){
  const token=query.get('stage');
  valid(query.size===1+Number(query.has('from'))&&query.getAll('stage').length===1);
  const [id,index,...extra]=token.split('.');
  valid(!extra.length&&/^[1-9]\d?$/u.test(index));
  const lineup=book.lineups.open(p,id),position=Number(index),row=lineup.rows[position-1];
  valid(row);
  const {key,work}=row,previous=query.get('from');
  if(previous!==null)valid(lineup.rows.some(other=>other.position<position&&other.work?.id===previous));
  return {lineup,position,stage:{id,position,base:work?.id??null},
    ...(key.startsWith('@')?{solo:key.slice(1)}:{key})};
}
