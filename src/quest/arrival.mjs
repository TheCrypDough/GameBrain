// Resolve a single event after a legal travel turn. No extra counters in
// the save. Visiting early never consumes the shot for a later decision.
export function arrival(data,m){
  switch(m.here){
    case 0:return m.end&&!m.paid?'arrive-town':null;
    case 1:return m.visits[1]===1?'arrive-mine':null;
    case 2:return m.visits[2]===1?'arrive-shop':null;
    case 3:return m.visits[3]===1?'arrive-camp':null;
    case 4:return !m.route&&(m.friend||m.key)?'arrive-vault':null;
    case 5:return m.route&&!m.end?'arrive-tower':null;
    case 6:return m.paid&&m.xp>=data.gateXP?'arrive-gate':null;
    default:return null;
  }
}

// Only generic guidance goes to the editing and playability specialists.
// No player movement history, project labels or dialogue goes with it.
export const arrivalNotes={
  'arrive-mine':['First visit to the supply site','The player can gather supplies. Show how to find that action without assuming the material name.'],
  'arrive-shop':['First visit to the workshop','The player may need supplies to craft. Keep both the cost and a way out clear.'],
  'arrive-camp':['First visit to the ally camp','The player can try to recruit a companion. Make the terms legible without promising success.'],
  'arrive-vault':['Reach the relic site ready to recover it','A tool or a companion gives access. Do not imply that both actions are available.'],
  'arrive-tower':['Arrive with the relic before the decision','The next action belongs to the player. Keep the clue legible after watching or skipping without favoring an outcome.'],
  'arrive-town':['Come home after the decision before collecting the reward','A consequence has taken effect. Help the player notice the change and find the reward.'],
  'arrive-gate':['Reach the exit ready to leave','The reward and experience requirement are satisfied. Crossing the pass is still a separate action.']
};
