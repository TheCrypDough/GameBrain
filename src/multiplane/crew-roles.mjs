// These choices are the only settings a reply can supply. Checks, comments
// and detailed creative directions stay readable and never run as controls.
const options={
  ease:{'Ease out and in':'soft','Even speed':'linear','Hold to next key':'hold','Keep curve':null},
  lens:{'Keep lens':null,'Wide 28 mm':28,'Wide 35 mm':35,'Normal 50 mm':50,'Long 75 mm':75,'Long 90 mm':90},
  z:{'Stay put':0,'Move in 40 cm':40,'Move in 100 cm':100,'Back out 40 cm':-40,'Back out 100 cm':-100},
  x:{'No truck':0,'Left 40 cm':-40,'Left 120 cm':-120,'Right 40 cm':40,'Right 120 cm':120,'Center horizontally':'center'},
  y:{'No lift':0,'Up 30 cm':30,'Up 80 cm':80,'Down 30 cm':-30,'Down 80 cm':-80,'Center vertically':'center'},
  focus:{'Keep distance':null,'Chosen plane':'subject','Nearest plane':'near','Farthest plane':'far'},
  blur:{'Keep blur':null,'Deep focus':0,'Subtle 2 px':2,'Soft 5 px':5,'Strong 9 px':9}
};
function setting(key,label,hint){
  const values=Object.keys(options[key]);
  return [key,label,Math.max(...values.map(v=>v.length)),hint+' Copy one of '+values.join(', ')+'.',values];
}
export const planeShapes={
  'film-director':'planeDirection',cinematographer:'planeLens',
  'blender-camera-and-shots-specialist':'planeTravel',compositor:'planeFocus'
};
export const planeForms={
  planeDirection:[
    ['intent','Eye trace',148,'Name a single visual detail the audience should notice next. Respect the movement requested.'],
    setting('ease','Transition','Curve leaving this key. At the final frame keep the current curve.'),
    ['cut','Cut cue',138,'Give a visible event that can carry the cut or the return of control.']
  ],
  planeLens:[
    setting('lens','Lens','Longer lenses magnify the whole picture.'),
    setting('z','Dolly','Move in toward the artwork or back out from the current frame.'),
    ['scale','Framing check',155,'Tell the operator what must still fit at the new scale.']
  ],
  planeTravel:[
    setting('x','Truck','Move the camera sideways or align it to the selected layer pivot.'),
    setting('y','Lift','Change camera height or align to the selected layer pivot.'),
    ['path','Path check',160,'Name a specific landmark or edge that should stay clear between keys.']
  ],
  planeFocus:[
    setting('focus','Focus','Pick the reference plane for the focal distance after moving.'),
    setting('blur','Defocus','Higher blur softens out-of-focus planes. Deep focus keeps every plane sharp.'),
    ['edge','Separation check',166,'Describe one edge to compare at the chosen focus and during motion.']
  ]
};
function settingFor(shape,field,text){
  if(!Object.hasOwn(planeForms,shape)||!Object.hasOwn(options,field)||
    !planeForms[shape].some(([id])=>id===field)||!Object.hasOwn(options[field],text))return null;
  return {control:field,value:options[field][text]};
}
export const cameraContract={forms:planeForms,shapes:planeShapes,setting:settingFor};
