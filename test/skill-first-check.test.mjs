import assert from 'node:assert/strict';
import { test } from 'node:test';
import { roleSkill, skillAdvice } from '../src/role-skills.mjs';
import { specialistTeams, studioLeadership } from '../src/specialist-roster.mjs';
import { firstCheck, selectCheck } from '../src/skill-first-check.mjs';

const members=[...studioLeadership,...specialistTeams.flatMap(team=>[team.lead,...team.specialists])];
const roles=members.map(role=>roleSkill(role.id)).filter(skill=>skill.firstChecks);
const question='A fast moving prop seems to pass through the floor. How do I tell whether the collision was actually missed?';
const id='physics-engineer';

test('the two checks are part of the individual pinned skill and keep its method intact',()=>{
  const unique=new Set();
  assert.equal(roles.length,56);
  for(const skill of roles) {
    const {scope,options}=skill.firstChecks;
    assert.ok(scope.length>25 && Object.isFrozen(skill.firstChecks) && Object.isFrozen(options));
    assert.equal(options.length,2);
    const offer=firstCheck(skill.roleId,'What should I test first in this situation? '+scope);
    assert.ok(offer,skill.roleId);
    assert.deepEqual(offer.format.properties.test.enum,[...options.map(o=>o.title),'Answer separately']);
    assert.deepEqual(offer.read('{"test":"Answer separately"}'),{custom:true});
    for(const entry of options) {
      assert.ok(Object.isFrozen(entry) && entry.test.length>50 && !unique.has(entry.test));
      unique.add(entry.test);
      const {answer}=offer.read(JSON.stringify({test:entry.title}));
      assert.ok(answer.startsWith('First check · '+entry.title+'\n'+entry.test));
      assert.ok(skill.steps.every(s=>answer.includes(s)));
      assert.ok(!answer.includes(skill.example));
      assert.ok(answer.length<1200);
      assert.ok(!answer.includes(options.find(o=>o!==entry).test));
    }
  }
});

test('a constrained brief or a follow-up gets its own answer',()=>{
  assert.ok(firstCheck(id,question));
  for (const extra of [{guides:[{}]},{history:[{}]},{limit:120},{brief:'cue'},{decisions:[{}]}]) {
    assert.equal(firstCheck(id,question,extra),undefined);
  }
  for (const prefix of ['Write a script. ','Use the previous decision. ','In two sentences. ',
    'Show three examples. ','Only 15 words. ','Translate this. ','Give me a checklist. ',
    'Use a table. ','Give another approach. ','No templates. ','Give a custom test. ',
    'Include citations. ','Refer to https://example.org/help. ','Where is the file? ']) {
    assert.equal(firstCheck(id,prefix+question),undefined,prefix);
  }
  for (const role of ['screenwriter','score-composer','unknown','audience-experience-judge'])
    assert.equal(firstCheck(role,question),undefined);
});

test('refuse malformed choices, incomplete text, tool calls and a different model',async()=>{
  const offer=firstCheck(id,question);
  const request={digest:'a',messages:[{role:'system',content:'Study only.'},{role:'user',content:question}]};
  const original=structuredClone(request);
  const run=(content,update={},digest='a')=>selectCheck(offer,{request,
    complete:async payload=>{
      assert.equal(payload.format,offer.format);
      assert.equal(payload.structured,true);
      assert.equal(payload.messages[1].content,question);
      assert.ok(payload.messages[0].content.includes(offer.guidance));
      return {message:{role:'assistant',content},...update};
    },
    installedDigest:async()=>digest,completeAnswer:r=>r.message.content});
  for(const value of ['{}','null','not json','[]','{"test":"made up"}','{"test":"The crossing","other":0}'])
    await assert.rejects(run(value));
  const pick='{"test":"The crossing"}';
  await assert.rejects(run(pick,{truncated:true}));
  await assert.rejects(run(pick,{message:{role:'assistant',content:pick,tool_calls:[{}]}}));
  await assert.rejects(run(pick,{message:{role:'system',content:pick}}));
  await assert.rejects(run(pick,{},'b'),/changed/u);
  assert.equal(await run('{"test":"Answer separately"}'),undefined);
  const answer=await run(pick);
  assert.equal(answer.status,'completed');
  assert.match(answer.answer,/swept segment/u);
  assert.deepEqual(request,original);
});

