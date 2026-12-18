import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { checkSheet, measureSkill } from '../src/skill-checks.mjs';
import { bellRun } from '../src/skill-replay.mjs';
import { replyWords, requestedWords } from '../src/short-replies.mjs';
import { claimReview, replayAdvice, ruleReview } from '../src/skill-replay-review.mjs';
import { rolePractice } from '../src/role-skills.mjs';

const party='mmorpg-specialist', service='online-services-engineer', clients='multiplayer-engineer';
const crossing='Three friends complete a shared event. One disconnects during payout and returns twice. Who should have what?';
const lanterns='Four crew members qualify for a lantern each. The server records a delivery for the fourth, loses the reply and gets two retries after reconnect. How many are owed and what should we keep track of?';
const score='Submitting a score times out, then retrying creates a duplicate leaderboard row. Specify one retry rule and a recovery test.';
const bell='Two clients touch the same bell at once. Everyone should hear one strike. How do we test this with latency and a reconnect?';
const sample=id=>Object.fromEntries(checkSheet(id).fields.map(([key,,v])=>[key,v]));
const check=(id,v={})=>measureSkill(id,{...sample(id),...v});

test('earned, delivered, missing and still unknown are separate in a group payout',()=>{
  const value=check(party);
  assert.match(value.headline,/4 earned.*0 extra/u);
  assert.match(value.basis,/1 confirmed delivered · 0 confirmed missing · 3 to check/u);
  assert.match(value.basis,/0 to 3/u);
  assert.match(check(party,{paid:'2',open:'1'}).basis,/1 to 2/u);
  assert.match(check(party,{paid:'3',open:'1'}).basis,/confirmed gaps/u);
  assert.match(check(party,{paid:'4'}).basis,/saved receipts/u);
  for (const bad of [{eligible:'0'},{paid:'-1'},{paid:'3',open:'2'},{open:'5'},{eligible:'1.5'},
    {eligible:'1001'},{eligible:'10000000000'},{open:''},{count:'2'}]) assert.throws(()=>check(party,bad),RangeError);
});

test('receipt evidence is scoped to one occurrence, even on two returns',()=>{
  const a=replayAdvice(party,crossing).read('{"test":"pending"}');
  assert.deepEqual(a.data.skillInputs,{eligible:'3',units:'1',paid:'0',open:'0'});
  assert.match(a.answer,/3 to check/u);
  const b=replayAdvice(party,lanterns).read('{"test":"committed"}');
  assert.deepEqual(b.data.skillInputs,{eligible:'4',units:'1',paid:'1',open:'0'});
  assert.match(b.answer,/owed nothing more/u);
  assert.match(b.answer,/4 earned in total/u);
  assert.match(b.answer,/event occurrence and player/u);
  for (const prompt of ['7 players all qualified for one medal each. One disconnected after delivery. How many are owed?',
    'Seven party members finished the trial. One missed a reward on reconnect. What should happen?']) {
    const check=replayAdvice(party,prompt).read('{"test":"eligibility"}');
    assert.match(check.answer,/7 earned in total/u);
    assert.match(check.answer,/7 to check/u);
  }
  const five='Five players qualify for a reward each. Three players have receipts. Two disconnect. How many are owed?';
  assert.deepEqual(replayAdvice(party,five).read('{"test":"pending"}').data.skillInputs,{eligible:'5',units:'1',paid:'3',open:'0'});
  for (const q of [lanterns.replace('fourth','fifth'),'Our party completed a quest but one disconnected. What rewards should a player keep on reconnect?',
    'If seven players qualify and one disconnects, how do I track the rewards?']) {
    assert.match(replayAdvice(party,q).read('{"test":"pending"}').answer,/Example only/u);
  }
});

