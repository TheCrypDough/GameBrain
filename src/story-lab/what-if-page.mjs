export function whatIf(view,e){
  const {trial,take,project}=view;
  if(!trial)return '';
  const url='/studio/projects/'+project.id+'/manuscript/continuity?ref='+trial.ref+'&amp;trace=1#production';
  const options=trial.rows.map((row,i)=>`<option value="${i}">
    ${row.proposal?'Draft':'In use'} · ${row.label} · ${e(row.name)} · v${row.version} · ${row.medium}
  </option>`).join('');
  const words=trial.rows.map(({topic,guide})=>({topic,guide}));
  return `<section class="sl-trial" id="what-if" tabindex="-1" aria-labelledby="wi-title" data-trial="${e(JSON.stringify(words))}">
    <div class="sl-between">
      <h2 id="wi-title">What if?</h2>
      <a href="${url}" target="_blank" rel="noopener">Follow the consequences ↗</a>
    </div>
    <p>Try one change at a time. Only a new take keeps your edits. Your book and selected guidance stay as they are.</p>
    <div class="wi-pair">
      <label>Linked guidance<select data-wi-from>${options}</select></label>
      <label>Try it here<select data-wi-to></select></label>
    </div>
    <div class="wi-pair">
      <div><span data-wi-caption>Now in the scene</span><p dir="auto" data-wi-current></p></div>
      <label>New wording<textarea rows="3" data-wi-words dir="auto"></textarea>
        <small data-wi-limit></small></label>
    </div>
    <div class="sl-actions">
      <button type="button" class="action" data-wi-apply disabled>Try in draft</button>
      <button type="button" class="quiet" data-wi-reset hidden>Discard wording</button>
      <button type="button" class="quiet" data-wi-undo hidden>Undo</button>
      <span role="status" data-wi-status></span>
    </div>
    <details data-wi-changes hidden>
      <summary data-wi-summary></summary>
      <div data-wi-diff></div>
      <p data-wi-check></p>
    </details>
    <div class="sl-actions">
      <button type="button" class="quiet" data-wi-start="film" disabled>Watch film</button>
      <button type="button" class="quiet" data-wi-start="control" disabled>At the choice</button>
      <button type="button" class="quiet" data-wi-start="skip" disabled>After Skip</button>
      <button type="button" class="action" data-wi-save disabled>Save take ${take.version+1}</button>
    </div>
    <p data-wi-warning role="status"></p>
  </section>`;
}
