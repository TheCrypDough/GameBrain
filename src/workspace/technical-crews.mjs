import {matchBrief} from '../crew-vocabulary.mjs';
import {guidedCrewLimit} from '../creative-guide.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {guideFor,playKinds,suggestOutputs} from '../production/plan.mjs';
import {formatHints,positivePitch} from './screen.mjs';
import {workflows} from './workflows.mjs';

// Words describing characters and scenery can also be product names.
export function technologyWords(brief){
  return formatHints(positivePitch(brief))
    .replace(/\b(?:fight(?:s|ing)?|striv(?:e|es|ing)|call(?:s|ing)?|hope|work) for unity\b/giu,' ')
    .replace(/\b(?:(?:game|adventure|platformer|shooter|rpg|book|novel|story|tale|cartoon|film|movie|animation|scene|thriller|simulator|sim|mmorpg|puzzle) about|starring)\s+.*?(?=\s+(?:in|on|for|using|with|release|publish|build|target|export)\s+|[.!?;\n]|$)/giu,' ')
    .replace(/\b(?:an|the|my|this|that)\s+android\b(?!\s+(?:phone|tablet|device|emulator|build|release|version|app|game|store|test|port|handset|specialist)\b)/giu,' ')
    .replace(/\b(?:the|broken|open|closed|stained glass)\s+windows\b/giu,' ')
    .replace(/\b(?:a|an|the) unreal (?:world|feeling|experience|story|sight|dream|place|adventure|landscape)\b/giu,' ')
    .replace(/\bswitch\s+(?:between|the|a|modes?|players?|controls?|cameras?|scenes?|characters?|weapons?|from|to)\b/giu,' ');
}

// The creative lineup keeps its published order. Put technology requests
// beside it so an engine or a fifth target cannot displace a craft role.
export function technicalStarts(brief,media,creative){
  if(!creative.length)return [];
  const words=technologyWords(brief);
  const {matches}=matchBrief(words);
  const {omitted}=matchBrief(brief);
  const permitted=id=>!omitted.includes(id);
  const engines=[],targets=[];
  function add(id){
    if(!permitted(id))return;
    const category=workflows.get(id)?.group;
    const list=category==='Engines'?engines:category==='Platforms'?targets:null;
    if(list&&!list.includes(id))list.push(id);
  }
  for(const id of matches)add(id);
  if(/\b(?:private|in[- ]house|proprietary|our own|my own|custom)(?: game)? engine\b/iu.test(words))add('custom-engine-specialist');
  for(const piece of suggestOutputs(words,media)){
    if(!playKinds.includes(piece.kind))continue;
    // A PC can run more than one OS. Ask desktop QA when no OS was named.
    const pc=/\bPC\b/iu.test(piece.target)||/\bdesktops?\b/iu.test(words);
    const target=piece.target.replace(/\bPC\b/giu,'');
    for(const id of guideFor({...piece,target}).roles)add(id);
    if(pc&&!/\b(?:windows|linux|omarchy|mac|macos)\b/iu.test(words))add('desktop-release-specialist');
  }
  if(!engines.length&&!targets.length)return [];
  const roles=[...engines,...targets];
  if(creative.some(c=>roles.includes(c.key)&&roles.every(id=>c.members.some(person=>person.id===id))))return [];
  const list=[];
  for(let pos=0;pos<roles.length;pos+=guidedCrewLimit){
    const product=roles.slice(pos,pos+guidedCrewLimit);
    const hasEngine=product.some(id=>engines.includes(id));
    const hasTargets=product.some(id=>targets.includes(id));
    const lead=[workflows.get(product[0]).lead,'project-lead','producer-coordinator']
      .filter(permitted).map(id=>findSpecialist(id)).find(Boolean);
    if(!lead)continue;
    const members=[];
    // Use the real workflow's assignments, including each product's own
    // responsibilities. Fill remaining seats with research and verification.
    const seats=product.flatMap(id=>workflows.get(id).jobs.filter(([role])=>role===id));
    const support=workflows.get(product[0]).jobs.filter(([id])=>[
      'documentation-researcher','test-engineer','platform-integration-specialist','performance-qa-specialist'
    ].includes(id));
    for(const [id,job] of [...seats,...support]){
      if(!permitted(id)||members.some(m=>m.id===id))continue;
      members.push({id,job,name:findSpecialist(id).name});
      if(members.length===guidedCrewLimit)break;
    }
    if(!members.length)continue;
    const names=product.map(id=>findSpecialist(id).name.replace(/(?: Release)? Specialist$/u,''));
    const label=hasEngine?hasTargets?'Engine & devices':'Engine check':'Release targets';
    const group=roles.length>guidedCrewLimit?' '+(list.length+1):'';
    const title=names.join(' · ');
    list.push({key:'targets-'+(pos/guidedCrewLimit+1),label:label+group,title,
      leadId:lead.id,lead:lead.name,members,
      goal:`Plan the smallest test for ${names.join(', ')}. Keep the requested versions and platforms separate. Flag missing access or equipment.`,
      check:hasEngine?'Compare the same action in the editor and the exported build. Identify what we still have to verify.':
        'For each target, describe how to install, launch, interact, exit and resume a private build.'});
  }
  return list;
}
