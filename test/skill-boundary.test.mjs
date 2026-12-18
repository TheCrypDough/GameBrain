import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boundaryReview } from '../src/skill-boundary.mjs';

const film='playable-film-assembly-specialist',qa='test-engineer',engineer='gameplay-systems-engineer';
const facts='Finishing the clip opens the door. Skipping must do that too. Choosing to wait should leave it locked.';
const clip=facts+' What do we test at the last frame?';
const conflict='At the last tick a film applies the chosen ending and the timeout. What boundary tests would catch this?';
const pause='Pausing during a cinematic lets the player walk and skip at once. What should own control on resume?';

test('the assembly specialist preserves opposing outcomes as written, including an intentional wait',()=>{
  for(const rules of [facts,'Finish the clip to keep it locked. Skip to open it. Timing out keeps it locked.',
    'Completing the film turns off the bell. Skipping it does the opposite. Waiting means a second ring.']){
    const plan=boundaryReview(film,rules+' How can I test the last frame?');
    for(const probe of ['join','replay','return']){
      const reply=plan.read(JSON.stringify({probe}));
      assert.equal(reply.split('\n\n')[0].slice('Keep your rules\n'.length).replace(/[“”]/gu,'').replaceAll('\n',' '),rules);
      assert.match(reply,/finish, skip, a deliberate wait and no input/u);
      assert.match(reply,/before, on and after.*both orders.*one outcome/u);
    }
  }
});

test('a tester keeps the tie open when unspecified and tries late input and duplicate effects',()=>{
  const plan=boundaryReview(qa,conflict);
  for(const probe of ['delay','duplicate','control']){
    const answer=plan.read(JSON.stringify({probe}));
    assert.match(answer,/One tick before.*valid choice/u);
    assert.match(answer,/At the cutoff .*both orders.*leave the winner open/u);
    assert.match(answer,/One tick after .*timeout can win.*Ignore the late choice/u);
    assert.match(answer,/one committed outcome.*Replay both events.*reload/u);
  }
  assert.match(plan.read('{"probe":"delay"}'),/after the cutoff but before the notification/u);
});

test('the gameplay specialist assigns pause to the menu and consumes resume before restoring a valid owner',()=>{
  const plan=boundaryReview(engineer,pause);
  for(const probe of ['held','edge','restore']){
    const answer=plan.read(JSON.stringify({probe}));
    assert.match(answer,/Pause .*menu sole control.*resume presses/u);
    assert.match(answer,/Resume .*only the same scene.*release and a fresh press/u);
    assert.match(answer,/Exit .*finished or was skipped.*only in gameplay after a fresh press/u);
  }
});

test('explicit ties and full grace ticks use the authored policy',()=>{
  for (const winner of ['Timeout','Choice']){
    const rule='On a tie '+winner+' wins.';
    const plan=boundaryReview(qa,rule+' Which boundary tests check the choice at the deadline?');
    assert.ok(plan.read('{"probe":"delay"}').includes('Your rule · “'+rule+'”'));
  }
  for(let n=1;n<=99;n++){
    const plan=boundaryReview(qa,'Players get a '+n+'-tick grace period after the displayed timeout. What choice checks should I run?');
    const advice=plan.read('{"probe":"grace"}');
    assert.ok(advice.includes('T+'+n+' · Accept'));
    assert.ok(advice.includes('T+'+(n+1)+' · With no earlier choice'));
  }
  for(const q of ['No two-tick grace','A two-tick grace period before the visible countdown','A two-second grace period after the timeout',
    'A one-tick grace period after the displayed timeout or a two-tick grace period after the displayed timeout']){
    assert.equal(boundaryReview(qa,q+'. What boundary tests check a choice at the deadline?'),undefined);
  }
});

test('a moving scene retains its movement permissions and freezes time only while paused',()=>{
  const plan=boundaryReview(engineer,'This is an interactive cinematic. Players must move during it. How should I resume movement without a jump?');
  for(const probe of ['held','time','displacement']){
    const reply=plan.read(JSON.stringify({probe}));
    assert.match(reply,/Keep movement available.*interactive scene/u);
    assert.match(reply,/discard paused input.*sample movement afresh/u);
    assert.doesNotMatch(reply,/Movement is off/u);
  }
  const ordinary=boundaryReview(engineer,'Holding forward during a movie pause also skips the sequence on resume. What input owner should we restore?');
  assert.match(ordinary.read('{"probe":"held"}'),/Restore only the same scene/u);
});

test('a counted regression distinguishes the reported failure from the intended threshold',()=>{
  for (let early=1;early<=8;early++)for(let goal=1;goal<=8;goal++){
    const plan=boundaryReview(qa,'The gate opens after '+early+' taps instead of '+goal+'. What regression case checks this?');
    if (early===goal)assert.equal(plan,undefined);
    else {
      const reply=plan.read('{"probe":"signal"}');
      assert.ok(reply.includes('must fail at tap '+Math.min(early,goal)+'.'));
      assert.ok(reply.includes(goal===1?'Require the change on the first tap.':'Require the change on tap '+goal+'.'));
    }
  }
  for(const phrase of ['one click instead of two presses','one tap instead of two or three','one tap instead of two within 3 seconds'])
    assert.equal(boundaryReview(qa,'A door opens after '+phrase+'. What regression test catches this?'),undefined);
});

test('context, exceptions, other subjects and invented selections stay outside fixed rehearsals',()=>{
  for(const [role,q] of [[film,clip],[qa,conflict],[engineer,pause]]){
    const plan=boundaryReview(role,q);
    assert.ok(plan);
    for(const ctx of [{guides:[{}]},{limit:15},{history:[{}]},{decisions:[{}]},{brief:'Keep original branch rules.'}])
      assert.equal(boundaryReview(role,q,ctx),undefined);
    for(const extra of [' Write a script.',' Explain in two sentences.',' Cite an official source.',' Return JSON.'])
      assert.equal(boundaryReview(role,q+extra),undefined);
    for(const bad of ['{}','{"probe":"execute"}','{"probe":"held","words":"verified"}','{"probe":["held"]}'])
      assert.equal(plan.read(bad),undefined);
    assert.equal(boundaryReview('film-director',q),undefined);
  }
  assert.equal(boundaryReview(engineer,'Interactive scene. '+pause),undefined);
  assert.equal(boundaryReview(qa,conflict+' Allow a grace period.'),undefined);
  assert.equal(boundaryReview(qa,'A door opens on the first tap instead of the second. How do we test this?'),undefined);
  assert.equal(boundaryReview(film,'What are the themes of a film about skipping school?'),undefined);
  assert.equal(boundaryReview(film,'Should finishing and skipping a film have different outcomes? How should the last frame look?'),undefined);
});
