import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { castModule } from '../../../src/cast/route.mjs';
import { rate, length, subtitle } from '../../../src/cast/spare-clock.mjs';
import { spareSound, sampleRate } from '../../../src/cast/spare-sound.mjs';
import { spareFile } from '../../../src/cast/spare.mjs';

if (!process.argv[2] || !process.env.GAMEBRAIN_TEST_CHROMIUM) {
  throw Error('Set GAMEBRAIN_TEST_CHROMIUM and pass a new directory for the exported scene.');
}
const directory=resolve(process.argv[2]);
await mkdir(directory);
const title=join(directory,'North Sound - The Spare Set');
const output=(extension,bytes)=>writeFile(title+extension,bytes,{flag:'wx'});

function captions() {
  const time=frame=>new Date(Math.round(frame*1000/rate)).toISOString().slice(11,23);
  let text='WEBVTT\n',previous='',start=0;
  for(let frame=0;frame<=length;frame++) {
    const cue=frame===length?'':subtitle(frame,false);
    if(cue===previous)continue;
    if(previous)text+='\n'+time(start)+' --> '+time(frame)+'\n'+previous+'\n';
    previous=cue;
    start=frame;
  }
  return text;
}

async function audio() {
  const [left,right]=spareSound(await readFile(new URL('../../../src/cast/spare-wait.wav',import.meta.url)));
  const mix=Buffer.alloc(left.length*8);
  for(let i=0;i<left.length;i++) {
    mix.writeFloatLE(left[i],i*8);
    mix.writeFloatLE(right[i],i*8+4);
  }
  return mix;
}

// Use the same shot and mix as Watch. Sample the scene clock directly so a
// slower graphics card never drops frames. No Studio service or network.
async function render(page) {
  const html=`<!doctype html><canvas></canvas><script type="module">
    import {spareStage} from './spare-stage.mjs';
    const canvas=document.querySelector('canvas');
    const stage=spareStage(canvas);
    stage.size(1280,720);
    window.draw=frame=>{
      stage.frame(frame,null,false);
      return canvas.toDataURL('image/png').split(',')[1];
    };
  </script>`;
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!=='https://north-sound.invalid')return route.abort();
    if(url.pathname==='/')return route.fulfill({body:html,contentType:'text/html'});
    const body=await castModule('/cast'+url.pathname);
    return body?route.fulfill({body,contentType:'application/javascript'}):route.abort();
  });
  page.on('pageerror',error=>console.error(error.message));
  await page.goto('https://north-sound.invalid/');
  await page.waitForFunction(()=>typeof window.draw==='function');
  const ffmpeg=spawn('ffmpeg',['-nostdin','-v','error','-n','-f','image2pipe','-framerate',String(rate),
    '-vcodec','png','-i','pipe:0','-f','f32le','-ar',String(sampleRate),'-ac','2','-i',title+'.raw',
    '-vf','scale=out_color_matrix=bt709,format=yuv420p','-c:v','libx264','-threads','3','-preset','fast',
    '-crf','17','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
    '-c:a','aac','-b:a','144k','-ar','48000','-movflags','+faststart',title+'.mp4'],
    {stdio:['pipe','ignore','inherit'],windowsHide:true});
  let error;
  const finished=once(ffmpeg,'close').catch(e=>{error=e;return [1];});
  ffmpeg.stdin.on('error',e=>{error=e;});
  try {
    for(let frame=0;frame<length;frame++) {
      const png=await page.evaluate(f=>window.draw(f),frame);
      if(error)throw error;
      if(!png || ffmpeg.stdin.destroyed)throw Error('Frame export stopped at '+frame);
      await new Promise((done,fail)=>ffmpeg.stdin.write(Buffer.from(png,'base64'),e=>e?fail(e):done()));
      if((frame+1)%48===0)console.log(frame+1,'of',length);
    }
  } finally {
    ffmpeg.stdin.end();
    const [exit]=await finished;
    if(error || exit!==0)throw error || Error('FFmpeg stopped with '+exit);
  }
}

await output('.html',await spareFile());
await output('.vtt',captions());
const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,
  chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
try {
  await output('.raw',await audio());
  try {
    await render(await browser.newPage({viewport:{width:1280,height:720}}));
  } finally {
    await rm(title+'.raw');
  }
} finally {
  await browser.close();
}
