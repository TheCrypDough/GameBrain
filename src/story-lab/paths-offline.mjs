import {unpack} from './portable-data.mjs';
import {playPaths} from './path-player.mjs';
import {stageWalk} from './story-stage.mjs';

const data=JSON.parse(new TextDecoder().decode(unpack('scene.json')));
document.title=data.scenes[0].title;
playPaths(document.querySelector('[data-story-run]'),data,stageWalk);
