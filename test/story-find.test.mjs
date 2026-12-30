import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID as uuid} from 'node:crypto';
import {chromium} from 'playwright-core';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {sceneExample} from '../src/story-lab/scene.mjs';

const privateText='Nothing to share here.';
function sample(store){
  const project=()=>store.createProject({title:'The crossing',creator:'Studio',description:'A decision at the pier.',media:'content'});
  const p=project(),other=project(),book=store.manuscript,ct=book.continuity;
  const save=(parent,body)=>book.save(p,{id:uuid(),title:'Low tide',parent,body});
  const old=save(null,'🪁 The bell rope goes taut.'+' The light shifts. '.repeat(457)+'\nShe hears the bell rope snap.');
  book.decide(p,{id:uuid(),revision:old.id,prior:null,action:'approve'});
  const middle=save(old.id,'An earlier BELL ROPE idea.');
  save(middle.id,'They braid a bell rope. <img onerror="failure"> [x.*] '+'ferry '.repeat(18));
  const plan=uuid(),beat=uuid();
  book.outlines.save(p,{id:plan,parent:null,fork:false,note:privateText,medium:'all',title:'Crossing',
    steps:[{key:uuid(),title:'Call',detail:'Wait for the cue.',revision:null,needs:null},
           {key:beat,title:'Listen',detail:'She grabs the bell rope.',revision:null,needs:null}]});
  const entry=uuid();
  const decision=store.projectDecisions.record(p,{id:uuid(),title:'Beacon',outcome:'accepted',
    direction:'Only the keeper touches the bell rope.',rationale:privateText});
  store.storyBible.save(p,{version:'0',action:'keep',requestId:entry,entry:'',decision,topic:'world',medium:'both',where:'project'});
  const pin=(parent,guidance)=>ct.save(p,{id:uuid(),parent,kind:'setup',name:'The pier',medium:'all',
    guidance,follows:null,note:privateText,anchor:null});
  const reference=pin(null,'Tie the bell rope at dusk.');
  const {review,prior}=ct.desk(p,reference);
  ct.decide(p,{id:uuid(),reference,prior,action:'use',review});
  pin(reference,'Tie it at dawn.');
  const board=store.storyboards.create(p,{requestId:uuid(),title:'Last ferry',format:'landscape',intent:'Hold back the reveal.'});
  const shot=uuid();
  store.storyboards.update(p,board,'add',shot,{title:'At the rail',picture:'Track the bell rope.',notes:'',expected:'1',stillId:'',videoId:''});
  const take=store.storyLab.save(p,{id:uuid(),parent:null,fact:null,scene:{...sceneExample,
    secret:privateText,rightLater:'The bell rope is found on the far bank.'}});
  const find=(fields={})=>book.find(p,{q:'bell rope',scope:'all',page:'1',...fields});
  return {p,other,book,old,middle,reference,plan,beat,entry,shot,board,take,find};
}

test('search finds literal text in the project, distinguishes selected and historical sources and bounds the response',t=>{
  const store=openStudio(':memory:');
  t.after(()=>store.close());
  const {p,other,book,old,middle,reference,plan,beat,entry,shot,board,take,find}=sample(store);
  const result=find(),groups=Object.fromEntries(result.groups.map(x=>[x.kind,x.hits]));
  assert.equal(book.find(other,{q:'bell rope',scope:'all',page:'1',archive:'include'}).total,0);
  assert.equal(find({q:privateText,archive:'include'}).total,0);
  assert.equal(result.total,8);
  assert.equal(groups.chapter[0].state,'Latest draft');
  assert.equal(groups.chapter[2].state,'Approved source');
  const start=old.body.lastIndexOf('bell rope');
  assert.equal(groups.chapter[2].href,'/manuscript/'+old.id+'#words-'+start+'-'+(start+9));
  assert.equal(groups.outline[0].href,'/manuscript/outlines?plan='+plan+'#beat-'+beat);
  assert.equal(groups.bible[0].href,'/bible?v=1#fact-'+entry);
  assert.equal(groups.film[0].href,'/content/storyboards/'+board+'/2#shot-'+shot);
  assert.equal(groups.game[0].href,'/story-lab/'+take.id+'#scene-rightLater');
  assert.equal(groups.continuity[0].href,'/manuscript/continuity?ref='+reference+'#reference');
  assert.match(groups.continuity[0].state,/In use/);
  assert.equal(find({q:'[x.*]'}).total,1);
  const archive=find({archive:'include',scope:'chapter'}).groups[0];
  assert.equal(archive.count,4);
  assert.ok(archive.hits[1].href.includes(middle.id));
  assert.equal(archive.hits[1].match,'BELL ROPE');
  assert.equal(find({q:'ferry',scope:'chapter',page:'2'}).groups[0].hits.length,2);
  assert.equal(find({q:'ferry'}).groups[0].hits.length,3);
  for(const fields of [{q:' '},{q:'a'.repeat(101)},{scope:'__proto__'},{q:'\ud800'},{page:'2'},{page:'0'},{archive:'true'}])
    assert.throws(()=>find(fields),/phrase/);
  assert.equal(book.open(p,old.id).body,old.body);
});

