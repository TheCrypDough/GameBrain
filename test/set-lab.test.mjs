import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import {styleTeams} from '../src/workspace/style-teams.mjs';
import {sets,defaults,rehearse,improvements,view,wallCoverage} from '../src/set-lab/plan.mjs';
import {shot} from '../src/set-lab/geometry.mjs';
import {studyFacts} from '../src/workspace/study-facts.mjs';
import {studioCheck,extraFigures} from '../src/workspace/study-check.mjs';
import {alternatives} from '../src/workspace/study-options.mjs';
import {outlineScan,overlapText} from '../src/set-lab/outline.mjs';
import {setGlb} from '../src/set-lab/model.mjs';

const check=(key,v={})=>rehearse(key,{...defaults(key),...v});
const close=(x,y)=>assert.ok(Math.abs(x-y)<.00001,x+' ≠ '+y);
const readGlb=bytes=>{
  assert.equal(bytes.toString('ascii',0,4),'glTF');
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  const len=bytes.readUInt32LE(12);
  const model=JSON.parse(bytes.toString('utf8',20,20+len));
  const raw=bytes.subarray(28+len);
  assert.equal(raw.length,model.buffers[0].byteLength);
  return {model,raw};
};

test('outline coverage uses the orbit camera and keeps lighting out of its worst-angle mask',()=>{
  const s=defaults('lowmesh');
  const scan=outlineScan(T,s,true,true);
  const {weakest,views,mask}=scan;
  assert.equal(views.length,12);
  assert.equal(scan.distance,15);
  assert.ok(views.every((v,i)=>v.degrees===30*i&&v.frame===4*i&&v.overlap>=weakest.overlap));
  assert.equal(overlapText(weakest.overlap),'91.7%');
  const counts=[0,0,0,0];
  for(const v of mask)counts[v]++;
  assert.equal(counts[1],weakest.lost);
  assert.equal(counts[2],weakest.extra);
  assert.equal(counts[3],weakest.both);
  assert.deepEqual(outlineScan(T,{...s,finish:'brass',sun:22,budget:1000,level:'lod'}).views,views);
  const other=outlineScan(T,{...s,sides:'6'});
  assert.ok(other.weakest.extra>0&&other.weakest.lost>0);
  assert.notEqual(outlineScan(T,s,false).weakest.overlap,weakest.overlap);
  assert.throws(()=>outlineScan(T,{...s,sides:'200'}));
});

test('a recommendation cannot hide the triangle excess or invent a matching percentage unnoticed',()=>{
  const A=defaults('lowmesh'),B={...A,level:'lod'};
  const {proof,rows}=studyFacts('lowmesh',{A,B});
  const options=alternatives(rows,rows.map(r=>r.name));
  const brief='Compare both meshes.';
  assert.ok(options.optionA.length<=144&&options.optionB.length<=144);
  assert.match(options.optionA,/452 triangles.*Over target by 52/u);
  assert.match(options.optionB,/152 triangles.*Fits target.*91\.7%/u);
  assert.deepEqual(extraFigures({...options,brief},'Compare 91.7% with 85% and 85 %.'),['85%']);
  const earlier=alternatives(rows,['level','measurement']);
  assert.equal(earlier.optionA,'Export detail Near mesh · 452 triangles, target 400');
  const reason='A meets the 400 target. It gets 85% coverage.';
  const warning=studioCheck(proof,'A',{...options,brief},reason,x=>x);
  assert.match(warning,/Over target by 52/u);
  assert.match(warning,/85%/u);
  assert.doesNotMatch(studioCheck(proof,'B',{...options,brief},'152 triangles fit.',x=>x),/studio-flag/u);
  assert.equal(studioCheck(null,'A',{...options,brief},reason,x=>x),'');
});

test('a photo contact projects back to the chosen floor pixel and screen horizon',()=>{
  for(const x of [10,52,94])for(const horizon of [24,49,70])for(const lens of [18,35,85]){
    const trial=check('platefit',{x,horizon,lens,y:89});
    const {rotation,yfov,at}=shot(T,trial,0);
    const camera=new T.PerspectiveCamera(yfov*180/Math.PI,16/9,.025,260);
    camera.position.set(...at);camera.quaternion.copy(rotation);camera.updateMatrixWorld();
    const projected=new T.Vector3(...trial.placement.point).project(camera);
    close((projected.x+1)*50,x);close((1-projected.y)*50,89);
    close((1-new T.Vector3(0,at[1],-10).project(camera).y)*50,horizon);
  }
  assert.throws(()=>check('platefit',{y:47}),/below/);
  assert.throws(()=>check('platefit',{x:0}));
  assert.throws(()=>check('platefit',{link:'anything'}));
});

