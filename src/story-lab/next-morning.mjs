import {borrowedHour,tideMarks} from './borrowed-hour.mjs';
import {directLocation} from './location.mjs';
import {publicScene} from './scene.mjs';
import {StudioError} from '../studio-fields.mjs';

// Two possible mornings after the original ferry scene. No manuscript or model is read.
export const register={...borrowedHour,
  title:'The register',prose:'Mara and her father find a row of coats outside the empty classroom.',
  actor:'Mara',want:'Bring the class back without losing her father again.',secret:'She has already read one of the names.',
  pov:'She hears the children through the door.',voice:'She leaves the hardest question for her father.',
  turn:'From hiding what she did to sharing the cost.',bridge:'Dad recognizes the sound behind the door.',
  picture:'Look past the desks toward the door.',sound:'Let a cough interrupt the bell.',
  opening:'Dad tries to hang up his coat at the school. All twenty pegs are taken.',
  clue:'He reads a name from a collar. A child coughs behind the door. Dad’s voice gets thinner.',
  line:'“I could do the whole register,” he whispers, “if you’d help.”',
  reminder:'Every name brings a child closer and takes a little more of Dad’s voice.',
  echo:'A school bell rings in his pocket.',
  left:'Call the roll together',leftReply:'By the twentieth name the room is full. Dad mouths mine. Nothing comes out.',
  leftValue:'The children return. Dad has given up his voice.',
  leftLater:'The first thing Dad learns to sign is a rude joke. The teacher makes him tell it to the whole class.',
  right:'Take the register home',rightReply:'“Tomorrow,” I say, slipping the book under my jersey. His voice comes back.',
  rightValue:'Dad keeps his voice. The children are still missing.',
  rightLater:'At supper Dad asks for the salt. Twenty little voices say “Here.”',
  film:'left',reveal:120,handoff:288,reaction:132,payoff:180
};

export const postage={...borrowedHour,
  title:'Return postage',prose:'Mara takes the stamp from the crown to the village post office.',
  actor:'Mara',want:'Answer her father’s question about how tall she grew.',secret:'She does not know how to say goodbye.',
  pov:'She can read the postmark, but cannot see who receives the letter.',voice:'She uses the smallest possible answer.',
  turn:'From asking him to wait to letting him know she grew up.',bridge:'A single word will fit under the stamp.',
  picture:'Move toward the postmistress’s desk.',sound:'A brass stamp drops onto the counter.',
  opening:'Next morning I peel the blue stamp off Dad’s paper crown. There’s a return address underneath.',
  clue:'The postmark says yesterday. There’s room for one word. Dad wanted to know how tall I got.',
  line:'The postmistress offers me her pencil. “No punctuation, dear. They count it.”',
  reminder:'I can ask Dad to wait, or tell him how tall I got. The stamp will carry one word.',
  echo:'The postmistress brings the stamp down.',
  left:'Write WAIT',leftReply:'The clock stops. The postmistress quietly puts the kettle back on.',
  leftValue:'Dad waits on the water for another crossing.',
  leftLater:'At eighty I get my reply. It’s his ticket, still warm, with one minute left.',
  right:'Write TALL',rightReply:'A pencil mark appears on the door frame. It’s a foot too high.',
  rightValue:'Dad gets my answer. The clock keeps running.',
  rightLater:'Every birthday he guesses again. This year he’s close enough that I have to take my shoes off.',
  film:'right',reveal:144,handoff:336,reaction:132,payoff:180
};

const samples=[
  {key:'pier',scene:borrowedHour,marks:tideMarks},
  {key:'school',scene:register,marks:{source:'schoolhouse',control:'3',left:'4',right:'2',light:'afternoon'}},
  {key:'post',scene:postage,marks:{source:'post-office',control:'3',left:'2',right:'4',light:'sunset'}}
];

// Use the same stage validation as a creator's take. All three sets are
// built in. Preview needs no project layouts, story approvals or model.
export function morningPreview(){
  return {scenes:samples.map(({scene,marks})=>publicScene(scene,directLocation(null,null,marks))),
    next:{left:1,right:2}};
}

export function keepMorning(lab,p,{id,part}){
  const pick=samples.find(item=>item.key===part);
  if(!pick)throw new StudioError('Choose a scene from the example.');
  return lab.save(p,{id,parent:null,fact:null,scene:pick.scene},pick.marks);
}
