import assert from 'node:assert/strict';
import fs, { link, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readSelected } from '../src/source-files.mjs';
import { applyReviewedSource } from '../src/source-review.mjs';
import { matchesSourcePlan, proposeTogether, validateAssignments } from '../src/source-team.mjs';

const ids = ['gameplay-designer', 'menu-and-hud-specialist', 'controls-designer', 'game-writer'];
const assignment = (roleId, i) => ({ roleId, path: 'relay-' + i + '.js', instruction: 'Update file ' + i });
const answer = (i, after = 'const value = ' + (i + 1) + ';') => JSON.stringify({
  before: 'const value = ' + i + ';', after, summary: 'Relay tuning', check: 'Read the value.'
});
async function fixture(t, count = 2) {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-team-')));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const team = ids.slice(0, count).map(assignment);
  const paths = team.map(member => member.path);
  const files = paths.map(path => join(dir, path));
  const original = files.map((_, i) => '\uFEFF// private-' + i + '\r\nconst value = ' + i + ';\r\n');
  await Promise.all(files.map((file, i) => writeFile(file, original[i])));
  const selected = await readSelected(dir, paths, true, true);
  const propose = async (turn, context = { question: 'Update the relay.' }) =>
    (await proposeTogether(team, selected, context, turn ?? (async payload =>
      payload.teamReview ? 'Review the relay.' : answer(ids.indexOf(payload.assignment.specialist.id))))).data.sourceChange;
  const read = () => Promise.all(files.map(file => readFile(file, 'utf8')));
  return { dir, team, original, files, paths, selected, propose, read };
}

test('four independent builders run two at once, followed by a fresh read-only joint review', async t => {
  const { propose, selected, team } = await fixture(t, 4);
  const plan = { team, files: selected.map(item => item.file) };
  const context = { question: 'Keep the objective.', canvasOption: { title: 'Relay', decisions: ['Keep the day cycle.'] } };
  let active = 0;
  let peak = 0;
  let finished = 0;
  const result = await propose(async request => {
    if (request.teamReview) {
      assert.equal(finished, 4);
      assert.equal(active, 0);
      assert.equal(request.teamReview.reviewer.id, 'qa-playtest-lead');
      assert.deepEqual(request.teamReview.edits.map(item => item.path), team.map(item => item.path));
      assert.equal(request.proposeChange, undefined);
      assert.doesNotMatch(JSON.stringify(request), /private-/u);
      return 'Test all four values.';
    }
    const i = ids.indexOf(request.assignment.specialist.id);
    assert.deepEqual(request.canvasOption, context.canvasOption);
    assert.deepEqual(request.files, [{ path: team[i].path, source: selected[i].source }]);
    assert.equal(request.assignment.instruction, team[i].instruction);
    assert.equal(request.proposeChange, true);
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    finished++;
    return answer(i);
  }, context);
  assert.equal(peak, 2);
  assert.ok(matchesSourcePlan(result, plan));
  assert.equal(matchesSourcePlan({ ...result, changes: result.changes.slice(0, 2) }, plan), false);
  assert.equal(matchesSourcePlan(result, { ...plan, team: team.toReversed() }), false);
  assert.equal(matchesSourcePlan(result, { ...plan, files: plan.files.toReversed() }), false);
  assert.equal(matchesSourcePlan({ ...result, review: '' }, plan), false);
});

test('a missing edit drains the other turn, stops later builders and never requests review', async t => {
  const { propose, read, original } = await fixture(t, 4);
  let drained = false;
  let calls = 0;
  await assert.rejects(propose(async () => {
    if (++calls === 1) return JSON.stringify({ before: '', after: '', summary: 'Unsure', check: 'Look.' });
    await new Promise(resolve => setImmediate(resolve));
    drained = true;
    return answer(1);
  }), /Gameplay Designer.*No exact replacement/u);
  assert.equal(drained, true);
  assert.equal(calls, 2);
  await assert.rejects(propose(async request => request.teamReview ? ' ' : answer(ids.indexOf(request.assignment.specialist.id))), /QA lead review/u);
  assert.deepEqual(await read(), original);
});

test('team files have independent size limits and disallow overlapping names and hard links', async t => {
  const { dir, files, paths, team } = await fixture(t);
  for (const path of files) await writeFile(path, 'x'.repeat(9000));
  assert.equal((await readSelected(dir, paths, true, true)).length, 2);
  await assert.rejects(readSelected(dir, paths, true), /combined/u);
  const overlap = [team[0], { ...team[1], path: paths[0].toUpperCase() }];
  assert.throws(() => validateAssignments(overlap, overlap), /distinct/u);
  await link(files[1], join(dir, 'linked.js'));
  await assert.rejects(readSelected(dir, paths, true, true), /without links/u);
});

test('all files pass checks before writes, and both directions reject partially changed projects', async t => {
  const { dir, propose, original, files, paths, read } = await fixture(t);
  const sourceChange = await propose();
  const apply = change => applyReviewedSource(dir, { sourceChange: change });
  const undo = () => applyReviewedSource(dir, { sourceChange, sourceRestore: true });
  const invalid = await propose(async payload => payload.teamReview ? 'Test' :
    payload.assignment.path === paths[0] ? answer(0) : answer(1, 'const value = ;'));
  await assert.rejects(apply(invalid), /syntax/u);
  assert.deepEqual(await read(), original);
  assert.deepEqual((await readdir(dir)).sort(), paths);
  const expected = original.map((text, i) => text.replace('= ' + i, '= ' + (i + 1)));
  await writeFile(files[1], expected[1]);
  await assert.rejects(apply(sourceChange), /entire team edit/u);
  assert.deepEqual(await read(), [original[0], expected[1]]);
  await writeFile(files[1], original[1]);
  await apply(sourceChange);
  await apply(sourceChange);
  assert.deepEqual(await read(), expected);
  await writeFile(files[1], 'editor saved');
  await assert.rejects(undo(), /entire team edit/u);
  assert.deepEqual(await read(), [expected[0], 'editor saved']);
  await writeFile(files[1], expected[1]);
  await undo();
  await undo();
  assert.deepEqual(await read(), original);
});

for (const conflict of [false, true]) {
  test('a later write failure ' + (conflict ? 'preserves an intervening save' : 'restores earlier files'), async t => {
    const { dir, files, paths, propose, original, read } = await fixture(t);
    const sourceChange = await propose();
    const rename = fs.rename;
    const hook = t.mock.method(fs, 'rename', async (from, to) => {
      if (to !== files[1]) return rename(from, to);
      if (conflict) await writeFile(files[0], 'external save');
      throw new Error('Second rename interrupted.');
    });
    syncBuiltinESMExports();
    try {
      await assert.rejects(applyReviewedSource(dir, { sourceChange }), conflict ? /recovery.*relay-0/u : /Second rename/u);
      assert.deepEqual(await read(), [conflict ? 'external save' : original[0], original[1]]);
      assert.deepEqual((await readdir(dir)).sort(), paths);
    } finally {
      hook.mock.restore();
      syncBuiltinESMExports();
    }
  });
}
