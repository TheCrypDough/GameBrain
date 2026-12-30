import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createStudioServer } from '../src/studio-server.mjs';
import { createStudioSessions } from '../src/studio-sessions.mjs';
import { openStudio, studioSchemaVersion } from '../src/studio-store.mjs';
import { releaseManifestName } from '../src/release-artifacts.mjs';
import { verifyRevisionBuild } from '../src/revision-build-evidence.mjs';

const project = {
  title: 'Quiet Beacon', media: 'game', creator: 'Foxtail Studio', description: 'Find and restore a missing signal.'
};
const first = { label: '0.1', destination: 'browser', url: 'https://example.com/beacon/1', notes: 'First build.' };
const approval = { reviewer: 'QA lead', decision: 'accepted', evidence: 'Checked the identified build.' };
const loginKey = 'test-local-key-for-studio-only';

test('schema 253 keeps existing outlines and never invents reader credits',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-outline-link-'));
  const file=join(root,'studio.sqlite');
  t.after(()=>rm(root,{recursive:true,force:true}));
  const store=openStudio(file);
  const p=store.createProject(project);
  const beat=title=>({title,detail:'',revision:null,needs:null,key:randomUUID()});
  const steps=[beat('Knock'),beat('Wait')];
  const record={id:randomUUID(),parent:null,fork:false,title:'The door',note:'An alternative.',medium:'film',steps};
  try{store.manuscript.outlines.save(p,record);}finally{store.close();}
  const prior=new DatabaseSync(file);
  try{prior.exec('DROP TABLE story_outline_reading; PRAGMA user_version=253;');}finally{prior.close();}
  const next=openStudio(file);
  try{
    assert.deepEqual(next.manuscript.outlines.open(p,record.id).steps,steps);
    assert.equal(next.manuscript.outlines.reading(p,record.id),undefined);
    assert.equal(next.manuscript.outlines.save(p,record),record.id);
    assert.equal(next.manuscript.outlines.shelf(p).length,1);
  }finally{next.close();}
  const check=new DatabaseSync(file,{readOnly:true});
  try{
    assert.equal(check.prepare('PRAGMA user_version').get().user_version,studioSchemaVersion);
    assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{check.close();}
});

test('schema 109 preserves existing pins without guessing rehearsal links from names', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gb-rehearsal-upgrade-'));
  const file = join(root, 'studio.sqlite');
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = openStudio(file);
  const id = store.createProject(project);
  let assets;
  try {
    for (const [kind, ext] of [['model', 'blend'], ['audio', 'wav']]) {
      const pin = store.library.save(null, { title: 'The Second Bell', label: 'Score A', tool: 'GameBrain · Blender 5.3.1' },
        { id: randomUUID(), filename: 'the-second-bell-score-A.' + ext, kind, preview: null, size: 10, sha256: 'a'.repeat(64) });
      store.library.pin(id, pin.assetId, pin.versionId);
    }
    assets = store.library.projectAssets(id);
  } finally { store.close(); }
  const previous = new DatabaseSync(file);
  try { previous.exec('DROP TABLE library_rehearsal; PRAGMA user_version = 109;'); } finally { previous.close(); }
  const current = openStudio(file);
  try {
    assert.deepEqual(current.library.projectAssets(id), assets);
    for (const item of assets) {
      assert.throws(() => current.library.rehearsals.preview(id, item.version_id), { status: 409 });
      assert.equal(current.library.details(item.id).versions[0].rehearsal_project, null);
    }
  } finally { current.close(); }
  const check = new DatabaseSync(file);
  try {
    assert.equal(check.prepare('PRAGMA user_version').get().user_version, studioSchemaVersion);
    assert.equal(check.prepare('SELECT COUNT(*) AS n FROM library_rehearsal').get().n, 0);
    assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(), []);
    check.exec('PRAGMA user_version = ' + (studioSchemaVersion + 1));
  } finally { check.close(); }
  assert.throws(() => openStudio(file), /Unsupported Studio database version/u);
});

