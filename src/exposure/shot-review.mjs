import {prepare} from '../light-table/pictures.mjs';
import {verify} from './sheets.mjs';
import {paint} from './draw.mjs';

// The review uses the saved framing, phase boundaries and original aspect
// ratio. Keep small copies for playback. Open the originals again on apply.
async function previews({pictures,tracks,plan}){
  const total=pictures.reduce((sum,p)=>sum+p.width*p.height,0);
  const scale=Math.min(1,Math.sqrt(2_400_000/total));
  const art={tracks:new Map(),fit:plan.fit};
  let index=0;
  try{
    for(const [name,n] of tracks){
      const sequence=[];
      art.tracks.set(name,sequence);
      for(let i=0;i<n;i++){
        const item=pictures[index];
        const {x,y,zoom}=plan.rows[index++];
        const {canvas:source,width,height}=await prepare(item.png,item);
        try{
          const canvas=document.createElement('canvas');
          canvas.width=Math.max(1,Math.floor(width*scale));
          canvas.height=Math.max(1,Math.floor(height*scale));
          canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);
          sequence.push({x,y,zoom,picture:{canvas,width,height}});
        }finally{source.width=source.height=1;}
      }
    }
    return art;
  }catch(error){release(art);throw error;}
}

function release(art){
  if(!art)return;
  for(const list of art.tracks.values())for(const {picture} of list)picture.canvas.width=picture.canvas.height=1;
}

export function shotReview(at,key,pause){
  const panels=at('samples'),slider=at('scrub'),button=at('play-shot');
  let art,sides=[],fps=0,last=0,tick=0,handle;
  function stop(){
    if(handle!==undefined)cancelAnimationFrame(handle);
    handle=undefined;
    button.textContent='Play preview';
  }
  function clear(){
    stop();
    release(art);
    art=null;
    sides=[];
    panels.replaceChildren();
  }
  function show(frame){
    tick=Math.min(last,Math.max(0,frame));
    slider.value=tick;
    for(const side of sides){
      const {trial,canvas,caption,label}=side;
      const {fps:rate,total}=trial.settings;
      const position=Math.floor(tick*rate/fps),n=Math.min(total-1,position);
      const cell=trial.cells.find(row=>n<row.end);
      if(side.painted!==cell){
        paint(canvas,key,trial,cell,false,art);
        side.painted=cell;
      }
      caption.textContent=label+' · '+rate+' fps · f'+n+' · '+(position>=total?'End':trial.phases[cell.phase].name);
    }
    slider.setAttribute('aria-valuetext',sides.map(s=>s.caption.textContent).join('. '));
  }
  async function open(shot){
    clear();
    const {settings,alternate}=shot;
    const items=alternate?(alternate.side==='A'?[settings,alternate.other]:[alternate.other,settings]):[settings];
    try{
      art=await previews(shot);
      fps=Math.max(...items.map(r=>r.fps));
      last=Math.max(...items.map(r=>Math.ceil(r.total*fps/r.fps)-1));
      slider.max=last;
      sides=items.map((item,i)=>{
        const trial=verify(key,item);
        const figure=document.createElement('figure'),canvas=document.createElement('canvas'),caption=document.createElement('figcaption');
        const label=alternate?(i?'B':'A'):'Saved shot';
        canvas.setAttribute('role','img');
        canvas.setAttribute('aria-label',label+' preview');
        figure.append(canvas,caption);
        panels.append(figure);
        return {canvas,caption,trial,label};
      });
      show(0);
    }catch(error){clear();throw error;}
  }
  button.onclick=()=>{
    if(!art)return;
    if(handle!==undefined)return stop();
    pause();
    if(tick>=last)show(0);
    const start=performance.now(),from=tick;
    button.textContent='Pause preview';
    function step(now){
      if(!at('review').getClientRects().length)return stop();
      const next=from+Math.floor(Math.max(0,now-start)*fps/1000);
      if(next!==tick)show(next);
      if(tick>=last)return stop();
      handle=requestAnimationFrame(step);
    }
    handle=requestAnimationFrame(step);
  };
  slider.oninput=()=>{if(art){pause();stop();show(slider.valueAsNumber);}};
  return {open,clear,stop};
}
