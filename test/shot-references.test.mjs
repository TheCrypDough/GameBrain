import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash,randomUUID } from 'node:crypto';
import { openStudio } from '../src/studio-store.mjs';
import {assetCodes,mentions} from '../src/references/codes.mjs';
import { newMove } from '../src/moves/path.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function setup(t,medium='film'){
  const store=openStudio(':memory:');
  t.after(()=>store.close());
  const project=media=>store.createProject({title:'Out of the fog',description:'Private',creator:'Author',media});
  const film=project(medium), game=project('game');
  const board=store.storyboards.create(film,{requestId:randomUUID(),title:'Porthole',format:'landscape',intent:'Signal the pilot.'});
  const shot=randomUUID();
  store.storyboards.update(film,board,'add',shot,{expected:'1',title:'Beacon',picture:'A red lamp above the pilot.',notes:'Unsent sound direction'});
  const anchor={board,version:2,shot};
  function pin(title,kind='image',projectId=film,bytes=Buffer.from(title),other={}){
    const [suffix,preview]=({image:['png','image/png'],audio:['wav','audio/wav'],video:['mp4','video/mp4'],model:['blend',null]})[kind];
    const id=randomUUID();
    const snapshot={id,filename:'private-original-'+title+'.'+suffix,kind,preview,sha256:sha(bytes),size:bytes.length};
    const saved=store.library.save(null,{title,label:'First',credit:'Author',rights:'Original test material',tool:'Offline',...other},snapshot);
    store.library.pin(projectId,saved.assetId,id);
    return id;
  }
  return {store,refs:store.references,film,game,anchor,pin};
}
const slot=(role,version='',cue='Use the lamp only.',other={})=>({role,version,cue,...other});
const draft=changes=>({id:randomUUID(),title:'Signal',method:'hybrid',action:'The pilot raises a lamp.',
  keep:'Brass button on the left.',avoid:'No background crowd.',rows:[],...changes});

test('ordered references stay tied to the exact shot, assets and per-type numbers across moves, edits and retries',t=>{
  const {store,refs,film,game,anchor,pin}=setup(t);
  const face=pin('Private portrait'),room=pin('Clock room'),voice=pin('Dialogue','audio'),clip=pin('Travel','video');
  const edits=draft({anchor,rows:[slot('motion',clip,'Slow start.'),slot('identity',face,'Pilot’s face.'),
    slot('voice',voice,'Welsh, quiet.'),slot('place',room,'Keep the compass left.')]});
  const one=refs.save(film,edits);
  assert.equal(one.version,1);
  assert.equal(refs.save(film,edits).id,one.id);
  const view=refs.open(film,one.id);
  assert.equal(view.shot.title,'Beacon');
  assert.deepEqual(view.items.map(row=>row.tag),['@Video 1','@Image 1','@Audio 1','@Image 2']);
  assert.throws(()=>refs.open(game,one.id),e=>e.status===404);
  assert.throws(()=>refs.save(film,{...edits,title:'Changed'}),e=>e.status===409);
  store.storyboards.update(film,anchor.board,'save',anchor.shot,{expected:'2',title:'Another shot',picture:'B.'});
  const two=refs.save(film,{...edits,id:randomUUID(),parent:one.id,rows:edits.rows.toReversed()});
  const changed=refs.open(film,two.id);
  assert.equal(changed.version,2);
  assert.equal(changed.shot.title,'Beacon');
  assert.deepEqual(changed.items.map(row=>[row.tag,row.version]),[
    ['@Image 1',room],['@Audio 1',voice],['@Image 2',face],['@Video 1',clip]]);
  assert.match(changed.script,/@Image 1.+Keep the compass left/u);
  assert.doesNotMatch(changed.script,/Private portrait|private-original|Unsent sound direction/u);
  assert.equal(refs.open(film,one.id).script,view.script);
  assert.throws(()=>refs.save(film,{...edits,id:randomUUID(),parent:one.id}),e=>e.status===409);
  assert.equal(refs.list(film,anchor)[0].id,two.id);
  assert.equal(refs.list(film,{...anchor,version:3}).length,0);
});

const agree=({check},more={})=>({check,rights:'yes',reviewed:'yes',...more});
test('only the selected set can be cleared for local use, with separate permission for identity and voice',t=>{
  const {refs,store,film,game,pin,anchor}=setup(t);
  const voice=pin('Call','audio'),lamp=pin('Signal'),other=pin('Other','image',game);
  const move=store.library.moves.save(film,{id:randomUUID(),title:'Close pass',notes:'private',spec:newMove('follow')});
  const packet=draft({move:move.id,anchor,rows:[slot('identity',lamp),slot('voice',voice,'Low and warm.',{start:4,end:26})]});
  const make=changes=>refs.save(film,{...packet,id:randomUUID(),...changes});
  assert.throws(()=>make({rows:[slot('voice',lamp)]}),/file type/u);
  assert.throws(()=>make({rows:[slot('prop',other)]}),/pinned/u);
  assert.throws(()=>make({rows:[slot('motion',other)]}),/pinned/u);
  assert.throws(()=>make({rows:[slot('voice',voice,'Late',{start:33,end:144})]}),/frame/u);
  assert.throws(()=>make({action:'Use @Image 3'}),/numbers/u);
  assert.throws(()=>make({rows:[slot('__proto__',lamp)]}));
  assert.throws(()=>make({anchor:{...anchor,shot:randomUUID()}}));
  const pending=make({rows:[slot('identity',lamp),slot('voice','','')]});
  assert.ok(pending.issues.some(s=>s.includes('stand-in')));
  assert.ok(pending.issues.some(s=>s.includes('Choose a file')));
  assert.throws(()=>refs.review(film,pending.id,agree(pending,{performance:'yes'})),e=>e.status===409);
  const ready=make({rows:[{...packet.rows[0],proxy:true},packet.rows[1]]});
  assert.deepEqual(ready.issues,[]);
  assert.equal(ready.motion.spec.frames,ready.frames);
  assert.match(ready.script,/frames 4–26/u);
  assert.throws(()=>refs.review(film,ready.id,agree(ready)),/permission/u);
  assert.throws(()=>refs.review(film,ready.id,agree(ready,{check:pending.check,performance:'yes'})),e=>e.status===409);
  assert.throws(()=>refs.forExport(film,ready.id),e=>e.status===409);
  const approved=refs.review(film,ready.id,agree(ready,{performance:'yes'}));
  assert.equal(approved.clearance.performance,true);
  assert.equal(refs.review(film,ready.id,agree(ready,{performance:'yes'})).clearance.at,approved.clearance.at);
  assert.equal(refs.forExport(film,ready.id).id,ready.id);
  const next=make({parent:ready.id,rows:ready.rows,action:'Pull back.'});
  assert.equal(next.clearance,null);
  assert.throws(()=>refs.forExport(film,next.id),e=>e.status===409);
  assert.throws(()=>refs.forExport(game,ready.id),e=>e.status===404);
  assert.equal(refs.uses(film,voice).filter(v=>v.cleared).length,1);
  assert.deepEqual(refs.uses(game,voice),[]);
  store.library.unpin(film,voice);
  assert.ok(refs.open(film,ready.id).issues.some(s=>s.includes('Pin the original')));
  assert.throws(()=>refs.forExport(film,ready.id),e=>e.status===409);
  assert.throws(()=>make({parent:next.id,rows:ready.rows}),e=>e.status===409);
});

import { once } from 'node:events';
import { mkdtemp,rm,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import yauzl from 'yauzl';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createStudioServer } from '../src/studio-server.mjs';

const red=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAwAAAAICAIAAABChommAAAAEUlEQVR4nGP41GVNEDGMKgIAd9mkoQDle6sAAAAASUVORK5CYII=','base64');
const blue=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAICAIAAAB/FOjAAAAAE0lEQVR4nGPQyHlAEmIY1UALDQAV2roB+uG7RwAAAABJRU5ErkJggg==','base64');
async function studio(t,runner={}){
  const context=setup(t),{store,pin,film,game}=context;
  const root=await mkdtemp(join(tmpdir(),'gb-reference-'));
  const libraryFiles=createLibraryFiles({storageDirectory:root});
  const a=pin('Lamp','image',film,red,{source:'https://example.org/private?tracking=secret'}),b=pin('Harbour','image',film,blue);
  await writeFile(join(root,a),red);await writeFile(join(root,b),blue);
  const camera=store.library.moves.save(film,{id:randomUUID(),title:'Glide',notes:'Unsent private note',spec:newMove('follow')});
  const accessKey=randomUUID();
  const server=createStudioServer({store,libraryFiles,accessKey,runner}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();server.close();await rm(root,{recursive:true,force:true})});
  const origin='http://127.0.0.1:'+server.address().port,base='/studio/projects/'+film,home=base+'/content/references';
  const other='/studio/projects/'+game+'/content/references';
  let cookie='';
  const send=(path,fields,from=origin)=>fetch(origin+path,{redirect:'manual',method:fields?'POST':'GET',
    headers:{origin:from,cookie},body:fields&&new URLSearchParams(fields)});
  assert.equal((await send(home)).headers.get('location'),'/studio/sign-in');
  assert.equal((await send(home,{})).status,401);
  cookie=(await send('/studio/sign-in',{key:accessKey})).headers.get('set-cookie').split(';')[0];
  return {...context,root,a,b,camera,libraryFiles,base,home,other,cookie,origin,send};
}
async function zip(response){
  const reader=await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()),{strictFileNames:true});
  const files=new Map();
  try {
    for await(const entry of reader.eachEntry()){
      const input=await promisify(reader.openReadStream.bind(reader))(entry),chunks=[];
      for await(const chunk of input)chunks.push(chunk);
      files.set(entry.fileName,Buffer.concat(chunks));
    }
    return files;
  } finally {reader.close()}
}

