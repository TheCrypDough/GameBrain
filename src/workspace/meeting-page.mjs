import {findSpecialist} from '../specialist-roster.mjs';
import {departmentJobs,chair,director,producer,main} from './meeting-roles.mjs';
import {workflows} from './workflows.mjs';

const names=[chair,director,producer,main].map(id=>findSpecialist(id).name);

export function meetingEditor({prior},base,e){
  const target=prior?.plan.meeting?.target??prior?.plan.key;
  const first=workflows.has(target)&&target!=='meeting'?target:'';
  const groups=Map.groupBy([...workflows.values()].filter(w=>w.key!=='meeting'),w=>w.group);
  return `<section class="mt-room">
    <a href="${base}/workspace${prior?'/'+prior.id:''}">← ${prior?'Previous workflow':'Workspace'}</a>
    <h1>Meet the department heads</h1>
    <p class="mt-intro">Ask one question. The director proposes two approaches. Your departments work through the tradeoffs, then the producer and Main Studio Agent recommend a first step.</p>
    <form data-mt-form data-parent="${prior?.id??''}" method="post">
      <div>
        <label for="mt-topic">What should the team figure out?</label>
        <textarea id="mt-topic" data-mt-topic maxlength="420" rows="4" required dir="auto"
          placeholder="How can the same storm feel dangerous in a film and fair to a player?">${e(prior?.plan.brief??'')}</textarea>
        ${prior?'<p>Only the earlier request and suggested next workflow are filled in. Edit them before sharing. Private results, replies and fixed choices stay behind.</p>':''}
        <label for="mt-next">Where could production start?</label>
        <select id="mt-next" data-mt-target>
          <option value="">Suggest a workflow for me</option>
          ${Array.from(groups,([group,rows])=>`<optgroup label="${e(group)}">${rows.map(w=>
            `<option value="${e(w.key)}"${w.key===first?' selected':''}>${e(w.title)}</option>`).join('')}</optgroup>`).join('')}
        </select>
        <button class="ws-main" type="button" data-mt-pick>Suggest departments →</button>
        <p>Uses the local roster. No model call.</p>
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
        <ol data-mt-turns></ol>
        <p role="status" aria-live="polite" data-mt-status></p>
        <button class="ws-main" data-mt-save disabled>Save meeting for review →</button>
        <p>Saving makes a private workflow. Review the message, recipients and models in Canvas before sending.</p>
      </div>
    </form>
    <noscript>Enable JavaScript to arrange the meeting.</noscript>
  </section>`;
}

export function meetingPanel({entry,threads},base,e){
  const {plan,id}=entry;
  if(!plan.meeting)return '';
  const job=workflows.get(plan.meeting.target);
  const next=`${base}/workspace?from=${id}&amp;job=${job.key}`;
  const finished=threads.some(t=>t.tasks.some(task=>task.contribution));
  return `<section class="mt-after" data-mt-after>
    <h2>After the discussion</h2>
    <p>Replies are proposals. Only you can approve a direction.</p>
    <p>${finished?'The next crew starts with your question. Choose any additional fields to pass on.':'Open the next step with your question. No replies are sent automatically.'}</p>
    <a href="${next}" data-mt-handoff>${e(job.title)} →</a>
    <a href="${base}/workspace?meeting=${id}">Ask another question</a>
  </section>`;
}
