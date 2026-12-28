import {directTeam} from '../figure/crew-client.mjs';
import {flatLook,describeSetting} from './palette-roles.mjs';
import {techniques} from './profiles.mjs';

// Keep settings independent. Selecting one suggestion must not trigger
// the preset reset that would overwrite an artist's hand-tuned colors.
export function tryDirection(root,get,look,refresh){
  const {offers,workflow,from}=JSON.parse(get('art').dataset.art);
  const scope=get('artist-choices');
  const data=flatLook(look);
  let origin;
  const available=item=>item.control!=='primary'||look.mix===0||item.value!==look.accent;
  const team=directTeam({root,scope,data,offers,saved:[],usable:available,
    blockedReason:'need a different accent',describe:describeSetting,refresh(){
      const {primary,world,ramp,...grade}=data;
      // A title typed by the creator is independent of an artist's style.
      if(look.name===techniques[look.primary].name)look.name=techniques[primary].name;
      Object.assign(look,{primary,world,grade,palette:ramp.split(' ')});
      refresh();
    }});
  function show(){
    get('collision').hidden=!offers.some(row=>!available(row));
    scope.hidden=!offers.length&&!team.selected().length;
  }
  if(from&&offers.length)get('ac-team').open=true;
  return {
    restore(record){
      origin=record?.team?.workflow;
      Object.assign(data,flatLook(look));
      team.restore(record?.team?.credits??[]);
      show();
    },
    edited(){
      Object.assign(data,flatLook(look));
      team.changed();
      show();
    },
    choices(){
      const sources=team.selected();
      return sources.length?{workflow:workflow??origin,sources}:null;
    }
  };
}
