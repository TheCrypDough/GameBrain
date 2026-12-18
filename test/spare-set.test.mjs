import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { spareClock, rate, length, first, cutoff, shot, subtitle, pulse, line } from '../src/cast/spare-clock.mjs';
import { crew, practiceNote, readTake, resultLine, takeCode } from '../src/cast/spare-notes.mjs';
import { spareSound, sampleRate } from '../src/cast/spare-sound.mjs';
import { findSpecialist, specialistConsultant } from '../src/specialist-roster.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createStudioServer } from '../src/studio-server.mjs';

const at=n=>n*1000/rate;
const role='playable-film-assembly-specialist';
const qa='test-engineer';

test('every legal frame offers exactly one optional turn and enough time to read the answering set',()=>{
  const clock=spareClock();
  assert.deepEqual([first,cutoff,line,pulse,length,rate],[96,192,60,254,336,24]);
  for(const cut of [true,false])for(const action of ['stay','turn'])for(let i=first;i<cutoff;i++) {
    clock.start('play',0);
    assert.equal(clock.choose(action,at(first-1)).outcome,null);
    const state=clock.choose(action,at(i));
    assert.deepEqual(state.outcome,{action,at:i});
    assert.equal(shot(i,state.outcome,cut).view,0);
    const final=clock.choose(action==='stay'?'turn':'stay',at(length));
    assert.deepEqual(final.outcome,{action,at:i});
    assert.equal(final.phase,'ended');
    assert.equal(shot(pulse-12,final.outcome,cut).view,Number(action==='turn'));
    const code=takeCode(final,cut,false);
    assert.deepEqual(readTake(code),{action,at:i,cut,unlimited:false,muted:false});
  }
  for (const when of [cutoff,cutoff+1,length]) {
    clock.start('play',0);
    assert.deepEqual(clock.choose('turn',at(when)).outcome,{action:'timeout',at:cutoff});
    assert.equal(takeCode(clock.state(at(length)),false,false),'spare1-timeout');
  }
  clock.start('watch',0,true);
  assert.equal(clock.choose('turn',at(first)).outcome,null);
  assert.equal(takeCode(clock.state(at(length)),true,true),'spare1-watch-cut-mute');
  assert.equal(clock.reset().outcome,null);
});

test('pause and an untimed hold stop the clock without stealing a choice or replaying the call',()=>{
  const c=spareClock();
  c.start('play',0);
  c.pause(at(136));
  assert.equal(c.choose('turn',at(400)).outcome,null);
  assert.equal(c.resume(at(450)).frame,136);
  assert.deepEqual(c.choose('stay',at(505)).outcome,{action:'stay',at:191});
  c.start('play',0,true);
  const hold=c.state(at(3000));
  assert.equal(hold.frame,191);
  assert.equal(hold.phase,'holding');
  assert.equal(takeCode(hold,false,false),undefined);
  assert.deepEqual(c.state(at(6000)),hold);
  assert.deepEqual(c.choose('turn',at(6100)).outcome,{action:'turn',at:191});
  assert.equal(c.state(at(6101)).frame,192);
  const take=takeCode(c.state(at(6400)),false,false);
  assert.equal(resultLine(readTake(take)),'Turned around · Frame 191');
  assert.match(practiceNote(take,qa),/hold lasts/u);
  assert.doesNotMatch(practiceNote(take,qa),/delayed timer/u);
  assert.match(practiceNote('spare1-timeout',qa),/delayed timer/u);
});

test('the same stereo take and spoken cue survive every version, with separate captions for the two views',async()=>{
  const bytes=await readFile(new URL('../src/cast/spare-wait.wav',import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),
    'cb146d8c9476aaab84282e4fcc12678080d0336f4ea15b0f464a8949e3ae28e1');
  const tracks=spareSound(bytes);
  assert.deepEqual(spareSound(bytes),tracks);
  assert.throws(()=>spareSound(bytes.subarray(1)));
  assert.equal(tracks.length,2);
  for(const channel of tracks){
    assert.equal(channel.length,sampleRate*length/rate);
    assert.ok(channel.every(v=>Number.isFinite(v)&&Math.abs(v)<1));
    for(const f of [line,pulse,pulse+7]){
      const start=f*sampleRate/rate;
      assert.ok(channel.slice(start,start+4*sampleRate/rate).some(v=>Math.abs(v)>.07));
    }
  }
  assert.match(subtitle(line,false),/Wait/u);
  assert.equal(subtitle(line,true),subtitle(line,false));
  assert.doesNotMatch(subtitle(pulse,false),/second set/u);
  assert.match(subtitle(pulse,true),/second set/u);
});

