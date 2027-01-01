import {looks} from '../cast/look.mjs';
import {faces,moves,suits,lights} from './recipe.mjs';

export const earlierWardrobe={
  'character-development-specialist':'Choose an observable motive and the gesture that betrays it.',
  'casting-director':'Set a performance test and two contrasting directions for it.',
  'fashion-and-costume-designer':'Adapt line, fabric and wear to that gesture.',
  'makeup-designer':'Keep the face readable under the chosen light and costume.'
};
export const fittingJobs=[
  ['character-development-specialist','Choose the body action and head movement that reveal the character’s motive.'],
  ['casting-director','Choose an expression and tempo. Direct a second reading of the same gesture.'],
  ['fashion-and-costume-designer','Dress the actor for the gesture. Choose a suit, fabric and trim, then call out a fit check.'],
  ['makeup-designer','Choose a makeup treatment and preview light. Keep facial features and complexion unchanged.']
];
export const wardrobeShapes={
  'character-development-specialist':'fittingIntent','casting-director':'fittingRead',
  'fashion-and-costume-designer':'fittingCostume','makeup-designer':'fittingFace'
};
const dyes={
  coral:['Vermilion','#e65b31'],mustard:['Saffron','#eba635'],cream:['Bone white','#f9e6c0'],wine:['Mulberry','#803956'],
  slate:['Slate','#3c4b59'],sea:['Lagoon','#258683'],blue:['Royal blue','#3e5dce'],ink:['Ink','#242436'],
  lime:['Acid lime','#c7ed58'],peach:['Peach','#ff9c82'],ice:['Glacier','#99e4f4'],violet:['Violet','#7852ab']
};
const pace=Object.fromEntries([75,85,100,110,125].map(v=>[v,String(v)]));
const controls={
  gesture:['motion',moves],gaze:['face',faces],expression:['look.expression',looks.expression],
  pace:['tempo',pace],outfit:['suit',suits],fabric:['fabric',dyes],trim:['trim',dyes],
  paint:['look.makeup',looks.makeup],lamp:['light',lights]
};
const title=value=>Array.isArray(value)?value[0]:value;
function option(key,label,guide){
  const values=Object.values(controls[key][1]).map(title);
  return [key,label,Math.max(...values.map(v=>v.length)),guide+' Choose '+values.join(', ')+'.',values];
}
export const wardrobeForms={
  fittingIntent:[
    ['drive','Want and need',225,'Describe the outward want, the private need and one specific action that betrays both.'],
    option('gesture','Gesture','How does this character reveal their objective before they speak?'),
    option('gaze','Head movement','Decide how attention moves during the gesture.')
  ],
  fittingRead:[
    ['brief','Casting brief',195,'Give two visible versions of the same silent gesture and name the moment to compare.'],
    option('expression','Expression','Choose a readable acting intention. Do not change physical identity.'),
    option('pace','Motion speed (%)','100 is the recorded speed. Lower numbers linger.')
  ],
  fittingCostume:[
    ['costume','Costume breakdown',196,'Connect the chosen silhouette, fabric and trim to the character.'],
    ['motion','Fit and movement',156,'Name a bend or contact to check while moving and the garment edge to watch.'],
    option('outfit','Costume','Choose the garment for the action and the setting.'),
    option('fabric','Fabric','Main garment color.'),
    option('trim','Accent','Choose a contrasting detail visible across the set.')
  ],
  fittingFace:[
    ['look','Makeup design',174,'Give one surface detail to match in a close portrait and in the full-body take.'],
    option('paint','Makeup','Choose a surface treatment for the performance. Preserve face, complexion and hair.'),
    option('lamp','Preview light','Pick a lighting setup for checking the makeup.')
  ]
};
function setting(shape,key,value){
  if(!Object.hasOwn(controls,key)||!Object.hasOwn(wardrobeForms,shape)||
    !wardrobeForms[shape].some(row=>row[0]===key))return null;
  const [control,items]=controls[key],id=Object.keys(items).find(k=>title(items[k])===value);
  if(id===undefined)return null;
  return {control,value:items===dyes?items[id][1]:items===pace?Number(id):id};
}
export const wardrobeContract={forms:wardrobeForms,shapes:wardrobeShapes,setting};

// A note may compare two options deliberately. Point to the exact phrase
// without treating prose as a setting, a decision or proof of a mistake.
const otherTerms={
  suit:{
    rally:/\b(?:rally |leather )?jacket\b/iu,orbit:/\b(?:orbital|space) suit\b/iu,
    tailor:/\btailored (?:vest|suit)\b/iu,knit:/\bstreet knit\b/iu,
    mantle:/\b(?:courier )?mantle\b/iu,scarf:/\b(?:wind )?scarf\b/iu,mariner:/\b(?:mariner|split) coat\b/iu,
    solar:/\bsolar armou?r\b/iu,wing:/\bwing pilot suit\b/iu,trail:/\btrail scout pack\b/iu,pulse:/\bpulse suit\b/iu
  },
  motion:{
    still:/\b(?:stand(?:ing)? still|still pose)\b/iu,walk:/\b(?:walk cycle|walking pose)\b/iu,
    run:/\b(?:run cycle|running pose)\b/iu,jump:/\b(?:jump arc|jumping pose)\b/iu,
    greet:/\b(?:wave gesture|waving hand)\b/iu,guard:/\bguard (?:pose|stance)\b/iu
  },
  'look.expression':{
    frown:/\bdetermined expression\b/iu,soft:/\bwarm expression\b/iu,alert:/\bwatchful expression\b/iu
  },
  light:{
    atelier:/\bstudio lighting\b/iu,amber:/\blate sun\b/iu,frost:/\bblue hour\b/iu,graphic:/\bgraphic lighting\b/iu
  }
};
export function checkAudition(people){
  const kept=people.flatMap(p=>p.settings).filter(s=>s.held&&Object.hasOwn(otherTerms,s.control));
  if(!kept.length)return [];
  const notes=[];
  for(const person of people){
    const text=[...person.notes.map(row=>row.text),person.check,person.handoff].join('\n');
    for(const setting of kept){
      const found=Object.entries(otherTerms[setting.control]).find(([id,re])=>id!==setting.value&&re.test(text));
      if(found)notes.push({name:person.name,choice:setting.text,mention:found[1].exec(text)[0]});
    }
  }
  return notes;
}
