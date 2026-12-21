import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Writable } from 'node:stream';
import { test } from 'node:test';
import { zipEntries } from '../fixtures/zip-entries.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createLmStudioModel } from '../src/lm-studio-model.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { launchTeam, marketingChannels } from '../src/marketing-store.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { downloadPressKit } from '../src/press-kit.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { exportedFiles, releaseManifestName, releaseManifestText } from '../src/release-artifacts.mjs';
import { createSteamInstallCheck } from '../src/steam-install.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio, studioSchemaVersion } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

async function desktopFixture(directory, platform, architecture = 'x64') {
  await mkdir(join(directory, 'data'), { recursive: true });
  const executable = platform === 'linux' ? 'game' : 'game.exe';
  const launcher = Buffer.alloc(128);
  if (platform === 'linux') {
    launcher.writeUInt32BE(0x7f454c46);
    launcher[4] = 2;
    launcher[5] = 1;
    launcher.writeUInt16LE(architecture === 'arm64' ? 0xb7 : 0x3e, 18);
  } else {
    launcher.write('MZ');
    launcher.writeUInt32LE(64, 0x3c);
    launcher.write('PE\0\0', 64);
    launcher.writeUInt16LE(0x8664, 68);
  }
  await writeFile(join(directory, executable), launcher, { mode: 0o755 });
  await writeFile(join(directory, 'data', 'chapter one.pck'), platform);
  await writeFile(join(directory, releaseManifestName), releaseManifestText({
    engine: 'godot', version: 'fixture', platform, architecture, executable, preset: 'Fixture',
    smoke: { resource: 'res://smoke.gd', passed: true },
    boot: { headless: true, frameLimit: 30, marker: 'Scene ready.', passed: true },
    artifacts: await exportedFiles(directory)
  }));
}

