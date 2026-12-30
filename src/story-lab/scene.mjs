import {fps,routes,trace} from './rehearsal.mjs';

export const openingCuts=Object.freeze({min:12,max:15*fps});
export const sceneFields={
  title:['Scene title',80],prose:['The beat in prose',1100],
  actor:['Whose scene is this?',60],want:['What do they want right now?',220],
  secret:['What are they hiding?',240],pov:['What can they know or sense?',240],
  voice:['How do they sound under pressure?',220],forbidden:['A phrase they would never say',60],
  turn:['Feeling before and after',160],bridge:['What makes the change believable?',250],theme:['What question does the scene raise?',220],
  style:['Stage',{door:'The signal room',cards:'Text on screen'}],
  opening:['Opening line or caption',130],picture:['First shot',300],sound:['First sound',180],
  reveal:['Clue appears at frame',[1,672]],handoff:['Control at frame',[12,720]],
  clue:['Clue visible before the choice',135],line:['Spoken line',160],reminder:['Recovery line after Skip',160],
  echo:['How does the clue return?',135],
  left:['First choice',60],leftReply:['Immediate reaction',200],leftValue:['What changes in the world?',100],
  leftLater:['Later payoff',220],right:['Second choice',60],rightReply:['Immediate reaction',200],
  rightValue:['What changes in the world?',100],rightLater:['Later payoff',220],
  film:['Choice in the film',{left:'First choice',right:'Second choice'}],
  reaction:['Reaction length in frames',[12,720]],payoff:['Payoff length in frames',[12,720]]
};
export const sceneExample=Object.freeze({
  title:'The night signal',
  prose:'A storm has cut the cable to the lighthouse. Nell waits alone in the signal room. A familiar pattern shines beneath the sealed seaward door. The last time she answered it, a boat went missing.',
  actor:'Nell, the night keeper',
  want:'Bring her brother’s boat inside the reef before the tide turns.',
  secret:'She changed the safe passage code without telling her brother.',
  pov:'She can see the light and hear the latch. She cannot know who is outside.',
  voice:'She counts under her breath. Each breath ends a sentence.',forbidden:'',
  turn:'Dread to resolve',bridge:'She recognizes the rhythm her brother used on the bedroom wall.',
  theme:'How much certainty do you need to trust someone?',
  style:'door',opening:'The lighthouse has been dark for three nights.',
  picture:'Push toward the sealed seaward door. Hold below the latch.',sound:'The tide presses against steel. A relay clicks.',
  reveal:72,handoff:168,clue:'Light under the door. Two short flashes, then one long.',
  line:'Two. One. I know that knock.',reminder:'Nell hears the old signal again. The door is still barred.',
  echo:'The same rhythm returns from the reef.',
  left:'Lift the bar',leftReply:'Wind floods the room. Nell swings the lamp out over the water.',
  leftValue:'The harbor lamp is exposed',leftLater:'By dawn her brother is home. A second, unmarked boat follows his wake.',
  right:'Signal through the glass',rightReply:'Nell keeps the bar down and answers with the shutter.',
  rightValue:'Only the pilot knows the channel',rightLater:'The unmarked boat turns away. At sunrise her brother rows in alone, carrying a broken oar.',
  film:'left',reaction:108,payoff:144
});

export const rubric={
  voice:['Voice','Read the line aloud without the name. Can you tell who said it?'],
  continuity:['Continuity and point of view','Does each path use only the facts and clues available to this character?'],
  arc:['Motive','Would this character consider both actions for a reason you can show?'],
  emotion:['Emotional change','Is there a moment that earns the change in feeling?'],
  pace:['Pacing','Is there time to notice the clue, and does the pause belong here?'],
  theme:['Theme','Does the outcome let the audience discover the question for themselves?'],
  seed:['Setup and payoff','Can a first-time viewer connect the returning detail to each consequence?']
};

const outgoing={
  fact:['prose','pov','clue','want'],prose:['opening','picture','want','turn','theme'],
  actor:['want','pov','voice','turn'],want:['clue','line','left','right','bridge'],secret:['clue','line','voice','bridge'],
  pov:['opening','clue','line'],voice:['line','leftReply','rightReply'],forbidden:['line'],
  turn:['bridge','leftReply','rightReply'],bridge:['line','leftReply','rightReply'],
  theme:['echo','leftLater','rightLater'],style:['picture','clue'],picture:['reveal','clue'],sound:['reveal','echo'],
  opening:['line','clue'],reveal:['handoff'],clue:['echo','line','reminder','handoff'],
  line:['left','right'],reminder:['left','right'],handoff:['reaction'],echo:['leftLater','rightLater'],
  left:['leftReply','leftValue'],leftReply:['leftLater'],leftValue:['leftLater'],
  right:['rightReply','rightValue'],rightReply:['rightLater'],rightValue:['rightLater'],reaction:['payoff']
};
export function forecast(before,after,sourceChanged=false){
  if(!before)return {changed:[],revisit:[]};
  const changed=Object.keys(sceneFields).filter(k=>before[k]!==after[k]);
  if(sourceChanged)changed.unshift('fact');
  const seen=new Set(changed);
  for(const key of seen)for(const next of outgoing[key]||[])seen.add(next);
  return {changed,revisit:[...seen].filter(key=>!changed.includes(key))};
}
const visible=['title','style','opening','reveal','handoff','clue','line','reminder','echo',
  'left','leftReply','leftValue','leftLater','right','rightReply','rightValue','rightLater','film','reaction','payoff'];
