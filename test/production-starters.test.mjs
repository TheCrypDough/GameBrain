import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {chromium} from 'playwright-core';
import {firstAction} from '../src/cels/study.mjs';
import {studio} from './fixtures/scene-studio.mjs';
import {firstOutput,formats,setupDirection} from '../src/production/plan.mjs';
import {fromPiece,pieceChoices} from '../src/production/starters.mjs';

const shoot=()=>({id:uuid(),parent:null,
  vision:'A private outline about a western. No part of the private outline should travel.',
  outputs:[
    {...firstOutput('game'),name:'Hidden carnival',action:'A stealth game in a museum at night with one guard. Take it slow.'},
    {...firstOutput('film'),name:'The hidden rehearsal',action:'Two friends running across a plaza. Two shots. A low angle. A 6 second anime scene at night.'},
    {...firstOutput('animation'),name:'Hidden turn',action:'A portrait ink drawing at 8 fps. A woman turns to listen.'},
    {...firstOutput('film'),name:'The other rehearsal',action:'One shot. A solo performer walking in a studio with warm light. No neon.'}
  ]});
const enter=(owner,item)=>'/studio/projects/'+owner+'/production/'+item.plan+'/'+item.id;

test('the first pass respects separate directions, exclusions, duplicate formats and settings-only links',()=>{
  const {outputs}=shoot();
  for(const [i,row] of outputs.entries()){
    const choices=pieceChoices({vision:'A snow scene in a game.',outputs},row);
    assert.doesNotMatch(JSON.stringify(choices),/hidden|rehearsal|snow scene|carnival/iu);
    const {summary:s,label}=choices[0];
    if(!i){
      assert.equal(label,'Stealth level');
      assert.match(s,/Gallery.*Orchid.*One/);
    }
    if(i===1)assert.match(s,/Two stand-ins.*Anime.*2 shots.*6s/);
    if(i===2)assert.match(s,/Look around.*Ink.*portrait.*8 poses/);
    if(i===3){
      assert.match(s,/Solo stand-in.*1 shot/);
      assert.doesNotMatch(s,/Neon|Anime/);
    }
  }
  const vision='A game in a winter forest. A film with a duel in a plaza. A book about a neon garden.';
  const plan={vision,outputs:['game','film','book'].map(firstOutput)};
  assert.match(setupDirection(plan,plan.outputs[0]),/winter forest/);
  assert.doesNotMatch(setupDirection(plan,plan.outputs[0]),/duel|plaza|neon/);
  const named={...firstOutput('film'),name:'Crosswind'};
  assert.match(setupDirection({vision:'A solo night film.',outputs:[named]},named),/solo night/);
  plan.outputs.push(firstOutput('film'));
  assert.equal(setupDirection(plan,plan.outputs[1]),'');
  for(const kind of Object.keys(formats)){
    const row={...firstOutput(kind),id:uuid()};
    const choices=pieceChoices({outputs:[row],vision:'Private line'},row);
    assert.equal(new Set(choices.map(x=>x.path)).size,choices.length);
    assert.ok(choices.length>=2);
    for(const {path} of choices)assert.match(path,/^\/(?:(?:cels\?piece|landscape\?piece|film-stage\?startPiece)=[a-f0-9-]+|(?:levels|workspace\/challenge)\?piece=[a-f0-9-]+&genre=\w+)$/u);
  }
});

