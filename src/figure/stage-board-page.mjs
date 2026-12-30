import {stageTiming} from './stage-board.mjs';
import {progressUrl} from '../manuscript/progress-page.mjs';
import {scriptHref} from '../screenplay/shots.mjs';

export function sourceLinks(root,source){
  if(!source)return '';
  const {script,choice,pin}=source;
  const link=(href,title)=>`<a href="${href}" target="_blank" rel="noopener">${title} ↗</a>`;
  const parts=[];
  if(pin)parts.push(link(progressUrl(root+'/manuscript',pin),pin.changed?'Earlier passage · v'+pin.version:'Follow this passage'));
  if(script)parts.push(link(scriptHref(root,script),(script.current?'Script':'Earlier script')+' v'+script.version+' · Scene '+(script.position+1)));
  if(choice)parts.push(link(root+'/story-lab/'+choice.take+'#film-a-choice',
    (choice.current?'Take ':'Earlier take ')+choice.version+' · Path '+(choice.arm==='left'?'A':'B')));
  return parts.length?`<nav class="fs-sources" aria-label="Production sources">${parts.join(' · ')}</nav>`:'';
}

export function stageLinks(root,id,frames,versions,e){
  const {lengths,fit,key}=stageTiming(id,frames);
  return `<div data-stage-board>
    <p>Try a wide shot, then two closer angles with stand-ins. Bring your own cast, set and sound on Film stage.</p>
    ${fit?`<p>Board · ${frames.join(' / ')} frames. Stage preview · ${lengths.join(' / ')} frames.
      The stage allows 3–240 frames per shot and 576 total. The original keeps its timing.</p>`:''}
    <a class="quiet" data-stage-board-open href="${root}/film-stage?board=${key}">${fit?'Try adjusted timing on Film stage':'Stage these shots in 3D'}</a>
    ${versions?.length?`<details><summary>Staged versions · ${versions.length}</summary>
      <ul>${versions.map(v=>`<li><a href="${root}/actors/${v.take}/stage/${v.id}"><bdi>${e(v.title||'Scene '+v.number)}</bdi>${v.title?' · Scene '+v.number:''}</a></li>`).join('')}</ul>
    </details>`:''}
  </div>`;
}

export function playerPass(base,links,e){
  if(!links)return '';
  const {takes,path}=links;
  const ready=takes.filter(v=>v.review);
  const label=v=>e(v.title)+' · Take '+v.version;
  const open=takes.filter(v=>!v.review);
  return `<details class="fs-pass" data-fs-pass>
    <summary>Give control to the player</summary>
    <p>These takes start from the same screenplay lines. Choose your last picture on the stage timeline. Skip holds that picture and restores the clue.</p>
    ${ready.length?`<label>Approved choices
      <select data-fs-pass-take>${ready.map(t=>`<option value="${t.id}" data-review="${t.review}">${label(t)}</option>`).join('')}</select>
    </label>
    <div class="ac-links">
      <a data-fs-pass-link class="ac-main" hidden target="_blank" rel="noopener">Review playable cut ↗</a>
      <a data-fs-pass-source target="_blank" rel="noopener">Check the choices ↗</a>
    </div>
    <p data-fs-pass-note></p>`:
    '<p>Approve a take in Story lab, then reopen this saved scene to choose the handoff.</p>'}
    ${open.map(v=>`<p><a href="${base}/story-lab/${v.id}" target="_blank" rel="noopener">Review <bdi>${label(v)}</bdi> ↗</a></p>`).join('')}
    ${path?`<a target="_blank" rel="noopener" href="${base}/story-lab/moment?path=${path}">Write another playable take ↗</a>`:''}
  </details>`;
}

function matchMenu(base,reference,match,options,e){
  if(!reference||!options||!match&&!options.length)return '';
  const open=base+'/film-stage?board='+reference.key;
  const label=row=>`${row.title?e(row.title)+' · ':''}Scene ${row.number} · ${e(row.lead)}`;
  const choices=options.filter(row=>row.id!==match?.id);
  return `<details data-fs-match>
    <summary>${match?'Using cast and set from scene '+match.number:'Reuse a cast and set'}</summary>
    ${match?`<a href="${base}/actors/${match.take}/stage/${match.id}" target="_blank" rel="noopener">View ${label(match)} ↗</a>
      <p><a href="${open}" data-fs-fresh>Start with stand-ins</a></p>`:''}
    <p>Bring the actors, costumes, set, lights and look into a fresh setup. This board supplies the timing and frame shape. Record voices and add sound here.</p>
    ${choices.length?`<form action="${base}/film-stage" method="get">
      <input type="hidden" name="board" value="${reference.key}">
      <label>Recent scenes<select name="match" required>
        <option value="">Choose a scene</option>
        ${choices.map(v=>`<option value="${v.take}.${v.id}">${label(v)}</option>`).join('')}
      </select></label>
      <button type="submit">Open with this cast and set</button></form>`:''}
  </details>`;
}

export function boardStrip(base,reference,saved,e,match,recent,source){
  if(!reference)return '';
  const {board,title,cues,fit}=reference;
  return `<section class="fs-board" data-fs-board aria-label="Storyboard reference">
    <div class="fs-board-row">
      <a href="${base}/content/storyboards/${board}/1#film-timing" target="_blank" rel="noopener"><bdi>${e(title)}</bdi> · Board v1 ↗</a>
      <small>${fit?'Adjusted preview':'Original timing'} · 24 fps</small>
    </div>
    ${sourceLinks(base,source)}
    ${matchMenu(base,reference,match,recent,e)}
    <div class="fs-board-row" role="group" aria-label="Jump to storyboard time">
      ${cues.map((cue,i)=>`<button type="button" data-fs-board-jump="${i}" aria-pressed="false" aria-label="Storyboard shot ${i+1}, frame ${cue.start+1}">0${i+1} · ${(cue.start/24).toFixed(2)}s</button>`).join('')}
    </div>
    <div data-fs-direction>
      <strong dir="auto" data-fs-board-title></strong>
      <p dir="auto" data-fs-board-picture></p>
      <p dir="auto" data-fs-board-sound></p>
    </div>
    <details>
      <summary>Compare directions${saved?' or prepare a crew note':''}</summary>
      <p>${saved||match?'':'Play the stand-ins, then try your own takes in Cast. Save to bring in the crew. '}
        The board follows its own clock from frame zero, even after you change the cuts. It supplies directions only.</p>
      ${cues.map((cue,i)=>`<div class="fs-board-text">
        <strong>0${i+1} · ${cue.original}f${fit?' → '+(cue.end-cue.start)+'f':''} · <bdi>${e(cue.title)}</bdi></strong>
        <p dir="auto">${e(cue.picture)}</p>${cue.notes?`<p dir="auto">${e(cue.notes)}</p>`:''}
        </div>`).join('')}
      ${saved?`<label>Copy a direction for the selected camera shot
        <textarea data-fs-board-line readonly rows="3"></textarea></label>
        <button data-fs-board-prepare>Use selection in crew note</button>
        <p role="status" data-fs-board-note>Highlight up to 132 characters. Review before sending.</p>`:''}
    </details>
  </section>`;
}
