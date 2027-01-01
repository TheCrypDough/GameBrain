import assert from 'node:assert/strict';
import test from 'node:test';
import { decode } from '../src/splats/input.mjs';
import { aligned,defaults } from '../src/splats/align.mjs';
import { lighting,receive } from '../src/splats/radiance.mjs';

function file(bands=2,change=()=>{}){
  const size=(bands+1)**2;
  const names=['x','y','z','opacity','scale_0','scale_1','scale_2','rot_0','rot_1','rot_2','rot_3',
    'f_dc_0','f_dc_1','f_dc_2',...Array.from({length:(size-1)*3},(_,i)=>'f_rest_'+i)].sort();
  const lines=['ply','format binary_little_endian 1.0','element vertex 3',...names.map(n=>'property float '+n),'end_header',''];
  const header=Buffer.from(lines.join('\n'));
  const data=Buffer.alloc(3*names.length*4);
  for(let i=0;i<3;i++){
    const base=Object.fromEntries(names.map(k=>[k,0]));
    for(let c=0;c<3;c++)for(let k=0;k<size-1;k++)base['f_rest_'+(c*(size-1)+k)]=100*i+10*c+k+1;
    Object.assign(base,{f_dc_0:2,x:i,y:1,z:-4,rot_0:1,opacity:[6,-14,0][i]});
    change(base,i);
    names.forEach((n,k)=>data.writeFloatLE(base[n],(i*names.length+k)*4));
  }
  return Buffer.concat([header,data]);
}
const approx=(v,w)=>assert.ok(Math.abs(v-w)<1e-5,v+' vs '+w);

test('read numeric coefficient order even when a PLY writer sorts field names as text',()=>{
  for(const n of [1,2,3]){
    const model=decode(file(n),'indoor.ply');
    assert.equal(model.degree,n);
    assert.ok(model.directional);
    const stride=3*(n+1)**2;
    assert.equal(model.color.length,stride*3);
    assert.equal(model.points[10],1);
    approx(model.color[0],.5+2*.2820947917738781);
    for(let i=0;i<3;i++)for(let c=0;c<3;c++)for(let k=1;k<(n+1)**2;k++)
      assert.equal(model.color[stride*i+3*k+c],100*i+10*c+k);
    const scale={...defaults,axis:'z'};
    const light=lighting(model,scale);
    assert.equal(light.degree,n);
    assert.deepEqual(light.axes,[1,0,0,0,0,1,0,-1,0]);
    assert.equal(aligned(model.points,scale).data.length,32);
    assert.equal(light.values.length,stride*2);
    assert.equal(light.values[stride+3],201);
    assert.equal(lighting(model,{...scale,alpha:80}).values.length,stride);
    const rows=[[0,0,-1],[0,1,0],[1,0,0]];
    assert.deepEqual(lighting(model,scale,rows).axes,rows.flat());
  }
});
test('unsupported degree, missing fields and unusable coefficients retain the constant preview',()=>{
  const fallback=bytes=>{
    const model=decode(bytes,'study.ply');
    assert.equal(model.degree,0);assert.equal(model.color,undefined);
    assert.equal(lighting(model,defaults),null);
    assert.ok(model.points.length);
  };
  fallback(file(0));
  fallback(file(4));
  const b=file(2);
  b[b.indexOf('f_rest_17')]=97;
  fallback(b);
  fallback(file(3,(row,i)=>{if(i===2)row.f_rest_11=NaN;}));
  fallback(file(1,row=>{row.f_rest_0=Infinity;}));
});
test('one authenticated payload keeps geometry and radiance in matching sample order',async()=>{
  const {points,color}=decode(file(2),'a.ply');
  const packet=(degree,bytes=new Float32Array([...points,...color]))=>new Response(bytes,{headers:{
    'content-type':'application/octet-stream','x-harmonics':String(degree),'x-count':'3','x-directional':'yes'}});
  const received=await receive(packet(2));
  assert.deepEqual(received.points,points);
  assert.deepEqual(received.color,color);
  assert.equal(received.degree,2);assert.equal(received.count,3);
  await assert.rejects(receive(packet(3)));
  await assert.rejects(receive(packet(2,points)));
  await assert.rejects(receive(packet(10)));
  await assert.rejects(receive(new Response('no')));
  assert.deepEqual((await receive(packet(0,points))).points,points);
});

