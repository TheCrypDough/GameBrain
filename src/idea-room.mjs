import { creativeGuides } from './creative-guide.mjs';
import {picturePanel,picturePlayers,sharedPictures} from './production/first-pass.mjs';
import {crewPreview} from './workspace/opening-crew.mjs';
import {pitchGuest,guestTask} from './idea-specialist.mjs';
import {guestForm} from './idea-specialist-page.mjs';
import { firstDiscussion,ideaProduction,kickoffTitle,sharedPanel } from './production/opening.mjs';
import { openingTrial,openingCut } from './production/openings.mjs';
import { readingLink } from './production/discussion.mjs';
import { findSpecialist, specialistConsultant } from './specialist-roster.mjs';
import { studioLead } from './lead-review.mjs';
import { clientAssignments } from './subscriptions/routing.mjs';
import { confirmedService,draftDestinations,questionModels } from './subscriptions/page.mjs';
import { canvasQuestionLink, e, layout, projectPath } from './studio-pages.mjs';

const opening = {
  question: 'The format is open. From your specialty, pick one moment in my brief. Show me what changes if someone watches it, plays it or takes control during a film. Teach me one tradeoff and a quick way to test it. Use three short sentences. You have only the written idea.',
  focus: 'Compare two first experiments. Name the format in each title. Show what the audience sees or does. Give each one small planning task. Explain which two leads shaped your recommendation and how to test their tradeoff. Never invent disagreement.',
  team: [
    ['creative-director', 'Find the moment worth keeping in every version.'],
    ['game-systems-lead', 'Suggest a move that could change the outcome.'],
    ['cinematics-editorial-lead', 'Show how picture or sound could reveal the same moment.'],
    ['marketing-audience-lead', 'Identify who might want to see more and why.'],
    ['producer-coordinator', 'Find the smallest rehearsal that could settle the question.'],
    ['project-lead', 'Decide what to compare and what can wait.']
  ]
};

const directions = {
  game: ['Game', 'Give the player one move. What changes when they try it?', 'Try a first build'],
  film: ['Film or video', 'Guide the eye or ear. When should the audience notice the change?', 'Plan shots'],
  interactive: ['Playable film', 'Hand over control. What happens if the viewer waits?', 'Create a choice'],
  content: ['Other content', 'Start with an audience. What would make them want more?', 'Open Content Studio']
};

export function ideaDiscussion(idea) {
  const guide = idea.direction === 'content' ? 'audience' : idea.direction || undefined;
  const { team, focus, question, lead } = guide ? creativeGuides[guide] : firstDiscussion(idea,opening);
  const guest=!guide&&pitchGuest(idea.guest_id);
  const invited=guest?[...team,[guest.id,guestTask(guest)]]:team;
  return { guide, lead, focus:guest?focus+' Weigh the '+guest.name+'’s suggestion in the comparison.':focus,
    question, team:invited, roles:invited.map(([id]) => id),
    requestId: guide ? idea.plan_id : idea.intro_id };
}

function crew(idea) {
  const { team, lead } = ideaDiscussion(idea);
  return [
    ...(lead ? [[findSpecialist(lead).name, 'Divide the brief into assignments for this crew.']] : []),
    ...team.map(([id, work]) => [findSpecialist(id).name, work]),
    ['Main Studio Agent', 'Compare two approaches and recommend one to try.']
  ];
}

export function ideaPath(base, idea, suffix = '') {
  return base + '/idea' + suffix + (idea.secondary ? '?view=' + idea.direction : '');
}

