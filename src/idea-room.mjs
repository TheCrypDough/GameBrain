import { creativeGuides } from './creative-guide.mjs';
import { findSpecialist } from './specialist-roster.mjs';
import { canvasQuestionLink, e, layout, projectPath } from './studio-pages.mjs';

const opening = {
  question: 'The format is open. From your specialty, pick one moment in my brief. Show me what changes if someone watches it, plays it or takes control during a film. Teach me one tradeoff and a quick way to test it. Use three short sentences. You have only the written idea.',
  focus: 'Compare two different first experiments for this moment. Name the format in each title and explain what the audience sees or does. Use one small planning task per experiment. Explain what the choice costs and how the creator can try it.',
  team: ['creative-director', 'game-systems-lead', 'cinematics-editorial-lead', 'marketing-audience-lead',
    'producer-coordinator', 'project-lead'].map(id => [id])
};

const directions = {
  game: ['Game', 'Give the player one move. What changes when they try it?', 'Try a first build'],
  film: ['Film or video', 'Guide the eye or ear. When should the audience notice the change?', 'Plan shots'],
  interactive: ['Playable film', 'Hand over control. What happens if the viewer waits?', 'Create a choice'],
  content: ['Other content', 'Start with an audience. What would make them want more?', 'Open Content Studio']
};

export function ideaDiscussion(idea) {
  const guide = idea.direction === 'content' ? 'audience' : idea.direction || undefined;
  const { team, focus, question, lead } = guide ? creativeGuides[guide] : opening;
  return { guide, lead, focus, question, roles: team.map(([id]) => id),
    requestId: guide ? idea.plan_id : idea.intro_id };
}

function invite(base, idea, { configured, scope, permitted }) {
  const { guide, lead, roles, requestId, question } = ideaDiscussion(idea);
  const names = [lead, ...roles].filter(Boolean).map(id => findSpecialist(id).name);
  const people = `<details><summary>Team and question · ${names.length + 1} roles</summary>
    <p>${names.map(e).join(' · ')} · Main Studio Agent</p><p class="muted">${e(question)}</p></details>`;
  if (!configured || !permitted) return `<p>${!configured ?
    'The team needs a local text model. You can still choose your direction and work by hand.' :
    'Allow Plan for Local specialist conversations and the Main Studio Agent to invite this team.'}</p>
    <p><a href="${base}/missions?agents=1#scope">Planning setup</a></p>${people}`;
  const automatic = scope?.mode === 'yolo';
  return `<p>${guide ? `The ${e(names[0])} assigns the work. Each specialist builds on the previous reply.` :
    'Six leads explore the same moment. The Main Studio Agent compares two ways to try it.'}</p>
    <details data-invite><summary>${scope ? 'Bring in the team' : 'Invite the team to plan'}</summary>${people}
    <form method="post" action="${base}/idea">
      <input type="hidden" name="intent" value="team">
      <input type="hidden" name="requestId" value="${requestId}">
      <input type="hidden" name="scopeId" value="${e(scope?.id)}">
      <label><span>${guide ? 'What should the team carry forward?' : 'What matters most to you?'} <small>Optional</small></span>
        <textarea rows="2" name="emphasis" maxlength="600" placeholder="For example, let the silence build suspense."></textarea></label>
      ${scope ? `<p class="muted">${automatic ? 'Scoped YOLO · Starts immediately.' : 'Review the mission before it runs.'} Local planning only.</p>` :
        `<label>Project permissions for this team
          <select name="mode"><option value="mission">Review each mission first</option>
            <option value="yolo">Scoped YOLO · Run plans automatically</option></select></label>
          <small>Allows local planning only. Building, editing and publishing stay separate.</small>`}
      <button class="action">${!scope ? 'Use this mode for team planning' : automatic ? 'Ask the team now' : 'Draft team discussion'}</button>
    </form></details>`;
}

function proposalOptions(base, mission, task, proposal, production) {
  const saved = JSON.parse(task.proposal_missions || '{}');
  return `<p class="type">${e(task.specialist)} · Recommendation</p>
    <h3>${e(proposal.options[proposal.recommendation - 1].title)}</h3>
    <p>${e(proposal.rationale)}</p>
    ${proposal.options.map((option, index) => `<details>
      <summary>${index === proposal.recommendation - 1 ? 'How to try it' : 'Alternative · ' + e(option.title)}</summary>
      <p class="prose" data-suggestion>${e(option.goal)}</p><p class="muted">${e(option.tradeoff)}</p>
      ${option.tasks.map(item => `<p><strong>${e(item.specialist)}</strong> · ${e(item.instructions)}</p>`).join('')}
      ${!production ? '' : saved[index] ? `<a href="${base}/missions/${e(saved[index])}">Open plan</a>` :
        `<form method="post" action="${base}/missions/${mission.id}/tasks/${task.id}/proposal">
          <input type="hidden" name="option" value="${index}"><button class="quiet">Draft this plan</button></form>`}
    </details>`).join('')}`;
}

