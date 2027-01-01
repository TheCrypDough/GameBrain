import {stageLimit} from '../figure/stage-story.mjs';
import {gameLinks} from '../quest/links.mjs';
import {scriptHref} from '../screenplay/shots.mjs';
import {progressUrl} from '../manuscript/progress-page.mjs';
import {directorScene,sceneBookmarks} from '../director/story-page.mjs';
import {filmPlan} from './film.mjs';
import {choiceLink,consequenceReview} from './consequences.mjs';
import {cutReviewPath} from './cut-review.mjs';
import {screenPage} from './screen-page.mjs';
import {cutPage,rehearsalMenu} from './cut-page.mjs';
import {morningPage,pathsPage} from './paths-page.mjs';
import {routeFilmLinks,routeFilmPage} from './route-film-page.mjs';
import {transitionPage} from './transition-page.mjs';
import {momentContent} from './moment-page.mjs';
import {shortPage} from './short-page.mjs';
import {joinedFilmsPage} from './join-page.mjs';
import {filmPaths} from './film-choice.mjs';
import {crewPanel} from '../manuscript/crew-page.mjs';
import {sceneNotes,comparison} from './notes-page.mjs';
import {hasSetGeometry,locationName} from './location.mjs';
import {publicScene,sceneExample,sceneFields,rubric,storyShots} from './scene.mjs';

const statuses={'source-changed':'Review the source',draft:'Proposal',approved:'Author approved',revise:'Revision requested'};
const decisions={holds:'Works',question:'Needs work',exception:'Intentional exception'};
import {whatIf} from './what-if-page.mjs';

function options(choices,value,e){
  return Object.entries(choices).map(([k,label])=>`<option value="${e(k)}"${value===k?' selected':''}>${e(label)}</option>`).join('');
}

export function stage(onLocation=false,sharedControls=false){
  return `<section class="sl-stage" data-stage aria-label="Scene rehearsal">
    ${sharedControls?'':`<div class="sl-mode" aria-label="Rehearse as">
      <button disabled data-begin="film" type="button">Watch film</button>
      <button disabled data-begin="play" type="button">Play the scene</button>
      <button disabled data-sound type="button" aria-pressed="false">Sound off</button>
    </div>`}
    <div class="sl-screen">
      <canvas data-stage-picture role="img" aria-label="Rehearsal stage"></canvas>
      <div class="sl-label"><span data-moment></span><span data-frame></span></div>
      <div class="sl-cue" aria-live="polite"><p data-line></p><p data-clue></p></div>
    </div>
    ${onLocation?`<p data-map-only hidden>3D is unavailable here. You can follow the same route on the plan.</p>
    <div class="sl-walk" data-walk hidden>
      <div class="sl-pad" data-pad aria-hidden="true"><span data-knob></span></div>
      <div><b data-near>Walk or pick a route</b>
        <p>Drag to look. Use the pad or WASD to walk. Q and E turn.</p>
        <button data-return type="button">Back to mark</button></div>
    </div>`:''}
    <div class="sl-control" data-control hidden>
      <h3>Your move</h3>
      <button data-choice="left" type="button"></button><button data-choice="right" type="button"></button>
    </div>
    <div class="sl-mode sl-transport">
      <button type="button" data-pause disabled>Pause</button><button type="button" data-skip hidden>Skip opening</button>
      <button type="button" data-next-beat disabled>Next beat</button><span data-length></span>
    </div>
    <p data-live-status role="status">Preparing the scene…</p>
  </section>`;
}

function scriptInfo({scriptOrigin:s,project,stages=[]},e){
  if(!s)return '';
  const cuts=stages.length?`<details data-play-stages>
    <summary>Film stage · ${stages.length} from the same lines</summary>
    <p>Render the scene and approve your playable take. Choose the last frame before the two actions appear.</p>
    <ul>${stages.map(v=>`<li><a href="/studio/projects/${project.id}/actors/${v.take}/stage/${v.id}#story-frame-0">
      <bdi>${e(v.title||'Scene '+v.number)}</bdi> · ${v.ready?'Choose a frame':'Open stage'}</a></li>`).join('')}</ul>
  </details>`:'';
  return `<p data-script-origin><a href="${scriptHref('/studio/projects/'+project.id,s)}">Adapted from screenplay v${s.version} · Scene ${s.position+1} · Characters ${s.start+1}–${s.end}</a>${s.current?'':' · Earlier production choice'}</p>${cuts}`;
}

function passageInfo(take,project,e){
  const pin=take?.passage;
  if(!pin)return '';
  const base='/studio/projects/'+project.id+'/manuscript/';
  const choose=pin.active&&take.latest===take.id?`<a href="${base}${pin.active}?take=${take.id}#adapt">Choose a new passage</a>`:'';
  return `<div data-passage>
    <a href="${base}${pin.revision}">${e(pin.title)} · Chapter v${pin.version}</a>
    <a href="${base}${pin.revision}/compare?take=${take.id}">Compare passage</a>
    <a href="${progressUrl(base.slice(0,-1),pin)}" target="_blank" rel="noopener">Follow this passage ↗</a>
    <details><summary>Original passage</summary><p class="sl-quote">${e(pin.text)}</p>
    ${!pin.changed?choose:''}</details>
    ${pin.changed?choose:''}</div>`;
}

