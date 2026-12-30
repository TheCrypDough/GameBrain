import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID as uuid} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright-core';
import {borrowedHour,tideMarks} from '../src/story-lab/borrowed-hour.mjs';
import {sceneTrial} from '../src/manuscript/scene-trial.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';

const hidden='A private rehearsal note.';
const clue='She leaves a white glove tied to the bell rope.';
const result='At dawn the ferryman brings the glove back and offers her a seat.';
function fixture(store){
  const create=()=>store.createProject({title:'The crossing',creator:'Studio',description:'A decision at the pier.',media:'content'});
  const p=create(),other=create(),book=store.manuscript,ct=book.continuity;
  const body='A bell rings twice.';
  const chapter=book.save(p,{id:uuid(),title:'Low tide',body:body+'\n'+body,parent:null});
  const approval=uuid();
  book.decide(p,{id:approval,action:'approve',revision:chapter.id,prior:null});
  const anchor={revision:chapter.id,start:body.length+1,end:chapter.body.length,approval};
  const draft=(kind,name,guidance,follows=null,details={})=>ct.save(p,{id:uuid(),parent:null,
    kind,name,guidance,follows,note:hidden,anchor:null,medium:'all',...details});
  const use=reference=>{
    const {review,prior}=ct.desk(p,reference);
    const id=uuid();
    ct.decide(p,{id,reference,prior,action:'use',review});
    return id;
  };
  const old=draft('motive','The keeper','Keep the last ferry away.');
  const motive=use(old);
  const detail=draft('setup','The rope','She cuts the bell rope.',motive,{anchor});
  const sign=use(detail);
  const consequence=draft('payoff','The return','The ferryman rows home alone.',sign);
  const end=use(consequence);
  const line=use(draft('voice','The ferryman','The ferryman never says goodbye.',motive,{medium:'game'}));
  const next=draft('motive','The keeper','Convince the ferryman to come back for her.',null,{parent:old});
  const plan=()=>{
    const {review,prior}=ct.desk(p,next);
    return {id:uuid(),reference:next,prior,review,entries:[{pick:sign,guidance:clue},{pick:end,guidance:result}]};
  };
  return {p,other,book,ct,draft,body,chapter,approval,anchor,detail,consequence,old,next,motive,sign,end,line,plan};
}

function traceFixture(store){
  const f=fixture(store);
  const {p,book,approval,chapter,body,anchor}=f;
  const pin={decision:approval,start:anchor.start,end:anchor.end};
  const title='The second bell';
  const scene={...borrowedHour,title,want:'Keep the last ferry away.',clue:'The rope is cut.',
    reminder:'The bell rope is cut. Which boat can hear me?',rightLater:'The ferryman rows home alone.'};
  const game=(title,pin)=>store.storyLab.save(p,{id:uuid(),parent:null,passage:pin,fact:null,scene:{...scene,title}},tideMarks);
  const chosen=game(title,pin);
  game('Unrelated first occurrence',{decision:approval,start:0,end:body.length});
  store.chapterFilms.save(p,chapter.id,pin,{id:uuid(),title:'Rope',intent:hidden,format:'landscape',
    name1:'Rope',picture1:'The bell waits.',notes1:'',frames1:'48',
    name2:'Bow',picture2:'A dark boat turns.',notes2:'',frames2:'72',
    name3:'Wave',picture3:'A ripple reaches shore.',notes3:'',frames3:'36'});
  store.screenplays.save(p,{id:uuid(),parent:null,fork:false,title:'A call',scenes:[
    {key:uuid(),heading:'EXT. DOCK - NIGHT',body:'One pull. Then silence.',source:{...pin,start:pin.start+2},notes:hidden}]});
  const later=book.save(p,{id:uuid(),parent:null,title:'At dawn',body:'An empty wharf.'});
  const step=(title,revision=null,needs=null)=>({key:uuid(),title,detail:hidden,revision,needs});
  const first=step('The rope',chapter.id),second=step('The return',later.id,first.key),third=step('The empty harbour',null,second.key);
  const outline={id:uuid(),title:'The late ferry',parent:null,fork:false,note:hidden,medium:'all',
    steps:[first,second,third,step('Another strand')]};
  book.outlines.save(p,outline);
  const newer=book.outlines.save(p,{...outline,id:uuid(),parent:outline.id,title:'Shoreline',steps:[second,first,third]});
  book.outlines.save(p,{...outline,id:uuid(),parent:outline.id,title:'Reversed',fork:true,steps:[{...first,needs:third.key},second,third]});
  return {...f,chosen,later,second,newer,game,pin};
}

