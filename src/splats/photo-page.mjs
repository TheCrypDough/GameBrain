const url=(file,op)=>'/studio/library/assets/'+file.asset_id+'/versions/'+file.id+'/'+op;
const accept='accept="image/png,image/jpeg,image/webp"';

export function photoForm({base,canMake,images,photo,starter,project},e){
  const choice=starter??photo?.original;
  const pins=choice&&!images.some(v=>v.id===choice.id)?[choice,...images]:images;
  return `<details data-photo id="make-photo" ${starter?'open':''}><summary>Make from a photo</summary>
    <p>One view gives you a little camera movement. A doorway needs pictures from both sides and a floor plan for collision. Keep glass, hair and reflections in view as you check the estimate.</p>
    ${canMake?`<form action="${base}/photo" method="post" enctype="multipart/form-data" data-photo-form>
      <div class="gs-grid">
        <label>Upload a photo<input type="file" ${accept} name="photo"></label>
        <label>Or use a pinned image<select name="pin"><option value="">Use the upload</option>
          ${pins.map(v=>`<option value="${v.id}" ${choice?.id===v.id?'selected':''}>${e(v.title)} · ${e(v.label??'Photograph')}</option>`).join('')}
        </select></label>
      </div>
      <p>Use JPEG, PNG or WebP. Up to 16 MiB and 24 megapixels per image. Studio keeps original files privately, including embedded location data.</p>
      <label>Title<input name="title" required maxlength="96" value="${e(starter?.title.slice(0,96)??'')}" placeholder="Through the window"></label>
      <details><summary>Adjust depth & lens</summary>
        <div class="gs-grid">
          <label>Depth · %<input type="number" name="amount" min="0" max="100" required value="${photo?.recipe.amount??55}"></label>
          <label>Film view · °<input type="number" name="fov" min="25" max="100" required value="${photo?.recipe.fov??65}"></label>
        </div>
        <label>Optional depth map<input type="file" name="map" ${accept}></label>
        <p>Use a matching grayscale image with the nearest objects white, or leave blank for local estimation. A new pass needs a fresh map if you supplied one before.</p>
        <label class="gs-confirm"><input name="reverse" type="checkbox" value="yes">Invert depth for a map with dark foreground</label>
      </details>
      <div class="gs-grid">
        <label>Credit<input name="credit" required maxlength="200" value="${e(starter?.credit??'')}" placeholder="Photographer and map author"></label>
        <label>Usage rights<input name="rights" required maxlength="400" value="${e(starter?.rights??'')}" placeholder="My own work"></label>
      </div>
      <label class="gs-confirm"><input type="checkbox" value="yes" name="clear" required>I can use these images and create derivatives privately.</label>
      <button class="gs-primary">Create photo splat</button>
      <p data-photo-progress role="status">Runs on this Studio host. Keep the page open for up to a minute.</p>
    </form>`:`<p>Run <code>npm run setup:splats</code> on your Studio host and restart with private Library storage. The optional setup installs a separate Python environment and verifies a 99 MB model. Photos stay on your host.</p>`}
    <p><a href="/studio/projects/${project.id}/places">Find location photos</a></p>
    <p>Need a full capture? <a href="https://superspl.at/?features=downloadable&amp;time=all" target="_blank" rel="noreferrer">Find downloadable scenes ↗</a> and check the individual license, author credit and rights for your use. Import a compatible PLY under Change capture.</p>
  </details>`;
}

export function photoPanel({photo},e){
  if(!photo)return '';
  const {recipe,original,depth,supplied,capture}=photo;
  const preview=(file,title)=>file?`<figure><img src="${url(file,'preview')}" alt="${title}">
    <figcaption><a href="${url(file,'download')}">${title} ↓</a></figcaption></figure>`:`<p>Pin the ${title.toLowerCase()} again to compare.</p>`;
  return `<section class="sp-photo" data-made-photo>
    <div class="gs-row"><strong>Single view · Estimated scale</strong><a href="${url(capture,'download')}">Download PLY ↓</a></div>
    <details><summary>Compare photo & depth</summary>
      <div class="gs-grid">${preview(original,'Original') + preview(depth,'Near in white')}</div>
      <p>${e(recipe.method)} · ${recipe.width} × ${recipe.height} source · ${recipe.w} × ${recipe.h} samples · depth ${recipe.amount}%${recipe.reverse?', inverted':''}. ${supplied?`<a href="${url(supplied,'download')}">Original map ↓</a>`:''}</p>
      <p>Check the first frame against the photo. Watch foreground edges during the small sideways move. Holes or stretched walls call for another view. The unseen side and collision still need to be built.</p>
    </details>
  </section>`;
}