test('SteamPipe exports only the accepted exact desktop builds and builds separate portable depots', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'gamebrain-steam-test-'));
  const store = openStudio(':memory:');
  const key = 'steam-preview-fixture-key';
  const steamapps = join(directory, 'steamapps');
  const server = createStudioServer({ store, accessKey: key, steamInstall: createSteamInstallCheck({ steamapps }) });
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
  assert.match(await (await send(steam)).text(), /Accept a verified build revision/u);

  const windowsFolder = join(directory, 'windows');
  const linuxFolder = join(directory, 'linux');
  const linuxArm64Folder = join(directory, 'linux-arm64');
  await desktopFixture(windowsFolder, 'windows');
  await desktopFixture(linuxFolder, 'linux');
  await desktopFixture(linuxArm64Folder, 'linux', 'arm64');
  async function addRevision(id, label, buildDirectory) {
    const response = await send(`/studio/projects/${id}/revisions`, { label, destination: 'external', buildDirectory,
      url: 'https://example.test/beacon', notes: 'Checked desktop export.' });
    assert.equal(response.status, 303, await response.text());
    return store.projectDetails(id).revisions[0].id;
  }
  const windowsRevision = await addRevision(projectId, 'Windows accepted candidate', windowsFolder);
  const linuxRevision = await addRevision(projectId, 'Linux accepted candidate', linuxFolder);
  const linuxArm64Revision = await addRevision(projectId, 'Steam Frame candidate', linuxArm64Folder);
  const foreign = await addRevision(otherProject, 'Foreign desktop', windowsFolder);
  const request = { appId: '1000', windowsRevision, windowsFolder, windowsDepot: '1001', linuxRevision, linuxFolder, linuxDepot: '1002' };
  assert.equal((await send(steam, request)).status, 409);
  const approval = { reviewer: 'QA', decision: 'accepted', evidence: 'Verified the packaged build.' };
  store.review(projectId, windowsRevision, approval);
  store.review(projectId, linuxRevision, approval);
  store.review(projectId, linuxArm64Revision, approval);
  store.review(otherProject, foreign, approval);
  const form = await (await send(steam)).text();
  assert.match(form, /Windows accepted candidate/u);
  assert.match(form, /Linux accepted candidate/u);
  assert.match(form, /Accepted Linux ARM64 revision[\s\S]*Steam Frame candidate/u);
  assert.match(form, /Accepted build revision/u);
  assert.doesNotMatch(form, /Foreign desktop/u);
  for (const invalid of [{ appId: '4294967296' }, { windowsDepot: '0' }, { linuxDepot: '1001' }, { windowsFolder: '' }]) {
    assert.equal((await send(steam, { ...request, ...invalid })).status, 400);
  }
  assert.equal((await send(steam, { ...request, windowsRevision: foreign })).status, 409);
  assert.equal((await send(steam, { ...request, windowsRevision: linuxRevision })).status, 409);
  const armDepot = { linuxArm64Revision, linuxArm64Folder, linuxArm64Depot: '1003' };
  assert.equal((await send(steam, { ...armDepot, appId: request.appId, linuxArm64Revision: linuxRevision, linuxArm64Folder: linuxFolder })).status, 409);
  assert.equal((await send(steam, { ...request, ...armDepot, linuxRevision: linuxArm64Revision, linuxFolder: linuxArm64Folder })).status, 409);

  const response = await send(steam, { ...request, ...armDepot });
  assert.equal(response.status, 200, response.ok ? undefined : await response.text());
  assert.equal(response.headers.get('content-disposition'), 'attachment; filename="gamebrain-steampipe-1000.zip"');
  const entries = zipEntries(Buffer.from(await response.arrayBuffer()), { includeModes: true });
  const manifest = JSON.parse(entries.get('steam-kit.json').bytes);
  assert.equal(manifest.preview, true);
  assert.ok(entries.has('output/'));
  const app = entries.get(manifest.appScript).bytes.toString();
  assert.match(app, /"Preview" "1"/u);
  assert.doesNotMatch(app, /SetLive|Local"/u);
  assert.deepEqual(manifest.depots.map(({ id, executable, architecture, content }) => [id, executable, architecture, content]),
    [['1001', 'game.exe', 'x64', 'content/windows'], ['1002', 'game', 'x64', 'content/linux'], ['1003', 'game', 'arm64', 'content/linux-arm64']]);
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

  const installed = join(steamapps, 'common', 'Quiet Beacon');
  await mkdir(join(installed, 'data'), { recursive: true });
  const [linuxDepot] = manifest.depots.filter(depot => depot.platform === 'linux');
  for (const file of linuxDepot.files) {
    const { bytes, mode } = entries.get(linuxDepot.content + '/' + file.path);
    await writeFile(join(installed, ...file.path.split('/')), bytes, { mode: mode & 0o777 });
  }
  const stateFile = join(steamapps, 'appmanifest_1000.acf');
  const depotManifest = '18446744073709551614';
  const state = `"AppState" {
    "appid" "1000"
    "buildid" "1007"
    "StateFlags" "4"
    "installdir" "Quiet Beacon"
    "TargetBuildID" "0"
    "LastOwner" "fixture-owner"
    "InstalledDepots" { "1002" { "manifest" "${depotManifest}" "size" "133" } }
    "UserConfig" { "language" "english" "BetaKey" "qa-preview" }
    "MountedConfig" { "BetaKey" "qa-preview" }
  }`;
  const check = { revisionId: linuxRevision, appId: '1000', depotId: '1002', buildId: '1007', branch: 'qa-preview', expectedManifest: depotManifest };
  const checkPath = steam + '/install';
  await writeFile(stateFile, state);
  assert.equal((await send(checkPath, check, false)).status, 401);
  assert.equal((await send(checkPath, { ...check, revisionId: foreign })).status, 409);
  assert.equal((await send(checkPath, { ...check, branch: 'public' })).status, 409);
  assert.equal((await send(checkPath, { ...check, buildId: '1008' })).status, 409);
  assert.equal((await send(checkPath, { ...check, expectedManifest: '18446744073709551615' })).status, 409);
  assert.equal((await send(checkPath, { ...check, expectedManifest: '18446744073709551616' })).status, 400);
  for (const invalid of [state.replace('"StateFlags" "4"', '"StateFlags" "2"'),
    state.replace('"installdir" "Quiet Beacon"', '"installdir" "../outside"'), state.replace('"buildid" "1007"', '"buildid" "1007" "BuildID" "1008"'),
    state.replace('"TargetBuildID" "0"', '"TargetBuildID" "1009"')]) {
    await writeFile(stateFile, invalid);
    assert.equal((await send(checkPath, check)).status, 409);
  }
  await writeFile(stateFile, state);

  const installedAsset = join(installed, 'data', 'chapter one.pck');
  await writeFile(installedAsset, 'win64');
  assert.equal((await send(checkPath, check)).status, 409);
  await writeFile(installedAsset, 'linux');
  if (process.platform === 'linux') {
    const outside = join(directory, 'outside.pck');
    await writeFile(outside, 'linux');
    await rm(installedAsset);
    await symlink(outside, installedAsset);
    assert.equal((await send(checkPath, check)).status, 409);
    await rm(installedAsset);
    await writeFile(installedAsset, 'linux');
    const launcher = join(installed, 'game');
    await chmod(launcher, 0o644);
    assert.equal((await send(checkPath, check)).status, 409);
    await chmod(launcher, 0o755);
  }
  assert.deepEqual(store.steamInstalls.list(projectId), []);
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await context.addCookies([{ name, value, url: origin }]);
      const page = await context.newPage();
      await page.goto(origin + steam);
      await page.getByLabel('Accepted build revision').selectOption(linuxRevision);
      await page.getByLabel('Installed Steam app ID').fill(check.appId);
      await page.getByLabel('Expected Steam build ID').fill(check.buildId);
      await page.getByLabel('Installed depot ID').fill(check.depotId);
      await page.getByLabel('Expected depot manifest ID (optional)').fill(depotManifest);
      await page.getByLabel('Expected Steam branch').fill(check.branch);
      await page.getByRole('button', { name: 'Verify installed build', exact: true }).click();
      await page.getByText('2 reviewed files matched', { exact: false }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    } finally { await browser.close(); }
  }
  const verified = await send(checkPath, check);
  assert.equal(verified.status, 303, await verified.text());
  assert.equal(verified.headers.get('location'), steam + '#install-checks');
  assert.equal((await send(checkPath, check)).status, 303);
  const checks = store.steamInstalls.list(projectId);
  assert.equal(checks.length, 1);
  assert.deepEqual([checks[0].revision_id, checks[0].build_id, checks[0].depot_manifest, checks[0].branch, checks[0].files],
    [linuxRevision, '1007', depotManifest, 'qa-preview', 2]);
  const receipt = await (await send(steam)).text();
  assert.match(receipt, /2 reviewed files matched[\s\S]*18446744073709551614/u);
  assert.doesNotMatch(receipt, /fixture-owner|appmanifest_1000/u);
  assert.deepEqual(store.steamInstalls.list(otherProject), []);
  const editor=steam+'/review',book=store.steamReviews;
  const trial={kind:'demo',items:[{name:'Text',mode:'authored',origin:'Writing',rights:'License',feature:'Opening'}],
    appId:check.appId,depotId:check.depotId,buildId:check.buildId,branch:check.branch,manifest:depotManifest,
    packageId:'3001',revision:linuxRevision,allow:'game\ndata/chapter one.pck',exclude:'Chapter two'};
  const postReview=(record,parent='')=>send(editor,{record:JSON.stringify(record),parent});
  assert.equal((await postReview({...trial,revision:foreign})).status,409);
  let parent='';
  for(const change of [{branch:'public'},{manifest:'1'},{depotId:'1005'},{buildId:'1010'},{appId:'999'}]){
    const {id}=await (await postReview({...trial,...change},parent)).json();
    assert.equal(book.open(projectId,id).currentInstall,false);
    parent=id;
  }
  const {id:reviewId}=await (await postReview(trial,parent)).json();
  const saved=book.open(projectId,reviewId);
  assert.equal(saved.currentInstall,true);
  assert.equal(saved.proof.info.launcher,'game');
  assert.deepEqual(saved.demo.missing,[]);
  assert.deepEqual(saved.demo.unplanned,[]);
  assert.equal(saved.demo.packs.length,1);
  assert.equal(saved.proof.install.files,2);
  assert.doesNotMatch(JSON.stringify(saved),/fixture-owner|appmanifest_1000/);
  const session=editor+'/'+reviewId+'/observe';
  const data={stamp:saved.digest,prior:'0',record:JSON.stringify({type:'clean',outcome:'blocked',note:'A fresh client is required.'})};
  assert.equal((await send(session,data,false)).status,401);
  assert.equal((await send(session,{...data,stamp:'old'})).status,409);
  assert.equal((await send(session,data)).status,200);
  assert.equal((await send(session,data)).status,200);
  assert.equal((await send(session,{...data,record:JSON.stringify({type:'clean',outcome:'pass',note:'stale'})})).status,409);
  assert.equal(book.open(projectId,reviewId).notes.length,1);
  if(process.env.GAMEBRAIN_TEST_CHROMIUM){
    const {chromium}=await import('playwright-core');
    const b=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
    try{
      const ui=await b.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
      ui.setDefaultTimeout(8000);
      const [name,value]=cookie.split('=');
      await ui.context().addCookies([{name,value,url:origin}]);
      await ui.goto(origin+editor+'/'+reviewId);
      const extra=join(installed,'data','Chapter two.pck');
      await writeFile(extra,'Later story');
      await ui.locator('[data-audit] summary').tap();
      assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      // Chromium 159 on Linux suppresses the folder chooser under 400 × 300.
      await ui.setViewportSize({width:430,height:812});
      await ui.locator('[data-folder]').setInputFiles(installed);
      await ui.setViewportSize({width:375,height:812});
      const result=ui.locator('[data-audit-result]');
      await result.getByText(/Chapter two/).waitFor();
      assert.match(await result.innerText(),/2 of 2 reviewed file hashes match[\s\S]*extra \(1\)/);
      await rm(extra);
      const log=ui.locator('[data-session]');
      await log.locator('[name=note]').fill('Temporary observation');
      assert.ok(await ui.locator('[data-step="idea"]').isDisabled());
      await log.getByRole('button',{name:'Clear entry'}).tap();
      assert.equal(await log.locator('[name=note]').inputValue(),'');
      assert.ok(await ui.locator('[data-step="idea"]').isEnabled());
      await log.locator('[name=type]').selectOption('promise');
      await log.locator('[name=outcome]').selectOption('fail');
      await log.locator('[name=note]').fill('Controller prompt missing.');
      await log.getByRole('button',{name:'Record observation'}).tap();
      await ui.getByText(/Test the store promise · fail/).first().waitFor();
      assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      assert.equal(book.open(projectId,reviewId).notes.length,2);
    }finally{await b.close();}
  }
  store.steamInstalls.save(projectId,linuxRevision,{...check,platform:'linux',files:2,depotManifest,checkedAt:'2026-11-08T12:00:00.000Z'});
  assert.equal(book.open(projectId,reviewId).currentInstall,false);
  assert.equal((await send(session,data)).status,409);
  const refreshed=await (await postReview(trial,reviewId)).json();
  assert.notEqual(refreshed.id,reviewId);
  assert.equal(book.open(projectId,refreshed.id).notes.length,0);
  assert.equal(book.open(projectId,refreshed.id).currentInstall,true);
  store.steamInstalls.save(projectId,linuxRevision,{...check,branch:'new-beta',platform:'linux',files:2,depotManifest,
    checkedAt:'2026-11-09T12:00:00.000Z'});
  assert.equal(book.open(projectId,refreshed.id).currentInstall,false);
  const windowsStudy=book.save(projectId,refreshed.id,{...trial,revision:windowsRevision});
  assert.ok(book.open(projectId,windowsStudy).available);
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
  const held=book.open(projectId,windowsStudy);
  assert.equal(held.available,false);
  assert.deepEqual(held.files,[]);
  assert.equal(held.demo,null);
  assert.throws(()=>book.save(projectId,windowsStudy,{...trial,revision:windowsRevision}));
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
  const prelaunch = `${marketing}/prelaunch/export?revision=${revisionId}`;
  assert.equal((await send(prelaunch, null, { authorized: false })).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(`${other}/prelaunch/export?revision=${revisionId}`)).status, 404);
  const prelaunchPreview = await (await send(revisionPath + '/listing-preview')).text();
  assert.ok(prelaunchPreview.includes(`${marketing}?revision=${revisionId}#prelaunch-kits`));
  async function unzip(path) {
    const response = await send(path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'application/zip');
    return zipEntries(Buffer.from(await response.arrayBuffer()));
  }
  const copyOnly = await unzip(prelaunch);
  assert.deepEqual([...copyOnly.keys()], ['press-kit.json', 'release-copy.txt']);
  assert.doesNotMatch(copyOnly.get('release-copy.txt').toString(), /example\.test|Private revision notes|Project announcement/u);
  assert.equal(JSON.parse(copyOnly.get('press-kit.json')).stage, 'prelaunch');
  assert.deepEqual(store.catalog(), []);

  const announcement = marketing + '/announcement';
  assert.equal((await send(announcement + '/save', { version: '0', pitch: 'Follow the signal ahead of launch.' })).status, 303);
  assert.equal(JSON.parse((await unzip(prelaunch)).get('press-kit.json')).announcementUrl, undefined);
  assert.equal((await send(announcement + '/publish', { version: '1' })).status, 303);
  const campaignResponse = await send(marketing + '/audience/announcement', { label: 'Press outreach' });
  assert.equal(campaignResponse.status, 303);
  const announcementCampaign = campaignResponse.headers.get('location').split('#announcement-campaign-')[1];
  const campaignKit = `${prelaunch}&campaign=${announcementCampaign}`;
  assert.match(await (await send(marketing)).text(), /Announcement campaign \(optional\)[\s\S]*Press outreach/u);
  assert.equal((await send(prelaunch + '&campaign=unavailable')).status, 404);
  assert.equal((await send(`${revisionPath}/publish`, {})).status, 409);
  const review = { decision: 'accepted', reviewer: 'QA', evidence: 'The station completes.' };
  assert.equal((await send(`${marketing}/assets`, { ...draft, title: 'Still private', copy: 'Draft excluded from the kit.' })).status, 303);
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
  const previewKit = await unzip(prelaunch);
  const previewManifest = JSON.parse(previewKit.get('press-kit.json'));
  assert.deepEqual(previewKit.get(previewManifest.media[0].path), mediaBytes);
  assert.equal(previewManifest.media[0].rights, 'Press use with credit');
  assert.equal(previewManifest.announcementUrl, `${studio}/projects/${projectId}`);
  const attributedKit = await unzip(campaignKit);
  const attributedLink = `${previewManifest.announcementUrl}?campaign=${announcementCampaign}`;
  assert.equal(JSON.parse(attributedKit.get('press-kit.json')).announcementUrl, attributedLink);
  assert.ok(attributedKit.get('release-copy.txt').toString().includes(attributedLink));
  assert.match(await (await send(new URL(attributedLink).pathname + new URL(attributedLink).search)).text(), /data-announcement-activity/u);
  assert.equal((await send(`/projects/${projectId}`, null, { authorized: false })).status, 200);
  assert.equal(previewManifest.releaseUrl, undefined);
  assert.equal(previewManifest.destination, undefined);
  assert.doesNotMatch(previewKit.get('press-kit.json').toString(), /Later composition|Draft excluded|private playtesters|Private revision notes|example\.test/u);
  assert.match(previewKit.get('release-copy.txt').toString(), /Project announcement http:/u);
  await writeFile(join(storageDirectory, versionId), Buffer.alloc(mediaBytes.length));
  assert.equal((await send(prelaunch)).status, 409);
  await writeFile(join(storageDirectory, versionId), mediaBytes);
  assert.equal((await send(announcement + '/withdraw', { version: '2' })).status, 303);
  assert.equal((await send(campaignKit)).status, 404);
  assert.equal(JSON.parse((await unzip(prelaunch)).get('press-kit.json')).announcementUrl, undefined);

  assert.equal((await send(`${revisionPath}/review`, review)).status, 303);
  assert.equal((await send(`${revisionPath}/publish`, {})).status, 303);
  const release = store.catalog()[0].id;
  const kit = `${marketing}/releases/${release}/export`;
  const zip = `${kit}?format=zip`;
  assert.equal((await send(prelaunch)).status, 409);
  assert.equal((await send(kit, null, { authorized: false })).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(zip, null, { authorized: false })).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(`${other}/releases/${release}/export`)).status, 404);
  assert.doesNotMatch(await (await send(`/releases/${release}/export`, null, { authorized: false })).text(), /Launch post|Campaign goal|Private revision notes/u);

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
  const archive = await unzip(zip);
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
  assert.equal(JSON.parse((await unzip(zip)).get('press-kit.json')).media.length, 0);
  assert.equal((await send(pinned, { projectId })).status, 303);

  const next = store.addRevision(projectId, { ...revision, label: '0.2' });
  store.review(projectId, next, review);
  const newRelease = store.publish(projectId, next);
  assert.equal((await send(`${marketing}/releases/${newRelease}/export`)).status, 404);
  assert.equal((await send(`${marketing}/releases/${newRelease}/export?format=zip`)).status, 404);
  assert.equal((await send(kit)).status, 200);
  assert.equal((await send(`${assetPath}/retire`, {})).status, 303);
  assert.equal((await send(kit)).status, 404);
  assert.deepEqual([...await unzip(zip)].map(([file]) => file), ['press-kit.json', 'media/001-beacon.png']);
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
  assert.equal((await send(prelaunch)).status, 409);
});

