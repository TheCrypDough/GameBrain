// Every offered setting is a bounded offset on the current action.
// Free notes, checks and handoffs can never be interpreted as controls.
const options={
  ease:{Ease:'smooth',Linear:'linear',Hold:'hold'},
  blink:{Natural:0,Squint:45,Closed:100},
  twist:{'Right 24':-24,'Right 10':-10,Center:0,'Left 10':10,'Left 24':24},
  lean:{'Back 8':-8,Neutral:0,'Forward 6':6,'Forward 12':12},
  tilt:{'Left 12':-12,'Left 6':-6,Level:0,'Right 6':6,'Right 12':12},
  gaze:{'Far right':-90,Right:-45,Center:0,Left:45,'Far left':90},
  eyesUp:{'Down 60':-60,'Down 20':-20,Level:0,'Up 20':20,'Up 60':60},
  brow:{Worried:-80,Unsure:-35,Rest:0,Intent:35,Furrowed:80},
  lift:{Low:-65,'Slightly low':-25,Rest:0,'Slightly high':25,High:65},
  corners:{Frown:-75,'Slight frown':-25,Rest:0,'Slight smile':25,Smile:75},
  turn:{'Right 32':-32,'Right 14':-14,Center:0,'Left 14':14,'Left 32':32},
  chin:{'Down 16':-16,'Down 6':-6,Level:0,'Up 6':6,'Up 16':16}
};
const reach={'Lower 12':-12,Neutral:0,'Lift 15':15,'Lift 35':35,'Lift 65':65};
const curl={'Open 10':-10,Neutral:0,'Bend 15':15,'Bend 40':40,'Bend 75':75};
Object.assign(options,{left:reach,right:reach,curlLeft:curl,curlRight:curl});

function setting(key,label,guide){
  const values=Object.keys(options[key]);
  return [key,label,Math.max(...values.map(v=>v.length)),guide+' Choose one of '+values.join(', ')+'.',values];
}

export const poseShapes={
  'animation-supervisor':'keyThought','movement-director':'keyWeight',
  'facial-animator':'keyGaze',animator:'keyReach','rigging-specialist':'keyElbows'
};

export const faceShapes={
  'animation-supervisor':'keyThought','character-development-specialist':'keyMotive',
  'facial-animator':'keyBrows','lip-sync-implementation-specialist':'keyLips'
};

export const poseForms={
  keyMotive:[
    ['motive','What slips through',125,'Identify one feeling the actor wants to hide or show and where the eyes betray it.'],
    setting('gaze','Eyes','Choose where the eyes look relative to the actor.'),
    setting('eyesUp','Eyes up or down','Direct attention vertically without turning the head.')
  ],
  keyBrows:[
    setting('brow','Brow angle','Worried lifts the inner ends. Furrowed pulls them down.'),
    setting('lift','Brow height','Raise or lower both brows independently of their angle.'),
    ['read','Reading',118,'Describe what the brow and eyes say together, before the mouth moves.']
  ],
  keyLips:[
    setting('corners','Mouth corners','Blend a hint of expression with speech. Keep jaw and mouth width free.'),
    ['speech','Speech check',118,'Name a visible closure or breath to protect. For silence, describe a check at rest.'],
    ['release','Release',118,'Suggest the next expression and the visible signal for its return.']
  ],
  keyThought:[
    ['intent','Intention',146,'Describe one visible change in the performance. Keep the requested gesture and contact.'],
    setting('ease','Transition','Choose how this pose leaves for the next key.'),
    setting('blink','Eyelids','Natural keeps the existing blink.')
  ],
  keyWeight:[
    setting('twist','Chest turn','Turn toward the actor’s own side.'),
    setting('lean','Spine lean','Set the lean in degrees without moving the feet.'),
    setting('tilt','Head tilt','Choose the ear that lowers. Keep the gaze readable.')
  ],
  keyGaze:[
    setting('gaze','Eyes','Choose the actor’s side for eye movement.'),
    setting('turn','Head turn','Set the head turn in degrees toward the actor’s side.'),
    setting('chin','Chin','Raise or lower the chin in degrees.')
  ],
  keyReach:[
    setting('left','Left reach','Raise the left arm with Lift. Use Neutral to keep it still.'),
    setting('right','Right reach','Raise the right arm with Lift. Use Neutral to keep it still.'),
    ['gesture','Hand contact',158,'Describe what each hand should do. Preserve the side of any fixed contact.']
  ],
  keyElbows:[
    setting('curlLeft','Left elbow','Choose a change in the actor’s left elbow bend.'),
    setting('curlRight','Right elbow','Choose a change in the actor’s right elbow bend.'),
    ['clearance','Clearance check',164,'Choose the angle and the first sign that an arm is crossing the torso or losing contact.']
  ]
};

function poseSetting(shape,field,text){
  if(!Object.hasOwn(poseForms,shape)||!poseForms[shape].some(([name])=>name===field)||
    !Object.hasOwn(options,field)||!Object.hasOwn(options[field],text))return null;
  return {control:'pose.'+field,value:options[field][text]};
}

export const faceContract={forms:poseForms,shapes:faceShapes,setting:poseSetting};
export const poseContract={forms:poseForms,shapes:poseShapes,setting:poseSetting};
