import {responseNames} from './order-file.mjs';
import {specialistTeams,studioLeadership,findSpecialist} from '../specialist-roster.mjs';
import {workflows} from './workflows.mjs';
import {passage,sourceKey} from './handoff.mjs';
import {sourceLink} from './handoff-page.mjs';
import {critiqueShelf} from './critique-page.mjs';
import {briefLimit} from './suggest.mjs';
import {studioCheck} from './study-check.mjs';

const num=i=>String(i).padStart(2,'0');
function destination({key,response}){
  return key.startsWith('@')?findSpecialist(key.slice(1)).name+(response?' · '+responseNames[response]:''):workflows.get(key).title;
}
function targets(lineup,e){
  const teams=[['Project leadership',studioLeadership],...specialistTeams.map(t=>[t.name,[t.lead,...t.specialists]])];
  const open=lineup.rows.filter(r=>!r.work);
  return `<option value="">Choose who goes next</option>
    ${open.length?`<optgroup label="Open steps in this lineup">
      ${open.map(r=>`<option value="stage-${r.position}" data-rc-slot="${r.position}" data-lb-text="${e(r.direction??'')}">${num(r.position)} · ${e(destination(r))}</option>`).join('')}
    </optgroup>`:''}
    ${[...Map.groupBy(workflows.values(),r=>r.group)].map(([name,list])=>`<optgroup label="New workflow · ${e(name)}">
      ${list.map(w=>`<option value="${w.key}">${e(w.title)}</option>`).join('')}
    </optgroup>`).join('')}
    ${teams.map(([name,people])=>`<optgroup label="Individual · ${e(name)}">
      ${people.map(r=>`<option value="@${r.id}">${e(r.name)}</option>`).join('')}
    </optgroup>`).join('')}`;
}

function proposal({position,workflow,parts,name,notes},base,e){
  const first=parts[0];
  const offered=parts.filter(part=>!part.sheet&&!part.fixed);
  const focus=offered.find(part=>part.field==='observe')??offered[0];
  return `<details data-rc-draft>
    <summary>${e(name??first.author)}<span data-rc-hits></span></summary>
    <div class="ws-line">
      <a href="${base}/workspace/${workflow}#team-work">Open workflow</a>
      ${sourceLink(first,base,e)}
      ${focus?`<a data-fc-try href="?checks=${focus.source.lineup}&amp;ref=${encodeURIComponent(sourceKey(focus))}" target="_blank" rel="noopener">Record what happened ↗</a>`:''}
    </div>
    ${parts.map(part=>`<label><input type="checkbox" value="${sourceKey(part)}"
        ${!part.sheet&&!part.fixed&&!['check','handoff'].includes(part.field)?`data-rc-eligible="${e(num(position)+' · '+part.author+' · '+part.label)}"`:''}
        data-ws-line="${e(passage(part))}"${part.sheet?` data-rc-direction="${e(passage({...part,direction:true}))}"`:''} data-rc-check="${position}">
      <span class="ws-pre" dir="auto"><strong>${e(part.label)}${part.sheet?' · '+e(part.author):part.fixed?' · Creator wording':' · Agent proposal'}</strong>${e(part.value)}${notes?.has(part.field)?`<span class="ho-cue" data-ho-cue>${e(notes.get(part.field))}</span>`:''}</span></label>`).join('')}
  </details>`;
}

function fieldReview(council,base,e){
  const auto=council?.mode==='yolo';
  return `<dialog class="ws-verdict" data-rc-dialog aria-labelledby="rc-question">
    <form class="rc-compare" data-rc-council="${e(council?.id??'')}" method="post">
      <div class="ws-line ws-between"><h2 id="rc-question">Ask the council</h2>
        <button type="button" data-rc-close>Close</button></div>
      <p>The audience judge checks what someone will understand. The production judge checks whether the instructions agree. They read separately. The Improvement Council sees both readings and proposes one change or a detail to keep.</p>
      <div data-rc-evidence></div>
      <label>Which detail should the team revisit?
        <select required data-rc-target></select>
      </label>
      <p class="ws-caption">Only the named specialist can be asked to revise that detail. The other selections are references. A review leaves the originals in place.</p>
      <label>Your question <small>Optional</small>
        <textarea data-rc-focus rows="2" maxlength="300" placeholder="Does the last pose leave enough time to take control?"></textarea>
      </label>
      <p>Only the selected text above, field and role names, and your question go to the local council. Check for quoted private details. The lineup request and your new handoff stay here.</p>
      ${council?`<button type="submit" data-rc-submit class="ws-main">${auto?'Start local review':'Prepare review for approval'} →</button>
        <p class="ws-caption">${auto?'Automatic mode runs the review when a local worker is available.':'You can review and approve the mission before it runs.'}</p>`:
        `<p>Connect a local text model and allow planning for Local review council to ask for a review.</p>
        <a class="ws-run" href="${base}/missions?agents=1#scope" target="_blank" rel="noopener">Review permissions ↗</a>`}
      <p role="alert" data-rc-problem></p>
      <div data-rc-created hidden></div>
    </form>
  </dialog>`;
}

