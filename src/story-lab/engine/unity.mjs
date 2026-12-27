import {readFile} from 'node:fs/promises';
import {editorTarget} from '../../engine-releases.mjs';
import {unityGltfVersion} from '../../environment-unity.mjs';
import {playableReference} from './reference.mjs';
import {stageFiles} from './project.mjs';

const installed=file=>readFile(new URL('./unity/'+file,import.meta.url),'utf8').then(text=>text.replaceAll('\r\n','\n'));
const json=value=>JSON.stringify(value,null,2)+'\n';

export async function unityProject(take,build,linked){
  const {version}=editorTarget('unity');
  const assets='project/Assets/GameBrain/';
  const files=await stageFiles(take,build,linked);
  files['routes.json']=json({format:'gamebrain.unity.paths.v1',rooms:linked?.takes.length??1,
    left:linked?.next.left??-1,right:linked?.next.right??-1});
  const documents={
    'README.md':(await installed('README.md')).replaceAll('EDITOR_VERSION',version),
    ...await playableReference(take,linked),
    'project/ProjectSettings/ProjectVersion.txt':'m_EditorVersion: '+version+'\n',
    'project/ProjectSettings/GameBrainSceneBuild.json':json({schema:1,recipe:'gamebrain-scene'}),
    'project/Packages/manifest.json':json({dependencies:{
      'com.unity.cloud.gltfast':unityGltfVersion,'com.unity.test-framework':'1.4.6',
      'com.unity.modules.animation':'1.0.0','com.unity.modules.imageconversion':'1.0.0',
      'com.unity.modules.imgui':'1.0.0','com.unity.modules.jsonserialize':'1.0.0',
      'com.unity.modules.physics':'1.0.0','com.unity.modules.unitywebrequesttexture':'1.0.0'
    }}),
    'project/gamebrain-unity.json':json({testSuite:'GameBrain.Story.Tests.StoryChecks',testPlatform:'EditMode'}),
    [assets+'Runtime/GameBrain.Story.asmdef']:json({name:'GameBrain.Story'}),
    [assets+'Tests/GameBrain.Story.Tests.asmdef']:json({name:'GameBrain.Story.Tests',references:['GameBrain.Story'],
      includePlatforms:['Editor'],optionalUnityReferences:['TestAssemblies']}),
    [assets+'Runtime/StoryClock.cs']:await installed('StoryClock.cs'),
    [assets+'Runtime/StorySession.cs']:await installed('StorySession.cs'),
    [assets+'Runtime/StoryPlayer.cs']:await installed('StoryPlayer.cs'),
    [assets+'Tide.shader']:await installed('Tide.shader'),
    [assets+'Editor/StoryProject.cs']:await installed('StoryProject.cs'),
    [assets+'Tests/SessionCases.cs']:await installed('SessionCases.cs'),
    [assets+'Tests/StoryChecks.cs']:await installed('StoryChecks.cs')
  };
  for(const [name,content] of Object.entries(files))documents[assets+'SceneData/'+name]=content;
  return documents;
}
