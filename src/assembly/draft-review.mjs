import {StudioError} from '../studio-fields.mjs';
import {discussionFor} from '../story-lab/scene-discussion.mjs';
import {choiceResult} from '../production/choice-exercise.mjs';
import {reviewQuestions} from '../review-questions.mjs';

const invalid=()=>new StudioError('Choose a change between two saved drafts in this project.');
const seconds=ms=>(ms/1000).toFixed(3)+' s';
export function draftSubject(pair,at){return 'draftpair.'+pair+'.'+at}
function unpack(subject){
  const [key,a,b,at,...tail]=subject.split('.');
  if(key!=='draftpair'||!a||!b||tail.length||!/^(?:0|[1-9]\d{0,7})$/u.test(at))throw invalid();
  return {pair:a+'.'+b,at};
}
export function draftReturn(subject,token){
  const {pair,at}=unpack(subject);
  return '/content/assembly?pair='+encodeURIComponent(pair)+'&at='+at+
    (token?'&discussion='+encodeURIComponent(token):'')+'#draft-team';
}

// The specialist chooses both the starting point and a craft test.
// The player is picture-only. The test cannot invent dialogue, sound,
// events, source access or timecodes beyond the end of the edit.
function testsFor(reason){
  const extra=reason.endsWith('continues');
  const record=reason.startsWith('Different take');
  if(record)return {
    editor:{
      trim:['The shot uses the same source time.','Switch A and B. Confirm the picture stays put before changing a trim.'],
      record:['The review link can change without changing the cut.','Open each draft. Check the take label beside this shot before choosing a keeper.']
    },
    'continuity-editor':{
      identity:['Two take records can refer to the same moment.','Check which logged take appears in each draft at this position.'],
      decision:['A newer decision may belong to another use of the clip.','Compare the two saved decision labels against the intended use of this shot.']
    },
    'film-director':{
      purpose:['The image alone cannot tell you which take was intended.','State the purpose of this shot. Check which take record describes that purpose.'],
      keeper:['A keeper label does not change what the audience sees.','Watch once before reading the decisions. Would you keep this moment?']
    },
    'gameplay-designer':{
      cue:['A review label cannot teach a player what comes next.','Watch the shared image. Name the first action a player would expect.'],
      detail:['A decision can concern a detail needed later.','Name the visual cue that needs to survive a return to play. Is it in this trim?']
    }
  };
  return {
    editor:{
      rhythm:extra?['The additional time can create a pause or delay the ending.','Watch both endings. Tap when you feel ready to leave. Does the longer one keep you waiting?']:
        ['A change in timing can draw attention away from the action.','Tap each time your eye settles. Does either edit move on before you are ready?'],
      attention:['A change of focus can take an extra beat to read.','Play each version once. What do you notice first, and how soon can you name it?']
    },
    'continuity-editor':{
      motion:['A repeated movement can look like a hesitation.','Follow one moving detail through this section. Does it repeat, jump or change direction?'],
      position:['A jump in position can send the eye looking for the subject.','Point to the most important detail in each view. Can you follow it without searching?']
    },
    'film-director':{
      reveal:['The audience needs time to register the change.','Pause after this section. What changed, and in which edit was it easier to tell?'],
      reaction:extra?['An ending can leave space for a reaction.','Describe the feeling where the shorter version stops. Does the extra time change that feeling?']:
        ['A quick cut can interrupt a reaction.','Watch through once without pausing. Which edit leaves room to feel the change?']
    },
    'gameplay-designer':{
      control:['A player needs a clear cue to act.','At the end of each edit, name the first move you would make. Which edit makes it clearer?'],
      skip:['A skipped scene can take the only clue with it.','Imagine skipping this moment. Which visual cue would you need again when play resumes?']
    }
  };
}

// Two immutable saves in this order and one exact changed interval. Never
// infer correspondence from a title, duration, newest draft or task text.
function exercise({changes,sides},at,game){
  const change=changes.find(c=>String(c.start)===at);
  if(!change)throw invalid();
  const {start,end,a,b,reason}=change;
  const title=reason+' · '+seconds(start);
  const assembly=[
    'Compare two silent edits. '+title+' to '+seconds(end)+'.',
    'A · '+seconds(sides[0].duration)+(a?' · Shot '+a:' · Ended')+
      '. B · '+seconds(sides[1].duration)+(b?' · Shot '+b:' · Ended')+'.',
    'No picture or audio is attached. Suggest what to look for when switching between edits. Do not assume what is on screen.'
  ];
  if(reason.startsWith('Different take'))assembly.push('Only the take record changes here. The image source and timing match.');
  const asks={},moves={},menus={},tests=testsFor(reason);
  function role(id,ask,lead){
    const trials=[];
    for(const i of [0,1]){
      const letter=i?'B':'A';
      const before=Math.max(0,start-lead);
      if(start&&before<sides[i].duration)trials.push({i,ms:before,label:letter+' · '+seconds(before)});
      if(start<sides[i].duration)trials.push({i,ms:start,label:letter+' · '+seconds(start)});
    }
    moves[id]=trials;
    menus[id]=trials.map(t=>t.label);
    asks[id]=ask+' Pick a starting point · '+menus[id].join(' / ')+'.';
  }
  role('editor','Editor · How can I tell if this change interrupts the rhythm?',1000);
  role('continuity-editor','Continuity Editor · How do I check for missing or repeated action?',250);
  if(game)role('gameplay-designer','Gameplay Designer · How can I check whether the player knows what to do when control returns?',1500);
  else role('film-director','Film Director · How can I check whether the important moment has time to land?',2000);
  const request=reviewQuestions(assembly,asks);
  request.parts.starter=menus;
  request.parts.watchTests=tests;
  return {moves,tests,review:{title,version:1,assembly,...request,reopen:'Check this change',
    disclosure:'The crew gets times, shot numbers and the kind of change. No footage, file names or take notes. Keep this question and ask for separate replies to get shortcuts. Edited questions still work as discussion.'}};
}

export function draftDiscussion(db,p,pair,comparison,at,token,game){
  const prefix='draftpair.'+pair+'.';
  const rows=db.prepare(`SELECT DISTINCT subject FROM creative_discussion
    WHERE project_id=? AND subject GLOB ? AND version=1`).all(p,prefix+'*');
  comparison.discussed=new Set(rows.map(row=>row.subject.slice(prefix.length)));
  if(at===null&&token===null)return;
  const {moves,tests}=exercise(comparison,at,game);
  const subject=draftSubject(pair,at);
  const post=discussionFor(db,p,subject,1,token);
  const suggestions=post?.replies.map(row=>{
    const trials=row.testRole&&Object.hasOwn(moves,row.testRole)&&moves[row.testRole];
    const result=trials&&choiceResult(row.body,trials.map(t=>t.label));
    if(!result||!Object.values(tests[row.testRole]).some(([why,check])=>result.why===why&&result.check===check))return row;
    const trial=trials.find(t=>t.label===result.side);
    return trial?{...row,...result,trial}:row;
  })??[];
  comparison.team={at,post,subject,suggestions};
}

function resolve(content,p,subject){
  const {pair,at}=unpack(subject);
  const {comparison}=content.assembly.compare(p,pair);
  if(!comparison.changes.some(c=>String(c.start)===at))throw invalid();
  return {comparison,at};
}
export const draftReview={
  label:'Draft comparison',
  reference(content,p,subject){
    resolve(content,p,subject);
    return {version:1};
  },
  view(store,p,subject){
    const {comparison,at}=resolve(store.content,p,subject);
    return {...exercise(comparison,at,store.project(p).media==='game').review,link:draftReturn(subject)};
  }
};
