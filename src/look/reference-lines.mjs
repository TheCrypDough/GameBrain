// Studio writes these two lines only after the creator chooses to add them.
// Recognize a reference by its complete form, never by a phrase in a reply.
export function lightLine({light,warmth}){
  return 'Compare the original light with exposure '+light+' and warmth '+warmth+
    ' on the Studio display RGB controls. Check a fixed surface and the subject at two moments. What detail could we lose?';
}
export function colorLine({palette,grade}){
  return 'Reference from dark to light · '+palette.join(' ')+' · '+grade.tint+'% influence.';
}

export function references(brief){
  const notes=[],result={};
  for(const line of (brief??'').split(/\r?\n/u)){
    const values=/^Compare the original light with exposure (-?\d+) and warmth (-?\d+) /u.exec(line);
    if(values){
      const grade={light:Number(values[1]),warmth:Number(values[2])};
      if(Math.abs(grade.light)<=50&&Math.abs(grade.warmth)<=60&&lightLine(grade)===line&&!result.trial){
        result.trial=grade;
        continue;
      }
    }
    const ramp=/^Reference from dark to light · ((?:#[0-9a-f]{6} ){4}#[0-9a-f]{6}) · (\d+)% influence\.$/u.exec(line);
    if(ramp){
      const ref={palette:ramp[1].split(' '),grade:{tint:Number(ramp[2])}};
      if(ref.grade.tint<=100&&colorLine(ref)===line&&!result.colors){
        result.colors=ref;
        continue;
      }
    }
    if(line.trim())notes.push(line);
  }
  return {...result,hasSubjectBrief:notes.length>0};
}
