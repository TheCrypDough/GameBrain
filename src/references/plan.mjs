// A numbered reference is a direction for one use of a file. A source file
// never supplies the prompt, and a sequence number is not a file identifier.
export const methods={planning:'Preproduction',hybrid:'Live action + effects',generated:'Generated footage',game:'Game scene'};
const image=['image'], pictures=['image','video'], sound=['audio'], video=['video'], model=['model'];
export const roles={
  identity:['Face or silhouette',image,'What makes this character recognizable?'],
  profile:['Profile',image,'Which side faces the camera?'],
  back:['Rear view',image,'Which detail must survive the turn?'],
  turn:['Turntable',video,'Which side breaks the symmetry?'],
  expression:['Expression',pictures,'When does the expression change?'],
  outfit:['Wardrobe',pictures,'Layer order, fit and allowed variants'],
  material:['Material',image,'Finish, pattern scale and wear'],
  prop:['Prop or product',pictures,'Shape, size and how it is held'],
  place:['Location',pictures,'Layout, scale and direction of light'],
  light:['Lighting',image,'Key direction, contrast and color'],
  style:['Style or brand',image,'Palette, type and safe space'],
  opening:['First frame',image,'How does the shot open?'],
  closing:['Last frame',image,'Where should the next cut land?'],
  motion:['Action or blocking',video,'Movement only. Describe the action.'],
  camera:['Camera guide',video,'Describe the camera timing. Ignore the stand-ins.'],
  plate:['Source footage',video,'What stays and what gets replaced?'],
  mask:['Mask or matte',pictures,'Region to affect and edge behavior'],
  voice:['Voice',sound,'Speaker, language, delivery and emotion'],
  dialogue:['Dialogue',sound,'Whose line and what should it sound like?'],
  ambience:['Ambience or SFX',sound,'Which sound locates the scene?'],
  music:['Music',sound,'Which beat must land with the picture?'],
  model:['3D model',model,'Units, pivot, collision and rig'],
  scene:['Blender scene',model,'Which object or camera is the source?'],
  track:['Tracking data',['document','file'],'Solve, coordinate system and scale'],
  script:['Script or notes',['document'],'Which section belongs to this shot?']
};
export const recipes={
  shot:['Match a shot',['motion','identity','place']],
  cast:['Character views',['identity','profile','back','outfit']],
  dialogue:['Dialogue',['identity','voice','place','dialogue']],
  product:['Product shot',['prop','material','light','style']],
  effects:['Composite',['plate','mask','scene','track']],
  bridge:['Continue a take',['plate','opening','closing']],
  game:['Game asset',['model','prop','material','motion']]
};
export const shapes={wide:'16:9',tall:'9:16',square:'1:1',scope:'21:9'};
export const maxRows=24;
const group={image:'Image',video:'Video',audio:'Audio'};
export const compatible=(role,file)=>roles[role][1].includes(file.kind)&&(role!=='scene'||file.extension==='blend')&&
  (role!=='track'||['csv','txt','json','bvh','abc','xml'].includes(file.extension));
export const personal=['identity','profile','back','turn','expression','voice','dialogue','plate','motion'];
export const canReplace=role=>['identity','prop','model','outfit'].includes(role);

export function reviewPlan(data,pins,motion){
  const counts={image:0,video:0,audio:0},issues=[],lines=[],items=[];
  const proxy=motion&&motion.actor!=='none';
  let total=0;
  const seen=new Set();
  let linked=0;
  for(const [i,row] of data.rows.entries()){
    const file=pins.get(row.version);
    const credit=file?.credit||row.credit||'',rights=file?.rights||row.rights||'';
    const index=i+1, label=roles[row.role][0];
    if(!row.version)issues.push('Choose a file for '+index+' · '+label+'.');
    else if(!file||!file.pinned)issues.push('Pin the original file again for '+index+' · '+label+'.');
    else if(!compatible(row.role,file))issues.push('Change the file type for '+index+' · '+label+'.');
    if(!row.cue.trim())issues.push('Describe what '+index+' controls.');
    if(row.proxy)linked++;
    if(file){
      total+=file.size;
      if(seen.has(file.id))issues.push('Use each file once. Combine its directions in one row.');
      seen.add(file.id);
      if(!credit.trim()||!rights.trim())issues.push('Check the credit and usage rights for '+index+'.');
      if(file.camera&&data.move&&file.camera!==data.move)issues.push('Use the camera version that produced file '+index+'.');
    }
    const tag=file&&group[file.kind]?'@'+group[file.kind]+' '+(++counts[file.kind]):'';
    const when=row.start===null||row.start===''||row.start===undefined?'':' · frames '+row.start+'–'+row.end;
    const prefix=tag||'File '+String(index).padStart(2,'0');
    const code=row.entry?row.code+' v'+row.revision+' · ':'';
    if(row.version)lines.push(prefix+' · '+code+label+(row.proxy&&proxy?' · replaces '+motion.actor:'')+when+' — '+row.cue);
    items.push({...row,index,tag,file,credit,rights});
  }
  if(!items.length)issues.push('Add a reference before review.');
  if(proxy&&!linked)issues.push('Choose which reference replaces the '+motion.actor+' stand-in.');
  if(!proxy&&linked)issues.push('There is no stand-in on this move. Clear the replacement.');
  if(linked>1)issues.push('Only one reference can replace this stand-in.');
  const direction=[data.action,...lines,data.keep&&'Keep · '+data.keep,data.avoid&&'Exclude · '+data.avoid].filter(Boolean).join('\n');
  return {items,counts,issues,total,script:direction,performance:items.some(row=>personal.includes(row.role))};
}
