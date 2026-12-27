import {invitation} from '../first-play-page.mjs';
import {e,layout,projectPath,formatPostTime} from '../studio-pages.mjs';
import {moments,reactions,tips,readingSubject} from './first-reader.mjs';
import {sceneNotes} from './notes-page.mjs';

const script='<script type="module" src="/first-play.js"></script>';

export function readingDesk({project,id,original,active,ready,notes,selected,review}){
  const root=projectPath(project.id),revision=root+'/revisions/'+id,path=revision+'/first-reader';
  const take=root+'/story-lab/'+original.selection.id;
  const report=note=>{
    const pinned=note.edition===original.edition&&note.manifest===original.manifest;
    return `<article class="first-response">
      <p class="meta">${e(formatPostTime.format(new Date(note.submitted_at)))}</p>
      <h3>${moments[note.moment]} · ${reactions[note.reaction]}</h3>
      <blockquote>“${e(note.observation)}”</blockquote>
      ${pinned?`<p>${e(tips[note.moment])}</p>
        <div class="row"><a href="${revision}/play">Replay this edition</a>
        <a href="${take}">Open original scene</a></div>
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
      ${selected?sceneNotes({base:root+'/story-lab',project,...review,reading:{revision:id,response:selected.id}},e):''}
    </section>
    <section class="panel">
      ${active?invitation(active):!ready?`<h2>Keep this edition for review</h2>
        <p>The source or its approval has changed. Save a new edition from the current scenes before inviting another reader.</p>
        <a href="${take}">Check the original scene</a>`:`<h2>Invite one reader</h2>
        <p>Find out what a reader expects after the last line, and what happens when they take control.</p>
        <form method="post">
          <p>The first person to start can see the selected passage, the scene and every ending for up to 15 minutes. They can keep a copy. Share privately.</p>
          <button name="intent" value="invite" class="action">Create single-use link</button>
        </form>`}
    </section>
  </div>${script}`,'studio');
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
