// A rehearsal with synthetic data. No production importer or Director state.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { openStudio } from '../src/studio-store.mjs';
import { maxStoryboardShots } from '../src/storyboard-store.mjs';
import { clipTimes } from '../src/content-store.mjs';

const bytes = await readFile(new URL('../fixtures/film/director/sequence.json', import.meta.url));
const note = JSON.parse(await readFile(new URL('../fixtures/film/director/return.json', import.meta.url)));
const digest = data => createHash('sha256').update(data).digest('hex');
const encode = data => Buffer.from(JSON.stringify(data));
const exact = (data, fields) => assert.deepEqual(Object.keys(data).sort(), fields.split(' ').sort());
const opaque = value => assert.match(value, /^[a-z][a-z0-9_]{1,47}$/u);

function readSnapshot(data) {
  const seq = JSON.parse(data);
  exact(seq, 'schema project sequence revision fps format placements');
  assert.equal(seq.schema, 'director.sequence/1');
  for (const id of [seq.project, seq.sequence, seq.revision]) opaque(id);
  assert.deepEqual(seq.fps, { numerator: 24, denominator: 1 });
  assert.ok(['16:9', '9:16'].includes(seq.format));
  assert.ok(Array.isArray(seq.placements) && seq.placements.length && seq.placements.length <= maxStoryboardShots,
    'Ask for an explicitly approved subset');
  const starts = new Map();
  const boundaries = [0];
  let frame = 0;
  for (const item of seq.placements) {
    exact(item, 'placement shot frames title picture sound');
    opaque(item.placement);
    opaque(item.shot);
    assert.ok(!starts.has(item.placement), 'Duplicate placement');
    assert.ok(Number.isInteger(item.frames) && item.frames > 0 && item.frames <= 1440);
    for (const [field, limit] of [['title', 80], ['picture', 380], ['sound', 240]]) {
      assert.equal(typeof item[field], 'string');
      assert.ok(item[field].length <= limit && (field === 'sound' || item[field].trim()));
    }
    starts.set(item.placement, frame);
    frame += item.frames;
    boundaries.push(Math.round(frame * 1000 / 24));
  }
  return { seq, sha256: digest(data), starts, boundaries };
}

// The receipt is kept locally. Its storyboard and version tokens are opaque,
// unrelated to SQLite IDs, filenames or the mutable Director edit counter.
function receiveReview(snapshot, receipt, message, accepted) {
  exact(message, 'schema note project sequence revision sha256 storyboard version review placement shot offset text');
  assert.equal(message.schema, 'gamebrain.review/1');
  opaque(message.note);
  for (const field of ['project', 'sequence', 'revision']) assert.equal(message[field], snapshot.seq[field], field);
  for (const field of ['storyboard', 'version', 'review']) assert.equal(message[field], receipt[field], field);
  assert.equal(message.sha256, snapshot.sha256);
  assert.equal(receipt.sha256, snapshot.sha256);
  const item = snapshot.seq.placements.find(p => p.placement === message.placement);
  assert.ok(item && item.shot === message.shot, 'Wrong shot or placement');
  assert.ok(Number.isInteger(message.offset) && message.offset >= 0 && message.offset < item.frames, 'Outside shot');
  assert.ok(typeof message.text === 'string' && message.text.trim());
  if (accepted.has(message.note)) assert.deepEqual(message, accepted.get(message.note));
  else accepted.set(message.note, structuredClone(message));
  return snapshot.starts.get(item.placement) + message.offset;
}