const filmQuery=view=>view.filmRef?.mark?'?opening='+view.filmRef.mark:'';

function editor(view,e){
  const {take,base,project,sources,blank,next}=view;
  const source=take?.source||view.seed;
  const s=take?.scene||sceneExample;
  const write=(key,wide=false)=>{
    const [label,rule]=sceneFields[key];
    const clean=blank&&typeof rule==='number';
    const value=clean?'':s[key],common=`name="${key}"${['secret','forbidden','reminder','clue'].includes(key)?'':' required'}`;
    const edit=Array.isArray(rule)?`<input ${common} type="number" min="${rule[0]}" max="${rule[1]}" value="${e(value)}">`:
      typeof rule==='object'?`<select ${common}>${options(rule,key==='style'&&blank?'cards':value,e)}</select>`:
      rule>116?`<textarea ${common} maxlength="${rule}" rows="${key==='prose'?5:2}">${e(value)}</textarea>`:
        `<input ${common} maxlength="${rule}" value="${e(value)}">`;
    return `<label${wide?' class="sl-wide"':''}>${e(label)}${edit}</label>`;
  };
  const fields=names=>names.split(' ').map(k=>write(k)).join('');
  return `<form class="sl-editor" action="${base}${view.trial?'/'+take.id+'/edit?whatIf='+view.trial.ref:view.filmRef?'/'+take.id+'/edit'+filmQuery(view):''}" method="post" data-scene-form>
    <input type="hidden" name="id" value="${next}"><input type="hidden" name="parent" value="${take?.id||''}">
    ${view.trial?`<input type="hidden" name="receipt" value="${view.trial.receipt}">`:''}
    ${write('title')}
    <label>Start from an accepted fact <select name="fact" required>
      ${take?.status==='source-changed'?'<option value="" selected disabled>Choose again after a source change</option>':''}
      <option value="none"${!source?' selected':''}>Independent draft</option>
      ${sources.map(f=>`<option value="${f.id}.${f.version}"${source?.id===f.id&&source.version===f.version?' selected':''}>${e(f.title)} · v${f.version}</option>`).join('')}
    </select></label>
    <p class="sl-help">Available facts apply to the whole project in both film and play. <a href="/studio/projects/${project.id}/bible">Open Story bible</a></p>
    ${scriptInfo(view,e)}
    <p data-source-line class="sl-quote"${source?'':' hidden'}>${source?e(source.direction):''}</p>
    ${passageInfo(take,project,e)}
    ${write('prose')}
    <details data-actor><summary>Character interview</summary>
      <p>Ask what they need and what they would leave unsaid. Keep the answers specific to this story.</p>
      ${fields('actor want secret pov voice forbidden turn bridge theme')}
    </details>
    <details><summary>Plan the shot and sound</summary>
      ${take?.location?`<input type="hidden" name="style" value="${e(s.style)}"><p>This take keeps its walkable set. Open the saved scene to change marks or return to the original stage.</p>`:
        `${write('style')}<p>The signal room is a fixed set with a door, a lamp and a window. Choose text for another setting. Picture and sound notes go to the storyboard.</p>`}
      ${fields('picture sound opening clue line reminder echo')}
    </details>
    <details><summary>Choice and consequence</summary>
      ${['left','right'].map(k=>`<fieldset><legend>${k==='left'?'Path A':'Path B'}</legend>
        ${write(k)}${write(k+'Reply')}${write(k+'Value')}${write(k+'Later')}</fieldset>`).join('')}
      ${write('film')}
    </details>
    <details><summary>Time the handoff</summary>
      <p>24 frames make a second. Control pauses the play clock until the audience chooses. The film runs straight through.</p>
      <div class="sl-pair">${fields('reveal handoff reaction payoff')}</div>
    </details>
    <p class="sl-issue" role="status" data-draft-note></p>
    <div class="sl-actions"><button type="button" disabled class="quiet" data-preview>Try changes</button>
      <button type="submit" class="action" data-save-take>${take?'Save another take':'Save proposal'}</button></div>
    <p>Saved takes stay private. No story fact or release changes here.</p>
  </form>`;
}

function stageSummary(location){
  if(!location)return 'Original stage';
  const {set}=location;
  return `${locationName(location)} · ${set.light} · control ${set.control} · A ${set.left} · B ${set.right}${set.event==='ferries'?' · Two boats':''}`;
}

