import {gestures,expressions} from './stage-acting.mjs';

function actingPanel(invitation){
  const faces='<option value="">Keep performance</option>'+Object.entries(expressions)
    .map(([id,title])=>`<option value="${id}">${title}</option>`).join('');
  const options=Object.entries(gestures).map(([id,title])=>`<option value="${id}">${title}</option>`).join('');
  const slider=(key,title,min,max)=>`<label>${title} <span class="fs-reading" data-fs-beat-read="${key}"></span>
    <input type="range" data-fs-beat-unit="${key}" min="${min}" max="${max}" step="1"></label>`;
  return `<details data-fs-acting class="fs-parts fs-acting">
    <summary>Body language <span data-fs-beat-name></span></summary>
    ${invitation}
    <p>Try Faces above to see the eyes and mouth. Cut shows what the audience will see.</p>
    <div class="fs-pair">
      <label>Speaker<select data-fs-beat-speaker>${options}</select></label>
      <label>Speaker’s face<select data-fs-beat-speaker-face>${faces}</select></label>
    </div>
    <div data-fs-beat-pair class="fs-pair">
      <label>Listener<select data-fs-beat-listener>${options}</select></label>
      <label>Listener’s face<select data-fs-beat-listener-face>${faces}</select></label>
    </div>
    <p data-fs-beat-model hidden>Imported models keep their own animation. Switch back to a Studio actor to see their gestures.</p>
    <div data-fs-beat-tools hidden>
      <p data-fs-beat-cue></p>
      <div class="fs-actions ac-save">
        <button type="button" data-fs-beat-mark>Accent here</button>
        <button type="button" data-fs-beat-watch>Watch both</button>
        <button type="button" data-fs-beat-clear>Clear acting</button>
      </div>
      ${slider('offset','Accent frame',0,575)}
      <div data-fs-beat-response>${slider('lag','Reaction delay',0,36)}</div>
      <div class="fs-pair">
        ${slider('span','Duration',8,72)}
        ${slider('power','Strength',10,125)}
      </div>
      <p>Scrub to a word and choose Accent here. Moving the line moves both reactions. Strength and timing affect the face and gesture together. Trimming or muting it leaves the acting in place.</p>
    </div>
  </details>`;
}

function slider(name,label,low,high){
  return `<label>${label} <span class="fs-reading" data-fs-reading="${name}"></span>
    <input type="range" min="${low}" max="${high}" step="1" data-fs-line-unit="${name}">
  </label>`;
}

function lineBooth(base){
  return `<div class="ac-save fs-actions">
    <button data-fs-booth>Record against picture</button>
    <a href="${base}/content/voice/auditions" target="_blank" rel="noopener">Voice auditions ↗</a>
  </div>
  <dialog data-fs-mic class="fs-mic" aria-labelledby="fs-mic-role">
    <div class="fs-mic-body">
      <h2 id="fs-mic-role" data-fs-reader></h2>
      <p class="fs-prompt" data-fs-prompt dir="auto" hidden></p>
      <canvas data-fs-monitor width="640" height="360" aria-label="Cue picture"></canvas>
      <div class="fs-mic-meter"><meter min="0" max="1" value="0" data-fs-meter aria-label="Microphone level"></meter>
        <span data-fs-elapsed></span>
      </div>
      <p data-fs-mic-state role="status"></p>
      <div class="ac-save fs-actions">
        <button data-fs-begin class="ac-main" autofocus>Start recording</button>
        <button data-fs-stop hidden>Stop</button>
        <button data-fs-close>Cancel</button>
      </div>
      <div data-fs-audition hidden>
        <div class="ac-save fs-actions">
          <button data-fs-review-line>Play with picture</button>
          <a download="line.wav" data-fs-wav>WAV ↓</a>
        </div>
        <label>Take name <input required data-fs-take-name maxlength="100"></label>
        <div class="ac-save fs-actions">
          <button data-fs-keep-line class="ac-main">Keep &amp; use line</button>
          <button data-fs-clear-line>Discard take</button>
        </div>
      </div>
      <p data-fs-mic-tip>Follow the silent picture. Speak after the count. Your microphone starts only when you ask. A take stays on this device until you keep it.</p>
    </div>
  </dialog>`;
}

