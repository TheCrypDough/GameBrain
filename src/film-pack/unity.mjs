import {readFile} from 'node:fs/promises';
import {editorTarget} from '../engine-releases.mjs';
import {nativePath} from './native-path.mjs';
import {storyWave} from '../story-wave.mjs';

const source=async name=>(await readFile(new URL('./unity/'+name,import.meta.url),'utf8')).replace(/\r\n?/gu,'\n');
const json=value=>JSON.stringify(value,null,2)+'\n';

export async function unityScenes(events,choice){
  const {version}=editorTarget('unity');
  const assets='project/Assets/';
  const prefix=assets+'GameBrainFilm/Resources/GameBrainFilm/';
  const documents={
    'README.md':(await source('README.md')).replaceAll('EDITOR_VERSION',version),
    'project/ProjectSettings/ProjectVersion.txt':'m_EditorVersion: '+version+'\n',
    'project/Packages/manifest.json':json({dependencies:{
      'com.unity.modules.audio':'1.0.0','com.unity.modules.video':'1.0.0',
      'com.unity.modules.imgui':'1.0.0','com.unity.modules.jsonserialize':'1.0.0'
    }})
  };
  for(const file of ['FilmSession.cs','GameBrainCinema.cs'])
    documents[assets+'GameBrainFilm/Runtime/'+file]=await source(file);
  documents[assets+'Demo/FilmDemo.cs']=await source('FilmDemo.cs');
  documents[assets+'Editor/FilmProject.cs']=await source('FilmProject.cs');
  const rows=events.map(({event,file,captions,returnCue})=>{
    const row={name:event,clip:Number(file.match(/^clip-(\d+)\./u)[1])};
    if(captions){
      row.language=captions.language;
      row.lines=captions.lines;
    }
    if(returnCue){
      const {kind,label,anchor,sound}=returnCue;
      row.cue={kind,label,anchor,sound};
      if(kind==='sound')documents[prefix+returnCue.file]=storyWave(sound);
    }
    return row;
  });
  documents[prefix+'events.json']=json({version:1,events:rows,choice:nativePath(choice)});
  return {documents,prefix,filename:'GameBrain-Unity-scenes.zip'};
}
