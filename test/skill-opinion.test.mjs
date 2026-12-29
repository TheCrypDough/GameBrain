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
import { opinionPreview } from '../src/opinion-page.mjs';
import { findSpecialist } from '../src/specialist-roster.mjs';
import { incidentReview } from '../src/skill-incident.mjs';
import { replyWords } from '../src/short-replies.mjs';
import { roleSkill } from '../src/role-skills.mjs';
import { reviewTests } from '../src/skill-peer-tests.mjs';
import { opinionOffer, opinionLines, secondOpinion } from '../src/skill-opinion.mjs';
import { specialistConsultant, specialistTeams, studioLeadership } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const hud = 'menu-and-hud-specialist';
const controls = 'controls-designer';
const question = 'Why does Back close the store AND trigger a roll?';
const answer = 'Return focus to the selected item on reopen.';
const focus = 'Does that stop the accidental roll while I hold Back?';
const subject = { issue: 'held input', nearest: 'focus through a change', fit: 'yes' };
const result = {
  question: 'focus',
  requirement: 'Q1', claim: 'A1',
  attempt: 'focus'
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
        ? JSON.stringify(Object.fromEntries(req.format.required.map(key => [key, ({ ...subject, ...response })[key]])))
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

test('a player report gives the model, QA, follow-ups and Canvas only a category and a checked reply', async t => {
  const { calls, id, setup, fields, chat, store, ask, finish, messages } = await room(t);
  const lead='community-lead', peer='qa-playtest-lead';
  const text='Several players report being unable to move after the cutscene. Their clips show different builds. '+
    'Raw clip https://example.invalid/alba from @alba123. What should we relay?';
  const privateText=/alba|example\.invalid|different builds|several players|first screening/iu;
  await ask(lead,'Write a welcome for our first screening.','Welcome to the first screening.');
  assert.equal(calls.length,1);
  const report=await ask(lead,text,{first:'reproduce'});
  const saved=messages(lead).at(-1);
  assert.equal(saved.body,text);
  assert.equal(saved.shared_at,null);
  assert.equal(saved.run_state,'completed',saved.last_error);
  assert.match(saved.answer,/control after a scene.*unconfirmed.*build, platform and symptom/u);
  assert.match(saved.answer,/fresh movement input/u);
  assert.doesNotMatch(saved.answer,privateText);
  const call=calls.at(-1);
  assert.equal(call.structured,true);
  assert.ok(call.messages[0].content.includes(roleSkill(lead).steps[0]));
  assert.equal(JSON.stringify(call).includes(setup.title),false);
  assert.deepEqual(Object.keys(JSON.parse(call.messages[1].content)),['category','checks']);
  assert.doesNotMatch(JSON.stringify(call),privateText);
  const preview=chat.previewOpinion(id,peer,report.id);
  assert.equal(preview.offer.anonymous,true);
  assert.equal(preview.offer.answer,saved.answer);
  assert.doesNotMatch(JSON.stringify(preview),privateText);
  const page=opinionPreview('/project',setup.title,findSpecialist(peer),{mode:'yolo'},preview,String);
  assert.match(page,/Anonymous summary/u);
  assert.doesNotMatch(page,privateText);
  const start=calls.length;
  chat.ask(id,peer,{...fields(preview),message:'Can we test it without identifying anyone?'});
  await finish({requirement:'Q1',claim:'A1',question:'redaction',attempt:'reproduce'});
  assert.equal(calls.length-start,3);
  assert.equal(messages(peer)[0].run_state,'completed');
  assert.doesNotMatch(JSON.stringify(calls.slice(start)),privateText);
  assert.doesNotMatch(JSON.stringify(messages(peer)),privateText);
  assert.equal(store.conversation(id).recent.filter(m=>m.role_id).length,0);
  chat.share(id,lead,report.id);
  const posts=store.conversation(id).recent.filter(m=>m.role_id);
  assert.deepEqual(posts.map(p=>p.body),[saved.answer]);
  assert.doesNotMatch(JSON.stringify(posts),privateText);
  const follow=await ask(lead,'How should we welcome new members?','Ask about one favorite moment.');
  const history=chat.recentHandoffs(follow.missionId);
  assert.equal(history[0].reply,'Welcome to the first screening.');
  assert.deepEqual(history[1],{question:preview.offer.question,reply:saved.answer});
  assert.doesNotMatch(JSON.stringify(calls.at(-1)),/alba|example\.invalid|different builds|several players/iu);
});

test('a rejected format never contributes prose to the report, even on retry',async t=>{
  const {calls,ask,messages}=await room(t);
  await ask('community-lead','Player report · personal link. Under 35 words.','{"first":"compare","leak":"return fake handle"}');
  assert.equal(calls.length,2);
  const saved=messages('community-lead').at(-1);
  assert.equal(saved.run_state,'completed',saved.last_error);
  assert.ok(replyWords(saved.answer)<35);
  assert.doesNotMatch(saved.answer,/fake handle/u);
  assert.doesNotMatch(JSON.stringify(calls),/fake handle|personal link/u);
});

test('bounded categories and word budgets preserve the separation between report and ordinary conversation',()=>{
  const lead='community-lead';
  for (const q of ['Draft a welcome to our player community.','How should I handle the feedback meeting?',
    'We have a new event. What should we tell our fans?','Suggest three ways to invite playtesters.'])
    assert.equal(incidentReview(lead,q),undefined);
  assert.equal(incidentReview('producer','Player report · unavailable'),undefined);
  for (const [q,category] of [
    ['Player report · unknown.','symptom unknown'],
    ['Viewer report · captions missing.','captions'],
    ['Players report a sound bug. How do we triage this?','sound'],
    ['What do we relay when a tester gets a crash?','stability'],
    ['Community members sent their usernames along with an issue loading a save.','save or load'],
    ['Private report · on-screen buttons.','player input']
  ]) {
    const review=incidentReview(lead,q);
    assert.equal(review.packet.category,category,q);
    assert.equal(review.allows(review.fallback),true);
    assert.equal(review.allows(review.fallback+' unrelated text'),false);
    assert.equal(review.read('{"first":"unknown"}'),undefined);
    assert.equal(review.read('{"first":"isolate","extra":"text"}'),undefined);
  }
  for (let cap=1;cap<=150;cap++) {
    const review=incidentReview(lead,'Player report · sound. At most '+cap+' words.');
    for (const first of ['reproduce','compare','isolate']) {
      const text=review.read(JSON.stringify({first}));
      assert.ok(text && replyWords(text)<=cap);
      assert.ok(review.allows(text));
    }
  }
});

test('each of the callable specialists hands one proposal to a different named colleague', () => {
  const all = [...studioLeadership, ...specialistTeams.flatMap(t => [t.lead, ...t.specialists])];
  assert.equal(all.length, 223);
  const questions = new Set(), attempts = new Set();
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
    assert.deepEqual(offer.originalSafety, { steps: method.steps, limit: method.limit });
    assert.throws(() => reviewTests(id, id), /review options/u);
    assert.deepEqual(offer.tests, reviewTests(id, reviewer));
    assert.equal(offer.tests.length, 3);
    assert.equal(new Set(offer.tests.map(t => t.theme)).size, 3);
    for (const { theme, question, attempt } of offer.tests) {
      assert.match(theme, /^[a-z][a-zA-Z]+$/u);
      assert.notEqual(theme, 'outside');
      questions.add(question);
      attempts.add(attempt);
      assert.match(question, /\?$/u);
      assert.match(attempt, /\.$/u);
    }
    offer.tests[0].attempt = 'Reopen the preview';
    assert.notEqual(opinionOffer(args).tests[0].attempt, offer.tests[0].attempt);
    assert.throws(() => opinionOffer({ ...args, reviewer: id }), /suggested colleague/u);
    for (const diff of [{ answer: answer + '!' }, { question: question + '?' }, { missionId: randomUUID() }]) {
      assert.notEqual(opinionOffer({ ...args, source: { ...source, ...diff } }).stamp, offer.stamp);
    }
    assert.notEqual(opinionOffer({ ...args, settings: { specialistGuides: [{ id: 'updated' }] } }).stamp, offer.stamp);
  }
  assert.equal(questions.size, all.length*3);
  assert.equal(attempts.size, all.length*3);
});

