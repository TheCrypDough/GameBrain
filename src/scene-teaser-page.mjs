import { openingCheck, openingScript } from './opening-check.mjs';
import { randomUUID } from 'node:crypto';
import { canRenderCut } from './film-runner.mjs';
import { marketingChannels } from './marketing-store.mjs';
import { teaserFormats } from './playable-film-teaser.mjs';
import { promoFraming } from './promo.mjs';
import { comparePicker } from './teaser-comparison-page.mjs';
import { momentPath } from './scene-teaser.mjs';
import { canConsultSpecialists } from './specialist-roster.mjs';
import { campaignForm, e, launchForm, layout } from './studio-pages.mjs';

function pitch({ base, revisionId, scope, campaign, writers }, path, id) {
  const { brief, latest } = campaign;
  const saved = latest.get(id);
  const selection = `<input type="hidden" name="revisionId" value="${revisionId}">
    <input type="hidden" name="teaserId" value="${id}">`;
  const edit = campaignForm(path, brief, selection);
  const briefPanel = brief ? `<details><summary>Project campaign brief · v${brief.version}</summary>${edit}</details>`
    : `<h3>Who should see it?</h3><p>Save a project brief for the launch team. Include only information that the writers can use.</p>${edit}`;
  const mission = !brief ? '' : !writers ? '<p>Configure a local text model to invite the writers.</p>'
    : !canConsultSpecialists(scope) ? `<a href="${base}/missions?agents=1#scope">Allow Plan for Local specialist conversations</a>`
    : launchForm(path, brief, scope, selection,
      `<label>One sentence the writers can share<textarea name="publicDetail" rows="2" maxlength="360" required></textarea></label>
       <p class="muted">Describe something visible or audible and leave the ending open. The team gets your sentence and campaign brief. It cannot see the footage or read your crew discussion.</p>`);
  const review = saved ? `<a href="${base}/missions/${saved.id}">Latest launch mission · brief v${saved.version}</a>
    <p class="prose">${e(saved.detail)}</p>
    ${saved.copy.length ? saved.copy.map(({ asset, channel, copy, approved_at }) => `<details>
      <summary>${e(marketingChannels[channel])} · ${approved_at ? 'Approved' : 'Draft'}</summary>
      <p class="prose">${e(copy)}</p><a href="${base}/marketing?revision=${revisionId}#asset-${asset}">Review in Marketing</a>
    </details>`).join('') : '<p>Open the mission to check the handoffs. Finished channel drafts appear here.</p>'}` : '';
  return `<div><h3>Pitch this teaser</h3>${review}
    ${saved ? `<details><summary>Prepare another pitch</summary>${briefPanel}${mission}</details>` : briefPanel + mission}
    <p><a href="${base}/marketing?revision=${revisionId}">Write or review copy in Marketing</a></p></div>`;
}

