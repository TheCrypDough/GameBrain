import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {encodePng} from '../src/png.mjs';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {mkdtemp,mkdir,rm,readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {readMotion,motionFile} from '../src/exposure/settings.mjs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import {styleTeams} from '../src/workspace/style-teams.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {artwork,sampleArt,readShot,packShot,trackNames} from '../src/exposure/art-model.mjs';
import {drawingHandoff,drawingReport} from '../src/exposure/drawing-notes.mjs';
import {unpack} from '../src/light-table/file.mjs';
import {timeline} from '../src/light-table/sequence.mjs';
import {pictureSize,spriteFrame} from '../src/exposure/draw.mjs';
import {initial,sheets,verify} from '../src/exposure/sheets.mjs';
import {alternatives} from '../src/workspace/study-options.mjs';

const project=(s,media)=>s.createProject({media,title:'Route',creator:'Crew',description:'In progress'});
function plan(key,solo=false){
  const {jobs,goal,test,lead}=workflows.get(key),brief='Unshared notes. Do not include in the export.';
  const role=styleTeams.find(t=>t.key===key).role;
  return solo?{key:'solo',role,brief}:{key,jobs,goal,test,lead,brief};
}
const save=(plan,parent=null)=>({request:randomUUID(),parent,plan});
function packet(key,edits={},wire=true){
  const {facts,settings}=verify(key,{...initial(key),...edits});
  return {request:randomUUID(),wire,replace:false,settings,facts};
}

test('single-frame events, long holds and zero-based phases add up to the exact shot length',()=>{
  for(const [key,definition] of Object.entries(sheets)){
    const first=initial(key);
    for(const total of [first.total,240]){
      const {cells,phases,seconds}=verify(key,{...first,total});
      assert.ok(cells.length<=48&&cells.length>0);
      assert.equal(seconds,total/first.fps);
      let start=0;
      for(const cell of cells){
        const phase=phases[cell.phase];
        assert.ok(phase.start<=cell.start&&phase.end>=cell.end&&cell.end>cell.start);
        assert.equal(cell.start,start);
        start=cell.end;
      }
      assert.equal(start,total);
    }
    assert.throws(()=>verify(key,{...first,total:10.5}));
    assert.throws(()=>verify(key,{...first,unexpected:true}));
    assert.throws(()=>verify(key,{...first,screen:'constructor'}));
    for(const f of definition.fields.filter(f=>f.length))assert.throws(()=>verify(key,{...first,[f.name]:'one\ntwo'}));
  }
  const cartoon=packet('toonacting').facts;
  assert.match(cartoon.setup,/Elbow on the counter/);
  assert.match(cartoon.hold,/Anticipation 6, accent 2, reaction 10/);
  assert.match(packet('titlemove').facts.window,/read 36 \(f6–41\).*Last frame 47/);
  assert.match(packet('claytake').facts.pickup,/Eyes B start at f4/);
  assert.match(packet('spritegrid').facts.grid,/pivot \(7, 18\)/);
  assert.equal(verify('titlemove',{...initial('titlemove'),first:0,out:0}).cells.length,1);
  const anime=verify('animecut',{...initial('animecut'),second:18,drawings:21});
  assert.equal(anime.cells.filter(c=>c.phase===1).length,18);
  for(const [name,invalid] of [['animecut',{drawings:21}],['animecut',{drawings:4}],['titlemove',{first:42}],['toonacting',{second:12}],
    ['paperjoint',{back:12}],['claytake',{poses:10}],['claytake',{replaceAt:5}],['spritegrid',{x:16}]])
    assert.throws(()=>packet(name,invalid),name);
});

test('each specialist can keep two checked fields alone or wire the full crew without running it',t=>{
  const s=openStudio(':memory:'),p=project(s,'film'),q=project(s,'game'),w=s.workflows;
  t.after(()=>s.close());
  for(const key of Object.keys(sheets))for(const solo of [true,false]){
    const root=w.save(p,save(plan(key,solo)));
    const prepared=packet(key,{},!solo);
    const {id}=w.exposure.save(p,root.id,prepared);
    assert.equal(w.exposure.save(p,root.id,prepared).id,id);
    assert.equal(w.exposure.inspect(p,root.id).saved,null);
    const check=w.exposure.inspect(p,id);
    assert.deepEqual(check.saved.settings,prepared.settings);
    assert.equal(check.connected,!solo);
    assert.deepEqual(Object.fromEntries(check.existing.map(v=>[v.key,v.value])),prepared.facts);
    assert.equal(w.open(p,id).parent,root.id);
    assert.throws(()=>w.exposure.inspect(q,id),{status:404});
    assert.throws(()=>w.rules.inspect(p,id),{status:409});
    assert.throws(()=>w.exposure.save(p,root.id,{...prepared,facts:{}}),{status:409});
    assert.throws(()=>w.exposure.save(p,root.id,{...prepared,settings:{...prepared.settings,fps:0}}),{status:400});
    assert.throws(()=>w.exposure.save(p,root.id,{...packet(key,{fps:30},!solo),request:prepared.request}),{status:409});
    assert.equal(w.details(p,id).threads.length,0);
  }
  assert.equal(s.missions.list(p,10).length,0);
});

test('changing the anchor requires confirmation, keeps earlier choices and makes a separate version',t=>{
  const s=openStudio(':memory:'),p=project(s,'game'),w=s.workflows;
  t.after(()=>s.close());
  const source=w.save(p,save(plan('toonacting')));
  const role='cartoon-performance-animator';
  const before=w.save(p,save({key:'decisions',values:[[role,'distort','Keep the hat.']]},source.id));
  const prior=w.exposure.save(p,before.id,packet('toonacting'));
  const other=packet('toonacting',{anchor:'heel'},false);
  assert.throws(()=>w.exposure.save(p,prior.id,other),{status:409});
  const result=w.exposure.save(p,prior.id,{...other,replace:true});
  const next=w.exposure.inspect(p,result.id);
  assert.equal(next.saved.settings.anchor,'heel');
  assert.equal(next.existing.find(r=>r.key==='distort').value,'Keep the hat.');
  assert.equal(w.exposure.inspect(p,prior.id).saved.settings.anchor,'elbow');
  assert.ok(next.connected);
});

async function host(t,options={},database=':memory:'){
  const s=openStudio(database),p=project(s,'game'),q=project(s,'film'),key=randomUUID();
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false,...options}).listen(0,'127.0.0.1');
  await once(server,'listening');
  let closed=false;
  const close=()=>{if(!closed){closed=true;server.closeAllConnections();server.close();s.close();}};
  t.after(close);
  const origin='http://127.0.0.1:'+server.address().port;
  let cookie='';
  const send=(path,body,from=origin)=>fetch(origin+path,{redirect:'manual',
    headers:{cookie,origin:from,accept:'application/json'},...(body?{method:'POST',body:new URLSearchParams(body)}:{})});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {s,p,q,cookie,origin,send,close,path:'/studio/projects/'+p+'/workspace/'};
}


