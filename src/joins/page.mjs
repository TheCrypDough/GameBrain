import {priorList,invite,panel} from './crew-page.mjs';
import {recutPath} from '../assembly/recut-store.mjs';
import {orderText} from '../assembly/recut-options.mjs';
import {rehearsalPath} from './review.mjs';

const directory=p=>'/studio/projects/'+p+'/content/cuts/';
export function joinLinks(project,id,count,links,e){
  if(count<2&&!links)return '';
  const base=directory(project);
  const {parent,children=[]}=links??{};
  function back(){
    if(!parent)return '';
    const {rate,trims,copyTracks,rehearsal}=parent.settings;
    if(parent.settings.sequence){
      const {subject,order,discussion}=parent.settings.sequence;
      return `<details data-rc-history><summary>New order from ${e(parent.title)}</summary>
        <p>Original shot numbers · ${orderText(order)}</p>
        <p>${copyTracks?'Studio sound and captions kept at their original times':'Clip sound only'}</p>
        <a href="${base}${parent.id}#timeline">Open source cut</a> · <a href="/studio/projects/${project}${e(recutPath(subject,discussion))}">Review shot order</a></details>`;
    }
    if(parent.settings.subtitles){
      const {first,until,count}=parent.settings.subtitles;
      return `<details data-bt-history><summary>Subtitle edit from ${e(parent.title)}</summary>
        <p>At creation · ${count} ${count===1?'cue':'cues'} in f${first}–${until-1} at ${rate} fps. Picture and saved sound kept.</p>
        <a href="${base}${parent.id}#captions">Open original captions</a></details>`;
    }
    if(parent.settings.bloodshot){
      const changed=parent.settings.bloodshot;
      return `<details data-bs-history><summary>Bloodshot edit from ${e(parent.title)}</summary>
        <p>Saved at ${rate} fps · ${copyTracks?'Studio sound and captions kept at their original times':'Original clip audio only'}</p>
        <ul>${changed.map(({position,to,before:a,after:b})=>`<li>Shot ${position+1} → ${to+1} · Cut f${a.at} → f${b.at} · Source f${a.in} → f${b.in} · ${a.duration} → ${b.duration} frames</li>`).join('')}</ul>
        <a href="${base}${parent.id}#timeline">Open source cut</a></details>`;
    }
    const changes=trims.flatMap(([a,b],i)=>a||b?[`<li>Clips ${i+1} → ${i+2} · ${a}f off the end, ${b}f off the start</li>`]:[]);
    return `<details><summary>Trimmed from ${e(parent.title)}</summary>
      <p>Original changes at ${rate} fps · ${copyTracks?'Extra tracks kept at their original times':'Clip sound only'}</p>
      <ul>${changes.join('')}</ul>${rehearsal?`<a href="${base}${parent.id}/joins${e(rehearsalPath(rehearsal))}">Reopen rehearsal</a> · `:''}<a href="${base}${parent.id}#timeline">Open source cut</a></details>`;
  }
  return `<div class="jt-links">
    ${count>=2?`<a class="quiet" data-jt-open href="${base}${id}/joins">Shape the cuts</a>
      <a class="quiet" href="${base}${id}/recut">Try another order</a>`:''}
    ${back()}
    ${priorList(base+id+'/joins',links?.rehearsals,e)}
    ${children.length?`<details><summary>Related edits · ${children.length}</summary>
      <ul>${children.map(c=>`<li><a href="${base}${c.id}#timeline">${e(c.title)}</a></li>`).join('')}</ul></details>`:''}
  </div>`;
}

