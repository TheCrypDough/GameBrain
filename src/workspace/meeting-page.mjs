import {findSpecialist} from '../specialist-roster.mjs';
import {firstMaker,jobOptions} from './meeting-route.mjs';
import {sourceKey,sourceParts} from './handoff.mjs';
import {approvalNotice,approvalWording} from './claims.mjs';
import {departmentJobs,chair,director,producer,main} from './meeting-roles.mjs';
import {workflows} from './workflows.mjs';

const names=[chair,director,producer,main].map(id=>findSpecialist(id).name);

export function meetingEditor({prior,guide},base,e){
  const target=guide?.target??prior?.plan.meeting?.target??prior?.plan.key;
  const first=workflows.has(target)&&target!=='meeting'?target:'';
  const groups=Map.groupBy([...workflows.values()].filter(w=>w.key!=='meeting'),w=>w.group);
  return `<section class="mt-room">
    <a href="${base}/workspace${prior?'/'+prior.id:''}">← ${prior?'Previous workflow':'Workspace'}</a>
    <h1>Meet the department heads</h1>
    <p class="mt-intro">Ask one question. The director proposes two approaches. Your departments work through the tradeoffs, then the producer and Main Studio Agent recommend a first step.</p>
    <form data-mt-form ${guide?'data-mt-opening="'+e(JSON.stringify(guide.opening))+'" ':''}data-parent="${prior?.id??''}" method="post">
      <div>
        <label for="mt-topic">What should the team figure out?</label>
        <textarea id="mt-topic" data-mt-topic maxlength="420" rows="4" required dir="auto"
          placeholder="How can the same storm feel dangerous in a film and fair to a player?">${e(guide?.brief??prior?.plan.brief??'')}</textarea>
        ${prior?'<p>Only the earlier request and suggested next workflow are filled in. Edit them before sharing. Private results, replies and fixed choices stay behind.</p>':''}
        ${guide?'<p>From Guide · Only your draft came over. Check the lineup below or edit your question and suggest departments again.</p>':''}
        <label for="mt-next">Where could production start?</label>
        <select id="mt-next" data-mt-target>
          <option value="">Suggest a workflow for me</option>
          ${Array.from(groups,([group,rows])=>`<optgroup label="${e(group)}">${rows.map(w=>
            `<option value="${e(w.key)}"${w.key===first?' selected':''}>${e(w.title)}</option>`).join('')}</optgroup>`).join('')}
        </select>
        <div class="mt-size">
          <button class="ws-main" type="button" data-mt-pick>Suggest departments →</button>
          <button type="button" class="quiet" data-mt-all>Invite all ${Object.keys(departmentJobs).length} heads</button>
        </div>
        <p>Start with a few departments or involve the whole studio. Both previews use the local roster. No model calls.</p>
        <fieldset data-mt-choices hidden>
          <legend>Invite 1–3 departments</legend>
          <p data-mt-invited></p><details><summary data-mt-options>Change departments</summary>
          <p>Pick up to three alongside the ${e(names.join(', '))}. Main hears directly from the first department selected.</p>
          ${Object.keys(departmentJobs).map(id=>`<label>
            <input type="checkbox" value="${e(id)}"><span>${e(findSpecialist(id).name)}
              <small data-mt-reason></small></span></label>`).join('')}
          </details>
        </fieldset>
      </div>
      <div class="mt-review">
        <p class="ws-kicker">Meeting order</p>
        <h2 data-mt-name>One brief, different perspectives</h2>
        <p data-mt-heading>The project lead chairs the discussion. You choose what moves into production.</p>
        <p data-mt-makers hidden></p>
        <details data-mt-agenda open>
          <summary hidden>See all assignments and connections</summary>
          <ol data-mt-turns></ol>
        </details>
        <p role="status" aria-live="polite" data-mt-status></p>
        <button class="ws-main" data-mt-save disabled>Save meeting for review →</button>
        <p>Saving makes a private workflow. Review the message, recipients and models in Canvas before sending.</p>
      </div>
    </form>
    <noscript>Enable JavaScript to arrange the meeting.</noscript>
  </section>`;
}

const openingField={'main-studio-agent':'route','producer-coordinator':'scope','creative-director':'north'};

function proposition(part,e){
  return `<label class="mt-line">
    <input type="checkbox" value="${e(sourceKey(part))}">
    <span><strong>${e(part.label)}${part.fixed?' · Fixed by creator':''}</strong>
      <span dir="auto">${e(part.value)}</span>${part.fixed?'':approvalNotice(part.value)}</span>
  </label>`;
}

