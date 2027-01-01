import {interactivePicture} from '../workspace/screen.mjs';
import {choiceObjects} from './set-direction.mjs';
import {actionFor,maxDressing,prop,responses} from './stage-dressing.mjs';
import {footprint,walkMap,withChoices} from './stage-floor.mjs';

// Propose a missing object in a clear space. Existing scenery stays on its
// marks. Test each side with both cast members before keeping a suggestion.
function place(items,kind,side){
  const bases=items.filter(item=>item.kind!=='rug'&&item.y<120).map(footprint);
  const box=footprint(prop(kind));
  const radius=Math.hypot(box.hx,box.hz);
  for(const [offset,z] of [[180,-110],[235,-135],[150,-165],[255,-50],[210,55],[145,-100],[270,105]]){
    const x=side*offset;
    if(bases.every(b=>b.distance(x/100,z/100)>radius+.05))
      return prop(kind,x,z,'oak',-side*14);
  }
}

function requestedObjects(items,pair,gap,wanted){
  const existing=withChoices(items,pair,gap,wanted);
  if(existing)return existing;
  for(const direction of [1,-1]){
    const trial=[...items];
    for(const [i,kind] of wanted.entries()){
      const side=i?-direction:direction;
      if(trial.some(obj=>obj.kind===kind&&side*obj.x>10))continue;
      // Don't duplicate or move a requested object already on the other side.
      if(wanted[0]!==wanted[1]&&trial.some(obj=>obj.kind===kind))break;
      if(trial.length>=maxDressing)break;
      const item=place(trial,kind,side);
      if(!item)break;
      trial.push(item);
    }
    const result=withChoices(trial,pair,gap,wanted);
    if(result)return result;
  }
}

// Only an explicit playable film can acquire suggested choices. Ordinary
// films can still use Suggest two choices in the editor whenever they like.
export function choiceDirection(text,cues,context,room,pair,gap){
  if(room.warning||!interactivePicture.test(text))return;
  const wanted=choiceObjects(text);
  if(!wanted&&!room.items.length)return;
  const missing={label:'Choose both destinations in Film stage'};
  if(wanted&&[...cues.edits,...(context?.edits??[])].some(change=>!change.add&&wanted.includes(change.kind)))return missing;
  const items=wanted?requestedObjects(room.items,pair,gap,wanted):withChoices(room.items,pair,gap);
  if(!items)return missing;
  // A player shouldn't walk through the bench on the way to the door.
  // If the set is too crowded, leave the marks for the creator to place.
  const floor=items.map(item=>item.role||item.kind==='rug'||item.y>90?item:{...item,role:'block'});
  try{
    walkMap(floor,pair,gap);
    if(pair)walkMap(floor,true,gap,'b');
  }catch{return missing;}
  const names=['left','right'].map(role=>actionFor[items.find(item=>item.role===role).kind]);
  const reactive=floor.map(item=>item.role&&item.role!=='block'&&Object.hasOwn(responses,item.kind)?
    {...item,response:'detail'}:item);
  return {items:reactive,label:'Suggested choices · '+names.join(' or ')};
}
