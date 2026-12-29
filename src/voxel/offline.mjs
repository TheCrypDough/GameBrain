import {island} from './play.mjs';
import {unpack} from './track.mjs';
const root=document.querySelector('[data-lv-game]');
import {playSounds} from '../levels/cue-player.mjs';
playSounds(root);
island(root,unpack(JSON.parse(root.dataset.lvGame)));
root.inert=false;
