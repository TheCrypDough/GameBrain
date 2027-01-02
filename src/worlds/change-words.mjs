// Two short, bounded phrases. Preserve every space and punctuation mark.
// Match whole words in order so repeated names stay with their context.
const words=new Intl.Segmenter('und',{granularity:'word'});
const split=text=>[...words.segment(text)].map(part=>part.segment);

export function compareWords(before,after){
  if(before.length>280||after.length>180)throw new RangeError('Compare one short opening.');
  const a=split(before),b=split(after);
  const score=Array.from({length:a.length+1},()=>new Uint16Array(b.length+1));
  for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--){
    score[i][j]=a[i]===b[j]?score[i+1][j+1]+a[i].length:Math.max(score[i+1][j],score[i][j+1]);
  }
  const original=[],suggestion=[];
  function put(row,text,changed){
    if(row.at(-1)?.changed===changed)row.at(-1).text+=text;
    else row.push({text,changed});
  }
  let i=0,j=0;
  while(i<a.length||j<b.length){
    if(a[i]===b[j]){
      put(original,a[i++],false);
      put(suggestion,b[j++],false);
    }else if(j===b.length||i<a.length&&score[i+1][j]>=score[i][j+1]){
      put(original,a[i++],true);
    }else put(suggestion,b[j++],true);
  }
  return {original,suggestion};
}
