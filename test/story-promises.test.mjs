import {test} from 'node:test';
import {randomUUID as uuid} from 'node:crypto';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {studio} from './fixtures/scene-studio.mjs';
import {questionsAndPayoffs} from '../src/manuscript/promises.mjs';

async function story(t){
  const env=await studio(t),{p,store}=env,book=store.manuscript,ct=book.continuity;
  const note='Unshared reasoning';
  const save=(title,body,parent=null)=>book.save(p,{id:uuid(),title,body,parent});
  const first=save('The crossing','The boat has two shadows. Why is there only one ticket?');
  const last=save('High water','The second shadow walks home alone.');
  const anchor=(chapter,start=0,end=chapter.body.length)=>({revision:chapter.id,approval:null,start,end});
  const draft=(kind,name,guidance,follows=null,details={})=>ct.save(p,{id:uuid(),parent:null,kind,name,guidance,
    follows,medium:'all',note,anchor:null,...details});
  function select(reference,action='use'){
    const {prior,review}=ct.desk(p,reference),id=uuid();
    ct.decide(p,{id,reference,prior,action,review});
    return id;
  }
  const plan=(title,revisions,options={},project=p)=>book.outlines.save(project,{
    id:uuid(),parent:null,fork:false,title,medium:'all',note,
    steps:revisions.map(revision=>({key:uuid(),title:'A step',detail:'A different private line',revision,needs:null})),...options});
  const before=plan('At low tide',[first.id,last.id]);
  const after=plan('Open on the return',[last.id,first.id],{parent:before,fork:true});
  const clue=select(draft('setup','Two shadows','Who else was on the boat?',null,{anchor:anchor(first,0,25)}));
  const film=draft('payoff','The second passenger','Let one shadow step ashore alone.',clue,
    {medium:'film',anchor:anchor(last)});
  const answer=select(film);
  const choice=draft('payoff','Meet at the pier','The player can call the shadow back.',clue,{medium:'game'});
  const view=(...plans)=>questionsAndPayoffs(ct.desk(p,null),book.catalog(p),plans.map(id=>book.outlines.open(p,id)));
  const url='/studio/projects/'+p+'/manuscript/continuity';
  return {...env,book,ct,first,last,save,anchor,draft,select,plan,before,after,clue,film,answer,choice,view,url};
}

test('a film payoff, a book mystery and an unselected game draft stay separate',async t=>{
  const {ct,p,view,clue,draft,select,choice,answer,film,before,after}=await story(t);
  assert.deepEqual(ct.desk(p,null).openSetups.map(x=>x.pick),[clue]);
  const mystery=draft('mystery','Leave it unsaid','The reader decides whether the crossing was real.',clue,{medium:'book'});
  select(mystery);
  const current=view(before,after),lines=current.sourceRows[0].lines;
  assert.deepEqual(current.totals,{review:0,open:1,answered:1,mystery:1});
  assert.deepEqual(lines.map(x=>x.state),['mystery','answered','open']);
  assert.deepEqual(lines[1].outcomes[0].positions.map(x=>x.type),['later','early']);
  assert.equal(lines[2].drafts[0].id,choice);
  select(choice);
  assert.equal(ct.desk(p,null).openSetups.length,0);
  const second=draft('mystery','Withhold the reveal','Try an ending in fog.',clue,{medium:'film'});
  select(second);
  assert.equal(view().sourceRows[0].lines[1].conflict,true);
  select(second,'withdraw');
  select(draft('question','Other ticket','Where is it?',answer,{medium:'film'}));
  assert.equal(view().totals.open,1);
  select(film,'withdraw');
  assert.equal(view().totals.review,1);
  assert.equal(view().totals.open,1);
  assert.equal(ct.desk(p,null).openSetups[0].pick,clue);
});

test('check the exact words in the same chapter, a different revision and an omitted chapter',async t=>{
  const {p,book,view,ct,select,draft,anchor,first,last,plan,before,save}=await story(t);
  const question=select(draft('question','Ticket','Who kept the ticket?',null,{medium:'book',anchor:anchor(first,26)}));
  select(draft('payoff','Again','The first image was the answer.',question,{medium:'book',anchor:anchor(first,0,25)}));
  select(draft('payoff','Overlap','Look at a word twice.',question,{medium:'book',anchor:anchor(first,24,30)}));
  const early=select(draft('question','Another passenger','Who boarded?',null,{medium:'book',anchor:anchor(first,0,25)}));
  select(draft('payoff','Only one','Read the ticket.',early,{medium:'book',anchor:anchor(first,26)}));
  const missing=plan('Short',[last.id],{medium:'book'});
  const current=view(before,missing);
  const checks=current.sourceRows.slice(1).flatMap(x=>x.lines[0].outcomes.map(y=>y.positions));
  assert.deepEqual(checks.map(x=>x[0].type),['early','overlap','later']);
  assert.match(checks[0][1].text,/missing chapter/);
  assert.equal(current.sourceRows[0].lines[1].outcomes[0].positions.length,1);
  const newer=save('The return',last.body,last.id);
  const changed=plan('At low tide',[first.id,newer.id],{parent:before});
  assert.equal(view(changed).sourceRows[0].lines[1].state,'review');
  const previous=ct.desk(p,null).active.find(x=>x.kind==='payoff'&&x.medium==='film');
  select(draft('payoff','A new answer','Recheck the shadow.',previous.follows,
    {parent:previous.id,medium:'film',anchor:anchor(newer)}));
  const positions=view(before,changed).sourceRows[0].lines[1].outcomes[0].positions;
  assert.match(positions[0].text,/another chapter version/);
  assert.equal(positions[0].plan.latest,false);
  assert.equal(positions[1].type,'later');
  assert.equal(book.open(p,last.id).body,last.body);
});