test('similar subjects with different jobs remain ordinary questions',()=>{
  const neighbors=[
    ['controls-designer',
      'The steering is reliable with both sticks. How do I display the new movement binding in a controls menu?'],
    ['map-designer',
      'Our map routes everyone to the right platform. What should distinguish safe and dangerous territory at a glance?'],
    ['encounter-designer',
      'One patrol is too easy to outrun. What should I vary to keep the chase fun without increasing the patrol speed?'],
    ['color-gradients-specialist',
      'The gradient in our trailer is smooth. How do I pick a palette for a cold sky as the story progresses?'],
    ['cloth-and-deformation-specialist',
      'The cloth looks fine in the bake. How should I simplify it for a distant crowd without changing the silhouette?'],
    ['casting-director',
      'An actor has agreed to perform a physical stunt. What kind of safety specialist belongs in the rehearsal?'],
    ['ui-ux-accessibility-lead',
      'The overlay is clear on both displays. How can I test if vibration feedback identifies the wrong button?'],
    ['engineering-lead',
      'When a menu freezes after a checkpoint, how should I divide investigation between rendering and game logic?'],
    ['documentation-researcher',
      'How should we organize links to the current tutorials for a beginner who has never opened the editor?'],
    ['forum-researcher',
      'There are hundreds of posts about our update. What should I record when summarizing feedback about art direction?'],
    ['ios-release-specialist',
      'We support iPhone and iPad. How should a pause menu rearrange itself across rotation and different safe areas?'],
    ['film-delivery-specialist',
      'We have sharp text in the final film but the credits crop on a television. What should the delivery team check?'],
    ['project-lead',
      'We have two editors sharing a project with deadlines a week apart. What belongs in a conflict-free handoff?'],
    ['overall-design-specialist',
      'Players love the speed bonus but the score panel overflows on a narrow screen. What should I keep visible?'],
    ['color-direction-specialist',
      'Three scenes span childhood to adulthood. How could I show age through a gradual change of palette without a caption?'],
    ['immersiveness-specialist',
      'A companion calls from outside an otherwise silent room. How can we make its absence meaningful to the player?'],
    ['game-systems-lead',
      'Runners can swap teams during the match. What should the score display do about past laps?'],
    ['mechanics-designer',
      'Only one actor can climb a ladder. How should I tune acceleration so I can land on the last rung?'],
    ['progression-designer',
      'Veterans already know all the abilities. What can I reward after the last level besides higher stats?'],
    ['level-designer',
      'Players can see the correct door and approach it easily. What should happen if it slams shut in the middle of a chase?'],
    ['action-combat-designer',
      'An enemy changes its intention when a friend falls. How could we show this with the enemy’s stance?'],
    ['first-person-shooter-specialist',
      'Eye strain gets worse in our toy paint game after walking for a while. What are some motion comfort tests?'],
    ['3d-life-simulation-specialist',
      'Neighbors in a small town forget any trust they built by the next day. How can friendship fade slowly?'],
    ['sidescroller-specialist',
      'A leftward jump works just fine, but the character art looks squashed. How do I keep a consistent silhouette on landing?'],
    ['stealth-action-specialist',
      'My sentries already remember noises correctly. How could their uniforms signal two opposed factions in low light?'],
    ['game-writer',
      'I need a conversation between a pilot and her aunt in a shopping queue. Give me the first thing each says.'],
    ['quest-writer',
      'Two rival factions have given the same job to the player. How do I let the player negotiate a truce?'],
    ['narrative-continuity-specialist',
      'The token stays in the same hands. Winter turns to summer in what appears to be a day. What should we flag?'],
    ['free-asset-scout',
      'We need footsteps from licensed recordings. What should we listen for when choosing among free sound libraries?'],
    ['2d-artist',
      'I only need a palette for two ferry companies. How do I suggest long-standing rivalry through shape and line?'],
    ['texture-and-materials-artist',
      'The metal surface tones look consistent in both programs but its scale seems wrong. How do I measure texel density?'],
    ['makeup-designer',
      'The final face never appears on screen. What should I plan for weathering a miner’s gloves and boots?'],
    ['technical-art-lead',
      'I need two artists to work on the same rig without breaking the file. How should we coordinate their changes?'],
    ['vfx-artist',
      'A water impact needs to feel heavy for a static title card. Give me a thumbnail idea for an empty lake.'],
    ['rendering-and-shader-specialist',
      'The surface is stable during play but a transparent window erases the sky when seen from inside. How do I debug draw order?'],
    ['rigging-specialist',
      'The wrist and prop are steady, but the elbow loses volume during a full bend. Which weights do I inspect?'],
    ['world-model-and-backdrop-specialist',
      'The camera is locked and nothing moves. How can we blend the horizon of a painted backdrop with a real sky?'],
    ['environment-simulation-lead',
      'The field direction agrees on both sides. What is a cheap way to choose which distant trees should animate?'],
    ['terrain-generation-specialist',
      'The edges are seamless but the whole terrain import is twice the correct width. What calibration points should I check?'],
    ['cinematics-editorial-lead',
      'All the interactive shots are locked. How can we improve the timing of the film credits without another camera setup?'],
    ['cutaway-and-sequence-planner',
      'The conversation has no insert. How do I establish which side of the room the off-screen speaker is on?'],
    ['audio-performance-lead',
      'The warning is now easy to hear. How should the actor communicate that the warning is a lie?'],
    ['sound-effects-designer',
      'We want to hear distant choir voices stretch into a steam whistle. What should I try with recordings of each?'],
    ['onboarding-designer',
      'New players learn release easily but cannot tell the online mode from the local mode. What should I show at startup?'],
    ['accessibility-specialist',
      'The clue is visible and audible. How do I let a player finish this sequence using a single switch?'],
    ['npc-behavior-engineer',
      'The porter gets to his destination easily. How can I make him show he remembers our previous conversation?'],
    ['physics-engineer',
      'Collisions always register. What should I test to keep a stalled pendulum from gaining energy while at rest?'],
    ['database-engineer',
      'I have several thousand shots with the same names. What index should I use for fast filtering by scene?'],
    ['workarounds-and-fixes-specialist',
      'We have two reports of a hard crash but neither can reproduce it. What facts would help us find the shared cause?'],
    ['player-researcher',
      'I have no participants yet. How do I recruit experienced musicians for a first rhythm game playtest?'],
    ['linux-release-specialist',
      'Omarchy loads the right revision and holds the correct tasks. How should I test my controller under Wayland?'],
    ['macos-release-specialist',
      'The distributed package is running fine. How should I investigate a cursor jump on the second monitor?'],
    ['nintendo-switch-release-specialist',
      'The cursor works during docking. How do I evaluate battery drain during a continuous handheld run?'],
    ['publishing-coordinator',
      'The approved build is the same. How should I organize the credit order for two translators and a studio?'],
    ['launch-producer',
      'The demo has been retired. What are the production dependencies for recording a live cast interview after launch?'],
    ['growth-strategist',
      'Our starts are great now. How can I measure who returns after a week without collecting names?']
  ];
  assert.deepEqual(new Set(neighbors.map(([id])=>id)),new Set(roles.map(s=>s.roleId)));
  for(const [id,request] of neighbors)assert.equal(firstCheck(id,request),undefined,id);
});

