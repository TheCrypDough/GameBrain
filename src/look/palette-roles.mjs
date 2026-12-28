import {techniques,worlds,controls} from './profiles.mjs';

// A palette is one atomic proposal. Five swatches travel together so a
// partial manual edit can never be credited to the original artist.
export const ramps={
  'Harbor dawn':'171f38 384a6a 769098 efab7e ffeac1',
  'Paper lantern':'251835 722c48 d35139 ffb644 fff1b2',
  'Electric violet':'0c1031 392164 8a3ac6 26d8df fdeccc',
  'Alpine glass':'141c30 354f64 6b999f b6d8e2 f9fbf3',
  'Garden shade':'101f28 1e5442 62aa64 d3df7b fff2c7',
  'Faded rose':'281f35 654465 b98391 e4b8a4 fff6d9',
  'Silver screen':'16171b 3e4148 777c85 bec4c8 f7f6f2',
  'Desert copper':'301637 694152 b66e54 f2ad6a fff4d7'
};
const swatches=name=>ramps[name].split(' ').map(value=>'#'+value).join(' ');
export function flatLook(look){
  return {primary:look.primary,world:look.world,ramp:look.palette.join(' '),...look.grade};
}
const values={
  primary:Object.fromEntries(Object.entries(techniques).filter(([key])=>key!=='custom').map(([id,r])=>[r.name,id])),
  world:Object.fromEntries(Object.entries(worlds).map(([id,[name]])=>[name,id])),
  ramp:Object.fromEntries(Object.keys(ramps).map(name=>[name,swatches(name)])),
  grid:{'Smooth edges':1,'Small pixels':4,'Chunky pixels':8,'Large pixels':14},
  warmth:{'Deep cool':-34,'Cool':-15,'Balanced':0,'Warm':15,'Deep warm':34},
  tint:{'Source colors':0,'Light touch':18,'Partial palette':40,'Strong palette':70,'Palette only':100},
  bands:{'Continuous':0,'Soft divisions':28,'Painted steps':65,'Flat cel bands':96},
  grain:{'Clear surface':0,'Fine grain':9,'Paper tooth':22,'Rough grain':41},
  light:{'Deep shadows':-26,'Understated':-10,'As shot':0,'Lifted light':12,'High key':25},
  color:{'Monochrome':0,'Muted':65,'Natural color':100,'Rich color':128,'Vivid color':164},
  glow:{'No bloom':0,'Soft halo':16,'Luminous':38,'Bright glow':64},
  contrast:{'Soft contrast':-16,'Neutral contrast':0,'Crisp contrast':18,'Bold contrast':37},
  ink:{'No outline':0,'Fine outlines':24,'Tapered ink':57,'Bold ink':88}
};
const labels={primary:'Style',world:'World',ramp:'Five colors'};
function pick(key,brief){
  const options=Object.keys(values[key]);
  return [key,labels[key]??controls[key][0],Math.max(...options.map(v=>v.length)),
    brief+' Choose one label. '+options.join(' / ')+'.',options];
}
export const paletteShapes={
  'styling-specialist':'paintStyle',
  'color-direction-specialist':'paintPalette',
  'color-gradients-specialist':'paintRamp',
  colorist:'paintLight',
  'input-and-readability-specialist':'paintEdge'
};
export const paletteForms={
  paintStyle:[
    pick('primary','Choose the drawing or rendering technique for the brief.'),
    pick('world','Place the visual language in its intended world.'),
    pick('grid','Use smooth edges unless visible pixels help the design.'),
    ['shape','Silhouette',150,'Describe the silhouette to recognize at phone size.']
  ],
  paintPalette:[
    pick('ramp','Pick a five-color range with a clear focal accent.'),
    pick('warmth','Choose the warm or cool balance of the image.'),
    ['accent','Focal color',152,'Which part of the image should carry the accent and why?']
  ],
  paintRamp:[
    pick('tint','Set how strongly the five colors affect the image.'),
    pick('bands','Choose how continuous or stepped the shading should be.'),
    pick('grain','Choose how visible surface grain should be.'),
    ['mapping','Value transition',156,'Explain where the midtones should separate two forms.']
  ],
  paintLight:[
    pick('light','Choose an overall exposure.'),
    pick('color','Set the intensity of color.'),
    pick('glow','Choose how much light can spill into nearby edges.'),
    ['detail','Highlight detail',136,'State what must stay visible in the lightest area.']
  ],
  paintEdge:[
    pick('contrast','Keep the subject separate from its surroundings.'),
    pick('ink','Outline forms where the treatment calls for it.'),
    ['cue','Small-screen check',152,'Name a specific part to compare in motion at phone size or in grayscale.']
  ]
};

export function paletteSetting(shape,key,text){
  if(!Object.hasOwn(paletteForms,shape))return null;
  const options=paletteForms[shape].find(row=>row[0]===key)?.[4];
  return options?.includes(text)?{control:key,value:values[key][text]}:null;
}
export function describeSetting(key,value){
  return Object.keys(values[key]??{}).find(name=>values[key][name]===value)??(key==='ramp'?'Custom palette':String(value));
}
export const paletteContract={forms:paletteForms,shapes:paletteShapes,setting:paletteSetting};
