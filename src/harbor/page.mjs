import {decks,lights,resultNames,starters} from './rules.mjs';

const settings=(current,editable=true)=>`<div class="hb-bar">
  <span data-ready role="status" class="hb-stamp">Preparing chart</span>
  <button type="button" data-sound aria-pressed="false">Sound off</button>
  <button type="button" data-angle>View from above</button>
  <button type="button" data-still aria-pressed="false">Pause motion</button>
  ${editable?'':'<button type="button" data-flat>Use chart</button>'}
</div>
<div class="hb-sea"><canvas data-view role="img" aria-label="Two boats, two beacon islands, a port and the sunken observatory"></canvas>
  <canvas data-chart hidden role="img" aria-label="Navigation chart"></canvas>
  <canvas data-marks aria-hidden="true"></canvas>
  <div class="hb-over"><span data-tide>${current}</span><span data-goal>Raise the observatory</span></div>
</div>`;

export function deck(shared){
  return `<div class="hb-table">
    <section>${settings('Light both beacons',false)}
      <div class="hb-legend"><span data-port="0">Port</span><span data-port="1"></span><span data-port="2"></span><span data-port="3">Observatory</span></div>
    </section>
    <div class="hb-actions">
      <div class="hb-players" aria-label="Boat controls">${decks.map((name,i)=>`
        <button disabled data-helm="${i}"><strong>${name}</strong><small>At port</small><span>Board</span></button>`).join('')}</div>
      <h2 data-objective aria-live="polite">Light the two beacons. Retrieve the chart and bring it to port.</h2>
      <div data-moves></div>
      <p data-note role="status"></p>
      <details data-help><summary>How to play</summary>
        <p>Sail to each beacon and light it. When both shine, visit the observatory. Take its star chart back to port before you run out of moves.</p>
        <p>The boats share one tide. Sailing, lighting a beacon and recovering the chart each cost one move. Each boat gets a free flare. Pass the chart once for free when both boats meet.</p>
        <p>Click an island on the map or use the named controls. Press 1 for port, 2 for west, 3 for east, 4 for the dome and Space for the local action.</p>
        ${shared?'<p>Take either boat. Try a second signed-in window for the other. Leave the helm to change boats. An inactive helm becomes available after 18 seconds.</p>':'<p>Choose either boat. You can switch freely in the local game.</p>'}
      </details>
      ${shared?'<button data-leave hidden>Leave helm</button>':'<button data-restart>New voyage</button>'}
    </div>
  </div>
  <section class="hb-log" data-history hidden>
    <div class="hb-split"><h2>Voyage log</h2><button data-live>Return to latest</button></div>
    <label>Replay · <span data-step></span><input type="range" min="0" max="1" value="0" step="1" data-scrub></label>
    <ol data-events></ol>
  </section>`;
}

function newVoyage(base,id,start,label){
  return `<form method="post" action="${base}/${id}/start">
    <input type="hidden" name="key" value="${start}"><button class="action">${label}</button>
  </form>`;
}

