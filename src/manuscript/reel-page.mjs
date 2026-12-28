import {confirmedService} from '../subscriptions/page.mjs';
import {mixChecks} from './mix-checks.mjs';
import {mixPath} from './mix-review.mjs';
import {listeningKey} from './listening-copy.mjs';
import {noteForm} from './listening-page.mjs';
import {portableMediaLimit} from '../portable-film.mjs';
import {soundChanges} from './reel-sound.mjs';

function tryInFilm(root,links,e){
  if(!links)return '';
  const {side,action,path,missionId,wait,changed,choices}=links;
  const go=(uri,label)=>`<a href="${e(root+uri)}" target="_blank" rel="noopener">${label} ↗</a>`;
  return `<details class="ms-mix-cut" data-mix-cut>
    <summary>Try either mix on ending ${side}</summary>
    <p>${wait?'The timer selected':'You chose'} “<bdi>${e(action)}</bdi>”.</p>
    ${changed?'<p>The approved take or a pinned film has changed. Check the original note before making a new cut.</p>':
      `<p>The opening and other ending stay the same. Opening a review leaves your saved movie alone.</p>
      ${choices.map(({mix,at,url,current,compare,duplicate})=>`<div class="ms-line">
        ${duplicate?`Mix ${mix} is already used elsewhere in the cut.`:
          go(url,`Try mix ${mix} · F${at}`)}
        ${current?'<small>Original sound</small>':''}
        ${compare?go(compare,'Compare saved cuts'):''}
      </div>`).join('')}`}
    <div class="ms-line">${go(path,'Original note')}${go('/missions/'+missionId,'Sound discussion')}</div>
  </details>`;
}

function mixNotes(root,listening,e){
  if(!listening)return '';
  const {mix,frame,pair,subject,post}=listening;
  const link=(token,label)=>token?`<a href="${e(root+mixPath(subject,token))}">${label}</a>`:'';
  const checks=mixChecks(listening.check);
  function test(role){
    const item=checks[role];
    return item?`<button type="button" class="quiet" data-try-mix="${item.from}">${item.label} · ${mix}</button>`:'';
  }
  const replies=post?.replies.map(({author,body,reply_service,testRole},i)=>`<details data-mix-reply${i===0?' open':''}>
    <summary>${e(author)}</summary>
    ${confirmedService({reply_service},e)}
    <p dir="auto">${e(body)}</p>
    ${test(testRole)}
  </details>`).join('');
  return `<section class="ms-mix-notes" data-mix-notes data-key="${pair}" data-side="${mix}" data-frame="${frame}">
    <div class="ms-line">
      <strong>${post?'Mix notes':'Listening mark'} · ${mix} · F${frame}</strong>
      <button type="button" class="quiet" data-return-mark>Go to mark</button>
    </div>
    ${tryInFilm(root,listening.links,e)}
    ${post?.mission?`${replies||'<p>No replies yet. Open the mission to follow the crew.</p>'}
      <details><summary>My question</summary><p dir="auto">${e(post.body)}</p></details>
      <a href="${root}/missions/${e(post.mission)}" rel="noopener" target="_blank">Open mission ↗</a>`:
      post?`<p dir="auto">${e(post.body)}</p>`:''}
    ${post?.older||post?.newer?`<div class="ms-line">${link(post.older,'Earlier note') }${link(post.newer,'Later note')}</div>`:''}
  </section>`;
}

