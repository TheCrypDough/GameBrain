import assert from 'node:assert/strict';
import {request} from 'node:http';
import {randomUUID} from 'node:crypto';
import {readingCopy} from '../src/manuscript/reading-copy.mjs';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';

function publish(store,p,label='First edition'){
  const v=store.addRevision(p,{label,destination:'external',url:'https://example.test/work',notes:'Private release notes.'});
  store.review(p,v,{decision:'accepted',reviewer:'Reviewer',evidence:'Private findings.'});
  return store.publish(p,v);
}

function setup(store){
  const creator='Bay Crossing Studio';
  const project=(title,media,by=creator)=>store.createProject({title,media,creator:by,description:'An island in winter.'});
  const release=p=>publish(store,p);
  const game=project('Signal Keeper','game'),film=project('After the Squall','film');
  const id=store.creators.byName(creator).id;
  const edit='/studio/creators/'+id,base=edit+'/worlds';
  const release1=release(film),release2=release(game);
  const draft={intent:'save',title:'The Last Crossing',invitation:'The ferry left an hour ago. Who is signalling from the island?',
    release1,note1:'Follow the storm across the bay.',release2,note2:'Take the night shift and get everyone home.'};
  return {project,release,game,film,id,edit,base,draft};
}

test('story worlds preserve an explicit edition, pause for replacement and respect withdrawal across restart',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-world-')),file=join(root,'studio.sqlite');
  let store=openStudio(file);
  t.after(async()=>{store?.close();await rm(root,{force:true,recursive:true})});
  const {id,draft,project,release,film}=setup(store);
  const third=release(project('A signal at sunset','content'));
  const unrelated=release(project('Another shore','game','Distant studio'));
  const unreleased=project('Private film','film');
  store.close();store=null;
  const db=new DatabaseSync(file);
  db.exec('DROP TABLE world_reading;DROP TABLE story_world_version;DROP TABLE story_world;PRAGMA user_version=280');
  db.close();
  store=openStudio(file);
  const save=values=>store.worlds.change(id,null,{...draft,...values});
  assert.throws(()=>save({release2:draft.release1}),/different release/);
  assert.throws(()=>save({release1:unrelated}),/no longer current/);
  assert.throws(()=>save({release1:unreleased}),/no longer current/);
  assert.throws(()=>save({note3:'Lost part'}),/Release 3/);
  assert.equal(store.worlds.studio(id).worlds.length,0);
  const w=save({release3:third,note3:'One more light.'});
  const open=()=>store.worlds.studio(id,w),show=()=>store.worlds.public(w);
  const change=(intent,values={})=>store.worlds.change(id,w,{guard:open().row.guard,intent,...values});
  assert.throws(show,/not found/);
  assert.throws(()=>change('publish',{confirm:'2'}),/confirm/);
  const first=open().row.guard;
  change('publish',{confirm:'1'});
  assert.throws(()=>change('hide',{guard:first}),/world changed/);
  assert.deepEqual(show().entries.map(x=>x.work.media),['film','game','content']);
  assert.throws(()=>store.worlds.studio(store.creators.byName('Distant studio').id,w),/not found/);
  change('save',{...draft,title:'Untold crossings'});
  assert.equal(show().title,draft.title);
  assert.equal(open().row.live,1);
  store.close();store=null;store=openStudio(file);
  assert.equal(open().saved.title,'Untold crossings');
  assert.equal(show().title,draft.title);
  const replacement=publish(store,film,'Directors cut');
  assert.throws(show,/not found/);
  assert.equal(open().saved.ready,false);
  assert.equal(open().live.size,0);
  assert.throws(()=>change('publish',{confirm:'2'}),/no longer current/);
  change('save',{...draft,release1:replacement});
  assert.throws(show,/not found/);
  change('publish',{confirm:'3'});
  assert.equal(show().entries[0].work.revision,'Directors cut');
  store.withdraw(film,replacement);
  assert.throws(show,/not found/);
  assert.equal(store.worlds.links(id).length,0);
  change('hide');
  assert.equal(open().row.live,null);
});

test('signing out before the last byte prevents publication',{timeout:10000},async t=>{
  const store=openStudio(':memory:'),key='private-world-interrupt-fixture';
  const server=createStudioServer({store,accessKey:key}).listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close();store.close()});
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const {id,draft,base}=setup(store);
  const w=store.worlds.change(id,null,draft);
  const {guard}=store.worlds.studio(id,w).row;
  const auth=await fetch(origin+'/studio/sign-in',{method:'POST',redirect:'manual',headers:{origin},body:new URLSearchParams({key})});
  const headers={origin,cookie:auth.headers.get('set-cookie').split(';')[0],'content-type':'application/x-www-form-urlencoded'};
  const started=once(server,'request');
  const req=request(origin+base+'/'+w,{method:'POST',headers});
  const finished=once(req,'response');
  req.write('intent=publish&guard='+guard+'&confirm=');
  await started;
  const out=await fetch(origin+'/studio/sign-out',{headers,method:'POST',redirect:'manual'});
  assert.equal(out.status,303);
  req.end('1');
  const [res]=await finished;
  res.resume();
  assert.equal(res.statusCode,401);
  assert.equal(store.worlds.studio(id,w).row.live,null);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
