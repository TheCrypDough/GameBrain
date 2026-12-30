import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright-core';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {knowledgeAt,orderOf} from '../src/manuscript/knowledge.mjs';
import {compareOrder,checkOrder} from '../src/manuscript/outline-order.mjs';

const project={title:'A second shore',creator:'The writer',media:'film',description:'A bell on the shore.'};
const step=(title,revision=null)=>({key:uuid(),title,detail:'',revision,needs:null});
const payload=steps=>({id:uuid(),title:'First shore',parent:null,fork:false,steps,note:'Private decision',medium:'all'});
const status=code=>e=>e.status===code;

function setup(store){
  const p=store.createProject(project),q=store.createProject(project);
  const {manuscript:book}=store,{outlines:plans,continuity}=book;
  const draft=(title,body,parent=null)=>book.save(p,{id:uuid(),parent,title,body}).id;
  const start=draft('Signal at dusk','Two knocks came through the hull.');
  const approval=uuid();
  book.decide(p,{id:approval,prior:null,revision:start,action:'approve'});
  const newer=draft('Signal at dawn','The horn was silent.',start);
  const crossing=draft('The crossing','Her oars stirred a trail of stars.');
  const end=draft('The reply','Her father answered with two knocks.');
  function guide(kind,name,revision,approval,follows=null){
    const reference=continuity.save(p,{id:uuid(),parent:null,medium:'all',kind,name,guidance:'Do not expose this instruction.',
      note:'Private source',anchor:{revision,approval,start:0,end:7},follows});
    const {review,prior}=continuity.desk(p,reference),pick=uuid();
    continuity.decide(p,{id:pick,reference,action:'use',review,prior});
    return pick;
  }
  const cue=guide('setup','Two knocks',start,approval);
  guide('payoff','The reply',end,null,cue);
  const steps=[step('The call',start),step('Row out',crossing),step('The reply',end)];
  steps.at(-1).needs=steps[0].key;
  return {p,q,book,plans,steps,approval,start,newer,crossing,end};
}

test('six outlines keep their own order, approvals and fork point through an upgrade and restart',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-outlines-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const file=join(root,'studio.sqlite');
  const original=openStudio(file);
  let ctx;
  try{ctx=setup(original);}finally{original.close();}
  const old=new DatabaseSync(file);
  old.exec('DROP TABLE story_outline; PRAGMA user_version=235;');
  old.close();
  const {p,q,steps,start,newer,approval}=ctx;
  const store=openStudio(file),first=payload(steps);
  const fork=[...steps].reverse();
  const alt={...first,id:uuid(),parent:first.id,fork:true,steps:fork};
  try{
    const {outlines:desk}=store.manuscript;
    assert.equal(desk.save(p,first),first.id);
    desk.save(p,alt);
    desk.save(p,{...first,id:uuid(),steps:steps.slice(0,1),parent:first.id});
    assert.equal(desk.save(p,first),first.id);
    assert.throws(()=>desk.save(p,{...alt,id:uuid(),fork:false}),status(409));
    for(let i=0;i<4;i++)desk.save(p,{...alt,id:uuid(),title:'Other '+i});
    assert.throws(()=>desk.open(q,alt.id),status(404));
    assert.throws(()=>desk.save(q,{...alt,id:uuid()}),status(404));
    assert.throws(()=>desk.save(q,payload(steps)));
    for(const bad of [[],[steps[2]],[steps[0],steps[0]],[steps[0],step('Again',newer)],
      [step('  ')],[{...steps[0],needs:steps[0].key}],[{...steps[1],body:'extra'}]])
      assert.throws(()=>desk.save(p,payload(bad)));
    assert.throws(()=>desk.save(p,{...first,note:'Different note'}),status(409));
  }finally{store.close();}
  const reopened=openStudio(file);
  try{
    const {outlines:desk}=reopened.manuscript;
    assert.equal(desk.shelf(p).length,7);
    assert.equal(new Set(desk.shelf(p).map(v=>v.thread)).size,6);
    assert.equal(desk.open(p,alt.id).parent,first.id);
    assert.deepEqual(desk.open(p,first.id).steps,steps);
    assert.deepEqual(desk.open(p,alt.id).steps,fork);
    assert.equal(reopened.manuscript.open(p,start).accepted.id,approval);
    assert.equal(reopened.manuscript.open(p,start).latest,newer);
  }finally{reopened.close();}
});

