import {encounterLocks} from './inside-roles.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
export function invitation(base,team,e,pair){
  const row=(item,index)=>`<div class="ip-proposal">
    <div><strong>${e(item.title)}</strong> · ${item.held?'Your decision':e(item.name)}</div>
    <p dir="auto">${e(item.word)}</p>
    ${item.rehearse?`<small>Try it · ${e(item.rehearse)}</small>`:''}
    ${item.issue?`<small>${e(item.issue)}</small>`:`<button data-ip-item="${index}" type="button" disabled>Try this</button>`}
  </div>`;
  return `<details class="ip-team" data-ip-team${team?' open':''}>
    <summary>${team?(team.basis?'Saved direction · ':'Crew direction · ')+team.version:'Direct with a crew'}</summary>
    ${team?`<p><a href="${base}/workspace/${team.id}">Open discussion →</a></p>
      ${team.groups.length?`<p>${team.basis?'Matching credits carry forward. Edit a field to replace it or restore it below.':'Each row is a proposal. Play the changed scene before saving a revision.'}</p>
        ${team.groups.length>1?`<label>Discussion<select data-ip-group>${team.groups.map((group,i)=>
          `<option value="${i}">${!i?'Latest answers':'Earlier answers · '+i} · ${group.items.length} suggestions</option>`).join('')}</select></label>`:''}
        <div class="ip-files">
          <button class="ip-main" data-ip-all type="button" disabled>Try the set</button>
          <button data-ip-undo type="button" disabled>Undo try</button>
        </div>
        <aside class="ip-notes" data-ip-cautions hidden aria-label="Check these proposals"></aside>
        <p data-ip-applied role="status">Your settings are unchanged.</p>
        ${team.groups.map((group,i)=>`<details data-ip-group-rows="${i}"${i?' hidden':''}>
          <summary>Review individually · ${group.items.length}</summary>
          ${group.items.map(row).join('')}
        </details>`).join('')}`:`<p>There are no saved proposals yet. Start the assignments from the discussion, then reopen this scene from there.</p>`}`:''}
    <form data-ip-invite method="post">
      ${pair?`<label>Who should direct this pass?
        <select data-ip-department>
          <option value="film">Film crew · cuts and reactions</option>
          <option value="meeting">Encounter crew · dialogue and consequences</option>
        </select>
      </label>
      <div data-ip-meeting hidden>
        <p>The Narrative &amp; Worlds Lead directs an NPC Writer, Dialogue Specialist, Narrative Systems Designer, Gameplay Designer, NPC Behavior Engineer and Screenwriter.</p>
        <p>Describe a situation below. They get the note, actor mark, frame, shot list and only the words you check. They can propose a first meeting from scratch.</p>
        <fieldset data-ip-keep hidden><legend>Keep my words</legend>
          ${Object.entries(encounterLocks).map(([key,{label,limit}])=>`<label class="ip-consent">
            <input type="checkbox" data-ip-hold="${key}" data-limit="${limit}">
            <span>${label}<small data-ip-current="${key}" dir="auto"></small></span>
          </label>`).join('')}
          <p>Checked words go into the assignment and stay fixed. Changing the original clears its check.</p>
        </fieldset>
      </div>`:''}
      <label>${team?'Brief another team':'What should the player decide?'}
        <textarea name="note" maxlength="190" rows="3" required placeholder="Do we risk the last ferry to wait for the scout? Give each choice a different cost."></textarea>
      </label>
      <p data-ip-movie-crew>The Cinematics &amp; Editorial Lead brings a director, narrative designer, gameplay designer, animator, screenwriter and editor. They see this note, the actor mark, handoff frame and shot list.</p>
      <p>Your current choices stay in the private discussion for you to reopen. Check recipients before sending. No footage or voices go to the team.</p>
      <button>Prepare discussion →</button>
      <p role="status" data-ip-invited></p>
    </form>
  </details>`;
}
export function privateCredits(base,crew,e){
  if(!crew)return '';
  return `<details><summary>From the crew · ${crew.items.length}</summary>
    <ul>${crew.items.map(item=>`<li>${e(item.title)} · ${item.held?'Your decision':e(findSpecialist(item.role)?.name??'Specialist')}</li>`).join('')}</ul>
    <a href="${base}/workspace/${e(crew.id)}">Discussion ${crew.version} →</a>
  </details>`;
}

export function teamLink({entry,threads},base){
  const {plan,id}=entry;
  if(plan.key!=='takeover')return '';
  const bound=plan.inside;
  if(!bound)return `<p>To work directly on a film, open a saved scene on <a href="${base}/film-stage">Film stage</a> and choose Make it playable.</p>`;
  const answered=threads.some(t=>t.tasks.some(job=>job.contribution?.shape?.startsWith('inside')));
  return `<section class="ws-next">
    <strong>Rehearse the decision</strong>
    <p>${answered?'Try the replies as a set or pick individual choices.':'You can work by hand now. Come back after the crew replies to try their proposals.'}</p>
    <a class="ws-run" data-ws-inside href="${base}/actors/${bound.take}/stage/${bound.scene}/inside?crew=${id}">${answered?'Try the proposals':'Open saved choices'} →</a>
  </section>`;
}