function impact(view,e){
  const {take,previous}=view;
  const {changed,revisit}=take.impact;
  if(!previous)return '';
  const name=k=>k==='fact'?'Source fact':(k.startsWith('left')?'Path A · ':k.startsWith('right')?'Path B · ':'')+sceneFields[k][0];
  const show=(t,k)=>k==='fact'?(t.source?t.source.title+' v'+t.source.version+' · '+t.source.direction:'Independent'):t.scene[k]||'—';
  const ref=view.readingChange;
  return `<section id="changes" data-impact class="sl-block">
    <h2>What else might change?</h2>
    ${ref?`<p data-reading-origin>From <a href="/studio/projects/${view.project.id}${e(ref.link)}">a first reader’s response</a>${ref.specialist?' · Check by '+e(ref.specialist):''}. You chose the wording.</p>`:''}
    <p>Compared with <a href="${view.base}/${previous.id}">take ${previous.version}</a>. The studio follows relationships between fields. You decide which lines still work.</p>
    ${changed.map(k=>`<div class="sl-diff"><b>${name(k)}</b><del>${e(show(previous,k))}</del><ins>${e(show(take,k))}</ins></div>`).join('')||'<p>No text or timing changes.</p>'}
    ${JSON.stringify(previous.location)===JSON.stringify(take.location)?'':`<div class="sl-diff" data-set-change><b>Staging</b><del>${e(stageSummary(previous.location))}</del><ins>${e(stageSummary(take.location))}</ins></div>
      <p>Check what the camera reveals before control passes to the player. Then skip the opening and try both routes.</p>`}
    ${revisit.length?`<h3>Revisit these unchanged details</h3>
      <ul>${revisit.map(key=>`<li data-revisit="${key}"><b>${name(key)}</b> · ${e(show(take,key))}</li>`).join('')}</ul>`:''}
  </section>`;
}

function evidence({take},e){
  const {checks,scene}=take;
  const report=items=>items.map(message=>`<p class="sl-issue">${e(message)}</p>`).join('');
  const rows=checks.paths.map(t=>{
    const mode=t.path==='film'?'Film':t.path==='skip'?'Skip':'Play';
    return `<div data-route-row>
      <strong>${mode} · ${t.branch==='left'?'A':'B'}</strong>
      <span>${e(t.value)}</span>
      <span>${e(t.paid)}</span>
    </div>`;
  }).join('');
  return `<section class="sl-block" data-checks><h2>Follow the choice</h2>
    ${report(checks.blocks)}${report(checks.warnings)}
    ${rows?`<p>The local check ran five paths. Play and Skip stop before the choice, both show the clue, and the later scene reads the state left by that choice.</p>
      <p class="sl-quote">${e(scene.clue)}</p>
      <div class="sl-results"><div><b>Path</b><b>What changes</b><b>Later payoff</b></div>${rows}</div>`:
      '<p>Save another take after resolving the issues. Your proposal is preserved.</p>'}
    <p>These checks trace timing and decisions. A reader still needs to judge the writing.</p>
    <details><summary>Film shot list · 24 fps</summary>
      ${checks.blocks.length?'Fix the issues above to stage this scene.':storyShots(scene,take.location).map((s,i)=>
        `<div class="sl-shot"><b>${i+1} · ${e(s.title)}</b><p>${e(s.picture)}</p><p>${e(s.notes)}</p></div>`).join('')}
    </details>
  </section>`;
}

function movie(view,e,proof,available){
  const {take:t,base,project,canPrint,canPlace}=view;
  const url=base+'/'+t.id,print=t.print;
  if(!available&&!print)return '';
  const root='/studio/projects/'+project.id;
  const film=filmPlan(t.scene,t.location);
  const duration=(film.frames/film.fps).toFixed(2);
  const current=print&&available&&print.review===t.reviews[0].id;
  const file=print&&`/studio/library/assets/${print.assetId}/versions/${print.versionId}`;
  const labels=['Opening','Clue','Reaction','Payoff'];
  const reel=print?`<div data-film-output>
    <p>${current?'Film from this review':'Earlier approved render'} · ${film.frames} frames · ${duration} s</p>
    <video controls playsinline preload="metadata" src="${file}/preview" aria-label="Rendered film"></video>
    <div class="sl-actions sl-seek" aria-label="Review a cut">
      ${film.shots.map(({start,end},i)=>`<button class="quiet" type="button" data-film-frame="${start}" disabled>${labels[i]}<small>F${start}–${end-1}</small></button>`).join('')}
    </div>
    ${film.shots.map(({start,line,clue})=>`<p hidden data-quote="${start}">${e(line)}${clue?`<span>${e(clue)}</span>`:''}</p>`).join('')}
    <div class="sl-actions">
      <a href="/studio/library/assets/${print.assetId}#version-${print.versionId}">Library version${print.pinned?'':' · Pin again'}</a>
      ${current?`<a href="${file}/download">Download MP4</a>
        <a href="${url}/captions">Download captions</a>
        ${print.pinned?`<a href="${root}/content/recordings?source=${print.versionId}">Edit recording</a>`:''}`:''}
    </div>
    ${print.boardVersion?`<p><a href="${root}/content/storyboards/${t.board.id}/${print.boardVersion}">Open storyboard with footage</a></p>`:
      current&&print.pinned?(canPlace?`<p>Keep the original storyboard. Make version 2 with the four filmed shots ready to edit.</p>
        <form method="post" data-place-film action="${url}/place">${proof}<button class="action">Place four shots on storyboard</button></form>`:
        `<p>${film.canPlace?'This board has its own edits. Edit the recording separately.':'Each storyboard shot needs at least three frames. The MP4 keeps your exact timing.'}</p>`):''}
    <details class="sl-receipt"><summary>Render details</summary>
      <p>Verified H.264 with AAC · 1280 × 720 · 24 fps · 48 kHz · ${(print.size/1048576).toFixed(2)} MiB</p>
      <p>${e(print.report.runtime)} · ${(print.report.elapsed/1000).toFixed(1)} s to render · Session closed</p>
      <p>Film plan SHA-256<br><code>${print.report.stamp}</code></p>
      <p>MP4 SHA-256<br><code>${print.sha256}</code></p>
    </details>
  </div>`:'';
  const create=canPrint?`<form method="post" data-print-film action="${url}/render">
    ${proof}
    <p>Make a ${duration} s film with the chosen ending, on-screen text and score. The Studio host renders it in private and pins one MP4 to this project. The lines appear as captions without a voice recording.</p>
    <button class="action">Render film to Library</button>
    <div hidden data-film-progress>
      <progress value="0" max="${film.frames}" aria-label="Film frames"></progress>
      <p role="status">Starting the local renderer. Keep this page open.</p>
    </div>
  </form>`:`<p>For an MP4, run Studio with local FFmpeg, ffprobe and Chromium on the host. The playable download works without them.</p>`;
  return `<div id="film"><h3>Film cut</h3>${reel}${available&&!current?create:''}</div>`;
}

