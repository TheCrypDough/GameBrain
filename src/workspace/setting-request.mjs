import {StudioError} from '../studio-fields.mjs';
import {choiceFields,lockLimit} from './decisions.mjs';
import {workflows as templates} from './workflows.mjs';
import {suggestedPasses,suggestConnections} from './connections/suggest.mjs';

// A direction from an editor always starts as a new reviewable workflow.
// Only the creator's words and explicitly fixed menu choices enter the plan.
export function settingRequest(key,subject){
  const template=templates.get(key);
  const {lead,goal,test,jobs}=template;
  const menus=choiceFields(template).filter(item=>item.options)
    .map(({role,key,label,options})=>({role,key,label,options}));
  const keys=['request','brief',...menus.map(item=>'keep-'+item.key)];
  function save(workflows,p,fields){
    const keep=[];
    for(const item of menus){
      const held=fields['keep-'+item.key];
      if(held==='')continue;
      if(!item.options.includes(held))throw new StudioError('Choose a setting from its own menu.');
      keep.push([item.role,item.key,held]);
    }
    if(keep.length>lockLimit)throw new StudioError('Keep up to '+lockLimit+' settings.');
    if(typeof fields.brief!=='string'||!fields.brief.trim())throw new StudioError('Describe the '+subject+' first.');
    const plan={key,lead,goal,test,jobs,brief:fields.brief.trim(),
      passes:suggestedPasses(suggestConnections(template)),...(keep.length&&{keep})};
    return workflows.save(p,{request:fields.request,parent:null,plan}).id;
  }
  return {menus,keys,save};
}
