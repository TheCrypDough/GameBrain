import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {chromium} from 'playwright-core';
import {studio} from './fixtures/scene-studio.mjs';
import {gameKit,launchGame} from './fixtures/game-kit.mjs';
import {firstPictures} from '../src/production/first-pass.mjs';
import {firstOutput} from '../src/production/plan.mjs';
import {levelKind} from '../src/levels/kinds.mjs';
import {landKind} from '../src/landscape/plan.mjs';
import {pieceChoices,fromPiece} from '../src/production/starters.mjs';

const pitch='A playable film. On the autumn coast at sunset a storm clears. Track left. Private plot Selwick9416.';
const make=(store,brief=pitch)=>store.exploreIdea({requestId:uuid(),brief});
const base=p=>'/studio/projects/'+p;
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;

test('trying an art, animation or weather variation rebuilds the same settings in the editor and preserves the vision',async t=>{
  const {store,send,other}=await studio(t);
  for(const [ask,editor,label,variation] of [
    ['A playable film about two people at night in anime style.','stage','Film stage','style-gouache'],
    ['A vertical film on a rooftop.','stage','Film stage','format-wide'],
    ['A film in the forest.','cels','Cel Studio','theme-ink'],
    ['An ad featuring a run cycle.','cels','Cel Studio','step-3'],
    ['A 3D racing game over a snowy coast.','landscape','3D time trial','weather-blizzard'],
    ['A film with mountains at dawn.','landscape','Playable landscape','light-moon']
  ]){
    const p=make(store,ask),path=base(p)+'/production/first';
    const {rows,id,revision}=firstPictures(store,store.studioIdea(p));
    const index=rows.findIndex(r=>r.label===label);
    const {picture,changes}=rows[index];
    const {part,patch}=changes.find(row=>row.key===variation);
    const fields={id,revision,option:String(index),variation};
    for(const key of ['__proto__','light-private','../../name','theme-ink~step-1'])
      assert.equal((await send(path,{...fields,variation:key})).status,400);
    assert.equal((await send(path+'?revision='+revision+'&offline='+index+'~style-unknown')).status,400);
    assert.equal(store.production.latest(p),null);
    const result=await send(path,fields);
    assert.equal(result.status,303);
    const plan=store.production.latest(p);
    assert.equal(plan.vision,ask);
    const token=plan.outputs[0].id+'~'+variation;
    assert.ok(result.headers.get('location').endsWith('='+token));
    assert.equal((await send(result.headers.get('location'))).status,200);
    assert.throws(()=>fromPiece(store,other,token,editor));
    const draft=fromPiece(store,p,token,editor);
    const target=editor==='cels'?Object.fromEntries(Object.keys(picture.study).map(k=>[k,draft[k]])):draft[part];
    assert.deepEqual(target,{...picture[part],...patch});
    if(picture.drive)assert.equal(draft.drive,true);
    const home=base(p)+'/production/'+plan.id+'/'+plan.outputs[0].id+'/setup';
    const reply=await (await send(home)).json();
    assert.equal(reply.rows[index].changes.find(c=>c.key===variation).href,result.headers.get('location'));
    assert.equal((await send(home+'?offline='+index+'~'+variation)).status,200);
  }
});

test('try a finish, toggle back on the same film frame and open that finish on a phone',
  {skip:!chrome,timeout:70000},async t=>{
    const {store,origin,accessKey}=await studio(t);
    const p=make(store,'An anime playable film at midnight in a signal room. Choose a barred door or a tall window.');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
    page.setDefaultTimeout(14000);
    const ui=k=>page.locator('[data-first-picture] [data-ip-'+k+']');
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    const posted=[];
    page.on('request',r=>{if(r.method()==='POST')posted.push(new URL(r.url()).pathname)});
    await page.goto(origin+base(p)+'/idea');
    const loaded=()=>page.locator('[data-first-picture][data-ip-kind=scene]').waitFor();
    await loaded();
    await ui('scrub').press('End');
    const end=await ui('clock').innerText();
    const picture=()=>ui('frame').locator('canvas').evaluate(canvas=>canvas.toDataURL());
    const first=await picture();
    await ui('variation').selectOption('style-neon');
    await loaded();
    assert.equal(await ui('clock').innerText(),end);
    assert.match(await ui('summary').innerText(),/Neon future/u);
    const changed=await picture();
    assert.ok(changed!==first);
    await ui('compare').tap();
    await loaded();
    assert.equal(await ui('variation').inputValue(),'');
    assert.ok(await picture()===first);
    await ui('compare').tap();
    await loaded();
    assert.equal(await ui('variation').inputValue(),'style-neon');
    assert.ok(await picture()===changed);
    assert.equal(store.production.latest(p),null);
    assert.deepEqual(posted,[]);
    const download=page.waitForRequest(r=>r.url().includes('offline='));
    const [file]=await Promise.all([page.waitForEvent('download'),ui('download').tap()]);
    const {pathToFileURL}=await import('node:url');
    const offline=await browser.newPage({offline:true});
    const saved=(await file.path())+'.html';
    await file.saveAs(saved);
    await offline.goto(pathToFileURL(saved).href);
    const spec=JSON.parse(await offline.locator('#picture').textContent());
    assert.equal(spec.plan.style.source,'neon');
    assert.equal(spec.plan.style.step,2);
    await offline.locator('[data-ip-skip]').click();
    await offline.locator('[data-ip-right]').waitFor();
    await offline.close();
    assert.equal(new URL((await download).url()).searchParams.get('offline'),'0~style-neon');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.locator('[data-first-picture] [type=submit]').tap();
    await page.waitForURL('**/film-stage?startPiece=*');
    await page.waitForFunction(()=>document.querySelector('[data-fs-inherit]')?.textContent.includes('Neon future'));
    assert.ok(['inherit','neon'].includes(await page.locator('[data-fs-style]').inputValue()));
    assert.deepEqual(posted,[base(p)+'/production/first']);
  });

