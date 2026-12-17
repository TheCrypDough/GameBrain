import { panelCrop, frames } from './panel-crop.mjs';

const el = id => document.getElementById(id);
const cards = [...document.querySelectorAll('figure[data-mode]')];
const source = el('source');
const point = {x:.5,y:.5};
let art, mark='start';

function paint(canvas, width, height) {
  if (canvas.width!==width) canvas.width=width;
  if (canvas.height!==height) canvas.height=height;
  const ctx=canvas.getContext('2d',{alpha:false});
  ctx.fillStyle='#09141d';
  ctx.fillRect(0,0,width,height);
  ctx.imageSmoothingQuality='high';
  return ctx;
}

function dot(ctx,x,y) {
  const radius=Math.max(7,Math.min(ctx.canvas.width,ctx.canvas.height)*.029);
  ctx.beginPath();
  ctx.arc(x,y,radius,0,Math.PI*2);
  ctx.strokeStyle='#09141d';
  ctx.lineWidth=7;
  ctx.stroke();
  ctx.strokeStyle='#ffbf56';
  ctx.lineWidth=4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x,y,3,0,2*Math.PI);
  ctx.fillStyle='#fff';
  ctx.fill();
}

function guide(ctx,crop) {
  const {width:w,height:h}=ctx.canvas;
  ctx.beginPath();
  for(const part of [1/3,2/3]) {
    ctx.moveTo(w*part,0);
    ctx.lineTo(w*part,h);
    ctx.moveTo(0,h*part);
    ctx.lineTo(w,h*part);
  }
  ctx.strokeStyle='#0005';
  ctx.lineWidth=3;
  ctx.stroke();
  ctx.strokeStyle='#ffffffe0';
  ctx.lineWidth=1;
  ctx.stroke();
  dot(ctx,crop.pointX*w,crop.pointY*h);
}

function draw() {
  if (!art) return;
  const format=el('format').value;
  const [w,h]=frames[format];
  const tall=w<h;
  const width=tall?540:960;
  const height=Math.round(width*h/w);
  el('study').dataset.format=format;
  const scale=720/Math.max(art.width,art.height);
  const ctx=paint(source,Math.max(1,Math.round(art.width*scale)),Math.max(1,Math.round(art.height*scale)));
  ctx.drawImage(art,0,0,source.width,source.height);
  dot(ctx,point.x*source.width,point.y*source.height);
  el('position').textContent=Math.round(point.x*100)+'% across · '+Math.round(point.y*100)+'% down';
  invalidateSheet();
  let limited=0;
  for (const card of cards) {
    const crop=panelCrop(art,format,card.dataset,mark,point);
    const canvas=card.querySelector('canvas');
    const view=paint(canvas,width,height);
    view.drawImage(art,crop.x,crop.y,crop.width,crop.height,0,0,width,height);
    if(el('guides').checked) guide(view,crop);
    if (crop.limited) limited++;
    const info=card.querySelector('figcaption small');
    info.textContent=Math.round(crop.width)+' × '+Math.round(crop.height)+' px of the source'+(crop.limited?' · At image edge':'');
    info.classList.toggle('edge',crop.limited);
  }
  const still=cards.every(card=>card.dataset.move==='still');
  el('test').textContent=limited ? 'The image ends before the marked point can reach the intended position. Try a different mark or format.' :
    still ? 'Both cameras hold. Compare what sits beside the subject in each frame.' :
    'Compare the cue with the end of the move. What would fall out of sight on a phone?';
}

function locate(x,y) {
  point.x=Math.max(0,Math.min(1,x));
  point.y=Math.max(0,Math.min(1,y));
  draw();
}

source.addEventListener('click',event=>{
  const box=source.getBoundingClientRect();
  locate((event.clientX-box.left)/box.width,(event.clientY-box.top)/box.height);
});
source.addEventListener('keydown',event=>{
  const keys={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};
  if (!Object.hasOwn(keys,event.key)) return;
  event.preventDefault();
  const [dx,dy]=keys[event.key];
  const step=event.shiftKey ? .05 : .01;
  locate(point.x+step*dx,point.y+step*dy);
});
el('reset').onclick=()=>locate(.5,.5);
el('format').onchange=el('guides').onchange=draw;
for(const button of document.querySelectorAll('button[data-mark]')) button.onclick=()=>{
  mark=button.dataset.mark;
  for(const option of document.querySelectorAll('button[data-mark]')) option.setAttribute('aria-pressed',String(option===button));
  draw();
};

