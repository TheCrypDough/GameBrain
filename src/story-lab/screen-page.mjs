import {filmPlayerBody} from '../playable-film.mjs';

// Use the same player and cue clock as the offline movie. The three
// clips still live in this signed-in project's Library.
export function screenPage({p,take,film,mark,format},e){
  const base='/studio/projects/'+p+'/story-lab/'+take.id;
  const query='?opening='+mark;
  return `<div class="sl-screening" data-three-films="${format}">
    <nav aria-label="Film rehearsal">
      <a href="${base}${query}#review">← Author review</a>
      <a href="${base}/edit${query}">Revise this take</a>
    </nav>
    <div class="sl-projection">
      <header>
        <p>Private rehearsal · Take ${take.version}</p>
        <h1 dir="auto">${e(film.title)}</h1>
      </header>
      <video data-cover src="${e(film.scenes[0].clip)}#t=0.001" aria-hidden="true"
        muted playsinline tabindex="-1" preload="metadata"></video>
      <p data-invitation>Watch to the choice. Try one ending, then start over and let the film choose.</p>
      ${filmPlayerBody(film,'/playable-film-player.js')}
      <footer>
        <a href="${base}${query}#review">Review this take →</a>
        <p>This rehearsal leaves the take and its approval unchanged.</p>
      </footer>
    </div>
  </div>`;
}
