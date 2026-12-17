import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdir, mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';

const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const cli = fileURLToPath(new URL('../ops/studio-recovery.mjs',import.meta.url));
const keeper = 'The keeper counts boats by sound. The windows are painted shut.';
const make = (store,media='film')=>store.createProject({media,title:'Night watch',creator:'Harbor',description:'Count the arrivals.'});
const decide = (store,id,more={})=>store.projectDecisions.record(id,{id:randomUUID(),outcome:'accepted',
  title:'The glass',direction:keeper,rationale:'Private planning rationale.',...more});
const form = (decision,version=0,more={})=>({version:String(version),requestId:randomUUID(),entry:'',decision,
  action:'keep',topic:'world',medium:'both',where:'project',...more});
function sequence(store,project) {
  const id=store.storyboards.create(project,{requestId:randomUUID(),title:'The wait',intent:'Count by sound.',format:'landscape'});
  const ids=[randomUUID(),randomUUID()];
  for(const [index,shot] of ids.entries()) store.storyboards.update(project,id,'add',shot,{
    expected:String(index+1), title:'The clock',picture:'The hand crosses the same scratch.',notes:'Tick'});
  return {id,ids,keys:ids.map(shot=>'board/'+id+'/3/'+shot)};
}

test('only chosen, current decisions enter a particular project, medium and placement', t=>{
  const store=openStudio(':memory:');
  t.after(()=>store.close());
  const project=make(store), other=make(store,'game');
  const decision=decide(store,project);
  const no=decide(store,project,{outcome:'rejected'});
  const foreign=decide(store,other);
  const book=store.storyBible;
  const board=sequence(store,project);
  const outside=sequence(store,other);
  const keep=fields=>book.save(project,fields);
  assert.deepEqual(book.read(project).facts,[]);
  assert.deepEqual(book.page(project).decisions.map(d=>d.decision_id),[decision]);
  for(const bad of [{decision:no},{decision:foreign},{medium:'watch'},{topic:'unknown'},{where:'branch',name:'  '},
    {where:'scene',name:'x'.repeat(81)},{where:outside.keys[1]},{where:board.keys[1].replace('/3/','/2/')},
    {where:board.keys[0]+'/more'},{where:'revision/'+randomUUID()},{entry:randomUUID()},{version:'00'}]) {
    assert.throws(()=>keep(form(decision,0,bad)));
  }
  const first=form(decision,0,{where:board.keys[1],medium:'film',topic:'appearance'});
  assert.equal(keep(first),1);
  assert.equal(keep(first),1);
  assert.throws(()=>keep({...first,where:board.keys[0]}),/changed/u);
  assert.throws(()=>keep(form(decision)),/changed/u);
  assert.throws(()=>keep({...first,requestId:randomUUID(),version:'1'}),/already/u);
  assert.throws(()=>book.read(other,1));
  const copy=book.read(project,1).facts[0];
  assert.equal(copy.place.key,board.keys[1]);
  assert.match(copy.place.label,/v3 · Shot 2/u);
  assert.match(copy.place.stamp,/^[a-f0-9]{64}$/u);
  store.storyboards.update(project,board.id,'up',board.ids[1],{expected:'3'});
  assert.equal(book.page(project,{focus:board.keys[1]}).destinations.at(-1)[0],board.keys[1]);
  assert.deepEqual(book.read(project).facts[0],copy);
  const sibling=form(decision,1,{medium:'film',where:board.keys[0]});
  assert.equal(keep(sibling),2);
  assert.equal(book.read(project).facts.length,2);
  assert.equal(keep(form(decision,2,{entry:first.requestId,medium:'play',where:'branch',name:'Take the oars'})),3);
  assert.deepEqual(book.read(project,1).facts,[copy]);
  assert.equal(book.read(project).facts[0].place.label,'Take the oars');
  const retire={requestId:randomUUID(),version:'3',action:'retire',entry:sibling.requestId};
  assert.equal(keep(retire),4);
  assert.equal(keep(retire),4);
  assert.equal(keep(first),1);
  assert.deepEqual(book.read(project).facts.map(f=>f.id),[first.requestId]);
  const next=decide(store,project,{supersedes:decision,direction:'The panes have been removed.'});
  const latest=book.read(project);
  assert.equal(latest.facts[0].direction,keeper);
  assert.equal(latest.facts[0].replacedBy,next);
  assert.equal(latest.facts.length,1);
  assert.throws(()=>keep(form(decision,4)));
  assert.throws(()=>book.page(project,{edit:first.requestId}));
  assert.equal(keep({...retire,requestId:randomUUID(),version:'4',entry:first.requestId}),5);
  assert.deepEqual(book.read(project).facts,[]);
  assert.deepEqual(book.read(other).facts,[]);
  assert.throws(()=>book.page(project,{v:'9999'}));
  assert.throws(()=>book.page(project,{v:'0'}));
});

