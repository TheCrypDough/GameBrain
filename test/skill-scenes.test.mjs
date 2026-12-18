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
