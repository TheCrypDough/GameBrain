import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { test } from 'node:test';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { openStudio } from '../src/studio-store.mjs';
import { setup,host,sourceNotes,plan,problems,scores,trials } from './fixtures/round-host.mjs';

const template={
  title:'Carry the cue through a turn',
  when:'When a character turns away from the action.',
  steps:'Keep the signal audible. Hide its source. Repeat the action once with the picture alone.',
  limit:'Do not add a second signal. It can spoil the next reveal.',
  original:'yes',share:'yes'
};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

async function firstTrial(t,media='game',options={}){
  const data=await setup(t,media);
  const {rounds,p,other,start,add,ready,grade,tools,key,open}=data;
  const role=media==='film'?'cinematics-editorial-lead':'game-systems-lead';
  const id=await start();
  const stale=options.early?await add('Early'):null;
  ready(id,{role});
  const b=stale??await add('First fix');
  const proof=await grade(id,b,options.scores);
  const offer=(fields={},check=tools)=>rounds.methods.offer(p,id,proof,{...template,stamp:open(id).stamp,...fields},check);
  const request=async (baseline,title='Other project')=>{
    const source=key(baseline,other);
    return rounds.start(other,{...sourceNotes,id:randomUUID(),source,stamp:rounds.prepare(other,source).stamp,
      intent:title,problems},tools);
  };
  const planTrial=(round,method,more={})=>{
    const current=rounds.open(other,round);
    return rounds.ready(other,round,{stamp:current.stamp,primary:current.issues[0].id,...plan,role,
      method:method.id,methodStamp:method.sha,trial:'yes',...more});
  };
  async function review(round,candidate,extra={}) {
    const next=key(candidate,other);
    return rounds.compare(other,round,{stamp:rounds.open(other,round,next).stamp,candidate:next,results:trials,...scores,...extra},tools);
  }
  return {...data,id,b,proof,offer,request,planTrial,review,role};
}

async function secondTrial(t,media,options={}) {
  const data=await firstTrial(t,media);
  const {rounds,p,other,add,offer,request,planTrial,review,tools}=data;
  const method=await offer();
  const c=await add('Another world',other);
  const second=await request(c);
  const early=options.early?await add('Premature',other):null;
  planTrial(second,method);
  const d=early??await add('Later',other,options.same?'First fix':'Independent change');
  const outcome=await review(second,d,options.scores);
  const promote=(fields={},checks=tools)=>rounds.methods.save(other,second,outcome,
    {stamp:rounds.open(other,second).stamp,methodStamp:method.sha,original:'yes',used:'yes',approved:'yes',...fields},checks);
  return {...data,method,c,second,d,outcome,promote};
}

for (const media of ['game','film']) {
  test('one '+media+' method moves from two separate original projects to a private role guide',async t=>{
    const {dir,path,store,rounds,method,p,other,role,second,promote,close,proof,outcome,tools}=await secondTrial(t,media);
    assert.equal(method.role,role);
    assert.equal(rounds.methods.options(p).length,0);
    assert.equal(rounds.methods.options(other).length,1);
    assert.equal(rounds.open(other,second).plan.method.id,method.id);
    assert.equal(store.library.references(p).length,0);
    assert.equal(store.library.references(other).length,0);
    const {assetId,versionId}=await promote();
    assert.equal(rounds.methods.options(other).length,0);
    assert.ok(!store.library.references(p).length);
    const file=await readFile(join(dir,'library',versionId));
    const text=file.toString('utf8');
    const version=store.library.reference(other,versionId);
    assert.equal(version.sha256,sha(file));
    assert.equal(method.sha,version.sha256);
    for(const key of ['title','when','steps','limit'])assert.ok(text.includes(template[key]));
    for(const value of ['Crossing',proof,outcome,p,other,sourceNotes.strength,scores.notes,problems[0].observed,method.id,'Original project'])
      assert.ok(!text.includes(value),value);
    assert.ok(version.size<=4096);
    assert.equal(version.title,template.title);
    const q=store.missions.consultations;
    assert.deepEqual(q.guides(other,role),[]);
    q.changeGuide(other,role,versionId,'add');
    assert.deepEqual(q.guides(other,role).map(g=>g.id),[versionId]);
    assert.deepEqual(q.guides(p,role),[]);
    assert.equal(store.missions.list(other).length,0);
    await assert.rejects(()=>promote(),{status:409});
    assert.deepEqual(await readdir(join(dir,'library')),[versionId]);
    close();
    const reopened=openStudio(path);
    try{
      const saved=reopened.rounds.methods.status(other,second);
      assert.equal(saved.guide.assetId,assetId);
      assert.equal(saved.guide.versionId,versionId);
      assert.equal(saved.guide.comparison,outcome);
      assert.equal(reopened.missions.consultations.guides(other,role).length,1);
      await tools.libraryFiles.verify(reopened.library.reference(other,versionId));
    }finally{reopened.close()}
  });
}

