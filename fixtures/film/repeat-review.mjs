import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { browserQaSpecialist } from '../../src/browser-qa-plan.mjs';
import { studioLead } from '../../src/lead-review.mjs';
import { specialistConsultant } from '../../src/specialist-roster.mjs';

export async function startPhoneFilm(frame, opening) {
  // A newly navigated frame can expose its button before Chromium sends
  // pointer events into it. Check the painted target before the first tap.
  const start = frame.getByRole('button', { name: 'Start film', exact: true });
  await start.scrollIntoViewIfNeeded();
  assert.ok(await start.evaluate(async button => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const { x, y, width, height } = button.getBoundingClientRect();
    return height >= 44 && document.elementFromPoint(x + width / 2, y + height / 2) === button;
  }));
  // The child can be stable while the host scrolls a fresh revision into
  // view. Confirm the same point also reaches the frame in the outer page.
  if (typeof frame.owner === 'function') {
    const target = await start.boundingBox();
    assert.ok(target);
    const center = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
    assert.ok(await frame.owner().evaluate(async (host, {x,y}) => {
      const begin = host.getBoundingClientRect();
      for (let i = 0; i < 3; i++) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        const now = host.getBoundingClientRect();
        if (begin.x !== now.x || begin.y !== now.y || document.elementFromPoint(x,y) !== host) return false;
      }
      return true;
    }, center), 'The outer page must keep the film under the finger');
  }
  await start.tap();
  await frame.getByRole('heading', { name: opening, exact: true }).waitFor();
}

export function timingReply(packet, request, editorial) {
  assert.match(packet.missionGoal, /Does the bell call attention to the action/u);
  assert.match(packet.missionGoal, /same sound plays (earlier|later)/u);
  assert.doesNotMatch(JSON.stringify(packet), /Private viewer|Try a pause|private note|\.wav|\.mp4|0\.\d{3}|snapshot|cueEdit/iu);
  const fields = request.format.required;
  if (!packet.crew && !fields.includes('viewer')) {
    assert.equal(packet.delegatedTask.previous.author, fields.includes('edit') ? 'Film Director' : 'Editor');
    if (!editorial) assert.match(packet.delegatedTask.previous.text, fields.includes('edit') ? /surprise/u : /same sound plays/u);
  }
  if (editorial) return editorial.complete(request);
  const content = packet.crew ? Object.fromEntries(packet.crew.map(({ id, role }) => [id, 'Consider the bell as ' + role]))
    : fields.includes('viewer') ? { viewer: 'surprise', risk: 'reveal' }
      : fields.includes('edit') ? { edit: 'focus', keep: 'mix' }
        : { listen: 'anticipation', replay: 'reverse' };
  return { complete: true, message: { role: 'assistant', content: JSON.stringify(content) } };
}

export async function replayTiming(page, missionId, selector) {
  const decision = page.locator('#comparison-verdict');
  const test = decision.locator('[data-listening-review]');
  assert.match(await test.innerText({ timeout: 3000 }), /Sound Effects Designer.*→.*same volume/su);
  assert.ok((await test.locator('a').getAttribute('href')).endsWith('/' + missionId));
  const draft = decision.locator('[name=observations]');
  await draft.fill('Keep this private draft.');
  const practice = decision.locator('[data-pair-practice]');
  await practice.locator('summary').click();
  await practice.locator('[data-pass-note=baseline]').fill('Listen for the first bell.');
  const videos = page.locator(selector);
  for (const [i, title] of ['Replay original timing', 'Replay revised timing'].entries()) {
    await videos.nth(i).evaluate(video => {
      video.pause();
      video.addEventListener('play', () => { video.dataset.contextStart = String(video.currentTime); }, { once: true });
    });
    await test.getByRole('button', { name: title }).click({ timeout: 3000 });
    await page.waitForFunction(({ selector, i }) => !!document.querySelectorAll(selector)[i].dataset.contextStart,
      { selector, i }, { timeout: 3000 });
    assert.ok(await videos.nth(i).isVisible());
    assert.ok(await videos.nth(i).evaluate(video => Number(video.dataset.contextStart) < .05));
    assert.ok(await videos.nth(1 - i).evaluate(video => video.paused));
    assert.equal(await draft.inputValue(), 'Keep this private draft.');
    assert.equal(await practice.locator('[data-pass-note=baseline]').inputValue(), 'Listen for the first bell.');
  }
}

