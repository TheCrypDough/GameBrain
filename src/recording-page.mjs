import { e, layout, projectPath } from './studio-pages.mjs';

export function recordingPage({ project, details, preview, sourceHash, voiceSeconds }) {
  const content = projectPath(project.id) + '/content';
  const cut = details?.cut;
  const back = cut ? `${content}/cuts/${cut.id}` : content;
  const cues = details?.captions?.cues;
  const seconds = details?.clips.reduce((t, c) => t + c.end_ms - c.start_ms, 0) / 1000;
  return layout('Record voice', `
    <div class="booth" data-limit="${voiceSeconds}" data-library="${content}/record-voice"
      data-source="${sourceHash ?? ''}" data-length="${seconds || 0}">
      <div class="hero">
        <a class="back" href="${back}${cut ? '#narration' : ''}">← ${e(cut?.title ?? 'Content Studio')}</a>
        <h1>Record voice</h1>
        <p>${e(project.title)}${cut ? ' · ' + e(cut.title) : ''}${seconds ? ' · ' + seconds.toFixed(2) + ' s of picture' : ''}</p>
      </div>
      <div class="detail-grid">
        <section class="panel booth-desk" aria-label="Voice recorder">
          <div class="row booth-readout"><span id="stage">Microphone off</span>
            <span><strong id="clock">0:00.0</strong> / 3:00</span></div>
          <canvas width="1200" height="168" aria-label="Microphone input and selected waveform"></canvas>
          <div class="row">
            <button type="button" class="action" id="record" disabled>Record</button>
            <button type="button" class="quiet" id="stop" hidden>Stop</button>
            <label class="booth-tick"><input id="count" type="checkbox" checked> 3 second count-in</label>
          </div>
          <p id="report" role="status">Starting the recorder…</p>
          <noscript>Enable JavaScript to record a take.</noscript>
          <div id="review" hidden>
            <div class="row" id="takes" aria-label="Choose a take"></div>
            <audio controls preload="metadata" aria-label="Selected audio"></audio>
            <div class="booth-trim">
              <label>In (s)<input id="in" type="number" step="0.001" min="0" required></label>
              <label>Out (s)<input id="out" type="number" step="0.001" min="0.1" required></label>
              <button class="quiet" id="reset">Full take</button>
            </div>
            <p class="muted" id="range"></p>
            <label>Take title<input id="title" maxlength="100" required data-default="${e((cut?.title ?? project.title).slice(0, 78))}"></label>
            ${cut ? `<p class="muted" id="replace">${details.narration
              ? `Using this as narration replaces “${e(details.narration.title)}” on the cut. The old take stays in Library.`
              : 'Narration starts at the beginning of the cut. Existing captions stay as written.'}</p>` : ''}
            <div class="row">
              ${cut ? '<button class="action" id="attach">Save and use as narration</button>' : ''}
              <button class="${cut ? 'quiet' : 'action'}" id="save">Save to Library</button>
              <a class="quiet" id="download" download="voice-take.wav">Download WAV</a>
              <button class="quiet" id="discard">Discard take</button>
            </div>
            <p id="receipt" role="status"></p>
            <div id="links" class="row" hidden><a id="asset">Open saved take</a>
              ${cut ? `<a href="${back}#narration">Return to narration</a>` : ''}</div>
          </div>
          <p class="muted booth-policy">Keep up to three takes here. Saving sends the selected audio and title to your private Studio. Leaving clears unsaved takes, trimmed ends and notes.</p>
        </section>
        <section class="panel booth-script"><h2>Reading guide</h2>
          ${preview ? `<video muted playsinline preload="metadata" aria-label="Last rendered cut"
            src="${content}/renders/${preview.id}/preview"></video>
            <label class="booth-tick"><input type="checkbox" id="picture" checked> Show muted picture during recording and review</label>
            <p class="muted">${preview.durationSeconds.toFixed(2)} s · Recent timeline edits may be missing.</p>` : ''}
          ${cues?.length ? `<ol id="prompts" aria-label="Saved caption cues">${cues.map(c => `<li data-at="${c.start}" data-until="${c.end}">
            <span>${(c.start / 1000).toFixed(2)}</span><span>${e(c.text)}</span></li>`).join('')}</ol>` : ''}
          <label>${cues?.length ? 'Performance notes' : 'Script or notes'}<textarea id="script" rows="${preview || cues?.length ? 4 : 9}" maxlength="24000"
            placeholder="Paste the lines you want to read…"></textarea></label>
          <p class="muted">These notes stay on this device. Use headphones to keep other sounds out of the take.</p>
        </section>
      </div>
    </div><script type="module" src="/voice-recorder.js"></script>`, 'studio');
}
