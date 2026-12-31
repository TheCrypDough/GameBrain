import {studyPicker} from '../bloodshot/craft-page.mjs';
import {previewPanel} from '../bloodshot/preview-panel.mjs';
import { rates,formats,modes,captionRows,changedRanges,suggestWindows } from './timeline.mjs';
import {looks,corners,entries,labelWindows} from './labels.mjs';
import { captionText,captionTextLimit } from '../captions.mjs';

const playerUrl=f=>`/studio/library/assets/${f.asset_id}/versions/${f.id}/preview`;
const number=(name,label,value,min=0,max=216000)=>`<label>${label}<input type="number" name="${name}" min="${min}" max="${max}" value="${value}" required></label>`;
const choose=(name,label,choices,value,e)=>`<label>${label}<select name="${name}">${choices.map(([k,v])=>
  `<option value="${e(String(k))}"${k===value?' selected':''}>${e(v)}</option>`).join('')}</select></label>`;
const stamp=s=>`<input type="hidden" name="stamp" value="${s.stamp}">`;
const frames=edit=>`${edit.length} frames · ${(edit.length/edit.plan.fps).toFixed(2)} s`;

function preference(view,base,e) {
  const {previous,saved,decisions,next,cue}=view;
  if(!previous)return '';
  const windows=changedRanges(previous.edit,saved.edit);
  const paths=windows.map(({from,to,kind})=>[from+'-'+to,kind+' · '+(from===to-1?from:from+'–'+(to-1))]);
  return `<div id="preference">
    <p>Compare with <a href="${base}/${previous.id}#print">${e(previous.title)} · v${previous.version}</a>.</p>
    ${!windows.length?'<p>No changes in picture or sound settings on the source clock.</p>':
    previous.output?.pinned&&saved.output?.pinned?`<form action="${base}/${saved.id}/decide" method="post">
      <input type="hidden" name="id" value="${next}">
      <input type="hidden" name="previous" value="${previous.stamp}">${stamp(saved)}
      ${choose('window','Changed source range',paths,cue?.range??paths[0][0],e)}
      <label>Source frame (optional)<input type="text" inputmode="numeric" name="cue" maxlength="6" value="${cue?.frame??''}" placeholder="Range start"></label>
      ${choose('choice','My preference',[['retry','Try again'],['A','A · Earlier'],['B','B · Current']],'retry',e)}
      <label>What changed for you?<input name="reason" maxlength="380" placeholder="The pause lets me see the clue." required></label>
      <button class="quiet">Keep my review</button></form>
      <small>Self-review only. Choose a frame in the range or leave it blank to replay from the start. Every note stays on these two versions.</small>`:
      `<p>${windows.length} changed ranges. Pin both renders to record your preference.</p>`}
    ${decisions.map(d=>`<div class="ed-verdict" id="review-${e(d.id)}">
      <p><strong>${e(d.kind)} · ${d.start===d.end-1?d.start:d.start+'–'+(d.end-1)}${d.cue!=null?' · Frame '+d.cue:''} · ${d.choice==='retry'?'Try again':d.choice}</strong> ${e(d.reason)}</p>
      <a data-teach href="/studio/projects/${e(view.project.id)}/decisions?review=${e(d.id)}">${d.decision?'View project decision':'Decide what to teach the crew'}</a>
    </div>`).join('')}
  </div>`;
}

function recordingExport(s,path,count,preview,base,e){
  const routed=!!s.edit.plan.micChannel;
  const {fps}=s.edit.plan;
  return `<details data-ed-bloodshot><summary>Edit this recording in Bloodshot</summary>
    <p>${s.edit.length} frames at ${fps} fps. Take the camera cuts, screen switches and presenter inset to another editor.
      The original recordings stay editable. Finish the new version in Bloodshot.</p>
    ${count?'<p>Recreate on-screen labels there. The Studio movie keeps your lettering.</p>':''}
    <form action="${path}/bloodshot" method="post" data-bs-export>${stamp(s)}
      ${routed?`<input type="hidden" name="sound" value="mix">
        <p>The Studio mix keeps the ${s.edit.plan.micChannel} input on both sides. The complete rendered movie travels with this mix.</p>`:
        `<label>Sound<select name="sound"><option value="separate">Separate voice and background tracks</option>
          <option value="mix">Studio mix from the rendered movie</option></select></label>
        <small>Separate tracks keep the original mutes and levels. The Studio mix includes the full rendered movie.</small>`}
      ${captionRows(s.edit).length?'<label><input type="checkbox" name="captions" value="include"> Include spoken captions as SRT and WebVTT</label>':''}
      <p>Keep this ZIP private. It contains complete source files, including unused takes, muted audio and metadata.</p>
      <button class="quiet">Download Bloodshot ZIP</button>
    </form>${preview?previewPanel(s.edit.length,fps,false,captionRows(s.edit).length>0):''}
    ${studyPicker(base,e,true)}</details>`;
}