test('schema 108 preserves existing decisions without attaching an invented source', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gb-decision-upgrade-'));
  const file = join(root, 'studio.sqlite');
  t.after(() => rm(root, { recursive:true, force:true }));
  const store = openStudio(file);
  const id = store.createProject(project);
  const choice = { id:randomUUID(), title:'Quiet beacon', outcome:'accepted',
    direction:'Turn the lens without a chime.', rationale:'The sand is loud enough.' };
  try { store.projectDecisions.record(id, choice); } finally { store.close(); }
  const old = new DatabaseSync(file);
  try { old.exec('DROP TABLE project_decision_source; PRAGMA user_version = 108;'); } finally { old.close(); }
  const upgraded = openStudio(file);
  try {
    assert.deepEqual(upgraded.projectDecisions.context(id), [choice]);
    assert.equal(upgraded.projectDecisions.history(id,1).decisions[0].origin, undefined);
    const full = { ...choice, id:randomUUID(), direction:'a'.repeat(238) + '\r\nb' };
    assert.throws(() => upgraded.projectDecisions.record(id, { ...full, direction:full.direction+'c' }),/240/u);
    upgraded.projectDecisions.record(id, full);
    const normalized = full.direction.replace('\r\n', '\n');
    assert.equal(upgraded.projectDecisions.context(id)[0].direction, normalized);
    assert.equal(upgraded.projectDecisions.record(id, { ...full, direction:normalized }), full.id);
  } finally { upgraded.close(); }
  const check = new DatabaseSync(file, {readOnly:true});
  try {
    assert.equal(check.prepare('PRAGMA user_version').get().user_version,studioSchemaVersion);
    assert.equal(check.prepare('SELECT COUNT(*) AS n FROM project_decision_source').get().n,0);
    assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(),[]);
  } finally { check.close(); }
});

for (const version of [101, 103, 104, 105, 106]) test(`schema ${version} adds private review tables without changing or publishing revisions`, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gb-crew-test-'));
  const file = join(root, 'studio.sqlite');
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = openStudio(file);
  const id = store.createProject(project);
  const revision = store.addRevision(id, first);
  store.close();
  const old = new DatabaseSync(file);
  try {
    old.exec('DROP TABLE crew_comparison');
    if (version < 106) old.exec('DROP TABLE rehearsal_save');
    if (version < 105) old.exec('DROP TABLE invitation_response');
    if (version < 104) old.exec('DROP TABLE invitation_draft');
    if (version === 101) old.exec('DROP TABLE crew_test_direction; DROP TABLE crew_test_result;');
    old.exec(`PRAGMA user_version = ${version}`);
  } finally { old.close(); }
  const upgraded = openStudio(file);
  try {
    assert.equal(upgraded.latestRevision(id).id, revision);
    assert.equal(upgraded.catalog().length, 0);
  } finally { upgraded.close(); }
  const check = new DatabaseSync(file, { readOnly: true });
  try {
    assert.equal(check.prepare('PRAGMA user_version').get().user_version, studioSchemaVersion);
    assert.equal(check.prepare('SELECT COUNT(*) AS n FROM crew_test_result').get().n, 0);
    assert.equal(check.prepare('SELECT COUNT(*) AS n FROM crew_test_direction').get().n, 0);
    assert.equal(check.prepare('SELECT COUNT(*) AS n FROM invitation_draft').get().n, 0);
    assert.equal(check.prepare('SELECT COUNT(*) AS n FROM invitation_response').get().n, 0);
    assert.equal(check.prepare('SELECT COUNT(*) AS n FROM rehearsal_save').get().n, 0);
    assert.equal(check.prepare('SELECT COUNT(*) AS n FROM crew_comparison').get().n, 0);
    assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(), []);
  } finally { check.close(); }
});

