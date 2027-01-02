import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {chromium} from 'playwright-core';
import {scriptDownload} from '../src/screenplay/export.mjs';
import {studio} from './fixtures/scene-studio.mjs';
import {paragraphs,sceneIssue} from '../src/screenplay/format.mjs';

const secret='Try this light only in rehearsal.';
const text='She folds her ticket twice and drops it in the river.';
const words='She does not look up.\n\n@MIRA\n(quietly)\nKeep the light low.\n\n>CUT TO:';
const blank=(change={})=>({key:uuid(),heading:'EXT. FERRY SLIP - NIGHT',body:words,source:null,notes:secret,...change});
function seed({p,store,base}){
  const {manuscript:book,screenplays:scripts}=store;
  const v=book.save(p,{id:uuid(),parent:null,title:'The last ferry',body:text+'\n\n'+text});
  const decision=uuid();
  book.decide(p,{id:decision,revision:v.id,prior:null,action:'approve'});
  const pin={decision,start:v.body.lastIndexOf(text),end:v.body.length};
  const draft={id:uuid(),parent:null,fork:false,title:'Upstream',scenes:[blank({source:pin}),blank({
    heading:'INT. RADIO ROOM - LATER',body:'The second lamp goes dark. <Still> & silent.'})]};
  const manuscript=base.slice(0,-'story-lab'.length)+'manuscript';
  const address=manuscript+'/screenplays';
  return {p,book,v,pin,decision,draft,scripts,address,manuscript};
}

test('script blocks distinguish spoken words, private directions and plain uppercase action',()=>{
  assert.deepEqual(paragraphs(words).map(s=>s.type),['Action','Character','Parenthetical','Dialogue','Transition']);
  assert.deepEqual(paragraphs('SILENCE\n!@MIRA\n!>CUT').map(s=>s.type),['Action','Action','Action']);
  for(const body of ['@MIRA','@MIRA\n(quietly)','>CUT TO:','@','!',' '])assert.ok(sceneIssue(blank({body})));
});

