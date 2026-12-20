import { pickupSettings } from './rescue-rules.mjs';
import { coordinates } from './rescue-rehearsal.mjs';

const select = (values, current, unit = '') => values.map(value =>
  `<option value="${value}"${current === value ? ' selected' : ''}>${value}${unit}</option>`).join('');

export const rescueOutcome = run => run.finished ? `${run.reached} safe in ${run.time} s` : `Stopped at crew ${run.missed}`;

function resultCard(run, before, i, e) {
  const comparison = before && before.take === run.take && before.steering === run.steering
    ? `<span class="rescue-before">Previous run · ${e(rescueOutcome(before))} · ${before.passes} missed passes</span>` : '';
  return `<div class="rescue-run" data-run="${i}">
      <span>${e(run.steering)}</span>
      <strong>${e(rescueOutcome(run))}</strong>
      ${comparison}
      <div>${run.passes} missed passes · ${run.fastEntries} fast entries</div>
      ${run.groundings !== undefined ? `<div>${run.groundings} grounding events</div>` : ''}
      ${!run.finished ? `<div>Closest approach to crew ${run.missed} was ${run.closest} m</div>` : ''}
      ${run.splits.length ? `<div class="rescue-splits">${run.splits.map((time, index) =>
        `<button type="button" data-at="${time}" aria-label="Replay ${e(run.steering)} pickup ${index + 1} at ${time} seconds">${index + 1} · ${time}s</button>`).join('')}</div>` : ''}
    </div>`;
}

function editor(rules, { path, fingerprint, draftLabel, configured }, e) {
  return `<form class="rescue-edit" action="${e(path)}" method="post">
    <input type="hidden" name="fingerprint" value="${e(fingerprint)}">
    <div class="rescue-settings">
      <div><h2>Set the route</h2>
        <p>Start at zero. Use negative values for west and south. Keep 20 m between crews and from the start.</p>
        <div class="row"><label>Crews<select aria-label="Crews" name="crews">${select([1, 2, 3, 4, 5, 6], rules.rafts.length)}</select></label>
          <button type="button" class="quiet" data-edit aria-pressed="false">Place on chart</button></div>
        <div class="rescue-points">${Array.from({ length: 6 }, (_, i) => {
          const point = rules.rafts[i] ?? { x: [0, 45, -23, -80, -35, 55][i], z: [-44, -82, -115, -80, -23, 40][i] };
          return `<div ${i >= rules.rafts.length ? 'hidden' : ''}>
            <strong>${i + 1}</strong>
            <label>East (m)<input type="number" name="east${i}" aria-label="Crew ${i + 1} east" min="-180" max="180" value="${point.x}" required></label>
            <label>North (m)<input type="number" name="north${i}" aria-label="Crew ${i + 1} north" min="-180" max="180" value="${-point.z}" required></label>
          </div>`;
        }).join('')}</div>
      </div>
      <div><h2>Tune the pickup</h2><p>Stay inside the radius at or below the chosen speed for the entire hold.</p>
        <div class="rescue-thresholds">
          <label>Radius<select aria-label="Radius" name="radius">${select(pickupSettings.pickupRadius, rules.pickupRadius, ' m')}</select></label>
          <label>Max speed<select aria-label="Max speed" name="speed">${select(pickupSettings.pickupSpeed, rules.pickupSpeed, ' m/s')}</select></label>
          <label>Hold<select aria-label="Hold" name="hold">${select(pickupSettings.alongsideSeconds, rules.alongsideSeconds, ' s')}</select></label>
        </div>
        <button class="action" name="operation" value="preview">Test changes</button>
        <p data-dirty role="status">Testing leaves this revision unchanged.</p>
        ${configured ? `<div class="rescue-save"><label>New revision name<input name="label" maxlength="80" value="${e(draftLabel)}" placeholder="e.g. Outer channel"></label>
          <button class="quiet" name="operation" value="save">Save new revision</button></div>` : ''}
      </div>
    </div>
  </form>`;
}

