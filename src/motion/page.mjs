import { openingCheck, openingScript } from '../opening-check.mjs';
import {formats,titles,typefaces,timing,limits,timeline} from './board.mjs';

const options=(pairs,current)=>Object.entries(pairs)
  .map(([k,label])=>`<option value="${k}"${k===current?' selected':''}>${label}</option>`).join('');
const screens=current=>options(Object.fromEntries(Object.entries(formats).map(([k,[w,h]])=>[k,titles[k]+' · '+w+' × '+h])),current);
const checkbox=(name,label)=>`<label class="mg-tick"><input type="checkbox" name="${name}" value="yes"${name==='confirm'||name==='storyboard'?' disabled':''} required> ${label}</label>`;
const home=view=>view.base+'/'+view.take.id;
function stage(view,e){
  const {fields,edit,take,before,base}=view;
  const compare=!edit&&before&&take.changes?.fields.length===1&&take.changes.fields[0]==='counter';
  const setup={fields,old:compare?before.plan.counter:null,base};
  return `<section class="mg-stage" data-mg-stage="${e(JSON.stringify(setup))}" aria-label="Graphics preview">
    <div class="mg-row">
      <label><span class="mg-sr">Preview shape</span><select data-mg-format disabled>${screens('landscape')}</select></label>
      <span class="mg-kicker" data-mg-length>24 fps</span>
    </div>
    <div class="mg-picture"><canvas width="1280" height="720" data-mg-screen aria-label="Launch clip preview"></canvas></div>
    <div class="mg-controls">
      <button type="button" class="quiet" data-mg-play disabled>Play</button>
      <input data-mg-time type="range" min="0" max="239" value="36" aria-label="Preview frame">
      <output data-mg-clock></output>
    </div>
    <div class="mg-controls mg-listen">
      <label><input data-mg-sound type="checkbox"> Hear score and effects</label>
      <button type="button" class="quiet" data-mg-shift="-1" aria-label="Previous frame">−1</button>
      <button type="button" class="quiet" data-mg-shift="1" aria-label="Next frame">+1</button>
    </div>
    <div class="mg-strip" aria-label="Numbered storyboard">
      ${['Hook','Demo','Payoff'].map((s,i)=>`<button type="button" data-mg-go="${i+1}">
        <canvas width="216" height="124" aria-hidden="true"></canvas>
        <b>0${i+1} · ${s}</b><small></small></button>`).join('')}
    </div>
    ${compare?`<div class="mg-row" data-mg-compare>
      <button class="quiet" data-mg-side="old">A · ${before.plan.counter}</button>
      <button class="quiet" data-mg-side="new" aria-pressed="true">B · ${take.plan.counter}</button>
      <small>Compare shot 2 at the same frame.</small></div>`:''}
    <div class="mg-reserved"><p role="status" data-mg-status>Loading the two local fonts…</p></div>
  </section>`;
}
function editor(view,e){
  const {fields:f,base,take,story,images,next}=view;
  const input=(name,label)=>`<label>${label}<input name="${name}" maxlength="${limits[name]}" value="${e(f[name])}" required></label>`;
  const digit=(name,label,[min,max]=timing[name])=>`<label>${label}<input type="number" name="${name}" inputmode="numeric"
    min="${min}" max="${max}" value="${f[name]}" required></label>`;
  const art=(name,label,empty)=>`<label>${label}<select name="${name}">
    <option value="">${empty}</option>
    ${images.map(img=>`<option value="${img.id}"${f[name]===img.id?' selected':''}>${e(img.title)} · ${e(img.label)}</option>`).join('')}
    ${f[name]&&!images.some(i=>i.id===f[name])?`<option value="${f[name]}" selected>Unavailable · Replace or clear</option>`:''}
  </select></label>`;
  return `<form action="${base}" method="post" data-mg-form class="mg-fields">
    <input type="hidden" name="id" value="${next}">
    <input type="hidden" name="parent" value="${take?.id||''}">
    <input type="hidden" name="story" value="${story}">
    <h2>Write the three shots</h2>
    ${input('hook','01 · Catch their attention')}
    <div class="mg-pair mg-count">${digit('counter','02 · Number',[0,999999])}${input('unit','What that number means')}</div>
    ${input('title','03 · Title')+input('action','What should the viewer do next?')}
    <details><summary>Studio, type and colors</summary>
      ${input('brand','Studio or brand')}
      <label>Title type<select name="type">${options(typefaces,f.type)}</select></label>
      <label>Backdrop<select name="motif">${options({coast:'The lighthouse',orbit:'Orbit'},f.motif)}</select></label>
      <div class="mg-pair">${[['ink','Background'],['accent','Accent']].map(([k,v])=>`<label>${v}<input name="${k}" type="color" value="${f[k]}"></label>`).join('')}</div>
    </details>
    <details><summary>Logo and artwork</summary>
      <p>Pin your own PNG or JPEG in the <a href="/studio/library" target="_blank" rel="noopener">Library</a> before starting. Up to 4 MiB per still.</p>
      ${art('logo','Brand mark','Draw the studio monogram')+art('art','Product or scene','Use the animated backdrop')}
      <h3>Vector artwork</h3><p>Paste the <b>d</b> value of a single SVG path on a 100 × 100 canvas. Use one source per slot. The logo uses the accent color.</p>
      ${['mark','symbol'].map((k,i)=>`<label>${i?'Product path':'Logo path'}<textarea rows="2" name="${k}" maxlength="2400" placeholder="M0 100 L50 0 L100 100 Z">${e(f[k])}</textarea></label>`).join('')}
    </details>
    <details data-mg-timing><summary>Timing in frames</summary>
      <p>24 frames make one second. Count times start at the beginning of shot 2. Let the final value hold long enough to read.</p>
      <div class="mg-pair">${Object.entries({opening:'Hook',demo:'Demo',closing:'Payoff',rise:'Start counting',settle:'Settle on number'}).map(([k,v])=>digit(k,v)).join('')}</div>
    </details>
    <p data-mg-warn role="status"></p><button data-mg-save class="action" disabled>${take?'Save revision':'Save storyboard'}</button>
    <small>Private draft. No rendering or posting.</small>
  </form>`;
}

