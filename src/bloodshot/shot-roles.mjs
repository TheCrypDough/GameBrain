import {joints} from './pose-adjust.mjs';

// The same tracking choices are available in film and play. The
// cinematographer controls the film crop. Only the writer offers words.
export const trackingMenus={
  method:['Tracking',{hold:'Hold in place',follow:'Move across',turn:'Turn or zoom',plane:'Flat surface',compare:'Compare three paths'}],
  patch:['Tracking area',{12:'Small patch',20:'Medium patch',32:'Large patch',48:'Wide patch',64:'Widest patch'}],
  duration:['Clip length',{1:'1 second',2:'2 seconds',3:'3 seconds',4:'4 seconds',5:'5 seconds',6:'6 seconds'}],
  ratio:['Frame shape',{wide:'Wide 16:9',vertical:'Vertical 9:16',square:'Square 1:1',portrait:'Portrait 4:5',classic:'Classic 4:3',scope:'Cinema 2.4:1'}],
  camera:['Camera',{steady:'Smooth follow',exact:'Follow each frame',locked:'Locked camera',keys:'Use my pins'}],
  anchor:['Subject position',{3:'Left third',4:'Center',5:'Right third'}],
  takeLength:['Duration',{2:'2 seconds',3:'3 seconds',4:'4 seconds',6:'6 seconds',8:'8 seconds'}],
  sampleRate:['Rate',{12:'12 fps',24:'24 fps',30:'30 fps'}],
  inspect:['Inspect',joints],
  footwork:['Footwork',{steady:'Steady',ground:'Grounded',direct:'Free'}],
  zoom:['Zoom',{100:'100%',115:'115%',130:'130%',150:'150%',175:'175%',200:'200%'}]
};
function pick(key,why){
  const [name,table]=trackingMenus[key];
  const choices=Object.values(table);
  return [key,name,Math.max(...choices.map(v=>v.length)),why+' Choose one. '+choices.join(' / ')+'.',choices];
}
const movementViews=[
  'Front view, head to toe',
  'Three-quarter view from the actor’s right, head to toe',
  'Three-quarter view from the actor’s left, head to toe',
  'Side view, lead arm nearest the camera, head to toe'
];
const handbacks=[
  'Watch the shot, walk to the mark and answer with the gesture.',
  'Skip the shot, walk to the mark and answer with the gesture.',
  'Compare the gesture after watching and skipping the shot.',
  'In Play your gesture, use E to start the move and E again to interrupt it.'
];

// Only narrow a new recommendation for an unambiguous creator direction.
// A held rigging choice or an explicitly requested revision always wins.
export function leadingJoint(read){
  const held=read?.find(row=>row.label==='Gesture'&&row.fixed===true)?.proposal;
  return gestureJoint(held);
}
export function gestureJoint(held){
  if(!held||/\b(?:not|never|avoid|both|without|instead|either|switch|other|no|don.t|except)\b/iu.test(held))return;
  const names=[...held.matchAll(/\b(left|right)[ -](hand|wrist|elbow|foot|ankle|toe|knee)\b/giu)];
  if(names.length!==1||(held.match(/\b(?:right|left)\b/giu)||[]).length!==1)return;
  const [,side,part]=names[0].map(word=>word.toLowerCase());
  const joint=part==='hand'?'wrist':part==='foot'?'ankle':part;
  return Object.values(joints).find(label=>label.toLowerCase()===side+' '+joint);
}

