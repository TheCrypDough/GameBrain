import {levelKind} from '../levels/kinds.mjs';
import {challenge,fieldsFor} from '../rule-lab/starter.mjs';

// Individually valid proposals can interfere. Ask the real game
// before offering a pair or rebuilding it in the player or editor.
export function compatiblePlay({kind,genre,game,data}){
  if(kind==='level'){
    const level=levelKind(genre);
    return !level.problem(level.layout(level.readLevel(data)));
  }
  if(kind==='rules'){
    try{challenge(genre,game.settings);}
    catch{return false;}
  }
  return true;
}

// The same option goes to the first player, offline file and editor.
// Keep a single rule different. Build every choice from the pitch again.
const exercises={
  scroll:{
    route:'Walk to the first gap. Can you see where to land before taking off?',
    rise:'Make the same jump from the same tile. Which height makes the landing easier to read?',
    edge:'Press jump just after stepping off. Does the extra time feel forgiving?',
    flags:'Miss a jump. How much of the route do you want to repeat?'
  },
  stealth:{
    guards:'Try the route twice. Is there still a safe opening?',
    range:'Stop outside the cone. Can you see a place to wait before crossing?',
    noise:'Approach from cover. When do your footsteps give you away?',
    exposure:'Step into view for a moment. How much time do you need to get back?'
  },
  shooter:{
    fov:'Face the same doorway. Can you see the side targets without turning?',
    motion:'Try to follow one beacon. Does it move far enough to reward tracking?',
    recharge:'Miss once on purpose. Does the wait give you time to line up again?',
    reticle:'Aim at a small target. Does the sight cover what you need to see?'
  },
  life:{
    hour:'Follow one character through the morning. What do they miss to attend?',
    priority:'Send both characters to the same room. Can you explain who gets in?',
    outage:'Which routine changes when a room is unavailable?',
    retry:'Miss the meeting. Is there time to arrange another one before the day ends?'
  },
  quest:{
    cost:'Count the trips to the mine before you can craft the item.',
    favor:'Try recruiting before crafting. What do you need to give up?',
    memory:'Return to town after the choice. Can you tell which side you helped?',
    gateXP:'Check the exit after your first reward. Is the reason for the gate clear?'
  },
  voxel:{
    biome:'Can you follow the same landmarks through the new colors?',
    canopy:'Find the first light. Does the cover hide the route?',
    horizon:'Turn back at the second light. How far ahead do you need to see?'
  }
};

export function levelVariations({genre,data}){
  const kind=levelKind(genre);
  const rows=[];
  for(const [field,check] of Object.entries(exercises[genre])){
    const [group,values]=kind.options[field];
    for(const [i,value] of values.entries()){
      if(value===data[field]||value==='Empty')continue;
      const test=kind.readLevel({...data,[field]:value});
      // Voxel options here affect appearance and draw distance. Building
      // a full island per swatch would make the first screen do needless work.
      if(genre!=='voxel'&&kind.problem(kind.layout(test)))continue;
      const title=typeof value==='number'?group.split(' · ')[0]+' · '+value:value;
      rows.push({key:genre+field.toLowerCase()+'-'+i,part:'data',patch:{[field]:value},group,title,check,
        field,summary:group+' · '+data[field]+' → '+value});
    }
  }
  return rows;
}

const tests={
  puzzle:{
    target:[n=>[...new Set(['1'.padEnd(n,'0'),'1'.padStart(n,'0'),('10'.repeat(n)).slice(0,n)])],
      'Which switch affects the first light you need to change? Try undoing that press.']
  },
  tactics:{
    budget:[[2,3,5],'Preview each exit. How many steps would it cost to reach safety?'],
    warning:[['A2','C1','C2'],'Preview both exits. Which destination, if any, would end the turn in danger?']
  },
  squad:{
    lanes:[[1,2,3],'Give one recall order. How many units reach the crossing first?'],
    delay:[[0,1,3],'Recall when the count reaches the target. How soon can the rest of the squad cross?']
  },
  survival:{
    stock:[[3,4,5,7],'Buy an item, then try the same route without it. Can you get home both ways?'],
    price:[[1,2,3],'How much can you spend and still pay for the last leg?']
  },
  runmap:{
    rooms:[[4,7,10,12],'Count the rooms between finding the key and using it. Does the wait feel right?'],
    seed:[[17,92,284],'Try a new layout. Which comes first, the key or the optional pickup?']
  },
  racing:{
    gates:[[2,4,7,10],'Finish a lap. Do you want another turn or a longer race?']
  }
};

export function ruleVariations({genre,game}){
  const rows=[];
  for(const [field,[list,check]] of Object.entries(tests[genre])){
    const group=fieldsFor(genre).find(f=>f.name===field).label;
    const values=typeof list==='function'?list(game.settings.initial.length):list;
    for(const [i,value] of values.entries()){
      const before=game.settings[field];
      if(before===value||field==='lanes'&&value>game.settings.units)continue;
      const verified=challenge(genre,{...game.settings,[field]:value});
      rows.push({key:genre+field+'-'+i,part:'game',patch:{settings:verified.game.settings},group,title:group+' · '+value,check,
        field,summary:group+' · '+before+' → '+value});
    }
  }
  return rows;
}