test('artists and audio leads distinguish a visual edge or mix comparison from instructions about output',()=>{
  const sound='The last syllable of the voice gets buried under a cymbal. How would you divide an A/B test across the mix team?';
  const art='My transparent sprite shows a jagged outline after scaling down. How should I test its edges at both sizes?';
  for(const [role,issue,exceptions] of [
    ['audio-performance-lead',sound,['Listen to files A/B.','Use mix/A.wav.', 'Answer in JSON.','See https://example.test/ab.']],
    ['2d-artist',art,['Give a clean outline of the tests.','Outline your method.','Draw three alternatives.','Answer as a table.']]
  ]) {
    const available=firstCheck(role,issue);
    assert.ok(available?.format);
    for(const constraint of exceptions)assert.equal(firstCheck(role,issue+' '+constraint),undefined,constraint);
    for(const context of [{brief:'The character is underwater.'},{limit:80},{history:[{}]},{guides:[{}]},{decisions:[{}]}])
      assert.equal(firstCheck(role,issue,context),undefined);
  }
});

test('a test about a route, aim or a reference does not swallow an instruction about format',()=>{
  for (const [id,question,extra] of [
    ['map-designer','How do I guide the player to a map goal on a different floor at the same location?', 'Use our guide.'],
    ['first-person-shooter-specialist','The cursor is clear but foam clips the column. Which rays should we draw?', 'Draw both as a diagram.'],
    ['documentation-researcher','How can we verify a setting that changed versions in a tutorial without guessing the API?', 'List the API names.'],
    ['forum-researcher','How do we check if a fix on a forum after a patch applies to another platform?', 'Show a patch.']
  ]){
    assert.ok(firstCheck(id,question),id);
    assert.equal(firstCheck(id,question+' '+extra),undefined,id);
  }
  const offer=firstCheck('rigging-specialist','A foot slips when I switch constraints. How can I keep the plant?');
  for(const test of offer.format.properties.test.enum.slice(0,2)){
    const {answer}=offer.read(JSON.stringify({test}));
    assert.doesNotMatch(answer,/wrist/iu);
    assert.match(answer,/joint/u);
  }
});