test('eight different crew questions are built from bounded practice settings, never arbitrary fragments',()=>{
  const notes=crew.map(([id,name])=>{
    assert.equal(name,findSpecialist(id).name);
    const question=practiceNote('spare1-stay-188-cut',id);
    assert.match(question,/Practice only.*24 fps/su);
    assert.match(question,/no viewer observations/u);
    assert.match(question,/Stayed at the window · Frame 188/u);
    return question;
  });
  assert.equal(new Set(notes).size,8);
  for(const s of [null,{},'spare1-turn-95','spare1-turn-192','spare1-stay-123-x','spare1-stay-0100',
    'spare1-timeout-hold','spare1-watch-hold','spare1-watch&secret=1','spare1-turn-107\n','spare1-stay-123<script>']) {
    assert.equal(readTake(s),undefined);
    assert.equal(practiceNote(s,qa),undefined);
  }
  assert.equal(practiceNote('spare1-watch','other'),undefined);
});

async function setup(t){
  const store=openStudio(':memory:');
  const key=randomUUID();
  const root=await realpath(await mkdtemp(join(tmpdir(),'gamebrain-spare-practice-')));
  const app=createStudioServer({store,accessKey:key}).listen(0,'127.0.0.1');
  t.after(async()=>{
    await new Promise(resolve=>app.close(resolve));
    store.close();
    await rm(root,{recursive:true,force:true,maxRetries:3});
  });
  await once(app,'listening');
  const origin='http://127.0.0.1:'+app.address().port;
  const project=store.createProject({title:'Private harbor',creator:'Sealed record',description:'Unreleased.',media:'film'});
  const team=origin+'/studio/projects/'+project+'/team/';
  const login=await fetch(origin+'/studio/sign-in',{method:'POST',redirect:'manual',
    headers:{Origin:origin},body:new URLSearchParams({key})});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  return {store,root,origin,project,cookie,team};
}

