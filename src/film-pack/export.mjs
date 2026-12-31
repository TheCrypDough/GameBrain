import {addMovie} from './choice-export.mjs';
import {readFile} from 'node:fs/promises';
import {installCinematics,returnPlayer} from '../cinematic-player.mjs';
import {createStoryAudio} from '../story-audio.js';
import {storyWave} from '../story-wave.mjs';
import {streamLibraryZip} from '../library-zip.mjs';
import {savedFilms} from './manifest.mjs';

function browserPlayer(events){
  const clips=events.map(({event,file,captions})=>[event,captions?{file,captions:{
    file:captions.file,label:'Captions',language:captions.language,
    timings:captions.lines.map(line=>[line.startMs,line.endMs,line.text])
  }}:file]);
  const returns=events.filter(e=>e.returnCue).map(e=>[e.event,e.returnCue]);
  // Reuse the player without Studio's private screening message channel.
  const hints=returns.length?`, (${returnPlayer.toString()})(${JSON.stringify(returns)}, ${createStoryAudio.toString()})`:'';
  return `(${installCinematics.toString()})(${JSON.stringify(clips)}${hints});\n`.replaceAll('\r\n','\n');
}

export async function downloadFilms(response,store,p,id,webBuilds,recheck){
  return sendFilmPack(response,await savedFilms(store,p,id,webBuilds,recheck),recheck);
}

export async function sendFilmPack(response,{events,assets,timestamp,chunks,decision},recheck){
  const documents={
    'GameBrainFilm/events.json':JSON.stringify({version:1,events},null,2)+'\n',
    'GameBrainFilm/player.js':browserPlayer(events)
  };
  for(const {returnCue:cue} of events){
    if(cue?.kind==='sound')documents['GameBrainFilm/'+cue.file]=storyWave(cue.sound);
  }
  for(const file of ['index.html','preview.css','README.md','preview.js'])
    documents[file]=await readFile(new URL('./web/'+file,import.meta.url),'utf8');
  // The offline preview needs no server or file-reading permissions.
  const menu=events.map(({event,file,captions,returnCue})=>({
    event,file,language:captions?.language,returnCue:returnCue?.label
  }));
  documents['preview.js']='const films='+JSON.stringify(menu)+';\n'+documents['preview.js'];
  if(decision)await addMovie(documents,decision,events);
  const files=Array.from(assets,([name,asset])=>({path:'GameBrainFilm/'+name,version:{size:asset.bytes,asset}}));
  return streamLibraryZip(response,{archiveChunks:version=>chunks(version.asset)},
    {filename:decision?'GameBrain-movie.zip':'GameBrain-scenes.zip',timestamp,documents,files,recheck});
}
