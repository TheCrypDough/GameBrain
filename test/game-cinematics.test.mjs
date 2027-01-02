import assert from 'node:assert/strict';
import {levelKind} from '../src/levels/kinds.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import {verify as checkChallenge,defaults as defaultChallenge} from '../src/rule-lab/checks.mjs';
import {player as challengePlayer} from '../src/rule-lab/play.mjs';
import {eventsFor as challengeEvents} from '../src/rule-lab/cuts.mjs';
import {levelEvents} from '../src/levels/events.mjs';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {workflowMessage} from '../src/workspace/store.mjs';
import {canCarryLevel} from '../src/levels/movie.mjs';
import {unzip} from './fixtures/scene-studio.mjs';
import { once } from 'node:events';
import { request as httpRequest } from 'node:http';
import { createServer as httpsServer } from 'node:https';
import { copyFile, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { promisify } from 'node:util';
import { guidedGame } from '../src/guided-game.mjs';
import { cinematicReview, revisedScene } from '../src/game-cinematics.mjs';
import { exitChange, repairContext } from '../src/return-retest.mjs';
import { sourceReviewLimits } from '../src/source-files.mjs';
import { browserQaSpecialist } from '../src/browser-qa-plan.mjs';
import { createBrowserQaRunner, readyForTouch as waitForReleaseInput } from '../src/browser-qa-runner.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';
import { buildGodotWeb, draftGodotWeb } from '../src/godot-web.mjs';
import { studioLead, transitionComparison } from '../src/lead-review.mjs';
import { transitionAdvice } from '../src/transition-cues.mjs';
import { moveCheck, readMove } from '../src/cue-moves.js';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createOpenBotTextBackend } from '../src/openbot-text-backend.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { storyGame, storyVersion } from '../src/story-game.mjs';
import { storyProject } from '../src/story-project.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio, studioSchemaVersion } from '../src/studio-store.mjs';
import { threeGame, threeVersion } from '../src/three-game.mjs';
import { threeStarters } from '../src/three-starters.mjs';
import { courierGame, courierVersion } from '../src/sky-courier.mjs';
import { createWebBuilds, webBuildFingerprint } from '../src/web-build.mjs';

const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const flight = { title: 'Dawn post', world: 'islands', sky: 'polar', delivery: 'Carry sunrise to the last island.',
  gates: ['center', 'left', 'center', 'right', 'center', 'left'], ending: 'The lanterns go out one by one.' };
const live = { skip: !(chrome && process.env.GAMEBRAIN_TEST_FFMPEG), timeout: 90_000 };
const guided = guidedGame({ complete: true, message: { role: 'assistant', content: JSON.stringify({
  title: 'Beacon', goal: 'Raise the lamp.', action: 'Raise', css: '#scene{color:gold}', play: 'return "Light " + turn;'
}) } });
const story = storyGame({ title: 'Crossing', theme: 'harbor', objective: 'Find the pier.', ending: 'Home!',
  turns: [1, 2, 3].map(i => ({ scene: 'Bell ' + i, advance: 'Follow ' + i, mistake: 'Wait ' + i,
    setback: 'Try again.', ...(i === 2 && { sound: 'bell' }) })) });

async function studio(t, playable = false, model, screeningClock, withQa = false) {
  const root = await mkdtemp(join(tmpdir(), 'gb-cut-'));
  const builds = join(root, 'builds');
  const library = join(root, 'library');
  const store = openStudio(':memory:');
  const webBuilds = createWebBuilds({ storageDirectory: builds });
  const libraryFiles = createLibraryFiles({ sourceDirectory: root, storageDirectory: library });
  const key = 'private-cinematic-test';
  const backend = model && createOpenBotTextBackend({ backend: createOllamaBackend({ model }),
    scratchRoot: root, executable: process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE });
  const workbenchFiles = withQa && createWorkbenchFiles(join(root, 'workbench'));
  const runner = model || withQa ? createProductionRunner({ openBot: { async listAgents() { return []; } },
    ...(withQa && { browserQa: createBrowserQaRunner({ jobs: store.browserQaJobs, webBuilds, workbenchFiles,
      getRevision: store.revisionWebBuild, executable: chrome }) }),
    ...(model && { localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend }) }) })
    : { async listAgents() { return [studioLead, specialistConsultant]; }, validateTask() {} };
  const worker = (model || withQa) && createMissionWorker({ missions: store.missions, runner, interval: 0 });
  const server = createStudioServer({ store, webBuilds, libraryFiles, runner, accessKey: key, screeningClock,
    ...(withQa && { workbenchFiles }) }).listen(0, '127.0.0.1');
  let browser;
  t.after(async () => {
    await browser?.close();
    if (worker) { await worker.stop(); await runner.stop(); }
    await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 4 });
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields, headers={}) => fetch(origin + path, { redirect: 'manual', headers: { Cookie: cookie, Origin: origin,...headers },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  async function post(path, fields) {
    const result = await send(path, fields);
    assert.equal(result.status, 303, (await result.text()).slice(-420));
    return result.headers.get('location');
  }
  const create = title => store.createProject({ title, creator: 'Studio', description: 'Reach shore.', media: 'game' });
  const project = create('Harbor');
  const other = create('Unrelated');
  const base = '/studio/projects/' + project;
  const scopeId = store.missions.saveScope(project, { workspace: await realpath('.'), mode: 'mission',
    agentIds: withQa ? [browserQaSpecialist.id] : [specialistConsultant.id, studioLead.id], actions: withQa ? ['test'] : ['plan'] });
  async function pin(filename, owner = project) {
    const { assetId, versionId } = await libraryFiles.attach(filename, file => store.library.save(null,
      { title: 'Hidden <name>', label: 'Personal cut', credit: 'Private credit' }, file));
    store.library.pin(owner, assetId, versionId);
    return versionId;
  }
  const filename = 'private-footage.mp4';
  if (playable && process.env.GAMEBRAIN_TEST_CINEMATIC_MP4) {
    await copyFile(process.env.GAMEBRAIN_TEST_CINEMATIC_MP4, join(root, filename));
  } else if (playable) {
    await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG || 'ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i',
      'testsrc2=size=160x90:rate=12', '-f', 'lavfi', '-i', 'sine=frequency=392', '-t', '2.4',
      '-c:v', 'libx264', '-threads', '1', '-c:a', 'aac', join(root, filename)]);
  } else await writeFile(join(root, filename), 'test video');
  const clip0 = await pin(filename);
  await writeFile(join(root, 'bad.webm'), 'unplayable');
  const bad = await pin('bad.webm');
  const route = id => base + '/revisions/' + id + '/cinematics';
  const get = id => store.revisionWebBuild(project, id).build;
  async function game(html = guided, extra = {}, files = []) {
    const id = await webBuilds.assemble([{ path: 'index.html', content: Buffer.from(html) }, ...files],
      build => store.addRevision(project, { label: 'Cut ' + randomUUID(), notes: 'Original', destination: 'browser' },
        null, null, { ...build, ...extra }));
    const fields = { clip0, when0: 'move', move0: '1', label: 'Crossing', fingerprint: webBuildFingerprint(get(id)) };
    return { id, fields, path: route(id), save: async overrides => (await post(route(id), { ...fields, ...overrides })).split('=').at(-1) };
  }
  async function visit(path,mobile=false,args=[]) {
    const { chromium } = await import('playwright-core');
    browser ??= await chromium.launch({ executablePath: chrome, chromiumSandbox: true, args });
    const page = await browser.newPage(mobile ? { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true } : {});
    page.setDefaultTimeout(8000);
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin+path);
    return page;
  }
  async function open(id, mobile = false, args = []) {
    const page=await visit(base+'/canvas?revision='+id,mobile,args);
    await waitForReleaseInput(page);
    return { page, frame: page.frameLocator('iframe.web-player') };
  }
  return { store, project, scopeId, other, game, pin, open, visit, clip0, bad, builds, library, base, send, post, get, route, worker, runner, webBuilds, root };
}

test('schema 99 keeps a saved project and starts with no invented player responses', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gb-return-upgrade-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, 'studio.sqlite');
  const store = openStudio(file);
  let project, revision;
  try {
    project = store.createProject({ title: 'Docking', creator: 'Player', description: 'Return safely.', media: 'game' });
    store.addRevision(project, { label: 'First cut', destination: 'browser', url: 'https://example.com/dock', notes: 'Private.' });
    revision = store.latestRevision(project);
  } finally { store.close(); }
  const old = new DatabaseSync(file);
  try { old.exec('DROP TABLE return_response; PRAGMA user_version = 99;'); } finally { old.close(); }
  const migrated = openStudio(file);
  try { assert.deepEqual(migrated.latestRevision(project), revision); } finally { migrated.close(); }
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, studioSchemaVersion);
    assert.equal(db.prepare('SELECT count(*) AS n FROM return_response').get().n, 0);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  } finally { db.close(); }
});

test('the longest cinematic request fits the source reviewer and retains its exact event', () => {
  const eventName = 'e'.repeat(64);
  const moment = 'm'.repeat(220);
  const request = cinematicReview({ eventName, moment });
  assert.equal(request.eventCheck, eventName);
  assert.ok(request.question.length <= sourceReviewLimits.question);
  assert.ok(request.question.includes(moment) && request.question.includes(`play('${eventName}')`));
  assert.throws(() => cinematicReview({ eventName: eventName + '1', moment }));
});

test('a return repair keeps the complete move and result and isolates captions from game changes', () => {
  const event = 'e'.repeat(64);
  const move = 'a'.repeat(200);
  const goal = 'b'.repeat(200);
  const trial = { problem: 'Report detail. '.repeat(80), color: '#ffffff' };
  const check = { event, action: { selector: `role=button[name="${move}"]` }, expected: { selector: `text="${goal}"` },
    trials: [{ skip: false, ...trial }, { skip: true, ...trial }] };
  const cue = { event, sha256: 'clip', scene: { captions: { sha256: 'words' } }, returnCue: { label: 'Press' } };
  const cinematic = { kind: 'custom', revisionId: 'original', fingerprint: 'game', cues: [cue] };
  const before = { report: { id: 'baseline' }, trigger: { profile: 'phone', steps: [] }, check,
    original: { position: 2, build: { cinematic } } };
  const { question } = repairContext(before);
  assert.ok(question.includes(event) && question.includes(move) && question.includes(goal));
  assert.ok(question.length <= sourceReviewLimits.question);
  const recut = { ...cue, scene: { captions: { sha256: 'new' } } };
  const compare = (cues, extra = {}) => exitChange(before, { position: 3, build: { cinematic: { ...cinematic, cues, ...extra } } });
  assert.equal(compare([recut]), 'Captions');
  assert.equal(compare([{ ...recut, sha256: 'other' }]), 'Video and captions');
  assert.equal(compare([{ ...recut, returnCue: { label: 'Changed' } }]), undefined);
  const game = { fingerprint: 'edited', revisionId: 'preview', returnRepair: { baseline: 'baseline', previewId: 'qa' } };
  assert.equal(compare([cue], game), 'Game source');
  assert.equal(compare([recut], game), undefined);
  assert.equal(compare([cue], { ...game, returnRepair: undefined }), undefined);
});

test('the Godot story kit declares only valid decisions and leaves unrecognized games on custom events', async t => {
  const { game, get, send, webBuilds } = await studio(t);
  const original = get((await game(story, { storyEdit: { storyVersion } })).id);
  const { files } = await storyProject(webBuilds, original, true);
  const cfg = files['export_presets.cfg'].toString();
  assert.match(cfg, /name="Android"[\s\S]*name="Web"[\s\S]*include_filter="story.json"[\s\S]*variant\/thread_support=false/u);
  const [_, marker] = cfg.match(/html\/head_include="([^"]+)"/u);
  assert.equal(marker, "<meta name='gamebrain-story-v1' content='3'>");
  const assets = ['index.wasm', 'index.pck'].map(path => ({ path, content: Buffer.from('fixture') }));
  const wrap = tag => '<html><head>' + tag + '</head><body>Test</body></html>';
  const { path, fields } = await game(wrap(marker), {}, assets);
  const form = await (await send(path)).text();
  assert.match(form, /Decision 1 · Reach decision 2[\s\S]*Decision 2 · Reach decision 3/u);
  assert.doesNotMatch(form, /advance-3|Event name in your game/u);
  assert.equal((await send(path, { ...fields, when0: 'advance-3' })).status, 400);
  for (const { path } of [await game(wrap(marker)), await game(wrap(marker.replace('3', '7')), {}, assets)]) {
    assert.match(await (await send(path)).text(), /Event name in your game/u);
  }
});

const godot = process.env.GAMEBRAIN_TEST_GODOT_WEB;
test('Godot Web plays story cinematics and reports the first move back to the crew',
  { skip: live.skip || !godot, timeout: 180_000 }, async t => {
    const { game, get, store, project, root, webBuilds, builds, clip0, bad, route, post, send, open, scopeId, pin } = await studio(t, true);
    const { id } = await game(story, { storyEdit: { storyVersion } });
    const { files } = await storyProject(webBuilds, get(id), true);
    const workspace = await realpath(await mkdtemp(join(root, 'source-')));
    await mkdir(join(workspace, 'sounds'));
    for (const [name, bytes] of Object.entries(files)) await writeFile(join(workspace, name), bytes);
    const build = await buildGodotWeb({ workspace, plan: await draftGodotWeb(workspace, { preset: 'Web' }),
      scratchRoot: join(root, 'scratch'), studioState: builds, executable: godot, webBuilds });
    const original = store.addRevision(project, { label: 'Web story', notes: 'From Godot', destination: 'browser' }, null, null, build);
    const { page, frame } = await open(original, true, ['--enable-unsafe-swiftshader']);
    page.setDefaultTimeout(30_000);
    const state = (player, text) => player.locator('#canvas[aria-label*="' + text + '"]').waitFor();
    await state(frame, 'Bell 1');
    await frame.locator('#canvas').press('a');
    await state(frame, 'Bell 2');
    const cut = (await post(route(original), { fingerprint: webBuildFingerprint(build), label: 'Harbor crossing',
      clip0, when0: 'advance-1', clip1: clip0, when1: 'setback', clip2: bad, when2: 'lost', clip3: clip0, when3: 'won'
    })).split('=').at(-1);
    assert.equal(get(cut).cinematic.kind, 'godot-story');
    assert.equal(get(cut).cinematic.revisionId, original);
    assert.deepEqual(get(original).files, build.files);
    const plan = await post(route(cut), { scopeId, intent: 'team', transition: 'setback', requestId: randomUUID(),
      question: 'What should someone do after a mistake?' });
    const team = store.missions.details(project, plan.split('/').at(-1));
    assert.equal(team.state, 'draft');
    const brief = JSON.parse(team.tasks[0].input).specialistWork.canvasSource;
    assert.equal(brief.canvasReference.revisionId, cut);
    assert.match(brief.body, /retries the same decision/u);
    assert.doesNotMatch(brief.body, /Follow 1|Wait 1|private-footage/u);
    const comparison = await post(route(cut) + '/returns', { ...cueFields(get(cut), 'advance-1'), landmark: 'Follow the bell' });
    await page.goto(new URL(comparison, page.url()).href);
    await page.getByText(/After decision 1, which cue/u).waitFor();
    const player = page.locator('[data-cue-game] iframe');
    await player.scrollIntoViewIfNeeded();
    const screen = player.contentFrame();
    const canvas = screen.locator('#canvas');
    await state(screen, 'Bell 1');
    // At the phone viewport, the first action is below the illustrated harbor.
    await canvas.tap({ position: { x: 90, y: 255 } });
    await ready(screen);
    await screen.locator('#gb-pause').click();
    for (const key of ['b', 'a', 'r']) await page.keyboard.press(key);
    await screen.locator('#gb-skip').click();
    await state(screen, '2 chances. Bell 2');
    const markerFits = await screen.locator('#gb-return-cue span').first().evaluate(label => {
      const game = document.querySelector('#canvas');
      const [, top, bottom] = game.dataset.gbStoryArt.split(',').map(Number);
      const area = game.getBoundingClientRect();
      const marker = label.getBoundingClientRect();
      return marker.top >= area.top + top * area.height && marker.bottom <= area.top + bottom * area.height;
    });
    assert.ok(markerFits, 'the marker covers neither the title nor the next decision');
    await page.keyboard.press('a');
    await ready(screen);
    await screen.locator('#gb-skip').click();
    await state(screen, '1 chance. Bell 2');
    await page.locator('[data-keep-move]').click();
    assert.match(await page.locator('[data-cue-status]').innerText(), /Wait 2 → Lost a chance/u);
    await canvas.press('a');
    await screen.getByText('Video unavailable.', { exact: false }).waitFor();
    await state(screen, 'GAME OVER');
    await canvas.press('r');
    await state(screen, 'Bell 1');
    await canvas.press('a');
    const video = await ready(screen);
    await screen.locator('#gb-mute').click();
    // Dispatch to the focused element at the exact return to play, before
    // Godot polls the browser again. Waiting one animation frame hid a lost key.
    await video.evaluate(() => {
      window.GameBrainCinematics.finished.then(() => {
        for (const type of ['keydown', 'keyup']) document.activeElement.dispatchEvent(new KeyboardEvent(type, {
          key: 'b', code: 'KeyB', keyCode: 66, bubbles: true, cancelable: true
        }));
      });
    });
    await video.waitFor({ state: 'detached' });
    await state(screen, 'Bell 3');
    await page.keyboard.press('a');
    await ready(screen);
    await page.keyboard.press('Escape');
    await state(screen, 'COMPLETE');

    // Change one of the four scenes. The new comparison still runs the real
    // Godot game, and trying the old scene cannot supply a new first move.
    await post(comparison, { ...cueReview, verdict: 'baseline' });
    const prior = store.comparisons.get(project, comparison.split('/').at(-1));
    await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG || 'ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i',
      'testsrc2=size=240x136:rate=12', '-t', '2', '-c:v', 'libx264', '-threads', '1', join(root, 'short.mp4')]);
    const revised = (await post(route(prior.baseline_id), { fingerprint: webBuildFingerprint(build), label: 'Shorter crossing',
      clip0: await pin('short.mp4'), when0: 'advance-1', clip1: clip0, when1: 'setback', clip2: bad, when2: 'lost', clip3: clip0, when3: 'won'
    })).split('=').at(-1);
    const replay = await post(route(revised) + '/returns', { id: randomUUID(), retestOf: prior.id,
      fingerprint: webBuildFingerprint(get(revised)), name: 'Try the new crossing' });
    await page.goto(new URL(replay, page.url()).href);
    for (const earlier of [true, false]) {
      await page.getByRole('button', { name: earlier ? 'Earlier cut' : 'Revised cut', exact: true }).tap();
      await player.scrollIntoViewIfNeeded();
      await state(screen, 'Bell 1');
      await canvas.press('a');
      const scene = await ready(screen);
      if (!earlier) assert.deepEqual(await scene.evaluate(v => [v.videoWidth, v.videoHeight]), [240, 136]);
      await screen.locator('#gb-skip').tap();
      await state(screen, '2 chances. Bell 2');
      await canvas.press('b');
      await state(screen, 'Bell 3');
      if (earlier) assert.ok(await page.locator('[data-keep-move]').isHidden());
      else await page.locator('[data-keep-move]').tap();
    }
    assert.match(await page.locator('[data-cue-status]').innerText(), /Follow 2 → Decision 3/u);

    // A first-time guest sees just one revision. The guest can share a note
    // without attaching the reported move or seeing the studio's earlier vote.
    const desk = replay + '/first-play';
    await post(desk, { side: 'marker' });
    const link = (await (await send(desk)).text()).match(/value="([^"]+\/first-play#[\w-]+)"/u)[1];
    const guest = await page.context().browser().newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    await guest.goto(link);
    await guest.locator('[data-start]').tap();
    const testGame = guest.frameLocator('iframe');
    await state(testGame, 'Bell 1');
    await testGame.locator('#canvas').press('a');
    const revisedMovie = await ready(testGame);
    await revisedMovie.waitFor({ state: 'detached' });
    await state(testGame, 'Bell 2');
    await testGame.locator('#canvas').press('b');
    await state(testGame, 'Bell 3');
    await guest.locator('[data-finish]').tap();
    await guest.getByText(/Follow 2 → Decision 3/u).waitFor();
    await guest.getByLabel('I knew what to do').check();
    await guest.locator('textarea').fill('I followed the bell.');
    await guest.getByRole('button', { name: 'Share response' }).tap();
    await guest.getByText(/Response shared/u).waitFor();
    const [note] = store.comparisons.firstPlays.list(project, replay.split('/').at(-1));
    assert.equal(note.move, null);
    assert.equal(note.cue, 'Marker');
    assert.match(note.exit, /Full playback/u);
    assert.equal(note.observation, 'I followed the bell.');
    await guest.close();
  });

