import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID as uuid} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {reading,phrase,response} from './fixtures/reading.mjs';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup,verifyStudioBackup} from '../src/studio-recovery.mjs';
import {readingPath} from '../src/story-lab/first-reader.mjs';

const words='The ferry is nearly here. Who must leave if it docks?';
async function change(ctx,moment='handoff'){
  const {start,guest,list,id,desk}=ctx;
  const {token}=await start();
  assert.equal((await guest('send',token,{...response,moment})).status,200);
  const note=list()[0],link={revision:id,response:note.id};
  const url=desk+'?response='+note.id;
  const proposal={id:uuid(),intent:'proposal',field:'reminder',line:words,post:'',role:''};
  return {note,link,url,proposal};
}

test('one line from the selected response creates only a new draft, keeps the set and survives a stopped restore',async t=>{
  const ctx=await reading(t,{initialize:file=>{
    const prior=openStudio(file);
    prior.close();
    const db=new DatabaseSync(file);
    try{db.exec('DROP TABLE reading_change; PRAGMA user_version = 167;')}finally{db.close()}
  }});
  const {p,other,first,lab,store,home,root,send,base,id,start,guest}=ctx;
  const {proposal,link,url,note}=await change(ctx);
  const another=await change(ctx);
  const {token}=await start();
  const original=lab.open(p,first.id),facts=store.storyBible.read(p);
  const build=store.revisionWebBuild(p,id).build;
  const post=async (fields=proposal,path=url)=>send(path,fields);
  const moved=await post();
  assert.equal(moved.status,303);
  assert.equal(moved.headers.get('location'),base+'/'+proposal.id+'#changes');
  const saved=lab.open(p,proposal.id);
  assert.equal(saved.version,original.version+1);
  assert.equal(saved.status,'draft');
  assert.equal(saved.parent,first.id);
  assert.deepEqual(saved.impact.changed,['reminder']);
  assert.deepEqual(saved.passage,original.passage);
  assert.equal(saved.passage.text,phrase);
  assert.deepEqual(saved.location,original.location);
  assert.deepEqual(saved.scene,{...original.scene,reminder:words});
  assert.deepEqual(lab.open(p,first.id).scene,original.scene);
  assert.deepEqual(store.storyBible.read(p),facts);
  assert.deepEqual(store.revisionWebBuild(p,id).build,build);
  assert.equal(store.missions.list(p,1).length,0);
  assert.equal((await guest('send',token,response)).status,410);
  assert.equal((await send(ctx.desk,{intent:'invite'})).status,409);
  assert.equal((await post()).status,303);
  assert.equal((await post({...proposal,line:'Another line.'})).status,409);
  assert.equal((await post(proposal,another.url)).status,409);
  assert.equal((await post({...proposal,id:uuid()})).status,409);
  assert.equal(lab.history(p,first.id).length,2);
  assert.equal(store.readingChanges.origin(other,saved.id),null);
  assert.equal(store.readingChanges.result(other,link),null);
  assert.equal(store.readingChanges.result(p,another.link),null);
  const page=await(await send(base+'/'+proposal.id)).text();
  assert.ok(page.includes(readingPath(link)));
  assert.ok(!page.includes(response.observation.split('.')[0]));
  const earlier=await(await send(url)).text();
  assert.match(earlier,/Compare the change in take 2/u);
  assert.doesNotMatch(earlier,/data-reading-edit|data-reading-room/u);
  const copy=join(root,'snapshot'),target=join(root,'relocated');
  assert.equal((await backupStudio(home,copy)).schema,studioSchemaVersion);
  await verifyStudioBackup(copy);
  await restoreStudioBackup(copy,target);
  const reopened=openStudio(join(target,'studio.sqlite'));
  try{
    assert.deepEqual(reopened.readingChanges.origin(p,saved.id),{link:readingPath(link),specialist:null});
    assert.deepEqual(reopened.readingChanges.result(p,link),{id:saved.id,version:2});
    assert.deepEqual(reopened.storyLab.open(p,saved.id),saved);
    assert.deepEqual(reopened.firstReaders.read(p,id,link.response),note);
    assert.deepEqual(reopened.revisionWebBuild(p,id).build,build);
  }finally{reopened.close()}
});

