import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { createReviewMedia } from '../src/review-media.mjs';
import { blockingPlan, cameraWords, cameraShots, timingWords } from '../src/shot-timing.mjs';
import { rehearsalFilters, renderShotPreview } from '../src/shot-preview.mjs';

const scene = { width: 160, height: 90, format: 'landscape', preview: { type: 'video/mp4' },
  blender: { startFrame: 7, endFrame: 18, frames: 12, fps: 24, cuts: [{ frame: 7 }, { frame: 10 }, { frame: 16 }] } };
const choose = (extension, first = '10') => ({ extension, first, duration: '4' });

test('a timing study uses exactly one camera and distinguishes focal length from camera travel', () => {
  assert.deepEqual(cameraShots(scene).map(s => [s.first, s.count, s.sourceOffset]), [[7, 3, 0], [10, 6, 3], [16, 3, 9]]);
  assert.throws(() => blockingPlan(scene, choose('head', '9')));
  assert.throws(() => blockingPlan(scene, { ...choose('tail'), duration: '3' }));
  assert.throws(() => blockingPlan(scene, { ...choose('tail'), duration: '31' }));
  assert.throws(() => blockingPlan(scene, choose('toString')));
  assert.throws(() => cameraShots({ ...scene, blender: { ...scene.blender, cuts: [{ frame: 7 }, { frame: 7 }] } }));
  assert.equal(cameraWords(blockingPlan(scene, choose('tail')).camera), '');
  const travel = Array.from({ length: 12 }, (_, i) => [i < 3 ? 0 : i-3, 0, 0, 0]);
  const moving = { ...scene, blender: { ...scene.blender, movement: travel, lenses: Array(12).fill(42) } };
  const plan = blockingPlan(moving, choose('tail'));
  assert.match(cameraWords(plan.camera), /right.*42 mm/u);
  assert.match(timingWords(plan), /0\.25 s.*3\.75 s/u);
  assert.throws(() => rehearsalFilters({ ...plan, before: '0,noise' }));
  const zoom = { ...scene, blender: { ...scene.blender, movement: Array(12).fill([0, 0, 0, 0]), lenses: travel.map(([x]) => 42-x) } };
  assert.match(cameraWords(blockingPlan(zoom, choose('head')).camera), /position fixed.*42 mm.*37 mm/u);
  assert.equal(blockingPlan({ ...scene, blender: { ...scene.blender, fps: 24000 / 1001 } }, choose('ease')).rate, 24);
});

test('hold or stretch only the chosen frames, excluding both neighboring camera cuts', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-timing-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const reviewMedia = createReviewMedia({ storageDirectory: join(root, 'preview') });
  const execute = promisify(execFile);
  const probe = process.env.GAMEBRAIN_FFPROBE || 'ffprobe';
  const ffmpeg = args => execute(process.env.GAMEBRAIN_FFMPEG || 'ffmpeg', ['-nostdin', '-loglevel', 'error', ...args],
    { windowsHide: true, timeout: 15000, encoding: 'buffer' });
  const available = await Promise.all([ffmpeg(['-encoders']), execute(probe, ['-version'])]).catch(() => null);
  if (!available || !available[0].stdout.includes('libx264')) {
    if (process.env.GAMEBRAIN_TEST_FFMPEG === '1') assert.fail('Install FFmpeg, FFprobe and libx264.');
    return t.skip('Optional FFmpeg with libx264 and ffprobe.');
  }
  const input = join(root, 'cuts.mp4');
  // Each frame has a unique grayscale. The middle cut spans values 70 through 145.
  await ffmpeg(['-f', 'lavfi', '-i', 'nullsrc=s=160x90:r=24,geq=lum=25+15*N:cb=128:cr=128',
    '-frames:v', '12', '-c:v', 'libx264', '-crf', '0', '-pix_fmt', 'yuv420p', input]);
  const source = await reviewMedia.retainRender(input);
  for (const extension of ['head', 'tail', 'ease']) {
    const plan = blockingPlan(scene, choose(extension));
    const { data: { shotPreview: result } } = await renderShotPreview({ plan, source, signature: 'fixture' },
      { ffmpeg, probe, scratchRoot: root, reviewMedia });
    const { stdout } = await ffmpeg(['-i', join(root, 'preview', result.preview.id), '-vf', 'scale=2:2:flags=area',
      '-pix_fmt', 'yuv420p', '-f', 'rawvideo', '-']);
    assert.equal(stdout.length, 96 * 6);
    for (let i = 0; i < 96; i++) {
      const index = Math.max(0, Math.min(5, Math.floor((i-plan.before) * 6 / plan.active)));
      assert.ok(Math.abs(stdout[6*i] - 70 - 15 * index) <= 2, `${extension} at ${i}, got ${stdout[6*i]}`);
    }
  }
});
