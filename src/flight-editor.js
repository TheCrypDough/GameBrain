import { flightCourse, starterGates } from '/environment/flight-course.mjs';

function editor(root) {
  const bounds = JSON.parse(root.dataset.bounds);
  const { west, east, north, south } = bounds;
  const form = root.closest('form');
  const { flightGame: enabled, courseGates: data, courseTitle: title, coursePace: pace } = form.elements;
  const find = key => root.querySelector('[data-' + key + ']');
  const panel = find('course-settings');
  const rows = find('course-points');
  const summary = find('course-summary');
  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  let image, loading = false;
  const gates = JSON.parse(data.value);
  const add = find('course-add');
  const scale = Math.min(820 / (east - west), 550 / (north - south));
  canvas.width = Math.max(1, Math.round(scale * (east - west)));
  canvas.height = Math.max(1, Math.round(scale * (north - south)));
  function draw() {
    const { width, height } = canvas;
    const x = value => (value - west) / (east - west) * width;
    const y = value => (north - value) / (north - south) * height;
    ctx.fillStyle = '#134052';
    ctx.fillRect(0, 0, width, height);
    if (image) ctx.drawImage(image, 0, 0, width, height);
    ctx.strokeStyle = '#f8faf933';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < 10; i++) {
      ctx.moveTo(width * i / 10, 0);
      ctx.lineTo(width * i / 10, height);
      ctx.moveTo(0, height * i / 10);
      ctx.lineTo(width, height * i / 10);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x(0), y(0));
    for (const [e, n] of gates) if (Number.isFinite(e) && Number.isFinite(n)) ctx.lineTo(x(e), y(n));
    ctx.strokeStyle = '#11292c';
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.strokeStyle = '#ffe095';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.font = 'bold 21px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    [[0, 0], ...gates].forEach(([e, n], i) => {
      if (!Number.isFinite(e) || !Number.isFinite(n)) return;
      const px = Math.max(20, Math.min(width - 20, x(e))), py = Math.max(20, Math.min(height - 20, y(n)));
      ctx.beginPath();
      ctx.arc(px, py, 18, 0, 2 * Math.PI);
      ctx.fillStyle = i ? '#f5bd62' : '#8ff0d7';
      ctx.fill();
      ctx.strokeStyle = '#11292c';
      ctx.stroke();
      ctx.fillStyle = '#11292c';
      ctx.fillText(i || 'S', px, py);
    });
  }
  function refresh() {
    add.disabled = gates.length >= 16;
    data.value = JSON.stringify(gates);
    draw();
    try {
      const course = flightCourse(bounds, { gates, title: title.value, pace: pace.value });
      summary.className = '';
      summary.textContent = `${gates.length} checkpoints · ${Math.round(course.distance)} m · ${course.seconds} s limit`;
      return true;
    } catch (error) {
      summary.className = 'error';
      summary.textContent = error.message;
      return false;
    }
  }
  function list() {
    rows.replaceChildren(...gates.map((gate, index) => {
      const row = document.createElement('div');
      for (const [axis, direction] of ['East', 'North'].entries()) {
        const label = document.createElement('label');
        label.textContent = `${index + 1} · ${direction} (m)`;
        const field = document.createElement('input');
        field.type = 'number';
        field.step = 'any';
        field.value = gate[axis] ?? '';
        field.addEventListener('input', () => { gate[axis] = field.valueAsNumber; refresh(); });
        label.append(field);
        row.append(label);
      }
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'quiet';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', 'Remove checkpoint ' + (index + 1));
      remove.addEventListener('click', () => { gates.splice(index, 1); list(); });
      row.append(remove);
      return row;
    }));
    refresh();
  }
  function append(point) {
    if (gates.length === 16) return;
    gates.push(point);
    list();
  }
  canvas.addEventListener('click', event => {
    const box = canvas.getBoundingClientRect();
    const point = (start, end, f) => Math.min(Math.max(start, end), Math.max(Math.min(start, end),
      Number((start + (end - start) * f).toFixed(2))));
    append([point(west, east, (event.clientX - box.left) / box.width), point(north, south, (event.clientY - box.top) / box.height)]);
  });
  add.addEventListener('click', () => { append([null, null]); rows.lastChild.querySelector('input').focus(); });
  find('course-clear').addEventListener('click', () => { gates.length = 0; list(); });
  find('course-reset').addEventListener('click', () => { gates.splice(0, gates.length, ...starterGates(bounds)); list(); });
  async function loadRelief() {
    const note = find('map-note');
    note.textContent = 'Loading the pinned relief map…';
    loading = true;
    try {
      const response = await fetch(root.dataset.map);
      if (!response.ok) throw new Error('Missing relief map');
      image = await createImageBitmap(await response.blob());
      note.textContent = '';
      draw();
    } catch {
      note.textContent = 'Map image unavailable. Coordinates still use the saved terrain bounds.';
    } finally {
      loading = false;
    }
  }
  function toggle() {
    panel.hidden = !enabled.checked;
    if (enabled.checked && root.dataset.map && !image && !loading) void loadRelief();
    list();
  }
  title.addEventListener('input', refresh);
  pace.addEventListener('change', refresh);
  enabled.addEventListener('change', toggle);
  form.addEventListener('submit', event => {
    if (enabled.checked && !refresh()) { event.preventDefault(); summary.scrollIntoView({ block: 'center' }); }
  });
  toggle();
}

document.querySelectorAll('[data-course-editor]').forEach(editor);
