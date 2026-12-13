import assert from 'node:assert/strict';
import fs, { link, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readSelected, suggestSourceFiles } from '../src/source-files.mjs';
import { assignedReview, coordinationReport, coordinationRequest, previewAssignmentReport, validateShortlist } from '../src/source-coordinator.mjs';
import { previewPlaytest } from '../src/browser-qa-plan.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { studioLead } from '../src/lead-review.mjs';
import { applyReviewedSource } from '../src/source-review.mjs';
import { checkCorrection, matchesSourcePlan, previewHashes, proposeTogether, validateAssignments } from '../src/source-team.mjs';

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

test('the lead can delegate only distinct roster roles on the pinned shortlist', async t => {
  const { dir, files, selected } = await fixture(t, 3);
  const plan = { question: 'Change the relay.', files: selected.map(item => item.file) };
  const { packet, format } = await coordinationRequest(dir, plan);
  const reversed = { ...plan, files: plan.files.toReversed() };
  assert.deepEqual((await coordinationRequest(dir, reversed)).packet, packet);
  assert.deepEqual(packet.shortlist.map(item => item.file), [1, 2, 3]);
  assert.equal(packet.shortlist[1].source, selected[1].source);
  assert.equal(packet.roster.includes('qa-playtest-lead'), false);
  assert.deepEqual(format.properties.work.items.properties.file.enum, [1, 2, 3]);
  const first = { file: 2, roleId: ids[0], instruction: 'First edit.' };
  const second = { file: 1, roleId: ids[1], instruction: 'Second edit.' };
  const report = work => coordinationReport(plan, JSON.stringify({ work, reason: 'Explain the split.' }));
  assert.throws(() => report([]), /stopped before assigning/u);
  for (const invalid of [{ file: 0 }, { file: 4 }, { file: '1' }, { file: 2 }, { roleId: ids[0] },
    { roleId: 'qa-playtest-lead' }, { roleId: 'not-a-role' }, { instruction: ' ' }]) {
    assert.throws(() => report([first, { ...second, ...invalid }]));
  }
  const receipt = report([first, second]).data.sourceDelegation;
  const other = coordinationReport(reversed, JSON.stringify({ work: [first, second], reason: 'Same edits.' }));
  assert.deepEqual(other.data.sourceDelegation.team, receipt.team);
  const review = { ...plan, leadTaskId: 'local-lead' };
  assert.deepEqual(assignedReview(review, receipt).files, [plan.files[1], plan.files[0]]);
  assert.throws(() => assignedReview(review, null), /no matching/u);
  assert.throws(() => assignedReview(review, { ...receipt, shortlist: plan.files.toReversed() }), /no matching/u);
  assert.throws(() => assignedReview(review, { ...receipt, team: [receipt.team[0], { ...receipt.team[1], path: 'other.js' }] }), /different/u);
  assert.throws(() => validateShortlist(plan.files.map(file => ({ ...file, bytes: 5000 }))), /12 KiB/u);
  await writeFile(files[2], 'changed after drafting');
  await assert.rejects(coordinationRequest(dir, plan), /shortlist changed/u);
});

async function previewComparison(t) {
  const { dir, paths, selected } = await fixture(t, 3);
  const { previewGoal } = previewPlaytest({ profile: 'phone', previewObjective: 'Tap Charge twice\nPress Enter',
    previewOutcome: 'log', previewExpected: 'Signal clear.', previewReady: 'Ready' });
  const plan = { question: 'Change the relay.', files: selected.map(item => item.file).toReversed(), previewGoal };
  const { packet, format } = await coordinationRequest(dir, plan);
  const comparisons = Object.fromEntries(paths.map((path, index) => [path, { roleId: ids[index],
    current: 'const value = ' + index + ';', required: 'const value = ' + (index + 1) + ';', edit: index !== 2 }]));
  return { dir, paths, plan, packet, format, comparisons };
}