export function meetingReport(idea, mission, dispatch) {
  const base = projectPath(idea.project_id);
  const path = `${base}/missions/${mission.id}`;
  const last = mission.tasks.at(-1);
  const proposal = last.lead_proposal && JSON.parse(last.lead_proposal);
  const draft = mission.state === 'draft';
  const pending = mission.tasks.find(task => task.run_state !== 'completed');
  const attention = mission.stale || pending?.last_error || ['failed', 'uncertain', 'needs-evidence'].includes(pending?.run_state);
  const live = Boolean(!proposal && pending && !attention && dispatch && mission.state === 'ready');
  const status = attention ? 'Open the mission to check the next step.' : draft ? 'Waiting for your approval.' :
    !dispatch ? 'Mission dispatch is held.' : live ? `Next up · ${e(pending.specialist)}` : 'Open the mission to check progress.';
  const replies = mission.tasks.filter(task => task.answer && !task.lead_proposal);
  const html = `${proposal ? proposalOptions(base, mission, last, proposal, idea.plan_mission === mission.id)
    : `<p role="status">${status}</p>`}
    <details data-history><summary>Discussion · ${replies.length} of ${mission.tasks.length - 1} replies</summary>
      <p class="prose"><strong>You</strong> · ${e(mission.goal)}</p>
      ${replies.map(task => `<p class="prose"><strong>${e(task.specialist)}</strong> · ${e(task.answer)}</p>`).join('')}
    </details>
    <div class="row"><a data-mission class="${draft ? 'action' : ''}" href="${path}">${draft ? 'Review and approve' : 'Full mission'}</a>
      ${live ? `<a data-refresh href="${base}/idea">Check for replies</a>` : ''}</div>`;
  return { html, live };
}

function choiceForm(base, idea, project) {
  if (idea.has_revision) return `<h2>Work has started</h2><a href="${base}/canvas">Continue with your revision</a>`;
  if (idea.announced) return `<h2>Already announced</h2><p>Withdraw the public announcement before changing the format, title or credit.</p>
    <a href="${base}/marketing/announcement">Manage announcement</a>`;
  return `<h2>Choose a direction</h2>
    <form method="post" action="${base}/idea">
      <input type="hidden" name="intent" value="choose"><input type="hidden" name="briefId" value="${idea.brief_id}">
      <fieldset><legend class="sr-only">Project format</legend>
        ${Object.entries(directions).map(([key, [name, prompt]]) => `<label class="idea-format">
          <input type="radio" required name="direction" value="${key}"><span><strong>${name}</strong>${prompt}</span></label>`).join('')}
      </fieldset>
      <label>Project title<input name="title" required maxlength="120" placeholder="Last train"></label>
      <details><summary>Credit and listing text · ${e(project.creator)}</summary>
        <label>Creator name<input name="creator" required maxlength="100" value="${e(project.creator)}"></label>
        <label>Description<textarea name="description" maxlength="1600" required rows="2">${e(project.description)}</textarea></label>
      </details>
      <small>This sets the format for this project. Your brief and replies stay private.</small>
      <button class="action">Set project direction</button>
    </form>`;
}