function review(view,e){
  const {take,before,images,base}=view;
  const here=home(view),b=take.plan;
  const stamp=`<input type="hidden" name="stamp" value="${take.stamp}">`;
  const only=take.changes?.fields.length===1&&take.changes.fields[0]==='counter';
  return `<div class="mg-review"><h2>Check the storyboard</h2>
    ${before?`<p data-mg-changes>${only?`Shot 2 only · ${before.plan.counter} → ${b.counter}. Check the meaning of the number and the time you have to read it.`:
      `Changed shots · ${take.changes.shots.join(', ')}. <a href="${base}/${before.id}">Open v${before.version}</a>`}</p>`:''}
    ${timeline(b).map(s=>`<div class="mg-line"><span>0${s.number}</span><div><small>${s.name} · ${s.end-s.start} frames</small>${e(s.copy)}</div></div>`).join('')}
    <p>${e(b.brand)} · ${typefaces[b.type]} · ${b.motif==='coast'?'Lighthouse':'Orbit'}</p>
    ${['logo','art'].filter(k=>b[k]).map(k=>{
      const img=images.find(i=>i.id===b[k]);
      return img?`<p><a href="/studio/library/assets/${img.assetId}#version-${img.id}">${e(img.title)} · ${e(img.label)}</a>
        <small>${e(img.rights||'Confirm usage rights')}. ${e(img.credit||'')}</small></p>`:'<p>Source image unavailable.</p>';
    }).join('')}
    <div class="mg-row">
      ${take.current?`<a data-mg-edit href="${here}/edit">Edit storyboard</a>`:`<a href="${base}/${take.history[0].id}">Open current version</a>`}
      <a data-mg-crew href="/studio/projects/${view.project.id}/canvas?studioWork=clip.${take.id}">Ask the launch team</a>
    </div>
    ${take.approved?`<p>Approved · v${take.version}</p>`:''}
    ${!take.current||!take.available?'<p>Rendering on hold. Check the latest version, source approval and original image pins.</p>':
      !take.approved?`<form method="post" data-mg-approve action="${here}/approve">
        ${stamp}
        ${checkbox('storyboard','I checked the three shots and read the invitation.')}
        ${checkbox('number','I can support this number and its label.')}
        ${checkbox('rights','I can use this artwork and copy in a private cut.')}
        <button class="action" disabled>Approve v${take.version}</button>
        <small>This allows a local render. Release stays separate.</small>
      </form>`:''}
  </div>`;
}
function print(view,e){
  const {take:t,canPrint}=view;
  const here=home(view);
  const show=t.approved&&t.available&&t.current;
  const file=shot=>'/studio/library/assets/'+shot.assetId+'/versions/'+shot.versionId;
  const video=f=>`<video playsinline controls preload="metadata" aria-label="${titles[f.format]} clip with ${f.sound==='mix'?'sound':'a silent track'}" src="${file(f)}/preview"></video>`;
  const completed=t.shots.filter(s=>s.board===t.id);
  if(!show&&!t.films.length&&!completed.length)return '';
  return `<section id="render" class="mg-print">
    ${show?`<h2>Make the launch clip</h2>
      <p>The host saves each completed shot as a silent Library asset. If the render stops, choose the same shape to continue. A sound pass reuses the pictures.</p>
      ${canPrint?`<form method="post" action="${here}/print" data-mg-print>
        <input type="hidden" name="stamp" value="${t.stamp}">
        <div class="mg-pair"><label>Movie shape<select name="format" disabled>${screens('landscape')}</select></label>
          <label>Sound<select name="sound" disabled><option value="silent">Silent proof</option><option value="mix">Original music and effects</option></select></label></div>
        <div data-mg-proof aria-label="Three frames in the selected shape">
          ${['Hook','Demonstration','Payoff'].map(label=>`<canvas width="360" height="203" aria-label="${label}"></canvas>`).join('')}
        </div>
        ${checkbox('confirm','I checked this shape and want a private MP4 in Library.')}
        <button type="submit" class="action" disabled>Render to Library</button>
        <button type="button" class="quiet" data-mg-stop hidden>Stop render</button>
        <p data-mg-job role="status"></p>
      </form>`:'<p>Enable local FFmpeg, ffprobe and Chromium on the host for rendering.</p>'}`:''}
    ${completed.length?`<details><summary>Reusable shots from this version · ${completed.length}</summary>
      <p>These are silent. Keep the ones you need pinned.</p>
      ${completed.map(s=>`<p><a href="/studio/library/assets/${s.assetId}#version-${s.id}">${titles[s.format]} · ${timeline(t.plan)[s.number-1].name} · ${s.frames} frames</a>${s.pinned?'':' · Pin again'}</p>`).join('')}
    </details>`:''}
    <div class="mg-files">${t.films.map(f=>{
      const r=f.report;
      const reuse=r.shots.filter(s=>s.reused).map(s=>s.number);
      return `<article id="out-${f.format}-${f.sound}" data-mg-output>
        <h3>${titles[f.format]} · ${f.sound==='mix'?'With sound':'Silent'}</h3>
        ${video(f)}
        ${openingCheck(f.format, f.sound === 'mix')}
        <div class="mg-row"><a href="${file(f)}/download">Download MP4</a>
          <a href="/studio/library/assets/${f.assetId}#version-${f.id}">Library and credits</a>
          ${f.pinned?`<a href="/studio/projects/${view.project.id}/content/recordings?source=${f.id}">Edit recording</a>`:'<small>Pin this output again to edit.</small>'}
        </div>
        <p>${r.width} × ${r.height} · ${r.frames} frames · ${r.fps} fps · ${reuse.length?'Reused shots '+reuse.join(', '):'Three new shots'}</p>
        <details><summary>Render receipt</summary>
          <form method="post" action="${here}/receipt" class="mg-receipt">
            <input name="version" type="hidden" value="${f.id}">
            <button class="quiet">Download receipt · JSON</button>
            <small>Timing, hashes and the host run. No images, text or private file paths.</small>
          </form>
          <p>${e(r.runtime)} · local host. Browser closed. Both media tracks verified. ${(r.elapsed/1000).toFixed(1)} s of ${(r.budget/1000).toFixed(1)} s allowed.</p>
          <p>Board <code>${t.stamp}</code><br>Type <code>${r.fontHash}</code><br>Picture code <code>${r.renderer}</code><br>Film <code>${f.sha256}</code></p>
          ${r.shots.map(shot=>{
            const item=t.shots.find(s=>s.id===shot.versionId);
            return `<p>Shot ${shot.number} · ${shot.frames} frames · ${shot.reused?'reused':'new'}
              ${item?`<a href="/studio/library/assets/${item.assetId}#version-${item.id}">Open shot</a>`:''}
              <br>Input <code>${shot.input}</code><br>Video <code>${shot.sha256}</code></p>`;
          }).join('')}
        </details>
      </article>`;
    }).join('')}</div>
  </section>`;
}