test('editable Motion shots reuse clean pictures, protect versions and recover both timings after relocation',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-shot-project-'));
  const hosts=[];
  t.after(async()=>{
    hosts.forEach(close=>close());
    await rm(root,{recursive:true,force:true,maxRetries:3});
  });
  const home=join(root,'home'),storageDirectory=join(home,'library'),db=join(home,'studio.sqlite');
  await mkdir(storageDirectory,{recursive:true});
  const original=openStudio(db);
  original.close();
  const previous=new DatabaseSync(db);
  try{previous.exec('DROP TABLE exposure_shot; PRAGMA user_version=230;');}finally{previous.close();}
  const {s,p,q,close,send,cookie,origin}=await host(t,{libraryFiles:createLibraryFiles({storageDirectory})},db);
  hosts.push(close);
  function shelf(target,key){
    const workflow=s.workflows.save(target,save(plan(key))).id;
    return '/studio/projects/'+target+'/workspace/'+workflow+'/exposure?shot=';
  }
  const own=shelf(p,'spritegrid'),other=shelf(q,'spritegrid'),style=shelf(p,'titlemove');
  const bytes=encodePng(1,1,Buffer.from([0,0,90,180,255]),4);
  const one=(x=0,png=bytes)=>({x,y:0,zoom:125,picture:{width:1,height:1,png:new Blob([png])}});
  const blob=(dx=13,png=bytes)=>{
    const art=artwork();
    art.tracks.set('shot',[one(),one(dx,png)]);
    art.tracks.set('background',[one()]);
    const base=initial('spritegrid');
    return packShot('spritegrid',{...base,first:3},art,{side:'A',other:{...base,first:7}});
  };
  const put=(id,body,shelf=own,site=origin)=>fetch(origin+shelf+'save',{method:'POST',redirect:'manual',headers:{
    cookie,origin:site,'content-type':'application/octet-stream',accept:'application/json',
    'x-gamebrain-shot':encodeURIComponent(JSON.stringify({id,name:'Private run'}))},body});
  const id=randomUUID(),next=randomUUID();
  assert.equal((await put(id,blob(),own,'https://example.invalid')).status,403);
  assert.equal((await put(id,blob(),style)).status,400);
  const damaged=Buffer.from(bytes);
  damaged[damaged.length-1]^=1;
  assert.equal((await put(id,blob(13,damaged))).status,400);
  assert.equal((await put(id,blob())).status,201);
  assert.deepEqual(await (await put(id,blob())).json(),{id});
  assert.equal((await put(id,blob(11))).status,409);
  assert.equal((await put(id,blob(),other)).status,409);
  assert.equal((await put(next,blob(10))).status,201);
  assert.equal((await send(other+id)).status,404);
  assert.equal((await send(style+id)).status,404);
  assert.equal((await send(own+'list&before=0')).status,400);
  const items=async url=>(await (await send(url+'list')).json()).items;
  assert.deepEqual((await items(own)).map(x=>x.id),[next,id]);
  assert.deepEqual(await items(other),[]);
  const stock=s.motionShots.open(p,'spritegrid',id).version;
  assert.equal(stock.id,s.motionShots.open(p,'spritegrid',next).version.id);
  const parent=own.split('/').at(-2),edits=s.workflows.edits;
  const settings={...initial('spritegrid'),first:5};
  const {need,role,question}=edits.inspect(p,parent,'exposure',{kind:'edit-preview',mode:'drawn',settings});
  const input={kind:'edit-request',mode:'drawn',settings,request:randomUUID(),need,role,question,shot:id};
  const ask=(extra={},target=p,from=parent)=>edits.save(target,from,'exposure',{...input,...extra});
  assert.throws(()=>ask({shot:null}),{status:400});
  assert.throws(()=>ask({mode:'plain'}),{status:400});
  assert.throws(()=>ask({},q,other.split('/').at(-2)),{status:404});
  assert.throws(()=>ask({},p,style.split('/').at(-2)),{status:404});
  const request=ask();
  assert.deepEqual(ask(),request);
  assert.throws(()=>ask({shot:next}),{status:409});
  assert.equal(edits.summary(p,request.id).privateShot,true);
  const sent=JSON.stringify(s.workflows.open(p,request.id).plan);
  for(const text of [id,stock.id,'Private run'])assert.equal(sent.includes(text),false);
  close();
  const to=join(root,'restored'),backup=join(root,'backup');
  assert.equal((await backupStudio(home,backup)).schema,studioSchemaVersion);
  await restoreStudioBackup(backup,to);
  const relocated=await host(t,{libraryFiles:createLibraryFiles({storageDirectory:join(to,'library')})},join(to,'studio.sqlite'));
  hosts.push(relocated.close);
  const reply=await relocated.send(own+id);
  assert.equal(reply.status,200);
  const row=await readShot(await reply.blob(),'spritegrid');
  assert.deepEqual(row.tracks,[['shot',2],['background',1]]);
  assert.deepEqual(row.plan.rows.map(item=>item.x),[0,13,0]);
  assert.equal(row.settings.first,3);
  assert.equal(row.alternate.other.first,7);
  assert.equal(row.alternate.side,'A');
  assert.deepEqual(Buffer.from(await row.pictures[1].png.arrayBuffer()),bytes);
  assert.equal(relocated.s.motionShots.open(p,'spritegrid',id).version.sha256,stock.sha256);
  const {baseline}=relocated.s.workflows.edits.restore(p,parent,'exposure',request.id,null);
  assert.equal(baseline.shot,id);
  assert.equal(baseline.settings.first,5);
});

test('a variable pivot stays at the center without clipping any source cell',()=>{
  const s=initial('spritegrid');
  for(const screen of ['wide','tall','classic','square']){
    const [w,h]=pictureSize(screen);
    for(const [width,height] of [[16,20],[64,64]])for(const x of [0,7,width-1])for(const y of [0,18,height-1]){
      const {sx,sy,u}=spriteFrame({...s,width,height,x,y},w,h);
      assert.equal(sx+u*(x+.5),w/2);
      assert.equal(sy+u*(y+.5),h/2);
      assert.ok(Number.isInteger(sx)&&Number.isInteger(sy)&&Number.isInteger(u)&&u>=1);
      assert.ok(sx>=0&&sx+width*u<=w&&sy>=0&&sy+height*u<=h);
    }
  }
});

