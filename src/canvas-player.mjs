import { setTimeout as wait } from 'node:timers/promises';
import { browserQaPixel } from './browser-qa-plan.mjs';

const timeout = 3500;
export async function inspectCanvas(frame, page, profile) {
  await frame.locator('canvas:visible').first().waitFor({ state: 'visible', timeout });
  const selector = await frame.locator('canvas:visible').evaluateAll(canvases => {
    const candidates = canvases.map(canvas => {
      const { width, height } = canvas.getBoundingClientRect();
      const id = /^[a-zA-Z_][a-zA-Z0-9_-]{0,79}$/u.test(canvas.id) && document.querySelectorAll('#' + canvas.id).length === 1;
      const selector = id ? '#' + canvas.id : document.querySelectorAll('canvas').length === 1 ? 'canvas' : null;
      return { area: width * height, selector };
    }).filter(canvas => canvas.selector).sort((left, right) => right.area - left.area);
    return candidates[0]?.selector;
  });
  const box = selector && await frame.locator(selector).boundingBox({ timeout });
  const viewport = page.viewportSize();
  if (!box || box.x < 0 || box.y < 0 || box.x + box.width > viewport.width || box.y + box.height > viewport.height ||
      box.width < 1 || box.height < 1) {
    throw new Error('The saved build did not show a complete canvas at this viewport. Try another profile or use manual steps.');
  }
  const width = Math.floor(box.width);
  const height = Math.floor(box.height);
  const screenshot = await page.screenshot({
    clip: { x: Math.floor(box.x), y: Math.floor(box.y), width, height }, scale: 'css', type: 'png', timeout: 5000
  });
  const operations = ['click', 'press', 'expect pixel', 'expect log', ...(profile === 'phone' ? ['tap'] : [])];
  return { controls: [{ number: 1, selector, kind: 'canvas', operations }], width, height, screenshot };
}

// This runs in the trusted outer page. Read the composite, including WebGL, without querying game state.
async function measure({ png, pixel, anchor }) {
  const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))], { type: 'image/png' }));
  const { width, height } = bitmap;
  const ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const at = (x, y) => (y * width + x) * 4;
  const color = (x, y) => '#' + Array.from(rgba.subarray(at(x, y), at(x, y) + 3), v => v.toString(16).padStart(2, '0')).join('');
  function group(x, y) {
    const i = at(x, y), r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    const high = Math.max(r, g, b), span = high - Math.min(r, g, b);
    if (high < 102 || span < high * 0.35) return high > 215 ? 'white' : '';
    const h = ((high === r ? (g - b) / span : high === g ? 2 + (b - r) / span : 4 + (r - g) / span) + 6) * 60 % 360;
    return h < 15 || h >= 345 ? 'red' : h < 44 ? 'orange' : h < 72 ? 'yellow' : h < 158 ? 'green' :
      h < 197 ? 'cyan' : h < 255 ? 'blue' : h < 295 ? 'purple' : 'pink';
  }
  // Flood fill connected color patches. Pick a point inside each, even on a concave silhouette.
  const stride = Math.max(1, Math.ceil(Math.max(width, height) / 224));
  const cols = Math.floor(width / stride), rows = Math.floor(height / stride);
  const mid = Math.floor(stride / 2);
  const xs = i => (i % cols) * stride + mid, ys = i => Math.floor(i / cols) * stride + mid;
  const cells = Array.from({ length: cols * rows }, (_, i) => group(xs(i), ys(i)));
  const regions = [];
  for (let i = 0; i < cells.length; i++) {
    const name = cells[i];
    if (!name) continue;
    cells[i] = '';
    const queue = [i];
    let sx = 0, sy = 0;
    function visit(k) {
      if (cells[k] === name) { cells[k] = ''; queue.push(k); }
    }
    for (const k of queue) {
      sx += xs(k);
      sy += ys(k);
      if (k % cols) visit(k - 1);
      if (k % cols < cols - 1) visit(k + 1);
      visit(k - cols);
      visit(k + cols);
    }
    const area = queue.length;
    if (area < Math.max(8, cells.length * 0.0007) || area > cells.length * 0.8) continue;
    const distance = k => (xs(k) - sx / area) ** 2 + (ys(k) - sy / area) ** 2;
    const center = queue.reduce((a, b) => distance(a) <= distance(b) ? a : b);
    const x = xs(center), y = ys(center);
    regions.push({ name, x, y, color: color(x, y), area, span: Math.sqrt(area) * stride });
  }
  regions.sort((a, b) => b.area - a.area);
  // Compare local averages instead of isolated pixels. Moving highlights on water can otherwise
  // invalidate a stationary target. Keep RGB so equally bright changes in color still register.
  const grid = [];
  for (let y = 0; y < 10; y++) for (let x = 0; x < 12; x++) {
    const rgb = [0, 0, 0];
    for (let dy = 0.5; dy < 6; dy++) for (let dx = 0.5; dx < 6; dx++) {
      const i = at(Math.floor((x + dx / 6) * width / 12), Math.floor((y + dy / 6) * height / 10));
      for (let c = 0; c < 3; c++) rgb[c] += rgba[i + c];
    }
    grid.push(...rgb.map(value => Math.round(value / 36)));
  }
  return { regions: regions.slice(0, 12), grid, pixelColor: pixel && color(pixel.x, pixel.y),
    anchor: anchor && group(anchor.x, anchor.y) };
}

