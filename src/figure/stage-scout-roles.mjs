import {lensOptions} from './stage-optics.mjs';
import {attention} from './stage-focus.mjs';
import {sizes,lights,heights,moves,focusModes} from './stage.mjs';
import {vantagePoints} from './stage-site.mjs';

export const scoutShapes={
  'geospatial-mapping-specialist':'exteriorStop',
  'world-model-and-backdrop-specialist':'exteriorHorizon',
  'lighting-artist':'exteriorLight',
  'animation-layout-artist':'exteriorFrame',
  cinematographer:'exteriorGlass',
  'blender-camera-and-shots-specialist':'exteriorMove'
};

const numbers=items=>Object.fromEntries(items.map(n=>[n,String(n)]));
const choices={
  point:vantagePoints,bearing:numbers(Array.from({length:24},(_,i)=>15*i)),
  light:lights,height:heights,size:sizes,lens:lensOptions,focus:{...focusModes,...attention},
  move:moves,yaw:numbers([-24,-12,0,12,24])
};
function choose(key,label,hint){
  const items=Object.values(choices[key]);
  return [key,label,Math.max(...items.map(t=>t.length)),hint+' Use one of '+items.join(', ')+'.',items];
}

export const scoutForms={
  exteriorStop:[
    choose('point','Route stop','Choose one surveyed stop for all shots. A landing is over water.'),
    ['reason','Why this stop',140,'Explain how the terrain supports the performance. Use the survey when provided.'],
    ['risk','Risk',110,'Name one visible problem that would make you move the cast.']
  ],
  exteriorHorizon:[
    choose('bearing','Set direction','Degrees clockwise from north for the whole scene. Start with the selected stop’s open view if supplied.'),
    ['behind','Background',150,'Describe what should sit behind the subject and why.'],
    ['edge','Edge check',110,'Name one thing to look for at the edge of the widest shot.']
  ],
  exteriorLight:[
    choose('light','Actor light','Light the cast across the scene. The weather and sky stay as saved.'),
    ['source','Motivation',140,'Explain what outdoor source could motivate this light.'],
    ['read','Separation',110,'Choose a feature to compare with the background before saving.']
  ],
  exteriorFrame:[
    choose('size','Framing','Balance the face or gesture against the location in this shot.'),
    choose('height','Camera height','Decide where to put the horizon in relation to the cast.'),
    ['shape','Silhouette',150,'Describe the outline or gesture the audience should read.']
  ],
  exteriorGlass:[
    choose('lens','Lens','Choose a focal length in millimetres for this shot.'),
    choose('focus','Depth of field','Keep a horizon sharp or focus on a face. A shift needs two performers at different depths.'),
    ['attention','Attention',150,'Name the detail that should hold attention during the shot.']
  ],
  exteriorMove:[
    choose('yaw','Camera angle','Offset in degrees from the stage axis for this shot only.'),
    choose('move','Camera move','Choose how the camera travels within the shot.'),
    ['exit','End of shot',150,'Explain what should still be in frame when the camera stops.']
  ]
};

export function scoutSetting(shape,key,text){
  const items=scoutForms[shape]?.find(f=>f[0]===key)?.[4];
  if(!items?.includes(text))return null;
  const value=Object.keys(choices[key]).find(k=>choices[key][k]===text);
  return {control:key,value:['bearing','lens','yaw'].includes(key)?Number(value):value};
}
