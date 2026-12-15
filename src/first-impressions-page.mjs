import { randomUUID } from 'node:crypto';
import { captionTrack, e, layout, momentPlayer, projectPath } from './studio-pages.mjs';
import { comparisonVerdicts, cueVerdicts } from './revision-comparison.mjs';
import { invitation } from './first-play-page.mjs';
import { checkRetest, prompts, retestSettings } from './impression-retests.mjs';

const editVerdicts = { ...comparisonVerdicts, baseline: 'Prefer original', candidate: 'Prefer revision' };

function tryChange(base, url, { review, discussion, edits }) {
  const { options, history } = edits;
  const specialist = discussion?.complete && discussion.tasks.find(task => task.impression_edit);
  const recommended = specialist?.impression_edit;
  const film = review.medium === 'film';
  const fresh = options?.filter(option => !history.some(item => item.key === option.key)) ?? [];
  const example = fresh.find(item => item.key === recommended);
  const help = film ? 'Move one caption by a quarter second. The picture, sound, words and reading time stay the same.'
    : 'Move one hint up or down when control returns. Keep the same clip, words and sound.';
  const unavailable = !options ? 'Open this pair on the host with its saved media.' : film ?
    'To try a timing change, mark a moment with one visible caption on a Studio render. The line needs a quarter second of space on either side to move that way.' :
    'Choose a saved cue comparison without live characters.';
  return `<section class="panel impression-edits" id="try-change">
    <h2>${history.length ? 'Your private comparisons' : 'Try one change'}</h2>
    ${history.map(item => `<p><a href="${base}/comparisons/${item.id}">${e(item.label)} →</a>
      · ${item.verdict ? e(editVerdicts[item.verdict]) : 'Ready to compare'}</p>`).join('')}
    ${fresh.length ? `<p>${help} Compare the copy with its original before choosing a version.</p>
      ${recommended === 'hold' ? `<p>${e(specialist.specialist)} suggests a retest first. You can still try a change.</p>` : ''}
      <form method="post" action="${url}">
        <input type="hidden" name="review" value="${review.id}">
        <input type="hidden" name="intent" value="change">
        ${fresh.map(item => `<label>
          <input type="radio" name="change" value="${e(item.key)}" required${item === example ? ' checked' : ''}>
          <span>${e(item.label)}${item === example ? `<small>Suggested by ${e(specialist.specialist)}</small>` : ''}</span>
        </label>`).join('')}
        <p class="meta">The copy becomes your newest revision. Canvas follows it unless you’ve pinned another version.</p>
        <button class="action">Create private comparison</button>
      </form>` : history.length ? '' : `<p>${unavailable}</p>`}
  </section>`;
}

function planRetest(url, { review, discussion, repeats }) {
  const { medium } = review;
  const suggested = discussion?.complete && discussion.tasks[1].retest_question;
  const playback = discussion?.complete && discussion.tasks.at(-1).retest_playback;
  const team = prompts(medium).includes(suggested) && Object.hasOwn(retestSettings[medium], playback);
  const option = (key, label, selected) => `<option value="${e(key)}"${selected ? ' selected' : ''}>${e(label)}</option>`;
  return `<section class="panel retest-plan">
    <h2>Try it with two new ${medium === 'film' ? 'viewers' : 'players'}</h2>
    ${repeats.map((item, i) => `<p><a href="${url}?retest=${item.id}">Retest ${repeats.length - i} · ${
      item.result_id ? 'View result' : item.replies === 2 ? 'Compare responses' : item.replies + ' of 2 responses'} →</a> ${e(item.question)}</p>`).join('')}
    <details${!repeats.length && team ? ' open' : ''}>
      <summary>${team ? 'Review the team’s plan' : 'Set up a retest'}</summary>
      <p>${team ? `${e(discussion.tasks[1].specialist)} chose the question. ${e(discussion.tasks.at(-1).specialist)} chose the playback condition. You can change either.` :
        'Use the same question and playback condition for both versions. You can run this check yourself.'}</p>
      <form method="post" action="${url}">
        <input type="hidden" name="id" value="${randomUUID()}">
        <input type="hidden" name="review" value="${review.id}">
        <label>Question after ${medium === 'film' ? 'marking a moment' : 'playing'}
          <select name="question">${prompts(medium).map(q => option(q, q, q === suggested)).join('')}</select>
        </label>
        <label>What to keep the same
          <select name="playback">${Object.entries(retestSettings[medium]).map(([key, label]) => option(key, label, key === playback)).join('')}</select>
        </label>
        <button class="action" name="intent" value="retest">Prepare retest</button>
        <p class="meta">You choose when to create and share each link.</p>
      </form>
    </details>
  </section><script type="module" src="/first-play.js"></script>`;
}