export function publicScene(scene,location){
  const result=Object.fromEntries(visible.map(k=>[k,scene[k]]));
  if(location)result.set=location.set;
  return result;
}
const fold=value=>value.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();

// Look for production language only where the audience would see it.
// A self-aware narrator may mean every word. Never change or block a cue.
const productionNotes=[
  /\b(?:both|these|the|two) (?:outcomes|endings|branches) (?:are|remain) (?:fixed|locked|unchanged)\b/u,
  /\b(?:show|tell|remind|inform|explain to) the (?:viewer|player|audience) (?:that|about|what|why|how|to)\b/u,
  /\b(?:leftvalue|rightvalue|authoroutcomes|leftlater|rightlater)\b/u,
  /\b(?:author|creator) (?:fixed|specified|approved|locked) (?:the|both|these) (?:endings|outcomes)\b/u
];
const audienceCues={
  opening:'Opening',clue:'Clue',line:'Spoken line',reminder:'After Skip',
  left:'First choice',right:'Second choice',leftReply:'First reaction',rightReply:'Second reaction',
  leftLater:'First ending',rightLater:'Second ending'
};
export function cueAdvice(scene,key){
  if(!Object.hasOwn(audienceCues,key))return '';
  const text=fold(scene[key]??'');
  if(!productionNotes.some(pattern=>pattern.test(text)))return '';
  const tip=key==='line'?'What would this person say out loud?':
    key==='clue'||key==='reminder'?'Name what the character could gain and what they risk losing.':
    key==='left'||key==='right'?'Give the player a specific action.':'Show what someone in this scene can see or hear.';
  return audienceCues[key]+' may read like a production note. '+tip;
}

export function storyChecks(scene){
  const blocks=[],warnings=[];
  const p=publicScene(scene);
  if(p.reveal>=p.handoff)blocks.push('Show the clue before the audience gets control.');
  if(!fold(p.clue)||!fold(p.reminder))blocks.push('Give the audience a clue and a way to recover it after Skip.');
  if(fold(p.left)===fold(p.right))blocks.push('Give the player two distinct choices.');
  if(fold(p.leftValue)===fold(p.rightValue))blocks.push('The two choices currently leave the world in the same state.');
  if(fold(p.leftLater)===fold(p.rightLater))blocks.push('Show a different consequence later on each path.');
  if(fold(scene.forbidden)&&fold(p.line).includes(fold(scene.forbidden)))blocks.push('The spoken line contains the phrase marked out of character.');
  if(p.handoff-p.reveal<fps)warnings.push('The clue is on screen for less than a second before control.');
  if(fold(p.leftReply)===fold(p.rightReply))warnings.push('The first response to both actions is the same.');
  for(const key of Object.keys(audienceCues)){
    const tip=cueAdvice(p,key);
    if(tip)warnings.push(tip);
  }
  const lengths=[[p.opening,p.reveal],[p.line,p.handoff-p.reveal],[p.leftReply,p.reaction],[p.rightReply,p.reaction],
    [p.leftLater,p.payoff],[p.rightLater,p.payoff]];
  if(lengths.some(([text,frames])=>text.split(/\s+/u).length>frames/fps*3.6))
    warnings.push('One or more lines may be hard to finish in time. Read the scene aloud.');
  const paths=blocks.length?[]:[trace(p,'film'),...routes.flatMap(branch=>['play','skip'].map(path=>trace(p,path,branch)))];
  for(const branch of routes){
    const [play,jump]=paths.filter(t=>t.branch===branch&&t.path!=='film');
    if(play&&(!play.observedControl||!jump.observedControl||play.clue!==p.clue||jump.clue!==p.clue||
      play.value!==jump.value||play.paid!==jump.paid||jump.paid!==p[branch+'Later']))
      blocks.push('Recheck control, the clue and the later outcome after Skip.');
  }
  return {blocks,warnings,paths};
}

export function storyShots(scene,location){
  const {reveal,handoff,reaction,payoff,film}=scene;
  const shot=(title,picture,sound,start,length)=>({title,picture,notes:`${start}–${start+length-1} · 24 fps · ${sound}`});
  const shots=[
    shot('Opening',scene.picture,scene.sound,0,reveal),
    shot('Reveal the clue',scene.clue,scene.line,reveal,handoff-reveal),
    shot(scene[film],scene[film+'Reply'],scene.echo,handoff,reaction),
    shot('What follows',scene[film+'Later'],scene[film+'Value'],handoff+reaction,payoff)
  ];
  if(location){
    const {set}=location;
    const moves=['From mark 1','Control at mark '+set.control,'To mark '+set[film],'Hold mark '+set[film]];
    shots.forEach((s,i)=>{s.notes+=' · '+moves[i]});
    if(set.event==='ferries'){
      shots[1].notes+=' · Both boats on the dial.';
      shots[2].notes+=film==='left'?' · The ferry returns.':' · The school boat returns.';
    }
  }
  return shots;
}
