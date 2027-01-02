import {randomUUID} from 'node:crypto';
import {decisions,stages} from './takes.mjs';

const seconds=n=>Number((n/1000).toFixed(3))+' s';

// Keep files, raw prompts and unregistered directions off the comparison.
function appearances(groups){
  return Array.from(groups,([code,rows])=>[code,rows.map(({item,entry})=>({
    item:{entry:item.entry,code:item.code,cue:item.cue},
    name:entry.name,state:entry.state,revision:entry.revision,pinned:!!item.file?.pinned
  }))]);
}

function slot(view,{shot,number,take,record,candidate:c,missingPin,groups},e){
  const {root,board}=view;
  const video=shot.video;
  const mark=record?.review.mark_ms??c?.mark_ms;
  const clip=c?{id:c.file,asset_id:c.asset_id,start:c.start_ms,end:c.end_ms}:video;
  const play=clip&&!missingPin;
  const origin=c||record?.row;
  const slate=origin?.slate;
  const ref=take?.reference_id||c?.reference_id;
  const note=record?.review.note||c?.note;
  const log=root+'/content/takes/'+board.id+'/'+(origin?.version||board.version)+'/'+shot.id;
  const kind=missingPin?'Pin missing':video?'On board':c?stages[c.stage]:'No keeper';
  const url=play?'/studio/library/assets/'+clip.asset_id+'/versions/'+clip.id+'/preview':'';
  const test=origin?.stage==='test';
  return `<li data-slot="${number}" ${test?'data-test':''} data-set="${e(ref||'')}" data-looks="${e(JSON.stringify(appearances(groups)))}" data-kind="${video?'board':c?c.stage:'gap'}"
    ${play?`data-src="${e(url)}" data-in="${clip.start}" data-out="${clip.end}"`:''}>
    <div class="kr-line">
      <span class="kr-index">${String(number).padStart(2,'0')}</span>
      <div><b dir="auto" data-name>${e(shot.title)}</b>
        <small>${kind}${video&&test?' · Motion test':''}${slate?' · '+e(slate):''}${clip?' · '+seconds(clip.end-clip.start):''}</small></div>
      ${play?`<button type="button" class="quiet" data-solo aria-label="Play shot ${number}">Play</button>`:''}
    </div>
    ${c?`<label><input type="checkbox" value="${c.review_id}" autocomplete="off">Include ${test?'motion test':'take'}<span class="mc-sr"> for shot ${number}</span></label>`:''}
    ${missingPin?`<a href="/studio/library/assets/${e(clip.asset_id)}#version-${e(clip.id)}">Find this version</a>`:''}
    ${take&&take.revision!==take.latest?`<small class="mc-warn">Newer decision · ${decisions[take.status]}</small>`:''}
    ${clip?`<details><summary>Trim${note?' & note':''}${ref?' · References':''}</summary>
      <small>Source ${seconds(clip.start)} → ${seconds(clip.end)}${origin?' · Logged on v'+origin.version:''}</small>
      ${note?`<p dir="auto">${e(note)}</p>`:''}
      ${play&&mark!=null?`<button type="button" class="quiet" data-mark="${mark}">Watch from +${seconds(mark)}</button>`:''}
      <div class="mc-links">
        ${ref?`<a href="${root}/content/references/${ref}#review">Original references</a>`:''}
        <a href="${log}${origin?'#take-'+(c?.id||take.id):''}">Take log</a>
      </div></details>`:`<a href="${log}">Find a take</a>`}
  </li>`;
}

function editAction({board,root,edit},e){
  const link=root+'/content/storyboards/'+board.id+'/'+board.version;
  if(edit.cutId)return `<div class="kr-edit"><a class="action" href="${root}/content/cuts/${edit.cutId}">Open rough cut →</a>
    <small>You’re watching board v${board.version}. Edits made in the rough cut are separate.</small></div>`;
  if(edit.reason)return `<div class="kr-edit"><small>${e(edit.reason)}</small>
    <a class="kr-return" href="${link}/rehearse">Rehearse this version →</a></div>`;
  return `<form class="kr-edit" method="post" action="${link}/rough-cut">
    <button class="action">Create rough cut</button>
    <small>Start with these exact trims. Edit the timing and sound separately from the board.</small>
  </form>`;
}

export function keeperPage(view,e){
  const {board,root,path,shots,latest}=view;
  const ready=shots.filter(s=>s.candidate);
  const full=ready.filter(s=>s.candidate.stage==='finish');
  return `<link rel="stylesheet" href="/register/matches.css">
    <link rel="stylesheet" href="/register/keepers.css">
    <section class="mc kr" data-keepers>
      <nav class="mc-links"><a href="${path}#shoot">← Shoot progress</a><a data-saved-board href="${root}/content/storyboards/${board.id}/${board.version}">Storyboard v${board.version}</a></nav>
      <h1>${view.waiting?'Screen keepers':'Screen board'}</h1>
      <p><bdi>${e(board.title)}</bdi> · v${board.version}. ${ready.length?'Try the latest keeper in each open shot. Existing trims stay in place.':'Play the pinned clips in shot order.'}
        ${latest!==board.version?`<a href="${view.base}/${board.id}/${latest}?keepers=1">Open v${latest} →</a>`:''}</p>
      <div class="kr-grid">
        <section class="kr-deck" id="screening" aria-label="Screening monitor">
          <div data-screen><span>Press Play on a shot or screen your selection</span></div>
          <div class="kr-transport">
            <button type="button" class="quiet" data-pause disabled>Pause</button>
            <input type="range" aria-label="Position in shot" min="0" max="1" value="0" disabled>
            <button type="button" class="quiet" data-sound disabled>Unmute</button>
          </div>
          <div class="kr-now"><span role="status">No clips loaded</span><output aria-live="off" aria-label="Time in shot"></output></div>
          <div class="kr-tape" aria-label="Screening order"></div>
          <div class="kr-line">
            <button type="button" data-play disabled>${view.waiting?'Screen selection':'Play sequence'}</button>
            <button type="button" class="quiet" data-next disabled>Next</button>
          </div>
          <p data-count></p>
          ${ready.length?`<form data-place method="post" action="${path}?keepers=1">
            <input type="hidden" name="request" value="${randomUUID()}">
            <input type="hidden" name="selected" value="" autocomplete="off">
            <button disabled>Place selected keepers</button>
            <small>Fills open shots in a new version. You can return to v${board.version}.</small>
          </form>`:editAction(view,e)}
        </section>
        <section aria-label="Shot choices">
          <div class="kr-picks">
            ${full.length?`<button type="button" class="quiet" data-full>Select full takes · ${full.length}</button>`:''}
            ${ready.length?'<button type="button" class="quiet" data-clear>Clear picks</button>':''}
          </div>
          <section class="kr-check" aria-label="Look for continuity changes">
            <div data-report aria-live="polite"></div>
            <div data-findings></div>
          </section>
          <ol>${shots.map(row=>slot(view,row,e)).join('')}</ol>
          <a class="kr-return" href="#screening">Back to screening ↑</a>
        </section>
      </div>
      <script type="module" src="/register/keepers.js"></script>
    </section>`;
}
