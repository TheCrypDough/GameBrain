import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { test } from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { downloadPressKit } from '../src/press-kit.mjs';
import { exportedFiles, releaseManifestName, releaseManifestText } from '../src/release-artifacts.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

function zipEntries(archive, { includeModes = false } = {}) {
  const end = archive.lastIndexOf(Buffer.from('504b0506', 'hex'));
  assert.ok(end >= 0, 'The ZIP needs a complete central directory.');
  const count = archive.readUInt16LE(end + 10);
  let start = archive.readUInt32LE(end + 16);
  const entries = new Map();
  for (let index = 0; index < count; index++) {
    assert.equal(archive.readUInt32LE(start), 0x02014b50);
    const method = archive.readUInt16LE(start + 10);
    const size = archive.readUInt32LE(start + 20);
    const nameLength = archive.readUInt16LE(start + 28);
    const local = archive.readUInt32LE(start + 42);
    assert.equal(archive.readUInt32LE(local), 0x04034b50);
    const offset = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28);
    const contents = archive.subarray(offset, offset + size);
    const bytes = method === 8 ? inflateRawSync(contents) : contents;
    const name = archive.toString('utf8', start + 46, start + 46 + nameLength);
    entries.set(name, includeModes ? { bytes, mode: archive.readUInt32LE(start + 38) >>> 16 } : bytes);
    start += 46 + nameLength + archive.readUInt16LE(start + 30) + archive.readUInt16LE(start + 32);
  }
  return entries;
}

async function desktopFixture(directory, platform) {
  await mkdir(join(directory, 'data'), { recursive: true });
  const executable = platform === 'linux' ? 'game' : 'game.exe';
  const launcher = Buffer.alloc(128);
  if (platform === 'linux') {
    launcher.writeUInt32BE(0x7f454c46);
    launcher[4] = 2;
    launcher[5] = 1;
    launcher.writeUInt16LE(0x3e, 18);
  } else {
    launcher.write('MZ');
    launcher.writeUInt32LE(64, 0x3c);
    launcher.write('PE\0\0', 64);
    launcher.writeUInt16LE(0x8664, 68);
  }
  await writeFile(join(directory, executable), launcher, { mode: 0o755 });
  await writeFile(join(directory, 'data', 'chapter one.pck'), platform);
  await writeFile(join(directory, releaseManifestName), releaseManifestText({
    engine: 'godot', version: 'fixture', platform, architecture: 'x64', executable, preset: 'Fixture',
    smoke: { resource: 'res://smoke.gd', passed: true },
    boot: { headless: true, frameLimit: 30, marker: 'Scene ready.', passed: true },
    artifacts: await exportedFiles(directory)
  }));
}

