import {workflows} from '../workflows.mjs';
import {seats} from '../sequence.mjs';
import {specialistMessageLimit} from '../../specialist-conversations.mjs';
import {story} from './story.mjs';
import {play} from './play.mjs';
import {art} from './art.mjs';
import {studio} from './studio.mjs';
import {engine,platform} from './targets.mjs';

const plans={...story,...play,...art,...studio};

// A role may move or disappear, and a creator can rewrite any assignment.
// Recommend only complete sets of inputs for the same work in a valid order.
// Never guess from field order, and never mutate an existing sequence.
export function suggestConnections(plan,order=seats(plan)){
  const stock=workflows.get(plan.key);
  if(!stock||plan.meeting)return [];
  const route=stock.group==='Engines'?engine(plan.key):
    stock.group==='Platforms'?platform(plan.key):plans[plan.key];
  if(!route)return [];
  const jobs=new Map(stock.jobs);
  const prior=new Map();
  const advice=[];
  for(const [i,seat] of order.entries()){
    const {id}=seat;
    if(!jobs.has(id)||plan.jobs[i][1]!==jobs.get(id))continue;
    if(Object.hasOwn(route,id)){
      const [why,...sources]=route[id];
      const read=sources.flatMap(([from,...keys])=>keys.map(key=>{
        const source=prior.get(from);
        const field=source?.fields.find(row=>row[0]===key);
        return field&&{from,key,label:field[1],name:source.name,max:field[2]};
      }));
      if(read.length&&read.length<=3&&read.every(Boolean)&&read.reduce((n,v)=>n+v.max,0)<=specialistMessageLimit)
        advice.push({id,name:seat.name,why,read});
    }
    prior.set(id,seat);
  }
  return advice;
}

export function suggestedPasses(advice){
  return advice.flatMap(row=>row.read.map(({from,key})=>[from,key,row.id]));
}
