// Previews and input checks for new choices and the revision editor.
export function connectStoryFields(createStoryAudio) {
  let context, player;
  function stopSample() { player?.stop(); }

  document.querySelectorAll('[data-sound-picker]').forEach(section => {
    const select = section.querySelector('select'), button = section.querySelector('button');
    button.hidden = false;
    const refresh = () => { player?.stop(); button.disabled = select.value === 'none'; };
    select.addEventListener('change', refresh);
    refresh();
    button.onclick = () => {
      const unavailable = () => { button.textContent = 'Audio unavailable'; };
      try {
        context ??= new AudioContext();
        player ??= createStoryAudio(context);
        context.resume().catch(unavailable);
        player.play(select.value);
      } catch { unavailable(); }
    };
  });
  window.addEventListener('pagehide', () => player?.stop());
  document.addEventListener('visibilitychange', () => { if (document.hidden) player?.stop(); });

  // If a game style or choice is turned off, keep the edits here without submitting
  // them or letting hidden inputs block the rest of the form.
  const section = document.querySelector('.idea-decisions');
  if (section) {
    const form = section.closest('form');
    const { keepChoices, style } = form.elements;
    const groups = [...section.querySelectorAll('fieldset')];
    function refresh() {
      keepChoices.disabled = style.value !== 'story';
      const active = keepChoices.checked && !keepChoices.disabled;
      for (const group of groups) {
        group.disabled = !active;
        const [scene, advance, mistake] = group.querySelectorAll('textarea, input');
        const same = advance.value.trim().toLowerCase() === mistake.value.trim().toLowerCase();
        for (const field of [scene, advance, mistake]) {
          field.required = active;
          let message = '';
          if (active && field.value) {
            if (!field.value.trim()) message = 'Write a clue or move here.';
            else if (/[\p{Cc}\u2028\u2029]/u.test(field.value.trim())) message = 'Keep this on one line.';
            else if (field === mistake && same) message = 'The two moves must be different.';
          }
          field.setCustomValidity(message);
        }
      }
      if (!active) stopSample();
    }
    section.addEventListener('input', refresh);
    form.addEventListener('change', refresh);
    window.addEventListener('pageshow', refresh);
    refresh();
  }
  return stopSample;
}
