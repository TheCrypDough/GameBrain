import {crewPanel} from '../figure/crew-page.mjs';
import {options} from './track.mjs';
import {choices} from './rules.mjs';

function resident(id){
  return `<article data-life-person="${id}">
    <div class="lf-name"><span aria-hidden="true">${id}</span><strong data-life-name dir="auto"></strong><span data-life-job></span></div>
    <div class="lf-needs">
      <div><span data-life-food></span><meter data-life-bar="food" min="0" max="6" low="2" high="4" optimum="6" aria-label="Food"></meter></div>
      <div><span data-life-energy></span><meter data-life-bar="energy" min="0" max="6" low="2" high="4" optimum="6" aria-label="Energy"></meter></div>
    </div>
    <label><span class="sr-only">Direct resident ${id}</span>
      <select data-life-action>${choices.map(v=>`<option>${v}</option>`).join('')}</select>
    </label>
    <p data-life-why></p>
  </article>`;
}

export function householdPage({crew,saved},base,e,portable,files){
  const control=key=>{
    const [label,list]=options[key];
    return `<label>${e(label)}<select data-life-key="${key}">${list.map(v=>`<option>${e(v)}</option>`).join('')}</select></label>`;
  };
  return `<div class="lf">
    <div class="lf-layout">
      <section class="lf-stage" aria-label="Day in the household">
        <div class="lf-time">
          <strong data-life-hour></strong>
          <span data-life-stock></span>
          <span data-life-trust></span>
          <span data-life-items></span>
        </div>
        <progress data-life-time aria-label="Hours elapsed" max="12" value="0"></progress>
        <canvas width="960" height="575" data-ac-canvas tabindex="0" aria-label="3D home. The action panel also describes each position and activity."></canvas>
        <div class="lf-view">
          <span data-life-place></span>
          <label><span class="sr-only">Camera</span>
            <select data-life-view>
              <option value="wide">Whole home</option><option value="over">Overhead</option>
              <option value="a">Follow A</option><option value="b">Follow B</option>
            </select>
          </label>
        </div>
        <p data-life-graphics role="status" hidden></p>
      </section>
      <section class="lf-directions" aria-label="Daily routines">
        <div class="lf-next">
          <strong data-life-meet></strong><span data-life-closed></span>
        </div>
        <div class="lf-cast">${resident('A')}${resident('B')}</div>
        <div class="lv-row lf-steps">
          <button data-life-step class="ac-main">Next hour →</button>
          <button data-life-run>Run day</button>
          <button data-life-back>Undo hour</button>
          <button data-life-again>Redo</button>
        </div>
        <div data-life-news role="status" aria-atomic="true"></div>
        <div class="lf-goals" data-life-goals></div>
      </section>
    </div>
    <div class="lf-lower">
      <section>
        <h2>Daybook</h2>
        <div class="lv-row">
          <button data-life-rewind></button>
          <button data-life-save>Save progress ↓</button>
          <button data-life-open>Load progress</button>
          <input type="file" accept=".json,application/json" data-life-save-file hidden>
          <button data-life-reset>Start over</button>
        </div>
        <p class="ac-hint">Each hour ends with a new decision. Undo or rewind to try another choice. Save progress to a file before leaving. You can reopen it with the same household rules.</p>
        <p role="status" data-life-note></p>
        <ol class="lf-log" data-life-log></ol>
      </section>
      <div>
        <details>
          <summary>How to play</summary>
          <p>Finish the order by 20:00. Keep energy and food above zero, meet in person and finish with three or more trust points. Come back to an earlier hour if you need to.</p>
          <p>Choose Auto to see how each person decides. A direction lasts one hour. For a meeting, choose Meet for both or let them keep the appointment. If one misses it, their reactions can change the next hour.</p>
          <p>One person can use each workstation at a time. A second request falls back to another task. Grow adds two supplies. Make spends one. Cook and Rest restore food and energy. Talk can help repair trust.</p>
        </details>
        ${portable?'':`<details data-life-rules open>
          <summary>Edit household</summary>
          <p class="ac-hint">Changing a rule replays the choices so far. Save the level to keep the rules. The game and play saves include both character names.</p>
          <div class="ac-fields">
            <label>Resident A<input data-life-key="nameA" maxlength="22" dir="auto"></label>
            <label>Resident B<input data-life-key="nameB" maxlength="22" dir="auto"></label>
            ${['first','second','moodA','moodB','home','hour','priority','retry','outage','interval','supply','goal'].map(control).join('')}
          </div>
          <div class="lv-row">
            <button data-lv-export>Export rules ↓</button>
            <button data-lv-import>Import rules</button>
            <input type="file" accept=".json,application/json" data-lv-file hidden>
          </div>
        </details>
        ${crewPanel(crew,saved,base,e,{object:'household',back:'See home'})}
        ${crew&&!crew.runs.length?`<a href="${base}/workspace/${crew.id}#team-work">Check the crew’s proposals →</a>`:''}`}
      </div>
    </div>
    ${files}
  </div>`;
}
