import {readFile} from 'node:fs/promises';
import {storyWave} from '../story-wave.mjs';

// An editable smoke scene at the root, one reusable folder for the game.
// The clips are converted copies, so never identify them by a source hash.
export async function godotScenes(events,choice){
  const prefix='GameBrainFilm/';
  const documents={};
  const source=async file=>(await readFile(new URL(file,import.meta.url),'utf8')).replace(/\r\n?/gu,'\n');
  for(const name of ['project.godot','Demo.tscn','Demo.gd','README.md'])
    documents[name]=await source('./godot/'+name);
  documents[prefix+'Player.gd']=await source('./godot/Player.gd');
  documents[prefix+'Cutscenes.gd']=await source('../levels/kit/Cutscenes.gd');
  const rows=events.map(({event,file,captions,returnCue})=>{
    const row={event,file:file.replace(/\.[^.]+$/u,'.ogv')};
    if(captions){
      row.language=captions.language;
      row.captions=captions.lines.map(line=>[line.startMs,line.endMs,line.text]);
    }
    if(returnCue)row.returnCue=returnCue;
    if(returnCue?.kind==='sound')documents[prefix+returnCue.file]=storyWave(returnCue.sound);
    return row;
  });
  if(choice){
    documents[prefix+'Choice.gd']=await source('./godot/Choice.gd');
    documents['Demo.gd']=await source('./godot/ChoiceDemo.gd');
    if(choice.printed){
      documents[prefix+'PrintedChoice.gd']=await source('./godot/PrintedChoice.gd');
      documents['Demo.gd']=documents['Demo.gd'].replace('GameBrainFilm/Choice.gd','GameBrainFilm/PrintedChoice.gd');
    }
    documents['README.md']=await source(choice.printed?'./godot/print.md':'./godot/choice.md')+'\n\n'+documents['README.md'].slice(documents['README.md'].indexOf('## Bring'));
  }
  documents[prefix+'events.json']=JSON.stringify({version:1,events:rows,choice},null,2)+'\n';
  return {documents,prefix,filename:'GameBrain-Godot-scenes.zip'};
}
