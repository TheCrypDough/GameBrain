import {playtest} from './play.mjs';
import {unpack} from './track.mjs';
const root=document.querySelector('[data-lv-game]');
import {playSounds} from '../levels/cue-player.mjs';
playSounds(root);
import {crossing} from './crossing.mjs';
import {watch} from '../levels/watch.mjs';
const data=unpack(JSON.parse(root.dataset.lvGame),'Night watch');
watch(root,playtest(root,data),()=>crossing(data));
