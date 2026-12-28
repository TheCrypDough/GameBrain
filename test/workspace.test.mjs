import test from 'node:test';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createStudioServer} from '../src/studio-server.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {reviewPart} from '../src/review-questions.mjs';
import {findSpecialist,specialistTeams,studioLeadership,specialistConsultant} from '../src/specialist-roster.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import {suggest,workflowCatalog} from '../src/workspace/suggest.mjs';

const create=(s,media)=>s.createProject({title:'Private title',description:'Private project description',creator:'Studio',media});
function payload(key,brief=''){
  const {lead,goal,test,jobs}=workflows.get(key);
  return {request:randomUUID(),parent:null,plan:{key,lead,brief,goal,test,jobs:structuredClone(jobs)}};
}

test('every individual in all departments has an ordered job in a workflow that fits Canvas',t=>{
  const s=openStudio(':memory:');
  t.after(()=>s.close());
  const p=create(s,'film'),other=create(s,'content');
  const covered=new Set(),catalog=workflowCatalog();
  assert.equal(catalog.workflows.length,workflows.size);
  const all=[...studioLeadership,...specialistTeams.flatMap(team=>[team.lead,...team.specialists])];
  assert.equal(catalog.people.length,all.length);
  for(const [key,workflow] of workflows){
    const saved=s.workflows.save(p,payload(key,'u'.repeat(420)));
    const subject='workflow.'+saved.id;
    const review=studioWorkReview(s,p,subject);
    assert.equal(review.lead,workflow.lead);
    assert.deepEqual(review.crew,workflow.jobs.map(([id])=>id));
    for(const who of [review.lead,...review.crew]){
      assert.ok(findSpecialist(who),key+' '+who);
      covered.add(who);
    }
    assert.ok(review.question.length<=1600);
    assert.doesNotMatch(review.question,/Private/);
    assert.throws(()=>studioWorkReview(s,other,subject),{status:404});
    for(const id of review.crew){
      assert.equal(reviewPart(review,review.question,id).ask,review.parts.asks[id]);
    }
  }
  assert.deepEqual([...covered].sort(),all.map(r=>r.id).sort());
  const groups=group=>catalog.workflows.filter(w=>w.group===group).length;
  assert.ok(groups('Engines')>=22&&groups('Platforms')>=12);
});

test('suggestions use the brief and respect named departments, literal products and exclusions',()=>{
  for(const [request,job] of [
    ['Make a cartoon','cel'],['animate an anime scene','cel'],['stealth action','stealth'],
    ['a 3d sims style game','life'],['a sidescroller','scroll'],['unreal 5.9','unreal-specialist'],
    ['ship on Steam','steam-release-specialist'],['Build an MMORPG','online'],['An NPC with memory','characters'],
    ['I need an editor macro','automate'],['game design document','design'],['score music and sound effects','score'],
    ['reddit forums and open source','research'],['I want marketing','launch']
  ])assert.equal(suggest(request,'game',null).key,job,request);
  const team=suggest('A stealth RPG with NPCs in Godot for Steam','game',null);
  assert.ok(team.requested.every(id=>team.jobs.some(([role])=>role===id)));
  assert.ok(team.jobs.length<=6);
  const mute=suggest('No voice or lip sync. Use anime.','film','sound');
  assert.ok(mute.omitted.length>=2);
  assert.ok(mute.jobs.every(([id])=>!mute.omitted.includes(id)));
  const judges=suggest('Council of Judges and Improvement Council','content',null);
  assert.deepEqual(judges.reviews,['judges','improvement']);
  assert.ok(!judges.jobs.some(([role])=>judges.reviews.includes(role)));
  assert.equal(suggest('','film',null).fallback,true);
  assert.throws(()=>suggest(1,'game',null),{status:400});
  assert.throws(()=>suggest('','game','__proto__'),{status:400});
});

