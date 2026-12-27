import story from './story.json';
import sets from './sets.json';
import {stageWalk} from './runtime/story-stage.mjs';
import {playPaths} from './runtime/path-player.mjs';
import {decisions} from './decisions.mjs';

const scenes=story.scenes.map((scene,i)=>sets[i]?{...scene,set:sets[i]}:scene);
const emit=(name,detail)=>window.dispatchEvent(new CustomEvent(name,{detail}));
document.title=scenes[0].title;
playPaths(document.querySelector('[data-story-run]'),{scenes,next:story.next},stageWalk,
  decisions(story,result=>emit('gamebrain:outcome',result),route=>emit('gamebrain:complete',route)));
