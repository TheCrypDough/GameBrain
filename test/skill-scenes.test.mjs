import assert from 'node:assert/strict';
import { test } from 'node:test';
import { draftReview } from '../src/skill-drafts.mjs';
import { sceneForm } from '../src/skill-scenes.mjs';
import { sourceReview } from '../src/skill-sources.mjs';
import { findSpecialist } from '../src/specialist-roster.mjs';

const silent='Write a silent eight-second beat. A mechanic recognizes her old truck. No written labels.';
const lines='Two strangers meet on an escalator. One wants a confession. The other wants directions. Write four short lines without a direct apology.';
const shots='Stage a silent shot. A gardener must hide his surprise from his client. Keep one camera.';
const turn='Compare the timing of one gesture that turns comfort into fear. Use a single shot. No dialogue.';
const first='Pitch two playable ideas for a runner who can steal a second by standing still. Each in a breath. No timers on screen.';
const pressure='Build a silent beat that shows a character’s growth after betraying a friend to win a contest.';
const story='Act one closes the only bridge. In act two she is on the far shore. Give one plausible link between them.';
const study='How can we find references for rippling shadows and turn that behavior into a puzzle inside a tent?';
const lesson=(role,q)=>draftReview(findSpecialist(role),q);
const read=(plan,values)=>plan.read(JSON.stringify(values));

test('a silent draft has three playable actions and an independent ban on written proof',()=>{
  const plan=lesson('screenwriter',silent);
  const good={setup:'A woman approaches the truck.',physicalProof:'Her elbow finds the hidden latch.',response:'She swings the door open, grinning.'};
  assert.deepEqual(plan.format.properties.response,{type:'string',minLength:1,maxLength:80});
  assert.equal(read(plan,{...good,response:'x'.repeat(81)}),undefined);
  assert.equal(read(plan,{...good,response:'She reaches for the handle,'}),undefined);
  assert.equal(read(plan,{...good,response:'x'.repeat(80)}),undefined);
  const text=read(plan,good);
  assert.equal(text,Object.values(good).join('\n'));
  assert.equal(plan.check(text),undefined);
  assert.equal(read(plan,{...good,setup:'She says hello.'}),undefined);
  assert.equal(read(plan,{...good,physicalProof:'She knows the vehicle.'}),undefined);
  assert.ok(plan.check(read(plan,{...good,physicalProof:'She spots a monogram.'})));
  assert.equal(read(plan,{...good,response:good.setup}),undefined);
  assert.equal(read(plan,{...good,note:'Trust me'}),undefined);
});

test('the dialogue remains open writing while shape and subtext constraints survive',()=>{
  const plan=lesson('dialogue-specialist',lines);
  const words={A1:'You left something in my shop.',B2:'Does this go down to trains?',
    A3:'I kept it for ten years.',B4:'The trains. Please.'};
  const text=read(plan,words);
  assert.equal(text,Object.values(words).join('\n'));
  assert.equal(plan.check(text),undefined);
  assert.ok(plan.check(read(plan,{...words,A3:'Sorry.'})));
  assert.equal(read(plan,{...words,B2:'[walks on]'}),undefined);
  assert.equal(read(plan,{...words,A3:'One\nTwo'}),undefined);
  assert.equal(read(plan,{...words,B4:undefined}),undefined);
});

test('direction changes timing, blocking keeps the witness occupied and distinct pitches stay separate',()=>{
  const compare=lesson('creative-director',turn);
  const pairOfCues={gesture:'A finger touches the glass.',landmark:'A shadow crosses the window.',
    recommendation:'Wait longer or the hand gives away the scare.'};
  const one=read(compare,pairOfCues);
  assert.match(one,/shadow crosses[^]+Earlier.*before[^]+Later.*after/u);
  assert.equal(read(compare,{...pairOfCues,landmark:'At 10:02 sharp.'}),undefined);
  assert.equal(read(compare,{...pairOfCues,gesture:'Cut to another room.'}),undefined);
  const beat=lesson('film-director',shots);
  const at={camera:'Frame both from the gate.',witness:'The client kneels behind the wall.',
    tell:'The trowel stops on a wedding ring.',cover:'He turns the soil over it.'};
  assert.ok(read(beat,at).includes(at.cover));
  assert.equal(read(beat,{...at,cover:'He whispers a warning.'}),undefined);
  const pair=lesson('dreamer',first);
  const run='Brake in a puddle and the runner ahead repeats a stride.';
  assert.equal(read(pair,{first:run,second:'Check the timer right now.'}),undefined);
  assert.ok(read(pair,{first:run,second:'Hold your breath to bank a step for the home stretch.'}).startsWith(run));
});

