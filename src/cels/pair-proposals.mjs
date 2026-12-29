import {positivePitch} from '../workspace/screen.mjs';
import {menuHints} from '../workspace/menu-hints.mjs';
import {actions,expressions} from './blocking.mjs';
import {angles} from './duet.mjs';
import {names,objects,colors,readPairSheet,duetShapes,duetForms} from './duet-roles.mjs';

function keyOf(menu,value){
  const id=Object.keys(menu).find(key=>menu[key]===value);
  if(!id)throw new Error('Check the original crew choices.');
  return id;
}

// The first movement sheet owns every exposure. The other performers
// work on drawing numbers. A camera change never stretches the action.
export function animatePair(fields){
  const {fps,poses}=readPairSheet(fields.timing);
  const count=poses.length;
  const moment={Early:.25,Middle:.5,Late:.75}[fields.turn];
  const turn=Math.min(count-2,Math.max(1,Math.round((count-1)*moment)));
  const answer=turn+{Together:0,Anticipate:-1,'Wait a drawing':1}[fields.delay];
  const take={actor:keyOf(names,fields.first),partner:keyOf(names,fields.second),
    prop:keyOf(objects,fields.prop),theme:keyOf(colors,fields.palette),scenery:fields.set==='Skyline'};
  const moving=take.prop!=='none'&&['First to partner','Partner to first'].includes(fields.possession);
  const sender=['Partner to first','With partner'].includes(fields.possession)?'partner':'lead';
  const receiver=sender==='lead'?'partner':'lead';
  const scene={fps,poses:poses.map(({note,hold},i)=>{
    const reach=i<=turn?i/turn:(count-i-1)/(count-turn-1);
    const distance={'Stay near':1,'Step in':i<turn?reach:1,'Step apart':i<=turn?1:reach,'Meet and part':reach}[fields.blocking];
    const offset=Math.round(-26+34*distance);
    const reaction=i<answer?fields.opening:i===answer?fields.reaction:fields.settle;
    const shot=i<turn?fields.start:i===turn?fields.during:fields.end;
    return {hold,note,action:keyOf(actions,note),face:'auto',flip:false,lift:0,x:offset,
      reaction:keyOf(actions,reaction),emotion:i===answer?keyOf(expressions,fields.feeling):'auto',
      elevation:0,across:-offset,turn:false,angle:keyOf(angles,shot),
      holder:!moving||i<turn?sender:i===turn?'crossing':receiver};
  })};
  const advice=[];
  if(moving&&[scene.poses[turn].action,scene.poses[turn].reaction].some(m=>m!=='reach'))
    advice.push('To show both hands touching the prop, try Bring hands together.');
  if(moving&&scene.poses[turn].angle!=='both')advice.push('The pass happens off camera. Try a two shot on drawing '+(turn+1)+'.');
  if(take.actor===take.partner)advice.push('Both roles have the same silhouette. Check that the staging makes them easy to tell apart.');
  return {scene,take,turn:turn+1,answer:answer+1,advice};
}

// Only offer a change when the brief names one object or palette. A
// transfer also needs both cast names in an explicit direction. No answer
// is rewritten. A creator can try the suggestion or undo it in the editor.
function compare(plan,crew,fields){
  const brief=positivePitch(plan.brief);
  const options=crew.flatMap(({role,contribution:c})=>duetForms[c.shape]
    .filter(([key])=>['prop','palette','possession'].includes(key)&&!c.held?.includes(key))
    .map(([key,label,,,values])=>({role,key,label,options:values})));
  const suggested=menuHints(brief,options);
  const prop=suggested.find(x=>x.key==='prop')?.value??fields.prop;
  const who=options.find(x=>x.key==='possession');
  if(who&&prop!=='Empty hands'&&fields.first!==fields.second&&!suggested.some(v=>v.key==='possession')){
    const move=/\b(courier|kitten|heron)\b[^,.;!?\n]{0,32}?\b(?:pass(?:es)?|gives?|hands?)\b[^,.;!?\n]{0,20}?\b(letter|orb)\s+to\s+(?:[a-z]+\s+){0,3}?(courier|kitten|heron)\b/giu;
    const events=[...brief.matchAll(move)];
    if(events.length===1){
      const [,from,item,to]=events[0].map(v=>v.toLowerCase());
      if(item===prop.toLowerCase()&&from!==to&&[from,to].every(v=>[fields.first,fields.second].some(x=>x.toLowerCase()===v)))
        suggested.push({...who,value:from===fields.first.toLowerCase()?'First to partner':'Partner to first'});
    }
  }
  const conflicts=suggested.filter(c=>fields[c.key]!==c.value)
    .map(({label,key,value})=>({key,label,team:fields[key],brief:value}));
  if(!conflicts.length)return {conflicts};
  const correction=animatePair({...fields,...Object.fromEntries(conflicts.map(c=>[c.key,c.brief]))});
  const alters=k=>conflicts.some(c=>c.key===k);
  const patch={};
  if(alters('palette'))patch.theme=correction.take.theme;
  if(alters('prop'))patch.prop=correction.take.prop;
  if(alters('possession')||alters('prop')&&fields.prop==='Empty hands')patch.holders=correction.scene.poses.map(row=>row.holder);
  return {conflicts,patch};
}

export function pairProposals(threads,plan){
  const list=[];
  for(const {mission,tasks,state} of threads){
    if(state!=='ready'||!mission||!tasks.every(t=>t.state==='completed'))continue;
    const crew=Object.entries(duetShapes).map(([role,shape])=>tasks.find(t=>t.role===role&&t.contribution?.shape===shape));
    if(crew.some(t=>!t))continue;
    const fields=Object.assign({},...crew.map(task=>task.contribution.fields));
    const people=crew.map(({id,specialist,contribution:c})=>({task:id,name:specialist,
      directions:duetForms[c.shape].map(([field,label])=>({label,text:c.fields[field],fixed:!!c.held?.includes(field)})),
      check:c.fields.check}));
    const timing=crew.find(t=>t.role==='cel-animator');
    list.push({mission,task:timing.id,keys:fields.keys,timing:fields.timing,cleanup:fields.cleanup,
      pair:{...animatePair(fields),...compare(plan,crew,fields),people,change:fields.change,cut:fields.cut}});
  }
  return list;
}
