import { types } from '../places/location.mjs';
import { measuredSet } from './practice.mjs';
import { lampCheck } from '../survey/lesson.mjs';
import { markFor } from './new-view.mjs';

const extraUrl=(base,id)=>base+'?extra='+id;
const asset=v=>'/studio/library/assets/'+v.asset_id+'/versions/'+v.version+'/preview';

export function newAngle(view,e,urls,grade){
  const {record:r,selected,pictures,path,ready,storage,source,history,viewChecks:checks=[],project,choice}=view;
  const {report,capture,digest}=r;
  const base=path+'/'+capture,origin=r.parent||capture;
  const given=new Set(r.sources.map(v=>v.sha256));
  const roles=Object.entries(types).filter(([key])=>key!=='plan');
  const choices=pictures.filter(v=>v.pinned&&v.role!=='plan'&&!given.has(v.sha256));
  const marked=measuredSet(r.sources);
  const title='Between 11 and 12'+(marked?' with markers':'');
  const example=(marked||lampCheck(r,urls))&&!choices.some(v=>v.title===title&&v.credit==='GameBrain');
  const blocked=!storage||!ready||!source||report.poses.some(p=>!urls[p.index]);
  const welcome=choices.some(v=>v.version===choice);
  const form=`<details id="new-view" data-new-view ${choice?'open':''}>
    <summary>Test a new angle${checks.length?' · Latest v'+checks[0].version:''}</summary>
    <p>Try a photo left out of this pass. Choose a different position with the same lens, size and crop. Studio uses the existing points to find the camera. The model stays unchanged.</p>
    ${choice&&!welcome?'<p role="status">This picture was already in the pass or is unavailable. Choose a different angle.</p>':''}
    ${checks.length?`<nav class="rc-saved-views" aria-label="Saved photo checks">${checks.map(v=>`<a href="${extraUrl(base,v.id)}" ${selected?.id===v.id?'aria-current="page"':''}>Check v${v.version}</a>`).join('')}</nav>`:''}
    <fieldset class="rc-setup" data-wait disabled>
    ${choices.length?`<form data-locate method="post" action="${base}/locate">
      <input type="hidden" name="digest" value="${digest}">
      <div class="rc-pick">
        <label>Extra photo<select name="photo" required>
          ${choices.map(v=>`<option data-revision="${v.revision}" data-preview="${asset(v)}" value="${v.version}" ${choice===v.version?'selected':''}>${e(v.title)}</option>`).join('')}
        </select></label>
        <img data-sample-preview hidden width="112" height="72" alt="Selected extra photo">
      </div>
      <label class="pl-check"><input type="checkbox" name="cleared" value="yes" required>I can use these photos for a private camera check on this host.</label>
      <div class="rc-row"><button data-locate-go class="pl-go" ${blocked?'disabled':''}>Find this camera</button>
        <button type="button" data-cancel-locate hidden>Stop check</button><span data-locate-state role="status"></span></div>
    </form>`:''}
    ${blocked?'<p>Use a host with the camera tools and private Library. Pin the camera check, the model and all matched photos.</p>':''}
    ${storage?`<div data-add-view>
      ${example?`<p>Try the view halfway between practice photos 11 and 12. This saves one new picture in your private Library.</p>
        <button type="button" data-example ${marked?'data-with-markers':''}>Make a new practice photo</button>`:''}
      <details ${choices.length||example?'':'open'}><summary>Add one photo</summary>
        <form data-upload method="post" enctype="multipart/form-data">
          <label>Extra photo<input name="photos" type="file" required accept="image/png,image/jpeg,image/webp"></label>
          <p data-batch>JPEG, PNG or WebP. Up to 16 MiB and 24 megapixels. The original file may contain GPS.</p>
          <div class="pl-fields">
            <label>Title<input name="title" maxlength="84" required value="Extra angle"></label>
            <label>View<select name="role">${roles.map(([key,label])=>
              `<option value="${key}" ${key===r.sources[0].role?'selected':''}>${label}</option>`).join('')}</select></label>
            <label>Credit<input name="credit" maxlength="200" required></label>
            <label>Usage terms<input name="rights" maxlength="400" required></label>
          </div>
          <label class="pl-check"><input type="checkbox" name="cleared" value="yes" required>I have permission to save this photo privately.</label>
          <button>Save photo</button>
        </form>
      </details>
      <div role="status" data-upload-state></div><button data-stop-upload hidden>Stop adding</button>
    </div>`:''}
    </fieldset>
  </details>`;
  if(!selected)return {form,heading:'',details:'',compare:''};

  const {pose,id,version}=selected;
  const photo=pictures.find(v=>v.version===selected.photo&&v.sha256===selected.sha256);
  const show=photo?.pinned&&photo.role!=='plan'&&photo.revision===selected.revision;
  const mark={...markFor(r,pose),index:-1};
  const known=history.filter(v=>v.parent===origin&&v.pinned);
  const links=[{capture:origin,kind:'coverage'},...known].filter(v=>v.capture!==capture);
  const header=`<div class="rc-view-title"><a href="${base}">← Original cameras</a>
    <h2>Extra photo · Check v${version}</h2><p>${show?e(photo.title):'This photo was changed or unpinned. Reopen its original version or start another check.'}</p>
    ${links.length?`<nav aria-label="Compare this photo in another pass">Same angle in
      ${links.map(v=>`<a data-same-angle ${v.kind!=='coverage'?'data-surface':''} href="${extraUrl(path+'/'+v.capture,id)}">${grade(v.kind)}</a>`).join('')}</nav>`:''}
  </div>`;
  const info=`<div data-location-result>
    <p><b>${pose.features} shared details</b> · ${pose.sources} supporting views · ${pose.median.toFixed(2)} px median miss</p>
    <p>The camera fit uses the original points. Studio left this extra file out of the camera solution and training.
      ${pose.nearby?'Its position is very close to an original camera. For a stronger test, move farther.':''}
      Repeated patterns can still give a false match.</p>
    <p>${r.training?'Slide the divider across a sharp edge. Check for smearing or missing surfaces.':'Points show the estimated placement. Train a draft below to compare surfaces.'}</p>
    <a class="sv-link" data-ask-location href="/studio/projects/${project.id}/canvas?studioWork=viewpoint.${id}">Draft a crew question</a>
    <p>Only the match statistics go into this draft. The photo, its name and camera position stay here.</p>
  </div>`;
  return {form,heading:header,details:info,extra:{pose:{q:pose.q,forward:pose.forward},mark,url:show?asset(photo):null},
    compare:r.training?`<div data-differences hidden>
      <div class="rc-row">
        <button type="button" data-heat aria-pressed="false">Show differences</button>
        <label>Look closer<select data-region></select></label>
      </div>
      <p data-detail-help hidden>Tap the orange map or choose an area to compare the same detail below.</p>
      <div class="rc-crops">
        <figure><canvas data-photo-detail aria-label="Detail from the extra photo"></canvas><figcaption>Photo</figcaption></figure>
        <figure><canvas data-render-detail aria-label="Detail at the estimated camera"></canvas><figcaption>Model</figcaption></figure>
      </div>
      <p data-difference-note role="status"></p>
      <details><summary>What counts as a difference?</summary>
        <p>Brighter orange means a larger change. Studio compares red, green and blue at the displayed resolution and averages the absolute changes on a 0–255 scale. Light, motion, exposure, lens distortion and camera errors all count. This cannot measure real dimensions.</p>
      </details>
    </div>`:''};
}
