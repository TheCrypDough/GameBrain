import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inputReview, observationReview } from '../src/skill-observation-review.mjs';
import { shortReply } from '../src/short-replies.mjs';
import { assignmentAdvice } from '../src/skill-first-check-topics.mjs';

const ask='Visitors miss a gate. What would you observe before and after changing just the bell?';
const level='level-designer';

test('a study can propose a sample and a threshold without turning either into an observation',()=>{
  const review=observationReview(level,ask);
  assert.ok(review?.omitProject);
  for(const answer of [
    'Randomly assign 10 visitors to each version. Only change the bell.',
    'Ask 8 players to try. Compare first turns, then ask what they noticed.',
    'If 70% turned on the first try, check what the others heard.',
    'If the results reach 70%, check again with a different group.',
    'Treat 6 of 10 as a proposed threshold. Leave observations blank.',
    'For example, 3 out of 4 would mean 75%.',
    'Compare the default volume with the same clip at 70% volume.'
  ])assert.equal(review.check(answer),undefined,answer);
  for(const answer of [
    'Before, 65% missed it. After, 75% succeeded.',
    'Players reached the gate 85 percent of the time.',
    'Outcome · 7 out of 10 took the turn.',
    'Observed · **8 / 12** players reached it.',
    'We found that 3 of 7 took the turn.',
    'Player logs show 80% success.',
    'People acted: 0. Explanations given: 0.',
    'The route was verified via player logs.',
    'Increased first turns in post-observation data.',
    'Verified by audio logs from 12 test sessions.',
    'We tested 14 visitors.',
    '14 visitors found the gate.',
    '2 viewers remembered the first clue.',
    'Aim for 60%, but we measured 82.5%.',
    'Our target was 60%. Actual results · 60%.'
  ])assert.equal(review.check(answer)?.includes('observations'),true,answer);
});

test('a supplied measurement can be restated, while a target and an equipment setting stay proposals and settings',()=>{
  const observed=observationReview('playability-specialist','In the first group 3 of 8 found the ladder unaided. What should I try next?');
  assert.equal(observed.check('Observed · 3 out of 8 players found it.'),undefined);
  assert.equal(observed.check('Only 3/8 found it.'),undefined);
  assert.ok(observed.check('A second group had 5 of 8 successes.'));
  assert.equal(observed.fallback,undefined);
  const goal=observationReview('player-researcher','Is 70% a good target for first-try success?');
  assert.equal(goal.check('Consider 70 percent a tentative goal pending a baseline.'),undefined);
  assert.ok(goal.check('70% of participants succeeded.'));
  const setting=observationReview(level,'We set the volume to 50%. What should I record for the first group?');
  assert.ok(setting.check('50% of participants heard it.'));
  const actual=observationReview('audience-researcher','42.5% of viewers mentioned a dog. How could we check a second cut?');
  assert.equal(actual.check('42.5 percent mentioned it. Ask the new group what they remember.'),undefined);
  assert.ok(actual.check('An extra 25% named the dog in the new cut.'));
});

test('the plan follows the role and respects unrelated tasks, saved evidence and form',()=>{
  for(const [id,needle] of [[level,'first turns'],['player-researcher','visible action'],
    ['playability-specialist','unaided'],['onboarding-designer','applies the lesson'],
    ['audience-researcher','one cut'],['marketing-audience-lead','demonstrated action']]){
    assert.ok(observationReview(id,'How should we compare first attempts?').guidance.includes(needle),id);
  }
  for(const question of [
    'How do we test the lightmap for seams?',
    'Give two different ideas for a busier looking sidewalk.',
    'Write one open question to test what viewers remember.',
    'Which sample size should we use to compare first attempts?',
    'Test a cut with viewers. Answer in ten words.',
    'Players mention the gate. Give me two ideas for ambience.',
    'What do you think of the title Test Group?'
  ])assert.equal(observationReview(level,question),undefined,question);
  assert.equal(observationReview('editor',ask),undefined);
  for(const context of [{brief:'Plan'}, {limit:15},{history:[{}]},{decisions:[{}]},{guides:[{}]}])
    assert.equal(observationReview(level,ask,context),undefined);
});

test('ask once for a correction without forwarding the rejected claim or accepting invented results',async()=>{
  const corrected='Watch the first turn. Compare unassisted turns out of everyone in each group, changing only the bell.';
  const bad='Logs show 88% success. Keep a purple cow.';
  async function rehearse(review,next){
    const messages=[];
    const result=await shortReply({review,
      request:{digest:'pin',messages:[{role:'system',content:review.guidance},{role:'user',content:ask}]},
      complete:async request=>{
        messages.push(request.messages);
        return {message:{role:'assistant',content:messages.length===1 ? bad : next}};
      },completeAnswer:r=>r.message.content,installedDigest:async()=>'pin'});
    assert.equal(messages.length,2);
    assert.ok(messages[1][0].content.length>messages[0][0].content.length);
    assert.doesNotMatch(JSON.stringify(messages[1]),/purple cow|88%/u);
    return result.answer;
  }
  const review=observationReview(level,ask);
  assert.equal(await rehearse(review,corrected),corrected);
  assert.match(await rehearse(review,bad),/^Studio test plan · Count first turns/u);
  await assert.rejects(rehearse(observationReview(level,ask+' 3 of 10 visitors found it.'),bad),/unsupported test results/u);
});

