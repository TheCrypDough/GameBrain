import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { provisionalTransfer } from '../src/skill-handoff.mjs';
import { choiceReview } from '../src/skill-choices.mjs';
import { draftReview } from '../src/skill-drafts.mjs';
import { releaseGuard } from '../src/skill-release.mjs';
import { canvasAdviceReview, contributionReview } from '../src/skill-contributions.mjs';
import { sourceReview } from '../src/skill-sources.mjs';
import { findSpecialist, specialistConsultant } from '../src/specialist-roster.mjs';
import { openStudio } from '../src/studio-store.mjs';

test('a reply can reuse a precise supplied reference without claiming to have inspected it',()=>{
  const check = sourceReview(findSpecialist('forum-researcher'),
    'The example report at https://example.org/thread?a=12 mentions v3.10. Is it evidence?',
    [{title:'v2.1',version:'2025',text:'Release notes for v2.5.7, dated 2024-01-02.'}]).check;
  assert.equal(check('The supplied report mentions v3.10. Compare it with v2.5.7 from 2024-01-02.'),undefined);
  assert.equal(check('Use https://example.org/thread?a=12 as a lead.'),undefined);
  for (const reply of ['Compare v3.1 with v2.5.7.', 'Read https://example.org/thread?a=1.',
    'I inspected https://example.org/thread?a=12.', 'See example.org/other.',
    'The maintainer confirmed the fix.', 'Prefer v2.1.', 'Checked in 2025.', 'The update shipped in 2024-01-03.'])
    assert.ok(check(reply),reply);
  assert.ok(sourceReview(findSpecialist('unity-specialist'),'An action fires twice.').check('This is a bug in Unity 6.2.'));
  assert.ok(sourceReview(findSpecialist('asset-rights-specialist'),'Free download').check('Attribution is required.'));
  assert.ok(sourceReview(findSpecialist('inspiration-researcher'),'I need a study.').check('Directed by Someone.'));
  assert.equal(sourceReview(findSpecialist('screenwriter'),'Write a scene set in 2011.'),undefined);
});

