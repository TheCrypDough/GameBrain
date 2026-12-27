import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {mediaURL} from '../portable-film.mjs';
import {frameTime} from '../frame-notes/notes.mjs';
import {listeningDeck,readListeningNote,noteReader} from './reel-listen.mjs';

const hash=text=>createHash('sha256').update(text).digest('base64');
const normalize=text=>text.replace(/\r\n?/gu,'\n');
const escape=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

export function noteForm(){
  return `<details class="listening-note">
    <summary>Open a note file</summary>
    <label>Choose the returned JSON
      <input type="file" data-note-file accept=".json,application/json">
    </label>
    <small>Read here only. This file won’t change your edit.</small>
    <p role="status" data-note-status></p>
    <p data-note-text dir="auto"></p>
    <button type="button" class="quiet" data-note-frame hidden></button>
  </details>`;
}

// This function is serialized into the private file. No storage, remote
// services or access to the host Studio are needed to play or mark a frame.
function wireCopy({frames,starts,pair,changes}){
  const get=s=>document.querySelector(s);
  const switcher=get('[data-switch]');
  const player=listeningDeck(get('main'),()=>true,(i,at,video)=>{
    get('progress').value=at;
    for(const [index,button] of shots.entries()){
      const here=at>=starts[index]&&at<(starts[index+1]??frames);
      if(here)button.setAttribute('aria-current','true');
      else button.removeAttribute('aria-current');
    }
    get('[data-start]').textContent='Play '+(i?'B':'A')+' from start';
    switcher.dataset.side=i?'b':'a';
    get('[data-mark]').disabled=!!video.error||!video.readyState;
  });
  const shots=[...document.querySelectorAll('[data-shot]')];
  for(const [i,node] of document.querySelectorAll('script[data-media]').entries()){
    const url=mediaURL(node,'video/mp4');
    const link=get('[download="'+node.dataset.media+'"]');
    link.href=url;
    player.load(i,url);
  }
  function showPicture(){
    const video=player.current();
    const box=video.getBoundingClientRect();
    if(box.top<0||box.bottom>innerHeight){
      video.focus({preventScroll:true});
      video.scrollIntoView({block:'start'});
    }
  }
  noteReader(get('main'),player,()=>pair,showPicture);
  player.seek(0);
  for(const [i,btn] of shots.entries())btn.onclick=()=>{player.seek(starts[i]);showPicture()};
  get('[data-start]').onclick=()=>{player.seek(0,true);showPicture()};
  function step(delta){player.seek(player.position().frame+delta)}
  get('[data-next]').onclick=()=>step(1);
  get('[data-prev]').onclick=()=>step(-1);
  for(const [i,btn] of document.querySelectorAll('[data-cue]').entries())
    btn.onclick=()=>{player.seek(changes[i].frame-12,true);showPicture()};
  document.addEventListener('keydown',event=>{
    if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||
      event.target.closest('input,textarea,button,select,video,[contenteditable]'))return;
    const key=event.key.toLowerCase();
    if(key==='a'||key==='b')player.switchTo(Number(key==='b'));
    else if(key==='arrowleft'||key==='arrowright')step(key==='arrowleft'?-1:1);
    else return;
    event.preventDefault();
  });
  const mark=get('[data-mark]'),note=get('textarea'),save=get('[data-save]');
  const state=get('[data-status]');
  let anchor;
  function writing(){
    state.textContent='';
    save.disabled=!note.value.trim();
  }
  mark.onclick=()=>{
    player.current().pause();
    anchor=player.position();
    player.seek(anchor.frame);
    get('[data-response]').hidden=false;
    get('[data-anchor]').textContent='Mix '+anchor.mix+' · F'+anchor.frame;
    mark.textContent='Move mark here';
    writing();
    note.focus();
  };
  get('[data-return]').onclick=()=>{
    player.current().pause();
    player.switchTo(anchor.mix==='A'?0:1);
    player.seek(anchor.frame);
    showPicture();
  };
  note.oninput=writing;
  save.onclick=()=>{
    const body=note.value.trim();
    if(!anchor||!body)return;
    const data={kind:'gamebrain-listening-note',version:1,pair,...anchor,body};
    const link=document.createElement('a');
    link.download='mix-'+anchor.mix+'-frame-'+anchor.frame+'.json';
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));
    link.href=url;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    state.textContent='Return the JSON file to the editor yourself. No message was sent.';
  };
  window.addEventListener('pagehide',()=>player.current().pause());
}

