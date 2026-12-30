import {randomUUID} from 'node:crypto';
import {placementQuestion} from './placement-note.mjs';
import {webBuildFingerprint} from '../web-build.mjs';

const choices=['A','B'];
const target=(base,view,key)=>view.sceneSet?
  `${base}/content/scenes/${view.sceneSet.id}/edit?crew=${view.id}&amp;moment=${key}#scene-${view.sceneSet.slot+1}`:
  `${base}/revisions/${view.revision}/cinematics?cutTeam=${view.id}&amp;moment=${key}`;

export function intercutForm(settings,e,clipOptions,clipPreview){
  const {source,current,clips,incoming,canCompare,trial,retryExit}=settings;
  if(!canCompare||!clips.length||trial||retryExit)return '';
  const events=[...source.events.keys()];
  const first=Math.max(0,events.indexOf(settings.fromSet?.event));
  const second=settings.fromSet?.event?(first+1)%events.length:1;
  const event=(key,chosen)=>`<label>Moment ${key}<select name="${key.toLowerCase()}" required>
    ${[...source.events].map(([id,name],i)=>`<option value="${e(id)}"${i===chosen?' selected':''}>${e(name)}</option>`).join('')}
    </select></label>`;
  return `<details class="panel" data-cut-plan><summary>Where should the scene play?</summary>
    <p>Give the film and game teams two moments to compare. They can also recommend keeping control at both.</p>
    <form method="post">
      <input type="hidden" name="intent" value="intercut">
      <input type="hidden" name="requestId" value="${randomUUID()}">
      <input type="hidden" name="snapshot" value="${webBuildFingerprint(current.build)}">
      <label>Pinned scene<select name="video" required>
        <option value="">Choose a scene</option>
        ${clipOptions(settings,incoming)}
      </select></label>
      ${clipPreview}
      ${event('A',first)}${event('B',second)}
      <label>What happens in the scene?<textarea rows="3" name="description" maxlength="200" required placeholder="The pilot sees an empty dock. The player should suspect a trap."></textarea></label>
      <label>What must still be true if the player skips? <small>Optional</small>
        <input name="continuity" maxlength="120" placeholder="The pilot knows the dock is empty."></label>
      <p class="meta">The team gets both event labels and what you write here. Your answer sets the continuity fact for review. The video stays here. Save other edits before you leave.</p>
      <button class="quiet">Prepare a crew discussion →</button>
    </form>
  </details>`;
}

const matchNames={both:'A and B',first:'Saved game and A',second:'Saved game and B'};

function discuss(view,mode,pair,e){
  return `<details class="ws-playback">
    <summary>Ask the crew about this result</summary>
    <form method="post" data-moment-note data-parent="${view.id}" data-request-id="${randomUUID()}" data-comparison="${pair.id}">
      <label>Your private notes<textarea readonly data-words rows="3" dir="auto">${e(pair.observations)}</textarea></label>
      <button type="button" data-use>Use selected words</button>
      <button type="button" data-clear hidden>Remove excerpt</button>
      <p>Highlight up to 240 characters or leave the excerpt empty.</p>
      <strong>The crew will see</strong>
      <p>${e(placementQuestion(mode,pair))}</p>
      <blockquote data-quote dir="auto">No excerpt selected.</blockquote>
      <label>Your question<input name="question" required maxlength="120" value="What does a player still need to know if they skip the scene?"></label>
      <p>The earlier brief and assignments carry forward. The video, unselected notes and previous replies stay here.</p>
      <button class="ws-main" type="submit">Prepare a new discussion</button>
      <p role="status"></p>
    </form>
  </details>`;
}

