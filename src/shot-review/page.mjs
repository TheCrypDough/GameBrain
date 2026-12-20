import {randomUUID} from 'node:crypto';
import {clipAt} from '../edits/timeline.mjs';

const pad=n=>String(n).padStart(2,'0');
const time=(frame,fps)=>[Math.floor(frame/fps/60),Math.floor(frame/fps)%60,frame%fps].map(pad).join(':');
const modes={plan:'Story lab plan',manual:'My boundaries',measure:'Picture analysis'};
function sourceWindow(view,e){
  const {enabled,base,current,saved,plan,history,next,item}=view;
  const p=saved.edit.plan;
  const link=history.map(h=>`<a href="${base}/${h.id}"${h.id===item?.id?' aria-current="page"':''}>${modes[h.mode]} · ${h.from}–${h.to} · ${e(h.created.slice(0,16).replace('T',' '))} UTC</a>`).join('');
  const from=item?.from??p.from,to=item?.to??Math.min(p.to,from+60*p.fps);
  const frames=item?.report.rows.slice(1).map(r=>r.from).join(', ')||'';
  const mode=item?'manual':plan?'plan':'measure';
  return `<details class="sj-panel sj-window" data-window${item?'':' open'}>
    <summary>${item?'Check another range or correct the cuts':'Find the shots'}</summary>
    <p>Study up to a minute of the primary picture. The recording runs from frame ${p.from} up to ${p.to} on the edit clock. The end frame is excluded. Screen overlays, previous trims and sound are left out of the analysis.</p>
    ${!current?'<p>Pin the original sources again to make another pass.</p>':
      !enabled?'<p>Enable local FFmpeg on the host to inspect the footage.</p>':
      `<form action="${base}" method="post" data-analyze>
        <input type="hidden" name="stamp" value="${saved.stamp}"><input type="hidden" name="id" value="${next}">
        <div class="sj-fields"><label>Start frame<input type="number" name="from" value="${from}" min="${p.from}" max="${p.to-1}" required></label>
          <label>End frame<input type="number" name="to" value="${to}" min="${p.from+1}" max="${p.to}" required></label>
          <label>Cut points<select name="mode">${Object.entries(modes).filter(([k])=>k!=='plan'||plan)
            .map(([k,v])=>`<option value="${k}"${k===mode?' selected':''}>${v}</option>`).join('')}</select></label></div>
        <label data-marks>First frames after the opening<input name="marks" value="${frames}" maxlength="900" placeholder="e.g. 72, 130, 215"></label>
        <p data-mode-tip>Use picture analysis for proposed cuts. For your own boundaries enter a list of increasing source frames.</p>
        <button class="action" data-run-scan>${item?'Save another pass':'Find shots locally'}</button>
        <span role="status"></span></form>`}
  </details>
  ${link?`<details class="sj-history"><summary>Saved passes · ${history.length}</summary><nav>${link}</nav></details>`:''}`;
}
function palette(row){
  return `<svg width="63" height="18" viewBox="0 0 63 18" aria-label="${row.palette.join(', ')}" role="img">
    ${row.palette.map((color,i)=>`<rect x="${i*21}" y="1" width="19" height="16" rx="2" fill="${color}" stroke="#ffffff50"/>`).join('')}</svg>`;
}
function rowsOf(view){
  const {saved:{edit},item}=view;
  const {rows,fps}=item.report;
  return rows.map((r,i)=>{
    const notes=item.notes.filter(n=>n.frame===r.from);
    const limit=side=>{
      const f=r.from;
      if(!i||edit.plan.ranges.length>=1200)return 0;
      const clear=k=>clipAt(edit,k)?.source==='main';
      if(!clear(f-1)||!clear(f))return 0;
      let count=0;
      const n=side==='tail'?f-rows[i-1].from:r.to-f;
      while(count<Math.min(n-1,fps)&&clear(side==='tail'?f-count-2:f+count+1))count++;
      return count;
    };
    return {...r,notes,tail:limit('tail'),head:limit('head'),clock:time(r.from,fps)};
  });
}

