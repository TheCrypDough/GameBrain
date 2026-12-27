export const filmShots=[
  {name:'Opening',frames:48,hint:'Where does the eye land first?'},
  {name:'Turn',frames:72,hint:'Which detail changes what we think we saw?'},
  {name:'Hold',frames:36,hint:'What stays on screen after the change?'}
];
const fieldNames=shots=>['title','intent','format',...shots.flatMap((_,i)=>
  ['name','picture','notes','frames'].map(k=>k+(i+1)))];
export const filmFields=fieldNames(filmShots);
const pair=filmShots.slice(0,2);
export const pairFields=fieldNames(pair);

// The first two directions are editable. Shot three stays empty until
// the creator supplies it. Saving always validates a complete script.
export function rehearsalOpening(fields){
  const {board,frames}=readScript(fields,pair);
  const seed={title:board.title,format:board.format,intent:board.intent};
  board.shots.forEach(({title,picture,notes},i)=>{
    const n=i+1;
    seed['name'+n]=title;
    seed['picture'+n]=picture;
    seed['notes'+n]=notes;
    seed['frames'+n]=frames[i];
  });
  return seed;
}

export function filmScript(fields){
  return readScript(fields,filmShots);
}

function readScript(fields,parts){
  function text(key,label,max,optional=false){
    const raw=fields[key];
    if(typeof raw!=='string'||!raw.isWellFormed()||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(raw))
      throw new Error('Use plain text for '+label+'.');
    const value=raw.replace(/\r\n?/gu,'\n').trim();
    if((!value&&!optional)||value.length>max)throw new Error('Check '+label+' · up to '+max+' characters.');
    return value;
  }
  const {format}=fields;
  if(!['landscape','portrait'].includes(format))throw new Error('Choose a film format.');
  const title=text('title','film title',100),intent=text('intent','direction',1400);
  const frames=[];
  const shots=parts.map((_,i)=>{
    const n=i+1,raw=fields['frames'+n];
    if(typeof raw!=='string'||!/^[1-9]\d{0,3}$/u.test(raw)||Number(raw)>1440)
      throw new Error('Shot '+n+' needs 1–1,440 whole frames.');
    frames.push(Number(raw));
    return {title:text('name'+n,'shot '+n+' name',80),picture:text('picture'+n,'shot '+n+' picture',380),
      notes:text('notes'+n,'shot '+n+' sound or transition',240,true)};
  });
  return {board:{title,format,intent,shots},frames};
}
