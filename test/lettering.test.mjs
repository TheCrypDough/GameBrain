import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright-core';
import {unzipSync} from 'three/addons/libs/fflate.module.js';
import {studio} from './fixtures/scene-studio.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const ff=process.env.GAMEBRAIN_TEST_FFMPEG==='1';
const run=promisify(execFile);

test('a local title movie needs no configured editor and keeps timing, audio and drafts on the device',
  {skip:!ff||!chrome,timeout:60000},async t=>{
    const {p,origin,accessKey,store}=await studio(t);
    const dir=await mkdtemp(join(tmpdir(),'gb-lettering-'));
    t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
    async function film(rate,options=[]){
      const file=join(dir,'private-shot.mp4');
      await run('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','testsrc2=s=320x180:d=1:r='+rate,
        ...options,'-vcodec','libx264','-pix_fmt','yuv420p','-threads','1',file]);
      return readFile(file);
    }
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:320,height:760},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    page.on('request',r=>{
      if(r.method()!=='GET'||/^https?:/u.test(r.url())&&new URL(r.url()).origin!==origin)errors.push(r.url());
    });
    await page.goto(origin+'/studio/projects/'+p+'/content/details/titles');
    const get=k=>page.locator('[data-bt-'+k+']');
    const picker=page.locator('[data-title-source] input');
    const dialog=page.locator('[data-watch-letters]');
    const ready=()=>page.waitForFunction(()=>document.querySelector('[data-watch-letters]').open&&
      !document.querySelector('[data-bt-frame]').disabled);
    const select=async buffer=>{
      await picker.setInputFiles({name:'private-shot.mp4',mimeType:'video/mp4',buffer});
      await page.waitForFunction(()=>!document.querySelector('[data-title-source] input').disabled);
    };
    const download=async control=>{
      const [d]=await Promise.all([page.waitForEvent('download'),control.tap()]);
      return readFile(await d.path());
    };
    for(const fps of [24,25,30,48,50,60]){
      await select(await film(fps));
      await ready();
      assert.equal(await get('frame').getAttribute('max'),String(fps-1));
      assert.equal(await get('words').inputValue(),'');
      await get('words').fill('Keep this edit');
      await get('close').tap();
    }
    for(const bad of [Buffer.from('bad'),await film('30000/1001'),
      await film(30,['-vf','select=not(eq(n\\,5))','-fps_mode','vfr'])]){
      await select(bad);
      assert.ok(!await dialog.isVisible(),'Unexpectedly accepted '+bad.byteLength+' bytes');
      assert.match(await page.locator('[data-title-picker] [role=status]').textContent(),/resume the previous edit/u);
    }
    await page.locator('[data-title-resume]').tap();
    await ready();
    assert.equal(await get('words').inputValue(),'Keep this edit');
    await get('close').tap();
    const movie=await film(60,['-f','lavfi','-i','anullsrc=sample_rate=48000:cl=stereo:d=0.4','-acodec','aac']);
    await select(movie);
    await ready();
    assert.equal(await get('words').inputValue(),'');
    await get('words').fill('First light');
    await get('render').tap();
    const printed=await download(get('ready'));
    assert.match(await get('report').textContent(),/60 frames · With sound/u);
    await get('pack').tap();
    const zip=await download(get('archive'));
    assert.ok(!zip.includes('private-shot.mp4'));
    const result=unzipSync(zip);
    assert.deepEqual(Buffer.from(result['clean.mp4']),movie);
    assert.deepEqual(Buffer.from(result['captioned.mp4']),printed);
    await get('close').tap();
    await page.locator('[data-title-picker] input').setInputFiles({name:'titles.zip',mimeType:'application/zip',buffer:zip});
    await ready();
    assert.equal(await get('words').inputValue(),'First light');
    assert.equal(await get('frame').getAttribute('max'),'59');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(store.library.videoSources(p),[]);
    assert.deepEqual(errors,[]);
  });
