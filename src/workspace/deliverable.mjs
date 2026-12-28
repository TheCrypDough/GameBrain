import {roleSkill} from '../role-skills.mjs';
import {earlierCelJob} from '../cels/target.mjs';
import {workflows} from './workflows.mjs';
import {fieldList,workShape} from './contribution.mjs';
import {craftId} from './crafts/index.mjs';

export function expectedShape(key,id,job){
  // Earlier untouched assignments keep their original editor formats.
  const stock=workflows.get(key)?.jobs.find(([role])=>role===id)?.[1];
  const old=key==='cel'&&id==='cel-animator'&&job===earlierCelJob;
  if(old||job===stock)return workShape(key,id,true);
  if(job===roleSkill(id).purpose)return craftId(id)??'piece';
  return 'piece';
}
export function promised(shape){
  return fieldList(shape).slice(0,-2).map(([,label])=>label).join(' · ');
}
