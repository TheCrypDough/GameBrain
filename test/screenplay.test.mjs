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