test('an earned event and a changed character ask for different visible costs',()=>{
  const a=read(lesson('character-development-specialist',pressure),{
    samePressure:'A second ballot falls into his bag.',
    differentAction:'He unfolds it in front of the judges.',
    personalCost:'They hand his medal to the runner-up.'});
  assert.equal(a.split('\n').length,3);
  const b=read(lesson('storyline-specialist',story),{
    choice:'She volunteers to row the injured across.',
    cost:'Her supplies stay behind to make room.',
    payoff:'She steps ashore hungry and empty-handed.'});
  assert.match(b,/injured.*supplies[^]+Later · She steps/u);
});

test('the creative forms stay off for project direction and nonmatching work',()=>{
  for(const [role,q] of [['creative-director',turn],['dreamer',first],['screenwriter',silent],
    ['character-development-specialist',pressure],['storyline-specialist',story],
    ['dialogue-specialist',lines],['film-director',shots]]){
    assert.ok(sceneForm(role,q)?.omitProject,role);
    for(const options of [{limit:75},{history:[{}]},{decisions:[{}]},{guides:[{}]},{brief:'Earlier beat'}])
      assert.equal(sceneForm(role,q,options),undefined,role);
    for(const suffix of [' Use the previous draft.',' Give me JSON.',' Explain the change.',' In French.'])
      assert.equal(sceneForm(role,q+suffix),undefined);
    assert.equal(sceneForm(role,'How do I approach the first conversation between these two characters, with a surprise at the end?'),undefined);
  }
  assert.equal(draftReview(findSpecialist('screenwriter'),silent,22)?.format,undefined);
  for(const [role,q] of [['film-director',shots+' Give me three angles.'],
      ['creative-director',turn+' Compare three versions.'],['dreamer',first+' Both must use the same rule.'],
      ['storyline-specialist',story+' Show a timeline.'],['screenwriter',silent+' Also write an outline.']])
    assert.equal(sceneForm(role,q),undefined,role);
});

test('a research idea keeps an unverified source open and includes a credit check',()=>{
  const role=findSpecialist('inspiration-researcher');
  const plan=sourceReview(role,study);
  const idea={search:'cloth shadow movement in a breeze',observe:'Watch how often the creases meet.',
    rule:'Turn the lamp until two shadow peaks touch.',trial:'Test with a sheet and a small flashlight.'};
  const text=read(plan,idea);
  assert.equal(plan.check(text),undefined);
  assert.match(text,/original creator, title, link, time or page and reuse terms/u);
  assert.equal(read(plan,{...idea,search:'https://example.org'}),undefined);
  assert.ok(plan.check(read(plan,{...idea,observe:'I watched a clip of a storm.'})));
  assert.equal(sourceReview(role,study,[{text:'Pinned lesson'}]).format,undefined);
  assert.equal(sourceReview(role,study,[],undefined,{history:[{}]}).format,undefined);
  assert.equal(sourceReview(role,study,[],42).format,undefined);
});

test('a self-contained private offer keeps the working title out of the request',()=>{
  const contact=findSpecialist('creator-relations-specialist');
  const q='A host enjoys foley. Draft an invitation to a private six-minute screening with no obligation.';
  const ready=draftReview(contact,q);
  assert.equal(ready.omitProject,true);
  assert.ok(ready.check('See the film at https://example.org or reply by Monday.'));
  assert.ok(ready.check('Visit www.example.org for an access key.'));
  assert.equal(ready.check('Would you like access to a private six-minute screening? No obligation.'),undefined);
  for(const extra of [{guides:[{}]},{history:[{}]},{decisions:[{}]},{brief:'Read this first.'}])
    assert.ok(!draftReview(contact,q,undefined,extra).omitProject);
  assert.ok(!draftReview(contact,q+' Include the title.').omitProject);
  assert.ok(!draftReview(contact,'Plan a public announcement.').omitProject);
});

