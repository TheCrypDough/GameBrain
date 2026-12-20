import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveCanvasFeed } from '../src/live-canvas-page.mjs';

function feed(body, kind = 'handoff') {
  const post = { id: 'sample', kind, author: 'Editor', body, created_at: '2026-12-20T12:00:00Z' };
  return liveCanvasFeed('studio', { recent: [post] }, [], {}).posts;
}

test('a crew reply can be checked against both frame origins without rewriting the advice', () => {
  const text = 'Sound cue enters at frame 45 (0:09), timed with hand movement.';
  const post = feed(text);
  assert.ok(post.includes(text));
  assert.match(post, /Check timing · Frame 45/u);
  assert.match(post, /24<\/th><td>1\.875 s<\/td><td>1\.833 s/u);
  assert.match(post, /29\.97<\/th><td>1\.502 s<\/td><td>1\.468 s/u);
  assert.doesNotMatch(feed(text, 'brief'), /lc-frame-check/u);
});

test('only bounded numbered frames get examples, including zero and repeated references', () => {
  const post = feed('Frame 0. At FRAME #0 compare the first sound.');
  assert.equal(post.match(/lc-frame-check/gu).length, 1);
  assert.ok(post.includes('0.000 s'));
  assert.doesNotMatch(post, /Start at 1|-[\d.]+ s/u);
  assert.equal(feed('Frame 127, frame 7, frame 48 and frame 33').match(/lc-frame-check/gu).length, 3);
  assert.doesNotMatch(feed('A keyframe 5, 45 frames, frame rate 24, frame 3.5, frame 1,000, frame 9s, frame 123456789.'), /lc-frame-check/u);
});