test('a lost reply changes neither the quantity per person nor evidence of a full delivery',()=>{
  for (const [q,expected] of [
    ['Three players qualify for two medals each. One disconnects at payout. How many medals should the team get?',[3,2,6]],
    ['5 players earn 12 badges apiece. One returns twice after a reward timeout. Who gets what?',[5,12,60]],
    ['Eight friends finish a raid for 3 tokens per player. A reward times out, what should we check?',[8,3,24]]
  ]) {
    const answer=replayAdvice(party,q).read('{"test":"pending"}');
    const [n,u,total]=expected;
    assert.deepEqual(answer.data.skillInputs,{eligible:String(n),units:String(u),paid:'0',open:'0'});
    assert.ok(answer.answer.includes(total+' earned in total'));
    assert.ok(answer.answer.includes('from 0 to '+total+'.'));
    assert.match(answer.answer,/0 extra on reconnect/u);
  }
  assert.match(check(party,{units:'3',paid:'2',open:'1'}).basis,/from 3 to 6/u);
  assert.throws(()=>check(party,{units:'0'}),RangeError);
});

test('the model chooses a test, never the number of rewards, the score or a command',()=>{
  for (const [role,q,choice] of [[party,lanterns,'committed'],[clients,bell,'playback'],[service,score,'identity']]) {
    const advice=replayAdvice(role,q);
    assert.deepEqual(advice.format.required,['test']);
    assert.ok(advice.format.properties.test.enum.includes(choice));
    const good=advice.read(JSON.stringify({test:choice}));
    assert.match(good.answer,role===party?/every retry/u:role===service?/submission ID/u:/audio starts/u);
    assert.ok(good.answer.includes(measureSkill(role,good.data.skillInputs).headline));
    for (const bad of [null,{},['paid'],{test:choice,paid:'99'},{test:'run anything'},{test:'constructor'}]) {
      const r=advice.read(JSON.stringify(bad));
      assert.match(r.answer,/no first check selected/u);
      assert.doesNotMatch(r.answer,/run anything|99/u);
      assert.deepEqual(r.data,good.data);
    }
    for (const context of [{decisions:['mine']},{guides:['my guide']}]) assert.equal(replayAdvice(role,q,context),undefined);
    for (const suffix of [' Include links.',' Write C# code.',' In one sentence.',' In production.']) {
      assert.equal(replayAdvice(role,q+suffix),undefined);
    }
  }
  for (const [id,q] of [[party,'Who should earn what on reconnect if two players split one reward?'],
    [party,'Three people qualify for two rewards in total and one disconnects. How many are owed?'],
    [party,'Three people qualify for two medals and three gems each and one disconnects. How many are owed?'],
    [party,lanterns+' Real money.'],[party,crossing+' What about variable payouts?'],
    [service,'What is a good score for this leaderboard?'],[clients,'Could you compose music for two bells?'],
    ['sound-effects-designer',bell],[party,score],[service,bell],[clients,crossing]]) {
    assert.equal(replayAdvice(id,q),undefined);
  }
  for (const id of [party,clients,service]) {
    const q='Practice only. '+rolePractice(id).setup+'\n\nWhat would you try first, and how could I tell if it worked?';
    const review=replayAdvice(id,q);
    assert.ok(review,id);
    if (id===party) assert.equal(review.read('{"test":"pending"}').data.skillInputs.eligible,'3');
  }
});

test('one authoritative window and a separate sound sequence per listener',()=>{
  const v=sample(clients);
  for (const [a,b,winner] of [['0','0','A'],['51','50','B'],['250','250','A'],['499','250','B'],['252','251',null]]) {
    for (const copies of ['0','1','50']) {
      const data={a,b,copies};
      const run=bellRun(data);
      assert.equal(run.winner,winner);
      assert.deepEqual(run.starts.A,winner?[0,2]:[2]);
      assert.deepEqual(run.starts.B,run.starts.A);
      const fault=bellRun(data,{forgetB:true});
      assert.deepEqual(fault.starts.A,run.starts.A);
      assert.deepEqual(fault.starts.B,winner&&copies!=='0'?[0,1,2]:run.starts.B);
    }
  }
  assert.match(check(clients).basis,/1 \/ 1[\s\S]+0 \/ 0[\s\S]+1 \/ 1/u);
  for (const change of [{copies:'51'},{b:'-1'},{a:'5001'},{b:'x'},{copies:'0.5'}]) assert.throws(()=>bellRun({...v,...change}),RangeError);
});

