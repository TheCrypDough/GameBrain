import {technologyWords} from './technical-crews.mjs';
import {styleTeams,styleRoles} from './style-teams.mjs';
import {genreTeams,genreRoles} from './genre-teams.mjs';
import {shotIntent,formatHints,positivePitch} from './screen.mjs';
import {briefTerms,matchBrief,roleAliases} from '../crew-vocabulary.mjs';
import {normalized} from '../crew-search.mjs';
import {handoffLeads,guidedCrewLimit} from '../creative-guide.mjs';
import {specialistTeams,studioLeadership,findSpecialist} from '../specialist-roster.mjs';
import {specialistMessageLimit} from '../specialist-conversations.mjs';
import {roleSkill} from '../role-skills.mjs';
import {StudioError} from '../studio-fields.mjs';
import {promised} from './deliverable.mjs';
import {seats} from './sequence.mjs';
import {suggestConnections} from './connections/suggest.mjs';
import {workShape} from './contribution.mjs';
import {choiceFields} from './decisions.mjs';
import {menuHints} from './menu-hints.mjs';
import {craftId} from './crafts/index.mjs';
import {trialSeats} from '../encounter/qa-roles.mjs';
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
import {workflows} from './workflows.mjs';

export const briefLimit=420;
export const leads=new Set(handoffLeads.map(r=>r.id));
const people=[...studioLeadership,...specialistTeams.flatMap(team=>[team.lead,...team.specialists])];
const groupIds=new Set(['Engines','Platforms']);
const common=new Set('a an and the of to from on i in for with make build create it how my our your want need help me this into at is work game games'.split(' '));
const tokens=value=>new Set(normalized(value).trim().split(/\s+/u).filter(t=>t&&!common.has(t)));
const intent={
  ...Object.fromEntries(genreTeams.map(({role,key})=>[role,key])),
  ...Object.fromEntries(styleTeams.map(({role,key})=>[role,key])),
  'inbetween-artist':'finishcel','animation-cleanup-artist':'finishcel','ink-and-paint-artist':'finishcel',
  '2d-effects-animator':'finishcel','animation-checker':'finishcel','background-painter':'multiplane',
  'animation-supervisor':'acting','movement-director':'acting','facial-animator':'acting',
  'motion-capture-specialist':'acting','gameplay-animator':'acting','creature-animator':'creaturemotion',
  'supervising-sound-editor':'soundpost','dialogue-editor':'soundpost','adr-supervisor':'soundpost',
  'foley-artist':'soundpost','spatial-audio-designer':'soundpost',
  'production-designer':'designsheet','character-designer':'designsheet','environment-artist':'designsheet',
  'prop-artist':'designsheet','look-development-artist':'designsheet',
  animator:'animate',editor:'cut','art-assets-lead':'direction','test-engineer':'debug',
  'qa-playtest-lead':'debug','blender-build-specialist':'model','vfx-artist':'cut',
  'level-designer':'layout','map-designer':'layout','physics-engineer':'simulation',
  'controls-designer':'input','color-gradients-specialist':'grade','styling-specialist':'grade',
  'production-coordinator':'schedule','gameplay-designer':'design','gameplay-systems-engineer':'design',
  'animation-layout-artist':'cel','3d-modeler':'model','gdd-specialist':'design',
  'voice-specialist':'sound','marketing-audience-lead':'launch','creative-director':'spark'
};
const index=Array.from(workflows.values(),w=>{
  const ids=[w.lead,...w.jobs.map(([id])=>id)];
  const options=choiceFields(w).filter(f=>f.options);
  return {w,ids,options,terms:tokens(w.title+' '+w.terms)};
});

export function roster(){
  return people.map(({id,name,team})=>{
    const {title,purpose,check,peerId}=roleSkill(id);
    return {id,name,team,peerId,aliases:roleAliases(findSpecialist(id)),lead:leads.has(id),title,purpose,check,fields:promised(craftId(id))};
  });
}

function score(entry,input,requested,split,media){
  const {w,terms,ids}=entry;
  const target=groupIds.has(w.group);
  if(genreRoles.has(w.key)&&!requested.includes(genreRoles.get(w.key)))return 0;
  if(styleRoles.has(w.key)&&!requested.includes(styleRoles.get(w.key)))return 0;
  const product=target&&requested.includes(w.key);
  // Avoid dozens of identical engine matches for "test" or "editor".
  if(target&&!product&&!(w.key==='linux-release-specialist'&&input.has('omarchy')))return 0;
  const hits=requested.filter(id=>ids.includes(id));
  let value=hits.length*10+Number(product)*4;
  if(requested.length===1&&intent[requested[0]]===w.key)value+=4;
  if(w.key==='duet'&&['animated','anime','cartoon','2d','drawn'].some(t=>input.has(t))&&
    (['pair','duet','handoff','exchange','partners'].some(t=>input.has(t))||
      (input.has('two')||input.has('2'))&&['actors','characters','performers'].some(t=>input.has(t))))value+=22;
  if(w.key==='sprites'&&((input.has('player')||input.has('animated'))&&(input.has('sprites')||input.has('sprite'))||
    (input.has('playable')||input.has('platformer'))&&['anime','cartoon','drawing'].some(word=>input.has(word))||
    input.has('run')&&input.has('cycle')))value+=19;
  if(w.key==='drape'&&input.has('cloth')&&input.has('physics'))value+=14;
  if(w.key==='scroll'&&input.has('2d')&&input.has('platformer'))value+=17;
  if(w.key==='board'&&(input.has('film')||input.has('movie')))value+=2;
  for(const t of terms)if(input.has(t))value+=2;
  if(split&&['narrative','adaptation','play'].includes(w.key))value+=7;
  if(!value)return 0;
  if(w.group===(media==='game'?'Play':media==='film'?'Film':'Release'))value+=0.25;
  return value;
}

