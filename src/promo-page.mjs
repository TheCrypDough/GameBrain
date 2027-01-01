import { openingCheck, openingScript } from './opening-check.mjs';
import { randomUUID } from 'node:crypto';
import { promoFormats } from './promo.mjs';
import { captionTrack, e, layout, projectPath } from './studio-pages.mjs';

import { trailerPicker } from './workspace/trailer-use.mjs';

export function promoPage({ project, cards, cutId, render, scope, ready, producer, exports, canPin }) {
  const base = projectPath(project.id), cut = `${base}/content/cuts/${cutId}`;
  const path = `${cut}/trailers/${render.id}`;
  const media = id => `${base}/content/renders/${id}`;
  const duration = Math.round(render.durationSeconds * 1000) / 1000;
  const invitation = project.media === 'game' ? 'Play the game' : 'Watch the film';
  const title = e(project.title.slice(0, 48));
  return layout('Trailers and Shorts', `
    <div class="hero edit-hero"><a class="back" href="${cut}">← ${e(render.title)}</a>
      <h1>Trailers and Shorts</h1>
      <p>Choose a moment from the finished cut. Both cards, the picture and the soundtrack travel together.</p>
      ${exports.length ? `<a class="quiet" href="#exports">Review private exports (${exports.length})</a>` : ''}</div>
    <div class="promo-editor">
      <section class="promo-player" aria-label="Source and framing">
        <div class="promo-monitor" data-mode="picture" data-shape="landscape" data-color="citrus">
          <canvas width="180" height="180" aria-hidden="true"></canvas>
          <video playsinline preload="metadata" controls aria-label="Source render" src="${media(render.id)}/preview">
            ${captionTrack(render.captions, media(render.id) + '/captions')}</video>
          <div class="promo-card" hidden><span class="promo-brand"></span><strong></strong><span class="promo-sub"></span></div>
        </div>
        ${ready ? `<div class="row promo-modes" hidden>
          <button class="quiet" data-view="open">Opening</button><button class="quiet" data-view="picture">Picture</button>
          <button class="quiet" data-view="close">Closing</button>
          <button class="quiet" id="swap-shape">See widescreen</button></div>
          <p class="muted">Framing guide · ${duration} s source. Check the final typography, blur and timing in the rendered MP4.</p>` : ''}
        <a href="${base}/missions/${e(render.mission_id)}">Source mission</a>
      </section>
      ${ready ? `<form id="promo-form" class="panel" action="${path}" method="post">
        <input type="hidden" name="requestId" value="${randomUUID()}">
        <input type="hidden" name="scopeId" value="${e(scope.id)}">
        <input type="hidden" name="sha256" value="${e(render.preview.sha256)}">
        <h2>Choose the excerpt</h2>
        <div class="promo-fields">
          <label>Start (s)<input type="number" required name="start" min="0" max="${duration}" step="0.001" value="0"></label>
          <label>End (s)<input type="number" required name="end" min="0.5" max="${duration}" step="0.001" value="${Math.min(30, duration)}"></label>
        </div>
        <div class="row promo-trims" hidden><button class="quiet" type="button" data-mark="start">Set start here</button>
          <button class="quiet" type="button" data-mark="end">Set end here</button>
          <button class="quiet" type="button" id="play-excerpt">Play excerpt</button></div>
        <p class="muted" id="length">Select 0.5–180 seconds. Cards add 3.8 seconds.</p>
        <label>Output<select name="format"><option value="pair">Vertical + widescreen</option>
          ${Object.entries(promoFormats).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></label>
        <label>Framing<select name="framing"><option value="fit">Whole frame with blurred background</option>
          <option value="fill">Crop to fill</option></select></label>
        <label id="position">Crop position · left or top to right or bottom<input name="focus" type="range" min="0" max="100" step="1" value="50"></label>
        ${render.captions ? `<label class="print-captions"><input type="checkbox" name="burn" value="yes"> Print captions into the picture</label>
          <p class="muted">The excerpt also gets a separate WebVTT if it includes captioned lines.</p>` :
          '<p class="muted">This render has no captions. Save a captioned cut to include timed text.</p>'}
        <h2>Title cards</h2>
        ${trailerPicker(project,cards,e)}
        <label>Project title<input name="title" maxlength="48" value="${title}" required></label>
        <div class="promo-fields">
          <label>Creator credit<input name="brand" maxlength="40" value="${e(project.creator.slice(0, 40))}" required></label>
          <label>Accent<select name="palette"><option value="citrus">Citrus</option><option value="coral">Coral</option><option value="frost">Frost</option></select></label>
        </div>
        <label>Card writer<select name="copy"><option value="manual">Write my own lines</option>
          ${producer ? '<option value="producer">Trailer and Shorts Producer</option>' : ''}</select></label>
        <div id="own-cards">
          <label>Opening hook<input name="hook" maxlength="54" placeholder="I had the keys. Who was driving?"></label>
          <label>Closing invitation<input name="action" maxlength="32" value="${invitation}"></label>
        </div>
        ${producer ? `<label id="producer-direction">Producer direction<textarea name="direction" rows="3" maxlength="1000"
          placeholder="Tease the mystery behind the last taxi. Invite viewers to watch the short."></textarea>
          <span class="muted">The Producer gets the selected dialogue and project context. Review the resulting lines before sharing.</span></label>` :
          `<p class="muted">To delegate the cards, enable a local model and allow Plan for <a href="${base}/missions?agents=1#scope">Local specialist conversations</a>.</p>`}
        <div class="row promo-check" hidden><button type="button" class="quiet" data-view="open">Check opening</button>
          <button type="button" class="quiet" data-view="close">Check closing</button></div>
        <button class="action">${scope.mode === 'yolo' ? 'Render private exports · YOLO' : 'Draft trailer mission'}</button>
      </form>` : `<section class="panel"><h2>Enable trailer rendering</h2>
        <p>Configure the local FFmpeg worker with drawtext and a system font. You can set <code>GAMEBRAIN_COMPARISON_FONT</code> to a local font file.</p>
        <p><a href="${base}/missions?agents=1#scope">Allow Render for the local FFmpeg worker</a>.</p></section>`}
    </div>
    ${exports.length ? `<section id="exports" class="feedback"><h2>Private exports</h2>
      <p>Download a file or take one to Marketing. Pinning opens an announcement draft. Publication requires a separate action.</p>
      <div class="promo-exports">${exports.map(({ id, width, height, promo, format, durationSeconds, mission_id, preview, captions }) => `
        <article class="panel" id="promo-${id}">
          <h3>${promoFormats[format]}</h3>
          <p class="muted">${width} × ${height} · ${durationSeconds.toFixed(2)} s · ${e(promo.palette)}</p>
          <video class="review-video" aria-label="${e(promo.title)} ${format}" src="${media(id)}/preview" playsinline controls preload="metadata">
            ${captionTrack(captions, media(id) + '/captions')}</video>
          ${openingCheck(format)}
          <p><strong>${e(promo.cards.hook)}</strong></p><p>${e(promo.title)} · ${e(promo.cards.action)}</p>
          <div class="row"><a class="quiet" href="${media(id)}/preview" download="GameBrain-${format}.mp4">Download MP4</a>
            ${captions ? `<a href="${media(id)}/captions" download="GameBrain-${format}.vtt">Save captions</a>` : ''}
            <a href="${base}/missions/${mission_id}">Mission</a>
            ${ready ? `<button class="quiet" hidden type="button" data-revise="${e(JSON.stringify({
              start: promo.startMs / 1000, end: promo.endMs / 1000, format: promo.formats.length === 2 ? 'pair' : format,
              title: promo.title, brand: promo.brand, palette: promo.palette, framing: promo.framing, focus: promo.focus,
              burn: promo.burn, copy: 'manual', hook: promo.cards.hook, action: promo.cards.action
            }))}">Revise these cards and settings</button>` : ''}</div>
          ${canPin ? `<form method="post" action="${cut}/trailer">
            <input type="hidden" name="renderId" value="${id}"><input type="hidden" name="sha256" value="${e(preview.sha256)}">
            <button class="action">Pin and preview in Marketing</button></form>` : ''}
        </article>`).join('')}</div></section>` : ''}
    ${exports.length ? openingScript() : ''}
    ${ready ? '<script type="module" src="/promo-preview.js"></script>' : ''}`, 'studio');
}