test('an upgrade and a relocated cold restore preserve decisions and every selected scope',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gamebrain-story-book-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const home=join(root,'source'),archive=join(root,'backup'),relocated=join(root,'restore');
  await mkdir(home);
  const file=join(home,'studio.sqlite');
  let studio=openStudio(file);
  const project=make(studio,'game');
  const decision=decide(studio,project);
  const first=studio.addRevision(project,{label:'Blue shore',destination:'browser',url:'https://example.com/blue',notes:'Trial'});
  studio.close();
  const before=new DatabaseSync(file);
  try { before.exec('DROP TABLE story_change; DROP TABLE story_bible_change; PRAGMA user_version = 110;'); } finally { before.close(); }
  studio=openStudio(file);
  let expected;
  try {
    assert.deepEqual(studio.storyBible.read(project).facts,[]);
    assert.equal(studio.projectDecisions.context(project)[0].direction,keeper);
    studio.storyBible.save(project,form(decision,0,{where:'revision/'+first,medium:'play'}));
    studio.storyBible.save(project,form(decision,1,{where:'scene',name:'Pilot house',medium:'film'}));
    expected=studio.storyBible.read(project);
  } finally { studio.close(); }
  const run=(...args)=>promisify(execFile)(process.execPath,[cli,...args],{timeout:20000});
  await run('backup',home,archive);
  await run('verify',archive);
  await run('restore',archive,relocated);
  const restored=join(relocated,'studio.sqlite');
  studio=openStudio(restored);
  try {
    assert.deepEqual(studio.storyBible.read(project),expected);
    assert.equal(studio.storyBible.read(project,1).facts[0].place.key,'revision/'+first);
  } finally { studio.close(); }
  const after=new DatabaseSync(restored);
  try {
    assert.equal(after.prepare('PRAGMA user_version').get().user_version,studioSchemaVersion);
    assert.deepEqual(after.prepare('PRAGMA foreign_key_check').all(),[]);
  } finally { after.close(); }
});