test('a method must follow an improvement from a ready plan and explicit permission for just the supplied lines',async t=>{
  const {offer,rounds,other,tools}=await firstTrial(t);
  for(const invalid of [{original:''},{share:''},{title:'    '},{limit:''},{steps:' '},{steps:'x'.repeat(1500)},
    {when:'  '},{steps:'one\u0000two'},{title:'A\nB'}]){
    await assert.rejects(()=>offer(invalid),{status:400});
  }
  await assert.rejects(()=>offer({stamp:'old'}),{status:409});
  await assert.rejects(()=>offer({},{...tools,check(){throw new Error('Session expired')}}),/Session expired/u);
  assert.deepEqual(rounds.methods.options(other),[]);
  const card=await offer();
  assert.deepEqual(Object.keys(card).sort(),['id','limit','role','sha','steps','title','when']);
  await assert.rejects(()=>offer(),{status:409});
  for(const invalid of [{early:true},{scores:{feel:'1'}},{scores:{kept:'no'}},{scores:{verdict:'baseline'}},
    {scores:{results:[{result:'failed',notes:'Lost the cue.'},...trials.slice(1)]}}]){
    const data=await firstTrial(t,'game',invalid);
    await assert.rejects(()=>data.offer(),{status:409});
  }
});

test('a first success cannot become a reusable guide on its own or by copying an existing project',async t=>{
  const {id,p,other,rounds,add,offer,request,planTrial,review,tools,paths}=await firstTrial(t);
  const card=await offer();
  assert.throws(()=>rounds.methods.choice(p,card.id),{status:409});
  const reused=await add('Cloned',other,'A');
  const same=await request(reused);
  assert.throws(()=>planTrial(same,card),{status:409});
  const base=await add('New work',other);
  const second=await request(base);
  for(const wrong of [{methodStamp:'wrong'},{role:'npc-writer'},{trial:''},{method:randomUUID()}]){
    assert.throws(()=>planTrial(second,card,wrong));
    assert.equal(rounds.open(other,second).plan,null);
  }
  planTrial(second,card);
  const candidate=await add('A later version',other,'First fix');
  const secondReview=await review(second,candidate);
  const approve={stamp:rounds.open(other,second).stamp,methodStamp:card.sha,original:'yes',used:'yes',approved:'yes'};
  await assert.rejects(()=>rounds.methods.save(other,second,secondReview,approve,tools),{status:409});
  await assert.rejects(()=>rounds.methods.save(p,id,secondReview,approve,tools));
  assert.equal(rounds.methods.status(other,second).guide,null);
  assert.ok(paths.has(candidate));
});

test('stale files, changed evidence and later failed retests all hold the guide',async t=>{
  const {p,other,store,paths,method,dir,promote,tools,id,a,b,c,d,second,rounds}=await secondTrial(t);
  for(const bad of [{original:'no'},{used:'no'},{approved:'no'},{stamp:'old'},{methodStamp:'old'}]){
    await assert.rejects(()=>promote(bad));
  }
  for(const file of [a,b,c,d]){
    const path=paths.get(file);
    const original=await readFile(path);
    await writeFile(path,'different');
    await assert.rejects(()=>promote(),{status:409});
    await writeFile(path,original);
  }
  const earlier=rounds.open(p,id);
  const issue=earlier.issues[1].id;
  store.workbench.retest(p,issue,{revisionId:b,result:'failed',notes:'Now it disappears.'});
  await assert.rejects(()=>promote(),{status:409});
  assert.equal(rounds.methods.options(other).length,0);
  store.workbench.retest(p,issue,{revisionId:b,result:'passed',notes:'Confirmed under the original conditions.'});
  assert.equal(rounds.methods.options(other)[0].sha,method.sha);
  await assert.rejects(()=>promote({},{...tools,check(){throw new Error('Signed out')}}),/Signed out/u);
  const latest=rounds.open(other,second);
  store.workbench.retest(other,latest.issues[0].id,{revisionId:d,result:'failed',notes:'A new concern.'});
  await assert.rejects(()=>promote(),{status:409});
  assert.equal(store.library.references(other).length,0);
  assert.deepEqual(await readdir(join(dir,'library')).catch(e=>e.code==='ENOENT'?[]:Promise.reject(e)),[]);
});

