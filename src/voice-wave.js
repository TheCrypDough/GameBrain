export function waveBlob(samples, rate) {
  const view = new DataView(new ArrayBuffer(44));
  const bytes = samples.byteLength;
  for (const [at, label] of [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']]) {
    for (let i = 0; i < label.length; i++) view.setUint8(at + i, label.charCodeAt(i));
  }
  for (const [at, value] of [[4, bytes + 36], [16, 16], [24, rate], [28, rate * 2], [40, bytes]]) view.setUint32(at, value, true);
  for (const [at, value] of [[20, 1], [22, 1], [32, 2], [34, 16]]) view.setUint16(at, value, true);
  return new Blob([view, samples], { type: 'audio/wav' });
}
