import {preciseShape} from './precise.mjs';
import {meetingJobs,tableJobs} from './meeting-roles.mjs';
import {lessonJob} from './teaching.mjs';
import {roleSkill} from '../role-skills.mjs';
import {matchShape} from '../bloodshot/camera-checks.mjs';
import {letterShape} from '../bloodshot/lettering-jobs.mjs';
import {practiceShape} from '../bloodshot/print-checks.mjs';
import {trialShape} from '../encounter/qa-roles.mjs';
import {earlierPlatform} from '../levels/roles.mjs';
import {earlierPatrol} from '../patrol/roles.mjs';
import {earlierQuest} from '../quest/roles.mjs';
import {earlierWardrobe} from '../figure/wardrobe.mjs';
import {earlierOnline} from '../quest/party-roles.mjs';
import {earlierVoxel} from '../voxel/roles.mjs';
import {earlierLife} from '../life/roles.mjs';
import {earlierRange} from '../range/roles.mjs';
import {earlierEncounter} from '../encounter/roles.mjs';
import {earlierJobs} from '../figure/roles.mjs';
import {priorMiniature} from '../light-table/role.mjs';
import {originalJobs} from '../systems/recipes.mjs';
import {earlierCelJob} from '../cels/target.mjs';
import {workflows} from './workflows.mjs';
import {fieldList,workShape} from './contribution.mjs';
import {encounterJobs} from '../figure/inside-roles.mjs';
import {craftId} from './crafts/index.mjs';

export function expectedShape(key,id,job){
  if(key==='solo'&&job===lessonJob)return 'lesson';
  if(key==='edit-round')return 'editRequest';
  if(key==='solo'&&preciseShape(job))return preciseShape(job);
  // Earlier untouched assignments keep their original editor formats.
  const stock=workflows.get(key)?.jobs.find(([role])=>role===id)?.[1];
  if(key==='takeover'&&encounterJobs.some(([role,task])=>id===role&&task===job))return workShape(key,id,true);
  if(key==='platefit'&&matchShape(id,job))return matchShape(id,job);
  if(key==='titlemove'&&letterShape(id,job))return letterShape(id,job);
  if(key==='teach'&&practiceShape(id,job))return practiceShape(id,job);
  if(key==='debug'&&trialShape(id,job))return trialShape(id,job);
  const old=key==='cel'&&id==='cel-animator'&&job===earlierCelJob;
  if(key==='quest'&&Object.hasOwn(earlierQuest,id)&&job===earlierQuest[id])return craftId(id)??'piece';
  if(key==='wardrobe'&&Object.hasOwn(earlierWardrobe,id)&&job===earlierWardrobe[id])return craftId(id)??'piece';
  if(key==='online'&&Object.hasOwn(earlierOnline,id)&&job===earlierOnline[id])return craftId(id)??'piece';
  if(key==='voxel'&&Object.hasOwn(earlierVoxel,id)&&job===earlierVoxel[id])return craftId(id)??'piece';
  if(key==='life'&&Object.hasOwn(earlierLife,id)&&job===earlierLife[id])return craftId(id)??'piece';
  if(key==='shooter'&&Object.hasOwn(earlierRange,id)&&job===earlierRange[id])return craftId(id)??'piece';
  if(key==='stealth'&&Object.hasOwn(earlierPatrol,id)&&job===earlierPatrol[id])return craftId(id)??'piece';
  if(key==='scroll'&&Object.hasOwn(earlierPlatform,id)&&job===earlierPlatform[id])return craftId(id)??'piece';
  if(key==='combat'&&Object.hasOwn(earlierEncounter,id)&&job===earlierEncounter[id])return craftId(id)??'piece';
  if(key==='miniature'&&Object.hasOwn(priorMiniature,id)&&job===priorMiniature[id])return craftId(id)??'piece';
  if(key==='animate'&&Object.hasOwn(earlierJobs,id)&&job===earlierJobs[id])return craftId(id)??'piece';
  if(key==='systems'&&Object.hasOwn(originalJobs,id)&&job===originalJobs[id])return craftId(id)??'piece';
  if(key==='meeting'&&Object.hasOwn(meetingJobs,id)&&(job===meetingJobs[id]||Object.hasOwn(tableJobs,id)&&job===tableJobs[id]))return workShape(key,id,true);
  if(old||job===stock)return workShape(key,id,true);
  if(job===roleSkill(id).purpose)return craftId(id)??'piece';
  return 'piece';
}
export function promised(shape){
  return fieldList(shape).slice(0,-2).map(([,label])=>label).join(' · ');
}
