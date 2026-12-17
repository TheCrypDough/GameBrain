import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { readChunks } from './studio-files.mjs';
import { StudioError } from './studio-fields.mjs';
import { measureEarshotCue } from './earshot-runner.mjs';
import { cueTime } from './stage-sound.mjs';
import { captionTrack, e, layout, projectPath } from './studio-pages.mjs';

export const listeningStyle = await readFile(new URL('./listening-room.css', import.meta.url), 'utf8');
const controls = (await readFile(new URL('./listening-room.js', import.meta.url), 'utf8')).replaceAll('\r\n', '\n');

// This export contains only the verified rehearsal recordings and their
// cue times. No project graph, local URLs, agent text or viewer telemetry.
export async function verifiedRecording(media, reviewMedia, type = 'video/mp4') {
  return reviewMedia.withVerified(media, async (handle, info) => {
    const limit = type === 'video/mp4' ? 16 : type === 'audio/mpeg' ? 8 : type === 'audio/wav' ? 4 : 0;
    if (!limit || info.size > limit * 1024 * 1024 || media.type !== type) {
      throw new StudioError('This scene is too large or unavailable for an offline sound comparison.', 409);
    }
    const chunks = [];
    for await (const bytes of readChunks(handle, 0, info.size - 1)) chunks.push(bytes);
    const data = Buffer.concat(chunks);
    if (data.length !== media.size || createHash('sha256').update(data).digest('hex') !== media.sha256) {
      throw new StudioError('The scene changed. Open the comparison again.', 409);
    }
    if (type === 'audio/wav') {
      try { measureEarshotCue(data); }
      catch { throw new StudioError('This recording does not match the Earshot WAV format.', 409); }
    }
    return data.toString('base64');
  });
}

const secondsText = (seconds, rate) => {
  const wholeFrame = Math.abs(seconds * rate - Math.round(seconds * rate)) < 1e-7;
  return seconds.toFixed(wholeFrame || Math.round(seconds * 1000) % 10 === 0 ? 2 : 3);
};
const names = 'ABC';

export function listeningRoom({ clips, seconds, rate, frames, format, question, noteForm, lesson, actions = '', discussion }) {
  const group = clips.length === 3 ? 'Play A, B and C' : 'Play A then B';
  const label = clips.length === 3 ? 'three versions' : 'both versions';
  const first = Math.min(...clips.map(c => c.start));
  const last = Math.max(...clips.map(c => c.start));
  const together = last - first <= 6;
  return `<div class="listening" data-listening data-seconds="${e(seconds)}" data-frames="${e(frames)}" data-rate="${e(rate)}">
    <section aria-label="Playback">
      ${clips.map(({ src, captions }, i) => `<video controls playsinline preload="${i === 0 ? 'auto' : 'metadata'}" data-recording
        ${format === 'portrait' ? 'data-portrait' : ''} ${i ? 'hidden' : ''} aria-label="Take ${names[i]}" src="${e(src)}">${captions ?? ''}</video>`).join('')}
      <div class="take-line"><span data-status role="status">Take A · Ready</span>
        <span data-time>0.00 s · Frame 0</span></div>
      <div class="take-buttons" role="group" aria-label="Replay">
        ${clips.map((_, i) => `<button type="button" data-play aria-pressed="${!i}">Play ${names[i]}</button>`).join('')}
        <button type="button" data-both>${group}</button>
      </div>
      <button type="button" data-switch>Switch to B here</button>
    </section>
    <section aria-label="Listening notes" class="listening-notes">
      ${discussion ? '' : `<h2 data-question>${e(question)}</h2>
      <p class="listen-help">Watch ${label} with sound. Jot down your first impression before revealing the timing.</p>`}
      ${noteForm ?? `<div class="listen-note">
        <label>Which works better?<select name="favorite"><option>No preference</option>
          ${clips.map((_, i) => `<option>Take ${names[i]}</option>`).join('')}</select></label>
        <label>What did you notice?<textarea rows="3" name="observation" maxlength="1000" dir="auto"></textarea></label>
        <button type="button" data-save-note>Download my note</button>
        <p class="listen-help" data-note-status role="status">Download before closing the page to keep your note.</p>
      </div>`}
      <details><summary>Reveal the change</summary>
        <p>The picture stays the same. Listen for the sound that moves.</p>
        ${clips.map(({ start }, i) => {
          const x = 6 + 388 * start / seconds;
          return `<div class="cue-position">
            <span>${names[i]} starts at ${secondsText(start, rate)} s · Frame ${Math.floor(start * rate + 0.00001)}</span>
            <svg aria-hidden="true" viewBox="0 0 400 16" preserveAspectRatio="none">
              <path d="M0 8H400" stroke="currentColor"/><path d="M${x} 0v16" stroke="currentColor" stroke-width="4"/>
            </svg>
            <button type="button" data-near="${i}" data-at="${Math.max(0, (together ? first : start) - 1)}">Replay near cue ${names[i]}</button>
          </div>`;
        }).join('')}
        <p>${e(lesson ?? 'Try watching on mute. Does the picture still give you the same sense of time?')}</p>
        <p class="listen-help">${frames} frames at ${rate} fps · The first frame is 0.</p>
      </details>
    </section>
    ${actions}
  </div>`;
}

