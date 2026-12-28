import {unpack} from './track.mjs';
import {questGame} from './play.mjs';
const root=document.querySelector('[data-lv-game]');
questGame(root,unpack(JSON.parse(root.dataset.lvGame)));
root.inert=false;
