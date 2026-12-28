import {directTeam} from '../figure/crew-client.mjs';
import {flatLook,describeSetting} from './palette-roles.mjs';
import {techniques} from './profiles.mjs';

// Keep settings independent. Selecting one suggestion must not trigger
// the preset reset that would overwrite an artist's hand-tuned colors.
export function tryDirection(root,get,look,refresh){
  const data=flatLook(look);
  const read=node=>JSON.parse(node.dataset.art);
  let origin,team,workflow,offers;
  let saved=new Set();
  const available=item=>item.control!=='primary'||look.mix===0||item.value!==look.accent;
  function install(){
    const scope=get('artist-choices');
    const info=read(get('art'));
    ({offers,workflow}=info);
    team=directTeam({root,scope,data,offers,saved:[],usable:available,
      blockedReason:'need a different accent',describe:describeSetting,refresh(){
        const {primary,world,ramp,...grade}=data;
        if(look.name===techniques[look.primary].name)look.name=techniques[primary].name;
        Object.assign(look,{primary,world,grade,palette:ramp.split(' ')});
        refresh();
      }});
    if(info.from&&offers.length)get('ac-team').open=true;
  }
  function show(){
    get('collision').hidden=!offers.some(row=>!available(row));
    get('artist-choices').hidden=!offers.length&&!team.selected().length;
  }
  install();
  return {
    restore(record){
      origin=record?.team?.workflow;
      const credits=record?.team?.credits??[];
      saved=new Set(credits.map(item=>item.token));
      Object.assign(data,flatLook(look));
      team.restore(credits);
      show();
    },
    edited(){
      const next=flatLook(look);
      team.protect(Object.keys(next).filter(key=>next[key]!==data[key]));
      Object.assign(data,next);
      team.changed();
      show();
    },
    // Only swap the reply list. Leave this tab's unsaved look and image alone.
    bring(node,id){
      const incoming=read(node);
      if(incoming.workflow!==id)throw new Error('Open the art workflow again.');
      if(!incoming.offers.length)return false;
      const {credits,protectedKeys}=team.snapshot();
      const tokens=new Set(incoming.offers.map(row=>row.token));
      if(credits.some(row=>!saved.has(row.token)&&!tokens.has(row.token))){
        throw new Error('Save a version to keep your current credits before changing teams.');
      }
      get('art').replaceWith(document.importNode(node,true));
      install();
      team.restore(credits,protectedKeys);
      show();
      return true;
    },
    choices(){
      const sources=team.selected();
      return sources.length?{workflow:workflow??origin,sources}:null;
    }
  };
}
