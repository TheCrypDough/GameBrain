import {techniques} from '../look/profiles.mjs';
import {formats,modes,tempos} from './reel.mjs';

export function reelContent({source,project,selected,history,look,requestId,movie,printing},e){
  const base='/studio/projects/'+project.id+'/systems/'+source.id;
  const {rules,steps,version}=source;
  const init={requestId,film:selected?.id,movie,printing,base:'/studio/projects/'+project.id,settings:selected?.settings,history,source:{rules,steps},look:look?.look.palette};
  const opts=items=>items.map(([key,title])=>`<option value="${key}">${e(title)}</option>`).join('');
  return `<div class="sy sr-reel" data-reel="${base}/film" data-init="${e(JSON.stringify(init))}">
    <header class="sy-toolbar" id="reel-toolbar" tabindex="-1">
      <div class="sy-line"><a href="${base}">← Systems lab</a><h1>Film this run</h1></div>
      <div class="sy-line">
        <button data-rl="versions">Films</button>
        ${selected?'<a href="#reel-output">MP4 &amp; cut ↓</a>':''}
        <button data-rl="save" class="sy-main">Save film</button>
      </div>
    </header>
    <section class="sy-name sy-line sy-spread">
      <div><div class="sy-eyebrow">Playtest v${version} · ${steps.length} recorded turn${steps.length===1?'':'s'}</div>
        <h2>${e(rules.title)}</h2></div>
      <span class="sy-caption">${selected?'Film v'+selected.version:'New film'}</span>
    </section>
    <p class="sy-caption" data-rl="note" role="status">Make a silent motion graphic from a saved playthrough. Each shot shows one action and its main result.</p>
    <div class="sr-grid">
      <section aria-label="Preview" id="reel-preview" tabindex="-1">
        <div class="sr-screen"><canvas data-rl="stage" aria-label="Playthrough film preview"></canvas></div>
        <div class="sr-runner">
          <button data-rl="play" class="sy-main">Play</button>
          <input aria-label="Film frame" type="range" min="0" value="0" data-rl="time">
          <span data-rl="position"></span>
        </div>
        <p class="sy-caption" data-rl="subtitle"></p>
        <div class="sy-line sy-spread"><h3>Shot order</h3><span class="sy-caption" data-rl="duration"></span></div>
        <div class="sr-track" data-rl="shots"></div>
        ${selected?`<section id="reel-output" class="sr-out" tabindex="-1" aria-label="Create an MP4">
          <h3>Movie · v${selected.version}</h3>
          <p data-rl="render-status" role="status"></p>
          <progress data-rl="progress" aria-label="Frames rendered" hidden></progress>
          <div class="sy-line">
            <button data-rl="print" class="sy-main" hidden>Render MP4</button>
            <button data-rl="pin" hidden>Pin this movie again</button>
            <button data-rl="cut" class="sy-main" hidden>Start a rough cut</button>
            <a data-rl="edit" target="_blank" rel="noopener" hidden>Open rough cut ↗</a>
            <a data-rl="download" download hidden>Download MP4</a>
          </div>
          <video data-rl="movie" aria-label="Rendered film" preload="metadata" controls playsinline hidden></video>
          <p class="sy-caption">Each shot becomes an editable clip. Add sound, voice or footage in the rough cut. The saved playtest and movie stay intact.</p>
        </section>`:'<p class="sy-caption">Save a film to render a silent MP4 and open a rough cut on a host with local film rendering.</p>'}
      </section>
      <section class="sr-settings">
        <h3>Direction</h3>
        <label>Opening title<input dir="auto" data-rl="title" maxlength="80"></label>
        <label>End card<input dir="auto" data-rl="ending" maxlength="80"></label>
        <div class="sy-pair">
          <label>First turn<input type="number" min="1" max="${steps.length}" data-rl="first"></label>
          <label>Last turn<input type="number" min="1" max="${steps.length}" data-rl="last"></label>
        </div>
        <p class="sy-caption">Select up to 12 turns. Earlier moves still count toward the inventory and XP.</p>
        <label>Shot duration<select data-rl="hold">${opts(tempos.map(t=>[t,t/24+' seconds · '+t+' frames']))}</select></label>
        <label>Frame<select data-rl="format">${opts(Object.entries(formats).map(([k,[w,h]])=>[k,(w>h?'Landscape':'Portrait')+' · '+w+' × '+h]))}</select></label>
        <label>Material<select data-rl="mode">${opts(Object.entries(modes))}</select></label>
        <label>Palette<select data-rl="swatch">
          ${selected?'<option value="saved">Saved colors</option>':''}
          ${look?`<option value="project">Project · ${e(look.look.name)} · v${look.version}</option>`:''}
          ${opts(Object.entries(techniques).map(([k,v])=>[k,v.name]))}
          <option value="manual">My colors</option>
        </select></label>
        <div class="sr-colors">
          ${['Ink','Shade','Midtone','Light','Highlight'].map((name,i)=>`<input type="color" aria-label="${name}" data-color="${i}">`).join('')}
        </div>
        <p class="sy-caption">Colors come from Look Studio. Set your own five stops to keep them with this film.</p>
        <p role="alert" data-rl="issue"></p>
        <div class="sy-line">
          <button data-rl="still">Save frame PNG</button>
          <button data-rl="captions">Captions SRT</button>
          <a href="#reel-toolbar">Back to preview and save ↑</a>
        </div>
      </section>
    </div>
    <dialog data-rl="library" aria-labelledby="sr-library-label">
      <div class="sy-line sy-spread"><h2 id="sr-library-label">Films of this run</h2><button data-rl="close">Close</button></div>
      <ol data-rl="versions-list"></ol>
      <button data-rl="more" hidden>Earlier films</button>
      <p role="alert"></p>
    </dialog>
    <script type="module" src="/systems/reel-client.mjs"></script>
  </div>`;
}