test('a private, checked handoff streams only the ordered files, camera samples and directions. Stale reviews and changed bytes stop it',async t=>{
  const {refs,film,home,other,a,b,anchor,camera,send,root}=await studio(t);
  const request=draft({anchor,move:camera.id,rows:[slot('place',b,'Distant pier.'),slot('prop',a,'Replace the glider.',{proxy:true})]});
  const path=home+'/'+request.id,packet={data:JSON.stringify(request)};
  assert.equal((await send(home,packet,'https://example.net')).status,403);
  assert.equal((await send(home,{...packet,unrelated:'hidden'})).status,400);
  assert.equal((await send(home,packet)).headers.get('location'),path+'#review');
  const file=path+'/download',saved=refs.open(film,request.id);
  assert.equal((await send(file)).status,409);
  assert.equal((await send(other+'/'+request.id+'/review',agree(saved))).status,404);
  assert.equal((await send(path+'/review',agree(saved))).status,303);
  assert.equal((await send(other+'/'+request.id+'/download')).status,404);
  const response=await send(file);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('content-type'),'application/zip');
  const files=await zip(response);
  const manifest=JSON.parse(files.get('shot.json'));
  assert.deepEqual(files.get('media/01-place.png'),blue);
  assert.deepEqual(files.get('media/02-prop.png'),red);
  assert.deepEqual(manifest.references.map(x=>[x.tag,x.sha256,x.credit]),[['@Image 1',sha(blue),'Author'],['@Image 2',sha(red),'Author']]);
  assert.equal(manifest.shot.version,2);
  assert.equal(manifest.frames,144);
  assert.deepEqual(JSON.parse(files.get('camera.json')),JSON.parse(JSON.stringify(bake(camera.spec))));
  assert.match(files.get('direction.txt').toString(),/@Image 1.+Distant pier/u);
  const visible=[...files].map(([name,v])=>name+v.toString()).join(' ');
  assert.doesNotMatch(visible,/private-original|Unsent|example\.org|secret|Quiet pier|Out of the fog/u);
  for(const id of [a,b,camera.id,film,anchor.board])assert.ok(!visible.includes(id));
  assert.equal((await send(path+'/withdraw',{check:saved.check})).status,303);
  assert.equal((await send(file)).status,409);
  assert.equal((await send(path+'/review',agree(saved))).status,409);
  const current=refs.open(film,request.id);
  assert.equal((await send(path+'/review',agree(current))).status,303);
  await writeFile(join(root,a),Buffer.alloc(red.length));
  assert.notEqual((await send(file)).status,200);
  assert.equal((await send(path+'/withdraw',{check:current.check})).status,303);
  assert.notEqual((await send(path+'/review',agree(refs.open(film,request.id)))).status,303);
  assert.equal(refs.open(film,request.id).clearance,null);
});
import { bake } from '../src/moves/path.mjs';

test('a storyboard opens the visual editor with its exact placement. A phone can reorder files, try Guide and download a checked set',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {anchor,base,home,origin,cookie,refs,film,a,b}=await studio(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:820}});
  ui.setDefaultTimeout(3300);
  const [name,value]=cookie.split('=');
  await ui.context().addCookies([{name,value,url:origin}]);
  const errors=[],external=[];
  ui.on('pageerror',error=>errors.push(error.message));
  ui.on('request',r=>{if(!r.url().startsWith(origin))external.push(r.url())});
  const by=s=>ui.locator(s);
  const button=name=>ui.getByRole('button',{name,exact:true});
  const fit=async()=>assert.ok(await ui.evaluate(()=>document.body.scrollWidth<=innerWidth));
  await ui.goto(origin+base+'/content/storyboards/'+anchor.board+'/2');
  await by('#shot-'+anchor.shot).getByRole('link',{name:'Shot references'}).click();
  await by('[data-ref-editor]').waitFor();
  assert.equal(await by('[name=action]').inputValue(),'A red lamp above the pilot.');
  await fit();
  await by('[name=action]').fill('Raise the light.');
  await button('Open Studio guide').click();
  assert.equal(await by('.gb-lessons select option:checked').textContent(),'Match shot references');
  await ui.keyboard.press('Escape');
  assert.equal(await by('[name=action]').inputValue(),'Raise the light.');
  await button('Add reference').click();
  await by('[name=role]').selectOption('prop');
  await button('Choose file').click();
  await by('[data-ref-filter]').fill('Lamp');
  await by('[data-pick="'+a+'"]').click();
  await by('[name=cue]').fill('Red glass.');
  await button('Add reference').click();
  await by('[name=role]').selectOption('place');
  await button('Choose file').click();
  await by('[data-pick="'+b+'"]').click();
  await by('[name=cue]').fill('Blue pier.');
  await button('Move earlier').click();
  assert.equal(await by('[name=cue]').inputValue(),'Blue pier.');
  assert.equal(await by('[data-ref-strip] button img').count(),2);
  await ui.waitForFunction(()=>[...document.querySelectorAll('[data-ref-strip] img')].every(img=>img.naturalWidth>0));
  await fit();
  await button('Save reference set').click();
  await ui.waitForURL(origin+home+'/*#review');
  const record=refs.list(film,anchor)[0];
  assert.deepEqual(refs.open(film,record.id).items.map(row=>row.version),[b,a]);
  assert.ok((await by('[data-direction]').textContent()).includes('@Image 1 · Location — Blue pier.'));
  await fit();
  await by('[name=rights]').check();await by('[name=reviewed]').check();
  await button('Approve for local use').click();
  await by('[data-download]').waitFor();
  await by('[data-copy-direction]').click();
  await by('[data-copy-status]').filter({hasText:/Copied|Select/u}).waitFor();
  for(const width of [320,960,1280]){
    await ui.setViewportSize({width,height:850});
    await fit();
  }
  await by('[data-edit-set]').click();
  await by('[name=cue]').fill('Distant blue pier.');
  assert.equal(await by('[data-download]').isVisible(),false);
  await button('Save next version').click();
  await ui.waitForFunction(id=>!location.href.includes(id),record.id);
  assert.equal(await by('[data-download]').count(),0);
  assert.ok((await by('[data-changes]').textContent()).includes('1'));
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
});

test('reference reviews propose the relevant crew without transmitting private files and keep discussion links on the chosen version',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {refs,store,film,game,home,base,a,b,origin,cookie,send,root}=await studio(t,{validateTask(){}});
  store.missions.saveScope(film,{workspace:root,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  const request=draft({title:'Private name',rows:[slot('identity',a,'Private red fabric.'),slot('place',b)]});
  const record=refs.save(film,request);
  const path=home+'/'+record.id;
  const other='/studio/projects/'+game+'/canvas';
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:384,height:824}});
  ui.setDefaultTimeout(3200);
  const [name,value]=cookie.split('=');
  await ui.context().addCookies([{name,value,url:origin}]);
  await ui.goto(origin+path);
  await ui.locator('[data-discuss]').click();
  const location=base+'/canvas?referenceSet='+record.id;
  await ui.waitForURL(origin+location);
  await ui.locator('[data-reference-crew]').click();
  const question=await ui.locator('#lc-text').inputValue();
  assert.ok(question.includes('Location')&&question.includes('Face or silhouette')&&question.length<1600);
  assert.doesNotMatch(question,/Private|raises|example\.org|Harbour/u);
  assert.ok(!question.includes(a)&&!question.includes(record.id));
  assert.deepEqual(await ui.locator('[data-member]:checked').evaluateAll(nodes=>nodes.map(n=>n.dataset.member).sort()),
    ['asset-rights-specialist','continuity-editor']);
  assert.equal(store.missions.list(film,4).length,0);
  const form={id:randomUUID(),brief:question,referenceSet:record.id};
  assert.equal((await send(other,{...form})).status,404);
  assert.equal((await send(base+'/canvas',{...form,revisionId:randomUUID()})).status,400);
  assert.equal((await send(base+'/canvas',form)).status,303);
  assert.equal((await send(base+'/canvas',{id:form.id,brief:question})).status,409);
  const ask={...form,id:randomUUID(),scopeId:store.missions.scope(film).id,askTeam:'yes','role-continuity-editor':'yes'};
  assert.equal((await send(base+'/canvas',ask)).status,303);
  const newer=refs.save(film,{...request,id:randomUUID(),parent:record.id,rows:request.rows.toReversed()});
  assert.equal((await send(base+'/canvas',{...ask,referenceSet:newer.id})).status,409);
  for(const url of [base,base+'/canvas']){
    const html=await(await send(url)).text();
    assert.equal(html.split('href="'+location+'"').length-1,2);
  }
  assert.ok((await(await send(base)).text()).includes(home+'/'+newer.id+'#review'));
});
import { specialistConsultant } from '../src/specialist-roster.mjs';

import { createMoveExporter } from '../src/moves/export.mjs';
import { readFile } from 'node:fs/promises';
test('Blender and MP4 outputs from one exact move travel with a look reference. A different move cannot borrow its proof',
 {skip:!process.env.GAMEBRAIN_TEST_BLENDER||process.env.GAMEBRAIN_TEST_FFMPEG!=='1'||!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {store,refs,film,origin,cookie,home,base,camera,send,root,a,libraryFiles}=await studio(t);
  const make=createMoveExporter({executable:process.env.GAMEBRAIN_TEST_BLENDER,encode:true,scratchRoot:join(root,'render'),libraryFiles});
  await make({library:store.library,projectId:film,id:camera.id,stamp:camera.stamp,check(){}});
  const outputs=store.library.moves.outputs(film,camera.id);
  const clip=outputs.find(o=>o.kind==='guide'),scene=outputs.find(o=>o.kind==='scene');
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:1280,height:850}});
  ui.setDefaultTimeout(5000);
  const [name,value]=cookie.split('=');
  await ui.context().addCookies([{name,value,url:origin}]);
  await ui.goto(origin+base+'/content/moves/'+camera.id);
  await ui.getByRole('link',{name:'Shot references'}).click();
  await ui.locator('[data-ref-editor]').waitFor();
  const strip=ui.locator('[data-ref-strip] button');
  assert.equal(await strip.count(),3);
  await ui.waitForFunction(()=>document.querySelector('[data-sample] video')?.videoWidth>0);
  await strip.nth(2).click();
  assert.ok(await ui.locator('[name=proxy]').isChecked());
  await ui.locator('[data-pick-file]').click();
  await ui.locator('[data-pick="'+a+'"]').click();
  await ui.locator('[name=cue]').fill('The glider is a brass pendant.');
  await ui.locator('[name=action]').fill('Trace the curve.');
  await ui.locator('.sr-save button').click();
  await ui.waitForURL(origin+home+'/*#review');
  const saved=refs.open(film,refs.list(film)[0].id);
  assert.deepEqual(saved.items.map(s=>s.version),[clip.id,scene.id,a]);
  assert.deepEqual(saved.issues,[]);
  assert.equal((await send(home+'/'+saved.id+'/review',agree(saved))).status,303);
  const archive=await zip(await send(home+'/'+saved.id+'/download'));
  for(const [path,source] of [['media/01-camera.mp4',clip],['media/02-scene.blend',scene]])
    assert.deepEqual(archive.get(path),await readFile(join(root,source.id)));
  assert.equal(JSON.parse(archive.get('camera.json')).samples.length,144);
  const second=store.library.moves.save(film,{id:randomUUID(),title:'Glide',parent:camera.id,spec:newMove('orbit')});
  const changed=refs.save(film,draft({move:second.id,rows:saved.rows}));
  assert.ok(changed.issues.some(s=>s.includes('camera version')));
  assert.throws(()=>refs.review(film,changed.id,agree(changed)),e=>e.status===409);
});

