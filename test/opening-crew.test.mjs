import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {drawnStart} from '../src/cels/pitch.mjs';
import {stageStart} from '../src/figure/pitch.mjs';
import {openingCrew,openingStarts} from '../src/workspace/opening-crew.mjs';
import {levelStart} from '../src/levels/pitch.mjs';
import {suggest} from '../src/workspace/suggest.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import {findSpecialist} from '../src/specialist-roster.mjs';
import {technicalStarts} from '../src/workspace/technical-crews.mjs';

test('technical checks use the requested engines and devices without replacing genre seats',()=>{
  const technical=brief=>technicalStarts(brief,'content',openingStarts(brief,'content'));
  const ids=brief=>technical(brief).flatMap(row=>row.members.map(m=>m.id));
  const online='Build an MMORPG in Unreal 5.9 for Steam, PC and Android';
  const [crew]=technical(online);
  assert.equal(crew.leadId,'engineering-lead');
  assert.equal(openingCrew(online,'content').members[0].id,'mmorpg-specialist');
  assert.deepEqual(ids(online),['unreal-specialist','steam-release-specialist','android-release-specialist',
    'desktop-release-specialist','documentation-researcher','test-engineer']);
  assert.deepEqual(ids('Make a side-scroller in Godot 4.8 for mobile Android and iOS').slice(0,3),
    ['godot-specialist','android-release-specialist','ios-release-specialist']);
  assert.deepEqual(ids('An RPG in our private engine for Omarchy').slice(0,2),
    ['custom-engine-specialist','linux-release-specialist']);
  assert.deepEqual(ids('Make an AR experience in Three.js for iOS').slice(0,2),['three-js-specialist','ios-release-specialist']);
  const many=technical('A platformer in Unity for iOS Android Steam Windows Linux macOS PlayStation 5 Xbox Switch 2 and web.');
  assert.equal(many.length,2);
  assert.ok(many.every(team=>team.members.length<=6&&team.members.length>=2&&team.members.every(m=>m.job&&m.name)));
  assert.equal(many.flatMap(c=>c.members).filter(m=>m.id.endsWith('-release-specialist')).length,10);
  assert.equal(many[1].leadId,'release-distribution-lead');
  for(const body of ['A game about an android using a steam engine.','A game about two sisters fighting for unity.',
    'A game where you switch weapons and open the windows.','A cartoon film about a platformer on Android.']){
    assert.equal(technical(body).length,0,body);
    assert.ok(openingCrew(body,'content').members.every(m=>!/^(android|steam|unity|nintendo-switch|windows)-/u.test(m.id)),body);
  }
  assert.ok(!ids('An RPG made in Godot for Linux. No Android.').includes('android-release-specialist'));
  const except='Make an RPG in Godot for Linux. Do not involve the Engineering Lead or Project Lead';
  assert.equal(technical(except+'.')[0].leadId,'producer-coordinator');
  assert.equal(technical(except+' or Producer.').length,0);
});

test('each engine and platform named alongside a genre has a specialist in reach',()=>{
  for(const [id,job] of workflows){
    if(!['Engines','Platforms'].includes(job.group))continue;
    const product=findSpecialist(id).name.replace(/(?: Release)? Specialist$/u,'');
    const brief='A side-scroller '+(job.group==='Engines'?'using ':'for ')+product+'.';
    const starts=openingStarts(brief,'content');
    const all=[...starts,...technicalStarts(brief,'content',starts)];
    assert.ok(all.some(team=>team.members.some(person=>person.id===id)),brief);
  }
});

test('a creative starting point keeps technical and release crews in reach',()=>{
  for(const [brief,key,extra] of [
    ['A cartoon platformer in Godot for Steam.','scroll','godot-specialist'],
    ['Make a fantasy MMORPG. Release on Android.','online','android-release-specialist'],
    ['A playable film in Unreal where the player can skip ahead.','play','unreal-specialist'],
    ['A film and a game in a shared world.','lore'],
    ['Not a platformer. Make a stealth game in Godot.','stealth','godot-specialist'],
    ['An anime about a shy gull.','cel'],
    ['A 3D animated short with a chase.','staging'],
    ['A stop motion short filmed on a desk.','miniature'],
    ['An anime short about a game at 12 fps.','cel'],
    ['A short animated scene with two cartoon characters. A Godot platformer on Android. Cut a trailer.','duet'],
    ['Create a stealth game and a silent trailer.','stealth','campaign'],
    ['A book, game and film about a city.','adaptation'],
    ['A story about hearing my voice in an empty room.','fiction'],
    ['An ad for a stealth game.','campaign']
  ]){
    const idea=openingCrew(brief,'content');
    assert.equal(idea.key,key,brief);
    if(extra)assert.ok(idea.extras.includes(extra),brief);
    assert.ok(idea.members.length>0);
    assert.equal(idea.members.length,suggest(brief,'content',idea.keepTeam?null:key).jobs.length);
  }
  const combined=openingCrew('Create a stealth game and a silent trailer.','content');
  assert.ok(combined.extras.includes('trailer')&&combined.extras.includes('campaign'));
  const game=openingCrew('Create a stealth game without a trailer.','content');
  assert.ok(!game.extras.includes('campaign')&&!game.extras.includes('trailer'));
  const long='Make a platformer about a sunken town. '+'Old buildings. '.repeat(45);
  assert.equal(openingCrew(long,'content').excerpt,true);
  assert.throws(()=>suggest(long,'content',null),/420/);
});

