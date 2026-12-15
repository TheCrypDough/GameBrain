import { randomUUID } from 'node:crypto';
import { captionTrack, e, layout, momentPlayer, projectPath } from './studio-pages.mjs';
import { comparisonVerdicts, cueVerdicts } from './revision-comparison.mjs';

function context(reply) {
  return reply.cue ? e(reply.reaction) + ' · ' + e(reply.exit) : (reply.ms / 1000).toFixed(3) + ' s · ' + reply.playback;
}

function side(base, path, saved, settings, index) {
  const { review, choices, videos } = settings;
  const game = (review || choices).medium === 'game';
  const field = index ? 'right' : 'left';
  const title = game ? (index ? 'Sound and caption' : 'Marker') : index ? saved.candidate_label : saved.baseline_label;
  const version = base + '/revisions/' + (index ? saved.candidate_id : saved.baseline_id);
  const desk = game ? path + '/first-play' : version + '/first-screening';
  const heading = `<h2><span>${index ? 'B' : 'A'}</span> ${e(title)}</h2>`;
  if (!review) {
    const replies = choices[field];
    return `<section class="panel">${heading}
      <a target="_blank" rel="noopener" href="${desk}">Invite a ${game ? 'player' : 'viewer'} ↗</a>
      ${replies.length ? `<fieldset class="first-invite"><legend>Choose one response${replies.length === 30 ? ' from the latest 30' : ''}</legend>
        ${replies.map(r => `<label><input type="radio" name="${field}" value="${r.id}" required>
          <span><span class="cue-change">${context(r)}</span><br>“${e(r.observation)}”</span></label>`).join('')}
      </fieldset>` : '<p>No responses for this version yet.</p>'}
    </section>`;
  }
  const reply = index ? review.b : review.a;
  const clip = videos?.[index];
  const video = clip && `<video controls playsinline preload="metadata" class="review-video"${reply.muted ? ' muted' : ''}
    aria-label="Replay ${index ? 'B' : 'A'} · ${e(title)}" src="${version}/preview/media">${captionTrack(clip.captions, version + '/preview/captions', reply.captions)}</video>`;
  return `<section class="panel" id="impression-${field}" tabindex="-1">${heading}
    <p class="cue-change">${context(reply)}</p>
    <blockquote>“${e(reply.observation)}”</blockquote>
    ${game ? `<p>${reply.move ? 'Game reported · ' + e(reply.move) : 'No move shared'}</p><p class="meta">${e(reply.check)}</p>`
      : video ? momentPlayer(video, reply.ms) : '<p>Video unavailable on this host.</p>'}
    <div class="row">
      <a href="${desk}${game ? '#responses' : '?response=' + reply.id}" target="_blank" rel="noopener">${game ? 'First play' : 'Open this mark'} ↗</a>
      <a class="impression-jump" href="#observation">Your observation ↓</a>
    </div>
  </section>`;
}

function followUp(base, path, saved, { review, team, discussion }) {
  const game = review.medium === 'game';
  return `<section class="panel impression-follow">
    <div><h2>Your observation</h2><p class="prose">${e(review.reflection)}</p>
      <a href="${path}#comparison-verdict">${saved.verdict ? 'View your verdict' : 'Record a comparison verdict'} →</a>
      <p class="meta">This note stays private and leaves the comparison verdict unchanged.</p>
    </div>
    <div>${discussion ? `<h2>Team review</h2>
        <a href="${base}/missions/${discussion.id}">Open the mission →</a>
        ${discussion.complete ? `${discussion.tasks.slice(1).map(t => `<p class="cue-change">${e(t.specialist)}</p>
          <p class="prose">${e(t.answer)}</p>`).join('')}
          <details><summary>Lead assignments</summary><p class="prose">${e(discussion.tasks[0].answer)}</p></details>` :
          '<p>Follow the mission to review permissions and specialist replies.</p>'}` :
      `<h2>Plan a fair retest</h2>
        ${game && !saved.verdict ? '<p>Record your own playtest verdict before asking the team.</p>' :
          !team ? '<p>Enable Plan for Local specialist conversations and configure a local model to ask the team.</p>' :
          `<p>Share both selected responses and your note with the local ${game ? 'gameplay' : 'film'} team. They work from text and suggest a follow-up test.</p>
          <form method="post" action="${path}/impressions">
            <input type="hidden" name="requestId" value="${randomUUID()}">
            <input type="hidden" name="scopeId" value="${team.id}">
            <input type="hidden" name="review" value="${review.id}">
            <button class="action" name="intent" value="ask">${team.mode === 'yolo' ? 'Ask the team now' : 'Draft team review'}</button>
          </form>`}`}
    </div>
  </section>`;
}