function printReview(view,base,e) {
  const {saved:s,previous,canRender,copies}=view;
  if(!s)return '';
  const path=base+'/'+s.id,ready=Object.values(s.sources).every(f=>f.pinned);
  const count=labelWindows(s.edit).filter(row=>row.first!==null).length;
  const long=captionText(captionRows(s.edit)).length>captionTextLimit;
  const show=record=>`<figure><figcaption>${record===s?'B · Current':'A · Earlier'} · v${record.version} · ${frames(record.edit)}</figcaption>
    <video preload="metadata" controls playsinline aria-label="Review ${record===s?'current':'earlier'} version ${record.version}" src="${playerUrl(record.output)}"></video></figure>`;
  return `<section class="ed-card ed-print" id="print" data-print>
    <div class="ed-flex"><h2>${s.output?'Review the render':'Make the movie'}</h2>
      <span>Saved v${s.version} · ${frames(s.edit)}</span></div>
    ${s.edit.plan.micChannel?`<p data-routed>${s.edit.plan.mic?'Microphone':'Primary sound'} · ${s.edit.plan.micChannel==='left'?'Left':'Right'} in both channels${s.edit.plan.bed?' · Separate bed stays stereo':''}</p>`:''}
    ${s.edit.plan.labels?`<p data-print-labels>${count} on-screen label${count===1?'':'s'} in this cut. ${s.edit.plan.labels.length>count?'Some labels are outside the kept frames. ':''}${!s.output&&count&&!view.canLabel?'Set up the local film browser to render this version.':''}</p>`:''}
    <p class="ed-dirty" hidden>These actions are for the saved version. Save your changes or <a href="${path}#print">reopen v${s.version}</a>.</p>
    <p><a href="${path}/shots" data-shots>Review shots</a> · Study the primary picture and try a new join.</p>
    ${view.shotCopy?`<p data-source-review>
      <a href="${base}/${view.shotCopy.edit}/shots/${view.shotCopy.scan}#frame-${view.shotCopy.frame}">Back to the source join</a>
      · This copy removes source frames ${view.shotCopy.from}–${view.shotCopy.to-1}.
      ${previous?.output?'':' <a href="'+base+'/'+view.shotCopy.edit+'#print">Render A</a> to compare both versions.'}
    </p>`:''}
    <a data-discuss-edit href="${base.slice(0,-'/content/recordings'.length)}/canvas?recordingEdit=${s.id}">Review timing with Editing and Sound →</a>
    ${s.output?`<div class="ed-players">${previous?.output?show(previous):''}${show(s)}</div>
      ${previous?.output?`<div class="ed-flex" data-ab><button type="button" class="quiet" data-a>Play A</button>
          <button type="button" class="quiet" data-b>Play B</button>
          <label><input type="checkbox" data-loop> Loop three seconds</label>
          <button type="button" class="quiet" data-cue-here hidden>Mark this frame</button>
          ${view.shotCopy?`<button type="button" class="quiet" data-play-join="A" data-start="${view.shotCopy.from}" data-end="${view.shotCopy.to}">Replay A at join</button>
            <button type="button" class="quiet" data-play-join="B">Replay B at join</button>`:''}
          <span data-note role="status">Switch at the same source frame to compare.</span></div>`:''}
      <p><a href="${base.slice(0,-'/recordings'.length)}/frame-notes/${s.output.id}">Draw a frame note</a>
        · <a href="/studio/library/assets/${s.output.asset_id}#version-${s.output.id}">Open MP4 in Library</a>
        · ${s.receipt.width} × ${s.receipt.height} · ${s.receipt.fps} fps · Stereo</p>`:''}
    ${preference(view,base,e)}
    <div id="shorts">
      ${ready&&!copies.some(c=>c.candidate)&&suggestWindows(s.edit).length===3?`<form method="post" action="${path}/candidates">${stamp(s)}
        <button class="quiet">Save three short edits</button><small>Separate editable windows. Renders stay optional.</small></form>`:''}
      ${copies.length?`<h3>From this version</h3><nav>${copies.map(c=>`<a href="${base}/${c.id}">${e(c.title)} · ${c.start}–${c.end}</a>`).join('')}</nav>`:''}
    </div>
    <details><summary>Source permissions and credits</summary>
      ${Object.entries(s.sources).map(([role,file])=>`<p><a href="/studio/library/assets/${file.asset_id}#version-${file.id}">${e(file.title)} · ${e(file.label)}</a>
        ${role} · ${file.pinned?'Pinned':'Pin again'} · ${e(file.rights||'Check rights')} · ${e(file.credit||'Check credit')}</p>`).join('')}</details>
    ${s.edit.risks.length?`<p class="ed-attention">Listen again. ${s.edit.risks.length} changes could alter the meaning or split speech.
      <a href="#ed-words">Check the transcript</a>.</p>`:''}
    ${!ready?'<p>Pin the missing versions above to finish this edit.</p>':!s.output?.pinned?
      canRender&&count&&!view.canLabel?'<p>Check GAMEBRAIN_BROWSER_EXECUTABLE on the Studio host before rendering labels.</p>':
      canRender?`<form method="post" action="${path}/render">${stamp(s)}
        <label><input type="checkbox" name="review" value="yes" required> I reviewed the timing and have permission to use these sources.</label>
        <button>${s.output?'Pin the render again':'Render MP4 locally'}</button>
        <span role="status"></span></form>`:'<p>Set GAMEBRAIN_LOCAL_FFMPEG to 1 on the Studio host and restart to render.</p>':
      `<div class="ed-flex">
        ${s.cut_id?`<a class="button" href="${base.slice(0,-'/recordings'.length)}/cuts/${s.cut_id}">Open film cut</a>`:
        `<form method="post" action="${path}/cut">${stamp(s)}<button>Start film cut</button></form>`}
        <form method="post" action="${path}/package">${stamp(s)}<button class="quiet">Download edit ZIP</button></form></div>
        <p>${long?'The transcript exceeds the film cut limit. Import captions from the ZIP separately.':
        'Film cuts start with the rendered picture and mix. Check the caption language before release.'}</p>
        <small>Private ZIP includes full original recordings, credits, all transcript text including discarded lines, edit decisions, captions when available and an XML assembly.
          Check levels, framing and relinking in your editor.</small>
        ${recordingExport(s,path,count,view.canPreview,'/studio/projects/'+view.project.id,e)}`}
  </section>`;
}