test('one idea offers local setups and opens the chosen editor with the same named settings',async t=>{
  const {store,send}=await studio(t);
  for(const [brief,label,pick] of [
    [pitch,'Playable landscape',0],
    ['A playable movie on a rainy rooftop.','Film stage',0],
    ['A playable film in the Alps. No actors.','Playable landscape',0],
    ['A 3D racing game over a snowy coast.','3D time trial',0],
    ['A hovercraft time trial on an autumn coast at sunset.','3D time trial',0],
    ['A playable movie. Race a hovercraft through a blizzard.','3D time trial',0],
    ['A film about a hovercraft race.','Film stage',0],
    ['Not a 3D race. A puzzle game.','Switch puzzle',0],
    ['A film about a lonely beacon in the snow.','Playable landscape',1],
    ['A film. Two actors on a rooftop in the snow.','Film stage',0],
    ['A film about friends. No mountains.','Film stage',1],
    ['An adventure game about a lighthouse keeper on the coast.','RPG quest',0],
    ['A stealth game in a forest.','Stealth level',0],
    ['An ad. Portraits at dusk.','Film stage',2]
  ]){
    const p=make(store,brief),root=base(p);
    const {rows,id,revision}=firstPictures(store,store.studioIdea(p));
    assert.equal(rows[0].label,label,brief);
    assert.ok(rows.every(row=>row.tip&&row.summary));
    assert.doesNotMatch(JSON.stringify(rows),/Selwick9416|Private plot|lonely beacon|lighthouse keeper/);
    const html=await (await send(root+'/idea')).text();
    assert.match(html,/data-first-picture/);
    assert.equal(!!store.production.latest(p),false);
    const path=root+'/production/first',body={id,revision,option:String(pick)};
    const result=await send(path,body);
    assert.equal(result.status,303,brief);
    const plan=store.production.latest(p),row=plan.outputs[0];
    assert.equal(plan.version,1);
    assert.equal(plan.vision,brief);
    const choice=pieceChoices(plan,row)[pick];
    assert.equal(choice.label,rows[pick].label);
    assert.equal(choice.summary,rows[pick].summary);
    const url=root+choice.path;
    assert.equal(result.headers.get('location'),url);
    const actual=await send(url);
    assert.equal(actual.status,200);
    assert.doesNotMatch(await actual.text(),/Selwick9416|Private plot|lonely beacon|lighthouse keeper/);
    assert.equal((await send(path,body)).headers.get('location'),url);
    assert.equal((await send(path,{...body,id:uuid()})).status,409);
    assert.equal(store.production.latest(p).version,1);
    assert.doesNotMatch(await (await send(root+'/idea')).text(),/data-first-picture/);
    if(label==='3D time trial'){
      assert.equal(plan.outputs.length,1);
      assert.equal(row.kind,brief.includes('movie')?'interactive':'game');
      assert.equal(rows[0].picture.drive,true);
      assert.equal(fromPiece(store,p,row.id,'landscape').drive,true);
    }
    if(brief===pitch){
      const session=fromPiece(store,p,row.id,'landscape');
      for(const k of ['land','surface','travel'])assert.deepEqual(session[k],rows[0].picture[k]);
    }
  }
});

test('the rules and specialist match a named genre without disclosing the brief',async t=>{
  const {store,send}=await studio(t);
  for(const [text,key,fields] of [
    ['A kart racer with seven gates','racing',{gates:7}],
    ['A puzzle game with five lights','puzzle',{initial:'00000',target:'11111'}],
    ['A tactical RPG with six movement points','tactics',{budget:6}],
    ['An RTS game with 2 units','squad',{units:2,recall:2,crossed:1}],
    ['A survival game with 7 supplies','survival',{stock:7}],
    ['A roguelite with 11 rooms and seed 5489','runmap',{rooms:11,seed:5489}]
  ]){
    const p=make(store,text+'. Private draft 54701.'),root=base(p);
    const {rows,revision,id}=firstPictures(store,store.studioIdea(p));
    const {game}=rows[0].picture;
    assert.equal(game?.key,key,text);
    for(const [field,value] of Object.entries(fields))assert.equal(game.settings[field],value);
    assert.equal(rows.length,15);
    assert.ok(rows.every(row=>row.summary&&row.tip));
    const quick=await send(root+'/workspace/challenge?genre='+key+'&idea=1');
    assert.equal(quick.status,200);
    assert.doesNotMatch(await quick.text(),/54701/);
    const trial=await send(root+'/production/first?revision='+revision+'&option=0');
    assert.equal(trial.status,200);
    assert.match(trial.headers.get('content-security-policy'),/sandbox allow-scripts/);
    assert.doesNotMatch(await trial.text(),/54701|gamebrain-level-v1" content=|data-rp-save/);
    assert.equal(store.workflows.history(p).items.length,0);
    const path=(await send(root+'/production/first',{id,revision,option:'0'})).headers.get('location');
    const plan=store.production.latest(p),[part]=plan.outputs;
    assert.equal(path,root+'/workspace/challenge?piece='+part.id+'&genre='+key);
    assert.deepEqual(fromPiece(store,p,part.id,'rules',key).game,game);
    assert.doesNotMatch(await (await send(path)).text(),/54701/);
    assert.equal((await send(root+'/production/'+plan.id+'/'+part.id+'/setup?option=14')).status,200);
    assert.equal((await send(root+'/production/'+plan.id+'/'+part.id+'/setup?option=014')).status,400);
  }
  for(const [brief,label] of [
    ['A stealth puzzle game.','Stealth level'],
    ['A game. Not a racing game. An RPG instead.','RPG quest'],
    ['An ad for a racing game.','Film stage']
  ])assert.equal(firstPictures(store,store.studioIdea(make(store,brief))).rows[0].label,label);
});

test('each game variation has one rule and reaches the same local player, file and private editor',{timeout:180000},async t=>{
  const {store,send}=await studio(t);
  const p=make(store,'A playable film with a squad of two units. A signal room with two switches. Private plot 9416.');
  const {rows,id,revision}=firstPictures(store,store.studioIdea(p));
  const games=rows.filter(row=>['level','rules'].includes(row.picture.kind));
  assert.equal(games.length,12);
  const start=base(p)+'/production/first';
  const result=await send(start,{id,revision,option:'0'});
  assert.equal(result.status,303);
  const plan=store.production.latest(p),piece=plan.outputs[0].id;
  const home=base(p)+'/production/'+plan.id+'/'+piece+'/setup';
  const saved=await (await send(home)).json();
  for(const row of games){
    const index=rows.indexOf(row),{genre,kind}=row.picture;
    const level=kind==='level',editor=level?'levels':'rules';
    assert.ok(row.changes.length>=2,genre);
    assert.equal(new Set(row.changes.map(c=>c.key)).size,row.changes.length);
    const original=level?row.picture.data:row.picture.game.settings;
    for(const {key,part,patch,check} of row.changes){
      const updated={...row.picture[part],...patch};
      const settings=level?updated:updated.settings;
      assert.equal(Object.keys(original).filter(k=>JSON.stringify(original[k])!==JSON.stringify(settings[k])).length,1,key);
      if(genre==='squad')assert.ok(settings.lanes<=2);
      assert.ok(check.length>20);
      const draft=fromPiece(store,p,piece+'~'+key,editor,genre);
      assert.deepEqual(draft[part],updated,key);
      assert.equal(draft.back.piece,piece);
    }
    const {key,part,patch}=row.changes.at(-1);
    const expected={...row.picture[part],...patch};
    const entry=saved.rows[index].changes.find(c=>c.key===key);
    assert.equal((await send(entry.href)).status,200,entry.href);
    const archive=await send(home+'?godot='+index+'~'+key);
    assert.equal(archive.status,200,genre);
    assert.match(archive.headers.get('cache-control'),/no-store/u);
    assert.match(archive.headers.get('content-type'),/application\/zip/);
    const files=await gameKit(archive);
    for(const file of Object.values(files))for(const needle of ['Private plot',piece,id,revision,p])
      assert.ok(!file.includes(needle),genre+' leaked '+needle);
    const config=JSON.parse(files[level?'level.json':'godot/rules.json']);
    assert.deepEqual(config,level?levelKind(genre).pack(expected):expected,genre);
    await launchGame(files);
    for(const mode of ['option','offline']){
      const reply=await send(home+'?'+mode+'='+index+'~'+key);
      assert.equal(reply.status,200,key);
      const html=await reply.text();
      assert.doesNotMatch(html,/Private plot|"solution":/u);
      if(mode==='offline')assert.equal(files['index.html'].toString(),html);
      const match=html.match(level?/data-lv-game="([^"]+)"/u:/data-gb-play="([^"]+)"/u);
      const actual=JSON.parse(match[1].replaceAll('&quot;','"').replaceAll('&amp;','&'));
      assert.deepEqual(actual,level?levelKind(genre).pack(expected):expected,key);
    }
  }
});

test('play a late entry on a phone, reset to the chosen variation and change game',
  {skip:!chrome,timeout:35000},async t=>{
  const {store,origin,accessKey}=await studio(t),p=make(store,'A game with eight gates. A puzzle with five lights.');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:780},hasTouch:true});
  page.setDefaultTimeout(10000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const el=s=>page.locator(s),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+base(p)+'/idea');
  await el('[data-ip-frame] svg').waitFor();
  assert.match(await el('[data-ip-summary]').innerText(),/5 lights/);
  await el('[data-ip-choice]').selectOption('14');
  await el('[data-ip-variation]').selectOption('racinggates-2');
  assert.match(await el('[data-ip-summary]').innerText(),/8 → 7/u);
  const [download]=await Promise.all([page.waitForEvent('download'),el('[data-ip-godot]').tap()]);
  assert.equal(download.suggestedFilename(),'GameBrain-racing.zip');
  const files=await gameKit(await download.path());
  assert.deepEqual(JSON.parse(files['godot/rules.json']),{key:'racing',settings:{gates:7}});
  assert.match(await el('[data-ip-download-note]').textContent(),/godot\/project\.godot/);
  await el('[data-ip-compare]').tap();
  assert.equal(await el('[data-ip-variation]').inputValue(),'');
  await el('[data-ip-compare]').tap();
  await el('[data-ip-try]').tap();
  const frame=page.frameLocator('[data-ip-game] iframe');
  await frame.locator('[data-move=A]').tap();
  assert.equal(await frame.locator('[data-rp=measure]').innerText(),'1 / 7 gates');
  assert.ok(!store.production.latest(p));
  await el('[data-ip-back]').tap();
  await el('[data-first-picture] [type=submit]').tap();
  await el('[name=gates]:enabled').waitFor();
  assert.equal(await el('[name=gates]').inputValue(),'7');
  await el('[name=gates]').fill('4');
  await el('[data-rp-adjust] [type=reset]').tap();
  assert.equal(await el('[name=gates]').inputValue(),'7');
  await page.getByText('Change game',{exact:true}).tap();
  await el('a[href*="challenge?genre=puzzle"]').first().tap();
  await el('[name=target]:enabled').waitFor();
  assert.equal((await el('[name=target]:enabled').inputValue()).length,5);
  assert.ok(!page.url().includes('racinggates'));
  assert.equal(store.workflows.history(p).items.length,0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
});