test('missing credit can be recorded for this use without rewriting the source or replacing a recorded restriction',t=>{
  const {store,refs,film,pin}=setup(t);
  const source=pin('Wall','image',film,red,{credit:'',rights:'Internal use only'});
  const first=refs.save(film,draft({rows:[slot('place',source)]}));
  assert.ok(first.issues.length);
  const proposed=draft({parent:first.id,rows:[slot('place',source,'Follow the wall.',{credit:'Workshop',rights:'Free'})]});
  assert.throws(()=>refs.save(film,proposed),/recorded/u);
  proposed.rows[0].rights='';
  const next=refs.save(film,proposed);
  assert.deepEqual(next.issues,[]);
  assert.equal(next.items[0].credit,'Workshop');
  assert.equal(next.items[0].rights,'Internal use only');
  assert.equal(store.library.details(next.items[0].file.asset).versions[0].credit,'');
  assert.equal(refs.open(film,first.id).issues.length,1);
});

test('a saved stand-in with no camera can be reopened and repaired before review',async t=>{
  const {home,send,a,refs,film}=await studio(t);
  const set=refs.save(film,draft({rows:[slot('prop',a,'Lamp with handle.',{proxy:true})]}));
  assert.ok(set.issues.some(s=>s.includes('no stand-in')));
  const response=await send(home+'/'+set.id);
  assert.equal(response.status,200);
  assert.match(await response.text(),/no stand-in/u);
});

import { referenceReview } from '../src/references/review.mjs';
import { maxRows,roles } from '../src/references/plan.mjs';
import { specialistMessageLimit } from '../src/specialist-conversations.mjs';
test('a full crew draft keeps every role and frame range for all 24 slots',()=>{
  for(const role of Object.keys(roles)){
    const items=Array.from({length:maxRows},(_,i)=>({index:i+1,role,tag:'@Video '+(i+1),
      file:{pinned:true},proxy:i===9,start:34000+i,end:35900+i}));
    for(const game of [true,false]){
      const {question}=referenceReview({items,version:100000,issues:[],frames:36000,fps:60},game);
      assert.ok(question.length<=specialistMessageLimit,'length '+question.length);
      for(const item of items){
        assert.ok(question.includes(item.start+'–'+item.end+'f'),'missing '+item.index+' of '+maxRows);
      }
    }
  }
});

function assetDraft(patch={}){
  return {request:randomUUID(),mode:'add',role:'outfit',prior:'',name:'Private jacket',state:'Dry',file:'',
    cue:'Three amber buttons.',...patch};
}
function fromRegister(row){
  return {role:row.role,version:row.file,entry:row.id,revision:row.revision,code:row.code,cue:row.cue};
}

test('the register separates variants from corrections and reuses an exact file on the original shot',t=>{
  const {store,refs,film,game,anchor,pin}=setup(t);
  const reg=store.assetRegister,a=pin('Dry'),b=pin('Rain'),other=pin('Unrelated','image',game);
  const planned=reg.save(film,assetDraft());
  const attach=assetDraft({mode:'update',prior:planned.id,file:a});
  const dry=reg.save(film,attach);
  const rain=reg.save(film,assetDraft({mode:'variant',prior:dry.id,file:b,state:'Wet'}));
  assert.deepEqual([planned.code,dry.code,dry.revision,rain.code],['WD01','WD01',2,'WD01-2']);
  assert.equal(reg.save(film,attach).id,dry.id);
  assert.throws(()=>reg.save(film,{...attach,file:b}),e=>e.status===409);
  assert.throws(()=>reg.save(film,assetDraft({state:' DRY '})),e=>e.status===409);
  assert.throws(()=>reg.save(film,assetDraft({state:'late',file:other})),e=>e.status===409);
  assert.throws(()=>reg.save(film,assetDraft({role:'voice',file:a})),/matching reference/);
  assert.throws(()=>reg.get(game,rain.id),e=>e.status===404);
  assert.throws(()=>reg.save(game,assetDraft({mode:'variant',prior:dry.id})),e=>e.status===404);
  const link=fromRegister(dry);
  const set=refs.save(film,draft({anchor,rows:[link]}));
  for(const change of [{entry:rain.id},{code:rain.code},{revision:1},{version:b},{role:'prop'},{version:''}]){
    assert.throws(()=>refs.save(film,draft({anchor,rows:[{...link,...change}]})),e=>e.status===409);
  }
  const corrected=reg.save(film,assetDraft({mode:'update',prior:dry.id,cue:'Different direction',file:b}));
  assert.throws(()=>reg.save(film,assetDraft({mode:'update',prior:dry.id,file:b})),e=>e.status===409);
  assert.deepEqual(reg.history(film,planned.id).map(v=>v.id),[corrected.id,dry.id,planned.id]);
  assert.equal(reg.list(film).length,2);
  assert.equal(reg.list(game).length,0);
  assert.match(set.script,/@Image 1 · WD01 v2 · Wardrobe — Three amber buttons/u);
  assert.doesNotMatch(set.script,/Private jacket|Dry|Unsent|Different direction/);
  assert.equal(refs.open(film,set.id).rows[0].version,a);
  assert.deepEqual(reg.uses(film).map(v=>[v.entry,v.shot,v.board_version]),[[dry.id,anchor.shot,2]]);
  assert.deepEqual(reg.uses(game),[]);
  store.library.unpin(film,a);
  assert.match(refs.open(film,set.id).issues.join(' '),/Pin the original/);
  assert.throws(()=>refs.save(film,draft({anchor,rows:[link]})),e=>e.status===409);
});

test('register mentions require complete codes and exact versions',()=>{
  const tags=assetCodes('CH01, wd03-2 v3, ＶＯ０５. PR110. ZZ02. PR01-3z. CMD01. LO04_V3. CH02 v0. WD03-2 v1.7.');
  assert.deepEqual(assetCodes('WD01 v-1, WD01 v 2, WD01 v.2, WD01 VERSION 2, WD01–2, WD01 v'),[]);
  assert.deepEqual(assetCodes('VO01 voice VO02'),[{code:'VO01',revision:0},{code:'VO02',revision:0}]);
  assert.deepEqual(tags,[{code:'CH01',revision:0},{code:'WD03-2',revision:3},{code:'VO05',revision:0},{code:'PR110',revision:0}]);
  assert.deepEqual(mentions([['Picture',tags],['Sound',assetCodes('wd03-2 v3 WD03-2 V3 WD03-2')]]).slice(1,2),
    [{code:'WD03-2',revision:3,ref:'WD03-2 v3',from:['Picture','Sound']}]);
});

test('on a phone a coded picture and sound cue can bring an earlier costume and a voice to the shot',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:42000},async t=>{
  const {store,film,refs,origin,cookie,anchor,home,a,b,send,other,pin}=await studio(t);
  const reg=store.assetRegister;
  const jacket=reg.save(film,assetDraft({name:'Watch coat',file:a}));
  const wet=reg.save(film,assetDraft({mode:'variant',prior:jacket.id,name:'Watch coat',state:'Wet',file:b,cue:'Darken the cuff.'}));
  const fixed=reg.save(film,assetDraft({mode:'update',prior:wet.id,name:'Watch coat',state:'Wet',file:b,cue:'Newer note.'}));
  const voice=reg.save(film,assetDraft({role:'voice',name:'Pilot',state:'After the storm',file:pin('Call','audio'),cue:'A breath before the call.'}));
  const lamp=reg.save(film,assetDraft({role:'prop',name:'Lamp',state:'Dented',file:pin('Dented')}));
  store.library.unpin(film,lamp.file);
  reg.save(film,assetDraft({role:'place',name:'Dock',state:'At sea'}));
  const id=randomUUID(),secret='Keep this private dialogue out.';
  store.storyboards.update(film,anchor.board,'add',id,{expected:'2',title:'Return',picture:'WD01-2 v1 at the door. PR01.',
    notes:secret+' VO01. Check WD01-2 v1.'});
  const query='?board='+anchor.board+'&version=3&shot='+id;
  const lookup='?entry='+fixed.id+'&revision=1';
  for(const [path,status] of [[other+lookup,404],[home+lookup+'0',404],[home+lookup+'.0',400],[home+lookup+'&revision=2',400]]){
    assert.equal((await send(path)).status,status);
  }
  assert.ok(!(await (await send(home+query)).text()).includes(secret));
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:810},hasTouch:true});
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:origin}]);
  const errors=[],posts=[],el=s=>page.locator(s);
  page.on('request',req=>{if(req.method()==='POST')posts.push(req.url())});
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(7200);
  await page.goto(origin+home+query);
  const hits=el('[data-reg-mentions]'),row=ref=>el('[data-code-hit="'+ref+'"]');
  await hits.locator('summary').tap();
  assert.equal(await hits.locator('[data-code-hit]').count(),3);
  const earlier=row('WD01-2 v1');
  assert.match(await earlier.innerText(),/Picture · Sound · Action/);
  assert.match(await row('PR01').innerText(),/Missing pin/);
  const response=page.waitForResponse(r=>r.url()===origin+home+lookup);
  await earlier.locator('button').tap();
  assert.equal((await response).status(),200);
  await earlier.getByText('Add WD01-2 v1').waitFor();
  assert.match(await earlier.innerText(),/Darken the cuff/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await earlier.locator('button').tap();
  assert.match(await earlier.innerText(),/In this shot · v1 · Current v2/);
  await row('VO01').locator('button').tap();
  assert.equal(await el('[name=cue]').inputValue(),voice.cue);
  await el('[name=action]').fill('Raise the glass. LO01. WD01-7. WD01-2 v4.');
  await el('[name=avoid]').evaluate(e=>{e.value='No CH87';e.dispatchEvent(new Event('input',{bubbles:true}))});
  assert.equal(await row('CH87').count(),0);
  assert.match(await row('LO01').innerText(),/Planned/);
  assert.match(await row('WD01-7').innerText(),/No matching code/);
  assert.match(await row('WD01-2 v4').innerText(),/missing/);
  assert.deepEqual(posts,[]);
  await el('.sr-save button').tap();
  await page.waitForURL(origin+home+'/*#review');
  const set=refs.open(film,refs.list(film,{board:anchor.board,version:3,shot:id})[0].id);
  assert.deepEqual(set.rows.map(r=>r.entry),[wet.id,voice.id]);
  assert.match(set.script,/@Image 1 · WD01-2 v1/);
  assert.match(set.script,/@Audio 1 · VO01 v1/);
  assert.doesNotMatch(set.script,/private dialogue|Newer note|After the storm|Watch coat/i);
  assert.deepEqual(errors,[]);
});

