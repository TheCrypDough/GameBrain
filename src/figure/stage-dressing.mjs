// All dimensions and positions on the floor plan are centimetres.
// Keep these recipes out of the save. Each placed item holds its own pose.
export const maxDressing=20;
export const props={
  chair:'Chair',table:'Dining table',stool:'Round stool',couch:'Sofa',books:'Bookcase',lamp:'Standing lamp',
  plant:'Potted plant',rug:'Woven rug',clock:'Tall clock',wall:'Wall panel',door:'Panelled door',arch:'Open arch',
  window:'Tall window',crate:'Cargo crate',console:'Control console',gate:'Signal gate',
  tree:'Pine',stone:'Rock',post:'Trail lantern',bench:'Bench'
};
export const paints={oak:'Walnut',ash:'Ash blue',ivory:'Ivory',teal:'Deep teal',plum:'Mulberry',
  red:'Vermilion',brass:'Burnished gold',black:'Charcoal'};
export const layouts={meal:'Dining room',study:'Reading room',hall:'Entry hall',deck:'Command deck',
  freight:'Freight bay',grove:'Forest clearing'};
export const distances={
  x:['Left / right',-600,600],z:['Back / front',-600,400],
  y:['Lift',0,400],yaw:['Turn',-180,180],scale:['Scale',25,250]
};
export const prop=(kind,x=92,z=-55,paint='oak',yaw=0,scale=100,y=0)=>({kind,x,z,paint,yaw,scale,y});

export const gameRoles={scenery:'Scenery only',block:'Walk around',left:'Left choice',right:'Right choice'};
export const actionFor={
  chair:'Check the chair',table:'Inspect the table',stool:'Check the stool',couch:'Search the sofa',
  books:'Check the books',lamp:'Check the lamp',plant:'Inspect the plant',rug:'Inspect the rug',
  clock:'Read the clock',wall:'Check the wall',door:'Try the door',arch:'Examine the arch',
  window:'Look through the window',crate:'Inspect the crate',console:'Use the console',
  gate:'Approach the gate',tree:'Examine the tree',stone:'Inspect the rock',post:'Check the lantern',bench:'Check the bench'
};
export const discovery={
  chair:'The cushion is still warm.',table:'A name has been scratched into the edge.',
  stool:'There is a fresh scuff on the floor.',couch:'A folded map slips out from between the cushions.',
  books:'One book has no dust on its spine.',lamp:'A second shadow crosses the light.',
  plant:'A small key sticks out of the soil.',rug:'The weave hides a seam in the floor.',
  clock:'The minute hand moves backwards.',wall:'One section sounds hollow.',
  door:'Two knocks answer from the far side.',arch:'Another set of footsteps echoes through the arch.',
  window:'Someone on the other side steps out of sight.',crate:'A shipping label covers the original destination.',
  console:'The last entry is dated tomorrow.',gate:'The lock clicks twice.',
  tree:'A trail mark points back the way you came.',stone:'The ground beneath it was disturbed recently.',
  post:'A second light answers in the distance.',bench:'A message is carved under the seat.'
};
export function readDressing(items){
  const invalid=()=>{throw new Error('Choose up to '+maxDressing+' stage objects and check their placement.');};
  if(!Array.isArray(items)||!items.length||items.length>maxDressing)invalid();
  const occupied=new Set();
  return Array.from(items,item=>{
    const assigned=item&&Object.hasOwn(item,'role');
    if(!item||typeof item!=='object'||Array.isArray(item)||Object.keys(item).length!==(assigned?8:7)||
      typeof item.kind!=='string'||!Object.hasOwn(props,item.kind)||typeof item.paint!=='string'||!Object.hasOwn(paints,item.paint))invalid();
    for(const [key,[,min,max]] of Object.entries(distances)){
      if(!Number.isInteger(item[key])||item[key]<min||item[key]>max)invalid();
    }
    const placed=prop(item.kind,item.x,item.z,item.paint,item.yaw,item.scale,item.y);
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