test('a subject can name the source or guide without asking for a citation',()=>{
  for(const [role,question] of [
    ['engineering-lead','An event arrives late in the game. How do we compare the source timeline and serialized tick?'],
    ['documentation-researcher','A guide for an older version mentions an import switch that went missing. Which build should I check?'],
    ['forum-researcher','The forum mentions a hotfix for a different renderer. What should I verify in our build?'],
    ['ios-release-specialist','How should I check that a physical iPad recovers after an interruption during a save?'],
    ['film-delivery-specialist','Our dialogue is late in the exported movie. How do we check for drift in the review app?'],
    ['film-delivery-specialist','The picture and sound are not in sync in our final film. What should I check first?'],
  ]){
    assert.ok(firstCheck(role,question),role);
    assert.equal(firstCheck(role,question+' Provide the official source.'),undefined);
    assert.equal(firstCheck(role,question,{history:[{}]}),undefined);
  }
  for(const question of [
    'The audio is in sync. What can I compare for a missing shadow detail in the export?',
    'The sound is in perfect sync. What could have caused the film to look so flat?',
    'Our sync is fine in the player. How can I test a crop in the final deliverable?'
  ])assert.equal(firstCheck('film-delivery-specialist',question),undefined);
  assert.equal(firstCheck('documentation-researcher',
    'Give me a guide for the previous version. How should I migrate each import setting?'),undefined);
});

test('a second problem has its own method and stays separate from the original checks',()=>{
  const twice=roles.filter(s=>s.relatedChecks);
  assert.equal(twice.length,10);
  const seen=new Set();
  for(const {roleId,pin,steps,check,example,firstChecks,relatedChecks:related} of twice) {
    assert.equal(pin.version,roleId==='controls-designer'?'1.3.1':'1.3.0');
    assert.equal(related.options.length,2);
    assert.ok([related,related.options,related.steps,...related.options].every(Object.isFrozen));
    const request='What should I test first in this situation? '+related.scope;
    const offer=firstCheck(roleId,request);
    assert.ok(offer,roleId);
    const tests=related.options.map(o=>o.title);
    assert.deepEqual(offer.format.properties.test.enum,[...tests,'Answer separately']);
    const advice=skillAdvice(pin,roleId,true,false,request);
    assert.ok(advice.length<1200 && !advice.includes(check));
    assert.ok(related.steps.every(s=>advice.includes(s)));
    assert.ok(!steps.some(s=>advice.includes(s)));
    assert.ok(!advice.includes(example));
    assert.deepEqual(offer.read('{"test":"Answer separately"}'),{custom:true});
    for(const choice of related.options) {
      assert.ok(choice.test.length>50 && !seen.has(choice.test));
      seen.add(choice.test);
      const {answer}=offer.read(JSON.stringify({test:choice.title}));
      assert.equal(answer,'First check · '+choice.title+'\n'+choice.test+'\n\n'+related.steps.join('\n\n'));
      assert.ok(answer.length<1200);
      assert.ok(!steps.some(s=>answer.includes(s)));
      assert.ok(!firstChecks.options.some(o=>offer.guidance.includes(o.test)));
    }
    for(const ctx of [{limit:60},{brief:'Fixed cue'},{guides:[{}]},{decisions:[{}]},{history:[{}]}])
      assert.equal(firstCheck(roleId,request,ctx),undefined);
    for(const extra of [' Use a table.',' Give me a different test.',' Include citations.',' Write a scene.'])
      assert.equal(firstCheck(roleId,request+extra),undefined);
  }
});

