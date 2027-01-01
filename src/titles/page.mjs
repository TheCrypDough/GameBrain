import {moves,durations} from './motion.mjs';
import {width,height,themes,alignments,genres,fields} from './model.mjs';

const noun={card:'Title card',game:'Game menu',film:'Film opening'};
function motionPanel(){
  return `<section id="ot-p3" role="tabpanel" aria-labelledby="ot-t3" data-ot-motion hidden>
    <label>Reveal<select data-tm-move>${Object.entries(moves).map(([k,label])=>
      `<option value="${k}">${label}</option>`).join('')}</select></label>
    <label>Duration<select data-tm-time>${durations.map(n=>
      `<option value="${n}" ${n===4?'selected':''}>${n} seconds</option>`).join('')}</select></label>
    <label>Frame <output data-tm-read></output>
      <input type="range" data-tm-scrub min="0" max="95" value="48"></label>
    <div class="ot-watch"><button type="button" class="quiet" data-tm-play>Preview</button>
      <button type="button" class="quiet" data-tm-still>Show still</button></div>
    <p>The clip contains the title picture with no sound. The menu stays in the interactive file.</p>
    <p data-tm-help>Save the title to make an MP4.</p>
    <button type="button" class="action" data-tm-print hidden>Make title MP4</button>
    <progress data-tm-progress hidden aria-label="Rendering frames"></progress>
    <div class="ot-clips" data-tm-result hidden>
      <a data-tm-download download="title.mp4">Title MP4 ↓</a>
      <button type="button" class="quiet" data-tm-pin hidden>Pin this clip again</button>
      <button type="button" class="action" data-tm-cut>Make a title-only cut</button>
      <a data-tm-edit hidden>Open title-only cut →</a>
      <button type="button" class="action" data-tm-join hidden>Cut title and film together</button>
      <a data-tm-full hidden>Open title and film →</a>
    </div>
    <p role="status" data-tm-note></p>
    <div class="ot-made" data-tm-list hidden><h2>Saved clips</h2><div></div></div>
  </section>`;
}
function gameReview(home,saved,builds,e,media){
  if(!builds)return '';
  const label=('Opening '+saved.number+' · '+saved.design.title).slice(0,80).toWellFormed();
  return `<section class="ot-build" data-ot-game>
    <h2>Play on Canvas</h2>
    <p>Keep this version private. Start a run, return to the title, ${['game','film'].includes(media)?'then ask the team about the first decision.':'then compare your first moves.'} Publishing is separate.</p>
    ${builds.map(b=>`<a href="${home}/canvas?revision=${e(b.id)}">Play ${e(b.label)} →</a>`).join('')}
    <details ${builds.length?'':'open'}><summary>${builds.length?'Keep another revision':'Private revision'}</summary>
      <div><label>Revision name<input type="text" maxlength="80" data-ot-label
        value="${builds.length?'':e(label)}" placeholder="Name this playtest"></label>
        <button type="button" data-ot-build class="action">Save game to Canvas</button></div>
      <p role="status" data-ot-message></p>
    </details>
  </section>`;
}

