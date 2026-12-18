// Crossing the embedded game can change both the page scroll and the inner
// chat scroll. Let Chromium paint the new position before real pointer input.
export async function reachCanvasControl(locator) {
  await locator.waitFor({state:'visible'});
  await locator.evaluate(async el => {
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}