test('the editor and its handoff are private, scoped, same-origin and checked again on save',async t=>{
  const {s,p,q,origin,path,send}=await host(t);
  const root=s.workflows.save(p,save(plan('animecut')));
  const url=path+root.id+'/exposure';
  const page=await send(url);
  assert.equal(page.status,200);
  assert.match(page.headers.get('cache-control'),/no-store/);
  assert.match(await page.text(),/data-exposure/);
  const body=packet('animecut'),post={data:JSON.stringify(body)};
  assert.notEqual((await fetch(origin+url,{redirect:'manual'})).status,200);
  assert.notEqual((await send(url.replace(p,q))).status,200);
  assert.notEqual((await send(url,post,'https://elsewhere.invalid')).status,201);
  assert.notEqual((await send(url+'?extra=1',post)).status,201);
  const tampered={...body,facts:{...body.facts,accent:'Invent a different timeline.'}};
  assert.equal((await send(url,{data:JSON.stringify(tampered)})).status,409);
  const result=await send(url,post);
  assert.equal(result.status,201);
  const receipt=await result.json();
  assert.deepEqual(await (await send(url,post)).json(),receipt);
  assert.match(await (await send(path+receipt.id)).text(),/Open the saved timing/);
  assert.equal(s.missions.list(p,10).length,0);
});

test('two checked versions move with the project and retries cannot substitute unseen details',async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'gb-compare-'));
  t.after(()=>rm(tmp,{recursive:true,force:true,maxRetries:3}));
  const source=join(tmp,'source'),path=join(source,'studio.sqlite'),to=join(tmp,'other'),archive=join(tmp,'archive');
  await mkdir(join(source,'library'),{recursive:true});
  let p,q,id,other,crew;
  const old=openStudio(path);
  try{
    p=project(old,'film');
    q=project(old,'film');
    id=old.workflows.save(p,save(plan('toonacting'))).id;
    other=old.workflows.save(p,save(plan('toonacting'))).id;
  }finally{old.close();}
  const fixture=new DatabaseSync(path);
  try{fixture.exec('DROP TABLE study_comparison; PRAGMA user_version=223;');}finally{fixture.close();}
  const studio=openStudio(path);
  const a=initial('toonacting'),b={...a,first:4,thought:'Do not share this.'},pair={A:a,B:b};
  try{
    const host=studio.workflows.comparisons;
    const prepare=(pair,extra={})=>host.preview(p,id,'exposure',{kind:'study-preview',pair,...extra});
    assert.throws(()=>prepare(pair,{photo:'file://unsafe'}),{status:400});
    assert.throws(()=>prepare({A:a,B:{...b,total:0}}),{status:400});
    const {question,selected:people,rows}=prepare(pair);
    const selected=['first','measurement'],options=alternatives(rows,selected);
    const input={kind:'study-crew',pair,selected,people,options,question,request:randomUUID()};
    const keep=(patch={},source=id)=>host.save(p,source,'exposure',{...input,...patch});
    assert.throws(()=>keep({options:{...options,optionA:options.optionB}}),{status:400});
    assert.throws(()=>keep({selected:['first','first']}),{status:400});
    assert.throws(()=>keep({people:['unknown']}),{status:400});
    assert.equal(host.list(p,id,'exposure').length,0);
    crew=keep().id;
    assert.equal(keep().id,crew);
    assert.throws(()=>keep({pair:{A:a,B:{...b,thought:'Different private words.'}}}),{status:409});
    assert.throws(()=>keep({},other),{status:409});
    assert.throws(()=>host.open(p,other,'exposure',crew),{status:404});
    assert.throws(()=>host.open(q,id,'exposure',crew));
    assert.throws(()=>host.open(p,id,'rules',crew));
    assert.throws(()=>host.open(p,id,'exposure',crew,'a'.repeat(64)),{status:409});
    assert.equal(host.list(p,id,'exposure').length,1);
    assert.equal(studio.missions.list(p,10).length,0);
    assert.doesNotMatch(JSON.stringify(studio.workflows.staff.open(p,crew)),/Do not share|Unshared/);
  }finally{studio.close();}
  assert.equal((await backupStudio(source,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,to);
  const recovered=join(to,'studio.sqlite'),ready=openStudio(recovered);
  try{
    assert.deepEqual(ready.workflows.comparisons.open(p,id,'exposure',crew).pair,pair);
    assert.deepEqual(ready.workflows.comparisons.link(p,crew),{source:id,editor:'exposure',crew});
  }finally{ready.close();}
  const bad=new DatabaseSync(recovered);
  try{bad.prepare('UPDATE study_comparison SET snapshot=? WHERE crew=?').run('{}',crew);}finally{bad.close();}
  const broken=openStudio(recovered);
  try{assert.throws(()=>broken.workflows.comparisons.open(p,id,'exposure',crew),{status:409});}
  finally{broken.close();}
});

test('existing assignments upgrade and a relocated backup keeps the exact saved sheet',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-timing-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const from=join(root,'from'),path=join(from,'studio.sqlite');
  await mkdir(join(from,'library'),{recursive:true});
  let p,parent,id;
  const old=openStudio(path);
  try{
    p=project(old,'film');
    parent=old.workflows.save(p,save(plan('titlemove'))).id;
  }finally{old.close();}
  const prior=new DatabaseSync(path);
  try{prior.exec('DROP TABLE exposure_sheet; PRAGMA user_version=221;');}finally{prior.close();}
  const studio=openStudio(path),body=packet('titlemove',{text:'Look up',screen:'tall'});
  try{id=studio.workflows.exposure.save(p,parent,body).id;}finally{studio.close();}
  const to=join(root,'to'),backup=join(root,'archive');
  assert.equal((await backupStudio(from,backup)).schema,studioSchemaVersion);
  await restoreStudioBackup(backup,to);
  const restored=openStudio(join(to,'studio.sqlite'));
  try{
    const recovered=restored.workflows.exposure.inspect(p,id);
    assert.deepEqual(recovered.saved.settings,body.settings);
    assert.deepEqual(Object.fromEntries(recovered.existing.map(v=>[v.key,v.value])),body.facts);
    assert.equal(restored.workflows.open(p,id).parent,parent);
  }finally{restored.close();}
});