test('an editable job is pinned, scoped, bounded and recoverable with the creator’s result',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-workspace-recovery-'));
  t.after(()=>rm(root,{force:true,recursive:true}));
  const from=join(root,'source'),to=join(root,'destination'),archive=join(root,'backup'),path=join(from,'studio.sqlite');
  await mkdir(join(from,'library'),{recursive:true});
  const before=openStudio(path),p=create(before,'game'),q=create(before,'film');
  const add=id=>before.addRevision(id,{label:'Cut 1',notes:'Private version',destination:'browser',url:'https://example.test/'});
  const revisionId=add(p),foreign=add(q);
  before.close();
  const legacy=new DatabaseSync(path);
  legacy.exec('DROP TABLE workflow_decision; DROP TABLE crew_workflow; DROP INDEX workflow_replies; PRAGMA user_version=172;');
  legacy.close();

  const s=openStudio(path);
  const item=payload('online','Test one reconnect.');
  const {workflows:w}=s;
  item.plan.lead='project-lead';
  item.plan.jobs.reverse();
  item.plan.jobs[1][1]='Show both ways to reconnect.';
  const order=w.save(p,item);
  assert.deepEqual(w.save(p,item),order);
  assert.equal(w.history(p).items.length,1);
  assert.throws(()=>w.save(p,{...item,plan:{...item.plan,goal:'Other goal'}}),{status:409});
  assert.throws(()=>w.open(q,order.id),{status:404});
  assert.throws(()=>w.save(q,{...item,parent:order.id}),{status:404});
  const decision={base:null,state:'changes',result:'Private evidence',revisionId};
  assert.throws(()=>w.decide(p,order.id,{...decision,revisionId:foreign}),{status:404});
  const receipt=w.decide(p,order.id,decision);
  assert.throws(()=>w.decide(p,order.id,decision),{status:409});
  w.decide(p,order.id,{...decision,base:receipt.id,state:'complete',result:'Ready for the next test'});
  const next=w.save(p,{...payload('debug'),parent:order.id});
  const details=w.details(p,order.id);
  assert.equal(details.entry.latest.state,'complete');
  assert.equal(details.children[0].id,next.id);
  assert.equal(details.decisions[1].revision,revisionId);
  const subject='workflow.'+order.id;
  const draft=studioWorkReview(s,p,subject);
  assert.doesNotMatch(draft.question,/Private|Ready for/);
  assert.match(draft.question,/Show both ways/);
  assert.deepEqual(draft.crew,item.plan.jobs.map(j=>j[0]));
  const scopeId=s.missions.saveScope(p,{workspace:root,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  const mission=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
    roleIds:draft.crew,handoffLead:draft.lead,studioWork:subject,reviewDraft:draft,question:draft.question},()=>{});
  assert.equal(w.details(p,next.id).threads.length,0);
  assert.equal(w.details(p,order.id).threads[0].mission,mission);
  s.close();

  assert.equal((await backupStudio(from,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,to);
  const copy=openStudio(join(to,'studio.sqlite'));
  try{
    const fresh=copy.workflows.details(p,order.id);
    assert.deepEqual(fresh.decisions,details.decisions);
    assert.equal(fresh.threads[0].tasks.length,draft.crew.length+1);
    assert.equal(fresh.threads[0].mission,mission);
    assert.deepEqual(studioWorkReview(copy,p,subject),draft);
    assert.equal(copy.workflows.open(p,next.id).parent,order.id);
    assert.deepEqual(copy.workflows.history(q).items,[]);
    assert.throws(()=>copy.workflows.details(q,next.id),{status:404});
  }finally{copy.close();}
});

test('a manual chapter survives upgrading a saved workflow, retry and a stopped restore in another folder',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-work-output-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const from=join(root,'live'),to=join(root,'restored'),archive=join(root,'backup'),path=join(from,'studio.sqlite');
  await mkdir(join(from,'library'),{recursive:true});
  const before=openStudio(path),p=create(before,'content'),q=create(before,'game');
  const {id}=before.workflows.save(p,payload('fiction'));
  const other=before.workflows.save(p,payload('fiction')).id;
  before.close();
  const prior=new DatabaseSync(path);
  prior.exec('DROP TABLE workflow_output; PRAGMA user_version=173;');
  prior.close();
  const s=openStudio(path),book=s.workflowOutputs;
  const data={request:randomUUID(),fields:{title:'New draft',body:'  Opening\n\nAn ending.\n'},previous:0,sources:{}};
  const saved=book.save(p,id,data);
  assert.equal(book.save(p,id,data),saved);
  assert.throws(()=>book.save(p,other,data),{status:409});
  assert.throws(()=>book.open(p,other,saved),{status:404});
  assert.throws(()=>book.open(q,id,saved),{status:404});
  assert.throws(()=>book.save(p,id,{...data,fields:{...data.fields,extra:true}}),{status:400});
  assert.throws(()=>book.save(p,id,{...data,request:randomUUID(),fields:{...data.fields,body:'x'.repeat(60001)}}),{status:400});
  const made=book.open(p,id,saved);
  s.manuscript.save(p,{id:randomUUID(),parent:made.entity,title:'Edit',body:'Another version.'});
  const next=book.save(p,id,{...data,request:randomUUID()});
  assert.equal(book.history(p,id,next).items[0].id,saved);
  assert.equal(s.workflows.details(p,id).threads.length,0);
  s.close();
  assert.equal((await backupStudio(from,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,to);
  const copy=openStudio(join(to,'studio.sqlite'));
  try{
    assert.equal(copy.workflowOutputs.save(p,id,data),saved);
    assert.deepEqual(copy.workflowOutputs.open(p,id,saved).fields,data.fields);
    assert.equal(copy.manuscript.open(p,made.entity).body,data.fields.body);
    assert.notEqual(copy.manuscript.open(p,made.entity).latest,made.entity);
  }finally{copy.close()}
});

test('creating and reopening work requires same-origin Studio access to the right workflow',async t=>{
  const {path,origin,send,p,q,s}=await host(t);
  const {id}=s.workflows.save(p,payload('fiction'));
  const make=path+'/'+id+'/make';
  const data={request:randomUUID(),previous:0,fields:{title:'A draft',body:'Chapter <b>one</b>'},sources:{}};
  assert.notEqual((await fetch(origin+make,{redirect:'manual'})).status,200);
  assert.equal((await send(make,data,'https://other.test')).status,403);
  assert.equal((await send(make.replace(p,q),data)).status,404);
  assert.equal(s.workflowOutputs.history(p,id).items.length,0);
  const r=await send(make,data);
  assert.equal(r.status,201);
  const pin=path+'/'+id+'/output/'+(await r.json()).id;
  assert.equal((await send(pin.replace(p,q))).status,404);
  const copy=await (await send(pin)).text();
  assert.match(copy,/Chapter &lt;b&gt;one&lt;\/b&gt;/);
  assert.doesNotMatch(copy,/Chapter <b>one<\/b>/);
});

test('an invalid assignment cannot change a saved workflow or add a review seat',t=>{
  const s=openStudio(':memory:');t.after(()=>s.close());
  const p=create(s,'content'),seed=payload('characters'),j=seed.plan.jobs;
  for(const change of [{jobs:[j[0]]},{jobs:[...j,...j]},{jobs:[j[0],j[0]]},{jobs:[j[0],[seed.plan.lead,'Lead']]},
    {jobs:[j[0],['improvement-council','Review early']]},{jobs:[j[0],['__proto__','x']]},
    {jobs:[null,j[1]]},{jobs:[j[0],[j[1][0],'']]},{lead:j[0][0]},{brief:{value:'text'}},
    {test:'x'.repeat(241)},{test:'\u0000'},{title:'fake title'},
    {jobs:j.map(([role])=>[role,'m'.repeat(240)]),brief:'x'.repeat(420)}]){
    assert.throws(()=>s.workflows.save(p,{...seed,plan:{...seed.plan,...change}}),{status:400});
  }
  assert.equal(s.workflows.history(p).items.length,0);
  const items=Array.from({length:18},()=>s.workflows.save(p,payload('spark')));
  const h=s.workflows.history(p);
  assert.equal(h.items.length,15);
  assert.equal(s.workflows.history(p,h.before).items[0].id,items[2].id);
});

async function host(t){
  const state=await mkdtemp(join(tmpdir(),'gb-workspace-'));
  const s=openStudio(':memory:'),p=create(s,'game'),q=create(s,'film'),key=randomUUID();
  s.missions.saveScope(p,{workspace:state,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false,
    runner:{validateTask(){},localTextConfigured:true}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();server.close();s.close();await rm(state,{recursive:true,force:true,maxRetries:3});});
  const origin='http://127.0.0.1:'+server.address().port;
  let cookie='';
  const send=(path,body,from=origin)=>fetch(origin+path,{redirect:'manual',
    headers:{cookie,origin:from,accept:'application/json'},...(body?{method:'POST',body:new URLSearchParams({data:JSON.stringify(body)})}:{})});
  cookie=(await fetch(origin+'/studio/sign-in',{method:'POST',headers:{origin},redirect:'manual',body:new URLSearchParams({key})}))
    .headers.get('set-cookie').split(';')[0];
  return {s,p,q,cookie,origin,send,state,path:'/studio/projects/'+p+'/workspace'};
}

test('workspace links and actions require the right project and a signed-in same-origin author',async t=>{
  const {path,origin,send,p,q,s}=await host(t);
  for(const suffix of ['','/catalog'])assert.equal((await fetch(origin+path+suffix,{redirect:'manual'})).status,303);
  const draft=payload('characters','<script>Secret author request</script>');
  assert.equal((await send(path+'/save',draft,'https://example.org')).status,403);
  for(const suffix of ['?job=constructor','?job=online&job=online','?before=0','?before=1&job=research','?job=online&notes=x']){
    assert.equal((await send(path+suffix)).status,400);
  }
  assert.equal((await send(path+'/suggest',{key:'spark',brief:'x'.repeat(421)})).status,400);
  assert.equal((await send(path+'/suggest',{key:'board',brief:'A journey.'})).status,200);
  assert.equal(s.workflows.history(p).items.length,0);
  const {id}=await (await send(path+'/save',draft)).json();
  assert.match(await (await send(path+'/'+id)).text(),/&lt;script&gt;Secret author request/);
  assert.equal((await send(path.replace(p,q)+'/'+id)).status,404);
  assert.equal((await send(path.replace(p,q)+'?from='+id)).status,404);
  assert.equal((await send(path.replace(p,q)+'/'+id+'/decide',{base:null,state:'complete',result:'Completed',revisionId:null})).status,404);
  assert.doesNotMatch(await (await send(path.replace(p,q))).text(),/Secret author request/);
  assert.equal((await send(path+'/save',{...draft,extra:'field'})).status,400);
  assert.equal(s.missions.list(p,5).length,0);
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a phone creator changes a crew, drafts ordered and separate missions and links a second step',
  {skip:!browser,timeout:40000},async t=>{
  const {s,p,cookie,origin,path}=await host(t);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});t.after(()=>app.close());
  const ui=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const [name,value]=cookie.split('=');
  await ui.context().addCookies([{name,value,url:origin}]);
  ui.setDefaultTimeout(5000);
  const errors=[];
  ui.on('pageerror',e=>errors.push(e.message));
  const el=k=>ui.locator('[data-ws-'+k+']');
  const width=async()=>assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),375);
  await ui.goto(origin+path);
  await ui.waitForFunction(()=>!!document.querySelector('[data-ws-request]').onsubmit);
  await width();
  await el('browse').first().tap();
  await el('filter').fill('NPC');
  assert.equal(await ui.locator('button[data-ws-pick=characters]').count(),1);
  await ui.keyboard.press('Escape');
  await ui.locator('#ws-intent').fill('Give an NPC a memory and let it change their next line.');
  await el('suggest').tap();
  await el('save').waitFor();
  await width();
  await el('lead').selectOption('project-lead');
  await el('up').nth(1).tap();
  await el('ask').first().fill('Offer a line that changes at the second meeting.');
  await Promise.all([ui.waitForResponse(r=>r.url().endsWith('/suggest')),el('suggest').tap()]);
  await ui.getByText(/Restored your edits/).waitFor();
  assert.equal(await el('lead').inputValue(),'project-lead');
  assert.match(await el('ask').first().inputValue(),/second meeting/);
  await el('browse').last().tap();
  await el('filter').fill('cel');
  await ui.locator('[data-ws-pick=cel]').tap();
  await el('title').filter({hasText:'Plan hand-drawn animation'}).waitFor();
  await el('suggest').tap();
  await ui.getByText(/Restored your edits/).waitFor();
  assert.equal(await el('member').first().inputValue(),'dialogue-specialist');
  assert.match(await el('ask').first().inputValue(),/second meeting/);
  await el('save').tap();
  await el('canvas').waitFor();
  const saved=ui.url();
  const first=s.workflows.history(p).items[0];
  const plan=s.workflows.open(p,first.id).plan;
  assert.equal(plan.lead,'project-lead');
  assert.equal(plan.jobs[0][0],'dialogue-specialist');
  const draft=studioWorkReview(s,p,'workflow.'+first.id);
  await width();
  for(const action of ['canvas','parallel']){
    await el(action).tap();
    const dialog=ui.getByRole('dialog',{name:'Ask the team'});
    await dialog.waitFor();
    assert.equal(await dialog.locator('select[data-lead]').isVisible(),action==='canvas');
    if(action==='canvas')assert.equal(await dialog.locator('select[data-lead]').inputValue(),draft.lead);
    assert.equal(await ui.locator('#lc-text').inputValue(),draft.question);
    await dialog.locator('[data-apply]').tap();
    assert.equal(s.missions.list(p,5).length,action==='canvas'?0:1);
    const written=ui.waitForResponse(r=>r.request().method()==='POST');
    await ui.locator('[data-send]').tap();
    assert.equal((await written).status(),201);
    await ui.goto(saved);
    await el('canvas').waitFor();
    const threads=s.workflows.details(p,first.id).threads;
    assert.equal(threads[0].state,'draft');
    const tasks=s.missions.details(p,threads[0].mission).tasks;
    const roles=tasks.map(task=>JSON.parse(task.input).specialistWork.roleId);
    if(action==='canvas')assert.deepEqual(roles,[draft.lead,...draft.crew]);
    else{
      assert.deepEqual(roles.toSorted(),draft.crew.toSorted());
      for(const task of tasks){
        const input=JSON.parse(task.input);
        assert.equal(input.canvasQuestion.part.ask,draft.parts.asks[input.specialistWork.roleId]);
      }
    }
    for(const task of tasks){
      assert.ok(JSON.parse(task.input).reviewOnly);
      assert.doesNotMatch(task.input,/Private title|Private project description/);
    }
  }
  await ui.locator('[name=result]').fill('Do not send this private note');
  await ui.locator('[name=state]').selectOption('changes');
  await el('decide').tap();
  await ui.getByText('Do not send this private note').first().waitFor();
  await ui.getByRole('link',{name:'Edit a copy'}).tap();
  await el('save').waitFor();
  assert.match(await el('question').textContent(),/second meeting/);
  assert.doesNotMatch(await el('question').textContent(),/private note/);
  await el('save').tap();
  await el('canvas').waitFor();
  assert.equal(s.workflows.details(p,first.id).children.length,1);
  assert.equal(s.workflows.history(p).items.length,2);
  await width();
  assert.deepEqual(errors,[]);
});