export const shotForms={
  moveBeat:[
    ['signal','Gesture',115,'Name one visible movement that communicates the brief. Say which side of the actor leads.'],
    ['turn','Change of intention',140,'Name the beat where the movement changes meaning and the pose that follows.']
  ],
  moveFrame:[
    ['view','Camera position',70,'Choose the fixed full-body view that best separates the leading limb from the torso.',movementViews],
    ['edge','Keep visible',135,'Name what needs space at the widest point and where to allow that room in the full-body frame.']
  ],
  moveTrace:[
    pick('takeLength','Include a little stillness on both sides of one complete move.'),
    pick('sampleRate','Use 12 fps for a slow study, 24 fps for an ordinary gesture or 30 fps for a quick change.'),
    ['startCue','Where to start',135,'Name the visible event just before the move. The creator picks the start on their device.']
  ],
  moveFit:[
    pick('footwork','Choose Steady for a planted signal, Grounded for a step, Free for flight without a floor estimate.'),
    pick('inspect','Pick one joint to inspect on the actor’s own left or right. If the director names a leading hand, choose that wrist.'),
    ['contact','3D check',145,'Check only the joint chosen in Inspect. Compare its position with the source image. Use side view for estimated depth.']
  ],
  moveReturn:[
    ['read','During play',145,'The game actor repeats only the upper body. Explain what has to read above the waist, even without the original steps.'],
    ['control','Back in control',85,'Choose an available rehearsal. The gesture changes no world state on its own.',handbacks]
  ],
  shotSubject:[
    ['subject','Subject',115,'Name a single subject and the exact part to mark, based on the brief alone.'],
    ['reveal','Reveal',145,'Describe when a viewer should notice the crucial detail and what else should stay visible.']
  ],
  shotMatch:[
    pick('method','Recommend a motion model for that subject. Use Compare three paths when uncertain.'),
    pick('patch','Keep enough texture in the patch while excluding other moving objects.'),
    ['aim','Where to tap',140,'Describe the patch to test and one way to notice drift. You have no footage.']
  ],
  reframeLens:[
    pick('ratio','Choose a frame shape for the intended screen.'),
    pick('camera','Direct the move or keep the camera still.'),
    pick('anchor','Place the subject to leave room for action.'),
    ['margin','Keep in view',140,'Name the most important nearby detail to keep inside the frame.']
  ],
  shotTiming:[
    pick('duration','Choose a short excerpt for the reveal.'),
    ['beat','Cut cue',140,'Name the visual event to scrub to before choosing the excerpt.']
  ],
  shotShort:[
    pick('zoom','Choose how tight the crop should be. A larger number cuts away more.'),
    ['screen','Small screen check',145,'Describe how to judge the reveal at phone size before rendering.']
  ],
  clueAction:[
    ['clue','Target',115,'Name a visible clue to tap while the clip plays. You have the brief alone.'],
    ['change','Consequence',155,'State what the player achieves by acting and what happens instead by waiting. Follow the brief. No additional effects.']
  ],
  clueWords:[
    ['prompt','Prompt',120,'Write one direct line for the player, with no label or quotation marks.'],
    ['found','When found',165,'Tap succeeds. State the direct result of acting as specified in creatorBrief. Avoid the cost of waiting.'],
    ['missed','When passed',165,'No tap. Give the separate result of waiting from creatorBrief. This must differ from found.']
  ],
  clueTiming:[
    pick('duration','Give a first-time player enough time to act.'),
    ['window','When to act',146,'Describe the first and last events at which a tap would make sense. No invented timecodes.']
  ],
  clueAccess:[
    ['alternative','Alternate input',140,'Pause or scrub, focus the ring, press Enter. Relate that rehearsal to one visible detail from the brief.'],
    ['clarity','Readability',140,'Name a detail to test muted and on a small screen.']
  ]
};
export const shotJobs={
  capturemove:[
    ['movement-director','moveBeat','Define the gesture and its change of intention.'],
    ['cinematographer','moveFrame','Stage a clear head-to-toe view for one fixed camera.'],
    ['motion-capture-specialist','moveTrace','Set the section length and sampling rate around the change.'],
    ['rigging-specialist','moveFit','Choose the footwork and inspect a contact in the 3D fit.'],
    ['gameplay-animator','moveReturn','Plan a readable upper-body signal and a clean return to control.']
  ],
  reframe:[
    ['film-director','shotSubject','Identify the subject and the reveal.'],
    ['compositor','shotMatch','Choose a textured patch and a motion test.'],
    ['cinematographer','reframeLens','Choose the frame, movement and room around the subject.'],
    ['editor','shotTiming','Set the excerpt length around the reveal.'],
    ['trailer-and-shorts-producer','shotShort','Choose a zoom and a small screen check.']
  ],
  clue:[
    ['gameplay-designer','clueAction','Define the clue, action and consequence of passing.'],
    ['compositor','shotMatch','Choose how to follow the clue and recognize a lost match.'],
    ['game-writer','clueWords','Write the prompt and two outcomes in the world of the brief.'],
    ['playability-specialist','clueTiming','Choose the length and the window for a fair chance.'],
    ['accessibility-qa-specialist','clueAccess','Test the action on a keyboard and with sound off.']
  ]
};
export const shotShapes=Object.fromEntries(Object.entries(shotJobs).map(([key,rows])=>
  [key,Object.fromEntries(rows.map(([id,shape])=>[id,shape]))]));
export const assignments=key=>shotJobs[key].map(([id,,job])=>[id,job]);
export const validShotRole=(id,shape)=>Object.values(shotShapes).some(set=>set[id]===shape);