test('literal brackets, slashes and asterisks stay visible in script exports',()=>{
  const body='The sign reads [[RED]] and /* OPEN */. A\\B * _';
  const sample={version:1,scenes:[blank({body})]};
  const text=scriptDownload(sample,'fountain').body;
  assert.ok(text.includes('!The sign reads \\[\\[RED\\]\\] and /\\* OPEN \\*/. A\\\\B \\* \\_'));
  assert.doesNotMatch(text,/\[\[|\/\*/u);
  assert.ok(scriptDownload(sample,'fdx').body.includes(body));
});

test('drafts, alternatives and production selections retain the exact chapter and stay in their project',async t=>{
  const ctx=await studio(t),{other,store,send}=ctx;
  const {p,book,v,pin,draft,scripts,address}=seed(ctx),id=draft.id;
  const selected={id:uuid(),revision:id,action:'use',prior:null};
  assert.equal(scripts.save(p,draft),id);
  assert.equal(scripts.save(p,draft),id);
  assert.throws(()=>scripts.save(p,{...draft,title:'Changed'}),{status:409});
  assert.throws(()=>scripts.open(other,id),{status:404});
  assert.throws(()=>scripts.save(other,{...draft,id:uuid()}),{status:404});
  assert.throws(()=>scripts.save(p,{...draft,id:uuid(),scenes:[draft.scenes[0],draft.scenes[0]]}),/key/);
  assert.throws(()=>scripts.save(p,{...draft,id:uuid(),scenes:[blank({notes:'\uffff'})]}),/plain text/);
  assert.equal(scripts.decide(p,selected),selected.id);
  assert.equal(scripts.decide(p,selected),selected.id);
  const changes={...draft,parent:id,id:uuid(),scenes:[blank({body:'A different story.'})]};
  scripts.save(p,changes);
  assert.throws(()=>scripts.save(p,{...changes,id:uuid()}),/alternative/);
  assert.throws(()=>scripts.decide(p,{...selected,id:uuid(),revision:changes.id}),/another decision/i);
  const alt=scripts.save(p,{...changes,id:uuid(),fork:true});
  assert.equal(scripts.open(p,alt).version,1);
  assert.equal(scripts.open(p,alt).chosen,null);
  assert.equal(scripts.open(p,id).chosen,id);
  const query=q=>book.find(p,{q,scope:'script',page:'1'});
  assert.equal(query('lamp').groups[0].hits[0].href,'/manuscript/screenplays?script='+id+'#scene-'+draft.scenes[1].key);
  assert.equal(query(text).total,0);
  assert.equal(query(secret).total,0);
  assert.equal(book.progress(p,v.id,pin,store).scripts[0].chosen,id);
  assert.deepEqual(scripts.uses(p,{...pin,start:0,end:text.length}),[]);
  assert.equal((await send(address+'?script='+id+'&export=fdx',null,false)).status,303);
  assert.equal((await send(address,{intent:'save',data:'{}'},true,'https://example.com')).status,403);
  assert.equal((await send(address+'?script='+id+'&script='+id)).status,400);
  assert.equal((await send(address+'?script='+id+'&export=pdf')).status,400);
  for(const format of ['fdx','fountain']){
    const response=await send(address+'?script='+id+'&export='+format);
    assert.equal(response.status,200);
    assert.match(response.headers.get('cache-control'),/no-store/);
    assert.ok(response.headers.get('content-disposition').includes('screenplay-v1.'+format));
    const file=await response.text();
    for(const privateValue of [pin.decision,v.id,secret,text,draft.title,id])assert.ok(!file.includes(privateValue));
    assert.ok(file.includes('Keep the light low.'));
    if(format==='fdx')assert.ok(file.includes('&lt;Still&gt; &amp; silent.'));
    else assert.ok(file.includes('@MIRA\n(quietly)\nKeep the light low.'));
  }
  const prior=selected.id;
  const stop=scripts.decide(p,{id:uuid(),revision:id,prior,action:'withdraw'});
  book.decide(p,{id:uuid(),revision:v.id,prior:pin.decision,action:'withdraw'});
  assert.ok(scripts.open(p,id).links[0].changed);
  assert.throws(()=>scripts.decide(p,{...selected,id:uuid(),prior:stop}),/scene issues/);
  assert.throws(()=>scripts.save(p,{...draft,id:uuid()}),/approval changed/);
  assert.equal((await send(address+'?'+new URLSearchParams(pin))).status,409);
  assert.equal(query('lamp').total,0);
  assert.equal(book.find(p,{q:'lamp',scope:'script',page:'1',archive:'include'}).total,1);
});

test('a screenplay shot board retains the exact script and book selections independently',async t=>{
  const ctx=await studio(t),{store,other,base,send}=ctx;
  const {p,book,v,pin,scripts,draft}=seed(ctx);
  const [one,two]=draft.scenes;
  two.body+=' 🔦'+'a'.repeat(950);
  const id=scripts.save(p,draft);
  const decision=scripts.decide(p,{id:uuid(),revision:id,prior:null,action:'use'});
  const key=(row,a,b)=>['script',decision,row.key,a,b].join('.');
  const path=key(one,0,21);
  const next=scripts.save(p,{...draft,parent:id,id:uuid()});
  const here=scripts.film(p,path);
  assert.deepEqual(here.chapter,{revision:v.id,pin});
  assert.equal(here.brief,one.heading+'\n'+one.body.slice(0,21));
  const desk=base+'/short?path=';
  const html=await (await send(desk+path)).text();
  for(const x of [secret,two.heading,'Keep the light low.',text,draft.title])assert.ok(!html.includes(x));
  const mark=two.body.indexOf('🔦');
  for(const bad of [path+'.0',key(two,1,902),key(one,21,21),key(one,0,155),key(one,'00',5),
    key(two,mark,mark+1),key(two,mark+1,mark+11),path.replace(one.key,uuid()),path.replace(decision,id)])
    assert.equal((await send(desk+bad)).status,409);
  assert.throws(()=>scripts.film(other,path));
  const {moonBoard}=await import('../src/moon/study.mjs');
  const create=link=>store.chapterFilms.saveShort(p,{...moonBoard,id:uuid()},link);
  const b=create(path),second=key(two,0,mark+2),independent=create(second);
  const from=store.chapterFilms.origin(p,b,1);
  assert.deepEqual(from.script,{decision,revision:id,key:one.key,version:1,start:0,end:21,current:true,position:0});
  assert.equal(from.start,pin.start);
  assert.equal(from.decision,pin.decision);
  assert.ok(store.chapterFilms.origin(p,independent,1).standalone);
  assert.equal(scripts.open(p,id).boards.length,2);
  assert.equal(scripts.open(p,next).boards.length,0);
  const retry={...moonBoard,id:b};
  assert.equal(store.chapterFilms.saveShort(p,retry,path),b);
  assert.throws(()=>store.chapterFilms.saveShort(p,retry));
  assert.throws(()=>store.chapterFilms.saveShort(p,retry,key(one,1,21)));
  assert.throws(()=>store.chapterFilms.save(p,v.id,pin,retry));
  assert.ok(!JSON.stringify(store.storyboards.get(p,b,1)).includes(decision));
  book.decide(p,{id:uuid(),revision:v.id,prior:pin.decision,action:'withdraw'});
  assert.throws(()=>create(path));
  assert.equal(store.chapterFilms.origin(p,b,1).script.current,false);
  assert.equal(store.chapterFilms.origin(p,independent,1).script.current,true);
  scripts.decide(p,{id:uuid(),revision:id,prior:decision,action:'withdraw'});
  assert.equal(store.chapterFilms.origin(p,independent,1).script.current,false);
  assert.throws(()=>create(second));
});

test('a screenplay breakdown finds missing pieces and exact wardrobe changes without returning the scene text',
  {timeout:30000},async t=>{
  const ctx=await studio(t),{accessKey,origin,store,other,send}=ctx;
  const {p,scripts,draft,address}=seed(ctx);
  const save=(role,number,file,options={})=>store.assetRegister.save(p,{request:uuid(),mode:'add',role,
    name:'Harbour '+number,state:'Original',prior:'',cue:'Never in the breakdown',file,...options});
  const image=uuid();
  const file=store.library.save(null,{title:'Private art',label:'First',credit:'Author',rights:'Original',tool:'Offline'},
    {id:image,filename:'Private.png',kind:'image',preview:'image/png',sha256:'a'.repeat(64),size:4});
  store.library.pin(p,file.assetId,image);
  const dry=save('outfit',1,image);
  const wet=save('outfit',1,'',{mode:'variant',prior:dry.id,state:'Wet'});
  const pinned=save('outfit',1,image,{mode:'update',prior:wet.id,state:'Wet'});
  save('voice',1,'',{name:'Secret speaker'});
  const {scenes}=draft;
  scenes[0].body+=' WD01 WD01. WD01-2 v1.';
  scenes[0].notes+=' VO01';
  scenes[1].body+=' WD01-2. WD01-2 v2. WD01 v5. PR07.';
  scenes[1].notes+=' WD01 v1';
  scenes.push(blank({body:'No mark.'}));
  const id=scripts.save(p,draft);
  const url=address+'?script='+id,view=url+'&breakdown=1',notes=url+'&breakdown=notes';
  const plain=await send(view);
  assert.equal(plain.status,200);
  assert.match(plain.headers.get('cache-control'),/no-store/);
  const html=await plain.text();
  assert.doesNotMatch(html,/Secret speaker|VO01|Private art|Keep the light|in rehearsal/);
  assert.ok(html.includes(dry.id)&&html.includes(wet.id)&&html.includes(pinned.id));
  const expanded=await (await send(notes)).text();
  assert.match(expanded,/Secret speaker/);
  for(const item of [secret,'Never in the breakdown','Private.png',image,'The second lamp goes dark.','No mark.'])
    assert.ok(!expanded.includes(item));
  assert.equal((await send(view.replace(p,other))).status,404);
  for(const path of [view+'&export=fdx',view+'&breakdown=notes',url+'&breakdown=private'])
    assert.equal((await send(path)).status,400);
  assert.doesNotMatch(await (await send(url+'&export=fountain')).text(),/Secret speaker|VO01/);
  if(!process.env.GAMEBRAIN_TEST_CHROMIUM)return;
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:812},hasTouch:true});
  page.setDefaultTimeout(6200);
  const errors=[],posts=[],el=q=>page.locator(q);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST'||!r.url().startsWith(origin))posts.push(r.url())});
  await page.goto(origin+url);
  assert.equal(await el('[data-sc-breakdown]').getAttribute('href'),view);
  await page.goto(origin+view);
  await el('[data-entries] li').first().waitFor();
  const visible=el('[data-entries] li');
  assert.equal(await visible.count(),5);
  assert.equal(await el('[data-state=ready]').count(),2);
  assert.equal(await el('[data-state=version]').count(),1);
  assert.equal(await el('[data-state=plan]').count(),1);
  assert.equal(await el('[data-state=unknown]').count(),1);
  await el('[data-toggle-notes]').tap();
  await page.waitForURL(origin+notes);
  await el('[data-show]').selectOption('attention');
  assert.equal(await visible.count(),4);
  await el('[data-role]').selectOption('Voice');
  assert.equal(await visible.count(),1);
  await el('[data-breakdown] [data-clear]').tap();
  await el('[data-show]').selectOption('reuse');
  assert.equal(await visible.count(),1);
  await visible.locator('summary').tap();
  await visible.locator('details a').last().waitFor();
  assert.match(await visible.innerText(),/Private notes/);
  assert.equal(await visible.locator('details a').count(),2);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await visible.locator('details a').last().tap();
  await page.waitForURL(origin+url+'#scene-'+scenes[1].key);
  assert.equal(await el('[data-sc-body]').inputValue(),scenes[1].body);
  assert.deepEqual(errors,[]);
  assert.deepEqual(posts,[]);
  store.library.unpin(p,image);
  assert.match(await (await send(view)).text(),/&quot;status&quot;:&quot;pin&quot;/u);
});

