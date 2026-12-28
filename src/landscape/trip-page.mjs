export function tripPanel(escape,data=null){
  const portable=data!==null;
  const tag=portable?'main':'dialog';
  const attr=portable?' data-trip-data="'+escape(JSON.stringify(data))+'"':'';
  return `<${tag} class="ls-trip" data-trip${attr} aria-label="Explore landscape">
    <div class="tr-body">
      <div class="tr-line">
        <h2>Field trip</h2>
        <button type="button" data-tr-reset>Restart</button>
        <button type="button" data-tr-time>Pause</button>
        ${portable?'':'<button type="button" data-tr-exit>Back to editor</button>'}
      </div>
      <div class="tr-window">
        <canvas width="960" height="540" data-tr-screen tabindex="0" aria-label="First person view. Drag to look around." aria-describedby="tr-controls"></canvas>
        <canvas width="240" height="240" data-tr-map aria-label="Map with north up and next stop marked"></canvas>
        <div class="tr-card"><strong data-tr-goal></strong><br><span data-tr-range></span></div>
        <div class="tr-cross" aria-hidden="true"></div>
      </div>
      <div class="tr-dock">
        <div class="tr-move" role="group" aria-label="Hold to move">
          <button type="button" data-tr-go="forward" aria-label="Move forward">↑</button>
          <button type="button" data-tr-go="left" aria-label="Step left">←</button>
          <button type="button" data-tr-go="back" aria-label="Move backward">↓</button>
          <button type="button" data-tr-go="right" aria-label="Step right">→</button>
        </div>
        <div class="tr-tools">
          <div class="tr-line">
            <button type="button" data-tr-face>Face stop</button>
            <button type="button" data-tr-flight>Fly</button>
            <button type="button" data-tr-speed aria-pressed="false">Fast</button>
            <button type="button" data-tr-go="up" aria-label="Fly higher" hidden>Rise</button>
            <button type="button" data-tr-go="down" aria-label="Fly lower" hidden>Lower</button>
          </div>
          <div class="tr-line">
            <button type="button" data-tr-map-toggle aria-pressed="true">Map</button>
            <button type="button" data-tr-lens aria-label="Change lens">24 mm</button>
            <button type="button" data-tr-photo>Photo</button>
          </div>
        </div>
      </div>
      <div class="tr-log"><span data-tr-state></span> <span data-tr-note role="status"></span></div>
      <details class="tr-help"><summary>How to explore</summary>
        <p id="tr-controls">Reach the three gold stops or roam freely. Hold the direction buttons or use W A S D. Drag the view or use the arrow keys to look. Fly with F and change height with E and Q. Hold Shift for speed. Press P to pause. A movement control resumes travel.</p>
        <p>Swimming starts in deep water. The current can carry you. Fly over steep cliffs and land on clear ground. The map faces north. The blue dot is you, with a line showing where you face.</p>
        <p>Photo saves the camera image without the controls. Weather starts at your selected time and holds its final conditions after 16 seconds. Restart returns to the start of this trip.</p>
      </details>
    </div>
  </${tag}>`;
}
