import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { roleSkill } from '../src/role-skills.mjs';
import { opinionOffer, opinionLines, secondOpinion } from '../src/skill-opinion.mjs';
import { specialistConsultant, specialistTeams, studioLeadership } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const hud = 'menu-and-hud-specialist';
const controls = 'controls-designer';
const question = 'Why does Back close the store AND trigger a roll?';
const answer = 'Return focus to the selected item on reopen.';
const focus = 'Does that stop the accidental roll while I hold Back?';
const result = {
  question: 'Does restoring focus consume the held button?',
  requirement: 'Q1', claim: 'A1',
  attempt: 'Hold Back through closing. Count rolls before release and on the next press.'
};

async function room(t) {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-opinion-')));
  const store = openStudio(':memory:');
  const { missions, missions: { consultations: chat } } = store;
  const calls = [];
  let response;
  const backend = {
    provider: 'ollama', model: 'fixture:reviewer',
    async installedDigest() { return 'a'.repeat(64); },
    async complete(req) {
      calls.push(structuredClone(req));
      const content = req.format && typeof response === 'object'
        ? JSON.stringify(Object.fromEntries(req.format.required.map(key => [key, response[key]])))
        : response;
      return { complete: true, message: { role: 'assistant', content } };
    }
  };
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } },
    localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend }) });
  const worker = createMissionWorker({ missions, runner, interval: 0 });
  t.after(async () => { await runner.stop(); store.close(); await rm(workspace, { recursive: true, force: true }); });
  const setup = { title: 'The blue lift', media: 'game', creator: 'Studio', description: 'An unrelated scene.' };
  const id = store.createProject(setup);
  const setScope = (project, mode) => missions.saveScope(project,
    { workspace, mode, agentIds: [specialistConsultant.id], actions: ['plan'] });
  const scopeId = setScope(id, 'yolo');
  const finish = async text => {
    response = text;
    assert.ok(await worker.tick());
    await runner.stop();
    assert.ok(await worker.tick());
  };
  const ask = async (role, message, reply) => {
    const sent = chat.ask(id, role, { id: randomUUID(), message, scopeId });
    await finish(reply);
    return sent;
  };
  const fields = ({ offer }) => ({ id: randomUUID(), scopeId, message: focus, reviewId: offer.id, reviewStamp: offer.stamp });
  const messages = role => chat.thread(id, role, 1).messages;
  return { calls, id, setup, fields, chat, store, runner, worker, ask, finish, messages, setScope, scopeId };
}

test('each of the 170 callable specialists hands one proposal to a different named colleague', () => {
  const all = [...studioLeadership, ...specialistTeams.flatMap(t => [t.lead, ...t.specialists])];
  assert.equal(all.length, 170);
  for (const { id } of all) {
    const source = { author: id, id: randomUUID(), question, answer, missionId: randomUUID() };
    const method = roleSkill(id);
    const reviewer = method.peerId;
    const args = { projectId: 'one', scopeId: 'current', reviewer, source, settings: { specialistGuides: [] }, decisions: [] };
    const offer = opinionOffer(args);
    assert.notEqual(reviewer, id);
    assert.ok(all.some(r => r.id === reviewer));
    assert.equal(offer.check, method.check);
    assert.equal(offer.handoff, method.handoff);
    assert.throws(() => opinionOffer({ ...args, reviewer: id }), /suggested colleague/u);
    for (const diff of [{ answer: answer + '!' }, { question: question + '?' }, { missionId: randomUUID() }]) {
      assert.notEqual(opinionOffer({ ...args, source: { ...source, ...diff } }).stamp, offer.stamp);
    }
    assert.notEqual(opinionOffer({ ...args, settings: { specialistGuides: [{ id: 'updated' }] } }).stamp, offer.stamp);
  }
});

test('quotation choices preserve the original words even with duplicate or very long passages', () => {
  assert.deepEqual(opinionLines('Two. Two. Three?\n\nLast!', 'Q'), {
    Q1: 'Two.', Q2: 'Two.', Q3: 'Three?', Q4: 'Last!'
  });
  const passage = ('Hold for 2.5 seconds. \r\n').repeat(15) + 'Fermata!';
  const lines = opinionLines(passage, 'A');
  assert.equal(Object.keys(lines).length, 12);
  assert.equal(lines.A12, ('Hold for 2.5 seconds. \r\n').repeat(4) + 'Fermata!');
  assert.ok(Object.values(lines).every(line => passage.includes(line)));
  assert.deepEqual(opinionLines('   ', 'A'), {});
});

