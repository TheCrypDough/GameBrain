import {directTeam} from '../figure/crew-client.mjs';
import {defaults,settings} from './party-roles.mjs';

const root=document.querySelector('[data-pq-form]');
const data=defaults();
const input=key=>root.elements.namedItem(key);
function read(){
  for(const [key,[,choices]] of Object.entries(settings)){
    const match=choices.find(v=>String(v)===input(key).value);
    if(match!==undefined)data[key]=match;
  }
}
read();
const offers=JSON.parse(root.querySelector('[data-pq-options]').dataset.pqOptions);
const team=directTeam({root:root.closest('.pq-setup'),data,saved:[],offers,refresh});
function refresh(){
  for(const [key,value] of Object.entries(data))input(key).value=String(value);
  input('sources').value=JSON.stringify(team.selected());
  root.querySelector('[data-pq-summary]').textContent=
    (data.share==='Meet'?'Meet to trade. ':'Give supplies from anywhere. ')+
    (data.tie==='Finder'?'The finder':'Player one')+' decides a tie. A lost seat opens after '+data.hold+' seconds.';
}
for(const key of Object.keys(settings)){
  for(const control of root.querySelectorAll('[name="'+key+'"]')){
    control.onchange=()=>{read();team.changed();refresh();};
  }
}
root.addEventListener('submit',()=>{input('sources').value=JSON.stringify(team.selected());});
refresh();
