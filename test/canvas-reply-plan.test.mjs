import assert from 'node:assert/strict';
import { reachCanvasControl } from './fixtures/canvas-viewport.mjs';
import { canvasBackend, canvasModel } from './fixtures/canvas-model.mjs';
import { adviceExcerpt, canvasAdvice } from '../src/dispatch-task.mjs';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { browserQaSpecialist } from '../src/browser-qa-plan.mjs';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { createLocalWorker } from '../src/local-worker.mjs';
import { sourceChangeProposal, validateSourceChange } from '../src/source-changes.mjs';
import { readSelected } from '../src/source-files.mjs';
import { proposeTogether } from '../src/source-team.mjs';
import { applyReviewedSource, createSourceReviewRunner, sourceSpecialist } from '../src/source-review.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';
import { canvasBuildAdvice, canvasComparison, requestedPlanner, studioLead } from '../src/lead-review.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createOpenBotTextBackend } from '../src/openbot-text-backend.mjs';
import { createPortableEngineRunner, portableSpecialist } from '../src/portable-engine.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { exactCueReview } from '../src/skill-contributions.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

test('long advice stops at a sentence, word or grapheme without changing the full reply', () => {
  const cut = (text, limit, body) => {
    const result = adviceExcerpt(text, limit);
    assert.deepEqual(result, { body, excerpt: true });
    assert.ok(body.length <= limit && text.startsWith(body));
    assert.deepEqual(canvasAdvice({ source: { author: 'Sound', ...result }, focus: 'Cue' }),
      { author: 'Sound', text: body, precedingQuestion: undefined, focus: 'Cue', sourceExcerpt: true });
  };
  assert.deepEqual(adviceExcerpt('Hear it?', 8), { body: 'Hear it?', excerpt: false });
  cut('He says “Now!” Leave the mix at 2.75 until the cut.', 34, 'He says “Now!”');
  cut('Do not play the alarm until you see this', 28, 'Do not play the alarm until');
  cut('暗くなる。ベルが鳴る。', 8, '暗くなる。');
  cut('雨の降る日', 3, '雨の降');
  cut('abc🧑‍🔧xyz', 5, 'abc');
  cut('1234a\u0301bc', 5, '1234');
});
test('Canvas advice becomes a separately approved mission and playable release', t => verifyReplyPlan(t));
test('QA keeps a filmmaker’s exact caption separate from a proposed viewing test', () => {
  const question = 'Keep the exact on-screen caption “Wait…  Éva!” on the second cut and describe a check with the sound off.';
  const review = exactCueReview('qa-playtest-lead', question);
  const read = check => review.read(JSON.stringify({ check }));
  assert.equal(read('wording'), 'On the second cut, show “Wait…  Éva!” With sound off, pause as the message appears and compare every character, including punctuation.');
  assert.match(read('timing'), /With sound off, step through the change/u);
  assert.match(read('readability'), /With sound off, ask someone watching/u);
  for (const fabrication of ['Mission goal achieved.', 'I tested the second cut.', 'The caption passed.', 'Listen for the sound.'])
    assert.equal(read(fabrication), undefined);
  assert.equal(exactCueReview('qa-playtest-lead', 'Use the exact label “OPEN” and test it.').read('{"check":"wording"}'),
    'Show “OPEN”. Pause as the message appears and compare every character, including punctuation.');
  for (const invalid of ['{', '{}', 'null', '{"check":true}', '{"check":"A partial check"}', '{"check":"A complete check.","pass":true}'])
    assert.equal(review.read(invalid), undefined);
  for (const different of ['Do not ' + question, question + ' Compare two alternatives.', question + ' Then use “Go”.',
    'Use the exact message “Please test” in a dialogue.', 'Keep the exact label "" and test again.',
    'Show the exact cue “Saved” after Save and do not test.', 'Keep the exact label “Go” and test with a controller.'])
    assert.equal(exactCueReview('qa-playtest-lead', different), undefined);
  assert.equal(exactCueReview('screenwriter', question), undefined);
});
test('a creator can compare exactly one build with one planning task from a single reply',
  t => verifyReplyPlan(t, { compare: true, checkCue: true }));
test('A shared Canvas team plan compares independent replies and carries both into the approved browser build',
  t => verifyReplyPlan(t, { team: true }));
test('A team can propose, stage and test a Canvas change in one pausable Scoped YOLO mission',
  t => verifyReplyPlan(t, { team: true, oneMission: true }));
test('the lead and creator get the same excerpts and an incomplete proposal gets one local repair',
  t => verifyReplyPlan(t, { team: true, long: 'rationale' }));
test('a second clipped task stays out of the creator’s choices and never queues a build',
  t => verifyReplyPlan(t, { long: 'instructions' }));
function filmAssignments() {
  return [
    { number: 1, agentId: 'renderer', name: 'Renderer', actions: ['plan', 'render'] },
    { number: 2, agentId: specialistConsultant.id, roleId: 'editor', name: 'Editor', actions: ['plan'] },
    { number: 3, agentId: specialistConsultant.id, roleId: 'screenwriter', name: 'Screenwriter', actions: ['plan'] }
  ];
}

test('a creator can name a film planner without giving another crew member the assignment', () => {
  const available = filmAssignments();
  const focus = 'Keep the first cut. Ask the Editor to plan a silent viewing.';
  const picked = requestedPlanner(available, focus);
  assert.equal(picked.role.id, 'editor');
  assert.equal(requestedPlanner(available,'Ask the editor to plan the scene.').role.id,'editor');
  assert.deepEqual(picked.choices, [{...available[0], actions:['render']}, available[1]]);
  const plan = canvasComparison(picked.choices,'render');
  assert.deepEqual(plan.format.properties.planFirst.properties.assignment.enum, [2]);
  const item = { goal: 'Review the cut.', tradeoff: 'A later viewing.', instructions: 'Check the cut.' };
  assert.throws(() => plan.proposal(JSON.stringify({recommendation:2,rationale:'Timing.',actNow:{...item,assignment:1},
    planFirst:{...item,assignment:3}})),/eligible assignments/u);
  assert.deepEqual(available[0].actions,['plan','render']);
  assert.equal(requestedPlanner(available,'For option 2, ask the Screenwriter to plan a version without voice.').role.id,'screenwriter');
  assert.throws(() => requestedPlanner(available,'Ask the Film Director to plan a new angle.'), error=>
    error.status===409 && error.message.includes('Film Director'));
  for (const open of ['Do not ask the Editor to plan the timing.', 'Can we ask the Editor to plan a change?',
    'Ask the Editor or Screenwriter to plan a cut.', 'Ask the Editor to plan if needed.',
    'Ask the Editor to plan the pacing. Ask the Screenwriter to plan the ending.',
    'Use the line “Stop. Ask the Editor to plan a cut.”', 'Ask the Editor to plan a scene. Let the crew decide.',
    'Ask the Editor to plan a scene instead of writing dialogue.', 'Which Editor do you recommend?', undefined])
    assert.equal(requestedPlanner(available,open),undefined);
});