// A crew change on a second device must be visible before the first mission,
// including the comparison at the end of the discussion.
export function ideaDestinations(idea,runner,conversations){
  const {roles,lead}=ideaDiscussion(idea);
  const seats=[...(lead?[lead]:[]),...roles,studioLead.guideRoleId];
  const routing=conversations.routing(idea.project_id);
  const clients=clientAssignments(idea.project_id,routing);
  const selected=Object.fromEntries(seats.filter(id=>clients?.[id]).map(id=>[id,clients[id]]));
  const missing=seats.filter(id=>{
    const model=routing.selected.get(id);
    return !(runner.roleModelAvailable?.(model)??(!runner.needsRoleModel||Boolean(model)));
  });
  return {seats,selected,missing,textOnly:Boolean(lead&&Object.keys(selected).length)};
}

function invite(base, idea, { configured, scope, permitted, destinations, review }) {
  const { guide, requestId, question } = ideaDiscussion(idea);
  const members = crew(idea);
  const {seats,selected,missing,textOnly}=destinations;
  const online=Object.keys(selected).length;
  const {label,notice}=questionModels(selected,base,missing.length ? undefined : review,e);
  const people = `<details><summary>Team and question · ${members.length} roles</summary>
    <ol class="idea-crew">${members.map(([name, work],i) => `<li><strong>${e(name)}</strong>${label(seats[i])} ${e(work)}</li>`).join('')}</ol>
    <p class="muted">${e(question)}</p></details>`;
  if(missing.length&&!review)return `<p>Choose models for the remaining roles or connect a local default.</p>
    <p>${missing.map(id=>e(findSpecialist(id).name)).join(' · ')}</p>
    <p><a class="action" href="${base}/providers">Choose models</a></p>${people}`;
  if (!configured || !permitted) return `<p>${!configured ?
    'The team needs a local text model or a model assigned to each role. You can still choose your direction and work by hand.' :
    'Allow Plan for Local specialist conversations and the Main Studio Agent to invite this team.'}</p>
    <p><a href="${base}/missions?agents=1#scope">Planning setup</a></p>${people}`;
  const automatic = scope?.mode === 'yolo';
  return `<p>${guide ? `The ${e(members[0][0])} assigns the work. Each specialist builds on the previous reply.` :
    'Six leads'+(idea.guest_id?' and your specialist':'')+' explore the same moment. The Main Studio Agent compares two ways to try it.'}</p>
    <details data-invite${review?' open':''}><summary>${scope ? 'Bring in the team' : 'Invite the team to plan'}</summary>${people}
    <form method="post" action="${ideaPath(base, idea)}#idea-discussion">
      <input type="hidden" name="intent" value="team">
      ${!guide&&idea.guest_id?`<input type="hidden" name="guestId" value="${e(idea.guest_id)}">`:''}
      <input type="hidden" name="requestId" value="${requestId}">
      <input type="hidden" name="scopeId" value="${e(scope?.id)}">
      ${textOnly?`<input type="hidden" name="comparison" value="text">
        <p><strong>Compare two text plans</strong> · The crew will propose two ways to try this idea. You can draft one follow-up for review. Building, staging and rendering need their own steps.</p>`:''}
      <label><span>${guide ? 'What should the team carry forward?' : 'What matters most to you?'} <small>Optional</small></span>
        <textarea rows="2" name="emphasis" maxlength="600" placeholder="For example, let the silence build suspense.">${e(review?.fields.emphasis??'')}</textarea></label>
      ${missing.length?`<input type="hidden" name="checkModels" value="yes">
        <p role="alert">Choose a model for ${missing.map(id=>e(findSpecialist(id).name)).join(' · ')}.
        Your note is still here. <a href="${base}/providers" target="_blank" rel="noopener">Choose models ↗</a></p>`:''}
      ${online&&!missing.length?`<section aria-label="Subscription destinations" class="crew-models">
        <strong>Up to ${online} subscription request${online===1?'':'s'}</strong>
        ${review?'':`<ul>${seats.filter(id=>selected[id]).map(id=>`<li>${e(selected[id].name)}${label(id)}</li>`).join('')}</ul>`}
        <small>Includes the private brief, your note, project context and earlier replies. Account limits apply.</small></section>`:''}
      ${notice}
      ${scope ? `<p class="muted">${automatic ? 'Scoped YOLO · Starts immediately.' : 'Review the mission before it runs.'} ${online?'Text planning only.':'Local planning only.'}</p>` :
        `<label>Project permissions for this team
          <select name="mode"><option value="mission">Review each mission first</option>
            <option value="yolo"${review?.fields.mode==='yolo'?' selected':''}>Scoped YOLO · Run plans automatically</option></select></label>
          <small>Allows ${online?'text':'local'} planning only. Building, editing and publishing stay separate.</small>`}
      <button class="action">${missing.length ? 'Check models again' : !scope ? 'Use this mode for team planning' : automatic ? 'Ask the team now' : 'Draft team discussion'}</button>
    </form></details>`;
}