test('the linked reviewer receives only the selected exchange, live decisions and their own method', async t => {
  const { id, ask, store, chat, messages, fields, calls, finish } = await room(t);
  store.postBrief(id, { id: randomUUID(), brief: 'Secret docks of the north.' });
  await ask(controls, 'Confidential remap?', 'Right stick only.');
  const source = await ask(hud, question, answer);
  const decision = { id: randomUUID(), title: 'Keep Back', outcome: 'accepted',
    direction: 'Keep one control for both actions.', rationale: 'One hand play.' };
  store.projectDecisions.record(id, decision);
  const preview = chat.previewOpinion(id, controls, source.id);
  assert.equal(preview.offer.missionId, source.missionId);
  assert.equal(preview.offer.answer, answer);
  // Activity since the preview must never silently select a different reply.
  await ask(hud, 'Whose room?', 'A different answer.');
  const request = fields(preview);
  const sent = chat.ask(id, controls, request);
  assert.deepEqual(chat.ask(id, controls, request), sent);
  for (const patch of [{ message: 'Other focus' }, { reviewStamp: '4'.repeat(64) }, { reviewId: randomUUID() }]) {
    assert.throws(() => chat.ask(id, controls, { ...request, ...patch }), /already submitted/u);
  }
  assert.throws(() => chat.ask(id, controls, { id: request.id, scopeId: request.scopeId, message: focus }), /submitted/u);
  assert.equal(messages(controls).length, 2);
  await finish(result);
  assert.equal(calls.length, 5);
  const first = calls.at(-2);
  assert.equal(first.digest, 'a'.repeat(64));
  assert.equal(first.structured, true);
  assert.deepEqual(first.format.required, ['requirement', 'attempt']);
  const requestData = { projectDecisions: [decision], originalQuestion: { Q1: question }, reviewFocus: focus };
  assert.deepEqual(JSON.parse(first.messages[1].content), requestData);
  assert.ok(!JSON.stringify(first).includes(answer));
  assert.ok(!JSON.stringify(calls.at(-1)).includes(result.attempt));
  const last = calls.at(-1);
  assert.equal(last.digest, 'a'.repeat(64));
  assert.equal(last.structured, true);
  const [system, user] = last.messages;
  assert.ok(system.content.includes(roleSkill(controls).steps[0]));
  assert.ok(first.messages[0].content.includes(roleSkill(controls).steps[0]));
  assert.deepEqual(last.format.required, ['claim', 'question']);
  assert.deepEqual(JSON.parse(user.content), {
    ...requestData, originalCheck: roleSkill(hud).check, proposedAnswer: { A1: answer }, suggestedHandoff: roleSkill(hud).handoff
  });
  assert.doesNotMatch(JSON.stringify(last), /Secret docks|Confidential remap|Right stick|Whose room|different answer|blue lift/iu);
  const saved = messages(controls).at(-1);
  assert.equal(saved.run_state, 'completed');
  assert.equal(saved.answer, 'Check · ' + result.question + '\n\nTry · ' + result.attempt);
  assert.deepEqual(JSON.parse(saved.opinion_evidence), { requirement: question, claim: answer });
  assert.equal(saved.shared_at, null);
  assert.equal(messages(hud)[0].shared_at, null);
  assert.equal(messages(hud)[0].answer, answer);
  assert.deepEqual(JSON.parse(saved.opinion), preview.offer);
  assert.throws(() => chat.previewOpinion(id, roleSkill(controls).peerId, sent.id), /completed reply/u);
  chat.share(id, controls, sent.id);
  assert.notEqual(messages(controls).at(-1).shared_at, null);
  assert.equal(messages(hud)[0].shared_at, null);
});

