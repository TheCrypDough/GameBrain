import {proposals} from './proposals.mjs';

function teamPanel(base,crew,e){
  if(!crew)return `<a href="${base}/workspace?job=systems" target="_blank" rel="noopener">Plan with a crew ↗</a>`;
  return `<a href="${base}/workspace/${crew.id}">Crew workflow</a>`;
}
export function systemsContent({project,saved,crew,history,requestId},e){
  const base='/studio/projects/'+project.id;
  const init={saved,history,workflow:crew?.id??null,requestId};
  return `<div class="sy" data-systems="${base}/systems" data-init="${e(JSON.stringify(init))}">
    <header class="sy-toolbar">
      <div class="sy-line"><a href="${base}/workspace">← Workspace</a><h1>Systems lab</h1></div>
      <nav class="sy-line" aria-label="Systems lab">
        ${teamPanel(base,crew,e)}
        <button data-sy="versions">Versions</button><button data-sy="files">New &amp; files</button>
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
    <dialog data-sy="library" aria-labelledby="sy-library-title"><div class="sy-line sy-spread">
      <h2 id="sy-library-title">Saved versions</h2><button data-close>Close</button></div>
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