function saveBook(store,p){
  const body='The bell struck once. No boat appeared.\n\nOn the far pier, a light answered. Two short flashes. A pause. Then a third.\n\nPrivate ending.';
  const book=store.manuscript;
  const chapter=book.save(p,{id:randomUUID(),parent:null,title:'Private chapter title',body});
  const input={title:'Private working title',byline:'Private legal name',language:'en',selection:JSON.stringify([chapter.id])};
  const review=readingCopy(book,p,input).review;
  const edition=book.editions.keep(p,{...input,review});
  const reading={intent:'attach',edition,revision:chapter.id,passage:body.split('\n\n')[1],heading:'The far pier',credit:'M. Gale'};
  return {reading,chapter,book};
}

test('a reading needs its own decision and belongs to the exact version shown to the visitor',t=>{
  const store=openStudio(':memory:');
  t.after(()=>store.close());
  const {id,draft,project}=setup(store);
  const p=project('Private project','content');
  const {reading,chapter,book}=saveBook(store,p);
  const foreign=saveBook(store,project('Second book','content','Other credit'));
  const w=store.worlds.change(id,null,draft);
  const open=()=>store.worlds.studio(id,w);
  const change=input=>store.worlds.change(id,w,{guard:open().row.guard,...input});
  const show=()=>store.worlds.public(w).reading;
  change({intent:'publish',confirm:'1'});
  assert.throws(()=>change(foreign.reading),/saved under this creator/);
  assert.throws(()=>change({...reading,revision:foreign.chapter.id}),/chapter from this edition/);
  assert.throws(()=>change({...reading,passage:'Read an invented line.'}),/exact passage/);
  assert.throws(()=>change({...reading,passage:'A'.repeat(4001)}),/4,000|4000/);
  assert.equal(open().row.latest,1);
  change(reading);
  assert.equal(show(),undefined);
  assert.throws(()=>change({intent:'publish',confirm:'2'}),/reading/);
  assert.throws(()=>change({intent:'publish',confirm:'2',allowReading:'1'}),/reading/);
  change({intent:'publish',confirm:'2',allowReading:'2'});
  assert.deepEqual({...show()},{heading:reading.heading,credit:reading.credit,language:'en',direction:'ltr',passage:reading.passage});
  book.save(p,{id:randomUUID(),parent:chapter.id,title:'Later chapter',body:'A different light.'});
  change({...draft,invitation:'New invitation'});
  assert.equal(open().saved.reading.passage,reading.passage);
  assert.throws(()=>change({intent:'publish',confirm:'3'}),/reading/);
  change({intent:'remove'});
  assert.equal(open().saved.reading,undefined);
  assert.equal(show().passage,reading.passage);
  change({intent:'publish',confirm:'4'});
  assert.equal(show(),undefined);
  assert.equal(book.editions.open(p,reading.edition).copy.chapters[0].body,chapter.body);
});

test('select a passage on a phone, publish the excerpt and read it without any private book context',{skip:!chrome},async t=>{
  const store=openStudio(':memory:');
  const key='fixture-readings-studio-private-key';
  const server=createStudioServer({store,accessKey:key}).listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close();store.close()});
  await once(server,'listening');
  const {id,draft,base,project}=setup(store);
  const p=project('Private book','content');
  const {reading,chapter}=saveBook(store,p);
  const w=store.worlds.change(id,null,draft);
  const origin='http://127.0.0.1:'+server.address().port;
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  const visitor=await browser.newPage({viewport:{width:320,height:820},hasTouch:true});
  const errors=[];
  for(const tab of [page,visitor]){
    tab.setDefaultTimeout(8000);
    tab.on('pageerror',err=>errors.push(err.message));
  }
  const button=name=>page.getByRole('button',{name,exact:true});
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key}});
  const edit=origin+base+'/'+w;
  await page.goto(edit);
  await page.getByText('Add a reading',{exact:true}).tap();
  await page.getByText('Private working title',{exact:true}).tap();
  await page.getByText('Private chapter title',{exact:true}).tap();
  const field=page.locator('[name=passage]');
  await page.locator('[data-tools]').waitFor();
  await button('Try opening paragraph').tap();
  assert.match(await field.inputValue(),/^The bell/);
  await page.locator('[data-source]').evaluate((x,part)=>{
    const first=x.value.indexOf(part);
    x.focus();
    x.setSelectionRange(first,first+part.length);
  },reading.passage);
  await button('Use selection').tap();
  assert.equal(await field.inputValue(),reading.passage);
  await page.locator('[name=heading]').fill(reading.heading);
  await page.locator('[name=credit]').fill(reading.credit);
  assert.ok(await page.evaluate(()=>innerWidth>=document.documentElement.scrollWidth));
  await button('Save reading in preview').tap();
  await page.locator('.world-reading[open]').waitFor();
  assert.equal((await visitor.goto(origin+'/worlds/'+w)).status(),404);
  await page.locator('[name=confirm]').check();
  await button('Publish world').tap();
  assert.equal(store.worlds.studio(id,w).row.live,null);
  await page.locator('[name=allowReading]').check();
  await button('Publish world').tap();
  await button('Hide public world').waitFor();
  await visitor.goto(origin+'/worlds/'+w);
  await visitor.locator('.world-reading summary').tap();
  assert.match(await visitor.locator('.world-reading article').innerText(),/M\. Gale/);
  const html=await visitor.content();
  assert.ok(html.includes(reading.passage));
  for(const secret of [reading.edition,p,chapter.id,'Private','The bell struck','name="passage"','allowReading'])
    assert.ok(!html.includes(secret),secret);
  assert.ok(await visitor.evaluate(()=>innerWidth>=document.documentElement.scrollWidth));
  await button('Remove from preview').tap();
  await page.getByText('Private preview · version 3').waitFor();
  assert.equal(await page.locator('.world-reading').count(),0);
  assert.deepEqual(errors,[]);
});

