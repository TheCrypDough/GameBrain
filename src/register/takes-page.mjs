import {randomUUID} from 'node:crypto';
import {decisions,stages} from './takes.mjs';

const option=(id,label,value,e)=>`<option value="${e(id)}"${id===value?' selected':''}>${e(label)}</option>`;
const choices=(map,pick,e)=>Object.entries(map).map(([id,name])=>option(id,name,pick,e)).join('');
const newRequest=()=>`<input type="hidden" name="request" value="${randomUUID()}">`;
const slot=(base,id,version,shot)=>[base,id,version,shot].join('/');
const sec=ms=>String(ms/1000);
const range=r=>sec(r.start_ms)+'–'+sec(r.end_ms)+' s';
const playing=(video,row)=>video?.id===row.file&&video.start===row.start_ms&&video.end===row.end_ms;
const preview=(asset,file)=>'/studio/library/assets/'+asset+'/versions/'+file+'/preview';
const badge=(r,video)=>`<span class="tk-state" data-state="${r.decision}">${r.review?decisions[r.decision]:'Unreviewed'}</span>
  ${playing(video,r)?'<span class="tk-state">Matches board</span>':''}${r.pinned?'':'<span class="tk-state" data-state="fix">Unpinned</span>'}`;

function arriving({source,base,rows},e,empty){
  const {title,label,asset,clip,frame,fps,frames,ms}=source;
  const used=rows.filter(r=>r.file===clip);
  const previous=used.length?`<p>Already logged in ${used.length} ${used.length===1?'take':'takes'}.
    ${used.slice(0,4).map(r=>`<a href="${slot(base,r.board,r.version,r.shot)}#take-${r.id}">${r.slate}</a>`).join(' · ')}</p>`:'';
  return `<section class="tk-incoming" aria-label="Selected clip">
    <video controls playsinline muted preload="metadata" aria-label="Pinned clip" src="${preview(asset,clip)}#t=${sec(ms)}"></video>
    <div><strong>Frame ${frame+1} of ${frames} · ${fps} fps</strong>
      <h2 dir="auto">${e(title)}</h2><small>${e(label)}</small>
      ${previous}
      <p>${empty?'Describe one shot below to start your take log.':'Pick a shot to try another angle without replacing your edit.'}</p>
      <a href="${base}">Clear clip</a>
    </div>
  </section>`;
}

function firstShot(source,base,empty,e){
  return `<details class="tk-record"${empty?' open':''}>
    <summary>Start a new sequence with one shot</summary>
    <form method="post" action="${base}?from=${source.token}" data-tk-first>
      <input type="hidden" name="requestId" value="${randomUUID()}">
      <div class="tk-grid">
        <label>Sequence title<input name="title" maxlength="100" required></label>
        <label>Format<select name="format"><option value="landscape">Landscape 16:9</option><option value="portrait">Portrait 9:16</option></select></label>
      </div>
      <label>What should the audience feel or do?<input name="intent" maxlength="1400" required></label>
      <label>First shot<input name="name" value="${e(source.title)}" maxlength="80" required></label>
      <label>Framing and action<textarea rows="2" name="picture" maxlength="380" required placeholder="Stay low until the doorway opens."></textarea></label>
      <div class="tk-line"><button class="action">Create storyboard</button><small>Private. Choose the trim and log the take next.</small></div>
    </form>
  </details>`;
}

