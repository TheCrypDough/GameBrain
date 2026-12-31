// Read-only proposal data. The stage edits a private draft and never
// dispatches a reply, publishes a version or grants model permission.
import {checkAudition} from './wardrobe.mjs';

function comparison(people,e){
  return `<details data-ac-compare>
    <summary>Compare settings · <span data-ac-difference></span></summary>
    <p>Group previews skip checked values and manual edits. You can still try single suggestions. Checks reset when you leave.</p>
    <p class="ac-hint">Current → Team</p>
    <div class="ac-links"><button type="button" data-ac-preserve>Keep all</button>
      <button type="button" data-ac-allow>Allow all</button></div>
    ${people.map(person=>`<div class="ac-diff">
      <strong>${e(person.name)}</strong>
      ${person.settings.map(item=>`<label>
        <input type="checkbox" data-ac-keep="${item.token}">
        <span><b>Keep ${e(item.label)}</b>
          <span class="ac-values"><span data-ac-current></span> <span aria-hidden="true">→</span>
            <span class="sr-only">to</span> ${e(item.text)}${item.held?' · Yours':''}</span>
        </span>
      </label>`).join('')}
    </div>`).join('')}
  </details>`;
}

export function crewPanel(crew,saved,base,e,{object='actor',back='See actor',persistent=false,inspection}={}){
  if(!crew||!persistent&&!crew.runs.length&&!saved?.credits?.length)return '';
  return `<details class="ac-crew" data-ac-team>
    <summary>Team directions · <span data-ac-summary>${crew.runs[0]?.people.length??0} replies</span></summary>
    <p class="ac-hint">Try settings on this ${e(object)}. You can mix replies or change any control before saving. Exact matches keep their source. A fixed field is marked as yours.</p>
    ${crew.drape?'<p class="ac-hint">Choose a mantle, scarf or coat to try fabric weight and wind. Switching to a jacket, vest, knit or suit removes both credits.</p>':''}
    <div class="ac-links"><button type="button" data-ac-undo disabled>Undo</button>
      <button type="button" data-ac-clear disabled>Clear credits</button>
      <button type="button" data-ac-return>${e(back)} ↑</button></div>
    <div data-ac-chosen aria-live="polite"></div>
    ${crew.runs.map(({mission,people},i)=>`<details${i===0?' open':''} class="ac-run">
      <summary>${i===0?'Latest replies':'Earlier replies '+i} · ${people.length}</summary>
      ${people.flatMap(p=>p.differences??[]).map(d=>`<p class="ac-hint" data-check-brief><strong>Compare ${e(d.label)}</strong> · Request mentions ${e(d.request)} · Proposed ${e(d.proposal)}</p>`).join('')}
      ${crew.castTake?checkAudition(people).map(o=>`<p class="ac-hint" data-audition-check><strong>Check the wording · You kept ${e(o.choice)}.</strong> ${e(o.name)} also mentions “${e(o.mention)}”. The suggestion uses your setting.</p>`).join(''):''}
      ${comparison(people,e)}
      <div class="ac-links"><button type="button" data-ac-group data-ac-try="${people.flatMap(p=>p.settings.map(s=>s.token)).join(' ')}">Try this group</button>
        <a href="${base}/missions/${mission}">Mission →</a></div>
      ${people.map(person=>`<article>
        <h3><a href="${base}/missions/${mission}#task-${person.task}">${e(person.name)} ↗</a></h3>
        ${person.notes.map(item=>`<p>${e(item.text)}</p>`).join('')}
        <div class="ac-links">${person.settings.map(v=>`<button type="button" data-ac-try="${v.token}" aria-pressed="false">${e(v.label)} · ${e(v.text)}${v.held?' · Yours':''}</button>`).join('')}</div>
        ${inspection?.(person)??''}
        <details><summary>Check &amp; handoff</summary><p>${e(person.check)}</p><p>${e(person.handoff)}</p></details>
      </article>`).join('')}
    </details>`).join('')}
    ${crew.id?`<a href="${base}/workspace/${crew.id}">Review the workflow →</a>`:''}
  </details>`;
}