test('an insertion preserves common order and only relevant references flag a planned reveal',()=>{
  const a=step('One',uuid()),b=step('Two',uuid()),c=step('Three',uuid());
  const versions=[a,b,c].map(s=>[{id:s.revision,chapter:uuid()}]);
  const {changes,omitted}=compareOrder([step('Before'),a,c],[a,b,c],versions);
  assert.deepEqual(changes.get(c.key).labels,[]);
  assert.deepEqual(omitted,[b]);
  const links=[{name:'Signal',revision:c.revision,before:a.revision,needs:'The bell',medium:'film'}];
  assert.equal(checkOrder([c,a],links,'book').flat().length,0);
  assert.match(checkOrder([c,a],links,'film')[0][0].label,/comes before/);
  assert.match(checkOrder([c],links,'film')[0][0].label,/outside this order/);
  assert.equal(checkOrder([a,c],links,'film').flat().length,0);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('plan, reorder, fork and compare on a phone, then preview only the selected chapter versions',
  {skip:!chrome,timeout:60000},async t=>{
    const s=openStudio(':memory:');
    t.after(()=>s.close());
    const {p,plans,approval,start,book,end,crossing}=setup(s);
    const key=uuid();
    const server=createStudioServer({store:s,accessKey:key,runner:{}}).listen(0,'127.0.0.1');
    await once(server,'listening');
    t.after(async()=>{const done=once(server,'close');server.close();server.closeAllConnections();await done;});
    const origin='http://127.0.0.1:'+server.address().port,base=origin+'/studio/projects/'+p+'/manuscript';
    const locked=await fetch(base+'/outlines',{redirect:'manual'});
    assert.equal(locked.status,303);
    assert.match(locked.headers.get('location'),/^\/studio(?:\/sign-in)?(?:\?|$)/);
    const app=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>app.close());
    const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(8000);
    await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
    await page.goto(base+'/'+start);
    await page.getByRole('link',{name:'Outlines',exact:true}).tap();
    await page.waitForURL(base+'/outlines');
    const el=name=>page.locator('[data-ol-'+name+']');
    const row=i=>el('list').locator('button').nth(i);
    const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
    assert.ok(await fits());
    await el('collect').tap();
    await page.locator('input[name=title]').fill('Tide coming in');
    await el('revision').selectOption(start);
    await el('title').fill('Two knocks');
    await el('detail').fill('She hears the signal before the sun goes down.');
    await row(2).tap();
    await el('detail').fill('An answer comes from the shore she left behind.');
    await el('needs').selectOption({index:1});
    await page.getByText('Private reasoning',{exact:true}).tap();
    await page.locator('[name=note]').fill('Private hunch <keep> & test.');
    await page.getByRole('button',{name:'Save outline',exact:true}).tap();
    await page.waitForURL('**/outlines?plan=*');
    const original=plans.shelf(p)[0];
    await row(2).tap();
    await el('up').tap();
    await el('up').tap();
    assert.match(await el('warning').innerText(),/Two knocks/);
    await page.locator('.gb-coach').tap();
    const coach=page.locator('.gb-moment');
    assert.match(await coach.innerText(),/Beat 1 of 3 · Setup in beat 2/);
    await coach.locator('button').tap();
    assert.equal(await page.locator('.gb-specialist select').inputValue(),'@narrative-continuity-specialist');
    assert.doesNotMatch(await page.locator('.gb-specialist textarea').inputValue(),/Two knocks|Private hunch|shore/);
    await page.keyboard.press('Escape');
    await el('undo').tap();
    await el('position').selectOption('2');
    assert.equal(await el('warning').innerText(),'');
    await el('undo').tap();
    await el('up').tap();
    await el('title').fill('The reply comes first');
    await page.locator('input[name=title]').fill('Begin with the answer');
    await el('fork').tap();
    await page.waitForFunction(title=>document.querySelector('.ol h1')?.innerText===title,'Begin with the answer');
    const alt=plans.shelf(p)[0];
    assert.deepEqual(plans.open(p,alt.id).steps.map(x=>x.revision),[end,start,crossing]);
    assert.equal(plans.open(p,original.id).steps[0].revision,start);
    await page.getByRole('link',{name:'Compare with original'}).tap();
    await page.waitForURL(base+'/outlines?plan='+alt.id+'&against='+original.id);
    await el('prior').waitFor({state:'visible'});
    assert.match(await el('prior').innerText(),/Moved.*Rewritten/);
    assert.match(await el('warning').innerText(),/Setup comes later/);
    assert.ok(await fits());
    await page.setViewportSize({width:1260,height:860});
    assert.ok(await fits());
    await el('read').click();
    await page.waitForURL(base+'/reading?outline='+alt.id);
    await page.locator('input[name=title]').fill('The knock');
    await page.getByRole('button',{name:'Preview reading copy'}).click();
    await page.locator('[data-preview-text]').waitFor();
    const contents=await page.locator('body').innerText();
    assert.match(contents,/The reply[\s\S]+Signal at dusk[\s\S]+The crossing/);
    assert.doesNotMatch(await page.content(),/Private hunch|Begin with the answer|Do not expose|The horn was silent|shore she left behind/);
    assert.equal(book.open(p,start).accepted.id,approval);
    assert.deepEqual(errors,[]);
  });

function informed(steps,source=null){
  return {id:uuid(),actor:'Nell',fact:'Two knocks mean the missing boat is safe.',decision:steps[1].key,
    character:'opening',audience:steps[0].key,skip:'hidden',goal:'both',cue:'Listen for a reply on the radio.',source};
}

test('knowledge changes on the next beat, keeps deliberate secrets and separates a missed clue from an undecided one',()=>{
  const steps=['The call','Choose a route','The reply'].map(t=>step(t));
  const order=orderOf(steps),row=informed(steps);
  const read=(changes,medium='game',i)=>knowledgeAt({...row,...changes},order,medium,i);
  assert.equal(read({},'film',0).full.state,'character');
  assert.equal(read({},'book').full.state,'both');
  assert.equal(read({},'book').skip,null);
  assert.equal(read({}).skip.state,'character');
  assert.equal(read({}).skip.match,false);
  assert.ok(read({}).mismatch);
  assert.equal(read({skip:'same'}).skip.match,true);
  assert.equal(read({audience:row.decision}).full.state,'character');
  assert.equal(read({audience:row.decision},'all',2).full.state,'both');
  assert.equal(read({character:steps[2].key,goal:'audience'}).full.match,true);
  assert.equal(read({goal:'neither',character:'hidden',audience:'hidden'}).mismatch,false);
  assert.equal(read({skip:'unknown'}).skip.match,null);
  assert.equal(read({skip:'unknown'}).uncertain,true);
  assert.equal(read({character:'unknown'}).full.state,'unknown');
  assert.equal(read({goal:'open'}).full.match,null);
});

test('knowledge is bound to exact beats, medium, active guidance and outline history across migration',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-knowledge-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const file=join(root,'studio.sqlite');
  const old=openStudio(file);
  const {p,q,steps,start,approval,plans}=setup(old);
  const original=payload(steps);
  plans.save(p,original);
  old.close();
  const db=new DatabaseSync(file);
  db.exec('DROP TABLE outline_knowledge; PRAGMA user_version=257;');
  db.close();
  const s=openStudio(file);
  let saved,row;
  try{
    const {outlines,continuity}=s.manuscript;
    assert.deepEqual(outlines.open(p,original.id).knowledge,[]);
    const cue=continuity.desk(p,null).active.find(x=>x.kind==='setup');
    row=informed(steps,cue.pick);
    saved={...original,parent:original.id,id:uuid(),knowledge:[row]};
    for(const patch of [{decision:'opening'},{character:'same'},{audience:''},{skip:'kept'},{decision:uuid()},
      {goal:'unsure'},{source:cue.id},{actor:'\n'},{fact:''},{cue:'x'.repeat(161)},{hidden:true}]){
      assert.throws(()=>outlines.save(p,{...saved,knowledge:[{...row,...patch}]}));
    }
    const offProject=steps.map(step=>({...step,revision:null}));
    assert.throws(()=>outlines.save(q,{...payload(offProject),knowledge:[row]}),status(409));
    assert.throws(()=>outlines.save(p,{...saved,knowledge:[row,row]}),status(400));
    assert.equal(outlines.save(p,saved),saved.id);
    assert.equal(outlines.save(p,saved),saved.id);
    assert.throws(()=>outlines.save(p,{...saved,knowledge:[]}),status(409));
    const {review,prior}=continuity.desk(p,cue.id);
    continuity.decide(p,{id:uuid(),reference:cue.id,action:'withdraw',review,prior});
    assert.equal(outlines.save(p,saved),saved.id);
    const later={...original,parent:saved.id,id:uuid(),fork:true};
    assert.throws(()=>outlines.save(p,{...later,knowledge:[{...row,fact:'New claim'}]}),status(409));
    const retained=outlines.save(p,later);
    assert.deepEqual(outlines.open(p,retained).knowledge,[row]);
    assert.equal(s.manuscript.open(p,start).accepted.id,approval);
  }finally{s.close();}
  const copy=openStudio(file);
  try{
    assert.deepEqual(copy.manuscript.outlines.open(p,saved.id).knowledge,[row]);
    assert.throws(()=>copy.manuscript.outlines.open(q,saved.id),status(404));
  }finally{copy.close();}
});

