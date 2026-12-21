import assert from 'node:assert/strict';
import test from 'node:test';
import { decode } from '../src/splats/input.mjs';
import { aligned } from '../src/splats/align.mjs';
import { cameraBasis } from '../src/splats/renderer.mjs';
import { preview,cameraPlan } from '../src/splats/plan.mjs';
import { makeCloud,readGrid,gridLimit } from '../src/splats/photo.mjs';

const grid=(w,h)=>{
  const buf=Buffer.alloc(20+w*h*6);
  buf.write('GBD1');
  [w,h,w,h].forEach((n,i)=>buf.writeUInt32LE(n,4+i*4));
  for(let i=0;i<w*h;i++){
    buf.set([i%128,86,141,i===0?0:255],20+i*4);
    buf.writeUInt16LE(i%w<w/2?65535:0,20+w*h*4+i*2);
  }
  return buf;
};
const settings={amount:55,fov:65,reverse:false};
test('a photograph back-projects to the original pixel centers from the first camera in portrait and landscape',()=>{
  for(const [w,h] of [[96,54],[54,96],[64,64]]){
    const src=readGrid(grid(w,h)),{ply,depth,record}=makeCloud(src,settings);
    assert.equal(depth.subarray(1,4).toString(),'PNG');
    const raw=decode(ply,'view.ply');
    assert.equal(raw.count,w*h-1);
    assert.ok(raw.count<gridLimit);
    assert.ok(raw.points[2]>raw.points[(w-2)*14+2]);
    assert.ok(Math.abs(raw.points[11]-86/255)<.001);
    const plan=cameraPlan(record.plan);
    const path=preview(plan);
    const first=path.images[0];
    assert.deepEqual(path.images.at(-1).east,first.east);
    assert.equal(path.contacts.length,0);
    const eye=cameraBasis(first).eye;
    const model=aligned(raw.points,plan.scale);
    for(const i of [1,2,w-1,Math.floor(w*h*.64),w*h-1]){
      const offset=16*(i-1);
      const [x,y,z]=[0,1,2].map(j=>model.data[offset+j]-eye[j]);
      const focal=record.focal;
      assert.ok(Math.abs(x*focal/(-z)+w/2-(i%w+.5))<1e-4);
      assert.ok(Math.abs(-y*focal/(-z)+h/2-(Math.floor(i/w)+.5))<1e-4);
    }
    const flipped=decode(makeCloud(src,{...settings,reverse:true}).ply,'x.ply');
    assert.ok(flipped.points[2]<flipped.points[(w-2)*14+2]);
    assert.equal(first.up,1.65);
  }
});
test('a grid cannot claim extra bytes, oversized dimensions or opaque data when no pixel is visible',()=>{
  const buf=grid(60,40);
  for(const f of [buf.subarray(0,-1),Buffer.from(buf).fill(0,0,3),Buffer.from(buf).fill(255,12,16)])
    assert.throws(()=>readGrid(f));
  const input=readGrid(buf);
  for(const patch of [{amount:-1},{amount:120},{fov:0},{reverse:1},{reverse:'true'}])
    assert.throws(()=>makeCloud(input,{...settings,...patch}));
  assert.throws(()=>makeCloud(readGrid(buf.fill(0,20)),settings),/visible/);
});

import { encodePng } from '../src/png.mjs';
import { photoWorker,photoLimit } from '../src/splats/photo-worker.mjs';
import { installedPhotoTools,photoTools } from '../src/splats/tools.mjs';

