import {StudioError} from '../studio-fields.mjs';
import {renderGlb} from '../cast/glb-worker.mjs';
import {roles,costume,outfit} from './costume.mjs';
import {replies,moods} from './replies.mjs';
import {stereoGaps} from '../figure/stage-voice.mjs';
import {faceTarget} from '../figure/stage-acting.mjs';
import {pack} from './track.mjs';
import {scenery} from '../levels/scenery.mjs';

// Only the four built-in costumes can live beyond a request. A real cast
// is resolved afresh and generated one at a time inside this export.
const defaults=new Map();
let exporting=false;
async function models(art,assets){
  const privateCast=roles.some(role=>art?.[role]);
  if(privateCast&&exporting)throw new StudioError('Another quest cast is exporting. Try again shortly.',409);
  if(privateCast)exporting=true;
  try{
    const made=new Map();
    for(const role of roles){
      const figure=outfit(costume(role,art));
      const facialRig=role==='keeper'||role==='ally';
      const cache=art?.[role]?made:defaults;
      const key=art?.[role]?JSON.stringify([figure,facialRig]):role;
      if(!cache.has(key)){
        const render=renderGlb({figure,game:true,facialRig});
        cache.set(key,render);
        render.catch(()=>cache.delete(key));
      }
      assets['godot/'+role+'.glb']=await cache.get(key);
    }
  }finally{if(privateCast)exporting=false;}
}

export async function questFiles(take){
  const assets={'godot/Scenery.glb':scenery(take).bytes};
  const profile={
    quest:pack(take.data),cast:roles,
    defaultFaces:Object.fromEntries(Object.entries(replies).map(([cue,row])=>[cue,row[3]])),
    expressions:Object.fromEntries(Object.keys(moods).map(key=>[key,key==='still'?[0,0,0]:faceTarget(key)]))
  };
  // Save the 24 fps speech curves once per recording, even if an actor uses
  // it for several moments. Only a game with spoken replies needs this.
  for(const {event,clip} of take.sounds?.actions??[]){
    if(!event.startsWith('say-'))continue;
    const file='cue-'+(clip+1)+'.wav';
    profile.speech??={};
    if(profile.speech[file])continue;
    const motion=take.sounds.lips?.[clip];
    if(motion){
      profile.speech[file]=motion.opening;
      profile.widths??={};
      profile.widths[file]=motion.width??[];
      continue;
    }
    const bytes=Buffer.from(take.sounds.clips[clip],'base64');
    profile.speech[file]=stereoGaps(new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength));
  }
  await models(take.art,assets);
  return {
    path:new URL('./kit/',import.meta.url),
    profile,
    files:['README.md','project.godot','Quest.tscn','Quest.gd','Hud.gd','Rules.gd','Portrait.gd'],
    assets
  };
}