test('step through a secret on a phone and compare a reveal before and after a change without sending notes', {skip:!chrome,timeout:42000},async t=>{
  const s=openStudio(':memory:');
  t.after(()=>s.close());
  const {p,plans,approval,start,book,steps}=setup(s);
  const first={...payload(steps),medium:'game'};
  plans.save(p,first);
  const key=uuid();
  const server=createStudioServer({store:s,accessKey:key,runner:{}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{const done=once(server,'close');server.close();server.closeAllConnections();await done;});
  const origin='http://127.0.0.1:'+server.address().port,base=origin+'/studio/projects/'+p+'/manuscript';
  const app=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(8500);
  await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin}});
  await page.goto(base+'/outlines?plan='+first.id);
  const el=name=>page.locator('[data-ol-'+name+']');
  const kn=name=>page.locator('[data-kn-'+name+']');
  const preview=()=>kn('result').innerText();
  const open=async()=>{
    await kn('desk').locator('summary').tap();
    // Opening a native details element queues its toggle handler for the next turn.
    if(new URL(page.url()).searchParams.get('plan')===first.id)await kn('remove').waitFor({state:'hidden'});
    else await kn('result').locator('strong').waitFor();
  };
  await open();
  await kn('add').tap();
  assert.equal(await kn('other').isVisible(),false);
  const fact=informed(steps);
  for(const k of ['actor','fact','cue'])await kn(k).fill(fact[k]);
  for(const k of ['character','audience','decision','skip','goal'])await kn(k).selectOption(fact[k]);
  await kn('source').selectOption({index:1});
  assert.match(await kn('link').innerText(),/Two knocks/);
  assert.match(await preview(),/Watch · Both know · As intended/);
  assert.match(await preview(),/Skip · Only the character knows · Check intent/);
  await kn('jump').tap();
  assert.equal(await kn('read').locator('svg').count(),3);
  assert.equal(await kn('read').locator('.kn-here').count(),3);
  await kn('before').tap();
  assert.match(await kn('read').innerText(),/Player\s+Doesn’t know/u);
  await kn('after').tap();
  assert.match(await kn('read').innerText(),/Player\s+Knows/u);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await el('remove').tap();
  assert.match(await el('status').innerText(),/Who knows/);
  await page.getByRole('button',{name:'Save next version'}).tap();
  await page.waitForURL(u=>u.searchParams.get('plan')!==first.id);
  const saved=plans.shelf(p)[0];
  await open();
  assert.equal(await kn('fact').inputValue(),fact.fact);
  await el('down').tap();
  assert.match(await preview(),/Watch · Only the character knows/);
  assert.match(await kn('difference').innerText(),/Saved order[\s\S]+Both know/);
  await el('undo').tap();
  assert.match(await preview(),/Watch · Both know/);
  await kn('skip').selectOption('same');
  assert.match(await preview(),/Skip · Both know · As intended/);
  await el('fork').tap();
  await page.waitForURL(u=>u.searchParams.get('plan')!==saved.id);
  const revised=plans.shelf(p)[0];
  await page.getByRole('link',{name:'Compare with original'}).tap();
  await page.waitForURL('**/outlines?plan='+revised.id+'&against='+saved.id);
  await open();
  await kn('difference').locator('strong').first().waitFor();
  assert.match(await kn('difference').innerText(),/Compared order[\s\S]+Only the character knows/);
  await page.setViewportSize({width:1240,height:830});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const path=base+'/'+revised.id+'/writers?with=order';
  const selection=JSON.stringify({version:4,first:revised.id,second:'order',start:0,count:3,details:true,
    move:null,writers:['game-writer','storyline-specialist'],rule:null,direction:'',references:[]});
  const response=await page.request.post(path,{headers:{Origin:origin},form:{selection}});
  assert.equal(response.status(),200);
  const packet=await response.text();
  for(const word of [fact.actor,fact.fact,fact.cue])assert.ok(!packet.includes(word));
  await el('read').click();
  await page.waitForURL(base+'/reading?outline='+revised.id);
  await page.locator('input[name=title]').fill('The knock');
  await page.getByRole('button',{name:'Preview reading copy'}).click();
  await page.locator('[data-preview-text]').waitFor();
  for(const word of [fact.actor,fact.fact,fact.cue])assert.ok(!(await page.content()).includes(word));
  assert.equal(book.open(p,start).accepted.id,approval);
  assert.deepEqual(errors,[]);
});
