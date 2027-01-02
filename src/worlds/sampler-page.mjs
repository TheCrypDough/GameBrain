import {compareWords} from './change-words.mjs';
import {firstPhrase,openingSuggestion} from './crew.mjs';
import {e,layout} from '../studio-pages.mjs';

function history(path,{saved,versions,expired}){
  if(!saved)return '';
  const rows=new Map(versions.map(x=>[x.id,x.number]));
  const previous=rows.get(saved.previous);
  const older=saved.id!==versions[0].id;
  return `<section class="story-history">
    <strong>Private version ${saved.number}${previous?' · from '+previous:''}</strong>
    <details><summary>Saved versions (${versions.length})</summary>
      <ol>${versions.map(x=>`<li><a ${x.id===saved.id?'aria-current="page" ':''}href="${path}/story?draft=${x.id}">${x.number} · <bdi>${e(x.title)}</bdi></a></li>`).join('')}</ol>
    </details>
    ${older?`<p>Editing an earlier opening. Changes make a new version. <a href="${path}/story">Return to latest</a></p>`:''}
    ${expired?'<p class="notice">The approved scene changed. Your written opening is still here. Pick a current scene before saving or downloading.</p>':''}
  </section>`;
}

function edits(first,line){
  const {original,suggestion}=compareWords(first,line);
  const show=(parts,tag)=>parts.map(({changed,text})=>changed?`<${tag}>${e(text)}</${tag}>`:e(text)).join('');
  return `<details class="opening-edits">
    <summary>Compare words</summary>
    <p>Yours · <bdi>${show(original,'del')}</bdi></p>
    <p>Proposed · <bdi>${show(suggestion,'ins')}</bdi></p>
  </details>`;
}

function groupNotes(first,replies){
  const groups=new Map();
  for(const row of replies){
    const text=first&&openingSuggestion(row);
    // Group only verbatim alternatives. The explanations and any protections
    // still belong to the named person and their original request.
    const key=text||row;
    if(!groups.has(key))groups.set(key,{text,notes:[]});
    const body=text?row.body.slice(row.body.indexOf('\n')+1).replace(/^Why · /u,''):row.body;
    groups.get(key).notes.push({author:row.author,body});
  }
  return [...groups.values()];
}

function proposal(saved,first,{text,notes},index){
  const change=text&&text!==first;
  const room=change&&saved.passage.length-first.length+text.length<=4000;
  return `<article>
    ${text?`<p class="story-rewrite" id="opening-${index}" dir="auto">${e(text)}</p>`:''}
    ${text&&text===first?'<small>Keeps your original opening</small>':''}
    ${change?edits(first,text):''}
    ${room?`<button type="button" class="quiet" data-try-line="${e(text)}" aria-pressed="false" aria-describedby="opening-${index}">Try this opening</button>`:
      change?'<small>This line would put the passage over 4,000 characters.</small>':''}
    ${notes.map(note=>`<div class="story-reason"><strong>${e(note.author)}</strong>
      <p dir="auto">${e(note.body)}</p></div>`).join('')}
  </article>`;
}

function writingRoom(p,{saved,replies}){
  if(!saved)return '<small>After saving, ask the crew how the first words lead into the film and the game.</small>';
  const link='/studio/projects/'+p+'/canvas?studioWork=sampler.'+saved.id;
  const first=firstPhrase(saved.passage);
  return `<section id="crew" class="story-crew" aria-label="Opening suggestions" data-first="${e(first??'')}">
    <a href="${link}" target="_blank" rel="noopener">Ask the crew about version ${saved.number} ↗</a>
    <small>Start with timing and format. You can choose to include the first words on Canvas. Save any edits you want them to see first.</small>
    ${replies.length?`<h2>Notes on version ${saved.number}</h2>
      ${first?`<p>Your opening · <bdi>${e(first)}</bdi></p>`:''}
      <button type="button" class="quiet" data-original-line hidden>Restore my opening</button>
      <small role="status" data-trial-note></small>
      <small>Check who acts, what changes and what the reader knows. Matching proposals share one comparison.</small>
      <div class="story-replies">${groupNotes(first,replies).map((group,i)=>proposal(saved,first,group,i)).join('')}</div>`:''}
  </section>`;
}

function artDirection(p,saved,plans,play){
  const path='/studio/projects/'+p;
  return `<div class="story-art">
    <a href="${path}/canvas?studioWork=staging.${saved.id}" target="_blank" rel="noopener">Ask the art department ↗</a>
    <small>Draft and choose crew on Canvas. Keep the handoff to try the room, objects, light and opening shot here. Return after the replies arrive.</small>
    ${plans.map(({mission,picks},i)=>`<form action="${path}/film-stage" target="_blank" rel="noopener" class="review">
      <input type="hidden" name="team" value="${e(mission)}">
      <fieldset>
        <legend>${i?'Earlier proposal '+i:'Latest proposal'} · ${picks.length} of 4</legend>
        <p>Choose what to try. A new room replaces the set and clears its gaze mark. It leaves your words, actors and timing alone.</p>
        ${picks.map(item=>`<label><input type="checkbox" name="use" value="${item.area}" checked>
          <span><small>${e(item.author)}</small>${e(item.text)}</span></label>
          <details><summary>Why this choice?</summary><p><bdi>${e(item.reason)}</bdi></p><p><bdi>${e(item.next)}</bdi></p></details>`).join('')}
        <button name="firstShot" value="${saved.id}">Try on the opening ↗</button>
        ${play?`<button class="quiet" name="playScene" value="${saved.id}">Try on the choice ↗</button>`:''}
      </fieldset></form>`).join('')}
  </div>`;
}