test('each editor accepts only its target and the selected version, never another production or a saved editor state',async t=>{
  const {store,p,other,send}=await studio(t);
  const plans=store.production;
  const plan=plans.save(p,shoot()),[game,film,cel]=plan.outputs;
  const child=plans.separate(p,film.id);
  const base=k=>'/studio/projects/'+k;
  const url=(k,editor)=>base(k)+'/'+editor+(editor==='film-stage'?'?startPiece=':'?piece=')+film.id;
  const setup=fromPiece(store,child,film.id,'stage');
  assert.equal(setup.plan.light,'frost');
  assert.equal(setup.plan.shots[0].height,'low');
  assert.equal(setup.back.link,enter(p,film));
  assert.equal(setup.plan.shots.reduce((n,s)=>n+s.frames,0),144);
  assert.equal(setup.plan.set,'nightcourt');
  assert.doesNotMatch(JSON.stringify(setup),/hidden|rehearsal|private outline/iu);
  assert.throws(()=>fromPiece(store,p,film.id,'stage'));
  assert.throws(()=>fromPiece(store,other,film.id,'stage'));
  assert.throws(()=>fromPiece(store,child,film.id,'levels','quest'));
  for(const {path} of pieceChoices(plan,game)){
    const res=await send(base(p)+path);
    assert.equal(res.status,200,path);
    const html=await res.text();
    assert.ok(html.includes(enter(p,game)));
    assert.doesNotMatch(html,/Hidden carnival|The hidden rehearsal|private outline/i);
  }
  for(const editor of ['cels','film-stage']){
    assert.equal((await send(url(p,editor))).status,404);
    assert.equal((await send(url(other,editor))).status,404);
    assert.equal((await send(url(child,editor)+'&idea=1')).status,400);
    assert.equal((await send(url(child,editor)+'&piece='+cel.id)).status,400);
  }
  assert.equal((await send(base(p)+'/levels?piece='+game.id+'&genre=prototype')).status,400);
  assert.equal((await send(base(p)+'/levels?piece='+game.id+'&genre=quest&idea=1')).status,400);
  const changed=plans.save(p,{id:uuid(),vision:plan.vision,parent:plan.id,outputs:[
    {...firstOutput('film'),source:film.id,action:'One shot on a studio floor. Warm light.'}
  ]});
  assert.equal(fromPiece(store,child,changed.outputs[0].id,'stage').plan.shots.length,1);
  assert.equal(fromPiece(store,child,film.id,'stage').plan.shots.length,2);
  assert.equal(store.actors.page(child).rows.length,0);
  assert.equal(store.levels.page(p).rows.length,0);
  assert.equal(store.cels.page(p).rows.length,0);
  assert.equal(store.missions.list(child,1).length,0);
  assert.equal(store.missions.list(p,1).length,0);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a phone opens, edits and keeps a linked film, a hand-drawn motion and a playable level from one plan',{skip:!chrome},async t=>{
  const {store,p,origin,accessKey}=await studio(t);
  const plan=store.production.save(p,shoot()),[game,film,drawing]=plan.outputs;
  const child=store.production.separate(p,film.id);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(14000);
  const errors=[],el=s=>page.locator(s);
  page.on('pageerror',err=>errors.push(err.message));
  page.on('request',req=>{if(!req.url().startsWith(origin+'/'))errors.push(req.url())});
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  async function open(row){
    await page.goto(origin+enter(p,row));
    await el('[data-piece-preview] summary').tap();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await el('[data-piece-preview] a.action').tap();
    await el('a[href="'+enter(p,row)+'"]').first().waitFor();
  }
  await open(film);
  const stage=el('[data-film-stage]:not([inert])');
  await stage.waitFor();
  assert.equal(new URL(page.url()).pathname,'/studio/projects/'+child+'/film-stage');
  assert.equal(store.actors.page(child).rows.length,0);
  await el('[data-fs-tab="cast"]').tap();
  await el('[data-fs-performer="a"][data-fs-trait="motion"]').selectOption('walk');
  await el('[data-fs-save]').tap();
  await page.waitForURL('**/actors/*/stage/*');
  await stage.waitFor();
  const saved=JSON.parse(await stage.getAttribute('data-film-stage'));
  assert.equal(saved.plan.style.source,'anime');
  assert.equal(saved.lead.data.motion,'walk');
  assert.equal(saved.plan.shots.length,2);
  const latest=row=>store.production.work.list(p,row.id).rows[0];
  assert.equal(origin+latest(film).href,page.url());
  await el('[data-piece-origin] a').tap();
  await page.waitForURL(origin+enter(p,film));
  assert.equal(await el('[data-piece-saved]').count(),1);
  const item=latest(film);
  const [settings]=store.production.work.compare(p,film.id,item.id,item.id);
  assert.equal(settings.settings.Shots,'2');
  assert.match(settings.settings['Shot 1'],/Low angle/);
  assert.doesNotMatch(JSON.stringify(settings.settings),/hidden rehearsal|NaN/iu);
  await el('[data-open-specialists]').tap();
  await stage.waitFor();
  await el('[data-fs-team][open]').waitFor();
  assert.match(await el('[data-fs-ask]').innerText(),/shot 1/iu);
  assert.equal(await el('[data-fs-prepare]').isVisible(),true);
  await page.goto(origin+enter(p,film));
  await el('[data-piece-saved]').first().tap();
  await stage.waitFor();
  assert.equal(page.url(),origin+latest(film).href);
  assert.equal(await el('[data-keep-piece]').isChecked(),true);
  assert.equal(store.actors.page(p).rows.length,0);
  await open(drawing);
  const draw=k=>el('[data-cel="'+k+'"]');
  await draw('strip').locator('button').first().waitFor();
  assert.equal(await draw('name').inputValue(),'Look around');
  await draw('play').tap();
  await page.waitForFunction(()=>document.querySelector('[data-cel=seek]').valueAsNumber>1);
  await draw('play').tap();
  await draw('name').fill('Turn once');
  await draw('save').tap();
  await page.waitForURL('**/cels/*');
  const clip=store.cels.open(p,page.url().split('/').at(-1)).clip;
  assert.equal(clip.name,'Turn once');
  assert.equal(clip.size,'portrait');
  assert.equal(clip.poses.length,16);
  assert.equal(origin+latest(drawing).href,page.url());
  const drawingWork=latest(drawing).id;
  const [drawn]=store.production.work.compare(p,drawing.id,drawingWork,drawingWork);
  assert.match(drawn.settings['Drawing 1'],/3 frames/);
  assert.equal(drawn.settings.Drawings,'16');
  await el('[data-keep-piece]').uncheck();
  await draw('name').fill('Separate test');
  const prior=page.url();
  await draw('save').tap();
  await page.waitForURL(u=>u.href!==prior);
  assert.equal(origin+latest(drawing).href,prior);
  assert.equal(store.production.work.list(p,drawing.id).rows.length,1);
  assert.equal(store.cels.open(p,page.url().split('/').at(-1)).clip.name,'Separate test');
  await page.reload();
  assert.equal(await el('[data-piece-origin]').count(),0);
  await page.goto(origin+enter(p,drawing));
  await el('[data-open-specialists]').tap();
  await el('details.drawing-notes[open]').waitFor();
  await open(game);
  await el('[data-lv-game]:not([inert])').waitFor();
  const config=JSON.parse(await el('[data-lv-game]').getAttribute('data-lv-game'));
  assert.equal(config.data.route,'Gallery');
  assert.equal(config.data.guards,'One');
  await el('[data-lv-tab="route"]').tap();
  await el('[data-lv-setting="route"]').selectOption('Hangar');
  await el('[data-lv-save]').tap();
  await el('[data-lv-html]').waitFor();
  const take=store.levels.open(p,page.url().split('/').at(-1));
  assert.equal(take.data.route,'Hangar');
  assert.equal(take.data.theme,'Orchid');
  assert.equal(origin+latest(game).href,page.url());
  await el('[data-piece-origin] a').tap();
  await page.waitForURL(origin+enter(p,game));
  assert.equal(await el('[data-piece-saved]').first().getAttribute('href'),latest(game).href);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await el('[data-piece-saved]').first().tap();
  await el('[data-lv-game]:not([inert])').waitFor();
  assert.equal(JSON.parse(await el('[data-lv-game]').getAttribute('data-lv-game')).data.route,'Hangar');
  assert.doesNotMatch(JSON.stringify([take.data,clip,saved.plan]),/private outline|hidden carnival|The hidden rehearsal/i);
  assert.equal(store.missions.list(p,1).length,0);
  assert.equal(store.missions.list(child,1).length,0);
  assert.deepEqual(errors,[]);
});


