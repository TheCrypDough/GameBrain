// A game can invent any message. Only offer bounded, readable suggestions.
// Never use these to score a playtest, choose a verdict or trigger a mission.
export function readMove(data) {
  const label = value => typeof value === 'string' && value.length <= 60 && value.trim() &&
    !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value);
  if (!label(data?.action) || !label(data.result) || !Number.isSafeInteger(data.ms) ||
      data.ms < 0 || data.ms > 900000 || typeof data.muted !== 'boolean') return;
  return { action: data.action.trim(), result: data.result.trim(), ms: data.ms, muted: data.muted };
}

export function moveText({ action, result, ms, muted }) {
  const time = ms < 100 ? '<0.1' : (ms / 1000).toFixed(1);
  return action + ' → ' + result + ' · ' + time + ' s' + (muted ? ' · Muted' : '');
}

// Compare like with like. Elapsed time includes distractions and a single
// trial cannot establish a cause or which cue is better.
export function moveCheck(moves) {
  const pairs = [['Marker', moves.markerSkip, moves.markerFull], ['Sound', moves.soundSkip, moves.soundFull]]
    .filter(([, skip, full]) => skip && full);
  for (const [name, skip, full] of pairs) {
    if (skip.muted !== full.muted) continue;
    if (skip.action !== full.action) return name + ' showed different first moves. Name the destination before each replay. If only Skip is confusing, put the missing clue in the ' +
      (name === 'Marker' ? 'marker.' : 'caption.');
    if (skip.result !== full.result) return name + ' had the same first move with different results. Check the starting state on each path before changing the cue.';
  }
  for (const [name, skip, full] of pairs) {
    if (skip.muted !== full.muted) return name + ' used different mute settings. Repeat both paths on mute to isolate what the player can see.';
  }
  if (pairs.length) return pairs.map(([name]) => name).join(' and ') +
    ' matched across both exits. Did the first move reach the intended result? Try with someone who has never seen the film.';
  if (Object.keys(moves).length) return 'Keep a first move after both Skip and full playback for the same cue. Use the same mute setting.';
}
