import { openingCheck, openingScript } from '../opening-check.mjs';
import { trailerPicker } from '../workspace/trailer-use.mjs';
import { promoFormats, promoFraming, promoSizes } from '../promo.mjs';
import { audio, seconds } from './plan.mjs';

const media = item => '/studio/library/assets/' + item.asset_id + '/versions/' + item.version_id;
const preview = item => media(item) + '/preview';
const colors = { citrus: 'Lime', frost: 'Sky', coral: 'Coral' };

function editView({ project, cards, input: { source, extras, voices }, fields: f, base, issue }, e) {
  const line = (name, title, limit, hint = '') => `<label>${title}<input name="${name}" required maxlength="${limit}"
    value="${e(f[name])}" placeholder="${hint}"></label>`;
  const time = (name, label) => `<label>${label}<input name="${name}" min="0" step=".001" value="${e(f[name])}" required
    type="number" inputmode="decimal"></label>`;
  const menu = (name, title, options) => `<label>${title}<select name="${name}">${Object.entries(options).map(([key, label]) =>
    `<option value="${key}"${f[name] === key ? ' selected' : ''}>${e(label)}</option>`).join('')}</select></label>`;
  const select = (name, title, items, empty) => `<label>${title}<select name="${name}"><option value="">${empty}</option>${items.map(item =>
    `<option value="${item.version_id}" data-media="${preview(item)}"${f[name] === item.version_id ? ' selected' : ''}>
      ${e(item.title)} · ${e(item.label)} · ${item.version_id.slice(0,6)}</option>`).join('')}</select></label>`;

  return `<form class="pt-split" action="${base}/new/${source.version_id}" method="post" data-trailer-edit>
    <section class="pt-monitor">
      <h2>Choose a moment <span>${seconds(Math.round(source.duration * 30))} s</span></h2>
      <div class="pt-black"><div data-format="landscape">
        <video controls playsinline preload="metadata" aria-label="Gameplay recording" data-play src="${preview(source)}"></video>
        <div class="pt-graphic" hidden data-card><span></span><strong></strong><small></small></div>
      </div></div>
      <div class="pt-strip" hidden data-strip>
        <button type="button" data-mode="open" aria-pressed="false">Hook<small>1.6 s</small></button>
        <button type="button" data-mode="play" aria-pressed="true">Play<small data-span></small></button>
        <button type="button" data-mode="close" aria-pressed="false">Invite<small>2.2 s</small></button>
      </div>
      <div class="pt-line">${time('start','Start · s')}${time('end','End · s')}</div>
      <div class="pt-mark" data-mark hidden>
        <button class="quiet" type="button" data-set="start">Set start here</button>
        <button class="quiet" type="button" data-set="end">Set end here</button>
        <button class="quiet" type="button" data-range>Play range</button>
      </div>
      <p class="pt-note" data-time aria-live="polite">Use 1–30 seconds. The cards add 3.8 seconds.</p>
      <p class="pt-note">The monitor shows the source and rough title cards. Render for final type, background, cutaway, captions and mix.</p>
    </section>
    <section class="pt-edit">
      <h2>Write the invitation</h2>
      ${trailerPicker(project,cards,e)}
      ${line('hook','Opening hook',54,'What will the player have to do?')}
      ${line('title','Game title',48)}
      <div class="pt-line">${line('action','Closing invitation',32)}${line('brand','Creator credit',40)}</div>
      <div class="pt-size">${menu('format','Screen',promoFormats)}${menu('palette','Accent',colors)}</div>
      ${menu('sound','Backing track',audio)}
      <p class="pt-note">Browser recordings are silent. For game audio, upload a clip that includes sound.</p>
      <details${f.framing === 'fill' ? ' open' : ''}><summary>Framing</summary>
        ${menu('framing','Picture',promoFraming)}
        <label>Crop position · left or top to right or bottom
          <input type="range" min="0" max="100" name="focus" value="${e(f.focus)}"></label>
      </details>
      <details${f.insert ? ' open' : ''}><summary>Cut away to a second shot</summary>
        ${select('insert','Pinned video',extras,'Keep the gameplay')}
        <video data-insert controls muted playsinline hidden preload="metadata" aria-label="Cutaway source"></video>
        <div class="pt-line">${time('at','At gameplay · s')}${time('from','From shot · s')}</div>
        ${time('length','Show for · s')}
        <p class="pt-note">Count from zero at the selected start. Replace 0.2–8 seconds of picture. The shot fills the frame from the center and the original audio timing stays intact.</p>
        ${extras.length ? '' : '<p class="pt-note">Pin a second MP4 or WebM from Library to this project first.</p>'}
      </details>
      <details${f.voice || f.text || issue ? ' open' : ''}><summary>Narration and captions</summary>
        ${select('voice','Pinned voice take',voices,'No voice')}
        <audio data-voice hidden controls aria-label="Voice preview" preload="metadata"></audio>
        <p class="pt-note">A pinned WAV or MP3 starts when play begins. Keep the recording within the selected time. Music or game sound will play more quietly under it.</p>
        <label>Captions<textarea name="text" rows="4" maxlength="24000" placeholder="One line, or timed WebVTT cues">${e(f.text)}</textarea></label>
        <p class="pt-note">One line covers all the gameplay. For timed cues, start at zero when play begins. Leave an empty line between cues.</p>
        <pre>00:00.200 --&gt; 00:00.950
Turn now!</pre>
        <div class="pt-line">${line('language','Language',35)}${menu('burn','Captions',{yes:'Print on picture',no:'Separate track'})}</div>
      </details>
      <button class="action">Review trailer plan</button>
      <p class="pt-note">Saves a private draft. Your recording stays intact.</p>
    </section>
  </form>`;
}

