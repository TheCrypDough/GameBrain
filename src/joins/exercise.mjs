import {options} from '../skill-choices.mjs';
import {describePick,timingMenu} from './menu.mjs';

const reasonLimit=180;

// These are possible experiments. Only the creator can judge the result.
const desks={
  editor:{
    ask:'Editor · Pick a rhythm and one way to test the pause.',
    checks:{
      beat:'Tap your finger when you expect the next image. Does the new cut meet the beat or rush it?',
      double:'Watch the main movement twice. Look for the same part of the gesture playing on both sides.',
      silence:'Play with the sound low. Can you still tell when attention moves to the next shot?'
    }
  },
  'film-director':{
    ask:'Film Director · Decide which side should carry the feeling.',
    checks:{
      reveal:'Cover the next shot. Uncover it at the cut. Did the answer arrive before you had time to wonder?',
      reaction:'Hold on the last image. Name the change in feeling before you look at the next one.',
      point:'Look at the first place your eye lands after the cut. Is that what the previous shot made you expect?'
    }
  },
  'continuity-editor':{
    ask:'Continuity Editor · Pick an edit to test the match in movement, time or eyelines.',
    checks:{
      line:'Trace the direction of the last look or movement with a finger. Does the next image send it back the way it came?',
      hand:'Choose one moving detail. Compare its position before and after the cut for a jump or reversal.',
      time:'Say what happened in the missing time. Watch again to see if the new shot allows that much time to pass.'
    }
  },
  'cutaway-and-sequence-planner':{
    ask:'Cutaway and Sequence Planner · Decide when to leave the action and what the next image must add.',
    checks:{
      cause:'Stop on the last frame. Name the question the next image needs to answer, then check whether it does.',
      return:'Look at the following shot as well. Can you still find the action that this pair interrupted?',
      context:'Hide the incoming picture for a beat. What do you lose about the place, time or point of view?'
    }
  },
  'supervising-sound-editor':{
    ask:'Supervising Sound Editor · Choose where to listen for a clipped sound or a shift in attention.',
    checks:{
      tail:'Listen with your eyes closed. Does a sound end abruptly at the cut? Recover the tail and compare.',
      onset:'Listen for the attack of the first sound after the cut. Check that a word or impact still starts clearly.',
      space:'Compare the room tone on both sides with headphones. Does the change suggest the intended distance?'
    }
  },
  'gameplay-designer':{
    ask:'Gameplay Designer · Protect the moment when a player needs to understand and act.',
    checks:{
      action:'Pause at the cut. Ask someone to point to the first thing they could interact with, then check in the playable scene.',
      skip:'Skip the opening in the game. Check that the first action still makes sense without either shot.',
      cue:'Test in the game. Try the first input just before and just after the visual cue. Does control arrive when expected?'
    }
  }
};

export const joinQuestions=aim=>Object.fromEntries(Object.entries(desks)
  .filter(([role])=>role!=='gameplay-designer'||aim==='control').map(([role,v])=>[role,v.ask]));

function wording(m,check){
  return describePick(m)+'\n\n'+check;
}

export function joinExercise(role,request){
  if(!request||!Object.hasOwn(desks,role))return;
  const {checks}=desks[role],menu=timingMenu(request);
  return options({timing:menu.map(m=>m.key),check:Object.keys(checks),reason:null},
    'Choose one permitted pair of trims and one check that best serves the stated intent. '+
    'Use saved to keep the existing choice. Frame counts are amounts to remove from the original clips. '+
    'You have no picture or audio. You may rely on an explicitly supplied observation as a report only. '+
    'In reason, describe a tradeoff in your own craft. Use may, might or could. A desired outcome is not a reported event. '+
    'Talk about a possibility. Do not guarantee a result or claim to have observed a delay, image, sound or input. No invented objects or people. '+
    'Use one sentence up to 180 characters long, no numbers, no markup. Do not claim to have seen or heard anything.\n'+
    menu.map(m=>m.key+' · '+describePick(m)).join('\n')+'\n'+Object.entries(checks).map(([k,v])=>k+' · '+v).join('\n'),
    ({timing,check,reason})=>{
      const line=reason.replace(/[\p{Cc}\u2028\u2029]+/gu,' ').trim();
      if(!line||!line.isWellFormed())return;
      return wording(menu.find(m=>m.key===timing),checks[check])+'\n\nTry it because · '+line;
    },reasonLimit);
}

// Recognize only a checked role response to this exact question. Free-form
// posts stay readable, even when the writer happens to mention frame counts.
export function matchTiming(request,{testRole,body}){
  if(!Object.hasOwn(desks,testRole))return;
  for(const m of timingMenu(request))for(const check of Object.values(desks[testRole].checks))
  {
    const text=wording(m,check);
    if(body===text)return {...m,check};
    const start=text+'\n\nTry it because · ';
    if(body.startsWith(start)&&body.length>start.length&&body.length<=start.length+reasonLimit)
      return {...m,check,reason:body.slice(start.length)};
  }
}
