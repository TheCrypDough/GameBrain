// All dimensions and positions on the floor plan are centimetres.
// Keep these recipes out of the save. Each placed item holds its own pose.
export const maxDressing=20;
export const props={
  chair:'Chair',table:'Dining table',stool:'Round stool',couch:'Sofa',books:'Bookcase',lamp:'Standing lamp',
  plant:'Potted plant',rug:'Woven rug',clock:'Tall clock',wall:'Wall panel',door:'Panelled door',barrier:'Barred door',arch:'Open arch',
  window:'Tall window',crate:'Cargo crate',console:'Control console',gate:'Signal gate',
  tree:'Pine',stone:'Rock',post:'Trail lantern',bench:'Bench'
};
export const paints={oak:'Walnut',ash:'Ash blue',ivory:'Ivory',teal:'Deep teal',plum:'Mulberry',
  red:'Vermilion',brass:'Burnished gold',black:'Charcoal'};
export const layouts={meal:'Dining room',study:'Reading room',hall:'Entry hall',deck:'Command deck',
  freight:'Freight bay',grove:'Forest clearing',signal:'Signal room'};
export const distances={
  x:['Left / right',-600,600],z:['Back / front',-600,400],
  y:['Lift',0,400],yaw:['Turn',-180,180],scale:['Scale',25,250]
};
export const prop=(kind,x=92,z=-55,paint='oak',yaw=0,scale=100,y=0)=>({kind,x,z,paint,yaw,scale,y});

export const gameRoles={scenery:'Scenery only',block:'Walk around',left:'Left choice',right:'Right choice'};
// A move belongs to a physical part, not to the whole mesh. Keep the
// floor footprint in place. Curves are normalized to the actor's reaction
// or the first 1.5 seconds of control, including a skipped opening.
export const responseTriggers={
  none:'Still',film:'At this film frame',detail:'Close-up on its choice',control:'When control begins',left:'After the left choice',
  right:'After the right choice',either:'After either choice'
};
export const cueLengths={12:'½ second',24:'1 second',36:'1½ seconds',48:'2 seconds',96:'4 seconds'};
export const handoffSeconds=1.5;
function response(label,pivot,axis,keys,channel='rotation'){
  // Equally spaced, eased keys keep the same pose on a render, a seek
  // or a retry. Both Studio and engine exports read these exact samples.
  const samples=Array.from({length:49},(_,index)=>{
    const x=index*(keys.length-1)/48,lo=Math.min(keys.length-2,Math.floor(x)),f=x-lo;
    return +(keys[lo]+(keys[lo+1]-keys[lo])*f*f*(3-2*f)).toFixed(7);
  });
  return {label,pivot,axis,samples,channel};
}
export const responses={
  bench:response('The seat lifts to reveal a sealed letter.',[0,.442,-.23],'x',[0,-.14,-.96,-.82,-.85]),
  door:response('The brass handle dips twice.',[.474,1.203,.218],'z',[0,0,.46,.03,.46,.09,0,0,0]),
  barrier:response('The crossbar lifts off its rest and holds.',[-.632,1.12,.226],'z',[0,0,.065,.37,.84,1.02,.986,.99]),
  window:response('The signal shutter opens twice briefly and once for longer.',[0,1.46,.229],'y',
    [1,.06,.06,1,1,.06,.06,1,.65,.06,.06,.06,.06,.06,1,1,1],'scale'),
  clock:response('The minute hand turns back a quarter hour.',[0,1.752,.264],'z',[0,.04,.82,1.61,Math.PI/2]),
  books:response('A volume slides forward.',[0,0,0],'z',[0,0,.055,.147,.122],'position'),
  plant:response('The leaves sway.',[0,.45,0],'z',[0,.22,-.12,.07,-.04,.015,0]),
  tree:response('The pine bends in a gust.',[0,.38,0],'z',[0,.135,-.072,.044,-.019,.01,0]),
  lamp:response('The lampshade rocks.',[0,1.417,0],'z',[0,-.32,.19,-.105,.047,-.013,0]),
  crate:response('A lid lifts and settles ajar.',[0,.894,-.437],'x',[0,-.04,-.73,-.48,-.52]),
  console:response('The signal rises on the display.',[0,1.059,0],'y',[1,.41,1.35,.82,1.42],'scale'),
  table:response('The candle flame flickers.',[0,.955,0],'z',[0,-.69,.5,-.6,.38,-.21,0]),
  post:response('The lantern dims and comes back.',[0,1.434,0],'y',[1,.1,.32,.06,1],'scale')
};
// Detail targets are measured in the object's local space. Keep a little
// depth in front of the moving part. Nearer actors and markers stay out
// of the insert even if the player walks right up to the object.
const detailFraming={
  // centre X, Y, Z, width, height, forward clearance, camera elevation
  bench:[0,.46,0,1.38,.83,.68,.69],
  door:[.342,1.158,.226,.82,.58,.20,0],
  barrier:[0,1.68,.225,1.93,1.57,.35,0],
  window:[0,1.227,.22,.86,.74,.16,0],
  clock:[0,1.72,.26,.78,.68,.14,0],
  books:[.09,1.48,.13,.67,.62,.27,.13],
  plant:[0,.94,0,1.55,1.28,.71,.16],
  tree:[0,1.87,0,2.35,3.65,1,.08],
  lamp:[0,1.59,0,1.13,.94,.51,.08],
  crate:[0,1.06,0,1.58,1.27,.84,.35],
  console:[0,1.23,-.14,1.45,.87,.32,.08],
  table:[0,.908,0,.53,.49,.18,.1],
  post:[0,1.43,0,.67,.8,.28,.02]
};
export function responseCamera(item,aspect){
  const [x,y,z,width,height,pad,pitch]=detailFraming[item.kind];
  const yaw=item.yaw*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw);
  const scale=item.scale/100,span=Math.max(height,width/aspect);
  const center=[item.x/100+(c*x+s*z)*scale,item.y/100+y*scale,item.z/100+(c*z-s*x)*scale];
  const fov=34,arm=span*scale/(2*Math.tan(fov*Math.PI/360));
  const position=[s*Math.cos(pitch),Math.sin(pitch),c*Math.cos(pitch)].map((v,i)=>center[i]+v*arm);
  return {position,center,fov,near:Math.max(.025,arm-pad*scale),arm};
}
export const responseEvent=item=>item.response==='detail'?item.role:item.response;

