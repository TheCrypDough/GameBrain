import {shots} from './plan.mjs';

export function moviePanel({base,take:t,project,movie,canPrint},e) {
  const path=base+'/'+t.id;
  const root='/studio/projects/'+project.id;
  const proof=`<input type="hidden" name="digest" value="${t.digest}">`;
  if(!movie&&!canPrint)return `<section class="ll-engine" id="film"><h3>Movie file</h3>
    <p>Watch the film above. To save an MP4, enable local film rendering with Chromium and FFmpeg. In the tour, use media mode.</p></section>`;
  if(!movie)return `<section class="ll-engine" id="film"><h3>Keep the film</h3>
    <p>Four shots · 12 seconds · 720p · 24 fps. The final scene uses full detail and the original score, even if you preview in Blockout or mute the player.</p>
    <form method="post" action="${path}/render" data-print-film>
      ${proof}
      <label class="ll-box"><input type="checkbox" name="confirm" value="yes" required>Render version ${t.version} on the Studio computer and pin the MP4 to this project.</label>
      <button class="action">Render street film</button>
      <div hidden data-film-progress><progress value="0" max="288" aria-label="Frames rendered"></progress>
        <p role="status">Opening the cameras. Keep this page open.</p></div>
    </form></section>`;
  const file='/studio/library/assets/'+movie.asset_id+'/versions/'+movie.id;
  return `<section class="ll-engine" id="film" data-film-output>
    <h3>Movie · v${t.version}</h3>
    <p>Four shots · 12 seconds · 24 fps</p>
    <video controls playsinline preload="metadata" src="${file}/preview" aria-label="Rendered street film"></video>
    <div class="ll-film-shots">
      ${shots.map((s,i)=>`<button type="button" class="quiet" disabled data-film-frame="${s.start}">
        <b>0${i+1}</b> ${s.name}<small>F${s.start}–${s.end-1}</small></button>`).join('')}
    </div>
    <p><a href="${file}/download">Download MP4</a> ·
      <a href="/studio/library/assets/${movie.asset_id}#version-${movie.id}">${movie.pinned?'View in Library':'Pin again in Library'}</a></p>
    ${movie.pinned?`<p><a href="${root}/content/recordings?source=${movie.id}">Edit recording</a></p>`:''}
    ${movie.board?`<p><a href="${root}/content/storyboards/${movie.board}/${movie.boardVersion}">Open storyboard with footage</a></p>`:
      movie.pinned?`<form action="${path}/place" method="post" data-place-film>
        ${proof}<input type="hidden" name="source" value="${movie.id}">
        <p>Make a new board with camera directions on v1 and footage from this movie on v2.</p>
        <button class="action">Place shots on storyboard</button></form>`:''}
    <details><summary>Render details</summary><p>Verified H.264 and AAC · 1280 × 720 · 48 kHz · ${(movie.size/1048576).toFixed(2)} MiB</p>
      <p>${e(movie.report.runtime)} · ${(movie.report.elapsed/1000).toFixed(1)} s · ${e(movie.sha256.slice(0,12))}</p>
    </details>
  </section>`;
}
