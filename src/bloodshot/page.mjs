import {studyPicker} from './craft-page.mjs';
import {picturePanel} from './picture-panel.mjs';
import {previewPanel} from './preview-panel.mjs';
import {numbered} from './project.mjs';
import {timestamp} from '../workspace/caption-text.mjs';

const tally=(count,singular,plural=singular+'s')=>count+' '+(count===1?singular:plural);

function bringBack(cut,path,stamp,e){
  const title=('Bloodshot · '+cut.title).slice(0,100).toWellFormed();
  return `<details class="bs-round" id="compare" data-br-desk data-url="${path}/bloodshot" data-stamp="${stamp}">
    <summary>Compare an edited Bloodshot project</summary>
    <p>Bring back a change to shot order, in points or duration. Keep all original shots, the Studio marker and a continuous picture track. Finish changes to sound, effects and layers in Bloodshot.</p>
    <p>Choose only the edited project JSON from a fresh export of this cut. Studio checks it against the pinned media. No video files are uploaded.</p>
    <label>Edited project<input type="file" accept=".json,application/json" data-br-file></label>
    <p data-br-status role="status"></p>
    <div data-br-review hidden>
      <div class="br-heading"><h2 tabindex="-1" data-br-heading>Compare at the same frame</h2><strong data-br-stats></strong></div>
      <label>Change to inspect<select data-br-change></select></label>
      <p data-br-difference></p>
      <div class="br-pair">
        ${['Original','Bloodshot'].map((name,i)=>`<section>
          <h3>${name}</h3><video playsinline preload="metadata" muted aria-label="${name} frame" data-br-screen="${i}"></video>
          <p data-br-info="${i}"></p>
        </section>`).join('')}
      </div>
      <div class="br-slider">
        <button class="quiet" type="button" data-br-earlier aria-label="Compare one frame earlier">−1</button>
        <label><output data-br-frame></output>
          <input type="range" step="1" min="0" aria-label="Compare cut frame" data-br-seek></label>
        <button type="button" class="quiet" data-br-later aria-label="Compare one frame later">+1</button>
      </div>
      <p class="muted">The stills use Studio’s source movies. Different source rates or a browser seek can affect the picture. Check the rendered cut at speed.</p>
      <form data-br-form>
        <label>Name the new cut<input type="text" maxlength="100" required value="${e(title)}" data-br-title></label>
        <label data-br-options><input type="checkbox" data-br-tracks> Keep Studio’s narration, cues and captions at their original times</label>
        <p data-br-warning></p>
        <p>The original clip sound travels with each shot. Your source cut, Director notes and approvals remain in place.</p>
        <button type="submit" class="action" data-br-save>Save a separate cut</button>
        <p data-br-failure role="status"></p>
      </form>
    </div>
  </details>`;
}

