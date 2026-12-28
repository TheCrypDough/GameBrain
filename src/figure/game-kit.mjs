import {standalone} from './portable.mjs';
import {readFile} from 'node:fs/promises';
import {streamLibraryZip} from '../library-zip.mjs';
import {actorGameContent} from './game-page.mjs';
import {movement,islands,targets,lane,edges,radius} from './game-motion.mjs';
import {readFigure} from './recipe.mjs';

const source=async file=>(await readFile(new URL(file,import.meta.url),'utf8')).replace(/\r\n?/gu,'\n');

export function actorPlayer(figure){
  const safe={...readFigure(figure),name:'Player'};
  return standalone('movement',escape=>actorGameContent({take:{data:safe},portable:true},escape));
}

export function movementProfile(figure){
  const {motion,...data}=readFigure(figure);
  return {format:'gamebrain.movement.v1',model:'Player.glb',axis:'+Z',units:'metres',fps:24,
    startRunning:motion==='run',clips:movement(data),airborne:[.325,.655],
    course:{edges,islands,radius,targets,lane}};
}

export async function actorKit(figure,model){
  const files={
    'index.html':await actorPlayer(figure),
    'godot/Player.glb':model,
    'godot/movement.json':JSON.stringify(movementProfile(figure),null,2)+'\n'
  };
  for(const name of ['project.godot','Controller.gd','Range.gd','Range.tscn'])files['godot/'+name]=await source('kit/'+name);
  files['README.md']=await source('kit/README.md');
  return files;
}
export async function downloadActorKit(response,take,model,recheck){
  const documents=await actorKit(take.data,model);
  return streamLibraryZip(response,null,{filename:'GameBrain-movement.zip',documents,files:[],timestamp:take.created_at,recheck});
}