function playableMovie({take,base,project,canMakeMovie,movie},e,proof,available){
  if(movie)return `<div class="sl-movie">
    <h3>Playable movie</h3>
    <a class="action" href="/studio/projects/${project.id}/revisions/${movie}/play">Play both endings</a>
    <p>Reopen the private movie from this review. Try each action and let the timer run out once.</p>
  </div>`;
  if(!available)return '';
  if(!canMakeMovie)return '<p>To make a playable movie, enable local film rendering and browser build storage on the Studio host.</p>';
  const s=take.scene,total=s.handoff+2*(s.reaction+s.payoff);
  return `<div class="sl-movie">
    <h3>Playable movie</h3>
    <p>Watch the opening, then choose <b>${e(s.left)}</b> or <b>${e(s.right)}</b>. After five seconds the film continues with <b>${e(s[s.film])}</b>. Viewers can turn off the timer.</p>
    <p>The host renders one opening and two endings with sound and on-screen words. This creates a private browser revision and keeps your other films intact.</p>
    <form method="post" action="${base}/${take.id}/playable" data-print-movie>
      ${proof}
      <button class="action" data-make-movie>Make playable movie</button>
      <button class="quiet" type="button" data-stop-movie hidden>Stop rendering</button>
      <progress hidden max="${total}" value="0" aria-label="Playable movie frames"></progress>
      <p role="status"></p>
    </form>
  </div>`;
}

function continuePath({priorChoice:source,base,take},e){
  if(!source)return '';
  const ready=source.current&&take.id===take.latest&&take.status==='approved'&&!take.checks.blocks.length;
  const parent=base+'/'+source.id;
  const proof=ready?take.id+'.'+take.reviews[0].id:'';
  return `<section data-continued-from>
    <h3>After “${e(source.action)}”</h3>
    <p>${e(source.result)}</p>
    <p>${e(source.later)}</p>
    <p>Next opening · ${e(take.scene.opening)}</p>
    ${source.current?'':'<p>The earlier approval changed. This scene stands on its own. Compare it with the latest version before connecting them.</p>'}
    <div class="sl-actions">
      ${ready?`<form method="post" action="${parent}/paths">
        <input type="hidden" name="review" value="${source.review}">
        <input type="hidden" name="left" value="${source.arm==='left'?proof:''}">
        <input type="hidden" name="right" value="${source.arm==='right'?proof:''}">
        <button class="action" data-preview-pair name="intent" value="rehearse">Preview this path</button>
      </form>`:''}
      <a href="${parent}${source.current?'/paths':'#review'}">${e(source.title)} · Take ${source.version}</a>
    </div>
    ${ready?'<p>The other choice ends at the first scene in this preview. You can connect it under Change paths.</p>':''}
  </section>`;
}

function linkedOpening({filmRef:ref,take,project},e,available){
  if(!ref)return '';
  if(ref.missing)return '<p class="sl-help" data-missing-film>This film is no longer available here. The scene is saved. Check the Library pins before pairing it again.</p>';
  const ready=available&&!take.checks.blocks.length;
  const review=ready&&cutReviewPath(take.id,{...ref.cut,review:take.reviews[0].id});
  return `<div data-review-film>
    ${rehearsalMenu('/studio/projects/'+project.id,take,ref,e)}
    <p><bdi>${e(ref.title)}</bdi> · Shot ${ref.shot} · F${ref.cut.frame} · +${ref.offset}</p>
    ${ref.cut.spots?'<p>Two choices placed on the picture. Review the layout before saving. A rewrite starts with buttons only.</p>':''}
    ${ready?'':'<p>Approval covers the scene. You can review it with the movie before making a playable cut.</p>'}
    <div class="sl-actions">
      ${ready?`<a class="action" data-open-cut href="/studio/projects/${project.id}${e(review)}">Review playable cut</a>`:''}
      <a href="${ref.home}">Original movie</a>
    </div>
  </div>`;
}

