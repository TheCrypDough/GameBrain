import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {stageStart,stageSetup,stageSuggestions} from '../src/figure/pitch.mjs';
import {openingCrew,openingStarts} from '../src/workspace/opening-crew.mjs';
import {firstPlay} from '../src/figure/inside-rules.mjs';
import {suggestOutputs} from '../src/production/plan.mjs';
import {readStage} from '../src/figure/stage.mjs';

const brief='A 6-second vertical 3D animation about two friends running at night. Neon future. End with a close-up. Use 8 fps. My private words <Alex>.';
test('a first scene receives only stage controls, including pose timing independent of film rate',()=>{
  for(const [pitch,style,body,motion,pair] of [
    [brief,'neon','story','run',true],
    ['An anime film with a single actor walking in a courtyard.','anime','line','walk',false],
    ['A 3D cartoon. Solo jump.','cartoon','compact','jump',false],
    ['A 3D animated film in hyperrealism. A dialogue between rivals.','realism','study','greet',true],
    ['A movie about a shooter. Live action.','cinema','study','greet',false],
    ['A 3D feature animation on twos.','feature','story','greet',false]
  ]){
    const result=stageStart({body:pitch},'content');
    assert.equal(!!result.b,pair);
    assert.equal(result.a.body,body);
    assert.equal(result.a.motion,motion);
    assert.equal(result.plan.style.source,style);
    assert.deepEqual(readStage(result.plan,pair),result.plan);
    assert.ok(!JSON.stringify(result).includes('Alex'));
  }
  for(const film of ['A film about a first-person shooter.','A movie about an RPG.','A vertical film at 24 fps.']){
    const crew=openingCrew(film,'content');
    assert.equal(crew.level,false);
    assert.ok(crew.stage);
    assert.ok(!crew.extras.includes('shooter'));
  }
  assert.equal(openingCrew('A film about lights and a game about shadows.','content').key,'board');
  assert.equal(stageStart({body:'A 3D animated short at eight poses per second.'},'content').plan.style.step,3);
  const {plan}=stageStart({body:brief},'content');
  assert.equal(plan.style.step,3);
  assert.equal(plan.format,'tall');
  assert.equal(plan.light,'frost');
  assert.deepEqual(plan.shots.map(s=>s.frames),[48,48,48]);
  assert.equal(plan.shots.at(-1).size,'close');
  assert.equal(plan.shots.at(-1).view,'b');
  assert.equal(openingCrew('A game and a film in one world.','content').key,'lore');
  assert.throws(()=>stageStart({body:'Build a platformer in Unreal.'},'content'),/Choose a film/);
});

test('suggest the named controls and never turn missing or excluded direction into defaults',()=>{
  assert.deepEqual(stageSuggestions('A stranger at the gate. No low angle or close-up.'),[]);
  assert.deepEqual(stageSuggestions('Pull back, 40 mm or 85mm, no green screen.'),[
    ['move','out'],['lens','40'],['lens','85']
  ]);
  assert.deepEqual(stageSuggestions('Studio lighting on a midnight rooftop, with deep focus.'),[
    ['focus','deep'],['light','atelier'],['set','nightroof']
  ]);
  assert.equal(stageSetup('a high-angle shot, orbit left').plan.shots[0].move,'left');
});

test('lens suggestions and opening zooms share whole millimetres with Film stage',()=>{
  assert.deepEqual(stageSuggestions('Try 90mm, 93 mm, or 90 mm. Avoid 85 mm.'),[['lens','90'],['lens','93']]);
  assert.deepEqual(stageSuggestions('12 mm or 300mm or 3.85mm or -40 mm or 085 mm.'),[]);
  const [a]=stageSetup('One continuous 3 second shot with a dolly zoom from 35 mm to 90 mm.').plan.shots;
  assert.equal(a.frames,72);
  assert.deepEqual([a.lens,a.endLens,a.distanceLens,a.move],[35,90,undefined,'fixed']);
  const [b]=stageSetup('Zoom from 35 to 90 mm.').plan.shots;
  assert.deepEqual([b.lens,b.endLens,b.distanceLens],[35,90,35]);
  assert.equal(stageSetup('End on a 93 mm close-up.').plan.shots.at(-1).lens,93);
  assert.equal(stageSetup('A portrait without a 90mm lens.').plan.shots[0].lens,40);
});

