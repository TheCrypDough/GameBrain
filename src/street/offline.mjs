import { unpack } from './portable-data.mjs';
import { street } from './plan.mjs';
import { player } from './player.mjs';

const config=street(JSON.parse(new TextDecoder().decode(unpack('lane.json'))));
document.title=document.querySelector('h1').textContent=config.name;
player(document.querySelector('[data-lane]'),config,{start:'walk'});
