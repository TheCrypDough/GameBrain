import {test} from 'node:test';
import {randomUUID as uuid} from 'node:crypto';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {studio} from './fixtures/scene-studio.mjs';

async function chapters(t){
  const env=await studio(t),{store,p,other}=env,book=store.manuscript,ct=book.continuity;
  const save=(title,body,parent=null,project=p)=>book.save(project,{id:uuid(),title,body,parent});
  const phrase='Who took the last lantern?';
  const first=save('Night watch','⚓ A wet coat hung by the gate.\n\n'+phrase+'\n'+phrase+'\nThe lantern left a pool of oil.');
  const next=save('The landing','A stranger lowered the lantern.\nHer sleeve was torn.');
  const outside=save('Other book','A lantern from a private draft?',null,other);
  const pin=first.body.lastIndexOf(phrase);
  const id=ct.save(p,{id:uuid(),kind:'question',name:'The watch',guidance:phrase,note:'Never show this private idea.',
    anchor:{revision:first.id,start:pin,end:pin+phrase.length,approval:null},medium:'all',parent:null,follows:null});
  const {review,prior}=ct.desk(p,id),pick=uuid();
  ct.decide(p,{id:pick,reference:id,prior,review,action:'use'});
  const outline=book.outlines.save(p,{id:uuid(),title:'The stranger arrives first',medium:'all',parent:null,fork:false,note:'Family matters',
    steps:[next.id,null,first.id].map(revision=>({key:uuid(),title:'The light',detail:'Other private words.',needs:null,revision}))});
  const url='/studio/projects/'+p+'/manuscript/continuity';
  return {...env,book,ct,save,first,next,outside,phrase,pin,outline,pick,url};
}

test('find actual question marks in the original words with Unicode and repeated passages',async t=>{
  const {book,p,save,pin,phrase}=await chapters(t);
  const a=save('A different voice','¿Por qué?\n \n灯りはどこ？\nأين المصباح؟\nMore words.');
  const b=save('Twenty one',Array.from({length:21},(_,i)=>'Question '+(i+1)+'?').join('\n'));
  const result=book.look(p,{look:'questions'});
  assert.equal(result.total,26);
  assert.equal(result.pages,3);
  assert.equal(result.hits[0].refs.length,0);
  assert.deepEqual(result.hits.slice(0,2).map(x=>[x.text,x.line]),[[phrase,3],[phrase,4]]);
  assert.equal(result.hits[1].start,pin);
  assert.equal(result.hits[1].refs[0].status,'In use');
  for(const hit of result.hits.slice(2,5))assert.equal(a.body.slice(hit.start,hit.end),hit.text);
  const end=book.look(p,{look:'questions',page:'3'});
  assert.equal(end.hits[5].text,'Question 21?');
  assert.equal(end.hits[5].id,b.id);
});

test('show related words in outline order, omit the exact source and keep versions apart',async t=>{
  const {book,p,save,first,next,pick,outline,pin}=await chapters(t);
  const input={look:'answers',pick,source:'outline.'+outline,medium:'film'};
  const found=book.look(p,input);
  assert.deepEqual(found.hits.map(x=>[x.step,x.relation]),[
    [1,'Earlier in this outline'],[3,'Earlier in this chapter'],[3,'Later in this chapter']]);
  assert.equal(found.hits.some(x=>x.id===first.id&&x.start===pin),false);
  assert.deepEqual(book.look(p,{...input,words:'Sleeve'}).hits.map(x=>x.text),['Her sleeve was torn.']);
  const revised=save('On the steps','She left the lantern there.',next.id);
  const previous=book.look(p,input).hits[0];
  assert.equal(previous.id,next.id);
  assert.equal(previous.latest,false);
  assert.equal(book.look(p,{...input,source:'latest'}).hits.at(-1).id,revised.id);
  assert.equal(book.look(p,{...input,source:'approved'}).checked,0);
  book.decide(p,{action:'approve',revision:revised.id,prior:null,id:uuid()});
  assert.equal(book.look(p,{...input,source:'approved'}).hits[0].approved,true);
  save('Night watch','Only footprints.',first.id);
  assert.throws(()=>book.look(p,input),/selection changed/);
});

