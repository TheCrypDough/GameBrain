import {specialistTeams,studioLeadership,findSpecialist} from '../specialist-roster.mjs';
import {workflows} from './workflows.mjs';
import {passage,sourceKey} from './handoff.mjs';
import {sourceLink} from './handoff-page.mjs';
import {briefLimit} from './suggest.mjs';

const num=i=>String(i).padStart(2,'0');
function destination({key}){
  return key.startsWith('@')?findSpecialist(key.slice(1)).name:workflows.get(key).title;
}
function targets(lineup,e){
  const teams=[['Project leadership',studioLeadership],...specialistTeams.map(t=>[t.name,[t.lead,...t.specialists]])];
  const open=lineup.rows.filter(r=>!r.work);
  return `<option value="">Choose who goes next</option>
    ${open.length?`<optgroup label="Open steps in this lineup">
      ${open.map(r=>`<option value="stage-${r.position}" data-rc-slot="${r.position}">${num(r.position)} · ${e(destination(r))}</option>`).join('')}
    </optgroup>`:''}
    ${[...Map.groupBy(workflows.values(),r=>r.group)].map(([name,list])=>`<optgroup label="New workflow · ${e(name)}">
      ${list.map(w=>`<option value="${w.key}">${e(w.title)}</option>`).join('')}
    </optgroup>`).join('')}
    ${teams.map(([name,people])=>`<optgroup label="Individual · ${e(name)}">
      ${people.map(r=>`<option value="@${r.id}">${e(r.name)}</option>`).join('')}
    </optgroup>`).join('')}`;
}

function proposal({position,workflow,parts,name},base,e){
  const first=parts[0];
  return `<details data-rc-draft>
    <summary>${e(name??first.author)}<span data-rc-hits></span></summary>
    <div class="ws-line">
      <a href="${base}/workspace/${workflow}#team-work">Open workflow</a>
      ${sourceLink(first,base,e)}
    </div>
    ${parts.map(part=>`<label><input type="checkbox" value="${sourceKey(part)}"
        data-ws-line="${e(passage(part))}"${part.sheet?` data-rc-direction="${e(passage({...part,direction:true}))}"`:''} data-rc-check="${position}">
      <span class="ws-pre" dir="auto"><strong>${e(part.label)}${part.sheet?' · '+e(part.author):part.fixed?' · Creator wording':''}</strong>${e(part.value)}</span></label>`).join('')}
  </details>`;
}

export function collectedContent({lineup,groups,sheet},base,e){
  const steps=Map.groupBy(groups,g=>g.position);
  return `<section class="ln-view">
    ${sheet?`<nav class="ws-line">
      <a href="${base}/workspace/${sheet.workflow}/output/${sheet.id}">← Sheet v${sheet.version}</a>
      ${lineup.id?`<a href="${base}/workspace/lineups?open=${lineup.id}">${e(lineup.title)}</a>`:''}
    </nav>
    <h1>Brief another team</h1>`:`<nav class="ws-line"><a href="?open=${lineup.id}">← ${e(lineup.title)}</a>
      <a href="?room=${lineup.id}">Producer room</a></nav>
    <h1>Crew replies</h1>`}
    ${groups.length?`<p>Combine up to six fields for a later step or a separate assignment. Check for quoted material inside each field. Earlier requests and your decision notes stay behind.</p>
      <form class="pr-room rc-room" method="post" data-rc-form="${lineup.id}"${sheet?` data-rc-sheet="${sheet.id}" data-rc-workflow="${sheet.workflow}"`:''}>
        <aside>
          <h2>Next handoff</h2>
          <label>Team or specialist<select required data-rc-to>${targets(lineup,e)}</select></label>
          <label>New request<textarea dir="auto" rows="3" maxlength="${briefLimit}" required data-rc-brief
            placeholder="What should they do with these details?"></textarea></label>
          ${sheet?`<p class="ws-caption">Each selection starts as a reference. Mark a detail as your direction to tell the team to follow it. Check their work before accepting it.</p>`:
            `<p class="ws-caption">Available lineup steps must come after the selected replies.</p>`}
          <div data-rc-summary class="rc-summary" role="status"></div>
          <ol data-rc-chosen></ol>
          <div class="ws-line">
            <button class="ws-main" data-rc-save disabled>Save private workflow →</button>
            <button type="button" data-rc-clear disabled>Clear fields</button>
          </div>
          <p class="ws-caption">Everyone on the receiving team gets your selected fields. You can review the assignments before sending.</p>
          <p role="alert" data-rc-error></p>
          <button type="button" data-rc-jump>Find ${sheet?'details':'replies'} ↓</button>
        </aside>
        <section class="ws-parts rc-sources">
          ${sheet?`<h2>Saved fields · v${sheet.version}</h2>
          <p class="ws-caption">Only the fields you select travel with the new request. The sheet title and overall direction stay here.</p>`:
          `<h2>${groups.length} specialist replies</h2>
          <p class="ws-caption">Latest structured reply from each contributor in the 12 most recent discussions per step. All earlier messages stay in their workflows.</p>`}
          <label>Find a name or detail<input type="search" data-rc-search placeholder="Gesture, timing, controls…" autocomplete="off"></label>
          <p class="ws-caption" role="status" data-rc-found></p>
          ${[...steps].map(([position,teams])=>`<section data-rc-group>
            <h3>${position?`<span class="ws-counter">${num(position)}</span> `:''}${e(teams[0].title)}</h3>
            ${teams.map(g=>proposal(g,base,e)).join('')}
          </section>`).join('')}
        </section>
      </form>`:`<h2>No structured replies yet</h2>
      <p>Start a mission from the Producer room. Once someone returns a proposal you can choose individual details here. Plain replies stay in the original workflow.</p>`}
  </section>`;
}
