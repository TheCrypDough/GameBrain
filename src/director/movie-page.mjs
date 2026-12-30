import {movieWaitSeconds} from '../story-lab/rehearsal.mjs';

function saved(root,{history},canEdit,e){
  if(!history.length)return '';
  return `<div class="dm-history"><h3>Private screenings</h3>${history.map(({id,label,selection})=>{
    const url=root+'/revisions/'+id;
    return `<div class="sl-between"><a href="${url}/play">${e(label)} →</a>
      <div class="sl-actions">
        <a href="${url}/play/export">Playable ZIP</a>
        <a href="${url}/outcomes">Film endings</a>
        ${canEdit&&selection?`<button class="quiet" type="button" data-dm-reuse="${e(JSON.stringify(selection))}">Reuse footage</button>`:''}
      </div></div>`;
  }).join('')}</div>`;
}

function editor({link,base,movie},e){
  const {take,frame,source,index}=link;
  const {scene}=take;
  const rows=source.shots.slice(0,index+1).map(({placement,title,start,end})=>({placement,title,start,end:Math.min(end,frame+1)}));
  const media=movie.media;
  const video=media.some(x=>x.video);
  return `<div data-dm-editor data-rows="${e(JSON.stringify(rows))}" data-files="${e(JSON.stringify(media))}"
      data-clock="${base}/${take.id}/movie-progress" data-target="${base}/${link.id}/director-cue">
    <p>Use pictures or video you can share. Each shot ends on the last frame shown below. Select sound only when you want the recording heard.</p>
    <fieldset data-dm-fields>
      ${video?`<div class="dm-switch" role="group" aria-label="How to assemble the opening">
        <button type="button" aria-pressed="true" data-dm-mode="one">One edited video</button>
        <button type="button" aria-pressed="false" data-dm-mode="shots">By shot · ${rows.length}</button>
      </div>`:''}
      <p class="sl-help" data-dm-hint></p>
      <div data-dm-list></div>
      <div class="dm-turn">
        <span class="sl-tag">After frame ${frame}</span>
        <p dir="auto">${e(scene.line)} <span>${e(scene.clue)}</span></p>
        <div class="dm-fork">${['left','right'].map(side=>`<div><strong>${e(scene[side])}</strong>
          ${scene.film===side?`<small>Plays after ${movieWaitSeconds} seconds if you wait</small>`:''}</div>`).join('')}</div>
        <p class="sl-help">Skip shows “${e(scene.reminder)}” before the same choice. Both endings use the approved Story lab take.</p>
      </div>
    </fieldset>
    <div class="sl-actions">
      <button type="button" class="action" data-dm-check disabled>Check footage</button>
      <button type="button" class="action" data-dm-make hidden>Make private movie</button>
      <a class="action" data-dm-saved target="_blank" rel="noopener" hidden>Open saved movie ↗</a>
      <button type="button" class="quiet" data-dm-cancel hidden>Cancel</button>
    </div>
    <p role="status" data-dm-status></p>
  </div>`;
}

export function directorMovie(view,e){
  const {link,movie,project}=view;
  if(!movie)return '';
  const {frame,current,source}=link;
  const {available,limit,media,history}=movie;
  const root='/studio/projects/'+project.id;
  const library=`<a href="/studio/library" target="_blank" rel="noopener">Library ↗</a>`;
  const canEdit=available&&current&&frame<limit&&media.length>0;
  const locked=!current?'Choose a current approved passage and take for a new cut.':
    frame>=limit?'For a movie, mark a frame within the first three minutes. You can still rehearse here.':
    !available?'Use a Studio host with local rendering, Library files and browser builds enabled.':
    `Pin an MP4, WebM, PNG or JPEG to this project in the ${library}. Then reload to choose your footage. Use stills up to 4 MiB and 16 megapixels.`;
  return `<details id="movie" class="dm">
    <summary>Make a playable movie${history.length?' · '+history.length+' saved':''}</summary>
    <div class="sl-between"><span class="sl-tag">Opening · ${source.seq.format} · ${frame+1} frames · ${((frame+1)/24).toFixed(2)} s</span>
      ${canEdit?library:''}</div>
    ${canEdit?editor(view,e):`<p>${locked}</p>`}
    ${saved(root,movie,canEdit,e)}
  </details>${canEdit?'<script type="module" src="/director/movie-client.mjs"></script>':''}`;
}