test('plain playtest assignments are based on the approved source and one decision per file', async t => {
  const { paths, plan, packet, format, comparisons } = await previewComparison(t);
  assert.deepEqual(format.required, paths);
  assert.deepEqual(packet.playtest, { actions: [{ action: 'Tap Charge', count: 2 }, { action: 'Press Enter', count: 1 }],
    expectedLog: 'Signal clear.' });
  assert.equal(format.properties[paths[0]].properties.roleId.enum.includes('qa-playtest-lead'), false);
  const run = data => previewAssignmentReport(plan, packet, JSON.stringify(data), () => assert.fail('Unexpected second turn'));
  const result = await run(comparisons);
  assert.deepEqual(result.data.sourceDelegation.team.map(member => member.path), paths.slice(0, 2));
  assert.deepEqual(result.data.sourceDelegation.team[0].comparison, { before: 'const value = 0;', after: 'const value = 1;' });
  assert.match(result.answer, /relay-2.js · kept/u);
  const last = comparisons[paths[2]];
  for (const change of [{ current: 'absent' }, { required: last.current }, { required: 'x'.repeat(120) }, { current: 'a' }]) {
    const skipped = await run({ ...comparisons, [paths[2]]: { ...last, edit: true, ...change } });
    assert.match(skipped.answer, /relay-2.js · skipped/u);
    assert.deepEqual(skipped.data.sourceDelegation.team, result.data.sourceDelegation.team);
  }
  for (const change of [{ roleId: 'unknown' }, { current: null }, { required: 'x'.repeat(121) },
    { edit: 1 }, { path: 'surprise.js' }, { required: 'test\0bad' }]) {
    await assert.rejects(run({ ...comparisons, [paths[2]]: { ...last, ...change } }), /invalid comparison/u);
  }
  await assert.rejects(run({ ...comparisons, 'other.js': last }), /approved files/u);
  await assert.rejects(run({ ...comparisons, [paths[0]]: undefined }), /approved files/u);
  await assert.rejects(run({ ...comparisons, [paths[0]]: last }), /fewer than two/u);
  await assert.rejects(run({ ...comparisons, [paths[0]]: { ...comparisons[paths[0]], roleId: ids[1] } }), /different roster/u);
});

test('builders receive their own confirmed excerpt and repairs set the old excerpt aside', async t => {
  const { dir, paths, plan, packet, comparisons } = await previewComparison(t);
  const result = await previewAssignmentReport(plan, packet, JSON.stringify(comparisons));
  const { team } = result.data.sourceDelegation;
  const selected = await readSelected(dir, paths.slice(0, 2), true, true);
  const context = { question: plan.question };
  const review = await proposeTogether(team, selected, context, async request => {
    if (request.teamReview) return 'Play both changes together.';
    const index = paths.indexOf(request.assignment.path);
    const { line, excerpt, before, after } = request.verifiedMatch;
    assert.equal(line, 2);
    assert.equal(excerpt, selected[index].source);
    assert.ok(!JSON.stringify(request).includes('private-' + (1 - index)));
    assert.deepEqual({ before, after }, team[index].comparison);
    return answer(index);
  });
  const prior = review.data.sourceChange;
  await proposeTogether(team, selected, context, async request => {
    if (request.teamDiagnosis) return JSON.stringify({ file: 1, guidance: 'Adjust the first value.' });
    if (request.teamReview) return 'Check the fix.';
    assert.ok(request.correction);
    assert.equal(request.verifiedMatch, undefined);
    return answer(0, 'const value = 7;');
  }, { prior, tried: [previewHashes(prior)], feedback: { observedText: 'Still waiting.' } });
  const tampered = structuredClone(team);
  tampered[0].comparison.after = 'Other';
  assert.throws(() => validateAssignments(tampered, selected.map(row => row.file)), /different roster/u);
  const repeated = selected.map(item => ({ ...item, source: item.source.repeat(2) }));
  await assert.rejects(proposeTogether(team, repeated, context, () => assert.fail('Ambiguous match')), /no longer matches/u);
});

test('the lead can write general briefs once, restricted to marked files and the approved local model', async t => {
  const { dir, paths, plan, comparisons } = await previewComparison(t);
  comparisons[paths[1]].required = 'x'.repeat(120);
  async function planWith({ second = 2, switchModel = false, incomplete = false } = {}) {
    const calls = [];
    let job, result;
    const runner = createLocalTextRunner({
      jobs: { status: () => null, enqueue(input) { job = { ...input, status: 'queued' }; return job; },
        claim: () => job, finish(id, token, response) { result = response; } },
      backend: { provider: 'ollama', model: 'fixture',
        installedDigest: async () => (calls.length === 2 && switchModel ? 'e' : 'b').repeat(64),
        async complete(request) {
          calls.push(request);
          const briefs = { reason: 'Coordinate the signal changes.', work: [1, second].map((file, i) =>
            ({ file, roleId: ids[i], instruction: 'Adjust the relay setting.' })) };
          return { complete: calls.length === 1 || !incomplete,
            message: { role: 'assistant', content: JSON.stringify(calls.length === 1 ? comparisons : briefs) } };
        } }
    });
    await runner.queue({ requestId: 'c'.repeat(64), taskId: 'team', action: 'plan', workspace: dir, agentId: studioLead.id,
      context: { instructions: 'Plan the team.' }, input: { sourceCoordination: plan } });
    await runner.stop();
    assert.equal(calls.length, 2);
    const { roster, ...secondPacket } = JSON.parse(calls[1].messages[1].content);
    assert.ok(roster.includes(ids[0]));
    assert.deepEqual(JSON.parse(calls[0].messages[1].content), secondPacket);
    assert.deepEqual(calls[1].format.properties.work.items.properties.file.enum, [1, 2]);
    return result;
  }
  const general = await planWith();
  assert.equal(general.status, 'completed', general.answer);
  assert.match(general.answer, /general file briefs/u);
  assert.deepEqual(general.data.sourceDelegation.team.map(item => item.path), paths.slice(0, 2));
  assert.ok(general.data.sourceDelegation.team.every(item => !item.comparison));
  for (const [options, pattern] of [[{ second: 3 }, /outside its edit list/u], [{ switchModel: true }, /local model changed/u],
    [{ incomplete: true }, /no complete text/u]]) {
    const failed = await planWith(options);
    assert.equal(failed.status, 'failed');
    assert.match(failed.answer, pattern);
    assert.equal(failed.data, undefined);
  }
});

