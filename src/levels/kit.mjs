import {readFile} from 'node:fs/promises';
import {withGameBuilds} from './build-kit.mjs';
import {streamLibraryZip} from '../library-zip.mjs';
import {levelKind} from './kinds.mjs';
import {portableColor} from '../look/player-color.mjs';
import {boardFiles} from './board-kit.mjs';
import {questFiles} from '../quest/kit.mjs';
import {householdFiles} from '../life/kit.mjs';
import {islandFiles} from '../voxel/kit.mjs';
import {courseFiles} from '../range/kit.mjs';

const json=value=>JSON.stringify(value,null,2)+'\n';

export async function courseKit(take,html,movie){
  const {data,genre}=take;
  const {pack,layout}=levelKind(genre);
  const portable=pack(data);
  const documents={'level.json':json(portable)};
  if(!movie)documents['index.html']=html;
  const plan=genre==='quest'?questFiles:genre==='life'?householdFiles:genre==='voxel'?islandFiles:genre==='shooter'?courseFiles:boardFiles;
  const {path,profile,files,assets}=await plan(take,layout(data),portable.level);
  if(take.sounds){
    const {actions,clips}=take.sounds;
    const sounds=actions.map(({clip,event,caption})=>({event,caption,file:'cue-'+(clip+1)+'.wav'}));
    clips.forEach((clip,i)=>{assets['godot/cue-'+(i+1)+'.wav']=Buffer.from(clip,'base64');});
    profile.sounds=sounds;
    documents['godot/sounds.json']=json({version:1,sampleRate:48000,channels:2,actions:sounds});
  }
  if(take.color){
    profile.levelColors=portableColor(take.color);
    for(const file of ['LevelColors.gd','LevelColors.gdshader'])
      documents['godot/'+file]=(await readFile(new URL('./kit/'+file,import.meta.url),'utf8')).replace(/\r\n?/gu,'\n');
  }
  if(take.playHints?.length)profile.playHints=take.playHints;
  if(movie){
    profile.films=movie.films;
    documents['godot/Cutscenes.gd']=(await readFile(new URL('./kit/Cutscenes.gd',import.meta.url),'utf8')).replace(/\r\n?/gu,'\n');
    Object.assign(documents,movie.sounds);
  }
  if(take.sounds||profile.playHints||movie){
    documents['godot/ActionSounds.gd']=(await readFile(new URL('./kit/ActionSounds.gd',import.meta.url),'utf8')).replace(/\r\n?/gu,'\n');
  }
  documents['godot/course.json']=json(profile);
  for(const file of files){
    const [name,sourceName=name]=Array.isArray(file)?file:[file];
    const source=await readFile(new URL(sourceName,path),'utf8');
    documents[name==='README.md'?name:'godot/'+name]=source.replace(/\r\n?/gu,'\n');
  }
  if(take.sounds)documents['README.md']+='\n## Action sounds\n\nUse J for action sounds and K for captions in Godot. The stealth game has a separate M switch for patrol effects. In the voxel game M opens the map. Sounds start off and captions start on. Open the browser version with the Action sounds switch. The full WAVs are included under godot/ with a sounds.json event map. Check permission for every voice and credit before shipping. Keep the WAVs, map and captions with this version. Use the project in Studio to change assignments. The plain level JSON omits audio.\n';
  if(profile.playHints)documents['README.md']+='\n## Action hints\n\nUse H to switch hints on and off in Godot. Hints start on. The last matching hint on an action appears for its own duration. These lines are included in the browser game and course.json. Level JSON keeps only the rules.\n';
  if(take.color)documents['README.md']+='\n## Level colors\n\nPress G to compare original and graded scenery in Godot. Use Show colors in the browser. Edit levelColors in course.json to tune the palette, strength (mix from 1 to 100), exposure (light), contrast, saturation (color), warmth, tint or cel shading (bands), then restart the game. The two renderers approximate the same display RGB treatment. Check play cues on your target screen. This project uses the Godot compatibility renderer. The separate level.json stores game rules only.\n';
  if(movie)documents['README.md']+='\n## Saved game and film\n\nOpen index.html offline for the saved browser game with its original clips. For desktop, open godot/project.godot in a Godot 4 editor with Theora support and run the project. Each entry in course.json under films connects an event to a local Ogg Theora copy. Change the event or replace its numbered clip and restart to try a new cut. Caption times are in milliseconds. Keep the OGV files and any return WAVs in the project. Recheck timing after changing clips. Press P to pause or resume, M to mute the movie and its return sound, C for film captions or Escape to skip the current clip. Game actions wait for every clip on the same turn. Level colors leave the film alone. Test the result on your target device before sharing. Review the credits and rights for all media.\n';
  Object.assign(documents,assets);
  return withGameBuilds(documents,genre);
}

export async function downloadCourse(response,take,html,recheck,movie){
  const documents=await courseKit(take,html,movie);
  return streamLibraryZip(response,movie,{filename:movie?'GameBrain-game-and-film.zip':'GameBrain-level.zip',
    documents,files:movie?.files??[],timestamp:take.created_at,recheck});
}