test('direct just the highlighted screenplay lines on a phone and return to the exact words',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:40000},async t=>{
  const ctx=await studio(t),{accessKey,origin}=ctx;
  const {p,scripts,draft,address}=seed(ctx);
  const id=scripts.save(p,draft);
  scripts.decide(p,{id:uuid(),revision:id,prior:null,action:'use'});
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(6800);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const $=selector=>page.locator(selector);
  const select=(which,a,b)=>$(which).evaluate((field,[a,b])=>{
    field.focus();
    field.setSelectionRange(a,b);
  },[a,b]);
  const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const here=origin+address+'?script='+id;
  await page.goto(here);
  await select('[data-sc-body]',0,20);
  await page.getByText('Direct selected lines',{exact:false}).waitFor();
  const href=await $('[data-sc-film]').getAttribute('href');
  assert.ok(href.endsWith('.0.20'));
  await $('[data-sc-heading]').fill('EXT. ROAD - DAY');
  assert.equal(await $('[data-sc-film]').getAttribute('href'),null);
  await page.goto(origin+href);
  await $('[data-script-invite]').tap();
  assert.equal(await $('[data-crew-script]').inputValue(),draft.scenes[0].heading+'\n'+words.slice(0,20).trim());
  assert.equal(await $('[data-crew-script]').getAttribute('readonly'),'');
  assert.ok(await fits());
  await $('[data-crew] summary').first().tap();
  await select('[data-shot-lines]',0,8);
  await $('[data-shot-copy]').tap();
  const field=name=>$('[name="'+name+'"]');
  assert.equal(await field('picture1').inputValue(),words.slice(0,8).trim());
  await select('[data-shot-lines]',8,20);
  await $('[data-shot-copy]').tap();
  assert.equal(await field('picture1').inputValue(),words.slice(0,8).trim()+'\n'+words.slice(8,20).trim());
  await $('[data-shot-target]').selectOption('notes2');
  await select('[data-shot-lines]',0,20);
  await $('[data-shot-copy]').tap();
  assert.equal(await field('notes2').inputValue(),words.slice(0,20).trim());
  await field('picture2').fill('A light sweeps the pier.');
  await field('picture3').fill('Her shadow stretches.');
  await field('title').fill('Night crossing');
  await field('intent').fill('She can leave now.');
  await $('[data-short-form] button[type=submit]').tap();
  await $('[data-script-origin]').tap();
  await $('[data-sc-body]').waitFor();
  await page.waitForFunction(()=>document.querySelector('[data-sc-body]')?.selectionEnd===20);
  assert.ok(await fits());
  assert.ok(page.url().includes(id+'#scene-'+draft.scenes[0].key+'.0.20'));
  await $('[data-sc-boards] summary').tap();
  assert.ok((await $('[data-sc-boards]').textContent()).includes('Night crossing'));
  assert.deepEqual(errors,[]);
});

