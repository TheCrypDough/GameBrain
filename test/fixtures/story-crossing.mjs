import {schoolroom,postOffice} from '../../src/rooms/story-sets.mjs';
import {register,postage} from '../../src/story-lab/next-morning.mjs';
export {register,postage};

export function nextMorning({p,store,save,approve}){
  const layout=store.library.places.rooms.save(p,'design','',JSON.stringify({...schoolroom(),name:'Private school floor plan'}));
  const office=store.library.places.rooms.save(p,'design',layout.id,JSON.stringify({...postOffice(),name:'Private post office'}));
  const first=save(),left=save(register,{source:layout.id,control:'3',left:'4',right:'2',event:'none',light:'afternoon'});
  const right=save(postage,{source:office.id,control:'3',left:'2',right:'4',event:'none',light:'sunset'});
  const fields={review:approve(first),left:left.id+'.'+approve(left),right:right.id+'.'+approve(right)};
  return {first,left,right,layout,office,fields};
}