test('only matching playable guidance can enter a rehearsal, and new selections expire the old review',t=>{
  const s=openStudio(':memory:');
  t.after(()=>s.close());
  const {p,other,book,ct,old,next,plan,chosen,chapter,approval,game,pin,body}=traceFixture(s);
  const read=()=>sceneTrial(book,p,chosen.id,next);
  const first=read();
  assert.deepEqual(first.rows.map(r=>r.topic),['motive','motive','setup','payoff']);
  assert.ok(first.rows[0].proposal);
  assert.ok(!JSON.stringify(first).includes(hidden));
  assert.throws(()=>sceneTrial(book,other,chosen.id,next),{status:404});
  const wrong=game('The first bell',{...pin,start:0,end:body.length});
  assert.throws(()=>sceneTrial(book,p,wrong.id,next),{status:409});
  ct.reviseTogether(p,plan());
  const changed=read();
  assert.notEqual(changed.receipt,first.receipt);
  assert.deepEqual(changed.rows.map(r=>r.guide),['Convince the ferryman to come back for her.',clue,result]);
  assert.throws(()=>sceneTrial(book,p,chosen.id,old),{status:409});
  book.decide(p,{id:uuid(),action:'withdraw',revision:chapter.id,prior:approval});
  assert.throws(read,{status:409});
});

test('try a new motive, clue, recovery and one ending on a phone, keep only an explicit new take',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:52000},async t=>{
  const s=openStudio(':memory:'),key=uuid(),{p,next,chosen,book,ct,plan,chapter,approval}=traceFixture(s);
  const server=createStudioServer({store:s,accessKey:key,runner:{}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
    s.close();
  });
  const origin='http://127.0.0.1:'+server.address().port,base=origin+'/studio/projects/'+p;
  const url=base+'/manuscript/continuity?ref='+next+'&trace=1#production';
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:360,height:780},hasTouch:true,isMobile:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key}});
  const find=selector=>page.locator(selector),tap=selector=>find(selector).tap();
  await page.goto(url);
  const link=origin+await find('[data-cc-try]').getAttribute('href');
  const response=await page.goto(link);
  assert.equal(response.status(),200);
  assert.match(response.headers()['cache-control'],/no-store/);
  assert.ok(!(await response.text()).includes(hidden));
  const from=find('[data-wi-from]'),to=find('[data-wi-to]'),words=find('[data-wi-words]');
  await page.waitForFunction(()=>!document.querySelector('[data-wi-apply]').disabled);
  assert.match(await from.locator('option:checked').innerText(),/Draft/);
  assert.equal(await to.inputValue(),'want');
  await tap('[data-wi-apply]');
  const draft=await page.evaluate(()=>{
    const form=document.querySelector('[data-scene-form]');
    return {action:form.action,form:Object.fromEntries(new FormData(form))};
  });
  assert.equal(draft.form.want,'Convince the ferryman to come back for her.');
  assert.equal(s.storyLab.open(p,chosen.id).latest,chosen.id);
  ct.reviseTogether(p,plan());
  await tap('[data-wi-save]');
  await page.locator('[data-wi-warning]').filter({hasText:/guidance changed/}).waitFor();
  assert.equal(await find('[name=want]').inputValue(),draft.form.want);
  const stale=await page.request.post(draft.action,{form:draft.form,headers:{origin},maxRedirects:0});
  assert.equal(stale.status(),409);
  assert.equal(s.storyLab.open(p,chosen.id).latest,chosen.id);
  await page.goto(url);
  await tap('[data-cc-try]');
  await tap('[data-wi-apply]');
  await from.selectOption('1');
  assert.equal(await words.inputValue(),clue);
  await words.fill('a'.repeat(136));
  assert.ok(await find('[data-wi-apply]').isDisabled());
  await tap('[data-wi-reset]');
  await tap('[data-wi-apply]');
  await to.selectOption('reminder');
  const recovery='The white glove still hangs on the rope. Who will notice?';
  await words.fill(recovery);
  await tap('[data-wi-save]');
  assert.match(await find('[data-wi-status]').innerText(),/discard/);
  await tap('[data-wi-apply]');
  await from.selectOption('2');
  await to.selectOption('rightLater');
  await tap('[data-wi-apply]');
  await tap('[data-wi-undo]');
  assert.equal(await find('[data-wi-current]').innerText(),chosen.scene.rightLater);
  await tap('[data-wi-apply]');
  await tap('[data-wi-summary]');
  assert.match(await find('[data-wi-diff]').innerText(),/white glove/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await tap('[data-wi-start="control"]');
  assert.equal(await find('[data-clue]').innerText(),clue);
  assert.equal(await find('[data-line]').innerText(),chosen.scene.line);
  assert.ok(await find('[data-control]').isVisible());
  await tap('[data-wi-back]');
  await tap('[data-wi-start="skip"]');
  assert.equal(await find('[data-line]').innerText(),recovery);
  assert.equal(await find('[data-clue]').innerText(),clue);
  assert.ok(await find('[data-choice=left]').isVisible());
  await tap('[data-choice=right]');
  await tap('[data-next-beat]');
  assert.equal(await find('[data-line]').innerText(),result);
  await tap('[data-wi-back]');
  await tap('[data-wi-start="film"]');
  await tap('[data-pause]');
  await tap('[data-next-beat]');
  assert.equal(await find('[data-clue]').innerText(),clue);
  assert.equal(s.storyLab.open(p,chosen.id).latest,chosen.id);
  await tap('[data-wi-back]');
  await tap('[data-wi-save]');
  await page.waitForURL(url=>url.pathname.includes('/story-lab/')&&!url.pathname.endsWith('/edit'));
  const saved=s.storyLab.open(p,page.url().split('/').pop());
  assert.equal(saved.parent,chosen.id);
  assert.equal(saved.status,'draft');
  assert.deepEqual(saved.scene,{...chosen.scene,want:draft.form.want,clue,reminder:recovery,rightLater:result});
  assert.deepEqual(saved.passage,chosen.passage);
  assert.deepEqual(saved.location,chosen.location);
  assert.equal(book.open(p,chapter.id).accepted.id,approval);
  assert.deepEqual(s.storyLab.open(p,chosen.id).scene,chosen.scene);
  assert.deepEqual(errors,[]);
  await page.goto(url);
  assert.equal(await find('[data-cc-try]').count(),1);
  assert.ok((await find('[data-cc-try]').getAttribute('href')).includes(saved.id));

  // A take missing its clue has no player yet. Repair and save without playing.
  const incomplete=s.storyLab.save(p,{id:uuid(),parent:saved.id,fact:null,scene:{...saved.scene,clue:''}});
  await page.reload();
  await tap('[data-cc-try]');
  await page.waitForFunction(()=>document.querySelector('[data-wi-to]').options.length>0);
  assert.ok(await find('[data-theater]').isHidden());
  await from.selectOption('1');
  await tap('[data-wi-apply]');
  await tap('[data-wi-save]');
  await page.waitForURL(url=>url.pathname.includes('/story-lab/')&&!url.pathname.endsWith('/edit'));
  const repaired=s.storyLab.open(p,page.url().split('/').pop());
  assert.equal(repaired.parent,incomplete.id);
  assert.equal(repaired.scene.clue,clue);
  assert.deepEqual(errors,[]);
});