test('wall clearances cover both travel extremes, including a tight fit and a height failure',()=>{
  const trial=check('vstage');
  const {needWidth,needHeight}=wallCoverage(trial.settings);
  const exact=check('vstage',{width:needWidth,roof:needHeight});
  assert.ok(!exact.warn);
  close(view(trial,0).at[0],-1.5);
  close(view(trial,24).at[0],1.5);
  close(view(trial,48).at[0],-1.5);
  for(const params of [{width:needWidth-1},{roof:needHeight-1},{width:1300},{width:900,roof:270}]){
    const trial=check('vstage',params);
    assert.ok(trial.warn);
    const changes=improvements(trial);
    assert.ok(changes.length);
    for(const {values} of changes)assert.ok(!check('vstage',{...trial.settings,...values}).warn);
  }
});

test('model advice is achievable and a future exception changes one object group',()=>{
  const original=check('lowmesh');
  assert.equal(original.scene.count,452);
  const best=improvements(original)[0];
  assert.ok(best);
  const alternative=check('lowmesh',best.values);
  assert.equal(alternative.scene.count,396);
  assert.equal(original.settings.sides,'8');
  assert.equal(check('lowmesh',{level:'lod'}).scene.count,152);
  assert.deepEqual(improvements(check('lowmesh',{budget:30})),[]);
  assert.throws(()=>check('lowmesh',{far:450}));
  for(const form of ['rail','fork','ring'])for(const [exception,group] of [
    ['beacon','Service beacon'],['bay','Middle bay'],['tower','Signal tower']]){
    const a=check('futurekit',{exception,form}),b=check('futurekit',{exception,form,variation:'missing'});
    assert.notDeepEqual(a.scene.parts,b.scene.parts);
    const others=scene=>scene.parts.filter(p=>p.group!==group);
    assert.deepEqual(others(a.scene),others(b.scene));
    assert.deepEqual(check('futurekit',{exception,form,light:'off'}).scene.parts,a.scene.parts);
  }
});

test('GLBs contain actual model triangles, finite normals, ground pivots and the rehearsed camera',()=>{
  for(const key of Object.keys(sets))for(const opts of key==='lowmesh'?[{},{level:'lod'}]:[{}]){
    const trial=check(key,opts);
    const {model,raw}=readGlb(setGlb(key,trial.settings));
    const floats=i=>{
      const a=model.accessors[i],view=model.bufferViews[a.bufferView];
      return Array.from({length:view.byteLength/4},(_,j)=>raw.readFloatLE(view.byteOffset+4*j));
    };
    let count=0;
    const beacon=model.nodes.find(n=>n.name==='Service beacon');
    close(beacon.translation[1],0);
    let height=0,min=Infinity;
    for(const [i,mesh] of model.meshes.entries())for(const item of mesh.primitives){
      const xyz=floats(item.attributes.POSITION),normals=floats(item.attributes.NORMAL);
      assert.ok(xyz.every(Number.isFinite));
      assert.equal(xyz.length,normals.length);
      for(let k=0;k<normals.length;k+=3){
        close(Math.hypot(...normals.slice(k,k+3)),1);
        if(beacon.mesh===i){height=Math.max(height,xyz[k+1]);min=Math.min(min,xyz[k+1]);}
      }
      count+=xyz.length/9;
    }
    close(min,0);close(height,1.8);
    assert.equal(count,trial.scene.count);
    assert.deepEqual(model.extras.gamebrainSet.settings,trial.settings);
    assert.equal(model.cameras.length,1);
    if(key==='platefit'){assert.equal(model.animations,undefined);continue;}
    const [path,rot]=model.animations[0].samplers;
    const times=floats(path.input),pos=floats(path.output),q=floats(rot.output);
    assert.equal(times.length,49);
    for(let i=0;i<=48;i++){
      close(times[i],i/24);
      const step=shot(T,trial,i);
      step.at.forEach((v,j)=>close(pos[i*3+j],v));
      close(Math.abs(new T.Quaternion(...q.slice(4*i,4*i+4)).dot(step.rotation)),1);
    }
  }
});

