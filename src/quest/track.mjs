import {faces,moods,spoken,replyLimit,replyFields} from './replies.mjs';

export const places=['town','mine','shop','camp','vault','tower','gate'];
export const purposes=['Meet the keeper','Find supplies','Craft a tool','Win an ally','Recover the relic','Choose a side','Leave the region'];
export const names={
  town:['Home',22],mine:['Supply site',22],shop:['Workshop',22],camp:['Ally camp',22],
  vault:['Relic site',22],tower:['Decision site',22],gate:['Exit',22],
  keeper:['Keeper',22],ally:['Ally',22],item:['Relic',24],supply:['Material',18],tool:['Tool',20],
  maker:['Maker class',18],envoy:['Envoy class',18],first:['First choice',60],second:['Second choice',60],
  offer:['The offer',178],refusal:['After refusal',154],aLine:['Return after first choice',169],
  bLine:['Return after second choice',169],echoA:['At the exit · first choice',220],echoB:['At the exit · second choice',220]
};
export const options={
  theme:['Landscape',['Verdant','Harvest','Snow','Neon']],
  cost:['Craft cost',[2,3,4]],favor:['Gift to recruit',[1,2,3]],yield:['Materials per visit',[1,2,3]],
  memory:['Visible consequence',['Pennants','Beacon','Bloom']],
  xpA:['First reward · XP',[4,6,8]],xpB:['Second reward · XP',[4,6,8]],gateXP:['Exit requires · XP',[3,5,7]]
};
// Positions use a twenty by twelve grid. The graph alone controls travel.
export const initial={
  genre:'quest',title:'New quest',
  town:'Briar Quay',mine:'Amber Hills',shop:'Windmill',camp:'Fox Hollow',
  vault:'Sunken Crown',tower:'Lantern Spire',gate:'South Pass',
  keeper:'Ivy',ally:'Ash',item:'The Last Ember',supply:'Amber',tool:'Glass key',
  maker:'Glasswright',envoy:'Wayfarer',first:'Light the harbor',second:'Warm the orchard',
  offer:'One ember, two promises. The ships are lost in the fog. Beyond the ridge, frost is taking the last fruit. Which light will you keep?',
  refusal:'Then stay for the night. By morning I’ll still need an answer.',
  aLine:'Three ships made it home. I sent a barrel of grain to the orchard.',
  bLine:'The trees survived. We’re keeping watch for the fleet along the headland.',
  echoA:'On the other side of the pass, a sailor plants a single apple seed.',
  echoB:'A trail of lanterns winds out of the orchard. Each grower is carrying one down to the coast.',
  theme:'Verdant',cost:3,favor:2,yield:2,memory:'Pennants',xpA:4,xpB:6,gateXP:7,
  points:[[6,8],[3,3],[8,4],[12,9],[13,2],[17,6],[17,10]],
  roads:['01','02','03','12','13','24','34','35','36','45','56']
};

