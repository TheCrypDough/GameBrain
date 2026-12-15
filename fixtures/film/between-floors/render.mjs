// Rebuild the original offline example without a Studio, account or media library.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { constants, copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { inspectMedia } from '../../../src/inspect-media.mjs';
import { assemblePlayableFilm, validateFilm } from '../../../src/playable-film.mjs';
import { createReviewMedia } from '../../../src/review-media.mjs';
import { createWebBuilds } from '../../../src/web-build.mjs';

const labels = ['The last lift', 'Sunrise', 'The midnight train'];
const rate = 48000;
const fps = 24;
const tone = (hz, t) => Math.sin(2 * Math.PI * hz * t);
function sound(shot, seconds) {
  const samples = Buffer.alloc(seconds * rate * 2);
  const chord = [[110, 164.81, 246.94], [146.83, 220, 293.66, 369.99, 554.37], [98, 146.83, 220, 293.66, 349.23]][shot];
  let seed = 47, air = 0;
  for (let i = 0; i < seconds * rate; i++) {
    const t = i / rate;
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    air = air * .95 + .05 * (seed / 2147483648 - 1);
    const swell = Math.min(1, t / 1.8, (seconds - t) / 1.7);
    let mix = .1 * air;
    for (const [n, hz] of chord.entries()) {
      const at = Math.max(0, t - n * .34);
      mix += .095 * swell * (1 - Math.exp(-at * 3)) * tone(hz, at) * (.8 + .2 * tone(.32, at));
    }
    if (!shot) {
      const tick = t % .86;
      mix += .13 * Math.exp(-tick * 38) * tone(880, tick) + .06 * tone(54, t);
    } else {
      const slide = Math.max(0, 1 - Math.abs(t - 1.09) / .74);
      mix += slide * (.51 * air + .06 * tone(87, t));
      if (shot === 1) {
        mix += (.24 * tone(659.25, t) + .13 * tone(1321, t) + .09 * tone(1749, t)) * Math.exp(-1.68 * t);
      } else {
        mix += (.08 * tone(63, t) + air * .55) * Math.sin(Math.PI * t / seconds) ** 2;
        mix += .13 * tone(392, t) * Math.exp(-2.1 * (t - 4) ** 2);
      }
    }
    const fade = Math.min(1, t * 120, (seconds - t) * 6);
    samples.writeInt16LE(Math.round(Math.tanh(mix) * fade * 31000), i * 2);
  }
  return samples;
}

async function render(page, work, shot) {
  const seconds = shot ? 6 : 7;
  const pcm = join(work, shot + '.pcm');
  const clip = join(work, shot + '.mp4');
  await writeFile(pcm, sound(shot, seconds));
  async function* picture() {
    for (let i = 0; i < fps * seconds; i++) {
      const jpeg = await page.evaluate(args => window.frame(args), [shot, i / fps]);
      yield Buffer.from(jpeg, 'base64');
    }
  }
  const ffmpeg = spawn(process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg', [
    '-v', 'error', '-nostdin', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', 'pipe:0',
    '-f', 's16le', '-ar', String(rate), '-ac', '1', '-i', pcm, '-c:v', 'libx264', '-threads', '2',
    '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', clip
  ], { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true, timeout: 120000 });
  const done = once(ffmpeg, 'close');
  try {
    const [[code]] = await Promise.all([done, pipeline(picture(), ffmpeg.stdin)]);
    if (code !== 0) throw new Error('Encoding failed for ' + labels[shot]);
  } finally {
    if (ffmpeg.exitCode === null) ffmpeg.kill();
    await done;
  }
  const report = await inspectMedia(clip);
  const [video, audio] = report.streams;
  if (video.codec !== 'h264' || video.width !== 1280 || video.height !== 720 || video.frameRate !== '24/1' ||
      audio.codec !== 'aac' || report.durationSeconds !== seconds) throw new Error('Unexpected result for ' + labels[shot]);
  return clip;
}

if (!process.argv[2]) throw new Error('Choose a new folder for the playable film.');
const output = resolve(process.argv[2]);
const work = await mkdtemp(join(tmpdir(), 'gamebrain-between-floors-'));
let browser;
try {
  const reviewMedia = createReviewMedia({ storageDirectory: join(work, 'renders') });
  const storageDirectory = join(work, 'assembled');
  const webBuilds = createWebBuilds({ storageDirectory });
  const executablePath = process.env.GAMEBRAIN_TEST_CHROMIUM;
  browser = await chromium.launch({ executablePath, chromiumSandbox: true });
  const page = await browser.newPage();
  await page.addScriptTag({ path: fileURLToPath(new URL('./scene.js', import.meta.url)) });
  const scenes = [], renders = new Map();
  for (const [i, label] of labels.entries()) {
    const id = 's' + (i + 1);
    const preview = await reviewMedia.retainRender(await render(page, work, i));
    renders.set(preview.id, { id: preview.id, title: label, preview });
    scenes.push({ id, label, renderId: preview.id, choices: [] });
  }
  scenes[0].choices = [{ label: 'Ring the bell', next: 's2' }, { label: 'Stay silent', next: 's3' }];
  scenes[0].timing = { next: 's3', mode: 'during', seconds: 5 };
  const graph = { title: 'Between Floors', opening: 's1', scenes };
  validateFilm(graph);
  const build = await assemblePlayableFilm({ graph, renders }, { webBuilds, reviewMedia }, build => build);
  await webBuilds.verify(build);
  await mkdir(output);
  await mkdir(join(output, 'media'));
  for (const file of build.files) {
    await copyFile(join(storageDirectory, build.id, file.path), join(output, file.path), constants.COPYFILE_EXCL);
  }
  console.log(join(output, 'index.html'));
} finally {
  try { await browser?.close(); } finally { await rm(work, { recursive: true, force: true, maxRetries: 3 }); }
}