test('a score can remain pending after loss, conflict after acceptance, or replay without a new result',()=>{
  assert.match(check(service,{copies:'0'}).basis,/0 rows.*pending[\s\S]+1 row at 860/u);
  assert.match(check(service,{alternate:'860'}).basis,/return that receipt/u);
  assert.match(check(service,{copies:'2',alternate:'0'}).basis,/Repeat receipts · 1.*[\s\S]*reject the conflict and keep 860/u);
  for (const bad of [{copies:'-1'},{copies:'51'},{score:'0.2'},{alternate:'1000000000'}]) assert.throws(()=>check(service,bad),RangeError);
});

// Independent, on-disk demonstration of the receipt rule. This fixture is
// not part of Studio's schema or a provider qualification.
test('two writers, a lost reply and a cold restart leave one test receipt per account and occurrence', async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gamebrain-receipts-'));
  const path=join(dir,'private.sqlite');
  const handles=new Set();
  function connect() {
    const h=new DatabaseSync(path);
    handles.add(h);
    return h;
  }
  function closeAll() {
    for (const db of handles) { db.close(); handles.delete(db); }
  }
  t.after(async()=>{closeAll(); await rm(dir,{recursive:true,force:true,maxRetries:3});});
  let writer=connect(),peer=connect();
  writer.exec(`CREATE TABLE earned (person TEXT, occurrence TEXT, PRIMARY KEY(person, occurrence));
    CREATE TABLE receipt (id INTEGER PRIMARY KEY, person TEXT, occurrence TEXT, amount INTEGER NOT NULL,
      UNIQUE(person, occurrence), FOREIGN KEY(person, occurrence) REFERENCES earned(person, occurrence));
    CREATE TABLE inventory (person TEXT PRIMARY KEY, total INTEGER NOT NULL);`);
  function record(db,person,occurrence,amount=1,interrupt=false) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const row=db.prepare(`INSERT INTO receipt (person, occurrence, amount) VALUES (?,?,?)
        ON CONFLICT(person,occurrence) DO NOTHING RETURNING id`).get(person,occurrence,amount);
      if (row) {
        if (interrupt) throw Error('interrupted');
        db.prepare(`INSERT INTO inventory (person,total) VALUES (?,?)
          ON CONFLICT(person) DO UPDATE SET total=total+excluded.total`).run(person,amount);
      }
      const saved=db.prepare('SELECT id,amount FROM receipt WHERE person=? AND occurrence=?').get(person,occurrence);
      if (saved.amount!==amount) throw Error('conflict');
      db.exec('COMMIT');
      return saved.id;
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  const people=['A','B','C','D'];
  for (const p of people) writer.prepare('INSERT INTO earned VALUES (?,?)').run(p,'event-1');
  assert.throws(()=>record(writer,'A','event-1',1,true),/interrupted/u);
  assert.equal(peer.prepare('SELECT COUNT(*) AS n FROM receipt').get().n,0);
  writer.exec('BEGIN IMMEDIATE');
  try {
    assert.throws(()=>record(peer,'B','event-1'),/database is locked/u);
  } finally { writer.exec('ROLLBACK'); }
  const first=record(writer,'D','event-1'); // Delivered, reply lost.
  closeAll();
  writer=connect(); peer=connect();
  const paid=writer.prepare('SELECT COUNT(*) AS n FROM receipt').get().n;
  const view=check(party,{paid:String(paid),open:String(people.length-paid)});
  assert.match(view.basis,/1 confirmed delivered · 3 confirmed missing · 0 to check/u);
  for (const p of people) {
    const old=record(peer,p,'event-1');
    if (p==='D') assert.equal(old,first);
    assert.equal(record(writer,p,'event-1'),old);
    assert.equal(record(peer,p,'event-1'),old);
  }
  assert.throws(()=>record(peer,'D','event-1',2),/conflict/u);
  assert.throws(()=>record(peer,'E','event-1'),/FOREIGN KEY/u);
  assert.deepEqual(writer.prepare('SELECT total FROM inventory ORDER BY person').all().map(x=>x.total),[1,1,1,1]);
  writer.prepare('INSERT INTO earned VALUES (?,?)').run('D','event-2');
  assert.notEqual(record(peer,'D','event-2'),first);
  closeAll();
  const restored=connect();
  assert.equal(restored.prepare('SELECT COUNT(*) AS n FROM receipt').get().n,5);
  assert.deepEqual(restored.prepare('SELECT total FROM inventory ORDER BY person').all().map(x=>x.total),[1,1,1,2]);
});