test('a tuned game and its crew commit together, cannot be adopted and keep private reward text out of comparisons',async t=>{
  const {store,p,other,send}=await studio(t);
  const {production,workflows}=store;
  const plan=production.save(p,{id:uuid(),parent:null,vision:'Keep it private',outputs:[
    firstOutput('game'),{...firstOutput('game'),name:'Second'},firstOutput('film')]});
  const [piece,second,film]=plan.outputs;
  const start=piece=>base(p)+'/workspace/challenge?genre=runmap&piece='+piece.id;
  const request=uuid(),settings={rooms:5,seed:677,reward:'Secret lantern',keeps:'Hidden stone'};
  const choice={request,fields:JSON.stringify(settings),production:piece.id};
  const records=()=>production.work.list(p,piece.id).rows;
  const keep=async()=>send(start(piece),choice);
  assert.equal((await send(start(film),{...choice,production:film.id})).status,400);
  assert.equal((await send(start(second),choice)).status,400);
  assert.equal((await send(start(piece).replace(p,other),choice)).status,404);
  assert.throws(()=>production.work.keepRules(p,piece.id,request,token=>{
    workflows.rules.start(p,{request,key:'runmap',fields:settings},token);
    throw new Error('Stop after team save');
  }),/Stop after team/);
  assert.equal(workflows.history(p).items.length,0);
  assert.deepEqual(records(),[]);
  const result=await keep();
  assert.equal(result.status,303);
  const [saved]=records(),id=saved.versionId;
  assert.equal(saved.kind,'rules');
  assert.equal(saved.href,result.headers.get('location'));
  assert.equal((await keep()).headers.get('location'),saved.href);
  assert.equal((await send(start(second),{...choice,production:second.id})).status,409);
  assert.equal((await send(start(piece),{request,fields:choice.fields})).status,409);
  assert.equal(workflows.ruleGames.open(p,id).game.settings.reward,settings.reward);
  assert.equal(production.work.atStart(p,plan.id).get(piece.id).versionId,id);
  const link=base(p)+'/production/'+plan.id+'/'+piece.id;
  const picture=await send(link+'/picture?work='+saved.id);
  assert.equal(picture.status,200);
  assert.doesNotMatch(await picture.text(),/Secret lantern|Hidden stone|Keep it private/);
  production.record(p,piece.id,{id:uuid(),stage:'study',result:'revise',proof:'work',label:saved.id,where:'Studio',
    observed:'Five rooms are short.',keep:'Keep the key.',next:'Try nine rooms.'});
  const [note]=production.output(p,piece.id).notes;
  assert.equal(note.evidence.versionId,id);
  assert.doesNotMatch(JSON.stringify(note.evidence),/Secret lantern|Hidden stone/);
  const standalone={request:uuid(),fields:choice.fields};
  assert.equal((await send(start(piece),standalone)).status,303);
  assert.equal((await send(start(piece),{...standalone,production:piece.id})).status,409);
  assert.deepEqual(records(),[saved]);
  const changed={...settings,rooms:9};
  const {verify}=await import('../src/rule-lab/checks.mjs');
  const {facts}=verify('runmap',changed);
  const draft={request:uuid(),settings:changed,facts,wire:false,solution:false,replace:true};
  const next=production=>send(base(p)+'/workspace/'+id+'/rules',{data:JSON.stringify({...draft,production})});
  assert.equal((await next(second.id)).status,409);
  assert.equal((await next(piece.id)).status,201);
  assert.equal((await next(piece.id)).status,201);
  assert.equal((await next(undefined)).status,409);
  assert.equal(records().length,2);
  const [latest]=records();
  const {comparison:[a,b]}=production.work.pair(p,piece.id,saved.id,latest.id);
  assert.equal(a.settings.Rooms,'5');
  assert.equal(b.settings.Rooms,'9');
  assert.equal(workflows.history(p).items.length,3);
  assert.equal(store.missions.list(p,1).length,0);
});

