// Studio writes these two lines only after the creator chooses to add them.
// Recognize a reference by its complete form, never by a phrase in a reply.
export function lightLine({light,warmth}){
  return 'Compare the original light with exposure '+light+' and warmth '+warmth+
    ' on the Studio display RGB controls. Check a fixed surface and the subject at two moments. What detail could we lose?';
}
export function colorLine({palette,grade}){
  return 'Reference from dark to light · '+palette.join(' ')+' · '+grade.tint+'% influence.';
}

export function meterLine({row,rows,col,cols,before,after,low,high,light,warmth}){
  const area=row?'row '+row+' of '+rows+', column '+col+' of '+cols:'whole frame';
  return 'Light review · '+area+'. Brightness '+before+' to '+after+' of 255. Newly at a low limit '+low+'%, high '+high+'%. Exposure '+light+', warmth '+warmth+'.';
}

export function meterRecord(line){
  const parts=/^Light review · (?:row (\d) of (\d), column (\d) of (\d)|whole frame)\. Brightness (\d{1,3}) to (\d{1,3}) of 255\. Newly at a low limit (\d{1,3}(?:\.\d)?)%, high (\d{1,3}(?:\.\d)?)%\. Exposure (-?\d{1,2}), warmth (-?\d{1,2})\.$/u.exec(line);
  if(!parts)return null;
  const [row,rows,col,cols,before,after,low,high,light,warmth]=parts.slice(1).map(n=>Number(n??0));
  if(parts[1]&&(row<1||row>rows||rows>4||col<1||col>cols||cols>4)||
     before>255||after>255||low>100||high>100||Math.abs(light)>50||Math.abs(warmth)>60)return null;
  const result={row,rows,col,cols,before,after,low,high,light,warmth};
  return meterLine(result)===line?result:null;
}

export function references(brief){
  // A changed setting appends another measurement. Only prose supplies a subject.
  const notes=[],result={};
  for(const line of (brief??'').split(/\r?\n/u)){
    const values=/^Compare the original light with exposure (-?\d+) and warmth (-?\d+) /u.exec(line);
    if(values){
      const grade={light:Number(values[1]),warmth:Number(values[2])};
      if(Math.abs(grade.light)<=50&&Math.abs(grade.warmth)<=60&&lightLine(grade)===line){
        result.trial=grade;
        continue;
      }
    }
    const ramp=/^Reference from dark to light · ((?:#[0-9a-f]{6} ){4}#[0-9a-f]{6}) · (\d+)% influence\.$/u.exec(line);
    if(ramp){
      const ref={palette:ramp[1].split(' '),grade:{tint:Number(ramp[2])}};
      if(ref.grade.tint<=100&&colorLine(ref)===line){
        result.colors=ref;
        continue;
      }
    }
    const reading=meterRecord(line);
    if(reading){
      (result.readings??=[]).push(reading);
      continue;
    }
    if(line.trim())notes.push(line);
  }
  return {...result,hasSubjectBrief:notes.length>0};
}