export async function reviewTiming({ store, project, copy, cue, start, page, origin, post, send, step, scopeId }) {
  const id = copy.split('/').at(-1);
  const read = () => store.content.details(project, id);
  const before = read();
  const action = copy + '/cue-review';
  const fields = { intent: 'ask', snapshot: before.cueReview.snapshot, requestId: randomUUID(), scopeId, cue: cue.id,
    start, direction: 'Does the bell call attention to the action?' };
  assert.equal((await send(action, { ...fields, start: '99' })).status, 400);
  assert.equal((await send(action, { ...fields, snapshot: 'changed' })).status, 409);
  assert.equal((await send(action, { ...fields, scopeId: randomUUID() })).status, 409);
  if (page) {
    await page.goto(origin + copy);
    await page.getByRole('link', { name: 'Review sound timing' }).click({ timeout: 3000 });
    const form = page.locator('#cue-review details').filter({ has: page.locator('input[name=cue][value="' + cue.id + '"]') });
    await form.locator('summary').click({ timeout: 3000 });
    fields.requestId = await form.locator('[name=requestId]').inputValue();
    assert.equal(await form.locator('[name=snapshot]').inputValue(), fields.snapshot);
    await form.locator('[name=start]').fill(start);
    await form.locator('[name=direction]').fill(fields.direction);
    await Promise.all([page.waitForNavigation(), form.getByRole('button', { name: /Ask the film team/u }).click({ timeout: 3000 })]);
  }
  const path = await post(action, fields);
  if (page) assert.equal(page.url(), origin + path);
  assert.equal(await post(action, fields), path);
  assert.equal((await send(action, { ...fields, direction: 'Different question' })).status, 409);
  const missionId = path.split('/').at(-1);
  const mission = () => store.missions.details(project, missionId);
  const apply = { intent: 'apply', missionId };
  assert.equal(mission().state, 'ready');
  assert.equal(mission().canvasQuestion.cueEdit.noteId, before.experiment.noteId);
  assert.deepEqual(mission().tasks.map(task => task.specialist),
    ['Cinematics & Editorial Lead', 'Film Director', 'Editor', 'Sound Effects Designer']);
  for (let i = 0; i < 8; i++) {
    assert.equal((await send(action, apply)).status, 409);
    await step();
  }
  assert.ok(mission().complete, JSON.stringify(mission().tasks.map(t => [t.answer, t.last_error])));
  assert.ok(mission().tasks[2].answer.includes(mission().canvasQuestion.cueEdit.placement));
  assert.deepEqual(read().audioCues, before.audioCues);
  assert.equal((await send(action, { ...apply, missionId: randomUUID() })).status, 409);
  const track = before.audioCues[0];
  store.library.unpin(project, track.version_id);
  assert.equal((await send(action, apply)).status, 409);
  store.library.pin(project, track.asset_id, track.version_id);
  const changeLevel = level => post(copy + '/audio-cues/' + track.id + '/save', { level, versionId: track.version_id,
    kind: track.kind, at: track.at_ms / 1000, start: track.start_ms / 1000, end: track.end_ms / 1000,
    fadeIn: track.fade_in_ms / 1000, fadeOut: track.fade_out_ms / 1000 });
  await changeLevel(track.level - 1);
  assert.equal((await send(action, apply)).status, 409);
  assert.equal(read().audioCues[0].level, track.level - 1);
  await changeLevel(track.level);
  if (page) {
    await page.reload();
    await page.getByRole('link', { name: 'Review the timing on your copy' }).click({ timeout: 3000 });
    const panel = page.locator('#cue-review');
    const button = panel.getByRole('button', { name: 'Use reviewed timing on this copy' });
    await button.waitFor({ timeout: 3000 });
    const listen = panel.locator('[data-listening-test]');
    const [question, method] = mission().tasks.at(-1).answer.split('\nReplay check — ');
    assert.equal(await listen.innerText(), question.replace(/^Listen for — /u, ''));
    assert.ok((await panel.innerText()).includes(method));
    assert.ok((await listen.boundingBox()).y < (await button.boundingBox()).y);
    assert.ok(await panel.evaluate(node => node.scrollWidth <= node.clientWidth));
    await Promise.all([page.waitForNavigation(), button.click()]);
    assert.match(await panel.innerText(), /matches the reviewed timing/u);
  }
  assert.equal(await post(action, apply), copy + '#cue-review');
  assert.equal(await post(action, apply), copy + '#cue-review');
  const result = read();
  assert.equal(result.cueReview.matches, true);
  const expected = structuredClone(before.audioCues);
  expected.find(item => item.id === cue.id).at_ms = Number(start) * 1000;
  assert.deepEqual(structuredClone(result.audioCues), expected);
  for (const key of ['clips', 'narration', 'captions', 'experiment']) assert.deepEqual(result[key], before[key]);
  return apply;
}

// Script only the local model. Use the real saved film, account result,
// mission runner and proposal route in both film rehearsals.
export function filmObservationReply(packet) {
  const report = packet.releaseObservation;
  assert.doesNotMatch(JSON.stringify(packet), /Private viewer observation|private note about taking|second chime|\.mp4/u);
  if (report?.kind === 'branching') {
    assert.match(report.path, /Follow the echo|Listen/u);
    assert.equal(report.positionMs, null);
  } else if (report) assert.equal(report.positionMs, 950);
  const content = !report ? { choice: 'first', ...(packet.priorHandoff && { question: 'When do you expect to hear the cue?' }) }
    : packet.priorHandoff
      ? { edit: report.kind === 'branching' ? 'consequence' : 'sync', question: 'Which timing clarifies the outcome?' }
      : { hypothesis: 'The sound may trail the picture.', alternative: 'The image may anticipate the sound.' };
  return { complete: true, message: { role: 'assistant', content: JSON.stringify(content) } };
}

