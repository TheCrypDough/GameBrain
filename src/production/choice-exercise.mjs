import {options} from '../skill-choices.mjs';

export const variantGuide='Pick Before, Now or Both to try first. Give a short craft reason and a separate check the creator can perform. You only know the two settings. No claims of viewing, playing, measurements or results.';
const choices=['Before','Now','Both'];
const plain=value=>typeof value==='string'&&value.trim()&&value.length<=180&&value.isWellFormed()&&!/\p{Cc}|\u2028|\u2029/u.test(value);
const format=(side,why,check)=>'Try · '+side+'\nWhy · '+why+'\nCheck · '+check;
export function variantExercise(){
  return recommend(choices,variantGuide);
}
export function starterExercise(menu,exercises,leadTests,watchTests){
  if(watchTests)return options({side:menu,watch:Object.keys(watchTests)},
    'Choose a starting point for a silent draft comparison and the most useful visual test. '+
    Object.entries(watchTests).map(([name,[,check]])=>name+' · '+check).join(' '),
    ({side,watch})=>format(side,...watchTests[watch]));
  if(leadTests)return options({side:menu,focus:['notice','tradeoff','repeat']},
    'Choose a comparison and a purpose. Use notice for a first impression, tradeoff for what could be lost or repeat for consistency. Studio names the one setting that changes and supplies the craft check.',
    ({side,focus})=>{
      const entry=leadTests[side];
      const check=typeof entry==='string'?entry:entry?.check;
      if(!plain(check))return;
      const field=entry.setting?.split(' · ')[0];
      const frame=field?'Change only “'+field+'”. ':'Change just one setting. ';
      const why={
        notice:frame+'What do you notice first when you switch?',
        tradeoff:frame+'What gets easier to read, and what might you lose?',
        repeat:frame+'Try the second version first next time. Does your preference hold?'
      };
      return format(side,why[focus],check);
    });
  if(exercises)return options({side:menu,trial:['first','boundary']},
    'Recommend one listed setting and a test. Use first to teach a move or boundary to probe an edge case. Studio supplies the exact game rule.',
    ({side,trial})=>format(side,exercises[side].fact,exercises[side][trial]));
  if(menu?.length)return recommend(menu,'Choose a single offered change to try. Use only the named settings. Do not claim to have tested this.');
}
function recommend(sides,guide){
  return options({side:sides,why:null,check:null},
    guide+' Answer your own question in the creator’s language. Use one sentence of up to 180 characters each for why and check.',
    ({side,why,check})=>{
      const fold=s=>s.replace(/[ \t]*\r?\n[ \t]*/gu,' ').trim();
      why=fold(why);check=fold(check);
      if(plain(why)&&plain(check)&&why!==check)return format(side,why,check);
    },180);
}
// Edited or free-form replies stay readable. A shortcut always targets
// an immutable version or control above, never content from a model.
export function variantResult(reply,asks){
  if(!reply.testRole||!Object.hasOwn(asks,reply.testRole))return;
  return choiceResult(reply.body,choices);
}
export function choiceResult(body,sides){
  const [a,b,c,...extra]=body.split('\n');
  if(extra.length||!b||!c)return;
  const side=a.slice(6),why=b.slice(6),check=c.slice(8);
  if(sides.includes(side)&&plain(why)&&plain(check)&&body===format(side,why,check))return {side,why,check};
}