test('SteamPipe exports only the accepted exact desktop builds and builds separate portable depots', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'gamebrain-steam-test-'));
  const store = openStudio(':memory:');
  const key = 'steam-preview-fixture-key';
  const server = createStudioServer({ store, accessKey: key });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(directory, { recursive: true });
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie;
  const send = (path, fields, auth = true) => fetch(origin + path, {
    redirect: 'manual', headers: { Origin: origin, ...(auth && cookie && { Cookie: cookie }) },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) })
  });
  const login = await send('/studio/sign-in', { key });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const fields = { title: 'Quiet Beacon', media: 'game', creator: 'Fixture', description: 'Restore a signal.' };
  const projectId = store.createProject(fields);
  const otherProject = store.createProject({ ...fields, title: 'Other Beacon' });
  const studioProject = `/studio/projects/${projectId}`;
  const steam = `${studioProject}/marketing/steam`;
  assert.equal((await send(steam, undefined, false)).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(steam, { appId: '1000' }, false)).status, 401);
  assert.match(await (await send(`${studioProject}/marketing`)).text(), /SteamPipe kit/u);
  assert.match(await (await send(steam)).text(), /Accept a verified Windows or Linux revision/u);

  const windowsFolder = join(directory, 'windows');
  const linuxFolder = join(directory, 'linux');
  await desktopFixture(windowsFolder, 'windows');
  await desktopFixture(linuxFolder, 'linux');
  async function addRevision(id, label, buildDirectory) {
    const response = await send(`/studio/projects/${id}/revisions`, { label, destination: 'external', buildDirectory,
      url: 'https://example.test/beacon', notes: 'Checked desktop export.' });
    assert.equal(response.status, 303, await response.text());
    return store.projectDetails(id).revisions[0].id;
  }
  const windowsRevision = await addRevision(projectId, 'Windows accepted candidate', windowsFolder);
  const linuxRevision = await addRevision(projectId, 'Linux accepted candidate', linuxFolder);
  const foreign = await addRevision(otherProject, 'Foreign desktop', windowsFolder);
  const request = { appId: '1000', windowsRevision, windowsFolder, windowsDepot: '1001', linuxRevision, linuxFolder, linuxDepot: '1002' };
  assert.equal((await send(steam, request)).status, 409);
  const approval = { reviewer: 'QA', decision: 'accepted', evidence: 'Verified the packaged build.' };
  store.review(projectId, windowsRevision, approval);
  store.review(projectId, linuxRevision, approval);
  store.review(otherProject, foreign, approval);
  const form = await (await send(steam)).text();
  assert.match(form, /Windows accepted candidate/u);
  assert.match(form, /Linux accepted candidate/u);
  assert.doesNotMatch(form, /Foreign desktop/u);
  for (const invalid of [{ appId: '4294967296' }, { windowsDepot: '0' }, { linuxDepot: '1001' }, { windowsFolder: '' }]) {
    assert.equal((await send(steam, { ...request, ...invalid })).status, 400);
  }
  assert.equal((await send(steam, { ...request, windowsRevision: foreign })).status, 409);
  assert.equal((await send(steam, { ...request, windowsRevision: linuxRevision })).status, 409);

  const response = await send(steam, request);
  assert.equal(response.status, 200, response.ok ? undefined : await response.text());
  assert.equal(response.headers.get('content-disposition'), 'attachment; filename="gamebrain-steampipe-1000.zip"');
  const entries = zipEntries(Buffer.from(await response.arrayBuffer()), { includeModes: true });
  const manifest = JSON.parse(entries.get('steam-kit.json').bytes);
  assert.equal(manifest.preview, true);
  assert.ok(entries.has('output/'));
  const app = entries.get(manifest.appScript).bytes.toString();
  assert.match(app, /"Preview" "1"/u);
  assert.doesNotMatch(app, /SetLive|Local"/u);
  assert.deepEqual(manifest.depots.map(({ id, executable }) => [id, executable]), [['1001', 'game.exe'], ['1002', 'game']]);
  for (const depot of manifest.depots) {
    assert.match(app, new RegExp(`"${depot.id}" "depot_build_${depot.id}\\.vdf"`, 'u'));
    assert.ok(entries.get(depot.script).bytes.toString().includes(`"ContentRoot" "../${depot.content}"`));
    assert.ok(!entries.has(`${depot.content}/${releaseManifestName}`));
    for (const file of depot.files) {
      const { bytes, mode } = entries.get(`${depot.content}/${file.path}`);
      assert.equal(bytes.length, file.bytes);
      assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256);
      assert.equal(mode & 0o111, depot.platform === 'linux' && file.path === depot.executable ? 0o111 : 0);
    }
  }
  assert.equal(store.catalog().length, 0);

  const linuxFile = join(linuxFolder, 'data', 'chapter one.pck');
  await writeFile(linuxFile, 'altered after review');
  assert.equal((await send(steam, request)).status, 409);
  const manifestPath = join(linuxFolder, releaseManifestName);
  const updated = JSON.parse(await readFile(manifestPath, 'utf8'));
  updated.artifacts = await exportedFiles(linuxFolder, { skipManifest: true });
  await writeFile(manifestPath, releaseManifestText(updated));
  assert.equal((await send(steam, request)).status, 409);

  const singleRequest = { appId: '1000', windowsRevision, windowsFolder, windowsDepot: '1001' };
  const singleResponse = await send(steam, singleRequest);
  assert.equal(singleResponse.status, 200);
  const singleKit = zipEntries(Buffer.from(await singleResponse.arrayBuffer()));
  assert.deepEqual(JSON.parse(singleKit.get('steam-kit.json')).depots.map(depot => depot.platform), ['windows']);
  const release = store.publish(projectId, windowsRevision);
  const communityCookie = await store.community.register({ handle: 'kit-player', password: 'test fixture password' }, origin);
  const viewer = store.community.viewer(origin, communityCookie);
  store.moderation.fileReport(release, viewer.id, { category: 'rights', details: 'Check the content rights.' });
  const [report] = store.moderation.dashboard().pending.rows;
  store.moderation.decide(report.id, { action: 'hold', note: 'Rights review pending.' });
  assert.equal((await send(steam, singleRequest)).status, 409);
  assert.doesNotMatch(await (await send(steam)).text(), /Windows accepted candidate/u);
});

