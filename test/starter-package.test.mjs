import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright-core';
import {firstPictures} from '../src/production/first-pass.mjs';
import {freezeGodotPackage,runGodotPackageCheck} from '../src/godot-package-check.mjs';
import {freezeGodotWeb,buildGodotWeb} from '../src/godot-web.mjs';
import {createWebBuilds} from '../src/web-build.mjs';
import {studio} from './fixtures/scene-studio.mjs';
import {gameKit} from './fixtures/game-kit.mjs';

const executable=process.env.GAMEBRAIN_TEST_GODOT;
const platform={linux:'linux',win32:'windows'}[process.platform];
const packages=process.env.GAMEBRAIN_TEST_STARTER_EXPORTS;
const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;

test('a first pass launches as a packaged desktop game and as Godot Web in private Studio',
  {skip:!executable||!platform||!['1','all'].includes(packages),timeout:600000},async t=>{
    const dir=await mkdtemp(join(tmpdir(),'gb-starter-release-'));
    t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:4}));
    const studioState=join(dir,'state'),scratchRoot=join(dir,'scratch');
    await mkdir(studioState);
    const webBuilds=createWebBuilds({storageDirectory:join(studioState,'builds')});
    const {store,send,origin,accessKey}=await studio(t,{webBuilds});
    const p=store.exploreIdea({requestId:randomUUID(),brief:'A playable film. Solve a puzzle and sneak past the guards.'});
    const {revision,rows}=firstPictures(store,store.studioIdea(p));
    const game=store.createProject({title:'Portable',creator:'Studio',media:'game',description:'Test the export.'});
    assert.ok(browser,'Provide GAMEBRAIN_TEST_CHROMIUM to play the Web export.');
    const web=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
    t.after(()=>web.close());
    let ran=0;
    for(const [i,{picture,changes}] of rows.entries()){
      const {genre}=picture;
      if(!genre||packages!=='all'&&!['stealth','puzzle'].includes(genre))continue;
      const file=await send('/studio/projects/'+p+'/production/first?revision='+revision+'&godot='+i+'~'+changes[0].key);
      const files=await gameKit(file);
      const workspace=join(dir,genre),outputDirectory=join(dir,'player-'+genre);
      await mkdir(workspace);
      for(const [name,data] of Object.entries(files))if(name.startsWith('godot/')){
        assert.match(name,/^godot\/[a-z0-9_-]+\.[a-z0-9]+$/iu);
        await writeFile(join(workspace,name.slice(6)),data);
      }
      const params={workspace,studioState,scratchRoot,executable};
      const plan=await freezeGodotPackage({...params,platform});
      const {result,manifest}=await runGodotPackageCheck({...params,plan,platform,outputDirectory});
      assert.equal(result.outcome,'passed',result.log);
      assert.equal(manifest.boot.marker,'GameBrain '+genre+' ready.');
      assert.ok(manifest.boot.passed&&manifest.smoke.passed);
      t.diagnostic([genre,platform,manifest.version,manifest.architecture,result.outcome].join(' '));
      // These are temporary signed-in test projects. Keep just one expanded
      // player on disk at a time, even when testing every starter.
      await rm(outputDirectory,{recursive:true,force:true,maxRetries:4});
      const webPlan=await freezeGodotWeb({...params,preset:'Web'});
      const build=await buildGodotWeb({...params,webBuilds,plan:webPlan});
      await webBuilds.verify(build);
      assert.equal(build.provenance.sourceSha256,result.sourceSha256);
      const id=store.addRevision(game,{destination:'browser',label:genre,notes:'Godot Web'},null,null,build);
      await checkBrowser(web,accessKey,origin,game,id,genre,manifest.boot.marker);
      assert.equal(await readFile(join(workspace,'project.godot'),'utf8'),files['godot/project.godot'].toString());
      ran++;
    }
    assert.equal(ran,packages==='all'?12:2);
  });

async function checkBrowser(browser,accessKey,origin,game,id,genre,marker){
  const page=await browser.newPage({viewport:{width:1000,height:830}});
  try{
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    page.on('console',msg=>{if(/SCRIPT ERROR|ERROR:/.test(msg.text()))errors.push(msg.text().slice(0,200));});
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    const ready=page.waitForEvent('console',{predicate:item=>item.text().includes(marker),timeout:45000});
    await Promise.all([ready,page.goto(origin+'/studio/projects/'+game+'/revisions/'+id+'/play')]);
    const surface=page.frameLocator('iframe.web-player').locator('#canvas');
    await surface.waitFor();
    assert.ok(await surface.isVisible(),genre);
    if(genre==='puzzle'){
      await surface.focus();
      const before=await surface.screenshot();
      await surface.press('a');
      await page.waitForFunction(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)))));
      const after=await surface.screenshot();
      assert.ok(!before.equals(after),'Pressing the first switch should change the rendered game.');
    }
    assert.deepEqual(errors,[],genre);
  }finally{await page.close();}
}
