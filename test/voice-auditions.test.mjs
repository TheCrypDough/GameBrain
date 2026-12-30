import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { createWebBuilds } from '../src/web-build.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createLmStudioModel } from '../src/lm-studio-model.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOpenBotTextBackend } from '../src/openbot-text-backend.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

import { createLocalWorker } from '../src/local-worker.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createVoiceRunner, voiceSpecialist } from '../src/voice-runner.mjs';
import { auditionLine, checkDirections, checks, deliverySettings, scriptHash, voiceAdvice } from '../src/voice-direction.mjs';

const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const filmPrinting=Boolean(chrome&&process.env.GAMEBRAIN_TEST_FFMPEG);
const model = process.env.GAMEBRAIN_TEST_VOICE_LM_STUDIO;
const espeak = process.env.GAMEBRAIN_TEST_ESPEAK;
const sample = { pace: 'measured', pitch: 'middle', spacing: 'light' };
const script = 'Three boats out. I count two lights.';
const intent = 'Keep the rescue crew calm until you are sure a boat is missing.';
const local = { id: 'en-us', name: 'English (US)', model: 'espeak-ng', provider: 'espeak' };
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

test('the second reading changes one bounded setting and the lead has only measured evidence', () => {
  const targetMs = 3000;
  const first = voiceAdvice('voice-specialist', { targetMs });
  assert.throws(() => first.read(JSON.stringify({ ...sample, script: 'change it' })));
  const A = first.read(JSON.stringify(sample)).data.delivery;
  const second = voiceAdvice('dialogue-performance-director', { A, targetMs });
  assert.throws(() => second.read('{"change":"measured"}'));
  assert.throws(() => second.read('{"change":"--voices"}'));
  assert.throws(() => deliverySettings({ ...sample, pitch: '__proto__' }));
  assert.throws(() => checkDirections({ A, B: A }));
  assert.throws(() => checkDirections({ A, B: { ...sample, pace: 'urgent', spacing: 'separated' } }));
  assert.throws(() => auditionLine('hello [[phonemes]]'));
  for (const change of second.format.properties.change.enum) {
    const B = second.read(JSON.stringify({ change })).data.delivery;
    checkDirections({ A, B });
    assert.notDeepEqual(deliverySettings(A), deliverySettings(B));
    assert.throws(() => voiceAdvice('audio-performance-lead', { targetMs, A, B }));
    const lead = voiceAdvice('audio-performance-lead', { targetMs, A, B, lengths: { A: 3100, B: 2550 } });
    assert.throws(() => lead.read('{"pick":"B","check":"clarity","heard":true}'));
    assert.match(lead.read('{"pick":"B","check":"clarity"}').answer, /0\.45 s left/u);
    assert.match(lead.read('{"pick":"A","check":"emphasis"}').answer, /0\.10 s over/u);
  }
  const voice = createVoiceRunner({ espeak: 'espeak-ng', keyFile: join(tmpdir(), 'unused-test.key'),
    allowedVoices: JSON.stringify([{ id: 'FixtureVoice12345', name: 'Preview' }]) });
  const take = { ...local, delivery: sample, script };
  voice.validate(take);
  assert.throws(() => voice.validate({ ...take, scriptSource: {} }));
  assert.throws(() => voice.validate({ ...take, provider: 'elevenlabs', model: 'eleven_multilingual_v2', name: 'Preview', id: 'FixtureVoice12345' }));
});

