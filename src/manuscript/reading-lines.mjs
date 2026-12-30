// Positions use the chapter's UTF-16 offsets, just like text selection in
// Manuscript. Whitespace can separate recordings. The words never change.
export const maxParts=6,linesPerRead=12;
const limit=420;
const quoted=/“[^”\n]+”|«[^»\n]+»|「[^」\n]+」|『[^』\n]+』|"[^"\n]+"/gu;
const tail=/^[\p{P}\p{M}]+$/u;
export function spanFor(body,from,to){
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<=from||to>body.length)return;
  const selected=body.slice(from,to);
  if(!selected.isWellFormed()||!selected.trim())return;
  return [from+selected.length-selected.trimStart().length,from+selected.trimEnd().length];
}

function boundary(body,start){
  const chunk=body.slice(start,start+limit);
  const after=Math.floor(limit*.4);
  let at=0;
  for(const stop of chunk.matchAll(/[.!?…。！？][”"’」』]?(?=\s)|[。！？]/gu))
    at=stop.index+stop[0].length;
  if(at<after){
    at=0;
    for(const gap of chunk.matchAll(/\s/gu))at=gap.index;
  }
  if(!at)at=chunk.isWellFormed()?limit:limit-1;
  return start+at;
}

export function readingSections(body,start=0,end=body.length){
  const range=spanFor(body,start,end);
  if(!range)return [];
  const lines=[];
  function add(a,b,quote){
    const bounds=spanFor(body,a,b);
    if(!bounds)return;
    let [from,to]=bounds;
    const last=lines.at(-1);
    if(last&&to-last.start<=limit&&tail.test(body.slice(from,to))){
      last.end=to;return;
    }
    while(to-from>limit){
      const stop=boundary(body,from);
      const next=spanFor(body,from,stop);
      if(next)lines.push({start:next[0],end:next[1],quote});
      from=stop;
      while(from<to&&/\s/u.test(body[from]))from++;
    }
    if(from<to)lines.push({start:from,end:to,quote});
  }
  for(const row of body.slice(start,end).matchAll(/[^\n]+/gu)){
    const offset=start+row.index;
    let at=offset;
    for(const match of row[0].matchAll(quoted)){
      const a=offset+match.index,b=a+match[0].length;
      add(at,a,false);add(a,b,true);at=b;
    }
    add(at,offset+row[0].length,false);
  }
  const sections=[];
  for(let i=0;i<lines.length;i+=linesPerRead)sections.push(lines.slice(i,i+linesPerRead));
  return sections;
}
