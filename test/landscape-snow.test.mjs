import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {unzipSync,strFromU8} from 'three/addons/libs/fflate.module.js';
import {studio} from './fixtures/scene-studio.mjs';
import {originalLand,landKind,landSettings} from '../src/landscape/plan.mjs';
import {createGrid,landscapePlants} from '../src/landscape/grid.mjs';
import {worldOpening} from '../src/landscape/move-design.mjs';
import {landscapeRuntime} from '../src/landscape/runtime.mjs';

const {GAMEBRAIN_TEST_CHROMIUM:chrome,GAMEBRAIN_TEST_GODOT:godot,GAMEBRAIN_TEST_SNOW_GL:render}=process.env;
test('snow travels through an exported camera opening and its Godot player',{skip:!chrome,timeout:90000},async t=>{
  const {store,p,origin,accessKey}=await studio(t);
  const land={...originalLand,landform:'mountains',relief:'high',weather:'blizzard',wind:'fresh',bearing:'north'};
  const plan=landSettings(land),grid=createGrid(plan),shots=worldOpening(grid,plan,landscapePlants(grid,plan),'left');
  const take=store.landscapes.save(p,{id:randomUUID(),previous:null,copied:null,workflow:null,sources:[],title:'Private alpine',
    data:{land,kind:landKind,shots,frame:{clock:4,tilt:14,turn:-18,distance:225},surface:'alpine'}});
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+'/studio/projects/'+p+'/landscape/'+take.id);
  await page.waitForSelector('[data-landscape]:not([inert])');
  await page.locator('.ls-exports summary').click();
  assert.ok(await page.locator('[data-ls-snow-export]').isVisible());
  await page.locator('[data-ls-opening]').check();
  const editing=page.waitForEvent('download');
  await page.locator('[data-ls-blender]').click();
  const kit=unzipSync(await readFile(await (await editing).path()));
  const sheet=JSON.parse(strFromU8(kit['cameras.json']));
  assert.equal(sheet.frames.length,96);
  const ready=page.waitForEvent('download');
  await page.locator('[data-ls-godot]').click();
  const files=unzipSync(await readFile(await (await ready).path()));
  await page.close();
  const world=JSON.parse(strFromU8(files['world.json']));
  assert.deepEqual(world.snow,[.42,.8,1]);
  assert.deepEqual(sheet.weather,{clock:world.clock,snow:world.snow,conditions:world.conditions});
  assert.ok(world.conditions.keyframes.every(k=>k.rain===0));
  assert.equal(world.opening.frames.length,96);
  const runtime=await landscapeRuntime();
  assert.deepEqual(Object.keys(files).sort(),[...Object.keys(runtime),'world.json','Landscape.glb','recipe.json'].sort());
  for(const [name,source] of Object.entries(runtime))assert.equal(strFromU8(files[name]),source);
  await t.test('Godot seeks and skips the snowfall',{skip:!godot},async()=>{
    const dir=await mkdtemp(join(tmpdir(),'gb-snow-'));
    try{
      for(const [name,data] of Object.entries(files)){
        await writeFile(join(dir,name),data);
      }
      await writeFile(join(dir,'Check.gd'),await readFile(new URL('fixtures/landscape-snow.gd',import.meta.url)));
      const run=async(...args)=>{
        const {stdout,stderr}=await promisify(execFile)(godot,['--path',dir,...args],{timeout:35000,windowsHide:true});
        assert.doesNotMatch(stdout+stderr,/SCRIPT ERROR|SHADER ERROR|Parse Error|ERROR:/u);
        return stdout;
      };
      await run('--headless','--import');
      const display=render==='1'?['--audio-driver','Dummy','--rendering-method','gl_compatibility']:['--headless'];
      const log=await run(...display,'--script','Check.gd','--quit-after','220');
      assert.match(log,/Snow at the cut/u);
      if(render==='1'){
        assert.match(log,/Snow samples /u);
        t.diagnostic(log.match(/Snow samples \d+/u)[0]);
      }
    }finally{await rm(dir,{recursive:true,force:true});}
  });
});
