function screening({root,selected,latest,source,boardPath,history,timing,board,base},e){
  if(!selected)return '';
  const {assetId,versionId,pinned,placed,report}=selected;
  const file=`/studio/library/assets/${assetId}/versions/${versionId}`;
  const short=timing.some(s=>s.endMs-s.startMs<100);
  const count=selected.choices.filter(k=>k!=='card').length;
  return `<section id="film" data-film-output>
    <p class="ms-kicker">Rehearsal ${history.length-history.indexOf(selected)} · Private</p>
    <video controls playsinline preload="metadata" aria-label="Private film rehearsal" src="${file}/preview"></video>
    <div class="ms-cuts" role="group" aria-label="Review each cut">
      ${timing.map(({start},i)=>`<button class="quiet" data-film-frame="${start}" type="button" disabled>0${i+1} · F${start}</button>`).join('')}
    </div>
    ${board.shots.map((s,i)=>`<p hidden data-quote="${timing[i].start}" dir="auto">${e(s.picture)}</p>`).join('')}
    <p>${report.frames} frames · 24 fps · ${count} ${count===1?'still':'stills'} · Silent</p>
    <div class="ms-line"><a href="${file}/download">Download MP4</a>
      <a href="${root}/manuscript/${source.revision}/compare?board=${board.id}&amp;print=${versionId}">Compare this rehearsal</a>
      <a href="/studio/library/assets/${assetId}#version-${versionId}">${pinned?'Library version':'Pin again'}</a>
      ${pinned?`<a href="${root}/content/recordings?source=${versionId}">Edit recording</a>`:''}
    </div>
    ${placed?`<a class="action" href="${boardPath}/${placed}#sequence-actions">Open placed shots · Board v${placed}</a>`:
      source.changed?'':!pinned?'<p>Pin the rehearsal again to use it in the editor.</p>':
      latest!==1?'<p>The storyboard has newer edits. This rehearsal stays separate. Open it in the recording editor.</p>':
      short?'<p>A shot is shorter than the 0.1 s minimum for a rough cut. Use the complete film in the recording editor.</p>':
      `<form method="post" action="${base}/place">
        <input type="hidden" name="version" value="${versionId}">
        <p>Place this video as three timed clips on board v2. From there you can create a rough cut. Keep the source pictures pinned.</p>
        <button class="action" type="submit">Place shots on storyboard</button>
      </form>`}
    ${history.length>1?`<details><summary>All rehearsals · ${history.length}</summary>
      ${history.map((row,i)=>`<div><a href="${base}?print=${row.versionId}#film"${row===selected?' aria-current="page"':''}>
        Rehearsal ${history.length-i} · ${row.choices.map(k=>k==='card'?'Card':'Still').join(' / ')}</a></div>`).join('')}
    </details>`:''}
  </section>`;
}

function pictures({images,root,base,timing,board,selected,available,source},e){
  if(source.changed)return '<p>The chapter approval changed. Open the latest approved passage to make another film.</p>';
  if(!available)return '<p>For a rehearsal MP4, enable local FFmpeg, ffprobe and Chromium on your Studio host.</p>';
  return `<form method="post" action="${base}/render" data-print-film>
    <h2>${selected?'Try different pictures':'Choose three pictures'}</h2>
    <p>A card shows the shot name and picture direction. A pinned still replaces the card and fits inside the frame without cropping. Sound notes stay in Studio.</p>
    <details><summary>Add stills from the Library</summary>
      <p>Pin a still PNG or JPEG to this project, then reload here. Each still can be up to 4 MiB and 16 megapixels, with at most 8,192 pixels per side.</p>
      <a href="/studio/library" target="_blank" rel="noopener">Open Library ↗</a>
    </details>
    <div class="ms-reel-shots">
      ${board.shots.map((s,i)=>{
        const t=timing[i],choice=selected?.choices[i];
        const missing=choice&&choice!=='card'&&!images.some(x=>x.id===choice);
        return `<fieldset data-picture><legend>0${i+1} · F${t.start}–${t.end-1}</legend>
          <label><strong dir="auto">${e(s.title)}</strong>
            <select name="still${i+1}" required data-lock>
              ${missing?'<option value="" disabled selected>Choose a pinned picture</option>':''}
              <option value="card">Written card</option>
              ${images.map(image=>`<option value="${image.id}" data-preview="${root}/content/launch-clips/images/${image.id}"${image.id===choice?' selected':''}>${e(image.title)} · ${e(image.label)}</option>`).join('')}
            </select>
          </label>
          <div class="ms-reel-still">
            <blockquote dir="auto">${e(s.picture)}</blockquote>
            <img hidden alt="Still for shot ${i+1}">
          </div>
          <small role="status" data-warning></small>
        </fieldset>`;
      }).join('')}
    </div>
    <p>Save a silent movie in the private Library. Repeating the same three pictures opens the saved movie.</p>
    <button class="action" type="submit">Make rehearsal MP4</button>
    <div data-film-progress hidden><progress aria-label="Frames rendered" value="0" max="${timing.at(-1).end}"></progress>
      <p role="status">Preparing pictures…</p>
    </div>
  </form>`;
}

export function reelContent(view,e){
  const {boardPath,board,source,base,timing}=view;
  return `<div class="ms ms-reel-page" data-reel data-shape="${board.format}">
    <nav aria-label="Rehearsal"><a href="${boardPath}/1#film-timing">← Storyboard v1</a>
      <a href="${base}/cues" download>Picture directions · VTT</a></nav>
    <p class="ms-kicker">Film rehearsal · ${board.format==='portrait'?'9:16':'16:9'} · ${+(timing.at(-1).end/24).toFixed(3)} s</p>
    <h1 dir="auto">${e(board.title)}</h1>
    ${source.changed?'<p>Earlier chapter approval · Saved movies are preserved.</p>':''}
    ${screening(view,e)}
    ${pictures(view,e)}
    <noscript>Enable JavaScript to preview your selected pictures and step between shots.</noscript>
  </div><script type="module" src="/manuscript/reel-client.mjs"></script>`;
}