function listenPanel({base,root,board,source,selected,history,timing,canCopy,moon,listening},e){
  const number=history.length-history.indexOf(selected);
  const choices=history.flatMap((other,i)=>{
    if(other===selected||other.report.quality!==selected.report.quality)return [];
    const changes=soundChanges(selected.choices,other.choices,timing);
    if(!changes.length)return [];
    return [`<option value="/studio/library/assets/${other.assetId}/versions/${other.versionId}/preview"
      ${(listening?.b??moon?.other)===other.versionId?'selected ':''}${other.pinned?'data-pinned ':''}data-pair="${listeningKey(board.id,selected,other)}" data-version="${other.versionId}"${selected.pinned&&other.pinned&&selected.size+other.size<=portableMediaLimit?' data-downloadable="1"':''}
      data-changes="${e(JSON.stringify(changes))}">Rehearsal ${history.length-i}</option>`];
  });
  if(!choices.length)return '';
  return `<dialog class="ms-listen" aria-labelledby="compare-rehearsals" data-reel-listen data-frames="${timing.at(-1).end}">
    <div class="ms-heading">
      <h2 id="compare-rehearsals">Compare sound</h2>
      <button type="button" class="quiet" autofocus data-back>Close</button>
    </div>
    <div class="ms-listen-body">
    <div class="ms-mix-player">
    <div class="ms-listen-stage"></div>
    <div class="ms-listen-switch" role="group" aria-label="Soundtrack">
      <button type="button" data-mix="0" aria-pressed="true"><strong>A</strong> Rehearsal ${number}</button>
      <button type="button" data-mix="1" aria-pressed="false"><strong>B</strong> <span></span></button>
    </div>
    <div class="ms-line">
      <label${choices.length===1?' hidden':''}>Compare A with
        <select data-compare-with>${choices.join('')}</select>
      </label>
    </div>
    <div class="ms-mix-step" role="group" aria-label="Find a frame">
      <button type="button" class="quiet" data-mix-step="-1" aria-label="Previous frame">−1</button>
      <span data-position></span>
      <button type="button" class="quiet" data-mix-step="1" aria-label="Next frame">+1</button>
    </div>
    <p data-mix-status role="status"></p>
    </div>
    <div class="ms-mix-actions">
    ${mixNotes(root,listening,e)}
    ${selected.pinned&&!source.changed?`<div class="ms-mix-talk" hidden>
      <a data-mix-crew data-base="${root}/canvas?studioWork=mix.${board.id}.${selected.versionId}." target="_blank" rel="noopener">Discuss this frame ↗</a>
      <small>Preview the crew’s questions or leave a private note. Your draft and any listener’s note stay here.</small>
    </div>`:''}
    <div data-differences></div>
    <small>Switch at the same frame. Replay starts up to half a second before each change. Closing returns to your original edit.</small>
    ${canCopy&&!source.changed?`<details class="ms-listening-copy">
      <summary>Take both mixes offline</summary>
      <form method="post" action="${base}/listen" target="_blank" rel="noopener" data-listening-copy>
        <input type="hidden" name="a" value="${selected.versionId}">
        <input type="hidden" name="b" value="">
        <p data-copy-hint></p>
        <button type="submit" class="quiet" data-save-copy disabled>Download listening copy</button>
      </form>
    </details>`:''}
    ${noteForm()}
    </div>
    </div>
  </dialog>`;
}

function soundLesson(base,history,selected){
  const latest=history[0];
  return `<aside class="ms-moon" aria-label="Sound exercise">
    <p>Play each mix from the start. Does the moon feel heavier when you can hear the thread?</p>
    <div class="ms-line">
      <button type="button" class="quiet" data-contact hidden>See the snip · F72</button>
      <button type="button" class="quiet" data-soften hidden>Try a softer thread</button>
      ${latest!==selected?`<a href="${base}?print=${latest.versionId}#film">Open your latest mix</a>`:''}
    </div>
    <details>
      <summary>How six agents shaped the cut</summary>
      <p>The brief fixed the ending. The moon has to reach the floor while its shadow waits at the window.</p>
      <p>The screenwriter wanted the relief to feel bittersweet. The director broke it into three shots. The storyboard artist put the hand and thread in the same picture.</p>
      <p>The sound designer asked for a rustle, a snip and silence. The editor gave the middle shot 75 frames to let the tension build. The continuity specialist proposed hearing the snip alone.</p>
      <p>These are saved suggestions from a local OpenBot crew. The miniature was staged separately in Blender. The scissors start at frame 41 of shot two, so their loudest sound meets the closing blades on film frame 72.</p>
    </details>
  </aside>`;
}

