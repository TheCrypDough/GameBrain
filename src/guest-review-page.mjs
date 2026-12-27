import { outcomeLabel } from './film-outcomes.mjs';
import { reactions } from './first-play.mjs';
import { invitationMedia, invitationSides } from './invitation-responses.mjs';
import { guestKinds } from './guest-review.mjs';
import { moments, reactions as readingReactions, tips } from './story-lab/first-reader.mjs';
import { momentPath } from './scene-teaser.mjs';
import { findSpecialist } from './specialist-roster.mjs';
import { e, formatPostTime, projectPath } from './studio-pages.mjs';

const time = row => `<time datetime="${e(row.submitted_at)}">${e(formatPostTime.format(new Date(row.submitted_at)))}</time>`;
const seconds = ms => (ms / 1000).toFixed(3) + ' s';

// Every link is a review step. Only the original desks can pass a response
// to specialists, with the creator's direction and the current project scope.
function nextStep(store, projectId, row) {
  const base = projectPath(projectId);
  const { revision_id: version, source, id } = row;
  const revision = base + '/revisions/' + version;
  if (source === 'invitation') {
    const note = store.marketing.invitationResponses.report(projectId, id);
    return { note: { ...note, question: 'Expected “' + note.expectation + '”' },
      evidence: invitationSides[note.slot] + ' · ' + invitationMedia[note.medium],
      tip: 'Compare what the reader expected with the words that prompted it.', action: 'Compare invitations',
      href: base + '/marketing/assets/' + note.asset_id + '/readers?' + note.slot + '=' + note.id + '#responses' };
  }
  if (source === 'screening') {
    const note = store.firstScreenings.report(projectId, version, id);
    const mission = store.missions.screeningDiscussion(projectId, id);
    return { note, evidence: seconds(note.ms) + ' · ' + note.playback, mission,
      tip: note.muted ? 'Keep sound off. What can the viewer learn from the picture alone?' :
        'Replay the mark. Ask the Editor and Sound Effects Designer which single change would make your intent clearer.',
      action: 'Replay at ' + seconds(note.ms), href: revision + '/first-screening?response=' + id };
  }
  if (source === 'reading') {
    const note = store.firstReaders.read(projectId, version, id);
    return { note, evidence: moments[note.moment] + ' · ' + readingReactions[note.reaction],
      tip: tips[note.moment], action: 'Review this reading', href: revision + '/first-reader?response=' + id + '#responses' };
  }
  if (source === 'choice') {
    const note = store.choiceResponses.read(projectId, version, id);
    const route = note.outcome;
    return { note, evidence: reactions[note.reaction] + ' · ' + (route ? outcomeLabel(route) : 'No path shared'),
      tip: !route ? 'Ask what they tried before choosing a path to change.' : route.trigger === 'wait'
        ? 'Watch without touching a control. Is the consequence of waiting clear?'
        : 'Pause before the choice. Does the next scene deliver what the option promises?',
      action: note.brief_id ? 'Continue the outcome review' : route ? 'Replay this path' : 'Play this version',
      href: !route ? revision + '/play' : revision + '/outcomes?' + (note.brief_id ? 'note=' + note.brief_id : 'response=' + id) };
  }
  if (source === 'teaser') {
    const note = store.teaserResponses.report(projectId, version, id);
    return { note, evidence: seconds(note.ms) + (note.muted ? ' · Muted' : ' · Sound on'),
      tip: 'Stop at the mark. What does this clip promise, and does the full scene pay it off?',
      action: 'Replay at ' + seconds(note.ms), href: momentPath(base, version, note.moment) + '?response=' + id + '#teaser-' + note.render_id };
  }
  if (source === 'play') {
    const comparison = store.comparisons.get(projectId, row.review_id);
    const note = store.comparisons.firstPlays.report(projectId, comparison.id, id);
    return { note, evidence: [note.cue, note.exit, note.reaction].join(' · '), tip: note.check,
      mission: store.missions.firstPlayDiscussion(projectId, id),
      action: comparison.verdict ? 'Review with the team' : 'Record your verdict',
      href: base + '/comparisons/' + comparison.id + (comparison.verdict ? '?response=' + id + '#team-review' : '#comparison-verdict') };
  }
  const report = store.browserQaJobs.get(projectId, row.review_id);
  const note = store.returnFeedback.get(report, id);
  const discussion = store.returnFeedback.discussions(projectId, report).get(id);
  const step = { note, evidence: [note.exit, note.reaction, note.qa].join(' · '), tip: note.check,
    mission: discussion?.id, action: 'Review with the transition team',
    href: revision + '/cinematics?returnReport=' + report.id + '&response=' + id + '#return-to-play' };
  if (!discussion?.planner) return step;
  const saved = store.comparisons.forCueProposal(projectId, discussion.id, discussion.planner);
  return { ...step, action: saved ? 'Reopen cue comparison' : 'Try both cues in the game',
    href: saved ? base + '/comparisons/' + saved :
      revision + '/cinematics/returns?fromMission=' + discussion.id + '&fromTask=' + discussion.planner };
}

