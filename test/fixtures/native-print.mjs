import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {unzipSync} from 'three/addons/libs/fflate.module.js';
import {inspectMedia} from '../../src/inspect-media.mjs';

const execute=promisify(execFile);
const godot=process.env.GAMEBRAIN_TEST_GODOT;

async function runGodot(root,files){
  const dir=join(root,'Painted game');
  await mkdir(join(dir,'GameBrainFilm'),{recursive:true});
  for(const [name,bytes] of Object.entries(files)){
    assert.match(name,/^(GameBrainFilm\/)?[a-zA-Z0-9-]+\.[a-z]+$/u);
    await writeFile(join(dir,name),bytes);
  }
  const answer=await inspectMedia(join(dir,'GameBrainFilm','clip-2.ogv'));
  assert.deepEqual(answer.streams.map(s=>s.codec),['theora','vorbis']);
  const pass=await inspectMedia(join(dir,'GameBrainFilm','clip-3.ogv'));
  assert.deepEqual(pass.streams.map(s=>s.codec),['theora']);
  if(!godot)return;
  const invoke=async args=>{
    const {stdout,stderr}=await execute(godot,['--headless','--path',dir,...args],{windowsHide:true,timeout:20000});
    assert.doesNotMatch(stdout+stderr,/SCRIPT ERROR|Parse Error|ERROR:/u);
    return stdout;
  };
  await invoke(['--import']);
  await writeFile(join(dir,'check.gd'),await readFile(new URL('./printed-choice.gd',import.meta.url)));
  assert.match(await invoke(['--max-fps','60','--script','check.gd','--quit-after','400']),/PRINT PATHS PASS/u);
}

async function runUnity(root,files,prefix){
  const dir=join(root,'Unity print');
  await mkdir(dir);
  for(const n of [1,2,3]){
    const clip=files[prefix+'clip-'+n+'.webm'];
    assert.ok(Buffer.from(clip).includes('V_VP8'));
    assert.equal(Buffer.from(clip).includes('A_VORBIS'),n===2);
  }
  for(const [path,bytes] of Object.entries(files)){
    if(path.endsWith('.cs')||path.endsWith('/events.json'))await writeFile(join(dir,path.split('/').at(-1)),bytes);
  }
  if(!process.env.GAMEBRAIN_TEST_PWSH)return;
  const script=await readFile(new URL('./printed-unity.ps1',import.meta.url),'utf8');
  const {stdout}=await execute(process.env.GAMEBRAIN_TEST_PWSH,['-NoLogo','-NoProfile','-NonInteractive','-Command',script],
    {cwd:dir,windowsHide:true,timeout:17000});
  assert.match(stdout,/printed-unity-ok/u);
}

function runUnreal(files,prefix){
  const plugin='project/Plugins/GameBrainFilm/Source/GameBrainFilm/';
  const code=path=>Buffer.from(files[plugin+path]).toString('utf8');
  assert.match(code('Public/GameBrainCinema.h'),/CatchPrintAt/u);
  assert.match(code('Private/GameBrainCinema.cpp'),/Session::OnInk/u);
  assert.match(code('Private/FilmOverlay.cpp'),/InkOrigin/u);
  for(const n of [1,2,3]){
    const clip=Buffer.from(files[prefix+'clip-'+n+'.webm']);
    assert.ok(clip.includes('V_VP8'));
    assert.equal(clip.includes('A_VORBIS'),n===2);
  }
}

export async function tryNative(page,get,root,privateItems){
  await get('opportunity').locator('summary').tap();
  await get('frame').fill('2');
  await get('set-first').tap();
  await get('frame').fill('21');
  await get('set-last').tap();
  await get('opportunity').locator('summary').tap();
  const native=get('native'),link=get('game-ready');
  await get('browser').locator('summary').tap();
  assert.equal(await get('engine').inputValue(),'godot');
  // Chromium can omit multipart bodies containing Blob data from the
  // protocol. Observe the actual FormData at the fetch boundary instead.
  await page.evaluate(()=>{
    const send=window.fetch;
    window.conversions=[];
    window.fetch=(url,init)=>{
      if(init?.method==='POST'&&String(url).includes('/content/prints/')){
        const {body}=init;
        window.conversions.push({name:body.get('media')?.name,keys:[...body.keys()].sort(),
          clock:body.get('clock'),digest:body.get('digest'),engine:String(url).split('/').pop()});
      }
      return send(url,init);
    };
  });
  let original;
  const players={godot:'GameBrainFilm/',unity:'project/Assets/GameBrainFilm/Resources/GameBrainFilm/',
    unreal:'project/Plugins/GameBrainFilm/Resources/Scenes/'};
  for(const [engine,prefix] of Object.entries(players)){
    await get('engine').selectOption(engine);
    assert.ok(await link.isHidden());
    await page.evaluate(()=>{window.conversions=[];});
    await native.tap();
    await page.waitForFunction(()=>!document.querySelector('[data-su-native]').disabled,null,{timeout:40000});
    assert.ok(await link.isVisible(),await get('build-status').textContent());
    assert.ok(await get('film').evaluate(el=>el.scrollWidth<=el.clientWidth));
    const [d]=await Promise.all([page.waitForEvent('download'),link.tap()]);
    const files=unzipSync(await readFile(await d.path()));
    assert.ok(d.suggestedFilename().startsWith(engine+'-print-f'));
    const book=JSON.parse(Buffer.from(files[prefix+'events.json']));
    assert.equal(book.choice.ink.length,24);
    assert.equal(book.choice.fps,24);
    assert.equal(book.choice.copy.found,'The bay lights up.');
    assert.equal(book.choice.copy.missed,'The boats keep sailing.');
    assert.ok(book.choice.ink[11].bits.length);
    for(const i of [0,1,22,23])assert.deepEqual(book.choice.ink[i],{x:-1,y:-1,w:0,h:0,bits:''});
    const logs=await page.evaluate(()=>window.conversions);
    assert.deepEqual(logs.map(r=>r.clock),['24/24/0','24/48/0','24/24/0']);
    for(const row of logs){
      assert.equal(row.engine,engine);
      assert.deepEqual(row.keys,['clock','digest','media']);
      assert.match(row.digest,/^[a-f0-9]{64}$/u);
      assert.equal(row.name,'printed.mp4');
    }
    for(const bytes of Object.values(files))for(const item of privateItems)
      assert.ok(!Buffer.from(bytes).includes(item));
    assert.deepEqual(book.events.map(row=>row.event??row.name),['Choice','Found','Passed']);
    original??=book.choice;
    assert.deepEqual(book.choice,original);
    if(engine==='godot')await runGodot(root,files);
    else if(engine==='unity')await runUnity(root,files,prefix);
    else runUnreal(files,prefix);
  }
  await get('browser').locator('summary').tap();
}