test('a reader proposal accepts only relevant fields, a real discussion and current approvals',async t=>{
  const ctx=await reading(t),{send,p,store,withdraw,first,lab,desk,origin}=ctx;
  const {url,proposal}=await change(ctx);
  for(const patch of [{field:'opening'},{field:'secret'},{field:'handoff'},{field:'__proto__'},{field:'leftValue'},
    {line:' '},{line:' '+first.scene.reminder+' '},{line:'a'.repeat(161)},{line:'a\u0000b'},{post:'mission.'+uuid(),role:'screenwriter'},
    {role:'film-director'},{extra:'no'},{close:'no'},{id:''}]){
    const result=await send(url,{...proposal,...patch});
    assert.ok([400,404,409].includes(result.status),JSON.stringify(patch)+' returned '+result.status);
  }
  assert.equal((await send(url,proposal,true,origin+'.invalid')).status,403);
  assert.equal((await send(url,proposal,false)).status,401);
  assert.equal((await send(desk,proposal)).status,400);
  assert.equal(store.readingChanges.origin(p,proposal.id),null);
  withdraw();
  assert.equal((await send(url,proposal)).status,409);
  assert.equal(lab.history(p,first.id).length,1);
  assert.equal(store.readingChanges.origin(p,proposal.id),null);
});

test('opening, clue and A/B variants change a single line without rewriting the outcomes',async t=>{
  for(const [moment,field] of [['passage','opening'],['film','line'],['film','clue'],['handoff','clue'],
    ['choice','leftReply'],['choice','rightReply'],['choice','leftLater'],['choice','rightLater']]){
    await t.test(moment+' / '+field,async t=>{
      const ctx=await reading(t,{marks:null}),{send,lab,first,p}=ctx;
      const {url,proposal}=await change(ctx,moment);
      const res=await send(url,{...proposal,field,line:'  On the water.\r\nStill.  '});
      assert.equal(res.status,303);
      const saved=lab.open(p,proposal.id);
      assert.deepEqual(saved.scene,{...first.scene,[field]:'On the water.\nStill.'});
      assert.deepEqual(saved.impact.changed,[field]);
    });
  }
});

test('a revised reading keeps each approved next scene, asks again about the passage and leaves the original intact',async t=>{
  const ctx=await reading(t,{initialize:()=>{}});
  const {p,other,store,lab,base,fields,approve,send,id,home,root}=ctx;
  const {url,proposal,note}=await change(ctx);
  const path=base+'/'+proposal.id;
  const original=store.revisionWebBuild(p,id).build;
  assert.equal((await send(url,proposal)).status,303);
  assert.doesNotMatch(await (await send(path)).text(),/data-revised-reading/);
  const review=approve(proposal);
  const preview=async()=>await (await send(path)).text();
  const page=await preview();
  assert.ok(page.includes('data-revised-reading'));
  assert.ok(!page.includes(response.observation.split('.')[0]));
  assert.ok(page.includes('value="'+fields.left+'"')&&page.includes('value="'+fields.right+'"'));
  const selection={review,left:fields.left,right:fields.right};
  const stage=path+'/paths';
  const draft=await send(stage,{...selection,intent:'rehearse'});
  assert.equal(draft.status,200);
  const token=(await draft.text()).match(/name="passage" value="([0-9a-f]{64})"/u)?.[1];
  assert.ok(token&&token!==ctx.passage);
  assert.equal((await send(stage,{...selection,intent:'reading',passage:ctx.passage})).status,409);
  assert.equal((await send(stage,{...selection,intent:'reading',left:'',passage:token})).status,409);
  assert.equal((await send(stage,{...selection,intent:'reading'})).status,400);
  assert.equal(store.latestRevision(p).id,id);
  assert.equal(store.readingChanges.carry(other,lab.open(p,proposal.id)),null);

  const persist=()=>send(stage,{...selection,intent:'reading',passage:token});
  const made=await persist();
  assert.equal(made.status,303);
  const play=made.headers.get('location'),revision=play.split('/').at(-2);
  assert.notEqual(revision,id);
  assert.equal((await persist()).headers.get('location'),play);
  const next=store.firstReaders.open(p,revision);
  next.check();
  assert.deepEqual(next.selection,{id:proposal.id,fields:selection});
  const changed=await preview();
  assert.ok(changed.includes('href="'+play+'">Open revised edition'));
  assert.deepEqual(store.firstReaders.read(p,id,note.id),note);
  assert.deepEqual(store.firstReaders.list(p,revision),[]);
  assert.deepEqual(store.revisionWebBuild(p,id).build,original);
  assert.equal(store.missions.list(p,1).length,0);

  const backup=join(root,'editions'),relocated=join(root,'new-studio');
  await backupStudio(home,backup);
  await restoreStudioBackup(backup,relocated);
  const restored=openStudio(join(relocated,'studio.sqlite'));
  try{
    const link=restored.readingChanges.carry(p,restored.storyLab.open(p,proposal.id));
    assert.equal(link.saved,revision);
    assert.equal(link.original,id);
    assert.deepEqual(restored.revisionWebBuild(p,id).build,original);
    assert.deepEqual(restored.firstReaders.open(p,revision).selection,next.selection);
  }finally{restored.close()}
});

