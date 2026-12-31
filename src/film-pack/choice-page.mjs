import {e,layout} from '../studio-pages.mjs';
import {filmBody} from './choice-body.mjs';

function menu(items,selected){
  return ['render','pin'].map(kind=>{
    const list=items.filter(c=>c.kind===kind);
    return list.length?`<optgroup label="${kind==='pin'?'Pinned videos':'Finished cuts'}">
      ${list.map(c=>`<option value="${e(c.source)}" data-url="${e(c.url)}"${c.source===selected?' selected':''}>${e(c.title)} · ${e(c.info)}${c.language?' · '+e(c.language):''}</option>`).join('')}
    </optgroup>`:'';
  }).join('');
}

export function choicePage({project,base,current,edit},row,items,first,history,native){
  const content='/studio/projects/'+project.id+'/content';
  const path=current?base+'/'+current.id:base+'?detail='+row.id;
  const heading=edit?'Film both endings':current.title;
  function ending(key,slot,label){
    const selected=current?.entries[slot].source;
    const ref=items.find(c=>c.source===selected);
    return `<section class="gbc-end">
      <span class="gbc-part">${label}</span>
      <p class="gbc-words">${e(row.copy[key])}</p>
      <div class="gbc-clip">
      ${edit?`<label>Ending clip<select data-film-end required name="${key}" aria-label="${label} clip">
        <option value="">${selected&&!ref?'Missing · choose another clip':'Choose a clip'}</option>${menu(items,selected)}
      </select></label>`:`<p>${ref?e(ref.title):'Missing clip · restore this version or edit the cut.'}</p>`}
      <video controls playsinline preload="metadata" aria-label="${label} preview"${ref?' src="'+e(ref.url)+'"':' hidden'}></video>
      </div>
    </section>`;
  }
  const ready=!!first&&(!current||current.entries.slice(1).every(r=>items.some(c=>c.source===r.source)));
  const form=edit?`<label>Movie title<input required maxlength="80" name="title" value="${e(current?.title??row.title)}"></label>`:'';
  const versions=history.map(v=>`<li><a href="${base}/${v.id}"${v.id===current.id?' aria-current="page"':''}>v${v.number} · ${e(v.title)}</a></li>`).join('');
  return layout(heading,`<article class="gbc-edit" data-film-desk>
    <a class="back" href="${content}/details/${row.id}">← ${e(row.title)} · v${row.version}</a>
    <h1>${e(heading)}</h1>
    ${current?`<div class="gbc-actions"><span>Movie v${current.number}</span>
      <a href="${edit?path:path+'/edit'}">${edit?'Open saved movie':'Edit as a new version'}</a>
      <details><summary>Version history</summary><ul>${versions}</ul></details></div>`:
      '<p>Pick two shots that show the consequences of this choice. You can try both before saving. A saved movie also appears in Scenes for games.</p>'}
    <section class="gbc-opening">
      ${first?`<video controls playsinline preload="metadata" src="${e(first.url)}" aria-label="Opening shot"></video>`:
        `<a href="/studio/library/assets/${row.asset_id}#version-${row.version_id}">Pin the exact opening clip again</a>`}
      <div><span class="gbc-part">Opening · Watch for the ring</span><p>${e(row.copy.prompt)}</p>
        <small>The saved path appears when you play the movie.</small></div>
    </section>
    <form method="post" action="${edit&&current?path+'/edit':path}" data-film-editor>
      <div class="gbc-outcomes">${ending('found',1,'Found · Tap the ring')}${ending('missed',2,'Passed by · Wait or let it pass')}</div>
      ${form}
      <div class="gbc-actions">
        <button class="action" type="button" data-film-play disabled>Play the movie</button>
        ${edit?`<button class="quiet" type="submit" name="action" value="save"${!first?' disabled':''}>${current?'Save another version':'Save private movie'}</button>`:''}
        <a href="${base}">Scenes for games</a>
      </div>
      <p data-film-status role="status"></p>
    </form>
    ${!edit&&ready?`<section class="gbc-summary">
      <h2>Take the movie with you</h2>
      <p>Choose a single HTML file for up to 96 MiB of clips, or unzip and open <code>index.html</code> for a larger movie. In a browser or Three.js game, ask the movie which path the player took before you resume control.</p>
      <form method="post" action="${path}/download">
        <div class="gbc-actions"><button class="action" name="format" value="choice-html">Download offline movie</button>
          <button class="quiet" name="format" value="film-pack">Browser and Three.js ZIP</button></div>
        ${native?`<div class="gbc-actions"><button class="quiet" name="format" value="godot-scenes">Playable Godot project</button>
          <button class="quiet" name="format" value="unreal-scenes">Playable Unreal project</button></div>
          <details><summary>Individual film events for Unity</summary>
          <p>The Unity player packages Choice, Found and Passed separately. Wire up the action in your game.</p>
          <div class="gbc-actions">
          <button class="quiet" name="format" value="unity-scenes">Unity</button>
          </div></details>`:''}
      </form>
      <p>Includes the opening, path, both endings, their sound, captions and your three lines. Check rights and media metadata before sharing.</p>
    </section>`:''}
    <dialog class="gbc-screen" aria-label="Play this movie" data-film-screen>${filmBody}</dialog>
    <script type="module" src="/film-pack/choice-editor.mjs"></script>
  </article>`,'studio');
}
