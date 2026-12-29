import {puzzle,tactics} from './boards.mjs';
import {racing,runmap,squad,survival} from './journeys.mjs';

const number=(name,label,value,min,max)=>({name,label,value,min,max});
const words=(name,label,value,length,hint='',caseSensitive=false)=>({name,label,value,length,hint,caseSensitive});
export const studies={
  puzzle:{title:'Switch puzzle',action:'Check the switches',check:puzzle,
    help:'Flip a group of lights with each press. Can you match the goal? A switch flips the same lights every time.',
    fields:[
      words('initial','Start','000',12),
      words('target','Goal','111',12,'1 is on. 0 is off. Use 2–12 lights.'),
      words('wiring','Switch patterns','110 011 001',155,'One group per switch. A 1 marks a light to flip. Separate groups with a space.'),
      words('attempt','Try a sequence','',95,'Type switch letters or press them on the board.')
    ]},
  tactics:{title:'Movement & danger',action:'Compare routes',check:tactics,
    help:'Take one step at a time, without diagonals. The danger arrives when your turn ends.',
    fields:[
      number('width','Columns',3,2,8),number('height','Rows',3,2,8),
      words('start','Start cell','A1',2),number('budget','Move points',3,1,16),
      words('route','First move','C1',2),words('other','Other move','C2',2),
      words('warning','Danger at turn end','C1',2),
      words('blocked','Blocked cells','B2',120,'Click a free tile to block it, or enter cells separated by spaces.')
    ]},
  squad:{title:'Squad orders',action:'Trace the recall',check:squad,
    help:'Send units through a gate in order. Recall one unit while the others keep moving.',
    fields:[
      number('units','Units',5,2,12),number('lanes','Open lanes',2,1,4),
      number('recall','Recall unit',4,1,12),number('crossed','Already across',2,0,11),number('delay','Gate closure in ticks',1,0,24)
    ]},
  survival:{title:'Supplies & spending',action:'Compare the trip',check:survival,
    help:'Decide whether a purchase leaves enough stock to return. You can reach home with no supplies left.',
    fields:[
      number('stock','Starting units',4,0,99),
      words('costs','Cost of each leg','1 1 1',47,'Separate up to 12 costs with spaces. A negative cost adds a pickup.'),
      number('price','Optional purchase',2,1,99),number('stop','Legs before purchase',0,0,11)
    ]},
  runmap:{title:'Run & restart',action:'Trace a run',check:runmap,
    help:'A seed is a number that recreates a layout. Follow a key to its gate, then compare a mid-run resume with starting over.',
    fields:[
      number('seed','Map seed',284,1,999999),number('rooms','Rooms',7,4,12),
      words('reward','Optional pickup','Lantern',18,'Lost after defeat.',true),
      words('keeps','Permanent reward','Route badge',18,'Earned by opening the lock.',true)
    ]},
  racing:{title:'Checkpoint order',action:'Check the lap',check:racing,
    help:'Cross the gates in alphabetical order. Every reset returns you to the approach to the first unclaimed gate.',
    fields:[
      number('gates','Gates in a lap',3,2,10),
      words('events','Crossings','A C -C R',71,'Enter gates in order of arrival. Use −C for reverse, R for reset. Try a second lap.')
    ]}
};

export function defaults(key){
  return Object.fromEntries(studies[key].fields.map(f=>[f.name,f.value]));
}

export function verify(key,data){
  if(!Object.hasOwn(studies,key)||!data||typeof data!=='object'||Array.isArray(data))throw new Error('Choose a rule set.');
  const study=studies[key],settings={};
  if(Object.keys(data).length!==study.fields.length)throw new Error('Check each setting.');
  for(const f of study.fields){
    const value=data[f.name];
    if(f.min!==undefined){
      if(!Number.isSafeInteger(value)||value<f.min||value>f.max)
        throw new Error(f.label+' needs a whole number from '+f.min+' to '+f.max+'.');
      settings[f.name]=value;
    }else{
      if(typeof value!=='string'||value.length>f.length||!value.isWellFormed()||/[\p{Cc}\p{Cf}]/u.test(value))
        throw new Error('Check the length and characters in '+f.label+'.');
      const clean=value.trim().replace(/\s+/gu,' ');
      if(f.caseSensitive){
        if(!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} '-]*$/u.test(clean))throw new Error('Give each reward a short name with letters or numbers.');
        settings[f.name]=clean;
      }else{
        if(!/^[A-Za-z0-9 +−-]*$/u.test(clean))throw new Error('Check the characters in '+f.label+'.');
        settings[f.name]=clean.replaceAll('−','-').toUpperCase();
      }
    }
  }
  if(key==='runmap'&&[settings.reward,settings.keeps,'key'].map(label=>label.toLowerCase()).some((x,i,a)=>a.indexOf(x)!==i))
    throw new Error('Give the key and both rewards distinct names.');
  return {settings,...study.check(settings)};
}
