import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { iconChecks } from './icon-crew.mjs';
import { iconDesign, iconLabel, iconSizes, iconStyles, palettes, renderIcon, symbols } from './icon-workshop.mjs';
import { e, layout, projectPath } from './studio-pages.mjs';
import { StudioError } from './studio-fields.mjs';

export const iconStyle = await readFile(new URL('./icon-workshop.css', import.meta.url), 'utf8') + '\n' +
  Object.entries(palettes).map(([id, colors]) => `.icon-color-${id}::before {background:${colors[2]};}`).join('\n');

const field = (name, value) => `<input type="hidden" name="${name}" value="${e(value)}">`;
const sizes = (list, active) => list.map(size =>
  `<option value="${size}"${size === active ? ' selected' : ''}>${size} px</option>`).join('');
const key = design => new URLSearchParams(design).toString().replaceAll('&', '&amp;');
const image = (path, design, size, label = '') => `<img width="${size}" height="${size}" alt="${e(label)}"
  src="${path}/image?${key(design)}&amp;size=${size}">`;
const iconFields = (design, fingerprint) => Object.entries(design).map(([k, v]) => field(k, v)).join('') + field('fingerprint', fingerprint);

function crewPanel(base, path, discussion, take, scope) {
  if (!discussion) return '';
  const { id, brief, replies, options, recommendation, size, failed } = discussion;
  const optionsList = Object.entries(options).map(([letter, { design, measurement }], i) => `<li>
    <a class="icon-choice" href="${path}?mission=${e(id)}&amp;take=${letter}" ${take === letter ? 'aria-current="true"' : ''}>
      ${image(path, design, 48)}
      <span><strong>${letter} · ${e(replies[i].name)}</strong><br>${e(iconLabel(design))}<br>
      <span class="muted">${measurement.edge} px clear margin at ${size} px</span></span>
    </a></li>`).join('');
  return `<section class="icon-team">
    <h2>From the crew</h2>
    ${recommendation ? `<p><strong>Art &amp; Assets Lead · Try ${e(recommendation.pick)}</strong><br>${e(iconChecks[recommendation.check])}</p>` : ''}
    ${optionsList ? `<ul class="icon-pair">${optionsList}</ul>` : ''}
    ${recommendation ? '' : `<p>${failed ? 'The crew stopped. Check the latest handoff.' : discussion.state === 'draft' && scope?.mode === 'mission'
        ? 'Review the mission to start the crew.' : 'Open the mission to follow the handoffs.'}</p>`}
    <details><summary>Brief and handoffs</summary><p dir="auto">${e(brief)}</p>
      ${replies.map(r => `<p><strong>${e(r.name)}</strong><br>${e(r.answer)}</p>`).join('')}
    </details><a class="icon-original" href="${base}/missions/${e(id)}">Open icon mission</a>
  </section>`;
}

const iconGoals = {
  bell: 'Open notifications', case: 'Open inventory', pin: 'Mark a location', speech: 'Start a conversation',
  ticket: 'Show a ticket', compass: 'Find north', camera: 'Take a photo', reel: 'Open movies',
  play: 'Resume playback', controller: 'Change game controls', cloud: 'Open weather', star: 'Save a favorite'
};

function recognitionTest(path, design, size) {
  return `<dialog class="icon-test" aria-labelledby="icon-prompt" data-size="${size}" data-target="${design.symbol}"
    data-url="${path}/image?${key(design)}" data-goals="${e(JSON.stringify(iconGoals))}">
    <div class="icon-test-heading"><h2 id="icon-prompt">${e(iconGoals[design.symbol])}</h2>
      <button class="quiet" type="button" data-icon-done>Close</button></div>
    <p>Pick the symbol you would use. Each picture is ${size} px across.</p>
    <div class="icon-test-grid icon-dark" data-icon-grid></div>
    <button type="button" class="quiet" data-surface>Switch to light</button>
    <p role="status" data-icon-result></p>
    <div class="icon-test-heading" data-icon-next hidden>
      <button type="button" class="quiet" data-repeat>Try again</button>
      <button type="button" class="action" data-note>Add to brief</button>
    </div>
  </dialog>`;
}