function playbackPanel(base,view,e){
  const note=view.playback;
  return `<div class="ws-match">
    <h2>Your playthrough</h2>
    <p><strong>${e(note.decision)}</strong></p>
    ${note.quote?`<blockquote dir="auto">${e(note.quote)}</blockquote>`:''}
    <p dir="auto">${e(note.question)}</p>
    <div class="ws-line">
      ${view.revised?'':`<a href="${base}/canvas?studioWork=workflow.${view.id}#handoff" class="ws-main">Review crew handoff →</a>`}
      <a href="${base}/comparisons/${note.comparison}">Play both again</a>
      <a href="${base}/workspace/${note.workflow}#play-moments">Original discussion</a>
    </div>
    ${view.replies.length?'':'<p>Review the message and models in Canvas before sending.</p>'}
  </div>`;
}

function pairPanel(base,view,e){
  const desk=view.desk;
  if(!desk)return '';
  const {pairs,available,game,full,busy}=desk;
  const saved=Object.entries(pairs).map(([mode,pair])=>{
    const pick={baseline:mode==='both'?'A':'Saved game',candidate:mode==='first'?'A':'B',equivalent:'Equivalent',inconclusive:'Needs another check'};
    return `<div class="ws-cut-pick"><a href="${base}/comparisons/${pair.id}">Play ${matchNames[mode]} →</a>
      ${pair.verdict?`<p><strong>Your verdict · ${pick[pair.verdict]}</strong> ${e(pair.observations??'')}</p>
        ${view.revised?'':discuss(view,mode,pair,e)}`:''}</div>`;
  }).join('');
  return `<div class="ws-match" id="play-moments">
    <h2>Compare in play</h2>
    ${saved}
    ${available.length?`<form method="post" action="${base}/revisions/${view.revision}/cinematics">
      <input type="hidden" name="intent" value="play-moments">
      <input type="hidden" name="workflow" value="${view.id}">
      <input type="hidden" name="snapshot" value="${game}">
      <label>Which versions?<select name="mode">${available.map(key=>`<option value="${key}">${matchNames[key]}</option>`).join('')}</select></label>
      <button class="action">Make playable comparison</button>
    </form>
    <p>Try each route before deciding. Studio saves private versions for new placements and reuses them next time. Your saved game stays as it is.</p>`:''}
    ${full?'<p>All twelve events have a film. Edit one version to free a moment.</p>':busy.length?`<p>${busy.join(' and ')} already ${busy.length===1?'has':'have'} a clip. Open the moment above to review a replacement.</p>`:''}
  </div>`;
}

function recommendation(row,view,e,canCorrect,open){
  const {v,old,changed}=row;
  const held=row.exact&&v.craft==='Continuity'&&v.detail===view.continuity&&v.detail;
  const challenge=canCorrect?`<button type="button" class="ws-cut-reply"
    data-correct-task="${v.task}" data-correct-stamp="${v.stamp}"
    data-correct-author="${e(v.name)}" data-correct-quote="${e(v.reason)}">Question this assumption</button>`:'';
  return `<details class="ws-vote"${open?' open':''}${changed?' data-moved':''}>
    <summary>
      <span class="ws-position">${e(v.moment)}</span>
      <span class="ws-opinion">
        <strong>${e(v.name)}</strong>
        ${old?`<span class="ws-history-line">${changed?'Changed from '+e(old.moment):'Same choice'}</span>`:''}
        <span class="ws-reason" dir="auto">${e(v.reason)}</span>
      </span>
    </summary>
    <div class="ws-vote-detail">
      ${v.detail?`<p dir="auto"><strong>${held?'Your continuity fact':e(v.craft)}</strong> · ${e(v.detail)}</p>`:''}
      ${old?`<div class="ws-old-vote">
        <strong>Before your follow-up · ${e(old.moment)} → ${e(v.moment)}</strong>
        <p dir="auto">${old.reason===v.reason?'Same reason.':e(old.reason)}</p>
        ${old.detail&&old.detail!==v.detail?`<p dir="auto">${e(old.craft)} · ${e(old.detail)}</p>`:''}
      </div>`:''}
      ${challenge}
    </div>
  </details>`;
}

