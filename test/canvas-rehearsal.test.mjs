import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {studio} from './fixtures/scene-studio.mjs';
import {rehearsalSource} from '../src/canvas-brief.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const pitch='A fast platformer with high jumps, and a 6 second anime film with two actors in a courtyard at night. Push in and end on a close-up. Leave this message private.';
const newBrief=(store,p,brief=pitch)=>{
  const id=randomUUID();
  store.postBrief(p,{id,brief});
  return id;
};


test('first Canvas line stays editable and private until an explicit post, including on phone and scoped teams',{skip:!chrome,timeout:60000},async t=>{
  const {tmpdir}=await import('node:os');
  const {specialistConsultant:agent}=await import('../src/specialist-roster.mjs');
  const {chromium}=await import('playwright-core');
  const {origin,p:book,store,accessKey}=await studio(t,{runner:{validateTask(){},listAgents:async()=>[agent]}});
  const make=media=>store.createProject({title:media+' test',description:'First day',creator:'Studio',media});
  const game=make('game'),movie=make('film');
  store.missions.saveScope(game,{workspace:tmpdir(),mode:'yolo',agentIds:[agent.id],actions:['plan']});
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ctx=await browser.newContext({viewport:{width:320,height:720},hasTouch:true,isMobile:true});
  await ctx.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{origin}});
  ctx.setDefaultTimeout(9600);
  const page=await ctx.newPage(),errors=[],writes=[];
  ctx.on('weberror',e=>errors.push(e.error().message));
  ctx.on('request',r=>{if(r.method()!=='GET'||!r.url().startsWith(origin))writes.push(r.url())});
  const url=p=>origin+'/studio/projects/'+p+'/canvas';
  const q=s=>page.locator(s),tap=s=>q(s).tap(),box=q('#lc-text'),preview=q('[data-post-preview]');
  const chosen=()=>q('[data-format][aria-pressed=true]').getAttribute('data-format');
  const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  await page.goto(url(book));
  await tap('[data-write]');
  assert.equal(await chosen(),'story');
  assert.equal(await preview.isVisible(),false);
  assert.equal(await box.evaluate(el=>document.activeElement===el),true);
  assert.ok(await fits());
  await page.goto(url(game));
  await preview.waitFor();
  assert.equal(await chosen(),'game');
  await tap('[data-address]');
  await tap('.lc-picker[open] [data-member=main-studio-agent]');
  await tap('.lc-picker[open] [data-apply]');
  await tap('[data-use-example]');
  assert.equal(await box.inputValue(),'');
  assert.equal(await preview.isVisible(),false);
  await box.fill('A private draft.');
  await preview.evaluate(el=>el.form.requestSubmit(el));
  await q('[data-result]').getByText(/Only a new project brief/).waitFor();
  await tap('[data-clear-team]');
  await tap('[data-format=film]');
  await tap('[data-use-example]');
  assert.equal(await box.inputValue(),'A private draft.');
  await box.fill('');
  await tap('[data-format=game]');
  await tap('[data-use-example]');
  assert.match(await box.inputValue(),/stealth/);
  assert.ok(await fits());
  assert.deepEqual(writes,[]);
  await preview.tap();
  await q('[data-first-view] iframe').waitFor();
  assert.equal(await q('[data-pick-level]').inputValue(),'stealth');
  assert.equal(await preview.isVisible(),false);
  assert.equal(store.missions.list(game).length,0);
  await tap('[data-brief-back]');
  assert.equal(await q('[data-opening]').count(),0);
  await page.setViewportSize({width:1246,height:800});
  await page.goto(url(movie));
  assert.equal(await chosen(),'film');
  await tap('[data-format=choice]');
  await tap('[data-use-example]');
  assert.match(await box.inputValue(),/playable film/);
  await box.fill('A six second film. Push in on an empty courtyard.');
  await preview.tap();
  await q('[data-first-play] input').waitFor();
  assert.equal(store.latestStandaloneBrief(movie).body,'A six second film. Push in on an empty courtyard.');
  assert.deepEqual(writes,[url(game),url(movie)]);
  assert.deepEqual(errors,[]);
});