export function rescueReport(data, e) {
  const { runs, summary, path, label, previous, preview, parent, offline, fingerprint } = data;
  const base = path.slice(0, -'/rescue'.length);
  const { rules, results } = summary;
  const replay = { rules, tracks: runs.map(run => run.track), ...(data.chart && { chart: data.chart }) };
  const comparison = previous?.simulatorSha256 === summary.simulatorSha256 && previous?.rescueRuleSha256 === summary.rescueRuleSha256;
  const moved = comparison && previous.rules.rafts.flatMap((p, i) => {
    const point = rules.rafts[i];
    return point && (p.x !== point.x || p.z !== point.z) ? [`Crew ${i + 1} moved from ${coordinates(p)} to ${coordinates(point)}.`] : [];
  });
  return `<div class="flight-report rescue-report">
    ${offline ? '' : `<div class="row"><a href="${e(base)}/play">← Play saved revision</a>
      <a href="${e(base.split('/revisions/')[0])}/canvas?revision=${e(base.split('/revisions/')[1])}">Canvas</a>
      ${preview ? `<a href="${e(path)}">Discard preview</a>` : `<a href="${e(base)}/council">Review council</a>
      <a href="${e(path)}?format=html" download>Download replay</a>`}</div>`}
    <header><div><p class="kicker">GameBrain / ${preview ? 'Unsaved preview' : 'Rescue chart'}</p>
      <h1>${e(label)}</h1>
      <p>${rules.rafts.length} ${rules.rafts.length === 1 ? 'crew' : 'crews'} · ${rules.pickupRadius} m radius · ${rules.pickupSpeed} m/s · ${rules.alongsideSeconds} s hold</p></div>
      <div class="flight-count"><strong>${summary.finishes} / ${runs.length}</strong>simulated finishes</div>
    </header>
    ${previous ? `<p class="flight-history">${comparison
      ? `Previously ${previous.finishes} of ${previous.results.length} runs finished with ${previous.rules.rafts.length} crews, a ${previous.rules.pickupRadius} m radius, ${previous.rules.pickupSpeed} m/s and a ${previous.rules.alongsideSeconds} s hold.`
      : 'The previous run used different simulation rules.'}
      ${moved ? e(moved.join(' ')) : ''}
      ${!offline && parent ? `<a href="${e(base.slice(0, base.lastIndexOf('/')))}/${e(parent.revisionId)}/rescue">Open previous chart</a>` : ''}</p>` : ''}
    <section class="flight-stage" aria-label="Rescue replay" data-rescue="${e(JSON.stringify(replay))}">
      <div class="flight-plot">
        <div class="row"><h2 data-heading>${data.chart ? 'Coastal rescue' : 'Open water'}</h2>
          ${runs.length === 4 ? '<select aria-label="Replay weather"><option value="0">Main weather</option><option value="2">Alternate weather</option></select>' : '<span>Main weather</span>'}</div>
        <div class="row rescue-place" hidden><label>Move<select aria-label="Select raft"></select></label><button type="button" class="quiet" data-done>Done</button></div>
        <canvas aria-label="North-up chart of the launch, ${data.chart ? 'moored' : 'drifting'} crews and simulated boat tracks"></canvas>
        ${data.chart ? '<p>Place crews in blue water. Teal marks shallows and tight channels. Brown marks land and the map edge. Crews stay moored. Match their speed over the ground.</p>' : ''}
        <div class="flight-time">
          <button type="button" class="action">Replay</button>
          <input aria-label="Replay time in seconds" type="range" min="0" step=".01" max="1" value="0">
          <output></output></div>
        <p data-live></p>
      </div>
      <div class="flight-scores"><h2 data-scores>Pickup times</h2>
        ${results.map((run, i) => resultCard(run, comparison && previous.results[i], i, e)).join('')}
        <p>A fast entry exceeds the pickup speed. A missed pass leaves the circle without a rescue.</p>
        ${data.chart ? '<p>Both pilots steer directly toward the next crew. They check the saved depth grid. Try the route in the game to check terrain, buildings and turns around islands.</p>' : ''}
      </div>
    </section>
    <div class="rescue-advice"><strong>${e(summary.focus)}</strong> ${e(summary.advice)}
      ${!offline && !preview ? `<form method="post" action="${e(path)}">
        <input type="hidden" name="fingerprint" value="${e(fingerprint)}">
        ${summary.move ? `<button class="action" type="submit" name="operation" value="approach">Preview crew ${summary.move.crew} move</button>` : ''}
        <button class="quiet" type="submit" name="operation" value="compare">Test ${summary.radius} m radius</button>
      </form>` : ''}</div>
    ${offline ? '' : editor(rules, data, e)}
    <footer>${e(summary.method)} These runs measure the game rules. Ask players to check the controls and difficulty.
      <details><summary>Test fingerprints (SHA-256)</summary><p>${preview ? 'Source browser manifest' : 'Browser manifest'} · <code>${e(fingerprint)}</code></p>
      <p>Player rules · <code>${e(summary.rescueRuleSha256)}</code></p><p>Simulator · <code>${e(summary.simulatorSha256)}</code></p></details>
    </footer></div>`;
}