test('the marketing leads turn frozen announcement counts into a private follow-up plan', { timeout: 100_000 }, async t => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-announcement-review-')));
  const store = openStudio(join(directory, 'studio.sqlite'));
  const packets = [];
  let at = Date.now();
  const fixtureReports = ['Festival outreach had two visits and one follow. Compare reach with the same exposure window.',
    'Compare a festival newsletter feature with a creator roundup. Try the newsletter first. Ask readers to follow the project, then review tagged visits and first-time follows after a week.'];
  const liveModel = process.env.GAMEBRAIN_TEST_LAUNCH_LM_STUDIO;
  const tokenFile = process.env.GAMEBRAIN_LM_STUDIO_TOKEN_FILE;
  const live = liveModel && createLmStudioModel({ model: liveModel, address: process.env.GAMEBRAIN_LM_STUDIO_ORIGIN,
    key: tokenFile ? (await readFile(tokenFile, 'utf8')).trim() : undefined });
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, clock: () => at, backend: {
    provider: live?.provider ?? 'ollama', model: live?.model ?? 'fixture-announcement-review',
    async installedDigest() { return live ? live.installedDigest() : 'a'.repeat(64); },
    async complete(request) {
      assert.match(request.messages[0].content, /Visits count browser-days and follows count accounts/u);
      packets.push(JSON.parse(request.messages[1].content));
      if (live) return live.complete(request);
      return { complete: true, message: { role: 'assistant', content: fixtureReports[packets.length - 1] } };
    }
  } });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, localText });
  const key = 'fixture-announcement-review-key';
  const server = createStudioServer({ store, runner, accessKey: key }).listen(0, '127.0.0.1');
  t.after(async () => {
    await runner.stop();
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(directory, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields, auth = true) => fetch(origin + path, { redirect: 'manual',
    method: fields ? 'POST' : 'GET', body: fields && new URLSearchParams(fields),
    headers: { Origin: origin, Cookie: auth ? cookie : '' } });
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  function announce(title) {
    const project = store.createProject({ title, creator: 'Relay House', media: 'film', description: 'An original film.' });
    store.announcements.save(project, { version: '0', pitch: 'A midnight screening in the harbor.' });
    store.announcements.publish(project, '1');
    return project;
  }
  const project = announce('Harbor Signal');
  const unrelated = announce('Separate project');
  const campaignId = store.announcements.createCampaign(project, { label: 'Festival outreach' });
  const comparisonId = store.announcements.createCampaign(project, { label: 'Newsletter' });
  const unrelatedCampaign = store.announcements.createCampaign(unrelated, { label: 'Other channel' });
  for (const campaign of [campaignId, campaignId, comparisonId]) {
    store.announcements.recordVisit(project, { campaign, browser: randomUUID() });
  }
  const communitySession = await store.community.register({ handle: 'harbor-viewer', password: 'A private review fixture password' }, origin);
  const viewer = store.community.viewer(origin, communitySession.split(';')[0]).id;
  store.announcements.follow(project, viewer, 'add', campaignId);
  const scope = { workspace: directory, agentIds: [specialistConsultant.id], actions: ['plan'], mode: 'mission' };
  const scopeId = store.missions.saveScope(project, scope);
  const base = `/studio/projects/${project}`;
  const audience = base + '/marketing/audience';
  const route = audience + '/announcement-review';
  const question = 'Which channel should we test again?';
  const fields = { scopeId, campaignId, comparisonId, question, requestId: randomUUID() };
  assert.equal((await send(route, fields, false)).status, 401);
  assert.equal((await send(route, { ...fields, scopeId: randomUUID() })).status, 409);
  assert.equal((await send(route, { ...fields, comparisonId: unrelatedCampaign })).status, 404);
  assert.equal((await send(route, { ...fields, comparisonId: campaignId })).status, 409);
  let mission;
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + audience);
      await page.getByLabel('Campaign to review').selectOption(campaignId);
      await page.getByLabel('Compare with (optional)').selectOption(comparisonId);
      await page.getByLabel('Question for the marketing team (optional)').fill(question);
      const [created] = await Promise.all([page.waitForResponse(response =>
        new URL(response.url()).pathname === route && response.request().method() === 'POST'),
      page.getByRole('button', { name: 'Draft announcement review' }).click()]);
      assert.equal(created.status(), 303);
      mission = created.headers().location;
      fields.requestId = new URLSearchParams(created.request().postData()).get('requestId');
      await page.getByRole('heading', { name: 'Saved announcement evidence' }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    } finally {
      await browser.close();
    }
  } else {
    const response = await send(route, fields);
    assert.equal(response.status, 303, await response.text());
    mission = response.headers.get('location');
  }
  const id = mission.split('/').at(-1);
  const draft = store.missions.details(project, id);
  assert.equal(draft.state, 'draft');
  assert.deepEqual(draft.tasks.map(({ specialist, action }) => [specialist, action]),
    [['Campaign Analyst', 'plan'], ['Marketing & Audience Lead', 'plan']]);
  assert.equal((await send(mission + '/tasks/' + draft.tasks[0].id + '/remove', {})).status, 409);
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  assert.equal(await worker.tick(), false);
  store.announcements.recordVisit(project, { campaign: campaignId, browser: randomUUID() });
  assert.equal((await send(route, fields)).headers.get('location'), mission);
  assert.equal((await send(route, { ...fields, question: 'A different question' })).status, 409);
  assert.equal((await send(mission + '/authorize', { mode: 'mission', reviewed: draft.reviewKey })).status, 303);
  for (let step = 0; step < 4; step++) {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    at += 4000;
  }
  const finished = store.missions.details(project, id);
  assert.equal(finished.complete, true);
  const expected = [{ label: 'Festival outreach', visits: 2, follows: 1 }, { label: 'Newsletter', visits: 1, follows: 0 }];
  assert.deepEqual(packets.map(packet => packet.campaignEvidence.campaigns), [expected, expected]);
  assert.equal(packets[0].campaignEvidence.question, question);
  assert.equal(packets[1].priorHandoff, finished.tasks[0].answer.slice(0, 1500));
  if (live) assert.ok(finished.tasks.every(task => task.local_model === liveModel && task.model_provider === 'LM Studio'));
  else assert.deepEqual(finished.tasks.map(task => task.answer), fixtureReports);
  const canvas = await (await send(base)).text();
  assert.match(canvas, /Campaign Analyst[\s\S]*Marketing &amp; Audience Lead|Marketing &amp; Audience Lead[\s\S]*Campaign Analyst/u);
  assert.deepEqual(store.catalog(), []);

  const released = store.addRevision(project, { label: 'Premiere', destination: 'external',
    url: 'https://example.test/screening', notes: 'Private fixture.' });
  store.review(project, released, { decision: 'accepted', reviewer: 'QA', evidence: 'Reviewed premiere.' });
  store.publish(project, released);
  const run = await send(route, { ...fields, requestId: randomUUID(), scopeId: store.missions.saveScope(project, { ...scope, mode: 'yolo' }) });
  assert.equal(run.status, 303);
  const ready = store.missions.details(project, run.headers.get('location').split('/').at(-1));
  assert.equal(ready.state, 'ready');
  assert.equal(ready.announcementReview.active, false);
  assert.equal(ready.announcementReview.campaigns[0].visits, 3);
});