test('a quoted cue check on the current build constrains both options even when the lead prefers planning',()=>{
  const agents=[
    {number:4,agentId:portableSpecialist.id,name:portableSpecialist.name,actions:['build']},
    {number:8,agentId:specialistConsultant.id,roleId:'qa-playtest-lead',name:'QA & Playtest Lead',actions:['plan']}
  ];
  const ask='Ask the QA & Playtest Lead to plan a playtest with sound off.';
  const focus='Keep the existing “Wait…  Éva!” message. Export this version unchanged. '+ask;
  const comparison=canvasComparison(agents,'build',focus);
  const packet={recommendation:2,actNow:{assignment:4},planFirst:{assignment:8,check:'readability'}};
  assert.deepEqual(comparison.format.properties.planFirst.properties.check.enum,['wording','timing','readability']);
  assert.doesNotMatch(JSON.stringify(comparison.format),/instructions|goal|tradeoff|rationale/);
  const read=choice=>canvasBuildAdvice(comparison.proposal(JSON.stringify(choice)),focus);
  for(const check of ['wording','timing','readability']){
    const result=read({...packet,planFirst:{assignment:8,check}});
    const {recommendation,options}=result.data.leadProposal;
    assert.equal(recommendation,2);
    assert.match(result.answer,/Plan · QA & Playtest Lead/);
    assert.deepEqual(options.map(o=>o.tasks.map(t=>t.action)),[['build'],['plan']]);
    for(const {tasks:[task]} of options){
      assert.ok(task.instructions.includes('“Wait…  Éva!”'));
      assert.ok(task.instructions.length<=320);
    }
    const test=options[1].tasks[0];
    assert.equal(test.roleId,'qa-playtest-lead');
    assert.match(test.instructions,/sound off/);
    assert.match(test.instructions,({wording:/punctuation/,timing:/first frame/,readability:/without a hint/})[check]);
  }
  for(const choice of [null,{}, {...packet,recommendation:3}, {...packet,actNow:{assignment:8}},
    {...packet,planFirst:{assignment:4,check:'timing'}}, {...packet,planFirst:{assignment:8,check:'invent'}},
    {...packet,planFirst:{assignment:8,check:['timing']}}, {...packet,actNow:{assignment:4,instructions:'Install a new effect.'}},
    {...packet,planFirst:{...packet.planFirst,instructions:'Act as if this was already tested.'}}, {...packet,rationale:'It passed.'}])
    assert.throws(()=>read(choice));
  const open=plan=>assert.ok(plan.format.properties.planFirst.properties.instructions);
  for(const other of [undefined,ask,'Keep “One” and “Two”. '+ask,'Keep “A”. Ask the QA & Playtest Lead to plan an alternative ending.',
      'Keep “A” as inspiration for a different game. '+ask,'Keep “A”. Redesign the ending. '+ask,
      'Keep “A”. Test with sound off and then on. '+ask,'Keep “Wait” while turning off the lamp. '+ask,
      'Don’t keep “A”. '+ask,'Keep “Wait…” and change the wording. '+ask,'Keep “Yes”. Do not '+ask,
      'Keep “Yes”. Ask the QA & Playtest Lead to plan a test with audio on or off.',
      'Keep “'+'x'.repeat(121)+'”. '+ask,'Keep “A” with sound off. Ask the Editor to plan a playtest.'])
    open(canvasComparison(agents,'build',other));
  open(canvasComparison([...agents,{number:6,agentId:'another',name:'Another',actions:['build']}],'build',focus));
  open(canvasComparison(agents,'render',focus));
  const custom='Keep “Ready” visible. Let the team decide which check is most useful. Build this project unchanged. '+ask;
  assert.ok(canvasComparison(agents,'build',custom).format.properties.planFirst.properties.check);
  const plain=canvasComparison(agents,'build','Preserve “ON” exactly. Ask the QA & Playtest Lead to plan a check.');
  assert.doesNotMatch(plain.proposal(JSON.stringify(packet)).data.leadProposal.options[1].tasks[0].instructions,/sound off/);
  const long='Keep “'+'🦉'.repeat(60)+'”. '+ask;
  const checked=canvasComparison(agents,'build',long).proposal(JSON.stringify(packet));
  assert.ok(checked.data.leadProposal.options[1].tasks[0].instructions.includes('🦉'.repeat(60)));
});

test('a build check uses the creator’s exact reference without picking sides between two quotes', () => {
  const item = { goal: 'Add a ripple.', tradeoff: 'Now it glows.', instructions: 'Implement a glow.' };
  const plan = { goal: 'Plan a viewing.', tradeoff: 'Delays the build.', instructions: 'Describe a silent check.' };
  const original = canvasComparison([{ number: 1, agentId: portableSpecialist.id, name: portableSpecialist.name, actions: ['build'] },
    filmAssignments()[1]], 'build').proposal(JSON.stringify({ recommendation: 2, rationale: 'The glow is complete.',
      actNow: { ...item, assignment: 1 }, planFirst: { ...plan, assignment: 2 } }));
  const compare = focus => canvasBuildAdvice(original, focus);
  const checked = compare('Keep “Wait…  Éva!” unchanged. Quote "Wait…  Éva!" for the check.');
  assert.match(checked.answer, /^I recommend Plan · Editor\./u);
  assert.doesNotMatch(JSON.stringify(checked), /ripple|glow/iu);
  const [build, later] = checked.data.leadProposal.options;
  assert.ok(build.tasks[0].instructions.includes('“Wait…  Éva!”'));
  assert.deepEqual(later, original.data.leadProposal.options[1]);
  for (const focus of ['Check “One” or “Two”.', 'Check “One', 'Check “' + 'x'.repeat(121) + '”.', undefined]) {
    assert.match(compare(focus).data.leadProposal.options[0].tasks[0].instructions, /original Canvas request/u);
  }
});

test('OpenBot LM Studio · keep the Editor on the planning option for a film',
  { skip: !canvasModel, timeout: 200_000 }, async t => {
    const directory = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-film-planning-')));
    t.after(() => rm(directory, { recursive: true, force: true, maxRetries: 3 }));
    const model = canvasBackend(directory);
    const focus = 'Keep the cut at the second bell. Ask the Editor to plan a silent viewing.';
    const { choices } = requestedPlanner(filmAssignments(), focus);
    const comparison = canvasComparison(choices, 'render');
    const digest = await model.installedDigest();
    const result = await model.complete({ digest, structured: true, format: comparison.format, messages: [
      { role: 'system', content: 'Compare a render of the current film with planning first. Return JSON. Use assignment numbers. Give each option an observable check. No media was supplied.' },
      { role: 'user', content: JSON.stringify({ assignments: choices, focus }) }
    ] });
    assert.equal(result.complete, true);
    assert.equal(await model.installedDigest(), digest);
    const { options } = comparison.proposal(result.message.content).data.leadProposal;
    assert.deepEqual(options.map(option => option.tasks[0].action), ['render', 'plan']);
    assert.equal(options[1].tasks[0].roleId, 'editor');
  });

test('A forced comparison cannot assign build work to a planner even if a backend ignores the schema', () => {
  const comparison = canvasComparison([{ number: 1, actions: ['plan'] }, { number: 2, actions: ['build'] }], 'build');
  const option = { title: 'Plan it', goal: 'Map the cue', tradeoff: 'Fast', instructions: 'Check the timing.', assignment: 1 };
  assert.throws(() => comparison.proposal(JSON.stringify({ recommendation: 2, rationale: 'Time', actNow: { ...option, title: 'Build' },
    planFirst: option })), /eligible assignments/u);
});

test('A forced comparison labels the validated assignments even if the model swaps the titles', () => {
  const comparison = canvasComparison([{ number: 1, name: 'Planner', actions: ['plan'] },
    { number: 2, name: 'Browser worker', actions: ['build'] }], 'build');
  assert.equal(comparison.format.properties.actNow.properties.title, undefined);
  const option = { goal: 'Check the next cue.', tradeoff: 'Time', instructions: 'Check the timing.' };
  const plan = comparison.proposal(JSON.stringify({ recommendation: 2, rationale: 'Check first.',
    actNow: { ...option, title: 'Plan next steps', assignment: 2 },
    planFirst: { ...option, title: 'Build the game', assignment: 1 } }));
  assert.deepEqual(plan.data.leadProposal.options.map(item => item.title), ['Build · Browser worker', 'Plan · Planner']);
  assert.match(plan.answer, /^I recommend Plan · Planner\./u);
  assert.doesNotMatch(plan.answer, /Build the game|Plan next steps/u);
});

