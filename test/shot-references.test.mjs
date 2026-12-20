import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash,randomUUID } from 'node:crypto';
import { openStudio } from '../src/studio-store.mjs';
import { newMove } from '../src/moves/path.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function setup(t){
  const store=openStudio(':memory:');
  t.after(()=>store.close());
  const project=media=>store.createProject({title:'Out of the fog',description:'Private',creator:'Author',media});
  const film=project('film'), game=project('game');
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

import { DatabaseSync } from 'node:sqlite';
import { mkdir } from 'node:fs/promises';
import { backupStudio,restoreStudioBackup } from '../src/studio-recovery.mjs';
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