const picture=(w,h)=>{
  const rgb=Buffer.alloc(h*(w*3+1));
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const pixel=y*(w*3+1)+x*3+1;
    const wall=y<h*.62,post=x>w*.4&&x<w*.5;
    rgb.fill(post?215:wall?92:Math.round(y/h*190),pixel,pixel+3);
  }
  return encodePng(w,h,rgb);
};
test('optional worker stays offline and absent tools leave the rest of Studio available',async()=>{
  assert.equal(photoWorker(null),null);
  assert.throws(()=>photoTools({GAMEBRAIN_PHOTO_TOOLS:'relative'}),/absolute/);
  const no=photoWorker({python:'gamebrain-missing-runtime',model:'missing'});
  await assert.rejects(no(Buffer.alloc(0)),/still/);
  await assert.rejects(no(Buffer.alloc(photoLimit+1)),/still/);
  await assert.rejects(no(Buffer.alloc(10)),/setup:splats/);
});
test('the host worker estimates inverse depth and can use an artist map without a network call',
  {skip:process.env.GAMEBRAIN_TEST_PHOTO!=='1',timeout:110000},async()=>{
    const tools=installedPhotoTools();
    assert.ok(tools);
    const src=picture(704,408),run=photoWorker();
    const first=run(src);
    await assert.rejects(run(src),/another photo/i);
    const result=await first;
    assert.ok(result.w*result.h<=gridLimit);
    assert.equal(result.width,704);
    assert.equal(result.height,408);
    assert.ok(new Set(result.map).size>100);
    const cloud=makeCloud(result,settings);
    assert.equal(cloud.record.count,result.w*result.h);
    const manual=await run(src,src);
    assert.ok(Math.abs(manual.map.readUInt16LE(0)/257-92)<.001);
    await assert.rejects(run(src,picture(56,56)),/match/);
    await assert.rejects(run(Buffer.from('no jpeg')),/still/);
    await assert.rejects(run(picture(12,165)),/still/);
    await assert.rejects(photoWorker({...tools,model:tools.marker})(src),/setup:splats/);
  });

import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdtemp,readdir,readFile,writeFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStudio,studioSchemaVersion } from '../src/studio-store.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';