function playableOpening(root,base,board,version,frames){
  return `<details class="ms-handoff" data-handoff data-story="${root}/story-lab" data-base="${base}" data-board="${board}" data-print="${version}" hidden>
    <summary>Let the player choose</summary>
    <div class="ms-line">
      <button type="button" class="quiet" data-stop-here hidden>Pause here</button>
      <label>Keep through frame <input type="number" inputmode="numeric" min="0" max="${frames-1}" step="1" required></label>
      <button type="button" class="quiet" aria-label="Previous opening frame" data-step="-1">−1</button>
      <button type="button" class="quiet" aria-label="Next opening frame" data-step="1">+1</button>
    </div>
    <p data-hold></p>
    <label hidden>Approved scene<select dir="auto"></select></label>
    <p data-actions dir="auto" hidden></p>
    <p role="status"></p>
    <a data-review-choice target="_blank" rel="noopener" class="action" hidden>Review playable cut ↗</a>
    <div class="ms-line">
      <a data-write-choice href="${root}/story-lab/moment" target="_blank" rel="noopener">Draft a choice ↗</a>
      <button type="button" class="quiet" data-recheck>Check again</button>
    </div>
  </details>`;
}

function screening({root,selected,latest,source,boardPath,history,timing,board,base,moon,workshop},e){
  if(!selected)return '';
  const {assetId,versionId,pinned,placed,report}=selected;
  const file=`/studio/library/assets/${assetId}/versions/${versionId}`;
  const short=timing.some(s=>s.endMs-s.startMs<100);
  const pictures=selected.choices.map(k=>k.picture??k);
  const count=pictures.filter(k=>typeof k==='string'&&k!=='card').length;
  const clips=pictures.filter(k=>k.clip).length;
  const sound=pictures.some(k=>k.sound),cues=selected.choices.filter(k=>k.effect).length;
  const tracks=[...(sound?['Clip sound']:[]),...(cues?[cues+(cues===1?' sound cue':' sound cues')]:[])];
  return `<section id="film" data-film-output>
    <p class="ms-kicker">Rehearsal ${history.length-history.indexOf(selected)} · Private</p>
    <div class="ms-opening-review">
      <div>
        <video controls playsinline preload="metadata" aria-label="Private film rehearsal" src="${file}/preview"></video>
        <div class="ms-cuts" role="group" aria-label="Review each cut">
          ${timing.map(({start},i)=>`<button class="quiet" data-film-frame="${start}" type="button" disabled>0${i+1} · F${start}</button>`).join('')}
        </div>
        <button type="button" class="quiet" data-compare-sound hidden>Compare sound</button>
      </div>
      ${source.standalone&&pinned?playableOpening(root,base,board.id,versionId,report.frames):''}
    </div>
    ${moon?soundLesson(base,history,selected):''}
    ${board.shots.map((s,i)=>`<p hidden data-quote="${timing[i].start}" dir="auto">${e(s.picture)}</p>`).join('')}
    <p>${report.frames} frames · 24 fps · ${report.quality??'720p'} · ${count} ${count===1?'still':'stills'}
      ${clips?' · '+clips+(clips===1?' clip':' clips'):''} · ${tracks.join(' · ')||'Silent'}</p>
    <div class="ms-line"><a href="${file}/download">Download MP4</a>
      ${source.standalone?'':`<a href="${root}/manuscript/${source.revision}/compare?board=${board.id}&amp;print=${versionId}">Compare this rehearsal</a>`}
      <a href="/studio/library/assets/${assetId}#version-${versionId}">${pinned?'Library version':'Pin again'}</a>
      ${pinned?`<a href="${root}/content/recordings?source=${versionId}">Edit recording</a>`:''}
    </div>
    ${workshop?`<form method="post" action="${base}/workshop" target="_blank" rel="noopener" data-moon-set>
      <input type="hidden" name="version" value="${versionId}">
      <p>Open rehearsal ${history.length-history.indexOf(selected)} in Blender. The ZIP has the editable set, three cameras and the original sounds. It uses the saved timing and levels. Make a rehearsal first to include draft changes.</p>
      <button type="submit" class="quiet">Get Blender set</button>
    </form>`:''}
    ${placed?`<a class="action" href="${boardPath}/${placed}#sequence-actions">Open placed shots · Board v${placed}</a>`:
      source.changed?'':!pinned?'<p>Pin the rehearsal again to use it in the editor.</p>':
      latest!==1?'<p>The storyboard has newer edits. This rehearsal stays separate. Open it in the recording editor.</p>':
      short?'<p>A shot is shorter than the 0.1 s minimum for a rough cut. Use the complete film in the recording editor.</p>':
      `<form method="post" action="${base}/place">
        <input type="hidden" name="version" value="${versionId}">
        <p>Place this video as three timed clips on board v2. From there you can create a rough cut. Keep the source pictures and footage pinned.</p>
        <button class="action" type="submit">Place shots on storyboard</button>
      </form>`}
    ${history.length>1?`<details><summary>All rehearsals · ${history.length}</summary>
      ${history.map((row,i)=>`<div><a href="${base}?print=${row.versionId}#film"${row===selected?' aria-current="page"':''}>
        Rehearsal ${history.length-i} · ${row.report.quality??'720p'} · ${row.choices.map(historyItem).join(' / ')}</a></div>`).join('')}
    </details>`:''}
  </section>`;
}