const liveModel = process.env.GAMEBRAIN_TEST_CANVAS_REPLY_MODEL;
test('Live Ollama Canvas advice becomes a separately approved mission and playable release',
  { skip: !liveModel, timeout: 420_000 }, t => verifyReplyPlan(t, { connect: () => createOllamaBackend({
    model: liveModel, address: process.env.GAMEBRAIN_OLLAMA_ORIGIN
  }) }));

const teamModel = process.env.GAMEBRAIN_TEST_CANVAS_TEAM_MODEL;
test('Installed Ollama specialists and Main Studio Agent plan a playable release from a shared question',
  { skip: !teamModel, timeout: 420_000 }, t => verifyReplyPlan(t, { team: true, connect: () => createOllamaBackend({
    model: teamModel, address: process.env.GAMEBRAIN_OLLAMA_ORIGIN
  }) }));

for (const team of [false, true]) {
  test('OpenBot LM Studio · plan from ' + (team ? 'two specialists' : 'one specialist') + ' and play the approved export',
    { skip: !canvasModel, timeout: 420_000 }, t => verifyReplyPlan(t, { connect: canvasBackend, team }));
}
test('OpenBot LM Studio · one specialist with an explicit build comparison',
  { skip: !canvasModel, timeout: 420_000 }, t => verifyReplyPlan(t, { connect: canvasBackend, compare: true }));

const secondModel = process.env.GAMEBRAIN_TEST_CANVAS_SECOND_OLLAMA;
test('OpenBot mixed crew · switch the designer after scheduling a team question and play the approved export',
  { skip: !canvasModel || !secondModel, timeout: 420_000 },
  t => verifyReplyPlan(t, { connect: canvasBackend, team: true, switchDesigner: true }));

