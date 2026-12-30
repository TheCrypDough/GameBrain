import {stageLinks} from '../figure/stage-board-page.mjs';
import {scriptHref} from '../screenplay/shots.mjs';
import {progressUrl} from './progress-page.mjs';
import {filmShots} from './film.mjs';
import {filmClock} from '../director/clock.mjs';

export function formatChoice({base,chapter,film}){
  const options=[['film','Film only'],['play','Film and game']];
  return `<nav class="ms-format" aria-label="Adaptation type">
    ${options.map(([id,name])=>film===(id==='film')?`<span aria-current="page">${name}</span>`:
      `<a data-format="${id}" rel="noopener" href="${base}/${chapter.id}?format=${id}#adapt">${name}</a>`).join('')}
  </nav>`;
}

export function filmFieldsPage(crew,prior,e){
  const {board}=prior??{};
  const field=(name,max,value='')=>{
    const attrs=`name="${name}" required maxlength="${max}"`;
    const text=prior?e(value):value;
    return value.includes('\n')?`<textarea rows="2" ${attrs}>${text}</textarea>`:
      `<input ${attrs} value="${text}">`;
  };
  return `<section>
    <h3>Direct three shots</h3>
    <p>Describe the pictures and any sounds. Try the timing here, then add footage or more shots in Storyboards. Only your directions go on the board.</p>
    <label>Frame shape<select name="format"><option value="landscape">Landscape 16:9</option><option value="portrait"${board?.format==='portrait'?' selected':''}>Portrait 9:16</option></select></label>
    ${crew}
    <label>Film title${field('title',100,board?.title)}</label>
    <label>What should we feel by the end?<textarea rows="2" name="intent" required maxlength="1400">${board?e(board.intent):''}</textarea></label>
    ${filmShots.map(({name,hint,frames},i)=>`<fieldset class="ms-shot">
      <legend>Shot 0${i+1}</legend>
      <div class="ms-pair">
        <label>Shot name${field('name'+(i+1),80,board?.shots[i].title??name)}</label>
        <label>Frames at 24 fps<input type="number" inputmode="numeric" name="frames${i+1}" value="${prior?.frames[i]??frames}" min="1" max="1440" step="1" required></label>
      </div>
      <label>Picture<textarea name="picture${i+1}" rows="2" required maxlength="380" placeholder="${hint}">${board?e(board.shots[i].picture):''}</textarea></label>
      <label>Sound or transition · Optional<textarea name="notes${i+1}" rows="2" maxlength="240">${board?e(board.shots[i].notes):''}</textarea></label>
    </fieldset>`).join('')}
    <p data-film-total>24 frames make one second.</p>
    <button type="button" class="quiet" data-reel-open disabled>Preview timing</button>
  </section>`;
}

export function timingPlayer(editing,movie=''){
  return `<div data-film-player class="ms-reel">
    <div class="ms-reel-top"><span data-clock></span><span data-duration></span></div>
    ${movie}
    <div class="ms-picture" data-script-screen${movie?' hidden':''}>
      <span data-shot-title dir="auto"></span>
      <p data-shot-line dir="auto"></p>
      <p data-shot-sound dir="auto"></p>
    </div>
    <label>Timeline frame<input type="range" min="0" step="1" data-scrub value="0"></label>
    <div class="ms-reel-top">
      <button type="button" class="action" data-film-play${movie?' hidden':''}>Play</button>
      <button type="button" class="quiet" data-step="-1" aria-label="Previous frame">−1</button>
      <button type="button" class="quiet" data-step="1" aria-label="Next frame">+1</button>
      ${movie?'<button type="button" class="quiet" data-toggle-print>Show directions here</button>':''}
      ${editing?'<button type="button" class="quiet" data-edit-shot>Edit shot</button>':''}
    </div>
    <div role="group" aria-label="Go to shot" class="ms-cuts">
      ${filmShots.map((_,i)=>`<button type="button" class="quiet" data-cut="${i}"></button>`).join('')}
    </div>
    <small data-film-hint></small>
  </div>`;
}