test('follow exact guidance into alternatives, overlapping selections and earlier approvals without mutating them',t=>{
  const s=openStudio(':memory:');
  t.after(()=>s.close());
  const {book,ct,p,other,old,next,chosen,later,chapter,approval,sign,plan,game,pin}=traceFixture(s);
  assert.throws(()=>book.trace(other,next),{status:404});
  const inspect=key=>book.trace(p,key);
  const review=inspect(next);
  assert.equal(review.entries[0].id,old);
  assert.equal(review.proposal.id,next);
  assert.equal(review.entries.length,4);
  assert.equal(review.entries[2].parent,review.entries[1].id);
  assert.equal(review.orders.length,2);
  assert.equal(review.orders[1].title,'Shoreline');
  assert.equal(review.orders[1].beats[0].needs,2);
  assert.ok(review.orders.every(o=>o.beats.length===3));
  assert.ok(review.chapters.has(later.id));
  assert.equal(review.passages.length,2);
  const [exact,part]=review.passages;
  assert.equal(exact.boards,1);
  assert.deepEqual(exact.takes.map(t=>t.id),[chosen.id]);
  assert.equal(exact.links[0].exact,true);
  assert.equal(part.links[0].exact,false);
  assert.equal(part.scripts,1);
  assert.ok(!JSON.stringify(review).includes(hidden));
  const result=ct.reviseTogether(p,plan());
  assert.equal(result,next);
  assert.equal(inspect(next).proposal,null);
  assert.equal(inspect(next).entries.length,3);
  assert.equal(inspect(old).entries.length,4);
  assert.ok(ct.packet(p,[{pick:sign,quote:false}]).changed);
  const withdraw=uuid(),again=uuid();
  book.decide(p,{id:withdraw,action:'withdraw',revision:chapter.id,prior:approval});
  book.decide(p,{id:again,action:'approve',revision:chapter.id,prior:withdraw});
  game('Same words, new approval',{...pin,decision:again});
  const changed=inspect(next);
  assert.equal(changed.passages[0].takes.length,1);
  assert.equal(changed.passages[0].takes[0].id,chosen.id);
  assert.equal(changed.chapters.get(chapter.id).decision,again);
  assert.equal(s.storyLab.open(p,chosen.id).scene.want,'Keep the last ferry away.');
});

