import {invitation} from '../first-play-page.mjs';
import {e,layout,projectPath,formatPostTime} from '../studio-pages.mjs';
import {moments,reactions,tips,readingSubject} from './first-reader.mjs';
import {sceneNotes} from './notes-page.mjs';
import {publicScene,sceneFields} from './scene.mjs';
import {randomUUID} from 'node:crypto';
import {readingLines} from './reading-changes.mjs';

const script='<script type="module" src="/first-play.js"></script>';

function changePanel(take,note,discussion){
  const lines=Object.entries(readingLines[note.moment]);
  const last=take.version+1;
  return `<details class="reading-edit" data-reading-edit>
    <summary>Try a different line</summary>
    <form method="post" data-id="${randomUUID()}" data-post="${e(discussion?.token??'')}" autocomplete="off">
      <label>Line to try<select name="field">${lines.map(([field,[label,point]])=>
        `<option value="${field}" data-mark="${point}" data-size="${sceneFields[field][1]}">${e(label)}</option>`).join('')}</select></label>
      <label>My wording<textarea required name="line" rows="3" dir="auto"></textarea></label>
      <div class="reading-choices" role="group" aria-label="Wording on screen">
        <button type="button" class="quiet" data-variant="saved" aria-pressed="true">Approved</button>
        <button type="button" class="quiet" data-variant="mine" aria-pressed="false" disabled>My line</button>
        <button type="button" class="quiet" data-reset-line disabled>Reset</button>
      </div>
      <p data-reading-attribution></p>
      <p class="meta">Save as take ${last} for review. This ends reader access to the old edition. Copies, responses and the approved passage stay intact.</p>
      <button type="submit" class="action" disabled>Save my line as a proposal</button>
      <p data-reading-result role="status"></p>
    </form>
  </details>`;
}

// Show only the opening scene represented by this edition. The reader's
// moment is a starting point for a rehearsal, never a recorded playthrough.
function rehearsal(take,note,discussion){
  const scene=publicScene(take.scene,take.location);
  return `<dialog class="sl reading-room" aria-labelledby="rehearsal-title" data-reading-room="${e(JSON.stringify({scene,moment:note.moment}))}">
    <header><div><span>Take ${take.version} · Opening</span>
      <h2 id="rehearsal-title">Rehearsal</h2></div>
      <form method="dialog"><button type="submit" class="quiet" autofocus aria-label="Back to notes">← Notes</button></form></header>
    <div class="reading-study">
      <div>
        <p data-reading-task></p>
        ${note.moment==='passage'?`<details class="reading-page"><summary>Read the passage</summary><p dir="auto">${e(take.passage.text)}</p></details>`:''}
        <div class="reading-points" role="group" aria-label="Compare moments" data-reading-points></div>
        ${changePanel(take,note,discussion)}
      </div>
      <div>
        <div class="reading-screen" data-reading-screen>
          <canvas aria-hidden="true" hidden></canvas>
          <div class="reading-edge"><span data-reading-label></span><b data-reading-frame></b></div>
          <div data-reading-caption><p dir="auto" data-reading-line></p><p dir="auto" data-reading-clue></p></div>
        </div>
        <div class="reading-transport">
          <button type="button" class="quiet" data-reading-run></button>
          <button type="button" class="quiet" data-reading-mask hidden aria-pressed="false">Picture only</button>
        </div>
        <p class="meta" data-reading-status role="status"></p>
      </div>
    </div>
    <footer>Silent · 24 fps · The reader’s path is unknown.</footer>
  </dialog><script type="module" src="/story-lab/reader-rehearsal.mjs"></script>`;
}

