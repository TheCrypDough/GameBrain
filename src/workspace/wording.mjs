// A wording check is intentionally literal. It cannot determine whether a
// scene is true. Keep the author's words and selected phrases visible.
const token=/[\p{L}\p{N}\p{M}+#]+/gu;
const fold=v=>v.normalize('NFKC').toLowerCase();
const terms=text=>[...text.matchAll(token)].map(match=>({word:fold(match[0]),start:match.index,end:match.index+match[0].length}));
const words=text=>terms(text).map(row=>row.word);
export const omitTitle='Omit from new specialist drafts · ';
export const omitLine=omit=>omit?.length?omitTitle+omit.join(', '):'';

export function phrases(list){
  if(!Array.isArray(list)||list.length>6)return null;
  const seen=new Set();
  for(const item of list){
    if(typeof item!=='string'||!item.isWellFormed()||item.length>48||/[\p{Cc},]/u.test(item)||item.trim()!==item)return null;
    const key=words(item).join(' ');
    if(!key||seen.has(key))return null;
    seen.add(key);
  }
  return list;
}

function spans(units,phrases){
  const found=[];
  for(const phrase of phrases){
    const target=words(phrase);
    if(!target.length)continue;
    for(let i=0;i<=units.length-target.length;i++){
      if(target.every((word,k)=>units[i+k].word===word))
        found.push({start:units[i].start,end:units[i+target.length-1].end});
    }
  }
  return found;
}
export const offBrief=(text,omit)=>Boolean(omit?.length&&spans(terms(text),omit).length);
export function compareWords(text,brief,omit){
  const source=new Set(words(brief)),units=terms(text),held=spans(units,omit);
  const parts=[];
  let start=0;
  for(const unit of units){
    const omitted=held.some(span=>span.start<=unit.start&&span.end>=unit.end);
    if(!omitted&&!source.has(unit.word))continue;
    if(start<unit.start)parts.push({text:text.slice(start,unit.start)});
    parts.push({text:text.slice(unit.start,unit.end),kind:omitted?'omit':'shared'});
    start=unit.end;
  }
  if(start<text.length)parts.push({text:text.slice(start)});
  return parts;
}


// Offer exact, bounded phrases drawn from the specialist's material. A
// capitalized run is a convenience for selecting a name, not a fact check.
export function draftWords(text,brief){
  const known=new Set(words(brief)),units=terms(text),parts=[],names=[],single=[];
  const seen=new Set();
  let end=0,group=[];
  const add=(list,value)=>{
    const key=words(value).join(' ');
    if(!seen.has(key)&&phrases([value])){list.push(value);seen.add(key);}
  };
  const flush=()=>{
    if(group.length>1)add(names,text.slice(group[0].start,group.at(-1).end));
    group=[];
  };
  for(const unit of units){
    const gap=text.slice(end,unit.start),value=text.slice(unit.start,unit.end);
    const fresh=!known.has(unit.word);
    const upper=fresh&&/^[\p{Lu}\p{Lt}\p{N}]/u.test(value);
    if(!upper||!/^[\s'-]*$/u.test(gap))flush();
    if(upper)group.push(unit);
    if(fresh)add(single,value);
    if(gap)parts.push({text:gap});
    parts.push({text:value,kind:fresh?'new':'shared'});
    end=unit.end;
  }
  flush();
  if(end<text.length)parts.push({text:text.slice(end)});
  return {parts,options:[...names,...single]};
}
