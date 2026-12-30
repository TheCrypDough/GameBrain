// Controls are immutable references to settings on the playable stage.
// The director and writer supply words. The creator retains the actor,
// the handoff frame, and the right to keep or replace each value.
const verbs=['Wave','Guard','Jump'];
const cuts=['End here',...Array.from({length:12},(_,i)=>'Shot '+(i+1))];
const seats=[
  ['film-director','insideTitle','Find an inviting title and define the feeling that changes on each path.',[
    ['name','Title',72,'Title the playable scene. Use only words suitable for the audience.'],
    ['shift','Change',174,'Describe the difference between the two possible endings.']
  ]],
  ['narrative-systems-designer','insideQuestion','State the dilemma without giving away either consequence.',[
    ['question','Question',100,'One clear question about the stakes. Save the actions and possible answers for the buttons.'],
    ['stakes','Stakes',172,'What can the audience change with this decision?']
  ]],
  ['gameplay-designer','insideActions','Write two different action buttons. Keep the choice meaningful.',[
    ['left','Left action',30,'Short, active button text for the left choice. Start with a verb.'],
    ['right','Right action',30,'Different button text for the other choice. Start with a verb.']
  ]],
  ['animator','insideReactions','Give each action a matching gesture. Explain the contrast.',[
    ['left','Left reaction',5,'Choose a gesture for the left action.',verbs],
    ['right','Right reaction',5,'Use a different gesture for the right action if it suits the character.',verbs],
    ['read','Pose',154,'What should be visible in the silhouette?']
  ]],
  ['screenwriter','insideOutcomes','Write a visible consequence of each action in a single sentence.',[
    ['left','Left ending',144,'State one immediate consequence of the left action. Address the player as you. Preserve who owns each relationship.'],
    ['right','Right ending',144,'Show the immediate cost or result of the right action. Address the player as you. Stay within this scene.']
  ]],
  ['editor','insideShots','Assign an available shot to each ending or end on the reaction.',[
    ['left','Left cut',8,'One available shot number from the brief, or End here.',cuts],
    ['right','Right cut',8,'One available shot number from the brief, or End here.',cuts],
    ['match','Match',160,'How would the next shot read after the gesture? Use the supplied shot list only.']
  ]]
];
// A second arrangement of the playable-film crew. It uses the same
// revision and decision controls. No new agent identity is needed.
const guests=[
  ['npc-writer','insideHost','Give the partner a name and a first line that reveals a need.',[
    ['name','Partner name',80,'The name players will see. No role or stage directions.'],
    ['greeting','First meeting',190,'One line the partner says to the player. Hint at what they want without explaining it.']
  ]],
  ['dialogue-specialist','insideExchange','Give the player a promise and the partner two different responses.',[
    ['choice','Player promise',120,'One first-person promise the player can make.'],
    ['fallback','Refusal',180,'One reply from the partner if pressed for more. Withhold the secret and leave room for the promise.'],
    ['return','Return visit',190,'A changed line spoken to the player on a second visit. Honor the promise with a specific opportunity.']
  ]],
  ['npc-behavior-engineer','insideAccess','Decide which action should open only after a promise and a return.',[
    ['gate','Path after returning',12,'Select the action unlocked by the second meeting. Both open means neither action is restricted.',['Both open','Unlock left','Unlock right']],
    ['rehearse','Test the memory',165,'Give one concrete check to compare returning after a promise with leaving without one.']
  ]]
];
const roles=[...seats,...guests];
const byRole=new Map(roles.map(([role,,work])=>[role,work]));
export const encounterJobs=['npc-writer','dialogue-specialist','narrative-systems-designer','gameplay-designer',
  'npc-behavior-engineer','screenwriter'].map(role=>[role,byRole.get(role)]);
export const encounterLinks=[
  ['npc-writer','name','dialogue-specialist'],['npc-writer','greeting','dialogue-specialist'],
  ['npc-writer','greeting','narrative-systems-designer'],
  ['dialogue-specialist','choice','narrative-systems-designer'],['dialogue-specialist','return','narrative-systems-designer'],
  ['narrative-systems-designer','question','gameplay-designer'],
  ['narrative-systems-designer','stakes','gameplay-designer'],['dialogue-specialist','return','gameplay-designer'],
  ...['npc-behavior-engineer','screenwriter'].flatMap(role=>[
    ['gameplay-designer','left',role],['gameplay-designer','right',role]
  ]),
  ['dialogue-specialist','return','npc-behavior-engineer'],['npc-behavior-engineer','gate','screenwriter']
];
export const encounterPlan={
  key:'takeover',lead:'narrative-worlds-lead',jobs:encounterJobs,
  goal:'Give the player a promise, a second meeting and two different actions.',
  test:'Try both endings, including after skipping the opening. Does the return make sense?'
};
export const encounterLocks=Object.fromEntries(guests.slice(0,2).flatMap(([id,,,fields])=>
  fields.map(([key,label,limit])=>[key,{id,label,limit}])));

// The lead chooses how to develop this exact encounter. Assignments
// cannot insert new story facts ahead of the people writing the scene.
const focus=[
  ['Show what the partner needs in the first line.','Suggest a first line that lets the player infer a motive.'],
  ['Give the player a promise that earns the stated benefit on return.','Let the partner protect one detail until the player comes back.'],
  ['Frame the two stated actions as a dilemma for the player.','Make the choice understandable even if the film was skipped.'],
  ['Turn the two actions in the brief into short player commands.','Name both actions so their costs are easy to distinguish.'],
  ['Open only the action that depends on the second visit.','Check that one action remains available without the promise.'],
  ['Show one immediate consequence for each action and check who it affects.','Keep each outcome in the player’s viewpoint and check the original stakes.']
];
export function encounterLead(work){
  const crew=work?.crew;
  const text=work?.canvasSource?.body;
  if(!work?.creatorHandoff||work.roleId!==encounterPlan.lead||!Array.isArray(crew)||
    crew.length!==encounterJobs.length||!crew.every((id,i)=>id===encounterJobs[i][0])||
    !text?.split('\n').includes(encounterPlan.goal))return;
  const directions=Object.fromEntries(crew.map((id,i)=>[id,focus[i]]));
  return {
    directions,
    format:{type:'object',additionalProperties:false,required:crew,properties:Object.fromEntries(
      crew.map(id=>[id,{type:'string',enum:directions[id]}]))},
    validate(choices){
      if(choices.some(({id,assignment})=>!directions[id]?.includes(assignment)))
        throw Error('Choose one of the offered directions for each encounter specialist.');
    }
  };
}
export const insideForms=Object.fromEntries(roles.map(([,shape,,fields])=>[shape,fields]));
export const insideJobs=seats.map(([role,,work])=>[role,work]);
export const insideShapes=Object.fromEntries(roles.map(([role,shape])=>[role,shape]));
export const insideLinks=[
  ['film-director','shift','narrative-systems-designer'],
  ['narrative-systems-designer','question','gameplay-designer'],
  ['narrative-systems-designer','stakes','gameplay-designer'],
  ...['animator','screenwriter','editor'].flatMap(role=>[
    ['gameplay-designer','left',role],['gameplay-designer','right',role]
  ]),
  ['animator','read','screenwriter'],['film-director','shift','editor']
];
