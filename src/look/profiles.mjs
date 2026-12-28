// The same look is portable between the preview, the project and a crew brief.
// Keep profiles descriptive. A frame grade alone cannot produce sets, rigs or motion.
export const controls = {
  light:['Exposure',-50,50], contrast:['Contrast',-50,75],
  color:['Saturation',0,200], warmth:['Warmth',-60,60],
  tint:['Palette influence',0,100], bands:['Cel shading',0,100],
  ink:['Contour ink',0,100], glow:['Highlight glow',0,100],
  grain:['Surface grain',0,60], grid:['Pixel size',1,16]
};
export const neutral = Object.fromEntries(Object.keys(controls).map(k=>[k,k==='color'?100:k==='grid'?1:0]));
export const stops=['Ink','Shade','Midtone','Light','Highlight'];

function profile(name,shape,surface,motion,swatches,values) {
  const palette=swatches.split(' ').map(hex=>'#'+hex);
  return {name,shape,surface,motion,palette,grade:{...neutral,...values}};
}

export const techniques={
  cartoon:profile('Cartoon',
    'Push the silhouettes into simple contrasting shapes. Test their expression in solid black.',
    'Use elastic ink, broad flat colors and a single hard contact shadow.',
    'Stretch into the anticipation, hit the extreme in one frame, then let the shape settle.',
    '201b37 5945aa fa695a ffc94d fff7d2',{contrast:14,color:135,tint:41,bands:93,ink:86}),
  anime:profile('Anime',
    'Lead with the eye line. Taper line weight and cluster hair and folds into graphic wedges.',
    'Hold a warm key against cool shadow shapes. Paint depth into the backgrounds and reserve glints for the focal plane.',
    'Hold the strongest key poses on twos. Animate eyes, breath and cloth on separate rhythms, switching to ones for impact.',
    '161937 414e86 d07ba2 ffbe90 fff6dd',{contrast:18,color:112,tint:36,bands:76,ink:63,glow:21}),
  feature:profile('Feature animation',
    'Sculpt an appealing silhouette in rounded volumes. Keep brows and hands legible from a distance.',
    'Break up roughness at two scales. Give skin and wax soft transmission, warm bounce and a cool rim.',
    'Build the thought before the gesture. Offset hips, shoulders and face, then settle in overlapping arcs.',
    '191637 394776 b26864 ffaf5c fff1cf',{light:5,contrast:16,color:124,warmth:7,tint:24,glow:26}),
  realism:profile('Hyperrealism',
    'Check scale against measured references. Preserve asymmetry, weight and believable contact.',
    'Use calibrated materials, plausible roughness, subsurface detail where justified and motivated light. Check reflections against the set.',
    'Match real mass and shutter, track eye focus and plant feet through weight transfers. Compare motion against reference.',
    '10151c 35444d 877c6a dbbc94 fff4df',{contrast:9,color:96,tint:7,glow:6,grain:3}),
  cinema:profile('Live action',
    'Stage the performance in depth. Choose a focal length for perspective before framing.',
    'Expose for faces, shape the key with negative fill and let practical lights draw the eye into the frame.',
    'Follow the actor with a motivated move. Hold the reaction through the edit.',
    '081c25 215069 97745d e1ae7a f9e9cc',{light:-4,contrast:18,color:91,tint:29,grain:9,glow:12}),
  gouache:profile('Painterly',
    'Mass distant forms by value. Keep crisp edges for the focal point and lose them in the air elsewhere.',
    'Lay matte opaque strokes over a broken ground. Vary brush scale with depth and retain paper tooth.',
    'Keep paint attached to each form. Separate planes for parallax with minimal texture shimmer.',
    '24243e 336477 82ac99 f3b273 fff1ce',{contrast:4,tint:51,color:94,bands:38,grain:19}),
  ink:profile('Graphic ink',
    'Build strong negative space. Frame a single readable gesture with angular cuts.',
    'Separate black ink from paper. Hatch in the direction of the form and reserve color for one signal.',
    'Pose in graphic tableaux. Cut on contact and keep moving silhouettes clear against the paper.',
    '0f1015 27242d a5958c efe3d5 fff9e6',{contrast:37,color:15,tint:79,bands:98,ink:100,grain:13}),
  clay:profile('Stop motion',
    'Build tactile miniature shapes with visible joints and slight handmade asymmetry.',
    'Use soft area light, shallow focus, clay fingerprints and imperfect fabric edges at model scale.',
    'Pose on twos with a short hold before contact. Keep shadows attached and avoid interpolating the handmade cadence.',
    '231b24 52455f c96c4a e4ba76 fff3d6',{contrast:8,warmth:9,color:93,tint:27,grain:18}),
  pixel:profile('Pixel art',
    'Set a shared pixel grid and simplify silhouettes at native size. Match the tile and character scale.',
    'Cluster values into a short ramp and control isolated pixels. Keep UI and sprite outlines crisp at integer scales.',
    'Snap joints to whole pixels. Give each action a readable preparation, contact and recovery pose.',
    '18162d 403574 3e9c91 feb65e fff1bc',{contrast:12,color:115,tint:61,bands:98,ink:36,grid:7}),
  lowpoly:profile('Low poly',
    'Spend geometry on the silhouette. Describe forms through rhythmic planes and deliberate bevels.',
    'Use a narrow material family, flat normals and economical ambient occlusion. Reserve a hard highlight for the focal edge.',
    'Use clear angular poses and arcs. Check joint intersections and preserve face normals on deformation.',
    '19293a 2c6171 7dada5 f4b978 fff0c8',{contrast:8,color:102,bands:69,tint:38}),
  cutout:profile('Paper cutout',
    'Separate shapes into stacked planes. Keep the overlap generous around pivot points.',
    'Use fibrous stock, shallow contact shadows and a single raking light for dimensional edges.',
    'Rotate pinned parts from their joints, offset the distant layers and hold on silhouette changes.',
    '262137 31597b c07a6f e5c87c fff1cb',{contrast:8,tint:55,bands:81,grain:15,ink:14}),
  custom:profile('Custom',
    'Describe your own shape language in the direction below.',
    'Specify the surfaces, palette, light sources and camera rules that make this look yours.',
    'Set a rhythm for acting, camera and transitions.',
    '10131d 384566 888888 c9b58a ffffff',{})
};