test('a narrow screen can direct all seven takes, export the exact holds and save a separate assignment',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'gb-exposure-'));
  t.after(()=>rm(tmp,{recursive:true,force:true,maxRetries:3}));
  const libraryFiles=createLibraryFiles({storageDirectory:join(tmp,'library')});
  const {s,p,path,cookie,origin}=await host(t,{libraryFiles});
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name,value}]);
  const get=k=>page.locator('[data-rl="'+k+'"]'),field=k=>page.locator('[data-xs-field="'+k+'"]');
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('dialog',dialog=>dialog.accept());
  let parent;
  for(const key of [...Object.keys(sheets).filter(k=>k!=='titlemove'),'titlemove']){
    parent=s.workflows.save(p,save(plan(key))).id;
    await page.goto(origin+path+parent+'/exposure');
    const expected=verify(key,initial(key));
    await get('phases').locator('button').nth(1).click();
    assert.equal(await get('seek').inputValue(),String(expected.phases[1].start));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),key);
    const download=page.waitForEvent('download');
    await get('take').click();
    const bytes=await readFile(await (await download).path());
    assert.ok(!bytes.includes('Unshared notes'));
    const take=await unpack(new Blob([bytes]));
    assert.equal(take.plan.fps,expected.settings.fps);
    assert.deepEqual(take.plan.rows.map(r=>r.hold),expected.cells.map(c=>c.end-c.start));
    assert.equal(timeline(take.plan,take.pictures.length).frames,expected.settings.total);
    if(key==='spritegrid'){
      const grab=async action=>{
        const event=page.waitForEvent('download');
        await get(action).click();
        return readFile(await (await event).path());
      };
      const strip=await grab('strip'),atlas=JSON.parse(await grab('atlas'));
      assert.equal(strip.readUInt32BE(16),16*take.pictures.length);
      assert.equal(strip.readUInt32BE(20),20);
      assert.deepEqual(atlas.pivot,{column:7,row:18,x:7.5,y:18.5});
      assert.deepEqual(atlas.frames.map(v=>v.hold),take.plan.rows.map(row=>row.hold));
      await field('x').fill('0');
      await field('y').fill('0');
      assert.notDeepEqual(await grab('take'),bytes);
      assert.deepEqual(await grab('strip'),strip);
      assert.equal(JSON.parse(await grab('atlas')).pivot.x,.5);
    }
  }
  const choice=k=>page.locator('[data-vr="'+k+'"]');
  const frame=await get('seek').inputValue();
  const old=await field('text').inputValue();
  await choice('start').click();
  await field('text').fill('Two ways');
  const ctrl=k=>page.locator('[data-screen="'+k+'"]');
  await ctrl('both').tap();
  assert.equal(await page.locator('.rl-matched canvas').count(),2);
  await ctrl('wipe').tap();
  await ctrl('reveal').locator('input').press('ArrowRight');
  assert.equal(await ctrl('reveal').locator('input').inputValue(),'51');
  await field('total').fill('9');
  assert.ok(await get('save').isDisabled());
  assert.ok(await get('keep').isDisabled());
  assert.ok(await choice('A').isDisabled());
  assert.ok(await page.locator('.rl-matched').isHidden());
  await choice('recover').click();
  assert.equal(await field('text').inputValue(),'Two ways');
  await page.locator('[data-see=A]').tap();
  assert.equal(await field('text').inputValue(),old);
  assert.equal(await get('seek').inputValue(),frame);
  await choice('end').click();
  assert.equal(await page.locator('.rl-matched').getAttribute('data-editing'),'A');
  await choice('stay').click();
  await ctrl('first').tap();
  await ctrl('message').filter({hasText:'First picture change'}).waitFor();
  const changed=await get('seek').inputValue();
  assert.equal(await ctrl('message').innerText(),'First picture change · f'+changed);
  await ctrl('wipe').tap();
  assert.equal(await page.locator('.rl-matched').count(),0);
  await choice('B').click();
  await field('total').fill('48');
  await field('text').fill('One < Two & More');
  assert.match(await get('facts').innerText(),/One < Two & More/);
  assert.ok(await get('save').isDisabled());
  await get('single').check();
  assert.ok(await get('save').isEnabled());
  await choice('A').click();
  assert.equal(await get('single').isChecked(),false);
  await choice('B').click();
  await get('single').check();
  await get('keep').click();
  await get('open').waitFor();
  const takeId=(await get('open').getAttribute('href')).split('/').at(-1);
  const take=s.lightTakes.open(p,takeId);
  assert.equal(take.plan.rows[6].hold,36);
  await get('save').click();
  await page.waitForURL(url=>/\/workspace\/[a-f0-9-]{36}$/u.test(url.pathname));
  const child=new URL(page.url()).pathname.split('/').at(-1);
  assert.equal(s.workflows.open(p,child).parent,parent);
  assert.equal(s.workflows.exposure.inspect(p,child).saved.settings.text,'One < Two & More');
  assert.equal(s.missions.list(p,10).length,0);
  assert.deepEqual(errors,[]);
});

test('crew notes follow actual source positions and every motion specialist can retain a count map or just timing',t=>{
  const studio=openStudio(':memory:'),p=project(studio,'film'),w=studio.workflows;
  t.after(()=>studio.close());
  for(const key of Object.keys(sheets)){
    const root=w.save(p,save(plan(key)));
    const settings={...initial(key),total:240,fps:60};
    if(key==='claytake')Object.assign(settings,{poses:12,replaceAt:11});
    const trial=verify(key,settings);
    const inspect=mode=>w.edits.inspect(p,root.id,'exposure',{kind:'edit-preview',settings,...mode});
    const ordinary=inspect({}),choices=inspect({mode:'drawn'});
    assert.throws(()=>inspect({mode:'other'}),{status:400});
    assert.match(choices.need.start,/Private drawings/u);
    assert.doesNotMatch(choices.need.menu,/Leading side|eye swap|travel|text position|fixed point|hand|treatment/iu);
    const ask={kind:'edit-request',request:randomUUID(),role:choices.role,settings,mode:'drawn',question:choices.question};
    assert.throws(()=>w.edits.save(p,root.id,'exposure',{...ask,need:ordinary.need}),{status:409});
    const turn=w.edits.save(p,root.id,'exposure',{...ask,need:choices.need});
    const {baseline}=w.edits.restore(p,root.id,'exposure',turn.id,null);
    assert.equal(baseline.drawn,true);
    const counts=trackNames(key).map((_,i)=>i===0?12:1);
    for(const layout of [[],counts]){
      const {facts}=drawingHandoff(key,trial,layout);
      const prepared={...packet(key),settings,facts,layout};
      const {id}=w.exposure.save(p,root.id,prepared);
      assert.equal(w.exposure.save(p,root.id,prepared).id,id);
      const state=w.exposure.inspect(p,id);
      assert.deepEqual(state.saved,{settings:trial.settings,layout});
      assert.deepEqual(Object.fromEntries(state.existing.map(v=>[v.key,v.value])),facts);
      const text=Object.values(facts).join(' ');
      assert.doesNotMatch(text,/scarf|body held|boot|puppet|eye[s ]|on the counter/iu);
      assert.equal(text.includes('foreground'),!!layout.length);
      assert.throws(()=>w.exposure.save(p,root.id,{...prepared,facts:trial.facts}),{status:409});
      for(const bad of [null,{file:'x'},['secret'],[0],counts.map(()=>0),[...counts,1],
        counts.map((n,i)=>i===1?2:n),counts.map((n,i)=>i===0?49:n),counts.map((n,i)=>i===0?-1:n)]){
        assert.throws(()=>w.exposure.save(p,root.id,{...prepared,layout:bad}),{status:400});
      }
    }
  }
  const trial=verify('animecut',initial('animecut'));
  const report=drawingReport('animecut',trial,[0,1,0,9,0]);
  assert.deepEqual(report.rows.map(row=>row.slots),[0,3,0]);
  assert.equal(report.gaps,24);
  assert.equal(report.available,9);
  assert.equal(report.used,3);
  assert.equal(drawingReport('animecut',trial,[1,0,0,0,0]).used,1);
  assert.equal(studio.missions.list(p,10).length,0);
});

