import assert from 'node:assert/strict';
import { test } from 'node:test';
import { briefReview } from '../src/skill-briefs.mjs';

const pitch='We have a single player prototype about tying ribbons on trees. Write one short store sentence.';
const fact='Her son returned after nine years away.';
const scene='On screen a gardener waters roses. '+fact+' Give one sentence of narration.';

test('a self-contained pitch keeps verb, object, setting and exact development status',()=>{
  const review=briefReview('store-copywriter',pitch);
  const choose=(verb,opening='action')=>review.read(JSON.stringify({verb,opening}));
  assert.equal(choose('tie'),'Tie ribbons on trees in this single-player prototype.');
  assert.equal(choose('tie','status'),'In this single-player prototype, tie ribbons on trees.');
  assert.equal(choose('buy'),undefined);
  assert.equal(choose('tie ribbons'),undefined);
  assert.equal(choose('tie','genre'),undefined);
  for(const bad of ['null','[]','{}','true','wrong',JSON.stringify({verb:'tie',opening:'status',extra:'available today'})])
    assert.equal(review.read(bad),undefined);
  for (const [phrase,verb,action] of [
    ['where you fill jars by hand','fill','fill jars by hand'],
    ['about knitting scarves at school','knit','knit scarves at school'],
    ['about tending gardens','tend','tend gardens'],
    ['about placing bells in a tower','place','place bells in a tower']
  ]) {
    const check=briefReview('store-copywriter','Give one store line for a solo game in development '+phrase+'.');
    assert.equal(check.read(JSON.stringify({verb,opening:'status'})),'In this solo game in development, '+action+'.');
  }
});

test('the narrator can change the emphasis without reversing the chronology or adding picture detail',()=>{
  const review=briefReview('narrator',scene);
  const choose=reading=>review.read(JSON.stringify({reading}));
  const alternate='After nine years away, her son returned.';
  assert.equal(choose(alternate),alternate);
  assert.equal(choose(fact),fact);
  assert.deepEqual(review.format.properties.reading.enum,[alternate,fact]);
  for (const invalid of ['After 9 years away, her son returned and watered the roses.',alternate+' Lights out.',
    alternate.replace('nine','19'),alternate.replace('years','weeks'),'Nine years ago, her son returned.',
    'Voiceover: '+alternate,'[hold] '+alternate,'', 'x'.repeat(361)]) assert.equal(choose(invalid),undefined,invalid);
  for(const [before,after] of [
    ['This is his first race in seven years.','His first race in seven years.'],
    ['The bridge opened for the first time in thirty days.',undefined],
    ['The bridge opened for the first time in 30 days.','For the first time in 30 days, the bridge opened.'],
    ['After 14 months of training, Eve qualified.','Eve qualified after 14 months of training.'],
    ['A parcel arrived two weeks late.','Two weeks late, a parcel arrived.'],
    ['Mo lost the ring six days ago.','Six days ago, Mo lost the ring.']
  ]) {
    const result=briefReview('narrator',scene.replace(fact,before));
    assert.deepEqual(result?.format.properties.reading.enum,after?[after,before]:undefined);
  }
});

test('preserve the ordinary conversation when a line depends on other material or instructions',()=>{
  for(const [id,question] of [['narrator',scene],['store-copywriter',pitch]]) {
    assert.equal(briefReview('producer',question),undefined);
    for(const context of [{limit:23},{decisions:['Keep the tower.']},{brief:'Compose with this panel.'},{guides:[{title:'My brief'}]}])
      assert.equal(briefReview(id,question,context),undefined);
    for (const extra of [' Use our project title.',' Use the canvas.',' Show alternatives.',' Read https://example.org.',' Return JSON.'])
      assert.equal(briefReview(id,question+extra),undefined,extra);
  }
  for(const q of [scene.replace('nine years','a while'),scene+' The sea rose six days ago.',
    scene.replace(fact,'Do not mention nine years.'),scene.replace('one sentence','two sentences')])
    assert.equal(briefReview('narrator',q),undefined,q);
  for(const q of [pitch.replace('single player','co-op'),pitch+' It may be sold online.',
    pitch.replace('prototype','game'),pitch.replace('prototype','unfinished prototype'),
    pitch.replace('about tying ribbons on trees','about the sea')])
    assert.equal(briefReview('store-copywriter',q),undefined,q);
});

test('questions requiring a style choice, conflicting facts or ambiguous grammar stay open',()=>{
  const guided=f=>scene.replace(fact,f);
  for(const q of [guided('Her first race was seven years ago.'),guided('The trip started about six days ago.'),
    guided('Her train arrived twenty one days late.'),guided('This was the first show that opened eight years ago.'),
    scene+' Do not mention her son.',scene+' Use a comic tone.',scene+' Never name him.'])
    assert.equal(briefReview('narrator',q),undefined,q);
  for(const q of [pitch+' It is no longer solo.',pitch+' In French.',pitch+' Avoid giving orders.',
    pitch.replace('We have','We might have'),pitch.replace('about tying','where you want to tie')])
    assert.equal(briefReview('store-copywriter',q),undefined,q);
});