const project=(s,media)=>s.createProject({media,title:'Route',creator:'Crew',description:'In progress'});
function plan(key,solo=false){
  const {jobs,goal,test,lead}=workflows.get(key),brief='Unshared notes. Do not include in the export.';
  const role=styleTeams.find(t=>t.key===key).role;
  return solo?{key:'solo',role,brief}:{key,jobs,goal,test,lead,brief};
}
const save=(plan,parent=null)=>({request:randomUUID(),parent,plan});

test('all four specialists accept a checked pair of decisions alone and with a connected crew',t=>{
  const s=openStudio(':memory:'),p=project(s,'game'),w=s.workflows;
  t.after(()=>s.close());
  for(const key of Object.keys(sets))for(const solo of [true,false]){
    const {id}=w.save(p,save(plan(key,solo)));
    const {settings,facts}=check(key);
    const packet={settings,facts,request:randomUUID(),replace:false,wire:!solo};
    const child=w.exposure.save(p,id,packet);
    const checkChild=w.exposure.inspect(p,child.id);
    assert.equal(checkChild.connected,!solo);
    assert.deepEqual(checkChild.saved.settings,settings);
    assert.deepEqual(Object.fromEntries(checkChild.existing.map(r=>[r.key,r.value])),facts);
    assert.equal(checkChild.existing.length,2);
    assert.throws(()=>w.exposure.save(p,id,{...packet,facts:{...facts,claim:'verified'}}),{status:409});
    assert.equal(w.exposure.inspect(p,id).saved,null);
  }
  assert.equal(s.missions.list(p,10).length,0);
});

async function host(t,options={}){
  const s=openStudio(':memory:'),p=project(s,'game'),q=project(s,'film'),key=randomUUID();
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false,...options}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();s.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  let cookie='';
  const send=(path,body,from=origin)=>fetch(origin+path,{redirect:'manual',
    headers:{cookie,origin:from,accept:'application/json'},...(body?{method:'POST',body:new URLSearchParams(body)}:{})});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {s,p,q,cookie,origin,send,path:'/studio/projects/'+p+'/workspace/'};
}


test('a set download belongs to the owner and accepts only numeric controls and known choices',async t=>{
  const {s,p,q,path,origin,send}=await host(t);
  const id=s.workflows.save(p,save(plan('platefit'))).id;
  const url=path+id+'/set.glb';
  const settings=defaults('platefit'),post={data:JSON.stringify(settings)};
  assert.notEqual((await fetch(origin+url,{method:'POST',body:new URLSearchParams(post),redirect:'manual'})).status,200);
  assert.notEqual((await send(url.replace(p,q),post)).status,200);
  assert.notEqual((await send(url,post,'https://elsewhere.invalid')).status,200);
  assert.notEqual((await send(url)).status,200);
  assert.notEqual((await send(path+id+'/timing.html')).status,200);
  assert.notEqual((await send(url,{data:JSON.stringify({...settings,photo:'private'})})).status,200);
  const response=await send(url,post);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('content-type'),'model/gltf-binary');
  assert.match(response.headers.get('cache-control'),/no-store/);
  const bytes=Buffer.from(await response.arrayBuffer());
  assert.ok(!bytes.includes('Unshared notes')&&!bytes.includes(id)&&!bytes.includes(p));
  assert.deepEqual(bytes,setGlb('platefit',settings));
  assert.equal(s.missions.list(p,10).length,0);
});

