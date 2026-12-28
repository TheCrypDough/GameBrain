import {replay,met,readRules} from './rules.mjs';

export const reelRate=24;
export const formats={landscape:[1280,720],portrait:[720,1280]};
export const modes={glass:'Cut glass',ink:'Ink outlines',paper:'Paper layers'};
export const tempos=[18,24,36,48,60,72];
export const limit=12;

function check(ok,message='Check the film settings.'){
  if(!ok)throw new Error(message);
}
function label(raw){
  check(typeof raw==='string'&&raw.isWellFormed()&&!/[\p{Cc}]/u.test(raw)&&raw.trim()&&raw.length<=80,
    'Use a title and an ending of 1–80 characters on one line each.');
  return raw.trim();
}
export function reelSettings(source,input){
  const fields=['title','ending','first','last','hold','format','mode','palette'];
  check(input&&typeof input==='object'&&Object.keys(input).length===fields.length&&fields.every(k=>Object.hasOwn(input,k)));
  const {first,last,hold,format,mode,palette}=input;
  check(Number.isSafeInteger(first)&&Number.isSafeInteger(last)&&first>=1&&last>=first&&last<=source.steps.length&&
    last-first<limit,'Choose one to twelve consecutive turns in the saved playtest.');
  check(tempos.includes(hold),'Choose how long to hold each turn.');
  check(typeof format==='string'&&Object.hasOwn(formats,format)&&typeof mode==='string'&&Object.hasOwn(modes,mode));
  check(Array.isArray(palette)&&palette.length===5&&Array.from(palette).every(c=>typeof c==='string'&&/^#[a-f0-9]{6}$/iu.test(c)),
    'Select five colors for this film.');
  return {title:label(input.title),ending:label(input.ending),first,last,hold,format,mode,palette:palette.map(c=>c.toLowerCase())};
}

export function reelPlan(source,settings){
  const draft=reelSettings(source,settings);
  const {title,ending,first,last,hold,format,mode,palette}=draft;
  const rules=readRules(source.rules);
  const states=replay(rules,source.steps),shots=[];
  const [width,height]=formats[format];
  let frames=0;
  function add(heading,kicker,detail,duration,turn,index){
    shots.push({start:frames,end:frames+duration,heading,kicker,detail,turn,index});
    frames+=duration;
  }
  const count=last-first+1;
  add(title,'Playthrough',count+' turn'+(count===1?'':'s'),48,null,0);
  for(let turn=first;turn<=last;turn++){
    const move=rules.moves[source.steps[turn-1]],before=states[turn-1],after=states[turn];
    const values=after.items.map((v,i)=>v-before.items[i]);
    const gain=values.findIndex(delta=>delta>0);
    const at=gain!==-1?gain:values.findIndex(delta=>delta!==0);
    const item=at<0?'':rules.stock[at].name+'   '+before.items[at]+' → '+after.items[at];
    const detail=[item,after.xp!==before.xp||!item?after.xp+' XP':''].filter(Boolean).join('   ·   ');
    add(move.name,'Turn '+String(turn).padStart(2,'0'),detail,hold,turn,at<0?turn:at);
  }
  const end=states[last];
  add(ending,met(rules.goal,end)?'Goal reached':'After turn '+last,end.xp+' XP',48,null,shots.at(-1).index);
  return {width,height,palette,mode,shots,fps:reelRate,frames};
}

export function captions(plan){
  function time(frame){
    return new Date(Math.round(frame*1000/plan.fps)).toISOString().slice(11,23).replace('.',',');
  }
  const literal=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  return plan.shots.map(({start,end,kicker,heading,detail},i)=>
    `${i+1}\n${time(start)} --> ${time(end)}\n${literal(kicker)} · ${literal(heading)}\n${literal(detail)}\n`).join('\n');
}
