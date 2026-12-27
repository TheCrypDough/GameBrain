import {readFile} from 'node:fs/promises';
import {editorTarget} from '../../engine-releases.mjs';
import {axisProbe} from '../../environment-unreal.mjs';
import {offlineScene} from '../portable.mjs';
import {filmCaptions,filmPlan} from '../film.mjs';
import {stageSource} from './project.mjs';

export const storyRecipe={
  kind:'story',flag:'playableScene',project:'GameBrainStory.uproject',editor:'GameBrainStoryEditor',
  marker:'Config/GameBrainStoryBuild.json',script:'Content/Python/AssembleStory.py',
  receipt:'Saved/GameBrain/StoryAssembly.json',mapFile:'Content/GameBrain/PlayableScene.umap',map:'/Game/GameBrain/PlayableScene'
};

const installed=file=>readFile(new URL('./unreal/'+file,import.meta.url),'utf8').then(text=>text.replaceAll('\r\n','\n'));
const json=record=>JSON.stringify(record,null,2)+'\n';

export async function unrealProject(take,build){
  const {version,channel}=editorTarget('unreal');
  const {project,editor,marker}=storyRecipe;
  const stage=await stageSource(take,build);
  const input='Build/GameBrain/Input/';
  const files={
    [project]:json({FileVersion:3,EngineAssociation:version.split('.').slice(0,2).join('.'),Category:'Game',
      Description:'GameBrain playable scene',Modules:[{Name:'GameBrainStory',Type:'Runtime',LoadingPhase:'Default'}],
      Plugins:['PythonScriptPlugin','EditorScriptingUtilities','InterchangeEditor'].map(Name=>({Name,Enabled:true}))}),
    [marker]:json({schema:1,recipe:'gamebrain-story'}),
    'gamebrain-unreal.json':json({project,editorVersion:version,editorChannel:channel,editorTarget:editor,testSuite:'GameBrain.Story'}),
    [input+'AxisProbe.glb']:axisProbe(),
    'Content/Python/GameBrainAxes.py':await installed('../../../environment/unreal/GameBrainAxes.py')
  };
  const templates={
    'Config/':['DefaultEngine.ini','DefaultGame.ini'],
    'Content/Python/':['AssembleStory.py','StoryImport.py'],
    'Source/':['GameBrainStory.Target.cs','GameBrainStoryEditor.Target.cs'],
    'Source/GameBrainStory/':['GameBrainStory.Build.cs','StoryClock.h','StoryTake.h','StoryTake.cpp',
      'StoryStage.h','StoryStage.cpp','StoryHUD.cpp','StoryAutomation.cpp']
  };
  for(const [folder,names] of Object.entries(templates))
    for(const name of names)files[folder+name]=await installed(name);
  for(const [name,content] of Object.entries(stage))
    files[(name==='story.json'?'Content/GameBrainData/':input)+name]=content;
  return {
    'README.md':(await installed('README.md')).replaceAll('EDITOR_VERSION',version),
    'Play.html':await offlineScene(take.scene,take.location),
    'Film.vtt':filmCaptions(filmPlan(take.scene)),
    ...Object.fromEntries(Object.entries(files).map(([name,content])=>['project/'+name,content]))
  };
}
