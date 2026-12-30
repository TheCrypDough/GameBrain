import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { chmod, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createLibraryFiles } from '../src/library-files.mjs';
import {initial as firstLevel} from '../src/levels/track.mjs';
import {defaultFigure} from '../src/figure/recipe.mjs';
import { firstOutput } from '../src/production/plan.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { sceneExample } from '../src/story-lab/scene.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

const exec = promisify(execFile);
const cli = fileURLToPath(new URL('../ops/studio-recovery.mjs', import.meta.url));
const studioEntry = fileURLToPath(new URL('../src/studio-server.mjs', import.meta.url));
const key = 'synthetic-studio-recovery-key';

test('verified cold backup restores the actual Studio, with mission dispatch held until enabled', async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-recovery-test-')));
  const source = join(root, 'source Studio');
  const driveCopy = join(root, 'external copy');
  const restored = join(root, 'restored Studio');
  const inputs = join(root, 'imports');
  const workspace = join(root, 'workspace');
  const automation = join(root, 'automation');
  const database = join(source, 'studio.sqlite');
  const studioEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(GAMEBRAIN_|OPENBOT_)/iu.test(name)));
  Object.assign(studioEnv, { GAMEBRAIN_PORT: '0', GAMEBRAIN_DATA_DIR: restored, GAMEBRAIN_STUDIO_KEY: key,
    OPENBOT_AUTOMATION_DIR: automation });
  let server;
  let child;
  async function stopStudio() {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, 'exit');
    child.kill();
    await exited;
  }
  t.after(async () => {
    await stopStudio();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  });
  await Promise.all([source, join(inputs, 'web'), workspace, automation, join(source, 'render-work'),
    join(source, 'portable-packages', 'verified-fixture')].map(path => mkdir(path, { recursive: true })));
  const gdd = '# Pinned radio script\nRestore the signal after three pulses.\n';
  const web = '<!doctype html><title>Recovered station</title><h1>Exact playable build</h1>';
  const canvasNote = randomUUID();
  const executable = join(source, 'portable-packages', 'verified-fixture', 'launch');
  await Promise.all([
    writeFile(join(inputs, 'radio.md'), gdd),
    writeFile(join(inputs, 'web', 'index.html'), web),
    writeFile(join(source, 'studio.key'), 'fixture-secret-that-stays-outside-the-backup'),
    writeFile(join(source, 'render-work', 'unfinished.mp4'), 'temporary render bytes'),
    writeFile(executable, '#!/bin/sh\nexit 0\n', { mode: 0o700 })
  ]);

  const keeper = new DatabaseSync(database);
  keeper.exec('PRAGMA journal_mode = WAL');
  const store = openStudio(database, { stateDirectory: source });
  t.after(() => { if (keeper.isOpen) keeper.close(); });
  keeper.exec('BEGIN');
  keeper.prepare('SELECT count(*) FROM project').get();
  let project, revision, release, pendingRevision, asset, mission, trackedFeedback;
  const linkedLevel=randomUUID(),performer=randomUUID();
  let role,movie;
  const pitch=randomUUID(),observation=randomUUID(),repeat=randomUUID();
  const chapterId=randomUUID(),approvalId=randomUUID(),takeId=randomUUID(),boardId=randomUUID();
  const player = { handle: 'recovery-player', password: 'A synthetic recovery password.' };
  const reply = 'The captured frame will help us reproduce this.';
  const brief = 'Recover this project brief and the exact pinned assets.';
  try {
    project = store.createProject({ title: 'Recovery fixture', media: 'game', creator: 'Fixture director', description: 'A saved project.' });
    store.postBrief(project, { id: randomUUID(), brief });
    const campaign=store.production.audience;
    const piece=store.production.save(project,{id:randomUUID(),parent:null,vision:'A lost radio station.',
      outputs:[firstOutput('game'),firstOutput('film')]}).outputs[0];
    const story=store.production.latest(project);
    movie=store.production.separate(project,story.outputs[1].id);
    store.actors.save(movie,{id:performer,previous:null,workflow:null,design:null,
      data:{...defaultFigure,name:'Signal runner',suit:'mariner',motion:'guard'}});
    role=store.production.cast.keep(project,story.id,piece.id,{from:movie,take:performer,target:project,name:'Radio host'}).id;
    store.production.work.keep(project,'level',{id:linkedLevel,production:piece.id,previous:null,
      copied:null,workflow:null,sources:[],data:{...firstLevel,title:'Station bridge'}},
      (data,token)=>store.levels.save(project,data,token));
    store.marketing.saveBrief(project,{version:'0',audience:'Radio listeners',positioning:'Find a signal',goal:'Describe the station'});
    campaign.save(project,piece.id,{id:pitch,source:'',prior:'',audience:'Puzzle fans',positioning:'Tune the receiver',goal:'Identify the first clue'});
    campaign.use(project,piece.id,{head:pitch,draft:pitch,target:project,action:'apply',version:'1'});
    store.manuscript.save(project,{id:chapterId,parent:null,title:'The third pulse',body:sceneExample.prose});
    store.manuscript.decide(project,{id:approvalId,prior:null,action:'approve',revision:chapterId});
    store.chapterFilms.save(project,chapterId,{decision:approvalId,start:0,end:sceneExample.prose.length},
      {id:boardId,title:'The third pulse',intent:'Make the return feel inevitable.',format:'landscape',
        name1:'Under glass',picture1:'Water gathers.',notes1:'',frames1:'48',
        name2:'A gust',picture2:'The lantern turns.',notes2:'Wind rises.',frames2:'72',
        name3:'Under glass',picture3:'One drop stays.',notes3:'',frames3:'36'});
    store.storyLab.save(project,{id:takeId,parent:null,fact:null,scene:sceneExample,
      passage:{decision:approvalId,start:0,end:sceneExample.prose.length}});
    store.manuscript.save(project,{id:randomUUID(),parent:chapterId,title:'The third pulse',body:'An unapproved change.'});
    const library = createLibraryFiles({ sourceDirectory: inputs, storageDirectory: join(source, 'library') });
    asset = await library.attach('radio.md', file => store.library.save(null, { title: 'Radio script', label: 'Approved' }, file));
    store.library.pin(project, asset.assetId, asset.versionId);
    const builds = createWebBuilds({ sourceDirectory: inputs, storageDirectory: join(source, 'web-builds') });
    const earlierRevision = store.addRevision(project, { label: 'First radio test', destination: 'external',
      url: 'https://example.test/first', notes: 'Earlier rehearsal.' });
    store.review(project, earlierRevision, { reviewer: 'Fixture director', decision: 'accepted', evidence: 'Checked.' });
    const earlierRelease = store.publish(project, earlierRevision);
    revision = await builds.attach('web', build => store.addRevision(project,
      { label: 'Recovery build', destination: 'browser', notes: 'Exact web revision.' }, null, null, build));
    store.postBrief(project, { id: canvasNote, brief: 'Restore the original signal timing.' }, { revisionId: revision, source: 'web' });
    store.review(project, revision, { reviewer: 'Fixture director', decision: 'accepted', evidence: 'Validated the test build.' });
    release = store.publish(project, revision);
    const report={stage:'first',result:'revise',where:'Desktop',proof:'revision',label:revision,observed:'Missed the first cue.',keep:'Radio tone',next:'Try again.'};
    store.production.record(project,piece.id,{...report,id:observation});
    store.production.record(project,piece.id,{...report,id:repeat,retest:observation,result:'pass',observed:'The second attempt worked.'});
    pendingRevision = store.addRevision(project, { label: 'Next station release', destination: 'external',
      url: 'https://example.test/station-next', notes: 'Still in production.' });
    store.canvasVersions.change(project, { action: 'keep', expected: store.canvasVersions.state(project).key, revisionId: revision });
    const draft = store.listingPreview(project, pendingRevision, []);
    store.saveListingDraft(project, pendingRevision, [], { expectedDraftId: '', draftReviewKey: draft.reviewKey });
    store.addFeedback(release, 'Original private audience note.');
    const seedOrigin = 'http://127.0.0.1';
    const session = await store.community.register(player, seedOrigin);
    const viewer = store.community.viewer(seedOrigin, session.split(';')[0]);
    trackedFeedback = store.addFeedback(earlierRelease, { note: 'The radio paused here.', updates: 'yes' }, viewer.id);
    store.feedbackFollowups.send(project, trackedFeedback, { id: randomUUID(), note: reply, releaseId: release });
    store.feedbackFollowups.respond(viewer.id, trackedFeedback, release, { result: 'persists', note: 'Third pulse still pauses.' });
    store.missions.saveScope(project, { workspace, mode: 'mission', agentIds: ['fixture-qa'], actions: ['test'] });
    mission = store.missions.create(project, { title: 'Retest the station', goal: 'Verify the exact archived revision.' });
    store.missions.addTask(project, mission, { specialist: 'QA', agentId: 'fixture-qa', action: 'test', instructions: 'Inspect the result.' });
    store.missions.authorize(project, mission, 'mission', store.missions.details(project, mission).reviewKey);
  } finally {
    store.close();
  }
  const run = (...args) => exec(process.execPath, [cli, ...args], { timeout: 15_000 });
  try {
    // Leave the committed WAL visible and prove the recovery command refuses a concurrent writer.
    assert.ok((await stat(database + '-wal')).size > 0);
    const writer = new DatabaseSync(database);
    try {
      writer.exec('BEGIN IMMEDIATE');
      await assert.rejects(run('backup', source, driveCopy), /Could not lock Studio data/u);
    } finally {
      writer.close();
    }
    await assert.rejects(stat(driveCopy), { code: 'ENOENT' });
    await assert.rejects(run('backup', source, join(source, 'nested backup')), /outside the source directory/u);
    assert.match((await run('backup', source, driveCopy)).stdout, /Saved backup\. Schema \d+/u);
  } finally {
    keeper.close();
  }

  const copied = join(driveCopy, 'data');
  assert.deepEqual((await readdir(copied)).sort(), ['library', 'portable-packages', 'studio.sqlite', 'web-builds']);
  await assert.rejects(run('backup', source, driveCopy), /EEXIST/u);
  assert.match((await run('verify', driveCopy)).stdout, /Verified backup/u);
  const savedAsset = join(copied, 'library', asset.versionId);
  await writeFile(savedAsset, 'x'.repeat(Buffer.byteLength(gdd)));
  await assert.rejects(run('verify', driveCopy), /Backup file failed verification/u);
  await assert.rejects(run('restore', driveCopy, restored), /Backup file failed verification/u);
  await assert.rejects(stat(restored), { code: 'ENOENT' });
  await writeFile(savedAsset, gdd);
  const snapshot = JSON.parse(await readFile(join(driveCopy, 'gamebrain-backup.json'), 'utf8'));
  const fingerprint = value => createHash('sha256').update(value).digest('hex');
  const rehearsal = JSON.parse((await exec(process.execPath, [cli, 'rehearse', driveCopy, root, project, asset.versionId, release],
    { timeout: 25_000, env: { ...process.env, GAMEBRAIN_PORT: 'invalid', GAMEBRAIN_DATA_DIR: source, GAMEBRAIN_MISSION_DISPATCH: '1' } })).stdout);
  assert.deepEqual({ ...rehearsal, checkedAt: undefined }, {
    projectId: project, snapshotSchema: snapshot.schema, restoredSchema: snapshot.schema, capturedAt: snapshot.capturedAt, checkedAt: undefined,
    host: { platform: process.platform, architecture: process.arch, node: process.versions.node }, missionDispatch: 'held', studioSessions: 'independent',
    library: { versionId: asset.versionId, bytes: Buffer.byteLength(gdd), sha256: fingerprint(gdd) },
    browser: { releaseId: release, entryBytes: Buffer.byteLength(web), entrySha256: fingerprint(web) }
  });
  assert.ok(Number.isFinite(Date.parse(rehearsal.checkedAt)));
  await assert.rejects(run('rehearse', driveCopy, root, project, randomUUID()), /does not have the selected Library version pinned/u);
  await assert.rejects(run('rehearse', driveCopy, copied, project, asset.versionId), /outside the backup directory/u);
  assert.equal((await readdir(root)).some(name => name.startsWith('gamebrain-rehearsal-')), false);
  assert.equal(await readFile(savedAsset, 'utf8'), gdd);
  if (process.platform !== 'win32') await chmod(join(copied, 'portable-packages', 'verified-fixture', 'launch'), 0o600);
  assert.match((await run('restore', driveCopy, restored)).stdout, /Restored Studio with mission dispatch held/u);
  await assert.rejects(run('restore', driveCopy, restored), /EEXIST/u);
  if (process.platform !== 'win32') {
    assert.equal((await stat(join(restored, 'portable-packages', 'verified-fixture', 'launch'))).mode & 0o777, 0o700);
  }
  const recordFile = join(restored, 'studio-recovery.json');
  const recoveryRecord = await readFile(recordFile, 'utf8');
  assert.equal(JSON.parse(recoveryRecord).complete, true);
  await writeFile(recordFile, '{"complete":false}');
  // Use the same cold-start allowance as startStudio below. A timeout or
  // unrelated crash must never count as a refusal, even on a mounted drive.
  const restoredDb = join(restored, 'studio.sqlite');
  const beforeRefusal = fingerprint(await readFile(restoredDb));
  const beforeFiles = (await readdir(restored)).sort();
  await assert.rejects(exec(process.execPath, [studioEntry], { timeout: 20_000, cwd: root,
    env: { ...studioEnv, GAMEBRAIN_MISSION_DISPATCH: '1' } }), error => {
    assert.equal(error.killed, false);
    assert.equal(error.code, 1);
    assert.match(error.stderr, /This Studio restore is incomplete/u);
    assert.doesNotMatch(error.stdout, /GameBrain is running/u);
    return true;
  });
  assert.deepEqual((await readdir(restored)).sort(), beforeFiles);
  assert.equal(fingerprint(await readFile(restoredDb)), beforeRefusal);
  await writeFile(recordFile, recoveryRecord);

  let deliveries = 0;
  server = createServer((request, response) => {
    deliveries += 1;
    request.resume();
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ deliveries: [{ id: 'restored-fixture', recipientAgentId: 'fixture-qa', status: 'completed' }] }));
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  await writeFile(join(automation, 'url'), `http://127.0.0.1:${server.address().port}`);
  await writeFile(join(automation, 'token'), 'fixture-token');
  async function startStudio(dispatch) {
    const env = { ...studioEnv };
    if (dispatch !== undefined) env.GAMEBRAIN_MISSION_DISPATCH = dispatch;
    child = spawn(process.execPath, [studioEntry], { env, cwd: root, stdio: ['ignore', 'pipe', 'pipe'], timeout: 20_000 });
    const errors = [];
    child.stderr.on('data', chunk => errors.push(chunk));
    const lines = createInterface({ input: child.stdout });
    for await (const line of lines) {
      const startup = /^GameBrain is running at (http:\/\/127\.0\.0\.1:\d+)$/u.exec(line);
      if (startup) return startup[1];
    }
    assert.fail('The restored Studio did not start. ' + Buffer.concat(errors).toString());
  }

  const origin = await startStudio();
  const login = await fetch(origin + '/studio/sign-in', { method: 'POST', redirect: 'manual',
    headers: { Origin: origin }, body: new URLSearchParams({ key }) });
  assert.equal(login.status, 303);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const get = (path, authenticated = true) => fetch(origin + path, {
    redirect: 'manual', headers: { Cookie: authenticated ? cookie : '' }
  });
  assert.match(await (await get('/studio')).text(), /Mission dispatch is held/u);
  const page = await (await get('/studio/projects/' + project)).text();
  assert.ok(page.includes(brief) && page.includes('Original private audience note.'));
  const pendingPath = `/studio/projects/${project}/revisions/${pendingRevision}/listing-preview?savedDraft=yes`;
  assert.equal((await get(pendingPath, false)).status, 303);
  const restoredDraft = await (await get(pendingPath)).text();
  assert.match(restoredDraft, /Release draft saved\./u);
  assert.match(restoredDraft, /https:\/\/example\.test\/station-next/u);
  assert.doesNotMatch(await (await get('/', false)).text(), /Next station release/u);
  const playerLogin = await fetch(origin + '/community/sign-in', { method: 'POST', redirect: 'manual',
    headers: { Origin: origin }, body: new URLSearchParams(player) });
  assert.equal(playerLogin.status, 303);
  const threadUrl = origin + '/community/feedback/' + trackedFeedback;
  const playerCookie = playerLogin.headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(threadUrl, { redirect: 'manual' })).status, 303);
  const thread = await (await fetch(threadUrl, { headers: { Cookie: playerCookie } })).text();
  assert.ok(thread.includes('The radio paused here.') && thread.includes(reply));
  assert.ok(thread.includes('Third pulse still pauses.') && thread.includes('Open my new report'));
  const repeatPath = /href="(\/community\/feedback\/[a-f0-9-]+)">Open my new report/u.exec(thread)[1];
  const repeatThread = await (await fetch(origin + repeatPath, { headers: { Cookie: playerCookie } })).text();
  assert.ok(repeatThread.includes('Recovery build') && repeatThread.includes('Third pulse still pauses.') && repeatThread.includes('/community/feedback/' + trackedFeedback));
  const document = `/studio/library/assets/${asset.assetId}/versions/${asset.versionId}/download`;
  assert.equal((await get(document, false)).status, 401);
  assert.equal(await (await get(document)).text(), gdd);
  assert.match(await (await get(`/studio/projects/${project}/revisions/${revision}/play`)).text(), /Recovery build/u);
  const liveCanvas = await (await get(`/studio/projects/${project}/canvas?note=${canvasNote}`)).text();
  const defaultCanvas = await (await get(`/studio/projects/${project}/canvas`)).text();
  assert.ok(defaultCanvas.includes(`data-revision="${revision}"`) && defaultCanvas.includes('Restore Next station release'));
  assert.ok(liveCanvas.includes(`data-revision="${revision}"`) && liveCanvas.includes('Restore the original signal timing.'));
  const privatePlayer = liveCanvas.match(/src="(\/screen-assets\/[^"]+)"/u)[1];
  assert.equal(await (await get(privatePlayer)).text(), web);
  assert.equal(await (await get(`/play-assets/${release}/`, false)).text(), web);
  await setTimeout(3200);
  assert.equal(deliveries, 0);
  const probe = openStudio(join(restored, 'studio.sqlite'));
  try {
    const current=probe.production.latest(project).outputs[0];
    const cast=probe.production.cast.view(project,current.plan,current.id,{from:movie,take:performer});
    assert.equal(cast.performance.name,'Signal runner');
    assert.equal(cast.local.id,role);
    assert.deepEqual(cast.local.data,{...cast.performance.data,name:'Radio host'});
    const [work]=probe.production.work.list(project,current.id).rows;
    assert.equal(work.href,'/studio/projects/'+project+'/levels/'+linkedLevel);
    assert.equal(probe.levels.open(project,linkedLevel).data.title,'Station bridge');
    assert.equal(probe.production.work.back(project,'level',linkedLevel).piece,current.id);
    const restoredPitch=probe.production.audience.open(project,current.id);
    assert.equal(restoredPitch.attached,true);
    assert.equal(restoredPitch.draft.id,pitch);
    assert.equal(restoredPitch.active.audience,'Puzzle fans');
    assert.equal(restoredPitch.previous.audience,'Radio listeners');
    const [after,before]=probe.production.output(project,current.id).notes;
    assert.equal(after.id,repeat);
    assert.equal(after.retest,before.id);
    assert.equal(before.id,observation);
    assert.equal(after.evidence.id,revision);
    assert.equal(before.result,'revise');
    const recovered=probe.storyLab.open(project,takeId);
    assert.equal(recovered.passage.decision,approvalId);
    assert.equal(recovered.passage.revision,chapterId);
    assert.equal(recovered.passage.changed,false);
    assert.equal(recovered.passage.text,sceneExample.prose);
    assert.equal(probe.manuscript.list(project)[0].version,2);
    assert.equal(probe.storyboards.get(project,boardId,1).shots[2].picture,'One drop stays.');
    const sourceFilm=probe.chapterFilms.origin(project,boardId,1);
    assert.equal(sourceFilm.decision,approvalId);
    assert.deepEqual(sourceFilm.frames,[48,72,36]);
    assert.equal(probe.missions.details(project, mission).tasks[0].run_state, null);
  } finally {
    probe.close();
  }
  await stopStudio();
  await startStudio('1');
  for (let attempt = 0; !deliveries && attempt < 40; attempt += 1) await setTimeout(125);
  assert.ok(deliveries > 0, 'Explicitly resuming dispatch should send the restored mission to the fixture worker.');
  assert.equal(await readFile(join(source, 'studio.key'), 'utf8'), 'fixture-secret-that-stays-outside-the-backup');
});