test('a creator reopens two starting boards after editing the rules and returns to one move review',
  {skip:!chrome,timeout:45000},async t=>{
  const {store,origin,accessKey}=await studio(t),p=make(store,'A racing game with five gates.');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(10000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const el=s=>page.locator(s);
  await page.goto(origin+base(p)+'/idea');
  await el('[data-first-picture] [type=submit]').tap();
  assert.ok(await el('input[name=production]').isChecked());
  await el('[data-rp-save] button:enabled').tap();
  await page.getByText('Change rules',{exact:true}).tap();
  await el('[data-rl="shell"]:enabled').waitFor();
  assert.ok(await el('[data-rl=keep-piece]').isChecked());
  await el('[data-rl-input=gates]').fill('7');
  await el('[data-rl=replace]').check();
  await el('[data-rl=save]').tap();
  await page.waitForURL(/workspace\/[a-f0-9-]{36}$/u);
  await page.goto(page.url()+'/play-rules');
  await el('a[href$="#piece-work"]').first().tap();
  await el('#compare-saves summary').first().tap();
  await page.getByText('Compare versions',{exact:true}).tap();
  await el('[data-view-frame][data-ready] svg').nth(1).waitFor();
  assert.deepEqual(await el('[data-view-label]').allTextContents(),['0 / 5 gates','0 / 7 gates']);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await el('svg [id]').evaluateAll(rows=>new Set(rows.map(r=>r.id)).size===rows.length),true);
  await el('[data-open-specialists]').first().tap();
  await el('[id=direction-crew]').waitFor();
  // The HTML heading can arrive before the game module draws the return.
  await el('[data-rp=measure]').filter({hasText:/\S/u}).waitFor();
  assert.equal(await el('[data-rp=measure]').innerText(),'0 / 7 gates');
  assert.equal(store.missions.list(p,1).length,0);
});

test('the server rejects foreign, stale and malformed starts and preserves shared rules',async t=>{
  const {store,send}=await studio(t);
  const p=make(store),other=make(store);
  const {id,revision}=firstPictures(store,store.studioIdea(p));
  const body={id,revision,option:'0'},path=base(p)+'/production/first';
  assert.equal((await send(base(other)+'/production/first',body)).status,409);
  assert.equal((await send(path,{...body,revision:uuid()})).status,409);
  for(const option of ['15','00','-1','2a','constructor','09','014','100'])assert.equal((await send(path,{...body,option})).status,400);
  assert.notEqual((await send(path,body,false)).status,303);
  assert.equal((await send(path,body,true,'https://outside.invalid')).status,403);
  assert.ok(!store.production.latest(p)&&!store.production.latest(other));
  for(const brief of ['A book. A game and a film.','A book.','A drawn cartoon. A sailor waves.']){
    const own=make(store,brief);
    assert.ok(!firstPictures(store,store.studioIdea(own)));
    const html=await (await send(base(own)+'/idea')).text();
    assert.match(html,/data-shared-plan/);
    assert.doesNotMatch(html,/data-first-picture/);
  }
});

test('the temporary game has only the selected starter and rejects a stale or foreign pitch',async t=>{
  const {store,send}=await studio(t);
  const p=make(store),other=make(store);
  const {id,revision,rows}=firstPictures(store,store.studioIdea(p));
  const option=String(rows.findIndex(row=>row.picture.genre==='quest'));
  const path=base(p)+'/production/first',url=path+'?revision='+revision+'&option='+option;
  assert.equal((await send(url.replace(p,other))).status,409);
  assert.equal((await send(url+'&option=3')).status,400);
  assert.equal((await send(url.slice(0,-1)+'0')).status,400);
  assert.notEqual((await send(url,null,false)).status,200);
  const result=await send(url),policy=result.headers.get('content-security-policy');
  assert.equal(result.status,200);
  assert.match(policy,/frame-ancestors 'self'; sandbox allow-scripts allow-pointer-lock$/);
  assert.doesNotMatch(policy,/same-origin|unsafe-inline|connect-src/);
  assert.match(policy,/default-src 'none'; script-src 'sha256-/);
  const data=await result.text();
  assert.match(data,/data-q-count/);
  assert.ok(!data.includes('Private plot')&&!data.includes(p)&&!data.includes(revision));
  assert.ok(!store.production.latest(p));
  assert.equal((await send(path,{id,revision,option})).status,303);
  assert.equal((await send(url)).status,409);
});

test('walk into a picture and make a playable choice without leaving the idea or saving a plan',
  {skip:!chrome,timeout:60000},async t=>{
  const {store,origin,accessKey}=await studio(t),p=make(store),root=origin+base(p);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:780},hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(12000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const el=s=>page.locator(s),errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST'||!r.url().startsWith(origin+'/'))posts.push(r.url())});
  const play=el('[data-ip-try]'),choice=el('[data-ip-choice]'),other=el('[data-ip-alternate]');
  const drive=make(store,'A playable movie. Race a hovercraft through a blizzard.');
  await page.goto(origin+base(drive)+'/idea');
  await play.waitFor();
  assert.equal(await play.innerText(),'Watch & race');
  assert.equal(await other.innerText(),'Walk instead');
  await play.tap();
  await el('[data-tr-skip]').waitFor();
  assert.equal(await el('[data-tr-step]').isVisible(),false);
  await el('[data-tr-skip]').tap();
  await el('[data-ride-target]').filter({hasText:'Gate 1'}).waitFor();
  await el('[data-tr-exit]').tap();
  await other.tap();
  await el('[data-tr-skip]').tap();
  await el('[data-tr-state]').filter({hasText:'Walking'}).waitFor();
  await el('[data-tr-exit]').tap();
  assert.ok(!store.production.latest(drive));
  await page.goto(root+'/idea');
  const shown=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await play.waitFor();
  await shown();
  await el('[data-ip-scrub]').press('End');
  await play.tap();
  await el('[data-tr-return]').tap();
  await play.tap();
  await el('[data-tr-skip]').tap();
  await el('[data-tr-note]').filter({hasText:'You have control'}).waitFor();
  assert.match(await el('[data-tr-state]').innerText(),/^Walking/);
  await el('[data-tr-go=forward]').tap();
  await page.waitForFunction(()=>document.querySelector('[data-tr-time]').textContent==='Pause');
  await el('[data-tr-exit]').tap();
  assert.equal(await el('[data-ip-clock]').innerText(),'96 / 96');
  await choice.selectOption('1');
  await page.waitForFunction(()=>!document.querySelector('[data-ip-message]').textContent);
  assert.equal(await play.innerText(),'Step inside');
  assert.ok(await play.isVisible()&&!await other.isVisible());
  await shown();
  await choice.selectOption('3');
  await play.tap();
  const frame=page.frameLocator('[data-ip-game] iframe');
  await frame.locator('[data-q-action="maker"]').tap();
  assert.equal(await frame.locator('[data-q-count]').innerText(),'Turn 1');
  assert.ok(await frame.locator('body').evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await el('[data-ip-back]').tap();
  await el('[data-ip-game] iframe').waitFor({state:'detached'});
  await shown();
  assert.equal(await choice.inputValue(),'3');
  assert.equal(page.url(),root+'/idea');
  assert.deepEqual(posts,[]);
  assert.deepEqual(errors,[]);
  assert.ok(!store.production.latest(p));
});

test('a shared rule preserves the distinct settings of the film and game and routes to the active project',async t=>{
  const {store,send}=await studio(t);
  const brief='A book. A film on an autumn coast. A stealth game in a forest.';
  const p=make(store,brief);
  const page=await (await send(base(p)+'/idea')).text();
  const seed=page.match(/name="seed" value="([^"]+)"/)[1];
  const rule='Always sunset. A private detail.';
  assert.equal((await send(base(p)+'/production/start',{seed,id:uuid(),rule})).status,303);
  const plan=store.production.latest(p),[book,film,game]=plan.outputs;
  const path=row=>base(p)+'/production/'+plan.id+'/'+row.id+'/setup';
  assert.equal((await send(path(book))).status,404);
  assert.equal((await send(path(film),null,false)).status,303);
  assert.equal((await send(path(film)+'?option=0')).status,400);
  assert.equal((await send(path(game)+'?option=0&option=0')).status,400);
  const child=store.production.separate(p,film.id);
  const data=await (await send(path(film))).json();
  assert.equal(data.rows[0].href,base(child)+'/landscape?piece='+film.id);
  assert.equal(data.rows[0].picture.land.light,'dusk');
  assert.equal(data.rows[0].picture.land.landform,'coast');
  assert.equal(data.rows[0].picture.surface,'autumn');
  assert.doesNotMatch(JSON.stringify(data),/Always sunset|private detail|stealth game/);
  const [stage]=data.rows.filter(r=>r.picture.kind==='scene');
  assert.deepEqual(stage.picture.plan,fromPiece(store,child,film.id,'stage').plan);
  const gameView=await (await send(path(game))).json();
  const level=gameView.rows[0];
  assert.equal(level.picture.genre,'stealth');
  assert.equal(level.href,base(p)+'/levels?piece='+game.id+'&genre=stealth');
  assert.equal((await send(path(game)+'?option=0')).status,200);
  assert.equal((await send(path(game).replace(base(p),base(child)))).status,409);
  const other=make(store,brief);
  const newPage=await (await send(base(other)+'/idea')).text();
  const otherSeed=newPage.match(/name="seed" value="([^"]+)"/)[1];
  const id=uuid();
  await send(base(other)+'/production/start',{id,seed:otherSeed,rule});
  assert.equal((await send(path(game).replace(base(p),base(other)).replace(plan.id,id))).status,404);
});

