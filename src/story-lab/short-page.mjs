import {filmFieldsPage,filmPreview,timingPlayer} from '../manuscript/film-page.mjs';
import {crewPanel} from '../manuscript/crew-page.mjs';

export function shortPage(view,e){
  const {base,root,seed,project,next,ending}=view;
  return `<div class="ms" data-short>
    <nav class="ms-heading"><a href="${base}">← Story lab</a><a href="${root}/content/storyboards">Storyboards</a></nav>
    <p class="ms-kicker">Private film · ${e(project.title)}</p>
    ${ending?`<h1>Direct ending ${ending.side}</h1>
    <p data-ending-source>Take ${ending.take} · After F${ending.frame} · <bdi>${e(seed.picture1)}</bdi></p>
    <div data-edit-intro><p>Turn the action, reaction and consequence into three pictures. Shot 3 starts at frame ${seed.frames1+seed.frames2}.
      Saving this draft leaves the choice you approved unchanged.</p>
    <a data-end-back href="${e(ending.back)}">← Back to the cut</a></div>
    <section data-ending-saved hidden tabindex="-1">
      <h2>Storyboard saved</h2>
      <p>Make a rehearsal in a new tab, then return here. If you made one film on this board, Studio can select it for ${ending.side}. You still review both films.</p>
      <div class="ms-line">
        <a class="action" data-direct-print target="_blank" rel="noopener">Make a rehearsal ↗</a>
        <a data-direct-return="${ending.side}" href="${e(ending.back)}">Find my ${ending.side} rehearsal</a>
        <a data-direct-board target="_blank" rel="noopener">Open storyboard ↗</a>
      </div>
    </section>`:`<h1>Direct a short film</h1>
    <p>${view.crewId?'You reopened a crew discussion on a fresh desk. Try their cut or copy suggestions into the fields below. Saved boards stay in Storyboards.':seed?'Your two lines open the film. The reveal starts at frame '+seed.frames1+
      '. Write a final image for shot 3. Your original desk is still open.':
      'Set the scene, reveal a detail, then hold on what changed. Try the cut before you save.'}</p>`}
    <button type="button" class="quiet" data-short-next hidden></button>
    <div class="ms-desk">
      <section class="ms-monitor" aria-label="Draft timing" data-short-monitor hidden>
        ${timingPlayer(true)}
        <p role="status" data-short-hint></p>
      </section>
      <form class="ms-adapt" method="post" action="${base}/short" data-short-form
        data-lines-from-opening="${e(JSON.stringify(seed??null))}" autocomplete="off">
        <input type="hidden" name="id" value="${next}">
        ${filmFieldsPage(crewPanel(view,e))}
        <p role="status" data-board-status tabindex="-1"></p>
        <button type="submit" class="action">Save storyboard</button>
        <p>Keep the timing on version one. Add stills or footage and make a private MP4 from that board.</p>
      </form>
    </div>
    ${filmPreview()}
    <noscript><p>Enable JavaScript to copy an opening and rehearse the timing here.</p></noscript>
  </div><script type="module" src="/story-lab/short-client.mjs"></script>`;
}
