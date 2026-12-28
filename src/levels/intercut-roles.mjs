// Each person weighs the same two moments from a different discipline.
// A recommendation can keep the game uninterrupted at both moments.
const roles=[
  ['gameplay-designer','cutAction','action','Player intention','Name the action to protect and its visible result.'],
  ['cutaway-and-sequence-planner','cutInsert','reveal','Reveal','Describe the new information this insert would reveal or spoil.'],
  ['editor','cutTiming','cut','Cut point','Match the last image of play to the opening of the scene without inventing footage.'],
  ['narrative-continuity-specialist','cutContinuity','memory','Continuity','Name a fact the player must still understand if they skip.'],
  ['playable-film-assembly-specialist','cutReturn','rejoin','Return to play','Give one exact recovery state and the first valid action.'],
  ['playability-specialist','cutChallenge','risk','Risk','Challenge the proposed interruption. Describe how it could cost a first-time player a turn.']
];
export const intercutJobs=roles.map(([id,,,,work])=>[id,work]);
export const intercutShapes=Object.fromEntries(roles.map(([id,shape])=>[id,shape]));
export const intercutForms=Object.fromEntries(roles.map(([,shape,key,title,work])=>[shape,[
  ['moment','When to cut',7,'Choose A or B as defined by the brief. Choose Neither to keep playing through both moments.',['A','B','Neither']],
  ['reason','Why',186,'Compare these two moments for your discipline. Explain the effect of your choice.'],
  [key,title,190,work]
]]));
export const intercutPasses=[
  ['gameplay-designer','action','cutaway-and-sequence-planner'],
  ['cutaway-and-sequence-planner','reveal','editor'],
  ['editor','cut','narrative-continuity-specialist'],
  ['gameplay-designer','action','playable-film-assembly-specialist'],
  ['narrative-continuity-specialist','memory','playable-film-assembly-specialist'],
  ['editor','moment','playability-specialist'],
  ['playable-film-assembly-specialist','rejoin','playability-specialist']
];
