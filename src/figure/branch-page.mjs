export function branchContent(view,e){
  const {base,first,sources,previous,history,team}=view;
  const starting=team?.draft??previous;
  const url=base+'/branching-film';
  const data={base,first,sources,rows:starting?.rows??[],memories:starting?.memories??[],credits:starting?.credits??[],directions:starting?.directions??[],
    team:team?{id:team.id,version:team.version,decision:team.decision,groups:team.groups}:null};
  const title=starting?.title??'';
  const ready=previous?`<section class="bf-saved">
    <div><strong>${e(previous.title)}</strong><p>${e(previous.label)} · Saved film</p>
      ${previous.captionScenes?.length?`<p>Story captions in scenes ${previous.rows.flatMap((r,i)=>previous.captionScenes.includes(r.id)?[i+1]:[]).join(', ')}</p>`:''}</div>
    <div class="ip-files">
      <a href="${base}/canvas?revision=${e(previous.id)}" data-bf-play>Play on Canvas →</a>
      <a href="${base}/revisions/${e(previous.id)}/play/export?format=html" download data-bf-download>Download offline HTML ↓</a>
      <a href="${url}?godot=${e(previous.id)}" download data-bf-godot>Godot project ↓</a>
    </div>
  </section>`:'';
  return `<section class="ip ip-studio bf" data-bf="${e(JSON.stringify(data))}">
    <header class="ip-top">
      <div><a href="${base}/film-stage">← Film stage</a>
        <h1>Branching film</h1></div>
      <div class="ip-files">
        ${previous?`<a href="${url}">New film</a>`:''}
        <a href="${base}/workspace?job=takeover">Meet the crew</a>
        ${sources.length?'<a href="#bf-review">Trace &amp; build</a>':''}
        <a href="#bf-history">Saved films</a>
      </div>
    </header>
    ${ready}
    ${previous?'<p class="bf-fine">Godot 4 includes every route, the included recordings and editable 3D sets. The lighting and effects will look different. Unzip and import godot/project.godot.</p>':''}
    ${team?`<p class="bf-saved"><span>Discussion ${team.version} · Private film draft</span>
      <a href="#story-replies" data-bf-jump>Review story replies ↓</a></p>`:''}
    ${!sources.length?`<article class="bf-empty">
      <h2>Start with a decision</h2>
      <p>Save a scene on Film stage and choose <b>Make it playable</b>. Give the player an action on each side and build the scene. Then build a second scene so one decision can lead to the next.</p>
      <a href="${base}/film-stage">Open Film stage →</a>
    </article>`:`<div class="bf-layout" data-bf-layout inert>
      <div>
        <div class="bf-open">
          <h2>Connect the scenes</h2>
          <p>Each choice can end the film or lead to another decision. Use <b>Remember a choice</b> in a later scene. A player can take the same route but see a different result after meeting someone, making a promise or returning.</p>
          <div class="bf-add">
            <label>Playable revision<select data-bf-library></select></label>
            <button type="button" data-bf-add>Add scene</button>
          </div>
          <p class="bf-fine">Showing up to 72 recent builds and the ones used here. Reopen an older build in Make it playable to start there.</p>
        </div>
        <div class="bf-overview">
          <div class="bf-meta"><strong data-bf-summary></strong><div class="bf-legend"><span>Left ↑</span> · <span>Right ↓</span></div></div>
          <nav data-bf-map aria-label="Paths between scenes"></nav>
        </div>
        <div data-bf-rowset></div>
        <p class="bf-fine">Want a different reaction or shot? Open the scene, build another revision, then reopen this film to replace a scene and keep its links.</p>
      </div>
      <aside class="bf-check" id="bf-review">
        <article>
          <h2>Trace a path</h2>
          <p data-bf-check role="status"></p>
          <div data-bf-rehearse></div>
        </article>
        <form data-bf-save method="post">
          <h2>${previous?'Build a new version':'Build the film'}</h2>
          <label>Audience title<input name="title" maxlength="80" dir="auto" placeholder="Name your film" required value="${e(title)}"></label>
          <label>Private revision label<input name="label" maxlength="80" dir="auto" placeholder="First cut" required value="${e(team?.draft.label??'')}"></label>
          <div data-bf-credits></div>
          <p class="bf-fine">The full movie includes every path. Scene titles, actions, conditional lines and endings will be public to anyone with the file. Private labels and crew notes stay in Studio.</p>
          <fieldset class="ip-captions" data-bf-tracks hidden>
            <legend>Story captions</legend>
            <p class="bf-fine">Open a scene to review both endings. Only the tracks you check travel with this film and its Godot project.</p>
            <div data-bf-picks></div>
            <p role="status" data-bf-caption-status></p>
          </fieldset>
          <label data-bf-permit class="bf-permit" hidden>
            <input type="checkbox" name="include"><span data-bf-media></span>
          </label>
          <button class="ip-main" disabled>Build film</button>
          <p data-bf-status role="status"></p>
        </form>
      </aside>
    </div>`}
    <section id="bf-history">
      <h2>Saved films</h2>
      ${history.length?`<ul>${history.map(row=>`<li><a href="${url}?revision=${e(row.id)}">${e(row.label)}</a></li>`).join('')}</ul>`:
        '<p>New films are private until you share them.</p>'}
    </section>
  </section><script type="module" src="/figure/branch-client.mjs"></script>`;
}