test('a phone can follow the second occurrence to a chapter and skip to the original decision',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:48000},async t=>{
  const s=openStudio(':memory:'),key=uuid(),{p,next,chosen,second,book,chapter,approval}=traceFixture(s);
  const server=createStudioServer({store:s,accessKey:key,runner:{}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
    s.close();
  });
  const origin='http://127.0.0.1:'+server.address().port,base=origin+'/studio/projects/'+p+'/manuscript';
  const url=base+'/continuity?ref='+next;
  assert.notEqual((await fetch(url+'&trace=1',{redirect:'manual'})).status,200);
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:360,height:780},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(9000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key}});
  await page.goto(url+'#reference');
  const link=page.locator('[data-ct-trace]');
  const go=await link.getAttribute('href');
  const response=await page.goto(origin+go);
  assert.equal(response.status(),200);
  assert.match(response.headers()['cache-control'],/no-store/);
  const text=await page.locator('[data-consequences]').innerText();
  assert.ok(!text.includes(hidden)&&!text.includes('Unrelated first occurrence'));
  assert.match(text,/Setup comes later/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const beat=page.locator('[data-cc-beat] a[href$="#beat-'+second.key+'"]').first();
  const target=await beat.getAttribute('href');
  await page.goto(origin+target);
  assert.equal(await page.locator('[data-ol-title]').inputValue(),'The return');
  await page.goto(origin+go);
  await page.locator('[data-cc-play]').tap();
  await page.locator('[data-view=play]').tap();
  await page.locator('[data-skip]').tap();
  assert.match(await page.locator('[data-line]').innerText(),/rope is cut/);
  await page.locator('[data-choice=right]').tap();
  await page.locator('[data-next-beat]').tap();
  assert.match(await page.locator('[data-observed]').innerText(),/ferryman rows home alone/);
  assert.equal(book.open(p,chapter.id).accepted.id,approval);
  assert.equal(s.storyLab.open(p,chosen.id).latest,chosen.id);
});

test('an author can change linked guidance in one transaction, with exact passages and old approvals intact',t=>{
  const home=mkdtempSync(join(tmpdir(),'gb-linked-review-')),file=join(home,'studio.sqlite');
  let s=openStudio(file);
  t.after(()=>{s.close();rmSync(home,{recursive:true,force:true});});
  const {p,other,ct,plan,next,old,sign,detail,consequence,chapter,approval,anchor,line}=fixture(s);
  const edit=plan(),[a,b]=edit.entries;
  assert.throws(()=>ct.reviseTogether(other,edit));
  for(const entries of [[],[b],[a,a],[a,{...b,guidance:' '}],[a,{...b,pick:uuid()}],[{...a,note:hidden}]]){
    assert.throws(()=>ct.reviseTogether(p,{...edit,entries}));
  }
  const db=new DatabaseSync(file);
  try{
    db.exec(`CREATE TRIGGER reject_final BEFORE INSERT ON writing_change_item
      WHEN NEW.position=2 BEGIN SELECT RAISE(ABORT,'test interruption'); END`);
    assert.throws(()=>ct.reviseTogether(p,edit),/test interruption/);
    assert.equal(ct.desk(p,next).used.id,old);
    assert.equal(ct.desk(p,detail).latest.version,1);
    assert.equal(db.prepare('SELECT count(*) AS n FROM writing_change').get().n,0);
    db.exec('DROP TRIGGER reject_final');
  }finally{db.close();}
  assert.equal(ct.reviseTogether(p,edit),next);
  assert.throws(()=>ct.reviseTogether(p,{...edit,entries:[a]}));
  assert.throws(()=>ct.reviseTogether(other,edit));
  s.close();
  s=openStudio(file);
  const {manuscript:book}=s,live=book.continuity;
  assert.equal(live.reviseTogether(p,edit),next);
  const change=live.desk(p,next).change;
  assert.deepEqual(change.map(x=>x.previous),[old,detail,consequence]);
  assert.ok(change.every(x=>x.version===2&&x.was===1));
  const [,newSign,newEnd]=change;
  const revised=live.desk(p,newSign.id);
  assert.deepEqual(revised.change,change);
  assert.equal(revised.row.private_note,hidden);
  assert.equal(revised.row.start,anchor.start);
  assert.equal(revised.row.approval,approval);
  assert.equal(revised.before.id,next);
  assert.equal(live.desk(p,newEnd.id).before.id,newSign.id);
  assert.equal(live.desk(p,consequence).row.guidance,change[2].before);
  assert.equal(book.open(p,chapter.id).accepted.id,approval);
  assert.equal(book.open(p,chapter.id).body,chapter.body);
  assert.ok(live.packet(p,[{pick:sign,quote:true}]).changed);
  assert.ok(live.packet(p,[{pick:line,quote:false}],'game').changed);
  const picks=[revised.used.pick,live.desk(p,newEnd.id).used.pick];
  for(const medium of ['book','game','film']){
    const packet=live.packet(p,picks.map((pick,i)=>({pick,quote:i===0})),medium);
    assert.equal(packet.changed,false);
    assert.deepEqual(packet.words.map(x=>x.guide),[clue,result]);
    assert.equal(packet.words[0].passage,'A bell rings twice.');
    assert.ok(!JSON.stringify(packet).includes(hidden));
  }
});