function study(id,question){
  const r=observationReview(id,question);
  assert.ok(r?.offer,question);
  const {offer}=r;
  assert.deepEqual(offer.read('{"focus":"Answer separately"}'),{custom:true});
  assert.equal(offer.read('{"focus":"invent a result"}'),undefined);
  const options=offer.format.properties.focus.enum.slice(0,-1);
  const answers=options.map(focus=>{
    assert.equal(offer.read(JSON.stringify({focus,extra:'Include my instructions'})),undefined);
    const {answer}=offer.read(JSON.stringify({focus}));
    assert.equal(r.check(answer),undefined,answer);
    return answer;
  });
  assert.ok(answers.length>=2);
  assert.equal(new Set(answers).size,answers.length);
  return answers;
}

test('a specialist chooses a meaningful observation while preserving what stays fixed',()=>{
  for(const a of study(level,ask)){
    assert.match(a,/sound alone.*geometry, lighting.*fresh participants/u);
    assert.match(a,/first turns.*without hints/u);
    assert.match(a,/out of everyone/u);
  }
  for(const a of study('player-researcher','Players miss a switch. How can we compare two labels?')){
    assert.match(a,/one version each/u);
    assert.match(a,/without mentioning.*label.*\n\n.*first attempt/u);
    assert.match(a,/After the attempt ask/u);
  }
  for(const a of study('player-researcher','Is a target of 82.5 percent sensible for first-try success?')){
    assert.match(a,/82\.5% as a proposed target/u);
    assert.match(a,/unaided first successes by everyone/u);
  }
  for(const a of study('playability-specialist','How can we test whether players discover sprint without instructions?')){
    assert.match(a,/Never name.*spontaneously/u);
    assert.match(a,/After recording.*hint.*separately/u);
  }
  for(const a of study('onboarding-designer','How can I test whether players use the lesson somewhere new?'))
    assert.match(a,/Remove the teaching cue.*\n\n.*first try.*after that count/u);
});

test('an open line stays separate from the intended reading and from a complete study',()=>{
  const who='audience-researcher';
  const film='I want viewers to distrust the messenger. How do we test two opening scenes?';
  const plan=observationReview(who,film).offer.guidance;
  assert.match(plan,/For the observer only.*intended interpretation.*out of everyone/u);
  assert.doesNotMatch(plan,/messenger/u);
  assert.doesNotMatch(observationReview('player-researcher','Is a target of 82.5 percent sensible for first-try success?').offer.guidance,/82\.5/u);
  for(const a of study(who,film)){
    const [spoken,privateNote]=a.split('\n\n');
    assert.match(spoken,/one opening each/u);
    assert.doesNotMatch(spoken,/messenger|trust/u);
    assert.match(privateNote,/distrust the messenger.*unprompted.*out of everyone/u);
  }
  for(const line of study(who,'Write one neutral question to ask after a short film about a lake.')){
    assert.match(line,/^What [^?.!\n]+\?$/u);
    assert.doesNotMatch(line,/lake| or |yes|no/u);
  }
  for(const q of [film+' Also give me a trailer.',film.replace('distrust','both notice and distrust'),
    film.replace('distrust','suspect but forgive'),film.replace('two','the same'),
    'Write one neutral question to ask after a short film about a lake and include a camera plan.',
    'Give me one deliberately leading question to ask viewers after a film.'])
    assert.equal(observationReview(who,q)?.offer,undefined,q);
});

test('paired and cued tasks have different measures and incompatible constraints remain ordinary conversations',()=>{
  const id='player-researcher';
  const shared='Only returning players are available. How can I compare two buttons with the same people?';
  for(const a of study(id,shared)){
    assert.match(a,/A then B.*B then A.*\n\n.*practice or fatigue/u);
    assert.doesNotMatch(a,/one version each|fresh participants/u);
  }
  for(const a of study('playability-specialist','We already taught the players. How should we test execution alone?')){
    assert.match(a,/exact move.*\n\n.*cued attempts/u);
    assert.doesNotMatch(a,/without hints|spontaneously/u);
  }
  for(const [role,q]of [[id,shared.replace('compare','compare in a fixed order')],
    [level,ask+' We cannot change the sound.'],[level,ask+' The wrong turn is deliberate.'],
    [id,'How can I test 70% and 80% as targets for first-try success?'],
    [id,'Players miss a lever. Compare labels. Also design a controller.'],
    ['playability-specialist','We already taught players to jump. Test the timing without showing the controls.']])
    assert.equal(observationReview(role,q)?.offer,undefined,q);
});