test('the launch team turns a frozen brief and revision into independently approved channel copy', { timeout: 150_000 }, async t => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-launch-team-')));
  const store = openStudio(join(directory, 'studio.sqlite'));
  const packets = [];
  let invalidChannel;
  let at = Date.now();
  const positioning = 'Make one promise about restoring the relay with timing. Keep the package in preview.';
  const liveModel = process.env.GAMEBRAIN_TEST_LAUNCH_LM_STUDIO;
  const tokenFile = process.env.GAMEBRAIN_LM_STUDIO_TOKEN_FILE;
  const live = liveModel && createLmStudioModel({ model: liveModel, address: process.env.GAMEBRAIN_LM_STUDIO_ORIGIN,
    key: tokenFile ? (await readFile(tokenFile, 'utf8')).trim() : undefined });
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, clock: () => at, backend: {
    provider: live?.provider ?? 'ollama', model: live?.model ?? 'fixture-launch-team',
    async installedDigest() { return live ? live.installedDigest() : 'a'.repeat(64); },
    async complete(request) {
      const packet = JSON.parse(request.messages[1].content);
      packets.push(packet);
      if (packet.channel) {
        assert.equal(request.format.additionalProperties, false);
        assert.deepEqual(request.format.required, ['title', 'copy']);
      }
      if (live && !invalidChannel) return live.complete(request);
      const content = packet.channel
        ? JSON.stringify(packet.channel === invalidChannel ? { title: 'Missing copy' }
          : { title: packet.channel + ' · Quiet Beacon', copy: 'Try the timing challenge in the Quiet Beacon preview.' })
        : positioning;
      return { complete: true, message: { role: 'assistant', content } };
    }
  } });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, localText });
  const accessKey = 'launch-team-fixture-key';
  const server = createStudioServer({ store, runner, accessKey }).listen(0, '127.0.0.1');
  t.after(async () => {
    await runner.stop();
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(directory, { recursive: true, maxRetries: 5, retryDelay: 100 });
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie;
  function send(path, fields, authenticated = true) {
    return fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual', body: fields && new URLSearchParams(fields),
      headers: { Origin: origin, Cookie: authenticated ? cookie ?? '' : '' } });
  }
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  async function advance(steps) {
    for (let index = 0; index < steps; index++) {
      assert.equal(await worker.tick(), true);
      await runner.stop();
      at += 4000;
    }
  }

  const { headers } = await send('/studio/sign-in', { key: accessKey });
  cookie = headers.get('set-cookie').split(';')[0];
  const projectFields = { title: 'Quiet Beacon', media: 'game', creator: 'Fixture Studio', description: 'Restore a signal by timing three pulses.' };
  const project = store.createProject(projectFields);
  const other = store.createProject({ ...projectFields, title: 'Private unrelated game' });
  const base = `/studio/projects/${project}`;
  const marketing = base + '/marketing';
  const revisionFields = { destination: 'browser', url: 'https://example.test/preview', notes: 'Timing and restart checked privately.' };
  const checked = store.addRevision(project, { ...revisionFields, label: 'Timing preview' });
  const newer = store.addRevision(project, { ...revisionFields, label: 'Do not use for this launch' });
  const foreign = store.addRevision(other, { ...revisionFields, label: 'Unrelated build' });
  const brief = { audience: 'Arcade puzzle fans', positioning: 'A small timing game at a relay station', goal: 'Recruit preview players', version: '0' };
  await post(marketing + '/brief', brief);
  const route = marketing + '/mission';
  const fields = { intent: 'launch-team', requestId: randomUUID(), revisionId: checked, version: '1' };
  assert.equal((await send(route, fields, false)).status, 401);
  assert.equal((await send(route, fields)).status, 409);
  const scope = { workspace: directory, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] };
  fields.scopeId = store.missions.saveScope(project, scope);
  assert.equal((await send(route, { ...fields, revisionId: foreign })).status, 404);
  assert.equal((await send(route, { ...fields, version: '0' })).status, 409);

  let mission;
  const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
      await page.goto(origin + base);
      await page.locator('#revision-' + checked).getByRole('link', { name: 'Launch copy' }).click();
      const launch = page.locator('#launch-team');
      assert.equal(await launch.getByLabel('Launch revision').inputValue(), checked);
      fields.requestId = await launch.locator('[name="requestId"]').inputValue();
      await launch.getByRole('button', { name: 'Draft launch team mission' }).click();
      await page.waitForURL('**/missions/*');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      mission = new URL(page.url()).pathname;
    } finally { await browser.close(); }
  } else {
    mission = await post(route, fields);
  }
  const id = mission.split('/').at(-1);
  const draft = store.missions.details(project, id);
  assert.equal(draft.state, 'draft');
  assert.deepEqual(draft.tasks.map(task => task.specialist), launchTeam.map(member => member.role));
  assert.equal(await worker.tick(), false);
  assert.equal((await send(`${mission}/tasks/${draft.tasks[0].id}/remove`, {})).status, 409);
  await post(marketing + '/brief', { ...brief, positioning: 'New campaign after the mission was created', version: '1' });
  assert.equal(await post(route, fields), mission);
  assert.equal((await send(route, { ...fields, revisionId: newer })).status, 409);
  await post(mission + '/authorize', { mode: 'mission', reviewed: draft.reviewKey });
  await advance(10);
  const generated = store.marketing.details(project).assets;
  const finished = store.missions.details(project, id);
  assert.equal(finished.complete, true);
  if (live) assert.ok(finished.tasks.every(task => task.local_model === liveModel && task.model_provider === 'LM Studio'));
  assert.deepEqual(generated.map(asset => asset.channel).sort(), Object.keys(marketingChannels).sort());
  assert.ok(generated.every(asset => asset.revision_id === checked && asset.mission_id === id && asset.approved_at === null));
  assert.ok(packets.every(packet => packet.releaseEvidence.label === 'Timing preview' && !packet.releaseEvidence.publiclyAvailable &&
    packet.campaignBrief.positioning === brief.positioning));
  const leadReport = finished.tasks[0].answer.slice(0, 1500);
  assert.ok(leadReport);
  if (!live) assert.equal(leadReport, positioning);
  assert.deepEqual(packets.slice(1).map(packet => packet.priorHandoff), Array(4).fill(leadReport));
  assert.doesNotMatch(JSON.stringify(packets), /example\.test|Do not use|Unrelated build|checked privately/u);
  const social = generated.find(asset => asset.channel === 'social');
  const share = await (await send(mission)).text();
  assert.match(share, new RegExp(`#asset-${social.id}">Review Social post`, 'u'));
  assert.deepEqual(store.marketing.approvedCopy(project, checked), []);
  assert.deepEqual(store.catalog(), []);
  await post(marketing + '/assets/' + social.id + '/approve', { version: '1' });
  assert.match(await (await send(marketing)).text(), new RegExp(`/launch\\?copy=${social.id}#plan-copy`, 'u'));
  assert.equal((await send(base + '/revisions/' + checked + '/publish', {})).status, 409);
  await post(base + '/revisions/' + checked + '/review', { decision: 'accepted', reviewer: 'Fixture QA', evidence: 'Timing and restart passed.' });
  await post(base + '/revisions/' + checked + '/publish', {});
  const release = store.catalog()[0].id;
  const kit = await (await send(marketing + '/releases/' + release + '/export?format=json')).json();
  assert.deepEqual(kit.copy, [{ channel: 'social', title: social.title, copy: social.copy }]);

  invalidChannel = marketingChannels.social;
  const yolo = store.missions.saveScope(project, { ...scope, mode: 'yolo' });
  const failed = await post(route, { ...fields, scopeId: yolo, requestId: randomUUID(), revisionId: newer, version: '2' });
  assert.equal(store.missions.details(project, failed.split('/').at(-1)).state, 'ready');
  await advance(4);
  assert.equal(await worker.tick(), false);
  const [, rejected, nextWriter] = store.missions.details(project, failed.split('/').at(-1)).tasks;
  assert.equal(rejected.run_state, 'failed');
  assert.match(rejected.answer, /did not return usable launch copy/u);
  assert.equal(nextWriter.run_state, null);
  assert.equal(store.marketing.details(project).assets.length, 4);
});