export function editPage(view,e){
  const {project,source,saved,previous,history,latest,next,canSpeak}=view;
  const root='/studio/projects/'+project.id,base=root+'/content/recordings';
  const plan=saved?.edit.plan??{main:source,title:'',fps:24,from:0,to:240,format:'landscape'};
  const pins=[...view.pins];
  for(const f of Object.values(saved?.sources??{}))if(!pins.some(p=>p.id===f.id))pins.push(f);
  const files=kind=>pins.filter(f=>f.kind===kind).map(f=>[f.id,`${f.title} · ${f.label}${f.pinned?'':' (pin again)'}`]);
  const select=(key,label,first,kind='audio')=>choose(key,label,[['',first],...files(kind)],plan[key],e);
  const videos=files('video');
  const config={base,next,parent:saved?.id,stamp:saved?.stamp,plan:saved?.edit.plan,
    previous:previous?.output&&saved?.output?{clips:previous.edit.clips,length:previous.edit.length}:null,
    pins:pins.map(f=>({id:f.id,url:playerUrl(f),pinned:f.pinned}))};
  const track=(name,label,first,kind)=>`<div class="ed-track">
    ${select(name,label,first,kind)}${number(name+'Offset','Offset (frames)',plan[name+'Offset']??0,-216000)}</div>`;
  const current=!saved||history[0].id===saved.id;
  const link=s=>`<a href="${base}/${s.id}"${s.id===saved?.id?' aria-current="page"':''}>${e(s.title)} · v${s.version}${s.print_id?' · MP4':''}</a>`;
  return `<div class="ed" data-edits>
    <div class="ed-flex"><a class="back" href="${root}/content">← ${e(project.title)} · Content Studio</a>
      <a href="${root}/content/frames">Split panels</a>
      <a href="/studio/library">Library</a>${saved?`<a href="${base}">New edit</a><a href="#print">Review v${saved.version}</a>`:''}</div>
    <div class="ed-flex"><h1>Edit recordings</h1>
    ${latest.length?`<details><summary>${saved?'Versions and edits':'Saved edits'} (${latest.length})</summary>
      <nav>${history.length?history.map(link).join(''):''}${latest.filter(s=>s.family!==saved?.family).map(link).join('')}</nav></details>`:''}</div>
    ${videos.length?`<form data-recording-editor="${e(JSON.stringify(config))}" method="post" action="${base}" hidden>
    <div class="ed-head">
      <label>Title<input type="text" name="title" value="${e(plan.title)}" maxlength="100" required placeholder="Name this edit"></label>
      ${select('main','Primary recording','Choose video','video')}
      ${choose('fps','FPS',rates.map(r=>[r,String(r)]),plan.fps,e)}
      ${choose('format','Shape',Object.entries(formats),plan.format,e)}
    </div>
    <div class="ed-grid">
      <section class="ed-card ed-stage">
        <div class="ed-flex"><strong data-clock>Source</strong><span data-kept></span></div>
        <div class="ed-screen" data-view>
          <video preload="metadata" playsinline data-media="screen" muted></video>
          <video preload="metadata" playsinline data-media="main"></video>
          <audio preload="metadata" data-media="mic"></audio><audio preload="metadata" data-media="bed"></audio>
          <p data-welcome>Choose the recording that sets your clock. Then mark a pause or a phrase.</p>
          <canvas data-label-overlay role="img" aria-label="On-screen label" hidden></canvas>
          <span data-sub hidden></span>
        </div>
        <div class="ed-transport">
          <button type="button" class="quiet" data-back aria-label="Previous source frame">−1</button>
          <button type="button" data-play>Play edit</button>
          <button type="button" class="quiet" data-next aria-label="Next source frame">+1</button>
          <label><input type="checkbox" data-raw> Original</label></div>
        <canvas data-bar width="1200" height="62" aria-hidden="true"></canvas>
        <input aria-label="Source frame" type="range" min="0" max="239" value="0" step="1" data-time>
        <div class="ed-key"><span>Primary</span><span>Screen</span><span>Removed</span><span>Mute</span></div>
        <small>Preview follows your decisions. Render to check exact timing and levels.</small>
        ${labelTools(view.canLabel)}
        <div class="ed-extent">${number('from','First frame',plan.from)}${number('to','End (excluded)',plan.to,1)}
          <button type="button" class="quiet" data-full>Full recording</button></div>
        <details data-stems><summary>Sync screen, microphone and music</summary>
          ${track('screen','Second picture','Add screen recording','video')}
          ${track('mic','Speech','Use primary sound')}
          ${track('bed','Music or ambience','No bed')}
          <div class="ed-track">${number('micGain','Speech %',plan.micGain??100,0,200)}${number('bedGain','Bed %',plan.bedGain??18,0,100)}</div>
          <small>Add the offset to the primary frame. Use −24 to start the second recording one second late at 24 fps.
          A microphone replaces primary sound. The bed follows picture cuts. Check loud mixes for clipping.</small>
        </details>
        ${channelReview(saved,view.canCheck)}
      </section>
      <section class="ed-card ed-review" id="ed-words">
        <div class="ed-flex"><h2>Transcript</h2><span data-count></span></div>
        <div class="ed-words" data-words></div>
        <p data-risks role="status"></p>
        <details data-import><summary>Add or correct timed text</summary>
          ${canSpeak?`<button type="button" data-transcribe>Transcribe locally</button>
            <p>Uses the full microphone or primary audio. Check the draft before applying it.</p>`:
            '<p>Local speech recognition is off. You can paste timed text.</p>'}
          <label>Start, end and words in seconds, or paste SRT or WebVTT<textarea data-paste rows="5" placeholder="0.00 1.25 The door opens."></textarea></label>
          <button type="button" data-apply>Apply transcript</button>
          <button type="button" data-reset-text class="quiet">Discard typing</button>
        </details>
        ${pauseReview(saved,view.canListen)}
        <h2>Change a range</h2>
        <div class="ed-select">${number('start','From',0)}${number('end','Until',1,1)}
          <button type="button" data-in class="quiet">Start here</button><button type="button" data-out class="quiet">End after this</button></div>
        <div class="ed-operation">${choose('kind','Action',Object.entries(modes),'cut',e)}
          <label>Reason<input name="why" maxlength="200" placeholder="A repeated take"></label></div>
        <div class="ed-flex"><button type="button" data-change>Apply change</button><button type="button" class="quiet" data-leave hidden>Cancel</button><button type="button" class="quiet" data-undo>Undo</button></div>
        <div data-changes></div>
        <details><summary>Find three short clips</summary>
          <p>Try alternate windows on this edit. Check the start and end for interrupted lines. Save a copy to keep each selection separately.</p>
          <div data-candidates></div><button type="button" class="quiet" data-revert hidden>Restore window</button>
        </details>
      </section>
    </div>
    <div class="ed-save">
      <span role="status" data-status></span>
      ${current?`<button data-save>${saved?'Save next version':'Save edit'}</button>`:`<a href="${base}/${history[0].id}">Open latest v${history[0].version}</a>`}
      ${saved?'<button data-copy class="quiet">Save separate copy</button>':''}
    </div></form>
    <noscript>Enable JavaScript to preview and edit.</noscript>`:`<section class="ed-card"><h2>Bring in a recording</h2>
       <p>Start from a playtest, screen recording or film take. Pin an MP4 or WebM to this project in the Library.
       You can add a second picture and separate WAV or MP3 tracks later.</p>
       <a href="/studio/library">Choose a video in Library →</a></section>`}
    ${printReview(view,base,e)}
    <script type="module" src="/edits/editor.js"></script>
  </div>`;
}