test('production saves are atomic, stable on retry, isolated by piece and pinned across plan changes',async t=>{
  const {store,p,other,send}=await studio(t);
  const {production:plans,cels}=store;
  const {work}=plans;
  const plan=plans.save(p,shoot()),[game,film,drawing]=plan.outputs;
  const newDrawing=()=>({production:drawing.id,previous:null,workflow:null,id:uuid(),clip:firstAction(fromPiece(store,p,drawing.id,'cels'))});
  const keep=(body,target=p)=>work.keep(target,'drawing',body,(data,token)=>cels.save(target,data,token));
  const list=()=>work.list(p,drawing.id);
  const first=newDrawing();
  first.clip.name='Portrait <script>oops</script>';
  assert.equal(keep(first).id,first.id);
  assert.equal(keep(first).id,first.id);
  assert.throws(()=>keep({...first,production:film.id}),/different save/);
  assert.throws(()=>keep(newDrawing(),other));
  const without=newDrawing();
  const {production,...privateCopy}=without;
  const unlisted=keep(privateCopy);
  assert.throws(()=>keep(without),/different save/);
  assert.equal(work.back(p,'drawing',unlisted.id),null);
  assert.equal(list().rows.length,1);
  const exact=work.back(p,'drawing',first.id);
  assert.equal(exact.link,enter(p,drawing));
  assert.equal(work.back(other,'drawing',first.id),null);
  assert.equal(work.list(p,game.id).rows.length,0);
  assert.equal(list().rows[0].title,first.clip.name);
  assert.deepEqual([...work.atStart(p,plan.id)],[[drawing.id,list().rows[0]]]);
  assert.equal(work.atStart(other,plan.id).size,0);
  assert.doesNotMatch(await (await send(enter(p,drawing))).text(),/<script>oops/);
  const failed=newDrawing();
  assert.throws(()=>work.keep(p,'drawing',failed,(data,token)=>{
    cels.save(p,data,token);
    throw new Error('Stop the write.');
  }),/Stop the write/);
  assert.throws(()=>cels.open(p,failed.id));
  assert.equal(list().rows.length,1);
  for(let i=1;i<=24;i++)keep(newDrawing());
  assert.equal(list().rows.length,24);
  const {before}=list();
  assert.ok(before);
  const older=work.list(p,drawing.id,before);
  assert.equal(older.rows.length,1);
  assert.ok(older.rows[0].href.endsWith('/cels/'+first.id));
  assert.equal((await send(enter(p,game)+'?before='+before)).status,404);
  const html=await (await send(enter(p,drawing)+'?before='+before)).text();
  assert.ok(html.includes(older.rows[0].href));
  assert.equal((await send(enter(p,drawing)+'?before='+before+'&before='+before)).status,400);
  const fresh=plans.save(p,{id:uuid(),parent:plan.id,vision:plan.vision,outputs:[
    {...firstOutput('animation'),source:drawing.id,name:'Alternate'}]});
  const next=fresh.outputs[0];
  assert.equal(work.list(p,next.id).rows.length,24);
  assert.deepEqual(work.atStart(p,fresh.id).get(next.id),list().rows[0]);
  const current=keep({...newDrawing(),production:next.id}).id;
  assert.ok(work.list(p,next.id).rows[0].href.endsWith(current));
  assert.ok(!list().rows.some(i=>i.href.endsWith(current)));
  assert.equal(work.back(p,'drawing',current).version,2);
  const stale=newDrawing(),child=plans.separate(p,next.id);
  assert.equal(work.atStart(p,fresh.id).size,0);
  assert.throws(()=>keep(stale));
  assert.equal(work.back(p,'drawing',first.id).piece,null);
  assert.ok((await (await send(enter(p,next))).text()).includes('Original project'));
  assert.equal(keep(stale,child).id,stale.id);
  assert.equal(work.list(p,next.id).rows[0].project,child);
  assert.deepEqual(work.atStart(p,fresh.id).get(next.id),work.list(p,next.id).rows[0]);
  assert.equal(work.back(child,'drawing',stale.id).link,enter(p,drawing));
});


