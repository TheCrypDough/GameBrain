import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { realpath } from 'node:fs/promises';
import test from 'node:test';
import { creativeGuides } from '../src/creative-guide.mjs';
import { studioLead } from '../src/lead-review.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { findSpecialist, specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('a saved film idea goes from guided specialist replies through a lead comparison to a chosen draft', { timeout: 600_000 }, async t => {
  const store = openStudio(':memory:');
  const model = process.env.GAMEBRAIN_TEST_GUIDE_OLLAMA;
  const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
  const packets = [];
  const fixture = {
    provider: 'ollama', model: 'guided-team-fixture', async installedDigest() { return 'a'.repeat(64); },
    async complete({ messages }) {
      const packet = JSON.parse(messages[1].content);
      packets.push(packet);
      let content = ['Hold a wide shot of the doors.', 'Cut to the bell as the motor stops.', 'Leave one beat of silence.'][packets.length - 1];
      if (packet.assignments) {
        content = JSON.stringify({ recommendation: 1, rationale: 'Hear the pause before the bell.',
          options: ['editor', 'sound-effects-designer'].map((id, i) => ({
            title: i ? 'Start with sound' : 'Start with the cut', goal: 'Choose the timing of the bell.',
            tradeoff: i ? 'Keep the audio cue flexible.' : 'Make the hesitation visible.',
            tasks: [{ assignment: packet.assignments.find(a => a.roleId === id).number,
              action: 'plan', instructions: 'Compare the pause with the instant cut.' }]
          })) });
      }
      return { complete: true, message: { role: 'assistant', content } };
    }
  };
  const backend = model ? createOllamaBackend({ model }) : fixture;
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } },
    localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend }) });
  const worker = createMissionWorker({ missions: store.missions, runner, interval: 0 });
  const key = 'guided-specialists-fixture';
  const server = createStudioServer({ store, runner, accessKey: key }).listen(0, '127.0.0.1');
  let browser;
  t.after(async () => {
    await browser?.close();
    await worker.stop();
    await runner.stop();
    await new Promise(resolve => server.close(resolve));
    store.close();
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields) => fetch(origin + path, { redirect: 'manual', headers: { Cookie: cookie, Origin: origin },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  const post = async (path, fields) => {
    const res = await send(path, fields);
    assert.equal(res.status, 303, (await res.text()).slice(-500));
    return res.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const brief = 'An elevator stalls. The motor dies. A bell rings before the doors open.';
  const requestId = randomUUID();
  const canvas = await post('/studio/idea/video', { title: 'The Lift', creator: 'Studio', description: 'An unexpected delay.', brief, requestId });
  const project = canvas.split('/')[3];
  const base = '/studio/projects/' + project;
  const path = base + '/conversation/question/brief/' + requestId;
  const initial = await (await send(canvas)).text();
  assert.match(initial, /Plan with the team/u);
  assert.doesNotMatch(initial, /Start with a brief/u);
  assert.match(await (await send(path + '?guide=film')).text(), /Allow Plan for Local specialist conversations/u);
  assert.equal((await send(path + '?guide=constructor')).status, 400);
  const workspace = await realpath('.');
  const scope = { workspace, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] };
  store.missions.saveScope(project, scope);
  assert.doesNotMatch(await (await send(path + '?guide=game')).text(), /name="teamPlan"/u);
  const scopeId = store.missions.saveScope(project, { ...scope, agentIds: [...scope.agentIds, studioLead.id] });
  for (const [id, guide] of Object.entries(creativeGuides)) {
    const form = await (await send(path + '?guide=' + id)).text();
    assert.ok(form.includes(guide.question));
    assert.match(form, /name="teamPlan" value="yes" checked/u);
    const selected = [...form.matchAll(/name="role-([^"]+)" value="yes" checked/gu)].map(m => m[1]);
    assert.deepEqual(selected, guide.team.map(([role]) => role));
    for (const role of selected) assert.equal(form.split('name="role-' + role + '"').length, 2);
  }
  assert.doesNotMatch(await (await send(path)).text(), /value="yes" checked/u);
  assert.equal(store.missions.list(project).length, 0);
  const guide = creativeGuides.film;
  let location;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const screen = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    screen.setDefaultTimeout(7000);
    const [name, value] = cookie.split('=');
    await screen.context().addCookies([{ name, value, url: origin }]);
    await screen.goto(origin + canvas);
    const [team] = await Promise.all([screen.context().waitForEvent('page', { timeout: 8000 }),
      screen.getByRole('link', { name: 'Plan with the team' }).tap()]);
    team.setDefaultTimeout(7000);
    await team.getByRole('link', { name: 'Playable film', exact: true }).tap();
    assert.equal(await team.getByLabel('Your question').inputValue(), creativeGuides.interactive.question);
    await team.getByRole('link', { name: 'Film or video', exact: true }).tap();
    assert.equal(await team.getByLabel('Your question').inputValue(), guide.question);
    assert.equal(await team.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.equal(await team.locator('input[name^="role-"]:checked').count(), 3);
    const director = team.locator('input[name="role-film-director"]');
    await director.uncheck();
    assert.deepEqual(await team.evaluate(() => [...new FormData(document.querySelector('#guided-question')).keys()]
      .filter(name => name.startsWith('role-'))), ['role-editor', 'role-sound-effects-designer']);
    await director.check();
    // The Canvas can move on while another tab keeps the original brief open.
    await screen.bringToFront();
    const later = 'A second idea <outside the lift>.';
    await screen.locator('#lc-text').fill(later);
    await screen.locator('[data-send]').tap();
    await screen.locator('[data-empty]').getByText(later, { exact: true }).waitFor();
    assert.notEqual(await screen.getByRole('link', { name: 'Plan with the team' }).getAttribute('href'), path + '?guide=film');
    await team.bringToFront();
    await team.getByRole('button', { name: 'Draft Canvas question' }).tap();
    await team.waitForURL('**/missions/*');
    location = new URL(team.url()).pathname;
  } else {
    location = await post(path, { scopeId, requestId: randomUUID(), question: guide.question, focus: guide.focus, teamPlan: 'yes',
      ...Object.fromEntries(guide.team.map(([role]) => ['role-' + role, 'yes'])) });
  }
  const mission = () => store.missions.details(project, location.split('/').at(-1));
  assert.equal(mission().state, 'draft');
  assert.equal(await worker.tick(), false);
  assert.deepEqual(mission().tasks.map(item => item.specialist), [...guide.team.map(([role]) => findSpecialist(role).name), studioLead.name]);
  await post(location + '/authorize', { mode: 'mission', reviewed: mission().reviewKey });
  for (let i = 0; i < 8; i++) {
    await worker.tick();
    await runner.stop();
  }
  const { complete, tasks } = mission();
  assert.equal(complete, true, JSON.stringify(tasks.map(task => [task.run_state, task.last_error, task.answer?.slice(0, 140)])));
  if (!model) {
    assert.deepEqual(packets.at(-1).canvasReply.replies.map(r => r.text), tasks.slice(0, 3).map(task => task.answer));
    assert.ok(packets.slice(0, 3).every(p => p.sourcePost.text === brief && p.missionGoal === guide.question));
    assert.equal(packets.at(-1).canvasReply.focus, guide.focus);
  } else for (const task of tasks) t.diagnostic(task.specialist + ' · ' + task.answer.slice(0, 180));
  const next = await post(location + '/tasks/' + tasks.at(-1).id + '/proposal', { option: '0' });
  assert.equal(store.missions.details(project, next.split('/').at(-1)).state, 'draft');
  assert.equal(store.catalog().length, 0);
  if (!model) {
    const latest = store.latestStandaloneBrief(project);
    // A full page of questions must not push the last brief out of the guide.
    for (let index = 0; index < 30; index++) {
      await post(path, { scopeId, requestId: randomUUID(), question: 'Question ' + index, 'role-editor': 'yes' });
    }
    assert.ok(store.conversation(project).recent.every(post => post.kind !== 'brief'));
    const feed = await (await send(canvas + '/feed')).json();
    assert.ok(feed.firstSteps.includes('/brief/' + latest.id + '?guide=film'));
    assert.ok((await (await send(canvas)).text()).includes(feed.firstSteps));
  }
});
