import {actors} from './choice.mjs';

export function gameControls(game,e){
  return `<section class="pc-play" data-play-scene="${game?e(JSON.stringify(game)):''}" aria-label="Playable scene">
    <div class="pc-display"><canvas data-scene="stage" width="1280" height="720" aria-label="Scene and playable performer"></canvas></div>
    <p data-scene="message" role="status">Preparing artwork…</p>
    <div class="pc-options" data-scene="exits" hidden>
      <button data-scene="left"></button><button data-scene="right"></button>
    </div>
    <small data-scene="tip" hidden>Hold ← or → to walk. Or choose a side and watch the trip.</small>
    <div class="pc-row">
      <button data-scene="start" class="pc-primary" disabled>Start scene</button>
      <button data-scene="skip" class="pc-primary" hidden>Take control</button>
      <button data-scene="pause" hidden>Pause</button>
      <button data-scene="reset" hidden>Restart</button>
    </div>
  </section>`;
}

function branch(side){
  return `<section class="pc-route">
    <h3>${side==='left'?'← Left path':'Right path →'}</h3>
    <label>Button text<input data-path="${side}" data-key="label" maxlength="36" required></label>
    <label>Cut to<select data-path="${side}" data-key="take"><option value="">Stay here</option></select></label>
    <label>Closing line<textarea data-path="${side}" data-key="line" rows="2" maxlength="120" required></textarea></label>
  </section>`;
}

export function playContent({project,view},e){
  const base='/studio/projects/'+project.id;
  const {opening,shot,name,version}=view;
  return `<div class="pc-desk" data-play-desk="${e(JSON.stringify(view))}" data-guide-choices data-base="${base}">
    <div class="pc-row pc-head"><a href="${base}/multiplane/${opening}">← ${e(name)} · Take ${version}</a>
      <h1>Hand control to a player</h1><a href="#pc-copies">Saved scenes</a></div>
    <fieldset data-pc="controls" disabled>
    <div class="pc-layout">
      <div class="pc-stage">
        ${gameControls(null,e)}
        <div class="pc-row pc-scrub">
          <label for="pc-cue">Control begins</label>
          <input type="range" aria-label="Choose control frame" min="0" max="${shot.frames-1}" data-pc="scrub">
          <input type="number" min="0" max="${shot.frames-1}" id="pc-cue" data-pc="frame">
          <small data-pc="time"></small>
        </div>
        <div class="pc-row pc-foot">
          <button data-pc="pose">View handoff</button>
          <small data-pc="tip">The movie runs to this frame. The player takes over here, even after a skip.</small>
        </div>
      </div>
      <div class="pc-inspect">
        <h2>At the choice</h2>
        <label>Performer<select data-pc="actor">
          ${actors(shot).map(i=>`<option value="${i}">${e(shot.layers[i].name)} · layer ${i+1}</option>`).join('')}
        </select></label>
        <label>Time to cross one screen (seconds)<input data-pc="pace" type="number" min="1" max="10"></label>
        <label>Question<input data-pc="question" maxlength="96" required></label>
        ${branch('left')+branch('right')}
        <button data-pc="older">More ending shots</button>
        <small>Choose a saved shot for either ending. Its full camera move plays before the closing line.</small>
        <p data-pc="status" role="status">Opening the scene…</p>
        <div class="pc-row"><button data-pc="save" class="pc-primary" disabled>Save scene</button>
          <small data-pc="version"></small></div>
      </div>
    </div>
    <div class="pc-results">
      <section class="pc-panel">
        <h2>Play away from Studio</h2>
        <small data-pc="rights">Save a scene to play offline. Exports include the visible layers as separate artwork, the question, buttons, endings and closing lines. Each visible picture includes pixels outside the frame. Use only art you can share. Include any required credits in the game or with your download.</small>
        <div class="pc-row" data-pc="delivery" hidden>
          <a data-pc="download" download>Download offline game</a>
          <a data-pc="canvas" hidden>Review on Canvas →</a>
          <a data-pc="release" hidden>Revision and release</a>
        </div>
        <p data-pc="renderer" hidden>Enable the local browser renderer on the Studio host to package your drawings and pictures.</p>
        <div class="pc-row" data-pc="build-row" hidden>
          <label>Revision name<input data-pc="label" maxlength="80"></label>
          <button data-pc="build">Build for review</button>
        </div>
        <p role="status" data-pc="progress"></p>
      </section>
      <section class="pc-panel" id="pc-copies">
        <h2>Scenes from this take</h2>
        <div data-pc="list"></div>
        <button data-pc="earlier">More scenes</button>
      </section>
    </div>
    </fieldset>
  </div><script type="module" src="/multiplane/play-client.mjs"></script>`;
}