test('night sets respond to explicit direction and retain existing choices for dusk or indoor scenes',()=>{
  for(const [pitch,set] of [
    ['A moonlit court','nightcourt'],['A plaza at midnight.','nightcourt'],
    ['A starlit rooftop','nightroof'],['The last train after dark','nightroof'],
    ['No night, a sun court with blue lighting','arcade'],['A dusk rooftop','terrace'],
    ['A nightmare in a plaza','arcade'],['A green screen at night','key'],['A soundstage at night','studio']
  ]){
    const {plan}=stageSetup(pitch);
    assert.equal(plan.set,set,pitch);
    assert.deepEqual(readStage(plan,false),plan);
  }
  const old={...stageSetup('A moonlit court').plan,set:'arcade',light:'frost'};
  assert.deepEqual(readStage(old,false),old);
});

test('directing stock performers validates both marks and keeps saved acting immutable',()=>{
  const s=openStudio(':memory:');
  try{
    const p=s.exploreIdea({requestId:randomUUID(),brief});
    const {plan,a,b}=stageStart({body:brief},'content');
    const shots=s.filmStage;
    const first={plan,preview:{a,b},id:randomUUID(),partner:'stand-in'};
    const save=patch=>shots.firstScene(p,null,{...first,...patch});
    for(const preview of [null,[],{a,b,c:a},{a:{...a,name:'Untrusted'}},{a:{...a,motion:'constructor'}},{a,b:false}]){
      assert.throws(()=>save({preview}));
    }
    assert.throws(()=>save({partner:null}));
    assert.equal(s.actors.page(p).rows.length,0);
    const saved=save({});
    assert.deepEqual(save({}),saved);
    assert.throws(()=>shots.firstScene(p,saved.take,{...first,id:randomUUID()}));
    assert.throws(()=>save({preview:{a:{...a,motion:'walk'},b}}));
    assert.equal(s.actors.page(p).rows.length,2);
    const row=shots.open(p,saved.take,saved.id);
    assert.equal(row.cast[0].data.motion,'run');
    assert.equal(row.cast[1].data.face,'nod');
    assert.deepEqual(row.plan,plan);
  }finally{s.close();}
});
test('a named playable picture opens one piece with an editable cast, props and separate clip and staging crews',()=>{
  const brief='An interactive anime short film. Two couriers wait in an entry hall after dark. Inspect the clock or answer the door. Secret phrase.';
  const pieces=b=>suggestOutputs(b,'content').map(row=>row.kind);
  assert.deepEqual(pieces(brief),['interactive']);
  assert.deepEqual(pieces('A playable 3D animated movie for Steam and a standalone film.'),['interactive','film']);
  assert.deepEqual(pieces('A playable anime platformer.'),['game']);
  assert.deepEqual(pieces('A playable clip in a cartoon film.'),['animation']);
  assert.deepEqual(pieces('A branching hand-drawn short film. Also make an RPG.'),['interactive','game']);
  const starts=openingStarts(brief,'content');
  assert.deepEqual(starts.map(row=>row.key),['takeover','play']);
  assert.equal(starts[0].path,'film-stage?idea=1');
  assert.equal(starts[1].path,'content/playable-film');
  assert.ok(starts[0].members.some(row=>row.id==='film-director'));
  assert.ok(starts[0].members.some(row=>row.id==='gameplay-designer'));
  const result=stageStart({body:brief},'content');
  assert.ok(result.b);
  assert.equal(result.a.body,'line');
  assert.equal(result.plan.light,'frost');
  assert.doesNotMatch(JSON.stringify(result),/couriers|Secret/iu);
  const {plan}=result;
  assert.equal(plan.dressing.find(o=>o.kind==='door').role,'left');
  assert.equal(plan.dressing.find(o=>o.kind==='clock').role,'right');
  assert.equal(plan.dressing.find(o=>o.kind==='bench').role,'block');
  assert.equal(plan.dressing.find(o=>o.kind==='rug').role,undefined);
  assert.equal(firstPlay(plan).left.label,'Try the door');
  assert.equal(firstPlay(plan).right.label,'Read the clock');
  for(const room of ['entry hall','dining room','reading room','freight bay','command deck','forest clearing']){
    for(const cast of ['Two explorers','A solo traveler']){
      const {plan,b}=stageSetup('A playable animated film. '+cast+' in a '+room+'.');
      assert.equal(!!b,cast==='Two explorers');
      assert.ok(plan.dressing.some(o=>o.role==='left'),room);
      assert.ok(plan.dressing.some(o=>o.role==='right'),room);
      assert.deepEqual(readStage(plan,!!b),plan);
    }
  }
});

