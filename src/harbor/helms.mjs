import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';

// Transient control only. A reboot leaves both skiffs available at their
// last recorded positions. A session never gains control from the room URL.
export function createHelms(clock=Date.now,labels={}){
  const seats=new Map();
  const key=(id,helm)=>id+'/'+helm;
  const valid=(lease,session,token)=>lease&&lease.session===session&&lease.token===token;
  function prune(){
    const now=clock();
    for(const [id,lease] of seats)if(lease.until<=now)seats.delete(id);
  }
  function update(id,helm,session,token,hold){
    seats.set(key(id,helm),{session,token,hold,until:clock()+hold});
    return token;
  }
  return {
    take(id,helm,session,hold=18000){
      prune();
      if(seats.has(key(id,helm)))throw new StudioError(labels.occupied??'This boat already has a skipper. Choose the other one or watch.',409);
      if(seats.size>=80)throw new StudioError(labels.limit??'Too many active boats. Leave another helm first.',429);
      return update(id,helm,session,randomUUID(),hold);
    },
    check(id,helm,session,token){
      prune();
      if(!valid(seats.get(key(id,helm)),session,token))throw new StudioError(labels.expired??'Choose an available boat to resume.',409);
      return update(id,helm,session,token,seats.get(key(id,helm)).hold);
    },
    release(id,helm,session,token){
      const name=key(id,helm);
      return Boolean(valid(seats.get(name),session,token)&&seats.delete(name));
    },
    occupied(id,count=2){
      prune();
      return Array.from({length:count},(_,helm)=>seats.has(key(id,helm)));
    }
  };
}