function direction(view){
  const {base,saved,item,current}=view;
  return `<details class="sj-panel" data-direct>
    <summary>My direction for this shot</summary>
    <div data-note-list></div>
    ${current?`<form method="post" action="${base}/${item.id}/direct" data-note-form>
      <input type="hidden" name="id" value="${randomUUID()}"><input type="hidden" name="stamp" value="${saved.stamp}">
      <input type="hidden" name="frame"><input type="hidden" name="prior">
      <div class="sj-fields"><label>Camera<input name="camera" maxlength="80" placeholder="Hold close on the hand" required></label>
        <label>Transition<input name="transition" maxlength="56" placeholder="Match on motion" required></label></div>
      <label>What should carry across this join?<textarea name="note" required maxlength="320" rows="3"></textarea></label>
      <button class="quiet" data-save-note>Save direction</button>
      <small>Private to this pass. Earlier notes stay here.</small>
    </form>`:''}
  </details>`;
}
function compare(view){
  const {base,saved,item,current}=view;
  const still=(key,label)=>`<figure><canvas width="352" height="198" data-still="${key}" aria-label="${label}"></canvas>
    <figcaption>${label} · <b data-frame="${key}"></b></figcaption></figure>`;
  const stem='/studio/projects/'+view.project.id+'/content/recordings/';
  return `<section class="sj-panel" data-join>
    <h2>Compare the join</h2>
    <p data-listen></p>
    <p data-join-message>Choose a shot after the first one to try a trim.</p>
    ${current?`<form data-trim method="post" action="${base}/${item.id}/copy" hidden>
      <input type="hidden" name="stamp" value="${saved.stamp}"><input type="hidden" name="id" value="${randomUUID()}">
      <input type="hidden" name="frame">
      <div class="sj-fields"><label>Which side?<select name="side">
        <option value="tail">End the first shot earlier</option><option value="head">Start the next shot later</option>
      </select></label><label>Remove frames<input name="count" type="number" value="3" required min="1"></label></div>
      <div data-pictures>
        <div>${still('left','A · Out')+still('right','A · In')}</div>
        <div>${still('trim-left','B · Out')+still('trim-right','B · In')}</div>
      </div>
      <button class="quiet" type="button" data-frames="${base}/${item.id}/frames">Check exact frames on host</button>
      <small role="status" data-image-note></small>
      <p data-trim-note></p>
      <label class="sj-ok"><input type="checkbox" name="review" value="trim" required> I checked the timing and the effect on sound</label>
      <button class="action" data-save-trim>Save a separate edit</button>
    </form>`:''}
    ${item.copies.length?`<h3>Trials from this pass</h3><nav>${item.copies.map(c=>
      `<a href="${stem}${c.copy}#print">Frame ${c.frame} · ${c.frames} fewer on the ${c.side==='head'?'incoming':'outgoing'} shot</a>`).join('')}</nav>`:''}
  </section>`;
}
function desk(view,e){
  const {current,item,base,saved,project}=view;
  const {from,to,fps,limited}=item.report;
  const source=saved.sources.main;
  const rows=rowsOf(view);
  const {words,mic,bed}=saved.edit.plan;
  const config={from,to,fps,videoStart:item.report.videoStart,rows,mic:!!mic,bed:!!bed,words:words.filter(w=>w.to>from&&w.from<to).map(w=>[w.from,w.to])};
  const url=`/studio/library/assets/${source.asset_id}/versions/${source.id}/preview`;
  return `<div data-study="${e(JSON.stringify(config))}">
    <div class="sj-between"><h2>${rows.length} shot${rows.length===1?'':'s'} · ${modes[item.mode]}</h2>
      <a href="#sj-shots">Shot list ↓</a></div>
    ${limited?'<p>Showing only the 47 strongest changes. Check the rest in smaller windows.</p>':''}
    <div class="sj-layout">
      <div class="sj-primary">
        ${current?`<video data-source playsinline controls preload="auto" aria-label="Primary recording" src="${url}"></video>
          <div class="sj-transport"><button class="quiet" data-step="-1" aria-label="Back one source frame">−1</button>
            <button data-play class="quiet">Play shot</button><button class="quiet" data-step="1" aria-label="Forward one source frame">+1</button>
            <output data-position></output></div>
          <button type="button" data-controls aria-pressed="false" class="sj-plain">Show full recording controls</button>`:'<p>Source playback on hold. Restore the original pins.</p>'}
        <div class="sj-selected"><span class="sj-tag" data-title></span><h2 data-motion></h2><p data-meter></p>
          <div data-color></div></div>
        ${direction(view)}
      </div>
      <section id="sj-shots" aria-label="Shots in source order" data-shot-list>
        ${rows.map((row,i)=>`<button type="button" data-pick="${row.from}" aria-pressed="false">
          <span>${pad(i+1)}</span><span><b>${row.clock} · ${row.from}–${row.to}</b>
          <small>${row.join} · ${row.confidence}${row.notes.length?' · Directed':''}</small></span>${palette(row)}</button>`).join('')}
      </section>
    </div>
    <div class="sj-layout sj-bottom">
      ${compare(view)}
      <div><section class="sj-panel"><h2>What the numbers mean</h2>
        <p>Time is minutes, seconds, frames. Each range stops just before its end. The brightness estimate runs from 0 to 255. The swatches sample recurring colors.</p>
        <p>Confidence describes the cut. Even a strong estimate can be wrong. A moving subject can look like camera motion. Check the action and eyeline yourself.</p>
        <a data-shot-crew href="/studio/projects/${project.id}/canvas?studioWork=shots.${item.id}">Ask editing, continuity, color and sound</a>
        ${current?`<form method="post" action="${base}/${item.id}/table">
          <input type="hidden" name="stamp" value="${saved.stamp}">
          <button class="quiet">Download shot table · JSON</button>
          <small>Measurements and timing only. No media or personal notes.</small></form>`:''}
      </section></div>
    </div>
  </div>`;
}

export function shotContent(view,e){
  const {project,saved,item}=view;
  const p='/studio/projects/'+project.id;
  return `<div class="sj" data-shot-review>
    <nav><a href="${p}/content/recordings/${saved.id}#print">← Edit recording</a><a href="${p}/story-lab">Story lab</a><a href="${p}/content">Content Studio</a></nav>
    <p class="sj-tag">Director · Private · Edit v${saved.version} · ${saved.edit.plan.fps} fps</p>
    <h1>Shot review</h1>
    <p>${e(saved.title)} · ${e(saved.sources.main.title)}</p>
    ${item?desk(view,e):''}
    ${sourceWindow(view,e)}
  </div><script type="module" src="/shot-review/client.mjs"></script>`;
}
