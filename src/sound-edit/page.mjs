import {maxAudio} from './file.mjs';
import {stems} from './mix.mjs';

function actions(team,base,e){
  const open=team?'/' + team.id:'?job=soundpost';
  const link=`<a href="${base}/workspace${open}">${team?'Review workflow':'Ask the sound team'} →</a>`;
  if(!team?.groups.length)return `<div class="se-ask">${link}
    <span>${team?'Finish one full sound crew run to see its notes here.':'Protect the words, perform the contact and plan a listening check.'}</span></div>`;
  return `<details class="se-coach" data-se-team>
    <summary>Sound team · 6 proposals</summary>
    <div class="se-flex">${link}
      ${team.groups.length>1?`<label>Team run <select data-se-run>${team.groups.map((_,i)=>`<option value="${i}">${i?'Earlier '+i:'Latest'}</option>`).join('')}</select></label>`:''}
      <span>The team had a written brief. Listen for yourself before keeping a change.</span>
    </div>
    ${team.groups.map((group,i)=>`<div class="se-suggestions" data-se-group="${i}"${i?' hidden':''}>
      ${group.map(seat=>`<details><summary>${e(seat.step)}<small>${e(seat.role)}</small></summary>
        ${seat.lines.map(line=>`<p${line.fixed?' class="se-fixed"':''} dir="auto">${line.fixed?'<b>Fixed by you</b> ':line.review?'<b>Try this</b> ':''}${e(line.value)}</p>`).join('')}
      </details>`).join('')}
    </div>`).join('')}
  </details>`;
}
const btn=(id,label,attr='')=>`<button type="button" class="quiet" data-se-${id} ${attr}>${label}</button>`;
const num=(key,label,min,max,step=1)=>`<label>${label}<input type="number" min="${min}" max="${max}" step="${step}" data-se-${key} required></label>`;
const toggle=(key,label)=>`<label class="se-tick"><input type="checkbox" data-se-${key}>${label}</label>`;
const coordinates=(key,label)=>`<fieldset data-se-position="${key}"><legend>${label}</legend>
  ${num(key+'-x','Right · m',-10,10,.1)}${num(key+'-z','Forward · m',-10,10,.1)}
  ${num(key+'-wall','Blocked %',0,100)}</fieldset>`;

