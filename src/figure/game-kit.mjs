import {standalone} from './portable.mjs';
import {readFile} from 'node:fs/promises';
import {streamLibraryZip} from '../library-zip.mjs';
import {actorGameContent} from './game-page.mjs';
import {courtyard} from './garden-layout.mjs';
import {movement,islands,targets,lane,edges,radius} from './game-motion.mjs';
import {portableColor} from '../look/player-color.mjs';
import {publicStyle} from './stage-style.mjs';
import {lighting,readFigure} from './recipe.mjs';

const source=async file=>(await readFile(new URL(file,import.meta.url),'utf8')).replace(/\r\n?/gu,'\n');

export function actorPlayer(figure,gesture=null,style=null){
  const safe={...readFigure(figure),name:'Player'};
  return standalone('movement',escape=>actorGameContent({take:{data:safe},portable:true,gesture,style:style?publicStyle(style):null},escape));
}

export function movementProfile(figure,gesture=null,style=null){
  const {motion,...data}=readFigure(figure);
  const [sky,earth,ambient,sun,power,rim,edge]=lighting[data.light];
  const hex=value=>value.toString(16).padStart(6,'0');
  const lights={sky:hex(sky),earth:hex(earth),ambient,sun:hex(sun),power,rim:hex(rim),edge};
  let treatment;
  if(style){
    const {texture,step,grade:{ink,grid,glow,grain}}=style;
    treatment={levelColors:{...portableColor(style),texture,ink,grid,glow,grain},poseStep:step};
  }
  return {format:'gamebrain.movement.v1',model:'Player.glb',axis:'+Z',units:'metres',fps:24,
    startRunning:motion==='run',clips:movement(data,gesture),airborne:[.325,.655],
    lights,...treatment,
    course:{edges,islands,radius,targets,lane}};
}

export async function actorKit(figure,model,gesture=null,style=null){
  const files={
    'index.html':await actorPlayer(figure,gesture,style),
    'godot/Player.glb':model,
    'godot/garden.json':JSON.stringify(courtyard())+'\n',
    'godot/movement.json':JSON.stringify(movementProfile(figure,gesture,style),null,2)+'\n'
  };
  for(const name of ['project.godot','Controller.gd','Range.gd','Range.tscn','Garden.gd'])files['godot/'+name]=await source('kit/'+name);
  files['README.md']=await source('kit/README.md');
  if(gesture)files['README.md']+='\nThe E key performs the captured upper-body gesture. Press it again to return to idle. The controller keeps the internal action name `greet`. The original motion video, capture mannequin and project identifiers are omitted.\n';
  if(style){
    for(const file of ['LevelColors.gd','LevelColors.gdshader'])files['godot/'+file]=await source('../levels/kit/'+file);
    files['README.md']+='\n## Art direction\n\nCompare with Original in the browser or G in either player. Godot uses the same palette, light, contrast, warmth, saturation, cel shading and surface settings. Its contours follow contrast in the rendered picture. The browser also uses the depth of each shape. In levelColors, set texture to clean, halftone, hatch, rim or fiber. Try grid 8 for larger pixels, ink 75 for outlines, glow 30 for highlights or grain 10 for texture. The six clips are ungraded. Both players can hold poses without slowing input or collision. Edit levelColors or poseStep in movement.json to tune the Godot preview.\n';
  }
  return files;
}
export async function downloadActorKit(response,take,model,recheck,gesture=null,style=null){
  const documents=await actorKit(take.data,model,gesture,style);
  return streamLibraryZip(response,null,{filename:'GameBrain-movement.zip',documents,files:[],timestamp:take.created_at,recheck});
}