const ollama = process.env.GAMEBRAIN_TEST_VOICE_OLLAMA;
async function studio(t, useScript = false) {
  const neural = Boolean(useScript && process.env.GAMEBRAIN_TEST_KOKORO_PYTHON);
  const voiceModel = useScript ? ollama : model;
  if (useScript && ollama) assert.ok(espeak || neural, 'Choose an installed local voice.');
  if (!useScript && model) assert.ok(espeak, 'Set GAMEBRAIN_TEST_ESPEAK for live voice missions.');
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-audition-'));
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory: join(root, 'library') });
  const packets = [];
  const live = voiceModel && createOpenBotTextBackend({ scratchRoot: join(root, 'text'),
    executable: process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE,
    backend: useScript ? createOllamaBackend({ model: ollama }) : createLmStudioModel({ model, address: process.env.GAMEBRAIN_LM_STUDIO_ORIGIN }) });
  const localText = createLocalTextRunner({ jobs: store.ollamaJobs, backend: {
    provider: live?.provider ?? 'ollama', model: live?.model ?? 'fixture-audition',
    async installedDigest() { return live ? live.installedDigest() : 'a'.repeat(64); },
    async complete(request) {
      packets.push(JSON.parse(request.messages[1].content));
      assert.match(request.messages[0].content, /cannot hear the audio/u);
      if (live) return live.complete(request);
      const choice = request.format.required.includes('pace') ? (neural ? { pace: 'measured' } : sample)
        : request.format.required.includes('change') ? { change: 'urgent' } : { pick: 'B', check: 'emphasis' };
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(choice) } };
    }
  } });
  const reviewMedia = createReviewMedia({ storageDirectory: join(root, 'media') });
  const voice = createVoiceRunner({ jobs: store.voiceJobs, scratchRoot: join(root, 'voice'), reviewMedia,
    ...(neural ? { kokoroPython: process.env.GAMEBRAIN_TEST_KOKORO_PYTHON, kokoroModelDir: process.env.GAMEBRAIN_TEST_KOKORO_MODEL_DIR }
      : { espeak: espeak ?? 'espeak-ng' }) });
  if (!espeak && !neural) Object.assign(voice, {
    async options() { return [local]; },
    async draft({ script }) { return { ...local, script }; },
    ...createLocalWorker({ jobs: store.voiceJobs, async perform({ input: { voiceTake: take } }) {
      const { title, script, delivery } = take;
      const length = delivery.pace === 'urgent' ? 2600 : 3200;
      return { status: 'completed', answer: title + ' fixture recording', data: {
        title, voice: local, delivery, playbackMs: length, scriptSha256: scriptHash(script),
        peaks: Array(192).fill(23), audio: { sha256: digest(JSON.stringify(take)) }
      } };
    } })
  });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, localText, voice });
  const accessKey = randomUUID();
  const webBuilds = createWebBuilds({storageDirectory:join(root,'builds')});
  const {createFilmPrinter}=await import('../src/film-print/printer.mjs');
  const filmPrinter=filmPrinting&&createFilmPrinter({browser:chrome,scratchRoot:join(root,'print'),enabled:true});
  const server = createStudioServer({ store, runner, accessKey, libraryFiles, reviewMedia, webBuilds,filmPrinter });
  let clock = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
  let browser;
  t.after(async () => {
    await browser?.close();
    await runner.stop();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields) => fetch(origin + path, {
    method: fields ? 'POST' : 'GET', redirect: 'manual', body: fields && new URLSearchParams(fields), headers: { Origin: origin, Cookie: cookie }
  });
  const post = async (path, fields) => {
    const response = await send(path, fields);
    assert.equal(response.status, 303, (await response.text()).slice(-600));
    return response.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Weather Signal', media: 'film', creator: 'Studio', description: 'A rescue at sea.' });
  const base = '/studio/projects/' + project;
  const scope = mode => store.missions.saveScope(project, { mode, workspace: root,
    agentIds: [specialistConsultant.id, voiceSpecialist.id], actions: ['plan', 'render'] });
  const finish = async (path, draft = true) => {
    const details = () => store.missions.details(project, path.split('/').at(-1));
    if (draft) {
      assert.equal(await worker.tick(), false);
      await post(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
    }
    for (let i = 0; i < 2 * details().tasks.length; i++) {
      assert.ok(await worker.tick(), JSON.stringify(details().tasks.map(task => task.answer)));
      await runner.stop();
      clock += 4000;
    }
    for (const task of details().tasks) assert.equal(task.run_state, 'completed', task.answer);
    return details();
  };
  const browse = async () => {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    return browser.newPage({ viewport: { width: 375, height: 812 } });
  };
  return { store, project, root, base, send, post, origin, cookie, scope, finish, packets, browse, neural, libraryFiles };
}

test('character readings from local specialist handoffs to playback, decision and the next line',
  { timeout: model ? 640000 : 90000 }, async t => {
  const { store, project, root, base, send, post, origin, cookie, scope, finish, packets, browse } = await studio(t);
  const path = base + '/content/voice/auditions';
  const card = { id: 'keeper', name: 'Mina', greeting: script, fallback: 'Keep your radio on.',
    version: '0', persona: 'Private voice notes', canon: 'One secret about a boat' };
  store.npcCards.save(project, card);
  const ask = { character: 'Mina', intent, script, seconds: '3', requestId: randomUUID(), voice: 'espeak:en-us',
    cardId: card.id, cardVersion: '1', cardLine: 'greeting' };
  const cardQuery = '?cardId=keeper&cardVersion=1&cardLine=';
  const other = store.createProject({ title: 'Other', media: 'game', creator: 'Studio', description: 'Private game.' });
  const wrong = path.replace(project, other);
  assert.equal((await fetch(origin + path, { redirect: 'manual' })).headers.get('location'), '/studio/sign-in');
  for (const page of ['/team/voice-specialist', '/team/dialogue-performance-director', '/team/audio-performance-lead', '/content', '/content/voice']) {
    assert.ok((await (await send(base + page)).text()).includes(path), page);
  }
  assert.equal((await send(path, ask)).status, 409);
  ask.scopeId = scope('mission');
  const characters = await (await send(base + '/characters')).text();
  assert.ok(characters.includes('Audition greeting') && characters.includes('Audition fallback'));
  const brief = await (await send(path + cardQuery + 'greeting')).text();
  assert.ok(brief.includes(script) && brief.includes('Mina'));
  assert.ok(!brief.includes(card.persona) && !brief.includes(card.canon) && !brief.includes(card.fallback));
  assert.equal((await send(wrong + cardQuery + 'greeting')).status, 409);
  assert.equal((await send(path + cardQuery + 'canon')).status, 400);
  assert.equal((await send(path, { ...ask, script: 'Different words' })).status, 409);
  assert.equal((await send(path, { ...ask, voice: 'elevenlabs:PaidVoice123' })).status, 400);
  assert.equal((await send(path, { ...ask, seconds: 'Infinity' })).status, 400);
  const draft = await post(path, ask);
  assert.equal(await post(path, ask), draft);
  assert.equal((await send(path, { ...ask, seconds: '2' })).status, 409);
  const mid = draft.split('/').at(-1);
  const review = path + '/' + mid;
  const detail = store.missions.details(project, mid);
  assert.equal(detail.tasks.length, 5);
  assert.equal((await send(draft + '/tasks/' + detail.tasks[2].id + '/remove', {})).status, 409);
  assert.equal((await send(wrong + '/' + mid)).status, 404);
  assert.equal((await send(review + '/reuse', { ...ask, pick: 'A', takeId: 'fake' })).status, 409);
  assert.equal((await send(review + '/download', {})).status, 409);
  const finished = await finish(draft);
  if (model || espeak) t.diagnostic(finished.tasks.map(row => row.answer).join(' '));
  const { A, B, advice, takes } = store.missions.auditions.read(project, mid);
  checkDirections({ A, B, advice });
  assert.ok(checks[advice.check]);
  assert.notEqual(takes.A.sha256, takes.B.sha256);
  assert.equal(packets[0].comparison.line, script);
  assert.equal(packets[0].comparison.A, undefined);
  assert.deepEqual(packets.find(packet => packet.comparison.A).comparison.A, A);
  const lead = packets.at(-1);
  for (const privateNote of [card.persona, card.canon, card.fallback]) assert.ok(!JSON.stringify(packets).includes(privateNote));
  assert.deepEqual(lead.comparison.lengths, { A: takes.A.playbackMs, B: takes.B.playbackMs });
  assert.deepEqual(lead.specialistReports.map(row => row.report), finished.tasks.slice(0, 4).map(row => row.answer));
  assert.ok(!JSON.stringify(lead).includes(takes.A.id));
  const html = await (await send(review)).text();
  assert.ok(html.includes(script) && html.includes('Use take A') && html.includes('Use take B'));
  assert.ok((await (await send(draft)).text()).includes(review));
  assert.equal(store.projectDecisions.context(project).length, 0);
  const pick = advice.pick === 'A' ? 'B' : 'A';
  const take = takes[pick];
  const selection = { pick, takeId: take.id, reason: 'Let the last syllable linger.', decisionId: randomUUID() };
  assert.equal((await send(review + '/direction', { ...selection, pick: advice.pick })).status, 409);
  const decision = await post(review + '/direction', selection);
  assert.equal(await post(review + '/direction', selection), decision);
  const [saved] = store.projectDecisions.context(project);
  assert.equal(saved.rationale, selection.reason);
  assert.ok(saved.direction.includes('Take ' + pick));
  assert.ok(!JSON.stringify(saved).includes(script));
  assert.deepEqual(store.projectDecisions.context(other), []);
  const pending = await post(path, { ...ask, requestId: randomUUID(), cardLine: 'fallback', script: card.fallback });
  const stale = store.missions.details(project, pending.split('/').at(-1));
  store.npcCards.save(project, { ...card, version: '1', greeting: 'The rescue boat is here.' }, card.id);
  assert.equal((await send(pending + '/authorize', { mode: 'mission', reviewed: stale.reviewKey })).status, 409);
  assert.equal((await send(path + cardQuery + 'greeting')).status, 409);
  assert.equal(store.missions.auditions.read(project, mid).request.line, script);
  if (espeak) {
    const past=store.missions.auditions.previousVoices(project);
    assert.ok(past.length&&past.every(p=>p.kind==='Audition'&&p.name==='Mina'));
    const audio = base + '/content/voice/' + take.id;
    const bytes = Buffer.from(await (await send(audio + '/preview')).arrayBuffer());
    assert.equal(digest(bytes), take.sha256);
    assert.equal((await send(audio.replace(project, other) + '/preview')).status, 404);
    assert.match(await post(audio + '/library', {}), /\/studio\/library\/assets\//u);
    const response = await send(review + '/download', {});
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-disposition'), /attachment/u);
    const standalone = await response.text();
    assert.ok(standalone.includes(script));
    for (const value of [project, mid, intent, takes.A.id, takes.B.id, selection.reason, '/studio/', 'Mina']) {
      assert.ok(!standalone.includes(value), 'Unexpected private material in comparison');
    }
    const recordings = [...standalone.matchAll(/data:audio\/mpeg;base64,([^"]+)"/gu)];
    assert.deepEqual(recordings.map(([, data]) => digest(Buffer.from(data, 'base64'))), [takes.A.sha256, takes.B.sha256]);
    if (chrome) {
      const file = join(root, 'comparison.html');
      await writeFile(file, standalone);
      const page = await browse();
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(origin + review);
      await page.getByRole('button', { name: 'Play A' }).focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.querySelector('audio').currentTime > 0);
      await page.getByRole('button', { name: 'Play B' }).click();
      await page.waitForFunction(() => document.querySelector('[data-take=B] audio').currentTime > 0);
      assert.ok(await page.locator('audio').first().evaluate(element => element.paused));
      await page.getByRole('button', { name: 'Pause B' }).click();
      await page.getByText('Use take B', { exact: true }).click();
      await page.getByLabel('Next line with B').fill('Hold the lantern.');
      await page.getByRole('button', { name: 'Restart A' }).click();
      assert.equal(await page.getByLabel('Next line with B').inputValue(), 'Hold the lantern.');
      await page.setViewportSize({ width: 320, height: 740 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const network = [];
      page.on('request', request => { if (/^https?:/u.test(request.url())) network.push(request.url()); });
      await page.context().setOffline(true);
      await page.goto(pathToFileURL(file).href);
      await page.getByRole('button', { name: 'Play B' }).click();
      await page.waitForFunction(() => document.querySelector('[data-take=B] audio').currentTime > 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(network, []);
      assert.deepEqual(errors, []);
    }
  }
  const next = { ...selection, script: 'Leave the lamp on.', requestId: randomUUID(), scopeId: ask.scopeId, voice: 'elevenlabs:Ignored' };
  const prepared = await post(review + '/reuse', next);
  assert.equal(await post(review + '/reuse', next), prepared);
  assert.equal((await send(review + '/reuse', { ...next, script: 'Changed my mind.' })).status, 409);
  const auto = scope('yolo');
  const earlier = store.missions.details(project, prepared.split('/').at(-1));
  assert.equal((await send(prepared + '/authorize', { reviewed: earlier.reviewKey, mode: 'mission' })).status, 409);
  assert.equal((await send(review + '/reuse', next)).status, 409);
  const again = await post(review + '/reuse', { ...next, requestId: randomUUID(), scopeId: auto });
  const followup = await finish(again, false);
  const kept = store.content.voiceTake(project, followup.tasks[0].delivery_id);
  assert.deepEqual(kept.delivery, pick === 'A' ? A : B);
  assert.equal(kept.scriptSha256, scriptHash(next.script));
  assert.deepEqual(kept.voice, local);
  assert.equal(store.missions.auditions.recent(project).length, 2);
  if (!espeak) {
    const independent = { character: 'Lena', intent: 'Let a ship pass.', script: '<b>Wait</b>', seconds: '4',
      requestId: randomUUID(), scopeId: auto, voice: 'espeak:en-us' };
    const run = await post(path, independent);
    const ready = await finish(run, false);
    const response = await (await send(path + '/' + ready.id)).text();
    assert.ok(response.includes('&lt;b&gt;Wait&lt;/b&gt;') && !response.includes(independent.script));
  }
});

async function stageReading({ store, project, base, page, origin, send, path, id, takes, body, scriptCue, line, recorded, neural }){
  const { moonBoard } = await import('../src/moon/study.mjs');
  const source = scriptCue.split('.').slice(0,3).join('.');
  const setup = start => store.chapterFilms.saveShort(project, {
    ...moonBoard, id: randomUUID(), format: 'landscape', frames1: '20', frames2: '104', frames3: '36',
    title: 'At the jetty', name1: 'The crossing', name2: 'Mira', name3: 'Tess',
    notes1: 'Wind along the rail.', notes2: 'Leave room for her voice.', notes3: 'The tide rises.',
    picture1: 'Two figures keep watch.', picture2: 'She turns down the radio.', picture3: 'Her friend nods.'
  }, source + '.' + start + '.' + body.length);
  const board = setup(0), key = 'exact.' + board;
  const { plan } = store.filmStage.fromBoard(project,key);
  plan.shots[1].move='in';
  const stage = store.filmStage.firstScene(project,null,{id:randomUUID(),partner:'stand-in',plan,board:key});
  const scene = base+'/actors/'+stage.take+'/stage/'+stage.id;
  const endpoint = base+'/film-stage?speech='+board;
  const data = { cue:scriptCue,job:takes.A.id };
  const sheet = await (await send(endpoint)).json();
  assert.deepEqual(sheet.lines.map(v=>[v.name,v.takes.length]),[['MIRA',0],['MIRA',2],['TESS',0],['MIRA',0]]);
  assert.equal(sheet.lines[1].cue,scriptCue);
  assert.equal((await send(endpoint,{...data,cue:sheet.lines[3].cue})).status,409);
  const partial = setup(body.indexOf(line));
  assert.equal((await send(base+'/film-stage?speech='+partial,data)).status,409);
  assert.equal((await send(endpoint,{...data,job:'0'.repeat(64)})).status,409);
  const history = await (await send(path+'/'+id)).text();
  const href = scene+'#reading-'+takes.A.id;
  assert.ok(history.includes(href));
  if(page){
    await page.goto(origin+href);
    const ready=()=>page.locator('[data-film-stage]:not([inert])').waitFor();
    const at=k=>page.locator('[data-fs-'+k+']');
    await ready();
    assert.ok(await at('line-copy').isVisible());
    assert.equal(await at('line-copy').textContent(),'MIRA · '+line);
    assert.equal(await at('line-choice').inputValue(),takes.A.id);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await at('booth').click();
    assert.equal(await at('prompt').textContent(),'MIRA · '+line);
    await at('close').click();
    await at('line-update').click();
    await page.waitForFunction(()=>document.querySelector('[data-fs-line-state]').textContent.includes('Latest'));
    await at('time').evaluate(control=>{
      control.value='151';control.dispatchEvent(new Event('input',{bubbles:true}));
    });
    assert.match(await at('line-span').textContent(),/cut off/);
    await at('time').evaluate(control=>{
      control.value='21';control.dispatchEvent(new Event('input',{bubbles:true}));
    });
    if(recorded){
      await at('line-use').click();
      await page.waitForFunction(()=>document.querySelector('[data-fs-duration]').textContent.includes('Frames 21'));
      const version = await at('line').inputValue();
      assert.equal(store.filmStage.voice(project,version).sha256,takes.A.sha256);
      const pin=store.filmStage.voice(project,version);
      store.content.verifyVoiceLine(project,pin,line);
      assert.throws(()=>store.content.verifyVoiceLine(project,pin,line+' Different.'),{status:409});
      assert.equal(await at('speech').isVisible(),neural);
      if(neural){
        assert.ok(await at('speech').isChecked());
        await at('phoneme="closed"').click();
        assert.match(await at('shape').textContent(),/M, B or P · 0% open/);
        await at('lip="95,105"').click();
        assert.match(await at('shape').textContent(),/Hand set · 95%/);
        await at('lip=""').click();
        await at('phoneme="round"').click();
        assert.match(await at('shape').textContent(),/Round vowel/);
        await at('speech').uncheck();
        assert.match(await at('shape').textContent(),/Volume/);
        await at('speech').check();
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
      await at('hear').click();
      await at('save').click();
      await page.waitForURL(url=>url.pathname!==scene);
      await ready();
      const saved = store.filmStage.open(project,stage.take,page.url().split('/').at(-1));
      assert.equal(saved.plan.sound.a.at,20);
      assert.equal(saved.plan.sound.a.version,version);
      assert.equal(saved.plan.sound.a.speech,neural||undefined);
      if(neural){
        await at('tab="voices"').click();
        await at('speech').waitFor();
        assert.ok(await at('speech').isChecked());
      }
      assert.equal(store.filmStage.open(project,stage.take,stage.id).plan.sound,undefined);
    }
  }
  return async()=>{
    assert.equal((await send(endpoint,data)).status,409);
    assert.equal((await send(endpoint)).status,409);
    assert.ok(!(await (await send(path+'/'+id)).text()).includes(href));
  };
}

test('an automatic table read queues only the four local renders under its original scope',async t=>{
  const {store,project,base,send,scope}=await studio(t);
  const {coverage}=await import('../src/figure/stage.mjs');
  const plan=coverage(true);
  const scene=store.filmStage.firstScene(project,null,{id:randomUUID(),partner:'stand-in',plan});
  const path=base+'/actors/'+scene.take+'/stage/'+scene.id+'/inside';
  const catalog=await (await send(path+'?audio=table')).json();
  const id=catalog.choices[0].id;
  const actor={id,pace:'measured'};
  const submit=body=>send(path+'?audio=cast',{data:JSON.stringify(body)});
  const body={scopeId:scope('mission'),requestId:randomUUID(),slot:'b',partner:actor,player:actor,
    talk:{name:'Fisher',greeting:'Any news?',choice:'I will go.',fallback:'Wait.',return:'Take this.',gate:'none'}};
  assert.equal((await submit({...body,requestId:[body.requestId]})).status,400);
  assert.equal((await submit({...body,player:{...actor,pace:'invented'}})).status,409);
  assert.equal((await submit({...body,talk:{...body.talk,secret:'Hold this.'}})).status,400);
  const first=(await (await submit(body)).json()).id;
  const previous=store.missions.details(project,first);
  assert.equal(previous.state,'draft');
  const current=scope('yolo');
  assert.equal((await submit({...body,requestId:randomUUID()})).status,409);
  assert.throws(()=>store.missions.authorize(project,first,'mission',previous.reviewKey));
  const second=(await (await submit({...body,scopeId:current,requestId:randomUUID()})).json()).id;
  const ready=store.missions.details(project,second);
  assert.equal(ready.state,'ready');
  assert.equal(ready.tasks.length,4);
  assert.ok(ready.tasks.every(t=>t.action==='render'&&t.agent_id===voiceSpecialist.id));
  assert.equal(store.filmStage.voices(project).length,0);
  assert.equal(store.missions.auditions.recent(project).length,0);
});

test('one private table read records both local actors and lets the creator keep matching takes',
  {skip:!chrome||(!espeak&&!process.env.GAMEBRAIN_TEST_KOKORO_PYTHON),timeout:180000},async t=>{
  const {store,root,project,base,send,scope,finish,browse,origin,cookie,neural}=await studio(t,true);
  const {coverage,shot}=await import('../src/figure/stage.mjs');
  const plan={...coverage(true),shots:[shot('stage',36),shot('a',29),shot('b',32)]};
  const film=store.filmStage.firstScene(project,null,{id:randomUUID(),partner:'stand-in',plan});
  const scene=base+'/actors/'+film.take+'/stage/'+film.id+'/inside';
  const talk={name:'June',gate:'right',greeting:'There’s an empty seat on that boat. My sister should be in it.',
    fallback:'No. I won’t tell you where she’s hiding.',choice:'I’ll stay and signal her.',
    return:'Two short flashes. She’ll know it’s me. Here’s the key.'};
  const actor=id=>({id,pace:'steady'});
  const fields={requestId:randomUUID(),slot:'a',talk,partner:actor(neural?'kokoro:af_sarah':'espeak:en-us'),
    player:actor(neural?'kokoro:am_michael':'espeak:en-gb')};
  const make=data=>send(scene+'?audio=cast',{data:JSON.stringify(data)});
  const keep=data=>send(scene+'?audio=keep',{data:JSON.stringify(data)});
  assert.equal((await make({...fields,scopeId:randomUUID()})).status,409);
  fields.scopeId=scope('mission');
  assert.equal((await make({...fields,player:actor('elevenlabs:test')})).status,409);
  const page=await browse();
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:origin}]);
  page.setDefaultTimeout(18000);
  const at=k=>page.locator('[data-ip-'+k+']');
  const word=k=>page.locator('[data-dialogue="'+k+'"]');
  await page.goto(origin+scene);
  await page.locator('[data-ip-mode=ready]').waitFor();
  await at('visits').locator('summary').first().click();
  await page.locator('[data-edit=speak]').check();
  for(const [key,text] of Object.entries(talk)){
    if(key==='gate')await word(key).selectOption(text);
    else await word(key).fill(text);
  }
  await at('booth').locator('summary').first().click();
  await at('table').locator('summary').first().click();
  await at('partner').selectOption(fields.partner.id);
  await at('player').selectOption(fields.player.id);
  const creating=page.waitForRequest(r=>r.url().endsWith('?audio=cast'));
  await at('record').click();
  const submitted=JSON.parse(new URLSearchParams((await creating).postData()).get('data'));
  fields.requestId=submitted.requestId;
  assert.deepEqual(submitted,fields);
  await at('mission').waitFor();
  const path=await at('mission').getAttribute('href');
  const id=path.split('/').at(-1);
  const reopen=scene+'?table='+id;
  await page.waitForFunction(()=>!document.querySelector('[data-ip-table-refresh]').disabled);
  assert.equal((await (await make(fields)).json()).id,id);
  assert.equal((await make({...fields,slot:'b'})).status,409);
  assert.equal(store.missions.details(project,id).tasks.length,4);
  assert.equal(store.filmStage.voices(project).length,0);
  await word('return').fill('Changed while the crew was reading.');
  await finish(path);
  assert.equal(store.filmStage.voices(project).length,0);
  assert.ok((await (await send(path)).text()).includes(reopen));
  const read=await (await send(scene+'?reading='+id)).json();
  assert.equal(read.readings.length,4);
  const past=store.missions.auditions.previousVoices(project);
  assert.deepEqual(past.map(p=>p.name).sort(),['June','You']);
  assert.ok(past.every(p=>p.kind==='Playable film'));
  assert.ok(read.readings.every(row=>row.job&&row.ms>0&&row.ms<=24000));
  const first=read.readings[0];
  const pick={id,key:first.key,job:first.job,slot:'a',who:first.who,line:first.line};
  for(const patch of [{slot:'b'},{line:'Extra'},{who:'You'},{job:read.readings[1].job}])
    assert.equal((await keep({...pick,...patch})).status,409);
  await at('table-refresh').click();
  const item=key=>at('reading="'+key+'"');
  await item('return').locator('button').waitFor();
  assert.match(await item('return').locator('button').innerText(),/Different/);
  assert.ok(await item('return').locator('button').isDisabled());
  await word('return').fill(talk.return);
  const firstAudio=item('greeting').locator('audio');
  await firstAudio.evaluate(async el=>{await el.play();el.pause();});
  assert.ok(await firstAudio.evaluate(audio=>audio.duration>0));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  for(const {key} of read.readings){
    const use=item(key).locator('button');
    await use.click();
    await page.waitForFunction(key=>document.querySelector('[data-ip-reading="'+key+'"] button').textContent==='In this draft',key);
  }
  assert.match(await at('spoken').innerText(),/4 of 4/);
  assert.equal(store.filmStage.voices(project).length,4);
  const pinned=await (await keep(pick)).json();
  assert.equal(store.filmStage.voices(project).length,4);
  assert.equal(Boolean(store.filmStage.articulation(project,pinned.version)),neural);
  await at('prepare').click();
  await at('build').locator('[name=label]').fill('Ferry voices');
  await at('build').locator('[name=includeLines]').check();
  await at('build').locator('button').click();
  await at('download').waitFor();
  await page.locator('[data-ip-mode=ready]').waitFor();
  const revision=new URL(page.url()).searchParams.get('revision');
  const html=await (await send(base+'/revisions/'+revision+'/play/export?format=html')).text();
  for(const value of [project,film.take,id,pinned.version,first.job,first.voice,fields.partner.id,fields.scopeId])
    assert.ok(!html.includes(value));
  assert.ok(html.includes('data-slot="say-choice"'));
  const saved=join(root,'performance.html');
  await writeFile(saved,html);
  await page.goto(origin+reopen);
  await page.locator('[data-ip-mode=ready]').waitFor();
  await item('choice').locator('audio').waitFor();
  assert.equal(await word('choice').inputValue(),talk.choice);
  const other=store.filmStage.firstScene(project,null,{id:randomUUID(),partner:'stand-in',plan});
  const different=base+'/actors/'+other.take+'/stage/'+other.id+'/inside';
  assert.equal((await send(different+'?reading='+id)).status,409);
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(saved).href);
  await at('skip').click();
  await at('talk').click();
  await at('repeat').waitFor();
  await at('promise').click();
  assert.equal(await at('line').innerText(),talk.choice);
  await at('away').click();await at('talk').click();
  await at('exchange').waitFor();
  assert.equal(await at('line').innerText(),talk.return);
  await at('away').click();
  await at('right').click();await at('choose').click();await at('result').waitFor();
  assert.deepEqual(errors,[]);
});

test('audition a specific screenplay cue with three specialists and keep the private draft out',
  { timeout: ollama ? 640000 : 125000 }, async t => {
  const { store, packets, send, post, scope, project, base, finish, browse, origin, cookie, neural } = await studio(t, true);
  const s = store.screenplays;
  const line = 'Meet me by the blue boat. Bring both lamps.';
  const body = ['She turns down the radio.', '@MIRA', '(whispering)', 'The stairs are wet.', '  '+line+'  ',
    '', '@TESS', 'Do not let them see you.', '', '@MIRA', line].join('\n');
  const entry = { key: randomUUID(), heading: 'EXT. JETTY - DAWN', body, notes: 'Private scene notes.', source: null };
  const revision = s.save(project, { id: randomUUID(), parent: null, fork: false, title: 'Under the bridge', scenes: [entry] });
  const decision = s.decide(project, { id: randomUUID(), prior: null, action: 'use', revision });
  const path = base + '/content/voice/auditions';
  const start = body.indexOf(line), end = start + line.length;
  const scriptCue = ['script', decision, entry.key, start, end].join('.');
  const target = path + '?scriptCue=' + scriptCue;
  const name = 'MIRA';
  const fields = { requestId: randomUUID(), scopeId: scope('mission'), voice: neural ? 'kokoro:af_sarah' : 'espeak:en-us',
    scriptCue, character: name, script: line, seconds: '3', intent: 'Hurry your friend without waking anyone on shore.' };
  const hidden = [entry.heading, entry.notes, 'Do not let them see you.', 'whispering', 'stairs are wet'];
  const prep = await (await send(target)).text();
  assert.ok(prep.includes('Screenplay v1') && prep.includes(line));
  for (const v of hidden) assert.ok(!prep.includes(v));
  const wrong = store.createProject({ title: 'Another project', media: 'game', creator: 'Test', description: 'Elsewhere' });
  assert.equal((await send(target.replace(project, wrong))).status, 409);
  assert.equal((await send(target.replace('.'+start+'.', '.'+(start+1)+'.'))).status, 409);
  assert.equal((await send(target + '&cardId=someone')).status, 400);
  for (const change of [{ character: 'TESS' }, { script: line.slice(2) }])
    assert.equal((await send(path, { ...fields,...change })).status, 409);
  let page;
  const errors = [];
  if (chrome) {
    page = await browse();
    page.on('pageerror', e => errors.push(e.message));
    const [key, value] = cookie.split('=');
    await page.context().addCookies([{ name: key, value, url: origin }]);
    await page.goto(origin + base + '/manuscript/screenplays?script=' + revision);
    const menu = page.locator('[data-sc-auditions]');
    await menu.locator('summary').click();
    const select = menu.locator('select');
    assert.equal(await select.locator('option').count(), 4);
    await select.selectOption('1');
    assert.equal(await menu.locator('a').getAttribute('href'), target);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await select.selectOption('3');
    assert.notEqual(await menu.locator('a').getAttribute('href'), target);
    await page.locator('[data-sc-body]').fill('A changed scene.');
    assert.ok(await menu.isHidden());
  }
  const draft = await post(path, fields);
  assert.equal(await post(path, fields), draft);
  const finished = await finish(draft);
  const id = draft.split('/').at(-1);
  const review = store.missions.auditions.read(project, id);
  const { A, B, advice, takes } = review;
  checkDirections({ A, B, advice }, neural ? 'kokoro' : 'espeak');
  assert.ok(review.script.current);
  assert.equal(review.request.scriptCue, scriptCue);
  assert.equal(finished.tasks.length, 5);
  assert.equal(review.replies.length, 3);
  for (const v of [...hidden, decision, scriptCue, entry.key]) assert.ok(!JSON.stringify(packets).includes(v));
  assert.equal(packets[0].comparison.line, line);
  assert.equal(review.script.link, base + '/manuscript/screenplays?script=' + revision + '#scene-' + entry.key + '.' + start + '.' + end);
  const changed = await stageReading({ store, project, base, page, origin, send, path, id, takes, body, scriptCue, line, recorded: neural || espeak, neural });
  if (neural || espeak) {
    t.diagnostic(finished.tasks.map(row => row.answer).join(' '));
    assert.notEqual(takes.A.sha256, takes.B.sha256);
    const res = await send(path + '/' + id + '/download', {});
    assert.equal(res.status, 200);
    const offline = await res.text();
    assert.ok(offline.includes(line));
    const text = offline.replace(/data:audio\/mpeg;base64,[^"]+/gu, '');
    for (const v of [...hidden, scriptCue, project, revision, name]) assert.ok(!text.includes(v));
  }
  if (page) {
    await page.goto(origin + path + '/' + id);
    await page.getByRole('link', { name: 'Screenplay v1' }).click();
    await page.waitForFunction(() => {
      const b = document.querySelector('[data-sc-body]');
      return b && b.selectionEnd > b.selectionStart;
    });
    assert.deepEqual(await page.locator('[data-sc-body]').evaluate(el => [el.selectionStart, el.selectionEnd]), [start, end]);
    assert.deepEqual(errors, []);
  }
  const pending = await post(path, { ...fields, requestId: randomUUID() });
  const stale = store.missions.details(project, pending.split('/').at(-1));
  s.decide(project, { id: randomUUID(), revision, prior: decision, action: 'withdraw' });
  await changed();
  assert.equal((await send(pending + '/authorize', { mode: 'mission', reviewed: stale.reviewKey })).status, 409);
  assert.equal((await send(target)).status, 409);
  assert.equal((await send(path, { ...fields, requestId: randomUUID() })).status, 409);
  assert.ok((await (await send(path + '/' + id)).text()).includes('Earlier production choice'));
});

test('Film stage keeps local dialogue scoped to the saved cast and approved screenplay selection',async t=>{
  const {store,project,base,send,scope,finish}=await studio(t);
  const {moonBoard}=await import('../src/moon/study.mjs');
  const s=store.screenplays;
  const body='Wait at the dock.\n\n@ROWAN\nThe water is green.\n\n@DRIVER\nIt was blue yesterday.\n\n@ROWAN\nThe water is green.';
  const scene={key:randomUUID(),heading:'EXT. COAST - DAY',body,notes:'Do not send this.',source:null};
  const revision=s.save(project,{id:randomUUID(),parent:null,fork:false,title:'The dock',scenes:[scene]});
  const decision=s.decide(project,{id:randomUUID(),prior:null,action:'use',revision});
  const board=store.chapterFilms.saveShort(project,{...moonBoard,id:randomUUID(),format:'landscape',frames1:'30',frames2:'60',frames3:'60'},
    ['script',decision,scene.key,0,body.length].join('.'));
  const {plan}=store.filmStage.fromBoard(project,'exact.'+board);
  const film=store.filmStage.firstScene(project,null,{id:randomUUID(),partner:'stand-in',plan,board:'exact.'+board});
  const {lines}=store.screenplays.dialogue(project,board);
  const url=base+'/actors/'+film.take+'/stage/'+film.id;
  const list=await (await send(url+'?readLines=list')).json();
  const actor={id:list.choices[0].id,pace:'steady'};
  const script=lines.map(({cue,text},i)=>({role:i===1?'b':'a',text,cue}));
  const data={requestId:randomUUID(),scopeId:scope('mission'),parts:{a:actor,b:actor},lines:script};
  const ask=v=>send(url+'?readLines=new',{data:JSON.stringify(v)});
  assert.equal((await ask({...data,scopeId:randomUUID()})).status,409);
  assert.equal((await ask({...data,parts:{a:actor,b:{...actor,id:'elevenlabs:paid'}}})).status,409);
  for(const bad of [[{...script[0],text:'Changed.'},script[1]],[...script,script[0]],Array(9).fill(script[1]),
    [script[0],{role:'b',text:'No.',notes:'Private'}],Array(6).fill({role:'a',text:'Too many.'}).concat(script[1])]){
    assert.ok([400,409].includes((await ask({...data,lines:bad})).status));
  }
  const {id}=await (await ask(data)).json();
  assert.equal((await (await ask(data)).json()).id,id);
  assert.equal((await ask({...data,lines:script.slice(0,2)})).status,409);
  const mission=base+'/missions/'+id;
  const draft=store.missions.details(project,id);
  assert.equal(draft.state,'draft');
  assert.equal(draft.tasks.length,3);
  for(const token of [scene.notes,scene.heading,'Wait at the dock.'])assert.ok(!JSON.stringify(draft).includes(token));
  assert.equal((await send(url+'/inside?reading='+id)).status,409);
  assert.equal((await send(url+'?readLines='+id+'&other=x')).status,409);
  const held=(await (await ask({...data,requestId:randomUUID()})).json()).id;
  const prior=store.missions.details(project,held);
  await finish(mission);
  const get=async()=>await (await send(url+'?readLines='+id)).json();
  const heard=await get();
  assert.deepEqual(heard.readings.map(row=>row.key),['a','b','a2']);
  assert.ok(heard.readings.every(row=>row.job));
  assert.ok((await (await send(mission)).text()).includes('/stage/'+film.id+'#read-lines-'+id));
  assert.equal(store.filmStage.voices(project).length,0);
  const row=heard.readings[0],pick={id,key:row.key,job:row.job,line:row.line};
  const keep=v=>send(url+'?readLines=keep',{data:JSON.stringify(v)});
  assert.equal((await keep({...pick,key:'a2'})).status,409);
  assert.equal((await keep({...pick,line:'New words'})).status,409);
  s.decide(project,{id:randomUUID(),revision,prior:decision,action:'withdraw'});
  assert.equal((await get()).stale,true);
  assert.equal((await keep(pick)).status,409);
  assert.equal((await send(base+'/missions/'+held+'/authorize',{mode:'mission',reviewed:prior.reviewKey})).status,409);
  assert.equal((await ask({...data,requestId:randomUUID()})).status,409);
  const yolo={requestId:randomUUID(),scopeId:scope('yolo'),parts:{a:actor},lines:[{role:'a',text:'Walk with me.'}]};
  const automatic=await (await ask(yolo)).json();
  assert.equal(store.missions.details(project,automatic.id).state,'ready');
  assert.equal(store.filmStage.open(project,film.take,film.id).plan.sound,undefined);
});

test('record a whole Film stage exchange, listen, cut to each reply and undo as one edit',
  {skip:!chrome||(!espeak&&!process.env.GAMEBRAIN_TEST_KOKORO_PYTHON),timeout:240000},async t=>{
    const {store,project,base,scope,finish,browse,origin,cookie,neural,send}=await studio(t,true);
    const {coverage,shot}=await import('../src/figure/stage.mjs');
    const plan={...coverage(true),shots:[shot('stage',14)]};
    const words=['You left the porch light on.','For your brother.','He lives here now.'];
    const {moonBoard}=await import('../src/moon/study.mjs');
    const body='@PIP\n'+words[0]+'\n\n@MOSS\nIt was dark.\n\n@PIP\n'+words[2];
    const script={key:randomUUID(),heading:'EXT. PORCH - NIGHT',body,notes:'Keep the actor waiting.',source:null};
    const revision=store.screenplays.save(project,{id:randomUUID(),parent:null,fork:false,title:'At home',scenes:[script]});
    const decision=store.screenplays.decide(project,{id:randomUUID(),prior:null,action:'use',revision});
    const board=store.chapterFilms.saveShort(project,{...moonBoard,id:randomUUID(),format:'landscape',frames1:'30',frames2:'60',frames3:'60'},
      ['script',decision,script.key,0,body.length].join('.'));
    const film=store.filmStage.firstScene(project,null,{id:randomUUID(),partner:'stand-in',plan,board:'exact.'+board});
    const target=base+'/actors/'+film.take+'/stage/',scene=target+film.id;
    scope('mission');
    const page=await browse();
    const [name,value]=cookie.split('='),errors=[];
    await page.context().addCookies([{name,value,url:origin}]);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',res=>{if(res.status()>=400)errors.push([res.url(),res.status()]);});
    page.setDefaultTimeout(17000);
    const at=k=>page.locator('[data-fs-'+k+']'),get=k=>page.locator('[data-tr-'+k+']');
    const ready=()=>page.locator('[data-film-stage]:not([inert])').waitFor();
    const frame=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
      [...document.querySelectorAll('dialog[open]')].every(node=>node.scrollWidth<=node.clientWidth+1));
    await page.goto(origin+scene);
    await ready();
    await at('tab="voices"').click();
    await at('table-open').click();
    await get('voice="a"').selectOption(neural?'kokoro:af_sarah':'espeak:en-us');
    await get('voice="b"').selectOption(neural?'kokoro:am_michael':'espeak:en-gb');
    await get('all').click();
    await get('lines').locator('textarea').nth(1).fill(words[1]);
    assert.ok(await frame());
    await get('run').click();
    await get('mission').waitFor();
    const path=await get('mission').getAttribute('href'),id=path.split('/').at(-1);
    const before=store.missions.details(project,id);
    assert.equal(before.state,'draft');
    assert.equal(before.tasks.length,3);
    assert.equal(store.filmStage.voices(project).length,0);
    await finish(path);
    await get('refresh').click();
    const past=store.missions.auditions.previousVoices(project);
    assert.equal(past.length,2);
    assert.ok(past.every(p=>p.kind==='Film stage'&&p.name));
    const audio=get('tracks').locator('audio');
    await audio.nth(2).waitFor();
    assert.ok(await audio.nth(1).evaluate(async a=>{await a.play();a.pause();return a.duration>0;}));
    await page.goto('about:blank');
    await page.goto(origin+scene+'#read-lines-'+id);
    await audio.nth(2).waitFor();
    assert.ok(await get('use').isDisabled());
    assert.match(await get('fit').innerText(),/last line ends/u);
    await get('camera').selectOption('speakers');
    await get('gap').selectOption('3');
    assert.ok(await frame());
    assert.equal(store.filmStage.voices(project).length,0);
    await get('use').click();
    await at('wave').waitFor();
    assert.equal(await at('jump').count(),3);
    assert.equal(store.filmStage.voices(project).length,3);
    await at('undo').click();
    assert.equal(await at('jump').count(),1);
    assert.ok(await at('wave').isHidden());
    await at('redo').click();
    await at('wave').waitFor();
    await at('save').click();
    await page.waitForURL(u=>u.pathname.startsWith(target)&&u.pathname!==scene);
    const saved=store.filmStage.open(project,film.take,new URL(page.url()).pathname.split('/').at(-1));
    const {readings}=await (await send(scene+'?readLines='+id)).json();
    assert.deepEqual(readings.map(row=>row.line),words);
    assert.deepEqual(saved.plan.shots.map(x=>x.view),['a','b','a']);
    let atFrame=0;
    for(const row of readings){
      const line=saved.plan.sound[row.key];
      assert.equal(line.at,atFrame);
      assert.ok(!JSON.stringify(saved.plan).includes(row.line));
      if(neural)assert.ok(line.speech);
      atFrame+=Math.ceil(row.ms*24/1000)+3;
    }
    assert.equal(saved.frames,atFrame-3);
    if(filmPrinting){
      await ready();
      await at('wave').waitFor();
      await at('render').click();
      await at('download').waitFor({timeout:110000});
      await at('cut').click();
      await at('subtitles').waitFor();
      const cutPath=new URL(await at('subtitles').getAttribute('href'),origin).pathname;
      const cut=cutPath.split('/').at(-1);
      await at('subtitles').click();
      const captions=page.locator('#captions'),dialogue=captions.locator('[data-spoken-cues]');
      const field=captions.locator('[name="cues"]'),use=dialogue.locator('[data-use-speech]');
      await use.waitFor();
      const expected=store.content.stageCaptions(project,cut);
      assert.equal(expected.count,3);
      assert.deepEqual(expected.text.split('\n\n').map(part=>part.split('\n')[1]),words);
      assert.equal(await dialogue.locator('textarea').inputValue(),expected.text);
      assert.ok(await frame());
      await field.fill('Keep this edit.');
      await use.click();
      assert.equal(await field.inputValue(),expected.text);
      assert.equal(store.content.captionTrack(project,cut),null);
      await dialogue.locator('[data-restore]').click();
      assert.equal(await field.inputValue(),'Keep this edit.');
      await use.click();
      const edited=expected.text.replace('He lives here now.','He lives here now!');
      await field.fill(edited);
      assert.ok(await dialogue.locator('[data-restore]').isHidden());
      const save=captions.getByRole('button',{name:'Save captions'});
      await Promise.all([page.waitForEvent('framenavigated',{predicate:f=>f===page.mainFrame()}),save.click()]);
      const track=store.content.captionTrack(project,cut);
      assert.equal(track.cues.at(-1).text,'He lives here now!');
      assert.deepEqual(track.cues.map(v=>v.start),readings.map(row=>Math.round(saved.plan.sound[row.key].at*1000/24)));
      const files=[];
      for(const type of ['srt','vtt']){
        const link=await captions.locator('a[download="captions.'+type+'"]').getAttribute('href');
        const file=await send(link);
        assert.equal(file.status,200);
        const content=await file.text();
        assert.ok(content.includes('He lives here now!'));
        assert.ok(content.startsWith(type==='srt'?'1\r\n00:00:00,000':'WEBVTT'));
        for(const secret of [project,board,id,'MOSS','PIP',script.notes,'It was dark.'])assert.ok(!content.includes(secret));
        files.push(link);
      }
      const check=()=>store.content.stageCaptions(project,cut);
      const post=key=>send(cutPath+'/captions',{fromStage:key,cues:edited,label:'Dialogue',language:'en'});
      assert.equal((await post(expected.key)).status,409);
      const second=check();
      const clips=store.content.details(project,cut).clips;
      store.content.moveClip(project,cut,clips[1].id,'up');
      const reordered=check();
      assert.equal((await post(second.key)).status,409);
      assert.deepEqual(reordered.text.split('\n\n').map(part=>part.split('\n')[1]),[words[1],words[0],words[2]]);
      await page.reload();
      await use.click();
      const correction=reordered.text.replace('your brother','your brother, Sam');
      await field.fill(correction);
      store.screenplays.decide(project,{id:randomUUID(),revision,prior:decision,action:'withdraw'});
      await save.click();
      await captions.locator('[data-recheck]').waitFor();
      assert.equal(await field.inputValue(),correction);
      assert.deepEqual(errors.splice(0),[[origin+cutPath+'/captions',409]]);
      assert.equal((await post(reordered.key)).status,409);
      assert.equal(check().count,1);
      assert.equal(check().manual,2);
      assert.ok(check().text.includes(words[1]));
      assert.deepEqual(store.content.captionTrack(project,cut),track);
      store.content.setCaptions(project,cut,{cues:expected.text,label:'Revised',language:'en'});
      for(const path of files)assert.equal((await send(path)).status,409);
    }
    assert.deepEqual(store.filmStage.open(project,film.take,film.id).plan,plan);
    assert.deepEqual(errors,[]);
  });

test('arranging a table read protects existing lines and camera timing until an explicit change',async()=>{
  const {arrangeReading,placeReading}=await import('../src/figure/stage-arrange.mjs');
  const {coverage,shot}=await import('../src/figure/stage.mjs');
  const {voiceFor}=await import('../src/figure/stage-voice.mjs');
  const {cueFor}=await import('../src/figure/stage-cues.mjs');
  const plan={...coverage(true),shots:[shot('stage',51)],sound:{a:voiceFor(randomUUID(),1)},cues:[cueFor('step',12,51)]};
  const cues=[{key:'a',job:'a',ms:1001},{key:'b',job:'b',ms:2000}];
  const pins=new Map(cues.map(({key})=>[key,{key,version:randomUUID(),speech:key==='b'}]));
  const before=structuredClone(plan);
  assert.throws(()=>arrangeReading(plan,true,cues),/last line ends/);
  assert.throws(()=>arrangeReading(plan,true,cues,{camera:'speakers',start:4}),/beginning/);
  assert.throws(()=>arrangeReading(plan,false,cues),/cast/);
  assert.throws(()=>arrangeReading(plan,true,[]),/one finished/);
  const fit=arrangeReading(plan,true,cues,{camera:'extend',start:10,gap:6});
  assert.deepEqual(fit.placements.map(row=>[row.slot,row.at]),[['a2',10],['b',41]]);
  assert.equal(fit.duration,89);
  const combined=placeReading(fit,true,pins);
  assert.deepEqual(combined.sound.a,plan.sound.a);
  assert.equal(combined.sound.a2.version,pins.get('a').version);
  assert.equal(combined.sound.b.speech,true);
  assert.equal(combined.shots[0].frames,89);
  const replace=arrangeReading(plan,true,cues,{camera:'speakers',replace:true});
  assert.equal(placeReading(replace,true,pins).sound.a.version,pins.get('a').version);
  assert.deepEqual(replace.plan.shots.map(s=>s.frames),[31,48]);
  assert.deepEqual(replace.plan.cues,plan.cues);
  for(const ms of [10001,20001,24000]){
    const {plan:replaced,duration}=arrangeReading(plan,true,[{...cues[0],ms}],{camera:'speakers'});
    assert.equal(duration,Math.ceil(ms*24/1000));
    assert.ok(replaced.shots.every(shot=>shot.frames>=3&&shot.frames<=240));
  }
  assert.throws(()=>arrangeReading(plan,true,[{...cues[0],ms:24001}],{camera:'speakers'}),/of 576/);
  assert.deepEqual(plan,before);
});

test('spoken captions follow complete spans through repeated shots, overlaps and unrelated footage',async()=>{
  const {spokenCues}=await import('../src/figure/stage-subtitles.mjs');
  const {parseCaptions}=await import('../src/captions.mjs');
  const clip=(version_id,start_ms,end_ms)=>({version_id,start_ms,end_ms});
  const v=(at,more={})=>({version:'speech',volume:90,at,length:0,trim:0,...more});
  const scenes=new Map([['movie',{frames:96,sound:{a:v(6),b:v(12),a2:v(30,{length:5}),a3:v(56,{volume:0}),
    b2:v(38,{trim:2}),b3:v(55,{version:'upload'}),b4:v(85)}}]]);
  const read=id=>id==='speech'?{ms:700,text:'A little rain.'}:null;
  const answer=spokenCues([clip('title',0,700),clip('movie',0,500),clip('movie',500,4000),
    clip('movie',250,1200),clip('movie',700,900)],scenes,read);
  assert.equal(answer.count,4);
  assert.equal(answer.unrelated,1);
  assert.equal(answer.manual,1);
  assert.equal(answer.partial,5);
  assert.deepEqual(parseCaptions({label:'Film',language:'en',cues:answer.text}).cues.map(({start,end})=>[start,end]),
    [[950,1650],[1200,1900],[4700,5400],[4950,5650]]);
  assert.equal(spokenCues([clip('movie',0,200)],scenes,read),null);
  const long=spokenCues(Array(32).fill(clip('movie',0,4000)),scenes,()=>({ms:700,text:'a'.repeat(420)}));
  assert.ok(long.full);
  assert.equal(long.text,'');
});

test('audition one saved quest reply, perform two local takes and bring one back to that turn',
  {timeout:ollama?620000:135000},async t=>{
    const {initial}=await import('../src/quest/track.mjs');
    const {store,project,base,scope,send,post,finish,packets,neural,browse,origin,cookie,libraryFiles}=await studio(t,true);
    const level=randomUUID(),voice=neural?'kokoro:af_sarah':'espeak:en-us';
    const line='Come back before the lamps go out.';
    const secret='The key is in a hollow stair.';
    const data={...initial,keeper:'Ivy',refusal:line,aLine:secret};
    const draft={id:level,previous:null,data,sources:[],workflow:null,copied:null};
    store.levels.save(project,draft);
    const url=base+'/levels/'+level,path=base+'/content/voice/auditions';
    const cue=level+'.refused';
    const form={requestId:randomUUID(),scopeId:scope('mission'),character:'Ivy',script:line,questCue:cue,
      seconds:'3',intent:'Get the traveller home without admitting you fear the dark.',voice};
    assert.equal((await send(path+'?questCue='+level+'.invite')).status,409);
    const other=store.createProject({media:'game',title:'Elsewhere',creator:'Studio',description:'A different road.'});
    assert.equal((await send('/studio/projects/'+other+'/content/voice/auditions?questCue='+cue)).status,409);
    for(const changes of [{script:'Different line.'},{character:'Other person'},{cardId:'other'},
      {scriptCue:'also'},{questCue:level+'.constructor'}])
      assert.equal((await send(path,{...form,...changes})).status,409);
    const page=chrome&&await browse(),errors=[];
    const q=k=>page.locator('[data-q-'+k+']');
    if(page){
      page.on('pageerror',e=>errors.push(e.message));
      page.setDefaultTimeout(11000);
      const [name,value]=cookie.split('=');
      await page.context().addCookies([{name,value,url:origin}]);
      await page.goto(origin+url);
      await q('action="maker"').click();await q('action="decline"').click();
      await q('direct').locator('summary').click();await q('cue').selectOption('refused');
      await q('spoken').fill('Not saved');
      assert.ok(await q('ask-voice').isHidden());
      await q('spoken').fill(line);
      await q('ask-voice').click();
      await page.waitForURL(origin+path+'?questCue='+cue);
      assert.equal(await page.locator('[name="questCue"]').inputValue(),cue);
      assert.equal(await page.locator('[name="script"]').inputValue(),line);
      assert.ok(!await page.content().then(s=>s.includes(secret)));
    }
    const mission=await post(path,form),id=mission.split('/').at(-1),review=path+'/'+id;
    assert.equal(await post(path,form),mission);
    assert.equal((await send(review+'/quest',{pick:'B',takeId:'wrong'})).status,409);
    const newer=store.levels.save(project,{...draft,id:randomUUID(),previous:level,data:{...data,refusal:'Take the lantern.'}});
    const done=await finish(mission);
    assert.equal(done.tasks.length,5);
    const {takes,quest,request,advice}=store.missions.auditions.read(project,id);
    assert.equal(quest.link,url+'#reply/refused');
    assert.equal(request.line,line);assert.equal(quest.version,1);
    assert.ok(advice.check);
    assert.notEqual(takes.A.sha256,takes.B.sha256);
    for(const hidden of [secret,level,cue,'Take the lantern.'])assert.ok(!JSON.stringify(packets).includes(hidden));
    assert.equal((await send(review+'/quest',{pick:'A',takeId:takes.B.id})).status,409);
    if(!chrome||!neural&&!espeak)return;
    await page.goto(origin+review);
    const b=page.locator('[data-take="B"]');
    await b.locator('summary').click();
    await b.getByRole('button',{name:'Pin B and return to the reply'}).click();
    await q('studio').waitFor();
    const version=page.url().split('/').at(-1);
    assert.ok(page.url().startsWith(origin+url+'#reply/refused/'));
    await q('load-take').click();await q('take').waitFor();
    assert.equal(await q('readings').inputValue(),version);
    assert.equal(await q('mix').inputValue(),'');
    assert.equal(await q('cue').inputValue(),'refused');
    assert.equal(await q('spoken').inputValue(),line);
    assert.equal(await q('count').innerText(),'Turn 2');
    assert.equal(store.filmStage.voice(project,version).sha256,takes.B.sha256);
    const marks=store.filmStage.articulation(project,version);
    assert.equal(!!marks,neural);
    await q('in').fill('0.02');
    await page.evaluate(()=>document.querySelector('[data-lv-game]').addEventListener('gb-quest-voice',({detail})=>{
      if(!detail.read)return;
      window.performanceWidths=[];
      const record=()=>{window.performanceWidths.push(detail.width());if(detail.elapsed()<2)requestAnimationFrame(record);};
      record();
    }));
    await q('hear-take').click();
    await page.waitForFunction(()=>window.performanceWidths?.length>3);
    if(neural)await page.waitForFunction(()=>window.performanceWidths.some(w=>w<95||w>102));
    else assert.ok(await page.evaluate(()=>window.performanceWidths.every(w=>w===100)));
    await q('pin-voice').click();await q('studio').waitFor({state:'hidden'});
    const kept=await q('mix').inputValue();
    assert.ok(kept&&kept!==version);
    await page.locator('[data-lv-fork]').click();
    await page.waitForURL(u=>u.pathname!==url);
    const fork=store.levels.open(project,page.url().split('/').at(-1));
    assert.equal(fork.sounds[0].event,'say-refused');
    assert.equal(fork.sounds[0].version,kept);
    const {gameSounds}=await import('../src/levels/sound-cues.mjs');
    const clips=await gameSounds(store,project,fork,libraryFiles,()=>{});
    assert.equal(!!clips.lips,neural);
    if(neural){
      const {questFiles}=await import('../src/quest/kit.mjs');
      const {opening,width}=clips.lips[0];
      assert.ok(width.some(w=>w<90)&&width.some(w=>w>100));
      assert.ok(!JSON.stringify(clips.lips).includes(marks));
      const {profile}=await questFiles({...fork,sounds:clips});
      assert.deepEqual(profile.widths['cue-1.wav'],width);
      assert.deepEqual(profile.speech['cue-1.wav'],opening);
      // Two 20 ms cuts amount to almost a whole picture. Rounding each
      // edit separately would leave the first picture in the wrong place.
      const copy=await send(base+'/levels?replyAudio=review',{version:kept,line});
      assert.ok(copy.headers.get('X-GameBrain-Mouth').startsWith('960.'));
      const again=await send(base+'/levels?replyAudio=keep',{version:kept,line,start:960,end:24000,title:'Closer',
        digest:copy.headers.get('X-GameBrain-Recording')});
      assert.equal(again.status,200);
      const nested=(await again.json()).versionId;
      assert.equal(store.filmStage.articulation(project,nested),marks.slice(1,13));
      store.library.pin(other,store.library.soundEditSource(project,kept).asset_id,kept);
      assert.equal(store.filmStage.articulation(other,kept),undefined);
      store.library.unpin(project,version);
      assert.deepEqual(await gameSounds(store,project,fork,libraryFiles,()=>{}),clips);
    }
    assert.equal(fork.data.refusal,line);
    assert.equal(store.levels.open(project,newer.id).data.refusal,'Take the lantern.');
    assert.deepEqual(errors,[]);
  });

test('the quest cast binds each local voice to the saved role, scene and current scope',async t=>{
  const {initial}=await import('../src/quest/track.mjs');
  const {store,project,base,send,scope,finish}=await studio(t);
  const draft={id:randomUUID(),previous:null,copied:null,workflow:null,sources:[],data:initial};
  const record=store.levels.save(project,draft);
  const endpoint=base+'/levels/'+record.id+'?castReplies=';
  const voices=await (await send(endpoint+'voices')).json();
  const part={id:voices.choices[0].id,pace:'steady'};
  const body={scopeId:scope('mission'),requestId:randomUUID(),parts:{keeper:part,ally:part},keys:['offer','refused','joined']};
  const request=(value,path=endpoint)=>send(path+'start',{data:JSON.stringify(value)});
  for(const patch of [{keys:[]},{keys:['offer','refused','joined','offer']},{keys:['constructor']},
    {keys:['offer','invite']},{keys:['offer','welcome']},{lines:['Change the offer']},
    {parts:{keeper:part}},{parts:{keeper:{id:'elevenlabs:PaidVoice12345',pace:'steady'},ally:part}}])
    assert.ok([400,409].includes((await request({...body,...patch})).status));
  const {id}=await (await request(body)).json();
  assert.equal((await (await request(body)).json()).id,id);
  assert.equal((await request({...body,keys:['refused','joined']})).status,409);
  const older=store.missions.details(project,id);
  assert.equal(older.state,'draft');
  const scopeId=scope('yolo');
  assert.throws(()=>store.missions.authorize(project,id,'mission',older.reviewKey));
  const next=store.levels.save(project,{...draft,id:randomUUID(),previous:record.id,data:{...initial,favor:1}});
  const path=base+'/levels/'+next.id+'?castReplies=';
  assert.equal((await send(path+id)).status,409);
  const {replies}=await import('../src/quest/replies.mjs');
  const batch=await request({...body,scopeId,requestId:randomUUID(),keys:Object.keys(replies)},path);
  assert.equal(batch.status,200);
  const result=(await batch.json()).id;
  const ready=store.missions.details(project,result);
  assert.equal(ready.state,'ready');
  assert.equal(ready.tasks.length,9);
  assert.ok(ready.tasks.every(row=>row.agent_id===voiceSpecialist.id&&row.action==='render'));
  await finish(base+'/missions/'+result,false);
  const rows=(await (await send(path+result)).json()).readings;
  assert.equal(rows.length,9);assert.ok(rows.every(row=>row.job));
  assert.equal(rows.find(row=>row.key==='welcome').who,initial.ally);
  assert.equal(store.filmStage.voices(project).length,0);
});

test('listen to the quest cast on a phone and add selected readings to a draft together',
  {skip:!chrome||(!espeak&&!process.env.GAMEBRAIN_TEST_KOKORO_PYTHON),timeout:156000},async t=>{
  const {initial}=await import('../src/quest/track.mjs');
  const {store,project,base,send,scope,finish,neural,browse,origin,cookie}=await studio(t,true);
  const data={...initial,offer:'Which promise will you keep?',refusal:'Take the lamp. It gets dark early.',
    joinedLine:'Then let me walk with you.'};
  const draft={id:randomUUID(),previous:null,copied:null,workflow:null,sources:[],data};
  const record=store.levels.save(project,draft);
  const url=base+'/levels/'+record.id;
  scope('mission');
  const page=await browse(),errors=[];
  page.on('pageerror',err=>errors.push(err.message));page.setDefaultTimeout(12000);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:origin}]);
  const q=k=>page.locator('[data-q-'+k+']'),c=k=>q('cast-'+k);
  const pick=key=>c('script').locator('input[value="'+key+'"]');
  await page.goto(origin+url);
  await q('action="maker"').click();await q('action="decline"').click();
  await q('direct').locator('summary').click();await q('company').click();
  await c('select').waitFor();
  assert.equal(await pick('welcome').count(),0);
  assert.ok(await pick('invite').isDisabled());
  await c('keeper').selectOption(neural?'kokoro:af_sarah':'espeak:en-us');
  await c('ally').selectOption(neural?'kokoro:am_michael':'espeak:en-gb');
  await c('ally-pace').selectOption('measured');
  await c('none').click();
  assert.ok(await c('start').isDisabled());
  for(const key of ['offer','refused','joined'])await pick(key).check();
  assert.equal(await c('start').innerText(),'Prepare 3 replies');
  await c('start').click();await c('mission').waitFor();
  const path=await c('mission').getAttribute('href'),id=path.split('/').at(-1);
  const newer=store.levels.save(project,{...draft,previous:record.id,id:randomUUID(),data:{...data,refusal:'Leave the light.'}});
  const detail=await finish(path);
  assert.equal(detail.tasks.length,3);
  assert.ok((await (await send(path)).text()).includes(url+'#cast/'+id));
  const endpoint=url+'?castReplies=';
  const read=await (await send(endpoint+id)).json();
  assert.deepEqual(read.readings.map(row=>row.line),[data.offer,data.refusal,data.joinedLine]);
  const [{job},second]=read.readings;
  const keep=picks=>send(endpoint+'keep',{data:JSON.stringify({id,picks})});
  assert.equal((await keep([{key:'offer',job:second.job}])).status,409);
  assert.equal((await keep([{key:'offer',job},{key:'offer',job}])).status,409);
  assert.equal((await send(base+'/levels/'+newer.id+'?castReplies='+id)).status,409);
  assert.equal(store.filmStage.voices(project).length,0);
  await c('refresh').click();await c('all').waitFor();
  const item=k=>c('results').locator('[data-performance="'+k+'"]');
  assert.ok(await c('room').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await c('all').click();
  await page.waitForFunction(()=>document.querySelector('[data-performance="refused"] audio').currentTime>0);
  await c('all').click();
  await item('offer').locator('input').uncheck();
  assert.equal(await c('keep').innerText(),'Pin & use 2 replies');
  await c('keep').click();await c('room').waitFor({state:'hidden'});
  assert.equal(await q('count').innerText(),'Turn 2');
  assert.equal(await q('cue').inputValue(),'refused');
  const spoken=await q('mix').inputValue();
  assert.ok(spoken);assert.equal(store.filmStage.voices(project).length,4);
  assert.ok(!store.levels.open(project,record.id).sounds);
  await q('company').click();await pick('refused').waitFor();
  assert.ok(!await pick('refused').isChecked()&&await pick('offer').isChecked());
  await c('history').click();await item('offer').locator('button').click();
  await q('studio').waitFor();await q('load-take').click();await q('take').waitFor();
  assert.equal(await q('spoken').inputValue(),data.offer);
  await q('redo').click();await q('mic-exit').click();
  await page.locator('[data-lv-fork]').click();await page.waitForURL(u=>u.pathname!==url);
  const saved=store.levels.open(project,page.url().split('/').at(-1));
  assert.deepEqual(saved.sounds.map(r=>r.event),['say-joined','say-refused']);
  assert.equal(saved.sounds[1].version,spoken);
  assert.equal(store.levels.open(project,newer.id).data.refusal,'Leave the light.');
  await page.goto(origin+url+'#cast/'+id);
  await c('all').waitFor();
  assert.equal(await c('recent').inputValue(),id);
  assert.deepEqual(errors,[]);
});

test('a private reading records exact chapter offsets, rechecks authority and never approves prose',async t=>{
  const {store,project,base,send,scope,finish}=await studio(t);
  const body='🌑\nFirst. Second. Third. Fourth. Fifth. Last.';
  const chapter=store.manuscript.save(project,{id:randomUUID(),parent:null,body,title:'Lamp room'});
  const url=base+'/manuscript/'+chapter.id+'/listen';
  const parts=[{name:'Narrator',id:'espeak:en-us',pace:'steady'}];
  const lines=[...body.matchAll(/[A-Za-z]+\./gu)].map(m=>[m.index,m.index+m[0].length,0]);
  const main={requestId:randomUUID(),scopeId:scope('mission'),parts,lines};
  const start=params=>send(url,{data:JSON.stringify({...main,...params})});
  for(const changes of [{script:'Not in this version.'},{parts:[{...parts[0],id:'elevenlabs:SomeVoice123'}]},
    {parts:[...parts,...parts]},{parts:[{...parts[0],name:'  '}]},{lines:[[1,3,0]]},{lines:[]},
    {lines:[[3,9,1]]},{lines:lines.slice().reverse()},{lines:[lines[0],lines[3]]},
    {lines:[[3,8,0],[7,12,0]]},{lines:[[3,2000,0]]},{lines:[[3,9,0,'secret']]}])
    assert.ok([400,409].includes((await start(changes)).status));
  const result=await start({});
  assert.equal(result.status,200);
  const {id}=await result.json();
  assert.equal((await (await start({})).json()).id,id);
  assert.equal((await start({lines:lines.slice(0,2)})).status,409);
  const download=url+'?download='+id;
  const options={gap:'0',title:''};
  assert.equal((await send(download,options)).status,409);
  assert.equal((await send(download,{...options,gap:'-5'})).status,400);
  assert.equal((await send(download,{...options,job:randomUUID()})).status,400);
  assert.equal((await send(download,{...options,title:'A\nB'})).status,400);
  const draft=store.missions.details(project,id);
  assert.equal(draft.state,'draft');
  const scopeId=scope('yolo');
  assert.throws(()=>store.missions.authorize(project,id,'mission',draft.reviewKey));
  const response=await start({scopeId,requestId:randomUUID()});
  const auto=(await response.json()).id;
  const run=await finish(base+'/missions/'+auto,false);
  assert.equal(run.tasks.length,6);
  const reading=await (await send(url+'?reading='+auto)).json();
  assert.deepEqual(reading.lines,lines);
  assert.ok(reading.readings.every((r,i)=>r.job&&r.line===body.slice(...lines[i].slice(0,2))));
  assert.equal(store.manuscript.open(project,chapter.id).accepted,null);
  assert.equal(store.filmStage.voices(project).length,0);
  assert.equal((await send(base+'/content/voice/auditions/'+auto)).status,404);
  const elsewhere=store.createProject({title:'Elsewhere',description:'Another project.',media:'content',creator:'Studio'});
  assert.equal((await send(url.replace(project,elsewhere)+'?reading='+auto)).status,404);
});

test('hear a selected draft in two voices and find the exact quote after a newer chapter is approved',
  {skip:!chrome||(!espeak&&!process.env.GAMEBRAIN_TEST_KOKORO_PYTHON),timeout:160000},async t=>{
  const {store,project,base,send,scope,finish,origin,cookie,neural,browse,root}=await studio(t,true);
  const title='The Night Ferry';
  const phrase='The rope slipped through her fingers. “Let it go.”';
  const body='The note under the door was unsigned.\n'+phrase+'\nShe remembered the warning.\n'+phrase;
  const a=body.lastIndexOf(phrase),b=a+phrase.length;
  const chapter=store.manuscript.save(project,{id:randomUUID(),parent:null,title,body});
  const path=base+'/manuscript/'+chapter.id,url=path+'/listen';
  scope('mission');
  const page=await browse(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(13000);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:origin}]);
  await page.goto(origin+path+'#words-'+a+'-'+b);
  const n=id=>page.locator('[data-na-'+id+']');
  await page.getByRole('link',{name:'Hear selected words'}).click();
  await n('lines').locator('li').first().waitFor();
  assert.equal(await n('lines').locator('li').count(),2);
  assert.ok(!await n('lines').innerText().then(s=>s.includes('unsigned')));
  await n('add').click();
  await page.getByLabel('Name of voice 2').fill('Boatswain');
  await page.locator('[data-part="0"]').selectOption(neural?'kokoro:af_sarah':'espeak:en-us');
  await page.locator('[data-part="1"]').selectOption(neural?'kokoro:am_michael':'espeak:en-gb');
  await page.locator('[data-tempo="1"]').selectOption('measured');
  await page.getByLabel('Speaker for line 2').selectOption('1');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const payload=page.waitForRequest(r=>r.method()==='POST'&&r.url()===origin+url);
  await n('start').click();
  assert.ok(!(await payload).postData().includes('unsigned'));
  await n('mission').waitFor();
  const mission=await n('mission').getAttribute('href');
  const id=mission.split('/').at(-1);
  const next=store.manuscript.save(project,{id:randomUUID(),parent:chapter.id,title,body:'The ferry never sailed.'});
  const approved=store.manuscript.decide(project,{id:randomUUID(),revision:next.id,prior:null,action:'approve'});
  assert.ok((await (await send(mission)).text()).includes(url+'#reading/'+id));
  const completed=await finish(mission);
  assert.ok(!JSON.stringify(completed.tasks).includes('unsigned'));
  assert.equal((await send(base+'/manuscript/'+next.id+'/listen?reading='+id)).status,409);
  await n('refresh').click();await n('play').waitFor();
  assert.match(await n('quote').innerText(),/^The rope/);
  await n('play').click();
  await page.waitForFunction(()=>document.querySelector('[data-na-now]').textContent.includes('Boatswain'));
  assert.equal(await n('quote').innerText(),'“Let it go.”');
  const mark=body.lastIndexOf('“');
  assert.equal(await n('source').getAttribute('href'),path+'#words-'+mark+'-'+b);
  const other=base+'/manuscript/'+next.id+'/listen?download='+id;
  assert.equal((await send(other,{title,gap:'350'})).status,409);
  await n('export').locator('summary').click();
  await page.getByLabel('Optional title').fill(title);
  await page.getByLabel('Pause between lines').selectOption('350');
  const saving=page.waitForEvent('download');
  await page.getByRole('button',{name:'Download reading'}).click();
  const saved=await saving,file=join(root,'reading.html');
  assert.equal(saved.suggestedFilename(),'GameBrain-reading.html');
  await saved.saveAs(file);
  const contents=await readFile(file,'utf8');
  for(const hidden of ['unsigned','warning','Boatswain','Weather Signal',chapter.id,id,project,'af_sarah'])
    assert.ok(!contents.includes(hidden));
  const requests=[];
  const reader=await page.context().browser().newPage();
  reader.on('request',r=>{if(!/^(file|data):/u.test(r.url()))requests.push(r.url().slice(0,100));});
  reader.on('pageerror',e=>errors.push(e.message));
  reader.setDefaultTimeout(7000);
  await reader.setViewportSize({width:320,height:690});
  await reader.goto(pathToFileURL(file).href);
  await reader.locator('#play').waitFor();
  assert.equal(await reader.title(),title);
  assert.ok(await reader.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const {readings}=await (await send(url+'?reading='+id)).json();
  const cues=reader.locator('[data-time]');
  assert.equal(await cues.count(),2);
  const second=readings[0].ms+350;
  assert.equal(Number(await cues.last().getAttribute('data-time')),second);
  await cues.last().click();
  await reader.waitForFunction(()=>!document.querySelector('audio').paused);
  assert.equal(await cues.last().getAttribute('aria-current'),'true');
  await reader.locator('#prev').click();
  assert.equal(await cues.first().getAttribute('aria-current'),'true');
  await reader.locator('#speed').selectOption('1.25');
  await reader.waitForFunction(()=>document.querySelector('audio').ended);
  assert.equal(await cues.last().getAttribute('aria-current'),'true');
  const buttons=reader.locator('footer a');
  const files=[];
  for(const button of await buttons.all()){
    const next=reader.waitForEvent('download');
    await button.click();
    const download=await next;
    files.push(await readFile(await download.path()));
  }
  const [mp3,vtt,srt,words]=files;
  assert.ok(mp3.length>2000);
  const {decodeVoice}=await import('../src/voice-audio.mjs');
  const mix=join(root,'offline.mp3');
  await writeFile(mix,mp3);
  const pcm=await decodeVoice(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',mix);
  assert.ok(Math.abs(pcm.length/2/44.1-second-readings[1].ms)<=1);
  const quiet=Math.ceil((readings[0].ms+1)*44.1);
  assert.equal(pcm.subarray((quiet+2000)*2,(quiet+10000)*2).some(Boolean),false);
  assert.equal(words.toString(),phrase.replace(' “','\n\n“')+'\n');
  const {timestamp}=await import('../src/workspace/caption-text.mjs');
  assert.ok(vtt.toString().includes(timestamp(second)+' --> '));
  assert.ok(srt.toString().includes(timestamp(second).replace('.',',')+' --> '));
  assert.deepEqual(requests,[]);
  await reader.close();
  await n('source').click();
  await page.waitForFunction(pos=>document.querySelector('[data-body]')?.selectionStart===pos,mark);
  await page.goto(origin+url+'#reading/'+id);
  await n('play').waitFor();await n('recast').click();
  assert.equal(await page.locator('[data-tempo="1"]').inputValue(),'measured');
  assert.equal(await page.getByLabel('Speaker for line 2').inputValue(),'1');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(store.manuscript.open(project,chapter.id).accepted,approved.accepted);
  assert.deepEqual(errors,[]);
});

test('assemble a passage from separate readings, fill its gap and compare two deliveries of a repeated line',
  {skip:!chrome||(!espeak&&!process.env.GAMEBRAIN_TEST_KOKORO_PYTHON),timeout:185000},async t=>{
  const {store,project,root,base,send,scope,finish,origin,cookie,neural,browse}=await studio(t,true);
  const title='Across the river';
  const phrase='“Come home.”',narrator='Her own voice answered from the other bank.';
  const body=['Private introduction.',phrase,narrator,phrase,'The river was dry.'].join('\n');
  const revision=randomUUID(),chapter=store.manuscript.save(project,{id:revision,parent:null,title,body});
  const url=base+'/manuscript/'+revision+'/listen',scopeId=scope('yolo');
  const a=body.indexOf(phrase),b=body.lastIndexOf(phrase),end=b+phrase.length;
  const actor=neural?'kokoro:af_sarah':'espeak:en-us';
  async function record(at,pace){
    const response=await send(url,{data:JSON.stringify({scopeId,requestId:randomUUID(),
      parts:[{name:'Echo',id:actor,pace}],lines:[[at,at+phrase.length,0]]})});
    assert.equal(response.status,200);
    const {id}=await response.json();
    const {tasks}=await finish(base+'/missions/'+id,false);
    return [id,1,tasks[0].delivery_id];
  }
  const one=await record(a,'urgent'),two=await record(b,'measured');
  const matches=await (await send(url+'?matches='+a+'-'+end)).json();
  assert.equal(Object.keys(matches).length,2);
  assert.deepEqual(matches[b+'-'+end].map(t=>[t.id,t.slot,t.job]),[two]);
  assert.equal(matches[b+'-'+end][0].who,'Echo');
  const invalid=picks=>send(url+'?assemble=1',{gap:'0',title:'',picks:JSON.stringify(picks)});
  for(const picks of [[one,two],[two,one],[one,one],[[one[0],2,one[2]]],[[two[0],1,one[2]]],[],null])
    assert.equal((await invalid(picks)).status,409);
  const page=await browse(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(11000);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:origin}]);
  await page.goto(origin+url+'#words-'+a+'-'+end);
  const n=id=>page.locator('[data-na-'+id+']');
  const line=i=>n('actors').locator('li').nth(i-1);
  const chosen=i=>line(i).locator('select');
  await n('assemble').click();await n('missing').waitFor();
  assert.equal(await n('coverage').innerText().then(s=>s.toLowerCase()),'2 / 3 ready');
  assert.equal(await chosen(1).inputValue(),one[2]);
  assert.equal(await chosen(3).inputValue(),two[2]);
  assert.ok(await n('preview').isDisabled());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await n('missing').click();
  assert.equal(await n('lines').locator('li').count(),1);
  assert.equal(await n('lines').locator('p').innerText(),narrator);
  await page.locator('[data-part="0"]').selectOption(neural?'kokoro:am_michael':'espeak:en-gb');
  async function submit(){
    await n('start').click();await n('mission').waitFor();
    const path=await n('mission').getAttribute('href');
    const {tasks}=await finish(path,false);
    await n('assemble').click();await n('mix').waitFor();
    return [path.split('/').at(-1),1,tasks[0].delivery_id];
  }
  const middle=await submit();
  assert.equal(await chosen(2).inputValue(),middle[2]);
  await line(3).getByRole('button',{name:'Direct line 3'}).click();
  assert.equal(await page.locator('[data-tempo="1"]').inputValue(),'measured');
  assert.equal(await page.getByLabel('Speaker for line 1').inputValue(),'1');
  await page.locator('[data-tempo="1"]').selectOption('steady');
  const alt=await submit();
  assert.equal(await chosen(3).inputValue(),two[2]);
  await chosen(3).selectOption(alt[2]);
  await n('reload').click();await n('mix').waitFor();
  assert.equal(await chosen(3).inputValue(),alt[2]);
  await n('preview').click();
  await page.waitForFunction(job=>document.querySelector('[data-na-track]').src.includes(job),alt[2]);
  assert.ok((await n('source').getAttribute('href')).endsWith('#words-'+b+'-'+end));
  const save=n('compiled');
  await save.locator('[name=title]').fill(title);
  const download=page.waitForEvent('download');
  await save.locator('button').click();
  const result=await download,file=join(root,'across.html');
  await result.saveAs(file);
  const html=await readFile(file,'utf8');
  assert.ok(!html.includes('introduction')&&!html.includes('was dry')&&!html.includes('Echo'));
  assert.equal(html.split(phrase).length-1,2);
  assert.ok(html.includes(narrator));
  await n('window').locator('summary').click();
  await n('entire').click();await n('missing').waitFor();
  assert.equal(await n('actors').locator('li').count(),5);
  await n('window').locator('summary').click();
  await n('first').fill('4');
  await n('window').locator('summary').click();
  await n('mix').waitFor();
  await n('window').locator('summary').click();
  assert.equal(await n('first').inputValue(),'1');
  await n('first').fill('3');
  assert.ok(await n('mix').isHidden());
  await n('last').fill('4');await n('bounds').locator('button').click();
  await n('mix').waitFor();
  assert.equal(await n('actors').locator('li').count(),2);
  assert.equal(await chosen(1).inputValue(),middle[2]);
  assert.equal(await chosen(2).inputValue(),alt[2]);
  assert.equal(store.manuscript.open(project,chapter.id).accepted,null);
  assert.deepEqual(errors,[]);
});

test('reuse a local delivery in a book, a film, a playable conversation and an RPG without copying the original line',
  {skip:!chrome||(!espeak&&!process.env.GAMEBRAIN_TEST_KOKORO_PYTHON),timeout:130000},async t=>{
  const {initial}=await import('../src/quest/track.mjs');
  const {coverage}=await import('../src/figure/stage.mjs');
  const {store,project,base,send,scope,finish,neural,browse,origin,cookie}=await studio(t,true);
  const actor=neural?'kokoro:am_michael':'espeak:en-gb';
  const beginning='Her voice was almost gone.';
  const chapter=store.manuscript.save(project,{id:randomUUID(),parent:null,title:'Private title',body:beginning});
  const path=base+'/manuscript/'+chapter.id+'/listen';
  const scopeId=scope('mission');
  const data={scopeId,requestId:randomUUID(),parts:[{name:'Beacon',id:actor,pace:'measured'}],
    lines:[[0,beginning.length,0]]};
  const {id}=await (await send(path,{data:JSON.stringify(data)})).json();
  const endpoint=base+'/content/voice?directions=1';
  const directions=async()=> (await send(endpoint)).json();
  assert.deepEqual((await directions()).voices,[]);
  await finish(base+'/missions/'+id);
  const notes=await directions();
  assert.equal(notes.voices.length,1);
  assert.equal(notes.voices[0].name,'Beacon');
  assert.equal(notes.voices[0].id,actor);
  for(const hidden of [beginning,chapter.id,'Private title',id])assert.ok(!JSON.stringify(notes).includes(hidden));
  const other=store.createProject({title:'Elsewhere',description:'Another project.',media:'content',creator:'Studio'});
  assert.deepEqual(await (await send(endpoint.replace(project,other))).json(),{voices:[]});
  const page=await browse(),errors=[];
  page.on('pageerror',err=>errors.push(err.message));page.setDefaultTimeout(12500);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:origin}]);
  const apply=async(voice,pace,index=0)=>{
    const match=page.locator('.match-voice:visible');
    await match.getByRole('button',{name:/Match a previous voice/}).click();
    await match.getByLabel('Cast as').selectOption(String(index));
    assert.equal(await match.getByLabel('Previous performance in this project').inputValue(),notes.voices[0].job);
    await match.locator('audio').evaluate(async a=>{await a.play();a.pause();});
    await match.getByRole('button',{name:'Use voice and pace'}).click();
    assert.equal(await voice.inputValue(),actor);
    assert.equal(await pace.inputValue(),'measured');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
      [...document.querySelectorAll('dialog[open]')].every(node=>node.scrollWidth<=node.clientWidth+1)));
  };
  await page.goto(origin+path);
  await apply(page.locator('[data-part="0"]'),page.locator('[data-tempo="0"]'));
  const film=store.filmStage.firstScene(project,null,{id:randomUUID(),partner:'stand-in',plan:coverage(true)});
  const stage=base+'/actors/'+film.take+'/stage/'+film.id;
  await page.goto(origin+stage);
  await page.locator('[data-film-stage]:not([inert])').waitFor();
  await page.locator('[data-fs-tab=voices]').click();await page.locator('[data-fs-table-open]').click();
  await page.locator('[data-tr-voice="a"] option').first().waitFor({state:'attached'});
  await apply(page.locator('[data-tr-voice="a"]'),page.locator('[data-tr-pace="a"]'));
  const line='Light the beacon.';
  await page.locator('[data-tr-lines] textarea').first().fill(line);
  const at=k=>page.locator('[data-ip-'+k+']');
  await page.goto(origin+stage+'/inside');
  await page.locator('[data-ip-mode=ready]').waitFor();
  await at('visits').locator('summary').first().click();await page.locator('[data-edit=speak]').check();
  await at('booth').locator('summary').first().click();await at('table').locator('summary').first().click();
  await at('partner').waitFor();
  await apply(at('player'),at('player-pace'),1);
  const record=store.levels.save(project,{id:randomUUID(),previous:null,copied:null,workflow:null,sources:[],
    data:{...initial,offer:line}});
  await page.goto(origin+base+'/levels/'+record.id);
  const q=k=>page.locator('[data-q-'+k+']'),c=k=>q('cast-'+k);
  await q('action="maker"').click();await q('action="decline"').click();
  await q('direct').locator('summary').click();await q('company').click();await c('select').waitFor();
  await apply(c('keeper'),c('keeper-pace'));
  await c('none').click();await c('script').locator('[value="offer"]').check();
  await c('start').click();await c('mission').waitFor();
  const next=await c('mission').getAttribute('href');
  const mission=store.missions.details(project,next.split('/').at(-1));
  assert.equal(mission.state,'draft');
  assert.equal(mission.tasks.length,1);
  assert.ok(!JSON.stringify(mission).includes(beginning));
  assert.ok(!JSON.stringify(mission).includes('Beacon'));
  assert.ok(mission.tasks[0].instructions.includes(line));
  await finish(next);
  const {voices}=await directions();
  assert.equal(voices[0].kind,'Quest');
  assert.equal(voices[0].pace,'measured');
  assert.equal(voices[0].id,actor);
  assert.equal(voices[1].kind,'Manuscript');
  assert.equal(store.filmStage.voices(project).length,0);
  assert.deepEqual(errors,[]);
});
