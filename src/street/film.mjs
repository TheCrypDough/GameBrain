import {createHash} from 'node:crypto';
import {street,shots} from './plan.mjs';

export function streetFilm(take){
  const {time,pack,seed,first,middle,last,rise,width}=street(take.config);
  return {version:1,frames:288,fps:24,shots,branch:'market',
    config:{time,pack,seed,first,middle,last,rise,width}};
}
export const streetStamp=plan=>createHash('sha256').update(JSON.stringify(plan)).digest('hex');
