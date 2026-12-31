import assert from 'node:assert/strict';
import {mkdtemp,readFile,realpath,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {unzipSync} from 'three/addons/libs/fflate.module.js';
import {runPreviewCommand} from '../../src/bloodshot/preview.mjs';
import {previewHost} from '../../src/bloodshot/host.mjs';
import {previewSettings} from './bloodshot.mjs';
import {studio} from './scene-studio.mjs';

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