function directory(view,e){
  const {base,root,boards,rows,source}=view;
  const shots=new Map(),counts=new Map(),codes=new Map();
  for(const board of boards)for(const s of board.shots)shots.set(board.id+s.id,s.video);
  for(const r of rows){
    const key=r.board+r.shot;
    counts.set(key,1+(counts.get(key)||0));
    codes.set(key,r.code);
  }
  const total=rows.length,kept=rows.filter(t=>t.decision==='keep').length;
  const entries=boards.filter(b=>b.shots.length).map(b=>`<optgroup label="${e(b.title)} · v${b.version}" data-title="${e(b.title)}">
    ${b.shots.map((s,i)=>{
      const key=b.id+s.id,code=codes.get(key);
      return `<option value="${slot(base,b.id,b.version,s.id)}" data-title="${e(s.title)} ${code||''}">${i+1} · ${e(s.title)} (${counts.get(key)||0})${code?' · '+code:''}</option>`;
    }).join('')}
    </optgroup>`).join('');
  return `<h1>Take log</h1>
    ${source?arriving(view,e,!entries):'<p>Keep alternatives together. Watch a pair and choose the performance that tells the story.</p>'}
    ${entries||!source?`<div class="tk-top">
      ${entries?`<form data-choose-shot${source?' data-next="?from='+source.token+'#log"':''}>
        ${shots.size>8?' <label>Find a shot<input type="search" placeholder="Sequence, name or code" data-shot-find><output aria-live="polite"></output></label>':''}
        <label>Storyboard shot<select name="shot">${entries}</select></label>
        <button class="action">Open shot</button></form>`:
        `<p>Create a storyboard with one shot. Then log a pinned clip, even a rough camera test.</p>`}
      <a href="${root}/content/storyboards">${entries?'All storyboards':'Start a storyboard →'}</a>
    </div>`:''}
    ${source?firstShot(source,base,!entries,e):''}
    ${total?`<div class="tk-tools">
      <label>Find a take<input type="search" placeholder="Code, clip, shot or direction" data-tk-search></label>
      <label>Show<select data-tk-filter><option value="">All takes · ${total}</option><option value="new">Unreviewed</option>
        ${choices(decisions,'',e)}<option value="board">Matches board</option><option value="pin">Unpinned</option></select></label>
      <output aria-live="polite" data-total>${kept} kept</output>
    </div>
    <section class="tk-index" aria-label="Logged takes">
      ${rows.map(r=>{
        const video=shots.get(r.board+r.shot);
        return `<a href="${slot(base,r.board,r.version,r.shot)}#take-${r.id}" data-tk-find="${e([r.slate,r.title,r.sequence,r.filename,r.label,r.set_title,r.delta,r.note,stages[r.stage]].join(' '))}"
          data-tk-group="${[r.review?r.decision:'new',playing(video,r)?'board':'',r.pinned?'':'pin'].join(' ')}">
          <strong>${r.slate}</strong><div><b>${e(r.title)}</b><small>${e(r.sequence)} · v${r.version}</small></div>
          <div>${e(r.filename)}<small>${e(r.label)} · ${range(r)}</small></div>
          <div>${badge(r,video)}</div><span aria-hidden="true">→</span></a>`;
      }).join('')}
    </section>`:`<div class="tk-example">
      <h2>One shot. Two performances.</h2>
      <p><strong>S01-C01-T01</strong> · She sees the light and immediately looks up.</p>
      <p><strong>S01-C01-T02</strong> · She waits a beat. Her hand loosens before she looks up.</p>
      <p>Try low-resolution tests first. Check which gesture reads clearly before making a finished take.</p>
    </div>`}`;
}

