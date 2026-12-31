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
import {replaceSubtitles} from '../src/bloodshot/caption-copy.mjs';

test('a subtitle window on the source clock keeps both sides of a crossing cue and exact speech times',()=>{
  const source={duration:8000,frames:192,cues:[
    {start:0,end:516,text:'A'},{start:900,end:7055,text:'Wide'},{start:7290,end:8000,text:'Later'}]};
  const replace=lines=>replaceSubtitles(source,{fps:24,first:25,until:145,lines}).next;
  assert.deepEqual(replace([[0,120,'Wide']]),source.cues);
  assert.deepEqual(replace([[1,119,'Closer']]),[
    source.cues[0],{start:900,end:1041,text:'Wide'},
    {start:1083,end:6000,text:'Closer'},{start:6041,end:7055,text:'Wide'},source.cues[2]]);
  source.cues=[{start:2011,end:5113,text:'When?'}];
  assert.deepEqual(replace([[0,24,'Tell me.'],[24,98,'How?']]),
    [{start:1041,end:2011,text:'Tell me.'},{start:2011,end:5113,text:'How?'}]);
});

import {readSubtitleFile,subtitleCues} from '../src/workspace/subtitle-file.mjs';
import {subRip,webVtt} from '../src/workspace/caption-text.mjs';
import {sidecar,subtitleCards} from '../src/bloodshot/lettering.mjs';

test('plain subtitle files recover exact frames and design, including marked details, at every Studio rate',async()=>{
  const a={first:0,until:5,text:'Sea <&> sky\nÉtoile 鳥',style:'film',place:'high',zone:[2,4,38,76],motion:'rise',pace:'slow'};
  const b={first:5,until:39,text:'&lt;stars&gt;  ',style:'clear',place:'low'};
  for(const fps of [24,25,30,48,50,60]){
    const take={frames:39,start:90,fps};
    const track=sidecar([a,b],fps);
    for(const file of [subRip(track),webVtt(track)]){
      const cues=await readSubtitleFile(new Blob(['\uFEFF',file]));
      const kept=subtitleCards(cues,take,[{...a,text:'Old line'},{...b,first:6,style:'film'}]);
      assert.deepEqual(kept,[a,b]);
      assert.deepEqual(subtitleCards(cues,take,[])[0],{first:0,until:5,text:a.text,place:'low',style:'clear'});
    }
  }
  const cues=subtitleCues('WEBVTT English\n\nNOTE comment\n\nID one\n00:01.000 --> 00:02.542\nAnswer');
  assert.deepEqual(cues,[{start:1000,end:2542,text:'Answer'}]);
  assert.equal(subtitleCards(cues,{frames:61,fps:24},[])[0].until,61);
});

test('plain subtitle files fail as a unit on bad text, time, overlap, encoding or size',async()=>{
  const intro='00:00.000 --> 00:01.000\nLook';
  for(const part of ['00:00.500 --> 00:01.600\nOver','00:01.000 --> 00:01.500\n<b>Tag</b>',
    '00:01.000 --> 00:01.500 line:0%\nLeft','00:02.600 --> 00:02.000\nReversed',
    '00:01.000 --> 00:03.000\nNo\n\nNext line','00:01.000 --> 00:03.000\nA --&gt; B']){
    assert.throws(()=>subtitleCues('WEBVTT\n\n'+intro+'\n\n'+part),/Cue/u);
  }
  for(const blob of [new Blob([]),new Blob([new Uint8Array([0xff])]),new Blob(['a'.repeat(128*1024+1)])])
    await assert.rejects(readSubtitleFile(blob),/UTF-8|128 KiB/u);
  const one={frames:24,fps:24};
  for(const row of [{start:0,end:1001,text:'Past'},{start:3,end:17,text:'Gone'},{start:1,end:900,text:'a\nb\nc'}])
    assert.throws(()=>subtitleCards([row],one,[]),/Cue 1|Line 1/u);
  assert.throws(()=>subtitleCards(Array(91).fill({start:0,end:1000,text:'A'}),one,[]),/90 lines/u);
});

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
