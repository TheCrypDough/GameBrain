// Build workers read this contract without loading the exporter, Studio UI
// or model runners. Keep it free of application imports.
export const storyRecipe={
  kind:'story',flag:'playableScene',project:'GameBrainStory.uproject',editor:'GameBrainStoryEditor',
  marker:'Config/GameBrainStoryBuild.json',script:'Content/Python/AssembleStory.py',
  receipt:'Saved/GameBrain/StoryAssembly.json',mapFile:'Content/GameBrain/PlayableScene.umap',map:'/Game/GameBrain/PlayableScene'
};