function finishDetails({keeper,path},e){
  return `<div class="tk-finish" data-guide-clear>
    <p>Motion test <a href="#decision-${keeper.review_id}">${keeper.slate} · Decision ${keeper.review}</a>
      ${keeper.mark_ms!==null?' · '+sec(keeper.mark_ms)+' s into the test':''}</p>
    <small>${keeper.reference_id?`Using ${e(keeper.set_title)} · v${keeper.set_version}.`:'No reference set on this test.'}
      Choose a different pinned clip or version. Set its own trim and review it separately.</small>
    <div class="tk-line"><a href="/studio/library" target="_blank" rel="noopener">Library ↗</a>
      <a href="${path}#log">Log independently</a></div>
  </div>`;
}
function record({root,path,files,shot,sets,selected,rows,available,keeper,source},e){
  if(!available||!files.length)return `<p class="tk-top">${available?'Pin an MP4 or WebM to this project to log a take.':'Connect the managed Library on this host to log footage.'}
    <a href="/studio/library">Open Library →</a></p>`;
  const original=!keeper&&!source&&files.find(f=>f.id===shot.video?.id);
  if(keeper)files=files.filter(f=>f.id!==keeper.file);
  if(keeper&&!files.length)return `<section class="tk-record" id="log"><h2>Log a full take</h2>
    ${finishDetails({keeper,path},e)}<p>Pin the full version to this project, then
      reload this page.</p></section>`;
  return `<details class="tk-record" id="log"${!rows.length||selected||keeper||source?' open':''}>
    <summary>${keeper?'Log a full take':rows.length?'Log another take':'Log the first take'}</summary>
    <form method="post" action="${path}${source?'?from='+source.token:''}" data-tk-save>
      ${source?`<div class="tk-finish" data-tk-cue data-clip="${source.clip}" data-time="${source.ms}">
        <strong>Frame ${source.frame+1} of ${source.frames} · ${sec(source.ms)} s</strong>
        <small><span data-tk-within aria-live="polite">Keep this moment inside your trim to suggest it in review.</span> <a href="${path}#log">Clear clip</a></small>
      </div>`:''}
      ${newRequest()}${keeper?`
        <input type="hidden" name="finish" value="${keeper.review_id}">
        <input type="hidden" name="reference" value="${keeper.reference_id??''}">
        <input type="hidden" name="stage" value="finish">
        ${finishDetails({keeper,path},e)}`:''}
      <div class="tk-grid">
      <label>Clip and version<select name="file" required>
        <option value="">Choose pinned footage</option>
        ${files.map(f=>option(f.id,f.title+' · '+f.label,source?.clip??original?.id,e)).join('')}</select></label>
      ${keeper?'<p>Full take · Review separately</p>':`<label>Shot references<select name="reference">${option('','No set attached',selected,e)}
        ${sets.map(s=>option(s.id,s.title+' · v'+s.version,selected,e)).join('')}</select></label>`}</div>
      <div class="tk-fields">
        ${keeper?'':`<label>Take type<select name="stage">${choices(stages,'test',e)}</select></label>`}
        <label>In · s<input type="number" name="start" value="${original?sec(shot.video.start):'0'}" min="0" max="3599.9" step=".001" required></label>
        <label>Out · s<input type="number" name="end" value="${source?sec(source.end):original?sec(shot.video.end):''}" min=".1" max="3600" step=".001" required></label>
        <button type="button" class="quiet" data-measure="${root}/content/assembly?measure">Whole clip</button>
      </div><output role="status"></output>
      <label>What changed in this take?
        <textarea name="delta" rows="2" maxlength="1400" placeholder="Optional direction or prompt. Hold the reaction for half a second."></textarea></label>
      <div class="tk-line"><button class="action">Log take</button><small>Private. Your storyboard stays as it is.</small></div>
    </form></details>`;
}

export function comparisonTools(){
  return `<div class="tk-view" data-view-tools hidden>
    <div role="group" aria-label="Compare pictures" class="tk-modes">
      <button type="button" class="quiet" data-look="pair" aria-pressed="true">Pair</button>
      <button type="button" class="quiet" data-look="wipe" aria-pressed="false">Wipe</button>
      <button type="button" class="quiet" data-look="blend" aria-pressed="false">Blend</button>
      <button type="button" class="quiet" data-look="difference" aria-pressed="false">Difference</button>
    </div>
    <div data-lens hidden>
      <div class="tk-line"><small data-mode-tip></small>
        <button type="button" class="quiet" data-magnify aria-pressed="false">Zoom 2×</button></div>
      <label class="tk-mix"><span>A</span>
        <input type="range" data-mix aria-label="Share of take B" value="50" min="0" max="100" step="1">
        <span>B</span></label>
      <small data-pan-tip hidden>Tap a detail or use the arrow keys on the picture to move. Press Escape to reset.</small>
    </div>
  </div>`;
}

function timing(){
  return `<details class="tk-sync" data-sync hidden><summary>Match an action</summary>
    <p>Find the same moment in each clip, such as the start of a turn. Pause on A’s turn and set A. Scrub to B’s turn and set B.</p>
    <div class="tk-anchors">
      ${['A','B'].map((v,i)=>`<div>
        <label>${v} · seconds from in
          <input type="number" required min="0" step=".001" data-cue="${i}" inputmode="decimal">
        </label>
        <button type="button" class="quiet" data-sync-now="${i}">Set ${v} here</button>
      </div>`).join('')}
    </div>
    <div class="tk-line">
      <button type="button" class="action" data-align>Line up moments</button>
      <button type="button" class="quiet" data-unlock>Reset timing</button>
    </div>
    <small data-sync-note role="status"></small>
    <small>Use a saved mark or enter seconds. This alignment is temporary. The clips and saved marks stay as they are.</small>
  </details>
  <div class="tk-line" data-pair-link hidden>
    <button type="button" class="quiet">Copy private comparison link</button>
    <input hidden readonly type="url" aria-label="Private comparison link">
  </div>`;
}

