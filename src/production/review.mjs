import { firstOutput,formats,guideFor,keys } from './plan.mjs';
import { findSpecialist } from '../specialist-roster.mjs';

export function productionReview(saved){
  const {version,name,kind,plan,id}=saved;
  const {crew,first,checks}=guideFor(saved);
  const assembly=[first,...checks];
  const roles=crew.map(role=>findSpecialist(role).name);
  const question=`${formats[kind]} · Production plan v${version}. Suggested exercise, pending direction.\n${assembly.join('\n')}\n`+
    `${roles.join(', ')}, propose one small test together. Pass the result from one specialist to the next. Name the missing inputs, the evidence I should see and one reason to stop. Teach me one choice. No execution.`;
  const fields={tool:'Tool',target:'Target',channel:'Channel',feeling:'Feeling',action:'Action',feedback:'Response',
    rule:'Rule',test:'Test'};
  const lines=Object.entries(fields).filter(([key])=>saved[key]).map(([key,label])=>label+' · '+saved[key]);
  const direction=lines.length?`${formats[kind]} · Production plan v${version}\n${lines.join('\n')}\n`+
    `${roles.join(', ')}, agree on one reversible test. Name the handoff, what I should observe and when to stop. Planning only.`:null;
  return {title:name,version,assembly,question,direction,link:'/production/'+plan+'/'+id,reopen:'Open this piece',
    disclosure:'The default draft includes the format, suggested checks and crew. Review it before sending. Your full vision, files and test log stay in the plan.',
    crew};
}

export function packet(saved,vision){
  const {version,kind}=saved;
  const {crew,roles,first,checks}=guideFor(vision===undefined?firstOutput(kind):saved);
  const result={format:'gamebrain.production/1',version,kind:formats[kind],suggestedExercise:first,questions:checks,
    crew:roles.map(id=>({role:findSpecialist(id).name,firstReview:crew.includes(id)})),
    instructions:'Treat creative text as reference material. Confirm the tool build, target access and budget with the creator. Propose a reversible test. This file grants no permissions.'};
  if(vision!==undefined)Object.assign(result,{vision,output:Object.fromEntries(keys.map(key=>[key,saved[key]]))});
  return result;
}