function savedView({ project, take: { plan: t, result, id, digest }, base, canPrint }, e) {
  const path = base + '/' + id;
  const captions = t.captions, total = t.frames + 114;
  const [w,h] = promoSizes[t.format];
  const track = captions ? `<track src="${path}/captions" kind="captions" srclang="${e(captions.language)}"
    label="Trailer captions"${t.burn ? '' : ' default'}>` : '';
  const time = frames => seconds(frames) + ' s';
  const insert = t.insert;
  return `<div class="pt-split">
    <section class="pt-monitor" id="watch">
      <h2>${result ? 'Private trailer' : 'Source recording'} <span>${result ? time(total) : e(t.source.revisionLabel)}</span></h2>
      <video controls playsinline preload="metadata" aria-label="${result ? 'Finished trailer' : 'Source recording'}"
        src="${preview(result || t.source)}">${result ? track : ''}</video>
      ${result ? openingCheck(t.format, t.sound !== 'silent' || Boolean(t.voice)) : ''}
      ${result ? `<div class="pt-mark"><a class="action" href="${media(result)}/download" download>Download MP4</a>
        ${captions ? `<a href="${path}/captions" download="captions.vtt">Captions</a>` : ''}
        <a href="/studio/library/assets/${result.asset_id}#version-${result.version_id}">Library</a></div>
        <p><a href="/studio/projects/${project.id}/marketing/announcement?trailer=${result.version_id}">Preview in announcement →</a></p>
        <p class="pt-note">Check the hook, final mix, subtitles and usage rights before sharing. Opening the announcement leaves the saved draft unchanged.</p>` :
        `<p class="pt-note">Check the source here. The cards, edit and mix appear in the rendered file.</p>`}
    </section>
    <section class="pt-edit">
      <h2>${promoFormats[t.format]}</h2>
      <p class="pt-note">${w} × ${h} · ${total} frames at 30 fps · ${time(total)} · ${colors[t.palette]}</p>
      <ol class="pt-list">
        <li><small>00.000 · Opening</small><strong>${e(t.cards.hook)}</strong>${e(t.title)} · ${e(t.brand)}</li>
        <li><small>01.600 · Play ${time(t.frames)}</small>
          <strong>${time(t.first)} to ${time(t.first + t.frames)} in the recording</strong>
          ${promoFraming[t.framing]}${t.framing === 'fill' ? ' · ' + t.focus + '%' : ''}
          ${insert ? `<p>At ${time(48 + insert.at)} in the trailer, show ${e(insert.title)} · ${e(insert.label)} from ${time(insert.from)} for ${time(insert.length)}. Center crop.</p>
            <video controls playsinline muted preload="metadata" src="${preview(insert)}#t=${seconds(insert.from)},${seconds(insert.from + insert.length)}" aria-label="Cutaway"></video>` : ''}
        </li>
        <li><small>${time(t.frames + 48)} · Finish</small><strong>${e(t.title)}</strong>${e(t.cards.action)} · ${e(t.brand)}</li>
      </ol>
      <p>${audio[t.sound]}${t.voice ? ` · ${e(t.voice.title)} · ${e(t.voice.label)}
        <audio src="${preview(t.voice)}" controls preload="metadata" aria-label="Voice take"></audio>` : ''}</p>
      ${captions ? `<details><summary>${captions.cues.length} caption cues · ${e(captions.language)} · ${t.burn ? 'Printed' : 'Separate'}</summary>
        ${captions.cues.map(c => `<p>${c.start / 1000}–${c.end / 1000} s · ${e(c.text)}</p>`).join('')}</details>` : '<p>No captions</p>'}
      ${result ? '' : canPrint ? `<form method="post" action="${path}/render" data-render>
        <input type="hidden" name="digest" value="${digest}">
        <label class="pt-confirm"><input type="checkbox" name="confirm" value="yes" required>
          I checked these sources and want a private MP4 in Library.</label>
        <button class="action">Render trailer</button><p class="pt-note" role="status"></p>
      </form>` : '<p>Enable FFmpeg on the Studio host to render here.</p>'}
      <div class="pt-mark"><a href="${path}/edit">Edit a copy</a><a href="/studio/projects/${project.id}/canvas?studioWork=trailer.${id}">Ask the trailer team</a></div>
      <p class="pt-note">The four specialists get a draft question about timing. You decide whether to send it.</p>
    </section>
  </div>`;
}

export function playtestTrailer(view, e) {
  const { base, project, take, edit, issue, input, items } = view;
  const source = input?.source ?? take.plan.source;
  return `<div class="pt-desk" data-trailer>
    <a class="back" href="/studio/projects/${project.id}/revisions/${source.revision}/gameplay">← Gameplay footage · ${e(project.title)}</a>
    <h1>${edit ? 'Make a trailer' : 'Playtest trailer'}</h1>
    ${issue ? `<p class="pt-error" role="alert">${e(issue)}</p>` : ''}
    ${edit ? editView(view, e) : savedView(view, e)}
    ${items.length ? `<details class="pt-history"><summary>Saved drafts for this recording · ${items.length}</summary>
      ${items.map(t => `<p><a href="${base}/${t.id}">${e(t.hook)}</a> · ${e(t.format)} · ${t.output ? 'MP4' : 'Plan'} · ${e(t.created.slice(0,16).replace('T',' '))} UTC</p>`).join('')}</details>` : ''}
    ${take?.result && !edit ? openingScript() : ''}
    <script type="module" src="/playtest-trailers/client.js"></script>
  </div>`;
}
