import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { buffer } from 'node:stream/consumers';
import { test } from 'node:test';
import yauzl from 'yauzl';
import { godotSpecialist } from '../src/godot-runner.mjs';
import { createLocalWorker } from '../src/local-worker.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { exportedFiles, releaseManifestName, releaseManifestText } from '../src/release-artifacts.mjs';
import { releaseDownloadSchema } from '../src/release-targets.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

test('publishes one listing with reviewed Windows and Linux packages and revision-specific feedback', async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-release-downloads-')));
  const database = join(root, 'studio.sqlite');
  const studio = openStudio(database, { stateDirectory: root });
  const webBuilds = createWebBuilds({ storageDirectory: join(root, 'web') });
  const godot = { ...createLocalWorker({ jobs: studio.godotJobs, async perform(job) {
    const platform = job.workspace.endsWith('windows') ? 'windows' : 'linux';
    const outputDirectory = join(root, 'godot-builds', job.id);
    await mkdir(outputDirectory, { recursive: true });
    const executable = platform === 'windows' ? 'game.exe' : 'game';
    await writeFile(join(outputDirectory, executable), 'Fixture launcher', { mode: 0o755 });
    await writeFile(join(outputDirectory, 'game.pck'), 'Reviewed game data for ' + platform);
    const manifest = releaseManifestText({ engine: 'godot', version: 'Fixture 4', platform, architecture: 'x64', preset: platform,
      executable, smoke: { resource: 'res://smoke.gd', passed: true }, boot: { headless: true, frameLimit: 30, marker: 'Ready', passed: true },
      artifacts: await exportedFiles(outputDirectory) });
    await writeFile(join(outputDirectory, releaseManifestName), manifest);
    return { status: 'completed', outputDirectory, manifestHash: createHash('sha256').update(manifest).digest('hex'), answer: 'Checked sample package.' };
  } }), async ready() { return true; } };
  let analysisRuns = 0;
  const localText = { ...createLocalWorker({ jobs: studio.ollamaJobs, async perform(job) {
    analysisRuns += 1;
    assert.equal(job.input.specialistWork.roleId, 'campaign-analyst');
    return { status: 'completed', answer: 'Compare storefront traffic with a follow-up survey.' };
  } }), async ready() { return true; } };
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, godot, localText });
  const worker = createMissionWorker({ missions: studio.missions, runner, interval: 0 });
  const key = 'multi-platform-release-test-key';
  const server = createStudioServer({ store: studio, accessKey: key, runner, webBuilds }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await runner.stop();
    studio.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const request = (path, fields, auth = true) => fetch(origin + path, { redirect: 'manual',
    method: fields ? 'POST' : 'GET', body: fields && new URLSearchParams(fields), headers: { Origin: origin, Cookie: auth ? cookie : '' } });
  async function post(path, fields, auth) {
    const response = await request(path, fields, auth);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await request('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const projectInfo = { title: 'Relay Crossroads', creator: 'GameBrain', media: 'game', description: 'Restore the station.' };
  const project = studio.createProject(projectInfo);
  const other = studio.createProject({ ...projectInfo, title: 'Separate project' });
  const otherRevision = studio.addRevision(other, { label: 'Other build', destination: 'external',
    url: 'https://example.test/other', notes: 'Separate project.' });
  const base = '/studio/projects/' + project;
  const review = { reviewer: 'QA', decision: 'accepted', evidence: 'Reviewed this exact target.' };
  const main = await webBuilds.assemble([{ path: 'index.html', content: Buffer.from('<title>Relay Crossroads</title>') }],
    build => studio.addRevision(project, { label: 'Browser playtest', notes: 'Start the station.', destination: 'browser' }, null, null, build));
  const mainPath = base + '/revisions/' + main;
  await post(mainPath + '/review', review);
  async function packageRevision(platform) {
    const workspace = join(root, platform);
    await mkdir(workspace);
    studio.missions.saveScope(project, { workspace, mode: 'mission', agentIds: [godotSpecialist.id], actions: ['build'] });
    const draft = await post(base + '/missions', { title: 'Export ' + platform, goal: 'Package the exact station build.' });
    await post(draft + '/tasks', { specialist: godotSpecialist.name, agentId: godotSpecialist.id, action: 'build', instructions: 'Export reviewed files.' });
    const id = draft.split('/').at(-1);
    await post(draft + '/authorize', { mode: 'mission', reviewed: studio.missions.details(project, id).reviewKey });
    assert.equal(await worker.tick(), true);
    await runner.stop();
    assert.equal(await worker.tick(), true);
    const [task] = studio.missions.details(project, id).tasks;
    assert.equal(task.run_state, 'completed', task.answer);
    const label = platform === 'windows' ? 'Windows build' : 'Linux build';
    await post(base + '/revisions', { label, notes: 'Checked desktop package.', destination: 'download',
      hostedPackage: 'yes', nativeBuildId: task.delivery_id });
    return studio.projectDetails(project).revisions.find(item => item.label === label);
  }
  const windows = await packageRevision('windows');
  const linux = await packageRevision('linux');
  const steamUrl = 'https://store.steampowered.com/app/123456/Relay_Crossroads/';
  const steam = studio.addRevision(project, { label: 'Steam page', notes: 'Reviewed Steam store link.', destination: 'store', url: steamUrl });
  studio.review(project, steam, review);
  const windowsPath = base + '/revisions/' + windows.id;
  const linuxPath = base + '/revisions/' + linux.id;
  await post(windowsPath + '/review', review);
  const selected = { packageSelection: 'yes', expectedReleaseId: '',
    ['package-' + windows.id]: 'yes', ['package-' + linux.id]: 'yes', ['package-' + steam]: 'yes' };
  const previewPath = mainPath + '/listing-preview';
  const selectedPreview = previewPath + '?' + new URLSearchParams(selected);
  assert.equal((await request(selectedPreview, undefined, false)).status, 303);
  assert.equal((await request(selectedPreview)).status, 409);
  assert.equal((await request(mainPath + '/publish', selected, false)).status, 401);
  assert.equal((await request(mainPath + '/publish', selected)).status, 409);
  assert.deepEqual(studio.catalog(), []);
  await post(linuxPath + '/review', review);
  assert.equal((await request(mainPath + '/publish', { ...selected, ['package-' + otherRevision]: 'yes' })).status, 404);
  assert.equal((await request(selectedPreview + '&package-' + otherRevision + '=yes')).status, 404);
  const duplicate = studio.addRevision(project, { label: 'Second Linux build', destination: 'download', notes: 'Same target.' }, linux.buildEvidence);
  studio.review(project, duplicate, review);
  assert.equal((await request(mainPath + '/publish', { ...selected, ['package-' + duplicate]: 'yes' })).status, 409);
  assert.equal((await request(selectedPreview + '&package-' + duplicate + '=yes')).status, 409);
  const listing = await request(selectedPreview);
  assert.equal(listing.status, 200);
  assert.equal(listing.headers.get('cache-control'), 'no-store');
  const previewHtml = await listing.text();
  assert.match(previewHtml, /Private Discover listing preview/u);
  assert.match(previewHtml, new RegExp(windowsPath + '/package', 'u'));
  assert.match(previewHtml, new RegExp(linuxPath + '/package', 'u'));
  assert.ok(previewHtml.includes(steamUrl));
  assert.doesNotMatch(previewHtml, /Send feedback|release-activity\.js|Reviewed this exact target/u);
  const originalKey = /name="listingReviewKey" value="([a-f0-9]{64})"/u.exec(previewHtml)[1];
  const draftForm = { ...selected, draftReviewKey: originalKey, expectedDraftId: '' };
  const savedPath = previewPath + '?savedDraft=yes';
  assert.equal((await request(mainPath + '/release-draft', draftForm, false)).status, 401);
  assert.equal(await post(mainPath + '/release-draft', draftForm), savedPath);
  assert.equal((await request(mainPath + '/release-draft', draftForm)).status, 409);
  assert.equal((await request(savedPath, undefined, false)).status, 303);
  assert.match(await (await request('/studio')).text(), /Browser playtest[\s\S]*Release draft/u);
  const savedDraft = studio.listingDraft(project, main);
  const savedGuide = studio.releaseGuide(project, main);
  assert.equal(savedGuide.href, savedPath);
  assert.equal(savedGuide.label, 'Open saved listing');
  assert.deepEqual(new Set(savedDraft.targets), new Set([windows.id, linux.id, steam]));
  const rehearsal = mainPath + '/rehearsal';
  assert.equal((await request(rehearsal, undefined, false)).status, 303);
  assert.equal((await request(rehearsal, {})).status, 405);
  assert.equal((await request(rehearsal + '?packageSelection=yes')).status, 400);
  assert.equal((await request(rehearsal + '/clip')).status, 400);
  assert.ok((await (await request(savedPath)).text()).includes('href="' + rehearsal + '"'));
  const rehearsalResponse = await request(rehearsal);
  const rehearsalHtml = await rehearsalResponse.text();
  assert.equal(rehearsalResponse.status, 200, rehearsalHtml.slice(-320));
  assert.equal(rehearsalResponse.headers.get('cache-control'), 'no-store');
  assert.match(rehearsalHtml, /Private release rehearsal/);
  for (const destination of [windowsPath + '/package', linuxPath + '/package', steamUrl, savedPath]) {
    assert.ok(rehearsalHtml.includes('href="' + destination + '"'));
  }
  assert.doesNotMatch(rehearsalHtml, /\/publish"|release-activity\.js|Reviewed this exact target/);
  assert.deepEqual(studio.listingDraft(project, main), savedDraft);
  assert.deepEqual(studio.catalog(), []);
  await post(mainPath + '/release-details', { instructions: 'Start by tuning all three relays.' });
  assert.equal((await request(rehearsal)).status, 409);
  const changed = await request(mainPath + '/publish', { ...selected, listingReviewKey: originalKey });
  assert.equal(changed.status, 409);
  assert.match(await changed.text(), /listing preview changed/u);
  const savedForm = { ...selected, listingReviewKey: originalKey, listingDraftId: savedDraft.id };
  assert.equal((await request(mainPath + '/publish', savedForm)).status, 409);
  const staleDraft = await (await request(savedPath)).text();
  const staleGuide = studio.releaseGuide(project, main);
  assert.notEqual(staleGuide.key, savedGuide.key);
  assert.equal(staleGuide.label, 'Recheck saved listing');
  assert.match(staleDraft, /The listing has changed/u);
  assert.doesNotMatch(staleDraft, /<button class="action">Publish Browser playtest/u);
  const currentHtml = await (await request(selectedPreview)).text();
  const reviewedKey = /name="listingReviewKey" value="([a-f0-9]{64})"/u.exec(currentHtml)[1];
  assert.notEqual(reviewedKey, originalKey);
  assert.equal((await request(mainPath + '/publish', { ...selected, ['package-' + linux.id]: '', listingReviewKey: reviewedKey })).status, 409);
  const payload = join(studio.godotJobs.build(project, linux.buildEvidence.jobId).output_directory, 'game.pck');
  await writeFile(payload, 'Changed game data');
  try {
    assert.equal((await request(mainPath + '/publish', selected)).status, 409);
    assert.deepEqual(studio.catalog(), []);
  } finally {
    await writeFile(payload, 'Reviewed game data for linux');
  }

  let campaign;
  let steamReportId;
  const metrics = { firstDay: '2026-12-01', lastDay: '2026-12-04', visits: '12', trusted: '10', tracked: '7', wishlists: '3', purchases: '1' };
  let visitor;
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const secondCookie = (await request('/studio/sign-in', { key, device: 'Phone browser' }, false)).headers.get('set-cookie').split(';')[0];
      assert.notEqual(secondCookie, cookie);
      const [name, value] = secondCookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + '/studio');
      await page.getByRole('region', { name: 'Needs attention' }).getByRole('link', { name: 'Browser playtest' }).click();
      await page.getByText('Private Discover listing preview', { exact: true }).waitFor();
      await page.getByRole('link', { name: 'Play in browser' }).waitFor();
      await page.getByRole('link', { name: 'Download Windows · x64' }).waitFor();
      await page.getByRole('link', { name: 'Download Linux · x64' }).waitFor();
      await page.getByRole('link', { name: 'View on Steam' }).waitFor();
      await page.getByText('Start by tuning all three relays.').waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      assert.deepEqual(studio.catalog(), []);
      await page.getByRole('button', { name: 'Save updated release draft' }).click();
      await page.getByText('Release draft saved.', { exact: true }).waitFor();
      assert.equal((await request(mainPath + '/discard-release-draft', { expectedDraftId: savedDraft.id })).status, 409);
      const refreshed = studio.listingDraft(project, main);
      await writeFile(payload, 'Changed game data');
      try {
        assert.equal((await request(mainPath + '/publish', { ...savedForm,
          listingReviewKey: refreshed.reviewKey, listingDraftId: refreshed.id })).status, 409);
        assert.deepEqual(studio.listingDraft(project, main), refreshed);
        assert.deepEqual(studio.catalog(), []);
      } finally {
        await writeFile(payload, 'Reviewed game data for linux');
      }
      const [published] = await Promise.all([
        page.waitForResponse(response => new URL(response.url()).pathname === mainPath + '/publish' && response.request().method() === 'POST'),
        page.getByRole('button', { name: 'Publish Browser playtest' }).click()
      ]);
      assert.equal(published.status(), 303);
      const [listed] = studio.catalog();
      campaign = studio.audience.createCampaign(project, { releaseId: listed.id, label: 'Developer newsletter' });
      await page.context().route(url => url.origin + url.pathname === steamUrl, route => route.fulfill({ body: 'Local storefront fixture.' }));
      await page.goto(origin + '/releases/' + listed.id + '?campaign=' + campaign);
      await page.getByRole('link', { name: 'Download Windows · x64' }).waitFor();
      await page.getByRole('link', { name: 'Download Linux · x64' }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      const opened = () => page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/activity') &&
        new URLSearchParams(response.request().postData()).get('kind') === 'open');
      for (let click = 0; click < 2; click++) {
        const [download, activity] = await Promise.all([
          page.waitForEvent('download'), opened(), page.getByRole('link', { name: 'Download Windows · x64' }).click()
        ]);
        assert.equal(activity.status(), 204);
        visitor = new URLSearchParams(activity.request().postData()).get('browser');
        assert.ok(visitor);
        assert.match(download.suggestedFilename(), /^gamebrain-package-/u);
      }
      const [popup, storefrontClick] = await Promise.all([
        page.waitForEvent('popup'), opened(), page.getByRole('link', { name: 'View on Steam' }).click()
      ]);
      assert.equal(storefrontClick.status(), 204);
      const tagged = new URL(popup.url());
      assert.deepEqual(Object.fromEntries(tagged.searchParams), { utm_source: 'gamebrain', utm_medium: 'release', utm_campaign: `gamebrain-${campaign}` });
      await popup.close();
      await page.goto(`${origin}${base}/marketing/audience#campaign-${campaign}`);
      const card = page.locator('#campaign-' + campaign);
      await card.getByText('Record Steamworks results', { exact: true }).click();
      assert.equal(await card.getByLabel('Steamworks campaign filter').inputValue(), `gamebrain-${campaign}`);
      const form = card.locator('form').filter({ has: page.getByRole('button', { name: 'Save Steamworks results' }) });
      for (const [name, value] of Object.entries(metrics)) await form.locator(`[name="${name}"]`).fill(value);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await form.getByRole('button', { name: 'Save Steamworks results' }).click();
      await page.waitForURL('**/audience#steam-report-*');
      steamReportId = new URL(page.url()).hash.slice('#steam-report-'.length);
      assert.match(await card.locator('#steam-report-' + steamReportId).innerText(), /Wishlist additions 3 · Purchases 1/u);
    } finally { await browser.close(); }
  } else {
    await post(mainPath + '/release-draft', { ...draftForm, draftReviewKey: reviewedKey, expectedDraftId: savedDraft.id });
    await post(mainPath + '/publish', { ...savedForm, listingReviewKey: reviewedKey, listingDraftId: studio.listingDraft(project, main).id });
  }

  const [release] = studio.catalog();
  assert.equal(studio.listingDraft(project, main), undefined);
  assert.equal((await request(savedPath)).status, 404);
  assert.equal(studio.catalog().length, 1);
  assert.equal(release.revision_id, main);
  await post(mainPath + '/publish', selected);
  assert.equal(studio.catalog()[0].id, release.id);
  const livePreview = await (await request(previewPath)).text();
  assert.match(livePreview, /Windows build[\s\S]*Steam page/u);
  const liveKey = /name="listingReviewKey" value="([a-f0-9]{64})"/u.exec(livePreview)[1];
  await post(mainPath + '/release-draft', { ...draftForm, draftReviewKey: liveKey });
  await post(mainPath + '/discard-release-draft', { expectedDraftId: studio.listingDraft(project, main).id });
  assert.equal(studio.listingDraft(project, main), undefined);
  assert.equal(studio.catalog()[0].id, release.id);
  for (const platform of ['windows', 'linux']) assert.equal(studio.catalog({ platform })[0].id, release.id);
  const releasePath = '/releases/' + release.id;
  const delivery = await (await request(releasePath + '/export', undefined, false)).json();
  assert.deepEqual(delivery.downloads.map(item => item.platform), ['linux', 'windows']);
  assert.equal(delivery.destination.url, origin + releasePath + '/play');
  assert.equal(studio.audience.projectReport(project).releases.filter(item => item.current).length, 4);
  const [storefront] = delivery.storefronts;
  assert.equal(storefront.url, steamUrl);
  const steamId = new URL(storefront.releaseUrl).pathname.split('/').at(-1);
  const windowsId = new URL(delivery.downloads.find(item => item.platform === 'windows').releaseUrl).pathname.split('/').at(-1);
  const activityPath = releasePath + '/activity';
  if (!campaign) {
    campaign = studio.audience.createCampaign(project, { releaseId: release.id, label: 'Developer newsletter' });
    visitor = randomUUID();
    for (const destination of [windowsId, windowsId, steamId]) {
      assert.equal((await request(activityPath, { kind: 'open', browser: visitor, campaign, destination }, false)).status, 204);
    }
  }
  const reportRow = studio.audience.projectReport(project).releases.find(item => item.id === release.id);
  assert.equal(reportRow.opens, 1);
  assert.deepEqual(reportRow.destinations.map(item => [item.label, item.revision, item.clicks]), [
    ['Steam', 'Steam page', 1], ['Windows · x64', 'Windows build', 1]
  ]);
  const reportCampaign = studio.audience.projectReport(project).links.find(item => item.id === campaign);
  assert.deepEqual(reportCampaign.destinations, reportRow.destinations);
  const repeatedCampaign = studio.audience.createCampaign(project, { releaseId: release.id, label: 'Another link' });
  assert.equal((await request(activityPath, { kind: 'open', browser: visitor, campaign: repeatedCampaign, destination: windowsId }, false)).status, 204);
  const repeated = studio.audience.projectReport(project).links.find(item => item.id === repeatedCampaign);
  assert.deepEqual(repeated.destinations, []);
  const invalid = { kind: 'open', browser: randomUUID(), campaign, destination: randomUUID() };
  assert.equal((await request(activityPath, invalid, false)).status, 404);
  assert.equal((await request(activityPath, { ...invalid, kind: 'visit', destination: windowsId }, false)).status, 400);
  assert.doesNotMatch(JSON.stringify(delivery), /Developer newsletter|destination_key|clicks/u);
  const analysisPage = base + '/marketing/audience';
  const analysisRoute = analysisPage + '/analysis';
  const steamReportRoute = analysisPage + '/steam-report';
  const record = { campaignId: campaign, targetId: steamId, ...metrics };
  if (!steamReportId) steamReportId = (await post(steamReportRoute, record)).split('#steam-report-')[1];
  assert.equal(await post(steamReportRoute, record), `${analysisPage}#steam-report-${steamReportId}`);
  assert.equal((await request(steamReportRoute, record, false)).status, 401);
  assert.equal((await request(steamReportRoute.replace(project, other), record)).status, 404);
  assert.equal((await request(steamReportRoute, { ...record, targetId: windowsId })).status, 404);
  assert.equal((await request(steamReportRoute, { ...record, firstDay: '2026-02-30' })).status, 400);
  assert.equal((await request(steamReportRoute, { ...record, tracked: '13' })).status, 400);
  assert.equal((await request(steamReportRoute, { ...record, purchases: '2' })).status, 409);
  assert.equal((await request(steamReportRoute, { ...record, firstDay: '2026-12-03', lastDay: '2026-12-05' })).status, 409);
  const storedReport = () => studio.audience.projectReport(project).links.find(link => link.id === campaign).steamReports
    .find(item => item.id === steamReportId);
  assert.deepEqual([storedReport().appId, storedReport().purchases, storedReport().activations], ['123456', 1, null]);
  const copy = studio.marketing.addCopy(project, { revisionId: main, channel: 'social', title: 'Station release', copy: 'Restore the station.' });
  studio.marketing.approveCopy(project, copy, '1');
  const kit = await (await request(`${base}/marketing/releases/${release.id}/export?format=json&campaign=${campaign}`)).json();
  assert.equal(new URL(kit.storefronts[0].url).searchParams.get('utm_campaign'), `gamebrain-${campaign}`);
  assert.doesNotMatch(JSON.stringify(kit), /Wishlist additions|recorded_at|purchases/i);
  const steamCampaign = studio.audience.createCampaign(project, { releaseId: steamId, label: 'Direct storefront page' });
  const primaryCopy = studio.marketing.addCopy(project, { revisionId: steam, channel: 'store', title: 'Steam release', copy: 'Restore the station.' });
  studio.marketing.approveCopy(project, primaryCopy, '1');
  const steamKit = await (await request(`${base}/marketing/releases/${steamId}/export?format=json&campaign=${steamCampaign}`)).json();
  assert.equal(new URL(steamKit.destination.url).searchParams.get('utm_campaign'), `gamebrain-${steamCampaign}`);
  const primaryPage = await (await request(`/releases/${steamId}?campaign=${steamCampaign}`, undefined, false)).text();
  assert.ok(primaryPage.includes(`utm_campaign=gamebrain-${steamCampaign}" data-release-activity`));
  assert.match(await (await request(analysisPage)).text(), /Clicks by destination[\s\S]*Steam · Steam page[\s\S]*1 click/u);
  assert.equal((await request(analysisRoute, { releaseId: release.id, campaignId: campaign }, false)).status, 401);
  assert.equal((await request(analysisRoute, { releaseId: steamId, campaignId: campaign })).status, 404);
  studio.missions.saveScope(project, { workspace: root, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] });
  const analysis = await post(analysisRoute, { releaseId: release.id, campaignId: campaign });
  const analysisId = analysis.split('/').at(-1);
  const draft = studio.missions.details(project, analysisId);
  assert.match(draft.goal, /Developer newsletter[\s\S]*1 release open[\s\S]*Steam · Steam page: 1[\s\S]*Windows · x64 · Windows build: 1/u);
  assert.match(draft.goal, /Steamworks, manually recorded · App 123456 · 2026-12-01 to 2026-12-04: .*purchases 1/u);
  await post(steamReportRoute, { ...record, firstDay: '2026-12-06', lastDay: '2026-12-07', purchases: '0' });
  assert.equal((await request(steamReportRoute, { ...record, reportId: steamReportId, version: '1', lastDay: '2026-12-06' })).status, 409);
  await post(steamReportRoute, { ...record, reportId: steamReportId, version: '1', lastDay: '2026-12-05', purchases: '2' });
  assert.equal((await request(steamReportRoute, { ...record, reportId: steamReportId, version: '1', purchases: '3' })).status, 409);
  assert.deepEqual([storedReport().last_day, storedReport().purchases], ['2026-12-05', 2]);
  assert.equal(studio.missions.details(project, analysisId).goal, draft.goal);
  assert.deepEqual(draft.tasks.map(({ specialist, action }) => [specialist, action]), [['Campaign Analyst', 'plan']]);
  assert.equal(await worker.tick(), false);
  assert.equal(analysisRuns, 0);
  await post(analysis + '/authorize', { mode: 'mission', reviewed: draft.reviewKey });
  assert.equal(await worker.tick(), true);
  await runner.stop();
  assert.equal(await worker.tick(), true);
  assert.equal(studio.missions.details(project, analysisId).complete, true);
  assert.equal(analysisRuns, 1);
  const placementId = randomUUID();
  const launch = base + '/marketing/launch';
  const placement = `${launch}/${placementId}`;
  await post(launch, { requestId: placementId, assetId: copy, destination: 'Studio social account', day: '2026-12-05' });
  await post(placement + '/prepare', { releaseId: release.id });
  await post(placement + '/deliver', { receipt: 'Fixture delivery' });
  const placementCampaign = studio.launchPlan.handoff(project, placementId).campaign_id;
  await post(steamReportRoute, { ...record, campaignId: placementCampaign });
  for (const day of ['01', '02', '03', '04', '05', '06', '07', '08']) {
    await post(steamReportRoute, { ...record, campaignId: placementCampaign, firstDay: `2026-11-${day}`, lastDay: `2026-11-${day}` });
  }
  const followUpPath = await post(placement + '/follow-up', { requestId: randomUUID(), scopeId: studio.missions.scope(project).id });
  const followUpEvidence = studio.missions.details(project, followUpPath.split('/').at(-1)).launch.followUp;
  assert.deepEqual(followUpEvidence.steamReports.map(row => [row.campaign_id, row.purchases, row.activations]),
    Array.from({ length: 8 }, () => [placementCampaign, 1, null]));
  assert.equal(followUpEvidence.steamReportsOmitted, 1);
  assert.match(await (await request(followUpPath)).text(), /1 earlier Steamworks report is available in Audience activity/u);
  for (const { platform, url, releaseUrl } of delivery.downloads) {
    const response = await request(new URL(url).pathname, undefined, false);
    assert.equal(response.status, 200);
    const archive = await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()));
    for await (const file of archive.eachEntry()) {
      if (file.fileName === 'build/game.pck') {
        assert.equal((await buffer(await archive.openReadStreamPromise(file))).toString(), 'Reviewed game data for ' + platform);
      }
    }
    const page = new URL(releaseUrl).pathname;
    assert.match(await (await request(page, undefined, false)).text(), /Main release/u);
    await post(page + '/feedback', { kind: 'friction', note: 'Window mode on ' + platform }, false);
  }
  const feedback = studio.projectDetails(project).feedback;
  for (const item of feedback) {
    const target = item.note.endsWith('windows') ? windows : linux;
    const finding = studio.workbench.addFeedbackFinding(project, item.id, { title: 'Window mode',
      observed: item.note, expected: 'Open the window.' });
    assert.equal(studio.workbench.finding(project, finding).revision_id, target.id);
  }
  const signup = await request('/community/join', { handle: 'fixture-platform', password: 'A strong fixture password.' }, false);
  assert.equal(signup.status, 303);
  const reporter = studio.community.viewer(origin, signup.headers.get('set-cookie').split(';')[0]);
  const heldDownload = delivery.downloads.find(item => item.platform === 'linux');
  studio.moderation.fileReport(new URL(heldDownload.releaseUrl).pathname.split('/').at(-1), reporter.id,
    { category: 'rights', details: 'Check the rights on Linux.' });
  const [report] = studio.moderation.dashboard().pending.rows;
  const beforeHold = studio.listingPreview(project, main, savedDraft.targets);
  await post(mainPath + '/release-draft', { ...draftForm, draftReviewKey: beforeHold.reviewKey });
  studio.moderation.decide(report.id, { action: 'hold', note: 'Hold the Linux package for review.' });
  const blockedGuide = studio.releaseGuide(project, main);
  assert.equal(blockedGuide.stage, 'delivery');
  assert.equal(blockedGuide.href, base + '#revision-' + main);
  assert.equal((await request(base + '/canvas?revision=' + main)).status, 200);
  await post(mainPath + '/discard-release-draft', { expectedDraftId: studio.listingDraft(project, main).id });
  assert.equal((await request(new URL(heldDownload.url).pathname, undefined, false)).status, 404);
  const heldId = new URL(heldDownload.releaseUrl).pathname.split('/').at(-1);
  assert.equal((await request(activityPath, { ...invalid, destination: heldId }, false)).status, 404);
  assert.deepEqual(studio.catalog({ platform: 'linux' }), []);
  assert.match(await (await request(releasePath, undefined, false)).text(), /Download Windows · x64/u);
  assert.doesNotMatch(await (await request(releasePath, undefined, false)).text(), /Download Linux · x64/u);
  const [hold] = studio.moderation.dashboard().holds.rows;
  studio.moderation.restore(linux.id, { heldBy: hold.id, note: 'Linux rights verified.' });
  assert.equal((await request(mainPath + '/publish', { packageSelection: 'yes', expectedReleaseId: '' })).status, 409);
  await post(mainPath + '/publish', { packageSelection: 'yes', expectedReleaseId: release.id, ['package-' + windows.id]: 'yes' });
  const [updated] = studio.catalog();
  assert.notEqual(updated.id, release.id);
  assert.equal(storedReport().purchases, 2);
  const newCampaign = studio.audience.createCampaign(project, { releaseId: updated.id, label: 'Next publication' });
  assert.equal((await request(steamReportRoute, { ...record, campaignId: newCampaign })).status, 404);
  assert.equal((await request('/releases/' + updated.id + '/activity', { ...invalid, destination: steamId }, false)).status, 404);
  assert.equal(studio.releaseDownloads(updated.id).length, 1);
  assert.equal(studio.releaseDownloads(release.id).length, 2);
  const legacyPath = join(root, 'previous-schema.sqlite');
  const reader = new DatabaseSync(database, { readOnly: true });
  try { await backup(reader, legacyPath); } finally { reader.close(); }
  const previous = new DatabaseSync(legacyPath);
  try {
    previous.exec(releaseDownloadSchema);
    previous.exec(`INSERT INTO release_download SELECT t.release_id, t.target_release_id FROM release_target t
      JOIN release r ON r.id = t.target_release_id JOIN revision v ON v.id = r.revision_id WHERE v.destination = 'download';
      DROP TABLE release_target;
      DROP TABLE release_destination_seen;
      DROP TABLE release_destination_daily;
      DROP TABLE release_restore;
      DROP TABLE launch_placement;
      DROP TABLE library_environment; DROP TABLE film_outcome_comparison; DROP TABLE film_outcome_note; DROP TABLE library_camera_sequence; DROP TABLE canvas_version_change; DROP TABLE gameplay_finding; DROP TABLE canvas_note; DROP TABLE library_nedo_runtime; DROP TABLE library_nedo; DROP TABLE library_city; DROP TABLE library_terrain; DROP TABLE library_soma_motion; DROP TABLE library_genie_playthrough; DROP TABLE library_earth_camera; DROP TABLE steam_campaign_report; DROP TABLE release_experience_daily;
      DROP TABLE release_experience_seen;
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
      DROP TABLE project_announcement;`);
  } finally { previous.close(); }
  const migrated = openStudio(legacyPath);
  try {
    assert.deepEqual(migrated.releaseDownloads(release.id), studio.releaseDownloads(release.id));
    assert.deepEqual(migrated.releaseTargets(updated.id), studio.releaseTargets(updated.id));
    assert.equal(migrated.catalog({ platform: 'windows' })[0].id, updated.id);
    const oldReport = migrated.audience.projectReport(project).releases.find(item => item.id === release.id);
    assert.equal(oldReport.opens, 1);
    assert.deepEqual(oldReport.destinations, []);
  } finally { migrated.close(); }
  const next = studio.addRevision(project, { label: 'New build', notes: 'A newer build with a regression.', destination: 'external',
    url: 'https://example.test/regression' });
  studio.review(project, next, review);
  const regressed = studio.publish(project, next);
  const feedbackBeforeRestore = studio.projectDetails(project).feedback;
  const history = base + '/release-history';
  const restore = { releaseId: release.id, expectedReleaseId: regressed, expectedRestoreId: '', reason: 'Restore the known-good station.' };
  const signedOut = await request(history, undefined, false);
  assert.equal(signedOut.status, 303);
  assert.equal(signedOut.headers.get('location'), '/studio/sign-in');
  assert.equal((await request(history, restore, false)).status, 401);
  assert.equal((await request(history, { ...restore, reason: ' ' })).status, 400);
  assert.equal((await request(history, { ...restore, releaseId: steamId })).status, 404);
  assert.equal((await request(history, { ...restore, expectedReleaseId: updated.id })).status, 409);
  const webFile = join(root, 'web', studio.revisionWebBuild(project, main).build.id, 'index.html');
  await writeFile(webFile, 'Modified browser build');
  assert.equal((await request(history, restore)).status, 409);
  await writeFile(webFile, '<title>Relay Crossroads</title>');
  await writeFile(payload, 'Changed game data');
  assert.equal((await request(history, restore)).status, 409);
  await writeFile(payload, 'Reviewed game data for linux');
  const followUp = await request('/community/join', { handle: 'fixture-platform-followup', password: 'A strong fixture password.' }, false);
  assert.equal(followUp.status, 303);
  const followUpReporter = studio.community.viewer(origin, followUp.headers.get('set-cookie').split(';')[0]);
  studio.moderation.fileReport(heldId, followUpReporter.id, { category: 'rights', details: 'Recheck the Linux rights.' });
  const [newReport] = studio.moderation.dashboard().pending.rows;
  studio.moderation.decide(newReport.id, { action: 'hold', note: 'Check Linux again.' });
  assert.match(await (await request(history)).text(), /Linux build · On moderation hold/u);
  assert.equal((await request(history, restore)).status, 409);
  assert.equal(studio.catalog()[0].id, regressed);
  const [newHold] = studio.moderation.dashboard().holds.rows;
  studio.moderation.restore(linux.id, { heldBy: newHold.id, note: 'Reconfirmed Linux rights.' });

  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + base);
      await page.getByRole('link', { name: 'Release history' }).click();
      const original = page.locator('#release-' + release.id);
      await original.getByText('Restore Browser playtest', { exact: true }).click();
      await original.getByLabel('Restoration reason').fill(restore.reason);
      const [response] = await Promise.all([
        page.waitForResponse(reply => new URL(reply.url()).pathname === history && reply.request().method() === 'POST'),
        original.getByRole('button', { name: 'Restore this release' }).click()
      ]);
      assert.equal(response.status(), 303);
      await original.getByText('Current in Discover').waitFor();
      await page.getByText(restore.reason, { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    } finally { await browser.close(); }
  } else {
    const contenders = await Promise.all([request(history, restore), request(history, restore)]);
    assert.deepEqual(contenders.map(response => response.status).sort(), [303, 409]);
  }
  assert.equal(studio.catalog()[0].id, release.id);
  assert.deepEqual(await (await request(releasePath + '/export', undefined, false)).json(), delivery);
  assert.deepEqual(studio.projectDetails(project).feedback, feedbackBeforeRestore);
  assert.deepEqual(studio.audience.projectReport(project).releases.find(item => item.id === release.id), reportRow);
  assert.equal(studio.releaseHistory(project).restorations.length, 1);
  assert.equal((await request(history, restore)).status, 409);
  const firstRestore = studio.releaseHistory(project).lastRestoreId;
  const contenders = { releaseId: regressed, expectedReleaseId: release.id, expectedRestoreId: firstRestore, reason: 'Check the newer listing again.' };
  assert.deepEqual((await Promise.all([request(history, contenders), request(history, contenders)]))
    .map(response => response.status).sort(), [303, 409]);
  assert.equal((await request(history, restore)).status, 409);
  assert.equal((await request(base + '/withdraw', { releaseId: regressed, expectedRestoreId: '' })).status, 409);
  assert.equal((await request(mainPath + '/publish', { ...selected, expectedReleaseId: regressed, expectedRestoreId: '' })).status, 409);
  await post(history, { ...restore, expectedRestoreId: studio.releaseHistory(project).lastRestoreId });
  await post(base + '/withdraw', { releaseId: release.id, expectedRestoreId: studio.releaseHistory(project).lastRestoreId });
  const replacement = studio.publish(project, next);
  assert.equal((await request(history, { ...restore, expectedReleaseId: replacement,
    expectedRestoreId: studio.releaseHistory(project).lastRestoreId })).status, 409);
  assert.equal(studio.catalog()[0].id, replacement);
  await post(base + '/withdraw', { releaseId: replacement });
  assert.equal((await request(activityPath, { ...invalid, destination: windowsId }, false)).status, 404);
  for (const item of delivery.downloads) assert.equal((await request(new URL(item.url).pathname, undefined, false)).status, 404);
  assert.deepEqual(studio.catalog(), []);
});
