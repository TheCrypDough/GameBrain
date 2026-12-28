import {StudioError} from '../studio-fields.mjs';
import {proposals} from '../figure/proposals.mjs';
import {choiceFields} from '../workspace/decisions.mjs';
import {menuHints} from '../workspace/menu-hints.mjs';
import {settingRequest} from '../workspace/setting-request.mjs';
import {moveContract} from './move-roles.mjs';
import {landContract} from './roles.mjs';

export function landscapeCrew(workflows,p,query,expected){
  if(!query.size)return null;
  const id=query.get('from');
  if(query.size!==1||!id||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id))
    throw new StudioError('Open one landscape workflow.');
  const {plan}=workflows.open(p,id);
  if(!['habitat','flyover'].includes(plan.key)||expected&&plan.key!==expected)throw new StudioError('Choose a landscape direction crew.');
  const details=workflows.details(p,id);
  const runs=proposals(details.threads,plan.key==='flyover'?moveContract:landContract,menuHints(plan.brief,choiceFields(plan)));
  return {id,runs,key:plan.key};
}

const terrain=settingRequest('habitat','landscape');
const camera=settingRequest('flyover','camera move');
export const landMenus=terrain.menus,cameraMenus=camera.menus;
export const requestKeys=terrain.keys,cameraKeys=camera.keys;
export function requestLand(workflows,p,fields,film=false){
  return (film?camera:terrain).save(workflows,p,fields);
}