function pickedPlan(base, idea, plan) {
  const mission = base + '/missions/' + plan.id;
  const links = [];
  const add = (url, label) => links.push(`<a${links.length ? '' : ' class="action"'} href="${base}${url}">${label}</a>`);
  let cue = '', previous = '';
  if (plan.film) {
    const editor = '/content/playable-film';
    const { draft, missing, ready, otherDraft, versions: [saved, ...older] } = plan.film;
    if (!saved && (!draft || missing)) add(editor + '/stage/' + plan.id, 'Rehearse without footage');
    if (saved) {
      add('/revisions/' + saved.id + '/play', 'Try the paths');
      cue = `<p><strong>${e(saved.label)}</strong> · From draft ${saved.version}</p>`;
      if (saved.screening) add('/missions/' + saved.screening, 'Check screening');
      if (older.length) previous = `<details><summary>Earlier versions of this plan</summary>
        ${older.map(v => `<p><a href="${base}/revisions/${v.id}/play">${e(v.label)} · Draft ${v.version}</a></p>`).join('')}</details>`;
    }
    if (draft) {
      if (missing) cue += `<p>Choose footage for ${missing === 1 ? 'one more scene' : missing + ' more scenes'}.</p>`;
      if (ready && draft !== saved?.version) add(editor + '/rehearse?version=' + draft, 'Rehearse draft ' + draft);
      add(editor, 'Edit draft ' + draft);
    } else if (plan.creatorChoice && otherDraft) add(editor, 'Open current draft');
    else add(editor + '?fromPlan=' + plan.id, otherDraft ? 'Compare with current draft' : 'Stage these choices');
    if (plan.creatorChoice) {
      if ((draft && !missing) || saved) add(editor + '/stage/' + plan.id, 'Original rehearsal');
      return `<section class="picked-plan"><p class="type">Your opening</p><h3>${e(plan.title)}</h3>
        ${cue}<div class="row">${links.join('')}</div>${previous}</section>`;
    }
  }
  if (idea.direction === 'content') add('/marketing?fromPlan=' + plan.id + '#campaign-brief', 'Review this pitch');
  if (plan.delivery === 'completed') {
    if (idea.direction === 'game') {
      if (plan.build?.revision) add('/canvas?revision=' + plan.build.revision, 'Play this build');
      if (plan.build) add('/missions/' + plan.build.id, 'Review build mission');
      add('/prototype/' + idea.brief_id + '?fromPlan=' + plan.id, plan.build ? 'Build again from plan' : 'Prepare this game build');
    }
    if (idea.direction === 'film') {
      if (plan.preview?.revision) add('/canvas?revision=' + plan.preview.revision, 'Watch this revision');
      else if (plan.preview) add('/content/renders/' + plan.preview.id + '/preview', 'Watch the preview');
      if (plan.cut) add('/content/cuts/' + plan.cut.id, 'Open cut from storyboard v' + plan.cut.version);
      if (plan.board) add('/content/storyboards/' + plan.board.id, 'Edit storyboard v' + plan.board.version);
      else add('/content/storyboards?fromPlan=' + plan.id + '#new-sequence', 'Stage these two shots');
    }
  }
  const action = plan.state === 'draft' ? 'Review planning draft' : plan.delivery === 'completed' ? 'Read the handoff' : 'Check planning progress';
  return `<section class="picked-plan"><p class="type">Your plan · ${e(plan.specialist)}</p><h3>${e(plan.title)}</h3>
    ${cue}<div class="row">${links.join('')}<a${links.length ? '' : ' class="action"'} href="${mission}">${action}</a></div>${previous}</section>`;
}

function nextStep(base, idea, scope, plans) {
  const { guide } = ideaDiscussion(idea);
  const { title, lesson } = creativeGuides[guide];
  const question = canvasQuestionLink(base, 'brief', idea.brief_id);
  const target = { game: '/prototype/' + idea.brief_id, film: '/content/storyboards?brief=' + idea.brief_id,
    interactive: '/content/playable-film', content: '/content' }[idea.direction];
  const needsBuild = guide === 'game' && scope && !scope.actions.includes('build');
  return `<p class="type">${directions[idea.direction][0]}</p><h2>${title}</h2><p>${lesson}</p>
    ${plans.map(plan => pickedPlan(base, idea, plan)).join('')}
    ${plans.some(p => p.creatorChoice) && !plans.some(p => p.film?.draft || p.film?.otherDraft)
      ? `<p><a href="${base}${target}">Create another choice</a></p>` : ''}
    <div class="row">${plans.length && idea.direction === 'interactive' ? '' :
      `<a${plans.length ? '' : ' class="action"'} href="${base}${target}">${plans.length ? 'Start separately' : directions[idea.direction][2]}</a>`}
      <a href="${base}/canvas">Open Canvas</a></div>
    ${needsBuild ? '<p>Review Build permissions before the team creates a private game.</p>' : ''}
    <details><summary>Choose a different team</summary><p><a href="${question}?guide=${guide}">Customize the brief and roles</a></p>
      ${guide === 'audience' ? '' : `<p><a href="${question}?guide=audience">Explore your audience</a></p>`}
      <p><a href="${base}/team">Browse everyone</a></p></details>`;
}

export function ideaRoom(project, idea, options) {
  const base = projectPath(project.id);
  const { intro, plan, dispatch } = options;
  const report = mission => {
    const { html, live } = meetingReport(idea, mission, dispatch);
    return `<div data-meeting="${mission.id}"${live ? ' data-live' : ''}>${html}</div>`;
  };
  const current = idea.direction ? plan : intro;
  return layout(idea.direction ? project.title : 'Explore an idea', `<div class="idea-room">
    <nav aria-label="Idea navigation"><a href="/studio">← Studio</a><a href="${base}">Project</a>
      <a href="${base}/canvas">Canvas</a><a href="${base}/team">Team</a></nav>
    <h1>${idea.direction ? e(project.title) : 'Watch, play or both?'}</h1>
    <blockquote class="prose">${e(idea.body)}</blockquote>
    ${!dispatch ? '<p class="notice">Mission dispatch is held. You can still plan by hand.</p>' : ''}
    <div class="idea-columns">
      <section><h2>${idea.direction ? 'Plan the first moment' : 'Ask the leads'}</h2>
        ${idea.direction && intro ? `<details class="idea-earlier"><summary>From the first discussion</summary>${report(intro)}</details>` : ''}
        ${current ? report(current) : invite(base, idea, options)}</section>
      <section>${idea.direction ? nextStep(base, idea, options.scope, options.plans) : choiceForm(base, idea, project)}</section>
    </div></div><script defer src="/idea-progress.js"></script>`, 'studio');
}
