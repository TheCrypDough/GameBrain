export function screenCues(){
  return `<dialog class="sc-dialog" data-cues aria-labelledby="sc-title">
    <div class="sc-head">
      <div><p class="ws-kicker">Screen test · Silent</p><h2 id="sc-title">Try on screen</h2></div>
      <button type="button" data-sc="close" autofocus>Close</button>
    </div>
    <div class="sc-body">
      <section class="sc-monitor" aria-label="Preview">
        <div class="sc-settings">
          <label>Show as<select data-sc="mode"><option value="caption">Subtitle</option><option value="hint">Game hint</option><option value="title">Title card</option></select></label>
          <label>Frame<select data-sc="frame"><option value="wide">Wide · 16∶9</option><option value="tall">Tall · 9∶16</option><option value="square">Square · 1∶1</option></select></label>
        </div>
        <div class="sc-matte">
          <div class="sc-view" data-sc="view" data-frame="wide" data-mode="caption">
            <div class="sc-scene" aria-hidden="true"><i></i><i></i><i></i></div>
            <canvas data-sc="art" hidden aria-hidden="true"></canvas>
            <div class="sc-safe" data-sc="safe"><span dir="auto" data-sc="line"></span></div>
          </div>
        </div>
        <div class="sc-transport">
          <button type="button" data-sc="play" class="ws-main">Play</button>
          <input type="range" data-sc="seek" min="0" max="3000" value="0" step="1" aria-label="Preview time">
          <span data-sc="time"></span>
        </div>
        <p class="sc-warning" data-sc="fit" role="status" hidden></p>
        <div class="ws-line">
          <button type="button" data-sc="choose">Try a still</button>
          <input type="file" data-sc="photo" accept="image/png,image/jpeg,image/webp" hidden>
          <button type="button" data-sc="reset" hidden>Remove still</button>
          <button type="button" data-sc="trigger">Play this cue</button>
        </div>
        <p class="ws-caption">Try your own JPG, PNG or WebP here. The picture stays on this device and out of downloads.</p>
      </section>
      <section class="sc-editor" aria-label="Cue editor">
        <div class="sc-offer" data-sc="offer" hidden>
          <p data-sc="incoming" dir="auto"></p>
          <div class="ws-line">
            <button type="button" data-sc="append">Add these words</button>
            <button type="button" data-sc="replace">Replace track</button>
            <button type="button" data-sc="ignore">Keep editing</button>
          </div>
        </div>
        <label>Selected cue<select data-sc="list"></select></label>
        <label>On-screen words<textarea data-sc="words" dir="auto" rows="3" maxlength="1200"></textarea></label>
        <div class="sc-settings">
          <label>Start (seconds)<input inputmode="decimal" data-sc="start" maxlength="10" autocomplete="off"></label>
          <label>End (seconds)<input inputmode="decimal" data-sc="end" maxlength="10" autocomplete="off"></label>
        </div>
        <label data-sc="event">Game event name<input data-sc="key" autocomplete="off" maxlength="48" autocapitalize="none" spellcheck="false"></label>
        <p class="ws-caption" data-sc="pace"></p>
        <div class="ws-line">
          <button type="button" data-sc="new">+ Next cue</button>
          <button type="button" data-sc="delete">Remove</button>
          <button type="button" data-sc="undo">Undo</button>
        </div>
        <p class="sc-warning" data-sc="error" role="alert" hidden></p>
        <p class="sc-warning" data-sc="file-error" role="alert" hidden></p>
      </section>
    </div>
    <div class="sc-foot">
      <div class="ws-line">
        <button type="button" data-sc="save" class="ws-main">Save cues file</button>
        <button type="button" data-sc="load">Open cues file</button>
        <input data-sc="pick" type="file" accept=".json,application/json" hidden>
        <button type="button" data-sc="vtt">WebVTT</button>
        <button type="button" data-sc="srt">SRT</button>
        <button type="button" data-sc="studio">Studio captions</button>
      </div>
      <div data-sc="copy" hidden>
        <label>Paste into a film cut under Captions<textarea data-sc="plain" rows="4" readonly></textarea></label>
        <button type="button" data-sc="clipboard">Copy timestamps and words</button>
      </div>
      <p class="ws-caption" data-sc="state" role="status"></p>
      <p class="ws-caption">Changes stay here until you leave the page. Save a cues file to reopen timing, words, event names and layout. Subtitles carry words and timing only.</p>
    </div>
  </dialog>`;
}

function recordedPreview(draft,escape){
  if(!draft)return '';
  const {count,manual,partial,unrelated,full}=draft;
  const total=count===1?'1 complete line':count+' complete lines';
  return `<details data-spoken-cues open>
    <summary>Caption the filmed dialogue · ${total}</summary>
    <p>Timing follows the recorded takes across camera cuts. Check overlaps and pauses by ear. Only the dialogue goes into the form.</p>
    ${partial?`<p class="muted">Listen for trimmed speech (${partial}). Add the words you still hear by hand.</p>`:''}
    ${manual?`<p class="muted">Some takes have no current verified text (${manual}). Check the recording or its screenplay approval.</p>`:''}
    ${unrelated?'<p class="muted">Check other footage and any extra audio for missing speech.</p>':''}
    ${full?'<p>Too much text for one caption track. Use a shorter cut or write the captions by hand.</p>':
      draft.text?`<label>Timed dialogue<textarea readonly rows="6" dir="auto">${escape(draft.text)}</textarea></label>
      <p class="muted">This replaces the text in the form. You can undo before editing or saving.</p>
      <button type="button" class="quiet" data-use-speech="${draft.key}">Use filmed dialogue</button>`:''}
    <button type="button" class="quiet" data-restore hidden>Undo dialogue</button>
    <p role="status" data-result></p>
  </details>`;
}