export function motionPage(view,e){
  const {project,base,items,take:t,edit,source,story}=view;
  const root='/studio/projects/'+project.id;
  return `<div data-launch-clip class="mg">
    <nav class="mg-row"><a href="${root}/content">← Content Studio</a><a href="${root}/marketing">Marketing</a>
      ${t||story?`<a href="${base}">New clip</a>`:''}
      ${edit&&t?`<a href="${home(view)}">Cancel revision</a>`:''}
      ${items.length?'<a href="#mg-clips">Saved clips</a>':''}
    </nav>
    <p class="mg-kicker">${e(project.title)} · Private · ${t?(edit?'Revising ':'')+'v'+t.version:'New board'}</p>
    <h1>Launch clip</h1>
    <p class="mg-deck">${edit?'Show one idea in three shots. Try the cut in silence, then listen for the reveal.':
      'Read all three shots at normal speed. Does the number make sense before the invitation appears?'}</p>
    ${source?`<p><a href="${root}/story-lab/${source.id}">From Story lab · ${e(source.title)} · take ${source.version}</a>
      · Only the title comes from this scene. Review the sample copy before you use it.</p>`:story?'<p>This scene changed. Start a fresh board from its current approval.</p>':''}
    <div class="mg-layout">${stage(view,e)}${edit?editor(view,e):review(view,e)}</div>
    ${t&&!edit?print(view,e):''}
    ${t?.history.length>1?`<nav class="mg-row"><strong>Versions</strong>${t.history.map(v=>`<a href="${base}/${v.id}"${v.id===t.id?' aria-current="page"':''}>v${v.version}</a>`).join('')}</nav>`:''}
    ${items.length?`<section id="mg-clips"><h2>Saved clips</h2>
      ${items.map(item=>`<a class="mg-saved" href="${base}/${item.id}"><strong>${e(item.title)}</strong>
        <small>v${item.version} · ${item.approved?'Approved':'Draft'}</small></a>`).join('')}</section>`:''}
    <footer>Type · <a href="/motion/editorial-license.txt">Fraunces</a> · <a href="/motion/poster-license.txt">Barlow Condensed</a></footer>
  </div>${t?.films.length && !edit ? openingScript() : ''}
    <script type="module" src="/motion/client.mjs"></script>`;
}
