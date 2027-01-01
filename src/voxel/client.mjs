import {readLevel,pack,unpack,options} from './track.mjs';
import {island} from './play.mjs';
import {swatch} from './map.mjs';
import {ink} from '../blocks/palette.mjs';
import {vox} from '../blocks/vox.mjs';
import {directTeam} from '../figure/crew-client.mjs';
import {connectLevel} from '../levels/files.mjs';

const root=document.querySelector('[data-lv-game]');
const {data,previous,credits,offers,workflow}=JSON.parse(root.dataset.lvGame);
const fields=[...root.querySelectorAll('[data-vx-option]')];
const el=key=>root.querySelector('[data-lv-'+key+']');
const box=key=>root.querySelector('[data-vx-'+key+']');
const status=el('status'),idle=status.textContent;
const initial=JSON.stringify(data);
const undo=[],redo=[];
const team=directTeam({root,data,saved:credits,offers,refresh:()=>{undo.length=redo.length=0;sync();}});
const dirty=()=>initial!==JSON.stringify(data)||team.dirty()||root.matches('[data-sounds-changed],[data-hints-changed],[data-color-changed]');

function fail(issue){el('error').textContent=issue;}
function display(){
  const pending=dirty();
  status.textContent=pending?'Unsaved island':idle;
  if(el('save'))el('save').disabled=!!previous&&!pending;
  if(el('deliver'))el('deliver').hidden=pending;
  if(el('set'))el('set').hidden=pending;
  box('undo').disabled=!undo.length;box('redo').disabled=!redo.length;
}
function snapshot(){
  return {data:structuredClone(data),credits:team.selected()};
}
function remember(){
  undo.push(snapshot());redo.length=0;
  if(undo.length>80)undo.shift();
}
function back(from,to){
  if(!from.length)return;
  to.push(snapshot());
  const before=from.pop();
  Object.assign(data,before.data);
  team.changed(before.credits);sync();
}
function sync(){
  for(const field of fields)field.value=data[field.dataset.vxOption];
  el('name').value=data.title;
  fail('');display();game.sync();
}
const game=island(root,data,{changed(edits){
  if(JSON.stringify(data.edits)===JSON.stringify(edits))return;
  remember();data.edits=edits;
  team.changed();display();
}});
import {playSettings} from '../workspace/guide-settings.mjs';
box('undo').onclick=()=>back(undo,redo);
playSettings(root,data,options,[
  ['Island','seed biome relief canopy'],['Materials','paving masonry'],
  ['Streaming','horizon budget'],['Traversal','rise drop']
],()=>game.readout(),'voxel');
box('redo').onclick=()=>back(redo,undo);
for(const field of fields){
  const key=field.dataset.vxOption;
  field.value=data[key];
  field.onchange=()=>{
    remember();
    data[key]=typeof options[key][1][0]==='number'?Number(field.value):field.value;
    team.changed();sync();
  };
}
el('name').oninput=()=>{
  data.title=el('name').value;team.changed();
  for(const item of [...undo,...redo])item.data.title=data.title;
  display();
};
function chip(){
  const ctx=box('chip').getContext('2d');
  ctx.fillStyle=swatch(ink[box('paint').value]);ctx.fillRect(0,0,44,44);
  ctx.fillStyle='rgba(16,29,48,.18)';ctx.fillRect(0,32,44,12);
}
box('paint').onchange=chip;
chip();
box('vox').onclick=()=>{
  const url=URL.createObjectURL(new Blob([vox(game.volume())],{type:'application/octet-stream'}));
  const link=document.createElement('a');link.href=url;link.download='GameBrain-island.vox';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
};
connectLevel(root,{soundChange:display,data,team,previous,workflow,readLevel,pack,unpack,sync,fail,dirty,pause:game.pause,photograph:game.photograph,
  imported(){undo.length=redo.length=0;team.changed([],true);sync();}
});
display();
const variation=root.querySelector('[data-try-change]');
if(variation){
  const {key,value}=JSON.parse(variation.dataset.tryChange);
  remember();data[key]=value;team.changed();sync();
}
root.inert=false;