test('the first choice matches the medium and keeps a private start for the other pieces',()=>{
  const options=body=>openingStarts(body,'content').map(o=>o.key);
  assert.deepEqual(options('A book, an anime film and a game. Market it from day one.'),
    ['adaptation','fiction','cel','design','takeover','launch']);
  assert.deepEqual(options('Marketing for my game'),['launch','design']);
  assert.ok(!options('A platformer in a fish market.').includes('launch'));
  assert.ok(!options('A film. No marketing.').includes('launch'));
  const body='A game and an animated film about a city. Make it an anime adventure with a playable opening. Launch a teaser.';
  assert.deepEqual(options(body),['takeover','design','cel','trailer']);
  assert.deepEqual(options('A standalone film and a separate platformer.'),['board','scroll']);
  assert.deepEqual(options('A documentary about a platformer.'),['board']);
  assert.deepEqual(options('A film about an RPG.'),['board']);
  assert.deepEqual(options('An ad for a stealth game.'),['campaign']);
  assert.deepEqual(options('A movie and a game in one world.'),['lore','board','design','takeover']);
  assert.deepEqual(options('A book. A separate film. A separate game.'),['fiction','board','design']);
  assert.deepEqual(options('A game, a book and a film. Keep the projects separate.'),['design','fiction','board']);
  assert.deepEqual(options('A book, an anime film and a game.'),['adaptation','fiction','cel','design','takeover']);
  assert.equal(options('A film and a game. '+'A new location. '.repeat(30)).length,1);
  assert.equal(levelStart({body:'A 3D animated short and a stealth game in a museum.'},'content').genre,'stealth');
  assert.match(drawnStart({body},'content').review,/job=cel/);
  const duet=drawnStart({body:'A short animated scene with two cartoon characters. A Godot platformer on Android.'},'content');
  assert.equal(duet.review,'workspace?idea=1');
  assert.equal(suggest('A short animated scene with two cartoon characters. A Godot platformer on Android.','content',null).key,'duet');
  const idea={body:'A book, an anime film and a game.'};
  assert.throws(()=>stageStart(idea,'content','1'),/Choose a film/);
  assert.throws(()=>stageStart(idea,'content','unlisted'),/Choose a film/);
  assert.match(stageStart(idea,'content','takeover').review,/job=takeover/);
});

