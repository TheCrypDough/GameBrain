export const options={
  home:['Home',['Loft','Garden','Skyline']],
  hour:['Meet at',[10,12,14]],
  supply:['Starting supplies',[0,1,2]],
  first:['A’s routine',['Maker','Grower','Host']],
  second:['B’s routine',['Grower','Maker','Host']],
  priority:['Room priority',['Alternate','Most tired','Earlier request']],
  retry:['Meet again after · hours',[1,2,3]],
  outage:['Room closure',['None','Kitchen at 10','Workshop at 13','Garden at 15']],
  moodA:['A reacts by',['Talking','Taking space','Helping']],
  moodB:['B reacts by',['Helping','Talking','Taking space']],
  interval:['Checkpoint every · hours',[1,2,4]],
  goal:['Creations needed',[2,4,6]]
};
export const initial={
  genre:'life',title:'New household',home:'Loft',hour:12,supply:1,
  first:'Maker',second:'Grower',priority:'Alternate',retry:2,outage:'Workshop at 13',
  moodA:'Talking',moodB:'Helping',interval:2,goal:4,nameA:'Kai',nameB:'Rue'
};
function name(value,max){
  if(typeof value!=='string'||!value.trim()||value.length>max||!value.isWellFormed()||/\p{Cc}/u.test(value))
    throw new Error('Use a name on one line, up to '+max+' characters.');
  return value.trim();
}
export function readLevel(data){
  if(!data||data.genre!=='life'||Object.keys(data).length!==Object.keys(initial).length||
    Object.keys(initial).some(key=>!Object.hasOwn(data,key)))throw new Error('Check this household.');
  const out={genre:'life',title:name(data.title,80)};
  for(const [key,[label,list]] of Object.entries(options)){
    if(!list.includes(data[key]))throw new Error('Check '+label.toLowerCase()+'.');
    out[key]=data[key];
  }
  out.nameA=name(data.nameA,22);out.nameB=name(data.nameB,22);
  if(out.nameA.toLowerCase()===out.nameB.toLowerCase())throw new Error('Give the residents different names.');
  return out;
}
export const layout=d=>readLevel(d);
export const problem=()=>'';
export function pack(d){
  const {title,...level}=readLevel(d);
  return {format:'gamebrain.household',version:1,level};
}
export function unpack(raw,title='Household'){
  if(!raw||raw.format!=='gamebrain.household'||raw.version!==1||Object.keys(raw).length!==3||
    !raw.level||Object.hasOwn(raw.level,'title'))throw new Error('Choose a GameBrain household JSON file.');
  return readLevel({...raw.level,title});
}
