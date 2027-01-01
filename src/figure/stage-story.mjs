import {StudioError} from '../studio-fields.mjs';
import {endFrame,fps as storyRate} from '../story-lab/rehearsal.mjs';
import {coverage,shot,readStage,fps,maxDuration} from './stage.mjs';

const singleLine=value=>value.replace(/\p{Cc}+/gu,' ');

// Keep the author's clock. Don't speed long takes up to fit an actor rig.
export function stageLimit(scene){
  if(fps!==storyRate||endFrame(scene)>maxDuration)
    return 'Film stage fits 24 seconds including the reaction and payoff. Rehearse this longer take here or make a shorter version.';
  if(singleLine(scene.left).toLowerCase()===singleLine(scene.right).toLowerCase())
    return 'Give the actions different names on one line each to try them on Film stage.';
  return '';
}

// Reopening history uses the precise old take and review. Starting a new
// adaptation requires the current approval, including its chapter and facts.
export function stageStory(lab,project,key,history=false){
  if(typeof key!=='string'||key.split('.').length!==2)
    throw new StudioError('Choose a reviewed scene in Story Lab.');
  const [id,review]=key.split('.');
  const take=history?lab.open(project,id):lab.approved(project,id,review);
  if(!take.reviews.some(r=>r.id===review&&r.decision==='approve'))
    throw new StudioError('Reopen the approved scene in Story Lab.',409);
  const {scene:s,version}=take;
  const limit=stageLimit(s);
  if(limit)throw new StudioError(limit,409);
  // Only the audience cues. Keep prose, character notes, reviews, locations
  // and the film's preferred ending out of the rehearsal.
  const cues={};
  for(const k of ['opening','clue','line','reminder','echo','reveal','handoff','reaction','payoff',
    'leftValue','leftLater','rightValue','rightLater'])cues[k]=s[k];
  for(const k of ['title','left','leftReply','right','rightReply'])cues[k]=singleLine(s[k]);
  return {key,id,version,current:lab.currentApproval(take,review),cues};
}

// Public timing and lines only. The state labels in Story Lab can reveal
// the author's plans. Two route tokens suffice to select the same payoff.
export function audienceCues(cues){
  const {opening,line,clue,reminder,echo,leftLater,rightLater,reveal,handoff,reaction,payoff}=cues;
  return {opening,line,clue,reminder,echo,leftLater,rightLater,reveal,handoff,reaction,payoff,
    leftValue:'left',rightValue:'right',left:cues.left,right:cues.right,
    leftReply:cues.leftReply,rightReply:cues.rightReply};
}

export function blockingFor({cues}){
  const plan=coverage();
  plan.set='studio';
  plan.shots=[];
  // Preserve cue times even if the reveal is too close to a boundary
  // to start its own legal three-frame shot.
  function span(length,view,move,size){
    const n=Math.ceil(length/240);
    for(let i=0;i<n;i++){
      const frames=Math.floor(length*(i+1)/n)-Math.floor(length*i/n);
      plan.shots.push({...shot(view,frames),move,size});
    }
  }
  const {reveal,handoff,reaction,payoff}=cues;
  if(reveal>=3&&handoff-reveal>=3){
    span(reveal,'stage','in','full');
    span(handoff-reveal,'a','fixed','close');
  }else span(handoff,'a','in','medium');
  span(reaction,'a','left','medium');
  span(payoff,'stage','out','full');
  return readStage(plan,false);
}