function labelTools(available){
  const options=(key,label,values)=>`<label>${label}<select data-label-${key}>${Object.entries(values).map(
    ([name,text])=>`<option value="${name}">${text}</option>`).join('')}</select></label>`;
  return `<details data-labels>
    <summary>On-screen labels <span data-label-count></span></summary>
    <div class="ed-title-list" data-label-list></div>
    <div class="ed-label-controls">
      <p>Introduce a speaker, place or objective. Each label follows the retained footage.</p>
      <div class="ed-sample" data-label-sample hidden></div>
      <label>Name or place<input type="text" data-label-name placeholder="Penryn Sound" maxlength="42" autocomplete="off"></label>
      <label>Detail (optional)<input type="text" data-label-detail placeholder="Final approach" maxlength="52" autocomplete="off"></label>
      <div class="ed-label-pair">
        ${options('look','Style',looks)}
        ${options('corner','Position',corners)}
        ${options('entry','Entrance',entries)}
        <button type="button" class="quiet" data-label-here>Start here</button>
      </div>
      <div class="ed-label-pair">
        <label>Label starts<input type="number" data-label-from min="0" max="215999"></label>
        <label>Label ends before<input type="number" data-label-to min="1" max="216000"></label>
      </div>
      <small>Use source frames. Play through the shot to check faces, controls and captions.</small>
      <div class="ed-flex">
        <button type="button" data-label-apply>Place label</button>
        <button type="button" class="quiet" data-label-cancel hidden>Discard draft</button>
      </div>
      <p role="status" data-label-status></p>
      ${available?'':'<small>Preview and save here. To render labels, enable FFmpeg and a local film browser on the Studio host.</small>'}
    </div>
  </details>`;
}