test('aborts the ZIP if an approved asset changes while streaming', async () => {
  const response = new Writable({ write(_chunk, _encoding, done) { done(); } });
  response.setHeader = () => {};
  const version = { filename: 'poster.png', label: 'v1', title: 'Poster', kind: 'image', size: 8 };
  const libraryFiles = {
    async verify() {},
    async *archiveChunks() {
      yield Buffer.from('one');
      throw new Error('Asset changed during export.');
    }
  };
  await assert.rejects(downloadPressKit(response, { id: 'fixture', created_at: '2026-12-05T12:00:00Z' },
    { copy: [] }, '', [version], libraryFiles), /Asset changed during export/u);
});

test('turns a private campaign and marketing handoff into versioned, approved release copy', async t => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-marketing-test-')));
  const accessKey = 'studio-fixture-marketing-key';
  const filename = join(directory, 'studio.sqlite');
  const sourceDirectory = join(directory, 'source');
  const storageDirectory = join(directory, 'library');
  const libraryFiles = createLibraryFiles({ sourceDirectory, storageDirectory });
  const mediaBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+kv1sAAAAASUVORK5CYII=', 'base64');
  await mkdir(sourceDirectory);
  await writeFile(join(sourceDirectory, 'beacon.png'), mediaBytes);
  const sent = [];
  const report = 'Rough positioning pass. <Private note from the specialist.>';
  const runner = {
    async queue(message) { sent.push(message); return { deliveryId: 'marketing-delivery' }; },
    async delivery() { return { id: 'marketing-delivery', status: 'completed', answer: report }; }
  };
  let store;
  let server;
  let studio;
  let cookie;
  async function stop() {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store?.close();
    store = null;
  }
  t.after(async () => {
    await stop();
    await rm(directory, { recursive: true });
  });
  function send(path, fields, { authorized = true, origin = studio } = {}) {
    return fetch(studio + path, {
      method: fields ? 'POST' : 'GET', body: fields && new URLSearchParams(fields), redirect: 'manual',
      headers: { Origin: origin, Cookie: authorized ? cookie : '' }
    });
  }
  async function start() {
    store = openStudio(filename);
    server = createStudioServer({ store, accessKey, runner, libraryFiles });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    studio = `http://127.0.0.1:${server.address().port}`;
    const login = await send('/studio/sign-in', { key: accessKey }, { authorized: false });
    cookie = login.headers.get('set-cookie').split(';')[0];
  }
  await start();
  const projectFields = { title: 'Quiet Beacon', media: 'game', creator: 'Foxtail Studio', description: 'Restore a lonely station.' };
  const create = await send('/studio/projects', projectFields);
  const project = create.headers.get('location');
  const projectId = project.split('/').at(-1);
  const marketing = `${project}/marketing`;
  const otherId = store.createProject({ ...projectFields, title: 'Another game' });
  const other = `/studio/projects/${otherId}/marketing`;
  const brief = { audience: 'Late-night arcade players', positioning: 'Tuning and timing', goal: 'Invite fifty private playtesters', version: '0' };
  assert.match(await (await send(project)).text(), /\/marketing">Marketing/u);
  assert.equal((await send(marketing, null, { authorized: false })).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(`${marketing}/brief`, brief, { origin: 'https://example.test' })).status, 403);
  assert.equal((await send(`${marketing}/mission`, {})).status, 409);
  assert.equal((await send(`${marketing}/brief`, brief)).status, 303);
  assert.equal((await send(`${marketing}/brief`, { ...brief, goal: 'A stale edit' })).status, 409);

  const mission = (await send(`${marketing}/mission`, {})).headers.get('location');
  const missionId = mission.split('/').at(-1);
  assert.match(await (await send(mission)).text(), /Invite fifty private playtesters/u);
  const task = { specialist: 'Social Media Specialist', agentId: 'social', action: 'prepare-marketing', instructions: 'Prepare short social copy.' };
  assert.equal((await send(`${project}/missions/scope`, { workspace: directory, agents: 'social', mode: 'mission', 'allow-prepare-marketing': 'yes' })).status, 303);
  assert.equal((await send(`${mission}/tasks`, task)).status, 303);
  let at = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  assert.equal(await worker.tick(), false);
  const details = store.missions.details(projectId, missionId);
  const taskId = details.tasks[0].id;
  assert.equal((await send(`${marketing}?source=${taskId}`)).status, 404);
  assert.equal((await send(`${mission}/authorize`, { mode: 'mission', reviewed: details.reviewKey })).status, 303);
  assert.equal(await worker.tick(), true);
  at += 4000;
  assert.equal(await worker.tick(), true);
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /Invite fifty private playtesters/u);
  assert.match(sent[0].text, /Prepare reviewable drafts/u);
  assert.equal(store.missions.details(projectId, missionId).complete, true);
  assert.match(await (await send(mission)).text(), /Use report as marketing draft/u);
  assert.equal((await send(`${other}?source=${taskId}`)).status, 404);

  const revision = { label: '0.1', destination: 'browser', url: 'https://example.test/play', notes: 'Private revision notes' };
  assert.equal((await send(`${project}/revisions`, revision)).status, 303);
  const revisionId = store.projectDetails(projectId).revisions[0].id;
  const staged = await (await send(`${marketing}?source=${taskId}`)).text();
  assert.match(staged, /&lt;Private note from the specialist\.&gt;/u);
  assert.doesNotMatch(staged, /<Private note/u);
  const draft = { revisionId, sourceTaskId: taskId, channel: 'social', title: 'Launch post', copy: 'Draft launch copy' };
  assert.equal((await send(`${other}/assets`, draft)).status, 404);
  const asset = await send(`${marketing}/assets`, draft);
  assert.equal(asset.status, 303);
  const assetId = asset.headers.get('location').split('#asset-')[1];
  const assetPath = `${marketing}/assets/${assetId}`;
  const releaseCopy = 'After dark, the signal is yours. Play Quiet Beacon.';
  assert.equal((await send(`${assetPath}/save`, { ...draft, copy: releaseCopy, version: '1' })).status, 303);
  assert.equal((await send(`${assetPath}/approve`, { version: '1' })).status, 409);
  assert.equal((await send(`${assetPath}/approve`, { version: '2' })).status, 303);
  assert.equal((await send(`${assetPath}/save`, { ...draft, version: '2' })).status, 409);
  const imported = await send('/studio/library/assets', { title: 'Beacon portrait', label: 'Approved composition', file: 'beacon.png',
    credit: 'Foxtail Studio', rights: 'Press use with credit' });
  const [libraryPath, versionId] = imported.headers.get('location').split('#version-');
  const pinned = `${libraryPath}/versions/${versionId}/pin`;
  assert.equal((await send(`${marketing}/media`, { revisionId, versionId })).status, 404);
  assert.equal((await send(pinned, { projectId })).status, 303);
  assert.equal((await send(`${other}/media`, { revisionId, versionId })).status, 404);
  const pressDraft = await send(`${marketing}/media`, { revisionId, versionId });
  const pressId = pressDraft.headers.get('location').split('#media-')[1];
  assert.ok(pressId);
  assert.equal((await send(`${marketing}/media`, { revisionId, versionId })).headers.get('location'), pressDraft.headers.get('location'));
  const pressPath = `${marketing}/media/${pressId}`;
  assert.match(await (await send(marketing)).text(), /Review Library version[\s\S]*Press use with credit/u);
  const revisionPath = `${project}/revisions/${revisionId}`;
  assert.equal((await send(`${revisionPath}/publish`, {})).status, 409);
  const review = { decision: 'accepted', reviewer: 'QA', evidence: 'The station completes.' };
  assert.equal((await send(`${revisionPath}/review`, review)).status, 303);
  assert.equal((await send(`${revisionPath}/publish`, {})).status, 303);
  const release = store.catalog()[0].id;
  const kit = `${marketing}/releases/${release}/export`;
  const zip = `${kit}?format=zip`;
  assert.equal((await send(kit, null, { authorized: false })).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(zip, null, { authorized: false })).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(`${other}/releases/${release}/export`)).status, 404);
  assert.equal((await send(`${marketing}/assets`, { ...draft, title: 'Still private', copy: 'Draft excluded from the kit.' })).status, 303);
  assert.doesNotMatch(await (await send(`/releases/${release}/export`, null, { authorized: false })).text(), /Launch post|Campaign goal|Private revision notes/u);
  async function unzip() {
    const response = await send(zip);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'application/zip');
    return zipEntries(Buffer.from(await response.arrayBuffer()));
  }
  assert.deepEqual([...await unzip()].map(([file]) => file), ['press-kit.json', 'release-copy.txt']);
  assert.equal((await send(`${other}/media/${pressId}/approve`, {})).status, 404);
  await writeFile(join(storageDirectory, versionId), Buffer.alloc(mediaBytes.length));
  assert.equal((await send(`${pressPath}/approve`, {})).status, 409);
  await writeFile(join(storageDirectory, versionId), mediaBytes);
  assert.equal((await send(`${pressPath}/approve`, {})).status, 303);
  await writeFile(join(sourceDirectory, 'beacon.png'), Buffer.from('A newer, unapproved composition'));
  const newer = await send(`${libraryPath}/versions`, { label: 'Later composition', file: 'beacon.png' });
  const nextVersion = newer.headers.get('location').split('#version-')[1];
  assert.equal((await send(`${libraryPath}/versions/${nextVersion}/pin`, { projectId })).status, 303);
  assert.equal((await send(`${marketing}/media`, { revisionId, versionId: nextVersion })).status, 303);

  await stop();
  await start();
  const download = await send(kit);
  assert.match(download.headers.get('content-disposition'), /attachment; filename="gamebrain-share-.*\.txt"/u);
  const text = await download.text();
  assert.ok(text.includes(releaseCopy));
  assert.ok(text.includes(`${studio}/releases/${release}`));
  assert.doesNotMatch(text, /Private note|private playtesters|Draft excluded|Private revision notes/u);
  assert.deepEqual((await (await send(`${kit}?format=json`)).json()).copy,
    [{ channel: 'social', title: 'Launch post', copy: releaseCopy }]);
  const archive = await unzip();
  const manifest = JSON.parse(archive.get('press-kit.json'));
  assert.deepEqual(manifest.media, [{
    path: 'media/001-beacon.png', title: 'Beacon portrait', version: 'Approved composition', kind: 'image', bytes: mediaBytes.length,
    sha256: createHash('sha256').update(mediaBytes).digest('hex'), credit: 'Foxtail Studio', rights: 'Press use with credit'
  }]);
  assert.deepEqual(archive.get(manifest.media[0].path), mediaBytes);
  assert.match(archive.get('release-copy.txt').toString(), /Play Quiet Beacon/u);
  assert.doesNotMatch(archive.get('press-kit.json').toString(), /Later composition|private playtesters|Private revision notes/u);
  await writeFile(join(storageDirectory, versionId), Buffer.alloc(mediaBytes.length));
  assert.equal((await send(zip)).status, 409);
  await writeFile(join(storageDirectory, versionId), mediaBytes);
  store.library.unpin(projectId, versionId);
  assert.equal(JSON.parse((await unzip()).get('press-kit.json')).media.length, 0);
  assert.equal((await send(pinned, { projectId })).status, 303);

  const next = store.addRevision(projectId, { ...revision, label: '0.2' });
  store.review(projectId, next, review);
  const newRelease = store.publish(projectId, next);
  assert.equal((await send(`${marketing}/releases/${newRelease}/export`)).status, 404);
  assert.equal((await send(`${marketing}/releases/${newRelease}/export?format=zip`)).status, 404);
  assert.equal((await send(kit)).status, 200);
  assert.equal((await send(`${assetPath}/retire`, {})).status, 303);
  assert.equal((await send(kit)).status, 404);
  assert.deepEqual([...await unzip()].map(([file]) => file), ['press-kit.json', 'media/001-beacon.png']);
  assert.equal((await send(`${pressPath}/retire`, {})).status, 303);
  assert.equal((await send(zip)).status, 404);
  assert.match(await (await send(marketing)).text(), /Retired/u);
  const nextPress = await send(`${marketing}/media`, { revisionId: next, versionId: nextVersion });
  const nextPressId = nextPress.headers.get('location').split('#media-')[1];
  assert.equal((await send(`${marketing}/media/${nextPressId}/approve`, {})).status, 303);
  const newZip = `${marketing}/releases/${newRelease}/export?format=zip`;
  const edition = zipEntries(Buffer.from(await (await send(newZip)).arrayBuffer()));
  assert.equal(JSON.parse(edition.get('press-kit.json')).media[0].version, 'Later composition');
  assert.equal((await send(zip)).status, 404);
  store.withdraw(projectId, newRelease);
  assert.equal((await send(newZip)).status, 404);
});