function stage(p,{saved,expired,stageWarning,plans=[]},duration){
  if(!saved)return '';
  const path='/studio/projects/'+p+'/film-stage?';
  const frames=Math.round(duration*24);
  return `<details id="stage-opening" class="story-stage"${plans.length?' open':''}>
    <summary>Direct version ${saved.number} on Film stage</summary>
    <p>Use the saved passage to try a set, stand-ins and camera moves in 3D. Save recent edits first. The original clip stays as it is.</p>
    <a href="${path}firstShot=${saved.id}" target="_blank" rel="noopener">Stage the opening ↗</a>
    <small>${frames>=3&&frames<=576?`Follow the trim · ${frames} frames at 24 fps`:'Start with new timing. This trim falls outside the 3 to 576 frame range.'}</small>
    ${!saved.choice||expired?'':stageWarning?`<p>${e(stageWarning)}</p>`:
      `<a href="${path}playScene=${saved.id}" target="_blank" rel="noopener">Stage the choice ↗</a>
      <small>Use Story Lab timing. In Try a choice, test the clue after Skip and play both endings.</small>`}
    ${artDirection(p,saved,plans,saved.choice&&!expired&&!stageWarning)}
  </details>`;
}

export function samplerPage(p,take,choices,view,printable){
  const {saved,versions,expired}=view;
  const root='/studio/projects/'+p+'/content/takes/';
  const path=root+take.id;
  const back=root+take.board+'/'+take.version+'/'+take.shot+'#take-'+take.id;
  const duration=(take.end_ms-take.start_ms)/1000;
  return layout('Make an offline story',`<div class="world-picker world-sampler">
    <a class="back" href="${back}">← Back to ${e(take.slate)}</a>
    <h1 class="world-heading">Make an offline story</h1>
    <p>Let someone read the opening, watch the clip and play through the scene. One HTML file works without an account or a connection.</p>
    ${history(path,view)}
    ${!take.pinned?'<p class="notice">Your words are still here. Pin this clip again to save a version or download a copy.</p>':''}
    ${stage(p,view,duration)}
    <figure><video controls playsinline aria-label="Chosen clip" data-preview="${path}/rehearse" hidden></video>
      <figcaption><span>${e(take.slate)} · ${duration} s</span>
        <button type="button" class="quiet" data-load${printable?'':' hidden'}>Check the clip</button>
      </figcaption><p data-note role="status"></p></figure>
    <form action="${path}/story" method="post" class="review" data-make data-latest="${versions[0]?.id??''}" data-previous="${saved?.id??''}" data-print="${printable}" data-pinned="${!!take.pinned}">
      <label>Story title<input dir="auto" name="title" maxlength="120" required value="${e(saved?.title??'')}"></label>
      <label>Credit · optional<input dir="auto" name="credit" maxlength="120" value="${e(saved?.credit??'')}"></label>
      <label>Opening<textarea dir="auto" name="passage" maxlength="4000" required rows="6" placeholder="What happens just before the clip?">${e(saved?.passage??'')}</textarea></label>
      ${writingRoom(p,view)}
      <div class="world-game">
        <label>What can they play?<select name="choice" data-choice disabled data-initial="${saved?.choice??''}" data-review="${saved?.decision??''}">
          ${expired?'<option selected value="expired" disabled>Choose a current scene</option>':''}
          <option value="">Signal Keeper · switch puzzle</option>
          ${choices.map(x=>`<option value="${x.id}"${!expired&&saved?.choice===x.id?' selected':''}>${e(x.title)} · v${x.version}</option>`).join('')}
        </select></label>
        <small>To use your own endings, first approve a scene in <a href="/studio/projects/${p}/story-lab" target="_blank" rel="noopener">Story Lab ↗</a>. Reload this page before filling it out.</small>
        <div class="row" data-reading hidden>
          <button type="button" class="quiet" data-insert>Use approved book passage</button>
          <button type="button" class="quiet" data-undo hidden>Undo</button>
        </div>
        <p role="status" data-cue></p>
      </div>
      <fieldset data-route disabled hidden><legend>Included in the file</legend>
        <input type="hidden" name="decision">
        <dl></dl>
        <label><input type="checkbox" name="includeChoices" required value="include">
          Include these lines, the film route and both outcomes.</label>
      </fieldset>
      <fieldset data-train><legend>Signal Keeper</legend>
      <label>At dawn · optional<textarea name="ending" dir="auto" maxlength="600" rows="3" placeholder="What changes when the last train arrives?">${e(saved?.ending??'')}</textarea></label>
      <p>The player guides three trains home. Finishing reveals your last lines. Anyone with the file can also inspect them.</p>
      </fieldset>
      <button type="button" class="quiet" data-keep-story disabled>Save private version</button>
      <p class="muted">Save to reopen or edit this story. Downloading alone leaves your changes unsaved.</p>
      <label><input type="checkbox" name="consent" value="include" required>
        Include these words and the entire trimmed clip with visible text and sound. I have permission to use them.</label>
      <div class="row">
        <button type="button" class="quiet" data-screen-story disabled>Rehearse here</button>
        <button class="action" data-download disabled>Download offline story</button>
      </div>
      <p data-result role="status"></p>
      <p class="muted">No page is published or sent to anyone. A file you give someone can be copied.</p>
    </form>
    <dialog class="story-screen" aria-label="Private rehearsal">
      <div><span role="status" data-screen-status>Private rehearsal</span>
        <button type="button" class="quiet" data-end-story autofocus>Back to draft</button></div>
    </dialog>
    <script type="module" src="/worlds/make.js"></script>
    <script type="module" src="/worlds/scene.mjs"></script>
  </div>`,'studio');
}
