import {unpack} from './portable-data.mjs';
import {blueprint,initial,advance} from './rules.mjs';
import {playGame} from './view.mjs';
const config=blueprint(JSON.parse(new TextDecoder().decode(unpack('voyage.json'))));
const root=document.querySelector('.hb');
document.title=root.querySelector('[data-game-title]').textContent=config.title;
const fresh=()=>({state:initial(config),events:[],occupied:[false,false]});
let round=fresh();
const ui=playGame({root,config,round,helm:0,shared:false,
  board(helm){ui.update(round,helm)},
  order(helm,action){
    const state=advance(round.state,helm,action);
    if(!state)return;
    round={...round,state,events:[...round.events,{helm,action}]};
    ui.update(round,helm);
  }});
root.querySelector('[data-restart]').onclick=()=>{round=fresh();ui.update(round,0,true)};
