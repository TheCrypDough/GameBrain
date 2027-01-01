import {lensOptions} from './stage-optics.mjs';
import {attention} from './stage-focus.mjs';
import {views,sizes,heights,lights,moves,focusModes} from './stage.mjs';

export const cameraShapes={
  'film-director':'shotIntention','animation-layout-artist':'shotLayout',cinematographer:'shotLens',
  'lighting-artist':'shotLighting',editor:'shotLength'
};

const choices={
  view:{stage:views.stage,a:views.a,b:views.b},size:sizes,height:heights,
  yaw:{'-24':'-24','-12':'-12',0:'0',12:'12',24:'24'},
  lens:lensOptions,move:moves,light:lights,focus:{...focusModes,...attention},
  frames:Object.fromEntries([3,6,12,18,24,30,36,42,48,60,72,96,120,144,192,240].map(n=>[n,String(n)]))
};
function option(key,label,why){
  const items=Object.values(choices[key]);
  return [key,label,Math.max(...items.map(x=>x.length)),why+' Select one of '+items.join(', ')+'.',items];
}
export const cameraForms={
  shotIntention:[
    option('view','Subject','Decide whose reaction carries the cut. Follow B requires two actors.'),
    option('size','Framing','Match the frame to the smallest visible change that matters.'),
    ['intent','Moment',155,'Which action must remain legible when the audience sees this cut in silence?']
  ],
  shotLayout:[
    option('height','Camera height','Choose a viewpoint that keeps the line of action readable.'),
    option('yaw','Angle offset (degrees)','Offset the camera relative to the subject. Negative moves left.'),
    ['read','Eyeline',155,'Name a screen direction or overlap to compare with an adjacent shot.']
  ],
  shotLens:[
    option('lens','Lens (mm)','Wider lenses emphasize distance. Longer lenses compress it.'),
    option('move','Camera movement','Move only to tell the viewer something. Choose Locked for stillness.'),
    ['path','Motivation',155,'Explain what the lens and movement make easier to notice.']
  ],
  shotLighting:[
    option('light','Lighting for entire scene','This changes the lighting across every shot. Prefer the current setup for continuity.'),
    option('focus','Focus','Follow the face carrying the moment. A focus shift needs two performers at different depths. Choose Deep focus for green screen.'),
    ['contrast','Separation',155,'Name the detail to compare against the background before accepting the lighting.']
  ],
  shotLength:[
    option('frames','Duration (frames)','Give a 24 fps length that fits the brief. Choose the outgoing frame with the next shot in mind.'),
    ['cut','Cut point',155,'Name a visible action for the cut. Use words only, without frame numbers.'],
    ['continuity','Continuity',155,'Identify the next cue to review. Do not calculate the shift. Studio measures it.']
  ]
};

export function cameraSetting(shape,key,text){
  const items=cameraForms[shape]?.find(f=>f[0]===key)?.[4];
  if(!items?.includes(text))return null;
  const code=Object.keys(choices[key]).find(k=>choices[key][k]===text);
  return {control:key,value:['lens','yaw','frames'].includes(key)?Number(code):code};
}
