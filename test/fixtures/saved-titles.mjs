import assert from 'node:assert/strict';
import {mkdtemp,readFile,realpath,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {unzipSync} from 'three/addons/libs/fflate.module.js';
import {runPreviewCommand} from '../../src/bloodshot/preview.mjs';
import {previewHost} from '../../src/bloodshot/host.mjs';
import {previewSettings} from './bloodshot.mjs';
import {studio} from './scene-studio.mjs';

async function nativeProject(t,files){
  const cwd=await realpath(await mkdtemp(join(tmpdir(),'bloodshot-')));
  t.after(()=>rm(cwd,{recursive:true,force:true,maxRetries:4}));
  for(const name of ['clean.mp4','captioned.mp4','layers.json','cut.json'])
    await writeFile(join(cwd,name),files[name],{flag:'wx'});
  const {executable,distro,user}=previewSettings;
  const host=previewHost(executable,distro,user);
  const run=async(...args)=>JSON.parse(await runPreviewCommand(host,cwd,['project',...args],new AbortController().signal,20000));
  const layers=await run('validate','layers.json');
  assert.equal(layers.frames,66);
  assert.deepEqual(layers.markers,{line01:0,line02:30});
  for(const [at,list] of [[14,['film','line01Background','line01Text']],[15,['film']],[30,['film','line02Background','line02Text']]]){
    const shot=await run('inspect','layers.json','--at','f'+at);
    assert.deepEqual(shot.active.map(c=>c.id),list);
  }
  const cut=await run('render','cut.json','-o','review.mp4');
  assert.equal(cut.frames,66);
  assert.equal(cut.audio,true);
}

async function save(page){
  const get=k=>page.locator('[data-bt-'+k+']');
  await get('pack').tap();
  const [download]=await Promise.all([page.waitForEvent('download'),get('archive').tap()]);
  assert.equal(download.suggestedFilename(),'titles-f90-f155.zip');
  const zip=await readFile(await download.path());
  const files=unzipSync(zip);
  const state=JSON.parse(Buffer.from(files['lettering.json']));
  return {zip,files,state};
}

export async function portableTitles(t,browser,page,{movie,result,srt,vtt}){
  const {zip,files,state}=await save(page);
  assert.equal(Object.keys(files).length,8);
  let directory=zip.readUInt32LE(zip.length-6);
  for(let i=0;i<8;i++){
    assert.equal(zip.readUInt32LE(directory+8),8);
    directory+=46+zip.readUInt16LE(directory+28);
  }
  assert.equal(directory,zip.length-22);
  assert.ok(!zip.includes('blob:http')&&!zip.includes('/studio/projects'));
  assert.deepEqual(Buffer.from(files['clean.mp4']),await readFile(movie));
  assert.deepEqual(Buffer.from(files['captioned.mp4']),await readFile(result));
  assert.equal(Buffer.from(files['captions.srt']).toString(),srt);
  assert.equal(Buffer.from(files['captions.vtt']).toString(),vtt);
  assert.deepEqual([state.start,state.fps,state.frames,state.printed],[90,24,66,true]);
  assert.deepEqual(state.cards,[
    {first:0,until:15,text:'Blackbird <&> gold',place:'high',style:'bold'},
    {first:30,until:59,text:'Answer twice.',place:'low',style:'clear'}
  ]);
  await nativeProject(t,files);

  const {p,origin,accessKey,store,send}=await studio(t);
  const route='/studio/projects/'+p+'/content/details/titles';
  assert.equal((await send(route+'?from=elsewhere')).status,400);
  assert.equal((await send(route,{})).status,405);
  const view=await browser.newPage({hasTouch:true,viewport:{width:320,height:760}});
  view.setDefaultTimeout(13000);
  const get=k=>view.locator('[data-bt-'+k+']');
  const picker=view.locator('[data-title-picker]'),errors=[];
  view.on('pageerror',e=>errors.push(e.message));
  await view.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await view.goto(origin+route);
  const sends=[];
  view.on('request',r=>{
    if(r.method()==='POST'&&r.url()===origin+'/studio/projects/'+p+'/workspace/save'){sends.push(r.postData());return;}
    if(r.method()!=='GET'||/^https?:/u.test(r.url())&&new URL(r.url()).origin!==origin)errors.push(r.url());
  });
  const open=async buffer=>{
    await picker.locator('input').setInputFiles({name:'titles.zip',mimeType:'application/zip',buffer});
    await view.waitForFunction(()=>!document.querySelector('[data-title-picker] input').disabled);
  };
  assert.ok(await view.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await open(zip);
  await view.waitForFunction(()=>!document.querySelector('[data-bt-pack]').disabled&&document.querySelector('[data-watch-letters]').open);
  assert.equal(await get('bring').count(),0);
  assert.equal(await get('words').inputValue(),'Blackbird <&> gold');
  assert.equal(await get('place').inputValue(),'high');
  assert.equal(await get('style').inputValue(),'bold');
  assert.match(await get('length').textContent(),/^f90–104 /u);
  await get('guide').tap();
  assert.equal(await view.locator('.gb-tutor option:checked').textContent(),'Time a title');
  await view.keyboard.press('Escape');
  assert.ok(await get('archive').isHidden()&&await get('ready').isHidden());
  await get('team').locator('summary').tap();
  await get('reserve').selectOption('low');
  assert.match(await get('brief').textContent(),/Keep clear · Bottom third/u);
  assert.equal(sends.length,0);
  await get('ask').tap();
  await get('assignment').waitFor();
  assert.equal(sends.length,1);
  assert.doesNotMatch(decodeURIComponent(sends[0].replaceAll('+',' ')),/Blackbird|Answer twice|blob:http|titles\.zip/u);
  const id=(await get('assignment').getAttribute('href')).split('/').at(-1);
  const saved=store.workflows.details(p,id);
  assert.equal(saved.entry.plan.brief,await get('brief').textContent());
  assert.deepEqual(saved.threads,[]);
  assert.equal(saved.entry.plan.sequence.flatMap(r=>r.read).length,11);
  await get('replies').tap();
  await view.waitForFunction(()=>!document.querySelector('[data-bt-replies]').disabled);
  assert.match(await get('feedback').textContent(),/No complete connected/u);
  const target='/studio/projects/'+p+'/workspace/'+id+'?title-advice=1';
  assert.equal((await send(target+'&more=1')).status,400);
  assert.equal((await send(target,{})).status,400);
  // The separate connected-run check covers the real five-agent report.
  await view.route(origin+target,r=>r.fulfill({json:{ready:true,mission:id,master:'Clean MP4 with VTT',
    look:{style:'Cinema',place:'Middle',motion:'Rise',pace:'Quick'},notes:[]}}));
  await get('replies').tap();
  await get('theirs').waitFor();
  assert.match(await get('comparison').textContent(),/Middle/u);
  await get('protect').locator('summary').tap();
  await get('mark').tap();
  await view.keyboard.press('Escape');
  assert.ok(await get('mark').isVisible());
  await get('mark').tap();
  const pic=get('picture');
  await pic.press('Enter');
  await pic.press('ArrowLeft');
  await pic.press('Shift+ArrowDown');
  await pic.press('Enter');
  assert.match(await get('comparison').textContent(),/protect your marked detail/u);
  await get('unmark').tap();
  assert.match(await get('comparison').textContent(),/Middle/u);
  await get('mark').tap();
  const plane=await pic.boundingBox();
  for(const [x,y] of [[.35,.38],[.64,.62]]){
    await view.touchscreen.tap(plane.x+plane.width*x,plane.y+plane.height*y);
  }
  assert.match(await get('protected').textContent(),/clears this area/u);
  assert.match(await get('comparison').textContent(),/protect your marked detail/u);
  assert.equal(saved.entry.plan.brief,await get('brief').textContent());
  assert.equal(await get('assignment').getAttribute('href'),'/studio/projects/'+p+'/workspace/'+id);
  assert.equal(sends.length,1);
  await get('theirs').tap();
  assert.equal(await get('style').inputValue(),'bold');
  await get('accept').tap();
  assert.equal(await get('style').inputValue(),'film');
  assert.equal(await get('place').inputValue(),'high');
  assert.equal(await get('words').inputValue(),'Blackbird <&> gold');
  assert.match(await get('length').textContent(),/^f90–104 /u);
  await get('undo').tap();
  assert.equal(await get('style').inputValue(),'bold');
  assert.equal(await get('assignment').isHidden(),true);
  await get('words').fill('Look up');
  await get('motion').selectOption('rise');
  await get('pace').selectOption('slow');
  assert.equal(await get('settle').textContent(),'Still at f94');
  await get('replay').tap();
  await view.waitForFunction(()=>document.querySelector('[data-bt-play]').textContent==='Play');
  assert.equal(await get('frame').inputValue(),'14');
  await get('settle').tap();
  await get('before').tap();
  assert.equal(await get('frame').inputValue(),'3');
  await get('after').tap();
  assert.equal(await get('frame').inputValue(),'4');
  assert.match(await get('fit').textContent(),/0\.33 s still/u);
  const rect=await get('picture').boundingBox();
  assert.ok(rect.y>0&&rect.y+rect.height<760);
  await get('close').tap();
  const bad=Buffer.from(zip);
  bad[bad.indexOf('Blackbird')]^=1;
  await open(bad);
  assert.match(await picker.locator('[role=status]').textContent(),/intact title ZIP/u);
  await view.locator('[data-title-resume]').tap();
  assert.equal(await get('words').inputValue(),'Look up');
  const marked=await save(view);
  assert.equal(marked.state.format,'gamebrain-titles/3');
  assert.equal(marked.state.cards[0].zone.length,4);
  assert.ok(!Buffer.from(marked.files['layers.json']).includes('"zone"'));
  await get('close').tap();
  await open(marked.zip);
  const loadFile=async(name,text)=>{
    if(!await get('subtitles').isVisible())await get('import').locator('summary').tap();
    await get('subtitles').setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from(text)});
    await view.waitForFunction(()=>!document.querySelector('[data-bt-subtitles]').disabled);
  };
  await loadFile('long.srt',srt+'\r\n3\r\n00:03:00,000 --> 00:03:05,000\r\nOutside');
  assert.match(await get('status').textContent(),/Cue 3/u);
  assert.equal(await get('words').inputValue(),'Look up');
  for(const [name,text] of [['English.srt',srt],['English.vtt',vtt]]){
    await loadFile(name,text);
    assert.equal(await get('words').inputValue(),'Blackbird <&> gold');
    assert.equal(await get('motion').inputValue(),'rise');
    assert.match(await get('length').textContent(),/^f90–104 /u);
    const edited=await save(view);
    assert.deepEqual(edited.state.cards[0],{...marked.state.cards[0],text:'Blackbird <&> gold'});
    assert.deepEqual(edited.state.cards[1],state.cards[1]);
    await get('undo').tap();
    assert.equal(await get('words').inputValue(),'Look up');
    assert.ok(await get('archive').isHidden());
  }
  await get('close').tap();
  await open(marked.zip);
  await get('protect').locator('summary').tap();
  await get('place').selectOption('center');
  assert.match(await get('protected').textContent(),/crosses/u);
  await get('avoid').tap();
  assert.equal(await get('place').inputValue(),'high');
  await get('unmark').tap();
  const next=await save(view);
  assert.equal(next.state.printed,false);
  assert.equal(next.state.format,'gamebrain-titles/2');
  assert.equal(next.state.cards[0].motion,'rise');
  const layers=JSON.parse(Buffer.from(next.files['layers.json']));
  assert.deepEqual(layers.clips[1].transform.ty.map(k=>k.at),[0,4]);
  assert.deepEqual(layers.clips[1].transform,layers.clips[2].transform);
  assert.equal(next.state.cards[0].text,'Look up');
  assert.deepEqual(next.files['clean.mp4'],files['clean.mp4']);
  assert.equal(next.files['captioned.mp4'],undefined);
  assert.equal(next.files['cut.json'],undefined);
  await get('drop').tap();
  assert.ok(await get('archive').isHidden());
  await get('undo').tap();
  await get('close').tap();
  for(const [buffer,text] of [[zip,'Blackbird <&> gold'],[next.zip,'Look up']]){
    await open(buffer);
    assert.equal(await get('words').inputValue(),text);
    assert.equal(await get('motion').inputValue(),buffer===zip?'':'rise');
    await get('close').tap();
  }
  assert.equal(sends.length,1);
  assert.deepEqual(store.library.videoSources(p),[]);
  assert.deepEqual(errors,[]);
  await view.close();
}