test('a withdrawn offer is unavailable for future plans and the earlier trial cannot save it',async t=>{
  const {rounds,p,id,other,method,open,second,store,promote}=await secondTrial(t,'film');
  assert.throws(()=>rounds.methods.withdraw(other,second,method.id,open(id).stamp),{status:409});
  assert.throws(()=>rounds.methods.withdraw(p,id,method.id,'old'),{status:409});
  rounds.methods.withdraw(p,id,method.id,open(id).stamp);
  assert.equal(rounds.methods.options(other).length,0);
  assert.equal(rounds.methods.status(other,second).withdrawn,true);
  await assert.rejects(()=>promote(),{status:409});
  assert.equal(rounds.open(other,second).attempts.length,1);
  assert.equal(store.library.references(other).length,0);
});

test('a second trial must follow the plan and cannot trade one score for another',async t=>{
  for(const options of [{early:true},{scores:{visual:'2',feel:'5'}},{scores:{verdict:'inconclusive'}},
    {scores:{kept:'unclear'}},{scores:{visual:'3',feel:'2'}}]){
    const {promote}=await secondTrial(t,'film',options);
    await assert.rejects(()=>promote(),{status:409});
  }
});

test('only the two approved positive comparisons can create the document, even across a concurrent retest',async t=>{
  const {dir,path,tools,p,b,other,id,store,open,rounds,outcome,second,promote}=await secondTrial(t);
  const issue=open(id).issues[0].id;
  const original=tools.libraryFiles;
  const concurrent={...tools,libraryFiles:{...original,retainMethod(bytes,save){
    return original.retainMethod(bytes,file=>{
      store.workbench.retest(p,issue,{revisionId:b,result:'failed',notes:'Different camera.'});
      return save(file);
    });
  }}};
  await assert.rejects(()=>promote({},concurrent),{status:409});
  const shelf=join(dir,'library');
  assert.deepEqual(await readdir(shelf),[]);
  store.workbench.retest(p,issue,{revisionId:b,result:'passed',notes:'Confirmed.'});
  const db=new DatabaseSync(path);
  try{
    db.exec("CREATE TRIGGER hold_method BEFORE INSERT ON round_method_guide BEGIN SELECT RAISE(ABORT,'held before commit'); END");
    await assert.rejects(()=>promote(),/held before commit/u);
    assert.deepEqual(await readdir(shelf),[]);
    assert.equal(store.library.references(other).length,0);
    db.exec('DROP TRIGGER hold_method');
    const results=await Promise.allSettled([promote(),promote()]);
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    assert.equal(results.filter(r=>r.status==='rejected'&&r.reason.status===409).length,1);
    assert.equal(rounds.methods.status(other,second).guide.comparison,outcome);
    assert.equal((await readdir(shelf)).length,1);
    assert.equal(store.library.references(other).length,1);
  }finally{db.close()}
});

test('a trial can create a guide with no inherited notes, instructions, private project names or model requests',async t=>{
  const data=await firstTrial(t,'game',{scores:{notes:'Private first-world plot detail.'}});
  const {rounds,p,other,id,proof,add,request}=data;
  const {root,sign,send}=await host(t,data);
  const post=root+'/'+id+'?offer='+proof;
  const input={...template,stamp:rounds.open(p,id).stamp};
  assert.equal((await send(post,input)).status,401);
  await sign();
  assert.equal((await send(post,input,'https://other.invalid')).status,403);
  assert.equal((await send(post,{...input,project:other})).status,400);
  assert.equal((await send(post+'&withdraw='+id,input)).status,400);
  assert.equal((await send(post,input)).status,303);
  const [method]=rounds.methods.options(other);
  const second=await request(await add('New gate',other));
  const path='/studio/projects/'+other+'/review-rounds/'+second;
  const body=await(await send(path+'?method='+method.id)).text();
  assert.match(body,/Carry the cue through a turn/);
  assert.doesNotMatch(body,/Private first-world plot detail|Crossing the water/);
  assert.ok(!body.includes(id)&&!body.includes(proof)&&!body.includes(p));
  const withdraw=root+'/'+id+'?withdraw='+method.id;
  assert.equal((await send(withdraw,{stamp:input.stamp})).status,303);
  assert.equal((await send(path+'?method='+method.id)).status,409);
});

