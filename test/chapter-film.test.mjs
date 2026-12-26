import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';

const project={title:'Cloud line',creator:'Studio',media:'film',description:'A crossing at daybreak.'};
const excerpt='Two cabs arrive. One carries the mountain.';
const film=()=>({id:uuid(),title:'The ascent',intent:'Turn a familiar view upside down.',format:'portrait',
  name1:'Station',picture1:'A cable cuts across the clouds.',notes1:'Rain.',frames1:'48',
  name2:'Cab',picture2:'A glacier glints behind glass.',notes2:'',frames2:'72',
  name3:'Station',picture3:'A cable cuts across the clouds.',notes3:'Silence.',frames3:'36'});
const status=n=>e=>e.status===n;
function seed(studio){
  const p=studio.createProject(project),q=studio.createProject(project);
  const book=studio.manuscript,films=studio.chapterFilms,boards=studio.storyboards;
  const v=book.save(p,{id:uuid(),parent:null,title:'Never in the film',body:'Private chapter only 🏔️.\r\n\r\n'+excerpt+'\n\n'+excerpt});
  const approval={id:uuid(),prior:null,revision:v.id,action:'approve'};
  book.decide(p,approval);
  const start=v.body.lastIndexOf(excerpt),pin={decision:approval.id,start,end:start+excerpt.length};
  return {studio,p,q,book,films,boards,v,pin,approval};
}
function setup(t){
  const studio=openStudio(':memory:');
  t.after(()=>studio.close());
  return seed(studio);
}

test('a private linear storyboard keeps an exact source and clock only on v1 through a retry, a reorder and reapproval',t=>{
  const {p,q,book,films,boards,v,pin,approval,studio}=setup(t),fields=film();
  const id=films.save(p,v.id,pin,fields);
  assert.equal(id,fields.id);
  const original=boards.get(p,id);
  assert.equal(original.version,1);
  assert.equal(original.format,'portrait');
  assert.equal(new Set(original.shots.map(s=>s.id)).size,3);
  assert.equal(original.shots[1].notes,'');
  assert.doesNotMatch(JSON.stringify(original),/chapter|mountain|decision|Never|frames|approval/u);
  assert.equal(studio.directorTiming(p,original),undefined);
  assert.deepEqual(book.takes(p,v.id),[]);
  assert.equal(films.list(p,v.id)[0].id,id);
  const origin=films.origin(p,id,1);
  assert.equal(origin.revision,v.id);
  assert.equal(origin.start,pin.start);
  assert.equal(origin.end,pin.end);
  assert.equal(origin.changed,false);
  assert.deepEqual(origin.frames,[48,72,36]);
  assert.equal(films.origin(q,id,1),null);
  assert.deepEqual(films.list(q,v.id),[]);
  assert.throws(()=>films.save(q,v.id,pin,fields),status(404));
  assert.throws(()=>films.save(p,uuid(),pin,film()),status(409));
  for(const change of [{frames3:'72'},{picture3:'A bird.'},{intent:'The valley.'},{notes1:''},{format:'landscape'}])
    assert.throws(()=>films.save(p,v.id,pin,{...fields,...change}),status(409));
  const first=v.body.indexOf(excerpt);
  assert.throws(()=>films.save(p,v.id,{...pin,start:first,end:first+excerpt.length},fields),status(409));
  const next=boards.update(p,id,'up',original.shots[2].id,{expected:'1'});
  assert.equal(next,2);
  assert.equal(films.save(p,v.id,pin,fields),id);
  assert.equal(boards.get(p,id).shots[1].id,original.shots[2].id);
  assert.equal(films.origin(p,id,2).frames,undefined);
  assert.deepEqual(films.origin(p,id,1),origin);
  assert.equal(films.list(p,v.id)[0].version,2);
  const stop={...approval,id:uuid(),prior:pin.decision,action:'withdraw'};
  book.decide(p,stop);
  assert.throws(()=>films.save(p,v.id,pin,film()),status(409));
  assert.equal(films.origin(p,id,1).changed,true);
  book.decide(p,{...approval,id:uuid(),prior:stop.id});
  assert.equal(films.origin(p,id,1).changed,true);
  assert.equal(films.list(p,v.id)[0].changed,true);
  assert.throws(()=>films.save(p,v.id,pin,film()),status(409));
  assert.deepEqual(boards.get(p,id,1),original);
  assert.equal(book.open(p,v.id).body,v.body);
});

