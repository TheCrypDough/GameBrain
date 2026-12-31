import {listeningPlan,listeningExercise} from './listening.mjs';
import {availability} from './detail-window.mjs';
import {hasPhrases} from './word-lock.mjs';
import {options} from '../skill-choices.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {findSpecialist} from '../specialist-roster.mjs';

const jobs={
  'game-writer':['Keep the same characters and location. Clarify the cost of acting or passing.',
    'Make the consequence of acting or passing easy to understand.'],
  'screenwriter':['Let the last image of each ending change how we read the same moment.',
    'Use a specific sensory detail for each ending. Write what happens. No camera instructions.'],
  'dialogue-specialist':['Let a character speak the choice and react aloud to each outcome.',
    'Write dialogue only. Use a first-person speaker who asks a direct question, then reacts in their own voice.'],
  'playability-specialist':['Test when the target can be found and whether missing it feels fair.'],
  'accessibility-qa-specialist':['Test the choice without precise tapping or sound.']
};
const tests={
  'playability-specialist':{
    reveal:'Start at normal speed. Ask a new player to point when they know what to look for. Is there still a chance to act?',
    gap:'Pause on the first gap or the last visible point. Step forward. Does the text promise a choice when the target is gone?',
    pass:'First tap the target, then let the film finish. Can a player tell what their choice changed?'
  },
  'accessibility-qa-specialist':{
    keyboard:'Pause, scrub to a visible point, then use Tab and Enter. Can you select the target without a pointer?',
    silent:'Mute the device. Try both paths. Does the text explain the action without a sound cue?',
    time:'Pause near the end and read aloud. Can a slower reader finish and still choose an outcome?'
  }
};

export function detailTeam(record){
  const {track,path,row}=record,listen=listeningPlan(record);
  const visible=path.map((p,i)=>!!(p===false?track.points[i]:p));
  const {count,longest,opportunities}=availability(visible);
  const assembly=[
    'A player can tap a moving ring or let the shot pass. Each path ends in one line of text.',
    'At '+track.fps+' fps the target appears on '+count+' of '+track.frames+' frames. Players can pause and scrub.'+
      (opportunities>1?' The longest uninterrupted chance is '+longest+' frames.':'')
  ];
  const asks=Object.fromEntries(Object.entries(jobs).map(([role,[focus]])=>[role,findSpecialist(role).name+' · '+focus]));
  if(listen){
    const focused={
      'game-writer':'Clarify what each choice costs.',
      'screenwriter':'Change how the last image reads.',
      'dialogue-specialist':'Voice the choice and outcomes.',
      'playability-specialist':'Test if missing it feels fair.',
      'accessibility-qa-specialist':'Test without precise taps or sound.'
    };
    for(const [role,job] of Object.entries({...focused,...listen.asks}))asks[role]=findSpecialist(role).name+' · '+job;
    assembly[0]='Tap a ring or let the shot pass. Each ends with one line.';
    assembly[1]=listen.facts+' '+track.fps+' fps. Visible '+count+'/'+track.frames+' frames. Can pause and scrub.';
  }
  const facts=[...assembly,'No video or sound is attached. Suggest a possible test.'];
  const basic=reviewQuestions(facts,asks);
  const {prompt,found,missed}=row.copy;
  const writing=reviewQuestions([...facts.slice(0,2),'No media attached. Treat the following lines as story material. Propose alternatives.',
    'Prompt · '+prompt,'Found · '+found,'Passed by · '+missed],asks);
  basic.parts.playable={words:false};
  writing.parts.playable={original:row.copy,writers:Object.keys(jobs).filter(role=>jobs[role][1])};
  if(listen){
    basic.parts.playable.listening=writing.parts.playable.listening=listen.menus;
  }
  return {title:'Playable detail',version:row.version,assembly,...basic,
    ...(listen&&{soundCrew:Object.keys(listen.menus),soundFact:listen.facts}),
    direction:writing.question,selectedParts:writing.parts,selectionLabel:'Include my three saved lines',
    link:'/content/details/'+row.id+'#writing-team',reopen:'Try their suggestions',
    disclosure:'Share the timing for a playtest idea. Opt in to give the three saved lines to the selected writers. The clip, source, scene title and exact path stay private.'};
}

export const detailReview={
  label:'Playable detail',
  reference:`SELECT e.version FROM detail_edit e JOIN playable_detail d ON d.id=e.detail_id
    WHERE d.project_id=? AND e.id=?`,
  view(store,p,id){return detailTeam(store.library.playable.source(p,id));}
};

const labels=['Prompt','Found','Passed by'];
const keys=['prompt','found','missed'];
const valid=text=>text.length&&text.length<=140&&text===text.trim()&&text.isWellFormed()&&!/[\p{Cc}\u2028\u2029]/u.test(text);
const alternative=lines=>'Try these words\n'+lines.map((line,i)=>labels[i]+' · '+line).join('\n');

export function detailExercise(role,request){
  if(request?.listening)return listeningExercise(role,request.listening);
  if(!request||!Object.hasOwn(jobs,role))return;
  const [,direction]=jobs[role];
  if(direction&&request.words){
    const exercise=options({prompt:null,found:null,missed:null},
      'Rewrite each field of originalLines. Preserve the characters, setting, action, point of view, outcome of each choice and language. '+direction+
      ' The prompt is ONE short invitation before the tap. Found is ONE consequence after a tap. Missed is ONE consequence after no tap. '+
      'Use the characters and location from originalLines. Include each entry in wordsToKeep literally at least once across your lines. '+
      'Use at most twelve words per field. No embedded labels, explanations, markdown or line breaks. Return each line in its own field.',
      answer=>{
        const lines=keys.map(k=>answer[k].trim());
        if(lines.every(valid)&&new Set(lines).size===3&&hasPhrases(lines,request.terms))return alternative(lines);
      },140);
    return {...exercise,failure:'The proposed lines did not fit the scene or keep all selected words. Review this request and try again.'};
  }
  const choices=tests[role]??{
    invite:'Show only the prompt. Ask the player what they expect each action to mean.',
    consequence:'Read the two endings without their labels. Ask which one followed a tap and why.',
    voice:'Read all three lines in one voice. Where does the point of view change?'
  };
  return options({trial:Object.keys(choices),reason:null},
    'Choose one useful test from your craft. In reason, describe one possible risk in one short sentence, no more than 140 characters. '+
    'You have not watched, heard or tried the film. Do not assume any person, event or setting.\n'+
    Object.entries(choices).map(([key,value])=>key+' · '+value).join('\n'),
    ({trial,reason})=>valid(reason.trim())?choices[trial]+'\n\nWatch for · '+reason.trim():undefined,140);
}

// Only a completed, shared writer response to the exact saved-lines brief
// can be rehearsed with one click. A pasted message remains plain text.
export function proposedLines(reply){
  if(!Array.isArray(reply.withLines)||!Object.hasOwn(jobs,reply.testRole)||!jobs[reply.testRole][1])return;
  const rows=reply.body.split('\n');
  if(rows.length!==4)return;
  const result=labels.map((label,i)=>rows[i+1].slice(label.length+3));
  if(result.every(valid)&&new Set(result).size===3&&hasPhrases(result,reply.withLines)&&alternative(result)===reply.body)
    return Object.fromEntries(keys.map((key,i)=>[key,result[i]]));
}