// Do not infer votes from free text. Only current structured replies to
// the exact question and ordered pair can appear side by side.
export function compareOptions(groups,base,e,editor='',proof){
  const topics=Map.groupBy(groups.filter(g=>g.comparison),({comparison:{brief,optionA,optionB}})=>
    JSON.stringify([brief,optionA,optionB]));
  function reply({workflow,position,parts,comparison,receipt}){
    const part=key=>parts.find(p=>p.field===key);
    const who=num(position)+' · '+part('pick').author;
    return `<li>
      <div class="ws-line"><strong data-rc-choice>${comparison.pick==='Need input'?'Needs input':'Option '+comparison.pick}</strong>
        <a href="${base}/workspace/${workflow}#team-work">${e(who)} ↗</a></div>
      <p dir="auto">${e(part('basis').value)}</p>
      ${studioCheck(proof,comparison.pick,comparison,part('basis').value,e)}
      <p class="rc-observe" dir="auto"><strong>Proposed test</strong> ${e(part('check').value)}</p>
      <details>
        <summary>Trade-off and next step</summary>
        ${['cost','handoff'].map(key=>`<p dir="auto"><strong>${e(part(key).label)}</strong> ${e(part(key).value)}</p>`).join('')}
      </details>
      <div class="ws-line"><button type="button" data-rc-pair="${sourceKey(part('pick'))}" data-companion="${sourceKey(part('basis'))}"
        data-label="Recommendation and reason · ${e(who)}" aria-pressed="false">Select pick and reason</button>
        <button type="button" data-rc-test="${sourceKey(part('check'))}" data-label="${e(who)}" aria-pressed="false">Select test</button>
        ${editor&&receipt&&comparison.pick!=='Need input'?`<a href="${editor}&amp;answer=${receipt}" data-rc-try>Try ${comparison.pick} in the editor →</a>`:''}
        ${comparison.correctable?`<a href="${base}/workspace/${workflow}#recheck-${part('pick').task}.${part('pick').stamp}" data-rc-recheck>Question this answer →</a>`:''}
      </div>
    </li>`;
  }
  return [...topics.values()].map(rows=>{
    const {brief,optionA,optionB}=rows[0].comparison;
    const byAnswer=Map.groupBy(rows,r=>r.comparison.pick);
    const voices=new Set(rows.map(r=>r.role)).size;
    const column=(code,option)=>{
      const replies=byAnswer.get(code)??[];
      return `<div class="${replies.length?'rc-filled':'rc-empty'}">
        <h3><span>${code}</span> <bdi>${e(option)}</bdi></h3>
        ${replies.length?`<ul>${replies.map(reply).join('')}</ul>`:'<p class="ws-caption">No recommendation here yet.</p>'}
      </div>`;
    };
    return `<section class="rc-ab-view" data-rc-options>
      <div class="ws-line"><h2>A/B recommendations</h2>
        <span>${rows.length} ${rows.length===1?'reply':'replies'} · ${voices} ${voices===1?'person':'people'}</span></div>
      <p dir="auto">${e(brief)}</p>
      <p class="ws-caption">One reply per assignment. Each person may have seen different details. You decide.</p>
      <div class="rc-ab-columns${!byAnswer.has('A')||!byAnswer.has('B')?' rc-ab-solo':''}">${column('A',optionA)}${column('B',optionB)}</div>
      ${byAnswer.has('Need input')?column('Need input','What would change the answer?'):''}
      <div class="ws-line"><span role="status" data-rc-capacity></span>
        <button type="button" data-rc-next>Review selected fields ↓</button>
      </div>
    </section>`;
  }).join('');
}

export function collectedContent({lineup,groups,sheet,council,reviews},base,e){
  const steps=Map.groupBy(groups,g=>g.position);
  return `<section class="ln-view">
    ${sheet?`<nav class="ws-line">
      <a href="${base}/workspace/${sheet.workflow}/output/${sheet.id}">← Sheet v${sheet.version}</a>
      ${lineup.id?`<a href="${base}/workspace/lineups?open=${lineup.id}">${e(lineup.title)}</a>`:''}
    </nav>
    <h1>Brief another team</h1>`:`<nav class="ws-line"><a href="?open=${lineup.id}">← ${e(lineup.title)}</a>
      <a data-ln-editors href="?editors=${lineup.id}">Open editors</a>
      <a href="?room=${lineup.id}">Producer room</a>
      <a data-fc-history href="?checks=${lineup.id}">My checks</a></nav>
    <h1>Crew replies</h1>
    <p class="ws-caption">Predictions are proposals. Open a reply to record what you actually saw or heard.</p>`}
    ${sheet?'':compareOptions(groups,base,e)}
    ${sheet?'':critiqueShelf(reviews,base,e,true)}
    ${groups.length?`<p>Choose up to six fields${sheet?'':' to compare with the council or'} to brief a team. Check for quoted material inside each field. Earlier requests and your decision notes stay behind.</p>
      <form class="pr-room rc-room" method="post" data-rc-form="${lineup.id}"${sheet?` data-rc-sheet="${sheet.id}" data-rc-workflow="${sheet.workflow}"`:''}>
        <aside>
          ${sheet?'':`<div class="rc-judges">
            <h2>Compare replies</h2>
            <p data-rc-rule class="ws-caption">Choose a proposal below. You can compare work from different steps.</p>
            <button type="button" class="ws-run" data-rc-compare disabled>Ask the council…</button>
          </div>`}
          <h2>Next handoff</h2>
          <label>Team or specialist<select required data-rc-to>${targets(lineup,e)}</select></label>
          <label>New request<textarea dir="auto" rows="3" maxlength="${briefLimit}" required data-rc-brief
            placeholder="What should they do with these details?"></textarea></label>
          <p dir="auto" class="ws-pre" data-rc-step-note hidden></p>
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
    ${!sheet&&groups.length?fieldReview(council,base,e):''}
  </section>`;
}