// Only trusted, fixed exercise copy may customize the standalone player.
// Never pass a project title, user question, caption or crew note to it.
export async function offlineListening(recordings, reviewMedia, { seconds, rate, frames, format, exercise } = {}) {
  if (![2, 3].includes(recordings.length) || !Number.isFinite(seconds) || seconds <= 0 ||
      ![24, 30].includes(rate) || !Number.isSafeInteger(frames) || frames < 1) {
    throw new StudioError('Check the recordings and frame rate before exporting.', 409);
  }
  const clips = [];
  for (const { start, preview } of recordings) {
    if (!Number.isFinite(start) || start < 0 || start >= seconds) throw new StudioError('Check the cue times.', 409);
    clips.push({ start, src: 'data:video/mp4;base64,' + await verifiedRecording(preview, reviewMedia) });
  }
  const hash = createHash('sha256').update(controls).digest('base64');
  const title = exercise?.title ?? 'Listen to the cut';
  const question = exercise?.question ?? 'When does the wait feel longer?';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; media-src data:; base-uri 'none'; form-action 'none'">
    <title>${e(title)} · GameBrain</title>
    <style>
    :root{color-scheme:dark;--canvas:#141514;--panel:#1c1e1b;--ink:#f5f1e7;--muted:#bbb9ae;--rule:#3a3c34;--accent:#f3bf67;--mono:Consolas,monospace}
    *{box-sizing:border-box}body{background:var(--canvas);color:var(--ink);font:1rem/1.5 system-ui,sans-serif;margin:0}
    main{max-width:78rem;padding:clamp(1rem,3vw,2.5rem);margin:auto}
    header{display:flex;align-items:center;flex-wrap:wrap;gap:.75rem;color:var(--muted);font-size:.9rem}
    header b{color:var(--ink);display:flex;align-items:center;gap:.625rem}
    header b::before{content:'G';font:1rem var(--mono);border:1px solid var(--accent);color:var(--accent);padding:.3rem .45rem}
    h1{font-size:clamp(2rem,4.25vw,3.5rem);letter-spacing:-.045em;line-height:1.1;margin:.55em 0}
    ${listeningStyle}</style></head>
    <body><main><header><b>GameBrain</b><span>Listening room · Offline</span></header>
    <h1>${e(title)}</h1>
    ${listeningRoom({ clips, seconds, rate, frames, format, question, lesson: exercise?.lesson })}
    </main><script>${controls}</script></body></html>`;
}

export async function soundComparison(original, revised, reviewMedia, third) {
  const takes = [original, revised, third].filter(Boolean);
  const seconds = original.shots[original.index].seconds;
  return offlineListening(takes.map(source => ({ start: cueTime(source.shots[source.index]), preview: source.preview })),
    reviewMedia, { seconds, rate: 24, frames: seconds * 24 });
}

function handoffs(base, discussion) {
  if (!discussion) return '';
  const { replies, id, note, review, selected, failed } = discussion;
  const link = `<a href="${base}/missions/${e(id)}">Open review mission</a>`;
  return `<section class="listening-team">
    ${selected ? `<h2>Editorial Lead’s pick</h2>
      <p><strong>${e(selected.name)}</strong> · ${e(selected.text)}</p>
      <button type="button" data-check="${e(selected.check.mode)}" data-start="${e(selected.check.take)}"
        data-mark="${review.position}">Try the lead’s check</button>` :
      `<h2>In the screening room</h2><p>${failed ? 'The review stopped. Open the mission to check the last reply.' :
        discussion.state === 'draft' ? 'Review the mission before the team starts.' : 'Open the mission to follow the review.'}</p>`}
    <button type="button" data-resume="${e(review.take)}" data-mark="${review.position}">Return to my mark · ${e(review.take)} at ${(review.position / 1000).toFixed(3)} s</button>
    <p><strong>Your note</strong> · ${review.favorite === 'undecided' ? 'No preference' : 'You preferred ' + e(review.favorite)}</p>
    <p dir="auto">${e(note)}</p>
    <details><summary>Sound and editing handoffs</summary>
      ${replies.slice(0, 2).map(reply => `<p><strong>${e(reply.name)}</strong></p><p>${e(reply.text ?? 'Waiting for a reply.')}</p>`).join('')}
    </details>${link}</section>`;
}

export function cutListeningPage(project, cutId, pair, discussion, scope) {
  const { a, b, active, trial, cue } = pair;
  const base = projectPath(project.id);
  const cut = base + '/content/cuts/' + cutId;
  const path = cut + '/listen';
  const shared = `<input type="hidden" name="candidateId" value="${e(b.id)}">
    <input type="hidden" name="sha256" value="${e(b.preview.sha256)}">`;
  const other = active === 'B' ? 'A' : 'B';
  const actions = `<section class="listen-actions" aria-label="Timeline and download">
    ${active ? `<form method="post" action="${path}">${shared}
      <input type="hidden" name="intent" value="apply"><input type="hidden" name="active" value="${active}">
      <input type="hidden" name="take" value="${other}">
      <p>Timeline uses ${active}. Change only the start of “${e(cue.title)}”. You can switch back here.
        <a href="${cut}#render-copy">Render the cut</a> to use your change in a finished movie.</p>
      <button>Use ${other} in timeline</button>
    </form>` : `<p>The timeline has other edits. Keep these takes for review or render a new comparison.</p>`}
    ${[a, b].every(r => r.preview.size <= 16 * 1024 * 1024) ?
      `<a href="${path}?render=${e(b.id)}&amp;offline=1" download>Download offline A/B comparison</a>
      <p class="listen-help">Includes both movies with sound. Your notes, crew replies and separate caption files stay in Studio.</p>` : ''}
    </section>`;
  const playback = [a, b].map((render, i) => {
    const media = base + '/content/renders/' + render.id;
    return { src: media + '/preview', captions: captionTrack(render.captions, media + '/captions'),
      start: (i ? trial.to : trial.from) / 1000 };
  });
  const noteForm = handoffs(base, discussion) + (scope
    ? `<form method="post" class="listen-note" action="${path}">${shared}
      <input type="hidden" name="intent" value="review"><input type="hidden" name="requestId" value="${randomUUID()}">
      <input type="hidden" name="scopeId" value="${e(scope.id)}">
      <input type="hidden" name="take" value="A"><input type="hidden" name="position" value="0">
      <label>Which works better?<select name="favorite">
        <option value="undecided">No preference</option><option value="A">Take A</option><option value="B">Take B</option>
      </select></label>
      <label>What did you notice?<textarea name="observation" maxlength="400" required rows="3" dir="auto"></textarea></label>
      <p class="listen-help">Pause to mark a moment. Sound and Editing use your note, preference and timing data to suggest two checks. The Editorial Lead picks one. The crew receives no audio or video.</p>
      <button>${scope.mode === 'yolo' ? 'Ask the crew now' : 'Draft crew review'}</button>
    </form>` : `<p class="listen-note"><a href="${base}/missions?agents=1#scope">Connect a local model and allow Plan for specialist conversations</a> to review this cue with the crew.</p>`);
  return layout('Listening room', `<div class="stage-heading"><a class="back" href="${cut}">← Back to cut</a>
    <h1>Listening room · ${e(a.title)}</h1></div>
    ${listeningRoom({ clips: playback, seconds: b.durationSeconds, rate: a.frameRate, frames: a.frameCount, format: a.format,
      question: 'Which timing fits the action?', actions, noteForm, discussion })}
    <script src="/listening-room.js" defer></script>`, 'studio');
}
