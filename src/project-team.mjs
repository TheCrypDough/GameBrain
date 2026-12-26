import { randomUUID } from 'node:crypto';
import { creativeGuides } from './creative-guide.mjs';
import { ideaDiscussion, meetingProgress, meetingReport, pickedPlan, planNavigation } from './idea-room.mjs';
import { readingLink } from './production/discussion.mjs';
import { specialistMessageLimit } from './specialist-conversations.mjs';
import { StudioError } from './studio-fields.mjs';
import { canvasQuestionLink, e, projectPath } from './studio-pages.mjs';

const names = { leads: 'Studio leads', game: 'Game', film: 'Standalone film', interactive: 'Playable film', content: 'Content' };
const location = (base, team) => `${base}?team=${team}#project-team`;
const teamLabel = (key, brief) => names[key] ?? (brief.direction ? names[brief.direction] + ' brief' :
  brief.team_plan ? 'Brief discussion' : brief.roundtable ? 'Project roundtable' : 'Studio lead review');

// Keep the opening roundtable addressable after choosing a format. The two
// film crews have separate discussions, even if the project title changes.
export function projectDiscussion(store, projectId, team) {
  const primary = store.studioIdea(projectId);
  const selected = team?.startsWith('brief.');
  const brief = store.missions.briefMeeting(projectId, selected ? team.slice(6) : null);
  const teams = primary ? [!primary.direction || primary.intro_mission ? 'leads' : null, primary.direction,
    primary.paired && primary.other].filter(Boolean) : [];
  if (brief) teams.push('brief.' + brief.id);
  if (!teams.length && !team) return;
  const key = team || primary?.direction || teams[0];
  if (!teams.includes(key)) throw new StudioError('Choose a team from this project.', 404);
  if (key.startsWith('brief.')) return { key, teams, brief, meetingId: brief.id };
  const idea = key === 'leads' || key === primary.direction ? primary : store.studioIdea(projectId, key);
  const meetingId = key === 'leads' ? primary.intro_mission : idea.plan_mission;
  return { key, idea, meetingId, teams, brief };
}

function contributorFor(meeting, owner) {
  return meeting.tasks.slice(0, -1).find(task => task.specialist === owner) ?? meeting.tasks.at(-2);
}

// Canvas shows the current brief only. Keep older discussions reachable
// through the project, without implying that they reviewed a newer brief.
export function canvasTeamDecisions(store, projectId, brief, idea, scopeId, dispatch) {
  if (!brief) return [];
  const base = projectPath(projectId);
  const rows = [];
  function addCrew(key, meetingId, review) {
    const label = teamLabel(key, review);
    const team = { href: location(base, key), label: 'Team discussion' };
    const plans = review ? store.briefPlans(projectId, review) : key === 'leads' ? [] : store.ideaPlans(projectId, key);
    const meeting = meetingId && store.missions.planningUpdate(projectId, brief.id, meetingId, scopeId);
    const progress = meeting && meetingProgress(meeting, dispatch);
    const answer = progress?.proposal && store.missions.projectFollowUps(projectId, meetingId)[0];
    // Bind the goal to the option the creator picked. It can differ from
    // the recommendation, and both options can have drafts.
    const drafted = progress?.proposal ? Object.entries(JSON.parse(progress.last.proposal_missions)) : [];
    const work = plans.map(plan => {
      const { links, heading } = planNavigation(base, review ?? { direction: key, brief_id: brief.id }, plan);
      const chosen = drafted.find(([, id]) => id === plan.id);
      return { title: plan.title, heading, goal: chosen && progress.proposal.options[chosen[0]].goal, action: links[0] };
    });
    if (review && !review.direction && progress?.proposal) {
      for (const [index, id] of drafted) {
        const { title, goal } = progress.proposal.options[index];
        work.push({ title, goal, heading: 'Your mission', action: { href: base + '/missions/' + id, label: 'Open mission' } });
      }
    }
    const row = { key, label, team, work, answer };
    if (progress && !work.length) {
      const { proposal, last, latest, status, draft } = progress;
      if (proposal) {
        const option = proposal.options[proposal.recommendation - 1];
        row.heading = last.specialist + ' recommends';
        row.title = option.title;
        row.reason = proposal.rationale;
        row.contribution = contributorFor(meeting, option.tasks[0].specialist);
        row.team.label = 'Compare options';
        if (key === 'leads') row.action = { href: base + '/idea#idea-direction',
          label: idea.announced ? 'Review announcement' : 'Choose a direction' };
      } else {
        row.title = status;
        row.contribution = latest;
        if (draft || !progress.live) row.action = { href: base + '/missions/' + meetingId,
          label: draft && !meeting.stale ? 'Review for approval' : 'Check mission' };
      }
    } else if (!work.length) {
      if (!idea?.paired || review) return;
      row.title = 'Plan with the ' + label.toLowerCase() + ' team';
      row.team = { href: base + '/idea' + (key === idea.direction ? '' : '?view=' + key) + '#idea-discussion',
        label: 'Explore this version' };
    }
    rows.push(row);
  }
  if (idea) {
    if (!idea.direction) addCrew('leads', idea.intro_mission);
    else {
      addCrew(idea.direction, idea.plan_mission);
      if (idea.paired) addCrew(idea.other, idea.other_mission);
    }
  }
  const review = store.missions.briefMeeting(projectId, null, brief.id);
  if (review) addCrew('brief.' + review.id, review.id, review);
  return rows;
}