import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStudio } from '../src/studio-store.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { cameraPlan,firstWalk } from '../src/splats/plan.mjs';
import { track,picture,attest } from '../src/splats/delivery.mjs';
import { createFilmPrinter } from '../src/film-print/printer.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
import { spzFixture } from './fixtures/spz.mjs';

async function source(t,spz=false){
  const home=await mkdtemp(join(tmpdir(),'gb-light-'));
  const store=openStudio(':memory:');
  const accessKey=randomUUID(),libraryFiles=createLibraryFiles({storageDirectory:join(home,'library')});
  const p=store.createProject({title:'Light',media:'film',description:'Colors at a doorway',creator:'Fixture'});
  const server=createStudioServer({store,libraryFiles,accessKey,runner:{}}).listen(0,'127.0.0.1');
  t.after(async()=>{
    const wait=once(server,'close');server.close();server.closeAllConnections();await wait;
    store.close();
    await rm(home,{recursive:true,force:true,maxRetries:3});
  });
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const auth=await fetch(origin+'/studio/sign-in',{method:'POST',headers:{origin},
    body:new URLSearchParams({key:accessKey}),redirect:'manual'});
  const cookie=auth.headers.get('set-cookie').split(';')[0];
  const base=origin+'/studio/projects/'+p+'/splats';
  const bytes=spz?spzFixture({degree:3,change:(_,parts)=>{parts[1][1]=0;}}):file(2,(row,i)=>{
    row.f_dc_0=0;
    for(const k of Object.keys(row))if(k.startsWith('f_rest_'))row[k]=0;
    row.f_rest_0=.25;row.f_rest_9=.44;row.f_rest_23=-.12;
    row.opacity=i===1?-16:3;
  });
  const body=new FormData();
  body.set('title','Sunset');body.set('credit','Fixture');body.set('rights','Private');body.set('clear','yes');
  body.set('file',new File([bytes],spz?'window.spz':'window.ply'));
  const uploaded=await fetch(base+'/import',{method:'POST',headers:{cookie,origin},body,redirect:'manual'});
  assert.equal(uploaded.status,303);
  const key=uploaded.headers.get('location').split('?source=')[1];
  const {stamp}=store.captures.source(p,key);
  const fetchData=suffix=>fetch(base+'/points?source='+key+'&stamp='+stamp+suffix,{headers:{cookie}});
  const raw=firstWalk([2,1,2],true);
  const plan=cameraPlan({...raw,stops:raw.stops.slice(0,2).map(s=>({...s,seconds:1}))});
  const edit={key,stamp,id:randomUUID(),latest:'',from:'',plan:JSON.stringify(plan),permissions:'yes'};
  const model=await receive(await fetchData('&color=sh'));
  const take=store.captures.save(p,edit,model);
  const choice={review:randomUUID(),room:'gallery',score:64,feet:32,digest:take.digest};
  store.captures.review(p,take.id,{id:choice.review,previous:'',decision:'approve',checked:'yes',digest:take.digest,
    note:'Fixture only',frame:'0'});
  choice.audio=track(take,choice).digest;
  return {store,p,fetchData,home,origin,base,take,model,choice,edit,accessKey};
}