test('plans a channel handoff before launch and attributes activity to the exact delivered release', { timeout: 40_000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-launch-plan-'));
  const filename = join(root, 'studio.sqlite');
  const incoming = join(root, 'incoming');
  await mkdir(incoming);
  const libraryFiles = createLibraryFiles({ sourceDirectory: incoming, storageDirectory: join(root, 'library') });
  const accessKey = 'gamebrain-launch-plan-fixture';
  let store, server, origin, cookie, port, browser;
  async function stop() {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store?.close();
    store = undefined;
  }
  t.after(async () => {
    await browser?.close();
    await stop();
    await rm(root, { recursive: true, force: true });
  });
  function send(path, fields, auth = true, from = origin) {
    return fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual', body: fields && new URLSearchParams(fields),
      headers: { Origin: from, Cookie: auth ? cookie : '', Connection: 'close' } });
  }
  async function post(path, fields) {
    const result = await send(path, fields);
    assert.equal(result.status, 303, await result.text());
    return result.headers.get('location');
  }
  async function start() {
    store = openStudio(filename);
    server = createStudioServer({ store, accessKey, libraryFiles }).listen(port ?? 0, '127.0.0.1');
    await once(server, 'listening');
    port = server.address().port;
    origin = `http://127.0.0.1:${port}`;
    cookie = (await send('/studio/sign-in', { key: accessKey }, false)).headers.get('set-cookie').split(';')[0];
  }
  await start();
  const projectFields = { title: 'Signal Room', media: 'game', creator: 'Fixture', description: 'Restore the beacon.' };
  const project = store.createProject(projectFields);
  const other = store.createProject({ ...projectFields, title: 'Other project' });
  const base = `/studio/projects/${project}/marketing`;
  const entry = base + '/launch';
  const addRevision = (id, label) => store.addRevision(id, { label, destination: 'external', url: origin + '/?q=beacon', notes: 'Private QA evidence.' });
  const publish = (id, revision) => {
    store.review(id, revision, { decision: 'accepted', reviewer: 'Creator', evidence: 'The reviewed destination works.' });
    return store.publish(id, revision);
  };
  const revision = addRevision(project, 'First signal');
  const social = { channel: 'social', title: 'The beacon is back', copy: 'Three pulses restore the beacon.' };
  const copy = store.marketing.addCopy(project, { revisionId: revision, ...social });
  const untouched = store.marketing.addCopy(project, { ...social, channel: 'newsletter', title: 'Private newsletter draft', revisionId: revision });
  const fields = { assetId: copy, destination: 'Studio social account', day: '2027-01-15', requestId: randomUUID() };
  assert.equal((await send(entry)).status, 200);
  assert.equal((await send(entry, fields)).status, 404);
  store.marketing.approveCopy(project, copy, '1');
  assert.equal((await send(entry, { ...fields, assetId: untouched })).status, 404);
  const focused = entry + '?copy=' + copy;
  async function missingCopy(url) {
    const html = await (await send(url)).text();
    assert.match(html, /This link needs one active approved message/u);
    assert.doesNotMatch(html, /Add placement|name="assetId"|Prepare release handoff|Draft placement analysis/u);
    assert.ok(html.includes(`href="${entry}"`));
  }
  for (const url of [entry + '?copy=', entry + '?copy=' + untouched, focused + '&copy=' + copy, entry + '?copy=' + randomUUID()]) {
    await missingCopy(url);
  }
  const foreign = store.marketing.addCopy(other, { revisionId: addRevision(other, 'Other signal'), ...social });
  store.marketing.approveCopy(other, foreign, '1');
  await missingCopy(entry + '?copy=' + foreign);
  assert.equal((await send(entry, { ...fields, day: '2027-02-30' })).status, 400);
  assert.equal((await send(entry, fields, false)).status, 401);
  assert.equal((await send(entry, fields, true, 'https://other.test')).status, 403);
  assert.equal((await send(entry, undefined, false)).headers.get('location'), '/studio/sign-in');

  const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
  let page;
  let id = fields.requestId;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + base);
    await page.getByRole('link', { name: 'Plan a launch placement' }).click();
    assert.equal(await page.locator('#plan-copy input[name=assetId]').inputValue(), copy);
    assert.equal(await page.locator('#plan-copy .prose').innerText(), social.copy);
    assert.equal(await page.locator('#plan-copy select').count(), 0);
    await page.getByLabel('Channel or destination').fill(fields.destination);
    await page.getByLabel('Target date', { exact: true }).fill(fields.day);
    await page.getByRole('button', { name: 'Add placement' }).click();
    await page.waitForURL('**/launch#placement-*');
    id = new URL(page.url()).hash.slice('#placement-'.length);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  }
  const path = `${entry}/${id}`;
  const anchor = `${entry}#placement-${id}`;
  assert.equal(await post(entry, { ...fields, requestId: id }), anchor);
  assert.match(await (await send(entry)).text(), /Awaiting publication/u);
  assert.equal((await send(path + '/copy')).status, 409);
  assert.equal((await send(path + '/deliver', { receipt: 'Unprepared' })).status, 409);
  assert.equal((await send(`/studio/projects/${other}/marketing/launch/${id}/cancel`, {})).status, 404);
  await post(path + '/reschedule', { expectedDay: fields.day, day: '2027-01-16' });
  assert.equal((await send(path + '/reschedule', { expectedDay: fields.day, day: '2027-01-17' })).status, 409);
  const unrelated = publish(other, addRevision(other, 'Another release'));
  assert.equal((await send(path + '/prepare', { releaseId: unrelated })).status, 404);
  const releaseId = publish(project, revision);
  const newRevision = addRevision(project, 'Second signal');
  const differentRelease = publish(project, newRevision);
  async function pressDraft(revisionId, title) {
    const file = `${title}.txt`;
    const bytes = Buffer.from(`${title} for the press.`);
    await writeFile(join(incoming, file), bytes);
    const imported = await post('/studio/library/assets', { title, label: 'Press edition', file });
    const [libraryPath, versionId] = imported.split('#version-');
    await post(`${libraryPath}/versions/${versionId}/pin`, { projectId: project });
    const draft = await post(base + '/media', { revisionId, versionId });
    return { bytes, versionId, id: draft.split('#media-')[1] };
  }
  const selected = await pressDraft(revision, 'Beacon fact sheet');
  const extra = await pressDraft(revision, 'Additional background');
  const late = await pressDraft(revision, 'Late addition');
  const latest = await pressDraft(newRevision, 'Second signal fact sheet');
  for (const asset of [selected, extra, latest]) await post(`${base}/media/${asset.id}/approve`, {});
  assert.equal((await send(path + '/prepare', { releaseId: differentRelease })).status, 404);
  for (const asset of [late, latest]) {
    assert.equal((await send(path + '/prepare', { releaseId, [`press-${asset.versionId}`]: 'yes' })).status, 409);
  }
  assert.deepEqual(store.audience.campaignLinks(project), []);
  if (page) {
    await page.reload();
    const card = page.locator('#placement-' + id);
    await card.getByLabel('Published release').selectOption(releaseId);
    await card.getByText('Select press assets', { exact: true }).click();
    await card.getByLabel('Beacon fact sheet · Press edition').check();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await card.getByRole('button', { name: 'Prepare release handoff' }).click();
    await card.getByText('Ready to share', { exact: true }).waitFor();
    assert.equal(await card.getByRole('link', { name: 'Download placement kit' }).getAttribute('href'), path + '/press');
  }
  await post(path + '/prepare', { releaseId, [`press-${selected.versionId}`]: 'yes' });
  assert.equal((await send(path + '/prepare', { releaseId, [`press-${extra.versionId}`]: 'yes' })).status, 409);
  store.marketing.approveCopy(project, untouched, '1');
  await post(`${base}/media/${late.id}/approve`, {});
  const [placement] = store.launchPlan.details(project).placements;
  const campaignId = placement.campaign_id;
  assert.equal(placement.target_day, '2027-01-16');
  assert.deepEqual(store.audience.campaignLinks(project).map(link => [link.id, link.release_id]), [[campaignId, releaseId]]);
  const publicPath = `/releases/${releaseId}?campaign=${campaignId}`;
  const download = await send(path + '/copy');
  assert.equal(download.status, 200);
  assert.equal(await download.text(), `${social.title}\n\n${social.copy}\n\n${origin + publicPath}\n`);
  const kit = await (await send(`${base}/releases/${releaseId}/export?format=json&campaign=${campaignId}`)).json();
  assert.equal(kit.releaseUrl, origin + publicPath);
  assert.deepEqual(kit.copy.map(item => item.channel), ['social', 'newsletter']);
  assert.equal((await send(path + '/copy', undefined, false)).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(path + '/press', undefined, false)).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(`/studio/projects/${other}/marketing/launch/${id}/press`)).status, 404);
  async function checkPlacementKit() {
    const result = await send(path + '/press');
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('content-disposition'), `attachment; filename="gamebrain-placement-${id}.zip"`);
    const entries = zipEntries(Buffer.from(await result.arrayBuffer()));
    const manifest = JSON.parse(entries.get('press-kit.json'));
    assert.equal(manifest.releaseUrl, origin + publicPath);
    assert.deepEqual(manifest.copy, [social]);
    assert.deepEqual(manifest.media.map(item => item.sha256), [createHash('sha256').update(selected.bytes).digest('hex')]);
    assert.deepEqual(entries.get(manifest.media[0].path), selected.bytes);
  }
  await checkPlacementKit();

  const receipt = 'https://example.test/posts/fixture-signal-room';
  if (page) {
    const card = page.locator('#placement-' + id);
    assert.equal(await card.getByLabel('Tracked release URL').inputValue(), origin + publicPath);
    await card.getByLabel('Posting URL or delivery reference').fill(receipt);
    await card.getByRole('button', { name: 'Record delivery' }).click();
    await card.getByText('Delivery recorded', { exact: true }).waitFor();
    const visitor = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const activity = () => visitor.waitForResponse(response => response.url() === `${origin}/releases/${releaseId}/activity` && response.status() === 204);
    await Promise.all([activity(), visitor.goto(origin + publicPath)]);
    const [destination] = await Promise.all([visitor.context().waitForEvent('page'), activity(),
      visitor.locator('[data-release-activity]').tap()]);
    await destination.waitForURL(origin + '/?q=beacon');
  } else {
    const visitor = randomUUID();
    for (const kind of ['visit', 'open']) {
      assert.equal((await send(`/releases/${releaseId}/activity`, { kind, browser: visitor, campaign: campaignId,
        ...(kind === 'open' && { destination: 'primary' }) }, false)).status, 204);
    }
  }
  await post(path + '/deliver', { receipt });
  assert.equal((await send(path + '/deliver', { receipt: 'Different receipt' })).status, 409);
  assert.equal((await send(path + '/cancel', {})).status, 409);
  assert.equal((await send(`/releases/${releaseId}/activity`, { kind: 'open', browser: randomUUID(), campaign: campaignId }, false)).status, 204);
  const activity = store.audience.projectReport(project).links.find(link => link.id === campaignId);
  assert.deepEqual([activity.visits, activity.opens, activity.clicks, activity.destinations[0].clicks], [1, 2, 1, 1]);
  const launchHtml = await (await send(entry)).text();
  assert.match(launchHtml, /1 visit ·\s+1 destination click/u);
  assert.match(launchHtml, /Draft placement analysis/u);
  const sameTitle = store.marketing.addCopy(project, { revisionId: revision, ...social, copy: 'Listen for a second pulse.' });
  store.marketing.approveCopy(project, sameTitle, '1');
  const picked = await (await send(focused)).text();
  assert.ok(picked.includes(social.copy) && picked.includes(campaignId) && picked.includes(releaseId));
  assert.match(picked, /1 visit ·\s+1 destination click/u);
  assert.doesNotMatch(picked, /Listen for a second pulse|Private newsletter draft/u);
  const otherPlan = await (await send(entry + '?copy=' + sameTitle)).text();
  assert.match(otherPlan, /Listen for a second pulse/u);
  assert.ok(!otherPlan.includes(social.copy) && !otherPlan.includes(campaignId));
  const analysis = page ? await (async () => {
    await page.goto(origin + entry);
    assert.equal(await page.getByLabel('Approved copy').inputValue(), '');
    assert.equal(await page.getByLabel('Approved copy').evaluate(select => select.validity.valueMissing), true);
    await page.goto(origin + focused + '#plan-copy');
    await page.getByRole('link', { name: 'See placements for this message' }).click();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await page.locator('#placement-' + id).getByRole('button', { name: 'Draft placement analysis' }).click();
    await page.waitForURL('**/missions/*');
    return new URL(page.url()).pathname;
  })() : await post(base + '/audience/analysis', { releaseId, campaignId });
  const { goal } = store.missions.details(project, analysis.split('/').at(-1));
  assert.ok(goal.includes(`/releases/${releaseId}`));
  assert.match(goal, /Campaign: Studio social account[\s\S]*1 visit and 2 release opens/u);
  assert.doesNotMatch(await (await send(publicPath, undefined, false)).text(), /fixture-signal-room|Studio social account|Private newsletter draft/u);

  const cancelled = randomUUID();
  await post(entry, { ...fields, requestId: cancelled, destination: 'Store launch notice' });
  const second = `${entry}/${cancelled}`;
  await post(second + '/prepare', { releaseId });
  await post(second + '/cancel', {});
  assert.equal((await send(second + '/copy')).status, 409);
  assert.equal((await send(second + '/press')).status, 409);
  await browser?.close();
  browser = undefined;
  await stop();
  await start();
  assert.match(await (await send(anchor.split('#')[0])).text(), /Delivery recorded[\s\S]*fixture-signal-room/u);
  assert.equal(store.launchPlan.details(project).placements.find(item => item.id === id).release_id, releaseId);
  await checkPlacementKit();
  // A pre-upgrade placement already has an exact press snapshot. Keep it and
  // never infer a teaser approval from a matching release, message or file.
  const prior = join(root, 'schema-97.sqlite');
  const live = new DatabaseSync(filename);
  try { live.prepare('VACUUM INTO ?').run(prior); } finally { live.close(); }
  const previous = new DatabaseSync(prior);
  try { previous.exec('DROP TABLE teaser_placement; PRAGMA user_version = 97;'); } finally { previous.close(); }
  const upgraded = openStudio(prior);
  try {
    const original = upgraded.launchPlan.pressHandoff(project, id);
    assert.deepEqual([original.kit_id, original.release_id, original.campaign_id, original.receipt], [null, releaseId, campaignId, receipt]);
    assert.equal(original.press_versions, placement.press_versions);
    assert.deepEqual(original.versions.map(file => file.id), [selected.versionId]);
  } finally { upgraded.close(); }
  const check = new DatabaseSync(prior, { readOnly: true });
  try {
    assert.equal(check.prepare('PRAGMA user_version').get().user_version, studioSchemaVersion);
    assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(), []);
  } finally { check.close(); }
  store.marketing.retireMedia(project, selected.id);
  assert.equal((await send(path + '/press')).status, 409);
  assert.equal((await send(path + '/copy')).status, 200);
  assert.match(await (await send(entry)).text(), /A selected press asset is unavailable/u);

  const legacy = join(root, 'schema-63.sqlite');
  const connection = new DatabaseSync(filename);
  try { connection.prepare('VACUUM INTO ?').run(legacy); } finally { connection.close(); }
  const old = new DatabaseSync(legacy);
  try { old.exec('DROP TABLE library_environment; DROP TABLE film_outcome_comparison; DROP TABLE film_outcome_note; DROP TABLE library_camera_sequence; DROP TABLE canvas_version_change; DROP TABLE gameplay_finding; DROP TABLE canvas_note; DROP TABLE library_nedo_runtime; DROP TABLE library_nedo; DROP TABLE library_city; DROP TABLE library_terrain; DROP TABLE library_soma_motion; DROP TABLE library_genie_playthrough; DROP TABLE library_earth_camera; DROP TABLE steam_campaign_report; DROP TABLE release_experience_daily; DROP TABLE release_experience_seen; ALTER TABLE launch_placement DROP COLUMN press_versions; PRAGMA user_version = 63;'); } finally { old.close(); }
  const migrated = openStudio(legacy);
  try {
    const saved = migrated.launchPlan.handoff(project, id);
    assert.deepEqual([saved.release_id, saved.campaign_id, saved.receipt, saved.press_versions], [releaseId, campaignId, receipt, null]);
    const traffic = migrated.audience.campaignTotals(project).find(item => item.id === campaignId);
    assert.deepEqual([traffic.visits, traffic.clicks, traffic.starts, traffic.completions], [1, 1, 0, 0]);
  } finally { migrated.close(); }

  store.marketing.retireCopy(project, copy);
  await missingCopy(focused);
  assert.equal((await send(entry, { ...fields, requestId: randomUUID() })).status, 404);
  assert.equal((await send(path + '/copy')).status, 409);
  assert.equal((await send(path + '/press')).status, 409);
  const html = await (await send(entry)).text();
  assert.match(html, /fixture-signal-room/u);
  assert.doesNotMatch(html, /Download placement copy/u);
  const withdrawn = randomUUID();
  await post(entry, { ...fields, requestId: withdrawn, assetId: untouched, destination: 'Mailing list' });
  await post(`${entry}/${withdrawn}/prepare`, { releaseId });
  assert.equal((await send(`${entry}/${withdrawn}/copy`)).status, 200);
  store.withdraw(project, differentRelease);
  assert.equal((await send(`${entry}/${withdrawn}/copy`)).status, 409);
  assert.equal((await send(publicPath, undefined, false)).status, 404);
});