// The same check governs both the form and its POST. Only the current crew
// and its single-specialist planning drafts can run inside this idea.
export function ideaAction(idea, mission, plan, { scope, configured, permitted, dispatch }) {
  if (!dispatch || !configured || !permitted || !scope || mission.complete || mission.stale ||
    !mission.reviewKey || !mission.tasks.every(t => t.action === 'plan')) return;
  if (plan) {
    if (plan.creatorChoice || plan.id !== mission.id || mission.tasks.length !== 1 ||
      mission.tasks[0].agent_id !== specialistConsultant.id || mission.tasks[0].specialist !== plan.specialist) return;
  } else {
    if (mission.id !== (idea.direction ? idea.plan_mission : idea.intro_mission)) return;
    const members = crew(idea);
    if (members.length !== mission.tasks.length || !mission.tasks.every((task, i) =>
      task.specialist === members[i][0] && task.agent_id === (i === members.length - 1 ? studioLead : specialistConsultant).id)) return;
  }
  if (mission.state === 'draft' && scope.mode === 'mission') return 'approve';
  if (mission.state === 'ready') return 'pause';
  if (mission.state === 'paused') return 'resume';
}

function controls(base, idea, mission, action) {
  if (!action) return '';
  const discussion = mission.id === idea.plan_mission || mission.id === idea.intro_mission;
  const approve = action === 'approve';
  const button = approve ? (discussion ? 'Approve discussion' : 'Approve plan') :
    action === 'pause' ? 'Pause team' : 'Resume team';
  const note = approve ? 'Planning only. Building, editing and publishing stay separate.' :
    `Pausing holds new assignments for this ${discussion ? 'discussion' : 'plan'}. Work already sent can finish.`;
  return `<form data-control${approve ? ' data-approval' : ''} method="post" action="${ideaPath(base, idea)}">
    <input type="hidden" name="intent" value="${action}">
    <input type="hidden" name="missionId" value="${mission.id}">
    <input type="hidden" name="reviewed" value="${e(mission.reviewKey)}">
    <small>${note}</small>
    <div class="row"><button class="${approve ? 'action' : 'quiet'}">${button}</button>
      ${approve ? `<a data-mission href="${base}/missions/${mission.id}">${discussion ? 'Full mission' : 'Review planning draft'}</a>` : ''}</div>
    <span role="alert"></span>
  </form>`;
}

