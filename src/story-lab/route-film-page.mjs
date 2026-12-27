const duration=frames=>(frames/24).toFixed(2).replace(/\.?0+$/u,'')+' s';

export function routeFilmLinks(base,id,films,e){
  if(!films?.length)return '';
  return `<details class="sp-films" data-route-history>
    <summary>Saved route films · ${films.length}</summary>
    ${films.map(f=>`<p><a href="${base}/${id}/path-film?version=${f.id}">${e(f.title)}</a> · ${e(f.created.slice(0,16).replace('T',' '))} UTC</p>`).join('')}
  </details>`;
}

export function routeFilmForm(base,id,{filmChoices,canPrint,canBlend},e){
  if(!canPrint&&!canBlend)return `<p>Enable the local movie renderer and Library to save a single ending as an MP4.</p>`;
  const selected=filmChoices.find(r=>r.original);
  return `<form class="sp-route" method="post" action="${base}/${id}/path-film" data-route-film>
    <div>
      <label for="route-ending">Make a film of one ending</label>
      <select name="subject" id="route-ending" aria-describedby="route-selection">
        ${filmChoices.map(row=>`<option value="${row.subject}" data-route="${row.route}" data-frames="${row.frames}" data-staged="${row.staged}"
          data-name="${e(row.label)}"${row.original?' selected':''}>${e(row.label)}${row.original?' · Original film':''}</option>`).join('')}
      </select>
      <output for="route-ending" id="route-selection">${e(selected.label)} · ${selected.frames} frames at 24 fps</output>
    </div>
    <div class="sl-actions">
      <button class="quiet" type="button" data-use-route hidden>Use my choices</button>
      ${canPrint?'<button class="action" type="submit" name="intent" value="render" data-make-movie>Render MP4</button>':''}
      ${canBlend?`<button class="quiet" type="submit" name="intent" value="blender" data-route-blender${selected.staged?'':' disabled'}>Download Blender film</button>`:''}
      <button class="quiet" type="button" hidden data-stop-movie>Stop</button>
    </div>
    <div class="sp-route-status">
      <progress aria-label="Film frames" max="${selected.frames}" value="0" hidden></progress>
      <p role="status">A private copy with captions. Your story and its other endings stay as written.</p>
      ${canBlend?`<p data-route-set-tip>${selected.staged?'Blender includes the chosen 3D sets and captions. Check them before sharing.':
        'Stage and approve every set on this route for Blender.'}</p>`:''}
    </div>
  </form>`;
}

export function routeFilmPage({base,project,id,routeFilm:film},e){
  const {plan,current,pinned,board,canPlace,versionId,assetId}=film;
  const root='/studio/projects/'+project.id,review=base+'/'+id,url=review+'/path-film';
  const library='/studio/library/assets/'+assetId,media=library+'/versions/'+versionId;
  const captions=url+'?captions='+versionId;
  const labels=['Opening','Clue','Reaction','Payoff'];
  const timeline=root+'/content/storyboards/';
  return `<div class="sl sp sp-print" data-route-review>
    <nav><a href="${review}#review">← Author review</a>
      ${current?`<a href="${review}/paths">Try another ending</a>`:''}
    </nav>
    <span class="sl-tag">${current?'Private film':'Earlier approval'} · ${plan.frames} frames · ${duration(plan.frames)} · 24 fps</span>
    <h1>${e(film.sources[0].title)}</h1>
    <p class="sp-opening">${e(film.actions.join(' → '))}</p>
    <div class="sp-film-grid" data-film-output>
      <div>
        <video controls playsinline preload="metadata" src="${media}/preview" aria-label="Your route film">
          ${current?`<track kind="captions" label="Story captions" srclang="en" src="${captions}">`:''}
        </video>
        ${plan.shots.map(({start,line,clue})=>`<p hidden data-quote="${start}">${e(line)}${clue?`<span>${e(clue)}</span>`:''}</p>`).join('')}
      </div>
      <div>
        <h2>Review the cuts</h2>
        ${film.sources.map((source,index)=>`<section>
          <a href="${base}/${source.id}#review">${index+1} · ${e(source.title)} · Take ${source.version}</a>
          <p>${e(source.action)}</p>
          <div class="sl-actions sl-seek" aria-label="Scene ${index+1}">
            ${plan.shots.slice(index*4,index*4+4).map(({start,end},i)=>`<button class="quiet" type="button"
              data-film-frame="${start}" disabled>${labels[i]}<small>F${start}–${end-1}</small></button>`).join('')}
          </div>
        </section>`).join('')}
      </div>
    </div>
    <div class="sl-actions">
      ${current?`<a class="action" href="${media}/download">Download MP4</a>
        <a href="${captions}">Download captions</a>
        ${pinned?`<a href="${root}/content/recordings?source=${versionId}">Edit recording</a>`:''}`:''}
      <a href="${library}#version-${versionId}">Library version${pinned?'':' · Pin again'}</a>
    </div>
    ${film.canBlend?`<form method="post" action="${url}">
      <input type="hidden" name="subject" value="${e(film.subject)}">
      <button class="quiet" name="intent" value="blender" data-route-blender>Download Blender film</button>
      <p>Contains this route’s editable sets and timed captions. The MP4 stays in your Library.</p>
    </form>`:''}
    ${!current?'<p>A scene or its approval has changed. This film stays with the earlier takes. Preview the current scenes to make another film.</p>':''}
    ${board?`<p><a data-route-board href="${timeline}${board}/2">Open original storyboard with footage</a></p>`:
      current&&pinned?canPlace?`<form data-route-place method="post" action="${url}">
        <input type="hidden" name="intent" value="place"><input type="hidden" name="version" value="${versionId}">
        <p>Trim or reorder the ${plan.shots.length} shots on a new storyboard. The approved scenes stay intact.</p>
        <button class="quiet">Make editable storyboard</button>
      </form>`:'<p>One shot is under 0.1 seconds. The recording editor keeps the original timing.</p>':''}
  </div><script type="module" src="/story-lab/paths-client.mjs"></script>`;
}
