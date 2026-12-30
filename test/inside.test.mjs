import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {coverage,shot,stageTime} from '../src/figure/stage.mjs';
import {viewpointNotes} from '../src/figure/inside-talk.mjs';
import {defaultFigure} from '../src/figure/recipe.mjs';
import {firstPlay,readPlay,clockFor,startWalk,walkStep,confirmMark} from '../src/figure/inside-rules.mjs';

test('a saved shot hands control to either actor, keeps both exits reachable and returns to precise shots',()=>{
  const plan=coverage(true);
  const game=firstPlay(plan);
  assert.deepEqual(readPlay(game,plan,true),game);
  const clock=stageTime(plan);
  assert.deepEqual(clockFor(game.left,clock),{start:36,end:84});
  assert.deepEqual(clockFor(game.right,clock),{start:84,end:120});
  for(const slot of ['a','b'])for(const side of ['left','right']){
    const original=structuredClone(plan);
    const figure={...defaultFigure,tempo:50,power:50};
    const walk=startWalk({...game,slot},[figure,figure],plan);
    assert.equal(confirmMark(walk,game),false);
    walk.aim=side;
    for(let i=0;i<660;i++){
      walkStep(walk,0,0,1/60);
      assert.ok(Math.hypot(walk.x-walk.partner,walk.z)>=.759);
    }
    assert.equal(walk.side,side);
    assert.equal(confirmMark(walk,game),true);
    assert.equal(confirmMark(walk,game),false);
    const {x,z}=walk;
    for(let i=0;i<400;i++)walkStep(walk,-1,0,1/60);
    assert.deepEqual([walk.done,walk.chosen,walk.x,walk.z],[true,side,x,z]);
    assert.deepEqual(plan,original);
  }
  const single={...coverage(),shots:[shot('a',3)]};
  const short=firstPlay(single);
  assert.equal(clockFor(short.right,stageTime(single)),null);
  for(const change of [{slot:'b'},{at:3},{at:1.2},{left:short.right},{question:' '},{unknown:1},
    {right:{...short.right,first:0,last:1}},{right:{...short.right,gesture:'other'}},{name:'x\nz'}])
    assert.throws(()=>readPlay({...short,...change},single,false));
});

test('the speaker check points to a possible viewpoint change without editing the draft',()=>{
  const talk={name:'Jo',greeting:'Have you seen my sister?',fallback:'No.',choice:'I will help your sister.',
    return:'I lent you my lantern.',gate:'none'};
  const settings={...firstPlay(coverage(true)),talk};
  settings.left.reply='You search for your sister.';
  settings.right.reply='You find Jo’s sister outside.';
  const saved=structuredClone(settings);
  const notes=viewpointNotes(settings);
  assert.deepEqual(notes[0].checks.map(row=>row.side),['left']);
  assert.match(notes[0].text,/my sister.*your sister/u);
  assert.deepEqual(settings,saved);
  settings.talk.choice='I will find my sister.';
  settings.right.reply='You lift your lantern.';
  assert.deepEqual(viewpointNotes(settings).flatMap(n=>n.checks.map(row=>row.side)),[null,'left','right']);
  settings.talk.return='Your sister is back.';
  assert.ok(viewpointNotes(settings).some(n=>n.checks.some(check=>check.field==='return')));
  talk.fallback='I need my signal lamp.';
  talk.return='Your signal lamp can help us find your sister.';
  settings.question='Will you look for your sister?';
  settings.right.reply='You find your sister’s boat.';
  const [family,lamp]=viewpointNotes(settings);
  assert.equal(family.word,'sister');
  assert.deepEqual(family.checks.map(check=>check.target),['player’s promise','return visit','question','left ending','right ending']);
  assert.equal(lamp.word,'signal');
  assert.equal(lamp.checks[0].field,'return');
  delete settings.talk;
  assert.deepEqual(viewpointNotes(settings),[]);
});

