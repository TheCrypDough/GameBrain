import {StudioError} from '../studio-fields.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {choiceFields,lockLimit} from '../workspace/decisions.mjs';
import {briefLimit} from '../workspace/suggest.mjs';
import {suggestConnections,suggestedPasses} from '../workspace/connections/suggest.mjs';
import {workflows} from '../workspace/workflows.mjs';
import {arc} from './physics.mjs';
import {moods} from '../quest/replies.mjs';
import {replyContract} from '../quest/reply-roles.mjs';
import {routeResult} from '../quest/rehearse.mjs';
import {levelKind} from './kinds.mjs';

const requests={
  npcreply:'Let the keeper hide their fear when the player refuses. Give the ally a reason to stay. Let one reaction reveal something the words conceal.',
  quest:'Make both decisions tempting. Have the keeper notice a different cost on each return. Check whether one route needs extra XP.',
  scroll:'Keep the run quick. Give a new player enough time to see the landing and recover after a missed jump.',
  stealth:'Give a player caught near the last key one way to break sight, then a sound they can recognize when it is safe.',
  shooter:'Keep the targets readable while turning. Give a beginner clear feedback on a hit without shaking the view.',
  life:'Let two people with different priorities recover from an interruption without starting their day over.',
  voxel:'Make the route across the island easier to read. Keep the next light visible as the player crosses a chunk boundary.'
};

// Numerical observations from this saved version. In particular a quest
// rehearsal contains authored dialogue and labels. Take only its counters.
export function observation({genre,data:d}){
  if(genre==='quest'){
    const describe=end=>{
      const {paid,missing,turns}=routeResult(d,end);

      return paid+' XP at home'+(missing?' (extra skill required)':'')+', '+turns+' turns';
    };
    return 'Maker after refusal on '+d.roads.length+' roads. First path '+describe('first')+'. Second path '+describe('second')+
      '. Pass requires '+d.gateXP+' XP.'+(d.interlude?' Control at frame '+d.interlude.handoff+' after clue at '+d.interlude.reveal+'.':'');
  }
  if(genre==='life')return 'Meet at '+d.hour+':00. Starting supplies '+d.supply+'. Next attempt in '+d.retry+' h. Closure · '+d.outage+'.';
  const world=levelKind(genre).layout(d);
  if(genre==='scroll')return 'Full jump on level ground covers '+arc(d).distance.toFixed(1)+' tiles. Apex at tick '+d.apex+
    '. Moving platforms · '+world.ferries.length+'.';
  if(genre==='stealth')return 'One-way patrol lengths · '+world.paths.map(path=>path.length?(path.length-1)+' tiles':'blocked').join(' and ')+
    '. Sight range '+d.range+' tiles. Detection takes '+d.exposure+' s.';
  if(genre==='shooter')return world.total+' beacons. Field of view '+d.fov+'°. Pulse recharge '+d.recharge+' s. Turn '+d.turn+'° per 100 px.';
  return 'Island with '+d.edits.length+' block edits. Landmarks span '+Math.min(...world.points.map(p=>p.y))+' to '+
    Math.max(...world.points.map(p=>p.y))+' in height. Step up '+d.rise+', down '+d.drop+'.';
}

function directions(take,key=take.genre){
  const {genre,data}=take;
  const template=workflows.get(key),contract=key==='npcreply'?replyContract:levelKind(genre).contract;
  const fields=[];
  for(const {role,key,label,name} of choiceFields(template)){
    if(!Object.hasOwn(data,key))continue;
    const value=template.key==='npcreply'&&key.endsWith('Face')?moods[data[key]]:String(data[key]);
    if(!contract.setting(contract.shapes[role],key,value))continue;
    fields.push({role,key,label,name,value});
  }
  return {fields,template,passes:suggestedPasses(suggestConnections(template))};
}

export function levelBrief(take,replies=false){
  const {fields,template,passes}=directions(take,replies?'npcreply':take.genre);
  const names=key=>findSpecialist(key).name;
  const people=template.jobs.map(([id,job])=>({name:names(id),job,
    from:[...new Set(passes.filter(row=>row[2]===id).map(row=>names(row[0])))],
    settings:fields.filter(row=>row.role===id)}));
  const {data}=take;
  const summary=replies?'First action “'+data.first+'”. Second action “'+data.second+'”. Relic “'+data.item+'”. Gift material “'+data.supply+'”.':observation(take);
  return {lead:names(template.lead),people,example:requests[template.key],observation:summary,lockLimit,briefLimit};
}

// The browser supplies field names only. Values, roles, assignments and
// the private return link come from the immutable project level.
export function planTeam(store,p,id,body){
  const replies=body?.team==='npcreply';
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==3+Number(replies)||
    typeof body.brief!=='string'||!body.brief.trim()||!Array.isArray(body.keep)||body.keep.length>lockLimit||
    new Set(body.keep).size!==body.keep.length)throw new StudioError('Describe your goal and check which settings to keep.');
  const saved=store.levels.open(p,id);
  if(replies&&saved.genre!=='quest')throw new StudioError('Choose a saved RPG quest for the conversation team.');
  const {fields,passes,template}=directions(saved,replies?'npcreply':saved.genre);
  const keep=body.keep.map(key=>{
    const row=fields.find(f=>f.key===key);
    if(!row)throw new StudioError('Choose a setting this team can work with.');
    return [row.role,key,row.value];
  });
  return store.workflows.planLevel(p,body.request,body.brief,saved,passes,keep,template.key);
}