function trim(i,choice,count){
  return `<div data-clip-trim data-length="${count}" hidden>
    <div class="ms-line">
      <label>Start frame
        <input type="number" min="0" max="999999" step="1" name="from${i+1}" value="${choice?.from??0}"
          required data-lock disabled aria-describedby="clip-range-${i}">
      </label>
      <button type="button" class="quiet" data-start-here data-lock disabled>Start here</button>
    </div>
    <div class="ms-line">
      <small id="clip-range-${i}" data-range></small>
      <button type="button" class="quiet" data-play-range data-lock disabled>Play range</button>
    </div>
    <label class="ms-shot-audio"><input type="checkbox" name="sound${i+1}" data-lock disabled${choice?.sound?' checked':''}> Use clip sound</label>
    ${i?'':`<div data-continuous hidden>
      <small id="fill-span" role="status"></small>
      <button type="button" data-lock class="quiet" aria-describedby="fill-span">Fill shots 2 and 3</button>
    </div>`}
  </div>`;
}

function gameCamera({root,base,board,timing,scenes=[]},e){
  if(!scenes.length)return '';
  const ready=scenes.filter(s=>s.review);
  const review=scenes.find(s=>!s.review);
  return `<details class="ms-import ms-device" data-camera-drawer${ready.length?' hidden':''}>
    <summary>Film a game scene</summary>
    ${ready.length?`<form method="post" action="${base}/camera" data-reel-camera>
      <fieldset>
        <legend class="ms-visually-hidden">Choose a scene and a camera range</legend>
        <div class="ms-titles">
          <label>Game scene
            <select name="take">${ready.map(s=>`<option value="${s.id}" data-review="${s.review}" data-frames="${s.frames}"
              data-marks="${s.marks.join(',')}" data-route="${s.branch==='left'?'A':'B'}">${e(s.title)} · Take ${s.version}</option>`).join('')}</select>
          </label>
          <label>Use in
            <select name="shot">${board.shots.map((s,i)=>`<option value="${i+1}" data-start="${timing[i].start}" data-count="${timing[i].end-timing[i].start}">Shot ${i+1} · ${e(s.title)}</option>`).join('')}</select>
          </label>
        </div>
        <div class="ms-camera-desk">
          <div class="ms-view">
            <div class="ms-camera-screen">
              <p data-view-status role="status">Opening the camera…</p>
              <span data-counter hidden></span>
            </div>
            <div class="ms-view-controls" role="group" aria-label="Check the camera range" hidden>
              <button type="button" class="quiet" data-bookend="first">First</button>
              <button type="button" class="quiet" data-run-shot>Play shot</button>
              <button type="button" class="quiet" data-bookend="last">Last</button>
            </div>
            <blockquote data-board-cue dir="auto"></blockquote>
          </div>
          <div class="ms-camera-setup">
        <div class="ms-line" role="group" aria-label="Jump to a camera mark">
          ${['Opening','Clue','Choice','Later'].map((name,i)=>`<button type="button" class="quiet" data-mark="${i}">${name}</button>`).join('')}
        </div>
        <input type="range" data-find-frame value="0" step="1" min="0" aria-label="Scrub the start of the shot" aria-describedby="camera-span">
        <div class="ms-line">
          <label>First game frame
            <input name="from" type="number" min="0" step="1" value="0" required aria-describedby="camera-span">
          </label>
          <small id="camera-span" aria-live="polite"></small>
        </div>
        <p data-control-warning hidden></p>
        <div class="ms-line">
          <button type="submit" class="action">Film this shot</button>
          <button class="quiet" type="button" data-before-control>End before control</button>
        </div>
        <small>Private Library · 24 fps · No captions, controls or sound</small>
          </div>
        </div>
      </fieldset>
      <div data-filming hidden>
        <progress value="0" aria-label="Camera frames"></progress>
        <button class="quiet" type="button" data-stop-camera>Stop filming</button>
      </div>
      <p role="status"></p>
    </form>`:''}
    ${review?`<p><a href="${root}/story-lab/${review.id}#review" target="_blank" rel="noopener">Review ${e(review.title)} · Take ${review.version} ↗</a>
      After approval, reopen this board to see the scene. Save your current rehearsal before reloading.</p>`:''}
  </details>`;
}