test('a saved visit cuts to film on the promise, errand, return and memory boundary, online and offline',
  {...live,timeout:90000},async t=>{
    const {root,store,project,base,send,route,get,post,clip0,open,other}=await studio(t,true);
    const {lead,jobs,goal,test}=workflows.get('characters');
    const plan={key:'characters',lead,jobs,goal,test,brief:'Private brief'};
    const source=store.workflows.save(project,{plan,request:randomUUID(),parent:null});
    const fields={
      name:'Bell keeper',persona:'Private motive',canon:'Private secret',greeting:'Ready?',
      fallback:'Not today.',choice:'Repair the bell',return:'Now I can hear the signal.',
      trigger:'',reaction:'',interrupt:'',remember:'',forget:'',offline:''
    };
    async function game(task,choice=true){
      const output=store.workflowOutputs.save(project,source.id,{fields:choice?fields:{...fields,choice:'',return:''},
        request:randomUUID(),previous:0,sources:{}});
      const visit=store.visits.save(project,source.id,output,{task,forget:'interrupt'});
      await post(base+'/workspace/'+source.id+'/output/'+output+'/meet-build?version='+visit,{label:visit.slice(0,8)});
      return store.visits.built(project,visit);
    }
    const simple=await game('none',false),promise=await game('none'),id=await game('one');
    for(const [version,key] of [[simple,'visit'],[promise,'promise'],[id,'errand']]){
      const menu=await (await send(route(version))).text();
      assert.ok(menu.includes('data-cut-plan'));
      for(const [event] of levelEvents.errand)assert.equal(menu.includes('value="'+event+'"'),
        levelEvents[key].some(([e])=>e===event),key+' '+event);
    }
    const link=await post(route(id),{intent:'intercut',requestId:randomUUID(),snapshot:webBuildFingerprint(get(id)),
      video:clip0,a:'promise',b:'return',description:'Show the difference the choice made.'});
    assert.equal(store.workflows.open(project,link.split('/').at(-1)).plan.sequence.length,6);
    const cut=(await post(route(id),{label:'Keep a promise',when0:'promise',clip0,when1:'kept',clip1:clip0,
      when2:'return',clip2:clip0,when3:'forget',clip3:clip0,when4:'interrupt',clip4:clip0,
      fingerprint:webBuildFingerprint(get(id))})).split('=').at(-1);
    assert.ok(canCarryLevel(store,project,get(cut)));
    assert.ok(!canCarryLevel(store,other,get(cut)));
    const {page,frame}=await open(cut,true,['--enable-unsafe-swiftshader']);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const act=(host,id)=>host.locator('[data-visit-action='+id+']').tap();
    async function play(host,when,skip=true){
      const scene=host.locator('#gb-cinematic[data-gb-event="'+when+'"]');
      await scene.waitFor();
      if(skip)await scene.locator('#gb-skip').tap();
      else await scene.locator('video').evaluate(el=>el.play());
      await scene.waitFor({state:'detached'});
    }
    async function watch(event){
      await page.locator('iframe.web-player').evaluate((el,event)=>{
        if(!window.moveReports){
          window.moveReports=[];
          window.addEventListener('message',({data})=>{
            if(data?.type==='gamebrain:first-move')window.moveReports.push([data.event,data.action]);
          });
        }
        el.contentWindow.postMessage({type:'gamebrain:compare-cue',event},'*');
      },event);
    }
    for(const host of [frame,page]){
      if(host===page){
        const path=base+'/revisions/'+cut+'/play/export?format=html';
        const file=join(root,'meeting.html');
        const html=await (await send(path)).text();
        for(const hidden of [fields.persona,fields.canon,'Private brief',project,clip0,source.id])assert.ok(!html.includes(hidden));
        await writeFile(file,html);
        await page.goto('about:blank');await page.context().setOffline(true);
        page.on('request',r=>{if(/^https?:/u.test(r.url()))errors.push(r.url());});
        await page.goto(pathToFileURL(file).href);
      }
      await act(host,'talk');
      if(host===frame)await watch('promise');
      await act(host,'choose');
      await play(host,'promise',host!==page);
      if(host===frame){
        await host.locator('[data-game-act=greet]').tap();
        await page.waitForFunction(()=>window.moveReports.length===1);
        await watch('return');
      }
      await act(host,'leave');await act(host,'beacon');
      await play(host,'kept');
      await act(host,'return');await play(host,'return',host===page);
      const line=host.locator('[data-visit-line]');
      assert.equal(await line.textContent(),fields.return);
      if(host===frame){
        await host.locator('[data-game-dir=left]').press('Enter');
        await page.waitForFunction(()=>window.moveReports.length===2);
        assert.deepEqual(await page.evaluate(()=>window.moveReports),[['promise','Wave'],['return','Walk']]);
        await act(host,'talk');
      }
      await act(host,'interrupt');await play(host,'forget');await play(host,'interrupt');
      await act(host,'resume');await host.locator('[data-visit-action=choose]').waitFor();
      assert.equal(await line.textContent(),fields.greeting);
    }
    assert.deepEqual(errors,[]);
});

test('a landscape opens with saved shots on Canvas and keeps the start through a cut and offline export',live,async t=>{
  const {landKind,originalLand,landSettings}=await import('../src/landscape/plan.mjs');
  const {createGrid,landscapePlants}=await import('../src/landscape/grid.mjs');
  const {worldOpening}=await import('../src/landscape/move-design.mjs');
  const {root,store,project,other,base,send,route,get,post,clip0,visit}=await studio(t,true);
  const plan=landSettings(originalLand),grid=createGrid(plan);
  const shots=worldOpening(grid,plan,landscapePlants(grid,plan),'left');
  const save=items=>store.landscapes.save(project,{id:randomUUID(),title:'Private hillside',workflow:null,
    previous:null,copied:null,sources:[],data:{kind:landKind,land:originalLand,
      frame:{turn:18,tilt:24,distance:140,clock:5},...(items&&{shots:items})}});
  const take=save(shots),empty=save(),path=base+'/landscape/'+take.id;
  const again=(end='/build-opening',source=path)=>send(source+end,{data:JSON.stringify({label:'Field trip · v1'})});
  assert.equal((await again('/build-opening',path.replace(take.id,empty.id))).status,409);
  assert.equal((await again('/build-opening',path.replace(project,other))).status,404);
  assert.equal((await send(path+'/build-opening')).status,405);
  const page=await visit(path,true,['--enable-unsafe-swiftshader']);
  await page.emulateMedia({reducedMotion:'reduce'});
  const errors=[],el=s=>page.locator(s);
  page.on('pageerror',e=>errors.push(e.message));
  await el('[data-landscape]:not([inert])').waitFor();
  await el('.ls-film summary').tap();
  const start=el('[data-ls-release] select');
  assert.equal(await start.inputValue(),'play');
  await start.selectOption('opening');
  await el('[data-ls-release] button').tap();
  await el('[data-ls-review]').waitFor();
  const {id,opening}=store.landscapes.review(project,take.id);
  assert.equal(opening,true);
  assert.equal(store.landscapes.review(other,take.id),null);
  assert.equal((await (await again()).json()).id,id);
  assert.equal((await again('/build')).status,409);
  assert.equal((await again('/build?q=bad')).status,400);
  assert.equal(await el('[data-ls-film]').getAttribute('href'),route(id));
  await page.reload();
  assert.match(await el('[data-ls-started]').innerText(),/Starts with your saved camera opening/);
  await el('[data-ls-canvas]').tap();
  await page.waitForURL(url=>url.pathname===base+'/canvas'&&url.searchParams.get('revision')===id);
  await waitForReleaseInput(page);
  const frame=page.frameLocator('iframe.web-player');
  const play=async host=>{
    const opening=host.locator('[data-tr-opening]');
    await opening.waitFor();
    assert.match(await opening.innerText(),/Play opening/);
    await host.locator('[data-tr-skip]').tap();
    await host.locator('[data-tr-note]').filter({hasText:'You have control'}).waitFor();
    assert.match(await host.locator('[data-tr-state]').innerText(),/Walking/);
  };
  await play(frame);
  const fingerprint=webBuildFingerprint(get(id));
  const cut=(await post(route(id),{when0:'takeoff',clip0,label:'After the opening',fingerprint})).split('=').at(-1);
  assert.equal(webBuildFingerprint(get(id)),fingerprint);
  const response=await send(base+'/revisions/'+cut+'/play/export?format=html');
  assert.equal(response.status,200);
  const file=join(root,'After the opening.html'),html=await response.text();
  for(const value of ['Private hillside','Private credit',project,take.id])assert.ok(!html.includes(value));
  await writeFile(file,html);
  await page.goto('about:blank');
  await page.context().setOffline(true);
  page.on('request',r=>{if(/^https?:/u.test(r.url()))errors.push(r.url())});
  await page.goto(pathToFileURL(file).href);
  await play(page);
  await el('[data-tr-flight]').tap();
  const clip=el('#gb-cinematic[data-gb-event=takeoff]');
  await clip.locator('#gb-skip').tap();
  await clip.waitFor({state:'detached'});
  assert.match(await el('[data-tr-state]').innerText(),/Flying/);
  assert.deepEqual(errors,[]);
});

test('landscape races keep their gates through a Library scene on Canvas and offline',live,async t=>{
  const {landKind,originalLand,landSettings}=await import('../src/landscape/plan.mjs');
  const {createGrid,landscapePlants}=await import('../src/landscape/grid.mjs');
  const {worldOpening}=await import('../src/landscape/move-design.mjs');
  const {root,store,project,other,base,send,route,get,post,clip0,visit}=await studio(t,true);
  const plan=landSettings(originalLand),grid=createGrid(plan);
  const shots=worldOpening(grid,plan,landscapePlants(grid,plan),'left');
  const save=items=>store.landscapes.save(project,{id:randomUUID(),title:'Private circuit',workflow:null,
    previous:null,copied:null,sources:[],data:{kind:landKind,land:originalLand,
      frame:{turn:18,tilt:24,distance:140,clock:5},...(items&&{shots:items})}});
  const take=save(shots),empty=save(),path=base+'/landscape/'+take.id;
  const build=(action='build-race-opening',source=path)=>send(source+'/'+action,{data:JSON.stringify({label:source===path?'Coast trial':'Without opening'})});
  const plain=path.replace(take.id,empty.id);
  assert.equal((await build(undefined,plain)).status,409);
  assert.equal((await build('build-race',plain)).status,201);
  assert.equal((await build('build',plain)).status,409);
  assert.equal((await build(undefined,path.replace(project,other))).status,404);
  assert.equal((await send(path+'/build-race')).status,405);
  const page=await visit(path,true,['--enable-unsafe-swiftshader']);
  await page.emulateMedia({reducedMotion:'reduce'});
  const errors=[],el=s=>page.locator(s);
  page.on('pageerror',e=>errors.push(e.message));
  await el('[data-landscape]:not([inert])').waitFor();
  await el('.ls-film summary').tap();
  await el('[data-ls-release] input').fill('Coast trial');
  await el('[data-ls-release] select').selectOption('race-opening');
  await el('[data-ls-release] button').tap();
  await el('[data-ls-review]').waitFor();
  const {id}=store.landscapes.review(project,take.id);
  assert.deepEqual(store.landscapes.review(project,take.id),{id,race:true,opening:true});
  const crew=store.missions.revisionCrew.resolve(project,id,'web');
  assert.ok(crew.roles.includes('racing-game-specialist')&&crew.roles.includes('controls-designer'));
  assert.equal(store.landscapes.review(other,take.id),null);
  assert.equal((await (await build()).json()).id,id);
  assert.equal((await build('build-opening')).status,409);
  assert.equal((await build('build-race')).status,409);
  await page.reload();
  assert.match(await el('[data-ls-started]').innerText(),/Time trial · Starts with your saved camera opening/);
  const editor=await (await send(route(id))).text();
  for(const [name] of levelEvents.rally)assert.ok(editor.includes('value="'+name+'"'),name);
  assert.ok(!editor.includes('value="takeoff"'));
  const cut=(await post(route(id),{when0:'first-gate',clip0,when1:'rejoin',clip1:clip0,
    label:'Gate line',fingerprint:webBuildFingerprint(get(id))})).split('=').at(-1);
  assert.ok(canCarryLevel(store,project,get(cut)));
  await page.goto(new URL(base+'/canvas?revision='+cut,page.url()).href);
  await waitForReleaseInput(page);
  async function lap(host,skip){
    const find=key=>host.locator('[data-ride-'+key+']');
    await host.locator('[data-tr-skip]').tap();
    await find('boost').tap();
    await find('go=forward').tap();
    const timer=host.locator('[data-tr-time]');
    await timer.tap();
    await timer.filter({hasText:'Resume'}).waitFor();
    const before=parseFloat((await find('speed').innerText()).split(' · ')[1]);
    const penalty=(before+2).toFixed(2)+' s';
    const rejoin=host.locator('#gb-cinematic[data-gb-event=rejoin]');
    await find('recover').tap();
    await rejoin.waitFor();
    await find('speed').filter({hasText:' · '+penalty}).waitFor();
    if(skip)await rejoin.locator('#gb-skip').tap();
    await rejoin.waitFor({state:'detached'});
    assert.equal(await timer.innerText(),'Resume');
    assert.equal(await find('speed').innerText(),'0 km/h · '+penalty);
    assert.match(await find('target').innerText(),/Gate 1/);
    const first=host.locator('#gb-cinematic[data-gb-event=first-gate]');
    await host.locator('[data-tr-screen]').focus();
    await page.keyboard.down('w');
    await first.waitFor();
    await page.keyboard.up('w');
    await find('target').filter({hasText:'Gate 2'}).waitFor();
    if(skip)await first.locator('#gb-skip').tap();
    await first.waitFor({state:'detached'});
    assert.match(await find('target').innerText(),/Gate 2/);
    await host.locator('[data-tr-reset]').tap();
    await find('speed').filter({hasText:'0.00 s'}).waitFor();
    await find('go=forward').tap();
    await find('recover').tap();
    await rejoin.locator('#gb-skip').tap();
  }
  await lap(page.frameLocator('iframe.web-player'),true);
  const response=await send(base+'/revisions/'+cut+'/play/export?format=html');
  assert.equal(response.status,200);
  const file=join(root,'Coast trial.html'),html=await response.text();
  for(const value of ['Private circuit','Private credit',project,take.id])assert.ok(!html.includes(value));
  await writeFile(file,html);
  await page.goto('about:blank');
  await page.context().setOffline(true);
  page.on('request',r=>{if(/^https?:/u.test(r.url()))errors.push(r.url())});
  await page.goto(pathToFileURL(file).href);
  await lap(page,false);
  assert.deepEqual(errors,[]);
});

test('landscape routes pin a film to real movement, support a team comparison and return control offline',live,async t=>{
  const {originalLand,landKind}=await import('../src/landscape/plan.mjs');
  const {root,store,project,other,base,send,route,get,post,clip0,open}=await studio(t,true);
  const data={kind:landKind,land:{...originalLand,landform:'coast'},
    frame:{turn:18,tilt:24,distance:140,clock:5}};
  const take=store.landscapes.save(project,{id:randomUUID(),title:'Private hillside',workflow:null,
    previous:null,copied:null,data,sources:[]});
  const path=base+'/landscape/'+take.id;
  const label='Walk this coast';
  const build=()=>send(path+'/build',{data:JSON.stringify({label})});
  const result=await build();
  assert.equal(result.status,201);
  const {id}=await result.json();
  assert.equal((await (await build()).json()).id,id);
  assert.equal(store.landscapes.original(project,id),true);
  assert.equal(store.landscapes.original(other,id),false);
  assert.equal(store.landscapes.built(other,take.id),null);
  const original=get(id);
  const home=await (await send(path)).text();
  assert.ok(home.includes('href="'+route(id)+'"'));
  const editor=await (await send(route(id))).text();
  for(const [name] of levelEvents.landscape)assert.ok(editor.includes('value="'+name+'"'),name);
  assert.ok(editor.includes('data-cut-plan'));
  const snapshot=webBuildFingerprint(original);
  const plan=(await post(route(id),{intent:'intercut',requestId:randomUUID(),snapshot,video:clip0,
    a:'takeoff',b:'stop-1',description:'A light appears over the bay.'})).split('/').at(-1);
  assert.equal(store.workflows.open(project,plan).plan.sequence.length,6);
  const cut=(await post(route(id),{when0:'takeoff',clip0,when1:'lens',clip1:clip0,when2:'stop-1',clip2:clip0,
    label:'Coastal film',fingerprint:snapshot})).split('=').at(-1);
  assert.deepEqual(get(id),original);
  assert.ok(canCarryLevel(store,project,get(cut)));
  assert.equal(canCarryLevel(store,other,get(cut)),false);
  const {page,frame}=await open(cut,true,['--enable-unsafe-swiftshader']);
  await frame.locator('[data-tr-flight]').tap();
  const dialog=frame.locator('#gb-cinematic[data-gb-event=takeoff]');
  await dialog.locator('#gb-skip').tap();
  await dialog.waitFor({state:'detached'});
  assert.match(await frame.locator('[data-tr-state]').innerText(),/Flying/);
  const file=join(root,'offline coast.html');
  const response=await send(base+'/revisions/'+cut+'/play/export?format=html');
  assert.equal(response.status,200);
  const html=await response.text();
  for(const privateText of ['Private hillside',take.id,project,'private-footage.mp4','Private credit'])
    assert.ok(!html.includes(privateText));
  await writeFile(file,html);
  const issues=[];
  await page.goto('about:blank');
  await page.context().setOffline(true);
  page.on('request',r=>{if(/^https?:/u.test(r.url()))issues.push(r.url());});
  page.on('pageerror',error=>issues.push(error.message));
  page.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(0,160));});
  await page.goto(pathToFileURL(file).href);
  const tr=name=>page.locator('[data-tr-'+name+']');
  const clip=event=>page.locator('#gb-cinematic[data-gb-event="'+event+'"]');
  await tr('lens').tap();
  await clip('lens').locator('video').evaluate(video=>video.play());
  await clip('lens').waitFor({state:'detached'});
  assert.equal(await tr('lens').innerText(),'35 mm');
  await tr('flight').tap();
  await clip('takeoff').waitFor();
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await clip('takeoff').locator('#gb-skip').tap();
  await clip('takeoff').waitFor({state:'detached'});
  assert.equal(await tr('time').innerText(),'Resume','an interruption during the clip must survive skip');
  await tr('speed').tap();
  await tr('face').tap();
  await page.keyboard.down('w');
  await clip('stop-1').waitFor({timeout:20000});
  await page.keyboard.up('w');
  await clip('stop-1').locator('#gb-skip').tap();
  await clip('stop-1').waitFor({state:'detached'});
  assert.match(await tr('goal').innerText(),/2 \/ 3/);
  await tr('lens').tap();
  assert.equal(await tr('lens').innerText(),'50 mm');
  assert.equal(await page.locator('#gb-cinematic').count(),0);
  assert.deepEqual(issues,[]);
});

async function levelMovie(t,playable){
  const c=await studio(t,playable);
  const {store,project,base,send,get,post,route,clip0}=c;
  const data=levelKind('quest').initial;
  const take=store.levels.save(project,{id:randomUUID(),workflow:null,previous:null,copied:null,data,sources:[]});
  const result=await send(base+'/levels/'+take.id+'/build',{data:JSON.stringify({label:'Test game'})});
  const {id}=await result.json();
  const fields={when0:'maker',clip0,when1:'envoy',clip1:clip0,label:'Both roles',fingerprint:webBuildFingerprint(get(id))};
  const cut=(await post(route(id),fields)).split('=').at(-1);
  return {...c,data,id,cut,path:base+'/revisions/'+cut+'/play/export?format=html'};
}

async function placementRoom(t,playable=false,continuity=''){
  const c=await levelMovie(t,playable);
  const {route,post,id,get,clip0}=c;
  const start=async (game=id,a='maker',b='envoy')=>{
    const snapshot=webBuildFingerprint(get(game));
    const url=await post(route(game),{intent:'intercut',requestId:randomUUID(),snapshot,video:clip0,a,b,
      continuity,description:'At the dock, the captain douses the last lamp.'});
    const workflow=url.split('/').at(-1);
    const fields={intent:'play-moments',mode:'both',workflow,snapshot};
    return {url,fields};
  };
  return {...c,...await start(),start};
}

test('the film crew keeps two private placements across three comparisons and a failed second save',async t=>{
  const {send,store,project,other,post,get,route,id,cut,fields,url,builds,webBuilds,clip0,start}=await placementRoom(t);
  const original=get(id),path=route(id);
  const before=(await readdir(builds)).sort();
  assert.equal((await send(path.replace(project,other),fields)).status,404);
  assert.equal((await send(route(cut),fields)).status,409);
  for(const change of [{extra:'a'},{mode:'A'},{snapshot:'yesterday'},{mode:'constructor'}])
    assert.equal((await send(path,{...fields,...change})).status,409);
  const pin=store.library.videoSource(project,clip0);
  const save=webBuilds.assemble;
  let count=0;
  webBuilds.assemble=async (...args)=>{
    if(++count===2)store.library.unpin(project,clip0);
    return save(...args);
  };
  try{
    const failed=await send(path,fields);
    assert.ok(failed.status>=400);
    assert.equal(count,2);
    assert.deepEqual((await readdir(builds)).sort(),before);
    assert.equal(store.comparisons.list(project).rows.length,0);
  }finally{webBuilds.assemble=save;}
  store.library.pin(project,pin.asset_id,clip0);
  const first=await post(path,{...fields,mode:'first'});
  const twice=await post(path,fields);
  const second=await post(path,{...fields,mode:'second'});
  const comparison=link=>store.comparisons.get(project,link.split('/').at(-1));
  const a=comparison(first),b=comparison(second),ab=comparison(twice);
  assert.equal(a.baseline_id,id);
  assert.equal(b.baseline_id,id);
  assert.equal(a.candidate_id,ab.baseline_id);
  assert.equal(b.candidate_id,ab.candidate_id);
  assert.equal((await readdir(builds)).length,before.length+2);
  assert.deepEqual(get(id),original);
  for(const [version,moment,event] of [[ab.baseline_id,'A','maker'],[ab.candidate_id,'B','envoy']]){
    const {cinematic}=get(version);
    assert.equal(cinematic.cues.length,1);
    assert.equal(cinematic.cues[0].event,event);
    assert.equal(cinematic.cues[0].versionId,clip0);
    assert.equal(cinematic.placement.workflow,fields.workflow);
    assert.equal(cinematic.placement.moment,moment);
  }
  assert.ok((await (await send(twice)).text()).includes(url+'#play-moments'));
  const inline=await send(twice,{verdict:'candidate',observations:'The earlier cut <hid> the lamp.',evidence:'none'},
    {'x-comparison-review':ab.id});
  assert.equal(inline.status,200);
  assert.match((await inline.json()).decision,/Prefer Moment B/);
  assert.equal(await post(path,fields),twice);
  const room=await (await send(url)).text();
  assert.ok(room.includes('Your verdict · B'));
  assert.ok(room.includes('The earlier cut &lt;hid&gt; the lamp.'));
  for(const link of [first,twice,second])assert.ok(room.includes(link));
  const busy=await start(cut,'maker','accept');
  assert.equal((await send(route(cut),busy.fields)).status,409);
  const addition=await post(route(cut),{...busy.fields,mode:'second'});
  const later=comparison(addition);
  assert.equal(later.baseline_id,cut);
  assert.deepEqual(get(later.candidate_id).cinematic.cues.slice(0,2),get(cut).cinematic.cues);
  assert.equal(get(later.candidate_id).cinematic.cues[2].event,'accept');
});