function advice(store, projectId, mission, tip) {
  const team = mission && store.missions.details(projectId, mission);
  if (!team?.complete) return `<p>${e(tip)}</p>`;
  const replies = ['editor', 'sound-effects-designer'].map(role => team.tasks.find(task =>
    task.specialist === findSpecialist(role).name && task.run_state === 'completed' && task.answer));
  if (replies.some(reply => !reply)) return `<p>${e(tip)}</p>`;
  return `<div class="guest-advice" aria-label="Team suggestions" role="group">
    ${replies.map(reply => `<p><strong>${e(reply.specialist)}</strong> ${e(reply.answer)}</p>`).join('')}
  </div>`;
}

function focus(store, projectId, row) {
  const base = projectPath(projectId);
  const { note, evidence, tip, action, href, mission } = nextStep(store, projectId, row);
  return `<article>
    <p class="meta">${time(row)} · ${e(guestKinds[row.source])}</p>
    <h4>${e(row.label)}</h4>
    <p>${e(evidence)}</p>
    ${note.question ? `<p>${e(note.question)}</p>` : ''}
    <blockquote>“${e(note.observation)}”</blockquote>
    ${note.move ? `<p class="meta">Game reported · ${e(note.move)}</p>` : ''}
    ${advice(store, projectId, mission, tip)}
    <div class="row"><a class="action" href="${e(href)}">${action}</a>
      ${mission ? `<a href="${base}/missions/${e(mission)}">Open team discussion</a>` : ''}
    </div>
    <form method="post" action="${base}/guest-review" class="row">
      <input type="hidden" name="guest" value="${e(row.key)}">
      <button class="quiet" name="action" value="${row.aside ? 'reopen' : 'aside'}">${row.aside ? 'Reopen' : 'Set aside'}</button>
      <span class="meta">${row.aside ? 'Return to Needs attention.' : 'Keep this note for later.'}</span>
    </form>
  </article>`;
}

export function guestReviewPanel(store, projectId, query) {
  const folder = query.get('guestFolder');
  const state = store.guestReview.read(projectId, { guest: query.get('guest'), folder, page: query.get('guestPage') ?? 1 });
  if (!state) return;
  const { list, page, pending, total, aside, count } = state;
  const base = projectPath(projectId);
  const url = (saved, n = 1) => `${base}?guestFolder=${saved ? 'aside' : 'open'}&amp;guestPage=${n}#guest-review`;
  const selected = state.selected || (['open', 'aside'].includes(folder) && list[0]);
  const link = `<a class="quiet" href="${url(!pending)}">Private responses · ${pending || 'Set aside'}</a>`;
  const panel = `<section class="guest-review" id="guest-review" aria-label="Private responses" tabindex="-1">
    <div class="row"><strong>Private responses</strong>
      <a href="${url(false)}"${selected && !aside ? ' aria-current="page"' : ''}>Open (${pending})</a>
      <a href="${url(true)}"${selected && aside ? ' aria-current="page"' : ''}>Set aside (${total - pending})</a>
    </div>
    ${selected ? focus(store, projectId, selected) : count ? '' :
      `<p class="meta">${aside ? 'No responses set aside.' : 'All caught up. Your notes are saved.'}</p>`}
    ${selected && count > 1 ? `<details><summary>Browse ${count} responses</summary>
      <nav aria-label="Browse private responses">${list.map((item, i) =>
        `<a href="${base}?guest=${e(item.key)}&amp;guestPage=${page}#guest-review"${item.key === selected.key ? ' aria-current="page"' : ''}>
          ${e(guestKinds[item.source])} · ${e(item.label)}<br><span class="meta">${time(item)} · ${i + 1} of ${list.length} on page ${page}</span>
        </a>`).join('')}
        ${page > 1 ? `<a href="${url(aside, page - 1)}">← Newer responses</a>` : ''}
        ${state.more ? `<a href="${url(aside, page + 1)}">Older responses →</a>` : ''}
      </nav></details>` : ''}
  </section>`;
  return { panel, link };
}
