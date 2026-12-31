// The monitor and the printer load a specific project version, independent
// of later changes to labels or the Library's active version.
export function avatarPanel(models,plan,side,e){
  const avatar=plan[side].avatar;
  const missing=avatar&&!models.some(item=>item.id===avatar.version);
  const slider=(key,label,min,max)=>`<label>${label} <span class="fs-reading" aria-hidden="true"></span>
    <input type="range" min="${min}" max="${max}" step="1" data-fs-body="${side}" data-adjust="${key}"></label>`;
  return `<div class="fs-art">
    <label>${side.toUpperCase()} · On screen
      <select data-fs-avatar="${side}">
        <option value="">Use the stage actor</option>
        ${missing?`<option value="${avatar.version}" disabled>Missing model · pin the original</option>`:''}
        ${models.map(v=>`<option value="${v.id}"${v.playable?' data-player-clips':''}>${e(v.title)} · ${e(v.label)}</option>`).join('')}
      </select>
    </label>
    <div data-fs-role="${side}" hidden>
      <label>Model action<select data-fs-act="${side}"><option value="0">Rest pose</option></select></label>
      <div class="fs-pair">
        ${slider('height','Height',20,450)}${slider('eyes','Eye line',5,100)}
        ${slider('yaw','Turn',-180,180)}${slider('speed','Speed',10,300)}
      </div>
      <label data-fs-follow="${side}">Camera aim
        <select data-fs-track="${side}"><option value="1">Follow head movement</option><option value="0">Fixed eye line</option></select>
      </label>
      <p data-fs-tip="${side}"></p>
    </div>
  </div>`;
}

export function piecePanel(models,plan,e,base){
  const missing=plan.piece&&!models.some(v=>v.id===plan.piece.version);
  const slide=(key,label,min,max)=>`<label>${label} <span class="fs-reading" aria-hidden="true" data-fs-unit="${key}"></span>
    <input type="range" min="${min}" max="${max}" step="1" data-fs-place="${key}"></label>`;
  return `<div class="fs-art fs-model" data-fs-panel="model" hidden>
    <h2>3D set piece</h2>
    <label>Project model
      <select data-fs-model>
        <option value="">No model</option>
        ${missing?`<option disabled value="${plan.piece.version}">Missing model · pin the original</option>`:''}
        ${models.map(v=>`<option value="${v.id}"${v.level?` data-level="${base}/levels/${e(v.level.take)}" data-placement="${e(v.level.placement)}"`:''}>${e(v.title)} · ${e(v.label)}</option>`).join('')}
      </select>
    </label>
    <div data-fs-piece hidden>
      <a data-fs-level hidden>Open original level →</a>
      <div class="fs-pair">
        ${slide('height','Height',5,3000)}${slide('yaw','Turn',-180,180)}
        ${slide('x','Left / right',-1000,1000)}${slide('z','Far / near',-1500,500)}
      </div>
      ${slide('y','Lift',-500,1000)}
      <div class="fs-pair">
        <label>Motion<select data-fs-motion><option value="0">Rest pose</option></select></label>
        <label>Shadow<select data-fs-shadow><option value="1">Cast</option><option value="0">Off</option></select></label>
      </div>
      <div data-fs-animated hidden>
        <div class="fs-pair">
          ${slide('delay','Delay',0,575)}${slide('speed','Speed',10,300)}
        </div>
        <label>At the end<select data-fs-repeat><option value="1">Repeat motion</option><option value="0">Hold last pose</option></select></label>
      </div>
      <button type="button" data-fs-home>Reset placement</button>
      <p data-fs-model-note></p>
    </div>
    <p>Pin a GLB with its own textures, up to 32 MiB and 600,000 triangles. Check rights before sharing your film.</p>
    <a href="/studio/library?kind=model" target="_blank" rel="noopener">Open the Library ↗</a>
  </div>`;
}