test('an outdated next scene cannot be silently replaced when the response becomes a new take',async t=>{
  const ctx=await reading(t);
  const {p,store,base,later,approve,send,lab,fields,id}=ctx;
  const {url,proposal}=await change(ctx);
  assert.equal((await send(url,proposal)).status,303);
  const path=base+'/'+proposal.id,review=approve(proposal);
  const selection={...fields,review};
  const token=store.storyPaths.plan(p,proposal.id,selection).reading.token;
  const old=lab.open(p,later.left.id);
  lab.review(p,old.id,{id:uuid(),prior:old.reviews[0].id,decision:'approve',note:'Same scene, new approval.',
    answers:old.reviews[0].answers});
  const page=await (await send(path)).text();
  assert.ok(page.includes('data-revised-reading'));
  assert.ok(page.includes('Check the next scenes'));
  assert.doesNotMatch(page,/data-preview-revision|data-preview-reading/);
  assert.ok(!page.includes(fields.left));
  assert.equal((await send(path+'/paths',{...selection,intent:'rehearse'})).status,409);
  assert.equal((await send(path+'/paths',{...selection,intent:'reading',passage:token})).status,409);
  assert.equal(store.latestRevision(p).id,id);
  ctx.withdraw();
  assert.doesNotMatch(await (await send(path)).text(),/data-revised-reading/);
});