test('turns a delivered placement into approved follow-up copy with a new link to the original release', { timeout: 45_000 }, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-placement-follow-up-')));
  const store = openStudio(join(root, 'studio.sqlite'));
  const webBuilds = createWebBuilds({ storageDirectory: join(root, 'web-builds') });
  const packets = [];
  const analysis = 'The clicks show interest in opening the game. Test clarity before expanding the promotion.';
  const recommendation = 'Change the hook to one concrete action. Compare destination clicks over the next seven days.';
  const copy = { title: 'Can you restore the beacon?', copy: 'Time three pulses to bring the beacon back. Play Signal Room.' };
  let at = Date.now();
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, clock: () => at, backend: {
    provider: 'ollama', model: 'placement-follow-up-fixture', async installedDigest() { return 'a'.repeat(64); },
    async complete(request) {
      const packet = JSON.parse(request.messages[1].content);
      packets.push(packet);
      const content = packet.channel ? JSON.stringify(copy) : packet.priorHandoff ? recommendation : analysis;
      return { complete: true, message: { role: 'assistant', content } };
    }
  } });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, localText });
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  const accessKey = 'gamebrain-placement-follow-up-fixture';
  const server = createStudioServer({ store, runner, accessKey, webBuilds }).listen(0, '127.0.0.1');
  let browser;
  t.after(async () => {
    await browser?.close();
    await runner.stop();
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie;
  function send(path, fields, auth = true) {
    return fetch(origin + path, { method: fields ? 'POST' : 'GET', redirect: 'manual', body: fields && new URLSearchParams(fields),
      headers: { Origin: origin, Cookie: auth ? cookie : '', Connection: 'close' } });
  }
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key: accessKey }, false)).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Signal Room', media: 'game', creator: 'Fixture Studio', description: 'Restore a signal.' });
  const other = store.createProject({ title: 'Other game', media: 'game', creator: 'Other', description: 'Unrelated work.' });
  const base = `/studio/projects/${project}/marketing`;
  const launch = base + '/launch';
  async function publish(label) {
    const revisionId = await webBuilds.assemble([{ path: 'index.html', content: Buffer.from('<title>Signal Room</title>') }],
      build => store.addRevision(project, { label, destination: 'browser', notes: 'Private test.' }, null, null, build));
    store.review(project, revisionId, { decision: 'accepted', reviewer: 'Fixture QA', evidence: 'The destination works.' });
    return [revisionId, store.publish(project, revisionId)];
  }
  const [revisionId, releaseId] = await publish('Opening signal');
  const sentCopy = { title: 'The signal is live', copy: 'Play Signal Room.' };
  const original = store.marketing.addCopy(project, { revisionId, channel: 'social', ...sentCopy });
  store.marketing.approveCopy(project, original, '1');
  const placementId = randomUUID();
  const fields = { assetId: original, requestId: placementId, destination: 'Studio social', day: '2027-01-15' };
  await post(launch, fields);
  const first = `${launch}/${placementId}`;
  const followUp = first + '/follow-up';
  const scope = { workspace: root, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] };
  const request = { requestId: randomUUID(), scopeId: store.missions.saveScope(project, scope) };
  assert.equal((await send(followUp, request, false)).status, 401);
  assert.equal((await send(followUp, request)).status, 409);
  await post(first + '/prepare', { releaseId });
  const initialCampaign = store.launchPlan.handoff(project, placementId).campaign_id;
  await post(first + '/deliver', { receipt: 'Private publisher receipt GB-118' });
  const otherScope = store.missions.saveScope(other, scope);
  assert.equal((await send(`/studio/projects/${other}/marketing/launch/${placementId}/follow-up`, { ...request, scopeId: otherScope })).status, 404);
  assert.equal((await send(followUp, { ...request, scopeId: otherScope })).status, 409);
  const visit = { browser: randomUUID(), campaign: initialCampaign };
  for (const event of [{ ...visit, kind: 'visit' }, { ...visit, kind: 'open', destination: 'primary' }]) {
    assert.equal((await send(`/releases/${releaseId}/activity`, event, false)).status, 204);
  }
  const experience = `/releases/${releaseId}/experience`;
  assert.equal((await send(experience, { ...visit, phase: 'start' }, false)).status, 204);
  await publish('Newer release');
  const storefront = store.addRevision(project, { label: 'Steam edition', destination: 'store',
    url: 'https://store.steampowered.com/app/123456/', notes: 'Later destination.' });
  store.review(project, storefront, { decision: 'accepted', reviewer: 'Fixture QA', evidence: 'Store link confirmed.' });
  const republication = store.publish(project, revisionId, { targetRevisionIds: [storefront] });
  assert.notEqual(republication, releaseId);
  assert.deepEqual(store.releaseTargets(releaseId), []);
  assert.equal(store.releaseTargets(republication)[0].platform, 'steam');

  const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
  let missionPath;
  let page;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + `${launch}#placement-${placementId}`);
    const card = page.locator('#placement-' + placementId);
    request.requestId = await card.locator('form[action$="/follow-up"] input[name="requestId"]').inputValue();
    await card.getByRole('button', { name: 'Draft follow-up copy' }).click();
    await page.waitForURL('**/missions/*');
    await page.getByRole('heading', { name: 'Saved placement results' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    missionPath = new URL(page.url()).pathname;
  } else missionPath = await post(followUp, request);
  const missionId = missionPath.split('/').at(-1);
  const mission = () => store.missions.details(project, missionId);
  assert.deepEqual(mission().tasks.map(task => task.specialist), ['Campaign Analyst', 'Marketing & Audience Lead', 'Social Media Specialist']);
  assert.equal(await worker.tick(), false);
  assert.equal((await send(`${missionPath}/tasks/${mission().tasks[0].id}/remove`, {})).status, 409);
  const snapshot = mission().launch.followUp;
  assert.deepEqual([snapshot.releaseId, snapshot.visits, snapshot.opens, snapshot.clicks], [releaseId, 1, 1, 1]);
  assert.deepEqual([snapshot.starts, snapshot.completions], [1, 0]);
  assert.deepEqual(snapshot.sentCopy, sentCopy);
  assert.equal((await send(`/releases/${releaseId}/activity`, { ...visit, browser: randomUUID(), kind: 'visit' }, false)).status, 204);
  assert.equal((await send(experience, { ...visit, phase: 'complete' }, false)).status, 204);
  assert.equal(await post(followUp, request), missionPath);
  assert.deepEqual(mission().launch.followUp, snapshot);
  await post(missionPath + '/authorize', { mode: 'mission', reviewed: mission().reviewKey });
  for (let index = 0; index < 6; index++) {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    at += 4000;
  }
  assert.equal(mission().complete, true);
  assert.deepEqual(packets.map(packet => packet.priorHandoff), [undefined, analysis, recommendation]);
  assert.ok(packets.every(packet => packet.priorPlacement.visits === 1 && packet.releaseEvidence.id === revisionId &&
    !packet.releaseEvidence.additionalDestinations));
  assert.ok(packets.every(packet => packet.priorPlacement.hostedStarts === 1 && packet.priorPlacement.hostedCompletions === 0));
  assert.doesNotMatch(JSON.stringify(packets), /Private publisher receipt|Private test|Newer release/u);
  const revised = store.marketing.details(project).assets.find(asset => asset.mission_id === missionId);
  assert.deepEqual([revised.title, revised.copy, revised.channel, revised.revision_id, revised.approved_at],
    [copy.title, copy.copy, 'social', revisionId, null]);
  const nextId = randomUUID();
  const nextFields = { ...fields, requestId: nextId, assetId: revised.id, day: '2027-01-23' };
  assert.equal((await send(launch, nextFields)).status, 404);
  await post(`${base}/assets/${revised.id}/approve`, { version: '1' });
  await post(launch, nextFields);
  const next = `${launch}/${nextId}`;
  assert.equal((await send(next + '/prepare', { releaseId: republication })).status, 409);
  await post(next + '/prepare', { releaseId });
  const followUpCampaign = store.launchPlan.handoff(project, nextId).campaign_id;
  assert.notEqual(followUpCampaign, initialCampaign);
  assert.equal(await (await send(next + '/copy')).text(), `${copy.title}\n\n${copy.copy}\n\n${origin}/releases/${releaseId}?campaign=${followUpCampaign}\n`);
  await post(next + '/deliver', { receipt: 'Follow-up sent' });
  const secondVisit = { browser: randomUUID(), campaign: followUpCampaign };
  for (const event of [{ ...secondVisit, kind: 'visit' }, { ...secondVisit, kind: 'open', destination: 'primary' }]) {
    assert.equal((await send(`/releases/${releaseId}/activity`, event, false)).status, 204);
  }
  const campaigns = new Map(store.audience.campaignTotals(project).map(row => [row.id, [row.visits, row.clicks]]));
  assert.deepEqual([campaigns.get(initialCampaign), campaigns.get(followUpCampaign)], [[2, 1], [1, 1]]);
  const followPlan = await (await send(launch + '?copy=' + revised.id)).text();
  assert.ok(followPlan.includes(`href="${launch}#placement-${placementId}"`));
  assert.ok(followPlan.includes(followUpCampaign) && !followPlan.includes(initialCampaign));
  if (page) {
    await page.goto(origin + `${launch}#placement-${nextId}`);
    assert.equal(await page.locator('#placement-' + nextId).getByRole('link', { name: 'Previous placement' }).getAttribute('href'), `#placement-${placementId}`);
  }
  const currentWithoutSteam = store.publish(project, revisionId, { targetRevisionIds: [] });
  assert.notEqual(currentWithoutSteam, republication);
  const archivedSteam = store.marketing.launchSnapshot(project, revisionId, undefined, { publicationId: republication });
  assert.equal(archivedSteam.revision.additionalDestinations.published[0].platform, 'steam');
  const yolo = store.missions.saveScope(project, { ...scope, mode: 'yolo' });
  const ready = await post(followUp, { requestId: randomUUID(), scopeId: yolo });
  const current = store.missions.details(project, ready.split('/').at(-1));
  assert.deepEqual([current.state, current.launch.followUp.visits, current.launch.followUp.completions], ['ready', 2, 1]);
});