test('a phone can work from a passage, reorder scenes, preview and choose a production version',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:40000},async t=>{
  const ctx=await studio(t),{accessKey,origin,send}=ctx;
  const {p,book,v,pin,scripts,address,manuscript}=seed(ctx);
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(6500);
  const errors=[],sent=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST')sent.push(r.url());});
  const $=selector=>page.locator(selector);
  const find=id=>$('[data-sc-'+id+']');
  const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+manuscript+'/'+v.id+'/progress?'+new URLSearchParams(pin));
  await page.getByText('Write from this passage',{exact:true}).tap();
  await find('words').waitFor();
  assert.ok(await fits());
  assert.equal(await find('words').textContent(),text);
  assert.equal(await find('body').inputValue(),'');
  await find('heading').fill('EXT. FERRY SLIP - NIGHT');
  await find('copy').tap();
  assert.equal(await find('body').inputValue(),'!'+text);
  await find('body').fill(words);
  await $('details:has([data-sc-notes]) summary').tap();
  await find('notes').fill(secret);
  await find('add').tap();
  assert.equal(await find('heading').inputValue(),'');
  await find('heading').fill('INT. RADIO ROOM - NIGHT');
  await find('body').fill('A second lamp goes dark. <Still> & silent.');
  await find('up').tap();
  await find('remove').tap();
  await find('undo').tap();
  await $('[data-mode=all]').tap();
  assert.ok(await fits());
  assert.equal(await $('.sc-paper h3').first().innerText(),'INT. RADIO ROOM - NIGHT');
  assert.equal(await $('.sc-paper .sc-Dialogue').textContent(),'Keep the light low.');
  for(const value of [secret,text])assert.ok(!(await find('paper').innerText()).includes(value));
  assert.equal(sent.length,0);
  await find('save').tap();
  await find('decision').waitFor();
  const id=new URL(page.url()).searchParams.get('script');
  assert.equal(scripts.open(p,id).links[1].start,pin.start);
  await find('decision').locator('summary').tap();
  await find('decide').tap();
  await page.waitForURL('**#production');
  assert.equal(scripts.open(p,id).chosen,id);
  await find('jump').selectOption('1');
  assert.equal(await find('notes').inputValue(),secret);
  assert.equal(await find('body').inputValue(),words);
  await $('[data-mode=scene]').tap();
  assert.ok(await fits());
  await page.emulateMedia({media:'print'});
  assert.equal(await find('book').isVisible(),false);
  assert.equal(await $('.sc-paper .sc-Character').innerText(),'MIRA');
  await page.emulateMedia({media:'screen'});
  const response=await send(address+'?script='+id+'&export=fdx');
  const result=await page.evaluate(text=>{
    const doc=new DOMParser().parseFromString(text,'application/xml');
    return [...doc.querySelectorAll('FinalDraft > Content > Paragraph')].map(n=>[n.getAttribute('Type'),n.textContent]);
  },await response.text());
  assert.deepEqual(result.map(x=>x[0]),['Scene Heading','Action','Scene Heading','Action','Character','Parenthetical','Dialogue','Transition']);
  assert.equal(result[1][1],'A second lamp goes dark. <Still> & silent.');
  await $('[data-mode=edit]').tap();
  await find('body').fill('An alternative.');
  assert.ok(await find('decide').isDisabled());
  await find('fork').tap();
  await page.waitForFunction(id=>new URL(location.href).searchParams.get('script')!==id,id);
  const alt=new URL(page.url()).searchParams.get('script');
  assert.equal(scripts.open(p,alt).parent,id);
  assert.equal(scripts.open(p,id).scenes[1].body,words);
  assert.equal(book.open(p,v.id).accepted.id,pin.decision);
  assert.deepEqual(sent,[origin+address,origin+address,origin+address]);
  assert.deepEqual(errors,[]);
});

