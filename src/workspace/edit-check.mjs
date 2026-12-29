import {studyFacts} from './study-facts.mjs';
import {trialFor} from './edit-menu.mjs';
import {sheets} from '../exposure/sheets.mjs';

// These are signposts for a reader, never an automated verdict on prose.
// Limit the comparison to explicit units and measured controls. Other
// alternatives on the menu cannot establish a value for these two trials.
function readings(key,trial){
  const v=trial.settings,values=new Map();
  function record(names,...entries){
    const numbers=new Set(entries.filter(x=>typeof x==='number'&&Number.isFinite(x)));
    if(numbers.size)for(const name of names.split(' '))values.set(name,numbers);
  }
  if(Object.hasOwn(sheets,key)){
    record('f frame frames',v.total,v.first,v.second,v.out,v.cross,v.back,
      key==='titlemove'?v.total-v.first-v.out:undefined);
    record('fps',v.fps);
    record('drawing drawings',v.drawings);
    record('exposure exposures',trial.cells.length);
    record('pose poses position positions',v.poses,v.replaceAt);
    if(key==='claytake')record('mm',v.travel);
    if(key==='spritegrid')record('px pixel pixels',v.width,v.height,v.x,v.y);
  }
  if(key==='futurekit')record('mm',v.lens);
  if(key==='platefit'||key==='vstage'){
    record('mm',v.lens);
    if(key==='platefit'){
      record('cm',v.height);
      record('%',v.horizon,v.x,v.y,v.cut);
    }else record('cm',v.height,v.travel,v.wall,v.width,v.roof);
  }
  if(key==='lowmesh'){
    record('triangle triangles tris',trial.scene.count,v.budget);
    record('cm',v.range,v.far);
  }
  if(key==='puzzle'){
    record('press presses',Number(trial.stats[2][1]));
    record('light lights',v.initial.length);
    record('switch switches',v.wiring.split(' ').length);
  }
  if(key==='tactics'){
    record('column columns',v.width);
    record('row rows',v.height);
  }
  if(key==='survival'){
    const costs=v.costs.split(/ +/u).map(Number);
    record('unit units',v.stock,v.price,...costs);
    record('leg legs',v.stop,costs.length);
  }
  if(key==='squad'){
    record('lane lanes',v.lanes);
    record('tick ticks',v.delay);
    record('unit units',v.units,v.crossed,Number(trial.stats[1][1]),Number(trial.stats[2][1]));
  }
  if(key==='runmap')record('room rooms',v.rooms);
  if(key==='racing'){
    record('gate gates',v.gates);
    record('lap laps',Number(trial.stats[0][1]));
  }
  return values;
}

function otherNumbers(value,A,B){
  const different=new Set();
  // Skip common deltas, ranges, ratios and identifiers. A timecode,
  // percentage change or numbered step is not a control value.
  const text=String(value??'').normalize('NFKC').toLowerCase();
  for(const match of text.matchAll(/(?<![\p{L}\d.,:/+\-])(\d+(?:\.\d+)?)\s*(%|[a-z]+)(?![\p{L}\d])/gu)){
    const [word,n,unit]=match;
    if(!A.has(unit)||!B.has(unit))continue;
    if(/\b(?:by|another|extra|additional|plus|minus|add|remove|save|gain|lose|cut|drop)\s*$/u.test(text.slice(0,match.index))||
       /^\s*(?:more|fewer|less|extra|shorter|longer|difference|saved|increase|decrease|reduction|change)\b/u.test(text.slice(match.index+word.length)))continue;
    if(!A.get(unit).has(Number(n))&&!B.get(unit).has(Number(n)))different.add(word.replace(/\s+/gu,' '));
  }
  return [...different];
}

export function editCheck({key,original},patch,reply){
  const A=trialFor(key,original),B=trialFor(key,{...original,...patch});
  const {rows,proof}=studyFacts(key,{A:A.settings,B:B.settings});
  const before=readings(key,A),after=readings(key,B);
  const flags=[];
  for(const [label,value] of [['Reason',reply.basis],['Trade-off',reply.cost],['Test',reply.test]]){
    const terms=otherNumbers(value,before,after);
    if(terms.length)flags.push({label,terms,value});
  }
  const changes=rows.filter(row=>row.name!=='measurement'&&!row.personal)
    .map(({A,B})=>[A,B]);
  if(key==='animecut'&&A.settings.drawings===B.settings.drawings)
    changes.push(['Drawing budget '+A.settings.drawings,'Unchanged']);
  return {changes,before:proof.A.result,after:proof.B.result,attention:proof.B.attention,flags};
}
