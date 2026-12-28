import {formats,scenes,eases,shotTime} from './shot.mjs';

export function actorShotContent({project,actor,record,shot,history,printing,film},e){
  const back='/studio/projects/'+project.id+'/actors/'+actor.id,url=back+'/film';
  const {width,height,frames}=shotTime(actor.data,shot);
  const config={url,id:record?.id??null,figure:actor.data,shot,printing,film,base:'/studio/projects/'+project.id};
  const select=(key,title,values)=>`<label>${title}<select disabled data-shot-option="${key}">${Object.entries(values).map(([id,item])=>
    `<option value="${id}"${id===String(shot[key])?' selected':''}>${e(Array.isArray(item)?item[0]:item)}</option>`).join('')}</select></label>`;
  const range=(key,label,min,max)=>`<label class="ac-range"><span>${label}<output data-shot-value="${key}"></output></span>
    <input type="range" disabled data-shot-angle="${key}" min="${min}" max="${max}" value="${shot.start[key]}"></label>`;
  const recent=history.slice(0,15);
  return `<div class="ac af" inert data-actor-shot="${e(JSON.stringify(config))}">
    <header class="ac-head">
      <div><div class="ac-links"><a href="${back}">← ${e(actor.name)} · Take v${actor.version}</a>
        <a href="${back}/stage">Film stage · Direct a scene →</a>
          <a href="#ac-shots">Saved shots</a></div>
        <h1>${record?'Shot '+record.number:'Film this take'}</h1></div>
      <div class="ac-save">
        <button data-shot-save class="ac-main">${record?'Save another shot':'Save shot'}</button>
        <button data-shot-render hidden>Render MP4</button>
        <button data-shot-pin hidden>Pin movie</button>
        <button data-shot-cut hidden>Start rough cut</button>
        <a data-shot-editor hidden>Open rough cut →</a>
      </div>
    </header>
    <div class="ac-status"><span data-shot-state role="status"></span><span data-shot-error role="alert"></span></div>
    <div class="ac-desk">
      <section class="ac-preview" aria-label="Shot preview">
        <div class="af-screen" data-shot-screen="${shot.frame}">
          <canvas data-shot-canvas width="${width}" height="${height}" aria-label="Animated shot"></canvas>
          <p data-ac-fallback role="status">Setting up the camera…</p>
        </div>
        <div class="ac-transport">
          <button class="ac-main" data-shot-play>Play</button>
          <button data-shot-step="-1" aria-label="Previous frame">−</button>
          <input type="range" aria-label="Shot frame" data-shot-time min="1" max="${frames}" value="1">
          <button data-shot-step="1" aria-label="Next frame">+</button>
          <output data-shot-current></output>
        </div>
        <div class="ac-under"><span data-shot-info></span><button data-shot-hold>Hold this angle</button>
          <a data-shot-file hidden download>MP4 ↓</a></div>
        <div data-shot-finished hidden>
          <h2>Rendered movie</h2>
          <video playsinline controls preload="metadata" data-shot-movie></video>
        </div>
      </section>
      <section class="ac-inspector" aria-label="Camera move">
        <div data-ac-panel>
          <div class="ac-fields">
            ${select('frame','Frame',formats)}${select('background','Backdrop',scenes)}
            ${select('ease','Timing',eases)}${select('repeats','Action repeats',{1:'Once',2:'Twice',3:'Three times'})}
          </div>
          <div class="ac-links"><button data-shot-point="start" aria-pressed="true">Start camera</button>
            <button data-shot-point="end" aria-pressed="false">End camera</button></div>
          <p class="ac-hint">Set the first and last frames, then play. The camera follows the actor. Hold this angle keeps the current framing for the entire shot.</p>
          ${range('yaw','Orbit',-180,180)}${range('pitch','Tilt',-16,32)}
          ${range('zoom','Zoom',65,300)}${range('shift','Horizontal framing',-35,35)}
          ${range('rise','Headroom',-35,35)}
          <button data-shot-reset>Reset to opening settings</button>
          <p class="ac-hint">A saved shot keeps its source performance. Render a silent local movie, then add voice, sound and other shots in the editor. A green screen omits the ground shadow.</p>
        </div>
      </section>
    </div>
    <section id="ac-shots">
      <h2>Shots for this take</h2>
      ${recent.length?'':'<p class="ac-hint">Saved shots will appear here.</p>'}
      <ol data-ac-list>${recent.map(row=>`<li><a href="${url}/${row.id}"${row.id===record?.id?' aria-current="page"':''}>
        Shot ${row.number} · ${e(formats[row.frame][0])} · ${row.printed?'Rendered':'Camera saved'}</a></li>`).join('')}</ol>
      ${history.length>15?`<button data-shot-more="${recent.at(-1).number}">Earlier shots</button>`:''}
    </section>
  </div><script type="module" src="/figure/shot-client.mjs"></script>`;
}