function proposalOptions(base, mission, task, proposal, production, idea) {
  const film = openingCut(idea,mission,proposal,0);
  const saved = JSON.parse(task.proposal_missions || '{}');
  return `<p class="type">${e(task.specialist)} · Recommendation</p>${confirmedService(task,e)}
    <h3>${e(proposal.options[proposal.recommendation - 1].title)}</h3>
    <p>${e(proposal.rationale)}</p>
    ${openingTrial(idea, mission, proposal, e)}
    ${proposal.storyAnchor ? `<aside class="idea-note" data-story-anchor><strong>Check against your pitch</strong>
      <p class="prose">${e(proposal.storyAnchor)}</p><small>The Project Lead picked these words. Check the cost in each suggestion before using it.</small>
      <small>Book by the Creative Director · Film by the Cinematics &amp; Editorial Lead · Game by the Game Systems Lead</small></aside>` : ''}
    ${proposal.options.map((option, index) => `<details${production && index === proposal.recommendation - 1 ? ' open' : ''}>
      <summary>${index === proposal.recommendation - 1 ? 'How to try it' : 'Alternative · ' + e(option.title)}</summary>
      <p class="prose" data-suggestion>${e(option.goal)}</p><p class="muted">${e(option.tradeoff)}</p>
      ${option.tasks.map(item => `<p><strong>${e(item.specialist)}</strong> · ${e(item.instructions)}</p>`).join('')}
      ${option.storyDraft && !mission.stale ? `<div class="row">
        <a data-try-book target="_blank" rel="noopener" href="${base}/manuscript/new#experiment-${index}">Try the book line ↗</a>
        ${film ? `<a data-try-film target="_blank" rel="noopener" href="${base}/idea/cut/${mission.id}/${index}">Try a film cut ↗</a>` : ''}
        <a data-try-scene target="_blank" rel="noopener" href="${base}/story-lab/moment#experiment-${index}">Rehearse the scene ↗</a>
      </div><small>Try a line on the page, time two shots or prepare a private scene brief. Check the words before you invite anyone.</small>` : ''}
      ${!production ? '' : saved[index] ? `<a href="#plan-${e(saved[index])}">Open plan</a>` :
        `<form method="post" action="${base}/missions/${mission.id}/tasks/${task.id}/proposal">
          <input type="hidden" name="fromIdea" value="${e(production)}">
          <input type="hidden" name="option" value="${index}"><button class="${index === proposal.recommendation - 1 ? 'action' : 'quiet'}">Draft this plan</button></form>`}
    </details>`).join('')}`;
}

export function meetingProgress(mission, dispatch) {
  const last = mission.tasks.at(-1);
  const proposal = last.lead_proposal && JSON.parse(last.lead_proposal);
  const draft = mission.state === 'draft';
  const pending = mission.tasks.find(task => task.run_state !== 'completed');
  const attention = mission.stale || pending?.last_error || ['failed', 'uncertain', 'needs-evidence'].includes(pending?.run_state);
  const live = Boolean(!proposal && pending && !attention && dispatch && mission.state === 'ready');
  const status = attention ? 'Open the mission to check the next step.' : draft ? 'Waiting for your approval.' :
    !dispatch ? 'Mission dispatch is held.' : mission.state === 'paused' ? 'Team paused.' : live ? `Next up · ${pending.specialist}` : 'Open the mission to check progress.';
  const replies = mission.tasks.filter(task => task.answer && !task.lead_proposal);
  const latest = replies.at(-1);
  return { last, proposal, draft, pending, live, status, replies, latest };
}

