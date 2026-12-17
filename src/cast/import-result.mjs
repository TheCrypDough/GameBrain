import { isDeepStrictEqual } from 'node:util';
import { StudioError } from '../studio-fields.mjs';

const invalid = () => new StudioError('Run the silent check again on the pinned Godot take.', 409);
const prefix = 'GameBrain comparison ';
const percent = (n, low, high) => Number.isInteger(n) && n >= low && n <= high;

// Use the saved 24 fps tracks as the baseline. Retain just the selected
// frame and the greatest difference. Never forward console output to agents.
export function measureImport({ version, output }, data) {
  if (typeof output !== 'string') throw invalid();
  const reports = output.split(/\r?\n/u).filter(line => line.startsWith(prefix));
  if (reports.length !== 1 || reports[0].length > 4600) throw invalid();
  let report;
  try { report = JSON.parse(reports[0].slice(prefix.length)); }
  catch { throw invalid(); }
  const summary = verifyImport({ version, report }, data);
  return { version, report, summary };
}

export function verifyImport({ version, report }, data) {
  if (data.sound || data.opening.length !== 96 || typeof version !== 'string' ||
      !/^4\.\d+(?:\.[A-Za-z0-9-]+){0,7}$/u.test(version) || version.length > 80) throw invalid();
  if (!Array.isArray(report) || report.length !== 2 || report[0] !== data.marks[data.start]?.frame ||
      !Array.isArray(report[1]) || report[1].length !== 96) throw invalid();
  const [mark, frames] = report;
  let largest = 0;
  let changed = 0;
  let peak = null;
  const sample = i => ({ frame:i+1, source:frames[i].slice(0, 2), resampled:frames[i].slice(2) });
  for (const [i, row] of frames.entries()) {
    if (!Array.isArray(row) || row.length !== 4 || !isDeepStrictEqual(row.slice(0, 2), [data.opening[i], data.width[i] ?? 100]) ||
        !percent(row[2], 0, 100) || !percent(row[3], 60, 115) || (!data.width.length && row[3] !== 100)) throw invalid();
    const distance = Math.max(Math.abs(row[0]-row[2]), Math.abs(row[1]-row[3]));
    if (distance) changed++;
    if (distance > largest) {
      largest = distance;
      peak = sample(i);
    }
  }
  return { version, changed, peak, shapes:Boolean(data.width.length), selected:sample(mark-1) };
}

export function importSummary({ version, changed, peak, selected, shapes }) {
  const pose = ([opening, width]) => opening + '% open' + (shapes ? ' and ' + width + '% wide' : '');
  const shape = ({ source, resampled }) => pose(source) + ' at 24 fps, ' + pose(resampled) + ' at 30 fps.';
  return 'Godot ' + version + ' matched all 96 frames at 24 fps. ' +
    (changed ? changed + ' changed at 30 fps.' : 'Both rates matched to the nearest percent.') +
    ' Frame ' + selected.frame + ' was ' + shape(selected) +
    (peak && peak.frame !== selected.frame ? ' Largest change at frame ' + peak.frame + ', ' + shape(peak) : '') +
    ' The check ran without sound.';
}

export function resultChoices({ changed, peak, selected }) {
  const mark = selected.frame;
  const where = peak?.frame ?? mark;
  const changedAtMark = selected.source.some((value, i) => value !== selected.resampled[i]);
  return {
    ...(changed > 0 && { before: 'At frame ' + where + ', switch between the 24 and 30 fps copies. Watch the mouth before changing the source.' }),
    ...(changedAtMark && { selected: 'Stay on the team’s frame ' + mark + '. Step back and forward to see how quickly the change passes.' }),
    ...(!changedAtMark && { steady: 'Frame ' + mark + ' matched at both rates. Compare its neighbors before drawing a conclusion from one pose.' }),
    ...(peak && peak.source[0] === 0 && peak.resampled[0] !== 0 && { closure: 'Check the gap at frame ' + where + '. The 24 fps copy closed here. Did the second copy lose the stop?' }),
    ...(!changed && { same: 'All 96 sampled mouth shapes matched at both rates. Check the sound start and replay timing separately.' })
  };
}

// Only compare independently verified reports. Keep host build drift
// separate from numeric drift, including on frames outside the two marks.
export function compareImports(original, current) {
  const before = original.report[1];
  const after = current.report[1];
  if (original.report[0] !== current.report[0] || before.length !== 96 || after.length !== 96) throw invalid();
  const differences = [];
  for (const [i, row] of after.entries()) {
    if (!isDeepStrictEqual(row, before[i])) differences.push(i + 1);
  }
  const frame = differences[0] ?? original.summary.peak?.frame ?? original.report[0];
  const neighborhood = [];
  for (let at = Math.max(1, frame - 1); at <= Math.min(96, frame + 1); at++) {
    neighborhood.push({ frame:at, source:after[at-1].slice(0,2),
      before:before[at-1].slice(2), after:after[at-1].slice(2) });
  }
  return { version:original.version, sameBuild:original.version === current.version,
    count:differences.length, first:differences[0] ?? null, frame, neighborhood };
}

export function repeatFinding({ sameBuild, first, count }) {
  const message = count === 0 ? 'At each rate, both runs agreed on all 96 frames.' :
    count === 1 ? 'The runs differ at frame ' + first + '.' :
      'The runs differ on ' + count + ' frames, starting at frame ' + first + '.';
  return (sameBuild ? '' : 'Different Godot builds. ') + message;
}