function readPanel(lead,partner,e){
  const names=[lead,partner].filter(Boolean).map(({data})=>data.name);
  return `<div class="fs-conversation">
    <button type="button" data-fs-table-open>Table read · Record a conversation</button>
    <dialog class="fs-mic fs-table" data-fs-table aria-labelledby="fs-table-title">
      <div class="fs-mic-body">
        <div class="fs-table-head"><h2 id="fs-table-title">Table read</h2><button data-tr-close type="button">Close</button></div>
        <p data-tr-status role="status"></p>
        <div data-tr-body>
          <div class="fs-table-nav">
            <label>Recordings for this scene<select data-tr-recent></select></label>
            <button type="button" data-tr-refresh>Refresh</button>
          </div>
          <a data-tr-mission target="_blank" rel="noopener" hidden>Review the mission ↗</a>
          <section data-tr-history hidden>
            <div data-tr-tracks></div>
            <div data-tr-arrange hidden>
              <div class="fs-table-row">
                <label>Start<select data-tr-start><option value="0">Beginning</option><option value="now">Playhead</option></select></label>
                <label>Pause<select data-tr-gap>
                  <option value="0">None</option><option value="3">⅛ second</option><option value="6" selected>¼ second</option>
                  <option value="12">½ second</option><option value="24">1 second</option>
                </select></label>
              </div>
              <label>Picture<select data-tr-camera>
                <option value="keep">Keep the shots</option>
                <option value="extend">Extend final shot if needed</option>
                <option value="speakers">Cut to each speaker</option>
              </select></label>
              <label data-tr-existing class="fs-table-check"><input type="checkbox" data-tr-replace>Replace the current dialogue and balance</label>
              <p data-tr-fit role="status"></p>
              <button type="button" class="ac-main" data-tr-use>Pin and place selected lines</button>
              <p>Undo restores the edit. Selected recordings stay in the Library. Save a new scene to keep your changes.</p>
            </div>
          </section>
          <details data-tr-new>
            <summary>Record a new reading</summary>
            <p>Pick the voice and pace for each performer. Up to four lines each. You can place some or all of the takes after you listen.</p>
            ${names.map((name,i)=>`<div class="fs-table-row">
              <label>${i?'B':'A'} · ${e(name)}<select data-tr-voice="${i?'b':'a'}"></select></label>
              <label>Pace<select data-tr-pace="${i?'b':'a'}">
                <option value="measured">Measured</option><option value="steady" selected>Steady</option><option value="urgent">Urgent</option>
              </select></label>
            </div>`).join('')}
            <div data-tr-script hidden>
              <label>From the screenplay<select data-tr-cue></select></label>
              <div class="ac-save">
                <button data-tr-quote type="button">Add this line</button>
                <button data-tr-all type="button">Add all in order</button>
              </div>
              <p>Check which actor reads each part. Changing words here makes a separate draft for the recording.</p>
            </div>
            <div data-tr-lines></div>
            <div class="ac-save">
              <button data-tr-add type="button">+ Write a line</button>
              <button data-tr-reset type="button">Clear lines</button>
            </div>
            <p data-tr-rights></p>
            <button data-tr-run class="ac-main" type="button">Prepare local reading</button>
            <p data-tr-error role="alert"></p>
          </details>
        </div>
      </div>
    </dialog>
  </div>`;
}

function scriptPanel(sheet,e){
  if(!sheet)return '';
  if(!sheet.current)return '<p>Earlier screenplay choice. Open the current production board to direct new lines.</p>';
  if(!sheet.lines.length)return '<p>To bring in dialogue, direct a selection that includes @name and a full spoken line.</p>';
  return `<details data-fs-dialogue="${e(JSON.stringify(sheet))}" class="fs-dialogue">
    <summary>Screenplay dialogue · ${sheet.lines.length} ${sheet.lines.length===1?'line':'lines'}</summary>
    <label>Script line<select data-fs-lines-list></select></label>
    <blockquote data-fs-line-copy dir="auto"></blockquote>
    <div class="fs-row">
      <a data-fs-line-invite target="_blank" rel="noopener">Audition this line ↗</a>
      <button type="button" data-fs-line-update>Check for readings</button>
    </div>
    <label data-fs-line-choices hidden>Local readings<select data-fs-line-choice></select></label>
    <a data-fs-line-review hidden target="_blank" rel="noopener">Compare both readings ↗</a>
    <p data-fs-line-span></p>
    <button type="button" class="ac-main" data-fs-line-use hidden></button>
    <p data-fs-line-state role="status"></p>
  </details>`;
}

