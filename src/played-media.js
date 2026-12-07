function mediaMostlyPlayed(media) {
  if (!Number.isFinite(media.duration) || media.duration <= 0) return false;
  let played = 0;
  const ranges = media.played;
  for (let index = 0; index < ranges.length; index += 1) {
    played += ranges.end(index) - ranges.start(index);
  }
  return played >= media.duration * 0.9;
}
