export const earlierOnline={
  'mmorpg-specialist':'Describe a shared event and what late arrivals should see.',
  'multiplayer-engineer':'Map authority, prediction and correction for the final interaction.',
  'online-services-engineer':'Handle joining, disconnecting and restoring a session.',
  'database-engineer':'Define a durable event identity, commit boundary and safe retry.',
  'test-engineer':'Specify an observable check for duplicates and divergent state.'
};
export const partyShapes={
  'mmorpg-specialist':'partyArrival','multiplayer-engineer':'partySharing',
  'online-services-engineer':'partyResume','database-engineer':'partyRecord','test-engineer':'partyFocus'
};
export const settings={
  size:['Heroes',[2,3,4]],stock:['Starting supplies',[0,1,2]],
  share:['Trading',['Meet','Anywhere']],tie:['Tie goes to',['Finder','P1']],
  hold:['Keep seat · seconds',[18,30,45]],feed:['Recent moves',[8,4,12]],
  probe:['Rehearsal',['Rewards','Trade','Ballot']]
};
export const defaults=()=>Object.fromEntries(Object.entries(settings).map(([key,[,options]])=>[key,options[0]]));
export function readRules(data){
  if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).length!==Object.keys(settings).length)
    throw new Error('Choose all seven party rules.');
  return Object.fromEntries(Object.entries(settings).map(([key,[label,choices]])=>{
    if(!Object.hasOwn(data,key)||!choices.includes(data[key]))throw new Error('Check the party rule for '+label+'.');
    return [key,data[key]];
  }));
}
function option(key,guide){
  const [title,options]=settings[key],values=options.map(String);
  return [key,title,Math.max(...values.map(v=>v.length)),guide+' Pick '+values.join(', ')+'.',values];
}
export const partyForms={
  partyArrival:[
    option('size','Number of characters at the table. Everyone must vote.'),
    option('stock','Units per character at the start. Each player can carry 12.'),
    ['arrival','Late arrival',158,'What should a late player notice when one person already recovered the shared relic?']
  ],
  partySharing:[
    option('share','Meet requires two heroes at the same place. Anywhere allows a one-unit gift from any distance.'),
    option('tie','The relic finder or the first seat decides a split ballot.'),
    ['resolve','Conflict',158,'Compare the authoritative outcome to a local prediction after a simultaneous claim.']
  ],
  partyResume:[
    option('hold','After this many seconds without a heartbeat, another player can take the same seat.'),
    ['resume','Resume',164,'Give a reconnect cue and a check against losing inventory after a disconnect.']
  ],
  partyRecord:[
    option('feed','Visible move receipts in the journal. All accepted moves remain stored.'),
    ['record','Event identity',145,'Identify one move by room and request. Include seat and expected move number.'],
    ['write','Safe retry',166,'Define a commit boundary and a way to tell a retry from a new choice.']
  ],
  partyFocus:[
    option('probe','Rehearse a reward retry, a transfer or a split ballot.'),
    ['observe','Check both windows',158,'Name two values that must agree in both windows and after reopening.']
  ]
};
export function partySetting(shape,key,value){
  if(!Object.hasOwn(settings,key)||!Object.hasOwn(partyForms,shape)||!partyForms[shape].some(row=>row[0]===key))return null;
  const typed=settings[key][1].find(choice=>String(choice)===value);
  return typed===undefined?null:{control:key,value:typed};
}
export const partyContract={forms:partyForms,shapes:partyShapes,setting:partySetting};
