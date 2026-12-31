import {options} from '../skill-choices.mjs';

const desks={
  'cinematics-editorial-lead':{
    ask:'Cinematics & Editorial Lead · Which order best serves the purpose of the scene?',
    checks:{
      promise:'Before the last image, pause. What question do you still want the scene to answer?',
      recall:'Tell the story in one sentence after each pass. Which version made the important change easier to name?'
    }
  },
  editor:{
    ask:'Editor · Decide where the key shot earns its screen time.',
    checks:{
      rhythm:'Tap on each cut. Does the key shot feel rushed or does the scene wait too long to reach it?',
      attention:'Play each opening once. Stop after the second image. Where did your attention go?'
    }
  },
  'film-director':{
    ask:'Film Director · Decide what to let the audience feel before the key shot.',
    checks:{
      feeling:'Name the feeling going into the key image and the one coming out. Did the change land?',
      point:'Watch each pass as if it were the first. Whose experience seems to lead the scene?'
    }
  },
  'continuity-editor':{
    ask:'Continuity Editor · Find an order worth checking for a jump in action or cause.',
    checks:{
      cause:'Say what caused the action after each cut. Did an effect get ahead of its cause?',
      place:'Follow a moving detail through the two new joins. Did its direction or location change unexpectedly?'
    }
  },
  'supervising-sound-editor':{
    ask:'Supervising Sound Editor · Choose a sequence to check for interrupted sound or dialogue.',
    checks:{
      voice:'Listen to the new joins with the picture hidden. Can you follow each line and its reply?',
      room:'Play the clip sound through the new cut. Does a background change call attention to the edit?'
    }
  },
  'gameplay-designer':{
    ask:'Gameplay Designer · Protect the last image and the first meaningful input.',
    checks:{
      cue:'Pause just before control returns. Can a new player point to the first action?',
      skip:'Run the playable scene once with the film and once after skipping it. Compare the available first action.'
    }
  }
};

export const recutAsks=aim=>Object.fromEntries(Object.entries(desks)
  .filter(([role])=>role!=='gameplay-designer'||aim==='control')
  .map(([role,v])=>[role,v.ask]));

function line(name,check){return name+'\n\n'+check+'\n\nTry it because · ';}

export function recutExercise(role,choices){
  if(!choices||!Object.hasOwn(desks,role))return;
  const {checks}=desks[role];
  return options({order:Object.keys(choices),check:Object.keys(checks),reason:null},
    'Choose one permitted order and a test for the creator. Use keep to preserve the original order. '+
    'Only the order changes. Each source keeps its own sound. There are no pictures, words or recordings here. '+
    'In reason, offer a possible tradeoff from your craft. Use may, might or could. No invented details, claims to have seen or heard the cut, markup or numbers. One sentence up to 180 characters.\n'+
    Object.entries(choices).map(([key,name])=>key+' · '+name).join('\n')+'\n'+
    Object.entries(checks).map(([key,test])=>key+' · '+test).join('\n'),
    ({order,check,reason})=>{
      const text=reason.replace(/[\p{Cc}\u2028\u2029]+/gu,' ').trim();
      if(text.isWellFormed()&&text)return line(choices[order],checks[check])+text;
    },180);
}

// Only completed specialist tasks linked to this exact brief supply a
// testRole. Unstructured text stays a comment and can never supply an edit.
export function recutPick(menu,{testRole,body}){
  if(!Object.hasOwn(desks,testRole))return;
  for(const {name,key} of menu)for(const check of Object.values(desks[testRole].checks)){
    const prefix=line(name,check);
    if(body.startsWith(prefix)&&body.length>prefix.length&&body.length<=prefix.length+180)
      return {key,name,check,reason:body.slice(prefix.length)};
  }
}