export function meetingReport(idea, mission, dispatch, refresh, options) {
  const base = projectPath(mission.project_id);
  const path = `${base}/missions/${mission.id}`;
  const { last, proposal, draft, pending, live, status, replies, latest } = meetingProgress(mission, dispatch);
  const action = options && ideaAction(idea, mission, null, options);
  if (action === 'approve') {
    const members = mission.id === idea.intro_mission
      ? mission.tasks.map(t => [t.specialist, t.instructions]) : crew(idea);
    return { live: false, html: `<p role="status">Waiting for your approval.</p>
      <ol class="idea-assignments">${members.map(([name, duty]) =>
        `<li><strong>${e(name)}</strong> · ${e(duty)}</li>`).join('')}</ol>
      <details data-history><summary>Question and full assignments</summary>
        <p class="prose">${e(mission.goal)}</p>
        ${mission.tasks.map(task => `<p class="prose"><strong>${e(task.specialist)}</strong> · ${e(task.instructions)}</p>`).join('')}
      </details>${draftDestinations(mission.tasks,e)}${controls(base, idea, mission, action)}` };
  }
  const excerpt = latest && [...latest.answer];
  const work = live && idea && (mission.id === idea.intro_mission ? [pending.specialist,pending.instructions]
    : crew(idea).find(([name]) => name === pending.specialist));
  const handoff = latest && !proposal ? `<p class="idea-handoff"><strong>${e(latest.specialist)}</strong>
    ${e(excerpt.slice(0, 160).join('').trimEnd())}${excerpt.length > 160 ? '…' : ''}</p>` : '';
  const html = `${proposal ? proposalOptions(base, mission, last, proposal, idea?.plan_mission === mission.id && idea.direction, idea)
    : `${handoff}<p role="status">${e(status)}${work ? `<small>${e(work[1])}</small>` : ''}</p>`}
    <details data-history><summary>Discussion · ${replies.length} of ${mission.tasks.length - 1} replies</summary>
      <p class="prose"><strong>You</strong> · ${e(mission.goal)}</p>
      ${replies.map(task => `<p class="prose"><strong>${e(task.specialist)}</strong>${confirmedService(task,e)} · <span data-voice="${e(task.specialist)}">${e(task.answer)}</span></p>`).join('')}
      ${idea?.intro_mission === mission.id ? readingLink(base,mission) : ''}
    </details>
    ${controls(base, idea, mission, action)}
    <div class="row"><a data-mission class="${draft ? 'action' : ''}" href="${path}">${draft ? 'Review and approve' : 'Full mission'}</a>
      ${live ? `<a data-refresh href="${refresh ?? ideaPath(base, idea)}">Check for replies</a>` : ''}</div>`;
  return { html, live };
}

function choiceForm(base, idea, project, together) {
  if (idea.has_revision) return `<h2>Work has started</h2><a href="${base}/canvas">Continue with your revision</a>`;
  if (idea.announced) return `<h2>Already announced</h2><p>Withdraw the public announcement before changing the format, title or credit.</p>
    <a href="${base}/marketing/announcement">Manage announcement</a>`;
  return `<h2>${together?'Choose a first release':'Choose a direction'}</h2>
    ${together?'<p>Optional. Set up the production tools and listing for one release. The other pieces can stay in your plan.</p>':''}
    <form method="post" action="${base}/idea">
      <input type="hidden" name="intent" value="choose"><input type="hidden" name="briefId" value="${idea.brief_id}">
      <fieldset><legend class="sr-only">Project format</legend>
        ${Object.entries(directions).map(([key, [name, prompt]]) => `<label class="idea-format">
          <input type="radio" required name="direction" value="${key}"><span><strong>${name}</strong>${prompt}</span></label>`).join('')}
      </fieldset>
      <label>Project title<input name="title" required maxlength="120" placeholder="Last train"></label>
      <label><span>My direction <small>Optional · Private</small><small data-note-length aria-hidden="true"></small></span>
        <textarea name="directionNote" maxlength="600" rows="2" placeholder="What should survive the first cut?"></textarea></label>
      <small>Save a thought for this version. You decide later what to share with the team.</small>
      <details><summary>Credit and listing text · ${e(project.creator)}</summary>
        <label>Creator name<input name="creator" required maxlength="100" value="${e(project.creator)}"></label>
        <label>Description<textarea name="description" maxlength="1600" required rows="2">${e(project.description)}</textarea></label>
      </details>
      <small>Both film formats let you try the other version later. Your brief and replies stay private.</small>
      <button class="action">Set project direction</button>
    </form>`;
}

// Project conversation and Live Canvas must agree on which work belongs to
// the plan, especially when another crew has rendered a different preview.
export function planNavigation(base, idea, plan) {
  const links = [];
  const add = (url, label) => links.push({ href: base + url, label });
  let cue = '', previous = '';
  if(plan.textOnly){
    add('/missions/'+plan.id,plan.state==='draft'?'Review planning draft':plan.delivery==='completed'?'Read the handoff':'Check planning progress');
    return {heading:'Text plan · '+plan.specialist,links,cue,previous};
  }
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
      return { heading: 'Your opening', links, cue, previous };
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
  add('/missions/' + plan.id, action);
  return { heading: 'Your plan · ' + plan.specialist, links, cue, previous };
}

