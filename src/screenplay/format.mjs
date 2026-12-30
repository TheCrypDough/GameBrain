// The desk uses one heading per scene. A line starting with @ introduces
// dialogue until a blank line. No guessing based on capitalization.
export const reviewLimit=680;
export function asAction(prose){
  return prose.split('\n').map(line=>line.trim()?'!'+line:'').join('\n');
}
export const screenplayLimits=Object.freeze({scenes:250,heading:160,title:110,body:24000,notes:1800,total:450000});

// The source desk and the voice desk agree on offsets in UTF-16.
// A continuation line is a separate cue. Whitespace ends a speaker's turn.
function blocks(body,positions){
  let mode='action',speaker=null;
  const result=[];
  for(const match of body.matchAll(/([^\r\n]*)(?:\r\n?|\n|$)/gu)){
    const raw=match[1],line=raw.trim();
    if(!line){mode='action';speaker=null;continue}
    const first=line[0],rest=line.slice(1).trim();
    const start=match.index+raw.indexOf(line);
    if(first==='@'){
      result.push({type:'Character',text:rest});
      speaker={name:rest,at:start};
      mode='speech';
    }else if(first==='!'||first==='>'){
      result.push({type:first==='!'?'Action':'Transition',text:rest});
      mode='action';
    }else if(mode==='speech'){
      const direction=line.startsWith('(')&&line.endsWith(')');
      result.push({type:direction?'Parenthetical':'Dialogue',text:line,
        ...(positions&&!direction&&{...speaker,start,end:start+line.length})});
    }else result.push({type:'Action',text:line});
  }
  return result;
}
export function paragraphs(body){return blocks(body,false)}
export function dialogueCues(body){
  return blocks(body,true).filter(block=>block.type==='Dialogue');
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
