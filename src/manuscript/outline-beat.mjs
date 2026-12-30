import {StudioError} from '../studio-fields.mjs';
import {media} from './continuity.mjs';

const labels={previous:'Previous beat',setup:'Required setup',next:'Next beat'};
const words=step=>[step.title,step.detail].filter(Boolean).join('\n');

export function outlineBeat(book,p,id,other){
  const outline=book.outlines.open(p,id);
  const {steps}=outline;
  const index=steps.findIndex(row=>'beat.'+row.key===other);
  if(index<0)throw new StudioError('Open a saved beat in this outline.',404);
  const step=steps[index],nearby={previous:steps[index-1],setup:steps.find(x=>x.key===step.needs),next:steps[index+1]};
  const options=[];
  for(const [part,item] of Object.entries(nearby)){
    if(!item)continue;
    const same=options.find(option=>option.number===steps.indexOf(item)+1);
    if(same){same.label+=' · '+labels[part];continue;}
    options.push({part,label:labels[part],number:steps.indexOf(item)+1,text:words(item)});
  }
  return {outline,step,index,options,focus:words(step),other};
}

export function beatSource(book,p,ref){
  const {outline,focus,index,options}=outlineBeat(book,p,ref.first,ref.second);
  if(!Array.isArray(ref.context)||ref.context.length>options.length||
      new Set(ref.context).size!==ref.context.length)throw new StudioError('Choose the context to share with the writing team.');
  const beat={medium:media[outline.medium],focus};
  if(ref.context.length)beat.context=ref.context.map(part=>{
    const item=options.find(option=>option.part===part);
    if(!item)throw new StudioError('Review the beats alongside this one.');
    return {relation:item.label,text:item.text};
  });
  const {medium,latest}=outline;
  return {beat,medium,changed:latest!==outline.id,label:'Beat '+(index+1)+' · v'+outline.version};
}

export function saveBeatDraft({book,write,p,id,other,input}){
  if(!input||Object.keys(input).length!==5||!['chapter','plan','fork','title','body'].every(k=>Object.hasOwn(input,k))||
     typeof input.fork!=='boolean'||input.plan===input.chapter)
    throw new StudioError('Check the chapter and how to save it.');
  return write(()=>{
    const {outline,step,index}=outlineBeat(book,p,id,other);
    const {chapter,plan,fork,title,body}=input;
    // A branch gets its own chapter lineage, even when this beat already
    // points at a published source. Continuing checks both current heads.
    book.save(p,{id:chapter,parent:fork?null:step.revision,title,body});
    const steps=outline.steps.map((s,i)=>i===index?{...s,revision:chapter}:s);
    book.outlines.save(p,{id:plan,title:outline.title,medium:outline.medium,note:outline.note,parent:id,fork,steps});
    return {chapter,plan};
  });
}
