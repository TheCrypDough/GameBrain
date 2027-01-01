import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash,randomUUID as id} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rm,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {studio} from './fixtures/scene-studio.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';

const input=(file,extra={})=>({request:id(),file,reference:'',stage:'test',delta:'Hold one beat.',start:'0.25',end:'1.25',...extra});
const decision=(extra={})=>({request:id(),decision:'keep',note:'Hand comes into light.',mark:'0',expected:'0',...extra});
const noop=()=>{};
function slate(store,p){
  const b=store.storyboards;
  const board=b.create(p,{requestId:id(),title:'Bridge',format:'landscape',intent:'Wait for the signal.'});
  const shot=id(),reverse=id();
  b.update(p,board,'add',shot,{expected:'1',title:'Signal',picture:'Look at the light.',notes:'Hold the wind.'});
  b.update(p,board,'add',reverse,{expected:'2',title:'Reverse',picture:'One hand.'});
  const anchor={board,shot,version:3};
  const set=store.references.save(p,{id:id(),title:'North light',method:'hybrid',action:'Wait.',
    keep:'Lamp left.',avoid:'Crowds',rows:[],anchor});
  function pin(title,bytes=Buffer.from(title)){
    const file=id();
    const {assetId}=store.library.save(null,{title,credit:'Author',label:'Work print',rights:'Original'},
      {id:file,filename:'private-name.mp4',kind:'video',preview:'video/mp4',size:bytes.length,
        sha256:createHash('sha256').update(bytes).digest('hex')});
    store.library.pin(p,assetId,file);
    return file;
  }
  return {anchor,board,b,shot,reverse,pin,set,log:store.takes};
}

test('the same shot holds both trims across reorders, editor changes, retries and revised decisions',async t=>{
  const {store,p,other}=await studio(t);
  const {anchor,board,b,shot,reverse,pin,set,log}=slate(store,p);
  const first=pin('Before'),second=pin('After');
  const a=input(first,{reference:set.id});
  const save=(fields,loc=anchor)=>log.log(p,loc,fields,noop,noop);
  const one=await save(a),two=await save(input(second));
  assert.equal(one.slate,'S01-C01-T01');
  assert.equal((await save(a)).id,one.id);
  assert.equal(two.slate,'S01-C01-T02');
  assert.equal(log.open(p,anchor,set.id).selected,set.id);
  assert.throws(()=>log.get(other,one.id),e=>e.status===404);
  assert.throws(()=>log.open(p,{...anchor,shot:reverse},set.id),e=>e.status===409);
  await assert.rejects(save({...a,delta:'Changed'}),e=>e.status===409);
  await assert.rejects(save(input(second,{end:'0.349'})),/0.1 seconds/u);
  await assert.rejects(save(input(second,{reference:set.id}),{...anchor,version:2}),e=>e.status===409);
  assert.throws(()=>log.review(p,one.id,decision({mark:'1'})),/inside/u);
  const fixes=decision({decision:'fix',mark:'0.999',note:'Move the light.'});
  const check=log.review(p,one.id,fixes);
  assert.equal(check.mark_ms,999);
  assert.equal(log.review(p,one.id,fixes).review,1);
  assert.throws(()=>log.review(p,one.id,decision()),e=>e.status===409);
  const use=(row,expected)=>({request:id(),review:row.review_id,expected:String(expected)});
  const place=(row,fields)=>log.place(p,row.id,fields,noop,noop);
  await assert.rejects(place(check,use(check,3)),e=>e.status===409);
  const keep=log.review(p,one.id,decision({expected:'1'}));
  assert.equal(log.open(p,anchor).rows[1].history[1].note,fixes.note);
  assert.equal(b.get(p,board).version,3);
  b.update(p,board,'up',reverse,{expected:'3'});
  await assert.rejects(place(keep,use(keep,3)),e=>e.status===409);
  const next={...anchor,version:4};
  assert.equal(log.open(p,next).code,'S01-C01');
  assert.equal(log.open(p,{...next,shot:reverse}).code,'S01-C02');
  const order=use(keep,4);
  const saved=await place(keep,order);
  assert.deepEqual(saved,{board,version:5,shot});
  const edit=b.get(p,board);
  assert.deepEqual(edit.shots[0],b.get(p,board,3).shots[1]);
  assert.equal(edit.shots[1].video.id,first);
  assert.equal(edit.shots[1].video.start,250);
  assert.equal(edit.shots[1].notes,'Hold the wind.');
  assert.equal(b.get(p,board,3).shots[0].video,null);
  assert.equal((await place(keep,use(keep,5))).version,5);
  const newer=log.review(p,two.id,decision());
  const useTwo=use(newer,5);
  await assert.rejects(log.place(p,two.id,useTwo,()=>log.review(p,two.id,decision({expected:'1',decision:'hold'})),noop),e=>e.status===409);
  assert.equal(b.get(p,board).version,5);
  const secondKeeper=log.review(p,two.id,decision({expected:'2'}));
  await place(secondKeeper,use(secondKeeper,5));
  assert.equal((await place(keep,order)).version,5);
  assert.equal(b.get(p,board).shots[1].video.id,second);
  b.update(p,board,'save',shot,{expected:'6',title:'Changed',picture:'Another direction.'});
  await assert.rejects(place(keep,use(keep,7)),e=>e.status===409);
  assert.equal(log.open(p,anchor).rows[0].compatible,false);
  assert.equal(log.get(p,one.id).set_title,'North light');
  const changed=await save(input(first),{...anchor,version:7});
  assert.equal(changed.slate,'S01-C01-T03');
  store.library.unpin(p,first);
  assert.equal(log.get(p,changed.id).pinned,0);
  await assert.rejects(save(input(first)),e=>e.status===409);
  await assert.rejects(log.log(p,anchor,input(second),()=>store.library.unpin(p,second),noop),e=>e.status===409);
  assert.equal(log.index(p).rows.length,3);
});

