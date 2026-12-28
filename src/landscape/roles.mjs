import {landFields} from './plan.mjs';

export const landShapes={
  'terrain-generation-specialist':'landShape',
  'weather-systems-specialist':'landSky',
  'wind-systems-specialist':'landWind',
  'water-simulation-specialist':'landSea',
  'foliage-physics-specialist':'landPlants'
};
function pick(key,purpose){
  const [label,options]=landFields[key];
  const list=Object.values(options);
  return [key,label,Math.max(...list.map(text=>text.length)),purpose+' Use one label exactly. '+list.join(' / ')+'.',list];
}
export const landForms={
  landShape:[
    pick('landform','Shape the route or the horizon.'),
    pick('scale','Space the hills to frame the subject.'),
    pick('relief','Allow enough flat ground for the action.'),
    ['footing','Footing',156,'Suggest one recognizable land feature to seek from above and again from low down.']
  ],
  landSky:[
    pick('weather','Give the weather a readable arc over 16 seconds.'),
    pick('light','Choose how the light separates the horizon.'),
    ['exposure','Visibility cue',164,'Give the creator a moment to check a silhouette in this weather.']
  ],
  landWind:[
    pick('wind','Consider what should move at the strongest gust.'),
    pick('bearing','Give the direction the air travels toward.'),
    ['movement','Motion cue',158,'Name the first sign of wind and where to look for a contrary movement.']
  ],
  landSea:[
    pick('tide','Set the height at the waterline.'),
    pick('surf','Choose wave motion the camera should read.'),
    pick('current','Choose horizontal drift.'),
    ['shore','Shoreline cue',159,'Give a check for a flooded route or a dry channel.']
  ],
  landPlants:[
    pick('trees','Decide whether to grow wind-reactive trees or keep the ground open.'),
    ['cover','Sight line',165,'Name a view to preserve and where to check that tree cover and movement suit the brief.']
  ]
};
export function landSetting(shape,key,text){
  if(!Object.hasOwn(landForms,shape)||!landForms[shape].some(row=>row[0]===key&&row[4]?.includes(text)))return null;
  const value=Object.keys(landFields[key][1]).find(id=>landFields[key][1][id]===text);
  return {control:key,value};
}
export const landContract={forms:landForms,shapes:landShapes,setting:landSetting};
