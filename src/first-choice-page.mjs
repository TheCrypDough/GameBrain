import { e, layout, projectPath } from './studio-pages.mjs';
import { invitation } from './first-play-page.mjs';
import { reactions } from './first-play.mjs';

const script = '<script type="module" src="/first-play.js"></script>';

export function firstChoiceDesk(project, original, active, responses, comparison) {
  const revision = projectPath(project.id) + '/revisions/' + original.revisionId;
  const path = revision + '/first-choice' + (comparison ? '?comparison=' + e(comparison.id) : '');
  const report = reply => {
    const ref = reply.outcome;
    const action = ref && (ref.trigger === 'wait' ? 'Waited' : 'Chose “' + ref.action + '”');
    const destination = reply.brief_id ? '?note=' + reply.brief_id : '?response=' + reply.id;
    return `<article class="first-response">
      <p class="meta">${e(reply.submitted_at.slice(0, 16).replace('T', ' '))} UTC · ${reactions[reply.reaction]}</p>
      <blockquote>“${e(reply.observation)}”</blockquote>
      ${ref ? `<p class="cue-change">${e(ref.from)} → ${e(action)} → ${e(ref.to)}</p>
        <a href="${revision}/outcomes${destination}">${reply.brief_id ? 'Reopen your direction' : 'Review this choice'} →</a>` :
        `<p>No path shared. Replay the opening before deciding which scene to change.</p>
        <a href="${revision}/play">Play this revision</a>`}
    </article>`;
  };
  return layout('First viewer', `<header class="cue-heading film-heading">
    ${comparison ? `<a href="${projectPath(project.id)}/comparisons/${e(comparison.id)}">← Return to comparison</a>` :
      `<a href="${revision}/play">← Back to the film</a>`}
    <h1>First viewer</h1><p>${e(project.title)} · ${e(original.label)} · Private playable film</p>
  </header>
  <div class="detail-grid studio-grid first-desk film-desk${responses.length && !active ? ' film-replies' : ''}">
    <section class="panel" id="responses">
      <div class="row"><h2>Viewer responses</h2><a href="${path}#responses">Refresh</a></div>
      ${responses.length ? responses.map(report).join('') : '<p>No responses yet. Viewers can leave without sharing.</p>'}
      ${responses.length === 30 ? '<p>Showing the latest 30 responses.</p>' : ''}
    </section>
    <section class="panel">
      ${active ? invitation(active, true) : `<h2>Invite one viewer</h2>
        <p>Let them discover the choice on their own. Afterwards, compare what they expected with the ending they reached.</p>
        <form method="post">
          <p>The first person to start gets access to this whole revision for up to 15 minutes, including every ending, audio and captions. Check the film before sharing privately.</p>
          <button name="intent" value="invite" class="action">Create single-use link</button>
        </form>`}
    </section>
  </div>${script}`, 'studio');
}

export function firstChoiceGuest() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Playable screening · GameBrain</title><link rel="stylesheet" href="/gamebrain.css"></head>
    <body><main class="first-player" data-guest="choice">
      <header class="row"><span><b>G</b> GameBrain</span><span>Private screening</span></header>
      <section class="first-sheet" data-intro>
        <p class="cue-change">Playable film</p><h1>See where it takes you.</h1>
        <p>Play the film your way. When you’re ready, choose <strong>Finish viewing</strong> to tell the creator what surprised you.</p>
        <button class="action" data-start>Start screening</button>
        <p class="meta">Keep this tab open. Choices stay in this tab unless you share one. You can leave without sending feedback.</p>
      </section>
      <section data-play hidden>
        <div data-player></div>
        <div class="row"><button class="action" data-finish>Finish viewing</button></div>
      </section>
      <section class="first-sheet" data-reflect hidden>
        <p class="cue-change">Your experience</p><h1>What did you expect?</h1>
        <form>
          <fieldset><legend>When it was time to decide…</legend>
            ${Object.entries(reactions).map(([value, label]) => `<label><input type="radio" name="reaction" value="${value}" required>${e(label)}</label>`).join('')}
          </fieldset>
          <label>What happened next?<textarea name="observation" rows="3" maxlength="320" required placeholder="I expected…"></textarea></label>
          <fieldset data-routes hidden><legend>Include one path?</legend>
            <label><input type="radio" name="route" value="" checked>Share my note without a path</label>
          </fieldset>
          <p data-exit class="meta"></p>
          <p class="meta">Private to the creator. Please leave out personal details.</p>
          <button class="action">Share response</button>
        </form>
      </section>
      <button data-leave class="quiet" hidden>Leave without sharing</button>
      <p data-message role="status" tabindex="-1"></p>
      <noscript>Enable JavaScript for this screening.</noscript>
    </main>${script}</body></html>`;
}
