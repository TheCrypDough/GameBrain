import {unpack} from './portable-data.mjs';
import {player} from './player.mjs';
import {signalRoom} from './room.mjs';
import {stageWalk} from './story-stage.mjs';
const settings=JSON.parse(new TextDecoder().decode(unpack('scene.json')));
document.title=document.querySelector('[data-title]').textContent=settings.title;
player(document.querySelector('[data-stage]'),stageWalk,{signalRoom}).setup(settings);
