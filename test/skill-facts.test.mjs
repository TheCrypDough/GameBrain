import assert from 'node:assert/strict';
import { test } from 'node:test';
import { factReview } from '../src/skill-facts.mjs';

const resource='Draft a design spec. Power the mine or start the train using one generator. You can change your mind once.';
const campaign='We have a slow cooking game, but team play is an idea. What can this campaign promise?';
const moment='The main choice is deciding whether to close the door while the choir sings. How do we position this interactive film?';

test('the positioning specialist can frame a single playable action without changing it',()=>{
  const id='positioning-strategist';
  const setup='In our playable movie, the viewer can dim the house lights.';
  const end=' What would you contribute first from your role?';
  const q=setup+' Our audience likes theater.'+end;
  const review=factReview(id,q);
  assert.equal(review.omitProject,true);
  assert.match(review.read('{"lead":"invitation"}'),/^“Will you dim the house lights\?”/u);
  assert.match(review.read('{"lead":"statement"}'),/^“You can dim the house lights\.”/u);
  assert.match(factReview(id,'Our game lets players close a gate. What can you contribute?').read('{"lead":"statement"}'),/^“You can close a gate\.”/u);
  assert.equal(review.read('{"lead":"statement","newFeature":"Voice activation"}'),undefined);
  for(const other of [
    'Our planned game lets players close a gate.'+end,
    setup+' Our game also lets players control the score.'+end,
    setup+' This is a future goal.'+end,setup+' What else would you test in your role?',
    setup+' What would you contribute? Write three versions.',
    'Our game lets players open a gate if they pay.'+end,
    'Our interactive short lets viewers see an ending. This is unverified.'+end
  ])assert.equal(factReview(id,other),undefined,other);
  for(const context of [{limit:5},{guides:[{}]},{decisions:[{}]},{history:[{}]},{brief:'Only the labels'}])
    assert.equal(factReview(id,q,context),undefined);
});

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

test('a demonstrated action in a separate sentence keeps the planned feature out of the pitch',()=>{
  const lead='marketing-audience-lead';
  const q='The demo shows people carving a trail through snow. A companion wolf exists only in our plans. What should the first campaign show, and how could we tell if it got through?';
  const clip='Our cut shows a diver repairing a cable. A new ending is only a proposal. How would you test the trailer promise?';
  for(const [prompt,moment,unbuilt] of [[q,'People carving a trail through snow','wolf'],[clip,'A diver repairing a cable','ending']]){
    const plan=factReview(lead,prompt);
    assert.ok(plan?.omitProject);
    for(const emphasis of ['cause','intent']){
      const reply=plan.read(JSON.stringify({emphasis}));
      assert.ok(reply.includes(moment+'.'));
      assert.ok(!reply.includes(unbuilt));
      assert.doesNotMatch(reply,/playable|can try|sales|published|%/u);
      assert.match(reply,/privately.*\n\n.*out of everyone asked/u);
    }
  }
  for(const prompt of [q.replace('shows','could show'),q.replace('shows','does not show'),
    q.replace('shows people','shows no one'),q.replace('carving','pretending to carve'),
    q.replace('shows people','shows a prototype of people'),q.replace('carving','planning on carving'),
    q.replace('snow','snow and a wolf'),q.replace('shows people','shows a sketch of people'),
    q.replace('exists only in our plans','is now in the build'),q.replace('first campaign','full campaign'),
    q.replace('What should','Send a post. What should'),q.replace('got through?','got through? Write a tagline.'),
    clip.replace('How would you test the trailer promise?','Draft a 30-second trailer outline.'),
    clip.replace('How would you test the trailer promise?','What should we promise about the ending?'),
    'The demo shows a bicycle. A boat is only a plan. How do we set a marketing budget?'])
    assert.equal(factReview(lead,prompt),undefined,prompt);
  for(const context of [{brief:'Another cut'}, {limit:15},{history:[{}]},{decisions:[{}]},{guides:[{}]}])
    assert.equal(factReview(lead,q,context),undefined);
});

test('a recorded scene and a planning document support different claims',()=>{
  const role='marketing-audience-lead';
  const text='We filmed a baker slicing a loaf. A parade is in the pitch deck. What exactly would you show in our announcement clip?';
  const review=factReview(role,text);
  assert.ok(review);
  assert.doesNotMatch(review.guidance,/parade|baker/iu);
  for(const emphasis of ['intent','cause']){
    const answer=review.read(JSON.stringify({emphasis}));
    assert.match(answer,/A baker slicing a loaf.*\n\n.*available footage.*\n\n.*What just happened/u);
    assert.doesNotMatch(answer,/parade|pitch deck|playable|player|control/iu);
  }
  for(const prompt of [text.replace('filmed','hope to film'),text.replace('filmed','did not film'),
    text.replace('filmed','filmed a sketch of'),text.replace('slicing','planning on slicing'),
    text.replace('pitch deck','final cut'),text.replace('loaf','loaf or a parade'),
    text.replace('announcement clip','storyboard'),text+' Include ticket prices.'])
    assert.equal(factReview(role,prompt),undefined,prompt);
});