function sameKeys(data,template){
  return data&&typeof data==='object'&&!Array.isArray(data)&&Object.keys(data).length===Object.keys(template).length&&
    Object.keys(template).every(k=>Object.hasOwn(data,k));
}
function line(raw,label,limit){
  if(typeof raw!=='string'||!raw.trim()||raw.length>limit||!raw.isWellFormed()||/[\p{Cc}\u2028\u2029]/u.test(raw))
    throw new Error('Use one line for '+label+' up to '+limit+' characters.');
  return raw.trim();
}
export const road=(a,b)=>a<b?''+a+b:''+b+a;
export const exits=(data,here)=>places.map((_,i)=>i).filter(i=>data.roads.includes(road(here,i)));
export function problem(data){
  const reached=new Set([0]);
  for(const index of reached)for(const at of exits(data,index))reached.add(at);
  if(reached.size<places.length){
    const missing=places.find((key,i)=>!reached.has(i));
    return 'Connect '+data[missing]+' to the route from '+data.town+'.';
  }
  for(let i=0;i<data.points.length;i++){
    const [x,y]=data.points[i];
    for(const [a,b] of data.points.slice(0,i)){
      if(Math.hypot(x-a,y-b)<3)return 'Keep map markers three grid spaces apart.';
    }
  }
  for(const group of [places,['first','second'],['keeper','ally'],['maker','envoy']]){
    if(new Set(group.map(k=>data[k].toLowerCase())).size!==group.length)
      return 'Use different labels for '+group.map(k=>names[k][0]).join(', ')+'.';
  }
  return '';
}
const cues={opening:130,clue:135,line:160,reminder:160,replyA:200,replyB:200,echo:135};
function readInterlude(value){
  if(!sameKeys(value,{...cues,reveal:0,handoff:0}))throw new Error('Check the quest opening.');
  const out={};
  for(const [k,max] of Object.entries(cues))out[k]=line(value[k],k,max);
  const {reveal,handoff}=value;
  if(!Number.isInteger(reveal)||!Number.isInteger(handoff)||reveal<1||reveal>672||handoff<12||handoff>720||reveal>=handoff)
    throw new Error('Show the clue before the player decides.');
  return {...out,reveal,handoff};
}
export function readLevel(data){
  const scene=data&&Object.hasOwn(data,'interlude');
  const template={...initial,...(scene&&{interlude:null})};
  for(const key of replyFields)if(data&&Object.hasOwn(data,key))template[key]=null;
  if(!sameKeys(data,template)||data.genre!=='quest')throw new Error('Check the quest format.');
  const out={genre:'quest',title:line(data.title,'title',80)};
  for(const [k,[label,limit]] of Object.entries(names))out[k]=line(data[k],label,limit);
  for(const [k,[label,list]] of Object.entries(options)){
    if(!list.includes(data[k]))throw new Error('Choose a value for '+label+'.');
    out[k]=data[k];
  }
  if(!Array.isArray(data.points)||data.points.length!==7||!Array.isArray(data.roads)||
    data.roads.length>21||new Set(data.roads).size!==data.roads.length||
    data.roads.some(s=>typeof s!=='string'||!/^[0-5][1-6]$/u.test(s)||s[0]>=s[1]))throw new Error('Check the roads.');
  out.points=data.points.map(point=>{
    if(!Array.isArray(point)||point.length!==2||!point.every(Number.isInteger)||
      point[0]<2||point[0]>18||point[1]<2||point[1]>10)throw new Error('Keep all seven places on the map.');
    return [...point];
  });
  out.roads=[...data.roads].sort();
  if(scene)out.interlude=readInterlude(data.interlude);
  for(const key of spoken)if(Object.hasOwn(data,key))out[key]=line(data[key],'this reply',replyLimit);
  for(const key of faces)if(Object.hasOwn(data,key)){
    if(typeof data[key]!=='string'||!Object.hasOwn(moods,data[key]))throw new Error('Choose a face for this reply.');
    out[key]=data[key];
  }
  const reason=problem(out);
  if(reason)throw new Error(reason);
  return out;
}
export const layout=d=>readLevel(d);
const versionFor=d=>replyFields.some(key=>Object.hasOwn(d,key))?3:d.interlude||d.first.length>58||d.second.length>58||d.echoA.length>154||d.echoB.length>154?2:1;
export function pack(data){
  const {title,...level}=readLevel(data);
  return {format:'gamebrain.quest',version:versionFor(level),level};
}
export function unpack(raw,title='Branching quest'){
  if(!sameKeys(raw,{format:'',version:0,level:0})||raw.format!=='gamebrain.quest'||![1,2,3].includes(raw.version)||
    !raw.level||Object.hasOwn(raw.level,'title'))throw new Error('Choose a GameBrain quest file.');
  const data=readLevel({...raw.level,title});
  if(versionFor(data)!==raw.version)throw new Error('Check the quest file version.');
  return data;
}