test('on a phone, find a code by a detail and put its exact pin in a shot without sharing private labels',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:42000},async t=>{
  const {store,film,refs,origin,cookie,anchor,base,home,a,send,game}=await studio(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const tab=await browser.newPage({viewport:{width:320,height:780},hasTouch:true});
  tab.setDefaultTimeout(8500);
  const [name,value]=cookie.split('=');
  await tab.context().addCookies([{name,value,url:origin}]);
  const errors=[];
  tab.on('pageerror',e=>errors.push(e.message));
  const el=s=>tab.locator(s),field=k=>el('[data-ar-edit] [name='+k+']');
  const root=base+'/content/register';
  await tab.goto(origin+root);
  await field('role').selectOption('outfit');
  await field('name').fill('Private <jacket>');
  await field('state').fill('Dry');
  await field('cue').fill('Keep the brass buttons.');
  await field('file').selectOption(a);
  await el('[data-ar-edit] button').tap();
  await el('.ar-focus').waitFor();
  const [one]=store.assetRegister.list(film);
  assert.equal(one.code,'WD01');
  await tab.getByText('Add variant',{exact:true}).tap();
  assert.equal(await field('file').inputValue(),'');
  await field('state').fill('Rain');
  await field('cue').fill('Wet sleeve.');
  await el('[data-ar-edit] button').tap();
  await el('.ar-focus h2').filter({hasText:'Rain'}).waitFor();
  await el('[data-ar-search]').fill('brass');
  assert.equal(await el('[data-ar-row]:visible').count(),1);
  assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await el('[data-ar-row]:visible').first().tap();
  await el('.ar-focus a[href*="#asset-"]').tap();
  await el('[data-reg-picker]').waitFor();
  assert.equal(await el('[data-reg-picker]').inputValue(),one.id);
  await tab.goto(origin+base+'/content/storyboards/'+anchor.board+'/2');
  await el('#shot-'+anchor.shot).getByRole('link',{name:'Shot references'}).tap();
  await el('[data-reg-picker]').selectOption(one.id);
  await el('[data-reg-add]').tap();
  assert.equal(await el('[name=cue]').inputValue(),one.cue);
  await el('[name=cue]').fill('Show two brass buttons.');
  await el('[data-reg-picker]').selectOption(one.id);
  assert.ok(await el('[data-reg-add]').isDisabled());
  assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await el('.sr-save button').tap();
  await tab.waitForURL(origin+home+'/*#review');
  const saved=refs.open(film,refs.list(film,anchor)[0].id);
  assert.equal(saved.rows[0].entry,one.id);
  assert.equal(store.assetRegister.get(film,one.id).cue,one.cue);
  assert.equal((await send(home+'/'+saved.id+'/review',agree(saved))).status,303);
  const archive=await zip(await send(home+'/'+saved.id+'/download'));
  const summary=archive.get('shot.json').toString()+archive.get('direction.txt').toString();
  assert.match(summary,/WD01 v1 · Wardrobe — Show two brass buttons/u);
  for(const note of [one.id,film,one.name,'private-original-','Unsent sound direction'])assert.ok(!summary.includes(note));
  await tab.locator('#review a[href*="/register/"]').tap();
  await tab.locator('.ar-focus').waitFor();
  assert.equal(tab.url(),origin+root+'/'+one.id+'#selected');
  assert.equal(await el('.ar-focus a[href*="/storyboards/"]').getAttribute('href'),base+'/content/storyboards/'+anchor.board+'/2#shot-'+anchor.shot);
  assert.equal((await send('/studio/projects/'+game+'/content/register/'+one.id)).status,404);
  assert.equal((await send(root,assetDraft(),'https://elsewhere.test')).status,403);
  store.library.unpin(film,a);
  await tab.goto(origin+root+'/'+one.id+'/update');
  assert.equal(await field('file').evaluate(el=>el.checkValidity()),false);
  await field('file').selectOption('plan');
  await el('[data-ar-edit] button').tap();
  await el('.ar-focus').waitFor();
  assert.equal(store.assetRegister.history(film,one.id)[0].file,null);
  assert.equal(refs.open(film,saved.id).rows[0].entry,one.id);
  assert.deepEqual(errors,[]);
});

import { DatabaseSync } from 'node:sqlite';
import { mkdir } from 'node:fs/promises';
import { backupStudio,restoreStudioBackup } from '../src/studio-recovery.mjs';
test('a Studio from schema 265 can register an existing pin and recover a versioned shot elsewhere',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-register-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const root=join(dir,'orig'),dbFile=join(root,'studio.sqlite'),backup=join(dir,'backup'),moved=join(dir,'moved');
  await mkdir(join(root,'library'),{recursive:true});
  let app=openStudio(dbFile);
  const id=randomUUID(),p=app.createProject({title:'Game',creator:'Author',description:'Intro',media:'game'});
  const {assetId}=app.library.save(null,{title:'Key',label:'Blue',credit:'Owner',rights:'Original'},
    {id,kind:'image',filename:'key.png',preview:'image/png',size:blue.length,sha256:sha(blue)});
  await writeFile(join(root,'library',id),blue);
  app.library.pin(p,assetId,id);
  const old=app.references.save(p,draft({rows:[slot('prop',id)]}));
  app.references.review(p,old.id,agree(old));app.close();
  const db=new DatabaseSync(dbFile);
  try{db.exec('DROP TABLE project_decision_shot; DROP INDEX reference_for_shot; DROP INDEX use_on_board; DROP TABLE shot_match_note; DROP INDEX slot_register; DROP TABLE asset_register; PRAGMA user_version=265;')}finally{db.close()}
  app=openStudio(dbFile);
  const record=app.assetRegister.save(p,assetDraft({role:'prop',name:'Key',file:id}));
  const take=app.references.save(p,draft({rows:[fromRegister(record)]}));
  app.references.review(p,take.id,agree(take));
  const board=app.storyboards.create(p,{requestId:randomUUID(),title:'Door',format:'landscape',intent:'Unlock.'});
  const one=randomUUID(),two=randomUUID(),note=randomUUID();
  app.storyboards.update(p,board,'add',one,{expected:'1',title:'Turn',picture:'Turn key.'});
  app.storyboards.update(p,board,'add',two,{expected:'2',title:'Open',picture:'Push door.'});
  const make=(shot,cue)=>app.references.save(p,draft({anchor:{board,version:3,shot},rows:[{...fromRegister(record),cue}]}));
  const earlier=make(one,'Show the key.').id,later=make(two,'Hide the key.').id;
  app.matches.save(p,board,3,{request:note,prior:'',picks:[earlier,later].join(','),earlier,later,
    asset:record.code,intent:'change',reason:'Returned to pocket.'});
  const source=app.projectDecisions.fromShot(p,'match.'+note),rule=instruction({shot:source.token,digest:source.digest,direction:'Always return the key.'});
  app.projectDecisions.record(p,rule);
  const linked=app.references.save(p,draft({keep:rule.direction,rules:[{field:'keep',id:rule.id}],rows:[fromRegister(record)]}));
  app.close();
  // The note and linked directing rule predate saved comparisons.
  const oldDb=new DatabaseSync(dbFile);
  try{oldDb.exec('DROP TABLE shot_match_view; PRAGMA user_version=277;')}finally{oldDb.close()}
  app=openStudio(dbFile);
  const file=randomUUID(),watch='1/2/410/220/blend/70/-/-';
  try{
    assert.equal(app.projectDecisions.fromShot(p,source.token).digest,source.digest);
    const clip=Buffer.from('test clip'),{assetId}=app.library.save(null,{title:'Door',label:'Turn',credit:'Owner',rights:'Original'},
      {id:file,filename:'turn.mp4',kind:'video',preview:'video/mp4',size:clip.length,sha256:sha(clip)});
    await writeFile(join(root,'library',file),clip);
    app.library.pin(p,assetId,file);
    for(const [i,shot] of [one,two].entries())
      app.storyboards.update(p,board,'save',shot,{expected:String(i+3),videoId:file,title:'Turn',picture:'Turn.',
        start:String(i),end:String(i+1)});
    app.matches.save(p,board,5,{request:randomUUID(),prior:'',picks:[earlier,later].join(','),earlier,later,
      asset:record.code,intent:'check',reason:'Inspect key.',watch});
  }finally{app.close()}
  await backupStudio(root,backup);await restoreStudioBackup(backup,moved);
  app=openStudio(join(moved,'studio.sqlite'));
  try{
    assert.equal(app.references.forExport(p,old.id).check,old.check);
    const restored=app.references.forExport(p,take.id);
    assert.equal(restored.check,take.check);
    const comparison=app.matches.open(p,board,3).changes[0];
    assert.equal(comparison.history[0].id,note);
    assert.equal(comparison.history[0].watch,null);
    assert.equal(app.matches.open(p,board,5).history[0].watch,watch);
    assert.equal(comparison.history[0].reason,'Returned to pocket.');
    assert.equal(app.projectDecisions.fromShot(p,source.token).current.id,rule.id);
    assert.equal(app.references.linked(p,app.references.open(p,linked.id))[0].direction,rule.direction);
    assert.equal(app.assetRegister.uses(p)[0].entry,record.id);
    assert.equal(app.assetRegister.list(p)[0].code,'PR01');
    await createLibraryFiles({storageDirectory:join(moved,'library')}).verify(restored.items[0].file);
  }finally{app.close()}
});