async function editionScript(t){
  const ctx=await studio(t);
  const saved=seed(ctx);
  const {p,book,v}=saved;
  const {readingCopy}=await import('../src/manuscript/reading-copy.mjs');
  const draft=(title,body)=>book.save(p,{id:uuid(),parent:null,title,body});
  const a=draft('First bell','\n@At the lighthouse\r\n\r\n>She shuts the gate.');
  const approved=uuid();
  book.decide(p,{id:approved,revision:a.id,prior:null,action:'approve'});
  const b=draft('Later','Keep this out until approved.');
  const c=draft('Omitted','An omitted chapter.');
  const outside=uuid();
  book.decide(p,{id:outside,revision:c.id,prior:null,action:'approve'});
  const form={title:'Into the blue',byline:'Private byline',language:'en',selection:JSON.stringify([a.id,b.id,v.id])};
  const edition=book.editions.keep(p,{...form,review:readingCopy(book,p,form).review});
  const plan={edition,title:'Departures',id:uuid(),words:false,headings:false,scenes:[
    {key:uuid(),decision:approved,start:1,end:19},
    {key:uuid(),...saved.pin}
  ]};
  const post=data=>ctx.send(saved.address,{intent:'edition',data:JSON.stringify(data)});
  return {...ctx,...saved,a,b,approved,outside,plan,edition,post};
}