function describe(region, width, height) {
  const { name, color, x, y } = region;
  return `${name} ${color} · ${y < height / 3 ? 'top' : y > height * 2 / 3 ? 'bottom' : 'middle'} ${x < width / 3 ? 'left' : x > width * 2 / 3 ? 'right' : 'center'} (${x}, ${y})`;
}

async function capture(session, spec, anchor) {
  const { page, frame } = session;
  const { controls, screenshot, width, height } = await inspectCanvas(frame, page, spec.profile);
  const selector = controls[0].selector;
  if (!/^(canvas|#[A-Za-z_][A-Za-z0-9_-]{0,79})$/u.test(selector)) throw new Error('Choose a canvas with a stable ID.');
  const pixel = spec.pixel && browserQaPixel(spec.pixel);
  if (pixel && (pixel.x >= width || pixel.y >= height)) throw new Error('The winning pixel lies outside the canvas.');
  const result = await page.evaluate(measure, { png: screenshot.toString('base64'), pixel, anchor });
  const regions = result.regions.map(r => ({ ...r, text: describe(r, width, height) }));
  const won = pixel && pixel.channels.every((v, i) => Math.abs(v - parseInt(result.pixelColor.slice(1 + 2 * i, 3 + 2 * i), 16)) <= pixel.tolerance);
  return { ...result, regions, screenshot, selector, width, height, won };
}

function sameView(before, current) {
  if (before.selector !== current.selector || before.width !== current.width || before.height !== current.height) return false;
  // A floating target may bob. Its original contact point must still be inside the same color patch.
  if (before.point && (before.point.name !== current.anchor || !current.regions.some(r => r.name === before.point.name &&
    Math.hypot(r.x - before.point.x, r.y - before.point.y) <= Math.min(14, Math.max(3, r.span * 0.22))))) return false;
  let changed = 0;
  for (let i = 0; i < before.grid.length; i += 3) {
    const diff = Math.max(...[0, 1, 2].map(c => Math.abs(before.grid[i + c] - current.grid[i + c])));
    if (diff > 100 || (diff > 36 && ++changed > 4)) return false;
  }
  return true;
}

const focusHelp = 'The canvas cannot receive keys. Add tabindex="0" to it or choose color targets.';
async function focusCanvas(frame, selector, guard) {
  guard?.();
  const target = frame.locator('css=' + selector);
  await target.focus({ timeout });
  guard?.();
  return target.evaluate(el => el === document.activeElement, undefined, { timeout });
}

export async function verifyCanvasInput(session, step, guard, replay = true) {
  const spec = step.canvasCheck;
  if (step.operation === 'press' && !await focusCanvas(session.frame, spec.selector, guard)) {
    if (replay) throw new Error(focusHelp);
    return false;
  }
  const until = performance.now() + (replay ? timeout : 0);
  do {
    guard?.();
    const current = await capture(session, spec, spec.point);
    if (!current.won && sameView(spec, current)) {
      const reachable = await session.frame.locator('css=' + spec.selector).evaluate((el, point) => {
        const rect = el.getBoundingClientRect();
        return el instanceof HTMLCanvasElement && (point || el === document.activeElement) && el.clientLeft === 0 && el.clientTop === 0 &&
          document.elementFromPoint(rect.left + (point?.x ?? rect.width / 2), rect.top + (point?.y ?? rect.height / 2)) === el;
      }, spec.point, { timeout });
      guard?.();
      if (reachable) return true;
    }
    if (!replay) return false;
    await wait(70);
  } while (performance.now() < until);
  throw new Error('The selected canvas target did not reappear.');
}

// One bounded contact sheet per attempt. No game code or image URLs run in this page.
async function contactSheet(frames) {
  const w = 360, h = 232;
  const canvas = new OffscreenCanvas(w * Math.min(2, frames.length), h * Math.ceil(frames.length / 2));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#10141d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const [index, frame] of frames.entries()) {
    const img = await createImageBitmap(new Blob([Uint8Array.from(atob(frame.png), c => c.charCodeAt(0))], { type: 'image/png' }));
    const s = Math.min((w - 12) / img.width, (h - 40) / img.height);
    const left = (index % 2) * w, top = Math.floor(index / 2) * h;
    const x = left + (w - img.width * s) / 2, y = top + 5;
    ctx.drawImage(img, x, y, img.width * s, img.height * s);
    img.close();
    if (frame.point) {
      ctx.beginPath();
      ctx.arc(x + s * frame.point.x, y + s * frame.point.y, 10, 0, Math.PI * 2);
      ctx.strokeStyle = '#10141d';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.font = 'bold 14px system-ui';
    ctx.fillStyle = '#ffe1a3';
    ctx.fillText(frame.title, left + 9, top + h - 12, w - 18);
  }
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

export async function exploreCanvas(session, plan, backend, guard, signal, decide, readStatus) {
  const { player, profile } = plan;
  const { pixel, goalId, goalText } = player;
  const frames = [], moves = [], steps = [];
  const check = () => { signal.throwIfAborted(); guard(); };
  const look = async () => {
    check();
    const view = await capture(session, { profile, pixel });
    const status = pixel ? view.pixelColor : await readStatus();
    return { ...view, status, won: pixel ? view.won : status === goalText };
  };
  let current = await look();
  const stop = async (reason, verified = false) => {
    check();
    frames.push({ title: reason, png: current.screenshot.toString('base64') });
    const sheet = Buffer.from(await session.page.evaluate(contactSheet, frames), 'base64');
    return { trace: { moves, reason }, sheet, ...(verified && { steps }) };
  };
  while (true) {
    check();
    if (session.errors.length) return stop('A browser error interrupted play.');
    if (current.won) {
      if (!moves.length) return stop('The goal was already visible at the start.');
      if (pixel) steps.push({ operation: 'expect pixel', selector: current.selector, value: pixel });
      else steps.push({ operation: 'expect text', selector: goalId, value: goalText, playerCheck: { goalId } });
      return stop('Reached the goal.', true);
    }
    if (moves.length >= player.moves) return stop('Move limit reached.');
    const keys = player.control === 'arrows';
    if (keys) {
      if (!await focusCanvas(session.frame, current.selector, check)) return stop(focusHelp);
      current = await look();
      if (current.won) return stop('Focus alone changed the goal.');
    }
    const { regions, status, width, height, grid, selector, screenshot } = current;
    const controls = keys ? ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'Space'].map(text => ({ text })) : regions;
    if (!controls.length) return stop('No distinct color targets on this frame.');
    const lines = [`Canvas ${width} × ${height}. Origin at top left. Coordinates are x, y.`,
      ...regions.map(r => r.text)];
    const picked = await decide(backend, player, { status, lines, controls, screenshot }, moves, signal, check);
    if (!picked) return stop('The model did not return one valid move.');
    const point = !keys && { x: picked.x, y: picked.y, name: picked.name };
    const operation = keys ? 'press' : profile === 'phone' ? 'tap' : 'click';
    const value = keys ? picked.text : `${point.x},${point.y}`;
    const step = { operation, selector, value, canvasCheck: { selector, width, height, grid, profile, ...(pixel && { pixel }),
      ...(point && { point }) }, ...(!pixel && { playerCheck: { goalId, before: status, canvas: true } }) };
    if (!await verifyCanvasInput(session, step, check, false) || (!pixel && status !== await readStatus())) {
      current = await look();
      return stop('The canvas changed while the agent was choosing.');
    }
    check();
    const canvas = session.frame.locator('css=' + selector);
    if (keys) await canvas.press(value, { timeout });
    else await canvas[operation]({ position: { x: point.x, y: point.y }, timeout });
    steps.push(step);
    frames.push({ title: `${moves.length + 1} · ${picked.text}`, png: screenshot.toString('base64'), point });
    await wait(320, undefined, { signal });
    const until = performance.now() + 1750;
    let next = await look();
    // Wait for the visible effect and for its transition to settle before asking for the next input.
    while (!next.won && performance.now() < until) {
      const previous = next;
      await wait(160, undefined, { signal });
      next = await look();
      if ((status !== next.status || !sameView(current, next)) && previous.status === next.status && sameView(previous, next)) break;
    }
    moves.push({ screen: lines, options: controls.map(c => c.text), before: status, picked: picked.text, status: next.status });
    current = next;
  }
}