function monitors({rows,available,code},video,e){
  const ready=available?rows.filter(r=>r.pinned):[];
  if(!ready.length)return '';
  const first=ready.find(r=>playing(video,r))||ready[0];
  const pair=[first,ready.find(r=>r!==first)].filter(Boolean);
  return `<section class="tk-monitors" id="compare" aria-label="Compare takes">
    <h2 class="tk-visually">Compare performances</h2>
    ${pair.length===2?comparisonTools():''}
    <div class="tk-grid" data-sides="${pair.length}">
      ${pair.map((pick,i)=>`<section class="tk-screen" data-side="${i}">
        <label><b>${i?'B':'A'}</b><select aria-label="Take ${i?'B':'A'}">
          ${i?'<option value="">Solo A</option>':''}${ready.map(r=>option(r.id,'T'+String(r.ordinal).padStart(2,'0')+' · '+r.filename+' · '+r.label,pick.id,e)).join('')}</select></label>
        <div class="tk-picture"><video playsinline preload="metadata" muted aria-label="Take ${i?'B':'A'} preview"></video></div>
        <div class="tk-line"><button type="button" class="quiet" data-listen aria-pressed="false">Listen to ${i?'B':'A'}</button>
          <a href="#take-${pick.id}" data-review-link>Review this take ↓</a></div>
        <p data-detail></p>
      </section>`).join('')}
      ${pair.length===2?'<div data-focus-area hidden role="group" aria-label="Zoomed view. Use the arrow keys to move."></div>':''}
    </div>
    <div class="tk-transport">
      <button type="button" class="action" data-play>${pair.length===2?'Play both':'Play take'}</button>
      <input type="range" min="0" value="0" step="1" aria-label="Time from trim in milliseconds" data-scrub>
      <output data-clock aria-live="off">0.000 s</output>
      <button type="button" class="quiet" data-rewind>Restart</button>
      <div class="tk-line" role="group" aria-label="Fine timing"><button type="button" class="quiet" data-shift="-100">−0.1 s</button>
        <button type="button" class="quiet" data-shift="100">+0.1 s</button></div>
    </div>
    <p class="tk-muted" role="status" data-monitor-status>${code} · Measured from the start of each trim.</p>
    ${pair.length===2?timing():''}
    <details class="tk-strip" data-strip data-guide-clear>
      <summary>Scan motion</summary>
      <p>Sample up to five moments across the shared time or within half a second of the playhead. Use the full picture to spot a gesture or a change before reviewing a take.</p>
      <div class="tk-line">
        <button type="button" class="quiet" data-wide>Across the trim</button>
        <button type="button" class="quiet" data-close-up>Near playhead</button>
      </div>
      <p>Did something flash or disappear? Look for a brief change within half a second on either side. The pictures stay on this device.</p>
      <div class="tk-line">
        <button type="button" class="quiet" data-flash>Find a flicker</button>
        <button type="button" class="quiet" hidden data-stop-scan>Stop scan</button>
        <label hidden data-zone>Check area<select></select></label>
      </div>
      <small role="status"></small>
      <div data-moments></div>
      <div data-changes></div>
    </details>
  </section>`;
}

function sourceLink(row,available){
  const test=row.motion;
  if(!test)return '';
  const marked=test.mark!==null&&row.mark_ms!==null;
  const clocks=marked?test.mark+'/'+row.mark_ms:'0/0';
  return `<div class="tk-finish" data-guide-clear>
    <p>From <a href="#decision-${row.test_review}">${test.slate} · Decision ${test.revision}</a>
      ${test.current?'':' · Later decision on test'}</p>
    ${!test.pinned?'<small>Pin the original test again to compare.</small>':
      available&&row.pinned?`<a data-finish-pair href="#pair/${test.id}/${row.id}/${clocks}/pair/50/-/-">
        Compare ${marked?'marked moments':'from both starts'} →</a>`:''}
  </div>`;
}