function channelReview(saved,available){
  const side=saved?.edit.plan.micChannel??'';
  const label=side==='left'?'Left in both':side==='right'?'Right in both':'As recorded';
  const button=(key,name)=>`<button type="button" class="quiet" data-ear-${key} aria-pressed="false">${name}</button>`;
  const meter=(key,name)=>`<div class="ed-level">
    <strong>${name}</strong><span aria-hidden="true"><i data-ear-${key}-bar></i></span><span data-ear-${key}-level></span>
  </div>`;
  return `<details data-channels>
    <summary>Check left and right <span data-ear-current>${label}</span></summary>
    <input type="hidden" name="micChannel" value="${side}">
    ${!saved?'<p>Save this edit to listen for a voice that only comes through one ear.</p>':
      !available?'<p>Enable local FFmpeg on the Studio host to compare the two sides.</p>':`
    <p data-ear-blocked hidden>Save your other changes or undo them to check this recording.</p>
    <div data-ear-ready>
      <p>${saved.edit.plan.mic?'Separate microphone':'Primary sound, including any music in the recording'} · Up to four seconds at the playhead, before volume changes.</p>
      <button type="button" data-ear-prepare>Load sound here</button>
      <div data-ear-player hidden>
        <div class="ed-levels">
          <small data-ear-time></small>
          ${meter('left','Left')}
          ${meter('right','Right')}
          <small data-ear-peaks></small>
        </div>
        <div class="ed-sides" role="group" aria-label="Listen on headphones">
          ${button('original','As recorded')}
          <button type="button" class="quiet" data-ear-stop disabled>Stop</button>
          ${button('left','Left in both')}
          ${button('right','Right in both')}
        </div>
        <small>Choosing one side drops the other throughout this edit. Keep both for two speakers or stereo ambience. A separate music track stays stereo.</small>
        <button type="button" data-ear-use disabled>Play a side to choose it</button>
      </div>
    </div>`}
    <p data-ear-status role="status"></p>
    <button type="button" class="quiet" data-ear-reset${side?'':' hidden'}>Restore original channels</button>
  </details>`;
}