test('a schema 266 storyboard can log, review, place and reopen the same decision after a relocated restore',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-film-log-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const host=join(root,'host'),db=join(host,'studio.sqlite'),backup=join(root,'backup'),other=join(root,'other');
  await mkdir(join(host,'library'),{recursive:true});
  let app=openStudio(db);
  const p=app.createProject({title:'One',creator:'Maker',media:'film',description:'Shot one.'});
  const {anchor,pin,set}=slate(app,p);
  const version=pin('One');
  await writeFile(join(host,'library',version),'One');
  app.close();
  const old=new DatabaseSync(db);
  try{old.exec('DROP TABLE shot_take_use; DROP TABLE shot_take_review; DROP TABLE shot_take; PRAGMA user_version=266;')}finally{old.close()}
  app=openStudio(db);
  const row=await app.takes.log(p,anchor,input(version,{reference:set.id}),noop,noop);
  const keeper=app.takes.review(p,row.id,decision());
  await app.takes.place(p,row.id,{request:id(),expected:'3',review:keeper.review_id},noop,noop);
  app.close();
  await backupStudio(host,backup);
  await restoreStudioBackup(backup,other);
  app=openStudio(join(other,'studio.sqlite'));
  try{
    assert.equal(app.takes.get(p,row.id).review_id,keeper.review_id);
    assert.equal(app.takes.open(p,anchor).rows[0].reference_id,set.id);
    assert.equal(app.storyboards.get(p,anchor.board).shots[0].video.start,250);
    assert.equal(app.storyboards.get(p,anchor.board,3).shots[0].video,null);
    assert.equal(await readFile(join(other,'library',version),'utf8'),'One');
  }finally{app.close()}
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a phone compares real trims, marks a moment and places the keeper without losing the other shot',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1'},async t=>{
    const folder=await mkdtemp(join(tmpdir(),'gb-log-browser-'));
    t.after(()=>rm(folder,{recursive:true,force:true,maxRetries:3}));
    const libraryFiles=createLibraryFiles({storageDirectory:folder});
    const {p,other,store,origin,send,accessKey}=await studio(t,{libraryFiles});
    const {b,anchor,board,shot,set,log,pin}=slate(store,p);
    const original=join(folder,'clip.mp4');
    await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-v','error','-f','lavfi','-i',
      'testsrc2=size=352x198:rate=24:duration=3','-c:v','libx264','-threads','1',original],{windowsHide:true});
    const bytes=await readFile(original);
    const file=pin('Gesture',bytes);
    await writeFile(join(folder,file),bytes);
    const base='/studio/projects/'+p+'/content',home=base+'/takes',url=home+'/'+board+'/3/'+shot;
    assert.equal((await send(url,undefined,false)).headers.get('location'),'/studio/sign-in');
    assert.equal((await send(url.replace(p,other))).status,404);
    assert.equal((await send(url,input(file),true,'https://elsewhere.test')).status,403);
    assert.equal((await send(url,input(file,{end:'3.001'}))).status,409);
    assert.equal((await send(url,input(file,{status:'keep'}))).status,400);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:320,height:780},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(10000);
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    const errors=[],net=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(!r.url().startsWith(origin))net.push(r.url())});
    const el=selector=>page.locator(selector);
    const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.goto(origin+base+'/references/'+set.id+'#review');
    await el('a[href*="/content/takes/"]').tap();
    await el('[data-tk-save]').waitFor();
    const record=key=>el('[data-tk-save] [name='+key+']');
    assert.equal(await record('reference').inputValue(),set.id);
    await record('file').selectOption(file);
    await el('[data-measure]').tap();
    await page.waitForFunction(()=>document.querySelector('[name=end]').value==='3');
    await record('delta').fill('Lift the lantern slowly.');
    await fits();
    await el('[data-tk-save] .action').tap();
    await el('[data-take]').waitFor();
    const [first]=log.index(p).rows;
    assert.equal(first.end_ms,3000);
    assert.equal(first.reference_id,set.id);
    await page.goto(origin+base+'/storyboards/'+board+'/3');
    await el('#shot-'+shot+' a[href*="/content/takes/"]').tap();
    await el('#log summary').tap();
    await record('file').selectOption(file);
    await record('start').fill('0.5');
    await record('end').fill('2.5');
    await record('delta').fill('Turn away.');
    await el('[data-tk-save] .action').tap();
    await el('[data-side="1"]').waitFor();
    const [second]=log.index(p).rows;
    assert.equal(second.slate,'S01-C01-T02');
    await fits();
    await el('[data-play]').tap();
    await page.waitForFunction(()=>Number(document.querySelector('[data-scrub]').value)>180);
    await el('[data-play]').tap();
    await el('[data-scrub]').evaluate(el=>{el.value='676';el.dispatchEvent(new Event('input'))});
    await page.waitForFunction(()=>[...document.querySelectorAll('[data-side] video')].every(v=>!v.seeking&&v.paused&&v.videoWidth>0));
    const actual=await el('[data-side] video').evaluateAll(items=>items.map(el=>Math.round(el.currentTime*1000)));
    assert.deepEqual(actual,[1176,676]);
    await el('[data-shift="-100"]').tap();
    assert.equal(await el('[data-scrub]').inputValue(),'576');
    await el('[data-shift="100"]').tap();
    await el('[data-listen]').first().tap();
    assert.deepEqual(await el('[data-side] video').evaluateAll(items=>items.map(el=>el.muted)),[false,true]);
    const card=el('#take-'+second.id);
    await card.locator('[data-mark]').tap();
    assert.equal(await card.locator('[name=mark]').inputValue(),'0.676');
    await card.locator('[name=decision]').selectOption('keep');
    await card.locator('[name=note]').fill('Private lantern placement');
    await card.getByText('Save decision',{exact:true}).tap();
    const place=card.getByText('Place on board v4',{exact:true});
    await place.waitFor();
    assert.equal(log.get(p,second.id).mark_ms,676);
    assert.equal(b.get(p,board).version,3);
    await card.locator('[data-jump]').tap();
    assert.equal(await el('[data-scrub]').inputValue(),'676');
    assert.equal(await el('[data-side="1"] select').inputValue(),'');
    await fits();
    await place.tap();
    await page.waitForURL(origin+base+'/storyboards/'+board+'/4#shot-'+shot);
    assert.equal(b.get(p,board).shots[0].video.start,500);
    await page.goto(origin+home);
    await el('[data-tk-filter]').selectOption('board');
    assert.equal(await el('[data-tk-find]:visible').count(),1);
    await el('[data-tk-filter]').selectOption('');
    await el('[data-tk-search]').fill('lantern slowly');
    assert.equal(await el('[data-tk-find]:visible').count(),1);
    assert.match(await el('[data-tk-find]:visible').innerText(),/S01-C01-T01/u);
    await fits();
    await writeFile(join(folder,file),Buffer.alloc(bytes.length));
    assert.equal((await send(url,input(file))).status,409);
    assert.equal(log.open(p,anchor).rows.length,2);
    assert.deepEqual(errors,[]);
    assert.deepEqual(net,[]);
});