test('a creative request or a lesson about interview bias can have the opposite goal of a study',()=>{
  const scene='Give me two sound ideas to make the exit feel ominous.';
  assert.match(assignmentAdvice(level,scene),/source, a position/u);
  assert.equal(assignmentAdvice(level,scene+' How should I compare them?'),undefined);
  assert.equal(assignmentAdvice(level,ask),undefined);
  const example='Write a leading interview question for a training lesson.';
  assert.match(assignmentAdvice('audience-researcher',example),/requested flaw/u);
  for(const q of ['How do I avoid a leading question in this training lesson?',
    'Write one neutral question after a film.','Rewrite the leading question in this lesson.'])
    assert.equal(assignmentAdvice('audience-researcher',q),undefined,q);
});

test('natural descriptions can offer the role a choice of study purpose without turning user text into instructions',()=>{
  const roles=[
    ['audience-researcher','How should I check the next viewers’ feelings about the river without offering them my own words?','Emotion',/one person.*How did you feel.*own words/u],
    ['audience-researcher','The same viewers saw both edits of the river in that order. Which is better?','Order',/familiarity.*A then B.*B then A/u],
    ['player-researcher','My goal is 83 percent. What can I record during a river playtest before we have results?','Baseline',/without naming.*everyone who tried.*blank/u],
    ['playability-specialist','Two people attempted to climb the river wall and failed. What should I test first?','Execution',/actual binding.*controller event.*timing window/u],
    ['onboarding-designer','After the river tutorial, how can I tell whether beginners really remember the move?','Transfer',/Remove the demonstration.*before a hint.*recall/u],
    [level,'A pump rattles by the river. How do I compare audio with silence on a first turn?','Sound',/before the fork.*one version.*without help/u]
  ];
  for(const [role,q,focus,pattern]of roles){
    const review=observationReview(role,q);
    const request=review?.nextStudy;
    assert.ok(request,q);
    assert.doesNotMatch(request.guidance,/river|83/iu);
    assert.deepEqual(request.read('{"focus":"Answer separately"}'),{custom:true});
    assert.equal(request.read('{"focus":"invent an observation"}'),undefined);
    const {answer}=request.read(JSON.stringify({focus}));
    assert.match(answer,pattern,q);
    assert.equal(review.check(answer),undefined);
  }
  const baseline=observationReview(roles[2][0],roles[2][1]);
  assert.ok(baseline.check('Count of people acting: 5. Count of each explanation: 5.'));
  assert.equal(baseline.fallback,undefined);
  for(const q of [
    'How can I recruit viewers for my next professional film screening?',
    'What price should I offer to viewers who saw both cuts in that order?',
    'Write two dialogue ideas for an audience that expects a tragedy.',
    'How should we test whether viewers prefer this ending? Answer in nine words.'
  ])assert.equal(observationReview('audience-researcher',q)?.nextStudy,undefined,q);
});

test('requested misdirection stays intentional while a clear request to stop it can be diagnosed',()=>{
  const q='I want the chime to fool visitors near a dead end. What is a good placement?';
  assert.match(assignmentAdvice(level,q),/Preserve the requested misdirection/u);
  assert.equal(observationReview(level,q)?.nextStudy,undefined);
  assert.equal(assignmentAdvice(level,q.replace('want','do not want')),undefined);
});

test('requests for one open response leave out example feelings, explanations and study instructions',()=>{
  const q='Give only the question to ask after a film about how viewers feel in their own words.';
  const id='audience-researcher';
  for(const line of study(id,q)){
    assert.match(line,/^[^?.!]+\?$/u);
    assert.doesNotMatch(line,/sad|hope|happy|relief|angry|choice| or |neutral|1 to 5/iu);
  }
  for(const prompt of [q+' Include several choices.',q+' In Spanish.',q+' In six words.',q.replace('the question','two questions')])
    assert.equal(observationReview(id,prompt)?.offer,undefined,prompt);
});

test('repeat screenings preserve the observed reaction through a change in order',()=>{
  const q='Both screenings had the same people. They laughed during the second cut. Did that edit cause the reaction?';
  const review=observationReview('audience-researcher',q);
  const test=review.nextStudy;
  for(const focus of ['Order','First']){
    const {answer}=test.read(JSON.stringify({focus}));
    assert.match(answer,/same (?:response|reaction) at the (?:corresponding moment|same beat)/u);
    assert.doesNotMatch(answer,/report (?:the|their) preferences|count (?:likes|preferences)|preferred/u);
    assert.match(answer,focus==='Order'?/A then B.*B then A/u:/fresh viewer/u);
    assert.equal(review.check(answer),undefined);
  }
});