export function filmPreview(){
  return `<dialog class="ms-preview ms-film" data-film-dialog aria-labelledby="film-title">
    <header><div><small data-reel-origin>Timing rehearsal · Unsaved</small>
      <h2 id="film-title" dir="auto">Film preview</h2></div>
      <button type="button" class="quiet" data-dismiss autofocus>Close</button>
    </header>
    <div data-versions hidden>
      <div role="group" aria-label="Compare film timings">
        <button type="button" data-version="crew">Crew proposal</button>
        <button type="button" data-version="mine">With my edits</button>
      </div>
      <p data-what-changed></p>
    </div>
    ${timingPlayer(true)}
    <div data-sound-pair hidden>
      <strong data-sound-owner aria-live="polite"></strong>
      <div class="ms-line">
        <button type="button" class="quiet" data-switch-sound></button>
        <button type="button" class="quiet" data-use-sound></button>
      </div>
      <p data-listen-for></p>
    </div>
    <footer data-reel-credit hidden><div><strong data-reel-role></strong><p data-reel-lesson></p></div>
      <button type="button" class="quiet" data-use-shot>Use picture</button>
    </footer>
  </dialog>`;
}

export function filmList({root,chapter,films},e){
  if(!films.length)return '';
  return `<details open id="film-boards"><summary>Film boards from v${chapter.version} · ${films.length}</summary>
    ${films.map(f=>`<div class="ms-line"><a href="${root}/content/storyboards/${f.id}#film-timing">
      ${e(f.title)} · Board v${f.version}${f.changed?' · Earlier approval':''}</a>
      <a href="${root}/manuscript/${chapter.id}/compare?board=${f.id}" aria-label="Compare passage for ${e(f.title)}">Compare passage</a></div>`).join('')}
  </details>`;
}



export function chapterFilmPanel(root,board,source,e){
  const {revision,version,decision,start,end,changed,frames}=source;
  const url=root+'/manuscript/'+revision+(changed?'':`?format=film&amp;decision=${decision}&amp;start=${start}&amp;end=${end}#adapt`);
  const from=source.choice;
  const {script}=source;
  const scene=script?`<a data-script-origin href="${scriptHref(root,script)}">Screenplay v${script.version} · Scene ${script.position+1} · Characters ${script.start+1}–${script.end}</a>${script.current?'':' · Earlier production choice'} · `:'';
  const link=scene+(from?`<a data-choice-origin href="${root}/story-lab/${from.take}#film-a-choice">Take ${from.version} · Path ${from.arm==='left'?'A':'B'}</a>${from.current?'':' · Earlier approval'}`:source.standalone?`<a href="${root}/story-lab/short">Direct another short film</a>`:
    `<a href="${url}">${changed?'Original chapter':'Source passage'} · v${version}</a> · <a href="${progressUrl(root+'/manuscript',source)}">Follow this passage</a>`);
  const notice=changed?'<p>The chapter approval changed. Check the source before using these directions again.</p>':'';
  if(!frames)return `<div id="film-timing">${link} · <a href="${root}/content/storyboards/${board.id}/1#film-timing">Original timing · Board v1</a>${notice}</div>`;
  const timing=filmClock(frames);
  return `<div class="ms ms-film-board">
    <div class="ms-line">${link}${source.standalone?'':`<a href="${root}/manuscript/${revision}/compare?board=${board.id}">Compare passage</a>`}</div>${notice}
    <details id="film-timing" data-saved-film data-format="${board.format}">
      <summary>Shot timing · Board v1 · ${timing.at(-1).end} frames</summary>
      ${timingPlayer(false)}
      <a class="action" href="${root}/content/storyboards/${board.id}/1/reel">${changed?'Earlier rehearsals':'Make a rehearsal MP4'}</a>
      ${stageLinks(root,board.id,frames,source.stages,e)}
      <noscript><p>Enable JavaScript to play through your directions.</p></noscript>
      <details><summary>Read all directions</summary><ol>
        ${board.shots.map((shot,i)=>`<li data-film-cue data-frames="${frames[i]}">
          <strong>F${timing[i].start}–${timing[i].end-1}</strong> · <b dir="auto">${e(shot.title)}</b>
          <p dir="auto">${e(shot.picture)}</p><span dir="auto">${e(shot.notes)}</span>
        </li>`).join('')}
      </ol></details>
    </details>
  </div><script type="module" src="/manuscript/film-client.mjs"></script>`;
}
