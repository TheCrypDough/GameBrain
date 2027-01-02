import { randomUUID } from 'node:crypto';
import { captionTrack, e, layout, momentPlayer, projectPath } from './studio-pages.mjs';
import { invitation } from './first-play-page.mjs';

const script = '<script type="module" src="/first-play.js"></script>';
const time = ms => (ms / 1000).toFixed(3) + ' s';

function review(base, path, reply, scope) {
  const source = `<input type="hidden" name="response" value="${reply.id}">`;
  const team = reply.discussion;
  return `<h2>What the viewer understood</h2>
    <p class="cue-change">${time(reply.ms)} · ${reply.playback}</p>
    ${reply.question ? `<p>${e(reply.question)}</p>` : ''}
    <blockquote>“${e(reply.observation)}”</blockquote>
    ${reply.original ? `<form method="post" action="${path}">${source}
      <input type="hidden" name="requestId" value="${randomUUID()}">
      <button class="action" name="intent" value="compare">Compare with the original response</button>
      <p class="meta">Replay both marks privately. The original viewer’s note stays on the earlier cut.</p>
    </form>` : ''}
    ${reply.saved ? `<p><a href="${base}/canvas?note=${reply.id}">Open saved Canvas note →</a></p>` :
      `<form method="post" action="${path}">${source}
      <button class="quiet" name="intent" value="note">Save moment to Canvas</button>
    </form>`}
    ${team ? `<p><a href="${base}/missions/${team.id}">Open latest film team review →</a></p>
      ${team.complete ? `<h3>One change to test</h3>
        ${team.tasks.slice(2).map(task => `<p class="cue-change">${e(task.specialist)}</p><p class="prose">${e(task.answer)}</p>`).join('')}
        <details><summary>Direction and assignments</summary>
          <p>${e(team.goal)}</p>${team.tasks.slice(0, 2).map(task => `<p class="prose">${e(task.specialist)} · ${e(task.answer)}</p>`).join('')}
        </details>` : ''}` : ''}
    ${team ? '<details><summary>Ask about another intention</summary>' : '<h3>Compare with your intent</h3>'}
    <p>${reply.muted ? 'They marked this with sound off. Test a visual change with the sound still off.' :
      'Change one thing on a copy. If you move a sound, keep the picture and volume the same.'}</p>
    ${scope ? `<form method="post" action="${path}">${source}
      <input type="hidden" name="requestId" value="${randomUUID()}">
      <input type="hidden" name="scopeId" value="${scope.id}">
      <label>What did you want them to understand?
        <textarea required maxlength="240" rows="2" name="direction"></textarea></label>
      <p class="meta">The editorial lead, director, editor and sound designer get this response and your intent as text. The cut stays unchanged.</p>
      <button class="action" name="intent" value="ask">${scope.mode === 'yolo' ? 'Ask film team now' : 'Draft film team review'}</button>
    </form>` : '<p>Enable Plan for Local specialist conversations with a local model to discuss this moment with the film team.</p>'}
    ${team ? '</details>' : ''}`;
}

export function firstScreeningDesk(project, revisionId, video, active, replies, selected, scope) {
  const base = projectPath(project.id);
  const revision = base + '/revisions/' + revisionId;
  const path = revision + '/first-screening';
  const player = `<video controls playsinline preload="metadata" class="review-video"${selected?.muted ? ' muted' : ''}
    aria-label="${e(video.label)}" src="${revision}/preview/media">${captionTrack(video.captions, revision + '/preview/captions', selected ? selected.captions : true)}</video>`;
  return layout('First screening', `<header class="cue-heading film-heading">
    <a class="back" href="${selected ? path : base + '/canvas?revision=' + revisionId + '&amp;view=preview'}">← ${selected ? 'All responses' : 'Canvas'} · ${e(project.title)}</a>
    <h1>First screening</h1>
    <p><a href="${revision}/review-copy">Offline screening · Make a portable copy or review a returned note →</a></p>
  </header>
  <div class="detail-grid studio-grid first-desk film-desk${!selected && !active && replies.length ? ' film-replies' : ''}">
    <div>
      <p class="cue-change">Private cut · ${e(video.label)}</p>
      ${selected ? momentPlayer(player, selected.ms) : player}
      ${selected ? '' : `<section class="panel" id="responses">
        <div class="row"><h2>Viewer responses</h2><a href="${path}#responses">Refresh</a></div>
        ${!replies.length ? '<p>No responses yet. A viewer can leave without sharing.</p>' : replies.length === 30 ? '<p>Latest 30 responses</p>' : ''}
        ${replies.map(r => `<article class="first-response">
          <p class="cue-change">${time(r.ms)} · ${r.playback}</p>
          ${r.question ? `<p>${e(r.question)}</p>` : ''}
          <blockquote>“${e(r.observation)}”</blockquote>
          <a href="${path}?response=${r.id}">Replay and review this moment →</a>
        </article>`).join('')}
      </section>`}
    </div>
    <section class="panel">
      ${selected ? review(base, path, selected, scope) : active ? invitation(active, true) : `<h2>Invite one viewer</h2>
        <p>Let them watch without explaining the scene. Ask what they think happened before telling them what you meant.</p>
        <form method="post">
          <p class="meta">The first person to start can access the entire video file${video.captions ? ' and its captions' : ''} for up to 15 minutes. Check that you can share everything in the file. Studio notes stay private.</p>
          <button class="action" name="intent" value="invite">Create single-use link</button>
        </form>`}
    </section>
  </div>${selected ? '<script src="/film-moment.js" defer></script>' : script}`, 'studio');
}

export function firstScreeningPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>First screening · GameBrain</title><link rel="stylesheet" href="/gamebrain.css"></head>
    <body><main class="first-player first-viewer" data-guest="film">
      <header class="row"><span><b>G</b> GameBrain</span><span>Private screening</span></header>
      <section class="first-sheet" data-intro>
        <p class="cue-change">First screening</p>
        <h1>What stays with you?</h1>
        <p>Watch the film, then mark a moment that stood out. You can replay it and share what you understood in your own words.</p>
        <button class="action" data-start>Start screening</button>
        <p class="meta">Keep this tab open. You can leave without sending a note.</p>
      </section>
      <section data-play hidden>
        <p class="cue-check" data-instruction hidden></p>
        <video aria-label="Screening" controls playsinline preload="metadata" class="review-video"></video>
        <div class="row">
          <button class="action" data-mark disabled>Mark this moment</button>
          <button class="quiet" data-return hidden>Replay with lead-in</button>
        </div>
      </section>
      <section class="first-sheet" data-reflect hidden>
        <p data-at class="cue-change" role="status"></p>
        <form>
          <label><span data-question>What did you think happened here?</span>
            <textarea name="observation" rows="3" required maxlength="320"></textarea></label>
          <p class="meta">The creator gets this time, playback settings and note, and can ask a private AI film or marketing team about them. Leave out personal details.</p>
          <button class="action">Share response</button>
        </form>
      </section>
      <button data-leave class="quiet" hidden>Leave without sharing</button>
      <p data-message role="status" tabindex="-1"></p>
      <noscript>Enable JavaScript for this private screening.</noscript>
    </main>${script}</body></html>`;
}
