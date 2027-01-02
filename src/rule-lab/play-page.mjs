import {invitePanel} from './review-page.mjs';
import {editions} from './play.mjs';

export function controls(game,e){
  const [title,tag,kind]=editions[game.key];
  return `<div class="rp" data-gb-play="${e(JSON.stringify(game))}">
    <div class="rp-bar"><span>${kind}</span><span>${tag}</span></div>
    <div class="rp-title"><h1>${title}</h1>
      <div><span data-rp="clock" hidden></span><strong data-rp="measure"></strong></div></div>
    <div class="rp-frame" data-rp="frame"></div>
    <div data-rp="live" aria-live="polite" aria-atomic="true">
      <h2 data-rp="heading">Starting…</h2>
      <p data-rp="line"></p><p data-rp="read"></p>
    </div>
    <div class="rp-keys" data-rp="actions"></div>
    <div class="rp-foot">
      <button type="button" data-rp="undo" disabled>↶ Undo</button>
      <button type="button" data-rp="reset">Start over</button>
      <button type="button" data-rp="help" aria-expanded="false" aria-controls="rp-tip">Hint</button>
    </div>
    <div data-rp="tip" id="rp-tip" hidden></div>
    <details>
      <summary data-rp="trace">Move history</summary>
      <ol data-rp="steps"></ol>
    </details>
    <noscript>This challenge needs JavaScript. Open the file in a modern browser.</noscript>
  </div>`;
}

export function playRules(view,base,e){
  const {game,revision,id,version,canBuild}=view;
  const assignment=base+'/workspace/'+id;
  return `<article class="rp-page">
    <nav>${view.back?`<a href="${e(view.back.link)}#piece-work">← Production plan v${view.back.version}</a>`:''}
      <a href="${assignment}">← Assignment ${version}</a><a href="${assignment}/rules">Change rules</a></nav>
    ${controls(game,e)}
    ${invitePanel(view,base,e)}
    <section class="rp-deliver">
      <h2>Keep this version</h2>
      <p>The game uses the rules you saved.${game.key==='runmap'?' Both reward names are included.':''}
        Your brief, earlier attempts and crew messages stay out.</p>
      <a href="${assignment}/rules.html" download>Download offline game ↓</a>
      <p><a href="${assignment}/rules.zip" download>Download Godot project ↓</a><br>
        Extract the ZIP. Open godot/project.godot in Godot 4 and press F5.
        Includes the original browser game for comparison. To include scenes, download from the saved film version instead.</p>
      ${view.film==='ready'?`<p><a href="${base}/revisions/${revision}/cinematics">Add a film scene →</a><br>
        Pick a game action and a Library clip. The scene and your return to play go into a new version.</p>`:
        view.film==='earlier'?'<p>This build predates playable scenes. Keep a new assignment and build it to add a film.</p>':
        view.film==='unavailable'?'<p>Could not check the saved game for scene cues. Review its files on Canvas.</p>':''}
      ${revision?`<p><a href="${base}/canvas?revision=${revision}">Play on Canvas</a>
        · <a href="${base}/revisions/${revision}/play#desktop-game">Build a desktop game</a>
        · <a href="${base}/revisions/${revision}/play#web-game">Build for the Web with Godot</a>
        · <a href="${base}#revision-${revision}">Review release</a></p>`:canBuild?
        `<form method="post" action="${assignment}/rules-build">
          <label>Private revision name<input required name="label" autocomplete="off" maxlength="80" placeholder="Name this build"></label>
          <button>Build for Canvas</button>
        </form><p>Builds stay private until you publish.</p>`:''}
    </section>
    <script type="module" src="/rule-lab/boot.mjs"></script>
  </article>`;
}
