import {StudioError} from '../studio-fields.mjs';
import {proposals} from '../figure/proposals.mjs';
import {choiceFields,lockLimit} from '../workspace/decisions.mjs';
import {menuHints} from '../workspace/menu-hints.mjs';
import {workflows as templates} from '../workspace/workflows.mjs';
import {suggestedPasses,suggestConnections} from '../workspace/connections/suggest.mjs';
import {landContract} from './roles.mjs';

export function landscapeCrew(workflows,p,query){
  if(!query.size)return null;
  const id=query.get('from');
  if(query.size!==1||!id||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id))
    throw new StudioError('Open one landscape workflow.');
  const {plan}=workflows.open(p,id);
  if(plan.key!=='habitat')throw new StudioError('Choose a landscape direction crew.');
  const details=workflows.details(p,id);
  const runs=proposals(details.threads,landContract,menuHints(plan.brief,choiceFields(plan)));
  return {id,runs};
}

const template=templates.get('habitat');
export const landMenus=choiceFields(template).filter(item=>item.options).map(({role,key,label,options})=>({role,key,label,options}));
export const requestKeys=['request','brief',...landMenus.map(item=>'keep-'+item.key)];
export function requestLand(workflows,p,fields){
  const {lead,goal,test,jobs}=template;
  const keep=[];
  for(const item of landMenus){
    const held=fields['keep-'+item.key];
    if(held==='')continue;
    if(!item.options.includes(held))throw new StudioError('Choose a landscape setting from its own menu.');
    keep.push([item.role,item.key,held]);
  }
  if(keep.length>lockLimit)throw new StudioError('Keep up to '+lockLimit+' settings.');
  if(typeof fields.brief!=='string'||!fields.brief.trim())throw new StudioError('Describe the landscape first.');
  const plan={key:'habitat',lead,goal,test,jobs,brief:fields.brief.trim(),
    passes:suggestedPasses(suggestConnections(template)),...(keep.length&&{keep})};
  return workflows.save(p,{request:fields.request,parent:null,plan}).id;
}