function device({board,base,root,intake},e){
  if(!intake)return '';
  return `<details hidden class="ms-import ms-device">
    <summary>Add from this device</summary>
    <form method="post" enctype="multipart/form-data" action="${base}/take"
      data-reel-import data-stills="${root}/content/launch-clips/images/">
      <p>Studio saves a private copy with recorded sound. Use media you have permission to edit.</p>
      <fieldset>
        <legend class="ms-visually-hidden">Choose a shot and a file</legend>
        <div class="ms-titles">
          <label>Use in
            <select>${board.shots.map((s,i)=>`<option value="${i+1}">Shot ${i+1} · ${e(s.title)}</option>`).join('')}</select>
          </label>
          <label>Library name (optional)
            <input name="title" maxlength="120" placeholder="e.g. The boat arrives" autocomplete="off">
          </label>
        </div>
        <label>Video or still
          <input type="file" required name="media" aria-describedby="ms-media-limits"
            accept=".mp4,.webm,.mov,.jpg,.jpeg,.png,video/mp4,video/webm,video/quicktime,image/png,image/jpeg">
        </label>
        <p id="ms-media-limits">MP4, MOV or WebM up to 3 minutes. PNG or JPEG. Up to 128 MiB per file.</p>
        <button class="action" type="submit">Add to shot</button>
      </fieldset>
      <p role="status"></p>
    </form>
  </details>`;
}

