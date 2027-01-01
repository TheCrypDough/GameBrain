import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createLibraryFiles} from '../src/library-files.mjs';
import {studio} from './fixtures/scene-studio.mjs';
import {applyPhotoColor,photoWindow} from '../src/levels/photo.mjs';

test('the frozen picture has exact framing, stays in bounds and respects the strength of a level color treatment',()=>{
  for(const [shape,a,b] of [['wide',16,9],['square',1,1],['tall',9,16],['portrait',4,5],['full',12,7]]){
    for(const scale of [1,1.7,3])for(const point of [-100,460,1600]){
      const c=photoWindow(960,560,shape,scale,point,point);
      assert.ok(c.x>=0&&c.y>=0&&c.x+c.sw<=960&&c.y+c.sh<=560);
      assert.equal(c.width*b,c.height*a);
    }
  }
  const buffer=new Uint8ClampedArray([20,20,20,255,60,60,60,50]);
  const grey=Array.from({length:256},(_,i)=>i/255);
  const ramps=[grey,grey.map(()=>0),grey.map(()=>1)];
  applyPhotoColor(buffer,ramps,1,0,0);
  assert.deepEqual([...buffer],[20,20,20,255,60,60,60,50]);
  applyPhotoColor(buffer,ramps,.5,.5,0);
  assert.deepEqual([...buffer],[20,10,138,255,60,30,158,50]);
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('capture all six game types and both RPG views, keep the preview pixels and stage a shot without saving a level',
  {skip:!browser,timeout:100000},async t=>{
    const dir=await mkdtemp(join(tmpdir(),'gb-game-photo-'));
    t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
    const libraryFiles=createLibraryFiles({storageDirectory:dir});
    const {origin,store,accessKey}=await studio(t,{libraryFiles});
    const p=store.createProject({media:'game',creator:'Home',title:'The secret',description:'Private notes.'});
    const base=origin+'/studio/projects/'+p;
    const {chromium}=await import('playwright-core');
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
    t.after(()=>app.close());
    const ui=await app.newPage({viewport:{width:320,height:812},hasTouch:true});
    ui.setDefaultTimeout(11000);
    const errors=[];
    ui.on('pageerror',e=>errors.push(e.message));
    ui.on('request',r=>{if(!r.url().startsWith(origin)&&!r.url().startsWith('blob:'))errors.push(r.url());});
    await ui.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{origin}});
    const el=k=>ui.locator('[data-photo-'+k+']');
    const shelf=ui.locator('[data-game-photo]');
    let handoff,last;
    for(const [i,genre] of ['','stealth','shooter','voxel','life','quest','journey'].entries()){
      await ui.goto(base+'/levels'+(genre?'?genre='+(i===6?'quest':genre):''));
      await ui.locator('[data-lv-game]:not([inert])').waitFor();
      if(i<3)await ui.locator('[data-lv-start]').tap();
      if(i===6){
        await ui.locator('[data-q-view]').tap();
        await ui.locator('[data-q-journey]').waitFor();
      }
      await el('open').tap();
      await shelf.waitFor();
      if(i<3)assert.equal(await ui.locator('[data-lv-pause]').textContent(),'Resume');
      if(i===3||i===4)assert.ok(await el('picture').evaluate(c=>c.width*c.height>900000));
      await el('shape').selectOption(['full','square','wide','portrait','tall','full','wide'][i]);
      await el('zoom').press('ArrowRight');
      await el('picture').press('ArrowLeft');
      await el('save').tap();
      await el('film').waitFor();
      assert.equal(await shelf.evaluate(node=>node.scrollWidth-node.clientWidth),0);
      const picture=store.motion.images(p)[0];
      assert.equal(store.motion.images(p).length,i+1);
      assert.ok(!picture.title.includes('The secret'));
      assert.ok(picture.size>1500);
      assert.ok((await el('art').getAttribute('href')).endsWith('?image='+picture.id));
      const url='/studio/library/assets/'+picture.assetId+'/versions/'+picture.id+'/preview';
      assert.ok(await el('picture').evaluate(async(canvas,url)=>{
        const bitmap=await createImageBitmap(await (await fetch(url)).blob());
        const other=document.createElement('canvas');
        other.width=bitmap.width;other.height=bitmap.height;
        const ctx=other.getContext('2d');ctx.drawImage(bitmap,0,0);bitmap.close();
        const read=c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        const saved=read(other);
        return canvas.width===other.width&&canvas.height===other.height&&read(canvas).every((n,i)=>n===saved[i]);
      },url));
      handoff=await el('film').getAttribute('href');
      last=picture.id;
      await el('center').tap();
      assert.ok(await el('links').isHidden());
      await el('close').tap();
      await shelf.waitFor({state:'hidden'});
      if(i<3)assert.equal(await ui.locator('[data-lv-pause]').textContent(),'Resume');
    }
    await ui.goto(origin+handoff);
    const stage=ui.locator('[data-film-stage]:not([inert])');
    await stage.waitFor();
    assert.equal(JSON.parse(await stage.getAttribute('data-film-stage')).plan.plate.version,last);
    assert.equal(store.homeArt.current(p).version,null);
    assert.equal(store.projectDetails(p).revisions.length,0);
    assert.deepEqual(errors,[]);
  });