function makeLevel(store,p,row,title,previous=null){
  const data=fromPiece(store,p,row.id,'levels','stealth').data;
  if(previous){data.exposure=0.5;data.pace=2;data.route='Hangar';}
  const payload={production:row.id,previous,workflow:null,id:uuid(),copied:null,sources:[],data:{...data,title}};
  store.production.work.keep(p,'level',payload,(body,token)=>store.levels.save(p,body,token));
  return store.production.work.list(p,row.id).rows[0];
}

test('saved pieces let a new creator switch editors and resume the exact save on a phone',{skip:!chrome},async t=>{
  const {store,origin,accessKey}=await studio(t);
  const p=store.exploreIdea({requestId:uuid(),brief:'A film, a game and an illustrated book about a missing key.'});
  const base=origin+'/studio/projects/'+p;
  const plan=store.production.save(p,shoot()),[game,film,drawing]=plan.outputs;
  const child=store.production.separate(p,film.id);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:740},hasTouch:true});
  const faults=[];
  page.on('pageerror',e=>faults.push(e.message));
  page.setDefaultTimeout(12000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(base+'/idea');
  const choose=row=>page.getByRole('tab',{name:row.name,exact:true});
  const link=page.locator('[data-piece-go]:visible');
  const note=page.locator('[name=directionNote]');
  await note.fill('Keep my unsent direction.');
  assert.equal(await choose(game).getAttribute('aria-selected'),'true');
  await choose(game).press('ArrowRight');
  assert.equal(await link.getAttribute('href'),'/studio/projects/'+child+'/film-stage?startPiece='+film.id);
  await choose(drawing).tap();
  assert.equal(await link.getAttribute('href'),'/studio/projects/'+p+'/cels?piece='+drawing.id);
  assert.equal(await note.inputValue(),'Keep my unsent direction.');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  await page.getByText('Other crews and rehearsals').tap();
  assert.ok(await page.locator('[data-idea-team]').isVisible());
  await choose(game).tap();
  await link.tap();
  await page.waitForURL(base+'/levels?piece='+game.id+'&genre=stealth');
  const kept=makeLevel(store,p,game,'Front <b>door</b>');
  await page.goto(base+'/idea');
  assert.equal(await link.getAttribute('href'),kept.href);
  assert.ok((await page.locator('[data-piece-view]:visible').innerText()).includes('Front <b>door</b>'));
  await link.tap();
  await page.waitForURL(origin+kept.href);
  assert.equal(store.missions.list(p,3).length,0);
  assert.deepEqual(faults,[]);
});

