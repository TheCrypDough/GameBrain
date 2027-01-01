import {standalone} from './portable.mjs';
import {readFile} from 'node:fs/promises';
import {streamLibraryZip} from '../library-zip.mjs';
import {actorGameContent} from './game-page.mjs';
import {movement,islands,targets,lane,edges,radius} from './game-motion.mjs';
import {portableColor} from '../look/player-color.mjs';
import {publicStyle} from './stage-style.mjs';
import {readFigure} from './recipe.mjs';

const source=async file=>(await readFile(new URL(file,import.meta.url),'utf8')).replace(/\r\n?/gu,'\n');

export function actorPlayer(figure,gesture=null,style=null){
  const safe={...readFigure(figure),name:'Player'};
  return standalone('movement',escape=>actorGameContent({take:{data:safe},portable:true,gesture,style:style?publicStyle(style):null},escape));
}

export function movementProfile(figure,gesture=null,style=null){
  const {motion,...data}=readFigure(figure);
  return {format:'gamebrain.movement.v1',model:'Player.glb',axis:'+Z',units:'metres',fps:24,
    startRunning:motion==='run',clips:movement(data,gesture),airborne:[.325,.655],
    ...(style&&{levelColors:portableColor(style),poseStep:style.step}),
    course:{edges,islands,radius,targets,lane}};
}

export async function actorKit(figure,model,gesture=null,style=null){
  const files={
    'index.html':await actorPlayer(figure,gesture,style),
    'godot/Player.glb':model,
    'godot/movement.json':JSON.stringify(movementProfile(figure,gesture,style),null,2)+'\n'
  };
  for(const name of ['project.godot','Controller.gd','Range.gd','Range.tscn'])files['godot/'+name]=await source('kit/'+name);
  files['README.md']=await source('kit/README.md');
  if(gesture)files['README.md']+='\nThe E key performs the captured upper-body gesture. Press it again to return to idle. The controller keeps the internal action name `greet`. The original motion video, capture mannequin and project identifiers are omitted.\n';
  if(style){
    for(const file of ['LevelColors.gd','LevelColors.gdshader'])files['godot/'+file]=await source('../levels/kit/'+file);
    files['README.md']+='\n## Art direction\n\nUse Original light in the browser or press G in Godot to compare. The browser uses the Film stage finish. Godot applies its own display pass for palette, light, contrast, saturation, warmth and cel shading. The six clips are ungraded. Both players can hold poses without slowing input or collision. Edit levelColors or poseStep in movement.json to tune the Godot preview.\n';
  }
  return files;
}
export async function downloadActorKit(response,take,model,recheck,gesture=null,style=null){
  const documents=await actorKit(take.data,model,gesture,style);
  return streamLibraryZip(response,null,{filename:'GameBrain-movement.zip',documents,files:[],timestamp:take.created_at,recheck});
}