test('step inside a first shot, take either path and return to the same frame without a save',
  {skip:!chrome,timeout:52000},async t=>{
  const {studioLead}=await import('../src/lead-review.mjs');
  const {specialistConsultant}=await import('../src/specialist-roster.mjs');
  const {tmpdir}=await import('node:os');
  const {store,origin,accessKey}=await studio(t,{runner:{localTextConfigured:true,validateTask(){}}});
  const p=make(store,'A playable film in a signal room at night. Choose between a barred door and a tall window.');
  store.missions.saveScope(p,{mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id,studioLead.id],workspace:tmpdir()});
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(14500);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const el=s=>page.locator(s),errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST'||!r.url().startsWith(origin+'/'))posts.push(r.url())});
  await page.goto(origin+base(p)+'/idea');
  const monitor=el('[data-ip-frame] canvas'),step=el('[data-ip-try]');
  const find=s=>page.locator('dialog.ip-pitch '+s);
  await step.waitFor();
  assert.equal(await step.innerText(),'Step inside');
  assert.equal(await el('[data-ip-choice] option:checked').innerText(),'Film stage');
  await el('[data-ip-scrub]').press('End');
  const end=await el('[data-ip-clock]').innerText();
  assert.equal(end,'120 / 120');
  const original=await monitor.elementHandle();
  await step.tap();
  await find('[data-ip-play]').tap();
  await find('[data-ip-left]').waitFor();
  assert.ok(await el('dialog.ip-pitch').evaluate(d=>d.scrollWidth<=d.clientWidth));
  await find('[data-ip-left]').tap();
  await find('[data-ip-choose]').tap();
  await find('[data-ip-result]').waitFor();
  assert.equal(await find('[data-ip-answer]').innerText(),'Lift the bar');
  await find('[data-exit-shot]').tap();
  assert.ok(await monitor.evaluate((now,before)=>now===before,original));
  assert.equal(await el('[data-ip-clock]').innerText(),end);
  assert.match(await el('[data-ip-message]').innerText(),/Lift the bar/u);
  assert.ok(await step.evaluate(b=>b===document.activeElement));
  await step.tap();
  await find('[data-ip-skip]').tap();
  await find('[data-ip-right]').tap();
  await find('[data-ip-choose]').tap();
  await find('[data-ip-result]').waitFor();
  assert.equal(await find('[data-ip-answer]').innerText(),'Look through the window');
  await page.keyboard.press('Escape');
  await monitor.waitFor();
  assert.equal(await el('[data-ip-clock]').innerText(),end);
  const report=el('[data-ip-report]');
  assert.equal(await el('[name=emphasis]').inputValue(),'');
  assert.match(await report.locator('summary').innerText(),/2 of 2 endings/u);
  await report.locator('summary').tap();
  const draft=await report.locator('[data-ip-for-note]').textContent();
  assert.match(draft,/Watched · Lift the bar/u);
  assert.match(draft,/Took control early · Look through the window/u);
  assert.equal(await el('[name=directionNote]').inputValue(),'');
  await el('[name=directionNote]').fill('Only for me.');
  const team=report.getByRole('button',{name:'Add to team note'});
  await team.tap();
  const note=el('[name=emphasis]');
  assert.equal(await note.inputValue(),draft);
  assert.equal(await el('[name=directionNote]').inputValue(),'Only for me.');
  await team.tap();
  assert.equal(await note.inputValue(),draft);
  await note.fill('Focus on the clue.');
  await team.tap();
  assert.equal(await note.inputValue(),'Focus on the clue.\n'+draft);
  await report.getByRole('button',{name:'Add to my direction'}).tap();
  assert.equal(await el('[name=directionNote]').inputValue(),'Only for me.\n'+draft);
  await el('[data-ip-choice]').selectOption({label:'Cel Studio'});
  assert.ok(await report.isHidden());
  await el('[data-ip-choice]').selectOption({label:'Film stage'});
  await report.locator('summary').tap();
  assert.equal(await report.locator('[data-ip-for-note]').textContent(),draft);
  await report.locator('[data-ip-clear]').tap();
  assert.ok(await report.isHidden());
  assert.equal(await note.inputValue(),'Focus on the clue.\n'+draft);
  assert.equal(store.missions.list(p,5).length,0);
  await el('[data-ip-play]').tap();
  await page.waitForFunction(()=>document.querySelector('[data-ip-play]').textContent==='Pause');
  assert.ok(!store.production.latest(p));
  assert.deepEqual(posts,[]);
  assert.deepEqual(errors,[]);
});

