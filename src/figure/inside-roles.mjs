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
    ['left','Left ending',144,'An immediate consequence of the left action. Example tone: Your crew sails away while the lighthouse is still dark.'],
    ['right','Right ending',144,'A different consequence of the right action. Never give directions to the director.']
  ]],
  ['editor','insideShots','Assign an available shot to each ending or end on the reaction.',[
    ['left','Left cut',8,'One available shot number from the brief, or End here.',cuts],
    ['right','Right cut',8,'One available shot number from the brief, or End here.',cuts],
    ['match','Match',160,'How would the next shot read after the gesture? Use the supplied shot list only.']
  ]]
];
export const insideForms=Object.fromEntries(seats.map(([,shape,,fields])=>[shape,fields]));
export const insideJobs=seats.map(([role,,work])=>[role,work]);
export const insideShapes=Object.fromEntries(seats.map(([role,shape])=>[role,shape]));
export const insideLinks=[
  ['film-director','shift','narrative-systems-designer'],
  ['narrative-systems-designer','question','gameplay-designer'],
  ['narrative-systems-designer','stakes','gameplay-designer'],
  ...['animator','screenwriter','editor'].flatMap(role=>[
    ['gameplay-designer','left',role],['gameplay-designer','right',role]
  ]),
  ['animator','read','screenwriter'],['film-director','shift','editor']
];