// Show a local suggestion before asking anyone. A supplied workflow keeps
// its published order. Matched names can be added or removed in the editor.
export function suggest(value,media,key){
  if(typeof value!=='string'||value.length>briefLimit)throw new StudioError('Keep the request to 420 characters.');
  return pitchSuggestion(value,media,key);
}

// A private idea can be longer than a shareable assignment. Only suggest()
// is exposed to the request endpoint. It retains the shorter message limit.
export function pitchSuggestion(value,media,key){
  if(typeof value!=='string'||value.length>1600)throw new StudioError('Check the pitch.');
  if(key!==null&&!workflows.has(key))throw new StudioError('Choose a production workflow.');
  const text=value.trim();
  const {matches,namedLeads,omitted,reviews,split}=matchBrief(text);
  const products=technologyWords(text);
  const explicit=products===text?matches:matchBrief(products).matches;
  const requested=[...namedLeads,...matches.filter(id=>!groupIds.has(workflows.get(id)?.group)||explicit.includes(id))];
  const hardware=tokens(products);
  const input=tokens(text),positive=tokens(formatHints(positivePitch(text)));
  const shot=shotIntent(positivePitch(text));
  const ranked=index.map(row=>{
    if(!key&&row.w.key===shot)return {key:shot,points:34};
    if(['clue','reframe','capturemove','printmark'].includes(row.w.key))return {key:row.w.key,points:0};
    // Several matching menu items are a stronger clue than a single
    // generic term such as "gameplay" in a request about cloth movement.
    const matched=row.options.length&&!key?menuHints(text,row.options).length:0;
    return {key:row.w.key,points:score(row,groupIds.has(row.w.group)?hardware:genreRoles.has(row.w.key)||styleRoles.has(row.w.key)||['cel','sprites','duet'].includes(row.w.key)?positive:input,requested,split,media)+(matched>1?Math.min(matched,4)*7:0)};
  })
    .filter(x=>x.points>0).sort((a,b)=>b.points-a.points);
  const primary=key??ranked[0]?.key??'spark';
  const source=workflows.get(primary);
  const available=id=>!omitted.includes(id);
  const lead=(!key&&namedLeads[0])||[source.lead,...leads].find(available);
  if(!lead)throw new StudioError('Allow at least one lead for a handoff.');
  const planned=new Map(source.jobs);
  const jobs=new Map();
  function assign(id){
    if(id===lead||jobs.has(id)||!available(id)||jobs.size===guidedCrewLimit)return;
    jobs.set(id,planned.get(id)??roleSkill(id).purpose);
  }
  // Preserve the original sequence whenever it covers what was asked for.
  if(!key)requested.forEach(assign);
  for(const [id] of source.jobs)assign(id);
  const order=[...jobs].sort(([a],[b])=>
    (planned.has(a)?source.jobs.findIndex(j=>j[0]===a):99)-(planned.has(b)?source.jobs.findIndex(j=>j[0]===b):99));
  const alternatives=[...new Set([...ranked.map(x=>x.key),'spark','board','design','launch'])].filter(k=>k!==primary).slice(0,3);
  const standard=Object.fromEntries(source.jobs.map(([id,job])=>[id,{
    job,fields:promised(workShape(primary,id,true)),...(primary==='systems'&&{prior:originalJobs[id]}),
    ...(primary==='scroll'&&{prior:earlierPlatform[id]}),
    ...(primary==='quest'&&{prior:earlierQuest[id]}),
    ...(primary==='wardrobe'&&{prior:earlierWardrobe[id]}),
    ...(primary==='online'&&{prior:earlierOnline[id]}),
    ...(primary==='voxel'&&{prior:earlierVoxel[id]}),
    ...(primary==='life'&&{prior:earlierLife[id]}),
    ...(primary==='shooter'&&{prior:earlierRange[id]}),
    ...(primary==='stealth'&&{prior:earlierPatrol[id]}),
    ...(primary==='combat'&&{prior:earlierEncounter[id]}),
    ...(primary==='debug'&&trialSeats[id]&&{trial:{job:trialSeats[id][1],fields:promised(trialSeats[id][0])}}),
    ...(primary==='miniature'&&{prior:priorMiniature[id]}),
    ...(primary==='animate'&&{prior:earlierJobs[id]})}]));
  return {key:primary,lead,jobs:order,requested,omitted,reviews,alternatives,standard,
    fallback:!key&&!ranked.length,tool:source.tool};
}

// Public labels from the same default contracts as the editor. Never copy a
// project brief, reply, personal routing choice or model credential here.
function overview(plan){
  const order=seats(plan),links=suggestConnections(plan,order);
  return order.map(({id,fields})=>({
    id,results:fields.map(([,label])=>label),
    read:links.find(row=>row.id===id)?.read.map(({from,label})=>[from,label])??[]
  }));
}
export function workflowCatalog(){
  const styleRoutes=styleTeams.map(({key,role,terms})=>[key,role,terms]);
  return {people:roster(),briefTerms,styleRoutes,limit:guidedCrewLimit,characters:specialistMessageLimit,briefLimit,
    workflows:index.map(({w,ids})=>({key:w.key,title:w.title,group:w.group,goal:w.goal,
      tasks:Object.fromEntries(w.jobs),terms:w.terms,test:w.test,ids,roles:ids.map(id=>findSpecialist(id).name),
      lead:w.lead,seats:overview(w)}))};
}