test('schema 100 keeps a busy private screening tied to the old cut across projects, pagination and restart', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gb-guest-'));
  const file = join(root, 'studio.sqlite');
  let store = openStudio(file);
  t.after(async () => {
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  const id = store.createProject({ ...project, title: 'Original', media: 'film' });
  const other = store.createProject(project);
  const cut = label => store.addRevision(id, { label, notes: 'First screening', destination: 'watch' }, null,
    { id: randomUUID(), sha256: 'c'.repeat(64), size: 50, type: 'video/webm' });
  const revision = cut('Before');
  const { media } = store.revisionPreview(id, revision);
  const film = { media, measurement: { ...media, duration: 2 } };
  const add = n => store.firstScreenings.save(id, revision, film,
    { positionMs: String(n), muted: 'true', captions: 'false', observation: 'Private <mark> ' + n });
  add(0);
  const [oldest] = store.firstScreenings.list(id, revision);
  for (let n = 1; n < 32; n++) add(n);
  const latest = cut('After');
  store.close();
  const old = new DatabaseSync(file);
  try { old.exec('DROP TABLE set_aside_response; PRAGMA user_version = 100;'); } finally { old.close(); }
  store = openStudio(file);
  const review = store.guestReview;
  const work = format => store.studioOverview({ format }).attention.rows.filter(row => row.kind === 'guests');
  assert.deepEqual(work('game'), []);
  assert.deepEqual(work('film').map(item => item.title), ['Review 32 private responses']);
  assert.equal(review.read(other), undefined);
  const guest = 'screening.' + oldest.id;
  const last = review.read(id, { page: 6 });
  assert.equal(last.more, false);
  assert.equal(last.list.at(-1).key, guest);
  assert.doesNotMatch(JSON.stringify(last), /Private <mark>/u);
  assert.equal(review.read(id, { guest }).selected.revision_id, revision);
  assert.throws(() => review.read(id, { page: -1 }), /response page/u);
  assert.throws(() => review.read(other, { guest }), /private response/u);
  assert.throws(() => review.setAside(other, { guest, action: 'aside' }), /private response/u);
  assert.throws(() => review.setAside(id, { guest, action: 'approve' }), /response action/u);
  for (const bad of ['play.' + oldest.id, guest + '.', 'screening.', 'constructor.' + oldest.id]) {
    assert.throws(() => review.setAside(id, { guest: bad, action: 'aside' }), /private response/u);
  }
  const all = Array.from({ length: 6 }, (_, i) => review.read(id, { page: i + 1 }).list).flat();
  assert.equal(new Set(all.map(item => item.key)).size, 32);
  for (const item of all) review.setAside(id, { guest: item.key, action: 'aside' });
  review.setAside(id, { guest, action: 'aside' });
  assert.deepEqual(work(), []);
  store.close();
  store = openStudio(file);
  assert.equal(store.guestReview.read(id, { guest }).selected.aside, 1);
  assert.equal(store.guestReview.read(id, { folder: 'aside' }).count, 32);
  store.guestReview.setAside(id, { guest, action: 'reopen' });
  store.guestReview.setAside(id, { guest, action: 'reopen' });
  assert.deepEqual(work().map(item => item.title), ['Review one private response']);
  assert.deepEqual(store.firstScreenings.report(id, revision, oldest.id), oldest);
  assert.equal(store.latestRevision(id).id, latest);
  assert.deepEqual(store.missions.list(id), []);
});

test('Studio filters and pages the private project library and work lists', async t => {
  const store = openStudio(':memory:');
  const server = createStudioServer({ store, accessKey: loginKey, runner: {} }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
  });
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  for (let index = 1; index <= 21; index++) {
    const id = store.createProject({ title: `Aster cut ${index}`, media: 'film', creator: 'Fixture', description: 'Foley revision.' });
    store.addRevision(id, { label: `Cut ${index}`, destination: 'watch', url: 'https://example.com/aster', notes: 'Private review copy.' });
  }
  const other = store.createProject({ ...project, description: 'A different Foley project.', title: 'Foley game' });
  store.addRevision(other, { ...first, label: 'Game review copy' });
  const entry = store.studioOverview({ query: ' Foley ', format: 'film' });
  assert.equal(entry.projects.rows.length, 20);
  assert.equal(entry.projects.hasNext, true);
  assert.equal(entry.attention.rows.length, 6);
  assert.equal(entry.attention.hasNext, true);
  assert.ok(entry.attention.rows.every(item => item.kind === 'revision' && item.project.startsWith('Aster cut')));
  const next = store.studioOverview({ query: 'Foley', format: 'film', view: 'attention', page: 2 });
  assert.equal(next.attention.rows.length, 1);
  assert.equal(next.attention.hasNext, false);
  assert.equal(store.studioOverview({ query: '%_' }).projects.rows.length, 0);

  const get = (path, cookie) => fetch(origin + path, { redirect: 'manual', headers: cookie ? { Cookie: cookie } : {} });
  assert.equal((await get('/studio?view=attention')).headers.get('location'), '/studio/sign-in');
  const login = await fetch(origin + '/studio/sign-in', { method: 'POST', redirect: 'manual', headers: { Origin: origin },
    body: new URLSearchParams({ key: loginKey }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const filteredPath = '/studio?q=Foley&format=film';
  const filtered = await (await get(filteredPath, cookie)).text();
  assert.match(filtered, /Needs attention/u);
  assert.doesNotMatch(filtered, /Foley game|Game review copy/u);
  assert.match(filtered, /See all attention items/u);
  const older = await (await get(filteredPath + '&view=attention&page=2', cookie)).text();
  assert.ok(older.includes(`#revision-${next.attention.rows[0].item_id}`));
  assert.doesNotMatch(older, /Next page/u);
  assert.match(older, /Previous page/u);
  assert.doesNotMatch(await (await get('/')).text(), /Aster cut/u);

  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + '/studio');
      const nav=page.getByRole('navigation',{name:'In the studio'});
      const idea=page.getByLabel('What do you want someone to experience?');
      await idea.fill('An unfinished pitch with three possible endings.');
      const requests=[];
      page.on('request',request=>{if(request.method()!=='GET')requests.push(request.method())});
      for(const width of [320,375,768,820,1180]){
        await page.setViewportSize({width,height:812});
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
        const starts=await page.locator('.studio-starts a').evaluateAll(links=>links.map(el=>{
          const {top,bottom}=el.getBoundingClientRect();
          return {top,bottom};
        }));
        assert.equal(starts.length,3);
        assert.ok(starts.every(a=>a.top===starts[0].top&&a.bottom-a.top>=44));
        const film=await page.getByRole('link',{name:'Try a playable film'}).boundingBox();
        assert.ok(film.y+film.height<=812);
      }
      await page.setViewportSize({width:320,height:812});
      for(const [label,id] of [['Meet the crew','organization'],['Needs attention','studio-attention'],['Projects','studio-projects']]){
        await nav.getByRole('link',{name:label}).tap();
        await page.waitForURL(origin+'/studio#'+id);
        assert.ok(await page.locator('#'+id).evaluate(el=>document.activeElement===el && el.getBoundingClientRect().top<innerHeight));
        if(id==='organization'){
          await page.locator('#organization summary').first().tap();
          await page.getByRole('link',{name:'Back to my pitch'}).tap();
          await page.waitForURL(origin+'/studio#idea-brief');
          assert.ok(await idea.evaluate(el=>document.activeElement===el));
        }
      }
      assert.equal(await nav.getByRole('link',{name:'Active deliveries'}).count(),0);
      assert.equal(await idea.inputValue(),'An unfinished pitch with three possible endings.');
      assert.deepEqual(requests,[]);
      await page.setViewportSize({ width:390,height:844 });
      await page.getByLabel('Search projects').fill('Foley');
      await page.getByLabel('Project format', { exact: true }).selectOption('film');
      await page.getByRole('button', { name: 'Filter projects' }).click();
      await page.getByRole('link', { name: 'See all attention items' }).click();
      await page.getByRole('link', { name: 'Next page' }).click();
      await page.getByRole('link', { name: next.attention.rows[0].title, exact: true }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    } finally { await browser.close(); }
  }
});

test('upgrading Studio preserves review, release history and version-bound legacy feedback', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'gamebrain-studio-test-'));
  const filename = join(directory, 'studio.sqlite');
  let store = openStudio(filename);
  t.after(async () => {
    store.close();
    await rm(directory, { recursive: true });
  });
  const id = store.createProject(project);
  const v1 = store.addRevision(id, first);
  assert.throws(() => store.publish(id, v1), { status: 409 });
  assert.throws(() => store.addRevision(id, first), { status: 409 });
  store.review(id, v1, approval);
  const r1 = store.publish(id, v1);
  assert.equal(store.publish(id, v1), r1);
  store.addFeedback(r1, 'Signal disappeared after level one.');

  const rejected = store.addRevision(id, { ...first, label: '0.2 RC' });
  store.review(id, rejected, { ...approval, decision: 'changes' });
  assert.throws(() => store.publish(id, rejected), { status: 409 });
  assert.equal(store.catalog()[0].id, r1);
  const v2 = store.addRevision(id, { ...first, label: '0.2', url: 'https://example.com/beacon/2' });
  store.review(id, v2, approval);
  const r2 = store.publish(id, v2);
  assert.throws(() => store.withdraw(id, r1), { status: 409 });
  store.addFeedback(r1, 'A second note about the original build.');

  store.close();
  const legacy = new DatabaseSync(filename);
  try {
    legacy.exec(`
      ALTER TABLE revision DROP COLUMN release_details;
      DROP TABLE creator_follow;
      DROP TABLE creator_profile;
      DROP TABLE feedback_detail;
      DROP TABLE specialist_guide;
      DROP TABLE workbench_desktop_finding;
      DROP TABLE release_target;
      DROP TABLE release_destination_seen;
      DROP TABLE release_destination_daily;
      DROP TABLE release_restore;
      DROP TABLE launch_placement;
      DROP TABLE library_environment; DROP TABLE film_outcome_comparison; DROP TABLE film_outcome_note; DROP TABLE library_camera_sequence; DROP TABLE canvas_version_change; DROP TABLE gameplay_finding; DROP TABLE canvas_note; DROP TABLE library_nedo_runtime; DROP TABLE library_nedo; DROP TABLE library_city; DROP TABLE library_terrain; DROP TABLE library_soma_motion; DROP TABLE library_genie_playthrough; DROP TABLE library_earth_camera; DROP TABLE steam_campaign_report; DROP TABLE release_experience_daily; DROP TABLE release_experience_seen;
      DROP TABLE revision_play_test;
      DROP TABLE project_follow_origin;
      DROP TABLE announcement_visit_seen;
      DROP TABLE announcement_visit_daily;
      DROP TABLE announcement_campaign;
      DROP TABLE listing_draft;
      DROP TABLE project_decision;
      DROP TABLE brief_tool_search_plan;
      DROP TABLE automatic_tool_search_scope;
      DROP TABLE project_tool_search;
      DROP TABLE specialist_model;
      DROP TRIGGER automatic_council_after_revision;
      DROP TABLE automatic_council_intake;
      DROP TABLE automatic_council_scope;
      DROP TABLE storyboard_cut;
      DROP TABLE storyboard_version;
      DROP TABLE storyboard;
      DROP TABLE game_design_version;
      DROP TABLE revision_cover;
      DROP TABLE art_replacement;
      DROP TABLE art_decision;
      DROP TABLE release_rating;
      DROP TABLE feedback_update;
      DROP TABLE feedback_followup;
      DROP TABLE project_follow;
      DROP TABLE project_announcement;
      PRAGMA user_version = 37;
    `);
  } finally {
    legacy.close();
  }
  store = openStudio(filename);
  assert.equal(store.catalog({ filter: 'game', search: 'signal' })[0].id, r2);
  assert.equal(store.release(r1).url, first.url);
  assert.equal(store.release(r1).current, 0);
  assert.equal(store.release(r1).releaseDetails, null);
  assert.equal(store.release(r1).creator_id, store.creators.byName(project.creator).id);
  const feedback = store.projectDetails(id).feedback;
  assert.deepEqual(feedback.map(note => [note.label, note.kind, note.note]), [
    ['0.1', 'general', 'A second note about the original build.'],
    ['0.1', 'general', 'Signal disappeared after level one.']
  ]);
  store.withdraw(id, r2);
  assert.equal(store.catalog().length, 0);
  assert.throws(() => store.release(r1), { status: 404 });
  assert.throws(() => store.addFeedback(r2, 'No longer listed.'), { status: 404 });
  assert.notEqual(store.publish(id, v2), r2);
  assert.throws(() => store.release(r2), { status: 404 });
});