function takeCard({root,base,available,current,suggestion,canTry},row,video,e){
  const cue=suggestion?.id===row.id?suggestion:null;
  const action=base+'/'+row.id,boardPath=root+'/content/storyboards/'+row.board;
  function decision(h){
    const mark=h.mark_ms===null?'':sec(h.mark_ms);
    return `<div class="tk-saved" id="decision-${h.id}">
      <small>${decisions[h.decision]} · Decision ${h.revision} · ${h.saved.slice(0,10)}</small>
      <p dir="auto">${mark?(row.pinned&&available?`<button type="button" class="quiet" data-jump="${h.mark_ms}">${mark} s ↑</button> `:mark+' s · '):''}${e(h.note)}</p>
      <div class="tk-line"><a href="${root}/canvas?studioWork=slate.${h.id}">Ask the crew about this decision →</a>
        <button class="quiet" type="button" aria-expanded="false" data-responses="${slot(base,row.board,row.version,row.shot)}?crew=${h.id}">Show replies</button>
        <a href="${root}/decisions?shot=take.${h.id}">Directing rule →</a></div>
      <section data-tk-replies hidden aria-label="Replies to decision ${h.revision}"></section>
    </div>`;
  }
  return `<article id="take-${row.id}" data-take="${row.id}" data-file="${row.pinned&&available?preview(row.asset_id,row.file):''}"
      data-in="${row.start_ms}" data-out="${row.end_ms}" data-code="${row.slate}" data-last-mark="${row.mark_ms??''}">
    <header class="tk-line"><h3>${row.slate}</h3>${badge(row,video)}
      ${available&&row.pinned?'<a href="#compare" data-show>Watch ↑</a>':''}</header>
    <p><a data-clip-version href="/studio/library/assets/${row.asset_id}#version-${row.file}">${e(row.filename)} · ${e(row.label)}</a>
      · ${range(row)} · ${stages[row.stage]}${row.pinned?'':' · Pin this version again to watch or place it.'}</p>
    <a href="${boardPath}/${row.version}#shot-${row.shot}">Board v${row.version} · ${e(row.title)}</a>
    ${row.reference_id?` · <a data-clip-set href="${root}/content/references/${row.reference_id}#review">${e(row.set_title)} · v${row.set_version} →</a>`:''}
    <p class="tk-direction" dir="auto" data-delta>${e(row.delta)||'No added direction.'}</p>
    ${row.hasStory||canTry&&available&&row.pinned&&row.end_ms-row.start_ms<=30000?`<div class="tk-practice" data-guide-clear>
      ${canTry&&available&&row.pinned?`<button class="quiet" type="button" data-try-take="${action}/rehearse">Try in a game</button>
      <small>Open Signal Keeper with this trim. Check the first move after watching and skipping.</small>`:''}
      <a class="quiet" href="${action}/story">${row.hasStory?'Open offline story':'Make an offline story'}</a>
    </div>`:''}
    ${sourceLink(row,available)}
    ${row.stage==='test'&&row.decision==='keep'&&row.pinned&&available?
      `<a class="tk-full" href="${slot(base,row.board,row.version,row.shot)}?finish=${row.review_id}#log">Log a full take from this test →</a>`:''}
    ${row.review?decision(row.history[0]):''}
    ${row.decision==='keep'&&row.compatible&&row.pinned&&available&&!playing(video,row)?`<form action="${action}/place" method="post">
      ${newRequest()}<input type="hidden" name="review" value="${row.review_id}">
      <input type="hidden" name="expected" value="${current.version}">
      <p>${video?'Replace '+e(video.title+' · '+video.label)+' on the next version.':'Use this trim on the next version.'} Earlier boards stay intact.</p>
      <button class="action">Place on board v${current.version+1}</button></form>`:''}
    ${!row.compatible?'<p>The current shot changed or was removed. Keep this as a record or log a take against the revised shot.</p>':''}
    <details data-note${row.review?'':' open'}>
      <summary>${row.review?'Change decision':'Review take'}</summary>
      <form method="post" action="${action}/review">
        ${cue?`<div class="tk-line" data-tk-suggested>
          <button type="button" class="quiet" data-jump="${cue.mark}">Watch frame ${cue.frame+1} ↑</button>
          <small>From your clip. Edit or clear the suggested time before saving.</small></div>`:''}
        ${newRequest()}<input type="hidden" name="expected" value="${row.review}">
        <div class="tk-fields">
          <label>Decision<select name="decision">${choices(decisions,row.decision,e)}</select></label>
          <label>Time into take · s<input type="number" name="mark" step=".001" min="0" max="${sec(row.end_ms-row.start_ms-1)}" value="${cue?sec(cue.mark):row.mark_ms===null?'':sec(row.mark_ms)}"></label>
          ${row.pinned&&available?'<button type="button" class="quiet" data-mark>Mark playhead</button>':''}
        </div>
        <label>Review note<textarea name="note" rows="2" maxlength="600" placeholder="What should stay or change?">${e(row.note||'')}</textarea></label>
        <div class="tk-line"><button class="quiet">Save decision</button><button type="button" class="quiet" hidden data-undo-scan>Undo suggestion</button><small>Choosing a keeper leaves the edit alone.</small></div>
        <output role="status"></output>
      </form></details>
    ${row.history.length>1?`<details><summary>Earlier decisions · ${row.history.length-1}</summary><ol>${row.history.slice(1).map(h=>'<li>'+decision(h)+'</li>').join('')}</ol></details>`:''}
  </article>`;
}

