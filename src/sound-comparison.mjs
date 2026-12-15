import { createHash } from 'node:crypto';
import { readChunks } from './studio-files.mjs';
import { StudioError } from './studio-fields.mjs';
import { cueTime } from './stage-sound.mjs';

// This export contains only the verified rehearsal recordings and their
// cue times. No project graph, local URLs, agent text or viewer telemetry.
export async function verifiedRecording(media, reviewMedia) {
  return reviewMedia.withVerified(media, async (handle, info) => {
    if (info.size > 16 * 1024 * 1024 || media.type !== 'video/mp4') {
      throw new StudioError('This scene is too large or unavailable for an offline sound comparison.', 409);
    }
    const chunks = [];
    for await (const bytes of readChunks(handle, 0, info.size - 1)) chunks.push(bytes);
    const data = Buffer.concat(chunks);
    if (data.length !== media.size || createHash('sha256').update(data).digest('hex') !== media.sha256) {
      throw new StudioError('The scene changed. Open the comparison again.', 409);
    }
    return data.toString('base64');
  });
}

const controls = `
const clips = [...document.querySelectorAll('video')];
const buttons = [...document.querySelectorAll('button[data-play]')];
const status = document.querySelector('[role=status]');
const name = index => 'ABC'[index];
let sequence = false;
function play(index, both) {
  sequence = both;
  for (const [i, video] of clips.entries()) {
    video.pause();
    video.hidden = i !== index;
    buttons[i].setAttribute('aria-pressed', String(i === index));
  }
  const video = clips[index];
  status.textContent = name(index) + (both && clips[index + 1] ? ' · ' + name(index + 1) + ' plays next' : '');
  video.currentTime = 0;
  video.play().catch(() => {
    if (!video.hidden) status.textContent = 'Use the video controls to play ' + name(index);
  });
}
for (const [index, video] of clips.entries()) {
  buttons[index].onclick = () => play(index, false);
  video.onended = () => {
    if (video.hidden) return;
    if (sequence && clips[index + 1]) play(index + 1, true);
    else status.textContent = name(index) + ' · Finished';
  };
}
document.querySelector('[data-both]').onclick = () => play(0, true);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) for (const clip of clips) clip.pause();
});`;

export async function soundComparison(original, revised, reviewMedia, third) {
  const clips = [];
  for (const source of [original, revised, third].filter(Boolean)) {
    const shot = source.shots[source.index];
    clips.push({ name: 'ABC'[clips.length], start: cueTime(shot).toFixed(2), video: await verifiedRecording(source.preview, reviewMedia) });
  }
  const hash = createHash('sha256').update(controls).digest('base64');
  return `<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; media-src data:">
    <title>Listen to the cut · GameBrain</title>
    <style>
    *{box-sizing:border-box}body{background:#111311;color:#f5f1e7;font:16px/1.45 system-ui;margin:0}
    main{max-width:860px;padding:clamp(14px,4vw,36px);margin:auto}
    header{display:flex;justify-content:space-between;gap:1em;color:#f3bf67;font:14px/1.45 monospace}
    h1{font-size:clamp(1.7rem,5vw,2.7rem);letter-spacing:-.04em;margin:.45em 0 .18em;line-height:1.1}
    p{margin:.7em 0 1.15em;color:#d8d8ce}video{width:100%;aspect-ratio:16/9;background:#070909;max-height:53vh}
    section{display:flex;gap:10px;flex-wrap:wrap;margin:14px 0}
    button{border:1px solid #5a6058;color:inherit;font:600 1rem system-ui;min-height:48px;cursor:pointer;background:#20241f;flex:1}
    [aria-pressed=true]{color:#f3bf67;border-color:#f3bf67}[data-both]{flex:1.45;background:#f3bf67;color:#111311}
    summary{cursor:pointer;color:#f3bf67;padding:14px 0}details{border-top:1px solid #454940}
    @media(max-width:480px){[data-both]{flex:1 0 100%}}
    </style><main><header><b>GameBrain · Listening room</b><span role="status">A · Ready</span></header>
    <h1>When does the wait feel longer?</h1>
    <p>Watch the same shot ${third ? 'three times' : 'twice'} with sound on. Decide before you reveal the change.</p>
    ${clips.map(({ name, video }, i) => `<video controls playsinline preload="auto"${i ? ' hidden' : ''} aria-label="Take ${name}" src="data:video/mp4;base64,${video}"></video>`).join('')}
    <section>${clips.map(({ name }, i) => `<button data-play aria-pressed="${!i}">Play ${name}</button>`).join('')}
      <button data-both>${third ? 'Play A, B and C' : 'Play A then B'}</button></section>
    <details><summary>Reveal the change</summary><p>Each shot lasts ${original.shots[original.index].seconds} seconds. Only the timing of the sound changed.</p>
    <p>${clips.map(({ name, start }) => `${name} starts at ${start} s`).join(' · ')}</p>
    <p>Try watching again on mute. Does the picture still give you the same sense of time?</p></details>
    </main><script>${controls}</script></html>`;
}
