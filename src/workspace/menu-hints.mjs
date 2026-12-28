// Local, optional hints for named menu items. A match is never permission
// to fix a value, nor evidence that a specialist made an error.
const words=s=>s.normalize('NFKC').toLowerCase().replace(/(\d)\.(\d)/gu,'$1·$2')
  .replace(/(^|[^\p{L}\d])[-−](?=\d)/gu,'$1minus ').replaceAll('%',' percent ')
  .match(/[\p{L}\p{N}]+(?:·\d+)?/gu)??[];
const same=(tokens,part,i)=>i>=0&&part.every((v,j)=>v===tokens[i+j]);
const skip=new Set('a an the at or and to on of with for as it out in this that is off by one two no left right up down high low light medium dark soft hard open start finish play run still hold look watch only normal warm cold light clean fine slow fast full first second last yes use keep now next default'.split(' '));
function phrases(brief){
  return brief.split(/(?:[!?,\n;。]|(?<!\d)\.|\.(?!\d)|\b(?:but|instead|however)\b)/iu)
    .filter(s=>!/\b(?:not|no|never|without|avoid|exclude|rather than|except|anything but|don['’]?t|isn['’]?t|won['’]?t|can['’]?t|remove|skip|neither|nor|ignore)\b/iu.test(s))
    .map(words);
}
function named(tokens,start,end,label){
  const terms=words(label.replace(/\(.*?\)/gu,'')).filter(x=>x!=='percent');
  if(!terms.length)return false;
  const after=tokens[end]==='percent'?end+1:end;
  return same(tokens,terms,start-terms.length)||same(tokens,terms,after)||
    ['of','is','at','to'].includes(tokens[start-1])&&same(tokens,terms,start-terms.length-1);
}

export function menuHints(brief,items){
  const clauses=phrases(brief);
  const found=[];
  for(const item of items){
    if(!item.options)continue;
    const matches=[];
    for(const value of item.options){
      const part=words(value);
      if(!part.length)continue;
      for(const [clause,tokens] of clauses.entries()){
        for(let i=0;i+part.length<=tokens.length;i++){
          if(!same(tokens,part,i))continue;
          const end=i+part.length;
          const labeled=named(tokens,i,end,item.label)||
            item.label==='Gesture'&&tokens[end]==='at'&&/^\d+$/u.test(tokens[end+1]??'');
          if(!labeled&&(part.length===1&&(part[0].length<3||skip.has(part[0]))||
            !part.some(t=>/\p{L}/u.test(t)&&!['minus','percent'].includes(t))))continue;
          matches.push({clause,i,end,labeled,value});
        }
      }
    }
    // "Strong left" should not also suggest the shorter option "Left".
    const best=matches.filter(m=>!matches.some(q=>q!==m&&m.clause===q.clause&&
      q.i<=m.i&&q.end>=m.end&&(q.i<m.i||q.end>m.end)));
    const values=new Set(best.map(m=>m.value));
    if(values.size===1)found.push({...item,value:best[0].value,labeled:best.some(m=>m.labeled)});
  }
  // A match shared by two settings needs a label to disambiguate it.
  return found.filter(m=>m.labeled||!items.some(other=>(other.role!==m.role||other.key!==m.key)&&
    other.options?.includes(m.value)));
}