export function joinContent(p,id,model,e){
  const {title,clips,rate,tracks,format}=model;
  const path=directory(p)+id;
  if(model.historical)return `<div class="jt-room"><a class="back" href="${path}#timeline">← Source timeline</a>
    <h1>Earlier rehearsal</h1>${panel(p,model,e)}${priorList(path+'/joins',model.history,e)}</div>`;
  const extras=[tracks.voice?'narration':'',tracks.cues?tracks.cues+(tracks.cues===1?' sound cue':' sound cues'):'',
    tracks.captions?tracks.captions+(tracks.captions===1?' caption':' captions'):''].filter(Boolean);
  const monitor=side=>{
    const tip=side?'Start later':'End earlier',name=side?'First image':'Last image';
    return `<section class="jt-side" data-jt-side>
      <div class="jt-still"><video muted playsinline preload="auto" aria-label="${name}"></video>
        <span class="jt-flag">${name}</span><span data-jt-at></span></div>
      <h2 data-jt-label></h2>
      <div class="jt-set">
        <label for="jt-step-${side}">${tip}</label><small>frames</small>
        <div class="jt-step">
          <button type="button" data-jt-back aria-label="${tip}, one frame less">−</button>
          <input id="jt-step-${side}" type="number" inputmode="numeric" min="0" value="0" data-jt-step>
          <button type="button" data-jt-ahead aria-label="${tip}, one frame more">+</button>
        </div>
        <input type="range" data-jt-range aria-label="${tip} in frames" min="0" step="1" value="0">
      </div>
    </section>`;
  };
  const name=model.review?.item.title??('Trim · '+title).slice(0,100).toWellFormed();
  return `<div class="jt-room ${format==='portrait'?'jt-tall':''}" data-jt="${e(JSON.stringify(model))}">
    <a class="back" href="${path}#timeline">← ${e(title)}</a>
    <div class="jt-top"><h1>Shape the cuts</h1><span>${rate} fps · ${clips.length} clips</span></div>
    <div class="jt-work" inert>
      <div class="jt-desk">
        <div class="jt-choose">
          <button class="quiet" data-jt-prev aria-label="Previous cut">←</button>
          <select aria-label="Choose a cut" disabled data-jt-choose>${clips.slice(1).map((_,i)=>`<option value="${i}">Clips ${i+1} → ${i+2}</option>`).join('')}</select>
          <button class="quiet" data-jt-next aria-label="Next cut">→</button>
        </div>
        <div class="jt-shots">${monitor(0)}${monitor(1)}</div>
        <div class="jt-try">
          <button data-jt-before class="quiet">Play original</button>
          <button data-jt-after class="action">Play edit</button>
          <button data-jt-reset class="quiet">Reset pair</button>
        </div>
        <p data-jt-loading role="status"></p>
        ${model.review?panel(p,model,e):''}
        ${invite(model,e)}
        ${priorList(path+'/joins',model.history,e)}
        <details class="jt-help"><summary>What should I look for?</summary>
          <p>Watch the eyes or the direction of movement. Cut a few frames before a gesture ends. Does the next image finish the thought? If the audience misses a reaction, give the first shot more time.</p>
          <p>Each pair shares a clip with its neighbor. The sliders keep at least 0.1 seconds in every clip. Images show source times. Playback uses about two seconds on each side with clip sound. Browser timing is approximate. Render the copy for frame timing and the full mix.</p>
        </details>
      </div>
      <aside class="jt-copy">
        <div class="jt-top"><h2>New edit</h2><button class="quiet" data-jt-undo>Undo</button></div>
        <p data-jt-total aria-live="polite"></p>
        <ol class="jt-list" data-jt-list></ol>
        <form action="${path}/joins" method="post" data-jt-form>

          <label>Title for the copy<input data-jt-title maxlength="100" required value="${e(name)}"></label>
          ${extras.length?`<label class="jt-extra"><input type="checkbox" data-jt-tracks${model.review?.item.copyTracks===false?'':' checked'}>
            Keep ${e(extras.join(', '))} at original times</label>
            <p>Check sync after a trim. Narration stops at the new ending. Clear this box to keep only the sound in each clip.</p>`:''}
          <p data-jt-error role="alert"></p>
          <button class="action" data-jt-save disabled>Save a new cut</button>
          <p>The source cut and its reviews stay in place.</p>
        </form>
      </aside>
    </div>
    <dialog aria-labelledby="jt-now" data-jt-player>
      <div class="jt-top"><h2 id="jt-now"></h2><button type="button" class="quiet" data-jt-close>Close</button></div>
      <div class="jt-screen"><video playsinline preload="auto"></video><video playsinline preload="auto"></video></div>
      <p data-jt-state role="status"></p>
      <div class="jt-try"><button class="quiet" data-jt-other>Switch version</button>
        <button class="action" data-jt-replay>Replay</button><button class="quiet" data-jt-pause>Pause</button></div>
    </dialog>
  </div><script type="module" src="/joins/client.mjs"></script>`;
}
