import {editMotion} from './editor.mjs';
import {verify,initial} from './sheets.mjs';
import {paint} from './draw.mjs';

const root=document.querySelector('.xs-offline');
const tracks=[...root.querySelectorAll('[data-choice]')];
const desks=new Map(),dirty=new Set();
const canvas=document.createElement('canvas');
let current;
function thumbnail(tab,trial,art){
  const image=tab.querySelector('canvas');
  const middle=trial.phases.length>1?1:0;
  const stills=trial.cells.filter(c=>c.phase===middle);
  paint(canvas,tab.dataset.choice,trial,stills[Math.floor(stills.length/2)],false,art);
  const c=image.getContext('2d');
  const zoom=Math.min(image.width/canvas.width,image.height/canvas.height);
  const w=canvas.width*zoom,h=canvas.height*zoom;
  c.clearRect(0,0,image.width,image.height);
  c.drawImage(canvas,(image.width-w)/2,(image.height-h)/2,w,h);
}

function review(panel,{key},read){
  const notes=panel.querySelector('[data-rl="facts"]');
  const tab=tracks.find(t=>t.dataset.choice===key);
  function mark(state){
    if(state)dirty.add(key);else dirty.delete(key);
    tab.toggleAttribute('data-draft',state);
    tab.setAttribute('aria-label',tab.textContent.trim()+(state?', edited':''));
  }
  return {
    busy:()=>false,
    review(art){
      notes.replaceChildren();
      const trial=read();
      if(!trial)return;
      for(const value of Object.values(trial.facts)){
        const p=document.createElement('p');
        p.textContent=value;
        notes.append(p);
      }
      thumbnail(tab,trial,art);
    },
    written(){mark(false);},
    reset(){mark(false);},
    changed(){mark(true);}
  };
}

function select(tab){
  if(current===tab||desks.get(current)?.busy())return;
  if(current){
    desks.get(current).pause();
    document.getElementById(current.getAttribute('aria-controls')).hidden=true;
    current.setAttribute('aria-pressed',false);
  }
  const panel=document.getElementById(tab.getAttribute('aria-controls'));
  panel.hidden=false;
  tab.setAttribute('aria-pressed',true);
  if(!desks.has(tab))desks.set(tab,editMotion(panel,{review}));
  current=tab;
}

for(const tab of tracks){
  const key=tab.dataset.choice;
  if(tab!==tracks[0])thumbnail(tab,verify(key,initial(key)));
  tab.onclick=()=>select(tab);
}
select(tracks[0]);
window.addEventListener('beforeunload',event=>{
  if(dirty.size){event.preventDefault();event.returnValue=true;}
});
