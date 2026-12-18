import assert from 'node:assert/strict';
import { test } from 'node:test';
import { factReview } from '../src/skill-facts.mjs';

const resource='Draft a design spec. Power the mine or start the train using one generator. You can change your mind once.';
const campaign='We have a slow cooking game, but team play is an idea. What can this campaign promise?';
const moment='The main choice is deciding whether to close the door while the choir sings. How do we position this interactive film?';

test('one switch keeps both first moves legal and rejects spending the same switch twice',()=>{
  const plan=factReview('gdd-specialist',resource);
  assert.ok(plan.omitProject);
  for(const feedback of ['state','route']) {
    const a=plan.read(JSON.stringify({start:'first',feedback}));
    const b=plan.read(JSON.stringify({start:'second',feedback}));
    for(const text of [a,b]){
      assert.match(text,/one generator.*both inactive.*one switch/u);
      assert.match(text,/immediately.*changes nothing/u);
      assert.match(text,/Deactivate the old target in the same step/u);
    }
    assert.match(a,/Only “start the train” stays active/u);
    assert.match(b,/Only “Power the mine” stays active/u);
  }
  assert.equal(plan.read('{"start":"third","feedback":"route"}'),undefined);
  assert.equal(plan.read('{"start":"first","feedback":"state","target":"forged"}'),undefined);
});

test('marketing can demonstrate the supplied activity while a proposal stays private',()=>{
  const plan=factReview('marketing-audience-lead',campaign);
  assert.ok(plan.omitProject);
  for(const emphasis of ['cause','intent']) {
    const reply=plan.read(JSON.stringify({emphasis}));
    assert.match(reply,/A slow cooking game\./u);
    assert.doesNotMatch(reply,/team play|multiplayer|sells|%/iu);
    assert.match(reply,/out of everyone asked/u);
  }
  assert.equal(plan.read('{"emphasis":"online"}'),undefined);
});

test('positioning can change emphasis while preserving the choice, simultaneous event and secret',()=>{
  const plan=factReview('positioning-strategist',moment);
  const a=plan.read('{"lead":"choice"}'),b=plan.read('{"lead":"cue"}');
  assert.ok(a.startsWith('“Do you close the door while the choir sings?”'));
  assert.ok(b.startsWith('“While the choir sings, do you close the door?”'));
  assert.match(a,/before the result/u);
  assert.equal(plan.read('{"lead":"never opens"}'),undefined);
});

test('qualifiers and complex direction keep the creator’s ordinary conversation',()=>{
  for(const [id,q] of [['gdd-specialist',resource],['marketing-audience-lead',campaign],['positioning-strategist',moment]]){
    for(const context of [{limit:40},{brief:'Use my plan'},{decisions:[{}]},{guides:[{}]},{history:[{}]}])
      assert.equal(factReview(id,q,context),undefined);
    for(const suffix of [' In French.',' Write three alternatives.',' Give me 10 words.',' Include credits.',
      ' Use the project title.',' Only a tagline.',' Give me code.',' Add https://example.org.',' Is this ready? What else?'])
      assert.equal(factReview(id,q+suffix),undefined,suffix);
    assert.equal(factReview('dreamer',q),undefined);
  }
  for(const q of [resource.replace('once','twice'),resource.replace('once','once per day'),
    resource.replace('once','once before the timer starts'),resource.replace('one generator','two generators'),
    resource.replace('train','train or fill the tank'),resource.replace('start the train','Power the mine')])
    assert.equal(factReview('gdd-specialist',q),undefined,q);
  for(const q of [campaign.replace('We have','We might have'),campaign.replace('an idea','released'),
    campaign.replace('a slow','a slow and a fast')])
    assert.equal(factReview('marketing-audience-lead',q),undefined,q);
  for(const q of [moment.replace('while','after'),moment.replace('close','not close'),
    moment.replace('sings','might sing'),moment.replace('the door','the door or jump')])
    assert.equal(factReview('positioning-strategist',q),undefined,q);
});