test('a saved passage translates to editor settings only on its own piece, project and version',async t=>{
  const {store,p,other,send}=await studio(t);
  const vision='🔑 The private crossing.\r\nAt midnight two friends run across the rooftop. One shot.';
  const data=shoot(),plan=store.production.save(p,{...data,vision});
  const [game,film]=plan.outputs;
  const child=store.production.separate(p,film.id);
  const url=enter(p,film)+'/passage';
  const text=plan.vision.replace(/\r\n?/g,'\n');
  const part=text.indexOf('At')+'.'+text.length;
  const res=await send(url,{part});
  assert.equal(res.status,200);
  const {choices}=await res.json();
  assert.equal(choices.length,3);
  assert.ok(choices[2].url.endsWith('/landscape?piece='+film.id+'.'+part));
  assert.match(choices[0].summary,/Midnight rooftop.*1 shot/);
  assert.ok(choices[1].url.endsWith('/cels?piece='+film.id+'.'+part));
  assert.ok(choices[0].url.startsWith('/studio/projects/'+child+'/'));
  const key=new URL(choices[0].url,'http://studio').searchParams.get('startPiece');
  const draft=fromPiece(store,child,key,'stage');
  assert.equal(draft.plan.set,'nightroof');
  assert.equal(draft.plan.shots.length,1);
  assert.equal(draft.back.piece,film.id);
  assert.equal(fromPiece(store,child,key,'cels').theme,'night');
  assert.throws(()=>fromPiece(store,p,key,'stage'));
  assert.doesNotMatch(JSON.stringify([choices,draft]),/private crossing|run across|hidden rehearsal/i);
  assert.equal((await send(url,{part},false)).status,401);
  assert.equal((await send(url,{part},true,'http://elsewhere.test')).status,403);
  assert.equal((await send(enter(other,film)+'/passage',{part})).status,404);
  assert.equal((await send(url.replace(film.id,uuid()),{part})).status,404);
  for(const bad of ['','1.8','0.1','2.3','5.5','6.4','0.9999','5e0.9','0.10.5','00.2']){
    assert.equal((await send(url,{part:bad})).status,400,bad);
    assert.throws(()=>fromPiece(store,child,film.id+'.'+bad,'stage'));
  }
  assert.equal(pieceChoices(plan,game,part)[0].label,'Stealth level');
  store.production.save(p,{id:uuid(),parent:plan.id,vision:'A later version.',outputs:[{...firstOutput('film'),source:film.id}]});
  assert.equal((await send(url,{part})).status,409);
  assert.equal(fromPiece(store,child,key,'stage').plan.set,'nightroof');
  assert.equal(store.actors.page(child).rows.length,0);
  assert.equal(store.missions.list(p,3).length,0);
});