test('a revised reading respects an intentional ending or a shared destination',async t=>{
  for(const [name,branches] of [['one',f=>({left:'',right:f.right})],['same',f=>({left:f.left,right:f.left})],
    ['neither',()=>({left:'',right:''})]]){
    await t.test(name,async t=>{
      const ctx=await reading(t,{branches});
      const {p,send,base,lab,store,fields,later}=ctx;
      const {url,proposal}=await change(ctx);
      assert.equal((await send(url,proposal)).status,303);
      ctx.approve(proposal);
      const link=store.readingChanges.carry(p,lab.open(p,proposal.id));
      const page=await (await send(base+'/'+proposal.id)).text();
      for(const side of ['left','right']){
        assert.equal(link[side],fields[side]);
        const label=fields[side]?later[fields[side]===later.fields.left?'left':'right'].scene.title:undefined;
        assert.equal(link.next[side],label);
        assert.ok(page.includes(label??'End here'));
      }
    });
  }
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a phone creator previews both paths, confirms the exact passage and plays the new handoff',
  {skip:!chrome,timeout:90000},async t=>{
    const ctx=await reading(t),{base,p,store,id,fields,later,first}=ctx;
    const {url,proposal}=await change(ctx);
    assert.equal((await ctx.send(url,proposal)).status,303);
    ctx.approve(proposal);
    const take=base+'/'+proposal.id;
    const {tab,el,tap,errors,posts}=await compare(ctx,t,{url:take+'#review'},320);
    const panel=el('[data-revised-reading]');
    const listed=await panel.textContent();
    for(const side of ['left','right']){
      assert.ok(listed.includes(first.scene[side]));
      assert.ok(listed.includes(later[side].scene.title));
    }
    assert.equal(await tab.evaluate(()=>document.documentElement.scrollWidth),320);
    await tap('[data-preview-revision]');
    await el('[data-story-run][data-ready]').waitFor();
    for(const side of ['left','right'])assert.equal(await el('select[name='+side+']').inputValue(),fields[side]);
    await tap('#read summary');
    assert.equal(await el('#read blockquote').textContent(),phrase);
    assert.ok(!await el('#read [name=passage]').isChecked());
    assert.equal(store.latestRevision(p).id,id);
    await el('#read [name=passage]').check();
    await tap('#read button');
    const frame=tab.frameLocator('iframe');
    const on=s=>frame.locator(s);
    const stage=s=>on('[data-stage]:not([hidden]) [data-'+s+']');
    await on('[data-words]').waitFor();
    const play=tab.url();
    assert.notEqual(play,ctx.origin+ctx.play);
    assert.equal(await on('[data-words]').textContent(),phrase);
    assert.ok(posts.length===2&&posts.every(post=>!post.includes('secret')));
    const visit=async(side,line)=>{
      await on('[data-open=play]').tap();
      await stage('skip').tap();
      assert.equal(await stage('line').textContent(),line);
      await stage('choice='+side).tap();
      for(let i=0;i<2;i++)await stage('next-beat').tap();
      assert.equal(await stage('line').textContent(),later[side].scene.opening);
    };
    await visit('left',words);
    await tab.goto(ctx.origin+take);
    const href=label=>panel.getByRole('link',{name:label}).getAttribute('href');
    assert.equal(await href('Play original edition'),ctx.play);
    assert.equal(ctx.origin+await href('Open revised edition'),play);
    await panel.getByRole('link',{name:'Open revised edition'}).tap();
    await visit('right',words);
    await tab.goto(ctx.origin+ctx.play);
    await visit('right',first.scene.reminder);
    assert.deepEqual(errors,[]);
  });
async function compare(ctx,t,item,width=375){
  const {chromium}=await import('playwright-core');
  const {origin,accessKey}=ctx;
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const tab=await browser.newPage({viewport:{width,height:812},isMobile:true,hasTouch:true});
  const signed=await tab.request.post(origin+'/studio/sign-in',{form:{key:accessKey},headers:{Origin:origin},maxRedirects:0});
  assert.equal(signed.status(),303);
  const errors=[],posts=[];
  tab.setDefaultTimeout(11000);
  tab.on('pageerror',e=>errors.push(e.message));
  tab.on('request',r=>{if(r.method()==='POST')posts.push(r.postData())});
  await tab.goto(origin+item.url);
  const el=s=>tab.locator(s);
  const tap=s=>el(s).tap();
  const trigger='.first-response [data-open-rehearsal]';
  const open=async()=>{
    await tap(trigger);
    await tap('.reading-edit summary');
    await el('.reading-edit textarea').waitFor();
  };
  return {tab,el,tap,open,errors,posts};
}

test('a phone creator can compare one proposed line, keep the draft through an interrupted save and return to the original response',
  {skip:!chrome,timeout:80000},async t=>{
    const ctx=await reading(t),{p,lab,first}=ctx;
    const item=await change(ctx);
    const {tab,open,el,tap,posts,errors}=await compare(ctx,t,item,320);
    await open();
    const shown=el('[data-reading-line]');
    const text=el('.reading-edit textarea');
    const submit=el('.reading-edit .action');
    const stable=async()=>assert.ok(await el('[data-reading-room]').evaluate(n=>n.scrollWidth<=n.clientWidth));
    assert.equal(await text.inputValue(),first.scene.reminder);
    assert.equal(await submit.isEnabled(),false);
    await text.fill(words);
    assert.equal(await shown.textContent(),words);
    assert.equal(await el('[data-reading-frame]').textContent(),'F228');
    await stable();
    await tap('[data-variant=saved]');
    assert.equal(await shown.textContent(),first.scene.reminder);
    assert.equal(await submit.isEnabled(),false);
    await tap('[data-variant=mine]');
    assert.equal(await shown.textContent(),words);
    assert.equal(await submit.isEnabled(),true);
    assert.equal(await el('[name=field]').isEnabled(),false);
    // A native details toggle can be delayed or coalesced. Neither state
    // may paint the other version, even on a rapid close and reopen.
    const versions=await el('.reading-edit').evaluate(async panel=>{
      const caption=panel.closest('dialog').querySelector('[data-reading-line]');
      panel.open=false;
      await Promise.resolve();
      const closed=caption.textContent;
      panel.open=true;
      await Promise.resolve();
      return [closed,caption.textContent];
    });
    assert.deepEqual(versions,[first.scene.reminder,words]);
    await tab.keyboard.press('Escape');
    await open();
    assert.equal(await text.inputValue(),words);
    assert.equal(await shown.textContent(),words);
    const summary=el('.reading-edit summary');
    await summary.press('Space');
    assert.equal(await shown.textContent(),first.scene.reminder);
    await summary.press('Enter');
    assert.equal(await shown.textContent(),words);
    assert.deepEqual(posts,[]);
    assert.equal(lab.history(p,first.id).length,1);
    await tab.route('**/first-reader?**',async route=>{
      if(route.request().method()==='POST'){
        const result=await route.fetch();
        assert.ok(result.ok());
        await route.abort();
      }else await route.continue();
    },{times:1});
    await submit.tap();
    await el('[data-reading-result]').filter({hasText:/No confirmation/u}).waitFor();
    assert.equal(await text.inputValue(),words);
    assert.equal(lab.history(p,first.id).length,2);
    await stable();
    await submit.tap();
    await el('#changes [data-reading-origin]').waitFor();
    assert.ok(tab.url().endsWith('#changes'));
    assert.equal(posts.length,2);
    assert.equal(posts[0],posts[1]);
    assert.equal(lab.history(p,first.id).length,2);
    assert.equal(await el('.sl-diff ins').first().textContent(),words);
    assert.equal(await el('.sl-diff del').first().textContent(),first.scene.reminder);
    await tap('[data-reading-origin] a');
    await el('[data-proposed-change]').waitFor();
    assert.ok(tab.url().endsWith(readingPath(item.link)));
    assert.deepEqual(errors,[]);
  });

test('an edit follows the selected action and keeps local wording when the source changes', {skip:!chrome,timeout:60000},async t=>{
  const ctx=await reading(t,{marks:null}),{withdraw,lab,first,p}=ctx;
  const item=await change(ctx,'choice');
  const {tab,el,tap,open,posts,errors}=await compare(ctx,t,item);
  await open();
  const text=el('.reading-edit textarea');
  await el('[name=field]').selectOption('rightLater');
  assert.equal(await text.inputValue(),first.scene.rightLater);
  await text.fill('Try this once.');
  await tap('[data-reset-line]');
  assert.equal(await text.inputValue(),first.scene.rightLater);
  await text.fill('The other boat is gone.');
  assert.equal(await el('[data-reading-frame]').textContent(),'F348');
  assert.equal(await el('[data-reading-line]').textContent(),'The other boat is gone.');
  withdraw();
  await tap('.reading-edit .action');
  await el('[data-reading-result]').filter({hasText:/approval changed/u}).waitFor();
  assert.equal(await text.inputValue(),'The other boat is gone.');
  assert.equal(await text.isEnabled(),true);
  assert.equal(lab.history(p,first.id).length,1);
  assert.equal(posts.length,1);
  assert.equal(await tab.evaluate(()=>document.documentElement.scrollWidth),375);
  assert.deepEqual(errors,[]);
});

test('an approval withdrawn while checking the browser files prevents both a new take and a saved link',async t=>{
  let during;
  const ctx=await reading(t,{intercept:builds=>({...builds,async verify(build){
    const verified=await builds.verify(build);
    during?.();
    return verified;
  }})});
  const {lab,p,send,store,first}=ctx,{url,proposal,link}=await change(ctx);
  during=ctx.withdraw;
  assert.equal((await send(url,proposal)).status,409);
  assert.equal(lab.history(p,first.id).length,1);
  assert.equal(store.readingChanges.result(p,link),null);
  assert.equal(store.readingChanges.origin(p,proposal.id),null);
});

test('a success response must point to the exact proposed take before the editor will leave', {skip:!chrome,timeout:50000},async t=>{
  const ctx=await reading(t,{marks:null});
  const item=await change(ctx);
  const {tab,el,tap,open,posts,errors}=await compare(ctx,t,item);
  await open();
  const entry=el('.reading-edit textarea'),submit=el('.reading-edit .action');
  await entry.fill(words);
  const id=await el('.reading-edit form').getAttribute('data-id');
  for(const receipt of [{},{location:ctx.base+'/'+uuid()+'#changes'},
    {location:'/studio/projects/'+ctx.other+'/story-lab/'+id+'#changes'},
    {location:ctx.base+'/'+id+'#review'}]){
    await tab.route('**/first-reader?**',route=>route.fulfill({status:200,json:receipt}),{times:1});
    const done=tab.waitForResponse(response=>response.request().method()==='POST');
    await submit.tap();
    await done;
    await el('[data-reading-result]').filter({hasText:/No confirmation/u}).waitFor();
    assert.equal(tab.url(),ctx.origin+item.url);
    assert.equal(await entry.inputValue(),words);
    assert.equal(await entry.evaluate(n=>n.closest('form').inert),false);
    assert.equal(ctx.lab.history(ctx.p,ctx.first.id).length,1);
  }
  await tap('.reading-edit .action');
  await el('[data-reading-origin]').waitFor();
  assert.equal(tab.url(),ctx.origin+ctx.base+'/'+id+'#changes');
  assert.equal(posts.length,5);
  assert.deepEqual(errors,[]);
});
