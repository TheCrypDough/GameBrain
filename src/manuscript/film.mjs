export const filmShots=[
  {name:'Opening',frames:48,hint:'Where does the eye land first?'},
  {name:'Turn',frames:72,hint:'Which detail changes what we think we saw?'},
  {name:'Hold',frames:36,hint:'What stays on screen after the change?'}
];
export const filmFields=['title','intent','format',...filmShots.flatMap((_,i)=>
  ['name','picture','notes','frames'].map(k=>k+(i+1)))];

export function filmScript(fields){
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
  const shots=filmShots.map((_,i)=>{
    const n=i+1,raw=fields['frames'+n];
    if(typeof raw!=='string'||!/^[1-9]\d{0,3}$/u.test(raw)||Number(raw)>1440)
      throw new Error('Shot '+n+' needs 1–1,440 whole frames.');
    frames.push(Number(raw));
    return {title:text('name'+n,'shot '+n+' name',80),picture:text('picture'+n,'shot '+n+' picture',380),
      notes:text('notes'+n,'shot '+n+' sound or transition',240,true)};
  });
  return {board:{title,format,intent,shots},frames};
}