async function verifyReplyPlan(t, { connect, team = false, oneMission = false, long = false, compare = team, checkCue = false, switchDesigner = false } = {}) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-canvas-reply-plan-')));
  const workspace = join(root, 'project');
  const state = join(root, 'studio');
  await Promise.all([mkdir(workspace), mkdir(state)]);
  const live = connect?.(state);
  const otherBackend = switchDesigner && createOpenBotTextBackend({
    executable: process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE, scratchRoot: join(state, 'other-writer'),
    backend: createOllamaBackend({ model: secondModel, address: process.env.GAMEBRAIN_OLLAMA_ORIGIN })
  });
  const roleBackends = switchDesigner ? new Map([['first', otherBackend], ['second', live]]) : new Map();
  const store = openStudio(join(state, 'studio.sqlite'));
  const webBuilds = createWebBuilds({ storageDirectory: join(state, 'web-builds') });
  const { missions } = store;
  const source = '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Lantern Relay</title>' +
    '<button id="pulse" style="touch-action:manipulation;min-height:44px;font-size:16px">Send pulse</button><output id="count">0</output><p id="status">Signal waiting.</p>' +
    '<script>let pulses = 0; document.querySelector("#pulse").onclick = () => { if (++pulses >= 1) document.querySelector("#status").textContent = "Lantern lit."; document.querySelector("#count").textContent = pulses; };</script>';
  await writeFile(join(workspace, 'scene.html'), source);
  await writeFile(join(workspace, 'export.mjs'), `import { copyFile } from 'node:fs/promises';
import { join } from 'node:path';
await copyFile('scene.html', join(process.argv[2], 'index.html'));
`);
  const host = { win32: 'windows', darwin: 'macos', linux: 'linux' }[process.platform];
  const build = [{ tool: 'node', args: ['export.mjs', '{output}'] }];
  await writeFile(join(workspace, 'gamebrain-pipeline.json'), JSON.stringify({ engine: 'Lantern Browser Toolkit', version: process.versions.node,
    inputs: ['scene.html', 'export.mjs'], profiles: { [host]: {
      webExport: true, probe: { tool: 'node', args: ['--version'], line: process.version }, build
    } } }));
  const advice = 'Reveal the lantern cue immediately after the player sends a pulse.';
  const focus = live
    ? 'Keep the existing “Lantern lit.” text exactly. In the first option, assign one Build task to the portable browser worker. Quote “Lantern lit.” in that task as the expected result of sending a pulse. Export the current game unchanged. In the second option, ask the QA & Playtest Lead to plan a playtest with sound off.'
    : team && compare && !long ? 'Keep “Lantern lit.” readable with audio muted. Ask the QA & Playtest Lead to plan an observation.'
    : 'Keep the cue readable with audio muted.';
  const planned = [];
  let attempts = 0;
  const backend = {
    provider: live?.provider ?? 'ollama', model: live?.model ?? 'reply-plan:fixture',
    installedDigest: live?.installedDigest ?? (async () => 'a'.repeat(64)),
    async complete(request) {
      const { messages, format } = request;
      const packet = JSON.parse(messages[1].content);
      if (packet.assignments) {
        planned.push(packet);
        assert.ok(format);
        assert.match(messages[0].content, team ? /team replies as advisory evidence/u : /Canvas reply as advisory evidence/u);
      }
      if (live) return live.complete(request);
      if (checkCue && !packet.assignments) {
        assert.deepEqual(format.required, ['check']);
        const check = ++attempts === 1 ? 'We confirmed the cue.' : 'wording';
        return { complete: true, message: { role: 'assistant', content: JSON.stringify({ check }) } };
      }
      if (packet.shortlist) {
        assert.equal(packet.suggestedOption.title, 'Build · Portable engine worker');
        assert.equal(packet.canvasReply.focus, focus);
        assert.equal(packet.canvasReply.replies.length, 2);
        const file = path => packet.shortlist.find(item => item.path === path).file;
        return { complete: true, message: { role: 'assistant', content: JSON.stringify({
          reason: 'Check timing and visual contrast together.', work: [
            { file: file('scene.html'), roleId: 'gameplay-designer', instruction: 'Require two pulses.' },
            { file: file('cue.css'), roleId: 'ui-ux-designer', instruction: 'Brighten the lantern text.' }
          ] }) } };
      }
      let content = messages[0].content.includes('Gameplay Designer') ? 'Keep the color change visible until the next pulse.' : advice;
      if (long && !packet.assignments) content += ' ' + 'Keep the cue visible '.repeat(80) + 'END OF THE PRIVATE REPLY.';
      if (packet.assignments) {
        const portable = packet.assignments.find(item => item.agentId === portableSpecialist.id);
        const qa = packet.assignments.find(item => item.roleId === 'qa-playtest-lead');
        const actNow = { title: 'Build a glow ripple', goal: 'Implement a glow ripple in the browser export.',
          tradeoff: 'The glow ripple is already working.', assignment: portable.number,
          instructions: 'Implement the glow ripple and change the source.' };
        const planFirst = { title: 'Review the cue first', goal: 'Describe a reproducible playtest from the reply.',
          tradeoff: 'Plan the proof before using build capacity.', assignment: qa.number, instructions: 'Write one check with audio muted.' };
        if (compare) {
          assert.deepEqual(format.properties.actNow.properties.assignment.enum, [portable.number]);
          assert.ok(!format.properties.planFirst.properties.assignment.enum.includes(portable.number));
        }
        if (compare && team && !long) {
          assert.deepEqual(format.properties.planFirst.properties.check.enum,['wording','timing','readability']);
          assert.match(messages[0].content,/QA check/);
          return { complete: true, message: { role:'assistant', content:JSON.stringify({
            recommendation: 1, actNow: {assignment:portable.number}, planFirst: {assignment:qa.number,check:'timing'}
          }) } };
        }
        if (long === 'instructions') actNow.instructions = 'Watch for the signal after'.padEnd(320, 'b');
        content = JSON.stringify({ recommendation: 1, rationale: long === 'rationale' && planned.length === 1
          ? 'An unfinished rationale'.padEnd(320, 'a') : 'This build directly implements the glow ripple.',
          ...(compare ? { actNow, planFirst } : { options: [actNow, planFirst].map(({ assignment, instructions, ...item }, index) =>
            ({ ...item, tasks: [{ assignment, action: index ? 'plan' : 'build', instructions }] })) }) });
      }
      return { complete: true, message: { role: 'assistant', content } };
    }
  };
  const workbenchFiles = createWorkbenchFiles(join(state, 'workbench'));
  const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
  const browserQa = chrome && createBrowserQaRunner({ jobs: store.browserQaJobs, webBuilds, workbenchFiles, executable: chrome,
    getRevision: store.revisionWebBuild, getCandidate: store.browserBuildJobs.candidate });
  const nativeSource = team && live && connect !== canvasBackend && process.env.GAMEBRAIN_TEST_CODEX_SOURCE_MODEL;
  const combined = oneMission || Boolean(nativeSource);
  const sourceReview = nativeSource ? createSourceReviewRunner({ jobs: store.sourceReviewJobs, scratchRoot: join(state, 'source-review'),
    model: nativeSource, address: process.env.GAMEBRAIN_OLLAMA_ORIGIN, executable: process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE }) : {
    ...createLocalWorker({ jobs: store.sourceReviewJobs, async perform(job) {
      if (job.action === 'improve') return applyReviewedSource(job.workspace, job.input, state);
      if (job.input.sourceReview.team) {
        const { team, files, question } = job.input.sourceReview;
        const selected = await readSelected(workspace, files.map(item => item.path), true, true);
        return proposeTogether(team, selected, { question }, async ({ assignment, teamReview }) => {
          if (teamReview) return 'Check the cue without sound.';
          const [before, after] = assignment.path === 'cue.css' ? ['#888', '#fff'] : ['++pulses >= 1', '++pulses >= 2'];
          return JSON.stringify({ summary: assignment.instruction, before, after, check: 'Tap twice.' });
        });
      }
      const [selected] = await readSelected(workspace, ['scene.html'], true);
      assert.equal(job.input.canvasEdit.selected.title, 'Build · Portable engine worker');
      assert.equal(job.input.canvasReplyPlan.team.replies.length, 2);
      return sourceChangeProposal(selected, JSON.stringify({ summary: 'Require two pulses to light the lantern.',
        before: '++pulses >= 1', after: '++pulses >= 2', check: 'Tap twice.' }));
    } }),
    async ready() { return true; }, validate() {}, validateChange: validateSourceChange,
    async draft(directory, fields) {
      const selected = await readSelected(directory, fields.paths.split(/\r?\n/u), true);
      return { question: fields.question, files: selected.map(item => item.file), model: 'local-fixture', digest: 'a'.repeat(64),
        proposeChange: fields.proposeChange === 'yes', ...(fields.sourceLead === 'yes' && { coordinate: true }) };
    }
  };
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, sourceReview, browserQa,
    localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend, roleBackends }),
    portableEngine: createPortableEngineRunner({ jobs: store.portableEngines, webBuilds,
      outputRoot: join(state, 'portable-packages'), tools: new Map([['node', process.execPath]]) }) });
  const worker = createMissionWorker({ missions, runner, interval: 0 });
  const accessKey = 'canvas-reply-plan-studio-fixture';
  const server = createStudioServer({ store, runner, accessKey, webBuilds, workbenchFiles }).listen(0, '127.0.0.1');
  t.after(async () => {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields, signedIn = true) => fetch(origin + path, { redirect: 'manual',
    headers: { Origin: origin, Cookie: signedIn ? cookie : '' },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers;
  }
  async function finishTask() {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    assert.equal(await worker.tick(), true);
  }
  cookie = (await post('/studio/sign-in', { key: accessKey })).get('set-cookie').split(';')[0];
  const description = { title: 'Lantern Relay', media: 'game', creator: 'Studio', description: 'A quiet puzzle with a visual cue.' };
  const project = store.createProject(description);
  const other = store.createProject({ ...description, title: 'Different project' });
  const base = '/studio/projects/' + project;
  const scope = { workspace, mode: 'yolo', agentIds: [studioLead.id, specialistConsultant.id, portableSpecialist.id], actions: ['plan', 'build'] };
  const scopeId = missions.saveScope(project, scope);
  const designer = base + '/team/gameplay-designer';
  if (switchDesigner) await post(designer + '/model', { modelId: 'first' });
  const brief = 'The player learns the beacon route by sending a pulse.';
  const briefId = store.postBrief(project, { id: randomUUID(), brief });
  const precedingQuestion = team ? 'The existing game displays "Lantern lit." after Send pulse. How can a player recognize that cue with no sound? Include the exact message in one short recommendation from your role.' : live || checkCue
    ? 'Recommend the exact visible acknowledgement "Lantern lit." after Send pulse, then describe one way to test it with audio muted. Keep the answer to two short sentences.'
    : 'What makes the visual signal clear to a first-time player?';
  async function withPhone(check, signedIn = true) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      if (signedIn) await page.context().addCookies([{ name, value, url: origin }]);
      await check(page);
    } finally { await browser.close(); }
  }
  // Both the released game and the private preview use a sandboxed frame.
  // Wait for the inner document as well as the frame's painted position.
  // Keep the first real input measurable. Do not retry a missed tap.
  async function waitingGame(page) {
    const game = page.frameLocator('iframe');
    const pulse = game.getByRole('button', { name: 'Send pulse' });
    await game.getByText('Signal waiting.', { exact: true }).waitFor();
    await reachCanvasControl(game.owner());
    await reachCanvasControl(pulse);
    assert.equal(await game.locator('#count').textContent(), '0');
    return { game, pulse };
  }
  const questionPath = base + '/conversation/question/brief/' + briefId;
  const questionFields = { scopeId, requestId: randomUUID(), question: precedingQuestion,
    ...(team && { 'role-gameplay-designer': 'yes', teamPlan: 'yes', focus, compareAction: 'build' }), 'role-qa-playtest-lead': 'yes' };
  if (team && !live && !long && !oneMission) {
    const bad = 'Leave the first cue alone. Ask the Editor to plan the test.';
    const pending = await send(questionPath, { ...questionFields, focus: bad });
    assert.equal(pending.status,409);
    const kept = await pending.text();
    assert.ok(kept.includes(bad) && kept.includes(questionFields.requestId));
    assert.match(kept,/Editor is unavailable for this plan/u);
    assert.match(kept,/name="role-gameplay-designer" value="yes" checked/u);
    assert.doesNotMatch(kept,/Use updated choices/u);
    assert.equal(missions.list(project).length,0);
  }
  let questionLocation;
  if (team && process.env.GAMEBRAIN_TEST_CHROMIUM) {
    await withPhone(async page => {
      await page.goto(origin + questionPath);
      questionFields.requestId = await page.locator('input[name=requestId]').inputValue();
      await page.getByLabel('Your question').fill(precedingQuestion);
      for (const [department, specialist] of [['Game Systems', 'Gameplay Designer'], ['QA & Playtest', 'QA & Playtest Lead']]) {
        await page.getByText(department, { exact: true }).click();
        await page.getByLabel(specialist, { exact: true }).check();
      }
      await page.getByLabel('Ask the Main Studio Agent to compare replies').check();
      await page.getByLabel('Planning focus for the Main Studio Agent').fill(focus);
      await page.getByLabel('Mission comparison').selectOption('build');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await page.getByRole('button', { name: 'Send Canvas question' }).click();
      await page.getByRole('heading', { name: 'Canvas team plan', level: 1 }).waitFor();
      questionLocation = new URL(page.url()).pathname;
    });
  } else questionLocation = (await post(questionPath, questionFields)).get('location');
  const replyMissionId = questionLocation.split('/').at(-1);
  if (switchDesigner) {
    await post(designer + '/model', { modelId: 'second' });
    assert.equal(missions.consultations.modelReference(project, 'gameplay-designer').model, live.model);
    const retained = (await (await send(designer)).text()).split('id="saved-model-work"')[1]?.split('</details>')[0];
    const saved = missions.details(project, replyMissionId).tasks.find(step => step.specialist === 'Gameplay Designer');
    assert.ok(retained?.includes(questionLocation + '#task-' + saved.id));
    assert.ok(retained.includes(otherBackend.model));
    assert.match(retained, /earlier choice/u);
  }
  assert.equal((await post(questionPath, questionFields)).get('location'), questionLocation);
  if (team) {
    assert.equal((await send(questionPath, { ...questionFields, teamPlan: 'no' })).status, 409);
    assert.equal((await send(questionPath, { ...questionFields, focus: 'Different goal' })).status, 409);
    assert.equal((await send(questionPath, { ...questionFields, compareAction: '' })).status, 409);
    assert.equal((await send(questionPath, { ...questionFields, requestId: randomUUID(), compareAction: 'render' })).status, 409);
    assert.equal((await send(questionPath, { ...questionFields, requestId: randomUUID(), 'role-gameplay-designer': 'no' })).status, 400);
    await finishTask();
    assert.equal(planned.length, 0);
    const [first] = missions.details(project, replyMissionId).tasks;
    assert.equal((await send(base + '/conversation/plan/' + first.id, { teamPlan: 'yes', scopeId, requestId: randomUUID() })).status, 409);
  }
  await finishTask();
  const replies = missions.details(project, replyMissionId).tasks.filter(task => task.agent_id === specialistConsultant.id);
  const reply = replies.find(task => task.specialist === 'QA & Playtest Lead');
  assert.equal(reply.run_state, 'completed', reply.last_error ?? reply.answer);
  if (checkCue) {
    assert.equal(attempts, 2);
    assert.equal(reply.answer, 'After Send pulse, show “Lantern lit.” With sound off, pause as the message appears and compare every character, including punctuation.');
  } else if (live && !team) assert.match(reply.answer, /^After Send pulse, show “Lantern lit\.” With sound off, (?:pause|step|ask)\b/u);
  else if (live) assert.equal(replies.length, 2);
  else if (long) assert.ok(reply.answer.startsWith(advice) && reply.answer.endsWith('END OF THE PRIVATE REPLY.'));
  else assert.equal(reply.answer, advice);
  const chosen = adviceExcerpt(reply.answer, 1600);
  const planRoute = base + '/conversation/plan/' + reply.id;
  if (long && !team) {
    const preview = await (await send(planRoute)).text();
    assert.ok(preview.includes(advice) && preview.includes('Excerpt · Read full reply'));
    assert.ok(!preview.includes('END OF THE PRIVATE REPLY.'));
    assert.ok((await (await send(questionLocation)).text()).includes('END OF THE PRIVATE REPLY.'));
  }
  assert.equal((await send(planRoute.replace(project, other))).status, 404);
  assert.equal((await send(planRoute, {}, false)).status, 401);
  assert.equal((await send(planRoute, { scopeId: randomUUID(), requestId: randomUUID(), focus })).status, 409);

  const fields = { scopeId, requestId: randomUUID(), focus, ...(compare && { compareAction: 'build' }) };
  if (!team && compare) {
    assert.equal((await send(planRoute, { ...fields, compareAction: 'render' })).status, 409);
    assert.equal((await send(planRoute, { ...fields, compareAction: 'plan' })).status, 409);
    const bad = 'Ask the Film Director to plan a preview.';
    const pending = await send(planRoute,{...fields,focus:bad});
    assert.equal(pending.status,409);
    const kept = await pending.text();
    assert.ok(kept.includes(bad) && kept.includes(fields.requestId));
    assert.match(kept,/Film Director is unavailable for this plan/u);
    assert.match(kept,/option value="build" selected/u);
    assert.equal(missions.list(project).length,1);
  }
  let planPath;
  if (team) {
    planPath = questionLocation;
    assert.equal(replies.length, 2);
    const preview = await (await send(planRoute)).text();
    assert.match(preview, /Compare all 2 replies/u);
    if (long) {
      assert.match(preview, /Read full reply/u);
      assert.ok(preview.includes(advice + '…'));
      assert.ok(!preview.includes('END OF THE PRIVATE REPLY.'));
    }
  } else if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    await withPhone(async page => {
      await page.goto(origin + base);
      await page.getByRole('link', { name: 'Plan from this reply' }).click();
      await page.getByText(chosen.body, { exact: true }).waitFor();
      const choice = page.getByRole('combobox', { name: /Mission comparison/u });
      assert.equal(await choice.inputValue(), '');
      if (compare) await choice.selectOption({ label: 'Build now or plan first' });
      await page.getByLabel('Planning focus').fill(focus);
      fields.requestId = await page.locator('input[name=requestId]').inputValue();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await page.getByRole('button', { name: 'Request mission options' }).click();
      await page.getByRole('heading', { name: 'Plan from Canvas reply', level: 1 }).waitFor();
      planPath = new URL(page.url()).pathname;
    });
  } else planPath = (await post(planRoute, fields)).get('location');
  const planId = planPath.split('/').at(-1);
  if (!team) {
    assert.equal((await post(planRoute, fields)).get('location'), planPath);
    assert.equal((await send(planRoute, { ...fields, compareAction: compare ? '' : 'build' })).status, 409);
    assert.equal((await send(planRoute, { ...fields, focus: 'Changed focus' })).status, 409);
  }
  assert.equal(missions.details(project, planId).state, 'ready');
  assert.deepEqual(store.browserBuildJobs.list(project), []);
  await finishTask();
  if (team) {
    assert.deepEqual(planned[0]?.canvasReply, { author: 'You', text: brief, focus,
      question: precedingQuestion, sourceExcerpt: false, replies: replies.map(task => {
        const { body, excerpt } = adviceExcerpt(task.answer, 1600);
        return { author: task.specialist, text: body, excerpt };
      }) });
    assert.deepEqual(planned[0].reports, []);
    if (long) {
      assert.deepEqual(planned[0].canvasReply.replies.map(r => r.text).sort(),
        ['Keep the color change visible until the next pulse.', advice].sort());
      assert.equal(planned.length, 2);
      assert.deepEqual(planned[1], planned[0]);
      assert.doesNotMatch(JSON.stringify(planned), /END OF THE PRIVATE REPLY/u);
    }
  } else assert.deepEqual(planned[0]?.canvasReply, { author: 'QA & Playtest Lead', text: chosen.body,
    ...(chosen.excerpt && { sourceExcerpt: true }), focus, precedingQuestion });
  assert.equal(planned[0].brief, brief);
  const planningTask = missions.details(project, planId).tasks.at(-1);
  if (long === 'instructions') {
    assert.equal(planned.length, 2);
    assert.equal(planned[0].canvasReply.text, advice);
    assert.equal(planned[0].canvasReply.sourceExcerpt, true);
    assert.equal(planningTask.run_state, 'failed');
    assert.match(planningTask.last_error ?? planningTask.answer, /ended at the text limit/u);
    assert.equal(planningTask.lead_proposal, null);
    assert.deepEqual(store.browserBuildJobs.list(project), []);
    return;
  }
  assert.equal(planningTask.run_state, 'completed', planningTask.last_error ?? planningTask.answer);
  const proposal = JSON.parse(planningTask.lead_proposal);
  assert.doesNotMatch(planningTask.answer, /glow ripple/iu);
  assert.doesNotMatch(JSON.stringify(proposal), /glow ripple/iu);
  const buildIndex = proposal.options.findIndex(candidate => candidate.tasks.length === 1
    && candidate.tasks[0].agentId === portableSpecialist.id && candidate.tasks[0].action === 'build');
  assert.ok(buildIndex >= 0, JSON.stringify(proposal.options));
  const buildTask = proposal.options[buildIndex].tasks[0];
  assert.match(buildTask.instructions, /existing source/u);
  if (focus.includes('“Lantern lit.”')) assert.match(buildTask.instructions, /“Lantern lit\.”/u);
  if (compare) assert.deepEqual(proposal.options.map(option => option.tasks.map(task => task.action)), [['build'], ['plan']]);
  if (compare && (live || (team && !long))) {
    const options = planned[0].assignments.filter(a=>a.actions.includes('plan'));
    assert.deepEqual(options.map(a=>a.roleId),['qa-playtest-lead']);
    assert.equal(proposal.options[1].tasks[0].roleId,'qa-playtest-lead');
    assert.match(proposal.options[1].tasks[0].instructions,/“Lantern lit\.”.*sound off/);
    if(!live)assert.match(proposal.options[1].tasks[0].instructions,/first frame/);
  }
  if (live) {
    for (const task of [...replies, planningTask]) {
      const pinned = switchDesigner && task.specialist === 'Gameplay Designer' ? otherBackend : live;
      assert.equal(task.local_model, pinned.model);
      if (switchDesigner) {
        assert.equal(task.model_provider, pinned === otherBackend ? 'OpenBot transport / Ollama' : 'OpenBot transport / LM Studio');
        assert.equal(task.model_digest, await pinned.installedDigest());
        t.diagnostic([task.specialist, task.model_provider, task.local_model, task.model_digest.slice(0, 12)].join(' · '));
      }
      assert.match(task.model_digest, /^[a-f0-9]{64}$/u);
    }
    assert.equal(reply.model_digest, planningTask.model_digest);
    assert.match(JSON.stringify(proposal.options[buildIndex]), /lantern lit\./iu);
    t.diagnostic(`${replies.length} specialist handoff(s). ${live.provider} ${live.model} at ${reply.model_digest} proposed ${proposal.options.map(o => o.title).join(' / ')}. ${proposal.rationale}`);
  }
  const option = planPath + '/tasks/' + planningTask.id + '/proposal';
  const selection = { option: String(buildIndex) };
  assert.match(await (await send(base)).text(), /Compare mission options/u);
  assert.match(await (await send(base + '/canvas')).text(), /This worker builds the existing source/u);
  missions.saveScope(project, { ...scope, actions: ['plan'] });
  assert.equal((await send(option, selection)).status, 409);
  missions.saveScope(project, scope);
  let workPath;
  if (team && process.env.GAMEBRAIN_TEST_CHROMIUM) {
    await withPhone(async page => {
      await page.goto(origin + base + '/canvas');
      await page.locator('[data-state]', { hasText: /^Live$/u }).waitFor();
      const row = page.locator(`[data-post="handoff-${planningTask.id}"]`);
      const buildOption = row.locator('[data-option="0"]');
      assert.match(await buildOption.locator('summary').textContent(), /^Build · Portable engine worker/u);
      assert.match(await row.locator('[data-option="1"] summary').textContent(), /^Plan · /u);
      await page.locator('#lc-text').fill('Keep this unsent thought.');
      const planToggle = row.locator('[data-option="1"] summary');
      const buildToggle = buildOption.locator('summary');
      const draft = buildOption.getByRole('button', { name: 'Draft this mission' });
      await reachCanvasControl(planToggle);
      await planToggle.tap();
      await reachCanvasControl(buildToggle);
      await buildToggle.tap();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await reachCanvasControl(draft);
      await draft.tap();
      await page.getByText('Mission drafted for review.', { exact: false }).waitFor();
      const linked = buildOption.getByRole('link', { name: 'Open mission' });
      await linked.waitFor();
      workPath = await linked.getAttribute('href');
      assert.equal(new URL(page.url()).pathname, base + '/canvas');
      assert.equal(await page.locator('#lc-text').inputValue(), 'Keep this unsent thought.');
      assert.equal(await row.locator('details[open]').count(), 2);
      await page.goto(origin + planRoute);
      assert.equal(await page.getByLabel('Mission comparison').isVisible(), false);
      await page.getByLabel('Compare all 2 replies').check();
      await page.getByLabel('Mission comparison').selectOption('build');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    });
  } else workPath = (await post(option, selection)).get('location');
  const workId = workPath.split('/').at(-1);
  assert.equal((await post(option, selection)).get('location'), workPath);
  const repeat = await fetch(origin + option, { method: 'POST', headers: { Origin: origin, Cookie: cookie, Accept: 'application/json' },
    body: new URLSearchParams(selection), redirect: 'error' });
  assert.deepEqual(await repeat.json(), { id: workId, existing: true });
  const work = missions.details(project, workId);
  assert.equal(work.tasks[0].instructions, buildTask.instructions);
  assert.doesNotMatch(work.goal, /glow ripple/iu);
  assert.equal(work.state, 'draft');
  if (compare) assert.equal(work.title, 'Build · Portable engine worker');
  assert.equal(work.proposal.mission_id, planId);
  if (team) {
    assert.equal(work.canvasReplyPlan.source.postId, briefId);
    assert.deepEqual(work.canvasReplyPlan.team.replies.map(r => r.postId), replies.map(r => r.id));
  } else assert.equal(work.canvasReplyPlan.source.postId, reply.id);
  assert.deepEqual(JSON.parse(work.tasks[0].input).portable.commands.build, build);
  const workPage = await (await send(workPath)).text();
  assert.match(workPage, team ? /Team replies · 2/u : /Source Canvas reply/u);
  assert.match(workPage, /This worker builds the existing source/u);
  if(compare && (live || (team && !long))){
    const qaPath=(await post(option,{option:'1'})).get('location');
    const draft=missions.details(project,qaPath.split('/').at(-1));
    assert.equal(draft.state,'draft');
    assert.equal(draft.canvasReplyPlan.focus,focus);
    assert.equal(draft.tasks.length,1);
    assert.equal(draft.tasks[0].action,'plan');
    assert.equal(draft.tasks[0].instructions,proposal.options[1].tasks[0].instructions);
    assert.equal(JSON.parse(draft.tasks[0].input).specialistWork.roleId,'qa-playtest-lead');
    assert.deepEqual(store.browserBuildJobs.list(project),[]);
  }
  assert.equal(await worker.tick(), false);
  await post(workPath + '/authorize', { mode: 'yolo', reviewed: work.reviewKey });
  await finishTask();
  const [completed] = missions.details(project, workId).tasks;
  assert.equal(completed.run_state, 'completed', completed.answer);
  const [saved] = store.browserBuildJobs.list(project);
  await post(base + '/revisions', { browserBuildId: saved.id, destination: 'browser', label: 'Lantern cue', notes: 'Reviewed browser export.' });
  const [revision] = store.projectDetails(project).revisions;
  assert.equal(revision.mission_id, workId);
  const revisionRoute = base + '/revisions/' + revision.id;
  const player = await (await send(revisionRoute + '/play')).text();
  const [, entry] = /src="(\/screen-assets\/[A-Za-z0-9_-]+\/)"/u.exec(player) ?? [];
  assert.ok(entry);
  const privateEntry = await send(entry + 'index.html');
  assert.equal(privateEntry.status, 200);
  assert.equal(await privateEntry.text(), source);
  assert.equal((await send(revisionRoute + '/publish', {})).status, 409);
  await post(revisionRoute + '/review', { decision: 'accepted', reviewer: 'QA', evidence: 'The visual cue is readable with audio muted.' });
  await post(revisionRoute + '/publish', {});
  const release = store.catalog()[0].id;
  assert.equal(await (await send('/play-assets/' + release + '/index.html', undefined, false)).text(), source);
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    await withPhone(async page => {
      await page.goto(origin + '/releases/' + release + '/play');
      const { game, pulse } = await waitingGame(page);
      await pulse.tap();
      await game.getByText('Lantern lit.', { exact: true }).waitFor();
      assert.equal(await game.locator('#count').textContent(), '1');
    }, false);
  }
  if (switchDesigner) {
    assert.ok(!(await (await send(designer)).text()).includes('id="saved-model-work"'));
    const next = (await post(questionPath, { scopeId: missions.saveScope(project, scope), requestId: randomUUID(),
      question: 'Suggest one way to check the exact “Lantern lit.” message after Send pulse.', 'role-gameplay-designer': 'yes' })).get('location');
    await finishTask();
    const [later] = missions.details(project, next.split('/').at(-1)).tasks;
    assert.equal(later.run_state, 'completed', later.last_error ?? later.answer);
    assert.equal(later.specialist, 'Gameplay Designer');
    assert.equal(later.model_provider, 'OpenBot transport / LM Studio');
    assert.equal(later.model_digest, await live.installedDigest());
    assert.equal(later.local_model, live.model);
    const original = missions.details(project, replyMissionId).tasks.find(step => step.specialist === later.specialist);
    assert.equal(original.model_digest, await otherBackend.installedDigest());
    assert.notEqual(original.model_digest, later.model_digest);
    t.diagnostic('Following the switch · ' + later.specialist + ' · ' + later.model_provider + ' · ' + later.local_model);
  }
  if (!team || (live && !nativeSource)) return;
  const reviewRoute = base + '/workbench/source-review';
  const from = { fromMission: planId, fromTask: planningTask.id, option: String(buildIndex) };
  const sourceLink = reviewRoute + '?' + new URLSearchParams(from);
  assert.match(await (await send(base + '/canvas')).text(), /Propose a code change/u);
  assert.match(await (await send(sourceLink)).text(), /Allow Plan for the Project Source Review Specialist/u);
  assert.equal((await send(sourceLink.replace(project, other))).status, 404);
  assert.equal((await send(sourceLink.replace(planningTask.id, reply.id))).status, 404);
  const scopeWithReview = { ...scope, agentIds: [...scope.agentIds, sourceSpecialist.id, browserQaSpecialist.id],
    actions: ['plan', 'improve', 'build', 'test'] };
  const editScopeId = missions.saveScope(project, scopeWithReview);
  assert.equal((await send(reviewRoute + '/files', { scopeId: editScopeId }, false)).status, 401);
  assert.equal((await send(reviewRoute + '/files', { scopeId })).status, 409);
  const editFields = { ...from, scopeId: editScopeId, requestId: randomUUID(), paths: 'scene.html',
    question: 'The owner wants two pulses before the lantern lights. Change only the comparison threshold from 1 to 2 in ++pulses >= 1. Keep both exact messages, selectors and everything else. Verify the first tap still reads Signal waiting. and the second reads Lantern lit.' };
  assert.equal((await send(reviewRoute, editFields, false)).status, 401);
  assert.equal((await send(reviewRoute, { ...editFields, scopeId })).status, 409);
  assert.equal((await send(reviewRoute, { ...editFields, paths: '../outside.html' })).status, 400);
  const preview = { scopeId: editScopeId, requestId: randomUUID(), builder: portableSpecialist.id, ...(chrome &&
    { profile: 'phone', plan: 'tap #pulse\nexpect text #status | Signal waiting.\ntap #pulse\nexpect text #status | Lantern lit.' }) };
  if (combined) Object.assign(editFields, preview, { previewAction: 'start' });
  async function configurePreview(form) {
    await form.getByLabel('Preview builder').selectOption(preview.builder);
    await form.getByText('Check the preview automatically (optional)', { exact: true }).click();
    await form.getByLabel('Browser profile').selectOption(preview.profile);
    await form.getByLabel('Playtest steps').fill(preview.plan);
  }
  let reviewPath;
  if (chrome) await withPhone(async page => {
    await page.goto(origin + base + '/canvas');
    await page.locator('[data-state]', { hasText: /^Live$/u }).waitFor();
    const option = page.locator(`[data-post="handoff-${planningTask.id}"] [data-option="${buildIndex}"]`);
    const toggle = option.locator('summary');
    await reachCanvasControl(toggle);
    await toggle.click();
    const propose = option.getByRole('link', { name: 'Propose a code change' });
    await reachCanvasControl(propose);
    const [tab] = await Promise.all([page.waitForEvent('popup'), propose.click()]);
    await tab.getByRole('heading', { name: 'Propose a code change' }).waitFor();
    await tab.getByRole('heading', { name: 'Build · Portable engine worker' }).waitFor();
    assert.equal(tab.url(), origin + sourceLink);
    await tab.getByLabel('What should change').fill(editFields.question);
    await tab.getByText('Browse project files', { exact: true }).tap();
    const choose = tab.getByRole('button', { name: /^scene\.html/u });
    await choose.waitFor();
    assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth), 390);
    await choose.tap();
    assert.equal(await tab.getByLabel('Project file').inputValue(), editFields.paths);
    if (combined) {
      const split = tab.getByLabel('Split the edit across specialists');
      await split.check();
      await tab.getByText('Browse project files', { exact: true }).tap();
      await tab.getByRole('button', { name: /^export\.mjs/u }).tap();
      assert.equal(await tab.getByLabel('Project file').inputValue(), 'scene.html\nexport.mjs');
      await tab.locator('[name=role0]').selectOption('gameplay-designer');
      await tab.locator('[name=role1]').selectOption('gameplay-designer');
      assert.equal(await tab.locator('[name=role1]').evaluate(select => select.validity.customError), true);
      await tab.locator('[name=role1]').selectOption('browser-release-specialist');
      assert.equal(await tab.locator('[name=role1]').evaluate(select => select.validity.customError), false);
      assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth), 390);
      await split.uncheck();
      await tab.getByLabel('Project file').fill(editFields.paths);
    }
    assert.equal(await tab.getByLabel('What should change').inputValue(), editFields.question);
    editFields.requestId = await tab.locator('input[name=requestId]').inputValue();
    assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth), 390);
    if (combined) {
      await tab.getByText('Propose and build in one mission', { exact: true }).tap();
      await configurePreview(tab.locator('.source-preview'));
      assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth), 390);
      await tab.getByRole('button', { name: 'Start edit and preview · Scoped YOLO' }).tap();
    } else await tab.getByRole('button', { name: 'Draft source review' }).click();
    await tab.getByText('Original Canvas proposal', { exact: true }).waitFor();
    reviewPath = new URL(tab.url()).pathname;
  });
  else reviewPath = (await post(reviewRoute, editFields)).get('location');
  assert.equal((await post(reviewRoute, editFields)).get('location'), reviewPath);
  assert.equal((await send(reviewRoute, { ...editFields, option: '1' })).status, 409);
  function details(path) { return missions.details(project, path.split('/').at(-1)); }
  async function approve(path) {
    assert.equal(details(path).state, 'draft');
    assert.equal(await worker.tick(), false);
    await post(path + '/authorize', { mode: 'yolo', reviewed: details(path).reviewKey });
  }
  const reviewed = details(reviewPath);
  assert.deepEqual(reviewed.canvasReplyPlan, work.canvasReplyPlan);
  assert.match(await (await send(reviewPath)).text(), /Original Canvas proposal/u);
  if (combined) {
    assert.equal(reviewed.state, 'ready');
    assert.deepEqual(reviewed.tasks.map(task => task.action), chrome ? ['plan', 'build', 'test'] : ['plan', 'build']);
    assert.equal((await send(reviewRoute, { ...editFields, previewAction: 'draft' })).status, 409);
    assert.match(await (await send(reviewPath)).text(), /before you see it/u);
  } else await approve(reviewPath);
  await finishTask();
  const [edit] = details(reviewPath).tasks;
  assert.equal(edit.run_state, 'completed', edit.answer ?? edit.last_error);
  assert.ok(edit.source_change, edit.answer);
  const proposed = JSON.parse(edit.source_change);
  const expected = source.replace('++pulses >= 1', '++pulses >= 2');
  assert.equal(source.replace(proposed.before, proposed.after), expected);
  const reviewTask = reviewPath + '/tasks/' + edit.id;
  const previewRoute = reviewTask + '/source-preview';
  assert.equal((await send(previewRoute, { ...preview, builder: 'unregistered' })).status, 409);
  assert.equal((await send(previewRoute.replace(project, other), preview)).status, 404);
  let previewPath = reviewPath;
  if (combined) {
    await post(reviewPath + '/pause', {});
    assert.equal(await worker.tick(), false);
    await post(reviewPath + '/resume', {});
  } else {
    if (chrome) await withPhone(async page => {
      await page.goto(origin + reviewPath);
      await page.getByText('Preview without applying', { exact: true }).click();
      const form = page.locator('.source-preview form');
      await configurePreview(form);
      preview.requestId = await form.locator('input[name=requestId]').inputValue();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await form.getByRole('button', { name: 'Draft playable preview' }).click();
      await page.getByText('Open the source proposal', { exact: true }).waitFor();
      previewPath = new URL(page.url()).pathname;
    });
    else previewPath = (await post(previewRoute, preview)).get('location');
    assert.equal((await post(previewRoute, preview)).get('location'), previewPath);
    assert.equal((await send(previewRoute, { ...preview, scopeId })).status, 409);
    if (chrome) assert.equal((await send(previewRoute, { ...preview, plan: 'expect visible #pulse' })).status, 409);
    assert.equal((await send(previewPath + '/tasks/' + details(previewPath).tasks[0].id + '/remove', {})).status, 409);
    assert.match(await (await send(previewPath)).text(), /replacement applies to the staged build copy/u);
    await approve(previewPath);
  }
  async function buildAndCheck() {
    await finishTask();
    if (chrome) await finishTask();
  }
  if (combined && chrome) {
    await withPhone(async page => {
      await page.goto(origin + previewPath);
      const summary = page.getByText('Review pipeline commands and inputs', { exact: true });
      await summary.tap();
      await summary.focus();
      await buildAndCheck();
      await page.getByText('Preview ready · Playtest passed', { exact: true }).waitFor();
      await page.locator('[data-awaiting-report]').first().waitFor({ state: 'detached' });
      assert.equal(await summary.evaluate(item => item.parentElement.open && item === document.activeElement), true);
    });
  } else await buildAndCheck();
  const built = details(previewPath).tasks[combined ? 1 : 0];
  assert.equal(built.run_state, 'completed', built.last_error ?? built.answer);
  const { sourcePreview } = JSON.parse(built.input);
  const candidate = store.revisionWebBuild(project, sourcePreview.revisionId);
  assert.equal(candidate.build.provenance.stagedChange.file.sha256, proposed.resultHash);
  assert.equal(candidate.build.provenance.stagedChange.taskId, edit.id);
  assert.equal(await readFile(join(workspace, 'scene.html'), 'utf8'), source);
  assert.equal((await store.browserBuildJobs.list(project)).length, 1);
  if (chrome) {
    const check = details(previewPath).tasks.at(-1);
    assert.equal(check.run_state, 'completed', check.answer ?? check.last_error);
    assert.equal(check.browser_qa_outcome, 'passed', check.answer);
    await withPhone(async page => {
      await page.goto(origin + previewPath);
      await page.getByRole('link', { name: 'Play staged change' }).click();
      const { game, pulse } = await waitingGame(page);
      await pulse.tap();
      await game.locator('#count').filter({ hasText: /^1$/u }).waitFor();
      assert.equal(await game.locator('#status').textContent(), 'Signal waiting.');
      await pulse.tap();
      await game.locator('#count').filter({ hasText: /^2$/u }).waitFor();
      await game.getByText('Lantern lit.', { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    });
  }
  if (!live && !combined) {
    const retry = { ...preview, requestId: randomUUID(), ...(chrome && { plan: 'tap #pulse\nexpect text #status | Lantern lit.' }) };
    const secondPreview = (await post(previewRoute, retry)).get('location');
    await approve(secondPreview);
    await finishTask();
    const [rebuilt] = details(secondPreview).tasks;
    assert.equal(rebuilt.run_state, 'completed', rebuilt.last_error ?? rebuilt.answer);
    assert.notEqual(JSON.parse(rebuilt.input).sourcePreview.revisionLabel, sourcePreview.revisionLabel);
    if (chrome) {
      await finishTask();
      const check = details(secondPreview).tasks[1];
      assert.equal(check.browser_qa_outcome, 'failed', check.answer ?? check.last_error);
      assert.ok(check.browser_finding_id);
    }
    assert.equal(await readFile(join(workspace, 'scene.html'), 'utf8'), source);
  }
  const apply = (await post(reviewTask + '/source-change', {})).get('location');
  assert.equal(await readFile(join(workspace, 'scene.html'), 'utf8'), source);
  await approve(apply);
  await finishTask();
  assert.equal(await readFile(join(workspace, 'scene.html'), 'utf8'), expected);
  assert.equal((await send(previewRoute, { ...preview, requestId: randomUUID() })).status, 409);
  assert.equal((await send('/play-assets/' + release + '/index.html', undefined, false)).status, 200);
  assert.equal(await (await send('/play-assets/' + release + '/index.html', undefined, false)).text(), source);
  const [applied] = details(apply).tasks;
  const undo = (await post(apply + '/tasks/' + applied.id + '/undo-source', { reason: 'Return to the released timing.' })).get('location');
  await approve(undo);
  await finishTask();
  assert.equal(await readFile(join(workspace, 'scene.html'), 'utf8'), source);
  assert.equal(store.revisionWebBuild(project, sourcePreview.revisionId).build.provenance.stagedChange.file.sha256, proposed.resultHash);
  if (nativeSource) t.diagnostic('Local Codex via OpenBot proposed ' + proposed.before + ' → ' + proposed.after + '. Staged, applied and restored ' + proposed.resultHash);
  if (oneMission) {
    await writeFile(join(workspace, 'cue.css'), '#status { color: #888; }');
    const fields = { ...from, scopeId: editScopeId, requestId: randomUUID(), paths: 'scene.html\ncue.css',
      sourceTeam: 'yes', sourceLead: 'yes', question: 'Require two pulses and use brighter status text.' };
    const delegated = (await post(reviewRoute, fields)).get('location');
    assert.equal((await post(reviewRoute, fields)).get('location'), delegated);
    assert.equal((await send(reviewRoute, { ...fields, question: 'Different goal.' })).status, 409);
    assert.deepEqual(details(delegated).canvasReplyPlan, work.canvasReplyPlan);
    await approve(delegated);
    await finishTask();
    const [lead] = details(delegated).tasks;
    assert.equal(lead.run_state, 'completed', lead.answer);
    await finishTask();
    const [, assignment] = details(delegated).tasks;
    assert.equal(assignment.run_state, 'completed', assignment.answer);
    assert.deepEqual(JSON.parse(assignment.source_change).team.map(member => member.path), ['scene.html', 'cue.css']);
    assert.equal(await readFile(join(workspace, 'scene.html'), 'utf8'), source);
    assert.equal(await readFile(join(workspace, 'cue.css'), 'utf8'), '#status { color: #888; }');
  }
}