async function launch(t){
  const store=openStudio(':memory:'),key=uuid(),fixture=sample(store);
  const server=createStudioServer({store,accessKey:key,runner:{}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
    store.close();
  });
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/studio/projects/'+fixture.p+'/manuscript/find';
  return {url,origin,key,...fixture};
}

test('only an authenticated same-origin form can search, with no query in the URL or cache',async t=>{
  const {url,origin,key}=await launch(t);
  const body=new URLSearchParams({q:'bell rope',scope:'all'});
  const headers={origin,accept:'application/json'};
  const post=()=>fetch(url,{headers,body,method:'POST',redirect:'manual'});
  assert.equal((await post()).status,401);
  const auth=await fetch(origin+'/studio/sign-in',{headers,body:new URLSearchParams({key}),method:'POST',redirect:'manual'});
  headers.cookie=auth.headers.get('set-cookie').split(';')[0];
  headers.origin='https://example.com';
  assert.equal((await post()).status,403);
  headers.origin=origin;
  assert.equal((await fetch(url+'?q=test',{headers})).status,400);
  const response=await post();
  assert.equal(response.status,200);
  assert.match(response.headers.get('cache-control'),/no-store/);
  const html=await response.text();
  assert.doesNotMatch(html,/<img onerror|Nothing to share here/);
  assert.match(html,/&lt;img onerror/);
  body.append('q','other');
  assert.equal((await post()).status,400);
});

test('phone search opens the second occurrence, chosen beat, exact shot and nested payoff without losing results',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:45000},async t=>{
  const {url,origin,key,old,shot,entry}=await launch(t);
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.context().on('weberror',e=>errors.push(e.error().message));
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key}});
  await page.goto(url);
  await page.locator('[name=q]').fill('bell rope');
  await page.getByRole('button',{name:'Find',exact:true}).tap();
  await page.locator('#matches').waitFor();
  assert.equal(page.url(),url+'#matches');
  assert.equal(await page.locator('#matches nav a').count(),6);
  assert.equal(await page.locator('.sf-group').count(),6);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const open=async (kind,selector,n=0)=>{
    const ready=page.waitForEvent('popup');
    await page.locator('[data-sf-kind='+kind+'] li a').nth(n).tap();
    const tab=await ready;
    tab.setDefaultTimeout(6000);
    await tab.locator(selector).first().waitFor();
    return tab;
  };
  const book=await open('chapter','[data-body]',2);
  await book.waitForFunction(()=>document.querySelector('[data-body]').selectionEnd>0);
  assert.equal(await book.locator('[data-body]').evaluate(x=>x.selectionStart),old.body.lastIndexOf('bell rope'));
  assert.ok(await book.locator('[data-body]').evaluate(x=>x.scrollHeight>x.clientHeight*4&&x.scrollTop+x.clientHeight>=x.scrollHeight-2));
  await book.close();
  const outline=await open('outline','[data-ol-title]');
  await outline.waitForFunction(()=>document.querySelector('[data-ol-title]').value==='Listen');
  await outline.close();
  for(const [kind,id] of [['continuity','reference'],['bible','fact-'+entry],['film','shot-'+shot],['game','scene-rightLater']]){
    const tab=await open(kind,'#'+id);
    assert.equal(new URL(tab.url()).hash,'#'+id);
    await tab.close();
  }
  await page.getByLabel('Include earlier versions').check();
  await page.getByRole('button',{name:'Find',exact:true}).tap();
  await page.getByRole('button',{name:'See all 4 in Chapters'}).tap();
  await page.getByText(/Earlier draft/).waitFor();
  assert.equal(await page.locator('.sf-group mark').count(),4);
  assert.deepEqual(errors,[]);
});
