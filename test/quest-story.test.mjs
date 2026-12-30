import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {studio} from './fixtures/scene-studio.mjs';
import {sceneExample,rubric} from '../src/story-lab/scene.mjs';
import {initial,readLevel,unpack,pack} from '../src/quest/track.mjs';
import {questLines} from '../src/quest/story.mjs';
import {moment,replay,readRun,saveRun} from '../src/quest/rules.mjs';
import {rehearse} from '../src/quest/rehearse.mjs';
import {assemble,directions,partyTurn} from '../src/quest/party-rules.mjs';
import {platformHTML} from '../src/levels/route.mjs';

const scene={...sceneExample,title:'Secret draft name',clue:'A crack\nunder the seal. <i>Two lights</i>',
  left:'A'.repeat(60),rightLater:'B'.repeat(220),reveal:12,handoff:48};
const quest=()=>({...initial,...questLines(scene)});
const body=pin=>({id:uuid(),previous:null,copied:null,workflow:null,sources:[],data:quest(),scenePin:pin});

test('only reviewed openings can be linked and the link stays with that particular quest',async t=>{
  const {p,other,store,save,lab,approve,send,base}=await studio(t);
  const {levels}=store,path=base.replace('story-lab','levels');
  const beat=save(scene,null);
  const draft=body({take:beat.id,review:uuid()});
  assert.throws(()=>levels.save(p,draft),/changed/);
  const pin={take:beat.id,review:approve(beat)};
  const posted=body(pin),d=posted.data;
  const token=pin.take+'.'+pin.review;
  const link=path+'?decision='+token;
  assert.equal((await send(link,undefined,false)).status,303);
  assert.equal((await send(link.replace(p,other))).status,404);
  assert.equal((await send(link+'&genre=quest')).status,400);
  assert.equal((await send(path+'?questStories=bogus')).status,400);
  assert.equal((await send(link)).status,200);
  assert.equal(levels.page(p).rows.length,0);
  assert.throws(()=>levels.save(other,posted),/this project/);
  assert.throws(()=>levels.save(p,{...posted,scenePin:{...pin,extra:'hidden'}}));
  assert.throws(()=>levels.save(p,{...posted,data:{...d,interlude:{...d.interlude,clue:'forged'}}}),/no longer matches/);
  const saved=levels.save(p,posted);
  assert.deepEqual(levels.open(p,saved.id).scenePin,pin);
  const file=pack(saved.data);
  assert.equal(file.version,2);
  assert.deepEqual(unpack(file,initial.title),d);
  assert.equal(file.level.interlude.clue,'A crack under the seal. <i>Two lights</i>');
  assert.throws(()=>unpack({...file,version:1}));
  for(const extra of [{reminder:''},{reveal:48},{handoff:721},{clue:'x\n'},{secret:'no'}])
    assert.throws(()=>readLevel({...d,interlude:{...d.interlude,...extra}}));
  const preview=await (await send(path+'?questStories=start')).text();
  assert.deepEqual(JSON.parse(preview).items.map(row=>row.pin),[pin]);
  const run=saveRun(d,['maker']);
  assert.throws(()=>readRun({...d,interlude:{...d.interlude,line:'Another opening.'}},run));
  const publicBuild=await platformHTML(saved.data);
  for(const text of [scene.title,scene.secret,scene.want,scene.voice,scene.prose,scene.pov,scene.sound,scene.picture,
    pin.take,pin.review,p,'Hidden author notes.','/studio/projects/']){
    assert.ok(!preview.includes(text)||[pin.take,pin.review,scene.title].includes(text));
    assert.ok(!publicBuild.includes(text)&&!JSON.stringify(run).includes(text));
  }
  lab.review(p,beat.id,{id:uuid(),prior:pin.review,decision:'revise',note:'Change the clue.',
    answers:Object.fromEntries(Object.keys(rubric).map(k=>[k,'question']))});
  assert.equal((await send(link)).status,409);
  assert.deepEqual(levels.stories.choices(p,'start').items,[]);
  assert.throws(()=>levels.save(p,body(pin)),/changed/);
  assert.equal(levels.save(p,posted).id,saved.id);
  const next={...body(pin),previous:saved.id,data:{...d,first:'An adaptation'}};
  const {scenePin,...missing}=next;
  assert.throws(()=>levels.save(p,missing),/Story Lab/);
  assert.equal(levels.save(p,next).data.first,'An adaptation');
  assert.equal(levels.stories.origin(p,scenePin).latest,false);
  assert.deepEqual(levels.open(p,saved.id).data,d);
  assert.equal(levels.save(p,{...missing,previous:next.id,id:uuid(),scenePin:null,data:initial}).scenePin,undefined);
});