test('play both placements from a crew discussion and return with the actual verdict',live,async t=>{
  const {url,open,id,store,project,base}=await placementRoom(t,true);
  const {page}=await open(id,true,['--enable-unsafe-swiftshader']);
  const document=new URL(url,page.url());
  await page.goto(document.href);
  const desk=page.locator('#play-moments');
  await desk.waitFor();
  assert.equal(await page.evaluate(()=>window.innerWidth>=window.document.documentElement.scrollWidth),true);
  await desk.getByRole('button',{name:'Make playable comparison'}).tap();
  await page.waitForURL('**/comparisons/*');
  const pair=page.url().split('/').at(-1);
  await page.locator('#play-0 iframe').waitFor();
  await page.locator('#play-1 iframe').waitFor();
  assert.equal(await page.locator('#comparison-verdict option[value=baseline]').textContent(),'Prefer Moment A');
  assert.equal(new URL(page.url()).pathname,base+'/comparisons/'+pair);
  for(const [i,role] of ['maker','envoy'].entries()){
    const frame=page.frameLocator('iframe.web-player').nth(i);
    await frame.locator('[data-q-action='+role+']').tap();
    const film=frame.locator('#gb-cinematic[data-gb-event="'+role+'"]');
    await film.waitFor();
    await film.locator('video').evaluate(v=>v.play());
    if(!i)await film.locator('#gb-skip').tap();
    await film.waitFor({state:'detached'});
    await frame.locator('[data-q-action="accept"]').waitFor();
  }
  const decision=page.locator('#comparison-verdict');
  await decision.locator('[name=verdict]').selectOption('baseline');
  await decision.locator('[name=observations]').fill('I knew to accept the offer.');
  await decision.getByRole('button',{name:'Record verdict'}).tap();
  await decision.locator('[name=verdict]').waitFor({state:'detached'});
  assert.equal(store.comparisons.get(project,pair).verdict,'baseline');
  await page.locator('a[href="'+url+'#play-moments"]').tap();
  await desk.getByText('Your verdict · A').waitFor();
  assert.ok((await desk.innerText()).includes('I knew to accept the offer.'));
});

test('send only chosen words from the placement verdict to the same six specialists',async t=>{
  const {store,project,other,id,get,route,post,fields,base,send}=await placementRoom(t);
  const ab=(await post(route(id),fields)).split('/').at(-1);
  const w=store.workflows,original=w.open(project,fields.workflow);
  const ask={key:'placement-review',comparison:ab,start:0,end:0,question:'Would Skip conceal the lamp?'};
  const input={parent:original.id,request:randomUUID(),plan:ask};
  assert.throws(()=>w.save(project,input),{status:409});
  const line='I lost track of the lamp after Skip.';
  const observations='Private sentence. '+line+' Hide the last note.';
  const start=observations.indexOf(line),end=start+line.length;
  store.comparisons.review(project,ab,{verdict:'baseline',observations});
  assert.throws(()=>w.save(other,input),{status:404});
  for(const change of [{start:5},{end:300},{end:-1},{start:-1},{question:' '},{quote:'invented'},{comparison:randomUUID()}])
    assert.throws(()=>w.save(project,{...input,plan:{...ask,...change}}));
  const silent=w.save(project,input);
  assert.ok(!JSON.stringify(silent.plan).includes(line));
  const selected={...input,request:randomUUID(),plan:{...ask,start,end}};
  const child=w.save(project,selected);
  assert.equal(w.save(project,selected).id,child.id);
  assert.throws(()=>w.save(project,{...selected,plan:ask}),{status:409});
  assert.deepEqual(child.plan.sequence,original.plan.sequence);
  assert.equal(child.parent,original.id);
  assert.deepEqual(child.plan.cut,original.plan.cut);
  assert.throws(()=>w.save(project,{...input,request:randomUUID(),parent:child.id}),{status:409});
  const {studioWorkReview}=await import('../src/creative-review.mjs');
  const subject='workflow.'+child.id;
  const review=studioWorkReview(store,project,subject);
  assert.ok(review.question.length<=1600);
  assert.equal(review.crew.length,6);
  assert.equal(review.lead,'cinematics-editorial-lead');
  assert.ok(review.parts.shared.includes('Creator compared A and B · Prefer A'));
  for(const shared of [review.question,...review.crew.map((_,i)=>studioWorkReview(store,project,subject+'.J'+(i+1)).question)]){
    assert.ok(shared.includes(line));
    assert.ok(shared.includes(ask.question));
    for(const hidden of ['Private sentence','Hide the last note',fields.workflow,ab,project,fields.snapshot,get(id).id])
      assert.ok(!shared.includes(hidden),hidden);
  }
  const page=await (await send(base+'/workspace/'+child.id)).text();
  assert.ok(page.includes('id="crew-playback"'));
  assert.ok(!page.includes('Private sentence'));
  assert.ok(!page.includes('Hide the last note'));
  assert.equal((await send(route(id),{...fields,workflow:child.id})).status,409);
  assert.equal(store.missions.list(project,20).length,0);
});

test('the cut lead assigns checks to the six roles without changing story facts',async()=>{
  const {cutLead,intercutJobs}=await import('../src/levels/intercut-roles.mjs');
  const crew=intercutJobs.map(([id])=>id);
  const work={roleId:'cinematics-editorial-lead',crew,creatorHandoff:{},
    canvasSource:{body:'Scene · The fire dies.\nA · Take a step\nB · Close the door\nKeep the exit clear.'}};
  const lead=cutLead(work);
  const jobs=crew.map((id,i)=>({id,assignment:lead.format.properties[id].enum[i%2]}));
  lead.validate(jobs);
  jobs[0].assignment='The fire starts again.';
  assert.throws(()=>lead.validate(jobs),/listed check/);
  for(const change of [{roleId:'director'},{crew:crew.toReversed()},{crew:crew.slice(0,5)},
    {creatorHandoff:null},{canvasSource:{body:'An unrelated mission.'}}])
    assert.equal(cutLead({...work,...change}),undefined);
});

test('crew recommendations keep their original reference even after more meetings',async t=>{
  const fact='The lamp stays dark. Keep the chosen role.';
  const {store,project:p,post,route,fields,id,send,base,get}=await placementRoom(t,false,fact);
  const {studioWorkReview}=await import('../src/creative-review.mjs');
  const {missions,workflows:w}=store;
  const comparison=(await post(route(id),fields)).split('/').at(-1);
  assert.ok((await (await send(base+'/comparisons/'+comparison)).text()).includes(fact));
  assert.ok((await (await send(route(id)+'?cutTeam='+fields.workflow+'&moment=B')).text()).includes(fact));
  const pair=store.comparisons.get(p,comparison);
  assert.ok(!JSON.stringify([get(pair.baseline_id),get(pair.candidate_id)]).includes(fact));
  store.comparisons.review(p,comparison,{verdict:'candidate',observations:'Lost the lamp. Keep this thought private.'});
  const request={parent:fields.workflow,request:randomUUID(),plan:{key:'placement-review',
    comparison,start:0,end:14,question:'Would a marker help?'}};
  let moment;
  const messages=[];
  const backend={provider:'ollama',model:'fixture',async installedDigest(){return 'a'.repeat(64)},
    async complete({messages:input,format}){
      messages.push(input[1].content);
      const facts={...Object.fromEntries(w.open(p,fields.workflow).plan.jobs),
        check:'Look for the lamp.',handoff:'Can the next player see the lamp?',moment:moment==='B'?'A':moment,reason:'Keep the dock in view.',action:'Choose a role.',reveal:'The lamp goes dark.',
        cut:'Stay on the pier.',memory:'The captain is on the dock.',rejoin:'Point to the captain.',risk:'The dock may be hard to find.'};
      const answers=Object.fromEntries(format.required.map(k=>[k,format.properties[k].enum?.length===2?
        format.properties[k].enum[1]:facts[k]]));
      if(moment==='B'&&answers.risk){
        answers.moment='B';
        answers.reason='A cut could hide the chosen role.';
      }
      return {complete:true,message:{role:'assistant',content:JSON.stringify(answers)}};
    }};
  const runner=createProductionRunner({openBot:{async listAgents(){return []}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
  const worker=createMissionWorker({missions,runner,interval:0});
  async function discuss(key,pick){
    moment=pick;
    const subject='workflow.'+key,review=studioWorkReview(store,p,subject);
    const mission=missions.draftCanvasQuestion(p,{kind:'direct',scopeId:missions.scope(p).id,requestId:randomUUID(),
      roleIds:review.crew,handoffLead:review.lead,studioWork:subject,reviewDraft:review,question:review.question},
      (a,i)=>runner.validateTask(a,i));
    missions.authorize(p,mission,'mission',missions.details(p,mission).reviewKey);
    for(let i=0;i<21&&await worker.tick();i++)await runner.stop();
    const thread=w.details(p,key).threads[0];
    assert.ok(thread.connected?.jobs&&thread.tasks.every(t=>t.state==='completed'),JSON.stringify(missions.details(p,mission).tasks.map(t=>[t.run_state,t.last_error])));
    assert.equal(thread.tasks.find(t=>t.role==='narrative-continuity-specialist').contribution.fields.memory,fact);
    return mission;
  }
  try{
    const first=await discuss(fields.workflow,'A');
    const child=w.save(p,request);
    assert.equal(child.plan.playback.earlier.mission,first);
    await discuss(fields.workflow,'Neither');
    assert.equal(w.save(p,request).id,child.id);
    messages.length=0;
    await discuss(child.id,'B');
    assert.ok(messages.length>=7);
    const lead=JSON.parse(messages[0]);
    assert.equal(Object.keys(lead.directions).length,6);
    assert.ok(lead.missionGoal.includes(fact));
    const prompts=messages.slice(1).map(JSON.parse);
    assert.ok(prompts.every(packet=>packet.creatorBrief?.includes('A · Choose the crafting role')));
    assert.ok(prompts.some(packet=>packet.handoff.read?.some(input=>input.proposal===fact&&input.fixed)));
    for(const message of messages){
      assert.match(message,/Lost the lamp\./u);
      assert.doesNotMatch(message,/Keep this thought|private-footage|Hidden <name>/iu);
    }
    const page=await (await send(base+'/workspace/'+child.id)).text();
    assert.ok(page.includes('1 of 6 changed their choice'));
    assert.equal(page.split('Before your follow-up · A → B').length,2);
    assert.equal(page.split('Before your follow-up · A → A').length,6);
    const changed=page.slice(page.indexOf('<details class="ws-vote"'),page.indexOf('</details>',page.indexOf('<details class="ws-vote"')));
    assert.ok(changed.includes('open data-moved'));
    assert.ok(changed.includes('A cut could hide the chosen role.'));
    assert.ok(changed.includes('Keep the dock in view.'));
    assert.ok(page.includes('Keep after watching or skipping'));
    assert.ok(!page.includes('Before your follow-up · Neither'));
  }finally{await worker.stop();await runner.stop();}
});

test('select one excerpt on a phone and prepare a private follow-up without sending it',live,async t=>{
  const {store,project,open,post,id,route,url,fields}=await placementRoom(t,true);
  const pair=(await post(route(id),fields)).split('/').at(-1);
  const text='The lamp made the choice clear.';
  store.comparisons.review(project,pair,{verdict:'candidate',observations:text+' Private ending.'});
  const {page}=await open(id,true,['--enable-unsafe-swiftshader']);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(new URL(url+'#play-moments',page.url()).href);
  await page.getByText('Ask the crew about this result').tap();
  const form=page.locator('[data-moment-note]');
  const words=form.locator('[data-words]');
  const choose=async()=>{
    await words.evaluate((el,length)=>{el.focus();el.setSelectionRange(0,length)},text.length);
    await form.locator('[data-use]').tap();
    assert.equal(await form.locator('[data-quote]').innerText(),text);
  };
  await choose();
  await form.locator('[data-clear]').tap();
  assert.match(await form.locator('[data-quote]').innerText(),/No excerpt/);
  await choose();
  await form.locator('[name=question]').fill('Should the lamp stay visible after Skip?');
  await form.locator('[type=submit]').tap();
  const desk=page.locator('#crew-playback');
  await desk.waitFor();
  assert.match(await desk.innerText(),/Prefer B/);
  assert.ok((await desk.innerText()).includes(text));
  assert.ok(!(await page.locator('body').innerText()).includes('Private ending'));
  assert.ok(await page.evaluate(()=>window.innerWidth>=window.document.documentElement.scrollWidth));
  await desk.getByText('Review crew handoff').tap();
  await page.waitForURL('**/canvas?studioWork=workflow.*#handoff');
  assert.equal(store.missions.list(project,20).length,0);
  assert.deepEqual(errors,[]);
});

test('a cut discussion binds two events to one saved game and scene, with the player in control',async t=>{
  const {store,project,other,send,route,get,id,cut,bad,clip0,post,pin,root}=await levelMovie(t,false);
  const snapshot=webBuildFingerprint(get(cut));
  const fields={intent:'intercut',requestId:randomUUID(),snapshot,video:bad,a:'maker',b:'accept',
    description:'The camera finds a second set of footprints.'};
  const before=get(cut);
  const editor=await (await send(route(cut))).text();
  assert.ok(editor.includes('data-cut-plan'));
  const link=await post(route(cut),fields);
  assert.equal(await post(route(cut),fields),link);
  const workflow=link.split('/').at(-1);
  const {plan}=store.workflows.open(project,workflow);
  assert.equal(plan.sequence.length,6);
  assert.equal(plan.sequence.at(-1).read.length,2);
  assert.equal(plan.cut.revision,cut);
  assert.ok(plan.brief.includes('A · Choose the crafting role'));
  const brief=JSON.stringify(workflowMessage(plan));
  for(const value of [project,cut,id,bad,clip0,'Hidden <name>','private-footage','Personal cut','bad.webm'])
    assert.ok(!brief.includes(value),value);
  const menu=await (await send(link)).text();
  assert.ok(menu.includes('data-cut-try="A"'));
  const a='?cutTeam='+workflow+'&moment=A';
  const b='?cutTeam='+workflow+'&moment=B';
  const aPage=await (await send(route(cut)+a)).text();
  assert.ok(aPage.includes('This replaces the video'));
  assert.ok(aPage.includes('data-cut-trial'));
  const bPage=await (await send(route(cut)+b)).text();
  assert.ok(!bPage.includes('This replaces the video'));
  assert.ok(bPage.includes('name="clip2"'));
  assert.equal((await send(route(id)+a)).status,409);
  assert.equal((await send(route(cut)+a+'&moment=B')).status,409);
  assert.equal((await send(route(cut)+a.replace('=A','=Neither'))).status,409);
  assert.equal((await send(route(cut),{...fields,b:'maker'})).status,400);
  assert.equal((await send(route(cut),{...fields,continuity:'x'.repeat(121)})).status,400);
  assert.equal((await send(route(cut),{...fields,continuity:'Change the outcome.'})).status,409);
  assert.equal((await send(route(cut),{...fields,a:'teleport'})).status,400);
  assert.equal((await send(route(cut),{...fields,snapshot:'changed'})).status,409);
  assert.equal((await send(route(cut),{...fields,description:'Different'})).status,409);
  await writeFile(join(root,'other.mp4'),'foreign');
  assert.equal((await send(route(cut),{...fields,requestId:randomUUID(),video:await pin('other.mp4',other)})).status,409);
  const picks={when0:'maker',clip0,when1:'envoy',clip1:clip0,when2:'accept',clip2:bad,label:'With a cut',
    fingerprint:webBuildFingerprint(get(id))};
  const save=async body=>get((await post(route(cut)+b,body)).split('=').at(-1)).cinematic;
  const applied=await save(picks);
  assert.deepEqual(applied.placement,{workflow,moment:'B',event:'accept'});
  assert.deepEqual(applied.cues.map(row=>row.versionId),[clip0,clip0,bad]);
  assert.equal((await save({...picks,when2:'leave',label:'Change the plan'})).placement,undefined);
  assert.deepEqual(get(cut),before);
});

test('a Level Studio movie carries only the saved game and clips, never an imported player',async t=>{
  const {store,project,other,send,get,route,builds,id,cut,path,game,base}=await levelMovie(t,false);
  const build=get(cut);
  assert.equal(canCarryLevel(store,other,build),false);
  assert.equal(canCarryLevel(store,project,{...build,files:[{bytes:96*1024*1024+1}]}),false);
  assert.equal((await send(path.replace(project,other))).status,404);
  const page=await (await send(route(cut))).text();
  assert.ok(page.includes('href="'+path+'"'));
  const download=await send(path);
  assert.equal(download.status,200);
  assert.match(download.headers.get('content-disposition'),/^attachment; .*\.html"$/u);
  assert.equal(download.headers.get('content-type'),'application/octet-stream');
  assert.equal(download.headers.get('x-content-type-options'),'nosniff');
  const html=await download.text();
  assert.equal(html.match(/data-media="/gu)?.length,1);
  assert.ok(html.includes("media-src blob:"));
  assert.ok(!html.includes(" 'self'"));
  assert.ok(!html.includes('<script src='));
  for(const privateText of [project,id,cut,build.cinematic.cues[0].versionId,'Hidden <name>','private-footage','Private credit'])
    assert.ok(!html.includes(privateText),privateText);
  const testCopy=revision=>send(base+'/revisions/'+revision+'/play-copy/download',{format:'zip'});
  const archive=await testCopy(cut);
  assert.equal(archive.status,200);
  const files=await unzip(archive,/^(?:Feedback|Play-[a-f0-9]{12})\.html$/u);
  assert.equal(Object.keys(files).length,2);
  assert.equal(files[Object.keys(files).find(k=>k.startsWith('Play-'))].toString(),html);
  assert.ok(files['Feedback.html'].toString().includes('Game with cinematics'));
  const entry=await readFile(join(builds,get(id).id,'index.html'),'utf8');
  const imported=await game(entry);
  const repeat=await imported.save({when0:'maker'});
  assert.equal(get(repeat).cinematic.kind,'level');
  assert.ok(!(await (await send(route(repeat))).text()).includes('Download game and film'));
  assert.equal((await send(path.replace(cut,repeat))).status,409);
  assert.equal((await testCopy(repeat)).status,409);
  await writeFile(join(builds,build.id,'gb-cinematics','clip-1.mp4'),'damaged content');
  const changed=await send(path);
  assert.ok(changed.status>=400);
  assert.ok(!changed.headers.has('content-disposition'));
});

test('the one-file Level Studio movie plays and hands back both choices with the network off',live,async t=>{
  const {root,cut,open,send,path,data}=await levelMovie(t,true);
  const {page}=await open(cut,true,['--enable-unsafe-swiftshader']);
  const file=join(root,'play offline.html');
  const response=await send(path);
  assert.equal(response.status,200);
  await writeFile(file,Buffer.from(await response.arrayBuffer()));
  const issues=[];
  await page.locator('a[href="'+path+'"]').first().waitFor({state:'attached'});
  await page.goto('about:blank');
  await page.context().setOffline(true);
  page.on('request',r=>{if(/^https?:/u.test(r.url()))issues.push(r.url());});
  page.on('pageerror',e=>issues.push(e.message));
  page.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(0,260));});
  await page.goto(pathToFileURL(file).href);
  for(const role of ['maker','envoy']){
    await page.locator('[data-q-action='+role+']').tap();
    const dialog=page.locator('#gb-cinematic[data-gb-event="'+role+'"]');
    await dialog.waitFor();
    const video=dialog.locator('video');
    await video.evaluate(v=>v.play());
    assert.ok(await video.evaluate(v=>v.currentSrc.startsWith('blob:')));
    if(role==='maker')await dialog.locator('#gb-skip').tap();
    await dialog.waitFor({state:'detached'});
    assert.ok((await page.locator('[data-q-bag]').innerText()).includes(data[role]));
    await page.locator('[data-q-back]').tap();
  }
  assert.deepEqual(issues,[]);
});

function keepChallenge(store,project,key){
  const w=store.workflows;
  const {lead,goal,test,jobs}=workflows.get(key),plan={key,jobs,goal,test,lead,brief:'Private rule reference'};
  const parent=w.save(project,{request:randomUUID(),plan,parent:null}).id;
  const {settings,facts}=checkChallenge(key,defaultChallenge(key));
  delete facts.solution;
  return w.rules.save(project,parent,{request:randomUUID(),settings,facts,wire:false,replace:false,solution:false}).id;
}

test('Rule lab cinema follows committed moves, including simultaneous actions and rewind boundaries',()=>{
  const expected={
    puzzle:[['A','C','undo','B'],['first-switch','solved']],
    tactics:[['C1','back','C2','confirm','undo','back','wait','confirm'],['safe','wait']],
    squad:[['advance','recall-4','advance','advance'],['recall','across']],
    survival:[['buy','go','go','go'],['buy','shortage']],
    runmap:[['go','resume','go','go','claim','go','unlock','go','go','go','restart'],['key','resume','claim','unlock','restart']],
    racing:[['A','gear','B','reset','B','C'],['first-gate','missed-gate','rejoin','lap']]
  };
  const cues=(key,settings,actions)=>{
    const simulate=challengePlayer({key,settings});
    return actions.flatMap((action,i)=>challengeEvents(key,action,simulate(actions.slice(0,i+1))));
  };
  for(const [key,[actions,events]] of Object.entries(expected)){
    assert.deepEqual(cues(key,defaultChallenge(key),actions),events,key);
  }
  assert.deepEqual(cues('tactics',{...defaultChallenge('tactics'),warning:'A1'},['wait','confirm']),['wait','exposed']);
  assert.deepEqual(cues('puzzle',{initial:'00',target:'11',wiring:'11'},['A']),['first-switch','solved']);
  assert.deepEqual(cues('squad',{units:2,lanes:1,recall:2,crossed:1,delay:0},['advance','recall-2']),['recall','across']);
});

test('each playable challenge can cut to film and return, including the same offline game with the network disabled',
  {skip:live.skip,timeout:125000},async t=>{
    const {store,project,other,base,send,route,get,post,clip0,open,root}=await studio(t,true);
    const steps={
      puzzle:[['A','C'],'solved','111','won'],
      tactics:[['C1','confirm'],'exposed','Caught in the storm','lost'],
      squad:[['advance','recall-4'],'recall','Home 4','play'],
      survival:[['buy','go','go','go'],'shortage','Short by 1','lost'],
      runmap:[['go','go','go','skip','go','unlock'],'unlock','Route badge','play'],
      racing:[['A','gear','B','reset'],'rejoin','1 / 3','play']
    };
    for(const [key,[actions,when0,expected,result]] of Object.entries(steps)){
      const saved=keepChallenge(store,project,key);
      const path=base+'/workspace/'+saved;
      await post(path+'/rules-build',{label:'Trial '+key});
      const id=store.workflows.ruleGames.built(project,saved);
      assert.equal(store.workflows.ruleGames.original(other,id),false);
      const original=get(id),home=await (await send(path+'/play-rules')).text();
      assert.ok(home.includes('href="'+route(id)+'"'),key);
      const editor=await (await send(route(id))).text();
      for(const [name] of levelEvents[key])assert.ok(editor.includes('value="'+name+'"'),name);
      const cut=(await post(route(id),{clip0,when0,label:'Action '+key,fingerprint:webBuildFingerprint(original)})).split('=').at(-1);
      const build=get(cut);
      assert.deepEqual(get(id),original);
      assert.equal(build.cinematic.cues[0].event,when0);
      assert.equal(canCarryLevel(store,project,build),true);
      assert.equal(canCarryLevel(store,other,build),false);
      const {page,frame}=await open(cut,true);
      const errors=[];
      page.on('pageerror',err=>errors.push(err.message));
      page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,200));});
      async function play(context,skip){
        const move=action=>context.locator('[data-move="'+action+'"]').tap();
        for(const action of actions)await move(action);
        const dialog=context.locator('#gb-cinematic[data-gb-event="'+when0+'"]');
        await dialog.waitFor();
        const surface=context.locator('[data-gb-play]');
        const snapshot=await surface.textContent();
        const video=dialog.locator('video');
        await video.evaluate(v=>v.readyState>=2?true:new Promise((resolve,reject)=>{
          v.addEventListener('loadeddata',resolve,{once:true});
          v.addEventListener('error',()=>reject(new Error('Film unavailable')),{once:true});
        }));
        if(key==='racing'){
          const clock=context.locator('[data-rp=clock]');
          const before=await clock.innerText();
          await video.evaluate(v=>new Promise(resolve=>setTimeout(resolve,230)));
          assert.equal(await clock.innerText(),before);
        }
        if(skip)await dialog.locator('#gb-skip').tap();
        else await video.evaluate(v=>{v.currentTime=Math.max(0,v.duration-.2);});
        await dialog.waitFor({state:'detached'});
        if(key!=='racing')assert.equal(await surface.textContent(),snapshot);
        assert.equal(await surface.getAttribute('data-status'),result);
        assert.ok((await surface.textContent()).includes(expected),key);
        if(key==='racing'){
          await move('B');await move('C');
          assert.equal(await surface.getAttribute('data-status'),'won');
        }else{
          await context.locator('[data-rp=undo]').tap();
          assert.equal(await surface.getAttribute('data-status'),'play');
        }
      }
      try{
        await play(frame,true);
        const download=await send(base+'/revisions/'+cut+'/play/export?format=html');
        assert.equal(download.status,200);
        const html=await download.text(),file=join(root,key+'-movie.html');
        for(const privateText of [project,saved,id,clip0,'Private rule reference','private-footage','play-review'])
          assert.ok(!html.includes(privateText));
        await writeFile(file,html);
        await page.goto('about:blank');
        await page.context().setOffline(true);
        page.on('request',r=>{if(/^https?:/u.test(r.url()))errors.push(r.url());});
        await page.goto(pathToFileURL(file).href);
        await play(page,false);
        assert.deepEqual(errors,[]);
      }finally{await page.close();}
    }
  });