test('gameplay file suggestions are bounded metadata and skip generated folders and private names', async t => {
  const { dir } = await fixture(t, 2);
  for (const folder of ['src', 'node_modules', 'vendor', '.local', 'dist']) {
    await mkdir(join(dir, folder));
    await writeFile(join(dir, folder, 'gameplay.js'), 'example source');
  }
  for (const name of ['.env', 'private.js', 'export.mjs', 'smoke.gd', 'auth.json', 'api-key.js', 'package.json', 'config.js']) {
    await writeFile(join(dir, name), 'example source');
  }
  const result = await suggestSourceFiles(dir);
  assert.deepEqual(result.files.map(item => item.path).sort(), ['relay-0.js', 'relay-1.js', 'src/gameplay.js']);
  assert.doesNotMatch(JSON.stringify(result), /example source|private-/u);
  for (let i = 0; i < 10; i++) await writeFile(join(dir, 'control-' + i + '.js'), 'x'.repeat(2200));
  const more = await suggestSourceFiles(dir);
  assert.ok(more.files.length <= 6 && more.total <= 12288);
});

test('preview diagnosis isolates the edit, preserves other proposals and rejects repeated or out-of-scope repairs', async t => {
  const { propose, selected, team } = await fixture(t, 3);
  const prior = await propose();
  const correction = { prior, tried: [previewHashes(prior)], feedback: { firstFailed: 'expect text #relay | Online', observedText: 'Offline' } };
  const context = { question: 'Update three values.' };
  const calls = [];
  const turn = async payload => {
    calls.push(payload);
    if (payload.teamDiagnosis) return JSON.stringify({ file: 2, guidance: 'Restore the second cue.' });
    if (payload.teamReview) return 'Test the combined interaction.';
    return answer(1, 'const value = 8;');
  };
  const { data } = await proposeTogether(team, selected, context, turn, correction);
  const result = data.sourceChange;
  assert.equal(calls.length, 3);
  assert.equal(calls[0].teamDiagnosis.edits.length, 3);
  assert.equal(calls[0].teamDiagnosis.failedCheck.observedText, 'Offline');
  assert.equal(calls[1].assignment.specialist.id, team[1].roleId);
  assert.equal(calls[1].files[0].source, selected[1].source);
  assert.equal(calls[1].correction.previous.after, prior.changes[1].after);
  assert.doesNotMatch(JSON.stringify(calls[1]), /private-0|relay-2/u);
  assert.equal(calls[2].teamReview.edits.length, 3);
  assert.deepEqual(result.changes[0], prior.changes[0]);
  assert.deepEqual(result.changes[2], prior.changes[2]);
  assert.equal(result.diagnosis.index, 1);
  const altered = structuredClone(result);
  altered.changes[2].after = 'unexpected';
  assert.throws(() => checkCorrection(altered, correction), /outside/u);
  await assert.rejects(proposeTogether(team, selected, context, turn,
    { ...correction, tried: [previewHashes(result), ...correction.tried] }), /repeats a failed preview/u);
  for (const file of [0, -1, 4, '1']) {
    await assert.rejects(proposeTogether(team, selected, context, async () => JSON.stringify({ file, guidance: 'Hold.' }), correction),
      /stopped the repair|outside this team/u);
  }
});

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

test('an empty-file proposal gets one isolated correction and a second erasure stops the team', async t => {
  const { propose, selected, read, original } = await fixture(t);
  const blank = after => JSON.stringify({ before: selected[0].source, after, summary: 'Erase it', check: 'Check' });
  const calls = [];
  const first = async request => {
    calls.push(request);
    if (request.teamReview) return 'Check two values.';
    if (request.assignment.path === selected[1].file.path) return answer(1);
    return request.retryEmptyFile ? answer(0) : blank('');
  };
  const result = await propose(first);
  assert.deepEqual(result.changes.map(edit => edit.attempts), [2, 1]);
  assert.equal(calls.length, 4);
  assert.equal(calls[2].retryEmptyFile, true);
  assert.deepEqual(calls[2].files, calls[0].files);
  assert.equal(calls[3].teamReview.edits[0].after, 'const value = 1;');
  let attempts = 0;
  await assert.rejects(propose(async request => {
    assert.equal(request.teamReview, undefined);
    if (request.assignment.path === selected[1].file.path) return answer(1);
    attempts++;
    return blank(' \n');
  }), /leave the file empty/u);
  assert.equal(attempts, 2);
  assert.deepEqual(await read(), original);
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
  }), /Gameplay Designer.*No exact replacement.*Unsure.*Suggested check: Look\./su);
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