test('a drawing follows its named phase, never fills an unrelated hold and keeps both endpoints',()=>{
  const shot=verify('animecut',initial('animecut'));
  const art=artwork(),phases=trackNames('titlemove');
  assert.ok(phases.includes('Exit'));
  assert.deepEqual(trackNames('claytake').slice(-2),['Pose 11','Pose 12']);
  art.tracks.set('Burst',['a','b']);
  const picks=trial=>trial.cells.map(cell=>sampleArt(art,trial,cell)?.pose??'-');
  assert.deepEqual(picks(shot),['-','a','b','b','-']);
  art.tracks.set('shot',['start','end']);
  assert.deepEqual(picks(shot),['start','a','b','b','end']);
  const more=verify('animecut',{...shot.settings,drawings:9});
  assert.deepEqual(picks(more).slice(0,2),['start','a']);
  assert.deepEqual(picks(more).slice(-2),['b','end']);
});

test('project drawings enter a phase or a backdrop, replace one pose and keep the private pin out of the shot',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:40000},async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'gb-motion-pins-'));
  t.after(()=>rm(tmp,{recursive:true,force:true,maxRetries:3}));
  const libraryFiles=createLibraryFiles({storageDirectory:join(tmp,'media')});
  const {s,p,q,path,origin,cookie,send}=await host(t,{libraryFiles});
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name,value}]);
  const errors=[],traffic=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>traffic.push(r));
  page.on('dialog',d=>d.accept());
  async function pin(target,title,color){
    const data=await page.evaluate(color=>{
      const c=document.createElement('canvas'),ctx=c.getContext('2d');
      c.width=32;c.height=20;
      ctx.fillStyle=color;ctx.fillRect(0,0,16,20);
      return c.toDataURL().split(',')[1];
    },color);
    const bytes=Buffer.from(data,'base64');
    const [item]=await libraryFiles.retainGeneratedSet([{filename:'pose.png',bytes}],([file])=>[
      s.library.save(null,{title,label:'Private drawing',rights:'Personal use',credit:'Local credit'},file)
    ]);
    s.library.pin(target,item.assetId,item.versionId);
    return item.versionId;
  }
  const red=await pin(p,'Private red','#f00'),blue=await pin(p,'Blue <still>','#00f');
  const other=await pin(q,'Unrelated pin','#ff0');
  const parent=s.workflows.save(p,save(plan('spritegrid'))).id;
  const portable=await (await send(path+parent+'/timing.html')).text();
  for(const privateText of ['Private red',red,blue,'Local credit',other,'/content/launch-clips/images/'])
    assert.ok(!portable.includes(privateText));
  await page.goto(origin+path+parent+'/exposure');
  const root=page.locator('[data-exposure]'),art=k=>root.locator('[data-art-'+k+']');
  assert.doesNotMatch(await root.getAttribute('data-exposure'),/Private red|Local credit/);
  assert.equal(await art('versions').locator('option').count(),0);
  assert.ok(!await page.content().then(t=>t.includes(other)));
  const requests=()=>traffic.filter(r=>r.url().includes('/launch-clips/images/'));
  assert.equal(requests().length,0);
  await root.locator('[data-art]>summary').tap();
  await art('pins').locator('summary').tap();
  await art('versions').locator('option').nth(1).waitFor({state:'attached'});
  assert.equal(await art('versions').locator('option').count(),2);
  assert.ok(!await page.content().then(t=>t.includes(other)));
  await art('track').selectOption('shot');
  await art('filter').fill('red');
  await art('append').tap();
  await art('thumbs').getByRole('button').first().waitFor();
  assert.match(await art('credit').innerText(),/Local credit/);
  await art('filter').fill('');
  await art('append').tap();
  await art('thumbs').getByRole('button').nth(1).waitFor();
  await art('framing').locator('summary').first().tap();
  await art('x').fill('17');await art('x').blur();
  await art('zoom').fill('140');await art('zoom').blur();
  await art('versions').selectOption(blue);
  await art('swap').tap();
  await page.waitForFunction(()=>!document.querySelector('[data-rl=shell]').disabled);
  assert.equal(await art('x').inputValue(),'17');
  assert.equal(await art('zoom').inputValue(),'140');
  assert.equal(await art('thumbs').getByRole('button').count(),2);
  await art('track').selectOption('background');
  await art('append').tap();
  await art('swap').waitFor();
  assert.equal(await art('append').isVisible(),false);
  await art('versions').selectOption(red);
  await page.waitForFunction(()=>!document.querySelector('[data-art-swap]').disabled);
  s.library.unpin(p,red);
  await art('swap').tap();
  await page.waitForFunction(()=>document.querySelector('[data-art-message]').textContent.includes('pinned still'));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  const [download]=await Promise.all([page.waitForEvent('download'),art('write').tap()]);
  const file=await readFile(await download.path());
  for(const text of [red,blue,other,'Private red','Local credit'])assert.equal(file.includes(text),false);
  const shot=await readShot(new Blob([file]),'spritegrid');
  assert.equal(shot.pictures.length,3);
  const seq=shot.tracks.findIndex(([key])=>key==='shot');
  const first=seq?1:0;
  assert.equal(shot.plan.rows[first+1].x,17);
  assert.equal(shot.plan.rows[first+1].zoom,140);
  const png=await Promise.all(shot.pictures.map(async item=>Buffer.from(await item.png.arrayBuffer())));
  assert.notDeepEqual(png[first],png[first+1]);
  assert.deepEqual(png[first+1],png[first?0:2]);
  const newPin=await pin(p,'Fresh pose','#0f0');
  await art('reload').tap();
  await art('versions').locator('option[value="'+newPin+'"]').waitFor({state:'attached'});
  assert.equal(await art('versions').locator('option[value="'+red+'"]').count(),0);
  assert.equal(await art('count').textContent(),' · 3');
  await art('track').selectOption({index:2});
  await art('versions').selectOption(newPin);
  await art('append').tap();
  await page.waitForFunction(()=>document.querySelector('[data-art-count]').textContent.includes('4'));
  const timing=root.locator('[data-xs-field=first]');
  await timing.fill('3');
  await root.locator('[data-vr=start]').tap();
  await timing.fill('6');
  await root.locator('[data-xs-field=fps]').fill('12');
  await art('shot-panel').locator('summary').tap();
  await art('shot-name').fill('Private beat');
  await art('save-shot').tap();
  await art('versions-shot').locator('option').first().waitFor({state:'attached'});
  assert.match(await art('versions-shot').innerText(),/Private beat.*A \+ B/);
  assert.equal(await art('save-shot').isDisabled(),true);
  await timing.fill('4');
  await art('save-shot').tap();
  await art('versions-shot').locator('option').nth(1).waitFor({state:'attached'});
  await page.reload();
  await root.locator('[data-art]>summary').tap();
  await art('shot-panel').locator('summary').tap();
  await art('versions-shot').selectOption({index:1});
  const before=await timing.inputValue();
  await art('open-shot').tap();
  await art('apply').waitFor();
  assert.equal(await timing.inputValue(),before);
  assert.match(await art('preview').textContent(),/Private beat.*Restoring both/);
  const samples=art('samples').locator('figcaption');
  assert.equal(await samples.count(),2);
  await art('scrub').fill('6');
  assert.match(await samples.first().textContent(),/A · 24 fps · f6 ·/);
  assert.match(await samples.last().textContent(),/B · 12 fps · f3 ·/);
  await art('scrub').fill(await art('scrub').getAttribute('max'));
  assert.match(await samples.first().textContent(),/End/);
  await art('play-shot').tap();
  await page.waitForFunction(()=>document.querySelector('[data-art-scrub]').valueAsNumber>0);
  await art('scrub').fill('2');
  assert.equal(await art('play-shot').innerText(),'Play preview');
  assert.equal(await timing.inputValue(),before);
  await art('cancel').tap();
  assert.equal(await samples.count(),0);
  assert.equal(await timing.inputValue(),before);
  await art('open-shot').tap();
  await art('apply').tap();
  await page.waitForFunction(()=>document.querySelector('[data-xs-field=first]').value==='6');
  assert.equal(await art('count').textContent(),' · 4');
  await root.locator('[data-vr=A]').tap();
  assert.equal(await timing.inputValue(),'3');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  assert.ok(requests().every(r=>r.method()==='GET'&&r.url().startsWith(origin)));
  await page.reload();
  await root.locator('[data-art]>summary').tap();
  await art('shot-panel').locator('summary').tap();
  await art('versions-shot').selectOption({index:1});
  const saved=await art('versions-shot').inputValue();
  await art('open-shot').tap();
  await art('only').tap();
  await timing.fill('5');
  const ed=k=>root.locator('[data-ed="'+k+'"]');
  await ed('open').tap();
  await ed('keep-art').waitFor();
  assert.equal(await ed('keep-art').isChecked(),false);
  await ed('keep-art').check();
  await ed('save').tap();
  const id=(await ed('status').locator('a').getAttribute('href')).split('/').at(-1);
  const planText=JSON.stringify(s.workflows.open(p,id).plan);
  for(const text of [saved,'Private beat',newPin,'Fresh pose'])assert.equal(planText.includes(text),false);
  assert.equal(s.workflows.edits.restore(p,parent,'exposure',id,null).baseline.shot,saved);
  await page.route('**/exposure?shot='+saved,route=>route.abort(),{times:1});
  await page.goto(origin+path+parent+'/exposure?proposal='+id);
  const retry=root.locator('[data-rl=linked-retry]');
  await retry.waitFor();
  assert.equal(await timing.inputValue(),'5');
  await retry.tap();
  await page.waitForFunction(()=>document.querySelector('[data-art-count]').textContent.includes('4'));
  assert.equal(await timing.inputValue(),'5');
  await ed('open').tap();
  await ed('keep-art').check();
  await root.locator('[data-art]>summary').tap();
  await art('framing').locator('summary').first().tap();
  await art('x').fill('23');await art('x').blur();
  assert.equal(await ed('setup').isHidden(),true);
  await ed('open').tap();
  await ed('now').waitFor();
  assert.equal(await ed('keep-art').isHidden(),true);
  assert.equal(await ed('keep-art').isChecked(),false);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  assert.deepEqual(errors,[]);
});

