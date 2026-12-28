function slider(name,label,low,high){
  return `<label>${label} <span class="fs-reading" data-fs-reading="${name}"></span>
    <input type="range" min="${low}" max="${high}" step="1" data-fs-line-unit="${name}">
  </label>`;
}

export function voicePanel(voices,plan,e){
  const tracks=voices.map(({id,title,label})=>`<option value="${id}">${e(title)} · ${e(label)}</option>`);
  const missing=new Set(Object.values(plan.sound??{}).map(v=>v.version).filter(id=>!voices.some(r=>r.id===id)));
  for(const id of missing)tracks.push(`<option value="${id}" disabled>Original pin missing</option>`);
  return `<div data-fs-panel="voices" class="fs-voices" hidden>
    <h2>Direct a line</h2>
    <div class="fs-pair" role="group" aria-label="Speaking role">
      <button data-fs-speaker="a" aria-pressed="true">A</button>
      <button data-fs-speaker="b" aria-pressed="false">B</button>
    </div>
    <label>Voice take <select data-fs-line><option value="">No line</option>${tracks.join('')}</select></label>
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
      <div class="fs-pair">
        ${slider('at','Start frame',1,576)}
        ${slider('volume','Volume',0,150)}
        ${slider('trim','Skip frames',0,1439)}
        ${slider('length','Keep frames',0,576)}
      </div>
      <div data-fs-mouth>
        <h2>Mouth timing</h2>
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
        <p>Automatic shapes follow loudness. Correct a frame above. A positive lead moves the lips earlier while keeping sound in place. Volume affects only sound.</p>
      </div>
      <p data-fs-no-mouth hidden>Imported actors keep their own facial animation. This line adds sound only.</p>
      <p>Each mark gets one line on the scene clock. A camera cut keeps both voices in time.</p>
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
    <span data-fs-line-status role="status"></span>
    <button data-fs-retry-line hidden>Retry</button>
  </div>
</div>`;
