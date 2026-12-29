// These fields also provide the inputs for the next teammate.
export const genres={
  'real-time-strategy-specialist':[
    ['order','Command','Define the selected group, destination and immediate order indicator.'],
    ['formation','Arrival slots','Give positions at a bottleneck. Account for stragglers and occupied slots.'],
    ['rally','Redirect','Show what changes on a new order and how a blocked unit rejoins.']
  ],
  'turn-based-tactics-specialist':[
    ['turn','Turn rules','Describe movement points, adjacency and the exact action that ends a turn.'],
    ['preview','Two routes','Compare the costs and risks of two legal positions. Mark blocked tiles.'],
    ['intent','Opponent intent','Give the warning and the response after a legal move or a wait.']
  ],
  'puzzle-designer':[
    ['rule','Discovery','Define the visible start, one rule and the target state.'],
    ['solution','Solution trace','List legal moves and the resulting states. Label unproved shortcuts.'],
    ['hint','Hint and recovery','Choose a mistake, an undo or reset and a clue that does not reveal the answer.']
  ],
  'survival-game-specialist':[
    ['clock','Pressure clock','State the fictional resource, starting value, loss event and warning.'],
    ['trade','Route ledger','Compare two uses of the same supply. Show the balance on return.'],
    ['rescue','Recovery','Give the lowest viable stock and an action that gets a stranded player moving again.']
  ],
  'roguelike-specialist':[
    ['seed','Run identity','Define the seed, generator version and state to retain on resume.'],
    ['path','Route guarantee','Describe the valid route, optional risk and fallback for an impossible draw.'],
    ['reset','After defeat','Separate items lost on defeat from durable unlocks. Name the next choice each affects.']
  ],
  'racing-game-specialist':[
    ['line','Driving line','Choose one corner and give visible entry, turn and exit markers.'],
    ['feel','Handling pass','Compare two approaches from the same starting conditions. Change one variable.'],
    ['gates','Lap and recovery','Define checkpoint order, reverse crossing and safe reset with timer behavior.']
  ]
};