test('a phone previews a world privately and a visitor follows both releases until moderation pauses it',{skip:!chrome},async t=>{
  const store=openStudio(':memory:');
  t.after(()=>store.close());
  const {id,edit,base,draft}=setup(store);
  const key='fixture-world-studio-private-key';
  const server=createStudioServer({store,accessKey:key}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const phone={viewport:{width:375,height:812},hasTouch:true};
  const page=await browser.newPage(phone),visitor=await browser.newPage(phone);
  const errors=[];
  for(const tab of [page,visitor]){
    tab.setDefaultTimeout(7000);
    tab.on('pageerror',err=>errors.push(err.message));
  }
  const safe=async tab=>assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const at=path=>visitor.goto(origin+path);
  await at(base);assert.match(visitor.url(),/studio\/sign-in/);
  assert.equal((await visitor.request.post(origin+base,{headers:{origin},form:draft})).status(),401);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key}});
  assert.equal((await page.request.post(origin+base,{headers:{origin:'https://another.example.test'},form:draft})).status(),403);
  await page.goto(origin+edit);
  await page.getByText('Story worlds',{exact:true}).tap();
  await page.waitForURL(origin+base);
  await safe(page);
  for(const [name,value] of Object.entries(draft)){
    const field=page.locator('[name='+name+']');
    if(name.startsWith('release'))await field.selectOption(value);
    else if(name!=='intent')await field.fill(value);
  }
  const button=name=>page.getByRole('button',{name,exact:true});
  await button('Save private preview').tap();
  await page.getByText('Private preview · version 1').waitFor();
  await safe(page);
  const w=store.worlds.studio(id).worlds[0].id;
  const path='/worlds/'+w;
  assert.equal((await at(path)).status(),404);
  await at('/creators/'+id);
  assert.equal(await visitor.locator('.world-links').count(),0);
  const publish=async()=>{
    await page.locator('[name=confirm]').check();
    await button('Publish world').tap();
    await button('Hide public world').waitFor();
  };
  await publish();
  await at('/creators/'+id);
  await visitor.locator('a[href="'+path+'"]').tap();
  const pieces=visitor.locator('.world-piece');
  await pieces.first().waitFor();
  await safe(visitor);
  assert.equal(visitor.url(),origin+path);
  assert.deepEqual(await pieces.locator('h2').allTextContents(),['After the Squall','Signal Keeper']);
  assert.doesNotMatch(await visitor.content(),/Private findings|Private release|name="guard"|name="confirm"/);
  assert.equal(await visitor.locator('.world-share input').inputValue(),origin+path);
  for(const [i,release] of [draft.release1,draft.release2].entries()){
    await pieces.nth(i).tap();
    await visitor.waitForURL(origin+'/releases/'+release);
    await visitor.locator('a[href="'+path+'"]').tap();
    await visitor.waitForURL(origin+path);
  }
  await button('Hide public world').tap();
  await button('Publish world').waitFor();
  assert.equal((await at(path)).status(),404);
  assert.equal((await at('/releases/'+draft.release2)).status(),200);
  await publish();
  const joined=await visitor.request.post(origin+'/community/join',{headers:{origin},form:{
    handle:'wave-reader',password:'Unique fixture passphrase',returnTo:'/community'}});
  assert.equal(joined.ok(),true);
  const token=(await visitor.context().cookies()).map(x=>x.name+'='+x.value).join('; ');
  const viewer=store.community.viewer(origin,token);
  store.moderation.fileReport(draft.release1,viewer.id,{category:'rights',details:'Fixture report.'});
  const [report]=store.moderation.dashboard().pending.rows;
  store.moderation.decide(report.id,{action:'hold',note:'Check the film.'});
  assert.equal((await at(path)).status(),404);
  await at('/releases/'+draft.release2);
  assert.doesNotMatch(await visitor.content(),/The Last Crossing/);
  assert.deepEqual(errors,[]);
});