function responses(view,e,canCorrect){
  if(!view.replies.length)return '';
  return view.replies.map(({voices,exact},index)=>{
    const rows=voices.map(v=>{
      const old=exact&&view.prior?.voices.find(other=>other.role===v.role);
      return {v,old,exact,changed:Boolean(old&&old.moment!==v.moment)};
    });
    const moves=rows.filter(row=>row.changed).length;
    const overlaps=rows.filter(row=>row.old).length;
    const tally=[...choices,'Neither'].map(k=>`<span>${k} <b>${voices.filter(v=>v.moment===k).length}</b></span>`).join('');
    const count=!overlaps?`${voices.length} ${voices.length===1?'recommendation':'recommendations'}`:
      moves?`${moves} of ${overlaps} changed their choice`:`${overlaps} kept their choice`;
    const ordered=rows.sort((a,b)=>Number(b.changed)-Number(a.changed));
    const group=`<div class="ws-vote-head"><strong>${count}</strong><div class="ws-tally">${tally}</div></div>
      ${ordered.map((row,i)=>recommendation(row,view,e,canCorrect,i===0)).join('')}`;
    return index===0?group:`<details class="ws-past"><summary>Earlier recommendations · ${voices.length}</summary>${group}</details>`;
  }).join('');
}

export function intercutPanel(base,view,e,canCorrect=false){
  if(!view)return '';
  const replies=responses(view,e,canCorrect);
  return `<section class="ws-next ws-intercut"${view.playback?' id="crew-playback"':''} aria-label="Compare moments">
    <div class="ws-cut-direction">
      <h2>Where would you give up control?</h2>
      <p>${view.sceneSet?'Open either trigger as a draft, then try the return hint. You can leave the set unchanged.':'Try the same scene at either moment, or keep playing.'}</p>
      ${replies?`<p class="ws-scene-line" dir="auto">${e(view.brief.split('\n')[0])}</p>`:''}
      <div class="ws-cut-choices">${choices.map(k=>`<a data-cut-try="${k}" href="${target(base,view,k)}"><strong>${k}</strong> ${e(view.options[k].label)} →</a>`).join('')}</div>
      ${view.continuity?`<div class="ws-held"><strong>Keep after watching or skipping</strong>
        <p dir="auto">${e(view.continuity)}</p><small>Check both returns against this fact. The game rules stay unchanged.</small></div>`:''}
      ${replies?`<a class="ws-jump-crew" href="#cut-replies">See the crew’s recommendations ↓</a>`:''}
      ${view.sceneSet?`<a href="${base}/content/scenes/${view.sceneSet.id}#scene-${view.sceneSet.slot+1}">View the original scene set</a>`:
        view.playback?playbackPanel(base,view,e):pairPanel(base,view,e)}
      ${view.sceneSet?'':`<a href="${base}/canvas?revision=${view.revision}">Play the saved version unchanged</a>`}
    </div>
    ${replies?`<div class="ws-votes" id="cut-replies">
      <h2>What the crew recommends</h2>
      <p>The team used your brief. Open a recommendation to check the reasoning.</p>
      ${replies}
    </div>`:''}
  </section>`;
}

export function tryPanel(base,{trial,previous},e){
  if(!trial)return previous?.placement?`<p><a href="${base}/workspace/${e(previous.placement.workflow)}">Reopen the discussion for moment ${e(previous.placement.moment)}</a></p>`:'';
  const other=trial.moment==='A'?'B':'A';
  return `<article data-cut-trial>
    ${trial.continuity?`<p><strong>Keep after watching or skipping</strong> · ${e(trial.continuity)}</p>`:''}
    <p><strong>Trying ${trial.moment} · ${e(trial.options[trial.moment].label)}</strong><br>
      ${trial.replacing?'This replaces the video at that event. ':''}Review the selection below. Save to play it as a new private revision.</p>
    <p><a href="${target(base,trial,other)}">Try ${other} instead</a> ·
      <a href="${base}/workspace/${trial.id}">Crew discussion ${trial.version}</a></p>
    <p class="meta">Switching starts from the saved revision and drops unsaved changes.</p>
  </article>`;
}