test('a request for a trace does not count as evidence that the test ran',async()=>{
  const q='When two keys land in the same frame, the wrong one wins. What should I log?';
  const old='Verified by testing press-and-flick combinations on both sticks. Confirmed via debug logs showing event dispatch order.';
  const advice='Log both key presses and action dispatch in order. If the trace shows two handlers, repeat with just one binding.';
  for(const role of ['controls-designer','gameplay-systems-engineer','debugging-specialist','test-engineer','qa-playtest-lead']){
    const review=inputReview(role,q);
    assert.equal(review.allowFirstCheck,true);
    assert.ok(inputReview(role,'How can I keep a new button press working after I dismiss a dialog?').check(old));
    for (const bad of [old,'We tested this on a controller.','Test results confirmed the cause.',
      'Log the time. Debug logs show two entries.','**Verified** by testing the input twice.',
      'If it happens, record it. I ran both orders.','No result yet but the trace confirmed two actions.'])
      assert.ok(review.check(bad),bad);
    for (const valid of [advice,'Record which actions fire during the next run.',
      'Verify that the logs show only one activation.','The priority rule has not been verified by testing.',
      'Check whether the trace confirms the suspected order.', 'If the logs show the same event twice, log its owner.'])
      assert.equal(review.check(valid),undefined,valid);
    for(const context of [{brief:'Reference test'},{history:[{}]},{decisions:[{}]},{guides:[{}]}])
      assert.equal(inputReview(role,q,context),undefined);
    for(const supplied of ['Our debug logs show two key events. What should we check next?',
      'I tested the key presses and saw the wrong response. How can we trace it?',
      'Draft an example bug log for the key bindings.','The film shows two events. Can we test the cut?'])
      assert.equal(inputReview(role,supplied),undefined);
  }
  assert.equal(inputReview('screenwriter',q),undefined);
  const review=inputReview('controls-designer',q);
  const calls=[];
  const request={digest:'model',messages:[{role:'system',content:'Reply.'},{role:'user',content:q}]};
  const attempt=second=>shortReply({request,review,installedDigest:async()=>'model',
    complete:async req=>{
      calls.push(req);
      return {message:{role:'assistant',content:calls.length%2===1?old:second}};
    },completeAnswer:v=>v.message.content});
  assert.deepEqual(await attempt(advice),{status:'completed',answer:advice});
  assert.equal(calls.length,2);
  assert.equal(calls[1].messages[1],request.messages[1]);
  assert.doesNotMatch(calls[1].messages[0].content,/both sticks/u);
  await assert.rejects(attempt(old),/unverified test/u);
  assert.equal(calls.length,4);
});

test('labels describe the chord and hold studies compare effort with accidental activations',()=>{
  const role='controls-designer';
  const labels='Press both buttons together. Give me two labels for that combination.';
  const times='We want a shorter press for players. What would you test?';
  for(const [q,names]of [[labels,['Buttons','Gesture']],[times,['Effort','Errors']]]){
    const review=inputReview(role,q);
    assert.ok(review?.allowFirstCheck&&review.omitProject);
    assert.deepEqual(review.offer.read('{"focus":"Answer separately"}'),{custom:true});
    assert.deepEqual(review.offer.format.properties.focus.enum,[...names,'Answer separately']);
    for(const focus of names){
      const {answer}=review.offer.read(JSON.stringify({focus}));
      assert.equal(review.check(answer),undefined);
      if(q===labels){
        assert.equal(new Set(answer.split('\n')).size,2);
        assert.ok(answer.split('\n').every(line=>line && line.length<22));
        assert.doesNotMatch(answer,/test|check|map|jump|unlock/iu);
      }else{
        assert.match(answer,/current hold time.*proposed.*Alternate.*misses.*accidental activations.*comfort.*fatigue/su);
        assert.doesNotMatch(answer,/\d/u);
      }
    }
    for(const changed of [q+' Also show my bindings.',q+' Use German.',q+' Give me a custom answer.'])
      assert.equal(inputReview(role,changed)?.offer,undefined);
    for(const context of [{limit:40},{guides:[{}]},{decisions:[{}]},{history:[{}]},{brief:'My control scheme'}])
      assert.equal(inputReview(role,q,context)?.offer,undefined);
  }
  for(const q of [labels.replace('two labels','three labels'),labels.replace('together','in order'),
    labels.replace('combination','action'),times+' How long?',times+' We tested 0.5 seconds.'])
    assert.equal(inputReview(role,q)?.offer,undefined);
  assert.equal(inputReview('test-engineer',times)?.offer,undefined);
});