function wrap(ctx,text,width) {
  const lines=[];
  let line='';
  for(const word of text.split(/\s+/u)) {
    const next=line?line+' '+word:word;
    if (ctx.measureText(next).width<=width) { line=next; continue; }
    if (line) lines.push(line);
    line='';
    for(const char of word) {
      if(ctx.measureText(line+char).width>width) {lines.push(line);line='';}
      line+=char;
    }
  }
  if(line) lines.push(line);
  return lines;
}

// Compose a clean proof from source pixels. Never draw the guide overlays,
// project title, original filename, asset tags, model messages or browser UI.
function contactSheet() {
  const format=el('format').value;
  const [w,h]=frames[format];
  const width=w<h?648:960;
  const height=Math.round(width*h/w);
  const include=el('include').checked;
  const canvas=globalThis.OffscreenCanvas?.prototype.convertToBlob ?
    new OffscreenCanvas(1,1) : document.createElement('canvas');
  const ctx=canvas.getContext('2d',{alpha:false});
  const font='24px system-ui, sans-serif';
  ctx.font=font;
  const text=cards.map(card=>include?wrap(ctx,card.querySelector('figcaption p').textContent,width):[]);
  const rows=Math.max(...text.map(lines=>lines.length));
  const top=120;
  const view=paint(canvas,width*2+96,height+top+32+rows*34);
  for(const [i,card] of cards.entries()) {
    const crop=panelCrop(art,format,card.dataset,mark,point);
    const x=32+i*(width+32);
    view.fillStyle=i?'#92e0e0':'#ffbf56';
    view.font='bold 30px system-ui, sans-serif';
    view.fillText(card.querySelector('h2').textContent,x,48);
    view.font=font;
    view.fillStyle='#d1e4e9';
    view.fillText(card.querySelector('.row small').textContent,x,88,width-62);
    view.fillStyle='#93b5c0';
    view.textAlign='right';
    view.fillText(mark==='start'?'On cue':'+2 s',x+width,48);
    view.textAlign='left';
    view.drawImage(art,crop.x,crop.y,crop.width,crop.height,x,top,width,height);
    view.fillStyle='#f6f5ee';
    text[i].forEach((line,n)=>view.fillText(line,x,top+height+35+n*34,width));
  }
  return canvas;
}

let previous;
let revision=0;
function invalidateSheet() {
  revision++;
  el('receipt').textContent='';
}
el('include').onchange=invalidateSheet;

async function encodeSheet(canvas) {
  let timer;
  try {
    const bytes=canvas.convertToBlob ? canvas.convertToBlob({type:'image/png'}) :
      new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    return await Promise.race([bytes,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),12000);})]);
  } finally {
    clearTimeout(timer);
  }
}

el('download').onclick=async()=>{
  const button=el('download');
  const status=el('receipt');
  const requested=revision;
  const label=mark==='start'?'on-cue':'after-move';
  const captioned=el('include').checked;
  button.disabled=true;
  status.textContent='Preparing the PNG…';
  try {
    const blob=await encodeSheet(contactSheet());
    if(requested!==revision) {
      status.textContent='Framing or cues changed. Download again for the new settings.';
      return;
    }
    if(!blob) throw new Error('PNG unavailable');
    if(previous) URL.revokeObjectURL(previous);
    const link=document.createElement('a');
    link.download='film-and-play-'+label+(captioned?'-with-cues':'')+'.png';
    previous=link.href=URL.createObjectURL(blob);
    link.click();
    status.textContent=captioned?'Prepared a PNG with your two cues.':'Prepared a PNG without your cue lines.';
  } catch {
    status.textContent='Could not prepare this PNG. Try again or choose a smaller format.';
  } finally {
    button.disabled=false;
  }
};

window.addEventListener('pagehide',event=>{
  if (!event.persisted) {
    art?.close();
    if(previous) URL.revokeObjectURL(previous);
  }
});

async function start() {
  const plate=el('plate');
  const bytes=Uint8Array.from(atob(plate.content.textContent),char=>char.charCodeAt(0));
  const blob=new Blob([bytes],{type:plate.dataset.type});
  plate.remove();
  art=await createImageBitmap(blob);
  draw();
  el('loading').hidden=true;
  el('study').hidden=false;
}
start().catch(()=>{
  el('loading').textContent='This image could not be decoded here. Choose a different pinned still.';
});