test('offline artwork moves into Studio, exports with transparent sprites and stays out of assignments',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:45000},async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'gb-motion-art-'));
  t.after(()=>rm(tmp,{recursive:true,force:true,maxRetries:3}));
  const libraryFiles=createLibraryFiles({storageDirectory:join(tmp,'media')});
  const {s,p,path,send,origin,cookie}=await host(t,{libraryFiles});
  const parent=s.workflows.save(p,save(plan('spritegrid'))).id;
  const dest=join(tmp,'motion.html');
  await writeFile(dest,await (await send(path+parent+'/timing.html')).text());
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,offline:true});
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',dialog=>dialog.accept());
  page.on('request',r=>{if(/^https?:/u.test(r.url()))requests.push(r);});
  await page.goto(pathToFileURL(dest).href);
  await page.locator('[data-choice=spritegrid]').click();
  const root=page.locator('[data-exposure]:visible');
  const at=name=>root.locator('[data-art-'+name+']');
  const get=name=>root.locator('[data-rl="'+name+'"]');
  const open=()=>root.locator('[data-art]>summary').tap();
  const appearance=()=>get('frame').evaluate(n=>n.toDataURL());
  async function source(color,name,alpha){
    const url=await page.evaluate(([fill,alpha])=>{
      const c=document.createElement('canvas');
      c.width=16;
      c.height=20;
      const ctx=c.getContext('2d');
      ctx.fillStyle=fill;
      ctx.fillRect(0,0,alpha?8:16,20);
      return c.toDataURL();
    },[color,alpha]);
    return {name,mimeType:'image/png',buffer:Buffer.from(url.split(',')[1],'base64')};
  }
  async function file(el){
    const [result]=await Promise.all([page.waitForEvent('download'),el.tap()]);
    return {name:result.suggestedFilename(),buffer:await readFile(await result.path()),mimeType:'application/octet-stream'};
  }
  const red=await source('#ff0000','private-take-2.png',true);
  const blue=await source('#0000ff','private-take-10.png',true);
  const white=await source('#ffffff','private-plate.png',false);
  await open();
  await at('image').setInputFiles([blue,red]);
  await at('thumbs').locator('button').nth(1).waitFor();
  assert.equal(await get('jumps').locator('button').count(),3);
  assert.equal(await get('jumps').locator('canvas').count(),4);
  await get('jumps').locator('button').nth(1).tap();
  assert.equal(await get('seek').inputValue(),'4');
  assert.doesNotMatch(await get('facts').innerText(),/boot/u);
  assert.match(await get('facts').innerText(),/2 of 2 foreground/u);
  const csv=(await file(get('csv'))).buffer.toString();
  assert.match(csv,/Source,Backdrop\r\n1,Ready,0,3,4,24,Strip #1,No/u);
  assert.doesNotMatch(csv,/private-/u);
  await get('jumps').locator('button').first().tap();
  const frame=await appearance();
  await at('track').selectOption('background');
  await at('image').setInputFiles(white);
  await at('count').filter({hasText:'3'}).waitFor();
  assert.notEqual(await appearance(),frame);
  await at('track').selectOption('shot');
  await at('thumbs').locator('button').nth(1).tap();
  await at('framing').locator('summary').tap();
  await at('ghost').check();
  await at('place').evaluate(n=>n.scrollIntoView({block:'center'}));
  const rect=await at('place').boundingBox();
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+8,y+4);
  await page.mouse.up();
  assert.ok(Number(await at('x').inputValue())>0);
  await at('center').tap();
  const shot=await file(at('write'));
  assert.equal(shot.name,'spritegrid.gbshot');
  assert.ok(!shot.buffer.includes('private-'));
  const stored=await readShot(new Blob([shot.buffer]),'spritegrid');
  assert.deepEqual(stored.tracks,[['shot',2],['background',1]]);
  assert.deepEqual(stored.plan.rows.map(v=>v.x),[0,0,0]);
  await assert.rejects(readShot(new Blob([shot.buffer]),'featurepose'),/Open/);
  await assert.rejects(readShot(new Blob([shot.buffer.subarray(0,-1)]),'spritegrid'));
  const choice=k=>root.locator('[data-vr="'+k+'"]');
  const timing=root.locator('[data-xs-field=first]');
  await timing.fill('3'); // A differs from the 4-frame shot already downloaded.
  await choice('start').tap();
  await timing.fill('6');
  const single=await file(at('write'));
  assert.equal((await readShot(new Blob([single.buffer]),'spritegrid')).alternate,undefined);
  const guarded=()=>page.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true})));
  assert.equal(await guarded(),true);
  const pairFile=await file(at('both'));
  const both=await readShot(new Blob([pairFile.buffer]),'spritegrid');
  assert.equal(both.settings.first,6);
  assert.equal(both.alternate.other.first,3);
  assert.equal(both.alternate.side,'B');
  assert.equal(await guarded(),false);
  await choice('A').tap();
  await timing.fill('5');
  assert.equal(await guarded(),true);
  await at('file').setInputFiles(pairFile);
  await at('scrub').waitFor();
  assert.equal(await at('samples').locator('canvas').count(),2);
  await at('scrub').fill('1');
  assert.equal(await timing.inputValue(),'5');
  await at('apply').tap();
  await at('review').waitFor({state:'hidden'});
  assert.equal(await timing.inputValue(),'6');
  await choice('A').tap();
  assert.equal(await timing.inputValue(),'3');
  assert.equal(await guarded(),false);
  assert.equal(requests.length,0);
  const [name,value]=cookie.split('=');
  await page.context().setOffline(false);
  await page.context().addCookies([{url:origin,name,value}]);
  await page.goto(origin+path+parent+'/exposure');
  await open();
  await root.locator('[data-xs-field=first]').fill('5');
  await at('file').setInputFiles(shot);
  await at('only').tap();
  await at('count').filter({hasText:'3'}).waitFor();
  assert.equal(await root.locator('[data-xs-field=first]').inputValue(),'5');
  await at('file').setInputFiles(shot);
  await at('apply').tap();
  await at('review').waitFor({state:'hidden'});
  assert.equal(await root.locator('[data-xs-field=first]').inputValue(),'4');
  const original=await appearance();
  await at('image').setInputFiles([blue,{...red,buffer:Buffer.alloc(54)}]);
  await at('message').filter({hasText:/image|picture|PNG/iu}).waitFor();
  assert.equal(await appearance(),original);
  assert.equal(await at('thumbs').locator('button').count(),2);
  const strip=await file(get('strip')),atlas=JSON.parse((await file(get('atlas'))).buffer.toString());
  assert.equal(strip.name,atlas.image);
  const colors=await page.evaluate(async bytes=>{
    const bitmap=await createImageBitmap(new Blob([Uint8Array.from(bytes)]));
    const canvas=document.createElement('canvas');
    canvas.width=bitmap.width;
    canvas.height=bitmap.height;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(bitmap,0,0);
    bitmap.close();
    return [0,15,canvas.width-16].map(x=>Array.from(ctx.getImageData(x,2,1,1).data));
  },Array.from(strip.buffer));
  assert.deepEqual(colors,[[255,0,0,255],[0,0,0,0],[0,0,255,255]]);
  const take=await unpack(new Blob([(await file(get('take'))).buffer]));
  assert.equal(take.pictures.length,2);
  assert.deepEqual(take.plan.rows.map(r=>r.hold),atlas.frames.map(f=>f.hold));
  assert.equal(requests.filter(r=>r.method()==='POST').length,0);
  await get('keep').tap();
  await get('open').waitFor();
  await at('later').tap();
  assert.ok(await get('keep').isEnabled());
  const before=page.url();
  const ed=k=>root.locator('[data-ed="'+k+'"]');
  assert.doesNotMatch(await get('facts').innerText(),/foreground|boot/u);
  await get('include').check();
  assert.match(await get('facts').innerText(),/2 of 2 foreground/u);
  await ed('open').tap();
  await ed('now').waitFor();
  assert.match(await ed('now').textContent(),/Private drawings/u);
  assert.ok(!await ed('counts').isChecked());
  await ed('counts').check();
  assert.match(await ed('line').textContent(),/2 of 2 foreground/u);
  await ed('goal').fill('Z'.repeat(390));
  assert.ok(await ed('save').isDisabled());
  await ed('goal').fill('Make it faster.');
  await ed('save').tap();
  await ed('status').locator('a').waitFor();
  assert.equal(page.url(),before);
  assert.equal(await ed('status').locator('a').getAttribute('target'),'_blank');
  await ed('cancel').tap();
  await get('save').tap();
  await get('notice').locator('a').waitFor();
  assert.equal(page.url(),before);
  for(const req of requests.filter(r=>r.method()==='POST'&&r.url().endsWith('exposure'))){
    const payload=JSON.parse(new URLSearchParams(req.postData()).get('data'));
    if(payload.kind==='edit-request')assert.match(payload.question,/Make it faster. 2 of 2 foreground/u);
    if(!payload.kind)assert.deepEqual(payload.layout,[2,1,0,0,0]);
    assert.doesNotMatch(JSON.stringify(payload),/private-|data:image|\.gbshot|artwork|pictures|tracks|canvas/iu);
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(s.missions.list(p,10).length,0);
  assert.deepEqual(errors,[]);
});

