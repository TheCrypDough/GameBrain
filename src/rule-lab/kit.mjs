import {readFile} from 'node:fs/promises';
import {streamLibraryZip} from '../library-zip.mjs';
import {editions} from './play.mjs';
import {challenge} from './starter.mjs';

const files=['project.godot','Game.tscn','Game.gd','Board.gd','Rules.gd','Settings.gd'];

export async function ruleKit({key,settings},html){
  // Take only playable settings, including visible pickup names. Exclude
  // the study's example turns, solution, crew discussion and play history.
  const {game}=challenge(key,settings);
  const [name]=editions[key];
  const documents={'index.html':html,'godot/rules.json':JSON.stringify(game,null,2)+'\n'};
  for(const file of files){
    const source=await readFile(new URL('./godot/'+file,import.meta.url),'utf8');
    documents['godot/'+file]=source.replace(/\r\n?/gu,'\n').replace('config/name="Rule Lab"','config/name="'+name+'"');
  }
  const notes=await readFile(new URL('./godot/README.md',import.meta.url),'utf8');
  documents['README.md']=notes.replace(/\r\n?/gu,'\n').replace('# Rule Lab','# '+name);
  return documents;
}

export async function downloadRules(response,game,html,recheck){
  const documents=await ruleKit(game,html);
  return streamLibraryZip(response,null,{filename:'GameBrain-'+game.key+'.zip',
    documents,files:[],timestamp:Date.now(),recheck});
}