test('only a distinct part of a multi-format pitch is suggested, and text positions stay exact',()=>{
  const id=randomUUID();
  const pick=(body,type,token=id)=>rehearsalSource({latestStandaloneBrief:()=>({body,id})},'p',token,type).text;
  assert.equal(pick(pitch,'game'),'A fast platformer with high jumps');
  assert.equal(pick(pitch,'film'),pitch.slice(pitch.indexOf('a 6 second')));
  assert.equal(pick('Game. Film. A second game.','game'),'Game. Film. A second game.');
  const mixed='A film about a game at night';
  assert.equal(pick(mixed,'film'),mixed);
  const pairs='A 🌗 diptych.\r\nA second line.';
  assert.equal(pick(pairs,'game',id+'.2.4'),'🌗');
  assert.equal(pick(pairs,'game',id+'.14.22'),'A second');
  for(const tail of ['.0.3','.3.5','.1.2','.2.2','.1.500','.0.-1','.2.7.extra'])
    assert.throws(()=>pick(pairs,'game',id+tail),/brief changed/);
});

test('private rehearsals carry settings, keep fixed player policy and expire on another brief',async t=>{
  const {p,other,send,store}=await studio(t),id=newBrief(store,p);
  const path='/studio/projects/'+p+'/canvas/rehearse?brief='+id;
  assert.notEqual((await send(path+'&type=film',null,false)).status,200);
  assert.equal((await send(path.replace(p,other)+'&type=film')).status,409);
  for(const suffix of ['&type=player','&type=film&genre=scroll','&type=game&genre=no','&type=game&extra=1',
    '&type=player&genre=scroll&genre=voxel','&type=unknown'])
    assert.equal((await send(path+suffix)).status,400,suffix);
  assert.equal((await send(path+'&type=game',{id})).status,405);
  const game=await (await send(path+'&type=game')).json();
  const film=await (await send(path+'&type=film')).json();
  assert.equal(game.genre,'scroll');
  assert.equal(game.range.end,33);
  assert.equal(film.figures.length,2);
  assert.notEqual(film.figures[0].motion,'jump');
  assert.equal(film.plan.shots.reduce((sum,s)=>sum+s.frames,0),144);
  const target=path+'.0.33&type=player&genre=scroll';
  const frame=await send(target);
  assert.equal(frame.status,200);
  assert.match(frame.headers.get('cache-control'),/no-store/);
  const csp=frame.headers.get('content-security-policy');
  for(const rule of ["frame-ancestors 'self'","default-src 'none'","script-src 'sha256-","style-src 'sha256-","sandbox allow-scripts"])
    assert.ok(csp.includes(rule),rule);
  assert.doesNotMatch(csp,/allow-same-origin|unsafe-|connect-src/);
  for(const text of [JSON.stringify(game),JSON.stringify(film),await frame.text()]){
    assert.ok(!text.includes('Leave this message')&&!text.includes('fast platformer')&&!text.includes(id));
  }
  newBrief(store,p,'A replacement film.');
  for(const url of [target,path+'&type=film','/studio/projects/'+p+'/film-stage?rehearsal='+id,
    '/studio/projects/'+p+'/levels?rehearsal='+id+'&genre=scroll'])assert.equal((await send(url)).status,409);
  assert.equal(store.missions.list(p).length,0);
});

