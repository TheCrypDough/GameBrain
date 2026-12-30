export function narrationPage({base,chapter:c,root,aloud},e){
  const source=base+'/'+c.id;
  const access=!aloud.storage?'The Studio host needs private recording storage.':
    !aloud.choices.length?'Start Studio with a local voice and FFmpeg to record. You can still open earlier readings.':
    !aloud.scope?'Allow Render for the Voice and Narration Specialist in this project.':'';
  const next=aloud.scope?.mode==='yolo'?'Automatic mode · Recording starts on submission.':
    'Review and approve the mission to start recording.';
  const spec={base:source,root,body:c.body,...aloud};
  return `<div class="ms ms-aloud" data-read-aloud="${e(JSON.stringify(spec))}">
    <nav aria-label="Chapter"><a data-na-back href="${source}">← Chapter</a>
      <a href="${source}/drafts?with=single">Writing room</a>
      ${c.id!==c.latest?`<a href="${base}/${c.latest}/listen">Open latest draft</a>`:''}
    </nav>
    <p class="ms-kicker">Read aloud · Private · v${c.version}</p>
    <h1 dir="auto">${e(c.title)}</h1>
    <div class="ms-line na-switch">
      <button type="button" data-na-direct aria-pressed="true">Direct</button>
      <button type="button" data-na-listen aria-pressed="false">Listen</button>
      <button type="button" data-na-assemble aria-pressed="false">Assemble</button>
      <a data-na-source href="${source}">Find in chapter ↗</a>
    </div>
    <p data-na-note role="status" tabindex="-1"></p>
    <div class="na-desk" data-na-desk>
      <aside>
        ${access?`<p>${e(access)}</p><a href="${root}/missions">Check project access</a>`:`<div class="na-parts" data-na-parts></div>
          <button type="button" class="quiet" data-na-add>+ Add voice</button>
          <p data-na-hint>Choose who reads each line below.</p>`}
        <div class="na-send">
          <p>${access?'':e(next)}${!aloud.dispatch?' Dispatch is off on this host.':''}</p>
          <button type="button" class="action" data-na-start disabled${access?' hidden':''}>Prepare reading</button>
        </div>
        <details><summary>What gets recorded?</summary><p>The local voice specialist receives the lines shown in this section. Only the parts you use go into the private mission. This leaves your draft and approvals unchanged.</p></details>
      </aside>
      <section>
        <div class="na-page">
          <h2 data-na-range>Chapter</h2>
          <a href="${source}/listen" data-na-whole hidden>Whole chapter</a>
          <div class="ms-line" data-na-pages hidden>
            <button type="button" data-na-previous>Previous</button><button type="button" data-na-next>Next</button>
          </div>
        </div>
        <ol data-na-lines></ol>
      </section>
    </div>
    <div data-na-studio hidden>
      <div class="na-top">
        <label>Reading<select data-na-history></select></label>
        <button type="button" data-na-refresh>Refresh</button>
        <a data-na-mission target="_blank" rel="noopener" hidden>Open mission ↗</a>
      </div>
      <p data-na-progress></p>
      <div class="na-desk" data-na-monitor hidden>
        <aside>
          <div class="na-play" data-na-playback>
            <p class="ms-kicker" data-na-now></p>
            <blockquote data-na-quote dir="auto"></blockquote>
            <audio data-na-audio controls preload="metadata" aria-label="Current reading"></audio>
            <div class="ms-line">
              <button type="button" data-na-play class="action">Play from start</button>
              <label><input type="checkbox" data-na-follow checked> Continue</label>
            </div>
          </div>
          <button type="button" data-na-recast>Direct another reading</button>
          <details data-na-export hidden>
            <summary>Listen offline</summary>
            <form method="post" data-na-file autocomplete="off">
              <p>One HTML file includes every line shown here, its audio and captions. Anyone with the file can open it.</p>
              <label>Optional title<input type="text" name="title" maxlength="120" dir="auto" placeholder="Private reading"></label>
              <label>Pause between lines<select name="gap">
                <option value="0">None</option><option value="160" selected>Short · 0.16 s</option>
                <option value="350">Breath · 0.35 s</option><option value="700">Long · 0.70 s</option>
              </select></label>
              <button type="submit" class="action">Download reading</button>
              <p>Open in a browser to play or save MP3, text, WebVTT and SRT files.</p>
            </form>
          </details>
        </aside>
        <section><h2>Listen by line</h2><ol data-na-takes></ol></section>
      </div>
    </div>
    <div data-na-arrange hidden>
      <details data-na-window>
        <summary>Choose lines <span data-na-span></span></summary>
        <div class="na-tools">
        <p data-na-edition></p>
        <form data-na-bounds>
          <label>First line<input data-na-first required type="number" min="1"></label>
          <label>Last line<input data-na-last required type="number" min="1"></label>
          <button>Show lines</button>
        </form>
        <div class="ms-line">
          <button data-na-entire type="button" hidden>Use whole chapter</button>
          <button data-na-area type="button" hidden>Use initial selection</button>
          <button data-na-more type="button" hidden>Next lines</button>
        </div>
      </div>
        </div>
      </details>
      <div class="na-desk" data-na-mix hidden>
        <aside>
          <div class="na-play">
            <p class="ms-kicker" data-na-coverage></p>
            <p data-na-duration></p>
            <audio data-na-track hidden controls preload="metadata" aria-label="Selected recordings"></audio>
            <div class="ms-line">
              <button data-na-preview type="button" class="action">Play selection</button>
              <button data-na-reload type="button">Refresh takes</button>
            </div>
          </div>
          <button data-na-missing type="button" hidden class="action">Direct missing lines</button>
          <div data-na-combine hidden></div>
          <details><summary>How are takes chosen?</summary><p>Studio looks for the same words at the same position in this draft. It starts with your newest match and offers up to 16 takes per line. Your choices stay here until you close or reload the page. Downloads keep the words and timing.</p></details>
        </aside>
        <section>
          <h2 data-na-sequence tabindex="-1">Choose performances</h2>
          <ol data-na-actors></ol>
        </section>
      </div>
    </div>
    <noscript>Enable JavaScript to direct this reading.</noscript>
  </div><script type="module" src="/manuscript/narration-client.mjs"></script>`;
}
