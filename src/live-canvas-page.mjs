import { randomUUID } from 'node:crypto';
import { openingBrief } from './canvas-opening.mjs';
import { front } from './figure/inside-markup.mjs';
import { teamModelPanel, replyService } from './subscriptions/page.mjs';
import { browserQaStep } from './browser-qa-plan.mjs';
import { creativeGuides, guidedCrewLimit, handoffLeads } from './creative-guide.mjs';
import { soundDesignerId } from './effect-design.mjs';
import { researchRoles } from './crew-research.mjs';
import { roleTerms } from './crew-vocabulary.mjs';
import { testVerdicts } from './crew-tests.mjs';
import { voiceDraft } from './voice-draft.mjs';
import { noteLimit } from './live-canvas.mjs';
import { comparisonLimits } from './revision-comparison.mjs';
import { retestReleasePath } from './workbench-store.mjs';
import { outcomeLabel, outcomeTiming } from './film-outcomes.mjs';
import { screeningPath } from './saved-scenes.mjs';
import { momentPath } from './scene-teaser.mjs';
import { advicePassages, adviceQuestion } from './advice-check.mjs';
import { replyOffers, trialKey } from './selected-replies.mjs';
import { briefLimit } from './studio-store.mjs';
import { maxMissionTasks } from './mission-store.mjs';
import { leadReviewTeam,reviewDepartments,reviewInvitations,roundtableTeam } from './lead-review.mjs';
import { replayLimit, replayPractice } from './replay-coach.mjs';
import { specialistMessageLimit } from './specialist-conversations.mjs';
import { findSpecialist, specialistNamed, specialistTeams, studioLeadership } from './specialist-roster.mjs';
import { e, projectPath, layout, captionTrack, findingCaptureForm, formatPostTime, missionProgress, workingChoice, planningEvidence, replayDecision, replayEvidence,
  canvasQuestionLink, canvasReplyPlanLink, questionContext, proposalCard, filmBriefLinks, releaseHandoff, experimentSummary, listeningPrompt } from './studio-pages.mjs';

const open = 'target="_blank" rel="noopener"';
const stamp = ms => (ms / 1000).toFixed(3) + ' s';
const noteText = body => body.slice(body.indexOf('\n') + 1);

function crewRecommendation(post) {
  const {people} = JSON.parse(post.suggested_crew);
  // Display the same saved reply in the thread. Only the validated IDs
  // from the local job can populate a picker, never text in this answer.
  const [lead,...lines] = post.body.split('\n');
  const jobs = lines.splice(0,people.length);
  const checks = lines.map(line => {
    const at = line.indexOf(' · ');
    return at < 0 ? '<p>'+e(line)+'</p>' : '<p><strong>'+e(line.slice(0,at))+'</strong> '+e(line.slice(at+3))+'</p>';
  });
  return `<div class="lc-recommendation">
    <p>${e(lead)}</p>
    <details data-option="crew-duties"><summary>Proposed order · ${people.length} specialists</summary>
      <ol>${jobs.map(text => `<li>${e(text.replace(/^\d+\. /u,''))}</li>`).join('')}</ol>
    </details>
    ${checks.join('')}
  </div>`;
}

function crewOptions(base,post) {
  const {lead,people,split,later=[],namedLeads=[],reviews=[]} = JSON.parse(post.suggested_crew);
  const source = post.canvas_reference && JSON.parse(post.canvas_reference);
  const revision = source?.revisionId ? source : null;
  const heads = namedLeads.map(id => findSpecialist(id).name);
  const audience = heads.length <= 3 ? heads.join(' · ') : heads.slice(0,2).join(' · ')+' + '+(heads.length-2);
  const launch = (label,crew) => `<button type="button" aria-haspopup="dialog"
    data-recommendation="${e(JSON.stringify(crew))}">${e(label)}</button>`;
  const groups = [];
  for (let i=0;i<later.length;i+=guidedCrewLimit) {
    const group = later.slice(i,i+guidedCrewLimit);
    const names = group.map(id=>findSpecialist(id).name).join(', ');
    groups.push(launch('Review ' + names, { lead:'project-lead',people:group,split }));
  }
  return `<div class="lc-crew-options" data-source-id="${e(post.id)}" data-source-goal="${e(post.reply_goal)}">
    ${launch('Review suggested crew',{lead,people,split})}
    ${namedLeads.length > 1 ? launch('Ask the named leads · '+audience, { people:namedLeads, parallel:true, split }) : ''}
    ${reviews.length ? `<a ${open} class="lc-study-link" href="${revision ? base+'/revisions/'+e(revision.revisionId)+'/council' : base+'#revisions'}">${revision ? 'Review '+e(revision.label)+' with the councils' : 'Choose a revision for the councils'} ↗</a>` : ''}
    ${[...people,...later].includes(soundDesignerId) ? `<a ${open} class="lc-study-link" href="${base}/content/sounds/design?crewSource=${e(post.id)}">Compare two sounds ↗</a>` : ''}
    ${researchRoles({people,later}).map(role=>`<a ${open} class="lc-study-link" href="${base}/team/${e(role.id)}?crewSource=${e(post.id)}#research">Research with ${e(role.name)} ↗</a>`).join('')}
    ${groups.length ? `<details data-option="crew-groups"><summary>More roles in your brief · ${later.length}</summary>
      <p>These people have no assignments yet. Start a separate question using the same brief.</p>${groups.join('')}</details>` : ''}
  </div>`;
}

