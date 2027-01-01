import {createHash} from 'node:crypto';
import {mediaURL,embed,sendMovie} from '../portable-film.mjs';

const esc=text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const hash=text=>"'sha256-"+createHash('sha256').update(text).digest('base64')+"'";
const style=`
  .op-menu,.op-film { width:min(100%,1152px);margin:0 auto;font:16px/1.45 system-ui,sans-serif;color:#f2f6ed; }
  .op-menu { min-height:100svh;display:flex;align-items:center;justify-content:center;flex-direction:column; }
  .op-menu[hidden],.op-film[hidden],#op-level[hidden] { display:none; }
  .op-menu img { display:block;width:100%;height:auto;max-height:72svh;object-fit:contain; }
  .op-menu nav { display:flex;justify-content:center;align-items:start;gap:8px 18px;flex-wrap:wrap;padding:20px 0; }
  .op-menu button,.op-film button,.op-return button,.op-menu summary,.op-return summary {
    box-sizing:border-box;cursor:pointer;font:600 1rem/1.4 system-ui;min-height:48px;padding:12px 20px;
    border:0;color:#f6f6e8;background:#222929;border-radius:4px; }
  .op-menu nav > * { min-width:0;max-width:100%; }
  .op-menu button { background:#fec469;color:#151916; min-width:148px; }
  .op-menu :focus-visible,.op-film :focus-visible,.op-return :focus-visible { outline:3px solid #95f6e0;outline-offset:3px; }
  .op-menu details[open] { flex:1 1 100%;width:100%;max-width:40rem; }
  .op-menu p { padding:0 20px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:1.05rem; }
  .op-film video { background:#04060a;display:block;width:100%;max-height:82svh;margin-bottom:12px; }
  .op-return { max-width:70rem;margin:8px auto;font:16px/1.5 system-ui; }
  .op-return summary { width:fit-content;min-height:44px;padding:10px 16px; }
  .op-return button { margin-top:10px;background:#333c3a; }
`;

function menu(d,bytes){
  const alt=[d.series,d.title,d.line].filter(Boolean).join(' · ');
  const info=(label,text)=>text?`<details><summary>${label}</summary><p dir="auto">${esc(text)}</p></details>`:'';
  return `<main class="op-menu" aria-label="Opening">
    <img width="1280" height="720" alt="${esc(alt)}" src="data:image/png;base64,${bytes.toString('base64')}">
    <nav aria-label="Start"><button type="button" id="op-start" disabled>${d.kind==='film'?'Watch film':'Play'}</button>
    ${info('Controls',d.help)}${info('Credits',d.credit)}</nav></main>`;
}

export function levelOpening(design,bytes){
  return {title:design.title,style,menu:menu(design,bytes),begin:`
    await new Promise(start=>{
      const play=document.getElementById('op-start');
      play.disabled=false;
      play.onclick=()=>{
        document.querySelector('.op-menu').remove();
        document.getElementById('op-level').hidden=false;
        document.getElementById('op-again').onclick=()=>window.location.reload();
        start();
      };
    });
  `,back:'<details class="op-return"><summary>Menu</summary><button type="button" id="op-again">End run and return to title</button></details>'};
}

function watch(){
  const start=document.getElementById('op-start');
  const cover=document.querySelector('.op-menu'),film=document.querySelector('.op-film');
  const video=film.querySelector('video'),note=film.querySelector('p');
  const back=film.querySelector('button');
  const problem=()=>{note.textContent='Use the video controls to play. If playback fails, try a browser that supports this video format.';};
  video.onerror=problem;
  start.disabled=false;
  start.onclick=()=>{
    if(!video.src)video.src=mediaURL(document.querySelector('[data-media]'),video.dataset.mime);
    cover.hidden=true;film.hidden=false;video.focus();
    video.play().catch(problem);
  };
  back.onclick=()=>{
    video.pause();video.currentTime=0;
    film.hidden=true;cover.hidden=false;start.focus();
  };
}

export async function filmOpening(response,saved,bytes,chunks,check,verify){
  const {design,film}=saved;
  const script=`${mediaURL.toString()}\n(${watch.toString()})();`.replace(/\r\n?/gu,'\n');
  const styles='body{margin:0 14px;color:#efeee6;background:#0d1010}'+style;
  const policy=`default-src 'none'; script-src ${hash(script)}; style-src ${hash(styles)}; media-src blob:; img-src data:; base-uri 'none'; form-action 'none'`;
  async function* file(){
    yield `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="viewport" content="width=device-width,initial-scale=1">
      <title>${esc(design.title)}</title><style>${styles}</style></head><body>
      ${menu(design,bytes)}<section class="op-film" hidden>
        <video controls playsinline tabindex="0" data-mime="${film.preview}" aria-label="${esc(design.title)}"></video>
        <button type="button">Back to title</button><p role="status"></p></section>`;
    for await(const piece of embed({path:'picture'},chunks)){
      check();
      yield piece;
    }
    verify();
    yield `<script>${script}</script></body></html>`;
  }
  return sendMovie(response,{id:saved.number},file());
}