export function planReport(base, idea, plan, mission, options) {
  const { live, status } = meetingProgress(mission, options.dispatch);
  const action = ideaAction(idea, mission, plan, options);
  if (action === 'approve') {
    const html = `<p class="prose">${e(mission.goal)}</p><p class="prose">${e(mission.tasks[0].instructions)}</p>
      ${draftDestinations(mission.tasks,e)}${controls(base, idea, mission, action)}`;
    return { live: false, html: pickedPlan(base, idea, plan, { html, review: true }) };
  }
  const answer = mission.complete && mission.tasks.length === 1 && mission.tasks[0].answer;
  const html = answer ? `<p class="prose idea-handoff">${e(answer)}</p>${confirmedService(mission.tasks[0],e)}` :
    `${mission.state==='draft'?draftDestinations(mission.tasks,e):''}<p role="status">${e(status)}</p>${live ? `<a data-refresh href="${ideaPath(base, idea)}#plan-${plan.id}">Check for reply</a>` : ''}`;
  return { live, html: pickedPlan(base, idea, plan, { html: html + controls(base, idea, mission, action) }) };
}

export function pickedPlan(base, idea, plan, report) {
  const { heading, links, cue, previous } = planNavigation(base, idea, plan);
  const actions = links.filter(link => !report?.review || link.href !== base + '/missions/' + plan.id)
    .map(({ href, label }, i) => `<a${i ? '' : ' class="action"'} href="${href}">${label}</a>`).join('');
  const navigation = cue + (actions ? `<div class="row">${actions}</div>` : '') + previous;
  // A playable rehearsal and an audience pitch already work from the proposal.
  // Keep those and any existing work ahead of the extra planning step.
  const resume = plan.film || idea.direction === 'content' || plan.board || plan.build;
  const work = report?.html ?? '';
  return `<section class="picked-plan"><p class="type">${e(heading)}</p><h3>${e(plan.title)}</h3>
    ${resume ? navigation + work : work + navigation}</section>`;
}

function manualWork(base, idea, { manual, saved, plans }) {
  if (!manual) return '';
  const game = idea.direction === 'game';
  const action = game ? 'Make a choice game' : 'Try a two-shot cut';
  const start = ideaPath(base, idea, '/rehearse');
  const create = `<a data-switch href="${start}"${plans.length || saved ? '' : ' class="action"'}>${action}</a>`;
  if (saved) {
    const href = game ? `${base}/canvas?revision=${saved.id}` :
      `${base}/content/storyboards/${saved.id}/${saved.version}/rehearse`;
    return `<div class="row"><a class="${plans.length ? 'quiet' : 'action'}" href="${href}">${game ?
      'Play ' + e(saved.label) : 'Rehearse ' + e(saved.title) + ' · v' + saved.version}</a>
      ${game ? `<a href="${base}/revisions/${saved.id}/story">Edit decisions</a>` : ''}
      ${create}</div>`;
  }
  return `<div class="row">${create}</div><small>${game ? 'Play and rewrite three decisions' :
    'Listen across a cut and change the timing'} with an editable example. No model or assets needed.</small>`;
}