test('schema 114 takes an existing project pin through review, backup and a relocated recovery',async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'gb-ref-migration-'));
  const root=join(tmp,'root'),path=join(root,'studio.sqlite'),backup=join(tmp,'archive'),other=join(tmp,'other');
  t.after(()=>rm(tmp,{recursive:true,force:true,maxRetries:3}));
  await mkdir(join(root,'library'),{recursive:true});
  let app=openStudio(path);
  const id=randomUUID(),film=app.createProject({title:'Little light',creator:'Author',description:'An experiment',media:'film'});
  const {assetId}=app.library.save(null,{title:'Lamp',label:'1',credit:'Owner',rights:'Original'},
    {id,kind:'image',filename:'small.png',preview:'image/png',size:red.length,sha256:sha(red)});
  await writeFile(join(root,'library',id),red);
  app.library.pin(film,assetId,id);
  app.close();
  const db=new DatabaseSync(path);
  try{
    db.exec('DROP TABLE reference_discussion; DROP TABLE reference_review; DROP TABLE reference_slot; DROP TABLE shot_reference; PRAGMA user_version=114;');
  } finally {db.close()}
  app=openStudio(path);
  const saved=app.references.save(film,draft({rows:[slot('prop',id)]}));
  const cleared=app.references.review(film,saved.id,agree(saved));
  app.postBrief(film,{id:randomUUID(),brief:'Keep the light.'},undefined,undefined,{referenceSet:saved.id});
  app.close();
  await backupStudio(root,backup);
  await restoreStudioBackup(backup,other);
  app=openStudio(join(other,'studio.sqlite'));
  try{
    const opened=app.references.forExport(film,saved.id);
    assert.equal(opened.check,cleared.check);
    assert.equal(app.conversation(film).recent[0].reference_set,saved.id);
    const library=createLibraryFiles({storageDirectory:join(other,'library')});
    await library.verify(opened.items[0].file);
  } finally {app.close()}
});

function coatPair(ctx){
  const {store,refs,film,anchor,pin}=ctx;
  const {board}=anchor,insert=randomUUID(),last=randomUUID();
  const a=ctx.a||pin('Dry'),b=ctx.b||pin('Wet');
  const reg=store.assetRegister;
  const dry=reg.save(film,assetDraft({file:a,name:'Pilot jacket'}));
  const wet=reg.save(film,assetDraft({mode:'variant',prior:dry.id,name:dry.name,state:'Wet',file:b,cue:'Dark wet hem.'}));
  store.storyboards.update(film,board,'add',insert,{expected:'2',title:'Insert',picture:'A cloud passes.'});
  store.storyboards.update(film,board,'add',last,{expected:'3',title:'Reverse',picture:'The pilot turns.'});
  const first=refs.save(film,draft({anchor:{...anchor,version:4},rows:[fromRegister(dry)]}));
  const target={...anchor,shot:last,version:4};
  const second=refs.save(film,draft({title:'Reaction',action:'Hold the reaction.',anchor:target,
    rows:[slot('voice'),{...fromRegister(wet),start:12,end:23}]}));
  const fields={picks:[first.id,'',second.id].join(','),request:randomUUID(),asset:dry.code,prior:'',
    earlier:first.id,later:second.id,intent:'change',reason:'The storm begins over the cutaway.'};
  return {dry,wet,first,second,target,fields,last};
}

test('match repeated assets across a cutaway, record specific decisions and restore only one reference into a draft',t=>{
  const ctx=setup(t),{store,film,game,anchor,refs}=ctx;
  const {dry,wet,first,second,target,fields}=coatPair(ctx);
  const desk=store.matches,{board}=anchor;
  const inspect=picks=>desk.open(film,board,4,picks);
  const save=body=>desk.save(film,board,4,body);
  assert.throws(()=>desk.open(game,board,4),e=>e.status===404);
  const {shots,changes,picks}=inspect();
  assert.deepEqual(picks,fields.picks.split(','));
  assert.ok(shots[2].checks.some(text=>text.includes('Choose a file')));
  assert.equal(changes.length,1);
  assert.equal(changes[0].reason,'Variant changed');
  assert.equal(changes[0].from.number,1);
  assert.equal(changes[0].to.number,3);
  assert.equal(save(fields),fields.request);
  assert.equal(save(fields),fields.request);
  assert.throws(()=>save({...fields,reason:'Changed'}),e=>e.status===409);
  assert.throws(()=>save({...fields,request:randomUUID()}),e=>e.status===409);
  assert.throws(()=>save({...fields,earlier:second.id}),e=>e.status===409);
  assert.throws(()=>inspect([second.id,'',first.id]),e=>e.status===409);
  const changed={...fields,request:randomUUID(),intent:'fix',reason:'No rain until the dock.',prior:fields.request};
  save(changed);
  assert.deepEqual(inspect().changes[0].history.map(h=>h.intent),['fix','change']);
  const copy=desk.repair(film,target,second,first.id,dry.code);
  assert.equal(copy.action,'Hold the reaction.');
  assert.deepEqual(copy.rows[1],{...first.rows[0],start:12,end:23});
  assert.deepEqual(copy.rows[0],second.rows[0]);
  assert.equal(copy.restored.old,wet.cue);
  const update=store.assetRegister.save(film,assetDraft({name:dry.name,file:dry.file,mode:'update',prior:dry.id,cue:'Gold cuff.'}));
  const alt=refs.save(film,draft({anchor:target,rows:[fromRegister(update)]}));
  assert.equal(inspect().picks[2],'');
  assert.equal(inspect([first.id,'',alt.id]).changes[0].reason,'Register version changed');
  const different=refs.save(film,draft({anchor:target,rows:[{...fromRegister(dry),cue:'Hide torn cuff.'}]}));
  const current=inspect([first.id,'',different.id]).changes[0];
  assert.equal(current.reason,'Direction changed');
  assert.equal(current.history.length,0);
  assert.equal(inspect(picks).changes[0].history.length,2);
  const duplicate=refs.save(film,draft({anchor:target,rows:[fromRegister(wet),slot('place',dry.file)]}));
  assert.equal(inspect([first.id,'',duplicate.id]).changes[0].repair,false);
  assert.throws(()=>desk.repair(film,target,duplicate,first.id,dry.code),e=>e.status===409);
  assert.throws(()=>desk.repair(film,first.anchor,first,second.id,dry.code),e=>e.status===409);
  store.library.unpin(film,dry.file);
  assert.throws(()=>desk.repair(film,target,second,first.id,dry.code),e=>e.status===409);
  const after=inspect(picks);
  assert.equal(after.changes[0].repair,false);
  assert.ok(after.shots[0].checks.some(text=>text.includes('Pin the original')));
  assert.equal(after.changes[0].history[0].reason,changed.reason);
});

test('the match desk defaults only to a recorded selection while its trim stays in use',async t=>{
  const ctx=setup(t),{store,film,pin,anchor}=ctx;
  const {first}=coatPair(ctx);
  const {board,shot}=anchor;
  const fields={file:pin('Print','video'),request:randomUUID(),reference:first.id,delta:'Shorter',stage:'test',start:'0',end:'1'};
  const noop=()=>{},log=store.takes;
  const one=await log.log(film,first.anchor,fields,noop,noop);
  const r=log.review(film,one.id,{decision:'keep',note:'',mark:'',expected:'0',request:randomUUID()});
  await log.place(film,one.id,{request:randomUUID(),review:r.review_id,expected:'4'},noop,noop);
  const read=v=>store.matches.open(film,board,v).shots.find(s=>s.shot.id===shot);
  assert.equal(read(4).take,null);
  assert.equal(read(5).set.id,first.id);
  assert.equal(read(5).take.slate,one.slate);
  log.review(film,one.id,{decision:'hold',note:'Wait',mark:'',expected:'1',request:randomUUID()});
  assert.ok(read(5).checks.some(text=>text.includes('newer decision')));
  store.storyboards.update(film,board,'down',shot,{expected:'5'});
  assert.equal(read(6).take.slate,one.slate);
  const edit={title:'Beacon',picture:'A new light.',videoId:fields.file,start:'0',end:'1'};
  store.storyboards.update(film,board,'save',shot,{...edit,end:'1.1',expected:'6'});
  store.storyboards.update(film,board,'save',shot,{...edit,expected:'7'});
  assert.equal(read(8).take,null);
  assert.equal(read(8).set,null);
  assert.equal(read(6).take.slate,one.slate);
  store.library.unpin(film,fields.file);
  assert.ok(read(6).checks.some(text=>text.includes('footage is no longer pinned')));
});

import {studioWorkReview} from '../src/creative-review.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';
import {realpath} from 'node:fs/promises';
import {reviewPart} from '../src/review-questions.mjs';
import {continuityExercise} from '../src/register/continuity-exercise.mjs';
import {crafts} from '../src/screenplay/breakdown-exercise.mjs';

test('the continuity crew follows the asset and the medium, even before footage is pinned',t=>{
  const ctx=setup(t,'game'),{store,film:p,anchor,game:other}=ctx;
  const {fields}=coatPair(ctx),{board}=anchor;
  const id=store.matches.save(p,board,4,fields),subject='continuity.'+id;
  const draft=studioWorkReview(store,p,subject);
  assert.deepEqual(draft.crew,['continuity-editor','fashion-and-costume-designer','film-director','editor','playability-specialist']);
  assert.deepEqual(Object.keys(draft.parts.continuity.cues),['Plans']);
  assert.throws(()=>studioWorkReview(store,other,subject),e=>e.status===404);
  assert.equal(reviewPart(draft,draft.question+' change','editor'),undefined);
  assert.equal(reviewPart(draft,draft.question,'producer'),undefined);
  for(const [code,[specialist]] of Object.entries(crafts)){
    const plan={code,cues:{Plans:'Compare references.'}};
    const exercise=continuityExercise(specialist,plan);
    assert.equal(exercise.read('{"side":"Edges","test":"one"}'),undefined);
    assert.ok(exercise.read('{"side":"Plans","test":"two"}').includes(crafts[code][2]));
  }
});