test('the narrow screen trial shows the exact text before a separate specialist assignment',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:60000},async t=>{
  const data=await firstTrial(t);
  const {store,id,other,rounds,add,request,review,role}=data;
  const {origin,accessKey,root}=await host(t,data);
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  try{
    const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
    page.setDefaultTimeout(6500);
    const failures=[];
    page.on('request',r=>{if(!r.url().startsWith(origin+'/'))failures.push('network')});
    page.on('response',r=>{if(r.status()>=400)failures.push(r.url().slice(-45))});
    page.on('pageerror',error=>failures.push(error.message));
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey},maxRedirects:0});
    const by=s=>page.locator(s);
    const field=name=>by('.rr-desk [name="'+name+'"]');
    const button=name=>page.getByRole('button',{name,exact:true}).tap();
    const widths=async()=>{
      for(const width of [1220,390,320]){
        await page.setViewportSize({width,height:812});
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      }
    };
    await page.goto(origin+root+'/'+id);
    await by('.rr-method summary').click();
    for(const name of ['title','when','steps','limit'])await field(name).fill(template[name]);
    await field('original').check();await field('share').check();
    await widths();
    await button('Offer for a second trial');
    await page.getByRole('button',{name:'Withdraw offer'}).waitFor();
    const card=rounds.methods.options(other)[0];
    const second=await request(await add('East quay',other));
    const path=origin+'/studio/projects/'+other+'/review-rounds/'+second;
    await page.goto(path);
    await by('.rr-method summary').click();
    await field('method').selectOption(card.id);
    await button('Read method');
    await by('.rr-guide-copy').waitFor();
    const expected=await by('.rr-guide-copy').textContent();
    assert.equal(sha(expected),card.sha);
    await field('trial').check();
    await field('change').fill('Let us hear the gull before we see the quay.');
    await field('test').fill('Can I follow the call across the turn?');
    await field('ready').check();await widths();
    await button('Mark ready');await by('.rr-role').waitFor();
    await review(second,await add('Opening the second gate',other));
    await page.goto(path);
    await by('.rr-outcome .rr-method summary').click();
    assert.equal(await by('.rr-outcome .rr-guide-copy').textContent(),expected);
    for(const key of ['original','used','approved'])await field(key).check();
    await widths();
    await button('Save private guide');
    await by('.rr-method form[action$="/guides"]').waitFor();
    const {versionId}=rounds.methods.status(other,second).guide;
    assert.deepEqual(store.missions.consultations.guides(other,role),[]);
    await widths();
    await by('.rr-method form[action$="/guides"] button').tap();
    await page.waitForURL('**/team/'+role+'#specialist-guides');
    assert.equal(store.missions.consultations.guides(other,role)[0].id,versionId);
    assert.equal(store.missions.list(other).length,0);
    await page.goto(path);
    await by('.rr-outcome .rr-method').getByText(/Assigned to /u).waitFor();
    assert.deepEqual(failures,[]);
  }finally{await browser.close()}
});

test('a specialist consultation keeps the exact approved guide and the user can remove it from later work',async t=>{
  const {store,other,role,tools,promote,dir,method}=await secondTrial(t,'film');
  const {versionId}=await promote();
  const {missions,library}=store;
  const q=missions.consultations;
  missions.saveScope(other,{workspace:dir,mode:'mission',agentIds:['gamebrain-ollama-specialist'],actions:['plan']});
  const ask=()=>q.ask(other,role,{id:randomUUID(),scopeId:missions.scope(other).id,
    message:'How could I preserve the direction of the sound when the picture cuts?'});
  const guides=({missionId})=>{
    const draft=missions.details(other,missionId);
    assert.equal(draft.state,'draft');
    return JSON.parse(draft.tasks[0].input).specialistGuides;
  };
  const before=ask();
  q.changeGuide(other,role,versionId,'add');
  const guided=ask();
  q.changeGuide(other,role,versionId,'remove');
  const later=ask();
  assert.deepEqual(guides(before),[]);
  assert.deepEqual(guides(later),[]);
  assert.deepEqual(guides(guided),[library.referenceIdentity(other,versionId)]);
  const text=await tools.libraryFiles.readReference(library.reference(other,versionId));
  assert.equal(sha(text),method.sha);
  assert.ok(text.includes(method.steps));
});
