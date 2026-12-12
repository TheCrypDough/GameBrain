(() => {
  const stage = document.querySelector('[data-replay]');
  const { tracks, gates, bounds } = JSON.parse(stage.dataset.replay);
  const map = stage.querySelector('img');
  const canvas = stage.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const slider = stage.querySelector('input');
  const output = stage.querySelector('output');
  const selector = stage.querySelector('select');
  const control = stage.querySelector('button');
  const colors = ['#89e6c5', '#ffd085'];
  const points = [[0, 0], ...gates, ...tracks.flat().map(([, east, north]) => [east, north])];
  const east = points.map(point => point[0]), north = points.map(point => point[1]);
  const west = Math.min(...east), right = Math.max(...east), south = Math.min(...north), top = Math.max(...north);
  let animation, previous;
  const selected = () => Number(selector?.value ?? 0);
  const limit = () => Math.max(tracks[selected()].at(-1)[0], tracks[selected() + 1].at(-1)[0]);

  function paint(time) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const scale = Math.min((w - 70) / (right - west || 1), (h - 80) / (top - south || 1));
    const x = value => (value - (west + right) / 2) * scale + w / 2;
    const y = value => ((top + south) / 2 - value) * scale + h / 2;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (map?.naturalWidth) {
      ctx.globalAlpha = .52;
      ctx.drawImage(map, x(bounds.west), y(bounds.north), scale * (bounds.east - bounds.west), scale * (bounds.north - bounds.south));
      ctx.globalAlpha = 1;
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#bdd8d818';
    ctx.beginPath();
    for (let i = 10; i < w; i += 30) { ctx.moveTo(i, 12); ctx.lineTo(i, h - 12); }
    for (let i = 12; i < h - 10; i += 30) { ctx.moveTo(10, i); ctx.lineTo(w - 10, i); }
    ctx.stroke();
    ctx.textBaseline = 'alphabetic';
    ctx.font = '12px monospace';
    ctx.fillStyle = '#e5f6f9';
    ctx.fillText('N ↑', 8, 22);
    const seconds = Math.min(time, limit());
    slider.max = String(limit());
    slider.value = String(seconds);
    output.textContent = seconds.toFixed(1) + ' / ' + limit().toFixed(1) + ' s';
    ctx.beginPath();
    ctx.moveTo(x(0), y(0));
    for (const [e, n] of gates) ctx.lineTo(x(e), y(n));
    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = '#a5baba';
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineJoin = 'round';
    const markers = [];
    for (let i = 0; i < 2; i++) {
      const path = tracks[selected() + i];
      ctx.beginPath();
      ctx.moveTo(x(0), y(0));
      let last = path[0], pos = [x(0), y(0)];
      for (const frame of path.slice(1)) {
        const weight = Math.min(1, (seconds - last[0]) / (frame[0] - last[0] || 1));
        pos = [x(last[1] + weight * (frame[1] - last[1])), y(last[2] + weight * (frame[2] - last[2]))];
        ctx.lineTo(...pos);
        if (seconds <= frame[0]) break;
        last = frame;
      }
      markers.push(pos);
      ctx.lineWidth = i ? 2 : 4;
      ctx.strokeStyle = colors[i];
      if (i) ctx.setLineDash([6, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const locations = new Map();
    [[0, 0], ...gates].forEach(([e, n], index) => {
      const key = e + ',' + n;
      if (!locations.has(key)) locations.set(key, { px: x(e), py: y(n), labels: [] });
      locations.get(key).labels.push(index || 'S');
    });
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 12px monospace';
    for (const { px, py, labels } of locations.values()) {
      const text = labels.join('/');
      ctx.fillStyle = '#17292c';
      ctx.strokeStyle = '#c9d9d7';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(px, py, Math.max(11, ctx.measureText(text).width / 2 + 4), 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#eff9f3';
      ctx.fillText(text, px, py + 1);
    }
    markers.forEach(([px, py], index) => {
      if (seconds === limit()) return;
      ctx.strokeStyle = colors[index];
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px, py, index ? 19 : 15, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.textAlign = 'start';
  }
  function stop() {
    cancelAnimationFrame(animation);
    animation = undefined;
    control.textContent = Number(slider.value) >= limit() ? 'Replay' : 'Play';
  }
  function tick(now) {
    const speed = Math.max(2, limit() / 25);
    const time = Number(slider.value) + (now - previous) / 1000 * speed;
    previous = now;
    paint(time);
    if (time >= limit()) stop();
    else animation = requestAnimationFrame(tick);
  }
  control.addEventListener('click', () => {
    if (animation !== undefined) return stop();
    if (Number(slider.value) >= limit()) paint(0);
    previous = performance.now();
    control.textContent = 'Pause';
    animation = requestAnimationFrame(tick);
  });
  slider.addEventListener('input', () => { paint(Number(slider.value)); stop(); });
  selector?.addEventListener('change', () => {
    paint(Number(slider.value) >= Number(slider.max) ? limit() : Number(slider.value));
    stop();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  new ResizeObserver(() => paint(Number(slider.value))).observe(canvas);
  map?.addEventListener('load', () => paint(Number(slider.value)));
  paint(limit());
})();