test('a rehearsal is private and a fresh download carries no project, crew draft or access data',async t=>{
  const {team,cookie,origin,project}=await setup(t);
  const url=team+role+'/spare-set';
  const headers={cookie,Origin:origin};
  assert.equal((await fetch(url,{redirect:'manual'})).status,303);
  const rehearsal=await fetch(url,{headers});
  assert.equal(rehearsal.status,200);
  const page=await rehearsal.text();
  assert.match(page,/Allow Plan/u);
  assert.ok(!page.includes('id="draft"'));
  assert.equal((await fetch(team+'editor/spare-set',{headers})).status,404);
  assert.equal((await fetch(url,{method:'POST',headers,body:new URLSearchParams()})).status,405);
  const endpoint=origin+'/studio/spare-set';
  const post=fields=>fetch(endpoint,{method:'POST',headers,body:new URLSearchParams(fields)});
  assert.equal((await post({message:'secret'})).status,400);
  const file=await post({});
  assert.equal(file.status,200);
  assert.equal(file.headers.get('content-disposition'),'attachment; filename="the-spare-set.html"');
  const html=await file.text();
  assert.match(html,/Content-Security-Policy/u);
  assert.match(html,/third-party-licenses/u);
  assert.doesNotMatch(html,/data-team=|\/studio\/projects\/|Private harbor|Sealed record|src="\/cast\/|<form/u);
  assert.ok(!html.includes(project)&&!html.includes(cookie.split('=')[1]));
});

const web={skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:90000};

test('play a downloaded cut without any network, prepare a private crew question without sending it',web,async t=>{
  const { chromium }=await import('playwright-core');
  const { team,project,origin,root,store,cookie }=await setup(t);
  const [name,value]=cookie.split('=');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,
    chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  context.setDefaultTimeout(10000);
  await context.addCookies([{name,value,url:origin}]);
  // Only the test supplies a controllable clock. Leave rAF, rendering, audio,
  // event handlers, Markdown skills and the specialist composer unmodified.
  await context.addInitScript(()=>{
    let ms=0;
    window.advance=amount=>{ms+=amount;};
    Object.defineProperty(performance,'now',{value:()=>ms});
  });
  const page=await context.newPage();
  const errors=[],writes=[],external=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='error'&&!e.text().includes('favicon'))errors.push(e.text().slice(0,160));});
  page.on('request',r=>{
    if(r.method()!=='GET')writes.push(new URL(r.url()).pathname);
    if(new URL(r.url()).origin!==origin&&!r.url().startsWith('file:'))external.push(r.url());
  });
  const step=amount=>page.evaluate(by=>window.advance(by),amount);
  const waitFor=id=>page.locator(id).waitFor({state:'visible'});
  const fit=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  for(const mode of ['mission','yolo']) {
    store.missions.saveScope(project,{workspace:root,mode,agentIds:[specialistConsultant.id],actions:['plan']});
    await page.goto(team+role);
    const link=page.locator('[data-spare-role] a');
    assert.equal(await link.getAttribute('target'),'_blank');
    await page.goto(new URL(await link.getAttribute('href'),page.url()).href);
    await waitFor('#play:enabled');
    assert.equal(await page.locator('#seat').inputValue(),role);
    assert.ok(await fit());
    await page.locator('#play').tap();
    await step(4000);
    await waitFor('#choice');
    await page.keyboard.press('p');
    await waitFor('#pause-label');
    await step(8325);
    await page.keyboard.press('t');
    assert.ok(await page.locator('#choice').isHidden());
    await page.locator('#pause').tap();
    await waitFor('#choice');
    await step(3999);
    await page.locator('#turn').tap();
    await page.keyboard.press('s');
    await step(6001);
    await waitFor('#finish');
    assert.match(await page.locator('#result').innerText(),/Turned around · Frame 191/u);
    assert.match(await page.locator('canvas').getAttribute('aria-label'),/coat/u);
    assert.equal(await page.locator('#debrief').getAttribute('open'),null);
    await page.locator('#debrief > summary').tap();
    await page.locator('#seat').selectOption(qa);
    const note=await page.locator('#note').inputValue();
    assert.equal(note,practiceNote('spare1-turn-191',qa));
    assert.ok(await fit());
    await page.locator('#draft').tap();
    await page.waitForURL(team+qa+'**');
    assert.deepEqual(errors,[]);
    const message=page.locator('#ask-specialist textarea[name="message"]');
    await page.waitForFunction(()=>document.querySelector('#ask-specialist textarea[name="message"]')?.value);
    assert.equal(page.url(),team+qa);
    assert.equal(await message.inputValue(),note);
    await message.fill('A private note in progress');
    await page.evaluate(()=>{location.hash='spare1-timeout';});
    await page.waitForFunction(()=>!location.hash);
    assert.equal(await message.inputValue(),'A private note in progress');
    await message.fill('');
    await page.goto(team+qa+'#spare1-turn-192');
    assert.equal(await message.inputValue(),'');
    assert.ok(await fit());
  }
  assert.deepEqual(writes,[]);
  assert.deepEqual(store.missions.list(project),[]);
  await page.goto(team+qa+'/spare-set');
  const pending=page.waitForEvent('download');
  await page.getByRole('button',{name:'Download offline scene'}).tap();
  const download=await pending;
  const file=join(root,download.suggestedFilename());
  await download.saveAs(file);
  assert.deepEqual(writes,['/studio/spare-set']);
  await context.setOffline(true);
  await page.setViewportSize({width:1024,height:576});
  await page.goto(pathToFileURL(file).href);
  await waitFor('#watch:enabled');
  assert.equal(await page.locator('form,#draft').count(),0);
  assert.ok(await page.locator('#play').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight));
  await page.locator('#watch').click();
  await step(2500);
  await page.waitForFunction(()=>document.querySelector('#caption').textContent.includes('Wait'));
  await step(2500);
  await page.keyboard.press('t');
  await step(9000);
  await waitFor('#finish');
  assert.match(await page.locator('#result').innerText(),/Watch · Window/u);
  await page.locator('#replay').click();
  await step(5000);
  await waitFor('#choice');
  // A late press arrives before the browser dispatches the next frame.
  await page.evaluate(()=>{window.advance(3000);document.getElementById('turn').click();});
  await step(6000);
  await waitFor('#finish');
  assert.match(await page.locator('#result').innerText(),/Time ran out/u);
  assert.doesNotMatch(await page.locator('canvas').getAttribute('aria-label'),/coat/u);
  await page.locator('#unlimited').check();
  await page.locator('#cut').check();
  await page.locator('#sound').click();
  await page.locator('#replay').click();
  await step(16000);
  await waitFor('#hold-label');
  await page.keyboard.press('s');
  await step(6100);
  await waitFor('#finish');
  assert.match(await page.locator('#result').innerText(),/Stayed at the window · Frame 191/u);
  assert.match(await page.locator('#note').inputValue(),/Sound off at the end/u);
  assert.deepEqual(external,[]);
  assert.deepEqual(errors,[]);
  assert.deepEqual(store.missions.list(project),[]);
  await context.close();
});