test('a private line about sketches is short and makes no claims about a build',()=>{
  const role='marketing-audience-lead';
  const q='I have drawings but no usable footage. Give me one line for a private look.';
  const review=factReview(role,q);
  assert.ok(review?.omitProject);
  for(const focus of ['invitation','process']){
    const line=review.read(JSON.stringify({focus}));
    assert.match(line,/private[^.]*drawings\b[^.]*\.$/iu);
    assert.doesNotMatch(line,/\n|[!?]|trailer|viewer|film|crowd|blue|light|research/iu);
  }
  assert.equal(review.read('{"focus":"process","extra":"Add a cracked moon."}'),undefined);
  assert.equal(review.read('{"focus":"Why not a demo?"}'),undefined);
  assert.equal(factReview(role,q.replace('I have drawings','I have no drawings')),undefined);
  const concept=factReview(role,'I have pencil sketches but no recording. Give me one honest line for a private look at a sci-fi concept.');
  assert.match(concept.read('{"focus":"invitation"}'),/sci-fi concept.*pencil sketches/u);
  for(const prompt of [q.replace('no usable','some'),q.replace('private','public'),q.replace('one line','five lines'),
    q+' Also give me a survey.',q+' Include two words.',q+' Write in French.'])
    assert.equal(factReview(role,prompt),undefined,prompt);
  const film='We are making a teaser. Our only footage is a shadow on the pier. A boat is on the wish list. What can we safely tease?';
  const shot=factReview(role,film).read('{"emphasis":"cause"}');
  assert.match(shot,/A shadow on the pier/u);
  assert.doesNotMatch(shot,/boat|available demo|playable/u);
  for(const replaced of ['no footage','footage might be','only footage is not'])
    assert.equal(factReview(role,film.replace('only footage is',replaced)),undefined);
});

test('a private introduction does not add an unrecorded event or a made-up soundtrack',()=>{
  const q='The only thing we can screen is a rowboat nearing a jetty. A festival remains only an idea. How should we introduce it privately?';
  const plan=factReview('marketing-audience-lead',q);
  assert.ok(plan?.omitProject);
  for(const focus of ['viewing','meaning']){
    const [intro,notes]=plan.read(JSON.stringify({focus})).split('\n\n');
    assert.match(intro,/private/iu);
    assert.match(notes,/a rowboat nearing a jetty/u);
    assert.doesNotMatch(intro+' '+notes,/festival|dock(?:s|ed)|splash|music|crowd/iu);
  }
});

test('budgeted headlines use only the named subject and count every framing word',()=>{
  const role='marketing-audience-lead';
  const lead='The cut shows an eclipse sequence. A rescue is on our roadmap. ';
  const direct='Write a three-word headline about the sequence.';
  const q=lead+direct;
  for(const [count,spec]of [[2,'two'],[3,'3'],[4,'four'],[5,'five']]){
    const plan=factReview(role,q.replace('three-word',spec+' word'));
    assert.equal(plan?.omitProject,true);
    assert.doesNotMatch(plan.guidance,/rescue|eclipse/iu);
    for(const frame of plan.format.properties.frame.enum){
      const line=plan.read(JSON.stringify({frame}));
      assert.match(line,/Eclipse Sequence/u);
      assert.equal(line.split(/\s+/u).length,count);
      assert.doesNotMatch(line,/rescue|roadmap|release|playable|[0-9\n]/iu);
    }
    assert.equal(plan.read('{"frame":"rescue"}'),undefined);
    assert.equal(plan.read('{"frame":"label","append":"coming soon"}'),undefined);
  }
  for(const invalid of [q.replace('the sequence','the rescue'),q.replace('an eclipse','no eclipse'),
    q.replace('an eclipse','an imagined eclipse or storm'),q.replace('an eclipse','a planned eclipse'),
    q.replace('three-word','one-word'),q.replace('three-word','three-sentence'),
    q.replace('headline','headlines'),q+' Include two dates.',q+' Explain the edit.',
    lead+'Write a three-word title for a different sequence.',lead+'Translate a three-word headline about the sequence.'])
    assert.equal(factReview(role,invalid),undefined,invalid);
  for(const context of [{history:[{}]},{guides:[{}]},{decisions:[{}]},{brief:'a route'},{limit:4}])
    assert.equal(factReview(role,q,context),undefined);
  assert.equal(factReview('audience-researcher',q),undefined);
});
