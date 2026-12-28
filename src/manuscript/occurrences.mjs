// Only the selected words and a nearby fragment on the same line belong
// on the review page. Preserve UTF-16 positions from the saved LF draft.
export function context(body,start,end){
  const left=body.slice(Math.max(0,start-85),start).split('\n').at(-1);
  const right=body.slice(end,end+85).split('\n')[0];
  return {
    before:left.isWellFormed()?left:left.slice(1),
    text:body.slice(start,end),
    after:right.isWellFormed()?right:right.slice(0,-1)
  };
}

export function occurrences(body,text){
  const positions=[];
  if(!text)return positions;
  for(let pos=body.indexOf(text);pos!==-1;pos=body.indexOf(text,pos+1))positions.push(pos);
  return positions;
}
