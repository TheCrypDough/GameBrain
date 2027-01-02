// A creator can protect up to three words or short phrases from the
// approved text. Segmenting avoids “art” matching “cart” in an ending.
const marker='\nKeep these words · ';
const words=new Intl.Segmenter('und',{granularity:'word'});
const normalize=s=>s.normalize('NFC').toLowerCase();
function contains(text,term){
  const line=normalize(text),key=normalize(term);
  const parts=[...words.segment(line)];
  const boundary=end=>end===line.length||parts.some(part=>part.index===end);
  return parts.some(({index})=>line.startsWith(key,index)&&
    (boundary(index+key.length)||/^[’']s/u.test(line.slice(index+key.length))&&boundary(index+key.length+2)));
}
export function hasPhrases(lines,terms=[]){
  return terms.every(term=>lines.some(text=>contains(text,term)));
}
export function lockedQuestion(original,base,selection){
  if(!selection.trim())return base;
  const terms=selection.split(',').map(s=>s.trim());
  if(terms.length>3||new Set(terms.map(normalize)).size!==terms.length||
    terms.some(s=>!s.isWellFormed()||s.length>36||!/[\p{L}\p{N}]/u.test(s)||/[\p{Cc}\u2028\u2029]/u.test(s))||
    !hasPhrases(Object.values(original),terms))return;
  return base+marker+terms.join(', ');
}
export function selectedPhrases(draft,message){
  if(!draft?.selectedParts||!message.startsWith(draft.direction+marker))return;
  const opening=draft.subject?.startsWith('sampler.')&&draft.selectedParts.preview?.words&&draft.firstWords;
  const key=opening?'preview':'playable';
  const original=opening?{opening}:draft.subject?.startsWith('detail.')&&draft.selectedParts.playable?.original;
  const selection=message.slice(draft.direction.length+marker.length);
  if(!original||lockedQuestion(original,draft.direction,selection)!==message)return;
  return {...draft.selectedParts,[key]:{...draft.selectedParts[key],terms:selection.split(', ')}};
}
