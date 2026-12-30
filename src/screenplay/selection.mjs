import {StudioError} from '../studio-fields.mjs';
import {screenplayLimits,asAction} from './format.mjs';

const invalid=()=>{throw new StudioError('Choose distinct passages from this edition, in book order.');};
const fields=(input,keys)=>input&&typeof input==='object'&&Object.keys(input).length===keys.length&&keys.every(k=>Object.hasOwn(input,k));

// The choices travel as occurrence pins. Neither a pasted passage nor a
// matching title can substitute for an approval of the exact book revision.
export function editionSelection(book,p,id){
  const {edition,copy}=book.editions.open(p,id);
  const chapters=copy.chapters.map(({id,title,version,body})=>{
    const {accepted}=book.open(p,id);
    return accepted?.revision===id?{id,title,version,body,decision:accepted.id}:{id,title,version};
  });
  return {id,number:edition.number,title:copy.title,chapters};
}

export function saveSelection({manuscript,screenplays},p,input){
  if(!fields(input,['id','edition','title','words','headings','scenes'])||typeof input.words!=='boolean'||
    typeof input.headings!=='boolean'||!Array.isArray(input.scenes)||!input.scenes.length||
    input.scenes.length>screenplayLimits.scenes)invalid();
  const {copy}=manuscript.editions.open(p,input.edition);
  const sequence=new Map(copy.chapters.map((chapter,i)=>[chapter.id,i]));
  let prior=-1,until=0;
  const scenes=input.scenes.map(row=>{
    if(!fields(row,['key','decision','start','end']))invalid();
    const {key,decision,start,end}=row;
    const source={decision,start,end};
    const passage=manuscript.passage(p,source);
    const position=sequence.get(passage.revision);
    if(position===undefined||position<prior||position===prior&&start<until||!passage.text.trim())invalid();
    prior=position;
    until=end;
    return {key,source,heading:input.headings?passage.title:'',body:input.words?asAction(passage.text):'',notes:''};
  });
  // save() rechecks the live chapter approvals under its transaction and
  // treats a repeated, identical save as a retry, even if an approval changed.
  return screenplays.save(p,{id:input.id,parent:null,fork:false,title:input.title,scenes});
}