function nextStep(base, idea, options) {
  const { scope, plans, meeting } = options;
  const { guide } = ideaDiscussion(idea);
  const { title, lesson } = creativeGuides[guide];
  const question = canvasQuestionLink(base, 'brief', idea.brief_id);
  const target = { game: '/prototype/' + idea.brief_id, film: '/content/storyboards?brief=' + idea.brief_id,
    interactive: '/content/playable-film', content: '/content' }[idea.direction];
  const needsBuild = guide === 'game' && scope && !scope.actions.includes('build');
  return `<p class="type">${directions[idea.direction][0]}</p><h2>${title}</h2><p>${lesson}</p>
    ${plans.map(plan => {
      if (plan.creatorChoice) return pickedPlan(base, idea, plan);
      const { html, live } = planReport(base, idea, plan, meeting(plan.id), options);
      return `<div id="plan-${plan.id}" data-plan="${plan.id}"${live ? ' data-live' : ''}>${html}</div>`;
    }).join('')}
    ${plans.some(p => p.creatorChoice) && !plans.some(p => p.film?.draft || p.film?.otherDraft)
      ? `<p><a href="${base}${target}">Create another choice</a></p>` : ''}
    ${manualWork(base, idea, options)}
    <div class="row">${plans.length && idea.direction === 'interactive' ? '' :
      `<a${plans.length || options.manual ? '' : ' class="action"'} href="${base}${target}">${plans.length ? 'Start separately' : directions[idea.direction][2]}</a>`}
      <a href="${base}/canvas">Open Canvas</a></div>
    ${needsBuild ? '<p>Review Build permissions before the team creates a private game.</p>' : ''}
    <details><summary>Choose a different team</summary><p><a href="${question}?guide=${guide}">Customize the brief and roles</a></p>
      ${guide === 'audience' ? '' : `<p><a href="${question}?guide=audience">Explore your audience</a></p>`}
      <p><a href="${base}/team">Browse everyone</a></p></details>`;
}

function versions(base, idea) {
  if (!idea.other) return '';
  const names = { film: 'Standalone film', interactive: 'Playable film' };
  if (!idea.paired) return `<form class="idea-pair" data-switch method="post" action="${ideaPath(base, idea)}">
    <input type="hidden" name="intent" value="pair"><input type="hidden" name="briefId" value="${idea.brief_id}">
    <input type="hidden" name="direction" value="${idea.other}">
    <button class="quiet">Try a ${names[idea.other].toLowerCase()}</button>
    <small>Keep this version. Start a separate plan from the same brief.</small></form>`;
  const second = idea.secondary ? idea.direction : idea.other;
  return `<nav aria-label="Film versions">${Object.entries(names).map(([view, name]) =>
    `<a data-switch href="${base}/idea${second === view ? '?view=' + view : ''}"${view === idea.direction ? ' aria-current="page"' : ''}>${name}</a>`
  ).join('')}</nav>`;
}

function borrow(other, idea) {
  const text = other?.tasks.at(-1).lead_proposal;
  if (!text) return '';
  const proposal = JSON.parse(text);
  const option = proposal.options[proposal.recommendation - 1];
  return `<details class="idea-earlier"><summary>Bring in the ${idea.other === 'film' ? 'film' : 'playable film'} recommendation</summary>
    <h3>${e(option.title)}</h3><p class="prose" data-suggestion>${e(option.goal)}</p>
    <small>This crew gets the brief and whatever you keep in your note.</small></details>`;
}