export function soundEdit(view,e){
  const {project,team,audio,video,guide,canPin}=view;
  const base='/studio/projects/'+project.id;
  const menu=(rows,selected,limit=Infinity)=>rows.map(row=>`<option value="${e(row.url)}"${row.id===selected?' selected':''}${row.bytes>limit?' disabled':''}>${e(row.name)}${row.bytes>limit?' · too large':''}</option>`).join('');
  return `<section class="se" data-sound-edit data-path="${base}/content/sounds/edit">
    <header class="se-heading">
      <div><a href="${base}/content">← Content Studio</a><h1>Sound edit</h1></div>
      <div class="se-flex">${btn('open','Open edit')}${btn('save','Save edit','disabled')}
        <input type="file" hidden data-se-file accept=".gbsound">
        <a href="${base}/content/sounds">Make an effect</a>
      </div>
    </header>
    ${actions(team,base,e)}
    <div class="se-bar">
      <div class="se-flex">
        <button data-se-play class="action" disabled>Play</button>
        ${btn('home','Start')}${btn('prev','‹','aria-label="Previous frame"') }${btn('next','›','aria-label="Next frame"')}
        <output data-se-now aria-live="off"></output>
      </div>
      <div class="se-flex">${toggle('repeat','Loop')}${toggle('mono','Mono')}${toggle('silent','Mute all')}
        ${btn('undo','Undo','disabled')}
      </div>
    </div>
    <div class="se-stage">
      <div class="se-main">
        <div class="se-monitor">
          <video muted playsinline data-se-picture aria-label="Guide movie, sound muted" hidden></video>
          <canvas width="1160" height="350" data-se-meter aria-label="Mix waveform and current frame"></canvas>
          <div class="se-captions" data-se-caption-view hidden></div>
          <div class="se-welcome" data-se-welcome>
            <h2>Put a sound on a frame</h2>
            <p>Add a voice, footstep or room tone. Use a movie for timing, or start with sound alone.</p>
            <button class="action" type="button" data-se-first-audio>Open audio</button> ${btn('first-record','Record here')}
          </div>
        </div>
        <div class="se-picture-row">
          <label>Muted picture<select data-se-video>
            <option value="">No movie</option>${menu(video,guide?.id)}</select></label>
          ${btn('local-video','Open video')}<input type="file" accept="video/mp4,video/webm" data-se-video-file hidden>
          ${num('fps','FPS',1,60)}${num('frames','Frames',1,1800)}
        </div>
        <p data-se-film-info></p>
        <div class="se-tracks">
          <div class="se-ruler"><span>Tracks</span><input data-se-time aria-label="Current frame" type="range" min="0" step="1" value="0"></div>
          <div data-se-lanes></div>
          <div class="se-add">
            <label>Add at playhead<select data-se-kind>${stems.map(k=>`<option>${k}</option>`).join('')}</select></label>
            <label>Project audio<select data-se-choice>
              <option value="">${audio.length?'Choose a pinned sound':'No pinned sounds yet'}</option>${menu(audio,null,maxAudio)}
            </select></label>
            ${btn('insert','Add','disabled')}${btn('local','Open audio')}
            ${btn('record','Record here')}
            <input type="file" data-se-audio-file hidden accept="audio/wav,audio/mpeg,audio/mp4,audio/ogg,audio/webm">
          </div>
          <p>Up to 8 mono or stereo tracks · 30 seconds each · 12 MiB per file. Use audio you have permission to edit.</p>
        </div>
        <output class="se-status" data-se-status role="status">Local edit · Open files stay on this device.</output>
        <section class="se-output">
          <h2>Mix and export</h2>
          <p data-se-readout></p>
          <div class="se-flex">
            ${btn('bounce','Download WAV','disabled')}
            ${btn('stem','Selected track WAV','disabled')}
            ${btn('sheet','Cue sheet','disabled')}${btn('vtt','Captions','disabled')}
          </div>
          <p>Exports follow the picture clock. Mono, solo and Mute all affect monitoring only. Muted tracks stay out of the full mix.</p>
          ${canPin?`<form class="se-flex" data-se-pin>
            <label>Save to Library<input data-se-title required maxlength="100" placeholder="Mix title"></label>
            <button type="submit" class="action" disabled data-se-send>Pin stereo mix</button>
            <a data-se-saved target="_blank" rel="noopener" hidden>Open pinned WAV →</a>
          </form>
          <p>Pin sends just the mix and title to your private project. Check rights and credits before release.</p>
          <div class="se-flex" data-se-for-game hidden>
            <label>Use the mix on an action<select data-se-game>
              ${(view.levels??[]).map(row=>`<option value="${base}/levels/${row.id}">${e(row.title)} · v${row.version}</option>`).join('')}
              ${[['','platformer'],['stealth','stealth level'],['shooter','first-person level'],['quest','quest'],['life','household'],['voxel','island']].map(([k,label])=>`<option value="${base}/levels${k?'?genre='+k:''}">New ${label}</option>`).join('')}
            </select></label>
            <a target="_blank" rel="noopener" data-se-to-level>Set action sounds ↗</a>
          </div>
          ${view.canPrint?`<div class="se-print">
            <h3>Movie with sound</h3>
            <p data-se-plan></p>
            <button type="button" class="action" data-se-print disabled>Print MP4</button>
            <p data-se-progress role="status"></p>
            <div data-se-print-result hidden>
              <h4 data-se-printed></h4>
              <video data-se-screen preload="metadata" controls playsinline aria-label="Last printed movie with sound"></video>
              <div class="se-flex"><a data-se-download>Download MP4</a><a target="_blank" rel="noopener" data-se-movie-pin>Open print in Library ↗</a></div>
            </div>
          </div>`:'<p>To print a movie with sound, enable local film printing on this Studio host.</p>'}`:''}
          <p><b>Save edit</b> downloads a .gbsound file with all decoded audio, even muted and trimmed parts. Keep it private. Reopen the movie separately.</p>
        </section>
      </div>
      <aside class="se-inspector">
        <div data-se-empty>
          <h2>Listen for a change</h2>
          <ol><li>Start with the original voice. Keep the breath that tells you how the speaker feels.</li>
            <li>Pause on contact. Add a Foley track at this frame.</li>
            <li>Turn on Place in space. Compare the same sound up close and beyond a wall.</li></ol>
          <p>Use a comfortable playback level. Waveforms scale to show detail. Check the peak readout for level.</p>
        </div>
        <div data-se-edit hidden>
          <div class="se-flex"><h2 data-se-selected></h2>${btn('duplicate','Duplicate')}${btn('remove','Remove')}</div>
          <p data-se-duration></p>
          <label>Caption for this sound<input type="text" maxlength="120" data-se-caption placeholder="[Latch clicks]"></label>
          <p>Captions last at least a second when the edit allows. Try Mute all to see what the listener could miss.</p>
          <div class="se-flex">${toggle('mute','Mute')}${toggle('solo','Solo')}
            ${btn('spot','Start here')}${btn('find','Go to start')}</div>
          <div class="se-grid">
            ${num('at','Start frame',0,1799)}${num('in','Trim in',0,1800)}${num('length','Length',0,1800)}
            ${num('inFade','Fade in',0,1800)}${num('outFade','Fade out',0,1800)}${num('level','Gain · dB',-60,12)}
          </div>
          <p>Frame 0 starts the picture. Trim, length and fades are in frames. Length 0 plays the rest of the source up to the cut.</p>
          <div class="se-flex">${toggle('space','Place in space')}</div>
          <div data-se-field hidden>
            <div class="se-flex">${toggle('move','Move during the sound')}</div>
            <div class="se-flex" data-se-points hidden>
              ${btn('first','Set start','aria-pressed="true"')}${btn('last','Set end','aria-pressed="false"')}
            </div>
            <canvas width="560" height="440" data-se-map aria-label="Sound position relative to a listener facing up"></canvas>
            <output data-se-location></output>
            <p>Tap the map or edit metres below. You face up at the center. A step to the left is negative. Spatial tracks use a mono source.</p>
            ${coordinates('from','Start')}${coordinates('to','End')}
            <p>Blocked softens and filters the sound. Try the doorway at both distances. This is a stereo preview.</p>
          </div>
        </div>
      </aside>
    </div>
    <dialog data-se-booth aria-labelledby="se-rec-title">
      <div class="se-flex"><h2 id="se-rec-title">Record a take</h2>${btn('record-close','Discard and close')}</div>
      <p data-se-record-where></p>
      <video data-se-record-film hidden muted playsinline aria-label="Muted guide"></video>
      <p>Record your own voice, a footstep or a prop. Only record people who agree. The microphone stays on this device.</p>
      ${toggle('count','Two-second count-in')}
      <meter aria-label="Microphone level" min="0" max="1" high=".95" optimum=".6" data-se-record-meter></meter>
      <p data-se-record-note role="status"></p>
      <div class="se-flex"><button class="action" type="button" data-se-record-start>Start recording</button>
        ${btn('record-stop','Stop and add','hidden')}
      </div>
      <p>Stopping adds a mono track at the playhead. Check sync and adjust the start frame for device delay. Save the edit to keep it.</p>
    </dialog>
    <script type="module" src="/sound-edit/editor.mjs"></script>
  </section>`;
}