test('saved Level Studio games cut to pinned movies at real actions and resume across all six genres',
  {skip:live.skip,timeout:125000},async t=>{
    const {store,project,base,send,route,get,post,clip0,open}=await studio(t,true);
    const wanted={quest:'maker',life:'morning',shooter:'pulse',scroll:'star',stealth:'key',voxel:'light-1'};
    for(const [genre,when0] of Object.entries(wanted)){
      const data=levelKind(genre).initial;
      const take=store.levels.save(project,{id:randomUUID(),workflow:null,previous:null,copied:null,data,sources:[]});
      const path=base+'/levels/'+take.id;
      const result=await send(path+'/build',{data:JSON.stringify({label:'Level '+genre})});
      assert.equal(result.status,201,genre);
      const {id}=await result.json();
      const original=get(id);
      const home=await (await send(path)).text();
      assert.ok(home.includes('href="'+route(id)+'"'),genre);
      const editor=await (await send(route(id))).text();
      assert.ok(editor.includes('Cut from play to film'),genre);
      for(const [name] of levelEvents[genre])assert.ok(editor.includes('value="'+name+'"'),genre+' · '+name);
      const fields={clip0,when0,label:'With scene '+genre,fingerprint:webBuildFingerprint(original)};
      // The first pulse lights the first beacon on this route. Bind both
      // so the second dialog opens before the next simulation tick.
      if(genre==='shooter')Object.assign(fields,{clip1:clip0,when1:'light'});
      const cid=(await post(route(id),fields)).split('=').at(-1);
      assert.deepEqual(get(id),original);
      assert.equal(get(cid).cinematic.kind,'level');
      assert.equal(get(cid).cinematic.cues[0].event,when0);
      const {page,frame}=await open(cid,true,['--enable-unsafe-swiftshader']);
      try{
        const errors=[];
        page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,260));});
        page.on('pageerror',error=>errors.push(error.message));
        const at=k=>frame.locator('[data-'+k+']');
        const dialog=frame.locator('#gb-cinematic[data-gb-event="'+when0+'"]');
        if(genre==='quest')await at('q-action=maker').tap();
        else if(genre==='life')await at('life-step').tap();
        else if(genre==='voxel')await at('vx-run').tap();
        else{
          await at('lv-find').tap();
          await at('lv-watch').tap({timeout:16000});
        }
        await dialog.waitFor({timeout:22500});
        const video=dialog.locator('video');
        await dialog.locator('video').evaluate(v=>v.readyState>=2?true:new Promise((resolve,reject)=>{
          v.addEventListener('loadeddata',resolve,{once:true});
          v.addEventListener('error',()=>reject(new Error('Cinematic playback failed.')),{once:true});
          setTimeout(()=>reject(new Error('Cinematic did not load.')),7000);
        }));
        const stats=['quest','life','voxel'].includes(genre)?null:at('lv-tick');
        const snapshot=stats&&await stats.innerText();
        if(stats){
          await video.evaluate(v=>new Promise(resolve=>setTimeout(resolve,135)));
          assert.equal(await stats.innerText(),snapshot);
        }
        if(genre==='quest'){
          await dialog.locator('#gb-skip').tap();
          await dialog.waitFor({state:'detached'});
          const retained=await at('q-bag').innerText();
          assert.ok(retained.includes(data.maker));
          await at('q-back').tap();
          await at('q-action=maker').tap();
          await dialog.waitFor();
          await dialog.locator('video').evaluate(v=>v.play());
          await dialog.waitFor({state:'detached'});
          assert.equal(await at('q-bag').innerText(),retained);
        }else{
          const interrupted=genre==='scroll';
          if(interrupted)await video.evaluate(()=>{
            window.dispatchEvent(new Event('blur'));window.dispatchEvent(new Event('focus'));
          });
          await dialog.locator('#gb-skip').tap();
          await dialog.waitFor({state:'detached'});
          if(genre==='shooter'){
            const next=frame.locator('#gb-cinematic[data-gb-event="light"]');
            await next.waitFor();
            assert.equal(await stats.innerText(),snapshot);
            await next.locator('#gb-skip').tap();
            await next.waitFor({state:'detached'});
          }
          if(interrupted){
            assert.equal(await at('lv-pause').innerText(),'Resume');
            assert.equal(await stats.innerText(),snapshot);
            await at('lv-pause').tap();
          }
          if(stats)await stats.evaluate((node,prior)=>new Promise((resolve,reject)=>{
            const end=performance.now()+3200;
            function check(){
              if(node.textContent!==prior)return resolve(true);
              if(performance.now()>end)return reject(new Error('Player did not resume'));
              requestAnimationFrame(check);
            }
            check();
          }),snapshot);
        }
        assert.deepEqual(errors,[]);
      }finally{await page.close();}
    }
  });

test('cinematics preserve the export and original game, reuse verified video, and re-edit from source', async t => {
  const { game, get, send, post, clip0, bad, builds, project, other, store, route } = await studio(t);
  const { id, path, fields, save } = await game(undefined, {}, [{ path: 'parts/data.json', content: Buffer.from('{}') }]);
  const original = get(id);
  const html = await (await send(path)).text();
  assert.match(html, /Hidden &lt;name&gt;/u);
  assert.equal((await send(path.replace(project, other))).status, 404);
  const next = await save({ when1: 'move', move1: '3', clip1: clip0 });
  const cut = get(next);
  assert.deepEqual(get(id), original);
  assert.equal(cut.cinematic.revisionId, id);
  assert.equal(cut.files.length, 4);
  assert.deepEqual(cut.cinematic.cues.map(item => item.event), ['move-1', 'move-3']);
  assert.equal(await readFile(join(builds, cut.id, 'parts/data.json'), 'utf8'), '{}');
  const runtime = await readFile(join(builds, cut.id, 'gb-cinematics/player.js'), 'utf8');
  for (const secret of [clip0, project, id, 'Private credit', 'Hidden', 'private-footage']) assert.ok(!runtime.includes(secret));
  const edit = await (await send(route(next))).text();
  assert.match(edit, /name="move1"[^>]+value="3"/u);
  store.library.unpin(project, clip0);
  assert.match(await (await send(route(next))).text(), /No longer pinned/u);
  assert.equal((await send(route(next), fields)).status, 409);
  const recut = get((await post(route(next), { ...fields, label: 'Revised', clip0: bad })).split('=').at(-1));
  assert.equal(recut.cinematic.revisionId, id);
  assert.equal(recut.cinematic.cues[0].file, 'clip-1.webm');
  assert.equal(await readFile(join(builds, cut.id, 'gb-cinematics/clip-1.mp4'), 'utf8'), 'test video');
  assert.equal((await readFile(join(builds, recut.id, 'index.html'), 'utf8')).split('gb-cinematics/player.js').length, 2);
});

test('Sky Courier recognizes the original flight, preserves its seed and briefs the crew on the saved crossing', async t => {
  const { game, send, post, scopeId, store, project, route, builds, get, clip0 } = await studio(t);
  const courier = { ...flight, delivery: 'target = index;' };
  const original = await courierGame(courier, 456);
  const meta = { modelTrial: { courierVersion, courier, courierSeed: 456 } };
  const source = await game(original, meta);
  const view = await (await send(source.path)).text();
  assert.match(view, /Fly the same gate twice/u);
  assert.match(view, /Gate 5 · Before gate 6/u);
  assert.doesNotMatch(view, /Event name in your game/u);
  for (const when0 of ['move', 'gate-0', 'gate-6', 'won', 'custom']) {
    assert.equal((await send(source.path, { ...source.fields, when0 })).status, 400);
  }
  const id = await source.save({ when0: 'gate-3', clip1: clip0, when1: 'grounded', clip2: clip0, when2: 'delivered' });
  const saved = get(id);
  assert.equal(saved.cinematic.kind, 'courier');
  assert.equal(saved.cinematic.revisionId, source.id);
  assert.deepEqual(saved.cinematic.cues.map(c => c.event), ['gate-3', 'grounded', 'delivered']);
  assert.equal(await readFile(join(builds, get(source.id).id, 'index.html'), 'utf8'), original);
  const bytes = await readFile(join(builds, saved.id, 'index.html'), 'utf8');
  assert.ok(bytes.includes('"seed":456') && bytes.includes('"delivery":"target = index;"'));
  const path = await post(route(id), { intent: 'team', requestId: randomUUID(), scopeId,
    transition: 'gate-3', question: 'How can I tell which way to turn?' });
  const tasks = store.missions.details(project, path.split('/').at(-1)).tasks;
  assert.equal(tasks.length, 5);
  const advice = JSON.parse(tasks[0].input).specialistWork.canvasSource;
  assert.equal(advice.canvasReference.revisionId, id);
  assert.match(advice.body, /toward gate 4.*Race.*without guessing/u);
  assert.doesNotMatch(advice.body, /target = index|Secret lane/u);
  const imported = await game(original);
  assert.equal(get(await imported.save({ when0: 'gate-1', label: 'Imported' })).cinematic.kind, 'courier');
  const altered = original.replace('Pick a lane to fly', 'Choose now');
  assert.match(await (await send((await game(altered)).path)).text(), /Event name in your game/u);
  assert.equal((await send((await game(altered, meta)).path)).status, 409);
});

test('bad events, changed media, other projects and conflicting exports cannot produce a partial cut', async t => {
  const { game, pin, send, other, clip0, library, builds } = await studio(t);
  const { path, fields } = await game();
  const foreign = await pin('private-footage.mp4', other);
  for (const change of [{ clip0: '' }, { clip0: foreign }, { move0: '0' }, { when0: 'lost' }, { fingerprint: 'stale' },
    { when1: 'move', move1: '1', clip1: clip0 }, { clip12: clip0 }]) {
    assert.ok([400, 409].includes((await send(path, { ...fields, ...change })).status));
  }
  const conflict = await game(undefined, {}, [{ path: 'gb-cinematics/player.js', content: Buffer.from('x') }]);
  assert.equal((await send(conflict.path)).status, 409);
  assert.equal((await send((await game('<script>go()</script>')).path)).status, 409);
  assert.equal((await send((await game(undefined, { playableFilm: {} })).path)).status, 409);
  const before = await readdir(builds);
  await writeFile(join(library, clip0), 'changed');
  assert.equal((await send(path, fields)).status, 409);
  assert.deepEqual(await readdir(builds), before);
});

test('saved transition delegates a plan from editing to sound to playability on that exact revision', async t => {
  const { game, route, send, post, store, project, clip0, scopeId } = await studio(t);
  const { save, path } = await game(story, { storyEdit: { storyVersion } });
  const id = await save({ when0: 'advance-1', when1: 'won', clip1: clip0 });
  const fields = { intent: 'team', requestId: randomUUID(), question: 'What should a player expect?', transition: 'advance-1', scopeId };
  for (const invalid of [{ transition: 'lost' }, { scopeId: randomUUID() }]) {
    assert.equal((await send(route(id), { ...fields, ...invalid })).status, 409);
  }
  assert.equal((await send(path, fields)).status, 409);
  const location = await post(route(id), fields);
  const discussion = await (await send(location)).text();
  assert.ok(discussion.includes('Test both exits · advance-1') && discussion.includes(route(id)));
  assert.equal(await post(route(id), fields), location);
  assert.equal((await send(route(id), { ...fields, transition: 'won' })).status, 409);
  const mission = store.missions.details(project, location.split('/').at(-1));
  assert.equal(mission.state, 'draft');
  const tasks = mission.tasks.map(task => JSON.parse(task.input));
  assert.equal(tasks.length, 5);
  assert.deepEqual(tasks[0].specialistWork.crew, ['editor', 'sound-effects-designer', 'playability-specialist']);
  for (let i = 0; i < 4; i++) {
    const source = tasks[i].specialistWork.canvasSource;
    assert.equal(source.canvasReference.revisionId, id);
    assert.equal(source.transition, 'advance-1');
    assert.match(source.body, /from decision 1 to decision 2/u);
    assert.match(source.body, /cue in gameplay/u);
    assert.match(source.body, /Do not claim/u);
    if (i) assert.equal(tasks[i].canvasQuestion.leadTask, mission.tasks[0].id);
    if (i > 1) assert.equal(tasks[i].canvasQuestion.previousTask, mission.tasks[i - 1].id);
  }
  assert.equal(tasks[4].leadReview.maxTasks, 1);
  assert.equal(tasks[4].leadReview.returnEvent, 'advance-1');
  assert.ok(tasks[4].leadReview.assignments.every(item => item.actions.join() === 'plan'));
  assert.ok(!JSON.stringify(tasks).includes(clip0));
  const auto = store.missions.saveScope(project, { workspace: await realpath('.'), mode: 'yolo',
    agentIds: [specialistConsultant.id, studioLead.id], actions: ['plan', 'build'] });
  const automatic = await post(route(id), { ...fields, requestId: randomUUID(), scopeId: auto, 'role-producer': 'yes' });
  const started = store.missions.details(project, automatic.split('/').at(-1));
  assert.equal(started.state, 'ready');
  assert.equal(started.tasks.length, 5);
  assert.ok(started.tasks.every(task => task.action === 'plan'));
  assert.ok(JSON.parse(started.tasks.at(-1).input).leadReview.assignments.every(item => item.actions.join() === 'plan'));
});

test('a creator can hold one clue and sound fixed across the whole transition team', async t => {
  const { game, post, route, send, store, project, scopeId } = await studio(t);
  const cut = await (await game()).save();
  const fields = { scopeId, requestId: randomUUID(), transition: 'move-1', question: 'Where should this clue appear?',
    intent: 'team', clueWords: 'Follow the bells', clueSound: 'bell' };
  for (const invalid of [{ clueWords: '' }, { clueWords: 'x'.repeat(61) }, { clueSound: 'none' }, { clueSound: '' }]) {
    assert.equal((await send(route(cut), { ...fields, ...invalid })).status, 400);
  }
  const url = await post(route(cut), fields);
  assert.equal(await post(route(cut), fields), url);
  assert.equal((await send(route(cut), { ...fields, clueSound: 'knock' })).status, 409);
  const { tasks } = store.missions.details(project, url.split('/').at(-1));
  const words = { landmark: fields.clueWords, caption: fields.clueWords, sound: fields.clueSound };
  for (const task of tasks.slice(0, 4)) assert.deepEqual(JSON.parse(task.input).specialistWork.canvasSource.returnLabels, words);
  const review = JSON.parse(tasks.at(-1).input).leadReview;
  assert.deepEqual(review.returnLabels, words);
  const sound = transitionAdvice({ roleId: 'sound-effects-designer', canvasSource: { returnLabels: words } });
  const lead = transitionComparison(review.assignments, fields.transition, words);
  const draft = { visual: { landmark: words.landmark, position: 'top-left' }, recommendation: 1, priority: 'mute' };
  for (const audio of [{ sound: 'knock', caption: words.caption }, { sound: 'bell', caption: 'Knock twice, left pier.' }]) {
    assert.throws(() => sound.read(JSON.stringify(audio)));
    assert.throws(() => lead.proposal(JSON.stringify({ ...draft, audio })));
  }
  const audio = { sound: 'bell', caption: words.caption };
  assert.ok(sound.read(JSON.stringify(audio)).answer.includes(words.caption));
  const result = lead.proposal(JSON.stringify({ ...draft, audio }));
  assert.deepEqual(result.data.leadProposal.options.map(option => option.returnCue.label), [words.landmark, words.caption]);
});