export function readingDesk({project,id,original,active,ready,notes,selected,review,proposal}){
  const root=projectPath(project.id),revision=root+'/revisions/'+id,path=revision+'/first-reader';
  const take=root+'/story-lab/'+original.selection.id;
  const rehearse=selected&&ready&&selected.edition===original.edition&&selected.manifest===original.manifest;
  const report=note=>{
    const pinned=note.edition===original.edition&&note.manifest===original.manifest;
    return `<article class="first-response">
      <p class="meta">${e(formatPostTime.format(new Date(note.submitted_at)))}</p>
      <h3>${moments[note.moment]} · ${reactions[note.reaction]}</h3>
      <blockquote>“${e(note.observation)}”</blockquote>
      ${pinned?`<p data-reading-tip>${e(tips[note.moment])}</p>
        ${rehearse?'<button type="button" class="quiet" data-open-rehearsal="" hidden>Rehearse this moment</button>':''}
        <div class="row"><a href="${revision}/play">Replay this edition</a>
        <a href="${take}">Open original scene</a></div>
        ${proposal?`<p><a data-proposed-change href="${root}/story-lab/${proposal.id}#changes">Compare the change in take ${proposal.version}</a></p>`:''}
        ${!selected?`<a class="quiet" href="${path}?response=${note.id}#responses">Review this response</a>`:
          ready?`<p>Use the selected moment, reaction and timing to ask the crew. The reader’s words stay here.</p>
          <a class="action" data-ask-reading href="${root}/canvas?studioWork=${readingSubject(id,note.id)}">Prepare crew questions</a>`:''}`:
          '<p>The saved files have changed since this reader responded.</p>'}
    </article>`;
  };
  const replies=selected?[selected]:notes;
  return layout('First reader',`<header class="cue-heading film-heading">
    <a href="${revision}/play">← Return to the story</a>
    <h1>First reader</h1><p>${e(project.title)} · ${e(original.label)}</p>
  </header>
  <div data-first-reader class="detail-grid studio-grid first-desk film-desk${replies.length&&!active?' film-replies':''}">
    <section class="panel" id="responses">
      <div class="row"><h2>${selected?'Reader response':'Reader responses'}</h2>
        <a href="${path}#responses">${selected?'All responses':'Refresh'}</a></div>
      ${replies.length?replies.map(report).join(''):'<p>No responses yet. A reader can leave without sending a note.</p>'}
      ${replies.length===30?'<p>Showing the latest 30 responses.</p>':''}
      ${selected?sceneNotes({base:root+'/story-lab',project,...review,reading:{revision:id,response:selected.id,rehearse}},e):''}
    </section>
    <section class="panel"${selected?' data-reading-invitation':''}>
      ${active?invitation(active):!ready?`<h2>Keep this edition for review</h2>
        <p>The source or its approval has changed. Save a new edition from the current scenes before inviting another reader.</p>
        <a href="${take}">Check the original scene</a>`:`<h2>Invite one reader</h2>
        <p>Find out what a reader expects after the last line, and what happens when they take control.</p>
        <form method="post">
          <p>The first person to start can see the selected passage, the scene and every ending for up to 15 minutes. They can keep a copy. Share privately.</p>
          <button name="intent" value="invite" class="action">Create single-use link</button>
        </form>`}
    </section>
  </div>${rehearse?rehearsal(review.take,selected,review.discussion):''}${script}`,'studio');
}

export function readingGuest(){
  const parts={passage:'The passage',film:'The film',handoff:'Taking control',choice:'My choice'};
  const options=(name,labels)=>Object.entries(labels).map(([key,label])=>
    `<label><input type="radio" name="${name}" value="${key}" required>${e(label)}</label>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Private reading · GameBrain</title><link rel="stylesheet" href="/gamebrain.css"></head>
    <body><main class="first-player" data-guest="reader">
      <header class="row"><span><b>G</b> GameBrain</span><span>Private reading</span></header>
      <section class="first-sheet" data-intro>
        <h1>Read, watch and play</h1>
        <p>Start with the passage or go straight to the scene. You can come back to the page mid‑choice.</p>
        <button class="action" data-start>Open the story</button>
        <p class="meta">Keep this tab open. You have up to 15 minutes. Only the note you choose to share goes back to the creator.</p>
      </section>
      <section data-play hidden>
        <div data-player></div>
        <div class="row"><button class="action" data-finish>Finish and leave a note</button></div>
      </section>
      <section class="first-sheet" data-reflect hidden>
        <h1>What stayed with you?</h1>
        <form>
          <fieldset><legend>Pick one moment</legend><div class="reading-options reading-moments">${options('moment',parts)}</div></fieldset>
          <fieldset><legend>How did it feel?</legend><div class="reading-options reading-reactions">${options('reaction',reactions)}</div></fieldset>
          <label>What did you notice?<textarea name="observation" rows="2" maxlength="320" required placeholder="I thought…"></textarea></label>
          <p class="meta">Your answers go to the creator. Leave out personal details.</p>
          <button class="action">Share response</button>
        </form>
      </section>
      <button data-leave class="quiet" hidden>Leave without sharing</button>
      <p data-message role="status" tabindex="-1"></p>
      <noscript>Enable JavaScript to read and play this story.</noscript>
    </main>${script}</body></html>`;
}
