import {surfaceModes} from './stage-style.mjs';
import {options} from '../skill-choices.mjs';

const desks={
  'film-director':{
    ask:'Film Director · Pick a finish to support the moment.',
    checks:{
      intent:'Watch both versions in silence. Can you name the emotion from the pose alone?',
      cut:'Play into this shot from the previous beat. Is the change of mood intentional?'
    }
  },
  colorist:{
    ask:'Colorist · Judge the palette and tonal separation.',
    checks:{
      value:'Look at a shadow, midtone and highlight. Can you distinguish all three as the light changes?',
      color:'Follow one recurring color across a cut. Does it keep the same story meaning?'
    }
  },
  'lighting-artist':{
    ask:'Lighting Artist · Consider the key light and the silhouette.',
    checks:{
      light:'Find the brightest patch. Should your eye land there before the performer?',
      edge:'Squint at the frame. Find any part of the silhouette that merges into the background.'
    }
  },
  compositor:{
    ask:'Compositor · Weigh fine detail against a readable image.',
    checks:{
      edge:'Look at the outline twice at phone size. Check for a false edge against the sky or floor.',
      flicker:'Step through nearby frames. Look for a bright speck or line that jumps around the moving subject.'
    }
  },
  animator:{
    ask:'Animator · Consider how the treatment might affect a moving pose.',
    checks:{
      pose:'Pause with the hand crossing the body. Can you trace the gesture without relying on color?',
      action:'Play the fastest movement at normal speed. Can you tell where it starts and lands?'
    }
  },
  'gameplay-designer':{
    ask:'Gameplay Designer · Consider the instant the player takes control.',
    checks:{
      control:'Try the opening with and without Skip. Can a new player identify the first action either way?',
      target:'Hold at player control. Can you find the interactive object without mistaking a bright decoration for it?'
    }
  }
};
export const finishAsks=Object.fromEntries(Object.entries(desks).map(([role,desk])=>[role,desk.ask]));
// Give the specialist real settings to choose between. The model chooses a
// tradeoff and a screening check. Studio supplies the values and labels.
const goals={
  mix:['Treatment strength','Keep more of the original materials.','Favor the new treatment.'],
  ink:['Contour ink','Leave fine edges to the lighting.','Strengthen the outline of the pose.'],
  bands:['Cel shading','Keep smooth transitions in light.','Group shadows into larger shapes.'],
  glow:['Glow','Keep the edges of bright areas distinct.','Soften the edges of bright sources.'],
  tint:['Palette influence','Keep the colors of the set and costumes.','Bring more of the scene into one palette.'],
  grain:['Grain','Keep the surface still.','Give the surface a textured finish.'],
  grid:['Pixel size','Keep smaller details.','Simplify the image into larger pixels.'],
  contrast:['Contrast','Keep the transition through midtones gentle.','Separate lights and darks more strongly.'],
  color:['Saturation','Let value lead over hue.','Use richer color to guide attention.'],
  warmth:['Warmth','Explore a cooler cast.','Explore a warmer cast.'],
  light:['Exposure','Protect bright details.','Raise the overall exposure of the image.'],
  texture:['Surface'],
  palette:['Palette']
};
const surface={
  natural:'Keep the original light and materials.',
  clean:'Avoid an added surface pattern.',
  halftone:'Give the midtones a printed texture.',
  hatch:'Let drawn lines describe the shading.',
  rim:'Use a luminous edge to pick out the silhouette.',
  fiber:'Use a paper texture to unify the surfaces.'
};
function reading(look){
  if(!look?.mix)return {mix:0,texture:'natural'};
  return {...look.grade,mix:look.mix,texture:look.texture,palette:look.palette.join(' ')};
}
export function finishDifferences(a,b){
  const left=reading(a),right=reading(b);
  return Object.fromEntries(Object.keys(goals).filter(key=>
    left[key]!==undefined&&right[key]!==undefined&&left[key]!==right[key]).map(key=>[key,[left[key],right[key]]]));
}
const units={mix:'%',ink:'%',bands:'%',glow:'%',tint:'%',grain:'%',color:'%',grid:' px'};
export function evidence(key,[a,b]){
  const unit=units[key]??'';
  const display=v=>key==='texture'?(surfaceModes[v]??'Original light'):v+unit;
  return goals[key][0]+' · A '+display(a)+' · B '+display(b);
}
function result(side,key,values,check){
  const [value,other]=side==='A'?values:[values[1],values[0]];
  const reason=side==='both'?'Compare both at the same scale before choosing.':
    key==='texture'?surface[value]:key==='palette'?'Test this palette against the cast and the set.':goals[key][value>other?2:1];
  return {side,reason,evidence:evidence(key,values),check};
}
function wording({side,reason,evidence,check}){
  return (side==='both'?'Try both.':'Try '+side+' first.')+' '+reason+'\n\n'+evidence+'\n\n'+check;
}
const sides=['A','B','both'];
export function finishExercise(role,differences){
  if(!differences||!Object.hasOwn(desks,role))return;
  const {checks}=desks[role];
  return options({side:sides,basis:Object.keys(differences),check:Object.keys(checks)},
    'Choose a treatment to try first or both if the settings cannot decide it. Pick the most relevant difference for your role, '+
    'and choose one concrete check. You have no picture. Base your reply on the supplied differences.\n'+
    Object.entries(differences).map(([k,v])=>k+' · '+evidence(k,v)).join('\n')+'\n'+
    Object.entries(checks).map(([k,v])=>k+' · '+v).join('\n'),
    ({side,basis,check})=>wording(result(side,basis,differences[basis],checks[check])));
}

export function finishVote({testRole,body},differences){
  if(!Object.hasOwn(desks,testRole))return;
  for(const check of Object.values(desks[testRole].checks))for(const side of sides)
    for(const [key,values] of Object.entries(differences)){
      const pick=result(side,key,values,check);
      if(body===wording(pick))return pick;
    }
}
