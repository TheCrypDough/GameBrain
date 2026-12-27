import {pictureEditor} from './place-page.mjs';
import {filmPlayerBody} from '../playable-film.mjs';

// Use the same player and cue clock as the offline movie. The three
// clips still live in this signed-in project's Library.
export function screenPage({p,take,film,mark,spots,prints,format},e){
  const base='/studio/projects/'+p+'/story-lab/'+take.id;
  const query='?opening='+mark+(spots?'.'+spots:'');
  return `<div class="sl-screening" data-three-films="${format}" data-pair="${e(mark)}">
    <nav aria-label="Film rehearsal">
      <a data-place-review href="${base}${query}#review">← Author review</a>
      <a href="${base}/edit?opening=${e(mark)}">Revise this take</a>
    </nav>
    <div class="sl-projection">
      <header>
        <p>Private rehearsal · Take ${take.version}</p>
        <h1 dir="auto">${e(film.title)}</h1>
      </header>
      <video data-cover src="${e(film.scenes[0].clip)}#t=0.001" aria-hidden="true"
        muted playsinline tabindex="-1" preload="metadata"></video>
      <p data-invitation>Watch to the choice. Try one ending, then start over and let the film choose.</p>
      ${filmPlayerBody(film,'/playable-film-player.js',true)}
      <footer>
        <a data-place-review href="${base}${query}#review">Review this take →</a>
        <p>This rehearsal leaves the take and its approval unchanged.</p>
      </footer>
    </div>
    ${pictureEditor(film.scenes[0].choices.map(action=>action.label),e,{points:film.scenes[0].points})}
    <details data-film-sources>
      <summary>Edit the three films</summary>
      <p>Open a saved rehearsal in a new tab. To try a new mix here, return to Author review and choose the new rehearsal.</p>
      <ol>${prints.map(({board,id,title,number},i)=>{
        const label=['Opening','A · '+take.scene.left,'B · '+take.scene.right][i];
        const url='/studio/projects/'+p+'/content/storyboards/'+board+'/1/reel?print='+id+'#film';
        return `<li><bdi>${e(label)}</bdi><a href="${url}" target="_blank" rel="noopener"><span><bdi>${e(title)}</bdi> · Rehearsal ${number} ↗</span></a></li>`;
      }).join('')}</ol>
    </details>
  </div>`;
}
