import {playtest} from './play.mjs';
import {unpack} from './track.mjs';
const root=document.querySelector('[data-lv-game]');
import {rehearsal} from './guide.mjs';
import {layout} from './track.mjs';
import {watch} from '../levels/watch.mjs';
const data=unpack(JSON.parse(root.dataset.lvGame),'Beacon run');
watch(root,playtest(root,data),()=>rehearsal(data,layout(data)));