export function retestDesk(project, saved, trial, active) {
  const url = projectPath(project.id) + '/comparisons/' + saved.id + '/impressions';
  const film = trial.medium === 'film';
  const count = Number(Boolean(trial.left)) + Number(Boolean(trial.right));
  function slot(side, letter, title) {
    const fields = `<input type="hidden" name="intent" value="invite"><input type="hidden" name="slot" value="${side}">
      <input type="hidden" name="retest" value="${trial.id}">`;
    return `<section class="panel" data-slot="${side}">
      <h2><span>${letter}</span> ${e(title)}</h2>
      ${trial[side] ? '<p class="cue-check">Response saved. Both answers will appear together.</p>' :
        active[side] ? invitation(active[side], film, fields) : `<form method="post">${fields}
          <button class="action">Create link for ${letter}</button></form>`}
    </section>`;
  }
  return layout('Private retest', `<div class="first-desk film-desk impressions">
    <header class="cue-heading film-heading">
      <div class="row"><a href="${url}?review=${trial.review}">← ${e(project.title)} · Original pair</a>
        <a href="${url}?retest=${trial.id}">Refresh responses</a></div>
      <p class="cue-change">Private retest · ${count} of 2 responses</p>
      <h1>${e(trial.question)}</h1>
      <p class="cue-check">${e(retestSettings[trial.medium][trial.playback])}</p>
      <p>Give A and B to different people who haven’t seen this scene. Both get the same question after ${
        film ? 'marking a moment' : 'playing'}. Ask them to use the same ${film ? 'caption setting' : 'sound setting'}.</p>
      <p class="meta">The first person to start can access the entire ${film ? 'video and any captions' : 'game build and its media'} for up to 15 minutes. Check that you can share everything. Your notes and the other version stay private.</p>
    </header>
    <div class="detail-grid comparison-grid">
      ${slot('left', 'A', film ? saved.baseline_label : 'Marker')}
      ${slot('right', 'B', film ? saved.candidate_label : 'Sound and caption')}
    </div>
    <p>Keep Studio signed in. If someone leaves without sharing, you can invite a new person for that version.</p>
  </div><script type="module" src="/first-play.js"></script>`, 'studio');
}

function retestLesson(trial, review) {
  if (trial.playback === 'skip') return 'Both players skipped. Compare what they expected from each cue. Try full playback separately to see what the scene adds.';
  if (trial.playback === 'full') return 'The scene itself may have suggested the next move. Try a separate skip test to see how much the cue tells players on its own.';
  if (trial.playback === 'settings') return 'Sound was on at both marks. Ask which detail led to each answer. The player settings cannot tell you what anyone heard.';
  return review.a.captions
    ? 'Both cuts were muted with captions on. A caption can still give away a sound cue. Check the words before crediting the picture alone.'
    : 'Both cuts were muted with captions off at the marks. Ask what visual detail led to each answer.';
}