test('a promise opens a path on return, with a reachable approach for each actor',()=>{
  const talk={name:'Kit',greeting:'Who goes there?',choice:'I will look.',fallback:'No.',return:'You came back.',gate:'left'};
  const plan=coverage(true),game=firstPlay(plan);
  const check=patch=>readPlay({...game,talk:{...talk,...patch}},plan,true);
  assert.throws(()=>readPlay({...game,talk},plan,false));
  for(const patch of [{gate:'both'},{name:''},{fallback:'bad\nline'},{notes:'private'},{choice:'x'.repeat(301)}])
    assert.throws(()=>check(patch));
  assert.deepEqual(check({}).talk,talk);
  const actors=[defaultFigure,defaultFigure];
  const go=(walk,to)=>{
    walk.aim=to;
    for(let i=0;i<720&&walk.aim;i++){
      walkStep(walk,0,0,1/60);
      assert.ok(Math.hypot(walk.x-walk.partner,walk.z)>=.759,'clearance');
    }
    assert.equal(walk.aim,null);
    if(to==='talk')assert.equal(walk.chat.visit.conversing,true);
    else assert.equal(walk.side,to);
  };
  for(const slot of ['a','b'])for(const gap of [110,300]){
    const play={...check({}),slot},stage={...plan,gap};
    const fresh=()=>startWalk(play,actors,stage);
    const walk=fresh(),{chat}=walk;
    assert.equal(chat.actor.slot,slot==='a'?'b':'a');
    go(walk,'left');assert.ok(!confirmMark(walk,play));
    go(walk,'talk');assert.equal(chat.visit.row.line,talk.greeting);
    chat.say('ask');assert.equal(chat.visit.row.line,talk.fallback);
    chat.say('choose');chat.say('undo');chat.say('leave');
    assert.ok(chat.locked('left'));
    go(walk,'talk');assert.equal(chat.visit.row.line,talk.greeting);
    chat.say('choose');chat.say('leave');assert.ok(chat.locked('left'));
    go(walk,'talk');assert.equal(chat.visit.row.line,talk.return);
    chat.say('leave');go(walk,'left');assert.ok(confirmMark(walk,play));
    const reset=fresh();assert.ok(reset.chat.locked('left'));
    go(reset,'right');assert.ok(confirmMark(reset,play));
    for(const dx of [-.73,0,.73]){
      const behind=fresh();behind.x=behind.partner+dx;behind.z=-1.1;
      go(behind,'talk');
    }
  }
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a phone director walks both branches of the same saved scene and can carry the choices',
  {skip:!chrome,timeout:95000},async t=>{
  const s=openStudio(':memory:'),key=randomUUID();
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false}).listen(0,'127.0.0.1');
  let app;
  t.after(async()=>{try{await app?.close();}finally{server.closeAllConnections();server.close();s.close();}});
  await once(server,'listening');
  const p=s.createProject({title:'Private test',creator:'Creator',description:'Test',media:'film'});
  const cast=k=>s.actors.save(p,{id:randomUUID(),data:s.filmStage.standIn(k).data,workflow:null,design:null,previous:null}).id;
  const a=cast('a'),b=cast('b'),plan=coverage(true);
  plan.shots=[shot('a',9),shot('stage',8),shot('b',10)];
  const id=s.filmStage.save(p,a,{id:randomUUID(),plan,partner:b});
  const origin='http://127.0.0.1:'+server.address().port;
  const entry=origin+'/studio/projects/'+p+'/actors/'+a+'/stage/'+id;
  const login=await fetch(origin+'/studio/sign-in',{method:'POST',redirect:'manual',headers:{origin},body:new URLSearchParams({key})});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  assert.notEqual((await fetch(entry+'/inside',{redirect:'manual'})).status,200);
  const {chromium}=await import('playwright-core');
  app=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  const page=await app.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(17000);
  await page.context().addCookies([{name,value,url:origin}]);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const at=k=>page.locator('[data-ip-'+k+']').first();
  const state=phase=>page.locator('[data-ip-mode="'+phase+'"]').waitFor();
  await page.goto(entry);
  await page.locator('[data-fs-inside]').tap();
  await state('ready');
  await page.locator('[data-edit=slot]').selectOption('b');
  await page.locator('[data-edit=question]').fill('Open the gate?');
  await at('play').tap();
  await state('move');
  assert.equal(await at('question').innerText(),'Open the gate?');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await state('paused');
  await at('play').tap();
  for(const [index,side] of ['left','right'].entries()){
    await at(side).tap();
    await page.waitForFunction(()=>!document.querySelector('[data-ip-choose]').disabled);
    await at('choose').tap();
    await state('done');
    assert.match(await at('clock').innerText(),index?/Shot 3 · 1s 02f/u:/Shot 2 · 0s 16f/u);
    assert.ok((await at('outcome').innerText()).length);
    await at('back').tap();
    await state('move');
  }
  await at('restart').tap();
  const [download]=await Promise.all([page.waitForEvent('download'),at('save').tap()]);
  const {readFile}=await import('node:fs/promises');
  const settings=await readFile(await download.path(),'utf8');
  assert.equal(JSON.parse(settings).settings.slot,'b');
  for(const privateText of [a,b,id,p,'Private test'])assert.ok(!settings.includes(privateText));
  await page.locator('[data-edit=slot]').selectOption('a');
  await page.evaluate(()=>{
    const original=File.prototype.text;
    File.prototype.text=async function(){
      const text=await original.call(this);
      if(this.name==='delayed.json')await new Promise(resolve=>{window.finishImport=resolve;});
      return text;
    };
  });
  await at('file').setInputFiles({name:'delayed.json',mimeType:'application/json',buffer:Buffer.from(settings)});
  await page.waitForFunction(()=>typeof window.finishImport==='function');
  await page.locator('[data-edit=question]').fill('Keep this later edit');
  await page.evaluate(()=>window.finishImport());
  assert.equal(await page.locator('[data-edit=slot]').inputValue(),'a');
  assert.equal(await page.locator('[data-edit=question]').inputValue(),'Keep this later edit');
  page.once('dialog',dialog=>dialog.accept());
  await at('file').setInputFiles({name:'choices.json',mimeType:'application/json',buffer:Buffer.from(settings)});
  await page.waitForFunction(()=>document.querySelector('[data-edit=slot]').value==='b');
  await at('skip').tap();
  await state('move');
  await at('restart').tap();
  await at('visits').locator(':scope > summary').tap();
  await page.locator('[data-edit=speak]').check();
  await at('example').tap();
  const field=k=>page.locator('[data-dialogue='+k+']');
  await field('name').fill('Tess');
  await field('gate').selectOption('left');
  const [exported]=await Promise.all([page.waitForEvent('download'),at('save').tap()]);
  const withTalk=await readFile(await exported.path(),'utf8');
  assert.equal(JSON.parse(withTalk).settings.talk.name,'Tess');
  await page.locator('[data-edit=speak]').uncheck();
  page.once('dialog',d=>d.accept());
  await at('file').setInputFiles({name:'talk.json',mimeType:'application/json',buffer:Buffer.from(withTalk)});
  await at('words').waitFor();
  assert.equal(await field('gate').inputValue(),'left');
  await at('skip').tap();
  await at('talk').tap();
  await at('ask').tap();
  assert.equal(await at('line').innerText(),await field('fallback').inputValue());
  await at('promise').tap();
  await at('retract').tap();
  await at('away').tap();
  assert.match(await at('left').innerText(),/Locked/);
  assert.deepEqual(s.filmStage.open(p,a,id).plan,plan);
  assert.deepEqual(errors,[]);
});