test('the crew can choose real presets and tests without inventing controls or sound on mute', () => {
  const advice = roleId => transitionAdvice({ roleId }).read;
  const sound = advice('sound-effects-designer');
  const caption = 'Pier ahead';
  assert.throws(() => sound(JSON.stringify({ sound: 'longer chime', caption })));
  assert.throws(() => sound(JSON.stringify({ sound: 'chime', caption, duration: 100 })));
  assert.match(sound(JSON.stringify({ sound: 'chime', caption })).answer, /Rising chime.*Pier ahead.*mute.*caption alone/u);
  const testPlay = advice('playability-specialist');
  assert.throws(() => testPlay(JSON.stringify({ check: 'adjust first note', first: 'Skip' })));
  assert.match(testPlay(JSON.stringify({ check: 'input', first: 'Skip' })).answer, /Skip.*full playback.*first input.*caption alone/u);
  const editor = advice('editor');
  assert.throws(() => editor(JSON.stringify({ landmark: 'Pier', position: 'anywhere' })));
  assert.match(editor(JSON.stringify({ landmark: 'Find the pier', position: 'top-right' })).answer, /Find the pier.*top right/u);
});

test('each transition proposal has a different craft, a muted check and both return paths', () => {
  const crew = ['editor', 'sound-effects-designer'].map((roleId, index) => ({ roleId, number: index + 1, actions: ['plan'] }));
  const { proposal } = transitionComparison(crew, 'move-2');
  const visual = { landmark: 'Light the pier.', position: 'top-center' };
  const audio = { sound: 'bell', caption: 'Pier bell rings' };
  const draft = { visual, audio, recommendation: 2, priority: 'mute' };
  assert.match(proposal(JSON.stringify(draft)).answer, /Pier bell rings.*sound off/u);
  const { options } = proposal(JSON.stringify(draft)).data.leadProposal;
  assert.deepEqual(options.map(o => o.tasks[0].roleId), crew.map(item => item.roleId));
  assert.match(options[1].goal, /Pier bell rings/u);
  for (const option of options) {
    assert.match(option.goal, /move-2/u);
    assert.match(option.tasks[0].instructions, /Skip.*replay.*muted/u);
  }
  assert.equal(options[0].returnCue.anchor, visual.position);
  assert.equal(options[1].returnCue.sound, audio.sound);
  for (const change of [{ recommendation: 3 }, { priority: 'listen on mute' }, { visual: { ...visual, position: 'anywhere' } },
    { audio: { ...audio, sound: visual.landmark } }, { audio: { ...audio, caption: '' } }]) {
    assert.throws(() => proposal(JSON.stringify({ ...draft, ...change })), /landmark/u);
  }
  assert.throws(() => transitionComparison(crew.slice(1), 'won'), /editing/u);
  const returnLabels = { landmark: visual.landmark, caption: audio.caption };
  const again = transitionComparison(crew, 'move-2', returnLabels);
  assert.deepEqual(again.format.properties.audio.properties.caption.enum, [audio.caption]);
  assert.throws(() => again.proposal(JSON.stringify({ ...draft, visual: { ...visual, landmark: 'Wrong pier' } })));
  assert.throws(() => again.proposal(JSON.stringify({ ...draft, audio: { ...audio, caption: 'Go elsewhere' } })));
  for (const [roleId, fields] of [['editor', visual], ['sound-effects-designer', audio]]) {
    const advice = transitionAdvice({ roleId, canvasSource: { returnLabels } });
    const key = roleId === 'editor' ? 'landmark' : 'caption';
    assert.throws(() => advice.read(JSON.stringify({ ...fields, [key]: 'Wrong pier' })));
    assert.ok(advice.read(JSON.stringify(fields)).answer.includes(fields[key]));
  }
});

const cueFields = (build, event = 'move-1') => ({
  id: randomUUID(), fingerprint: webBuildFingerprint(build), event, name: 'Test the way back',
  landmark: 'Go to <pier>', anchor: 'top-left', sound: 'chime', caption: 'Pier lights ring'
});
const cueReview = {
  markerSkip: 'Found the dock on a skip.', markerFull: 'Lost the glow after watching.',
  soundSkip: 'Missed the first note.', soundFull: 'Could read the caption on mute.', verdict: 'candidate'
};

