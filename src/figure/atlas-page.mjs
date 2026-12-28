import {moves} from './recipe.mjs';
import {initialAtlas,layout,angles,looks,directions,planAtlas} from './atlas.mjs';

export function atlasContent({project,take,existing,canPrint},e){
  const base='/studio/projects/'+project.id,back=base+'/actors/'+take.id;
  const options={...initialAtlas,move:take.data.motion};
  const control=(key,title,choices)=>`<label>${title}
    <select data-atlas-field="${key}">${Object.entries(choices).map(([value,label])=>
      `<option value="${value}"${value===String(options[key])?' selected':''}>${e(Array.isArray(label)?label[0]:label)}</option>`).join('')}
    </select></label>`;
  return `<section class="ac sp" inert data-atlas="${e(JSON.stringify({figure:take.data,options,back,base,canPrint}))}">
    <header class="ac-head">
      <div><div class="ac-links">
        <a href="${back}">← ${e(take.name)} · Take v${take.version}</a>
        <a href="${back}/game">Play this actor</a>
        <a href="${base}/content/frames">Panels and sprites</a>
      </div><h1>Make sprites</h1></div>
      <div class="ac-links">
        <a data-atlas-png download="player.png" hidden>Sheet PNG ↓</a>
        <a data-atlas-json download="player.json" hidden>Timing JSON ↓</a>
        ${canPrint?'<button class="ac-main" data-atlas-keep>Keep in Panels and sprites →</button>':''}
      </div>
    </header>
    <div class="ac-status"><span data-atlas-state role="status">Preparing the model…</span><span data-atlas-error role="alert"></span></div>
    <div class="sp-desk">
      <div>
        <div class="sp-grid">
          <canvas width="1024" height="768" data-atlas-sheet aria-label="Sprite sheet with the chosen cell highlighted"></canvas>
        </div>
        <div class="ac-under"><span data-atlas-info></span>
          <button data-atlas-tiles aria-pressed="true">Cell guides</button>
          <button data-atlas-matte>Light backdrop</button>
        </div>
      </div>
      <div class="sp-controls">
        <div class="sp-pose"><canvas data-atlas-cell width="256" height="256" aria-label="Selected action"></canvas></div>
        <div class="sp-row">
          <button data-atlas-play class="ac-main">Play</button>
          <input aria-label="Cell in row" type="range" min="1" max="8" value="1" data-atlas-time>
          <output data-atlas-count>1 / 8</output>
        </div>
        <label>Preview row<select data-atlas-row></select></label>
        <div class="ac-fields">
          ${control('view','Sheet',layout)}
          ${control('direction','Direction',directions)}
          ${control('move','Action',moves)}
          ${control('pitch','Camera',angles)}
          ${control('look','Shading',looks)}
          ${control('size','Cell size',{64:'64 px',128:'128 px',256:'256 px'})}
        </div>
        <p class="ac-hint">Each row samples eight poses. Playback rounds to whole frames per second. The cross is the floor pivot. Guides and backdrops stay out of your PNG.</p>
        <p class="ac-hint">${canPrint?'Keep a new sheet to render it on the Studio host, pin the original and edit rows in Panels and sprites. Repeating the same setup reopens its first sheet.':
          'Download locally. To pin a sheet directly, enable the Library and local browser rendering on the Studio host.'}</p>
        <details${existing.length?' open':''}><summary>Recent sheets from this take</summary>
          <ol>${existing.map(item=>{
            const plan=planAtlas(take.data,item.options);
            return `<li><a href="${base}/content/frames/${item.sheet}">${e(plan.title)} · ${e(angles[item.options.pitch][0])} · ${e(looks[item.options.look])} · ${plan.cell} px</a></li>`;
          }).join('')}</ol>
        </details>
      </div>
    </div>
  </section><script type="module" src="/figure/atlas-client.mjs"></script>`;
}
