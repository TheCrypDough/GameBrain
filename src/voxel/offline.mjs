import {island} from './play.mjs';
import {unpack} from './track.mjs';
const root=document.querySelector('[data-lv-game]');
island(root,unpack(JSON.parse(root.dataset.lvGame)));
root.inert=false;
