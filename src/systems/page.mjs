import {proposals} from './proposals.mjs';

function teamPanel(base,crew,e){
  if(!crew)return `<a href="${base}/workspace?job=systems" target="_blank" rel="noopener">Plan with a crew ↗</a>`;
  return `<a href="${base}/workspace/${crew.id}">Crew workflow</a>`;
}
export function systemsContent({project,saved,crew,history,requestId,follow,canBuild,built},e){
  const base='/studio/projects/'+project.id;
  const init={saved,history,workflow:crew?.id??null,requestId,follow,built};
  return `<div class="sy" data-systems="${base}/systems" data-init="${e(JSON.stringify(init))}">
    <header class="sy-toolbar">
      <div class="sy-line"><a href="${base}/workspace">← Workspace</a><h1>Systems lab</h1></div>
      <nav class="sy-line" aria-label="Systems lab">
        ${teamPanel(base,crew,e)}
        <button data-sy="versions">Versions</button><button data-sy="film">Film this run</button>
        <button data-sy="build">Build game</button><button data-sy="files">New &amp; files</button>
      </nav>
    </header>
    <section id="sy-name" tabindex="-1" class="sy-line sy-name">
      <div><span class="sy-eyebrow" data-sy="version"></span><h2 data-sy="title"></h2></div>
      <div class="sy-line"><button data-sy="fork" hidden>Save separately</button>
        <button class="sy-main" data-sy="save">Save version</button></div>
    </section>
    <p role="status" data-sy="note"></p>
    ${proposals(base,crew,saved,e)}
    ${crew?`<details class="sy-crew" data-sy="crew">
      <summary>Team proposals · ${crew.proposals.length}</summary>
      <p>${e(crew.brief||'Use the specialist assignments as a starting point.')}</p>
      ${crew.proposals.length?crew.proposals.map(item=>`<details>
        <summary>${e(item.role)}</summary><p dir="auto">${e(item.answer)}</p>
        <a href="${base}/missions/${item.mission}#task-${item.task}" target="_blank" rel="noopener">Original response ↗</a>
        </details>`).join(''):'<p>Ask the team from the linked workflow or design the rules yourself.</p>'}
      <p>Decide what to use in the rules. Check the numbers in play.</p>
    </details>`:''}
    <nav class="sy-mobile" aria-label="Jump to a section">
      <a href="#sy-play">Play</a><a href="#sy-edit">Edit rules</a><a href="#sy-check">Check balance</a>
    </nav>
    <div class="sy-layout">
      <div class="sy-simulation">
        <section id="sy-play" tabindex="-1" class="sy-play" aria-label="Playtest">
          <header class="sy-line sy-spread">
            <div class="sy-line"><span class="sy-dot" aria-hidden="true"></span>
              <h3>Playtest</h3><span class="sy-metric" data-sy="turn"></span></div>
            <div class="sy-line"><button data-sy="undo">Undo turn</button><button data-sy="restart">Restart</button></div>
          </header>
          <div class="sy-stage">
            <div data-sy="inventory" class="sy-stock"></div>
            <div class="sy-line sy-spread sy-target"><div><span class="sy-eyebrow">Goal</span><strong data-sy="goal"></strong></div>
              <b data-sy="xp"></b></div>
          </div>
          <div class="sy-relay"><p data-sy="last" aria-live="polite"></p>
            <button class="sy-main" data-sy="step" hidden></button></div>
          <div class="sy-line sy-spread"><h3>Actions</h3><span class="sy-caption">Choose one to take a turn</span></div>
          <div class="sy-actions" data-sy="actions"></div>
          <details class="sy-log">
            <summary data-sy="log-title">Turn history</summary>
            <ol data-sy="log"></ol>
          </details>
        </section>
        <section id="sy-check" tabindex="-1" class="sy-test" aria-labelledby="sy-test-title">
          <div class="sy-line sy-spread"><h3 id="sy-test-title">Balance check</h3><button data-sy="check">Find a route</button></div>
          <div data-sy="report" role="status"><p>Find a way to the goal or a choice the player can’t recover from.</p></div>
        </section>
      </div>
      <section id="sy-edit" tabindex="-1" class="sy-editor" aria-label="Design rules">
        <header class="sy-line sy-spread"><h3>Rules</h3><span class="sy-caption" data-sy="status"></span></header>
        <div role="group" aria-label="Edit rules" class="sy-nav">
          <button data-panel="resources">Inventory</button><button data-panel="recipe">Actions</button><button data-panel="goal">Goal</button>
        </div>
        <div data-sy="edit"></div>
        <p role="alert" data-sy="issue"></p>
        <div class="sy-line sy-apply">
          <button class="sy-main" data-sy="apply" disabled>Apply &amp; restart</button>
          <button data-sy="discard" disabled>Discard edits</button>
          <a class="sy-save-link" href="#sy-name">Back to save ↑</a>
        </div>
      </section>
    </div>
    <dialog data-sy="film-start" aria-labelledby="sy-film-title">
      <div class="sy-line sy-spread"><h2 id="sy-film-title">Film this run</h2><button data-close>Close</button></div>
      <p>Make an animated clip from the exact choices in a saved playtest. Set the pace, palette and framing before editing.</p>
      <p data-sy="film-note"></p>
      <a data-sy="film-open" target="_blank" rel="noopener" hidden>Open saved playthrough ↗</a>
    </dialog>
    <dialog data-sy="build-game" aria-labelledby="sy-build-heading">
      <div class="sy-line sy-spread"><h2 id="sy-build-heading">Build game</h2><button data-close>Close</button></div>
      <p data-sy="build-info"></p>
      <section data-sy="build-ready" hidden>
        ${saved?`<h3>Play and review in Studio</h3>
        <p>Build a private browser revision from these rules. Review it on Canvas before you choose whether to share.</p>
        ${canBuild?`<form data-sy="make-revision">
          <label>Revision name<input data-sy="label" required maxlength="80" value="${e(saved.title.slice(0,60).toWellFormed()+' · v'+saved.version)}"></label>
          <button class="sy-main" type="submit">Create private revision</button>
        </form>`:'<p>Enable browser builds on this host to make a Studio revision.</p>'}
        <p data-sy="build-status" role="status"></p>
        <div class="sy-line" data-sy="revision" hidden>
          <a data-sy="review" target="_blank" rel="noopener">Play on Canvas ↗</a>
          <a data-sy="release" target="_blank" rel="noopener">Review and release ↗</a>
        </div>`:''}
        <h3>Play outside Studio</h3>
        <p>Your ZIP includes a standalone browser game, Godot project, Unity preview component, C# rules and JSON.</p>
        <p class="sy-caption">Open index.html to play offline. Players start at turn zero. The title and names are included. Crew replies and your recorded turns stay in Studio.</p>
        <a data-sy="kit" download>Download game kit</a>
      </section>
    </dialog>
    <dialog data-sy="team" aria-labelledby="sy-team-title">
      <div class="sy-line sy-spread"><h2 id="sy-team-title">Rebalance with a crew</h2><button data-close>Close</button></div>
      <p>The four standard assignments cover crafting, economy, progression and inventory. Keep just the facts you want the team to see.</p>
      <label for="sy-brief">Request for the team</label>
      <textarea rows="6" id="sy-brief" dir="auto" data-sy="team-brief" maxlength="420"></textarea>
      <p class="sy-caption">This starts a private workflow. Previous decisions and fixed fields stay with the original. Set any limits again before you send it. No agent runs when you save.</p>
      <p role="status" data-sy="team-note"></p>
      <div class="sy-line">
        <button data-sy="team-save" class="sy-main">Save crew request</button>
        <a data-sy="team-link" hidden target="_blank" rel="noopener">Review assignments in Workspace ↗</a>
      </div>
    </dialog>
    <dialog data-sy="compare" aria-labelledby="sy-compare-title">
      <div class="sy-line sy-spread"><h2 id="sy-compare-title">Compare designs</h2><button data-close>Close</button></div>
      <p role="status" data-sy="compare-note"></p>
      <div data-sy="measure"></div>
    </dialog>
    <dialog data-sy="library" aria-labelledby="sy-library-title"><div class="sy-line sy-spread">
      <h2 id="sy-library-title">Saved versions</h2><button data-close>Close</button></div>
      <p class="sy-caption">Compare a saved game with your current rules, including edits you haven’t applied.</p>
      <ol data-sy="history"></ol><button data-sy="older">Earlier versions</button><p role="alert"></p></dialog>
    <dialog data-sy="transfer" aria-labelledby="sy-file-title"><div class="sy-line sy-spread">
      <h2 id="sy-file-title">New &amp; files</h2><button data-close>Close</button></div>
      <h3>Start a new system</h3>
      <div class="sy-starters">
        <button data-start="blank">Empty setup<span>One item and one action</span></button>
        <button data-start="craft">Workshop<span>Gather, refine and build</span></button>
        <button data-start="trade">Market<span>Find a purchase that traps the player</span></button>
        <button data-start="train">Training<span>Manage energy and unlock a challenge</span></button>
      </div>
      <h3>Move between projects</h3>
      <p>Export the active rules or include the turns you played. The file leaves out your project, crew messages and version history. Importing starts a separate copy.</p>
      <div class="sy-line">
        <button data-sy="rules">Export rules</button>
        <button data-sy="run">Export with turns</button>
        <button data-sy="import">Import JSON</button>
        <input type="file" data-sy="file" accept=".json,application/json" hidden>
      </div><p role="alert"></p>
    </dialog>
    <noscript>Enable JavaScript to try actions and design rules.</noscript>
    <script type="module" src="/systems/client.mjs"></script>
  </div>`;
}
