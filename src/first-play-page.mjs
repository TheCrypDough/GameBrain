import { e, layout, projectPath } from './studio-pages.mjs';
import { reactions } from './first-play.mjs';
import { storyEvent } from './story-game.mjs';

const script = '<script type="module" src="/first-play.js"></script>';

export function invitation(active, film = false, fields = '') {
  const person = film ? 'viewer' : 'player';
  const test = film ? 'Screening' : 'Playtest';
  const local = active && active.origin.startsWith('http:');
  return `<h2>${active.invite ? 'Ready for one ' + person : test + ' in progress'}</h2>
        <p class="cue-change">${film ? '' : active.side === 'marker' ? 'Marker · ' : 'Sound · '}<span data-expires="${active.until}" data-id="${active.id}">15 minute link</span></p>
        ${active.invite ? `<label>Private ${film ? 'screening' : 'play'} link<input data-link readonly autocomplete="off" value="${e(active.origin)}/first-${active.choice ? 'choice' : film ? 'screening' : 'play'}#${active.invite}"></label>
          <button type="button" class="action" data-copy>Copy link</button>
          <p role="status" data-copied></p>
          <p>${local ? 'This link works on this computer only. Use a separate guest browser profile.' :
            'Use a separate browser on a device that can reach this private Studio address.'} Keep Studio signed in on your own device.</p>` :
          `<p>The ${person} decides whether to share a response. Give them time to try it on their own.</p>`}
        <form method="post">${fields}<input type="hidden" name="close" value="${active.id}"><button class="quiet">End ${test.toLowerCase()}</button></form>`;
}

export function firstPlayDesk(project, saved, pair, kind, active, replies) {
  const path = projectPath(project.id) + '/comparisons/' + saved.id;
  const moment = storyEvent(kind, pair.event).label;
  const name = saved.baseline_label.replace(/ · Marker$/u, '');
  return layout('First play', `<header class="cue-heading">
    <a class="back" href="${path}">← ${e(project.title)} · ${e(name)}</a>
    <h1>First play</h1>
    <p>After ${e(moment)}, will a new player know what to do? Show one version without explaining the clue.</p>
  </header>
  <div class="detail-grid studio-grid first-desk">
    <section class="panel">
      ${active ? invitation(active) :
        `<h2>Which version will they play?</h2>
        <form method="post" class="first-invite">
          <label><input type="radio" name="side" value="marker" required checked>
            <span><strong>Marker · ${e(pair.visual.anchor.replace('-', ' '))}</strong><br>${e(pair.visual.label)}</span></label>
          <label><input type="radio" name="side" value="sound" required>
            <span><strong>Sound · ${e(pair.soundName)}</strong><br>${e(pair.audio.label)}</span></label>
          <p>The first person to start can access this entire game build and its media for up to 15 minutes. Share only material they may see. Your notes, verdict and Studio tools stay private.</p>
          <button class="action">Create single-use link</button>
        </form>`}
      <p class="meta">Try the other version with someone new. Replaying a familiar scene can make a hint seem clearer than it is.</p>
    </section>
    <section class="panel" id="responses">
      <div class="row"><h2>Player responses</h2><a href="${path}/first-play#responses">Refresh</a></div>
      ${replies.length ? `<p><a href="${path}/impressions">Compare first impressions →</a></p>` : ''}
      ${replies.length ? `<p>Compare what players said with the moves the game reported.${replies.length === 30 ? ' Showing the latest 30 responses.' : ''}</p>` :
        '<p>No responses yet. A player can leave without sending a note.</p>'}
      ${replies.map(r => `<article class="first-response">
        <p class="cue-change">${r.cue} · ${e(r.exit)}</p>
        <h3>${e(r.reaction)}</h3>${r.question ? `<p>${e(r.question)}</p>` : ''}<p>“${e(r.observation)}”</p>
        <p class="meta">${r.move ? 'Game reported · ' + e(r.move) : 'No move shared'}</p>
        <p class="cue-check">${e(r.check)}</p>
        ${saved.verdict ? `<a href="${path}?response=${r.id}#team-review">Review this note with the team →</a>` :
          `<a href="${path}#comparison-verdict">Record your own verdict before asking the team →</a>`}
      </article>`).join('')}
    </section>
  </div>${script}`, 'studio');
}

export function firstPlayPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>First play · GameBrain</title><link rel="stylesheet" href="/gamebrain.css"></head>
    <body><main class="first-player" data-guest>
      <header class="row"><span><b>G</b> GameBrain</span><span>Private playtest</span></header>
      <section class="first-sheet" data-intro>
        <p class="cue-change">First play</p>
        <h1>Go with your instincts.</h1>
        <p>Play as you normally would. The creator wants to learn what feels clear and where you get stuck.</p>
        <p>Choose <strong>Finish playing</strong> when you’re ready. You can review your note, the scene exit and an optional first move before sharing.</p>
        <button class="action" data-start>Start playtest</button>
        <p class="meta">One session. Keep this tab open. You can leave without sending feedback.</p>
      </section>
      <section data-play hidden>
        <p class="cue-check" data-instruction hidden></p>
        <div data-player></div>
        <div class="row"><button class="action" data-finish>Finish playing</button></div>
      </section>
      <section class="first-sheet" data-reflect hidden>
        <p class="cue-change">Your experience</p>
        <h1>What did you try?</h1>
        <form>
          <fieldset><legend>How did the next step feel?</legend>
            ${Object.entries(reactions).map(([value, label]) => `<label><input type="radio" name="reaction" value="${value}" required>${e(label)}</label>`).join('')}
          </fieldset>
          <label><span data-question>What helped or got in the way?</span><textarea name="observation" rows="3" maxlength="320" required placeholder="I looked for…"></textarea></label>
          <p class="meta" data-exit></p>
          <label class="first-move" hidden><input type="checkbox" autocomplete="off" data-include><span></span></label>
          <p class="meta">Your response goes to the creator, who can include it in a private AI team review. Leave out personal details.</p>
          <button class="action">Share response</button>
        </form>
      </section>
      <button data-leave class="quiet" hidden>Leave without sharing</button>
      <p data-message role="status" tabindex="-1"></p>
      <noscript>Enable JavaScript for this private game.</noscript>
    </main>${script}</body></html>`;
}