test('a skipped clue leads to a reaction, one world change and a later payoff, including party votes',()=>{
  const d=quest();
  for(const end of ['first','second']){
    const path=rehearse(d,'maker',end).map(s=>s.key);
    const turns=path.slice(0,path.indexOf(end));
    const choice=replay(d,turns);
    assert.match(moment(d,choice).text,/Two\. One/);
    assert.ok(moment(d,choice,true).text.includes(scene.reminder));
    assert.ok(moment(d,choice,true).text.includes(d.interlude.clue));
    const after=moment(d,replay(d,[...turns,end]));
    assert.equal(after.text,(end==='first'?scene.leftReply:scene.rightReply)+' '+scene.echo);
    assert.equal(moment(d,replay(d,path.slice(0,path.indexOf('claim')))).text,end==='first'?scene.leftValue:scene.rightValue);
    assert.equal(moment(d,replay(d,path)).text,end==='first'?scene.leftLater:scene.rightLater);
    let group=assemble(2);
    for(const key of turns)group=partyTurn(d,group,0,key);
    for(const key of ['maker','go3','go5'])group=partyTurn(d,group,1,key);
    for(const i of [0,1]){
      assert.ok(directions(d,group,i).line.text.includes(d.interlude.clue));
      group=partyTurn(d,group,i,end);
    }
    assert.deepEqual(directions(d,group,1).line,after);
  }
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a creator can compare, undo, play, skip and keep an approved choice on a phone',
  {skip:!browser,timeout:48000},async t=>{
  const {origin,accessKey,p,store,save,approve,base}=await studio(t);
  const s={...sceneExample,reveal:18,handoff:48};
  const take=save(s,null),review=approve(take);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>app.close());
  const page=await app.newPage({hasTouch:true,viewport:{width:360,height:800}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(8000);
  const login=await fetch(origin+'/studio/sign-in',{method:'POST',headers:{origin},body:new URLSearchParams({key:accessKey}),redirect:'manual'});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  await page.context().addCookies([{name,value,url:origin}]);
  const q=k=>page.locator('[data-q-'+k+']');
  const act=k=>q('action="'+k+'"').tap();
  const levels=origin+base.replace('story-lab','levels');
  await page.goto(origin+base+'/'+take.id);
  await page.locator('[data-quest-opening]').tap();
  await q('use').waitFor();
  assert.equal(await q('field="first"').inputValue(),initial.first);
  assert.match(await q('content').innerText(),/Lift the bar/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await q('use').tap();
  assert.equal(await q('field="first"').inputValue(),s.left);
  await q('undo-story').tap();
  assert.equal(await q('field="first"').inputValue(),initial.first);
  await q('find').tap();
  await q('picker').selectOption('0');
  await q('offer').uncheck();
  await q('use').tap();
  assert.equal(await q('field="offer"').inputValue(),initial.offer);
  await q('play-cut').tap();
  await q('pause').tap();
  assert.ok(await q('screening').isVisible());
  assert.equal(await q('cut-place').innerText(),initial.tower);
  const turn=await q('count').textContent();
  await q('skip').tap();
  assert.ok((await q('line').innerText()).includes(s.reminder));
  assert.ok((await q('line').innerText()).includes(s.clue));
  await q('watch').tap();
  await q('hint').waitFor();
  await q('screening').waitFor({state:'hidden'});
  assert.ok((await q('line').innerText()).includes(s.line));
  assert.equal(await q('count').innerText(),turn);
  await act('first');
  assert.ok((await q('line').innerText()).includes(s.leftReply));
  await q('branch').tap();
  await act('go3');await act('go5');
  await q('screening').waitFor();
  await page.keyboard.press('Escape');
  await act('second');
  assert.ok((await q('line').innerText()).includes(s.rightReply));
  await act('go3');await act('go0');
  assert.equal(await q('line').innerText(),s.rightValue);
  await act('claim');
  await page.locator('[data-lv-save]').tap();
  await page.locator('[data-lv-html]').waitFor();
  const id=page.url().split('/').at(-1);
  const saved=store.levels.open(p,id);
  assert.deepEqual(saved.scenePin,{take:take.id,review});
  await act('go3');await act('go6');await act('leave');
  assert.equal(await q('line').innerText(),s.rightLater);
  await q('source').locator('summary').first().tap();
  await q('drop').tap();
  assert.equal(await q('field="first"').inputValue(),s.left);
  await q('undo-story').tap();
  assert.ok(await q('play-cut').isVisible());
  const newer=save({...s,opening:'The bridge is open.'},null,take.id);
  approve(newer);
  await page.reload();
  await q('source').locator('summary').first().tap();
  await q('origin').filter({hasText:'Earlier approval'}).waitFor();
  await q('find').tap();
  await q('picker').selectOption('0');
  await q('use').tap();
  save(s,null,newer.id);
  await page.locator('[data-lv-save]').tap();
  await page.locator('[data-lv-error]').filter({hasText:'changed'}).waitFor();
  assert.equal(page.url(),levels+'/'+id);
  await q('undo-story').tap();
  assert.equal(await page.locator('[data-lv-save]').isDisabled(),true);
  await page.locator('[data-lv-file]').setInputFiles({name:'unlinked.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify(pack(initial)))});
  await q('play-cut').waitFor({state:'hidden'});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
});