test('the private Studio can keep a decision on one specific shot and return to its history',async t=>{
  const store=openStudio(':memory:');
  const project=make(store), other=make(store,'game');
  const key=randomUUID();
  const app=createStudioServer({store,runner:{},accessKey:key}).listen(0,'127.0.0.1');
  let browser;
  t.after(async()=>{
    await browser?.close();
    await new Promise(done=>{app.close(done);app.closeAllConnections();});
    store.close();
  });
  await once(app,'listening');
  const origin='http://127.0.0.1:'+app.address().port;
  let cookie='';
  const send=(path,body,guest=false)=>fetch(origin+path,{method:body?'POST':'GET',redirect:'manual',
    headers:{Origin:origin,Cookie:guest?'':cookie},body:body?new URLSearchParams(body):undefined});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  const base='/studio/projects/'+project,book=base+'/bible';
  assert.equal((await send(book,null,true)).status,303);
  assert.equal((await send(book,{},true)).status,401);
  assert.equal((await send(book+'?edit=bad')).status,404);
  assert.equal((await send(book+'?v=1&v=2')).status,400);
  assert.match(await (await send(book)).text(),/Start with one fact/u);
  const old=decide(store,project);
  const title='Hand signal <img src=x onerror=alert(1)>';
  const secret=decide(store,other,{title:'Foreign rule'});
  const rejected=decide(store,project,{title:'Ignore at night',outcome:'rejected'});
  for (let i=0;i<26;i++) decide(store,project,{title:'Later rule '+i,direction:'Watch '+i+'.'});
  const current=decide(store,project,{title,direction:'The keeper signals port with her left hand.'});
  const target=sequence(store,project);
  const shot=base+'/content/storyboards/'+target.id+'/3';
  const focus=book+'?focus='+target.keys[1]+'#choose';
  assert.ok((await (await send(shot)).text()).includes(focus));
  assert.equal((await send(book+'?decision='+old)).status,200);
  assert.equal((await send(book+'?decision='+secret)).status,409);
  assert.equal((await send(book+'?decision='+rejected)).status,409);
  assert.equal((await send(base+'/decisions?saved='+secret)).status,404);
  const screen=await (await send(book)).text();
  assert.doesNotMatch(screen,/Foreign rule|Ignore at night|<img src=x|Private planning rationale/u);
  assert.ok(screen.includes('Hand signal &lt;img'));
  const fields=form(old);
  assert.equal((await send(book,{...fields,notAccepted:'1'})).status,400);
  const posted=await send(book,fields);
  assert.equal(posted.status,303);
  assert.equal(posted.headers.get('location'),book+'?v=1#fact-'+fields.requestId);
  assert.equal((await send(book,fields)).headers.get('location'),posted.headers.get('location'));
  assert.equal((await send(book,form(current))).status,409);
  assert.equal((await send(book.replace(project,other),form(old))).status,409);
  assert.match(await (await send(base+'/decisions?saved='+old)).text(),/The glass/u);
  if(!chrome) return;
  const {chromium}=await import('playwright-core');
  browser=await chromium.launch({executablePath:chrome});
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(5500);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:origin}]);
  await page.goto(origin+shot);
  await page.getByRole('link',{name:'Add a story fact for this shot'}).nth(1).tap();
  await page.waitForURL(origin+focus);
  const edit=page.locator('[data-story-editor]');
  const input=key=>edit.locator('[name="'+key+'"]');
  assert.equal(await input('where').inputValue(),target.keys[1]);
  await input('decision').selectOption(current);
  assert.match(await edit.locator('[data-story-preview]').innerText(),/left hand/u);
  await input('topic').selectOption('character');
  await input('medium').selectOption('film');
  await input('where').selectOption('branch');
  await input('name').fill('Dawn');
  await input('where').selectOption(target.keys[1]);
  assert.ok(await input('name').isDisabled());
  await edit.getByRole('button',{name:'Keep this fact'}).tap();
  await page.waitForURL(url=>url.pathname===book && url.search==='?v=2');
  const pinned=store.storyBible.read(project).facts[0];
  const card=page.locator('#fact-'+pinned.id);
  assert.equal(pinned.place.key,target.keys[1]);
  assert.equal(await card.getByRole('link',{name:/Shot 2/u}).getAttribute('href'),shot+'#shot-'+target.ids[1]);
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:812});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(width));
  }
  const filters=page.locator('.book-filter');
  const search=filters.getByRole('searchbox');
  await search.fill('shot 2 signal');
  assert.ok(await card.isVisible());
  assert.equal(await page.locator('#fact-count').innerText(),'1 of 2');
  await filters.getByRole('combobox').selectOption('play');
  assert.ok(await card.isHidden());
  assert.ok(await page.locator('#no-matches').isVisible());
  await search.clear();
  assert.equal(await page.locator('#fact-count').innerText(),'1 of 2');
  await filters.getByRole('button',{name:'Clear'}).tap();
  assert.equal(await page.locator('#fact-count').innerText(),'2');
  assert.ok(await card.isVisible());
  await card.getByRole('link',{name:'Change scope'}).tap();
  await page.waitForURL(origin+book+'?edit='+pinned.id+'#choose');
  await input('medium').selectOption('both');
  await edit.getByRole('button',{name:'Save new scope'}).tap();
  await page.waitForURL(url=>url.pathname===book && url.search==='?v=3');
  assert.equal(store.storyBible.read(project).facts[0].medium,'both');
  await page.getByRole('link',{name:'Previous version'}).tap();
  assert.equal(await page.locator('[data-story-editor]').count(),0);
  assert.match(await card.innerText(),/Film only/u);
  await page.locator('#fact-'+fields.requestId).getByRole('link',{name:'Source decision'}).tap();
  await page.waitForURL(origin+base+'/decisions?saved='+old+'#decision-'+old);
  assert.match(await page.locator('#decision-'+old).innerText(),/The glass/u);
  decide(store,project,{supersedes:current,title:'Port changed',direction:'She signals with the other hand.'});
  await page.goto(origin+book);
  assert.match(await card.innerText(),/Needs review/u);
  assert.equal(await card.getByRole('link',{name:'Change scope'}).count(),0);
  await card.getByText('Retire this entry').tap();
  await card.getByRole('button',{name:'Retire from the bible'}).tap();
  await page.waitForURL(origin+book+'?v=4#changes');
  assert.equal(await card.count(),0);
  assert.equal(store.storyBible.read(project,2).facts[0].direction,'The keeper signals port with her left hand.');
  assert.deepEqual(errors,[]);
});