export function sceneTeaserPage(data) {
  const { base, revisionId, label, source, moments, token, scope, configured, canPin, renders } = data;
  const { proposal } = data;
  const link = key => momentPath(base, revisionId, key);
  const path = link(source.moment);
  const film = source.moment === 'cut';
  const tip = film ? 'Cut just before the answer. Does the sound leave you expecting something?'
    : source.moment.startsWith('event-') ? 'Show the signal that invites the next move. Leave the result for the player.'
      : 'Try ending on the question. Save the consequences for the person playing.';
  const edit = !configured ? '<p>Enable the local FFmpeg worker to render a teaser.</p>'
    : !canRenderCut(scope) ? `<p><a href="${base}/missions?agents=1#scope">Allow Render for the local FFmpeg worker</a></p>`
      : `<form method="post" action="${path}${proposal ? '?review=' + proposal.reviewId : ''}" data-trim>
        <input type="hidden" name="scopeId" value="${e(scope.id)}">
        <input type="hidden" name="requestId" value="${randomUUID()}">
        <input type="hidden" name="source" value="${token}">
        <div class="teaser-times">${['Start', 'End'].map(name => `<div>
          <label>${name} (seconds)<input type="number" name="${name.toLowerCase()}" min="0" step="0.001" value="${proposal ? proposal[name.toLowerCase() + 'Ms'] / 1000 : name === 'Start' ? 0 : ''}" required></label>
          <button type="button" class="quiet" data-mark="${name.toLowerCase()}" hidden>Set ${name.toLowerCase()} here</button></div>`).join('')}</div>
        <div class="row"><button type="button" class="quiet" data-replay hidden>Play selection</button>
          <span role="status">Choose 0.1 to 30 seconds.</span></div>
        <label>Teaser title<input name="title" value="${e(proposal?.title ?? '')}" placeholder="Choose a name for the press kit" maxlength="100" required></label>
        <label>Format<select name="format">${Object.entries(teaserFormats).map(([id, name]) => `<option value="${id}"${proposal?.format === id ? ' selected' : ''}>${name}</option>`).join('')}</select></label>
        <label>Framing<select name="framing">${Object.entries(promoFraming).map(([id, name]) => `<option value="${id}"${proposal?.framing === id ? ' selected' : ''}>${name}</option>`).join('')}</select></label>
        <label data-focus>Crop position<input type="range" name="focus" value="${proposal?.focus ?? 50}" min="0" max="100"></label>
        <button class="action">${scope.mode === 'yolo' ? 'Render private teaser' : 'Draft teaser mission'}</button>
      </form>`;
  return layout('Teaser room', `<div class="teaser-room">
    <div class="row"><a href="${base}/canvas?revision=${revisionId}&amp;view=${film ? 'preview' : 'web'}">← Canvas</a>
      <span class="eyebrow">Private · ${e(label)} · ${revisionId.slice(0, 8)}</span>
      ${renders.length ? '<a href="#teasers">Review teasers ↓</a>' : ''}</div>
    <h1>Teaser room</h1>
    ${moments.size > 1 ? `<nav aria-label="Saved scenes" class="row">${[...moments.values()].map(item =>
      `<a class="quiet" href="${link(item.moment)}"${source.moment === item.moment ? ' aria-current="page"' : ''}>${e(item.scene)}</a>`).join('')}</nav>` : ''}
    <div class="detail-grid feedback teaser-editor">
      <section><div class="promo-monitor" data-mode="picture"><canvas width="160" height="160" aria-hidden="true"></canvas>
        <video aria-label="Source scene" controls playsinline preload="metadata" src="${path}/media"></video></div>
        <div class="row"><h2>${e(source.scene)}</h2><span data-time></span></div></section>
      <section class="panel"><h2>${proposal ? 'Try the proposed trim' : 'Choose the moment'}</h2>
        ${proposal ? `<p>${e(proposal.test)} Both original clips stay saved.</p>
          <a href="${proposal.returnPath}">Back to the team’s review</a>` : ''}${edit}
        <details><summary>What makes a good teaser?</summary><p>${tip}</p>
        <p class="muted">Check the framing before you render. The clip includes sound. Separate captions and interactive controls stay in the original.</p></details></section>
    </div>
    ${renders.length ? `<section id="teasers" class="feedback"><h2>Private teasers</h2>${comparePicker(path, renders, data.history)}${renders.map(render => {
      const { id, playableTeaser: plan } = render;
      const asset = path + '/' + id;
      const src = base + '/content/renders/' + id + '/preview';
      const mark = data.mark?.render_id === id && data.mark;
      return `<article class="detail-grid panel feedback" id="teaser-${id}">
        <div><h3>${e(render.title)}</h3><p>${plan.startMs / 1000}–${plan.endMs / 1000} s · ${e(teaserFormats[render.format])}</p>
        <video class="review-video" controls playsinline preload="metadata"${mark.muted ? ' muted' : ''} src="${src}${mark ? '#t=' + mark.ms / 1000 : ''}"></video>
        ${openingCheck(render.format)}
        ${mark ? `<p>Viewer at ${(mark.ms / 1000).toFixed(3)} s · ${mark.muted ? 'Muted' : 'Sound on'}</p>
          <p>“${e(mark.observation)}”</p>` : ''}
        <div class="row"><a href="${src}" download="scene-teaser.mp4">Download MP4</a>
          <a href="${base}/missions/${render.mission_id}">Render mission</a></div>
        <p><a class="action" href="${asset}/kit">Review one teaser kit</a></p>
        ${canPin ? `<form action="${asset}/press" method="post"><button class="quiet">Add press draft</button>
          <small>Pin this MP4 in your Library. The press kit includes the teaser title and revision name after approval.</small></form>` : ''}</div>
        ${pitch(data, asset, id)}
      </article>`;
    }).join('')}</section>` : ''}
    ${renders.length ? openingScript() : ''}
    <script type="module" src="/scene-teaser.js"></script></div>`, 'studio');
}