test('motion settings reject other sheets, payloads, extra fields and forged values',async()=>{
  for(const key of Object.keys(sheets)){
    const settings=initial(key);
    const file=motionFile(key,settings);
    assert.deepEqual(await readMotion(file,key),settings);
    await assert.rejects(readMotion(file,'another'),/belongs to/);
    const body=JSON.parse(await file.text());
    for(const other of [{...body,extra:true},{...body,edition:2},{...body,key:'constructor'},
      {...body,settings:{...settings,total:-1}},{...body,settings:{...settings,brief:'private'}}])
      await assert.rejects(readMotion(new Blob([JSON.stringify(other)]),key));
  }
  await assert.rejects(readMotion(new Blob([new Uint8Array(4097)]),'animecut'));
  await assert.rejects(readMotion(new Blob([new Uint8Array([255])]),'animecut'));
});

test('move an edited shot from a blank offline copy back into the Studio after an explicit comparison',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'gb-blank-motion-'));
  t.after(()=>rm(tmp,{recursive:true,force:true,maxRetries:3}));
  const {s,p,q,path,cookie,origin,send}=await host(t);
  const parent=s.workflows.save(p,save(plan('titlemove'))).id;
  const id=s.workflows.exposure.save(p,parent,packet('titlemove',{text:'PRIVATE BOX'})).id;
  const route=path+id+'/timing.html';
  assert.notEqual((await fetch(origin+route,{redirect:'manual'})).status,200);
  assert.notEqual((await send(route.replace(p,q))).status,200);
  assert.notEqual((await send(route+'?new=1')).status,200);
  assert.notEqual((await send(route,{data:'{}'})).status,200);
  const response=await send(route);
  assert.equal(response.status,200);
  assert.match(response.headers.get('content-disposition'),/attachment; filename="GameBrain-Motion.html"/);
  const html=await response.text();
  assert.doesNotMatch(html,/Unshared notes|PRIVATE BOX|fetch\(|\/studio\/projects|localStorage|XMLHttpRequest/);
  for(const text of [p,id,cookie.split('=')[1]])assert.ok(!html.includes(text));
  assert.ok(html.includes("default-src 'none'"));
  const dest=join(tmp,'editor.html');
  await writeFile(dest,html);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>app.close());
  const off=await app.newPage({viewport:{width:375,height:812},hasTouch:true,offline:true});
  const errors=[];
  off.on('pageerror',e=>errors.push(e.message));
  off.on('request',r=>{if(!r.url().startsWith('file:')&&!r.url().startsWith('blob:'))errors.push(r.url());});
  await off.goto(pathToFileURL(dest).href);
  const target=off.locator('[data-exposure]:visible');
  for(const key of [...Object.keys(sheets).filter(k=>k!=='titlemove'),'titlemove']){
    await off.locator('[data-choice='+key+']').click();
    assert.equal(await target.getAttribute('id'),'sheet-'+key);
    await target.locator('[data-rl=next]').click();
    assert.ok(await off.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await target.locator('[data-vr=start]').click();
  const text='Noon <i> & night';
  await target.locator('[data-xs-field=text]').fill(text);
  await off.locator('[data-choice=animecut]').click();
  await off.locator('[data-choice=titlemove]').click();
  assert.equal(await target.locator('[data-xs-field=text]').inputValue(),text);
  const diff=target.locator('[data-vr=rows]');
  assert.ok((await diff.innerText()).includes(text));
  assert.equal(await diff.locator('i').count(),0);
  await target.locator('[data-see=A]').tap();
  assert.notEqual(await target.locator('[data-xs-field=text]').inputValue(),text);
  await target.locator('[data-see=B]').tap();
  const saved=off.waitForEvent('download');
  await target.locator('[data-rl=motion]').click();
  const file=await saved;
  assert.equal(file.suggestedFilename(),'titlemove.gbmotion');
  const source=await file.path();
  assert.equal((await readMotion(new Blob([await readFile(source)]),'titlemove')).text,text);
  const live=await app.newPage();
  const [name,value]=cookie.split('=');
  await live.context().addCookies([{url:origin,name,value}]);
  live.on('pageerror',e=>errors.push(e.message));
  live.on('dialog',d=>d.accept());
  await live.goto(origin+path+id+'/exposure');
  const get=k=>live.locator('[data-rl="'+k+'"]'),copy=live.locator('[data-xs-field=text]');
  await get('file').setInputFiles(source);
  await get('compare').waitFor();
  assert.equal(await copy.inputValue(),'PRIVATE BOX');
  assert.ok((await get('changes').innerText()).includes(text));
  assert.equal(await get('changes').locator('i').count(),0);
  await get('cancel').click();
  assert.equal(await copy.inputValue(),'PRIVATE BOX');
  await get('file').setInputFiles(source);
  await get('apply').click();
  assert.equal(await copy.inputValue(),text);
  assert.ok(await get('save').isDisabled());
  await get('replace').check();
  await get('save').click();
  await live.waitForURL(url=>/\/workspace\/[a-f0-9-]{36}$/u.test(url.pathname));
  const next=new URL(live.url()).pathname.split('/').at(-1);
  assert.equal(s.workflows.exposure.inspect(p,next).saved.settings.text,text);
  assert.equal(s.workflows.exposure.inspect(p,id).saved.settings.text,'PRIVATE BOX');
  assert.equal(s.missions.list(p,10).length,0);
  assert.deepEqual(errors,[]);
});