test('pinned bytes use opt-in color delivery. Earlier approved passes still reproduce their own renderer',async t=>{
  const {store,p,fetchData,take,model,choice,edit}=await source(t);
  assert.equal(model.degree,2);
  assert.equal(take.renderer,3);
  const legacy=await receive(await fetchData(''));
  assert.equal(legacy.degree,0);
  assert.deepEqual(legacy.points,model.points);
  const film=picture(take,model,choice);
  assert.equal(film.version,3);assert.equal(film.light.degree,2);
  assert.equal(Buffer.from(film.light.values,'base64').length,2*27*4);
  assert.throws(()=>picture(take,legacy,choice));
  attest(film);
  film.light.axes[0]=-.5;
  assert.throws(()=>attest(film));
  const prior={...edit,id:randomUUID(),latest:take.id,from:take.id};
  const old=store.captures.save(p,prior,legacy);
  assert.equal(old.renderer,2);
  assert.equal(store.captures.save(p,prior,model).renderer,2);
  const mix={...choice,review:randomUUID(),digest:old.digest};
  mix.audio=track(old,mix).digest;
  const previous=picture(old,model,mix);
  assert.equal(previous.version,2);assert.equal(previous.light,undefined);
  const copy=store.captures.save(p,{...prior,id:randomUUID(),latest:old.id,from:old.id},model);
  assert.equal(copy.renderer,3);
  assert.equal(store.captures.notes(p,copy.id).length,0);
});

test('shader responds to source direction through degree three, including a rotated room and texture row crossing',
  {skip:!chrome,timeout:90000},async t=>{
    const {base,origin,accessKey,take}=await source(t);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const ui=await browser.newPage({viewport:{width:375,height:812}});
    await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    const errors=[];
    ui.on('pageerror',e=>errors.push(e.message));
    await ui.goto(base+'/'+take.id);
    await ui.waitForFunction(()=>document.querySelector('[data-splats] [data-play]')?.disabled===false);
    assert.match(await ui.locator('[data-splats] [data-count]').innerText(),/degree 2/);
    const [lit,dark,rotated,three]=await ui.evaluate(async()=>{
      const {viewer}=await import('/splats/renderer.mjs');
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=101;
      const gpu=viewer(canvas,3),gl=canvas.getContext('webgl2');
      const out=new Uint8Array(4);
      const points=new Float32Array(261*16);
      const visible=260;
      points.set([0,0,0,1,.14,0,0,.5,0,.14,0,.5,0,0,.14,.5],visible*16);
      const axes=[1,0,0,0,1,0,0,0,1];
      function at(degree,heading,north,frame){
        const stride=3*(degree+1)**2,values=new Float32Array(261*stride),k=visible*stride;
        values.set([.5,.5,.5],k);
        values[k+6]=.6;
        if(degree===3){values[k+3*6+1]=.4;values[k+3*12+2]=.3;}
        gpu.use(points,{degree,axes:frame,values});
        gpu.draw({east:0,up:0,north,heading,pitch:0,fov:65});
        gl.readPixels(50,50,1,1,gl.RGBA,gl.UNSIGNED_BYTE,out);
        return [...out];
      }
      const result=[at(1,180,2,axes),at(1,0,-2,axes),at(1,0,-2,[-1,0,0,0,1,0,0,0,-1]),at(3,180,2,axes)];
      gpu.dispose();return result;
    });
    const close=(x,y)=>assert.ok(Math.abs(x-y)<=2,x+' vs '+y);
    close(lit[0],255*(.5+.6*.488602512));close(dark[0],255*(.5-.6*.488602512));close(rotated[0],lit[0]);
    close(lit[1],128);close(three[1],255*(.5+.4*2*.315391565));close(three[2],255*(.5+.3*2*.373176333));
    assert.deepEqual(errors,[]);
  });

for(const format of ['ply','spz'])test(format+' · the isolated movie renderer consumes a reviewed pass with filtered color channels',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:120000},async t=>{
    const {home,take,model,choice}=await source(t,format==='spz');
    assert.equal(take.renderer,3);
    const plan=picture(take,model,choice);
    const print=createFilmPrinter({enabled:true,browser:chrome,scratchRoot:join(home,'print')});
    let proof;
    await print.print({source:'splat',key:'synthetic',plan,check:()=>attest(plan),
      save:async(file,report)=>{assert.ok(file);proof=report;}});
    assert.equal(proof.status,'verified');
    assert.equal(proof.frames,24);
    assert.equal(proof.closed,true);
  });