export function iconPage(project, { query, discussion, history, scope, canSave }) {
  const base = projectPath(project.id);
  const path = base + '/art-direction/icons';
  const custom = query.has('symbol');
  const take = custom ? null : query.get('take') ?? (discussion?.recommendation?.pick || (discussion?.options.A ? 'A' : null));
  if (take && (!['A', 'B'].includes(take) || !discussion?.options[take])) throw new StudioError('Choose a completed icon proposal.', 409);
  const design = custom ? iconDesign(Object.fromEntries(query)) : take ? discussion.options[take].design
    : { symbol: 'case', palette: 'brass', style: 'detail' };
  const { symbol, palette, style } = design;
  const size = discussion?.size ?? 24;
  const stamp = renderIcon(design, 64).pixelHash;
  const { measurement } = renderIcon(design, size);
  const edit = target => path + '?' + key({ ...design, ...target, ...(discussion && { mission: discussion.id }) });
  const sample = (color, label) => `<div class="icon-sample ${color}">
    ${image(path, design, size === 64 ? 64 : 128, label + ' · ' + iconLabel(design))}
    <div class="icon-line">${[16, 24, 32, 48].map(n => `<span>${image(path, design, n)}${n}</span>`).join('')}</div>
    <span>${label}</span></div>`;
  const grid = Object.entries(symbols).map(([id, name]) => `<a href="${edit({ symbol: id })}"
    ${symbol === id ? 'aria-current="true"' : ''}>${image(path, { ...design, symbol: id }, 32)}${name}</a>`).join('');
  const paletteList = Object.entries(palettes).map(([id, [name]]) => `<a class="icon-color-${id}" href="${edit({ palette: id })}"
    ${palette === id ? 'aria-current="true"' : ''}>${name}</a>`).join('');
  const stylesList = Object.entries(iconStyles).map(([id, name]) => `<a href="${edit({ style: id })}"
    ${style === id ? 'aria-current="true"' : ''}>${name}</a>`).join('');
  const brief = `<section class="icon-brief">
          <h2>${discussion ? 'Try another brief' : 'Give the crew a brief'}</h2>
          ${scope ? `<form method="post" action="${path}">
            ${field('scopeId', scope.id)}${field('requestId', randomUUID())}
            <label>What should this icon tell people?
              <textarea required maxlength="400" name="goal" rows="3" dir="auto" placeholder="Mark the suitcase players can open in a dim station.">${e(discussion?.brief ?? '')}</textarea>
            </label>
            <div class="icon-form-line"><label>Test at<select name="size">${sizes(iconSizes.filter(n => n <= 64), size)}</select></label>
              <button class="action" name="intent" value="ask">${scope.mode === 'yolo' ? 'Ask the crew now' : 'Draft icon mission'}</button></div>
          </form>` : `<p><a href="${base}/missions?agents=1#scope">Connect local specialists and allow Plan</a> for two proposals. You can design and export here now.</p>`}
          <p class="muted">The Icon Artist chooses from the symbols below. The Menu and HUD Specialist changes one thing. The Art &amp; Assets Lead recommends a test. They use your brief and pixel counts.</p>
        </section>`;
  return layout('Icon workshop', `<div class="icon-workshop">
    <div class="stage-heading"><a class="back" href="${base}/art-direction">← Art Direction</a>
      <h1>Icon workshop</h1><p>${e(project.title)} · Transparent PNG</p></div>
    <div class="icon-layout">
      <section class="icon-current">
        <h2 tabindex="-1">${take ? take + ' · ' : ''}${e(iconLabel(design))}</h2>
        <div class="icon-duo">${sample('icon-dark', 'Dark surface')}${sample('icon-light', 'Light surface')}</div>
        <div class="icon-test-bar">
          <button class="quiet" type="button" data-icon-start hidden>Try at ${size} px</button>
          <details class="icon-facts"><summary>${measurement.edge} px clear margin at ${size} px</summary>
            <p>${measurement.transparent} fully transparent pixels · ${measurement.partial} partly transparent · ${measurement.opaque} solid. The light and dark surfaces stay out of the PNG.</p>
          </details>
        </div>
        ${recognitionTest(path, design, size)}
      </section>
      ${discussion ? crewPanel(base, path, discussion, take, scope) : brief}
        <section class="icon-save" aria-label="Save and download">
          <form method="get" action="${path}/image">${iconFields(design, stamp)}
            <label>PNG size<select name="size">${sizes(iconSizes, 64)}</select></label>
            <button class="action" name="download" value="1">Download PNG</button>
            ${canSave ? `<button class="quiet" formmethod="post" formaction="${path}" name="intent" value="pin">Pin to Library</button>` : ''}
          </form>
          <form method="post" action="${path}">${iconFields(design, stamp)}
            <button class="quiet" name="intent" value="kit">Download all 12 symbols</button>
            <span class="muted">ZIP · 8 sizes per symbol in ${e(palettes[palette][0])} · ${e(iconStyles[style])}</span>
          </form>
        </section>
      <div class="icon-work">
        ${discussion ? brief : ''}
        <section class="icon-custom"><h2>Make your own version</h2>
          <h3>Palette</h3><div class="icon-options icon-palettes">${paletteList}</div>
          <h3>Style</h3><div class="icon-options">${stylesList}</div>
          <h3>Symbol</h3><div class="icon-options icon-symbols">${grid}</div>
        </section>
        ${history.length ? `<details><summary>Recent briefs</summary><ul>${history.map(row =>
          `<li><a href="${path}?mission=${e(row.id)}" dir="auto">${e(row.goal)}</a></li>`).join('')}</ul></details>` : ''}
      </div>
    </div>
    <script src="/icon-workshop.js" defer></script>
  </div>`, 'studio');
}
