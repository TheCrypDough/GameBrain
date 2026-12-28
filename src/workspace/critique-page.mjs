export function critiqueSource(packet,e){
  return `<details class="ws-source">
    <summary>Review materials · ${Object.keys(packet.links).length} drafts</summary>
    ${packet.focus?`<p><strong>Question</strong> · ${e(packet.focus)}</p>`:''}
    ${packet.brief?`<p class="ws-pre" dir="auto"><strong>Brief</strong> · ${e(packet.brief)}</p>`:''}
    <dl>${Object.entries(packet.sources).map(([key,{role,text,fixed}])=>
      `<div><dt>${e(key)} · ${e(role)}${fixed?' · Fixed by creator':''}</dt><dd class="ws-pre" dir="auto">${e(text)}</dd></div>`).join('')}</dl>
  </details>`;
}

function reviewPanel(row,base,e){
  const {readings,packet}=row;
  const complete=readings.filter(r=>r.state==='completed').length;
  return `<details class="ws-critique" id="review-${row.id}">
    <summary>${e(row.created_at.slice(0,16).replace('T',' '))} UTC · ${complete}/3 readings</summary>
    <a href="${base}/missions/${row.id}">Open review · ${e(row.state==='ready'?'Approved':row.state)} →</a>
    ${row.revise?.targets.length?`<p>Preview the message in Canvas. Sending it requests a new draft alongside the original.</p>
      ${row.revise.targets.length>1?'<p>Choose the earlier version to revise in Review materials.</p>':''}
      <div class="ws-line">${row.revise.targets.map(k=>`<a class="ws-run" data-revise
        href="${base}/canvas?studioWork=redraft.${row.id}${row.revise.targets.length>1?'.'+e(k):''}#independent"
        target="_blank" rel="noopener">Ask ${e(row.revise.owner)} to revise ${e(k)} ↗</a>`).join('')}</div>`:''}
    ${critiqueSource(packet,e)}
    ${readings.map(r=>`<div>
      <h4>${e(r.specialist)}</h4>
      ${r.state==='completed'&&r.answer?`<p dir="auto" class="ws-pre" data-reading-text>${e(r.answer)}</p>
        <button type="button" data-use-reading>Use in my note</button>`:
        `<p>${e(r.state??'Waiting')}</p>`}
    </div>`).join('')}
  </details>`;
}

export function critiqueShelf(rows,base,e){
  if(!rows?.length)return '';
  return `<section class="ws-reviews" id="draft-reviews">
    <h3>Draft reviews</h3>
    <p>Two independent readings and a proposed improvement. You decide which suggestions to keep. Up to eight recent reviews.</p>
    ${rows.map(row=>reviewPanel(row,base,e)).join('')}
  </section>`;
}

export function critiqueForm({entry},base,council,e){
  const auto=council?.mode==='yolo';
  return `<dialog class="ws-verdict" aria-labelledby="jury-heading">
    <form method="post" data-critique="${council?.id??''}">
      <div class="ws-line ws-between"><h2 id="jury-heading">Review drafts</h2>
        <button type="button" data-dismiss>Close</button></div>
      <p>Audience Experience checks how the work reads. Production Evidence checks whether the instructions agree. Each judge reads independently. The Improvement Council sees both readings and proposes one revision and a way to test it.</p>
      <div data-selection></div>
      <details><summary>See the exact draft text</summary><dl data-selected-text></dl></details>
      ${entry.plan.brief?`<label class="ws-select"><input type="checkbox" name="brief">Include the original brief</label>
        <p dir="auto" class="ws-pre" data-original>${e(entry.plan.brief)}</p>`:''}
      <label>What should the judges challenge? <small>Optional</small>
        <textarea name="question" maxlength="300" rows="2" placeholder="Do the instructions agree on the moment the player gets control?"></textarea>
      </label>
      <p>Only the selected draft text, role names, question and optional brief go to the local model. The drafts themselves may quote your brief. No file, media, private decision or other conversation is attached.</p>
      ${council?`<p>${auto?'Automatic mode starts the local review when workers are available.':'You can read the whole request before approving the mission.'} This review cannot change the project work.</p>
        <button class="ws-main" type="submit">${auto?'Run local review':'Prepare review mission'} →</button>`:
        `<p>Connect a default local text model and allow Plan for Local review council in this project.</p>
        <a class="ws-run" href="${base}/missions?agents=1#scope" target="_blank" rel="noopener">Crew permissions ↗</a>`}
      <p role="alert" data-review-error></p>
      <div data-created hidden></div>
    </form>
  </dialog>`;
}

export function missionCritique({packet,workflow},base,e){
  return `<section class="panel">
    <a href="${base}/workspace/${workflow}#draft-reviews">Back to draft reviews →</a>
    <p>Text proposals only. Neither judge can see the other reading. The Improvement Council gets both. This is separate from testing a revision.</p>
    ${critiqueSource(packet,e)}
  </section>`;
}
