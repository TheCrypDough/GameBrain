import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdir,mkdtemp,rm,readdir,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {continuityCrew,continuityDirection,proposedScene,storyLead} from '../src/story-direction.mjs';
import {storyTarget} from '../src/story-checks.mjs';
import {reviewClues} from '../src/clue-review.mjs';
import {runGodotSmoke} from '../src/godot-smoke.mjs';
import {advanceButton,storyChecks} from '../src/story-playtest.mjs';
import {storyProject} from '../src/story-project.mjs';
import {createWebBuilds,webBuildFingerprint} from '../src/web-build.mjs';
import {editStory,readStory,storyGame,storyPlayerVersion,storyVersion} from '../src/story-game.mjs';
import {editPassage,openPassage,passage,passageInfo} from '../src/story-passages.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {backupStudio,restoreStudioBackup,verifyStudioBackup} from '../src/studio-recovery.mjs';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const original='The clock strikes six.\nMina looks through the glass and counts three boats by sight.';
const rule='Steel shutters cover every window. Mina can only count boats by sound.';
const proposal='Mina hears a horn from each of three arriving boats and raises three fingers.';
const signal='Each boat sounds its own horn once when it arrives.';
const make=(store,media)=>store.createProject({title:'Private title',description:'Other project text',creator:'Owner',media});

function keep(store,project,topic,direction,more={}) {
  const decision=store.projectDecisions.record(project,{id:randomUUID(),title:'Rule for '+topic,outcome:'accepted',
    direction,rationale:'Private answer rationale'});
  const requestId=randomUUID();
  store.storyBible.save(project,{requestId,decision,entry:'',action:'keep',
    version:String(store.storyBible.read(project).latest),topic,medium:'both',where:'project',...more});
  return store.storyBible.read(project).facts.find(item=>item.id===requestId);
}

function board(store,project) {
  const id=store.storyboards.create(project,{requestId:randomUUID(),title:'Harbor',intent:'Private shot intent',format:'landscape'});
  const shots=[randomUUID(),randomUUID()];
  for (const [index,shot] of shots.entries()) store.storyboards.update(project,id,'add',shot,{
    expected:String(index+1), title:'Repeated view',picture:original,notes:'Private sound note'});
  return {id,shots,keys:shots.map(shot=>'board/'+id+'/3/'+shot)};
}