test('bad timings, forged prose, wrong board ownership and truncated characters cannot leave orphan boards',t=>{
  const {p,q,book,boards,films,v,pin}=setup(t);
  const other=seed({createProject:()=>q,manuscript:book}).pin;
  const fields=film();
  for(const bad of ['0','-1','1.5','12x','1441','01','1e2',' ','Infinity',24,null]){
    assert.throws(()=>films.save(p,v.id,pin,{...fields,frames2:bad}),status(400));
  }
  for(const change of [{id:'bad'},{title:' '},{format:'wide'},{name3:'a'.repeat(81)},{intent:'a'.repeat(1401)},
    {picture1:' '},{picture2:'a'.repeat(381)},{notes1:'a'.repeat(241)},{notes2:'a\u0000'},{prose:'Private text'},{notes2:{}},{frames1:undefined}])
    assert.throws(()=>films.save(p,v.id,pin,{...fields,...change}),status(400));
  assert.throws(()=>films.save(p,v.id,{...pin,start:v.body.indexOf('🏔')+1},fields),status(400));
  assert.throws(()=>boards.get(p,fields.id),status(404));
  assert.deepEqual(films.list(p,v.id),[]);
  for(const length of ['1','1440']){
    const short=film();
    const id=films.save(p,v.id,pin,{...short,frames1:length,frames2:length,frames3:length});
    assert.deepEqual(films.origin(p,id,1).frames,[+length,+length,+length]);
    assert.throws(()=>films.save(q,book.passage(q,other).revision,other,short),status(409));
  }
});

