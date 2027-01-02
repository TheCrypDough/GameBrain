import {readFile} from 'node:fs/promises';
import {withGameBuilds} from '../levels/build-kit.mjs';
import {streamLibraryZip} from '../library-zip.mjs';
import {editions} from './play.mjs';
import {challenge} from './starter.mjs';

const files=['project.godot','Game.tscn','Game.gd','Board.gd','Rules.gd','Settings.gd'];

export async function ruleKit({key,settings},html,movie){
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
  if(movie){
    // The offline HTML streams from a verified, film-bearing revision.
    delete documents['index.html'];
    const script=await readFile(new URL('../levels/kit/Cutscenes.gd',import.meta.url),'utf8');
    documents['godot/Cutscenes.gd']=script.replace(/\r\n?/gu,'\n');
    documents['godot/films.json']=JSON.stringify(movie.films,null,2)+'\n';
    Object.assign(documents,movie.sounds);
    documents['README.md']+='\n## Your saved scenes\n\nKeep films.json, the numbered Ogg Theora clips and any return WAVs in the Godot project. Use a Godot build with Theora. Every entry ties one action to one clip and its saved caption timings. P pauses, M mutes, C switches captions and Escape skips the current clip. The action has already happened. Control returns after the last scene on that move. The lap clock excludes the time spent watching. Changing the rules can make a scene unreachable. Test both watching and skipping. Check consent, rights and credits before sharing.\n';
  }
  return withGameBuilds(documents,key);
}

export async function downloadRules(response,game,html,recheck,movie){
  const documents=await ruleKit(game,html,movie);
  return streamLibraryZip(response,movie,{filename:'GameBrain-'+game.key+(movie?'-and-film':'')+'.zip',
    documents,files:movie?.files??[],timestamp:Date.now(),recheck});
}