test('try a sentence or a highlighted passage across formats on a phone and keep an exact scene',{skip:!chrome},async t=>{
  const {store,origin,accessKey}=await studio(t);
  const scene='At midnight two friends run across a rooftop.';
  const brief='An animated film, illustrated book and playable movie. '+scene+' A stealth game in a museum.';
  const p=store.exploreIdea({requestId:uuid(),brief});
  const base=origin+'/studio/projects/'+p;
  const plan=store.production.save(p,{id:uuid(),parent:null,vision:brief,outputs:['film','book','interactive'].map(k=>firstOutput(k))});
  const [film,book,play]=plan.outputs;
  const child=store.production.separate(p,play.id);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:740},hasTouch:true});
  page.setDefaultTimeout(12000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(base+'/idea');
  const get=sel=>page.locator(sel);
  const choose=row=>page.getByRole('tab',{name:row.name,exact:true}).tap();
  await get('[data-passage] > summary').tap();
  await get('[data-sentence]').selectOption({index:2});
  await get('[data-try-go][href*="'+film.id+'."]').waitFor();
  assert.equal(await get('[data-excerpt]').innerText(),scene);
  assert.match(await get('[data-try-result]').innerText(),/Midnight rooftop/);
  await get('[data-try-editor]').selectOption({label:'Cel Studio'});
  assert.ok((await get('[data-try-go]').getAttribute('href')).includes('/cels?piece='));
  await choose(book);
  await choose(play);
  await get('[data-try-go][href*="'+play.id+'."]').waitFor();
  assert.equal(await get('[data-try-editor] option').count(),15);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  await get('[data-selection] summary').tap();
  const mark=words=>get('[data-vision]').evaluate((e,text)=>{
    const i=e.value.indexOf(text);
    e.setSelectionRange(i,i+text.length);
  },words);
  await mark('');
  await get('[data-preview]').tap();
  assert.equal(await get('[data-try-go]').getAttribute('href'),null);
  await mark('midnight two friends run across a rooftop');
  await get('[data-preview]').tap();
  await get('[data-try-go][href*="'+play.id+'."]').waitFor();
  // A rooftop is already a playable set. The landscape remains available.
  assert.match(await get('[data-try-go]').getAttribute('href'),/film-stage\?startPiece=/);
  await get('[data-try-editor]').selectOption({label:'Playable landscape'});
  assert.match(await get('[data-try-go]').getAttribute('href'),/landscape\?piece=/);
  await get('[data-try-editor]').selectOption({label:'Film stage'});
  const [draft]=await Promise.all([page.waitForEvent('popup'),get('[data-try-go]').tap()]);
  const stage=draft.locator('[data-film-stage]:not([inert])');
  await stage.waitFor();
  assert.ok(draft.url().startsWith(origin+'/studio/projects/'+child+'/film-stage?startPiece='+play.id+'.'));
  assert.equal(JSON.parse(await stage.getAttribute('data-film-stage')).plan.set,'nightroof');
  await draft.locator('[data-fs-save]').tap();
  await draft.waitForURL('**/actors/*/stage/*');
  const kept=store.production.work.list(p,play.id).rows[0];
  assert.equal(origin+kept.href,draft.url());
  assert.equal(store.production.work.list(p,film.id).rows.length,0);
  assert.equal(store.production.latest(p).vision,brief);
  assert.equal(store.missions.list(child,3).length,0);
});

test('only linked versions on the same piece can identify a test and an old result keeps its original work',async t=>{
  const {store,p,send}=await studio(t);
  const {production}=store;
  const plan=production.save(p,shoot()),[game,film]=plan.outputs;
  const first=makeLevel(store,p,game,'Secret name');
  const report={id:uuid(),stage:'study',result:'revise',proof:'work',label:first.id,where:'Private browser',
    observed:'Players lose sight of the gap.',keep:'A readable start.',next:'Try a wider gap.'};
  assert.throws(()=>production.record(p,film.id,report),{status:404});
  assert.throws(()=>production.record(p,game.id,{...report,label:first.versionId}),{status:404});
  production.record(p,game.id,report);
  const second=makeLevel(store,p,game,'Another label',first.versionId);
  const compare='?compare='+first.id+'&with='+second.id;
  assert.equal((await send(enter(p,film)+compare)).status,404);
  assert.equal((await send(enter(p,game)+compare+'&with='+first.id)).status,400);
  assert.equal((await send(enter(p,game)+compare+'&before='+first.id)).status,400);
  assert.throws(()=>production.record(p,game.id,{...report,label:second.id}),{status:409});
  assert.equal(production.output(p,game.id).notes[0].evidence.href,first.href);
  const next=production.save(p,{id:uuid(),vision:plan.vision,parent:plan.id,outputs:[{...firstOutput('game'),source:game.id}]}).outputs[0];
  production.record(p,next.id,{...report,id:uuid()});
  assert.equal(production.output(p,next.id).notes[0].evidence.versionId,first.versionId);
  const review=production.improvement(p,report.id);
  assert.doesNotMatch(JSON.stringify([review.direction,review.question]),/Secret name|Private browser|Another label/iu);
  const html=await (await send(enter(p,game))).text();
  assert.ok(html.includes(first.href));
});