export const motionName=index=>'Cue_'+String(index+1).padStart(2,'0');
export function cueValue(samples,progress){
  const x=Math.min(1,Math.max(0,progress))*(samples.length-1);
  const lo=Math.min(samples.length-2,Math.floor(x));
  return samples[lo]+(samples[lo+1]-samples[lo])*(x-lo);
}
export function propProgress(event,walk,cue,frame=0){
  if(event==='film')return (frame-cue.at)/(cue.span-1);
  if(!walk)return 0;
  if(event==='control')return walk.time/handoffSeconds;
  return walk.chosen&&(event==='either'||walk.chosen===event)?walk.phase:0;
}

export const actionFor={
  chair:'Check the chair',table:'Inspect the table',stool:'Check the stool',couch:'Search the sofa',
  books:'Check the books',lamp:'Check the lamp',plant:'Inspect the plant',rug:'Inspect the rug',
  clock:'Read the clock',wall:'Check the wall',door:'Try the door',barrier:'Lift the bar',arch:'Examine the arch',
  window:'Look through the window',crate:'Inspect the crate',console:'Use the console',
  gate:'Approach the gate',tree:'Examine the tree',stone:'Inspect the rock',post:'Check the lantern',bench:'Check the bench'
};
export const discovery={
  chair:'The cushion is still warm.',table:'A name has been scratched into the edge.',
  stool:'There is a fresh scuff on the floor.',couch:'A folded map slips out from between the cushions.',
  books:'One book has no dust on its spine.',lamp:'A second shadow crosses the light.',
  plant:'A small key sticks out of the soil.',rug:'The weave hides a seam in the floor.',
  clock:'The minute hand moves backwards.',wall:'One section sounds hollow.',
  barrier:'The beam clears the latch. The next sound is yours.',
  door:'Two knocks answer from the far side.',arch:'Another set of footsteps echoes through the arch.',
  window:'Someone on the other side steps out of sight.',crate:'A shipping label covers the original destination.',
  console:'The last entry is dated tomorrow.',gate:'The lock clicks twice.',
  tree:'A trail mark points back the way you came.',stone:'The ground beneath it was disturbed recently.',
  post:'A second light answers in the distance.',bench:'A message is carved under the seat.'
};
export function readDressing(items,limit=24*24){
  const invalid=()=>{throw new Error('Choose up to '+maxDressing+' stage objects and check their placement.');};
  if(!Array.isArray(items)||!items.length||items.length>maxDressing)invalid();
  const occupied=new Set();
  return Array.from(items,item=>{
    const assigned=item&&Object.hasOwn(item,'role');
    const animated=item&&Object.hasOwn(item,'response');
    const timed=animated&&item.response==='film';
    if(!item||typeof item!=='object'||Array.isArray(item)||Object.keys(item).length!==7+Number(assigned)+Number(animated)+Number(timed)||
      typeof item.kind!=='string'||!Object.hasOwn(props,item.kind)||typeof item.paint!=='string'||!Object.hasOwn(paints,item.paint))invalid();
    for(const [key,[,min,max]] of Object.entries(distances)){
      if(!Number.isInteger(item[key])||item[key]<min||item[key]>max)invalid();
    }
    const placed=prop(item.kind,item.x,item.z,item.paint,item.yaw,item.scale,item.y);
    if(animated){
      if(!Object.hasOwn(responses,item.kind)||typeof item.response!=='string'||item.response==='none'||
          !Object.hasOwn(responseTriggers,item.response))invalid();
      if(item.response==='detail'&&(!assigned||!['left','right'].includes(item.role)))invalid();
      if(timed){
        const cue=item.cue;
        if(!cue||typeof cue!=='object'||Array.isArray(cue)||Object.keys(cue).length!==2||
          !Number.isInteger(cue.at)||cue.at<0||cue.at>=limit||
          !Number.isInteger(cue.span)||!Object.hasOwn(cueLengths,cue.span))
          throw Error('Choose a film frame and duration for this movement.');
        placed.cue={at:cue.at,span:cue.span};
      }
      placed.response=item.response;
    }
    if(assigned){
      const {role}=item;
      if(!['block','left','right'].includes(role)||occupied.has(role))invalid();
      if(role!=='block')occupied.add(role);
      placed.role=role;
    }
    return placed;
  });
}