export function voicePanel(voices,plan,e,base,savedVoice,sheet,record,invitation=''){
  const tracks=voices.map(({id,title,label})=>`<option value="${id}">${e(title)} · ${e(label)}</option>`);
  const missing=new Set(Object.values(plan.sound??{}).map(v=>v.version).filter(id=>!voices.some(r=>r.id===id)));
  for(const id of missing)tracks.push(`<option value="${id}" disabled>Original pin missing</option>`);
  return `<div data-fs-panel="voices" class="fs-voices" hidden>
    ${record?readPanel(record.cast[0],record.cast[1],e):'<p>Save the scene to record a table read with local voices.</p>'}
    <h2>Direct a line</h2>
    ${savedVoice?'<button data-fs-ask-sound>Ask the sound crew</button>':''}
    <div class="fs-pair" role="group" aria-label="Speaking role">
      <button data-fs-speaker="a" aria-pressed="true">A</button>
      <button data-fs-speaker="b" aria-pressed="false">B</button>
    </div>
    <div data-fs-line-picker class="fs-parts" hidden>
      <label>Selected line<select data-fs-performances></select></label>
      <div class="ac-save fs-actions">
        <button type="button" data-fs-add-line>+ Another line</button>
        <button type="button" data-fs-main-line hidden>Make this the crew focus</button>
      </div>
      <p data-fs-line-tip role="status" hidden></p>
      <div data-fs-collision hidden>
        <p data-fs-conflict role="status"></p>
        <button type="button" data-fs-trim-line>End this line before the next</button>
      </div>
    </div>
    ${scriptPanel(sheet,e)}
    <label>Voice take <select data-fs-line><option value="">No line</option>${tracks.join('')}</select></label>
    ${base?lineBooth(base):''}
    <div data-fs-empty-line>
      <p>Use a recording you have permission to use. Pin a WAV or MP3 up to 16 MiB in the
        <a href="/studio/library?kind=audio" target="_blank" rel="noopener">project Library ↗</a>.
        The first minute is available. Save your scene before reopening to pick up new pins.</p>
      <p>Place the playhead where the line begins, then select the recording. You can trim it here.</p>
    </div>
    <div data-fs-line-settings hidden>
      <div class="ac-save fs-actions">
        <button data-fs-place-line>Start here</button><button data-fs-hear>Play line</button>
        <button data-fs-detach>Remove</button>
      </div>
      <p role="status" data-fs-duration></p>
      ${actingPanel(invitation)}
      <div class="fs-pair">
        ${slider('at','Start frame',1,576)}
        ${slider('volume','Volume',0,150)}
        ${slider('trim','Skip frames',0,1439)}
        ${slider('length','Keep frames',0,576)}
      </div>
      <label data-fs-two-voices hidden>Overlap focus
        <select data-fs-focus-line>
          <option value="even">Keep both levels</option>
          <option value="a">Favor A when speaking</option>
          <option value="b">Favor B when speaking</option>
        </select>
      </label>
      <div data-fs-mouth>
        <h2>Mouth timing</h2>
        <div data-fs-timing-option hidden>
          <label class="fs-use-timing"><input type="checkbox" data-fs-speech> Use speech timing</label>
          <div data-fs-check-words hidden>
            <p>Find a sound, then hear one second. Watch for the lips to meet on M, B or P.</p>
            <div class="ac-save fs-actions" role="group" aria-label="Jump to the next sound">
              <button data-fs-phoneme="closed">M, B or P</button>
              <button data-fs-phoneme="round">Round vowel</button>
              <button data-fs-phoneme="wide">Wide vowel</button>
            </div>
          </div>
        </div>
        <div class="fs-pair">
          ${slider('amount','Movement',0,150)}
          ${slider('advance','Lead in frames',-12,12)}
        </div>
        <p data-fs-shape></p>
        <div class="ac-save fs-actions" role="group" aria-label="Shape at current frame">
          <button data-fs-lip="0,100">Closed</button>
          <button data-fs-lip="55,62">Round</button>
          <button data-fs-lip="95,105">Open</button>
          <button data-fs-lip="30,115">Wide</button>
          <button data-fs-lip="">Auto</button>
        </div>
        <div class="ac-save fs-actions">
          <button data-fs-prior-key>← Key</button>
          <button data-fs-window>Hear 1 second</button>
          <button data-fs-after-key>Key →</button>
        </div>
        <p>The mouth follows loudness where speech timing is off or ends. Your hand edits take priority. Increase Lead to move the lips earlier. Volume changes only sound.</p>
      </div>
      <p data-fs-no-mouth hidden>Imported actors keep their own facial animation. This line adds sound only.</p>
      <p>Each performer can have four lines. Camera cuts keep the dialogue on the scene clock.</p>
    </div>
  </div>`;
}

export const dialogueStrip=`<div data-fs-lines class="fs-lines" hidden>
  <div data-fs-wave hidden>
    <canvas data-fs-peaks width="1152" height="92" aria-hidden="true"></canvas>
    <input aria-label="Seek across dialogue" type="range" min="1" step="1" data-fs-listen>
  </div>
  <div class="ac-save fs-actions">
    <button data-fs-edit-lines>Edit voices</button>
    <button data-fs-mix-edit>Sound cues</button>
    <span data-fs-line-status role="status"></span>
    <button data-fs-retry-line hidden>Retry</button>
  </div>
</div>`;
