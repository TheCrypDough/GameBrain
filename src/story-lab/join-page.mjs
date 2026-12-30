import {afterChoice} from './continuation.mjs';
import {movieWaitSeconds} from './rehearsal.mjs';

const arms=['left','right'];
const side=arm=>arm==='left'?'A':'B';
const duration=frames=>Number((frames/24).toFixed(3))+' s';
const filmTitle=(item,e)=>`${e(item.title)} · Rehearsal ${item.number} · ${item.frames}f · ${item.format}`;
const source=film=>'/studio/library/assets/'+film.assetId+'/versions/'+film.asset.id+'/preview';

function edit({root,take:{scene,id},menu,boards,review,cut},e){
  const base=root+'/story-lab';
  const ready=arms.every(arm=>menu.some(item=>item.arm===arm));
  return `<form data-join-form action="${base}/${id}/join#review" method="get">
    <input type="hidden" name="review" value="${review}">
    <div class="jf-choices">${arms.map(arm=>{
      const options=menu.filter(item=>item.arm===arm);
      const scripts=boards.filter(row=>row.arm===arm);
      const selected=cut?.[arm]??(options.length===1?options[0].id:'');
      const direct=base+'/short?path='+afterChoice(id,review,arm);
      return `<section>
        <small>Path ${side(arm)}</small>
        <h2 dir="auto">${e(scene[arm])}</h2>
        <p dir="auto">${e(scene[arm+'Later'])}</p>
        ${options.length?`<label>Movie for ${side(arm)}
          <select name="${arm}" required autocomplete="off">
            <option value="">Choose a rehearsal</option>
            ${options.map((row,i)=>`<option value="${row.id}" data-format="${row.format}"${row.id===selected?' selected':''}>${i+1}. ${filmTitle(row,e)}</option>`).join('')}
          </select></label>`:`<p>${scripts.length?'Make or pin a rehearsal MP4 for this path, then refresh.':'Choose Film this path to direct your three shots.'}</p>`}
        <div class="sl-actions">
          <a class="quiet" href="${direct}">Film this path</a>
          ${scripts.map(row=>`<a href="${root}/content/storyboards/${row.board}/1/reel">Make MP4 · <bdi>${e(row.title)}</bdi></a>`).join('')}
        </div>
      </section>`;
    }).join('')}</div>
    ${ready?`<div class="sl-actions">
      <label>Use the opening from
        <select name="lead" autocomplete="off">${arms.map(arm=>`<option value="${arm}"${arm===(cut?.lead??scene.film)?' selected':''}>${side(arm)} · ${e(scene[arm])}</option>`).join('')}</select>
      </label>
      <button class="action">Check the cut</button>
    </div>
    <p role="status" data-join-message>Keep the same frame shape for both films. The first shot plays once.</p>`:
      `<p><a href="${base}/${id}/join">Refresh films</a> after making a rehearsal for each path.</p>`}
  </form>`;
}

function reviewFilm({take,root,cut,review,opening,saved,available},e){
  const {scene,id}=take;
  const clips=[opening,...opening.endings];
  const address=root+'/story-lab/'+id+'/join';
  return `<section id="review" data-join-review tabindex="-1">
    <div class="sl-between"><h2>Where the viewer takes control</h2><small>24 fps · ${opening.format}</small></div>
    <div class="jf-review">
      <div class="jf-monitor">
        ${clips.map((clip,i)=>`<video data-start="${clip.fromFrame??0}" data-end="${clip.frame}"
          data-name="${i===0?'Opening from '+side(cut.lead):'Path '+side(arms[i-1])}"
          src="${source(clip)}" aria-label="${i===0?'Opening':'Path '+side(arms[i-1])} · frame preview"
          preload="metadata" muted playsinline disablepictureinpicture${i?' hidden':''}></video>`).join('')}
        <label><span data-join-position></span>
          <input type="range" data-join-scrub min="0" max="${opening.frame}" value="${opening.frame}" aria-label="Scrub the selected clip">
        </label>
        <div class="sl-actions">
          <button type="button" class="quiet" data-join-step="-1" aria-label="Previous frame">−1</button>
          <button type="button" class="quiet" data-join-step="1" aria-label="Next frame">+1</button>
          <button type="button" class="quiet" data-join-at="0">Back to the choice</button>
          <button type="button" class="quiet" data-join-skip>Try Skip</button>
        </div>
        <p role="status" data-join-error></p>
      </div>
      <div>
        <small data-join-label>After watching</small>
        <div aria-live="polite" data-join-caption>
          <h3 dir="auto">${e(scene.line)}</h3><p dir="auto">${e(scene.clue)}</p>
        </div>
        <div hidden data-join-lines>${[scene.line,scene.clue,scene.reminder,scene.echo].map(value=>`<span>${e(value)}</span>`).join('')}</div>
        ${arms.map((arm,i)=>{
          const {fromFrame,frame,offset}=opening.endings[i];
          return `<div class="jf-branch">
            <button class="quiet" type="button" data-join-at="${i+1}" aria-pressed="false"
              data-reaction="${e(scene[arm+'Reply'])}" data-result="${e(scene[arm+'Later'])}"
              data-payoff="${frame-offset}">${side(arm)} · <bdi>${e(scene[arm])}</bdi></button>
            <small>F${fromFrame}–${frame} · ${duration(frame-fromFrame+1)}</small>
            <button class="quiet" type="button" data-join-end="${i+1}" aria-label="See payoff for ${side(arm)}">See payoff</button>
          </div>`;
        }).join('')}
        <p>Hold on F${opening.frame} of the opening from ${side(cut.lead)}. The player starts the selected film at shot 2. Waiting ${movieWaitSeconds} seconds follows <bdi>${e(scene[scene.film])}</bdi> unless the viewer turns off the timer.</p>
        <p>Scrub silently here. The private movie includes sound from the chosen clips.</p>
      </div>
    </div>
    ${saved?`<a class="action" data-join-saved href="${saved}">Play the saved movie</a>`:available?
      `<form method="post" action="${address}" data-print-movie data-finished-films>
        ${Object.entries({review,lead:cut.lead,left:cut.left,right:cut.right}).map(([key,value])=>`<input type="hidden" name="${key}" value="${value}">`).join('')}
        <button class="action" data-make-movie>Make private playable movie</button>
        <button type="button" class="quiet" data-stop-movie hidden>Stop</button>
        <progress aria-label="Checking both films" hidden></progress><p role="status"></p>
      </form>`:'<p>Turn on local rendering and browser build storage to make a playable movie.</p>'}
  </section>`;
}

export function joinedFilmsPage(view,e){
  const {take,root,cut}=view;
  return `<div class="sl jf" data-join>
    <nav><a href="${root}/story-lab/${take.id}#film-a-choice">← Take ${take.version} · <bdi>${e(take.scene.title)}</bdi></a></nav>
    <span class="sl-tag">Story lab · Private</span>
    <h1>Two films, one playable cut</h1>
    <p>Pick one opening. Let the viewer choose which ending to watch. Your original movies stay intact.</p>
    ${edit(view,e)}
    ${cut?reviewFilm(view,e):''}
  </div><script type="module" src="/story-lab/join-client.mjs"></script>`;
}