function pauseReview(saved,available){
  if(!saved)return '<small>Save an edit with timed words to compare pauses where local FFmpeg is enabled.</small>';
  if(!available)return '<small>Enable local FFmpeg on the Studio host to compare pauses.</small>';
  return `<details data-pauses hidden>
    <summary>Hear a shorter pause <span data-pause-count></span></summary>
    <p data-pause-blocked hidden>Save your changes or undo them to compare the saved mix.</p>
    <div data-pause-ready>
      <p>Gaps between words can hold music or action. Listen for a breath, a consonant or a game cue before you trim.</p>
      <div class="ed-flex">
        <button type="button" class="quiet" data-pause-prev aria-label="Previous pause">←</button>
        <span data-pause-where></span>
        <button type="button" class="quiet" data-pause-next aria-label="Next pause">→</button>
        <button type="button" class="quiet" data-pause-find>Show in video</button>
      </div>
      <p data-pause-words dir="auto"></p>
      <button type="button" data-pause-prepare>Load this pause</button>
      <div data-pause-player hidden>
        <figure>
          <div class="ed-wave" dir="ltr"><canvas data-pause-wave role="img" aria-label="Audio level across the pause"></canvas><i data-pause-cursor aria-hidden="true" hidden></i></div>
          <figcaption>The cut removes everything between the two lines, including music and effects.</figcaption>
        </figure>
        <div class="ed-flex">
          <label>Leave on each side
            <select data-pause-pace>
              <option value="quick">Quick · ⅛ s</option>
              <option value="natural" selected>Natural · ¼ s</option>
              <option value="roomy">Roomy · ½ s</option>
            </select>
          </label>
          <span data-pause-times></span>
        </div>
        <div class="ed-flex">
          <button type="button" data-pause-original class="quiet" aria-pressed="false">A · Current</button>
          <button type="button" data-pause-short class="quiet" aria-pressed="false">B · Shorter</button>
          <button type="button" data-pause-stop class="quiet" disabled>Stop</button>
        </div>
        <button type="button" data-pause-apply disabled>Use shorter pause</button>
        <small>Adds one picture and sound cut. Undo or save a new edit below.</small>
      </div>
      <p role="status" data-pause-status></p>
    </div>
  </details>`;
}