test('local lookups keep text out of links and cannot cross project or decision boundaries',async t=>{
  const {send,url,pick,save,outside,ct,p}=await chapters(t);
  const unsafe=save('A <script>','<script>dark()</script>?');
  const q=url+'?look=questions',answer=url+'?look=answers&pick='+pick;
  for(const path of [q+'&words=oil',q+'&pick='+pick,q+'&source=chapter.'+outside.id,q+'&source=latest&source=approved',
    q+'&medium=__proto__',url+'?look=invalid',url+'?look=answers'])assert.equal((await send(path)).status,400);
  assert.equal((await send(url+'?look=answers&pick='+uuid())).status,409);
  assert.equal((await send(answer,{medium:'book',source:'latest',words:'x'.repeat(121)})).status,400);
  assert.equal((await send(answer,{medium:'all',source:'latest',page:'0'})).status,400);
  assert.notEqual((await send(answer,undefined,false)).status,200);
  const words='sleeve',response=await send(answer,{source:'latest',medium:'all',words});
  assert.equal(response.status,200);
  assert.match(response.headers.get('cache-control'),/no-store/);
  const html=await response.text();
  assert.match(html,/Her sleeve was torn/);
  assert.doesNotMatch(html,/Never show|Family matters|Other private|href="[^"]*sleeve|private draft\?/);
  const matches=await (await send(q+'&source=chapter.'+unsafe.id)).text();
  assert.match(matches,/&lt;script&gt;dark/);
  assert.doesNotMatch(matches,/<script>dark/);
  assert.equal(ct.desk(p,null).items.length,1);
});

test('on a phone link a later discovery to the exact question while leaving it a draft',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
    const {origin,accessKey,url,pick,ct,p,next,first}=await chapters(t);
    const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(6000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+url+'?promises=1&medium=game');
    const link=name=>page.getByRole('link',{name,exact:true});
    await link('Find possible answers').click();
    await page.locator('[data-found-passage]').first().waitFor();
    await page.locator('[name=words]').fill('sleeve');
    await page.getByRole('button',{name:'Look again'}).click();
    await page.getByText('Her sleeve was torn.',{exact:true}).waitFor();
    assert.doesNotMatch(page.url(),/sleeve/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await link('Draft a linked payoff · Game').click();
    const form=page.locator('[data-ct-edit]');
    assert.equal(await form.locator('[name=kind]').inputValue(),'payoff');
    assert.equal(await form.locator('[name=medium]').inputValue(),'game');
    assert.equal(await form.locator('[name=follows]').inputValue(),pick);
    await form.locator('[name=name]').fill('The torn coat');
    await form.locator('[name=guidance]').fill('The player matches the cloth to the gate.');
    await form.locator('[data-ct-save]').click();
    await page.locator('[data-ct-decide=use]').waitFor();
    const {active,items}=ct.desk(p,null);
    assert.equal(active.length,1);
    assert.equal(items[0].revision,next.id);
    assert.equal(items[0].start,next.body.indexOf('Her sleeve'));
    assert.equal(items[0].end,next.body.length);
    await page.goto(origin+url.split('/continuity')[0]+'/'+first.id);
    await link('Find questions in this chapter').click();
    await page.locator('[data-found-passage]').first().waitFor();
    assert.equal(await page.locator('[data-found-passage]').count(),2);
    await page.locator('[data-found-passage]').first().locator('.lk-keep').click();
    assert.equal(await form.locator('[name=kind]').inputValue(),'question');
    const saved=JSON.parse(await form.locator('[data-anchor]').getAttribute('data-anchor'));
    assert.equal(saved.start,first.body.indexOf('Who took'));
    assert.equal(await form.locator('[name=guidance]').inputValue(),saved.text);
    assert.deepEqual(errors,[]);
  });