// Only values derived from verified plan structure and cue numbers appear
// in markup. Never include the storyboard, source paths or rehearsal labels.
export function listeningPage(review){
  const {frames,starts,format,changes}=review;
  const css=normalize(readFileSync(new URL('./listening-copy.css',import.meta.url),'utf8'));
  const config=JSON.stringify(review).replaceAll('<','\\u003c');
  const code=normalize([frameTime,mediaURL,listeningDeck,readListeningNote,noteReader,wireCopy].map(fn=>fn.toString()).join('\n')+
    '\nwireCopy('+config+');');
  const policy=`default-src 'none'; media-src blob:; style-src 'sha256-${hash(css)}'; script-src 'sha256-${hash(code)}'; base-uri 'none'; form-action 'none'`;
  const intro=`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Listening copy · GameBrain</title>
<style>${css}</style>
</head>
<body>
<main class="${format==='portrait'?'portrait':'landscape'}" data-frames="${frames}">
  <header>
    <div><svg width="36" height="24" viewBox="0 0 36 24" aria-hidden="true">
      <path d="M2 10v4m5-9v14m6-11v8m6-14v20m6-15v10m6-7v4" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    </svg>GameBrain</div>
    <span>Private listening copy</span>
  </header>
  <section class="picture" aria-label="Film">
    <div class="ms-listen-stage"></div>
    <progress value="0" max="${Math.max(1,frames-1)}" aria-label="Playback frame"></progress>
    <div class="step">
      <button type="button" data-prev aria-label="Previous frame">−1</button>
      <span data-position></span>
      <button type="button" data-next aria-label="Next frame">+1</button>
    </div>
    <p data-mix-status role="status"></p>
  </section>
  <section class="desk" aria-labelledby="title">
    <h1 id="title">Two mixes, one cut</h1>
    <p class="lead">Play the scene. Switch at the same frame or listen again from the top.</p>
    <div class="switch" role="group" data-switch aria-label="Soundtrack">
      <button type="button" data-mix="0" aria-pressed="true">Mix A</button>
      <button type="button" data-mix="1" aria-pressed="false">Mix B</button>
    </div>
    <button class="play" type="button" data-start>Play A from start</button>
    <div class="shots" role="group" aria-label="Jump to shot">
      ${starts.map((start,i)=>`<button type="button" data-shot>Shot ${i+1}<span>F${start}</span></button>`).join('')}
    </div>
    <div class="mark">
      <button type="button" data-mark disabled>Mark this frame</button>
      <span>24 fps</span>
    </div>
    <div data-response hidden>
      <div class="mark">
        <strong data-anchor></strong>
        <button data-return type="button">Go to mark</button>
      </div>
      <label>What would you keep or change?
        <textarea rows="3" maxlength="800" placeholder="I heard…" spellcheck="false"></textarea>
      </label>
      <button type="button" data-save disabled>Save note file</button>
      <small>Only the file keeps your note. Closing this page clears the draft.</small>
      <p data-status role="status"></p>
    </div>
    <details>
      <summary>What changed?</summary>
      <p>Replay starts up to half a second before a change. Listen for what you notice in the picture when you switch.</p>
      ${changes.map(({shot,frame,a,b})=>`<section class="cue">
        <button type="button" data-cue>Replay shot ${shot} · F${frame}</button>
        <p><b>A</b> ${escape(a)}</p>
        <p><b>B</b> ${escape(b)}</p>
      </section>`).join('')}
    </details>
    ${noteForm()}
    <details>
      <summary>Controls and movie files</summary>
      <p>Use A and B to switch mixes and the arrow keys to step through frames when focus is outside the controls. The first picture is frame 0.</p>
      <p>This file plays locally. Both movie files travel with it.</p>
      <div class="downloads"><a download="A.mp4">Save A · MP4</a><a download="B.mp4">Save B · MP4</a></div>
    </details>
  </section>
  <noscript>Open this file in a browser with JavaScript enabled to compare the movies.</noscript>
</main>
`;
  return {intro,end:`<script>${code}</script></body></html>`};
}