test('one pitch can download each starter without taking the brief, crew or project along',
  {timeout:120000},async t=>{
  const {store,send,other}=await studio(t);
  const p=make(store,'A playable film in a signal room. Choose between a barred door and a tall window. Private wording 465.');
  const {revision,rows,id}=firstPictures(store,store.studioIdea(p));
  const root=base(p)+'/production/first?revision='+revision;
  const names=new Set();
  for(const [i,row] of rows.entries()){
    const response=await send(root+'&offline='+i);
    assert.equal(response.status,200,row.label);
    assert.match(response.headers.get('cache-control'),/no-store/u);
    const name=response.headers.get('content-disposition');
    assert.match(name,/^attachment; filename="GameBrain-[a-z-]+\.html"$/u);
    assert.ok(!names.has(name),name);
    names.add(name);
    const html=await response.text();
    assert.ok(html.includes("default-src 'none'"));
    for(const word of [p,id,revision,'Private wording 465','Studio lead','Choose between a barred door and a tall window.'])
      assert.ok(!html.includes(word),row.label+' leaked '+word);
  }
  assert.equal(names.size,15);
  for(const extra of ['&godot=0&offline=0','&godot=0&option=0','&godot=14&godot=14','&godot=0','&offline=0&option=1','&offline=00','&offline=0&offline=0','&offline=17','&offline=-1'])
    assert.equal((await send(root+extra)).status,400);
  assert.ok(!(await send(root+'&offline=0',undefined,false)).ok);
  assert.equal((await send(root.replace(p,other)+'&offline=0')).status,409);
  assert.ok(!store.production.latest(p));
  assert.equal(store.missions.list(p,5).length,0);
  assert.equal((await send(base(p)+'/production/first',{id,revision,option:'1'})).status,303);
  assert.equal((await send(root+'&offline=0')).status,409);
  assert.equal((await send(root+'&godot=14')).status,409);
  const plan=store.production.latest(p);
  const path=base(p)+'/production/'+plan.id+'/'+plan.outputs[0].id+'/setup';
  assert.equal((await send(path+'?offline=0')).status,200);
});