function workspace({base,project,selected,versions,rounds,built,canBuild,next,start},e){
  const draft=selected?.config||starters[1],latest=versions[0],older=selected&&selected.id!==latest.id;
  const home='/studio/projects/'+project.id;
  const current=rounds.find(r=>r.status==='sailing');
  const title=i=>['Open water','Close call','No room for error'][i];
  const portField=key=>`<label>${key==='west'?'West':'East'} beacon<input name="${key}" required value="${e(draft[key])}" maxlength="32"></label>`;
  return `<div class="hb-split">
    <div><span class="hb-stamp">Shared world · ${selected?'Version '+selected.version:'New game'}</span>
    <h1>${e(draft.title)}</h1></div>
    ${selected?`<div class="hb-bar">
      ${current?`<a class="action" href="${base}/voyage/${current.id}">Resume voyage</a>`:''}
      ${newVoyage(base,selected.id,start,'Start voyage')}</div>`:''}
  </div>
  <p class="hb-pitch">Relight both towers and bring the chart home. Sail alone or work together.</p>
  <div class="hb-table" data-settings>
    <section>${settings(draft.tide+' moves')}
      <div class="hb-legend"><span data-port="0">Port</span><span data-port="1"></span><span data-port="2"></span><span data-port="3">Observatory</span></div>
      <p data-watch>Move the tide limit down to seven. Can you find a route without a wasted move?</p>
      ${older?`<p>Earlier version · <a href="${base}">Open latest</a>. Save these settings to start a new version.</p>`:''}
    </section>
    <form data-blueprint method="post" action="${base}">
      <input type="hidden" name="id" value="${next}"><input type="hidden" name="parent" value="${latest?.id||''}">
      <div class="hb-bar">${starters.map((v,i)=>`<button type="button" data-preset="${i}">${title(i)} · ${v.tide}</button>`).join('')}</div>
      <label>Game title<input name="title" required maxlength="88" value="${e(draft.title)}"></label>
      <div class="hb-pair">${portField('west')}${portField('east')}</div>
      <div class="hb-pair">
        <label>Map number<input name="seed" required min="1" max="999999" type="number" value="${draft.seed}"></label>
        <label>Moves<input name="tide" required min="7" max="30" type="number" value="${draft.tide}"></label>
      </div>
      <label>Light<select name="light">${Object.entries(lights).map(([k,label])=>`<option value="${k}"${draft.light===k?' selected':''}>${label}</option>`).join('')}</select></label>
      <p data-form-note role="status"></p>
      <button class="action">${selected?'Save as new version':'Save game'}</button>
    </form>
  </div>
  ${selected?`<div class="hb-panel">
    <h2>Solo build · v${selected.version}</h2>
    <p>Keep the saved title, beacon names, map and moves in a private browser revision. The player controls both boats. No host connection or previous voyages travel with it.</p>
    ${built?`<div class="hb-bar"><a class="action" href="${home}/revisions/${built}/play">Play solo</a>
      <a class="quiet" href="${home}/revisions/${built}/play/export?format=html">Download offline HTML</a></div>`:
      canBuild?`<form method="post" action="${base}/${selected.id}/build"><button class="quiet" name="solo" value="yes">Make solo build</button></form>`:'<p>Use a Studio host with browser builds enabled.</p>'}
  </div>
  <div class="hb-panel"><h2>Voyages · v${selected.version}</h2>
    ${rounds.length?`<ol class="hb-runs">${rounds.map(r=>`<li><a href="${base}/voyage/${r.id}">${resultNames[r.status]} · ${r.steps} actions</a> <time>${e(r.updated.slice(0,16).replace('T',' '))} UTC</time></li>`).join('')}</ol>`:'<p>Start a voyage above. The host saves every move.</p>'}
    <h3>Game versions</h3>
    <div class="hb-bar">${versions.map(v=>`<a href="${base}/${v.id}"${v.id===selected.id?' aria-current="page"':''}>v${v.version} · ${e(v.config.title)} · ${v.config.tide} moves</a>`).join('')}</div>
  </div>`:''}`;
}
export function harborContent(view,e){
  const {round,selected,base,project,start}=view;
  const here='/studio/projects/'+project.id;
  const initial=round?{config:selected.config,round}:null;
  return `<div class="hb" data-harbor="${e(JSON.stringify(initial))}">
    <nav><a href="${here}">← ${e(project.title)}</a><a href="${here}/production">Production plan</a>
      ${round?`<a href="${base}/${selected.id}">Edit game · v${selected.version}</a>`:''}<a href="${here}/canvas">Canvas</a></nav>
    ${round?`<div class="hb-split"><h1>${e(selected.config.title)}</h1>
      <span class="hb-stamp">Private voyage · v${selected.version}</span></div>
      ${deck(true)}
      <div class="hb-bar" data-run-tools>
        <a class="action" data-voyage-review hidden href="${here}/canvas?studioWork=voyage.${round.id}">Review with crew</a>
        <a class="quiet" rel="noopener" target="_blank" href="${base}/voyage/${round.id}">Open second window ↗</a>
        ${newVoyage(base,selected.id,start,'Try a new voyage')}
        <a href="${base}/${selected.id}">Versions and solo build</a>
      </div>
      <p>Use signed-in Studio windows only. Never give another player your Studio access key.</p>`:workspace(view,e)}
    </div><script type="module" src="/harbor/client.mjs"></script>`;
}
