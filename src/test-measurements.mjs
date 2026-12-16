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

export function compareMeasurements(before, after) {
  const earlier = new Map(before.map(item => [item.name, item]));
  return after.flatMap(({ name, value, unit }) => {
    const old = earlier.get(name);
    return old?.unit === unit ? [{ name, unit, earlier: old.value, now: value,
      difference: Number((value - old.value).toFixed(6)) }] : [];
  });
}