export function impressionPage(project, saved, settings) {
  const { review, choices, history } = settings;
  const game = (review || choices).medium === 'game';
  const base = projectPath(project.id);
  const path = base + '/comparisons/' + saved.id;
  const url = path + '/impressions';
  const versions = `<div class="detail-grid comparison-grid" id="comparison-versions">
    ${side(base, path, saved, settings, 0)}${side(base, path, saved, settings, 1)}</div>`;
  const verdict = saved.verdict && (game ? cueVerdicts : comparisonVerdicts)[saved.verdict];
  return layout('First impressions', `<div class="first-desk film-desk impressions">
    <header class="cue-heading film-heading">
      <div class="row"><a class="back" href="${path}">← ${e(project.title)} · Comparison</a>
        <a href="${url}">${review ? 'Choose another pair' : 'Refresh responses'}</a></div>
      <h1>First impressions</h1>
      <p>${e(saved.criterion)}</p>
      ${verdict ? `<details><summary>Recorded verdict · ${e(verdict)}</summary><p class="prose">${e(saved.observations)}</p></details>` : ''}
    </header>
    ${review ? `${versions}
      <section class="panel impression-summary" id="observation" tabindex="-1">
        <div class="impression-jump row">
          <a href="#impression-left">↑ A · ${game ? 'Marker' : (review.a.ms / 1000).toFixed(3) + ' s'}</a>
          <a href="#impression-right">↑ B · ${game ? 'Sound' : (review.b.ms / 1000).toFixed(3) + ' s'}</a>
        </div>
        <h2>${review.differences.length ? 'Check the conditions' : 'What can you tell from two responses?'}</h2>
        ${review.differences.map(line => `<p class="cue-check">${e(line)}</p>`).join('')}
        <p>${e(review.check)} Two anonymous responses alone can’t establish which version works better.</p>
        ${review.id ? '' : `<form method="post" action="${url}">
          <input type="hidden" name="id" value="${randomUUID()}">
          <input type="hidden" name="left" value="${review.a.id}">
          <input type="hidden" name="right" value="${review.b.id}">
          <label>What did you notice, and what would you test next?
            <textarea required name="reflection" maxlength="480" rows="2"></textarea></label>
          <button class="action" name="intent" value="keep">Save pair and observation</button>
        </form>`}
      </section>
      ${review.id ? followUp(base, path, saved, settings) : ''}
      ${game ? '' : '<script src="/film-moment.js" defer></script>'}` :
      `<p>Choose one response per version. Try each version with someone new.</p>
      <form action="${url}" method="get">${versions}
        ${choices.left.length && choices.right.length ? '<button class="action">Compare responses</button>' :
          '<p>After someone shares a response for each version, refresh here to compare them.</p>'}
      </form>`}
    ${history.length ? `<section class="panel"><h2>Saved pairs</h2>
      ${history.map((row, i) => `<p><a href="${url}?review=${row.id}">Pair ${history.length - i} · ${e(row.reflection)}</a></p>`).join('')}
    </section>` : ''}
  </div>`, 'studio');
}
