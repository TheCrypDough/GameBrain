import {setRequest,setChoices} from '../src/figure/art-direction.mjs';
import {props,prop} from '../src/figure/stage-dressing.mjs';
import {setCues,stageDirection} from '../src/figure/set-direction.mjs';
import { roleSkill } from '../src/role-skills.mjs';
import { adviceExcerpt } from '../src/dispatch-task.mjs';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { promisify } from 'node:util';
import { createFilmRunner, ffmpegSpecialist } from '../src/film-runner.mjs';
import { createLmStudioModel } from '../src/lm-studio-model.mjs';
import { renderStage } from '../src/animatic-render.mjs';
import { productionReview } from '../src/production-review.mjs';
import { courierGame, courierVersion } from '../src/sky-courier.mjs';
import { beaconRun } from '../fixtures/three/beacon-run/build.mjs';
import { rehearsalRequest } from '../src/rehearsal-review.mjs';
import { renderedTrial, testedTrial } from '../src/rehearsal-saves.mjs';
import { replayTip } from '../src/crew-comparison.mjs';
import { stageRequest, timingExperiment } from '../src/animatic.mjs';
import { stagePlacements } from '../src/plan-stage.mjs';
import { retakeAdvice, soundEvidence, soundExercises, timingOptions } from '../src/sound-review.mjs';
import { filmScene, gameScenes, gameScreeningPath, playableScenes } from '../src/saved-scenes.mjs';
import { filmOutcomes, savedFilmPaths } from '../src/film-outcomes.mjs';
import { buildMoments, sceneToken, stageSceneTeaser } from '../src/scene-teaser.mjs';
import { rehearsalMedia, rehearsalSource } from '../src/release-rehearsal.mjs';
import { createTeaserResponses } from '../src/teaser-responses.mjs';
import { assemblePlayableFilm, validateFilm } from '../src/playable-film.mjs';
import { cueTime, stageSound } from '../src/stage-sound.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { browserQaPlan, browserQaSpecialist } from '../src/browser-qa-plan.mjs';
import { createBrowserQaRunner } from '../src/browser-qa-runner.mjs';
import { createWorkbenchFiles } from '../src/workbench-files.mjs';
import { creativeGuides, creatorHandoff, delegationFormat, delegationReport, handoffFocus } from '../src/creative-guide.mjs';
import { audienceComparison, playableComparison, repeatComparison, studioLead } from '../src/lead-review.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createModelTrial, matchesPrototypePrompt, modelTrialSpecialist, prototypeInput } from '../src/model-trial.mjs';
import { productionRequest } from '../src/production-handoff.mjs';
import { guidedGame } from '../src/guided-game.mjs';
import { prototypeRepairInput, readPrototypePatch } from '../src/prototype-repair.mjs';
import { prototypeEditInput, readPrototypeEdit } from '../src/prototype-edit.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createOpenBotTextBackend } from '../src/openbot-text-backend.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createWebBuilds, webBuildFingerprint } from '../src/web-build.mjs';
import { findSpecialist, specialistConsultant } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { backupStudio, restoreStudioBackup } from '../src/studio-recovery.mjs';
import { zipEntries } from '../fixtures/zip-entries.mjs';

test('a saved film idea goes from guided specialist replies through a lead comparison to a chosen draft',
  { timeout: 600_000 }, t => exercise(t, false));
test('independent replies can also stage the interactive guide', { timeout: 600_000 }, t => exercise(t, false, 'interactive'));
test('a game brief can explore a first audience before a build exists', { timeout: 600_000 }, t => exercise(t, false, 'audience', true));
for (const guideId of Object.keys(creativeGuides)) {
  test(`the ${guideId} department lead delegates to the selected crew before the Main Studio Agent compares replies`,
    { timeout: 960_000 }, t => exercise(t, true, guideId));
}

function campaignOptions() {
  return { recommendation: 2, rationale: 'See if the silence invites a question.', options: [
    { audience: 'Fans of <quiet suspense>', hook: 'What sound would you hope to hear next?', cue: 'The motor dies.', check: 'question', tradeoff: 'The stakes may be unclear.' },
    { audience: 'Short film clubs', hook: 'What will you see when the doors open?', cue: 'A bell rings', check: 'image', tradeoff: 'The clue may give away the ending.' }
  ] };
}

test('a directed handoff keeps the film cue and player action distinct and binds names to the crew', () => {
  const prior = 'Start the turn at the bell in both versions.';
  const advice = creatorHandoff({ creatorHandoff:{ watchPlay:{ film:'Second bell',play:'Turn at will' } }, project:{ title:'The second bell' },
    delegatedTask:{ lead:'Creative Director', previous:{ author:'Film Director',text:prior } } },findSpecialist('animator'));
  const proposal = { response:'change',reason:'The player can wait so the bell cannot force a turn.',
    filmDirection:'Turn on the second bell.', playerResponse:'Let the player turn after the bell has faded.',
    next:'wait' };
  const good = advice.read(JSON.stringify(proposal));
  assert.equal(good.answer, 'Adjust Film Director · ' + proposal.reason + '\nFilm · Second bell — ' + proposal.filmDirection +
    '\nPlay · Turn at will — ' + proposal.playerResponse + '\nTry this · Play once right away and once after waiting. Wait before the input. Does the response follow your action both times?');
  for (const next of [prior,'What value should I use?','toString']) {
    assert.throws(() => advice.read(JSON.stringify({ ...proposal,next })),/listed timing check/u);
  }
  assert.throws(() => advice.read(JSON.stringify({ ...proposal, playerResponse:'Force the player to move on the second bell.' })),/cues separate/u);
  const keeping = creatorHandoff({ creatorHandoff:{ watchPlay:{ film:'Second bell',play:'Turn at will' },next:'editor' },
    delegatedTask:{ lead:'Creative Director',previous:{ author:'Animator',text:good.answer } } },findSpecialist('rigging-specialist'));
  const newStep = { ...proposal, response:'keep', next:'Check the hood on an extreme turn.' };
  assert.throws(() => keeping.read(JSON.stringify(newStep)), /new creative decision/u);
  const partial = keeping.read(JSON.stringify({ ...newStep, filmDirection:'Anchor the hood at the collar.' })).answer;
  assert.match(partial,/faded\. \(kept from Animator\)/u);
  assert.match(partial,/For Editor · Check the hood/u);
  const exact = 'a'.repeat(319);
  assert.ok(advice.read(JSON.stringify({ ...proposal,reason:exact + '.' })).answer.includes(exact));
  assert.throws(() => advice.read(JSON.stringify({ ...proposal,reason:exact + 'a' })), /concrete directions/u);
  for (const bad of [{ filmDirection:'The second bell' },{ filmDirection:'?' },{ response:'approved' },{ playerResponse:null },
    { playerResponse:proposal.filmDirection },{ grant:'yes' }]) {
    assert.throws(() => advice.read(JSON.stringify({ ...proposal,...bad })),/Give concrete directions/u);
  }
});

test('a set handoff offers only supported scene changes and leaves an edited request open ended',()=>{
  for(const dressing of [[],[prop('door'),prop('chair')],Object.keys(props).map(kind=>prop(kind))]){
    const plan={dressing},goal='A quiet doorway.\n'+setRequest(plan);
    assert.ok(goal.length<705);
    assert.equal(setChoices('character-designer',goal,plan),undefined);
    for(const id of ['environment-artist','prop-artist']){
      const setEdits=setChoices(id,goal,plan);
      assert.equal(setChoices(id,goal.replace('Now on set','Custom'),plan),undefined);
      assert.ok(setEdits.length>1);
      const work={creatorHandoff:{setEdits},delegatedTask:{lead:'Art & Assets Lead'}};
      const advice=creatorHandoff(work,findSpecialist(id),goal);
      const pass={response:'change',reason:'The silhouette could blend into the wall.',
        next:'Look for the doorway at half size.'};
      assert.deepEqual(advice.format.properties.proposal.enum,setEdits);
      for(const proposal of setEdits){
        const reading=advice.read(JSON.stringify({...pass,proposal}));
        assert.ok(reading.answer.includes(proposal));
        if(proposal.startsWith('Keep'))continue;
        const draft=stageDirection(setCues(proposal),dressing);
        assert.ok(draft.modified,proposal);
        assert.equal(draft.items.length,dressing.length+(proposal.startsWith('Add')?1:-1));
      }
      assert.throws(()=>advice.read(JSON.stringify({...pass,proposal:'Add a stone pillar.'})),/available change/u);
      const repair=advice.repair();
      assert.deepEqual(repair.format.required,['proposal']);
      assert.ok(repair.read(JSON.stringify({proposal:setEdits[0]})).answer.includes(setEdits[0]));
    }
  }
});

test('each role gets its own decision and cannot put a player instruction in the film cut',()=>{
  const work={
    creatorHandoff:{watchPlay:{film:'At the second bell',play:'Only when I turn'},next:'editor'},
    delegatedTask:{lead:'Creative Director',previous:{author:'Gameplay Designer',text:'Keep the instrument out of sight.'}}
  };
  const sound=creatorHandoff(work,findSpecialist('sound-effects-designer'));
  const edit=creatorHandoff({...work,creatorHandoff:{watchPlay:work.creatorHandoff.watchPlay}},findSpecialist('editor'));
  assert.match(sound.guidance,/audible choices only/u);
  assert.match(edit.guidance,/edit decisions/u);
  assert.match(sound.format.properties.filmDirection.description,/sound/u);
  assert.doesNotMatch(sound.guidance,/visible result/u);
  const read=changes=>sound.read(JSON.stringify({
    response:'change',reason:'A sustained high note could hide the bow scraping.',
    filmDirection:'Let a single pluck die away into the engine hum.',
    playerResponse:'A dry scrape of the bow cuts through the hum.',
    next:'Hold the wide shot across the scrape.',...changes
  }));
  assert.match(read({}).answer,/For Editor · Hold the wide shot/u);
  assert.throws(()=>read({next:'Hold the voice onset until the player turns.'}),/shared cue/u);
  const repair=sound.repair();
  assert.deepEqual(repair.format.required,['next']);
  assert.ok(!repair.guidance.includes('voice onset'));
  const fixed=repair.read(JSON.stringify({next:'Bridge the cut with the same short pluck.'}));
  assert.match(fixed.answer,/Let a single pluck/u);
  assert.match(fixed.answer,/For Editor · Bridge the cut/u);
  for (const data of [
    {filmDirection:'Fade to silence only upon player turn.'},
    {filmDirection:'Let the note swell when I turn.'},
    {playerResponse:'Make the bow audible at second-bell.'},
    {playerResponse:'Bring in the bow on the SECOND BELL.'}
  ]) assert.throws(()=>read(data),/cues separate/u);
  assert.match(read({filmDirection:'Cut to the record player in the empty cabin.'}).answer,/record player/u);
});

test('a cut-off assignment retries just the unfinished decision and keeps the two cues together',()=>{
  const cues={film:'As the radio falls silent',play:'Only when I turn'};
  const work={creatorHandoff:{watchPlay:cues,next:'blender-camera-and-shots-specialist'},
    delegatedTask:{lead:'Creative Director'}};
  const role=findSpecialist('storyboard-artist');
  const report=creatorHandoff(work,role);
  const good={response:'change',reason:'A wide view could give away the second operator.',
    filmDirection:'Frame the radio against a nearly empty shelf.',
    playerResponse:'Reveal the second headset hanging on the chair.',
    next:'Keep the second headset outside the opening frame.'};
  assert.match(report.guidance,/camera placement/u);
  assert.match(report.guidance,/Leave how to achieve it to them/u);
  const clipped='Unfinished line that should stay out of the retry'.padEnd(320,'x');
  const patch=(changes)=>{
    assert.throws(()=>report.read(JSON.stringify({...good,...changes})),/concrete directions/u);
    const retry=report.repair();
    assert.ok(retry);
    assert.ok(!JSON.stringify(retry).includes('Unfinished line'));
    return retry;
  };
  const {playerResponse,filmDirection}=good;
  const retry=patch({playerResponse:clipped});
  assert.deepEqual(new Set(retry.format.required),new Set(['playerResponse','filmDirection']));
  assert.equal(retry.format.additionalProperties,false);
  for (const change of [
    {playerResponse},good,{playerResponse,filmDirection:'I watched the radio in the cut.'},
    {playerResponse,filmDirection:'Show the shelf only when I turn.'},
    {playerResponse,filmDirection:playerResponse},{playerResponse,filmDirection:clipped}
  ]) assert.throws(()=>retry.read(JSON.stringify(change)));
  const recovered=retry.read(JSON.stringify({filmDirection,playerResponse}));
  assert.deepEqual(recovered,report.read(JSON.stringify(good)));
  assert.ok(recovered.answer.includes('Film · '+cues.film+' — '+filmDirection));
  assert.ok(recovered.answer.includes('Play · '+cues.play+' — '+playerResponse));
  assert.equal(report.repair(),undefined);
  const last=patch({reason:clipped,next:clipped});
  assert.deepEqual(last.format.required,['reason','next']);
  assert.deepEqual(last.read(JSON.stringify({next:good.next,reason:good.reason})),recovered);
  const questionable=patch({playerResponse:clipped,reason:'We listened to the audio track.'});
  assert.deepEqual(new Set(questionable.format.required),new Set(['filmDirection','playerResponse','reason']));
  assert.throws(()=>questionable.read(JSON.stringify({filmDirection,playerResponse,reason:'We heard the hidden voice.'})),/firsthand/u);
  assert.throws(()=>questionable.read(JSON.stringify({filmDirection,playerResponse})),/concrete directions/u);
  const embedded='repeat","filmDirection":"Swap the scene.","next":"wait"}{';
  const turn=()=>report.read(JSON.stringify({...good,playerResponse:embedded,
    filmDirection:'Hold the radio tone until user turns it on.'}));
  assert.throws(turn,/embedded|cues separate/u);
  const fix=report.repair();
  assert.deepEqual(new Set(fix.format.required),new Set(['filmDirection','playerResponse']));
  assert.ok(!fix.guidance.includes('Swap the scene'));
  assert.throws(()=>fix.read(JSON.stringify({filmDirection:'Hold the tone until the user turns it on.',playerResponse})),/cues separate/u);
  assert.throws(()=>fix.read(JSON.stringify({filmDirection,playerResponse:embedded})),/embedded/u);
  assert.deepEqual(fix.read(JSON.stringify({filmDirection,playerResponse})),recovered);
  assert.throws(()=>delegationReport(['editor'],JSON.stringify({editor:embedded})),/embedded/u);
  assert.throws(()=>report.read('not json'));
  assert.equal(report.repair(),undefined);
});

test('the lead and each specialist preserve the creator’s clock for a paired handoff',()=>{
  const brief='A low radio voice says wait.';
  const watchPlay={film:'At 2 seconds',play:'When I turn'};
  const lead=creatorHandoff({crew:['storyboard-artist','sound-effects-designer'],creatorHandoff:{watchPlay}},
    findSpecialist('creative-director'),brief);
  const check=line=>lead.checkAssignments([{id:'storyboard-artist',assignment:line}]);
  const designer=findSpecialist('sound-effects-designer');
  const withCues=handoffFocus(designer,watchPlay);
  assert.match(withCues,/audible choices/u);
  assert.doesNotMatch(withCues,/onset|duration/u);
  assert.match(handoffFocus(designer),/duration and onset/u);
  const proposal=creatorHandoff({creatorHandoff:{watchPlay,next:designer.id},delegatedTask:{lead:'Creative Director'}},
    findSpecialist('gameplay-designer'),brief);
  assert.match(proposal.guidance,/audible choices/u);
  assert.doesNotMatch(proposal.guidance,/duration and onset/u);
  const send=next=>proposal.read(JSON.stringify({response:'keep',filmDirection:'Leave a light burning next to the old radio.',
    playerResponse:'Reveal the second dial in the broken mirror.',reason:'The light might draw attention away from the speaker.',next}));
  for(const note of ['Activate the speaker at 3 seconds.', 'Add a pause of 0.8s.', 'Delay by 5 s.', 'Hold for ten frames.',
    'Switch on frame #54.', 'Put 400 ms between the words.', 'Start eleven seconds late.']){
    assert.throws(()=>check(note),/only the timing/u);
    assert.throws(()=>send(note),/only the timing/u);
  }
  assert.doesNotThrow(()=>check('At 2 seconds, turn the receiver down.'));
  assert.doesNotThrow(()=>send('Choose one sound, with the quieter ones muted.'));
  assert.doesNotThrow(()=>check('Use a 50 mm lens on the second operator.'));
});

test('a writer can propose a character’s spoken memory without claiming a real inspection',()=>{
  const work={creatorHandoff:{next:'dialogue-specialist'},delegatedTask:{lead:'Narrative & Worlds Lead'}};
  const tryLine=(role,change)=>creatorHandoff(work,findSpecialist(role)).read(JSON.stringify({
    response:'keep',proposal:'The worker lowers his voice and checks the lock.',
    reason:'Admitting too much removes the need to ask again.',
    next:'Try a line that gives away one detail.',...change
  }));
  const next="The dock worker says 'I saw it, but I can't talk about it.' with a downward glance.";
  assert.ok(tryLine('npc-writer',{next}).answer.includes(next));
  assert.match(tryLine('dialogue-specialist',{proposal:"Say 'I saw her at the loading bay' with a downward glance."}).answer,/loading bay/u);
  assert.match(tryLine('screenwriter',{proposal:'Mina whispers, “We heard the bell from the pier.”'}).answer,/We heard/u);
  assert.match(tryLine('voice-specialist',{next:'Try the line "I saw the captain leaving" softly.'}).answer,/I saw/u);
  for(const change of [{next:'I saw it, but I can’t talk about it.'},
    {next:'The worker says “I saw the clip last night.”'},
    {next:'The worker says “I heard it.” I tested the sound.'},
    {next:'The worker says “We verified it.”'}, {reason:next}]) {
    assert.throws(()=>tryLine('npc-writer',change),/firsthand/u);
  }
  assert.throws(()=>tryLine('editor',{next}),/firsthand/u);
  const watchPlay={film:'At the dock',play:'When I point to the boat'};
  const pair=creatorHandoff({...work,creatorHandoff:{watchPlay}},findSpecialist('dialogue-specialist'));
  const say=playerResponse=>pair.read(JSON.stringify({response:'keep',reason:'She might reveal too much.',
    filmDirection:'Mina says “I heard a distant bell.”',playerResponse,next:'control'}));
  assert.match(say('Mina says “I saw her leave.”').answer,/I saw her leave/u);
  assert.throws(()=>say('Mina says “I saw the render.”'),/firsthand/u);
  assert.throws(()=>say('I saw her leave.'),/firsthand/u);
});

test('a costume handoff needs a design choice in each format, beyond the creator’s cue',()=>{
  const watchPlay={film:'At the second bell',play:'When I choose to turn'};
  const role=findSpecialist('fashion-and-costume-designer');
  const plan=creatorHandoff({creatorHandoff:{watchPlay,next:'cloth-and-deformation-specialist'},
    delegatedTask:{lead:'Main studio agent'}},role);
  assert.match(plan.guidance,/cut and fabric/u);
  const nextVoice=id=>creatorHandoff({creatorHandoff:{watchPlay},delegatedTask:{lead:'Creative Director'}},findSpecialist(id)).guidance;
  assert.match(nextVoice('cloth-and-deformation-specialist'),/supporting panel on the garment/u);
  assert.match(nextVoice('animator'),/anatomy and weight shift/u);
  const ask=fields=>plan.read(JSON.stringify({response:'keep',reason:'A stiff hood can hide the eyes.',
    next:'Check the lining against the cheek during a turn.',...fields}));
  const filmDirection='A wide seam outlines Mina’s temple.';
  const playerResponse='A short gusset lets the collar slip under her jaw.';
  for(const detail of [watchPlay.film, 'At the SECOND bell!', 'At the second bell — ']){
    assert.throws(()=>ask({filmDirection:detail,playerResponse}),/creative detail/u);
    const retry=plan.repair();
    assert.deepEqual(retry.format.required,['filmDirection','playerResponse']);
    const response=retry.read(JSON.stringify({filmDirection,playerResponse}));
    assert.match(response.answer,/Film · At the second bell — A wide seam/u);
    assert.match(response.answer,/Play · When I choose to turn — A short gusset/u);
  }
  assert.throws(()=>ask({filmDirection,playerResponse:watchPlay.play}),/creative detail/u);
  const first=ask({filmDirection,playerResponse}).answer;
  assert.equal(ask({filmDirection:watchPlay.film+', '+filmDirection,playerResponse:watchPlay.play+' — '+playerResponse}).answer,first);
  assert.ok(ask({filmDirection:'The seam catches light at the second bell.',playerResponse}).answer.includes('light at the second bell.'));
});

test('a practice return applies the lesson to a different check on the original project', () => {
  const proposal={response:'keep',reason:'A closed collar can hide the turn of the chin.',
    filmDirection:'Raise the chin above the edge of the coat.',
    playerResponse:'Lift the chin as the player starts to turn.',next:'isolate'};
  const work={creatorHandoff:{watchPlay:{film:'A chime',play:'Turn at will'},
    practice:{note:'The fabric covered her cheek.',timingChanged:true,fitChanged:true}},delegatedTask:{lead:'Technical Art Lead'}};
  const advice=()=>creatorHandoff(work,findSpecialist('animator'));
  const read=patch=>advice().read(JSON.stringify({...proposal,...patch})).answer;
  const first=read({});
  assert.match(first,/Both the hood and the timing changed/u);
  assert.match(first,/Try this · Keep the action/u);
  assert.throws(()=>read({next:'wait'}),/listed timing check/u);
  for(const reason of ['I watched the clip twice.','We can hear the chime.','Match the seam observed in film.']){
    assert.throws(()=>read({reason}),/firsthand inspection/u);
  }
  for(const time of ['offset 54','frame #54','24 fps','54 frames']){
    assert.throws(()=>read({playerResponse:'Start at '+time+' and lift the chin.'}),/exercise timing/u);
  }
  work.canvasSource={body:first};
  work.creatorHandoff.practice.fitChanged=false;
  assert.deepEqual(advice().format.properties.next.enum,['mute','still']);
  assert.throws(()=>read({}),/listed timing check/u);
  const again=read({next:'mute'});
  assert.match(again,/sound off/u);
  assert.doesNotMatch(again,/Both the hood/u);
});

test('first audience suggestions need two distinct pitches and permit planning only', () => {
  const roles = ['audience-researcher', 'positioning-strategist'];
  const assignments = roles.map((roleId, i) => ({ roleId, actions: ['plan', 'build'], number: i + 1 }));
  const { proposal } = audienceComparison(assignments, 'The motor dies. A bell rings.');
  const sample = campaignOptions();
  sample.options[0].tasks = [{ action: 'build', assignment: 2 }];
  sample.options[0].goal = 'Share a survey with 100 people.';
  sample.options[0].hook += ' ?';
  const plan = proposal(JSON.stringify(sample)).data.leadProposal;
  assert.deepEqual(plan.options.map(o => o.tasks.map(t => [t.roleId, t.action])), roles.map(id => [[id, 'plan']]));
  assert.deepEqual(Object.keys(plan.options[0].campaign), ['audience', 'positioning', 'goal']);
  assert.doesNotMatch(JSON.stringify(plan), /survey|\? \?/u);
  for (const update of [{ audience: 'Short film clubs!' }, { cue: 'A bell rings', hook: sample.options[1].hook },
    { cue: 'A horn blows' }, { check: 'constructor' }, { hook: 'Write an ad.' }, { check: 'action' }]) {
    assert.throws(() => proposal(JSON.stringify({ ...sample, options: [{ ...sample.options[0], ...update }, sample.options[1]] })));
  }
  assert.throws(() => audienceComparison(assignments.slice(1)));
});

function openingPlan(assignment) {
  const task = { tradeoff: 'More time can weaken the tension.', assignment, watchFor: 'Watch for a second tap.' };
  return { opening: 'Between floors', paths: [
    { action: 'Ring <once>', input: 'press', outcome: 'Sunrise' }, { action: 'Wait', input: 'wait', outcome: 'Moonlit platform' }
  ], hold: task, moving: task, recommendation: 1, rationale: 'Give time to decide.' };
}

test('playable proposals can name a fork but cannot select footage or add work', () => {
  const comparison = playableComparison([{ name: 'Editor', number: 2, actions: ['plan'] }]);
  const plan = openingPlan(2);
  const { options } = comparison.proposal(JSON.stringify(plan)).data.leadProposal;
  assert.match(options[0].goal, /Hold the final frame/u);
  assert.match(options[1].goal, /while the shot plays/u);
  for (const option of options) {
    assert.match(option.tasks[0].instructions, /Ring <once> → Sunrise\nWait \(no input\) → Moonlit platform/u);
  }
  for (const input of [{ paths: plan.paths.map(p => ({ ...p, input: 'wait' })) },
    { paths: plan.paths.map(p => ({ ...p, input: 'invalid' })) }, { paths: [plan.paths[0]] }, { paths: [plan.paths[0], plan.paths[0]] },
    { opening: 'Sunrise!' }, { opening: 'A truncated scene,' }, { opening: 'One long scene title that should be shorter' },
    { moving: { ...plan.moving, assignment: 3 } }]) {
    assert.throws(() => comparison.proposal(JSON.stringify({ ...plan, ...input })), /two distinct/u);
  }
  const answer = comparison.proposal(JSON.stringify({ ...plan, renderId: 'not-allowed',
    paths: plan.paths.map(p => ({ ...p, input: 'press' })) }));
  assert.equal(answer.data.leadProposal.options[0].filmOpening.waitChoice, 0);
  assert.ok(!JSON.stringify(answer).includes('not-allowed'));
  assert.deepEqual(answer.data.leadProposal.options.map(o => o.filmOpening.mode), ['after', 'during']);
});

test('the department lead can only address the selected roles with distinct plain assignments', () => {
  const crew = ['editor', 'film-director'];
  const plan = { editor: 'Trim the opening.', 'film-director': 'Choose the angle.' };
  const format=delegationFormat(crew);
  for(const id of crew){
    const sentence=new RegExp(format.properties[id].pattern,'u');
    assert.match(plan[id],sentence);
    assert.match("Choose the actor’s eyeline at 2.5 seconds.",sentence);
    assert.doesNotMatch(JSON.stringify({task:plan[id]}),sentence);
    assert.doesNotMatch(JSON.stringify([plan[id]]),sentence);
  }
  assert.deepEqual(delegationReport(crew, JSON.stringify(plan)).data.delegation.map(job => job.id), crew);
  for (const invalid of [null, { editor: 'Unfinished.' }, { ...plan, producer: 'Send it.' }, { ...plan, editor: '' },
    { ...plan, editor: 'a'.repeat(241) }, { ...plan, editor: '{"task":"send"}' }, { ...plan, editor: plan['film-director'] }]) {
    assert.throws(() => delegationReport(crew, JSON.stringify(invalid)), /specialist/u);
  }
});

test('only the default delegated comparison limits each option to a single planning assignment', async t => {
  const store = openStudio(':memory:');
  t.after(() => store.close());
  const project = store.createProject({ title: 'Ferry', creator: 'Studio', description: 'Find the landing.', media: 'game' });
  const { missions } = store;
  const postId = randomUUID();
  store.postBrief(project, { id: postId, brief: 'Land at the pier.' });
  const scopeId = missions.saveScope(project, { workspace: await realpath('.'), mode: 'mission',
    agentIds: [specialistConsultant.id, studioLead.id], actions: ['plan', 'test'] });
  const assignments = [{ number: 1, name: 'Tester', actions: ['test'] }, { number: 2, name: 'Reviewer', actions: ['plan', 'test'] }];
  function review(changes = {}) {
    const id = missions.draftCanvasQuestion(project, {
      requestId: randomUUID(), kind: 'brief', postId, scopeId, teamPlan: true, assignments, delegate: 'game',
      roleIds: ['gameplay-designer', 'playability-specialist'], question: creativeGuides.game.question,
      focus: creativeGuides.game.focus, ...changes
    }, () => {});
    return JSON.parse(missions.details(project, id).tasks.at(-1).input).leadReview;
  }
  const plan = review();
  assert.equal(plan.maxTasks, 1);
  assert.deepEqual(plan.assignments, [{ number: 2, name: 'Reviewer', actions: ['plan'] }]);
  const audience = { delegate: 'audience', roleIds: creativeGuides.audience.team.map(([id]) => id),
    focus: creativeGuides.audience.focus, question: creativeGuides.audience.question };
  assert.equal(review(audience).audiencePlan, true);
  for (const change of [{ roleIds: ['editor', 'audience-researcher'] }, { focus: 'Custom plan.' }, { compareAction: 'test' }]) {
    assert.equal(review({ ...audience, ...change }).audiencePlan, undefined);
  }
  for (const change of [{ delegate: undefined }, { focus: 'Try two steps.' }, { compareAction: 'test' }]) {
    const custom = review(change);
    assert.equal(custom.maxTasks, undefined);
    assert.deepEqual(custom.assignments, assignments);
  }
});

test('Scoped YOLO preserves order across a pause, rejects altered retries and never skips over a failed handoff', async t => {
  const store = openStudio(':memory:');
  const { missions } = store;
  const project = store.createProject({ title: 'Drift', creator: 'Studio', description: 'Find the landing.', media: 'game' });
  const postId = randomUUID();
  store.postBrief(project, { id: postId, brief: 'Land on the platform.' });
  const scope = { workspace: await realpath('.'), mode: 'yolo', agentIds: [specialistConsultant.id], actions: ['plan'] };
  const scopeId = missions.saveScope(project, scope);
  const packets = [], methods = [];
  let fail = '';
  const backend = { provider: 'ollama', model: 'fixture', async installedDigest() { return 'b'.repeat(64); },
    async complete({ messages }) {
      const packet = JSON.parse(messages[1].content);
      packets.push(packet);
      methods.push(messages[0].content);
      if (packet.crew && fail === 'lead') return { complete: true, message: { role: 'assistant', content: '{"other":"Unselected"}' } };
      if (packet.delegatedTask && fail === 'member') return { complete: false };
      const content = packet.crew ? JSON.stringify(Object.fromEntries(packet.crew.map(({ id }) => [id, 'Decide ' + id]))) :
        packet.delegatedTask.previous ? 'Check the jump response.' : 'a'.repeat(3599) + ' b';
      return { complete: true, message: { role: 'assistant', content } };
    } };
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } },
    localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend }) });
  const worker = createMissionWorker({ missions, runner, interval: 0 });
  t.after(async () => { await worker.stop(); await runner.stop(); store.close(); });
  const request = { requestId: randomUUID(), kind: 'brief', postId, scopeId, question: 'How should landing feel?',
    roleIds: ['gameplay-designer', 'playability-specialist'], delegate: 'game' };
  const draft = (changes = {}) => missions.draftCanvasQuestion(project, { ...request, ...changes },
    (task, input) => runner.validateTask(task, input));
  const fullTeam = [...request.roleIds, 'dreamer', 'film-director', 'editor', 'sound-effects-designer'];
  assert.throws(() => draft({ roleIds: [...fullTeam, 'inspiration-researcher'] }), /up to 6/u);
  for (const change of [{ kind: 'direct' }, { delegate: 'constructor' }, { roleIds: ['game-systems-lead'] }]) {
    assert.throws(() => draft(change), /guide|already included/u);
  }
  const id = draft();
  assert.equal(draft(), id);
  assert.throws(() => draft({ delegate: 'interactive' }), /new Canvas question/u);
  assert.throws(() => draft({ delegate: undefined, roleIds: ['game-systems-lead', ...request.roleIds] }), /new Canvas question/u);
  async function advance(turns) {
    for (let i = 0; i < turns; i++) { await worker.tick(); await runner.stop(); }
  }
  await advance(2);
  missions.setPaused(project, id, true);
  assert.equal(await worker.tick(), false);
  assert.equal(packets.length, 1);
  missions.setPaused(project, id, false);
  await advance(4);
  // The local text limit falls on whitespace. The job and delivered reply must agree exactly.
  assert.equal(missions.details(project, id).tasks[1].answer, 'a'.repeat(3599));
  assert.equal(missions.details(project, id).complete, true);
  assert.equal(packets[2].delegatedTask.previous.text.length, 1600);
  assert.equal(packets[2].delegatedTask.previous.excerpt, true);
  assert.equal(packets[2].delegatedTask.lead, 'Game Systems Lead');
  assert.equal(packets[2].delegatedTask.assignment, 'Decide playability-specialist');
  for (fail of ['member', 'lead']) {
    packets.length = 0;
    const next = draft({ requestId: randomUUID(), delegate: 'interactive' });
    await advance(6);
    assert.equal(packets.length, 2);
    if (fail === 'lead') assert.deepEqual(packets[0], packets[1]);
    const { tasks } = missions.details(project, next);
    assert.equal(tasks.at(-1).run_state, 'failed');
    assert.match(tasks.at(-1).last_error, /preceding handoff/u);
    assert.equal(tasks.at(-1).delivery_id, null);
  }
  packets.length = 0;
  fail = '';
  const expanded = draft({ requestId: randomUUID(), roleIds: fullTeam });
  await advance(2 * (1 + fullTeam.length));
  const result = missions.details(project, expanded);
  assert.equal(result.complete, true);
  for (const [index, task] of result.tasks.entries()) {
    const input = JSON.parse(task.input);
    const skill = roleSkill(input.specialistWork.roleId);
    assert.deepEqual(input.specialistSkill, skill.pin);
    const paired=input.specialistWork.creatorHandoff?.watchPlay && skill.fixedCues;
    assert.ok(methods.at(index - result.tasks.length).includes(paired || skill.steps[0]));
  }
  assert.deepEqual(packets.slice(1).map(p => p.delegatedTask.assignment), fullTeam.map(id => 'Decide ' + id));
  packets.length = 0;
  draft({ requestId: randomUUID() });
  await advance(2);
  missions.saveScope(project, { ...scope, mode: 'mission' });
  await advance(3);
  assert.equal(packets.length, 1);
});

const executable = process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg';
const probe = process.env.GAMEBRAIN_FFPROBE ?? 'ffprobe';
const renderEnabled = process.env.GAMEBRAIN_TEST_FFMPEG === '1';

async function crewStudio(t, { model, delegate, fixture, packets, recovery, transport = false, offline = false, reader = false, storyMeeting = false }) {
  const mediaRoot = await mkdtemp(join(tmpdir(), 'gamebrain-guide-film-'));
  const state = join(mediaRoot, 'studio');
  if (recovery) await mkdir(state);
  const store = openStudio(recovery ? join(state, 'studio.sqlite') : ':memory:');
  const local = model ? createOllamaBackend({ model }) : fixture;
  const observed = { ...local, complete(request) {
    const packet = JSON.parse(request.messages[1].content);
    if ((storyMeeting && packet.sourcePost && packet.instructions && packets.at(-1)?.instructions===packet.instructions) ||
        (packet.crew && packets.at(-1)?.crew) || (packet.assignments && packets.at(-1)?.assignments) ||
        (packet.comparison && packets.at(-1)?.comparison && packet.instructions === packets.at(-1).instructions) ||
        (packet.directing?.director && packets.at(-1)?.directing?.director)) {
      assert.deepEqual(packets.pop(), packet);
      t.diagnostic('Retried the same request for a valid handoff.');
    }
    packets.push(packet);
    return local.complete(request);
  } };
  const scratchRoot = (model || transport) && delegate && await mkdtemp(join(tmpdir(), 'gamebrain-openbot-crew-'));
  const backend = scratchRoot ? createOpenBotTextBackend({ backend: observed, scratchRoot,
    executable: process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE }) : observed;
  const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
  const webBuilds = createWebBuilds({ sourceDirectory: mediaRoot, storageDirectory: recovery ? join(state, 'web-builds') : join(mediaRoot, 'web') });
  const workbenchFiles = createWorkbenchFiles(join(mediaRoot, 'workbench'));
  const browserQa = chrome && createBrowserQaRunner({ executable: chrome, webBuilds, workbenchFiles,
    jobs: store.browserQaJobs, getRevision: store.revisionWebBuild });
  const builds = [];
  let builderPrompt;
  const developer = { ...local, async complete(request) {
    builderPrompt ??= request.messages;
    builds.push(request.messages[1].content);
    if (!model && builds.length === 1) return gameCompletion({ play: 'return (;' });
    const result = await local.complete(request);
    if (model) {
      const candidate = result.message?.content ?? '';
      t.diagnostic(JSON.stringify({ complete: result.complete, truncated: result.truncated, size: candidate.length }));
    }
    return result;
  } };
  const modelTrial = createModelTrial({ jobs: store.modelTrialJobs, webBuilds, backends: new Map([['studio', developer]]) });
  const reviewMedia = createReviewMedia({ storageDirectory: join(recovery ? state : mediaRoot, 'review-media') });
  const libraryFiles = createLibraryFiles({ sourceDirectory: mediaRoot, storageDirectory: join(recovery ? state : mediaRoot, 'library') });
  const ffmpeg = renderEnabled ? createFilmRunner({ jobs: store.ffmpegJobs, scratchRoot: join(mediaRoot, 'render-work'),
    libraryFiles, reviewMedia, webBuilds, getWebRevision: store.revisionWebBuild, getRevisionPreview: store.revisionPreview,
    executable, probe, browser: chrome }) : undefined;
  const runner = offline ? createProductionRunner({ openBot: { async listAgents() { return []; } } }) :
    createProductionRunner({ browserQa, modelTrial, ffmpeg, openBot: { async listAgents() { return []; } },
    localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend, webBuilds: reader ? webBuilds : undefined }) });
  const worker = createMissionWorker({ missions: store.missions, runner, interval: 0 });
  const key = 'guided-specialists-fixture';
  const server = createStudioServer({ store, runner, accessKey: key, webBuilds, workbenchFiles,
    reviewMedia, libraryFiles, prototypeWorkspace: join(mediaRoot, 'prototype-work')
  }).listen(0, '127.0.0.1');
  let browser;
  t.after(async () => {
    try {
      await browser?.close();
      await worker.stop();
      await runner.stop();
    } finally {
      await new Promise(resolve => server.close(resolve));
      store.close();
      try {
        if (recovery?.verify) {
          const copy = join(mediaRoot, 'backup');
          const relocated = join(mediaRoot, 'relocated');
          await backupStudio(state, copy);
          await restoreStudioBackup(copy, relocated);
          const recovered = openStudio(join(relocated, 'studio.sqlite'), { stateDirectory: relocated });
          try { await recovery.verify(recovered, createWebBuilds({ storageDirectory: join(relocated, 'web-builds') }), relocated); }
          finally { recovered.close(); }
        }
      } finally {
        await rm(mediaRoot, { recursive: true, force: true, maxRetries: 4 });
        if (scratchRoot) await rm(scratchRoot, { recursive: true, force: true, maxRetries: 4 });
      }
    }
  });
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const send = (path, fields) => fetch(origin + path, { redirect: 'manual', headers: { Cookie: cookie, Origin: origin },
    ...(fields && { method: 'POST', body: fields instanceof FormData ? fields : new URLSearchParams(fields) }) });
  const post = async (path, fields) => {
    const res = await send(path, fields);
    assert.equal(res.status, 303, (await res.text()).slice(-500));
    return res.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  let screen;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    screen = await context.newPage();
    screen.setDefaultTimeout(7000);
    const [name, value] = cookie.split('=');
    await screen.context().addCookies([{ name, value, url: origin }]);
  }
  return { store, runner, worker, send, post, origin, screen, browser, scratchRoot, backend, mediaRoot, reviewMedia, webBuilds, libraryFiles, builds,
    firstPrompt: () => builderPrompt };
}

test('first private rehearsals need no model, assets, workspace permissions or render worker', async t => {
  const recovery = {};
  const { store, send, post, runner } = await crewStudio(t, { offline: true, recovery });
  assert.equal(runner.localTextConfigured, false);
  assert.deepEqual(runner.modelTrialOptions, []);
  const brief = 'Keep the letters in a private locked box. <secret>';
  for (const [url, direction] of [['/studio/idea', 'game'], ['/studio/idea/video', 'film']]) {
    const fields = { requestId: randomUUID(), action: 'rehearse', brief, title: 'Night Mail', creator: 'Studio', description: 'In progress' };
    const direct = await post(url, fields);
    assert.equal(await post(url, fields), direct);
    assert.ok(direct.endsWith('/idea/rehearse'));
    const project = direct.split('/')[3];
    assert.equal(store.studioIdea(project).direction, direction);
    assert.equal(store.missions.scope(project), undefined);
    assert.equal(store.missions.list(project).length, 0);
    assert.match(await (await send(direct)).text(), /&lt;secret&gt;/u);
    assert.equal((await send(url, { ...fields, title: 'A second project' })).status, 409);
  }
  const make = async direction => {
    const briefId = randomUUID();
    const room = await post('/studio/idea/explore', { requestId: briefId, brief });
    const base = room.slice(0, -5);
    const project = room.split('/')[3], path = room + '/rehearse';
    assert.equal((await send(path)).status, 404);
    await post(room, { intent: 'choose', direction, briefId, title: 'Last letter', creator: 'Studio', description: 'In production' });
    return { project, room, path, base, briefId };
  };
  const starter = await (await send('/studio/idea?starter=tide')).text();
  const ferryBrief = starter.match(/name="brief"[^>]*>([^<]+)</u)[1];
  assert.match(ferryBrief, /A single echo comes from the rocks/);
  const draft = { action:'rehearse', creator:'Studio', description:'First crossings', title:'Moon Ferry' };
  const rehearsal = await post('/studio/idea', { ...draft, requestId:randomUUID(), brief:ferryBrief });
  const demo = await (await send(rehearsal)).text();
  assert.match(demo, /Try <em>Moon Ferry<\/em>/);
  assert.match(demo, /<textarea [^>]*name="scene0"[^>]*>A reef cuts across the left channel\. The right channel runs deep\.<\/textarea>/);
  assert.doesNotMatch(demo, /last letter across the bay/);
  assert.match(demo, /Follow the two rings/);
  assert.match(demo, /Follow the echo/);
  const priorBrief = [
    'Use the harbor theme. In Moon Ferry, bring three fireflies home across a midnight bay. Each crossing adds a star. Three decisions. Keep the clues, actions and setbacks separate.',
    '1. A reef cuts across the left channel. The right channel runs deep. Steer right or Steer left. If wrong, the keel scrapes the reef.',
    '2. A gust lifts the glass off your lantern. Shield the flame or Raise the lantern. If wrong, the wick goes dark.',
    '3. The harbor bell rings twice. A single echo comes from the rocks. Follow two bells or Follow one bell. If wrong, the ferry slips back into the fog.',
    'The first action in each pair is safe. Put just the first sentence or two on screen. End with “Harbor lit. Three small lights find their way home.”'
  ].join(' ');
  const prior = await post('/studio/idea', { ...draft, requestId:randomUUID(), brief:priorBrief });
  const previous = await (await send(prior)).text();
  assert.match(previous, /Follow two bells/);
  assert.match(previous, /Follow one bell/);
  assert.doesNotMatch(previous, /Follow the two rings/);
  const previewBrief = priorBrief
    .replace('bring three fireflies home across a midnight bay. Each crossing adds a star.', 'steer the ferry into the harbor and bring three fireflies home.')
    .replace('Follow two bells or Follow one bell', 'Follow the two rings or Follow the echo');
  const preview = await post('/studio/idea', { ...draft, requestId:randomUUID(), brief:previewBrief });
  const reopened = await (await send(preview)).text();
  assert.match(reopened, /Try <em>Moon Ferry<\/em>/);
  assert.match(reopened, /name="advance2"[^>]*value="Follow the two rings"/);
  const unrelated = await post('/studio/idea', { ...draft, requestId:randomUUID(), brief });
  assert.match(await (await send(unrelated)).text(), /Night Mail/);
  const game = await make('game'), film = await make('interactive');
  assert.equal((await send(film.path)).status, 404);
  assert.ok((await (await send(game.room)).text()).includes(game.path));
  assert.match(await (await send(game.path)).text(), /&lt;secret&gt;/u);
  const play = { briefId: game.briefId, title: 'Low tide', theme: 'harbor', objective: 'Catch the last ferry',
    ending: 'The ferry docks.', endingSound: 'wave', label: 'Letter one' };
  for (const i of [0, 1, 2]) Object.assign(play, {
    ['scene' + i]: 'The ferry rings again ' + i, ['sound' + i]: 'bell',
    ['advance' + i]: 'Ring back', ['mistake' + i]: 'Hide', ['setback' + i]: 'They miss you.'
  });
  assert.equal((await send(game.path, { ...play, briefId: film.briefId })).status, 409);
  assert.equal((await send(game.path, { ...play, sound1: 'missing' })).status, 400);
  const canvas = await post(game.path, play);
  assert.equal(await post(game.path, play), canvas);
  assert.equal((await send(game.path, { ...play, ending: 'Changed.' })).status, 409);
  const revision = store.latestRevision(game.project);
  assert.equal(canvas, game.base + '/canvas?revision=' + revision.id);
  const saved = game.base + '/revisions/' + revision.id;
  const raw = await (await send(saved + '/play/export?format=story-json')).text();
  assert.equal(JSON.parse(raw).turns[1].sound, 'bell');
  assert.ok(!raw.includes('secret'));
  const zip = await send(saved + '/play/export?format=godot-story');
  assert.equal(zip.headers.get('content-type'), 'application/zip');
  const files = zipEntries(Buffer.from(await zip.arrayBuffer()));
  assert.equal(files.get('story.json').toString(), raw);
  assert.ok(files.has('project.godot') && files.has('sounds/bell.wav'));
  const build = store.revisionWebBuild(game.project, revision.id).build;
  assert.ok(!build.modelTrial);
  const revision2 = await post(saved + '/story', { ...play, ending: 'The boat leaves.', label: 'Letter two', sha256: build.files[0].sha256 });
  assert.notEqual(revision2, canvas);
  assert.ok((await (await send(game.room)).text()).includes(revision2));

  await post(film.room, { intent: 'pair', direction: 'film', briefId: film.briefId });
  const path = film.path + '?view=film';
  const form = { briefId: film.briefId, requestId: randomUUID(), title: 'Two shots', intent: 'Signal before departure', format: 'portrait',
    title0: 'Departure', picture0: 'Look through a window.', notes0: 'Listen.', title1: 'A new day', picture1: 'Dawn.',
    scene0: 'rail', sound0: 'bell', seconds0: '4', move0: 'still', cue0: 'late',
    scene1: 'sunrise', sound1: 'silence', seconds1: '3', move1: 'push', cue1: 'start' };
  assert.ok((await (await send(path)).text()).includes(path));
  assert.equal((await send(path, { ...form, briefId: game.briefId })).status, 409);
  assert.equal((await send(path, { ...form, seconds0: '0' })).status, 400);
  assert.equal(store.storyboards.list(film.project).length, 0);
  const stage = await post(path, form);
  assert.equal(await post(path, form), stage);
  assert.equal((await send(path, { ...form, sound0: 'clock' })).status, 409);
  const edit = { ...form, intent: 'timing', seconds0: '2' };
  const changed = await post(stage, edit);
  assert.equal(await post(stage, edit), changed);
  assert.equal((await send(stage, { ...edit, seconds0: '3' })).status, 409);
  assert.equal((await send(changed, { ...edit, take0: randomUUID() })).status, 409);
  assert.ok((await (await send(film.room + '?view=film')).text()).includes(changed));
  assert.ok(!(await (await send(film.room)).text()).includes(changed));
  for (const { project } of [game, film]) {
    assert.equal(store.missions.scope(project), undefined);
    assert.equal(store.missions.list(project).length, 0);
    assert.equal(store.library.projectAssets(project).length, 0);
  }
  recovery.verify = async (restored, files) => {
    await files.verify(restored.revisionWebBuild(game.project, revision.id).build);
    assert.equal(restored.ideaStory(game.project, game.briefId).label, 'Letter two');
    const [board] = restored.storyboards.list(film.project);
    assert.equal(board.sourceBriefId, film.briefId);
    assert.equal(board.sourcePlanId, undefined);
    assert.equal(board.version, 2);
    assert.equal(board.shots[0].standIn.seconds, 2);
    assert.equal(board.shots[1].standIn.scene, 'sunrise');
    assert.equal(restored.storyboards.get(film.project, board.id, 1).shots[0].standIn.seconds, 4);
  };
});

test('a phone can play, rewrite and save both first rehearsals without setup', {
  skip: !process.env.GAMEBRAIN_TEST_CHROMIUM, timeout: 90_000
}, async t => {
  const { store, screen, origin } = await crewStudio(t, { offline: true });
  const errors = [];
  screen.on('pageerror', error => errors.push(error.message));
  const fits = async () => assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const field = name => screen.locator('[name=' + name + ']').first();
  const button = name => screen.getByRole('button', { name, exact: true }).first();
  const start = async (direction, action) => {
    await screen.goto(origin + '/studio');
    await screen.locator('#idea-brief').fill('Two people on opposite shores arrange to meet by boat.');
    await button('Explore this idea').tap();
    await screen.locator('[name=direction][value=' + direction + ']').check();
    await field('title').fill('Across the bay');
    await button('Set project direction').tap();
    const link = screen.getByRole('link', { name: action });
    await link.waitFor();
    assert.ok((await link.boundingBox()).y < 760);
    await fits();
    const room = screen.url();
    await link.tap();
    await screen.waitForURL('**/idea/rehearse');
    await fits();
    return room;
  };
  const game = await start('game', 'Make a choice game');
  const draft = screen.frameLocator('#rehearsal iframe');
  await draft.getByRole('button', { name: 'Row under the bridge' }).tap();
  assert.match(await draft.locator('#turn').textContent(), /Decision 2/u);
  await screen.getByRole('link', { name: 'Edit decision 1' }).tap();
  await field('scene0').fill('A lamp shines under the bridge. The pier is dark.');
  await field('advance0').fill('Row toward the light');
  await field('sound0').selectOption('none');
  await button('Play from here').tap();
  const demo = screen.frameLocator('#rehearsal iframe');
  await demo.getByRole('button', { name: 'Row toward the light' }).tap();
  assert.match(await demo.locator('#turn').textContent(), /Decision 2/u);
  await screen.getByRole('link', { name: 'Save options' }).tap();
  await field('label').fill('Lamp test');
  await button('Save and play revision').tap();
  await screen.waitForURL('**/canvas?revision=*');
  const player = screen.frameLocator('iframe.web-player');
  const move = name => player.getByRole('button', { name, exact: true }).tap();
  await move('Cut past the pier');
  assert.match(await player.locator('#feedback').textContent(), /rock/u);
  await move('Row toward the light');
  await move('Follow the bell');
  await move('Toss the letter into the bag');
  assert.equal(await player.locator('#turn').textContent(), 'Complete');
  const canvas = screen.url();
  await screen.goto(game);
  await screen.getByRole('link', { name: 'Play Lamp test' }).tap();
  await screen.waitForURL(canvas);

  const film = await start('film', 'Try a two-shot cut');
  const project = new URL(film).pathname.split('/')[3];
  await screen.locator('[data-original]').tap();
  await screen.waitForFunction(() => document.querySelector('[data-status]').textContent.includes('playing'));
  await screen.locator('[data-pause]').tap();
  await field('picture0').fill('Hold on the other shore.');
  await field('format').selectOption('portrait');
  assert.equal(await screen.locator('canvas').getAttribute('width'), '720');
  await field('sound0').selectOption('silence');
  await screen.locator('[data-reset]').tap();
  assert.equal(await field('sound0').inputValue(), 'train');
  assert.equal(await field('picture0').inputValue(), 'Hold on the other shore.');
  await field('seconds0').selectOption('2');
  await field('scene1').selectOption('sunrise');
  await screen.locator('[data-edit]').tap();
  await screen.waitForFunction(() => document.querySelector('[data-scene]').textContent.includes('Shot 2'));
  assert.match(await screen.locator('[data-clock]').textContent(), /\/ 5 s/u);
  await button('Save private storyboard').tap();
  await screen.waitForURL('**/1/rehearse');
  const [board] = store.storyboards.list(project);
  assert.equal(board.shots[0].picture, 'Hold on the other shore.');
  assert.equal(board.format, 'portrait');
  await screen.setViewportSize({ width: 1280, height: 812 });
  await field('sound0').selectOption('bell');
  await button('Save timing as a new version').tap();
  await screen.waitForURL('**/2/rehearse');
  await screen.goto(film);
  await screen.getByRole('link', { name: 'Rehearse Across the bay · v2' }).tap();
  await screen.waitForURL('**/2/rehearse');
  assert.equal(await field('seconds0').inputValue(), '2');
  assert.equal(await field('scene1').inputValue(), 'sunrise');
  assert.equal(await field('sound0').inputValue(), 'bell');
  assert.equal(await screen.locator('[data-reset]').isVisible(), false);
  await fits();
  await screen.setViewportSize({ width: 375, height: 812 });
  for (const [url, label, selector] of [['/studio/idea', 'Save and make a choice game', '#rehearsal iframe'],
    ['/studio/idea/video', 'Save and try a two-shot cut', '.stage-screen canvas']]) {
    await screen.goto(origin + url);
    await field('title').fill('Night Mail');
    await field('brief').fill('Two strangers find the same letter.');
    await button(label).tap();
    await screen.waitForURL('**/idea/rehearse');
    await screen.locator(selector).waitFor();
    await fits();
  }
  assert.deepEqual(errors, []);
});

test('Player view hides editing controls, rehearses the draft from the start and returns to the right field', {
  skip: !process.env.GAMEBRAIN_TEST_CHROMIUM, timeout: 70_000
}, async t => {
  const { store, screen, origin } = await crewStudio(t, { offline: true });
  const errors = [], writes = [];
  screen.on('pageerror', err => errors.push(err.message));
  screen.setDefaultTimeout(6500);
  await screen.setViewportSize({ width: 320, height: 740 });
  await screen.goto(origin + '/studio/idea?starter=tide');
  await screen.locator('[name=brief]').fill('Private note for the writer. Keep the letter sealed.');
  const button = name => screen.getByRole('button', { name, exact: true });
  await button('Save and play Moon Ferry').tap();
  await screen.waitForURL('**/idea/rehearse?example=tide');
  const project = new URL(screen.url()).pathname.split('/')[3];
  const field = name => screen.locator('.story-edit [name=' + name + ']');
  const preview = screen.frameLocator('#rehearsal iframe');
  const dialog = screen.getByRole('dialog', { name: 'Player view' });
  const game = dialog.frameLocator('iframe');
  const tap = name => game.getByRole('button', { name, exact: true }).tap();
  const focused = control => control.evaluate(node => node === document.activeElement);
  const start = async () => {
    await button('Player view').tap();
    await dialog.getByRole('button', { name: 'Edit decision 1' }).waitFor();
    assert.equal(await dialog.locator('iframe').getAttribute('sandbox'), 'allow-scripts');
    assert.equal(await game.locator('#moves').innerText(), '0');
    assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth));
    assert.ok(await game.locator('html').evaluate(node => node.scrollWidth <= innerWidth));
  };
  const clue = 'The left channel is full of rocks. Which way?';
  const second = 'The glass shatters and the flame flickers.';
  const ending = 'All three fireflies find their way home.';
  screen.on('request', req => { if (req.method() !== 'GET') writes.push(req.method()); });
  await field('scene0').fill(clue);
  await field('scene1').fill(second);
  await field('ending').fill(ending);
  await field('label').fill('Draft name only');
  await screen.locator('[data-try="0"]').tap();
  await screen.locator('#rehearsal iframe').scrollIntoViewIfNeeded();
  await preview.getByRole('button', { name: 'Steer right' }).tap();
  await preview.getByText(second).waitFor();
  await preview.locator('#sound').tap();
  await start();
  await screen.setViewportSize({ width: 740, height: 320 });
  const other = game.locator('#other');
  await other.waitFor();
  assert.ok(await other.evaluate(node => node.getBoundingClientRect().bottom <= innerHeight));
  assert.ok(await game.locator('#reset').evaluate(node => node.getBoundingClientRect().bottom <= innerHeight));
  await screen.setViewportSize({ width: 1024, height: 760 });
  await dialog.getByRole('button', { name: 'Back to editor' }).click();
  assert.equal(await preview.locator('#scene').innerText(), second);
  assert.equal(await preview.locator('#moves').innerText(), '1');
  await screen.setViewportSize({ width: 320, height: 740 });
  await start();
  assert.equal(await preview.locator('#sound').getAttribute('aria-pressed'), 'false');
  assert.equal(await game.locator('#scene').innerText(), clue);
  assert.doesNotMatch(await game.locator('body').innerText(), /Private note|Move that advances|Draft name only|The glass shatters/);
  assert.ok(await dialog.evaluate(node => node.matches(':modal')));
  await tap('Steer left');
  await tap('Steer left');
  assert.equal(await game.locator('#turn').textContent(), 'Game over');
  await tap('↻ Restart');
  await tap('Steer right');
  await game.getByText(second, { exact: true }).waitFor();
  await dialog.getByRole('button', { name: 'Edit decision 2' }).tap();
  assert.ok(await focused(field('scene1')));
  assert.equal(await field('scene0').inputValue(), clue);
  assert.equal(await field('label').inputValue(), 'Draft name only');
  assert.equal(await screen.locator('.story-focus iframe').count(), 0);

  await screen.setViewportSize({ width: 1280, height: 800 });
  await start();
  const key = await game.getByRole('button', { name: 'Steer right' }).getAttribute('aria-keyshortcuts');
  await screen.keyboard.press(key.toLowerCase());
  await game.getByText(second, { exact: true }).waitFor();
  await screen.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.ok(await focused(button('Player view')));
  assert.equal(await preview.locator('#scene').innerText(), second);

  await start();
  await tap('Steer right');
  await tap('Shield the flame');
  await tap('Follow the two rings');
  assert.equal(await game.locator('#scene').textContent(), ending);
  await dialog.getByRole('button', { name: 'Edit ending' }).click();
  assert.ok(await focused(field('ending')));
  await field('scene0').fill('');
  await button('Player view').click();
  await screen.locator('[name=scene0]:focus').waitFor();
  assert.equal(await screen.locator('#draft-problem').innerText(), 'Finish this line before playing.');
  assert.ok(!await dialog.isVisible());
  await field('scene0').fill(clue);
  await field('mistake0').fill(' STEER RIGHT ');
  await button('Player view').click();
  await screen.locator('[name=mistake0]:focus').waitFor();
  assert.equal(await screen.locator('#draft-problem').innerText(), 'Give the player two different moves.');
  assert.ok(!await dialog.isVisible());
  await field('mistake0').fill('Steer left');
  await start();
  await dialog.getByRole('button', { name: 'Back to editor' }).click();
  assert.deepEqual(writes, []);
  assert.equal(store.missions.list(project).length, 0);
  assert.deepEqual(errors, []);
});

test('Moon Ferry opens its own editable three crossings on a phone without a model', {
  skip: !process.env.GAMEBRAIN_TEST_CHROMIUM, timeout: 55_000
}, async t => {
  const {store,screen,origin} = await crewStudio(t,{offline:true});
  const errors = [];
  screen.on('pageerror', err=>errors.push(err.message));
  await screen.setViewportSize({width:320,height:740});
  await screen.goto(origin+'/studio/idea?starter=tide');
  const field = name=>screen.locator('[name='+name+']').first();
  const brief = 'An unpublished detail about the shore. <secret>';
  await field('brief').fill(brief);
  await field('title').fill('My first crossing');
  await screen.getByRole('button',{name:'Save and play Moon Ferry'}).tap();
  await screen.waitForURL('**/idea/rehearse?example=tide');
  const project = new URL(screen.url()).pathname.split('/')[3];
  assert.equal(store.studioIdea(project).body,brief);
  assert.equal(store.missions.scope(project),undefined);
  assert.equal(store.missions.list(project).length,0);
  assert.equal(await field('title').inputValue(),'My first crossing');
  assert.ok(await screen.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  // Scroll the outer page before the first touch crosses into the sandbox.
  // This keeps Chromium from scrolling both frames during the same gesture.
  const playerFrame = screen.locator('#rehearsal iframe');
  await playerFrame.scrollIntoViewIfNeeded();
  const bounds = await playerFrame.boundingBox();
  assert.ok(bounds && bounds.y >= -0.5 && Math.round(bounds.y + bounds.height) <= screen.viewportSize().height);
  const game = screen.frameLocator('#rehearsal iframe');
  const hit = name=>game.getByRole('button',{name,exact:true}).tap();
  assert.doesNotMatch(await game.locator('#scene').innerText(),/Steer|secret/);
  await hit('Steer left');
  assert.match(await game.locator('#feedback').innerText(),/keel scrapes/);
  await hit('Steer right');
  await hit('Shield the flame');
  await hit('↻ Restart');
  await hit('Steer right');
  await hit('Shield the flame');
  assert.equal(await game.locator('#scene').innerText(),'The harbor bell rings twice. A single echo comes from the rocks.');
  assert.equal(await field('sound2').inputValue(),'two-bells');
  await hit('Follow the echo');
  assert.match(await game.locator('#feedback').innerText(), /fog/);
  await hit('Follow the two rings');
  assert.equal(await game.locator('#turn').textContent(),'Complete');
  await screen.getByRole('link',{name:'Edit decision 1'}).tap();
  await field('scene0').fill('A broken oar points to a reef on the left.');
  await field('label').fill('Reef test');
  await screen.getByRole('button',{name:'Save and play revision'}).tap();
  await screen.waitForURL('**/canvas?revision=*');
  const revision = store.latestRevision(project);
  const base = '/studio/projects/'+project+'/revisions/'+revision.id;
  const player = screen.frameLocator('iframe.web-player');
  assert.equal(await player.locator('#scene').innerText(),'A broken oar points to a reef on the left.');
  const json = await (await screen.request.get(origin+base+'/play/export?format=story-json')).text();
  assert.match(json,/A broken oar/);
  assert.match(json,/two-bells/);
  assert.doesNotMatch(json,/unpublished|secret|Night Mail/);
  assert.equal(store.missions.list(project).length,0);
  assert.deepEqual(errors,[]);
});

test('two crew options use the actual editor settings and keep each proposal in its assigned field', () => {
  const moment = { kind: 'film', sound: 'silence', cue: 'start', seconds: '4' };
  const reply = (roleId, value, rehearsalReview = moment) => {
    const request = rehearsalRequest({ roleId, rehearsalReview });
    return request.read(JSON.stringify({ value, reason: request.format.properties.reason.enum?.[0] ?? 'Test one change.' })).data.rehearsalAdvice;
  };
  assert.throws(() => reply('editor', '4 seconds'));
  assert.throws(() => reply('editor', '8 seconds'));
  assert.throws(() => reply('sound-effects-designer', 'Halfway in'));
  assert.equal(reply('sound-effects-designer', 'Ticking').field, 'sound');
  assert.equal(reply('sound-effects-designer', 'Halfway in', { ...moment, sound: 'train' }).field, 'cue');
  const late = { ...moment, seconds: '5', sound: 'train', cue: 'late' };
  assert.match(reply('editor', '7 seconds', late).reason, /Low rumble starts at 6\.25 s · cut at 7 s/u);
  assert.match(reply('sound-effects-designer', 'Halfway in', late).reason, /Low rumble starts at 2\.5 s · cut at 5 s/u);
  assert.throws(() => rehearsalRequest({ roleId: 'editor', rehearsalReview: late })
    .read(JSON.stringify({ value: '7 seconds', reason: 'The rumble moves halfway.' })), /creative aim/u);
  assert.throws(() => rehearsalRequest({ roleId: 'cinematics-editorial-lead', rehearsalReview: { ...late, kept: { check: 'What changed?' } } })
    .read(JSON.stringify({ pick: 'A', check: 'What changed?' })), /already answered/u);
  assert.throws(() => reply('gameplay-designer', 'a'.repeat(221), { kind: 'game' }));
  const consequence = rehearsalRequest({ roleId: 'gameplay-designer', rehearsalReview: {
    kind: 'game', scene: 'The bell swings.', mistake: 'Hide', advance: 'Ring back', setback: 'The ferry passes.'
  } }, 'A · Scene and clue · The ferryman waits.\nShow his intent.');
  const retrySetback = consequence.repair();
  const repair = differentTemporarySetback => retrySetback.read(JSON.stringify({ differentTemporarySetback, reason: 'Show a cost.' }));
  assert.throws(() => repair('The FERRY passes!'), /Suggest a change/u);
  assert.throws(() => repair('You have no second chance.'), /try this decision again/u);
  assert.equal(repair('The pier goes dark as the ferry drifts away.').data.rehearsalAdvice.field, 'setback');
  for (const value of ['THE FERRYMAN WAITS!', 'The bell swings']) {
    assert.throws(() => consequence.read(JSON.stringify({ value, reason: 'Try it.' })), /repeats the clue/u);
  }
  for (const [value, reason] of [['No second chance.', 'Raise the stakes.'], ['The ferry drifts.', 'No recovery possible.']]) {
    assert.throws(() => consequence.read(JSON.stringify({ value, reason })), /try this decision again/u);
  }
  assert.throws(() => reply('editor', '5 seconds', { kind: 'game' }));
  assert.throws(() => rehearsalRequest({ roleId: 'game-systems-lead', rehearsalReview: { kind: 'game' } })
    .read(JSON.stringify({ pick: 'C', check: 'Test both.' })));
  const lead = rehearsalRequest({ roleId: 'game-systems-lead', rehearsalReview: { kind: 'game', advance: 'Ring back',
    kept: { check: 'With sound off, which version leaves room to work out the clue?' } } });
  assert.throws(() => lead.read(JSON.stringify({ pick: 'B', check: 'Why did you not ring back?' })), /winning move/u);
  assert.throws(() => lead.read(JSON.stringify({ pick: 'A', check: 'Does the bell stop when hiding or when touching the railing?' })), /possible answers/u);
  const retry = lead.retryFormat('{"pick":"A","check":"Untrusted text"}');
  assert.deepEqual(retry.properties.pick.enum, ['A']);
  assert.equal(retry.properties.check.enum.length, 2);
  assert.doesNotMatch(JSON.stringify(retry), /Untrusted|mistaken move|sound off/u);
});

test('a revised clue keeps exact words once, without copying placeholders or the winning move', () => {
  const moment = { kind: 'game', advance: 'Ring back', scene: 'The ferry rings.', words: 'a raised lantern',
    earlier: { name: 'Narrative Continuity Specialist', advice: { field: 'scene', value: 'The ferryman cups his ear.' } } };
  const read = rewrittenSentence => rehearsalRequest({ roleId: 'narrative-continuity-specialist', rehearsalReview: moment })
    .read(JSON.stringify({ words: moment.words, rewrittenSentence, reason: 'A visual clue.' })).data.rehearsalAdvice.value;
  for (const value of ['a raised lantern', 'The ferry has a raised Lantern.', 'Look for a raised lantern or a raised lantern.',
    'Ring back under a raised lantern.', 'The light glows faintly.']) assert.throws(() => read(value));
  const sentence = 'The ferryman holds a raised lantern in the fog.';
  assert.equal(read(sentence), sentence);
  const consequence = rehearsalRequest({ roleId: 'gameplay-designer', rehearsalReview: { kind: 'game', advance: 'Ring back' } });
  for (const value of ['consequence', 'Ring back']) assert.throws(() => consequence.read(JSON.stringify({ value, reason: 'Test.' })));
});

test('the selected author gets the lead’s instruction without turning crew credits or controls into the story', () => {
  const originalGoal = 'The gardener suspects we took the last seed.';
  const observation = 'Keep a torn envelope in her hand.';
  const words = 'a torn envelope';
  const value = 'The gardener looks into the empty drawer.';
  const earlier = { name: 'Narrative Continuity Specialist', originalGoal,
    advice: { field: 'scene', value, label: value, reason: 'The reader needs a clue.' } };
  const moment = { kind: 'game', index: 0, objective: 'Enter the greenhouse.', scene: 'The gardener waits.',
    advance: 'Replace seed', mistake: 'Duck', setback: 'The shutters close.', sound: 'Wind', observation, words, earlier };
  const lead = rehearsalRequest({ roleId: 'project-lead', rehearsalReview: moment });
  const direction = 'Let the gardener hold the envelope in the light.';
  assert.doesNotMatch(JSON.stringify(lead.rewrite), /Continuity Specialist|Replace seed/u);
  for (const direction of ["gardener','gesture':'points'}", 'The Flower Continuity Specialist nods.']) {
    assert.throws(() => lead.read(JSON.stringify({ direction })), /plain story/u);
  }
  const handoff = lead.read(JSON.stringify({ direction })).answer;
  assert.match(handoff, /Revision brief for Narrative Continuity Specialist/u);
  assert.throws(() => lead.read(JSON.stringify({ direction: 'Tell them to replace seed.' })), /winning move/u);
  const work = { roleId: 'narrative-continuity-specialist', rehearsalReview: moment };
  const request = rehearsalRequest(work, handoff);
  assert.deepEqual(request.rewrite, { priorHandoff: direction, creatorRequest: observation, rehearsal: {
    kind: 'game', index: 0, objective: moment.objective, scene: moment.scene,
    earlier: { originalGoal, advice: { value, field: 'scene' } }, observation, words } });
  assert.equal(rehearsalRequest(work, 'Unrelated message.').rewrite.priorHandoff, undefined);
  assert.deepEqual(request.format.properties.words.enum, [words]);
  const rewrittenSentence = 'The gardener holds a torn envelope against the glass.';
  const reason = 'She could be looking for the missing seed.';
  const reply = { words, rewrittenSentence, reason };
  for (const changed of [
    { words: 'an envelope' }, { reason: '<b>Look up</b>' },
    { rewrittenSentence: 'A Narrative Continuity Specialist holds a torn envelope.' },
    { rewrittenSentence: 'The Project Lead points to a torn envelope.' },
    { rewrittenSentence: 'She holds <i>a torn envelope</i>.' },
    { rewrittenSentence: 'Put a torn envelope in rehearsal.scene.' }
  ]) assert.throws(() => request.read(JSON.stringify({ ...reply, ...changed })));
  assert.equal(request.read(JSON.stringify(reply)).data.rehearsalAdvice.value, rewrittenSentence);
  const repair = request.repair();
  const corrected = { exactPhrase: words, sentenceContainingExactPhrase: rewrittenSentence, reason };
  assert.deepEqual(repair.format.properties.exactPhrase.enum, [words]);
  for (const changed of [{ exactPhrase: 'a torn Envelope' }, { sentenceContainingExactPhrase: 'The gardener waits.' },
    { sentenceContainingExactPhrase: 'Replace seed with a torn envelope.' }]) {
    assert.throws(() => repair.read(JSON.stringify({ ...corrected, ...changed })));
  }
  assert.deepEqual(repair.read(JSON.stringify(corrected)), request.read(JSON.stringify(reply)));
  const token = rehearsalRequest({ ...work, rehearsalReview: { ...moment, words: '{E}' } }, handoff);
  const use = value => token.read(JSON.stringify({ words: '{E}', rewrittenSentence: value, reason }));
  assert.equal(use('The gardener touches {E} on the envelope.').data.rehearsalAdvice.field, 'scene');
  assert.throws(() => use('The gardener touches {E} in {field}.'), /plain story/u);
  assert.throws(() => use('Replace seed under the {E} symbol.'), /winning button/u);
});

test('a film brief keeps a complete thought when a decoder cuts off the last line', () => {
  const earlier = { name: 'Editor', advice: { field: 'seconds', label: '3 seconds', value: '3' } };
  const lead = rehearsalRequest({ roleId: 'project-lead',
    rehearsalReview: { kind: 'film', seconds: '4', setting: '5 seconds', earlier } });
  assert.ok(lead.format.properties.direction.maxLength > 200);
  const read = direction => lead.read(JSON.stringify({ direction })).data.rehearsalAdvice.direction;
  const first = 'Hold for 5 seconds to let the audience read the sign.';
  assert.equal(read(first), first);
  assert.throws(() => read('Set rehearsal.setting to 5 seconds.'), /plain story/u);
  assert.equal(read((first + ' Keep moving ').padEnd(200, 'x')), first);
  assert.equal(read(('Show the train for 5 seconds. ' + 'Keep moving '.repeat(25)).slice(0, 315)), 'Show the train for 5 seconds.');
  for (const text of ['Extend', 'Extend.', '5 seconds.', 'Hold for 15 seconds.', 'Hold for 1.5 seconds.',
    'Try 5 seconds or 5 seconds.', 'Try 5 seconds to check the']) assert.throws(() => read(text), /film setting/u);
  const retry = lead.repair();
  assert.throws(() => retry.read(JSON.stringify({ direction: 'Hold for 5 seconds.' })), /complete film/u);
  for (const direction of retry.format.properties.direction.enum) {
    assert.match(direction, /5 seconds/u);
    assert.equal(retry.read(JSON.stringify({ direction })).data.rehearsalAdvice.direction, direction);
  }
  for (const [field, setting] of [['sound', 'Bell and strings'], ['cue', 'Last 0.75 s']]) {
    const edit = { name: 'Sound Effects Designer', advice: { field, label: 'A', value: 'before' } };
    const redo = rehearsalRequest({ roleId: 'project-lead',
      rehearsalReview: { kind: 'film', setting, earlier: edit } }).repair();
    for (const direction of redo.format.properties.direction.enum) {
      assert.ok(redo.read(JSON.stringify({ direction })).data.rehearsalAdvice.direction.includes(setting));
    }
  }
  assert.throws(() => read('Hold on the sign as the train'.padEnd(200, 'x')), /short sentence/u);
  assert.throws(() => read('Hold for the sign'.padEnd(210, 'x') + '.'), /200/u);
});

test('a revised setback gets the mistake and its cost while keeping the winning move private', () => {
  const words = 'the last step';
  const earlier = { name: 'Gameplay Designer', originalGoal: 'Leave me another chance.',
    advice: { field: 'setback', value: 'Your boot slips.' } };
  const moment = { kind: 'game', earlier, scene: 'The stone stair twists.', advance: 'Take rope',
    mistake: 'Jump', setback: 'You slide back down.', words };
  const request = rehearsalRequest({ roleId: 'gameplay-designer', rehearsalReview: moment });
  assert.equal(request.rewrite.rehearsal.mistake, moment.mistake);
  assert.equal(request.rewrite.rehearsal.setback, moment.setback);
  assert.doesNotMatch(JSON.stringify(request.rewrite), /Take rope|Gameplay Designer/u);
  const retry = request.repair();
  const revise = sentenceContainingExactPhrase => retry.read(JSON.stringify({
    exactPhrase: words, sentenceContainingExactPhrase, reason: 'There is still a chance to climb.' }));
  assert.throws(() => revise('You can never try again after the last step.'), /can try/u);
  assert.equal(revise('You land on the last step and slide back down.').data.rehearsalAdvice.field, 'setback');
});

async function savedRehearsal(kind, post, store) {
  const game = kind === 'game', briefId = randomUUID();
  const room = await post('/studio/idea/explore', { requestId: briefId, brief: 'Hide this secret brief.' });
  const project = room.split('/')[3], base = room.slice(0, -5);
  await post(room, { intent: 'choose', direction: kind, briefId, title: 'Signal', creator: 'Studio', description: 'secret description' });
  const saved = game ? { briefId, title: 'Letters', theme: 'harbor', objective: 'Catch the ferry', ending: 'secret ending', label: 'First play' }
    : { briefId, requestId: randomUUID(), title: 'Signal', format: 'landscape', intent: 'End on a train.',
      title0: 'Listen', picture0: 'Watch the doors.', scene0: 'lift', sound0: 'train', seconds0: '4', move0: 'still', cue0: 'late',
      title1: 'Leave', picture1: 'A secret train.', scene1: 'rail', seconds1: '3', move1: 'push', cue1: 'start', sound1: 'silence' };
  if (game) for (const i of [0, 1, 2]) Object.assign(saved, {
    ['scene' + i]: i === 1 ? 'The ferry rings.' : 'secret ' + i,
    ['advance' + i]: 'Ring back', ['mistake' + i]: 'Hide', ['setback' + i]: 'They miss you.'
  });
  const location = await post(room + '/rehearse', saved);
  const revision = game && store.latestRevision(project).id;
  const path = game ? base + '/revisions/' + revision + '/story' : location;
  const action = path + '?crewReview=1';
  return { game, project, base, path, saved, revision, action };
}

test('two crew options stay on one saved moment and replay without replacing the draft', { timeout: 180_000 }, async t => {
  const packets = [], recovery = {}, errors = [];
  const fixture = { provider: 'ollama', model: 'rehearsal', async installedDigest() { return 'a'.repeat(64); },
    async complete(request) {
      const { rehearsal, alternatives, priorHandoff } = JSON.parse(request.messages[1].content);
      const value = rehearsal.kind === 'game' ? (priorHandoff ? 'The ferry leaves without you.' : 'The ferryman cups his ear.') :
        (rehearsal.sound === 'silence' ? (priorHandoff ? 'Ticking' : '2 seconds') : (priorHandoff ? 'Halfway in' : '3 seconds'));
      const result = alternatives ? { pick: 'B', check: 'Does the signal arrive in time?' } :
        { value, reason: request.format.properties.reason.enum?.[0] ?? 'Leave a little uncertainty. <private>' };
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(result) } };
    } };
  const transport = process.env.GAMEBRAIN_TEST_PLAN_STAGE_TRANSPORT === '1';
  const { store, runner, worker, origin, screen, post, send } = await crewStudio(t, { fixture, packets, transport, delegate: true, recovery, reader: true });
  screen?.on('pageerror', error => errors.push(error.message));
  const records = [];
  for (const kind of ['game', 'film']) {
    const { game, project, base, path, saved, revision, action } = await savedRehearsal(kind, post, store);
    const index = game ? '1' : '0', observation = 'I missed the signal. <test>';
    const request = { requestId: randomUUID(), mode: game ? 'mission' : 'yolo', scopeId: '', index, observation };
    assert.equal((await send(action, { ...request, index: '99' })).status, 400);
    assert.equal(store.missions.scope(project), undefined);
    const field = name => screen.locator('[name="' + name + '"]');
    const other = game ? 'scene2' : 'seconds1';
    const manual = game ? 'My own clue' : '6';
    if (screen) {
      await screen.goto(origin + path);
      if (game) await field(other).fill(manual);
      else await field(other).selectOption(manual);
      await screen.locator('#crew > summary').tap();
      request.requestId = await screen.locator('#crew [name=requestId]').inputValue();
      await field('index').selectOption(index);
      await field('observation').fill(observation);
      await screen.locator('#crew [name=mode]').selectOption(request.mode);
      await screen.locator('[data-draft-review]').tap();
      await screen.locator('#crew a[href*="/missions/"]').waitFor({ timeout: 5000 });
    }
    const redirect = await post(action, request);
    const id = new URL(redirect, origin).searchParams.get('crew');
    const mission = () => store.missions.details(project, id);
    assert.equal(store.missions.list(project).length, 1);
    assert.equal((await send(action, { ...request, observation: 'New' })).status, 409);
    assert.ok((await (await send(base + '/missions/' + id)).text()).includes(redirect));
    assert.deepEqual(store.missions.scope(project).actions, ['plan']);
    const previous = records.at(-1);
    if (previous) assert.equal((await send(action, { id: previous.id, intent: 'pause' })).status, 404);
    if (game) {
      assert.equal(mission().state, 'draft');
      assert.equal((await send(action, { id, intent: 'approve', reviewed: 'wrong' })).status, 409);
      if (screen) {
        await screen.getByRole('button', { name: 'Approve crew review' }).tap();
        await screen.locator('#crew[data-live]').waitFor();
      } else await post(action, { id, intent: 'approve', reviewed: mission().reviewKey });
    }
    assert.equal(mission().state, 'ready');
    await post(action, { id, intent: 'pause' });
    await worker.tick();
    assert.equal(packets.length, 0);
    await post(action, { id, intent: 'resume' });
    for (let i = 0; i < 6; i++) { await worker.tick(); await runner.stop(); }
    assert.ok(mission().complete, JSON.stringify(mission().tasks.map(task => task.last_error)));
    if (transport) assert.ok(mission().tasks.every(task => task.model_provider === 'OpenBot transport / Ollama'));
    assert.equal(packets.length, 3);
    assert.equal(packets[0].rehearsal.observation, observation);
    assert.equal(packets[0].rehearsal.index, Number(index));
    assert.match(packets[1].priorHandoff, /^A ·/u);
    assert.deepEqual(packets[2].alternatives.map(item => item.specialist), mission().tasks.slice(0, 2).map(task => task.specialist));
    assert.ok(!JSON.stringify(packets).includes('secret'));
    packets.length = 0;
    const html = await (await send(redirect)).text();
    assert.match(html, /Try B first/u);
    if (game) assert.ok(html.includes('&lt;private&gt;') && !html.includes('<private>'));
    else assert.ok(html.includes('Low rumble starts at 2 s · cut at 4 s.'));
    assert.ok(html.includes('&lt;test&gt;') && !html.includes('<test>'));
    records.push({ project, id, source: mission().rehearsalSource });
    if (screen) {
      const tap = selector => screen.locator('#crew ' + selector).tap({ timeout: 7000 });
      const a = game ? 'scene1' : 'seconds0', b = game ? 'setback1' : 'cue0';
      await screen.locator('[data-option=A]').waitFor({ timeout: 8000 });
      if (game) {
        assert.ok(await screen.locator('#clues form button').isDisabled());
        assert.ok(await screen.locator('#writing form button').isDisabled());
      } else {
        assert.ok(await screen.locator('form[action$="/stage-team"]').isVisible());
        if (renderEnabled) {
          assert.equal(await screen.locator('.production-access input[name=mode]').inputValue(), 'yolo');
          assert.ok(await screen.locator('.production-access input[name=automatic]').isVisible());
        }
      }
      for (const width of [1280, 375]) {
        await screen.setViewportSize({ width, height: 812 });
        assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      await tap('[data-option=A]');
      assert.equal(await field(a).inputValue(), game ? 'The ferryman cups his ear.' : '3');
      const back = screen.getByRole('link', { name: 'Back to both options' });
      const preview = screen.frameLocator('#rehearsal iframe');
      if (game) await preview.getByText('The ferryman cups his ear.').waitFor();
      else assert.match(await screen.locator('[data-clock]').textContent(), /\/ 9 s/u);
      await back.tap();
      await tap('[data-option=B]');
      assert.equal(await field(a).inputValue(), saved[a]);
      assert.equal(await field(b).inputValue(), game ? 'The ferry leaves without you.' : 'middle');
      if (game) {
        await preview.getByRole('button', { name: 'Hide' }).tap();
        await preview.getByText('The ferry leaves without you.', { exact: false }).waitFor({ timeout: 4000 });
      } else {
        assert.match(await screen.locator('[data-clock]').textContent(), /\/ 10 s/u);
        assert.match(await screen.locator('.crew-trial').textContent(), /Sound Effects Designer · Last 0.75 s → Halfway in/u);
        const picture = await screen.locator('.stage-screen').boundingBox();
        const save = await screen.locator('button[value=timing]').boundingBox();
        assert.ok(picture.y >= -1 && save.y + save.height <= 812);
      }
      if (!game) await screen.locator('[data-pause]').tap();
      await back.tap();
      if (!game) {
        const time = await screen.locator('[data-seek]').inputValue();
        const reasons = screen.getByText('Why these changes?', { exact: true });
        await reasons.tap();
        assert.equal(await screen.locator('[data-seek]').inputValue(), time);
        assert.equal(await field('cue0').inputValue(), 'middle');
        assert.ok(await reasons.evaluate(summary => summary === document.activeElement));
      }
      await tap('[data-undo]');
      assert.equal(await field(b).inputValue(), saved[b]);
      assert.equal(await field(other).inputValue(), manual);
      if (!game) {
        await field('sound0').selectOption('silence');
        await tap('[data-option=B]');
        assert.equal(await field(b).inputValue(), saved[b]);
        assert.match(await screen.locator('#crew [role=status]').textContent(), /draft is silent/u);
        await field('sound0').selectOption(saved.sound0);
      }
      if (game) await field(a).fill('My own scene');
      else await field(a).selectOption('7');
      await tap('[data-option=A]');
      assert.equal(await field(a).inputValue(), game ? 'My own scene' : '7');
      assert.match(await screen.locator('#crew [role=status]').textContent(), /edited this field/u);
    }
    if (!game) {
      const second = await post(action, { index: '1', scopeId: store.missions.scope(project).id, requestId: randomUUID() });
      for (let i = 0; i < 6; i++) { await worker.tick(); await runner.stop(); }
      const html = await (await send(second)).text();
      assert.match(html, /Silence → Ticking/u);
      assert.ok((await (await send(redirect)).text()).includes('Last 0.75 s → Halfway in'));
      if (screen) {
        await screen.goto(origin + second);
        await screen.locator('[data-option=B]').tap();
        assert.equal(await field('sound1').inputValue(), 'clock');
        assert.match(await screen.locator('[data-scene]').textContent(), /Shot 2/u);
        await screen.locator('button[value=timing]').tap();
        await screen.waitForURL('**/2/rehearse');
        assert.equal(await field('sound1').inputValue(), 'clock');
      }
    }
    const newVersion = !game && screen ? new URL(screen.url()).pathname :
      game ? await post(path, { ...saved, label: 'Next', sha256: store.revisionWebBuild(project, revision).build.files[0].sha256 })
      : await post(path, { ...saved, intent: 'timing', seconds0: '5' });
    const changed = game ? base + '/revisions/' + store.latestRevision(project).id + '/story' : newVersion;
    assert.equal((await send(changed + '?crew=' + id)).status, 404);
    assert.ok(!(await (await send(changed)).text()).includes('Try B first'));
  }
  assert.deepEqual(errors, []);
  recovery.verify = async restored => {
    for (const { project, id, source } of records) {
      const review = restored.missions.rehearsalReview(project, source, id);
      assert.equal(review.steps[2].advice.pick, 'B');
      assert.equal(review.point.kind, source.kind);
      if (screen && source.kind === 'film') {
        assert.equal(restored.storyboards.get(project, source.id).shots[1].standIn.sound, 'clock');
        assert.equal(restored.storyboards.get(project, source.id, 1).shots[1].standIn.sound, 'silence');
      }
    }
  };
});

function replayFixture() {
  return { provider: 'ollama', model: 'replay', async installedDigest() { return 'b'.repeat(64); },
    async complete(request) {
      const { rehearsal, alternatives, priorHandoff } = JSON.parse(request.messages[1].content);
      const game = rehearsal.kind === 'game';
      const first = game ? 'The ferryman cups his ear.' : 'Halfway in';
      const next = game ? { words: rehearsal.words, rewrittenSentence: 'The ferryman waits with a raised lantern above the rail.' } : { value: 'At the start' };
      const option = game ? (priorHandoff ? (rehearsal.production ? 'A wave swallows the reply.' : 'The boat sails past.') : first) :
        (priorHandoff ? (rehearsal.production ? 'At the start' : first) : rehearsal.kept ? '5 seconds' : '3 seconds');
      const result = rehearsal.verdict ? (request.format.properties.direction ?
        { direction: 'Change one signal and see when the audience expects a reply.' } :
        alternatives ? { pick: 'A', check: 'When did you expect the reply?' } :
          { value: game ? (rehearsal.projectBrief ? 'The last ferry slips away from the deserted pier.' :
            'The ferryman leans out and scans the pier.') : request.format.properties.value.enum[0],
          reason: request.format.properties.reason.enum?.[0] ?? 'Keep the moment legible without sound.' }) :
        alternatives ? { pick: 'B', check: rehearsal.kept ?
        (game ? 'Does the next beat still feel rushed?' : request.format.properties.check.enum?.[0] ?? rehearsal.kept.check) :
        rehearsal.earlier ? 'When do you first expect a reply?' : 'Is the signal clear?' } :
        rehearsal.earlier && !priorHandoff ? { direction: game ? 'Keep the signal and bring the invitation forward.' :
          'Keep the signal at the start so viewers hear the invitation earlier.' } :
          { ...(rehearsal.earlier ? next : { value: option }), reason: request.format.properties.reason.enum?.[0] ?? 'Give the audience time to respond.' };
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(result) } };
    } };
}

test('a trial observation returns to its author through the Project Lead and project conversation', { timeout: 180_000 }, async t => {
  const packets = [], recovery = {}, errors = [], records = [], fixture = replayFixture();
  const transport = process.env.GAMEBRAIN_TEST_PLAN_STAGE_TRANSPORT === '1';
  const { store, runner, worker, origin, screen, post, send } = await crewStudio(t, { fixture, packets, transport, delegate: true, recovery });
  screen?.on('pageerror', error => errors.push(error.message));
  const idOf = url => new URL(url, origin).searchParams.get('crew');
  async function finish(project, id) {
    for (let step = 0; step < 6; step++) { await worker.tick(); await runner.stop(); }
    const mission = store.missions.details(project, id);
    assert.ok(mission.complete, JSON.stringify(mission.tasks.map(task => task.last_error)));
    if (transport) assert.ok(mission.tasks.every(task => task.model_provider === 'OpenBot transport / Ollama'));
  }
  for (const kind of ['game', 'film']) {
    const { game, project, base, path, action, saved } = await savedRehearsal(kind, post, store);
    const index = game ? '1' : '0', option = game ? 'A' : 'B', mode = game ? 'mission' : 'yolo';
    const original = await post(action, { requestId: randomUUID(), mode, scopeId: '', index });
    const previousId = idOf(original);
    const scopeId = store.missions.scope(project).id;
    const observation = game ? 'The ear works. Make the invitation subtler.' : 'I need to hear it even earlier. <note>';
    const keep = game ? 'a raised lantern' : 'At the start';
    const request = { scopeId, index, previousId, option, observation, requestId: randomUUID(), keep };
    assert.equal((await send(action, request)).status, 409);
    if (game) await post(action, { id: previousId, intent: 'approve', reviewed: store.missions.details(project, previousId).reviewKey });
    await finish(project, previousId);
    assert.equal((await send(base + '?crewNote=' + previousId)).status, 404);
    assert.equal((await send(action, { ...request, index: game ? '0' : '1' })).status, 409);
    assert.equal((await send(action, { ...request, option: 'C' })).status, 400);
    assert.equal((await send(action, { ...request, keep: game ? 'RING back' : 'Halfway in' })).status, 400);
    assert.equal((await send(action, { ...request, keep: game ? 'x'.repeat(71) : '3 seconds' })).status, 400);
    assert.equal((await send(action, { ...request, observation: ' ' })).status, 400);
    if (!game) {
      assert.equal((await send(action, { ...request, previousId: records[0].previousId })).status, 404);
      assert.equal((await send(base + '?crewNote=' + records[0].id)).status, 404);
    }
    packets.length = 0;
    const field = game ? 'scene1' : 'cue0';
    const other = game ? 'setback2' : 'seconds1';
    const manual = game ? 'Unsaved private ending' : '6';
    const value = key => screen.locator('[name="' + key + '"]').inputValue();
    const back = () => screen.getByRole('link', { name: 'Back to both options' }).tap();
    if (screen) {
      await screen.goto(origin + original);
      await screen.locator('[data-option=' + option + ']').tap();
      await back();
      await screen.locator('[data-revise] summary').tap();
      const report = screen.locator('[data-follow]');
      assert.equal(await report.locator('[name=option]').inputValue(), option);
      request.requestId = await report.locator('[name=requestId]').inputValue();
      await report.locator('textarea').fill(observation);
      if (game) await report.locator('[name=keep]').fill(keep);
      else await report.locator('[name=keep]').selectOption(keep);
      await report.locator('button').tap();
      await screen.locator('#crew a[href*="crewNote="]').waitFor({ timeout: 5000 });
      if (game) await screen.locator('[name=' + other + ']').fill(manual);
      else await screen.locator('[name=' + other + ']').selectOption(manual);
    }
    const updated = await post(action, request), id = idOf(updated);
    assert.notEqual(id, previousId);
    assert.equal((await send(action, { ...request, keep: '', option: game ? 'B' : 'A' })).status, 409);
    const pending = store.missions.details(project, id);
    const owner = game ? 'Narrative Continuity Specialist' : 'Sound Effects Designer';
    assert.deepEqual(pending.tasks.map(task => task.specialist), ['Project Lead', owner, game ? 'Game Systems Lead' : 'Cinematics & Editorial Lead']);
    if (game) {
      assert.equal(pending.state, 'draft');
      if (screen) {
        await screen.getByRole('button', { name: 'Approve crew review' }).tap();
        await screen.locator('#crew[data-live]').waitFor();
      } else await post(action, { id, intent: 'approve', reviewed: pending.reviewKey });
    }
    await finish(project, id);
    const earlier = packets[2].rehearsal.earlier;
    assert.equal(earlier.name, owner);
    assert.equal(earlier.advice.value, game ? 'The ferryman cups his ear.' : 'middle');
    assert.equal(earlier.check, 'Is the signal clear?');
    assert.equal(packets[0].rehearsal.observation, observation);
    assert.match(packets[1].priorHandoff, /Keep the signal/u);
    if (game) {
      assert.equal(packets[0].rehearsal.earlier.advice.value, earlier.advice.value);
      assert.equal(packets[0].rehearsal.earlier.originalGoal, earlier.originalGoal);
      assert.doesNotMatch(JSON.stringify(packets[0]), /Narrative Continuity Specialist|Ring back/u);
      assert.ok(packets.every(p => !Object.hasOwn(p.rehearsal, 'advance')));
      assert.equal(packets[1].priorHandoff, 'Keep the signal and bring the invitation forward.');
      assert.equal(packets[1].rehearsal.words, keep);
      assert.equal(packets[1].rehearsal.earlier.advice.value, earlier.advice.value);
      assert.doesNotMatch(JSON.stringify(packets[1]), /Narrative Continuity Specialist|Ring back|Revision brief for/u);
    }
    assert.deepEqual(packets[2].alternatives.map(item => item.specialist), ['Project Lead', owner]);
    assert.doesNotMatch(JSON.stringify(packets), /secret|Unsaved private ending/u);
    const thread = await (await send(base + '?crewNote=' + id)).text();
    assert.ok(thread.includes(updated));
    assert.ok(thread.includes('Keep the signal') && thread.includes('When do you first expect a reply?'));
    assert.ok(!thread.includes('<note>'));
    const html = await (await send(updated)).text();
    assert.ok(html.includes(original));
    assert.match(html, /Try the revision first/u);
    if (screen) {
      await screen.locator('#crew [data-option=B]').waitFor({ timeout: 9000 });
      assert.equal(await value(field), earlier.advice.value);
      assert.equal(await value(other), manual);
      assert.equal(await screen.locator('[data-option=A]').getAttribute('aria-pressed'), 'true');
      await screen.getByRole('button', { name: 'Try revised' }).tap();
      const revisedClue = 'The ferryman waits with a raised lantern above the rail.';
      assert.equal(await value(field), game ? revisedClue : 'start');
      if (game) await screen.frameLocator('#rehearsal iframe').getByText(revisedClue, { exact: true }).waitFor();
      await back();
      await screen.getByRole('button', { name: 'Try earlier' }).tap();
      assert.equal(await value(field), earlier.advice.value);
      await back();
      await screen.getByRole('button', { name: 'Undo trial' }).tap();
      assert.equal(await value(field), saved[field]);
      assert.equal(await value(other), manual);
      await screen.goto(origin + base + '?crewNote=' + id + '#rehearsal-thread');
      const link = screen.locator('#rehearsal-thread a');
      assert.equal(await link.getAttribute('href'), updated);
      assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await link.tap();
      await screen.waitForURL(origin + updated);
    }
    records.push({ project, id, previousId, observation });
  }
  assert.deepEqual(errors, []);
  recovery.verify = async restored => {
    for (const { project, id, previousId, observation } of records) {
      const review = restored.missions.rehearsalDiscussion(project, id);
      assert.equal(review.previousId, previousId);
      assert.equal(review.point.observation, observation);
      assert.equal(review.steps[2].advice.pick, 'B');
    }
  };
});

test('a saved crew trial replays the exact version and hands the answer to a fresh crew', { timeout: 180_000 }, async t => {
  const packets = [], recovery = {}, records = [], errors = [];
  const { store, runner, worker, origin, screen, post, send, mediaRoot } = await crewStudio(t, {
    fixture: replayFixture(), packets, transport: process.env.GAMEBRAIN_TEST_PLAN_STAGE_TRANSPORT === '1', delegate: true, recovery
  });
  screen?.on('pageerror', error => errors.push(error.message));
  const missionId = path => new URL(path, origin).searchParams.get('crew');
  async function finish(project, path) {
    for (let step = 0; step < 6; step++) { await worker.tick(); await runner.stop(); }
    const detail = store.missions.details(project, missionId(path));
    assert.ok(detail.complete, JSON.stringify(detail.tasks.map(task => task.last_error)));
    return detail;
  }
  for (const kind of ['game', 'film']) {
    const { game, project, base, path, saved, revision, action } = await savedRehearsal(kind, post, store);
    const index = game ? '1' : '0';
    const first = await post(action, { requestId: randomUUID(), index, mode: 'yolo', scopeId: '', observation: 'Private first impression' });
    const scopeId = store.missions.scope(project).id;
    await finish(project, first);
    const comparison = game ? await post(action, { requestId: randomUUID(), index, scopeId, option: 'A',
      previousId: missionId(first), observation: 'Private rewrite request', keep: 'a raised lantern' }) : first;
    const id = missionId(comparison), option = game ? 'B' : 'A';
    const field = game ? 'scene1' : 'seconds0', other = game ? 'scene2' : 'seconds1';
    const selected = game ? 'The ferryman waits with a raised lantern above the rail.' : '3';
    const manual = game ? 'My own clue.' : '6';
    const changes = { ...saved, [field]: selected, [other]: manual, trialMission: id, trialOption: option,
      ...game ? { label: 'New signal', sha256: store.revisionWebBuild(project, revision).build.files[0].sha256 } : { intent: 'timing' } };
    if (game) {
      await post(path, { ...changes, label: 'Unfinished review' });
      assert.equal(store.keptTrial(project, { kind, id: store.latestRevision(project).id }), undefined);
      await finish(project, comparison);
      await post(path, { ...changes, label: 'Rewritten by me', scene1: 'I changed the ending of this sentence.' });
      assert.equal(store.keptTrial(project, { kind, id: store.latestRevision(project).id }), undefined);
    } else {
      assert.equal((await send(path, { ...changes, trialMission: records[0].id })).status, 404);
      assert.equal(store.storyboards.get(project, store.missions.details(project, id).rehearsalSource.id).version, 1);
    }
    const source = store.missions.details(project, id).rehearsalSource;
    assert.equal(store.keptTrial(project, source), undefined);
    if (screen) {
      await screen.goto(origin + comparison);
      const trial = screen.locator('[data-option=' + option + ']');
      const control = name => screen.locator('[name=' + name + ']');
      const modify = (name, value) => game ? control(name).fill(value) : control(name).selectOption(value);
      const credit = () => screen.locator(game ? '.story-edit' : '#stage-settings').evaluate(form =>
        new FormData(form).get('trialMission'));
      await trial.tap();
      assert.equal(await credit(), id);
      await modify(field, game ? 'Manual' : '7');
      await modify(field, selected);
      assert.equal(await credit(), null);
      await modify(field, saved[field]);
      await trial.tap();
      await modify(other, manual);
      assert.equal(await credit(), id);
      if (game) await control('label').fill(changes.label);
      await screen.getByRole('button', { name: game ? 'Save and play revision' : 'Save timing as a new version' }).tap();
      await screen.waitForURL(game ? '**/canvas?revision=*' : '**/2/rehearse');
    } else await post(path, changes);
    const target = game ? { kind, id: store.latestRevision(project).id } : { ...source, version: 2 };
    const kept = store.keptTrial(project, target);
    assert.equal(kept.selection, option);
    assert.equal(kept.review.id, id);
    assert.equal(kept.name, game ? 'Narrative Continuity Specialist' : 'Editor');
    assert.equal(kept.advice.value, selected);
    const editor = game ? base + '/revisions/' + target.id + '/story' : path.replace('/1/rehearse', '/2/rehearse');
    const discussion = await (await send(base + '?crewNote=' + id)).text();
    assert.ok(discussion.includes(editor + '#crew') && discussion.includes(comparison));
    if (game) {
      const raw = await (await send(base + '/revisions/' + target.id + '/play/export?format=story-json')).text();
      assert.equal(JSON.parse(raw).turns[2].scene, manual);
      assert.equal(JSON.parse(raw).turns[1].scene, selected);
      assert.ok(!raw.includes(id) && !raw.includes('Private rewrite'));
      assert.ok(!JSON.stringify(store.revisionWebBuild(project, target.id)).includes(id));
      assert.equal((await send(editor, { ...changes, sha256: store.revisionWebBuild(project, target.id).build.files[0].sha256,
        label: 'Wrong parent' })).status, 404);
      assert.equal(store.latestRevision(project).id, target.id);
    } else {
      const board = store.storyboards.get(project, target.id);
      assert.equal(board.shots[1].standIn.seconds, 6);
      assert.ok(!JSON.stringify(board).includes(id));
      assert.equal(await post(path, { ...changes, trialOption: 'B' }), editor);
      assert.equal(store.keptTrial(project, target).selection, 'A');
      assert.equal((await send(path, { ...changes, seconds0: '7' })).status, 409);
    }
    const reply = { requestId: randomUUID(), index, scopeId, answerTrial: id, observation: 'This time I saw the signal.' };
    const next = editor + '?crewReview=1';
    assert.equal((await send(next, { ...reply, index: game ? '0' : '1' })).status, 409);
    assert.equal((await send(next, { ...reply, answerTrial: randomUUID() })).status, 409);
    assert.equal((await send(next, { ...reply, observation: '' })).status, 400);
    packets.length = 0;
    if (screen) {
      if (game) {
        assert.equal(await screen.locator('.lc-kept a').getAttribute('href'), editor + '#crew');
        await screen.goto(origin + editor + '#crew');
      }
      assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const current = screen.locator('[name=' + field + ']');
      if (game) await current.fill('New unsaved draft.');
      else await current.selectOption('7');
      await screen.locator('[data-replay-kept]').tap();
      if (game) {
        await screen.frameLocator('#rehearsal iframe').getByText(selected, { exact: true }).waitFor();
        await screen.getByRole('button', { name: 'Player view' }).tap();
        const modal = screen.getByRole('dialog', { name: 'Player view' });
        await modal.getByText('Saved revision', { exact: true }).waitFor();
        assert.ok(!await modal.locator('[data-jump]').isVisible());
        const player = modal.frameLocator('iframe');
        await player.locator('#scene:not(:empty)').waitFor();
        const gameText = await player.locator('body').textContent();
        assert.ok(!gameText.includes('New unsaved draft.'));
        await modal.getByRole('button', { name: 'Back to editor' }).tap();
      }
      else assert.match(await screen.locator('[data-clock]').textContent(), /\/ 9 s/u);
      assert.equal(await current.inputValue(), game ? 'New unsaved draft.' : '7');
      const returnLink = screen.getByRole('link', { name: 'Reply to the lead' });
      const bounds = await returnLink.boundingBox();
      assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= 812);
      assert.ok((await screen.locator('.crew-trial').textContent()).includes(kept.review.steps[2].advice.check));
      await returnLink.tap();
      const form = screen.locator('[data-reply]');
      assert.ok(await form.locator('textarea').evaluate(area => area === document.activeElement));
      reply.requestId = await form.locator('[name=requestId]').inputValue();
      await form.locator('textarea').fill(reply.observation);
      await form.locator('button').tap();
      await screen.locator('#crew[data-live]').waitFor();
      assert.equal(await current.inputValue(), game ? 'New unsaved draft.' : '7');
    }
    const replied = await post(next, reply);
    assert.equal(await post(next, reply), replied);
    assert.equal((await send(next, { ...reply, observation: 'Different answer' })).status, 409);
    const mission = await finish(project, replied);
    assert.equal(mission.rehearsalSource.id, target.id);
    // The film lead echoed the answered question once and retried with a new check.
    assert.equal(packets.length, game ? 3 : 4);
    assert.notEqual(store.missions.rehearsalReview(project, mission.rehearsalSource, mission.id).steps[2].advice.check,
      kept.review.steps[2].advice.check);
    for (const { rehearsal } of packets) {
      assert.equal(rehearsal.kept.check, kept.review.steps[2].advice.check);
      assert.equal(rehearsal.kept.author, kept.name);
      assert.equal(rehearsal.observation, reply.observation);
      assert.equal(rehearsal[kept.advice.field], selected);
      assert.doesNotMatch(JSON.stringify(rehearsal), /Private first|Private rewrite|New unsaved|secret|My own clue/u);
    }
    assert.ok((await (await send(base + '?crewNote=' + mission.id)).text()).includes(reply.observation));
    store.missions.saveScope(project, { workspace: await realpath(mediaRoot), mode: 'mission',
      agentIds: [specialistConsultant.id], actions: ['plan'] });
    assert.equal((await send(next, { ...reply, requestId: randomUUID(), scopeId: store.missions.scope(project).id })).status, 409);
    assert.doesNotMatch(await (await send(editor)).text(), /data-reply>/u);
    records.push({ id, target, project, option });
  }
  assert.deepEqual(errors, []);
  recovery.verify = async (restored, files) => {
    for (const { id, target, project, option } of records) {
      assert.equal(restored.keptTrial(project, target).selection, option);
      assert.equal(restored.missions.rehearsalDiscussion(project, id).saves.length, 1);
      if (target.kind === 'game') await files.verify(restored.revisionWebBuild(project, target.id).build);
      else assert.equal(restored.storyboards.get(project, target.id, target.version).shots[0].standIn.seconds, 3);
    }
  };
});

test('production results distinguish repeated decisions, incomplete checks and shifted shot ranges', () => {
  const game = scene => ({ story: { turns: [{ scene }] } });
  assert.match(replayTip([game('Odd'), game('Even')], 0), /switched places/u);
  assert.match(replayTip([game('Odd'), game('New')], 0), /same choice/u);
  const film = seconds => ({ result: { start: 4 }, shots: [{ standIn: { seconds, sound: 'train', cue: 'middle' } }] });
  assert.match(replayTip([film(4), film(5)], 0), /from 6 to 6\.5 s/u);
  const kept = { review: { point: { index: 1, label: 'Decision 2' } }, advice: { field: 'setback', value: 'Again' } };
  const step = { operation: 'expect text', selector: '#feedback', value: 'Again' };
  const setbacks = { id: 'recovery', mission_id: 'first', revisionId: 'game', profile: 'phone', manifestSha256: 'build',
    storyRun: 'setbacks', steps: [step, { ...step, value: '' }, step], outcome: 'failed', total: 3, passed: 1 };
  const victory = { ...setbacks, id: 'end', storyRun: 'victory', outcome: 'passed', passed: 3 };
  assert.equal(testedTrial(kept, [setbacks]), undefined);
  for (const other of [{ mission_id: 'second' }, { manifestSha256: 'old' }, { profile: 'desktop' }, { revisionId: 'other' }]) {
    assert.equal(testedTrial(kept, [setbacks, { ...victory, ...other }]), undefined);
  }
  assert.match(testedTrial(kept, [setbacks, victory]).summary, /not confirmed/u);
  assert.equal(testedTrial(kept, [{ ...setbacks, passed: 3, outcome: 'passed' }, victory]).verified, true);
  const shots = [{ id: 'a', seconds: 4, sound: 'silence' }, { id: 'b', seconds: 5, sound: 'train', cue: 'middle' }];
  const board = { id: 'film', version: 2, format: 'landscape', shots: shots.map(({ id, ...standIn }) => ({ id, standIn })) };
  const render = { animatic: { id: board.id, version: 2, shots }, durationSeconds: 9, format: board.format, preview: {} };
  assert.match(renderedTrial(kept, board, render).summary, /6\.5 s/u);
  for (const edit of [{ version: 1 }, { shots: [...shots].reverse() }, { shots: [{ ...shots[0], seconds: 3 }, shots[1]] },
    { shots: [shots[0], { ...shots[1], cue: 'late' }] }]) {
    assert.equal(renderedTrial(kept, board, { ...render, animatic: { ...render.animatic, ...edit } }), undefined);
  }
});

const rehearsalModel = process.env.GAMEBRAIN_TEST_REHEARSAL_LM_STUDIO;
async function rehearsalBackend() {
  const token = process.env.GAMEBRAIN_LM_STUDIO_TOKEN_FILE;
  return createLmStudioModel({ model: rehearsalModel, address: process.env.GAMEBRAIN_LM_STUDIO_ORIGIN,
    key: token ? (await readFile(token, 'utf8')).trim() : undefined });
}

test('a private engine question reaches the evidence reviewer through OpenBot', {
  skip: !rehearsalModel, timeout: 240_000
}, async t => {
  const packets = [];
  const { store, runner, worker, mediaRoot, post, screen, origin } = await crewStudio(t, {
    fixture: await rehearsalBackend(), transport: true, delegate: true, packets
  });
  const project = store.createProject({ title: 'Signal', media: 'game', creator: 'Studio', description: 'Private ending.' });
  const scopeId = store.missions.saveScope(project, { workspace: await realpath(mediaRoot), agentIds: [specialistConsultant.id],
    actions: ['plan'], mode: 'yolo' });
  const engine = '/studio/projects/' + project + '/team/godot-specialist';
  const question = { requestId: randomUUID(), scopeId, version: '4.5', target: 'Linux',
    problem: 'A train cue plays twice on a second visit to the station. How can we isolate the cause?',
    docs: 'Fixture manual. Inspect how many copies of the sound node exist.',
    reddit: 'Fixture player report. Audio doubled after leaving and returning to the station.',
    forum: 'Fixture forum thread. A duplicate event connection was suspected. No reproduction was posted.',
    repository: 'Fixture plugin. The README only mentions Godot 3.' };
  const path = await post(engine + '/research', question);
  const id = path.split('/').at(-1);
  for (let i = 0; i < 14; i++) { await worker.tick(); await runner.stop(); }
  const result = store.missions.details(project, id);
  assert.ok(result.complete, JSON.stringify(result.tasks.map(task => task.last_error)));
  assert.equal(result.tasks.length, 7);
  assert.ok(result.tasks.every(task => task.model_provider === 'OpenBot transport / LM Studio' && task.answer));
  assert.equal(packets.at(-1).specialistReports.length, 6);
  assert.match(result.tasks.at(-1).answer, /Needs verification[\s\S]*compatibility remains unverified/u);
  assert.ok(!JSON.stringify(packets).includes('Private ending.'));
  t.diagnostic(result.tasks.at(-1).answer);
  if (screen) {
    await screen.goto(origin + path);
    assert.ok((await screen.locator('body').textContent()).includes(question.problem));
  }
});

test('the crew can review real browser checks and the rendered shot under fresh production permissions', {
  skip: !renderEnabled || !process.env.GAMEBRAIN_TEST_CHROMIUM, timeout: rehearsalModel ? 600_000 : 240_000
}, async t => {
  const packets = [], errors = [], recovery = {}, records = [];
  const transport = Boolean(rehearsalModel) || process.env.GAMEBRAIN_TEST_PLAN_STAGE_TRANSPORT === '1';
  const { store, worker, runner, post, send, origin, screen, mediaRoot } = await crewStudio(t, {
    fixture: rehearsalModel ? await rehearsalBackend() : replayFixture(), packets, transport, delegate: true, recovery
  });
  screen.on('pageerror', error => errors.push(error.message));
  const locate = selector => screen.locator(selector);
  const fields = selector => locate(selector).evaluate(form => Object.fromEntries(new FormData(form)));
  const idOf = location => new URL(location, origin).searchParams.get('crew');
  for (const kind of ['game', 'film']) {
    const { project, base, game, saved, revision, path } = await savedRehearsal(kind, post, store);
    const mode = game ? 'mission' : 'yolo';
    async function finish(id) {
      const detail = () => store.missions.details(project, id);
      const { state, reviewKey, tasks } = detail();
      if (game) {
        assert.equal(state, 'draft');
        await post(base + '/missions/' + id + '/authorize', { mode, reviewed: reviewKey });
      } else assert.equal(state, 'ready');
      for (let i = 0; i < tasks.length * 2; i++) { await worker.tick(); await runner.stop(); }
      assert.ok(detail().complete, JSON.stringify(detail().tasks.map(task => [task.run_state, task.answer, task.last_error])));
      if (transport && detail().rehearsalSource) assert.ok(detail().tasks.every(task =>
        task.model_provider === 'OpenBot transport / ' + (rehearsalModel ? 'LM Studio' : 'Ollama')));
      return detail();
    }
    // Place another shot after the chosen one so a normal end of playback cannot pass the replay test.
    const timing = { ...saved, seconds1: '4', sound1: 'train', cue1: 'late', intent: 'timing',
      scene2: 'sunrise', seconds2: '2', move2: 'still', sound2: 'silence', cue2: 'start' };
    if (!game) store.storyboards.update(project, saved.requestId, 'add', randomUUID(), {
      expected: '1', title: 'Dawn', picture: 'The city wakes up.'
    });
    const original = game ? path : await post(path.replace('/1/rehearse', '/2/rehearse'), timing);
    const review = await finish(idOf(await post(original + '?crewReview=1', { index: '1', requestId: randomUUID(),
      mode, observation: game ? 'Private earlier note. Help me see why hiding costs me the ferry.' :
        'Private earlier note. Bring the rumble halfway into this shot.', scopeId: '' })));
    const trial = { trialMission: review.id, trialOption: 'B' };
    const selected = store.missions.rehearsalReview(project, review.rehearsalSource, review.id).steps[1].advice.value;
    if (game) await post(path, { ...saved, label: 'Kept crossing', setback1: selected, ...trial,
      sha256: store.revisionWebBuild(project, revision).build.files[0].sha256 });
    const gameId = game && store.latestRevision(project).id;
    const editor = game ? base + '/revisions/' + gameId + '/story' : await post(original, { ...timing, cue1: selected, ...trial });
    const source = game ? { kind, id: gameId, version: webBuildFingerprint(store.revisionWebBuild(project, gameId).build) } :
      { ...review.rehearsalSource, version: 4 };
    const qa = base + '/workbench/browser-qa?revision=' + gameId;
    const action = editor + '?crewReview=1';
    await screen.goto(origin + (game ? qa + '#story-checks' : editor));
    const grant = locate(game ? '#story-checks .production-access' : '[data-next] .production-access');
    const before = store.missions.scope(project);
    if (game) {
      const setup = await fields('#story-checks .production-access');
      assert.equal((await send(qa, { ...setup, allow: 'storyTest', phone: 'yes' })).status, 409);
      assert.equal((await send(qa, { ...setup, allow: 'storyTest', manifestSha256: 'old' })).status, 409);
    } else await grant.locator('[name=automatic]').check();
    await grant.locator('button').tap();
    const submit = game ? '#story-checks button[value=story]' : '[data-next] button[form=stage-settings]';
    await locate(submit).waitFor();
    const scope = store.missions.scope(project);
    assert.notEqual(scope.id, before.id);
    assert.deepEqual(scope.actions, ['plan', game ? 'test' : 'render']);
    assert.equal(store.missions.list(project).length, 1);
    const renderFields = !game && await fields('#stage-settings');
    await locate(submit).tap();
    await screen.waitForURL('**/missions/*');
    const production = await finish(new URL(screen.url()).pathname.split('/').at(-1));
    const jobId = production.tasks[0].delivery_id;
    const proof = store.missions.rehearsalResult(project, source, jobId);
    assert.ok(proof?.active, JSON.stringify(proof?.result));
    const result = proof.result;
    const output = game ? qa + '&report=' + jobId : base + '/content/renders/' + jobId + '/storyboard';
    await screen.goto(origin + output + '#kept-check');
    assert.equal(await locate('#kept-check [data-result]').textContent(), result.summary);
    assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (game) {
      assert.match(result.summary, /Decision 2 consequence matched the saved text.+recovery passed.+Victory passed/u);
      assert.equal(result.reports.length, 2);
      for (const id of result.reports) assert.equal(await locate('#report-' + id + ' a[href="#kept-check"]').count(), 1);
    } else {
      assert.match(result.summary, /MP4 · 10 s.+Shot 2 runs from 4 to 8 s/u);
      assert.ok(result.summary.includes('Sound scheduled at ' + (selected === 'middle' ? 6 : 4) + ' s'));
      await locate('[data-replay-render]').tap();
      await screen.waitForFunction(() => {
        const video = document.querySelector('video');
        return !video.paused && video.currentTime > 4.05 && video.currentTime < 6;
      });
      await locate('video').evaluate(async video => { video.pause(); await video.play(); });
      await screen.waitForFunction(() => document.querySelector('[data-replay-render] + [role=status]').textContent === 'Shot finished.');
      assert.ok(await locate('video').evaluate(video => video.paused && video.currentTime > 7.9 && video.currentTime < 8 && video.duration > 9));
      const changed = await post(editor, { ...renderFields, requestId: randomUUID(), seconds0: '3' });
      const mismatch = (await finish(changed.split('/').at(-1))).tasks[0].delivery_id;
      const html = await (await send(base + '/content/renders/' + mismatch + '/storyboard')).text();
      assert.match(html, /different settings/u);
      assert.doesNotMatch(html, /data-production-reply/u);
      assert.equal((await send(action, { ...await fields('[data-production-reply]'), productionId: mismatch, observation: 'Wrong timeline' })).status, 409);
    }
    packets.length = 0;
    const form = locate('[data-production-reply]');
    await form.locator('textarea').fill(game ? 'I lost the ferry. Show me what the ferryman expects without giving away the answer.' :
      'I heard the rumble. Give me another second to notice the train before the cut.');
    const request = await fields('[data-production-reply]');
    assert.equal((await send(action, { ...request, scopeId: before.id })).status, 409);
    assert.equal((await send(action, { ...request, index: '0' })).status, 409);
    assert.equal((await send(action, { ...request, productionId: 'invalid' })).status, 409);
    assert.equal((await send(action, { ...request, productionId: '' })).status, 409);
    await form.locator('button').tap();
    await screen.waitForURL('**?crew=*#crew');
    const reply = idOf(screen.url());
    assert.equal(idOf(await post(action, request)), reply);
    assert.equal((await send(action, { ...request, observation: 'Changed after dispatch.' })).status, 409);
    await finish(reply);
    if (rehearsalModel) t.diagnostic(kind + ' · ' + JSON.stringify(store.missions.rehearsalReview(project, source, reply).steps.map(step => step.advice)));
    assert.ok(packets.length >= 3);
    for (const packet of packets) {
      assert.equal(packet.rehearsal.production, result.summary);
      assert.equal(packet.rehearsal.observation, request.observation);
      assert.ok(!JSON.stringify(packet).includes(jobId));
      assert.doesNotMatch(JSON.stringify(packet), /Private earlier note|secret ending|secret description/u);
    }
    const thread = await (await send(base + '?crewNote=' + reply)).text();
    assert.ok(thread.includes(jobId) && thread.includes(result.summary));
    // Choose a different craft from the first pass. Compare the new field on both sides.
    await screen.goto(origin + base + '?crewNote=' + reply + '#rehearsal-thread');
    await locate('#rehearsal-thread a[href*="?crew="]').tap();
    await locate('[data-option=A]').tap();
    if (game) await locate('.story-edit [name=label]').fill('Second crossing');
    await screen.getByRole('button', { name: game ? 'Save and play revision' : 'Save timing as a new version' }).tap();
    await screen.waitForURL(game ? '**/canvas?revision=*' : '**/5/rehearse');
    const candidate = game ? store.latestRevision(project).id : undefined;
    const retest = base + '/workbench/browser-qa?revision=' + candidate;
    if (game) {
      assert.equal(await locate('.lc-kept a').last().getAttribute('href'), retest + '#story-checks');
      await screen.goto(origin + retest + '#story-checks');
    }
    await locate(submit).tap();
    await screen.waitForURL('**/missions/*');
    const retested = await finish(new URL(screen.url()).pathname.split('/').at(-1));
    const newJob = retested.tasks[game ? 1 : 0].delivery_id;
    const after = game ? retest + '&report=' + newJob : base + '/content/renders/' + newJob + '/storyboard';
    await screen.goto(origin + after + '#kept-check');
    const compare = await fields('[data-compare-crew]');
    const createPair = base + '/crew-comparisons';
    assert.equal(compare.job, newJob);
    assert.equal((await send(createPair, { ...compare, reviewId: review.id })).status, 409);
    assert.equal((await send(createPair, { ...compare, job: jobId })).status, 409);
    assert.equal((await send(createPair, { ...compare, job: 'bad' })).status, 409);
    if (!game) {
      assert.equal(store.comparisonRevisions(project).length, 0);
      assert.equal((await send(createPair, { ...compare, job: records[0].compare.job })).status, 404);
    }
    await locate('[data-compare-crew] button').tap();
    await screen.waitForURL('**/comparisons/*');
    const pathToPair = new URL(screen.url()).pathname;
    const comparison = pathToPair.split('/').at(-1);
    assert.equal(await post(createPair, compare), pathToPair);
    assert.equal(store.comparisonRevisions(project).length, game ? 3 : 2);
    const pair = store.comparisons.get(project, comparison);
    assert.equal(pair.verdict, null);
    assert.equal(store.crewComparisons.link(project, comparison).original_job, jobId);
    if (!game && !rehearsalModel) assert.match(await locate('.crew-tip').textContent(), /from 6 to 6\.5 s/u);
    assert.equal(await locate('[data-crew-version]').count(), 2);
    assert.equal(await locate('.crew-comparison > .review').count(), 0);
    assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const answer = locate('#comparison-verdict [name=observations]');
    await answer.fill('My draft.');
    for (const i of [0, 1]) {
      await locate('.crew-switch button').nth(i).tap();
      const side = locate('[data-crew-version]').nth(i);
      await side.locator('button').tap();
      if (game) {
        const frame = side.frameLocator('iframe');
        await frame.locator('#turn').getByText('Decision 2 / 3').waitFor();
        assert.match(await side.locator('.crew-proof').textContent(), /Decision 2 clue matched/u);
        assert.equal(await side.locator('.crew-difference').isVisible(), false);
        assert.ok((await side.locator('.crew-difference').textContent()).includes(await frame.locator('#scene').textContent()));
        await frame.getByText('Hide', { exact: true }).tap();
        assert.equal(await frame.locator('#feedback').textContent(), selected);
      } else {
        await screen.waitForFunction(i => {
          const video = document.querySelectorAll('[data-crew-version] video')[i];
          return !video.paused && video.currentTime > 4 && video.currentTime < 5.9;
        }, i);
        if (i) assert.ok(await locate('[data-crew-version] video').first().evaluate(video => video.paused));
      }
    }
    assert.equal(await answer.inputValue(), 'My draft.');
    await locate('.crew-switch button').first().tap();
    await locate('[data-crew-version]').first().waitFor();
    if (game) assert.equal(await locate('[data-crew-version]').first().frameLocator('iframe').locator('#feedback').textContent(), selected);
    else assert.ok(await locate('[data-crew-version] video').last().evaluate(video => video.paused));
    await locate('[data-pair-practice] summary').press('Enter');
    await locate('[data-pass-note=baseline]').fill('First version.');
    await locate('[data-pass-note=candidate]').fill('Second version.');
    await locate('[data-add-passes]').tap();
    assert.match(await answer.inputValue(), /My draft\.[\s\S]*First version\.[\s\S]*Second version\./u);
    const verdict = { verdict: 'candidate', observations: 'This version gave me time to read the change.' };
    assert.equal((await send(pathToPair, { ...verdict, evidence: jobId })).status, 412);
    if (!game) {
      // Alter one byte without changing file length. Neither a new pair nor a verdict can rely on it.
      const file = join(mediaRoot, 'studio', 'review-media', store.content.render(project, jobId).preview.id);
      const bytes = await readFile(file);
      const changed = Buffer.from(bytes);
      changed[changed.length - 1] ^= 1;
      try {
        await writeFile(file, changed);
        for (const response of [await send(createPair, compare), await send(pathToPair, { ...verdict, evidence: newJob })]) {
          assert.ok([404, 409].includes(response.status), response.status + ' ' + await response.text());
        }
        assert.equal(store.comparisons.get(project, comparison).verdict, null);
      } finally { await writeFile(file, bytes); }
    }
    await answer.fill(verdict.observations);
    await locate('#comparison-verdict select').selectOption('candidate');
    await locate('#comparison-verdict form button.action').tap();
    await locate('[data-recorded]').waitFor();
    assert.ok((await locate('[data-decision]').textContent()).includes(verdict.observations));
    await screen.setViewportSize({ width: 1280, height: 812 });
    await screen.waitForFunction(() => {
      const [a, b] = [...document.querySelectorAll('[data-crew-version]')].map(side => side.getBoundingClientRect());
      return a.width && b.width && a.top === b.top && a.right <= b.left && b.right <= innerWidth;
    });
    if (game) {
      for (const i of [0, 1]) assert.equal(await locate('[data-crew-version]').nth(i)
        .frameLocator('iframe').locator('#moves').textContent(), '1');
    }
    await screen.setViewportSize({ width: 375, height: 812 });
    assert.equal((await send(pathToPair, { ...verdict, verdict: 'baseline', evidence: newJob })).status, 409);
    assert.equal(await post(createPair, compare), pathToPair);
    assert.ok((await (await send(base + '?crewNote=' + reply)).text()).includes(pathToPair));
    const briefPath = createPair + '/' + comparison + '/brief';
    await locate('.verdict-crew summary').tap();
    const brief = locate('[data-verdict-brief]');
    assert.equal((await fields('[data-verdict-brief]')).start, 'candidate');
    assert.equal(await brief.locator('textarea').inputValue(), '');
    if (!game) await brief.locator('select').selectOption('baseline');
    await brief.locator('textarea').fill(game ? 'Give the ferryman a visible gesture.' : 'Try a quicker cut. Keep the train.');
    const share = await fields('[data-verdict-brief]');
    assert.equal((await send(briefPath, { ...share, job: jobId })).status, 409);
    assert.equal((await send(briefPath, { ...share, verdict: 'baseline' })).status, 400);
    packets.length = 0;
    const [tab] = await Promise.all([screen.waitForEvent('popup'), brief.locator('button').tap()]);
    await tab.waitForURL('**?crew=*#crew', { timeout: 6000 });
    const reviewURL = tab.url();
    await tab.close();
    const follow = idOf(reviewURL);
    assert.equal(idOf(await post(briefPath, share)), follow);
    assert.equal((await send(briefPath, { ...share, start: game ? 'baseline' : 'candidate' })).status, 409);
    const team = await finish(follow);
    assert.deepEqual(team.tasks.map(t => t.specialist), game ?
      ['Project Lead', 'Narrative Continuity Specialist', 'Gameplay Designer', 'Game Systems Lead'] :
      ['Project Lead', 'Editor', 'Sound Effects Designer', 'Cinematics & Editorial Lead']);
    const discussion = store.missions.rehearsalDiscussion(project, follow);
    assert.equal(discussion.comparisonId, comparison);
    assert.equal(discussion.production.job, game ? newJob : jobId);
    assert.equal(discussion.steps.length, 3);
    assert.ok(discussion.planner.advice.direction);
    assert.ok(packets.some(p => p.priorHandoff === team.tasks[0].answer));
    assert.equal(packets.at(-1).rehearsal.projectBrief, team.tasks[0].answer);
    assert.equal(packets.at(-1).alternatives.length, 2);
    for (const p of packets) {
      assert.equal(p.rehearsal.verdict.decision, 'Preferred the revision');
      assert.equal(p.rehearsal.verdict.start, game ? 'Revision' : 'Original');
      assert.equal(p.rehearsal.observation, share.message);
      assert.ok(p.rehearsal.verdict.original.check && p.rehearsal.verdict.revision.check);
      assert.ok(!Object.hasOwn(p.rehearsal, 'notes'));
      for (const secret of [jobId, newJob, verdict.observations, 'Private earlier note', 'My draft.', request.observation]) {
        assert.ok(!JSON.stringify(p).includes(secret), secret);
      }
    }
    assert.ok((await (await send(pathToPair)).text()).includes(follow));
    assert.ok((await (await send(base + '?crewNote=' + follow)).text()).includes(pathToPair));
    await screen.goto(reviewURL);
    assert.ok((await locate('#crew [data-brief]').textContent()).includes(discussion.planner.advice.direction));
    assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (!game && await locate('[data-reset]').isVisible()) {
      // This tab still has the edit that became v5. Returning to v4 must
      // protect it until the creator explicitly restores the saved timing.
      await locate('[data-option=A]').tap();
      assert.match(await locate('#crew [role=status]').textContent(), /edited this field/u);
      await locate('[data-reset]').tap();
    }
    await locate('[data-option=A]').tap();
    if (game) {
      await locate('.story-edit [name=label]').fill('Third crossing');
      await screen.getByRole('button', { name: 'Save and play revision' }).tap();
      await screen.waitForURL('**/canvas?revision=*');
      assert.equal(store.missions.rehearsalDiscussion(project, follow).saves[0].revision_id, store.latestRevision(project).id);
    } else {
      const settings = { ...await fields('#stage-settings'), intent: 'from-trial' };
      assert.equal(settings.trialMission, follow);
      assert.equal((await send(editor, { ...settings, seconds0: '3' })).status, 409);
      const priorBoard = store.storyboards.get(project, source.id, 5);
      await locate('[value=from-trial]').tap();
      await screen.waitForURL('**/6/rehearse', { timeout: 6000 });
      assert.deepEqual(store.storyboards.get(project, source.id, 5), priorBoard);
      assert.equal(store.missions.rehearsalDiscussion(project, follow).saves[0].version, 6);
      assert.equal((await send(editor, settings)).status, 409);
      assert.equal((await send(briefPath, { ...share, requestId: randomUUID() })).status, 409);
    }
    if (game) {
      // A fresh desktop run must not silently replace either phone run.
      await screen.goto(origin + retest + '#story-checks');
      await locate('#story-checks select[name=profile]').selectOption('desktop');
      await locate(submit).tap();
      await screen.waitForURL('**/missions/*');
      const latest = await finish(new URL(screen.url()).pathname.split('/').at(-1));
      const latestJob = latest.tasks[1].delivery_id;
      const desktop = await post(createPair, { ...compare, job: latestJob });
      assert.notEqual(desktop, pathToPair);
      const again = desktop.replace('/comparisons/', '/crew-comparisons/') + '/brief';
      const check = { ...share, requestId: randomUUID(), job: latestJob };
      assert.equal((await send(again, check)).status, 409);
      await post(desktop, { verdict: 'inconclusive', evidence: latestJob, observations: 'Repeat under the same conditions.' });
      assert.equal((await send(again, { ...check, start: '' })).status, 409);
      const retake = store.missions.rehearsalDiscussion(project, idOf(await post(again, check)));
      assert.equal(retake.point.verdict.decision, 'Needs another check');
      assert.ok(retake.point.verdict.profileChanged);
      assert.match(await (await send(desktop)).text(), /different device profiles/u);
      const original = await (await send(pathToPair)).text();
      assert.ok(original.includes(newJob) && !original.includes(latestJob) && !original.includes('different device profiles'));
      assert.equal(await post(createPair, compare), pathToPair);
    }
    assert.equal(store.catalog().length, 0);
    const next = store.missions.saveScope(project, { workspace: await realpath(mediaRoot), agentIds: [specialistConsultant.id],
      actions: ['plan'], mode: 'mission' });
    assert.equal((await send(action, { ...request, scopeId: next, requestId: randomUUID() })).status, 409);
    assert.doesNotMatch(await (await send(output)).text(), /data-production-reply/u);
    assert.equal(store.library.projectAssets(project).length, 0);
    assert.ok((await (await send(pathToPair)).text()).includes(verdict.observations));
    assert.equal((await send(briefPath, { ...share, requestId: randomUUID(), scopeId: next })).status, 409);
    records.push({ project, source, reply, result, compare, comparison, follow });
  }
  assert.deepEqual(errors, []);
  recovery.verify = async (restored, files, relocated) => {
    for (const { project, source, reply, result, compare, comparison, follow } of records) {
      const discussion = restored.missions.rehearsalDiscussion(project, follow);
      assert.ok(discussion.planner.advice.direction && discussion.saves.length === 1);
      assert.equal(discussion.comparisonId, comparison);
      const review = restored.missions.rehearsalDiscussion(project, reply);
      assert.equal(review.saves[0].comparisons.length, source.kind === 'film' ? 1 : 2);
      assert.equal(review.saves[0].comparisons.find(item => item.id === comparison).verdict, 'candidate');
      const saved = restored.comparisons.get(project, comparison);
      assert.equal(saved.verdict, 'candidate');
      const proof = await restored.crewComparisons.reopen(project, saved, {
        webBuilds: files, reviewMedia: createReviewMedia({ storageDirectory: join(relocated, 'review-media') })
      });
      assert.equal(proof.versions[1].result.job, compare.job);
      assert.deepEqual(review.production, result);
      assert.deepEqual(restored.missions.rehearsalResult(project, source, result.job).result, result);
      if (source.kind === 'film') await createReviewMedia({ storageDirectory: join(relocated, 'review-media') })
        .verify(restored.content.render(project, result.job).preview);
      else await files.verify(restored.revisionWebBuild(project, source.id).build);
    }
  };
});

test('OpenBot and a loaded LM Studio model revise the selected game and film trials', {
  skip: !rehearsalModel, timeout: 600_000
}, async t => {
  const packets = [];
  const fixture = await rehearsalBackend();
  const { store, runner, worker, post } = await crewStudio(t, { fixture, packets, transport: true, delegate: true });
  for (const kind of ['game', 'film']) {
    const { game, project, action, path, saved, revision, base } = await savedRehearsal(kind, post, store);
    const index = game ? '1' : '0';
    async function run(fields, target = action) {
      const location = await post(target, { ...fields, index, requestId: randomUUID() });
      const id = new URL(location, 'http://localhost').searchParams.get('crew');
      for (let step = 0; step < 6; step++) { await worker.tick(); await runner.stop(); }
      const mission = store.missions.details(project, id);
      assert.ok(mission.complete, JSON.stringify(mission.tasks.map(task => [task.run_state, task.last_error, task.answer])));
      assert.ok(mission.tasks.every(task => task.model_provider === 'OpenBot transport / LM Studio'));
      const review = store.missions.rehearsalReview(project, mission.rehearsalSource, id);
      t.diagnostic(kind + ' · ' + JSON.stringify(review.steps.map(step => step.advice)));
      return review;
    }
    const first = await run({ scopeId: '', mode: 'yolo', observation: game ?
      'I play without sound. Help me infer that the ferryman expects a reply.' : 'I missed the doors before we cut away.' });
    const trial = first.steps[0].advice;
    const seconds = trial.value === '5' ? '6' : '5';
    const observation = game ? 'I still needed sound. Show a raised lantern in the clue. Leave the move for me to work out.' :
      'I want time to read the sign on the doors. Try exactly ' + seconds + ' seconds and keep the sound as it is.';
    const revised = await run({ previousId: first.id, option: 'A', observation, keep: game ? 'a raised lantern' : seconds + ' seconds',
      scopeId: store.missions.scope(project).id });
    assert.deepEqual(revised.point.earlier.advice, trial);
    const proposal = revised.steps[1].advice;
    assert.equal(proposal.field, trial.field);
    assert.notEqual(proposal.value, trial.value);
    assert.equal(revised.steps[1].name, first.steps[0].name);
    assert.equal(packets.at(-1).alternatives.length, 2);
    assert.ok(!JSON.stringify(packets).includes('secret'));
    if (game) {
      assert.ok(proposal.value.includes('a raised lantern'));
      assert.doesNotMatch(revised.steps[0].advice.direction, /[{}]|continuity specialist|project lead|<\w/iu);
      assert.match(proposal.value, /^(?:the )?ferryman\b/iu);
      assert.doesNotMatch(proposal.value, /ring back|continuity specialist|project lead|<\w|\brehearsal\./iu);
    } else {
      assert.equal(proposal.value, seconds);
      const direction = revised.steps[0].advice.direction;
      assert.ok(direction.includes(seconds + ' seconds'), direction);
      assert.match(direction, /[.?!。？！]$/u);
    }
    const save = await post(path, { ...saved, trialMission: revised.id, trialOption: 'B',
      ...(game ? { label: 'Kept clue', scene1: proposal.value, sha256: store.revisionWebBuild(project, revision).build.files[0].sha256 }
        : { intent: 'timing', seconds0: seconds }) });
    const next = game ? base + '/revisions/' + store.latestRevision(project).id + '/story' : save;
    const replay = await run({ scopeId: store.missions.scope(project).id, answerTrial: revised.id,
      observation: game ? 'I spotted the lantern. Now show that the ferryman is waiting for a response without giving away the move.' :
        'The timing worked. I still hear the train too late. Let me hear it halfway through.' }, next + '?crewReview=1');
    assert.equal(replay.point.kept.author, revised.steps[1].name);
    assert.equal(replay.point.kept.check, revised.steps[2].advice.check);
    assert.notEqual(replay.steps[2].advice.check, replay.point.kept.check);
    assert.equal(replay.point[proposal.field], proposal.value);
    assert.equal(packets.at(-1).rehearsal.kept.label, proposal.label);
    assert.doesNotMatch(JSON.stringify(packets.slice(-3)), /secret/u);
  }
});

test('saved first cut and team timings play independently and hand the draft back intact', { timeout: 180_000 }, async t => {
  const packets = [];
  const fixture = { provider: 'ollama', model: 'first-timing', async installedDigest() { return 'a'.repeat(64); },
    async complete(request) { return stageTeamReply(request); } };
  const transport = process.env.GAMEBRAIN_TEST_PLAN_STAGE_TRANSPORT === '1';
  const { store, runner, worker, mediaRoot, origin, screen, post, send } =
    await crewStudio(t, { fixture, packets, delegate: true, transport });
  const briefId = randomUUID();
  const room = await post('/studio/idea/explore', { requestId: briefId, brief: 'A bell brings the last train home.' });
  const project = room.split('/')[3];
  await post(room, { intent: 'choose', direction: 'film', briefId, title: 'The signal', creator: 'Studio', description: 'Night mail' });
  const saved = await post(room + '/rehearse', { briefId, requestId: randomUUID(), title: 'The signal', format: 'landscape',
    intent: 'Hear the train before we see it.', title0: 'Listen', picture0: 'Watch the doors.',
    scene0: 'lift', sound0: 'train', seconds0: '4', move0: 'still', cue0: 'late',
    title1: 'Wait', picture1: 'A train departs.', scene1: 'rail', seconds1: '3', move1: 'push', cue1: 'start', sound1: 'silence' });
  store.missions.saveScope(project, { workspace: await realpath(mediaRoot), mode: 'mission',
    agentIds: [specialistConsultant.id], actions: ['plan'] });
  const path = await post(saved.replace('/rehearse', '/stage-team'), {});
  const details = () => store.missions.details(project, path.split('/').at(-1));
  assert.equal(details().state, 'draft');
  await post(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
  for (let i = 0; i < 4; i++) { await worker.tick(); await runner.stop(); }
  assert.ok(details().complete, JSON.stringify(details().tasks.map(task => task.last_error)));
  if (transport) assert.ok(details().tasks.every(task => task.model_provider === 'OpenBot transport / Ollama'));
  assert.deepEqual(details().tasks.map(task => task.specialist), ['Storyboard Artist', 'Editor']);
  assert.equal(packets[0].storyboard.shots.shot1.savedStandIn, 'Inside the lift · Hold · 4 seconds · Low rumble · Last 0.75 s');
  assert.ok(JSON.stringify(packets[1].priorHandoff).includes('shot1'));
  assert.match(await (await send(saved)).text(), /4 seconds → 3 seconds/u);
  if (!screen) return;
  const errors = [];
  screen.on('pageerror', error => errors.push(error.message));
  await screen.goto(origin + saved);
  const field = name => screen.locator('[name=' + name + ']');
  const tap = selector => screen.locator(selector).tap();
  assert.equal(await field('seconds0').inputValue(), '4');
  await field('seconds0').selectOption('6');
  for (const width of [1280, 375]) {
    await screen.setViewportSize({ width, height: 812 });
    await screen.evaluate(() => window.scrollTo(0, 0));
    const [cue, compare, save] = await Promise.all([
      screen.locator('.stage-note').getByText('Editor', { exact: true }).boundingBox(),
      screen.locator('[data-team-play]').boundingBox(),
      screen.locator('button[value=timing]').boundingBox()
    ]);
    assert.ok(cue.y < compare.y && compare.y < save.y && save.y + save.height <= 812);
  }
  await tap('[data-team-play]');
  assert.match(await screen.locator('[data-clock]').textContent(), /\/ 5 s/u);
  await tap('[data-pause]');
  const paused = await screen.locator('[data-seek]').inputValue();
  await tap('.stage-note summary');
  assert.equal(await screen.locator('[data-seek]').inputValue(), paused);
  assert.equal(await screen.evaluate(() => document.activeElement.tagName), 'SUMMARY');
  await tap('.stage-note summary');
  await tap('[data-original]');
  assert.match(await screen.locator('[data-clock]').textContent(), /\/ 7 s/u);
  assert.equal(await field('seconds0').inputValue(), '6');
  await tap('[data-team-try]');
  assert.equal(await field('seconds0').inputValue(), '3');
  await tap('[data-team-try]');
  assert.equal(await field('seconds0').inputValue(), '6');
  await tap('[data-edit]');
  assert.match(await screen.locator('[data-clock]').textContent(), /\/ 9 s/u);
  assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await tap('button[value=timing]');
  await screen.waitForURL('**/2/rehearse');
  const [board] = store.storyboards.list(project);
  assert.equal(board.shots[0].standIn.seconds, 6);
  assert.equal(store.storyboards.get(project, board.id, 1).shots[0].standIn.seconds, 4);
  assert.equal(await screen.locator('[data-team-play]').count(), 0);
  assert.deepEqual(errors, []);
});

function stageTeamReply(request, train = false) {
  const artist = request.format.properties.shot1.properties.scene;
  const result = artist && train ? {
    shot1: { scene: 'Midnight train', move: 'Push in' },
    shot2: { scene: 'Doors open to daylight', move: 'Hold' },
    shot3: { scene: 'Midnight train', move: 'Pull back' },
    reason: 'Move closer as the voice calls. Pull away if the viewer stays outside.'
  } : artist ? {
    shot1: { scene: 'Inside the lift', move: 'Push in' },
    shot2: { scene: 'Doors open to daylight', move: 'Hold' },
    shot3: { scene: 'Doors open to the train', move: 'Pull back' },
    reason: 'Use the same opening doors so we notice the destination.'
  } : {
    shot1: { seconds: '3 seconds', sound: 'Ticking', cue: 'At the start' },
    shot2: { seconds: '2 seconds', sound: 'Bell and strings', cue: 'At the start' },
    shot3: { seconds: '2 seconds', sound: 'Low rumble', cue: 'Halfway in' },
    reason: 'Does the ticking give you time to choose?'
  };
  return { complete: true, message: { role: 'assistant', content: JSON.stringify(result) } };
}

async function checkPreferredRehearsal(screen, send, project, revisionId, forbidden = []) {
  const target = '/studio/projects/' + project + '/revisions/' + revisionId;
  const rehearsal = await screen.locator('#next-revision').getByRole('link', { name: 'Rehearse this release' }).getAttribute('href');
  assert.equal(rehearsal, target + '/rehearsal');
  const res = await send(rehearsal);
  const html = await res.text();
  assert.equal(res.status, 200, html.slice(-300));
  assert.ok(html.includes(target + '/listing-preview'));
  assert.ok(html.includes('name="revisionId" value="' + revisionId + '"') || html.includes('Set up local planning'));
  assert.ok(!html.includes('/publish"'));
  for (const secret of forbidden) assert.ok(!html.includes(secret));
}

async function checkPreferredDownload(screen, variant, forbidden = []) {
  const panel = screen.getByRole('region', { name: 'Private export' });
  assert.ok((await panel.innerText()).includes(variant.label));
  const download = async (name, suffix) => {
    const link = panel.getByRole('link', { name, exact: true });
    assert.ok((await link.getAttribute('href')).endsWith('/revisions/' + variant.id + suffix));
    const completed = screen.waitForEvent('download');
    await link.tap();
    const file = await completed;
    try { return await readFile(await file.path()); }
    finally { await file.delete(); }
  };
  const hash = bytes => createHash('sha256').update(bytes).digest('hex');
  if (variant.build) {
    const bytes = await download(variant.build.playableFilm ? 'Download playable film ZIP' : 'Download browser game ZIP', '/play/export');
    const files = zipEntries(bytes);
    assert.equal(files.size, variant.build.files.length);
    for (const file of variant.build.files) assert.equal(hash(files.get(file.path)), file.sha256);
    for (const text of forbidden) assert.ok(!bytes.includes(text));
  } else {
    const video = await download('Download MP4', '/preview/media');
    assert.equal(hash(video), variant.media.sha256);
    if (variant.captions) assert.equal(hash(await download('Download captions · VTT', '/preview/captions')), variant.captions.sha256);
  }
}

async function learnFromChoice({ screen, origin, project, store, pair, send, worker, runner, packets, secrets }) {
  const panel = screen.locator('#revision-discussion');
  const path = '/studio/projects/' + project + '/comparisons/' + pair.id;
  const draft = panel.locator('form');
  assert.equal(await draft.locator('[name=revisionId]').inputValue(), pair.candidate_id);
  const form = await draft.evaluate(el => Object.fromEntries(new FormData(el)));
  assert.match(form.message, /timing/);
  assert.equal((await send(path + '/plan', { ...form, signature: 'stale' })).status, 409);
  assert.equal((await send(path + '/plan', { ...form, revisionId: randomUUID() })).status, 409);
  const before = packets.length;
  await panel.getByRole('button', { name: 'Draft revision discussion' }).tap();
  const mission = await panel.getByRole('link', { name: /Review draft/ }).getAttribute('href');
  const resume = await panel.getByRole('link', { name: /Follow on Canvas/ }).getAttribute('href');
  const id = mission.split('/').at(-1);
  const details = () => store.missions.details(project, id);
  assert.equal(details().state, 'draft');
  assert.equal(packets.length, before);
  assert.deepEqual(details().tasks.map(t => t.specialist),
    ['Cinematics & Editorial Lead', 'Editor', 'Playability Specialist', 'Main Studio Agent']);
  assert.equal((await send(path + '/plan', form)).headers.get('location'), mission);
  assert.equal((await send(path + '/plan', { ...form, revisionId: pair.baseline_id })).status, 409);
  await screen.goto(origin + mission);
  await Promise.all([screen.waitForNavigation(), screen.locator('form[action$="/authorize"] button').tap()]);
  for (let i = 0; i < 8; i++) { await worker.tick(); await runner.stop(); }
  assert.ok(details().complete, JSON.stringify(details().tasks.map(t => [t.run_state, t.last_error, t.answer])));
  const team = packets.slice(before);
  assert.equal(team.length, 4);
  assert.ok(team[2].delegatedTask.previous);
  for (const request of team) {
    assert.match(request.canvasReference.evidence, /No input · Stay outside[\s\S]*last 5 seconds[\s\S]*holds for up to 3 seconds/);
    for (const secret of secrets) assert.ok(!JSON.stringify(request).includes(secret));
  }
  await screen.goto(origin + resume);
  const thread = screen.getByRole('region', { name: 'Discuss this version' });
  await thread.waitFor();
  assert.equal(new URL(screen.url()).hash, '#lc-chat');
  await screen.waitForFunction(() => {
    const header = document.querySelector('#lc-chat').getBoundingClientRect();
    return header.top >= -1 && header.bottom <= innerHeight;
  });
  assert.match(await thread.innerText(), /No input · Stay outside/);
  assert.ok((await thread.innerText()).includes(pair.candidate_label));
  assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  const discussion = store.missions.comparisonConversation(project, pair.id, pair.candidate_id, id);
  assert.equal(discussion.outcome.seconds, 3);
  assert.throws(() => store.missions.comparisonConversation(project, pair.id, pair.baseline_id, id), /discussion|reply/iu);
  assert.equal(store.missions.comparisonConversation(project, pair.id, pair.baseline_id).outcome.mode, 'during');
  assert.match(await thread.innerText(), /Read both options aloud/);
  const first = thread.getByText('Edit direction for option 1');
  await first.scrollIntoViewIfNeeded();
  await first.tap();
  const pick = thread.locator('[data-replay-edit]');
  await pick.locator('[name=brief]').waitFor({ state: 'visible' });
  await pick.locator('[name=brief]').fill('Keep the hold. Listen for a gap while reading both choices aloud.');
  const fields = await pick.evaluate(el => Object.fromEntries(new FormData(el)));
  const option = { fromMission: id, fromTask: fields.fromTask, option: fields.option };
  const selected = store.comparisons.filmPair(project, pair.id).candidate;
  const forged = randomUUID();
  assert.throws(() => store.postBrief(project, { id: forged, brief: fields.brief },
    { revisionId: pair.candidate_id, source: 'web' },
    { ...selected, key: 's1-s3', trigger: 'button' }, { comparisonOption: option }), /exact choice/);
  assert.ok(!store.filmOutcomeNotes(project, pair.candidate_id).some(post => post.id === forged));
  await pick.getByRole('button', { name: 'Save direction' }).tap();
  const continueLink = pick.getByRole('link', { name: /Continue with this edit/ });
  const destination = '/studio/projects/' + project + '/revisions/' + pair.candidate_id + '/outcomes?note=' + fields.requestId;
  assert.equal(await continueLink.getAttribute('href'), destination);
  assert.equal((await send(path + '/direction', fields)).headers.get('location'), destination);
  assert.equal((await send(path + '/direction', { ...fields, option: '1' })).status, 409);
  assert.deepEqual(store.canvasNote(project, fields.requestId).filmOutcome, selected);
  await screen.goto(origin + destination);
  assert.ok((await screen.locator('.outcome-review').innerText()).includes(fields.brief));
  await screen.goto(origin + path);
  const returnLink = screen.locator('#revision-discussion').getByRole('link', { name: 'Resume on Canvas' });
  assert.equal(await returnLink.getAttribute('href'), resume);
  return { id, noteId: fields.requestId };
}

async function tryChoiceHold({ screen, store, project, revision, origin, send, note, direction, observation }) {
  const original = store.revisionWebBuild(project, revision).build;
  const draft = store.playableFilms.draft(project);
  const review = new URL(screen.url());
  const submit = fields => send(review.pathname + review.search, fields);
  await screen.locator('.try-hold summary').tap();
  const seconds = screen.getByLabel('Hold in seconds');
  assert.equal(await seconds.inputValue(), '3');
  const trial = await seconds.evaluate(el => Object.fromEntries(new FormData(el.form)));
  assert.equal((await submit({ ...trial, seconds: '31' })).status, 400);
  assert.equal((await submit({ ...trial, seconds: '2.5' })).status, 400);
  assert.equal((await submit({ ...trial, noteId: randomUUID() })).status, 409);
  assert.equal((await submit({ ...trial, route: 's1-s3' })).status, 409);
  assert.equal((await submit({ ...trial, manifest: '0'.repeat(64) })).status, 409);
  assert.equal((await submit({ ...trial, next: 's2' })).status, 409);
  assert.equal(store.comparisons.forFilmNote(project, note.brief_id).length, 0);
  await screen.getByRole('button', { name: 'Compare timing' }).tap();
  await screen.waitForURL('**/comparisons/*');
  const url = new URL(screen.url());
  const [pair] = store.comparisons.forFilmNote(project, note.brief_id);
  assert.equal(url.pathname, '/studio/projects/' + project + '/comparisons/' + pair.id);
  assert.equal(pair.baseline_id, revision);
  assert.equal(pair.verdict, null);
  const copy = store.revisionWebBuild(project, pair.candidate_id).build;
  const unchanged = build => build.files.filter(file => file.path !== 'index.html');
  assert.deepEqual(unchanged(copy), unchanged(original));
  assert.notEqual(webBuildFingerprint(copy), webBuildFingerprint(original));
  assert.equal((await submit(trial)).headers.get('location'), url.pathname);
  assert.equal(store.latestRevision(project).id, pair.candidate_id);
  assert.deepEqual(store.playableFilms.draft(project), draft);
  assert.deepEqual(store.revisionWebBuild(project, revision).build, original);
  assert.equal(await screen.locator('iframe.web-player').count(), 1);
  const compare = screen.getByRole('region', { name: 'Compare choice timing' });
  assert.ok((await compare.innerText()).includes(direction));
  assert.ok(!(await compare.innerText()).includes(observation));
  assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const film = compare.frameLocator('iframe');
  const readFilm = () => film.locator('#film').evaluate(el => JSON.parse(el.textContent));
  const graph = await readFilm();
  const opening = graph.scenes.find(item => item.id === graph.opening);
  assert.deepEqual(opening.timing, { mode: 'during', seconds: 5, next: 's3' });
  await film.locator('#start-film').tap();
  await film.locator('#screen[data-scene=s3]').waitFor({ timeout: 12000 });
  const chooseCopy = compare.getByRole('button', { name: /Copy · hold 3s/ });
  // The movie scrolls to its ending inside the iframe. Bring the comparison
  // controls back above it before dispatching a real touch in the parent.
  await chooseCopy.scrollIntoViewIfNeeded();
  await chooseCopy.tap();
  await screen.locator('iframe[title^="Copy"]').waitFor();
  assert.ok(await chooseCopy.evaluate(el => getComputedStyle(el).color !== getComputedStyle(el).backgroundColor));
  Object.assign(opening.timing, { mode: 'after', seconds: 3 });
  assert.deepEqual(await readFilm(), graph);
  await film.locator('#start-film').tap();
  await film.locator('#choice-timer').waitFor();
  assert.ok(await film.locator('video').evaluate(el => el.ended));
  await film.getByRole('button', { name: 'Stay outside', exact: true }).tap();
  await film.locator('#screen[data-scene=s3]').waitFor();
  await film.getByRole('heading', { name: 'The end' }).waitFor();
  const originalButton = compare.getByRole('button', { name: /Original ·/ });
  await originalButton.scrollIntoViewIfNeeded();
  await originalButton.tap();
  await screen.locator('iframe[title^="Original"]').waitFor();
  assert.equal((await readFilm()).scenes[0].timing.mode, 'during');
  await compare.getByRole('link', { name: 'Invite a viewer to the copy →' }).tap();
  await screen.waitForURL(origin + '/studio/projects/' + project + '/revisions/' + pair.candidate_id + '/first-choice?comparison=' + pair.id);
  await screen.getByRole('button', { name: 'Create single-use link' }).tap();
  const invite = await screen.locator('[data-link]').inputValue();
  return { pair, invite, copy };
}

async function inviteFirstChoice({ screen, browser, store, project, revision, origin, brief, send, packets, worker, runner }) {
  const path = '/studio/projects/' + project + '/revisions/' + revision;
  const desk = path + '/first-choice';
  const link = name => screen.getByRole('link', { name, exact: true });
  const viewer = await browser.newPage({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  viewer.setDefaultTimeout(10000);
  const errors = [];
  viewer.on('pageerror', err => errors.push(err.message));
  const button = (page, name) => page.getByRole('button', { name, exact: true });
  const answer = (action, token, extra = {}, endpoint = '/first-choice') =>
    fetch(origin + endpoint, { method: 'POST', headers: { Origin: origin }, body: new URLSearchParams({ action, token, ...extra }) });
  const fits = async page => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const observation = 'I was reading the second option when the train pulled away.';
  const direction = 'Give the audience an extra beat to read. Keep the departure if they wait.';
  const reports = () => store.choiceResponses.list(project, revision);
  // Settle the host scroll before the touch crosses out of the embedded player.
  await link('First viewer').scrollIntoViewIfNeeded();
  await link('First viewer').tap();
  await screen.waitForURL(origin + desk);
  await button(screen, 'Create single-use link').tap();
  const url = await screen.locator('[data-link]').inputValue();
  const token = url.split('#')[1];
  assert.equal((await answer('start', token, {}, '/first-play')).status, 410);
  assert.equal((await answer('start', token, {}, '/first-screening')).status, 410);
  await viewer.goto(url);
  assert.equal(viewer.url(), origin + '/first-choice');
  const claimed = viewer.waitForResponse(r => r.url() === origin + '/first-choice' && r.request().method() === 'POST');
  await button(viewer, 'Start screening').tap();
  const start = await (await claimed).json();
  for (const secret of [project, revision, brief, 'manifest', 'sha256', token, 'crew']) {
    assert.ok(!JSON.stringify(start).includes(secret));
  }
  assert.equal((await answer('start', token)).status, 410);
  assert.equal((await answer('send', start.token, { route: 's1-s2-wait', reaction: 'clear', observation })).status, 409);
  const player = viewer.frameLocator('iframe.web-player');
  await player.locator('#start-film').tap();
  await player.locator('#screen[data-scene="s3"]').waitFor();
  await player.getByRole('heading', { name: 'The end' }).waitFor();
  await button(viewer, 'Finish viewing').tap();
  assert.equal(await viewer.locator('[name=route]').count(), 2);
  assert.ok(await viewer.locator('[name=route][value=""]').isChecked());
  await viewer.getByLabel('I guessed').check();
  await viewer.getByLabel('What happened next?').fill(observation);
  await viewer.getByLabel(/I waited/).check();
  await fits(viewer);
  assert.equal(reports().length, 0);
  await button(viewer, 'Share response').tap();
  await viewer.getByText('Response shared. Thanks for watching!').waitFor();
  assert.equal((await answer('send', start.token, { reaction: 'clear', observation })).status, 410);
  assert.equal((await fetch(origin + start.src)).status, 404);
  assert.deepEqual(errors, []);
  assert.equal(reports().length, 1);
  const [reply] = reports();
  assert.equal(reply.outcome.trigger, 'wait');
  assert.equal(reply.observation, observation);
  const guestPath = '/studio/projects/' + project + '?guest=choice.' + reply.id;
  const routeReview = await (await send(guestPath)).text();
  assert.ok(routeReview.includes('Watch without touching a control.'));
  assert.ok(routeReview.includes(path + '/outcomes?response=' + reply.id));
  assert.equal(store.filmOutcomeNotes(project, revision).length, 0);
  await screen.reload();
  await link('Review this choice →').tap();
  await screen.waitForURL(origin + path + '/outcomes?response=' + reply.id);
  await fits(screen);
  assert.ok((await screen.locator('.viewer-reaction').innerText()).includes(observation));
  const input = screen.locator('[name=observation]');
  assert.equal(await input.inputValue(), '');
  await input.fill(direction);
  const form = await input.evaluate(el => Object.fromEntries(new FormData(el.form)));
  const review = path + '/outcomes?response=' + reply.id;
  assert.equal((await send(review + '&route=s1-s3')).status, 409);
  assert.equal((await send(review, { ...form, route: 's1-s3' })).status, 409);
  assert.equal(store.filmOutcomeNotes(project, revision).length, 0);
  await button(screen, 'Save my direction').tap();
  await screen.waitForURL(origin + path + '/outcomes?note=' + form.requestId);
  assert.equal((await send(review, form)).status, 303);
  assert.equal((await send(review, { ...form, requestId: randomUUID() })).status, 409);
  assert.equal(store.filmOutcomeNotes(project, revision).length, 1);
  assert.ok((await (await send(guestPath)).text()).includes(path + '/outcomes?note=' + form.requestId));
  const saved = store.canvasNote(project, form.requestId);
  assert.deepEqual(saved.filmOutcome, reply.outcome);
  assert.ok(saved.body.includes(direction) && !saved.body.includes(observation));
  await screen.getByLabel(/Choice and timing/).check();
  await button(screen, 'Draft review mission').tap();
  await screen.waitForURL('**/missions/*');
  const mission = new URL(screen.url()).pathname;
  const details = () => store.missions.details(project, mission.split('/').at(-1));
  assert.equal(details().state, 'draft');
  assert.deepEqual(details().tasks.map(t => t.specialist),
    ['Cinematics & Editorial Lead', 'Gameplay Designer', 'Playability Specialist', 'Main Studio Agent']);
  const prior = packets.length;
  await Promise.all([screen.waitForNavigation(), screen.locator('form[action$="/authorize"] button').tap()]);
  for (let i = 0; i < 8; i++) { await worker.tick(); await runner.stop(); }
  assert.ok(details().complete, JSON.stringify(details().tasks.map(task => [task.run_state, task.last_error, task.answer])));
  assert.equal(packets.length, prior + 4);
  for (const task of packets.slice(prior)) {
    assert.equal(task.canvasReference.filmOutcome.trigger, 'wait');
    assert.equal(task.canvasReference.filmOutcome.noteId, form.requestId);
    assert.equal(task.canvasReference.filmOutcome.action, 'Stay outside');
    for (const secret of [observation, brief, reply.id, start.token, token]) assert.ok(!JSON.stringify(task).includes(secret));
  }
  assert.ok(JSON.stringify(packets.at(-1)).includes(direction));
  await screen.goto(origin + desk);
  await link('Reopen your direction →').tap();
  await screen.waitForURL(origin + path + '/outcomes?note=' + form.requestId);
  assert.equal(await link('Review both proposals →').getAttribute('href'), mission);
  const response = screen.getByRole('region', { name: 'Team response' });
  assert.ok((await response.innerText()).includes('Hold the last frame'));
  await response.getByText('Specialist replies').tap();
  assert.match(await response.innerText(), /Gameplay Designer[\s\S]*Playability Specialist/);
  await fits(screen);
  const [reportsAfterSave] = reports();
  const { pair, invite, copy } = await tryChoiceHold({ screen, store, project, revision, origin, send, note: saved, direction, observation });
  await viewer.goto(invite);
  await button(viewer, 'Start screening').tap();
  await player.locator('#start-film').tap();
  await player.locator('#screen[data-scene=s3]').waitFor({ timeout: 12000 });
  await button(viewer, 'Finish viewing').tap();
  await viewer.getByLabel('I knew what to do').check();
  await viewer.getByLabel('What happened next?').fill('I could read both signs before the train left.');
  await viewer.getByLabel(/I waited/).check();
  await button(viewer, 'Share response').tap();
  await viewer.getByText('Response shared. Thanks for watching!').waitFor();
  const [later] = store.choiceResponses.list(project, pair.candidate_id);
  assert.equal(later.outcome.seconds, 3);
  assert.equal(later.outcome.trigger, 'wait');
  assert.equal(later.outcome.sha256, reply.outcome.sha256);
  assert.deepEqual(store.comparisons.filmPair(project, pair.id).candidate, later.outcome);
  assert.deepEqual(reports(), [reportsAfterSave]);
  assert.equal(store.choiceResponses.latestReaction(project, revision, reply.outcome), reply.reaction);
  assert.equal(store.choiceResponses.latestReaction(project, pair.candidate_id, reply.outcome), undefined);
  await screen.reload();
  await link('← Return to comparison').tap();
  await screen.locator('.hold-responses').getByText('Copy · I knew what to do (latest)').waitFor();
  assert.match(await screen.locator('.hold-responses').innerText(), /Original · I guessed/);
  assert.ok(!(await screen.locator('.hold-comparison').innerText()).includes(later.observation));
  assert.equal(await screen.locator('.preferred-export').count(), 0);
  const practice = screen.locator('[data-pair-practice]');
  await practice.locator('summary').tap();
  await practice.locator('[data-pass-note=baseline]').fill('Scratch note for the long wait.');
  const preview = screen.frameLocator('[data-hold-screen] iframe');
  await preview.locator('#start-film').tap();
  const paused = await preview.locator('video').evaluate(el => { el.pause(); return el.currentTime; });
  await screen.locator('#comparison-verdict [name=verdict]').selectOption({ label: 'Prefer copy' });
  await screen.getByLabel('What did you observe?').fill('The hold gave me time to read without losing the departure.');
  await button(screen, 'Record verdict').tap();
  await screen.locator('[data-recorded]').getByText('Prefer copy').waitFor();
  assert.equal(store.comparisons.get(project, pair.id).verdict, 'candidate');
  assert.equal(await practice.locator('[data-pass-note=baseline]').inputValue(), 'Scratch note for the long wait.');
  assert.ok(await preview.locator('#start-film').isHidden());
  assert.equal(await preview.locator('video').evaluate(el => el.paused && el.currentTime), paused);
  const secrets = [brief, direction, observation, later.observation, 'Scratch note for the long wait.',
    'The hold gave me time to read without losing the departure.', token, invite.split('#')[1], reply.id, later.id];
  await checkPreferredDownload(screen, store.comparisonVariant(project, pair.candidate_id), secrets);
  await checkPreferredRehearsal(screen, send, project, pair.candidate_id, secrets);
  const discussion = await learnFromChoice({ screen, origin, project, store, pair, send, worker, runner, packets, secrets });
  await fits(screen);
  // An explicit button can reach the same footage. Its path must remain distinct.
  await screen.goto(origin + desk);
  await button(screen, 'Create single-use link').tap();
  await viewer.goto(await screen.locator('[data-link]').inputValue());
  await button(viewer, 'Start screening').tap();
  await player.locator('#start-film').tap();
  await player.getByRole('button', { name: 'Stay outside', exact: true }).tap();
  await player.getByRole('heading', { name: 'The end' }).waitFor();
  await button(viewer, 'Finish viewing').tap();
  await viewer.getByLabel('I knew what to do').check();
  await viewer.getByLabel('What happened next?').fill('The rumble faded when I stayed.');
  await viewer.getByLabel(/I chose “Stay outside”/).check();
  await button(viewer, 'Share response').tap();
  await viewer.getByText('Response shared. Thanks for watching!').waitFor();
  const [chosen] = reports();
  assert.equal(chosen.outcome.trigger, 'button');
  assert.equal(chosen.outcome.sha256, reply.outcome.sha256);
  assert.equal(chosen.brief_id, null);
  assert.deepEqual(errors, []);
  await viewer.close();
  return async (restored, builds) => {
    assert.deepEqual(restored.choiceResponses.list(project, pair.candidate_id), [later]);
    const [comparison] = restored.comparisons.forFilmNote(project, form.requestId);
    assert.equal(comparison.id, pair.id);
    assert.equal(comparison.verdict, 'candidate');
    assert.equal(restored.missions.comparisonConversation(project, pair.id, pair.candidate_id, discussion.id).reply.id, discussion.id);
    assert.deepEqual(restored.canvasNote(project, discussion.noteId).filmOutcome, later.outcome);
    assert.equal(restored.choiceResponses.latestReaction(project, revision, reply.outcome), 'guessed');
    const rebuilt = restored.revisionWebBuild(project, pair.candidate_id).build;
    assert.deepEqual(rebuilt, copy);
    await builds.verify(rebuilt);
    assert.deepEqual(restored.choiceResponses.forNote(project, revision, form.requestId), reportsAfterSave);
    assert.deepEqual(restored.choiceResponses.read(project, revision, chosen.id), chosen);
    assert.equal(restored.missions.filmDiscussions(project, form.requestId, true)[0].replies.at(-1).proposals.recommendation, 1);
    assert.deepEqual(restored.canvasNote(project, form.requestId).filmOutcome, reply.outcome);
  };
}

test('one idea leads to a creator choice, a crew rehearsal and a private playable revision', {
  skip: !renderEnabled || !process.env.GAMEBRAIN_TEST_CHROMIUM, timeout: 240_000
}, async t => {
  const packets = [], recovery = {}, errors = [];
  const transport = process.env.GAMEBRAIN_TEST_PLAN_STAGE_TRANSPORT === '1';
  const fixture = { provider: 'ollama', model: 'mock', async installedDigest() { return 'a'.repeat(64); },
    async complete(request) {
      if (request.format?.properties?.shot3) return stageTeamReply(request, true);
      const packet = JSON.parse(request.messages[1].content);
      const discussing = packet.canvasReference?.source?.includes('Playable film comparison');
      let content = discussing ? packet.delegatedTask?.previous
        ? 'Choose just before departure, then wait. Do both runs reach the expected ending?'
        : 'A held frame can give you time to read, but listen for a break in the rhythm.'
        : packet.delegatedTask?.previous ? 'Check whether both options are readable before the train departs.'
        : 'Hold the final frame for a beat, then let the train leave.';
      if (packet.crew) content = JSON.stringify(Object.fromEntries(packet.crew.map(({ id }) => [id, 'Check the wait as ' + id])));
      if (packet.assignments) content = JSON.stringify({ recommendation: 1,
        rationale: discussing ? 'Read both options aloud and listen for a pause after you finish.' : 'Give readers a beat before departure.',
        options: [discussing ? 'editor' : 'gameplay-designer', 'playability-specialist'].map((id, i) => ({
          title: discussing ? (i ? 'Wait for departure' : 'Read at a natural pace') : i ? 'Shorten the labels' : 'Hold the last frame',
          goal: 'Keep the option to wait for the train to leave.', tradeoff: i ? 'Less detail.' : 'Slower opening.',
          tasks: [{ assignment: packet.assignments.find(a => a.roleId === id).number, action: 'plan',
            instructions: 'Check that waiting still leads to the departure without a tap.' }]
        })) });
      return { complete: true, message: { role: 'assistant', content } };
    } };
  const { store, screen, origin, worker, runner, send, browser } =
    await crewStudio(t, { delegate: true, fixture, packets, recovery, transport });
  screen.on('pageerror', error => errors.push(error.message));
  const brief = 'The last train arrives empty and my voice is calling from inside.';
  const fits = async () => assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const link = name => screen.getByRole('link', { name, exact: true });
  for (const [direction, label] of [['game', 'Try a first build'], ['film', 'Plan shots'], ['interactive', 'Create a choice']]) {
    await screen.goto(origin + '/studio');
    await screen.locator('#idea-brief').fill(brief);
    await screen.getByRole('button', { name: 'Explore this idea' }).tap();
    await screen.locator('[name=direction][value=' + direction + ']').check();
    await screen.locator('[name=title]').first().fill('Inside the last train');
    await screen.getByRole('button', { name: 'Set project direction' }).tap();
    await link(label).waitFor();
    await Promise.all([screen.waitForNavigation(), link(label).tap()]);
    assert.ok((await screen.locator('body').innerText()).includes(brief));
    await fits();
  }
  const film = new URL(screen.url()).pathname;
  const project = film.split('/')[3];
  const fields = { opening: 'The midnight train', action1: 'Follow the voice', action2: 'Stay outside',
    outcome1: 'I meet myself', outcome2: 'The voice fades' };
  for (const [key, value] of Object.entries(fields)) await screen.locator('[name=' + key + ']').fill(value);
  await screen.getByRole('button', { name: 'Save and rehearse' }).tap();
  await screen.locator('[data-select="0"][aria-current]').waitFor();
  const path = new URL(screen.url()).pathname;
  const id = path.split('/').at(-1);
  assert.equal(path, film + '/stage/' + id);
  assert.equal(store.ideaPlans(project)[0].id, id);
  assert.equal(store.missions.scope(project), undefined);
  assert.equal(store.missions.list(project).length, 0);
  await fits();
  assert.equal(await screen.locator('[name=scene0]').inputValue(), 'rail');
  await screen.locator('[name=seconds0]').selectOption('2');
  const play = () => screen.locator('[data-play]').tap();
  await play();
  await screen.locator('[data-choice="1"]').tap();
  await screen.locator('.fork-monitor[data-scene="1"]').waitFor();
  await play();
  await screen.locator('.fork-monitor[data-scene="2"]').waitFor();
  assert.equal(store.content.renders(project).length, 0);

  const approve = async count => {
    await screen.waitForURL('**/missions/*');
    const missionId = new URL(screen.url()).pathname.split('/').at(-1);
    const details = () => store.missions.details(project, missionId);
    assert.equal(details().state, 'draft');
    assert.equal(details().tasks.length, count);
    await Promise.all([screen.waitForNavigation(), screen.locator('form[action$="/authorize"] button').tap()]);
    for (let i = 0; i < count * 2; i++) { await worker.tick(); await runner.stop(); }
    const done = details();
    assert.ok(done.complete, JSON.stringify(done.tasks.map(task => [task.run_state, task.last_error])));
    await screen.reload();
    await link('Return to rehearsal').tap();
    await screen.locator('[data-select="0"][aria-current]').waitFor();
    return done;
  };
  const allow = screen.getByRole('button', { name: 'Allow planning and draft crew rehearsal' });
  const original = await allow.evaluate(button => Object.fromEntries(new FormData(button.form, button)));
  assert.throws(() => store.missions.draftPlanStage(project, id, original, () => {
    throw new Error('Crew unavailable');
  }, undefined, process.cwd()), /Crew unavailable/);
  assert.equal(store.missions.scope(project), undefined);
  assert.equal(store.missions.list(project).length, 0);
  await allow.tap();
  const crew = await approve(2);
  assert.deepEqual(crew.tasks.map(task => task.specialist), ['Storyboard Artist', 'Editor']);
  if (transport) assert.equal(crew.tasks[1].model_provider, 'OpenBot transport / Ollama');
  assert.ok(JSON.stringify(packets.at(-1).priorHandoff).includes('shot1'));
  assert.ok(JSON.stringify(packets[0]).includes(fields.action1));
  assert.deepEqual(store.missions.scope(project).actions, ['plan']);
  assert.equal((await send(path, original)).status, 409);
  const study = store.missions.planStage(project, id);
  assert.equal(study.shots.length, 3);
  assert.equal(await screen.locator('[data-lesson]').textContent(), 'Editor · ' + study.team.editor);
  const checkCue = async () => {
    const cue = await screen.locator('[data-lesson]').boundingBox();
    const action = await screen.locator('[data-play]').boundingBox();
    assert.ok(cue.y >= 0 && cue.y + cue.height <= action.y && action.y + action.height <= 812);
  };
  await checkCue();
  await screen.setViewportSize({ width: 1280, height: 812 });
  await checkCue();
  await screen.setViewportSize({ width: 375, height: 812 });
  await screen.locator('.production-access button[name=allow]').tap();
  await screen.waitForURL(origin + path + '?mission=' + study.id);
  await screen.locator('button[value=scenes]').tap();
  await approve(3);
  await link('Review in playable film editor').tap();
  await screen.locator('[name=revision]').fill('Last train rehearsal');
  assert.ok(!store.playableFilms.draft(project));
  await screen.getByRole('button', { name: 'Create private revision' }).tap();
  await screen.waitForURL('**/play');
  const revision = store.latestRevision(project).id;
  await screen.locator('[data-capture]').waitFor();
  const frame = screen.frameLocator('iframe.web-player');
  const player = await frame.locator('html').evaluate(element => element.outerHTML);
  assert.ok(player.includes(fields.action2) && !player.includes(brief) && !player.includes(id) && !player.includes(study.team.editor));
  await frame.locator('#start-film').tap();
  await frame.getByRole('button', { name: fields.action1, exact: true }).tap();
  await frame.locator('#screen[data-scene=s2]').waitFor();
  await screen.locator('[data-note]').waitFor();
  assert.equal(await link('Your rehearsal').getAttribute('href'), path);
  await link('Idea and team').tap();
  assert.equal(await link('Try the paths').getAttribute('href'), '/studio/projects/' + project + '/revisions/' + revision + '/play');
  await fits();
  await link('Try the paths').tap();
  const verifyViewer = await inviteFirstChoice({ screen, browser, store, project, revision, origin, brief, send, packets, worker, runner });
  assert.deepEqual(errors, []);
  assert.equal(store.catalog().length, 0);
  recovery.verify = async (restored, builds) => {
    await verifyViewer(restored, builds);
    assert.equal(restored.studioIdea(project).body, brief);
    assert.equal(restored.ideaPlans(project)[0].film.versions[0].id, revision);
    assert.equal(restored.playableFilms.origin(project, revision).id, id);
    assert.deepEqual(restored.missions.planStage(project, id, study.id).shots, study.shots);
    const { build } = restored.revisionWebBuild(project, revision);
    assert.ok(!JSON.stringify(build).includes(brief) && !JSON.stringify(build).includes(id));
    await builds.verify(build);
  };
});

function openingFixture(packets) {
  return {
    provider:'ollama', model:'private-opening', async installedDigest(){return 'a'.repeat(64);},
    async complete({messages,format}) {
      const input = JSON.parse(messages[1].content);
      const [what,check]=format.required;
      if(input.handoffs){
        const {borrowedHour}=await import('../src/story-lab/borrowed-hour.mjs');
        const lines={...borrowedHour,reason:'Hold on the empty berth.',check:'Which boat is lost?'};
        const content=JSON.stringify(Object.fromEntries(format.required.map(k=>[k,lines[k]])));
        return {complete:true,message:{role:'assistant',content}};
      }
      const pairs={
        firstPersonThought:{firstPersonThought:'I counted the schoolchildren twice.',sensoryLine:'My fingers stopped a tooth short.',questionForReader:'What might this cost?'},
        inspectControl:{inspectControl:'Point at the glass to see the children.',compareControl:'Hold to see both boats.',essentialInformation:'Who can see them?'},
        closeDetail:{closeDetail:'Hold on the crown.',wideShot:'Show both boats together.',cutOn:'Use the last chime.'}
      };
      const content = JSON.stringify(input.assignments ? {
        recommendation:2, rationale:'The Game Systems Lead and Creative Director put the price before the turn.',
        pageFirst:{audienceRisk:'The long view may lose urgency.',observerTest:'Ask what the two boats share.'},
        playFirst:{audienceRisk:'The cut risks hiding the cost.',observerTest:'Ask who else might vanish.'}
      } : input.sourceLines ? {sourceNumber:input.sourceLines.find(r=>r.text.includes('school boat vanishes')).number,
        continuityCheck:'Who else will have to pay?'} : pairs[what] ?? {[what]:'Check the second boat before turning the key. <img src="//example.invalid"> '+packets.length,
        [check]:'Ask when the second boat first became visible.'});
      return {complete:true,message:{role:'assistant',content}};
    }
  };
}

test('the native specialist picker saves only the selected role without scripts or a model call',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const packets=[];
  const {store,origin,screen,browser}=await crewStudio(t,{fixture:openingFixture(packets),packets});
  const page=await browser.newPage({javaScriptEnabled:false,viewport:{width:320,height:700}});
  await page.context().addCookies(await screen.context().cookies());
  page.setDefaultTimeout(7000);
  await page.goto(origin+'/studio');
  const role=page.locator('select[name=guest]');
  assert.equal(await page.locator('[data-search-guest]').isVisible(),false);
  await role.selectOption('npc-writer');
  await page.locator('#idea-brief').fill('A game where a harbor master can hear the ferry talk.');
  await page.locator('#studio-pitch .action').click();
  await page.waitForURL('**/projects/*/idea');
  const p=new URL(page.url()).pathname.split('/')[3];
  assert.equal(store.studioIdea(p).guest_id,'npc-writer');
  await page.locator('.guest-choice summary').click();
  await role.selectOption('dialogue-specialist');
  await page.locator('[data-guest-form] button').click();
  await page.locator('.guest-choice summary').filter({hasText:'Dialogue Specialist'}).waitFor();
  assert.equal(store.studioIdea(p).guest_id,'dialogue-specialist');
  assert.equal(store.missions.scope(p),undefined);
  assert.equal(store.missions.list(p).length,0);
  assert.deepEqual(packets,[]);
});

test('choose a specialist from Studio and change the first invitation with project drafts still on the phone',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:90000},async t=>{
  const packets=[];
  const {store,origin,screen}=await crewStudio(t,{fixture:openingFixture(packets),packets});
  const errors=[],posts=[];
  const at=s=>screen.locator(s),tap=s=>at(s).tap();
  const small=async()=>assert.equal(await screen.evaluate(()=>document.documentElement.scrollWidth),320);
  screen.on('pageerror',e=>errors.push(e.message));
  screen.on('request',r=>{
    if(!r.url().startsWith(origin+'/'))errors.push('Outside request');
    if(r.method()==='POST')posts.push(Object.fromEntries(new URLSearchParams(r.postData())));
  });
  await screen.setViewportSize({width:320,height:740});
  await screen.goto(origin+'/studio');
  const line='A book, film and game. A clock can bring one boat home and lose another.';
  const brief=at('#idea-brief'),guest=at('select[name=guest]'),filter=at('[data-search-guest]');
  await brief.fill(line);
  await tap('.studio-heading a[href="#organization"]');
  await filter.fill('dialogue');
  await guest.selectOption('dialogue-specialist');
  await filter.fill('xyz-nothing-1234');
  assert.match(await at('[data-match-guest]').innerText(),/No matches.*kept/);
  assert.equal(await guest.inputValue(),'dialogue-specialist');
  await small();
  await tap('#organization .back');
  assert.match(await at('[data-guest-note]').innerText(),/Dialogue Specialist/);
  await tap('[data-guest-note] button');
  assert.equal(await guest.inputValue(),'');
  assert.equal(await brief.inputValue(),line);
  assert.ok(await brief.evaluate(el=>el===document.activeElement));
  await tap('.studio-heading a[href="#organization"]');
  await filter.fill('NPC');
  await guest.selectOption('npc-writer');
  await tap('#organization .back');
  assert.deepEqual(posts,[]);
  await tap('#studio-pitch .action');
  await screen.waitForURL('**/projects/*/idea');
  const p=new URL(screen.url()).pathname.split('/')[3];
  assert.equal(store.studioIdea(p).guest_id,'npc-writer');
  assert.equal(store.studioIdea(p).body,line);
  assert.equal(posts.length,1);
  assert.deepEqual(Object.keys(posts[0]).sort(),['brief','guest','requestId']);
  assert.match(await at('.guest-choice summary').innerText(),/NPC Writer/i);
  await at('[name=rule]').fill('My private rule');
  await at('[name=title]').fill('My credits');
  await tap('[data-invite] > summary');
  await at('[name=emphasis]').fill('Carry this one line');
  await tap('.guest-choice summary');
  await filter.fill('dialogue');
  await guest.selectOption('dialogue-specialist');
  await small();
  await tap('[data-invite] form button.action');
  await at('[data-guest-error]').filter({hasText:'Update the invitation first'}).waitFor();
  assert.equal(posts.length,1);
  await tap('[data-guest-form] button');
  await at('.guest-choice summary').filter({hasText:'Dialogue Specialist'}).waitFor();
  assert.equal(posts.length,2);
  assert.deepEqual(Object.keys(posts[1]).sort(),['guest','intent','requestId']);
  assert.equal(await at('[name=title]').inputValue(),'My credits');
  assert.equal(await at('[name=rule]').inputValue(),'My private rule');
  assert.equal(await at('[name=emphasis]').inputValue(),'Carry this one line');
  assert.equal(store.studioIdea(p).guest_id,'dialogue-specialist');
  assert.equal(store.missions.list(p).length,0);
  await tap('[data-invite] form button.action');
  await at('[data-meeting] [data-control] button').first().waitFor();
  const draft=store.missions.details(p,store.studioIdea(p).intro_mission);
  assert.equal(draft.state,'draft');
  assert.equal(draft.tasks.length,8);
  assert.equal(draft.tasks[6].specialist,'Dialogue Specialist');
  assert.ok(draft.goal.includes('Carry this one line'));
  assert.doesNotMatch(draft.goal,/My private rule|My credits/);
  assert.equal(posts.length,3);
  assert.equal(packets.length,0);
  await small();
  assert.deepEqual(errors,[]);
});

test('one invited specialist advises the six leads and the creator keeps control of the opening', {timeout:300_000}, async t=>{
  const model=process.env.GAMEBRAIN_TEST_GUEST_OPENBOT;
  const recovery={},packets=[];
  const {store,runner,worker,send,post,origin,screen}=await crewStudio(t,{
    model,fixture:openingFixture(packets),packets,delegate:true,storyMeeting:true,recovery
  });
  const requestId=randomUUID(),guest='dialogue-specialist';
  const brief='A book, film and game. Mara can wind the clock to bring her father home. If she does, the school boat vanishes. Nobody on the pier can hear him call.';
  const start='/studio/idea/explore';
  assert.equal((await send(start,{requestId,brief,guest:'project-lead'})).status,400);
  assert.equal(store.projects().length,0);
  const room=await post(start,{requestId,brief,guest:'npc-writer'});
  const p=room.split('/')[3],idea=()=>store.studioIdea(p);
  assert.equal(await post(start,{requestId,brief,guest:'npc-writer'}),room);
  assert.equal((await send(start,{requestId,brief,guest})).status,409);
  const initial=idea().intro_id;
  const invite=(token,role)=>({intent:'team',requestId:token,scopeId:'',mode:'mission',guestId:role,emphasis:'Let the audience hear the cost.'});
  assert.equal((await send(room,{intent:'guest',requestId:initial,guest:'missing'})).status,400);
  await post(room,{intent:'guest',requestId:initial,guest});
  assert.notEqual(idea().intro_id,initial);
  assert.equal((await send(room,invite(initial,'npc-writer'))).status,409);
  assert.equal((await send(room,{intent:'guest',requestId:initial,guest:''})).status,409);
  assert.equal((await send(room,invite(idea().intro_id,'npc-writer'))).status,409);
  assert.equal(store.missions.scope(p),undefined);
  assert.deepEqual(store.missions.list(p),[]);
  assert.equal(idea().body,brief);
  const token=idea().intro_id;
  const fields=invite(token,guest);
  await post(room,fields);
  await post(room,fields);
  assert.equal((await send(room,{intent:'guest',requestId:token,guest:''})).status,409);
  const id=idea().intro_mission;
  const read=()=>store.missions.details(p,id);
  const draft=read();
  assert.equal(draft.state,'draft');
  assert.equal(draft.tasks.length,8);
  assert.equal(draft.tasks[6].specialist,'Dialogue Specialist');
  assert.match(draft.tasks[6].instructions,/craft/);
  assert.equal(packets.length,0);
  await post(room,{intent:'approve',missionId:id,reviewed:draft.reviewKey});
  for(let i=0;i<18&&!read().complete;i++){
    await worker.tick();
    await runner.stop();
  }
  const {tasks,complete}=read();
  assert.ok(complete,JSON.stringify(tasks.map(t=>[t.specialist,t.run_state,t.last_error])));
  assert.equal(packets.length,8);
  if(model)for(const task of tasks)assert.equal(task.model_provider,'OpenBot transport / Ollama');
  assert.ok(packets.slice(0,7).every(packet=>packet.sourcePost.text===brief));
  assert.equal(packets.at(-1).canvasReply.replies[6].text,tasks[6].answer);
  assert.equal(packets.at(-1).canvasReply.replies[6].author,'Dialogue Specialist');
  const plan=JSON.parse(tasks.at(-1).lead_proposal);
  assert.equal(plan.options.length,2);
  assert.ok(brief.includes(plan.storyAnchor));
  for(const {storyDraft} of plan.options)for(const [i,k] of ['book','game','film'].entries())
    assert.ok(tasks[i].answer.includes(storyDraft[k]));
  const copy=await send(room+'/discussion/'+id);
  assert.equal(copy.status,200);
  assert.match(await copy.text(),/Dialogue Specialist/);
  if(screen){
    await screen.goto(origin+room);
    assert.equal(await screen.locator('[data-guest-form]').count(),0);
    assert.equal(await screen.locator('[data-voice="Dialogue Specialist"]').textContent(),tasks[6].answer);
  }
  recovery.verify=restored=>{
    assert.equal(restored.studioIdea(p).guest_id,guest);
    assert.equal(restored.missions.details(p,id).tasks[6].answer,tasks[6].answer);
  };
});

test('a creator can try both film shots from the first meeting without choosing a release', async t=>{
  const packets=[];
  const {store,runner,worker,post,send,origin,screen}=await crewStudio(t,{
    packets,fixture:openingFixture(packets),delegate:true,storyMeeting:true
  });
  const hidden='Offscreen in chapter nine.';
  const chapter=await post('/studio/projects/new/manuscript',{id:randomUUID(),work:'A Borrowed Hour',title:'Nine',body:hidden});
  const p=chapter.split('/')[3], pitch='If Mara turns the clock, a school boat vanishes.';
  const room=await post(chapter+'/pitch',{requestId:randomUUID(),formats:'all',brief:pitch});
  const idea=()=>store.studioIdea(p);
  await post(room,{intent:'team',requestId:idea().intro_id,mode:'mission',scopeId:'',emphasis:'Only her father remembers.'});
  const id=idea().intro_mission,mission=()=>store.missions.details(p,id);
  const cut=room+'/cut/'+id+'/0',reverse=room+'/cut/'+id+'/1';
  assert.equal((await send(cut)).status,409);
  await post(room,{intent:'approve',missionId:id,reviewed:mission().reviewKey});
  for(let i=0;i<14&&!mission().complete;i++){
    await worker.tick();
    await runner.stop();
  }
  assert.equal(mission().complete,true,JSON.stringify(mission().tasks.map(t=>[t.run_state,t.last_error])));
  const page=await (await send(room)).text();
  assert.ok(page.includes('href="'+cut+'"')&&page.includes('href="'+reverse+'"'));
  const res=await send(cut);
  assert.equal(res.status,200);
  const text=await res.text();
  assert.ok(text.includes('Hold on the crown.')&&text.includes('Show both boats together.'));
  assert.ok(text.includes('Use the last chime.'));
  for(const value of [hidden,pitch,'Only her father remembers.','Night mail'])assert.ok(!text.includes(value));
  assert.notEqual((await fetch(origin+cut,{redirect:'manual'})).status,200);
  const other=await post('/studio/idea/explore',{requestId:randomUUID(),brief:'A second idea.'});
  assert.equal((await send(other+'/cut/'+id+'/0')).status,404);
  assert.equal((await send(room+'/cut/'+randomUUID()+'/1')).status,404);
  assert.equal((await send(room+'/cut/'+id+'/2')).status,404);
  assert.equal((await send(cut+'?view=film')).status,400);
  assert.equal((await send(cut,{briefId:randomUUID()})).status,409);
  assert.deepEqual(store.storyboards.list(p),[]);
  assert.equal(idea().direction,null);
  assert.equal(packets.length,7);
  await t.test('read both orders, revise the timing and reopen the saved cut on a phone',{skip:!screen},async()=>{
    const errors=[];
    await screen.setViewportSize({width:320,height:780});
    await screen.goto(origin+room);
    const trial=screen.locator('.paper-opening');
    await screen.getByRole('button',{name:'Try both openings'}).tap();
    const film=trial.locator('[data-try-film]');
    for(const i of [0,1]){
      await trial.locator('[data-opening="'+i+'"]').tap();
      await trial.locator('[data-beat=film]').tap();
      assert.equal(await film.getAttribute('href'),i?reverse:cut);
    }
    const tabPromise=screen.waitForEvent('popup');
    await film.tap();
    const tab=await tabPromise;
    tab.setDefaultTimeout(10000);
    tab.on('pageerror',e=>errors.push(e.message));
    const el=selector=>tab.locator(selector);
    const shown=()=>el('[data-follow-shot]').textContent();
    await el('[data-edit]:enabled').waitFor();
    assert.equal(tab.url(),origin+reverse);
    assert.equal(await tab.evaluate(()=>window.opener===null),true);
    assert.equal(await shown(),'Show both boats together.');
    assert.ok(await el('[data-stand-in]').isVisible());
    await tab.getByRole('button',{name:'Open Studio guide'}).tap();
    assert.match(await el('dialog.gb-tutor').innerText(),/Start with the first cut/);
    await tab.keyboard.press('Escape');
    const body=async()=>tab.evaluate(()=>Object.fromEntries(new FormData(document.querySelector('#stage-settings'))));
    const first=await body();
    assert.equal(first.picture1,'Hold on the crown.');
    assert.equal(first.sound0,'silence');
    assert.equal(first.sound1,'silence');
    for(const width of [320,375,1160]){
      await tab.setViewportSize({width,height:780});
      assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await tab.waitForFunction(()=>{
        const b=document.querySelector('.gb-coach').getBoundingClientRect();
        return [...document.querySelectorAll('.stage-controls button,.stage-monitor [data-next] button')].every(node=>{
          const r=node.getBoundingClientRect();
          return r.left>=b.right||b.left>=r.right||r.top>=b.bottom||b.top>=r.bottom;
        });
      });
    }
    await tab.setViewportSize({width:320,height:780});
    await el('[data-jump="1"]').tap();
    assert.equal(await shown(),first.picture1);
    await el('[name=format]').selectOption('portrait');
    await el('[name=seconds0]').selectOption('5');
    await el('[name=sound0]').selectOption('clock');
    const shot='A hand covers the glass. <img src=x>';
    await el('[name=picture0]').fill(shot);
    await el('[data-edit]').tap();
    await el('[data-pause]').tap();
    assert.equal(await shown(),shot);
    assert.equal(await el('.stage-screen canvas').getAttribute('width'),'720');
    assert.equal(await el('[data-follow-shot] img').count(),0);
    assert.equal(await el('[data-seek]').getAttribute('max'),'8');
    await el('[data-original]').tap();
    await el('[data-pause]').tap();
    assert.equal(await shown(),first.picture0);
    assert.equal(await el('.stage-screen canvas').getAttribute('width'),'1280');
    assert.equal(await el('[data-seek]').getAttribute('max'),'6');
    const revised=await body();
    assert.equal(revised.picture0,shot);
    const openThird=async seconds=>{
      const request=tab.context().waitForEvent('request',r=>r.url().endsWith('/short/pair'));
      const opened=tab.waitForEvent('popup');
      await el('[data-extend-cut] button').tap();
      const film=await opened;
      const sent=await request;
      assert.equal(sent.method(),'POST');
      const fields=new URLSearchParams(sent.postData());
      assert.deepEqual([...fields.keys()].sort(),['format','frames1','frames2','intent','name1','name2','notes1','notes2','picture1','picture2','title']);
      assert.equal(fields.get('picture1'),shot);
      assert.equal(fields.get('frames1'),String(seconds*24));
      const lookup=name=>film.locator('[data-short-form] [name='+name+']');
      await film.locator('[data-from-rehearsal]').waitFor();
      await film.locator('[data-short-next]:visible').waitFor();
      assert.equal(await film.evaluate(()=>window.opener===null),true);
      assert.equal(await lookup('picture1').inputValue(),shot);
      assert.equal(await lookup('frames1').inputValue(),String(seconds*24));
      assert.equal(await lookup('picture2').inputValue(),first.picture1);
      assert.equal(await lookup('frames2').inputValue(),'72');
      assert.equal(await lookup('picture3').inputValue(),'');
      assert.equal(await lookup('format').inputValue(),'portrait');
      assert.equal(await lookup('title').inputValue(),revised.title);
      assert.equal(await lookup('intent').inputValue(),revised.intent);
      assert.ok(await film.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.ok(!await film.locator('body').innerText().then(value=>value.includes(hidden)||value.includes(pitch)));
      assert.equal(packets.length,7);
      return film;
    };
    const direct=await openThird(5);
    await direct.close();
    assert.equal((await body()).picture0,shot);
    assert.deepEqual(store.storyboards.list(p),[]);
    assert.deepEqual(store.storyboards.list(p),[]);
    await el('[data-next] button[form=stage-settings]').tap();
    await tab.waitForURL('**/content/storyboards/*/1/rehearse');
    await el('[data-edit]:enabled').waitFor();
    assert.equal(await shown(),shot);
    assert.equal(await el('.stage-screen canvas').getAttribute('width'),'720');
    const path=new URL(tab.url()).pathname;
    assert.equal(await post(reverse,revised),path);
    assert.equal((await send(reverse,first)).status,409);
    const [board]=store.storyboards.list(p);
    assert.equal(board.sourceBriefId,idea().brief_id);
    assert.equal(board.shots[0].picture,shot);
    assert.equal(board.shots[0].standIn.seconds,5);
    assert.equal(board.shots[0].standIn.sound,'clock');
    assert.equal(board.shots[1].picture,first.picture1);
    assert.equal(store.storyboards.list(p).length,1);
    for(const value of [hidden,pitch,'Only her father remembers.','Use the last chime.'])assert.ok(!JSON.stringify(board).includes(value));
    await el('[name=seconds0]').selectOption('2');
    const extended=await openThird(2);
    await extended.locator('[data-short-next]').tap();
    const last=extended.locator('[name=picture3]');
    assert.ok(await last.evaluate(x=>x===document.activeElement));
    await last.fill('A small shoe catches on a tooth of the clock.');
    await extended.locator('[data-short-form] button[type=submit]').tap();
    await extended.waitForURL('**/content/storyboards/*/1#film-timing');
    const both=store.storyboards.list(p);
    assert.equal(both.length,2);
    assert.deepEqual(both.find(item=>item.id===board.id),board);
    assert.equal(both.find(item=>item.id!==board.id).shots[0].picture,shot);
    assert.equal(packets.length,7);
    await extended.close();
    await tab.goto(origin+cut);
    await el('[data-edit]:enabled').waitFor();
    assert.equal(await shown(),first.picture1);
    assert.equal((await body()).picture1,first.picture0);
    assert.equal(store.manuscript.list(p).length,1);
    assert.equal(store.storyLab.list(p).length,0);
    assert.equal(idea().direction,null);
    assert.equal(packets.length,7);
    assert.deepEqual(errors,[]);
    await tab.close();
  });
  const count=store.storyboards.list(p).length;
  store.missions.saveScope(p,{workspace:await realpath('.'),mode:'mission',agentIds:[specialistConsultant.id],actions:['plan']});
  assert.equal(mission().stale,true);
  assert.doesNotMatch(await (await send(room)).text(),/data-try-film/);
  assert.equal((await send(cut)).status,409);
  assert.equal((await send(reverse,{briefId:idea().brief_id})).status,409);
  assert.equal(store.storyboards.list(p).length,count);
});

test('independent releases in one pitch keep the agents out of shared-story planning',async t=>{
  const packets=[];
  const {store,post,send}=await crewStudio(t,{fixture:openingFixture(packets),packets,delegate:true});
  const project=store.exploreIdea({requestId:randomUUID(),brief:'A book. A separate film. A separate game.'});
  const room='/studio/projects/'+project+'/idea';
  const page=await (await send(room)).text();
  assert.match(page,/Which project comes first/);
  assert.doesNotMatch(page,/What must stay true across versions/);
  await post(room,{intent:'team',requestId:store.studioIdea(project).intro_id,mode:'mission',scopeId:'',emphasis:''});
  const mission=store.missions.details(project,store.studioIdea(project).intro_mission);
  assert.equal(mission.state,'draft');
  assert.match(mission.goal,/separate projects/);
  assert.ok(mission.tasks.every(task=>!JSON.parse(task.input).storyMeeting));
  assert.equal(packets.length,0);
});

test('a book, film and game keep one private opening discussion', {timeout:600_000}, async t => {
  const model = process.env.GAMEBRAIN_TEST_IDEA_OPENBOT;
  const packets = [];
  const fixture = openingFixture(packets);
  const {store,runner,worker,post,send,origin,screen} = await crewStudio(t,{model,fixture,packets,delegate:true,storyMeeting:true});
  const requestId = randomUUID();
  const pitch = 'A Borrowed Hour. Mara, keeper of the tide clock, can bring home the ferry that took her father twenty winters ago. If she winds the clock, a school boat vanishes in its place. She sees both boats in the glass. She can also walk away. Who pays when we turn back time?';
  const brief = 'A book, a film and a game.\n\n'+pitch;
  const hidden = 'PRIVATE MANUSCRIPT CANARY';
  const chapter=await post('/studio/projects/new/manuscript',{id:randomUUID(),work:'A Borrowed Hour',title:'A locked drawer',body:hidden});
  const project=chapter.split('/')[3];
  const room=await post(chapter+'/pitch',{requestId,formats:'all',brief:pitch});
  assert.equal(room,'/studio/projects/'+project+'/idea');
  assert.equal(store.studioIdea(project).body,brief);
  assert.equal(store.missions.list(project).length,0);
  const emphasis = 'The audience must know both costs before Mara decides. Winding the clock brings Dad home but costs the school boat. Walking away keeps the children safe and leaves him lost. Test the choice without adding new lore.';
  const ask = {intent:'team',requestId:store.studioIdea(project).intro_id,mode:'mission',scopeId:'',emphasis};
  await post(room,ask);
  const id = store.studioIdea(project).intro_mission;
  const mission = () => store.missions.details(project,id);
  const copy = room + '/discussion/' + id;
  assert.equal(mission().state,'draft');
  assert.ok(mission().tasks.every(task=>JSON.parse(task.input).storyMeeting==='book-film-game'));
  assert.equal(new Set(mission().tasks.map(t=>t.instructions)).size,7);
  assert.match(mission().tasks[0].instructions,/book/);
  assert.match(mission().tasks[1].instructions,/skips/);
  assert.equal(await worker.tick(),false);
  assert.equal(packets.length,0);
  assert.equal((await send(copy)).status,409);
  assert.ok(!(await (await send(room)).text()).includes(copy));
  await post(room,{intent:'approve',missionId:id,reviewed:mission().reviewKey});
  for(let i=0;i<14 && !mission().complete;i++){
    await worker.tick();
    await runner.stop();
  }
  const {tasks,complete} = mission();
  assert.equal(complete,true,JSON.stringify(tasks.map(t=>[t.run_state,t.last_error])));
  assert.equal(tasks.length,7);
  assert.equal(packets.length,7);
  if(model) for(const task of tasks) assert.equal(task.model_provider,'OpenBot transport / Ollama');
  assert.ok(!JSON.stringify(packets).includes(hidden));
  assert.ok(packets.slice(0,-1).every(p=>p.sourcePost.text===brief && p.missionGoal.includes(emphasis) &&
    /Book, Film, Game/.test(p.missionGoal)));
  assert.match(packets.at(-1).canvasReply.focus,/without dropping the other formats/);
  assert.deepEqual(packets.at(-1).canvasReply.replies.map(r=>r.author),tasks.slice(0,-1).map(t=>t.specialist));
  const quotes = store.missions.openingQuotes(project,id);
  assert.deepEqual(quotes.map(q=>({author:q.author,text:q.body,excerpt:q.excerpt})),packets.at(-1).canvasReply.replies);
  assert.deepEqual(quotes.map(q=>q.postId),tasks.slice(0,-1).map(t=>t.id));
  const plan = JSON.parse(tasks.at(-1).lead_proposal);
  assert.equal(plan.options.length,2);
  assert.ok(brief.includes(plan.storyAnchor) && tasks[5].answer.includes(plan.storyAnchor));
  assert.equal(packets.at(-1).sourceLine,plan.storyAnchor);
  if(!model)assert.equal(plan.storyAnchor,'If she winds the clock, a school boat vanishes in its place.');
  for(const [i,option] of plan.options.entries()){
    assert.match(option.goal,/^Book · .+\nFilm · .+\nGame · .+$/u);
    assert.equal(option.tasks.length,1);
    assert.equal(option.tasks[0].action,'plan');
    assert.equal(option.tasks[0].roleId,i?'game-systems-lead':'creative-director');
    const {book,film,game}=option.storyDraft;
    for(const [j,words] of [book,game,film].entries()){
      assert.ok(tasks[j].answer.includes(words));
      assert.ok(packets.at(-1).canvasReply.replies[j].text.includes(words));
    }
    assert.equal(option.goal,`Book · ${book}\nFilm · ${film}\nGame · ${game}`);
  }
  assert.ok(tasks.slice(0,-1).every(t=>t.answer.length<=512 && t.answer.includes('\n\n')));
  const res = await send(copy);
  assert.equal(res.status,200);
  assert.match(res.headers.get('content-disposition'),/^attachment; filename="gamebrain-first-discussion.html"$/);
  assert.match(res.headers.get('cache-control'),/no-store/);
  const html = await res.text();
  assert.ok(html.includes(brief) && html.includes(emphasis));
  assert.doesNotMatch(html,/<(?:script|img|iframe|base|link|video|audio|form)\b|\b(?:src|href)="(?!#)/i);
  for(const key of [project,id,requestId,hidden,'guided-specialists-fixture','A locked drawer',...tasks.map(t=>t.id)])
    assert.ok(!html.includes(key));
  assert.ok((await (await send(room)).text()).includes(copy));
  assert.equal((await send(copy+'?view=film')).status,400);
  assert.equal((await send(copy,{})).status,405);
  assert.equal((await send(room+'/discussion/'+randomUUID())).status,404);
  const other = await post('/studio/idea/explore',{requestId:randomUUID(),brief:'A different private story.'});
  assert.equal((await send(other+'/discussion/'+id)).status,404);
  assert.deepEqual(store.missions.openingQuotes(other.split('/')[3],id),[]);
  assert.ok((await (await send(room.slice(0,-5)+'/team-discussion?panel=leads&meeting='+id)).json()).form.includes(copy));
  assert.notEqual((await fetch(origin+copy,{redirect:'manual'})).status,200);
  if (screen) {
    await screen.goto(origin+room);
    await screen.locator('[data-history] > summary').tap();
    const download = screen.waitForEvent('download');
    await screen.getByRole('link',{name:'Download first discussion'}).tap();
    assert.equal(await readFile(await (await download).path(),'utf8'),html);
    await screen.context().setOffline(true);
    await screen.goto('about:blank');
    await screen.setContent(html);
    assert.equal(await screen.locator('[data-pick] h2').textContent(),plan.options[plan.recommendation-1].title);
    assert.deepEqual(await screen.locator('[data-answer]').allTextContents(),tasks.slice(0,-1).map(t=>t.answer));
    assert.deepEqual(await screen.locator('[data-answer] u').allTextContents(),quotes.filter(q=>q.excerpt).map(q=>q.body));
    assert.equal(await screen.locator('[data-experiment]').count(),2);
    for(const width of [320,375,1080]){
      await screen.setViewportSize({width,height:800});
      assert.equal(await screen.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    }
    await screen.context().setOffline(false);
    await screen.goto(origin+room);
    assert.equal(await screen.locator('[data-story-anchor] p').textContent(),plan.storyAnchor);
    const compose = screen.locator('[data-meeting] a[data-try-book]');
    const stage = screen.locator('[data-meeting] a[data-try-scene]');
    assert.equal(await compose.count(),2);
    assert.equal(await stage.count(),2);
    const start = screen.getByRole('button',{name:'Try both openings'});
    const trial = screen.locator('.paper-opening');
    const personal = screen.locator('[name=directionNote]');
    const initial = packets.length;
    await personal.fill('My existing words.');
    await screen.context().setOffline(true);
    await start.tap();
    assert.equal(await trial.locator('[data-line]').textContent(),plan.options[plan.recommendation-1].storyDraft[plan.recommendation===1?'book':'game']);
    assert.ok(!(await trial.innerText()).includes(hidden));
    for (const width of [320,375,1080]) {
      await screen.setViewportSize({width,height:760});
      for (const i of [0,1]) {
        const take = plan.options[i];
        await trial.locator(`[data-opening="${i}"]`).tap();
        assert.equal(await trial.locator('[data-line]').textContent(),take.storyDraft[i?'game':'book']);
        assert.equal(await trial.locator('[data-observe]').textContent(),take.tasks[0].instructions);
        assert.equal(await trial.locator('[data-why] p').last().textContent(),take.tradeoff);
        assert.equal(await trial.locator('[data-try-book]').getAttribute('href'),await compose.nth(i).getAttribute('href'));
        assert.equal(await trial.locator('[data-try-scene]').getAttribute('href'),await stage.nth(i).getAttribute('href'));
        await trial.locator('[data-beat=book]').tap();
        assert.equal(await trial.locator('[data-look]').isVisible(),false);
        assert.equal(await trial.locator('[data-line]').textContent(),take.storyDraft.book);
        await trial.locator('[data-next]').tap();
        assert.equal(await trial.locator('[data-line]').textContent(),take.storyDraft.film);
        await trial.locator('[data-next]').tap();
        assert.equal(await trial.locator('[data-next]').isVisible(),false);
        assert.equal(await trial.locator('[data-hold]').isVisible(),Boolean(i));
        assert.equal(await trial.locator('[data-line]').textContent(),take.storyDraft.game);
        assert.equal(await trial.locator('#paper-cost p').isVisible(),false);
        await trial.locator('[data-look]').tap();
        assert.equal(await trial.locator('#paper-cost p').innerText(),plan.storyAnchor);
        assert.equal(await trial.locator('#paper-cost p').isVisible(),true);
        assert.ok(await trial.evaluate(d=>d.scrollWidth<=d.clientWidth&&d.getBoundingClientRect().width<=innerWidth));
        await trial.locator('[data-beat=book]').tap();
        await trial.locator('[data-skip]').tap();
        assert.match(await trial.locator('[data-format]').innerText(),/Film skipped/);
        assert.equal(await trial.locator('#paper-cost p').isVisible(),false);
      }
    }
    const hold = trial.locator('[data-hold]');
    await hold.focus();
    await screen.keyboard.down('Space');
    assert.equal(await trial.locator('#paper-cost p').isVisible(),true);
    await screen.keyboard.up('Space');
    assert.equal(await trial.locator('#paper-cost p').isVisible(),false);
    await hold.hover();
    await screen.mouse.down();
    assert.equal(await trial.locator('#paper-cost p').isVisible(),true);
    await screen.mouse.move(1,1);
    await screen.mouse.up();
    assert.equal(await trial.locator('#paper-cost p').isVisible(),false);
    await trial.locator('[data-reaction] summary').tap();
    const reaction = trial.locator('textarea');
    await reaction.fill('x'.repeat(600));
    await trial.locator('[data-add]').tap();
    assert.match(await trial.locator('[role=status]').textContent(),/Shorten/);
    assert.equal(await personal.inputValue(),'My existing words.');
    await reaction.fill('I lost track of the smaller boat.');
    await screen.keyboard.press('Escape');
    await trial.waitFor({state:'hidden'});
    assert.ok(await start.evaluate(b=>document.activeElement===b));
    await start.tap();
    assert.equal(await reaction.inputValue(),'I lost track of the smaller boat.');
    await trial.locator('[data-add]').tap();
    await trial.waitFor({state:'hidden'});
    const thought = 'My existing words.\nI lost track of the smaller boat.';
    assert.equal(await personal.inputValue(),thought);
    assert.ok(await personal.evaluate(n=>document.activeElement===n));
    assert.equal(await screen.locator('[data-note-length]').textContent(),thought.length+' / 600');
    await start.tap();
    await trial.locator('[data-add]').tap();
    assert.equal(await personal.inputValue(),thought);
    assert.equal(store.studioIdea(project).direction,null);
    assert.equal(packets.length,initial);
    await screen.context().setOffline(false);
    const manuscript = await compose.last().getAttribute('href');
    const scene = await stage.first().getAttribute('href');
    const [first,second] = plan.options;
    await screen.goto(origin+manuscript);
    const write = screen.locator('[data-compose] [name=body]');
    const reference = screen.locator('[data-line-source]');
    assert.equal(await write.inputValue(),'');
    assert.equal(await reference.innerText(),second.storyDraft.book);
    assert.ok(!await screen.locator('body').innerText().then(s=>s.includes(hidden)));
    assert.equal(await screen.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await screen.setViewportSize({width:320,height:720});
    await write.fill('A private paragraph.');
    await screen.getByRole('button',{name:'Add as a paragraph'}).tap();
    const expected = 'A private paragraph.\n\n'+second.storyDraft.book;
    assert.equal(await write.inputValue(),expected);
    await screen.getByRole('button',{name:'Add as a paragraph'}).tap();
    assert.equal(await write.inputValue(),expected);
    await screen.getByRole('button',{name:'Undo addition'}).tap();
    assert.equal(await write.inputValue(),'A private paragraph.');
    await screen.getByRole('button',{name:'Add as a paragraph'}).tap();
    await write.fill(expected+' Revised.');
    assert.equal(await screen.getByRole('button',{name:'Undo addition'}).count(),0);
    assert.equal(await screen.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    const saved = store.manuscript.list(project);
    assert.equal(saved.length,1);
    assert.equal(store.manuscript.open(project,saved[0].id).body,hidden);
    await screen.goto(origin+scene);
    const reading=screen.locator('[data-reference]');
    await reading.waitFor();
    assert.ok((await reading.inputValue()).includes(first.goal));
    assert.equal(await screen.locator('[name=opening]').inputValue(),'');
    assert.equal(store.storyLab.list(project).length,0);
    const prepare=screen.getByRole('button',{name:'Prepare crew brief'});
    const prepared=screen.locator('[data-crew-brief]'),sources=screen.locator('[data-sources]');
    const expectBrief=option=>'From my pitch · '+plan.storyAnchor+'\n\nCrew proposal\n'+option.goal;
    const posts=[];
    screen.on('request',r=>{if(r.method()==='POST')posts.push(r.postData())});
    await prepare.tap();
    assert.equal(await prepared.inputValue(),expectBrief(first));
    assert.equal(await prepared.evaluate(el=>el.scrollTop),0);
    assert.equal(await prepared.evaluate(el=>el===document.activeElement),true);
    await sources.selectOption('0');
    assert.ok(!await prepare.isVisible());
    const otherOption=await sources.evaluate(s=>JSON.parse(s.dataset.sources).findIndex(r=>r.experiment===1));
    await sources.selectOption(String(otherOption));
    await prepared.fill('An unsent direction');
    screen.once('dialog',dialog=>dialog.dismiss());
    await prepare.tap();
    assert.equal(await prepared.inputValue(),'An unsent direction');
    screen.once('dialog',dialog=>dialog.accept());
    await prepare.tap();
    const selected=expectBrief(second);
    assert.equal(await prepared.inputValue(),selected);
    assert.equal(await screen.locator('[name=opening]').inputValue(),'');
    assert.equal(await screen.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.deepEqual(posts,[]);
    assert.equal(packets.length,7);
    assert.equal(store.missions.list(project).length,1);

    // The creator adds the missing context and settles what the actions do.
    const edited=selected+'\n\nMara must choose between her father’s ferry and a boat full of children.';
    const actions={left:'Turn the clock once',right:'Do not wind the clock'};
    const outcomes={leftValue:'Her father returns. The school boat vanishes.',rightValue:'Her father stays lost. The children return.'};
    await prepared.fill(edited);
    await screen.locator('.ms-kept summary').tap();
    for(const [suffix,value] of Object.entries({'command-a':actions.left,'command-b':actions.right,
        'keep-a':outcomes.leftValue,'keep-b':outcomes.rightValue}))await screen.locator('[data-'+suffix+']').fill(value);
    await screen.locator('[data-ask-crew]').tap();
    const approve=screen.locator('[data-crew-control]');
    await approve.waitFor();
    assert.equal(await screen.locator('[data-crew-quote]').textContent(),edited);
    assert.ok(await screen.locator('[data-crew-quote]').evaluate(el=>el.scrollHeight<=el.clientHeight+1));
    assert.equal(packets.length,7);
    const next=store.missions.list(project).find(m=>m.id!==id);
    assert.equal(next.state,'draft');
    await approve.tap();
    await approve.filter({hasText:'Pause'}).waitFor();
    for(let i=0;i<12&&!store.missions.details(project,next.id).complete;i++){
      await worker.tick();
      await runner.stop();
    }
    const sceneMission=store.missions.details(project,next.id);
    assert.ok(sceneMission.complete,JSON.stringify(sceneMission.tasks.map(t=>t.last_error)));
    assert.equal(sceneMission.tasks.length,6);
    for(const packet of packets.slice(7)){
      assert.equal(packet.passage,edited);
      assert.deepEqual(packet.authorActions,actions);
      assert.deepEqual(packet.authorOutcomes,outcomes);
      assert.ok(!JSON.stringify(packet).includes(hidden));
      assert.ok(!JSON.stringify(packet).includes(emphasis));
      assert.ok(!packet.passage.includes(first.goal));
    }
    const cards=screen.locator('[data-viewer=cards]');
    await screen.locator('[data-crew-skip]').tap();
    await cards.locator('[data-choice=right]').tap();
    await cards.locator('[data-next-beat]').tap();
    assert.equal(await cards.locator('[data-line]').textContent(),outcomes.rightValue);
    await screen.locator('[data-close]').tap();
    await screen.locator('[data-crew-use]').tap();
    await screen.locator('[data-crew-undo]').waitFor();
    assert.equal(await screen.locator('[name=left]').inputValue(),actions.left);
    assert.equal(store.storyLab.list(project).length,0);
    await screen.locator('[data-lines] button[type=submit]').tap();
    await screen.waitForURL(url=>!url.pathname.endsWith('/moment'));
    assert.equal(store.storyLab.list(project).length,1);
    const take=store.storyLab.open(project,screen.url().split('/').at(-1));
    assert.equal(take.status,'draft');
    assert.equal(take.passage,null);
    assert.equal(take.scene.left,actions.left);
    assert.equal(take.scene.rightValue,outcomes.rightValue);
    assert.ok(!JSON.stringify(take).includes(hidden));
    assert.equal(store.manuscript.open(project,saved[0].id).body,hidden);
    assert.equal(store.studioIdea(project).direction,null);
    if(model)assert.ok(sceneMission.tasks.every(t=>t.model_provider==='OpenBot transport / Ollama'));
  }
  await post(room,{intent:'choose',briefId:requestId,direction:'film',title:'Private title',
    creator:'An author',description:'For a later listing.',directionNote:'Never transfer this decision.'});
  assert.equal(await (await send(copy)).text(),html);
  assert.equal(store.missions.list(project).length,screen?2:1);
  if(screen)assert.ok(packets.length>=13&&packets.length<=19);
  else assert.equal(packets.length,7);
  if(model && process.env.GAMEBRAIN_TEST_DISCUSSION_HTML)
    await writeFile(process.env.GAMEBRAIN_TEST_DISCUSSION_HTML,html,{flag:'wx'});
});

test('one idea keeps the opening discussion and playable-film handoffs in one private project', { timeout: 900_000 }, async t => {
  const packets = [], recovery = {};
  const model = process.env.GAMEBRAIN_TEST_IDEA_OPENBOT;
  const longReply = 'Cut to darkness before the doors open. ' + 'Wait until you can hear the bell fade. '.repeat(28) + 'Try it twice.';
  const responses = ['Keep the sound of the bell.', 'Let me press twice.', longReply,
    'Ask when people expect a reveal.', 'Test it with a single light.', 'Hold the first shot for one more beat.'];
  const fixture = {
    provider: 'ollama', model: 'idea-room', async installedDigest() { return 'a'.repeat(64); },
    async complete({ messages }) {
      const packet = JSON.parse(messages[1].content);
      let content = responses[(packets.length - 1) % responses.length];
      if (packet.crew) content = JSON.stringify(Object.fromEntries(packet.crew.map(({ id }) => [id, 'Plan a cue for ' + id])));
      if (packet.assignments) {
        const gameplay = packet.assignments.find(a => a.roleId === 'gameplay-designer');
        content = JSON.stringify(gameplay ? openingPlan(gameplay.number) : {
          recommendation: 1, rationale: 'Waiting can feel like a decision if the light changes.',
          options: ['Playable film · The silent bell', 'Film · Cut on the chime'].map((title, index) => ({
            title, goal: index ? 'Cut when the bell rings.' : 'Wait for the light to change.',
            tradeoff: index ? 'A shorter pause leaves less room for doubt.' : 'Waiting needs a clear signal.',
            tasks: [{ assignment: packet.assignments[index].number, action: 'plan', instructions: 'Mark the first change in light.' }]
          }))
        });
      }
      return { complete: true, message: { role: 'assistant', content } };
    }
  };
  const { store, runner, worker, send, post, origin, screen } = await crewStudio(t, { fixture, model, delegate: true, packets, recovery });
  const brief = 'An elevator stalls. The viewer can ring a bell to reveal the sunrise or wait for a moonlit platform.';
  const home = await (await send('/studio')).text();
  assert.match(home, /Explore this idea/u);
  let requestId = home.match(/action="\/studio\/idea\/explore">\s*<input type="hidden" name="requestId" value="([^"]+)"/u)[1];
  if (screen) {
    await screen.goto(origin + '/studio');
    requestId = await screen.locator('.idea-start [name=requestId]').inputValue();
    await screen.locator('#idea-brief').fill(brief);
    await screen.getByRole('button', { name: 'Explore this idea' }).tap();
    await screen.waitForURL('**/projects/*/idea');
  }
  const room = await post('/studio/idea/explore', { requestId, brief });
  if (screen) assert.equal(screen.url(), origin + room);
  const project = room.split('/')[3];
  const base = room.slice(0, -5);
  const idea = () => store.studioIdea(project);
  assert.equal(store.projects().length, 1);
  assert.equal(store.missions.scope(project), undefined);
  assert.equal(store.missions.list(project).length, 0);
  assert.equal(idea().body, brief);
  assert.ok(!JSON.stringify(store.project(project)).includes('moonlit'));
  assert.ok((await (await send('/studio?q=moonlit')).text()).includes(room));
  assert.ok((await (await send(base + '/canvas')).text()).includes(room));
  assert.equal((await send('/studio/idea/explore', { requestId, brief: 'A different idea' })).status, 409);
  const ask = { intent: 'team', requestId: idea().intro_id, scopeId: '', mode: 'mission', emphasis: 'Keep the wait meaningful.' };
  if (screen) {
    await screen.locator('input[value=interactive]').check();
    await screen.getByLabel('Project title').fill('Between floors');
    await screen.locator('[data-invite] > summary').tap();
    await screen.locator('[name=emphasis]').fill(ask.emphasis);
    await screen.getByRole('button', { name: 'Allow planning and draft discussion' }).tap();
    await screen.locator('[data-approval]').waitFor();
    assert.equal(await screen.getByLabel('Project title').inputValue(), 'Between floors');
    assert.equal(await screen.locator('input[value=interactive]').isChecked(), true);
    assert.equal(store.project(project).title.startsWith('Untitled idea'), true);
  }
  assert.equal(await post(room, ask), room);
  assert.equal(await post(room, ask), room);
  const scope = store.missions.scope(project);
  assert.deepEqual(scope.actions, ['plan']);
  assert.deepEqual(scope.agents, [specialistConsultant.id, studioLead.id].sort());
  assert.equal(store.missions.list(project).length, 1);
  assert.equal((await send(room, { ...ask, emphasis: 'A different question' })).status, 409);
  const intro = idea().intro_mission;
  const steps = async () => (await (await send(base + '/canvas/feed')).json()).firstSteps;
  assert.ok((await steps()).includes(base + '/missions/' + intro));
  const details = id => store.missions.details(project, id);
  const run = async id => {
    const mission = details(id);
    assert.equal(mission.state, 'draft');
    assert.equal(await worker.tick(), false);
    const path = base + '/missions/' + id;
    assert.match(await (await send(path)).text(), /Back to your idea/u);
    const approval = { intent: 'approve', missionId: id, reviewed: mission.reviewKey };
    assert.equal((await send(room, { ...approval, reviewed: randomUUID() })).status, 409);
    assert.equal(details(id).state, 'draft');
    if (screen && id === intro) {
      await screen.locator('[data-history] summary').tap();
      await screen.getByRole('button', { name: 'Approve discussion' }).tap();
      await screen.locator('[data-meeting][data-live]').waitFor();
      assert.equal(await screen.getByLabel('Project title').inputValue(), 'Between floors');
      await screen.getByLabel('Project title').focus();
    } else assert.equal(await post(room, approval), room + '#idea-discussion');
    assert.equal((await send(room, approval)).status, 409);
    for (let i = 0; i < mission.tasks.length * 2; i++) {
      await worker.tick();
      await runner.stop();
    }
    const { tasks, complete } = details(id);
    assert.equal(complete, true, JSON.stringify(tasks.map(item => [item.run_state, item.last_error])));
    if (model) for (const task of tasks) assert.equal(task.model_provider, 'OpenBot transport / Ollama');
    const limit = Math.min(1600, Math.floor(6400 / (tasks.length - 1)));
    assert.deepEqual(packets.at(-1).canvasReply.replies, tasks.slice(0, -1).map(task => {
      const { body, excerpt } = adviceExcerpt(task.answer, limit);
      return { author: task.specialist, text: body, excerpt };
    }));
    assert.equal(packets.at(-1).canvasReply.text, brief);
    const fragment = await (await send(room + '?progress=' + id)).json();
    assert.equal(fragment.live, false);
    assert.match(fragment.html, /Recommendation/u);
    return tasks;
  };
  const openingTasks = await run(intro);
  if (!model) {
    const take = packets.at(-1).canvasReply.replies[2];
    assert.equal(take.excerpt, true);
    assert.ok(longReply.startsWith(take.text) && take.text.endsWith('fade.'));
    assert.equal(openingTasks[2].answer, longReply);
    const copy = await (await send(room+'/discussion/'+intro)).text();
    assert.ok(copy.includes('<u>'+take.text+'</u>'+longReply.slice(take.text.length)));
  }
  const beforeRehearsal = packets.length;
  const rehearsal = await (await send(base + '/story-lab/moment')).text();
  assert.match(rehearsal,/First discussion · Recommendation/);
  assert.match(rehearsal,/First discussion · Alternative/);
  if(!model){
    for(const advice of responses)assert.ok(rehearsal.includes(advice));
    assert.ok(rehearsal.includes('Waiting can feel like a decision if the light changes.'));
  }
  assert.equal(packets.length,beforeRehearsal);
  assert.equal(store.storyLab.list(project).length,0);
  assert.match(await steps(), /Choose a direction[\s\S]*\?team=leads#project-team/u);
  assert.equal(openingTasks.length, 7);
  const leads = await (await send(base + '/team-discussion?panel=leads&meeting=' + intro)).json();
  assert.ok(leads.result.includes('Main Studio Agent recommends') && leads.result.includes('Choose a direction'));
  assert.ok(!leads.result.includes('/proposal'));
  for (const seat of openingTasks.slice(0, -1)) {
    assert.ok(leads.form.includes('Question for ' + seat.specialist.replaceAll('&', '&amp;')) && leads.form.includes(seat.id), seat.specialist);
  }
  assert.ok(packets.slice(0, -1).every(p => p.sourcePost.text === brief && p.missionGoal.includes(ask.emphasis)));
  const directionNote = 'A private timing pencil mark.\nWait two beats before showing the doors.';
  const choose = { intent: 'choose', briefId: requestId, direction: 'interactive', title: 'Between floors',
    creator: 'Studio', description: 'A project in development.', directionNote };
  if (screen) {
    await screen.locator('[data-meeting] h3').waitFor();
    assert.equal(await screen.locator('[data-history]').evaluate(el => el.open), true);
    assert.equal(await screen.getByLabel('Project title').inputValue(), choose.title);
    assert.equal(await screen.getByLabel('Project title').evaluate(el => el === document.activeElement), true);
    assert.equal(await screen.locator('input[value=interactive]').isChecked(), true);
    const compare = screen.locator('[data-perspectives]');
    await compare.locator('summary').tap();
    const voices = compare.locator('select');
    const heard = compare.locator('[data-opinion]');
    assert.equal(await voices.nth(0).locator('option').count(), 6);
    assert.deepEqual(await heard.allTextContents(), openingTasks.slice(0,2).map(item => item.answer));
    await voices.nth(1).selectOption({label:openingTasks[2].specialist});
    assert.equal(await heard.nth(1).textContent(), openingTasks[2].answer);
    assert.equal(await voices.nth(0).locator('option:disabled').textContent(), openingTasks[2].specialist);
    const carry = screen.locator('[name=directionNote]');
    await carry.fill('Something to keep.');
    const keep = compare.getByRole('button', {name:'Keep this thought'}).last();
    const dialog = screen.getByRole('dialog', {name:'Choose what to keep'});
    const add = dialog.getByRole('button', { name:'Add to my direction' });
    const excerpt = dialog.getByRole('textbox');
    const long = openingTasks[2].answer.length > 600 - 'Something to keep.\n'.length;
    await keep.tap();
    if (long) {
      assert.equal(await carry.inputValue(), 'Something to keep.');
      assert.equal(await add.isDisabled(), true);
      await dialog.locator('[data-lines] button').first().tap();
      assert.ok(openingTasks[2].answer.includes(await excerpt.inputValue()));
      if (!model) assert.equal(await excerpt.inputValue(), 'Cut to darkness before the doors open.');
      await excerpt.fill('Keep the quiet.');
      await add.tap();
    }
    assert.equal(await carry.inputValue(), 'Something to keep.\n' + (long ? 'Keep the quiet.' : openingTasks[2].answer));
    assert.equal(await carry.evaluate(el => el === document.activeElement), true);
    const firstCopy = await carry.inputValue();
    await keep.tap();
    if (long) {
      await excerpt.fill('Keep the quiet.');
      await add.tap();
    }
    assert.equal(await carry.inputValue(), firstCopy);
    assert.equal(await screen.locator('[data-note-length]').textContent(), firstCopy.length + ' / 600');
    await carry.fill('z'.repeat(596));
    await keep.tap();
    await excerpt.fill('Dark');
    assert.equal(await add.isDisabled(), true);
    assert.equal(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth), true);
    await dialog.getByRole('button', {name:'Cancel'}).tap();
    assert.equal(await carry.inputValue(), 'z'.repeat(596));
    await carry.fill('z'.repeat(600));
    await keep.tap();
    await compare.getByText(/Shorten/).waitFor();
    assert.equal(await carry.inputValue(), 'z'.repeat(600));
    await screen.locator('[data-meeting] details > summary').first().tap();
    await carry.fill('');
    await screen.getByRole('button', {name:'Keep this direction'}).first().tap();
    assert.equal(await carry.inputValue(), JSON.parse(openingTasks.at(-1).lead_proposal).options[0].goal);
    await carry.fill(directionNote);
    assert.equal(store.missions.list(project).length, 1);
    assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await screen.getByRole('button', { name: 'Set project direction' }).tap();
    await screen.getByText('Create a choice', { exact: true }).waitFor();
  }
  assert.equal(await post(room, choose), room);
  assert.equal(await post('/studio/idea/explore', { requestId, brief }), room);
  assert.equal(await post(room, { ...choose, directionNote: directionNote.replace('\n','\r\n') }), room);
  assert.equal((await send(room, { ...choose, directionNote:'Different direction' })).status, 409);
  assert.equal(store.ideaDirectionNote(project, idea().plan_id), directionNote);
  assert.ok(!JSON.stringify(store.project(project)).includes('pencil mark'));
  assert.equal(store.project(project).media, 'film');
  assert.equal((await send(room, ask)).status, 409);
  assert.equal((await send(room, { ...choose, direction: 'game' })).status, 409);
  assert.equal((await send(room + '?progress=' + randomUUID())).status, 404);
  const note = 'Show a glimmer of light before the doors open.';
  const suggestion = JSON.parse(openingTasks.at(-1).lead_proposal).options[0].goal;
  const emphasis = note + '\n' + suggestion;
  const plan = { intent: 'team', scopeId: scope.id, requestId: idea().plan_id, emphasis };
  assert.equal((await send(room, { ...plan, mode: 'yolo' })).status, 409);
  if (screen) {
    await screen.locator('[data-invite] > summary').tap();
    const field = screen.locator('textarea[name=emphasis]');
    assert.equal(await field.inputValue(), '');
    await screen.getByRole('button', {name:'Use in team note'}).tap();
    assert.equal(await field.inputValue(), directionNote);
    await field.fill('x'.repeat(580));
    await screen.getByRole('button', {name:'Use in team note'}).tap();
    const clip = screen.getByRole('dialog', {name:'Choose what to keep'});
    await clip.getByRole('textbox').fill('Wait for the light.');
    await clip.getByRole('button', {name:'Add to team note'}).tap();
    assert.equal(await field.inputValue(), 'x'.repeat(580) + '\nWait for the light.');
    assert.equal(store.missions.list(project).length, 1);
    assert.equal(store.ideaDirectionNote(project, idea().plan_id), directionNote);
    await field.fill(note);
    await screen.locator('.idea-earlier > summary').tap();
    await screen.locator('.idea-earlier [data-meeting] > details > summary').first().tap();
    await screen.getByRole('button', { name: 'Add to my note' }).first().tap();
    assert.equal(await field.inputValue(), emphasis);
    assert.equal(store.missions.list(project).length, 1);
    await screen.getByRole('button', { name: 'Draft team discussion' }).tap();
    await screen.locator('.idea-columns section:first-child > [data-meeting]').waitFor();
  }
  assert.equal(await post(room, plan), room);
  assert.equal(await post(room, { ...plan, emphasis: emphasis.replaceAll('\n', '\r\n') }), room);
  const second = idea().plan_mission;
  const tasks = await run(second);
  assert.equal((await send(room+'/discussion/'+second)).status,404);
  assert.ok(!JSON.stringify(packets).includes('pencil mark'));
  assert.equal((await send(base + '/team-discussion?panel=interactive&meeting=' + intro)).status, 409);
  assert.equal((await send(base + '/team-discussion?panel=leads&meeting=' + second)).status, 409);
  assert.match((await (await send(base + '/team-discussion?panel=leads&meeting=' + intro)).json()).result, /Original recommendation/u);
  assert.equal(tasks.length, 5);
  assert.equal(packets.at(-1).canvasReply.focus, creativeGuides.interactive.focus);
  assert.ok(packets.slice(-5, -1).every(p => p.sourcePost.text === brief && p.missionGoal.includes(emphasis) && !p.missionGoal.includes(ask.emphasis)));
  const after = await (await send(room)).text();
  assert.match(after, /From the first discussion/u);
  assert.match(after, /Draft this plan/u);
  if (!model) assert.match(after, /Ring &lt;once&gt;/u);
  const draft = await post(base + '/missions/' + second + '/tasks/' + tasks.at(-1).id + '/proposal', { option: 0 });
  assert.equal(details(draft.split('/').at(-1)).state, 'draft');
  assert.match(await (await send(room)).text(), /Open plan/u);
  const editor = base + '/content/playable-film?fromPlan=' + draft.split('/').at(-1);
  assert.ok((await (await send(room)).text()).includes(editor));
  assert.equal((await send(editor)).status, 200);
  assert.equal(store.projectDetails(project).revisions.length, 0);
  assert.ok(!(await (await send('/')).text()).includes('moonlit'));
  const expected = idea();
  recovery.verify = saved => {
    assert.deepEqual(saved.studioIdea(project), expected);
    assert.equal(saved.ideaDirectionNote(project, expected.plan_id), directionNote);
    assert.equal(saved.missions.details(project, intro).tasks.at(-1).lead_proposal, openingTasks.at(-1).lead_proposal);
    assert.equal(saved.missions.details(project, second).tasks.at(-1).lead_proposal, tasks.at(-1).lead_proposal);
  };
});

test('one idea offers each production route, honors Scoped YOLO and rejects stale permission or format choices', async t => {
  const fixture = { provider: 'ollama', model: 'idea-room', async installedDigest() { return 'a'.repeat(64); } };
  const { store, runner, send, post, screen, origin } = await crewStudio(t, { fixture, packets: [] });
  const start = async () => {
    const briefId = randomUUID();
    const room = await post('/studio/idea/explore', { requestId: briefId, brief: 'Listen for the last train. <private>' });
    const project = room.split('/')[3];
    const choose = { intent: 'choose', briefId, direction: 'game', title: 'Night train', creator: 'Signals', description: 'A mystery.' };
    const team = { intent: 'team', requestId: store.studioIdea(project).intro_id, scopeId: '', mode: 'yolo' };
    return { room, base: room.slice(0, -5), project, choose, team };
  };
  for (const [direction, next] of Object.entries({ game: '/prototype/', film: '/content/storyboards?brief=',
    interactive: '/content/playable-film', content: '/content' })) {
    const { room, base, project, choose, team } = await start();
    assert.equal(await post(room, { ...choose, direction }), room);
    const view = await (await send(room)).text();
    assert.match(view, /&lt;private&gt;/u);
    assert.ok((await (await send(base)).text()).includes(room));
    const target = base + next + (['game', 'film'].includes(direction) ? choose.briefId : '');
    assert.ok(view.includes('href="' + target + '"'));
    assert.equal((await send(target)).status, 200);
    assert.equal(store.missions.scope(project), undefined);
    const ask = { ...team, requestId: store.studioIdea(project).plan_id };
    if (direction === 'film' && screen) {
      await screen.goto(origin + room);
      await screen.locator('[data-invite] > summary').tap();
      await screen.locator('[name=mode]').selectOption('yolo');
      await screen.getByRole('button', { name: 'Allow planning and run now' }).tap();
      await screen.locator('[data-meeting][data-live]').waitFor();
    }
    assert.equal(await post(room, ask), room);
    const scope = store.missions.scope(project);
    assert.equal(scope.mode, 'yolo');
    assert.deepEqual(scope.actions, ['plan']);
    const saved = store.studioIdea(project);
    assert.equal(saved.intro_mission, null);
    const plan = store.missions.details(project, saved.plan_mission);
    const current = (await (await send(base + '/canvas/feed')).json()).firstSteps;
    assert.ok(current.includes(base + '?team=' + direction + '#project-team'), current);
    assert.ok(current.includes('&lt;private&gt;'));
    assert.match(current, /Next up ·/u);
    const guide = creativeGuides[direction === 'content' ? 'audience' : direction];
    assert.equal(plan.state, 'ready');
    assert.equal(plan.brief_id, choose.briefId);
    assert.equal(plan.goal, guide.question);
    const control = { intent: 'pause', missionId: plan.id, reviewed: plan.reviewKey };
    assert.equal((await send(room, { ...control, intent: 'approve' })).status, 409);
    if (direction === 'film' && screen) {
      await screen.getByRole('button', { name: 'Pause team' }).tap();
      await screen.getByText('Team paused.').waitFor();
      assert.equal(store.missions.details(project, plan.id).state, 'paused');
      await screen.getByRole('button', { name: 'Resume team' }).tap();
      await screen.locator('[data-meeting][data-live]').waitFor();
    } else {
      assert.equal(await post(room, control), room + '#idea-discussion');
      assert.equal((await send(room, control)).status, 409);
      assert.equal(await post(room, { ...control, intent: 'resume' }), room + '#idea-discussion');
    }
    assert.equal(store.missions.details(project, plan.id).state, 'ready');
    assert.deepEqual(plan.tasks.map(task => task.specialist), [findSpecialist(guide.lead).name,
      ...guide.team.map(([id]) => findSpecialist(id).name), studioLead.name]);
    assert.ok(plan.tasks.every(task => task.action === 'plan'));
    assert.equal(store.missions.list(project).length, 1);
    const pair = { intent: 'pair', briefId: choose.briefId, direction: 'film' };
    if (direction === 'interactive') {
      const second = await post(room, pair);
      const requestId = store.studioIdea(project, 'film').plan_id;
      await post(second, { intent: 'team', requestId, scopeId: scope.id });
      const other = store.studioIdea(project, 'film').plan_mission;
      assert.equal(store.missions.details(project, other).state, 'ready');
      assert.equal(store.missions.details(project, other).goal, creativeGuides.film.question);
      assert.equal(store.studioIdea(project).plan_mission, plan.id);
      assert.deepEqual(store.missions.scope(project), scope);
    } else assert.equal((await send(room, pair)).status, 409);
  }
  const { room, project, team, choose } = await start();
  assert.equal((await send(room, { ...choose, direction: 'constructor' })).status, 400);
  assert.equal((await send(room, { ...choose, briefId: randomUUID() })).status, 409);
  const list = runner.listAgents.bind(runner);
  runner.listAgents = async () => [];
  assert.equal((await send(room, team)).status, 409);
  assert.equal(store.missions.scope(project), undefined);
  runner.listAgents = async () => {
    store.chooseIdea(project, choose);
    return list();
  };
  assert.equal((await send(room, team)).status, 409);
  assert.equal(store.missions.scope(project), undefined);
  assert.equal(store.missions.list(project).length, 0);
  runner.listAgents = list;
  const other = await start();
  const scopeId = store.missions.saveScope(other.project, { workspace: await realpath('.'), mode: 'mission',
    agentIds: [specialistConsultant.id], actions: ['plan'] });
  assert.equal((await send(other.room, other.team)).status, 409);
  assert.equal(store.missions.scope(other.project).id, scopeId);
  store.addRevision(other.project, { label: 'Private cut', destination: 'watch', url: 'https://example.com/first', notes: 'Review.' });
  assert.equal((await send(other.room, other.choose)).status, 409);
  const announced = await start();
  store.announcements.save(announced.project, { version: '0', pitch: 'Coming soon.' });
  store.announcements.publish(announced.project, '1');
  assert.equal((await send(announced.room, announced.choose)).status, 409);
  assert.equal(store.project(announced.project).creator, 'Studio');
  store.announcements.withdraw(announced.project, '2');
  assert.equal(await post(announced.room, announced.choose), announced.room);
  assert.throws(() => store.announcements.publish(announced.project, '3'), { status: 409 });
  const regular = store.createProject({ ...choose, media: 'game' });
  assert.equal((await send('/studio/projects/' + regular + '/idea', choose)).status, 404);
  assert.equal((await send('/studio/idea/explore', { requestId: randomUUID(), brief: 'a'.repeat(1601) })).status, 400);
  assert.equal((await fetch(origin + room, { redirect: 'manual' })).headers.get('location'), '/studio/sign-in');
});

test('the comparison needs two different experiments and cannot change the assigned crafts or use a production action', () => {
  const roles = ['editor', 'sound-effects-designer'];
  const assignments = roles.map((roleId, i) => ({ roleId, number: i + 1, actions: ['plan', 'render'] }));
  const { proposal } = repeatComparison(assignments, { roles, action: 'Play twice.' });
  const repeat = { tryThis: 'Discard this suggestion.', watchFor: 'Does the bell ring?', limitation: 'One device.' };
  const answer = { repeat, vary: { ...repeat, change: 'Lower the volume.', action: 'render', assignment: 1 },
    recommendation: 2, rationale: 'Check the mix.' };
  const report = proposal(JSON.stringify(answer));
  assert.match(report.answer, /Lower the volume/u);
  const current = repeatComparison(assignments, { roles, action: 'Play twice.', changes: ['Lower the volume.'] });
  assert.deepEqual(current.format.properties.vary.properties.change.enum, ['Lower the volume.']);
  assert.deepEqual(current.proposal(JSON.stringify(answer)), report);
  assert.throws(() => current.proposal(JSON.stringify({ ...answer, vary: { ...repeat, change: 'Edit the soundtrack.' } })));
  for (const option of report.data.leadProposal.options) {
    assert.match(option.goal, /^Play twice\./u);
    assert.match(option.tasks[0].instructions, /Play twice\./u);
  }
  assert.deepEqual(report.data.leadProposal.options.map(option => option.tasks.map(task => [task.roleId, task.action])),
    roles.map(id => [[id, 'plan']]));
  for (const changes of [{ vary: { ...repeat, change: 'PLAY twice!' } }, { repeat: {} }, { recommendation: 3 },
    { vary: { ...repeat, change: 'a'.repeat(80) + '.' } }, { rationale: 'This could mean the' },
    { repeat: { ...repeat, watchFor: 'Watch for the moment when the' } }]) {
    assert.throws(() => proposal(JSON.stringify({ ...answer, ...changes })), /both checks/u);
  }
  const long = repeatComparison(assignments, { roles, action: 'a'.repeat(140) }).proposal(JSON.stringify({
    ...answer, vary: { ...answer.vary, change: 'b'.repeat(79) + '.', watchFor: 'c'.repeat(109) + '?' }
  })).data.leadProposal.options[1];
  assert.ok(long.goal.includes('c'.repeat(109)) && long.tasks[0].instructions.includes('b'.repeat(79)));
});

function reportCrewFixture() {
  let comparisons = 0;
  const fixture = {
    provider: 'ollama', model: 'repeat-fixture', async installedDigest() { return 'a'.repeat(64); },
    async complete({ messages, format }) {
      const packet = JSON.parse(messages[1].content);
      if (packet.canvasReference?.source === 'First report') {
        const content = packet.crew ? { 'gameplay-designer': 'timing', 'playability-specialist': 'clarity' }
          : packet.assignments ? { repeat: 'timing', vary: 'consistency', change: 'Pause between taps.', recommendation: 1,
            rationale: format.properties.rationale.enum[0] }
          : { focus: 'timing', ...(packet.delegatedTask.previous && { change: 'Pause between taps.' }) };
        return { complete: true, message: { role: 'assistant', content: JSON.stringify(content) } };
      }
      const answer = packet.assignments && !packet.experiment ? JSON.stringify({
        recommendation: 1, rationale: 'Keep the play session short.',
        options: ['Compare intervals', 'Ask a new player'].map((title, i) => ({ title, goal: 'Review the lamp cue.',
          tradeoff: 'One session.', tasks: [{ action: 'plan', assignment: packet.assignments[i].number, instructions: 'Plan another check.' }] }))
      }) : packet.crew ? JSON.stringify({
        'gameplay-designer': 'Isolate when the reset takes effect.',
        'playability-specialist': 'Find a visible cue that confirms the reset.'
      }) : packet.assignments ? JSON.stringify({
        recommendation: 1, rationale: ++comparisons === 1 ? 'Keep the same device and' : 'Keep the same device and vary the second tap.',
        repeat: { watchFor: 'Does the lamp light up each time?', limitation: 'Only tests quick taps.' },
        vary: { change: 'Pause between taps.', watchFor: 'A light after the first tap.', limitation: 'Only tests one device.' }
      }) : packet.delegatedTask.previous ? 'Compare the lamp after each tap.' : 'Try a short pause before the second tap.';
      return { complete: true, message: { role: 'assistant', content: answer } };
    }
  };
  return { fixture, attempts: () => comparisons };
}

test('a first audience report keeps the original game and private words separate from team checks', { timeout: 600_000 }, async t => {
  const model = process.env.GAMEBRAIN_TEST_FIRST_REPORT_OPENBOT;
  const packets = [];
  const recovery = {};
  const { store, runner, worker, send, post, origin, screen, mediaRoot, webBuilds } =
    await crewStudio(t, { model, delegate: true, fixture: reportCrewFixture().fixture, packets, recovery });
  const project = store.createProject({ media: 'game', title: 'Signal', creator: 'Studio', description: 'Tap to reset a radio signal.' });
  const other = store.createProject({ media: 'film', title: 'Other', creator: 'Studio', description: 'A film.' });
  const base = '/studio/projects/' + project;
  const scopeId = store.missions.saveScope(project, { workspace: await realpath('.'), mode: 'yolo',
    actions: ['plan', 'test'], agentIds: [studioLead.id, specialistConsultant.id] });
  await mkdir(join(mediaRoot, 'radio'));
  await writeFile(join(mediaRoot, 'radio', 'index.html'), `<!doctype html><button>Reset</button><output>Ready</output>
    <script>document.querySelector('button').onclick=()=>document.querySelector('output').value='Lamp dark';</script>`);
  const revisionId = await webBuilds.attach('radio', build => store.addRevision(project,
    { label: 'First light', destination: 'browser', notes: 'A lamp.' }, null, null, build));
  function publish(id) {
    store.review(project, id, { decision: 'accepted', reviewer: 'QA', evidence: 'Private review.' });
    return store.publish(project, id);
  }
  const feedback = store.addFeedback(publish(revisionId), { note: 'Private <viewer> message.', kind: 'friction',
    steps: 'Private steps', expected: 'Private expectation' });
  const id = store.workbench.addFeedbackFinding(project, feedback, {
    title: 'Private title', observed: 'Private summary', expected: 'Private check'
  });
  const later = store.addRevision(project, { label: 'New', destination: 'external', url: 'https://example.test/', notes: 'Later.' });
  publish(later);
  const path = base + '/workbench/' + id;
  const route = path + '/first-review';
  const html = await (await send(path)).text();
  assert.match(html, /Private &lt;viewer&gt; message/u);
  assert.ok(html.includes('Private steps') && html.includes('Private summary'));
  assert.doesNotMatch(html, /Reply privately|What did the check miss/u);
  const updates = base + '/feedback/' + feedback + '/updates';
  assert.equal((await send(updates)).status, 404);
  assert.equal((await fetch(origin + path, { redirect: 'manual' })).headers.get('location'), '/studio/sign-in');
  const fields = { revisionId, requestId: randomUUID(), scopeId, actionToRepeat: 'Tap reset twice.', detail: 'The lamp',
    observation: 'The lamp stays dark. How can I check whether the second tap registered?' };
  for (const change of [{ revisionId: later }, { scopeId: randomUUID() }, { checkId: randomUUID() }]) {
    assert.equal((await send(route, { ...fields, ...change })).status, 409);
  }
  assert.equal((await send(route.replace(project, other), fields)).status, 409);
  assert.equal((await send(route, { ...fields, detail: '' })).status, 400);
  assert.equal(store.missions.list(project).length, 0);
  if (screen) {
    await screen.goto(origin + path);
    const section = screen.locator('#first-review');
    await section.getByText('Ask the team for two checks').tap();
    await section.getByLabel('Detail to check').fill(fields.detail);
    await section.getByLabel('Action to repeat').fill(fields.actionToRepeat);
    await section.getByLabel('Your summary for the team').fill(fields.observation);
    fields.requestId = await section.locator('[name=requestId]').inputValue();
    await section.getByRole('button', { name: 'Draft team discussion' }).tap();
    await screen.waitForURL('**/missions/*');
  }
  const location = await post(route, { ...fields, 'role-editor': 'yes' });
  if (screen) assert.equal(screen.url(), origin + location);
  assert.equal(await post(route, fields), location);
  assert.equal((await send(route, { ...fields, observation: 'Changed' })).status, 409);
  const mission = url => store.missions.details(project, url.split('/').at(-1));
  const first = mission(location);
  assert.equal(first.state, 'draft');
  assert.equal(first.canvasReference.revisionId, revisionId);
  assert.equal(first.canvasReference.source, 'First report');
  assert.deepEqual(first.canvasReference.tests, []);
  const plan = JSON.parse(first.tasks.at(-1).input).leadReview;
  const checks = repeatComparison(plan.assignments, plan.experiment);
  const choice = { repeat: 'timing', vary: 'order', change: 'Pause between taps.', recommendation: 1,
    rationale: checks.format.properties.rationale.enum[0] };
  for (const invalid of [{ vary: 'listen for a ping' }, { change: 'Add a sound.' }, { watchFor: 'Invent a signal.' }]) {
    assert.throws(() => checks.proposal(JSON.stringify({ ...choice, ...invalid })), /only listed/u);
  }
  assert.equal(await worker.tick(), false);
  assert.deepEqual(first.tasks.map(task => task.specialist), ['QA & Playtest Lead', 'Gameplay Designer',
    'Playability Specialist', 'Main Studio Agent']);
  await post(location + '/authorize', { mode: 'yolo', reviewed: first.reviewKey });
  for (let i = 0; i < 8; i++) { await worker.tick(); await runner.stop(); }
  const { complete, tasks } = mission(location);
  assert.ok(complete, JSON.stringify(tasks.map(task => [task.run_state, task.answer?.slice(0, 90)])));
  if (model) for (const task of tasks) {
    assert.equal(task.model_provider, 'OpenBot transport / Ollama');
    t.diagnostic(task.specialist + ' · ' + task.answer.slice(0, 200));
  }
  const chat = await (await send(base + '/canvas/feed')).json();
  assert.ok(chat.posts.includes(path + '#first-review') && chat.posts.includes(fields.observation));
  for (const task of tasks) {
    assert.ok(task.answer.includes(fields.detail));
    assert.doesNotMatch(task.answer, /\bping\b/iu);
  }
  for (const option of JSON.parse(tasks.at(-1).lead_proposal).options) assert.ok(option.goal.includes(fields.detail));
  assert.doesNotMatch(JSON.stringify([packets, tasks, chat.posts]), /Private (title|summary|check|steps|expectation|review)|viewer&gt;|<viewer>/iu);
  assert.equal(packets[2].delegatedTask.previous.text, tasks[1].answer.slice(0, 1600));
  const proposal = location + '/tasks/' + tasks.at(-1).id + '/proposal';
  const chosen = await post(proposal, { option: '1' });
  const trial = base + '/canvas?check=' + mission(chosen).id;
  const updated = await (await send(path)).text();
  assert.ok(updated.includes(trial) && updated.includes(location + '#task-' + tasks[2].id));
  if (screen) {
    await screen.goto(origin + path);
    await screen.getByText('Latest handoffs · First light').tap();
    assert.ok((await screen.locator('#first-review').innerText()).includes('Gameplay Designer'));
    assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await screen.getByRole('link', { name: 'Try on First light' }).tap();
    await screen.waitForURL(origin + trial);
    const game = screen.frameLocator('iframe[title="Play First light"]');
    await game.getByRole('button', { name: 'Reset' }).tap();
    assert.equal(await game.locator('output').innerText(), 'Lamp dark');
  }
  const returned = await post(trial, { scopeId, requestId: randomUUID(), intent: 'observe',
    observed: 'Lamp stays dark.', changed: 'Still dark after a pause.' });
  assert.equal(mission(returned).state, 'draft');
  assert.equal(mission(returned).canvasReference.revisionId, revisionId);
  assert.ok((await (await send(path)).text()).includes(`href="${returned}">Review my observations`));
  assert.equal((await send(updates, { id: randomUUID(), note: 'Unrequested reply.' })).status, 404);
  assert.equal(store.workbench.details(project, id).retests.length, 0);

  const observationId = mission(returned).id;
  const change = { intent: 'change', requestId: randomUUID(), brief: 'Keep the light on after the second tap.', observation: observationId };
  assert.equal((await send(trial, { ...change, observation: mission(chosen).id })).status, 409);
  assert.equal(store.canvasNote(project, change.requestId), undefined);
  const note = await post(trial, change);
  assert.equal(note, base + '/canvas?note=' + change.requestId);
  assert.equal(await post(trial, change), note);
  const binding = store.canvasNote(project, change.requestId);
  assert.equal(binding.revision_id, revisionId);
  assert.ok(binding.body.endsWith(change.brief));
  assert.doesNotMatch(binding.body, /Private|Still dark/u);
  assert.equal((await send(trial, { ...change, brief: 'Different change.' })).status, 409);
  assert.equal(await worker.tick(), false);
  await writeFile(join(mediaRoot, 'radio', 'index.html'), `<!doctype html><button>Reset</button><output>Ready</output>
    <script>document.querySelector('button').onclick=()=>document.querySelector('output').value='Lamp on';</script>`);
  const candidate = await webBuilds.attach('radio', build => store.addRevision(project,
    { label: 'Light restored', destination: 'browser', notes: 'Private correction.' }, null, null, build));
  const retest = trial + '&candidate=' + candidate + '&observation=' + observationId;
  const old = await (await send(trial)).text();
  assert.ok(old.includes('Still dark after a pause.') && old.includes(note) && old.includes('Light restored'));
  assert.equal((await send(trial + '&candidate=' + later)).status, 409);
  assert.equal((await send(trial + '&candidate=' + revisionId)).status, 409);
  assert.equal((await send(trial + '&candidate=' + candidate + '&observation=' + mission(chosen).id)).status, 409);
  assert.equal((await send(retest + '&moment=0')).status, 400);
  assert.equal((await send(retest, change)).status, 400);
  assert.equal((await send(retest.replace(project, other))).status, 404);
  const verdict = { intent: 'retest', requestId: randomUUID(), result: 'passed', notes: 'Two taps left the lamp on.' };
  if (screen) {
    await screen.goto(origin + trial);
    await screen.getByText('Repeat this check on a later version').tap();
    await screen.getByLabel('Version to retest').selectOption(candidate);
    await screen.getByRole('button', { name: 'Open retest' }).tap();
    await screen.waitForURL(url => url.searchParams.get('candidate') === candidate && url.searchParams.get('observation') === observationId);
    const panel = screen.getByRole('region', { name: 'Creator retest' });
    assert.ok((await panel.innerText()).includes('Still dark after a pause.'));
    const game = screen.frameLocator('iframe[title="Play Light restored"]');
    await game.getByRole('button', { name: 'Reset' }).tap();
    await game.getByRole('button', { name: 'Reset' }).tap();
    assert.equal(await game.locator('output').innerText(), 'Lamp on');
    assert.equal(await panel.getByLabel('Result').inputValue(), '');
    await panel.getByLabel('What happened on Light restored?').fill(verdict.notes);
    await panel.getByLabel('Result').selectOption('passed');
    verdict.requestId = await panel.locator('[name=requestId]').inputValue();
    await panel.getByRole('button', { name: 'Save creator retest' }).tap();
    await screen.waitForURL(origin + trial + '&saved=' + verdict.requestId);
    assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await screen.getByRole('link', { name: 'Retest history' }).tap();
    await screen.getByRole('link', { name: 'Reopen creator retest' }).tap();
    await screen.waitForURL(origin + trial + '&saved=' + verdict.requestId);
    await panel.getByRole('link', { name: 'Review for release' }).tap();
    await screen.waitForURL(origin + path + '/release?revision=' + candidate + '&retest=' + verdict.requestId);
    assert.equal(await screen.getByRole('link', { name: 'Reopen the passing check' }).getAttribute('href'),
      trial + '&saved=' + verdict.requestId);
    assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  const saved = await post(retest, verdict);
  assert.equal(saved, trial + '&saved=' + verdict.requestId);
  assert.equal(await post(retest, verdict), saved);
  assert.equal((await send(retest, { ...verdict, result: 'failed' })).status, 409);
  assert.equal((await send(saved, verdict)).status, 400);
  assert.equal((await send(saved + '&candidate=' + candidate)).status, 400);
  assert.equal((await send(retest, { ...verdict, requestId: randomUUID(), result: '' })).status, 400);
  assert.equal((await send(saved.replace(project, other))).status, 404);
  await post(trial, { scopeId, requestId: randomUUID(), intent: 'observe',
    observed: 'Another attempt.', changed: 'A different observation.' });
  const replay = await (await send(saved)).text();
  assert.ok(replay.includes('Still dark after a pause.') && replay.includes(verdict.notes));
  assert.doesNotMatch(replay.split('aria-label="Creator retest"')[1].split('</section>')[0], /Another attempt|Draft a team follow-up/u);
  const history = store.workbench.details(project, id).retests;
  assert.deepEqual(history.map(r => [r.kind, r.check_id, r.revision_id, r.result]), [['manual', mission(chosen).id, candidate, 'passed']]);
  store.workbench.retest(project, id, { revisionId: candidate, result: 'failed', notes: 'The lamp stayed dark on another attempt.' });
  assert.equal((await send(base + '/revisions/' + candidate + '/review', { retestFindingId: id, retestId: verdict.requestId,
    reviewer: 'QA', decision: 'accepted', evidence: 'Old retest.' })).status, 409);
  assert.doesNotMatch(await (await send(saved)).text(), /Review for release/u);
  assert.equal((await send(updates)).status, 404);
  assert.equal(await worker.tick(), false);
  recovery.verify = async (restored, builds) => {
    const check = restored.missions.teamChecks.open(project, history[0].check_id);
    const receipt = restored.teamRetests.saved(project, check, verdict.requestId);
    assert.deepEqual([check.reference.revisionId, receipt.candidate, receipt.observation.id, receipt.notes],
      [revisionId, candidate, observationId, verdict.notes]);
    assert.deepEqual(restored.canvasNote(project, change.requestId).teamCheck, { id: check.id, observation: observationId });
    for (const version of [revisionId, candidate]) await builds.verify(restored.revisionWebBuild(project, version).build);
    t.diagnostic('Reopened the linked direction, exact observation, manual verdict and both verified builds after relocation.');
  };
});

test('a repeat report gets a private team comparison tied to the checked revision', { timeout: 600_000 }, async t => {
  const model = process.env.GAMEBRAIN_TEST_REPEAT_OPENBOT;
  const packets = [];
  const { fixture, attempts } = reportCrewFixture();
  const { store, runner, worker, send, post, origin, screen, mediaRoot, webBuilds } = await crewStudio(t, { model, delegate: true, fixture, packets });
  const session = await store.community.register({ handle: 'private-listener', password: 'A synthetic test passphrase.' }, origin);
  const account = store.community.viewer(origin, session.split(';')[0]).id;
  const project = store.createProject({ media: 'game', title: 'Radio', creator: 'Studio', description: 'Tap to reset a radio signal.' });
  const base = '/studio/projects/' + project;
  function publish(label) {
    const revision = store.addRevision(project, { label, destination: 'external', url: 'https://example.test/', notes: 'Test game.' });
    store.review(project, revision, { decision: 'accepted', reviewer: 'QA', evidence: 'Private review.' });
    return { revision, release: store.publish(project, revision) };
  }
  const initial = publish('First');
  const feedback = store.addFeedback(initial.release, { note: 'Private original.', updates: 'yes' }, account);
  const finding = id => store.workbench.addFeedbackFinding(project, id, {
    title: 'Private title', observed: 'Private observation', expected: 'Private expectation'
  });
  const original = finding(feedback);
  await mkdir(join(mediaRoot, 'radio'));
  await writeFile(join(mediaRoot, 'radio', 'index.html'), `<!doctype html><button>Reset</button><output>Ready</output>
    <script>let taps = 0;document.querySelector('button').onclick = () => {
      document.querySelector('output').value = ++taps === 2 ? 'Lamp dark' : 'Listening';
    };</script>`);
  const revision = await webBuilds.attach('radio', data => store.addRevision(project,
    { label: 'Second', destination: 'browser', notes: 'A radio signal.' }, null, null, data));
  store.review(project, revision, { decision: 'accepted', reviewer: 'QA', evidence: 'Private review.' });
  const release = store.publish(project, revision);
  const record = result => store.workbench.retest(project, original, { result, revisionId: revision, notes: 'Private check.' });
  record('passed');
  store.feedbackFollowups.send(project, feedback, { id: randomUUID(), releaseId: release, note: 'Private reply.' });
  store.feedbackFollowups.respond(account, feedback, release, { result: 'persists', note: 'Private repeat.' });
  const followup = store.projectDetails(project).feedback.find(row => row.previous_report === feedback);
  const id = finding(followup.id);
  const path = base + '/workbench/' + id;
  const route = path + '/repeat-review';
  const scopeId = store.missions.saveScope(project, { workspace: await realpath('.'), mode: 'yolo',
    actions: ['plan', 'test'], agentIds: [studioLead.id, specialistConsultant.id, ...(screen ? [browserQaSpecialist.id] : [])] });
  const check = () => store.workbench.repeatReview(project, id)?.checkId;
  const observation = 'The lamp stays dark. Can we distinguish a missed tap from a late lamp?';
  const actionToRepeat = 'Tap reset twice in quick succession.';
  const fields = { requestId: randomUUID(), scopeId, observation, actionToRepeat, checkId: check() };
  assert.ok(fields.checkId);
  assert.equal((await send(base + '/workbench/' + original + '/repeat-review', fields)).status, 409);
  assert.equal((await send(route, { ...fields, scopeId: randomUUID() })).status, 409);
  assert.equal((await send(route, { ...fields, observation: '  ' })).status, 400);
  assert.equal((await send(route, { ...fields, actionToRepeat: '' })).status, 400);
  record('failed');
  assert.equal(check(), undefined);
  record('passed');
  assert.equal((await send(route, fields)).status, 409);
  fields.checkId = check();
  publish('Third');
  assert.equal(store.missions.list(project).length, 0);
  const firstTap = browserQaPlan({ profile: 'phone', plan: 'expect text output | Ready\ntap button\nexpect text output | Listening' });
  async function runQa(missionId) {
    const run = () => store.missions.details(project, missionId);
    assert.equal(run().state, 'draft');
    assert.equal(await worker.tick(), false);
    assert.deepEqual(JSON.parse(run().tasks[0].input).browserQa.steps, firstTap.steps);
    await post(base + '/missions/' + missionId + '/authorize', { mode: 'yolo', reviewed: run().reviewKey });
    for (let i = 0; i < 2; i++) { await worker.tick(); await runner.stop(); }
    const report = store.browserQaJobs.get(project, run().tasks[0].delivery_id);
    assert.equal(report.outcome, 'passed');
    assert.equal(report.revisionId, revision);
    assert.equal(report.reported_finding_id, id);
    return report.id;
  }
  if (screen) {
    const baseline = store.missions.draftBrowserQa(project, { revisionId: revision, findingId: id, reproduce: true, ...firstTap });
    fields.checkId = await runQa(baseline);
    assert.equal(check(), fields.checkId);
    await screen.goto(origin + path);
    const review = screen.locator('#repeat-review');
    await review.locator('summary').tap();
    const summary = review.getByLabel('Your summary for the team');
    await review.getByLabel('Action to repeat').fill(actionToRepeat);
    assert.equal(await summary.inputValue(), '');
    await summary.fill(observation);
    fields.requestId = await review.locator('[name=requestId]').inputValue();
    assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await review.getByRole('button', { name: 'Draft team discussion' }).tap();
    await screen.waitForURL('**/missions/*');
  }
  const location = await post(route, { ...fields, 'role-editor': 'yes', delegate: 'film' });
  assert.equal(await post(route, fields), location);
  if (screen) assert.equal(new URL(screen.url()).pathname, location);
  assert.equal((await send(route, { ...fields, observation: 'Changed.' })).status, 409);
  const discussion = () => store.missions.details(project, location.split('/').at(-1));
  assert.equal(discussion().state, 'draft');
  assert.equal(discussion().canvasReference.revisionId, revision);
  assert.equal(discussion().workbenchFinding.finding_id, id);
  assert.equal(await worker.tick(), false);
  assert.deepEqual(discussion().tasks.map(task => task.specialist), [
    'QA & Playtest Lead', 'Gameplay Designer', 'Playability Specialist', 'Main Studio Agent'
  ]);
  await post(location + '/authorize', { mode: 'yolo', reviewed: discussion().reviewKey });
  for (let i = 0; i < 8; i++) { await worker.tick(); await runner.stop(); }
  const { complete, tasks } = discussion();
  assert.equal(complete, true, JSON.stringify(tasks.map(task => [task.run_state, task.last_error, task.answer?.slice(0, 120)])));
  assert.equal(packets[2].delegatedTask.previous.text, tasks[1].answer.slice(0, 1600));
  assert.deepEqual(packets[3].canvasReply.replies.map(item => item.text), tasks.slice(0, 3).map(task => adviceExcerpt(task.answer, 1600).body));
  assert.ok(packets.every(packet => packet.canvasReference.revisionId === revision && JSON.stringify(packet).includes(observation)));
  const chat = await (await send(base + '/canvas/feed')).json();
  assert.ok(chat.posts.includes(observation) && chat.posts.includes(path + '#repeat-review'));
  assert.doesNotMatch(JSON.stringify([packets, tasks, chat.posts]), /Private (title|observation|expectation|original|repeat|check|reply|review)|private-listener/iu);
  if (model) for (const task of tasks) {
    assert.equal(task.model_provider, 'OpenBot transport / Ollama');
    t.diagnostic(task.specialist + ' · ' + task.answer.slice(0, 320));
  }
  const planner = tasks.at(-1);
  if (!model) assert.equal(attempts(), 2);
  assert.doesNotMatch(planner.answer, /Keep the same device and$/u);
  const options = JSON.parse(planner.lead_proposal).options;
  for (const option of options) {
    assert.ok(option.goal.startsWith(actionToRepeat));
    assert.ok(option.tasks[0].instructions.includes(actionToRepeat));
    assert.deepEqual(option.tasks.map(task => task.action), ['plan']);
  }
  if (model) t.diagnostic(options.map(option => option.goal).join('\n'));
  const next = await post(location + '/tasks/' + planner.id + '/proposal', { option: '0' });
  const draft = store.missions.details(project, next.split('/').at(-1));
  assert.equal(draft.state, 'draft');
  assert.equal(draft.workbenchFinding.finding_id, id);
  assert.equal(await worker.tick(), false);
  const page = await (await send(path)).text();
  assert.ok(page.includes(location + '#checks-' + planner.id) && page.includes(next));
  assert.doesNotMatch(await (await send(location)).text(), /Propose a code change/u);
  if (screen) {
    await screen.goto(origin + path);
    await screen.getByRole('link', { name: 'Compare both checks' }).tap();
    await screen.waitForURL(origin + location + '#checks-' + planner.id);
    assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  const trial = base + '/canvas?check=' + draft.id;
  assert.ok((await (await send(next)).text()).includes(trial));
  const trialPage = await send(trial);
  assert.equal(trialPage.status, 200);
  assert.match(await trialPage.text(), /Play Second/u);
  const other = store.createProject({ title: 'Elsewhere', media: 'film', description: 'A different place.', creator: 'Studio' });
  assert.equal((await send(trial.replace(project, other))).status, 404);
  assert.equal((await send(base + '/canvas?check=' + discussion().id)).status, 404);
  assert.equal((await send(trial + '&revision=' + initial.revision)).status, 400);
  const returned = { intent: 'observe', requestId: randomUUID(), scopeId, observed: 'The lamp stayed dark after two taps.' };
  for (const [bad, status] of [[{ observed: ' ' }, 400], [{ changed: 'Unrequested' }, 400],
    [{ scopeId: randomUUID() }, 409], [{ reportId: randomUUID() }, 409]]) {
    assert.equal((await send(trial, { ...returned, ...bad })).status, status);
  }
  if (screen) {
    await screen.goto(origin + next);
    await screen.getByRole('link', { name: 'Try this check on Canvas' }).tap();
    assert.equal(await screen.locator('[data-latest], [data-working], [aria-label="Revision source"]').count(), 0);
    const panel = screen.locator('.lc-check');
    await panel.getByText('Replay the saved browser test', { exact: true }).tap();
    const replay = { intent: 'replay', scopeId, requestId: await panel.locator('details [data-trial] [name=requestId]').inputValue() };
    await panel.getByRole('button', { name: 'Draft browser replay' }).tap();
    const link = panel.locator('details [role=status] a');
    await link.waitFor();
    const run = await post(trial, replay);
    assert.equal(await link.getAttribute('href'), run);
    const repeatId = await runQa(run.split('/').at(-1));
    assert.notEqual(repeatId, fields.checkId);
    const heartbeat = screen.waitForResponse(response => response.url() === origin + base + '/canvas/feed' &&
      response.request().headers()['x-canvas-screening']);
    await screen.reload();
    const feed = await heartbeat;
    assert.equal(feed.request().headers()['x-canvas-revision'], revision);
    assert.equal(feed.headers()['x-canvas-expired'], undefined);
    assert.equal(await panel.getByLabel('Include the script result above').isChecked(), false);
    const game = screen.frameLocator('iframe[title="Play Second"]');
    for (let i = 0; i < 2; i++) await game.getByRole('button', { name: 'Reset' }).tap();
    assert.equal(await game.locator('output').innerText(), 'Lamp dark');
    const summary = screen.getByLabel('What happened the first time?');
    await summary.fill(returned.observed);
    const form = panel.locator('form').filter({ has: screen.locator('[name=observed]') });
    returned.requestId = await form.locator('[name=requestId]').inputValue();
    await screen.locator('[data-restart]').tap();
    await game.getByText('Ready').waitFor();
    assert.equal(await summary.inputValue(), returned.observed);
    await screen.getByRole('button', { name: 'Draft a team follow-up' }).tap();
    await form.locator('[role=status] a').waitFor();
    assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  const review = await post(trial, { ...returned, 'role-editor': 'yes', revisionId: initial.revision });
  assert.equal(await post(trial, returned), review);
  assert.equal((await send(trial, { ...returned, observed: 'Different.' })).status, 409);
  const report = () => store.missions.details(project, review.split('/').at(-1));
  assert.equal(report().state, 'draft');
  assert.deepEqual(report().tasks.map(task => task.specialist), tasks.map(task => task.specialist));
  assert.equal(report().workbenchFinding.finding_id, id);
  assert.equal(report().canvasReference.revisionId, revision);
  assert.deepEqual(report().canvasReference.tests, []);
  assert.match(report().canvasQuestion.source.body, /Tap reset twice/u);
  assert.equal(await worker.tick(), false);
  await post(review + '/authorize', { mode: 'yolo', reviewed: report().reviewKey });
  for (let i = 0; i < 8; i++) { await worker.tick(); await runner.stop(); }
  assert.ok(report().complete, JSON.stringify(report().tasks.map(task => [task.run_state, task.answer?.slice(0, 95)])));
  assert.equal(packets.length, 8);
  assert.equal(packets[6].delegatedTask.previous.text, report().tasks[1].answer.slice(0, 1600));
  assert.ok(packets.slice(4).every(packet => JSON.stringify(packet).includes(returned.observed) &&
    packet.canvasReference.revisionId === revision));
  assert.doesNotMatch(JSON.stringify(packets), /private-listener|Private (observation|repeat|expectation|check|original)/iu);
  assert.ok((await (await send(base + '/canvas/feed')).json()).posts.includes(trial));
  if (model) t.diagnostic(report().tasks.at(-1).answer.slice(0, 280));
  record('failed');
  if (screen) assert.equal(check(), store.missions.teamChecks.recent(project, store.missions.teamChecks.open(project, draft.id)).result.id);
  else assert.doesNotMatch(await (await send(path)).text(), /id="repeat-review"/u);
  assert.equal(store.workbench.details(project, id).retests.length, 0);
  assert.equal(store.feedbackFollowups.viewerThread(account, followup.id).updates.length, 0);
});

const firstMove = { move: 'Tap Turn.', response: 'The ferry faces the pier.', check: 'Look for the pier beacon.' };
const gameAdvice = { gesture: 'Tap', target: 'Turn.', response: firstMove.response, check: firstMove.check };
function gameCompletion(extra = {}) {
  return { complete: true, message: { role: 'assistant', content: JSON.stringify({
    title: 'Night Ferry', action: 'Turn', goal: 'Land at the pier',
    css: '#scene{position:fixed;inset:0;background:navy;height:140vh}button{display:none}',
    play: "return turn ? 'At the pier' : 'Offshore';", ...extra
  }) } };
}
test('the guided game owns the controls and rejects broken scripts and extra script elements', () => {
  assert.throws(() => guidedGame(gameCompletion({ play: 'return (;' })), /syntax/u);
  assert.throws(() => guidedGame(gameCompletion({ play: 'return document.getElementById("scene").innerText;' })));
  assert.throws(() => guidedGame(gameCompletion({ play: 'return document.querySelector("#boat").innerText;' })));
  assert.match(guidedGame(gameCompletion({ play: 'scene.innerHTML="<b>Ready</b>"; return scene.querySelector("b").innerText;' })), /Ready/u);
  assert.throws(() => guidedGame(gameCompletion({ play: 'return 1;</script><script type="text/javascript">oops' })));
  assert.throws(() => guidedGame(gameCompletion({ css: '</style><script src="extra.js"></script>' })));
  assert.match(guidedGame(gameCompletion({ title: '<script>', action: '<input>' })), /&lt;script&gt;/u);
});
test('a phone status typo gives the developer exact words only when unique in the saved play function', async () => {
  const play = "return turn ? 'At the pier.' : 'Offshore';";
  async function repair(extra = {}, observedText = 'At the pier.') {
    const html = guidedGame(gameCompletion({ play, ...extra }));
    const file = { path: 'index.html', bytes: Buffer.byteLength(html), sha256: createHash('sha256').update(html).digest('hex') };
    const build = { files: [file], bytes: file.bytes, id: randomUUID(), modelTrial: { digest: 'a'.repeat(64) } };
    const firstFailed = { operation: 'expect text', selector: '#status', value: 'At the pier' };
    const input = prototypeRepairInput({ build, report: { firstFailed, observedText, outcome: 'failed', passed: 1 },
      replay: { steps: [{ operation: 'tap', selector: '#action' }, firstFailed] }, attempt: 1, tried: [] });
    return readPrototypePatch({ archiveChunks: () => [Buffer.from(html)] }, input);
  }
  const patch = await repair();
  const hint = 'Use "At the pier." for before';
  assert.ok(patch.messages[1].content.includes(hint));
  assert.deepEqual(patch.format.properties.before.enum, ['At the pier.']);
  assert.deepEqual(patch.format.properties.after.enum, ['At the pier']);
  const apply = (before, after = 'At the pier') => patch.apply({ complete: true, message: { role: 'assistant', content: JSON.stringify({
    before, after, summary: 'Correct punctuation.', check: 'Tap once and read the status.' }) } });
  assert.equal(apply('At the pier.').html, guidedGame(gameCompletion()));
  assert.throws(() => apply('At the pier!'), /exactly once/u);
  assert.throws(() => apply('At the pier.', 'at the pier.'), /displayed status wording/u);
  for (const other of [await repair({ goal: 'At the pier.' }), await repair({ play: "return 'Wait';" }),
    await repair({}, 'Offshore')]) {
    assert.ok(!other.messages[1].content.includes(hint));
    assert.equal(other.format, undefined);
  }
});

test('a label-only direction identifies one saved button and leaves gameplay out of the change', async () => {
  async function review(note, action = 'Turn') {
    const html = guidedGame(gameCompletion({ action }));
    const file = { path: 'index.html', bytes: Buffer.byteLength(html), sha256: createHash('sha256').update(html).digest('hex') };
    const build = { files: [file], id: randomUUID(), bytes: file.bytes, modelTrial: { digest: 'a'.repeat(64) } };
    const revisionId = randomUUID();
    const trial = prototypeEditInput({}, { revisionId, build, note },
      { style: 'custom', target: 'code', sourceId: revisionId, sourceSha256: file.sha256 });
    return readPrototypeEdit({ archiveChunks: () => [Buffer.from(html)] }, trial);
  }
  const note = 'Only edit the label on #reset. Use Play again.';
  const patch = await review(note);
  assert.deepEqual(patch.format.properties.before.enum, ['>Restart</button>']);
  const apply = (before, after) => patch.apply({ complete: true, message: { role: 'assistant', content: JSON.stringify({
    before, after, summary: 'Rename the control.', check: 'Check the button.' }) } });
  assert.equal(apply('>Restart</button>', '>Play again</button>').html,
    guidedGame(gameCompletion()).replace('>Restart</button>', '>Play again</button>'));
  assert.throws(() => apply('>Turn</button>', '>Play again</button>'), /only the label/u);
  assert.throws(() => apply('>Restart</button>', '><b>Again</b></button>'), /only the label/u);
  for (const other of [await review(note, 'Restart'), await review(note + ' Keep #action.'),
    await review('Update the label only after #action is pressed.')]) assert.equal(other.format, undefined);
});

const twoShots = {
  opening: { title: 'Inside the lift', picture: 'Hold on the dim button panel.', notes: 'Let the motor stop.' },
  next: { title: 'Outside', picture: 'Cut wide as the doors part.', notes: 'Ring the bell one beat early.' }
};
test('a first move reaches each game style without replacing the style or expanding its retry policy', () => {
  for (const style of ['story', 'three', 'courier', 'custom']) {
    const idea = 'Steer a ferry.';
    const direction = { ...firstMove, title: 'Line up', specialist: 'Gameplay Designer' };
    const plain = prototypeInput({}, idea, style);
    const guided = prototypeInput({}, idea, style, '', {}, direction);
    assert.notEqual(guided.promptSha256, plain.promptSha256);
    for (const text of [idea, firstMove.move, firstMove.response, firstMove.check]) {
      assert.ok(guided.messages[1].content.includes(text));
    }
    if (style !== 'custom') assert.deepEqual(guided.format, plain.format);
    if (style === 'story') {
      const withTeam = prototypeInput({}, idea, style, '', {}, direction, true);
      assert.equal(withTeam.format.properties.turns.items.properties.advance.maxLength, undefined);
      assert.doesNotMatch(withTeam.messages[1].content,/Button wording/);
      assert.match(withTeam.messages[1].content,/Line up/);
      assert.notEqual(withTeam.promptSha256, guided.promptSha256);
    }
    assert.equal(Boolean(guided.guidedCustom), style === 'custom');
    assert.equal(matchesPrototypePrompt(plain, guided), false);
    assert.equal(matchesPrototypePrompt(guided, { ...guided, firstPromptSha256: plain.promptSha256 }), false);
  }
});
test('a production handoff has creative fields only and requires distinct work', () => {
  const film = productionRequest('film');
  const game = productionRequest('game');
  assert.throws(() => game.read(JSON.stringify({ ...gameAdvice, response: firstMove.move })));
  assert.throws(() => game.read(JSON.stringify({ ...gameAdvice, target: '' })));
  assert.throws(() => game.read(JSON.stringify({ ...gameAdvice, gesture: 'Run code' })));
  assert.throws(() => film.read(JSON.stringify({ ...twoShots, next: twoShots.opening })));
  assert.throws(() => film.read(JSON.stringify({ ...twoShots, next: { ...twoShots.next, picture: '' } })));
  assert.deepEqual(game.read(JSON.stringify({ ...gameAdvice, steps: ['tap button'] })).data.productionHandoff,
    { kind: 'game', ...firstMove });
  assert.deepEqual(film.read(JSON.stringify({ ...twoShots, opening: { ...twoShots.opening, videoId: randomUUID() } })).data.productionHandoff,
    { kind: 'film', shots: Object.values(twoShots) });
});

async function checkCoaching({ store, post, send, project, pair, origin, screen, run, packets, noteId }) {
  const id = pair.split('/').at(-1);
  const saved = store.comparisons.get(project, id);
  const study = store.missions.comparisonGuide(project, saved);
  const film = study.evidence.kind === 'film';
  assert.equal(study.noteId, noteId);
  if (film && !process.env.GAMEBRAIN_TEST_GUIDE_OPENBOT) {
    assert.equal(study.evidence.originalMs, 1250);
    assert.equal(study.evidence.candidateMs, 850);
    assert.equal(study.evidence.shiftMs, -400);
  }
  if (!film && screen) {
    assert.equal(study.evidence.sameSteps, true);
    assert.deepEqual(study.evidence.tests.map(t => t.passed), [9, 9]);
    assert.equal(study.evidence.revisedPlan.move, 'Tap Turn to pier.');
  }
  const url = pair + '/guide';
  const fields = { requestId: randomUUID(), signature: study.signature, scopeId: store.missions.scope(project).id };
  assert.equal((await send(url, { ...fields, signature: 'stale' })).status, 409);
  assert.equal((await send(url, { ...fields, scopeId: randomUUID() })).status, 409);
  if (screen) {
    const panel = screen.locator('#compare-coach');
    assert.equal(await panel.locator('a').first().getAttribute('href'), pair.split('/comparisons')[0] + '/canvas?note=' + noteId);
    const controls = panel.locator('.compare-switch button');
    for (const i of [0, 1, 0]) {
      await controls.nth(i).tap();
      const side = panel.locator('figure').nth(i);
      assert.ok(await side.isVisible());
      assert.ok(!await panel.locator('figure').nth(1 - i).isVisible());
      if (film) {
        const video = side.locator('video');
        await screen.waitForFunction(index => !document.querySelectorAll('figure video')[index].paused, i);
        assert.equal(await panel.locator('video').nth(1 - i).evaluate(v => v.paused), true);
        const stamp = i ? study.evidence.candidateMs ?? 0 : study.evidence.originalMs;
        assert.equal(Number(await video.getAttribute('data-time')), stamp);
        assert.ok(await video.evaluate(v => v.currentTime) >= Math.max(stamp / 1000 - 1.05, 0));
      } else {
        assert.ok((await side.locator('img').getAttribute('src')).includes(study.frames[i].id));
        await side.locator('img').evaluate(img => img.decode());
      }
      assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    }
    fields.requestId = await panel.locator('[name=requestId]').inputValue();
    await panel.getByRole('button', { name: 'Draft team discussion' }).tap();
    await screen.waitForURL('**/missions/*');
  }
  const location = await post(url, fields);
  const details = () => store.missions.details(project, location.split('/').at(-1));
  assert.equal(await post(url, fields), location);
  assert.equal((await send(url, { ...fields, signature: 'changed' })).status, 409);
  assert.equal(details().state, 'draft');
  assert.deepEqual(details().tasks.map(t => t.specialist), study.crew);
  assert.ok((await (await send(location)).text()).includes(pair + '#compare-coach'));
  assert.equal((await send(location + '/tasks/' + details().tasks[0].id + '/remove', {})).status, 409);
  const count = packets.length;
  await post(location + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
  await run(3);
  assert.ok(details().complete, JSON.stringify(details().tasks.map(t => [t.run_state, t.last_error, t.answer?.slice(0, 160)])));
  const answers = details().tasks.map(t => t.answer);
  const discussion = packets.slice(count);
  assert.equal(discussion.length, 3);
  if (film) {
    for (const answer of answers) assert.match(answer, /^Studio exercise · .+\?$/u);
    assert.doesNotMatch(JSON.stringify([answers, discussion]), /character looks up/iu);
  }
  assert.doesNotMatch(JSON.stringify([answers, discussion]), /Play at 1000 ms/u);
  for (const packet of discussion) {
    assert.deepEqual(packet.comparison, study.evidence);
    assert.equal(packet.missionGoal, saved.criterion);
    assert.doesNotMatch(JSON.stringify(packet), /A later idea|replace the bell|manifestSha256|filename|sha256/iu);
    assert.ok(!JSON.stringify(packet).includes(noteId));
  }
  assert.equal(discussion[1].priorHandoff, answers[0].slice(0, 1500));
  assert.deepEqual(discussion[2].specialistReports.map(t => t.report), answers.slice(0, 2).map(a => a.slice(0, 900)));
  assert.equal(store.comparisons.get(project, id).verdict, null);
  if (screen) {
    await screen.goto(origin + pair + '#compare-coach');
    assert.equal(await screen.locator('.compare-lesson > p').textContent(), answers[2]);
    const verdict = screen.locator('#comparison-verdict');
    assert.equal(await verdict.count(), 1);
    const draft = verdict.locator('[name=observations]');
    await draft.fill('I want to check this once more.');
    const replay = screen.locator('#compare-coach .compare-switch button').last();
    await replay.focus();
    await replay.press('Enter');
    assert.equal(await replay.evaluate(button => document.activeElement === button), true);
    assert.equal(await replay.getAttribute('aria-pressed'), 'true');
    if (!film) {
      const player = screen.frameLocator('#compare-coach iframe');
      assert.equal(await screen.locator('iframe').count(), 0);
      await screen.getByRole('button', { name: 'Play here' }).tap();
      assert.equal(await screen.locator('iframe').count(), 1);
      assert.equal(await screen.locator('iframe').getAttribute('sandbox'), 'allow-scripts allow-pointer-lock');
      await screen.locator('#compare-coach iframe').waitFor({ state: 'visible' });
      assert.equal(await player.locator('#action').innerText(), 'Turn to pier');
      const action = await player.locator('#action').boundingBox();
      assert.ok(action.y >= 0 && action.y + action.height <= screen.viewportSize().height);
      await player.locator('#action').tap();
      assert.equal(await player.locator('#status').innerText(), 'At the pier');
      await replay.tap();
      assert.equal(await player.locator('#moves').innerText(), '1');
      await screen.locator('#compare-coach .compare-switch button').first().tap();
      assert.equal(await screen.locator('iframe').count(), 1);
      await screen.locator('#compare-coach iframe').waitFor({ state: 'visible' });
      assert.equal(await player.locator('#moves').innerText(), '0');
      assert.notEqual(await player.locator('#action').innerText(), 'Turn to pier');
      await player.locator('#action').tap();
      assert.equal(await player.locator('#status').innerText(), 'At the pier');
      await screen.getByRole('button', { name: 'Show test frame' }).tap();
      assert.equal(await screen.locator('iframe').count(), 0);
      assert.ok(await screen.locator('#compare-coach figure img').first().isVisible());
    }
    await screen.getByRole('link', { name: 'Record a preference' }).tap();
    await screen.waitForFunction(() => {
      const advice = document.querySelector('#comparison-advice').getBoundingClientRect();
      const choice = document.querySelector('#comparison-verdict select').getBoundingClientRect();
      return advice.top >= -1 && choice.bottom <= innerHeight;
    });
    await screen.locator('.compare-lesson summary').tap();
    assert.equal(await screen.locator('.compare-lesson details .prose').count(), 2);
    assert.equal(await draft.inputValue(), 'I want to check this once more.');
    assert.equal(await verdict.locator('[name=verdict]').inputValue(), '');
    assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  if (process.env.GAMEBRAIN_TEST_GUIDE_OPENBOT) return;
  if (!film && screen) {
    const repeat = await post(pair + '/playtest', { scopeId: fields.scopeId, requestId: randomUUID(),
      profile: 'phone', plan: 'tap #action\nexpect text #moves | 1' });
    const replay = () => store.missions.details(project, repeat.split('/').at(-1));
    await post(repeat + '/authorize', { mode: 'mission', reviewed: replay().reviewKey });
    await run(2);
    assert.ok(replay().complete);
    const changed = store.missions.comparisonGuide(project, saved);
    assert.deepEqual(changed.frames.map(f => f.id), replay().tasks.map(task => task.delivery_id));
    assert.equal(changed.reviews[0].current, false);
    assert.equal(changed.evidence.tests[0].total, 2);
    const history = await (await send(location)).text();
    for (const frame of study.frames) assert.ok(history.includes('report=' + frame.id));
    for (const frame of changed.frames) assert.ok(!history.includes('report=' + frame.id));
    assert.equal((await send(url, { ...fields, requestId: randomUUID() })).status, 409);
    assert.equal(await post(url, fields), location);
    const fresh = await (await send(pair)).text();
    assert.ok(fresh.includes('Earlier evidence') && !fresh.includes(answers[2]));
    const stale = screen.locator('#comparison-verdict');
    await stale.locator('[name=verdict]').selectOption('baseline');
    await stale.getByRole('button', { name: 'Record verdict' }).tap();
    await stale.getByText(/The evidence changed/u).waitFor({ timeout: 5000 });
    assert.equal(await stale.locator('[name=observations]').inputValue(), 'I want to check this once more.');
    assert.equal(store.comparisons.get(project, saved.id).verdict, null);
  } else {
    const oldDraft = await post(url, { ...fields, requestId: randomUUID() });
    const scopeId = store.missions.saveScope(project, { workspace: await realpath('.'), mode: 'yolo',
      actions: ['plan'], agentIds: [specialistConsultant.id] });
    const old = store.missions.details(project, oldDraft.split('/').at(-1));
    assert.equal((await send(oldDraft + '/authorize', { mode: 'yolo', reviewed: old.reviewKey })).status, 409);
    assert.equal((await send(url, { ...fields, requestId: randomUUID() })).status, 409);
    const automatic = await post(url, { ...fields, scopeId, requestId: randomUUID() });
    const ready = () => store.missions.details(project, automatic.split('/').at(-1));
    assert.equal(ready().state, 'ready');
    assert.ok(ready().tasks.every(t => t.action === 'plan'));
    await run(3);
    assert.ok(ready().complete);
    assert.equal(store.comparisons.get(project, id).verdict, null);
  }
}

async function planRevision({ store, post, send, project, base, canvas, origin, screen, pair, fields, run, packets, observations, previous }) {
  const { id, baseline, candidate, criterion } = fields;
  const saved = store.comparisons.get(project, id);
  const study = store.missions.comparisonGuide(project, saved);
  const film = study.evidence.kind === 'film';
  const scopeId = store.missions.saveScope(project, { workspace: await realpath('.'), mode: 'mission',
    agentIds: [specialistConsultant.id, studioLead.id, ffmpegSpecialist.id], actions: ['plan', 'render'] });
  const message = film ? 'Give the bell room before the doors open.' : 'Show me where the ferry will turn before I tap.';
  const plan = { requestId: randomUUID(), scopeId, signature: study.signature, revisionId: candidate, message };
  const route = pair + '/plan';
  for (const change of [{ scopeId: randomUUID() }, { signature: previous === study.signature ? 'stale' : previous }, { revisionId: randomUUID() }]) {
    assert.equal((await send(route, { ...plan, ...change })).status, 409);
  }
  const before = packets.length;
  if (screen) {
    await screen.goto(origin + pair);
    const panel = screen.locator('#revision-discussion');
    await panel.locator('summary').tap();
    const messageBox = panel.locator('[name=message]');
    assert.equal(await messageBox.inputValue(), '');
    assert.equal(await panel.locator('[name=revisionId]').inputValue(), candidate);
    plan.requestId = await panel.locator('[name=requestId]').inputValue();
    await messageBox.fill(message);
    assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await panel.getByRole('button', { name: 'Draft revision discussion' }).tap();
    const draft = panel.getByRole('link', { name: /Review draft/u });
    await draft.waitFor({ timeout: 5000 });
    assert.equal(screen.url(), origin + pair);
    assert.equal(await messageBox.inputValue(), message);
    assert.equal(await draft.getAttribute('target'), '_blank');
  }
  const path = await post(route, { ...plan, delegate: 'audience', 'role-producer': 'yes' });
  assert.equal(await post(route, plan), path);
  assert.equal((await send(route, { ...plan, revisionId: baseline })).status, 409);
  const fromMission = path.split('/').at(-1);
  const mission = () => store.missions.details(project, fromMission);
  const { crew } = study;
  assert.equal(mission().state, 'draft');
  assert.deepEqual(mission().tasks.map(task => task.specialist), [crew[2], crew[0], crew[1], studioLead.name]);
  assert.ok(mission().tasks.every(task => task.action === 'plan'));
  assert.ok((await (await send(pair)).text()).includes(path));
  const time = study.evidence.candidateMs ?? null;
  const view = store.canvasQuestionView(project, fromMission);
  assert.equal(view.revision_id, candidate);
  assert.equal(view.position_ms, time);
  assert.equal((await send(canvas + '?question=' + fromMission)).status, 200);
  await post(path + '/authorize', { mode: 'mission', reviewed: mission().reviewKey });
  await run(4);
  const { complete, tasks } = mission();
  assert.ok(complete, JSON.stringify(tasks.map(task => [task.run_state, task.last_error])));
  const sent = packets.slice(before);
  assert.ok(sent[0].sourcePost.text.includes(criterion));
  assert.equal(sent[0].missionGoal, message);
  assert.ok(!JSON.stringify(sent).includes(observations));
  assert.deepEqual(sent.at(-1).canvasReply.replies.map(reply => reply.text), tasks.slice(0, -1).map(task => adviceExcerpt(task.answer, 1600).body));
  const last = tasks.at(-1);
  const options = JSON.parse(last.lead_proposal).options;
  assert.deepEqual(options.map(option => option.tasks.map(t => t.action)), [['plan'], ['plan']]);
  const discussion = await (await send(path)).text();
  assert.ok(discussion.includes(pair) && discussion.includes('Post direction on Canvas'));
  const room = canvas + '?comparison=' + id + '&revision=' + candidate + '&discussion=' + fromMission;
  const reopened = await (await send(room)).text();
  assert.ok(reopened.includes('data-discussion-done') && reopened.includes('Edit direction for option 2'));
  assert.ok(!reopened.includes(observations));
  assert.equal((await send(room.replace(candidate, baseline))).status, 404);
  for (const frame of study.frames ?? []) assert.ok(discussion.includes('report=' + frame.id));
  const feed = (await (await send(canvas + '/feed')).json()).posts;
  assert.ok(feed.includes('#direction-' + last.id + '-0') && !feed.includes(observations));
  const pick = { fromMission, fromTask: last.id, option: '0', requestId: randomUUID(),
    brief: message + (film ? ' Try a shorter pause.' : ' Highlight the destination.') };
  const other = await post(base + '/comparisons', { ...fields, id: randomUUID(), criterion: 'Check the opening again.' });
  assert.equal((await send(other + '/direction', pick)).status, 409);
  assert.equal((await send(pair + '/direction', { ...pick, fromTask: tasks[1].id })).status, 404);
  if (screen) {
    await screen.goto(origin + room);
    const summary = screen.locator('.lc-discussion [data-team-reply]');
    assert.equal(await summary.getAttribute('data-team-reply'), fromMission);
    const first = summary.getByText('Edit direction for option 1');
    await first.scrollIntoViewIfNeeded();
    await first.tap();
    const choice = summary.locator('[data-replay-edit]');
    assert.equal(await choice.locator('[name=option]').inputValue(), '0');
    assert.equal(await summary.locator('[data-replay-alternative] [name=option]').inputValue(), '1');
    assert.notEqual(await choice.locator('[name=requestId]').inputValue(), await summary.locator('[data-replay-alternative] [name=requestId]').inputValue());
    assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok((await choice.locator('[name=brief]').inputValue()).includes(options[0].goal));
    await choice.locator('[name=brief]').fill(pick.brief);
    pick.requestId = await choice.locator('[name=requestId]').inputValue();
    await choice.getByRole('button', { name: 'Save direction' }).tap();
    const resume = choice.getByRole('link', { name: /Continue with this edit/u });
    await resume.waitFor({ timeout: 5000 });
    const saved = screen.locator('[data-saved-note="' + pick.requestId + '"]');
    await saved.waitFor({ timeout: 6000 });
    assert.ok((await saved.innerText()).includes(pick.brief));
    assert.ok((await saved.innerText()).includes('Main Studio Agent · Option 1'));
    assert.equal(await saved.locator('a').first().getAttribute('href'), await resume.getAttribute('href'));
    assert.equal(screen.url(), origin + room);
    await screen.goto(origin + await resume.getAttribute('href'));
  }
  const edit = await post(pair + '/direction', { ...pick, revisionId: baseline, positionMs: '10' });
  assert.equal(edit, (film ? time === null ? canvas + '?note=' : base + '/content?note=' : base + '/prototype/') + pick.requestId);
  if (screen) assert.equal(screen.url(), origin + edit);
  assert.equal((await send(edit)).status, 200);
  assert.equal((await send(pair + '/direction', { ...pick, brief: 'Another request' })).status, 409);
  assert.equal((await send(pair + '/direction', { ...pick, option: '1' })).status, 409);
  const restored = await (await send(room)).text();
  assert.ok(restored.includes('data-saved-note="' + pick.requestId + '"') && restored.includes(pick.brief));
  assert.ok((await (await send(path)).text()).includes('data-saved-note="' + pick.requestId + '"'));
  assert.equal(store.releaseExperiment(project, pick.requestId), undefined);
  const alternative = { ...pick, option: '1', requestId: randomUUID(), brief: 'Test a different idea on a copy.' };
  await post(pair + '/direction', alternative);
  assert.deepEqual(store.reviewDirections(project, fromMission).map(d => [d.noteId, d.optionIndex]),
    [[alternative.requestId, 1], [pick.requestId, 0]]);
  if (film) {
    for (let i = 0; i < 2; i++) await post(pair + '/direction', { ...alternative, requestId: randomUUID() });
    const compact = await (await send(room)).text();
    assert.equal(compact.match(/data-saved-note=/gu)?.length, 3);
    assert.ok(compact.includes(path + '#saved-directions'));
    assert.ok(!compact.includes('data-saved-note="' + pick.requestId + '"'));
    const history = await (await send(path)).text();
    assert.equal(history.match(/data-saved-note=/gu)?.length, 4);
    assert.ok(history.includes('data-saved-note="' + pick.requestId + '"'));
  }
  const note = store.canvasNote(project, pick.requestId);
  assert.equal(note.revision_id, candidate);
  assert.equal(note.position_ms, time);
  assert.ok(note.body.endsWith(pick.brief));
  assert.deepEqual(store.comparisons.get(project, id), saved);
  assert.equal(store.latestRevision(project).id, candidate);
  if (!process.env.GAMEBRAIN_TEST_GUIDE_OPENBOT) {
    await post(other, { verdict: 'inconclusive', observations });
    const scopeId = store.missions.saveScope(project, { workspace: await realpath('.'), mode: 'yolo',
      agentIds: [specialistConsultant.id, studioLead.id, ffmpegSpecialist.id], actions: ['plan', 'render'] });
    const page = await (await send(other)).text();
    assert.ok(page.includes('Choose a starting point') && page.includes('Start revision discussion'));
    const otherId = other.split('/').at(-1);
    const signature = store.missions.comparisonGuide(project, store.comparisons.get(project, otherId)).signature;
    const auto = { ...plan, requestId: randomUUID(), scopeId, signature, revisionId: baseline };
    assert.equal((await send(other + '/plan', { ...auto, revisionId: '' })).status, 409);
    const started = await post(other + '/plan', auto);
    const review = () => store.missions.details(project, started.split('/').at(-1));
    assert.equal(review().state, 'ready');
    assert.equal(review().canvasReference.revisionId, baseline);
    assert.equal(review().canvasReference.view.ms, film ? 1250 : null);
    assert.ok(review().tasks.every(task => task.action === 'plan'));
    await run(4);
    assert.ok(review().complete);
    assert.equal(store.comparisons.get(project, otherId).verdict, 'inconclusive');
    assert.equal(store.latestRevision(project).id, candidate);
  }
  return { ...note, fromMission, room };
}

async function compareRevision({ store, post, send, project, base, canvas, origin, screen, baseline, candidate, noteId, criterion, run, packets, checkId }) {
  const [latest] = store.projectDetails(project).revisions;
  assert.equal(latest.id, candidate);
  assert.deepEqual(store.productionDirection(project, latest)?.comparison, { baseline, candidate, noteId, criterion, prior: undefined,
    ...(checkId && { checkId, ms: null }) });
  const path = base + '/comparisons';
  const fields = { id: randomUUID(), baseline, candidate, criterion };
  const current = canvas + '?revision=' + candidate;
  if (screen) {
    await screen.goto(origin + current);
    const form = screen.locator('.lc-check form').filter({ has: screen.locator('[name=criterion]') });
    assert.equal(await form.locator('[name=criterion]').inputValue(), criterion);
    fields.id = await form.locator('[name=id]').inputValue();
    assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await form.getByRole('button', { name: 'Compare with original' }).tap();
    await screen.waitForURL(origin + path + '/' + fields.id);
  }
  const pair = await post(path, fields);
  assert.equal(pair, path + '/' + fields.id);
  assert.equal(store.comparisons.get(project, fields.id).verdict, null);
  const previous = store.missions.comparisonGuide(project, store.comparisons.get(project, fields.id)).signature;
  assert.equal((await send(pair + '/plan', { signature: previous, revisionId: candidate })).status, 409);
  await checkCoaching({ store, post, send, project, pair, origin, screen, run, packets, noteId });
  const reopened = await (await send(current)).text();
  assert.ok(reopened.includes('href="' + pair + '">Reopen comparison'));
  assert.ok(!reopened.includes('Compare with original'));
  const observations = 'Private preference from repeated viewing.';
  if (screen) {
    await screen.goto(origin + pair);
    const form = screen.locator('#comparison-verdict');
    await form.locator('[name=verdict]').selectOption('candidate');
    await form.locator('[name=observations]').fill(observations);
    await form.getByRole('button', { name: 'Record verdict' }).tap();
    const next = screen.locator('#next-revision');
    await next.waitFor({ timeout: 5000 });
    assert.equal(await next.count(), 1);
    await checkPreferredDownload(screen, store.comparisonVariant(project, candidate), [observations]);
    await checkPreferredRehearsal(screen, send, project, candidate, [observations, criterion]);
    assert.equal(await next.locator('a[href$="/listing-preview"]').getAttribute('href'), base + '/revisions/' + candidate + '/listing-preview');
    if (store.missions.scope(project).agents.includes(studioLead.id)) {
      assert.equal(await form.locator('[name=revisionId]').inputValue(), candidate);
      assert.equal(await form.locator('[name=message]').inputValue(), '');
    } else {
      assert.equal(await form.locator('[name=message]').count(), 0);
      assert.equal(await form.getByRole('link', { name: /Set up Plan/u }).getAttribute('href'), base + '/missions?agents=1#scope');
    }
    assert.equal(store.catalog().length, 0);
  }
  await post(pair, { verdict: 'candidate', observations });
  const direction = await planRevision({ store, post, send, project, base, canvas, origin, screen, pair, fields, run, packets, observations, previous });
  const marketing = base + '/marketing';
  const revision = base + '/revisions/' + candidate;
  const target = { comparisonId: fields.id, revisionId: candidate };
  const back = pair + '#next-revision';
  assert.ok((await (await send(pair)).text()).includes(marketing + '?revision=' + candidate));
  assert.equal(await post(revision + '/review', { comparisonId: fields.id, reviewer: 'Fixture reviewer',
    decision: 'accepted', evidence: 'Private review of the revised timing.' }), back);
  assert.equal(await post(marketing + '/brief', { ...target, version: '0', goal: 'Invite a preview',
    audience: 'Short story fans', positioning: 'An adventure in one minute' }), back);
  await post(marketing + '/assets', { revisionId: candidate, title: 'Preview invitation', channel: 'social',
    copy: 'See how one small change affects the story.' });
  const [draft] = store.marketing.details(project).assets;
  assert.equal(draft.revision_id, candidate);
  assert.equal(draft.approved_at, null);
  const listing = revision + '/listing-preview';
  const html = await (await send(listing)).text();
  assert.ok(html.includes('Save release draft'));
  assert.ok(!html.includes('Cover the instructions') && !html.includes('Close your eyes for one replay'));
  for (const privateText of [criterion, observations, draft.copy, 'Private review of the revised timing.']) {
    assert.ok(!html.includes(privateText));
  }
  if (screen) {
    await screen.goto(origin + listing);
    await Promise.all([screen.waitForNavigation(), screen.getByRole('button', { name: 'Save release draft' }).tap()]);
    assert.ok((await (await send(pair)).text()).includes(listing + '?savedDraft=yes'));
  }
  assert.equal(store.catalog().length, 0);
  return direction;
}

async function pinTestClip(post, mediaRoot, project, title, i) {
  const file = 'shot' + i + '.mp4';
  await promisify(execFile)(executable, ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i',
    `color=${['blue', 'orange', 'purple'][i]}:s=320x240:r=24:d=1.2`, '-f', 'lavfi', '-i',
    `sine=f=${[440, 880, 330][i]}:r=44100:d=1.2`, '-c:v', 'libx264', '-threads', '1', '-c:a', 'aac', join(mediaRoot, file)],
  { timeout: 15000 });
  const [asset, version] = (await post('/studio/library/assets', { title, file, label: 'Original' })).split('#version-');
  await post(asset + '/versions/' + version + '/pin', { projectId: project });
  return version;
}

test('production review uses the recorded storyboard, suppresses mismatched cues and respects held work', () => {
  const storyboard = { id: randomUUID(), version: 2 };
  const recipe = { storyboard, cutId: randomUUID(), clips: [
    { version_id: 'opening', start_ms: 100, end_ms: 1250 },
    { version_id: 'ending', start_ms: 0, end_ms: 2000 }
  ] };
  const task = { agent_id: ffmpegSpecialist.id, action: 'render', specialist: 'Local worker', input: JSON.stringify(recipe) };
  const mission = { id: randomUUID(), project_id: randomUUID(), tasks: [task], state: 'ready' };
  const run = (dispatch = true) => productionReview(store, mission, dispatch, true);
  const store = {
    storyboards: { get(project, id, version) {
      assert.deepEqual([project, id, version], [mission.project_id, storyboard.id, 2]);
      return { version, intent: 'Wait <briefly>.', shots: [
        { title: 'Opening', picture: 'Pier', notes: 'Do not transfer this cue', video: { id: 'opening', start: 0, end: 1250 } },
        { title: 'Ending', picture: 'Ferry', notes: 'Bell <once>', video: { id: 'ending', start: 0, end: 2000 } }
      ] };
    } },
    content: { render: (project, id) => ({ title: 'Test clip', id, mission_id: mission.id, preview: { sha256: '1'.repeat(64) } }) }
  };
  assert.equal(run().live, true);
  assert.equal(run(false).live, false);
  assert.doesNotMatch(run(false).html, /<video|Save private screening/u);
  mission.state = 'paused';
  assert.equal(run().live, false);
  mission.state = 'ready';
  task.run_state = 'failed';
  assert.equal(run().live, false);
  task.run_state = 'completed';
  task.delivery_id = '2'.repeat(64);
  mission.complete = true;
  const result = run();
  assert.equal(result.live, false);
  assert.match(result.html, /Edited clip[\s\S]*data-review-at="1150"[\s\S]*Bell &lt;once&gt;/u);
  assert.doesNotMatch(result.html, /Do not transfer this cue|<briefly>/u);
  task.input=JSON.stringify({...recipe,frameRate:30,clips:[{...recipe.clips[0],end_ms:217},recipe.clips[1]]});
  assert.match(run().html,/data-review-at="133"[\s\S]*Bell &lt;once&gt;/);
  task.input=JSON.stringify({...recipe,clips:[recipe.clips[1],recipe.clips[1]]});
  assert.doesNotMatch(run().html,/Bell &lt;once&gt;/);
  task.input = JSON.stringify({ ...recipe, promo: true });
  assert.equal(run(), undefined);
});

async function pinTwoShots({ post, project, path, board, mediaRoot }) {
  // Pin two original test clips to this project, then cut that version. A
  // later storyboard edit must never change the notes for this screening.
  for (const [i, { id, title, picture, notes }] of board.shots.entries()) {
    const version = await pinTestClip(post, mediaRoot, project, title, i);
    await post(path + '/shots/' + id + '/save', { expected: String(board.version + i), title, picture, notes,
      videoId: version, start: '0', end: '1' });
  }
  const version = board.version + 2;
  const rough = await post(path + '/' + version + '/rough-cut', {});
  await post(path + '/shots/' + board.shots[1].id + '/save', { expected: String(version), title: 'New ending',
    picture: 'Different scene.', notes: 'Replace the bell.' });
  return rough;
}

async function screenPlan({ store, post, send, packets, project, base, path, board, mediaRoot, scope, run, screen, canvas, origin, checkConversationPage }) {
  const rough = await pinTwoShots({ post, project, path, board, mediaRoot });
  const initial = store.missions.scope(project);
  const before = store.missions.list(project).length;
  const setup = rough + '/render?access=1';
  const allow = { allow: 'film', scopeId: initial.id, mode: initial.mode };
  assert.equal((await send(setup, { ...allow, phone: 'yes' })).status, 409);
  assert.equal((await send(setup, { ...allow, scopeId: randomUUID() })).status, 409);
  assert.equal(store.missions.scope(project).id, initial.id);
  if (screen) {
    await screen.goto(origin + rough);
    await screen.getByRole('button', { name: 'Allow Render for this project' }).tap();
    await screen.waitForURL(origin + rough + '#render-copy');
    await screen.getByRole('button', { name: 'Draft render mission' }).waitFor();
    assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  } else assert.equal(await post(setup, allow), rough + '#render-copy');
  const granted = store.missions.scope(project);
  assert.deepEqual(granted.agents, [...initial.agents, ffmpegSpecialist.id].sort());
  assert.deepEqual(granted.actions, ['plan', 'render']);
  assert.equal(granted.workspace, initial.workspace);
  assert.equal((await send(setup, allow)).status, 409);
  assert.equal(store.missions.list(project).length, before);
  await checkConversationPage(granted.id);
  let render;
  if (screen) {
    await screen.getByRole('button', { name: 'Draft render mission' }).tap();
    await screen.waitForURL('**/missions/*');
    render = new URL(screen.url()).pathname;
  } else render = await post(rough + '/render', {});
  const mission = () => store.missions.details(project, render.split('/').at(-1));
  await post(render + '/authorize', { mode: 'mission', reviewed: mission().reviewKey });
  await run(1);
  assert.ok(mission().complete, JSON.stringify(mission().tasks.map(item => [item.run_state, item.last_error, item.answer])));
  const [finished] = store.content.renders(project, rough.split('/').at(-1));
  await post(base + '/revisions', { label: 'First screening', notes: 'Private screening.', destination: 'watch',
    filmRenderId: finished.id, hostVideo: 'yes' });
  const [revision] = store.projectDetails(project).revisions;
  const direction = store.productionDirection(project, revision).storyboard;
  assert.equal(direction.version, 3);
  assert.equal(direction.sourcePlanId, board.sourcePlanId);
  assert.equal(direction.shots[1].notes, board.shots[1].notes);
  assert.equal(store.catalog().length, 0);
  const text = 'The pause feels long. Bring the second picture and the bell in sooner.';
  let noteId = randomUUID();
  if (screen) {
    await screen.goto(origin + canvas);
    const panel = screen.locator('.lc-check').filter({ has: screen.getByRole('heading', { name: 'Compare the cut with the plan' }) });
    await panel.getByText('What to watch and listen for', { exact: true }).tap();
    assert.ok((await panel.innerText()).includes(board.shots[1].notes));
    assert.doesNotMatch(await panel.innerText(), /Replace the bell/u);
    assert.equal(await panel.getByRole('link', { name: /Version 3/u }).getAttribute('href'), path + '/3');
    const video = screen.locator('video').first();
    await video.evaluate(player => { player.muted = true; return player.play(); });
    await screen.waitForFunction(() => document.querySelector('video').currentTime > 1);
    assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await video.evaluate(player => { player.pause(); player.currentTime = 1.25; });
    await screen.locator('[data-mark]').tap();
    await screen.locator('#lc-text').fill(text);
    await screen.locator('[data-send]').tap();
    const action = screen.locator('[data-result] a');
    await action.waitFor();
    assert.match(await action.innerText(), /Revise this moment/u);
    noteId = new URL(await action.getAttribute('href'), origin).searchParams.get('note');
  } else {
    await post(canvas, { revisionId: revision.id, source: 'preview', id: noteId, positionMs: '1250', brief: text });
  }
  const reviewPath = base + '/content?note=' + noteId;
  const fields = { revisionId: revision.id, source: 'preview', brief: 'Another note.' };
  const zero = randomUUID(), late = randomUUID(), untimed = randomUUID();
  await post(canvas, { ...fields, id: zero, positionMs: '0' });
  await post(canvas, { ...fields, id: late, positionMs: '2200' });
  await post(canvas, { ...fields, id: untimed });
  const chat = store.conversation(project).recent;
  for (const id of [zero, noteId, late, untimed]) {
    assert.equal(Boolean(chat.find(post => post.id === id).canRecut), id === zero || id === noteId);
  }
  assert.equal(store.content.screeningEdit(project, zero).review.moment.sourceMs, 0);
  assert.equal((await send(reviewPath.replace(noteId, late))).status, 400);
  assert.equal((await send(reviewPath.replace(noteId, untimed))).status, 404);
  const other = store.createProject({ media: 'film', creator: 'Me', title: 'Other film', description: 'No access.' });
  assert.equal((await send(reviewPath.replace(project, other))).status, 404);
  const [clip] = store.content.details(project, rough.split('/').at(-1)).clips;
  await post(rough + '/clips/' + clip.id + '/trim', { start: '0.2', end: '0.7' });
  const html = await (await send(reviewPath)).text();
  assert.ok(html.includes(board.shots[1].notes) && html.includes('1.250 s') && !html.includes('Replace the bell.'), html.slice(-500));
  const options = { requestId: randomUUID(), noteId, direction: 'Compare the whole opening against a trimmed opening. Use both clips.',
    scopeId: store.missions.scope(project).id, sourceHash: html.match(/name="sourceHash" value="([a-f0-9]+)"/u)[1] };
  const direct = rough + '/direct';
  assert.equal((await send(direct, { ...options, noteId: zero })).status, 409);
  assert.equal((await send(direct, { ...options, sourceHash: 'stale' })).status, 409);
  if (screen) {
    await screen.goto(origin + reviewPath);
    assert.equal(await screen.locator('[name=direction]').inputValue(), text);
    await screen.locator('[name=direction]').fill(options.direction);
    options.requestId = await screen.locator('[name=requestId]').inputValue();
    assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await screen.getByRole('button', { name: 'Draft editing mission' }).tap();
    await screen.waitForURL('**/missions/*');
  }
  const url = await post(direct, options);
  const missionId = url.split('/').at(-1);
  const task = () => store.missions.details(project, missionId);
  assert.equal(task().state, 'draft');
  assert.equal(task().editScan.clips[0].start_ms, 0);
  assert.equal(task().editScan.review.noteId, noteId);
  assert.equal((await send(direct, { ...options, noteId: zero })).status, 409);
  assert.equal((await send(direct, { ...options, direction: 'Changed.' })).status, 409);
  await post(url + '/authorize', { mode: 'mission', reviewed: task().reviewKey });
  await run(5);
  assert.ok(task().complete, JSON.stringify(task().tasks.map(t => [t.run_state, t.last_error, t.answer?.slice(-150)])));
  const [a, b] = packets.slice(-2);
  for (const { directing } of [a, b]) {
    assert.equal(directing.review.positionMs, 1250);
    assert.equal(directing.review.sourceMs, 250);
    assert.equal(directing.review.clip, 2);
    assert.equal(directing.review.text, text);
    assert.equal(directing.review.storyboard.notes, board.shots[1].notes);
    assert.ok(!JSON.stringify(directing).includes(noteId));
  }
  assert.ok(b.directing.director);
  const { choices } = store.missions.editChoices(project, missionId);
  const compare = base + '/content/edits/' + missionId;
  assert.ok((await (await send(compare)).text()).includes('/canvas?note=' + noteId));
  const pick = choices.find(option => option.variant === choices[1].plan.preferred);
  if (!process.env.GAMEBRAIN_TEST_GUIDE_OPENBOT) {
    const firstDuration = option => option.clips[0].end_ms - option.clips[0].start_ms;
    assert.equal(firstDuration(choices[0]) - firstDuration(pick), 400);
    assert.deepEqual(pick.clips[1], choices[0].clips[1]);
  }
  const open = { renderId: pick.renderId, sha256: pick.preview.sha256 };
  const copy = await post(compare + '/' + pick.variant, open);
  assert.notEqual(copy, rough);
  assert.equal(await post(compare + '/' + pick.variant, open), copy);
  const selection = compare + '/' + pick.variant;
  const save = { ...open, intent: 'screen' };
  assert.equal((await send(selection, { ...save, renderId: choices.find(c => c !== pick).renderId })).status, 409);
  if (screen) {
    await screen.goto(origin + compare);
    await screen.getByRole('button', { name: 'Save ' + pick.variant + ' for private review' }).tap();
    await screen.waitForURL('**/canvas?revision=*');
  }
  const saved = await post(selection, save);
  const latest = store.latestRevision(project);
  assert.equal(saved, canvas + '?revision=' + latest.id);
  assert.equal(await post(selection, save), saved);
  assert.ok((await (await send(compare)).text()).includes('href="' + saved + '">Review ' + pick.variant + ' on Canvas'));
  assert.notEqual(latest.id, revision.id);
  assert.equal(store.content.recutDuration(project, latest.id),
    Math.min(Math.ceil(pick.duration * 1000), pick.clips.reduce((sum, c) => sum + c.end_ms - c.start_ms, 0)));
  assert.equal(store.comparisonVariant(project, latest.id).media.sha256, pick.preview.sha256);
  assert.equal(store.comparisonVariant(project, revision.id).media.sha256, finished.preview.sha256);
  assert.equal(store.catalog().length, 0);
  if (screen) {
    await screen.goto(origin + compare);
    assert.equal(await screen.locator('video.review-video').count(), 2);
    for (const video of await screen.locator('video.review-video').all()) {
      await video.evaluate(v => { v.muted = true; return v.play(); });
      await video.evaluate(v => v.pause());
    }
    await screen.getByRole('link', { name: /Reopen First screening/u }).tap();
    await screen.waitForFunction(() => Math.abs(document.querySelector('video').currentTime - 1.25) < .04);
  }
  const next = await compareRevision({ store, post, send, project, base, canvas, origin, screen,
    baseline: revision.id, candidate: latest.id, noteId, criterion: text, run, packets });
  if (next.position_ms !== null) {
    store.missions.saveScope(project, { ...scope, mode: 'mission', actions: ['plan', 'render'],
      agentIds: [...scope.agentIds, studioLead.id, ffmpegSpecialist.id] });
    const reopened = store.content.screeningEdit(project, next.brief_id);
    assert.deepEqual(reopened.clips, pick.clips);
    assert.equal(reopened.review.renderId, pick.renderId);
    assert.equal(reopened.review.sha256, pick.preview.sha256);
    assert.equal(reopened.review.moment.sourceMs, 250);
    const page = await (await send(base + '/content?note=' + next.brief_id)).text();
    const sourceHash = page.match(/name="sourceHash" value="([a-f0-9]+)"/u)[1];
    const another = await post(direct, { requestId: randomUUID(), scopeId: store.missions.scope(project).id,
      noteId: next.brief_id, direction: reopened.review.text, sourceHash });
    const followUp = store.missions.details(project, another.split('/').at(-1));
    const resumed = store.reviewDirections(project, next.fromMission).find(row => row.noteId === next.brief_id);
    assert.equal(resumed.work.id, followUp.id);
    assert.equal(resumed.work.next.specialist, followUp.tasks[0].specialist);
    assert.deepEqual(followUp.editScan.clips, pick.clips);
    assert.equal(followUp.editScan.review.revisionId, latest.id);
    assert.equal(followUp.editScan.review.positionMs, next.position_ms);
    assert.equal(followUp.state, 'draft');
  }
}

function observationFixture(format) {
  return Object.fromEntries(format.required.map(key => [key, format.properties[key].enum?.[0] ?? ({
    hypothesis: 'A cut may remove the setup.', alternative: 'The wording may imply a different outcome.',
    inputCause: 'The first input may still be in progress.', question: 'What changes on a second pass?'
  })[key]]));
}

function guideFixture(guideId, game, delegate, packets) {
  const guide = creativeGuides[guideId];
  return {
    provider: 'ollama', model: 'guided-team-fixture', async installedDigest() { return 'a'.repeat(64); },
    async complete({ messages, format, prototype }) {
      if (prototype && format?.properties?.before && messages[1].content.includes('Recorded failure')) {
        return { complete: true, message: { role: 'assistant', content: JSON.stringify({ summary: 'Report the landing on turn one.',
          before: "return turn ? 'Ferry turning...' : 'Offshore';", after: "return turn ? 'At the pier' : 'Offshore';",
          check: 'Tap once, then restart.' }) } };
      }
      if (prototype && format?.properties?.before && messages[1].content.includes('Highlight the destination.')) {
        return { complete: true, message: { role: 'assistant', content: JSON.stringify({ summary: 'Highlight the pier.',
          before: '>Turn to pier</button>', after: '>Turn to <strong>Pier</strong></button>', check: 'Find the bold pier label.' }) } };
      }
      if (prototype && format?.properties?.before) return { complete: true, message: { role: 'assistant',
        content: JSON.stringify({ summary: 'Clarify the button.', before: '>Turn</button>', after: '>Turn to pier</button>',
          check: 'Check the new button label and try one turn.' }) } };
      if (prototype) return gameCompletion({ play: `
        if (!turn) scene.insertAdjacentHTML('beforeend', '<div class="ferry">Ferry</div>');
        else scene.querySelector('.ferry').style.transform = 'rotate(90deg)';
        return turn ? 'Ferry turning...' : 'Offshore';` });
      const packet = JSON.parse(messages[1].content);
      if (packet.canvasReference?.source === 'First report') return reportCrewFixture().fixture.complete({ messages, format });
      const advice = game ? ['Turn the ferry towards the light.', 'Watch for a missed landing.'] :
        ['Hold a wide shot of the doors.', 'Cut to the bell as the motor stops.', 'Leave one beat of silence.'];
      let content = advice[packets.length - 1 - Number(delegate)];
      if (packet.delegatedTask && !content) content = packet.delegatedTask.previous ? 'Compare both responses on a second pass.' : 'Try letting the first cue lead.';
      if (packet.crew) content = JSON.stringify(Object.fromEntries(packet.crew.map(({ id }) => [id, 'Plan one cue for ' + id])));
      if (packet.releaseObservation) {
        content = JSON.stringify(observationFixture(format));
      } else if (packet.releaseEvidence) {
        const lines = ['How long would you wait?', 'What can you hear?', 'What will the next sound mean?', 'Who is waiting?'];
        content = JSON.stringify(format.properties.questionFirst ? { title: 'Night shift',
          question: lines[packets.filter(item => item.releaseEvidence && item.delegatedTask).length - 1], questionFirst: packets.length % 2 === 0 }
          : Object.fromEntries(format.required.map(key => [key, format.properties[key].enum[0]])));
      } else if (packet.invitationReview) {
        content = JSON.stringify({ side: 'a', check: format.properties.check.enum[0] });
      } else if (packet.copyReview) {
        content = JSON.stringify(format.properties.excerpt ? { excerpt: '1', risk: format.properties.risk.enum[0] }
          : { title: 'Night shift', question: game ? 'Which pier would you choose?' : 'When do you expect the bell?', questionFirst: true });
      } else if (packet.releaseBriefing?.test) {
        const options = format.properties.choice.enum;
        const pick = packet.releaseBriefing.kit || packet.releaseBriefing.kind === 'game' ? options[0] : options.at(-1);
        content = JSON.stringify(format.properties.reason ? { choice: pick, reason: 'clarity' } : { choice: options[0] });
      } else if (packet.canvasReference?.originalCheck) {
        const fields = format.properties;
        const change = game && fields.recommendation ? 'Brighten the landing as the ferry turns.' :
          game ? 'Pulse the pier light once as the boat turns.' : guideId === 'interactive'
          ? 'Dim the choices gently as the pause ends.' : 'Leave a breath of silence before the bell.';
        const tradeoff = game ? fields.recommendation ? 'The light could draw attention away from the ferry.' :
          'The pulse could distract from the turn.' : 'The wait might feel too long.';
        const review = guideId === 'interactive'
          ? { risk: 'A fading label might look like a disabled button.', isolate: fields.isolate?.enum[0] }
          : { risk: 'The silence could make the doors seem stuck.', isolate: 'Mute the bell and check when you expect the doors to move.' };
        content = JSON.stringify(fields.focus ? { focus: fields.focus.enum[0] }
          : fields.check ? { check: fields.check.enum[0] }
          : fields.risk ? review : { revise: { change, tradeoff }, ...(fields.recommendation && { recommendation: game ? 2 : 1 }) });
      } else if (packet.comparison?.kind === 'film') {
        assert.deepEqual(format.required, ['exercise', 'question']);
        const invalid = packet.priorHandoff && !messages[0].content.includes('previous reply failed validation');
        content = JSON.stringify(invalid ? { exercise: 1, question: 2, observation: 'The character looks up.' }
          : { exercise: packet.priorHandoff ? 2 : 1, question: packet.specialistReports ? 2 : 1 });
      } else if (packet.comparison && format?.properties?.exercise) {
        content = JSON.stringify({ exercise: 1 });
      } else if (packet.comparison) {
        const [tryThis, why] = packet.specialistReports
          ? ['Cover the instructions and try the first turn in each game.', 'Which label tells you where the boat will go?']
          : ['Compare the words on the turn button.', 'Can you predict the landing?'];
        content = JSON.stringify({ tryThis: packet.priorHandoff ? 'Play at 1000 ms.' : tryThis, why });
      } else if (format?.properties?.trim) {
        content = JSON.stringify({ title: 'Short opening', reason: 'Compare the wait before the bell.', preferred: 'B', trim: 1 });
      } else if (packet.directing) {
        const second = Boolean(packet.directing.director);
        content = JSON.stringify({ title: 'Full opening', reason: 'Compare the wait before the bell.',
          shots: [{ number: 1, part: 'whole' }, { number: 2, part: 'whole' }], ...(second && { preferred: 'A' }) });
      }
      else if (format?.properties?.gesture) content = JSON.stringify(gameAdvice);
      else if (format?.properties?.opening?.type === 'object') content = JSON.stringify(twoShots);
      else if (packet.firstMove) content = 'Use the move and show the landing.';
      else if (packet.storyboard) content = 'Cut just after the bell.';
      else if (!content && guideId === 'interactive' && !packet.assignments) content = 'Try the bell and let time run out.';
      else if (packet.assignments && guideId === 'audience') {
        const ideas = campaignOptions();
        if (game) {
          ideas.options[0].hook = 'Which pier will you steer towards?';
          ideas.options[1].audience = 'Simulation players';
          ideas.options[1].hook = 'Can you stop at the pier without overshooting?';
          ideas.options[0].cue = 'two lighted piers';
          ideas.options[1].cue = 'Stop at the landing';
          ideas.options[1].check = 'action';
        }
        content = JSON.stringify(ideas);
      } else if (packet.assignments && packet.canvasReply?.focus?.startsWith('Compare two ways to test the creator')) {
        const [why, tests] = guideId === 'interactive' ? ['See whether waiting feels intentional.', [
          ['Wait for the doors', 'Leave the controls untouched. Ask which destination the viewer expected before the doors opened.'],
          ['Choose before the cut', 'Repeat with a button press. Ask what told the viewer the choice had registered.']
        ]] : game ? ['Check whether a new player can spot the landing signal.', [
          ['Try one turn', 'Ask a player to tap once and point to the landing. Can they identify it without another tap?'],
          ['Cover the instructions', 'Hide the text. Ask the player where the ferry will stop.']
        ]] : ['Find out whether the picture or the bell gives the doors away.', [
          ['Watch without sound', 'Mute the cut. Stop when you first expect the doors to move. Is it before the marked moment?'],
          ['Listen without picture', 'Look away. Raise a hand when the bell makes you expect the doors to open.']
        ]];
        const assignment = packet.assignments.find(a => a.roleId === (guideId === 'film' ? 'editor' : 'playability-specialist')).number;
        content = JSON.stringify({ recommendation: 1, rationale: why,
          options: tests.map(([title, instructions]) => ({ title, goal: why, tradeoff: 'A second viewing may change the response.',
            tasks: [{ assignment, action: 'plan', instructions }] })) });
      } else if (packet.assignments && guideId === 'interactive') {
        content = JSON.stringify(openingPlan(packet.assignments.find(a => a.roleId === 'gameplay-designer').number));
      } else if (packet.assignments && guideId === 'game') {
        content = JSON.stringify({ recommendation: 1, rationale: 'Let the player see the boat turn.',
          options: guide.team.map(([id], i) => ({
            title: i ? 'Pier beacon' : 'Turn the ferry', goal: i ? 'See the landing light up.' : 'Line up with the pier.',
            tradeoff: i ? 'An extra signal may distract.' : 'The turn may be too subtle.',
            tasks: [{ assignment: packet.assignments.find(a => a.roleId === id).number,
              action: 'plan', instructions: 'Describe the first turn and what to look for.' }]
          })) });
      } else if (packet.assignments) {
        content = JSON.stringify({ recommendation: 1, rationale: 'Hear the pause before the bell.',
          options: guide.team.slice(-2).map(([id], i) => ({
            title: i ? 'Start with sound' : 'Start with the cut', goal: 'Choose the timing of the bell.',
            tradeoff: i ? 'Keep the audio cue flexible.' : 'Make the hesitation visible.',
            tasks: [{ assignment: packet.assignments.find(a => a.roleId === id).number,
              action: 'plan', instructions: 'Compare the pause with the instant cut.' }]
          })) });
      }
      return { complete: true, message: { role: 'assistant', content } };
    }
  };
}

async function testInvitationGuests({ tab, project, origin, post, send, store, approve, packets, hidden, route, kit, original, suggested }) {
  const path = route.replace(/review$/u, 'readers');
  await tab.getByText('Test both invitations').tap();
  await tab.waitForURL(origin + path);
  const fresh = tab.context().browser();
  const links = [];
  const notes = ['I expected to wait for the first cue.', 'I thought I would choose the moment.'];
  for (const slot of ['A', 'B']) {
    await tab.getByText('Create private link for ' + slot).tap();
    const section = tab.locator('[data-reader]').nth(slot === 'A' ? 0 : 1);
    const link = await section.locator('[data-link]').inputValue();
    links.push(link);
    assert.ok(link.startsWith(origin + '/first-invitation#'));
    assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth), 375);
  }
  for (const [index, link] of links.entries()) {
    const context = await fresh.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    try {
      const guest = await context.newPage();
      guest.setDefaultTimeout(9000);
      await guest.goto(link);
      await guest.getByText('Read invitation').tap();
      await guest.locator('[data-before]').waitFor();
      assert.equal(guest.url(), origin + '/first-invitation');
      assert.equal(await guest.locator('[data-words]').textContent(), index ? suggested : original);
      assert.equal(await guest.locator('video,iframe').count(), 0);
      for (const secret of hidden) assert.ok(!(await guest.locator('body').innerText()).includes(secret));
      await guest.locator('[name=expectation]').fill(notes[index]);
      await guest.locator('[data-reveal]').tap();
      if (kit) {
        await guest.waitForFunction(() => document.querySelector('video')?.readyState >= 1);
        assert.ok(Math.abs(await guest.locator('video').evaluate(video => video.duration) - 1) < 0.15);
      } else {
        const game = guest.frameLocator('iframe');
        await game.getByText('Land at the pier').waitFor();
        await game.locator('button').first().tap();
      }
      assert.equal(await guest.evaluate(() => document.documentElement.scrollWidth), 375);
      assert.equal(await guest.locator('[data-expectation]').textContent(), notes[index]);
      const reaction = guest.locator('[value=' + (index ? 'matched' : 'different') + ']');
      await guest.getByText('Answer questions ↓').tap();
      assert.ok(await guest.locator('[data-after]').evaluate(el => el === document.activeElement));
      await reaction.locator('..').tap();
      assert.ok(await reaction.isChecked());
      await guest.locator('[name=observation]').fill(index ? 'I noticed the cue immediately.' : 'It started sooner than I thought.');
      await guest.locator('.reader-consent').tap();
      assert.ok(await guest.locator('[name=consent]').isChecked());
      await guest.getByRole('button', { name: 'Send both notes' }).tap();
      await guest.getByText('Thank you. Your notes went to the creator.').waitFor();
      assert.equal(await guest.locator('video,iframe').count(), 0);
      assert.ok(!(await guest.locator('body').textContent()).includes(notes[index]));
      assert.deepEqual(await context.cookies(), []);
    } finally { await context.close(); }
  }
  await tab.reload();
  const desk = tab.locator('#responses form');
  const fields = await desk.evaluate(el => Object.fromEntries(new FormData(el)));
  const request = { ...fields, intent: 'ask' };
  assert.equal((await send(path, { ...request, b: fields.a })).status, 409);
  assert.equal((await send(path, { ...request, scopeId: randomUUID() })).status, 409);
  assert.equal(await tab.locator('[data-link]').count(), 0);
  const start = packets.length;
  await desk.getByText('Draft team review').tap();
  await tab.waitForURL('**/missions/*');
  const review = new URL(tab.url()).pathname;
  assert.equal(await post(path, request), review);
  const mission = review.split('/').at(-1);
  await approve(review);
  const team = store.missions.details(project, mission).tasks;
  assert.deepEqual(team.map(t => t.specialist),
    ['Marketing & Audience Lead', kit ? 'Cinematics & Editorial Lead' : 'Playability Specialist', 'Main Studio Agent']);
  const run = packets.slice(start);
  assert.equal(run.length, 3);
  for (const [i, packet] of run.entries()) {
    const data = packet.invitationReview;
    assert.equal(data.a.expectation, notes[0]);
    assert.equal(data.b.expectation, notes[1]);
    assert.deepEqual(data.reports.map(r => r.report), team.slice(0, i).map(t => t.answer));
    for (const secret of [...hidden, ...links.map(link => link.split('#')[1]), fields.a, fields.b]) {
      assert.ok(!JSON.stringify(packet).includes(secret));
    }
  }
  await tab.getByText('Return to audience responses').tap();
  await tab.waitForURL(origin + path + '?mission=' + mission + '#team');
  assert.ok((await tab.locator('#team').innerText()).includes(team[2].answer));
  assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth), 375);
  await tab.goto(origin + route);
  return { mission, a: fields.a, b: fields.b };
}

async function compareInvitations({ store, project, send, post, approve, packets, origin, tab, hidden, follow, kit }) {
  const base = '/studio/projects/' + project;
  const observation = store.missions.details(project, follow.split('/').at(-1)).releaseObservation;
  const note = observation.briefId;
  const start = base + '/marketing/invitations/' + note;
  const original = kit ? kit.copy : 'Can you steer the ferry?';
  const detail = kit ? 'Listen for the bell.' : 'Turn the ferry towards the pier.';
  const fields = { publicDetail: detail, ...(!kit && { title: 'Night shift', copy: original, channel: 'social' }) };
  assert.equal(store.releaseExperiment(project, note), undefined);
  assert.throws(() => store.marketing.invitations.source(randomUUID(), note), /completed Marketing/u);
  assert.equal((await send(start, { ...fields, kitId: randomUUID() })).status, 409);
  await tab.goto(origin + follow);
  assert.equal(await tab.getByText('Try new wording').getAttribute('href'), start);
  await tab.getByText('Try new wording').tap();
  await tab.waitForURL(origin + start);
  const form = tab.locator('.invitation-start form');
  if (kit) {
    assert.ok((await form.innerText()).includes(original));
    assert.equal(await form.locator('[name=publicDetail]').inputValue(), detail);
  } else {
    for (const [field, value] of Object.entries(fields)) {
      if (field !== 'channel') await form.locator('[name=' + field + ']').fill(value);
    }
  }
  await form.getByText('Create private draft').tap();
  await tab.waitForURL('**/marketing/assets/*/review');
  const route = new URL(tab.url()).pathname;
  const id = route.split('/').at(-2);
  const current = () => store.marketing.copyReview(project, id).asset;
  assert.equal(current().revision_id, observation.revisionId);
  assert.equal(current().copy, original);
  assert.equal(current().approved_at, null);
  assert.equal(await post(start, fields), route);
  assert.equal((await send(start, { ...fields, publicDetail: 'Different detail.' })).status, 409);
  const read = () => tab.locator('#copy-editor').evaluate(el => Object.fromEntries(new FormData(el)));
  const first = await read();
  assert.equal((await send(route, { ...first, intent: 'approve' })).status, 409);
  assert.equal((await send(route, { ...first, intent: 'save', channel: 'store' })).status, 409);
  assert.equal((await send(route, { intent: 'pair', version: '1' })).status, 409);
  const before = packets.length;
  const draftReview=tab.getByText('Draft copy review');
  await draftReview.scrollIntoViewIfNeeded();
  await draftReview.tap();
  await tab.waitForURL('**/missions/*');
  const review = new URL(tab.url()).pathname;
  await approve(review);
  const team = store.missions.details(project, review.split('/').at(-1)).tasks;
  assert.deepEqual(team.map(t => t.specialist), [kit ? 'Cinematics & Editorial Lead' : 'Playability Specialist', 'Social Media Specialist']);
  const sent = packets.slice(before);
  assert.equal(sent.length, 2);
  assert.equal(sent[1].priorHandoff, team[0].answer);
  for (const packet of sent) {
    assert.equal(packet.copyReview.focus, 'promise');
    assert.equal(packet.copyReview.publicDetail, detail);
    for (const secret of [...hidden, observation.observation, note]) assert.ok(!JSON.stringify(packet).includes(secret));
  }
  await tab.getByText('Return to copy review').tap();
  await tab.waitForURL('**/review?mission=*#wording');
  const player = tab.locator(kit ? '.copy-pair video' : '.copy-pair iframe');
  await player.evaluate(el => { el.dataset.alive = 'yes'; });
  if (kit) {
    assert.ok((await player.getAttribute('src')).endsWith('/rehearsal/clip?kit=' + kit.id));
    await tab.waitForFunction(() => document.querySelector('.copy-pair video').readyState >= 1);
    await player.evaluate(el => { el.currentTime = 0.5; });
  }
  await tab.locator('[data-version=a]').tap();
  await tab.getByText('Try this wording').tap();
  await tab.getByText('Compare above ↑').tap();
  assert.equal(await tab.locator('[data-version=b]').evaluate(el => el === document.activeElement), true);
  const suggested = (await read()).copy;
  assert.ok(suggested.includes(detail) && suggested !== original);
  assert.equal(await tab.locator('[data-invitation-b] p').textContent(), suggested);
  assert.equal(await tab.locator('[data-version=b]').getAttribute('aria-pressed'), 'true');
  await tab.locator('[data-version=a]').tap();
  assert.equal(await tab.locator('[data-invitation-a] p').textContent(), original);
  assert.equal((await read()).copy, suggested);
  assert.equal(await player.getAttribute('data-alive'), 'yes');
  if (kit) assert.equal(await player.evaluate(el => el.currentTime), 0.5);
  await tab.getByText('Back to edits ↓').tap();
  assert.equal(await tab.locator('#copy-editor [name=copy]').evaluate(el => el === document.activeElement), true);
  assert.equal((await read()).copy, suggested);
  assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth), 375);
  await tab.getByText('Undo edits').tap();
  await tab.waitForFunction(text => document.querySelector('[data-invitation-b] p').textContent === text, original);
  await tab.getByText('Try this wording').tap();
  await tab.getByText('Save draft', { exact: true }).tap();
  await tab.waitForURL(origin + route + '#wording');
  assert.equal((await send(route, { ...first, intent: 'approve' })).status, 409);
  assert.equal(await post(start, fields), route);
  assert.equal(current().copy, suggested);
  assert.equal(current().approved_at, null);
  const final = await read();
  await tab.getByText('Approve saved copy').tap();
  await tab.locator('#copy-editor').waitFor({ state: 'detached' });
  assert.ok(current().approved_at);
  assert.equal((await send(route, { ...final, intent: 'save' })).status, 409);
  assert.equal((await send(start)).headers.get('location'), route);
  assert.equal(store.catalog().length, 0);
  const guests = await testInvitationGuests({ tab, project, origin, post, send, store, approve, packets,
    hidden: [...hidden, observation.observation], route, kit, original, suggested });
  return { note, id, route, suggested, original, guests };
}

async function compareTeaserInvitations({ tab, store, base, project, revisionId, pair, origin, send, post, approve, packets,
  target, fields, url, hidden, names, test }) {
  const scene = base + '/revisions/' + revisionId + '/teasers/cut';
  const read = selector => tab.locator(selector).evaluate(el => Object.fromEntries(new FormData(el)));
  await tab.goto(origin + scene);
  const job = await approve(await post(scene, { ...await read('[data-trim]'), requestId: randomUUID(),
    start: '0', end: '1', title: 'The pause', format: 'landscape', framing: 'fit', focus: '50' }));
  const render = job.delivery_id;
  const clip = scene + '/' + render;
  const card = '#teaser-' + render;
  await tab.goto(origin + scene);
  await post(clip + '/brief', { ...await read(card + ' form[action$="/brief"]'),
    audience: 'Festival guests', positioning: 'The waiting game', goal: 'Check the invitation.' });
  await tab.goto(origin + scene);
  await approve(await post(clip + '/mission', { ...await read(card + ' form[action$="/mission"]'), publicDetail: 'Listen for the bell.' }));
  const desk = clip + '/kit';
  await post(desk, { intent: 'pin' });
  const { media, copy } = store.teaserKits.desk(project, revisionId, render);
  const words = copy.find(x => x.channel === 'social');
  await post(desk, { intent: 'approve', mediaId: media.id });
  await post(desk, { intent: 'copy', copyId: words.id, version: '1' });
  const link = await post(desk, { intent: 'save', mediaId: media.id, copyId: words.id, version: '1', target: 'prelaunch' });
  const kitId = new URL(link, origin).searchParams.get('saved');
  const kit = store.teaserKits.saved(project, revisionId, render, kitId);
  const first = store.teaserKits.export(project, revisionId, render, kitId);
  await tab.goto(origin + target);
  assert.equal((await send(url, fields)).status, 409);
  await tab.locator('.rehearse-pick select').selectOption(kitId);
  await tab.getByText('Use this kit').tap();
  await tab.waitForURL(origin + target + '&kit=' + kitId);
  const approved = await read('[data-meeting] form');
  assert.equal(approved.kitId, kitId);
  assert.equal(approved.comparisonId, pair.id);
  assert.equal(approved.revisionId, revisionId);
  assert.equal((await send(url, { ...approved, key: fields.key })).status, 409);
  assert.equal((await send(url, { ...approved, kitId: randomUUID() })).status, 409);
  const before = packets.length;
  const last = await approve(await post(url, approved));
  const combined = packets.slice(before);
  assert.equal(combined.length, names.length);
  for (const packet of combined) {
    assert.equal(packet.releaseBriefing.kit.copy, words.copy);
    assert.equal(packet.releaseBriefing.test.moment, test.moment);
    for (const secret of hidden) assert.ok(!JSON.stringify(packet).includes(secret));
  }
  assert.equal(store.completedCheckIn(project, last.id).rehearsal, target + '&kit=' + kitId);
  const follow = await post(base + '/canvas', { id: randomUUID(), checkInTask: last.id, scopeId: fields.scopeId, revisionId,
    source: 'preview', positionMs: '1000', brief: 'I expected a different sound.' });
  await approve(follow);
  const invitation = await compareInvitations({ store, project, send, post, approve, packets, origin, tab, hidden, follow, kit });
  const form = { intent: 'pair', version: '2' };
  assert.equal((await send(invitation.route, { ...form, version: '1' })).status, 409);
  assert.equal((await send(invitation.route, { ...form, mediaId: randomUUID() })).status, 409);
  await tab.getByText('Rehearse with this wording').tap();
  await tab.waitForURL(origin + target + '&kit=*');
  const nextId = new URL(tab.url()).searchParams.get('kit');
  assert.notEqual(nextId, kitId);
  assert.equal(await post(invitation.route, form), target + '&kit=' + nextId);
  assert.equal(store.teaserKits.list(project, revisionId).length, 2);
  assert.deepEqual(store.teaserKits.export(project, revisionId, render, kitId), first);
  const next = store.teaserKits.export(project, revisionId, render, nextId);
  assert.deepEqual(next.versions, first.versions);
  assert.equal(next.copy[0].copy, invitation.suggested);
  assert.equal(store.catalog().length, 0);
  return { ...invitation, render, kitId, nextId };
}

async function rehearseDirection({ store, project, pair, chosen, send, post, approve, packets, origin, screen, secrets }) {
  const base = '/studio/projects/' + project;
  const revisionId = pair.candidate_id;
  const scopeId = store.missions.scope(project).id;
  const release = base + '/revisions/' + revisionId + '/rehearsal';
  const target = release + '?comparison=' + pair.id;
  const url = base + '/conversation/release-check';
  assert.equal((await send(target + '&comparison=' + pair.id)).status, 400);
  assert.equal((await send(target.replace(revisionId, pair.baseline_id))).status, 409);
  const tab = screen && await screen.context().newPage();
  if (tab) {
    tab.setDefaultTimeout(12000);
    await tab.goto(origin + base + '/comparisons/' + pair.id);
  }
  if (pair.verdict === 'inconclusive') {
    assert.equal((await send(target)).status, 409);
    if (tab) {
      assert.equal(await tab.locator('.preferred-export, #next-revision').count(), 0);
      await tab.close();
    }
    return;
  }
  const step = store.missions.rehearsalGuide(project, revisionId, scopeId, undefined, pair.id);
  const { test, anchor } = step.rehearsal;
  assert.equal(test.author, chosen.task.specialist);
  assert.equal(test.instructions, chosen.task.instructions);
  assert.deepEqual(test.members, chosen.crew.members.slice(1));
  const names = ['Project Lead', 'Marketing & Audience Lead', ...test.members, 'Main Studio Agent'];
  const fields = { revisionId, scopeId, key: step.key, comparisonId: pair.id };
  assert.equal((await send(url, { ...fields, key: store.releaseGuide(project, revisionId, scopeId).key })).status, 409);
  assert.equal((await send(url, { ...fields, comparisonId: randomUUID() })).status, 404);
  const hidden = [...secrets, pair.observations, pair.criterion, 'The cue felt late on the second try.'].filter(Boolean);
  const page = await send(target);
  assert.equal(page.status, 200);
  const html = await page.text();
  for (const secret of hidden) assert.ok(!html.includes(secret), 'Unexpected private text in rehearsal');
  if (tab) {
    await checkPreferredDownload(tab, store.comparisonVariant(project, revisionId), hidden);
    const open = tab.locator('#next-revision').getByRole('link', { name: 'Rehearse this release' });
    assert.equal(await open.getAttribute('href'), target);
    await open.tap();
    await tab.waitForURL(origin + target);
    assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth), 375);
    const testPanel = tab.getByRole('region', { name: 'Rehearse the team test' });
    assert.ok((await testPanel.innerText()).includes(names.join(' → ')));
    assert.ok((await testPanel.innerText()).includes(test.instructions));
    assert.ok((await testPanel.innerText()).includes(test.moment));
    if (anchor.route) assert.equal(await testPanel.locator('[data-start]').innerText(), 'Open the playable film');
    await testPanel.locator('[data-start]').tap();
    if (anchor.source === 'preview') {
      assert.equal(anchor.ms, 1000);
      await tab.waitForFunction(() => document.querySelector('[data-player] video')?.currentTime === 1);
      await tab.locator('[data-player] video').evaluate(video => { video.currentTime = 0; });
      await testPanel.getByText('Return to 1.000 s').tap();
      await tab.waitForFunction(() => document.querySelector('[data-player] video')?.currentTime === 1);
    } else {
      if (anchor.route) assert.match(await testPanel.innerText(), /No input · Wait/u);
      await tab.locator('[data-player] iframe').waitFor();
    }
    await tab.locator('[data-player]').evaluate(el => { el.firstElementChild.dataset.untouched = 'yes'; });
    const [draft] = await Promise.all([tab.waitForEvent('popup'), testPanel.getByText('Draft a team check', { exact: false }).tap()]);
    await draft.waitForURL('**/missions/*');
    assert.equal(await draft.getByText('Return to launch rehearsal').getAttribute('href'), target + '#team-advice');
    await draft.close();
  }
  const start = packets.length;
  const path = await post(url, fields);
  const id = path.split('/').at(-1);
  const mission = () => store.missions.details(project, id);
  assert.equal(await post(url, fields), path);
  assert.equal(mission().state, 'draft');
  assert.deepEqual(mission().tasks.map(task => task.specialist), names);
  assert.equal(store.releaseGuide(project, revisionId, scopeId).missionId, undefined);
  await approve(path);
  const reports = packets.slice(start);
  assert.equal(reports.length, names.length);
  for (const secret of hidden) assert.ok(!JSON.stringify(reports).includes(secret), 'Private notes reached rehearsal team');
  for (const [index, packet] of reports.entries()) {
    assert.deepEqual(packet.releaseBriefing.test, test);
    assert.deepEqual(packet.releaseBriefing.reports.map(h => h.specialist), names.slice(0, index));
    assert.deepEqual(packet.releaseBriefing.reports.map(h => h.report), mission().tasks.slice(0, index).map(t => t.answer));
  }
  const last = mission().tasks.at(-1);
  const saved = store.completedCheckIn(project, last.id);
  const pick = step.kind === 'game' ? 1 : -2;
  assert.equal(saved.report.lead, names.at(pick));
  assert.equal(saved.report.specialistCheck, mission().tasks.at(pick).answer);
  assert.deepEqual(saved.anchor, anchor);
  assert.equal(saved.revisionId, revisionId);
  assert.equal(saved.rehearsal, target);
  assert.equal(store.missions.rehearsalGuide(project, revisionId, scopeId, undefined, pair.id).missionId, id);
  let invitation;
  if (tab) {
    await tab.bringToFront();
    await tab.evaluate(() => window.dispatchEvent(new Event('focus')));
    const meeting = tab.locator('[data-meeting]');
    const report = meeting.getByText('Report what I noticed', { exact: false });
    await report.waitFor();
    assert.equal(await tab.locator('[data-player] [data-untouched=yes]').count(), 1);
    await tab.getByText('Team replies ↓').tap();
    await tab.waitForURL(origin + target + '#check-replies');
    await meeting.getByText('Team handoffs').tap();
    await meeting.locator('details[open]').waitFor();
    for (const name of names) assert.ok((await meeting.innerText()).includes(name));
    const [answer] = await Promise.all([tab.waitForEvent('popup'), report.tap()]);
    await answer.waitForURL(origin + base + '/canvas?respond=' + last.id + '#lc-chat');
    assert.equal(await answer.locator('.lc').getAttribute('data-revision'), revisionId);
    assert.equal(await answer.locator('[data-saved-check]').getAttribute('data-lead'), saved.report.lead);
    assert.equal(await answer.locator('[data-post] a[href="' + target + '#team-advice"]').count(), names.length);
    assert.equal(await answer.locator('[data-post] a[href="' + base + '/canvas?respond=' + last.id + '#lc-chat"]').count(), 1);
    if (anchor.ms !== null) await answer.waitForFunction(() => document.querySelector('video')?.currentTime === 1);
    if (anchor.route) assert.equal(await answer.locator('[data-observation-path] select').inputValue(), anchor.route);
    if (anchor.ms !== null) await answer.locator('[data-mark]').tap();
    const observation = 'The invitation gave me a different expectation.';
    await answer.locator('#lc-text').fill(observation);
    await answer.getByRole('button', { name: 'Save and draft follow-up' }).tap();
    await answer.getByText(/Observation saved/u).waitFor();
    const follow = await answer.getByRole('link', { name: 'Review observation', exact: true }).first().getAttribute('href');
    await approve(follow);
    const result = store.missions.details(project, follow.split('/').at(-1));
    assert.deepEqual(result.tasks.map(task => task.specialist), [saved.report.lead, 'Main Studio Agent']);
    assert.equal(result.releaseObservation.revisionId, revisionId);
    assert.equal(result.releaseObservation.stage, pick === 1 ? 'copy' : 'review');
    assert.equal(result.releaseObservation.observation, observation);
    assert.equal(result.releaseObservation.positionMs, anchor.ms);
    if (anchor.route) assert.match(result.releaseObservation.path, /No input · Wait/u);
    assert.equal(packets.at(-1).priorHandoff, result.tasks[0].answer);
    for (const secret of hidden) assert.ok(!JSON.stringify(packets.slice(-2)).includes(secret));
    if (pick === 1) invitation = await compareInvitations({ store, project, send, post, approve, packets, origin, tab: answer, hidden, follow });
    await answer.close();
    if (step.kind === 'film') invitation = await compareTeaserInvitations({ tab, store, base, project, revisionId, pair, origin,
      send, post, approve, packets, target, fields, url, hidden, names, test });
    await tab.close();
  }
  return { id, invitation };
}

async function reviewDirectedWork({ store, project, pairId, chosen, send, post, approve, packets, origin, screen, secrets, automatic }) {
  const base = '/studio/projects/' + project;
  const pair = store.comparisons.get(project, pairId);
  const path = base + '/comparisons/' + pairId;
  const guide = store.missions.comparisonDiscussion(project, pair);
  const expected = [...chosen.crew.members, 'Main Studio Agent'];
  const original = { author: chosen.task.specialist, instructions: chosen.task.instructions };
  assert.deepEqual(guide.roles, chosen.crew.roles);
  assert.deepEqual(guide.evidence.check, original);
  const revisionId = pair.candidate_id;
  const canvas = base + '/canvas?comparison=' + pairId + '&revision=' + revisionId;
  const url = path + '/plan';
  const fields = { intent: 'discuss', message: 'What could I check before changing the cue?',
    revisionId, scopeId: store.missions.scope(project).id, requestId: randomUUID(), signature: guide.signature };
  assert.equal((await send(url, { ...fields, signature: 'stale' })).status, 409);
  assert.equal((await send(url, { ...fields, 'role-editor': 'yes' })).status, 400);
  const tab = screen && await screen.context().newPage();
  if (tab) {
    tab.setDefaultTimeout(12000);
    await tab.goto(origin + path);
    const consult = tab.locator('#revision-discussion');
    assert.ok((await consult.innerText()).includes(expected.join(' → ')));
    await consult.getByText('Discuss revision on Canvas').tap();
    await tab.waitForURL(origin + canvas);
    const form = tab.locator('.lc-discussion [data-trial]');
    await form.locator('textarea').fill(fields.message);
    await tab.locator('[data-channel=chat]').tap();
    await tab.locator('#lc-text').fill('Unsent in the other conversation.');
    await tab.locator('[data-channel=review]').tap();
    fields.requestId = await form.locator('[name=requestId]').inputValue();
    await form.locator('[type=submit]').tap();
    await tab.locator('[data-team-reply]').waitFor();
  }
  const start = packets.length;
  const route = await post(url, fields);
  assert.equal(await post(url, fields), route);
  const id = route.split('&discussion=').at(-1);
  const mission = () => store.missions.details(project, id);
  assert.equal(mission().state, automatic ? 'ready' : 'draft');
  assert.deepEqual(mission().tasks.map(task => task.specialist), expected);
  assert.ok(mission().tasks.every(task => task.action === 'plan'));
  await approve(base + '/missions/' + id);
  const messages = packets.slice(start);
  assert.equal(messages.length, expected.length);
  if (process.env.GAMEBRAIN_TEST_REVIEW_TRANSPORT === '1') {
    assert.ok(mission().tasks.every(task => task.model_provider === 'OpenBot transport / Ollama'));
  }
  for (const secret of [...secrets, pair.observations, 'Unsent in the other conversation.']) {
    assert.ok(!JSON.stringify(messages).includes(secret), 'Private observation leaked to a specialist');
  }
  for (const packet of messages) assert.deepEqual(packet.canvasReference.originalCheck, original);
  assert.ok(messages.slice(0, -1).every(item => !item.canvasReference.priorIdea));
  assert.equal(messages.at(-1).canvasReference.priorIdea.status, 'unverified');
  assert.deepEqual(messages.at(-1).canvasReply.replies.map(item => item.author), chosen.crew.members);
  for (let i = 2; i < messages.length - 1; i++) {
    assert.equal(messages[i].delegatedTask.previous.author, expected[i - 1]);
    assert.equal(messages[i].delegatedTask.previous.text, mission().tasks[i - 1].answer);
  }
  if (expected.length > 4) {
    assert.equal(messages.at(-2).delegatedTask.proposal.author, expected[1]);
    assert.equal(messages.at(-2).delegatedTask.proposal.text, mission().tasks[1].answer);
  }
  const check = store.missions.experimentRecheck(project, id);
  const author = expected[1];
  const agreed = chosen.crew.format !== 'game';
  assert.equal(check.reference.revisionId, revisionId);
  assert.deepEqual(check.roles, chosen.crew.roles);
  assert.equal(check.specialist, expected.at(-2));
  assert.equal(check.contribution.author, author);
  if (chosen.reference.filmOutcome) {
    assert.equal(check.outcome.trigger, 'wait');
    assert.equal(check.outcome.seconds, store.comparisons.filmPair(project, pairId).candidate.seconds);
  } else if (chosen.reference.view.source === 'preview') assert.equal(check.reference.view.ms, 1000);
  if (tab) {
    const review = tab.locator('[data-team-reply="' + id + '"]');
    await review.getByText('Try this check on Canvas ↗').waitFor();
    assert.equal(await tab.locator('#lc-text').inputValue(), 'Unsent in the other conversation.');
    assert.equal(await review.locator('.replay-edit').count(), agreed ? 1 : 2);
    const first = review.locator('a, summary').first();
    assert.equal((await first.boundingBox()).y - (await review.boundingBox()).y < 380, true);
    assert.ok((await first.innerText()).includes(agreed ? 'Try this check' : 'Use or adjust'));
    const [practice] = await Promise.all([tab.waitForEvent('popup'), review.getByText('Try this check on Canvas ↗').tap()]);
    await practice.waitForURL(origin + base + '/canvas?recheck=' + id);
    assert.equal(await practice.locator('.lc').getAttribute('data-revision'), revisionId);
    assert.ok((await practice.locator('.lc-recheck h2').first().innerText()).includes(check.specialist));
    if (chosen.reference.view.source === 'preview') await practice.waitForFunction(() => document.querySelector('video')?.currentTime === 1);
    if (check.outcome) {
      assert.match(await practice.locator('.lc-recheck').innerText(), /No input · Wait/u);
      assert.match(await review.locator('[data-craft-review]').innerText(), /Watch the choices on the saved path/u);
    }
    await practice.close();
    if (expected.length > 4) assert.ok((await review.locator('[data-craft-review]').innerText()).includes(expected[2] + ' → ' + expected[3]));
    await review.getByText('Team handoffs').tap();
    for (const name of chosen.crew.members) assert.ok((await review.innerText()).includes(name));
    assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth), 375);
    await review.getByText('Team handoffs').tap();
    await review.getByText('Use or adjust this edit · ' + author, { exact: true }).tap();
    const direction = review.locator(agreed ? '[data-replay-edit]' : '[data-replay-craft]');
    const noteId = await direction.locator('[name=requestId]').inputValue();
    await direction.locator('button[type=submit]').tap();
    await tab.locator('[data-saved-note="' + noteId + '"]').waitFor();
    const saved = store.releaseExperiment(project, noteId);
    assert.equal(saved.revisionId, revisionId);
    assert.equal(saved.contributor, author);
    assert.equal(saved.direction, check.contribution.replayEdit.change);
    assert.deepEqual(saved.returningRoles, chosen.crew.roles);
    assert.equal(saved.returningCheck, check.instructions);
    if (check.outcome) assert.deepEqual(store.canvasNote(project, noteId).filmOutcome, check.outcome);
    assert.equal(await tab.locator('#lc-text').inputValue(), 'Unsent in the other conversation.');
    await tab.close();
  }
  const recheck = base + '/canvas?recheck=' + id;
  assert.equal((await send(recheck)).status, 200);
  const next = await post(recheck, { intent: 'recheck', requestId: randomUUID(), scopeId: fields.scopeId,
    message: 'The cue felt late on the second try.', ideaStatus: 'absent' });
  assert.deepEqual(store.missions.details(project, next.split('/').at(-1)).tasks.map(task => task.specialist), expected);
  await approve(next);
  assert.equal(packets.at(-1).canvasReference.priorIdea.status, 'creator-says-absent');
  assert.deepEqual(store.missions.experimentRecheck(project, next.split('/').at(-1)).roles, chosen.crew.roles);
  const launch = await rehearseDirection({ store, project, pair, chosen, send, post, approve, packets, origin, screen, secrets });
  return { id, launch };
}

test('a rehearsal starts without footage and keeps the artist, editor and creator timing distinct', { timeout: 360_000 }, async t => {
  const model = process.env.GAMEBRAIN_TEST_STAGE_OPENBOT;
  const packets = [], recovery = {};
  const fixture = { provider: 'ollama', model: 'rehearsal', async installedDigest() { return 'a'.repeat(64); },
    async complete({ messages }) {
      const artist = messages[0].content.startsWith('You are the Storyboard Artist.');
      const result = artist
        ? { shot1: { scene: 'Lighthouse at dusk', move: 'Push in' }, shot2: { scene: 'Midnight train', move: 'Hold' },
          reason: 'Move closer to the light, then hold the frame for the train.' }
        : { shot1: { seconds: '3 seconds', sound: 'Bell and strings', cue: 'Halfway in' },
          shot2: { seconds: '2 seconds', sound: 'Low rumble', cue: 'At the start' },
          reason: 'Listen for the bell just before the train arrives.' };
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(result) } };
    } };
  const { store, runner, worker, send, post, mediaRoot, origin, screen } =
    await crewStudio(t, { fixture, packets, recovery, model, delegate: true });
  const canvas = await post('/studio/idea', { requestId: randomUUID(), action: 'save', brief: 'A bell calls the last train home.',
    title: 'The crossing', creator: 'Studio', description: 'A crossing.' });
  const project = canvas.split('/')[3], base = '/studio/projects/' + project;
  const plan = store.missions.saveScope(project, { workspace: await realpath(mediaRoot), mode: 'mission',
    agentIds: [specialistConsultant.id], actions: ['plan'] });
  const boardId = randomUUID();
  const path = await post(base + '/content/storyboards', { title: 'The last crossing', format: 'portrait',
    requestId: boardId, intent: 'A lighthouse wakes the midnight train.' });
  await post(path + '/shots', { expected: '1', title: 'The signal', picture: 'Push in on the lighthouse at dusk.', notes: 'A bell.' });
  await post(path + '/shots', { expected: '2', title: 'The answer', picture: 'Hold as the midnight train pulls in.', notes: 'A rumble.' });
  const stage = path + '/3/rehearse';
  assert.ok((await (await send(path)).text()).includes(stage));
  const approve = async path => {
    const id = path.split('/').at(-1);
    const mission = () => store.missions.details(project, id);
    const { state, reviewKey, tasks } = mission();
    assert.equal(state, 'draft');
    await post(path + '/authorize', { mode: 'mission', reviewed: reviewKey });
    for (let i = 0; i < tasks.length * 2; i++) { await worker.tick(); await runner.stop(); }
    assert.ok(mission().complete, JSON.stringify(mission().tasks.map(task => [task.run_state, task.answer, task.last_error])));
    return mission().tasks;
  };
  const team = await post(path + '/3/stage-team', {});
  assert.equal(await post(path + '/3/stage-team', {}), team);
  const [artist, editor] = await approve(team);
  assert.equal(artist.specialist, 'Storyboard Artist');
  assert.equal(editor.specialist, 'Editor');
  assert.ok(JSON.stringify(packets.at(-1).priorHandoff).includes('shot1'));
  const suggestion = store.missions.stageTeam(project, store.storyboards.get(project, boardId));
  assert.ok(suggestion);
  if (model) {
    assert.equal(editor.model_provider, 'OpenBot transport / Ollama');
    t.diagnostic(JSON.stringify(suggestion));
  }
  assert.match(await (await send(stage)).text(), /Team timing/u);
  assert.equal(store.library.projectAssets(project).length, 0);
  if (!screen || !renderEnabled) {
    assert.equal((await send(stage, {})).status, 409);
    return;
  }
  const access = { scopeId: plan, mode: 'mission', allow: 'film' };
  await post(stage + '?access=1', access);
  assert.equal((await send(stage + '?access=1', access)).status, 409);
  const errors = [];
  screen.on('pageerror', error => errors.push(error.message));
  await screen.goto(origin + stage);
  const overflow = () => screen.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  assert.equal(await overflow(), false);
  assert.deepEqual(errors, []);
  const select = name => screen.locator('select[name="' + name + '"]');
  assert.equal(await select('scene0').inputValue(), suggestion.artist.picks.shot1.scene);
  await select('scene0').selectOption('beacon');
  await select('scene1').selectOption('rail');
  await select('move0').selectOption('push');
  await select('move1').selectOption('still');
  const cue = suggestion.editor.picks.shot1.cue === 'late' ? 'start' : 'late';
  await select('cue0').selectOption(cue);
  await select('seconds0').selectOption('2');
  await select('seconds1').selectOption('3');
  await screen.reload();
  assert.equal(await select('cue0').inputValue(), cue);
  assert.ok(await screen.locator('[data-reset]').isVisible());
  await screen.locator('[data-original]').tap();
  await screen.waitForFunction(() => document.querySelector('[data-status]').textContent.includes('playing'));
  await screen.locator('[data-pause]').tap();
  assert.equal(await select('cue0').inputValue(), cue);
  const at = await screen.locator('[data-seek]').inputValue();
  await screen.locator('.stage-note summary').tap();
  assert.equal(await screen.locator('[data-seek]').inputValue(), at);
  assert.equal(await screen.evaluate(() => document.activeElement.tagName), 'SUMMARY');
  await screen.locator('.stage-note summary').tap();
  await screen.locator('[data-edit]').tap();
  await screen.waitForFunction(() => document.querySelector('[data-clock]').textContent.includes('/ 5 s'));
  await screen.locator('[data-pause]').tap();
  await screen.setViewportSize({ width: 1280, height: 812 });
  assert.equal(await overflow(), false);
  const fields = await screen.locator('#stage-settings').evaluate(form => Object.fromEntries(new FormData(form)));
  assert.equal((await send(stage, { ...fields, scene0: 'file:///untrusted' })).status, 400);
  assert.equal((await send(stage, { ...fields, seconds1: '800' })).status, 400);
  assert.equal((await send(stage, { ...fields, scopeId: plan })).status, 409);
  const mission = await post(stage, fields);
  assert.equal(await post(stage, fields), mission);
  assert.equal((await send(stage, { ...fields, seconds1: '4' })).status, 409);
  const [task] = await approve(mission);
  const [render] = store.content.animatics(project, store.storyboards.get(project, boardId));
  assert.deepEqual(render.animatic.shots.map(shot => shot.scene), ['beacon', 'rail']);
  assert.equal(render.animatic.shots[0].cue, cue);
  assert.deepEqual([render.width, render.height, render.durationSeconds], [720, 1280, 5]);
  assert.equal(task.delivery_id, render.id);
  const review = base + '/content/renders/' + render.id + '/storyboard';
  assert.ok((await (await send(mission)).text()).includes(review));
  assert.ok((await (await send(stage)).text()).includes(review));
  await screen.goto(origin + review);
  await screen.locator('video').evaluate(async video => { video.muted = true; await video.play(); });
  await screen.waitForFunction(() => document.querySelector('video').currentTime > .1);
  assert.equal((await send(review, { expected: '2' })).status, 409);
  assert.equal(store.library.projectAssets(project).length, 0);
  const updated = await post(review, { expected: '3' });
  assert.equal(await post(review, { expected: '3' }), updated);
  assert.equal(store.library.projectAssets(project).length, 1);
  const board = store.storyboards.get(project, boardId);
  assert.equal(board.version, 4);
  assert.deepEqual(board.shots.map(s => [s.video.start, s.video.end]), [[0, 2000], [2000, 5000]]);
  assert.equal(board.shots[0].video.id, board.shots[1].video.id);
  assert.ok(store.storyboards.get(project, boardId, 3).shots.every(s => !s.video));
  assert.equal((await send(stage, { ...fields, requestId: randomUUID() })).status, 409);
  const rough = await post(path + '/4/rough-cut', {});
  await approve(await post(rough + '/render', {}));
  const [cut] = store.content.renders(project, rough.split('/').at(-1));
  assert.ok(Math.abs(cut.durationSeconds - 5) < .1);
  if (!model) {
    const { stdout } = await promisify(execFile)(executable, ['-v', 'error', '-nostdin', '-i',
      join(mediaRoot, 'studio', 'review-media', cut.preview.id), '-vn', '-ar', '8000', '-ac', '1', '-f', 's16le', 'pipe:1'],
    { encoding: 'buffer', timeout: 15000 });
    const peak = (from, to) => {
      let peak = 0;
      for (let i = from * 8000; i < to * 8000; i++) peak = Math.max(peak, Math.abs(stdout.readInt16LE(2 * i)));
      return peak;
    };
    assert.ok(peak(0, 1) < 20);
    assert.ok(peak(1.25, 1.6) > 1500);
    assert.ok(peak(2.25, 4) > 1500);
  }
  const second = board.shots[1];
  await post(path + '/shots/' + second.id + '/save', { expected: '4', title: second.title, picture: second.picture });
  assert.equal((await send(review, { expected: '5' })).status, 409);
  const mixed = path + '/5/rehearse';
  const mixedPage = await (await send(mixed)).text();
  assert.doesNotMatch(mixedPage, /name="scene0"|Team timing/u);
  assert.match(mixedPage, /name="scene1"/u);
  const scopeId = store.missions.saveScope(project, { workspace: await realpath(mediaRoot), mode: 'yolo',
    agentIds: [ffmpegSpecialist.id], actions: ['render'] });
  const pass = { requestId: randomUUID(), scopeId, scene1: 'sunrise', move1: 'still', sound1: 'silence', seconds1: '2', cue1: 'start' };
  const automatic = await post(mixed, pass);
  assert.equal(await post(mixed, pass), automatic);
  assert.equal(store.missions.details(project, automatic.split('/').at(-1)).state, 'ready');
  for (let i = 0; i < 2; i++) { await worker.tick(); await runner.stop(); }
  const [replacement] = store.content.animatics(project, store.storyboards.get(project, boardId));
  assert.equal(replacement.animatic.shots.length, 1);
  assert.equal(store.storyboards.get(project, boardId).version, 5);
  await post(base + '/content/renders/' + replacement.id + '/storyboard', { expected: '5' });
  const latest = store.storyboards.get(project, boardId);
  assert.deepEqual(latest.shots[0], board.shots[0]);
  assert.notEqual(latest.shots[1].video.id, board.shots[1].video.id);
  assert.equal(latest.shots[1].video.end, 2000);
  assert.deepEqual(errors, []);
  recovery.verify = async (restored, builds, state) => {
    assert.deepEqual(restored.storyboards.get(project, boardId, 4), board);
    assert.deepEqual(restored.storyboards.get(project, boardId), latest);
    const files = createLibraryFiles({ storageDirectory: join(state, 'library') });
    const { asset_id, id } = board.shots[0].video;
    await files.verify(restored.library.version(asset_id, id));
    await createReviewMedia({ storageDirectory: join(state, 'review-media') }).verify(restored.content.render(project, cut.id).preview);
  };
});

test('the timing team can propose one bounded change to an eligible placement only', () => {
  const storyboard = { shots: [{ footage: 'A', startSeconds: 0, endSeconds: .15 }, { footage: 'A', startSeconds: 3.2, endSeconds: 3.4 }] };
  const artist = stageRequest({ storyboard, roleId: 'storyboard-artist' });
  const editor = stageRequest({ storyboard, roleId: 'editor' });
  const answer = choice => JSON.stringify({ choice, reason: choice.startsWith('Shot') ?
    'Protect the change in movement.' : 'Does the sound still line up with the action?' });
  assert.throws(() => artist.read(answer('Shot 1')));
  assert.throws(() => editor.read(answer('Change source')));
  assert.throws(() => editor.read(JSON.stringify({ choice: 'Start later', reason: 'Try starting at 2.75 seconds.' })), /timing measurements/u);
  const team = { artist: artist.read(answer('Shot 2')).data.staging, editor: editor.read(answer('Cut away sooner')).data.staging };
  assert.deepEqual(timingExperiment({ shots: [{}, { video: { start: 3200, end: 3400 } }] }, team),
    { index: 1, edge: 'end', delta: 50, start: 3200, end: 3350 });
});

test('whole scene rehearsal plays two trims of one clip around a gap, changes takes and tests a team trim', {
  skip: !renderEnabled || !process.env.GAMEBRAIN_TEST_CHROMIUM, timeout: 360_000
}, async t => {
  const model = process.env.GAMEBRAIN_TEST_SEQUENCE_OPENBOT;
  const packets = [], recovery = {};
  const fixture = { provider: 'ollama', model: 'sequence', async installedDigest() { return 'a'.repeat(64); },
    async complete({ messages }) {
      const artist = messages[0].content.startsWith('You are the Storyboard Artist.');
      const result = artist ? { choice: 'Shot 2', reason: 'Keep the entrance of the subject clear.' }
        : { choice: 'Cut away sooner', reason: 'Does the sound have time to finish before the cut?' };
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(result) } };
    } };
  const { store, runner, worker, send, post, mediaRoot, origin, screen } =
    await crewStudio(t, { fixture, packets, recovery, model, delegate: true });
  const canvas = await post('/studio/idea', { requestId: randomUUID(), action: 'save', brief: 'A train passes the lighthouse.',
    title: 'The night watch', creator: 'Studio', description: 'A passing signal.' });
  const project = canvas.split('/')[3], base = '/studio/projects/' + project;
  const scopeId = store.missions.saveScope(project, { workspace: await realpath(mediaRoot), mode: 'mission',
    agentIds: [specialistConsultant.id, ffmpegSpecialist.id], actions: ['plan', 'render'] });
  const approve = async path => {
    const mission = () => store.missions.details(project, path.split('/').at(-1));
    await post(path + '/authorize', { mode: 'mission', reviewed: mission().reviewKey });
    const length = mission().tasks.length;
    for (let i = 0; i < length * 2; i++) { await worker.tick(); await runner.stop(); }
    assert.ok(mission().complete, JSON.stringify(mission().tasks.map(({ run_state, answer }) => [run_state, answer])));
    return mission().tasks;
  };
  async function footage(scene, seconds, sound) {
    const recipe = { scene, move: 'still', seconds, sound, cue: 'middle' };
    await renderStage([recipe], 'landscape', mediaRoot, { executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, filename: scene });
    const [asset, version] = (await post('/studio/library/assets', { title: scene === 'rail' ? 'Night train' : 'Light sweep',
      file: scene + '.mp4', label: 'Take 1' })).split('#version-');
    await post(asset + '/versions/' + version + '/pin', { projectId: project });
    return { asset, version };
  }
  const a = await footage('beacon', 6, 'bell'), b = await footage('rail', 4, 'train');
  const boardId = randomUUID();
  const path = await post(base + '/content/storyboards', { requestId: boardId, title: 'Night watch', format: 'landscape',
    intent: 'The train crosses the beam of a lighthouse. The bell signals its return.' });
  await post(path + '/shots', { expected: '1', title: 'First sweep', picture: 'The light crosses the water.',
    videoId: a.version, start: '0.25', end: '2.25' });
  await post(path + '/shots', { expected: '2', title: 'The crossing', picture: 'The midnight train passes.', notes: 'A low rumble.' });
  await post(path + '/shots', { expected: '3', title: 'Return', picture: 'The beam crosses again.', notes: 'The bell rings.',
    videoId: a.version, start: '2.5', end: '4.5' });
  const mixed = store.storyboards.get(project, boardId);
  const stage = version => origin + path + '/' + version + '/rehearse';
  const errors = [];
  screen.on('pageerror', error => errors.push(error.message));
  await screen.goto(stage(4));
  const find = selector => screen.locator(selector);
  const value = name => find('[name="' + name + '"]');
  const snapshot = () => find('#stage-settings').evaluate(form => Object.fromEntries(new FormData(form)));
  const position = async i => screen.waitForFunction(n =>
    document.querySelector('[data-jump][aria-current]')?.dataset.jump === String(n), i);
  const checkFit = () => screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  assert.ok(await checkFit());
  assert.ok(await find('[data-save]').isHidden());
  await value('seconds1').selectOption('2');
  await find('[data-edit]').tap();
  const player = find('.stage-monitor video');
  const playing = async min => screen.waitForFunction(time => {
    const video = document.querySelector('.stage-monitor video');
    return !video.hidden && !video.paused && !video.muted && video.currentTime > time;
  }, min);
  await playing(.26);
  await position(1);
  assert.ok(await find('.stage-monitor canvas').isVisible());
  assert.ok(await player.evaluate(video => video.paused));
  await position(2);
  await playing(2.51);
  await find('[data-pause]').tap();
  assert.ok(await player.evaluate(video => video.paused));
  assert.match(await find('[data-clock]').innerText(), /\/ 6 s/u);
  await find('[data-seek]').evaluate(slider => { slider.value = '1.1'; slider.dispatchEvent(new Event('input')); });
  await position(0);
  await screen.waitForFunction(() => Math.abs(document.querySelector('.stage-monitor video').currentTime - 1.35) < .02);
  await find('[data-jump="0"]').tap();
  await find('[data-pause]').tap();
  await playing(.26);
  const choose = async (name, seconds) => {
    await value(name).fill(seconds);
    await value(name).dispatchEvent('change');
  };
  await value('take1').selectOption(b.version);
  await choose('in1', '0.5');
  await choose('out1', '3.5');
  await find('[data-edit]').tap();
  await find('[data-jump="1"]').tap();
  await playing(.51);
  assert.ok((await player.getAttribute('src')).includes(b.version));
  await find('[data-original]').tap();
  await find('[data-jump="1"]').tap();
  assert.ok(await find('.stage-monitor canvas').isVisible());
  assert.equal(await value('take1').inputValue(), b.version);
  const fields = await snapshot();
  const save = path + '/4/takes';
  assert.equal((await send(path + '/4/rehearse', { ...fields, scopeId })).status, 409);
  assert.equal((await send(save, { ...fields, out1: '6' })).status, 409);
  assert.equal((await send(save, { ...fields, out1: '0.52' })).status, 400);
  assert.equal((await send(save, { ...fields, take2: '' })).status, 409);
  store.library.unpin(project, b.version);
  assert.equal((await send(save, fields)).status, 409);
  assert.deepEqual(store.storyboards.get(project, boardId), mixed);
  await post(b.asset + '/versions/' + b.version + '/pin', { projectId: project });
  await find('[data-save] button').tap();
  await screen.waitForURL(stage(5));
  assert.equal(await post(save, fields), path + '/5/rehearse');
  assert.equal((await send(save, { ...fields, out2: '4' })).status, 409);
  const original = store.storyboards.get(project, boardId);
  assert.equal(original.version, 5);
  assert.deepEqual(original.shots.map(({ video: v }) => [v.id, v.start, v.end]),
    [[a.version, 250, 2250], [b.version, 500, 3500], [a.version, 2500, 4500]]);
  const initialCut = await post(path + '/5/rough-cut', {});
  await approve(await post(initialCut + '/render', {}));
  const [baseline] = store.content.renders(project, initialCut.split('/').at(-1));
  assert.ok(Math.abs(baseline.durationSeconds - 7) < .1);
  async function checkSoundtrack(render, seconds) {
    const { stdout } = await promisify(execFile)(probe, ['-v', 'error', '-select_streams', 'a:0',
      '-show_entries', 'stream=time_base,duration:packet=pts', '-of', 'json', join(mediaRoot, 'studio', 'review-media', render.preview.id)],
    { windowsHide: true });
    const { streams: [audio], packets } = JSON.parse(stdout);
    assert.equal(audio.time_base, '1/48000');
    assert.ok(packets.length > 250);
    // A new AAC encoder per shot adds priming packets at both cuts.
    for (let n = 1; n < packets.length; n++) assert.equal(packets[n].pts - packets[n - 1].pts, 1024, 'audio packet ' + n);
    assert.ok(Math.abs(Number(audio.duration) - seconds) < .002);
  }
  await checkSoundtrack(baseline, 7);
  const before = store.content.details(project, initialCut.split('/').at(-1)).clips;
  const mission = await post(path + '/5/stage-team', {});
  const [artist, editor] = await approve(mission);
  assert.equal(packets.at(-1).priorHandoff, artist.answer);
  assert.equal(packets.at(-1).storyboard.shots.shot3.startSeconds, 2.5);
  const team = store.missions.stageTeam(project, original);
  const trim = timingExperiment(original, team);
  assert.ok(trim);
  if (model) {
    assert.equal(editor.model_provider, 'OpenBot transport / Ollama');
    t.diagnostic(JSON.stringify({ team, trim }));
  }
  await screen.reload();
  assert.ok(await checkFit());
  assert.ok(await find('[data-save]').isHidden());
  assert.ok(await find('[data-next]').isVisible());
  const viewport = screen.viewportSize();
  await screen.setViewportSize({ width: 320, height: 740 });
  assert.ok(await checkFit());
  assert.ok(await find('[data-next]').evaluate(node => node.getBoundingClientRect().bottom <= innerHeight));
  await screen.setViewportSize(viewport);
  await find('[data-compare]').tap();
  assert.equal(await find('[data-seek]').getAttribute('max'), '6.5');
  await find('[data-original]').tap();
  assert.equal(await find('[data-seek]').getAttribute('max'), '7');
  const later = trim.edge === 'start';
  const opposite = (later ? 'out' : 'in') + trim.index;
  const personal = String((later ? trim.end - 100 : trim.start + 100) / 1000);
  await choose(opposite, personal);
  const myTrims = await snapshot();
  await find('[data-apply]').tap();
  assert.equal(await value(opposite).inputValue(), personal);
  await screen.getByRole('button', { name: 'Undo team trim' }).tap();
  assert.deepEqual(await snapshot(), myTrims);
  await choose(opposite, String((later ? trim.start + 50 : trim.end - 50) / 1000));
  const conflict = await snapshot();
  await find('[data-apply]').tap();
  assert.match(await find('[data-status]').innerText(), /less than 0.1 s/u);
  assert.deepEqual(await snapshot(), conflict);
  await find('[data-reset]').tap();
  await find('[data-apply]').tap();
  assert.ok(await find('[data-save]').isVisible());
  assert.ok(await find('[data-next]').isHidden());
  assert.equal(await value('in' + trim.index).inputValue(), String(trim.start / 1000));
  assert.equal(await value('out' + trim.index).inputValue(), String(trim.end / 1000));
  assert.equal(store.storyboards.get(project, boardId).version, 5);
  await screen.setViewportSize({ width: 1280, height: 812 });
  await find('[data-edit]').click();
  await playing(.25);
  assert.ok(await checkFit());
  await find('[data-save] button').click();
  await screen.waitForURL(stage(6));
  assert.ok(await find('[data-save]').isHidden());
  const chosen = store.storyboards.get(project, boardId);
  assert.equal(chosen.shots[trim.index].video.end, trim.end);
  assert.deepEqual(store.content.details(project, initialCut.split('/').at(-1)).clips, before);
  assert.deepEqual(store.storyboards.get(project, boardId, 5), original);
  const revised = await post(path + '/6/rough-cut', {});
  await approve(await post(revised + '/render', {}));
  const [render] = store.content.renders(project, revised.split('/').at(-1));
  assert.ok(Math.abs(render.durationSeconds - 6.5) < .1, String(render.durationSeconds));
  await checkSoundtrack(render, 6.5);
  const playable = base + '/content/playable-film?render=' + render.id;
  assert.ok((await (await send(revised)).text()).includes(playable));
  assert.match(await (await send(playable)).text(), /prefilled opening scene/u);
  assert.equal(store.playableFilms.draft(project), null);
  const film = base + '/content/playable-film';
  const graph = { version: '0', title: 'Night watch', opening: 's1', intent: 'save',
    'scene-s1-label': 'Night watch', 'scene-s1-render': baseline.id,
    'scene-s1-choice-0': 'Board the train', 'scene-s1-target-0': 's2',
    'scene-s1-choice-1': 'Stay on watch', 'scene-s1-target-1': 's3',
    'scene-s1-wait': '2', 'scene-s1-timing': 'during', 'scene-s1-seconds': '2' };
  for (const [id, title, source] of [['s2', 'Last carriage', b], ['s3', 'Watch the beam', a]]) {
    const cut = await post(base + '/content/cuts', { title, format: 'landscape' });
    await post(cut + '/clips', { versionId: source.version, start: '0', end: '1.5' });
    await approve(await post(cut + '/render', {}));
    graph['scene-' + id + '-label'] = title;
    graph['scene-' + id + '-render'] = store.content.renders(project, cut.split('/').at(-1))[0].id;
  }
  await post(film, graph);
  const originalDraft = store.playableFilms.draft(project);
  await screen.setViewportSize({ width: 375, height: 812 });
  await screen.goto(origin + playable);
  assert.equal(await find('[data-film-scene]').count(), 3);
  const opening = find('[data-film-scene="s1"]');
  await opening.locator('.film-retake summary').tap();
  const previews = opening.locator('video');
  for (const i of [0, 1]) await previews.nth(i).evaluate(async clip => { clip.muted = true; await clip.play(); });
  assert.ok(await previews.first().evaluate(clip => clip.paused));
  await opening.locator('.film-retake summary').tap();
  await screen.waitForFunction(() => {
    const panel = document.querySelector('.film-retake details');
    return !panel.open && [...panel.querySelectorAll('video')].every(clip => clip.paused);
  });
  assert.ok(await checkFit());
  const replace = opening.locator('[data-replace-render]');
  await replace.tap();
  assert.equal(await value('scene-s1-render').inputValue(), render.id);
  await replace.tap();
  assert.equal(await value('scene-s1-render').inputValue(), baseline.id);
  await replace.tap();
  assert.deepEqual(store.playableFilms.draft(project), originalDraft);
  await Promise.all([screen.waitForNavigation(), screen.getByRole('button', { name: 'Save draft' }).tap()]);
  const updatedDraft = store.playableFilms.draft(project);
  const expected = structuredClone(originalDraft.scenes);
  expected[0].renderId = render.id;
  assert.deepEqual(updatedDraft.scenes, expected);
  assert.equal(updatedDraft.opening, 's1');
  for (const manual of [true, false]) {
    await screen.goto(origin + film + '/rehearse?version=' + updatedDraft.version);
    await screen.getByRole('button', { name: 'Start film' }).tap();
    await screen.waitForFunction(() => document.querySelector('video').currentTime > 0);
    assert.ok(Math.abs(await find('video').evaluate(clip => clip.duration) - 6.5) < .1);
    await find('video').evaluate(clip => { clip.currentTime = clip.duration - 1.7; });
    if (manual) await screen.getByRole('button', { name: 'Board the train' }).tap();
    await screen.getByRole('heading', { name: manual ? 'Last carriage' : 'Watch the beam', exact: true }).waitFor();
  }
  assert.deepEqual(errors, []);
  recovery.verify = async (restored, builds, state) => {
    assert.deepEqual(restored.playableFilms.draft(project), updatedDraft);
    assert.deepEqual(restored.storyboards.get(project, boardId, 4), mixed);
    assert.deepEqual(restored.storyboards.get(project, boardId, 5), original);
    assert.deepEqual(restored.storyboards.get(project, boardId), chosen);
    assert.deepEqual(restored.missions.stageTeam(project, original), team);
    await createReviewMedia({ storageDirectory: join(state, 'review-media') }).verify(restored.content.render(project, render.id).preview);
  };
});

test('teasers keep a late opening, repeated placements and custom game events separate', async () => {
  const clip = 'media/' + randomUUID() + '.mp4';
  const scene = (id, choices) => ({ id, label: 'Same shot', clip, choices });
  const film = { opening: 's3', scenes: [scene('s1', [{ label: 'Leave', next: 's2' }]), scene('s2', []),
    scene('s3', [{ label: 'Wait', next: 's1' }, { label: 'Go', next: 's2' }])] };
  const file = { path: clip, bytes: 10, sha256: 'same' };
  const build = { id: 'film', playableFilm: {}, files: [{ path: 'index.html', bytes: 600 }, file] };
  const webBuilds = { async *archiveChunks() {
    yield Buffer.from('<script type="application/json" id="film">' + JSON.stringify(film) + '</script>');
  } };
  const { opening, paths } = await savedFilmPaths(build, webBuilds);
  assert.equal(opening, 's3');
  assert.equal(paths.values().next().value.reference.fromId, 's1');
  const scenes = await buildMoments(build, webBuilds);
  assert.equal(scenes.size, 3);
  assert.notEqual(sceneToken('film', scenes.get('s1')), sceneToken('film', scenes.get('s3')));
  const plan = { projectId: 'project', revisionId: 'film', source: scenes.get(opening) };
  const changed = { ...build, files: [build.files[0], { ...file, sha256: 'changed' }] };
  await assert.rejects(stageSceneTeaser(plan, undefined, { webBuilds, getWebRevision: () => ({ build: changed }) }),
    /selected scene changed/);
  const game = { id: 'game', cinematic: { kind: 'custom', cues: ['ridge.lock', 'ridge.open'].map(event =>
    ({ event, file: 'clip-1.webm', sha256: 'same' })) }, files: [{ ...file, path: 'gb-cinematics/clip-1.webm' }] };
  const events = await buildMoments(game);
  assert.equal(events.size, 2);
  assert.notEqual(sceneToken('game', events.get('event-ridge.lock')), sceneToken('game', events.get('event-ridge.open')));
  for (const [revisionId, items] of [['film', scenes], ['game', events]]) {
    const [first, second] = items.values();
    const source = sceneToken(revisionId, first);
    const [a, b, wrong, duplicate] = ['a', 'b', 'c', 'd'].map(letter => letter.repeat(64));
    const responses = createTeaserResponses(null, null, {
      render(projectId, id) {
        return { id, playableTeaser: { projectId, revisionId, source: id === wrong ? second : first },
          durationSeconds: 1.25, preview: { sha256: id === duplicate ? a : id } };
      }
    });
    assert.equal(responses.pair('project', revisionId, source, a, b).b.id, b);
    for (const other of [wrong, duplicate]) {
      assert.throws(() => responses.pair('project', revisionId, source, a, other), /different clips/);
    }
  }
  game.cinematic.cues[1].sha256 = 'different';
  await assert.rejects(buildMoments(game), /Restore the original/);
});

async function teaserStudio(t, { packets, recovery, game = false, branching = false }) {
  const fixture = { provider: 'ollama', model: 'teaser', async installedDigest() { return 'a'.repeat(64); },
    async complete({ format }) {
      const packet = packets.at(-1);
      if (packet.priorPlacement) {
        const content = packet.channel ? JSON.stringify({ title: 'Night watch', copy: 'When the lift stops, listen for the clock.' })
          : packet.priorHandoff ? 'Keep the clip and channel fixed. Test one opening line for seven days.'
            : 'One visit cannot explain the first impression. Ask what viewers expected next.';
        return { complete: true, message: { role: 'assistant', content } };
      }
      if (packet.releaseObservation) {
        const content = observationFixture(format);
        return { complete: true, message: { role: 'assistant', content: JSON.stringify(content) } };
      }
      const prompt = branching ? 'Would you wait for the bell or force the doors?'
        : game ? 'Which track will you choose when the clock ticks?' : 'How many seconds would you wait before calling for help?';
      const lines = [prompt, 'What would you listen for in the silence?',
        'Which sound would you use to introduce this moment?', 'What would you like to know about the ticking?'];
      const content = format.properties.questionFirst ? { title: 'Night shift',
        question: lines[packets.filter(item => item.releaseEvidence && item.delegatedTask).length - 1], questionFirst: packets.length % 2 === 0 }
        : Object.fromEntries(format.required.map(key => [key, format.properties[key].enum[0]]));
      if (packet.releaseBriefing?.kit && content.reason && !branching) content.choice = 'check2';
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(content) } };
    } };

  const transport = process.env.GAMEBRAIN_TEST_TEASER_TRANSPORT === '1';
  const { store, runner, worker, send, post, mediaRoot, reviewMedia, origin, screen, browser, webBuilds, libraryFiles } =
    await crewStudio(t, { fixture, packets, recovery, delegate: true, transport });
  const project = store.createProject({ title: 'Night shift', creator: 'Studio', description: 'Secret ending in the lift.', media: game ? 'game' : 'film' });
  const base = '/studio/projects/' + project;
  const scopeId = store.missions.saveScope(project, { workspace: await realpath(mediaRoot), mode: 'mission',
    agentIds: [ffmpegSpecialist.id, specialistConsultant.id], actions: ['render', 'plan'] });
  async function run(path) {
    const details = () => store.missions.details(project, path.split('/').at(-1));
    assert.equal(details().state, 'draft');
    await post(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
    for (let i = 0; i < details().tasks.length * 2; i++) { await worker.tick(); await runner.stop(); }
    const result = details();
    assert.ok(result.complete, JSON.stringify(result.tasks.map(task => [task.run_state, task.last_error])));
    return result;
  }
  const opening = { scene: 'lift', move: 'push', seconds: 5, sound: 'clock', cue: 'late' };
  const clip = !branching && await renderStage([opening], 'landscape', mediaRoot, { executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM });
  const save = async label => store.addRevision(project, { label, destination: 'watch', notes: 'Secret timing notes.' },
    null, await reviewMedia.retainRender(clip), null, null, { hostVideo: true });
  async function gameEvent(label) {
    const { assetId, versionId } = await libraryFiles.attach('stage.mp4', file => store.library.save(null,
      { title: 'Private movement', label: 'Original source' }, file));
    store.library.pin(project, assetId, versionId);
    const entry = await readFile(new URL('../src/signal-keeper.html', import.meta.url));
    const original = await webBuilds.assemble([{ path: 'index.html', content: entry }], candidate =>
      store.addRevision(project, { label: label + ' · game', destination: 'browser', notes: 'Private notes' }, null, null, candidate));
    const fingerprint = webBuildFingerprint(store.revisionWebBuild(project, original).build);
    const result = await post(base + '/revisions/' + original + '/cinematics', {
      fingerprint, clip0: versionId, when0: 'custom', event0: 'shift.start', label });
    return new URL(result, origin).searchParams.get('revision');
  }
  const renders = new Map();
  async function interactive(label) {
    if (!renders.size) {
      for (const shot of [opening, { scene: 'arrival', move: 'pull', seconds: 2, sound: 'train', cue: 'start' }]) {
        const board = store.storyboards.create(project, { requestId: randomUUID(), title: shot.scene,
          intent: 'Compare the two outcomes.', format: 'landscape' });
        store.storyboards.update(project, board, 'add', randomUUID(), { expected: '1', title: shot.scene, picture: shot.scene });
        const mission = store.missions.draftAnimatic(project, board, 2, { scopeId, requestId: randomUUID(),
          ...Object.fromEntries(Object.entries(shot).map(([key, value]) => [key + '0', String(value)])) },
          (task, input) => runner.validateTask(task, input));
        const renderId = (await run(base + '/missions/' + mission)).tasks[0].delivery_id;
        renders.set(renderId, store.content.render(project, renderId));
      }
    }
    const [lift, train] = renders.keys();
    const graph = { title: label, opening: 's1', scenes: [
      { id: 's1', label: 'The lift stalls', renderId: lift, choices: [{ label: 'Wait', next: 's2' }, { label: 'Open', next: 's3' }] },
      { id: 's2', label: 'Still waiting', renderId: lift, choices: [] },
      { id: 's3', label: 'The midnight train', renderId: train, choices: [] }
    ] };
    validateFilm(graph);
    return assemblePlayableFilm({ graph, renders }, { webBuilds, reviewMedia }, build =>
      store.addRevision(project, { label, destination: 'browser', notes: 'Secret branch' }, null, null, build));
  }
  const saveRevision = branching ? interactive : game ? gameEvent : save;
  const revisionId = await saveRevision('Between floors');
  const moment = branching ? 's2' : game ? 'event-shift.start' : 'cut';
  const scene = base + '/revisions/' + revisionId + '/teasers/' + moment;
  const visit = async path => {
    const res = await screen.goto(origin + path) ?? await screen.reload();
    assert.equal(res.status(), 200, (await screen.locator('body').innerText()).slice(0, 350));
    assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  };
  return { store, send, post, screen, project, base, scopeId, run, save: saveRevision, revisionId, scene, visit, origin, browser, moment, worker, runner };
}

test('a scene teaser takes one public sentence through the launch team without sharing the private cut', {
  skip: !renderEnabled || !process.env.GAMEBRAIN_TEST_CHROMIUM, timeout: 240_000
}, async t => {
  const packets = [], recovery = {};
  const { store, send, post, screen, project, base, scopeId, run, save, revisionId, scene, visit } =
    await teaserStudio(t, { packets, recovery });
  await visit(base + '/canvas?revision=' + revisionId);
  assert.equal(await screen.getByRole('link', { name: /Make a teaser/ }).getAttribute('href'), scene);
  const fields = selector => screen.locator(selector).evaluate(el => Object.fromEntries(new FormData(el)));
  await visit(scene);
  const video = screen.locator('video').first();
  await screen.getByRole('button', { name: 'Set start here' }).waitFor();
  await video.evaluate(v => { v.currentTime = 3.25; });
  await screen.getByRole('button', { name: 'Set start here' }).tap();
  await screen.locator('[name=end]').fill('4.75');
  await screen.getByLabel('Teaser title').fill('Between ticks');
  await screen.locator('[name=framing]').selectOption('fill');
  await screen.locator('[name=focus]').fill('54');
  assert.equal(await video.evaluate(v => v.style.objectPosition), '54% 54%');
  await screen.getByRole('button', { name: 'Play selection' }).tap();
  await screen.waitForFunction(() => {
    const v = document.querySelector('video');
    return v.paused && !v.seeking && Math.abs(v.currentTime - 4.75) < .01;
  });
  const form = await fields('[data-trim]');
  assert.equal(form.start, '3.25');
  assert.equal(form.scopeId, scopeId);
  const later = await save('Another revision');
  const changed = scene.replace(revisionId, later);
  assert.equal((await send(changed, form)).status, 409);
  assert.equal((await send(scene, { ...form, end: '34' })).status, 400);
  assert.equal((await send(scene, { ...form, focus: '-1' })).status, 400);
  const renderPath = await post(scene, form);
  assert.equal(await post(scene, form), renderPath);
  assert.equal((await send(scene, { ...form, focus: '50' })).status, 409);
  const teaserId = (await run(renderPath)).tasks[0].delivery_id;
  const render = store.content.render(project, teaserId);
  assert.deepEqual([render.width, render.height, render.durationSeconds], [720, 1280, 1.5]);
  assert.ok((await (await send(renderPath)).text()).includes(scene + '#teaser-' + teaserId));
  await visit(scene + '#teaser-' + teaserId);
  const asset = scene + '/' + teaserId;
  const brief = { ...await fields('form[action$="/brief"]'), audience: 'Fans of quiet suspense',
    positioning: 'Invite curiosity without revealing the explanation.', goal: 'Ask for a first reaction.' };
  assert.equal(await post(asset + '/brief', brief), scene + '#teaser-' + teaserId);
  await visit(scene + '#teaser-' + teaserId);
  const publicDetail = 'The lift stops between floors. Then the clock starts ticking.';
  await screen.locator('[name=publicDetail]').fill(publicDetail);
  const pitch = await fields('form[action$="/mission"]');
  assert.equal((await send(asset + '/mission', { ...pitch, publicDetail: '' })).status, 400);
  assert.equal((await send(asset + '/mission', { ...pitch, version: '0' })).status, 409);
  assert.equal((await send(changed + '/' + teaserId + '/mission', { ...pitch, revisionId: later })).status, 409);
  const path = await post(asset + '/mission', pitch);
  assert.equal(await post(asset + '/mission', pitch), path);
  assert.equal((await send(asset + '/mission', { ...pitch, publicDetail: 'Different' })).status, 409);
  const team = await run(path);
  assert.equal(team.tasks.length, 5);
  assert.ok((await (await send(path)).text()).includes(scene + '#teaser-' + teaserId));
  assert.equal(packets.length, 5);
  for (const [i, packet] of packets.entries()) {
    assert.deepEqual(packet.releaseEvidence, { publicDetail, publiclyAvailable: false });
    assert.ok(!JSON.stringify(packet).match(/Secret|Between floors|Another revision/));
    if (i) assert.ok(packet.delegatedTask?.assignment);
  }
  await visit(scene + '#teaser-' + teaserId);
  const check = (studio, approvals) => {
    const latest = studio.marketing.teaserCampaign(project, revisionId).latest.get(teaserId);
    assert.equal(latest.copy.length, 4);
    for (const line of latest.copy) {
      assert.equal(Boolean(line.approved_at), approvals && line.channel === 'social');
      assert.ok(line.copy.includes(publicDetail));
    }
    assert.equal(studio.marketing.teaserCampaign(project, later).latest.size, 0);
    return latest.copy.find(line => line.channel === 'social');
  };
  const social = check(store, false);
  assert.equal(await screen.locator('article summary').filter({ hasText: 'Draft' }).count(), 4);
  assert.ok(!(await (await send(changed)).text()).includes(publicDetail));
  assert.equal((await send(changed + '/' + teaserId + '/press', {})).status, 409);
  const press = await post(asset + '/press', {});
  assert.ok(press.startsWith(base + '/marketing?revision=' + revisionId + '#media-'));
  assert.equal(await post(asset + '/press', {}), press);
  assert.throws(() => store.marketing.prelaunchKit(project, revisionId), /Approve/);
  const marketing = base + '/marketing';
  await post(marketing + '/assets/' + social.asset + '/approve', { version: '1' });
  assert.equal(store.marketing.prelaunchKit(project, revisionId).versions.length, 0);
  await post(marketing + '/media/' + press.split('#media-')[1] + '/approve', {});
  const kit = await send(marketing + '/prelaunch/export?revision=' + revisionId);
  assert.equal(kit.status, 200);
  const archive = Buffer.from(await kit.arrayBuffer());
  const files = zipEntries(archive);
  const manifest = JSON.parse(files.get('press-kit.json'));
  assert.deepEqual(manifest.copy, [{ title: 'Night shift', copy: social.copy, channel: 'social' }]);
  assert.equal(manifest.media.length, 1);
  assert.deepEqual([...files.keys()], ['press-kit.json', 'release-copy.txt', manifest.media[0].path]);
  assert.equal(createHash('sha256').update(files.get(manifest.media[0].path)).digest('hex'), render.preview.sha256);
  assert.doesNotMatch(JSON.stringify(manifest) + files.get('release-copy.txt'), /Secret|Another revision|Fans of quiet|Campaign goal/);
  assert.deepEqual(store.catalog(), []);
  recovery.verify = async (restored, builds, state) => {
    check(restored, true);
    const media = restored.content.render(project, teaserId).preview;
    await createReviewMedia({ storageDirectory: join(state, 'review-media') }).verify(media);
  };
});

for (const branching of [false, true]) test('prepares one tracked teaser for a ' + (branching ? 'playable film' : 'standalone film'), {
  skip: !renderEnabled || !process.env.GAMEBRAIN_TEST_CHROMIUM, timeout: 240_000
}, async t => {
  const packets = [], recovery = {};
  const { store, send, post, screen, project, base, run, revisionId, scene, visit, origin } =
    await teaserStudio(t, { packets, recovery, branching });
  const readForm = selector => screen.locator(selector).evaluate(el => Object.fromEntries(new FormData(el)));
  await visit(scene);
  const job = await run(await post(scene, { ...await readForm('[data-trim]'), requestId: randomUUID(),
    start: '1.25', end: '3.75', title: 'The clock', framing: 'fit', format: 'landscape', focus: '50' }));
  const render = job.tasks[0].delivery_id;
  const clip = scene + '/' + render;
  const card = '#teaser-' + render;
  await visit(scene);
  await post(clip + '/brief', { ...await readForm(card + ' form[action$="/brief"]'), audience: 'Festival guests',
    positioning: 'Suspense', goal: 'Check the first invitation.' });
  await visit(scene);
  await run(await post(clip + '/mission', { ...await readForm(card + ' form[action$="/mission"]'),
    publicDetail: 'The clock starts ticking.' }));
  const desk = clip + '/kit';
  await post(desk, { intent: 'pin' });
  const { media, copy } = store.teaserKits.desk(project, revisionId, render);
  const words = copy.find(item => item.channel === 'social');
  await post(desk, { intent: 'approve', mediaId: media.id });
  await post(desk, { intent: 'copy', copyId: words.id, version: '1' });
  if (branching) {
    const scope = store.missions.scope(project);
    store.missions.saveScope(project, { ...scope, actions: ['plan', 'test'], agentIds: [...scope.agents, browserQaSpecialist.id] });
    await run(await post(base + '/workbench/browser-qa', { intent: 'film', revisionId, profile: 'phone' }));
  }
  store.review(project, revisionId, { decision: 'accepted', reviewer: 'Fixture', evidence: 'Reviewed cut.' });
  const release = store.publish(project, revisionId);
  const link = await post(desk, { intent: 'save', mediaId: media.id, copyId: words.id, version: '1', target: release });
  const kitId = new URL(link, origin).searchParams.get('saved');
  await visit(base + '/revisions/' + revisionId + '/rehearsal?kit=' + kitId);
  const path = await screen.getByRole('link', { name: 'Plan a placement' }).getAttribute('href');
  await visit(path);
  const video = screen.getByLabel('Approved campaign teaser');
  await video.evaluate(player => player.play());
  await screen.waitForFunction(() => document.querySelector('#plan-copy video').currentTime > 0);
  const form = { ...await readForm('#plan-copy form'), destination: 'Shorts', day: '2027-02-13' };
  await post(path, form);
  const route = base + '/marketing/launch/' + form.requestId;
  const { campaign_id: campaign } = store.launchPlan.pressHandoff(project, form.requestId);
  const zip = zipEntries(Buffer.from(await (await send(route + '/press')).arrayBuffer()));
  const summary = JSON.parse(zip.get('press-kit.json'));
  assert.equal(summary.releaseUrl, origin + '/releases/' + release + '?campaign=' + campaign);
  assert.equal(summary.media[0].sha256, store.content.render(project, render).preview.sha256);
  assert.equal(summary.copy[0].copy, words.copy);
  await post(route + '/deliver', { receipt: 'Private fixture receipt' });
  assert.equal((await send('/releases/' + release + '/activity', { campaign, kind: 'visit', browser: randomUUID() })).status, 204);
  const request = { scopeId: store.missions.scope(project).id, requestId: randomUUID() };
  const mission = await post(route + '/follow-up', request);
  await visit(path);
  const panel = screen.locator('.placement-team');
  assert.equal(await panel.getByText('Review team assignment').getAttribute('href'), mission);
  const team = await run(mission);
  assert.equal(team.tasks.length, 3);
  const replies = packets.filter(packet => packet.priorPlacement);
  assert.equal(replies.length, 3);
  for (const packet of replies) {
    assert.deepEqual(packet.priorPlacement.teaser, { startMs: 1250, endMs: 3750 });
    assert.equal(packet.priorPlacement.visits, 1);
    assert.equal(packet.priorPlacement.sentCopy.copy, words.copy);
    assert.ok(!JSON.stringify(packet).includes(kitId));
    assert.doesNotMatch(JSON.stringify(packet), /Private fixture receipt|Secret timing notes|Secret branch/u);
  }
  assert.match(replies[0].instructions, /Do not claim to have watched/u);
  assert.match(replies[1].priorHandoff, /One visit/u);
  assert.match(replies[2].priorHandoff, /seven days/u);
  await visit(path);
  assert.equal(await panel.getByText('Open team handoffs').getAttribute('href'), mission);
  assert.match(await panel.innerText(), /Marketing & Audience Lead[\s\S]*seven days/u);
  const draftLink = await panel.getByRole('link', { name: /Review draft · Social Media Specialist/ }).getAttribute('href');
  await visit(draftLink);
  const prior = screen.locator('#wording .copy-detail');
  assert.equal(await prior.getByText('Previous placement').getAttribute('href'), base + '/marketing/launch#placement-' + form.requestId);
  assert.equal(await prior.locator('.prose').first().textContent(), words.copy);
  assert.equal(await prior.locator('.prose').last().textContent(), replies[2].priorHandoff);
  assert.equal(await screen.locator('#copy-editor [name=title]').inputValue(), 'Night watch');
  assert.equal(await screen.locator('#copy-editor [name=copy]').inputValue(), 'When the lift stops, listen for the clock.');
  const next = await post(route + '/follow-up', { ...request, requestId: randomUUID() });
  await visit(path);
  assert.equal(await panel.getByText('Review team assignment').getAttribute('href'), next);
  assert.doesNotMatch(await panel.innerText(), /seven days|Review draft/u);
  await visit(draftLink);
  assert.equal(await prior.locator('.prose').last().textContent(), replies[2].priorHandoff);
  const storeAssetId = store.launchPlan.pressHandoff(project, form.requestId).versions[0].asset_id;
  recovery.verify = restored => {
    const delivery = () => restored.launchPlan.pressHandoff(project, form.requestId);
    assert.equal(delivery().kit_id, kitId);
    assert.equal(delivery().versions[0].sha256, summary.media[0].sha256);
    assert.equal(delivery().campaign_id, campaign);
    restored.library.unpin(project, media.version_id);
    assert.throws(delivery, { status: 409 });
    restored.library.pin(project, storeAssetId, media.version_id);
    assert.equal(delivery().release_id, release);
    restored.marketing.retireMedia(project, media.id);
    const replacement = restored.marketing.draftMedia(project, { revisionId, versionId: media.version_id });
    restored.marketing.approveMedia(project, replacement);
    assert.throws(delivery, { status: 409 });
    assert.equal(restored.launchPlan.details(project).placements[0].kit_available, 0);
  };
});

for (const kind of ['film', 'game event', 'playable film']) test('teaser reactions and an approved kit survive restore for a ' + kind, {
  skip: !renderEnabled || !process.env.GAMEBRAIN_TEST_CHROMIUM, timeout: 240_000
}, async t => {
  const packets = [], recovery = {};
  const game = kind === 'game event', branching = kind === 'playable film';
  const { store, send, post, screen, project, base, run, save, revisionId, scene, visit, origin, browser, moment, worker, runner } =
    await teaserStudio(t, { packets, recovery, game, branching });
  await visit(scene);
  const fields = selector => screen.locator(selector).evaluate(el => Object.fromEntries(new FormData(el)));
  const source = await fields('[data-trim]');
  const render = async form => (await run(await post(scene, form))).tasks[0].delivery_id;
  const trim = (start, title) => render({ ...source, requestId: randomUUID(), title, start,
    end: '4.95', framing: 'fill', format: 'landscape', focus: '48' });
  const a = await trim('0.5', 'The wait');
  const b = await trim('3.25', 'Last call');
  const pair = scene + '/compare/' + a + '/' + b;
  await visit(scene);
  await screen.getByRole('button', { name: 'Compare teasers' }).tap();
  await screen.waitForURL(origin + pair);
  assert.equal((await send(scene, { intent: 'compare', a, b: a })).status, 409);
  const newer = await save('Another revision');
  assert.equal((await send(pair.replace(revisionId, newer))).status, 409);
  const invite = slot => post(pair, { intent: 'invite', slot });
  const address = async slot => {
    await invite(slot);
    await visit(pair);
    return screen.locator('#cut-' + slot + ' [data-link]').inputValue();
  };
  const reply = (token, action, fields) => send('/first-screening', { token, action, ...fields });
  const start = link => reply(link.split('#')[1], 'start');
  const closed = await address('a');
  await post(pair, await fields('#cut-a form'));
  assert.equal((await start(closed)).status, 410);
  const left = store.content.render(project, a);
  const abandoned = await (await start(await address('a'))).json();
  assert.equal((await reply(abandoned.token, 'leave')).status, 200);
  assert.deepEqual(store.teaserResponses.list(left), []);
  const extra = await (await start(await address('a'))).json();
  const mark = { positionMs: '1', muted: 'false', captions: 'false', observation: 'Unselected private note' };
  for (const change of [{ positionMs: extra.durationMs }, { positionMs: '-1' }, { muted: '1' }, { captions: 'true' }]) {
    assert.equal((await reply(extra.token, 'send', { ...mark, ...change })).status, 400);
  }
  assert.equal((await reply(extra.token, 'send', mark)).status, 200);
  assert.equal((await reply(extra.token, 'send', mark)).status, 410);
  const links = [await address('a'), await address('b')];
  assert.notEqual(...links);
  const notes = ['I expect the bell to ring when the doors open.', 'That light makes me think the lift will stop.'];
  for (const [i, link] of links.entries()) {
    const viewer = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    viewer.setDefaultTimeout(8000);
    await viewer.goto(link);
    await viewer.locator('[data-start]').tap();
    await viewer.locator('[data-mark]:enabled').waitFor();
    const video = viewer.locator('video');
    assert.equal(await video.count(), 1);
    assert.equal(await viewer.locator('[data-question]').isVisible(), false);
    const media = await video.getAttribute('src');
    const bytes = Buffer.from(await (await send(media)).arrayBuffer());
    assert.equal(createHash('sha256').update(bytes).digest('hex'), store.content.render(project, i ? b : a).preview.sha256);
    await video.evaluate(async (v, muted) => { v.muted = muted; await v.play(); }, Boolean(i));
    await viewer.waitForFunction(() => document.querySelector('video').currentTime > 0.6);
    await viewer.locator('[data-mark]').tap();
    assert.match(await viewer.locator('[data-question]').innerText(), /what gave you that idea/);
    const html = await viewer.content();
    for (const secret of [a, b, project, revisionId, 'Secret', 'The wait', 'Last call', mark.observation, notes[0]]) {
      assert.ok(!html.includes(secret));
    }
    await viewer.locator('textarea').fill(notes[i]);
    await viewer.getByRole('button', { name: 'Share response' }).tap();
    await viewer.getByText(/Thanks for watching/u).waitFor();
    assert.deepEqual(await viewer.context().cookies(), []);
    await viewer.close();
    assert.equal((await send(media)).status, 410);
    assert.equal((await start(link)).status, 410);
  }
  for (const [i, renderId] of [a, b].entries()) {
    const [response] = store.teaserResponses.list(store.content.render(project, renderId));
    await visit(base + '?guest=teaser.' + response.id + '#guest-review');
    const focused = screen.locator('#guest-review');
    assert.ok((await focused.innerText()).includes(notes[i]));
    assert.ok(!(await focused.innerText()).includes(mark.observation));
    await focused.getByText(/Replay at/u).tap();
    await screen.waitForURL(origin + scene + '?response=' + response.id + '#teaser-' + renderId);
    const clip = screen.locator('#teaser-' + renderId);
    assert.ok((await clip.innerText()).includes(notes[i]));
    assert.ok(!(await screen.content()).includes(notes[1 - i]));
    await screen.waitForFunction(({ id, ms, muted }) => {
      const video = document.querySelector('#teaser-' + id + ' video');
      return video?.readyState && Math.abs(video.currentTime * 1000 - ms) < 20 && video.muted === muted;
    }, { id: renderId, ms: response.ms, muted: Boolean(i) });
  }
  await visit(pair);
  await screen.locator('#cut-b [data-reaction]').tap();
  await screen.waitForFunction(() => document.querySelector('#cut-b video').currentTime > 0);
  assert.ok(await screen.locator('#cut-b video').evaluate(v => v.muted));
  await screen.locator('#cut-a [data-reaction]').first().tap();
  assert.ok(await screen.locator('#cut-b video').evaluate(v => v.paused));
  await screen.waitForFunction(() => !document.querySelector('#cut-a video').paused);
  assert.ok(await screen.locator('#cut-b video').evaluate(v => v.paused));
  // The project finder has a separate preference for opening another tab.
  assert.equal(await screen.locator('#cut-a input:checked, #cut-b input:checked, #ask-team input:checked').count(), 0);
  for (const name of ['note_a', 'note_b']) await screen.locator('[name=' + name + ']').first().check();
  await screen.locator('[name=startingCut]').selectOption('b');
  const ask = { ...await fields('#ask-team'), intent: 'ask' };
  assert.equal((await send(pair, { ...ask, note_a: ask.note_b })).status, 409);
  const mission = await post(pair, ask);
  assert.equal(await post(pair, ask), mission);
  assert.equal((await send(pair, { ...ask, startingCut: 'a' })).status, 409);
  await visit(mission);
  assert.doesNotMatch(await screen.locator('body').innerText(), /Unselected private note|Add specialist task/);
  const review = await screen.getByRole('link', { name: /Review both teasers/ }).getAttribute('href');
  const preview = scene + '?review=' + mission.split('/').at(-1);
  assert.equal((await send(preview)).status, 409);
  const team = await run(mission);
  assert.deepEqual(team.tasks.map(task => task.specialist), ['Trailer and Shorts Producer', 'Marketing & Audience Lead']);
  assert.equal(packets.length, 2);
  assert.equal(packets[1].priorHandoff, team.tasks[0].answer);
  for (const packet of packets) {
    assert.equal(packet.teaserReview.a.observation, notes[0]);
    assert.equal(packet.teaserReview.b.observation, notes[1]);
    assert.doesNotMatch(JSON.stringify(packet), /Secret|Unselected private note|first-screening|The wait|Last call/);
  }
  assert.equal((await send(review.replace(a + '/' + b, b + '/' + a))).status, 409);
  await visit(review);
  assert.match(await screen.locator('body').innerText(), /different sound settings/);
  assert.equal(await screen.locator('.teaser-note').count(), 2);
  const button = screen.getByRole('link', { name: 'Preview proposed trim' });
  assert.ok(await button.evaluate(el => getComputedStyle(el).color !== getComputedStyle(el).backgroundColor));
  assert.equal(store.content.playableTeasers(project, revisionId).length, 2);
  await screen.getByRole('link', { name: 'Preview proposed trim' }).tap();
  await screen.waitForURL(origin + preview);
  const proposal = await fields('[data-trim]');
  assert.deepEqual([proposal.start, proposal.end, proposal.format, proposal.framing, proposal.focus],
    ['2.75', '4.95', 'landscape', 'fill', '48']);
  assert.equal(await screen.locator('[data-trim]').getAttribute('action'), preview);
  if (game) proposal.end = '4.85';
  proposal.title = branching ? 'Still waiting' : game ? 'Signal at midnight' : 'The last tick';
  const c = (await run(await post(preview, proposal))).tasks[0].delivery_id;
  assert.equal(store.content.render(project, c).playableTeaser.reviewId, team.id);
  assert.equal((await send(scene, proposal)).status, 409);
  assert.equal(store.content.render(project, c).playableTeaser.startMs, 2750);
  await visit(scene);
  await screen.getByText('Recent teaser reviews').tap();
  assert.equal(await screen.getByRole('link', { name: /The wait \/ Last call/ }).getAttribute('href'), review);
  await visit(review);
  const asset = scene + '/' + c;
  const desk = asset + '/kit';
  assert.equal(await screen.getByRole('link', { name: /Review kit for/ }).getAttribute('href'), desk);
  await visit(desk);
  assert.match(await screen.locator('.teaser-decision').innerText(), game ? /adjusted the timing/ : /kept the suggested timing/);
  assert.equal(await screen.getByText('Replay the private review').getAttribute('href'), review);
  assert.equal((await fetch(origin + desk, { redirect: 'manual' })).status, 303);
  await visit(scene);
  const card = '#teaser-' + c;
  await post(asset + '/brief', { ...await fields(card + ' form[action$="/brief"]'), audience: 'Fans of suspense',
    positioning: 'Curiosity', goal: 'Hear a first reaction.' });
  await visit(scene);
  const detail = game ? 'The clock ticks before the signal changes.' : 'The lift stops between floors. Then the clock starts ticking.';
  const launch = await run(await post(asset + '/mission', { ...await fields(card + ' form[action$="/mission"]'), publicDetail: detail }));
  assert.equal(launch.tasks.length, 5);
  assert.equal(packets.length, 7);
  for (const packet of packets.slice(2)) {
    const json = JSON.stringify(packet);
    for (const secret of [...notes, 'Unselected', 'Secret', review, team.id, 'teaserReview']) assert.ok(!json.includes(secret));
    assert.equal(packet.releaseEvidence.publicDetail, detail);
  }
  const marketing = base + '/marketing';
  const otherCopy = store.marketing.addCopy(project, { revisionId, channel: 'social', title: 'Other post', copy: 'A different announcement.' });
  store.marketing.approveCopy(project, otherCopy, '1');
  const otherMedia = (await post(scene + '/' + b + '/press', {})).split('#media-')[1];
  await post(marketing + '/media/' + otherMedia + '/approve', {});
  const click = async (name, within = screen) => {
    const el = within.getByRole('button', { name, exact: true });
    await Promise.all([screen.waitForNavigation(), el.tap()]);
    assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  };
  await visit(desk);
  assert.equal(await screen.locator('.teaser-wording').count(), 4);
  const social = screen.locator('.teaser-wording').filter({ hasText: 'Social post' });
  await click('Pin this clip for press review');
  const { media: press, copy } = store.teaserKits.desk(project, revisionId, c);
  const message = copy.find(item => item.channel === 'social');
  const selection = { intent: 'save', mediaId: press.id, copyId: message.id, version: '1', target: 'prelaunch' };
  assert.equal((await send(desk, selection)).status, 409);
  assert.equal((await send(desk, { ...selection, intent: 'approve', mediaId: otherMedia })).status, 409);
  assert.equal((await send(desk, { ...selection, intent: 'copy', version: '2' })).status, 409);
  await click('Approve this video');
  assert.equal((await send(desk, selection)).status, 409);
  await click('Approve these words', social);
  assert.equal((await send(desk, { ...selection, version: '2' })).status, 409);
  assert.equal((await send(desk, { ...selection, copyId: otherCopy })).status, 409);
  assert.equal((await send(desk, { ...selection, mediaId: otherMedia })).status, 409);
  assert.equal((await send(scene + '/' + b + '/kit', { ...selection, mediaId: otherMedia })).status, 409);
  await click('Save kit with this copy', social);
  const savedKit = screen.url().slice(origin.length);
  assert.equal(await post(desk, selection), savedKit);
  const kitId = new URL(screen.url()).searchParams.get('saved');
  assert.ok(kitId);
  const download = await screen.getByRole('link', { name: 'Download teaser kit ZIP' }).getAttribute('href');
  assert.equal((await send(download.replace(c, b))).status, 404);
  if (branching) assert.equal((await send(download.replace('/teasers/s2/', '/teasers/s1/'))).status, 409);
  const downloadButton = screen.getByRole('link', { name: 'Download teaser kit ZIP' });
  assert.ok(await downloadButton.evaluate(el => el.getBoundingClientRect().bottom + scrollY <= innerHeight));
  const response = await send(download);
  assert.equal(response.status, 200);
  assert.ok(response.headers.get('content-disposition').includes('gamebrain-teaser-' + kitId + '.zip'));
  const archive = Buffer.from(await response.arrayBuffer());
  const files = zipEntries(archive);
  const manifest = JSON.parse(files.get('press-kit.json'));
  assert.equal(manifest.media[0].title, proposal.title);
  assert.deepEqual(Object.keys(manifest).sort(), ['copy', 'creator', 'format', 'media', 'revision', 'stage', 'title']);
  assert.equal(manifest.format, game ? 'game' : 'film');
  assert.equal(manifest.stage, 'prelaunch');
  assert.deepEqual(manifest.copy, [{ title: message.title, channel: 'social', copy: message.copy }]);
  assert.equal(manifest.media.length, 1);
  assert.deepEqual([...files.keys()], ['press-kit.json', 'release-copy.txt', manifest.media[0].path]);
  const hash = store.content.render(project, c).preview.sha256;
  assert.equal(createHash('sha256').update(files.get(manifest.media[0].path)).digest('hex'), hash);
  assert.equal(manifest.media[0].sha256, hash);
  const words = JSON.stringify(manifest) + files.get('release-copy.txt');
  for (const secret of [...notes, 'Secret', mark.observation, team.id, project, revisionId, 'Other post', 'Unselected', 'Fans of suspense']) {
    assert.ok(!words.includes(secret));
  }
  const full = store.marketing.prelaunchKit(project, revisionId);
  assert.equal(full.copy.length, 2);
  assert.equal(full.versions.length, 2);
  await visit(marketing + '?revision=' + revisionId);
  assert.equal(await screen.locator('#teaser-kits a').getAttribute('href'), savedKit);
  await visit(savedKit);
  assert.equal(await screen.getByText('Replay the private review').getAttribute('href'), review);
  const checkRoute = base + '/conversation/release-check';
  const check = await fields('#team-check form');
  assert.equal(check.kitId, kitId);
  assert.equal(check.revisionId, revisionId);
  const rehearsal = base + '/revisions/' + revisionId + '/rehearsal';
  const selectedRehearsal = rehearsal + '?kit=' + kitId;
  const approvedClip = rehearsal + '/clip?kit=' + kitId;
  const launchPath = marketing + '/launch';
  const placementRoute = launchPath + '/kit/';
  assert.equal((await send(placementRoute + kitId)).status, 409);
  assert.equal(await screen.getByText('Rehearse this release').getAttribute('href'), selectedRehearsal);
  assert.equal((await send(selectedRehearsal.replace(revisionId, newer))).status, 409);
  assert.equal((await send(approvedClip.replace(revisionId, newer))).status, 409);
  assert.equal((await send(selectedRehearsal + '&kit=' + kitId)).status, 400);
  assert.equal((await send(rehearsal + '?kit=')).status, 409);
  assert.equal((await fetch(origin + selectedRehearsal, { redirect: 'manual' })).status, 303);
  await visit(rehearsal);
  const promotion = screen.getByRole('region', { name: 'Promotion' });
  assert.equal(await promotion.locator('video').count(), 0);
  assert.ok(!(await promotion.innerText()).includes(message.copy));
  assert.equal(await promotion.locator('a[href="' + scene + '"]').count(), 1);
  await promotion.locator('select').selectOption(kitId);
  await click('Use this kit', promotion);
  assert.equal(screen.url(), origin + selectedRehearsal);
  assert.equal(await promotion.locator('video').getAttribute('src'), approvedClip);
  const streamed = await send(approvedClip);
  assert.equal(streamed.status, 200);
  assert.equal(createHash('sha256').update(Buffer.from(await streamed.arrayBuffer())).digest('hex'), hash);
  assert.equal(await promotion.getByText('Review kit and export').getAttribute('href'), savedKit);
  assert.ok((await promotion.innerText()).includes(message.copy));
  const originalScene = screen.getByRole('region', { name: 'Original moment' });
  const uncut = originalScene.locator('video');
  const startSeconds = store.content.render(project, c).playableTeaser.startMs / 1000;
  const leadIn = Math.max(0, startSeconds - 1);
  assert.equal(await uncut.getAttribute('src'), scene + '/media#t=' + leadIn);
  await screen.waitForFunction(() => [...document.querySelectorAll('.rehearsal video')].every(el => el.readyState >= 2));
  for (const time of [leadIn, startSeconds]) {
    const jump = originalScene.locator('[data-cue="' + time + '"]');
    await jump.scrollIntoViewIfNeeded();
    await jump.tap();
    await screen.waitForFunction(t => {
      const video = document.querySelector('#original-moment video');
      return !video.paused && !video.seeking && video.currentTime >= t && video.currentTime < t + 1;
    }, time);
  }
  await promotion.locator('video').evaluate(el => el.play());
  await screen.waitForFunction(() => document.querySelector('#original-moment video').paused);
  await promotion.locator('video').evaluate(el => { el.pause(); el.currentTime = 0; });
  const audience = screen.getByRole('region', { name: 'Audience listing' });
  const listingText = await audience.innerText();
  assert.ok(listingText.includes(store.project(project).description));
  assert.ok(!listingText.includes(message.copy));
  const pageText = await screen.locator('body').innerText();
  for (const secret of [...notes, mark.observation, 'Secret timing notes.', 'Another revision', 'Other post',
    'A different announcement.', 'Fans of suspense']) assert.ok(!pageText.includes(secret));
  assert.equal(await screen.locator('form[action$="/publish"]').count(), 0);
  assert.deepEqual(await fields('#team-check form'), check);
  assert.equal(await audience.locator('iframe, video').count(), 0);
  const inline = audience.locator('[data-start]');
  await inline.scrollIntoViewIfNeeded();
  await inline.tap();
  if (game || branching) {
    const frame = audience.frameLocator('iframe');
    assert.ok(await originalScene.locator('[data-cue]').first().isDisabled());
    assert.ok(!(await audience.locator('iframe').getAttribute('sandbox')).includes('allow-same-origin'));
    const begin = frame.locator(branching ? '#start-film' : '#action');
    await begin.scrollIntoViewIfNeeded();
    await begin.tap();
    if (branching) await frame.locator('#screen[data-scene="s1"]').waitFor();
    else {
      await frame.locator('#gb-skip').tap();
      await frame.locator('#A:enabled').waitFor();
    }
  } else {
    const cut = audience.locator('video');
    assert.equal(await cut.getAttribute('src'), base + '/revisions/' + revisionId + '/preview/media');
    await cut.evaluate(el => el.play());
    await screen.waitForFunction(() => document.querySelector('[data-player] video').currentTime > 0);
    await promotion.locator('video').evaluate(el => el.play());
    await screen.waitForFunction(() => document.querySelector('[data-player] video').paused);
  }
  await inline.scrollIntoViewIfNeeded();
  await inline.tap();
  await audience.locator('iframe, video').waitFor({ state: 'detached' });
  assert.ok(await originalScene.locator('[data-cue]').first().isEnabled());
  assert.deepEqual(store.catalog(), []);
  for (const change of [{ kitId: randomUUID() }, { kitId: '' }, { key: store.releaseGuide(project, revisionId).key },
    { scopeId: randomUUID() }, { revisionId: randomUUID() }]) {
    assert.equal((await send(checkRoute, { ...check, ...change })).status, 409);
  }
  const roles = ['Project Lead', 'Marketing & Audience Lead', ...(!game ? ['Film Delivery Specialist'] : []),
    ...(game || branching ? ['QA & Playtest Lead'] : []), 'Project Lead'];
  await click('Draft a team check');
  const discussion = screen.url().slice(origin.length);
  assert.equal(await post(checkRoute, check), discussion);
  assert.equal(await screen.getByText('Check this kit’s current evidence').getAttribute('href'), savedKit + '#team-check');
  const count = packets.length;
  const result = await run(discussion);
  assert.deepEqual(result.tasks.map(task => task.specialist), roles);
  assert.equal(result.releaseCheckIn.kitId, kitId);
  assert.equal(result.releaseCheckIn.kit.review, 'pending');
  assert.equal(result.releaseCheckIn.kit.endMs, game ? 4850 : 4950);
  const turns = packets.slice(count);
  assert.equal(turns.length, roles.length);
  for (const [index, packet] of turns.entries()) {
    const { kit, reports } = packet.releaseBriefing;
    assert.equal(kit.copy, message.copy);
    assert.equal(kit.scene, store.content.render(project, c).playableTeaser.source.scene);
    assert.equal(kit.phase, 'prelaunch');
    assert.deepEqual(reports, result.tasks.slice(0, index).map(task => ({ specialist: task.specialist, report: task.answer })));
    const text = JSON.stringify(packet);
    for (const secret of [...notes, 'Secret', 'Other post', 'Unselected', 'Fans of suspense', mark.observation,
      team.id, review, kitId, revisionId, 'A different announcement.']) assert.ok(!text.includes(secret));
  }
  const closing = result.tasks.at(-1);
  const chosen = result.tasks[branching ? 1 : 2];
  assert.ok(closing.answer.includes(chosen.answer));
  const link = base + '/canvas?respond=' + closing.id + '#lc-chat';
  for (const early of result.tasks.slice(0, -1)) assert.throws(() => store.completedCheckIn(project, early.id), { status: 404 });
  await visit(selectedRehearsal);
  assert.equal(await screen.getByText('Report what I noticed').getAttribute('href'), link);
  assert.equal(await screen.getByText('Read every handoff').getAttribute('href'), discussion);
  await visit(savedKit);
  const section = screen.locator('#team-check');
  assert.equal(await section.getByText('Report what I noticed').getAttribute('href'), link);
  assert.ok((await section.innerText()).includes('Start with the ' + chosen.specialist));
  assert.equal(await section.getByText('Read every handoff').getAttribute('href'), discussion);
  await visit(link);
  assert.equal(await screen.locator('[data-saved-check]').getAttribute('data-saved-check'), closing.id);
  assert.equal(await screen.locator('[data-saved-check]').getAttribute('data-lead'), chosen.specialist);
  const replies = screen.locator('[data-post] a[href="' + savedKit + '#team-check"]');
  assert.equal(await replies.count(), roles.length);
  const observation = branching ? 'The words make the second ending sound inevitable.' :
    game ? 'The bell kept ringing after my controls came back.' : 'I heard a click at the start without the setup.';
  assert.equal(await screen.locator('[data-compose] [name=revisionId]').inputValue(), revisionId);
  await screen.locator('#lc-text').fill(observation);
  await screen.getByRole('button', { name: 'Save and draft follow-up' }).tap();
  await screen.getByText(/Observation saved/u).waitFor();
  const next = await screen.getByRole('link', { name: 'Review observation', exact: true }).first().getAttribute('href');
  const follow = await run(next);
  assert.deepEqual(follow.tasks.map(t => t.specialist), [chosen.specialist, 'Main Studio Agent']);
  assert.equal(follow.releaseObservation.specialistCheck, chosen.answer);
  assert.equal(follow.releaseObservation.stage, branching ? 'copy' : 'review');
  assert.equal(follow.releaseObservation.revisionId, revisionId);
  assert.equal(follow.releaseObservation.observation, observation);
  assert.equal(packets.at(-1).releaseObservation.kit.copy, message.copy);
  assert.equal(packets.at(-1).priorHandoff, follow.tasks[0].answer);
  await visit(savedKit);
  assert.deepEqual(store.catalog(), []);
  if (game) {
    store.review(project, revisionId, { decision: 'accepted', reviewer: 'QA', evidence: 'Synthetic game.' });
    assert.equal((await send(checkRoute, check)).status, 409);
    await visit(savedKit);
    assert.equal(await section.locator('details a').getAttribute('href'), discussion);
    const refreshed = await fields('#team-check form');
    const draft = await post(checkRoute, refreshed);
    const reviewed = store.missions.details(project, draft.split('/').at(-1)).reviewKey;
    const release = store.publish(project, revisionId);
    assert.equal((await send(draft + '/authorize', { mode: 'mission', reviewed })).status, 409);
    assert.equal((await send(selectedRehearsal)).status, 409);
    assert.equal((await send(approvedClip)).status, 409);
    assert.equal((await send(checkRoute, refreshed)).status, 409);
    assert.equal((await send(download)).status, 409);
    assert.equal((await send(desk, selection)).status, 409);
    const released = await post(desk, { ...selection, target: release });
    assert.notEqual(released, savedKit);
    const releasedId = new URL(released, origin).searchParams.get('saved');
    assert.equal((await send(rehearsal + '?kit=' + releasedId)).status, 200);
    const releasedKit = await send(released + '&download=1');
    assert.equal(releasedKit.status, 200);
    const distribution = zipEntries(Buffer.from(await releasedKit.arrayBuffer()));
    const summary = JSON.parse(distribution.get('press-kit.json'));
    assert.ok(summary.releaseUrl.includes(release));
    assert.equal(summary.media.length, 1);
    assert.deepEqual(summary.copy, manifest.copy);
    assert.equal(summary.media[0].sha256, hash);
    assert.ok(!JSON.stringify(summary).includes(team.id));
    const scope = store.missions.scope(project);
    store.missions.saveScope(project, { ...scope, agentIds: scope.agents, mode: 'yolo' });
    await visit(released);
    const placementPath = placementRoute + releasedId;
    assert.equal(await section.getByText('Plan a placement').getAttribute('href'), placementPath);
    await section.getByText('Plan a placement').tap();
    assert.equal(await screen.locator('#plan-copy .prose').innerText(), message.copy);
    assert.equal((await fields('#plan-copy form')).assetId, message.id);
    await screen.getByText('Release details', { exact: true }).tap();
    assert.ok((await screen.locator('#plan-copy').innerText()).includes(revisionId.slice(0, 8)));
    assert.equal(await screen.locator('main select, main input[type=checkbox]').count(), 0);
    assert.equal(await screen.locator('video').getAttribute('src'), rehearsal + '/clip?kit=' + releasedId);
    assert.equal((await fetch(origin + placementPath, { redirect: 'manual' })).status, 303);
    assert.equal((await send(placementPath + '?copy=' + otherCopy)).status, 400);
    const form = screen.locator('#plan-copy form');
    await form.getByLabel('Channel or destination').fill('Lift premiere');
    await form.getByLabel('Target date').fill('2027-02-12');
    const chosenPlan = await fields('#plan-copy form');
    for (const [change, status] of [[{ review: 'old' }, 409], [{ assetId: otherCopy }, 409], [{ releaseId: release }, 400],
      [{ ['press-' + otherMedia]: 'yes' }, 400], [{ day: '2027-02-30' }, 400]]) {
      assert.equal((await send(placementPath, { ...chosenPlan, ...change })).status, status);
    }
    assert.equal(store.launchPlan.details(project).placements.length, 0);
    assert.deepEqual(store.audience.campaignLinks(project), []);
    await click('Prepare this placement', form);
    const placementId = chosenPlan.requestId;
    const deliveryPath = launchPath + '/' + placementId;
    assert.equal(screen.url(), origin + placementPath + '#placement-' + placementId);
    assert.equal(await post(placementPath, chosenPlan), placementPath + '#placement-' + placementId);
    assert.equal((await send(launchPath, chosenPlan)).status, 409);
    assert.equal(store.audience.campaignLinks(project).length, 1);
    const placement = store.launchPlan.pressHandoff(project, placementId);
    assert.deepEqual([placement.release_id, placement.kit_id, placement.asset_id, placement.delivered_at],
      [release, releasedId, message.id, null]);
    const tracked = origin + '/releases/' + release + '?campaign=' + placement.campaign_id;
    const checkDelivery = async () => {
      const result = await send(deliveryPath + '/press');
      assert.equal(result.status, 200);
      const zip = zipEntries(Buffer.from(await result.arrayBuffer()));
      const receipt = JSON.parse(zip.get('press-kit.json'));
      assert.equal(receipt.releaseUrl, tracked);
      assert.deepEqual(receipt.copy, manifest.copy);
      assert.equal(receipt.media.length, 1);
      assert.deepEqual(zip.get(receipt.media[0].path), files.get(manifest.media[0].path));
      assert.equal(zip.size, 3);
      for (const secret of [team.id, project, revisionId, releasedId, placementId, ...notes, 'Unselected']) {
        assert.ok(!(JSON.stringify(receipt) + zip.get('release-copy.txt')).includes(secret));
      }
    };
    await checkDelivery();
    await post(deliveryPath + '/deliver', { receipt: 'Synthetic channel' });
    const evidence = store.launchPlan.followUpEvidence(project, placementId);
    assert.deepEqual(evidence.teaser, { startMs: 2750, endMs: 4850 });
    store.review(project, newer, { decision: 'accepted', reviewer: 'QA', evidence: 'Synthetic replacement.' });
    store.publish(project, newer);
    const republication = store.publish(project, revisionId);
    assert.notEqual(republication, release);
    const replacementKit = await post(desk, { ...selection, target: republication });
    const replacementPath = placementRoute + new URL(replacementKit, origin).searchParams.get('saved');
    assert.equal((await send(placementPath, { ...chosenPlan, requestId: randomUUID() })).status, 409);
    await visit(replacementPath);
    assert.equal(await screen.getByText('Lift premiere').count(), 0);
    const alternate = await fields('#plan-copy form');
    assert.equal((await send(replacementPath, { ...chosenPlan, requestId: randomUUID() })).status, 409);
    await checkDelivery();
    store.restoreRelease(project, { releaseId: release, expectedReleaseId: republication, expectedRestoreId: '',
      reason: 'Original cut is back in Discover.' }, new Map());
    assert.equal((await send(replacementPath, { ...chosenPlan, ...alternate })).status, 409);
    await visit(placementPath);
    await screen.getByText('Release details', { exact: true }).tap();
    assert.ok((await screen.locator('#plan-copy').innerText()).includes(release.slice(0, 8)));
    assert.equal(await screen.getByLabel('Tracked release URL').inputValue(), tracked);
    assert.equal(store.audience.campaignLinks(project).length, 1);
    await checkDelivery();
    await visit(released);
    const liveCheck = await fields('#team-check form');
    assert.equal((await send(checkRoute, { ...liveCheck, scopeId: scope.id })).status, 409);
    await click('Ask the team now');
    const pending = screen.url().split('/').at(-1);
    assert.equal(store.missions.details(project, pending).state, 'ready');
    const previous = packets.length;
    await worker.tick();
    await runner.stop();
    await worker.tick();
    assert.equal(packets.length, previous + 1);
    assert.equal(packets.at(-1).releaseBriefing.kit.phase, 'released');
    const cookie = await store.community.register({ handle: 'test-viewer', password: 'synthetic fixture passphrase' }, origin);
    const viewer = store.community.viewer(origin, cookie);
    store.moderation.fileReport(release, viewer.id, { category: 'rights', details: 'Review permission.' });
    const [report] = store.moderation.dashboard().pending.rows;
    store.moderation.decide(report.id, { action: 'hold', note: 'Rights review.' });
    assert.equal((await send(placementPath)).status, 409);
    assert.equal((await send(deliveryPath + '/press')).status, 409);
    assert.equal((await send(rehearsal + '?kit=' + releasedId)).status, 409);
    assert.equal((await send(rehearsal + '/clip?kit=' + releasedId)).status, 409);
    assert.equal((await send(released + '&download=1')).status, 409);
    assert.equal((await send(checkRoute, liveCheck)).status, 409);
    await worker.tick();
    await runner.stop();
    const stopped = store.missions.details(project, pending);
    assert.equal(stopped.tasks[0].run_state, 'completed');
    assert.equal(stopped.tasks[1].run_state, 'failed');
    assert.equal(packets.length, previous + 1);
    const [hold] = store.moderation.dashboard().holds.rows;
    store.moderation.restore(revisionId, { heldBy: hold.id, note: 'Rights confirmed in fixture.' });
    await visit(released);
    assert.equal(await section.getByText('Ask the team now').count(), 1);
    assert.equal(await section.locator('details a').getAttribute('href'), base + '/missions/' + pending);
    assert.match(await section.locator('details').textContent(), /1 of 4 handoffs/);
    const resumed = await send(released + '&download=1');
    assert.equal(resumed.status, 200);
    await resumed.arrayBuffer();
    await checkDelivery();
    store.withdraw(project, release);
    assert.equal((await send(released + '&download=1')).status, 409);
    assert.equal((await send(download)).status, 409);
    await visit(released);
    assert.match(await screen.locator('body').innerText(), /Export stopped/);
    assert.equal(await screen.getByText('Replay the private review').getAttribute('href'), review);
  }
  recovery.verify = async (restored, builds, state) => {
    const media = createReviewMedia({ storageDirectory: join(state, 'review-media') });
    const renders = [a, b, c].map(id => restored.content.render(project, id));
    for (const clip of renders) await media.verify(clip.preview);
    assert.deepEqual(renders.map(clip => restored.teaserResponses.list(clip).length), [2, 1, 0]);
    assert.equal(restored.missions.details(project, team.id).tasks[0].teaser_edit, 'lead');
    assert.equal(restored.teaserResponses.history(project, revisionId, moment, { a: renders[0], b: renders[1] })[0].id, team.id);
    assert.equal(renders[2].playableTeaser.reviewId, team.id);
    assert.equal(restored.completedCheckIn(project, closing.id).report.coaching, closing.answer);
    assert.ok(restored.teaserKits.discussions(project, kitId).some(item => item.id === result.id));
    const selected = () => restored.teaserKits.export(project, revisionId, c, kitId);
    const reopen = () => rehearsalSource(restored, project, revisionId, kitId);
    if (game) {
      assert.throws(selected, { status: 409 });
      assert.throws(reopen, { status: 409 });
      assert.equal(restored.teaserKits.list(project, revisionId, c).length, 3);
      const [bound] = restored.launchPlan.details(project).placements;
      assert.equal(bound.receipt, 'Synthetic channel');
      assert.equal(bound.kit_id, restored.teaserKits.list(project, revisionId, c).find(row => row.release_id === bound.release_id).id);
      assert.throws(() => restored.launchPlan.pressHandoff(project, bound.id), { status: 409 });
      return;
    }
    assert.deepEqual(selected().copy, manifest.copy);
    const version = selected().versions[0];
    const libraryFiles = createLibraryFiles({ sourceDirectory: state, storageDirectory: join(state, 'library') });
    const sources = { store: restored, webBuilds: builds, libraryFiles, reviewMedia: media };
    const saved = reopen();
    assert.equal(saved.clip.sha256, hash);
    const { moments } = await rehearsalMedia(sources, project, saved);
    assert.deepEqual(moments.get(moment), renders[2].playableTeaser.source);
    if (branching) {
      assert.equal(moments.get('s1').file.sha256, moments.get('s2').file.sha256);
      await assert.rejects(rehearsalMedia(sources, project, { ...saved, kit: { ...saved.kit, moment: 's1' } }),
        /exact scene/);
    }
    restored.library.unpin(project, version.id);
    assert.throws(selected, { status: 409 });
    assert.throws(reopen, { status: 409 });
    restored.library.pin(project, version.asset_id, version.id);
    assert.equal(selected().versions[0].sha256, hash);
    restored.marketing.retireMedia(project, press.id);
    const replacement = restored.marketing.draftMedia(project, { revisionId, versionId: version.id });
    restored.marketing.approveMedia(project, replacement);
    assert.throws(selected, { status: 409 });
    assert.throws(reopen, { status: 409 });
    const second = restored.teaserKits.save(project, revisionId, c, { ...selection, mediaId: replacement });
    assert.notEqual(second, kitId);
    restored.marketing.retireCopy(project, message.id);
    assert.throws(() => restored.teaserKits.export(project, revisionId, c, second), { status: 409 });
    assert.equal(restored.teaserKits.saved(project, revisionId, c, kitId).copy, message.copy);
  };
});

test('first screening brings a private viewer mark to the film crew and the editable source after restore', {
  skip: !renderEnabled || !process.env.GAMEBRAIN_TEST_CHROMIUM, timeout: 360_000
}, async t => {
  const packets = [], recovery = {};
  const model = process.env.GAMEBRAIN_TEST_SCREENING_OPENBOT;
  const fixture = { provider: 'ollama', model: 'screening', async installedDigest() { return 'a'.repeat(64); },
    async complete({ format }) {
      const content = Object.fromEntries(format.required.map(key => [key, format.properties[key].enum[0]]));
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(content) } };
    } };
  const { store, runner, worker, send, post, mediaRoot, origin, screen, browser } =
    await crewStudio(t, { fixture, packets, recovery, model, delegate: true });
  const project = store.createProject({ title: 'Night service', creator: 'Studio', description: 'Private direction.', media: 'film' });
  const base = '/studio/projects/' + project;
  const scopeId = store.missions.saveScope(project, { workspace: await realpath(mediaRoot), mode: 'mission',
    agentIds: [ffmpegSpecialist.id, specialistConsultant.id], actions: ['render', 'plan'] });
  async function run(mission) {
    const details = () => store.missions.details(project, mission.split('/').at(-1));
    await post(mission + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
    for (let i = 0; i < details().tasks.length * 2; i++) { await worker.tick(); await runner.stop(); }
    assert.ok(details().complete, JSON.stringify(details().tasks.map(task => [task.run_state, task.last_error])));
  }
  const cut = await post(base + '/content/cuts', { title: 'Night service', format: 'landscape' });
  const cutId = cut.split('/').at(-1);
  await renderStage([{ scene: 'rail', move: 'still', seconds: 4, sound: 'train', cue: 'start' }], 'landscape', mediaRoot,
    { executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, filename: 'rail' });
  const [asset, versionId] = (await post('/studio/library/assets', { title: 'Private reel', file: 'rail.mp4', label: 'Private' })).split('#version-');
  await post(asset + '/versions/' + versionId + '/pin', { projectId: project });
  await post(cut + '/clips', { versionId, start: '0.5', end: '3.5' });
  await post(cut + '/captions', { label: 'Personal track name', language: 'en', cues: '00:00.050 --> 00:01.800\n[Train whistle]' });
  await run(await post(cut + '/render', {}));
  const render = store.content.renders(project, cutId)[0];
  await post(base + '/revisions', { label: 'Platform four', notes: 'Undisclosed intention', destination: 'watch', filmRenderId: render.id });
  const revision = store.latestRevision(project).id;
  const directory = base + '/revisions/' + revision;
  const desk = directory + '/first-screening';
  const mobile = async page => assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  const errors = [];
  screen.on('pageerror', e => errors.push(e.message));
  await screen.goto(origin + base + '/canvas?revision=' + revision);
  assert.equal(await screen.getByRole('link', { name: 'First screening', exact: true }).getAttribute('href'), desk);
  await screen.goto(origin + directory + '/preview');
  await screen.getByRole('link', { name: /First screening/u }).tap();
  await screen.getByRole('button', { name: 'Create single-use link' }).tap();
  const link = await screen.locator('[data-link]').inputValue();
  await mobile(screen);
  const guest = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  guest.setDefaultTimeout(8000);
  guest.on('pageerror', e => errors.push(e.message));
  const answer = (token, action, fields = {}, host = origin, path = '/first-screening') =>
    fetch(origin + path, { method: 'POST', headers: { Origin: host }, body: new URLSearchParams({ token, action, ...fields }) });
  assert.equal((await fetch(origin + desk, { redirect: 'manual' })).headers.get('location'), '/studio/sign-in');
  const invite = new URL(link).hash.slice(1);
  assert.equal((await answer(invite, 'start', {}, origin, '/first-play')).status, 410);
  assert.equal((await answer(invite, 'start', {}, 'https://outside.example')).status, 403);
  await guest.goto(link);
  assert.equal(guest.url(), origin + '/first-screening');
  const claimed = guest.waitForResponse(r => r.url() === origin + '/first-screening' && r.request().method() === 'POST');
  await guest.getByRole('button', { name: 'Start screening' }).tap();
  const info = await (await claimed).json();
  assert.deepEqual(Object.keys(info).sort(), ['durationMs', 'src', 'token', 'track']);
  assert.equal((await answer(invite, 'start')).status, 410);
  assert.equal((await answer(info.token, 'send', { positionMs: String(info.durationMs) })).status, 400);
  assert.equal((await fetch(origin + info.src + '/media', { method: 'HEAD' })).status, 200);
  const partial = await fetch(origin + info.src + '/media', { headers: { Range: 'bytes=0-7' } });
  assert.equal(partial.status, 206);
  assert.equal((await partial.arrayBuffer()).byteLength, 8);
  assert.equal(partial.headers.get('cache-control'), 'no-store');
  const video = guest.locator('video');
  await guest.waitForFunction(() => document.querySelector('video').readyState >= 2);
  const seek = time => video.evaluate((v, at) => new Promise(resolve => {
    v.pause();
    v.addEventListener('seeked', resolve, { once: true });
    v.currentTime = at;
  }), time);
  await seek(0.5);
  await guest.waitForFunction(() => document.querySelector('video').textTracks[0]?.activeCues?.length);
  await guest.locator('[data-mark]').tap();
  const observation = 'I thought the whistle meant the train was coming in.';
  await guest.locator('textarea').fill(observation);
  await guest.locator('[data-return]').tap();
  await guest.waitForFunction(() => !document.querySelector('video').paused);
  await seek(1.25);
  await guest.locator('[data-mark]').tap();
  assert.equal(await guest.locator('textarea').inputValue(), observation);
  assert.match(await guest.locator('[data-at]').innerText(), /1\.250 s · Sound on · Captions on/u);
  for (const secret of ['Undisclosed intention', 'Personal track name', 'Night service', 'Private reel', 'rail.mp4', project, revision]) {
    assert.ok(!(JSON.stringify(info) + await guest.content()).includes(secret));
  }
  assert.deepEqual(await guest.context().cookies(), []);
  await mobile(guest);
  assert.deepEqual(store.firstScreenings.list(project, revision), []);
  await guest.getByRole('button', { name: 'Share response' }).tap();
  await guest.getByText(/Thanks for watching/u).waitFor();
  assert.equal((await answer(info.token, 'send')).status, 410);
  for (const path of ['/media', '/captions']) assert.equal((await fetch(origin + info.src + path)).status, 410);
  await guest.close();
  const [reply] = store.firstScreenings.list(project, revision);
  assert.deepEqual(reply, { id: reply.id, observation, ms: 1250, playback: 'Sound on · Captions on', muted: false, captions: true });
  await screen.goto(origin + desk);
  const replay = await screen.getByRole('link', { name: /Replay and review/u }).getAttribute('href');
  const guestPath = base + '?guest=screening.' + reply.id + '#guest-review';
  await screen.goto(origin + guestPath);
  const inbox = screen.locator('#guest-review');
  assert.ok((await inbox.innerText()).includes(reply.playback));
  assert.ok((await inbox.innerText()).includes(observation));
  await mobile(screen);
  assert.equal(await inbox.getByText('Replay at 1.250 s').getAttribute('href'), replay);
  await inbox.getByText('Replay at 1.250 s').tap();
  await screen.waitForFunction(() => document.querySelector('video')?.currentTime === 1.25);
  await mobile(screen);
  await screen.locator('[data-replay]').tap();
  await screen.waitForFunction(() => !document.querySelector('video').paused);
  await screen.locator('[data-jump]').tap();
  const direction = 'The last train has already left.';
  await screen.locator('[name=direction]').fill(direction);
  const requestId = await screen.locator('[name=requestId]').inputValue();
  const ask = { requestId, direction, intent: 'ask', response: reply.id, scopeId };
  assert.equal((await send(desk, { ...ask, response: randomUUID() })).status, 409);
  await screen.getByRole('button', { name: 'Draft film team review' }).tap();
  await screen.waitForURL('**/missions/*');
  const mission = new URL(screen.url()).pathname;
  assert.equal(await post(desk, ask), mission);
  assert.equal((await send(desk, { ...ask, direction: 'Different intent' })).status, 409);
  assert.equal(packets.length, 0);
  await run(mission);
  assert.equal(packets.length, 4);
  for (const packet of packets) {
    assert.ok(packet.missionGoal.includes(direction));
    assert.equal(packet.sourcePost.author, 'First screening viewer');
    assert.ok(packet.sourcePost.text.includes(observation));
    assert.equal(packet.canvasReference.revisionId, revision);
    assert.equal(packet.canvasReference.view.ms, 1250);
  }
  assert.ok(packets[2].delegatedTask.previous.text.includes('Audience'));
  assert.ok(packets[3].delegatedTask.previous.text.includes('Edit'));
  const reviewed = await (await send(guestPath)).text();
  assert.ok(reviewed.includes(`href="${mission}">Open team discussion`));
  assert.match(reviewed, /class="guest-advice".*Editor<\/strong> Edit —.*Sound Effects Designer<\/strong> Replay check —/su);
  if (model) for (const task of store.missions.details(project, mission.split('/').at(-1)).tasks) t.diagnostic(task.answer);
  await screen.reload();
  await screen.getByRole('link', { name: 'Return to the viewer’s mark' }).tap();
  await screen.getByText('One change to test').waitFor();
  assert.match(await screen.locator('.film-desk').innerText(), /Replay check —/u);
  assert.equal(await screen.getByRole('link', { name: /Open latest film team review/u }).getAttribute('href'), mission);
  await screen.getByRole('button', { name: 'Save moment to Canvas' }).tap();
  await screen.waitForURL('**/canvas?note=*');
  const note = { intent: 'note', response: reply.id, positionMs: '42', brief: 'Replace the note' };
  assert.equal(await post(desk, note), base + '/canvas?note=' + reply.id);
  assert.match(await screen.locator('body').innerText(), /I thought the whistle/u);
  const revise = screen.getByRole('link', { name: 'Revise this moment' }).first();
  await revise.waitFor();
  const edit = await revise.getAttribute('href');
  assert.match(await (await send(edit)).text(), /Copy the screened timeline/u);
  const another = store.createProject({ title: 'Elsewhere', creator: 'Me', description: 'Separate project.', media: 'film' });
  assert.equal((await send(edit.replace(project, another), { intent: 'copy' })).status, 409);
  const copy = await post(edit, { intent: 'copy' });
  assert.equal(await post(edit, { intent: 'copy' }), copy);
  const copyId = copy.split('/').at(-1);
  const [clip] = store.content.details(project, copyId).clips;
  await post(copy + '/clips/' + clip.id + '/trim', { start: '0.75', end: '3.5' });
  assert.equal(store.content.details(project, cutId).clips[0].start_ms, 500);
  assert.equal(store.content.details(project, copyId).clips[0].start_ms, 750);
  await run(await post(copy + '/render', {}));
  const candidate = store.latestRevision(project).id;
  assert.notEqual(candidate, revision);
  assert.deepEqual(store.firstScreenings.list(project, candidate), []);
  const again = desk.replace(revision, candidate);
  assert.equal((await send(again + '?response=' + reply.id)).status, 409);
  assert.equal((await send(again, note)).status, 409);
  await screen.goto(origin + base + '/canvas?revision=' + candidate);
  assert.equal(await screen.getByRole('link', { name: 'First screening', exact: true }).getAttribute('href'), again);
  await post(again, { intent: 'invite' });
  const fresh = (await (await send(again)).text()).match(/\/first-screening#([\w-]{32})/u)[1];
  const next = await (await answer(fresh, 'start')).json();
  assert.ok(next.durationMs < info.durationMs);
  assert.equal((await answer(next.token, 'send', { positionMs: '0', muted: 'true', captions: 'false',
    observation: 'The platform is empty.' })).status, 200);
  const [different] = store.firstScreenings.list(project, candidate);
  await screen.goto(origin + again + '?response=' + different.id);
  assert.ok(await screen.locator('video').evaluate(v => v.muted));
  assert.equal(await screen.locator('track[default]').count(), 0);
  assert.ok(!(await screen.content()).includes(observation));
  await screen.getByRole('button', { name: 'Compare with the original response' }).tap();
  await screen.waitForURL('**/impressions?left=*');
  const impressions = new URL(screen.url()).pathname;
  const comparisonId = impressions.split('/').at(-2);
  const comparison = store.comparisons.get(project, comparisonId);
  assert.equal(comparison.baseline_id, revision);
  assert.equal(comparison.candidate_id, candidate);
  assert.ok(!comparison.criterion.includes(observation));
  assert.equal(comparison.verdict, null);
  assert.equal(await screen.locator('video').count(), 2);
  await screen.waitForFunction(() => [...document.querySelectorAll('video')].every((v, i) =>
    v.readyState >= 1 && v.currentTime === (i ? 0 : 1.25) && v.muted === Boolean(i)));
  assert.deepEqual(await screen.locator('video').evaluateAll(videos => videos.map(v =>
    Boolean(v.querySelector('track[default]')))), [true, false]);
  await mobile(screen);
  assert.match(await screen.locator('.impression-summary').innerText(), /Sound was muted for one response.*Captions differed/su);
  const reflection = 'They disagreed about the train. Try both cuts with the same sound settings.';
  await screen.locator('[name=reflection]').fill(reflection);
  await screen.locator('[href="#impression-left"]').tap();
  await screen.waitForURL('**#impression-left');
  await screen.locator('#impression-left [href="#observation"]').tap();
  await screen.locator('[href="#impression-right"]').tap();
  await screen.locator('#impression-right [href="#observation"]').tap();
  assert.equal(await screen.locator('[name=reflection]').inputValue(), reflection);
  const keptId = await screen.locator('input[name=id]').inputValue();
  const keep = { intent: 'keep', id: keptId, left: reply.id, right: different.id, reflection };
  assert.equal((await send(impressions, { ...keep, right: reply.id })).status, 409);
  assert.equal((await send(impressions, { ...keep, reflection: ' ' })).status, 400);
  assert.equal((await send(impressions.replace(project, another), keep)).status, 404);
  assert.equal((await send(impressions + '?left=' + different.id + '&right=' + reply.id)).status, 409);
  assert.deepEqual(store.comparisons.impressions.history(project, comparisonId), []);
  const play = screen.locator('[data-replay]');
  await play.first().tap();
  await screen.waitForFunction(() => !document.querySelector('video').paused);
  await play.last().tap();
  await screen.waitForFunction(() => [...document.querySelectorAll('video')].every((v, i) => v.paused === !i));
  await screen.locator('[data-jump]').last().tap();
  assert.equal(await screen.locator('[name=reflection]').inputValue(), reflection);
  await screen.getByRole('button', { name: 'Save pair and observation' }).tap();
  const kept = impressions + '?review=' + keptId;
  await screen.waitForURL(origin + kept);
  assert.equal(await post(impressions, keep), kept);
  assert.equal((await send(impressions, { ...keep, reflection: 'Overwrite' })).status, 409);
  assert.deepEqual(store.comparisons.get(project, comparisonId), comparison);
  const pairRequest = await screen.locator('[name=requestId]').inputValue();
  await screen.getByRole('button', { name: 'Draft team review' }).tap();
  await screen.waitForURL('**/missions/*');
  const retest = new URL(screen.url()).pathname;
  assert.equal(await post(impressions, { intent: 'ask', requestId: pairRequest, scopeId, review: keptId }), retest);
  assert.equal(packets.length, 4);
  await run(retest);
  assert.equal(packets.length, 8);
  for (const packet of packets.slice(4)) {
    assert.ok(packet.missionGoal.includes(reflection));
    assert.ok(packet.sourcePost.text.includes(observation) && packet.sourcePost.text.includes(different.observation));
    assert.ok(packet.sourcePost.text.includes('1.250 s') && packet.sourcePost.text.includes('0.000 s'));
  }
  assert.ok(['sequence', 'cause', 'prediction'].includes(packets[5].delegatedTask.impressionFocus));
  assert.ok(packets[7].delegatedTask.previous.text.includes('marks'));
  if (model) for (const task of store.missions.details(project, retest.split('/').at(-1)).tasks) t.diagnostic(task.answer);
  await screen.reload();
  await screen.getByRole('link', { name: 'Return to first impressions' }).tap();
  await screen.waitForURL(origin + kept);
  await screen.getByText('Lead assignments', { exact: true }).waitFor();
  await mobile(screen);
  const comparisonPath = base + '/comparisons/' + comparisonId;
  await screen.getByRole('link', { name: 'Record a comparison verdict' }).tap();
  await screen.waitForURL(origin + comparisonPath + '#comparison-verdict');
  assert.equal(await screen.getByRole('link', { name: /Compare first impressions/u }).getAttribute('href'), impressions);
  await post(comparisonPath, { verdict: 'inconclusive', observations: 'Use equal playback settings first.' });
  await screen.goto(origin + impressions);
  await screen.locator('[name=left]').check();
  await screen.locator('[name=right]').check();
  await screen.getByRole('button', { name: 'Compare responses' }).tap();
  await screen.locator('.impression-summary').waitFor();
  assert.match(await screen.locator('header.film-heading').innerText(), /Needs another check/u);
  await screen.getByRole('link', { name: /Pair 1/u }).tap();
  await screen.waitForURL(origin + kept);
  assert.equal((await post(again, { intent: 'compare', requestId: randomUUID(), response: different.id })),
    impressions + '?left=' + reply.id + '&right=' + different.id);
  const planner = screen.locator('.retest-plan');
  await planner.getByText('Review the team’s plan').waitFor();
  const question = await planner.locator('[name=question]').inputValue();
  const playback = await planner.locator('[name=playback]').inputValue();
  const team = store.missions.details(project, retest.split('/').at(-1)).tasks;
  assert.ok(team[1].answer.includes(question));
  assert.equal(team.at(-1).retest_playback, playback);
  await planner.locator('[name=playback]').selectOption('silent');
  assert.equal(await planner.locator('.retest-choice span').first().innerText(), question);
  assert.match(await planner.locator('.retest-choice span').last().innerText(), /Muted/u);
  const planned = { id: await planner.locator('[name=id]').inputValue(), intent: 'retest', review: keptId, question, playback: 'silent' };
  const trialPath = impressions + '?retest=' + planned.id;
  await planner.getByRole('button', { name: 'Prepare retest' }).tap();
  await screen.waitForURL(origin + trialPath);
  assert.equal(await post(impressions, planned), trialPath);
  assert.equal((await send(impressions, { ...planned, playback: 'settings' })).status, 409);
  assert.equal((await send(impressions, { ...planned, question: observation })).status, 400);
  assert.equal((await send(impressions, { ...planned, playback: 'full' })).status, 400);
  assert.equal((await send(trialPath.replace(project, another))).status, 404);
  await screen.getByRole('button', { name: 'Create link for A' }).tap();
  await screen.getByRole('button', { name: 'Create link for B' }).tap();
  await screen.locator('[data-slot=right] [data-link]').waitFor();
  await mobile(screen);
  const freshLinks = await screen.locator('[data-link]').evaluateAll(links => links.map(link => link.value));
  assert.equal(new Set(freshLinks).size, 2);
  const replies = ['I expect her to wait on the platform.', 'I think she will go home.'];
  for (const [i, address] of freshLinks.entries()) {
    const visitor = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    visitor.setDefaultTimeout(8000);
    await visitor.goto(address);
    await visitor.locator('[data-start]').tap();
    await visitor.getByText('Please watch muted.').waitFor();
    assert.equal(await visitor.locator('[data-question]').isVisible(), false);
    assert.ok(await visitor.locator('video').evaluate(v => v.muted));
    await visitor.locator('video').evaluate(v => v.play());
    await visitor.waitForFunction(at => document.querySelector('video').currentTime >= at, i ? 0.8 : 1.1);
    await visitor.locator('[data-mark]').tap();
    assert.equal(await visitor.locator('[data-question]').innerText(), question);
    const html = await visitor.content();
    for (const secret of [reflection, reply.id, planned.id, keptId, observation, replies[0], 'Use equal playback settings first.']) {
      assert.ok(!html.includes(secret));
    }
    await visitor.locator('textarea').fill(replies[i]);
    await mobile(visitor);
    await visitor.getByRole('button', { name: 'Share response' }).tap();
    await visitor.getByText(/Thanks for watching/u).waitFor();
    assert.deepEqual(await visitor.context().cookies(), []);
    await visitor.close();
    assert.equal((await answer(address.split('#')[1], 'start')).status, 410);
    if (i === 0) {
      const onlyOne = await (await send(trialPath)).text();
      assert.match(onlyOne, /1 of 2 responses/u);
      assert.ok(!onlyOne.includes(replies[0]));
    }
  }
  await screen.locator('.retest-result').waitFor({ timeout: 12500 });
  assert.match(await screen.locator('.retest-result').innerText(), /Reported settings match the plan/u);
  assert.match(await screen.locator('.retest-result').innerText(), /A caption can still give away a sound cue/u);
  assert.equal(await screen.locator('.impressions h1').innerText(), question);
  assert.deepEqual(await screen.locator('blockquote').allInnerTexts(), replies.map(text => '“' + text + '”'));
  await mobile(screen);
  const retestNote = 'With sound held steady, both predictions focus on the traveller.';
  await screen.locator('[name=reflection]').fill(retestNote);
  const resultId = await screen.locator('input[name=id]').inputValue();
  assert.equal((await send(impressions, { ...keep, id: resultId, retest: planned.id })).status, 409);
  await screen.getByRole('button', { name: 'Save pair and observation' }).tap();
  await screen.waitForURL(origin + impressions + '?review=' + resultId);
  assert.equal((await send(trialPath)).headers.get('location'), impressions + '?review=' + resultId);
  assert.ok((await screen.locator('.retest-result').innerText()).includes(reflection));
  await screen.getByRole('link', { name: /Original pair/u }).tap();
  await screen.waitForURL(origin + kept);
  await planner.getByText(/Retest 1 · View result/u).waitFor();
  const changePanel = screen.locator('#try-change');
  const shift = { intent: 'change', review: keptId, change: 'A_later' };
  assert.ok(['A_later', 'hold'].includes(team[2].impression_edit));
  assert.equal(await changePanel.locator('input:checked').count(), team[2].impression_edit === 'hold' ? 0 : 1);
  assert.equal(await changePanel.locator('input[type=radio]').count(), 1);
  assert.equal((await send(impressions, { ...shift, change: 'B_later' })).status, 409);
  assert.equal((await send(impressions, { ...shift, change: 'A_earlier' })).status, 409);
  assert.equal((await send(impressions, { ...shift, review: randomUUID() })).status, 409);
  const sourceVideo = store.revisionPreview(project, revision);
  await changePanel.locator('[name=change]').check();
  await changePanel.getByRole('button', { name: 'Create private comparison' }).tap();
  await screen.getByRole('heading', { name: 'Check the caption timing' }).waitFor();
  const changePath = new URL(screen.url()).pathname;
  const changeId = changePath.split('/').at(-1);
  assert.equal(await post(impressions, shift), changePath);
  const changed = store.comparisons.get(project, changeId);
  assert.equal(changed.baseline_id, revision);
  assert.equal(changed.verdict, null);
  assert.ok(!(await screen.content()).includes(reflection));
  await screen.waitForFunction(() => [...document.querySelectorAll('video')].every((v, i) =>
    v.readyState >= 1 && v.textTracks[0]?.cues?.[0]?.startTime === (i ? 0.3 : 0.05)));
  const both = screen.locator('.comparison-version video');
  assert.equal(await both.count(), 2);
  await both.evaluateAll(videos => { for (const v of videos) v.currentTime = 0.18; });
  await screen.waitForFunction(() => [...document.querySelectorAll('video')].every((v, i) =>
    !v.seeking && v.textTracks[0]?.activeCues?.length === (i ? 0 : 1)));
  await mobile(screen);
  const changeDecision = screen.locator('#comparison-verdict');
  const draftNote = 'Check the later line with sound on.';
  await changeDecision.locator('[name=observations]').fill(draftNote);
  await changeDecision.getByText('Take notes on both versions').tap();
  await changeDecision.locator('[data-pass-note=candidate]').fill('The train is visible first.');
  await changeDecision.getByRole('button', { name: 'Try revision' }).tap();
  await screen.locator('.back-to-passes').tap();
  assert.equal(await changeDecision.locator('[data-pass-note=candidate]').evaluate(el => el === document.activeElement), true);
  await changeDecision.locator('[data-add-passes]').tap();
  assert.equal(await changeDecision.locator('[name=observations]').inputValue(), draftNote + '\n\nRevision · The train is visible first.');
  await changeDecision.locator('[name=verdict]').selectOption('candidate');
  const originalPlayer = await both.first().elementHandle();
  await changeDecision.getByRole('button', { name: 'Record verdict' }).tap();
  await changeDecision.locator('[data-recorded]').waitFor();
  assert.equal(await originalPlayer.evaluate(node => node.isConnected && node.currentTime === 0.18), true);
  assert.match(await changeDecision.innerText(), /Prefer revision/u);
  await mobile(screen);
  await screen.getByRole('link', { name: /Back to first impressions/u }).tap();
  await changePanel.getByRole('link', { name: /Caption 0.25 s later/u }).waitFor();
  assert.equal(await changePanel.locator('form').count(), 0);
  const trialReply = store.firstScreenings.list(project, revision)[0];
  await post(desk, { intent: 'note', response: trialReply.id });
  assert.ok(store.canvasNote(project, trialReply.id).body.includes(question));
  await screen.goto(origin + desk + '?response=' + reply.id);
  await screen.getByRole('link', { name: /Open saved Canvas note/u }).waitFor();
  assert.deepEqual(errors, []);
  // Stop Studio with a second run half complete and one link outstanding.
  const pending = randomUUID();
  const unfinished = await post(impressions, { ...planned, id: pending });
  const inviteFor = slot => ({ intent: 'invite', retest: pending, slot });
  const secret = html => html.match(/\/first-screening#([\w-]{32})/u)[1];
  await post(unfinished, inviteFor('left'));
  const waiting = secret(await (await send(unfinished)).text());
  const { token: responseKey } = await (await answer(waiting, 'start')).json();
  assert.equal((await answer(responseKey, 'send', { positionMs: '1200', muted: 'true',
    captions: 'false', observation: 'I expect the train to stop.' })).status, 200);
  await post(unfinished, inviteFor('right'));
  const outstanding = secret(await (await send(unfinished)).text());
  const savedLeft = store.comparisons.impressions.retests.read(project, comparisonId, pending).left;
  assert.ok(savedLeft);
  const verify = db => {
    assert.deepEqual(db.firstScreenings.list(project, revision).slice(2), [reply]);
    assert.equal(db.content.screeningCopy(project, reply.id), copyId);
    assert.deepEqual(db.firstScreenings.list(project, candidate).slice(1), [different]);
    const trial = db.comparisons.impressions.retests.read(project, comparisonId, planned.id);
    assert.equal(trial.result, resultId);
    const result = db.comparisons.impressions.review(project, comparisonId, resultId);
    assert.ok(result.a.ms >= 1100 && result.b.ms >= 800);
    assert.deepEqual([result.a.question, result.b.question, result.reflection], [question, question, retestNote]);
    assert.deepEqual([result.a.observation, result.b.observation], replies);
    const pair = db.comparisons.impressions.review(project, comparisonId, keptId);
    assert.deepEqual([pair.a, pair.b, pair.reflection], [reply, different, reflection]);
    assert.equal(db.missions.impressionDiscussion(project, keptId), retest.split('/').at(-1));
    assert.equal(db.comparisons.get(project, comparisonId).verdict, 'inconclusive');
    assert.equal(db.comparisons.get(project, changeId).verdict, 'candidate');
    assert.deepEqual(db.comparisons.edits.history(keptId).map(item => item.id), [changeId]);
    assert.deepEqual(db.revisionPreview(project, revision), sourceVideo);
    const videoCopy = db.revisionPreview(project, changed.candidate_id);
    assert.notEqual(videoCopy.media.id, sourceVideo.media.id);
    assert.equal(videoCopy.media.sha256, sourceVideo.media.sha256);
    assert.notEqual(videoCopy.captions.sha256, sourceVideo.captions.sha256);
    assert.deepEqual(videoCopy.captions.cues, [{ start: 300, end: 2050, text: '[Train whistle]' }]);
    assert.equal(db.content.comparisonPreview(project, changed.candidate_id).render.id, render.id);
    const { review } = db.content.screeningEdit(project, reply.id);
    assert.equal(review.positionMs, 1250);
    assert.equal(review.moment.sourceMs, 1750);
    assert.ok(review.text.includes(observation));
    assert.equal(db.missions.details(project, mission.split('/').at(-1)).complete, true);
  };
  verify(store);
  recovery.verify = async (restored, webBuilds, state) => {
    verify(restored);
    const accessKey = randomUUID();
    const reviewMedia = createReviewMedia({ storageDirectory: join(state, 'review-media') });
    await reviewMedia.verify(restored.revisionPreview(project, changed.candidate_id).media);
    const host = createStudioServer({ store: restored, webBuilds, reviewMedia, accessKey }).listen(0, '127.0.0.1');
    try {
      await once(host, 'listening');
      const at = 'http://127.0.0.1:' + host.address().port;
      let cookie = '';
      const call = (path, values) => fetch(at + path, { redirect: 'manual',
        headers: { Cookie: cookie, Origin: at }, ...(values && { method: 'POST', body: new URLSearchParams(values) }) });
      const respond = (token, action, fields) => call('/first-screening', { token, action, ...fields });
      assert.equal((await respond(outstanding, 'start')).status, 410);
      cookie = (await call('/studio/sign-in', { key: accessKey })).headers.get('set-cookie').split(';')[0];
      const progress = await (await call(unfinished)).text();
      assert.match(progress, /1 of 2 responses/u);
      assert.ok(!progress.includes(outstanding));
      assert.equal((await call(unfinished, inviteFor('left'))).status, 409);
      assert.equal((await call(unfinished, inviteFor('right'))).status, 303);
      const replacement = secret(await (await call(unfinished)).text());
      assert.notEqual(replacement, outstanding);
      cookie = '';
      const guest = await (await respond(replacement, 'start')).json();
      assert.equal(guest.question, question);
      const video = await fetch(at + guest.src + '/media');
      assert.equal(video.status, 200);
      assert.equal(createHash('sha256').update(Buffer.from(await video.arrayBuffer())).digest('hex'),
        restored.revisionPreview(project, candidate).media.sha256);
      assert.equal((await respond(guest.token, 'send', { positionMs: '100', muted: 'true', captions: 'false',
        observation: 'I think the carriage is empty.' })).status, 200);
      const finished = restored.comparisons.impressions.retests.read(project, comparisonId, pending);
      assert.equal(finished.left, savedLeft);
      assert.ok(finished.right);
      assert.equal(restored.comparisons.get(project, comparisonId).verdict, 'inconclusive');
    } finally { await new Promise(resolve => host.close(resolve)); }
  };
});

async function expectVisibleGame(screen){
  // A tap inside a game cannot reveal a control clipped by its outer page.
  await screen.waitForFunction(()=>{
    const r=document.querySelector('iframe.web-player')?.getBoundingClientRect();
    return r&&r.height>0&&r.top>=0&&r.bottom<=innerHeight;
  });
}

async function transitionStudio(t, title, visual, audio) {
  const packets = [], recovery = {};
  const transport = process.env.GAMEBRAIN_TEST_PLAN_STAGE_TRANSPORT === '1';
  const fixture = { provider: 'ollama', model: 'transition-team', async installedDigest() { return 'a'.repeat(64); },
    async complete({ format }) {
      const keys = format.properties;
      const value = keys.visual ? { visual, audio, recommendation: 1, priority: 'first input' } :
        keys.landmark ? visual : keys.sound ? audio : keys.check ? { check: 'input', first: 'Skip' } :
        Object.fromEntries(Object.entries(keys).map(([key, field]) => [key, field.enum[0]]));
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(value) } };
    }
  };
  const studio = await crewStudio(t, { fixture, delegate: true, packets, recovery, transport });
  const { store, runner, worker, post, mediaRoot } = studio;
  const project = store.createProject({ title, creator: 'Studio', description: 'Light the island.', media: 'game' });
  const base = '/studio/projects/' + project;
  const scopeId = store.missions.saveScope(project, { workspace: await realpath(mediaRoot), mode: 'mission',
    agentIds: [ffmpegSpecialist.id, studioLead.id, specialistConsultant.id], actions: ['plan', 'render'] });
  const run = async path => {
    const details = () => store.missions.details(project, path.split('/').at(-1));
    assert.equal(details().state, 'draft');
    await post(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
    const count = details().tasks.length;
    for (let i = 0; i < 2 * count; i++) { await worker.tick(); await runner.stop(); }
    assert.ok(details().complete, JSON.stringify(details().tasks.map(task => task.last_error)));
    return details().tasks;
  };
  return { ...studio, project, base, scopeId, run, transport, recovery, packets };
}

test('an imported Three.js game connects a rehearsed event to a private cut, the transition team and both playable cues', {
  skip: !renderEnabled || !process.env.GAMEBRAIN_TEST_CHROMIUM, timeout: 180_000
}, async t => {
  const visual = { landmark: 'Steer toward yellow', position: 'top-center' };
  const audio = { sound: 'chime', caption: 'Chime · Follow yellow' };
  const { store, post, mediaRoot, origin, screen, project, base, run, transport, packets, recovery } =
    await transitionStudio(t, 'Gull Passage', visual, audio);
  const errors = [];
  screen.on('pageerror', error => errors.push(error.message));
  const game = await beaconRun();
  const form = new FormData();
  form.append('build', new Blob([game]), 'Beacon.html');
  form.append('label', 'Imported at dusk');
  form.append('notes', 'Find safe passage.');
  const original = (await post(base + '/web-import', form)).split('#revision-')[1];
  const saved = id => store.revisionWebBuild(project, id).build;
  const editor = id => base + '/revisions/' + id + '/cinematics';
  await renderStage([{ scene: 'beacon', move: 'push', seconds: 3, sound: 'bell', cue: 'middle' }], 'landscape', mediaRoot,
    { executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, filename: 'light' });
  const [asset, version] = (await post('/studio/library/assets', { title: 'Private lighthouse', file: 'light.mp4', label: 'Keeper' })).split('#version-');
  await post(asset + '/versions/' + version + '/pin', { projectId: project });
  await screen.goto(origin + editor(original));
  await screen.selectOption('[name=clip0]', version);
  await screen.fill('[name=label]', 'First light');
  await screen.locator('[data-find-event]').tap();
  const dialog = screen.locator('.event-finder');
  const gameFrame = dialog.locator('iframe').contentFrame();
  const steer = async (frame, key, state) => {
    await frame.locator('canvas').press(key);
    await frame.getByText(state, { exact: true }).waitFor();
  };
  await steer(gameFrame, '3', 'Second light');
  await steer(gameFrame, '1', 'Last light');
  await steer(gameFrame, '2', 'Safely moored');
  await gameFrame.getByText('Restart').tap();
  await steer(gameFrame, '1', 'On the reef');
  await dialog.locator('option[value=Reef]').waitFor({ state: 'attached' });
  assert.deepEqual(await dialog.locator('option:enabled').allTextContents(), ['Light.1', 'Light.2', 'Harbor.arrival', 'Reef']);
  await screen.setViewportSize({width:320,height:740});
  assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth && node.scrollHeight <= node.clientHeight + 1));
  await screen.setViewportSize({width:375,height:812});
  assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth && node.scrollHeight <= node.clientHeight + 1));
  assert.equal(await screen.inputValue('[name=event0]'), '');
  await dialog.locator('select').selectOption('Light.1');
  await dialog.getByText('Use event').tap();
  assert.equal(await screen.inputValue('[name=event0]'), 'Light.1');
  await screen.getByText('Save and play').tap();
  await screen.waitForURL('**/canvas?revision=*');
  const id = new URL(screen.url()).searchParams.get('revision');
  const build = saved(id);
  assert.equal(build.cinematic.kind, 'custom');
  assert.deepEqual(build.cinematic.cues.map(cue => [cue.event, cue.versionId]), [['Light.1', version]]);
  const source = revision => join(mediaRoot, 'studio', 'web-builds', revision.id, 'index.html');
  assert.equal(await readFile(source(saved(original)), 'utf8'), game);
  assert.doesNotMatch(await readFile(source(build), 'utf8'), /gamebrain:rehearsal/u);
  await screen.goto(origin + editor(id));
  const next = 'Tap the next yellow beacon to steer the boat.';
  await screen.fill('[name=nextAction]', next);
  await screen.getByText('Draft team discussion').tap();
  await screen.waitForURL('**/missions/*');
  const path = new URL(screen.url()).pathname;
  const tasks = await run(path);
  assert.equal(tasks.length, 5);
  if (transport) assert.ok(tasks.every(task => task.model_provider === 'OpenBot transport / Ollama'));
  assert.ok(JSON.stringify(packets).includes(next));
  assert.doesNotMatch(JSON.stringify(packets), /Private lighthouse|Harbor\.arrival|Light\.2|Reef|light\.mp4/u);
  for (const task of tasks.slice(0, 4)) {
    const context = JSON.parse(task.input).specialistWork.canvasSource;
    assert.equal(context.canvasReference.revisionId, id);
    assert.equal(context.transition, 'Light.1');
    assert.match(context.body, /Do not infer controls/u);
  }
  const proposal = JSON.parse(tasks.at(-1).lead_proposal);
  assert.deepEqual(proposal.options.map(option => option.returnCue.label), [visual.landmark, audio.caption]);
  const pairPath = await post(editor(id) + '/returns', { id: randomUUID(), fingerprint: webBuildFingerprint(build),
    fromMission: path.split('/').at(-1), fromTask: tasks.at(-1).id, event: 'Light.1', name: 'Next crossing',
    landmark: visual.landmark, anchor: visual.position, sound: audio.sound, caption: audio.caption });
  await screen.goto(origin + pairPath);
  const frame = screen.frameLocator('[data-cue-game] iframe');
  for (const [index, label] of [visual.landmark, audio.caption].entries()) {
    if (index) await screen.locator('[data-variant="1"]').tap();
    for (const skip of [false, true]) {
      if (skip) await screen.locator('[data-restart-cue]').tap();
      await frame.locator('canvas').press('3');
      const clip = frame.locator('#gb-cinematic video');
      await clip.waitFor();
      await screen.keyboard.press('1');
      assert.equal(await frame.locator('#status').textContent(), 'Second light');
      if (skip) {
        await frame.locator('#gb-mute').tap();
        await frame.locator('#gb-skip').tap();
      }
      await clip.waitFor({ state: 'detached', timeout: 12_000 });
      const hint = frame.locator('#gb-return-cue');
      assert.equal(await hint.textContent(), label);
      assert.equal(await hint.getAttribute('data-exit'), skip ? 'skipped' : 'ended');
      await steer(frame, '1', 'Last light');
      await screen.locator('[data-keep-move]').tap();
      assert.match(await screen.locator('[data-cue-status]').innerText(), /Steer left → Last light/u);
      await steer(frame, '2', 'Safely moored');
    }
  }
  assert.deepEqual(errors, []);
  const pair = store.comparisons.get(project, pairPath.split('/').at(-1));
  recovery.verify = async (restored, files) => {
    for (const revision of [original, id, pair.baseline_id, pair.candidate_id]) {
      const game = restored.revisionWebBuild(project, revision).build;
      await files.verify(game);
      if (revision !== original) assert.equal(game.cinematic.cues[0].event, 'Light.1');
    }
  };
});

test('a Sky Courier creator rehearses a captioned cut from the same project and saves the crew cues through restore', {
  skip: !renderEnabled || !process.env.GAMEBRAIN_TEST_CHROMIUM, timeout: 180_000
}, async t => {
  const visual = { landmark: 'Line up with the next gold ring', position: 'top-center' };
  const audio = { sound: 'chime', caption: 'Chime · Find the gold ring' };
  const { store, send, post, mediaRoot, origin, screen, webBuilds, project, base, scopeId, run, transport, packets, recovery } =
    await transitionStudio(t, 'Dawn Post', visual, audio);
  const course = { title: 'Dawn Post', world: 'islands', sky: 'polar', delivery: 'Bring daylight to the last lighthouse.',
    gates: ['center', 'left', 'center', 'right', 'right', 'left'], ending: 'The lamp goes dark. The sun takes over.' };
  const flight = await courierGame(course);
  const first = await webBuilds.assemble([{ path: 'index.html', content: Buffer.from(flight) }], build =>
    store.addRevision(project, { label: 'Island route', destination: 'browser', notes: 'Original' },
      null, null, { ...build, modelTrial: { courierVersion, courier: course } }));
  const cut = await post(base + '/content/cuts', { title: 'The last light', format: 'landscape' });
  const cutId = cut.split('/').at(-1);
  await renderStage([{ scene: 'beacon', move: 'push', seconds: 4, sound: 'train', cue: 'middle' }], 'landscape', mediaRoot,
    { executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, filename: 'beacon' });
  const [asset, versionId] = (await post('/studio/library/assets', { title: 'Beacon rushes', file: 'beacon.mp4', label: 'Personal' })).split('#version-');
  await post(asset + '/versions/' + versionId + '/pin', { projectId: project });
  await post(cut + '/clips', { versionId, start: '0', end: '4' });
  const caption = 'One last light before sunrise.';
  for (const text of [caption, 'Another take.']) {
    await post(cut + '/captions', { label: 'English', language: 'en', cues: '00:00.050 --> 00:03.500\n' + text });
    await run(await post(cut + '/render', {}));
  }
  const [latest, chosen] = store.content.renders(project, cutId);
  const editor = id => base + '/revisions/' + id + '/cinematics';
  await screen.goto(origin + editor(first));
  const cuts = screen.locator('.project-cuts');
  await cuts.locator(':scope > summary').tap();
  const select = cuts.locator('details').filter({ hasText: chosen.id.slice(0, 7) });
  await select.locator('summary').tap();
  const watch = select.locator('video');
  await watch.evaluate(video => video.play());
  await screen.waitForFunction(() => document.querySelector('.project-cuts details[open] video').textTracks[0]?.activeCues?.length);
  assert.equal(await watch.evaluate(video => video.textTracks[0].activeCues[0].text), caption);
  assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth), 375);
  assert.equal(store.library.savedRender(chosen.id, chosen.preview), null);
  await select.getByRole('button', { name: 'Pin and choose event' }).tap();
  await screen.locator('[name=label]').waitFor();
  const pin = await screen.locator('[name=clip0]').inputValue();
  assert.equal(pin, store.library.savedRender(chosen.id, chosen.preview).versionId);
  assert.equal(store.library.savedRender(latest.id, latest.preview), null);
  await screen.locator('[name=when0]').selectOption('gate-1');
  await screen.locator('[name=label]').fill('First light');
  await screen.getByRole('button', { name: 'Save and play' }).tap();
  await screen.waitForURL('**/canvas?revision=*');
  const id = new URL(screen.url()).searchParams.get('revision');
  const saved = revision => store.revisionWebBuild(project, revision).build;
  assert.equal(saved(first).cinematic, undefined);
  const scene = saved(id).cinematic.cues[0];
  assert.equal(scene.sha256, chosen.preview.sha256);
  assert.equal(scene.scene.captions.sha256, chosen.captions.sha256);
  await expectVisibleGame(screen);
  const pilot = screen.frameLocator('iframe.web-player');
  await pilot.locator('#center').tap();
  const movie = pilot.locator('#gb-cinematic video');
  await movie.waitFor();
  const pilotFrame = await (await screen.locator('iframe.web-player').elementHandle()).contentFrame();
  await pilotFrame.waitForFunction(() => document.querySelector('#gb-cinematic video')?.textTracks[0]?.activeCues?.length);
  assert.equal(await movie.evaluate(v => v.textTracks[0].activeCues[0].text), caption);
  await pilot.locator('#gb-skip').tap();
  assert.equal(await pilot.locator('#score').textContent(), '100');
  const path = await post(editor(id), { scopeId, requestId: randomUUID(), intent: 'team', transition: scene.event,
    question: 'How can we point the pilot to the next gate after watching or skipping?' });
  const tasks = await run(path);
  assert.deepEqual(tasks.slice(1, 4).map(item => item.specialist), ['Editor', 'Sound Effects Designer', 'Playability Specialist']);
  if (transport) assert.ok(tasks.every(task => task.model_provider === 'OpenBot transport / Ollama'));
  const source = JSON.parse(tasks[0].input).specialistWork.canvasSource;
  assert.match(source.body, /toward gate 2.*timed captions/u);
  assert.ok(!JSON.stringify(packets).includes(caption));
  const plan = JSON.parse(tasks.at(-1).lead_proposal);
  assert.deepEqual(plan.options.map(o => o.returnCue.label), [visual.landmark, audio.caption]);
  const comparison = await post(editor(id) + '/returns', { id: randomUUID(), fingerprint: webBuildFingerprint(saved(id)),
    fromMission: path.split('/').at(-1), fromTask: tasks.at(-1).id, event: scene.event, name: 'Find the next ring',
    landmark: visual.landmark, anchor: visual.position, sound: audio.sound, caption: audio.caption });
  const pair = store.comparisons.get(project, comparison.split('/').at(-1));
  const checked = saved(pair.baseline_id);
  assert.equal(checked.cinematic.cues[0].returnCue.label, visual.landmark);
  const withSound = saved(pair.candidate_id);
  assert.equal(withSound.cinematic.cues[0].returnCue.label, audio.caption);
  assert.equal((await send(editor(id))).status, 200);
  await screen.goto(origin + editor(id));
  await screen.locator('[name=label]').fill('Unsaved next cut');
  await cuts.locator(':scope > summary').tap();
  await select.locator('summary').tap();
  const opened = screen.waitForEvent('popup');
  await select.getByRole('button', { name: 'Pin and choose event' }).tap();
  const pinned = await opened;
  await pinned.waitForURL(origin + editor(id) + '?scene=' + pin + '&track=' + chosen.captions.sha256);
  await pinned.close();
  assert.equal(await screen.locator('[name=label]').inputValue(), 'Unsaved next cut');
  recovery.verify = async (restored, files) => {
    const game = restored.revisionWebBuild(project, pair.baseline_id).build;
    assert.deepEqual(game, checked);
    const sound = restored.revisionWebBuild(project, pair.candidate_id).build;
    assert.deepEqual(sound, withSound);
    await files.verify(sound);
    assert.equal(restored.content.cutRender(project, cutId, chosen.id).captions.sha256, chosen.captions.sha256);
    await files.verify(game);
  };
});

test('a finished film cut crosses into a game with captions, preserves the return cue and reopens after relocation', {
  skip: !renderEnabled || !process.env.GAMEBRAIN_TEST_CHROMIUM, timeout: 360_000
}, async t => {
  const model = process.env.GAMEBRAIN_TEST_SCENE_OPENBOT;
  const packets = [], recovery = {};
  const { store, runner, worker, send, post, mediaRoot, origin, screen, webBuilds } =
    await crewStudio(t, { fixture: { provider: 'ollama', model: 'transition', async installedDigest() { return 'a'.repeat(64); } },
      packets, recovery, model, delegate: true });
  const source = store.createProject({ title: 'Private shooting notes', creator: 'Studio', description: 'The last bell.', media: 'film' });
  const target = store.createProject({ title: 'Station lights', creator: 'Studio', description: 'Guide the train.', media: 'game' });
  const other = store.createProject({ title: 'Another game', creator: 'Studio', description: 'Private.', media: 'game' });
  const base = '/studio/projects/' + source;
  const game = '/studio/projects/' + target;
  const workspace = await realpath(mediaRoot);
  store.missions.saveScope(source, { workspace, mode: 'mission', agentIds: [ffmpegSpecialist.id], actions: ['render'] });
  const scopeId = store.missions.saveScope(target, { workspace, mode: 'mission',
    agentIds: [studioLead.id, specialistConsultant.id, browserQaSpecialist.id], actions: ['plan', 'test'] });
  async function run(projectId, mission) {
    const details = () => store.missions.details(projectId, mission.split('/').at(-1));
    await post(mission + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
    const n = details().tasks.length;
    for (let i = 0; i < n * 2; i++) { await worker.tick(); await runner.stop(); }
    assert.ok(details().complete, JSON.stringify(details().tasks.map(task => [task.run_state, task.last_error])));
    return details().tasks;
  }
  const cut = await post(base + '/content/cuts', { title: 'The signal', format: 'landscape' });
  const cutId = cut.split('/').at(-1);
  await renderStage([{ scene: 'rail', move: 'still', seconds: 4, sound: 'train', cue: 'start' }], 'landscape', mediaRoot,
    { executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, filename: 'rail' });
  const [asset, versionId] = (await post('/studio/library/assets', { title: 'Private reel', file: 'rail.mp4', label: 'Keep private' })).split('#version-');
  await post(asset + '/versions/' + versionId + '/pin', { projectId: source });
  await post(cut + '/clips', { versionId, start: '0', end: '3' });
  const render = async text => {
    await post(cut + '/captions', { label: 'English', language: 'en', cues: '00:00.050 --> 00:01.800\n' + text });
    await run(source, await post(cut + '/render', {}));
    return store.content.renders(source, cutId)[0];
  };
  const first = await render('Night service to platform four.');
  const clip = store.content.details(source, cutId).clips[0];
  await post(cut + '/clips/' + clip.id + '/trim', { start: '1', end: '3' });
  const second = await render('Train <arrives> & stops </script>');
  const route = cut + '/cinematic';
  const openCut = item => route + '?render=' + item.id;
  assert.match(await (await send(openCut(first))).text(), /Open Studio in a new tab/u);
  const trial = openCut(second) + '&trial=1';
  const anonymous = await fetch(origin + trial, { redirect: 'manual' });
  assert.notEqual(anonymous.status, 200);
  const projectsBefore = store.projects();
  const trialErrors = [];
  const watchErrors = item => { if (item.type() === 'error') trialErrors.push(item.text().slice(0, 150)); };
  screen.on('console', watchErrors);
  await screen.goto(origin + openCut(second));
  const tryGame = screen.getByRole('link', { name: /Play this cut in Signal Keeper/u });
  assert.equal(await tryGame.getAttribute('href'), trial);
  await screen.goto(origin + trial);
  await screen.locator('#action').tap();
  await screen.waitForFunction(() => document.querySelector('#gb-cinematic video')?.textTracks[0]?.activeCues?.length === 1);
  assert.equal(await screen.locator('#gb-cinematic video').evaluate(v => v.textTracks[0].activeCues[0].getCueAsHTML().textContent),
    'Train <arrives> & stops </script>');
  await screen.locator('#gb-skip').tap();
  await screen.locator('#A').tap();
  assert.match(await screen.locator('#status').innerText(), /route to platform 3/u);
  screen.off('console', watchErrors);
  assert.deepEqual(trialErrors, []);
  assert.deepEqual(store.projects(), projectsBefore);
  assert.equal(store.library.savedRender(second.id, second.preview), null);
  const html = guidedGame(gameCompletion({ title: 'Station lights', action: 'Signal', play: 'return "Signal " + turn;' }));
  const original = await webBuilds.assemble([{ path: 'index.html', content: Buffer.from(html) }], build =>
    store.addRevision(target, { label: 'Signal test', destination: 'browser', notes: 'Original' }, null, null, build));
  const get = id => store.revisionWebBuild(target, id).build;
  const fields = (item, id = original) => ({ game: target + '/' + id, renderId: item.id, sha256: item.preview.sha256, track: item.captions.sha256 });
  for (const invalid of [{ game: other + '/' + original }, { sha256: second.preview.sha256 }, { track: second.captions.sha256 }]) {
    assert.equal((await send(route, { ...fields(first), ...invalid })).status, 409);
  }
  assert.equal((await send(openCut(first).replace(source, other))).status, 404);
  assert.equal(store.library.videoSources(target).length, 0);
  const errors = [];
  screen.on('pageerror', error => errors.push(error.message));
  const fit = async () => assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const click = async name => {
    const action = screen.getByRole('button', { name, exact: true });
    await Promise.all([screen.waitForNavigation(), action.tap()]);
  };
  const editor = id => game + '/revisions/' + id + '/cinematics';
  const add = async (item, id) => {
    await screen.goto(origin + cut);
    const link = screen.locator('a[href="' + openCut(item) + '"]');
    if (item === first) await screen.getByText('Earlier renders', { exact: true }).tap();
    await link.tap();
    await screen.locator('select[name=game]').selectOption(target + '/' + id);
    await fit();
    await click('Pin and choose event');
    assert.equal(await post(route, fields(item, id)), screen.url().slice(origin.length));
    await fit();
    return new URL(screen.url()).searchParams.get('scene');
  };
  const chosen = screen.locator('[name=clip0]');
  const pin = await add(first, original);
  assert.equal(await chosen.inputValue(), pin);
  assert.equal(store.library.videoSources(target).length, 1);
  assert.equal(store.library.videoSources(other).length, 0);
  assert.equal((await send(editor(original) + '?scene=' + pin)).status, 409);
  assert.equal((await send(editor(original) + '?captions=' + pin + '&hash=' + second.captions.sha256)).status, 409);
  const save = async label => {
    await screen.locator('[name=label]').fill(label);
    await click('Save and play');
    return new URL(screen.url()).searchParams.get('revision');
  };
  const initial = await save('First signal');
  assert.equal(get(initial).cinematic.cues[0].scene.durationSeconds, 3);
  assert.equal(get(original).cinematic, undefined);
  const pair = await post(editor(initial) + '/returns', { id: randomUUID(), fingerprint: webBuildFingerprint(get(initial)),
    event: 'move-1', name: 'Guide the train', landmark: 'Watch the light', anchor: 'top-left', sound: 'chime', caption: 'Signal rings' });
  await screen.goto(origin + openCut(second));
  assert.equal(await screen.locator('.cue-resume').count(), 0);
  await post(pair, { markerSkip: 'I found the light after skipping.', markerFull: 'The marker was clear.',
    soundSkip: 'I missed the signal.', soundFull: 'The caption helped.', verdict: 'baseline' });
  const marked = store.comparisons.get(target, pair.split('/').at(-1)).baseline_id;
  const priorReview = pair.split('/').at(-1);
  const proposed = { ...fields(second, marked), review: priorReview };
  assert.equal((await send(route, { ...proposed, review: randomUUID() })).status, 409);
  assert.equal((await send(route, { ...fields(second, original), review: priorReview })).status, 409);
  assert.equal((await send(route, { ...fields(first, marked), review: priorReview })).status, 409);
  assert.equal(store.library.videoSources(target).length, 1);
  await screen.goto(origin + openCut(second));
  assert.match(await screen.locator('.cue-resume').innerText(), /Return to Station lights.*move 1/su);
  assert.doesNotMatch(await screen.locator('.cue-resume').innerText(), /I found the light/u);
  await fit();
  await click('Pin and preview replacement');
  const replacement = new URL(screen.url()).searchParams.get('scene');
  assert.equal(await post(route, proposed), screen.url().slice(origin.length));
  assert.equal(await chosen.inputValue(), replacement);
  const swap = screen.locator('[data-events] [data-swap]');
  assert.equal(await swap.innerText(), 'Undo replacement');
  await swap.tap();
  assert.equal(await chosen.inputValue(), pin);
  await swap.tap();
  assert.equal(await chosen.inputValue(), replacement);
  await screen.waitForFunction(() => document.querySelector('[data-events] track')?.readyState === 2);
  assert.match(await screen.locator('[data-events] video').evaluate(v => v.textTracks[0].cues[0].text), /Train &lt;arrives&gt; &amp; stops/u);
  const revised = await save('Signal on the second beat');
  const build = get(revised);
  const [event] = build.cinematic.cues;
  assert.equal(event.event, 'move-1');
  assert.deepEqual(event.returnCue, get(marked).cinematic.cues[0].returnCue);
  assert.equal(event.scene.durationSeconds, 2);
  assert.equal(event.sha256, second.preview.sha256);
  assert.equal(get(initial).cinematic.cues[0].sha256, first.preview.sha256);
  assert.equal(build.files.find(file => file.path === 'gb-cinematics/clip-1.vtt').sha256, second.captions.sha256);
  await expectVisibleGame(screen);
  const scene = screen.frameLocator('iframe.web-player');
  const action = scene.locator('#action');
  for (const skip of [true, false]) {
    await action.tap();
    const video = scene.locator('#gb-cinematic video');
    await video.waitFor();
    if (!await video.evaluate(v => v.muted)) await scene.locator('#gb-mute').tap();
    assert.ok(await video.evaluate(v => v.muted));
    await video.evaluate(v => new Promise((resolve, reject) => {
      const track = v.querySelector('track');
      if (track?.readyState === 2) return resolve();
      if (!track || track.readyState === 3) return reject(new Error('No track'));
      track.onload = resolve;
      track.onerror = () => reject(new Error('Track failed'));
    }));
    assert.equal(await video.evaluate(v => v.textTracks[0].mode), 'showing');
    assert.match(await video.evaluate(v => v.textTracks[0].cues[0].text), /Train &lt;arrives&gt; &amp; stops/u);
    if (skip) await scene.locator('#gb-skip').tap();
    await video.waitFor({ state: 'detached' });
    await scene.getByText('Watch the light', { exact: true }).waitFor();
    assert.equal(await scene.locator('#moves').innerText(), '1');
    await action.tap();
    assert.equal(await scene.locator('#status').innerText(), 'Signal 2');
    await scene.locator('#reset').tap();
  }
  // Compare the same marker and sound against a different captioned render.
  // Earlier playbacks must never supply a first move for the revised cut.
  const repeat = screen.getByRole('link', { name: /Repeat the earlier test/u });
  await screen.goto(new URL(await repeat.getAttribute('href'), screen.url()).href);
  await fit();
  assert.match(await screen.locator('#retest').innerText(), /3s → 2s/u);
  assert.equal(await screen.getByLabel('New test name').inputValue(), 'Signal on the second beat');
  await click('Retest both cues');
  const retestId = screen.url().split('/').at(-1);
  const retest = store.comparisons.get(target, retestId);
  assert.equal(retest.verdict, null);
  const play = screen.frameLocator('[data-cue-game] iframe');
  const newClip = async (revised, sound, skip = true) => {
    await play.locator('#action').tap();
    const video = play.locator('#gb-cinematic video');
    await video.waitFor();
    const track = await video.evaluate(v => new Promise((resolve, reject) => {
      const list = v.querySelector('track');
      const ready = () => resolve(list.track.cues[0].text);
      if (list?.readyState === 2) return ready();
      if (!list || list.readyState === 3) return reject(new Error('No captions'));
      list.onload = ready;
      list.onerror = () => reject(new Error('Cannot read track'));
    }));
    assert.match(track, revised ? /Train &lt;arrives&gt;/u : /Night service to platform four/u);
    const skipButton = play.locator('#gb-skip');
    const bounds = await skipButton.boundingBox();
    assert.ok(bounds.y >= 0 && bounds.height >= 44 && bounds.y + bounds.height <= screen.viewportSize().height,
      'Skip must fit in the phone viewport with a full touch target');
    if (!await video.evaluate(v => v.muted)) await play.locator('#gb-mute').tap();
    if (skip) await skipButton.tap();
    await play.getByText(sound ? 'Signal rings' : 'Watch the light', { exact: true }).waitFor();
    await play.locator('#action').tap();
    await fit();
  };
  await newClip(true, false);
  await screen.locator('[data-keep-move]').tap();
  const draft = screen.locator('[name=markerSkip]');
  await draft.fill('I found it on the shorter cut.');
  const captured = await screen.locator('[name=markerSkipMove]').inputValue();
  assert.equal(JSON.parse(captured).result, 'Move 2');
  await screen.locator('[data-restart-cue]').tap();
  await newClip(true, false, false);
  await screen.locator('[data-keep-move]').tap();
  await screen.getByRole('button', { name: 'Earlier cut' }).tap();
  await newClip(false, false);
  await screen.getByRole('button', { name: '2 · Sound' }).tap();
  await newClip(false, true);
  assert.equal(await screen.locator('[data-keep-move]').isVisible(), false);
  assert.match(await screen.locator('[data-cue-status]').innerText(), /Earlier cut for reference/u);
  assert.ok(await screen.locator('[data-record-verdict]').isDisabled());
  await screen.locator('[data-resume-cut]').tap();
  assert.ok(await screen.locator('[data-record-verdict]').isEnabled());
  await newClip(true, true);
  await screen.locator('[data-keep-move]').tap();
  await screen.locator('[data-restart-cue]').tap();
  await newClip(true, true, false);
  await screen.locator('[data-keep-move]').tap();
  assert.equal(await draft.inputValue(), 'I found it on the shorter cut.');
  assert.equal(await screen.locator('[name=markerSkipMove]').inputValue(), captured);
  await screen.locator('.cue-history summary').tap();
  assert.match(await screen.locator('.cue-history').innerText(), /I found the light after skipping/u);
  await screen.locator('.cue-history summary').tap();
  await screen.locator('[name=markerFull]').fill('The light appeared after the train.');
  await screen.locator('[name=soundSkip]').fill('I saw the hint when I skipped.');
  await screen.locator('[name=soundFull]').fill('I could read the cue with sound off.');
  await screen.selectOption('[name=verdict]', 'inconclusive');
  await screen.getByText('Record verdict').tap();
  await screen.getByText('Draft team review').waitFor();
  const retested = store.comparisons.get(target, retestId);
  assert.equal(retested.verdict, 'inconclusive');
  assert.equal(retested.observations.match(/Game reported · /gu)?.length, 4);
  assert.match(retested.observations, /Marker and Sound matched across both exits/u);
  assert.equal(retested.observations.match(/· Muted/gu)?.length, 4);
  assert.doesNotMatch(retested.observations, /I found the light after skipping/u);
  // Play as a guest in a separate browser context, without Studio cookies.
  const invite = screen.getByRole('link', { name: /Invite a player/u });
  await screen.goto(new URL(await invite.getAttribute('href'), screen.url()).href);
  await screen.locator('input[value=sound]').check();
  await click('Create single-use link');
  await fit();
  const guestLink = await screen.locator('[data-link]').inputValue();
  const guest = await screen.context().browser().newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  guest.setDefaultTimeout(9000);
  guest.on('pageerror', error => errors.push(error.message));
  await guest.goto(guestLink);
  assert.equal(await guest.evaluate(() => location.hash), '');
  assert.equal(await guest.locator('[data-leave]').isVisible(), false);
  assert.equal((await guest.context().cookies()).length, 0);
  assert.doesNotMatch(await guest.locator('body').innerText(), /Watch the light|Signal rings|Station lights|Draft team|verdict|Studio/u);
  await guest.locator('[data-start]').tap();
  const guestPlayer = guest.frameLocator('iframe');
  await guestPlayer.locator('#action').tap();
  const movie = guestPlayer.locator('#gb-cinematic video');
  await movie.waitFor();
  await guestPlayer.locator('#gb-skip').tap();
  await guestPlayer.getByText('Signal rings', { exact: true }).waitFor();
  await guestPlayer.locator('#action').tap();
  await guestPlayer.getByText('Signal 2', { exact: true }).waitFor();
  await guest.locator('[data-finish]').tap();
  assert.equal(await guest.locator('iframe').count(), 0);
  assert.match(await guest.locator('[data-exit]').innerText(), /Skip/u);
  assert.match(await guest.locator('.first-move').innerText(), /Signal → Move 2/u);
  assert.equal(await guest.locator('[data-include]').isChecked(), false);
  await guest.getByLabel('I guessed').check();
  const guestNote = 'I tapped Signal because it was the only button. I was looking for the train.';
  await guest.locator('textarea').fill(guestNote);
  await guest.locator('[data-include]').check();
  assert.ok(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(store.comparisons.firstPlays.list(target, retestId), []);
  await guest.getByRole('button', { name: 'Share response' }).tap();
  await guest.getByText('Response shared.', { exact: false }).waitFor();
  assert.equal(await guest.locator('button:visible').count(), 0);
  await guest.close();
  await screen.locator('.first-response').waitFor({ timeout: 15_000 });
  await fit();
  const [guestResponse] = store.comparisons.firstPlays.list(target, retestId);
  assert.equal(guestResponse.observation, guestNote);
  assert.equal(guestResponse.cue, 'Sound');
  const cueInbox = game + '?guest=play.' + guestResponse.id;
  assert.ok((await (await send(cueInbox)).text()).includes(game + '/comparisons/' + retestId + '?response=' + guestResponse.id + '#team-review'));
  assert.deepEqual(store.comparisons.get(target, retestId), retested);
  assert.deepEqual(store.comparisons.firstPlays.list(target, priorReview), []);
  await screen.getByRole('link', { name: /Review this note/u }).tap();
  const include = screen.locator('[name=firstPlayId]');
  assert.equal(await include.isChecked(), false);
  await include.check();
  await screen.getByLabel('Ask the transition team').fill('How can I tell whether the closing shot or the captions helped me find the light?');
  await click('Draft team review');
  const advice = new URL(screen.url()).pathname;
  const brief = JSON.parse(store.missions.details(target, advice.split('/').at(-1)).tasks[0].input).specialistWork.canvasSource;
  assert.ok(brief.body.includes(guestNote));
  assert.equal(brief.firstPlayId, guestResponse.id);
  assert.ok((await (await send(cueInbox)).text()).includes(`href="${advice}">Open team discussion`));
  assert.match(brief.body, /Earlier verdict · Prefer the marker/u);
  assert.ok(brief.body.includes(retested.observations));
  assert.doesNotMatch(JSON.stringify(brief), /I found the light after skipping|Night service to platform four|Train &lt;|Train <arrives>/u);
  assert.match(brief.recutCheck, /check the captions and the closing shot separately/u);
  if (model) {
    const crew = await run(target, advice);
    const tester = crew.find(task => task.specialist === 'Playability Specialist');
    assert.ok(tester.answer.includes(brief.recutCheck));
    assert.ok(tester.answer.includes(brief.playerCheck));
    assert.match(tester.answer, /With a new player.*[Aa]sk “/u);
    t.diagnostic(tester.answer);
  }
  const discussion = await post(editor(revised), { scopeId, intent: 'team', transition: event.event, requestId: randomUUID(),
    question: 'Help players find the signal after the train passes, including if they skip the scene.' });
  const tasks = store.missions.details(target, discussion.split('/').at(-1)).tasks;
  const context = JSON.parse(tasks[0].input).specialistWork.canvasSource;
  assert.match(context.body, /2 seconds.*timed captions/u);
  assert.equal(context.canvasReference.revisionId, revised);
  assert.ok(!JSON.stringify(context).includes('Private shooting notes'));
  await screen.goto(origin + editor(revised));
  assert.equal(await chosen.inputValue(), replacement);
  assert.equal(await screen.locator('[data-events] track').count(), 1);
  const offline = async (id, text) => {
    await screen.goto(pathToFileURL(join(mediaRoot, 'studio', 'web-builds', get(id).id, 'index.html')).href);
    await screen.locator('#action').tap();
    await screen.waitForFunction(() => document.querySelector('#gb-cinematic video')?.textTracks[0]?.activeCues?.length === 1);
    const caption = await screen.locator('#gb-cinematic video').evaluate(v => v.textTracks[0].activeCues[0].getCueAsHTML().textContent);
    assert.equal(caption, text);
    await screen.locator('#gb-skip').tap();
    await screen.locator('#action').tap();
    assert.equal(await screen.locator('#status').innerText(), 'Signal 2');
  };
  await screen.context().setOffline(true);
  await offline(marked, 'Night service to platform four.');
  await offline(revised, 'Train <arrives> & stops </script>');
  await screen.context().setOffline(false);
  const entry = await readFile(new URL('../src/signal-keeper.html', import.meta.url));
  const portable = await webBuilds.assemble([{ path: 'index.html', content: entry }], candidate =>
    store.addRevision(target, { label: 'Rail yard', destination: 'browser', notes: 'Two junctions' }, null, null, candidate));
  const [check] = await run(target, await post(game + '/workbench/browser-qa', {
    profile: 'phone', revisionId: portable, plan: 'tap #action\nexpect event | shift.start' }));
  assert.equal(check.browser_qa_outcome, 'passed', check.answer);
  const eventReport = check.delivery_id;
  assert.equal((await send(route, { ...fields(first, original), eventReport })).status, 409);
  const arrival = await post(route, { ...fields(first, portable), eventReport });
  assert.equal(new URL(arrival, origin).searchParams.get('eventReport'), eventReport);
  await screen.goto(origin + arrival);
  assert.equal(await screen.inputValue('[name=event0]'), 'shift.start');
  assert.equal(await screen.inputValue('[name=clip0]'), pin);
  const result = await post(arrival, { fingerprint: webBuildFingerprint(get(portable)), clip0: pin, when0: 'custom',
    event0: 'shift.start', label: 'The last train' });
  const gameId = new URL(result, origin).searchParams.get('revision');
  const exported = get(gameId);
  assert.equal(exported.cinematic.kind, 'custom');
  assert.equal(exported.cinematic.cues[0].sha256, first.preview.sha256);
  let comparison;
  if (model) {
    // The team works from this exact export and the written goal. No frames or dialogue are sent.
    const path = await post(editor(gameId), { scopeId, intent: 'team', transition: 'shift.start', requestId: randomUUID(),
      question: 'The first train must reach platform 4. After the film or a skip, remind the player to route to platform 4. The switches are A, B and C.' });
    const completed = await run(target, path);
    assert.equal(completed.length, 5);
    const proposal = JSON.parse(completed.at(-1).lead_proposal);
    const [marker, sound] = proposal.options.map(item => item.returnCue);
    t.diagnostic(completed.map(task => task.specialist + ' · ' + task.answer?.slice(0, 125)).join('\n'));
    const choice = await post(editor(gameId) + '/returns', { fromMission: path.split('/').at(-1), fromTask: completed.at(-1).id,
      id: randomUUID(), name: 'After the train arrives', event: 'shift.start', fingerprint: webBuildFingerprint(exported),
      landmark: marker.label, anchor: marker.anchor, sound: sound.sound, caption: sound.label });
    const variants = store.comparisons.get(target, choice.split('/').at(-1));
    comparison = choice;
    for (const [id, hint] of [[variants.baseline_id, marker], [variants.candidate_id, sound]]) {
      const candidate = get(id);
      assert.equal(candidate.cinematic.cues[0].scene.captions.sha256, first.captions.sha256);
      await screen.goto(pathToFileURL(join(mediaRoot, 'studio', 'web-builds', candidate.id, 'index.html')).href);
      await screen.locator('#action').tap();
      await screen.locator('#gb-mute').tap();
      await screen.locator('#gb-skip').tap();
      assert.equal(await screen.locator('#gb-return-cue').innerText(), hint.label);
      await screen.locator('#A').tap();
      assert.match(await screen.locator('#status').innerText(), /route to platform 3/u);
    }
  } else {
    comparison = await post(editor(gameId) + '/returns', { id: randomUUID(), name: 'Find platform four',
      event: 'shift.start', fingerprint: webBuildFingerprint(exported), landmark: 'Platform 4',
      anchor: 'top-center', sound: 'chime', caption: 'Platform 4' });
  }
  // Choose genuinely different first moves. The next switch changes the route
  // again, so reading the final state would give the wrong observation.
  const comparisonId = comparison.split('/').at(-1);
  await screen.goto(origin + comparison);
  const yard = screen.frameLocator('[data-cue-game] iframe');
  const keep = screen.locator('[data-keep-move]');
  const status = screen.locator('[data-cue-status]');
  const attempt = async (field, start, note) => {
    await yard.locator('#action').tap();
    await yard.locator('#gb-mute').tap();
    await screen.keyboard.press('a');
    if (field.endsWith('Skip')) await yard.locator('#gb-skip').tap();
    await yard.getByRole('button', { name: 'Send train' }).waitFor();
    assert.ok(await yard.locator('#action').evaluate(button => button.getBoundingClientRect().bottom <= innerHeight));
    assert.equal(await keep.isVisible(), false);
    await yard.locator('#' + start).tap();
    await keep.waitFor();
    await yard.locator('#C').tap();
    const text = await status.innerText();
    assert.ok(text.includes(start === 'A' ? 'Switch A down → Route to platform 3' : 'Switch C down → Route to platform 1'), text);
    assert.match(text, / s · Muted/u);
    await keep.tap();
    await screen.locator('[name=' + field + ']').fill(note);
    await fit();
  };
  await attempt('markerSkip', 'C', 'I set C first. The upper line stayed lit.');
  await screen.locator('[data-restart-cue]').tap();
  await attempt('markerFull', 'A', 'I chose the lower line first.');
  await screen.locator('[data-variant="1"]').tap();
  await attempt('soundSkip', 'A', 'I saw the caption and set A.');
  await screen.locator('[data-restart-cue]').tap();
  await attempt('soundFull', 'A', 'I set A again on mute.');
  assert.match(await screen.locator('[data-move-check]').innerText(), /Marker .*different first moves/u);
  assert.equal(store.comparisons.get(target, comparisonId).observations, null);
  await screen.selectOption('[name=verdict]', 'inconclusive');
  await screen.getByText('Record verdict').tap();
  await screen.getByText('Draft team review').waitFor();
  await screen.reload();
  const recorded = store.comparisons.get(target, comparisonId);
  assert.equal(recorded.verdict, 'inconclusive');
  assert.equal(recorded.observations.match(/Game reported · Switch/g)?.length, 4);
  assert.equal(await keep.isVisible(), false);
  const recheck = await post(comparison + '/return-team', { requestId: randomUUID(), scopeId,
    question: 'Which first move changed? Teach me how to guide a player to the lower line after Skip.' });
  const review = store.missions.details(target, recheck.split('/').at(-1));
  assert.equal(review.state, 'draft');
  const sourceNote = JSON.parse(review.tasks[0].input).specialistWork.canvasSource;
  assert.equal(sourceNote.canvasReference.revisionId, gameId);
  assert.ok(sourceNote.body.includes(recorded.observations));
  assert.ok(!sourceNote.body.includes('Night service'));
  if (model) {
    const replies = await run(target, recheck);
    const tester = replies.find(task => task.specialist === 'Playability Specialist');
    assert.match(tester.answer, /Marker .*different first moves/u);
    const nextCues = JSON.parse(replies.at(-1).lead_proposal).options.map(option => option.returnCue);
    assert.deepEqual(nextCues.map(cue => cue.label), [sourceNote.returnLabels.landmark, sourceNote.returnLabels.caption]);
    assert.ok(replies[1].answer.includes(nextCues[0].label) && replies[2].answer.includes(nextCues[1].label));
    t.diagnostic(replies.map(task => task.specialist + ' · ' + task.answer?.slice(0, 225)).join('\n'));
  }
  await screen.context().setOffline(true);
  await screen.emulateMedia({ reducedMotion: 'reduce' });
  await screen.goto(pathToFileURL(join(mediaRoot, 'studio', 'web-builds', exported.id, 'index.html')).href);
  const startShift = async skip => {
    await screen.locator('#action').tap();
    await screen.waitForFunction(() => document.querySelector('#gb-cinematic video')?.textTracks[0]?.activeCues?.length === 1);
    await screen.keyboard.press('a');
    if (skip) await screen.locator('#gb-skip').tap();
    await screen.getByRole('button', { name: 'Send train' }).waitFor();
    assert.match(await screen.locator('#status').innerText(), /route to platform 1/u);
    await fit();
  };
  await startShift(false);
  const dispatch = async keys => {
    for (const key of keys) await screen.locator('#' + key).tap();
    await screen.locator('#action').tap();
    await screen.waitForFunction(() => !document.querySelector('#action').disabled);
  };
  await dispatch('');
  assert.match(await screen.locator('#status').innerText(), /try again/u);
  await dispatch('AC');
  await dispatch('AB');
  await dispatch('AC');
  assert.equal(await screen.locator('#task').innerText(), 'All three trains are home.');
  assert.equal(await screen.locator('#status').innerText(), 'Reroutes this shift · 1');
  await startShift(true);
  assert.deepEqual(errors, []);
  recovery.verify = async (restored, builds) => {
    assert.deepEqual(restored.comparisons.get(target, comparisonId), recorded);
    assert.deepEqual(restored.comparisons.get(target, retestId), retested);
    assert.deepEqual(restored.comparisons.firstPlays.list(target, retestId), [guestResponse]);
    const earlier = restored.comparisons.cuePair(target, retestId).recut;
    assert.equal(earlier.id, pair.split('/').at(-1));
    assert.equal(restored.comparisons.get(target, earlier.id).verdict, 'baseline');
    for (const revision of [marked, retested.baseline_id, retested.candidate_id]) {
      await builds.verify(restored.revisionWebBuild(target, revision).build);
    }
    const reopened = restored.revisionWebBuild(target, revised).build;
    assert.deepEqual(reopened, build);
    assert.equal(restored.content.gameScene(target, replacement).captions.sha256, second.captions.sha256);
    assert.equal(restored.content.cutRender(source, cutId, first.id).preview.sha256, first.preview.sha256);
    for (const file of reopened.files) {
      const bytes = [];
      for await (const chunk of builds.archiveChunks(reopened, file)) bytes.push(chunk);
      if (file.path.endsWith('.js') || file.path === 'index.html') {
        const script = Buffer.concat(bytes).toString();
        for (const secret of [source, target, pin, replacement, first.id, second.id, 'Private shooting notes', 'Private reel']) {
          assert.ok(!script.includes(secret));
        }
      }
    }
  };
});

test('production permissions preserve approval mode, reject stale and custom setups and never start work', async t => {
  const fixture = { provider: 'ollama', model: 'scope-test', async installedDigest() { return 'a'.repeat(64); } };
  const { store, post, send, mediaRoot, screen } = await crewStudio(t, { fixture, packets: [] });
  const requestId = randomUUID();
  const canvas = await post('/studio/idea', { requestId, action: 'save', brief: 'Turn the ferry.',
    title: 'Night', creator: 'Studio', description: 'A crossing.' });
  const project = canvas.split('/')[3];
  const route = '/studio/projects/' + project + '/prototype/' + requestId;
  const initial = { workspace: await realpath(mediaRoot), actions: ['plan'], mode: 'yolo',
    agentIds: [specialistConsultant.id, studioLead.id] };
  const scopeId = store.missions.saveScope(project, initial);
  assert.match(await (await send(route)).text(), /Keep Scoped YOLO/u);
  const fields = { scopeId, allow: 'game', mode: 'yolo' };
  assert.equal((await send(route, fields)).status, 409);
  assert.equal((await send(route, { ...fields, automatic: 'yes', allow: 'film' })).status, 409);
  assert.equal(store.missions.scope(project).id, scopeId);
  const custom = store.missions.saveScope(project, { ...initial, agentIds: [...initial.agentIds, ffmpegSpecialist.id] });
  const approved = { ...fields, automatic: 'yes' };
  assert.equal((await send(route, approved)).status, 409);
  assert.equal((await send(route, { ...approved, scopeId: custom })).status, 409);
  assert.equal(store.missions.scope(project).id, custom);
  const renewed = store.missions.saveScope(project, initial);
  assert.notEqual(renewed, scopeId);
  assert.equal((await send(route, approved)).status, 409);
  if (!screen) assert.equal((await send(route, { ...approved, scopeId: renewed, phone: 'yes' })).status, 409);
  assert.equal(await post(route, { ...approved, scopeId: renewed }), route);
  const scoped = store.missions.scope(project);
  assert.equal(scoped.mode, 'yolo');
  assert.deepEqual(scoped.actions, ['build', 'plan']);
  assert.deepEqual(scoped.agents, [...initial.agentIds, modelTrialSpecialist.id].sort());
  assert.equal(store.missions.list(project).length, 0);
  if (renderEnabled) {
    const film = store.createProject({ title: 'Without a model', creator: 'Studio', description: 'An edit.', media: 'film' });
    const start = await post('/studio/projects/' + film + '/content/storyboards', { requestId: randomUUID(),
      title: 'Two stops', intent: 'Watch the doors.', format: 'landscape' });
    for (const [i, shot] of Object.values(twoShots).entries()) {
      await post(start + '/shots', { ...shot, expected: String(i + 1) });
    }
    const [board] = store.storyboards.list(film);
    const rough = await pinTwoShots({ post, project: film, path: start, board, mediaRoot });
    assert.equal(store.missions.scope(film), undefined);
    const setup = rough + '/render?access=1';
    assert.equal((await send(setup, { allow: 'film', scopeId: '', mode: 'yolo', automatic: 'yes' })).status, 409);
    assert.equal(await post(setup, { allow: 'film', scopeId: '', mode: 'mission' }), rough + '#render-copy');
    const permission = store.missions.scope(film);
    assert.equal(permission.mode, 'mission');
    assert.deepEqual(permission.actions, ['render']);
    assert.deepEqual(permission.agents, [ffmpegSpecialist.id]);
    assert.equal(store.missions.list(film).length, 0);
  }
});

for (const direction of ['game', 'film']) {
  test(`one idea reopens its chosen ${direction} plan, private work and exact screening after relocation`, async t => {
    const game = direction === 'game';
    const packets = [], recovery = {};
    const fixture = guideFixture(direction, game, true, packets);
    const model = process.env.GAMEBRAIN_TEST_PRODUCTION_OPENBOT;
    const transport = process.env.GAMEBRAIN_TEST_REVIEW_TRANSPORT === '1';
    const { store, post, send, worker, runner, mediaRoot, origin, screen } =
      await crewStudio(t, { model, delegate: true, fixture, packets, recovery, transport });
    let briefId = randomUUID();
    const brief = game ? 'Turn a ferry to face the pier.' : 'An elevator stops. A bell rings.';
    if (screen) {
      await screen.goto(origin + '/studio');
      briefId = await screen.locator('.idea-start [name=requestId]').inputValue();
      await screen.locator('#idea-brief').fill(brief);
      await screen.getByRole('button', { name: 'Explore this idea' }).tap();
      await screen.waitForURL('**/projects/*/idea');
      await screen.locator('input[value=' + direction + ']').check();
      await screen.getByLabel('Project title').fill('Night shift');
      await screen.getByText(/Credit and listing text/u).tap();
      await screen.getByLabel('Creator name').fill('Crew');
      await screen.locator('textarea[name=description]').fill('Test.');
      await screen.getByRole('button', { name: 'Set project direction' }).tap();
      await screen.locator('[data-invite] > summary').tap();
      await screen.getByRole('button', { name: 'Allow planning and draft discussion' }).tap();
      await screen.locator('[data-approval]').waitFor();
    }
    const room = await post('/studio/idea/explore', { requestId: briefId, brief });
    const project = room.split('/')[3];
    const base = room.slice(0, -5);
    await post(room, { intent: 'choose', briefId, direction, title: 'Night shift', creator: 'Crew', description: 'Test.' });
    await post(room, { intent: 'team', requestId: store.studioIdea(project).plan_id, scopeId: '', mode: 'mission' });
    const discussion = store.studioIdea(project).plan_mission;
    const initial = store.missions.scope(project);
    const canvas = async () => (await (await send(base + '/canvas/feed')).json()).firstSteps;
    const teamLink = base + '?team=' + direction + '#project-team';
    const pending = await canvas();
    assert.ok(pending.includes(base + '/missions/' + discussion) && pending.includes(teamLink), pending);
    assert.match(pending, /Review for approval/u);
    const projectPage = async () => (await (await send(base)).text()).split('id="project-team"')[1].split('</section>')[0];
    assert.match(await projectPage(), /Waiting for your approval/u);
    const scopeId = initial.id;
    const simple = base + '/prototype/' + briefId;
    let production;
    const approve = async (id, inRoom = false) => {
      const mission = () => store.missions.details(project, id);
      assert.equal(mission().state, 'draft');
      const gate = { intent: 'approve', missionId: id, reviewed: mission().reviewKey };
      if (inRoom && screen) {
        const node = screen.locator('[' + (id === discussion ? 'data-meeting' : 'data-plan') + '="' + id + '"]');
        assert.equal(await node.locator('[name=reviewed]').inputValue(), gate.reviewed);
        if (id === discussion) {
          assert.deepEqual(await node.locator('.idea-assignments strong').allTextContents(), mission().tasks.map(t => t.specialist));
          await node.getByText('Question and full assignments').tap();
          for (const task of mission().tasks) assert.ok((await node.innerText()).includes(task.instructions));
        }
        await node.getByRole('button', { name: id === discussion ? 'Approve discussion' : 'Approve plan' }).tap();
        await node.locator('[data-refresh]').waitFor();
        assert.equal(mission().state, 'ready');
        await node.getByRole('button', { name: 'Pause team' }).tap();
        await node.getByText('Team paused.').waitFor();
        assert.equal(mission().state, 'paused');
        assert.equal(await worker.tick(), false);
        await node.getByRole('button', { name: 'Resume team' }).tap();
        await node.locator('[data-refresh]').waitFor();
        assert.equal(mission().state, 'ready');
      } else if (inRoom) {
        assert.equal(await post(room, gate), room + (id === discussion ? '#idea-discussion' : '#plan-' + id));
      } else {
        assert.equal((await send(room, gate)).status, 404);
        const path = base + '/missions/' + id;
        if (path === production && screen) {
          await screen.goto(origin + path);
          const panel = screen.locator('[data-production]');
          assert.equal(await panel.locator('video, form, a[href*="canvas?revision="]').count(), 0);
          await panel.getByRole('link', { name: 'Review permissions' }).tap();
          await screen.getByRole('button', { name: 'Approve mission and queue work' }).tap();
          await screen.locator('[data-production][data-live]').waitFor();
          assert.equal(mission().state, 'ready');
        } else await post(path + '/authorize', { mode: 'mission', reviewed: gate.reviewed });
        if (path === production) {
          const progress = await (await send(path + '?productionProgress=1')).json();
          assert.equal(progress.live, true);
          assert.doesNotMatch(JSON.stringify(progress), /workspace|reviewKey|planDigest|sha256|filmRenderId/iu);
        }
      }
      if (game && id === discussion) {
        assert.match(await (await send(simple)).text(), /could interrupt work/u);
        assert.equal((await send(simple, { allow: 'game', scopeId, mode: 'mission' })).status, 409);
      }
      const length = mission().tasks.length;
      for (let i = 0; i < length * 2; i++) { await worker.tick(); await runner.stop(); }
      assert.ok(mission().complete, JSON.stringify(mission().tasks.map(task => [task.run_state, task.last_error])));
      if (model && mission().tasks[0].action === 'plan') {
        for (const task of mission().tasks) assert.equal(task.model_provider, 'OpenBot transport / Ollama');
      }
      return mission().tasks.at(-1);
    };
    const lead = await approve(discussion, true);
    const recommendation = JSON.parse(lead.lead_proposal);
    assert.match(await canvas(), /Main Studio Agent recommends[\s\S]*Compare options/u);
    assert.doesNotMatch(await canvas(), /<form|<textarea/u);
    assert.ok((await projectPage()).includes('Main Studio Agent recommends'));
    const projectTab = screen && await screen.context().newPage();
    if (screen) {
      projectTab.setDefaultTimeout(7000);
      const report = screen.locator('[data-meeting]');
      await report.locator('h3').waitFor();
      assert.equal(await report.locator('h3').innerText(), recommendation.options[recommendation.recommendation - 1].title);
      assert.equal(await report.locator('[data-history]').evaluate(el => el.open), true);
      const offer = report.locator('form').filter({ has: screen.locator('[name=option][value="1"]') });
      if (recommendation.recommendation === 1) await report.getByText(/Alternative ·/u).tap();
      assert.ok(await offer.locator('button').isVisible());
      await projectTab.goto(origin + base);
      await projectTab.getByRole('link', { name: 'Review team options' }).tap();
      const panel = projectTab.locator('#project-team');
      assert.equal(await panel.locator('h4').innerText(), recommendation.options[recommendation.recommendation - 1].title);
      assert.equal(await projectTab.evaluate(() => document.documentElement.scrollWidth), 375);
      if (recommendation.recommendation === 1) await panel.getByText(/Alternative ·/u).tap();
      await offer.locator('button').tap();
      await screen.locator('[data-plan] [data-approval]').waitFor();
      await panel.locator('form').filter({ has: projectTab.locator('[name=option][value="1"]') }).locator('button').tap();
      await projectTab.waitForURL('**/missions/*');
      assert.equal(await projectTab.getByText('Return to the team discussion').getAttribute('href'), base + '?team=' + direction + '#project-team');
    }
    const proposal = base + '/missions/' + discussion + '/tasks/' + lead.id + '/proposal';
    const chosen = await post(proposal, { option: '1' });
    if (screen) {
      assert.equal(projectTab.url(), origin + chosen);
      await projectTab.close();
    }
    const id = chosen.split('/').at(-1);
    assert.equal(await post(proposal, { option: '1', fromIdea: direction }), room + '#plan-' + id);
    assert.equal((await send(proposal, { option: '0', fromIdea: 'interactive' })).status, 409);
    if (screen) assert.equal(screen.url(), origin + room + '#plan-' + id);
    assert.deepEqual(store.ideaPlans(project).map(plan => plan.id), [id]);
    assert.ok((await canvas()).includes(chosen));
    assert.match(await canvas(), /Review planning draft/u);
    assert.match(await (await send(room)).text(), /Review planning draft/u);
    assert.match(await projectPage(), /Review planning draft/u);
    assert.match(await (await send(chosen)).text(), /Back to your idea/u);
    if (game) {
      assert.equal((await send(simple, { allow: 'game', scopeId, mode: 'mission' })).status, 409);
      assert.equal(store.missions.scope(project).id, scopeId);
    }
    const reply = await approve(id, true);
    const start = (game ? simple : base + '/content/storyboards') + '?fromPlan=' + id;
    const handoff = store.missions.productionHandoff(project, id, direction);
    assert.equal((await send(room, { intent: 'pause', missionId: id,
      reviewed: store.missions.details(project, id).reviewKey })).status, 409);
    const report = await (await send(room + '?progress=' + id)).json();
    assert.ok(!report.live && report.html.includes(start));
    if (screen) {
      const plan = screen.locator('[data-plan]');
      await plan.locator('.idea-handoff').waitFor();
      assert.equal(await plan.locator('.idea-handoff').textContent(), reply.answer);
      assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth), 375);
      const target = start + (game ? '' : '#new-sequence');
      await plan.locator('a.action').tap();
      await screen.waitForURL(origin + target);
      assert.equal(await screen.locator('input[name="planDigest"]').first().inputValue(), handoff.digest);
    }
    const chosenWork = await canvas();
    assert.ok(chosenWork.includes(start) && chosenWork.includes(teamLink), chosenWork);
    assert.equal((await send(start)).status, 200);
    if (screen) {
      await screen.goto(origin + base + '/canvas');
      const crew = screen.locator('[data-crew="' + direction + '"]');
      assert.equal(await crew.locator('h2').innerText(), recommendation.options[1].title);
      assert.ok(await crew.getByText(recommendation.options[1].goal, { exact: true }).isVisible());
      const target = crew.locator('a.action');
      const destination = start + (game ? '' : '#new-sequence');
      assert.equal(await target.getAttribute('href'), destination);
      const [next] = await Promise.all([screen.waitForEvent('popup'), target.tap()]);
      await next.waitForLoadState();
      assert.equal(next.url(), origin + destination);
      assert.equal(await next.locator('input[name="planDigest"]').first().inputValue(), handoff.digest);
      await next.close();
    }
    store.postBrief(project, { id: randomUUID(), brief: 'A later unrelated project note.' });
    const fresh = await canvas();
    assert.ok(fresh.includes('A later unrelated project note.') && !fresh.includes(teamLink) && !fresh.includes(id), fresh);
    const plan = store.missions.productionHandoff(project, id, direction);
    assert.equal(plan.digest, handoff.digest);
    if (model) t.diagnostic(plan.specialist + ' · ' + plan.title);
    assert.ok((await (await send(room)).text()).includes(start));
    assert.ok((await projectPage()).includes(start));
    const requestId = randomUUID();
    let revision;
    if (game) {
      await post(start, { allow: 'game', scopeId, mode: 'mission', planDigest: plan.digest });
      const build = await post(start, { requestId, planDigest: plan.digest, scopeId: store.missions.scope(project).id,
        action: 'mission', crew: 'solo', model: 'studio', style: 'custom',
        move: plan.handoff.move, response: plan.handoff.response, manualCheck: plan.handoff.check });
      assert.ok((await (await send(room)).text()).includes(build));
      production = build;
      await approve(build.split('/').at(-1));
      revision = store.latestRevision(project).id;
      if (screen) {
        const link = screen.locator('[data-production]').getByRole('link', { name: 'Play on Canvas' });
        await link.waitFor();
        assert.equal(await link.getAttribute('href'), base + '/canvas?revision=' + revision);
        assert.ok(await link.evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
      }
    } else {
      const fields = { requestId, planDigest: plan.digest, sourceBriefId: briefId, title: plan.title, intent: plan.goal, format: 'landscape' };
      for (const [i, shot] of plan.handoff.shots.entries()) {
        for (const name of ['title', 'picture', 'notes']) fields[name + i] = shot[name];
      }
      const path = await post(start, fields);
      const [board] = store.storyboards.list(project);
      assert.ok((await (await send(room)).text()).includes(path));
      if (renderEnabled) {
        const rough = await pinTwoShots({ post, project, path, mediaRoot, board });
        const step = await (await send(room)).text();
        assert.ok(step.includes(rough));
        assert.match(step, /Open cut from storyboard v3/u);
        assert.match(step, /Edit storyboard v4/u);
        await post(rough + '/render?access=1', { allow: 'film', scopeId, mode: 'mission' });
        const render = await post(rough + '/render', {});
        production = render;
        await approve(render.split('/').at(-1));
        const [video] = store.content.renders(project, rough.split('/').at(-1));
        assert.ok((await (await send(room)).text()).includes('/renders/' + video.id + '/preview'));
        const screening = render + '/screening';
        const save = { label: 'Screening', renderId: video.id, sha256: video.preview.sha256 };
        assert.equal((await send(screening, { ...save, renderId: 'f'.repeat(64) })).status, 409);
        assert.equal((await send(screening, { ...save, sha256: 'f'.repeat(64) })).status, 409);
        assert.equal((await send(chosen + '/screening', save)).status, 409);
        assert.equal((await send(screening, { ...save, publish: 'yes' })).status, 400);
        assert.equal(store.projectDetails(project).revisions.length, 0);
        if (screen) {
          const panel = screen.locator('[data-production]');
          const player = panel.locator('video');
          await player.waitFor();
          assert.equal(await player.getAttribute('src'), base + '/content/renders/' + video.id + '/preview');
          await panel.getByText('Check the shot and sound cues').tap();
          assert.ok((await panel.innerText()).includes(board.shots[1].notes));
          assert.doesNotMatch(await panel.innerText(), /Replace the bell|New ending/u);
          await player.evaluate(v => {
            v.muted = true;
            v.addEventListener('seeking', () => { v.dataset.from = String(v.currentTime); }, { once: true });
          });
          await panel.getByRole('button', { name: 'Replay into shot 2' }).tap();
          await screen.waitForFunction(() => {
            const v = document.querySelector('[data-production] video');
            return v.currentTime >= 0.65 && !v.paused;
          });
          assert.equal(await player.getAttribute('data-from'), '0.5');
          await player.evaluate(v => v.pause());
          await panel.getByLabel('Revision name').fill(save.label);
          await panel.getByRole('button', { name: 'Save private screening' }).tap();
          await screen.waitForURL('**/canvas?revision=*');
        }
        const destination = await post(screening, save);
        revision = store.latestRevision(project).id;
        assert.equal(destination, base + '/canvas?revision=' + revision);
        if (screen) assert.equal(screen.url(), origin + destination);
        assert.equal(store.projectDetails(project).revisions.length, 1);
        assert.equal(store.content.render(project, video.id).revision_id, revision);
        assert.equal(store.projects()[0].release_id, null);
      }
    }
    let reviewKey, reviewId, tried, resultId, directed, retested;
    if (revision) {
      const target = base + '/canvas?revision=' + revision;
      const source = game ? 'web' : 'preview';
      store.addRevision(project, { label: 'Something newer', notes: 'Private.', destination: 'watch', url: 'https://example.com/other' });
      const newer = store.latestRevision(project).id;
      const ready = await (await send(production + '?productionProgress=1')).json();
      assert.ok(!ready.live && ready.html.includes(target) && !ready.html.includes(newer));
      assert.doesNotMatch(ready.html, /Refresh progress|Save private screening/u);
      if (screen) {
        if (!game) await screen.goto(origin + production);
        const panel = screen.locator('[data-production]');
        await panel.getByRole('link', { name: game ? 'Play on Canvas' : 'Watch on Canvas' }).tap();
        await screen.waitForURL(origin + target);
      }
      const crew = store.missions.revisionCrew.resolve(project, revision, source);
      assert.equal(crew.planId, id);
      assert.equal(crew.original, true);
      assert.equal(crew.goal, plan.goal);
      assert.deepEqual(crew.members, store.missions.details(project, discussion).tasks.slice(0, -1).map(item => item.specialist));
      if (!game) assert.equal(crew.version, 3);
      reviewKey = crew.key;
      const review = { crewKey: crew.key, revisionId: revision, source, scopeId: store.missions.scope(project).id,
        requestId: randomUUID(), question: game ? 'I pressed once. How can I test the landing signal?' :
          'I noticed the bell before the doors. How do I test the timing?', ...(!game && { positionMs: '1250' }) };
      for (const altered of [{ revisionId: newer, source: 'revision' }, { source: 'revision' }, { scopeId: randomUUID() },
        { 'role-editor': 'yes' }, { manifest: 'unrelated' }, { positionMs: '9999999' }]) {
        assert.equal((await send(base + '/canvas', { ...review, ...altered })).status, 409, JSON.stringify(altered));
      }
      const saved = store.missions.list(project).length;
      assert.ok((await (await send(room)).text()).includes(target));
      assert.ok((await projectPage()).includes(target));
      if (screen) {
        await screen.goto(origin + base + '#project-team');
        assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        await screen.locator('#project-team').getByRole('link', { name: game ? 'Play this build' : 'Watch this revision' }).tap();
        await screen.waitForURL(origin + target);
        if (game) {
          const frame = screen.frameLocator('iframe.web-player');
          await frame.locator('#action').tap();
          assert.equal(await frame.locator('#moves').innerText(), '1');
        } else {
          await screen.locator('video').first().evaluate(player => { player.muted = true; return player.play(); });
          await screen.waitForFunction(() => document.querySelector('video').currentTime > 1);
          await screen.locator('video').first().evaluate(v => { v.pause(); v.currentTime = 1.25; });
        }
        const panel = screen.locator('[data-crew-review]');
        await panel.locator('summary').tap();
        const form = panel.locator('form');
        await screen.locator('#lc-text').fill('Keep this separate in chat.');
        if (!game) await form.locator('[data-crew-time]').tap();
        await form.locator('textarea').fill(review.question);
        review.requestId = await form.locator('[name=requestId]').inputValue();
        await form.locator('button[type=submit]').tap();
        await form.getByText(/Approve the draft/u).waitFor();
        assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth), 375);
      }
      const path = await post(base + '/canvas', review);
      assert.equal(await post(base + '/canvas', review), path);
      assert.equal((await send(base + '/canvas', { ...review, question: 'Different question.' })).status, 409);
      assert.equal(store.missions.list(project).length, saved + 1);
      reviewId = path.split('/').at(-1);
      const queued = store.missions.details(project, reviewId);
      assert.equal(queued.state, 'draft');
      assert.deepEqual(queued.tasks.map(task => task.specialist), [...crew.members, studioLead.name]);
      const prior = packets.length;
      const planner = await approve(reviewId);
      assert.ok(planner.lead_proposal);
      if (transport) assert.equal(planner.model_provider, 'OpenBot transport / Ollama');
      const packet = packets[prior];
      assert.equal(packet.canvasReference.revisionId, revision);
      assert.equal(packet.canvasReference.view.ms, game ? null : 1250);
      assert.ok(packet.sourcePost.text.includes(plan.goal) && !packet.sourcePost.text.includes('Something newer'));
      assert.ok(!JSON.stringify(packets.slice(prior)).includes('Keep this separate in chat.'));
      assert.equal(store.missions.revisionCrew.latest(project, newer, crew.key), undefined);
      const alternative = String(2 - JSON.parse(planner.lead_proposal).recommendation);
      const proposalPath = path + '/tasks/' + planner.id + '/proposal';
      if (screen) {
        const update = screen.locator('[data-crew-update]');
        await update.getByText(/Compare both tests/u).waitFor({ timeout: 12000 });
        await update.locator('summary').tap();
        await update.locator('details [data-prepare-test] button').tap();
        await update.locator('details [data-try-option]').waitFor({ timeout: 12000 });
      }
      const draft = await post(proposalPath, { option: alternative });
      assert.equal(await post(proposalPath, { option: alternative }), draft);
      const next = store.missions.details(project, draft.split('/').at(-1));
      assert.equal(next.state, 'draft');
      assert.ok(next.tasks.every(task => task.action === 'plan'));
      assert.equal(next.canvasReplyPlan.source.canvasReference.revisionId, revision);
      assert.equal(next.canvasReplyPlan.source.canvasReference.view.ms, game ? null : 1250);
      assert.equal(next.canvasReplyPlan.source.revisionReview.key, reviewKey);
      assert.equal(store.latestRevision(project).id, newer);
      if (screen) {
        const update = screen.locator('[data-crew-update]');
        await update.getByText(/Compare both tests/u).waitFor({ timeout: 12000 });
        assert.equal(await screen.locator('[data-crew-form] [role=status]').innerText(), '');
        assert.equal(await update.getByText(/Compare both tests/u).getAttribute('href'), path);
        assert.ok(await update.locator('details p').first().isVisible());
        assert.equal(await screen.locator('#lc-text').inputValue(), 'Keep this separate in chat.');
        if (game) assert.equal(await screen.frameLocator('iframe.web-player').locator('#moves').innerText(), '1');
        else assert.equal(await screen.locator('video').first().evaluate(v => v.currentTime), 1.25);
      }
      tried = next.id;
      const testPath = base + '/canvas?try=' + tried;
      assert.ok((await (await send(draft)).text()).includes(testPath));
      const chosen = store.missions.crewTests.open(project, tried);
      const observed = game ? 'With the text covered I could still point to the lit pier.' :
        'With the picture hidden I expected the doors to move on the bell.';
      const fields = { intent: 'save', testKey: chosen.key, requestId: randomUUID(), observed, verdict: 'met' };
      const before = store.missions.list(project).length;
      const second = { ...fields, verdict: 'unclear', observed: 'Keep this second try private.', requestId: randomUUID() };
      let tab;
      if (screen) {
        const opened = screen.waitForEvent('popup');
        await screen.locator('[data-crew-update] details [data-try-option]').tap();
        tab = await opened;
        tab.setDefaultTimeout(8500);
        await tab.waitForURL(origin + testPath);
        assert.equal(await tab.locator('.lc').getAttribute('data-revision'), revision);
        assert.equal(await tab.locator('.lc-test h2').innerText(), chosen.title);
        assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth), 375);
        await tab.locator('#lc-text').fill('A separate idea in chat.');
        const save = tab.locator('[data-save-test]');
        await save.locator('textarea').fill(observed);
        await save.locator('select').selectOption('met');
        fields.requestId = await save.locator('[name=requestId]').inputValue();
        if (game) {
          await tab.frameLocator('iframe').locator('#action').tap();
        } else {
          const video = tab.locator('video').first();
          await tab.waitForFunction(() => document.querySelector('video').currentTime === 1.25);
          await tab.getByText('Picture only', { exact: true }).tap();
          await tab.waitForFunction(() => { const v = document.querySelector('video'); return v.muted && !v.paused; });
          await video.evaluate(v => v.pause());
          await tab.waitForFunction(() => !document.querySelector('video').muted);
          await tab.getByText('Sound only', { exact: true }).tap();
          await tab.locator('[data-restore-picture]').waitFor();
          assert.equal(await video.evaluate(v => v.muted), false);
          await tab.locator('[data-restore-picture]').tap();
          assert.equal(await tab.locator('[data-restore-picture]').isVisible(), false);
          await video.evaluate(v => { v.pause(); v.currentTime = 1.25; });
        }
        await save.getByText('Save privately').tap();
        await tab.getByText(/Saved privately/u).waitFor();
        assert.equal(await tab.locator('[data-test-reports] .prose').innerText(), observed);
        assert.equal(await tab.locator('#lc-text').inputValue(), 'A separate idea in chat.');
        assert.equal(await screen.locator('#lc-text').inputValue(), 'Keep this separate in chat.');
      }
      const savedPath = await post(testPath, fields);
      resultId = fields.requestId;
      if (tab) assert.equal(tab.url(), origin + savedPath);
      await post(testPath, second);
      assert.equal(store.missions.list(project).length, before);
      assert.equal(store.missions.crewTests.history(chosen).report.observed, second.observed);
      assert.equal(store.missions.crewTests.history(chosen, resultId).report.observed, observed);
      assert.ok(!(await (await send(savedPath)).text()).includes(second.observed));
      const request = { intent: 'discuss', resultId, scopeId: review.scopeId, testKey: chosen.key };
      if (tab) {
        await tab.locator('[data-share-test] [type=submit]').tap();
        await tab.locator('[data-crew-update]').getByText('Review draft', { exact: false }).waitFor();
        await tab.locator('[data-save-test] textarea').fill('Keep my next try in progress.');
      }
      const follow = await post(testPath, request);
      assert.equal(await post(testPath, request), follow);
      const followId = follow.split('/').at(-1);
      assert.equal(store.missions.list(project).length, before + 1);
      assert.ok((await (await send(follow)).text()).includes('result=' + resultId));
      const index = packets.length;
      await approve(followId);
      assert.equal(packets[index].canvasReference.revisionId, revision);
      assert.equal(packets[index].canvasReference.view.ms, game ? null : 1250);
      assert.ok(packets[index].sourcePost.text.includes(chosen.task.instructions));
      assert.ok(JSON.stringify(packets[index]).includes(observed));
      assert.doesNotMatch(JSON.stringify(packets.slice(index)), /Keep this second try|A separate idea in chat|Keep my next try/u);
      assert.equal(store.missions.revisionCrew.latest(project, revision, reviewKey, resultId).id, followId);
      assert.equal(store.missions.revisionCrew.latest(project, revision, reviewKey, second.requestId), undefined);
      assert.ok((await (await send(target)).text()).includes(savedPath.replace('&', '&amp;')));
      assert.equal(store.latestRevision(project).id, newer);
      if (tab) {
        await tab.locator('[data-crew-update]').getByText(/Compare both tests/u).waitFor({ timeout: 12000 });
        assert.equal(await tab.locator('[data-save-test] textarea').inputValue(), 'Keep my next try in progress.');
        assert.equal(await tab.locator('#lc-text').inputValue(), 'A separate idea in chat.');
        if (game) assert.equal(await tab.frameLocator('iframe').locator('#moves').innerText(), '1');
        else assert.equal(await tab.locator('video').first().evaluate(v => v.currentTime), 1.25);
      }
      reviewId = followId;
      const edit = { intent: 'change', requestId: randomUUID(), testKey: chosen.key, resultId,
        brief: game ? 'Change the button to “Turn to pier”. Keep the same move.' :
          'Take a quarter second off the opening shot. Keep the second shot intact.' };
      if (tab) {
        await tab.getByText('Direct a revision', { exact: true }).tap();
        const form = tab.locator('[data-crew-change]');
        assert.equal(await form.locator('textarea').inputValue(), '');
        await form.locator('textarea').fill(edit.brief);
        edit.requestId = await form.locator('[name=requestId]').inputValue();
        await tab.locator('[data-save-test] select').selectOption('unclear');
        await tab.getByText('Save privately', { exact: true }).tap();
        await tab.getByText(/Save or clear your direction/u).waitFor();
        await form.getByText('Save direction on Canvas').tap();
        await tab.locator('[data-crew-directions] [data-saved-note]').waitFor();
        assert.equal(await tab.locator('[data-save-test] textarea').inputValue(), 'Keep my next try in progress.');
        assert.equal(await tab.locator('#lc-text').inputValue(), 'A separate idea in chat.');
        if (game) assert.equal(await tab.frameLocator('iframe').locator('#moves').innerText(), '1');
        else assert.equal(await tab.locator('video').first().evaluate(v => v.currentTime), 1.25);
        assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth), 375);
      }
      const noteId = edit.requestId;
      assert.equal(await post(testPath, edit), savedPath + '#saved-directions');
      assert.equal((await send(testPath, { ...edit, resultId: second.requestId })).status, 409);
      assert.deepEqual(store.reviewDirections(project, tried, -1, second.requestId), []);
      const work = () => store.reviewDirections(project, tried, -1, resultId)[0];
      assert.equal(work().revisionId, revision);
      assert.equal(work().ms, game ? null : 1250);
      assert.equal(work().direction, edit.brief);
      assert.doesNotMatch(JSON.stringify(store.releaseExperiment(project, noteId)), /Keep this second try|I expected|I could still/u);
      const route = base + (game ? '/prototype/' : '/content?note=') + noteId;
      const page = await (await send(route)).text();
      assert.ok(page.includes(savedPath.replace('&', '&amp;')));
      assert.equal(store.latestRevision(project).id, newer);
      if (!model) {
        if (game) {
          const input = store.revisionWebBuild(project, revision).build;
          const mission = await post(route, { action: 'mission', requestId: randomUUID(), scopeId: review.scopeId,
            style: 'custom', target: 'code', crew: 'solo', model: 'studio', sourceId: revision, sourceSha256: input.files[0].sha256,
            moveDigest: store.missions.reviewMove(project, revision, input, 'custom').digest,
            move: 'Tap Turn to pier.', response: plan.handoff.response, manualCheck: plan.handoff.check });
          assert.equal(work().work.id, mission.split('/').at(-1));
          await approve(work().work.id);
          assert.deepEqual(store.revisionWebBuild(project, revision).build, input);
          assert.notEqual(store.revisionWebBuild(project, work().result.id).build.files[0].sha256, input.files[0].sha256);
        } else {
          const copy = await post(route, { intent: 'copy' });
          assert.equal(copy, await post(route, { intent: 'copy' }));
          const cut = store.content.details(project, work().copyId);
          await post(copy + '/clips/' + cut.clips[0].id + '/trim', { start: '0', end: '0.75' });
          const mission = await post(copy + '/render', {});
          await approve(mission.split('/').at(-1));
          assert.equal(store.content.details(project, work().copyId).clips[0].end_ms, 750);
        }
        const candidate = work().result.id;
        assert.equal(store.latestRevision(project).id, candidate);
        const pair = { id: randomUUID(), baseline: revision, candidate, criterion: chosen.goal.slice(0, 600),
          experimentNoteId: noteId, ...(!game && { experimentTime: '1.000' }) };
        const comparison = await post(base + '/comparisons', pair);
        assert.equal(work().latest.id, pair.id);
        const summary = await (await send(comparison)).text();
        assert.ok(summary.includes(savedPath.replace('&', '&amp;')));
        assert.ok(summary.includes(edit.brief));
        assert.ok(!summary.includes(second.observed) && !summary.includes(observed));
        if (tab) await tab.locator('[data-crew-directions] a[href="' + comparison + '"]').waitFor({ timeout: 12000 });
        if (tab) {
          const panel = tab.locator('[data-crew-directions]');
          assert.ok((await panel.locator('.lc-repeat').innerText()).includes(chosen.task.specialist));
          assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth), 375);
          await panel.getByText('Versions and edits').tap();
          await panel.locator('[data-more-edits] a').first().focus();
        }
        const observations = game ? 'The label helped me anticipate the turn.' : 'The second shot felt more abrupt.';
        await post(comparison, { verdict: 'candidate', observations });
        assert.equal(work().latest.verdict, 'candidate');
        const discussion = store.missions.comparisonDiscussion(project, store.comparisons.get(project, pair.id));
        assert.equal(discussion.experimentNoteId, noteId);
        assert.ok(!JSON.stringify(discussion).includes(second.observed));
        if (tab) {
          await tab.locator('[data-crew-directions]').getByText(/Review verdict/u).waitFor({ timeout: 12000 });
          assert.equal(await tab.locator('[data-more-edits]').evaluate(el => el.open && el.contains(document.activeElement)), true);
          assert.equal(await tab.locator('#lc-text').inputValue(), 'A separate idea in chat.');
        }
        retested = await reviewDirectedWork({ store, project, pairId: pair.id, chosen, send, post,
          approve: path => approve(path.split('/').at(-1)), packets, origin, screen, secrets: [observed, second.observed] });
      }
      directed = work();
    }
    const expected = store.ideaPlans(project);
    assert.equal(store.catalog().length, 0);
    recovery.verify = async (restored, files, relocated) => {
      const plans = restored.ideaPlans(project);
      assert.deepEqual(plans, expected);
      if (revision) {
        assert.equal(restored.missions.revisionCrew.resolve(project, revision, game ? 'web' : 'preview').key, reviewKey);
        assert.equal(restored.missions.revisionCrew.latest(project, revision, reviewKey).id, reviewId);
        const chosen = restored.missions.crewTests.open(project, tried);
        const history = restored.missions.crewTests.history(chosen, resultId);
        assert.equal(history.report.verdict, 'met');
        assert.equal(history.recent.length, 2);
        assert.deepEqual(restored.reviewDirections(project, tried, -1, resultId), [directed]);
        if (retested) {
          const check = restored.missions.experimentRecheck(project, retested.id);
          assert.deepEqual(check.roles, chosen.crew.roles);
          assert.equal(check.reference.revisionId, directed.result.id);
          const launch = restored.missions.rehearsalGuide(project, directed.result.id,
            restored.missions.scope(project).id, undefined, check.source.comparisonId);
          const { invitation } = retested.launch;
          assert.equal(launch.missionId, invitation ? undefined : retested.launch.id);
          const last = restored.missions.details(project, retested.launch.id).tasks.at(-1);
          assert.equal(restored.completedCheckIn(project, last.id).anchor.ms, game ? null : 1000);
          if (invitation) {
            const item = restored.marketing.invitations.source(project, invitation.note);
            assert.equal(item.assetId, invitation.id);
            assert.equal(item.copy, invitation.original);
            assert.equal(restored.marketing.copyReview(project, item.assetId).asset.copy, invitation.suggested);
            const { mission, a, b } = invitation.guests;
            const reviewed = restored.missions.details(project, mission).invitationReview;
            assert.deepEqual(restored.marketing.invitationResponses.snapshot(project, invitation.id, a, b), reviewed.snapshot);
            assert.equal(restored.guestReview.read(project, { guest: 'invitation.' + a }).selected.revision_id, directed.result.id);
            if (invitation.kitId) {
              const kit = id => restored.teaserKits.export(project, directed.result.id, invitation.render, id);
              const first = kit(invitation.kitId);
              const revised = kit(invitation.nextId);
              assert.equal(first.copy[0].copy, invitation.original);
              assert.equal(revised.copy[0].copy, invitation.suggested);
              assert.deepEqual(revised.versions, first.versions);
              restored.marketing.retireCopy(project, item.kit.copy_id);
              assert.throws(() => kit(invitation.kitId), /no longer available/u);
              assert.throws(() => restored.marketing.invitations.pair(project, item.assetId, '2'), /original approvals/u);
              assert.deepEqual(kit(invitation.nextId), revised);
              restored.marketing.retireCopy(project, item.assetId);
              assert.throws(() => kit(invitation.nextId), /no longer available/u);
            }
          }
        }
        if (directed.result) {
          if (game) await files.verify(restored.revisionWebBuild(project, directed.result.id).build);
          else await createReviewMedia({ storageDirectory: join(relocated, 'review-media') })
            .verify(restored.hostedPreview(project, directed.result.id).media);
        }
        assert.equal(restored.missions.revisionCrew.latest(project, revision, reviewKey, resultId).id, reviewId);
      }
      if (game) {
        await files.verify(restored.revisionWebBuild(project, plans[0].build.revision).build);
      } else if (renderEnabled) {
        const player = createReviewMedia({ storageDirectory: join(relocated, 'review-media') });
        await player.verify(restored.hostedPreview(project, plans[0].preview.revision).media);
        const library = createLibraryFiles({ storageDirectory: join(relocated, 'library') });
        const { clips } = restored.content.recipe(project, plans[0].cut.id);
        assert.equal(clips.length, 2);
        for (const clip of clips) await library.verify({ ...clip, id: clip.version_id });
      }
      assert.equal(restored.catalog().length, 0);
    };
  });
}

test('an imported game suggests a crew and keeps the report private until a changed mode is accepted', async t => {
  const packets = [];
  const fixture = guideFixture('game', true, true, packets);
  const { store, send, post, worker, runner, origin, screen } = await crewStudio(t, {
    fixture, delegate: true, packets, transport: process.env.GAMEBRAIN_TEST_REVIEW_TRANSPORT === '1' });
  const create = () => store.createProject({ media: 'game', title: 'Night crossing', creator: 'Studio', description: 'A ferry.' });
  const project = create(), other = create();
  const base = '/studio/projects/' + project;
  const add = project => store.addRevision(project, { label: 'Windows build', destination: 'download',
    notes: 'Never send this unsaved idea to the crew.', url: 'https://example.test/private' });
  const revisionId = add(project);
  const source = 'revision';
  const crew = store.missions.revisionCrew.resolve(project, revisionId, source);
  assert.ok(!crew.original && !crew.planId);
  assert.deepEqual(crew.roles, ['gameplay-designer', 'playability-specialist']);
  const setMode = mode => store.missions.saveScope(project, { workspace: process.cwd(),
    agentIds: [specialistConsultant.id, studioLead.id], actions: ['plan'], mode });
  const scopeId = setMode('mission');
  const fields = { revisionId, source, question: 'I missed the beacon. How do I check the landing?',
    scopeId, crewKey: crew.key, requestId: randomUUID() };
  const canvas = base + '/canvas';
  assert.equal((await send(canvas, { ...fields, revisionId: add(other) })).status, 409);
  const first = await (await send(canvas)).text();
  assert.ok(first.includes('Review with a suggested team') && !first.includes('Review with the original team'));
  const panel = screen?.locator('[data-crew-review]');
  if (screen) {
    await screen.goto(origin + canvas);
    await panel.locator('summary').tap();
    await panel.locator('textarea').fill(fields.question);
    fields.requestId = await panel.locator('[name=requestId]').inputValue();
  }
  const automatic = setMode('yolo');
  if (screen) {
    await panel.locator('[type=submit]').tap();
    await panel.getByText(/Planning permissions changed/u).waitFor();
    assert.equal(await panel.locator('textarea').inputValue(), fields.question);
    assert.equal(await panel.locator('[name=scopeId]').inputValue(), scopeId);
  }
  assert.equal((await send(canvas, fields)).status, 409);
  assert.equal(store.missions.list(project).length, 0);
  if (screen) {
    await panel.locator('[data-recheck-scope]').tap();
    await panel.locator('[type=submit]').tap();
    await panel.getByText(/Review queued/u).waitFor();
  }
  const path = await post(canvas, { ...fields, scopeId: automatic });
  const id = path.split('/').at(-1);
  assert.equal(store.missions.list(project).length, 1);
  const details = () => store.missions.details(project, id);
  assert.equal(details().state, 'ready');
  assert.ok(details().tasks.every(task => task.action === 'plan'));
  for (let i = 0; i < details().tasks.length * 2; i++) { await worker.tick(); await runner.stop(); }
  assert.equal(details().complete, true);
  assert.equal(packets[0].canvasReference.revisionId, revisionId);
  assert.equal(packets[0].sourcePost.author, 'Saved revision');
  assert.doesNotMatch(JSON.stringify(packets), /Never send|example\.test/u);
  const proposal = path + '/tasks/' + details().tasks.at(-1).id + '/proposal';
  const select = async option => (await post(proposal, { option })).split('/').at(-1);
  const chosen = await select('0');
  const another = await select('1');
  const testPath = canvas + '?try=' + chosen;
  const test = store.missions.crewTests.open(project, chosen);
  const privateResult = { intent: 'save', requestId: randomUUID(), verdict: 'unclear', testKey: test.key,
    observed: 'On my laptop I saw <one light> but could not tell where to land.' };
  const otherPath = '/studio/projects/' + other + '/canvas?try=' + chosen;
  assert.equal((await send(otherPath)).status, 404);
  assert.equal((await send(testPath + '&revision=' + revisionId)).status, 400);
  assert.equal((await send(testPath + '&try=' + another)).status, 400);
  assert.equal((await send(canvas + '?try=' + another, privateResult)).status, 409);
  assert.equal((await send(testPath, { ...privateResult, verdict: 'published' })).status, 400);
  assert.equal((await send(testPath, { ...privateResult, observed: ' ' })).status, 400);
  const before = store.missions.list(project).length;
  const saved = await post(testPath, privateResult);
  assert.equal(saved, testPath + '&result=' + privateResult.requestId);
  assert.equal(await post(testPath, privateResult), saved);
  assert.equal((await send(testPath, { ...privateResult, verdict: 'met' })).status, 409);
  assert.equal((await send(canvas + '?try=' + another + '&result=' + privateResult.requestId)).status, 404);
  assert.match(await (await send(saved)).text(), /&lt;one light&gt;/u);
  const edit = { intent: 'change', testKey: test.key, requestId: randomUUID(), resultId: privateResult.requestId,
    brief: 'Keep the ferry speed. Light the landing when the ramp lowers.' };
  for (const wrong of [{ testKey: crew.key }, { observed: 'No' }, { verdict: 'met' }, { revisionId }, { scopeId }]) {
    assert.equal((await send(testPath, { ...edit, ...wrong })).status, 409);
  }
  assert.equal((await send(otherPath, edit)).status, 404);
  assert.equal((await send(testPath, { ...edit, brief: ' ' })).status, 400);
  assert.equal((await send(testPath, { ...edit, resultId: randomUUID() })).status, 404);
  assert.equal((await send(canvas + '?try=' + another, { ...edit, testKey: store.missions.crewTests.open(project, another).key })).status, 404);
  assert.equal(await post(testPath, edit), saved + '#saved-directions');
  assert.equal(await post(testPath, edit), saved + '#saved-directions');
  assert.equal((await send(testPath, { ...edit, brief: 'Another request' })).status, 409);
  assert.throws(() => store.postBrief(project, { id: edit.requestId, brief: edit.brief }, { revisionId, source }), /saved attempt/u);
  assert.equal(store.releaseExperiment(project, edit.requestId).direction, edit.brief);
  assert.equal(store.releaseExperiment(other, edit.requestId), undefined);
  assert.equal(store.reviewDirections(project, chosen, -1, edit.resultId).length, 1);
  const editPage = await (await send(saved)).text();
  assert.match(editPage, /Add a revision ↗/u);
  assert.match(editPage, /Compare a revision ↗/u);
  const compare = base + '/comparisons?experiment=' + edit.requestId;
  const indexPage = await (await send(compare)).text();
  assert.ok(indexPage.includes(saved.replace('&', '&amp;')));
  assert.doesNotMatch(indexPage, /On my laptop|Previous comparison|undefined/u);
  const candidate = store.addRevision(project, { label: 'New landing', destination: 'download',
    notes: 'Light at the ramp.', url: 'https://example.test/new' });
  const pair = { id: randomUUID(), baseline: revisionId, candidate, criterion: test.goal, experimentNoteId: edit.requestId };
  await post(base + '/comparisons', pair);
  assert.equal(store.releaseExperiment(project, edit.requestId).latest.id, pair.id);
  assert.ok(JSON.stringify(store.conversation(project)).includes(edit.brief));
  assert.ok(!JSON.stringify(store.conversation(project)).includes('On my laptop'));
  assert.equal(store.missions.list(project).length, before);
  const report = { intent: 'discuss', resultId: privateResult.requestId, scopeId: automatic, testKey: test.key };
  for (const wrong of [{ scopeId }, { observed: 'Different' }, { 'role-editor': 'yes' }, { testKey: crew.key }]) {
    assert.equal((await send(testPath, { ...report, ...wrong })).status, 409);
  }
  assert.equal((await send(testPath, { ...report, resultId: randomUUID() })).status, 404);
  assert.equal(store.missions.list(project).length, before);
  const reply = await post(testPath, report);
  assert.equal(await post(testPath, report), reply);
  const followup = store.missions.details(project, reply.split('/').at(-1));
  assert.equal(followup.state, 'ready');
  assert.deepEqual(followup.tasks.map(task => task.specialist), details().tasks.map(task => task.specialist));
  assert.ok(followup.tasks.every(task => task.action === 'plan'));
  for (let i = 0; i < followup.tasks.length * 2; i++) { await worker.tick(); await runner.stop(); }
  assert.ok(store.missions.details(project, followup.id).complete);
  assert.doesNotMatch(JSON.stringify(packets), /Never send|example\.test/u);
  for (let i = 1; i <= 8; i++) {
    await post(testPath, { ...privateResult, requestId: randomUUID(), observed: 'Another attempt ' + i });
  }
  const attempts = store.missions.crewTests.history(test);
  assert.equal(attempts.recent.length, 6);
  let previous = attempts.older;
  for (const text of ['Another attempt 2', 'Another attempt 1', privateResult.observed]) {
    const saved = store.missions.crewTests.history(test, previous);
    assert.equal(saved.report.observed, text);
    previous = saved.older;
  }
  assert.equal(previous, undefined);
  assert.equal(store.missions.revisionCrew.latest(other, revisionId, crew.key), undefined);
  assert.equal(store.latestRevision(project).id, candidate);
  assert.ok(!(await (await send(testPath)).text()).includes('data-saved-note="' + edit.requestId + '"'));
  await post(base + '/comparisons/' + pair.id, { verdict: 'inconclusive', observations: 'I was distracted by a passing boat.' });
  await reviewDirectedWork({ store, project, pairId: pair.id, chosen: test, send, post, automatic: true,
    approve: async path => {
      const mission = () => store.missions.details(project, path.split('/').at(-1));
      assert.equal(mission().state, 'ready');
      for (let i = 0, n = mission().tasks.length * 2; i < n; i++) { await worker.tick(); await runner.stop(); }
      assert.ok(mission().complete, JSON.stringify(mission().tasks.map(task => task.last_error)));
    }, packets, origin, screen, secrets: [privateResult.observed, 'Never send this unsaved idea'] });

  // Keep the earlier version, even with a newer download and another verdict.
  const again = randomUUID();
  await post(base + '/comparisons', { ...pair, id: again });
  await post(base + '/comparisons/' + again, { verdict: 'baseline', observations: 'The older ramp was clearer.' });
  const rehearsal = base + '/revisions/' + revisionId + '/rehearsal?comparison=' + again;
  const section = await (await send(rehearsal)).text();
  assert.match(section, /Run team check/u);
  assert.ok(!section.includes('The older ramp was clearer.'));
  assert.equal((await send(rehearsal.replace(project, other))).status, 404);
  const step = store.missions.rehearsalGuide(project, revisionId, automatic, undefined, again);
  const check = base + '/conversation/release-check';
  const fieldsForRelease = { comparisonId: again, revisionId, key: step.key, scopeId: automatic };
  assert.equal((await send(check, { ...fieldsForRelease, scopeId })).status, 409);
  assert.equal((await send(check, { ...fieldsForRelease, revisionId: candidate })).status, 409);
  const launch = await post(check, fieldsForRelease);
  const discussion = () => store.missions.details(project, launch.split('/').at(-1));
  assert.equal(discussion().state, 'ready');
  assert.ok(discussion().tasks.every(task => task.action === 'plan'));
  const count = packets.length;
  for (let i = 0, n = discussion().tasks.length * 2; i < n; i++) { await worker.tick(); await runner.stop(); }
  assert.ok(discussion().complete, JSON.stringify(discussion().tasks.map(task => task.last_error)));
  const opening = store.completedCheckIn(project, discussion().tasks.at(-1).id);
  assert.equal(opening.revisionId, revisionId);
  assert.equal(opening.anchor.source, 'revision');
  assert.equal(opening.rehearsal, rehearsal);
  assert.equal(await post(check, fieldsForRelease), launch);
  for (const secret of [edit.brief, privateResult.observed, 'The older ramp was clearer.', 'example.test', pair.criterion]) {
    assert.ok(!JSON.stringify(packets.slice(count)).includes(secret));
  }
  assert.equal(store.latestRevision(project).id, candidate);
  assert.equal(store.catalog().length, 0);
});

test('project conversation follows a live team through one scoped question without replacing an unsent draft', { timeout: 180_000 }, async t => {
  const packets = [];
  const question = 'How can I tell whether the turn was clear?';
  const answer = 'Hide the text after the turn. Ask a new player which way the ferry points.';
  const guide = guideFixture('game', true, true, packets);
  const fixture = { ...guide, complete(request) {
    if (packets.at(-1).missionGoal === question) return { complete: true, message: { role: 'assistant', content: answer } };
    return guide.complete(request);
  } };
  const transport = process.env.GAMEBRAIN_TEST_PLAN_STAGE_TRANSPORT === '1';
  const { store, send, post, origin, screen: canvas, runner, worker } =
    await crewStudio(t, { delegate: true, fixture, packets, transport });
  const briefId = randomUUID();
  const room = await post('/studio/idea/explore', { requestId: briefId, brief: 'Guide a ferry to the pier.' });
  const base = room.slice(0, -5), project = base.split('/').at(-1);
  const home = base + '?team=game#project-team';
  await post(room, { intent: 'choose', briefId, direction: 'game', title: 'Harbour', creator: 'Studio', description: 'A ferry.' });
  await post(room, { intent: 'team', requestId: store.studioIdea(project).plan_id, scopeId: '', mode: 'yolo' });
  const scope = store.missions.scope(project);
  const meetingId = store.studioIdea(project).plan_mission;
  const meeting = () => store.missions.details(project, meetingId);
  const poll = async () => (await send(base + '/team-discussion?panel=game&meeting=' + meetingId)).json();
  const tick = async () => { await worker.tick(); await runner.stop(); };
  assert.equal((await poll()).active, true);
  const errors = [];
  let screen;
  const first = canvas?.locator('[data-crew="game"]');
  const brief = canvas?.locator('[data-current-brief]');
  if (canvas) {
    canvas.on('pageerror', error => errors.push(error.message));
    await canvas.goto(origin + base + '/canvas');
    await first.getByText(/Next up/u).waitFor();
    await brief.locator('summary').tap();
    const link = first.getByRole('link', { name: 'Team discussion' });
    await link.focus();
    [screen] = await Promise.all([canvas.waitForEvent('popup'), link.press('Enter')]);
    screen.on('pageerror', error => errors.push(error.message));
    await screen.waitForURL(origin + home);
    await screen.locator('#project-team').getByText(/Next up/u).waitFor();
  }
  const panel = screen?.locator('#project-team');
  for (let i = 0; i < meeting().tasks.length * 2; i++) {
    await tick();
    if (i === 3 && screen) await panel.locator('.idea-handoff').filter({ hasText: 'Gameplay Designer' }).waitFor();
  }
  const { tasks, complete } = meeting();
  assert.ok(complete);
  assert.equal((await poll()).active, false);
  assert.equal(store.missions.list(project).length, 1);
  const fields = { intent: 'follow-up', team: 'game', requestId: randomUUID(), scopeId: scope.id,
    meetingId, replyId: tasks[1].id, question };
  const open = async name => {
    await panel.getByText(/Team replies ·/u).tap();
    await panel.getByText('Ask ' + name, { exact: true }).tap();
    return panel.getByLabel('Question for ' + name);
  };
  const unsent = 'Keep this separate. What about a foggy crossing?';
  let draft;
  if (screen) {
    await canvas.bringToFront();
    const compare = first.getByRole('link', { name: 'Compare options' });
    await compare.waitFor({ timeout: 10000 });
    assert.equal(await compare.getAttribute('href'), home);
    assert.ok(await compare.evaluate(el => document.activeElement === el));
    assert.ok(await brief.evaluate(el => el.open));
    await canvas.locator('#lc-text').fill('Keep this Canvas draft.');
    await screen.bringToFront();
    const input = await open('Gameplay Designer');
    await input.fill(question);
    fields.requestId = await input.evaluate(el => el.form.elements.requestId.value);
    await panel.getByRole('button', { name: 'Ask now · Scoped YOLO' }).tap();
    await panel.locator('.team-answer').filter({ hasText: question }).waitFor();
    draft = await open('Playability Specialist');
    await draft.fill(unsent);
  }
  assert.equal(await post(base + '/team-discussion', fields), home);
  assert.equal(await post(base + '/team-discussion', fields), home);
  assert.equal((await send(base + '/team-discussion', { ...fields, replyId: tasks[2].id })).status, 409);
  assert.equal(store.missions.list(project).length, 2);
  assert.equal((await poll()).active, true);
  await tick(); await tick();
  const [reply] = store.missions.projectFollowUps(project, meetingId);
  assert.equal(reply.answer, answer);
  assert.equal(reply.specialist, 'Gameplay Designer');
  assert.equal(packets.at(-1).sourcePost.text, tasks[1].answer);
  assert.ok(!JSON.stringify(packets).includes(unsent));
  assert.equal((await poll()).active, false);
  assert.deepEqual(store.ideaPlans(project), []);
  const updated = (await (await send(base + '/canvas/feed')).json()).firstSteps;
  assert.ok(updated.includes(question) && updated.includes(answer) && !updated.includes(unsent));
  if (screen) {
    await panel.getByText(answer, { exact: true }).waitFor();
    assert.equal(await draft.inputValue(), unsent);
    assert.ok(await draft.evaluate(el => el === document.activeElement));
    await canvas.bringToFront();
    await first.getByText(answer, { exact: false }).waitFor({ timeout: 10000 });
    assert.equal(await canvas.locator('#lc-text').inputValue(), 'Keep this Canvas draft.');
    assert.ok(await canvas.locator('#lc-text').evaluate(el => el === document.activeElement));
    assert.ok(await brief.evaluate(el => el.open));
    assert.equal(await canvas.evaluate(() => document.documentElement.scrollWidth), 375);
    await canvas.close();
    assert.deepEqual(errors, []);
  }
});

test('one idea keeps both crews, a film storyboard and a playable rehearsal through a relocated restore', { timeout: 240_000 }, async t => {
  const packets = [], recovery = {};
  const transport = process.env.GAMEBRAIN_TEST_PLAN_STAGE_TRANSPORT === '1';
  let active = 'film';
  const film = guideFixture('film', false, true, packets);
  const fixture = { ...film, complete(request) {
    const packet = packets.at(-1);
    if (active === 'film' || packet.crew) return film.complete(request);
    let content = 'Show the bell before the doors open. That gives the viewer time to decide.';
    if (packet.assignments) {
      const plan = openingPlan(packet.assignments.find(a => a.roleId === 'gameplay-designer').number);
      plan.paths[0].action = 'Ring once';
      plan.rationale = 'A pause gives the viewer time to find the bell. Check whether waiting feels like a choice.';
      content = JSON.stringify(plan);
    } else if (packet.delegatedTask?.previous) {
      content = 'Check that waiting needs no input and reveals a different platform.';
    }
    return { complete: true, message: { role: 'assistant', content } };
  } };
  const { store, post, send, worker, runner, screen, origin, mediaRoot } =
    await crewStudio(t, { delegate: true, fixture, packets, recovery, transport });
  const briefId = randomUUID(), brief = 'The lift stops. Ring the bell for sunrise or wait for a moonlit platform.';
  const room = await post('/studio/idea/explore', { requestId: briefId, brief });
  const second = room + '?view=interactive', base = room.slice(0, -5), project = base.split('/').at(-1);
  const page = async path => (await send(path)).text();
  await post(room, { intent: 'choose', briefId, direction: 'film', title: 'Between floors', creator: 'Studio', description: 'A lift.' });
  const first = store.studioIdea(project);
  await post(room, { intent: 'team', requestId: first.plan_id, scopeId: '', mode: 'mission', emphasis: 'Original crew only.' });
  const finish = async (id, observe) => {
    const read = () => store.missions.details(project, id);
    const draft = read(), path = base + '/missions/' + id;
    assert.equal(draft.state, 'draft');
    await post(path + '/authorize', { mode: 'mission', reviewed: draft.reviewKey });
    if (observe) await observe();
    for (let i = 0; i < draft.tasks.length * 2; i++) {
      await worker.tick();
      await runner.stop();
      if (observe && i === 3) await observe(read().tasks[1]);
    }
    assert.ok(read().complete, JSON.stringify(read().tasks.map(task => task.last_error)));
    return read().tasks.at(-1);
  };
  const pick = (id, lead) => post(base + '/missions/' + id + '/tasks/' + lead.id + '/proposal', { option: '0' });
  const firstId = store.studioIdea(project).plan_mission;
  const editor = await pick(firstId, await finish(firstId));
  const filmId = editor.split('/').at(-1);
  await finish(filmId);
  const plan = store.missions.productionHandoff(project, filmId, 'film');
  const fields = { requestId: randomUUID(), planDigest: plan.digest, sourceBriefId: briefId, title: plan.title, intent: plan.goal, format: 'landscape' };
  for (const [i, shot] of plan.handoff.shots.entries()) {
    for (const name of ['title', 'picture', 'notes']) fields[name + i] = shot[name];
  }
  const boardPath = await post(base + '/content/storyboards?fromPlan=' + filmId, fields);
  if (renderEnabled) {
    const [board] = store.storyboards.list(project);
    const cut = await pinTwoShots({ post, project, path: boardPath, board, mediaRoot });
    await post(cut + '/render?access=1', { allow: 'film', scopeId: store.missions.scope(project).id, mode: 'mission' });
    await finish((await post(cut + '/render', {})).split('/').at(-1));
    assert.match(await page(room), /Watch the preview/u);
  }
  const before = store.ideaPlans(project);
  const scope = store.missions.scope(project);
  const count = store.missions.list(project).length;
  if (screen) {
    await screen.goto(origin + room);
    await screen.getByRole('button', { name: 'Try a playable film' }).tap();
    await screen.waitForURL(origin + second);
  }
  assert.equal(await post(room, { intent: 'pair', direction: 'interactive', briefId }), second);
  const next = store.studioIdea(project, 'interactive');
  const ask = { intent: 'team', requestId: next.plan_id, scopeId: scope.id, emphasis: 'Choose the timing of the bell.' };
  assert.deepEqual(store.ideaPlans(project, 'interactive'), []);
  assert.equal((await send(room, ask)).status, 409);
  assert.equal((await send(second, { ...ask, requestId: first.plan_id })).status, 409);
  assert.equal((await send(second + '&progress=' + firstId)).status, 404);
  assert.equal((await send(second + '&progress=' + filmId)).status, 404);
  assert.equal(store.missions.list(project).length, count);
  assert.deepEqual(store.missions.scope(project), scope);
  if (screen) {
    await screen.getByText('Bring in the film recommendation').tap();
    await screen.getByRole('button', { name: 'Add to my note' }).tap();
    const note = screen.locator('[name=emphasis]');
    assert.equal(await note.inputValue(), ask.emphasis);
    const tab = screen.waitForEvent('popup');
    await screen.getByRole('link', { name: 'Standalone film' }).tap();
    const original = await tab;
    await original.waitForURL(origin + room);
    await original.close();
    assert.equal(await note.inputValue(), ask.emphasis);
    await screen.getByRole('button', { name: 'Draft team discussion' }).tap();
    await screen.locator('[data-meeting]').waitFor();
  }
  active = 'interactive';
  assert.equal(await post(second, ask), second);
  const secondId = store.studioIdea(project, 'interactive').plan_mission;
  assert.notEqual(firstId, secondId);
  assert.equal((await send(room, { intent: 'approve', missionId: secondId,
    reviewed: store.missions.details(project, secondId).reviewKey })).status, 404);
  const projectTeam = base + '?team=interactive#project-team';
  const poll = base + '/team-discussion?panel=interactive&meeting=';
  assert.equal((await send(poll + firstId)).status, 409);
  assert.equal((await send(base + '?team=game')).status, 404);
  assert.ok((await page(base + '/missions/' + secondId)).includes(second));
  const lead = await finish(secondId, async latest => {
    if (!latest) {
      if (screen) await screen.goto(origin + second);
      return;
    }
    const reply = await (await send(second + '&progress=' + secondId)).json();
    assert.ok(reply.live && reply.html.includes(latest.specialist) && reply.html.includes(latest.answer));
    assert.match(reply.html, /Connect each input to a different consequence/u);
    if (screen) await screen.locator('.idea-handoff').filter({ hasText: latest.specialist }).waitFor();
  });
  if (transport) assert.equal(lead.model_provider, 'OpenBot transport / Ollama');
  assert.ok(packets.slice(-5, -1).every(packet => packet.sourcePost.text === brief &&
    packet.missionGoal.includes(ask.emphasis) && !packet.missionGoal.includes('Original crew only.')));
  const playable = await pick(secondId, lead);
  const stage = base + '/content/playable-film/stage/' + playable.split('/').at(-1);
  const pairedSteps = (await (await send(base + '/canvas/feed')).json()).firstSteps;
  const [watch, play] = pairedSteps.split('data-crew="interactive"');
  assert.ok(watch.includes('?team=film#project-team') && !watch.includes(stage), pairedSteps);
  assert.ok(play.includes('?team=interactive#project-team') && play.includes(stage) && !play.includes(boardPath), pairedSteps);
  assert.ok(watch.includes(renderEnabled ? 'Watch the preview' : 'Edit storyboard v1'));
  assert.ok((await page(playable)).includes(second));
  assert.ok((await page(second)).includes(stage) && !(await page(second)).includes(boardPath));
  assert.ok((await page(room)).includes(boardPath) && !(await page(room)).includes(stage));
  if (screen) {
    await screen.goto(origin + base + '/canvas');
    for (const width of [320, 375, 1280]) {
      await screen.setViewportSize({ width, height: 812 });
      assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth), width);
      assert.equal(await screen.locator('[data-crew="interactive"] a.action').getAttribute('href'), stage);
      const watch = screen.locator('[data-crew="film"] a.action');
      assert.equal((await send(await watch.getAttribute('href'))).status, 200);
    }
    await screen.setViewportSize({ width: 375, height: 812 });
    await screen.goto(origin + second);
    const rehearse = screen.getByRole('link', { name: 'Rehearse without footage' });
    for (const width of [320, 375, 1280]) {
      await screen.setViewportSize({ width, height: 812 });
      const bottom = await rehearse.evaluate(el => el.getBoundingClientRect().bottom);
      assert.ok(bottom <= 812, `The rehearsal link ends at ${bottom}px in the ${width} × 812 viewport.`);
      assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth), width);
    }
    await screen.setViewportSize({ width: 375, height: 812 });
    await rehearse.tap();
    await screen.locator('[data-play]').waitFor();
    assert.equal(await screen.locator('[data-watch]').count(), 2);
    await screen.goto(origin + room);
    await screen.getByRole('link', { name: 'Playable film', exact: true }).tap();
    await screen.waitForURL(origin + second);
  }
  const after = store.ideaPlans(project, 'interactive');
  assert.equal(after[0].id, playable.split('/').at(-1));
  const crew = store.missions.details(project, secondId).tasks;
  const member = crew[1];
  const question = 'How can the player tell that waiting changes the destination?';
  const follow = { intent: 'follow-up', meetingId: secondId, team: 'interactive', replyId: member.id, question,
    scopeId: scope.id, requestId: randomUUID() };
  const prior = store.missions.list(project).length;
  for (const change of [{ team: 'film' }, { replyId: store.missions.details(project, firstId).tasks[1].id },
    { scopeId: randomUUID() }, { meetingId: firstId }]) {
    assert.equal((await send(base + '/team-discussion', { ...follow, ...change })).status, 409);
  }
  assert.equal(store.missions.list(project).length, prior);
  const panel = screen?.locator('#project-team');
  if (screen) {
    await screen.goto(origin + base + '#project-team');
    assert.equal(await panel.getByText(/Edit storyboard/u).getAttribute('href'), boardPath);
    await panel.getByRole('link', { name: 'Playable film', exact: true }).tap();
    await screen.waitForURL(origin + projectTeam);
    assert.equal(await panel.getByText('Rehearse without footage').getAttribute('href'), stage);
    assert.equal(await panel.getByText(/Edit storyboard/u).count(), 0);
    await panel.getByText(/Team replies ·/u).tap();
    await panel.getByText('Ask ' + member.specialist, { exact: true }).tap();
    const field = panel.getByLabel('Question for ' + member.specialist);
    await field.fill(question);
    const popup = screen.waitForEvent('popup');
    await panel.getByRole('link', { name: 'Standalone film' }).tap();
    const separate = await popup;
    await separate.waitForURL(origin + base + '?team=film#project-team');
    assert.ok(!(await separate.content()).includes(question));
    await separate.close();
    assert.equal(await field.inputValue(), question);
    follow.requestId = await field.evaluate(el => el.form.elements.requestId.value);
    await panel.getByRole('button', { name: 'Draft question for approval' }).tap();
    await screen.waitForURL('**/missions/*');
    assert.equal(await screen.getByText('Return to the team discussion').getAttribute('href'), projectTeam);
  }
  const replyPath = await post(base + '/team-discussion', follow);
  if (screen) assert.equal(screen.url(), origin + replyPath);
  const followId = replyPath.split('/').at(-1);
  assert.equal(store.missions.list(project).length, prior + 1);
  assert.equal((await send(base + '/team-discussion', { ...follow, question: 'Something else' })).status, 409);
  const [saved] = store.missions.projectFollowUps(project, secondId);
  assert.equal(saved.id, followId);
  assert.equal(saved.state, 'draft');
  assert.equal(saved.answer, null);
  assert.deepEqual(store.missions.projectFollowUps(project, firstId), []);
  const reply = await finish(followId);
  assert.equal(reply.specialist, member.specialist);
  assert.equal(packets.at(-1).sourcePost.text, member.answer);
  assert.equal(packets.at(-1).missionGoal, question);
  assert.ok(!JSON.stringify(packets.at(-1)).includes('Original crew only.'));
  const shown = await (await send(poll + secondId)).json();
  assert.ok(shown.questions.includes(reply.answer) && shown.questions.includes(question));
  assert.equal(shown.active, false);
  assert.equal((await (await send(base + '/team-discussion?panel=film&meeting=' + firstId)).json()).questions.includes(question), false);
  if (screen) {
    await screen.reload();
    await screen.getByText('Return to the team discussion').tap();
    await screen.waitForURL(origin + projectTeam);
    assert.ok((await panel.locator('.team-answer').innerText()).includes(reply.answer));
    assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth), 375);
    await panel.getByText('Rehearse without footage').tap();
    await screen.locator('[data-play]').waitFor();
  }
  recovery.verify = restored => {
    assert.equal(restored.projects().length, 1);
    assert.equal(restored.studioIdea(project).plan_mission, firstId);
    assert.equal(restored.studioIdea(project, 'interactive').plan_mission, secondId);
    assert.deepEqual(restored.ideaPlans(project), before);
    assert.deepEqual(restored.ideaPlans(project, 'interactive'), after);
    assert.deepEqual(restored.missions.projectFollowUps(project, firstId), []);
    assert.equal(restored.missions.projectFollowUps(project, secondId)[0].answer, reply.answer);
  };
});

test('one idea fills only empty scenes in the same playable plan and preserves a changed timer', () => {
  const plan = { missionId: 'original', opening: 'Lobby', waitChoice: 1, mode: 'during',
    choices: [{ action: 'Above', outcome: 'Sky' }, { action: 'Below', outcome: 'Water' }] };
  const draft = { direction: { missionId: plan.missionId }, opening: 's1', scenes: [
    { id: 's3', label: 'Water', choices: [] },
    { id: 's1', label: 'Lobby', renderId: 'original-lobby', choices: [{ label: 'Above', next: 's2' }, { label: 'Below', next: 's3' }] },
    { id: 's2', label: 'Sky', renderId: 'original-sky', choices: [] }
  ] };
  const renders = ['lobby', 'sky', 'water'].map(id => ({ id }));
  const before = structuredClone(draft);
  assert.deepEqual(stagePlacements(plan, draft, renders), ['original-lobby', 'original-sky', 'water']);
  assert.deepEqual(draft, before);
  assert.throws(() => stagePlacements(plan, draft, renders.slice(1)), /three scenes/);
  assert.throws(() => stagePlacements({ ...plan, missionId: 'other' }, draft, renders), /different structure/);
  assert.throws(() => stagePlacements({ ...plan, opening: 'Cellar' }, draft, renders), /different structure/);
  draft.scenes[1].choices.reverse();
  assert.throws(() => stagePlacements(plan, draft, renders), /different structure/);
});

test('sound exercises keep each role on the selected beat and the lead on one of the two real handoffs', () => {
  const shot = { scene: 'arrival', move: 'pull', seconds: 5, sound: 'train', cue: 'late' };
  const original = { index: 2, shots: [{}, {}, shot], crew: { editor: 'Wait for the doors.', artist: 'Unrelated note.' } };
  const alternate = { index: 2, shots: [{}, {}, { ...shot, cue: 'middle' }] };
  const plan = { goal: 'Decide when to move', opening: 'Door', choices: [{ outcome: 'Park' }, { outcome: 'Station' }] };
  const evidence = soundEvidence(original, alternate, plan);
  assert.equal(evidence.beat, 'Station');
  assert.equal(evidence.editorSuggestion, original.crew.editor);
  assert.deepEqual(evidence.startsAtSeconds, { A: 4.25, B: 2.5 });
  assert.doesNotMatch(JSON.stringify(evidence), /Unrelated note|Park/);
  const film = soundExercises('film-director'), game = soundExercises('gameplay-designer');
  const selected = JSON.stringify({ firstTake: 'A', soundCheck: 1 });
  assert.deepEqual(film.read(selected).data.soundTest, { take: 'A', mode: 'watch' });
  assert.deepEqual(game.read(selected).data.soundTest, { take: 'A', mode: 'finish' });
  for (const extra of [{ firstTake: 'C' }, { soundCheck: '1' }, { soundCheck: 0 }, { comment: 'I heard the train' }]) {
    assert.throws(() => film.read(JSON.stringify({ ...JSON.parse(selected), ...extra })), /supplied checks/u);
  }
  const reports = [film, game].map(exercise => ({ report: exercise.read(selected).answer }));
  assert.throws(() => soundExercises('cinematics-editorial-lead', reports.slice(1)), /handoff/u);
  const lead = soundExercises('cinematics-editorial-lead', reports);
  assert.throws(() => lead.read(selected), /supplied checks/u);
  assert.throws(() => lead.read('{"soundCheck":3}'), /supplied checks/u);
  const result = lead.read('{"soundCheck":2}');
  assert.equal(result.data.soundTest.follow, 1);
  assert.ok(result.answer.endsWith(reports[1].report));
});

test('a revised sound cue stays on an approved frame and never substitutes a team verdict', () => {
  const evidence = { seconds: 5, startsAtSeconds: { A: 4.25, B: 0 } };
  const options = timingOptions(evidence);
  assert.deepEqual(Object.keys(options), ['between', 'later']);
  assert.deepEqual(options.between.frames, [21, 51, 81]);
  assert.deepEqual(timingOptions({ seconds: 2, startsAtSeconds: { A: 0, B: 1 / 24 } }).between, undefined);
  const film = retakeAdvice('film-director', options.between);
  const game = retakeAdvice('gameplay-designer', options.between);
  const choice = { cueFrame: 51, listeningCheck: 1 };
  for (const extra of [{ cueFrame: 52 }, { cueFrame: '51' }, { listeningCheck: 3 }, { accepted: true }]) {
    assert.throws(() => film.read(JSON.stringify({ ...choice, ...extra })), /supplied timing/);
  }
  const reports = [film, game].map((item, i) => ({ specialist: i ? 'Gameplay Designer' : 'Film Director',
    report: item.read(JSON.stringify(choice)).answer }));
  const lead = retakeAdvice('cinematics-editorial-lead', options.between, reports);
  assert.throws(() => retakeAdvice('cinematics-editorial-lead', options.between, reports.toReversed()), /proposals/);
  assert.throws(() => lead.read('{"recordProposal":3}'), /supplied timing/);
  assert.deepEqual(lead.read('{"recordProposal":2}').data.soundTest, { follow: 1 });
  const shot = { seconds: 5, cue: 'frame-51', sound: 'clock' };
  assert.equal(cueTime(shot), 51 / 24);
  const pcm = stageSound(shot);
  assert.ok(pcm.slice(0, 51 * 2000).every(sample => !sample));
  assert.ok(pcm.slice(51 * 2000, 52 * 2000).some(sample => sample));
});

async function directThirdTake({ room, path, store, project, send, packets, worker, runner, report, fit }) {
  const note = 'The lift should feel stuck for a moment before the ticking begins.';
  const submit = async button => {
    const reply = room.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname === path);
    await button.tap();
    const response = await reply;
    const payload = await response.json();
    assert.ok(response.ok(), JSON.stringify(payload));
    return { payload, fields: Object.fromEntries(new URLSearchParams(response.request().postData())) };
  };
  const finish = async id => {
    const details = () => store.missions.details(project, id);
    for (let i = 0; i < details().tasks.length * 2; i++) { await worker.tick(); await runner.stop(); }
    const result = details();
    assert.ok(result.complete, JSON.stringify(result.tasks.map(task => [task.run_state, task.last_error, task.answer])));
    return (await send(path + '?feed=1&discussion=' + id)).json();
  };
  const panel = room.locator('[data-direction]');
  await panel.locator('summary').tap();
  await panel.locator('[name=favorite]').selectOption('B');
  await panel.locator('[name=verdict]').fill(note);
  await panel.locator('[name=direction]').selectOption('between');
  await fit();
  const { payload: draft, fields } = await submit(panel.getByRole('button', { name: 'Draft take C' }));
  assert.equal(draft.state, 'draft');
  assert.equal(draft.revision.parent, report.id);
  assert.equal(draft.checks.length, 4);
  assert.equal((await (await send(path, fields)).json()).id, draft.id);
  assert.equal((await send(path, { ...fields, question: 'A different verdict' })).status, 409);
  assert.equal((await send(path, { ...fields, parent: draft.id, requestId: randomUUID() })).status, 409);
  assert.equal((await send(path, { ...fields, direction: 'constructor', requestId: randomUUID() })).status, 400);
  assert.equal((await send(path + '?take=C&candidate=' + draft.id + '&offline=1')).status, 409);
  const { payload: running } = await submit(room.getByRole('button', { name: 'Approve team and one render' }));
  assert.equal(running.state, 'ready');
  const result = await finish(running.id);
  const c = result.candidate;
  const selected = result.checks[result.checks[2].exercise.follow].exercise;
  assert.equal(c.contributor, result.checks[result.checks[2].exercise.follow].name);
  assert.equal(c.check, result.checks[result.checks[2].exercise.follow].answer);
  assert.equal(c.startsAt, selected.frame / 24);
  assert.notEqual(result.checks[0].exercise.frame, result.checks[1].exercise.frame);
  assert.equal(c.cue, 'frame-' + selected.frame);
  assert.ok(draft.revision.frames.includes(selected.frame));
  assert.ok(result.checks[3].answer);
  const replies = packets.filter(p => p.comparison?.kind === 'retake');
  assert.equal(replies.length, 3);
  assert.equal(replies[0].comparison.previousScreening.reports[2].answer, report.checks[2].answer);
  assert.equal(replies[0].missionGoal, note);
  assert.equal(replies[1].priorHandoff, result.checks[0].answer);
  assert.deepEqual(replies[2].specialistReports.map(x => x.report), result.checks.slice(0, 2).map(step => step.answer));
  await room.locator('[data-take=C]').waitFor();
  assert.equal(await room.locator('[data-take][aria-pressed=true]').getAttribute('data-take'), 'B');
  await room.locator('[data-try]').tap();
  assert.equal(await room.locator('[data-take][aria-pressed=true]').getAttribute('data-take'), 'C');
  await room.locator('[data-mode=watch]').tap();
  assert.ok((await room.locator('[data-film=C]').getAttribute('src')).includes(c.renderId));
  await fit();
  await room.locator('[data-mode=play]').tap();
  const game = room.frameLocator('iframe:visible');
  await game.locator('#action').tap();
  assert.ok((await game.locator('#gb-cinematic video').getAttribute('src')).includes(c.renderId));
  await game.locator('#gb-skip').tap();
  await game.locator('#C').tap();
  const ask = room.locator('[data-ask]');
  await ask.locator('textarea').fill('C gives the audience a breath. How should I check the next move?');
  await ask.locator('[data-moves] button').last().tap();
  const { payload: followup } = await submit(ask.getByRole('button', { name: 'Draft three-take review' }));
  assert.equal(followup.candidate.id, draft.id);
  await submit(room.locator('[data-approve]'));
  const checked = await finish(followup.id);
  assert.deepEqual(checked.candidate, c);
  const packet = packets.at(-1);
  assert.equal(packet.comparison.startsAtSeconds.C, c.startsAt);
  assert.equal(packet.comparison.retake.verdict, note);
  assert.match(packet.missionGoal, /C skipped/);
  await room.locator('[data-try]').waitFor();
  await room.reload();
  await room.locator('[data-output=C]').waitFor();
  await fit();
  return { c, result, checked, fields };
}

async function trySoundRoom({ compare, screen, send, origin, store, worker, runner, packets, mediaRoot, project, other, webBuilds,
  sound, draft, revised, errors }) {
  const path = sound + '/room/' + draft.id;
  const original = sound.split('/').at(-1);
  assert.equal((await send(path.replace(project, other.split('/')[3]))).status, 404);
  assert.equal((await send(path.replace(original, revised.id))).status, 409);
  assert.equal((await send(path + '?trial=1&take=constructor')).status, 400);
  const target = store.createProject({ title: 'Station lights', creator: 'Studio', description: 'Turn on the lights.', media: 'game' });
  const source = guidedGame(gameCompletion({ title: 'Station lights', action: 'Signal', play: 'return "Signal " + turn;' }));
  const gameId = await webBuilds.assemble([{ path: 'index.html', content: Buffer.from(source) }], build =>
    store.addRevision(target, { label: 'First shift', destination: 'browser', notes: 'Original' }, null, null, build));
  const popup = screen.waitForEvent('popup');
  await compare.getByRole('link', { name: /Watch or play with the team/ }).tap();
  const room = await popup;
  room.setDefaultTimeout(8000);
  room.on('pageerror', error => errors.push(error.message));
  room.on('console', item => { if (item.type() === 'error') errors.push(item.text().slice(0, 180)); });
  const fit = async () => assert.ok(await room.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const movie = room.locator('[data-film=A]');
  await movie.evaluate(v => { v.currentTime = 0.45; });
  assert.equal(room.url(), origin + path);
  await room.locator('[data-mode=play]').tap();
  const game = room.frameLocator('iframe:visible');
  await game.locator('#action').tap();
  await game.locator('#gb-skip').tap();
  await game.locator('#A').tap();
  await room.locator('[data-take=B]').tap();
  await game.locator('#action').tap();
  await game.locator('#gb-cinematic video').waitFor();
  await game.locator('#A').tap({ timeout: 12000 });
  await room.locator('[data-mode=watch]').tap();
  assert.ok((await room.locator('[data-film=B]').getAttribute('src')).includes(revised.id));
  await room.locator('[data-take=A]').tap();
  assert.ok(Math.abs(await movie.evaluate(v => v.currentTime) - 0.45) < 0.1);
  await room.locator('[data-take=B]').tap();
  await room.locator('[data-mode=play]').tap();
  assert.match(await game.locator('#status').innerText(), /route to platform 3/u);
  await fit();
  const question = room.locator('[name=question]');
  await question.fill('Does the sound get me ready to play?');
  const move = room.locator('[data-moves] button');
  assert.match(await move.first().innerText(), /A skipped/);
  assert.match(await move.last().innerText(), /B finished/);
  await move.last().tap();
  const result = room.waitForResponse(r => r.request().method() === 'POST' && r.url() === origin + path);
  await room.getByRole('button', { name: 'Draft team review' }).tap();
  const response = await result;
  const fields = Object.fromEntries(new URLSearchParams(response.request().postData()));
  const discussion = await response.json();
  assert.equal(discussion.state, 'draft', JSON.stringify(discussion));
  assert.equal(discussion.checks.length, 3);
  assert.equal((await (await send(path, fields)).json()).id, discussion.id);
  assert.equal((await send(path, { ...fields, take: 'A' })).status, 409);
  assert.equal((await send(path, { ...fields, question: 'Another question' })).status, 409);
  assert.equal((await send(path, { ...fields, scopeId: randomUUID() })).status, 409);
  assert.equal((await send(path, { ...fields, intent: 'approve', missionId: discussion.id, reviewed: 'old' })).status, 409);
  assert.equal((await send(path + '?feed=1&discussion=' + draft.id)).status, 409);
  const ready = room.waitForResponse(r => r.request().method() === 'POST' && r.url() === origin + path);
  await room.locator('[data-approve]').tap();
  assert.equal((await (await ready).json()).state, 'ready');
  for (let i = 0; i < 6; i++) { await worker.tick(); await runner.stop(); }
  const detail = store.missions.details(project, discussion.id);
  assert.ok(detail.complete, JSON.stringify(detail.tasks.map(t => [t.run_state, t.last_error, t.answer])));
  const replies = packets.filter(p => p.comparison?.kind === 'sound');
  assert.equal(replies.length, 3);
  assert.equal(replies[1].priorHandoff, detail.tasks[0].answer);
  assert.deepEqual(replies[2].specialistReports.map(x => x.report), detail.tasks.slice(0, 2).map(t => t.answer));
  assert.equal(replies[0].comparison.selected, 'B');
  assert.equal(replies[0].comparison.startsAtSeconds.B, 0);
  assert.ok(replies[0].comparison.startsAtSeconds.A > 0);
  assert.match(replies[0].missionGoal, /B finished · Switch A down/);
  assert.doesNotMatch(JSON.stringify(replies), /A skipped|Call upstairs|Keep my private draft note/);
  const report = await (await send(path + '?feed=1&discussion=' + discussion.id)).json();
  const exercise = report.checks[report.checks[2].exercise.follow].exercise;
  assert.ok(exercise);
  await room.locator('[data-try]').waitFor();
  assert.match(await game.locator('#status').innerText(), /route to platform 3/u);
  await fit();
  await room.locator('[data-try]').tap();
  assert.equal(await room.locator('[data-take][aria-pressed=true]').getAttribute('data-take'), exercise.take);
  const watch = ['watch', 'mute'].includes(exercise.mode);
  assert.equal(await room.locator('[data-mode][aria-pressed=true]').innerText(), watch ? 'Watch' : 'Play');
  if (watch) assert.equal(await room.locator('video:visible').evaluate(v => v.muted), exercise.mode === 'mute');
  await room.reload();
  await room.locator('[data-try]').waitFor();
  assert.equal(await room.locator('[data-take][aria-pressed=true]').getAttribute('data-take'), 'B');
  assert.ok((await (await send('/studio/projects/' + project + '/missions/' + report.id)).text()).includes(path + '?discussion=' + report.id));
  const download = room.waitForEvent('download');
  await room.getByRole('link', { name: /Offline game B/ }).tap();
  const playable = join(mediaRoot, 'keeper.html');
  await (await download).saveAs(playable);
  const html = await readFile(playable, 'utf8');
  assert.ok(html.includes((await readFile(join(mediaRoot, revised.id + '.mp4'))).toString('base64')));
  assert.ok(!html.includes((await readFile(join(mediaRoot, original + '.mp4'))).toString('base64')));
  for (const text of [project, draft.id, report.id, origin, 'firstmove', '/studio/', 'Switch A down', fields.question]) {
    assert.ok(!html.includes(text));
  }
  const offline = await screen.context().browser().newPage({ offline: true, viewport: { width: 375, height: 812 } });
  try {
    offline.on('pageerror', error => errors.push(error.message));
    offline.on('request', req => { if (/^https?:/u.test(req.url())) errors.push('Unexpected network request'); });
    await offline.goto(pathToFileURL(playable).href);
    await offline.locator('#action').click();
    await offline.waitForFunction(() => document.querySelector('#gb-cinematic video')?.videoWidth === 1280);
    for (const key of ['A', 'C', 'action', 'A', 'B', 'action', 'A', 'C', 'action']) await offline.locator('#' + key).click();
    await offline.getByText('All three trains are home.').waitFor();
    assert.match(await offline.locator('#status').innerText(), /Perfect shift/);
  } finally { await offline.close(); }
  const pin = { intent: 'pin', take: 'B', game: target + '/' + gameId, track: '', renderId: revised.id, sha256: revised.preview.sha256 };
  for (const tampered of [{ take: 'A' }, { sha256: 'changed' }, { game: project + '/' + gameId }, { review: report.id }]) {
    assert.equal((await send(path, { ...pin, ...tampered })).status, 409);
  }
  assert.equal(store.library.videoSources(target).length, 0);
  const outputs = room.locator('[data-output=B]');
  await outputs.locator('summary').tap();
  await outputs.locator('select').selectOption(pin.game);
  await fit();
  const nextTab = async (name, controls = outputs) => {
    const next = room.context().waitForEvent('page');
    await controls.getByRole('button', { name }).tap();
    const opened = await next;
    await opened.waitForURL(url => url.origin === origin, { timeout: 5000 });
    await opened.waitForLoadState();
    opened.setDefaultTimeout(5000);
    return opened;
  };
  const editor = await nextTab('Pin and choose event');
  assert.match(editor.url(), /\/cinematics\?scene=/, (await editor.locator('body').innerText()).slice(0, 300));
  const saved = store.library.savedRender(revised.id, revised.preview);
  assert.ok(saved);
  assert.equal(await editor.locator('[name=clip0]').inputValue(), saved.versionId);
  assert.equal(store.latestRevision(target).id, gameId);
  await editor.locator('[name=label]').fill('Signal after the lift');
  await editor.getByRole('button', { name: 'Save and play' }).tap();
  await editor.waitForURL(url => url.searchParams.has('revision'));
  const newId = store.latestRevision(target).id;
  assert.notEqual(newId, gameId);
  const { cinematic } = store.revisionWebBuild(target, newId).build;
  assert.equal(cinematic.cues[0].versionId, saved.versionId);
  assert.equal(cinematic.cues[0].scene.durationSeconds, revised.durationSeconds);
  await editor.close();
  assert.equal((await send(path, pin)).status, 303);
  assert.equal(store.library.videoSources(target).length, 1);
  assert.equal(store.latestRevision(target).id, newId);
  const revisionTab = await nextTab('Save private film revision');
  assert.equal(store.revisionPreview(project, store.latestRevision(project).id).media.sha256, revised.preview.sha256);
  await revisionTab.close();
  const retake = await directThirdTake({ room, path, store, project, send, packets, worker, runner, report, fit });
  const third = room.locator('[data-output=C]');
  await third.locator('summary').tap();
  await third.locator('select').selectOption(target + '/' + newId);
  const fieldsC = await third.locator('[name=game]').evaluate(el => Object.fromEntries(new FormData(el.form)));
  assert.equal(fieldsC.candidateId, retake.c.id);
  for (const tampered of [{ candidateId: report.id }, { renderId: revised.id }, { sha256: revised.preview.sha256 }]) {
    assert.equal((await send(path, { ...fieldsC, ...tampered })).status, 409);
  }
  assert.equal(store.library.videoSources(target).length, 1);
  const editorC = await nextTab('Pin and choose event', third);
  const savedC = store.library.savedRender(retake.c.renderId, { sha256: retake.c.sha256 });
  assert.equal(await editorC.locator('[name=clip0]').inputValue(), saved.versionId);
  await editorC.getByRole('button', { name: 'Try new cut here' }).tap();
  assert.equal(await editorC.locator('[name=clip0]').inputValue(), savedC.versionId);
  await editorC.locator('[name=label]').fill('Signal after a breath');
  await editorC.getByRole('button', { name: 'Save and play' }).tap();
  await editorC.waitForURL(url => url.searchParams.has('revision'));
  const updated = store.revisionWebBuild(target, store.latestRevision(target).id).build.cinematic;
  assert.equal(updated.cues[0].versionId, savedC.versionId);
  assert.equal(updated.cues[0].scene.durationSeconds, revised.durationSeconds);
  assert.equal(store.revisionWebBuild(target, newId).build.cinematic.cues[0].versionId, saved.versionId);
  await editorC.close();
  await room.close();
  await screen.bringToFront();
  return { report, fields, path, retake, gameProject: target, gameB: newId, gameC: store.latestRevision(target).id,
    event: updated.cues[0].event, pinC: savedC.versionId };
}

test('saved scenes keep placement identity across equal timings, timeouts and borrowed game clips', () => {
  const a = { media: 'one', sha256: 'same', discussion: 'first' };
  const b = { media: 'two', sha256: 'same', discussion: 'second' };
  const store = { missions: { savedSoundReview: (_, job) => ({ a, b })[job] } };
  const build = { playableFilm: { sourceRenders: ['a', 'b'] } };
  const source = (id, label) => ({ clip: 'media/' + id + '.mp4', sha256: 'same', label });
  const from = source('one', 'Inside'), to = source('two', 'Outside');
  const branches = [
    { reference: { fromId: 's1', toId: 's2' }, from, to },
    { reference: { fromId: 's1', toId: 's2', trigger: 'wait' }, from, to },
    { reference: { fromId: 's1', toId: 's3' }, from, to: source('one', 'Back inside') }
  ];
  assert.deepEqual(playableScenes(store, 'film', build, branches), [
    { review: a, labels: ['s1 · Inside', 's3 · Back inside'] },
    { review: b, labels: ['s2 · Outside'] }
  ]);
  to.sha256 = 'changed';
  assert.equal(playableScenes(store, 'film', build, branches).length, 1);
  build.playableFilm.sourceRenders = ['b'];
  assert.deepEqual(playableScenes(store, 'film', build, branches), []);
  const file = { path: 'gb-cinematics/clip-1.mp4', sha256: 'different' };
  const cue = { file: 'clip-1.mp4', versionId: 'library-cut', event: 'move-2', scene: {}, sha256: 'same' };
  const game = { cinematic: { cues: [cue], kind: 'guided' }, files: [file] };
  store.revisionWebBuild = () => ({ build: game });
  assert.equal(gameScreeningPath(store, 'game', 'revision', cue.event), undefined);
  file.sha256 = cue.sha256;
  assert.equal(gameScreeningPath(store, 'game', 'revision', 'move-20'), undefined);
  store.content = { gameSoundSource: () => ({ assetId: 'reel', versionId: cue.versionId }) };
  assert.deepEqual(gameScenes(store, 'game', game), [
    { event: 'move-2', label: 'move 2', missingPin: { assetId: 'reel', versionId: cue.versionId } }
  ]);
  assert.equal(gameScreeningPath(store, 'game', 'revision', cue.event), undefined);
});

async function makeSavedTeasers({ store, worker, runner, send, post, project, mediaRoot, session, playable, screen, origin }) {
  const { gameProject, gameC, event, retake: { c } } = session;
  store.missions.saveScope(gameProject, { workspace: await realpath(mediaRoot), mode: 'yolo',
    agentIds: [ffmpegSpecialist.id], actions: ['render'] });
  const base = id => '/studio/projects/' + id;
  const exports = [];
  for (const [owner, revision, key] of [[project, playable, 's2'], [gameProject, gameC, 'event-' + event]]) {
    const target = base(owner) + '/revisions/' + revision;
    const path = target + '/teasers/' + key;
    await screen.goto(origin + base(owner) + '/canvas?revision=' + revision);
    const first = await screen.getByRole('link', { name: /Make a teaser/ }).getAttribute('href');
    assert.ok(first.startsWith(target + '/teasers/'));
    await screen.goto(origin + first);
    if (owner === project) {
      const links = screen.getByRole('navigation', { name: 'Saved scenes' }).getByRole('link');
      assert.equal(await links.count(), 3);
      await screen.locator('a[href="' + path + '"]').tap();
    }
    await screen.getByRole('button', { name: 'Set end here' }).waitFor();
    assert.equal(screen.url(), origin + path);
    assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const form = await screen.locator('[data-trim]').evaluate(el => Object.fromEntries(new FormData(el)));
    const fields = { ...form, title: 'One second', end: '1', format: 'landscape' };
    assert.equal((await send(path + 'x')).status, 404);
    if (owner === project) assert.equal((await send(first, fields)).status, 409);
    else {
      const html = await screen.content();
      for (const secret of [project, c.note, c.id, c.renderId]) assert.ok(!html.includes(secret));
    }
    const source = await send(path + '/media');
    assert.equal(source.status, 200);
    const digest = createHash('sha256').update(new Uint8Array(await source.arrayBuffer())).digest('hex');
    const mission = await post(path, fields);
    assert.equal(await post(path, fields), mission);
    for (let i = 0; i < 3; i++) { await worker.tick(); await runner.stop(); }
    const result = store.missions.details(owner, mission.split('/').at(-1));
    assert.ok(result.complete, JSON.stringify(result.tasks.map(task => [task.run_state, task.last_error])));
    const id = result.tasks[0].delivery_id;
    const render = store.content.render(owner, id);
    assert.equal(render.playableTeaser.source.file.sha256, digest);
    assert.equal(render.playableTeaser.source.moment, key);
    assert.equal(render.width, 1280);
    assert.ok((await (await send(path)).text()).includes('teaser-' + id));
    if (owner === project) {
      assert.ok(!(await (await send(target + '/teaser')).text()).includes(id));
      assert.equal((await send(target + '/teaser/' + id + '/press', {})).status, 404);
      assert.equal((await send(first + '/' + id + '/press', {})).status, 409);
    }
    exports.push({ owner, revision, id });
  }
  return exports;
}

async function revisitSavedScenes({ session, project, screen, origin, movieB, movieC, playableB, playableC }) {
  const { gameProject, gameB, gameC, event, report, retake: { c, checked } } = session;
  const film = '/studio/projects/' + project;
  const game = '/studio/projects/' + gameProject;
  const route = game + '/revisions/' + gameC + '/scene-discussion?event=' + encodeURIComponent(event);
  const page = await screen.context().browser().newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  page.setDefaultTimeout(7000);
  const history = page.locator('#lc-scenes');
  const handoff = page.locator('[data-scene-chat]');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const open = async (base, revision) => {
    const response = await page.goto(origin + base + '/canvas?revision=' + revision);
    assert.equal(response.status(), 200, (await page.locator('body').innerText()).slice(0, 280));
    await history.waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  };
  const follow = async (label, id, take) => {
    const link = page.getByRole('link', { name: label });
    await link.scrollIntoViewIfNeeded();
    const [other] = await Promise.all([page.context().waitForEvent('page', { timeout: 8000 }), link.tap()]);
    try {
      await other.waitForURL(url => url.pathname === session.path && url.searchParams.get('discussion') === id, { timeout: 8000 });
      await other.locator('[data-take=' + take + '][aria-pressed=true]').waitFor({ timeout: 5000 });
    } finally { await other.close(); }
  };
  try {
    const request = path => page.request.get(origin + path, { maxRedirects: 0 });
    assert.equal((await request(route)).headers().location, '/studio/sign-in');
    const auth = await page.request.post(origin + '/studio/sign-in', {
      form: { key: 'guided-specialists-fixture' }, headers: { Origin: origin }, maxRedirects: 0 });
    assert.equal(auth.status(), 303);
    assert.equal((await request(route + '&event=other')).status(), 400);
    assert.equal((await request(route.replace('event=', 'event=wrong'))).status(), 409);
    assert.equal((await request(route.replace(gameProject, project))).status(), 404);
    for (const revision of [movieB, playableB]) {
      await open(film, revision);
      assert.equal(await history.locator('.lc-take').textContent().then(text => text[0]), 'B');
      assert.ok(!(await history.innerText()).includes(c.note));
      assert.ok((await history.locator('.lc-scene-actions a').getAttribute('href')).includes(report.id));
    }
    await open(film, movieC);
    assert.ok((await history.innerText()).includes(c.contributor));
    const video = page.locator('video.review-video');
    await page.waitForFunction(() => document.querySelector('video.review-video').readyState > 0);
    await page.locator('#lc-text').fill('Keep this unsent note.');
    await history.getByRole('button', { name: 'Replay cue' }).tap();
    await page.waitForFunction(() => {
      const v = document.querySelector('video.review-video');
      return !v.paused && v.readyState >= 3 && !v.seeking && v.played.length > 0;
    });
    const position = await video.evaluate(v => { v.pause(); return v.currentTime; });
    assert.ok(position >= Math.max(0, c.startsAt - .76));
    await history.getByRole('button', { name: 'Read handoff' }).tap();
    assert.equal(await handoff.locator('.prose').innerText(), c.note);
    for (const step of session.retake.result.checks.slice(0, 2)) {
      assert.ok((await handoff.innerText()).includes(step.answer));
    }
    await handoff.locator('summary').filter({ hasText: 'C gives the audience' }).tap();
    assert.ok((await handoff.innerText()).includes(checked.checks[2].answer));
    await follow(/Read all replies/, checked.id, 'C');
    await page.getByRole('button', { name: 'Project chat', exact: true }).tap();
    assert.equal(await video.evaluate(v => v.currentTime), position);
    assert.equal(await page.locator('#lc-text').inputValue(), 'Keep this unsent note.');
    await open(film, playableC);
    assert.ok((await history.innerText()).includes(c.check));
    const player = page.frameLocator('iframe.web-player');
    await player.locator('#start-film').tap();
    await player.locator('video').evaluate(async video => { await video.play(); video.pause(); });
    const before = await player.locator('video').evaluate(video => video.currentTime);
    await history.getByRole('button', { name: 'Read handoff' }).tap();
    assert.equal(await handoff.locator('.prose').innerText(), c.note);
    assert.ok(await player.locator('#start-film').isHidden());
    assert.equal(await player.locator('video').evaluate(video => video.currentTime), before);
    await follow(/Continue in the screening room/, c.id, 'C');
    await follow(/Compare with the crew/, c.id, 'C');
    await open(game, gameB);
    await follow(/Open original screening/, report.id, 'B');
    await open(game, gameC);
    const html = await page.content();
    for (const secret of [project, c.note, c.id, c.renderId, checked.id]) assert.ok(!html.includes(secret), 'Private source leaked');
    await follow(/Open original screening/, c.id, 'C');
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}

test('one idea stages a playable choice and a standalone movie without supplied footage', { timeout: 600_000 }, async t => {
  const packets = [], recovery = {};
  const model = process.env.GAMEBRAIN_TEST_PLAN_STAGE_OPENBOT;
  const transport = process.env.GAMEBRAIN_TEST_PLAN_STAGE_TRANSPORT === '1';
  if (transport && !model) t.diagnostic('Native OpenBot transport with scripted specialist replies.');
  const guide = guideFixture('interactive', false, true, packets);
  const fixture = { ...guide, async complete(request) {
    if (request.format?.properties?.cueFrame || request.format?.properties?.recordProposal) {
      const frames = request.format.properties.cueFrame?.enum;
      const value = frames ? { cueFrame: frames.at(-1), listeningCheck: 2 } : { recordProposal: 2 };
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(value) } };
    }
    if (request.format?.properties?.soundCheck) {
      const result = request.format.properties.firstTake ? { soundCheck: 2, firstTake: 'B' } : { soundCheck: 1 };
      return { complete: true, message: { role: 'assistant', content: JSON.stringify(result) } };
    }
    if (!request.format?.properties?.shot3) return guide.complete(request);
    return stageTeamReply(request);
  } };
  const { store, post, send, worker, runner, origin, screen, mediaRoot, webBuilds } =
    await crewStudio(t, { model, delegate: true, fixture, packets, recovery, transport });
  const briefId = randomUUID();
  const brief = 'The lift stops between floors. Ring the bell to see sunrise. Wait without input for a moonlit platform. Keep both endings.';
  const room = await post('/studio/idea/explore', { requestId: briefId, brief });
  const project = room.split('/')[3], base = '/studio/projects/' + project;
  const film = base + '/content/playable-film';
  const details = path => store.missions.details(project, path.split('/').at(-1));
  const approve = async path => {
    const draft = details(path);
    assert.equal(draft.state, 'draft');
    await post(path + '/authorize', { mode: 'mission', reviewed: draft.reviewKey });
    for (let i = 0; i < draft.tasks.length * 2; i++) { await worker.tick(); await runner.stop(); }
    const fresh = details(path);
    assert.ok(fresh.complete, JSON.stringify(fresh.tasks.map(task => [task.run_state, task.last_error, task.answer])));
    return fresh;
  };
  await post(room, { intent: 'choose', briefId, direction: 'interactive', title: 'Night shift', creator: 'Studio', description: 'A ride.' });
  await post(room, { intent: 'team', requestId: store.studioIdea(project).plan_id, scopeId: '', mode: 'mission' });
  const discussion = base + '/missions/' + store.studioIdea(project).plan_mission;
  const lead = (await approve(discussion)).tasks.at(-1);
  const pick = discussion + '/tasks/' + lead.id + '/proposal';
  const proposal = await post(pick, { option: '1' });
  const id = proposal.split('/').at(-1), path = film + '/stage/' + id;
  const plan = store.missions.playableProposal(project, id);
  assert.ok((await (await send(room)).text()).includes(path));
  assert.ok((await (await send(proposal)).text()).includes(path));
  assert.equal((await send(film + '/stage/' + lead.id)).status, 404);
  await approve(proposal);
  const scopeId = store.missions.scope(project).id;
  const ask = { intent: 'team', scopeId, requestId: randomUUID() };
  assert.equal((await send(path, { ...ask, scopeId: randomUUID() })).status, 409);
  const team = await post(path, ask);
  assert.equal(await post(path, ask), team);
  assert.equal(store.missions.planStage(project, id).shots, undefined);
  const result = await approve(team);
  assert.deepEqual(result.tasks.map(task => task.specialist), ['Storyboard Artist', 'Editor']);
  assert.ok(JSON.stringify(packets.at(-1).priorHandoff).includes('shot1'));
  const study = store.missions.planStage(project, id);
  assert.equal(study.shots.length, 3);
  if (model) {
    assert.equal(result.tasks[1].model_provider, 'OpenBot transport / Ollama');
    t.diagnostic(JSON.stringify({ choices: plan.choices, team: study.team, shots: study.shots }));
  } else assert.equal(study.shots[2].scene, 'arrival');
  assert.equal((await send(path + '?mission=' + id)).status, 409);
  assert.equal((await send(film + '?fromPlan=' + id + '&stage=' + study.id)).status, 409);
  const original = await (await send(path)).text();
  assert.ok(original.includes('Storyboard Artist') && original.includes('Editor'));
  assert.equal(store.library.projectAssets(project).length, 0);
  const make = { intent: 'scenes', teamId: study.id, scopeId, requestId: randomUUID() };
  for (const [i, shot] of study.shots.entries()) {
    for (const [key, value] of Object.entries(shot)) make[key + i] = String(value);
    make['seconds' + i] = '2';
  }
  assert.equal((await send(path, make)).status, 409);
  if (!screen || !renderEnabled) {
    const permissions = store.missions.scope(project);
    const automatic = store.missions.saveScope(project, { ...permissions, agentIds: permissions.agents, mode: 'yolo' });
    const another = { ...ask, requestId: randomUUID(), scopeId: automatic };
    const ready = await post(path, another);
    assert.equal(details(ready).state, 'ready');
    assert.equal(await post(path, another), ready);
    assert.equal((await send(path, { ...make, scopeId: automatic })).status, 409);
    return;
  }
  const errors = [];
  screen.on('pageerror', e => errors.push(e.message));
  const mobile = async () => assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await screen.goto(origin + team);
  await screen.getByRole('link', { name: 'Return to rehearsal' }).tap();
  await screen.locator('[data-select="0"][aria-current]').waitFor();
  await mobile();
  const stage = screen.locator('.fork-monitor');
  const choose = index => stage.locator('[data-choice="' + index + '"]');
  const play = () => stage.locator('[data-play]').tap();
  const waitScene = i => screen.locator('.fork-monitor[data-scene="' + i + '"]').waitFor({ timeout: 11000 });
  const watch = screen.locator('[data-watch="2"]');
  await watch.tap();
  await screen.locator('[data-pause]').tap();
  await stage.getByText('Paused', { exact: true }).waitFor();
  await screen.locator('[data-pause]').tap();
  await waitScene(2);
  assert.equal(await choose(1).isVisible(), false);
  await screen.locator('[data-stop]').tap();
  await screen.locator('[name=sound0]').selectOption('clock');
  await screen.locator('[name=cue0]').selectOption('start');
  await screen.locator('[data-shot="0"] [data-shift]').tap();
  assert.equal(await screen.locator('[name=cue0]').inputValue(), 'late');
  assert.match(await stage.locator('[data-status]').textContent(), /Ticking · Last 0.75 s/);
  const compare = screen.locator('dialog.sound-audition');
  const audition = screen.locator('[data-shot="0"] [data-audition]');
  await screen.locator('[data-pause]').tap();
  const position = await stage.locator('[data-time]').textContent();
  await audition.tap();
  await compare.locator('[data-pair]').tap();
  await compare.locator('[data-pause]').tap();
  await compare.locator('input[type=range]').fill('1.25');
  assert.equal(await compare.locator('[data-now]').textContent(), '1.25 s');
  await compare.locator('[data-pair]').tap();
  await compare.locator('[data-listen=B][aria-pressed=true]').waitFor({ timeout: 10000 });
  assert.match(await compare.locator('[data-crew]').textContent(), /Editor/);
  await compare.getByRole('button', { name: 'Keep A' }).tap();
  assert.equal(await stage.locator('[data-time]').textContent(), position);
  assert.equal(await screen.locator('[name=cue0]').inputValue(), 'late');
  await audition.tap();
  await compare.locator('[data-context]').selectOption('1');
  await compare.locator('[data-cue]').selectOption('middle');
  await compare.getByRole('button', { name: 'Use B in rehearsal' }).tap();
  assert.equal(await stage.locator('[data-time]').textContent(), position);
  assert.equal(await screen.locator('[name=cue0]').inputValue(), 'middle');
  await screen.locator('[name=cue0]').selectOption('late');
  for (let i = 0; i < 3; i++) {
    await screen.locator('[data-select="' + i + '"]').tap();
    await screen.locator('[name=seconds' + i + ']').selectOption('2');
  }
  const manual = plan.waitChoice === 1 ? 2 : 1;
  await screen.locator('[data-select="0"]').tap();
  await play();
  await choose(manual).tap();
  if (plan.mode === 'during' && plan.waitChoice) {
    await screen.locator('[data-pause]').tap();
    const frozen = await stage.locator('[data-time]').textContent();
    await audition.tap();
    await compare.getByRole('button', { name: 'Close' }).tap();
    assert.equal(await choose(manual).getAttribute('aria-pressed'), 'true');
    assert.equal(await stage.locator('[data-time]').textContent(), frozen);
    await screen.locator('[data-pause]').tap();
  }
  await waitScene(manual);
  if (plan.waitChoice) {
    await play();
    await waitScene(plan.waitChoice);
    await screen.locator('[data-untimed]').check();
    await play();
    await choose(manual).waitFor();
    await waitScene(0);
    await choose(manual).tap();
    await waitScene(manual);
  }
  assert.equal(store.content.renders(project).length, 0);
  await screen.locator('.production-access button[name=allow]').tap();
  await screen.waitForURL(origin + path + '?mission=' + study.id);
  await screen.locator('[data-select="0"][aria-current]').waitFor();
  assert.equal(await screen.locator('[name=cue0]').inputValue(), 'late');
  assert.equal(await screen.locator('[name=seconds0]').inputValue(), '2');
  assert.equal((await send(path, make)).status, 409);
  make.scopeId = store.missions.scope(project).id;
  make.sound0 = 'clock';
  make.cue0 = 'late';
  make.requestId = await screen.locator('#direct-shots [name=requestId]').inputValue();
  assert.equal((await send(path, { ...make, teamId: id })).status, 409);
  assert.equal((await send(path, { ...make, cue0: 'nope' })).status, 400);
  await screen.locator('button[value=scenes]').tap();
  await screen.waitForURL('**/missions/*');
  const recording = new URL(screen.url()).pathname;
  assert.equal(await post(path, make), recording);
  assert.equal((await send(path, { ...make, cue0: 'start' })).status, 409);
  assert.equal(details(recording).tasks.length, 3);
  assert.equal(store.content.renders(project).length, 0);
  await approve(recording);
  const scenes = store.missions.planStage(project, id);
  assert.deepEqual(scenes.team, study.team);
  assert.deepEqual(scenes.renders.map(r => r.title), [plan.opening, ...plan.choices.map(c => c.outcome)]);
  assert.equal(scenes.renders[0].stageShots[0].cue, 'late');
  assert.deepEqual(store.missions.planStage(project, id, study.id).shots, study.shots);
  const open = film + '?fromPlan=' + id + '&stage=' + scenes.id;
  await screen.goto(origin + recording);
  await screen.getByRole('link', { name: 'Return to rehearsal' }).tap();
  await screen.locator('#screening video').first().waitFor();
  const crewLink = screen.getByRole('link', { name: 'Reopen crew rehearsal' });
  assert.equal(await crewLink.getAttribute('href'), path + '?mission=' + study.id);
  assert.equal(await screen.locator('[data-lesson]').textContent(), 'Editor · ' + study.team.editor);
  if (!model) assert.match(await screen.getByText('Your changes from the crew’s take').locator('..').textContent(), /Last 0.75 s/);
  await mobile();
  await screen.getByRole('link', { name: 'Review in playable film editor' }).tap();
  await screen.waitForURL(origin + open);
  assert.ok(!store.playableFilms.draft(project));
  for (const [i, render] of scenes.renders.entries()) {
    assert.equal(await screen.locator('[name=scene-s' + (i + 1) + '-render]').inputValue(), render.id);
  }
  await screen.locator('[name=revision]').fill('First playable render');
  await screen.getByRole('button', { name: 'Create private revision' }).tap();
  await screen.waitForURL('**/play');
  const game = store.latestRevision(project).id;
  await screen.locator('[data-capture]').waitFor();
  const frame = screen.frameLocator('iframe.web-player');
  await frame.locator('#start-film').tap();
  await frame.getByRole('button', { name: plan.choices[manual - 1].action, exact: true }).tap();
  await frame.locator('#screen[data-scene=s' + (manual + 1) + ']').waitFor();
  await screen.locator('[data-note]').waitFor();
  const kept = store.playableFilms.draft(project);
  await screen.goto(origin + path);
  await screen.locator('button[value=second]').tap();
  await screen.waitForURL('**/missions/*');
  const linear = new URL(screen.url()).pathname;
  assert.equal(details(linear).tasks.length, 1);
  await approve(linear);
  const movie = store.missions.planStage(project, id);
  assert.deepEqual(movie.team, study.team);
  assert.deepEqual(movie.renders[0].stageShots, [scenes.shots[0], scenes.shots[2]]);
  assert.equal(movie.renders[0].durationSeconds, 4);
  await screen.reload();
  await screen.getByRole('link', { name: 'Return to rehearsal' }).tap();
  await screen.locator('#screening video').evaluate(video => video.play());
  await screen.waitForFunction(() => document.querySelector('#screening video').currentTime > 2);
  await screen.getByRole('button', { name: 'Save private film revision' }).tap();
  await screen.waitForURL(url => !url.pathname.includes('/stage/'));
  const revision = store.latestRevision(project).id;
  assert.equal(store.revisionPreview(project, revision).media.sha256, movie.renders[0].preview.sha256);
  assert.deepEqual(store.playableFilms.draft(project), kept);
  const sound = film + '/sound/' + scenes.renders[0].id;
  assert.equal((await send(film + '/sound/' + movie.renders[0].id)).status, 409);
  const source = await (await send(sound)).json();
  assert.equal(source.mode, 'mission');
  assert.equal(source.editor, study.team.editor);
  const retime = { intent: 'sound', requestId: source.requestIds.start, scopeId: source.scopeId, cue: 'start' };
  assert.equal((await send(sound, { ...retime, scopeId: randomUUID() })).status, 409);
  assert.equal((await send(sound, { ...retime, cue: 'late' })).status, 400);
  assert.equal((await send(sound, { ...retime, cue: 'constructor' })).status, 400);
  assert.equal((await send(sound + '?mission=' + movie.id)).status, 409);
  const other = await post('/studio/idea/explore', { requestId: randomUUID(), brief: 'Other project.' });
  assert.equal((await send(sound.replace(project, other.split('/')[3]))).status, 404);

  await screen.goto(origin + film);
  const opening = screen.locator('[data-film-scene=s1]'), render = screen.locator('[name=scene-s1-render]');
  const echo = screen.locator('[name=scene-s2-render]');
  await echo.selectOption(scenes.renders[0].id);
  await screen.locator('[name=scene-s1-choice-0]').fill('Call upstairs');
  await screen.locator('[name=notes]').fill('Keep my private draft note.');
  await opening.locator('[data-audition]').tap();
  await compare.getByRole('button', { name: 'Draft render of B' }).waitFor();
  assert.equal(await compare.locator('[data-context] option').count(), 3);
  await compare.locator('[data-pair]').tap();
  await compare.locator('[data-listen=B][aria-pressed=true]').waitFor();
  await mobile();
  const posted = screen.waitForRequest(req => req.method() === 'POST' && req.url() === origin + sound);
  await compare.getByRole('button', { name: 'Draft render of B' }).tap();
  await compare.getByRole('button', { name: 'Approve one render' }).waitFor();
  const fields = Object.fromEntries(new URLSearchParams((await posted).postData()));
  const draft = await (await send(sound, fields)).json();
  assert.equal(draft.state, 'draft');
  assert.equal((await send(sound + '?mission=' + draft.id + '&download=1')).status, 409);
  assert.equal((await send(sound + '/room/' + draft.id)).status, 409);
  assert.ok(draft.reviewKey);
  assert.equal((await send(sound, { ...fields, cue: 'middle' })).status, 409);
  const confirm = { intent: 'approve', missionId: draft.id, reviewed: draft.reviewKey };
  assert.equal((await send(sound, { ...confirm, reviewed: 'old' })).status, 409);
  assert.equal(store.content.renders(project).length, 4);
  await compare.getByRole('button', { name: 'Approve one render' }).tap();
  await compare.getByRole('button', { name: 'Check render' }).waitFor();
  assert.equal((await send(sound, confirm)).status, 409);
  await compare.getByRole('button', { name: 'Close' }).tap();
  for (let i = 0; i < 2; i++) { await worker.tick(); await runner.stop(); }
  const take = await (await send(sound + '?mission=' + draft.id)).json();
  assert.ok(take.recording, JSON.stringify(details(base + '/missions/' + draft.id).tasks.map(task =>
    [task.run_state, task.last_error, task.answer])));
  const revised = store.content.render(project, take.recording.id);
  assert.deepEqual(revised.stageShots, [{ ...scenes.shots[0], cue: 'start' }]);
  const fingerprints = async item => {
    const file = join(mediaRoot, item.id + '.mp4');
    const response = await send(base + '/content/renders/' + item.id + '/preview');
    await writeFile(file, Buffer.from(await response.arrayBuffer()));
    const { stdout } = await promisify(execFile)(executable, ['-nostdin', '-v', 'error', '-i', file, '-map', '0:v:0',
      '-map', '0:a:0', '-c', 'copy', '-f', 'streamhash', '-hash', 'sha256', '-'], { windowsHide: true });
    return stdout.trim().split(/\r?\n/);
  };
  const [oldVideo, oldAudio] = await fingerprints(scenes.renders[0]);
  const [video, audio] = await fingerprints(revised);
  assert.match(video, /v,SHA256/);
  assert.match(audio, /a,SHA256/);
  assert.equal(video, oldVideo);
  assert.notEqual(audio, oldAudio);
  assert.deepEqual(store.playableFilms.draft(project), kept);
  await opening.locator('[data-audition]').tap();
  await compare.locator('video').evaluate(v => v.play());
  const session = await trySoundRoom({ compare, screen, send, origin, store, worker, runner, packets, mediaRoot, project, other,
    sound, draft, revised, errors, webBuilds });
  const { c, result: direction, checked } = session.retake;
  const third = store.content.render(project, c.renderId);
  if (transport || model) {
    for (const id of [direction.id, checked.id]) {
      const crew = store.missions.details(project, id).tasks.slice(0, 3);
      assert.ok(crew.every(task => task.model_provider === 'OpenBot transport / Ollama'));
    }
  }
  assert.deepEqual(await (await send(session.path + '?recordings=1')).json(), [c]);
  const [thirdVideo, thirdAudio] = await fingerprints(third);
  assert.equal(thirdVideo, oldVideo);
  assert.notEqual(thirdAudio, audio);
  assert.notEqual(thirdAudio, oldAudio);
  assert.equal((await send(session.path + '?listen=1&candidate=' + draft.id)).status, 409);
  const triple = await (await send(session.path + '?listen=1&candidate=' + c.id)).text();
  for (const sensitive of [project, draft.id, brief, c.note, c.id, '/studio/', origin]) assert.ok(!triple.includes(sensitive));
  const tripleFile = join(mediaRoot, 'three-takes.html');
  await writeFile(tripleFile, triple);
  const file = join(mediaRoot, 'sound-comparison.html');
  const downloaded = screen.waitForEvent('download');
  await compare.getByRole('link', { name: 'Download offline A/B comparison' }).tap();
  await (await downloaded).saveAs(file);
  const contents = await readFile(file, 'utf8');
  for (const privateText of [project, draft.id, brief, 'Call upstairs', study.team.editor, '/studio/', origin]) {
    assert.ok(!contents.includes(privateText));
  }
  const offline = await screen.context().browser().newPage({ offline: true, viewport: { width: 375, height: 812 } });
  try {
    offline.on('pageerror', error => errors.push(error.message));
    offline.on('request', req => { if (/^https?:/u.test(req.url())) errors.push('Unexpected network request'); });
    await offline.goto(pathToFileURL(file).href);
    assert.equal(await offline.locator('details').evaluate(el => el.open), false);
    await offline.getByRole('button', { name: 'Play A then B' }).click();
    await offline.waitForFunction(() => document.querySelectorAll('video')[1].ended, null, { timeout: 20000 });
    assert.ok(await offline.locator('video').evaluateAll(clips => clips.every(v => v.ended && !v.error && v.videoWidth === 1280)));
    await offline.getByText('Reveal the change', { exact: true }).click();
    assert.ok(await offline.locator('details p').first().isVisible());
    assert.ok(await offline.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await offline.goto(pathToFileURL(tripleFile).href);
    await offline.getByRole('button', { name: 'Play A, B and C' }).click();
    await offline.waitForFunction(() => document.querySelectorAll('video')[2].ended, null, { timeout: 26000 });
    assert.ok(await offline.locator('video').evaluateAll(clips => clips.every(v => v.ended && !v.error)));
    await offline.getByText('Reveal the change', { exact: true }).click();
    assert.ok((await offline.locator('details').innerText()).includes('C starts at ' + c.startsAt.toFixed(2)));
    assert.ok(await offline.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  } finally { await offline.close(); }
  await compare.getByRole('button', { name: 'Use B in this scene' }).tap();
  assert.equal(await render.inputValue(), revised.id);
  assert.equal(await echo.inputValue(), scenes.renders[0].id);
  await opening.locator('[data-undo-sound]').tap();
  assert.equal(await render.inputValue(), scenes.renders[0].id);
  await opening.locator('[data-audition]').tap();
  await compare.getByRole('button', { name: 'Use B in this scene' }).tap();
  assert.equal(await screen.locator('[name=scene-s1-choice-0]').inputValue(), 'Call upstairs');
  assert.equal(await screen.locator('[name=notes]').inputValue(), 'Keep my private draft note.');
  assert.deepEqual(store.playableFilms.draft(project), kept);
  await echo.selectOption(scenes.renders[1].id);
  await screen.locator('[name=revision]').fill('Listen for an earlier tick');
  await screen.getByRole('button', { name: 'Create private revision' }).tap();
  await screen.waitForURL('**/play');
  const newGame = store.latestRevision(project).id;
  assert.notEqual(newGame, game);
  const changed = store.playableFilms.draft(project);
  assert.equal(changed.scenes[0].renderId, revised.id);
  assert.deepEqual(changed.scenes[0].timing, kept.scenes[0].timing);
  assert.deepEqual(changed.scenes.slice(1), kept.scenes.slice(1));
  const grant = store.missions.scope(project);
  const automatic = store.missions.saveScope(project, { ...grant, agentIds: grant.agents, mode: 'yolo' });
  const redoPath = film + '/sound/' + revised.id;
  await screen.goto(origin + film);
  await opening.locator('[data-audition]').tap();
  await compare.getByRole('button', { name: 'Render B now' }).waitFor();
  await compare.locator('[data-cue]').selectOption('middle');
  const running = screen.waitForResponse(res => res.request().method() === 'POST' && res.url() === origin + redoPath);
  await compare.getByRole('button', { name: 'Render B now' }).tap();
  const launched = await running, job = await launched.json();
  const retry = Object.fromEntries(new URLSearchParams(launched.request().postData()));
  assert.equal(retry.scopeId, automatic);
  assert.equal(job.state, 'ready');
  assert.equal(job.reviewKey, undefined);
  assert.equal((await (await send(redoPath, retry)).json()).id, job.id);
  assert.equal((await send(sound + '?mission=' + job.id)).status, 409);
  assert.equal((await send(redoPath, { ...retry, cue: 'late' })).status, 409);
  for (let i = 0; i < 2; i++) { await worker.tick(); await runner.stop(); }
  await compare.getByRole('button', { name: 'Use B in this scene' }).waitFor({ timeout: 10000 });
  const auditioned = await (await send(redoPath + '?mission=' + job.id)).json();
  assert.equal(auditioned.cue, 'middle');
  assert.equal(store.content.render(project, auditioned.recording.id).stageShots[0].cue, 'middle');
  await compare.getByRole('button', { name: 'Keep A' }).tap();
  assert.equal(await render.inputValue(), revised.id);
  assert.deepEqual(store.playableFilms.draft(project), changed);
  await render.selectOption(scenes.renders[0].id);
  await echo.selectOption(scenes.renders[0].id);
  await opening.locator('[data-audition]').tap();
  const playC = compare.locator('[data-listen=C]');
  await playC.tap();
  assert.ok((await compare.locator('[data-pass]').textContent()).startsWith('C '));
  assert.equal(await compare.locator('[data-versions] > p').textContent(), c.contributor + ' · ' + c.check);
  assert.equal(await compare.locator('[data-versions] details').evaluate(el => el.open), false);
  await compare.locator('[data-pause]').tap();
  const cursorC = await compare.locator('[type=range]').inputValue();
  await compare.locator('[data-versions] summary').tap();
  assert.ok((await compare.locator('[data-versions] details').innerText()).includes(c.note));
  assert.equal(await compare.locator('[type=range]').inputValue(), cursorC);
  assert.ok(await compare.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth));
  await compare.getByRole('button', { name: 'Use C in this scene' }).tap();
  assert.equal(await render.inputValue(), third.id);
  assert.equal(await echo.inputValue(), scenes.renders[0].id);
  await opening.locator('[data-undo-sound]').tap();
  assert.equal(await render.inputValue(), scenes.renders[0].id);
  await opening.locator('[data-audition]').tap();
  await compare.getByRole('button', { name: 'Use C in this scene' }).tap();
  await echo.selectOption(scenes.renders[1].id);
  assert.deepEqual(store.playableFilms.draft(project), changed);
  await screen.locator('[name=revision]').fill('Give the audience a moment');
  await screen.getByRole('button', { name: 'Create private revision' }).tap();
  await screen.waitForURL('**/play');
  const directedGame = store.latestRevision(project).id;
  const directed = store.playableFilms.draft(project);
  assert.notEqual(directedGame, newGame);
  assert.equal(directed.scenes[0].renderId, c.renderId);
  assert.deepEqual(directed.scenes.slice(1), changed.scenes.slice(1));
  assert.deepEqual(directed.scenes[0].timing, changed.scenes[0].timing);
  assert.equal(store.catalog().length, 0);
  assert.deepEqual(errors, []);
  // Render the teasers before queueing the retry checks. The transport and
  // live-model runs intentionally leave those extra sound missions unsent.
  const teasers = await makeSavedTeasers({ store, worker, runner, send, post, project, mediaRoot, session, playable: directedGame, screen, origin });
  const autoFields = { ...session.fields, requestId: randomUUID(), scopeId: automatic };
  const next = await (await send(session.path, autoFields)).json();
  assert.equal(next.state, 'ready');
  assert.equal(next.reviewKey, undefined);
  assert.equal((await (await send(session.path, autoFields)).json()).id, next.id);
  const automaticRetake = { ...session.retake.fields, requestId: randomUUID(), scopeId: automatic };
  const started = await (await send(session.path, automaticRetake)).json();
  assert.equal(started.state, 'ready');
  assert.equal(started.reviewKey, undefined);
  assert.equal((await (await send(session.path, automaticRetake)).json()).id, started.id);
  if (!model && !transport) {
    // A second direction can lead to the same timing. The creator must be
    // able to reopen either handoff without silently replacing an earlier one.
    for (let i = 0; i < 16; i++) { await worker.tick(); await runner.stop(); }
    const versions = await (await send(session.path + '?recordings=1')).json();
    assert.deepEqual(versions.map(item => item.id), [started.id, c.id]);
    await screen.goto(origin + film);
    await render.selectOption(scenes.renders[0].id);
    await opening.locator('[data-audition]').tap();
    const which = compare.getByLabel('Which take C?');
    await which.waitFor();
    assert.ok(await playC.isHidden());
    await which.selectOption(started.id);
    assert.ok(await playC.isVisible());
    await which.selectOption(c.id);
    await compare.getByRole('button', { name: 'Use C in this scene' }).tap();
    assert.equal(await render.inputValue(), c.renderId);
    assert.deepEqual(store.playableFilms.draft(project), directed);
  }
  const movieB = store.content.render(project, revised.id).revision_id;
  await post(base + '/revisions', { destination: 'watch', label: 'Between floors · Breathing room',
    notes: 'Keep the clock still for a moment.', filmRenderId: c.renderId });
  const movieC = store.latestRevision(project).id;
  await revisitSavedScenes({ session, project, screen, origin, movieB, movieC, playableB: newGame, playableC: directedGame });
  for (const review of [direction, checked]) review.candidate.revisionId = movieC;
  recovery.verify = async (restored, builds, state) => {
    assert.deepEqual(restored.playableFilms.draft(project), directed);
    const interactive = restored.revisionWebBuild(project, directedGame).build;
    for (const { owner, revision, id } of teasers) {
      const render = restored.content.render(owner, id);
      assert.equal(render.playableTeaser.revisionId, revision);
      await createReviewMedia({ storageDirectory: join(state, 'review-media') }).verify(render.preview);
    }
    await builds.verify(interactive);
    const paths = await filmOutcomes(interactive, builds);
    const [scene] = playableScenes(restored, project, interactive, paths);
    assert.equal(scene.review.discussion, c.id);
    assert.equal(scene.review.threads[0].id, checked.id);
    assert.equal(scene.labels.length, 1);
    assert.equal(filmScene(restored, project, movieC)[0].review.discussion, c.id);
    assert.equal(filmScene(restored, project, movieB)[0].review.discussion, session.report.id);
    const { gameProject, gameC, event, pinC } = session;
    const source = () => gameScreeningPath(restored, gameProject, gameC, event);
    const gameBuild = restored.revisionWebBuild(gameProject, gameC).build;
    assert.equal(source(), session.path + '?take=C&discussion=' + c.id);
    restored.library.unpin(gameProject, pinC);
    assert.equal(source(), undefined);
    const [missing] = gameScenes(restored, gameProject, gameBuild);
    assert.equal(missing.missingPin.versionId, pinC);
    await builds.verify(gameBuild);
    restored.library.pin(gameProject, missing.missingPin.assetId, pinC);
    assert.equal(source(), session.path + '?take=C&discussion=' + c.id);
    assert.deepEqual(restored.missions.soundDiscussion(project, scenes.renders[0].id, draft.id, c.id), direction);
    assert.deepEqual(restored.missions.soundDiscussion(project, scenes.renders[0].id, draft.id, checked.id), checked);
    assert.deepEqual(restored.missions.soundDiscussion(project, scenes.renders[0].id, draft.id, session.report.id), session.report);
    assert.deepEqual(restored.missions.stageSoundSource(project, revised.id).crew, study.team);
    assert.deepEqual(restored.missions.stageSoundTake(project, scenes.renders[0].id, draft.id), take);
    await builds.verify(restored.revisionWebBuild(project, newGame).build);
    assert.deepEqual(restored.missions.planStage(project, id, scenes.id).shots, scenes.shots);
    assert.deepEqual(restored.missions.planStage(project, id, movie.id).team, study.team);
    const media = createReviewMedia({ storageDirectory: join(state, 'review-media') });
    await media.verify(restored.revisionPreview(project, revision).media);
    const { build } = restored.revisionWebBuild(project, game);
    await builds.verify(build);
    assert.equal(restored.playableFilms.origin(project, game).id, id);
  };
});

test('one idea follows the selected playable plan through a real choice, silence and a restored revision', { timeout: 600_000 }, async t => {
  const packets = [], recovery = {};
  const model = process.env.GAMEBRAIN_TEST_PATHS_OPENBOT;
  const fixture = guideFixture('interactive', false, true, packets);
  const { store, post, send, worker, runner, mediaRoot, origin, screen } =
    await crewStudio(t, { model, delegate: true, fixture, packets, recovery,
      transport: process.env.GAMEBRAIN_TEST_REVIEW_TRANSPORT === '1' });
  const briefId = randomUUID();
  const brief = 'The lift stops. Ring the bell to reveal sunrise or do nothing to reach a moonlit platform. No other input.';
  const room = await post('/studio/idea/explore', { requestId: briefId, brief });
  const project = room.split('/')[3];
  const base = room.slice(0, -5);
  const editor = base + '/content/playable-film';
  const approve = async path => {
    const details = () => store.missions.details(project, path.split('/').at(-1));
    await post(path + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
    const count = details().tasks.length;
    for (let i = 0; i < count * 2; i++) { await worker.tick(); await runner.stop(); }
    assert.ok(details().complete, JSON.stringify(details().tasks.map(task => [task.run_state, task.last_error])));
    return details().tasks.at(-1);
  };
  await post(room, { intent: 'choose', briefId, direction: 'interactive', title: 'Night shift', creator: 'Studio', description: 'The lift.' });
  await post(room, { intent: 'team', requestId: store.studioIdea(project).plan_id, scopeId: '', mode: 'mission' });
  const discussion = base + '/missions/' + store.studioIdea(project).plan_mission;
  const lead = await approve(discussion);
  const choose = option => post(discussion + '/tasks/' + lead.id + '/proposal', { option });
  const mission = await choose('0');
  const id = mission.split('/').at(-1);
  const plan = store.missions.playableProposal(project, id);
  const staged = editor + '?fromPlan=' + id;
  const progress = async () => (await send(room)).text();
  assert.ok((await progress()).includes(staged));
  assert.ok(plan.waitChoice, JSON.stringify(plan.choices));
  const timed = plan.waitChoice - 1, manual = 1 - timed;
  const fields = { intent: 'save', version: '0', title: 'Between floors', opening: 's1', 'scene-s1-label': plan.opening,
    'scene-s1-wait': String(plan.waitChoice), 'scene-s1-seconds': '2', 'scene-s1-timing': plan.mode };
  for (const [i, choice] of plan.choices.entries()) {
    fields['scene-s1-choice-' + i] = choice.action;
    fields['scene-s1-target-' + i] = 's' + (i + 2);
    fields['scene-s' + (i + 2) + '-label'] = choice.outcome;
  }
  await post(staged, fields);
  assert.match(await progress(), /Choose footage for 3 more scenes/u);
  assert.ok(!(await progress()).includes(staged));
  assert.equal((await send(staged, fields)).status, 409);
  const task = await approve(mission);
  if (model) {
    assert.equal(task.model_provider, 'OpenBot transport / Ollama');
    t.diagnostic(JSON.stringify({ role: task.specialist, choices: plan.choices, waitChoice: plan.waitChoice }));
  }
  const paths = [];
  let noteId, tried, resultId, holdPair, reviewedWait;
  if (renderEnabled) {
    const scopeId = store.missions.scope(project).id;
    for (const i of [0, 1, 2]) {
      const title = fields['scene-s' + (i + 1) + '-label'];
      const versionId = await pinTestClip(post, mediaRoot, project, title, i);
      const cut = await post(base + '/content/cuts', { title, format: 'landscape' });
      await post(cut + '/clips', { versionId, start: '0', end: '1' });
      if (!i) await post(cut + '/render?access=1', { allow: 'film', scopeId, mode: 'mission' });
      await approve(await post(cut + '/render', {}));
      fields['scene-s' + (i + 1) + '-render'] = store.content.renders(project, cut.split('/').at(-1))[0].id;
    }
    fields.version = '1';
    await post(editor, fields);
    assert.ok((await progress()).includes(editor + '/rehearse?version=2'));
    const saveVersion = async revision => {
      const path = await post(editor, { ...fields, intent: 'review', revision });
      const key = path.split('/').at(-2);
      paths.push(key);
      const saved = store.playableFilms.origin(project, key);
      assert.equal(saved.id, id);
      assert.equal(saved.fromIdea, 1);
      assert.equal(saved.version, store.playableFilms.draft(project).version);
      assert.equal(store.playableFilms.origin(randomUUID(), key), undefined);
      const { build } = store.revisionWebBuild(project, key);
      assert.ok(!JSON.stringify(build).includes(id));
      assert.ok(!JSON.stringify(build).includes(brief));
      return path;
    };
    fields.version = '2';
    const original = await saveVersion('First fork');
    assert.ok((await progress()).includes(original));
    fields['scene-s1-timing'] = 'during';
    const moving = await saveVersion('Moving cut');
    fields.version = '3';
    fields['scene-s1-choice-' + manual] = 'My newer action';
    await post(editor, fields);
    fields.version = '4';
    store.addRevision(project, { label: 'Different work', notes: 'Private.', destination: 'watch', url: 'https://example.com/other' });
    const page = await progress();
    assert.ok(page.includes(original) && page.includes(moving) && page.includes('Edit draft 4'));
    assert.ok(page.includes('Rehearse draft 4'));
    assert.ok(!(await (await send(moving)).text()).includes('My newer action'));
    if (screen) {
      await screen.goto(origin + room);
      await screen.getByRole('link', { name: 'Try the paths' }).tap();
      await screen.waitForURL(origin + moving);
      const frame = screen.frameLocator('iframe.web-player');
      const counts = screen.locator('[data-count]');
      const note = screen.locator('[data-note]');
      const tap = name => frame.getByRole('button', { name, exact: true }).tap();
      assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await screen.evaluate(() => window.postMessage({ type: 'gamebrain:film-path', key: 's1-s2' }, '*'));
      assert.equal(await note.isVisible(), false);
      const follow = async (index, wait = false) => {
        if (!wait) {
          const video = frame.locator('video');
          await frame.getByRole('button', { name: plan.choices[index].action, exact: true }).waitFor();
          await video.evaluate(v => v.pause());
          if (index === manual) {
            // The viewer changes their mind before the moving shot ends.
            await tap(plan.choices[timed].action);
            assert.equal(await note.isVisible(), false);
          }
          await tap(plan.choices[index].action);
          await video.evaluate(v => v.play());
        }
        const key = 's1-s' + (index + 2) + (wait ? '-wait' : '');
        await screen.locator('[data-path="' + key + '"] span:not([hidden])').waitFor({ state: 'attached' });
        assert.equal(await note.getAttribute('href'), new URL('outcomes?route=' + key, screen.url()).href);
        assert.equal(await frame.locator('#scene-title').innerText(), plan.choices[index].outcome);
        await frame.getByRole('heading', { name: 'The end' }).waitFor();
      };
      await tap('Start film');
      await follow(manual);
      assert.equal(await counts.textContent(), '1 of 3 tried');
      await tap('Start over');
      await follow(timed);
      assert.equal(await counts.textContent(), '2 of 3 tried');
      await tap('Start over');
      await follow(timed, true);
      assert.equal(await counts.textContent(), '3 of 3 tried');
      await note.scrollIntoViewIfNeeded();
      await note.tap();
      await screen.waitForURL(new URL('outcomes?route=s1-s' + (timed + 2) + '-wait', origin + moving).href);
      await screen.getByText('Leave the controls untouched', { exact: true }).waitFor();
      assert.equal(store.filmOutcomeNotes(project, paths[1]).length, 0);
      await screen.getByLabel(/What did you notice/u).fill('The doors open before I know the timer has started.');
      noteId = await screen.locator('[name=requestId]').inputValue();
      await Promise.all([screen.waitForNavigation(), screen.getByRole('button', { name: 'Save outcome note' }).tap()]);
      assert.equal(store.canvasNote(project, noteId).filmOutcome.trigger, 'wait');
      await screen.getByLabel(/Choice and timing/u).check();
      await Promise.all([screen.waitForNavigation(), screen.getByRole('button', { name: 'Draft review mission' }).tap()]);
      const followUp = store.missions.details(project, screen.url().split('/').at(-1));
      assert.equal(followUp.state, 'draft');
      assert.equal(followUp.brief_id, noteId);
      assert.ok(followUp.tasks.some(t => t.specialist === 'Playability Specialist'));
      await screen.goto(origin + original);
      assert.equal(await note.isVisible(), false);
      await tap('Start film');
      await follow(timed, true);
      assert.equal(await counts.textContent(), '1 of 3 tried');
    }
    assert.equal(store.filmOutcomeNotes(project, paths[0]).length, 0);
    assert.equal(store.filmOutcomeNotes(project, paths[1]).length, screen ? 1 : 0);
    const [earlier, latest] = paths.map(key => store.missions.revisionCrew.resolve(project, key, 'web'));
    assert.equal(earlier.planId, id);
    assert.equal(earlier.original, true);
    assert.equal(earlier.format, 'interactive');
    const wait = 's1-s' + (timed + 2) + '-wait';
    const question = { scopeId: store.missions.scope(project).id, crewKey: earlier.key, revisionId: paths[0],
      source: 'web', requestId: randomUUID(), route: wait, manifest: earlier.manifest,
      question: 'Without touching anything I missed the change. What should I compare?' };
    for (const change of [{ route: '' }, { manifest: latest.manifest }, { crewKey: latest.key }, { revisionId: paths[1] }]) {
      assert.equal((await send(base + '/canvas', { ...question, ...change })).status, 409, JSON.stringify(change));
    }
    if (screen) {
      await screen.goto(origin + base + '/canvas?revision=' + paths[0]);
      const panel = screen.locator('[data-crew-review]');
      await panel.locator('summary').tap();
      await panel.locator('select').selectOption(wait);
      await panel.locator('textarea').fill(question.question);
      question.requestId = await panel.locator('[name=requestId]').inputValue();
      await panel.locator('button[type=submit]').tap();
      await panel.getByText(/Approve the draft/u).waitFor();
    }
    const review = await post(base + '/canvas', question);
    assert.equal((await send(base + '/canvas', { ...question, route: wait.replace('-wait', '') })).status, 409);
    const packetIndex = packets.length;
    const final = await approve(review);
    assert.ok(final.lead_proposal);
    const reviewPacket = packets[packetIndex];
    assert.equal(reviewPacket.canvasReference.revisionId, paths[0]);
    assert.equal(reviewPacket.canvasReference.filmOutcome.trigger, 'wait');
    assert.ok(reviewPacket.sourcePost.text.includes('No input ·') && !reviewPacket.sourcePost.text.includes('My newer action'));
    assert.equal(store.missions.revisionCrew.latest(project, paths[1], earlier.key), undefined);
    if (screen) {
      const result = screen.locator('[data-crew-update]');
      await result.getByText(/recommends/u).waitFor({ timeout: 12000 });
      assert.match(await result.innerText(), /No input ·/u);
      assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth), 375);
    }
    tried = (await post(review + '/tasks/' + final.id + '/proposal', { option: '0' })).split('/').at(-1);
    const chosen = store.missions.crewTests.open(project, tried);
    assert.deepEqual(chosen.reference.filmOutcome, reviewPacket.canvasReference.filmOutcome);
    const testPath = base + '/canvas?try=' + tried;
    const attempt = { intent: 'save', requestId: randomUUID(), testKey: chosen.key, verdict: 'missed',
      observed: 'I waited. I expected the lift to stay closed.' };
    assert.equal((await send(testPath, { ...attempt, route: wait.replace('-wait', '') })).status, 409);
    if (screen) {
      await screen.goto(origin + testPath);
      assert.match(await screen.locator('.lc-test .lc-mark').innerText(), /No input ·/u);
      const frame = screen.frameLocator('iframe');
      await frame.getByRole('button', { name: 'Start film' }).tap();
      await frame.getByRole('heading', { name: 'The end' }).waitFor({ timeout: 16000 });
      assert.equal(await frame.locator('#scene-title').innerText(), plan.choices[timed].outcome);
      const save = screen.locator('[data-save-test]');
      await save.locator('textarea').fill(attempt.observed);
      await save.locator('select').selectOption('missed');
      attempt.requestId = await save.locator('[name=requestId]').inputValue();
      await save.getByText('Save privately').tap();
      await screen.getByText(/Saved privately/u).waitFor();
      assert.equal(await frame.locator('#scene-title').innerText(), plan.choices[timed].outcome);
      assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth), 375);
    }
    resultId = attempt.requestId;
    await post(testPath, attempt);
    const edit = { intent: 'change', requestId: randomUUID(), testKey: chosen.key, resultId,
      brief: 'Leave time to read the choices. Keep the ending when I wait.' };
    assert.equal((await send(testPath, { ...edit, route: wait.replace('-wait', '') })).status, 409);
    await post(testPath, edit);
    const ref = chosen.reference.filmOutcome;
    const path = base + '/revisions/' + paths[0] + '/outcomes?note=' + edit.requestId;
    const summary = await (await send(path)).text();
    assert.match(summary, /Try a hold on a private copy/u);
    assert.ok(summary.includes(edit.brief) && !summary.includes(attempt.observed));
    assert.deepEqual(store.canvasNote(project, edit.requestId).filmOutcome, ref);
    assert.equal(store.releaseExperiment(project, edit.requestId).kind, 'branching');
    const compare = { intent: 'compare', requestId: randomUUID(), experimentNoteId: edit.requestId,
      criterion: 'Check the wait.', route: wait.replace('-wait', ''), manifest: latest.manifest };
    assert.equal((await send(path + '&candidate=' + paths[1], compare)).status, 409);
    const trial = { intent: 'hold', seconds: ref.seconds === 4 ? '5' : '4',
      noteId: edit.requestId, route: wait, manifest: earlier.manifest };
    const timing = await post(path, trial);
    assert.equal(await post(path, trial), timing);
    holdPair = timing.split('/').at(-1);
    const pair = store.comparisons.filmPair(project, holdPair);
    assert.equal(pair.candidate.trigger, 'wait');
    assert.equal(pair.candidate.seconds, Number(trial.seconds));
    assert.equal(pair.candidate.to, ref.to);
    assert.equal(store.releaseExperiment(project, edit.requestId).latest.id, holdPair);
    assert.equal(webBuildFingerprint(store.revisionWebBuild(project, paths[0]).build), earlier.manifest);
    const timingPage = await (await send(timing)).text();
    assert.ok(timingPage.includes(edit.brief) && timingPage.includes(testPath + '&amp;result=' + resultId));
    const alternateEdit = { ...edit, requestId: randomUUID(), brief: 'Check the pause once more with the sound on.' };
    await post(testPath, alternateEdit);
    const next = await post(path.replace(edit.requestId, alternateEdit.requestId), { ...trial, noteId: alternateEdit.requestId });
    assert.notEqual(next, timing);
    assert.equal(store.releaseExperiment(project, edit.requestId).latest.id, holdPair);
    if (screen) {
      await screen.locator('[data-crew-directions] a[href="' + timing + '"]').waitFor({ timeout: 12000 });
      assert.equal(await screen.frameLocator('iframe').locator('#scene-title').innerText(), plan.choices[timed].outcome);
      assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth), 375);
    }
    const followup = await post(testPath, { intent: 'discuss', testKey: chosen.key, resultId, scopeId: question.scopeId });
    const start = packets.length;
    await approve(followup);
    assert.equal(packets[start].canvasReference.revisionId, paths[0]);
    assert.deepEqual(packets[start].canvasReference.filmOutcome, chosen.reference.filmOutcome);
    assert.ok(JSON.stringify(packets[start]).includes(attempt.observed));
    assert.equal(store.missions.revisionCrew.latest(project, paths[0], earlier.key, resultId).id, followup.split('/').at(-1));
    await post(timing, { verdict: 'candidate', observations: 'I needed the extra breath before the decision.' });
    if (!model) reviewedWait = await reviewDirectedWork({ store, project, pairId: holdPair, chosen, send, post,
      approve, packets, origin, screen, secrets: [attempt.observed, alternateEdit.brief] });
  } else fields.version = '1';
  await post(editor, { ...fields, detachPlan: 'yes' });
  const alternate = await choose('1');
  const other = alternate.split('/').at(-1);
  await post(editor + '?fromPlan=' + other, { ...fields, version: String(Number(fields.version) + 1) });
  const plans = store.ideaPlans(project);
  assert.equal(plans[0].film.draft, undefined);
  assert.deepEqual(plans[0].film.versions.map(item => item.id), paths.slice().reverse());
  assert.equal(plans[1].film.versions.length, 0);
  assert.ok(plans[1].film.draft);
  assert.match(await progress(), /Compare with current draft/u);
  recovery.verify = async (saved, files) => {
    assert.deepEqual(saved.ideaPlans(project), plans);
    if (tried) {
      const test = saved.missions.crewTests.open(project, tried);
      assert.equal(test.reference.filmOutcome.trigger, 'wait');
      assert.equal(saved.missions.crewTests.history(test, resultId).report.verdict, 'missed');
      assert.equal(saved.reviewDirections(project, tried, -1, resultId)[1].latest.id, holdPair);
      const copy = saved.comparisons.get(project, holdPair).candidate_id;
      if (reviewedWait) {
        const check = saved.missions.experimentRecheck(project, reviewedWait.id);
        assert.equal(check.reference.revisionId, copy);
        assert.equal(check.outcome.trigger, 'wait');
        assert.deepEqual(check.roles, test.crew.roles);
        const launch = saved.missions.rehearsalGuide(project, copy, saved.missions.scope(project).id, undefined, holdPair);
        const last = saved.missions.details(project, launch.missionId).tasks.at(-1);
        assert.equal(saved.completedCheckIn(project, last.id).anchor.route, check.outcome.key);
      }
      await files.verify(saved.revisionWebBuild(project, copy).build);
    }
    if (noteId) {
      const note = saved.canvasNote(project, noteId);
      assert.equal(note.revision_id, paths[1]);
      assert.equal(note.filmOutcome.trigger, 'wait');
      assert.equal(note.filmOutcome.to, plan.choices[timed].outcome);
    }
    for (const key of paths) {
      assert.equal(saved.playableFilms.origin(project, key).id, id);
      await files.verify(saved.revisionWebBuild(project, key).build);
    }
    assert.equal(saved.catalog().length, 0);
  };
});

async function exercise(t, delegate, guideId = 'film', game = guideId === 'game') {
  const guide = creativeGuides[guideId];
  const model = delegate ? process.env.GAMEBRAIN_TEST_GUIDE_OPENBOT : process.env.GAMEBRAIN_TEST_GUIDE_OLLAMA;
  const packets = [];
  const fixture = guideFixture(guideId, game, delegate, packets);
  const recovery = game && delegate && !model && guideId === 'game' ? {} : undefined;
  const { store, runner, worker, send, post, origin, screen, browser, scratchRoot, backend, builds, mediaRoot, firstPrompt, webBuilds } =
    await crewStudio(t, { model, delegate, fixture, packets, recovery });
  const brief = {
    audience: game ? 'Steer a ferry between two lighted piers. Stop at the landing.' :
      'An elevator stalls. The motor dies. A bell rings before the doors open.',
    game: 'Steer a ferry between two lighted piers. Show the turn and stop the ferry at the landing.',
    film: 'An elevator stalls. The motor dies. A bell rings before the doors open.',
    interactive: 'An elevator stalls. The viewer can ring a bell to reveal the sunrise or wait for a moonlit platform.'
  }[guideId];
  const requestId = randomUUID();
  const canvas = await post(game ? '/studio/idea' : '/studio/idea/video', {
    ...(game ? { action: 'save', title: 'Night Ferry', description: 'Land at the pier.' } :
      { title: 'The Lift', description: 'An unexpected delay.' }), creator: 'Studio', brief, requestId });
  const project = canvas.split('/')[3];
  const base = '/studio/projects/' + project;
  const path = base + '/conversation/question/brief/' + requestId;
  const initial = await (await send(canvas)).text();
  assert.match(initial, /Plan with the team/u);
  assert.ok(initial.includes(path + '?guide=audience'));
  assert.doesNotMatch(initial, /Start with a brief/u);
  assert.match(await (await send(path + '?guide=film')).text(), /Allow Plan for Local specialist conversations/u);
  assert.equal((await send(path + '?guide=constructor')).status, 400);
  const workspace = await realpath('.');
  const scope = { workspace, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] };
  store.missions.saveScope(project, scope);
  assert.doesNotMatch(await (await send(path + '?guide=game')).text(), /name="teamPlan"/u);
  const scopeId = store.missions.saveScope(project, { ...scope, agentIds: [...scope.agentIds, studioLead.id] });
  for (const [id, guide] of Object.entries(creativeGuides)) {
    const form = await (await send(path + '?guide=' + id)).text();
    assert.ok(form.includes(guide.question));
    assert.ok(form.includes('name="delegate" value="' + id + '"'));
    assert.match(form, /name="teamPlan" value="yes" checked/u);
    const selected = [...form.matchAll(/name="role-([^"]+)" value="yes" checked/gu)].map(m => m[1]);
    assert.deepEqual(selected, guide.team.map(([role]) => role));
    for (const role of selected) assert.equal(form.split('name="role-' + role + '"').length, 2);
  }
  assert.doesNotMatch(await (await send(path)).text(), /value="yes" checked/u);
  assert.equal(store.missions.list(project).length, 0);
  let location;
  if (screen) {
    await screen.goto(origin + canvas);
    const [team] = await Promise.all([screen.context().waitForEvent('page', { timeout: 8000 }),
      screen.getByRole('link', { name: guideId === 'audience' ? 'Find your first audience' : 'Plan with the team' }).tap()]);
    team.setDefaultTimeout(7000);
    if (guideId === 'audience') assert.equal(await team.getByLabel(/assign the work/u).isChecked(), true);
    await team.getByRole('link', { name: 'Playable film', exact: true }).tap();
    await team.waitForURL(url => url.searchParams.get('guide') === 'interactive');
    assert.equal(await team.getByLabel('Your question').inputValue(), creativeGuides.interactive.question);
    if (guideId !== 'interactive') {
      await team.getByRole('link', { name: guide.name, exact: true }).tap();
      await team.waitForURL(url => url.searchParams.get('guide') === guideId);
    }
    assert.equal(await team.getByLabel('Your question').inputValue(), guide.question);
    assert.equal(await team.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.equal(await team.locator('input[name^="role-"]:checked').count(), guide.team.length);
    const firstMember = team.locator('input[name="role-' + guide.team[0][0] + '"]');
    await firstMember.uncheck();
    assert.deepEqual(await team.evaluate(() => [...new FormData(document.querySelector('#guided-question')).keys()]
      .filter(name => name.startsWith('role-'))), guide.team.slice(1).map(([id]) => 'role-' + id));
    await firstMember.check();
    await team.getByLabel(/assign the work/u).setChecked(delegate);
    // The Canvas can move on while another tab keeps the original brief open.
    await screen.bringToFront();
    const later = 'A second idea <outside the lift>.';
    await screen.locator('#lc-text').fill(later);
    await screen.locator('[data-send]').tap();
    await screen.locator('[data-empty]').getByText(later, { exact: true }).waitFor();
    assert.ok(!(await screen.getByRole('link', { name: 'Plan with the team' }).getAttribute('href')).includes(requestId));
    await team.bringToFront();
    await team.getByRole('button', { name: 'Draft Canvas question' }).tap();
    await team.waitForURL('**/missions/*');
    location = new URL(team.url()).pathname;
  } else {
    location = await post(path, { scopeId, requestId: randomUUID(), question: guide.question, focus: guide.focus, teamPlan: 'yes',
      guide: guideId, ...(delegate && { delegate: guideId }),
      ...Object.fromEntries(guide.team.map(([role]) => ['role-' + role, 'yes'])) });
  }
  const mission = () => store.missions.details(project, location.split('/').at(-1));
  const currentSteps = async () => (await (await send(canvas + '/feed')).json()).firstSteps;
  const discussionPath = base + '?team=brief.' + mission().id + '#project-team';
  const refreshed = await currentSteps();
  if (screen) assert.ok(!refreshed.includes(discussionPath), refreshed);
  else assert.ok(refreshed.includes(discussionPath) && refreshed.includes(location), refreshed);
  assert.ok((await (await send(location)).text()).includes(discussionPath));
  assert.equal(mission().state, 'draft');
  assert.equal(await worker.tick(), false);
  assert.deepEqual(mission().tasks.map(item => item.specialist), [...(delegate ? [findSpecialist(guide.lead).name] : []),
    ...guide.team.map(([role]) => findSpecialist(role).name), studioLead.name]);
  await post(location + '/authorize', { mode: 'mission', reviewed: mission().reviewKey });
  for (let i = 0; i < mission().tasks.length * 2; i++) {
    await worker.tick();
    await runner.stop();
  }
  const { complete, tasks } = mission();
  assert.equal(complete, true, JSON.stringify(tasks.map(task => [task.run_state, task.last_error, task.answer?.slice(0, 140)])));
  if (scratchRoot) for (const task of tasks) {
    assert.equal(task.model_provider, 'OpenBot transport / Ollama');
    assert.equal(task.model_digest, await backend.installedDigest());
  }
  assert.deepEqual(packets.at(-1).canvasReply.replies.map(r => r.text), tasks.slice(0, -1).map(task => adviceExcerpt(task.answer, 1600).body));
  const replies = packets.slice(0, -1);
  assert.ok(replies.every(p => p.sourcePost.text === brief && p.missionGoal === guide.question));
  assert.equal(packets.at(-1).canvasReply.focus, guide.focus);
  if (delegate) {
    for (const option of JSON.parse(tasks.at(-1).lead_proposal).options) {
      assert.deepEqual(option.tasks.map(task => task.action), ['plan']);
    }
    const detail = await (await send(location)).text();
    assert.match(detail, /Handoff order/u);
    assert.ok(detail.includes('Check both plans against your brief</summary>'));
    assert.ok(detail.split('Check both plans against your brief</summary>')[1].split('</details>')[0].includes(brief));
    assert.ok(detail.includes('From ' + tasks[1].specialist));
    const activity = await (await send(canvas + '/feed')).json();
    assert.ok(activity.posts.includes(location + '#task-' + tasks[0].id));
    assert.ok(activity.posts.includes('Assigned by '));
    assert.ok(activity.posts.includes('Follows '));
    assert.ok(!tasks[0].answer.includes('— {'));
    const comparison = packets.at(-1).canvasReply;
    assert.equal(comparison.text, brief);
    assert.deepEqual(Object.keys(comparison).slice(-2), ['text', 'focus']);
    assert.deepEqual(replies[0].crew.map(item => item.role), tasks.slice(1, -1).map(task => task.specialist));
    for (const [i, task] of tasks.slice(1, -1).entries()) {
      const fields = Object.keys(replies[i + 1]);
      assert.ok(fields.indexOf('sourcePost') > fields.indexOf('delegatedTask'));
      const job = replies[i + 1].delegatedTask;
      assert.equal(job.lead, tasks[0].specialist);
      assert.ok(tasks[0].answer.includes(task.specialist + ' — ' + job.assignment));
      assert.deepEqual(job.previous, i ? { author: tasks[i].specialist, text: tasks[i].answer.slice(0, 1600),
        excerpt: tasks[i].answer.length > 1600 } : undefined);
    }
  } else assert.ok(replies.every(p => !p.crew && !p.delegatedTask && !p.priorHandoff));
  if (model) for (const task of tasks) t.diagnostic(task.specialist + ' · ' + task.answer.slice(0, 210));
  const next = await post(location + '/tasks/' + tasks.at(-1).id + '/proposal', { option: '0' });
  assert.equal(store.missions.details(project, next.split('/').at(-1)).state, 'draft');
  assert.ok((await (await send(discussionPath)).text()).includes(next));
  if (!screen) {
    const target = guideId === 'interactive' ? '/stage/' : guideId === 'audience' ? '?fromPlan=' : '/missions/';
    assert.ok((await currentSteps()).includes(target + next.split('/').at(-1)), await currentSteps());
  }
  async function checkConversationPage(scopeId) {
    if (model) return;
    const latest = store.latestStandaloneBrief(project);
    // A full page of questions must not push the last brief out of the guide.
    for (let index = 0; index < 30; index++) {
      await post(path, { scopeId, requestId: randomUUID(), question: 'Question ' + index, 'role-editor': 'yes' });
    }
    assert.ok(store.conversation(project).recent.every(post => post.kind !== 'brief'));
    const feed = await (await send(canvas + '/feed')).json();
    assert.ok(feed.firstSteps.includes('/brief/' + latest.id + '?guide=' + (game ? 'game' : 'film')));
    assert.ok((await (await send(canvas)).text()).includes(feed.firstSteps));
  }
  // A planning question is a real pending draft. Post these after the permission change.
  if (guideId !== 'game' && !(guideId === 'film' && renderEnabled && delegate)) await checkConversationPage(scopeId);
  if (guideId === 'film' || guideId === 'game') {
    const chosen = next.split('/').at(-1);
    const plan = () => store.missions.details(project, chosen);
    const start = game ? base + '/prototype/' + requestId : base + '/content/storyboards';
    const route = start + '?fromPlan=' + chosen;
    assert.equal((await send(route)).status, 404);
    assert.equal((await send(start + '?fromPlan=' + mission().id)).status, 404);
    assert.equal(await worker.tick(), false);
    await post(next + '/authorize', { mode: 'mission', reviewed: plan().reviewKey });
    async function run(count) {
      for (let i = 0; i < count * 2; i++) { await worker.tick(); await runner.stop(); }
    }
    await run(1);
    assert.ok(plan().complete, JSON.stringify(plan().tasks.map(item => [item.run_state, item.last_error])));
    const saved = store.missions.productionHandoff(project, chosen, guideId);
    assert.equal(saved.briefId, requestId);
    assert.equal(saved.goal, plan().goal);
    assert.ok((await (await send(next)).text()).includes(route));
    assert.ok((await (await send(discussionPath)).text()).includes(route));
    assert.equal((await currentSteps()).includes(route), !screen);
    if (model) t.diagnostic(plan().tasks[0].answer);
    const alien = store.createProject({ media: game ? 'game' : 'film', creator: 'Studio', description: 'Other.', title: 'Other' });
    assert.equal((await send(route.replace(project, alien))).status, 404);
    const later = randomUUID();
    store.postBrief(project, { id: later, brief: 'A later idea that must stay separate.' });
    assert.equal((await send(game ? route.replace(requestId, later) : route + '&brief=' + later)).status, game ? 404 : 400);
    const fields = { requestId: randomUUID(), planDigest: saved.digest };
    if (game) {
      assert.match(await (await send(route)).text(), /Allow Build/u);
      const count = store.missions.list(project).length;
      const approval = { allow: 'game', mode: 'mission', scopeId, planDigest: saved.digest };
      assert.equal((await send(route, { ...approval, planDigest: 'different' })).status, 409);
      assert.equal((await send(route, { ...approval, mode: 'yolo' })).status, 409);
      assert.equal(store.missions.scope(project).id, scopeId);
      if (screen) {
        await screen.goto(origin + next);
        await screen.getByRole('link', { name: 'Prepare this game build' }).tap();
        assert.ok((await screen.locator('.idea-brief').innerText()).includes(saved.handoff.move));
        await screen.locator('.production-access [name=phone]').check();
        await screen.getByRole('button', { name: 'Allow Build for this project' }).tap();
        await screen.locator('[name=move]').waitFor();
        assert.equal(screen.url(), origin + route);
      } else assert.equal(await post(route, approval), route);
      const granted = store.missions.scope(project);
      const gameScope = granted.id;
      assert.equal(granted.workspace, scope.workspace);
      assert.equal(granted.mode, 'mission');
      assert.deepEqual(granted.actions, ['build', 'plan', ...(screen ? ['test'] : [])]);
      assert.deepEqual(granted.agents, [...scope.agentIds, studioLead.id, modelTrialSpecialist.id, ...(screen ? [browserQaSpecialist.id] : [])].sort());
      assert.equal((await send(route, approval)).status, 409);
      assert.equal(store.missions.list(project).length, count);
      await checkConversationPage(gameScope);
      const response = 'Show exactly At the pier after the first tap.';
      Object.assign(fields, { scopeId: gameScope, crew: 'team', action: 'mission', style: 'custom', model: 'studio',
        move: saved.handoff.move, response, manualCheck: saved.handoff.check,
        ...(screen && { phone: 'yes', repairAttempts: '1', checks: 'tap #action\nexpect text #status | At the pier' }) });
      assert.equal((await send(route, { ...fields, scopeId })).status, 409);
      assert.equal((await send(route, { ...fields, planDigest: 'stale' })).status, 409);
      if (screen) {
        await screen.goto(origin + next);
        await screen.getByRole('link', { name: 'Prepare this game build' }).tap();
        assert.equal(await screen.locator('[name=move]').inputValue(), saved.handoff.move);
        await screen.locator('[name=response]').fill(response);
        assert.equal(await screen.locator('[name=style]').inputValue(), 'custom');
        await screen.locator('[name=crew]').selectOption('team');
        await screen.locator('[name=phone]').check();
        await screen.locator('[name=repairAttempts]').selectOption('1');
        await screen.getByText('Extra gameplay checks').tap();
        await screen.locator('[name=checks]').fill(fields.checks);
        fields.requestId = await screen.locator('[name=requestId]').inputValue();
        await screen.getByRole('button', { name: 'Review mission' }).tap();
        await screen.waitForURL('**/missions/*');
      }
      const build = await post(route, fields);
      assert.equal(await post(route, fields), build);
      assert.equal((await send(route, { ...fields, response: 'Different.' })).status, 409);
      const draft = () => store.missions.details(project, build.split('/').at(-1));
      assert.equal(draft().prototype.firstMove.id, chosen);
      assert.equal(draft().state, 'draft');
      assert.ok((await (await send(build)).text()).includes(response));
      await post(build + '/authorize', { mode: 'mission', reviewed: draft().reviewKey });
      const firstPass = draft().tasks.length;
      await run(firstPass);
      const initialBuilds = builds.length;
      const firstMove = screen?.locator('.lc-check').filter({ has: screen.getByRole('heading', { name: 'Try the first move' }) });
      const repairing = draft().tasks.length > firstPass;
      if (screen && !model) assert.ok(repairing);
      if (repairing) {
        const failed = store.browserQaJobs.get(project, draft().tasks[firstPass - 1].delivery_id);
        assert.equal(failed.outcome, 'failed');
        t.diagnostic('Repair after ' + JSON.stringify(failed.firstFailed) + ' · ' + failed.observedText);
        await run(2);
      }
      assert.ok(draft().complete, JSON.stringify(draft().tasks.map(item => [item.run_state, item.last_error, item.answer?.slice(0, 110)])));
      assert.ok([1, 2].includes(initialBuilds));
      if (!model) assert.equal(initialBuilds, 2);
      if (initialBuilds === 2) assert.ok(builds[1].startsWith(builds[0]) && builds[1].includes('previous document'));
      for (const expected of [brief, saved.title, fields.move, fields.response, fields.manualCheck]) assert.ok(builds[0].includes(expected), expected);
      assert.doesNotMatch(builds[0], /A later idea|outside the lift/u);
      assert.ok(packets.slice(-2).every(packet => packet.firstMove.response === response && packet.canvasBrief === brief));
      const revisionId = store.latestRevision(project).id;
      assert.equal(revisionId !== draft().prototype.revisionId, repairing);
      assert.equal(store.catalog().length, 0);
      const { modelTrial } = store.revisionWebBuild(project, draft().prototype.revisionId).build;
      const original = { guidedCustom: true, messages: firstPrompt(), promptSha256: modelTrial.firstPromptSha256 ?? modelTrial.promptSha256 };
      assert.equal(Boolean(modelTrial.firstPromptSha256), initialBuilds === 2);
      assert.equal(matchesPrototypePrompt(original, modelTrial), true);
      assert.equal(matchesPrototypePrompt(original, { ...modelTrial, promptSha256: 'wrong' }), false);
      if (initialBuilds === 2) {
        assert.equal(matchesPrototypePrompt({ ...original, guidedCustom: false }, modelTrial), false);
        assert.equal(matchesPrototypePrompt({ ...original, messages: [{}, { content: 'another idea' }] }, modelTrial), false);
      }
      if (screen) {
        await screen.goto(origin + canvas);
        const cue = await firstMove.textContent({ timeout: 4000 });
        assert.ok(cue.includes(response) && cue.includes(saved.handoff.check), cue);
        const frame = screen.frameLocator('iframe');
        await frame.locator('#action').tap();
        if (model) t.diagnostic(await frame.locator('#status').innerText());
        assert.equal(await frame.locator('#moves').innerText(), '1');
        assert.equal(await frame.locator('#status').innerText(), 'At the pier');
        if (!model) assert.equal(await frame.locator('.ferry').evaluate(el => el.style.transform), 'rotate(90deg)');
        const reported = store.browserQaJobs.get(project, draft().tasks.at(-1).delivery_id);
        assert.equal(reported.outcome, 'passed', JSON.stringify({ passed: reported.passed,
          failure: reported.firstFailed, errors: reported.errors, layout: reported.layoutProblem, status: reported.observedText }));
        await frame.locator('#reset').tap();
        assert.equal(await frame.locator('#moves').innerText(), '0');
        if (!model) {
          assert.equal(await frame.locator('.ferry').count(), 1);
          assert.equal(await frame.locator('.ferry').evaluate(el => el.style.transform), '');
        }
      }
      const noteId = randomUUID();
      const change = 'Change only the visible label inside the #action button to exactly "Turn to pier" with no punctuation. Keep all behavior.';
      const editPath = base + '/prototype/' + noteId;
      let checkId, findingId;
      if (!model) {
        store.review(project, revisionId, { decision: 'accepted', reviewer: 'QA', evidence: 'Played the first move.' });
        const original = store.publish(project, revisionId);
        const report = store.addFeedback(original, { kind: 'friction', note: 'Private ferry report.' });
        findingId = store.workbench.addFeedbackFinding(project, report, {
          title: 'Direction', observed: 'Unclear destination.', expected: 'Identify the destination.'
        });
        const request = await post(base + '/workbench/' + findingId + '/first-review', {
          scopeId: gameScope, requestId: randomUUID(), revisionId, actionToRepeat: 'Tap Turn.', detail: 'The button label'
        });
        const team = () => store.missions.details(project, request.split('/').at(-1));
        await post(request + '/authorize', { mode: 'mission', reviewed: team().reviewKey });
        await run(team().tasks.length);
        assert.ok(team().complete, JSON.stringify(team().tasks.map(item => [item.run_state, item.last_error])));
        const decision = await post(request + '/tasks/' + team().tasks.at(-1).id + '/proposal', { option: '0' });
        checkId = decision.split('/').at(-1);
        const trial = canvas + '?check=' + checkId;
        assert.match(await (await send(trial)).text(), /Review game change/u);
        assert.equal(await post(trial, { intent: 'change', requestId: noteId, brief: change }), editPath);
        assert.equal(store.projectDetails(project).listing.release_id, original);
        store.withdraw(project, original);
      } else await post(canvas, { id: noteId, revisionId, source: 'web', brief: change });
      const source = store.revisionWebBuild(project, revisionId).build;
      const review = store.missions.reviewMove(project, revisionId, source, 'custom');
      const updated = { requestId: randomUUID(), action: 'mission', crew: 'team', target: 'code',
        style: 'custom', model: 'studio', scopeId: gameScope, sourceId: revisionId, sourceSha256: source.files[0].sha256,
        moveDigest: review.digest, move: 'Tap Turn to pier.', response, manualCheck: 'See which pier the ferry faces.',
        ...(screen && { phone: 'yes', checks: fields.checks }) };
      assert.equal((await send(editPath, { ...updated, moveDigest: 'stale' })).status, 409);
      assert.equal((await send(editPath, { ...updated, sourceId: randomUUID() })).status, 409);
      if (screen) {
        await screen.goto(origin + editPath);
        assert.equal(await screen.locator('[name=move]').inputValue(), saved.handoff.move);
        assert.equal(await screen.locator('[name=checks]').inputValue(), fields.checks);
        assert.equal(await screen.locator('[name=response]').inputValue(), response);
        await screen.locator('[name=move]').fill(updated.move);
        await screen.locator('[name=manualCheck]').fill(updated.manualCheck);
        await screen.locator('[name=crew]').selectOption('team');
        updated.requestId = await screen.locator('[name=requestId]').inputValue();
        await screen.getByRole('button', { name: 'Review mission' }).tap();
        await screen.waitForURL('**/missions/*');
        await screen.getByRole('link', { name: 'Original phone check · passed' }).waitFor();
      }
      const edit = await post(editPath, updated);
      assert.equal((await send(editPath, { ...updated, manualCheck: 'Changed' })).status, 409);
      const revision = () => store.missions.details(project, edit.split('/').at(-1));
      assert.equal(revision().state, 'draft');
      assert.equal(revision().prototype.firstMove.id, chosen);
      if (screen) assert.equal(revision().prototype.previousTest.repeat, true);
      await post(edit + '/authorize', { mode: 'mission', reviewed: revision().reviewKey });
      await run(revision().tasks.length);
      assert.ok(revision().complete, JSON.stringify(revision().tasks.map(t => [t.run_state, t.last_error, t.answer?.slice(-160)])));
      assert.ok(packets.slice(-2).every(packet => packet.firstMove.check === updated.manualCheck));
      assert.ok(builds.at(-1).includes(change) && builds.at(-1).includes(updated.manualCheck));
      await webBuilds.verify(source);
      const edited = revision().prototype.revisionId;
      assert.notEqual(edited, revisionId);
      assert.equal(store.latestRevision(project).id, edited);
      assert.equal(store.catalog().length, 0);
      if (screen) {
        const first = store.browserQaJobs.get(project, draft().tasks.at(-1).delivery_id);
        const second = store.browserQaJobs.get(project, revision().tasks.at(-1).delivery_id);
        assert.equal(revision().prototype.previousTest.id, first.id);
        assert.equal(second.outcome, 'passed');
        assert.deepEqual(second.steps, first.steps);
        assert.equal(second.revisionId, edited);
        await screen.goto(origin + canvas);
        assert.ok((await firstMove.innerText()).includes(updated.manualCheck));
        assert.equal(await screen.frameLocator('iframe').locator('#action').innerText(), 'Turn to pier');
        if (checkId) {
          await screen.getByRole('button', { name: 'Repeat the team check' }).tap();
          await screen.waitForURL(origin + canvas + '?check=' + checkId + '&candidate=' + edited);
          await screen.frameLocator('iframe').getByRole('button', { name: 'Turn to pier' }).tap();
          assert.equal(await screen.frameLocator('iframe').locator('#status').innerText(), 'At the pier');
          const review = screen.getByRole('region', { name: 'Creator retest' });
          await review.locator('[name=notes]').fill('The label names the pier before the first turn.');
          await review.getByLabel('Result').selectOption('passed');
          await review.getByRole('button', { name: 'Save creator retest' }).tap();
          await screen.getByText('Creator retest · Passed').waitFor();
          const [result] = store.workbench.details(project, findingId).retests;
          assert.deepEqual([result.check_id, result.revision_id, result.kind], [checkId, edited, 'manual']);
          assert.doesNotMatch(JSON.stringify([packets, builds]), /Private ferry report/u);
        }
        await screen.goto(origin + canvas + '?note=' + noteId);
        assert.ok((await firstMove.innerText()).includes(saved.handoff.check));
        const changed = await post(editPath, { ...updated, requestId: randomUUID(), checks: 'tap #action' });
        assert.equal(store.missions.details(project, changed.split('/').at(-1)).prototype.previousTest.repeat, false);
      }
      const direction = await compareRevision({ store, post, send, project, base, canvas, origin, screen,
        baseline: revisionId, candidate: edited, noteId, criterion: change, run, packets, checkId });
      if (!model) {
        const chosen = () => store.reviewDirections(project, direction.fromMission).find(row => row.noteId === direction.brief_id);
        const scopeId = store.missions.saveScope(project, { ...scope, actions: ['plan', 'build', ...(screen ? ['test'] : [])],
          agentIds: [...scope.agentIds, studioLead.id, modelTrialSpecialist.id, ...(screen ? [browserQaSpecialist.id] : [])] });
        const input = store.revisionWebBuild(project, edited).build;
        const route = base + '/prototype/' + direction.brief_id;
        const task = await post(route, { ...updated, scopeId, requestId: randomUUID(), sourceId: edited,
          sourceSha256: input.files[0].sha256, moveDigest: store.missions.reviewMove(project, edited, input, 'custom').digest });
        const draft = store.missions.details(project, task.split('/').at(-1));
        assert.equal(chosen().work.id, draft.id);
        assert.equal(chosen().result, undefined);
        await post(task + '/authorize', { mode: 'mission', reviewed: draft.reviewKey });
        await run(draft.tasks.length);
        const result = chosen().result;
        assert.equal(result?.id, draft.prototype.revisionId, JSON.stringify(store.missions.details(project, draft.id).tasks.map(t => t.last_error)));
        assert.equal(store.reviewDirections(project, direction.fromMission)[0].result, undefined);
        await webBuilds.verify(input);
        if (recovery) {
          const expected = store.reviewDirections(project, direction.fromMission);
          recovery.verify = async (restored, files) => {
            assert.deepEqual(restored.reviewDirections(project, direction.fromMission), expected);
            for (const version of [edited, result.id]) await files.verify(restored.revisionWebBuild(project, version).build);
            t.diagnostic('Restored both game versions and the selected option with its exact result after relocation.');
          };
        }
        if (screen) {
          await screen.goto(origin + direction.room);
          const card = screen.locator('[data-saved-note="' + direction.brief_id + '"]');
          const href = await card.getByRole('link', { name: /Play new version/u }).getAttribute('href');
          assert.equal(href, canvas + '?revision=' + result.id);
          await screen.goto(origin + href);
          assert.equal(await screen.frameLocator('iframe.web-player').locator('#action strong').innerText(), 'Pier');
          assert.equal(store.catalog().length, 0);
        }
      }
    } else {
      Object.assign(fields, { sourceBriefId: requestId, format: 'landscape', intent: saved.goal, title: saved.title });
      for (const [i, shot] of saved.handoff.shots.entries()) {
        for (const name of ['title', 'picture', 'notes']) fields[name + i] = shot[name];
      }
      fields.notes1 = 'My edit · wait one beat for the bell.';
      assert.equal((await send(route, { ...fields, sourceBriefId: later })).status, 409);
      assert.equal((await send(route, { ...fields, planDigest: 'stale' })).status, 409);
      assert.equal(store.storyboards.list(project).length, 0);
      if (screen) {
        await screen.goto(origin + next);
        await screen.getByRole('link', { name: 'Stage these two shots' }).tap();
        assert.equal(await screen.locator('[name=picture1]').inputValue(), fields.picture1);
        assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        await screen.locator('[name=notes1]').fill(fields.notes1);
        fields.requestId = await screen.locator('[name=requestId]').inputValue();
        await screen.getByRole('button', { name: 'Create storyboard' }).tap();
        await screen.getByRole('link', { name: 'Original two-shot plan' }).waitFor();
      }
      const path = await post(route, fields);
      assert.equal(await post(route, fields), path);
      assert.equal((await send(route, { ...fields, notes1: 'Different.' })).status, 409);
      const [board] = store.storyboards.list(project);
      assert.equal(board.sourceBriefId, requestId);
      assert.equal(board.sourcePlanId, chosen);
      assert.equal(board.shots.length, 2);
      assert.equal(board.shots[1].notes, fields.notes1);
      assert.ok(board.shots.every(s => !s.video && !s.still));
      const review = await post(path + '/1/review', {});
      const artist = () => store.missions.details(project, review.split('/').at(-1));
      assert.ok((await (await send(path)).text()).includes('Open review · draft'));
      await post(review + '/authorize', { mode: 'mission', reviewed: artist().reviewKey });
      await run(1);
      const partial = store.missions.storyboardReviews(project, board)[0];
      assert.equal(store.storyboards.page(project, board.id, 1).reviews, undefined);
      assert.equal(partial.artist_answer, artist().tasks[0].answer);
      assert.equal(partial.editor_answer, null);
      await run(1);
      assert.ok(artist().complete);
      assert.ok(packets.slice(-2).every(packet => packet.canvasBrief === brief && packet.storyboard.shots[1].notes === fields.notes1));
      const history = await (await send(path + '/1')).text();
      assert.ok((await (await send(review)).text()).includes(path + '/1#storyboard-review'));
      for (const task of artist().tasks) assert.ok(history.includes(review + '#task-' + task.id));
      if (screen) {
        await screen.goto(origin + review);
        await screen.getByRole('link', { name: 'Source storyboard · Version 1' }).tap();
        await screen.waitForURL(origin + path + '/1#storyboard-review');
        const replies = screen.locator('#storyboard-review .prose');
        assert.deepEqual(await replies.allTextContents(), artist().tasks.map(t => t.answer));
        assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        await screen.locator('#storyboard-review').getByRole('link', { name: 'Editor', exact: true }).tap();
        await screen.waitForURL(origin + review + '#task-' + artist().tasks[1].id);
      }
      if (renderEnabled && delegate) await screenPlan({ store, post, send, packets, project, base, path, board, mediaRoot, scope, run, screen, canvas, origin, checkConversationPage });
      if (!model) {
        const standalone = await post(base + '/content/storyboards', { requestId: randomUUID(), title: 'Quiet station',
          format: 'landscape', intent: 'Wait by the gate.' });
        await post(standalone + '/shots', { expected: '1', title: 'Gate', picture: 'A gate in fog.', notes: 'A single bell.' });
        const separate = await post(standalone + '/2/review', {});
        const details = store.missions.details(project, separate.split('/').at(-1));
        assert.equal(details.brief_id, null);
        assert.equal(await post(standalone + '/2/review', {}), separate);
        await post(separate + '/authorize', { mode: 'mission', reviewed: details.reviewKey });
        await run(2);
        assert.ok(packets.slice(-2).every(p => p.storyboard.title === 'Quiet station' && !p.canvasBrief));
        const boardHistory = await (await send(standalone + '/2')).text();
        assert.ok(boardHistory.includes(separate) && !boardHistory.includes(review));
        assert.ok(!(await (await send(standalone + '/1')).text()).includes(separate));
        const second = await post(standalone + '/2/review', {});
        assert.notEqual(separate, second);
        const again = await (await send(standalone)).text();
        assert.ok(again.includes(second) && again.includes(separate));
      }
    }
  }
  if (guideId === 'audience') {
    const proposed = JSON.parse(tasks.at(-1).lead_proposal).options;
    for (const option of proposed) {
      assert.ok(brief.includes(option.briefCue));
      assert.ok(option.campaign.positioning.startsWith('“' + option.briefCue + '” '));
      assert.match(option.campaign.goal, /Find it in the brief or revise the pitch\./u);
    }
    const open = path => base + '/marketing?fromPlan=' + path.split('/').at(-1);
    const current = () => store.marketing.details(project).brief;
    const other = await post(location + '/tasks/' + tasks.at(-1).id + '/proposal', { option: '1' });
    assert.equal((await send(open(location))).status, 404);
    assert.equal((await send(open(next) + '&revision=' + randomUUID())).status, 400);
    const alien = store.createProject({ title: 'Other', description: 'Other.', creator: 'Studio', media: 'film' });
    assert.equal((await send(open(next).replace(project, alien))).status, 404);
    const staged = await (await send(open(next))).text();
    if (!model) assert.ok(staged.includes('Fans of &lt;quiet suspense&gt;') && !staged.includes('Fans of <quiet suspense>'));
    assert.equal(current(), undefined);
    const expected = proposed[0].campaign;
    const mine = { ...expected, audience: 'My first audience' };
    if (screen) {
      await screen.goto(origin + next);
      await screen.getByRole('link', { name: 'Review campaign brief' }).tap();
      const form = screen.locator('#campaign-brief');
      for (const [field, value] of Object.entries(expected)) assert.equal(await form.locator('[name=' + field + ']').inputValue(), value);
      assert.ok(await form.locator('[name=goal]').evaluate(field => field.scrollHeight <= field.clientHeight));
      assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await form.locator('[name=audience]').fill(mine.audience);
      await Promise.all([screen.waitForNavigation(), form.getByRole('button', { name: 'Save brief' }).tap()]);
      await screen.goto(origin + open(other));
      assert.equal(await form.locator('[name=audience]').inputValue(), mine.audience);
      assert.ok((await form.innerText()).includes(proposed[1].campaign.audience));
    } else await post(base + '/marketing/brief', { ...mine, version: '0' });
    assert.equal((await send(base + '/marketing/brief', { ...proposed[1].campaign, version: '0' })).status, 409);
    assert.deepEqual({ ...current() }, { ...mine, version: 1 });
    assert.equal(store.marketing.details(project).revisions.length, 0);
    if (model) t.diagnostic(JSON.stringify(proposed.map(o => o.campaign)));
  }
  if (guideId === 'interactive') {
    const first = next.split('/').at(-1);
    const otherPlan = await post(location + '/tasks/' + tasks.at(-1).id + '/proposal', { option: '1' });
    const second = otherPlan.split('/').at(-1);
    const editor = base + '/content/playable-film';
    const open = editor + '?fromPlan=' + first;
    const missionPage = await (await send(next)).text();
    assert.ok(missionPage.includes(open));
    assert.equal((await send(editor + '?fromPlan=' + mission().id)).status, 404);
    assert.equal((await send(open + '&render=' + randomUUID())).status, 400);
    const alien = store.createProject({ title: 'Other', description: 'Other.', creator: 'Studio', media: 'film' });
    assert.equal((await send(open.replace(project, alien))).status, 404);
    const a = store.missions.playableProposal(project, first);
    const b = store.missions.playableProposal(project, second);
    assert.equal(a.brief, brief);
    assert.deepEqual([a.option, a.mode, b.option, b.mode], [0, 'after', 1, 'during']);
    assert.deepEqual(a.choices, b.choices);
    const staged = await (await send(open)).text();
    assert.ok(staged.includes('name="scene-s3-label"'));
    assert.ok(!staged.includes('Create private revision'));
    assert.equal(store.playableFilms.draft(project), null);
    if (model) {
      t.diagnostic(JSON.stringify({ opening: a.opening, choices: a.choices, waitChoice: a.waitChoice }));
      assert.match(a.choices[a.waitChoice - 1]?.outcome ?? '', /moon|night/iu);
      assert.match(a.choices[2 - a.waitChoice].outcome, /sunrise|dawn/iu);
    } else {
      assert.ok(staged.includes('Ring &lt;once&gt;'));
      assert.ok(!staged.includes('Ring <once>'));
      const save = { title: 'Night shift', version: '0', opening: 's1', intent: 'save',
        'scene-s1-label': 'My opening', 'scene-s2-label': 'Dawn', 'scene-s3-label': 'Moon', 'scene-s1-choice-0': 'Ring',
        'scene-s1-target-0': 's2', 'scene-s1-choice-1': 'Wait', 'scene-s1-target-1': 's3',
        'scene-s1-wait': '2', 'scene-s1-timing': 'after', 'scene-s1-seconds': '4' };
      if (browser) {
        const page = browser.contexts()[0].pages()[0];
        await page.goto(origin + next);
        await page.getByRole('link', { name: 'Open in playable film editor' }).click();
        assert.equal(await page.locator('[name="scene-s1-choice-0"]').inputValue(), 'Ring <once>');
        assert.equal(await page.locator('[name="scene-s1-wait"]').inputValue(), '2');
        assert.equal(await page.locator('[name="scene-s1-timing"]').inputValue(), 'after');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        await page.locator('[name="scene-s1-label"]').fill('My opening');
        await Promise.all([page.waitForNavigation(), page.getByRole('button', { name: 'Save draft' }).click()]);
      } else await post(open, save);
      const draft = () => store.playableFilms.draft(project);
      assert.deepEqual(draft().direction, a);
      const saved = draft();
      const alternate = await (await send(editor + '?fromPlan=' + second)).text();
      assert.ok(alternate.includes('value="My opening"'));
      assert.deepEqual(draft(), saved);
      assert.equal((await send(open, save)).status, 409);
      await post(editor, { ...save, version: '1', title: 'My cut', direction: 'forged' });
      assert.deepEqual(draft().direction, a);
      await post(editor, { ...save, version: '2', detachPlan: 'yes' });
      assert.equal(draft().direction, undefined);
      const detached = await (await send(editor)).text();
      assert.ok(detached.includes('value="My opening"'));
      assert.ok(!detached.includes('Chosen plan ·'));
    }
  }
  assert.equal(store.catalog().length, 0);
}
