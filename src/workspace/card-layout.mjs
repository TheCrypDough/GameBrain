// Shared between the browser and the private video renderer.
// Keep whole words when possible, including for a single long title or a
// script without spaces. Leave room for wide glyphs and font differences.
export function wrap(text, width, preferred, rows) {
  const glyphs = Array.from(text.replace(/\s+/gu, ' '));
  const units = glyph => /[ilI!.,'’ :|]/u.test(glyph) ? 0.36 : /[a-z0-9]/u.test(glyph) ? 0.64 :
    /[A-Z]/u.test(glyph) && !/[MW]/u.test(glyph) ? 0.8 : 1.05;
  const measure = line => Array.from(line).reduce((sum, glyph) => sum + units(glyph), 0);
  for (let size = preferred; size >= 10; size--) {
    const lines = [];
    let at = 0;
    while (at < glyphs.length) {
      let end = at, space = -1, length = 0;
      while (end < glyphs.length && length + units(glyphs[end]) * size <= width) {
        if (glyphs[end] === ' ') space = end;
        length += units(glyphs[end++]) * size;
      }
      if (end < glyphs.length && glyphs[end] !== ' ' && space > at) end = space;
      lines.push(glyphs.slice(at, end).join('').trim());
      at = end;
      if (glyphs[at] === ' ') at++;
    }
    if (lines.length > rows) continue;
    // Avoid a lone word on the last line without altering a hard-wrapped word.
    if (lines.join(' ') === glyphs.join('')) {
      for (let i = lines.length - 1; i > 0; i--) {
        while (lines[i - 1].includes(' ')) {
          const split = lines[i - 1].lastIndexOf(' ');
          const tail = lines[i - 1].slice(split + 1) + ' ' + lines[i];
          if (measure(tail) >= measure(lines[i - 1])) break;
          lines[i - 1] = lines[i - 1].slice(0, split);
          lines[i] = tail;
        }
      }
    }
    return { lines, size };
  }
  throw new Error('Shorten the text on the title cards or choose separate captions.');
}