test('first play grants one version, closes on exit, expiry or sign-out, and never needs the Studio cookie', async t => {
  let now = Date.now();
  const { store, project, other, game, route, get, send, post } = await studio(t, false, null, () => now);
  const cut = await (await game()).save();
  const path = await post(route(cut) + '/returns', cueFields(get(cut)));
  const id = path.split('/').at(-1);
  const desk = path + '/first-play';
  const origin = new URL((await send(path)).url).origin;
  const guest = (action, token, fields = {}, host = origin) => fetch(origin + '/first-play', {
    method: 'POST', headers: { Origin: host }, body: new URLSearchParams({ token, action, ...fields }) });
  const start = async token => {
    const result = await guest('start', token);
    assert.equal(result.status, 200);
    const data = await result.json();
    assert.deepEqual(Object.keys(data).sort(), ['event', 'src', 'token']);
    assert.equal(data.event, 'move-1');
    assert.equal((await fetch(origin + data.src)).status, 200);
    return data;
  };
  async function invite() {
    assert.equal(await post(desk, { side: 'sound' }), desk);
    const html = await (await send(desk)).text();
    return { key: html.match(/\/first-play#([\w-]{32})/u)[1], close: html.match(/name="close" value="([^"]+)"/u)[1] };
  }
  const unchanged = store.comparisons.get(project, id);
  assert.equal((await send(desk.replace(project, other))).status, 404);
  assert.equal((await send(desk, { side: 'other' })).status, 400);
  assert.equal((await fetch(origin + desk, { redirect: 'manual' })).headers.get('location'), '/studio/sign-in');
  const initial = await invite();
  assert.equal((await send(desk, { side: 'marker' })).status, 409);
  assert.equal((await guest('start', initial.key, {}, 'https://unrelated.test')).status, 403);
  assert.equal((await guest('send', initial.key)).status, 410);
  const first = await start(initial.key);
  assert.equal((await guest('start', initial.key)).status, 410);
  assert.equal((await guest('start', first.token)).status, 410);
  assert.equal((await guest('active', first.src.split('/')[2])).status, 410);
  const privateScreen = await (await send(path)).text();
  assert.ok(!privateScreen.includes(first.src) && !privateScreen.includes(first.token));
  assert.ok(!(await (await send(desk)).text()).includes(initial.key));
  // Fill the preview cache with newer sessions. A creator browsing other
  // builds must not interrupt the person playing on the original link.
  for (let index = 0; index < 128; index++) {
    const revision = store.addRevision(project, { label: 'Trial ' + index, notes: 'Preview', destination: 'browser' },
      null, null, get(cut));
    const preview = await send(route(revision).replace(/cinematics$/u, 'play'));
    assert.equal(preview.status, 200);
    await preview.text();
  }
  assert.equal((await guest('active', first.token)).status, 200);
  await post(desk, { close: initial.close });
  assert.equal((await fetch(origin + first.src)).status, 404);
  assert.equal((await guest('active', first.token)).status, 410);
  const unused = await invite();
  now += 900_001;
  assert.equal((await guest('start', unused.key)).status, 410);
  const expiring = await start((await invite()).key);
  assert.equal((await send(desk, { close: unused.close })).status, 409);
  now += 900_001;
  assert.equal((await guest('send', expiring.token)).status, 410);
  assert.equal((await fetch(origin + expiring.src)).status, 404);
  const declined = await start((await invite()).key);
  assert.equal((await guest('leave', declined.token)).status, 200);
  assert.equal((await guest('send', declined.token)).status, 410);
  const signedOut = await start((await invite()).key);
  await post('/studio/sign-out', {});
  assert.equal((await fetch(origin + signedOut.src)).status, 404);
  assert.equal((await guest('active', signedOut.token)).status, 410);
  assert.deepEqual(store.comparisons.get(project, id), unchanged);
  assert.deepEqual(store.comparisons.firstPlays.list(project, id), []);
});

test('first play on the private HTTPS host separates owner, guest and public player', {
  skip: live.skip || !process.env.GAMEBRAIN_TEST_OPENSSL, timeout: 90_000
}, async t => {
  const { store, webBuilds, root, game, route, get, post, runner, project } = await studio(t, true);
  const cut = await (await game()).save();
  const path = await post(route(cut) + '/returns', cueFields(get(cut)));
  const host = 'studio.gamebrain.test', player = 'play.gamebrain.test';
  const cert = join(root, 'relay.pem'), key = join(root, 'relay-key.pem');
  await promisify(execFile)(process.env.GAMEBRAIN_TEST_OPENSSL, ['req', '-x509', '-newkey', 'rsa:2048', '-noenc',
    '-days', '1', '-subj', '/CN=' + host, '-addext', `subjectAltName=DNS:${host},DNS:${player}`, '-keyout', key, '-out', cert]);
  let server, browser;
  const relay = httpsServer({ key: await readFile(key), cert: await readFile(cert) }, (request, response) => {
    const backend = httpRequest({ host: '127.0.0.1', port: server.address().port, path: request.url,
      method: request.method, headers: request.headers }, upstream => {
      response.writeHead(upstream.statusCode, upstream.headers);
      upstream.pipe(response);
    });
    backend.on('error', () => response.writeHead(502).end());
    request.pipe(backend);
  }).listen(0, '127.0.0.1');
  try {
    await once(relay, 'listening');
    const privateOrigin = `https://${host}:${relay.address().port}`;
    const publicPlayerOrigin = `https://${player}:${relay.address().port}`;
    const accessKey = 'private-playtest-fixture';
    const reviewMedia = createReviewMedia({ sourceDirectory: root, storageDirectory: join(root, 'review-media') });
    server = createStudioServer({ store, webBuilds, runner, reviewMedia, accessKey, privateOrigin, publicPlayerOrigin }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true, args: ['--no-proxy-server',
      `--host-resolver-rules=MAP ${host} 127.0.0.1, MAP ${player} 127.0.0.1`] });
    const owner = await browser.newPage({ ignoreHTTPSErrors: true });
    await owner.goto(privateOrigin + '/studio/sign-in');
    await owner.getByLabel('Studio access key').fill(accessKey);
    await owner.getByRole('button', { name: 'Open Studio' }).click();
    await owner.waitForURL(privateOrigin + '/studio');
    await owner.goto(privateOrigin + path + '/first-play');
    await owner.getByText('Create single-use link').click();
    const link = await owner.locator('[data-link]').inputValue();
    assert.equal(new URL(link).origin, privateOrigin);
    const guest = await browser.newPage({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    assert.equal((await guest.goto(publicPlayerOrigin + '/first-play')).status(), 404);
    await guest.goto(link);
    await guest.locator('[data-start]').tap();
    const frame = guest.frameLocator('iframe');
    await frame.locator('#action').tap();
    await ready(frame);
    await frame.locator('#gb-skip').tap();
    await frame.getByText('Go to <pier>', { exact: true }).waitFor();
    assert.deepEqual(await guest.context().cookies(), []);
    await guest.getByText('Leave without sharing').tap();
    await guest.getByText(/No feedback sent/u).waitFor();
    assert.deepEqual(store.comparisons.firstPlays.list(project, path.split('/').at(-1)), []);

    // A separate saved MP4 has no render recipe. Probe its verified bytes.
    const revision = await reviewMedia.attach('private-footage.mp4', media => store.addRevision(project,
      { destination: 'watch', label: 'Film preview', notes: 'Owner only' }, null, media));
    const desk = '/studio/projects/' + project + '/revisions/' + revision + '/first-screening';
    await owner.goto(privateOrigin + desk);
    await owner.getByText('Create single-use link').click();
    const view = await owner.locator('[data-link]').inputValue();
    assert.equal(new URL(view).origin, privateOrigin);
    assert.equal((await guest.goto(publicPlayerOrigin + '/first-screening')).status(), 404);
    await guest.goto(view);
    await guest.getByText('Start screening').tap();
    const screen = guest.locator('video[src]');
    await screen.waitFor({ state: 'visible' });
    await screen.evaluate(v => v.play());
    await guest.locator('[data-mark]').tap();
    const url = new URL(await guest.locator('video').evaluate(v => v.src));
    assert.equal(url.origin, privateOrigin);
    const publicTab = await browser.newPage({ ignoreHTTPSErrors: true });
    assert.equal((await publicTab.goto(publicPlayerOrigin + url.pathname)).status(), 404);
    await publicTab.close();
    await guest.locator('textarea').fill('Leave this draft here.');
    await guest.locator('[data-leave]').tap();
    await guest.getByText(/No feedback sent/u).waitFor();
    assert.equal((await guest.goto(url.href)).status(), 410);
    assert.deepEqual(store.firstScreenings.list(project, revision), []);
    assert.deepEqual(await guest.context().cookies(), []);
  } finally {
    await browser?.close();
    if (relay.listening) await new Promise(resolve => relay.close(resolve));
    if (server?.listening) await new Promise(resolve => server.close(resolve));
  }
});

test('a first play response stays on its exact comparison and only a selected report reaches the team', async t => {
  const localModel = process.env.GAMEBRAIN_TEST_IMPRESSIONS_OPENBOT;
  const { store, project, game, route, get, send, post, scopeId, open, worker, runner, builds } =
    await studio(t, Boolean(process.env.GAMEBRAIN_TEST_FFMPEG), localModel);
  const cut = await (await game()).save();
  const create = () => post(route(cut) + '/returns', { ...cueFields(get(cut)), name: randomUUID() });
  const path = await create();
  const id = path.split('/').at(-1);
  const desk = path + '/first-play';
  const before = store.comparisons.get(project, id);
  const respond = async (side, input) => {
    await post(desk, { side });
    const key = (await (await send(desk)).text()).match(/\/first-play#([\w-]{32})/u)[1];
    const { token, src } = await (await send('/first-play', { action: 'start', token: key })).json();
    const report = extra => send('/first-play', { action: 'send', token, ...input, ...extra });
    for (const invalid of [{ reaction: 'win' }, { observation: ' ' }, { observation: 'x'.repeat(321) },
      { exit: 'bad' }, { muted: 'unknown' }, { move: '[]' }, { move: '{"action":"A","result":"B","ms":12,"muted":true}' }]) {
      assert.equal((await report(invalid)).status, 400);
    }
    assert.equal((await report({ revision: before.candidate_id, verdict: 'baseline' })).status, 200);
    assert.equal((await report()).status, 410);
    assert.equal((await send(src)).status, 404);
    return store.comparisons.firstPlays.list(project, id)[0];
  };
  const marker = await respond('marker', { reaction: 'guessed', observation: 'I guessed <train>.\nStill unsure.',
    exit: 'skipped', muted: 'false', move: JSON.stringify({ action: 'Go', result: 'Arrived', ms: 97, muted: false }) });
  const sound = await respond('sound', { reaction: 'stuck', observation: 'I stayed on the platform.' });
  assert.equal(marker.cue, 'Marker');
  assert.equal(marker.move, 'Go → Arrived · <0.1 s');
  assert.equal(sound.cue, 'Sound');
  assert.equal(sound.move, null);
  assert.equal(sound.exit, 'No scene exit reported');
  assert.deepEqual(store.comparisons.get(project, id), before);
  assert.match(await (await send(desk)).text(), /I guessed &lt;train&gt;\. Still unsure/u);
  const request = { requestId: randomUUID(), scopeId, question: 'Which hint should I try next?' };
  const selected = { ...request, firstPlayId: marker.id };
  assert.equal((await send(path + '/return-team', selected)).status, 409);
  const impressions = path + '/impressions';
  const fields = { intent: 'keep', left: marker.id, right: sound.id, id: randomUUID(), reflection: 'Compare both exits with fresh players.' };
  assert.equal((await send(impressions, { ...fields, left: sound.id })).status, 409);
  const kept = await post(impressions, fields);
  const combined = await (await send(kept)).text();
  assert.match(combined, /I guessed &lt;train&gt;\. Still unsure/u);
  assert.match(combined, /One or both exits went unreported/u);
  assert.match(combined, /Record your own playtest verdict/u);
  const ask = { intent: 'ask', scopeId, requestId: randomUUID(), review: fields.id };
  assert.equal((await send(impressions, ask)).status, 409);
  assert.deepEqual(store.comparisons.get(project, id), before);
  await post(path, cueReview);
  const other = await create();
  await post(other, cueReview);
  assert.equal((await send(other + '/impressions', fields)).status, 409);
  assert.equal((await send(other + '/impressions', ask)).status, 409);
  assert.equal((await send(other + '?response=' + marker.id)).status, 409);
  assert.equal((await send(other + '/return-team', selected)).status, 409);
  const brief = url => JSON.parse(store.missions.details(project, url.split('/').at(-1)).tasks[0].input).specialistWork.canvasSource;
  const answer = await post(path + '/return-team', selected);
  assert.equal(await post(path + '/return-team', selected), answer);
  assert.equal((await send(path + '/return-team', { ...selected, firstPlayId: sound.id })).status, 409);
  const source = brief(answer);
  assert.match(source.body, /One guest on Marker · Skip/u);
  assert.ok(source.body.includes(marker.observation) && !source.body.includes(sound.observation));
  assert.match(source.playerCheck, /successful move can still be a guess/u);
  const separate = brief(await post(path + '/return-team', { ...request, requestId: randomUUID() }));
  assert.ok(!separate.body.includes(marker.observation) && !separate.body.includes(sound.observation));
  assert.equal(separate.firstPlayId, undefined);
  const previous = store.comparisons.get(project, id);
  const later = await respond('marker', { reaction: 'clear', observation: 'Keep the later response separate.', exit: 'ended', muted: 'false' });
  assert.equal((await send(impressions, { ...fields, left: later.id })).status, 409);
  const review = await post(impressions, ask);
  const evidence = brief(review);
  assert.ok(evidence.body.includes(marker.observation) && evidence.body.includes(sound.observation));
  assert.ok(!evidence.body.includes(later.observation));
  assert.match(evidence.body, /Reported move · Go → Arrived/u);
  assert.equal(await post(impressions, ask), review);
  assert.deepEqual(store.comparisons.get(project, id), previous);
  assert.equal(store.comparisons.impressions.history(project, id).length, 1);
  assert.equal((await send(kept.replace(path, other))).status, 409);
  const plan = { intent: 'retest', id: randomUUID(), review: fields.id,
    question: 'What did you expect that action to do?', playback: 'skip' };
  const trial = await post(impressions, plan);
  assert.equal(await post(impressions, plan), trial);
  assert.equal((await send(other + '/impressions', plan)).status, 409);
  assert.equal((await send(impressions, { ...plan, question: 'What do you think just happened?' })).status, 400);
  assert.equal((await send(impressions, { ...plan, playback: 'silent' })).status, 400);
  const invite = { intent: 'invite', retest: plan.id, slot: 'left' };
  assert.equal((await send(other + '/impressions', invite)).status, 409);
  const nextKey = async slot => {
    assert.equal(await post(trial, { ...invite, slot }), trial);
    const html = await (await send(trial)).text();
    return html.match(/\/first-play#([\w-]{32})/u)[1];
  };
  const guest = async (token, action, rest) => send('/first-play', { token, action, ...rest });
  const abandoned = await (await guest(await nextKey('left'), 'start')).json();
  assert.equal((await guest(abandoned.token, 'leave')).status, 200);
  assert.equal(store.comparisons.impressions.retests.read(project, id, plan.id).left, undefined);
  const key = await nextKey('left');
  assert.equal((await send(trial, invite)).status, 409);
  const start = await (await guest(key, 'start')).json();
  assert.deepEqual(Object.keys(start).sort(), ['event', 'instruction', 'muted', 'question', 'src', 'token']);
  assert.equal(start.question, plan.question);
  assert.match(start.instruction, /skip the scene/u);
  assert.equal((await guest(start.token, 'send', { reaction: 'guessed', observation: 'I tried the bell.',
    exit: 'skipped', muted: 'false', slot: 'right', retest: randomUUID(), question: 'Replace' })).status, 200);
  assert.equal((await send(trial, invite)).status, 409);
  const count = () => store.comparisons.firstPlays.list(project, id).length;
  const beforeConflict = count();
  const wrongTicket = { id: plan.id, side: 'left' };
  const input = { reaction: 'clear', observation: 'Overwrite', exit: 'ended', muted: 'false' };
  assert.throws(() => store.comparisons.firstPlays.save(project, id, before.baseline_id, input, wrongTicket), /ended/u);
  assert.throws(() => store.comparisons.firstPlays.save(project, id, before.candidate_id, input, wrongTicket), /ended/u);
  assert.equal(count(), beforeConflict);
  const second = await (await guest(await nextKey('right'), 'start')).json();
  assert.equal(second.question, start.question);
  assert.equal((await guest(second.token, 'send', { ...input, observation: 'I looked for a ramp.' })).status, 200);
  const report = await (await send(trial)).text();
  assert.match(report, /Playback differed from the plan/u);
  assert.match(report, /One player skipped and one watched to the end/u);
  const current = store.comparisons.impressions.retests.read(project, id, plan.id);
  const resultFields = { ...fields, retest: plan.id, id: randomUUID(), left: current.left, right: current.right,
    reflection: 'Test skip on both before drawing a conclusion.' };
  assert.equal((await send(impressions, { ...resultFields, right: sound.id })).status, 409);
  const result = await post(impressions, resultFields);
  assert.equal(await post(impressions, resultFields), result);
  assert.equal((await send(impressions, { ...resultFields, id: randomUUID() })).status, 409);
  assert.equal((await send(trial)).headers.get('location'), result);
  assert.equal(store.comparisons.impressions.review(project, id, resultFields.id).a.question, plan.question);
  assert.equal(store.comparisons.impressions.review(project, id, fields.id).a.id, marker.id);
  const nextReview = brief(await post(impressions, { ...ask, requestId: randomUUID(), review: resultFields.id }));
  assert.ok(nextReview.body.includes(plan.question) && nextReview.body.includes('Requested playback · Skip the scene'));
  assert.ok(nextReview.body.includes('Both games need to report') && nextReview.body.includes('I looked for a ramp.'));
  assert.ok(!nextReview.body.includes(marker.observation) && !nextReview.body.includes(sound.observation));
  assert.deepEqual(evidence.impressionEdits.map(item => item.key), ['A_move', 'B_move']);
  const move = { intent: 'change', review: fields.id, change: 'A_move' };
  assert.equal((await send(other + '/impressions', move)).status, 409);
  assert.equal((await send(impressions, { ...move, change: 'A_later' })).status, 409);
  const buildCount = (await readdir(builds)).length;
  const concurrent = await Promise.all([send(impressions, move), send(impressions, move)]);
  const moved = concurrent.find(r => r.status === 303)?.headers.get('location');
  assert.ok(moved);
  for (const result of concurrent) {
    if (result.status === 303) assert.equal(result.headers.get('location'), moved);
    else assert.equal(result.status, 409);
    await result.text();
  }
  assert.equal(await post(impressions, move), moved);
  assert.equal((await readdir(builds)).length, buildCount + 1);
  const movedId = moved.split('/').at(-1);
  const compared = store.comparisons.get(project, movedId);
  assert.equal(compared.verdict, null);
  assert.equal(compared.baseline_id, before.baseline_id);
  const buildA = get(compared.baseline_id), buildB = get(compared.candidate_id);
  assert.equal(buildB.cinematic.pair, undefined);
  assert.equal(buildA.cinematic.pair.id, id);
  const changedFiles = buildB.files.filter(file => buildA.files.find(old => old.path === file.path)?.sha256 !== file.sha256);
  assert.deepEqual(changedFiles.map(file => file.path), ['gb-cinematics/player.js']);
  const hint = build => build.cinematic.cues.find(item => item.event === 'move-1').returnCue;
  assert.equal(hint(buildA).anchor, 'top-left');
  assert.deepEqual(hint(buildB), { ...hint(buildA), anchor: 'bottom-left' });
  assert.equal(store.comparisons.cuePair(project, movedId), undefined);
  const changedPage = await (await send(moved)).text();
  assert.ok(changedPage.includes(kept + '#try-change') && !changedPage.includes(fields.reflection));
  assert.equal(store.comparisons.edits.history(fields.id).length, 1);
  const singleReview = brief(await post(path + '/return-team', { ...selected, requestId: randomUUID(), firstPlayId: current.left }));
  assert.ok(singleReview.body.includes(plan.question) && !singleReview.body.includes('I looked for a ramp.'));
  if (localModel) {
    const details = () => store.missions.details(project, review.split('/').at(-1));
    await post(review + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
    for (let i = 0; i < 6; i++) { await worker.tick(); await runner.stop(); }
    const { complete, tasks } = details();
    assert.ok(complete, JSON.stringify(tasks.map(task => [task.run_state, task.last_error])));
    assert.equal(tasks.length, 3);
    t.diagnostic(tasks.map(task => task.answer).join('\n'));
  }
  if (chrome) {
    const { page } = await open(cut, true);
    await page.goto(new URL(kept, page.url()).href);
    const text = await page.locator('.impressions').innerText();
    assert.ok(text.includes(marker.observation) && text.includes(sound.observation));
    assert.ok(text.includes(marker.move) && !text.includes(later.observation));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const planner = page.locator('.retest-plan');
    if (localModel) {
      assert.match(text, /Gameplay Designer.*Playability Specialist/su);
      const { tasks } = store.missions.details(project, review.split('/').at(-1));
      assert.ok(tasks[1].answer.includes(await planner.locator('[name=question]').inputValue()));
      assert.equal(await planner.locator('[name=playback]').inputValue(), tasks.at(-1).retest_playback);
      assert.ok(['A_move', 'B_move', 'hold'].includes(tasks[1].impression_edit));
    }
    await planner.locator('summary').tap();
    await planner.locator('[name=playback]').selectOption('skip');
    const prompt = await planner.locator('[name=question]').inputValue();
    assert.equal(await planner.locator('.retest-choice span').first().innerText(), prompt);
    assert.match(await planner.locator('.retest-choice span').last().innerText(), /Skip the scene/u);
    assert.ok(await planner.locator('.retest-choice').evaluateAll(fields => fields.every(f => f.scrollWidth <= f.clientWidth)));
    await planner.getByRole('button', { name: 'Prepare retest' }).tap();
    await page.getByRole('button', { name: 'Create link for A' }).tap();
    await page.getByRole('button', { name: 'Create link for B' }).tap();
    await page.locator('[data-slot=right] [data-link]').waitFor();
    const addresses = await page.locator('[data-link]').evaluateAll(list => list.map(el => el.value));
    const notes = ['I expected the lamp to guide me to the pier.', 'I thought the chime meant I was already there.'];
    for (const i of [0, 1]) {
      const address = addresses[i];
      const player = await page.context().browser().newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
      player.setDefaultTimeout(8000);
      await player.goto(address);
      await player.locator('[data-start]').tap();
      await player.getByText(/skip the scene/u).waitFor();
      assert.equal(await player.locator('[data-question]').isVisible(), false);
      if (process.env.GAMEBRAIN_TEST_FFMPEG) {
        const frame = player.frameLocator('iframe');
        await frame.locator('#action').tap();
        await ready(frame);
        await frame.locator('#gb-skip').tap();
        await frame.getByText(i ? 'Pier lights ring' : 'Go to <pier>', { exact: true }).waitFor();
        await frame.locator('#action').tap();
      }
      await player.locator('[data-finish]').tap();
      assert.equal(await player.locator('[data-question]').innerText(), prompt);
      assert.ok(!(await player.content()).includes(fields.reflection));
      if (process.env.GAMEBRAIN_TEST_FFMPEG) {
        await player.locator('[data-include]').waitFor();
        if (i) await player.locator('[data-include]').check();
      }
      await player.getByLabel(i ? 'I guessed' : 'I knew what to do').check();
      await player.locator('textarea').fill(notes[i]);
      await player.getByRole('button', { name: 'Share response' }).tap();
      await player.getByText(/Response shared/u).waitFor();
      await player.close();
      const [shared] = store.comparisons.firstPlays.list(project, id);
      assert.equal(shared.question, prompt);
      if (process.env.GAMEBRAIN_TEST_FFMPEG) {
        assert.match(shared.exit, /Skip/u);
        assert.equal(Boolean(shared.move), Boolean(i));
      }
    }
    await page.locator('.retest-result').waitFor({ timeout: 12500 });
    if (process.env.GAMEBRAIN_TEST_FFMPEG) {
      assert.match(await page.locator('.retest-result').innerText(), /Reported settings match the plan/u);
      assert.match(await page.locator('.retest-result').innerText(), /Try full playback separately/u);
    }
    assert.deepEqual(await page.locator('blockquote').allInnerTexts(), notes.map(note => '“' + note + '”'));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.locator('[name=reflection]').fill('Check whether the chime sounds like a finish signal.');
    await page.getByRole('button', { name: 'Save pair and observation' }).tap();
    await page.locator('.impression-follow').waitFor();
    await page.goto(new URL(kept, page.url()).href);
    const changePanel = page.locator('#try-change');
    assert.equal(await changePanel.locator('a').first().getAttribute('href'), moved);
    await changePanel.locator('[value=B_move]').check();
    await changePanel.getByRole('button', { name: 'Create private comparison' }).tap();
    await page.getByRole('heading', { name: 'Check the hint position' }).waitFor();
    const soundTest = store.comparisons.get(project, new URL(page.url()).pathname.split('/').at(-1));
    assert.equal(soundTest.baseline_id, before.candidate_id);
    assert.deepEqual(hint(get(soundTest.candidate_id)), { ...hint(get(before.candidate_id)), anchor: 'top-center' });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    if (process.env.GAMEBRAIN_TEST_FFMPEG) {
      const testPlacement = async (text, positions) => {
        for (const [i, position] of positions.entries()) {
          // The comparison page and each phone player can scroll independently.
          // Settle both viewports before the touch and verify exactly one move.
          const player = page.locator('iframe.web-player').nth(i);
          await player.scrollIntoViewIfNeeded();
          const frame = player.contentFrame();
          const action = frame.locator('#action');
          await action.scrollIntoViewIfNeeded();
          await action.tap();
          await frame.locator('#moves').filter({ hasText: /^1$/u }).waitFor({ state: 'attached' });
          await ready(frame);
          await frame.locator('#gb-skip').tap();
          await frame.getByText(text, { exact: true }).waitFor();
          assert.equal(await frame.locator('#gb-return-cue').evaluate(node => node.style.alignItems), position);
        }
      };
      await testPlacement('Pier lights ring', ['flex-end', 'flex-start']);
      await page.goto(new URL(moved, page.url()).href);
      await testPlacement('Go to <pier>', ['flex-start', 'flex-end']);
      const player = await page.locator('iframe.web-player').last().elementHandle();
      const decision = page.locator('#comparison-verdict');
      await decision.locator('[name=observations]').fill('Keep the marker near the destination.');
      await decision.locator('[name=verdict]').selectOption('baseline');
      await decision.getByRole('button', { name: 'Record verdict' }).tap();
      await decision.locator('[data-recorded]').waitFor();
      assert.equal(await player.evaluate(node => node.isConnected), true);
      assert.equal(store.comparisons.get(project, movedId).verdict, 'baseline');
    }
  }
  assert.deepEqual(store.comparisons.get(project, id), previous);
});

test('a recut tracks exactly one changed video or caption track, regardless of packaging order', () => {
  const first = { event: 'move-1', sha256: 'video', scene: { durationSeconds: 5, captions: { sha256: 'words' } } };
  const last = { event: 'won', sha256: 'ending' };
  const original = { revisionId: 'one', kind: 'guided', fingerprint: 'saved', cues: [first, last] };
  const revised = { ...first, scene: { ...first.scene, captions: { sha256: 'translation' } } };
  const compare = (...cues) => revisedScene(original, { ...original, cues });
  assert.deepEqual(compare(last, revised), { event: 'move-1', picture: false, captions: true, before: 5, after: 5 });
  assert.equal(compare(last, { ...first, file: 'clip-2.mp4', versionId: 'same' }), undefined);
  assert.equal(compare({ ...last, sha256: 'different' }, revised), undefined);
  assert.equal(compare(revised), undefined);
  assert.equal(compare({ ...last, event: 'lost' }, revised), undefined);
  assert.equal(compare({ ...last, returnCue: { kind: 'sound' } }, revised), undefined);
  assert.equal(revisedScene(original, { ...original, revisionId: 'other', cues: [last, revised] }), undefined);
});

test('a revised scene can repeat only its own reviewed cues with fresh evidence and the earlier verdict intact', async t => {
  const { store, project, other, game, route, bad, base, get, post, send, scopeId, builds } = await studio(t);
  const { save, fields } = await game();
  const original = await save();
  const initial = cueFields(get(original));
  const path = await post(route(original) + '/returns', initial);
  const prior = store.comparisons.get(project, initial.id);
  const revise = async (id, label, extra) => (await post(route(id), { ...fields, label, clip0: bad, ...extra })).split('=').at(-1);
  assert.equal(get(await revise(prior.baseline_id, 'Before verdict')).cinematic.recut, undefined);
  await post(path, cueReview);
  const earlier = store.comparisons.get(project, initial.id);
  const ask = () => ({ scopeId, question: 'Where did the hint help?', requestId: randomUUID() });
  const firstReview = await post(path + '/return-team', ask());
  const source = await revise(original, 'Original with revised video');
  assert.equal(get(source).cinematic.recut.id, earlier.id);
  const cleared = await revise(earlier.candidate_id, 'Cleared', { clearCues: 'yes' });
  assert.equal(get(cleared).cinematic.recut, undefined);
  const changed = await revise(earlier.candidate_id, 'Shorter crossing');
  const build = get(changed);
  assert.equal(build.cinematic.recut.id, initial.id);
  assert.match(await (await send(base + '/canvas?revision=' + changed)).text(), /Repeat the earlier test/u);
  const setup = route(changed) + '/returns';
  assert.match(await (await send(setup)).text(), /Prefer the sound and caption/u);
  const request = { id: randomUUID(), retestOf: initial.id, fingerprint: webBuildFingerprint(build), name: 'Shorter crossing' };
  for (const change of [{ retestOf: randomUUID() }, { fingerprint: 'old' }, { event: 'move-2' }, { caption: 'forged' }]) {
    assert.equal((await send(setup, { ...request, ...change })).status, 409);
  }
  assert.equal((await send(setup.replace(project, other), request)).status, 404);
  assert.equal((await send(route(cleared) + '/returns', { ...request, fingerprint: webBuildFingerprint(get(cleared)) })).status, 409);
  store.library.unpin(project, bad);
  const replay = await post(setup, request);
  assert.equal(await post(setup, request), replay);
  const fresh = store.comparisons.get(project, request.id);
  assert.equal(fresh.observations, null);
  assert.equal(fresh.verdict, null);
  const html = await (await send(replay)).text();
  assert.ok(html.includes(firstReview) && html.includes(cueReview.markerSkip));
  assert.equal((await send(replay + '/return-team', ask())).status, 409);
  for (const field of ['baseline_id', 'candidate_id']) {
    const variant = get(fresh[field]);
    assert.equal(variant.cinematic.recut, undefined);
    assert.equal(variant.cinematic.pair.recut.id, initial.id);
    assert.equal(variant.cinematic.cues[0].versionId, bad);
    assert.deepEqual(variant.cinematic.cues[0].returnCue, get(earlier[field]).cinematic.cues[0].returnCue);
    const script = await readFile(join(builds, variant.id, 'gb-cinematics/player.js'), 'utf8');
    for (const secret of [initial.id, request.id, firstReview, cueReview.markerSkip]) assert.ok(!script.includes(secret));
  }
  await post(replay, { ...cueReview, markerSkip: 'The new cut made the cue too late.', verdict: 'baseline' });
  const task = await post(replay + '/return-team', ask());
  const details = store.missions.details(project, task.split('/').at(-1));
  const brief = JSON.parse(details.tasks[0].input).specialistWork.canvasSource;
  assert.equal(brief.canvasReference.revisionId, fresh.baseline_id);
  assert.match(brief.body, /Earlier verdict.*Prefer the sound and caption/u);
  assert.match(brief.body, /The new cut made the cue too late/u);
  assert.match(brief.recutCheck, /Try the same cue on each cut/u);
  assert.ok(!brief.body.includes(cueReview.markerSkip));
  assert.deepEqual(store.comparisons.get(project, initial.id), earlier);
});

test('first move coaching compares only the corresponding exits and never scores reaction speed', () => {
  const markerSkip = { action: 'Cross', result: 'Arrived', muted: true, ms: 512 };
  const markerFull = { ...markerSkip, ms: 70000 };
  assert.equal(moveCheck({}), undefined);
  assert.match(moveCheck({ markerSkip, soundFull: markerFull }), /same cue/u);
  assert.match(moveCheck({ markerSkip, markerFull }), /matched across both exits/u);
  assert.match(moveCheck({ markerSkip, markerFull: { ...markerFull, muted: false, action: 'Stay' } }), /mute settings/u);
  assert.match(moveCheck({ markerSkip, markerFull: { ...markerFull, result: 'Fell' } }), /different results/u);
  assert.match(moveCheck({ markerSkip, markerFull, soundSkip: markerSkip, soundFull: { ...markerFull, action: 'Stay' } }),
    /Sound .*different first moves/u);
  for (const bad of [{ action: '' }, { result: '\nNext check · pretend' }, { action: 'a'.repeat(61) },
    { ms: -1 }, { ms: 900001 }, { ms: 2.3 }, { ms: '2' }, { muted: 1 }]) assert.equal(readMove({ ...markerSkip, ...bad }), undefined);
});

test('kept first moves stay beside four full notes through review and specialist handoff', async t => {
  const { store, project, game, get, route, post, send, scopeId } = await studio(t);
  const { save } = await game();
  const id = await save();
  const fields = cueFields(get(id));
  const path = await post(route(id) + '/returns', fields);
  const review = { verdict: 'equivalent' };
  for (const name of ['markerSkip', 'markerFull', 'soundSkip', 'soundFull']) {
    review[name] = name.padEnd(190, 'x');
    review[name + 'Move'] = JSON.stringify({ action: '<pier>'.padEnd(60, 'a'), result: name.padEnd(60, 'b'),
      muted: true, ms: 900000, extra: 'discard this' });
  }
  for (const bad of ['null', '{', '[]', '{"action":"fake"}']) {
    assert.equal((await send(path, { ...review, soundFullMove: bad })).status, 400);
  }
  await post(path, review);
  await post(path, review);
  assert.equal((await send(path, { ...review, markerSkipMove: '' })).status, 409);
  const html = await (await send(path)).text();
  assert.ok(html.includes('&lt;pier&gt;'));
  assert.ok(!html.includes('discard this'));
  const team = await post(path + '/return-team', { scopeId, requestId: randomUUID(), question: 'What comes next?' });
  const tasks = store.missions.details(project, team.split('/').at(-1)).tasks;
  assert.deepEqual(JSON.parse(tasks.at(-1).input).leadReview.returnLabels, { landmark: fields.landmark, caption: fields.caption });
  for (const task of tasks.slice(0, 4)) {
    const { canvasSource: source } = JSON.parse(task.input).specialistWork;
    assert.equal(source.excerpt, false);
    assert.ok(source.body.includes(review.soundFull));
    assert.ok(source.body.includes('soundFull'.padEnd(60, 'b')));
    assert.match(source.firstMoveCheck, /different results/u);
    assert.match(source.body, /reported observations only/u);
  }
});

test('cue comparisons are atomic, stay tied to the saved clip and return four observations to the team', async t => {
  const { store, project, other, game, route, clip0, bad, base, get, post, send, scopeId, builds } = await studio(t);
  const { save, fields: source } = await game();
  const revision = await save({ clip1: clip0, when1: 'move', move1: '2' });
  const original = get(revision);
  const path = route(revision) + '/returns';
  const fields = cueFields(original);
  store.library.unpin(project, clip0);
  assert.equal((await send(path.replace(project, other))).status, 404);
  assert.equal((await send(path)).status, 200);
  for (const invalid of [{ anchor: 'body' }, { sound: 'none' }, { caption: '' }, { event: 'move-3' },
    { fingerprint: 'wrong' }, { fromMission: randomUUID() }, { fromTask: randomUUID() },
    { fromMission: randomUUID(), fromTask: randomUUID() }]) {
    assert.ok([400, 404, 409].includes((await send(path, { ...fields, ...invalid })).status));
  }
  const location = await post(path, fields);
  assert.equal(location, base + '/comparisons/' + fields.id);
  assert.equal(await post(path, fields), location);
  assert.equal((await send(path, { ...fields, sound: 'wave' })).status, 409);
  const pair = store.comparisons.get(project, fields.id);
  const left = get(pair.baseline_id), right = get(pair.candidate_id);
  assert.equal(store.comparisonRevisions(project).length, 4);
  assert.deepEqual(get(revision), original);
  const copies = build => build.files.filter(file => file.path !== 'gb-cinematics/player.js');
  assert.deepEqual(copies(left), copies(original));
  assert.deepEqual(copies(right), copies(original));
  assert.equal(left.cinematic.cues[0].returnCue.kind, 'landmark');
  assert.equal(right.cinematic.cues[0].returnCue.kind, 'sound');
  assert.deepEqual(right.cinematic.cues[1], original.cinematic.cues[1]);
  for (const build of [left, right]) {
    const player = await readFile(join(builds, build.id, 'gb-cinematics/player.js'), 'utf8');
    for (const secret of [clip0, fields.id, fields.name, revision, fields.fingerprint]) assert.ok(!player.includes(secret));
  }
  const ask = { scopeId, question: 'Help with this playtest.', requestId: randomUUID() };
  assert.equal((await send(location + '/return-team', ask)).status, 409);
  assert.equal((await send(location, { ...cueReview, soundFull: '', observations: 'Ignore the missing check' })).status, 400);
  await post(location, cueReview);
  assert.equal((await send(location, { ...cueReview, markerSkip: 'Overwrite' })).status, 409);
  const discussion = await post(location + '/return-team', { ...ask, transition: 'wrong', revisionId: 'wrong', observations: 'forged' });
  assert.equal(await post(location + '/return-team', ask), discussion);
  assert.ok((await (await send(location)).text()).includes(`href="${discussion}">Latest team review · draft`));
  const canvas = await (await send(base + '/canvas?revision=' + pair.candidate_id)).text();
  assert.ok(canvas.includes(`href="${location}">Replay cue comparison`));
  const mission = store.missions.details(project, discussion.split('/').at(-1));
  assert.equal(mission.state, 'draft');
  assert.ok((await (await send(discussion)).text()).includes(location));
  for (const task of mission.tasks.slice(0, 4)) {
    const source = JSON.parse(task.input).specialistWork.canvasSource;
    assert.equal(source.transition, 'move-1');
    assert.equal(source.canvasReference.revisionId, pair.candidate_id);
    assert.equal(source.returnComparisonId, fields.id);
    for (const note of [cueReview.soundFull, cueReview.soundSkip, cueReview.markerSkip, cueReview.markerFull]) {
      assert.ok(source.body.includes(note));
    }
    assert.doesNotMatch(source.body, /forged|private-footage/u);
  }
  const revised = { ...cueFields(left, 'move-2'), name: 'Second move' };
  await post(route(pair.baseline_id) + '/returns', revised);
  const next = get(store.comparisons.get(project, revised.id).candidate_id);
  assert.deepEqual(next.cinematic.cues.map(c => c.returnCue.kind), ['landmark', 'sound']);
  const edit = route(pair.baseline_id);
  assert.ok((await (await send(edit)).text()).includes('name="clearCues"'));
  const recut = async overrides => get((await post(edit, { ...source, clip0: bad, ...overrides })).split('=').at(-1));
  const kept = await recut({ label: 'New clip' });
  assert.deepEqual(kept.cinematic.cues[0].returnCue, left.cinematic.cues[0].returnCue);
  assert.equal(kept.cinematic.pair, undefined);
  const cleared = await recut({ label: 'No marker', clearCues: 'yes' });
  assert.equal(cleared.cinematic.cues[0].returnCue, undefined);
  assert.deepEqual(get(pair.baseline_id), left);
});

test('a name collision in the second variant rolls back both revisions and both packages', async t => {
  const { store, project, game, route, send, builds, get } = await studio(t);
  const { save } = await game();
  const revision = await save({ label: 'Existing · Sound' });
  const fields = { ...cueFields(get(revision)), name: 'Existing' };
  const before = await readdir(builds);
  assert.equal((await send(route(revision) + '/returns', fields)).status, 409);
  assert.deepEqual(await readdir(builds), before);
  assert.equal(store.comparisonRevisions(project).length, 2);
  assert.equal(store.comparisons.list(project).rows.length, 0);
});

const model = process.env.GAMEBRAIN_TEST_GUIDE_OPENBOT;
test('local OpenBot crew plans two ways to return to play', { skip: !model, timeout: 600_000 }, async t => {
  const { game, route, store, project, scopeId, post, send, get, runner, worker } = await studio(t, !live.skip, model);
  const { save } = await game(story, { storyEdit: { storyVersion } });
  const id = await save({ when0: 'advance-1' });
  const path = await post(route(id), { scopeId, intent: 'team', requestId: randomUUID(), transition: 'advance-1',
    question: 'After the ferry arrives, I want players to find the pier. Teach me how to cue the next action after watching or skipping.' });
  const details = () => store.missions.details(project, path.split('/').at(-1));
  assert.equal(await worker.tick(), false);
  await post(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
  for (let i = 0; i < 10; i++) { await worker.tick(); await runner.stop(); }
  const { complete, tasks } = details();
  assert.ok(complete, JSON.stringify(tasks.map(task => [task.run_state, task.last_error])));
  const { options } = JSON.parse(tasks.at(-1).lead_proposal);
  assert.deepEqual(options.map(option => option.tasks.map(task => task.action)), [['plan'], ['plan']]);
  assert.deepEqual(options.map(option => option.tasks[0].roleId), ['editor', 'sound-effects-designer']);
  t.diagnostic(tasks.map(task => task.specialist + ' · ' + (task.answer ?? '').slice(0, 290)).join('\n'));
  t.diagnostic(options.map(option => option.goal).join('\n'));
  const origin = { fromMission: path.split('/').at(-1), fromTask: tasks.at(-1).id };
  const start = route(id) + '/returns';
  const query = new URLSearchParams(origin);
  assert.ok((await (await send(path)).text()).includes(start + '?fromMission=' + origin.fromMission));
  const setup = await (await send(start + '?' + query)).text();
  assert.ok(setup.includes('Read the team’s proposals'));
  assert.ok(setup.includes('These are their suggested settings.'));
  assert.ok(setup.includes(`<option value="${options[1].returnCue.sound}" selected>`));
  assert.equal((await send(start, { ...origin, ...cueFields(get(id), 'lost') })).status, 409);
  const comparison = await post(start, { ...origin, ...cueFields(get(id), 'advance-1') });
  await post(comparison, cueReview);
  assert.ok((await (await send(comparison)).text()).includes(path));
  const next = await post(comparison + '/return-team', { scopeId, requestId: randomUUID(),
    question: 'Which reported cue worked after a skip? What should we change in the next pass?' });
  const followup = () => store.missions.details(project, next.split('/').at(-1));
  assert.equal(followup().state, 'draft');
  assert.equal(await worker.tick(), false);
  await post(next + '/authorize', { mode: 'mission', reviewed: followup().reviewKey });
  for (let i = 0; i < 10; i++) { await worker.tick(); await runner.stop(); }
  const result = followup();
  assert.ok(result.complete, JSON.stringify(result.tasks.map(task => [task.run_state, task.last_error])));
  assert.deepEqual(result.tasks.map(task => task.specialist), tasks.map(task => task.specialist));
  assert.ok(JSON.parse(result.tasks.at(-1).lead_proposal).options.every(option => option.tasks[0].action === 'plan'));
  t.diagnostic(result.tasks.map(task => task.specialist + ' · ' + (task.answer ?? '').slice(0, 230)).join('\n'));
});

async function ready(frame) {
  const video = frame.locator('#gb-cinematic video');
  await video.waitFor();
  await video.evaluate(node => node.readyState >= 2 || new Promise((resolve, reject) => {
    node.onloadeddata = () => resolve(true);
    node.addEventListener('error', () => reject(new Error(node.error.message)));
  }));
  return video;
}

test('switching playable cues on a phone preserves notes, measures real audio and keeps muted captions', live, async t => {
  const { game, open, store, project } = await studio(t, true);
  const { save } = await game();
  const { page } = await open(await save(), true);
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.addInitScript(() => {
    window.moveReports = [];
    addEventListener('message', ({ data }) => {
      if (data?.type === 'gamebrain:first-move') window.moveReports.push(data.action);
    });
  });
  // Sample a second branch off the real Web Audio output. No fake player,
  // host volume change, microphone access or exposure of the game to Studio.
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target, ...rest) {
      if (target === this.context.destination) {
        window.meter = this.context.createAnalyser();
        connect.call(this, window.meter);
      }
      return connect.call(this, target, ...rest);
    };
    window.signal = () => {
      if (!window.meter) return 0;
      const data = new Float32Array(window.meter.fftSize);
      window.meter.getFloatTimeDomainData(data);
      return data.reduce((peak, level) => Math.max(peak, Math.abs(level)), 0);
    };
  });
  const link = page.getByRole('link', { name: /Compare gameplay cues/u });
  await page.goto(new URL(await link.getAttribute('href'), page.url()).href);
  await page.fill('[name=name]', 'Harbor signs');
  await page.fill('[name=landmark]', 'Light <pier>');
  await page.check('[name=anchor][value=top-left]');
  await page.selectOption('[name=sound]', 'chime');
  await page.getByRole('button', { name: 'Listen' }).tap();
  await page.waitForFunction(() => window.signal() > .01);
  await page.fill('[name=caption]', 'Pier lights ring');
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  assert.ok(await fits());
  await page.getByText('Create playable comparison').tap();
  await page.waitForURL('**/comparisons/*');
  const frame = page.frameLocator('[data-cue-game] iframe');
  const action = frame.locator('#action');
  const hint = frame.locator('#gb-return-cue');
  const restart = page.locator('[data-restart-cue]');
  async function exit(kind, skip, muted) {
    await action.tap();
    const video = await ready(frame);
    if (muted) await frame.locator('#gb-mute').tap();
    if (skip) await frame.locator('#gb-skip').tap();
    await video.waitFor({ state: 'detached', timeout: 15000 });
    await hint.waitFor();
    assert.equal(await hint.getAttribute('data-kind'), kind);
    assert.equal(await hint.getAttribute('data-exit'), skip ? 'skipped' : 'ended');
    assert.equal(await hint.innerText(), kind === 'landmark' ? 'Light <pier>' : 'Pier lights ring');
    assert.ok(await hint.evaluate(node => {
      const label = node.firstElementChild.getBoundingClientRect();
      return [...document.querySelectorAll('h1, button, output, p')].every(item => {
        const box = item.getBoundingClientRect();
        return !box.width || box.left >= label.right || box.right <= label.left || box.bottom <= label.top || box.top >= label.bottom;
      });
    }), 'a hint should leave the title, feedback and controls readable');
    assert.equal(await frame.locator('#moves').innerText(), '1');
    await page.waitForFunction(text => document.querySelector('[data-cue-status]').textContent.includes(text),
      skip ? ' · Skip.' : ' · Full playback');
    if (kind === 'sound' && !muted) {
      const player = page.frames().find(f => f.url().includes('/screen-assets/'));
      await player.waitForFunction(() => window.signal() > .01);
    } else assert.equal(await action.evaluate(() => window.signal()), 0);
    assert.ok(await fits());
    await action.tap();
    assert.equal(await hint.count(), 0);
    assert.equal(await frame.locator('#moves').innerText(), '2');
    const keep = page.locator('[data-keep-move]');
    await keep.waitFor();
    assert.match(await page.locator('[data-cue-status]').innerText(), /Raise → Move 2/u);
    if (kind === 'landmark' && skip) {
      await keep.tap();
      const move = page.locator('[name=markerSkipMove]');
      const first = await move.inputValue();
      assert.equal(JSON.parse(first).action, 'Raise');
      await page.getByRole('button', { name: 'Remove first move for Marker after Skip' }).tap();
      assert.equal(await move.inputValue(), '');
      await keep.tap();
      assert.equal(await move.inputValue(), first);
    }
  }
  await exit('landmark', true, false);
  assert.equal(await page.getAttribute('[data-cue-write]', 'href'), '#cue-markerSkip');
  await page.fill('[name=markerSkip]', cueReview.markerSkip);
  await restart.tap();
  await action.tap();
  await ready(frame);
  await frame.locator('#gb-skip').tap();
  await hint.waitFor();
  // A message from the host or a different attempt cannot supply the next step.
  const fake = { type: 'gamebrain:first-move', attempt: 1, event: 'move-1', action: 'fake', result: 'fake', ms: 1 };
  await page.evaluate(message => window.postMessage(message, '*'), fake);
  await hint.evaluate((_, message) => {
    parent.postMessage({ ...message, attempt: 2 }, '*');
    parent.postMessage({ ...message, event: 'move-2' }, '*');
    parent.postMessage({ ...message, ms: -1 }, '*');
  }, fake);
  await frame.locator('#reset').tap();
  await page.getByRole('button', { name: 'Replace first move' }).tap();
  assert.equal(JSON.parse(await page.inputValue('[name=markerSkipMove]')).action, 'Restart');
  await restart.tap();
  await exit('landmark', false, false);
  await page.fill('[name=markerFull]', cueReview.markerFull);
  await page.getByRole('button', { name: '2 · Sound' }).tap();
  const selected = page.locator('[data-variant="1"][aria-pressed=true]');
  await selected.hover();
  assert.ok(await selected.evaluate(el => getComputedStyle(el).color !== getComputedStyle(el).backgroundColor));
  await page.setViewportSize({ width: 320, height: 752 });
  await exit('sound', true, false);
  await page.fill('[name=soundSkip]', cueReview.soundSkip);
  await restart.tap();
  await exit('sound', false, true);
  await page.fill('[name=soundFull]', cueReview.soundFull);
  assert.equal(await page.inputValue('[name=markerSkip]'), cueReview.markerSkip);
  await page.selectOption('[name=verdict]', 'candidate');
  await page.getByText('Record verdict').tap();
  await page.getByText('Draft team review').waitFor();
  await page.reload();
  assert.ok((await page.locator('#comparison-verdict').innerText()).includes(cueReview.markerFull));
  assert.equal((await page.locator('#comparison-verdict').innerText()).match(/Game reported/g)?.length, 1);
  assert.match(await page.locator('#comparison-verdict').innerText(), /Restart → Back at start/u);
  // Reopening a verdict is for playback. The private viewer has no active
  // comparison to receive moves even though this package supports them.
  await action.tap();
  await ready(frame);
  await frame.locator('#gb-skip').tap();
  await hint.waitFor();
  await action.tap();
  assert.equal(await frame.locator('#moves').innerText(), '2');
  assert.deepEqual(await page.evaluate(() => window.moveReports), []);
  assert.equal(await page.locator('[data-keep-move]').isVisible(), false);
  await page.getByText('Draft team review').tap();
  await page.waitForURL('**/missions/*');
  const mission = store.missions.details(project, page.url().split('/').at(-1));
  assert.equal(mission.title, 'Review the return to play');
  assert.deepEqual(errors, []);
});

test('a phone-sized Canvas can preview, save and play two moves, with pause, mute, skip and restart', live, async t => {
  const { game, clip0, open, get, library, builds } = await studio(t, true);
  const { id } = await game();
  const { page } = await open(id, true);
  const link = page.getByRole('link', { name: 'Add cinematics' });
  await page.goto(new URL(await link.getAttribute('href'), page.url()).href);
  const firstTitle = page.locator('[name=clip0] option').nth(1);
  assert.match(await firstTitle.textContent(), /Hidden <name> · Personal cut/u);
  await page.selectOption('[name=clip0]', clip0);
  assert.equal(await page.locator('[data-credit-line]').innerText(), 'Private credit');
  assert.match(await firstTitle.textContent(), /Hidden <name> · Personal cut/u);
  await page.locator('video').evaluate(node => node.play());
  await page.locator('video').evaluate(node => node.pause());
  await page.getByText('Add event').click();
  await page.selectOption('[name=clip1]', clip0);
  await page.getByText('Add event').click();
  await page.getByText('Remove event').last().click();
  assert.equal(await page.locator('fieldset').count(), 2);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.fill('[name=label]', 'Watch the first two moves');
  await page.getByText('Save and play').click();
  await page.getByRole('link', { name: 'Edit cinematics' }).waitFor();
  const saved = get(new URL(page.url()).searchParams.get('revision'));
  assert.deepEqual(await readFile(join(builds, saved.id, 'gb-cinematics/clip-1.mp4')), await readFile(join(library, clip0)));
  // The phone page and its game can both scroll when the Canvas opens.
  // Bring the frame and the control into view before the first touch.
  const player = page.locator('iframe.web-player');
  await player.scrollIntoViewIfNeeded();
  const frame = player.contentFrame();
  const action = frame.locator('#action');
  await action.scrollIntoViewIfNeeded();
  await action.tap();
  const video = await ready(frame);
  await frame.locator('#gb-pause').tap();
  assert.equal(await video.evaluate(node => node.paused), true);
  await frame.locator('#gb-mute').tap();
  assert.equal(await video.evaluate(node => node.muted), true);
  await frame.locator('#gb-pause').tap();
  await frame.locator('#gb-skip').tap();
  await video.waitFor({ state: 'detached' });
  assert.equal(await frame.locator('#moves').innerText(), '1');
  await action.tap();
  await ready(frame);
  assert.equal(await video.evaluate(node => node.muted), true);
  await video.waitFor({ state: 'detached', timeout: 15000 });
  assert.equal(await frame.locator('#status').innerText(), 'Light 2');
  await action.tap();
  assert.equal(await frame.locator('dialog').count(), 0);
  await frame.locator('#reset').tap();
  await action.tap();
  await ready(frame);
  await page.keyboard.press('Escape');
  await video.waitFor({ state: 'detached' });
  assert.equal(await action.evaluate(node => node === document.activeElement), true);
  const discuss = page.getByRole('link', { name: /Ask the transition team/u });
  await page.goto(new URL(await discuss.getAttribute('href'), page.url()).href);
  await page.selectOption('[name=transition]', 'move-2');
  await page.getByText('Keep a clue in both proposals', { exact: true }).tap();
  await page.getByLabel('Words to keep').fill('Follow the bells');
  await page.getByLabel('Matching sound').selectOption('bell');
  await page.getByRole('button', { name: 'Draft team discussion' }).tap();
  await page.waitForURL('**/missions/*');
  await page.getByRole('heading', { name: 'Plan the return to play' }).first().waitFor();
  await page.getByText('Keep “Follow the bells” on both paths. Use Church bell for the sound version.', { exact: true }).waitFor();
});

test('the story choice and the terminal Three.js move each count once even when the move starts another clip', live, async t => {
  const { game, get, route, post, open, clip0 } = await studio(t, true);
  const examples = [
    [story, { storyEdit: { storyVersion } }, { when0: 'advance-1', when1: 'setback' }, 'advance-1',
      ['Follow 1', 'Wait 2'], /Wait 2 → Lost a chance/u],
    [await threeGame(threeStarters.rain.game), { modelTrial: { threeVersion } }, { when1: 'lost' }, 'move-1',
      ['#left', '#left'], / → Lost/u]
  ];
  for (const [html, extra, fields, event, actions, expected] of examples) {
    const { save } = await game(html, extra);
    const id = await save({ ...fields, label: event, clip1: clip0 });
    const path = await post(route(id) + '/returns', { ...cueFields(get(id), event), name: 'Compare ' + event });
    const { page } = await open(id);
    await page.goto(new URL(path, page.url()).href);
    // At 720px both the Studio page and the illustrated game scroll. Bring
    // the player in view before aiming inside its own viewport.
    const player = page.locator('[data-cue-game] iframe');
    await player.scrollIntoViewIfNeeded();
    const frame = player.contentFrame();
    for (const name of actions) {
      const button = name.startsWith('#') ? frame.locator(name) : frame.getByRole('button', { name });
      await button.scrollIntoViewIfNeeded();
      await button.click();
      await ready(frame);
      await frame.locator('#gb-skip').click();
    }
    await page.locator('[data-keep-move]').click();
    assert.match(await page.locator('[data-cue-status]').innerText(), expected);
    if (event === 'move-1') {
      await page.locator('[data-restart-cue]').click();
      await frame.locator('#left').click();
      await ready(frame);
      await frame.locator('#gb-skip').click();
      await frame.locator('#reset').click();
      await page.getByRole('button', { name: 'Replace first move' }).click();
      assert.match(await page.locator('[data-cue-status]').innerText(), /Restart → Back at start/u);
    }
    await page.close();
  }
});

test('decisions, setbacks and both endings ignore underlying shortcuts and return to the right action', live, async t => {
  const { game, clip0, open } = await studio(t, true);
  const { save } = await game(story, { storyEdit: { storyVersion } });
  const id = await save({ when0: 'advance-1', clip1: clip0, when1: 'setback', clip2: clip0, when2: 'lost', clip3: clip0, when3: 'won' });
  const { page, frame } = await open(id);
  await frame.locator('#sound').click();
  assert.equal(await frame.locator('#sound').getAttribute('aria-pressed'), 'true');
  async function choose(name, expected) {
    await frame.getByRole('button', { name }).click();
    await ready(frame);
    if (name === 'Follow 1') assert.equal(await frame.locator('#replay').isHidden(), true);
    for (const key of ['a', 'b', 'r']) await page.keyboard.press(key);
    await frame.locator('#gb-skip').click();
    assert.equal(await frame.locator('#moves').innerText(), String(expected));
  }
  await choose('Wait 1', 1);
  await choose('Wait 1', 2);
  assert.equal(await frame.locator('#turn').textContent(), 'Game over');
  assert.equal(await frame.locator('#reset').evaluate(node => node === document.activeElement), true);
  await page.keyboard.press('r');
  await choose('Follow 1', 1);
  assert.equal(await frame.locator('#replay').isVisible(), true);
  await frame.getByRole('button', { name: 'Follow 2' }).click();
  await choose('Follow 3', 3);
  assert.equal(await frame.locator('#turn').textContent(), 'Complete');
});

test('Sky Courier preserves race progress on watch, skip and error, honors endings and reports the next steering input', live, async t => {
  const { game, clip0, bad, open, route, get, post } = await studio(t, true);
  const { save } = await game(await courierGame(flight));
  const id = await save({ when0: 'gate-1', clip1: bad, when1: 'gate-2', clip2: clip0, when2: 'delivered',
    clip3: clip0, when3: 'grounded' });
  const { page, frame } = await open(id, true);
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  const tap = key => frame.locator('#' + key).tap();
  const status = frame.locator('#status');
  const state = async () => frame.locator('body').evaluate(node => ['status', 'score', 'shields', 'cue'].map(
    id => node.querySelector('#' + id).textContent));
  const end = () => frame.locator('#gb-cinematic').waitFor({ state: 'detached', timeout: 15000 });
  const playerBox = await page.locator('iframe.web-player').boundingBox();
  assert.ok(playerBox.y >= 0 && playerBox.y + playerBox.height <= page.viewportSize().height);
  await tap('race');
  for (const exit of ['watch', 'skip']) {
    await tap('center');
    await ready(frame);
    await tap('gb-pause');
    await page.keyboard.press('r');
    await page.keyboard.press('ArrowLeft');
    assert.deepEqual((await state()).slice(0, 3), ['Gate 2 of 6', '100', '2']);
    if (exit === 'watch') await tap('gb-pause');
    else await tap('gb-skip');
    await end();
    await page.waitForTimeout(1650);
    assert.deepEqual(await state(), ['Gate 2 of 6', '100', '2', 'Steer to resume race  ·  Gold ring left']);
    assert.equal(await status.getAttribute('aria-busy'), 'false');
    assert.ok(await frame.locator('#center').evaluate(n => n === document.activeElement));
    await tap('left');
    await frame.getByText('Video unavailable. Returning to game.').waitFor();
    assert.deepEqual((await state()).slice(0, 3), ['Gate 3 of 6', '300', '2']);
    await tap('reset');
  }
  await tap('race');
  await tap('left');
  await ready(frame);
  await tap('gb-skip');
  assert.deepEqual((await state()).slice(0, 3), ['Gate 2 of 6', '0', '1']);
  await tap('center');
  await ready(frame);
  assert.equal(await status.textContent(), 'Grounded');
  await tap('gb-skip');
  assert.ok(await frame.locator('#again').evaluate(n => n === document.activeElement));
  await tap('again');
  for (const [i, lane] of flight.gates.entries()) {
    await tap(lane);
    if (!i || i === 5) {
      await ready(frame);
      await tap('gb-skip');
    } else {
      await frame.getByText('Gate ' + (i + 2) + ' of 6', { exact: true }).waitFor();
      await end();
    }
  }
  assert.deepEqual((await state()).slice(0, 3), ['Delivered', '2100', '2']);
  const path = await post(route(id) + '/returns', { ...cueFields(get(id), 'gate-1'), name: 'Find the ring' });
  await page.goto(new URL(path, page.url()).href);
  const player = page.locator('[data-cue-game] iframe');
  await player.scrollIntoViewIfNeeded();
  const testFlight = player.contentFrame();
  await testFlight.locator('#center').tap();
  await ready(testFlight);
  await testFlight.locator('#gb-skip').tap();
  await testFlight.locator('#left').tap();
  await page.locator('[data-keep-move]').tap();
  assert.match(await page.locator('[data-cue-status]').innerText(), /Steer left → Gate 2 · 100 points · Shields 2/u);
  assert.deepEqual(errors, []);
});

test('Three.js stops the clock, releases held keys and gives terminal events priority over moves', live, async t => {
  const { game, clip0, bad, open } = await studio(t, true);
  const html = await threeGame({ ...threeStarters.rain.game, update: 'g.score(Math.floor(t * 1000));',
    onRight: 'throw new Error("Fixture fault");' });
  const { save } = await game(html, { modelTrial: { threeVersion } });
  const id = await save({ clip1: clip0, when1: 'lost', clip2: bad, when2: 'move', move2: '2' });
  const { page, frame } = await open(id);
  const left = frame.locator('#left');
  await left.waitFor();
  await left.focus();
  await page.keyboard.down('ArrowLeft');
  await ready(frame);
  assert.equal(await left.evaluate(node => node.classList.contains('pressed')), false);
  const score = frame.locator('#score');
  const paused = await score.innerText();
  await page.keyboard.press('r');
  await score.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))));
  assert.equal(await score.innerText(), paused);
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.press('Escape');
  await left.click();
  const video = await ready(frame);
  assert.match(await video.getAttribute('src'), /clip-1\.mp4$/u);
  await frame.locator('#gb-skip').click();
  assert.equal(await frame.locator('#result').textContent(), 'Lost');
  await frame.locator('#reset').click();
  assert.equal(await frame.locator('#moves').innerText(), '0');
  await frame.locator('#right').click();
  assert.equal(await frame.locator('#result').textContent(), 'Game error');
  assert.equal(await frame.locator('dialog').count(), 0);
});