// A period or design language can be combined with any production technique.
export const worlds={
  free:['Your own world',''],
  future:['Futurism','Extrapolate one useful technology into architecture, clothing and transport. Give working surfaces a clear interface and believable wear.'],
  bright:['Solar future','Let repair, clean energy and shade shape inhabited streets. Echo plant geometry in textiles and public structures.'],
  neon:['Neon city','Stack dense silhouettes, wet reflections and pools of practical color. Keep quiet gaps around faces and player signals.'],
  orbital:['Space frontier','Design for gravity, exposure and maintenance. Repeat modular fasteners, seals and scale markers in the habitat.'],
  retro:['Retrofuturism','Imagine tomorrow through an earlier design vocabulary. Repeat analog controls and optimistic curves across objects and interiors.'],
  myth:['Mythic fantasy','Choose one local craft and repeat its motifs at the scale of costume, ritual objects and distant landmarks.'],
  wild:['Natural world','Let climate, geology, water and wind determine forms. Tie the palette and movement to season and time of day.'],
  historical:['Historical','Choose a place and period. Ground silhouettes, wear and lighting in references from that place and time.'],
  ordinary:['Contemporary','Ground the scene in lived-in objects, local materials and ordinary light sources. Show who uses the space.'],
  dream:['Surrealism','Break one physical rule and keep its visual consequences consistent across scales and viewpoints.']
};
export function rgb(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));}
export function mixGrade(a,b,amount) {
  const one=techniques[a],two=techniques[b],mix=(x,y)=>Math.round((x*(100-amount)+y*amount)/100);
  return {
    grade:Object.fromEntries(Object.keys(controls).map(k=>[k,mix(one.grade[k],two.grade[k])])),
    palette:one.palette.map((hex,i)=>{
      const other=rgb(two.palette[i]);
      return '#'+rgb(hex).map((c,j)=>mix(c,other[j]).toString(16).padStart(2,'0')).join('');
    })
  };
}

export function startingLook(primary='feature') {
  return {name:'',primary,accent:'anime',mix:0,world:'free',direction:'',avoid:'',
    ...mixGrade(primary,'anime',0)};
}

export function visualPlan(look) {
  const {primary,accent,mix,world,direction,avoid,palette}=look;
  const base=techniques[primary],second=techniques[accent];
  const blend=mix>0 && primary!==accent;
  const style=blend?`${base.name} · ${100-mix}% / ${second.name} · ${mix}%`:base.name;
  const [setting,context]=worlds[world];
  const heading=world==='free'?style:style+' · '+setting;
  const ramp=palette.join(' → ');
  return {heading,ramp,shape:base.shape,surface:base.surface,motion:base.motion,
    accent:blend?`Use ${second.name} as an accent. ${second.surface}`:'',
    context,direction,avoid};
}

// Short enough to leave room in the 2,000 character artwork forms for a subject.
export function lookBrief(look) {
  const v=visualPlan(look);
  return [v.heading,v.shape,v.surface,v.accent,v.context,'Dark to light '+v.ramp+'.',v.direction,
    v.avoid?'Avoid '+v.avoid:''].filter(Boolean).join('\n');
}

function check(ok,message='Check the visual direction.'){
  if(!ok)throw new Error(message);
}
function fields(value,names){
  check(value && typeof value==='object' && !Array.isArray(value) &&
    names.length===Object.keys(value).length && names.every(k=>Object.hasOwn(value,k)));
}
function note(value,limit){
  check(typeof value==='string' && value.length<=limit &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ud800-\udfff]/u.test(value));
  return value.trim();
}
function bounded(n,min,max){
  check(Number.isInteger(n) && n>=min && n<=max);
  return n;
}
function option(key,options){
  check(typeof key==='string' && Object.hasOwn(options,key));
  return key;
}
function cleanLook(look){
  fields(look,['name','primary','accent','mix','world','direction','avoid','palette','grade']);
  check(look.primary!==look.accent || look.mix===0);
  const name=note(look.name,64);
  check(name && !/[\r\n]/.test(name),'Give this look a name.');
  fields(look.grade,Object.keys(controls));
  const grade=Object.fromEntries(Object.entries(controls).map(([key,[,lo,hi]])=>[key,bounded(look.grade[key],lo,hi)]));
  check(Array.isArray(look.palette) && look.palette.length===stops.length &&
    look.palette.every(c=>typeof c==='string' && /^#[a-f0-9]{6}$/iu.test(c)));
  return {name,primary:option(look.primary,techniques),accent:option(look.accent,techniques),
    mix:bounded(look.mix,0,50),world:option(look.world,worlds),
    direction:note(look.direction,480),avoid:note(look.avoid,240),palette:look.palette.map(c=>c.toLowerCase()),grade};
}

export function readLook(look,fail=(ok,message)=>{if(!ok)throw new Error(message);}){
  try{return cleanLook(look);}
  catch(error){fail(false,error.message);}
}
