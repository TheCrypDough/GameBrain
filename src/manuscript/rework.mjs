import {StudioError} from '../studio-fields.mjs';

// The original timing belongs only to board v1. Do not treat footage,
// later edits or approvals as part of a fresh film.
export function previousFilm(store,p,chapter,id){
  const pin=store.chapterFilms.origin(p,id,1);
  if(!pin||pin.standalone)throw new StudioError('Choose a film from this chapter.',404);
  const {decision,start,end,frames}=pin;
  const passage=store.manuscript.passage(p,{decision,start,end});
  if(!passage.changed||passage.chapter!==chapter.chapter)
    throw new StudioError('Choose an earlier approval from the same chapter.',409);
  const {title,format,intent,shots}=store.storyboards.get(p,id,1);
  const latest=store.storyboards.get(p,id).version;
  return {id,passage,board:{title,format,intent,shots},frames,latest};
}

export function reworkPage({chapter,prior,previousFilm:film},e){
  const {passage}=film||prior;
  return `<section data-rework class="ms-rework">
    <p class="ms-kicker">Earlier approval · Chapter v${passage.version}</p>
    <p dir="auto" class="ms-quote" data-old-words>${e(passage.text)}</p>
    ${film?`<p>A new board starts with the directions and timing from Board v1.
      ${film.latest>1?'Edits through Board v'+film.latest+' stay with the original.':''}
      Footage, rehearsals and reviews stay on the original.</p>`:''}
    <div data-rematch>
      <h3>Find these words in v${chapter.version}</h3>
      <p data-match-status aria-live="polite"></p>
      <div data-match-options hidden>
        <p dir="auto" data-match-context></p>
        <div class="ms-line">
          <button type="button" class="quiet" data-match-prev aria-label="Previous match">← Previous</button>
          <button type="button" class="quiet" data-match-next aria-label="Next match">Next →</button>
          <button type="button" class="action" data-match-use>Use this match</button>
        </div>
      </div>
    </div>
  </section>`;
}
