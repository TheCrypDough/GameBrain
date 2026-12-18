import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { issueSources, readIssue, searchIssues } from '../src/engine-issues.mjs';
import { findSpecialist, specialistConsultant, specialistTeams } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const api = 'https://api.github.com';
const repo = 'godotengine/godot';
const stamp = '2026-10-01T14:09:00Z';
const issue = (name = repo) => ({
  number: 27, title: ' Import     timing <img> ', user: { login: 'private-author' },
  html_url: 'https://github.com/' + name + '/issues/27', repository_url: api + '/repos/' + name,
  created_at: stamp, updated_at: stamp, state: 'closed', comments: 1,
  body: 'unparsed markdown', body_text: 'Slower on import. ' + 'x'.repeat(4000)
});
const reply = (name = repo) => ({
  id: 86, issue_url: api + '/repos/' + name + '/issues/27', html_url: issue(name).html_url + '#issuecomment-86',
  author_association: 'COLLABORATOR', user: { login: 'private-username' }, created_at: stamp,
  updated_at: stamp, body_text: 'Match rates. \u202e Test again.'
});

test('engine issue sources use public trackers and a bounded selection of saved project results', () => {
  const empty = { recent: () => [] };
  const all = specialistTeams.flatMap(team => team.specialists.flatMap(role => issueSources(role, empty, 'x')));
  assert.equal(all.length, 13);
  assert.equal(new Set(all.map(source => source.name)).size, all.length);
  assert.deepEqual(issueSources(findSpecialist('npc-writer'), {}, 'x'), []);
  const id = randomUUID();
  const saved = { recent: () => [{ id }], get: () => ({ created_at: stamp, results: [
    { name: 'test/..', id: '1' }, { name: repo.toUpperCase(), id: '2' }, { name: 'plugin/tools', id: '3' },
    { name: 'plugin/tools', id: '4' }, { name: 'plugin/Other', id: '../' }
  ] }) };
  const choices = issueSources(findSpecialist('godot-specialist'), saved, 'x');
  assert.deepEqual(choices.map(({key, name}) => [key, name]), [['engine',repo], [id + '.3','plugin/tools']]);
  assert.match(choices[1].note, /license unknown/u);
});

test('public search is pinned to one repository and discussion preview strips unrelated or malformed material', async () => {
  const log = [];
  const fixture = data => async (url, options) => {
    log.push(url);
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.headers.Accept, 'application/vnd.github.text+json');
    return Response.json(data);
  };
  const found = await searchIssues(repo, 'glTF 4.8', fixture({ total_count: 7, items: [
    issue(), issue('another/project'), { ...issue(), pull_request: {} }, { ...issue(), updated_at: 'yesterday' },
    { ...issue(), html_url: 'https://invalid.example/27' }, { ...issue(), number: '27' }, issue()
  ] }));
  assert.equal(found.partial, true);
  assert.equal(found.issues.length, 1);
  assert.equal(found.issues[0].title, 'Import timing <img>');
  assert.equal(new URL(log[0]).searchParams.get('q'), 'repo:godotengine/godot is:issue in:title,body glTF 4.8');
  const replies = [reply(), reply('another/project'), { ...reply(), performed_via_github_app: {} },
    { ...reply(), html_url: 'https://invalid.example' }, { ...reply(), body_text: '' }, null];
  const opened = await readIssue(repo, '27', (url,options) => fixture(url.includes('/comments?') ? replies : issue())(url,options));
  assert.deepEqual(log.slice(1), [api + '/repos/' + repo + '/issues/27', api + '/repos/' + repo + '/issues/27/comments?per_page=12']);
  assert.equal(opened.posts.length, 2);
  assert.equal(opened.posts[0].text.length, 2400);
  assert.deepEqual(opened.posts[1], { label: 'Reply · Collaborator', date: '2026-10-01',
    text: 'Match rates. Test again.', source: reply().html_url });
  assert.doesNotMatch(JSON.stringify([found, opened]), /private-|unparsed|invalid\.example/u);
  for (const term of ['../other','word OR another','is:pr',' a -hidden','x'.repeat(87),'','one\nsentence']) {
    await assert.rejects(searchIssues(repo, term, fixture({})), { status: 400 });
  }
  await assert.rejects(readIssue('plugin/..', '1', fixture({})), { status: 400 });
  await assert.rejects(readIssue(repo, '1/../2', fixture({})), { status: 400 });
  assert.equal(log.length, 3);
  await assert.rejects(readIssue(repo, '28', fixture(issue())), { status: 502 });
  await assert.rejects(readIssue(repo, '27', fixture({ ...issue(), pull_request: {} })), { status: 502 });
  await assert.rejects(searchIssues(repo, 'audio', fixture({ items: {}, invalid: 'no' })), { status: 502 });
  await assert.rejects(searchIssues(repo, 'audio', async () => new Response('x'.repeat(2*1024*1024+1))), { status: 502 });
  await assert.rejects(readIssue(repo, '27', async () => new Response('', { status: 403 })), { status: 429 });
});