function revisedReading({revised,take,project},url,proof,e){
  if(!revised)return '';
  if(revised.stale)return `<section data-revised-reading>
    <h3>Check the next scenes</h3>
    <p>The original reading or a scene approval changed. Choose the paths again before making a new edition.</p>
    <a class="quiet" href="${url}/paths">Choose scenes</a>
  </section>`;
  const play=id=>'/studio/projects/'+project.id+'/revisions/'+id+'/play';
  const next=side=>`<bdi>${e(take.scene[side])}</bdi> → <bdi>${e(revised.next[side]??'End here')}</bdi>`;
  return `<section data-revised-reading>
    <h3>Read, watch and play</h3>
    <p>Take ${take.version} with the paths from the reader’s edition</p>
    <p class="sl-quote">${next('left')}<br>${next('right')}</p>
    <div class="sl-actions">
      ${revised.saved?`<a class="action" href="${play(revised.saved)}">Open revised edition</a>`:
        `<form method="post" action="${url}/paths">${proof}
          <input type="hidden" name="left" value="${e(revised.left)}">
          <input type="hidden" name="right" value="${e(revised.right)}">
          <button class="action" name="intent" value="rehearse" data-preview-revision>Preview revised paths</button>
        </form>`}
      <a href="${play(revised.original)}">Play original edition</a>
    </div>
    ${revised.saved?'':'<p>Try both choices. Open <b>Include the book passage</b> in the preview to confirm the words and save a separate edition.</p>'}
  </section>`;
}

