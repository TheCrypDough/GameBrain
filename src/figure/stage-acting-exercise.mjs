import {options} from '../skill-choices.mjs';
import {gestures} from './stage-acting.mjs';

// Each pair starts with a different physical interpretation. The
// director can mix the two sides or keep a performance entirely still.
export const intentions={
  trust:['Earn trust',['offer','meet','nod'],['question','lean','nod']],
  conceal:['Hide the truth',['hesitate','shake','meet'],['lean','question','recoil']],
  danger:['Raise a threat',['lean','insist','meet'],['recoil','shake','meet']],
  comfort:['Offer comfort',['offer','appeal','lean'],['hesitate','nod','lean']],
  loss:['Hold back grief',['hesitate','shake','recoil'],['offer','lean','hesitate']],
  power:['Change who leads',['insist','lean','appeal'],['shake','insist','meet']],
  laugh:['Land a comic beat',['insist','appeal','question'],['recoil','question','hesitate']],
  reveal:['Let a secret land',['hesitate','lean','meet'],['recoil','shake','question']],
  resist:['Refuse an offer',['shake','recoil','insist'],['appeal','hesitate','meet']]
};
const crafts={
  'movement-director':['Movement Director','Where should the weight go?',{
    feet:'Watch the feet and shoulders together. Does the movement feel supported?',
    mute:'Mute the line. Can you tell who wants something from whom?'}],
  'facial-animator':['Facial Animator','Where does the thought show?',{
    eyes:'Watch only the eyes. Which change gives the thought away?',
    lips:'Replay the strongest syllable. Can you still read the mouth?'}],
  'dialogue-performance-director':['Dialogue Performance Director','Where should the stress fall?',{
    before:'Listen once without the picture. Does the movement land on the word you expected?',
    pause:'Replay the pause after the line. Does the actor finish the thought too early?'}],
  'film-director':['Film Director','Whose reaction carries the scene?',{
    cut:'Step through the next cut. Is the important reaction still in view?',
    priority:'Keep your eyes on the listener. What changes your reading of the speaker?'}],
  'animation-supervisor':['Animation Supervisor','How big and how quick?',{
    scale:'Shrink the picture. Does the action still read without competing with the face?',
    arc:'Watch the move into and out of the accent. Does it settle without a snap?'}],
  'gameplay-animator':['Gameplay Animator','What should survive an interruption?',{
    control:'Try returning control on the gesture. Is the next move clear?',
    skip:'Try the scene with and without the reaction. Can a player still choose deliberately?'}]
};
export const actingAsks=Object.fromEntries(Object.entries(crafts).map(([id,[name,ask]])=>[id,name+' · '+ask]));
const dynamics={
  small:[52,32,'Small and slow'],quick:[82,16,'Short and sharp'],broad:[108,28,'Broad and clear']
};

function menu(info){
  const [name,speaker,listener]=intentions[info.intent];
  const lag=[0,4,8,12].filter(n=>n<=info.room);
  return {name,moves:info.speaker?speaker:['none'],reactions:info.listener?listener:['none'],
    delays:info.speaker&&info.listener?lag.map(String):['0']};
}
function take({move,reply,delay,dynamic},check){
  const [power,span,phrase]=dynamics[dynamic];
  const lag=Number(delay);
  const speaker=move==='none'?'Keep speaker':gestures[move];
  const listener=reply==='none'?'':(move==='none'?'Listener · ':' → ')+gestures[reply];
  const title=(move==='none'?'':speaker)+listener;
  const when=reply!=='none'&&move!=='none'?(lag?' · Answer '+lag+' frames later':' · Together'):'';
  const detail=phrase+' · '+power+'% over '+span+' frames'+when;
  return {title,detail,check,beat:{speaker:move,listener:reply,lag,power,span}};
}
const words=v=>v.title+'\n'+v.detail+'\n\n'+v.check;
export function actingExercise(role,info){
  if(!info||!Object.hasOwn(crafts,role))return;
  const {moves,reactions,delays,name}=menu(info),[,,checks]=crafts[role];
  const expand=list=>list.map(k=>k+' = '+gestures[k]).join(', ');
  return options({move:moves,reply:reactions,delay:delays,dynamic:Object.keys(dynamics),check:Object.keys(checks)},
    'Direct the moment to '+name.toLowerCase()+'. You have camera and timing information only. Choose a gesture for the speaker, '+
    'a reaction for the listener, the delay in frames and one test from your discipline. None keeps that performance as it was. '+
    'In a close-up, prefer gestures the face can carry. Small is restrained, quick is a sharp accent, broad favors silhouettes.\n'+
    'Speaker · '+expand(moves)+'\nListener · '+expand(reactions)+'\n'+
    Object.entries(checks).map(([k,v])=>k+' · '+v).join('\n'),
    pick=>words(take(pick,checks[pick.check])));
}

// A reply earns movement controls only if its entire body is one valid
// direction for that person's original assignment and the saved frame.
export function actingPick({testRole,body},info){
  if(!Object.hasOwn(crafts,testRole))return;
  const {moves,reactions,delays}=menu(info);
  for(const check of Object.values(crafts[testRole][2])){
    if(!body.endsWith(check))continue;
    for(const move of moves)for(const reply of reactions)for(const delay of delays)
      for(const dynamic of Object.keys(dynamics)){
        const proposal=take({move,reply,delay,dynamic},check);
        if(words(proposal)===body)return proposal;
      }
  }
}

export function practiceTakes(info){
  const {moves,reactions,delays}=menu(info);
  return ['small','quick','broad'].map((dynamic,i)=>take({move:moves[i]??'none',reply:reactions[i]??'none',
    delay:delays[Math.min(i,delays.length-1)],dynamic}));
}
