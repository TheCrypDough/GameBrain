export function critiqueSource(packet,e){
  return `<details class="ws-source">
    <summary>Review materials · ${Object.keys(packet.links).length} drafts</summary>
    ${packet.focus?`<p><strong>Question</strong> · ${e(packet.focus)}</p>`:''}
    ${packet.brief?`<p class="ws-pre" dir="auto"><strong>Brief</strong> · ${e(packet.brief)}</p>`:''}
    ${packet.target?`<p>Review target · ${e(packet.target)}. All other selections are references.</p>`:''}
    <dl>${Object.entries(packet.sources).map(([key,{role,text,fixed}])=>
      `<div><dt>${packet.positions?'Step '+e(String(packet.positions[key.split('.')[0]]))+' · ':''}${e(key)} · ${e(role)}${fixed?' · Fixed by creator':''}</dt><dd class="ws-pre" dir="auto">${e(text)}</dd></div>`).join('')}</dl>
  </details>`;
}

function reviewPanel(row,base,e,lineup){
  const {readings,packet}=row;
  const complete=readings.filter(r=>r.state==='completed').length;
  const proposal=packet.target&&row.revise?.proposal;
  const selected=packet.sources[packet.target];
  const step=packet.target?packet.positions[packet.target.split('.')[0]]:null;
  return `<details class="ws-critique" id="review-${row.id}">
    <summary>${packet.target?e(packet.sources[packet.target].role)+' · ':''}${e(row.created_at.slice(0,16).replace('T',' '))} UTC · ${complete}/3 readings</summary>
    ${proposal?`<div class="rc-conclusion">
      <div><span class="ws-caption">Step ${step} · ${e(selected.role)}</span>
        <p dir="auto">${e(selected.text)}</p></div>
      <div><span class="ws-caption">Proposed change</span>
        <p dir="auto">${e(proposal.change)}</p></div>
      <div><span class="ws-caption">Why it matters</span>
        <p dir="auto">${e(proposal.why)}</p></div>
      <div><span class="ws-caption">How to check</span>
        <p dir="auto">${e(proposal.test)}</p></div></div>`:''}
    <div class="ws-line">
      ${lineup?`<a href="${base}/workspace/${row.workflow}#review-${row.id}">Open the original workflow →</a>`:''}
      <a href="${base}/missions/${row.id}">Open review · ${e(complete===3?'Complete':row.state==='ready'?'Approved':row.state)} →</a>
    </div>
    ${row.revise?.targets.length?`<p>${proposal?'Preview the message in Canvas. The specialist’s other original fields are included to keep them unchanged. Sending requests a separate draft.':'Preview the message in Canvas. Sending it requests a new draft alongside the original.'}</p>
      ${row.revise.targets.length>1?'<p>Choose the earlier version to revise in Review materials.</p>':''}
      <div class="ws-line">${row.revise.targets.map(k=>`<a class="ws-run" data-revise
        href="${base}/canvas?studioWork=redraft.${row.id}${row.revise.targets.length>1?'.'+e(k):''}#independent"
        target="_blank" rel="noopener">Ask ${e(row.revise.owner)} to revise ${proposal?'step '+step:e(k)} ↗</a>`).join('')}</div>`:''}
    ${critiqueSource(packet,e)}
    ${lineup&&proposal?'<details><summary>Read both judges and the Improvement Council</summary>':''}
    ${readings.map(r=>`<div>
      <h4>${e(r.specialist)}</h4>
      ${r.state==='completed'&&r.answer?`<p dir="auto" class="ws-pre" data-reading-text>${e(r.answer)}</p>
        ${lineup?'':'<button type="button" data-use-reading>Use in my note</button>'}`:
        `<p>${e(r.state??'Waiting')}</p>`}
    </div>`).join('')}
    ${lineup&&proposal?'</details>':''}
  </details>`;
}

export function critiqueShelf(rows,base,e,lineup=false){
  if(!rows?.length)return '';
  return `<section class="ws-reviews" id="draft-reviews">
    <h3>${lineup?'Council reviews':'Draft reviews'}</h3>
    <p>Two independent readings and a proposed improvement. You decide which suggestions to keep. Up to eight recent reviews.</p>
    ${rows.map(row=>reviewPanel(row,base,e,lineup)).join('')}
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
    ${packet.lineup?`<a href="${base}/workspace/lineups?replies=${packet.lineup}">Compare crew replies →</a>`:''}
    <p>Text proposals only. Neither judge can see the other reading. The Improvement Council gets both. This is separate from testing a revision.</p>
    ${critiqueSource(packet,e)}
  </section>`;
}