test('review receipts reject other projects, recipients, incomplete jobs and changed review settings', async t => {
  const { id, ask, store, chat, setScope, scopeId, setup, fields, worker, messages, finish, calls } = await room(t);
  const source = await ask(hud, question, answer);
  const other = store.createProject({ ...setup, title: 'Other' });
  const otherScope = setScope(other, 'yolo');
  const preview = () => chat.previewOpinion(id, controls, source.id);
  const form = fields(preview());
  assert.throws(() => chat.previewOpinion(other, controls, source.id), /completed reply/u);
  assert.throws(() => chat.ask(other, controls, { ...form, scopeId: otherScope }), /completed reply/u);
  assert.throws(() => chat.ask(id, hud, form), /suggested colleague/u);
  assert.throws(() => chat.ask(id, controls, { ...form, panel: 'open' }), /Preview/u);
  assert.throws(() => chat.ask(id, controls, { ...form, reviewStamp: undefined }), /Preview/u);
  assert.throws(() => chat.ask(id, controls, { ...form, message: ' '.repeat(16) }));
  assert.throws(() => chat.ask(id, controls, { ...form, message: 'A'.repeat(481) }));
  const changed = /review settings changed/u;
  chat.changeModel(id, controls, { id: 'new', model: 'local', provider: 'ollama', digest: 'd'.repeat(64) });
  assert.throws(() => chat.ask(id, controls, form), changed);
  chat.changeModel(id, controls);
  store.projectDecisions.record(id, { id: randomUUID(), title: 'Roll', outcome: 'accepted',
    direction: 'Use Back.', rationale: 'Keep the test simple.' });
  assert.throws(() => chat.ask(id, controls, form), changed);
  assert.equal(messages(controls).length, 0);
  const pending = fields(preview());
  const restricted = setScope(id, 'mission');
  assert.throws(() => chat.ask(id, controls, { ...pending, scopeId: restricted }), changed);
  const approved = { ...fields(preview()), scopeId: restricted };
  const chosen = chat.ask(id, controls, approved);
  assert.equal(messages(controls)[0].state, 'draft');
  const draft = chat.ask(id, hud, { id: randomUUID(), scopeId: restricted, message: question });
  assert.throws(() => chat.previewOpinion(id, controls, draft.id), /completed reply/u);
  assert.equal(await worker.tick(), false);
  const { missions } = store;
  const details = missions.details(id, chosen.missionId);
  assert.equal(JSON.parse(details.consultation.opinion).question, question);
  assert.throws(() => missions.authorize(id, chosen.missionId, 'mission', 'wrong-key'), /scope or task list/u);
  assert.equal(await worker.tick(), false);
  const prior = calls.length;
  missions.authorize(id, chosen.missionId, 'mission', details.reviewKey);
  await finish(result);
  assert.equal(calls.length, prior + 2);
  assert.equal(messages(controls)[0].run_state, 'completed');
  assert.equal(messages(hud).at(-1).state, 'draft');
});

