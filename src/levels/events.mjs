// Public vocabulary only. No map contents, input coordinates, character
// names or Studio identifiers are sent to the movie player.
const clear=['won','Exit reached'];
const meeting=[
  ['meet','First greeting'],['refuse','Decline a request for a secret'],
  ['interrupt','Conversation interrupted'],['offline','Switch to the offline reply']
];
const promise=[...meeting,['promise','Make the promise'],['return','Hear the changed reply'],['forget','Clear the promise']];
const landscape=[
  ['takeoff','First takeoff'],['landing','First landing'],['lens','First lens change'],
  ['stop-1','Reach the first stop'],['stop-2','Reach the second stop'],['stop-3','Complete the route']
];
export const levelEvents={
  landscape,
  walkvisit:[...landscape,...meeting],
  walkpromise:[...landscape,...promise],
  walkerrand:[...landscape,...promise,['kept','Reach the last required beacon']],
  visit:meeting,
  promise,
  errand:[...promise,['kept','Reach the last required beacon']],
  scroll:[
    ['star','Collect the first star'],['checkpoint','Reach a new checkpoint'],
    ['retry','Return after a fall'],clear
  ],
  stealth:[
    ['key','Pick up the first key since starting or losing the keys'],
    ['alert','First patrol alert'],['caught','Caught and returned to safety'],
    ['checkpoint','Reach a new checkpoint'],clear
  ],
  shooter:[
    ['pulse','Fire the first pulse'],['light','Light the first beacon'],
    ['ready','All beacons lit'],clear
  ],
  quest:[
    ['envoy','Choose the recruitment role'],['maker','Choose the crafting role'],['accept','Accept the offer'],['decline','Decline the offer'],
    ['craft','Craft the tool'],['recruit','Recruit the companion'],
    ['unlock','Open with the tool'],['guide','Open with the companion'],
    ['first','Choose the first outcome'],['second','Choose the second outcome'],
    ['claim','Collect the reward'],['leave','Cross the pass']
  ],
  voxel:[
    ['light-1','Reach light 1'],['light-2','Reach light 2'],['light-3','Reach light 3'],clear
  ],
  life:[
    ['morning','First hour complete'],['made','Produce the first item'],
    ['met','Meet at the table'],['missed','Miss an appointment'],['evening','Finish the day']
  ]
};

export function levelFootage(genre){
  return Object.hasOwn(levelEvents,genre)?levelEvents[genre]:null;
}
