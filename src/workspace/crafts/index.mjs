import {direction} from './direction.mjs';
import {play,story} from './play.mjs';
import {art,technical,environment} from './art.mjs';
import {cinematics,sound,interaction,acting} from './performance.mjs';
import {engineering,engines} from './engineering.mjs';
import {quality,release,platforms,marketing} from './distribution.mjs';

import {finishing} from './finish.mjs';
import {genres} from './genres.mjs';
import {styles} from './styles.mjs';

const contracts=new Map();
for(const group of [direction,play,story,art,technical,environment,cinematics,sound,interaction,acting,finishing,genres,styles,
  engineering,engines,quality,release,platforms,marketing]){
  for(const [id,fields] of Object.entries(group)){
    if(contracts.has(id))throw new Error('Duplicate specialist delivery '+id);
    // Keep six complete drafts within the council's comparison budget.
    contracts.set(id,fields.map(([key,label,guide,choices],i)=>[key,label,[340,238,185][i],guide,...(choices?[choices]:[])]));
  }
}

export function craftId(role){
  return contracts.has(role)?'craft-'+role:null;
}
export const craftFields=Object.fromEntries([...contracts].map(([id,fields])=>[craftId(id),fields]));
export function specialty(role){
  return contracts.get(role);
}