test('the project finder is pinned to private shells, with no project data in its index',async t=>{
  const {s,p,path,send,origin}=await host(t);
  const base='/studio/projects/'+p;
  for(const where of ['/','/community','/studio/sign-in','/studio']){
    assert.doesNotMatch(await (await send(where)).text(),/class="gb-jump"|src="\/studio\/jump.js"/);
  }
  assert.equal((await fetch(origin+'/studio/jump.js',{redirect:'manual'})).status,303);
  const script=await send('/studio/jump.js');
  const bytes=await script.bytes();
  const hash='sha256-'+createHash('sha256').update(bytes).digest('base64');
  assert.doesNotMatch(Buffer.from(bytes).toString(),/Private title|Private project description/);
  assert.equal(script.headers.get('cross-origin-resource-policy'),'same-origin');
  for(const where of [base,path,base+'/look',base+'/team/npc-writer',base+'/canvas']){
    const page=await send(where),html=await page.text();
    assert.equal(page.status,200,where);
    assert.ok(html.includes('src="/studio/jump.js" integrity="'+hash+'"'),where);
    assert.ok(html.includes('class="gb-jump" href="'+path+'"'));
    const policy=page.headers.get('content-security-policy');
    assert.ok(policy.includes("default-src 'none'")||policy.includes("frame-ancestors 'none'"));
    assert.ok(policy.includes("'"+hash+"'")||policy.includes("script-src 'self'"),where);
  }
  const {people,workflows}=workflowCatalog();
  for(const r of people)assert.ok(workflows.some(w=>w.ids.includes(r.id)),r.id);
  for(const suffix of ['?person=constructor','?idea=1','?person=npc-writer&job=characters','?person=improvement-council']){
    assert.equal((await send(path+suffix)).status,400);
  }
  const other=s.exploreIdea({requestId:randomUUID(),brief:'Private pitch'});
  const url='/studio/projects/'+other;
  assert.match(await (await send(url+'/idea')).text(),/workspace\?idea=1/);
  assert.match(await (await send(url+'/workspace?idea=1')).text(),/Private pitch/);
  assert.doesNotMatch(await (await send(url+'/workspace')).text(),/Private pitch/);
});