test('a new draft, a different medium or a revoked passage cannot silently join a linked review',t=>{
  const s=openStudio(':memory:');t.after(()=>s.close());
  const {p,ct,plan,detail,book,next,draft,chapter,approval,motive}=fixture(s);
  const original=plan();
  const blocked=draft('setup','A separate idea','A later draft.',motive,{parent:detail});
  assert.throws(()=>ct.reviseTogether(p,original),/changed/);
  assert.throws(()=>ct.reviseTogether(p,plan()),/earlier/);
  assert.equal(ct.desk(p,detail).latest.id,blocked);
  const film=draft('motive','At sea','Buy the boat.',null,{parent:next,medium:'film'});
  assert.ok(ct.desk(p,film).effects.every(x=>x.block));
  const fresh=fixture(s),stale=fresh.plan();
  fresh.book.decide(fresh.p,{id:uuid(),revision:fresh.chapter.id,action:'withdraw',prior:fresh.approval});
  assert.throws(()=>fresh.ct.reviseTogether(fresh.p,stale),/changed/);
  assert.throws(()=>fresh.ct.reviseTogether(fresh.p,fresh.plan()),/earlier/);
  assert.equal(book.open(p,chapter.id).accepted.id,approval);
});

test('a phone can compare linked revisions, edit after preview, and leave one branch paused',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:45000},async t=>{
  const store=openStudio(':memory:'),key=uuid();
  const {p,next,ct}=fixture(store);
  const server=createStudioServer({store,accessKey:key,runner:{}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
    store.close();
  });
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/studio/projects/'+p+'/manuscript/continuity';
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[],sent=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST')sent.push(r);});
  page.setDefaultTimeout(7000);
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key}});
  await page.goto(url+'?ref='+next+'#reference');
  const find=name=>page.locator('[data-ct-'+name+']');
  const check=find('include'),edit=find('line-text');
  assert.equal(await check.count(),3);
  assert.ok(await check.nth(1).isDisabled());
  await check.first().check();
  await edit.first().fill(clue);
  await check.nth(1).check();
  await edit.nth(1).fill(result);
  await check.first().uncheck();
  assert.ok(await find('check').isDisabled());
  assert.match(await find('progress').textContent(),/unchecked/);
  await check.first().check();
  await check.nth(1).check();
  assert.equal(await edit.nth(1).inputValue(),result);
  await find('check').tap();
  assert.equal(await find('summary').locator('.ct-diff').count(),3);
  assert.ok(await find('apply').isEnabled());
  await edit.first().fill('A spare glove.');
  assert.ok(await find('confirm').isHidden());
  await edit.first().fill(clue);
  await find('check').tap();
  assert.match(await find('paused').innerText(),/1 linked reference/);
  assert.equal(sent.length,0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await find('apply').tap();
  await page.locator('#linked-history').waitFor();
  assert.equal(await page.locator('#linked-history .ct-diff').count(),3);
  assert.equal(new URL(page.url()).hash,'#linked-history');
  assert.equal(sent.length,1);
  assert.equal(sent[0].url(),url+'?review=linked');
  assert.ok(!new URLSearchParams(sent[0].postData()).get('data').includes(hidden));
  assert.equal(ct.desk(p,null).active.filter(x=>x.issue).length,1);
  assert.equal(await page.locator('#linked-history').getByText(result,{exact:true}).count(),1);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
});