import {studioWorkReview} from '../src/creative-review.mjs';
import {reviewPart} from '../src/review-questions.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';

test('a game sends one playback question to each specialist and keeps the exact decision through a reversal',async t=>{
  const {store,other}=await studio(t);
  const p=store.createProject({title:'Private game',media:'game',description:'Hidden choice',creator:'Creator'});
  const {pin,log,set,anchor}=slate(store,p);
  const file=pin('Private marker');
  const entry=store.assetRegister.save(p,{request:id(),mode:'add',prior:'',name:'Secret movement',role:'motion',
    state:'Final run',cue:'Keep the left pin still.',file});
  const {id:entryId,revision,code}=entry;
  const chosen=store.references.save(p,{id:id(),title:'Private movement',method:'hybrid',action:'Change framing',
    keep:'Lamp left.',avoid:'Crowds',anchor,rows:[{role:'motion',version:file,entry:entryId,code,revision,cue:'Show the frame.'}]});
  const one=await log.log(p,anchor,input(file,{reference:chosen.id}),noop,noop);
  const check=log.review(p,one.id,decision({decision:'fix',mark:'0.375',note:'Watch the sleeve.'}));
  const subject='slate.'+check.review_id;
  const read=()=>studioWorkReview(store,p,subject);
  const draft=read();
  assert.equal(draft.version,1);
  assert.equal(draft.crew.length,4);
  assert.match(draft.question,/Movement × 1/u);
  assert.match(draft.question,/0.375 s/u);
  assert.ok(!draft.question.includes('sleeve'));
  for(const text of [draft.question,draft.direction]){
    assert.ok(text.length<1800);
    for(const secret of [one.id,p,file,set.id,entryId,'Secret','Private','Hidden','Keep the','Lamp','Hold one beat','Show the frame'])
      assert.ok(!text.includes(secret),secret);
    for(const role of draft.crew){
      const {shared,ask}=reviewPart(draft,text,role);
      assert.equal(shared.includes('sleeve'),text===draft.direction);
      assert.equal(ask,draft.parts.asks[role]);
      if(role==='gameplay-designer')assert.match(ask,/skipping/u);
    }
  }
  assert.throws(()=>studioWorkReview(store,other,subject),e=>e.status===404);
  const post={id:id(),brief:draft.question};
  store.postBrief(p,post,undefined,undefined,{studioWork:subject});
  const changed=log.review(p,one.id,decision({expected:'1'}));
  assert.throws(()=>store.postBrief(p,post,undefined,undefined,{studioWork:'slate.'+changed.review_id}));
  assert.deepEqual(read(),draft);
  assert.equal(log.get(p,one.id).decision,'keep');
});