async function askAboutCut(t,ctx,runner,board,record,page){
  const {store,root,base,origin,send,film:p,game:other}=ctx;
  const subject='continuity.'+record.id;
  const packets=[],live=process.env.GAMEBRAIN_TEST_CONTINUITY_OPENBOT;
  const model=live?createOllamaBackend({model:live}):{
    provider:'ollama',model:'fixture',async installedDigest(){return 'a'.repeat(64)},
    async complete({format}){
      assert.deepEqual(format.required,['side','test']);
      const answer={side:['Inside','Edges','Marked','Inside'][packets.length-1],test:format.properties.test.enum[0]};
      return {complete:true,message:{role:'assistant',content:JSON.stringify(answer)}};
    }
  };
  const watched={...model,async complete(args){
    packets.push(args.messages[1].content);
    return model.complete(args);
  }};
  const scratchRoot=await mkdtemp(join(tmpdir(),'gb-continuity-'));
  const backend=live?createOpenBotTextBackend({backend:watched,scratchRoot,executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE}):watched;
  Object.assign(runner,createProductionRunner({openBot:{async listAgents(){return []}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})}));
  const {missions}=store;
  const worker=createMissionWorker({missions,runner,interval:0});
  t.after(async()=>{await worker.stop();await runner.stop();await rm(scratchRoot,{recursive:true,force:true,maxRetries:3})});
  const scopeId=missions.saveScope(p,{workspace:await realpath(root),mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  const review=studioWorkReview(store,p,subject);
  const el=s=>page.locator(s);
  assert.equal(review.version,1);
  assert.equal(review.crew.length,4);
  assert.match(review.question,/A \+0.749 s and B \+0.200 s/u);
  assert.ok(review.link.endsWith('#decision-'+record.id));
  await el('[data-crew="'+record.id+'"] a[href*="studioWork="]').tap();
  await page.waitForURL(origin+base+'/canvas?studioWork='+subject);
  await el('[data-reference-crew]').tap();
  assert.equal(await el('#lc-text').inputValue(),review.question);
  assert.deepEqual(await el('[data-member]:checked').evaluateAll(nodes=>nodes.map(n=>n.dataset.member).sort()),review.crew.toSorted());
  assert.equal(store.missions.list(p,5).length,0);
  const fields={id:randomUUID(),scopeId,studioWork:subject,brief:review.question,askTeam:'yes',
    ...Object.fromEntries(review.crew.map(role=>['role-'+role,'yes']))};
  const result=await send(base+'/canvas',fields);
  assert.equal(result.status,303,result.status!==303?(await result.text()).slice(-350):'');
  const mission=result.headers.get('location').split('/').at(-1);
  const details=missions.details(p,mission);
  assert.equal(details.state,'draft');
  assert.equal(packets.length,0);
  missions.authorize(p,mission,'mission',details.reviewKey);
  for(let i=0;i<10&&await worker.tick();i++)await runner.stop();
  const {tasks}=missions.details(p,mission);
  assert.deepEqual(tasks.map(r=>r.run_state),Array(4).fill('completed'),tasks.map(r=>r.last_error).join(' '));
  assert.ok(packets.length>=4&&packets.length<=8);
  for(const msg of packets){
    assert.match(msg,/Shot 1 to shot 3/u);
    assert.doesNotMatch(msg,/Check the sleeve|Signal|Lightning|Reverse|Secret costume|Pilot jacket|WD01|private-original-|Out of the fog|The change is planned/iu);
    assert.ok(![board,p,record.id,record.earlier].some(id=>msg.includes(id)));
    assert.equal(Object.values(review.parts.asks).filter(q=>msg.includes(q)).length,1);
  }
  const route=base+'/content/matches/'+board+'/7?crew='+record.id;
  for(const wrong of [route.replace('/7?','/6?'),route.replace(p,other),route.replace(board,randomUUID())])
    assert.equal((await send(wrong)).status,404);
  const response=await send(route);
  assert.match(response.headers.get('cache-control'),/no-store/u);
  const {rows}=await response.json();
  assert.equal(rows.length,4);
  assert.equal(new Set(rows.map(r=>r.check)).size,4);
  for(const r of rows)assert.ok(['1/3/749/200/wipe/31/50/50','1/3/749/0/pair/50/-/-','1/3/499/250/pair/50/-/-'].includes(r.watch));
  await page.keyboard.press('Escape');
  await el('a[href$="#decision-'+record.id+'"]').first().tap();
  await page.waitForURL(origin+base+review.link);
  return rows;
}

test('a view belongs to one pair and trim, rejects changed retries and survives an unpin',t=>{
  const ctx=setup(t),{film,game,anchor,store,pin}=ctx;
  const {last,fields}=coatPair(ctx),{board}=anchor,file=pin('Timing','video');
  const watch='1/3/749/200/wipe/31/50/50';
  for(const [i,id] of [anchor.shot,last].entries())
    store.storyboards.update(film,board,'save',id,{expected:String(i+4),videoId:file,title:'Watch',picture:'Check.',
      start:String(.125+i),end:String(.875+i)});
  const save=(token,patch={})=>store.matches.save(film,board,6,{...fields,watch:token,...patch});
  assert.throws(()=>store.matches.save(game,board,6,{...fields,watch}),e=>e.status===404);
  assert.throws(()=>store.matches.save(film,board,4,{...fields,watch}),/two trims/u);
  for(const part of ['0/3/0/0','1/3/750/1','1/3/1/750','3/1/0/0','1/2/0/0','1/3/00/03','1/3/1/-1'])
    assert.throws(()=>save(part+'/pair/50/-/-'),/two trims/u);
  for(const lens of ['pair/50/0/0','wipe/101/-/-','wipe/0/100/-','difference/0/1/101','foo/50/-/-','blend/50/-/-/x'])
    assert.throws(()=>save('1/3/0/0/'+lens),/two trims/u);
  assert.equal(save(watch),fields.request);
  assert.throws(()=>save('1/3/748/200/wipe/31/50/50'),e=>e.status===409);
  assert.throws(()=>save(''),e=>e.status===409);
  const digest=()=>store.projectDecisions.fromShot(film,'match.'+fields.request).digest;
  const first=digest();
  store.library.unpin(film,file);
  assert.equal(save(watch),fields.request);
  const later={prior:fields.request,request:randomUUID(),reason:'Check another angle.'};
  assert.throws(()=>save(watch,later),/pin both/u);
  assert.equal(save('',later),later.request);
  assert.equal(digest(),first);
  assert.deepEqual(store.matches.open(film,board,6).history.map(n=>n.watch),[null,watch]);
});

test('screening compares only the selected take plans across an insert and can play that pair privately',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM||!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:33000},async t=>{
  const ctx=await studio(t),{origin,cookie,base,store,root,pin,film,anchor}=ctx;
  const {first,second,dry}=coatPair(ctx),{board}=anchor;
  const {execFile}=await import('node:child_process');
  const path=join(root,'turn.mp4');
  await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-v','error','-f','lavfi','-i',
    'testsrc2=size=352x198:rate=24:duration=3','-c:v','libx264','-threads','1',path],{windowsHide:true});
  const bytes=await readFile(path),file=pin('Turn','video',film,bytes),insertFile=pin('Cloud','video',film,bytes);
  for(const key of [file,insertFile])await writeFile(join(root,key),bytes);
  const noop=()=>{},log=store.takes;
  const insert=store.storyboards.get(film,board).shots[1].id;
  for(const [i,set] of [first,null,second].entries()){
    const take=await log.log(film,set?.anchor||{board,shot:insert,version:4},{
      request:randomUUID(),file:set?file:insertFile,reference:set?.id||'',delta:'Show the turn.',
      stage:i===2?'test':'finish',start:String(i),end:String(i+.75)
    },noop,noop);
    const r=log.review(film,take.id,{request:randomUUID(),decision:'keep',expected:'0',note:'',mark:''});
    if(i===0)await log.place(film,take.id,{request:randomUUID(),review:r.review_id,expected:'4'},noop,noop);
  }
  // Neither a plan added after the reference-free take nor a replacement
  // direction for the keeper should displace its actual reference record.
  for(const shot of [insert,second.anchor.shot]){
    store.references.save(film,draft({anchor:{board,shot,version:5},rows:[fromRegister(dry)]}));
  }
  const url=base+'/content/matches/'+board+'/5';
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:760},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(7000);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:origin}]);
  const errors=[],wrote=[],seen=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{
    if(r.url().endsWith('/preview'))seen.push(r.url());
    if(r.method()!=='GET'||!r.url().startsWith(origin))wrote.push(r.url());
  });
  const el=s=>page.locator(s);
  await page.goto(origin+url+'?keepers=1');
  await el('[data-full]').tap();
  assert.match(await el('[data-report]').innerText(),/No registered look for shot 2/);
  assert.equal(await el('[data-findings] details').count(),0);
  await el('[data-kind=test] input').check();
  const check=el('[data-findings] details');
  assert.match(await check.innerText(),/Shots 1 → 3 · Variant changed/);
  await check.locator('summary').tap();
  assert.match(await check.innerText(),/Pilot jacket · Dry[\s\S]+Pilot jacket · Wet/);
  const compare=await check.locator('a').getAttribute('href');
  assert.equal(compare,origin+url+'?set='+first.id+'&set=&set='+second.id+'#match-3-'+dry.code);
  assert.ok((await el('[data-slot="1"] details a').first().getAttribute('href')).endsWith('/'+first.id+'#review'));
  assert.deepEqual(seen,[]);
  await check.locator('button').tap();
  await page.waitForFunction(()=>document.querySelector('.kr-now').textContent.includes('Shot 3'));
  assert.ok(seen.length&&seen.every(u=>u.endsWith('/'+file+'/preview')));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await el('[data-clear]').tap();
  assert.equal(await el('[data-findings] details').count(),0);
  assert.equal(store.storyboards.get(film,board).version,5);
  assert.deepEqual(wrote,[]);
  assert.deepEqual(errors,[]);
});