test('a creator reopens the level crew and compares two exact editor versions on a phone',{skip:!chrome},async t=>{
  const {store,p,origin,accessKey}=await studio(t);
  const {production}=store;
  const [game]=production.save(p,shoot()).outputs;
  const first=makeLevel(store,p,game,'Night watch');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  ui.setDefaultTimeout(7000);
  const el=s=>ui.locator(s),field=k=>el('#record [name="'+k+'"]'),errors=[];
  ui.on('pageerror',e=>errors.push(e.message));
  const path=origin+enter(p,game);
  await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await ui.goto(path);
  await el('[data-open-specialists]').tap();
  await ui.waitForURL(origin+first.href+'#direction-crew');
  await el('[data-lv-invite][open]').waitFor();
  await el('[data-lv-brief]').waitFor();
  await ui.goto(path);
  await el('[data-record-version]').tap();
  assert.equal(await field('proof').inputValue(),'work:'+first.id);
  assert.equal(await el('[data-proof-link]').getAttribute('href'),first.href);
  assert.equal(await field('label').isVisible(),false);
  const log=async(text,result,next)=>{
    await field('result').selectOption(result);
    await field('observed').fill(text);
    await field('where').fill('Phone');
    await field('next').fill(next);
    const nav=ui.waitForEvent('framenavigated',{predicate:f=>f===ui.mainFrame()});
    await el('#record button').tap();
    await nav;
    await el('.pp-result').first().waitFor();
  };
  await field('stage').selectOption('first');
  await log('The guard sees me before I can move.','revise','Move the spawn point.');
  const original=production.output(p,game.id).notes[0];
  const second=makeLevel(store,p,game,'Second route',first.versionId);
  await ui.goto(path);
  await el('#compare-saves>summary').tap();
  await el('.pp-pair button').tap();
  await ui.waitForURL(u=>u.searchParams.get('compare')===first.id&&u.searchParams.get('with')===second.id);
  const changes=el('#compare-saves .pp-settings');
  assert.match(await changes.innerText(),/Gallery[\s\S]*Hangar/u);
  assert.match(await changes.innerText(),/Patrol speed/u);
  assert.equal(production.output(p,game.id).notes.length,1);
  assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await ui.goto(path);
  await ui.reload();
  await el('[data-retest]').first().tap();
  assert.equal(await field('proof').inputValue(),'work:'+first.id);
  await field('observed').fill('Work in progress');
  await el('[data-record-version]').first().tap();
  assert.equal(await field('proof').inputValue(),'work:'+first.id);
  assert.equal(await field('observed').inputValue(),'Work in progress');
  await field('proof').selectOption('work:'+second.id);
  assert.equal(await el('[data-proof-link]').getAttribute('href'),second.href);
  await log('I can reach cover before the patrol turns.','pass','');
  const block=el('section[aria-label="Compare tests"]');
  assert.match(await block.innerText(),/Different saved versions/);
  assert.match(await block.innerText(),/Time to spot/);
  assert.equal(await block.getByText('Open original version',{exact:false}).getAttribute('href'),first.href);
  assert.equal(await block.getByText('Open retest version',{exact:false}).getAttribute('href'),second.href);
  assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const [after,before]=production.output(p,game.id).notes;
  assert.equal(after.retest,original.id);
  assert.equal(before.evidence.versionId,first.versionId);
  assert.equal(after.evidence.versionId,second.versionId);
  assert.equal(before.result,'revise');
  assert.equal(after.result,'pass');
  assert.equal(store.missions.list(p,1).length,0);
  assert.deepEqual(errors,[]);
});
