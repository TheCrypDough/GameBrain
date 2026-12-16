import { randomUUID } from 'node:crypto';
import { invitation } from './first-play-page.mjs';
import { invitationMedia, invitationReactions, invitationSides } from './invitation-responses.mjs';
import { e, layout, projectPath } from './studio-pages.mjs';

export function readerPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>First impressions · GameBrain</title><link rel="stylesheet" href="/gamebrain.css"></head>
    <body><main class="first-player invitation-reader">
      <header class="row"><strong>GameBrain</strong><span>Private invitation</span></header>
      <section class="first-sheet" data-intro>
        <h1>What do you picture?</h1>
        <p>Read a short invitation and jot down what you expect. If there’s a preview, try it next.</p>
        <p>Only the creator and their local review team can read what you choose to send. Leave out names and contact details.</p>
        <button type="button" class="action" data-start>Read invitation</button>
        <p class="meta">One session. You can leave without sending either answer.</p>
      </section>
      <section class="first-sheet" data-before hidden>
        <p class="cue-change">First impression</p><h1 data-title></h1><p class="prose" data-words></p>
        <form><label>What do you expect from this?
          <textarea name="expectation" required maxlength="320" rows="3"></textarea></label>
          <p class="meta">Your first answer stays on this device until you send both notes.</p>
          <button class="action" data-reveal>Continue</button></form>
      </section>
      <section data-preview hidden><div data-player></div>
        <button type="button" class="quiet" data-reflect>Answer questions ↓</button></section>
      <section class="first-sheet" tabindex="-1" data-after hidden>
        <form>
          <fieldset><legend>Did it match your expectation?</legend>
            ${Object.entries(invitationReactions).map(([value, label]) =>
              `<label><input type="radio" name="reaction" required value="${value}">${e(label)}</label>`).join('')}
          </fieldset>
          <label><span data-question>What did you notice?</span>
            <textarea name="observation" required maxlength="320" rows="3"></textarea></label>
          <p class="meta">Your first answer</p><blockquote class="prose" data-expectation></blockquote>
          <label class="reader-consent"><input type="checkbox" required name="consent" value="yes">
            Share both notes privately with the creator and their local review team.</label>
          <button class="action">Send both notes</button>
        </form>
      </section>
      <p role="status" tabindex="-1" data-message></p>
      <button class="quiet" data-leave hidden>Leave without sharing</button>
    </main><script type="module" src="/invitation-reader.js"></script></body></html>`;
}

function side(info, slot, medium, active) {
  const { title, copy } = info.words[slot];
  const fields = `<input type="hidden" name="slot" value="${slot}">`;
  return `<section class="panel" data-reader>
    <p class="eyebrow">${invitationSides[slot]}</p><h2>${e(title)}</h2><p class="prose">${e(copy)}</p>
    ${active ? invitation(active, false, fields) : info.available ? `<form method="post">${fields}
      <input type="hidden" name="medium" value="${medium}">
      <button class="action" name="intent" value="invite">Create private link for ${slot.toUpperCase()}</button></form>` : ''}
  </section>`;
}

function choices(list, slot, selected) {
  return `<fieldset><legend>${invitationSides[slot]} · ${list.length}${list.length === 30 ? '+' : ''}</legend>
    ${list.length ? list.map((note, index) => `<label class="reader-note" id="reader-${e(note.id)}"><input type="radio" required name="${slot}"
      value="${e(note.id)}"${note.id === selected || (!selected && !index) ? ' checked' : ''}>
      <span><small>${invitationMedia[note.medium]} · ${e(note.submitted_at.slice(0, 16).replace('T', ' '))} UTC</small>
      <strong>Expected</strong>${e(note.expectation)}
      <strong>${invitationReactions[note.reaction] || 'Words that stood out'}</strong>${e(note.observation)}</span></label>`).join('')
    : '<p class="muted">Waiting for a reader.</p>'}</fieldset>`;
}

export function readerDesk(project, info, { medium, active, replies, selected, scope, history, review }) {
  const base = projectPath(project.id);
  const path = base + '/marketing/assets/' + info.asset.id;
  const both = replies.a.length && replies.b.length;
  const team = review && review.tasks;
  return layout('Compare first impressions', `<div class="reader-desk first-desk">
    <a class="back" href="${path}/review">← Compare invitations</a>
    <h1>What did they expect?</h1>
    <p class="cue-change">${e(info.item.label)} · ${invitationMedia[medium]}</p>
    ${info.available ? `<p>Send A and B privately to different guests. Each link opens one message${medium === 'words'
      ? '. This version has no in-browser preview, so guests respond to the words alone.'
      : ' and the same ' + invitationMedia[medium].toLowerCase() + '. Guests record an expectation before seeing it.'}
      Links expire after 15 minutes or when you sign out.</p>` :
      '<p>New links and reviews are closed. Your earlier responses remain private.</p>'}
    <div class="reader-columns">${side(info, 'a', medium, active.a)}${side(info, 'b', medium, active.b)}</div>
    <section id="responses">
      <div class="row"><h2>Private responses</h2><a href="${path}/readers#responses">Refresh responses</a></div>
      <p>Compare one response to each message. Two links can reach the same person. A pair can suggest a question to test next.</p>
      <form method="post">
        <div class="reader-columns">${choices(replies.a, 'a', selected.a)}${choices(replies.b, 'b', selected.b)}</div>
        ${both && info.available ? `<p>Marketing, a specialist and the Main Studio Agent can review these two answers with both invitations.
          They have the text only. You decide what to change.</p>
          ${scope ? `<input type="hidden" name="requestId" value="${randomUUID()}">
            <input type="hidden" name="scopeId" value="${e(scope.id)}">
            <button class="action" name="intent" value="ask">${scope.mode === 'yolo' ? 'Run team review' : 'Draft team review'}</button>`
          : `<a href="${base}/missions?agents=1#scope">Connect a local model and allow Plan</a>`}` : ''}
      </form>
    </section>
    ${review ? `<section class="panel" id="team"><h2>Team review</h2>
      <a href="${base}/missions/${review.id}">${review.complete ? 'Open completed review' : 'Continue mission'}</a>
      <p>These handoffs refer to the two replies saved with this mission.</p>
      <div class="row"><a href="#reader-${e(review.invitationReview.a)}">Revisit reply A</a>
        <a href="#reader-${e(review.invitationReview.b)}">Revisit reply B</a></div>
      ${team.map(t => `<h3>${e(t.specialist)}</h3><p>${e(t.answer || 'Waiting for handoff')}</p>`).join('')}
      <a class="quiet" href="${path}/review">Replay the comparison</a></section>` : ''}
    ${history.length ? `<details><summary>Earlier reviews</summary>${history.map((r, i) => `<p><a href="${path}/readers?mission=${r.id}#team">
      Review ${history.length - i} · ${e(r.id.slice(0, 8))}</a></p>`).join('')}</details>` : ''}
    </div><script type="module" src="/first-play.js"></script>`, 'studio');
}