function speaker(row,parts,base,e){
  const lines=parts.filter(part=>part.task===row.id);
  if(!lines.length)return '';
  const first=lines.find(part=>part.field===openingField[row.role])??lines[0];
  const rest=lines.filter(line=>line!==first);
  const flag=lines.some(line=>!line.fixed&&approvalWording(line.value));
  return `<li><a href="${base}/missions/${first.mission}#task-${row.id}">${e(row.specialist)} ↗</a>
    ${flag?'<small class="ws-claim">Check approval wording in this draft.</small>':''}
    ${proposition(first,e)}
    ${rest.length?`<details><summary>More from ${e(row.specialist)} <span data-mt-count></span></summary>
      ${rest.map(part=>proposition(part,e)).join('')}</details>`:''}
  </li>`;
}

function destination(team,leadChoice,e){
  if(!team.length)return '';
  const first=leadChoice?.match;
  const named=leadChoice&&!first?
    `<p class="ws-claim">The reply names ${e(leadChoice.name)}. That role is outside the planned crew. Check the assignment before continuing.</p>`:'';
  return `<div class="mt-destination">
    ${named}
    <label>Who should work on this next?
      <select data-mt-recipient>
        <option value="">The whole crew</option>
        ${team.map(({id,name,task})=>`<option value="${e(id)}" data-task="${e(task)}">${e(name)}${id===first?.id?' · Main’s suggestion':''}</option>`).join('')}
      </select>
    </label>
    <p data-mt-job role="note">${first?`The first role named is ${e(first.name)}. ${e(first.task)}`:'Select a person to review their assignment.'}</p>
  </div>`;
}

function handoff(thread,choice,next,base,e,meeting){
  const members=thread.tasks.filter(t=>t.contribution);
  const choices=jobOptions(meeting.jobs??[]);
  const owner=members.find(t=>t.role===main);
  const answer=owner?.contribution.fields.route;
  const leadChoice=answer?firstMaker(answer,choices):null;
  if(meeting.all)members.sort((a,b)=>Number(b===owner)-Number(a===owner));
  return `<form data-mt-carry method="post" action="${next}">
    <input type="hidden" name="turn" value="${e(thread.mission)}">
    <input type="hidden" name="selection" value="[]">
    <p>Pick up to six fields. Your question and the selected words open as an editable crew brief. The next team will see the fields you keep.</p>
    ${destination(choices,leadChoice,e)}
    <ol>${members.map(t=>speaker(t,choice,base,e)).join('')}</ol>
    <div class="mt-save"><span role="status">No fields selected</span>
      <button class="ws-main" disabled>Prepare the next crew →</button></div>
  </form>`;
}

export function meetingPanel(details,base,e){
  const {entry,threads}=details;
  const {plan,id}=entry;
  if(!plan.meeting){
    const room=threads.find(t=>t.connected);
    return room?`<div class="ws-line">
      <a class="ws-main" data-meeting-room href="${base}/workspace/${id}?room=${room.mission}">Open Studio conversation →</a>
      <span class="ws-caption">Respond to a specialist or ask the lead to compare selected proposals.</span>
    </div>`:'';
  }
  const job=workflows.get(plan.meeting.target);
  const next=`${base}/workspace?from=${id}&amp;job=${job.key}`;
  const contributions=sourceParts(details).filter(part=>!part.sheet);
  const ready=threads.filter(t=>t.mission&&t.tasks.some(task=>task.contribution));
  const active=ready[0];
  const live=threads.find(t=>t.connected);
  return `<section class="mt-after" data-mt-after>
    ${live?`<a class="ws-main" data-meeting-room href="${base}/workspace/${id}?room=${live.mission}">Open Studio conversation →</a>`:''}
    ${!active&&plan.meeting.jobs?.length?`<details><summary>Who can Main recommend for ${e(job.title)}?</summary>
      <dl>${jobOptions(plan.meeting.jobs).map(({name,task})=>`<dt>${e(name)}</dt><dd>${e(task)}</dd>`).join('')}</dl>
    </details>`:''}
    <h2>${active?'What should the next crew use?':'After the discussion'}</h2>
    ${active?`<p>Only you can approve a direction. These are proposals from <a href="${base}/missions/${active.mission}">${e(active.title)} ↗</a>.</p>
      <h3>Next · ${e(job.title)}</h3>
      ${handoff(active,contributions.filter(part=>part.mission===active.mission),next,base,e,plan.meeting)}`:
      '<p>Open the next step with your question. No replies are sent automatically.</p>'}
    <a href="${next}" data-mt-handoff>${active?'Choose from all replies or start with the question':e(job.title)} →</a>
    <a href="${base}/workspace?meeting=${id}">Ask another question</a>
  </section>`;
}