test('ordinary phrasing can reach a related problem without capturing adjacent work',()=>{
  const pairs=[
    ['npc-behavior-engineer',
     'Only one ticket remains and two bots both claim it. What trace would explain the duplicate?',
     'The two bots both take cover near the same rock. What would make this look less mechanical?'],
    ['controls-designer',
     'I keep a key down to dismiss a dialog. How can I keep it from activating a second binding?',
     'I want to hold a key for less time to open a menu. What should I check with players?'],
    ['sound-effects-designer',
     'My footsteps get buried under music. Which comparison should I listen to?',
     'What would make these two footsteps sound like bare feet on tile?'],
    ['vfx-artist',
     'Our ash particles hide the hands as they meet. Which adjustment do we test first?',
     'I want extra particles on a bare stage. Which shapes suggest cold ash?'],
    ['cinematics-editorial-lead',
     'The runner flips direction on screen in a second shot. How would we fix that cut?',
     'Which camera height should the board team try for the last shot of a runner?']
  ];
  for(const [id,question,other] of pairs){
    const skill=roleSkill(id);
    assert.equal(firstCheck(id,question)?.format.properties.test.enum[0],skill.relatedChecks.options[0].title,id);
    assert.equal(firstCheck(id,other),undefined,id);
  }
  const setting='Two actors read the same line from a dining table. How can I compare them fairly?';
  assert.ok(firstCheck('casting-director',setting));
  assert.equal(firstCheck('casting-director',setting+' Use a table.'),undefined);
  assert.equal(firstCheck('world-model-and-backdrop-specialist',
    'The camera is locked and nothing moves in our flat landscape. How should we match the horizon?'),undefined);
});

test('a first test follows the failure across settings, equipment and ways of asking',()=>{
  const cases=[
    ['npc-behavior-engineer','A miner loses consciousness with a reservation. Another bot is stuck waiting. What needs releasing?'],
    ['stealth-action-specialist','Is the lookout seeing us through solid rock or hearing my partner move?'],
    ['progression-designer','Two paths feed a shared rank. One advances more slowly. Which rewards do we compare first?'],
    ['sidescroller-specialist','Jumping on an uncapped build hits a beam that I can clear with a cap. Where should I check?'],
    ['level-designer','Visitors keep following the wrong flag in circles. Could the flag be misleading them?'],
    ['sound-effects-designer','My signal disappears under the crowd, but sounds great alone. I want a small adjustment.'],
    ['cutaway-and-sequence-planner','During a reaction insert we lose eight frames. Does the foot land in the same place when we come back?'],
    ['vfx-artist','The mist makes the sign from our dancer impossible to read. Which change should I compare?'],
    ['cinematics-editorial-lead','The car travels left to right, then seems to head back in the next shot. What should I ask the board artist and editor to try?'],
    ['cloth-and-deformation-specialist','The harness clips the belt. Could this come from the rig? How can we distinguish it from the solver?',true],
    ['makeup-designer','The cut above the eyebrow is visible in the aftermath. Which look should match the scene before the fall?',true],
    ['casting-director','I do not want mic quality to affect my choice of two voice auditions. Which check would be fair?',true]
  ];
  for(const [role,q,primary]of cases) {
    const skill=roleSkill(role);
    const checks=primary?skill.firstChecks:skill.relatedChecks;
    assert.deepEqual(firstCheck(role,q)?.format.properties.test.enum, [...checks.options.map(c=>c.title),'Answer separately'],role);
    assert.equal(firstCheck(role,q+' Give me a table.'),undefined);
    assert.equal(firstCheck(role,q,{history:[{}]}),undefined);
  }
});

test('requested work and reference restrictions take priority over a familiar problem',()=>{
  const cases=[
    ['progression-designer','Veterans spend hours unlocking levels. Rename the ranks to suit a cooking game.'],
    ['npc-behavior-engineer','Two guards carry the same token at once. Suggest names for the guards and a motive for each.'],
    ['sound-effects-designer','A sound is deliberately buried by traffic. What should I call this effect?'],
    ['makeup-designer','The performer cannot share face photos. How can we record the makeup for a pickup?'],
    ['makeup-designer','What would a private makeup continuity record look like without images of our actor?'],
    ['casting-director','Two actors spoke the same line. I do not want a second read. Which test would be fair?'],
    ['cutaway-and-sequence-planner','The insert holds for six frames. Which hand movement matches? What are three alternatives?'],
    ['cinematics-editorial-lead','After a cut our actor moves in the opposite direction. Can you draw the storyboard?']
  ];
  for(const [id,q]of cases)assert.equal(firstCheck(id,q),undefined,id);
  const [,privateBrief]=cases[3],role='makeup-designer';
  const advice=skillAdvice(roleSkill(role).pin,role,true,false,privateBrief);
  assert.match(advice,/without (?:a |any )?(?:photos|images)|photo-free/iu);
  assert.doesNotMatch(advice,/camera test|shots? under|face photos?/iu);
  const [id,names]=cases[0];
  assert.doesNotMatch(skillAdvice(roleSkill(id).pin,id,true,false,names),/time to unlock/iu);
});