test('normal HTTP routes keep studio actions gated and export only the published revision', async t => {
  const store = openStudio(':memory:');
  const server = createStudioServer({ store, accessKey: loginKey });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const get = (path, authorized = false) => fetch(origin + path, {
    headers: authorized ? { cookie } : {}, redirect: 'manual'
  });
  const post = (path, data = {}, options = {}) => fetch(origin + path, {
    method: 'POST',
    headers: { Origin: options.origin ?? origin, Cookie: options.anonymous ? '' : cookie },
    body: new URLSearchParams(data),
    redirect: 'manual'
  });

  assert.equal((await get('/studio')).headers.get('location'), '/studio/sign-in');
  assert.equal((await get('/studio/sign-in')).headers.get('referrer-policy'), 'same-origin');
  assert.equal((await post('/studio/projects', project)).status, 401);
  assert.equal((await post('/studio/sign-in', { key: 'wrong' })).status, 401);
  const signIn = await post('/studio/sign-in', { key: loginKey });
  cookie = signIn.headers.get('set-cookie').split(';')[0];
  assert.equal(signIn.status, 303);
  const studioHome = await (await get('/studio', true)).text();
  assert.match(studioHome, /Release &amp; Distribution/);
  assert.match(studioHome, /Marketing &amp; Audience/);
  assert.equal((await post('/studio/projects', project, { origin: 'https://example.com' })).status, 403);

  const created = await post('/studio/projects', { ...project, title: '<Quiet & Beacon>' });
  const projectUrl = created.headers.get('location');
  assert.equal(created.status, 303);
  assert.doesNotMatch(await (await get('/')).text(), /Quiet &amp; Beacon/);
  assert.equal((await post(`${projectUrl}/revisions`, { ...first, url: 'file:///private' })).status, 400);
  assert.equal((await post(`${projectUrl}/revisions`, first)).status, 303);
  const projectId = projectUrl.split('/').at(-1);
  const revisionId = store.projectDetails(projectId).revisions[0].id;
  const revisionUrl = `${projectUrl}/revisions/${revisionId}`;
  assert.equal((await post(`${revisionUrl}/publish`)).status, 409);
  assert.equal((await post(`${revisionUrl}/review`, approval)).status, 303);
  assert.equal((await post(`${revisionUrl}/publish`)).status, 303);
  const release = store.catalog()[0];
  const publicUrl = `/releases/${release.id}`;

  const home = await (await get('/?type=game&q=Foxtail')).text();
  assert.match(home, /&lt;Quiet &amp; Beacon&gt;/);
  assert.doesNotMatch(home, /<Quiet & Beacon>/);
  assert.doesNotMatch(await (await get('/?type=film')).text(), /Quiet/);
  const profile = await (await get('/creators?name=Foxtail%20Studio')).text();
  assert.match(profile, /<h1>Foxtail Studio<\/h1>/);
  const exportResponse = await get(`${publicUrl}/export`);
  assert.equal(exportResponse.status, 200);
  const manifest = await exportResponse.json();
  assert.equal(manifest.revision, first.label);
  assert.equal(manifest.destination.url, first.url);
  assert.equal(manifest.notes, undefined);
  assert.equal((await post(`${publicUrl}/feedback`, { note: 'Private feedback.' }, { anonymous: true })).status, 303);
  assert.doesNotMatch(await (await get(publicUrl)).text(), /Private feedback/);
  assert.match(await (await get(projectUrl, true)).text(), /Private feedback/);
  assert.equal((await post(`${projectUrl}/withdraw`, { releaseId: release.id })).status, 303);
  assert.equal((await get(publicUrl)).status, 404);
  assert.equal((await post('/studio/sign-out')).status, 303);
  assert.equal((await get('/studio', true)).headers.get('location'), '/studio/sign-in');
});

