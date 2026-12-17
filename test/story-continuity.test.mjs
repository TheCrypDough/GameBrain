import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {continuityCrew,continuityDirection,proposedScene,storyLead} from '../src/story-direction.mjs';
import {storyTarget} from '../src/story-checks.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio} from '../src/studio-store.mjs';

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
  const app=createStudioServer({store,runner,accessKey}).listen(0,'127.0.0.1');
  let browser;
  t.after(async()=>{
    await browser?.close();
    await new Promise(done=>{app.close(done);app.closeAllConnections();});
    await worker.stop();
    await runner.stop();
    store.close();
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
  return {root,file,store,missions,book,checks,project,other,base,path,origin,send,scope,form,draft,detail,approve,worker,runner,step,finish,open};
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
