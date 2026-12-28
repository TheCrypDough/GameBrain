import {createHash} from 'node:crypto';
import {readRules} from './rules.mjs';
import {makerShapes,recipeForms} from './recipes.mjs';

// Never splice different assignments, revisions or crew runs together.
export function assemble(thread){
  if(!thread.mission||thread.revision)return null;
  const fields={},credits=[];
  for(const [role,shape] of Object.entries(makerShapes)){
    const matches=thread.tasks.filter(t=>t.role===role&&t.contribution?.shape===shape);
    if(matches.length!==1)return null;
    const {id,specialist,contribution:{fields:values,held}}=matches[0];
    const items=[];
    for(const [key,label,,,choices] of recipeForms[shape]){
      const value=values[key];
      if(!value||(choices&&!choices.includes(value)))return null;
      fields[key]=choices?Number(value):value;
      items.push({label,value,creator:!!held?.includes(key)});
    }
    credits.push({id,specialist,items});
  }
  const {title,raw,part,prize,cost,needed,start,capacity,salvage,xp,unlock,quota,space,spare}=fields;
  const zero=[0,0,0];
  const rules=readRules({format:'gamebrain-systems',edition:1,title,
    stock:[{name:raw,initial:start,cap:capacity},{name:part,initial:spare,cap:space},{name:prize,initial:0,cap:quota}],
    moves:[
      {name:'Gather '+raw,pay:zero,gain:[fields.yield,0,0],gate:0,xp:0},
      {name:'Refine '+part,pay:[cost,0,0],gain:[0,1,0],gate:0,xp},
      {name:'Finish '+prize,pay:[0,needed,0],gain:[0,0,1],gate:unlock,xp:0},
      {name:'Recycle '+part,pay:[0,1,0],gain:[salvage,0,0],gate:0,xp:0}
    ],
    goal:{items:[0,0,quota],xp:0}});
  const proposal={mission:thread.mission,credits,rules};
  const stamp=createHash('sha256').update(JSON.stringify(proposal)).digest('hex');
  return {...proposal,stamp};
}

export function playable(threads){
  const list=[];
  for(const thread of threads){
    try{
      const proposal=assemble(thread);
      if(proposal)list.push(proposal);
    }catch(error){
      list.push({mission:thread.mission,error:error.message});
    }
  }
  return list;
}