function delivery({saved,base,home,builds,project},e){
  if(!saved)return '';
  const {picture,number,design}=saved;
  const url=base+'/'+saved.id;
  const label=design.kind==='game'?'game':'film';
  const play=design.kind!=='card';
  return `<section class="ot-export" data-ot-export>
    <h2>Opening ${number} · ${e(design.title)}</h2>
    <p>${play?(design.kind==='game'?'Play opens this exact level and its game assets.':'Watch film includes the entire selected video, including its audio and file metadata.')+
      ' The file also includes your title picture, visible text and credits. Check permissions before sharing.':'This picture is pinned in your private Library. Use it on your home or choose a game or film for a new opening.'}</p>
    <nav>
      ${play?`<a class="action" href="${url}/start.html" download>Download ${label} with title ↓</a>`:''}
      <a href="/studio/library/assets/${picture.asset}/versions/${picture.id}/download" download>Title PNG ↓</a>
      <a href="${home}/project-art?image=${picture.id}">Try as project art</a>
      <button type="button" class="quiet" data-ot-animate>Animate title</button>
      <a href="${home}/art-direction/${picture.id}">Review artwork</a>
    </nav>
    ${gameReview(home,saved,builds,e,project.media)}
  </section>`;
}
export function titleContent(view,e){
  const {home,base,saved,design:d,images,games,movies,titles,name,next}=view;
  if(view.missing)return `<section class="ot-desk">
    <a href="${base}#ot-shelf">← Saved openings</a>
    <header><h1>Restore this opening</h1></header>
    <p>Pin each version below to ${e(view.project.title)}. Return here and reload to open the original design.</p>
    <div class="ot-list">${view.missing.map(m=>`<a target="_blank" rel="noopener"
      href="/studio/library/assets/${e(m.asset)}#version-${e(m.id)}">
      <span>${e(m.role)}</span>${e(m.title)} · ${e(m.label)} ↗</a>`).join('')}</div>
    <a class="action" href="${base}/${view.id}">Reload opening</a></section>`;
  const props={base,home,next,motion:view.motion,parent:saved?.id??null,design:d,picture:saved?.picture.id??null};
  const field=(key,label,hint='')=>`<label>${label}<input type="text" name="${key}" maxlength="${fields[key]}" dir="auto"
    ${key==='title'?'required':''} value="${e(d[key])}" placeholder="${hint}"></label>`;
  const option=(key,label,on)=>`<option value="${e(key)}"${on?' selected':''}>${e(label)}</option>`;
  const slide=(key,label,lo,hi)=>`<label>${label} <output data-ot-read="${key}">${d[key]}%</output>
    <input type="range" name="${key}" min="${lo}" max="${hi}" value="${d[key]}"></label>`;
  const opening=`<label>After the title<select name="target">
    ${option('card','Keep the picture only',d.kind==='card')}
    ${games.length?`<optgroup label="Play a saved level">${games.map(g=>option('game/'+g.id,
      (genres[g.genre]??'Level')+' · '+g.title+' · v'+g.version,d.kind==='game'&&d.target===g.id)).join('')}</optgroup>`:''}
    ${movies.length?`<optgroup label="Watch a pinned film">${movies.map(m=>option('film/'+m.id,m.title+' · '+m.label,d.kind==='film'&&d.target===m.id)).join('')}</optgroup>`:''}
  </select></label>`;
  return `<section class="ot-desk" data-title-studio="${e(JSON.stringify(props))}">
    <nav class="ot-return"><a href="${home}">← ${e(name)}</a><a href="#ot-shelf">Saved openings (${titles.length})</a></nav>
    <header><h1>Title Studio</h1><span data-ot-kind>${noun[d.kind]}</span></header>
    <form autocomplete="off" data-ot-form inert>
      <div class="ot-preview">
        <div class="ot-screen">
          <canvas data-ot-view width="${width}" height="${height}" role="img" aria-label="Title preview"></canvas>
          <div class="ot-player" data-ot-player hidden role="group" aria-label="Edit menu buttons">
            <button type="button" data-ot-play data-edit="target" aria-label="Edit start button"></button>
            <button type="button" data-ot-keys data-edit="help" aria-label="Edit Controls" hidden>Controls</button>
            <button type="button" data-ot-credit data-edit="credit" aria-label="Edit Credits" hidden>Credits</button>
          </div>
        </div>
        <div class="ot-strip">
          <span data-ot-draft>${saved?'Opening '+saved.number:'Private draft'}</span>
          <button class="quiet" type="button" data-ot-reset disabled>${saved?'Revert edits':'Reset design'}</button>
          <button class="action" data-ot-save type="submit">${saved?'Save new opening':'Save & pin title'}</button>
        </div>
        <p data-ot-status role="status"></p>
        ${delivery(view,e)}
        <p data-ot-how>Save a new title picture in the private Library. Select a level or film under <b>Opening</b> for a working start screen.</p>
      </div>
      <div class="ot-inspector">
        <div class="ot-tabs" role="tablist" aria-label="Edit opening">
          ${['Words','Look','Opening','Motion'].map((label,i)=>`<button type="button" role="tab" id="ot-t${i}" aria-controls="ot-p${i}" aria-selected="${i===0}" tabindex="${i===0?0:-1}">${label}</button>`).join('')}
        </div>
        <section id="ot-p0" role="tabpanel" aria-labelledby="ot-t0">
          ${field('title','Title','Your title')}
          <button type="button" data-ot-name="${e(name.slice(0,72).toWellFormed())}" class="ot-inline">Use project name</button>
          ${field('series','Above the title','Series or studio name')}
          ${field('line','Below the title','An invitation to the audience')}
          <p>Only add words you want viewers to see. Your production notes stay here.</p>
        </section>
        <section id="ot-p1" role="tabpanel" aria-labelledby="ot-t1" hidden>
          <label>Picture<select name="image">
            ${option('','Original landscape',d.image===null)}
            ${images.map(i=>option(i.id,i.title+' · '+i.label,d.image===i.id)).join('')}
          </select></label>
          ${!images.length?'<a href="/studio/library?kind=image" target="_blank" rel="noopener">Pin a picture in Library ↗</a>':''}
          <fieldset class="ot-styles"><legend>Treatment</legend>
            ${Object.entries(themes).map(([k,label])=>`<label>
              <canvas width="240" height="135" data-ot-look="${k}" aria-hidden="true"></canvas>
              <input type="radio" name="theme" value="${k}" ${d.theme===k?'checked':''}> ${label}</label>`).join('')}
          </fieldset>
          <label>Title position<select name="align">${Object.entries(alignments).map(([k,name])=>option(k,name,d.align===k)).join('')}</select></label>
          ${slide('strength','Shade',20,95)}
          <div class="ot-photo" data-ot-photo hidden>
            ${slide('zoom','Zoom',100,220)}${slide('x','Left to right',0,100)}${slide('y','Top to bottom',0,100)}
          </div>
        </section>
        <section id="ot-p2" role="tabpanel" aria-labelledby="ot-t2" hidden>
          ${opening}
          <p>After saving, download a single HTML file. Open it to test the buttons before sharing.</p>
          ${!games.length||!movies.length?`<p>${games.length?'':'<a target="_blank" rel="noopener" href="'+home+'/levels">Save a level ↗</a> '}
            ${movies.length?'':'<a target="_blank" rel="noopener" href="/studio/library?kind=video">Pin an MP4 or WebM up to 96 MiB ↗</a>'} Reopen this page to see new choices.</p>`:''}
          <div data-ot-guide hidden>${field('help','Controls','How should someone play?')}</div>
          ${field('credit','Credits','People, studios and licenses')}
          <p>Cards keep the title picture. Controls and credits appear in the player menu.</p>
        </section>
        ${motionPanel()}
      </div>
    </form>
    <section id="ot-shelf" class="ot-shelf"><h2>Saved openings</h2>
      ${titles.length?`<div class="ot-list">${titles.map(row=>`<a href="${base}/${row.id}" ${row.id===saved?.id?'aria-current="page"':''}>
        <span>${row.number} · ${noun[row.kind]}</span><strong dir="auto">${e(row.title)}</strong></a>`).join('')}</div>`:
      '<p>Each save keeps a separate version. Older openings will stay here.</p>'}
      ${saved?`<a href="${base}">New opening</a>`:''}
    </section>
    <script type="module" src="/titles/client.mjs"></script>
  </section>`;
}