function authorize(view,e){
  const {take:t,base,project,next}=view;
  const url=base+'/'+t.id,prior=t.reviews[0],latest=t.id===t.latest;
  const current=latest&&t.status!=='source-changed';
  const available=t.status==='approved'&&latest;
  const link=t.board?`<a class="quiet" href="/studio/projects/${project.id}/content/storyboards/${t.board.id}/1">Open original storyboard</a>`:'';
  const proof=available?`<input type="hidden" name="review" value="${prior.id}">`:'';
  const reviewList=t.reviews.map(r=>`<article>
    <h3>${r.decision==='approve'?'Approved':'Changes requested'} · ${e(r.created.slice(0,10))}</h3>
    <p>${e(r.note)}</p><p>${Object.entries(r.answers).map(([k,v])=>rubric[k][0]+' · '+decisions[v]).join(' / ')}</p>
    </article>`).join('');
  return `<section class="sl-block" id="review">
    <div class="sl-between"><h2>Author review</h2><span class="sl-tag">${statuses[t.status]}</span></div>
    ${gameLinks('/studio/projects/'+project.id,view.quests,e,available?prior.id:null)}
    ${available?revisedReading(view,url,proof,e):''}
    ${linkedOpening(view,e,available)}
    ${continuePath(view,e)}
    ${filmPaths('/studio/projects/'+project.id,t,view.choiceFilms??[],e)}
    ${routeFilmLinks(base,t.id,view.routeFilms,e)}
    ${reviewList?`<details><summary>Review history · ${t.reviews.length}</summary>${reviewList}</details>`:''}
    ${current?`<details data-review><summary>${prior?'Record another review':'Review this take'}</summary>
      <form method="post" action="${url}/review${filmQuery(view)}">
        <input type="hidden" name="id" value="${next}"><input type="hidden" name="prior" value="${prior?.id||''}">
        ${Object.entries(rubric).map(([key,[title,q]])=>`<label><span><b>${title}</b> · ${q}</span>
          <select name="${key}">${options(decisions,'question',e)}</select></label>`).join('')}
        <label>Why change it or make an exception?<textarea name="note" rows="3" maxlength="750"></textarea></label>
        <p>Explain any request for changes or intentional exception. Approval covers this version only. It never adds facts to the Story bible.</p>
        <div class="sl-actions">
          <button class="quiet" name="decision" value="revise">Request changes</button>
          <button class="action" name="decision" value="approve"${t.checks.blocks.length?' disabled':''}>Approve this take</button>
        </div>
      </form>
    </details>`:''}
    ${available?`<h3>From page to screen</h3>
      <p><a href="/studio/projects/${view.project.id}/content/launch-clips?story=${t.id}.${prior.id}">Make a launch clip for this scene</a></p>
      <p>Copy the prose, film direction, sound and selected ending into a private storyboard. Or download the rehearsal with both branches, captions, timing and outcomes. Check the content before sharing.</p>
      ${t.location?'<p class="sl-issue">The download includes the floor plan, furnishings and camera positions. Even without an address, the layout could identify a real place.</p>':''}
      <div class="sl-actions">
        ${link||`<form method="post" action="${url}/board">${proof}<button class="quiet" data-board>Make storyboard</button></form>`}
        <form method="post" action="${url}/export">${proof}<button class="action" data-export>Download rehearsal</button></form>
        ${stageLimit(t.scene)?`<p data-stage-limit>${stageLimit(t.scene)}</p>`:
          `<a class="quiet" data-stage-choice href="/studio/projects/${project.id}/film-stage?decision=${t.id}.${prior.id}">Act out this choice in 3D</a>`}
        <a class="quiet" data-quest-opening href="/studio/projects/${project.id}/levels?decision=${t.id}.${prior.id}#quest-opening">Try this choice in an RPG</a>
        <a class="quiet" data-connect-story href="${url}/paths">What happens next?</a>
        ${t.passage&&view.canSaveBrowser&&!view.revised?`<form method="post" action="${url}/paths#read">${proof}
          <input type="hidden" name="left" value=""><input type="hidden" name="right" value="">
          <button class="quiet" name="intent" value="rehearse" data-preview-reading>Preview for a reader</button></form>`:''}
      </div>
      ${hasSetGeometry(t.location)?`<details data-engine-cut><summary>Open this scene in Godot</summary>
        <p>Download an editable Godot 4 project. Watch the cut or walk through the set and choose either ending. Includes both paths, on-screen words, camera moves and collision. Sound and photo models stay out.</p>
        <form method="post" action="${url}/godot">${proof}<button class="action" data-download-godot>Download Godot project</button></form>
        <p>Unzip into a new folder, import <code>project.godot</code> and press F5. Changes in the engine stay in that copy.</p></details>
      <details data-three-cut><summary>Open this scene in Three.js</summary>
        <p>Keep a playable copy and edit the 3D scene for the web. Both choices, camera moves, collision and sound travel with it.</p>
        <form method="post" action="${url}/three">${proof}<button class="action" data-download-three>Download Three.js project</button></form>
        <p>Unzip and open <code>Play.html</code> to try it offline. To edit an ending, open <code>project/scene.json</code> and follow the steps in <code>README.md</code>.</p></details>
      <details data-unity-cut><summary>Open this scene in Unity</summary>
        <p>Start with the approved camera moves, walkable set, collision and both endings. Includes a silent Unity project and a browser copy with sound for comparison.</p>
        <form method="post" action="${url}/unity">${proof}<button class="action" data-download-unity>Download Unity project</button></form>
        <p>Unzip and open <code>project</code> in Unity Hub. Let the packages load, choose <b>GameBrain → Open Playable Scene</b> and press Play. Check the set and both paths in your editor before building.</p></details>
      <details data-unreal-cut><summary>Open this scene in Unreal</summary>
        <p>Get an Unreal 5.9 C++ project with the walkable set, both decisions and a Blueprint event for what happens later. The project is silent. Compare it to the browser copy with sound.</p>
        <form method="post" action="${url}/unreal">${proof}<button class="action" data-download-unreal>Download Unreal project</button></form>
        <p>Start with <code>Play.html</code>. To edit in Unreal, build the editor target and run <code>AssembleStory.py</code> once. Follow the steps in <code>README.md</code> to check scale, movement and timing.</p></details>
      <details data-film-cut><summary>Edit this film in Blender</summary>
        <p>Edit the set, lighting and camera for your chosen ending. Includes captions. The scene is silent and leaves out photo models.</p>
        ${view.canBlend?`<form method="post" action="${url}/blender">${proof}<button class="action" data-download-blender>Download Blender film</button></form>
        <p>Unzip and open <code>Film.blend</code>. Press Space to play. Four markers show where each shot starts. Edits stay in your copy.</p>`:
        '<p>Configure Blender on the Studio host with <code>GAMEBRAIN_BLENDER</code> to make this download available.</p>'}</details>`:
        t.location?'<p>Add a floor, wall or furnishing to a new layout and stage another take to export to Godot, Three.js, Unity, Unreal or Blender.</p>':''}`:link}
    ${movie(view,e,proof,available)}
    ${playableMovie(view,e,proof,available)}
  </section>`;
}