test('schema 161 upgrades a populated chapter and a previously unrelated storyboard without inferring a link',t=>{
  const dir=mkdtempSync(join(tmpdir(),'gb-film-chapter-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  const path=join(dir,'studio.sqlite');
  const first=openStudio(path),{p,films,v,pin}=seed(first);
  const previous=films.save(p,v.id,pin,film());
  first.close();
  const old=new DatabaseSync(path);
  try{old.exec('DROP TABLE chapter_storyboard; PRAGMA user_version=161;')}finally{old.close()}
  const next=openStudio(path);
  const fields=film();
  try{
    assert.deepEqual(next.chapterFilms.list(p,v.id),[]);
    assert.equal(next.chapterFilms.origin(p,previous,1),null);
    assert.throws(()=>next.chapterFilms.save(p,v.id,pin,{...fields,id:previous}),status(409));
    assert.equal(next.chapterFilms.save(p,v.id,pin,fields),fields.id);
  }finally{next.close()}
  const last=openStudio(path);
  try{
    assert.equal(last.chapterFilms.origin(p,fields.id,1).start,pin.start);
    assert.equal(last.storyboards.get(p,previous).title,fields.title);
    assert.equal(last.manuscript.open(p,v.id).body,v.body);
  }finally{last.close()}
  const check=new DatabaseSync(path,{readOnly:true});
  try{
    assert.equal(check.prepare('PRAGMA user_version').get().user_version,studioSchemaVersion);
    assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{check.close()}
});

async function host(t){
  const ctx=setup(t),key=uuid();
  const server=createStudioServer({store:ctx.studio,accessKey:key,runner:{}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{const end=once(server,'close');server.close();server.closeAllConnections();await end});
  const origin='http://127.0.0.1:'+server.address().port,root='/studio/projects/'+ctx.p,home=root+'/manuscript/'+ctx.v.id;
  let cookie='';
  const send=(path,fields,auth=true,from=origin)=>fetch(origin+path,{headers:{cookie:auth?cookie:'',Origin:from},
    redirect:'manual',...(fields!==undefined?{method:'POST',body:new URLSearchParams(fields)}:{})});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {...ctx,key,origin,root,home,send};
}

test('film-only form and private board links reject other drafts, unknown fields, invalid selections and stale approvals',async t=>{
  const {home,send,p,q,root,pin,v,films,book,approval,boards}=await host(t);
  const form=home+'?format=film',post=home+'/film',fields={...pin,...film(),notes1:'</p><script>1</script>'};
  assert.equal((await send(form,undefined,false)).status,303);
  const page=await (await send(form)).text();
  assert.match(page,/data-reel-open/);
  assert.doesNotMatch(page,/name="left"|name="right"|name="film"|data-preview-mine/);
  for(const bad of ['?format=tv','?format=film&end=1','?format=film&crew='+uuid(),'?format=film&format=film',
    '?format=film&decision='+pin.decision+'&start=1.5&end=4','?format=film&decision='+pin.decision+'&start=0&end=999'])
    assert.equal((await send(home+bad)).status,400);
  assert.equal((await send(post,fields,false)).status,401);
  assert.equal((await send(post,fields,true,'https://unrelated.example')).status,403);
  assert.equal((await send(post.replace(p,q),fields)).status,404);
  assert.equal((await send(post.replace(v.id,uuid()),fields)).status,409);
  assert.equal((await send(post,{...fields,prose:'extra'})).status,400);
  assert.equal((await send(post,{...fields,end:'1.5'})).status,400);
  assert.equal((await send(post,{...fields,picture3:'x'.repeat(46000)})).status,413);
  const path=root+'/content/storyboards/'+fields.id;
  for(let i=0;i<2;i++)assert.equal((await send(post,fields)).headers.get('location'),path+'#film-timing');
  assert.equal(films.list(p,v.id).length,1);
  const result=await send(path);
  assert.equal(result.status,200);
  assert.match(result.headers.get('cache-control'),/no-store/u);
  const board=await result.text();
  assert.match(board,/data-saved-film/u);
  assert.match(board,/F120–155/u);
  assert.doesNotMatch(board,/Private chapter|mountain|<script>1|data-dr-desk/);
  assert.match(board,/&lt;script&gt;1/);
  assert.match(await (await send(home)).text(),/Film boards from v1/);
  const previous=boards.get(p,fields.id);
  boards.update(p,fields.id,'down',previous.shots[0].id,{expected:'1'});
  const next=await (await send(path)).text();
  assert.match(next,/Original timing · Board v1/);
  assert.doesNotMatch(next,/data-saved-film|F120–155/);
  book.decide(p,{...approval,id:uuid(),prior:pin.decision,action:'withdraw'});
  assert.equal((await send(post,{...fields,id:uuid()})).status,409);
  assert.equal((await send(form)).status,409);
  assert.match(await (await send(path+'/1')).text(),/The chapter approval changed/);
  assert.match(await (await send(home)).text(),/Earlier approval/);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('phone to desktop · the selected occurrence survives format changes, silent previews, keyboard stepping and a saved board',{skip:!chrome},async t=>{
  const {key,origin,home,p,pin,films,v,book}=await host(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:320,height:812}});
  ui.setDefaultTimeout(6500);
  const failures=[],posts=[],find=s=>ui.locator(s);
  const fits=async width=>{
    await ui.setViewportSize({width,height:812});
    assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
      [...document.querySelectorAll('dialog[open], [data-film-player]')].every(s=>s.scrollWidth<=s.clientWidth)),true);
  };
  ui.on('pageerror',err=>failures.push(err.message));
  ui.on('request',r=>{
    if(!r.url().startsWith(origin+'/'))failures.push('Unexpected origin');
    if(r.method()==='POST')posts.push(r.url());
  });
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await ui.goto(origin+home+'#adapt');
  await find('[data-next]').click();
  await find('[data-next]').click();
  await find('a[data-format=film]').click();
  await find('[data-reel-open]:enabled').waitFor();
  assert.equal(await find('[name=start]').inputValue(),String(pin.start));
  assert.equal(await find('[data-excerpt]').textContent(),excerpt);
  assert.doesNotMatch(ui.url(),/Private|cabs|mountain/);
  await fits(320);
  const {id,format,...fields}=film();
  await find('[name=format]').selectOption(format);
  for(const [name,value] of Object.entries(fields))await find('[name='+name+']').fill(value);
  const [other]=await Promise.all([ui.context().waitForEvent('page'),find('a[data-format=play]').click()]);
  await other.locator('[data-preview-mine]:enabled').waitFor({timeout:6500});
  assert.equal(await other.locator('[name=start]').inputValue(),String(pin.start));
  await other.close();
  assert.equal(await find('[name=picture1]').inputValue(),fields.picture1);
  await find('[data-reel-open]').click();
  await find('[data-cut="2"]').click();
  await find('[data-scrub]').focus();
  for(let i=0;i<7;i++)await ui.keyboard.press('ArrowRight');
  assert.equal(await find('[data-scrub]').getAttribute('aria-valuetext'),'Frame 127, shot 3, offset 7');
  assert.equal(await find('[data-shot-sound]').textContent(),'↳ Silence.');
  assert.match(await find('[data-duration]').textContent(),/9:16 · 6.5 s/);
  await fits(320);
  await fits(1280);
  await find('[data-edit-shot]').click();
  assert.equal(await ui.evaluate(()=>document.activeElement.name),'picture3');
  await find('[name=picture3]').fill('An empty station. </p><script>throw 1</script>');
  for(let i=1;i<=3;i++)await find('[name=frames'+i+']').fill('1');
  await find('[data-reel-open]').click();
  assert.match(await find('[data-film-hint]').textContent(),/0.1 s/);
  await find('[data-film-play]').click();
  await ui.getByRole('button',{name:'Replay'}).waitFor();
  assert.equal(await find('[data-scrub]').inputValue(),'2');
  assert.match(await find('[data-shot-line]').textContent(),/empty station/);
  await ui.keyboard.press('Escape');
  assert.equal(await find('[data-reel-open]').evaluate(el=>document.activeElement===el),true);
  assert.deepEqual(films.list(p,v.id),[]);
  assert.deepEqual(posts,[]);
  for(let i=1;i<=3;i++)await find('[name=frames'+i+']').fill(fields['frames'+i]);
  await find('[data-adapt] [type=submit]').click();
  await find('[data-saved-film][open]').waitFor();
  assert.equal(posts.length,1);
  const [saved]=films.list(p,v.id);
  assert.equal(films.origin(p,saved.id,1).start,pin.start);
  assert.deepEqual(book.takes(p,v.id),[]);
  await find('[data-cut="1"]').click();
  assert.equal(await find('[data-scrub]').inputValue(),'48');
  await find('[data-step="-1"]').click();
  assert.equal(await find('[data-scrub]').getAttribute('aria-valuetext'),'Frame 47, shot 1, offset 47');
  await find('[data-film-play]').click();
  await find('[data-saved-film] > summary').click();
  await find('[data-saved-film] > summary').click();
  await ui.getByRole('button',{name:'Play',exact:true}).waitFor();
  await fits(375);
  await ui.getByRole('link',{name:/Source passage/}).click();
  await find('[data-reel-open]:enabled').waitFor();
  assert.equal(await find('[name=start]').inputValue(),String(pin.start));
  assert.equal(await find('[name=picture1]').inputValue(),'');
  assert.deepEqual(failures,[]);
});