test('a silent defect is shown then covered, while a ban on captions still permits a printed prop',()=>{
  const q='In seven silent seconds show a vendor hiding a cracked lantern at his stall. No captions.';
  const offer=lesson('screenwriter',q);
  assert.match(offer.guidance,/conceal that very defect/u);
  const beats={setup:'He lifts the label toward the light.',physicalProof:'A jagged crack splits the glass.',response:'He turns the broken face away.'};
  const scene=read(offer,beats);
  assert.equal(scene,Object.values(beats).join('\n'));
  assert.equal(offer.check(scene),undefined);
  assert.ok(offer.check('A caption reads broken.'));
  assert.equal(read(offer,{...beats,response:'He says nothing.'}),undefined);
  const close={setup:'He holds the lamp firmly in both hands as he stands up at last.',
    physicalProof:'A long crack splits the base toward the far edge.',
    response:'He spins the lamp to hide the break.'};
  assert.ok(read(offer,close));
  assert.equal(read(offer,{...close,response:'He spins it to the side and tucks it under his coat at once.'}),undefined);
  assert.equal(sceneForm('screenwriter',q,{history:[{question:q}]}),undefined);
  assert.equal(sceneForm('screenwriter',q+' Use the label to identify the owner.'),undefined);
  assert.equal(sceneForm('screenwriter','In eight silent seconds show a nurse recognising her own brother after twenty years.'),undefined);
  assert.equal(sceneForm('screenwriter','Show a cracked bridge at sunset in six silent seconds. Keep everything still.'),undefined);
  const labels=lesson('screenwriter',q.replace('No captions','No written text'));
  assert.ok(labels.check(scene));
});

test('an explicit word ban stays active in short dialogue with no stage directions',()=>{
  const q='Two strangers wait in line. One wants a second chance, the other wants a pen. Write four brief lines. No stage directions and neither may use the word sorry.';
  const offer=lesson('dialogue-specialist',q);
  const beat={A1:'Try one more signature?',B2:'Pass the pen.',A3:'Let me sign for both.',B4:'My pen first.'};
  const text=read(offer,beat);
  assert.equal(text,Object.values(beat).join('\n'));
  assert.equal(offer.check(text),undefined);
  assert.ok(offer.check(text.replace('Try','Sorry, try')));
  assert.ok(offer.check(text.split('\n').slice(0,-1).join('\n')));
  assert.equal(sceneForm('dialogue-specialist',q+' Add stage directions.'),undefined);
});

test('a replacement cannot undo a loss and a timing choice needs its reason',()=>{
  const plan=lesson('storyline-specialist','Act one ends with a lost compass. Give me one costly bridge to arriving home later without finding another compass.');
  const beats={choice:'She learns the night sky.',cost:'She sleeps through the market.',payoff:'She follows the north star home.'};
  assert.match(read(plan,beats),/north star/u);
  assert.ok(read(plan,{...beats,choice:'She dives to recover her compass.'}));
  assert.equal(read(plan,{...beats,choice:'She builds a compass.'}),undefined);
  assert.equal(read(plan,{...beats,payoff:'She follows a spare compass.'}),undefined);
  assert.equal(read(lesson('creative-director',turn),{gesture:'He leans in.',landmark:'The shade rises.',recommendation:'Later.'}),undefined);
});

test('short rules and conversations honor the number of turns',()=>{
  const ask='Pitch two one-sentence rules for slowing a march. Each action must have a cost.';
  const ideas=lesson('dreamer',ask);
  const rules={first:'Drop your pack to rest a second.',second:'Burn a meal to halt a turn.'};
  assert.equal(read(ideas,rules),Object.values(rules).join('\n\n'));
  assert.equal(read(ideas,{...rules,first:'Drop your pack. Time stops.'}),undefined);
  assert.equal(sceneForm('dreamer',ask+' Explain both rules.'),undefined);
  const q='Two couriers wait outside. One wants a meal, one wants the mail. Give four short lines without stage directions.';
  const talk=lesson('dialogue-specialist',q);
  assert.deepEqual(talk.format.required,['A1','B2','A3','B4']);
  assert.equal(sceneForm('dialogue-specialist',q.replace('the mail.','the mail, one wants a ride.')),undefined);
});

