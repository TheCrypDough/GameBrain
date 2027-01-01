import {positivePitch} from '../workspace/screen.mjs';
import {layouts,paints,props,stageLayout,prop,maxDressing} from './stage-dressing.mjs';

const rooms={
  meal:/\b(?:dining (?:room|hall|table)|dinner table|banquet hall|kitchen table|supper table)\b/iu,
  study:/\b(?:reading room|private (?:library|study)|library (?:interior|room|hall)|in (?:a|the) (?:library|study))\b/iu,
  hall:/\b(?:entry hall|entrance hall|foyer|front hall|entryway)\b/iu,
  deck:/\b(?:command deck|starship bridge|spaceship bridge|bridge of (?:a|the) starship|mission control room)\b/iu,
  freight:/\b(?:freight (?:bay|depot)|cargo (?:bay|hold)|loading bay|shipping warehouse)\b/iu,
  grove:/\b(?:forest clearing|woodland clearing|clearing in (?:a|the) (?:forest|woods)|pine grove)\b/iu
};
const kinds={
  chair:'chairs?',table:'(?:dining )?tables?',stool:'(?:round )?stools?',couch:'(?:sofas?|couch(?:es)?)',
  books:'(?:bookcases?|bookshel(?:f|ves))',lamp:'(?:standing )?lamps?',plant:'(?:potted )?plants?',
  rug:'(?:woven )?rugs?',clock:'(?:tall )?clocks?',wall:'wall panels?',door:'(?:panelled |paneled )?doors?',
  arch:'(?:open )?arch(?:es|ways?)?',window:'(?:tall )?windows?',crate:'(?:cargo )?crates?',
  console:'(?:control )?consoles?',gate:'signal gates?',tree:'(?:pine trees?|pines?)',stone:'rocks?',
  post:'(?:trail )?lanterns?',bench:'bench(?:es)?'
};
const colors={oak:'oak',walnut:'oak',blue:'ash','ash blue':'ash',ivory:'ivory',white:'ivory',
  teal:'teal','deep teal':'teal',plum:'plum',mulberry:'plum',red:'red',vermilion:'red',
  brass:'brass','burnished gold':'brass',gold:'brass',black:'black',charcoal:'black'};
const numbers={one:1,two:2,three:3,four:4};
const nouns=Object.entries(kinds).map(([key,pattern])=>[key,new RegExp('^'+pattern+'$','u')]);
const command=new RegExp(
  '\\b(add|place|put|include|remove|take out|leave out|missing|without|no|omit) '+
  '(?:(a|an|the|one|two|three|four|[1-4]|all) )?'+
  '(?:('+Object.keys(colors).join('|')+') )?('+Object.values(kinds).join('|')+')\\b'+
  '(?: (?:on |to )?(?:the )?(left|right)\\b)?','gu');
// Use only known props in an explicit pair of alternatives. No character
// names, free-form verbs or text from the prompt enter the stage file.
const target='(?:(?:a|an|the) )?('+Object.values(kinds).join('|')+')\\b';
const interact='(?:inspect|answer|read|study|look at|look through|try|check|examine|open|search|approach|use|follow|visit|touch|go to|walk to|walk through|take)';
const either=new RegExp('\\b(?:'+interact+' |choose (?:between )?)'+target+' (or|versus|and) (?:'+interact+' )?'+target,'u');
export function choiceObjects(text){
  const found=either.exec(text.toLowerCase().replace(/\s+/gu,' '));
  if(!found||found[2]==='and'&&!found[0].startsWith('choose between '))return;
  return [found[1],found[3]].map(noun=>nouns.find(([,rule])=>rule.test(noun))[0]);
}

const placements=new Set(['add','place','put','include']);

