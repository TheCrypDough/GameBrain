// Read-only proposal data. The stage edits a private draft and never
// dispatches a reply, publishes a version or grants model permission.
export function crewPanel(crew,saved,base,e,{object='actor',back='See actor'}={}){
  if(!crew||!crew.runs.length&&!saved?.credits?.length)return '';
  return `<details class="ac-crew" data-ac-team>
    <summary>Team directions · <span data-ac-summary>${crew.runs[0]?.people.length??0} replies</span></summary>
    <p class="ac-hint">Try settings on this ${e(object)}. You can mix replies or change any control before saving. Exact matches keep their source. A fixed field is marked as yours.</p>
    <div class="ac-links"><button type="button" data-ac-undo disabled>Undo</button>
      <button type="button" data-ac-clear disabled>Clear credits</button>
      <button type="button" data-ac-return>${e(back)} ↑</button></div>
    <div data-ac-chosen aria-live="polite"></div>
    ${crew.runs.map(({mission,people},i)=>`<details${i===0?' open':''} class="ac-run">
      <summary>${i===0?'Latest replies':'Earlier replies '+i} · ${people.length}</summary>
      <div class="ac-links"><button type="button" data-ac-try="${people.flatMap(p=>p.settings.map(s=>s.token)).join(' ')}">Try this group</button>
        <a href="${base}/missions/${mission}">Mission →</a></div>
      ${people.map(person=>`<article>
        <h3><a href="${base}/missions/${mission}#task-${person.task}">${e(person.name)} ↗</a></h3>
        ${person.notes.map(item=>`<p>${e(item.text)}</p>`).join('')}
        <div class="ac-links">${person.settings.map(v=>`<button type="button" data-ac-try="${v.token}" aria-pressed="false">${e(v.label)} · ${e(v.text)}${v.held?' · Yours':''}</button>`).join('')}</div>
        <details><summary>Check &amp; handoff</summary><p>${e(person.check)}</p><p>${e(person.handoff)}</p></details>
      </article>`).join('')}
    </details>`).join('')}
    <a href="${base}/workspace/${crew.id}">Review the workflow →</a>
  </details>`;
}