test('a storyboard uses sound to connect views while a joint direction holds two crafts to one cue',()=>{
  const views='Give three thumbnail descriptions. A garden at dusk. We hear a bell offscreen. End with an empty swing.';
  const art=lesson('storyboard-artist',views);
  const panels=read(art,{opening:'Two paths meet in the garden.',soundAndTurn:'A bell rings to our left.',lastView:'At left an empty swing turns.'});
  assert.equal(panels.split('\n').length,3);
  assert.match(panels,/bell.*left\.[^]+empty swing/u);
  assert.equal(sceneForm('storyboard-artist',views.replace('three','four')),undefined);
  assert.equal(sceneForm('storyboard-artist',views+' Also draw a map.'),undefined);
  const q='Keep a warm feel until the door opens. The composer wants a sting. Set a direction for music and lighting.';
  const cue=lesson('creative-direction-lead',q);
  assert.deepEqual(cue.format.required,['musicBefore','lightBefore','turn','musicFromTurn','lightFromTurn']);
  assert.equal(sceneForm('creative-direction-lead',q,{decisions:[{}]}),undefined);
  assert.equal(sceneForm('creative-direction-lead',q+' Write lyrics.'),undefined);
});

test('permissions for a sold work do not settle redistribution of the source files',()=>{
  const review=sourceReview(findSpecialist('asset-rights-specialist'),'The bundle mentions paid projects. Can I share the textures too?');
  assert.ok(review.check('This violates the commercial-use clause.'));
  assert.ok(review.check('You may share the archive.'));
  const reported=sourceReview(findSpecialist('asset-rights-specialist'),'A seller says you may share it. Is that enough?');
  assert.ok(reported.check('You may share it.'));
  assert.ok(review.check('The terms do not permit source distribution.'));
  assert.equal(review.check('Hold the source pack. Request its redistribution terms separately.'),undefined);
  assert.equal(review.check(review.fallback),undefined);
});

test('release fallback preserves a reported check and gives each medium its own next step',()=>{
  const q='Playback passed for the film. Can I send the browser build and Windows package too? Open private.example/path';
  const plan=sourceReview(findSpecialist('release-distribution-lead'),q);
  assert.match(plan.fallback,/reported playback pass[^]+Browser ·[^]+Package ·[^]+Film ·/u);
  assert.doesNotMatch(plan.fallback,/private\.example/u);
  assert.equal(plan.check(plan.fallback),undefined);
  const one=sourceReview(findSpecialist('release-distribution-lead'),'Can I send this trailer?');
  assert.doesNotMatch(one.fallback,/Package ·|Browser ·/u);
  assert.match(one.fallback,/Film ·/u);
});

test('named actors keep distinct jobs and a last departure stays final',()=>{
  const scene=lesson('film-director','An usher notices a tear. The patron must miss the reaction. Give both a silent action in one shot.');
  const actions={camera:'Frame the torn corner and her hands.',witness:'The patron turns toward the exit.',
    tell:'The usher stops folding.',cover:'The usher smooths the paper.'};
  assert.ok(read(scene,actions));
  assert.equal(read(scene,{...actions,witness:'Usher turns away.'}),undefined);
  assert.equal(read(scene,{...actions,tell:'The patron freezes.'}),undefined);
  assert.equal(read(scene,{...actions,cover:'Patron brushes it off.'}),undefined);
  const last=lines.replace('an escalator','the last tram');
  const words={A1:'I lied to you.',B2:'Which stop?',A3:'We could take the next one.',B4:'Where do I get off?'};
  assert.equal(read(lesson('dialogue-specialist',last),words),undefined);
  assert.ok(read(lesson('dialogue-specialist',lines),words));
  assert.ok(read(lesson('dialogue-specialist',last),{...words,A3:'We can take the next bus.'}));
});