async function setup(t,backend) {
  const root=await mkdtemp(join(tmpdir(),'gamebrain-story-check-'));
  const file=join(root,'studio.sqlite');
  const store=openStudio(file),{missions,storyBible:book}=store;
  const project=make(store,'film'),other=make(store,'game');
  const checks=missions.storyChecks;
  const runner=createProductionRunner({openBot:{async listAgents(){return [];}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
  const worker=createMissionWorker({missions,runner,interval:0});
  const accessKey=randomUUID();
  const webBuilds=createWebBuilds({storageDirectory:join(root,'web-builds')});
  const app=createStudioServer({store,runner,accessKey,webBuilds}).listen(0,'127.0.0.1');
  let browser;
  let stopped=false;
  async function stop(){
    if (stopped) return;
    stopped=true;
    await browser?.close();
    await new Promise(done=>{app.close(done);app.closeAllConnections();});
    await worker.stop();
    await runner.stop();
    store.close();
  }
  t.after(async()=>{
    await stop();
    await rm(root,{recursive:true,force:true,maxRetries:3});
  });
  await once(app,'listening');
  const origin='http://127.0.0.1:'+app.address().port;
  const base='/studio/projects/'+project;
  const path=base+'/bible/check';
  let cookie='';
  const send=(where=path,data,guest=false)=>fetch(origin+where,{method:data?'POST':'GET',redirect:'manual',
    headers:{Origin:origin,Cookie:guest?'':cookie},body:data?new URLSearchParams(data):undefined});
  cookie=(await send('/studio/sign-in',{key:accessKey})).headers.get('set-cookie').split(';')[0];
  const scope=(mode='mission')=>missions.saveScope(project,{workspace:root,mode,agentIds:[specialistConsultant.id],actions:['plan']});
  const form=(offer,facts,more={})=>({scopeId:missions.scope(project).id,requestId:randomUUID(),scene:original,token:offer.token,
    ...Object.fromEntries(facts.map(f=>['fact-'+f.id,'yes'])),...more});
  const draft=async (data,url=path)=>{
    const resp=await send(url,data);
    assert.equal(resp.status,303,(await resp.text()).slice(-400));
    return resp.headers.get('location').split('/').at(-1);
  };
  const detail=id=>missions.details(project,id);
  const approve=id=>send(base+'/missions/'+id+'/authorize',{mode:'mission',reviewed:detail(id).reviewKey});
  const step=async()=>{
    for(let i=0;i<2;i++) {
      assert.ok(await worker.tick());
      await runner.stop();
    }
  };
  const finish=async id=>{
    for(const task of detail(id).tasks){
      if(task.run_state==='completed') continue;
      await step();
      const row=detail(id).tasks.find(item=>item.id===task.id);
      assert.equal(row.run_state,'completed',row.last_error??row.answer);
    }
    return detail(id);
  };
  const open=async width=>{
    const {chromium}=await import('playwright-core');
    browser??=await chromium.launch({executablePath:chrome});
    const page=await browser.newPage({viewport:{width,height:800},hasTouch:true});
    page.setDefaultTimeout(5000);
    const [name,value]=cookie.split('=');
    await page.context().addCookies([{name,value,url:origin}]);
    return page;
  };
  return {root,file,store,missions,book,checks,project,other,base,path,origin,send,scope,form,draft,detail,approve,worker,runner,step,finish,open,webBuilds,stop};
}

test('the crew receives only the selected current facts for this format and exact location',async t=>{
  const {store,project,other,checks,base,path,send,scope,form,draft,detail,worker,book}=await setup(t,localModel());
  const pinned=board(store,project);
  const outside=board(store,other);
  const world=keep(store,project,'world',rule);
  const shot1=keep(store,project,'picture','No view of the edge.',{where:pinned.keys[0]});
  const shot2=keep(store,project,'sound',signal,{where:pinned.keys[1],medium:'film'});
  const play=keep(store,project,'action','Play after the third sound.',{medium:'play'});
  const first=keep(store,project,'makeup','The scar crosses her left cheek.',{where:'scene',name:'Dawn'});
  const second=keep(store,project,'appearance','She puts on a new coat.',{where:'branch',name:'Dawn'});
  const elsewhere=keep(store,other,'speech','Foreign fact.');
  assert.equal((await send(path,null,true)).status,303);
  assert.match(await (await send()).text(),/Set planning permissions/u);
  assert.equal(checks.offer(other).medium,'play');
  assert.equal((await send(path+'?target='+outside.keys[0])).status,400);
  assert.notEqual(storyTarget(first.place),storyTarget(second.place));
  assert.deepEqual(checks.offer(project,{target:storyTarget(first.place)}).options,[first,world]);
  assert.deepEqual(checks.offer(project,{target:storyTarget(second.place)}).options,[second,world]);
  assert.deepEqual(checks.offer(project,{medium:'play'}).options,[play,world]);
  assert.deepEqual(checks.offer(project,{medium:'film'}).options,[world]);
  assert.deepEqual(checks.offer(project,{target:pinned.keys[0]}).options,[shot1,world]);
  assert.throws(()=>checks.offer(project,{target:'scene'}));
  assert.throws(()=>checks.offer(project,{target:'named/not-a-scene'}));
  assert.throws(()=>checks.offer(project,{medium:'both'}));
  const target=pinned.keys[1],url=path+'?medium=film&target='+target;
  const offer=checks.offer(project,{medium:'film',target});
  assert.equal(offer.picture,original);
  assert.deepEqual(offer.options,[shot2,world]);
  const scopeId=scope();
  const good=form(offer,[world,shot2]);
  assert.equal(good.scopeId,scopeId);
  const extra=f=>({...good,['fact-'+f.id]:'yes'});
  assert.equal((await send(url+'&medium=film')).status,400);
  for(const bad of [form(offer,[]),extra(shot1),extra(elsewhere),extra(play),extra(first),
    {...good,topic:'appearance'},{...good,['fact-'+world.id]:'no'},{...good,token:'bad'},
    {...good,scene:' '},{...good,scene:'a\n'.repeat(9)},{...good,scene:'x'.repeat(801)},
    {...good,scopeId:randomUUID()},{...good,requestId:'invalid'},{...good,role:'project-lead'}]){
    assert.ok([400,409].includes((await send(url,bad)).status));
  }
  assert.equal((await send(url,good,true)).status,401);
  assert.equal((await send(path+'?medium=play&target='+target,good)).status,400);
  assert.equal((await send(path+'?target='+pinned.keys[0],good)).status,400);
  const duplicate=new URLSearchParams(good);
  duplicate.append('fact-'+world.id,'yes');
  assert.equal((await send(url,duplicate)).status,400);
  const id=await draft(good,url);
  assert.equal(await draft(good,url),id);
  assert.equal((await send(url,{...good,scene:'Another scene.'})).status,409);
  const saved=detail(id);
  assert.equal(saved.state,'draft');
  assert.equal(saved.storyCheck.check.place.key,pinned.keys[1]);
  assert.equal(saved.storyCheck.check.version,6);
  assert.deepEqual(saved.storyCheck.check.facts,[shot2,world]);
  assert.deepEqual(saved.tasks.map(task=>task.specialist),['Narrative & Worlds Lead','Sound Effects Designer',
    'Worldbuilding Specialist','Screenwriter','Narrative Continuity Specialist']);
  assert.ok(saved.tasks.every(row=>row.agent_id===specialistConsultant.id && row.action==='plan'));
  assert.equal(await worker.tick(),false);
  assert.throws(()=>checks.verify(other,id,saved.storyCheck.check));
  const stale={...saved.storyCheck.check,facts:[shot1,world]};
  assert.throws(()=>checks.verifyFacts(project,stale));
  const changed={...saved.storyCheck.check,scene:'Another scene.'};
  assert.throws(()=>checks.verify(project,id,changed));
  const html=await (await send(base+'/missions/'+id)).text();
  assert.match(html,/Selected facts/u);
  assert.ok(html.includes('id="reading-F2"'));
  assert.ok(!html.includes('Private sound note'));
  assert.equal(book.read(project).latest,6);
});

function localModel(calls=[],mutate=value=>value) {
  return {provider:'ollama',model:'test:story',async installedDigest(){return 'a'.repeat(64);},
    async complete({messages,format}){
      const p=format.properties;
      const text=messages[1].content;
      const packet=p.verdict||p.clash?text:JSON.parse(text);
      calls.push({packet,format,role:messages[0].content});
      const answer=p.clash?{ruleText:'count boats by sound',sceneText:'counts three boats by sight',clash:'direct'}:p.verdict?(text.includes(rule)
        ? text.includes('by sight')?{comparison:'She counts by sight despite the shutters.',verdict:'conflict'}
          :{comparison:'She counts the arrivals by sound.',verdict:'fits'}
        :{comparison:'The number of signals from each boat is unclear.',verdict:'open'})
        : p.replacement?{line:'L2',replacement:proposal}
        : p.idea?{fact:p.fact.enum[0],line:'L2',idea:'Give each vessel one audible call.'}
        : Object.fromEntries(Object.entries(p).map(([role,schema])=>[role,schema.enum[0]]));
      return {complete:true,message:{role:'assistant',content:JSON.stringify(mutate(answer,calls))}};
    }};
}

test('a human approves the mission and can compare both versions with an independent reading for every fact', async t=>{
  const calls=[];
  const {store,project,base,scope,form,draft,checks,detail,approve,step,finish,book,send}=await setup(t,localModel(calls));
  const a=keep(store,project,'world',rule);
  const b=keep(store,project,'sound',signal);
  keep(store,project,'timeline','Not selected.');
  const scopeId=scope();
  const id=await draft(form(checks.offer(project),[a,b],{scene:original.replace('\n','\r\n')}));
  assert.equal(detail(id).storyCheck.check.scene,original);
  assert.equal(calls.length,0);
  const later=keep(store,project,'speech','Added unrelated fact.');
  assert.equal((await approve(id)).status,303);
  await step();
  assert.equal(calls.length,1);
  assert.deepEqual(Object.keys(calls[0].packet.selectedFacts),['F1','F2']);
  const result=await finish(id);
  const {check,stale,review,suggestions,draft:line,writerTask}=result.storyCheck;
  assert.equal(result.complete,true);
  assert.equal(stale,false);
  assert.equal(check.version,3);
  assert.equal(result.storyCheck.priority,'challenge');
  assert.equal(review.F1.original.verdict,'open');
  assert.equal(review.F2.original.verdict,'conflict');
  assert.equal(review.F2.proposed.verdict,'fits');
  assert.deepEqual(line,{line:'L2',replacement:proposal});
  assert.equal(proposedScene(original,line),'The clock strikes six.\n'+proposal);
  assert.equal(calls.length,9);
  assert.equal(review.F2.original.support.ruleText,'count boats by sound');
  assert.equal(calls[1].packet.delegatedTask.lead,'Narrative & Worlds Lead');
  assert.equal(calls[2].packet.delegatedTask.previous.author,'Sound Effects Designer');
  assert.equal(calls[3].packet.craftSuggestions.length,2);
  assert.deepEqual(calls[3].packet.craftSuggestions.map(({author,...item})=>item),suggestions);
  assert.equal(calls[3].packet.delegatedTask.previous.author,'Worldbuilding Specialist');
  for (const {packet} of calls.slice(4)) {
    assert.equal(typeof packet,'string');
    assert.notEqual(packet.includes(rule),packet.includes(signal));
    assert.notEqual(packet.includes(original.replaceAll('\n',' ')),packet.includes(proposal));
    assert.doesNotMatch(packet,/Idea|proposed|vessel|F1|F2|delegatedTask|by another specialist/iu);
  }
  const sent=JSON.stringify(calls);
  for (const hidden of [later.id,'Not selected.','Added unrelated fact.','Private answer rationale','Private title','Other project text',
    project,scopeId,a.id,a.decision,b.id,b.decision]) assert.ok(!sent.includes(hidden),hidden);
  assert.equal(book.read(project).latest,4);
  assert.equal(store.projectDecisions.fromReply(project,writerTask).current.length,0);
  const html=await (await send(base+'/missions/'+id)).text();
  assert.match(html,/Possible conflict/u);
  assert.ok(html.includes('/bible?v=3#fact-'+a.id));
  assert.ok(html.includes('/decisions?saved='+b.decision+'#decision-'+b.decision));
  assert.ok(html.includes('/decisions?reply='+writerTask));
  store.projectDecisions.record(project,{id:randomUUID(),outcome:'accepted',supersedes:a.decision,
    title:'Shutters raised',direction:'The keeper may use the window.',rationale:'Break in the weather.'});
  const prior=detail(id);
  assert.equal(prior.storyCheck.stale,true);
  assert.deepEqual(prior.storyCheck.review,review);
  const oldHtml=await (await send(base+'/missions/'+id)).text();
  assert.match(oldHtml,/Earlier direction/u);
  assert.doesNotMatch(oldHtml,/Decide about the new line/u);
});

test('scoped YOLO checks only its branch and waits for each real reply before continuing',async t=>{
  const calls=[];
  const {store,project,scope,form,draft,checks,detail,step,finish,path,send}=await setup(t,localModel(calls));
  const a=keep(store,project,'appearance','A blue coat.',{where:'branch',name:'Storm',medium:'play'});
  const b=keep(store,project,'makeup','Salt on her cheek.');
  const c=keep(store,project,'makeup','Red lips.');
  const d=keep(store,project,'action','The player can wait.');
  const fifth=keep(store,project,'character','The keeper lost a friend.');
  keep(store,project,'speech','A separate path.',{where:'branch',name:'Clear'});
  const target=storyTarget(a.place);
  const url=path+'?medium=play&target='+target;
  const offer=checks.offer(project,{medium:'play',target});
  scope('yolo');
  assert.equal((await send(url,form(offer,[a,b,c,d,fifth]))).status,400);
  const first=form(offer,[a,b,c,d]);
  assert.equal((await send(path+'?medium=play',first)).status,400);
  const id=await draft(first,url);
  assert.equal(detail(id).state,'ready');
  assert.deepEqual(detail(id).tasks.map(row=>row.specialist),['Narrative & Worlds Lead','Gameplay Designer','Makeup Designer',
    'Fashion and Costume Designer','Game Writer','Narrative Continuity Specialist']);
  assert.equal(calls.length,0);
  await step();
  assert.equal(calls.length,1);
  const saved=await finish(id);
  assert.equal(saved.complete,true);
  assert.equal(calls.length,13);
  assert.equal(saved.storyCheck.check.place.label,'Storm');
  assert.deepEqual(Object.keys(saved.storyCheck.review),['F1','F2','F3','F4']);
  assert.doesNotMatch(JSON.stringify(calls),/Storm|separate path|keeper lost/u);
});

test('a retired fact blocks approval and a later change stops the next handoff',async t=>{
  const calls=[];
  const {store,project,scope,form,draft,checks,detail,approve,step,book,worker}=await setup(t,localModel(calls));
  const a=keep(store,project,'world',rule);
  const b=keep(store,project,'sound',signal);
  scope();
  const offer=checks.offer(project);
  const pending=await draft(form(offer,[a]));
  const running=await draft(form(offer,[b]));
  const retire=(fact,v)=>book.save(project,{requestId:randomUUID(),version:String(v),entry:fact.id,action:'retire'});
  retire(a,2);
  assert.equal((await approve(pending)).status,409);
  assert.equal(detail(pending).storyCheck.stale,true);
  assert.equal((await approve(running)).status,303);
  await step();
  assert.equal(calls.length,1);
  retire(b,3);
  assert.equal(await worker.tick(),true);
  const current=detail(running);
  assert.equal(current.tasks[1].run_state,'failed');
  assert.match(current.tasks[1].last_error,/selected facts/u);
  assert.equal(calls.length,1);
  assert.equal(current.storyCheck.stale,true);
});

test('a changed local reply cannot steer the writer or pass as the checked result',async t=>{
  const calls=[];
  const {store,project,scope,form,draft,checks,detail,step,worker,file}=await setup(t,localModel(calls));
  const a=keep(store,project,'world',rule);
  scope('yolo');
  const id=await draft(form(checks.offer(project),[a]));
  await step();
  await step();
  const result=detail(id).tasks[1];
  assert.equal(calls.length,2);
  const db=new DatabaseSync(file);
  try {
    assert.equal(db.prepare("UPDATE local_job SET result=json_set(result,'$.storyTurn.idea','A different proposal.') WHERE id=?")
      .run(result.delivery_id).changes,1);
  } finally { db.close(); }
  assert.equal(await worker.tick(),true);
  assert.equal(detail(id).tasks[2].run_state,'failed');
  assert.equal(calls.length,2);
});

test('one line can change, the rest of the text stays put and every specialist must use the assigned fields',async t=>{
  const calls=[];
  const {store,project,scope,checks,form,draft,finish,send,path}=await setup(t,localModel(calls,value=>
    value.replacement && calls.filter(call=>call.format.properties.replacement).length===1?{...value,line:'L1'}:value));
  scope('yolo');
  const fact=keep(store,project,'timeline',rule);
  const offer=checks.offer(project);
  const text='The player keeps the key. \n  Mina counts by sight.\n\n  Off camera, the lock clicks.';
  const data=form(offer,[fact],{scene:text,line:'L2'});
  for (const line of ['L3','L9','L1 ','1','L6','L0']) assert.equal((await send(path,{...data,line})).status,400);
  const request=checks.source(offer,data);
  const check=request.source.continuity;
  const crew=continuityCrew(check);
  const direct=continuityDirection({roleId:storyLead,crew,continuity:check});
  assert.throws(()=>direct.read('{}'));
  assert.throws(()=>continuityDirection({roleId:storyLead,crew:[...crew].reverse(),continuity:check}));
  const artist=continuityDirection({roleId:crew[0],continuity:check});
  const input={fact:'F1',line:'L2',idea:'Change only the counting.'};
  for (const bad of [{line:'L5'},{fact:'F2'},{idea:'I watched the latest edit.'},{idea:'<script>alert(1)</script>'},
    {idea:'Two\nlines.'},{approval:true}]) assert.throws(()=>artist.read(JSON.stringify({...input,...bad})));
  const writer=continuityDirection({roleId:crew[1],continuity:check,storyNotes:[input]});
  assert.deepEqual(writer.format.properties.line.enum,['L2']);
  for (const bad of [{line:'L1'},{replacement:'The player keeps the key. '},{replacement:'I played it and it works.'},
    {replacement:'New\nsecond line.'},{replacement:'X'.repeat(241)}]){
    assert.throws(()=>writer.read(JSON.stringify({line:'L2',replacement:proposal,...bad})));
  }
  const id=await draft(data);
  const report=(await finish(id)).storyCheck;
  assert.equal(report.check.scene,text);
  assert.equal(report.check.line,'L2');
  assert.equal(report.draft.line,'L2');
  assert.equal(calls.filter(({format})=>format.properties.replacement).length,2);
  assert.equal(proposedScene(text,report.draft),text.replace('  Mina counts by sight.',proposal));
});

test('a phone creator can choose a shot, check a line and open a decision without accepting it', {skip:!chrome},async t=>{
  const calls=[];
  const {store,project,origin,base,path,scope,book,open,finish,detail}=await setup(t,localModel(calls));
  const {keys}=board(store,project);
  const shot=keep(store,project,'sound',signal,{where:keys[1],medium:'film'});
  keep(store,project,'picture','This belongs only to placement one.',{where:keys[0]});
  keep(store,project,'world',rule);
  keep(store,project,'timeline','The clock <b>strikes</b> six.');
  keep(store,project,'character','The keeper waits.');
  keep(store,project,'speech','Only after the third boat.');
  keep(store,project,'makeup','A scar on her cheek.',{medium:'play'});
  scope();
  const page=await open(375);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const checkWidth=async()=>{
    for(const width of [320,375,768,1280]) {
      await page.setViewportSize({width,height:812});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Overflow at '+width);
    }
    await page.setViewportSize({width:375,height:812});
  };
  await page.goto(origin+base+'/bible');
  await page.locator('#fact-'+shot.id).getByRole('link',{name:'Check here'}).tap();
  await page.waitForURL(url=>url.pathname===path);
  assert.equal(await page.locator('select[name=target]').inputValue(),keys[1]);
  const field=name=>page.locator('[data-check-scene] [name="'+name+'"]');
  assert.equal(await field('scene').inputValue(),original);
  const choices=page.locator('.story-pick input');
  const submit=page.getByRole('button',{name:'Draft continuity check'});
  assert.equal(await choices.count(),5);
  assert.equal(await page.locator('.story-pick b').count(),0);
  assert.ok(await submit.isDisabled());
  assert.equal(await choices.evaluateAll(list=>list.filter(item=>item.checked).length),0);
  for (let i=1;i<=4;i++) await choices.nth(i).check();
  assert.equal(await choices.first().isDisabled(),true);
  await choices.nth(1).uncheck();
  await choices.nth(2).uncheck();
  assert.equal(await choices.first().isDisabled(),false);
  assert.equal(await page.locator('.story-crew li:visible').count(),5);
  assert.ok((await page.locator('.story-crew').innerText()).includes('Screenwriter'));
  assert.ok(await submit.isEnabled());
  const location=page.locator('select[name=target]');
  await location.selectOption(keys[0]);
  assert.ok(await submit.isDisabled());
  await location.selectOption(keys[1]);
  await field('line').selectOption('L2');
  await checkWidth();
  await submit.tap();
  await page.waitForURL('**/missions/*');
  const id=page.url().split('/').at(-1);
  assert.equal(detail(id).storyCheck.check.line,'L2');
  assert.deepEqual(detail(id).storyCheck.check.facts.map(f=>f.topic),['world','sound']);
  assert.equal(calls.length,0);
  await page.getByRole('button',{name:'Approve mission and queue work'}).tap();
  await page.waitForFunction(()=>!document.querySelector('form[action$="/authorize"]'));
  await finish(id);
  await page.reload();
  await page.locator('#continuity .story-status').first().waitFor();
  await checkWidth();
  assert.match(await page.locator('#continuity').innerText(),/Original · Possible conflict/u);
  await page.locator('#continuity .story-concerns a').first().tap();
  await page.waitForURL('**#reading-F2');
  await page.getByRole('link',{name:'Decide about the new line'}).tap();
  await page.waitForURL('**/decisions?reply=*');
  assert.equal(await page.locator('[name=outcome]').inputValue(),'');
  assert.equal(await page.locator('[name=direction]').inputValue(),'');
  await page.getByRole('button',{name:'Add to direction'}).tap();
  assert.equal(await page.locator('[name=direction]').inputValue(),proposal);
  assert.equal(book.read(project).version,7);
  assert.deepEqual(errors,[]);
});

test('a second reading must cite both sources for a possible conflict, and disagreement stays visible',async t=>{
  const calls=[];
  let pass=0;
  const {store,project,base,checks,scope,form,draft,finish,send}=await setup(t,localModel(calls,value=>{
    if (!value.clash) return value;
    pass++;
    if (pass===1) return {...value,clash:'unclear'};
    if (pass===2) return {...value,sceneText:'Not in the scene.'};
    if (pass===3) return {...value,ruleText:'A rule the reviewer made up.'};
    return {...value,changed:true};
  }));
  const fact=keep(store,project,'world',rule);
  scope('yolo');
  for (let i=0;i<4;i++) {
    const id=await draft(form(checks.offer(project),[fact]));
    const {storyCheck:{review}}=await finish(id);
    const note=review.F1.original;
    assert.equal(note.verdict,'question');
    assert.equal(note.comparison,'She counts by sight despite the shutters.');
    assert.equal(note.support?.clash,i===0?'unclear':undefined);
    const html=await (await send(base+'/missions/'+id)).text();
    assert.match(html,/Original · Check wording/u);
    assert.doesNotMatch(html,/Not in the scene|rule the reviewer made up/u);
    assert.equal(html.includes('Compare exact words'),i===0);
  }
});

async function shotPlan(t) {
  const studio=await setup(t,localModel());
  const {store,project,checks,scope,form,draft,finish,path,base}=studio;
  const {id:storyboard,shots,keys}=board(store,project);
  const fact=keep(store,project,'world',rule,{where:keys[1]});
  scope('yolo');
  const offer=checks.offer(project,{target:keys[1]});
  const mission=await draft(form(offer,[fact],{line:'L2'}),path+'?target='+keys[1]);
  const report=await finish(mission);
  assert.equal(report.storyCheck.destination?.kind,'film');
  const plan=store.storyEdits.plans(project,mission);
  const url=base+'/missions/'+mission+'/story-change';
  return {...studio,storyboard,shots,mission,plan,url,fact};
}

test('carry exactly one reviewed line to a new storyboard version, keep the earlier version and link both ways',async t=>{
  const {store,project,other,storyboard,mission,plan,shots,url,base,send,book,detail,file}=await shotPlan(t);
  const before=store.storyboards.get(project,storyboard,3);
  const fields={token:plan.token,line:'Mina marks the slate at each horn.'};
  assert.equal(plan.original,original.split('\n')[1]);
  assert.equal((await send(url,null,true)).status,303);
  assert.equal((await send(url,fields,true)).status,401);
  assert.equal((await send(url.replace(project,other),fields)).status,404);
  const preview=await (await send(url)).text();
  assert.ok(preview.includes(proposal));
  assert.ok(preview.includes('Save a new storyboard version'));
  for(const bad of [{line:' '},{token:'not-the-token'},{line:plan.original},{line:'New\nsequence'},
    {line:'x'.repeat(plan.space+1)},{label:'Game'},{decision:'accept'}]) {
    assert.ok([400,409].includes((await send(url,{...fields,...bad})).status));
  }
  assert.equal(store.storyboards.get(project,storyboard).version,3);
  const expected=base+'/content/storyboards/'+storyboard+'/4#shot-'+shots[1];
  const first=await send(url,fields);
  assert.equal(first.status,303,(await first.text()).slice(-500));
  assert.equal(first.headers.get('location'),expected);
  assert.equal((await send(url,fields)).headers.get('location'),expected);
  assert.equal((await send(url)).headers.get('location'),expected);
  assert.equal((await send(url,{...fields,line:proposal})).status,409);
  const after=store.storyboards.get(project,storyboard);
  assert.equal(after.version,4);
  assert.deepEqual(store.storyboards.get(project,storyboard,3),before);
  const copy=structuredClone(before.shots);
  copy[1].picture='The clock strikes six.\n'+fields.line;
  assert.deepEqual(after.shots,copy);
  assert.equal(book.read(project).version,1);
  assert.equal(detail(mission).storyCheck.destination.saved.changed,1);
  const resultHTML=await (await send(expected)).text();
  assert.ok(resultHTML.includes('/missions/'+mission+'#continuity'));
  assert.ok(resultHTML.includes('You edited the proposal'));
  const reportHTML=await (await send(base+'/missions/'+mission)).text();
  assert.ok(reportHTML.includes('Open storyboard v4'));
  const another=openStudio(file);
  try {
    assert.equal(another.storyEdits.origin(project,{kind:'film',id:storyboard,version:4}).mission_id,mission);
    assert.equal(another.storyEdits.origin(other,{kind:'film',id:storyboard,version:4}),undefined);
  }finally {another.close();}
});

test('a reordered shot cannot quietly move an earlier suggestion to a new placement',async t=>{
  const {store,project,storyboard,shots,mission,plan,url,send,detail}=await shotPlan(t);
  assert.equal(store.storyboards.update(project,storyboard,'up',shots[1],{expected:'3'}),4);
  assert.match(detail(mission).storyCheck.destination.reason,/newer version/u);
  assert.equal((await send(url)).status,409);
  assert.equal((await send(url,{token:plan.token,line:proposal})).status,409);
  assert.equal(store.storyboards.get(project,storyboard).shots[0].picture,original);
  assert.equal(store.storyboards.get(project,storyboard).version,4);
});

const keyRule='Ravi can only unlock the door after the player gives him the key.';
const keyAction='Keep the key';
const keyDraft='Ravi tugs his red coat tighter. The door stays shut.';
const keyGame={title:'Harbor office',theme:'harbor',objective:'Raise the signal.',ending:'Three boats come home.',endingSound:'bell',
  turns:[
    {scene:'A locked door. Ravi waits in the rain.',advance:'Give Ravi the key',mistake:keyAction,setback:'Ravi opens the door anyway.',sound:'knock'},
    {scene:'The radio is cold.',advance:'Turn the dial',mistake:'Unplug the radio',setback:'The harbor falls silent.'},
    {scene:'A lamp flashes at sea.',advance:'Raise the signal',mistake:'Shut the blinds',setback:'The light disappears.'}]};

async function choiceGame(t) {
  const calls=[];
  const studio=await setup(t,localModel(calls,v=>v.replacement?{line:'L1',replacement:keyDraft}:v.idea?{...v,line:'L1'}:v));
  const {store,project,scope,webBuilds,path,base,checks,form}=studio;
  const rev=await webBuilds.assemble([{path:'index.html',content:Buffer.from(storyGame(keyGame))}],build=>
    store.addRevision(project,{label:'Night office',notes:'Private first play',destination:'browser'},null,null,
      {...build,storyEdit:{storyVersion}}));
  const target='revision/'+rev;
  const fact=keep(store,project,'action',keyRule,{medium:'play',where:target});
  scope('yolo');
  const source=checks.offer(project,{medium:'play',target});
  const offer=await openPassage(store,webBuilds,project,source,'setback0');
  const url=path+'?medium=play&target='+target+'&field=setback0';
  const editor=base+'/revisions/'+rev+'/story';
  const request=form(offer,[fact],{scene:offer.picture,line:'L1',includeAction:'yes'});
  const read=id=>readStory(webBuilds,store.revisionWebBuild(project,id).build);
  return {...studio,rev,url,editor,calls,fact,request,read};
}

test('a new playable revision changes one consequence, keeps every control and never carries planning data to the player',async t=>{
  const {store,project,other,rev,url,editor,calls,request,send,draft,finish,base,read,root,book}=await choiceGame(t);
  assert.equal(passage(keyGame,'scene1').action,keyGame.turns[0].advance);
  assert.equal(passage(keyGame,'ending').action,keyGame.turns[2].advance);
  assert.equal(passage(keyGame,'objective').action,null);
  assert.throws(()=>passage(keyGame,'scene3'));
  assert.throws(()=>passageInfo('constructor'));
  const screen=await (await send(editor)).text();
  assert.ok(screen.includes('field=setback0'));
  assert.equal((await send(url+'&field=ending')).status,400);
  assert.equal((await send(url.replace('setback0','advance0'))).status,409);
  assert.equal((await send(url.replace('play','film'))).status,409);
  assert.equal((await send(url.replace(project,other))).status,400);
  assert.equal((await send(url.replace('setback0','scene0'),request)).status,409);
  assert.equal((await send(url,{...request,scene:'I changed the choice.'})).status,409);
  assert.equal((await send(url,{...request,includeAction:'override'})).status,409);
  const id=await draft(request,url);
  const report=await finish(id);
  assert.equal(report.storyCheck.destination.kind,'play');
  assert.ok(calls[0].packet.precedingPlayerChoice===keyAction);
  for (const {packet} of calls) {
    assert.ok(JSON.stringify(packet).includes(keyAction));
    assert.doesNotMatch(JSON.stringify(packet),/Raise the signal|Give Ravi the key|radio|Private first play|Three boats come home|Night office/iu);
  }
  const change=base+'/missions/'+id+'/story-change';
  const plan=store.storyEdits.plans(project,id);
  assert.equal(plan.space,220);
  const fields={token:plan.token,line:keyDraft,label:'Kept the key'};
  assert.equal((await send(change,{...fields,label:'Night office'})).status,409);
  assert.equal((await send(change,{...fields,line:'z'.repeat(221)})).status,400);
  assert.equal((await send(change,{...fields,field:'scene1'})).status,400);
  assert.equal((await send(change,{...fields,token:'stale'})).status,409);
  assert.equal((await send(change.replace(project,other),fields)).status,404);
  assert.equal((await readdir(join(root,'web-builds'))).length,1);
  const [first,retry]=await Promise.all([send(change,fields),send(change,fields)]);
  assert.equal(first.status,303,(await first.text()).slice(-550));
  assert.equal(retry.status,303);
  assert.equal(retry.headers.get('location'),first.headers.get('location'));
  const saved=new URL(first.headers.get('location'),'https://example.invalid').searchParams.get('revision');
  assert.notEqual(saved,rev);
  assert.equal((await send(change,{...fields,line:'Changed again.'})).status,409);
  assert.equal((await readdir(join(root,'web-builds'))).length,2);
  const expected=structuredClone(keyGame);
  expected.turns[0].setback=keyDraft;
  assert.deepEqual(await read(saved),expected);
  assert.deepEqual(await read(rev),keyGame);
  const {build}=store.revisionWebBuild(project,saved);
  assert.equal(build.storyEdit.revisionId,rev);
  assert.equal(build.storyEdit.sha256,store.revisionWebBuild(project,rev).build.files[0].sha256);
  const html=await readFile(join(root,'web-builds',build.id,'index.html'),'utf8');
  assert.equal(html,storyGame(expected));
  assert.ok(!html.includes(id) && !html.includes(keyRule) && !html.includes('Private answer rationale'));
  assert.equal(book.read(project).version,1);
  assert.equal(store.storyEdits.origin(project,{kind:'play',id:saved}).mission_id,id);
  assert.equal(store.storyEdits.origin(other,{kind:'play',id:saved}),undefined);
  assert.ok((await (await send(base+'/revisions/'+saved+'/story')).text()).includes('/missions/'+id+'#continuity'));
  assert.equal((await send(change)).headers.get('location'),first.headers.get('location'));
});

test('game checks withhold the preceding choice by default and stop if the game or rule changes',async t=>{
  const {store,project,base,rev,url,request,calls,draft,finish,send,root,book,fact}=await choiceGame(t);
  const {includeAction,...fields}=request;
  const id=await draft(fields,url);
  const done=await finish(id);
  assert.ok(!JSON.stringify(calls).includes(keyAction));
  assert.equal(done.storyCheck.check.game.action,undefined);
  const {token}=store.storyEdits.plans(project,id);
  const change=base+'/missions/'+id+'/story-change';
  const form={token,line:keyDraft,label:'A new version'};
  const {build}=store.revisionWebBuild(project,rev);
  const source=join(root,'web-builds',build.id,'index.html');
  const html=await readFile(source,'utf8');
  await writeFile(source,html.replace('Ravi','Joan'));
  assert.equal((await send(change,form)).status,409);
  assert.equal((await send(url)).status,409);
  await writeFile(source,html);
  book.save(project,{action:'retire',entry:fact.id,requestId:randomUUID(),version:'1'});
  assert.equal((await send(change,form)).status,409);
  assert.equal((await readdir(join(root,'web-builds'))).length,1);
  assert.equal(store.projectDecisions.fromReply(project,done.storyCheck.writerTask).current.length,0);
});

test('a creator can take a checked line to the game editor and play both choices on a narrow screen', {skip:!chrome}, async t=>{
  const {open,origin,editor,base,store,project,rev,finish,read}=await choiceGame(t);
  const page=await open(375),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const fit=async()=>{
    for(const width of [320,375,768,1280]){
      await page.setViewportSize({width,height:812});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Viewport '+width);
    }
    await page.setViewportSize({width:375,height:812});
  };
  await page.goto(origin+editor);
  await page.locator('#decision-1').getByRole('link',{name:'Check continuity · Consequence'}).tap();
  await page.waitForURL(url=>url.searchParams.get('field')==='setback0');
  assert.equal(await page.locator('[name=scene]').inputValue(),keyGame.turns[0].setback);
  assert.ok(await page.locator('[name=scene]').isEditable()===false);
  const choice=page.locator('[name=includeAction]');
  assert.equal(await choice.isChecked(),false);
  await choice.check();
  await page.locator('.story-pick input').check();
  await fit();
  await page.getByRole('button',{name:'Queue continuity check now'}).tap();
  await page.waitForURL('**/missions/*');
  const id=page.url().split('/').at(-1);
  await finish(id);
  await page.reload();
  await page.getByRole('link',{name:'Try this in the game'}).tap();
  await page.waitForURL('**/story-change');
  const line=page.getByLabel('Your line');
  assert.equal(await line.inputValue(),keyDraft);
  assert.ok((await page.locator('.story-transfer').innerText()).includes(keyAction));
  await fit();
  await line.fill('Two\nlines');
  assert.ok(!await line.evaluate(input=>input.checkValidity()));
  const edited='Ravi pulls his red coat around him. The door stays locked.';
  await line.fill(edited);
  await page.getByRole('button',{name:'Save a playable copy'}).tap();
  await page.waitForURL(url=>url.searchParams.has('revision'));
  const saved=new URL(page.url()).searchParams.get('revision');
  assert.notEqual(rev,saved);
  assert.equal(store.storyEdits.origin(project,{kind:'play',id:saved}).changed,1);
  assert.deepEqual(await read(rev),keyGame);
  await page.goto(origin+base+'/revisions/'+saved+'/story');
  await page.locator('[data-try="0"]').tap();
  const player=page.frameLocator('iframe[title="Playable draft"]');
  await player.getByRole('button',{name:keyAction,exact:true}).tap();
  assert.equal(await player.locator('#feedback').textContent(),edited);
  for (const turn of keyGame.turns) await player.getByRole('button',{name:turn.advance,exact:true}).tap();
  assert.equal(await player.locator('#scene').textContent(),keyGame.ending);
  await page.getByRole('link',{name:'Return to continuity check'}).tap();
  await page.waitForURL('**/missions/'+id+'#continuity');
  assert.ok((await page.locator('#continuity').innerText()).includes(edited));
  assert.equal(await page.getByRole('link',{name:'Play the private copy'}).getAttribute('href'),base+'/canvas?revision='+saved);
  assert.deepEqual(errors,[]);
});

test('a cold restore preserves a private playable edit, the source, the review and its exact destination',async t=>{
  const {root,project,store,rev,url,request,draft,finish,stop,webBuilds}=await choiceGame(t);
  const id=await draft(request,url);
  await finish(id);
  const {token}=store.storyEdits.plans(project,id);
  const saved=await store.storyEdits.saveGame(project,id,{token,line:keyDraft,label:'Second play'},webBuilds,()=>{});
  await stop();
  const scratch=await mkdtemp(join(tmpdir(),'gamebrain-story-restore-'));
  t.after(()=>rm(scratch,{recursive:true,force:true,maxRetries:3}));
  const backup=join(scratch,'cold'),home=join(scratch,'new-location');
  await backupStudio(root,backup);
  await verifyStudioBackup(backup);
  await restoreStudioBackup(backup,home);
  const relocated=openStudio(join(home,'studio.sqlite'));
  const copies=createWebBuilds({storageDirectory:join(home,'web-builds')});
  try {
    const after=relocated.missions.details(project,id).storyCheck;
    assert.equal(after.destination.saved.revision_id,saved.revision_id);
    assert.equal(after.destination.saved.saved_line,keyDraft);
    assert.equal(after.check.game.action,keyAction);
    assert.equal(after.check.facts[0].direction,keyRule);
    assert.equal(after.stale,false);
    const game=revision=>readStory(copies,relocated.revisionWebBuild(project,revision).build);
    assert.deepEqual(await game(rev),keyGame);
    assert.equal((await game(saved.revision_id)).turns[0].setback,keyDraft);
  } finally {relocated.close();}
});

test('a schema 111 shot check can continue after upgrade without inferring an earlier edit',async t=>{
  const {file,project,storyboard,mission,stop}=await shotPlan(t);
  await stop();
  const before=new DatabaseSync(file);
  try {before.exec('DROP TABLE story_change; PRAGMA user_version=111;');} finally {before.close();}
  const upgraded=openStudio(file);
  try {
    const {storyEdits}=upgraded;
    assert.equal(storyEdits.origin(project,{kind:'film',id:storyboard,version:3}),undefined);
    const {token}=storyEdits.plans(project,mission);
    const result=storyEdits.saveShot(project,mission,{token,line:proposal});
    assert.equal(result.version,4);
    assert.equal(upgraded.storyboards.get(project,storyboard,3).shots[1].picture,original);
  }finally {upgraded.close();}
  const db=new DatabaseSync(file);
  try{
    assert.equal(db.prepare('PRAGMA user_version').get().user_version,studioSchemaVersion);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{db.close();}
});

test('a film edit keeps exact Library pins, edit points and sound notes, even after a newer pin',async t=>{
  const {store,project,scope,checks,form,path,draft,finish}=await setup(t,localModel());
  const pin=(kind,filename,preview,hash,asset)=>{
    const value=store.library.save(asset,{title:'Harbor '+kind,label:'Take '+hash},{
      id:randomUUID(),filename,kind,preview,size:863,sha256:hash.repeat(64)});
    store.library.pin(project,value.assetId,value.versionId);
    return value;
  };
  const still=pin('image','shutter.png','image/png','a',null);
  const film=pin('video','bells.mp4','video/mp4','b',null);
  const {id,shots}=board(store,project);
  store.storyboards.update(project,id,'save',shots[1],{expected:'3',title:'Bells',picture:original,
    notes:'Cut to black after the third horn.',videoId:film.versionId,stillId:still.versionId,start:'1.042',end:'6.333'});
  const before=store.storyboards.get(project,id,4);
  const target='board/'+id+'/4/'+shots[1];
  const fact=keep(store,project,'world',rule,{where:target});
  scope('yolo');
  const offer=checks.offer(project,{target});
  const mission=await draft(form(offer,[fact],{line:'L2'}),path+'?target='+target);
  await finish(mission);
  const {token}=store.storyEdits.plans(project,mission);
  pin('video','new.mp4','video/mp4','c',film.assetId);
  const result=store.storyEdits.saveShot(project,mission,{token,line:proposal});
  assert.equal(result.version,5);
  const {shots:updated}=store.storyboards.get(project,id);
  const expected=structuredClone(before.shots);
  expected[1].picture='The clock strikes six.\n'+proposal;
  assert.deepEqual(updated,expected);
  assert.equal(updated[1].still.id,still.versionId);
  assert.equal(updated[1].video.id,film.versionId);
  assert.equal(updated[1].video.start,1042);
  assert.equal(updated[1].video.end,6333);
  assert.deepEqual(store.storyboards.get(project,id,4),before);
});

test('a discussion about another draft cannot replace the saved shot',async t=>{
  const {store,project,scope,checks,form,path,draft,finish,send,base}=await setup(t,localModel());
  const {id,keys}=board(store,project);
  const target=keys[1];
  const fact=keep(store,project,'world',rule,{where:target});
  scope('yolo');
  const offer=checks.offer(project,{target});
  const mission=await draft(form(offer,[fact],{scene:original.replace('six','seven'),line:'L2'}),path+'?target='+target);
  const {storyCheck}=await finish(mission);
  assert.match(storyCheck.destination.reason,/different wording/);
  assert.equal((await send(base+'/missions/'+mission+'/story-change')).status,409);
  assert.equal(store.storyboards.get(project,id).version,3);
});

test('a changed source, damaged copy or signed out session during assembly leaves one working game',async t=>{
  const {store,project,rev,url,request,draft,finish,webBuilds,root,read}=await choiceGame(t);
  const id=await draft(request,url);
  await finish(id);
  const {token}=store.storyEdits.plans(project,id);
  const archive=join(root,'web-builds');
  const source=join(archive,store.revisionWebBuild(project,rev).build.id,'index.html');
  const original=await readFile(source);
  for (const fail of ['source','copy','session']) {
    const delayed={...webBuilds,assemble(items,save) {
      return webBuilds.assemble(items,async candidate=>{
        if (fail!=='session') await writeFile(fail==='copy'?join(archive,candidate.id,'index.html'):source,'changed');
        return save(candidate);
      });
    }};
    const check=()=>{if (fail==='session') throw new Error('signed out');};
    await assert.rejects(store.storyEdits.saveGame(project,id,{token,line:keyDraft,label:'Private'},delayed,check),
      error=>fail==='session'?error.message==='signed out':error.status===409);
    if (fail==='source') await writeFile(source,original);
    assert.equal((await readdir(archive)).length,1);
    assert.deepEqual(await read(rev),keyGame);
    assert.equal(store.storyEdits.plans(project,id).token,token);
  }
});

test('a phone creator can shorten a proposal that would overflow the shot without losing the other line', {skip:!chrome},async t=>{
  const {store,project,scope,checks,form,path,draft,finish,base,origin,open}=await setup(t,localModel());
  const {id,shots}=board(store,project);
  const action='The keeper waits in the dark. '.repeat(11).trim();
  const picture=action+'\nMina counts three boats by sight.';
  store.storyboards.update(project,id,'save',shots[1],{expected:'3',title:'Shutters',picture});
  const target='board/'+id+'/4/'+shots[1];
  const fact=keep(store,project,'world',rule,{where:target});
  scope('yolo');
  const offer=checks.offer(project,{target});
  const mission=await draft(form(offer,[fact],{scene:picture,line:'L2'}),path+'?target='+target);
  await finish(mission);
  const page=await open(360);
  await page.goto(origin+base+'/missions/'+mission+'#continuity');
  const ready=Promise.withResolvers();
  await page.route('**/story-bible.js',async script=>{
    await ready.promise;
    await script.continue();
  });
  const tapped=page.getByRole('link',{name:'Try this in the shot'}).tap();
  const area=page.getByLabel('Your line');
  const status=page.locator('[data-story-transfer] [role=status]');
  const excess=proposal.length+action.length+1-380;
  const warning='Shorten by '+excess+' characters.';
  try {
    assert.equal(await status.innerText(),warning);
    assert.equal(await area.inputValue(),proposal);
  } finally {
    ready.resolve();
    await tapped;
  }
  await page.waitForLoadState();
  assert.equal(await status.innerText(),warning);
  assert.equal(await area.evaluate(el=>el.checkValidity()),false);
  assert.equal(await area.inputValue(),proposal);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const submit=page.getByRole('button',{name:'Save a new storyboard version'});
  await submit.tap();
  assert.equal(store.storyboards.get(project,id).version,4);
  await area.fill('Three horns.\nMina counts.');
  assert.equal(await status.innerText(),'Keep the change on one line.');
  const line='Mina hears three horns.';
  await area.fill(line);
  assert.equal(await area.evaluate(el=>el.checkValidity()),true);
  await submit.tap();
  await page.waitForURL('**/content/storyboards/'+id+'/5#shot-'+shots[1]);
  const saved=store.storyboards.get(project,id);
  assert.equal(saved.shots[1].picture,action+'\n'+line);
  assert.equal(saved.shots[0].picture,original);
  assert.equal(await page.getByRole('link',{name:'Compare with the original'}).getAttribute('href'),base+'/missions/'+mission+'#continuity');
});

async function changedClue(t) {
  const studio=await choiceGame(t);
  const {store,project,rev,path,webBuilds,checks,form,fact,draft,finish}=studio;
  const target='revision/'+rev;
  const offer=await openPassage(store,webBuilds,project,checks.offer(project,{medium:'play',target}),'scene0');
  const id=await draft(form(offer,[fact],{scene:offer.picture,line:'L1'}),path+'?medium=play&target='+target+'&field=scene0');
  await finish(id);
  const {token}=store.storyEdits.plans(project,id);
  const line=offer.picture.replace('waits','stands');
  const result=await store.storyEdits.saveGame(project,id,{token,line,label:'Different length'},webBuilds,()=>{});
  const saved=result.revision_id;
  return {...studio,saved,build:store.revisionWebBuild(project,saved).build};
}

test('a one-character change to a scene preserves player input, QA and the exported answer key',async t=>{
  const {read,webBuilds,build,saved}=await changedClue(t);
  const game=await read(saved);
  const first=game.turns[0];
  const original=keyGame.turns[0];
  const button=advanceButton(original,0);
  assert.equal(first.scene.length,original.scene.length+1);
  assert.equal(first.advanceButton,button);
  assert.equal(advanceButton({...first,advanceButton:undefined},0)===button,false);
  assert.notEqual(build.storyEdit.storyVersion,storyVersion);
  assert.equal(build.storyEdit.storyVersion,storyPlayerVersion(game));
  assert.throws(()=>storyGame({...game,turns:[{...first,advanceButton:'toString'},...game.turns.slice(1)]}));
  const {story}=await storyProject(webBuilds,build,true);
  assert.equal(JSON.parse(story).turns[0].advanceButton,button);
  for (const profile of ['desktop','phone']) {
    for (const mode of ['setbacks','victory']) {
      const actions=g=>storyChecks(g,mode,profile).filter(step=>['click','tap'].includes(step.operation));
      assert.deepEqual(actions(game),actions(keyGame));
    }
  }
  const calls=[];
  await reviewClues({revisionId:saved,manifestSha256:webBuildFingerprint(build),build},{
    async installedDigest(){return 'b'.repeat(64);},
    async complete({messages,format}) {
      calls.push(JSON.parse(messages[1].content));
      const p=format.properties;
      const data=p.pick?{pick:'X',reason:'Check the clue'}:p.action?{action:'Try the key',sound:'none'}:{sound:'none'};
      return {complete:true,message:{role:'assistant',content:JSON.stringify(data)}};
    }
  },'b'.repeat(64),webBuilds);
  assert.equal(calls[1][button],original.advance);
  assert.equal(calls[2][button],original.mistake);
  assert.ok(!JSON.stringify(calls).includes('advanceButton'));
  const fields={title:game.title,objective:game.objective,theme:game.theme,ending:game.ending};
  game.turns.forEach((turn,i)=>{for (const k of ['scene','advance','mistake','setback']) fields[k+i]=turn[k];});
  assert.deepEqual(editStory(game,fields).story,game);
  for(const [i,turn] of keyGame.turns.entries()){
    const replacement=turn.scene+'!';
    const revised=editPassage(keyGame,'scene'+i,replacement);
    assert.equal(advanceButton(revised.turns[i],i),advanceButton(turn,i));
    assert.equal(advanceButton(editPassage(revised,'scene'+i,turn.scene).turns[i],i),advanceButton(turn,i));
  }
});

test('the A and B keys select the same actions in the editor and private game after a clue changes length', {skip:!chrome},async t=>{
  const {open,saved,origin,base,read}=await changedClue(t);
  const page=await open(390);
  const key=advanceButton(keyGame.turns[0],0);
  const selector=key==='A'?'#action':'#other';
  const losing=key==='A'?'b':'a';
  await page.goto(origin+base+'/revisions/'+saved+'/story');
  await page.locator('[data-try="0"]').tap();
  const preview=page.frameLocator('iframe[title="Playable draft"]');
  const check=async player=>{
    // The rehearsal loads its scene through a MessageChannel after the
    // buttons exist. Wait for the actual choice before reading its slot.
    await player.getByRole('button',{name:keyGame.turns[0].advance,exact:true}).waitFor();
    const advance=player.locator(selector);
    assert.equal(await advance.textContent(),keyGame.turns[0].advance);
    await advance.press(losing);
    assert.equal(await player.locator('#feedback').textContent(),keyGame.turns[0].setback);
    await advance.press(key.toLowerCase());
    assert.equal(await player.locator('#scene').textContent(),keyGame.turns[1].scene);
  };
  await check(preview);
  const game=await read(saved);
  for (const silent of [false,true]) {
    if (silent) { delete game.endingSound; delete game.turns[0].sound; }
    const local=await page.context().browser().newPage();
    local.setDefaultTimeout(5000);
    await local.setContent(storyGame(game));
    await check(local);
    await local.close();
  }
});

test('Godot plays the edited scene with the original buttons', {skip:!process.env.GAMEBRAIN_TEST_GODOT_MODEL},async t=>{
  const {webBuilds,build,root}=await changedClue(t);
  const {files}=await storyProject(webBuilds,build,true);
  const directory=join(root,'godot');
  for(const [name,content] of Object.entries(files)){
    const path=join(directory,name);
    await mkdir(dirname(path),{recursive:true});
    await writeFile(path,content,{flag:'wx'});
  }
  assert.equal(JSON.parse(files['story.json']).turns[0].advanceButton,advanceButton(keyGame.turns[0],0));
  const config=JSON.parse(files['gamebrain-godot.json']);
  const result=await runGodotSmoke({directory,entry:config.smokeScript,executable:process.env.GAMEBRAIN_TEST_GODOT_MODEL});
  assert.ok(result.output.includes(config.startupMarker));
});

test('the existing silent and scored games still reproduce their original files for Canvas edits',()=>{
  // Fingerprints of the two saved fixtures before explicit button placement.
  const hash=game=>createHash('sha256').update(storyGame(game)).digest('hex');
  const silent=structuredClone(keyGame);
  delete silent.endingSound;
  delete silent.turns[0].sound;
  assert.equal(hash(keyGame),'8c9b4db1c5a8bbfc3dc65a4ba11a96d0c9bb8d835af79db6ecdc2b50d84ccb71');
  assert.equal(hash(silent),'ab3b277fbd58c7d8e2e35b8afb543b3a3240f7edaea93229b3ca6fc0a00ff202');
});

test('an accepted fact follows only its saved placement after reordering, with a fresh review and an unchanged source',async t=>{
  const {store,project,other,base,storyboard,shots,mission,url,plan,fact,send,book,checks,missions,file,stop,detail}=await shotPlan(t);
  const path=base+'/bible/carry/'+fact.id;
  const version=book.read(project).latest;
  const earlier=book.read(project,version);
  const history=missions.list(project).map(m=>m.id);
  assert.match(book.compare(project,fact.id).reason,/no later version/u);
  const third=randomUUID();
  store.storyboards.update(project,storyboard,'add',third,{expected:'3',title:'Exit',picture:'One wake in the dark.',notes:'Last bell.'});
  store.storyboards.update(project,storyboard,'up',shots[1],{expected:'4'});
  const offer=book.compare(project,fact.id);
  const target='board/'+storyboard+'/5/'+shots[1];
  assert.equal(offer.source.before,'Shot 1 · Repeated view');
  assert.equal(offer.latest.before,null);
  assert.equal(offer.latest.after,'Shot 2 · Repeated view');
  assert.equal(offer.target.key,target);
  assert.ok(!offer.reason);
  const fields={token:offer.token,requestId:randomUUID(),confirm:'yes'};
  assert.notEqual((await send(path,undefined,true)).status,200);
  assert.ok((await send(path,fields,true)).status>=400);
  assert.ok((await send(path.replace(project,other),fields)).status>=400);
  for (const extra of [{confirm:'no'},{token:'0'.repeat(64)},{where:'project'},{medium:'film'},{topic:'character'}]) {
    assert.ok((await send(path,{...fields,...extra})).status>=400);
  }
  assert.equal((await send(path+'?branch=anything',fields)).status,400);
  assert.deepEqual(book.read(project),earlier);
  const receipt=await send(path,fields);
  assert.equal(receipt.status,303,(await receipt.text()).slice(-360));
  assert.equal(receipt.headers.get('location'),base+'/bible?v='+(version+1)+'#fact-'+fields.requestId);
  assert.equal((await send(path,fields)).headers.get('location'),receipt.headers.get('location'));
  assert.equal((await send(path,{...fields,requestId:randomUUID()})).status,409);
  assert.match(book.compare(project,fact.id).reason,/already applies/u);
  const current=book.read(project);
  assert.equal(current.latest,version+1);
  assert.equal(current.facts.length,2);
  const saved=current.facts[0];
  assert.equal(saved.id,fields.requestId);
  assert.deepEqual(current.facts[1],fact);
  assert.deepEqual(book.read(project,version).facts,earlier.facts);
  assert.equal(saved.place.key,target);
  assert.equal(saved.direction,fact.direction);
  assert.equal(saved.decision,fact.decision);
  assert.equal(saved.medium,fact.medium);
  assert.equal(saved.topic,fact.topic);
  assert.ok(!JSON.stringify(saved).includes(fact.id));
  assert.deepEqual(book.page(project).origins.get(saved.id),{id:fact.id,version:fact.version});
  assert.deepEqual(missions.list(project).map(m=>m.id),history);
  assert.match(detail(mission).storyCheck.destination.reason,/newer version/u);
  assert.equal((await send(url,{token:plan.token,line:proposal})).status,409);
  const next=checks.offer(project,{target,medium:'film'});
  assert.deepEqual(next.options.map(o=>o.id),[saved.id]);
  assert.deepEqual(checks.offer(project,{target:fact.place.key,medium:'film'}).options.map(o=>o.id),[fact.id]);
  assert.equal(store.storyboards.get(project,storyboard).shots[0].id,shots[1]);
  await stop();
  const restored=openStudio(file);
  try {
    assert.deepEqual(restored.storyBible.read(project),current);
    assert.equal(restored.storyBible.page(project).origins.get(saved.id).id,fact.id);
    assert.equal(restored.storyBible.carry(project,fact.id,fields),saved.version);
    assert.deepEqual(restored.missions.list(project).map(m=>m.id),history);
  } finally { restored.close(); }
});

test('a carry comparison rejects a changed board, removed or replaced placement and retired or respecified source',async t=>{
  const {store,book,project,base,send,file}=await setup(t,localModel());
  const {id,shots,keys}=board(store,project);
  const fact=keep(store,project,'world',rule,{where:keys[1],medium:'film'});
  const update=(op,version,fields={})=>store.storyboards.update(project,id,op,shots[1],{...fields,expected:String(version)});
  const transfer=token=>({token,requestId:randomUUID(),confirm:'yes'});
  const path=base+'/bible/carry/'+fact.id;
  update('up',3);
  const first=book.compare(project,fact.id);
  update('down',4);
  assert.equal((await send(path,transfer(first.token))).status,409);
  const second=book.compare(project,fact.id);
  keep(store,project,'sound',signal);
  assert.equal((await send(path,transfer(second.token))).status,409);
  const current=book.compare(project,fact.id);
  const fields={title:'Repeated view',picture:original,notes:'Private sound note'};
  update('remove',5);
  assert.match(book.compare(project,fact.id).reason,/removed/u);
  update('add',6,fields);
  assert.match(book.compare(project,fact.id).reason,/removed/u);
  assert.equal((await send(path,transfer(current.token))).status,409);
  const elsewhere=keep(store,project,'picture',rule,{where:'board/'+id+'/7/'+shots[1]});
  const here=()=>book.compare(project,elsewhere.id);
  update('save',7,{...fields,notes:'One extra sound cue'});
  assert.match(here().reason,/changed/u);
  update('save',8,fields);
  assert.match(here().reason,/changed/u);
  const pinned=keep(store,project,'picture',rule,{where:'board/'+id+'/9/'+shots[1]});
  update('up',9);
  const db=new DatabaseSync(file);
  try {
    const row=db.prepare('SELECT content FROM storyboard_version WHERE storyboard_id=? AND version=10').get(id);
    const content=JSON.parse(row.content);
    content.shots.push(content.shots[0]);
    const edit=db.prepare('UPDATE storyboard_version SET content=? WHERE storyboard_id=? AND version=10');
    edit.run(JSON.stringify(content),id);
    assert.match(book.compare(project,pinned.id).reason,/More than one/u);
    edit.run(row.content,id);
  } finally {db.close();}
  const proposal=book.compare(project,pinned.id);
  assert.ok(proposal.token);
  book.save(project,{requestId:randomUUID(),version:String(book.read(project).version),entry:pinned.id,action:'retire'});
  assert.throws(()=>book.carry(project,pinned.id,transfer(proposal.token)));
  const active=keep(store,project,'picture',rule,{where:'board/'+id+'/9/'+shots[1]});
  const pending=book.compare(project,active.id);
  book.save(project,{requestId:randomUUID(),version:String(book.read(project).version),entry:active.id,action:'keep',
    decision:active.decision,medium:'play',topic:active.topic,where:active.place.key});
  assert.throws(()=>book.carry(project,active.id,transfer(pending.token)));
  assert.ok(book.compare(project,active.id).token);
  assert.equal(book.compare(project,active.id).fact.medium,'play');
  const global=keep(store,project,'character','The lighthouse keeper is awake.');
  assert.throws(()=>book.compare(project,global.id));
});

test('a phone creator sees the cut on both sides and chooses a fresh film review without passing a handoff to play',
 {skip:!chrome},async t=>{
  const calls=[];
  const {store,book,project,base,origin,checks,scope,missions,open,detail,approve,finish}=await setup(t,localModel(calls));
  const {id,shots,keys}=board(store,project);
  const fact=keep(store,project,'world',rule,{where:keys[1],medium:'film'});
  store.storyboards.update(project,id,'up',shots[1],{expected:'3'});
  const target='board/'+id+'/4/'+shots[1];
  scope();
  const page=await open(375);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.context().on('request',r=>{if(!r.url().startsWith(origin+'/')) errors.push(r.url());});
  await page.goto(origin+base+'/bible');
  await page.getByRole('link',{name:'Compare with the latest shot'}).tap();
  await page.getByText('Does the fact still fit?').waitFor();
  const compare=page.locator('.story-transfer');
  assert.match(await compare.innerText(),/Shot 2 · Repeated view/u);
  assert.match(await compare.innerText(),/Shot 1 · Repeated view/u);
  assert.match(await compare.innerText(),/Film only/u);
  assert.match(await compare.innerText(),/The lead-in changed\. The following shot changed\./u);
  const neighbor=compare.locator('details').last();
  await neighbor.locator('summary').tap();
  assert.match(await neighbor.innerText(),/Private sound note/u);
  assert.ok(!(await compare.innerText()).includes('Private answer rationale'));
  for (const [width,height] of [[320,700],[844,390],[1280,810],[375,812]]) {
    await page.setViewportSize({width,height});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  const save=compare.getByRole('button',{name:'Keep on version 4'});
  await save.tap();
  assert.equal(book.read(project).version,1);
  assert.equal(missions.list(project).length,0);
  await compare.getByRole('checkbox').check();
  await save.tap();
  await page.waitForURL(url=>url.searchParams.get('v')==='2');
  const copied=book.read(project).facts[0];
  assert.ok(page.url().endsWith('#fact-'+copied.id));
  assert.equal((await page.getByText(/Original fact · Bible v1/u).getAttribute('href')),base+'/bible?v=1#fact-'+fact.id);
  assert.equal(missions.list(project).length,0);
  assert.deepEqual(checks.offer(project,{target,medium:'play'}).options,[]);
  const link=page.locator('#fact-'+copied.id).getByRole('link',{name:'Check here'});
  await link.tap();
  await page.waitForURL(url=>url.searchParams.get('target')===target);
  assert.equal(await page.locator('[name="fact-'+fact.id+'"]').count(),0);
  const slot=page.locator('[name="fact-'+copied.id+'"]');
  await slot.check();
  const form=page.locator('form:has([name=scene])');
  await form.locator('[name=scene]').fill(original);
  await form.locator('button').last().tap();
  await page.waitForURL(origin+base+'/missions/*');
  const mission=page.url().split('/').at(-1);
  assert.equal(detail(mission).state,'draft');
  assert.equal((await approve(mission)).status,303);
  assert.ok((await finish(mission)).complete);
  assert.ok(calls.length>=4);
  assert.ok(!JSON.stringify(calls).includes(fact.id));
  assert.deepEqual(errors,[]);
});

test('changes next to a fact are visible even under matching titles, while format drift and superseded decisions stop reuse',async t=>{
  const {store,book,project}=await setup(t,localModel());
  const {id,shots,keys}=board(store,project);
  const fact=keep(store,project,'world',rule,{where:keys[1]});
  const compare=()=>book.compare(project,fact.id);
  const sequence=(n,format)=>store.storyboards.update(project,id,'sequence','',{
    expected:String(n),title:'Harbor',intent:'Do we hear the boats?',format});
  store.storyboards.update(project,id,'save',shots[0],{
    expected:'3',title:'Repeated view',picture:original,notes:'One horn instead of three.'});
  sequence(4,'landscape');
  const review=compare();
  assert.equal(review.source.before,review.latest.before);
  assert.deepEqual(review.changes,['The lead-in changed.','The sequence has a new intent.']);
  assert.equal(review.latest.previous.notes,'One horn instead of three.');
  sequence(5,'portrait');
  sequence(6,'landscape');
  assert.match(compare().reason,/format changed/u);
  const request={requestId:randomUUID(),token:review.token,confirm:'yes'};
  assert.throws(()=>book.carry(project,fact.id,request));
  const current=keep(store,project,'world',rule,{where:'board/'+id+'/7/'+shots[1]});
  store.storyboards.update(project,id,'up',shots[1],{expected:'7'});
  const {token}=book.compare(project,current.id);
  store.projectDecisions.record(project,{id:randomUUID(),outcome:'accepted',supersedes:current.decision,
    title:'A window opens',direction:'The shutters come up at the second horn.',rationale:'Change of timing.'});
  assert.throws(()=>book.carry(project,current.id,{...request,token}));
  assert.throws(()=>book.compare(project,current.id));
  assert.equal(book.read(project).latest,2);
});