function effectControls({effects=[],board,timing,selected},e){
  const cues=selected?.choices.map(c=>c.effect)??[];
  if(!effects.length&&!cues.some(Boolean))return `<details data-reel-fx>
    <summary>Add sound at a frame</summary>
    <p>Pin a WAV or MP3 up to 32 MiB in the <a href="/studio/library" target="_blank" rel="noopener">Library ↗</a> to this project. Then reload to choose the shot and start frame.</p>
  </details>`;
  return `<details data-reel-fx${cues.some(Boolean)?' open':''}>
    <summary>Add sound at a frame</summary>
    <p>Use one pinned sound per shot. Frame 0 means the first frame of that shot. The file plays from its beginning and stops at the next cut.</p>
    <p>If you also keep the clip sound, the mix uses half of each track after your level change. Preview the source here and hear the mix in the movie.</p>
    <div class="ms-reel-shots">
      ${board.shots.map(({title,notes},i)=>{
        const n=i+1,choice=cues[i],{start,end}=timing[i];
        const missing=choice&&!effects.some(s=>s.version_id===choice.id);
        const off=!choice||missing;
        return `<fieldset data-effect data-start="${start}" data-end="${end}"><legend>0${n} · F${start}–${end-1}</legend>
          <strong dir="auto">${e(title)}</strong>
          ${notes?`<p dir="auto">${e(notes)}</p>`:''}
          <label>Sound for shot ${n}
            <select name="cue${n}" required data-lock>
              ${missing?'<option value="" selected disabled>Sound no longer pinned</option>':''}
              <option value="none">No added sound</option>
              ${effects.map(s=>`<option value="${s.version_id}" data-src="/studio/library/assets/${s.asset_id}/versions/${s.version_id}/preview"${s.version_id===choice?.id?' selected':''}>${e(s.title)} · ${e(s.label)}</option>`).join('')}
            </select>
          </label>
          <div data-effect-controls${off?' hidden':''}>
            <audio controls hidden preload="none" aria-label="Original sound for shot ${n}"></audio>
            <label>Frame in shot ${n}
              <input name="at${n}" type="number" step="1" min="0" max="${end-start-1}" value="${choice?.at??0}" inputmode="numeric" required data-lock${off?' disabled':''}>
            </label>
            <label>Level (%)
              <input name="level${n}" type="number" step="1" min="1" max="100" value="${choice?.level??100}" inputmode="numeric" required data-lock${off?' disabled':''}>
            </label>
          </div>
          <small role="status">${missing?'Pin the original sound or choose another option.':''}</small>
        </fieldset>`;
      }).join('')}
    </div>
  </details>`;
}

function historyItem(choice){
  const k=choice.picture??choice;
  const media=k==='card'?'Card':k.clip?'Clip F'+k.from+(k.sound?' + sound':''):'Still';
  return choice.effect?media+' + cue at +'+choice.effect.at+' ('+choice.effect.level+'%)':media;
}