test('find jobs, people and tools across editors without losing a draft or transmitting a search',
  {skip:!browser,timeout:30000},async t=>{
  const {s,p,q,cookie,origin,path}=await host(t);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});t.after(()=>app.close());
  const ui=await app.newPage({viewport:{width:1280,height:812}});
  const [name,value]=cookie.split('=');
  await ui.context().addCookies([{name,value,url:origin}]);
  ui.setDefaultTimeout(5000);
  const errors=[],requests=[];
  ui.on('pageerror',e=>errors.push(e.message));
  ui.on('request',r=>requests.push(r.url()));
  const project=origin+'/studio/projects/'+p;
  await ui.goto(origin+path);
  const input=ui.locator('#ws-intent');
  await input.fill('Untouched draft');
  const trigger=ui.locator('header .gb-jump'),picker=ui.locator('.gb-project-finder');
  const search=picker.getByRole('searchbox');
  await input.press('Control+k');
  await search.fill('@NPC');
  const first=picker.locator('a').first();
  assert.match(await first.getAttribute('href'),/\/team\/npc-/u);
  await search.press('ArrowDown');
  assert.ok(await first.evaluate(a=>a===document.activeElement));
  await ui.keyboard.press('Escape');
  assert.ok(await input.evaluate(a=>a===document.activeElement));
  assert.equal(await input.inputValue(),'Untouched draft');
  await trigger.click();
  await search.fill('>cartoon');
  assert.equal(await first.getAttribute('href'),path+'?job=cel');
  assert.equal(await first.getAttribute('target'),'_blank');
  await search.fill('#Council');
  assert.equal(await first.getAttribute('href'),'/studio/projects/'+p+'#revisions');
  await search.fill('private typing goes nowhere');
  assert.equal(await picker.locator('a').count(),0);
  await search.fill('#Look Studio');
  const popup=ui.waitForEvent('popup');
  await search.press('Enter');
  const destination=await popup;
  await destination.waitForLoadState();
  assert.equal(destination.url(),project+'/look');
  await destination.close();
  assert.equal(await input.inputValue(),'Untouched draft');
  assert.ok(requests.every(url=>!url.includes('private')&&!url.includes('NPC')&&!url.includes('cartoon')));
  await input.fill('');
  await ui.setViewportSize({width:360,height:800});
  await ui.goto(project+'/team/npc-writer');
  await ui.getByText('Workflows with this person',{exact:true}).click();
  const jobs=ui.locator('[data-ws-dialog]');
  await jobs.waitFor();
  assert.deepEqual((await jobs.locator('[data-ws-pick]').evaluateAll(nodes=>nodes.map(n=>n.dataset.wsPick))).sort(),
    workflowCatalog().workflows.filter(w=>w.ids.includes('npc-writer')).map(w=>w.key).sort());
  await jobs.locator('[data-ws-pick=characters]').click();
  await ui.locator('[data-ws-save]').waitFor();
  await ui.goto(origin+'/studio/projects/'+q);
  await trigger.click();
  await search.fill('#Game design document');
  assert.equal(await picker.locator('a').count(),0);
  await search.fill('#Manuscript');
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),360);
  await picker.getByRole('checkbox').uncheck();
  await first.click();
  await ui.waitForURL(origin+'/studio/projects/'+q+'/manuscript');
  const idea=brief=>origin+'/studio/projects/'+s.exploreIdea({requestId:randomUUID(),brief})+'/workspace?idea=1';
  await ui.goto(idea('A cartoon that works without dialogue.'));
  await ui.locator('[data-ws-save]').waitFor();
  assert.equal(await input.inputValue(),'A cartoon that works without dialogue.');
  assert.equal(await s.missions.list(p,5).length,0);
  await ui.goto(idea('Use these words '+'and keep the rest private. '.repeat(28)));
  assert.equal(await input.inputValue(),'');
  await ui.locator('[data-ws-source]').evaluate(src=>src.setSelectionRange(0,15));
  await ui.locator('[data-ws-excerpt]').click();
  assert.equal(await input.inputValue(),'Use these words');
  assert.deepEqual(errors,[]);
});