function options(base, meeting, intro, fromBrief) {
  const last = meeting.tasks.at(-1);
  const proposal = JSON.parse(last.lead_proposal);
  const chosen = proposal.recommendation - 1;
  const linked = JSON.parse(last.proposal_missions || '{}');
  function option(index) {
    const item = proposal.options[index];
    const owner = item.tasks[0].specialist;
    const contributor = contributorFor(meeting, owner);
    const excerpt = [...(contributor?.answer ?? '')];
    const handoff = excerpt.length && index === chosen ? `<p class="idea-handoff">
      <strong>${e(contributor.specialist)}</strong> ${e(excerpt.slice(0, 150).join('').trimEnd())}${excerpt.length > 150 ? '…' : ''}</p>` : '';
    return `<p>${e(item.goal)}</p><p class="muted">${e(item.tradeoff)}</p>
      ${handoff}
      ${fromBrief ? `<details><summary>Assignments · ${item.tasks.length}</summary>
        ${item.tasks.map(task => `<p><strong>${e(task.specialist)}</strong> · ${e(task.action)}</p>
          <p>${e(task.instructions)}</p>`).join('')}</details>` : ''}
      ${intro ? '' : linked[index] ? `<a href="${base}/missions/${e(linked[index])}">${fromBrief ? 'Open drafted mission' : 'Open plan'}</a>` :
        meeting.stale ? `<a href="${base}/missions/${meeting.id}">Review changed permissions</a>` :
          `<form method="post" action="${base}/missions/${meeting.id}/tasks/${last.id}/proposal">
            <input type="hidden" name="option" value="${index}">
            <button class="${index === chosen ? 'action' : 'quiet'}">${fromBrief ? 'Draft this mission' : 'Draft plan with ' + e(owner)}</button>
          </form>`}`;
  }
  const recommendation = `<p class="type">${e(last.specialist)} recommends</p>
    <h4>${e(proposal.options[chosen].title)}</h4>
    <p>${e(proposal.rationale)}</p>${option(chosen)}
    <details><summary>Alternative · ${e(proposal.options[1 - chosen].title)}</summary>${option(1 - chosen)}</details>`;
  if (!fromBrief || !Object.keys(linked).length) return recommendation;
  return `<p class="type">From this discussion</p>${Object.entries(linked).map(([index, id]) =>
    `<p><a class="action" href="${base}/missions/${e(id)}">${e(proposal.options[index].title)}</a></p>`).join('')}
    <details><summary>Original recommendation</summary>${recommendation}</details>`;
}

function responses(base, rows, dispatch) {
  function entry(row) {
    const link = base + '/missions/' + row.id;
    return `<article class="team-answer">
      <p><strong>You → ${e(row.specialist)}</strong></p><p class="prose">${e(row.goal)}</p>
      ${row.answer ? `<p class="prose">${e(row.answer)}</p>
        <a href="${canvasQuestionLink(base, 'handoff', row.task_id)}">Continue this reply</a>` :
        `<a href="${link}">${row.state === 'draft' ? 'Review your question for approval' :
          !dispatch ? 'Dispatch held · Open question' : 'Check question progress'}</a>`}
    </article>`;
  }
  if (!rows.length) return '';
  return entry(rows[0]) + (rows.length > 1 ? `<details><summary>Earlier questions</summary>
    ${rows.slice(1).map(entry).join('')}</details>` : '');
}

