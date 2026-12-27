import scene from './scene.json';
import set from './set.json';
import {player} from './runtime/player.mjs';
import {stageWalk} from './runtime/story-stage.mjs';
import {signalRoom} from './runtime/room.mjs';
import {connectStory} from './game.mjs';

document.title=document.querySelector('[data-title]').textContent=scene.title;
const onCue=connectStory(scene,outcome=>{
  window.dispatchEvent(new CustomEvent('gamebrain:outcome',{detail:outcome}));
});
player(document.querySelector('[data-stage]'),stageWalk,{signalRoom,onCue}).setup({...scene,set});
