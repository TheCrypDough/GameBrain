// Keep the shelf short. Open the cut at the actual player before asking
// the creator to attach a movie or choose a release destination.
export function nextScreening(base,path,offer,e){
  if(!offer)return '';
  if(offer.state==='saved')return `<a data-cut-finish class="cs-link" href="${base}/finish?revision=${e(offer.revisionId)}">Finish &amp; share · <bdi>${e(offer.label)}</bdi> →</a>`;
  if(offer.state==='ready')return `<a data-cut-review class="cs-link" href="${path}#screening">Watch &amp; save for review →</a>`;
  return `<a data-cut-render class="cs-link" href="${path}#render-copy">${offer.state==='changed'?'Render current timeline':'Render for review'} →</a>`;
}

export function cutScreening(base,path,title,number,offer,e){
  if(!offer||offer.state==='first')return '';
  if(offer.state==='changed')return `<p data-cut-changed>This movie may differ from your current edit.
    <a href="#render-copy">Render the current timeline</a> to review the shots, captions and mix together.</p>`;
  if(offer.state==='saved')return `<p>${nextScreening(base,path,offer,e)}</p>`;
  const {render,stamp}=offer;
  const suffix=' · Cut '+number;
  const label=title.slice(0,80-suffix.length).replace(/[\uD800-\uDBFF]$/u,'').trimEnd();
  return `<details data-cut-save data-guide-clear>
    <summary>Save for review</summary>
    <form action="${path}/screening" method="post">
      <input type="hidden" name="render" value="${e(render.id)}">
      <input type="hidden" name="preview" value="${e(render.preview.id)}">
      <input type="hidden" name="sha256" value="${e(render.preview.sha256)}">
      <input type="hidden" name="stamp" value="${stamp}">
      <label>Version name<input name="label" required maxlength="80" value="${e(label+suffix)}"></label>
      <label>Revision notes<textarea name="notes" required maxlength="2400" rows="2" placeholder="What changed in this cut?"></textarea></label>
      <label>Where can this version go?
        <select name="use" aria-describedby="cut-use">
          <option value="private">Private screening only</option>
          <option value="release">Allow a later release on Discover</option>
        </select>
      </label>
      <p id="cut-use">Saving attaches the video${render.captions?' and captions':''} to one version. To release a private cut, render it again.
        Discover requires separate acceptance and publication.</p>
      <button class="action">Save &amp; open review</button>
      <p class="muted">No one gets a link until you share it.</p>
    </form>
  </details>`;
}