function ask(base, key, meeting, scope, dispatch) {
  const replies = meeting.tasks.filter(t => t.run_state === 'completed' && t.answer && !t.lead_proposal);
  if (!replies.length) return '';
  return `<details data-team-ask><summary>Team replies · ${replies.length}${scope ? ' · Ask a follow-up' : ''}</summary>
    <p class="prose"><strong>You</strong> · ${e(meeting.goal)}</p>
    ${replies.map(t => `<article><strong>${e(t.specialist)}</strong><p class="prose">${e(t.answer)}</p>
      ${scope ? `<details><summary>Ask ${e(t.specialist)}</summary>
        <form method="post" action="${base}/team-discussion">
          <input type="hidden" name="intent" value="follow-up">
          <input type="hidden" name="team" value="${key}">
          <input type="hidden" name="meetingId" value="${meeting.id}">
          <input type="hidden" name="replyId" value="${t.id}">
          <input type="hidden" name="requestId" value="${randomUUID()}">
          <input type="hidden" name="scopeId" value="${e(scope.id)}">
          <label>Question for ${e(t.specialist)}
            <textarea required rows="2" name="question" maxlength="${specialistMessageLimit}" placeholder="What should I try first, and how will I know it worked?"></textarea></label>
          <p class="meta">Ask about this reply. Your question and their answer stay in the project conversation.</p>
          <button class="action">${scope.mode === 'yolo' ? dispatch ? 'Ask now · Scoped YOLO' : 'Queue question · Dispatch held' : 'Draft question for approval'}</button>
        </form></details>` : ''}</article>`).join('')}
    ${key === 'leads' ? readingLink(base,meeting) : ''}
    <p><a href="${base}/missions/${meeting.id}">Full discussion</a></p>
  </details>`;
}

function nextDecision(base, current, meeting, plans, pending) {
  const { key, idea } = current;
  const intro = key === 'leads';
  if (pending) return pending.html;
  if (meeting) {
    const choice = options(base, meeting, intro, !idea && !current.brief?.direction);
    return plans.length || (intro && idea.direction)
      ? `<details><summary>Original recommendation</summary>${choice}</details>` : choice;
  }
  const room = base + '/idea' + (idea.secondary ? '?view=' + key : '');
  const lesson = intro ? 'Should the audience watch this moment, play it or take control partway through?' :
    creativeGuides[ideaDiscussion(idea).guide].lesson;
  return `<p>${e(lesson)}</p><a href="${room}#idea-discussion">${intro ? 'Explore with the leads' : 'Invite the team to plan'}</a>`;
}

export function projectTeam(store, projectId, current, { dispatch, scope }) {
  if (!current) return;
  const { key, idea, meetingId, teams, brief } = current;
  const base = projectPath(projectId);
  const intro = key === 'leads';
  const meeting = meetingId && store.missions.details(projectId, meetingId);
  const plans = intro ? [] : idea ? store.ideaPlans(projectId, key) : store.briefPlans(projectId, brief);
  const replies = meeting ? store.missions.projectFollowUps(projectId, meetingId) : [];
  const complete = meeting?.complete && meeting.tasks.at(-1).lead_proposal;
  const pending = meeting && !complete && meetingReport(idea, meeting, dispatch, location(base, key));
  const active = pending?.live || (dispatch && replies.some(row => row.state === 'ready' && !row.failed &&
    !['failed', 'uncertain', 'needs-evidence', 'completed'].includes(row.delivery)));
  const team = teams.length === 1 ? `<strong>${teamLabel(key, brief)}</strong>` :
    `<nav aria-label="Project teams" class="row">${teams.map(view =>
      `<a href="${location(base, view)}"${view === key ? ' aria-current="page"' : ''}>${teamLabel(view, brief)}</a>`).join('')}</nav>`;
  const questions = responses(base, replies, dispatch) +
    (active && !pending ? `<a class="meta" href="${location(base, key)}">Refresh team update</a>` : '');
  const result = `${plans.map(plan => pickedPlan(base, idea ?? brief, plan)).join('')}
    ${nextDecision(base, current, meeting, plans, pending)}
    ${intro && !idea.direction ? `<p><a class="action" href="${base}/idea#idea-direction">${idea.has_revision ? 'Continue with your revision' :
      idea.announced ? 'Review announcement' : 'Choose a direction'}</a></p>` : ''}`;
  const form = complete ? ask(base, key, meeting, scope, dispatch) : '';
  const poll = active ? `${base}/team-discussion?panel=${key}&amp;meeting=${meetingId}` : '';
  const panel = `<section id="project-team" class="project-team" aria-label="Idea and team" tabindex="-1">
    ${team}${idea ? '' : `<details><summary>Original brief</summary><p class="prose">${e(brief.brief)}</p></details>`}
    <div data-team-questions>${questions}</div>
    <div data-team-result${pending ? ' data-pending' : ''}>${result}</div><div data-team-form>${form}</div>
    <script defer data-team-poll="${poll}" src="/project-team.js"></script>
  </section>`;
  return { panel, result, questions, form, active: Boolean(active), title: !meeting ? 'Plan with the team' :
    plans.length ? 'Continue your plan' : complete ? 'Review team options' : 'Team discussion' };
}
