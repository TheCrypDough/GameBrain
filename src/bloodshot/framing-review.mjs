import {findSpecialist} from '../specialist-roster.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {options} from '../skill-choices.mjs';
import {compose,formats} from './reframe.mjs';

const jobs={
  'film-director':'Test when the audience discovers the subject.',
  cinematographer:'Consider where to leave room for movement.',
  editor:'Test whether the camera move helps the cut.',
  'trailer-and-shorts-producer':'Test a hook on a phone.',
  'accessibility-qa-specialist':'Keep the subject legible with less camera motion.'
};
const motion={steady:'smooth',locked:'fixed',keys:'pins',exact:'exact'};
const seats=['top left','top','top right','left','center','right','low left','low','low right'];
function describe({ratio,zoom,camera,anchor}){
  return [formats[ratio][2],zoom+'%',motion[camera],seats[anchor]].join(' / ');
}
function frameOptions({track,settings}){
  const {ratio,zoom,camera,anchor}=settings;
  const points=settings.path.map((p,i)=>p===false?track.points[i]:p&&{x:p[0],y:p[1],source:p[2]});
  const baseline=compose(track,points,settings);
  const choice=(r,z=100,c='steady',a=4)=>({ratio:r,zoom:z,camera:c,anchor:a});
  const thirds=zoom===100?130:zoom;
  const prefer={
    'film-director':[choice('scope',100,'locked'),choice('wide',115),choice(ratio,150,camera,anchor)],
    cinematographer:[choice(ratio,thirds,camera,3),choice(ratio,thirds,camera,5),
      choice('classic',115,'steady',3),choice('classic',115,'steady',5)],
    editor:[choice(ratio,zoom,'locked',anchor),choice(ratio,zoom,'keys',anchor),
      choice(ratio,zoom,'steady',anchor),choice(ratio,zoom,'exact',anchor),choice(ratio,115,'locked')],
    'trailer-and-shorts-producer':[choice('vertical'),choice('portrait'),choice('square'),choice('vertical',115)],
    'accessibility-qa-specialist':[choice(ratio,100,'steady'),choice(ratio,100,'locked'),
      choice('wide',100,'locked'),choice('classic',100,'locked')]
  };
  const seen=new Set();
  function distinct(plan){
    if(!plan)return false;
    const key=JSON.stringify([plan.width,plan.height,plan.moves]);
    if(seen.has(key))return false;
    seen.add(key);
    return true;
  }
  distinct(baseline);
  const alternatives={};
  for(const [role,proposals] of Object.entries(prefer)){
    const shortlist=[];
    for(const setup of [...proposals,choice('wide'),choice('square'),choice('portrait'),choice('classic',130),choice('square',115),choice('square',150)]){
      const plan=compose(track,points,setup);
      if(!distinct(plan))continue;
      shortlist.push({setup,label:describe(setup),out:plan.outside});
      if(shortlist.length===2)break;
    }
    if(shortlist.length)alternatives[role]=shortlist;
  }
  return {baseline,alternatives,observed:points.filter(Boolean).length};
}

export function framingBrief(record){
  const {track,settings,row}=record;
  const {baseline,alternatives,observed}=frameOptions(record);
  const assembly=[
    'Saved framing · '+describe(settings)+'. '+track.width+' × '+track.height+' source at '+track.fps+' fps.',
    observed+' positions in '+track.frames+' frames. '+baseline.outside+' outside the current crop.',
    'Outside counts apply only to known positions. Suggest a check. No footage or sound is attached.'
  ];
  const asks={},menus={};
  for(const [role,choices] of Object.entries(alternatives)){
    const questions=choices.map(({label,out},i)=>String.fromCharCode(65+i)+' '+label+' ('+out+' outside)');
    asks[role]=findSpecialist(role).name+' · '+jobs[role]+' '+questions.join(' or ');
    menus[role]=choices.map(c=>c.label);
  }
  const draft=reviewQuestions(assembly,asks);
  draft.parts.framing=menus;
  return {title:'Camera take',version:row.version,assembly,...draft,
    link:'/content/reframe/'+row.id+'#camera-team',reopen:'Try the crew’s framing',
    disclosure:'The team receives format, timing, camera settings and counts. The movie, point coordinates, title, source and project notes stay private.'};
}

export const framingReview={
  label:'Camera take',
  reference:`SELECT t.version FROM reframe_take t JOIN reframe_source s ON s.id=t.source_id
    WHERE s.project_id=? AND t.id=?`,
  view:(store,p,id)=>framingBrief(store.library.reframes.source(p,id))
};

// The crew sees geometry only. Let each person choose a viewing test
// without having them guess at the contents of a private shot.
const checks={
  'film-director':{
    discovery:'Play the opening once. Which crop lets you name the subject first?',
    reveal:'Pause just before the reveal. Which crop gives away less of what comes next?'
  },
  cinematographer:{
    leadRoom:'Find the quickest movement. Does the subject have room to move ahead?',
    edges:'Pause where the subject comes closest to an edge. Is the whole gesture visible?'
  },
  editor:{
    cut:'Pause on the last frame. Which crop leads your eye toward the next shot?',
    rhythm:'Watch the camera start and stop. Does the move end before the cut?'
  },
  'trailer-and-shorts-producer':{
    phone:'Watch the first second at phone size with sound off. Can you spot the subject?',
    captions:'Imagine two lines of captions at the bottom. What would they cover?'
  },
  'accessibility-qa-specialist':{
    stability:'Follow one point through the move. Which version is easier to watch without losing your place?',
    clarity:'Shrink the preview. Can you still make out the action without sound?'
  }
};
const answer=(label,reason)=>'Try · '+label+'\nCheck · '+reason;
export function frameExercise(role,menu){
  if(!Object.hasOwn(jobs,role)||!Array.isArray(menu)||!menu.length||menu.length>2)return;
  const keys=menu.map((_,i)=>String.fromCharCode(65+i));
  const tests=checks[role];
  return options({trial:keys,observe:Object.keys(tests)},
    jobs[role]+' Pick a listed framing and one viewing test for the creator. You have measurements only. '+
      Object.entries(tests).map(([id,test])=>id+' — '+test).join(' '),
    ({trial,observe})=>answer(menu[keys.indexOf(trial)],tests[observe]));
}

// A freeform answer cannot supply renderer parameters. Only accept the
// exact recipe offered to the original role for this version.
export function suggestedFraming(reply,record){
  if(!Object.hasOwn(jobs,reply.testRole))return;
  const choices=frameOptions(record).alternatives[reply.testRole]??[];
  const tests=Object.values(checks[reply.testRole]);
  return choices.find(c=>tests.some(reason=>answer(c.label,reason)===reply.body))?.setup;
}
