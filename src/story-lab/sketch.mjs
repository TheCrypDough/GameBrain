import {openingCuts,sceneFields,storyChecks} from './scene.mjs';

export const adaptFields=['title','actor','want','opening','clue','line','left','leftReply','leftLater','right','rightReply','rightLater','film'];

export const paperFrames=(...lines)=>Math.min(360,Math.max(72,...lines.map(t=>Math.ceil(t.split(/\s+/u).length*8))));

// A local paper rehearsal. Only the creator's audience cues enter the cards.
// The manuscript, character's goal and staging notes remain private.
export function paperScene(input,prose){
  const s=Object.fromEntries(adaptFields.map(k=>[k,input[k].trim()]));
  const reveal=paperFrames(s.opening);
  const scene={...s,prose,style:'cards',secret:'',forbidden:'',
    pov:'Stay with '+s.actor+'. Limit the scene to the clue on screen.',
    voice:'Read as a caption. Check the voice before recording.',
    turn:'From noticing the clue to acting on it.',bridge:s.clue,
    theme:'What does this decision cost?',picture:s.opening,sound:'Leave space for the clue.',
    reminder:s.line,echo:s.clue,leftValue:s.left,rightValue:s.right,
    reveal,handoff:reveal+paperFrames(s.clue+' '+s.line),reaction:paperFrames(s.leftReply,s.rightReply),payoff:paperFrames(s.leftLater,s.rightLater)};
  return scene;
}

// Use exactly the same timing, Skip recovery and route state during a
// manuscript rehearsal and on the later, explicit save.
export function adaptationScene(input,prose){
  const scene=paperScene(input,prose);
  for(const key of ['reminder','leftValue','rightValue'])if(input[key]?.trim())scene[key]=input[key].trim();
  return scene;
}

// Six visible cues make a first pass. No project, brief or conversation
// object is accepted here. The same calculation runs before and after POST.
export const firstLines=Object.freeze({
  opening:'The last lift opens on a floor that was never built.',
  clue:'Someone inside is wearing your missing sister’s coat.',
  left:'Hold the doors',leftLater:'The lift never moves again. A staircase appears in every mirror.',
  right:'Step inside',rightLater:'You get home before she disappeared. The coat is in your hands.'
});
export const firstDeskFields=Object.freeze([...adaptFields,'setting']);
export const continuityFields=Object.freeze(['reminder','leftValue','rightValue']);
export const momentFields=Object.freeze([...firstDeskFields,...continuityFields]);

// Existing desks and version 1 draft files know only the six beats and
// character fields. Missing continuity cues should keep their old defaults.
export function earlierDraft(data){
  if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).length!==firstDeskFields.length||
      !firstDeskFields.every(k=>Object.hasOwn(data,k)))throw new Error('Check the fields in this draft.');
  return {...data,reminder:'',leftValue:'',rightValue:''};
}

// The optional cut changes only when the audience sees the clue.
// Keep the reading interval after the clue and the two outcomes intact.
export function selectedCut(raw){
  if(typeof raw!=='string'||!/^[1-9]\d{1,2}$/u.test(raw))return null;
  const n=Number(raw);
  return n>=openingCuts.min&&n<=openingCuts.max?n:null;
}

export function momentDraft(input){
  const cut=input!=null&&Object.hasOwn(input,'openingCut');
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==momentFields.length+(cut?1:0)||
      !momentFields.every(k=>Object.hasOwn(input,k)&&typeof input[k]==='string'))
    throw new Error('Use only the fields on this page.');
  if(!['cards','tide'].includes(input.setting))throw new Error('Choose a stage.');
  if(!['left','right'].includes(input.film))throw new Error('Choose a film ending.');
  const values={film:input.film,setting:input.setting};
  if(cut&&input.openingCut!==''){
    if(!selectedCut(input.openingCut))throw new Error('Choose a reveal from frame 12 through 360 or leave it blank for automatic timing.');
    values.openingCut=input.openingCut;
  }
  for(const k of momentFields){
    if(k==='film'||k==='setting')continue;
    const [label,max]=sceneFields[k],raw=input[k].replace(/\r\n?/gu,'\n');
    if(!raw.isWellFormed()||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(raw)||raw.length>max)
      throw new Error('Use up to '+max+' plain text characters for '+label+'.');
    if(max<=100&&raw.includes('\n'))throw new Error(label+' needs a single line.');
    values[k]=raw;
  }
  return values;
}

export function momentScene(input){
  const values=momentDraft(input);
  for(const k of [...adaptFields,...continuityFields]){
    values[k]=values[k].trim();
    if(Object.hasOwn(firstLines,k)&&!values[k])throw new Error('Add a few words for '+sceneFields[k][0]+'.');
  }
  const {opening,clue,left,right}=values;
  const heading=opening.replace(/\s+/gu,' ');
  values.title||=heading.length<=80?heading:heading.slice(0,79).replace(/[\ud800-\udbff]$/u,'').trimEnd()+'…';
  values.actor||='The player';
  values.want||='Choose between “'+left+'” and “'+right+'”.';
  values.line||='What do you do?';
  values.leftReply||=left;
  values.rightReply||=right;
  const scene=adaptationScene(values,opening+'\n'+clue);
  if(values.openingCut){
    const reveal=Number(values.openingCut);
    scene.handoff+=reveal-scene.reveal;
    scene.reveal=reveal;
  }
  scene.reminder=values.reminder||opening;
  const checks=storyChecks(scene);
  if(checks.blocks.length)throw new Error(checks.blocks[0]);
  return scene;
}
