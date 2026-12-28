import {play} from './play.mjs';

const root=document.querySelector('[data-encounter]');
const {data,player}=JSON.parse(root.dataset.encounter);
play(root,data,()=>player);
root.inert=false;
