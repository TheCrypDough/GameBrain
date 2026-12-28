import {unpack} from './track.mjs';
import {household} from './play.mjs';
const root=document.querySelector('[data-lv-game]');
household(root,unpack(JSON.parse(root.dataset.lvGame)));
root.inert=false;
