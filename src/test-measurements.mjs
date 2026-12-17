// Explicit numeric observations from an approved local test. A diagnostic
// name cannot carry paths or free text. Leave ambiguous readings out rather
// than selecting a convenient value from repeated or malformed output.
const reading = /^GAMEBRAIN_METRIC ([a-z][a-z0-9_]{0,35}) (-?(?:0|[1-9]\d{0,8})(?:\.\d{1,6})?) (count|ms|fps|frames|px|percent)$/u;
export function testMeasurements(outputs) {
  const seen = new Map();
  for (const output of outputs) {
    for (const line of output.split(/\r?\n/u)) {
      if (!line.startsWith('GAMEBRAIN_METRIC ')) continue;
      const match = reading.exec(line);
      if (!match) return [];
      const [, name, number, unit] = match;
      const value = Number(number);
      if (seen.has(name) || seen.size >= 8 ||
          (['count', 'frames'].includes(unit) && !Number.isInteger(value)) ||
          (unit !== 'px' && value < 0) || (unit === 'percent' && value > 100)) return [];
      seen.set(name, { name, value, unit });
    }
  }
  return [...seen.values()];
}

export function measuredValues(values) {
  if (!Array.isArray(values) || values.length > 8) return [];
  return testMeasurements(values.map(value =>
    'GAMEBRAIN_METRIC ' + value?.name + ' ' + value?.value + ' ' + value?.unit));
}

// For one test and one unit, compare each named condition to its control.
// The creator decides which direction is desirable for this measurement.
export function readingGroups(readings) {
  const sets = new Map();
  for (const reading of measuredValues(readings)) {
    const match = /^([a-z][a-z0-9]*(?:_[a-z0-9]+)*)__([a-z][a-z0-9]*(?:_[a-z0-9]+)*)$/u.exec(reading.name);
    if (!match) continue;
    const [, metric, variant] = match;
    if (!sets.has(metric)) sets.set(metric, []);
    sets.get(metric).push({ ...reading, variant });
  }
  return [...sets].flatMap(([metric, items]) => {
    const baseline = items.find(item => item.variant === 'control');
    if (!baseline || items.length < 2 || items.some(item => item.unit !== baseline.unit)) return [];
    const variants = items.filter(item => item !== baseline).map(item => ({ ...item,
      difference: Number((item.value - baseline.value).toFixed(6)) }));
    return [{ metric, baseline, variants }];
  });
}

export const readingName = name => name.replaceAll('__', ' · ').replaceAll('_', ' ');

// When two tests cover the exact same variants, show the trade-off directly.
// Only describe a change against its own baseline. A constant reading is not
// a verdict on whether the test represents the creator's actual experience.
export function pairedReadings(groups) {
  if (groups.length !== 2) return;
  const [first, second] = groups;
  if (first.variants.length !== second.variants.length) return;
  const rows = [[first.baseline, second.baseline]];
  const findings = [];
  for (const a of first.variants) {
    const b = second.variants.find(v => v.variant === a.variant);
    if (!b) return;
    rows.push([a, b]);
    if (Boolean(a.difference) === Boolean(b.difference)) continue;
    const [changed, kept] = a.difference ? [first, second] : [second, first];
    const from = changed.baseline.value;
    const to = a.difference ? a.value : b.value;
    const subject = readingName(a.variant);
    const unit = ({ unit }, value) => unit === 'count' ? '' : unit === 'frames' && value === 1 ? ' frame' : ' ' + unit;
    findings.push(subject[0].toUpperCase() + subject.slice(1) + ' changed ' + readingName(changed.metric) +
      ' from ' + from + ' to ' + to + unit(changed.baseline, to) + ' while ' + readingName(kept.metric) +
      ' held at ' + kept.baseline.value + unit(kept.baseline, kept.baseline.value) + '.');
  }
  return { rows, findings };
}

export function compareMeasurements(before, after) {
  const earlier = new Map(before.map(item => [item.name, item]));
  return after.flatMap(({ name, value, unit }) => {
    const old = earlier.get(name);
    return old?.unit === unit ? [{ name, unit, earlier: old.value, now: value,
      difference: Number((value - old.value).toFixed(6)) }] : [];
  });
}
