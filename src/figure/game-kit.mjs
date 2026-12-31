import {standalone} from './portable.mjs';
import {readFile} from 'node:fs/promises';
import {streamLibraryZip} from '../library-zip.mjs';
import {actorGameContent} from './game-page.mjs';
import {movement,islands,targets,lane,edges,radius} from './game-motion.mjs';
import {readFigure} from './recipe.mjs';

const source=async file=>(await readFile(new URL(file,import.meta.url),'utf8')).replace(/\r\n?/gu,'\n');

export function actorPlayer(figure,gesture=null){
  const safe={...readFigure(figure),name:'Player'};
  return standalone('movement',escape=>actorGameContent({take:{data:safe},portable:true,gesture},escape));
}

export function movementProfile(figure,gesture=null){
  const {motion,...data}=readFigure(figure);
  return {format:'gamebrain.movement.v1',model:'Player.glb',axis:'+Z',units:'metres',fps:24,
    startRunning:motion==='run',clips:movement(data,gesture),airborne:[.325,.655],
    course:{edges,islands,radius,targets,lane}};
}

export async function actorKit(figure,model,gesture=null){
  const files={
    'index.html':await actorPlayer(figure,gesture),
    'godot/Player.glb':model,
    'godot/movement.json':JSON.stringify(movementProfile(figure,gesture),null,2)+'\n'
  };
  for(const name of ['project.godot','Controller.gd','Range.gd','Range.tscn'])files['godot/'+name]=await source('kit/'+name);
  files['README.md']=await source('kit/README.md');
  if(gesture)files['README.md']+='\nThe E key performs the captured upper-body gesture. Press it again to return to idle. The controller keeps the internal action name `greet`. The original motion video, capture mannequin and project identifiers are omitted.\n';
  return files;
}
export async function downloadActorKit(response,take,model,recheck,gesture=null){
  const documents=await actorKit(take.data,model,gesture);
  return streamLibraryZip(response,null,{filename:'GameBrain-movement.zip',documents,files:[],timestamp:take.created_at,recheck});
}