test('only a current project can look up its trackers and only chosen passages enter research', async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-issue-test-')));
  const store = openStudio(':memory:');
  const accessKey = 'access-fixture-local-only';
  const sent = [];
  let onRequest;
  const issueRequest = async (url,options) => {
    sent.push({ url, headers: options.headers });
    await onRequest?.();
    const name = url.includes('plugin') ? 'studio/plugin' : repo;
    if (url.includes('/search/issues?')) return Response.json({ items: [issue(name)], total_count: 1 });
    return Response.json(url.includes('/comments?') ? [reply(name)] : issue(name));
  };
  const runner = { validateTask() {}, localTextReady: async () => true };
  const server = createStudioServer({ store, runner, accessKey, issueRequest }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(workspace, { recursive: true, force: true });
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path,fields) => fetch(origin + path, { method: fields ? 'POST' : 'GET', headers: { Cookie:cookie, Origin:origin },
    redirect: 'manual', body: fields && new URLSearchParams(fields) });
  const project = () => store.createProject({ title: 'Private game title', media:'game', creator:'Studio', description:'Hold the last frame.' });
  const one = project(), two = project();
  const scope = { workspace, mode:'mission', agentIds:[specialistConsultant.id], actions:['plan'] };
  const dir = '/studio/projects/' + one + '/team/';
  const path = dir + 'godot-specialist';
  const secondary = dir + 'custom-engine-specialist';
  const search = path + '/issues';
  const request = { tracker:'engine', keywords:'animation', scopeId:randomUUID() };
  assert.equal((await send(search,request)).status, 401);
  const login = await send('/studio/sign-in',{ key:accessKey });
  cookie = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await send(search,request)).status, 409);
  const scopeId = store.missions.saveScope(one,scope);
  const input = { ...request, scopeId };
  assert.doesNotMatch(await (await send(secondary)).text(), /data-tracker/u);
  const save = projectId => {
    const id = randomUUID();
    store.toolSearch.save(projectId,id,'studio plugin',{ results:[{ id:'71', name:'studio/plugin', license:'MIT', pushedAt:stamp }], incomplete:false });
    return id + '.71';
  };
  const tracker = save(one);
  assert.match(await (await send(secondary)).text(), /studio\/plugin · Project search/u);
  assert.equal((await send(search,request)).status, 409);
  assert.equal((await send(search,{ ...input, tracker:save(two) })).status, 409);
  assert.equal((await send(search,{ ...input, tracker:'other/plugin' })).status, 409);
  assert.equal((await send(search,{ ...input, url:'https://invalid.example' })).status, 400);
  assert.equal((await send(dir + 'npc-writer/issues',{ ...input, tracker })).status, 409);
  assert.equal(sent.length, 0);
  assert.equal((await send(search,input)).status, 200);
  const custom = await (await send(secondary + '/discussion',{ scopeId,tracker,number:'27' })).json();
  assert.equal(custom.posts[1].source, reply('studio/plugin').html_url);
  assert.equal(sent.length, 3);
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox:true });
    try {
      const page = await browser.newPage({ viewport:{ width:320, height:785 }, isMobile:true, hasTouch:true });
      page.setDefaultTimeout(6000);
      const [name,value] = cookie.split('=');
      await page.context().addCookies([{ name,value,url:origin }]);
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(origin + path);
      await page.locator('#research > summary').tap();
      const form = page.locator('#research form');
      const panel = form.locator('[data-tracker]');
      const find = key => panel.locator('[data-' + key + ']');
      await panel.locator('summary').tap();
      assert.equal(sent.length, 3);
      assert.equal(await find('issue-results').isVisible(), false);
      await form.locator('[name=version]').fill('4.8');
      await form.locator('[name=target]').fill('Linux');
      await form.locator('[name=problem]').fill('Keep the private scene tempo.');
      const forum = form.locator('[name=forum]');
      const scout = form.locator('[name=repository]');
      const held = Promise.withResolvers();
      const started = Promise.withResolvers();
      const limit = setTimeout(() => started.reject(new Error('Missing search request')), 5000);
      onRequest = () => { started.resolve(); return held.promise; };
      try {
        const finished = page.waitForResponse(response => response.url().endsWith('/issues')).catch(() => undefined);
        await find('keywords').fill('slow');
        await find('issue-search').tap();
        await started.promise;
        await find('issue-source').selectOption(tracker);
        held.resolve();
        assert.equal((await finished)?.status(),200);
      } finally { clearTimeout(limit); held.resolve(); onRequest = undefined; }
      assert.equal(await find('issue-results').isVisible(), false);
      assert.equal(await find('number').inputValue(), '');
      await find('issue-source').selectOption('engine');
      await find('keywords').fill('animation');
      await find('keywords').press('Enter');
      await find('issue-results').waitFor();
      assert.equal(await find('number').inputValue(), '27');
      await find('issue-read').tap();
      await find('issue-cut').waitFor();
      assert.match(await find('issue-target').textContent(), /4\.8 · Linux/u);
      assert.equal(await panel.locator('img').count(), 0);
      assert.equal(await forum.inputValue(), '');
      await find('issue-add').tap();
      assert.equal(await forum.inputValue(), '');
      await find('issue-cut').tap();
      assert.equal((await find('issue-text').inputValue()).length, 451);
      await find('issue-post').selectOption('1');
      assert.equal(await find('issue-link').getAttribute('href'), reply().html_url);
      const selection = () => find('issue-text').evaluate(el => el.setSelectionRange(0,12));
      await selection();
      await find('issue-add').tap();
      const included = await forum.inputValue();
      assert.equal(included, reply().html_url + '\nReply · Collaborator · updated 2026-10-01 · closed\nMatch rates.');
      await selection();
      await find('issue-add').tap();
      assert.equal(await forum.inputValue(), included);
      await find('issue-source').selectOption(tracker);
      assert.equal(await find('issue-discussion').isVisible(), false);
      assert.equal(await find('number').inputValue(), '');
      assert.equal(await scout.inputValue(), '');
      await find('issue-repo').locator('button').tap();
      assert.match(await scout.inputValue(), /studio\/plugin[\s\S]+reported license MIT/u);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const add = form.locator('button.action');
      const outgoing = page.waitForRequest(req => req.url().endsWith('/research') && req.method() === 'POST');
      await add.tap();
      const posted = new URLSearchParams((await outgoing).postData());
      assert.equal(posted.get('forum').replaceAll('\r\n','\n'), included);
      assert.deepEqual([...posted.keys()].sort(), [
        'delivery','docs','forum','problem','reddit','repository','requestId','scopeId','target','version'
      ]);
      assert.equal(posted.get('delivery'), '');
      assert.equal(posted.has('deliveryCheck'), false);
      assert.doesNotMatch(posted.toString(), /Test.again|private-author|Slower|private-username|keywords|tracker/u);
      await page.waitForURL('**/missions/*');
      const tasks = store.missions.details(one,page.url().split('/').at(-1)).tasks;
      assert.equal(tasks.length, 5);
      const [report,plugin] = tasks.map(task => JSON.parse(task.input).specialistWork.engineStudy.sources);
      assert.deepEqual(report, { 'Forum or issue thread':included });
      assert.deepEqual(plugin, { 'Open source project':posted.get('repository').replaceAll('\r\n','\n') });
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  }
  assert.doesNotMatch(JSON.stringify(sent), new RegExp([one,two,scopeId,accessKey,tracker.split('.')[0],'Private','tempo'].join('|'),'iu'));
  onRequest = () => { store.missions.saveScope(one,{ ...scope, mode:'yolo' }); };
  assert.equal((await send(search,input)).status, 409);
});