function back(middle,paint,sides='wall'){
  return [prop(middle,0,-350,paint),...[-1,1].flatMap(sign=>[
    prop(sides,sign*220,-350,paint),prop('wall',sign*440,-350,paint),
    prop('wall',sign*550,-240,paint,-90*sign)
  ])];
}
export function stageLayout(name){
  switch(name){
    case 'meal':return [
      ...back('window','teal'),
      prop('books',-210,-318),prop('plant',202,-302,'ivory',15,140),
      prop('rug',0,-164,'plum',0,134),prop('table',0,-169),
      prop('chair',-52,-242,'brass',10),prop('chair',52,-242,'brass',-10),
      prop('chair',-123,-158,'brass',82),prop('chair',123,-158,'brass',-82),
      prop('lamp',-166,-38,'ivory'),prop('clock',233,-163,'oak',-25)
    ];
    case 'study':return [
      ...back('wall','plum','window'),
      ...[-1,1].flatMap(side=>[prop('books',side*80,-315),prop('books',side*225,-310,'oak',-side*6)]),
      prop('rug',0,-130,'teal',0,140),prop('couch',0,-218,'teal'),
      prop('lamp',124,-198,'brass'),prop('plant',-185,-166,'teal',0,140),
      prop('stool',-116,-87,'red'),prop('clock',185,-116,'oak',-30)
    ];
    case 'hall':return [
      ...back('wall','ash'),prop('rug',0,-170,'red',90,118),
      prop('arch',95,-220,'oak'),prop('door',-125,-220,'teal'),
      prop('wall',315,-220,'oak'),prop('wall',-345,-220,'oak'),
      prop('lamp',-18,-196,'brass'),prop('plant',183,-94,'brass',0,128),
      prop('bench',-195,-95,'oak',44)
    ];
    case 'signal':return [
      prop('barrier',-220,-164,'teal'),prop('wall',0,-164,'teal'),prop('window',220,-164,'black'),
      ...[-1,1].flatMap(side=>[prop('wall',440*side,-164,'teal'),prop('wall',550*side,-54,'teal',-90*side)]),
      prop('rug',0,-47,'brass',0,135),prop('clock',-399,-122,'oak',18),
      prop('books',421,-126,'oak',-8),prop('post',357,-78,'red',0,124)
    ];
    case 'deck':return [
      ...back('gate','black','window'),prop('rug',0,-120,'ash',0,130),
      ...[-1,1].flatMap(side=>[prop('console',side*139,-139,'ash',-side*27,118),
        prop('stool',side*110,-65,'teal'),prop('post',side*243,-181,'teal',0,160)])
    ];
    case 'freight':return [
      ...back('gate','ash'),prop('post',-93,-298,'red'),prop('post',93,-298,'red'),
      prop('crate',-147,-120,'brass',20),prop('crate',-146,-120,'red',-5,80,90),
      prop('crate',111,-184,'teal',-17),prop('crate',193,-93,'ash',8,90),
      prop('console',-44,-268,'black',15)
    ];
    case 'grove':return [
      ...[-1,1].flatMap(side=>[prop('tree',side*230,-222,'teal',35,155),prop('tree',side*104,-410,'ash',0,163),
        prop('tree',side*355,0,'teal',-22,130),prop('stone',side*156,-78,'ash',42,95),
        prop('stone',side*113,-86,'black',18,53)]),
      prop('bench',-25,-210,'oak'),prop('post',114,-193,'brass')
    ];
    default:throw new Error('Pick a room arrangement.');
  }
}