export function exportPage(p,saved,plan,stamp,e,preview,rooms){
  const {cut,clips,narration,audioCues,captions}=saved;
  const {size,frames,rate,timeline,exact}=plan;
  const path='/studio/projects/'+p+'/content/cuts/'+cut.id;
  const used=[...new Set(clips.map(c=>c.version_id))];
  const index=row=>used.indexOf(row.version_id);
  const sound=narration||audioCues.length;
  const voice=narration?'Narration · '+narration.title:'';
  const group=clips.map((clip,i)=>{
    const shot=timeline[i];
    const n=index(clip);
    return `<li class="bs-take" data-bs-row>
      <b>${String(i+1).padStart(2,'0')}</b>
      <div><strong>${e(clip.title)}</strong><p>${e(clip.label)} · Source ${n+1}${clips.findIndex(c=>c.version_id===clip.version_id)!==i?' · Reused':''}</p>
      <p>${timestamp(clip.start_ms)} → ${timestamp(clip.end_ms)}</p></div>
      <div class="bs-time"><b>f${shot.at} – f${shot.at+shot.duration-1}</b><p>${shot.duration} frames</p></div>
    </li>`;
  }).join('');
  const input=clip=>`/studio/library/assets/${clip.asset_id}/versions/${clip.version_id}/preview`;
  const origin=room=>room?` data-room-url="/studio/projects/${p}/places/${e(room.key)}/layout#film-${e(room.id)}-"
    data-room-frames="${room.frames}" data-room-take="Layout v${room.layout} · Film ${room.version}"`:'';
  const rail=timeline.map((shot,i)=>`<button type="button" class="bs-band quiet bs-tone-${index(clips[i])%6}" data-bs-shot="${i}"
      aria-label="Shot ${i+1} · ${e(clips[i].title)} · f${shot.at}" aria-pressed="${i===0}" data-bs-path="${input(clips[i])}"
      data-in="${shot.in}" data-start="${shot.at}" data-length="${shot.duration}"${origin(shot.room)}>
      <strong>${numbered('',i)}</strong><span>f${shot.at}</span></button>`).join('');
  const track=timeline.map((s,i)=>`<rect class="bs-tone-${index(clips[i])%6}" x="${s.at}" width="${s.duration}" height="7"/>`).join('');
  const cues=audioCues.map(c=>`<li>${e(c.title)} · ${timestamp(c.at_ms)} · ${c.level}%</li>`).join('');
  return `<article class="bs" data-bloodshot>
    <a class="back" href="${path}#timeline">← Back to the cut</a>
    <header><div><p class="eyebrow">Content Studio / Bloodshot</p>
      <h1>${e(cut.title)}</h1>
      <p>${tally(clips.length,'shot')} · ${frames} frames · ${(frames/rate).toFixed(2)} s · ${size.join(' × ')}</p></div>
      <nav aria-label="Timeline frame rate">${[24,30].map(n=>`<a href="${path}/bloodshot?rate=${n}" ${n===rate?'aria-current="page"':''}>${n} fps</a>`).join('')}</nav></header>
    <section class="bs-picture" data-bs-deck data-rate="${rate}" aria-label="Check source trims">
      <div class="bs-monitor">
        <video playsinline preload="metadata" data-bs-screen aria-label="Original footage"></video>
        <div class="bs-controls">
          <p class="eyebrow" data-bs-heading></p>
          <h2 data-bs-title></h2>
          <p>Source preview · Original sound</p>
          <label><output data-bs-clock></output>
            <input type="range" aria-label="Project frame in this shot" data-bs-frame step="1"></label>
          <div class="bs-transport">
            <button type="button" class="quiet" aria-label="One frame back" data-bs-back>−1</button>
            <button type="button" class="action" data-bs-play>Play trim</button>
            <button type="button" class="quiet" aria-label="One frame forward" data-bs-next>+1</button>
          </div>
          ${timeline.some(s=>s.room)?`<div data-bs-camera class="bs-camera" hidden>
            <a data-bs-room target="_blank" rel="noopener noreferrer">Open saved camera ↗</a>
            <span data-bs-location></span>
            <small>In Saved movies, open this frame in Film to try the original camera or walk from there.</small>
          </div>`:''}
          <p data-bs-error role="status"></p>
        </div>
      </div>
      <p>Choose a shot to inspect its trim</p>
      <svg class="bs-map" viewBox="0 0 ${frames} 7" preserveAspectRatio="none" aria-hidden="true">${track}</svg>
      <div class="bs-rail">${rail}</div>
    </section>
    ${preview?picturePanel('/studio/projects/'+p,frames,rate,timeline,e,rooms):''}
    ${preview?previewPanel(frames,rate,sound,!!captions,true):''}
    ${studyPicker('/studio/projects/'+p,e,false)}
    ${bringBack(cut,path,stamp,e)}
    <div class="bs-columns">
      <section><h2>Check the cut</h2>
        <p>Frame numbers start at zero. The last frame shown belongs to that shot.</p>
        ${!exact?'<p class="bs-warn">Some trims fall between frames. The export rounds the cut boundaries on the Studio clock. Compare the pictures at each join.</p>':''}
        <ol class="bs-list">${group}</ol>
      </section>
      <section class="bs-package">
        <h2>Edit in Bloodshot</h2>
        <p>Open a copy with independent trims and a marker for each shot. Studio keeps the original cut.</p>
        <form method="post" action="${path}/bloodshot" data-bs-export>
          <input type="hidden" name="stamp" value="${stamp}">
          <input type="hidden" name="rate" value="${rate}">
          <strong>Included · ${tally(used.length,'video source')}</strong>
          ${sound?`<label><input type="checkbox" name="audio" value="include" checked> Include separate sound tracks</label>
            <ul>${voice?`<li>${e(voice)}</li>`:''}${cues}</ul>
            <p>Check the levels and fades after export.</p>`:''}
          ${captions?`<label><input type="checkbox" name="captions" value="include"> Include ${tally(captions.cues.length,'caption')} as SRT and WebVTT</label>`:''}
          <p class="bs-warn">Private ZIP with complete originals. Unused footage, embedded sound and file metadata travel too. Check rights before sharing.</p>
          <button class="action" data-bs-get>Download editable cut ↓</button>
          <small>Project v1 · Bloodshot 0.1.1 and 0.1.2 · Files verified on download</small>
        </form>

        <details><summary>How to open the cut</summary>
          <p>Extract the folder. With the <a href="https://github.com/anomalyco/bloodshot/releases/tag/v0.1.2" rel="noopener noreferrer" target="_blank">Linux or Apple Silicon CLI</a> and FFmpeg 8 or newer, open a terminal there and run</p>
          <code>bloodshot project validate cut.json</code>
          <code>bloodshot project render cut.json -o review.mp4</code>
          <p>Keep the media folder next to the project. Read me.md lists the shot markers and frames to check. Windows users can use a configured Linux workstation.</p>
          ${preview?'':'<p>For local previews, set GAMEBRAIN_LOCAL_FFMPEG to 1 and GAMEBRAIN_BLOODSHOT to a trusted 0.1.2 or 0.1.1 executable. On Windows, also configure GAMEBRAIN_BLOODSHOT_WSL and GAMEBRAIN_BLOODSHOT_WSL_USER.</p>'}
        </details>
      </section>
    </div>
  </article><script type="module" src="/bloodshot/monitor.mjs"></script>`;
}
