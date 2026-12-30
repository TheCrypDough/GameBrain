export function drawingNotes({crew,notes,recent,type},base,e){
  const job=type==='cel'?'finishcel':'multiplane';
  const title=type==='cel'?'Finish this drawing':'Plan the camera move';
  const options=crew?[crew,...recent.filter(row=>row.id!==crew.id)]:recent;
  return `<div class="dn-inspect" data-dn="inspect" role="region" aria-label="Compare adjacent frames" hidden></div>
  <details class="drawing-notes"${crew||notes.length?' open':''}>
    <summary>Frame notes <span data-dn="count"></span></summary>
    <div class="dn-body" id="direction-crew" tabindex="-1">
      <div class="dn-row">
        <a href="${base}/workspace?job=${job}">${title} with a crew ↗</a>
        ${options.length?`<label class="dn-picker">Assignment
          <select data-dn="source">${options.map(item=>`<option value="${e(item.id)}">${item.version} · ${e(item.title)}</option>`).join('')}</select>
        </label><a data-dn="open" href="${base}/workspace">Bring notes</a>`:''}
      </div>
      ${crew?`<details class="dn-brief"${crew.choices.length?'':' open'}>
        <summary>Your brief · ${e(crew.title)}</summary>
        <p dir="auto">${e(crew.brief)}</p>
        <a href="${base}/workspace/${e(crew.id)}">Back to the replies ↗</a>
      </details>
      ${crew.choices.length?`<div class="dn-row">
        <label class="dn-picker">Contributor<select data-dn="author"></select></label>
        <label class="dn-picker">Field<select data-dn="field"></select></label>
      </div>
      <div class="dn-quote" aria-live="polite">
        <b data-dn="kind"></b><p data-dn="quote" dir="auto"></p>
      </div>
      <div class="dn-row">
        <button type="button" data-dn="pin" disabled>Pin at playhead</button>
        <small data-dn="instruction"></small>
      </div>`:
      '<p>No individual fields yet. Open the assignment, ask the crew and return after their replies.</p>'}`:
      '<p>Choose a crew above to review its brief and pin one suggestion to a saved frame.</p>'}
      <p class="dn-feedback" role="status" data-dn="message"></p>
      <ol data-dn="notes" aria-label="Private notes on this version"></ol>
    </div>
  </details>`;
}