function retestResult(url, { trial, prior, review }) {
  const reason = checkRetest(trial.playback, review);
  return `<section class="panel retest-result">
    <div class="row"><h2>${reason ? 'Playback differed from the plan' : 'Reported settings match the plan'}</h2>
      <a href="${url}?review=${trial.review}">Original pair →</a></div>
    <p class="cue-change">${e(retestSettings[trial.medium][trial.playback])}</p>
    <p class="cue-check">${reason ? e(reason) + ' Keep these notes and try again with new guests.' :
      retestLesson(trial, review)}</p>
    <p><strong>Your earlier observation</strong> · ${e(prior.reflection)}</p>
    <details><summary>Read the earlier responses</summary>
      ${[prior.a, prior.b].map((reply, i) => `<p><b>${i ? 'B' : 'A'}</b> · ${context(reply)}<br>${reply.question ? e(reply.question) + ' ' : ''}“${e(reply.observation)}”</p>`).join('')}
    </details>
  </section>`;
}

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
          <span><span class="cue-change">${context(r)}</span><br>${r.question ? e(r.question) + ' ' : ''}“${e(r.observation)}”</span></label>`).join('')}
      </fieldset>` : '<p>No responses for this version yet.</p>'}
    </section>`;
  }
  const reply = index ? review.b : review.a;
  const clip = videos?.[index];
  const video = clip && `<video controls playsinline preload="metadata" class="review-video"${reply.muted ? ' muted' : ''}
    aria-label="Replay ${index ? 'B' : 'A'} · ${e(title)}" src="${version}/preview/media">${captionTrack(clip.captions, version + '/preview/captions', reply.captions)}</video>`;
  return `<section class="panel" id="impression-${field}" tabindex="-1">${heading}
    <p class="cue-change">${context(reply)}</p>
    ${reply.question && !settings.trial ? `<p>${e(reply.question)}</p>` : ''}
    <blockquote>“${e(reply.observation)}”</blockquote>
    ${game ? `<p>${reply.move ? 'Game reported · ' + e(reply.move) : 'No move shared'}</p><p class="meta">${e(reply.check)}</p>`
      : video ? momentPlayer(video, reply.ms) : '<p>Video unavailable on this host.</p>'}
    <div class="row">
      <a href="${desk}${game ? '#responses' : '?response=' + reply.id}" target="_blank" rel="noopener">${game ? 'First play' : 'Open this mark'} ↗</a>
      <a class="impression-jump" href="#observation">Your observation ↓</a>
    </div>
  </section>`;
}

function followUp(base, path, saved, { review, team, discussion, trial }) {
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
          `<p>Share ${trial ? 'this retest plan, the two new responses' : 'both selected responses'} and your note with the local ${game ? 'gameplay' : 'film'} team. They work from text and suggest a follow-up test.</p>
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
  const { review, choices, history, trial } = settings;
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
      ${trial ? `<p class="cue-change">Private retest · Both responses received</p><h1>${e(trial.question)}</h1>` : '<h1>First impressions</h1>'}
      <p>${e(saved.criterion)}</p>
      ${verdict ? `<details><summary>Recorded verdict · ${e(verdict)}</summary><p class="prose">${e(saved.observations)}</p></details>` : ''}
    </header>
    ${trial ? retestResult(url, settings) : ''}
    ${review ? `${versions}
      <section class="panel impression-summary" id="observation" tabindex="-1">
        <div class="impression-jump row">
          <a href="#impression-left">↑ A · ${game ? 'Marker' : (review.a.ms / 1000).toFixed(3) + ' s'}</a>
          <a href="#impression-right">↑ B · ${game ? 'Sound' : (review.b.ms / 1000).toFixed(3) + ' s'}</a>
        </div>
        <h2>${trial ? 'What did you learn?' : review.differences.length ? 'Check the conditions' : 'What can you tell from two responses?'}</h2>
        ${review.differences.map(line => `<p class="cue-check">${e(line)}</p>`).join('')}
        <p>${e(review.check)} Two anonymous responses alone can’t establish which version works better.</p>
        ${review.id ? '' : `<form method="post" action="${url}">
          <input type="hidden" name="id" value="${randomUUID()}">
          ${trial ? `<input type="hidden" name="retest" value="${trial.id}">` : ''}
          <input type="hidden" name="left" value="${review.a.id}">
          <input type="hidden" name="right" value="${review.b.id}">
          <label>What did you notice, and what would you test next?
            <textarea required name="reflection" maxlength="480" rows="2"></textarea></label>
          <button class="action" name="intent" value="keep">Save pair and observation</button>
        </form>`}
      </section>
      ${review.id ? followUp(base, path, saved, settings) + tryChange(base, url, settings) + planRetest(url, settings) : ''}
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
