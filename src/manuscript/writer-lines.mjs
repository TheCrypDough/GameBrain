export const saysLine=text=>/["“«「『„‘][^"”»」』“‘’\n]{1,400}["”»」』“’]|(?:^|\n)\s*[—–-]\s*\S|(?:^|\s)'[^'\n]{1,400}'(?=\s|$)/u.test(text);

// Keep quoted speech together. The keys are meaningful within one discussion.
export function editorialLines(alternatives){
  const choices=[];
  for(const [i,{by,passage}] of alternatives.entries()){
    const lines=passage.split(/\n+/u).flatMap(line=>saysLine(line)?[line]:line.split(/(?<=[.!?。？！])\s+/u))
      .map(text=>text.trim()).filter(Boolean);
    for(const [j,text] of lines.entries())choices.push({key:'w'+(i+1)+'s'+(j+1),by,text});
  }
  return choices;
}

// Compare only visible wording. The author decides whether an echo is intentional.
export function echo(lines){
  const prior=new Set();
  for(const line of lines){
    const words=line.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
    const phrases=words.slice(3).map((_,i)=>words.slice(i,i+4).join(' '));
    const match=phrases.find(words=>prior.has(words));
    if(match)return 'Repeated wording · “'+match+'”. Check whether you want that echo.';
    for(const words of phrases)prior.add(words);
  }
  return '';
}
