// An original, editable demo. The six local contributors reviewed the
// actions and film path. A sample is always a draft, never an author vote.
export const lanternTake='82faff64-ba31-4be6-b4f4-72a7514d67d2';
export const lanternScene={
  title:'Thread of Hope',
  prose:'Mum brings the mail in by boat. When she’s late, I leave the moon on for her. Tonight the red thread got tangled in my scissors. The paper fell. Its shadow stayed on the glass and blinked. All the light in town is in that one little eye.',
  actor:'The clockmaker’s child',
  want:'Bring Mum home without taking the light from anyone else.',
  secret:'I don’t know how to tie the knot Mum taught me.',
  pov:'I can see the lights across the harbor. I can’t see the boat past the breakwater.',
  voice:'A child, speaking to the shadow in short, ordinary words.',
  forbidden:'',
  turn:'From hiding a mistake to making a choice.',
  bridge:'The star in the shadow’s eye looks back at me.',
  theme:'Who gets the last light?',
  style:'cards',
  opening:'The paper moon falls. Its shadow blinks.',
  picture:'A red thread, two blades and a paper moon against the window.',
  sound:'Cotton brushes paper. One very small snip.',
  reveal:103,
  handoff:165,
  clue:'One light. Enough for the town or the boat.',
  line:'Mum’s still out there with the mail.',
  reminder:'Mum needs a light to sail home.',
  echo:'One last star.',
  left:'Stitch the moon back',
  leftReply:'I pull the knot tight.',
  leftValue:'The windows stay lit. The mail boat turns away.',
  leftLater:'Every window shines. Mum turns back.',
  right:'Give it the sky',
  rightReply:'Go on. Find her.',
  rightValue:'The mail boat comes home. Every window goes dark.',
  rightLater:'The windows go dark. Mum comes home.',
  film:'right',
  reaction:60,
  payoff:84
};

const cuts=[0,24,60];
const controls=['eye','window','boat'];
export const harbor=[
  {
    key:'stitch',
    board:{
      id:'6f699ab8-851c-44b9-82ea-c4714a2cf1a6',
      title:'Stitch the moon back',
      format:'portrait',
      intent:'Keep the town lit. Show what the child pays for it.',
      name1:'The knot',
      name2:'Back to the hook',
      name3:'The boat turns',
      picture1:'Start at the star inside the shadow. A red thread curls through its eye.',
      picture2:'Lift the fallen moon from the sill. It swings once against its shadow.',
      picture3:'The mail boat comes about. Every window along the quay is still lit.',
      notes1:'Glass and thread',
      notes2:'Catch the thread at the top of the arc',
      notes3:'The horn recedes',
      frames1:'24',
      frames2:'36',
      frames3:'84'
    },
    files:[
      {
        filename:'stitch.mp4',
        size:5330028,
        sha256:'1b0bd1994d8f8f8b2bd73a7d2155eb0d9e6948d1d4a153c74176087a4e4ff7cf',
        title:'Stitch the moon back',
        label:'Picture · 144 frames',
        credit:'GameBrain · Blender'
      },
      {
        filename:'stitch-1.wav',
        size:192044,
        sha256:'b53d79a5162449ca1a694798ad0d58be02b89bb829e2348a33a5cb27092d6da1',
        title:'Stitch the moon back · Star',
        label:'Shot 1',
        credit:'GameBrain · Earshot and FFmpeg'
      },
      {
        filename:'stitch-2.wav',
        size:288044,
        sha256:'a21489b257cd20d99caa4e16fee052c3a3170eb078d49dbbfc3ad8c9cf00b4e4',
        title:'Stitch the moon back · Window',
        label:'Shot 2',
        credit:'GameBrain · Earshot and FFmpeg'
      },
      {
        filename:'stitch-3.wav',
        size:672044,
        sha256:'6d9e9e87fc07f206b9dc6c7c5fca6fbe5ae9fd2736cbbf2a272e501da4105dfc',
        title:'Stitch the moon back · Harbor',
        label:'Shot 3',
        credit:'GameBrain · Earshot and FFmpeg'
      }
    ]
  },
  {
    key:'sky',
    board:{
      id:'928a1e23-368c-4873-8a2d-6a4e0eb74906',
      title:'Give it the sky',
      format:'portrait',
      intent:'Trade the lights along the quay for a single light on the water.',
      name1:'The star',
      name2:'Through the glass',
      name3:'The boat arrives',
      picture1:'Find one light inside the eye of the shadow.',
      picture2:'The moon rises out of the window. The houses below go dark one by one.',
      picture3:'Follow the moonlight to the pilot and the letters. The mail boat eases against the dock.',
      notes1:'Catch a glint of glass',
      notes2:'Air and paper as the lamps go out',
      notes3:'A knock and a creak as the motor stops',
      frames1:'24',
      frames2:'36',
      frames3:'84'
    },
    files:[
      {
        filename:'sky.mp4',
        size:4722863,
        sha256:'74314af1c5a8f8c747628b97525cfc3d3b361b78a6ae321e8d617e581629b87a',
        title:'Give it the sky',
        label:'Picture · 144 frames',
        credit:'GameBrain · Blender'
      },
      {
        filename:'sky-1.wav',
        size:192044,
        sha256:'63e9b6da8192f93fa38de26d0efaeacbff726ae181aad7bdf467e3ab4df7ccaf',
        title:'Give it the sky · Star',
        label:'Shot 1',
        credit:'GameBrain · Earshot and FFmpeg'
      },
      {
        filename:'sky-2.wav',
        size:288044,
        sha256:'ad4e6e5890b030fbef049a8b922e355bb25552302e7d9ae9647c9fb977ed34c4',
        title:'Give it the sky · Window',
        label:'Shot 2',
        credit:'GameBrain · Earshot and FFmpeg'
      },
      {
        filename:'sky-3.wav',
        size:672044,
        sha256:'5f50c8250541ca2835cd2dd3a57721e69933486ff7a15868c944810f46e97bd0',
        title:'Give it the sky · Harbor',
        label:'Shot 3',
        credit:'GameBrain · Earshot and FFmpeg'
      }
    ]
  }
];

export function endingChoices([movie,...sounds]){
  return cuts.map((from,i)=>({picture:{clip:movie.versionId,from,sound:false},
    effect:{id:sounds[i].versionId,at:0,level:100}}));
}

// A remixed print can change each original cue or leave it out. Do
// not claim to round-trip custom footage, replacement audio or new edits.
export function endingSet(index,sources,film,plan){
  const [picture,...sounds]=sources;
  if(plan.format!=='portrait'||plan.frames!==144||plan.shots.some(({start,clip,effect},i)=>
    start!==cuts[i]||clip?.id!==picture.versionId||clip.from!==start||clip.sound||
    effect&&effect.id!==sounds[i].versionId))return;
  const mix={ending:harbor[index].key};
  for(const [i,name] of controls.entries()){
    const sound=plan.shots[i].effect;
    mix[name]=sound?{at:sound.at,level:sound.level}:{at:0,level:0};
  }
  return {plan:mix,sources:[film,...sources]};
}