export function filmCuePicker(clips,hash,draft,escape){
  if(!hash)return '';
  const length=clips.reduce((total,clip)=>total+clip.end_ms-clip.start_ms,0);
  return `${recordedPreview(draft,escape)}<details data-film-cues="${length}"><summary>Import subtitles or a screen test</summary>
    <p class="muted">Use a plain SRT or VTT timed from the beginning of this cut, or a screen test JSON. Review words and times here on this device. Styling and event names stay out of the form.</p>
    <label>Subtitle or screen cues file<input type="file" accept=".srt,.vtt,.json,text/vtt,application/x-subrip,application/json"></label>
    <p role="status" data-result></p>
    <div data-inspect hidden>
      <label>Proposed captions<textarea rows="6" readonly dir="auto"></textarea></label>
      <button class="quiet" type="button" data-accept>Use in caption form</button>
    </div>
    <button class="quiet" type="button" data-restore hidden>Undo import</button>
  </details><script type="module" src="/workspace/film-cues.mjs" integrity="${hash}"></script>`;
}

// Run only in the cut editor, using the same file reader as Screen test.
export function connectFilmCues({captionText,captionTextLimit,readTrack,cueFileLimit,readSubtitleFile}){
  const panel=document.querySelector('[data-film-cues]');
  const input=panel.querySelector('input'),preview=panel.querySelector('textarea');
  const editor=panel.closest('#captions').querySelector('textarea[name="cues"]');
  const inspect=panel.querySelector('[data-inspect]'),restore=panel.querySelector('[data-restore]');
  const result=panel.querySelector('[data-result]'),accept=panel.querySelector('[data-accept]');
  const duration=Number(panel.dataset.filmCues);
  let serial=0,before;
  const clear=()=>{inspect.hidden=true;preview.value='';};
  async function readFile(file){
    if(/\.(srt|vtt)$/iu.test(file.name))return readSubtitleFile(file);
    if(file.size>cueFileLimit)throw Error('Choose a cues JSON file up to 96 KB.');
    return readTrack(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())).cues;
  }
  input.onchange=async()=>{
    const file=input.files[0];
    const id=++serial;
    input.value='';
    result.textContent='';
    clear();
    if(!file)return;
    try{
      const cues=await readFile(file);
      const text=captionText(cues);
      if(id!==serial)return;
      if(text.length>captionTextLimit)throw Error('Shorten this track to 24,000 characters including timestamps.');
      const end=cues.at(-1).end;
      const over=duration>0&&end>duration;
      const note=over?' The cut ends at '+duration/1000+' s. Adjust the file or extend the cut first.':
        !duration?' Add footage before rendering.':'';
      preview.value=text;
      inspect.hidden=false;
      accept.disabled=over;
      result.textContent=cues.length+' total · Last cue ends at '+end/1000+' s.'+note+
        (editor.value?' Importing replaces the text in the form.':'');
    }catch(error){if(id===serial)result.textContent=error.message;}
  };
  const speech=panel.closest('#captions').querySelector('[data-spoken-cues]');
  const use=speech?.querySelector('[data-use-speech]');
  const link=document.createElement('input');
  link.type='hidden';
  link.name='fromStage';
  editor.form.append(link);
  function resetUndo(){
    if(!before)return;
    before.undo.hidden=true;
    before.status.textContent='';
    before=undefined;
  }
  function fill(section,key=''){
    resetUndo();
    const status=section.querySelector('[data-result]'),undo=section.querySelector('[data-restore]');
    before={value:editor.value,key:link.value,status,undo};
    editor.value=section.querySelector('textarea').value;
    link.value=key;
    undo.hidden=false;
    status.textContent='In the form. Check the language and choose Save captions to keep these words.';
    editor.focus();
  }
  function undo(){
    editor.value=before.value;
    link.value=before.key;
    const {status}=before;
    resetUndo();
    status.textContent='Restored the previous caption text in the form.';
    editor.focus();
  }
  // Keep unsaved corrections visible on conflicts, invalid timings
  // and dropped connections. A new tab can review the current sources.
  if(use)editor.form.addEventListener('submit',async event=>{
    if(!link.value)return;
    event.preventDefault();
    const form=editor.form,section=panel.closest('#captions');
    if(section.inert)return;
    const message=form.querySelector('[data-caption-save]');
    const reopen=form.querySelector('[data-recheck]');
    const body=new URLSearchParams(new FormData(form));
    section.inert=true;
    message.textContent='Saving captions…';
    reopen.hidden=true;
    try{
      const res=await fetch(form.action,{method:'POST',headers:{Accept:'application/json'},body,
        signal:AbortSignal.timeout(15000),redirect:'error'});
      const reply=await res.json();
      if(res.ok&&reply.saved){
        location.hash='captions';
        location.reload();
        return;
      }
      message.textContent=reply.error||'Check the cut before saving again.';
      reopen.hidden=res.status!==409;
    }catch{
      message.textContent='Save unconfirmed. Your edits are still here. Check the saved cut before retrying.';
      reopen.hidden=false;
    }finally{
      section.inert=false;
      message.focus();
    }
  });
  if(use){
    use.onclick=()=>fill(speech,use.dataset.useSpeech);
    speech.querySelector('[data-restore]').onclick=undo;
  }
  accept.onclick=()=>{
    fill(panel);
    clear();
  };
  restore.onclick=undo;
  editor.addEventListener('input',()=>{
    if(!before)return;
    const {status}=before;
    resetUndo();
    status.textContent='Your form has further edits. Save captions to keep them.';
  });
}
