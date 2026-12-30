import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID as uuid} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright-core';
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
