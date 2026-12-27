import {borrowedHour} from '../../src/story-lab/borrowed-hour.mjs';
import {addOpening,addProp,addRoom,empty} from '../../src/rooms/plan.mjs';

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

export function schoolroom(){
  const plan=empty();
  plan.name='Private school floor plan';
  addRoom(plan,[-5,-2],[5,8]);
  addOpening(plan,plan.walls[0].id,5,'door');
  addOpening(plan,plan.walls[2].id,5,'door');
  plan.walls[2].finish='cedar';
  for(const wall of [1,3])for(const at of [1.8,5,8.2])addOpening(plan,plan.walls[wall].id,at,'window');
  for(const x of [-2.4,2.4])for(const y of [0,2,4]){
    addProp(plan,'table',[x,y]);
    addProp(plan,'bench',[x,y-.65]);
  }
  for(const x of [-3,3])addProp(plan,'cabinet',[x,7.6]);
  plan.stops=[[-.2,-1.45,4,0,1.14],[0,3,0,-3,1.62],[0,5.4,355,3,1.4],[-1.95,6.2,42,7,1.5]]
    .map(([east,north,heading,pitch,height])=>({east,north,heading,pitch,height,seconds:2,fov:60}));
  return plan;
}

export function postOffice(){
  const plan=empty();
  plan.name='Private post office';
  addRoom(plan,[-4,-1],[4,8]);
  plan.walls[2].finish='steel';
  addOpening(plan,plan.walls[0].id,4,'door');
  addOpening(plan,plan.walls[2].id,4,'window');
  for(const x of [-2.35,2.35]){
    addProp(plan,'cabinet',[x,7.62]);
    addProp(plan,'lamp',[x,6.5]);
  }
  for(const at of [1.7,4.4,7.1])addOpening(plan,plan.walls[1].id,at,'window');
  for(const x of [-1.35,1.35]){
    const counter=addProp(plan,'block',[x,5.78]);
    Object.assign(counter,{width:2.66,height:1.08,depth:.76,finish:'cedar'});
  }
  addProp(plan,'plant',[3.35,5.4]);
  addProp(plan,'plant',[-3.25,5.4]).angle=49;
  addProp(plan,'sofa',[-3.1,2.8]).angle=90;
  addProp(plan,'bench',[2.95,2.9]).angle=-90;
  plan.stops=[[0,-.3,345,-6,1.4],[-1.62,4.38,28,2,1.66],[0,3.09,0,-3,1.62],[1.66,4.43,-22,-12,1.31]]
    .map(([east,north,heading,pitch,height])=>({east,north,heading,pitch,height,seconds:2,fov:62}));
  return plan;
}

export function nextMorning({p,store,save,approve}){
  const layout=store.library.places.rooms.save(p,'design','',JSON.stringify(schoolroom()));
  const office=store.library.places.rooms.save(p,'design',layout.id,JSON.stringify(postOffice()));
  const first=save(),left=save(register,{source:layout.id,control:'3',left:'4',right:'2',event:'none',light:'afternoon'});
  const right=save(postage,{source:office.id,control:'3',left:'2',right:'4',event:'none',light:'sunset'});
  const fields={review:approve(first),left:left.id+'.'+approve(left),right:right.id+'.'+approve(right)};
  return {first,left,right,layout,office,fields};
}