test('one team claim and an observed duplicate cannot become individual award calculations',()=>{
  const shared='Three players finished a race. The team shares one trophy. Only the host is connected. Who keeps it?';
  const double='Five crew members earned a badge each. One got the same badge twice on reconnect.';
  const short=double+' Keep your reply under twenty words.';
  for (const q of [shared,double+' What should I check?',short,shared+' 20 words max.']) {
    assert.equal(replayAdvice(party,q),undefined);
    const limit=requestedWords(q);
    const plan=claimReview(party,q,{limit});
    const tests=plan.format.properties.test.enum;
    assert.ok(tests.length>=2);
    for (const name of tests) {
      const answer=plan.read(JSON.stringify({test:name}));
      if (q.startsWith(shared)) {
        assert.match(answer,/team claim|team owns one claim/iu);
        assert.match(answer,/priority|verify ownership/iu);
      } else {
        assert.match(answer,/one receipt per (?:eligible )?player and event/u);
        assert.match(answer,/duplicate/iu);
      }
      assert.doesNotMatch(answer,/earned in total|split|evenly|delivered to the host/u);
      if (limit) assert.ok(replyWords(answer)<=limit);
    }
    for(const bad of ['null','{}','[]','{"test":"constructor"}',JSON.stringify({test:tests[0],recipient:'host'})])
      assert.equal(plan.read(bad),undefined);
    for(const extra of [{guides:['brief']},{decisions:['voted']},{brief:'canvas'}])
      assert.equal(claimReview(party,q,{limit,...extra}),undefined);
  }
  for (const rest of [' The recipient is chosen by a vote.', ' The trophy belongs to the MVP.',
    ' Show the SQL schema.', ' Draw the winner.', ' Include sources.', ' A medal per player too.'])
    assert.equal(claimReview(party,shared+rest),undefined,rest);
  assert.equal(claimReview(party,double+' Under 8 words.',{limit:7}),undefined);
  assert.equal(claimReview(clients,shared),undefined);
  assert.equal(claimReview(party,crossing),undefined);
  assert.equal(claimReview(party,lanterns),undefined);
  assert.equal(claimReview(party,'A group shares a chest. What if nobody has finished?'),undefined);
});

test('a supplied winner rule never provides a log, a time or an extra deciding vote',()=>{
  const tied='Our team gives one trophy by vote. The vote is tied. Can the host decide?';
  const review=ruleReview(party,tied);
  assert.equal(review.check('Who is allowed to break ties? Keep the trophy pending until that rule is agreed.'),undefined);
  assert.equal(review.check('Check the record of the vote before deciding.'),undefined);
  for (const bad of ['The logs show that Rae won.','I checked receipts.','Rae finished at 03:12.',
    'It was verified by the server.','Flip a coin.','The host wins by default.'])
    assert.ok(review.check(bad),bad);
  const race=ruleReview(party,'Our rules award one prize to the fastest runner. A takes 11 seconds, B takes 14. Who wins?');
  assert.equal(race.check('A wins in 11 seconds.'),undefined);
  assert.ok(race.check('B wins in 10 seconds.'));
  assert.equal(ruleReview(clients,tied),undefined);
  for (const context of [{guides:['a']},{decisions:['assigned']},{brief:'The ceremony'}])
    assert.equal(ruleReview(party,tied,context),undefined);
  for (const extra of [' Suggest two rules.',' Include links.',' This concerns a previous vote.', ' We need SQL.'])
    assert.equal(ruleReview(party,tied+extra),undefined,extra);
});