test('downloaded scene, animation and race open with the network disconnected',
  {skip:!chrome,timeout:85000},async t=>{
  const {pathToFileURL}=await import('node:url');
  const {store,origin,accessKey}=await studio(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const mobile={viewport:{width:375,height:812},hasTouch:true};
  const page=await browser.newPage({...mobile,acceptDownloads:true});
  const copy=await browser.newPage({...mobile,offline:true});
  const errors=[],network=[];
  for(const item of [page,copy]){
    item.setDefaultTimeout(20000);
    item.on('pageerror',e=>errors.push(e.message));
    item.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  }
  copy.on('request',r=>{if(/^https?:/u.test(r.url()))network.push(r.url())});
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const el=s=>page.locator(s);
  async function offline(name){
    const [file]=await Promise.all([page.waitForEvent('download'),el('[data-ip-download]').tap()]);
    assert.equal(file.suggestedFilename(),'GameBrain-'+name+'.html');
    // Use an HTML extension inside the browser's temporary downloads directory.
    const path=(await file.path())+'.html';
    await file.saveAs(path);
    await copy.goto(pathToFileURL(path).href);
    assert.ok(await copy.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  const p=make(store,'A playable film in a signal room. Choose between a barred door and a tall window.');
  await page.goto(origin+base(p)+'/idea');
  await offline('scene');
  await copy.locator('[data-ip-skip]').tap();
  await copy.locator('[data-ip-right]').filter({hasText:'window'}).waitFor();
  await el('[data-ip-choice]').selectOption({label:'Cel Studio'});
  await offline('animation');
  await copy.locator('input').press('End');
  assert.equal(await copy.locator('output').innerText(),'32 / 32');
  await copy.getByRole('button',{name:'Replay'}).tap();
  await copy.getByRole('button',{name:'Pause'}).waitFor();
  const race=make(store,'A book. A 3D racing game over a snowy coast.');
  await page.goto(origin+base(race)+'/idea');
  await offline('race');
  await copy.locator('[data-tr-skip]').tap();
  await copy.locator('[data-ride-target]').filter({hasText:'Gate 1'}).waitFor();
  for(const id of [p,race])assert.ok(!store.production.latest(id));
  assert.deepEqual(network,[]);
  assert.deepEqual(errors,[]);
});

test('trim an idea, cancel and render the exact frames without changing the monitor or uploading',
  {skip:!chrome||!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:80000},async t=>{
  const {promisify}=await import('node:util');
  const {execFile}=await import('node:child_process');
  const {store,origin,accessKey}=await studio(t);
  const p=make(store,'A playable film in a signal room at night. Choose between a barred door and a tall window.');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,acceptDownloads:true});
  page.setDefaultTimeout(26000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const writes=[],errors=[];
  page.on('request',r=>{if(r.method()!=='GET')writes.push(r.method())});
  page.on('pageerror',e=>errors.push(e.message));
  const {promise,resolve}=Promise.withResolvers();
  t.after(resolve);
  await page.route('**/landscape/replay-writer.mjs',async route=>{await promise;await route.continue()});
  await page.goto(origin+base(p)+'/idea');
  const el=name=>page.locator('[data-ip-'+name+']');
  await el('movie').locator('summary').tap();
  const frame=n=>el('scrub').evaluate((e,n)=>{e.value=n;e.dispatchEvent(new Event('input'))},n);
  await frame(2);
  await el('movie-first').tap();
  await frame(3);
  await el('movie-last').tap();
  assert.match(await el('movie-note').innerText(),/at least three frames/u);
  await frame(24);
  await el('movie-last').tap();
  const cut='Frames 3 – 25 · 0.96 s · 24 fps';
  assert.equal(await el('movie-cut').innerText(),cut);
  await el('movie-make').tap();
  await el('movie-stop').tap();
  resolve();
  assert.ok(await el('movie-file').isHidden());
  assert.equal(await el('movie-cut').innerText(),cut);
  await el('movie-make').tap();
  await el('movie-file').waitFor();
  assert.match(await el('movie-file').getAttribute('download'),/^GameBrain-scene-3-25\.(mp4|webm)$/u);
  const [file]=await Promise.all([page.waitForEvent('download'),el('movie-file').tap()]);
  const {stdout}=await promisify(execFile)(process.env.GAMEBRAIN_FFPROBE||'ffprobe',
    ['-v','error','-count_frames','-show_entries','stream=codec_type,width,height,r_frame_rate,nb_read_frames','-of','json',await file.path()]);
  assert.deepEqual(JSON.parse(stdout).streams,[{codec_type:'video',width:1280,height:720,r_frame_rate:'24/1',nb_read_frames:'23'}]);
  await file.delete();
  assert.equal(await el('clock').innerText(),'25 / 120');
  assert.ok(await el('movie').evaluate(e=>e.scrollWidth<=e.clientWidth));
  await el('choice').selectOption({label:'Cel Studio'});
  await el('movie').locator('summary').tap();
  assert.ok(await el('movie-file').isHidden());
  assert.equal(await el('movie-file').getAttribute('href'),null);
  assert.match(await el('movie-cut').innerText(),/^Frames 1 – 32 /u);
  assert.deepEqual(writes,[]);
  assert.deepEqual(errors,[]);
  assert.ok(!store.production.latest(p));
});

test('a temporary shared preview is private, scoped to one visible piece and expires at save',async t=>{
  const {store,send}=await studio(t);
  const p=make(store,'A book. A film with two guards on a rooftop. A stealth game in the forest. Private phrase 441.');
  const url=base(p)+'/production/first?proposal=';
  const html=await (await send(base(p)+'/idea')).text();
  const seed=html.match(/name="seed" value="([a-f0-9]{64})"/u)[1];
  const before=url+seed;
  const frame=await send(before+'&piece=1');
  assert.equal(frame.status,200);
  assert.match(frame.headers.get('cache-control'),/no-store/u);
  const menu=await frame.json();
  assert.equal(menu.title,'Film');
  assert.equal(menu.rows[0].picture.plan.set,'terrace');
  assert.ok(menu.rows.every(x=>!x.href));
  assert.ok(!JSON.stringify(menu).includes('Private phrase'));
  assert.equal((await send(before+'&piece=1&option=0')).status,400);
  assert.equal((await send(before+'&piece=0')).status,404);
  assert.equal((await send(before+'&piece=99')).status,404);
  for(const extra of ['','&piece=01','&piece=1&piece=2','&piece=1&option=0&option=1','&piece=1&draft=1'])
    assert.equal((await send(before+extra)).status,400);
  const game=before+'&piece=2';
  assert.equal((await send(game+'&option=0')).status,200);
  const files=await gameKit(await send(game+'&godot=0'));
  assert.ok(files['godot/Rules.gd']);
  assert.ok(!files['index.html'].includes('Private phrase'));
  assert.ok(!(await send(game+'&godot=0',undefined,false)).ok);
  const other=make(store,'A film. A game.');
  assert.equal((await send(game.replace(p,other))).status,409);
  assert.ok(!store.production.latest(p));
  assert.equal((await send(base(p)+'/production/start',{id:uuid(),seed,rule:''})).status,303);
  assert.equal((await send(game)).status,409);
  assert.equal((await send(game+'&option=0')).status,409);
  assert.equal((await send(game+'&godot=0')).status,409);
});

test('previewing different parts of a pitch keeps the chosen editor and frame through a shared save',
  {skip:!chrome,timeout:48000},async t=>{
  const {store,origin,accessKey}=await studio(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(10000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const el=s=>page.locator(s),errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST'||!r.url().startsWith(origin+'/'))posts.push(r.url())});
  const p=make(store,'A book. An anime film on the moonlit rooftop. A stealth game in a forest.');
  const ready=async()=>{
    await el('[data-ip-controls]:not([hidden])').waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  };
  await page.goto(origin+base(p)+'/idea');
  await ready();
  const pick=el('[data-ip-pick]'),choose=el('[data-ip-choice]'),clock=el('[data-ip-clock]');
  assert.equal(await pick.locator('option').count(),2);
  await el('[name=rule]').fill('Keep the moon visible.');
  await choose.selectOption({label:'Film stage'});
  await ready();
  await el('[data-ip-variation]').selectOption('style-comic');
  await ready();
  await el('[data-ip-scrub]').press('End');
  const last=await clock.innerText();
  await pick.selectOption({label:'Game'});
  await ready();
  await el('[data-ip-try]').tap();
  await page.frameLocator('[data-ip-game] iframe').locator('[data-lv-stats]').waitFor();
  await el('[data-ip-back]').tap();
  await pick.selectOption({index:0});
  await ready();
  assert.equal(await clock.innerText(),last);
  assert.equal(await el('[name=rule]').inputValue(),'Keep the moon visible.');
  assert.equal(await el('[data-ip-variation]').inputValue(),'style-comic');
  assert.deepEqual(posts,[]);
  assert.ok(!store.production.latest(p));
  await el('[data-start-together] button').tap();
  await el('[data-piece-view]:not([hidden]) [data-ip-controls]:not([hidden])').waitFor();
  assert.equal(await pick.count(),0);
  assert.equal(await choose.locator('option:checked').innerText(),'Film stage');
  assert.equal(await clock.innerText(),last);
  assert.match(await el('[data-piece-view]:not([hidden]) [data-piece-go]').getAttribute('href'),/film-stage\?startPiece=/u);
  assert.equal(store.production.latest(p).outputs.length,3);
  assert.equal(await el('[data-ip-variation]').inputValue(),'style-comic');
  assert.match(await el('[data-piece-view]:not([hidden]) [data-piece-go]').getAttribute('href'),/~style-comic$/u);
  await el('[data-ip-team]').tap();
  await el('[data-starter] [data-ip-kind=scene]').waitFor();
  assert.equal(await clock.innerText(),last);
  assert.equal(await el('[data-ip-variation]').inputValue(),'style-comic');
  assert.match(await el('[data-starter-ask]').getAttribute('href'),/canvas\?studioWork=starter\./u);
  assert.deepEqual(posts,[origin+base(p)+'/production/start']);
  assert.deepEqual(errors,[]);
});

test('changing pieces keeps the private rule and the last editor and frame for each piece',
  {skip:!chrome,timeout:60000},async t=>{
  const {store,origin,accessKey}=await studio(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(12000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const el=s=>page.locator(s),errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST'||!r.url().startsWith(origin+'/'))posts.push(r.url())});
  const p=make(store,'A book. A film on an autumn coast. A stealth game in a forest.');
  const tab=name=>page.getByRole('tab',{name,exact:true});
  const ready=async text=>{
    await el('[data-ip-title]').filter({hasText:text+' ·'}).waitFor();
    await page.waitForFunction(()=>!document.querySelector('[data-ip-message]').textContent);
    assert.ok(await el('[data-ip-frame] canvas').isVisible());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  };
  const rule='Always sunset.';
  await page.goto(origin+base(p)+'/idea');
  await el('[name=directionNote]').fill('Draft for later');
  await el('[name=rule]').fill(rule);
  await el('[data-start-together] button').tap();
  await tab('Film').tap();
  await ready('Film');
  assert.match(await el('[data-ip-summary]').innerText(),/Coast · Sunset/);
  await el('[data-ip-choice]').selectOption({label:'Cel Studio'});
  await ready('Film');
  await el('[data-ip-scrub]').press('End');
  const clock=await el('[data-ip-clock]').innerText();
  assert.notEqual(clock.split(' ')[0],'1');
  await tab('Game').tap();
  await ready('Game');
  assert.match(await el('[data-piece-go]:visible').innerText(),/Stealth level/);
  await el('[data-ip-try]').tap();
  await page.frameLocator('[data-ip-game] iframe').locator('[data-lv-stats]').waitFor();
  await el('[data-ip-back]').tap();
  await tab('Book').tap();
  assert.equal(await el('[data-saved-picture]').isVisible(),false);
  assert.equal(await el('[data-piece-go]:visible').getAttribute('href'),base(p)+'/manuscript');
  await tab('Film').tap();
  await ready('Film');
  assert.equal(await el('[data-ip-clock]').innerText(),clock);
  assert.equal(await el('[data-shared-rule]').textContent(),rule);
  assert.equal(await el('[name=directionNote]').inputValue(),'Draft for later');
  assert.deepEqual(posts,[origin+base(p)+'/production/start']);
  const film=store.production.latest(p).outputs[1];
  await el('[data-piece-go]:visible').tap();
  await page.waitForURL(origin+base(p)+'/cels?piece='+film.id);
  assert.deepEqual(errors,[]);
});

function makePlan(store){
  const brief='A book. A playable film on a mountain at dawn. A stealth game.';
  const project=make(store,brief);
  const plans=store.production;
  const plan=plans.save(project,{id:uuid(),parent:null,vision:brief,outputs:['book','interactive','game'].map(k=>firstOutput(k))});
  const [book,film,game]=plan.outputs,child=plans.separate(project,film.id);
  const levels={production:game.id,id:uuid(),previous:null,copied:null,workflow:null,sources:[],
    data:{...fromPiece(store,project,game.id,'levels','stealth').data,title:'First patrol'}};
  const keepLevel=payload=>plans.work.keep(project,'level',payload,(data,token)=>store.levels.save(project,data,token));
  keepLevel(levels);
  const best={...levels,id:uuid(),data:{...levels.data,title:'Second patrol'}};
  keepLevel(best);
  const {land,surface}=fromPiece(store,child,film.id,'landscape');
  const opening={production:film.id,id:uuid(),previous:null,copied:null,workflow:null,title:'Dawn light',sources:[],
    data:{kind:landKind,land,surface,frame:{turn:4,tilt:19,distance:185,clock:3}}};
  plans.work.keep(child,'landscape',opening,(body,token)=>store.landscapes.save(child,body,token));
  return {book,film,game,plan,child,project,best,opening};
}

test('project home resumes the newest save from each piece even after a rename or an unrelated editor save',async t=>{
  const {store,send}=await studio(t);
  const {book,film,game,plan,child,project,best,opening}=makePlan(store);
  const home=base(project),world=base(child)+'/landscape/'+opening.id,level=home+'/levels/'+best.id;
  const plans=store.production;
  const row=(html,kind)=>html.match(/<li class="pj-piece"[^]*?<\/li>/gu).find(line=>line.includes('data-piece="'+kind+'"'));
  const matches=async()=>{
    const html=await (await send(home)).text();
    assert.ok(row(html,'book').includes(home+'/manuscript'));
    assert.ok(row(html,'interactive').includes('href="'+world+'"'));
    assert.ok(row(html,'game').includes('href="'+level+'"'));
    assert.match(row(html,'game'),/Second patrol/);
    assert.doesNotMatch(row(html,'game'),/First patrol|Dawn light|Unrelated/);
    assert.doesNotMatch(row(html,'interactive'),/Second patrol/);
    assert.match(row(html,'interactive'),/Dawn light/);
    assert.match(row(html,'interactive'),/Linked project/);
    assert.doesNotMatch(html,/data-pj-preview/);
    return html;
  };
  await matches();
  const change=(piece,name)=>({...firstOutput(piece.kind),source:piece.id,name});
  const next=plans.save(project,{id:uuid(),parent:plan.id,vision:plan.vision,
    outputs:[change(book,'Book'),change(game,'Night watch'),change(film,'Journey')]});
  const {production,...args}=best;
  store.levels.save(project,{...args,id:uuid(),data:{...args.data,title:'Unrelated'}});
  const revised=await matches();
  assert.match(row(revised,'game'),/Night watch/);
  for(const href of [world,level])assert.equal((await send(href)).status,200);
  const third=plans.save(project,{id:uuid(),parent:next.id,vision:plan.vision,
    outputs:[change(next.outputs[0],'Book'),firstOutput('game'),change(next.outputs[2],'Journey')]});
  const fresh=row(await (await send(home)).text(),'game');
  assert.doesNotMatch(fresh,/Second patrol|Resume in/);
  assert.ok(fresh.includes('href="'+home+'/idea#make-'+third.outputs[1].id+'"'));
});

test('a creator can preview one pitch, a specific tab of a saved plan or a setup without an idea',async t=>{
  const {store,send,p}=await studio(t);
  const who=make(store);
  const initial=await (await send(base(who))).text();
  assert.ok(initial.includes('href="'+base(who)+'/idea" data-pj-preview'));
  assert.ok(!store.production.latest(who));
  const plan=store.production.save(p,{id:uuid(),parent:null,vision:'A game on a voxel island.',outputs:[firstOutput('game')]});
  const path=base(p)+'/levels?piece='+plan.outputs[0].id+'&genre=voxel';
  assert.ok((await (await send(base(p))).text()).includes('href="'+path.replace('&','&amp;')+'" data-pj-preview'));
  assert.equal((await send(path)).status,200);
});

test('preview all fifteen alternatives on a phone and open the film without dispatch or an earlier save',
  {skip:!chrome,timeout:60000},async t=>{
  const {store,origin,accessKey}=await studio(t),p=make(store),root=origin+base(p);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(12000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const el=s=>page.locator(s),errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST'||!r.url().startsWith(origin+'/'))posts.push(r.url())});
  await page.goto(root+'/idea');
  const choice=el('[data-ip-choice]'),action=el('[data-first-picture] [type=submit]');
  assert.equal(await choice.locator('option').count(),15);
  for(const index of [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,0]){
    await choice.selectOption(String(index));
    await page.waitForFunction(()=>!document.querySelector('[data-ip-message]').textContent);
    assert.ok(await el('[data-ip-frame] '+(index<9?'canvas':'svg')).isVisible());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(index===0){
      assert.ok(await action.evaluate(a=>a.getBoundingClientRect().bottom<=innerHeight));
      await el('[data-ip-scrub]').press('End');
      assert.equal(await el('[data-ip-clock]').innerText(),'96 / 96');
      await el('[data-ip-play]').tap();
      await page.waitForFunction(()=>document.querySelector('[data-ip-play]').textContent==='Pause');
    }
  }
  assert.deepEqual(posts,[]);
  assert.ok(!store.production.latest(p));
  await action.tap();
  await el('[data-landscape]:not([inert])').waitFor();
  assert.equal(page.url(),root+'/landscape?piece='+store.production.latest(p).outputs[0].id);
  assert.deepEqual(posts,[root+'/production/first']);
  assert.deepEqual(errors,[]);
});
