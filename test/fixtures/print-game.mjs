import assert from 'node:assert/strict';
import {mkdtemp,readFile,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {unzipSync} from 'three/addons/libs/fflate.module.js';

export async function tryGame(t,browser,view,get,withClips){
  const dir=await mkdtemp(join(tmpdir(),'gb-crossing-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:4}));
  const link=get('game-ready'),book=get('browser');
  const prompt=await get('prompt').inputValue(),found=await get('found').inputValue();
  await book.locator('summary').tap();
  await get('walk').tap();
  const stage=get('game-scene');
  await get('guide').tap();
  assert.equal(await view.locator('.gb-tutor option:checked').textContent(),'Return control to the player');
  await view.keyboard.press('Escape');
  await view.locator('[data-crossing-open]').tap();
  await stage.locator('[data-press-pass]').tap();
  await stage.locator(withClips?'[data-choice-skip]':'[data-choice-continue]').tap();
  const stat=view.locator('[data-crossing-status]');
  assert.match(await stat.innerText(),/River path/);
  await view.locator('[data-crossing-right]').tap();
  await view.waitForFunction(()=>document.querySelector('[data-crossing-picture]').getAttribute('aria-label').includes('Step 1 of'));
  await view.locator('[data-crossing-open]').tap();
  await view.keyboard.press('Escape');
  assert.match(await stat.innerText(),/Movie closed.*River path/);
  await get('game-back').tap();
  assert.equal(await get('prompt').inputValue(),prompt);
  await get(withClips?'build':'single').tap();
  const [download]=await Promise.all([view.waitForEvent('download'),link.tap()]);
  const bytes=await readFile(await download.path());
  for(const label of ['surface.json','plate.mp4','ink.rgba','gamebrain.json','local-name.png','blob:http','/studio/projects/'])
    assert.ok(!bytes.includes(label),label);
  if(withClips){
    const files=unzipSync(bytes);
    const card=JSON.parse(Buffer.from(files['GameBrainFilm/choice.json']));
    assert.equal(card.copy.prompt,prompt);
    assert.deepEqual(card.found,{file:'answer.mp4',event:'Found'});
    assert.deepEqual(card.missed,{file:'pass.mp4',event:'Passed'});
    assert.ok(card.hits[11].bits);
    for(const i of [0,2,19,23])assert.equal(card.hits[i],null);
    assert.equal(card.first,undefined);
    await mkdir(join(dir,'GameBrainFilm'));
    for(const [path,data] of Object.entries(files)){
      assert.match(path,/^(GameBrainFilm\/)?[a-z0-9-]+\.\w+$/iu);
      await writeFile(join(dir,path),data,{flag:'wx'});
    }
  }else{
    assert.ok(!bytes.includes('</script><script>window.leak=1'));
    await writeFile(join(dir,'index.html'),bytes,{flag:'wx'});
  }
  await get('action').fill('Try a different sign');
  assert.ok(await link.isHidden());
  const game=await browser.newPage({viewport:{width:320,height:744},hasTouch:true,offline:true});
  const errors=[];
  game.setDefaultTimeout(8500);
  game.on('pageerror',e=>errors.push(e.message));
  game.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,160));});
  game.on('request',r=>{if(/^https?:/u.test(r.url()))errors.push(r.url());});
  await game.goto(pathToFileURL(join(dir,'index.html')).href);
  const ask=k=>game.locator('[data-crossing-'+k+']'),press=k=>game.locator('[data-press-'+k+']');
  await ask('open').tap();
  assert.ok(await game.evaluate(()=>GameBrainChoice.active&&GameBrainChoice.play()===GameBrainChoice.play()));
  await press('time').fill('11');
  await game.waitForFunction(()=>!document.querySelector('[data-press-act]').disabled);
  if(!withClips){
    const box=await press('movie').boundingBox();
    await game.touchscreen.tap(box.x+box.width*148/320,box.y+box.height*88/180);
    assert.equal(await press('outcome').textContent(),'Your choice');
  }
  if(withClips)await press('sound').tap();
  await press('act').press('Enter');
  assert.equal(await game.locator('[data-choice-result]').textContent(),found);
  if(withClips)assert.ok(await game.locator('[data-choice-movie]').evaluate(m=>m.muted));
  await game.locator(withClips?'[data-choice-skip]':'[data-choice-continue]').tap();
  assert.match(await ask('status').textContent(),/Lantern bridge/);
  assert.equal(await ask('question').textContent(),found);
  await ask('right').focus();
  await game.keyboard.down('d');
  await game.waitForFunction(()=>document.querySelector('[data-crossing-status]').textContent.includes('Tower lit'));
  await game.keyboard.up('d');
  await ask('open').tap();
  await press('pass').tap();
  await game.locator('[data-choice-continue]').tap();
  assert.match(await ask('status').textContent(),/River path.*0 of 3/);
  assert.ok(await game.evaluate(()=>!GameBrainChoice.active&&!window.leak&&document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  await game.close();
}