test('creator intent and requested writing keep a deliberate effect out of the repair menu',()=>{
  const cases=[
    ['level-designer','Our visitors follow the wrong path on purpose. What should they discover beyond the detour?'],
    ['sound-effects-designer','The sound is deliberately buried under the music. How would you indicate this for someone playing silently?'],
    ['sound-effects-designer','What caption describes the whistle disappearing under the sound of the wind?'],
    ['npc-behavior-engineer','Two characters grab the only ball together. Could you suggest a quip for the referee?'],
    ['cinematics-editorial-lead','After a cut the vehicle appears to reverse direction. It is meant to be a surprise. What detail might make the twist pay off?']
  ];
  for(const [id,q]of cases) {
    const skill=roleSkill(id);
    assert.equal(firstCheck(id,q),undefined,id);
    for(const detailed of [true,false]){
      const advice=skillAdvice(skill.pin,id,detailed,false,q);
      assert.match(advice,/deliberate/u);
      assert.ok(!skill.relatedChecks.steps.some(s=>advice.includes(s)));
    }
  }
  const id='sound-effects-designer';
  assert.ok(firstCheck(id,'The sound is not supposed to disappear under the music. What should I change first?'));
  assert.ok(firstCheck(id,'The sound is unexpectedly buried under the music. What should I change first?'));
});

test('controls separate a conflict inside an update from one event crossing a boundary',()=>{
  const role='controls-designer',skill=roleSkill(role);
  const order=[
    'Two controller buttons in the same update send the wrong action. What should I record?',
    'My keys are mapped separately. Pressing both sometimes triggers the wrong move. Which test comes first?',
    'A flick and a press together trigger quick use when I steer with either stick. How should I test it?'
  ];
  const crossing=[
    'A opens inventory and instantly confirms the first item. Is one press doing this twice?',
    'Space advances a dialogue and also selects an answer. What can I trace for the same keypress?',
    'Holding the trigger to close a store makes my character dive as play resumes. Can I prove where this happens?',
    'A button fires again on entering the menu. How could we test whether it comes from the original input?',
    'When I press skip to leave a film overlay the same button fires a weapon on return. How do I test a fast second tap?'
  ];
  for(const [prompts,method,avoid] of [[order,skill,skill.relatedChecks],[crossing,skill.relatedChecks,skill]]){
    for(const q of prompts) {
      const offer=firstCheck(role,q);
      assert.ok(offer,q);
      assert.deepEqual(offer.read('{"test":"Answer separately"}'),{custom:true});
      const advice=skillAdvice(skill.pin,role,true,false,q);
      assert.ok(method.steps.every(line=>advice.includes(line)),q);
      for(const {title}of (method.options??skill.firstChecks.options)){
        const {answer}=offer.read(JSON.stringify({test:title}));
        assert.ok(method.steps.every(line=>answer.includes(line)));
        assert.ok(!avoid.steps.some(line=>answer.includes(line)));
        if(method===skill){
          assert.match(answer,/each input alone.*both orders.*priority.*single press/su);
          assert.match(answer,/preserve all steering.*remappable press/su);
          assert.doesNotMatch(answer,/stick|flick|flare/iu);
        }else{
          assert.match(answer,/event ID.*held state.*until release.*one frame.*exactly once/su);
          assert.doesNotMatch(answer,/steer|quick use|priority/iu);
        }
      }
      for(const prior of [{brief:'Keep the current chord'},{guides:[{}]},{decisions:[{}]},{history:[{}]}])
        assert.equal(firstCheck(role,q,prior),undefined);
      assert.equal(firstCheck(role,q+' Give me pseudocode.'),undefined);
    }
  }
});

test('a timing question or an intended chord does not presume an extra action',()=>{
  const id='controls-designer',skill=roleSkill(id);
  const duration='What would you check with players before changing the duration of a press to open the map?';
  for(const q of [
    duration,
    'Opening the map takes a single button. How can I show its icon beside the action?',
    'Give me two short labels for the combination. Pressing two buttons together intentionally triggers a third action.',
    'Both keys trigger a special attack together by design. How can I teach that to a player?',
    'Which button should open the menu when both hands are busy?',
    'The same character opens the door twice and enters the store. How can I change that animation?'
  ])assert.equal(firstCheck(id,q),undefined,q);
  const advice=skillAdvice(skill.pin,id,true,false,duration);
  assert.match(advice,/current and proposed times.*missed holds.*accidental activations/u);
  assert.doesNotMatch(advice,/held state|quick use/u);
});
