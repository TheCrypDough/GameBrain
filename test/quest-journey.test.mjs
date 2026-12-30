import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {stageHost,chrome} from './fixtures/stage-host.mjs';
import {initial,readLevel} from '../src/quest/track.mjs';
import {clearance,entrance,heading,trails} from '../src/quest/roads.mjs';
import {rehearse} from '../src/quest/rehearse.mjs';
import {saveRun} from '../src/quest/rules.mjs';
import {questLines} from '../src/quest/story.mjs';
import {sceneExample} from '../src/story-lab/scene.mjs';
import {platformHTML} from '../src/levels/route.mjs';

test('a direct road skirts intervening towns in both directions without adding new exits',()=>{
  const points=[[2,6],[18,6],[5,6],[8,6],[11,6],[14,6],[8,9]];
  const data=readLevel({...initial,points});
  const paths=trails(data);
  const forward=paths.get(0,1),reverse=paths.get(1,0);
  assert.ok(forward.length>16);
  assert.equal(paths.get(0,5),undefined);
  for(const id of data.roads){
    const [a,b]=[...id].map(Number);
    const {spans}=paths.get(a,b);
    assert.deepEqual(spans[0].a,entrance(points[a]));
    assert.deepEqual(spans.at(-1).b,entrance(points[b]));
    for(const s of spans)for(const p of points)assert.ok(clearance(p,s.a,s.b)>=1.109);
  }
  for(let i=0;i<=50;i++){
    const a=forward.sample(forward.length*i/50),b=reverse.sample(reverse.length*(1-i/50));
    assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<1e-6);
  }
  assert.equal(heading(data,0,[1,2,3,4],1,0),2);
  assert.equal(heading(data,0,[1],1,0),1);
  assert.equal(heading(data,0,[5],1,0),null);
  assert.equal(heading(data,0,[1,2,3],-1,0),null);
});

test('walk an edited road, pause or undo, and carry the same turn into the illustrated map',
  {skip:!chrome,timeout:56000},async t=>{
  const {base,launch,cookie}=await stageHost(t);
  const page=await (await launch()).newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(10000);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:new URL(base).origin}]);
  const q=k=>page.locator('[data-q-'+k+']'),act=k=>q('action="'+k+'"').tap();
  await page.goto(base+'/levels');
  await page.getByRole('link',{name:'New RPG quest'}).tap();
  await q('view').tap();await q('journey').waitFor();
  await act('maker');
  assert.equal(await q('pins').locator('button').count(),3);
  await q('camera').tap();
  const stop=async()=>page.waitForFunction(()=>document.querySelector('[data-q-progress]').value>.03);
  await q('journey').focus();
  await page.keyboard.down('ArrowRight');await stop();await page.keyboard.up('ArrowRight');
  assert.equal(await q('count').innerText(),'Turn 1');
  assert.equal(await q('destination').innerText(),initial.camp);
  assert.equal(await q('actions').evaluate(n=>n.inert),true);
  assert.match(await q('road-tip').innerText(),/Paused/);
  await page.keyboard.press('Escape');await q('on-road').waitFor({state:'hidden'});
  await q('journey').scrollIntoViewIfNeeded();
  const box=await q('journey').boundingBox();
  const x=box.x+box.width*.45,y=box.y+box.height*.45;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+52,y);
  await stop();await page.mouse.up();
  assert.match(await q('road-tip').innerText(),/Paused/);
  await q('view').tap();await q('map-view').waitFor();
  assert.equal(await q('count').innerText(),'Turn 1');
  await page.getByText('Places & roads',{exact:true}).tap();
  await q('roads').getByRole('checkbox').last().check();
  await q('view').tap();await q('camera').tap();
  await q('pins').getByRole('button',{name:'Walk to '+initial.gate}).tap();
  await q('finish-road').tap();
  assert.equal(await q('count').innerText(),'Turn 2');
  assert.ok((await q('here').innerText()).startsWith(initial.gate));
  await q('back').tap();
  await act('go1');
  await q('on-road').waitFor({state:'hidden'});
  assert.ok((await q('here').innerText()).startsWith(initial.mine));
  await act('gather');
  await q('view').tap();
  assert.equal(await q('count').innerText(),'Turn 3');
  assert.ok((await q('bag').innerText()).includes('Amber × 2'));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
});

test('offline 3D play reaches the same skippable shot, reaction and return, including a WebGL fallback',
  {skip:!chrome,timeout:48000},async t=>{
  const {tmp,launch}=await stageHost(t);
  const d={...initial,...questLines({...sceneExample,reveal:12,handoff:240})};
  const path=rehearse(d,'envoy','second').map(s=>s.key);
  const before=path.slice(0,path.indexOf('second')-1);
  const save=Buffer.from(JSON.stringify(saveRun(d,before)));
  const file=join(tmp,'quest.html');
  await writeFile(file,await platformHTML(d));
  const app=await launch(),page=await app.newPage({reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(9500);
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(file).href);
  const q=k=>page.locator('[data-q-'+k+']'),act=k=>q('action="'+k+'"').click();
  await q('view').click();await q('journey').waitFor();
  await q('upload').setInputFiles({name:'quest.json',mimeType:'application/json',buffer:save});
  await q('message').filter({hasText:'Restored turn'}).waitFor();
  await act('go5');await q('screening').waitFor();await q('skip').click();
  assert.equal(await q('count').innerText(),'Turn '+(before.length+1));
  assert.ok((await q('line').innerText()).includes(d.interlude.clue));
  await act('second');
  assert.ok((await q('line').innerText()).includes(d.interlude.replyB));
  for(const key of path.slice(path.indexOf('second')+1))await act(key);
  assert.equal(await q('line').innerText(),d.echoB);
  await q('branch').click();await act('first');
  assert.ok((await q('line').innerText()).includes(d.interlude.replyA));
  await page.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(k,...rest){
      return k.startsWith('webgl')?null:get.call(this,k,...rest);
    };
  });
  await page.reload();await act('maker');await q('view').click();
  await q('message').filter({hasText:'WebGL'}).waitFor();
  await act('go1');
  assert.ok(await q('map-view').isVisible());
  assert.equal(await q('count').innerText(),'Turn 2');
  assert.deepEqual(errors,[]);
});
