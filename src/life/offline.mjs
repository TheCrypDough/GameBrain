import {unpack} from './track.mjs';
import {household} from './play.mjs';
const root=document.querySelector('[data-lv-game]');
import {playSounds} from '../levels/cue-player.mjs';
import {playHints} from '../levels/hint-player.mjs';
playSounds(root);
playHints(root);
household(root,unpack(JSON.parse(root.dataset.lvGame)));
root.inert=false;