test('a screenplay draft accepts only exact approved edition passages once in reading order',async t=>{
  const {p,other,send,plan,post,edition,scripts,address,book,a,approved,outside}=await editionScript(t);
  const url=address+'?edition='+edition;
  const html=await (await send(url)).text();
  assert.match(html,/First bell/);
  assert.doesNotMatch(html,/Keep this out|Private byline|omitted chapter/u);
  assert.equal((await send(url+'&script='+uuid())).status,400);
  assert.equal((await send(url.replace(p,other))).status,404);
  const [first,second]=plan.scenes;
  for(const scenes of [[],[second,first],[{...first,words:'Extras'}],[{...first,start:2,end:2000}],
    [first,{...first,key:uuid()}],[{...first,decision:outside,end:4}],[{...first,start:0,end:1}]]){
    assert.equal((await post({...plan,scenes})).status,400);
  }
  assert.equal((await post({...plan,edition:uuid()})).status,404);
  assert.equal((await post({...plan,headings:'true'})).status,400);
  assert.equal(scripts.shelf(p).length,0);
  assert.equal((await post(plan)).status,200);
  const script=scripts.open(p,plan.id);
  assert.deepEqual(script.scenes.map(s=>s.body),['','']);
  assert.deepEqual(script.links.map(pin=>pin.start),[1,second.start]);
  assert.equal(script.chosen,null);
  assert.ok(script.problems.length);
  book.decide(p,{id:uuid(),revision:a.id,prior:approved,action:'withdraw'});
  assert.equal((await post({...plan,id:uuid()})).status,409);
  assert.equal((await post(plan)).status,200);
  assert.equal((await post({...plan,words:true})).status,409);
  assert.equal(scripts.shelf(p).length,1);
  assert.equal(scripts.open(p,plan.id).links[0].changed,true);
  assert.doesNotMatch(await (await send(url)).text(),/At the lighthouse/);
});

