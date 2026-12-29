// Reading prompts, never proof of a contradiction. Only compare a named
// subject in a short directive with a nearby opposite description.
const ideas=[
  [/\b(?:reveal|show|display)\b/iu,/\b(?:unseen|concealed|invisible|obscured|hidden|offscreen|out of (?:view|sight|frame))\b/iu,'visibility'],
  [/\b(?:hide|conceal|obscure)\b/iu,/\b(?:clearly visible|comes? into view|revealed|on display|in full view)\b/iu,'visibility'],
  [/\b(?:unlock|open)\b/iu,/\b(?:stays?|remains?|kept|still|is) (?:closed|shut|locked)\b/iu,'access'],
  [/\b(?:close|lock|seal)\b/iu,/\b(?:stays?|remains?|kept|still|is) (?:wide )?(?:open|unlocked)\b/iu,'access']
];
const skip=new Set('this that them only player next first then into from near with when your their before after which should until where while each every there just across over above'.split(' '));
export function directionCue(brief,value){
  if(!brief||!value)return;
  const replies=value.toLowerCase().split(/[.!?\n;,]/u);
  for(const sentence of brief.toLowerCase().split(/[.!?\n;,]/u)){
    for(const [order,opposite,topic] of ideas){
      const match=order.exec(sentence.trim());
      if(!match||match.index>0&&!/^(?:please|always|then|must|please always) $/u.test(sentence.trim().slice(0,match.index)))continue;
      const named=sentence.trim().slice(match.index+match[0].length).match(/[a-z]+/gu)?.slice(0,5)??[];
      for(const word of named.slice().reverse()){
        if(word.length<4||skip.has(word))continue;
        for(const line of replies){
          const against=opposite.exec(line);
          if(!against||/\b(?:not|never|no longer|avoid|without)\s+(?:\w+\s+){0,2}$/u.test(line.slice(0,against.index)))continue;
          const before=line.slice(Math.max(0,against.index-56),against.index).match(/[a-z]+/gu)??[];
          if(before.slice(-5).includes(word))return 'Check '+topic+' · The brief says “'+match[0]+'” near “'+word+
            '”. This proposal says “'+against[0]+'”. Check the timing and meaning before passing it on.';
        }
      }
    }
  }
}