test('an editor preview preserves locks and a prefab activation follows receivers', () => {
  const pick = (author, theme) => reviewTests(author, roleSkill(author).peerId).find(t => t.theme === theme);
  const scope = pick('editor-automation-specialist', 'scope');
  assert.match(scope.attempt, /Keep every lock in place.+Exclude locked objects.+world transforms/u);
  const prefab = pick('o3de-specialist', 'prefab');
  assert.match(prefab.attempt, /sender and receiver IDs.+overrides.+reopening/u);
  assert.doesNotMatch(prefab.attempt, /missing|launcher/u);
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

test('the reviewer receives the selected exchange, live decisions and the approved parts of both methods', async t => {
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
  assert.equal(calls.length, 6);
  const preflight = calls.at(-3);
  assert.deepEqual(preflight.format.required, ['issue', 'nearest', 'fit']);
  assert.deepEqual(JSON.parse(preflight.messages[1].content), {
    availableTests: preview.offer.tests.map(t => t.question + ' ' + t.attempt), request: question, focus
  });
  assert.doesNotMatch(JSON.stringify(preflight), /Secret docks|Right stick|One hand play|Controls Designer|HUD Specialist/u);
  assert.ok(!JSON.stringify(preflight).includes(answer));
  const first = calls.at(-2);
  assert.equal(first.digest, 'a'.repeat(64));
  assert.equal(first.structured, true);
  assert.deepEqual(first.format.required, ['requirement', 'attempt']);
  const original = roleSkill(hud);
  const requestData = { projectDecisions: [decision], originalQuestion: { Q1: question }, reviewFocus: focus,
    originalMethod: original.steps, originalLimit: original.limit, originalCheck: original.check };
  const { tests } = preview.offer;
  const keyed = key => Object.fromEntries(tests.map(t => [t.theme, t[key]]));
  const checks = { ...Object.fromEntries(tests.map(t => [t.theme, t.question + ' ' + t.attempt])),
    outside: 'The review focus falls outside these checks.' };
  assert.deepEqual(JSON.parse(first.messages[1].content), { ...requestData, checks });
  assert.deepEqual(first.format.properties.attempt.enum, [...tests.map(t => t.theme), 'outside']);
  assert.ok(!JSON.stringify(first).includes(answer));
  const last = calls.at(-1);
  assert.equal(last.digest, 'a'.repeat(64));
  assert.equal(last.structured, true);
  const [system, user] = last.messages;
  assert.ok(system.content.includes(roleSkill(controls).steps[0]));
  assert.ok(first.messages[0].content.includes(roleSkill(controls).steps[0]));
  assert.deepEqual(last.format.required, ['claim', 'question']);
  assert.deepEqual(JSON.parse(user.content), {
    ...requestData, checks, proposedAnswer: { A1: answer }, suggestedHandoff: roleSkill(hud).handoff
  });
  assert.doesNotMatch(JSON.stringify(last), /Secret docks|Confidential remap|Right stick|Whose room|different answer|blue lift/iu);
  const saved = messages(controls).at(-1);
  assert.equal(saved.run_state, 'completed');
  assert.deepEqual(last.format.properties.question.enum, [...tests.map(t => t.theme), 'outside']);
  assert.equal(saved.answer, 'Check · ' + keyed('question').focus + '\n\nTry · ' + keyed('attempt').focus);
  assert.deepEqual(JSON.parse(saved.opinion_evidence), { fit: 'yes', requirement: question, claim: answer, fromBrief: 'focus', fromReply: 'focus' });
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
  assert.equal(calls.length, prior + 3);
  assert.equal(messages(controls)[0].run_state, 'completed');
  assert.equal(messages(hud).at(-1).state, 'draft');
});

test('a signed-in creator previews, cancels and sends one review on a phone without sharing the source',
  { skip: !process.env.GAMEBRAIN_TEST_CHROMIUM }, async t => {
    const { chromium } = await import('playwright-core');
    const { id, store, ask, runner, finish, messages, calls } = await room(t);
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
    const count = calls.length;
    const method = page.locator('#installed-skill');
    await method.locator(':scope > summary').tap();
    const exercises = method.locator('.review-options');
    await exercises.locator('summary').tap();
    assert.equal(await exercises.locator('li').count(), 3);
    assert.ok((await exercises.innerText()).includes(reviewTests(author, colleague)[0].attempt));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(calls.length, count);
    await method.locator(':scope > summary').tap();
    const invite = page.locator('a[href*="/opinion?reply="]');
    await invite.tap();
    await page.waitForURL(address);
    const form = page.locator('form[action$="/opinion"]');
    assert.ok((await page.locator('body').innerText()).includes(earlier));
    assert.equal(await page.locator('section.panel script').count(), 0);
    for (const button of await form.locator('.row > *').all()) {
      const box = await button.boundingBox();
      assert.ok(box.height >= 44 && box.y + box.height <= 812, JSON.stringify(box));
    }
    const choices = form.locator('.review-options');
    await choices.locator('summary').tap();
    const options = reviewTests(author, colleague);
    assert.equal(await choices.locator('ol').first().locator('li').count(), 3);
    for (const person of [author, colleague]) {
      const skill = roleSkill(person);
      for (const part of [...skill.steps, skill.limit]) assert.ok((await choices.innerText()).includes(part));
    }
    for (const test of options) {
      assert.ok((await choices.innerText()).includes(test.question));
      assert.ok((await choices.innerText()).includes(test.attempt));
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await choices.locator('summary').tap();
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
    const response = { question: 'sightline', requirement: 'Q1', claim: 'A1', attempt: 'continuity' };
    await finish(response);
    await page.reload();
    const mission = await fetch(origin + '/studio/projects/' + id + '/missions/' + only[0].mission_id, { headers });
    assert.equal(mission.status, 200);
    assert.match(await mission.text(), /A &lt;script&gt;silhouette/u);
    const reply = page.locator('#message-' + only[0].id);
    assert.match(await reply.innerText(), /Two different checks.+skip either/u);
    assert.ok((await reply.innerText()).includes('From your brief · ' + options[2].question));
    assert.ok((await reply.innerText()).includes(options[2].attempt));
    assert.ok((await reply.innerText()).includes('On the reply · ' + options[0].question));
    assert.ok((await reply.innerText()).includes(options[0].attempt));
    assert.ok((await reply.innerText()).includes('Studio wrote the checks'));
    const quotations = reply.locator('.opinion-lines');
    assert.ok((await quotations.innerText()).includes('One uninterrupted view.'));
    assert.ok((await quotations.innerText()).includes('A <script>silhouette</script> behind the curtain.'));
    assert.equal(await quotations.locator('script').count(), 0);
    assert.ok((await quotations.innerText()).includes('Line under review'));
    await reply.locator('details.review > summary').tap();
    await reply.locator('.review-options summary').tap();
    assert.ok((await reply.innerText()).includes(options[1].question));
    assert.ok((await reply.innerText()).includes(earlier));
    assert.equal(await reply.locator('a[href*="/opinion?reply="]').count(), 0);
    assert.equal(messages(colleague)[0].shared_at, null);
    assert.equal(messages(author)[0].shared_at, null);
    await reply.getByText('Ask a separate question').tap();
    await page.waitForURL(directory + colleague + '#ask-specialist');
    assert.equal(await page.locator('#ask-specialist textarea[name=message]').inputValue(), '');
    assert.equal(messages(colleague).length, 1);
    assert.equal(calls.length, count + 3);
    await page.setViewportSize({ width: 1280, height: 812 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(issues, []);
  });

test('each review may decline a poor fit and cannot add instructions to the checks', async () => {
  const offer = opinionOffer({ projectId: 'p', scopeId: 's', reviewer: controls,
    source: { author: hud, question, answer, id: 'source', missionId: 'original' },
    settings: { specialistGuides: [] }, decisions: [] });
  const run = async (before, after) => secondOpinion({
    input: { digest: 'model', context: { instructions: focus }, consultation: { opinion: offer } },
    role: { id: controls, name: 'Controls Designer' }, method: 'Observe the release.', guides: [],
    completeAnswer: c => c.message.content, installedDigest: async () => 'model',
    complete: async req => ({ message: { content: JSON.stringify(req.format.properties.fit ? subject : req.format.properties.attempt
      ? { requirement: 'Q1', attempt: before } : { claim: 'A1', question: after }) } })
  });
  for (const bad of ['invented', 'constructor', '__proto__', ' focus', null, {}]) {
    await assert.rejects(run('focus', bad), /complete comparison/u);
    await assert.rejects(run(bad, 'focus'), /complete comparison/u);
  }
  for (const [before, after] of [['focus', 'outside'], ['outside', 'commit'], ['outside', 'outside']]) {
    const reply = await run(before, after);
    assert.match(reply.answer, /matching check/u);
    for (const t of offer.tests) {
      const picked = [before, after].includes(t.theme);
      assert.equal(reply.answer.includes(t.question), picked);
      assert.equal(reply.answer.includes(t.attempt), picked);
    }
    assert.equal(reply.data.opinionEvidence.fromBrief, before);
    assert.equal(reply.data.opinionEvidence.fromReply, after);
  }
});

test('an unrelated request stops before the reply, guides and decisions are sent', async t => {
  const { id, ask, chat, fields, calls, messages, finish } = await room(t);
  const source = await ask(hud, 'Which instrument should play the final note?', 'Perhaps the violin.');
  chat.ask(id, controls, fields(chat.previewOpinion(id, controls, source.id)));
  await finish({ fit: 'no', issue: 'unsaved issue label', nearest: 'unsaved nearest label' });
  assert.equal(calls.length, 2);
  assert.doesNotMatch(JSON.stringify(calls.at(-1)), /violin|guides|projectDecisions/u);
  const last = messages(controls).at(-1);
  assert.equal(last.run_state, 'completed');
  assert.match(last.answer, /ask the reviewer directly/u);
  assert.deepEqual(JSON.parse(last.opinion_evidence), { fit: 'no' });
  assert.equal(JSON.parse(last.opinion).tests.length, 3);
  assert.equal(last.shared_at, null);
});

test('earlier approved reviews keep the free text protocol they were created with', async () => {
  const tasks = [];
  const before = { requirement: 'Q1', attempt: 'Hold the button until the menu closes and count rolls.' };
  const after = { claim: 'A1', question: 'Does the release happen before the roll?' };
  const old = await secondOpinion({
    input: { digest: 'model', context: { instructions: focus }, consultation: { opinion: {
      author: hud, question, answer, check: 'Keep control.', handoff: 'Check the release.'
    } } },
    role: { id: controls, name: 'Controls Designer' }, method: 'Observe the release.', guides: [],
    completeAnswer: c => c.message.content, installedDigest: async () => 'model',
    complete: async req => {
      tasks.push(JSON.parse(req.messages[1].content));
      return { message: { content: JSON.stringify(tasks.length === 1 ? before : after) } };
    }
  });
  assert.equal(tasks.length, 2);
  assert.ok(tasks.every(t => !t.checks && !t.availableTests));
  assert.deepEqual(old.data.opinionEvidence, { requirement: question, claim: answer });
  assert.equal(old.answer, 'Check · ' + after.question + '\n\nTry · ' + before.attempt);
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