function detail(view,e){
  const {base,root,board,shot,current,rows,code}=view;
  const video=current.shots.find(s=>s.id===shot.id)?.video;
  return `<div class="tk-line"><strong>${code}</strong>
    <a href="${root}/content/storyboards/${board.id}/${board.version}#shot-${shot.id}">${e(board.title)} · v${board.version}</a>
    <a href="${root}/content/references?board=${board.id}&amp;version=${board.version}&amp;shot=${shot.id}">Shot references</a></div>
    <h1>${e(shot.title)}</h1><p dir="auto">${e(shot.picture)}</p>
    ${current.version!==board.version?`<p>Logging against v${board.version}. <a href="${root}/content/storyboards/${board.id}/${current.version}#shot-${shot.id}">Check latest board · v${current.version} →</a></p>`:''}
    ${monitors(view,video,e)}
    <p data-pair-status role="status"></p>
    ${record(view,e)}
    ${rows.length?`<h2>All takes · ${rows.length}</h2><div class="tk-grid tk-cards">${rows.map(row=>takeCard(view,row,video,e)).join('')}</div>`:
      '<p>Start with a short test. Change one gesture or camera angle for take two. You can play them together here.</p>'}`;
}
export function takePage(view,e){
  const {root,base,anchor,project}=view;
  return `<div class="tk" data-take-log>
    <nav class="tk-line" aria-label="Take log">
      <a href="${root}/content">← ${e(project.title)} · Content Studio</a>
      ${anchor?`<a href="${base}">All takes</a>`:''}
      <a data-asset-directory href="${root}/content/register">Asset register</a>
      <a href="${root}/content/matches${anchor?'/'+anchor.board+'/'+anchor.version:''}">Match shots</a>
      <a href="/studio/library">Library</a>
    </nav>
    ${anchor?detail(view,e):directory(view,e)}
    ${view.canTry&&view.anchor?`<dialog class="tk-trial" data-take-trial aria-label="Take rehearsal in Signal Keeper">
      <header class="tk-line"><strong data-trial-name></strong>
        <button class="quiet" type="button" data-trial-again hidden>New run</button>
        <button class="quiet" type="button" data-trial-close>Back to take</button>
      </header>
      <div data-trial-host></div>
      <section aria-live="polite">
        <p data-trial-status></p>
        <div data-trial-record></div>
        <div class="tk-line">
          <button class="quiet" type="button" data-trial-add hidden>Add to review draft</button>
          <button class="quiet" type="button" data-trial-save hidden>Download game</button>
        </div>
        <small data-trial-privacy>Private practice in Studio’s sample game. A download includes the opening with its sound and visible text. Check permission before sharing.</small>
      </section>
    </dialog>`:''}
    <script type="module" src="/register/takes.js"></script>
  </div>`;
}