const create=(store,media)=>store.createProject({media,title:'Photo exercise',creator:'Studio',description:'Compare two views'});
async function host(t,worker){
  const dir=await mkdtemp(join(tmpdir(),'gb-photo-'));
  const db=join(dir,'studio.sqlite'),folder=join(dir,'files');
  const store=openStudio(db),accessKey=randomUUID(),libraryFiles=createLibraryFiles({storageDirectory:folder});
  const server=createStudioServer({accessKey,store,libraryFiles,photoWorker:worker,runner:{},missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    const done=once(server,'close');
    server.close();server.closeAllConnections();
    await done;
    store.close();
    await rm(dir,{recursive:true,force:true,maxRetries:4});
  });
  const origin='http://127.0.0.1:'+server.address().port;
  const send=(path,data,cookie='',from=origin)=>fetch(origin+path,{redirect:'manual',headers:{Origin:from,cookie},
    ...(data&&{method:'POST',body:data})});
  const login=await send('/studio/sign-in',new URLSearchParams({key:accessKey}));
  const p=create(store,'film'),base='/studio/projects/'+p+'/splats';
  return {origin,accessKey,store,db,folder,p,base,send,cookie:login.headers.get('set-cookie').split(';')[0]};
}
const photo=()=>new File([picture(80,48)],'private-name.png');
function post(){
  const fields=new FormData();
  for(const [k,v] of Object.entries({title:'Tall trees',credit:'Studio',rights:'Own work',clear:'yes',
    photo:photo(),fov:'70',amount:'60'}))fields.set(k,v);
  return fields;
}
const fake=async()=>readGrid(grid(80,48));
test('photo processing requires the optional worker and a private host',async t=>{
  const {base,send,cookie}=await host(t,null);
  assert.match(await (await send(base,null,cookie)).text(),/npm run setup:splats/);
  assert.equal((await send(base+'/photo',post(),cookie)).status,409);
});
test('one transaction pins all sources, map and PLY. Retry, wrong project, lost source and invalid forms',async t=>{
  const {store,folder,p,base,send,cookie}=await host(t,fake);
  const path=base+'/photo',fields=post();
  assert.equal((await send(path,fields)).status,401);
  assert.equal((await send(path,fields,cookie,'https://example.invalid')).status,403);
  for(const [k,v] of [['clear','no'],['credit',''],['amount','-1'],['pin','bogus'],['reverse','no'],['fov','2'],
    ['photo',new File(['text'],'secret.png')]]){
    const form=post();
    form.set(k,v);
    assert.equal((await send(path,form,cookie)).status,400,k);
  }
  fields.append('photo',photo());
  assert.equal((await send(path,fields,cookie)).status,400);
  fields.set('photo',photo());
  fields.set('map',photo());
  fields.set('reverse','yes');
  const result=await send(path,fields,cookie);
  assert.equal(result.status,303);
  const where=result.headers.get('location'),key=where.split('?source=')[1];
  assert.equal((await send(path,fields,cookie)).headers.get('location'),where);
  const files=await readdir(folder);
  assert.equal(files.length,4);
  const row=store.library.photos.get(p,key);
  assert.equal(row.recipe.method,'Supplied depth');
  assert.equal(row.recipe.reverse,true);
  assert.equal(row.recipe.plan.stops[0].fov,70);
  assert.equal(row.original.filename,'photo.png');
  assert.equal(row.supplied.filename,'map.png');
  assert.equal(row.capture.credit,'Studio');
  assert.equal(row.depth.rights,'Own work');
  const page=await (await send(where,null,cookie)).text();
  assert.doesNotMatch(page,/private-name/);
  assert.match(page,/Near in white/);
  assert.match(page,/Single view/);
  const obj=decode(await readFile(join(folder,key)),'photo.ply');
  assert.equal(obj.count,80*48-1);
  const other=create(store,'game');
  assert.equal(store.library.photos.get(other,key),null);
  const reuse=post();
  reuse.delete('photo');
  reuse.set('pin',row.original.id);
  assert.equal((await send(path.replace(p,other),reuse,cookie)).status,409);
  assert.equal((await send(path,reuse,cookie)).status,303);
  assert.equal((await readdir(folder)).length,6);
  await writeFile(join(folder,row.original.id),picture(80,49));
  assert.equal((await send(path,reuse,cookie)).status,409);
  assert.equal((await readdir(folder)).length,6);
});
test('an existing Studio database gains the photo links without changing the original project',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-photo-up-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:4}));
  const path=join(dir,'studio.sqlite'),first=openStudio(path);
  const p=create(first,'game');first.close();
  const db=new DatabaseSync(path);
  db.exec('DROP TABLE photo_splat; PRAGMA user_version=138;');
  db.close();
  const next=openStudio(path);
  try{
    assert.equal(next.project(p).title,'Photo exercise');
    assert.equal(next.library.photos.get(p,'no'),null);
  }finally{next.close();}
  const check=new DatabaseSync(path);
  try{assert.equal(check.prepare('PRAGMA user_version').get().user_version,studioSchemaVersion);}
  finally{check.close();}
});
const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a phone can create a photo pass and save the calibrated view for review',
  {skip:!chrome,timeout:95000},async t=>{
    const {origin,accessKey,base,store,p}=await host(t,process.env.GAMEBRAIN_TEST_PHOTO==='1'?photoWorker():fake);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>{
      if(new URL(route.request().url()).origin===origin)return route.continue();
      errors.push('outside request');
      return route.abort();
    });
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+base);
    const by=k=>page.locator('[data-splats] [data-'+k+']');
    await by('photo').locator('summary').first().tap();
    const form=by('photo-form');
    await form.locator('[name="photo"]').setInputFiles({name:'trees.png',mimeType:'image/png',buffer:picture(80,48)});
    for(const [k,v] of Object.entries({title:'The woods',credit:'Studio',rights:'Own work'}))
      await form.locator('[name='+k+']').fill(v);
    await form.locator('[name=clear]').check();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
    await form.locator('button').tap();
    await page.waitForURL('**/splats?source=*',{timeout:65000});
    await by('made-photo').locator('summary').tap();
    await page.waitForFunction(()=>[...document.querySelectorAll('[data-made-photo] img')].every(i=>i.naturalWidth>0));
    await page.waitForFunction(()=>document.querySelector('[data-splats] [data-title]').value==='The woods');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
    assert.equal(await by('key=fov').inputValue(),'65');
    await by('save').locator('[name=permissions]').check();
    await by('submit').tap();
    await by('note').waitFor();
    const take=store.captures.open(p,store.captures.list(p)[0].id);
    const row=store.library.photos.get(p,take.key);
    assert.deepEqual(take.plan,row.recipe.plan);
    assert.deepEqual(errors,[]);
  });