test('Director A/B/A uses a placement-specific review on frame 127 of the frozen revision', () => {
  const saved = readSnapshot(bytes);
  const receipt = { storyboard: 'sb_v8u', version: 'v03', review: 'rv_j2r', sha256: digest(bytes) };
  const accepted = new Map();
  assert.deepEqual(saved.boundaries, [0, 2000, 5000, 6500]);
  const receive = message => receiveReview(saved, receipt, message, accepted);
  assert.equal(receive(note), 127);
  assert.equal(receive(note), 127);
  for (const changes of [{ shot: 'sh_p7d' }, { placement: 'unknown' }, { offset: 36 }, { offset: -1 },
    { offset: 2.5 }, { project: 'other' }, { sequence: 'other' }, { version: 'v04' }, { storyboard: 'other' },
    { review: 'other' }, { sha256: '0'.repeat(64) }, { text: 'Changed under the same ID' }, { path: 'private' }]) {
    assert.throws(() => receive({ ...note, ...changes }));
  }
  const later = JSON.parse(bytes);
  later.revision = 'r05';
  later.placements.unshift(later.placements.pop());
  const next = readSnapshot(encode(later));
  assert.equal(next.starts.get(note.placement), 0);
  assert.throws(() => receiveReview(next, receipt, note, accepted), /revision/u);
  assert.equal(accepted.size, 1);
  assert.equal(accepted.get(note.note).revision, 'r04');
  assert.equal(receive(note), 127);
});

test('Director timing uses cumulative boundaries and never stretches sub-100 ms shots to fit the cut editor', () => {
  const micro = JSON.parse(bytes);
  for (const item of micro.placements) item.frames = 1;
  const { boundaries, seq } = readSnapshot(encode(micro));
  assert.deepEqual(boundaries, [0, 42, 83, 125]);
  assert.deepEqual(seq.placements.map(p => p.frames), [1, 1, 1]);
  for (let i = 1; i < boundaries.length; i++) {
    assert.throws(() => clipTimes({ start: String(boundaries[i - 1] / 1000), end: String(boundaries[i] / 1000) }), /0\.1 seconds/u);
  }
  for (const change of [
    s => { s.placements[2].placement = s.placements[0].placement; },
    s => { s.placements[0].frames = 0; }, s => { s.placements[1].frames = 1441; },
    s => { s.placements[0].prompt = 'do not export'; }, s => { s.placements[0].media = 'local'; },
    s => { s.placements[1].picture = 'x'.repeat(381); }, s => { s.credentials = {}; },
    s => { s.placements = Array.from({ length: 13 }, (_, i) => ({ ...s.placements[0], placement: 'plc_' + i })); }
  ]) {
    const bad = JSON.parse(bytes);
    change(bad);
    assert.throws(() => readSnapshot(encode(bad)));
  }
});

