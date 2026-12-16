// Decode once without constructing a large intermediate array of characters
// on phones. Older browsers need only one small atob buffer at a time.
export function unpack(name) {
  const node = document.getElementById('file:' + name);
  const encoded = node.textContent;
  node.remove();
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded);
  const bytes = new Uint8Array(encoded.length / 4 * 3 - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0));
  for (let i = 0, offset = 0; i < encoded.length; i += 65536) {
    const part = atob(encoded.slice(i, i + 65536));
    for (let j = 0; j < part.length; j++) bytes[offset++] = part.charCodeAt(j);
  }
  return bytes;
}
