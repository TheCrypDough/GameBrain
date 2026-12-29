// These controls change drawings only. They never rewrite platform physics.
export const styleChoices={
  feeling:['Expression',['Alert','Smile','Focus','Surprise']],
  character:['Silhouette',['Courier','Kitten','Heron']],
  palette:['Palette',['Sunrise','Blue hour','Ink and paper','Woodland','Electric violet']],
  gesture:['Idle gesture',['Listen','Look back','Wave','Bow','Point','Cheer']],
  stride:['Run rhythm',['Quick','Even','Bounding']],
  takeoff:['Takeoff',['Reach','Tuck','Spread']],
  descent:['Descent',['Balance','Brace','Glide']]
};
export const startingStyle={feeling:'Alert',character:'Courier',palette:'Sunrise',gesture:'Listen',stride:'Even',takeoff:'Spread',descent:'Balance'};
export const playerShapes={
  'character-development-specialist':'spriteFeeling',
  'concept-artist':'spriteForm',
  'color-gradients-specialist':'spritePalette',
  'cel-animator':'spriteGesture',
  'sidescroller-specialist':'spriteMotion',
  'playability-specialist':'spriteDescent'
};

function choose(key,hint){
  const [label,items]=styleChoices[key];
  return [key,label,Math.max(...items.map(t=>t.length)),hint+' Choose one of '+items.join(', ')+'.',items];
}
export const playerForms={
  spriteFeeling:[
    choose('feeling','Choose a default expression.'),
    ['want','What drives the player',132,'Name one urgent motive that another artist could show without dialogue.']
  ],
  spriteForm:[
    choose('character','Use the species in the request. Courier is human. Kitten is a cat. Heron is a bird.'),
    ['read','Silhouette cue',130,'Say how to recognize this character in a small outline.']
  ],
  spritePalette:[
    choose('palette','Separate the player from the intended environment.'),
    ['contrast','Contrast check',138,'Name a background where one edge could disappear.']
  ],
  spriteGesture:[
    choose('gesture','Show the motive through one repeated idle gesture.'),
    ['beat','Acting beat',154,'Describe the change the player should see before touching a control.']
  ],
  spriteMotion:[
    choose('stride','Set the spacing of footfalls. Travel speed stays fixed.'),
    choose('takeoff','Distinguish the upward pose from the run.'),
    ['rhythm','Motion cue',138,'Call out one silhouette to watch where the runner leaves the floor.']
  ],
  spriteDescent:[
    choose('descent','Make the descending player readable against the platforms.'),
    ['test','Landing test',142,'Give one precise input and an observable way to judge the landing.']
  ]
};
export function playerSetting(shape,key,text){
  const item=playerForms[shape]?.find(field=>field[0]===key);
  return item?.[4]?.includes(text)?{control:key,value:text}:null;
}

export function readStyle(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==Object.keys(styleChoices).length)
    throw new Error('Check the player directions.');
  const data={};
  for(const [key,[label,items]] of Object.entries(styleChoices)){
    if(!Object.hasOwn(value,key)||!items.includes(value[key]))throw new Error('Check '+label.toLowerCase()+'.');
    data[key]=value[key];
  }
  return data;
}