test('the private Studio preserves local edits and reports a cue conflict before accepting a reordered sequence', t => {
  const studio = openStudio(':memory:');
  t.after(() => studio.close());
  const { projectId } = studio.startIdea({ media: 'film', title: 'The Lift', requestId: randomUUID(),
    creator: 'Fixture', description: 'One silent elevator.', brief: 'Wait for the bell.' });
  // Only a metadata stand-in for shot A. No borrowed media or generation.
  const asset = studio.library.save(null, { title: 'Lift wide', label: 'Take one' }, {
    id: randomUUID(), filename: 'wide.mp4', kind: 'video', preview: 'video/mp4', size: 1, sha256: 'a'.repeat(64)
  });
  studio.library.pin(projectId, asset.assetId, asset.versionId);
  const boards = studio.storyboards;
  const receipt = new Map();
  const placementIds = new Map();
  const read = () => boards.get(projectId, board);
  const initial = readSnapshot(bytes);
  const board = randomUUID();
  let pending;
  function stage(data, interruptAt) {
    const incoming = readSnapshot(data);
    const { project, sequence, revision, placements } = incoming.seq;
    const key = [project, sequence, revision].join('/');
    if (receipt.has(key)) {
      assert.equal(receipt.get(key).sha256, incoming.sha256, 'Changed bytes under one revision');
      return 'unchanged';
    }
    if (receipt.size) {
      assert.equal(project, initial.seq.project);
      assert.equal(sequence, initial.seq.sequence);
      const local = read();
      const conflicts = placements.filter(p => {
        const original = initial.seq.placements.find(item => item.placement === p.placement);
        const shot = local.shots.find(s => s.id === placementIds.get(p.placement));
        return !original || !shot || (shot.notes !== original.sound && p.sound !== original.sound && shot.notes !== p.sound);
      });
      return conflicts.map(p => p.placement);
    }
    // Simulate a stopped worker between two commits. Keep the source identity,
    // reserved IDs and exact partial board for the duration of this rehearsal.
    if (pending) {
      assert.equal(pending.sha256, incoming.sha256, 'Another revision is still being staged');
      assert.deepEqual(read(), pending.board, 'Review the local edit before resuming');
    } else {
      boards.create(projectId, { requestId: board, title: 'Shaft', intent: 'Wait for the bell.',
        format: incoming.seq.format === '16:9' ? 'landscape' : 'portrait' });
      pending = { sha256: incoming.sha256, board: read() };
      for (const p of placements) placementIds.set(p.placement, randomUUID());
    }
    for (const p of placements) {
      const id = placementIds.get(p.placement);
      if (pending.board.shots.some(s => s.id === id)) continue;
      if (interruptAt === p.placement) throw new Error('Interrupted');
      boards.update(projectId, board, 'add', id, { expected: String(pending.board.version), title: p.title, picture: p.picture,
        notes: p.sound, ...(p.shot === 'sh_w4f' && { videoId: asset.versionId, start: '0', end: String(p.frames / 24) }) });
      pending.board = read();
    }
    receipt.set(key, incoming);
    pending = undefined;
    return 'staged';
  }
  assert.throws(() => stage(bytes, 'plc_j4r'), /Interrupted/u);
  const partial = read();
  assert.equal(partial.shots.length, 1);
  assert.throws(() => stage(encode(initial.seq)), /still being staged/u);
  assert.equal(stage(bytes), 'staged');
  const first = read();
  assert.equal(first.shots[0].id, partial.shots[0].id);
  assert.equal(first.version, 4);
  assert.deepEqual(first.shots.map(s => s.video?.end ?? null), [2000, null, 1500]);
  assert.notEqual(first.shots[0].id, first.shots[2].id);
  // Translate a note on the third local row back through its placement,
  // never through the repeated footage or the user-visible shot title.
  const selected = boards.shot(projectId, board, first.version, first.shots[2].id);
  const source = initial.seq.placements.find(p => placementIds.get(p.placement) === selected.shot.id);
  const { project, sequence, revision } = initial.seq;
  const target = { storyboard: 'sb_v8u', version: 'v03', review: 'rv_j2r', sha256: initial.sha256 };
  const returned = { schema: 'gamebrain.review/1', note: 'nt_q9c', project, sequence, revision, ...target,
    placement: source.placement, shot: source.shot, offset: 7, text: 'Let the bell ring just as the doors begin to open.' };
  assert.deepEqual(returned, note);
  assert.equal(receiveReview(initial, target, returned, new Map()), 127);
  assert.throws(() => studio.content.fromStoryboard(projectId, board, first.version), /pinned footage/u);
  const mid = first.shots[1];
  boards.update(projectId, board, 'save', mid.id, { expected: String(first.version), title: mid.title, picture: mid.picture, notes: 'Keep the hum.' });
  const edited = read();
  assert.equal(stage(bytes), 'unchanged');
  assert.equal(stage(bytes), 'unchanged');
  const later = JSON.parse(bytes);
  later.placements[1].sound = 'Let the bell ring.';
  assert.throws(() => stage(encode(later)), /Changed bytes/u);
  later.revision = 'r05';
  later.placements.unshift(later.placements.pop());
  assert.deepEqual(stage(encode(later)), ['plc_j4r']);
  assert.equal(boards.list(projectId).length, 1);
  assert.deepEqual(read(), edited);
  assert.equal(edited.shots[1].notes, 'Keep the hum.');
  assert.equal(studio.missions.list(projectId).length, 0);
  assert.equal(studio.catalog().length, 0);
});