test('private HTTPS origin shares a project across independently revocable device sessions', async t => {
  const store = openStudio(':memory:');
  const privateOrigin = 'https://studio.example.test';
  for (const invalid of ['http://studio.example.test', 'https://studio.example.test/path', 'https://user@studio.example.test']) {
    assert.throws(() => createStudioServer({ store, accessKey: loginKey, privateOrigin: invalid }), /Set GAMEBRAIN_PRIVATE_ORIGIN/u);
  }
  const server = createStudioServer({ store, accessKey: loginKey, privateOrigin });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
  });
  const port = server.address().port;
  const loopbackHost = `127.0.0.1:${port}`;

  function send(path, { fields, cookie, host = 'studio.example.test', origin = privateOrigin, headers = {} } = {}) {
    const body = fields && new URLSearchParams(fields).toString();
    return new Promise((resolve, reject) => {
      const outgoing = request({ host: '127.0.0.1', port, path, method: fields ? 'POST' : 'GET',
        headers: { Host: host, Origin: origin, Cookie: cookie ?? '', ...headers,
          ...(fields ? { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } : {}) }
      }, response => {
        let text = '';
        response.setEncoding('utf8');
        response.on('data', chunk => { text += chunk; });
        response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, text }));
        response.on('error', reject);
      });
      outgoing.on('error', reject);
      outgoing.end(body);
    });
  }

  assert.equal((await send('/studio', { host: 'other.example.test', headers: { 'X-Forwarded-Host': 'studio.example.test' } })).status, 400);
  assert.equal((await send('/studio/sign-in', { origin: 'http://studio.example.test', fields: { key: loginKey }, headers: { 'X-Forwarded-Proto': 'https' } })).status, 403);
  assert.equal((await send('/studio/sessions')).headers.location, '/studio/sign-in');

  const login = device => send('/studio/sign-in', { fields: { key: loginKey, device } });
  const desktopSignIn = await login('Desktop');
  const phoneSignIn = await login('<Phone>');
  assert.equal(desktopSignIn.status, 303);
  assert.equal(phoneSignIn.status, 303);
  const [phoneHeader] = phoneSignIn.headers['set-cookie'];
  assert.match(phoneHeader, /^__Host-gb_studio=[a-zA-Z0-9_-]+; Path=\/; HttpOnly; SameSite=Strict; Max-Age=43200; Secure$/u);
  const desktop = desktopSignIn.headers['set-cookie'][0].split(';')[0];
  const phone = phoneHeader.split(';')[0];
  assert.notEqual(phone, desktop);
  assert.equal((await send('/studio', { host: loopbackHost, cookie: phone })).headers.location, '/studio/sign-in');

  const create = await send('/studio/projects', { cookie: desktop, fields: project });
  assert.equal(create.status, 303);
  const path = create.headers.location;
  assert.equal((await send(`${path}/revisions`, { cookie: desktop, fields: first })).status, 303);
  assert.equal((await send(path)).headers.location, '/studio/sign-in');
  assert.match((await send(path, { cookie: phone })).text, /First build\./);

  const signOut = await send('/studio/sign-out', { cookie: phone, fields: {} });
  assert.equal(signOut.status, 303);
  assert.match(signOut.headers['set-cookie'][0], /^__Host-gb_studio=; Path=\/; HttpOnly; SameSite=Strict; Max-Age=0; Secure$/u);
  assert.equal((await send(path, { cookie: phone })).headers.location, '/studio/sign-in');
  assert.equal((await send(path, { cookie: desktop })).status, 200);
  const secondPhone = (await login('<Phone>')).headers['set-cookie'][0].split(';')[0];

  const sessions = await send('/studio/sessions', { cookie: desktop });
  assert.match(sessions.text, /Desktop/);
  assert.match(sessions.text, /&lt;Phone&gt;/);
  assert.doesNotMatch(sessions.text, /<Phone>/);
  assert.ok(!sessions.text.includes(secondPhone));
  const revokePath = sessions.text.match(/action="(\/studio\/sessions\/[a-f0-9-]+\/revoke)"/u)?.[1];
  assert.ok(revokePath);
  assert.equal((await send(revokePath, { fields: {} })).status, 401);
  assert.equal((await send(revokePath, { origin: 'https://other.example.test', cookie: desktop, fields: {} })).status, 403);
  assert.equal((await send(revokePath, { cookie: desktop, fields: {} })).headers.location, '/studio/sessions');
  assert.equal((await send(path, { cookie: secondPhone })).headers.location, '/studio/sign-in');
  assert.equal((await send(path, { cookie: desktop })).status, 200);
});