export async function discussFilmObservation({ store, project, revisionId, otherCut, page, origin, post, send, step, interactive, scopeId, diagnostic }) {
  const base = '/studio/projects/' + project;
  const path = base + '/canvas';
  const check = await post(base + '/conversation/release-check', { scopeId, revisionId, key: store.releaseGuide(project, revisionId).key });
  async function finish(id) {
    const read = () => store.missions.details(project, id);
    assert.equal(read().state, 'ready');
    for (let i = 0; i < read().tasks.length * 2; i++) await step();
    assert.ok(read().complete, JSON.stringify(read().tasks.map(task => task.answer)));
    return read();
  }
  const question = await finish(check.split('/').at(-1));
  const brief = interactive ? 'The echo leads to the other ending.' : 'The bell lands after the picture changes.';
  const fields = { scopeId, revisionId, id: randomUUID(), checkInTask: question.tasks[1].id,
    source: interactive ? 'web' : 'preview', brief, ...(!interactive && { positionMs: '950' }) };
  if (!interactive) assert.equal((await send(path, { ...fields, positionMs: '8000000' })).status, 400);
  if (page) {
    await page.goto(origin + path + '?revision=' + revisionId);
    await page.getByRole('button', { name: 'Report what I noticed' }).click();
    if (interactive) {
      const route = page.getByLabel('Which path did you try?');
      fields.route = await route.locator('option').filter({ hasText: /Choose “Follow the echo”/u }).first().getAttribute('value');
      fields.manifest = await route.getAttribute('data-manifest');
      assert.equal((await send(path, { ...fields, manifest: 'f'.repeat(64) })).status, 409);
      assert.equal((await send(path, { ...fields, route: 's1-s15' })).status, 409);
      await route.selectOption(fields.route);
    } else {
      await page.locator('video.review-video').evaluate(el => { el.currentTime = 0.950; });
      await page.waitForFunction(() => {
        const video = document.querySelector('video.review-video');
        return video.readyState && !video.seeking && Math.round(video.currentTime * 1000) === 950;
      });
      await page.getByRole('button', { name: 'Mark time', exact: true }).tap();
    }
    fields.id = await page.locator('[data-compose] [name=id]').inputValue();
    await page.locator('#lc-text').fill(brief);
    await page.getByRole('button', { name: 'Save and ask · Scoped YOLO' }).click();
    await page.getByText('Observation saved. Team queued.', { exact: false }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  const route = await post(path, fields);
  const saved = store.canvasNote(project, fields.id);
  assert.equal(saved.revision_id, revisionId);
  assert.ok(saved.body.endsWith(brief));
  assert.equal(saved.position_ms, interactive ? null : 950);
  if (interactive) {
    assert.equal(saved.filmOutcome.action, 'Follow the echo');
    assert.equal(saved.filmOutcome.trigger, 'button');
    assert.equal((await send(path, { ...fields, route: undefined, manifest: undefined })).status, 409);
  }
  const done = await finish(route.split('/').at(-1));
  assert.equal(done.tasks[0].specialist, interactive ? 'Playable Film Assembly Specialist' : 'Cinematics & Editorial Lead');
  assert.equal(done.releaseObservation.observation, brief);
  const experiment = store.releaseExperiment(project, fields.id);
  assert.equal(experiment.question, 'Which timing clarifies the outcome?');
  const index = base + '/comparisons';
  const pair = { baseline: revisionId, candidate: otherCut, id: randomUUID(), criterion: experiment.question, experimentNoteId: fields.id };
  if (interactive) {
    assert.equal((await send(index, pair)).status, 409);
    assert.equal((await send(index + '?experiment=' + fields.id)).status, 409);
  } else {
    for (const [experimentTime, status] of [['9000', 400], ['0.1234', 400]]) {
      assert.equal((await send(index, { ...pair, experimentTime })).status, status);
    }
    const unmarked = await post(index, { ...pair, id: randomUUID() });
    const html = await (await send(unmarked)).text();
    assert.ok(html.includes('Only the original has a mark.') && html.includes('data-film-moment="950"'));
    assert.equal((html.match(/data-film-moment=/gu) ?? []).length, 1);
  }
  if (!page) return;
  await page.goto(origin + path + '?note=' + fields.id);
  assert.ok((await page.locator('#lc-preview [data-viewer-note]').innerText()).includes(brief));
  if (interactive) {
    await page.getByRole('link', { name: 'Review outcome', exact: true }).first().click();
    const outcome = base + '/revisions/' + revisionId + '/outcomes?note=' + fields.id;
    assert.ok((await (await send(outcome)).text()).includes(brief));
  } else {
    await page.waitForFunction(() => Math.round(document.querySelector('video.review-video').currentTime * 1000) === 950);
    const edit = base + '/content?note=' + fields.id;
    assert.ok((await page.locator('[data-posts]').getByRole('link', { name: 'Revise this moment' }).evaluateAll(links =>
      links.map(link => link.getAttribute('href')))).includes(edit));
    assert.equal((await send(edit)).status, 200);
    assert.ok((await (await send(edit)).text()).includes(experiment.change));
  }
  const start = await page.getByRole('link', { name: 'Try this experiment' }).getAttribute('href');
  await page.goto(origin + start);
  assert.ok((await page.locator('[data-experiment]').innerText()).includes(experiment.change));
  await page.locator('[name=candidate]').selectOption(otherCut);
  if (interactive) {
    await page.getByRole('button', { name: 'Show its paths' }).click();
    assert.equal(await page.getByLabel(/Path in /u).inputValue(), '');
    await page.getByLabel(/Path in /u).selectOption('s1-s3');
  } else await page.locator('[name=experimentTime]').fill('0.750');
  assert.equal(await page.locator('[name=criterion]').inputValue(), experiment.question);
  await page.locator('[name=criterion]').fill('Can I follow the echo on the first viewing?');
  await page.getByRole('button', { name: interactive ? 'Compare outcomes' : 'Open comparison' }).click();
  await page.waitForURL(origin + index + '/*');
  const id = new URL(page.url()).pathname.split('/').at(-1);
  assert.equal(store.comparisons.experimentLink(project, id).brief_id, fields.id);
  assert.equal(store.comparisons.get(project, id).verdict, null);
  assert.ok((await page.locator('[data-experiment]').innerText()).includes(experiment.question));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (interactive) {
    const selected = store.comparisons.filmPair(project, id);
    assert.equal(selected.noteId, fields.id);
    assert.equal(selected.candidate.trigger, 'button');
    assert.equal(selected.candidate.action, 'Follow the echo');
    await page.getByRole('button', { name: 'Replay candidate' }).click();
  } else {
    assert.equal((await send(index, { ...pair, id, criterion: 'Can I follow the echo on the first viewing?', experimentTime: '0.751' })).status, 409);
    for (const ms of [950, 750]) {
      const player = page.locator('[data-film-moment="' + ms + '"]');
      await player.locator('[data-jump]').click();
      assert.equal(await player.locator('video').evaluate(video => video.currentTime), ms / 1000);
    }
  }
  const passes = page.locator('[data-pair-practice]');
  await passes.locator('summary').click();
  const note = passes.locator('[data-pass-note=candidate]');
  const scratch = 'The first echo is private.';
  await note.fill(scratch);
  if (!interactive) {
    assert.match(await passes.innerText(), /0\.950 s in the original to 0\.750 s in the revision/u);
  } else {
    const full = passes.getByRole('link', { name: /Play revision from start/u });
    assert.equal(await full.getAttribute('href'), base + '/revisions/' + otherCut + '/play');
    assert.equal(await full.getAttribute('target'), '_blank');
  }
  await passes.getByRole('button', { name: interactive ? 'Replay revision clip' : 'Try revision' }).click();
  const media = page.locator(interactive ? '[data-outcome-clip] video' : '#comparison-versions video').last();
  await media.waitFor();
  await media.evaluate(video => {
    video.pause();
    video.currentTime = 0.4;
    video.dataset.continuity = 'same-player';
  });
  await page.getByRole('button', { name: 'Back to notes' }).click();
  assert.equal(await page.evaluate(() => document.activeElement.dataset.passNote), 'candidate');
  await page.locator('[name=verdict]').selectOption('equivalent');
  await page.locator('[name=observations]').fill('Both versions led me to the same beat.');
  await page.getByRole('button', { name: 'Record verdict' }).click();
  await page.getByText('Equivalent on this criterion', { exact: true }).waitFor();
  assert.equal(await media.getAttribute('data-continuity'), 'same-player');
  assert.equal(await media.evaluate(video => video.currentTime), 0.4);
  assert.equal(await note.inputValue(), scratch);
  assert.equal(await page.locator('[data-add-passes]').count(), 0);
  assert.equal(store.comparisons.get(project, id).observations, 'Both versions led me to the same beat.');
  assert.equal(store.comparisons.get(project, id).verdict, 'equivalent');
  assert.equal(store.comparisons.get(project, id).criterion, 'Can I follow the echo on the first viewing?');
  const panel = page.locator('#revision-discussion');
  assert.equal(await panel.locator('[name=revisionId]').inputValue(), '');
  assert.equal(await panel.locator('[name=message]').inputValue(), '');
  const cue = await panel.innerText();
  assert.ok(interactive ? cue.includes('Choose “Follow the echo”') : cue.includes('0.950 s') && cue.includes('0.750 s'));
  await panel.getByRole('link', { name: 'Discuss revision on Canvas' }).click();
  const room = page.locator('.lc-discussion');
  assert.equal(await page.locator('.lc').getAttribute('data-revision'), otherCut);
  assert.doesNotMatch(await room.innerText(), /Both versions led me to the same beat/u);
  if (interactive) {
    assert.match(await room.innerText(), /Follow the echo/u);
    const player = page.frameLocator('iframe.web-player');
    await player.owner().scrollIntoViewIfNeeded();
    await startPhoneFilm(player, 'The signal splits');
    await player.getByRole('button', { name: 'Follow the echo' }).click();
    await player.getByRole('heading', { name: 'The end' }).waitFor();
  } else {
    await page.waitForFunction(() => Math.round(document.querySelector('video.review-video').currentTime * 1000) === 750);
    await page.locator('video.review-video').evaluate(video => { video.currentTime = 0.49; });
  }
  await room.locator('[name=message]').fill('How can I make the echo easier to follow?');
  await room.getByRole('button', { name: 'Ask the team · Scoped YOLO' }).click();
  await page.waitForURL(url => url.searchParams.has('discussion'), { timeout: 5000 });
  const mission = await finish(new URL(page.url()).searchParams.get('discussion'));
  await room.locator('[data-replay-craft]').waitFor({ state: 'attached', timeout: 6000 });
  if (interactive) assert.ok(await page.frameLocator('iframe.web-player').getByRole('heading', { name: 'The end' }).isVisible());
  else assert.equal(await page.locator('video.review-video').evaluate(video => video.currentTime), .49);
  assert.deepEqual(mission.tasks.map(task => task.specialist), ['Cinematics & Editorial Lead', 'Editor',
    interactive ? 'Playable Film Assembly Specialist' : 'Sound Effects Designer', studioLead.name]);
  assert.ok(mission.tasks.every(task => task.action === 'plan'));
  await page.reload();
  assert.equal(await room.locator('[data-team-reply]').getAttribute('data-team-reply'), mission.id);
  assert.ok(!await room.locator('[name=message]').isVisible());
  await room.getByText('Ask a new question about this version').click();
  assert.equal(await room.locator('[name=message]').inputValue(), '');
  await page.goto(origin + base + '/missions/' + mission.id);
  await page.getByRole('link', { name: 'Try this check on Canvas', exact: true }).click();
  const recheck = base + '/canvas?recheck=' + mission.id;
  await page.waitForURL(origin + recheck);
  const checkPanel = page.locator('.lc-recheck');
  assert.ok((await checkPanel.innerText()).includes(mission.tasks[2].answer));
  assert.equal(await page.locator('.lc').getAttribute('data-revision'), otherCut);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const movie = page.frameLocator('iframe.web-player');
  const video = page.locator('video.review-video');
  const practice = checkPanel.locator('[data-practice]');
  await practice.locator('summary').click();
  const notes = practice.locator('[data-practice-note]');
  await notes.first().fill('Private rehearsal note.');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (interactive) {
    assert.equal(await practice.locator('[data-practice-play]').count(), 0);
    if (!diagnostic) assert.match(await practice.innerText(), /Before the transition[\s\S]+Opening image/u);
    assert.equal(await checkPanel.locator('[data-render-cue]').count(), 0);
    assert.deepEqual(mission.canvasReference.render, { summary: '1 picture clip · captions' });
    assert.ok((await checkPanel.innerText()).includes('Choose “Follow the echo” again.'));
    await movie.owner().scrollIntoViewIfNeeded();
    await startPhoneFilm(movie, 'The signal splits');
    await movie.getByRole('button', { name: 'Follow the echo' }).click();
    await movie.getByRole('heading', { name: 'The end' }).waitFor();
  } else {
    await page.waitForFunction(() => Math.round(document.querySelector('video.review-video').currentTime * 1000) === 750);
    assert.match(await checkPanel.innerText(), /Render settings.*1 sound effect.*1 music cue/u);
    assert.deepEqual(mission.canvasReference.render.cues, [{ kind: 'music', atMs: 450 }, { kind: 'effect', atMs: 700 }]);
    await page.getByRole('button', { name: 'Mark time', exact: true }).click();
    await page.locator('#lc-text').fill('Draft at my review mark');
    const muted = practice.locator('[data-practice-play=muted]');
    if (!diagnostic) assert.equal(await muted.count(), 1);
    if (await muted.count()) {
      const mix = practice.locator('[data-practice-play=mix]');
      const playing = silent => page.waitForFunction(expected => {
        const player = document.querySelector('video.review-video');
        return !player.paused && !player.seeking && player.muted === expected && player.currentTime < .75;
      }, silent, { timeout: 5000 });
      await video.evaluate(player => { player.volume = 0.3; player.muted = true; });
      await mix.click();
      assert.match(await practice.getByRole('status').innerText(), /Turn on sound/u);
      assert.ok(await video.evaluate(player => player.paused && player.muted));
      await muted.click();
      await playing(true);
      await video.evaluate(player => player.pause());
      await video.evaluate(player => new Promise(resolve => requestAnimationFrame(() => resolve())));
      assert.ok(await video.evaluate(player => player.muted));
      await video.evaluate(player => { player.muted = false; });
      await mix.click();
      await playing(false);
      await muted.click();
      await playing(true);
      await video.evaluate(player => player.pause());
      await page.waitForFunction(() => !document.querySelector('video.review-video').muted);
      assert.equal(await video.evaluate(player => player.volume), 0.3);
      assert.equal(await page.locator('[data-compose] [name=positionMs]').inputValue(), '750');
      assert.equal(await page.locator('#lc-text').inputValue(), 'Draft at my review mark');
    }
    for (const { atMs } of mission.canvasReference.render.cues) {
      await video.evaluate(el => {
        el.addEventListener('seeking', () => { el.dataset.requested = Math.round(el.currentTime * 1000); }, { once: true });
      });
      await checkPanel.locator('[data-render-cue="' + atMs + '"]').click();
      await page.waitForFunction(ms => {
        const player = document.querySelector('video.review-video');
        return player.dataset.requested === String(ms) && !player.paused && !player.seeking;
      }, atMs, { timeout: 5000 });
      await video.evaluate(player => player.pause());
      assert.equal(await video.getAttribute('data-seek'), '750');
      assert.equal(await page.locator('[data-compose] [name=positionMs]').inputValue(), '750');
      assert.equal(await page.locator('#lc-text').inputValue(), 'Draft at my review mark');
    }
    await page.getByRole('button', { name: 'Replay around 0.750 s' }).click();
    await page.waitForFunction(() => document.querySelector('video.review-video').currentTime > 0);
    await video.evaluate(player => { player.pause(); player.currentTime = 0.490; });
  }
  await page.locator('#lc-text').fill('A separate draft stays here.');
  const feedback = 'I notice the echo on the second viewing. What should I change?';
  await checkPanel.locator('[name=message]').fill(feedback);
  const ideaStatus = interactive ? 'absent' : 'tried';
  await checkPanel.locator('[name=ideaStatus]').selectOption(ideaStatus);
  await checkPanel.getByRole('button', { name: 'Ask the team · Scoped YOLO' }).click();
  const returnLink = checkPanel.getByRole('link', { name: 'Open mission ↗' });
  await returnLink.waitFor();
  const follow = await finish((await returnLink.getAttribute('href')).split('/').at(-1));
  assert.equal(follow.goal, feedback);
  assert.deepEqual(follow.tasks.map(task => task.specialist), mission.tasks.map(task => task.specialist));
  assert.equal(follow.canvasQuestion.source.recheckMissionId, mission.id);
  assert.equal(follow.canvasQuestion.source.ideaStatus, ideaStatus);
  assert.deepEqual(follow.canvasReference, mission.canvasReference);
  const inline = checkPanel.locator('[data-team-reply="' + follow.id + '"]');
  await inline.locator('summary').first().click({ timeout: 12000 });
  const review = await inline.innerText();
  assert.equal(await notes.first().inputValue(), 'Private rehearsal note.');
  if (!diagnostic) assert.ok(review.includes('The lead chose from Studio’s suggested experiments.'));
  assert.doesNotMatch(review, /guarantees|unfinished/iu);
  assert.ok(review.includes(feedback) && review.includes(follow.tasks[2].answer));
  assert.ok(review.includes(interactive ? 'Choose “Follow the echo”' : '0.750 s'));
  if (!interactive) {
    assert.ok(review.includes('Sound effect starts earlier in the selected version.'));
    assert.ok(!review.includes('0.950 s'));
  }
  assert.doesNotMatch(review, /Both versions led me|The echo leads to the other ending|The bell lands after/u);
  const revise = inline.locator('[data-replay-edit]');
  const craft = inline.locator('[data-replay-craft]');
  const contribution = JSON.parse(follow.tasks[3].lead_proposal).contribution;
  assert.equal(contribution.author, 'Editor');
  assert.equal(contribution.postId, follow.tasks[1].id);
  assert.ok(follow.tasks[1].answer.includes(contribution.change));
  assert.equal(await craft.locator('textarea').inputValue(), contribution.change);
  assert.equal(await craft.locator('[name=contributorTask]').inputValue(), follow.tasks[1].id);
  const freshNote = await revise.locator('[name=requestId]').inputValue();
  await revise.locator('textarea').fill('Keep my chosen timing. Compare a quieter echo.');
  await revise.getByRole('button', { name: 'Save direction' }).click();
  const destination = revise.getByRole('link', { name: 'Continue with this edit ↗' });
  await destination.waitFor({ timeout: 5000 });
  assert.equal(await destination.getAttribute('href'), base + (interactive ?
    '/revisions/' + otherCut + '/outcomes?note=' : '/content?note=') + freshNote);
  const kept = store.canvasNote(project, freshNote);
  assert.equal(kept.revision_id, otherCut);
  if (interactive) assert.deepEqual(kept.filmOutcome, store.comparisons.filmPair(project, id).candidate);
  else assert.equal(kept.position_ms, 750);
  assert.ok(store.releaseExperiment(project, freshNote).repeat.includes(follow.tasks[2].answer));
  const recentEdit = page.locator('[data-saved-note="' + freshNote + '"]');
  await recentEdit.waitFor({ timeout: 6000 });
  assert.ok((await recentEdit.innerText()).includes('Keep my chosen timing. Compare a quieter echo.'));
  assert.equal(await craft.locator('textarea').inputValue(), contribution.change);
  assert.equal(page.url(), origin + recheck);
  for (const discussion of [mission, follow]) {
    const { options } = JSON.parse(discussion.tasks[3].lead_proposal);
    assert.ok(options.every(option => option.tasks[0].instructions.includes(discussion.tasks[2].answer)));
  }
  if (diagnostic) for (const discussion of [mission, follow]) {
    for (const task of discussion.tasks) assert.equal(task.model_provider, 'OpenBot transport / Ollama');
    diagnostic(discussion.tasks[2].answer + ' ' + discussion.tasks[3].answer);
  }
  assert.equal(await page.locator('#lc-text').inputValue(), 'A separate draft stays here.');
  if (interactive) await movie.getByRole('heading', { name: 'The end' }).waitFor();
  else assert.equal(await video.evaluate(player => Math.round(player.currentTime * 1000)), 490);
  await page.goto(origin + base + '/missions/' + mission.id);
  const direction = page.locator('#direction-' + mission.tasks.at(-1).id + '-specialist');
  assert.ok(await direction.locator('[name=brief]').isVisible());
  const suggestion = await direction.locator('[name=brief]').inputValue();
  assert.ok(suggestion && !suggestion.includes('\n') && !suggestion.includes(mission.tasks[2].answer));
  assert.ok((await direction.locator('..').innerText()).includes(interactive ? 'Choose “Follow the echo” again.' : '0.750 s'));
  if (interactive) assert.equal(await direction.locator('[name=brief]').getAttribute('maxlength'), '900');
  await direction.locator('[name=brief]').fill('Keep the echo. Try a pause before the response.');
  const noteId = await direction.locator('[name=requestId]').inputValue();
  await Promise.all([page.waitForNavigation(), direction.getByRole('button', { name: 'Save direction and continue' }).click()]);
  const result = store.canvasNote(project, noteId);
  assert.equal(result.revision_id, otherCut);
  const next = store.releaseExperiment(project, noteId);
  assert.equal(next.contributor, 'Editor');
  assert.equal(next.change, suggestion);
  assert.equal(suggestion, JSON.parse(mission.tasks[3].lead_proposal).contribution.change);
  assert.equal(next.comparisonId, id);
  assert.equal(next.question, 'Can I follow the echo on the first viewing?');
  assert.equal(next.direction, 'Keep the echo. Try a pause before the response.');
  assert.ok(next.repeat.includes(mission.tasks[2].answer));
  assert.ok((await page.locator('[data-experiment]').innerText()).includes(next.direction));
  if (interactive) {
    assert.equal(page.url(), origin + base + '/revisions/' + otherCut + '/outcomes?note=' + noteId);
    assert.deepEqual(result.filmOutcome, store.comparisons.filmPair(project, id).candidate);
  } else {
    assert.equal(page.url(), origin + base + '/content?note=' + noteId);
    assert.equal(result.position_ms, 750);
  }
  assert.equal(store.comparisons.get(project, id).observations, 'Both versions led me to the same beat.');
  const copyPath = base + '/content?note=' + noteId;
  assert.equal(store.content.screeningCopy(project, noteId), undefined);
  assert.equal((await send(copyPath, { intent: 'copy', cutId: randomUUID() })).status, 400);
  const button = page.getByRole('button', { name: interactive ? 'Copy the outcome timeline' : 'Copy the screened timeline' });
  await button.waitFor();
  const reviewUrl = base + '/canvas?comparison=' + id + '&revision=' + otherCut + '&discussion=' + mission.id;
  const firstFeed = Promise.withResolvers();
  await page.route(origin + base + '/canvas/feed', async route => {
    await firstFeed.promise;
    await route.continue();
  }, { times: 1 });
  const resume = page.locator('[data-saved-note="' + noteId + '"]');
  const makeCopy = resume.getByRole('button', { name: interactive ? 'Copy the outcome timeline' : 'Copy the screened timeline' });
  let pressed;
  try {
    await page.goto(origin + reviewUrl);
    assert.ok((await resume.innerText()).includes('Editor'));
    assert.ok((await resume.innerText()).includes(next.direction));
    assert.equal(await page.locator('[data-saved-note="' + freshNote + '"]').count(), 0);
    assert.ok(await makeCopy.isVisible(), await resume.innerText());
    await makeCopy.scrollIntoViewIfNeeded();
    pressed = await makeCopy.elementHandle();
  } finally {
    firstFeed.resolve();
  }
  await page.locator('.lc [data-state]').filter({ hasText: /^Live$/u }).waitFor();
  assert.ok(await pressed.evaluate(button => button.isConnected), 'An unchanged first refresh must keep the button in place');
  await pressed.dispose();
  const [editor] = await Promise.all([page.waitForEvent('popup', { timeout: 7000 }), makeCopy.click()]);
  await editor.waitForURL('**/content/cuts/*');
  const copyId = store.content.screeningCopy(project, noteId);
  assert.ok(copyId, (await page.locator('body').innerText()).slice(0, 400));
  const copy = base + '/content/cuts/' + copyId;
  assert.equal(editor.url(), origin + copy);
  await editor.close();
  await page.bringToFront();
  const reopen = resume.getByRole('link', { name: /Reopen your copy/u });
  await reopen.waitFor({ timeout: 8000 });
  assert.equal(await reopen.getAttribute('href'), copy);
  assert.equal(page.url(), origin + reviewUrl);
  await page.goto(origin + copy);
  assert.equal(page.url(), origin + copy);
  assert.equal(await post(copyPath, { intent: 'copy' }), copy);
  assert.equal(store.content.details(project, copyId).experiment.noteId, noteId);
  assert.equal(await page.locator('[data-experiment] a', { hasText: 'Previous comparison' }).getAttribute('href'), index + '/' + id);
  if (interactive) assert.ok(await page.locator('a[href*="playable-film?outcome=' + noteId + '"]').count());
  return { copy, copyId, noteId, next, copyPath };
}

export function filmCheckReply(packet) {
  assert.doesNotMatch(JSON.stringify(packet), /second chime|private note about taking|private viewer observation/iu);
  const content = packet.crew ? Object.fromEntries(packet.crew.map(member => [member.id, 'Inspect the cue as ' + member.role]))
    : packet.assignments && !packet.experiment ? {
      recommendation: 1, rationale: 'Check the level.',
      options: ['Listen at the cut', 'Watch the transition'].map((title, i) => ({
        title, goal: 'Review the ending.', tradeoff: 'One setup.',
        tasks: [{ assignment: packet.assignments[i].number, action: 'plan', instructions: 'Plan a screening.' }]
      }))
    } : packet.assignments ? {
      repeat: { watchFor: 'Does the sound end early?', limitation: 'One playback setup.' },
      vary: { change: 'Use a lower volume.', watchFor: 'Is the cue still clear?', limitation: 'Only changes the level.' },
      recommendation: 2, rationale: 'Listen to the end of the cue.'
    } : packet.delegatedTask.previous ? 'Keep the same picture while comparing sound.' : 'Listen to the cue at the transition.';
  return { complete: true, message: { role: 'assistant', content: typeof content === 'string' ? content : JSON.stringify(content) } };
}

export async function runFilmCheck({ project, store, root, followup, post, step, interactive, page, origin, first = false, diagnostic }) {
  const id = followup.split('/').at(-1);
  const before = store.workbench.details(project, id).retests;
  const { checkId, reference } = first ? store.workbench.firstReview(project, id) : store.workbench.repeatReview(project, id);
  const ms = first ? 750 : 1125;
  const scopeId = store.missions.saveScope(project, { workspace: root, mode: 'mission',
    agentIds: [specialistConsultant.id, studioLead.id, ...(interactive ? [browserQaSpecialist.id] : [])],
    actions: interactive ? ['plan', 'test'] : ['plan'] });
  const actionToRepeat = interactive ? 'Choose the echo path.' : 'Play through the cut.';
  const location = await post(followup + (first ? '/first-review' : '/repeat-review'), { scopeId, requestId: randomUUID(),
    ...(first ? { revisionId: reference.revisionId, detail: 'The final bell' } : { checkId }), actionToRepeat,
    observation: 'I want to hear where the sound ends.' });
  const mission = path => store.missions.details(project, path.split('/').at(-1));
  const draft = mission(location);
  assert.equal(draft.workbenchFinding.finding_id, id);
  assert.equal(draft.state, 'draft');
  assert.deepEqual(draft.canvasReference, reference);
  assert.equal(draft.canvasReference.view?.ms, interactive ? undefined : ms);
  assert.deepEqual(draft.tasks.map(task => task.specialist), ['Cinematics & Editorial Lead', 'Editor',
    interactive ? 'Playability Specialist' : 'Sound Effects Designer', 'Main Studio Agent']);
  await post(location + '/authorize', { mode: 'mission', reviewed: draft.reviewKey });
  for (let i = 0; i < draft.tasks.length * 2; i++) await step();
  const proposal = mission(location).tasks.at(-1);
  assert.equal(proposal.run_state, 'completed', proposal.answer);
  if (diagnostic) for (const task of mission(location).tasks) {
    assert.equal(task.model_provider, 'OpenBot transport / Ollama');
    diagnostic(task.specialist + ' · ' + task.answer);
  }
  const next = mission(await post(location + '/tasks/' + proposal.id + '/proposal', { option: '1' }));
  assert.equal(next.state, 'draft');
  for (const text of [next.goal, next.tasks[0].instructions]) {
    assert.ok(text.includes(actionToRepeat) && (diagnostic
      ? store.workbench.firstReview(project, id).changes.some(change => text.includes(change))
      : text.includes('Use a lower volume.')));
  }
  if (first) assert.ok(next.goal.includes('The final bell'));
  assert.equal(next.workbenchFinding.finding_id, id);
  assert.equal(next.tasks[0].specialist, draft.tasks[2].specialist);
  assert.deepEqual(next.canvasReference, reference);
  const base = '/studio/projects/' + project;
  const trial = base + '/canvas?check=' + next.id;
  const fields = { scopeId, requestId: randomUUID(), intent: 'observe',
    observed: 'The sound carries through the cut.', changed: diagnostic ? 'I need another pass to judge the difference.' : 'At a lower level I can still hear it.' };
  if (page) {
    await page.goto(origin + base + '/missions/' + next.id);
    await page.getByRole('link', { name: 'Try this check on Canvas' }).click();
    await page.waitForURL(origin + trial);
    const panel = page.locator('.lc-check');
    assert.ok((await panel.innerText()).includes(actionToRepeat));
    if (interactive) {
      const film = page.frameLocator('iframe');
      await startPhoneFilm(film, 'The signal splits');
      await film.getByRole('button', { name: 'Follow the echo' }).click();
      await film.getByRole('heading', { name: 'The end' }).waitFor();
      await panel.getByText('Replay the saved browser test', { exact: true }).click();
      const replay = { scopeId, requestId: await panel.locator('details [data-trial] [name=requestId]').inputValue(), intent: 'replay' };
      await panel.getByRole('button', { name: 'Draft browser replay' }).click();
      const link = panel.locator('details [role=status] a');
      await link.waitFor();
      const run = await post(trial, replay);
      assert.equal(await link.getAttribute('href'), run);
      const staged = mission(run);
      assert.equal(staged.state, 'draft');
      const qa = JSON.parse(staged.tasks[0].input).browserQa;
      assert.equal(qa.revisionId, reference.revisionId);
      assert.equal(qa.film, true);
      assert.equal(qa.profile, reference.tests[0].profile);
      await post(run + '/authorize', { mode: 'mission', reviewed: staged.reviewKey });
      await step();
      await step();
      const task = mission(run).tasks[0];
      const result = store.browserQaJobs.get(project, task.delivery_id);
      assert.equal(result.reported_finding_id, id);
      assert.equal(result.outcome, 'passed');
      assert.notEqual(result.id, checkId);
      assert.throws(() => store.missions.teamChecks.discussion(project, next.id, checkId), /replay changed/u);
      await page.goto(origin + run);
      await page.getByRole('link', { name: 'Return to the check on Canvas' }).click();
      await page.waitForURL(origin + trial);
      const attach = panel.getByLabel('Include the script result above');
      assert.equal(await attach.isChecked(), false);
      await attach.check();
      fields.reportId = result.id;
    } else {
      await page.waitForFunction(time => document.querySelector('video')?.currentTime === time, ms / 1000);
      await page.locator('video').evaluate(v => {
        v.addEventListener('seeking', () => { v.dataset.firstSeek = v.currentTime; }, { once: true });
      });
      await page.getByRole('button', { name: 'Replay around ' + (ms / 1000).toFixed(3) + ' s' }).tap();
      await page.waitForFunction(() => document.querySelector('video').dataset.firstSeek);
      const start = await page.locator('video').evaluate(v => { v.pause(); return +v.dataset.firstSeek; });
      const target = Math.max(0, ms / 1000 - 1);
      assert.ok(start >= target && start < target + .175, String(start));
    }
    const form = panel.locator('form').filter({ has: page.locator('[name=observed]') });
    await form.locator('[name=observed]').fill(fields.observed);
    await form.locator('[name=changed]').fill(fields.changed);
    fields.requestId = await form.locator('[name=requestId]').inputValue();
    await form.getByRole('button', { name: 'Draft a team follow-up' }).click();
    await form.locator('[role=status] a').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  const review = await post(trial, fields);
  const returned = mission(review);
  assert.equal(returned.state, 'draft');
  assert.deepEqual(returned.tasks.map(task => task.specialist), draft.tasks.map(task => task.specialist));
  assert.equal(returned.canvasReference.revisionId, reference.revisionId);
  assert.deepEqual(returned.canvasReference.tests.map(r => r.id), interactive ? [fields.reportId] : []);
  assert.equal(returned.canvasReference.view.ms, interactive ? null : ms);
  assert.ok(returned.goal.includes(fields.observed) && returned.goal.includes(fields.changed));
  assert.ok(returned.canvasQuestion.source.body.includes(actionToRepeat));
  await post(review + '/authorize', { mode: 'mission', reviewed: returned.reviewKey });
  for (let i = 0; i < 8; i++) await step();
  assert.equal(mission(review).complete, true);
  assert.deepEqual(store.workbench.details(project, id).retests, before);
  if (!first) assert.equal(before.length, 0);
  return { trial, observation: returned.id };
}