test('only suggest reachable choices and never reinsert omitted props or change a linear scene',()=>{
  const linear='Two couriers wait in an entry hall. Inspect the clock or answer the door.';
  for(const brief of ['A short film. '+linear,'Not a playable film. '+linear,'A playable film. '+linear+' No clock.',
      'A playable film. '+linear+' Remove the door.', 'A playable film. Two doors in an entry hall. No chairs. Try the door or check the chair.']){
    const {plan}=stageSetup(brief);
    assert.ok(!plan.dressing.some(o=>o.role||o.kind==='clock'||o.kind==='chair'),brief);
  }
  for(const props of ['two doors and two shots','a pair of doors','a couple of chairs'])
    assert.equal(stageSetup('A playable film about '+props+'.').b,null);
  assert.ok(stageSetup('A short film. A pair of couriers in an entry hall.').b);
  const start=stageSetup('A playable film. Two friends choose between the lamp and the crate.');
  assert.deepEqual(start.plan.dressing.map(o=>o.kind).sort(),['crate','lamp']);
  assert.ok(start.plan.dressing.every(o=>o.role));
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('an idea opens editable blocking, undoes direction and saves the exact scene',
  {skip:!browser,timeout:70000},async t=>{
  const s=openStudio(':memory:'),key=randomUUID();
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  t.after(()=>{server.closeAllConnections();server.close();s.close();});
  const p=s.exploreIdea({requestId:randomUUID(),brief});
  const base=origin+'/studio/projects/'+p;
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>app.close());
  const page=await app.newPage({hasTouch:true,viewport:{width:375,height:812}});
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.context().addCookies([{name,value,url:origin}]);
  await page.goto(base+'/idea');
  await page.locator('[data-idea-editor]').tap();
  const stage=page.locator('[data-film-stage]:not([inert])');
  await stage.waitFor();
  assert.ok(!(await stage.getAttribute('data-film-stage')).includes('Alex'));
  assert.match(await stage.locator('[data-fs-pitch]').innerText(),/Neon future/);
  assert.equal(s.actors.page(p).rows.length,0);
  const at=k=>stage.locator('[data-fs-'+k+']');
  assert.equal(await at('play').isEnabled(),true);
  await at('tab="cast"').tap();
  const trait=(side,key)=>stage.locator(`[data-fs-performer="${side}"][data-fs-trait="${key}"]`);
  assert.equal(await trait('a','motion').inputValue(),'run');
  assert.equal(await at('partner').locator('option[value="stand-in"]').count(),1);
  await trait('a','motion').selectOption('walk');
  await at('finish="a"').selectOption('enter');
  await trait('a','motion').selectOption('jump');
  assert.equal(await at('finish="a"').inputValue(),'hold');
  await at('undo').tap();
  assert.equal(await trait('a','motion').inputValue(),'walk');
  assert.equal(await at('finish="a"').inputValue(),'enter');
  await trait('b','suit').selectOption('knit');
  await trait('b','body').selectOption('line');
  await at('save').tap();
  await page.waitForURL('**/actors/*/stage/*');
  await stage.waitFor();
  const saved=JSON.parse(await stage.getAttribute('data-film-stage'));
  assert.equal(saved.lead.data.motion,'walk');
  assert.equal(saved.partner.data.suit,'knit');
  assert.equal(saved.partner.data.body,'line');
  assert.equal(saved.plan.a.finish,'enter');
  assert.equal(saved.plan.style.source,'neon');
  assert.equal(await trait('a','motion').count(),0);
  assert.equal(await trait('b','motion').isVisible(),false);
  assert.equal(s.missions.list(p,5).length,0);
  assert.equal(s.studioIdea(p).body,brief);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
});
