import {drawing} from '../frame-notes/notes.mjs';

export const topics={subject:'Subject',text:'Readability',contrast:'Light and contrast',clutter:'Simplicity',
  curiosity:'Curiosity',deadzone:'Crop',title_sync:'Title and image',other:'Other'};
export const coverNoteLimit=200;
export const letter=n=>String.fromCharCode(65+n);
const slot=v=>typeof v==='string'&&/^[A-D]$/.test(v);
const identifier=v=>typeof v==='string'&&/^[\w.:-]{1,128}$/.test(v);
const fingerprint=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const check=(ok,message)=>{if(!ok)throw new Error(message);};
const invalid='Check the selected notes and their original pictures.';
const unsupported='Choose an image review exported by Vibe Package or GameBrain with its image fingerprints.';

function note(row){
  if(!identifier(row?.id)||typeof row.text!=='string'||!row.text.trim()||row.text.length>10000||
     /[\x00-\x08\x0b-\x1f\x7f]/u.test(row.text)||typeof row.category!=='string'||
     !Object.hasOwn(topics,row.category)||row.resolved!==undefined&&typeof row.resolved!=='boolean')return;
  const marks=row.marks===undefined?[]:row.marks;
  // Package creates one mark for each note. Never silently drop a second mark.
  if(!Array.isArray(marks)||marks.length>1)return;
  const mark=marks.length&&drawing(marks[0],false);
  if(marks.length&&!mark)return;
  return {id:row.id,category:row.category,text:row.text.trim(),resolved:row.resolved??false,marks:mark?[mark]:[]};
}

// Retain only portable corrections. Session metadata, links, ratings, authors,
// references and requests to turn a one-off comment into a rule stay outside.
export function readPackage(value,digests){
  check(value?.format==='vibe-note'&&value.version===1&&value.media?.kind==='image',unsupported);
  const native=value.tool==='vibe-package';
  const images=native?value.images:value.source?.app==='GameBrain'?value.gamebrain?.images:null;
  check(Array.isArray(images)&&images.length>0&&images.length<=4&&Array.isArray(value.notes),unsupported);
  check(value.notes.length<=coverNoteLimit,'Choose a review with at most '+coverNoteLimit+' notes.');
  const bySlot=new Map(),groups=[];
  for(const image of images){
    check(slot(image?.label)&&(!native||identifier(image.id)),unsupported);
    const {label,digest}=image;
    const matches=[];
    if(fingerprint(digest))digests.forEach((d,i)=>{if(d===digest)matches.push(i);});
    const unique=matches.length===1&&images.filter(v=>v?.digest===digest).length===1;
    const group={label,digest,matches,index:unique?matches[0]:null,notes:[]};
    for(const key of new Set(native?[label,image.id]:[label])){
      check(!bySlot.has(key)&&(!slot(key)||key===label),'This review uses conflicting picture labels.');
      bySlot.set(key,group);
    }
    groups.push(group);
  }
  const counts=new Map();
  for(const row of value.notes)counts.set(row?.id,(counts.get(row?.id)??0)+1);
  let held=0;
  for(const row of value.notes){
    const group=bySlot.get(row?.variant),item=note(row);
    if(!group?.matches.length||!item||counts.get(item.id)!==1||row.sourceCut!==undefined){held++;continue;}
    group.notes.push(item);
  }
  return {groups:groups.filter(g=>g.notes.length),held};
}

export function cleanPackage(groups,digests){
  check(Array.isArray(groups)&&groups.length>0&&groups.length<=4,'Select feedback to keep first.');
  const labels=new Set(),assigned=new Set(),seen=new Set();
  return groups.map(group=>{
    const {label,digest,index,notes}=group??{};
    check(slot(label)&&!labels.has(label)&&fingerprint(digest)&&Array.isArray(notes)&&notes.length>0,invalid);
    check(Number.isInteger(index)&&index>=0&&index<digests.length&&digest===digests[index],
      'Choose the title that went with each original picture.');
    check(!assigned.has(index),'Assign each original letter to a different option or leave one out.');
    labels.add(label);assigned.add(index);
    const local=group.authored===true;
    if(local)check(label===letter(index),invalid);
    return {label,digest,index,...(local?{authored:true}:{}),notes:notes.map((row,i)=>{
      const item=note(row);
      check(item&&!seen.has(item.id)&&seen.size<coverNoteLimit,invalid);
      seen.add(item.id);return {...item,id:'gb-'+label+'-'+(i+1)};
    })};
  });
}

export function exportPackage(groups){
  check(groups.length&&groups.every(group=>group.notes.length),'Choose the notes to download.');
  const images=groups.map(({label,digest})=>({label,digest}));
  const notes=groups.flatMap(g=>g.notes.map((n,i)=>{
    const {category,text,resolved,marks}=note(n);
    return {id:'gb-'+g.label+'-'+(i+1),variant:g.label,category,text,resolved,marks};
  }));
  // Without the native restore flag, Vibe Package reads just the original
  // slot labels. Its notes-only import replaces the existing feedback list.
  return {format:'vibe-note',version:1,source:{app:'GameBrain'},media:{kind:'image',label:images[0].label},
    gamebrain:{images},notes};
}