test('only a direct decision answers a question and replacing the source retires the old link',async t=>{
  const {clue,view,draft,select,ct,p}=await story(t);
  const root=draft('question','The price','Who paid for the crossing?');
  const pick=select(root);
  const beat=select(draft('beat','The coin','One coin remains.',pick));
  select(draft('payoff','The toll','The fare was double.',beat));
  const old=draft('payoff','The receipt','The receipt names the ferryman.',pick);
  assert.equal(view().totals.open,5);
  assert.equal(view().separate.length,1);
  select(old);
  assert.equal(view().totals.open,2);
  select(draft('question','The fare','Who paid for the second passenger?',null,{parent:root}));
  const replaced=view();
  assert.equal(replaced.totals.open,5);
  assert.match(replaced.separate.find(x=>x.id===old).issue,/replaced/);
  assert.equal(ct.desk(p,null).openSetups[0].pick,clue);
});

test('project-private question review rejects forged links and reveals no private notes',async t=>{
  const {url,send,plan,other,before,after,clue,answer,draft,select}=await story(t);
  const outside=plan('Other outline',[null],{},other);
  const route=url+'?promises=1';
  assert.equal((await send(route+'&plan='+outside)).status,404);
  const q=select(draft('question','<script>bad()</script>','A question for a reader.',null,{medium:'book'}));
  for(const suffix of ['?promises=0','?promises=1&plan='+before+'&against='+before,'?promises=1&show=bogus',
    '?promises=1&medium=all&medium=film','?promises=1&other=1','?topic=payoff',
    '?after='+answer+'&topic=payoff','?after='+clue+'&topic=setup','?after='+q+'&medium=game&topic=payoff',
    '?medium=film','?after='+q+'&topic=__proto__']){
    assert.equal((await send(url+suffix)).status,400,suffix);
  }
  const response=await send(route+'&plan='+before+'&against='+after);
  assert.equal(response.status,200);
  assert.match(response.headers.get('cache-control'),/no-store/);
  const html=await response.text();
  assert.match(html,/&lt;script&gt;bad/);
  assert.doesNotMatch(html,/Unshared reasoning|different private line|<script>bad|second shadow walks home/);
  assert.match(html,/Payoff first/);
  assert.doesNotMatch(await (await send(route+'&medium=game')).text(),/second passenger|A question for a reader/);
});

test('check both outlines and deliberately leave a mystery on the phone',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
    const {origin,accessKey,url,clue,ct,p,before,after}=await story(t);
    const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:360,height:780},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(5000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    await page.goto(origin+url);
    const link=name=>page.getByRole('link',{name,exact:true});
    const width=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await link('Questions and payoffs').click();
    await page.locator('.qp-tools summary').click();
    await page.locator('[name=plan]').selectOption(before);
    await page.locator('[name=against]').selectOption(after);
    await page.getByRole('button',{name:'Apply',exact:true}).click();
    await page.locator('[data-qp-order=early]').waitFor();
    await width();
    await page.locator('[data-format=book]').getByText('Leave open on purpose').click();
    await page.locator('[data-ct-edit]').waitFor();
    const form=page.locator('[data-ct-edit]');
    assert.equal(await form.locator('[name=kind]').inputValue(),'mystery');
    assert.equal(await form.locator('[name=medium]').inputValue(),'book');
    assert.equal(await form.locator('[name=follows]').inputValue(),clue);
    await form.locator('[name=name]').fill('No second name');
    await form.locator('[name=guidance]').fill('The reader decides who else crossed.');
    await form.locator('[data-ct-save]').click();
    await page.locator('[data-ct-decide=use]').waitFor();
    assert.equal(ct.desk(p,null).active.length,2);
    await page.locator('[data-ct-decide=use]').click();
    await page.locator('[data-ct-decide=withdraw]').waitFor();
    await link('Questions and payoffs').click();
    await page.locator('[data-format=book][data-qp-state=mystery]').waitFor();
    await width();
    await page.locator('.qp-tabs a').filter({hasText:/^Open /u}).click();
    await page.locator('[data-format=game] .qp-draft').waitFor();
    assert.equal(await page.locator('[data-qp-state]').count(),1);
    await link('Plan a payoff').click();
    await form.waitFor();
    assert.equal(await form.locator('[name=medium]').inputValue(),'game');
    assert.equal(await form.locator('[name=kind]').inputValue(),'payoff');
    assert.deepEqual(errors,[]);
  });
