const editor = document.querySelector('[data-cinematics]');
if (editor) {
  const rows = editor.querySelector('[data-events]');
  const add = editor.querySelector('[data-add]');
  rows.addEventListener('play', event => {
    for (const clip of rows.querySelectorAll('video')) if (clip !== event.target) clip.pause();
  }, true);
  function refresh() {
    const count = rows.children.length;
    add.hidden = count >= Number(editor.dataset.limit);
    [...rows.children].forEach((row, i) => {
      row.querySelector('[data-number]').textContent = i + 1;
      row.querySelector('[data-remove]').hidden = count === 1;
      for (const field of row.querySelectorAll('[data-key]')) field.name = field.dataset.key + i;
    });
  }
  function bind(row) {
    const when = row.querySelector('[data-key=when]');
    const move = row.querySelector('[data-key=move]');
    const clip = row.querySelector('[data-key=clip]');
    const swap = row.querySelector('[data-swap]');
    function showMove() {
      if (move) move.disabled = move.parentElement.hidden = when.value !== 'move';
    }
    function preview() {
      const option = clip.selectedOptions[0];
      const video = row.querySelector('video');
      video.pause();
      video.removeAttribute('src');
      video.replaceChildren();
      if (option?.dataset.src) video.src = option.dataset.src;
      if (option?.dataset.track) {
        const track = document.createElement('track');
        track.kind = 'captions';
        track.label = option.dataset.label;
        track.srclang = option.dataset.language;
        track.src = option.dataset.track;
        track.default = true;
        video.append(track);
      }
      video.load();
      row.querySelector('[data-preview]').hidden = !option?.dataset.src;
      row.querySelector('[data-credit-line]').textContent = option?.dataset.rights || '';
    }
    when.addEventListener('change', showMove);
    clip.addEventListener('change', () => {
      if (swap) {
        swap.hidden = clip.value === swap.dataset.swap;
        swap.textContent = 'Try new cut here';
      }
      preview();
    });
    if (swap) {
      swap.hidden = false;
      swap.onclick = () => {
        if (clip.value === swap.dataset.swap) {
          clip.value = swap.dataset.previous;
          swap.textContent = 'Try new cut here';
        } else {
          swap.dataset.previous = clip.value;
          clip.value = swap.dataset.swap;
          swap.textContent = 'Undo replacement';
        }
        preview();
      };
    }
    row.querySelector('[data-remove]').onclick = () => {
      const focus = row.nextElementSibling || row.previousElementSibling;
      row.querySelector('video').pause();
      row.remove();
      refresh();
      focus.querySelector('select').focus();
    };
    showMove();
    preview();
  }
  add.onclick = () => {
    const row = editor.querySelector('template').content.firstElementChild.cloneNode(true);
    const move = row.querySelector('[data-key=move]');
    if (move) move.value = rows.children.length + 1;
    rows.append(row);
    bind(row);
    refresh();
    row.querySelector('select').focus();
  };
  for (const row of rows.children) bind(row);
  refresh();
}
