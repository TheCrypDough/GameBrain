import {playtest} from './play.mjs';
import {unpack} from './track.mjs';
const root=document.querySelector('[data-lv-game]');
const game=playtest(root,unpack(JSON.parse(root.dataset.lvGame),'Night watch'));
root.inert=false;
game.start();