function setControls(view,e){
  const {take:t,locations,base,next,project}=view;
  const {location}=t,set=location?.set;
  const url=base+'/'+t.id+'/location'+filmQuery(view);
  const mark=(name,label,first,defaultValue)=>{
    const selected=set?.[name]??defaultValue;
    const items=Array.from({length:9-first},(_,i)=>i+first);
    return `<label>${e(label)}<select name="${name}">${items.map(n=>`<option value="${n}"${n===selected?' selected':''}>Mark ${n}</option>`).join('')}</select></label>`;
  };
  const summary=set?`<p class="sl-quote" data-staging>${e(locationName(location))}
      · ${e(set.light)} · Control at mark ${set.control} on frame ${t.scene.handoff}.
      A goes to mark ${set.left}, B to mark ${set.right}.${set.event==='ferries'?' A brings the ferry back. B brings the school boat back.':''}</p>`:'';
  if(t.latest!==t.id||t.status==='source-changed')return summary;
  return summary+`<details data-direct><summary>${set?'Change the camera or set':'Direct on a walkable set'}</summary>
    <p>The camera starts at mark 1. Give the player control where the choice becomes clear. Each action takes a different route through the room.</p>
    <form class="sl-set" action="${url}" method="post" data-stage-form>
      <input type="hidden" name="id" value="${next}">
      <label>Location<select name="source">${locations.map(row=>`<option data-marks="${row.marks}"${row.measured?' data-sky':''} value="${row.id}"${location?.source===row.id?' selected':''}>${e(row.name)}${row.revision?' · v'+row.revision:''} · ${row.marks} marks</option>`).join('')}</select></label>
      <div class="sl-set-grid">
        ${mark('control','Hand over control',2,3)}
        <label>Light<select name="light">${options({afternoon:'Afternoon',sunset:'Sunset',blue:'Blue hour',...(locations.some(row=>row.measured)&&{measured:'Measured sky'})},set?.light??'sunset',e)}</select></label>
        ${mark('left','A · '+t.scene.left,1,4)}
        ${mark('right','B · '+t.scene.right,1,2)}
      </div>
      <label data-set-event${location&&location.source!=='tide'?' hidden':''}>Action on the clock
        <select name="event"${location&&location.source!=='tide'?' disabled':''}>${options({none:'None',ferries:'Two boats · A saves the ferry, B saves the school boat'},set?.event??'none',e)}</select>
      </label>
      <p class="sl-help">Pick three marks at least 1.5 m apart. Each route needs room to walk. A new take keeps the writing and needs its own review.</p>
      <button class="action" data-save-location disabled hidden>Stage a new take</button>
      <noscript><button class="action">Stage a new take</button></noscript>
      <p role="status"></p>
    </form>
    <p><a href="/studio/projects/${project.id}/places/design/layout">Direct camera marks</a> or <a href="/studio/projects/${project.id}/places">open a saved place</a>. Save a layout with at least three marks. Only shapes, finishes and camera marks come across.</p>
    ${set?`<form action="${url}" method="post"><input type="hidden" name="id" value="${next}">
      <input type="hidden" name="source" value="none"><button class="quiet">Make a take without the set</button></form>`:''}
  </details>`;
}

function takeInfo(view,e){
  const {take,base,project}=view,{scene,source}=take,url=base+'/'+take.id;
  return `<aside class="sl-info">
    ${scriptInfo(view,e)}
    <span class="sl-tag">${statuses[take.status]} · Take ${take.version}</span>
    ${source?`<p class="sl-quote">${e(source.direction)}</p><a href="/studio/projects/${project.id}/bible?v=${source.version}#fact-${source.id}">${e(source.title)} · Story bible v${source.version}</a>`:''}
    ${passageInfo(take,project,e)}
    ${sceneBookmarks(view,e)}
    <p class="sl-prose" id="scene-prose">${e(scene.prose)}</p>
    ${setControls(view,e)}
    <details><summary>Character and direction</summary>
    <dl>${Object.entries(sceneFields).filter(([k])=>!['title','prose'].includes(k)).map(([key,[label]])=>`<dt id="scene-${key}">${label}</dt><dd>${key==='style'&&take.location?'Walkable set':e(scene[key]||'—')}</dd>`).join('')}</dl>
    </details>
    <div class="sl-actions">${take.latest===take.id?(take.passage?.changed?'':`<a class="action" data-edit href="${url}/edit${filmQuery(view)}">Revise this take</a>`):
      `<a class="action" href="${base}/${take.latest}${filmQuery(view)}">Return to latest</a>`}
      <a href="#review">Author review</a>
      <a data-ask href="/studio/projects/${project.id}/canvas?studioWork=beat.${take.id}">Ask the scene team</a>
    </div>
    ${sceneNotes(view,e)}
    <details><summary>${view.history.length} saved take${view.history.length===1?'':'s'}</summary>
      ${view.history.map(v=>`<p><a href="${base}/${v.id}${filmQuery(view)}">Take ${v.version} · ${e(v.created.slice(0,10))}</a></p>`).join('')}
    </details>
  </aside>`;
}

function example(view,e){
  return `<aside class="sl-info" data-example>
    <span class="sl-tag">Original example · 21.5 seconds</span>
    <p class="sl-prose">${e(view.sample.scene.prose)}</p>
    <h2>Try the other ending</h2>
    <p>Watch the film to see Mara’s decision. Choose <strong>Play the scene</strong> and skip to the brass clock. Walk toward it or choose an action from anywhere.</p>
    <a href="${view.base}/morning" data-next-morning>Play the next morning · Four endings →</a>
    <p>Did the clue give you enough reason to hesitate? Keep the same scene and try moving the camera closer.</p>
    <form action="${view.base}/tide" method="post">
      <input type="hidden" name="id" value="${view.next}">
      <button class="action" data-keep-example>Save an editable copy</button>
    </form>
    <p class="sl-help">This example stays separate from your writing. Saving adds a private proposal to this project.</p>
  </aside>`;
}