test('choose passages out of order on a phone and reopen the draft at the second occurrence',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:35000},async t=>{
  const {origin,accessKey,edition,manuscript,address,scripts,p,v,book,decision}=await editionScript(t);
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(6500);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  const pick=name=>page.locator('[data-es-'+name+']');
  await page.goto(origin+manuscript+'/reading?edition='+edition);
  await page.locator('[data-book-adapt]').tap();
  assert.ok(await pick('chapter').locator('[value="1"]').isDisabled());
  await pick('openings').tap();
  assert.equal(await pick('list').locator('li').count(),2);
  await page.getByRole('button',{name:'Remove scene 2'}).tap();
  await page.getByRole('button',{name:'Remove scene 1'}).tap();
  await pick('chapter').selectOption('2');
  await pick('next').tap();
  assert.equal(await pick('source').inputValue(),text);
  await page.locator('.sp-search summary').tap();
  await pick('phrase').fill('ticket');
  await page.getByRole('button',{name:'Find next'}).tap();
  assert.equal(await pick('number').inputValue(),'1');
  await page.getByRole('button',{name:'Find next'}).tap();
  assert.equal(await pick('number').inputValue(),'2');
  assert.equal(await pick('source').evaluate(f=>f.value.slice(f.selectionStart,f.selectionEnd)),'ticket');
  await page.locator('.sp-search summary').tap();
  await pick('source').evaluate(field=>{field.focus();field.setSelectionRange(4,20);});
  await pick('add').tap();
  assert.ok(await pick('add').isDisabled());
  await pick('chapter').selectOption('0');
  await pick('add').tap();
  await pick('next').tap();
  await pick('add').tap();
  await page.getByRole('button',{name:'Remove scene 1'}).tap();
  await page.getByRole('button',{name:/Review scene 2/}).tap();
  assert.equal(await pick('source').evaluate(f=>f.value.slice(f.selectionStart,f.selectionEnd)),text.slice(4,20));
  await pick('title').fill('At the pier');
  await pick('headings').check();
  await pick('words').check();
  for(const width of [320,375,1280]){
    await page.setViewportSize({width,height:812});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await pick('save').tap();
  await page.waitForURL(next=>next.searchParams.has('script'));
  const id=new URL(page.url()).searchParams.get('script');
  const draft=scripts.open(p,id);
  assert.equal(draft.chosen,null);
  assert.equal(draft.scenes.length,2);
  assert.deepEqual(draft.scenes.map(s=>s.heading),['First bell','The last ferry']);
  assert.deepEqual(paragraphs(draft.scenes[0].body),[{type:'Action',text:'>She shuts the gate.'}]);
  assert.equal(draft.scenes[1].body,'!'+text.slice(4,20));
  assert.equal(draft.scenes[1].source.start,v.body.lastIndexOf(text)+4);
  assert.equal(draft.scenes[1].source.decision,decision);
  assert.equal(book.open(p,v.id).accepted.id,decision);
  await page.locator('[data-sc-body]').fill('One last flash from the gate.');
  const switchTo=async i=>{
    await page.goto(origin+address+'?script='+id+'#scene-'+draft.scenes[i].key);
    await page.waitForFunction(value=>document.querySelector('[data-sc-words]').textContent===value,draft.links[i].text);
  };
  await switchTo(1);
  assert.equal(await page.locator('[data-sc-words]').textContent(),text.slice(4,20));
  await switchTo(0);
  assert.equal(await page.locator('[data-sc-body]').inputValue(),'One last flash from the gate.');
  assert.equal(book.chapterMap(p,new URLSearchParams({edition})).counts.script,2);
  assert.deepEqual(errors,[]);
});
