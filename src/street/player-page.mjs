import { shots } from './plan.mjs';

export function playerPage(offline=false) {
  const tools=[['street','Street'],['overview','Aerial'],['tower','Beacon'],['map','Map']];
  const modes=tools.map(([key,label])=>`<button type="button" data-view="${key}">${label}</button>`).join('');
  return `<section class="ll-player" data-lane>
    <div class="ll-bar">
      <div class="ll-views" aria-label="Camera">${modes}</div>
      <button type="button" data-sound aria-pressed="false">Sound off</button>
    </div>
    <div class="ll-frame" data-viewport tabindex="0" aria-label="Street preview">
      <canvas data-world aria-label="3D view of the market and lighthouse"></canvas>
      <canvas data-plan hidden aria-label="Road, buildings, three stars and beacon"></canvas>
      <div data-hud hidden aria-label="Walking progress"><b data-count></b><span data-hint></span></div>
      <div data-curtain hidden><h2>Light across the bay</h2>
        <p>Three stars in the lantern room. The boats can see the way home.</p>
        <button type="button" data-again>Walk again</button></div>
    </div>
    <div class="ll-drive" hidden data-drive>
      <button type="button" data-walk="left" aria-label="Step left">←</button>
      <button type="button" data-walk="up" aria-label="Walk forward">↑</button>
      <button type="button" data-walk="down" aria-label="Walk back">↓</button>
      <button type="button" data-walk="right" aria-label="Step right">→</button>
      <button type="button" data-reset>Reset</button>
    </div>
    <div class="ll-strip" hidden data-strip>
      <div class="ll-slider"><input aria-label="Film frame" type="range" min="0" max="287" value="0" data-frame>
        <output data-which>1 / 288</output></div>
      <div class="ll-chapters">${shots.map((shot,i)=>`<button type="button" data-jump="${shot.start}">
        <b>${String(i+1).padStart(2,'0')}</b> ${shot.name}</button>`).join('')}</div>
    </div>
    <div class="ll-bar ll-main">
      <button class="ll-primary" type="button" data-view="walk">Walk the street</button>
      <button type="button" data-view="film">Watch 12 s</button>
      <button type="button" data-turn hidden>North up</button>
      <button type="button" data-use-plan hidden>Use map</button>
    </div>
    <p role="status" class="ll-note" data-status>Opening the street…</p>
    <details class="ll-options">
      <summary>Picture and performance</summary>
      <div class="ll-checks">
        <label><input type="checkbox" data-block> Blockout</label>
        <label><input type="checkbox" data-small> Lighter scene</label>
        <button type="button" data-still>Save this frame</button>
      </div>
      <p data-stats></p>
      <p>Blockout shows the massing and the playing surface. Lighter scene reduces resolution, turns off shadows and shortens the detail range.</p>
    </details>
    ${offline?'<p class="ll-credit">An original GameBrain street · Works offline</p>':''}
  </section>`;
}