export function ideaRoom(project, idea, options) {
  const base = projectPath(project.id);
  const { intro, plan, dispatch } = options;
  const report = mission => {
    const { html, live } = meetingReport(idea, mission, dispatch, undefined, options);
    return `<div data-meeting="${mission.id}"${live ? ' data-live' : ''}>${html}</div>`;
  };
  const current = idea.direction ? plan : intro;
  const together=ideaProduction(idea,options.production);
  const goToTeam=current?'See discussion':options.configured&&options.permitted&&!options.destinations.missing.length?
    'Ask the leads':'Set up the team';
  const launch=together?sharedPanel(base,together,e,goToTeam,
    together.saved&&options.pieceSaves?.(together.saved.id)):'';
  const chosen = options.plans.length > 0;
  const discussion = `<section id="idea-discussion"><h2>${!idea.direction ? current ? 'From the leads' : 'Ask the leads' : chosen ? 'Team discussion' : 'Plan the first moment'}</h2>
    ${options.directionNote ? `<aside class="idea-note"><strong>My direction · Private</strong>
      <p class="prose" data-kept>${e(options.directionNote)}</p></aside>` : ''}
    ${idea.direction && intro ? `<details class="idea-earlier"><summary>From the first discussion</summary>${report(intro)}</details>` : ''}
    ${!current && options.configured && options.permitted ? borrow(options.other, idea) : ''}
    ${current ? report(current) : idea.direction?invite(base,idea,options):`<div data-opening-crew>
      ${guestForm(base,idea,e)}${invite(base,idea,options)}</div>`}
    <nav aria-label="Team tools">
      ${current ? `<a href="${base}?team=${idea.direction || 'leads'}#project-team">Project conversation</a>` : ''}
      <a href="${base}/workspace?idea=1">Find a crew for this idea</a>
      <a href="${base}/team">Team</a><a href="${base}/providers">Providers &amp; models</a>
    </nav></section>`;
  const desk=base+'/story-lab/moment'+(idea.secondary?'?view='+idea.direction:'');
  const practice = `<nav class="idea-demo" aria-label="Private rehearsals">
    <a class="idea-opening" href="${desk}#opening" target="_blank" rel="noopener">Try your opening ↗</a>
    <a href="${desk}" target="_blank" rel="noopener">Rehearse your idea ↗</a>
    <a href="${base}/story-lab/tide" target="_blank" rel="noopener">Walk into a scene ↗</a>
    </nav>`;
  // Make the way back to an existing production the first action on a phone.
  const resume = chosen || options.saved;
  const preview=!resume&&!current&&!idea.direction?crewPreview(idea.body,project.media,base,e,options.draftId):'';
  const first=!resume&&!current&&!idea.direction&&!together?options.firstPictures?.():null;
  const pictures=first??sharedPictures(together?.outputs,!resume&&!current?together?.seed:undefined);
  if(pictures?.levels||first?.rows.some(r=>r.picture.kind==='level'))options.allowPlayer?.();
  const pictureFirst=preview&&!together?.saved&&together?.outputs.some(r=>['animation','feature','stopmotion'].includes(r.kind));
  const work = `<section id="idea-direction">${idea.direction ? nextStep(base, idea, options) : choiceForm(base, idea, project,together)}${resume?practice:''}</section>`;
  return layout(idea.direction ? project.title : 'Explore an idea', `<div class="idea-room">
    <nav aria-label="Idea navigation"><a href="/studio">← Studio</a><a href="${base}/production">${pictures?'<span class="ip-long">Production </span><span class="ip-plan">plan</span>':'Production plan'}</a><a href="${base}/manuscript">Manuscript</a><a href="${base}">Project</a>
      <a href="${base}/canvas">Canvas</a></nav>
    <h1>${idea.direction ? e(project.title) : together?kickoffTitle(together):first?'Your first pass':'Watch, play or both?'}</h1>
    <blockquote class="prose">${e(idea.body)}</blockquote>
    ${picturePanel(base,pictures,e,options.canPinFirst)}
    ${pictureFirst?preview:''}
    ${!idea.direction?launch:''}
    ${pictureFirst?'':preview}
    ${resume?'':practice}
    ${versions(base, idea)}
    ${!dispatch ? '<p class="notice">Mission dispatch is held. You can still plan by hand.</p>' : ''}
    <div class="idea-columns">${chosen || options.saved || (!current && (!options.configured || !options.permitted || !dispatch)) ? work + discussion : discussion + work}</div>
    ${idea.direction?launch:''}
    </div>${picturePlayers(pictures,e)}${!current&&!idea.direction?'<script defer src="/idea-specialist.js"></script>':''}<script defer src="/idea-progress.js"></script>`, 'studio');
}