export function storyLabContent(view,e){
  if(view.joinFilms)return joinedFilmsPage(view.joinFilms,e);
  if(view.link)return directorScene(view,e,stage);
  if(view.morning)return morningPage(view,e,stage);
  if(view.paths)return pathsPage(view,e,stage);
  if(view.routeFilm)return routeFilmPage(view,e);
  if(view.transition)return transitionPage(view,e);
  if(view.screen)return screenPage(view.screen,e);
  if(view.cut)return cutPage(view,e);
  if(view.short)return shortPage(view,e);
  if(view.moment)return momentContent(view,e,stage,crewPanel(view,e));
  const {project,base,take,items,edit,blank}=view;
  const p='/studio/projects/'+project.id;
  const rehearsal=take??view.sample;
  const initial=blank?null:publicScene(rehearsal?.scene||sceneExample,rehearsal?.location);
  return `<div class="sl" data-lab="${e(JSON.stringify(initial))}" data-facts="${e(JSON.stringify(edit?view.sources:[]))}">
    <nav><a href="${p}">← ${e(project.title)}</a><a href="${p}/manuscript">Manuscript</a><a href="${p}/manuscript/screenplays">Screenplays</a><a href="${p}/manuscript/find" target="_blank" rel="noopener">Find in this story ↗</a><a href="${p}/bible">Story bible</a><a href="${p}/auditions">Test two characters</a><a href="${p}/content/storyboards">Storyboards</a><a href="${p}/canvas">Canvas</a></nav>
    <div class="sl-between"><div><span class="sl-tag">Story lab · Private</span>
      <h1>${e(rehearsal?.scene.title||(blank?'Write a scene':sceneExample.title))}</h1></div>
      <nav><a href="${base}/moment">Rehearse your idea</a><a href="${base}/short">Direct a short film</a><a href="${base}/new">New scene</a>${blank||take?`<a href="${base}">Try the example</a>`:''}
        ${!view.sample?`<a href="${base}/tide">Walk into a scene</a>`:`<a href="${base}">Try the writing desk</a>`}
        ${!view.sample&&!take&&!blank?`<a href="${base}/morning" data-next-morning>Play four endings</a>`:''}
      ${items.length?'<a href="#scenes">Saved scenes</a>':''}</nav>
    </div>
    ${take?.passage?.changed?`<p class="sl-issue" data-changed>The chapter approval changed. ${take.passage.active?'Choose a passage from the approved version for a new take.':'Approve a chapter in Manuscript before making a new take.'} The old rehearsal is preserved.</p>`:
      take?.status==='source-changed'?'<p class="sl-issue" data-changed>The source fact changed. Check the author’s current direction before taking this further. The old rehearsal is preserved.</p>':''}
    ${view.filmRef?`<p class="sl-intro">${view.filmRef.missing?'Check the original film when you pair this scene.':`<bdi>${e(view.filmRef.title)}</bdi> · F${view.filmRef.cut.frame}`}${edit?'':' <a href="#review">Go to author review</a>'}</p>`:''}
    ${!rehearsal?`<p class="sl-intro">${blank?'Start with one moment. Choose a motive, a clue and two consequences.':'An original example. Watch the film, then play. Skip the opening and see which clue survives.'}</p>`:''}
    <div class="sl-layout">
      <div>${whatIf(view,e)}${edit&&take?comparison(take):''}
        ${!edit?choiceLink(view):''}
        <div data-theater${blank||take?.checks.blocks.length?' hidden':''}>${stage(rehearsal?.location)}${view.trial?'<button type="button" class="quiet" data-wi-back>Back to What if?</button>':''}</div>
        <div class="sl-empty" data-empty${blank||take?.checks.blocks.length?'':' hidden'}>${blank?'Write your scene, then choose Try changes.':'Resolve the rehearsal issues in another take to try this scene.'}</div>
        ${edit&&take?`<div data-wording hidden><label>Draft wording
          <textarea rows="2" data-cue-words></textarea></label>
          <small data-limit></small>
          <p data-note-status role="status"></p>
          <button type="button" class="quiet" hidden data-undo-words>Undo selection</button>
          <p class="sl-help">Changes also appear in the scene form. Save another take to keep them.</p>
        </div>${sceneNotes(view,e)}`:''}
        ${!edit&&take?impact(view,e)+consequenceReview(view,e)+evidence(view,e)+authorize(view,e):''}
      </div>
      ${view.sample?example(view,e):edit?editor(view,e):takeInfo(view,e)}
    </div>
    ${items.length?`<section class="sl-block" id="scenes"><h2>Saved scenes</h2>
      <div class="sl-actions">${items.map(t=>`<a href="${base}/${t.id}">${e(t.title)} · Take ${t.version}</a>`).join('')}</div></section>`:''}
  </div><script type="module" src="/story-lab/client.mjs"></script>`;
}