test('compare actual trims across an insert, return private timings and keep a separate decision',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM||!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:process.env.GAMEBRAIN_TEST_CONTINUITY_OPENBOT?240000:45000},async t=>{
  const runner={},ctx=await studio(t,runner),{origin,cookie,base,store,root,pin,film,anchor,send}=ctx;
  const {last,first,second}=coatPair(ctx),{board}=anchor;
  const {execFile}=await import('node:child_process');
  const path=join(root,'gesture.mp4');
  await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-v','error','-f','lavfi','-i',
    'testsrc2=size=352x198:rate=24:duration=3','-c:v','libx264','-threads','1',path],{windowsHide:true});
  const bytes=await readFile(path),file=pin('Secret costume','video',film,bytes);
  await writeFile(join(root,file),bytes);
  const insert=store.storyboards.get(film,board).shots[1].id;
  const previous=pin('Unrelated cutaway','video',film,bytes);
  await writeFile(join(root,previous),bytes);
  for(const [i,id] of [anchor.shot,insert,last].entries())
    store.storyboards.update(film,board,'save',id,{expected:String(i+4),videoId:i===1?previous:file,
      title:['Signal','Lightning','Reverse'][i],picture:'Watch.',start:String(.125+i),end:String(.875+i)});
  const url=base+'/content/matches/'+board+'/7?set='+first.id+'&set=&set='+second.id;
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:760},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(7200);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:origin}]);
  const errors=[],net=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,150))});
  page.on('request',r=>{if(r.url().includes('/versions/'+file+'/')||r.url().includes('/versions/'+previous+'/')||!r.url().startsWith(origin))net.push(r.url())});
  const el=s=>page.locator(s),viewer=el('[data-footage]');
  await page.goto(origin+url);
  assert.equal(await viewer.locator('video').count(),0);
  assert.deepEqual(net,[]);
  const reason=el('[data-mc-form] textarea');
  await reason.fill('Check the sleeve.');
  await el('.mc-change [data-check-footage]').tap();
  const loaded=()=>el('[data-footage][data-loaded]').waitFor();
  const times=()=>viewer.locator('video').evaluateAll(list=>list.map(n=>Math.round(n.currentTime*1000)));
  const fits=async()=>assert.ok(await viewer.evaluate(v=>v.scrollWidth<=v.clientWidth+1));
  await loaded();
  assert.deepEqual(await times(),[874,2125]);
  assert.ok(net.length&&net.every(u=>u.includes(file)));
  await fits();
  await el('[data-look=wipe]').tap();
  await el('[data-magnify]').tap();
  await viewer.locator('[data-time]').last().fill('200');
  await loaded();
  assert.deepEqual(await times(),[874,2325]);
  await fits();
  await viewer.locator('[data-mix]').fill('31');
  await el('[data-stamp]').tap();
  assert.equal(await reason.inputValue(),'Check the sleeve.');
  assert.equal(await el('[name=watch]').inputValue(),'1/3/749/200/wipe/31/50/50');
  await el('[data-review-draft]').tap();
  await loaded();
  assert.deepEqual(await times(),[874,2325]);
  await el('[data-close]').tap();
  await el('[data-copy-times]').tap();
  assert.equal(await reason.inputValue(),'Check the sleeve.\nShot 1 +0.749 s → Shot 3 +0.200 s.');
  assert.equal(await reason.evaluate(n=>n===document.activeElement),true);
  assert.equal(store.matches.open(film,board,7).history.length,0);
  const saving=Promise.withResolvers();
  await page.route(origin+url.split('?')[0],async route=>{
    await saving.promise;
    await route.continue();
  },{times:1});
  try{
    await el('[data-mc-form] button[type=submit]').tap();
    assert.ok(await el('.mc-change [data-check-footage]').isDisabled());
  }finally{saving.resolve()}
  await el('.mc-note').first().waitFor();
  assert.match(await el('.mc-note').first().textContent(),/Shot 3 \+0\.200 s/u);
  assert.equal(store.storyboards.get(film,board).version,7);
  await el('[data-recall]').tap();
  await loaded();
  assert.deepEqual(await times(),[874,2325]);
  assert.equal(await el('[data-look=wipe]').getAttribute('aria-pressed'),'true');
  assert.equal(await el('[data-magnify]').getAttribute('aria-pressed'),'true');
  assert.equal(await el('[data-mix]').inputValue(),'31');
  await el('[data-close]').tap();
  await el('[data-mc-form] summary').tap();
  await el('[data-detach]').tap();
  assert.equal(await el('[name=watch]').inputValue(),'');
  await reason.fill('The change is planned.');
  await el('[data-mc-form] button[type=submit]').tap();
  await el('.mc-note').first().filter({hasText:'planned'}).waitFor();
  assert.deepEqual(store.matches.open(film,board,7).history.map(s=>s.watch),[null,'1/3/749/200/wipe/31/50/50']);
  await el('.mc-change details:not([data-mc-form]) summary').tap();
  await el('[data-recall]').tap();
  await loaded();
  assert.deepEqual(await times(),[874,2325]);
  await el('[data-close]').tap();
  await el('.mc-change [data-check-footage]').tap();
  await loaded();
  await viewer.locator('select').last().selectOption('2');
  await loaded();
  assert.deepEqual(await times(),[874,1125]);
  await viewer.locator('select').first().selectOption('2');
  await loaded();
  assert.deepEqual(await times(),[1125,874]);
  assert.ok(await el('[data-stamp]').isHidden());
  await page.keyboard.press('Escape');
  await viewer.waitFor({state:'hidden'});
  await el('#shoot [data-check-footage]').tap();
  await loaded();
  await el('[data-boundary]').tap();
  await loaded();
  await el('[data-close]').tap();
  await page.waitForFunction(()=>!document.querySelector('[data-footage] video'));
  const [now,old]=store.matches.open(film,board,7).history;
  const rows=await askAboutCut(t,ctx,runner,board,old,page);
  const section=el('[data-crew="'+old.id+'"]');
  assert.equal(store.matches.replies(film,now.id,board,7,false).length,0);
  await el('[data-mc-form] summary').tap();
  await reason.fill('Unfinished.');
  await section.locator('[data-responses]').tap();
  await section.locator('[data-refresh]').tap();
  await section.locator('article').first().waitFor();
  assert.equal(await section.locator('article').count(),4);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await section.locator('[data-recall]').count(),new Set(rows.map(r=>r.watch)).size);
  await section.locator('[data-recall]').first().tap();
  await loaded();
  assert.equal(await el('[data-crew-cue] span').textContent(),rows[0].check);
  const other=rows.slice(1).find(r=>r.watch===rows[0].watch);
  if(other){
    await el('[data-next-cue]').tap();
    assert.equal(await el('[data-crew-cue] span').textContent(),other.check);
  }
  const [,,t1,t2]=rows[0].watch.split('/');
  assert.deepEqual(await times(),[125+Number(t1),2125+Number(t2)]);
  await el('[data-close]').tap();
  assert.equal(await reason.inputValue(),'Unfinished.');
  assert.equal(store.storyboards.get(film,board).version,7);
  assert.ok(net.every(u=>u.startsWith(origin+'/')));
  assert.deepEqual(errors,[]);
  store.library.unpin(film,file);
  assert.ok(store.matches.replies(film,old.id,board,7,false).every(r=>!r.watch));
  const stale=await (await send(url)).text();
  assert.doesNotMatch(stale,/data-check-footage|data-footage|data-recall|Secret costume/u);
});

test('on a phone, flag a changed jacket and open an editable replacement with its own timing',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
    const ctx=await studio(t),{origin,cookie,base,send,store,refs,film,game}=ctx;
    const {first,dry,second,wet,target,fields}=coatPair(ctx);
    const path=base+'/content/matches/'+target.board+'/4';
    assert.equal((await send(path.replace(film,game))).status,404);
    assert.equal((await send(path,fields,'https://elsewhere.test')).status,403);
    assert.equal((await send(path+'?set='+second.id)).status,400);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:320,height:780},hasTouch:true});
    page.setDefaultTimeout(8500);
    const [name,value]=cookie.split('=');
    await page.context().addCookies([{name,value,url:origin}]);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const el=s=>page.locator(s);
    await page.goto(origin+base+'/content/storyboards/'+target.board+'/4');
    await page.getByRole('link',{name:'Match shots',exact:true}).tap();
    await el('.mc-change').waitFor();
    assert.equal(page.url(),origin+path);
    assert.equal(await el('.mc-asset img').count(),2);
    assert.equal(await el('#shoot .mc-flags a').getAttribute('href'),'#match-3-'+dry.code);
    assert.match(await el('#shoot .mc-flags').innerText(),/Check/u);
    await el('#sources select').first().selectOption('');
    assert.ok(await el('[data-stale]').isVisible());
    assert.ok(!await el('#shoot .mc-flags').isVisible());
    assert.ok(await el('#shoot li').first().isVisible());
    await el('#sources select').first().selectOption(first.id);
    assert.ok(!await el('[data-stale]').isVisible());
    await el('[name=intent]').selectOption('fix');
    await el('[name=reason]').fill('Only wet in the harbor.');
    await el('[data-mc-form] button').tap();
    await el('.mc-note').first().waitFor();
    assert.equal((await el('.mc-change [data-result]').innerText()),'Needs repair');
    assert.match(await el('#shoot .mc-flags').innerText(),/Repair/u);
    assert.equal(await el('[data-mc-history] a').count(),1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.goto(origin+base);
    await el('.pj-action a[href*="/content/matches/"]').waitFor();
    assert.match(await el('.pj-action').innerText(),/Continuity Editor/u);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.getByRole('link',{name:'Resume work'}).tap();
    await el('.mc-note').first().waitFor();
    assert.equal(await el('[name=reason]').inputValue(),'Only wet in the harbor.');
    await el('[data-repair]').tap();
    await el('[data-match-copy]').waitFor();
    await el('[data-ref-editor]').waitFor();
    assert.equal(await el('[name=cue]').inputValue(),dry.cue);
    assert.equal(await el('[name=action]').inputValue(),'Hold the reaction.');
    assert.equal(refs.list(film,target).length,1);
    await el('.sr-save button').tap();
    await page.waitForURL(origin+base+'/content/references/*#review');
    const revised=refs.open(film,refs.list(film,target)[0].id);
    assert.equal(revised.rows[1].entry,dry.id);
    assert.equal(revised.rows[1].start,12);
    assert.equal(revised.clearance,null);
    assert.equal(refs.open(film,second.id).rows[1].entry,wet.id);
    assert.equal(store.storyboards.get(film,target.board).version,4);
    await page.getByRole('link',{name:'Match shots',exact:true}).tap();
    await el('.mc-track').waitFor();
    assert.equal(await el('#sources select').last().inputValue(),revised.id);
    assert.equal(await el('.mc-change').count(),0);
    assert.equal((await send(path.slice(0,-1)+'3?use='+revised.id)).status,409);
    await el('[data-mc-history] summary').tap();
    await el('[data-mc-history] a').tap();
    await el('.mc-note').first().waitFor();
    assert.match(await el('.mc-note').first().innerText(),/Only wet/u);
    assert.deepEqual(errors,[]);
});

const instruction=more=>({id:randomUUID(),title:'Weather line',outcome:'accepted',
  direction:'Keep the jacket dry until the pier.',rationale:'Save the weather reveal.',...more});

