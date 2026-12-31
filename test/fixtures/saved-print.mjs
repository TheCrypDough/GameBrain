import assert from 'node:assert/strict';
import {mkdtemp,readFile,realpath,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {unzipSync} from 'three/addons/libs/fflate.module.js';
import {runPreviewCommand} from '../../src/bloodshot/preview.mjs';
import {previewHost} from '../../src/bloodshot/host.mjs';
import {previewSettings} from './bloodshot.mjs';
import {studio} from './scene-studio.mjs';
import {tryGame} from './print-game.mjs';

async function save(page){
  const get=k=>page.locator('[data-su-'+k+']');
  await get('package').locator('summary').tap();
  await get('pack').tap();
  const [download]=await Promise.all([page.waitForEvent('download'),get('project').tap()]);
  const zip=await readFile(await download.path());
  assert.match(download.suggestedFilename(),/^print-f\d+\.zip$/u);
  assert.ok(!zip.includes('local-name.png')&&!zip.includes('Signal-private')&&!zip.includes('blob:http'));
  return {zip,files:unzipSync(zip)};
}

async function timeIt(view,get){
  await get('opportunity').locator('summary').tap();
  await get('frame').fill('2');
  await get('frame').press('ArrowRight');
  await get('set-first').tap();
  await get('frame').fill('18');
  await get('set-last').tap();
  assert.match(await get('range-note').textContent(),/Frames 4–19/u);
  await get('frame').fill('1');
  assert.equal(await get('set-last').isDisabled(),true);
  await get('frame').fill('11');
  assert.match(await get('at-frame').textContent(),/Can act/u);
  assert.ok(await get('film').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await get('opportunity').locator('summary').tap();
  await get('try').tap();
  const clock=view.locator('[data-press-time]');
  await view.waitForFunction(()=>!document.querySelector('[data-press-start]').disabled);
  for(const [frame,live] of [[2,false],[11,true],[19,false]]){
    await clock.fill(String(frame));
    await view.waitForFunction(()=>!document.querySelector('[data-press-movie]').seeking);
    assert.equal(await view.locator('[data-press-act]').isEnabled(),live);
  }
  await get('revise').tap();
}

async function tryCover(t,browser,view,get,load){
  const panel=get('cover').locator('summary'),picture=get('picture');
  const sample=()=>picture.evaluate(c=>c.getContext('2d').getImageData(148,88,1,1).data[0]);
  const at=async n=>{
    await get('time').fill(String(n));
    await view.waitForFunction(i=>!document.querySelector('[data-su-video]').seeking&&
      document.querySelector('[data-su-clock]').textContent.startsWith('f'+i+' '),n);
  };
  await get('package').locator('summary').tap();
  assert.ok(await sample()>220);
  await panel.tap();
  await get('all').tap();
  await panel.tap();
  assert.ok(await sample()<30);
  await panel.tap();
  await get('undo').tap();
  await get('draw').tap();
  await picture.press('Enter');
  await picture.press('Escape');
  assert.ok(await get('draw').isVisible());
  await at(8);
  await get('draw').tap();
  await view.locator('.gb-coach').tap();
  assert.equal(await view.locator('.gb-tutor option:checked').textContent(),'Keep an object in front');
  await view.keyboard.press('Escape');
  await picture.scrollIntoViewIfNeeded();
  const box=await picture.boundingBox();
  const hit=(x,y)=>view.touchscreen.tap(box.x+box.width*x/320,box.y+box.height*y/180);
  for(const p of [[130,50],[151,50],[151,130],[130,130]])await hit(...p);
  await get('remove-point').tap();
  await hit(130,130);
  await get('finish').tap();
  await at(14);
  await get('nudge').tap();
  await picture.press('Shift+ArrowRight');
  await get('drop').tap();
  await get('undo').tap();
  await at(11);
  assert.match(await get('cover-state').textContent(),/f8–f14.*Between keys/);
  await panel.tap();
  assert.ok(await sample()<30);
  assert.ok(await view.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await get('movie').tap();
  await get('choice').tap();
  await get('try').tap();
  const btn=k=>view.locator('[data-press-'+k+']');
  await view.waitForFunction(()=>!document.querySelector('[data-press-start]').disabled);
  await btn('time').fill('11');
  await view.waitForFunction(()=>!document.querySelector('[data-press-act]').disabled);
  await btn('movie').scrollIntoViewIfNeeded();
  const r=await btn('movie').boundingBox();
  const tap=x=>view.touchscreen.tap(r.x+r.width*x/320,r.y+r.height*88/180);
  await tap(148);
  assert.equal(await btn('outcome').textContent(),'Your choice');
  await tap(161);
  assert.equal(await btn('outcome').textContent(),'Answered');
  await get('revise').tap();
  const {zip,files}=await save(view);
  const state=JSON.parse(Buffer.from(files['gamebrain.json']));
  assert.equal(state.format,'gamebrain-print/2');
  const [a,b]=state.foreground;
  assert.equal(b.points[0][0]-a.points[0][0],10);
  const layer=JSON.parse(Buffer.from(files['layers.json']));
  assert.equal(layer.media.foreground.commands[1].at,6);
  assert.equal(layer.clips.at(-1).duration,7);
  await timeIt(view,get);
  const again=await save(view);
  const timed=JSON.parse(Buffer.from(again.files['gamebrain.json']));
  assert.equal(timed.format,'gamebrain-print/3');
  assert.deepEqual(timed.span,[3,18]);
  assert.deepEqual(timed.foreground,state.foreground);
  for(const file of ['printed.mp4','cut.json','layers.json'])assert.deepEqual(files[file],again.files[file]);
  await tryGame(t,browser,view,get,false);
  await view.keyboard.press('Escape');
  await get('again').tap();
  await load(zip);
  await view.waitForFunction(()=>document.querySelector('[data-su-clock]').textContent.includes('Reference'));
  assert.ok(await sample()<30);
  assert.equal(await get('count').textContent(),'2 keys');
  await get('again').tap();
  await load(again.zip);
  await get('movie').tap();
  await get('choice').tap();
  await get('opportunity').locator('summary').tap();
  assert.match(await get('range-note').textContent(),/Frames 4–19/u);
  await get('longest').tap();
  assert.match(await get('at-frame').textContent(),/Can act/u);
  await get('entire').tap();
  assert.ok(await get('entire').isDisabled());
  await view.keyboard.press('Escape');
  await panel.tap();
  await get('clear').tap();
  assert.ok(await sample()>220);
}

// Reopen on a second host with no media, renderer or shared database.
export async function portablePrint(t,browser,page,custom){
  const {zip,files}=await save(page);
  const state=JSON.parse(Buffer.from(files['gamebrain.json']));
  assert.ok(state.printed&&files['printed.mp4']);
  if(custom){
    assert.deepEqual(state.ink,[128,80]);
    assert.equal(files['ink.rgba'].length,128*80*4);
    assert.equal(state.settings.scale,55);
  }else{
    assert.equal(files['ink.rgba'],undefined);
    assert.deepEqual(Object.keys(state.endings),['found','missed']);
    const cwd=await realpath(await mkdtemp(join(tmpdir(),'bloodshot-')));
    t.after(()=>rm(cwd,{recursive:true,force:true,maxRetries:4}));
    for(const name of ['plate.mp4','printed.mp4','surface.json','art.png','layers.json','cut.json','pass.json','answer.json','pass.mp4','answer.mp4'])
      await writeFile(join(cwd,name),files[name],{flag:'wx'});
    const {executable,distro,user}=previewSettings;
    const host=previewHost(executable,distro,user);
    const run=async(...args)=>JSON.parse(await runPreviewCommand(host,cwd,['project',...args],new AbortController().signal,20000));
    const ref=state.mark-state.first;
    const shot=await run('inspect','layers.json','--at','f'+ref);
    assert.equal(shot.active[1].pose.mesh.vertices.length,25);
    assert.equal(shot.markers.reference,ref);
    for(const [name,n] of [['cut',24],['answer',72],['pass',48]]){
      const timeline=await run('validate',name+'.json');
      assert.equal(timeline.frames,n);
      if(name!=='cut')assert.equal(timeline.markers.result,24);
    }
    const result=await run('render','answer.json','-o','through.mp4');
    assert.equal(result.frames,72);
    assert.equal(result.audio,true);
  }
  const {p,origin,accessKey,store,send}=await studio(t);
  const route='/studio/projects/'+p+'/content/details/print';
  assert.equal((await send(route+'?from=one')).status,400);
  assert.equal((await send(route,{})).status,405);
  const view=await browser.newPage({hasTouch:true,viewport:{width:320,height:760}});
  view.setDefaultTimeout(13000);
  const get=k=>view.locator('[data-su-'+k+']');
  const picker=view.locator('[data-print-picker] input'),errors=[];
  view.on('pageerror',e=>errors.push(e.message));
  await view.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await view.goto(origin+route);
  view.on('request',r=>{
    if(r.method()!=='GET'||/^https?:/u.test(r.url())&&new URL(r.url()).origin!==origin)errors.push(r.url());
  });
  const guide=view.locator('.gb-tutor');
  const teach=async(button,lesson,target)=>{
    await button.tap();
    assert.equal(await guide.locator('option:checked').textContent(),lesson);
    assert.ok(await guide.evaluate(el=>el.open&&el.scrollWidth<=el.clientWidth));
    if(target){
      await guide.getByText('Show me where').tap();
      assert.ok(await target.evaluate(el=>document.activeElement===el));
    }else await view.keyboard.press('Escape');
  };
  if(!custom)await teach(view.locator('.gb-coach'),'Open a print project',picker);
  const load=buffer=>picker.setInputFiles({name:'private.zip',mimeType:'application/zip',buffer});
  const bad=Buffer.from(zip);
  bad[bad.indexOf('gamebrain-print/1')+3]^=1;
  await load(bad);
  await view.getByText(/Use the original editable print ZIP/).waitFor();
  assert.ok(await get('title').isHidden());
  await load(zip);
  await view.waitForFunction(()=>document.querySelector('[data-su-clock]').textContent.includes('Reference'));
  assert.equal(await get('preset').inputValue(),state.artwork);
  assert.equal(await get('found').inputValue(),state.words.found);
  for(const [k,value] of Object.entries(state.settings))assert.equal(await get(k).inputValue(),String(value));
  assert.ok(await view.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(custom){
    await get('preset').selectOption('swift');
    await get('preset').selectOption('local');
    const again=await save(view);
    assert.deepEqual(again.files['ink.rgba'],files['ink.rgba']);
    assert.equal(again.files['printed.mp4'],undefined);
    await get('shade').fill('30');
    assert.ok(await get('project').isHidden());
    await tryCover(t,browser,view,get,load);
  }else{
    await teach(view.locator('.gb-coach'),'Check the print',get('grid'));
    assert.equal(await get('grid').isChecked(),false);
    assert.match(await get('found-note').textContent(),/With sound/);
    await get('preset').selectOption('tide');
    await get('movie').tap();
    await get('choice').waitFor();
    await teach(get('guide'),'Keep a finished shot',get('result'));
    await get('choice').tap();
    await get('prompt').fill('How far does this sound carry?');
    await teach(get('guide'),'Make the print playable',get('prompt'));
    assert.equal(await get('prompt').inputValue(),'How far does this sound carry?');
    await timeIt(view,get);
    await tryGame(t,browser,view,get,true);
    await get('try').tap();
    await view.locator('[data-press-pass]').tap();
    await view.waitForFunction(()=>document.querySelector('[data-press-ending]').currentTime>0);
    await teach(get('guide'),'Play both outcomes');
    assert.ok(await get('film').isVisible());
    assert.ok(await view.locator('[data-press-ending]').evaluate(v=>v.paused&&v.currentTime>0));
    assert.equal(await view.locator('[data-press-notice]').textContent(),state.words.missed);
    await view.keyboard.press('Escape');
  }
  await get('again').tap();
  assert.ok(await picker.isVisible());
  assert.deepEqual(store.library.videoSources(p),[]);
  assert.deepEqual(errors,[]);
  await view.close();
}
