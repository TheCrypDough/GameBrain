import {marks,lights,stageTime} from './stage.mjs';
import {stageProfile,stageStyles,surfaceModes,shotStyle,finishOnly,colorScope} from './stage-style.mjs';

export const designShapes={
  'blender-camera-and-shots-specialist':'sceneBlocking',
  'animation-layout-artist':'sceneCues',
  'lighting-artist':'sceneLighting',
  colorist:'sceneColor',
  compositor:'sceneSurface',
  animator:'sceneMovement'
};

const values=ns=>Object.fromEntries(ns.map(n=>[n,String(n)]));
const cues=values([0,3,6,8,12,18,24,30,36,48,60,72,96]);
const choices={
  marks,gap:values([110,125,140,150,165,180,200,225,250,275,300]),
  cueA:cues,cueB:cues,light:lights,finish:stageStyles,
  mix:values([20,35,50,65,80,90,100]),texture:surfaceModes,
  step:{1:'Smooth',2:'On twos',3:'On threes',4:'Stepped'}
};
const numeric=new Set(['gap','cueA','cueB','mix','step']);
function choose(key,label,hint){
  const items=Object.values(choices[key]);
  return [key,label,Math.max(...items.map(t=>t.length)),hint+' Choose one of '+items.join(', ')+'.',items];
}

export const designForms={
  sceneBlocking:[
    choose('marks','Facing','Position two performers so their gestures read in the camera.'),
    choose('gap','Distance (cm)','Leave room for the hand or object between them.'),
    ['axis','Screen direction',154,'Give one eyeline or silhouette check in the widest angle.']
  ],
  sceneCues:[
    choose('cueA','A starts (frame)','Start A on this zero-based frame. Earlier frames hold the starting pose.'),
    choose('cueB','B starts (frame)','Time the response of B from the start of the whole scene.'),
    ['beat','Performance beat',150,'Name the cause and the reaction in viewing order.']
  ],
  sceneLighting:[
    choose('light','Scene light','Set a source that separates the subject through every camera change.'),
    ['detail','Light test',150,'Name the edge or gesture to inspect on both sides of a cut.'],
    ['checkLight','Continuity',150,'Give one way to detect a lost highlight or unreadable shadow.']
  ],
  sceneColor:[
    choose('finish','Color treatment','Choose a color treatment for the intended medium and mood.'),
    choose('mix','Strength (%)','Balance the color treatment against the original materials.'),
    ['reason','Intent',150,'Say which surface must retain its identity at this strength.']
  ],
  sceneSurface:[
    choose('texture','Finish detail','Choose a surface that clarifies the action at phone size.'),
    ['edge','Compositing test',150,'Give a precise contour or fine detail to watch on the moving subject.'],
    ['cue','Comparison',150,'Describe a specific difference to look for in the untreated image.']
  ],
  sceneMovement:[
    choose('step','Pose cadence','A 24 fps camera can photograph each pose for 1, 2, 3 or 4 frames respectively.'),
    ['gesture','Gesture test',150,'Name the fastest gesture to inspect in motion.'],
    ['settle','Motion check',150,'Identify an acting beat where a longer hold could help or harm.']
  ]
};

export function designSetting(shape,key,text){
  const items=designForms[shape]?.find(f=>f[0]===key)?.[4];
  if(!items?.includes(text))return null;
  const code=Object.keys(choices[key]).find(k=>choices[key][k]===text);
  return {control:key,value:numeric.has(key)?Number(code):code};
}

export function designSettings(plan,index){
  const style=index===undefined?plan.style:shotStyle(plan,plan.shots[index]);
  return {marks:plan.marks,gap:plan.gap,light:plan.light,cueA:plan.a.delay,cueB:plan.b.delay,
    finish:style?.source??'none',mix:style?.mix??0,texture:style?.texture??'clean',step:plan.style?.step??1};
}
export const sceneControl=key=>Object.hasOwn(choices,key);
export function designLabel(key,value){
  const units={gap:' cm',mix:'%',cueA:'f',cueB:'f'};
  if(units[key])return value+units[key];
  if(key==='finish'&&value==='project')return 'Saved project look';
  if(key==='finish'&&value==='none')return 'Original color';
  return choices[key]?.[value];
}
export function designLimit({cast,plan},{control,value}){
  if(cast.length===1&&['marks','gap','cueB'].includes(control))return 'Requires a B performance.';
  if(['cueA','cueB'].includes(control)&&value>=stageTime(plan).frames)return 'This cue falls after the last frame.';
  if(plan.set==='key'&&['finish','mix','texture'].includes(control))return 'Green screen uses untreated colors.';
  return '';
}

// Apply only chosen fields. Preserve an existing project grade, including
// its source revision, unless the creator chooses a replacement.
export function directScene(plan,values,index){
  if(values.has('marks'))plan.marks=values.get('marks');
  if(values.has('gap'))plan.gap=values.get('gap');
  if(values.has('cueA'))plan.a.delay=values.get('cueA');
  if(values.has('cueB'))plan.b.delay=values.get('cueB');
  if(values.has('light'))plan.light=values.get('light');
  const color=['finish','mix','texture'].some(k=>values.has(k));
  if(!color&&!values.has('step'))return;
  const shot=plan.shots[index];
  if(shot&&Object.hasOwn(shot,'look')){
    if(color)shot.look=finishOnly(treatment(shot.look,values,true));
    if(!values.has('step'))return;
    plan.style=treatment(plan.style,new Map([['step',values.get('step')]]),false);
  }else plan.style=treatment(plan.style,values,color);
}
function treatment(prior,values,color){
  const grade=values.has('finish')?stageProfile(values.get('finish')):prior??stageProfile('feature');
  return {...grade,mix:values.get('mix')??prior?.mix??(color?100:0),
    texture:values.get('texture')??prior?.texture??'clean',step:values.get('step')??prior?.step??1};
}

export function designBrief(record,index,note){
  const {plan,cast,frames,shots}=record,settings=designSettings(plan,index);
  const at=plan.shots[index],who=cast.map((r,i)=>{
    const side=i?'b':'a',actor=plan[side];
    const motion=actor.avatar?actor.avatar.motion?'model action '+actor.avatar.motion:'still model':r.data.motion;
    return side.toUpperCase()+' '+motion+' +'+actor.delay+'f '+actor.finish;
  });
  return [
    'Whole scene, '+frames+' frames at 24 fps. Review shot '+(index+1)+' at frame '+shots[index].start+' from zero, '+at.size+' on '+at.view+'.',
    who.join(', ')+(cast.length===1?'. Solo, no B.':'. '+marks[plan.marks]+', '+plan.gap+' cm.'),
    plan.set==='key'?'Green screen. No grade.':(plan.plate?'Image':plan.set)+(plan.piece?' and model':'')+'.',
    colorScope(plan,index),
    ['light','finish','mix','texture','step'].map(key=>designLabel(key,settings[key])).join(', ')+'.',
    note
  ].filter(Boolean).join(' ');
}