test('only creator decisions travel from a match note to the crew and only selected words reach a shot package',async t=>{
  const ctx=await studio(t),{store,film,game,refs,base,home,send}=ctx;
  const {fields,first,dry,target}=coatPair(ctx);
  const decide=store.projectDecisions;
  const token='match.'+store.matches.save(film,target.board,4,fields);
  const read=()=>decide.fromShot(film,token);
  const original=read();
  assert.ok(original.path.includes('set='+first.id));
  assert.ok(original.path.endsWith('decision-'+fields.request));
  assert.equal(original.note,fields.reason);
  assert.throws(()=>decide.fromShot(game,token),{status:404});
  const where=base+'/decisions?shot='+token;
  const rule=instruction({digest:original.digest});
  const body={...rule,shot:token};
  assert.equal((await send(where,rule,'https://other.test')).status,403);
  assert.equal((await send(where+'&review='+first.id)).status,400);
  assert.equal((await send(where,{...rule,reply:first.id})).status,400);
  assert.equal((await send(base+'/decisions',body)).status,400);
  assert.equal((await send(where,{...rule,digest:'1'.repeat(64)})).status,409);
  assert.equal((await send(where,rule)).headers.get('location'),base+'/decisions#decision-'+rule.id);
  assert.equal(decide.record(film,body),rule.id);
  assert.throws(()=>decide.record(film,{...body,id:randomUUID()}),{status:409});
  assert.throws(()=>decide.record(film,rule),{status:400});
  const context=JSON.stringify(decide.context(film));
  assert.ok(context.includes(rule.direction));
  for(const secret of [token,first.id,fields.reason,original.digest])assert.ok(!context.includes(secret));
  const newNote=store.matches.save(film,target.board,4,{...fields,prior:fields.request,
    request:randomUUID(),intent:'fix',reason:'The dock comes later.'});
  assert.equal(read().newer,'match.'+newNote);
  assert.equal(read().others[0].note,'The dock comes later.');
  assert.equal(read().digest,original.digest);
  assert.equal(read().current.id,rule.id);
  const use=draft({anchor:target,keep:rule.direction,rules:[{field:'keep',id:rule.id}],rows:[fromRegister(dry)]});
  assert.throws(()=>refs.save(film,{...use,keep:'Changed'}),{status:409});
  assert.throws(()=>refs.save(film,{...use,rules:[...use.rules,...use.rules]}),{status:400});
  assert.throws(()=>refs.save(film,{...use,rules:[{field:'title',id:rule.id}]}),{status:400});
  assert.throws(()=>refs.save(game,{...use,anchor:null,rows:[]}),{status:409});
  const copy=refs.save(film,use);
  assert.equal(refs.linked(film,copy)[0].current,1);
  refs.review(film,copy.id,agree(copy));
  const archive=await zip(await send(home+'/'+copy.id+'/download'));
  const text=[...archive.values()].map(b=>b.toString()).join('\n');
  assert.ok(text.includes(rule.direction));
  for(const secret of [rule.title,rule.rationale,rule.id,token,fields.reason])assert.ok(!text.includes(secret));
  const retired=instruction({supersedes:rule.id,outcome:'rejected'});
  decide.record(film,retired);
  assert.equal(read().current.id,retired.id);
  assert.equal(decide.history(film,1).decisions[0].origin.shot,token);
  assert.equal(refs.rules(film,'Weather').length,0);
  assert.equal(refs.linked(film,copy)[0].current,0);
  assert.equal(refs.save(film,use).id,copy.id);
  assert.equal(refs.forExport(film,copy.id).check,copy.check);
  assert.throws(()=>refs.save(film,{...use,id:randomUUID(),parent:copy.id}),{status:409});
});

test('a phone turns one private correction into a directing rule and edits a later shot without changing its source',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
    const ctx=await studio(t),{origin,cookie,base,home,store,refs,film}=ctx;
    const {fields,second,target}=coatPair(ctx);
    const note=store.matches.save(film,target.board,4,fields);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:320,height:780},hasTouch:true});
    page.setDefaultTimeout(6500);
    const [name,value]=cookie.split('=');
    await page.context().addCookies([{name,value,url:origin}]);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const el=s=>page.locator(s),input=name=>el('[name="'+name+'"]');
    const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.goto(origin+base+'/content/matches/'+target.board+'/4');
    await el('a[href$="shot=match.'+note+'"]').tap();
    await el('[data-shot-rule]').waitFor();
    await fits();
    assert.equal(await input('outcome').inputValue(),'');
    assert.equal(await input('direction').inputValue(),'');
    await el('[data-add-passage]').tap();
    assert.equal(await input('direction').inputValue(),fields.reason);
    const rule=instruction();
    for(const k of ['direction','title','rationale'])await input(k).fill(rule[k]);
    await input('outcome').selectOption('accepted');
    rule.id=await input('id').inputValue();
    await el('[data-shot-rule] .action').tap();
    await el('#decision-'+rule.id).waitFor();
    await el('#decision-'+rule.id+' a[href*="?shot="]').tap();
    await el('[data-shot-rule]').waitFor();
    assert.match(await el('[data-shot-rule]').innerText(),/Open or revise/u);
    await page.goto(origin+home+'/'+second.id);
    await el('[data-edit-set]').tap();
    await el('[data-sr-rules] summary').tap();
    await el('[data-rule-pick]').waitFor();
    await el('[data-rule-term]').fill('jacket');
    await el('[data-rule-term]').press('Enter');
    await el('[data-rule-add]').waitFor();
    assert.equal(await el('[data-rule-preview]').innerText(),rule.direction);
    await fits();
    await el('[data-rule-add]').tap();
    const keep=second.keep+'\n'+rule.direction;
    assert.equal(await input('keep').inputValue(),keep);
    await el('[data-rule-add]').tap();
    assert.match(await el('[data-rule-hint]').innerText(),/already linked/u);
    await el('.sr-save button').tap();
    await page.waitForURL(url=>url.pathname!==home+'/'+second.id&&url.hash==='#review');
    await el('#review .sr-rules a').waitFor();
    const saved=refs.open(film,page.url().split('#')[0].split('/').pop());
    assert.deepEqual(saved.rules,[{id:rule.id,field:'keep'}]);
    assert.equal(saved.parent,second.id);
    assert.equal(saved.keep,keep);
    assert.equal(refs.open(film,second.id).keep,second.keep);
    store.projectDecisions.record(film,instruction({outcome:'rejected',supersedes:rule.id}));
    await page.reload();
    assert.match(await el('#review .sr-rules').innerText(),/Superseded/u);
    await el('[data-edit-set]').tap();
    await el('.sr-save button').tap();
    await page.waitForFunction(()=>document.querySelector('[data-ref-status]').textContent.includes('unlink'));
    assert.equal(await input('keep').inputValue(),keep);
    await el('[data-rules-in-use] button').tap();
    assert.equal(await input('keep').inputValue(),keep);
    await input('keep').fill('Wait until the second pier.');
    await el('.sr-save button').tap();
    await page.waitForURL(url=>url.pathname!==home+'/'+saved.id&&url.hash==='#review');
    assert.equal(await el('#review .sr-rules').count(),0);
    assert.deepEqual(errors,[]);
});

test('home and floor follow each private shoot step with a usable link and help for the actual task',async t=>{
  const {projectCoach}=await import('../src/floor/coach.mjs');
  const ctx=await studio(t),{store,base,film,game,send}=ctx;
  const {board}=ctx.anchor,{first,second,wet,fields}=coatPair(ctx);
  const top=()=>store.projectActivity(film).recent;
  const find=key=>top().find(row=>row.desk===key);
  assert.equal(find('storyboard_version').path,'/content/storyboards/'+board+'/4');
  assert.equal(find('asset_register').path,'/content/register/'+wet.id+'#selected');
  assert.equal(find('asset_register').follow[0],'/content/references#asset-'+wet.id);
  assert.equal(find('shot_reference').path,'/content/references/'+second.id+'#review');
  assert.ok(find('shot_reference').follow[0].endsWith('?reference='+second.id+'#log'));
  store.references.review(film,first.id,agree(first));
  assert.equal(find('shot_reference').path,'/content/references/'+first.id+'#review');
  const f={file:ctx.pin('Secret footage','video'),request:randomUUID(),reference:first.id,delta:'Hold left',stage:'test',start:'0',end:'1'};
  const noop=()=>{};
  const entry=await store.takes.log(film,first.anchor,f,noop,noop);
  assert.ok(find('shot_take').path.endsWith('#take-'+entry.id));
  const review=store.takes.review(film,entry.id,{decision:'fix',note:'A private correction.',mark:'0.375',expected:'0',request:randomUUID()});
  assert.ok(find('shot_take').path.endsWith('#decision-'+review.review_id));
  assert.equal(find('shot_take').follow[0],'/canvas?studioWork=slate.'+review.review_id);
  const id=store.matches.save(film,board,4,fields);
  const token='match.'+id;
  const source=store.projectDecisions.fromShot(film,token);
  assert.equal(find('shot_match_note').path,source.path);
  assert.equal(find('shot_match_note').follow[0],'/decisions?shot='+token);
  const deskLink=(await send(base));
  assert.equal(deskLink.status,200);
  const html=await deskLink.text();
  assert.ok(html.includes(source.path.replaceAll('&','&amp;')));
  assert.ok(html.includes('Consider a directing rule'));
  assert.ok(html.includes('Work with the Continuity Editor'));
  const decision=instruction({shot:token,digest:source.digest});
  store.projectDecisions.record(film,decision);
  assert.ok(find('directing_rule').path.endsWith('#decision-'+decision.id));
  const room=store.floor().rooms.find(r=>r.id===film);
  assert.deepEqual(room.recent,top());
  for(const secret of ['Pilot jacket','Secret footage',f.delta,fields.reason,decision.title,decision.direction,decision.rationale,'A private correction.',first.title]){
    assert.ok(!JSON.stringify(room).includes(secret),secret);
  }
  assert.deepEqual(store.projectActivity(game).recent,[]);
  assert.equal(room.recent.length,6);
  for(const item of room.recent){
    const coach=projectCoach(item.desk);
    assert.ok(coach.people.length===2&&coach.people.every(person=>person?.name),item.desk);
    for(const path of [item.path,item.follow?.[0]].filter(Boolean)){
      const res=await send(base+path);
      assert.equal(res.status,200,path);
      await res.text();
    }
  }
  assert.deepEqual(store.projectActivity(film).recent,room.recent);
  assert.deepEqual(store.projectActivity(film).tasks,[]);
  store.library.unpin(film,wet.file);
  assert.equal(find('asset_register').follow,undefined);
});
