// Limit changes to the open-sea view. The hull, wake samples, weather clock,
// camera controls and pickup rules run at their usual precision.
export function seaDetail(renderer, resize, control) {
  const scale = renderer.getPixelRatio();
  const mode = control.querySelector('select');
  let previous, slow = 0, light = false, automatic = false, selected = 'auto';
  function adjust(next) {
    if (next === light) return;
    light = next;
    renderer.setPixelRatio(light ? scale * .65 : scale);
    resize();
  }
  return function detail(atSea, filming, now) {
    if (control.hidden === atSea) control.hidden = !atSea;
    if (!atSea || mode.value !== selected) {
      selected = mode.value;
      automatic = false;
      previous = undefined;
      slow = 0;
    }
    if (!atSea || filming) {
      previous = undefined;
      slow = 0;
    } else if (selected === 'auto' && !automatic) {
      const gap = previous === undefined ? 0 : now - previous;
      previous = now;
      // Ignore a backgrounded tab and a single long frame. Once the GPU
      // falls behind, keep the change until reset or an explicit override.
      if (gap <= 0 || gap > 1000) slow = 0;
      else if (gap > 64) slow++;
      else slow = Math.max(0, slow - 1);
      if (slow >= 8) automatic = true;
    }
    const label = automatic ? 'Auto · faster' : 'Auto';
    if (mode.options[0].text !== label) mode.options[0].text = label;
    adjust(atSea && !filming && (selected === 'fast' || selected === 'auto' && automatic));
    return light ? 128 : 280;
  };
}
