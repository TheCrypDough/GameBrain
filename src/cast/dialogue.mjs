export const spokenParts = { greeting: 'Greeting', A: 'Reply A', B: 'Reply B' };

// A timing track on the character design is never consent to copy the
// original sound. Only recordings selected for this build can be included.
export function selectedRecordings(designs, projectId, selected) {
  const parts = {};
  for (const key of Object.keys(spokenParts)) {
    const take = designs.voice(projectId, selected(key));
    if (!take) continue;
    const { version_id, asset_id, size, sha256 } = take;
    const filename = /\.wav$/iu.test(take.filename) ? 'voice.wav' : 'voice.mp3';
    parts[key] = { version_id, asset_id, size, sha256, filename,
      ...(take.articulation && { articulation: take.articulation }) };
  }
  return Object.keys(parts).length ? parts : undefined;
}