test('change a shot on a phone, compare two meshes and keep a local plate off the wire',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {s,p,path,origin,cookie}=await host(t);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name,value}]);
  const errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>d.accept());
  page.on('request',r=>{if(r.method()==='POST')posts.push(r.postDataBuffer());});
  const get=k=>page.locator('[data-rl="'+k+'"]'),field=k=>page.locator('[data-set-field="'+k+'"]');
  const start=async key=>{
    const id=s.workflows.save(p,save(plan(key))).id;
    await page.goto(origin+path+id+'/exposure');
    await page.waitForFunction(()=>!document.querySelector('[data-rl=shell]').disabled);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.ok(await get('bad').isHidden(),await get('bad').innerText());
  };
  const pixels=()=>get('frame').evaluate(v=>v.toDataURL());
  const download=async k=>{
    const ready=page.waitForEvent('download');
    await get(k).click();
    return readFile(await (await ready).path());
  };
  await start('vstage');
  await page.locator('[data-vr=start]').click();
  await field('width').fill('1300');
  const mode=id=>page.locator('[data-screen="'+id+'"]');
  await mode('both').click();
  const screens=page.locator('.rl-matched');
  assert.equal(await screens.locator('canvas').count(),2);
  assert.ok(await screens.evaluate(el=>{
    const [a,b]=el.querySelectorAll('canvas');
    return a.toDataURL()!==b.toDataURL();
  }));
  await mode('wipe').click();
  await mode('reveal').locator('input').fill('35');
  assert.equal(await screens.evaluate(el=>el.style.getPropertyValue('--split')),'35%');
  const originalSize=page.viewportSize();
  const bounds=async()=>screens.locator('canvas').evaluateAll(nodes=>nodes.map(node=>{
    const {width,height,x,y}=node.getBoundingClientRect();
    return [width,height,x,y];
  }));
  for(const width of [375,800,805,1180]){
    await page.setViewportSize({width,height:812});
    const [one,two]=await bounds();
    assert.ok(one[0]>110&&one[1]>50);
    assert.deepEqual(one,two,'Same camera window at '+width);
  }
  await page.setViewportSize(originalSize);
  assert.match(await get('caption').innerText(),/Exposed/);
  await get('ideas').getByRole('button',{name:/Limit travel/}).click();
  assert.match(await get('caption').innerText(),/covers/);
  await page.locator('[data-vr=A]').click();
  assert.equal(await field('travel').inputValue(),'300');
  assert.equal(await page.locator('[data-set-fader=travel]').inputValue(),'300');
  await page.locator('[data-vr=B]').click();
  assert.equal(await field('travel').inputValue(),'160');
  await page.locator('[data-vr=end]').click();
  await page.locator('[data-vr=discard]').click();
  assert.ok(await screens.isHidden());
  assert.equal(await page.locator('.stl-glass [data-rl=frame]').count(),1);
  await get('save').click();
  await page.waitForURL(u=>!u.pathname.endsWith('exposure'));
  const kept=s.workflows.exposure.inspect(p,new URL(page.url()).pathname.split('/').at(-1));
  assert.equal(kept.saved.settings.travel,160);
  await start('lowmesh');
  const near=await pixels();
  await get('ink').check();
  assert.notEqual(await pixels(),near);
  await get('measure').locator('summary').click();
  await get('scan').waitFor();
  assert.match(await get('overlap').textContent(),/5\.2 m/);
  await get('far').check();
  await page.waitForFunction(()=>document.querySelector('[data-rl=overlap]').textContent.includes('15 m'));
  assert.match(await get('overlap').textContent(),/91\.7%/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await get('jump-scan').click();
  assert.equal(await get('seek').inputValue(),String(outlineScan(T,defaults('lowmesh')).weakest.frame));
  await get('ideas').getByRole('button').click();
  assert.equal(await field('sides').inputValue(),'6');
  await page.waitForFunction(()=>document.querySelector('[data-rl=overlap]').textContent.includes('90.9%'));
  await field('far').fill('20');
  await get('scan').waitFor({state:'hidden'});
  await start('futurekit');
  const lights=await pixels();
  await get('dark').check();
  assert.notEqual(await pixels(),lights);
  const plate=await download('png');
  await start('platefit');
  const empty=await pixels(),count=posts.length;
  await get('file').setInputFiles({name:'private-floor.png',mimeType:'image/png',buffer:plate});
  await page.waitForFunction(()=>document.querySelector('[data-rl=source]').textContent.startsWith('Local photo'));
  assert.notEqual(await pixels(),empty);
  assert.equal(posts.length,count);
  const model=readGlb(await download('glb')).model;
  assert.deepEqual(model.extras.gamebrainSet.settings,defaults('platefit'));
  assert.ok(!model.images&&!model.textures);
  assert.equal(posts.length,count+1);
  const sent=posts.at(-1);
  assert.ok(sent.length<1024&&!sent.includes('private-floor')&&!sent.includes(plate.subarray(0,20)));
  await get('clear').click();
  assert.equal(await pixels(),empty);
  assert.equal(s.missions.list(p,10).length,0);
  assert.deepEqual(errors,[]);
});