test('Studio sessions expire server-side and stay bound to the issuing origin', t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-05T00:00:00Z') });
  const sessions = createStudioSessions();
  const privateOrigin = 'https://studio.example.test';
  const desktop = sessions.create(privateOrigin, 'Desktop').split(';')[0];
  t.mock.timers.tick(60_000);
  const phone = sessions.create(privateOrigin, 'Phone').split(';')[0];
  assert.equal(sessions.find(privateOrigin, desktop)?.device, 'Desktop');
  assert.equal(sessions.find('https://other.example.test', desktop), null);
  assert.equal(sessions.find(privateOrigin, `${desktop}; ${phone}`), null);

  t.mock.timers.tick(12 * 60 * 60 * 1000 - 60_000);
  assert.equal(sessions.find(privateOrigin, desktop), null);
  assert.equal(sessions.find(privateOrigin, phone)?.device, 'Phone');
  assert.equal(sessions.list().length, 1);
});

async function checkRevisionBuild(t, { platform, label, launcher }) {
  const dir = await mkdtemp(join(tmpdir(), 'gamebrain-build-review-'));
  let server, store;
  t.after(async () => {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store?.close();
    await rm(dir, { recursive: true });
  });
  const filename = join(dir, 'studio.sqlite');
  store = openStudio(filename);
  const projectId = store.createProject(project);
  store.addRevision(projectId, first);
  store.close();
  store = undefined;
  const legacy = new DatabaseSync(filename);
  legacy.exec(`
    DROP TABLE library_flow;
    ALTER TABLE revision DROP COLUMN release_details;
    DROP TABLE creator_follow;
    DROP TABLE creator_profile;
    DROP TABLE feedback_detail;
    DROP TABLE workbench_desktop_finding;
    DROP TABLE release_target;
    DROP TABLE release_destination_seen;
    DROP TABLE release_destination_daily;
    DROP TABLE release_restore;
    DROP TABLE launch_placement;
    DROP TABLE library_environment; DROP TABLE film_outcome_comparison; DROP TABLE film_outcome_note; DROP TABLE library_camera_sequence; DROP TABLE canvas_version_change; DROP TABLE gameplay_finding; DROP TABLE canvas_note; DROP TABLE library_nedo_runtime; DROP TABLE library_nedo; DROP TABLE library_city; DROP TABLE library_terrain; DROP TABLE library_soma_motion; DROP TABLE library_genie_playthrough; DROP TABLE library_earth_camera; DROP TABLE steam_campaign_report; DROP TABLE release_experience_daily; DROP TABLE release_experience_seen;
    DROP TABLE revision_play_test;
    DROP TABLE project_follow_origin;
    DROP TABLE announcement_visit_seen;
    DROP TABLE announcement_visit_daily;
    DROP TABLE announcement_campaign;
    DROP TABLE listing_draft;
    DROP TABLE project_decision;
    DROP TABLE brief_tool_search_plan;
    DROP TABLE automatic_tool_search_scope;
    DROP TABLE project_tool_search;
    DROP TABLE specialist_model;
    DROP TRIGGER automatic_council_after_revision;
    DROP TABLE automatic_council_intake;
    DROP TABLE automatic_council_scope;
    DROP TABLE storyboard_cut;
    DROP TABLE storyboard_version;
    DROP TABLE storyboard;
    DROP TABLE game_design_version;
    DROP TABLE revision_cover;
    DROP TABLE art_replacement;
    DROP TABLE art_decision;
    DROP TABLE release_rating;
    DROP TABLE feedback_update;
    DROP TABLE feedback_followup;
    DROP TABLE project_follow;
    DROP TABLE project_announcement;
    DROP TABLE workbench_browser_finding;
    DROP TABLE release_apple_check;
    DROP TABLE release_play_check;
    DROP TABLE steam_install_check;
    DROP TABLE content_audio_cue;
    DROP TABLE revision_characters;
    DROP TABLE project_character;
    DROP TABLE content_playable_film;
    DROP TABLE spotlight_result;
    DROP TABLE spotlight_vote;
    DROP TABLE spotlight_entry;
    DROP TABLE spotlight_round;
    DROP INDEX release_revision_publication;
    DROP TABLE release_moderation_decision;
    DROP TABLE community_release_report;
    DROP TABLE community_vote;
    DROP TABLE community_session;
    DROP TABLE community_account;
    DROP TABLE release_activity_seen;
    DROP TABLE release_activity_daily;
    DROP TABLE release_campaign;
    DROP TABLE release_marketing_media;
    DROP TABLE revision_caption;
    DROP TABLE content_caption;
    DROP TABLE library_handoff;
    DROP TABLE content_narration;
    DROP TABLE library_render;
    DROP TABLE workbench_retest;
    DROP TABLE workbench_mission;
    DROP TABLE workbench_finding;
    DROP TABLE revision_council;
    DROP TABLE revision_comparison;
    DROP TABLE library_gameplay;
    DROP TABLE specialist_guide;
    DROP TABLE specialist_message;
    DROP TABLE mission_proposal_draft;
    DROP TABLE content_clip;
    DROP TABLE content_cut;
    DROP TABLE project_library_version;
    DROP TABLE library_version;
    DROP TABLE library_asset;
    DROP TABLE revision_editor_test;
    DROP TABLE local_job;
    ALTER TABLE mission_task DROP COLUMN input;
    DROP TABLE revision_web_build;
    DROP TABLE marketing_asset;
    DROP TABLE campaign_brief;
    DROP TABLE revision_preview;
    ALTER TABLE mission DROP COLUMN brief_id;
    DROP TABLE project_brief;
    ALTER TABLE revision DROP COLUMN build_evidence;
    ALTER TABLE revision DROP COLUMN web_download;
    PRAGMA user_version = 2;
  `);
  legacy.close();
  store = openStudio(filename);
  assert.equal(store.projectDetails(projectId).revisions[0].buildEvidence, null);

  const folder = join(dir, 'build');
  await mkdir(folder);
  const executable = Buffer.from(`fixture ${label} launcher`);
  const pack = Buffer.from('original game data');
  const artifact = (path, data) => ({ path, bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') });
  const report = {
    engine: 'godot', version: '4.7.2.stable.official.ed1daf0bf', platform, architecture: 'x64', preset: `${label} Desktop`,
    smoke: { resource: 'res://smoke.gd', passed: true }, boot: { headless: true, frameLimit: 30, marker: '<station ready>', passed: true },
    executable: launcher, artifacts: [artifact(launcher, executable), artifact('game.pck', pack)]
  };
  await Promise.all([
    writeFile(join(folder, releaseManifestName), JSON.stringify(report)),
    writeFile(join(folder, launcher), executable),
    writeFile(join(folder, 'game.pck'), 'modified game data')
  ]);

  server = createStudioServer({ store, accessKey: loginKey });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const path = `/studio/projects/${projectId}`;
  let cookie = '';
  const post = (route, fields) => fetch(origin + route, {
    method: 'POST', redirect: 'manual', headers: { Origin: origin, Cookie: cookie }, body: new URLSearchParams(fields)
  });
  const candidate = { ...first, label: `${label} 0.2`, destination: 'download', buildDirectory: folder };
  assert.equal((await post(`${path}/revisions`, candidate)).status, 401);
  const signIn = await post('/studio/sign-in', { key: loginKey });
  cookie = signIn.headers.get('set-cookie').split(';')[0];
  const rejected = await post(`${path}/revisions`, candidate);
  assert.equal(rejected.status, 409);
  assert.match(await rejected.text(), /build files differ from the release manifest/);
  assert.equal(store.projectDetails(projectId).revisions.length, 1);

  await writeFile(join(folder, 'game.pck'), pack);
  await assert.rejects(verifyRevisionBuild(folder, '0'.repeat(64)), /manifest changed/u);
  assert.equal((await verifyRevisionBuild(folder, createHash('sha256').update(JSON.stringify(report)).digest('hex'))).platform, platform);
  await writeFile(join(folder, 'unexpected-file'), 'extra file');
  assert.equal((await post(`${path}/revisions`, candidate)).status, 409);
  await rm(join(folder, 'unexpected-file'));
  assert.equal((await post(`${path}/revisions`, candidate)).status, 303);
  const revision = store.projectDetails(projectId).revisions.find(item => item.label === candidate.label);
  const stored = openStudio(filename);
  try {
    assert.deepEqual(stored.projectDetails(projectId).revisions.find(item => item.id === revision.id).buildEvidence.artifacts, report.artifacts);
  } finally {
    stored.close();
  }
  const privatePage = await (await fetch(origin + path, { headers: { Cookie: cookie } })).text();
  assert.match(privatePage, /Build files matched the manifest/);
  assert.ok(privatePage.includes(`${label} x64`));
  assert.match(privatePage, /&lt;station ready&gt;/);
  assert.ok(privatePage.includes(report.artifacts[1].sha256));
  assert.ok(!privatePage.includes(folder));
  const revisionPath = `${path}/revisions/${revision.id}`;
  assert.equal((await post(`${revisionPath}/publish`)).status, 409);
  assert.equal((await post(`${revisionPath}/review`, approval)).status, 303);
  assert.equal((await post(`${revisionPath}/publish`)).status, 303);
  const releasePath = `/releases/${store.catalog()[0].id}`;
  for (const route of [releasePath, `${releasePath}/export`]) {
    const text = await (await fetch(origin + route)).text();
    assert.ok(!text.includes(report.artifacts[1].sha256));
    assert.ok(!text.includes(report.version));
  }
}

test('a Windows build attaches private, byte-checked evidence to a Studio revision', t =>
  checkRevisionBuild(t, { platform: 'windows', label: 'Windows', launcher: 'game.exe' }));

test('a Linux build attaches private, byte-checked evidence to a Studio revision', t =>
  checkRevisionBuild(t, { platform: 'linux', label: 'Linux', launcher: 'game' }));
