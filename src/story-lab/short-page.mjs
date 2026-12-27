import {filmFieldsPage,filmPreview,timingPlayer} from '../manuscript/film-page.mjs';
import {crewPanel} from '../manuscript/crew-page.mjs';

export function shortPage(view,e){
  const {base,root,seed,project,next}=view;
  return `<div class="ms" data-short>
    <nav class="ms-heading"><a href="${base}">← Story lab</a><a href="${root}/content/storyboards">Storyboards</a></nav>
    <p class="ms-kicker">Private film · ${e(project.title)}</p>
    <h1>Direct a short film</h1>
    <p>${view.crewId?'You reopened a crew discussion on a fresh desk. Try their cut or copy suggestions into the fields below. Saved boards stay in Storyboards.':seed?'Your two lines open the film. The reveal starts at frame '+seed.frames1+
      '. Write a final image for shot 3. Your original desk is still open.':
      'Set the scene, reveal a detail, then hold on what changed. Try the cut before you save.'}</p>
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
