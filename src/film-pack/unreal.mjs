import {readFile} from 'node:fs/promises';
import {editorTarget} from '../engine-releases.mjs';
import {nativePath} from './native-path.mjs';
import {storyWave} from '../story-wave.mjs';

const source=async file=>(await readFile(new URL('./unreal/'+file,import.meta.url),'utf8')).replace(/\r\n?/gu,'\n');
const json=value=>JSON.stringify(value,null,2)+'\n';
const moduleEntry=Name=>({Name,Type:'Runtime',LoadingPhase:'Default'});

// Keep the example outside the plugin. Number resource files inside the
// export so neither user-authored event names nor captions become paths.
export async function unrealScenes(events,choice){
  const {version}=editorTarget('unreal');
  const plugin='project/Plugins/GameBrainFilm/';
  const prefix=plugin+'Resources/Scenes/';
  const documents={
    'README.md':(await source('README.md')).replaceAll('EDITOR_VERSION',version),
    'project/FilmDemo.uproject':json({
      FileVersion:3,EngineAssociation:version.split('.').slice(0,2).join('.'),Category:'Games',
      Modules:[moduleEntry('FilmDemo')],Plugins:[{Name:'GameBrainFilm',Enabled:true}]
    }),
    'project/Config/DefaultEngine.ini':await source('DefaultEngine.ini'),
    'project/Config/DefaultGame.ini':await source('DefaultGame.ini'),
    'project/Config/DefaultInput.ini':await source('DefaultInput.ini'),
    [plugin+'GameBrainFilm.uplugin']:json({
      FileVersion:3,Version:1,VersionName:'1.0',FriendlyName:'GameBrain Film',Category:'Media',
      CanContainContent:false,Modules:[moduleEntry('GameBrainFilm')],Plugins:[{Name:'WebMMedia',Enabled:true}]
    })
  };
  const templates={
    'project/Source/':['FilmDemo.Target.cs','FilmDemoEditor.Target.cs'],
    'project/Source/FilmDemo/':['FilmDemo.Build.cs','FilmDemo.cpp','FilmDemo.h'],
    [plugin+'Source/GameBrainFilm/']:['GameBrainFilm.Build.cs'],
    [plugin+'Source/GameBrainFilm/Public/']:['FilmSession.h','GameBrainCinema.h'],
    [plugin+'Source/GameBrainFilm/Private/']:['GameBrainCinema.cpp','FilmOverlay.cpp']
  };
  for(const [folder,files] of Object.entries(templates))
    for(const file of files)documents[folder+file]=await source(file);
  const sounds=new Map();
  const rows=events.map(({event,file,captions,returnCue})=>{
    const row={name:event,clip:Number(file.match(/^clip-(\d+)\./u)[1])};
    if(captions){
      row.language=captions.language;
      row.lines=captions.lines;
    }
    if(returnCue){
      const {label,anchor,kind,sound}=returnCue;
      row.cue={kind,label,anchor};
      if(kind==='sound'){
        if(!sounds.has(sound)){
          const id=sounds.size+1;
          // The player queues raw mono 24 kHz signed 16-bit samples.
          documents[prefix+'cue-'+id+'.pcm']=storyWave(sound).subarray(44);
          sounds.set(sound,id);
        }
        row.cue.tone=sounds.get(sound);
      }
    }
    return row;
  });
  documents[prefix+'events.json']=json({version:1,events:rows,choice:nativePath(choice)});
  return {documents,prefix,filename:'GameBrain-Unreal-scenes.zip'};
}