// A frame number alone doesn't define a time. Keep the original answer
// untouched and make alternative assumptions explicit, even without JS.
function frameAdvice(body) {
  const frames = new Set();
  for (const match of (body ?? '').matchAll(/\bframe\s*#?\s*(\d{1,8})\b(?![.,]\d)/giu)) {
    frames.add(Number(match[1]));
    if (frames.size === 3) break;
  }
  if (!frames.size) return '';
  return [...frames].map(frame => {
    const seconds = (first, rate, scale) => {
      const ms = Math.round((frame - first) * scale * 1000 / rate);
      return (ms / 1000).toFixed(3) + ' s';
    };
    return `<details class="lc-frame-check" data-option="frame-${frame}">
      <summary>Check timing · Frame ${frame}</summary>
      <p>Use the clip’s frame rate and starting number. These examples show elapsed time from the first frame at a constant rate.</p>
      <table><thead><tr><th scope="col">FPS</th><th scope="col">Start at 0</th>${frame ? '<th scope="col">Start at 1</th>' : ''}</tr></thead>
      <tbody>${[[24000,1001,'23.976'],[24],[25],[30000,1001,'29.97'],[30],[50],[60000,1001,'59.94'],[60]].map(([fps,scale=1,label])=>
        `<tr><th scope="row">${label ?? fps}</th><td>${seconds(0,fps,scale)}</td>${frame ? `<td>${seconds(1,fps,scale)}</td>` : ''}</tr>`).join('')}</tbody></table>
      <p>Subtract the first frame number, then divide by frames per second. Fractional rates use the exact ratio over 1001. For variable rates, check the original timestamps.</p>
    </details>`;
  }).join('');
}

function postRow(base, post, { leads, roundtable, scopeId, mode, prototypes, filmProject, chat }, combination) {
  const id = e(post.id);
  const brief = post.kind === 'brief';
  const handoff = post.kind === 'handoff';
  const suggested = Boolean(chat && post.suggested_crew && post.reply_goal);
  const role = chat && handoff && (findSpecialist(post.reply_role) ?? specialistNamed(post.author)
    ?? findSpecialist(leadReviewTeam.find(item => item.name === post.author)?.guideRoleId));
  const mission = post.mission_id && `${base}/missions/${e(post.mission_id)}`;
  return `<li data-post="${e(post.kind)}-${id}" class="${handoff ? 'from-team' : 'from-owner'}">
    <div class="lc-by"><strong>${e(post.author)}</strong>
      <time datetime="${e(post.created_at)}">${e(formatPostTime.format(new Date(post.created_at)))}</time></div>
    ${replyService(post,e)}
    ${post.note_revision ? `<a class="lc-reference" href="${base}/canvas?note=${id}">${e(post.note_label)}${post.note_ms === null ? '' : ' · ' + stamp(post.note_ms)}</a>` : ''}
    ${post.canvas_recipients && post.catch_root ? `<a class="lc-reference" ${open} href="${mission}#catch-up">See answers together</a>` :
      post.question_interrupted ? `<a class="lc-reference" ${open} href="${mission}">Check missing replies</a>` : ''}
    ${post.canvas_recipients ? `<p>${post.canvas_crew ? 'Handoff' : 'To'} ${e(JSON.parse(post.canvas_recipients).join(post.canvas_crew ? ' → ' : ', '))}</p>` : ''}
    ${questionContext(base, post)}
    ${planningEvidence(base, post)}
    ${releaseHandoff(base, post, open)}
    ${post.suggested_crew ? crewRecommendation(post) :
      `<p class="prose"${brief?' data-brief-body':''}>${e(post.note_revision ? noteText(post.body) : post.body)}</p>`}
    ${handoff && !post.suggested_crew ? frameAdvice(post.body) : ''}
    ${post.lead_proposal && !post.handoff_hold
      ? proposalCard(JSON.parse(post.lead_proposal), base + '/missions', post.mission_id, post.id, post.proposal_missions, true,
        post.canvas_option, post.comparison_id, post.canvas_reference && JSON.parse(post.canvas_reference), post.can_rehearse_option) : ''}
    <div class="lc-tools">
      ${suggested ? crewOptions(base,post)+'<details data-option="crew-reply"><summary>Reply or check this advice</summary><div class="lc-tools">' : ''}
      ${chat && post.canvas_crew ? `<button type="button" data-reuse-crew="${e(post.canvas_crew)}">Reuse this crew</button>` : ''}
      ${chat && post.check_lead && post.launch_revision && !post.rehearsal_path ? `<button type="button" hidden data-observe="${id}"
        data-revision="${e(post.launch_revision)}" data-lead="${e(post.check_lead)}"
        data-scope="${e(scopeId)}" data-mode="${e(mode)}">Report what I noticed</button>` : ''}
      ${post.film_note ? `<a ${open} href="${base}/revisions/${e(post.note_revision)}/outcomes?note=${id}">Review outcome</a>` : ''}
      ${role ? `<button type="button" data-reply="${id}" data-role="${e(role.id)}">Reply</button>` : ''}
      ${combination ? `<button type="button" aria-haspopup="dialog" data-combine="${e(combination)}">Combine replies</button>` : ''}
      ${role && post.reply_goal && !post.lead_proposal && role.id !== 'independent-evidence-reviewer' ?
        `<button type="button" aria-haspopup="dialog" data-check-advice="${canvasQuestionLink(base, 'handoff', post.id)}"
          data-trial-key="${e(trialKey(post)??'')}"
          data-passages="${e(JSON.stringify(advicePassages(post.body.slice(0, specialistMessageLimit))))}"
          data-scope="${e(scopeId)}" data-mode="${e(mode)}">Check advice</button>` : ''}
      ${mission ? `<a ${open} href="${mission}${handoff ? '#task-' + id : ''}">${post.lead_proposal ? 'Compare proposals' : e(post.mission_title)}</a>` : ''}
      ${post.automatic_tool_search_mission ? `<a ${open} href="${base}/missions/${e(post.automatic_tool_search_mission)}">Tool search</a>` : ''}
      ${brief || handoff ? `<a ${open} href="${canvasQuestionLink(base, post.kind, post.id)}">Ask specialists</a>` : ''}
      ${handoff && post.reply_role && !post.lead_proposal ? `<a ${open} href="${base}/decisions?reply=${id}">Use in a decision</a>` : ''}
      ${handoff && !post.lead_proposal ? `<a ${open} href="${canvasReplyPlanLink(base, post.id)}">Plan from reply</a>` : ''}
      ${brief && prototypes && !post.note_revision ? `<a ${open} href="${base}/prototype/${id}">Build prototype</a>` : ''}
      ${filmProject ? filmBriefLinks(base, post, open) : ''}
      ${post.canRecut ? `<a ${open} href="${base}/content?note=${id}">Revise this moment</a>` : ''}
      ${brief && prototypes && post.canRevise ?
        `<a ${open} href="${base}/prototype/${id}">Revise this game</a>` : ''}
      ${brief ? `<a ${open} href="${base}/missions?brief=${id}#new-mission">Draft mission</a>` : ''}
      ${brief && leads ? `<form data-leads data-mode="${e(mode)}" method="post" action="${base}/missions/lead-review">
        <input type="hidden" name="briefId" value="${id}"><input type="hidden" name="expectedScopeId" value="${e(scopeId)}">
        <button type="button" data-frame-review>Focus the review</button>
        <details data-option="inspect-leads"><summary>Who will see this?</summary><p>The Producer, Creative Director and Main Studio Agent review this brief, project context, design, recent decisions and any linked version details and browser checks. ${roundtable?'A full roundtable adds the Project Lead and '+(roundtableTeam.length-4)+' department heads and includes up to three earlier briefs.':''} <a ${open} href="${base}/providers">Review models ↗</a></p></details>
        <button>${mode === 'yolo' ? 'Run studio leads · Scoped YOLO' : 'Ask studio leads'}</button>
        ${roundtable ? `<button name="group" value="roundtable">${mode === 'yolo' ? 'Run roundtable · Scoped YOLO' : 'Convene roundtable'}</button>` : ''}
      </form>` : ''}
      ${suggested ? '</div></details>' : ''}
    </div>
  </li>`;
}

function canvasDecision({ key, label, work, action, team, title, reason, heading, contribution, answer }) {
  const link = (item, primary) => `<a ${open}${primary ? ' class="action"' : ''} href="${e(item.href)}">${e(item.label)}</a>`;
  const reply = answer?.answer ? answer : contribution;
  const words = [...(reply?.answer || '')];
  const question = answer?.answer ? [...answer.goal] : [];
  const quote = words.length ? `${question.length ? `<p>You asked · ${e(question.slice(0, 120).join(''))}${question.length > 120 ? '…' : ''}</p>` : ''}
    <p class="lc-contributor"><strong>${e(reply.specialist)}${answer?.answer ? ' replied' : ''}</strong>
    ${e(words.slice(0, 160).join('').trimEnd())}${words.length > 160 ? '…' : ''}</p>` : '';
  function decision({ title, heading, action, goal }, last) {
    return `<div class="lc-work">
      <p class="lc-guide-label">${e(label)}${heading ? ' · ' + e(heading) : ''}</p>
      <h2>${e(title)}</h2>${goal ? `<p>${e(goal)}</p>` : ''}
      ${last ? quote : ''}
      <div class="lc-start-links">${action ? link(action, true) : ''}${last ? link(team, !action) : ''}</div>
    </div>`;
  }
  return `<section data-crew="${e(key)}" aria-label="${e(label)}">
    ${work.length ? work.map((item, i) => decision(item, i === work.length - 1)).join('') :
      decision({ title, heading, action, goal: reason }, true)}
  </section>`;
}

function previewChoices(brief,permissions){
  const game=`<button type="button" class="quiet" data-rehearse="game">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h10c2 0 3 2 4 6l1 6c0 3-2 4-4 2l-3-4H9l-3 4c-2 2-4 1-4-2l1-6c1-4 2-6 4-6ZM6 10h4m-2-2v4m7-1h.5m2-2h.5"/></svg>Play a level</button>`;
  const film=`<button type="button" class="quiet" data-rehearse="film">
    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="6" width="14" height="13" rx="2"/><path d="m16 11 6-4v11l-6-4Z"/></svg>Stage a shot</button>`;
  return `<div class="lc-first-buttons" data-first-source="${e(brief.id)}">
      <span>Private rehearsal</span>${permissions.filmProject?film+game:game+film}
    </div>`;
}

function firstSteps(base, brief, permissions) {
  if (!brief || !permissions.decisions?.length) return startingPoints(base, brief, permissions);
  const otherStarts = !permissions.idea && (permissions.prototypes || permissions.filmProject);
  return `${previewChoices(brief,permissions)}${permissions.decisions.map(canvasDecision).join('')}
    <details data-current-brief="${e(brief.id)}"><summary>${permissions.idea ? 'Your idea' : 'Latest brief and other options'}</summary>
      ${otherStarts ? startingPoints(base, brief, permissions) : `<p class="lc-excerpt">${e(brief.body)}</p>`}</details>
    ${otherStarts ? '' : `<div class="lc-start-links">${permissions.idea ? `<a ${open} href="${base}/idea">Idea and team</a>` : ''}
      <a ${open} href="${base}#revisions">Add a revision</a></div>`}`;
}

function startingPoints(base, brief, permissions) {
  const preview=brief&&!permissions.decisions?.length?previewChoices(brief,permissions):'';
  const launch=brief&&permissions.starter&&!permissions.decisions?.length?
    `<button type="button" class="action" data-pitch-draft="${e(brief.id)}" aria-haspopup="dialog">Draft for a crew</button>`:'';
  if (permissions.idea) {
    const { direction, body } = permissions.idea;
    return `${preview}<p class="lc-guide-label">Your idea</p><p class="lc-excerpt">${e(body)}</p>
      <h2>${direction ? creativeGuides[direction === 'content' ? 'audience' : direction].title : 'Where should we start?'}</h2>
      <div class="lc-start-links">${direction?'':launch}
        <a class="${launch&&!direction?'quiet':'action'}" ${open} href="${base}/idea">${direction ? 'Idea and team' : 'Explore with the leads'}</a>
        <a ${open} href="${base}#revisions">Add a revision</a></div>`;
  }
  if (brief && !permissions.prototypes && !permissions.filmProject) return `${preview}<p class="lc-guide-label">From your latest brief</p>
    <p class="lc-excerpt">${e(brief.body)}</p><h2>Where should we start?</h2>
    <div class="lc-start-links">${launch}<a ${open} href="${base}/production">Open production plan</a>
      <a ${open} href="${base}#revisions">Add a revision</a></div>`;
  if (!brief) return permissions.hasRevision ? '' : openingBrief(base, permissions);
  const type = permissions.filmProject ? 'film' : 'game';
  const guide = creativeGuides[type];
  const path = canvasQuestionLink(base, 'brief', brief.id);
  const direct = type === 'film'
    ? `<a class="quiet" ${open} href="${base}/content/storyboards?brief=${e(brief.id)}">Plan shots</a>`
    : `<a class="quiet" ${open} href="${base}/prototype/${e(brief.id)}">Try a first build</a>`;
  return `${preview}<p class="lc-guide-label">From your latest brief</p>
    <p class="lc-excerpt">${e(brief.body)}</p>
    <h2>${guide.title}</h2><p>${guide.lesson}</p>
    <div class="lc-start-links">
      <a class="action" ${open} href="${path}?guide=${type}">Plan with the team</a>${direct}
      ${launch}
      <a ${open} href="${path}?guide=interactive">Explore a playable film</a>
      <a ${open} href="${path}?guide=audience">Find your first audience</a>
      <a ${open} href="${base}#revisions">Add a revision</a>
    </div>`;
}

export function liveCanvasFeed(projectId, { recent }, missions, permissions, brief) {
  const base = projectPath(projectId);
  const offers = permissions.chat ? replyOffers(recent) : null;
  return {
    chat: permissions.chat,
    firstSteps: firstSteps(base, brief, permissions),
    posts: recent.map(post => postRow(base, post, permissions, offers?.get(post.id))).join('') ||
      '<li class="lc-empty">Share your first brief. Describe what the player or viewer should experience.</li>',
    queue: missions.map(item => `<li data-mission-state="${e(item.state)}" data-receipt-id="${e(item.id)}"
      data-queued="${item.state==='ready' && !item.completed && !item.prototype_result && !item.roundtable_paused}"
      data-finished="${item.tasks>0 && item.completed===item.tasks}"><a ${open} href="${base}/missions/${e(item.id)}">${e(item.title)}</a>
      <span>${e(missionProgress(item))}</span></li>`).join('') ||
      '<li class="lc-empty">Draft a mission from a message to give the team its first assignment.</li>'
  };
}

export function workingPanel(projectId, working, selectedId) {
  if (!working || !selectedId) return '';
  const base = projectPath(projectId);
  const { current, previous, pinned, latest } = working;
  const here = current.id === selectedId;
  const status = pinned ? 'Working version' : 'Following latest';
  const link = `<a href="${base}/canvas?revision=${e(current.id)}">Open ${e(current.label)}</a>`;
  return `<div class="lc-version" data-version-key="${e(working.key)}">
    <div><strong>${status}</strong> · ${here ? e(current.label) : link}
      <small>${pinned ? 'Canvas opens here across devices.' : 'Keep a version to reopen it after the next build.'}
        <a href="${base}#working-version" ${open}>Project history ↗</a></small></div>
    ${!pinned || !here ? workingChoice(base, working, 'keep', selectedId, 'Keep this version') : ''}
    ${previous && previous.id !== selectedId ? workingChoice(base, working, 'restore', previous.id, 'Restore ' + previous.label) : ''}
    ${pinned ? workingChoice(base, working, 'follow', latest.id, 'Follow latest') : ''}
  </div>`;
}

function meetingInfo(base,all){
  return `<p>The Producer and Creative Director consider this brief. The Main Studio Agent compares their advice and proposes two next missions.</p>
    ${all?`<p>The roundtable adds the Project Lead and ${roundtableTeam.length-4} department heads. They can nominate specialists. Allow for ${roundtableTeam.length} assignments and their model usage.</p>
      <details><summary>Who takes part?</summary><ol>${roundtableTeam.map(r=>`<li>${e(r.name)}</li>`).join('')}</ol></details>`:''}
    <p>Reviews include project context, design and recent decisions.${all?' The roundtable also uses up to three earlier briefs.':''} <a ${open} href="${base}/providers">Review models ↗</a></p>`;
}

function focusReview(base,models){
  return `<dialog class="lc-setup lc-focus" aria-labelledby="lc-focus-title" data-focus-review>
    <header><h2 id="lc-focus-title">Focus the review</h2>
      <button type="button" data-leave-review>Close</button></header>
    <details data-read-brief><summary>Read this brief</summary><p class="prose"></p></details>
    <form method="post" action="${base}/missions/lead-review" data-focus-form autocomplete="off">
      <input type="hidden" name="briefId"><input type="hidden" name="expectedScopeId">
      <div data-focus-fields>
      <label for="review-goal">What should the audience notice, feel or do?</label>
      <textarea id="review-goal" name="reviewGoal" maxlength="240" required rows="2" placeholder="Spot the clue before the character reacts."></textarea>
      <label for="review-guard">What must stay true? <small>Optional</small></label>
      <textarea id="review-guard" name="reviewGuard" maxlength="180" rows="2" placeholder="Keep the reveal silent."></textarea>
      <fieldset><legend>Who should weigh in?</legend>
        <label><input type="radio" name="group" value="" checked><span><strong>Studio leads · ${leadReviewTeam.length}</strong>Producer, Creative Director and Main Studio Agent</span></label>
        <label data-invite-review><input type="radio" name="group" value="invited"><span><strong>Choose departments</strong>Studio leads, the Project Lead and your selection</span></label>
        <div data-head-pick hidden>
          <label for="lc-crew-preset">Start with a team</label>
          <select id="lc-crew-preset" data-review-preset>
            ${reviewInvitations.map(([id,name,...heads])=>`<option value="${id}" data-roles="${heads.join(',')}">${name}</option>`).join('')}
            <option value="custom">Choose my own</option>
          </select>
          <p data-head-summary></p>
          <details data-head-details>
            <summary>Change departments</summary>
            ${reviewDepartments.map(role=>`<label><input type="checkbox" value="${role.roleId}" data-head="${e(role.name)}">${e(role.name)}</label>`).join('')}
          </details>
          <input type="hidden" name="reviewHeads" disabled>
        </div>
        <label data-full-review><input type="radio" name="group" value="roundtable"><span><strong>Full roundtable · ${roundtableTeam.length}</strong>Add the Project Lead and ${roundtableTeam.length-4} department heads</span></label>
        <label data-with-history hidden><input type="checkbox" name="reviewHistory" value="earlier">Include up to three earlier briefs</label>
      </fieldset>
      </div>
      <p data-quick-roundtable hidden>Full roundtable · Includes up to three earlier briefs.</p>
      <p>The team receives your brief and any review focus. They can also receive project context, design, recent decisions, saved guides, earlier replies and any linked version details and browser checks.</p>
      <div class="lc-review-models" data-review-models="${e(JSON.stringify(models??[]))}">
        <details data-show-models><summary></summary><ol></ol></details>
        <p data-client-count hidden></p>
        <a ${open} href="${base}/providers">Manage models ↗</a>
        <button type="button" data-reload-routes>Refresh choices</button>
      </div>
      <p data-review-count aria-live="polite" data-total="${roundtableTeam.length}" data-leads-size="${leadReviewTeam.length}"></p>
      <p data-review-mode></p>
      <button class="action" data-submit-review>Draft focused review</button>
      <p role="status" data-focus-status></p>
    </form>
  </dialog>`;
}

function expandPlanning(base,chat){
  return `<dialog class="lc-setup" aria-labelledby="lc-add-title" data-expand-plan data-prior="${e(chat.scopeId)}" data-mode="${chat.mode}">
    <header><h2 id="lc-add-title">Studio lead reviews</h2><button type="button" data-close-extra>Cancel</button></header>
    <p>Add planning permission for the Producer and Creative Director to this project. Keep your workspace, specialists and Main Studio Agent.</p>
    <p><b data-extra-mode></b></p>
    ${meetingInfo(base,true)}
    <p>This replaces the planning permission record. Review any unsent questions again. Nothing runs now. No permission to build, render or publish.</p>
    <p role="status" data-extra-status></p>
    <a ${open} href="${base}/missions?agents=1#scope">Review permissions ↗</a>
    <button type="button" class="action" data-add-extra>Enable lead reviews</button>
  </dialog>`;
}

function setupPlanning(base,setup){
  return `<dialog class="lc-setup" aria-labelledby="lc-setup-title" data-setup-plan>
    <header><h2 id="lc-setup-title">Set up team chat</h2>
      <button type="button" data-leave-plan>Cancel</button></header>
    <p data-plan-purpose>Allow the Main Studio Agent and specialists to plan privately in this project.</p>
    <fieldset>
      <legend>When should they reply?</legend>
      <label><input type="radio" name="planning" value="mission" checked>
        <span><strong>Mission approval</strong>Read the draft and approve each mission before the team starts.</span></label>
      <label><input type="radio" name="planning" value="yolo">
        <span><strong>Scoped YOLO</strong>Planning missions can start as soon as you send them. This applies across this project.</span></label>
    </fieldset>
    <div data-lead-option>
      <label><input type="checkbox" data-plan-leads>
        <span><strong>Include studio lead reviews</strong>Also allow the Producer and Creative Director to plan. Choose three leads or a full roundtable after posting a brief.</span></label>
      <details><summary>What would they review?</summary>${meetingInfo(base,true)}</details>
    </div>
    <p data-plan-limit>Setup sends nothing to a model. It gives no permission to build, render or publish.</p>
    <p class="lc-setup-models">${setup.assigned?'Assign a model to each role before sending.':'Review the selected models before you send a question.'}
      <a ${open} href="${base}/providers">Models ↗</a> · <a ${open} href="${base}/missions?agents=1#scope">Advanced permissions ↗</a></p>
    <p role="status" data-plan-status></p>
    <button class="action" type="button" data-allow-plan>Enable planning with approval</button>
  </dialog>`;
}

function crewBook(base) {
  return `<dialog class="lc-crew-book" aria-labelledby="lc-book-heading">
    <div class="row"><h2 id="lc-book-heading">Saved crews</h2><button type="button" class="quiet" data-book-close autofocus>Back</button></div>
    <p>Reuse people in this project. The previous brief, cues and approvals stay behind.</p>
    <input type="search" aria-label="Find saved crews" placeholder="Crew, role or department" maxlength="100">
    <div data-book-scroll>
      <div data-book-items></div>
      <p role="status" data-book-status></p>
      <button type="button" class="quiet" data-book-more hidden>Show more</button>
    </div>
    <a href="${base}/workspace/lineups?staff=1" ${open}>Assemble a new crew ↗</a>
  </dialog>`;
}

function teamPicker(chat, target, saved, clients, review) {
  const chain=review?.sequence&&review.lead&&{
    lead:review.lead,people:review.crew,
    reads:review.sequence.map(turn=>turn.read.map(({from,label})=>findSpecialist(from).name+' · '+label).join(', '))
  };
  const destination = id => `<span data-service-for="${e(id)}" data-label="true"${clients?.[id]?'':' hidden'}>${clients?.[id]?' · '+e(clients[id].service):''}</span>`;
  const member = (role, group = '') => `<label data-terms="${e(roleTerms(role))}"><input type="checkbox" data-member="${e(role.id)}" data-group="${group}">${e(role.name)}${destination(role.id)}</label>`;
  return `<dialog class="lc-picker" aria-labelledby="lc-team-title" data-scope="${e(chat.scopeId)}" data-mode="${e(chat.mode)}"
      data-limit="${maxMissionTasks}" data-length="${specialistMessageLimit}" data-crew-limit="${guidedCrewLimit}"${chain?' data-saved-order="'+e(JSON.stringify(chain))+'"':''}>
    <div class="row"><h2 id="lc-team-title">Ask the team</h2><button type="button" class="quiet" data-cancel>Cancel</button></div>
    <p class="muted" data-team-mode></p>
    <input type="search" aria-label="Find a role or department" placeholder="Find a role or department" autofocus>
    <div class="lc-views" role="group" aria-label="Show roles">
      <button type="button" data-view="team" aria-pressed="false">Your team</button>
      <button type="button" data-view="all" aria-pressed="true">All roles</button>
      <button type="button" data-preset="none">Clear</button>
    </div>
    <div class="lc-roster">
      <div class="row lc-presets">
        <button type="button" data-suggest-crew>Suggest a crew</button>
        <button type="button" data-browse-crews aria-haspopup="dialog">Saved crews</button>
        <button type="button" data-preset="studio">Studio leaders</button>
        <button type="button" data-preset="all">All leads</button>
      </div>
      <section><h3>Project leadership</h3>${studioLeadership.map(role => member(role, 'studio')).join('')}</section>
      ${specialistTeams.map(team => `<section><h3>${e(team.name)}</h3>${member(team.lead, 'lead')}
        ${team.specialists.map(role => member(role)).join('')}</section>`).join('')}
      <section hidden data-council>
        <h3>Review councils</h3><p>Council of Judges · Improvement Council</p>
        <p>Two judges check one saved version. The Improvement Council compares their findings and proposes a retest.</p>
        <a ${open} href="${target}">${saved ? 'Review this revision' : 'Choose a revision'} ↗</a>
      </section>
      <p hidden data-no-match>No matching roles</p>
    </div>
    <button type="button" class="lc-arrange" data-arrange hidden>Set a lead and handoff order →</button>
    <section class="lc-order" aria-label="Handoff order" tabindex="-1" hidden>
      <label>Who assigns the work?
        <select data-lead>${handoffLeads.map(lead => `<option value="${lead.id}" data-name="${e(lead.name)}">${e(lead.name)}${clients?.[lead.id]?' · '+e(clients[lead.id].service):''}</option>`).join('')}</select>
      </label>
      <p>${chain?'Saved order · Everyone gets your brief. Each person sees only the earlier proposal fields listed under their name. To change the connections, reopen the workflow.':'Each person builds on the last reply. The final person gives you a test.'}</p>
      <label class="lc-split"${chain?' hidden':''}><input type="checkbox" data-watch-play>Give separate film and gameplay advice</label>
      <div data-handoff-cues hidden>
        <p>Choose what triggers each version.</p>
        <label>Film cue<input data-film-cue maxlength="72" placeholder="At the film cue"></label>
        <label>Player action<input data-play-cue maxlength="72" placeholder="When the player acts"></label>
      </div>
      <ol data-order></ol>
      <button type="button" class="quiet" data-roster>← Back to separate replies</button>
    </section>
    <label class="lc-compare"${chat.compare ? '' : ' hidden'}><input type="checkbox" data-compare>Have the Main Studio Agent compare replies and propose two missions</label>
    <div class="row"><span role="status" data-count></span><button type="button" class="action" data-apply>Done</button></div>
  </dialog>`;
}

function adviceDialog() {
  return `<dialog class="lc-picker lc-advice" aria-labelledby="lc-advice-title">
    <form data-review-advice method="post">
      <h2 id="lc-advice-title">Check advice</h2>
      <p>Ask the Independent Evidence Reviewer to check <strong data-advice-author></strong> against the original question and its saved evidence.</p>
      <div data-advice-quote></div>
      <label>Recommendation<select name="designChoice" required></select></label>
      <div data-try-here hidden>
        <button type="button" class="quiet" data-try-advice>Try it here</button>
        <span>Keep private notes beside the preview.</span>
        <button type="button" class="quiet" data-resume-advice hidden>Return to my notes</button>
      </div>
      <label>Proposed test<select name="testChoice" required></select></label>
      <input type="hidden" name="requestId" value="${randomUUID()}">
      <input type="hidden" name="scopeId">
      <input type="hidden" name="role-independent-evidence-reviewer" value="yes">
      <input type="hidden" name="checkAdvice" value="yes">
      <label>Question for the reviewer<textarea rows="4" name="question" maxlength="${specialistMessageLimit}" required>${e(adviceQuestion)}</textarea></label>
      <p class="muted">Plan only · The reviewer may use the same local model. Check the answer before acting.</p>
      <p role="status"></p>
      <div class="row"><button type="button" class="quiet" data-dismiss>Cancel</button><button class="action" data-review-send></button></div>
    </form>
  </dialog>`;
}

function suggestionTrial(timed,playing) {
  return `<section class="lc-check lc-try" hidden aria-labelledby="lc-try-title">
    <h2 id="lc-try-title" tabindex="-1">Try one suggestion</h2>
    <p>${timed?'Replay a second either side of the held time in the open cut.':playing?'Test the version open above. It may differ from the one discussed.':'Compare the suggestion with the work you have open.'}</p>
    <blockquote><small data-try-author></small><span data-try-line></span></blockquote>
    <div class="row" data-try-scene>
      <a ${open} data-try-film>Try as a short film ↗</a><a ${open} data-try-choice>Try as a playable scene ↗</a>
      <a ${open} data-try-stage>Try in Film stage ↗</a>
      <a ${open} data-try-level>Try in Level Studio ↗</a>
    </div>
    ${timed?`<div class="row">
      <button type="button" class="quiet" data-hold>Hold this moment</button>
      <output data-held></output>
      <button type="button" class="quiet" data-rehearse="muted">Replay muted</button>
      <button type="button" class="quiet" data-rehearse="mix">Replay with sound</button>
    </div>`:playing?'<button type="button" class="quiet" data-try-game>Try the game</button>':''}
    <form autocomplete="off">
      <label>What did you expect? (optional)<textarea name="prediction" rows="2" maxlength="240"
        placeholder="${timed?'Which beat should land without sound?':playing?'What should happen on the first input?':'What should a reader notice first?'}"></textarea></label>
      <label>What did you notice?<textarea name="observed" rows="2" maxlength="360" required
        placeholder="${timed?'Compare the same moment with and without sound.':playing?'Repeat the move. What happened instead?':'Read it twice. What changed on the second pass?'}"></textarea></label>
      <p>Notes stay in this tab. Review the selected line and your words in chat before sending. You can change the team there.</p>
      <div class="row"><button type="submit" class="action">Prepare reply</button>
        <button type="button" class="quiet" data-end-trial>Close</button></div>
    </form>
    <p role="status"></p>
  </section>`;
}

function retestFields(ms) {
  return ms === null ? '' : `<label>Same beat in the new cut (seconds)
    <input name="moment" type="number" step="0.001" min="0" inputmode="decimal" value="${(ms / 1000).toFixed(3)}" required></label>
    <p class="muted">The original mark is a starting point. Adjust it if the edit shifted.</p>`;
}

function checkNext(base, path, trial) {
  const { reference, changeRoute, observation, history, versions, notes } = trial;
  const action = changeRoute === 'prototype/' ? 'Review game change' :
    changeRoute === 'content?note=' ? 'Review alternate cut' :
      trial.film ? 'Open playable film draft' : 'Save direction on Canvas';
  return `<div class="lc-next">
    <details><summary>Plan a change on ${e(reference.label)}</summary>
      <form method="post" action="${path}">
        <input type="hidden" name="intent" value="change">
        <input type="hidden" name="observation" value="${e(observation?.id)}" data-check-observation>
        <input type="hidden" name="requestId" value="${randomUUID()}">
        <label>What should change and what should stay the same?
          <textarea rows="3" name="brief" maxlength="${noteLimit}" required></textarea></label>
        <p>Only this direction goes into the project conversation. You decide when to build or render.</p>
        <button class="quiet">${action}</button>
      </form>
    </details>
    ${notes.map(note => `<p><a href="${base}/${changeRoute}${e(note.id)}">Continue change</a> · ${e(noteText(note.body))}</p>`).join('')}
    <details id="try-later"><summary>Repeat this check on a later version</summary>
      ${versions.length ? `<form method="get" action="${base}/canvas">
        <input type="hidden" name="check" value="${e(trial.id)}">
        <input type="hidden" name="observation" value="${e(observation?.id)}" data-check-observation>
        <label>Version to retest<select name="candidate" required>
          <option value="">Choose a version</option>
          ${versions.map(v => `<option value="${e(v.id)}">${e(v.label)} · ${e(v.id.slice(0, 7))}</option>`).join('')}
        </select></label>
        ${retestFields(reference.view.ms)}
        <button class="action">Open retest</button></form>` :
        `<p>Save a later ${reference.view.source === 'web' ? trial.film ? 'playable film' : 'browser build' :
          reference.view.source === 'preview' ? 'video' : 'revision'} in this project to try the same check again.</p>`}
    </details>
    ${history.length ? `<h3>Creator retests</h3>${history.map(row =>
      `<p><a href="${path}&amp;saved=${e(row.id)}">${e(row.label)}${row.ms === null ? '' : ' · ' + stamp(row.ms)} · ${row.result === 'passed' ? 'Passed' : 'Still reproducible'}</a></p>`).join('')}` : ''}
  </div>`;
}

function retestPanel(base, path, trial) {
  const { retest, original, goal, specialist } = trial;
  const query = new URLSearchParams({ candidate: retest.candidate });
  if (retest.ms !== null) query.set('moment', (retest.ms / 1000).toFixed(3));
  if (retest.observation) query.set('observation', retest.observation.id);
  return `<section class="lc-check" aria-label="Creator retest">
    <h2>${e(original.label)} → ${e(retest.label)}</h2>
    ${retest.ms === null ? '' : `<p>Original mark · ${stamp(original.view.ms)} &nbsp; New mark · ${stamp(retest.ms)}</p>`}
    <p><strong>${e(specialist)}</strong> · ${e(trial.title)}</p>
    <p class="prose">${e(goal)}</p>
    ${retest.observation ? `<details open><summary>What you observed on ${e(original.label)}</summary>
      <p class="prose">${e(noteText(retest.observation.goal))}</p>
      <a ${open} href="${base}/missions/${e(retest.observation.id)}">Review original discussion ↗</a></details>` : ''}
    <a ${open} href="${path}">Try the original again ↗</a>
    ${retest.id ? `<h3>Creator retest · ${retest.result === 'passed' ? 'Passed' : 'Still reproducible'}</h3>
        <p class="prose">${e(retest.notes)}</p>
        ${trial.current ? `<p><a class="action" href="${e(retestReleasePath(base, {
          retestFindingId: trial.findingId, revisionId: retest.candidate, retestId: retest.id
        }))}">Review for release</a></p>` : retest.result === 'passed'
          ? '<p>There is a newer result for this version. Check the retest history before continuing.</p>'
          : '<p>The issue is still reproducible. Plan another change from the original check.</p>'}
        <a href="${path}">Back to the team check</a>` :
      `<form method="post" action="${path}&amp;${e(query)}">
        <input type="hidden" name="intent" value="retest">
        <input type="hidden" name="requestId" value="${randomUUID()}">
        ${original.view.source === 'revision' ? '<p>Check that the file or external destination still matches this version before testing it.</p>' : ''}
        <label>What happened on ${e(retest.label)}?<textarea name="notes" maxlength="1400" rows="3" required></textarea></label>
        <label>Result<select name="result" required><option value="">Choose what you observed</option>
          <option value="failed">Still reproducible</option><option value="passed">Passed</option></select></label>
        <p class="muted">Saves a manual result on the original finding. No automated test runs, release changes or messages.</p>
        <button class="action">Save creator retest</button>
      </form>`}
    <p><a href="${base}/workbench/${e(trial.findingId)}#retests">Retest history</a></p>
  </section>`;
}

function practicePanel({ reference, instructions, canDiscuss }) {
  const practice = replayPractice(reference, instructions);
  if (!practice) return '';
  const movie = ['preview', 'clip'].includes(reference.view.source);
  const player = reference.view.source === 'web';
  function control(index) {
    if (movie) {
      const mode = practice.sound ? (index ? 'muted' : 'mix') : 'replay';
      const label = { muted: 'Replay muted', mix: 'Replay with sound', replay: 'Replay from the same point' }[mode];
      return `<button type="button" class="quiet" data-practice-play="${mode}">${label}</button>`;
    }
    if (!player) return '';
    if (!index) return '<button type="button" class="quiet" data-practice-player>Back to player ↑</button>';
    return practice.restart ? '<button type="button" class="quiet" data-practice-restart>Restart for second pass</button>' : '';
  }
  function step([label, prompt], index) {
    return `<div class="lc-pass">
      <label for="lc-pass-${index}"><span>${index + 1}</span> ${e(label)}</label>
      <p id="lc-prompt-${index}">${e(prompt)}</p>
      ${control(index)}
      <textarea id="lc-pass-${index}" aria-describedby="lc-prompt-${index}" data-practice-note="${e(label)}" rows="2"
        maxlength="500" autocomplete="off" placeholder="What did you notice?"></textarea>
    </div>`;
  }
  // Deliberately outside every form. Only text the creator moves into their
  // editable message can travel to the team.
  return `<details class="lc-practice" data-practice>
    <summary>Guide me through this check</summary>
    <p class="muted">Practice notes stay in this tab until you leave.${canDiscuss ? ' Only your report goes to the team when you send it.' : ''}</p>
    <div class="lc-passes">${step(practice.first, 0)}${step(practice.second, 1)}</div>
    <p><strong>Compare your notes</strong> · ${e(practice.hint)}</p>
    ${canDiscuss ? '<button type="button" class="quiet" data-move-notes>Move notes into report</button>' : ''}
    <p role="status" data-practice-status></p>
  </details>`;
}

function experimentCheckPanel(base, trial) {
  const { id, source, reference, instructions, recent, outcome, specialist, criterion } = trial;
  const directionId = randomUUID();
  const craftId = randomUUID();
  const automatic = trial.mode === 'yolo';
  return `<section class="lc-check lc-recheck" aria-label="Check the unchanged version">
    <h2>${e(specialist)} · Check the unchanged version</h2>
    <p><strong>${e(reference.repeat)}</strong> ${e(instructions)}</p>
    ${outcome ? `<p class="prose">${e(outcomeLabel(outcome))}<br>${e(outcomeTiming(outcome))}</p>` : ''}
    ${replayEvidence(base, reference)}
    <p class="muted">${e(replayLimit(reference))}</p>
    ${reference.view.source === 'preview' ? (reference.render?.cues ?? []).map(cue =>
      `<button type="button" class="quiet" data-render-cue="${e(cue.atMs)}">Play from ${cue.kind === 'music' ? 'music' : 'sound effect'} · ${(cue.atMs / 1000).toFixed(3)} s</button>`).join(' ') : ''}
    <p class="muted prose">${e(criterion)}</p>
    ${practicePanel(trial)}
    ${trial.canDiscuss ? `<form data-trial method="post" action="${base}/canvas?recheck=${e(id)}">
      <input type="hidden" name="intent" value="recheck">
      <input type="hidden" name="requestId" value="${randomUUID()}">
      <input type="hidden" name="scopeId" value="${e(trial.scopeId)}">
      <label>What happened this time?<textarea name="message" rows="2" maxlength="${specialistMessageLimit}" required></textarea></label>
      ${source.earlierSuggestion ? `<div class="lc-prior">
        <label for="lc-idea">Did you try the earlier idea here?</label>
        <p id="lc-original">${e(source.earlierSuggestion)}</p>
        <select id="lc-idea" name="ideaStatus" aria-describedby="lc-original">
          <option value="">Unsure · Main Studio Agent only</option>
          <option value="tried">Yes · show the whole team</option>
          <option value="absent">No · leave the idea out</option>
        </select></div>` : ''}
      <p class="muted">The same team gets your report and check. Your verdict stays private.</p>
      <button type="submit" class="action">${automatic ? 'Ask the team · Scoped YOLO' : 'Draft a team follow-up'}</button>
      <p role="status"></p>
      <button type="button" data-recheck-scope class="quiet" hidden></button>
    </form>` : `<p><a ${open} href="${base}/missions?agents=1#scope">Set up local planning to discuss your result ↗</a></p>`}
    <p><a ${open} data-recheck-latest${recent ? ` href="${base}/missions/${e(recent.id)}"` : ' hidden'}>Latest follow-up ↗</a></p>
    <div data-saved-directions>${trial.directions ?? ''}</div>
    <div data-replay-reply="${e(recent?.id)}" data-parent="${e(id)}" data-direction-id="${directionId}" data-craft-id="${craftId}" aria-live="polite">${trial.reply ?
      replayDecision(base, trial.reply, true, directionId, craftId) : ''}</div>
    <div data-replay-drafts></div>
    <a ${open} href="${base}/missions/${e(id)}">Both options ↗</a> ·
    <a ${open} href="${base}/comparisons/${e(source.comparisonId)}#comparison-verdict">Original comparison ↗</a>
  </section>`;
}

function comparisonPanel(base, trial) {
  const { comparisonId, reference, reply, criterion, method, listening, outcome } = trial;
  const directionId = randomUUID();
  const craftId = randomUUID();
  const path = base + '/comparisons/' + e(comparisonId);
  const mark = reference.view.ms;
  return `<section class="lc-check lc-recheck lc-discussion" aria-label="Discuss this version">
    <div class="lc-by"><strong>${e(reference.label)}</strong><a ${open} href="${path}#comparison-verdict">Both versions ↗</a></div>
    <h2>${e(criterion)}</h2>
    ${outcome ? `<p>${e(outcomeLabel(outcome))} · ${e(outcomeTiming(outcome))}</p>`
      : Number.isInteger(mark) ? `<p>Review mark · ${stamp(mark)}</p>` : ''}
    ${listening ? `<p><strong>${e(listening.specialist)}</strong></p>${listeningPrompt(listening.answer)}`
      : method ? `<p><strong>${e(method.lead)}</strong> · ${e(method.repeat)}</p>` : ''}
    ${reference.view.source === 'preview' ? (reference.render?.cues ?? []).map(cue =>
      `<button type="button" class="quiet" data-render-cue="${e(cue.atMs)}">Play from ${cue.kind === 'music' ? 'music' : 'sound effect'} · ${stamp(cue.atMs)}</button>`).join(' ') : ''}
    <details><summary>What the team can check</summary>
      ${listening && method ? `<p>${e(method.lead)} · ${e(method.repeat)}</p>` : ''}
      ${method?.contributor ? `<p>Earlier suggestion by ${e(method.contributor)}</p>` : ''}
      <p class="prose">${e(reference.evidence)}</p>
      ${replayEvidence(base, reference)}
      <p class="muted">${e(replayLimit(reference))}</p>
      ${reference.recordedChanges?.length ? `<p>${e(reference.recordedChanges.join(' '))}</p>` : ''}
    </details>
    ${trial.current ? trial.canDiscuss ? `${reply ? '<details><summary>Ask a new question about this version</summary>' : ''}
    <form data-trial method="post" action="${path}/plan">
      <input type="hidden" name="intent" value="discuss">
      <input type="hidden" name="requestId" value="${randomUUID()}">
      <input type="hidden" name="scopeId" value="${e(trial.scopeId)}">
      <input type="hidden" name="revisionId" value="${e(reference.revisionId)}">
      <input type="hidden" name="signature" value="${e(trial.signature)}">
      <p class="lc-crew">${trial.crew.map(e).join(' → ')}</p>
      <label>What should we try next?<textarea name="message" rows="2" maxlength="${specialistMessageLimit}" required></textarea></label>
      <p class="muted">${reference.teamCheck ? 'The team gets your message, the original check and evidence for this version. The Main Studio Agent also sees your earlier direction.' :
        trial.pathReview ? 'The team reads this message and both saved paths and timings. Viewer reports stay private.' :
        'The team gets this message, the question and saved evidence.'} Your verdict and private observations stay in the comparison.</p>
      <button type="submit" class="action">${trial.mode === 'yolo' ? 'Ask the team · Scoped YOLO' : 'Draft team discussion'}</button>
      <p role="status"></p><button type="button" data-recheck-scope class="quiet" hidden></button>
    </form>${reply ? '</details>' : ''}` : `<p><a ${open} href="${base}/missions?agents=1#scope">Set up local planning to ask the team ↗</a></p>`
      : `<p>The test evidence changed. This discussion keeps its original evidence. <a href="${base}/canvas?comparison=${e(comparisonId)}&amp;revision=${e(reference.revisionId)}">Open current evidence</a></p>`}
    <div data-saved-directions>${trial.directions ?? ''}</div>
    <div data-replay-reply="${e(reply?.id)}" data-comparison="${e(comparisonId)}" data-direction-id="${directionId}" data-craft-id="${craftId}" aria-live="polite">${reply ?
      replayDecision(base, reply, true, directionId, craftId) : ''}</div>
    <div data-replay-drafts></div>
  </section>`;
}

function checkPanel(base, trial) {
  if (trial.crewTest) return crewTestPanel(base, trial);
  if (trial.recheck) return experimentCheckPanel(base, trial);
  const { id, lead, roles, goal, limitation, variant, script, reply, replay, result, scopeId, canDiscuss } = trial;
  const path = base + '/canvas?check=' + e(id);
  if (trial.retest) return retestPanel(base, path, trial);
  const fields = intent => `<input type="hidden" name="intent" value="${intent}">
    <input type="hidden" name="scopeId" value="${e(scopeId)}">
    <input type="hidden" name="requestId" value="${randomUUID()}">`;
  return `<section class="lc-check" aria-label="Try the team check">
    <h2>${e(trial.title)} · ${e(trial.specialist)}</h2>
    <p class="prose">${e(goal)}</p>
    <p class="muted">${e(limitation)}</p>
    ${replay ? `<p><a ${open} href="${base}/missions/${e(replay.id)}">Saved script · ${result
      ? `${e(result.outcome)} · ${result.passed} of ${result.total} checks` : e(replay.progress || replay.state)} ↗</a>
      ${result ? '<br>Only the saved steps were tested. Try the team’s check yourself.' : ''}</p>` : ''}
    ${script ? `<details><summary>Replay the saved browser test</summary>
      <p>The saved script runs separately on this build. Check the suggested action yourself.</p>
      <p>${e(script.profile)} profile · ${script.film ? 'Film playback, choices and restart' : 'Recorded steps'}</p>
      ${script.plan ? `<pre>${e(script.plan)}</pre>` : ''}
      <form data-trial method="post" action="${path}">${fields('replay')}
        <button class="quiet">Draft browser replay</button><p role="status"></p>
      </form></details>` : ''}
    <a ${open} data-check-discussion${reply ? ` href="${base}/missions/${e(reply.id)}"` : ' hidden'}>Last team discussion ↗</a>
    <details data-check-notes${trial.observation ? '' : ' hidden'}><summary>Your last observations</summary>
      <p class="prose">${e(noteText(trial.observation?.goal ?? ''))}</p></details>
    ${canDiscuss ? `<form data-trial method="post" action="${path}">${fields('observe')}
      <div class="lc-observations">
        <label>What happened the first time?<textarea rows="2" name="observed" maxlength="520" required></textarea></label>
        ${variant ? '<label>What happened after the change?<textarea rows="2" name="changed" maxlength="520" required></textarea></label>' : ''}
      </div>
      ${result ? `<label class="lc-attach"><input type="checkbox" name="reportId" value="${e(result.id)}"> Include the script result above</label>` : ''}
      <p>${[lead, ...roles].map(role => e(findSpecialist(role).name)).join(' → ')} → Main Studio Agent</p>
      <p class="muted">Your observations go to the project conversation. Starting the team requires approval. QA and release status stay unchanged.</p>
      <button class="action">Draft a team follow-up</button><p role="status"></p>
    </form>` : `<a ${open} href="${base}/missions?agents=1#scope">Set up a local model and Plan for specialists and the Main Studio Agent ↗</a>`}
    ${checkNext(base, path, trial)}
    <a ${open} href="${base}/workbench/${e(trial.findingId)}">Original finding ↗</a> · <a ${open} href="${base}/missions/${e(id)}">Chosen plan ↗</a>
  </section>`;
}

function compareOriginal(base, pair) {
  if (!pair) return '';
  const path = base + '/comparisons';
  return `${pair.experiment ? experimentSummary(base, pair.experiment) : `<p><a href="${base}/canvas?note=${e(pair.noteId)}">Revisit your original note</a></p>`}
    ${pair.checkId ? `<form method="get" action="${base}/canvas">
      <input type="hidden" name="check" value="${e(pair.checkId)}">
      <input type="hidden" name="candidate" value="${e(pair.candidate)}">
      ${pair.observation ? `<input type="hidden" name="observation" value="${e(pair.observation)}">` : ''}
      ${retestFields(pair.ms)}
      <button class="action">Repeat the team check</button></form>` : ''}
    ${pair.prior ? `<a class="quiet" href="${path}/${e(pair.prior)}">Reopen comparison</a>` :
      `<form method="post" action="${path}">
        <input type="hidden" name="id" value="${randomUUID()}">
        <input type="hidden" name="baseline" value="${e(pair.baseline)}">
        <input type="hidden" name="candidate" value="${e(pair.candidate)}">
        ${pair.experiment ? `<input type="hidden" name="experimentNoteId" value="${e(pair.noteId)}">` : ''}
        ${pair.experiment?.source === 'preview' && pair.experiment.ms !== null ? `<label>Same moment in the new cut, in seconds (optional)
          <input type="number" name="experimentTime" min="0" step="0.001" placeholder="Leave blank if unsure"></label>` : ''}
        <label>What should feel different?
          <textarea required name="criterion" rows="3" maxlength="${comparisonLimits.criterion}">${e(pair.criterion)}</textarea>
        </label>
        <button class="action">Compare with original</button>
      </form>`}`;
}

function sceneConversation(project, scenes) {
  if (!scenes?.some(scene => scene.review?.discussion)) return '';
  return `<section class="lc-discussion lc-scene-chat" data-scene-chat>
    ${scenes.length === 1 ? '' : `<label>Recording<select data-choose-scene>
      ${scenes.map(({ labels }, i) => `<option value="${i}">${labels.map(e).join(' / ')}</option>`).join('')}
    </select></label>`}
    ${scenes.map(({ labels, review }, i) => {
      const { verdict, proposals, contributor, threads, parent, take } = review;
      const url = id => e(screeningPath(project, review, id));
      return `<article data-scene-thread="${i}"${i ? ' hidden' : ''}>
        <small>Take ${take} · ${labels.map(e).join(' / ')}</small>
        ${verdict ? `<h3>Your direction</h3><p class="prose">${e(verdict)}</p>
          ${proposals.map(({ name, answer }) => `<h3>${e(name)}</h3><p>${e(answer)}</p>`).join('')}
          <h3>Cinematics &amp; Editorial Lead</h3>
          <p>Record the ${e(contributor)}’s version.</p>
          <a ${open} href="${e(screeningPath(project, { ...review, take: 'B' }, parent))}">Earlier A/B discussion ↗</a>` : ''}
        ${threads.length ? `<h3>Recent questions</h3>${threads.map(thread => `<details>
          <summary>${e(thread.question)}</summary><p>${e(thread.answer)}</p>
          <a ${open} href="${url(thread.id)}">Read all replies ↗</a></details>`).join('')}` : ''}
        <a class="quiet" ${open} href="${url()}">Continue in the screening room ↗</a>
      </article>`;
    }).join('')}
  </section>`;
}

function sceneHistory(projectId, target, { scenes, view }) {
  if (!scenes?.length) return '';
  const game = Boolean(scenes[0].event);
  const entries = scenes.map(({ event, label, labels, review, missingPin }, index) => {
    if (missingPin) return `<p>${e(label)} · This game still plays its saved copy. Pin this clip again to open its discussion.</p>
      <a ${open} href="/studio/library/assets/${e(missingPin.assetId)}#version-${e(missingPin.versionId)}">Find the original in Library ↗</a>`;
    if (game) return `<a ${open} href="${target}/scene-discussion?event=${encodeURIComponent(event)}">
      ${e(label)} · Open original screening ↗</a>`;
    const { contributor, advice, take, sound, starts } = review;
    const time = starts[take];
    const link = screeningPath(projectId, review);
    const changes = Object.entries(starts).map(([name, at]) =>
      `<span${name === take ? ' class="lc-take"' : ''}>${name} · ${at.toFixed(2)} s</span>`).join('');
    return `<article>
      ${view.id === 'preview' ? '' : `<h3>${labels.map(e).join(' / ')}</h3>`}
      <div class="lc-times"><b>${e(sound)}</b>${changes}</div>
      ${contributor ? `<p><strong>${e(contributor)}</strong> · ${e(advice)}</p>` :
        '<p>Compare with A. Does the same shot feel shorter when the sound starts earlier?</p>'}
      <div class="lc-scene-actions">
        ${view.id === 'preview' ? `<button class="quiet" data-render-cue="${Math.max(0, time - .75) * 1000}">Replay cue</button>` : ''}
        ${review.discussion ? `<button class="quiet" data-read-scene="${index}" hidden>Read handoff</button>` : ''}
        <a ${open} href="${e(link)}">Compare with the crew ↗</a>
      </div>
    </article>`;
  });
  return `<section class="lc-scenes" id="lc-scenes" aria-label="Behind this scene">
    <header><h2>${scenes.length > 1 ? 'Behind these scenes' : 'Behind this scene'}</h2>
      <a class="lc-jump" href="#lc-preview">Preview ↑</a></header>
    ${game ? '<p>The film team’s discussion opens privately in the source project.</p>' : ''}
    ${entries.join('')}
  </section>`;
}

function checkBothExits(base, selected, { routes, scopeId, mode, manifestSha256 }) {
  return `<details class="lc-return-check"><summary>Test the first move after Watch and Skip</summary>
    <form method="post" action="${base}/workbench/browser-qa">
      <input type="hidden" name="intent" value="cinematic-return">
      <input type="hidden" name="revisionId" value="${e(selected.id)}">
      <input type="hidden" name="manifestSha256" value="${e(manifestSha256)}">
      <input type="hidden" name="scopeId" value="${e(scopeId)}">
      <input type="hidden" name="requestId" value="${randomUUID()}">
      <p>The Browser Playtest Specialist will repeat the checked moves in two fresh games. One plays the clip through. The other chooses Skip.</p>
      <label>How to reach the scene<select name="reportId">${routes.map(({ reportId, profile, event }, i) =>
        `<option value="${e(reportId)}">${i + 1} · ${e(event)} · ${profile === 'phone' ? 'Phone' : 'Desktop'}</option>`).join('')}</select></label>
      <details><summary>Review the recorded moves</summary>${routes.map(({ route, event }, i) =>
        `<p>${i + 1} · ${e(event)}</p><pre>${e(route.map(browserQaStep).join('\n') || 'At startup')}</pre>`).join('')}</details>
      <label>Control<select name="control"><option value="button">Button label</option>
        <option value="key">Keyboard key</option><option value="step">Manual playtest step</option></select></label>
      <label>First move back<input name="move" required maxlength="200" placeholder="Reset station" autocomplete="off"></label>
      <label>New text that should appear<input name="outcome" required maxlength="200" placeholder="Signal charge 0 / 3" autocomplete="off"></label>
      <p>Use exact wording. Pick a result that appears only after the move.</p>
      <details><summary>Keyboard and canvas games</summary>
        <p>Try one key such as <code>ArrowLeft</code>. For a canvas, a manual step can be <code>tap #game | 40,80</code>.
        Instead of text, check a changing pixel with <code>expect pixel #game | 40,80,#22aa66</code>. Keep the clip under a minute for this check.</p>
      </details>
      <button class="action">Draft both checks</button>
      ${mode === 'yolo' ? '<button class="quiet" name="start" value="yes">Run both checks · Scoped YOLO</button>' : ''}
    </form></details>`;
}

export function crewReports(base, test, { report, recent, older, directions }, chat, dispatch, reply) {
  if (!report) return '';
  const path = base + '/canvas?try=' + e(test.id);
  const others = recent.filter(item => item.id !== report.id);
  return `<section class="lc-saved-test" data-crew-review="${test.crew.key}" data-crew-result="${e(report.id)}" data-crew-test="${e(test.id)}">
    <h3 tabindex="-1">${e(testVerdicts[report.verdict])}</h3>
    <p class="prose">${e(report.observed)}</p>
    <p><a ${open} href="${path}&amp;result=${e(report.id)}">Saved ${e(formatPostTime.format(new Date(report.created)))} ↗</a></p>
    <details class="lc-direct"><summary>Direct a revision</summary>
      <form method="post" action="${path}" data-crew-change>
        <input type="hidden" name="intent" value="change">
        <input type="hidden" name="requestId" value="${randomUUID()}">
        <input type="hidden" name="resultId" value="${e(report.id)}">
        <input type="hidden" name="testKey" value="${test.key}">
        <label>What should change and what should stay the same?
          <textarea name="brief" rows="3" maxlength="900" required></textarea></label>
        <small>Only this direction and the tested moment go into project chat. You choose when to build a copy and repeat the check.</small>
        <button type="submit" class="action">Save direction on Canvas</button><p role="status"></p>
      </form>
    </details>
    <div data-crew-directions>${directions ?? ''}</div>
    <div data-crew-update>${crewUpdate(base, reply, true)}</div>
    ${reply ? '' : chat ? `<form method="post" action="${path}" data-share-test>
      <input type="hidden" name="intent" value="discuss">
      <input type="hidden" name="scopeId" value="${e(chat.id)}">
      <input type="hidden" name="resultId" value="${e(report.id)}">
      <input type="hidden" name="testKey" value="${test.key}">
      <p>Discuss just this attempt with ${test.crew.members.map(e).join(' → ')} → Main Studio Agent. They get your judgment, words, chosen test and version context.</p>
      <button type="submit" class="action">${chat.mode === 'yolo' ? 'Ask the team · Scoped YOLO' : 'Draft result discussion'}</button>
      ${dispatch ? '' : '<small>Dispatch held. The team will wait until dispatch resumes.</small>'}
      <button type="button" data-recheck-scope class="quiet" hidden></button><p role="status"></p>
    </form>` : `<a ${open} href="${base}/missions?agents=1#scope">Set up team planning to discuss this result ↗</a>`}
    ${others.length ? `<details><summary>Other attempts</summary>${others.map(item =>
      `<p><a ${open} href="${path}&amp;result=${e(item.id)}">${e(testVerdicts[item.verdict])} · ${e(formatPostTime.format(new Date(item.created)))} ↗</a></p>`
    ).join('')}${older ? `<p><a ${open} href="${path}&amp;result=${e(older)}">Open an earlier attempt ↗</a></p>` : ''}</details>` : ''}
  </section>`;
}

function crewTestPanel(base, test) {
  const { source } = test.reference.view;
  const video = source === 'preview';
  const replayControl = (mode, label, icon) => `<button type="button" data-practice-play="${mode}">
    <svg aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" width="24" height="24" viewBox="0 0 24 24"><path d="${icon}"/></svg>${label}</button>`;
  const instruction = test.reference.filmOutcome ? 'Repeat the marked path first. On a second pass, change only your response.' :
    source === 'web' ? 'Repeat the same move. Change one thing on the next pass.' :
    video ? 'Replay from the same point. Compare what you notice with one cue removed.' :
    'Try this version on the target device. Include the device and input you used.';
  return `<section class="lc-check lc-recheck lc-test" aria-label="Try the chosen test">
    <p class="lc-mark">${e(test.mark)}</p>
    <h2>${e(test.title)}</h2>
    <p>${e(test.goal)}</p>
    <p><strong>${e(test.task.specialist)}</strong> · ${e(test.task.instructions)}</p>
    <p class="muted">${e(instruction)}</p>
    ${video ? `<div class="lc-test-controls">
      ${replayControl('mix', 'Picture and sound', 'M3 5h14v14H3z M8 9l5 3-5 3z M20 8q3 4 0 8')}
      ${replayControl('muted', 'Picture only', 'M2 5h20v14H2z M10 9l5 3-5 3z')}
      ${replayControl('listen', 'Sound only', 'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4')}
    </div>` : source === 'web' ? `<div class="lc-test-controls">
      <button type="button" data-practice-player>Back to player ↑</button>
      <button type="button" data-practice-restart>Restart this version</button>
    </div>` : ''}
    <p role="status" data-practice-status></p>
    <details><summary>What could affect the result?</summary><p>${e(test.limitation)}</p>
      <a ${open} href="${base}/missions/${e(test.discussion)}">Original discussion ↗</a> ·
      <a ${open} href="${base}/missions/${e(test.id)}">Chosen plan ↗</a></details>
    <form method="post" action="${base}/canvas?try=${e(test.id)}" data-save-test>
      <input type="hidden" name="intent" value="save">
      <input type="hidden" name="requestId" value="${randomUUID()}">
      <input type="hidden" name="testKey" value="${test.key}">
      <label>What happened?<textarea name="observed" rows="3" maxlength="800" required></textarea></label>
      <label>Did it match your expectation?<select name="verdict" required>
        <option value="">Choose a result</option>
        ${Object.entries(testVerdicts).map(([id, label]) => `<option value="${id}">${e(label)}</option>`).join('')}
      </select></label>
      <button type="submit" class="action">Save privately</button>
      <small>Saved in Studio. Each attempt stays out of team chat until you share it. Release settings stay unchanged.</small>
      <p role="status"></p>
    </form>
    <div data-test-reports>${crewReports(base, test, test.history, test.chat, test.missionDispatch, test.reply)}</div>
  </section>`;
}

export function crewUpdate(base, row, onResult = false) {
  if (!row) return '';
  const proposal = row.proposal && JSON.parse(row.proposal);
  const chosen = proposal && proposal.options[proposal.recommendation - 1];
  const other = proposal && proposal.options[2 - proposal.recommendation];
  const drafts = JSON.parse(row.drafts ?? '{}');
  const prepare = index => drafts[index] ?
    `<p><a class="quiet" data-try-option="${index}" ${open} href="${base}/canvas?try=${e(drafts[index])}">Try ${e(proposal.options[index].title)} ↗</a></p>` :
    `<form method="post" action="${base}/missions/${e(row.id)}/tasks/${e(row.taskId)}/proposal" data-proposal data-prepare-test>
      <input type="hidden" name="option" value="${index}">
      <button type="submit" class="quiet">Draft this test</button><p role="status"></p>
    </form>`;
  const latest = chosen ? `<strong>${e(row.specialist)} recommends “${e(chosen.title)}”</strong>
    <p>${e(proposal.rationale)}</p>
    <p><strong>${e(chosen.tasks[0].specialist)}</strong> · ${e(chosen.tasks[0].instructions)}</p>
    ${prepare(proposal.recommendation - 1)}
    <details><summary>Alternative · ${e(other.title)}</summary>
      <p>${e(other.tasks[0].instructions)}</p>
      <p>${e(other.tradeoff)}</p>
      ${prepare(2 - proposal.recommendation)}
    </details>` : row.answer ? `<strong>${e(row.specialist)}</strong><p>${e(row.answer)}</p>` : '';
  const action = chosen ? 'Compare both tests' : row.state === 'draft' ? 'Review draft' : 'Open discussion';
  return `<div class="lc-crew-reply" data-review-mission="${e(row.id)}" data-review-state="${e(row.state)}">
    ${onResult ? '<p class="lc-mark">Team discussion</p>' : `<p class="lc-mark">${e(row.mark)}</p>
      ${row.resultId ? `<p><a ${open} href="${base}/canvas?try=${e(row.testId)}&amp;result=${e(row.resultId)}">Your saved result ↗</a></p>` : ''}
      <p class="prose">${e(row.goal)}</p>`}${latest}
    <a ${open} href="${base}/missions/${e(row.id)}">${action} ↗</a></div>`;
}

function libraryReview(base, { libraryScreen: screen, selected }) {
  if (!screen) return '';
  const path = base+'/content/frame-notes/'+screen.pin;
  return `<section class="lc-check lc-pin" data-screening-focus>
    <strong>Screening question</strong>
    <p dir="auto" class="prose" data-screening-question>${e(selected.notes)}</p>
    ${screen.pinned?`<a ${open} href="${path}" data-screening-notes data-rate="${screen.clock?.fps??''}" data-count="${screen.clock?.frames??''}">Frame notes ↗</a> · `:'<p>Original unpinned. Watching the review copy.</p>'}
    <a ${open} href="${base}/finish?revision=${selected.id}">Finish &amp; share ↗</a>
  </section>`;
}

function crewReview(base, { crew, crewReply, feed, filmPaths, missionDispatch, libraryScreen }) {
  if (!crew) return '';
  const { chat } = feed;
  const paths = crew.format === 'interactive';
  const prompt = crew.playtest ? crew.check : paths ? 'What did you expect to happen on that path? What happened instead?' :
    crew.format === 'film' ? 'What did you notice when the picture or sound changed?' :
      'What did you try, what did you expect and what happened?';
  const canAsk = chat?.compare && (!paths || filmPaths?.length);
  return `<details class="lc-check lc-crew" data-crew-review="${crew.key}">
    <summary>${crew.playtest ? 'Playtest with a team · ' + e(crew.title) : crew.original ? 'Review with the original team' : 'Review with a suggested team'}</summary>
    ${crew.playtest ? `<p><strong>Try it first</strong> · ${e(crew.goal)}${canAsk ? '' : ' ' + e(crew.check)}</p>` :
      crew.title ? `<p><strong>${e(crew.title)}</strong> · ${e(crew.goal)}</p>` : ''}
    <p>${crew.members.map(e).join(' → ')} → Main Studio Agent</p>
    <p>Describe what you noticed. The team suggests two tests using your report and saved records. They can’t watch or play this version.</p>
    <div data-crew-update>${crewUpdate(base, crewReply)}</div>
    ${canAsk ? `<form data-crew-form method="post" action="${base}/canvas">
      <input type="hidden" name="crewKey" value="${crew.key}">
      <input type="hidden" name="scopeId" value="${e(chat.scopeId)}">
      <input type="hidden" name="requestId" value="${randomUUID()}">
      <input type="hidden" name="source" value="${e(crew.source)}">
      <input type="hidden" name="revisionId" value="${e(crew.revisionId)}">
      ${paths ? `<label>Path you tried<select required name="route"><option value="">Select a path</option>
        ${filmPaths.map(path => `<option value="${e(path.key)}">${e(path.label)}</option>`).join('')}</select></label>
        <input type="hidden" name="manifest" value="${crew.manifest}">` : ''}
      ${crew.source === 'preview' ? `<input type="hidden" name="positionMs">
        <button type="button" class="quiet" data-crew-time hidden>Use playback time</button>` : ''}
      ${libraryScreen?'<button class="quiet" type="button" data-question-from-pin hidden>Add screening question</button>':''}
      <label>${prompt}<textarea name="question" rows="3" maxlength="${specialistMessageLimit}" required></textarea></label>
      <button type="submit" class="action">${chat.mode === 'yolo' ? 'Ask the team · Scoped YOLO' : 'Draft team review'}</button>
      ${missionDispatch ? '' : '<small>Dispatch held. The team will wait until dispatch resumes.</small>'}
      <button type="button" data-recheck-scope class="quiet" hidden></button><p role="status"></p>
    </form>` : `<a ${open} href="${base}/missions?agents=1#scope">Set up specialist and Main Studio Agent planning ↗</a>`}
  </details>`;
}

function productionPanel(base, { direction, view, cinema, selected }) {
  if (cinema?.events?.length) return `<section class="lc-check">
    <h2>${cinema.recut ? 'Retest the revised scene' : 'Try the return to play'}</h2>
    ${cinema.recut ? `<p>Did the new cut change what players do next? Try the same marker and sound, with the earlier test beside you.</p>
      <p><a class="action" ${open} href="${base}/revisions/${e(selected.id)}/cinematics/returns#retest">Repeat the earlier test ↗</a></p>` :
      '<p>Watch the scene through, then restart and skip it. Can you tell what to do next both times?</p>'}
    <p>Video events · ${cinema.events.map(e).join(' · ')}</p>
    ${cinema.check ? checkBothExits(base, selected, cinema.check) : ''}
    ${cinema.pairId ? `<p><a ${open} href="${base}/comparisons/${e(cinema.pairId)}">Replay cue comparison ↗</a></p>` : ''}
    <a ${open} href="${base}/revisions/${e(selected.id)}/cinematics#return-to-play">Ask the transition team ↗</a>
    · <a ${open} href="${base}/revisions/${e(selected.id)}/cinematics/returns${cinema.recut ? '#choose-cues' : ''}">Compare gameplay cues ↗</a>
  </section>`;
  const move = direction?.firstMove;
  if (!move && direction?.comparison?.experiment && view.id === 'web') return `<section class="lc-check">
    <h2>Test the revised game</h2>${compareOriginal(base, direction.comparison)}</section>`;
  if (move && view.id === 'web') return `<section class="lc-check"><h2>Try the first move</h2>
    <p>${e(move.move)} → ${e(move.response)}</p><p>Check · ${e(move.check)}</p>
    <p>Want to change something? <a href="#lc-text">Post a note</a>, then choose Revise this game.</p>
    <a ${open} href="${base}/missions/${e(move.id)}">${e(move.specialist)} · Original plan ↗</a>
    ${compareOriginal(base, direction.comparison)}</section>`;
  if (direction?.comparison && view.id === 'preview') return `<section class="lc-check"><h2>Review the new cut</h2>
    <p>Watch the same beat in both versions. Listen for the cue and notice when the picture changes.</p>
    ${compareOriginal(base, direction.comparison)}</section>`;
  const board = direction?.storyboard;
  if (!board || view.id !== 'preview') return '';
  return `<section class="lc-check"><h2>Compare the cut with the plan</h2>
    <p>${e(board.intent)}</p><p>Pause at the moment you want to change. <a href="#lc-text">Mark time and post a note</a>, then choose Revise this moment.</p>
    <details><summary>What to watch and listen for</summary>
    <ol>${board.shots.map(s => `<li><strong>${e(s.title)}</strong><p>${e(s.picture)}</p>
      ${s.notes ? `<p>${e(s.notes)}</p>` : ''}</li>`).join('')}</ol></details>
    <a ${open} href="${base}/content/storyboards/${e(board.id)}/${board.version}">Storyboard · Version ${board.version} ↗</a> ·
    <a ${open} href="${base}/missions/${e(board.sourcePlanId)}">Original plan ↗</a></section>`;
}

function reviewQuestions({parts}){
  if(!parts)return '';
  return `<details data-review-questions>
    <summary>Preview the standard questions</summary>
    <p>Each named specialist gets the shared facts and one question. Edits, replies, handoffs and extra recipients use the full message. The Main Studio Agent can compare the complete exchange.</p>
    <h4>Shared facts</h4>
    <p>${e(parts.shared)}</p>
    ${Object.entries(parts.asks).map(([id,ask])=>`<div data-review-for="${e(id)}">
      <h4>${e(findSpecialist(id).name)}</h4><p>${e(ask)}</p>
    </div>`).join('')}
  </details>`;
}

function preview(base, { selected, screening, view, track, note, feed, trial, checkIn, cameraFrame, referenceFrame }) {
  if(referenceFrame) return `<div class="lc-motion">
    <h3>${e(referenceFrame.title)}${referenceFrame.fromNote?'':' v'+referenceFrame.version}</h3>
    <p>${referenceFrame.subject?e(referenceFrame.disclosure):referenceFrame.recording?'The draft includes timing and track choices. Recordings, edit notes and words stay here.':
      'The draft includes reference roles, order and timing. Files, titles and directions stay here.'}</p>
    ${referenceFrame.direction?`<details data-share-piece><summary>${referenceFrame.selectionLabel?e(referenceFrame.selectionLabel):referenceFrame.lead?'Include my written direction':'Use my test direction'}</summary>
      ${referenceFrame.alternative?`<label>How should the readers help?
        <select data-script-intent>
          <option value="test">Keep my words and choose a reading test</option>
          <option value="rewrite">Propose alternative wording</option>
        </select></label>
        <p>Keep the message and send separate questions to use this format. Handing work on or editing the request sends the full message.</p>
        <label hidden data-rewrite-text>Check the request for new wording<textarea rows="6" data-rewrite-prompt>${e(referenceFrame.alternative)}</textarea></label>`:''}
      <label data-reading-text>Review the text for this piece<textarea data-piece-text rows="6">${e(referenceFrame.direction)}</textarea></label>
      ${referenceFrame.firstWords?`<label>Keep these words · optional
        <input data-opening-terms type="text" autocomplete="off" maxlength="112" data-source="${e(referenceFrame.firstWords)}" aria-describedby="protect-opening"></label>
        <p id="protect-opening">Pick up to three phrases from the first words, separated by commas. Use 36 characters or fewer per phrase. Keep the draft unchanged and ask for separate replies. Studio checks the words, ignoring capitalization. Check the meaning yourself.</p>`:''}
      <label><input type="checkbox" data-use-piece> Use this text for the draft</label>
      <p data-piece-info role="status"></p>
    </details>`:''}
    <button hidden type="button" class="quiet" data-reference-crew="${e(referenceFrame.crew.join(','))}"${referenceFrame.lead?` data-review-lead="${e(referenceFrame.lead)}"`:''} data-question="${e(referenceFrame.question)}">${feed.chat?'Draft and choose crew':'Draft a direction note'}</button>
    ${feed.chat?reviewQuestions(referenceFrame):''}
    <p>${referenceFrame.subject?`<a href="${base}${e(referenceFrame.link)}">${e(referenceFrame.reopen)}</a>`:referenceFrame.recording?`<a href="${base}/content/recordings/${referenceFrame.id}#print">Reopen this edit</a>`:
      `<a href="${base}/content/references/${referenceFrame.id}#review">Reopen this set</a>`}</p>
    ${referenceFrame.fromNote?'':`<ul>${referenceFrame.assembly.map(label=>'<li>'+e(label)+'</li>').join('')}</ul>`}</div>`;
  if(cameraFrame) return `<div class="lc-motion">
    <canvas data-move-still="${e(JSON.stringify(cameraFrame.spec))}" data-frame="${cameraFrame.frame}" aria-label="Saved camera frame"></canvas>
    <p>${e(cameraFrame.readout)} · <a data-move-link href="${base}/content/moves/${cameraFrame.id}?at=${cameraFrame.frame}">Return to this frame</a></p>
    <p>The team can read measurements and your question. The picture stays here.</p>
    <button hidden type="button" class="quiet" data-move-crew="${e(cameraFrame.crew.join(','))}" data-question="${e(cameraFrame.question)}">${feed.chat?'Draft and choose crew':'Draft a direction note'}</button>
    <script type="module" src="/moves/still.js"></script></div>`;
  if (!selected) return `<div class="lc-wait"><div data-empty tabindex="-1">${feed.firstSteps}</div>
    <a class="action" data-first hidden href="${base}/canvas">Open first revision</a></div>
    <section data-first-desk class="lc-rehearse" aria-label="Private rehearsal" hidden>
      <header>
        <button type="button" class="quiet" data-brief-back>← Brief</button>
        <select hidden aria-label="Starter level" data-pick-level></select>
        <a class="action" hidden ${open} data-open-editor>Open editor ↗</a>
      </header>
      <p role="status"></p>
      <details data-take-words hidden>
        <summary>Words used</summary>
        <blockquote dir="auto"></blockquote>
        <label>Highlight a passage to try
          <textarea aria-label="Rehearsal source" rows="4" readonly dir="auto"></textarea>
        </label>
        <div>
          <button type="button" class="quiet" data-use-part>Try selection</button>
          <button type="button" class="quiet" data-use-all>Use whole brief</button>
        </div>
      </details>
      <div data-first-view></div>
      <template data-choice-player>${front()}</template>
      <div class="ip" data-choice-stage hidden></div>
      <div data-first-play hidden>
        <button type="button" class="quiet">Play</button>
        <input type="range" aria-label="Frame of the rehearsal" min="1" value="1">
        <output></output>
      </div>
      <div class="lc-first-help">
        <button type="button" class="quiet" data-toggle-choice hidden>Try a choice</button>
        <button type="button" class="quiet" data-consult hidden aria-haspopup="dialog">Ask about this test</button>
        <button type="button" class="quiet" data-return-brief>← Brief</button>
        <p class="lc-first-tip"></p>
      </div>
      <div data-choice-checks hidden>
        <table>
          <caption>Endings tried here</caption>
          <thead><tr><th scope="col">Action</th><th scope="col">Watched</th><th scope="col">Skipped</th><th scope="col">Retried</th></tr></thead>
          <tbody>
            <tr><th scope="row"></th><td></td><td></td><td></td></tr>
            <tr><th scope="row"></th><td></td><td></td><td></td></tr>
          </tbody>
        </table>
        <p data-path-hint aria-live="polite"></p>
      </div>
    </section>`;
  const path = `${base}/revisions/${e(selected.id)}`;
  if (screening) return `<iframe title="Play ${e(selected.label)}" class="web-player" src="${e(screening.src)}"
    sandbox="allow-scripts allow-pointer-lock" allow="fullscreen *; gamepad *; microphone 'none'; camera 'none'" allowfullscreen referrerpolicy="no-referrer"></iframe>`;
  if (view.id === 'preview' || view.assetId) {
    const src = view.assetId ? `/studio/library/assets/${e(view.assetId)}/versions/${e(view.id)}/preview` : path + '/preview/media';
    return `<video class="review-video" aria-label="Watch ${e(selected.label)}" controls playsinline preload="metadata"
      data-seek="${e(checkIn?.anchor?.ms ?? trial?.reference.view.ms ?? note?.position_ms)}" src="${src}">${captionTrack(track, path + '/preview/captions')}</video>`;
  }
  return `<div class="lc-wait"><h2>${e(selected.label)}</h2><p class="prose">${e(selected.notes)}</p>
    ${selected.url ? `<a class="quiet" target="_blank" rel="noreferrer" href="${e(selected.url)}">Open external destination ↗</a>` : ''}
    <a class="quiet" ${open} href="${base}#revision-${e(selected.id)}">Review deliverables</a></div>`;
}

export function liveCanvasPage(project, settings) {
  const { selected, feed, revisions, view, variants, flight, rescue, note, latest, screening, trial } = settings;
  const base = projectPath(project.id);
  const id = e(selected?.id);
  const target = `${base}/revisions/${id}`;
  const timed = view?.id === 'preview' || view?.assetId;
  const discussion = Boolean(trial?.comparisonId);
  const handoff = sceneConversation(project.id, settings.scenes);
  const source = view?.assetId ? 'clip' : view?.id;
  const current = latest?.id === selected?.id;
  const setup=!feed.chat&&settings.setup;
  const prepare=feed.chat||setup;
  const teamTools=prepare?teamPicker(feed.chat??{compare:true}, selected?target+'/council':base+'#revisions',
    Boolean(selected),settings.clients,settings.referenceFrame)+crewBook(base)+adviceDialog():'';
  return layout(project.title + ' · Live Canvas', `
    <section class="lc" data-project="${base}" data-revision="${id}" data-medium="${project.media === 'game' ? 'game' : 'film'}">
      <header class="lc-title"><div><a href="${base}">← Project</a> <span> / Private Canvas</span>
        <h1>${e(project.title)}</h1></div>
        <nav aria-label="Studio tools"><a ${open} href="${base}/team">Team</a><a ${open} href="${base}/workbench">Workbench</a>
          <a ${open} href="${base}/production">Production plan</a><a ${open} href="${base}/content">Content Studio</a><a ${open} href="${base}/marketing">Marketing</a>
          <button type="button" data-field-guide class="quiet" aria-haspopup="dialog" hidden>Field guide</button></nav></header>
      <div class="lc-layout">
        <section id="lc-preview" class="lc-player" aria-label="Revision preview">
          <div class="lc-toolbar">
            ${trial ? `<strong>${e(selected.label)}</strong> <a href="${base}/canvas?revision=${id}">${trial.comparisonId ? 'Leave discussion' : 'Leave check'}</a>` :
              selected ? `<form class="lc-select" action="${base}/canvas">
              <select name="revision" aria-label="Project revision">${revisions.map((r, i) =>
                `<option value="${e(r.id)}"${selected.id === r.id ? ' selected' : ''}>${i ? '' : 'Latest · '}${e(r.label)} · ${e(r.id.slice(0, 7))}</option>`).join('')}</select>
              <button class="quiet">Open</button></form>` : settings.cameraFrame?'<h2>Camera review</h2>':
                settings.referenceFrame?.subject?`<h2>${e(settings.referenceFrame.heading)}</h2>`:settings.referenceFrame?.recording?
                '<h2>Recording edit</h2>':settings.referenceFrame?'<h2>Shot references</h2>':'<h2>Project brief</h2>'}
            ${trial ? '' : `<a data-latest href="${base}/canvas?revision=${e(latest?.id)}" ${current ? 'hidden' : ''}>Open latest${latest ? ' · ' + e(latest.label) : ''}</a>`}
            <a class="lc-jump" href="#lc-chat">${discussion ? 'Team review ↓' : 'Chat ↓'}</a>
            ${settings.scenes?.length ? '<a class="lc-jump" href="#lc-scenes">Scene history ↓</a>' : ''}
            ${screening ? '<button type="button" data-restart>Restart</button><button type="button" data-expand>Full screen</button>' : ''}
            ${trial && timed ? `<button type="button" data-replay-moment>${trial.reference.view.ms === null
              ? 'Replay video' : 'Replay around ' + stamp(trial.reference.view.ms)}</button>` : ''}
          </div>
          <div class="lc-screen">${preview(base, settings)}${trial?.crewTest && timed ?
            '<button type="button" data-restore-picture hidden>Sound only · Show picture</button>' : ''}</div>
          ${prepare && !trial && !settings.cameraFrame && !settings.referenceFrame ? suggestionTrial(timed,Boolean(settings.screening)) : ''}
          ${settings.kept ? `<p class="lc-kept"><a ${open} href="${target}/story#crew">${e(settings.kept.review.point.label)} · Replay the saved change ↗</a>
            <br>Kept from ${e(settings.kept.name)} · ${e(settings.kept.review.steps[2].advice.check)}
            ${settings.kept.review.production ? `<br><a ${open} href="${base}/workbench/browser-qa?revision=${selected.id}#story-checks">Retest both endings and compare ↗</a>` : ''}</p>` : ''}
          ${libraryReview(base,settings)}
          ${settings.teaserMoment ? `<a class="lc-teaser" ${open} href="${momentPath(base, selected.id, settings.teaserMoment)}">Make a teaser ↗</a>` : ''}
          ${sceneHistory(project.id, target, settings)}
          ${discussion ? '' : trial ? checkPanel(base, trial) : productionPanel(base, settings) + crewReview(base, settings)}
          ${selected && !trial ? `<div data-working>${workingPanel(project.id, settings.working, selected.id)}</div>
            <p role="status" data-working-status></p>` : ''}
          ${discussion ? '<details class="lc-review-tools"><summary>More project tools</summary>' : ''}
          ${selected ? `<div class="lc-options">
            ${!trial && variants.length > 1 ? `<form class="lc-select" action="${base}/canvas">
              <input type="hidden" name="revision" value="${id}">
              <select aria-label="Revision source" name="view">${variants.map(v =>
                `<option value="${e(v.id)}"${v === view ? ' selected' : ''}>${e(v.label)}</option>`).join('')}</select><button class="quiet">Switch</button></form>` : ''}
            <a ${open} href="${base}#revision-${id}">Review</a>
            ${view?.id === 'preview' ? `<a ${open} href="${target}/first-screening">First screening</a>` : ''}
            <a ${open} href="${target}/council">Review council</a>
            ${settings.cinema ? `<a ${open} href="${target}/cinematics">${settings.cinema.events ? 'Edit' : 'Add'} cinematics</a>` : ''}
            ${settings.cinema?.carry ? `<a href="${target}/play/export?format=html" download>Download game and film</a>` : ''}
            ${flight ? `<a ${open} href="${target}/flight">Test flight balance</a>` : ''}
            ${rescue ? `<a ${open} href="${target}/rescue">Test and edit rescue</a>` : ''}
            ${settings.illustrated ? `<a ${open} href="${target}/story">Edit decisions</a>
              <a ${open} href="${target}/story#clues">${settings.clueReport ? 'Clue review · ' + settings.clueReport.count + ' flagged' : 'Check clues'}</a>
              <a ${open} href="${target}/story#writing">${settings.writingReport ? 'Writing review · ' + settings.writingReport.count + ' flagged' : 'Check writing'}</a>
              <a href="${target}/play/export?format=godot-story" download>Godot project</a>
              <a ${open} href="${base}/workbench/browser-qa?revision=${id}#story-checks">Test both endings</a>` : ''}
            ${screening && project.media === 'game' ? `<a ${open} href="${base}/workbench/browser-qa?revision=${id}#agent-player">Let an agent play</a>` : ''}
            ${screening ? `<a ${open} href="${target}/play">Player &amp; exports</a>` : ''}
            ${project.media === 'game' || screening ? `<a ${open} href="${target}/gameplay">Footage</a>` : ''}
          </div>` : ''}
          ${screening?.characters ? '<p class="muted">AI character dialogue uses the local model configured for this build.</p>' : ''}
          ${note?.experiment?.direction ? `<section class="lc-check">${experimentSummary(base, note.experiment, true)}
            <a class="quiet" href="${note.experiment.path ? base + '/revisions/' + id + '/outcomes?note=' + e(note.brief_id)
              : base + '/comparisons?experiment=' + e(note.brief_id)}">Revise and compare</a></section>`
            : note ? `<blockquote data-viewer-note>${e(noteText(note.body))}${note.position_ms !== null ? `<small>Marked at ${stamp(note.position_ms)}</small>` : ''}</blockquote>` : ''}
          ${note?.brief_id&&['preview','clip','web'].includes(note.source)?`<div class="row" data-retest-links>
            <a class="quiet" href="${base}/canvas?studioWork=retest.${e(note.brief_id)}">Plan a retest with the crew</a>
            ${note.canRecut?`<a data-revise-mark href="${base}/content?note=${e(note.brief_id)}">Edit from this mark</a>`:''}
            <a href="${base}/checks/${e(note.brief_id)}">Check this note</a>
            <a href="${base}/finish?revision=${e(note.revision_id)}">Finish &amp; share</a>
          </div>`:''}
          ${note?.teamCheck ? `<p><a href="${base}/canvas?check=${e(note.teamCheck.id)}">Return to the original team check</a></p>` : ''}
          ${discussion ? '</details>' : ''}
          <p data-player-status role="status"></p>
          ${selected ? `<details class="lc-finding"><summary>Record a Workbench finding</summary>
            ${findingCaptureForm(project.id, selected.id, screening ? 'game' : timed ? 'video' : undefined, view.assetId && view.id)}</details>` : ''}
        </section>
        <section class="lc-thread" aria-labelledby="lc-chat">
          <header><h2 id="lc-chat">Project conversation</h2><a class="lc-jump" href="#lc-preview">Preview ↑</a><a ${open} href="${base}#conversation">History</a></header>
          ${discussion || handoff ? `<div class="lc-channels" role="group" aria-label="Conversation" hidden>
            <button type="button" data-channel="review" aria-pressed="true">${handoff ? 'Scene discussion' : 'Team review'}</button>
            <button type="button" data-channel="chat" aria-pressed="false">Project chat</button>
          </div>${handoff || comparisonPanel(base, trial)}` : ''}
          ${settings.combine?`<div class="lc-inbox">
            <a href="${base}/inbox/${e(settings.inboxId)}">← Crew inbox</a>
            <button class="quiet" type="button" data-inbox-combine="${e(settings.combine)}" aria-haspopup="dialog">Combine replies</button>
          </div>`:''}
          <div data-release-step>${settings.releaseStep ?? ''}</div>
          <ol data-posts aria-label="Recent messages" tabindex="0">${feed.posts}</ol>
          <button data-unread type="button" hidden>Show new messages ↓</button>
          <form data-compose method="post" action="${base}/canvas">
            <input type="hidden" name="id" value="${randomUUID()}">
            ${settings.referenceFrame || settings.cameraFrame ? '<small>The crew gets your question, the project type and any reply you select. Project details and Library guides stay out.</small>' : ''}
            ${settings.referenceFrame ? `<input type="hidden" name="${settings.referenceFrame.subject?'studioWork':settings.referenceFrame.recording?'recordingEdit':'referenceSet'}" value="${e(settings.referenceFrame.subject||settings.referenceFrame.id)}">
              <small>Linked to ${settings.referenceFrame.subject?e(settings.referenceFrame.heading):settings.referenceFrame.recording?'edit':'set'}${settings.referenceFrame.fromNote?'':' v'+settings.referenceFrame.version} · <a href="${base}/canvas">Leave review</a></small>` : ''}
            ${settings.cameraFrame ? `<input type="hidden" name="cameraMove" value="${settings.cameraFrame.id}">
              <input type="hidden" name="cameraFrame" value="${settings.cameraFrame.frame}">
              <small>Posts stay linked to frame ${settings.cameraFrame.frame} · <a href="${base}/canvas">Leave review</a></small>` : ''}
            ${selected ? `<input type="hidden" name="revisionId" value="${id}"><input type="hidden" name="source" value="${e(source)}">
              ${view.assetId ? `<input type="hidden" name="clipId" value="${e(view.id)}">` : ''}` : ''}
            <small hidden data-test-context>Rehearsal · Your question, project type and team discussion only. Clear both text and recipients to leave.</small>
            <div class="lc-recipient">
              <label for="lc-text">${selected ? 'Note on ' + e(selected.label) : 'Brief or direction'}</label>
              ${prepare?'<button type="button" data-address aria-haspopup="dialog" hidden>Ask the team</button>':''}
              ${feed.chat?'':`<a ${open} data-setup-chat href="${base}/missions?agents=1#scope">Set up team chat ↗</a>`}
            </div>
            ${setup||settings.addLeads?'<button type="button" class="quiet" data-more-planning hidden>Enable studio lead reviews</button><p data-meeting-hint role="status" hidden></p>':''}
            ${settings.checkIn ? `<details class="release-step" data-saved-check="${e(settings.checkIn.taskId)}"
              data-lead="${e(settings.checkIn.report.lead)}"><summary>Earlier check-in · ${e(settings.checkIn.revision)}</summary>
              ${settings.checkIn.report.kit ? `<p>${e(settings.checkIn.report.kit.scene)} · ${e(settings.checkIn.report.kit.title)}</p>
                <p class="prose">${e(settings.checkIn.report.kit.copy)}</p>` : `<p class="prose">${e(settings.checkIn.report.specialistCheck)}</p>`}
              <p class="prose">${e(settings.checkIn.report.coaching)}</p>
              ${settings.checkIn.rehearsal ? `<a ${open} href="${e(settings.checkIn.rehearsal)}#team-advice">Reopen rehearsal</a>` : ''}
              <a ${open} href="${base}/missions/${e(settings.checkIn.missionId)}">Original check-in</a>
              ${feed.chat ? '' : '<p>Enable local specialist planning to send a follow-up.</p>'}</details>
              ${feed.chat ? '<button type="button" data-resume-check hidden>Resume check-in</button>' : ''}` : ''}
            <div class="lc-targets" hidden><div><span data-previous-model>Previously selected · </span><span data-selected></span>
              ${teamModelPanel(settings.clients,base,e)}
              <details data-recipients><summary>Recipients</summary><p></p></details>
              <details data-picked-lines hidden><summary></summary><p></p>
                <small>Only these lines and your direction go with the project type. The current preview stays here.</small>
              </details></div>
              <button type="button" data-clear-team>Clear</button></div>
            <details class="lc-lead-cues" data-lead-cues hidden>
              <summary>Film and play cues</summary>
              <label><input type="checkbox" data-use-cues> Keep two different triggers</label>
              <div data-triggers>
                <p>The leads get your exact cues and reply separately.</p>
                <label>Film cue<input data-lead-film maxlength="72" placeholder="At the film cue"></label>
                <label>Player action<input data-lead-play maxlength="72" placeholder="When the player acts"></label>
              </div>
            </details>
            ${settings.filmPaths ? `<label data-observation-path hidden>Which path did you try?
              <select data-manifest="${e(settings.filmPaths[0].manifest)}"><option value="">Whole film</option>
                ${settings.filmPaths.map(path => `<option value="${e(path.key)}"${path.key === settings.checkIn?.anchor?.route ? ' selected' : ''}>${e(path.label)}</option>`).join('')}
              </select></label>` : ''}
            <textarea id="lc-text" rows="2" name="brief" maxlength="${selected ? noteLimit : briefLimit}" required placeholder="What should the team try next?"></textarea>
            <div class="lc-send">
              ${settings.voice ? voiceDraft('brief') : ''}
              ${timed ? '<button type="button" data-mark>Mark time</button><input type="hidden" name="positionMs">' : ''}
              <button class="action" data-send>Post to chat</button>
              ${!selected && !settings.referenceFrame && !settings.cameraFrame && !latest ?
                '<button class="quiet" type="submit" hidden data-post-preview>Post &amp; stage</button>' : ''}
              ${selected && !timed && project.media === 'game' ? '<button class="quiet" name="standalone" value="yes">Post as new brief</button>' : ''}</div>
          </form>
          <p data-result role="status"></p>
        </section>
        <section class="lc-queue"><header><h2>Recent missions</h2><span data-state>Connecting…</span>
          <a ${open} href="${base}/missions">All missions</a></header><ul data-queue>${feed.queue}</ul></section>
      </div>
      ${focusReview(base,settings.reviewModels)}
      ${setup||settings.addLeads?expandPlanning(base,feed.chat??{scopeId:'',mode:'mission'}):''}
      ${setup?`${setupPlanning(base,setup)}<template data-canvas-team>${teamTools}</template>`:teamTools}
    </section><script type="module" src="/live-canvas.js"></script>`, 'studio', undefined, true);
}
