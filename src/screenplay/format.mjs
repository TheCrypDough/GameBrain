// The desk uses one heading per scene. A line starting with @ introduces
// dialogue until a blank line. No guessing based on capitalization.
export const screenplayLimits=Object.freeze({scenes:250,heading:160,title:110,body:24000,notes:1800,total:450000});

export function paragraphs(body){
  let mode='action';
  const result=[];
  for(const raw of body.split(/\r\n?|\n/u)){
    const line=raw.trim();
    if(!line){mode='action';continue}
    const first=line[0],rest=line.slice(1).trim();
    if(first==='@'){
      result.push({type:'Character',text:rest});
      mode='speech';
    }else if(first==='!'||first==='>'){
      result.push({type:first==='!'?'Action':'Transition',text:rest});
      mode='action';
    }else if(mode==='speech'){
      result.push({type:line.startsWith('(')&&line.endsWith(')')?'Parenthetical':'Dialogue',text:line});
    }else result.push({type:'Action',text:line});
  }
  return result;
}

export function sceneIssue({heading,body}){
  if(!heading.trim())return 'Name the location and time.';
  const blocks=paragraphs(body);
  if(!blocks.length)return 'Write an action or a line of dialogue.';
  let speech=false,content=false;
  for(const {type,text} of blocks){
    if(!text)return 'Fill in the empty '+type.toLowerCase()+' line.';
    if(type==='Dialogue'){content=true;speech=false}
    else if(type!=='Parenthetical'){
      if(speech)return 'Add dialogue after the character name.';
      speech=type==='Character';
      if(type==='Action')content=true;
    }
  }
  if(speech)return 'Add dialogue after the character name.';
  if(!content)return 'Write an action or a line of dialogue.';
  return '';
}

export function scriptBlocks(scenes){
  return scenes.flatMap(s=>[{type:'Scene Heading',text:s.heading.trim()},...paragraphs(s.body)]);
}