test('a phone can return from Canvas to the old note and mark after a different decision',
  {skip:!chrome||process.env.GAMEBRAIN_TEST_FFMPEG!=='1'},async t=>{
    const dir=await mkdtemp(join(tmpdir(),'gb-slate-review-'));
    t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
    const {store,p,origin,send,other,accessKey}=await studio(t,{runner:{validateTask(){}},
      libraryFiles:createLibraryFiles({storageDirectory:dir})});
    const {pin,log,anchor}=slate(store,p);
    const root='/studio/projects/'+p;
    const movie=join(dir,'private.mp4');
    await promisify(execFile)(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-v','error','-f','lavfi','-i',
      'testsrc2=size=320x180:rate=24:duration=2','-c:v','libx264','-threads','1',movie],{windowsHide:true});
    const bytes=await readFile(movie),file=pin('Private motion',bytes);
    await writeFile(join(dir,file),bytes);
    const one=await log.log(p,anchor,input(file),noop,noop);
    const fix=log.review(p,one.id,decision({decision:'fix',mark:'0.625',note:'Check for a private mark on the button.'}));
    const subject='slate.'+fix.review_id;
    const path=root+'/canvas?studioWork='+subject;
    const scopeId=store.missions.saveScope(p,{workspace:dir,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
    assert.equal((await send(path.replace(p,other))).status,404);
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:320,height:764},hasTouch:true});
    page.setDefaultTimeout(8900);
    await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
    const errors=[],sent=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.method()==='POST')sent.push(r.url())});
    const el=s=>page.locator(s);
    const detail=origin+root+'/content/takes/'+anchor.board+'/3/'+anchor.shot;
    await page.goto(detail);
    await el('.tk-saved a[href*="studioWork=slate."]').tap();
    await page.waitForURL(origin+path);
    assert.equal(await el('[data-use-piece]').isChecked(),false);
    await el('[data-reference-crew]').tap();
    const question=await el('#lc-text').inputValue();
    assert.match(question,/0.625 s.*trim/u);
    assert.doesNotMatch(question,/private mark|Private motion/u);
    assert.deepEqual(await el('[data-member]:checked').evaluateAll(nodes=>nodes.map(n=>n.dataset.member).sort()),
      ['asset-librarian','continuity-editor','film-director']);
    assert.equal(store.missions.list(p,4).length,0);
    assert.deepEqual(sent,[]);
    const ask={id:id(),brief:question,studioWork:subject,scopeId,askTeam:'yes','role-continuity-editor':'yes'};
    assert.equal((await send(root+'/canvas',ask)).status,303);
    const changed=log.review(p,one.id,decision({expected:'1',mark:'0.111'}));
    assert.equal((await send(root+'/canvas',{...ask,studioWork:'slate.'+changed.review_id})).status,409);
    await page.goto(origin+path);
    await el('[data-share-piece] summary').tap();
    await el('[data-use-piece]').check();
    await el('[data-reference-crew]').tap();
    assert.match(await el('#lc-text').inputValue(),/private mark/u);
    await page.keyboard.press('Escape');
    await el('a[href*="#decision-"]').first().tap();
    await page.waitForURL(detail+'#decision-'+fix.review_id);
    assert.ok(await el('#decision-'+fix.review_id).isVisible());
    assert.equal(await el('[data-scrub]').inputValue(),'625');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.equal(log.get(p,one.id).review,2);
    assert.deepEqual(errors,[]);
});