function pictures(view,e){
  const {images,videos,root,base,timing,board,selected,available,source}=view;
  if(source.changed)return '<p>The chapter approval changed. Open the latest approved passage to make another film.</p>';
  if(!available)return '<p>For a rehearsal MP4, enable local FFmpeg, ffprobe and Chromium on your Studio host.</p>';
  return `<section class="ms-assemble">
    <h2>${selected?'Try another cut':'Choose three pictures'}</h2>
    ${view.example?`<details class="ms-import ms-device" hidden${selected?'':' open'}>
      <summary>Try the miniature film</summary>
      <form method="post" action="${base}/example" data-reel-example="${view.example.kind}" data-sound="${view.example.sound}">
        <p>Pin the tour movie here and replace all three draft shots. ${e(view.example.lesson)}</p>
        <fieldset class="ms-line">
          <legend class="ms-visually-hidden">Use the tour footage</legend>
          <button type="submit" class="quiet">Use all three shots</button>
          <a hidden href="#save-rehearsal">Jump to save</a>
          <button type="button" class="quiet" data-undo-example hidden>Undo example</button>
        </fieldset>
        <p role="status"></p>
      </form>
    </details>`:''}
    ${gameCamera(view,e)}
    ${device(view,e)}
    <form method="post" action="${base}/render" data-print-film>
    <p>For footage, scrub to a moment and choose <b>Start here</b>. Add sound per shot.</p>
    <details><summary>Using your Library</summary>
      <p>Pin a video (MP4 or WebM) or a still (PNG or JPEG) to this project. Reload here. Each still can be up to 4 MiB and 16 megapixels, with at most 8,192 pixels per side.</p>
      <p>Studio fits the whole picture without cropping. The start frame counts from zero at 24 fps. Only the chosen range enters the movie. A card shows its shot title and picture direction. Sound notes stay in Studio.</p>
      <a href="/studio/library" target="_blank" rel="noopener">Open Library ↗</a>
    </details>
    <div class="ms-reel-shots">
      ${board.shots.map((s,i)=>{
        const t=timing[i],entry=selected?.choices[i],choice=entry?.picture??entry;
        const missing=choice&&choice!=='card'&&(choice.clip?!videos.some(v=>v.id===choice.clip):!images.some(x=>x.id===choice));
        return `<fieldset data-picture><legend>0${i+1} · F${t.start}–${t.end-1}</legend>
          <label><strong dir="auto">${e(s.title)}</strong>
            <select name="still${i+1}" required data-lock>
              ${missing?'<option value="" disabled selected>Choose a pinned picture</option>':''}
              <option value="card">Written card</option>
              ${videos.length?`<optgroup label="Footage">${videos.map(v=>`<option value="clip:${v.id}" data-clip="/studio/library/assets/${v.assetId}/versions/${v.id}/preview"${v.camera?' data-camera-clip':''}${choice?.clip===v.id?' selected':''}>${e(v.title)} · ${e(v.label)}</option>`).join('')}</optgroup>`:''}
              ${images.map(image=>`<option value="${image.id}" data-preview="${root}/content/launch-clips/images/${image.id}"${image.id===choice?' selected':''}>${e(image.title)} · ${e(image.label)}</option>`).join('')}
            </select>
          </label>
          <div class="ms-reel-still">
            <blockquote dir="auto">${e(s.picture)}</blockquote>
            <img hidden alt="Still for shot ${i+1}">
            <video data-shot-clip hidden controls muted playsinline preload="metadata" aria-label="Footage for shot ${i+1}"></video>
          </div>
          ${trim(i,choice,t.end-t.start)}
          <small data-pin-note role="status"></small>
          <small role="status" data-warning></small>
        </fieldset>`;
      }).join('')}
    </div>
    ${effectControls(view,e)}
    <label class="ms-film-size">Movie size
      <select name="quality" data-lock aria-describedby="size-note">
        <option value="720p">HD · ${board.format==='portrait'?'720 × 1280':'1280 × 720'}</option>
        <option value="1080p"${selected?.report.quality==='1080p'?' selected':''}>Full HD · ${board.format==='portrait'?'1080 × 1920':'1920 × 1080'}</option>
      </select>
    </label>
    <p id="size-note">Use HD for quick drafts. Full HD keeps more detail from larger originals and takes longer. Your private Library keeps each size separately. Compare sound between movies at the same size.</p>
    <button id="save-rehearsal" class="action" type="submit">Make rehearsal MP4</button>
    <div data-film-progress hidden><progress aria-label="Frames rendered" value="0" max="${timing.at(-1).end}"></progress>
      <p role="status">Preparing pictures…</p>
    </div>
    </form>
  </section>`;
}

export function reelContent(view,e){
  const {boardPath,board,source,base,timing}=view;
  return `<div class="ms ms-reel-page" data-reel data-shape="${board.format}">
    <nav aria-label="Rehearsal"><a href="${boardPath}/1#film-timing">← Storyboard v1</a>
      <a href="${base}/cues" download>Picture directions · VTT</a></nav>
    <p class="ms-kicker">Film rehearsal · ${board.format==='portrait'?'9:16':'16:9'} · ${+(timing.at(-1).end/24).toFixed(3)} s · 24 fps</p>
    <h1 dir="auto">${e(board.title)}</h1>
    ${source.changed?'<p>Earlier chapter approval · Saved movies are preserved.</p>':''}
    ${screening(view,e)}
    ${view.selected?listenPanel(view,e):''}
    ${pictures(view,e)}
    <noscript>Enable JavaScript to preview your selected pictures and step between shots.</noscript>
  </div><script type="module" src="/manuscript/reel-client.mjs"></script>`;
}
