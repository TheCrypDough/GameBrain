import {unpack} from './track.mjs';
import {questGame} from './play.mjs';
const root=document.querySelector('[data-lv-game]');
import {playSounds} from '../levels/cue-player.mjs';
playSounds(root);
questGame(root,unpack(JSON.parse(root.dataset.lvGame)));
root.inert=false;