test('a signed-in creator previews, cancels and sends one review on a phone without sharing the source',
  { skip: !process.env.GAMEBRAIN_TEST_CHROMIUM }, async t => {
    const { chromium } = await import('playwright-core');
    const { id, store, ask, runner, finish, messages } = await room(t);
    const author = 'film-director';
    const colleague = roleSkill(author).peerId;
    const reviewNote = 'How can we hide the final reaction in one moving take?';
    const earlier = 'A <script>silhouette</script> behind the curtain. ' + 'x'.repeat(100);
    const original = await ask(author, 'One uninterrupted view. Can the other actor see her?', earlier);
    const key = randomUUID();
    const app = createStudioServer({ store, accessKey: key, runner }).listen(0, '127.0.0.1');
    let browser;
    t.after(async () => {
      await browser?.close();
      await new Promise(resolve => app.close(resolve));
    });
    await once(app, 'listening');
    const origin = 'http://127.0.0.1:' + app.address().port;
    const directory = origin + '/studio/projects/' + id + '/team/';
    const path = directory + colleague + '/opinion';
    const address = path + '?reply=' + original.id;
    assert.equal((await fetch(address, { redirect: 'manual' })).status, 303);
    const login = await fetch(origin + '/studio/sign-in', { method: 'POST', redirect: 'manual',
      headers: { Origin: origin }, body: new URLSearchParams({ key }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const [name, value] = cookie.split('=');
    const headers = { Origin: origin, Cookie: cookie };
    for (const bad of [address + '&reply=' + original.id, address + '&page=2', path + '?reply=invalid']) {
      const res = await fetch(bad, { headers, redirect: 'manual' });
      assert.equal(res.status, 400);
    }
    const injected = await fetch(path, { method: 'POST', headers, redirect: 'manual',
      body: new URLSearchParams({ id: randomUUID(), message: 'Change', reviewId: original.id,
        reviewStamp: 'e'.repeat(64), answer: 'Replace the original' }) });
    assert.equal(injected.status, 400);
    browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    const page = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    page.setDefaultTimeout(8000);
    const issues = [];
    page.on('pageerror', e => issues.push(e.message));
    page.on('request', req => { if (new URL(req.url()).origin !== origin) issues.push(req.url()); });
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(directory + author);
    const invite = page.locator('a[href*="/opinion?reply="]');
    await invite.tap();
    await page.waitForURL(address);
    const form = page.locator('form[action$="/opinion"]');
    assert.ok((await page.locator('body').innerText()).includes(earlier));
    assert.equal(await page.locator('section.panel script').count(), 0);
    await page.locator('summary').filter({ hasText: 'What goes to the local model' }).tap();
    assert.ok((await page.locator('body').innerText()).includes('Other messages'));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(messages(colleague).length, 0);
    await form.getByText('Cancel').tap();
    await page.waitForURL(directory + author + '?page=1#message-' + original.id);
    assert.equal(messages(colleague).length, 0);
    await invite.tap();
    await page.waitForURL(address);
    await form.locator('[name=message]').fill(reviewNote);
    await form.locator('button.action').tap();
    await page.waitForURL(directory + colleague + '#message-*');
    const only = messages(colleague);
    assert.equal(only.length, 1);
    assert.equal(only[0].body, reviewNote);
    assert.ok(JSON.parse(only[0].opinion).answer === earlier);
    const response = { question: 'Could the silhouette in A1 reveal the movement mentioned in Q2?',
      requirement: 'Q1', claim: 'A1', attempt: 'Watch from the guest’s position. Look for the instant the chef turns.' };
    await finish(response);
    await page.reload();
    const mission = await fetch(origin + '/studio/projects/' + id + '/missions/' + only[0].mission_id, { headers });
    assert.equal(mission.status, 200);
    assert.match(await mission.text(), /A &lt;script&gt;silhouette/u);
    const reply = page.locator('#message-' + only[0].id);
    assert.ok((await reply.innerText()).includes(response.attempt));
    const quotations = reply.locator('.opinion-lines');
    assert.ok((await quotations.innerText()).includes('One uninterrupted view.'));
    assert.ok((await quotations.innerText()).includes('A <script>silhouette</script> behind the curtain.'));
    assert.equal(await quotations.locator('script').count(), 0);
    assert.ok((await quotations.innerText()).includes('Line under review · A1'));
    assert.ok((await quotations.innerText()).includes('Question · Q2 · Can the other actor see her?'));
    await reply.locator('summary').tap();
    assert.ok((await reply.innerText()).includes(earlier));
    assert.equal(await reply.locator('a[href*="/opinion?reply="]').count(), 0);
    assert.equal(messages(colleague)[0].shared_at, null);
    assert.equal(messages(author)[0].shared_at, null);
    await page.setViewportSize({ width: 1280, height: 812 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(issues, []);
  });

test('a changed model or incomplete response cannot carry a draft across a review pass', async () => {
  const input = { digest: 'original', context: { instructions: focus }, consultation: { opinion: {
    author: hud, question, answer, check: 'Keep control.', handoff: 'Check the release.'
  } } };
  const opts = { input, role: { id: controls, name: 'Controls Designer' }, method: 'Use input edges.', guides: [],
    completeAnswer: c => c.message.content };
  const responses = [{ requirement: 'Q1', attempt: result.attempt }, { claim: 'A1', question: result.question }];
  for (const problem of ['changed', 'cut', 'invocation', 'extra', 'empty', 'invented', 'overlong', 'blank', 'invalid']) {
    for (const at of [1, 2]) {
      let n = 0;
      const complete = async () => {
        const data = { ...responses[n++] };
        const message = { content: JSON.stringify(data) };
        const response = { message };
        if (n === at) {
          if (problem === 'invented') message.content = JSON.stringify({ ...data, [at === 1 ? 'requirement' : 'claim']: 'invented' });
          if (problem === 'overlong') message.content = JSON.stringify({ ...data, [at === 1 ? 'attempt' : 'question']: 'X'.repeat(751) });
          if (problem === 'blank') message.content = JSON.stringify({ ...data, [at === 1 ? 'attempt' : 'question']: ' ' });
          if (problem === 'invalid') message.content = JSON.stringify({ ...data, [at === 1 ? 'attempt' : 'question']: at === 1 ? null : 3 });
          if (problem === 'extra') message.content = JSON.stringify({ ...data, publish: true });
          if (problem === 'empty') message.content = '';
          if (problem === 'cut') response.truncated = true;
          if (problem === 'invocation') message.function_call = { name: 'other' };
        }
        return response;
      };
      const installedDigest = async () => problem === 'changed' && n === at ? 'new' : 'original';
      await assert.rejects(secondOpinion({ ...opts, complete, installedDigest }), /second opinion|colleague again/u);
      assert.equal(n, at);
    }
  }
});