test('event rehearsal grants a separate expiring game preview with no Library footage or saved cue', async t => {
  let now = Date.now();
  const { game, get, send, route, base, builds, clip0 } = await studio(t, false, null, () => now);
  const html = '<!doctype html><head><script src="entry.js"></script></head><body>Start</body>';
  const script = "window.GameBrainCinematics?.play('Moon.rise')";
  const { id, save, path, fields } = await game(html, {}, [{ path: 'entry.js', content: Buffer.from(script) }]);
  const saved = await save({ when0: 'custom', event0: 'Moon.rise' });
  const launch = '?rehearse=' + fields.fingerprint;
  const origin = new URL((await send(path)).url).origin;
  assert.notEqual((await fetch(origin + path + launch, { redirect: 'manual' })).status, 200);
  assert.equal((await send(path + '?rehearse=other')).status, 409);
  const builtIn = await game();
  assert.equal((await send(builtIn.path + '?rehearse=' + builtIn.fields.fingerprint)).status, 409);
  const { src } = await (await send(route(saved) + launch)).json();
  assert.match(src, /^\/screen-assets\/[\w-]{22}\/$/u);
  const view = await fetch(origin + src);
  const entry = await view.text();
  assert.match(view.headers.get('content-security-policy'), /sandbox allow-scripts allow-pointer-lock;/u);
  assert.ok(view.headers.get('content-security-policy').includes('connect-src ' + origin + src));
  assert.equal(view.headers.get('referrer-policy'), 'no-referrer');
  assert.ok(entry.includes('gamebrain:rehearsal') && entry.indexOf('gamebrain:rehearsal') < entry.indexOf('entry.js'));
  assert.doesNotMatch(entry, /Moon.rise|gb-cinematics|Private credit|private-footage/u);
  assert.ok(!entry.includes(clip0));
  assert.equal(await (await fetch(origin + src + 'index.html')).text(), entry);
  assert.equal(await (await fetch(origin + src + 'entry.js')).text(), script);
  assert.equal((await fetch(origin + src + 'gb-cinematics/clip-1.mp4')).status, 404);
  const canvas = await (await send(base + '/canvas?revision=' + id)).text();
  const original = canvas.match(/\/screen-assets\/[\w-]{22}\//u)[0];
  assert.notEqual(src, original);
  assert.equal(await (await fetch(origin + original)).text(), html);
  assert.equal(await readFile(join(builds, get(id).id, 'index.html'), 'utf8'), html);
  assert.doesNotMatch(await readFile(join(builds, get(saved).id, 'index.html'), 'utf8'), /gamebrain:rehearsal/u);
  now += 16 * 60_000;
  assert.equal((await fetch(origin + src)).status, 404);
});

test('an event picker only fills the chosen row from the current rehearsal and leaves drafts intact', live, async t => {
  const { game, open, clip0, get } = await studio(t, true);
  const { id, fields } = await game('<head></head><body><button>Try</button><script src="entry.js"></script></body>', {}, [
    { path: 'entry.js', content: Buffer.from(`document.querySelector('button').onclick=async()=>{
      const api = window.GameBrainCinematics;
      api.reportMove('Do not collect', 'Private');
      for (const name of ['../secret', 'a'.repeat(65), null, 'Bell.2', 'Bell.2', 'bell.2']) await api.play(name);
      document.querySelector('button').textContent = await api.play('bell.2');
    }`) }
  ]);
  const { page } = await open(id, true);
  await page.goto(new URL(await page.getByText('Add cinematics', { exact: true }).getAttribute('href'), page.url()).href);
  const select = page.locator('dialog select');
  const start = page.locator('[data-find-event]');
  const input = page.locator('[name=event1]');
  await page.fill('[name=event0]', 'Hand.typed');
  await page.selectOption('[name=clip0]', clip0);
  await page.fill('[name=label]', 'Next crossing');
  await page.getByText('Add event', { exact: true }).tap();
  await input.fill('Keep.this');
  await start.last().tap();
  const frame = page.frameLocator('dialog iframe');
  await frame.getByText('Try').tap();
  await frame.getByText('unbound').waitFor();
  await page.evaluate(() => {
    const data = { type: 'gamebrain:rehearsal', name: 'Outside' };
    window.dispatchEvent(new MessageEvent('message', { data, source: window, origin: 'null' }));
    const source = document.querySelector('iframe').contentWindow;
    window.dispatchEvent(new MessageEvent('message', { data, source, origin: location.origin }));
    for (const name of ['<img>', 'A'.repeat(65), 12]) {
      window.dispatchEvent(new MessageEvent('message', { data: { ...data, name }, source, origin: 'null' }));
    }
  });
  // The iframe can finish play() before the parent receives either posted
  // event. Wait for the second distinct option in the actual picker.
  await select.locator('option[value="bell.2"]').waitFor({ state: 'attached' });
  assert.deepEqual(await select.locator('option:enabled').allTextContents(), ['Bell.2', 'bell.2']);
  assert.ok(await page.locator('[data-use]').isDisabled());
  assert.equal(await input.inputValue(), 'Keep.this');
  await page.locator('[data-close]').tap();
  await page.locator('dialog iframe').waitFor({ state: 'detached' });
  assert.equal(await input.inputValue(), 'Keep.this');
  await start.last().tap();
  await frame.getByText('Try').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('dialog iframe').waitFor({ state: 'detached' });
  assert.equal(await input.inputValue(), 'Keep.this');
  await start.last().tap();
  await frame.getByText('Try').waitFor();
  assert.equal(await select.locator('option').count(), 0);
  await frame.getByText('Try').tap();
  await select.selectOption('bell.2');
  await page.getByText('Replace event', { exact: true }).tap();
  assert.equal(await input.inputValue(), 'bell.2');
  assert.equal(await page.locator('[name=event0]').inputValue(), 'Hand.typed');
  assert.equal(await page.locator('[name=clip0]').inputValue(), clip0);
  assert.equal(await page.locator('[name=label]').inputValue(), 'Next crossing');
  assert.equal(webBuildFingerprint(get(id)), fields.fingerprint);
  assert.equal(await page.locator('dialog iframe').count(), 0);
});

test('the first move can pass after watching and fail after Skip on the same saved canvas', live, async t => {
  const { game, get, project, base, post, send, store, worker, runner, scopeId, clip0, pin, root, route, other } =
    await studio(t, true, null, undefined, true);
  const original = await game(`<!doctype html><head><title>Dock</title></head>
    <button id="go">Dock</button><button id="wrong">Retry</button><canvas width="90" height="90" id="light"></canvas><script>
    const light = document.querySelector('#light').getContext('2d');
    let arrived;
    function show(color) { light.fillStyle = color; light.fillRect(0,0,90,90); }
    show('#121212');
    document.querySelector('#go').onclick = async () => {
      arrived = await window.GameBrainCinematics.play('ship.docked');
    };
    document.querySelector('#wrong').onclick = async () => {
      const packaged = document.querySelector('script[src="gb-cinematics/player.js"]');
      arrived = await window.GameBrainCinematics.play(packaged ? 'ship.retry' : 'ship.docked');
    };
    document.addEventListener('keydown', e => {
      if (e.key === 'r') show(arrived === 'ended' ? '#22aa66' : '#bb2222');
    });
    </script>`);
  const path = base + '/workbench/browser-qa';
  async function run(fields) {
    const mission = await post(path, fields);
    const details = () => store.missions.details(project, mission.split('/').at(-1));
    assert.equal(await worker.tick(), false);
    await post(mission + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
    await worker.tick(); await runner.stop(); await worker.tick();
    const [task] = details().tasks;
    assert.equal(task.run_state, 'completed', task.last_error ?? task.answer);
    return store.browserQaJobs.get(project, task.delivery_id);
  }
  const report = await run({ revisionId: original.id, profile: 'desktop', plan: 'click #go\nexpect event | ship.docked' });
  assert.equal(report.outcome, 'passed');
  const revisionId = await original.save({ when0: 'custom', event0: 'ship.docked', when1: 'custom', event1: 'ship.retry', clip1: clip0 });
  assert.equal(get(revisionId).cinematic.cues[0].file, get(revisionId).cinematic.cues[1].file);
  const replay = { intent: 'cinematic-return', revisionId, manifestSha256: webBuildFingerprint(get(revisionId)),
    reportId: report.id, scopeId, requestId: randomUUID(), control: 'key', move: 'r', outcome: 'expect pixel #light | 10,10,#22aa66' };
  assert.equal((await send(path, { ...replay, start: 'yes' })).status, 409);
  const result = await run(replay);
  assert.equal(result.outcome, 'failed');
  assert.equal(result.passed, 1, JSON.stringify(result.cinematicReturn));
  const [watch, skip] = result.cinematicReturn.trials;
  assert.equal(watch.problem, undefined);
  assert.match(skip.problem, /expected change did not appear/u);
  assert.equal(watch.color, '#22aa66');
  assert.equal(skip.color, '#bb2222');
  assert.equal(result.cinematicReturn.frame, 'Skip');
  const retest = path + '/' + result.id + '/retest';
  assert.equal((await send(retest.replace(project, other))).status, 404);
  assert.equal((await send(path + '/' + report.id + '/retest')).status, 409);
  assert.match(await (await send(retest)).text(), /Try another cut/u);
  const recut = route(revisionId);
  assert.match(await (await send(recut + '?retryExit=' + result.id)).text(), /Retest ship\.docked/u);
  assert.equal((await send(original.path + '?retryExit=' + result.id)).status, 409);
  await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG || 'ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i',
    'testsrc2=size=160x90:rate=12', '-t', '1.4', '-c:v', 'libx264', '-threads', '1', join(root, 'short.mp4')]);
  const short = await pin('short.mp4');
  const fields = { ...original.fields, when0: 'custom', event0: 'ship.docked', when1: 'custom', event1: 'ship.retry',
    clip1: clip0, retryExit: result.id, label: 'Shorter docking' };
  for (const bad of [{}, { clip1: short }, { clip0: short, clip1: short }]) {
    assert.equal((await send(recut, { ...fields, ...bad })).status, 409);
  }
  const redirect = await post(recut, { ...fields, clip0: short });
  assert.ok(redirect.startsWith(retest + '#game-'));
  const later = redirect.split('#game-')[1];
  assert.match(await (await send(retest)).text(), /Shorter docking.*Changed · Video.*Draft same check/su);
  const retry = { intent: 'cinematic-return', revisionId: later, manifestSha256: webBuildFingerprint(get(later)),
    scopeId, requestId: randomUUID(), baselineId: result.id };
  for (const invalid of [{ move: 's' }, { profile: 'phone' }, { outcome: 'changed' }, { revisionId }, { reportId: report.id }]) {
    assert.equal((await send(path, { ...retry, ...invalid })).status, 409);
  }
  const repeated = await run(retry);
  assert.equal(repeated.passed, 1);
  assert.equal(repeated.cinematicReturn.baseline.change, 'Video');
  assert.deepEqual(repeated.cinematicReturn.baseline.trials, result.cinematicReturn.trials);
  assert.deepEqual(repeated.cinematicReturn.trials, result.cinematicReturn.trials);
  const recap = await (await send(base + '/missions/' + repeated.mission_id)).text();
  assert.match(recap, /Watch · Still passes.*Skip · Still failing/su);
  assert.equal(get(revisionId).cinematic.cues[0].versionId, clip0);
  const wrongRoute = await run({ revisionId: original.id, profile: 'desktop', plan: 'click #wrong\nexpect event | ship.docked' });
  const misplaced = await run({ ...replay, reportId: wrongRoute.id, requestId: randomUUID() });
  assert.equal(misplaced.passed, 0);
  for (const trial of misplaced.cinematicReturn.trials) assert.match(trial.problem, /different game event/u);
});