test('private Canvas keeps chat and the selected passage while opening a real game and a staged film',{skip:!chrome,timeout:75000},async t=>{
  const {chromium}=await import('playwright-core');
  const {origin,p,store,accessKey}=await studio(t);
  newBrief(store,p);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ctx=await browser.newContext({viewport:{width:360,height:812},hasTouch:true,isMobile:true});
  await ctx.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{origin}});
  ctx.setDefaultTimeout(9700);
  const page=await ctx.newPage(),errors=[],writes=[];
  ctx.on('weberror',e=>errors.push(e.error().message));
  ctx.on('request',r=>{if(r.method()!=='GET'||!r.url().startsWith(origin))writes.push(r.url())});
  await page.goto(origin+'/studio/projects/'+p+'/canvas');
  const desk=page.locator('[data-first-desk]'),chat=page.locator('#lc-text');
  const start=type=>page.locator('[data-rehearse='+type+']').tap();
  const close=()=>desk.locator('[data-brief-back]').tap();
  const openEditor=async()=>{
    const [tab]=await Promise.all([ctx.waitForEvent('page'),desk.locator('[data-open-editor]').tap()]);
    await tab.waitForLoadState('domcontentloaded');
    assert.equal(await tab.evaluate(()=>window.opener),null);
    assert.doesNotMatch(tab.url(),/fast|actors|private/);
    return tab;
  };
  await chat.fill('My unfinished direction.');
  await start('film');
  const clock=desk.locator('input[type=range]');
  await clock.waitFor();
  assert.equal(await clock.getAttribute('max'),'144');
  const image=desk.locator('canvas'),initial=await image.evaluate(el=>el.toDataURL());
  await clock.press('End');
  assert.notEqual(await image.evaluate(el=>el.toDataURL()),initial);
  assert.match(await desk.locator('output').innerText(),/144 \/ 144/);
  const shot=await openEditor();
  const stage=shot.locator('[data-film-stage]:not([inert])');
  await stage.waitFor();
  const setup=await stage.evaluate(el=>JSON.parse(el.dataset.filmStage));
  assert.equal(setup.plan.set,'nightcourt');
  assert.equal(setup.plan.shots[0].move,'in');
  assert.equal(setup.plan.shots.at(-1).size,'close');
  assert.equal(await shot.locator('[data-fs-time]').getAttribute('max'),'144');
  await shot.close();
  await page.bringToFront();
  await close();
  await start('game');
  const game=page.frameLocator('[data-first-view] iframe');
  const player=game.locator('[data-lv-game]:not([inert])');
  await player.waitFor();
  assert.equal(await player.evaluate(el=>JSON.parse(el.dataset.lvGame).level.rise),4.5);
  await game.locator('[data-lv-pause]').tap();
  await desk.locator('summary').tap();
  assert.equal(await desk.locator('blockquote').textContent(),'A fast platformer with high jumps');
  await desk.locator('textarea').evaluate(el=>el.setSelectionRange(0,17));
  await desk.locator('[data-use-part]').tap();
  await player.waitFor();
  assert.equal(await player.evaluate(el=>JSON.parse(el.dataset.lvGame).level.rise),3.5);
  const level=await openEditor();
  await level.locator('[data-lv-game]:not([inert])').waitFor();
  assert.equal(await level.locator('[data-lv-setting=rise]').inputValue(),'3.5');
  assert.equal(await level.locator('[data-lv-setting=pace]').inputValue(),'9');
  await level.close();
  await page.bringToFront();
  await desk.locator('summary').tap();
  await desk.locator('[data-use-all]').tap();
  await player.waitFor();
  assert.equal(await player.evaluate(el=>JSON.parse(el.dataset.lvGame).level.theme),'Moonrise');
  for(const genre of ['life','quest','stealth','voxel','shooter']){
    await desk.locator('select').selectOption(genre);
    await player.waitFor();
    assert.equal(await player.evaluate(el=>JSON.parse(el.dataset.lvGame).level.genre),genre);
    assert.equal(await player.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await close();
  assert.equal(await chat.inputValue(),'My unfinished direction.');
  assert.equal(await desk.locator('iframe,canvas').count(),0);
  assert.equal(store.missions.list(p).length,0);
  assert.deepEqual(errors,[]);
  assert.deepEqual(writes,[]);
});
