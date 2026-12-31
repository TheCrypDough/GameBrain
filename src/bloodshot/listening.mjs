import {options} from '../skill-choices.mjs';
import {findRises,readEnvelope} from './pulse.mjs';

export function cueReading(track,cuts,envelope){
  const offset=track.mark-track.first;
  const from=cuts.findLast(i=>i<=offset)??0;
  const to=(cuts.find(i=>i>offset)??track.frames)-1;
  const levels=readEnvelope(envelope,track.frames);
  const distance=i=>Math.abs(i-offset);
  const rise=levels&&findRises(levels,track.fps)
    .filter(i=>i>=from&&i<=to&&distance(i)<=track.fps/2)
    .sort((i,j)=>distance(i)-distance(j))[0];
  return {from,to,rise};
}

const checks={
  'supervising-sound-editor':{
    tests:['sync','lead','delay','mute'],
    focus:'Check the timing against the sound.',
    questions:{
      start:'Watch the first appearance. Does it invite a choice or seem to confirm an action you already took?',
      edit:'Does the sound seem to belong to the choice or to something else in the shot?'
    }
  },
  'sound-effects-designer':{
    tests:['lead','sync','hold','mute'],
    focus:'Test whether the effect draws the eye.',
    questions:{
      locate:'Play once without tapping. Do you look at the ring in time to use it?',
      cause:'Tap on the next pass. Can you tell the invitation apart from a response to your tap?'
    }
  },
  'audio-mixer':{
    tests:['mute','hold'],
    focus:'Test the choice without relying on the mix.',
    questions:{
      clarity:'Try to find the ring as you read the prompt. Do you lose your place or miss the choice?',
      access:'Try the second version first. Can you decide what to do before the ring disappears?'
    }
  }
};

// A sound rise is a candidate, never proof that the sound is a signal.
// Keep the raw envelope, pins, media and all user text out of the exercise.
export function listeningPlan({row,track,path,positions,span}){
  const {mark,first,fps,frames,cueReading:reading}=track;
  if(!Number.isInteger(mark)||row.origin?.cue!==mark||!['recording','cut'].includes(row.origin.kind))return;
  const visible=(p,i)=>p===false?track.points[i]:p;
  const a=path.findIndex(visible),b=path.findLastIndex(visible);
  if(a<0)return;
  const f=i=>'f'+(first+i);
  const compare={mute:{label:'Try the same choice on mute.',muted:true}};
  const rise=reading?.rise;
  const facts='Cue f'+mark+'. Ring '+f(a)+'–'+f(b)+'. '+
    (rise!=null?'Possible sound onset '+f(rise)+'.':reading?'No nearby sharp rise.':'No onset reading.');
  // Only extend across unused frames outside the saved interval. An
  // intentional gap or a pin hidden just outside the range stays put.
  const occupied=(i,j)=>positions.slice(i,j).some((p,k)=>visible(p,i+k));
  if(reading&&positions&&a===(span?.[0]??0)&&b===(span?.[1]??frames-1)&&a>=reading.from&&b<=reading.to){
    function start(key,at){
      if(at===a||at<reading.from||at>b||at<0||Math.abs(at-a)>Math.ceil(fps/4))return;
      if(at<a&&occupied(at,a))return;
      if(at>a&&(b-at+1<Math.ceil(fps/4)||!path.slice(a,at+1).every(Boolean)))return;
      if(Object.values(compare).some(c=>c.range?.[0]===at))return;
      const label=at<a?'Hold the first pin from '+f(at)+' instead of '+f(a)+'.':'Wait until '+f(at)+' instead of '+f(a)+' to show the ring.';
      compare[key]={label,range:[at,b]};
    }
    if(rise!=null)start('sync',rise);
    start('lead',a-Math.max(1,Math.round(fps/12)));
    start('delay',a+Math.max(1,Math.round(fps/12)));
    const end=Math.min(reading.to,b+Math.round(fps/4));
    if(end>b&&!occupied(b+1,end+1))compare.hold={label:'Hold the last pin through '+f(end)+' instead of '+f(b)+'.',range:[a,end]};
  }
  const asks={},menus={};
  for(const [role,check] of Object.entries(checks)){
    asks[role]=check.focus;
    menus[role]=Object.fromEntries(check.tests.filter(k=>compare[k]).map(k=>[k,compare[k].label]));
  }
  return {facts,asks,menus,compare};
}

const answer=(label,observation)=>label+'\n\n'+observation;

export function listeningExercise(role,menu){
  if(!menu||!Object.hasOwn(checks,role))return;
  const {questions}=checks[role];
  const describe=obj=>Object.entries(obj).map(([key,text])=>key+' · '+text).join('\n');
  return options({trial:Object.keys(menu),observe:Object.keys(questions)},
    'Choose an A/B listening test and one question for the creator. You have no audio or picture. A measured rise may be unrelated.\n'+
    describe(menu)+'\n'+describe(questions),
    ({trial,observe})=>answer(menu[trial],questions[observe]));
}

export function proposedListen(reply,plan){
  const role=reply.testRole;
  if(!plan||!Object.hasOwn(checks,role))return;
  for(const [trial,label] of Object.entries(plan.menus[role])){
    if(Object.values(checks[role].questions).some(q=>reply.body===answer(label,q)))return plan.compare[trial];
  }
}