test('an engine export can await one clip, recover from bad media and continue after a skip', live, async t => {
  const { game, clip0, bad, open, send, post, base, store, project } = await studio(t, true);
  const { save, path, fields } = await game(`<!doctype html><html><head><title>Gate</title></head><body>
    <button id="gate">Open</button><button id="broken">Back</button><output></output><script>
    const result=document.querySelector('output');
    const api=window.GameBrainCinematics;
    broken.onclick=async()=>{result.textContent=await api.play('broken')};
    gate.onclick=async()=>{
      const a=api.play('gate.open'),b=api.play('gate.open');
      result.textContent=[a===b,await api.play('other'),await api.play('broken'),await a,api.active].join()
    };
    </script></body></html>`);
  assert.equal((await send(path, { ...fields, when0: 'custom', event0: '../unsafe' })).status, 400);
  const id = await save({ when0: 'custom', event0: 'gate.open', clip1: bad, when1: 'custom', event1: 'broken' });
  const download = await send(base + '/revisions/' + id + '/play/export');
  assert.equal(download.status, 200);
  const zip = Buffer.from(await download.arrayBuffer());
  assert.ok(zip.includes('gb-cinematics/player.js') && zip.includes('gb-cinematics/clip-1.mp4'));
  assert.ok(!zip.includes(clip0) && !zip.includes('private-footage.mp4'));
  const { frame, page } = await open(id);
  await frame.owner().scrollIntoViewIfNeeded();
  await frame.locator('#broken').click();
  await frame.getByText('Video unavailable.', { exact: false }).waitFor();
  assert.equal(await frame.locator('output').textContent(), 'error');
  await frame.locator('#gate').click();
  await ready(frame);
  await frame.locator('#gb-skip').click();
  assert.equal(await frame.locator('output').textContent(), 'true,unbound,busy,skipped,false');
  // Exercise the audience route only in the isolated in-memory test Studio.
  const revision = base + '/revisions/' + id;
  assert.equal((await send(revision + '/publish', {})).status, 409);
  await post(revision + '/review', { decision: 'accepted', reviewer: 'Test', evidence: 'Exercised both clips.' });
  await post(revision + '/publish', {});
  store.library.unpin(project, clip0);
  const release = store.catalog()[0].id;
  await page.context().clearCookies();
  await page.goto(new URL('/releases/' + release + '/play', page.url()).href);
  const audience = page.frameLocator('iframe');
  // On a cold launch Chromium may deliver a click to the frame's owner
  // before it can send it to the game. Send exactly one real input.
  await waitForReleaseInput(page);
  await audience.locator('#gate').click();
  await ready(audience);
  const skip = await audience.locator('#gb-skip').boundingBox();
  assert.ok(skip && skip.y >= 0 && skip.y + skip.height <= page.viewportSize().height);
  await audience.locator('#gb-skip').click();
  assert.equal(await audience.locator('output').textContent(), 'true,unbound,busy,skipped,false');
  assert.ok(!(await page.content()).includes(clip0));
});

test('a location film yields both branches after skip or playback without a second opening or an extra turn',
  live,async t=>{
  const {store,project,game,base,send,post,route,get,root,open,clip0,bad}=await studio(t,true);
  const {sceneExample,rubric}=await import('../src/story-lab/scene.mjs');
  const {tideMarks}=await import('../src/story-lab/borrowed-hour.mjs');
  const {questLines}=await import('../src/quest/story.mjs');
  const {arrivalNotes}=await import('../src/quest/arrival.mjs');
  const take=store.storyLab.save(project,{id:randomUUID(),parent:null,scene:sceneExample,fact:null},tideMarks);
  const review=randomUUID();
  store.storyLab.review(project,take.id,{id:review,prior:null,decision:'approve',note:'Private review',
    answers:Object.fromEntries(Object.keys(rubric).map(k=>[k,'holds']))});
  const data={...levelKind('quest').initial,...questLines(sceneExample)};
  const saved=store.levels.save(project,{id:randomUUID(),workflow:null,previous:null,copied:null,data,sources:[],
    scenePin:{take:take.id,review},playHints:[{event:'arrive-tower',ms:15000,text:'Look for the mark on the bridge.'}]});
  const built=await send(base+'/levels/'+saved.id+'/build',{data:JSON.stringify({label:'First trip'})});
  const {id}=await built.json(),menu=await (await send(route(id))).text();
  for(const event of Object.keys(arrivalNotes))assert.ok(menu.includes('value="'+event+'"'));
  const old=await game('<!doctype html><html><head><meta name="gamebrain-level-v1" content="quest"></head><body></body></html>');
  const prior=await (await send(old.path)).text();
  assert.ok(prior.includes('value="envoy"')&&!prior.includes('value="arrive-tower"'));
  const fields={clip0,when0:'arrive-tower',clip1:bad,when1:'arrive-town',
    label:'At the bridge',fingerprint:webBuildFingerprint(get(id))};
  const cut=(await post(route(id),fields)).split('=').at(-1);
  const {page}=await open(cut,true,['--enable-unsafe-swiftshader']);
  await page.emulateMedia({reducedMotion:'reduce'});
  const file=join(root,'places.html');
  const response=await send(base+'/revisions/'+cut+'/play/export?format=html');
  assert.equal(response.status,200);
  await writeFile(file,Buffer.from(await response.arrayBuffer()));
  await page.goto('about:blank');
  await page.context().setOffline(true);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/u.test(r.url()))errors.push(r.url());});
  await page.goto(pathToFileURL(file).href);
  const q=k=>page.locator('[data-q-'+k+']'),act=k=>q('action="'+k+'"').tap();
  const dialog=page.locator('#gb-cinematic[data-gb-event="arrive-tower"]');
  await q('view').tap();await q('journey').waitFor();
  for(const key of ['envoy','go3','go5'])await act(key);
  assert.equal(await page.locator('dialog[open]').count(),0);
  for(const key of ['go3','go1','gather','go3','recruit','go4','guide','go5'])await act(key);
  await dialog.waitFor();
  assert.equal(await q('screening').isVisible(),false);
  assert.equal(await page.locator('[data-hint-live]').innerText(),'');
  const progress=await q('bag').innerText();
  const here=async line=>{
    await dialog.waitFor({state:'detached'});
    assert.equal(await q('screening').isVisible(),false);
    assert.equal(await q('count').innerText(),'Turn 11');
    assert.equal(await q('bag').innerText(),progress);
    assert.equal(await q('line').innerText(),line+' '+data.interlude.clue);
    assert.equal(await q('actions').getByRole('button').count(),2);
  };
  await dialog.locator('#gb-skip').tap();
  await here(data.interlude.reminder);
  assert.equal(await page.locator('[data-hint-live]').innerText(),'Look for the mark on the bridge.');
  await act('first');assert.ok((await q('line').innerText()).includes(data.interlude.replyA));
  await q('branch').tap();
  assert.equal(await page.locator('dialog[open]').count(),0);
  await q('watch').tap();
  await dialog.waitFor();
  await dialog.locator('video').evaluate(video=>video.play());
  await here(data.interlude.line);
  await act('second');assert.ok((await q('line').innerText()).includes(data.interlude.replyB));
  for(const key of ['go3','go0'])await act(key);
  await page.locator('#gb-cinematic').waitFor({state:'detached'});
  assert.equal(await q('line').innerText(),data.bLine);
  await act('claim');
  assert.match(await q('bag').innerText(),/Reward collected/);
  assert.deepEqual(errors,[]);
});