// Extract a small list of scene controls. Never carry the original brief,
// a person's name or a filename into a rehearsal, asset or exported film.
export function setCues(brief){
  if(typeof brief!=='string')return {edits:[]};
  const text=brief.toLowerCase().replace(/[–-]/gu,' ').replace(/[ \t]+/gu,' ');
  const positive=positivePitch(text);
  const background=positive.replace(command,' ');
  const named=Object.keys(rooms).filter(key=>rooms[key].test(background));
  if(named.length>1)return {ambiguous:true,edits:[]};
  const edits=[],absences=new Map();
  // Negative instructions such as "don't add a sofa" must not create it.
  for(const [,verb,count,paint,noun,side] of text.replace(/\b(?:do not|don['’]t|never|not|avoid|skip|exclude|instead of)\s+[^.,;!?\n]*?(?=\s+but\b|[.,!?;\n]|$)/gu,' ').matchAll(command)){
    const kind=nouns.find(([,rule])=>rule.test(noun))[0];
    const add=placements.has(verb);
    const all=!add&&(count==='all'||!count&&noun.endsWith('s'));
    if(add&&count==='all')continue;
    const n=all?maxDressing:numbers[count]??(Number(count)||1);
    const move={kind,add,n,...(paint&&{paint:colors[paint]}),...(side&&{side})};
    // A repeated description across the goal and task lines is a single
    // absence. An explicit removal below takes precedence over it.
    if(['missing','without','no'].includes(verb)){
      if(!absences.has(kind))absences.set(kind,move);
      continue;
    }
    if(edits.length<maxDressing)edits.push(move);
    else return {overflow:true,edits:[]};
  }
  for(const move of absences.values()){
    if(!edits.some(e=>!e.add&&e.kind===move.kind))edits.push(move);
  }
  if(/\b(?:a |one |the )?chair (?:is |was )?missing\b/u.test(positive)&&!edits.some(e=>e.kind==='chair'&&!e.add))
    edits.push({kind:'chair',add:false,n:1});
  if(edits.length>maxDressing)return {overflow:true,edits:[]};
  const inferred=!named.length&&/\b(?:missing chair|chair (?:is |was )?missing)\b/u.test(positive);
  return {layout:named[0]??(inferred?'meal':undefined),inferred,edits};
}

const eyeline=new RegExp(
  '\\b(?:glanc(?:e[sd]?|ing)|look(?:s|ed|ing)?|star(?:e[sd]?|ing)|gaze[sd]?) (?:over )?(?:at|towards?|to) '+
  '(?:(?:the|a|an|one) )?(?:(missing|absent|empty) )?(?:(left|right) )?'+
  '(?:('+Object.keys(colors).join('|')+') )?('+Object.values(kinds).join('|')+'|seat)\\b'+
  '(?: (?:on |to )?(?:the )?(left|right)\\b)?','u');

// Give an actor one concrete mark. If dialogue just says "glance at it",
// only infer the target when a single vacancy makes it unambiguous.
export function gazeObject(text,room){
  if(room.warning)return;
  const line=positivePitch(text.toLowerCase().replace(/[–-]/gu,' ').replace(/[ \t]+/gu,' '));
  const cue=eyeline.exec(line),removed=room.removed??[];
  if(!cue){
    if(removed.length===1&&/\b(?:character(?:'s|’s)? glance|glanc(?:e[sd]?|ing) (?:at|to|towards?) (?:it|the (?:gap|empty space|vacancy)))\b/u.test(line))
      return removed[0];
    return;
  }
  const [,absent,before,paint,noun,after]=cue;
  const side=after??before;
  const kind=noun==='seat'?'chair':nouns.find(([,rule])=>rule.test(noun))[0];
  const match=p=>p.kind===kind&&(!paint||p.paint===colors[paint])&&
    (!side||(side==='left'?p.x<0:p.x>0));
  const missing=removed.find(match);
  if(absent&&absent!=='empty')return missing;
  if(absent&&missing)return missing;
  return room.items.find(match);
}

function spaceFor(items,side){
  const direction=side==='left'?[-1]:side==='right'?[1]:[1,-1];
  for(const z of [-35,-180,110,-325,-470,255,400]){
    for(const x of [135,280,425,570])for(const sign of direction){
      if(items.every(p=>Math.hypot(p.x-sign*x,p.z-z)>=66))return [sign*x,z];
    }
  }
}

// A fresh direction may augment an arrangement. A matching request in
// the original brief and proposal should not remove two copies of a prop.
export function stageDirection(cues,existing=[],context){
  if(cues.ambiguous)return {warning:'Choose one arrangement at a time.'};
  if(cues.overflow)return {warning:'Use a shorter list of set changes.'};
  const requested=cues.inferred&&(existing.length||context?.layout)?undefined:cues.layout;
  const inherited=context&&!context.ambiguous&&!context.overflow&&(!requested||requested===context.layout);
  const layout=requested??(inherited?context.layout:undefined);
  const prior=inherited?context.edits.filter(was=>!cues.edits.some(now=>now.kind===was.kind)):[];
  const items=layout?stageLayout(layout):[...existing];
  const notes=layout?[layouts[layout]]:[],discarded=[];
  let modified=!!layout;
  for(const {add,kind,n,paint,side} of [...prior,...cues.edits]){
    const label=(paint?paints[paint]+' ':'')+props[kind];
    if(add){
      if(items.length+n>maxDressing)return {warning:'These changes would exceed '+maxDressing+' objects. Try fewer pieces.'};
      for(let i=0;i<n;i++){
        const position=spaceFor(items,side);
        if(!position)return {warning:'There is no more room on that side.'};
        const [x,z]=position;
        items.push(prop(kind,x,z,paint??'oak',x<0?16:-16));
      }
      notes.push('Add '+label+' × '+n+(side?' · '+side:''));
      modified=true;
    }else{
      let removed=0;
      for(let i=items.length-1;i>=0&&removed<n;i--){
        const obj=items[i];
        if(obj.kind!==kind||paint&&obj.paint!==paint||side==='left'&&obj.x>=0||side==='right'&&obj.x<=0)continue;
        discarded.push(obj);items.splice(i,1);removed++;
      }
      if(removed){notes.push('Remove '+label+' × '+removed);modified=true;}
      else notes.push('No matching '+label);
    }
  }
  return {layout,items,notes,modified,...(discarded.length&&{removed:discarded})};
}