test('named controls can start levels without releasing any words from the original pitch',()=>{
  for(const [body,genre,changes] of [
    ['For River. Create a cozy life simulation game in a rooftop bakery. Meet at noon.','life',{home:'Skyline',first:'Host',hour:12,goal:2}],
    ['For River. No shooter. Build a forgiving platformer on moonlit islands.','scroll',{theme:'Moonrise',route:'Islands',edge:8}],
    ['For River. Design a first person shooter on a bridge at dusk with no fast targets.','shooter',{theme:'Sundown',route:'Causeway',motion:'Drift'}],
    ['For River. Not a shooter or an airport. Make a stealth game in a museum.','stealth',{route:'Gallery'}],
    ['For River. Build a stealth game inside a museum with one guard.','stealth',{route:'Gallery',guards:'One'}]
  ]){
    const got=levelStart({body},'content');
    assert.equal(got.genre,genre);
    for(const [k,v] of Object.entries(changes))assert.equal(got.data[k],v,k);
    assert.ok(!JSON.stringify(got).includes('River'));
    if(genre==='scroll')assert.ok(!openingCrew(body,'content').extras.includes('shooter'));
  }
  assert.throws(()=>levelStart({body:'A story about going home.'},'content'),/Choose a level/);
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('start a suggested crew, review a different one and open a level with the idea still private',
  {skip:!browser,timeout:70000},async t=>{
  const s=openStudio(':memory:'),key=randomUUID();
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  t.after(()=>{server.closeAllConnections();server.close();s.close();});
  const brief='Create a 2D platformer for Godot. Use moonlit islands. Never include the private name <Alex> in the game.';
  const p=s.exploreIdea({requestId:randomUUID(),brief});
  const base=origin+'/studio/projects/'+p;
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>app.close());
  const page=await app.newPage({acceptDownloads:true,hasTouch:true,viewport:{width:375,height:812}});
  page.setDefaultTimeout(17000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.context().addCookies([{name,value,url:origin}]);
  await page.goto(base+'/idea');
  const start=page.locator('[data-idea-team]');
  assert.match(await start.innerText(),/platform/i);
  await start.locator('summary').click();
  assert.match(await start.innerText(),/Physics Engineer/);
  await start.locator('[data-idea-crew]').tap();
  await page.locator('[data-ws-save]').waitFor();
  const field=page.locator('#ws-intent');
  assert.equal(await field.inputValue(),brief);
  assert.equal(await page.locator('[data-workspace]').getAttribute('data-ws-job'),'scroll');
  const chosen=await page.locator('[data-ws-member]').evaluateAll(fields=>fields.map(f=>f.value));
  assert.ok(chosen.includes('2d-artist')&&chosen.includes('godot-specialist'));
  assert.equal(await field.evaluate(t=>t.getBoundingClientRect().bottom<=t.nextElementSibling.getBoundingClientRect().top),true);
  await page.goto(base+'/idea');
  await start.getByRole('link',{name:/Godot/i}).tap();
  await page.locator('[data-ws-save]').waitFor();
  assert.equal(await page.locator('[data-workspace]').getAttribute('data-ws-job'),'godot-specialist');
  await page.goto(base+'/idea');
  await start.locator('[data-idea-editor]').tap();
  await page.locator('[data-lv-hints]').filter({hasText:'Moonrise'}).waitFor();
  const data=await page.locator('[data-lv-game]').getAttribute('data-lv-game');
  assert.equal(JSON.parse(data).data.route,'Islands');
  assert.ok(!data.includes('Alex'));
  assert.equal(s.studioIdea(p).body,brief);
  assert.equal(s.levels.page(p).rows.length,0);
  assert.equal(s.missions.list(p,5).length,0);
  const headers={cookie:name+'='+value};
  for(const path of ['/levels?idea=0','/levels?idea=1&genre=life','/workspace?idea=1&job=unknown','/workspace?idea=1&person=animator']){
    assert.equal((await fetch(base+path,{headers})).status,400,path);
  }
  const pitch='A game and an animated film about a mountain city. Make it an anime adventure with a playable opening. Launch a short teaser.';
  const city=s.exploreIdea({requestId:randomUUID(),brief:pitch});
  const idea=origin+'/studio/projects/'+city+'/idea';
  await page.setViewportSize({width:320,height:780});
  await page.goto(idea);
  const writes=[];
  page.on('request',r=>{if(r.method()!=='GET'||new URL(r.url()).origin!==origin)writes.push(r);});
  const buttons=page.getByRole('group',{name:'Where to start'});
  assert.equal(await buttons.locator('button').count(),4);
  const rule=page.locator('[name=rule]');
  await rule.fill('Unsaved secret warning.');
  await start.locator('summary').tap();
  for(const [job,target] of [['design','story-lab/moment#opening'],['cel','cels?idea=1'],['trailer','marketing'],['takeover','film-stage?idea=1']]){
    const button=buttons.locator('[data-idea-start="'+job+'"]');
    await button.tap();
    assert.equal(await button.getAttribute('aria-pressed'),'true');
    assert.equal(await buttons.locator('[aria-pressed=true]').count(),1);
    const to=await start.locator('[data-idea-editor]').getAttribute('href');
    const crew=await start.locator('[data-idea-crew]').getAttribute('href');
    assert.equal(to,'/studio/projects/'+city+'/'+target);
    assert.equal((await page.request.get(origin+to)).status(),200,job);
    const draft=await (await page.request.get(origin+crew)).text();
    assert.ok(draft.includes('data-ws-job="'+job+'"'),job);
    assert.ok(!draft.includes('Unsaved secret warning.'));
    assert.equal(await rule.inputValue(),'Unsaved secret warning.');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  }
  assert.ok(await start.locator('details').evaluate(d=>d.open));
  assert.deepEqual(writes,[]);
  assert.equal(s.missions.list(city,5).length,0);
  assert.equal(s.studioIdea(city).body,pitch);
  const duo=s.exploreIdea({requestId:randomUUID(),brief:'A short animated scene with two cartoon characters. A Godot platformer on Android.'});
  const combo='/studio/projects/'+duo+'/';
  for(const dest of ['levels?idea=1','cels?idea=1','film-stage?idea=takeover']){
    assert.equal((await page.request.get(origin+combo+dest)).status(),200,dest);
  }
  assert.equal((await page.request.get(origin+combo+'film-stage?idea=unknown')).status(),400);
  assert.deepEqual(errors,[]);
});
