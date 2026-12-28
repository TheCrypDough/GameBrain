import {wrap} from './card-layout.mjs';

function draw(canvas,width,height,accent,title,subtitle){
  const ctx=canvas.getContext('2d');
  if(!ctx)return false;
  canvas.width=width;
  canvas.height=height;
  const x=Math.round(width*.085),space=width-2*x;
  ctx.fillStyle='#091011';
  ctx.fillRect(0,0,width,height);
  ctx.fillStyle=accent;
  for(let i=0;i<3;i++)ctx.fillRect(x+i*14,Math.round(height*.14),8,28);
  ctx.fillRect(x,height*.776,68,5);
  ctx.textBaseline='top';
  ctx.textAlign='left';
  const first=wrap(title,space,height>width?78:94,3);
  const last=wrap(subtitle,space,38,2);
  const write=({lines,size},top,lineHeight,color)=>{
    ctx.font='bold '+size+'px sans-serif';
    ctx.fillStyle=color;
    lines.forEach((row,i)=>ctx.fillText(row,x,Math.round(top+i*lineHeight*size),space));
  };
  write(first,height*.54-first.size*first.lines.length*.58,1.16,'#fff');
  write(last,height*.81,1.2,accent);
  return true;
}

function timedReading(dialog,timing){
  const screen=dialog.querySelector('canvas');
  const status=dialog.querySelector('[role=status]');
  let duration,timer,frame;
  function cancel(){
    clearTimeout(timer);
    cancelAnimationFrame(frame);
  }
  function play(timed){
    cancel();
    screen.classList.remove('ws-time-up');
    status.textContent=timed?'':'Paused';
    const transcript=dialog.querySelector('[data-large-copy]');
    transcript.hidden=timed;
    transcript.textContent=timed?'':screen.getAttribute('aria-label');
    if(timed)frame=requestAnimationFrame(()=>{
      timer=setTimeout(()=>{
        screen.classList.add('ws-time-up');
        status.textContent='What did you catch?';
      },duration);
    });
  }
  dialog.querySelector('[data-close-card]').onclick=()=>dialog.close();
  dialog.addEventListener('close',cancel);
  dialog.querySelector('[data-replay-card]').onclick=()=>play(true);
  dialog.querySelector('[data-hold-card]').onclick=()=>play(false);
  return ({key,canvas})=>{
    duration=key==='action'?timing.close:timing.open;
    dialog.querySelector('[data-timed-label]').textContent=canvas.previousElementSibling.textContent;
    screen.width=canvas.width;
    screen.height=canvas.height;
    screen.setAttribute('aria-label',canvas.getAttribute('aria-label'));
    screen.getContext('2d').drawImage(canvas,0,0);
    dialog.showModal();
    play(true);
  };
}

export function cardPreview(root){
  const deck=root.querySelector('[data-card-deck]');
  if(!deck)return;
  const {colors,sizes,timing,copy}=JSON.parse(deck.dataset.cardDeck);
  const timed=timedReading(deck.querySelector('[data-card-time]'),timing);
  const form=deck.closest('form');
  const value=key=>(form?form.elements.namedItem(key).value:copy[key]).trim();
  const cards=Array.from(deck.querySelectorAll('[data-card]'),card=>{
    const canvas=card.querySelector('canvas'),link=card.querySelector('[data-card-save]');
    const test=card.querySelector('[data-card-try]');
    test.onclick=()=>timed({canvas,key:card.dataset.card});
    link.addEventListener('click',()=>{
      const anchor=document.createElement('a');
      anchor.download=link.dataset.cardSave;
      anchor.href=canvas.toDataURL('image/png');
      anchor.click();
    });
    return {key:card.dataset.card,canvas,link,test,help:card.querySelector('small[data-card-help]')};
  });
  let previous;
  function refresh(){
    const format=value('format'),palette=value('palette');
    const title=value('title');
    const state=JSON.stringify([format,palette,title,...cards.map(card=>value(card.key))]);
    if(state===previous)return;
    previous=state;
    const [w,h]=sizes[format]??sizes.landscape;
    const accent='#'+(colors[palette]??colors.citrus);
    const styled=!!format&&!!palette;
    deck.querySelector('[data-card-size]').textContent=styled?w+' × '+h:'Choose a screen and accent to export';
    for(const {key,canvas,link,test,help} of cards){
      const word=value(key);
      const first=key==='action'?title:word;
      const second=key==='action'?word:title;
      const drawn=draw(canvas,w,h,accent,first||'…',second||'…');
      canvas.setAttribute('aria-label',[first,second].filter(Boolean).join(' · ')||'Empty card');
      const ready=styled&&word&&title&&drawn;
      link.hidden=test.hidden=!ready;
      const long=key!=='action'&&word.trim().split(/\s+/u).length>6;
      help.textContent=!drawn?'Canvas unavailable':!word?'Add a line':!title?'Add a title':
        long?'Try six words or fewer for this short hold.':'';
    }
  }
  if(!form)refresh();
  return refresh;
}
