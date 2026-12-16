import { isDeepStrictEqual } from 'node:util';
import { iconDesign, iconLabel, iconStyles, palettes, renderIcon, symbols } from './icon-workshop.mjs';

export const iconCrew = [
  ['Icon Artist', 'Choose a symbol, palette and level of detail for the brief.'],
  ['Menu and HUD Specialist', 'Check the artist’s measured silhouette. Choose one change to try at the requested size.'],
  ['Art & Assets Lead', 'Compare both proposals. Recommend a version and a practical test for the creator.']
];

export const iconChecks = {
  meaning: 'Cover the label. Which action would you expect this symbol to trigger?',
  edges: 'Switch from the light surface to the dark one. Does the outline still describe the same shape?',
  detail: 'Compare the small icon with the large preview. Which detail disappears first?',
  hierarchy: 'Place this beside a less important action. Which one would you notice first?'
};

function proof(design, size) {
  const { measurement, pixelHash } = renderIcon(design, size);
  return { design, measurement, pixelHash };
}

function alternatives({ symbol, palette, style }) {
  return {
    detail: { symbol, palette, style: style === 'bold' ? 'detail' : 'bold' },
    ...Object.fromEntries(Object.keys(palettes).filter(id => id !== palette).map(id => [id, { symbol, palette: id, style }]))
  };
}

// Model turns propose recipes. Only Studio can produce pixels or report
// measurements. Re-check each handoff before using it in the next turn.
export function checkedIconOptions(steps, size) {
  const options = {};
  for (const [i, step] of steps.entries()) {
    if (!step || i >= 3) throw new Error('Missing icon handoff.');
    if (i === 2) {
      if (!['A', 'B'].includes(step.pick) || typeof step.check !== 'string' || !Object.hasOwn(iconChecks, step.check) ||
          Object.keys(step).length !== 2) throw new Error('Choose one of the two icon proposals.');
      continue;
    }
    const design = iconDesign(step.design);
    const checked = proof(design, size);
    if (!isDeepStrictEqual(checked, step) || (i === 1 && !Object.values(alternatives(options.A.design))
      .some(other => isDeepStrictEqual(other, design)))) throw new Error('Reopen the original icon mission.');
    options[i === 0 ? 'A' : 'B'] = checked;
  }
  return options;
}

export function iconAdvice(role, comparison) {
  const { size, options } = comparison;
  const artist = role === 'icon-artist';
  const designer = role === 'menu-and-hud-specialist';
  const lead = role === 'art-assets-lead';
  if ((!artist && !designer && !lead) || (designer && !options?.A) || (lead && !options?.B)) throw new Error('Await the icon handoffs.');
  const changes = designer ? alternatives(options.A.design) : {};
  const choices = artist ? { symbol: Object.keys(symbols), palette: Object.keys(palettes), style: Object.keys(iconStyles) }
    : designer ? { change: Object.keys(changes) } : { pick: ['A', 'B'], check: Object.keys(iconChecks) };
  const properties = Object.fromEntries(Object.entries(choices).map(([key, values]) => [key, { type: 'string', enum: values }]));
  const format = { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
  const paletteGuide = 'brass is amber, tide cyan, coral red, fern green, iris violet and chalk ivory.';
  const guidance = 'Use the creator brief and the supplied pixel counts only. You cannot see the icon. ' +
    'The edge value counts fully clear rows or columns at the tightest side. Highlights count pixels where the accent covers at least half. ' +
    (artist ? 'Pick one listed design. Use case for a suitcase, speech for dialogue or pin for a location. ' + paletteGuide
      : designer ? 'Change the level of detail or try a different palette. ' + paletteGuide + ' Options ' + JSON.stringify(changes)
        : 'Select A or B and one test for the creator. Tests ' + JSON.stringify(iconChecks));
  return { format, guidance, read(raw) {
    const value = JSON.parse(raw);
    if (!value || Object.keys(value).length !== format.required.length ||
        !format.required.every(key => choices[key].includes(value[key]))) throw new Error('Choose a listed icon option.');
    if (lead) return { status: 'completed', answer: `Try ${value.pick} at ${size} px. ${iconChecks[value.check]}`,
      data: { iconProposal: value } };
    const proposal = proof(artist ? iconDesign(value) : changes[value.change], size);
    const { edge } = proposal.measurement;
    const label = iconLabel(proposal.design);
    const answer = artist ? `A · ${label}. At ${size} px the narrowest clear margin is ${edge} px.`
      : `B · ${label}. I kept the symbol and changed only the ${value.change === 'detail' ? 'level of detail' : 'palette'}.`;
    return { status: 'completed', answer, data: { iconProposal: proposal } };
  } };
}