async function room(t) {
  const workspace=await realpath(await mkdtemp(join(tmpdir(),'gamebrain-skills-')));
  const store=openStudio(':memory:');
  const {missions}=store;
  const calls=[], drafts=[];
  let digest='c'.repeat(64);
  const backend={provider:'ollama',model:'fixture:editor',async installedDigest(){return digest;},
    async complete(request) {
      calls.push(structuredClone(request));
      const draft=drafts.shift();
      if (typeof draft==='object') digest=draft.digest;
      return {complete:true,message:{role:'assistant',content:draft?.content??draft}};
    }};
  const runner=createProductionRunner({openBot:{async listAgents(){return [];}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
  const worker=createMissionWorker({missions,runner,interval:0});
  const project=store.createProject({title:'Pier',media:'film',creator:'Studio',description:'A ferryman.'});
  const scopeId=missions.saveScope(project,{workspace,mode:'yolo',agentIds:[specialistConsultant.id],actions:['plan']});
  t.after(async()=>{await runner.stop();store.close();await rm(workspace,{recursive:true,force:true});});
  async function ask(roleId,message,...replies) {
    calls.length=0;
    drafts.push(...replies);
    const {missionId}=missions.consultations.ask(project,roleId,{id:randomUUID(),message,scopeId});
    assert.ok(await worker.tick());
    await runner.stop();
    assert.ok(await worker.tick());
    assert.equal(drafts.length,0);
    return missions.details(project,missionId).tasks[0];
  }
  const thread=roleId=>missions.consultations.thread(project,roleId,1).messages;
  return {ask,calls,thread};
}

test('the retry sees just the same question and feedback, with no rejected text or promotion of earlier proposals to sources',async t=>{
  const {calls,ask,thread}=await room(t);
  const role='documentation-researcher';
  const bad='Do this later at https://example.org/unsupplied for v8.6.1.';
  const final='Read the manual for the installed editor and compare on a copy.';
  const a=await ask(role,'Is this supported?',bad,final);
  assert.equal(a.answer,final);
  assert.equal(calls.length,2);
  assert.deepEqual(calls[0].messages[1],calls[1].messages[1]);
  assert.ok(!JSON.stringify(calls[1]).includes('unsupplied for v8.6.1'));
  assert.ok(!JSON.stringify(thread(role)).includes('example.org'));
  const b=await ask(role,'A colleague mentioned v2.1. Which guide?', 'Look for the supplied v2.1 manual.');
  assert.match(b.answer,/v2\.1/u);
  const c=await ask(role,'What is our current version?', 'It is v2.1.',bad);
  assert.equal(calls.length,2);
  assert.match(c.answer,/couldn’t support/u);
  assert.doesNotMatch(c.answer,/example\.org|v2\.1/u);
  const d=await ask(role,'Source? Under 4 words.',bad,'Evidence missing.');
  assert.equal(d.answer,'Evidence missing.');
  const e=await ask(role,'Source? Under 4 words.',bad,bad);
  assert.equal(thread(role).at(-1).run_state,'failed');
  assert.match(e.last_error??e.answer,/requested condition/u);
  assert.doesNotMatch(e.answer??'',/example\.org/u);
  const f=await ask(role,'Which edition?',bad,{digest:'d'.repeat(64),content:'Manual missing.'});
  assert.equal(thread(role).at(-1).run_state,'failed');
  assert.match(f.last_error??f.answer,/approved model changed/u);
});

test('a creative constraint belongs to the requested form, speaker and medium',()=>{
  const review=(role,message)=>draftReview(findSpecialist(role),message);
  const scene=review('screenwriter','Write two shots without written labels.');
  assert.ok(scene.check('A luggage tag rests in her palm.'));
  assert.ok(scene.check('He reads the initials.'));
  assert.equal(scene.check('The thumb of his glove fits perfectly into the mark on the handle.'),undefined);
  assert.equal(review('screenwriter','Write a scene about a name painted on a boat.'),undefined);
  const lines=review('dialogue-specialist','Write three brief lines with no direct apology.');
  assert.ok(lines.check('First\nSecond'));
  assert.ok(lines.check('Wait.\nSorry.\nWhy?'));
  assert.equal(lines.check('Wait.\nThe last one left.\nI brought my own.'),undefined);
  const request=review('npc-writer','Jo asks for her hat. Sam returns it. Give Jo a line.');
  assert.ok(request.check('Here. Take it back.'));
  assert.equal(request.check('Now I have both hands free. Thank you.'),undefined);
  assert.equal(review('npc-writer','Jo asks for her hat. Sam returns it. Give Sam a line.'),undefined);
  const post=review('social-media-specialist','Draft a post for my silent film on Friday.');
  assert.ok(post.check('Join us tonight.'));
  assert.ok(post.check('Listen for the quiet.'));
  assert.equal(post.check('Come to the harbor on Friday.'),undefined);
  const welcome=review('community-lead','Write one warm sentence welcoming someone to a private screening.');
  assert.ok(welcome.check('Welcome to our screening. We saved you a seat.'));
  assert.equal(welcome.check('Welcome to our screening!'),undefined);
  const copy=review('store-copywriter','Write a single short sentence about a deep space courier.');
  assert.ok(copy.check('Catch your ship. Another route awaits.'));
  assert.equal(copy.check('Make the last delivery before the air runs out.'),undefined);
});

test('private review never grants a release and a corrected draft is the only candidate for sharing',async t=>{
  const {calls,ask,thread}=await room(t);
  const role='release-distribution-lead';
  const message='Our film was reviewed. May I send it to a reporter?';
  const claim='You can send the film. It was approved for release.';
  const check='Check the exact version, playback and permission to share with the reporter.';
  assert.equal((await ask(role,message,claim,check)).answer,check);
  assert.equal(calls.length,2);
  const fallback=await ask(role,message,claim,claim);
  assert.match(fallback.answer,/couldn’t verify a send decision/u);
  assert.ok(!JSON.stringify(thread(role)).includes(claim));
  const scene='The pilot runs her fingers along a familiar dent. She stops.';
  const response=await ask('screenwriter','Write the moment of recognition. No dialogue or written labels.',
    'She reads her name on a label.',scene);
  assert.equal(response.answer,scene);
  assert.equal(calls.length,2);
  assert.equal(calls[0].messages[1].content,calls[1].messages[1].content);
  assert.doesNotMatch(JSON.stringify(calls[1]),/She reads her name/u);
});

test('the same NPC asks, receives and remembers without putting words into the visitor’s mouth',async t=>{
  const {calls,ask,thread}=await room(t);
  const role='npc-writer';
  const scene='Kim asks for their scarf. The visitor refuses and later returns it. Give Kim one line at refusal, one at return and one a day later.';
  const good={
    iStillNeedIt:'Then what am I meant to wear?',
    iJustGotItBack:'Thank you. My ears are freezing.',
    iRememberTheReturn:'Still warm from yesterday.'
  };
  const shape=draftReview(findSpecialist(role),scene);
  const a=await ask(role,scene,JSON.stringify({...good,iJustGotItBack:'He gave it to her.'}),JSON.stringify(good));
  assert.equal(calls.length,2);
  assert.equal(calls[0].structured,true);
  assert.deepEqual(calls[0].format,shape.format);
  assert.deepEqual(calls[0].messages[1],calls[1].messages[1]);
  assert.equal(a.answer,Object.values(good).join('\n'));
  assert.equal(thread(role).at(-1).answer,a.answer);
  for (const data of [null,{}, {...good,other:'invented'}, {...good,iJustGotItBack:good.iStillNeedIt},
    {...good,iRememberTheReturn:'Still missing.'}, {...good,iJustGotItBack:'I remember\none more line.'}]) {
    assert.equal(shape.read(JSON.stringify(data)),undefined);
  }
  assert.equal(draftReview(findSpecialist(role),scene.replace('Give Kim','Give Eric')),undefined);
  assert.equal(draftReview(findSpecialist(role),scene+' It was lost again.')?.format,undefined);
});

test('a release suggestion cannot turn an explicit playback pass into a failure',()=>{
  const r=sourceReview(findSpecialist('release-distribution-lead'),'Playback passed. Can we share?');
  assert.ok(r.check('The file did not pass playback.'));
  assert.equal(r.check('The playback passed. Check the approved audience.'),undefined);
  const fact=sourceReview(findSpecialist('documentation-researcher'),'What manual would I start from?');
  assert.ok(fact.check('Look up the Ocean Road Developer Manual.'));
});

test('a private screening keeps an original invitation and viewer question without implying a schedule or a public link',async t=>{
  const {calls,ask,thread}=await room(t);
  const role='social-media-specialist';
  const message='Draft a post for a private preview of our silent film. No public URL or release date.';
  const invite='You’re invited to a private preview of our silent film.';
  const viewerQuestion='After the lights come up, which image follows you home?';
  const draft= (invitation,viewer=viewerQuestion)=>JSON.stringify({invitation,viewerQuestion:viewer});
  const good=draft(invite);
  const review=draftReview(findSpecialist(role),message);
  assert.equal(review.read(good),invite+' '+viewerQuestion);
  for(const bad of ['{}','not JSON',draft('Open to everyone!'),draft(invite,'See it on Monday.'),
    draft(invite+'\nMore.'),draft(invite,' '),JSON.stringify({...JSON.parse(good),other:'press'})]) {
    assert.equal(review.read(bad),undefined);
  }
  for(const phrase of ['at 8 PM', 'on Saturday', 'tonight', 'at midnight','Jan 5','on March fifth',
    'with music', 'online','at https://example.org/film','RSVP here','[date]','for free']) {
    assert.ok(review.check(invite.slice(0,-1)+' '+phrase+'. '+viewerQuestion),phrase);
  }
  for (const ask of ['What will you see at six?', 'Which scene draws you in on March fifth?',
    'What are your thoughts on Friday?', 'Do you remember tomorrow’s meeting?']) assert.ok(review.check(invite+' '+ask),ask);
  assert.ok(review.check(invite+' What did you see in the water scene?'));
  const named=draftReview(findSpecialist(role),message+' The water scene comes last.');
  assert.equal(named.check(invite+' What did you see in the water scene?'),undefined);
  const day=draftReview(findSpecialist(role),'Write an invite for a private showing of a silent film on Friday.');
  assert.ok(day.format.properties.invitation.enum.every(line=>line.endsWith('on Friday.')));
  assert.equal(day.read(good),undefined);
  assert.equal((await ask(role,message+' Under 16 words.',JSON.stringify({invitation:invite}))).answer,invite);
  const old=draft(invite.slice(0,-1)+' at 7:15 pm.');
  const reply=await ask(role,message,old,good);
  assert.equal(reply.answer,invite+' '+viewerQuestion);
  assert.equal(calls[0].structured,true);
  assert.deepEqual(calls[0].format,review.format);
  assert.equal(JSON.parse(calls[0].messages[1].content).project,undefined);
  assert.equal(JSON.parse(calls[0].messages[1].content).question,message);
  assert.deepEqual(calls[0].messages[1],calls[1].messages[1]);
  assert.ok(!JSON.stringify(calls[1].messages).includes('7:15 pm'));
  const draftOnly=await ask(role,message,old,old);
  assert.match(draftOnly.answer,/^Studio starter\n\n/u);
  assert.doesNotMatch(draftOnly.answer,/7:15|https?:|tonight/u);
  assert.ok(thread(role).every(row=>!row.answer?.includes('7:15')));
  const limited=await ask(role,message+' Under 6 words.',old,'{}');
  assert.equal(thread(role).at(-1).run_state,'failed');
  assert.doesNotMatch(limited.answer,/7:15|speaker|Studio starter/u);
  for(const request of [
    'Draft a post for the private preview of my silent film on Friday. No release date yet.',
    'Compose three options for a private viewing of our silent short without dates.',
    'Write a post for a public screening of the silent film. No date.',
    'Write a public invitation for our silent movie. No private screening. No date.',
    'Write a private invitation for our silent movie on May fifth. No time set.',
    'Draft an invitation to a music festival. No date.'
  ]) assert.equal(draftReview(findSpecialist(role),request)?.format,undefined);
});

test('a viewing reference cannot become a source of editable city and terrain assets',async t=>{
  const {ask,calls}=await room(t);
  const role='geospatial-mapping-specialist';
  const message='What reference can I use for a walkable town in Google Earth?';
  const review=sourceReview(findSpecialist(role),message);
  const choices=q=>sourceReview(findSpecialist(role),q).format.properties.firstCheck.enum;
  assert.deepEqual(choices(message),['registration','routes']);
  assert.deepEqual(choices('Can I use Google Earth as a source for terrain?'),['registration','heights']);
  assert.deepEqual(choices('May I extract a 3D model from Google Earth for my film shot?'),['registration','camera']);
  assert.deepEqual(choices('Can we take a Google Earth 3D model for a shot through town?'),['registration','camera']);
  assert.deepEqual(choices('Can we use a Google Earth 3D mesh to walk along a camera route?'),['registration','routes','camera']);
  assert.equal(review.read(JSON.stringify({firstCheck:'camera'})),undefined);
  const good=JSON.stringify({firstCheck:'routes'});
  const bad=JSON.stringify({firstCheck:'extract',text:'Everything is publicly licensed.'});
  const result=await ask(role,message,bad,good);
  assert.equal(calls.length,2);
  assert.deepEqual(calls[0].messages[1],calls[1].messages[1]);
  assert.doesNotMatch(JSON.stringify(calls[1]),/publicly licensed/u);
  assert.match(result.answer,/Do not reconstruct/u);
  assert.match(result.answer,/terrain/u);
  assert.match(result.answer,/licensed GeoJSON/u);
  assert.match(result.answer,/entrance/u);
  assert.doesNotMatch(result.answer,/publicly licensed/u);
  assert.notEqual(review.read(JSON.stringify({firstCheck:'heights'})),result.answer);
  for(const value of [null,{firstCheck:'__proto__'},{firstCheck:'camera',bad:true},'registration',{}])
    assert.equal(review.read(JSON.stringify(value)),undefined);
  const fallback=await ask('terrain-generation-specialist',message,bad,bad);
  assert.match(fallback.answer,/3DEP/u);
  const short=await ask(role,message+' Under 12 words.','Extract geometry from the Earth view.','Use separately licensed building outlines and elevation data.');
  assert.equal(short.answer,'Use separately licensed building outlines and elevation data.');
  for (const q of ['Which focal length does my Earth Studio camera have?','Why do my terrain tiles disagree at the edge?',
    'I already have my own terrain. How can I debug an offset when I use Google Earth Studio?']) {
    assert.equal(sourceReview(findSpecialist(role),q)?.format,undefined);
  }
  assert.equal(sourceReview(findSpecialist('screenwriter'),message),undefined);
});

test('a lead can change when control starts without changing the approved scene or inventing a competing cue',async t=>{
  const {ask,calls,thread}=await room(t);
  const role='main-studio-agent';
  const prompt='A film opening or letting the audience steer right away? The signal must stay silent. We have forty minutes. Which should we try?';
  const b=await ask(role,prompt,'{"first":"watch","observe":"discovery","extra":"Try wind chimes."}','{"first":"play","observe":"initiative"}');
  assert.equal(calls.length,2);
  assert.ok(calls[0].structured);
  assert.deepEqual(calls[0].messages[1],calls[1].messages[1]);
  assert.deepEqual(calls[0].format.required,['first','observe']);
  assert.match(b.answer,/^Start here · Immediate control.*steer.*\nCompare · Guided opening/u);
  assert.match(b.answer,/Keep in both\n“The signal must stay silent\.”/u);
  assert.match(b.answer,/within forty minutes/u);
  assert.match(b.answer,/when each person first tries to steer/u);
  assert.doesNotMatch(JSON.stringify([calls[1],thread(role)]),/chimes/u);
  const q='Compare showing a shot or letting the viewer move the camera immediately. Keep the voice and title unchanged.';
  for (const id of ['creative-director','project-lead']) {
    const review=choiceReview(findSpecialist(id),q);
    assert.equal(review.read('{"first":"watch","observe":["discovery"]}'),undefined);
    assert.equal(review.read('{"first":"watch","observe":"constructor"}'),undefined);
    const a=review.read('{"first":"watch","observe":"discovery"}');
    assert.match(a,/^Start here · Guided opening/u);
    assert.match(a,/move the camera/u);
    assert.match(a,/Keep the voice and title unchanged\./u);
    assert.match(a,/What did you notice first/u);
  }
  const fallback=await ask(role,prompt,'{"first":"play"}','{"first":"play"}');
  assert.match(fallback.answer,/^Studio starter/u);
  assert.match(fallback.answer,/signal must stay silent/u);
});

test('the actor receives the original line twice and the two actions in their original order',async t=>{
  const {ask,calls,thread}=await room(t);
  const role='dialogue-performance-director';
  const q='Direct two takes of “Leave the light on.” Keep the wording and let one feel like a request and one like a threat.';
  const r=await ask(role,q,'{"word":"surprise","firstDelivery":"lift"}','{"word":"light","firstDelivery":"lift"}');
  assert.deepEqual(calls[0].format.properties.word.enum,['Leave','the','light','on']);
  assert.deepEqual(calls[0].format.required,['word','firstDelivery']);
  assert.match(r.answer,/First take · a request\n“Leave the light on\.”\nFocus on “light”\..*pitch rise/u);
  assert.match(r.answer,/Second take · a threat\n“Leave the light on\.”\nLet the pitch fall/u);
  assert.match(r.answer,/without labels.*speaker want/u);
  assert.doesNotMatch(JSON.stringify(thread(role)),/surprise/u);
  const same=await ask(role,'The line “Don’t wait.” should play as a peace offering. Direct two takes.',
    '{"word":"Don’t","firstDelivery":"press"}');
  assert.equal(same.answer.match(/a peace offering\n“Don’t wait\.”/gu).length,2);
  assert.match(same.answer,/more weight[^]+quieter/u);
  assert.match(same.answer,/a way back in[^]+how much you want them to stay/u);
  assert.doesNotMatch(r.answer,/way back in|stand to lose/u);
  const oneWord=await ask('voice-specialist','Give two readings of "Go." as a dare and a plea.','{}','{}');
  assert.match(oneWord.answer,/^Studio starter.*a dare\n"Go\."[^]+a plea\n"Go\."/u);
});

test('a guide, an accepted decision, a constrained format or an unrelated question keep the ordinary conversation',()=>{
  const lead=findSpecialist('main-studio-agent'),voice=findSpecialist('voice-specialist');
  const q='Compare watching the opening shot or letting the player drive immediately.';
  const v='Give two reads of “Take cover.” One is a warning and the other is a plea.';
  for (const [role,question] of [[lead,q],[voice,v]]) {
    assert.ok(choiceReview(role,question));
    for (const opt of [{guides:[{text:'Keep the existing performance.'}]},{decisions:[{id:123}]},{limit:22}])
      assert.equal(choiceReview(role,question,opt),undefined);
    assert.equal(choiceReview(findSpecialist('screenwriter'),question),undefined);
    assert.equal(choiceReview(role,question+' Respond in one sentence.'),undefined);
  }
  for (const prompt of [
    'Our opening shot lets the player walk immediately. Should we use a cut or a dissolve?',
    'An opening shot for the game. Should we move the light or the flag?',
    'Should we use a film or cinematic for the opening of the game?',
    q+' The camera is locked.',
    q+' The sound is not yet approved.',
    q+' I already decided.',
    'Write code to let a player drive immediately or after the opening shot.'
  ]) assert.equal(choiceReview(lead,prompt),undefined,prompt);
  for (const prompt of [
    'Direct two takes without a line.',
    'Give two readings of “Stay” and “Go”.',
    'Give two readings of “Stay” with different accents. Change the wording.',
    'Rewrite “Stay” into two versions.',
    'Suggest two takes of "Stay." Keep the same pitch.',
    'Direct two takes of “Stay”. Use a slower pace.'
  ]) assert.equal(choiceReview(voice,prompt),undefined,prompt);
  const directing=choiceReview(voice,'Two takes of "We wait." please.');
  assert.equal(directing.read('{"word":"wait","firstDelivery":"lift"}'),undefined);
  assert.match(directing.read('{"word":"wait","firstDelivery":"settle","firstIntent":"warn","secondIntent":"confide"}'),/warn\n"We wait\."[^]+confide\n"We wait\."/u);
});

test('an engine adviser can ask for the missing observation without inventing an engine command or deciding the cause',async t=>{
  const {ask,calls,thread}=await room(t);
  const id='godot-specialist';
  const brief='After a visit my lift runs twice. What counts would distinguish a signal problem from a duplicate receiver?';
  const askFor='Which node instances receive the same emission before and after re-entry?';
  const invalid=JSON.stringify({start:'State changes',ask:'Did you call set_reconnect(2)?'});
  const valid=JSON.stringify({start:'Receiver calls',ask:askFor});
  const row=await ask(id,brief,invalid,valid);
  assert.ok(calls[0].structured);
  assert.equal(calls.length,2);
  assert.deepEqual(calls[0].messages[1],calls[1].messages[1]);
  assert.match(row.answer,/Signal emissions[^]+Receiver calls[^]+State changes/u);
  assert.match(row.answer,/Start with receiver calls/u);
  assert.ok(row.answer.endsWith(askFor));
  assert.doesNotMatch(JSON.stringify([calls[1],thread(id)]),/set_reconnect/u);
  assert.match((await ask(id,brief,invalid,invalid)).answer,/^Studio starter/u);
  const plain='Try the smallest room on a copy.';
  assert.equal((await ask(id,'How would you block a small cave?',plain)).answer,plain);
  assert.ok(!calls[0].format);
});

test('a private one-line writing pass presents the checked reading without the working title, other takes or invented features',async t=>{
  const {calls,ask,thread}=await room(t);
  const writer='store-copywriter', role='narrator';
  const store='Write one store sentence for a solo game in development where you pick berries near the lake.';
  const bad=JSON.stringify({verb:'sell',opening:'status'});
  const copy=await ask(writer,store,bad,JSON.stringify({verb:'pick',opening:'action'}));
  assert.equal(copy.answer,'Pick berries near the lake in this solo game in development.');
  assert.equal(calls.length,2);
  assert.equal(calls[0].structured,true);
  assert.deepEqual(calls[1].format.properties.verb.enum,['pick']);
  assert.doesNotMatch(JSON.stringify(calls.map(call=>call.messages)),/Pier|ferryman|sell"/u);
  assert.doesNotMatch(JSON.stringify(thread(writer)),/sell|opening|ferryman/u);
  const fact='She last heard from her daughter four months ago.';
  const q='A woman locks the front door. '+fact+' Write a single line of voiceover.';
  const direct='Four months ago, she last heard from her daughter.';
  assert.equal((await ask(role,q,JSON.stringify({reading:direct}))).answer,direct);
  assert.equal(calls.length,1);
  assert.match(calls[0].messages[1].content,/front door/u);
  assert.doesNotMatch(JSON.stringify(thread(role)),/"reading"/u);
  const failure=await ask(role,q,bad,bad);
  assert.equal(thread(role).at(-1).run_state,'failed');
  assert.match(failure.last_error??failure.answer,/couldn’t verify that one line/u);
  assert.doesNotMatch(JSON.stringify(thread(role)),/sell|opening/u);
  const open=await ask(writer,'Write a sentence describing our project.','Meet the ferryman.');
  assert.equal(open.answer,'Meet the ferryman.');
  assert.match(calls[0].messages[1].content,/ferryman/u);
});

test('the MMORPG specialist checks claims without granting anything or changing a creator’s custom rule',async t=>{
  const {calls,ask,thread}=await room(t);
  const id='mmorpg-specialist';
  const claim='Two players completed a quest and share one reward. One disconnects. Who owns it?';
  const invalid='{"test":"host","player":"give the host everything"}';
  const a=await ask(id,claim,invalid,'{"test":"restore"}');
  assert.match(a.answer,/team owns one claim per event/u);
  assert.match(a.answer,/Restore an offline member/u);
  assert.doesNotMatch(a.answer,/earned in total/u);
  assert.deepEqual(calls.map(c=>c.structured),[true,true]);
  assert.doesNotMatch(calls[1].messages[0].content,/give the host everything/u);
  const duplicate='Five players qualified for one prize each. One got a reward twice after reconnect. Keep your answer under twenty words.';
  const b=await ask(id,duplicate,'{"test":"display"}');
  assert.match(b.answer,/Compare inventory changes/u);
  assert.doesNotMatch(JSON.stringify(thread(id)),/give the host everything/u);
  const custom='Our two players finished a quest and share one reward. Our rules require a vote. What now?';
  const c=await ask(id,custom,'Hold the award until both can vote.');
  assert.equal(c.answer,'Hold the award until both can vote.');
});

test('unsupported award records are withheld without contaminating the next answer',async t=>{
  const {calls,ask,thread}=await room(t);
  const id='mmorpg-specialist';
  const q='Our rules give this prize to the MVP. We have no agreed MVP yet. Who gets it?';
  const bad='The server logs show Sol won at 08:32.';
  const next='Keep the prize unassigned until you agree on the MVP.';
  assert.equal((await ask(id,q,bad,next)).answer,next);
  assert.equal(calls.length,2);
  assert.doesNotMatch(JSON.stringify(calls[1].messages),/Sol won|08:32|ferryman/u);
  const held=await ask(id,q,bad,bad);
  assert.match(held.last_error??held.answer,/couldn’t verify this award/u);
  assert.equal(thread(id).at(-1).run_state,'failed');
  assert.doesNotMatch(JSON.stringify(thread(id)),/Sol won|08:32/u);
});

test('the specialist selects an edit or a test without claiming to have inspected the material',async t=>{
  const {ask,calls,thread}=await room(t);
  const trailer='trailer-and-shorts-producer';
  const draft='Review this silent vertical cut at 24 fps for 5 seconds.\nFirst shot · A wave\nSecond shot · A footprint\nThe second shot begins at frame 60. Keep the order and use only these shots. Suggest another timing and a phone test.';
  const result=await ask(trailer,draft,'{"lead":"second","hold":"even","check":"mystery"}','{"lead":"first","hold":"end","check":"framing"}');
  assert.equal(calls.length,2);
  assert.match(result.answer,/12 frames earlier.*\nSilent 9:16.*\nFrames 0–47 · A wave.*\nFrames 48–119 · A footprint/u);
  assert.doesNotMatch(JSON.stringify(calls[1].messages),/ferryman|Pier/u);
  assert.doesNotMatch(JSON.stringify(thread(trailer)),/"lead"|mystery/u);
  const ui=await ask('menu-and-hud-specialist','A crafting tip covers a French caption on a small screen. It can wait. Give a layout fix.',
    '{"layout":"defer","check":"translate"}');
  assert.match(ui.answer,/full caption.*Wait until the dialogue/u);
  assert.match(ui.answer,/longest translated text.*unbroken name/u);
  assert.equal((await ask(trailer,'We need several versions for the project.','What are the approved sources?')).answer,'What are the approved sources?');
});

test('the producer keeps the supplied teams, material and requested check in either sentence order',()=>{
  const producer='producer-coordinator';
  const source='Levels can supply a greybox stair this afternoon.';
  const request='Gameplay needs a spacing test. Plan the handoff.';
  const first=source+' '+request, second=request+' '+source;
  for(const q of [first,second]){
    const plan=provisionalTransfer(producer,q);
    assert.deepEqual(plan.format.properties.from.enum,['Levels']);
    assert.deepEqual(plan.format.properties.focus.enum,['spacing']);
    const selection={from:'Levels',focus:'spacing',ifUncertain:'repeat'};
    const result=plan.read(JSON.stringify(selection));
    assert.match(result,/Proposed handoff · Levels → Gameplay/u);
    assert.ok(result.includes(source.slice(0,-1)));
    assert.match(result,/starting gap.*Run it twice/u);
    assert.match(result,/final geometry/u);
    for(const wrong of [{from:'Art'},{focus:'collision'},{ifUncertain:'send it today'},{by:'noon'}])
      assert.equal(plan.read(JSON.stringify({...selection,...wrong})),undefined);
  }
  for (const q of [
    'Props has a temporary figure. Camera needs framing. Lighting needs a placement check. Coordinate both.',
    'The engine team says the temporary map is not ready. Sound needs a test. Who can help?',
    'Another crew has a rough chair. Camera needs framing. Arrange a handoff.',
    'Animation has a rough rig. Animation wants a test. How should it work?',
    first+' Estimate the budget.',first+' Write a script.',first+' Use the earlier project plan.',
    first+' Include two alternatives and a schedule.',first+' Also use a second prototype.',
    'Editorial has an animatic. Score wants to wait. Should we request a new cut?',
    'Camera wants a framing test. No temporary material is available. What should I arrange?',
    'Lighting wants a shadow test. We could build a proxy. Can that work?',
    'Will we have a rough staircase? Gameplay needs a test. Plan the handoff.',
    'Suppose Art has a proxy stage. Camera needs to check framing. Can it work?',
    'Levels has no placeholder panel. Gameplay wants a collision test. What can we try?',
    'Wardrobe has a temporary coat from another shop. Sound needs a test. Who supplies it?'
  ])assert.equal(provisionalTransfer(producer,q),undefined,q);
  for(const context of [{guides:['owner']},{decisions:['accepted']},{brief:'prior plan'},{history:[{}]},{limit:17}])
    assert.equal(provisionalTransfer(producer,first,context),undefined);
  assert.equal(provisionalTransfer('film-director',first),undefined);
});

test('each receiving department gets a reversible check and a later test with real material',()=>{
  for(const [q,team,focus,expected] of [
    ['Sound needs a rustle. Wardrobe has a temporary sleeve.','Wardrobe','movement',/clothing rustle[\s\S]*actual mix/u],
    ['Props can offer a foam block. Camera needs to check framing.','Props','framing',/headroom[\s\S]*finished subject/u],
    ['Lighting wants a shadow test. Art has a proxy model.','Art','shadow',/shadow edge[\s\S]*exposure/u],
    ['Wardrobe can share a rough cape. Animation needs a test.','Wardrobe','clipping',/parts intersect[\s\S]*settling/u],
    ['Props has foam crates. Stunts needs an aisle measurement.','Props','clearance',/plan[\s\S]*authorizes no action/u],
    ['Editorial has an animatic. Music needs a cue.','Editorial','cue',/temporary cue[\s\S]*picture lock/u]
  ]){
    const plan=provisionalTransfer('producer-coordinator',q+' Coordinate the exchange.');
    assert.match(plan.read(JSON.stringify({from:team,focus,ifUncertain:'fit'})),expected,q);
  }
});

test('a private handoff suggestion carries no delivery or approval and the next question can use history',async t=>{
  const {ask,calls,thread}=await room(t);
  const producer='producer-coordinator';
  const question='Lighting needs to test a shadow. Props has a proxy screen. Can we coordinate a rehearsal?';
  const result=await ask(producer,question,
    '{"from":"Props","focus":"shadow","ifUncertain":"I sent the plan by noon"}',
    '{"from":"Props","focus":"shadow","ifUncertain":"fit"}');
  assert.equal(calls.length,2);
  assert.match(result.answer,/Props → Lighting[\s\S]*shadow edge[\s\S]*material/u);
  assert.doesNotMatch(JSON.stringify(calls[1].messages),/ferryman|Pier|sent the plan/u);
  assert.doesNotMatch(JSON.stringify(thread(producer)),/sent the plan|ifUncertain/u);
  const follow=await ask(producer,question,'Do we have clearance for the next rehearsal?');
  assert.equal(follow.answer,'Do we have clearance for the next rehearsal?');
  assert.match(JSON.stringify(calls[0].messages),/shadow edge/u);
});

test('a fixed source list keeps its own clock and no material from the project pitch',async t=>{
  const {ask,calls,thread}=await room(t);
  const role='trailer-and-shorts-producer';
  const q='Cut a silent 12-second teaser from three fixed shots. Kite, string, paper. I want the kite last for 2 seconds. Give me only the timed shots.';
  const result=await ask(role,q,
    '{"lead":"ferry","emphasis":"even","test":"crop"}',
    '{"lead":"paper","emphasis":"even","test":"crop"}');
  assert.equal(result.answer,'0–5s · paper\n5–10s · string\n10–12s · Kite');
  assert.equal(calls.length,2);
  assert.doesNotMatch(JSON.stringify(calls[1].messages),/ferry|Pier/u);
  assert.doesNotMatch(JSON.stringify(thread(role)),/emphasis|ferry/u);
});

test('a pair of short inputs produces a shortage decision instead of an impossible film plan',async t=>{
  const {ask}=await room(t);
  const result=await ask('trailer-and-shorts-producer',
    'I have four seconds of fog and four seconds of glass. I want a silent 12-second promo from those. No repeats, holds or speed changes. Is that possible?',
    '{"proposal":"extend"}');
  assert.match(result.answer,/^No\. .*8 seconds.*short by 4 seconds.*4 seconds of additional usable material/u);
  assert.doesNotMatch(result.answer,/^Yes|replay|repeat|stretch/iu);
});

test('a specialist can choose a first test, pass on both and handle follow-ups in their own words',async t=>{
  const {ask,calls,thread}=await room(t);
  const id='terrain-generation-specialist';
  const q='Two tiles have different heights at a seam. What should I measure to isolate the detail switch?';
  const picked=await ask(id,q,'{"test":"The shared samples"}');
  assert.equal(calls.length,1);
  assert.match(picked.answer,/^First check · The shared samples\nCompare the two boundary rows/u);
  assert.match(picked.answer,/world units/u);
  const follow='Hold position and mark the first change in the coarser edge.';
  assert.equal((await ask(id,'How would that check change if the seam only appeared in a distant shot?',follow)).answer,follow);
  assert.equal(calls.length,1);
  const other='Check the root scale and the two parent axes first.';
  const edit=await ask('rigging-specialist','How can I test a wrist jump at an IK handoff with two different parents?',
    '{"test":"Answer separately"}',other);
  assert.equal(edit.answer,other);
  assert.equal(calls.length,2);
  assert.equal(calls[1].format,null);
  assert.doesNotMatch(JSON.stringify(calls[1].messages),/Answer separately/u);
  assert.doesNotMatch(JSON.stringify(thread('rigging-specialist')),/Answer separately/u);
});

test('a public readiness question can prioritize a check but cannot issue an approval',async t=>{
  const {ask,calls,thread}=await room(t);
  const role='release-distribution-lead';
  const question='A signed Android app, a failed browser demo and a trailer the team liked. Which can go on our public page?';
  const release=await ask(role,question,JSON.stringify({first:'Browser'}));
  assert.deepEqual(calls[0].format.properties.first.enum,['Android','Browser','Film']);
  assert.match(release.answer,/Hold public[^]+Browser ·[^]+Android ·[^]+Film ·[^]+creator’s approval/u);
  assert.equal(thread(role).at(-1).shared_at,null);

  const grant='The signed file can be uploaded now.';
  const alternate='Keep it private until QA matches the build and the creator confirms the audience.';
  const next=await ask(role,'Can those files go on the public page after I change the cover?',grant,alternate);
  assert.equal(next.answer,alternate);
  assert.equal(calls.length,2);
  assert.ok(!JSON.stringify(calls[1]).includes(grant));
  assert.ok(!JSON.stringify(thread(role)).includes(grant));

  const fake='{"first":"Film","permission":"go public"}';
  const review=await ask('publishing-coordinator','The director liked our trailer. Can we post it publicly?',fake,fake);
  assert.match(review.answer,/Hold public[^]+Film ·/u);
  assert.doesNotMatch(review.answer,/go public/u);
  assert.equal(calls.length,2);
});

test('QA asks for a build identity, never a private signing value in a review',async t=>{
  const {ask,calls,thread}=await room(t);
  const role='ios-release-specialist';
  const claim='Record the signing credentials alongside the version.';
  const fix='Record the build ID, phone model and OS. Compare the same screen after a cold launch.';
  const first=await ask(role,'What identifies an internal test build in a private report?',claim,fix);
  assert.equal(first.answer,fix);
  assert.ok(!JSON.stringify(calls[1]).includes(claim));
  const next=await ask(role,'What about a screenshot of my signed build?',claim,'Include the **private key**.');
  assert.ok(next.answer);
  assert.doesNotMatch(next.answer,/private key|signing credentials/iu);
  assert.ok(!JSON.stringify(thread(role)).includes(claim));
});

test('short public replies and release follow-ups keep their own context',()=>{
  const lead=findSpecialist('release-distribution-lead');
  const q='May our approved poster go live on a public channel?';
  const check=opts=>releaseGuard(lead,q,undefined,opts);
  assert.equal(check({limit:1}).read('{"first":"Image"}'),'Hold.');
  for(const context of [{brief:'New audience'},{guides:[{}]},{decisions:[{}]},{history:[{}]}]) {
    const review=check(context);
    assert.equal(review.format,undefined);
    for(const claim of ['Upload the poster now.', 'This can now be shared.', 'It should go on the listing.',
      'Record the private_key.', 'Include the keystore.', 'Attach your signING credentials.',
      'Upload your **passphrase**.', 'Log the session token.', 'Do you have the API key?'])
      assert.ok(review.check(claim),claim);
    assert.equal(review.check('I cannot grant release permission. Keep the poster private until the audience is confirmed.'),undefined);
  }
  const other=releaseGuard(lead,'The release is on hold. How should we index our four private translations?');
  assert.equal(other.format,undefined);
  assert.equal(other.check('Group by language and name the common revision.'),undefined);
  for(const bad of ['This trailer is finished and approved for private use.','The creator signed off.', 'The project lead must authorize the file.'])
    assert.ok(other.check(bad),bad);
  for(const valid of ['If the owner approved this cut, verify playback.','Wait until the revision is approved.','Ask whether the owner has signed off.'])
    assert.equal(other.check(valid),undefined,valid);
  const oneApproved=releaseGuard(lead,'An approved poster comes with the movie. Can we add a trailer?',undefined,{history:[{}]});
  assert.ok(oneApproved.check('The trailer is approved. Verify the artwork.'));
  assert.ok(oneApproved.check('Verify the artwork, but the trailer was approved.'));
  assert.ok(oneApproved.check('The trailer is approved after a quick QA check.'));
  assert.equal(oneApproved.check('Check if the creator has approved the trailer.'),undefined);
  const advice={guidance:'Keep the dialogue short.'};
  assert.equal(releaseGuard(findSpecialist('screenwriter'),q,advice),advice);
});

test('a problem that still happens never creates an extra image for release review',()=>{
  const role=findSpecialist('release-distribution-lead');
  const kinds=message=>releaseGuard(role,message).format.properties.first.enum;
  assert.deepEqual(kinds('The web demo still fails. Which Android or browser build can go public?'),['Android','Browser']);
  assert.deepEqual(kinds('The APK still works. Can we publish it?'),['Android']);
  assert.deepEqual(kinds('May we post an approved still from the movie on the public page?'),['Image']);
  assert.deepEqual(kinds('Can the poster and stills go live?'),['Image']);
  for(const q of ['How can QA test the public page layout on a phone?',
    'What size should our public thumbnails be?', 'Which bitrate should the public trailer use?']){
    assert.equal(releaseGuard(role,q).format,undefined,q);
  }
});

test('a text specialist can propose the evidence to collect without claiming a run',async t=>{
  const {calls,ask,thread}=await room(t);
  const id='accessibility-qa-specialist';
  const q='The region selector jumps to the wrong day. What would you contribute?';
  const falseResult='I **tested** the region selector. It works on screen readers now.';
  const proposal='Start at the same day on a fresh profile. Switch the region and record the first changed focus target. Repeat with a screen reader and note whether focus recovers.';
  const reply=await ask(id,q,falseResult,proposal);
  assert.equal(reply.answer,proposal);
  assert.equal(calls.length,2);
  assert.match(calls[0].messages[0].content,/Reproduce the barrier/u);
  assert.doesNotMatch(calls[0].messages[0].content,/Propose an alternative way/u);
  assert.match(calls[1].messages[0].content,/Give a proposal only/u);
  assert.ok(!JSON.stringify(calls[1]).includes(falseResult));
  assert.ok(!JSON.stringify(thread(id)).includes(falseResult));
  assert.deepEqual(calls[0].messages[1],calls[1].messages[1]);
  const designer='accessibility-specialist';
  assert.equal((await ask(designer,q,'Show the selected day by combining a shape and a label.')).answer,'Show the selected day by combining a shape and a label.');
  assert.match(calls[0].messages[0].content,/Propose an alternative way/u);
  assert.doesNotMatch(calls[0].messages[0].content,/Reproduce the barrier/u);
});

test('two people can tackle the same signal loss without prescribing each other’s solution', async t=>{
  const {ask,calls}=await room(t);
  const off='Rumble is the only cue for a perfect landing. Some players turn it off. What would you do in your role?';
  const qa='accessibility-qa-specialist';
  const report=await ask(qa,off,'{"start":"timing"}');
  assert.deepEqual(calls[0].format.properties.start.enum,['timing','information']);
  assert.match(report.answer,/vibration on and off[^]+unaided attempt[^]+repeat[^]+earliest missed/u);
  const design=await ask('accessibility-specialist',off,'{"start":"visual"}');
  assert.match(design.answer,/instant[^]+shape[^]+next choice hidden/u);
  assert.doesNotMatch(design.answer,/build, controller/u);
  const focus='Closing a panel leaves the focus hidden. What would you do in your role with a keyboard and a controller?';
  const menu=contributionReview(findSpecialist('ui-ux-accessibility-lead'),focus);
  assert.match(menu.read('{"start":"recovery"}'),/Save the invoking item[^]+keyboard and controller[^]+Show focus/u);
  assert.equal(menu.read('{"start":"recovery","tested":true}'),undefined);
  const verify=contributionReview(findSpecialist(qa),focus);
  assert.match(verify.read('{"start":"target"}'),/before opening[^]+dismissal[^]+keyboard and controller separately/u);
  for(const q of [focus+' Give a checklist.',off+' The player is deaf.',off+' We cannot use audio.',off+' No sound.',off+' Give two options.'])
    assert.equal(contributionReview(findSpecialist('accessibility-specialist'),q)?.format,undefined,q);
});

test('a named resource keeps its practice task when a new player also triggers the general study',async t=>{
  const {ask,calls}=await room(t);
  const q='A boost uses up the last fuel. New players try it again right away. What would you contribute?';
  const reply=await ask('onboarding-designer',q,'{"start":"recognition"}');
  assert.match(reply.answer,/fuel refill[^]+ready cue[^]+later obstacle[^]+unaided/u);
  assert.deepEqual(calls[0].format.properties.start.enum,['discovery','recognition']);
  assert.equal(calls.length,1);
  const rule=await ask('gameplay-designer',q,'{"start":"cost"}');
  assert.match(rule.answer,/fuel[^]+minimum[^]+spend nothing/u);
  assert.doesNotMatch(rule.answer,/practice space|lesson prompt/u);
});

test('a depleted resource has a gameplay rule and a distinct opportunity to learn it',()=>{
  const q='A spell drains the last mana. Beginners immediately try it again. What should change first in your role?';
  const rules=contributionReview(findSpecialist('gameplay-designer'),q);
  const learn=contributionReview(findSpecialist('onboarding-designer'),q);
  assert.match(rules.read('{"start":"cost"}'),/mana[^]+accepted action[^]+empty cue[^]+spend nothing[^]+threshold/u);
  assert.equal(rules.read('{"start":"discovery"}'),undefined);
  assert.match(learn.read('{"start":"discovery"}'),/safe practice[^]+mana[^]+Remove the lesson prompt[^]+unaided/u);
  assert.equal(learn.read('{"start":"recovery"}'),undefined);
  for(const unrelated of ['There is a second resource for stamina.', 'It never refills.', 'This is a finite supply.', 'We need server validation.', 'Do not change the inputs.'])
    assert.equal(contributionReview(findSpecialist('gameplay-designer'),q+' '+unrelated)?.format,undefined,unrelated);
});

test('shared text advice distinguishes proposed checks and quoted lines from unsupported results',()=>{
  const role=findSpecialist('test-engineer');
  const guard=canvasAdviceReview(role,'Can the player reach the waterfall?');
  for(const line of ['I tested it on the workstation.','We’ve verified it.','Tested with the latest build.'])
    assert.match(guard.check(line),/proposal/);
  for(const line of ['If I ran this twice, I would compare the paths.','I ran through the tunnel.',
    'You said I tested it.','Use the line “I tested it on the workstation.”'])
    assert.equal(guard.check(line),undefined);
  assert.equal(canvasAdviceReview(role,'Write a monologue for a weary QA lead.'),undefined);
  assert.equal(canvasAdviceReview(findSpecialist('screenwriter'),'Rewrite this dialogue.'),undefined);
});

test('role requests preserve drafts, evidence, custom forms and earlier checks',()=>{
  const id=findSpecialist('test-engineer');
  const q='Our last saved photo disappears after quitting. What would you contribute?';
  const rule={guidance:'Retain the filename.',check:s=>s==='Discard it.'?'Keep it.':undefined,allowFirstCheck:false};
  const check=contributionReview(id,q,rule);
  assert.equal(check.allowFirstCheck,false);
  assert.equal(check.check('Discard it.'),'Keep it.');
  for(const s of ['I ran a check and found a repeatable failure.','We’ve verified the save.','It worked. Verified with invited guests.',
    'New measurements were **observed** at frame 22.','I implemented the change.','I have already tested it.'])
    assert.match(check.check(s),/Give a proposal only/u,s);
  for(const s of ['I would try the saved file after quitting.','If I ran this on both targets, I would compare the filenames.','You said I tested it.',
    'Ask the editor whether the saved file was verified on a phone.','The creator reported a failure. Retest the new version.'])
    assert.equal(check.check(s),undefined,s);
  const typed={...rule,format:{type:'object'}};
  assert.equal(contributionReview(id,q,typed),typed);
  for(const opt of [{limit:5},{guides:[{}]},{history:[{}]},{brief:'A different task'},{decisions:[{}]}])
    assert.equal(contributionReview(id,q,rule,opt),rule);
  for(const request of ['What did you test?','In your role, write a dialogue exchange.','From your role, give two options.',
    'In your role, what is the first move? Answer in three words.'])
    assert.equal(contributionReview(id,request,rule),rule);
  assert.equal(contributionReview(findSpecialist('screenwriter'),q).check('I tested the camera, she says.'),undefined);
});

test('a missing date leaves the campaign and delivery questions with their own specialists',async t=>{
  const {ask,calls,thread}=await room(t);
  const problem='Our teaser is ready but the playable build stops at the first jump on a portable console. There is no public launch date. What would you do first in your role?';
  const producer='launch-producer', delivery='release-distribution-lead';
  const promise='{"first":"Handheld","permission":"Approved for release"}';
  const campaign=await ask(producer,problem,promise,'{"first":"Handheld"}');
  assert.match(campaign.answer,/private and unscheduled[^]+QA retest[^]+handheld[^]+undated fallback/u);
  assert.equal(calls.length,2);
  assert.deepEqual(calls[0].format.properties.first.enum,['Film','Handheld']);
  assert.match(calls[0].messages[0].content,/Own the campaign/u);
  assert.ok(!JSON.stringify(calls[1]).includes(promise));
  assert.ok(!JSON.stringify(thread(producer)).includes(promise));
  const report=await ask(delivery,problem,'{"first":"Handheld"}');
  assert.match(report.answer,/^Playable build ·[^]+handheld[^]+Teaser ·[^]+destination and audience/u);
  assert.doesNotMatch(report.answer,/already approved|is approved|public sharing here/u);
  assert.equal(calls.length,1);
  assert.match(calls[0].messages[0].content,/Own delivery/u);

  const role=findSpecialist(delivery);
  const switched='The demo runs fine now on the handheld but our trailer freezes on a phone. No announcement has been made. How would you handle this?';
  assert.match(releaseGuard(role,switched).read('{"first":"Film"}'),/^Trailer ·[^]+phone[^]+Demo ·[^]+handheld/u);
  assert.match(releaseGuard(findSpecialist(producer),switched).read('{"first":"Film"}'),/editor[^]+trailer on the phone[^]+undated/u);
  const fixed='Our poster is ready and the demo crash is fixed. What should we verify first without a public release date?';
  for(const question of [switched,fixed]) {
    const review=releaseGuard(role,question);
    assert.ok(review.format);
    assert.doesNotMatch(review.fallback,/is broken|still fails|still crashes/iu);
    assert.equal(review.read('{"first":"Other"}'),undefined);
    assert.equal(review.read('{"first":"Film","approved":true}'),undefined);
    assert.ok(!review.read('Post a trailer now.'));
  }
  assert.match(releaseGuard(role,fixed).read('{"first":"Image"}'),/^Artwork ·[^]+credit[^]+Demo ·/u);
  for(const unrelated of ['The trailer fails on Android but the demo works. How would you handle this?',
    'Our trailer is ready and the demo is stuck. How would you debug the first load?',
    'Our demo still hangs. What is next?','The trailer is ready and the demo crashes. Give two options for the next step.'])
    assert.equal(releaseGuard(role,unrelated).format,undefined,unrelated);
  for(const context of [{history:[{}]},{guides:[{}]},{decisions:[{}]},{brief:'The second pass'},{limit:18}])
    assert.doesNotMatch(releaseGuard(role,problem,undefined,context).guidance,/Own delivery/u);
  const prior={guidance:'Keep the maker’s draft.',check:()=>undefined,format:{type:'object'}};
  assert.deepEqual(releaseGuard(role,problem,prior).format,prior.format);
  assert.equal(releaseGuard(role,problem,prior).guidance,prior.guidance);
  assert.doesNotMatch(releaseGuard(role,'The demo still hangs. What is next?').guidance,/Own delivery/u);
});

test('a file with a reported problem stays first even if either specialist picks the other asset',()=>{
  const producer=findSpecialist('launch-producer'),lead=findSpecialist('release-distribution-lead');
  for(const [request,pick,focus,second] of [
    ['The film clip plays privately, but the web demo crashes at startup.', 'Film', /QA retest[^]+target browser/u,/editor/u],
    ['Our poster has approval. Our Android demo stops responding after a tap.', 'Image', /QA retest[^]+Android device/u,/rights reviewer/u],
    ['The trailer is broken on phones while the demo now runs on handhelds.', 'Handheld', /editor[^]+trailer on the phone/u,/QA retest/u],
    ['We fixed the console demo and it no longer hangs. The trailer has no captions yet.', 'Console', /editor[^]+captions/u,/QA retest/u],
    ['The Steam Deck demo freezes, but the teaser plays.', 'Film', /QA retest[^]+Steam Deck/u,/editor/u],
    ['A handheld demo works. Our clip is missing subtitles.', 'Handheld', /editor[^]+subtitles/u,/QA retest/u]
  ]){
    for(const role of [producer,lead]){
      const review=releaseGuard(role,request+' What is your next move?');
      const reply=review.read(JSON.stringify({first:pick}));
      for(const answer of [reply,review.fallback]){
        assert.match(answer,focus,request);
        assert.ok(answer.search(second)<0||answer.search(focus)<answer.search(second),request);
        assert.doesNotMatch(answer,/still (?:fails|hangs|crashes)|is approved/u);
        if(role===producer)assert.match(answer,/private and unscheduled[^]+undated fallback/u);
        else assert.match(answer,/approval[^]+destination and audience/u);
      }
    }
  }
  const publicCase='Our playable preview freezes on the Steam Deck but the trailer looks fine. Which files can go on the public page?';
  for(const role of [producer,lead]){
    const review=releaseGuard(role,publicCase);
    for(const answer of [review.read('{"first":"Film"}'),review.fallback]){
      assert.match(answer,/Hold public sharing[^]+Handheld ·[^]+Film ·[^]+approval/u);
    }
  }
});

test('when a problem is fixed, conditional or shared, preserve the model’s ordering and check both items',()=>{
  const lead=findSpecialist('release-distribution-lead');
  for(const question of [
    'The web demo no longer crashes and the trailer plays.',
    'The web demo crash is fixed. The trailer looks good.',
    'The web demo has never frozen. The trailer is ready.',
    'The web demo crashes and our trailer is broken.',
    'If the web demo crashes, we still have the trailer.',
    'The web demo does not freeze. We have a trailer.',
    'Both the web demo and trailer freeze.'
  ]){
    const review=releaseGuard(lead,question+' How should we proceed?');
    assert.match(review.read('{"first":"Film"}'),/^Trailer ·[^]+Demo ·/u,question);
    assert.match(review.read('{"first":"Browser"}'),/^Demo ·[^]+Trailer ·/u,question);
  }
});

test('a public request keeps both promotional and playable checks despite an unknown schedule',()=>{
  const lead=findSpecialist('release-distribution-lead');
  const producer=findSpecialist('launch-producer');
  for(const [target,kind] of [['portable console','Handheld'],['Steam Deck','Handheld'],['handheld','Handheld'],
    ['Xbox','Console'],['console','Console'],['target device','Playable']]){
    const question='The trailer looks good but the demo freezes on the '+target+'. We have no public date. Can we post the trailer?';
    for(const role of [lead,producer]){
      const result=releaseGuard(role,question);
      assert.deepEqual(result.format.properties.first.enum,['Film',kind]);
      const answer=result.read(JSON.stringify({first:kind}));
      assert.ok(answer.indexOf(kind+' ·')<answer.indexOf('Film ·'));
      assert.match(answer,/Hold public sharing[^]+creator’s approval[^]+destination and audience/u);
      assert.equal(answer.includes('undated fallback'),role===producer);
      assert.equal(releaseGuard(role,question,undefined,{limit:1}).fallback,'Hold.');
    }
  }
  const question='We have no public date. The teaser is ready. Can I share the demo?';
  assert.ok(releaseGuard(lead,question).format);
  const still='We have no public launch date. The poster is ready. May I publish it?';
  assert.deepEqual(releaseGuard(lead,still).format.properties.first.enum,['Image']);
  assert.deepEqual(releaseGuard(lead,'Can we post the trailer publicly if it plays on a handheld?').format.properties.first.enum,['Film']);
  assert.deepEqual(releaseGuard(lead,'Our trailer is playable on a handheld. Can it go on the public page?').format.properties.first.enum,['Film']);
});

test('delivery reviews ask for the requested picture or layout evidence, preserving mixed questions',async t=>{
  const {ask,calls,thread}=await room(t);
  const movie='film-delivery-specialist', mobile='ios-release-specialist';
  const picture='Dialogue is in sync. How should I check the dark tones in the export?';
  const layout='A save works. How do I measure the toolbar under the home indicator on the tablet?';
  const offTopic='Measure audio drift at the timestamps in the file.';
  const visual='Match the original master and decoded export on one display and compare the same shadow steps.';
  assert.equal((await ask(movie,picture,offTopic,visual)).answer,visual);
  assert.equal(calls.length,2);
  assert.ok(!JSON.stringify(calls[1]).includes(offTopic));
  const irrelevant='Relaunch and compare saved progress.';
  const answer=(await ask(mobile,layout,irrelevant,irrelevant)).answer;
  assert.match(answer,/physical device[^]+safe insets[^]+activate/u);
  assert.ok(!JSON.stringify(thread(mobile)).includes(irrelevant));
  for(const [id,q,unrelated] of [
    [movie,picture+' Also check audio drift.',offTopic],
    [mobile,layout+' Include the save interruption test.',irrelevant]
  ]){
    const role=findSpecialist(id);
    assert.equal(releaseGuard(role,q).check(unrelated),undefined);
    assert.equal(releaseGuard(role,q,undefined,{brief:'Compare both effects.'}).check(unrelated),undefined);
  }
});

test('publication milestones leave a separate private test with the specialist',()=>{
  const steam=findSpecialist('steam-release-specialist');
  for(const question of [
    'The poster is ready. Before the announcement, how should QA verify our Steam build?',
    'The key art is ready. How do I test a private update ahead of a public launch?',
    'The store listing is ready. What can we measure before announcing?',
    'Before a public announcement, how should we check a clean install and a save from the previous branch?'
  ]){
    const qa=releaseGuard(steam,question);
    assert.equal(qa.format,undefined,question);
    assert.equal(qa.allowFirstCheck,true);
    assert.ok(qa.check('Publish the package now.'));
    assert.ok(qa.check('Record the signing key with it.'));
    assert.equal(qa.check('Launch the private build through Steam. Check a disposable save after updating.'),undefined);
  }
  for(const question of [
    'Before an announcement, can we upload the build and how should QA test it?',
    'Before an announcement, can we publish this publicly?',
    'The art is ready. How should we verify the build before launch and can we publish it?',
    'The build is ready. How can QA test it before any announcement? Can we post it?',
    'The art is ready. How should we verify permission before an announcement?',
    'Before any announcement, which approved images may go on the website?'
  ])assert.ok(releaseGuard(steam,question).format?.properties.first,question);
});