test('an earlier take can teach a rule while retaining the exact trim mark and private note',async t=>{
  const {store,p,other}=await studio(t);
  const {anchor,pin,log}=slate(store,p);
  const one=await log.log(p,anchor,input(pin('Private marker')),noop,noop);
  const first=log.review(p,one.id,decision({mark:'0.375',note:'Unaired detail.'}));
  const token='take.'+first.review_id;
  const decisions=store.projectDecisions;
  const source=decisions.fromShot(p,token);
  assert.match(source.label,/0.375 s/u);
  assert.ok(source.path.endsWith('#decision-'+first.review_id));
  assert.throws(()=>decisions.fromShot(other,token),{status:404});
  const rule={id:id(),title:'First glance',outcome:'accepted',direction:'Hold one beat.',rationale:'See the shift.',
    digest:source.digest,shot:token};
  decisions.record(p,rule);
  const next=log.review(p,one.id,decision({expected:'1',mark:'0',note:'Later suggestion.'}));
  const earlier=decisions.fromShot(p,token);
  assert.equal(earlier.current.id,rule.id);
  assert.equal(earlier.newer,'take.'+next.review_id);
  assert.equal(earlier.note,'Unaired detail.');
  assert.equal(earlier.digest,source.digest);
  assert.deepEqual(earlier.others.map(r=>r.note),['Later suggestion.']);
  assert.ok(!JSON.stringify(decisions.context(p)).includes('Unaired detail.'));
});
