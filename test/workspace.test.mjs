import test from 'node:test';
import {StudioError} from '../src/studio-fields.mjs';
import {firstOutput} from '../src/production/plan.mjs';
import {firstPass,labels,startingSteps,startingFormat} from '../src/workspace/paths.mjs';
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
import {suggestConnections,suggestedPasses} from '../src/workspace/connections/suggest.mjs';
import {sequencePlan} from '../src/workspace/sequence.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import {readTransfer,fits} from '../src/workspace/transfers.mjs';
import {teamHandoffs} from '../src/workspace/team-handoffs.mjs';
import {startingTeams} from '../src/workspace/starting-teams.mjs';
import {rolePaths} from '../src/workspace/role-paths.mjs';
import {combinedPlan,matchingTeams,matchPeople} from '../src/workspace/team-matches.mjs';
import {suggest,workflowCatalog} from '../src/workspace/suggest.mjs';
import {rankDirectory,pitchDestination} from '../src/workspace/entrance.mjs';
import {positivePitch,shotIntent} from '../src/workspace/screen.mjs';
import {openingCrew} from '../src/workspace/opening-crew.mjs';

const create=(s,media)=>s.createProject({title:'Private title',description:'Private project description',creator:'Studio',media});
function payload(key,brief=''){
  const {lead,goal,test,jobs}=workflows.get(key);
  return {request:randomUUID(),parent:null,plan:{key,lead,brief,goal,test,jobs:structuredClone(jobs)}};
}

test('creator corrections reach each team and individual through the review step only',t=>{
  const s=openStudio(':memory:');
  t.after(()=>s.close());
  const p=create(s,'game'),q=create(s,'film'),w=s.workflows;
  const jobs=[...workflows.keys()].map(key=>payload(key,'Only a flash from the ridge.'));
  for(const role of workflowCatalog().people)jobs.push({request:randomUUID(),parent:null,
    plan:{key:'solo',role:role.id,brief:'Only a flash from the ridge.'}});
  for(const data of jobs){
    const old=w.save(p,data);
    const correction={request:randomUUID(),parent:old.id,plan:{key:'correct',text:'No entrance. Keep the light.',task:null,stamp:null}};
    const copy=w.save(p,correction);
    const newReview=studioWorkReview(s,p,'workflow.'+copy.id);
    assert.equal(copy.parent,old.id);
    assert.equal(copy.latest,null);
    assert.equal(w.save(p,correction).id,copy.id);
    assert.equal(w.open(p,old.id).plan.correction,undefined);
    assert.match(newReview.parts.shared,/Creator correction · No entrance/);
    assert.equal(newReview.crew.length,old.plan.jobs.length);
    assert.ok(newReview.question.length<=1600);
    assert.doesNotMatch(newReview.question,/Private/);
    assert.deepEqual(newReview.crew,old.plan.jobs.map(([id])=>id));
    assert.deepEqual(w.details(p,copy.id).threads,[]);
    if(!copy.plan.lead)continue;
    const single=studioWorkReview(s,p,'workflow.'+copy.id+'.J1');
    assert.match(single.parts.shared,/Creator correction/);
  }
  const old=w.save(p,payload('intercut','Only a flash.'));
  const data={request:randomUUID(),parent:old.id,plan:{key:'correct',text:'Just the light.',task:null,stamp:null}};
  assert.throws(()=>w.save(q,data),{status:404});
  for(const bad of [{task:randomUUID(),stamp:'b'.repeat(64)},{text:'One\nTwo'},{text:'a'.repeat(281)},{goal:'changed'}])
    assert.throws(()=>w.save(p,{...data,plan:{...data.plan,...bad}}),StudioError);
  const first=w.save(p,data);
  const omit=['entrances','caves'];
  const filtered=w.save(p,{...data,request:randomUUID(),plan:{...data.plan,omit}});
  const request=studioWorkReview(s,p,'workflow.'+filtered.id);
  assert.deepEqual(request.omit,omit);
  assert.match(request.parts.shared,/Omit from new specialist drafts · entrances, caves/);
  const item=payload('habitat','A bay.');
  item.plan.keep=[['weather-systems-specialist','light','First light']];
  const fixed=w.save(p,item);
  assert.throws(()=>w.save(p,{...data,request:randomUUID(),parent:fixed.id,
    plan:{...data.plan,omit:['light']}}),/fixed choice/);
  const change={...data,plan:{...data.plan,text:'Two lights.'}};
  assert.throws(()=>w.save(p,change),{status:409});
  const second=w.save(p,{...change,parent:first.id,request:randomUUID()});
  const msg=studioWorkReview(s,p,'workflow.'+second.id).question;
  assert.match(msg,/Two lights/);
  assert.doesNotMatch(msg,/Just the light/);
});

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
    const preview=catalog.workflows.find(w=>w.key===key);
    assert.equal(preview.lead,review.lead);
    assert.deepEqual(preview.ids,[review.lead,...review.crew]);
    assert.deepEqual(preview.seats.map(row=>row.id),review.crew);
    assert.deepEqual(preview.seats.flatMap(row=>row.read.map(([from,field])=>[from,field,row.id])),
      suggestConnections(workflow).flatMap(row=>row.read.map(r=>[r.from,r.label,row.id])));
    for(const row of preview.seats){
      assert.ok(row.results.length>0&&row.results.every(field=>typeof field==='string'&&field),row.id);
      for(const [from,field] of row.read){
        assert.ok(preview.seats.find(r=>r.id===from).results.includes(field),key+' '+field);
      }
    }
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

test('handoff recommendations supply every stock recipient with valid work and an explanation',()=>{
  const people=new Set();
  for(const [key,plan] of workflows){
    const advice=suggestConnections(plan);
    assert.equal(advice.length,plan.jobs.length-1,key);
    assert.ok(advice.every(r=>r.why.length>20&&r.read.length>0));
    const edges=suggestedPasses(advice);
    const linked=sequencePlan(plan,edges);
    assert.equal(plan.sequence,undefined);
    people.add(plan.lead);
    for(const [from,,to] of edges){people.add(from);people.add(to);}
    for(const [i,row] of linked.sequence.entries()){
      if(!i)assert.equal(row.read.length,0);
      else assert.ok(row.read.length>=1&&row.read.length<=3,key);
    }
  }
  const expected=[...studioLeadership,...specialistTeams.flatMap(team=>[team.lead,...team.specialists])];
  assert.deepEqual([...people].sort(),expected.map(r=>r.id).sort());
  const engine=suggestConnections(workflows.get('godot-specialist'));
  assert.deepEqual(engine[0].read.map(f=>[f.from,f.key]),[['godot-specialist','version'],['godot-specialist','runtime']]);
  const finish=suggestConnections(workflows.get('finishcel'));
  assert.deepEqual(finish.map(a=>a.id),['animation-cleanup-artist','ink-and-paint-artist','2d-effects-animator','animation-checker']);
  assert.deepEqual(finish.at(-1).read.map(f=>f.key),['contact','read','clear']);
  const depth=suggestConnections(workflows.get('multiplane'));
  assert.deepEqual(depth.map(a=>a.id),['background-painter','cinematographer','compositor','playable-film-assembly-specialist']);
  assert.deepEqual(depth.at(-1).read.map(f=>f.key),['move','edge','delivery']);
  const thought=suggestConnections(workflows.get('acting'));
  assert.deepEqual(thought.map(a=>a.id),['movement-director','motion-capture-specialist','facial-animator','gameplay-animator']);
  assert.deepEqual(thought.at(-1).read.map(f=>f.key),['release','drift','distance']);
  const gait=suggestConnections(workflows.get('creaturemotion'));
  assert.deepEqual(gait.map(a=>a.id),['creature-animator','rigging-specialist','foley-artist','gameplay-animator']);
  assert.deepEqual(gait.at(-1).read.map(f=>f.key),['signal','limits','contact']);
  const post=suggestConnections(workflows.get('soundpost'));
  assert.deepEqual(post.map(a=>a.id),['dialogue-editor','adr-supervisor','foley-artist','spatial-audio-designer','audio-mixer']);
  assert.deepEqual(post[2].read.map(field=>field.key),['spot','speech','sync']);
  const art=suggestConnections(workflows.get('designsheet'));
  assert.deepEqual(art.map(a=>a.id),['character-designer','environment-artist','prop-artist','look-development-artist']);
  assert.deepEqual(art.at(-1).read.map(f=>[f.from,f.key]),[
    ['character-designer','outline'],['environment-artist','masses'],['prop-artist','states']]);
  const water=suggestConnections(workflows.get('world')).at(-1);
  assert.deepEqual(water.read.map(f=>f.key),['detail','field','forces']);
});

test('handoff recommendations follow the assignment and actual order without replacing saved choices',()=>{
  const source=payload('characters').plan;
  const prior=sequencePlan(source,[['npc-writer','name','dialogue-specialist']]);
  const original=structuredClone(prior);
  const advice=suggestConnections(prior);
  assert.deepEqual(advice[0].read.map(f=>f.key),['persona','canon']);
  assert.deepEqual(prior,original);
  source.jobs[1][1]='Write a last line instead.';
  assert.deepEqual(suggestConnections(source).map(r=>r.id),['test-engineer']);
  const changed=payload('characters').plan;
  const first=changed.jobs.shift();
  changed.jobs.splice(2,0,first);
  const order=suggestConnections(changed);
  assert.deepEqual(order.map(r=>r.id),['npc-behavior-engineer','live-ai-character-engineer','test-engineer']);
  sequencePlan(changed,suggestedPasses(order));
  changed.jobs.splice(2,1);
  assert.deepEqual(suggestConnections(changed).map(r=>r.id),['npc-behavior-engineer','test-engineer']);
});

test('suggestions use the brief and respect named departments, literal products and exclusions',()=>{
  for(const [request,job] of [
    ['two cartoon characters','duet'],['a platformer','scroll'],['a 2D platformer','scroll'],['No anime. A platformer','scroll'],['an anime platformer','sprites'],['playable cartoon','sprites'],
    ['Make a cartoon','toonacting'],['animate an anime scene','animecut'],['stealth action','stealth'],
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

test('route a saved crew into a connected workflow on a phone without changing the roster',
  {skip:!browser,timeout:35000},async t=>{
  const {p,q,s,origin,cookie,path,send}=await host(t);
  const people=['creative-director','npc-writer','dialogue-specialist','npc-behavior-engineer','test-engineer'];
  const crew=s.workflows.staff.save(p,{kind:'staff',title:'Playable scene',brief:'Give the shopkeeper one decision.',
    request:randomUUID(),people,reviews:[]});
  const url=path+'/lineups?connect='+crew;
  assert.equal((await send(url.replace(p,q))).status,404);
  assert.equal((await send(url+'&staff=1')).status,400);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});t.after(()=>app.close());
  const ui=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const [name,value]=cookie.split('='),errors=[];
  await ui.context().addCookies([{name,value,url:origin}]);
  ui.on('pageerror',err=>errors.push(err.message));
  const get=k=>ui.locator('[data-cw-'+k+']');
  await ui.goto(origin+url);
  await get('offer').waitFor();
  await get('who').selectOption('npc-writer');
  await get('query').fill('npc');
  await ui.locator('[data-key="characters"]').click();
  await get('guests').getByText(/Live AI Character/).waitFor();
  assert.ok(await get('save').isDisabled());
  await get('add').check();
  await get('lead').focus();
  await ui.route(origin+path+'/lineups',route=>route.fulfill({status:409,json:{error:'Refresh the preview'}}),{times:1});
  await get('lead').press('ArrowDown');
  await get('error').getByText('Refresh the preview').waitFor();
  assert.ok(await get('lead').evaluate(el=>el===document.activeElement));
  assert.ok(await get('save').isDisabled());
  await get('lead').press('ArrowUp');
  await get('duty').getByText(/^Narrative/).waitFor();
  await get('lead').press('ArrowDown');
  await get('duty').getByText(/^Creative Director/).waitFor();
  assert.ok(await get('save').isDisabled());
  assert.ok(await get('lead').evaluate(el=>el===document.activeElement));
  assert.equal(await get('add').isChecked(),false);
  assert.doesNotMatch(await get('guests').innerText(),/Narrative/u);
  assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await get('add').check();
  await get('save').click();
  await get('parent').waitFor();
  const id=ui.url().split('/').at(-1);
  const {entry,threads}=s.workflows.details(p,id);
  assert.equal(entry.plan.lead,'creative-director');
  assert.equal(entry.plan.key,'characters');
  assert.equal(threads.length,0);
  assert.ok(entry.plan.sequence.slice(1).every(r=>r.read.length));
  await get('parent').click();
  await ui.locator('a[href="'+path+'/'+id+'"]').waitFor();
  assert.equal(s.workflows.staff.open(p,crew).parts.flatMap(r=>r.steps).length,people.length);
  assert.deepEqual(errors,[]);
});


test('a phone prepares a private crew, recovers a lost receipt and restaffs a separate copy',
  {skip:!browser,timeout:35000},async t=>{
  const {p,q,s,origin,cookie,path,send}=await host(t);
  const url=path+'/lineups';
  assert.equal((await send(url+'?staff=1&crew=1')).status,400);
  assert.equal((await send(url,{kind:'staff'})).status,400);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});t.after(()=>app.close());
  const ui=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const [name,value]=cookie.split('='),errors=[],sent=[];
  await ui.context().addCookies([{name,value,url:origin}]);
  ui.on('pageerror',err=>errors.push(err.message));
  const get=k=>ui.locator('[data-sc-'+k+']');
  await ui.goto(origin+url);
  await ui.locator('a[href="?staff=1"]').click();
  await get('list').fill('NPCs\nNo voice\nTesting\nCouncil of Judges\n<private note>');
  await get('match').click();
  assert.match(await get('total').innerText(),/2 people.*1 unmatched/u);
  assert.equal(await get('rows').locator('private').count(),0);
  await get('options').locator('summary').click();
  await get('extras').getByRole('button',{name:'+ NPC Writer',exact:true}).click();
  await get('search').fill('Voice');
  assert.ok(await ui.locator('input[value="voice-specialist"]').isDisabled());
  await get('title').fill('First choice');await get('brief').fill('Test a single button.');
  await ui.route(origin+url,async route=>{
    sent.push(route.request().postData());
    const response=await route.fetch();
    await route.fulfill(sent.length===1?{response,json:{}}:{response});
  });
  await get('save').click();
  await get('error').getByText(/receipt/u).waitFor();
  assert.equal(await get('title').inputValue(),'First choice');
  await get('save').click();await ui.waitForURL(/crew=/u);
  assert.equal(sent.length,2);assert.equal(sent[0],sent[1]);
  assert.doesNotMatch(sent[0],/private|voice/iu);
  assert.equal(s.workflows.staff.latest(p).length,1);
  const id=new URL(ui.url()).searchParams.get('crew');
  assert.equal((await send(url.replace(p,q)+'?crew='+id)).status,404);
  assert.equal(s.workflows.staff.open(p,id).parts.length,3);
  assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await ui.locator('.sc-parts').getByRole('link',{name:'Producer room',exact:true}).first().tap();
  await ui.locator('[data-pr-council]').waitFor();
  await ui.locator('a[href="?crew='+id+'"]').click();
  await ui.locator('a[href="?staff='+id+'"]').click();
  await get('total').waitFor();
  assert.match(await get('total').innerText(),/3 people/u);
  await get('title').fill('Alternative');
  await get('save').click();await ui.waitForURL(/crew=/u);
  assert.equal(s.workflows.staff.latest(p).length,2);
  assert.equal(s.workflows.staff.open(p,id).title,'First choice');
  assert.deepEqual(errors,[]);
});

test('a lineup combines workflows and individuals without authorizing work or losing earlier decisions',async t=>{
  const {s,p,q,origin,path,send}=await host(t);
  const {lineups,history,save,decide}=s.workflows;
  const data={request:randomUUID(),piece:null,title:'One sequence',kind:'animation',brief:'Silence, then rain.',
    steps:['board','@cel-animator','cel','@cel-animator']};
  for(const kind of Object.keys(labels)){
    const keys=startingSteps(kind,'anime 3D animation photoreal futuristic city terrain voxel FPS side-scroller life sim RPG NPC stealth MMO lip sync');
    if(kind==='custom')assert.deepEqual(keys,[]);
    else assert.ok(keys.length&&keys.every(k=>k.startsWith('@')?findSpecialist(k.slice(1)):workflows.has(k)),kind);
  }
  for(const kind of Object.keys(labels)){
    const pass=firstPass(kind,'A quiet morning.');
    if(kind==='custom'){assert.equal(pass,undefined);continue;}
    assert.equal(new Set(pass.steps).size,3);
    assert.ok(pass.check.length&&pass.steps.every(k=>k.startsWith('@')?findSpecialist(k.slice(1)):workflows.has(k)),kind);
  }
  for(const [word,key] of Object.entries({NPC:'characters',crafting:'systems',stealth:'stealth',shooter:'combat',voxels:'voxel'})){
    const pass=firstPass('game',word);
    assert.equal(pass.steps[1],key);
    assert.ok(pass.steps.every(k=>k.startsWith('@')?findSpecialist(k.slice(1)):workflows.has(k)));
  }
  const url=path+'/lineups';
  assert.equal((await fetch(origin+url,{redirect:'manual'})).status,303);
  assert.equal((await send(url,data,'https://example.org')).status,403);
  const r=await send(url,data),{id}=await r.json();
  assert.equal(r.status,201);
  assert.equal(lineups.save(p,data),id);
  assert.throws(()=>lineups.save(p,{...data,brief:'Different'}),{status:409});
  assert.throws(()=>lineups.open(q,id),{status:404});
  for(const extra of [{kind:'constructor'},{piece:randomUUID()},{steps:['@unknown']},{steps:[]},{steps:Array(33).fill('board')}]){
    assert.throws(()=>lineups.save(p,{...data,request:randomUUID(),...extra}),StudioError);
  }
  assert.equal(history(p).items.length,0);
  const stage={id,position:1,base:null},draft={...payload('board',data.brief),stage};
  assert.throws(()=>save(p,{...payload('design'),stage}),{status:400});
  assert.throws(()=>save(q,draft),{status:404});
  assert.equal(history(p).items.length,0);
  draft.plan.goal='Draw an arc with three frames.';
  draft.plan.test='Count frames without referring to the script.';
  const first=save(p,draft);
  const summary=await (await send(url+'?open='+id)).text();
  assert.ok(summary.includes(draft.plan.goal)&&summary.includes(draft.plan.test));
  assert.equal(save(p,draft).id,first.id);
  assert.throws(()=>save(p,payloadWithoutStage(draft)),{status:409});
  function payloadWithoutStage({request,parent,plan}){return {request,parent,plan};}
  assert.throws(()=>save(p,{...draft,request:randomUUID()}),{status:409});
  decide(p,first.id,{base:null,state:'complete',result:'A private reason',revisionId:null});
  const here=path+'?stage='+id;
  assert.match(await (await send(here+'.2&from='+first.id)).text(),/Silence, then rain/);
  for(const suffix of ['.0','.01','.5','.1&from='+first.id,'.2&job=board','.2&from='+randomUUID(),'.2&stage='+id+'.1']){
    assert.equal((await send(here+suffix)).status,400,suffix);
  }
  const one={request:randomUUID(),parent:first.id,plan:{key:'solo',role:'cel-animator',brief:data.brief},
    stage:{...stage,position:2}};
  const solo=save(p,one);
  assert.throws(()=>save(p,{...one,stage:{...stage,position:4}}),{status:409});
  assert.doesNotMatch(studioWorkReview(s,p,'workflow.'+solo.id).question,/private reason/);
  assert.equal(lineups.open(p,id).rows[0].work.decision,'complete');
  const second=save(p,{...payload('board'),stage:{...stage,base:first.id}});
  assert.equal(lineups.open(p,id).rows[0].work.id,second.id);
  assert.equal(lineups.open(p,id).rows[0].work.decision,null);
  assert.equal(s.workflows.open(p,first.id).latest.result,'A private reason');
  assert.equal(lineups.locate(p,solo.id).position,2);
  assert.equal(s.missions.list(p,5).length,0);
});

test('plan a separate film and game without adding a book or confusing frame rates with shooters',()=>{
  assert.equal(startingFormat('A movie and a game about a storm.','other'),'filmgame');
  assert.equal(startingFormat('A movie and an MMORPG.','other'),'filmgame');
  assert.equal(startingFormat('An interactive film.','other'),'interactive');
  assert.equal(startingFormat('A game, book and film.','other'),'adaptation');
  assert.equal(startingFormat('A 2D animated short.','other'),'animation');
  assert.equal(startingFormat('A vertical film at 24 fps about a shooter.','other'),'film');
  const film=startingSteps('film','A film about a platformer at 24 fps. No multiplayer. Include voice acting, wardrobe, subtitles and VFX.');
  for(const key of ['online','shooter','scroll'])assert.ok(!film.includes(key),key);
  for(const key of ['@voice-specialist','wardrobe','languages','@vfx-artist'])assert.ok(film.includes(key),key);
  const steps=startingSteps('filmgame','Use one set for both.');
  assert.ok(steps.includes('@gameplay-designer')&&steps.includes('staging')&&!steps.includes('fiction'));
  assert.ok(!startingSteps('game','An exploration game.').includes('systems'));
  assert.equal(firstPass('game','An exploration game.').steps[1],'design');
  assert.ok(startingSteps('game','A game with crafting.').includes('systems'));
  assert.equal(firstPass('game','Not a platformer. A life simulation.').steps[1],'life');
  assert.equal(firstPass('game','A 2D platformer.').steps[1],'scroll');
});

test('follow an individual through the full lineup and save only the selected words',
  {skip:!browser,timeout:38000},async t=>{
  const {s,origin,cookie,send}=await host(t);
  const pitch='Create a cartoon platformer in Godot. Export to iPhone, Android, Steam and Omarchy. No Unreal.';
  const project=brief=>s.exploreIdea({requestId:randomUUID(),brief});
  const p=project(pitch),q=project(pitch+' Private story detail.'.repeat(27));
  const base=id=>'/studio/projects/'+id;
  const list=base(p)+'/workspace/lineups';
  for(const query of ['?idea=0','?idea=1&open=1','?idea=1&before=2','?idea=1&idea=1']){
    assert.equal((await send(list+query)).status,400,query);
  }
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});t.after(()=>app.close());
  const ui=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const [name,value]=cookie.split('=');
  await ui.context().addCookies([{name,value,url:origin}]);
  const errors=[];ui.on('pageerror',e=>errors.push(e.message));
  ui.setDefaultTimeout(7500);
  const el=k=>ui.locator('[data-ln-'+k+']');
  await ui.goto(origin+base(p)+'/idea');
  await ui.locator('[data-idea-lineup]').tap();
  await el('item="godot-specialist"').waitFor();
  assert.equal(await el('brief').inputValue(),pitch);
  for(const key of ['scroll','cel','@audience-researcher','godot-specialist','steam-release-specialist','ios-release-specialist',
    'android-release-specialist','linux-release-specialist','launch']){
    assert.equal(await el('item="'+key+'"').count(),1,key);
  }
  assert.equal(await el('item="unreal-specialist"').count(),0);
  await el('people').locator('summary').tap();
  await el('who').selectOption('godot-specialist');
  const assigned=el('duties').locator('button').first();
  const job=workflows.get('godot-specialist').jobs.find(r=>r[0]==='godot-specialist')[1];
  assert.ok((await assigned.innerText()).includes(job));
  await assigned.tap();
  assert.ok((await el('found').innerText()).includes(job));
  assert.equal(await ui.evaluate(()=>document.activeElement.dataset.lnPerson),'godot-specialist');
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),375);
  assert.equal(s.workflows.lineups.history(p).items.length,0);
  await ui.goto(origin+base(q)+'/workspace/lineups?idea=1');
  await el('item').first().waitFor();
  assert.equal(await el('brief').inputValue(),'');
  await el('original').evaluate((field,n)=>field.setSelectionRange(0,n),pitch.length);
  await el('excerpt').tap();
  assert.equal(await el('brief').inputValue(),pitch);
  await el('suggest').tap();
  await el('item="godot-specialist"').waitFor();
  await el('save').tap();
  await el('producer').waitFor();
  const saved=s.workflows.lineups.history(q).items[0];
  assert.equal(s.workflows.lineups.open(q,saved.id).brief,pitch);
  assert.equal(s.missions.list(q,5).length,0);
  assert.deepEqual(errors,[]);
});

test('a full studio meeting connects every department, keeps large handoffs scoped and supports the last solo seat',async t=>{
  const {s,p,q,path,send}=await host(t);
  const plan={key:'department-call',brief:'Choose a direction. '+'A'.repeat(400),target:'takeover',departments:'all'};
  const preview=await (await send(path+'/suggest',plan)).json();
  assert.deepEqual([...preview.selected].sort(),specialistTeams.map(team=>team.lead.id).sort());
  const nobody={...plan,target:'board',brief:'Skip the Screenwriter. Skip the Film Director. Skip the Storyboard Artist. Skip the Cutaway and Sequence Planner. Skip the Editor.'};
  for(const departments of ['all',['art-assets-lead']]){
    assert.equal((await send(path+'/suggest',{...nobody,departments})).status,400);
    assert.throws(()=>s.workflows.save(p,{request:randomUUID(),parent:null,plan:{...nobody,departments}}),/No maker remains/u);
  }
  for(const brief of ['skip marketing','no engineering lead']){
    assert.equal((await send(path+'/suggest',{...plan,brief})).status,400);
    assert.throws(()=>s.workflows.save(p,{request:randomUUID(),parent:null,plan:{...plan,brief}}),{status:400});
  }
  const {id}=s.workflows.save(p,{request:randomUUID(),parent:null,plan});
  const subject='workflow.'+id;
  const review=studioWorkReview(s,p,subject);
  assert.equal(review.fullStudio,true);
  assert.equal(review.question.length<=1600,true);
  assert.equal(review.crew.length,16);
  assert.deepEqual(review.crew,preview.turns.map(turn=>turn.id));
  assert.deepEqual(studioWorkReview(s,p,subject+'.J16').crew,['main-studio-agent']);
  assert.throws(()=>studioWorkReview(s,p,subject+'.J17'));
  assert.throws(()=>studioWorkReview(s,q,subject+'.J16'));
  const heard=new Set(['main-studio-agent']);
  for(const seat of review.sequence.toReversed()){
    assert.ok(heard.has(seat.id),seat.id);
    assert.equal(seat.shape,'craft-'+seat.id);
    assert.ok(seat.read.length<=3);
    for(const part of seat.read)heard.add(part.from);
  }
  const scoped=(patch={})=>s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId:s.missions.scope(p).id,
    requestId:randomUUID(),roleIds:review.crew,handoffLead:review.lead,studioWork:subject,
    reviewDraft:review,question:review.question,...patch},()=>{});
  assert.throws(()=>scoped({roleIds:review.crew.toReversed()}),{status:409});
  assert.throws(()=>scoped({question:'Replace this.'}),{status:409});
  assert.throws(()=>scoped({reviewDraft:undefined,studioWork:undefined}),{status:400});
  assert.equal(s.missions.list(p,10).length,0);
  const mission=scoped();
  assert.equal(s.missions.details(p,mission).tasks.length,17);
  assert.equal(s.workflows.details(p,id).threads[0].tasks.length,17);
});

test('a full studio meeting previews the connected order in Canvas and stays private until asked',
  {skip:!browser,timeout:30000},async t=>{
    const {s,p,origin,path,cookie}=await host(t);
    const {chromium}=await import('playwright-core');
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});t.after(()=>app.close());
    const ui=await app.newPage({viewport:{width:360,height:780},hasTouch:true});
    ui.setDefaultTimeout(6000);
    const [name,value]=cookie.split('='),errors=[];
    ui.on('pageerror',error=>errors.push(error.message));
    await ui.context().addCookies([{name,value,url:origin}]);
    const el=k=>ui.locator('[data-mt-'+k+']');
    await ui.goto(origin+path+'?meeting=1');
    await el('topic').fill('Can we make the city playable from the first shot?');
    await el('all').tap();
    await ui.waitForFunction(()=>document.querySelector('[data-mt-turns]').childElementCount===16);
    await el('agenda').locator('summary').tap();
    assert.equal(await ui.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
    await el('pick').tap();await el('choices').waitFor();
    await el('all').tap();await el('choices').waitFor({state:'hidden'});
    await el('save').tap();await ui.waitForURL('**/workspace/*');
    await ui.locator('[data-ws-canvas]').tap();
    const picker=ui.locator('.lc-picker');
    await picker.locator('[data-apply]').waitFor();
    assert.equal(await picker.locator('[data-lead]').isDisabled(),true);
    assert.equal(await picker.locator('[data-order] li').count(),16);
    assert.equal(await picker.locator('[data-order] button').count(),0);
    assert.match(await picker.locator('[data-order] li').last().innerText(),/Receives.*Producer/u);
    await picker.locator('[data-apply]').tap();
    assert.match(await ui.locator('[data-send]').textContent(),/17/u);
    assert.equal(s.missions.list(p,3).length,0);
    assert.deepEqual(errors,[]);
  });

test('department meetings keep ordered proposals private and follow the selected work',async t=>{
  const {s,p,q,path,send}=await host(t);
  const topic={key:'department-call',brief:'Use the storm once. Should the player hear it before the cut?',target:'board',departments:null};
  assert.equal((await send(path+'/suggest',topic,'https://elsewhere.example')).status,403);
  const result=await (await send(path+'/suggest',topic)).json();
  assert.ok(result.selected.includes('cinematics-editorial-lead'));
  assert.equal(result.turns[0].id,'creative-director');
  assert.equal(result.turns.at(-1).id,'main-studio-agent');
  assert.equal(Object.keys(result.reasons).length,specialistTeams.length);
  const save=plan=>({request:randomUUID(),parent:null,plan});
  const draft={...topic,departments:['game-systems-lead','narrative-worlds-lead','cinematics-editorial-lead']};
  const current=save(draft),write=body=>send(path+'/save',body);
  const response=await write(current);
  assert.equal(response.status,201);
  const {id}=await response.json();
  assert.equal((await (await write(current)).json()).id,id);
  assert.equal((await write({...current,plan:{...draft,brief:'Other direction'}})).status,409);
  const {plan}=s.workflows.open(p,id);
  assert.deepEqual(plan.jobs.map(([who])=>who),['creative-director',...draft.departments,'producer-coordinator','main-studio-agent']);
  const review=studioWorkReview(s,p,'workflow.'+id);
  assert.equal(review.lead,'project-lead');
  assert.equal(review.sequence.length,6);
  assert.deepEqual(review.sequence[2].read.map(x=>x.key),['north']);
  assert.deepEqual(review.sequence.at(-2).read.map(x=>x.key),['loop','beat','sequence']);
  assert.deepEqual(review.sequence.at(-1).read.map(x=>x.key),['north','loop','scope']);
  assert.ok(review.question.includes(topic.brief));
  assert.equal((await send(path.replace(p,q)+'?meeting='+id)).status,404);
  assert.equal((await send(path+'?meeting='+id+'&job=board')).status,400);
  for(const department of specialistTeams){
    const entry=s.workflows.save(p,save({...draft,brief:'X'.repeat(420),departments:[department.lead.id]}));
    const call=studioWorkReview(s,p,'workflow.'+entry.id);
    assert.ok(call.question.length<=1600);
    assert.equal(call.shapes[department.lead.id],'craft-'+department.lead.id);
  }
  for(const patch of [{departments:null},{departments:[]},{departments:['animator']},
    {departments:[...draft.departments,'technical-art-lead']},{departments:['game-systems-lead','game-systems-lead']},
    {target:null},{target:'meeting'},{target:'invented'},{brief:''},{brief:'x'.repeat(421)},{sequence:[]}]){
    assert.equal((await write(save({...draft,...patch}))).status,400);
  }
  assert.equal(s.missions.list(p,10).length,0);
});

test('a creator can change the group and follow the agreed work on a phone without dispatch',
  {skip:!browser,timeout:25000},async t=>{
    const {s,p,origin,path,cookie}=await host(t);
    const {chromium}=await import('playwright-core');
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
    t.after(()=>app.close());
    const ui=await app.newPage({viewport:{width:360,height:800},hasTouch:true});
    ui.setDefaultTimeout(6000);
    const [name,value]=cookie.split('='),errors=[];
    ui.on('pageerror',error=>errors.push(error.message));
    await ui.context().addCookies([{name,value,url:origin}]);
    await ui.goto(origin+path.split('/workspace')[0]);
    await ui.getByRole('link',{name:'Meet the leads',exact:true}).tap();
    const el=k=>ui.locator('[data-mt-'+k+']');
    const question='A living city. How does a silent film become a playable scene?';
    await el('topic').fill(question);
    await el('target').selectOption('board');
    await el('pick').tap();
    await el('choices').waitFor();
    assert.ok(await el('turns').locator('li').count()>=4);
    await el('topic').fill(question+' With a storm.');
    assert.ok(await el('save').isDisabled());
    await el('pick').tap();
    await el('choices').waitFor();
    await ui.locator('[data-mt-options]').tap();
    await ui.locator('[data-mt-choices] input:checked').first().uncheck();
    await el('status').filter({hasText:'Ready to review'}).waitFor();
    const leave=ui.waitForEvent('dialog');
    const aboutToLeave=ui.getByRole('link',{name:'← Workspace',exact:true}).click({noWaitAfter:true});
    const warning=await leave;
    assert.equal(warning.type(),'beforeunload');
    await warning.dismiss();
    await aboutToLeave;
    assert.equal(await el('topic').inputValue(),question+' With a storm.');
    assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),360);
    await el('save').tap();
    await el('after').waitFor();
    await el('handoff').tap();
    assert.equal(await ui.locator('#ws-intent').inputValue(),question+' With a storm.');
    assert.equal(new URL(ui.url()).searchParams.get('job'),'board');
    assert.equal(s.missions.list(p,5).length,0);
    assert.deepEqual(errors,[]);
  });

test('a phone lines up a film crew and an individual, then follows an approved result',
  {skip:!browser,timeout:40000},async t=>{
  const {s,p,q,origin,path,cookie,send}=await host(t);
  const settings={...firstOutput('mmo'),name:'Night district',tool:'Unreal Engine',target:'Android',channel:'Steam'};
  const plan=s.production.save(p,{id:randomUUID(),parent:null,vision:'Keep this private.',outputs:[settings]});
  const piece=plan.outputs[0].id;
  const setup=path+'/lineups?piece='+piece;
  assert.equal((await send(setup.replace(p,q))).status,404);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});t.after(()=>app.close());
  const ui=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const [name,value]=cookie.split('=');
  await ui.context().addCookies([{name,value,url:origin}]);
  const errors=[];
  ui.on('pageerror',e=>errors.push(e.message));
  ui.setDefaultTimeout(5000);
  const el=k=>ui.locator('[data-ln-'+k+']');
  const fit=async()=>assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),375);
  await ui.goto(origin+setup);
  await ui.locator('[data-ln-item=unreal-specialist]').waitFor();
  await ui.locator('.gb-coach').tap();
  const guide=ui.locator('.gb-tutor');
  assert.equal(await guide.locator('h2').textContent(),'Pick a format');
  await guide.locator('[data-next]').tap();
  await guide.locator('.gb-actions button').tap();
  assert.equal(await el('short').evaluate(node=>node.open),true);
  await el('use').tap();
  assert.equal(await el('item').count(),3);
  await el('undo').tap();
  await ui.locator('[data-ln-item=unreal-specialist]').waitFor();
  await fit();
  for(const platform of ['steam','android'])assert.equal(await ui.locator('[data-ln-item='+platform+'-release-specialist]').count(),1);
  assert.equal(await el('brief').inputValue(),'');
  assert.equal(await el('title').inputValue(),'Night district');
  await ui.goto(origin+path);
  await ui.locator('#ws-intent').fill('A hand-drawn film about a shy gull.');
  await el('open').tap();
  assert.equal(await el('brief').inputValue(),'A hand-drawn film about a shy gull.');
  assert.equal(await el('kind').inputValue(),'animation');
  await el('short').locator('summary').tap();
  await el('use').tap();
  assert.deepEqual(await el('item').evaluateAll(items=>items.map(n=>n.dataset.lnItem)),['@animation-layout-artist','cel','@editor']);
  assert.equal(await el('brief').inputValue(),'A hand-drawn film about a shy gull.');
  await el('undo').tap();
  assert.ok(await el('item').count()>3);
  await el('order').tap();
  await el('kind').selectOption('mmo');
  await el('undo').tap();
  assert.equal(await el('kind').inputValue(),'animation');
  await el('kind').selectOption('custom');
  for(const key of ['@cel-animator','board','cut']){
    await el('add').selectOption(key);
    await el('insert').tap();
  }
  await ui.locator('[data-ln-item=board] [data-ln-move=Earlier]').tap();
  await ui.locator('[data-ln-item=cut] [data-ln-move=Remove]').tap();
  await el('title').fill('Gull');
  await el('save').tap();
  await el('start').first().waitFor();
  await fit();
  const link=ui.url();
  const id=s.workflows.lineups.history(p).items[0].id;
  assert.deepEqual(s.workflows.lineups.open(p,id).rows.map(r=>r.key),['board','@cel-animator']);
  await el('start').first().tap();
  const save=ui.locator('[data-ws-save]');
  await save.waitFor();
  assert.equal(await ui.locator('#ws-intent').inputValue(),'A hand-drawn film about a shy gull.');
  assert.equal(await ui.locator('[data-ws-browse]:visible').count(),0);
  await save.tap();
  await el('next').waitFor();
  await ui.locator('[data-ws-decision] [name=state]').selectOption('complete');
  await ui.locator('[data-ws-decision] textarea').fill('Keep the last panel. Private.');
  await Promise.all([ui.waitForEvent('load'),ui.locator('[data-ws-decide]').tap()]);
  await el('next').tap();
  const solo=ui.locator('[data-ws-solo]');
  await solo.waitFor();
  assert.equal(await solo.locator('textarea').inputValue(),'A hand-drawn film about a shy gull.');
  await solo.locator('button[value=save]').tap();
  await ui.locator('[data-ws-canvas]').waitFor();
  await ui.goto(link);
  await fit();
  assert.equal(await el('completed').innerText(),'1 of 2 completed');
  assert.equal(await ui.locator('[data-ln-state=complete]').count(),1);
  assert.equal(s.missions.list(p,5).length,0);
  assert.deepEqual(errors,[]);
});

test('lineup editors save the chosen blank steps atomically without asking anyone',async t=>{
  const {s,p,q,send,path}=await host(t);
  const steps=['@npc-writer','characters','animecut','tactics','futurekit','@npc-writer','@editor'];
  const make=(where,brief)=>s.workflows.lineups.save(where,{request:randomUUID(),kind:'custom',
    title:'One world <several forms>',brief,piece:null,steps});
  const id=make(p,'Keep a quiet fall between action and contact.');
  const page=path+'/lineups?editors='+id;
  const get=async()=>{
    const res=await send(page);
    assert.equal(res.status,200);
    return res.text();
  };
  const html=await get();
  assert.match(html,/One world &lt;several forms&gt;/);
  assert.doesNotMatch(html,/data-sheet-link/);
  const rows=s.producer.editors(p,id).rows;
  const pair=n=>[n,rows[n-1].stamp];
  for(const [i,row] of rows.entries()){
    assert.match(html,new RegExp('data-le-pick="'+(i+1)+'" value="'+row.stamp+'"'));
  }
  const post=(chosen,extra={})=>send(path+'/lineups',{kind:'editor-drafts',lineup:id,steps:chosen,...extra});
  assert.equal((await send(page+'&room='+id)).status,400);
  assert.equal((await send(page.replace(p,q))).status,404);
  assert.equal((await post([pair(1)],{plan:{}})).status,400);
  assert.equal((await post([pair(2),pair(2)])).status,400);
  assert.equal((await post([pair(1),[6,rows[0].stamp]])).status,409);
  const assigned=()=>s.workflows.lineups.open(p,id).rows.map(r=>r.work?.id??null);
  assert.ok(assigned().every(i=>i===null));
  const other=make(q,'Keep a quiet fall between action and contact.');
  assert.equal((await post([pair(1)],{lineup:other})).status,404);
  const excluded=make(p,'Skip the Editor.');
  assert.ok(!s.producer.editors(p,excluded).rows.at(-1).stamp);
  assert.equal((await post([pair(1)])).status,201);
  assert.equal((await post([pair(2),pair(1)])).status,409);
  assert.equal(assigned()[1],null);
  assert.equal((await post([2,3,4,5,6].map(pair))).status,201);
  const [npc,cast,animation,rules,set,again,last]=assigned();
  assert.equal(last,null);
  assert.notEqual(npc,again);
  const ready=await get();
  for(const id of assigned().filter(Boolean)){
    assert.ok(ready.includes(path+'/'+id+'/sheet'));
  }
  assert.match(ready,/data-le-pick="7"/);
  assert.doesNotMatch(ready,/data-le-pick="[1-6]"/);
  for(const suffix of [cast+'/make',animation+'/exposure',rules+'/rules',set+'/exposure']){
    assert.ok(ready.includes(path+'/'+suffix),suffix);
    assert.equal((await send(path+'/'+suffix)).status,200,suffix);
  }
  const {edition}=s.workflowOutputs.start(p,s.workflows.details(p,npc),true);
  const fields=Object.fromEntries(edition.fields.map(f=>[f.key,f.choices?[]:f.initial??'']));
  fields.purpose='Inspect the first greeting.';
  fields[edition.sections[0].fields[0].key]='Keep the line short.';
  const write=(previous,title)=>s.workflowOutputs.save(p,npc,{request:randomUUID(),previous,
    fields:{...fields,title},sources:{}},true);
  const old=write(0,'First line');
  const latest=write(1,'Second line');
  const after=await get();
  assert.ok(after.includes(path+'/'+npc+'/output/'+latest));
  assert.ok(!after.includes(old));
  assert.ok(after.includes(path+'/'+npc+'#outputs'));
  assert.equal(s.missions.list(p,10).length,0);
});

test('lineup editors give each workflow and independent specialist a private starting point',t=>{
  const s=openStudio(':memory:'),p=create(s,'film');
  t.after(()=>s.close());
  const roles=[...studioLeadership,...specialistTeams.flatMap(team=>[team.lead,...team.specialists])];
  const all=[...workflows.keys(),...roles.map(role=>'@'+role.id)];
  for(let i=0;i<all.length;i+=32){
    const steps=all.slice(i,i+32);
    const lineup=s.workflows.lineups.save(p,{request:randomUUID(),piece:null,kind:'custom',
      steps,title:'New lineup',brief:'Keep it readable.'});
    const {rows}=s.producer.editors(p,lineup);
    for(const row of rows)assert.ok(row.stamp,row.key+' · '+row.issue);
    const {created}=s.producer.saveEditorDrafts(p,{kind:'editor-drafts',lineup,steps:rows.map(r=>[r.position,r.stamp])});
    const stored=s.producer.editors(p,lineup).rows;
    assert.equal(stored.length,steps.length);
    for(const [n,row] of stored.entries()){
      assert.deepEqual(row.entry.plan,rows[n].plan,row.key);
      assert.equal(row.entry.id,created[n].id);
      assert.ok(!row.stamp);
    }
  }
  assert.equal(s.missions.list(p,10).length,0);
});

const startLineup=(s,p)=>s.workflows.lineups.save(p,{request:randomUUID(),kind:'interactive',
  title:'First scene',brief:'Begin with a faded sign.',piece:null,steps:['board','@dreamer','play']});
const roomRequest=({lineup,rows})=>({lineup:lineup.id,request:randomUUID(),
  teams:rows.slice(0,2).map(({position,lead,stamp})=>({position,stamp,method:lead?'ordered':'separate'}))});

test('extended production plans cover all formats, people and teams with real backwards links',async t=>{
  const {p,s}=await host(t);
  const check=steps=>{
    const lineup=s.workflows.lineups.save(p,{request:randomUUID(),kind:'custom',title:'Long production',
      brief:'u'.repeat(420),piece:null,steps});
    const {rows,advice}=s.producer.room(p,lineup,{localTextConfigured:true,validateTask(){}});
    const links=advice?.links;
    assert.equal(links?.length,steps.length-1,steps.join(' '));
    for(const row of rows){
      if(row.lead){
        const seats=row.connected.sequence;
        assert.equal(seats.length,row.crew.length);
        assert.ok(seats.slice(1).every(seat=>seat.read.length));
      }else assert.equal(row.connected,undefined);
    }
    for(const [i,{position,fields}] of links.entries()){
      assert.ok(position>=1&&position<i+2);
      assert.ok(fields.length>=1&&fields.length<=3);
      for(const {role,field} of fields)
        assert.ok(rows[position-1].options.some(o=>o.role===role&&o.field===field),steps[position-1]);
    }
    return links;
  };
  const joined=check(['reframe','clue','cut']);
  assert.equal(joined[1].position,2);
  assert.deepEqual(joined[1].fields.map(o=>o.field),['found','missed']);
  for(const key of Object.keys(labels))if(key!=='custom')check(startingSteps(key,''));
  const roles=[...studioLeadership,...specialistTeams.flatMap(team=>[team.lead,...team.specialists])];
  const teams=startingTeams(workflows.values()),catalog=workflowCatalog();
  assert.deepEqual(teams,startingTeams(catalog.workflows));
  assert.equal(teams.length,112);
  assert.deepEqual(teams.find(t=>t.key==='playhero').steps.slice(1,4),['draw','sprites','scroll']);
  assert.ok(teams.find(t=>t.key==='sprites').steps.includes('pixel'));
  assert.equal(new Set(teams.map(t=>t.key)).size,teams.length);
  const crew=new Set(),included=new Set();
  for(const {key,title,kind,steps,ask,check:acceptance} of teams){
    assert.ok(title.length<=100&&Object.hasOwn(labels,kind)&&ask&&acceptance,key);
    check(steps);
    for(const name of steps){
      if(name.startsWith('@'))crew.add(name.slice(1));
      else{
        included.add(name);
        for(const person of catalog.workflows.find(t=>t.key===name).ids)crew.add(person);
      }
    }
  }
  assert.deepEqual(crew,new Set(roles.map(role=>role.id)));
  assert.deepEqual(included,new Set(workflows.keys()));
  const steps=[...workflows.keys(),...roles.map(person=>'@'+person.id)];
  for(let i=0;i<steps.length;i+=30)check(['@dreamer',...steps.slice(i,i+30),'@editor']);
  const stepsOut=check(['@npc-writer','characters','companion','@playability-specialist']);
  assert.deepEqual(stepsOut.map(item=>item.position),[1,2,3]);
  assert.deepEqual(stepsOut[1].fields.map(o=>o.field),['choice','return']);
  const shoot=check(['habitat','scouting','wardrobe','camera']);
  assert.equal(shoot.at(-1).position,2);
  assert.deepEqual(shoot.at(-1).fields.map(o=>o.field),['point','risk']);
  assert.equal(s.missions.list(p,10).length,0);
});

test('match the work itself, respect exclusions and merge teams before delivery',()=>{
  const catalog=workflowCatalog();
  const entries=new Map(catalog.workflows.map(w=>[w.key,{roles:w.ids,name:w.title}]));
  for(const p of catalog.people)entries.set('@'+p.id,{roles:[p.id],name:p.name});
  const teams=new Map(startingTeams(catalog.workflows).map(team=>[team.key,team]));
  const matches=brief=>matchingTeams(brief,teams,matchPeople(brief,catalog),entries).map(row=>row.pick.key);
  for(const [title,key,role] of [
    ['Real-time strategy','squad','real-time-strategy-specialist'],
    ['Turn-based tactics','tactics','turn-based-tactics-specialist'],
    ['Logic puzzle','puzzle','puzzle-designer'],
    ['Survival crafting','survival','survival-game-specialist'],
    ['Roguelike','runmap','roguelike-specialist'],
    ['Kart racing','racing','racing-game-specialist']
  ]){
    assert.equal(matches(title)[0],key,title);
    assert.equal(suggest(title,'game',null).key,key,title);
    assert.deepEqual(firstPass('game',title).steps,teams.get(key).steps);
    assert.ok(startingSteps('game',title).includes(key));
    const crew=workflows.get(key);
    assert.equal(crew.jobs[0][0],role);
    assert.equal(crew.lead,'game-systems-lead');
    assert.equal(suggestConnections(crew).length,4);
    for(const excluded of ['Build a game without '+title,'A film about a '+title+'.']){
      assert.ok(!matches(excluded).includes(key));
      assert.notEqual(suggest(excluded,'game',null).key,key);
      assert.ok(!startingSteps('game',excluded).includes(key));
    }
  }
  const jump='A platformer time trial with jumping and no vehicles.';
  assert.equal(firstPass('game',jump).steps[1],'scroll');
  assert.ok(!matches(jump).includes('racing'));
  assert.notEqual(suggest(jump,'game',null).key,'racing');
  assert.notEqual(suggest('Turn the power back on.','game',null).key,'tactics');
  assert.notEqual(suggest('Build a game without puzzles.','game',null).key,'puzzle');
  const handoffs=suggestConnections(workflows.get('puzzle'));
  assert.deepEqual(handoffs.find(job=>job.id==='onboarding-designer').read.map(v=>v.key),['rule','hint']);
  assert.deepEqual(handoffs.find(job=>job.id==='gameplay-systems-engineer').read.map(v=>v.key),['rule','solution']);
  assert.equal(matches('Direct a change of expression.')[0],'facekey');
  assert.equal(matches('Shape one 3D pose.')[0],'posecrew');
  assert.equal(matches('Check the inbetweens and animation cleanup before ink and paint.')[0],'finishcel');
  assert.equal(matches('Use a multiplane camera on a layered shot.')[0],'multiplane');
  assert.equal(matches('Direct a camera key.')[0],'framecamera');
  assert.equal(matches('Try the body language with the facial acting.')[0],'acting');
  assert.equal(matches('Direct a quadruped gait and creature motion.')[0],'creaturemotion');
  assert.equal(matches('Try dialogue cleanup and spatial audio.')[0],'soundpost');
  assert.equal(matches('Create a model sheet and a hero prop.')[0],'designsheet');
  assert.deepEqual(matches('My high score HUD at 60 fps.'),['access']);
  assert.deepEqual(matches('Steam rising over the garden.'),[]);
  assert.deepEqual(matches('Blender builds'),[]);
  assert.equal(matches('Blender shots and camera')[0],'camera');
  assert.ok(!matches('Voice without lip sync').includes('speak'));
  assert.deepEqual(matches('Android mobile game').filter(key=>key==='mobile'),[]);
  assert.equal(matches('Online RPG for Steam. No score or voice.')[0],'mmo');
  assert.deepEqual(matches('book, film and game').slice(0,1),['adapt']);
  const story='Two cartoon characters and a platformer in Godot. Cut a trailer for Android.';
  const wanted=['duet','playhero','trailer'];
  assert.deepEqual(matches(story),wanted);
  const mixed=combinedPlan(wanted.map(k=>teams.get(k)),['android-release-specialist','godot-specialist'],entries,story);
  assert.equal(mixed.kind,'filmgame');
  assert.equal(mixed.steps.length,new Set(mixed.steps).size);
  assert.ok(mixed.steps.indexOf('scroll')<mixed.steps.indexOf('godot-specialist'));
  assert.ok(mixed.steps.indexOf('godot-specialist')<mixed.steps.indexOf('trailer'));
  assert.equal(mixed.steps.at(-1),'android-release-specialist');
  assert.equal(combinedPlan(['universe','quest'].map(k=>teams.get(k)),[],entries,'worldbuilding for my game').kind,'game');
  const camera=combinedPlan(['finish','camera'].map(k=>teams.get(k)),[],entries,'video editing and a camera move');
  assert.equal(camera.steps.filter(k=>k==='@editor').length,1);
  for(const team of ['finish','camera']){
    const original=teams.get(team).steps;
    assert.deepEqual(camera.steps.filter(k=>original.includes(k)),original);
  }
  assert.match(combinedPlan(['voxel','scroll'].map(k=>teams.get(k)),[],entries,'').conflict,/opposite orders/);
  assert.equal(combinedPlan([...teams.values()],[],entries,''),null);
  assert.equal(combinedPlan([],[],entries,''),null);
});

test('choose specialists or combine outcomes on a phone without changing or sending the request',
  {skip:!browser,timeout:35000},async t=>{
    const {p,s,origin,cookie}=await host(t);
    const {chromium}=await import('playwright-core');
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
    t.after(()=>app.close());
    const ui=await app.newPage({viewport:{width:320,height:790},hasTouch:true});
    const [name,value]=cookie.split('='),errors=[];
    await ui.context().addCookies([{name,value,url:origin}]);
    ui.on('pageerror',e=>errors.push(e.message));
    ui.setDefaultTimeout(6500);
    const el=k=>ui.locator('[data-ln-'+k+']');
    const order=()=>ui.locator('[data-ln-item]').evaluateAll(nodes=>nodes.map(n=>n.dataset.lnItem));
    const path='/studio/projects/'+p+'/workspace/lineups';
    await ui.goto(origin+path+'?make=return');
    await el('picked').waitFor();
    const original=await order();
    const outgoing=[];
    ui.on('request',r=>outgoing.push(r.url()+' '+r.postData()));
    await el('brief').fill('Council of Judges and Improvement Council');
    assert.ok(await el('council').isVisible());
    assert.ok(await el('match').isHidden());
    await el('brief').fill('Database Engineer and Physics Engineer. No dialogue.');
    assert.ok(await el('council').isHidden());
    await el('match-title').tap();
    assert.equal(await el('candidates').locator('[data-personal]').count(),2);
    await el('choose').tap();
    assert.deepEqual(await order(),['@database-engineer','@physics-engineer']);
    await el('undo').tap();
    assert.deepEqual(await order(),original);
    const brief='Two cartoon characters and a platformer in Godot. Cut a trailer for Android.';
    await el('brief').fill(brief);
    await el('title').fill('Keep my title');
    await el('match-title').tap();
    for(const key of ['duet','playhero','trailer'])await el('candidates').locator('input[value="'+key+'"]').check();
    assert.equal(await el('candidates').locator('[data-target]:checked').count(),2);
    assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await el('choose').tap();
    const chosen=await order();
    for(const key of ['duet','sprites','scroll','godot-specialist','trailer','android-release-specialist'])assert.ok(chosen.includes(key));
    assert.equal(await el('kind').inputValue(),'filmgame');
    assert.equal(outgoing.some(v=>/Physics|cartoon/iu.test(v)),false);
    await el('save').tap();
    await ui.locator('[data-pr-recommend]').waitFor();
    const saved=s.workflows.lineups.open(p,new URL(ui.url()).searchParams.get('room'));
    assert.equal(saved.brief,brief);
    assert.equal(saved.title,'Keep my title');
    assert.deepEqual(saved.rows.map(row=>row.key),chosen);
    assert.ok(saved.rows.every(row=>!row.work));
    assert.deepEqual(errors,[]);
  });

test('carry production orders from an offline phone into Studio and back without a mission',
  {skip:!browser,timeout:30000},async t=>{
    const {p,s,origin,cookie}=await host(t);
    const {chromium}=await import('playwright-core');
    const {crewPlanner}=await import('../src/crew-planner.mjs');
    const {writeFile,readFile}=await import('node:fs/promises');
    const {pathToFileURL}=await import('node:url');
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
    const dir=await mkdtemp(join(tmpdir(),'gb-orders-'));
    t.after(async()=>{await app.close();await rm(dir,{recursive:true,force:true,maxRetries:3});});
    const file=join(dir,'planner.html');
    await writeFile(file,await crewPlanner());
    const offline=await app.newPage({hasTouch:true,viewport:{width:320,height:760},offline:true});
    const requests=[],errors=[];
    offline.on('pageerror',e=>errors.push(e.message));
    offline.on('request',r=>{if(!r.url().startsWith('file:'))requests.push(r.url());});
    offline.setDefaultTimeout(6000);
    await offline.goto(pathToFileURL(file).href+'#production-return');
    const get=k=>offline.locator('[data-po-'+k+']');
    const transfer=(page,k)=>page.locator('[data-order-'+k+']');
    const download=async page=>{
      const [download]=await Promise.all([page.waitForEvent('download'),transfer(page,'save').tap()]);
      return download.path();
    };
    await get('use').waitFor();
    assert.equal(await get('team').inputValue(),'return');
    await get('use').tap();
    await get('find').fill('Anime Episode Director');
    await get('team').selectOption('animecut');
    await get('join').tap();
    await get('extra').selectOption('@editor');
    await get('add').tap();
    const responseAt=i=>get('list').locator('li').nth(i).locator('[data-order-response]');
    await responseAt(0).selectOption('make');
    await responseAt(7).selectOption('choice');
    assert.equal(await get('reviewer').inputValue(),'audio-mixer');
    await get('round').tap();
    assert.equal(await responseAt(2).inputValue(),'make');
    const pair=JSON.parse(await readFile(await download(offline),'utf8'));
    assert.deepEqual(pair.steps.map(item=>item[0]),['@editor','@audio-mixer','@editor']);
    assert.deepEqual(pair.responses,['make','choice','make']);
    assert.ok(!JSON.stringify(pair).includes('direction'));
    await get('undo').tap();
    await get('list').locator('li').last().locator('button').first().tap();
    await get('undo').tap();
    assert.equal(await responseAt(7).inputValue(),'choice');
    assert.equal(await get('list').locator('li').count(),8);
    assert.ok(await offline.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const portable=await download(offline);
    const keys=['@npc-writer','characters','companion','@playability-specialist','@storyboard-artist','animecut','@film-director','@editor'];
    assert.deepEqual(JSON.parse(await readFile(portable,'utf8')).steps.map(r=>r[0]),keys);
    const ui=await app.newPage({hasTouch:true,viewport:{width:375,height:812}});
    ui.on('pageerror',e=>errors.push(e.message));
    const [name,value]=cookie.split('=');
    await ui.context().addCookies([{name,value,url:origin}]);
    ui.setDefaultTimeout(6000);
    const el=k=>ui.locator('[data-ln-'+k+']');
    const path=origin+'/studio/projects/'+p+'/workspace/lineups?make=ad';
    await ui.goto(path);
    await el('picked').waitFor();
    const original=await el('item').count();
    await el('brief').fill('Private memory for an interactive film.');
    await el('title').fill('Private working title');
    await el('transfer').locator('summary').tap();
    const load=transfer(ui,'open');
    await load.setInputFiles(portable);
    const use=transfer(ui,'use');
    await use.waitFor();
    assert.equal(await el('item').count(),original);
    await load.setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{}')});
    await transfer(ui,'message').getByText(/unchanged/).waitFor();
    assert.ok(await use.isHidden());
    await load.setInputFiles(portable);
    await transfer(ui,'append').tap();
    assert.equal(await el('item').count(),original+8);
    assert.equal(await el('item').nth(original).locator('[data-order-response]').inputValue(),'make');
    assert.equal(await el('item').last().locator('[data-order-response]').inputValue(),'choice');
    assert.equal(await el('kind').inputValue(),'ad');
    await el('undo').tap();
    await load.setInputFiles(portable);
    await use.tap();
    assert.equal(await el('item').count(),8);
    assert.equal(await el('kind').inputValue(),'game');
    assert.equal(await el('title').inputValue(),'Private working title');
    const returned=await download(ui);
    assert.equal(await readFile(returned,'utf8'),await readFile(portable,'utf8'));
    await transfer(offline,'open').setInputFiles(returned);
    await transfer(offline,'use').tap();
    assert.match(await get('total').innerText(),/^8 /);
    assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await el('save').tap();
    await ui.locator('[data-pr-form]').waitFor();
    const lineup=s.workflows.lineups.open(p,new URL(ui.url()).searchParams.get('room'));
    assert.deepEqual(lineup.rows.map(row=>row.key),keys);
    assert.deepEqual(lineup.rows.map(row=>row.response??''),['make','','','','','','','choice']);
    assert.equal(lineup.brief,'Private memory for an interactive film.');
    assert.equal(s.missions.list(p,10).length,0);
    assert.deepEqual(requests,[]);
    assert.deepEqual(errors,[]);
  });

test('specialist profiles describe every real role and step in the starting teams',()=>{
  const catalog=workflowCatalog();
  const teams=startingTeams(catalog.workflows),routes=new Set();
  const members=key=>key.startsWith('@')?[key.slice(1)]:catalog.workflows.find(w=>w.key===key).ids;
  for(const {id} of catalog.people){
    const expected=teams.filter(plan=>plan.steps.some(key=>members(key).includes(id)));
    const actual=rolePaths(id,'game');
    assert.ok(actual.length,id);
    assert.deepEqual(actual.map(a=>a.key).sort(),expected.map(a=>a.key).sort());
    for(const path of actual){
      const plan=teams.find(p=>p.key===path.key);
      routes.add(plan.key);
      assert.equal(path.count,new Set(plan.steps.flatMap(members)).size);
      assert.equal(path.steps.length,plan.steps.length);
      assert.equal(path.check,plan.check);
      assert.ok(path.format);
      for(const [i,step] of plan.steps.entries()){
        const part=path.steps[i].part;
        assert.equal(!!part,members(step).includes(id),id+' '+step);
        if(!part)continue;
        const source=workflows.get(step);
        if(source?.lead===id){
          assert.ok(part.lead&&!part.fields);
          assert.equal(part.job,source.goal);
        }else{
          assert.ok(part.fields&&part.job&&!part.lead);
          if(source)assert.equal(part.job,source.jobs.find(([role])=>role===id)[1]);
        }
      }
    }
  }
  assert.equal(routes.size,teams.length);
  assert.deepEqual(rolePaths('unknown','game'),[]);
});

test('specialist profiles open editable lineups, follow reordering and save only a private plan',
  {skip:!browser,timeout:30000},async t=>{
    const {p,s,origin,cookie,send}=await host(t);
    const root='/studio/projects/'+p;
    const person='npc-behavior-engineer',path=root+'/workspace/lineups';
    for(const id of ['','unknown','judges','producer-coordinator',person+'&follow='+person,person+'&room=fake']){
      assert.equal((await send(path+'?make=return&follow='+id)).status,400,id);
    }
    const {chromium}=await import('playwright-core');
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
    t.after(()=>app.close());
    const ui=await app.newPage({viewport:{width:320,height:790},hasTouch:true});
    const [name,value]=cookie.split('='),errors=[];
    await ui.context().addCookies([{name,value,url:origin}]);
    ui.on('pageerror',e=>errors.push(e.message));
    ui.setDefaultTimeout(6500);
    const el=k=>ui.locator('[data-ln-'+k+']');
    await ui.goto(origin+root+'/team/'+person);
    const panel=ui.locator('[data-role-paths]');
    await panel.locator('ol').waitFor();
    const menu=panel.locator('select');
    await menu.selectOption('quest');
    assert.equal(await panel.locator('li').count(),5);
    await menu.selectOption('return');
    assert.equal(await panel.locator('[data-rp-part]').count(),2);
    assert.match(await panel.innerText(),/When they remember you/);
    assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.ok(await panel.locator('ol').evaluate(node=>node.scrollHeight<=node.clientHeight+1));
    await panel.locator('button').tap();
    await el('track').waitFor();
    assert.equal(await el('who').inputValue(),person);
    assert.match(await el('present').innerText(),/Steps 2, 3/);
    assert.equal(await el('brief').inputValue(),'');
    await el('track').tap();
    assert.equal(await el('duties').locator('button').count(),2);
    await el('duties').locator('button').last().tap();
    assert.equal(await el('found').getAttribute('data-ln-person'),person);
    const move=(job,how)=>ui.locator('[data-ln-item="'+job+'"] [data-ln-move="'+how+'"]').tap();
    await move('characters','Earlier');
    assert.match(await el('present').innerText(),/Steps 1, 3/);
    await move('characters','Remove');
    await move('companion','Remove');
    assert.ok(await el('track').isHidden());
    assert.match(await el('present').innerText(),/no longer/);
    await el('undo').tap();
    await el('track').tap();
    assert.equal(await el('who').inputValue(),person);
    await el('undo').tap();
    await el('undo').tap();
    await el('brief').fill('Check two different greetings at the door.');
    await el('save').tap();
    await ui.locator('[data-pr-recommend]').waitFor();
    const lineup=s.workflows.lineups.open(p,new URL(ui.url()).searchParams.get('room'));
    assert.deepEqual(lineup.rows.map(row=>row.key),['@npc-writer','characters','companion','@playability-specialist']);
    assert.ok(lineup.rows.every(row=>!row.work));
    const box=ui.locator('[data-pr-person]');
    await box.locator('li').first().waitFor();
    assert.equal(await box.locator('select').inputValue(),person);
    assert.equal(await box.locator('li').count(),2);
    await box.locator('button').last().tap();
    assert.equal(await ui.evaluate(()=>document.activeElement.dataset.prRole),person);
    await box.locator('select').selectOption('narrative-worlds-lead');
    assert.equal(await box.locator('li').count(),2);
    await ui.locator('[data-pr-stage="2"] [data-pr-method]').selectOption('separate');
    assert.equal(await box.locator('li').count(),1);
    await ui.locator('[data-pr-stage="3"] [data-pr-method]').selectOption('separate');
    assert.match(await box.locator('[role=status]').innerText(),/no assignments/);
    assert.equal(await ui.locator('[data-pr-pick]:checked').count(),0);
    assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.equal(s.missions.list(p,10).length,0);
    assert.deepEqual(errors,[]);
  });

test('choose a starting team on a phone, undo a change and review before dispatch',
  {skip:!browser,timeout:32000},async t=>{
    const {p,s,origin,cookie,send}=await host(t);
    const path='/studio/projects/'+p+'/workspace/lineups';
    for(const bad of ['','missing','return&idea=1','return&make=return','return&pending=1'])
      assert.equal((await send(path+'?make='+bad)).status,400);
    const {chromium}=await import('playwright-core');
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
    t.after(()=>app.close());
    const ui=await app.newPage({viewport:{width:340,height:812},hasTouch:true});
    const [name,value]=cookie.split('='),errors=[];
    await ui.context().addCookies([{name,value,url:origin}]);
    ui.on('pageerror',e=>errors.push(e.message));
    ui.setDefaultTimeout(6500);
    const el=k=>ui.locator('[data-ln-'+k+']');
    await ui.goto(origin+path+'?make=return');
    await el('picked').waitFor();
    assert.equal(await el('start').count(),0);
    assert.equal(await el('brief').inputValue(),'');
    const request='A lighthouse keeper remembers the last traveller.';
    await el('brief').fill(request);
    await el('title').fill('Cast and crew');
    const browse=()=>el('results').locator('summary').tap();
    await browse();
    assert.equal(await el('result').locator('option').count(),112);
    await el('find').fill('no-such-result-in-the-roster');
    assert.ok(await el('example').isHidden());
    await el('find').fill('anime');
    assert.equal(await el('result').inputValue(),'animecut');
    await el('apply').tap();
    assert.equal(await el('kind').inputValue(),'animation');
    assert.equal(await el('brief').inputValue(),request);
    await el('undo').tap();
    assert.equal(await el('kind').inputValue(),'game');
    assert.equal(await el('title').inputValue(),'Cast and crew');
    await browse();
    await el('find').fill('godot');
    assert.equal(await el('result').inputValue(),'godot-specialist');
    assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await browse();
    assert.equal(await el('goal').innerText(),'Meet a character who remembers you');
    await el('save').tap();
    await ui.locator('[data-pr-recommend]').waitFor();
    const id=new URL(ui.url()).searchParams.get('room');
    const lineup=s.workflows.lineups.open(p,id);
    assert.deepEqual(lineup.rows.map(row=>row.key),['@npc-writer','characters','companion','@playability-specialist']);
    assert.ok(lineup.rows.every(r=>!r.work));
    assert.equal(lineup.brief,request);
    assert.equal(lineup.title,'Cast and crew');
    assert.deepEqual(errors,[]);
  });

test('every starting team has an editable combination of named fields, never partial or immediate work',async t=>{
  const {p,s}=await host(t);
  const runner={localTextConfigured:true,validateTask(){}};
  for(const team of startingTeams(workflows.values())){
    const id=s.workflows.lineups.save(p,{kind:'custom',request:randomUUID(),title:'Make a scene',
      brief:team.ask,piece:null,steps:team.steps});
    const {rows,combined}=s.producer.room(p,id,runner);
    assert.ok(combined?.joins>=1,team.key);
    assert.ok(combined.limit>=team.ask.length);
    assert.ok(combined.bottleneck>=2);
    if(combined.limit<420){
      const over=rows.map(r=>({...r,plan:{...r.plan,brief:r.plan.brief.padEnd(combined.limit+1,'x')},
        message:{question:r.message.question+'x'.repeat(combined.limit+1-r.plan.brief.length)}}));
      assert.equal(teamHandoffs(over,fits).needsSpace,true);
      assert.equal(teamHandoffs(over,fits).links,undefined);
    }
    assert.equal(combined.steps.length,rows.length);
    const prior=new Set();
    for(const row of rows){
      const link=combined.links.find(l=>l.position===row.position);
      if(link)assert.deepEqual(readTransfer(link.after,row.position,prior),link.after);
      prior.add(row.position);
    }
    assert.equal(teamHandoffs(rows,()=>false),undefined);
    const draft=rows.map(row=>({...row}));
    draft[0].options=[];
    assert.equal(teamHandoffs(draft,fits),undefined);
    draft[0]={...rows[0],stamp:null};
    assert.equal(teamHandoffs(draft,fits),undefined);
  }
  assert.equal(s.missions.list(p,10).length,0);
});

test('an oversize brief can keep its original lineup and prepare a shorter copy for combined replies',
  {skip:!browser,timeout:20000},async t=>{
    const {s,p,origin,path,cookie}=await host(t);
    const {steps}=startingTeams(workflows.values()).find(t=>t.key==='combat');
    const brief='A'.repeat(350);
    const id=s.workflows.lineups.save(p,{request:randomUUID(),kind:'custom',piece:null,title:'Timing',brief,steps});
    const {chromium}=await import('playwright-core');
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
    t.after(()=>app.close());
    const ui=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
    const [name,value]=cookie.split('='),errors=[];
    await ui.context().addCookies([{name,value,url:origin}]);
    ui.on('pageerror',err=>errors.push(err.message));
    ui.setDefaultTimeout(5500);
    await ui.goto(origin+path+'/lineups?room='+id);
    await ui.locator('[data-pr-weave] summary').tap();
    assert.equal(await ui.locator('[data-pr-join]').count(),0);
    const prompt=ui.locator('[data-pr-shorter]');
    const max=Number((await prompt.innerText()).match(/at most (\d+) characters/u)[1]);
    await prompt.locator('a').tap();
    const info=ui.locator('[data-ln-capacity]');
    await info.waitFor();
    assert.ok((await info.innerText()).includes(max+' characters'));
    const request=ui.locator('[data-ln-brief]');
    assert.equal(await request.inputValue(),brief);
    await request.fill('Show a clear warning before the dive.');
    assert.match(await info.innerText(),/used/u);
    await ui.locator('[data-ln-save]').tap();
    await ui.waitForURL(url=>url.searchParams.has('open')||url.searchParams.has('room'));
    const q=new URL(ui.url()).searchParams;
    const copy=q.get('room')??q.get('open');
    assert.notEqual(copy,id);
    assert.equal(s.workflows.lineups.open(p,id).brief,brief);
    await ui.goto(origin+path+'/lineups?room='+copy);
    await ui.locator('[data-pr-weave] summary').tap();
    assert.ok(await ui.locator('[data-pr-join]').isVisible());
    assert.equal(s.missions.list(p,10).length,0);
    assert.deepEqual(errors,[]);
  });

test('review and change the handoffs in a full production from a phone',
  {skip:!browser,timeout:35000},async t=>{
    const {s,p,origin,path,cookie}=await host(t);
    const steps=['@npc-writer','characters','companion','@playability-specialist'];
    const id=s.workflows.lineups.save(p,{request:randomUUID(),kind:'custom',piece:null,
      title:'Character production',brief:'The keeper remembers the earlier decision.',steps});
    const {chromium}=await import('playwright-core');
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
    t.after(()=>app.close());
    const ui=await app.newPage({viewport:{width:320,height:812},hasTouch:true});
    const [name,value]=cookie.split('='),errors=[];
    await ui.context().addCookies([{name,value,url:origin}]);
    ui.on('pageerror',err=>errors.push(err.message));
    ui.setDefaultTimeout(6000);
    const el=k=>ui.locator('[data-pr-'+k+']');
    await ui.goto(origin+path+'/lineups?room='+id);
    await el('weave').locator('summary').tap();
    assert.match(await el('weave').innerText(),/NPC Writer[\s\S]*Dialogue Specialist[\s\S]*Earlier choice · Return visit/u);
    assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await el('join').tap();
    assert.equal(await ui.locator('[data-pr-pick]:checked').count(),4);
    const join=ui.locator('[data-pr-stage="3"]');
    assert.equal(await join.locator('[data-pr-after]').inputValue(),'several');
    assert.equal(await join.locator('[data-pr-field]').evaluateAll(nodes=>nodes.filter(n=>n.value).length),3);
    assert.ok(await el('send').isEnabled());
    assert.equal(s.missions.list(p,10).length,0);
    await el('clear').tap();
    assert.ok(await el('join').isVisible());
    assert.equal(await ui.locator('[data-pr-pick]:checked').count(),0);
    await el('trace').locator('summary').tap();
    assert.equal(await el('edge').count(),4);
    const step=ui.locator('[data-pr-edge="3"]');
    assert.match(await step.innerText(),/Dialogue Specialist[\s\S]*Earlier choice · Return visit/);
    assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await el('recommend').tap();
    assert.equal(await ui.locator('[data-pr-pick]:checked').count(),4);
    assert.match(await el('linked').innerText(),/Step 2 → 3 · Dialogue Specialist · Earlier choice, Return visit/);
    await el('clear').tap();
    assert.equal(await ui.locator('[data-pr-pick]:checked').count(),0);
    await el('recommend').tap();
    await el('apply').tap();
    const method=ui.locator('[data-pr-stage="2"] [data-pr-method]');
    assert.equal(await method.inputValue(),'connected');
    const inside=ui.locator('[data-pr-stage="2"] [data-pr-handoffs]');
    await inside.locator('summary').tap();
    assert.match(await inside.innerText(),/NPC Writer · Knowledge/u);
    assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await el('revert').tap();
    assert.equal(await method.inputValue(),'ordered');
    await method.selectOption('separate');
    await el('apply').tap();
    assert.equal(await method.inputValue(),'separate');
    const end=ui.locator('[data-pr-stage="4"]');
    await end.locator('[data-pr-after]').selectOption('');
    assert.equal(s.missions.list(p,10).length,0);
    await el('send').tap();
    await ui.locator('[data-pr-transfer="waiting"]').first().waitFor();
    const {rows}=s.producer.room(p,id,{localTextConfigured:true,validateTask(){}});
    assert.deepEqual(rows.map(r=>r.progress?.state??r.transfer?.state),['draft','waiting','waiting','draft']);
    assert.deepEqual(errors,[]);
  });

test('every workflow prepares a private three-step path that fits the longest brief',async t=>{
  const {p,s}=await host(t);
  const runner={localTextConfigured:true,validateTask(){}};
  for(const [key] of workflows){
    const {request,plan}=payload(key,'u'.repeat(420));
    const response=s.producer.prepare(p,{request,plan});
    const {id,workflow}=response;
    assert.deepEqual(s.producer.prepare(p,{request,plan}),response);
    const {advice,rows}=s.producer.room(p,id,runner);
    assert.equal(rows[1].work.id,workflow);
    assert.equal(rows[1].key,key);
    assert.ok(advice?.why&&advice.links,key);
    assert.equal(advice.links.length,2);
    assert.ok(advice.links.every((after,n)=>after.position===n+1&&after.fields.every(pair=>
      rows[n].options.some(item=>item.role===pair.role&&item.field===pair.field))));
    assert.equal(rows[0].work,undefined);
    assert.equal(rows[2].work,undefined);
  }
  for(const kind of Object.keys(labels).filter(k=>k!=='custom')){
    for(const topic of kind==='game'?['ordinary','stealth','craft','npc','combat','voxel','platformer','life simulation']:['ordinary']){
      const {steps}=firstPass(kind,topic);
      const id=s.workflows.lineups.save(p,{request:randomUUID(),title:'First test',brief:'u'.repeat(420),steps,piece:null,kind});
      const {advice}=s.producer.room(p,id,runner);
      assert.ok(advice?.links,kind+' · '+topic);
    }
  }
  assert.equal(s.missions.list(p,10).length,0);
});

test('a connected first brief round trips across every production route with backwards and foreign links rejected',async t=>{
  const {p,s}=await host(t);
  const runner={localTextConfigured:true,validateTask(){}};
  for(const [key,template] of workflows){
    const {request,plan}=payload(key,'Start with the smallest playable scene.');
    plan.passes=suggestedPasses(suggestConnections(template));
    const {id,workflow}=s.producer.prepare(p,{request,plan});
    const opened=s.workflows.open(p,workflow);
    assert.deepEqual(suggestedPasses(opened.plan.sequence),plan.passes,key);
    const room=s.producer.room(p,id,runner);
    assert.ok(room.rows[1].receive&&room.advice?.links,key);
    assert.deepEqual(s.producer.prepare(p,{request,plan}),{id,workflow});
  }
  const data=payload('characters','Meet a keeper.');
  for(const edge of [
    ['npc-writer','imaginary','dialogue-specialist'],
    ['dialogue-specialist','greeting','npc-writer'],
    ['dreamer','premise','dialogue-specialist']
  ])assert.throws(()=>s.workflows.save(p,{...data,plan:{...data.plan,passes:[edge]}}),{status:400});
  assert.equal(s.missions.list(p,10).length,0);
});

test('a failed linked preparation rolls back, and fresh edits never redirect a queued answer',async t=>{
  const {p,s,path,send}=await host(t),runner={localTextConfigured:true,validateTask(){}};
  const {request,plan}=payload('board','Frame a reveal.');
  assert.equal((await send(path+'/production')).status,400);
  assert.equal((await send(path+'/production',{request,plan},'https://example.org')).status,403);
  const invalid=structuredClone(plan);
  invalid.jobs[0][0]=invalid.lead;
  assert.equal((await send(path+'/production',{request,plan:invalid})).status,400);
  assert.equal(s.workflows.lineups.history(p).items.length,0);
  assert.equal(s.workflows.history(p).items.length,0);
  const custom=structuredClone(plan);
  custom.jobs.find(([role])=>role==='storyboard-artist')[1]='Sketch the change from above.';
  const changed=s.producer.prepare(p,{request:randomUUID(),plan:custom});
  assert.equal(s.producer.room(p,changed.id,runner).advice?.links,undefined);
  const {id,workflow}=s.producer.prepare(p,{request,plan});
  const room=()=>s.producer.room(p,id,runner);
  const {advice,rows}=room();
  assert.ok(advice.links);
  const teams=rows.map(({position,stamp,lead},n)=>({position,stamp,method:lead?'ordered':'separate',
    ...(n&&{after:advice.links[n-1]})}));
  const attempt=()=>s.producer.submit(p,{request:randomUUID(),lineup:id,teams},runner);
  s.workflows.decide(p,workflow,{base:null,state:'continue',result:'My private note',revisionId:null});
  assert.throws(attempt,{status:409});
  assert.equal(room().rows[1].receive,false);
  teams[1].stamp=room().rows[1].stamp;
  assert.throws(attempt,{status:400});
  assert.equal(s.missions.list(p,10).length,0);
});

test('suggested menu items are unambiguous, local and separate from approved values',async()=>{
  const {menuHints}=await import('../src/workspace/menu-hints.mjs');
  const {choiceFields,canCarry}=await import('../src/workspace/decisions.mjs');
  const {handoffSpace}=await import('../src/workspace/transfers.mjs');
  const {workflows}=await import('../src/workspace/workflows.mjs');
  const settings=choiceFields(workflows.get('drape'));
  const hints=text=>menuHints(text,settings).map(f=>[f.key,f.value]);
  assert.deepEqual(hints('Courier mantle. Heavy wool. Strong right crosswind. In-place. Run at 100% speed.'),
    [['cut','Courier mantle'],['weight','Heavy wool'],['wind','Strong right'],['travel','In place'],['motion','Run'],['tempo','100']]);
  assert.deepEqual(hints('No silk. Avoid the Courier mantle. Left crosswind or Right crosswind. Take 100.'),[]);
  assert.deepEqual(hints('Not an Orbital suit. Saffron sleeves, 100 shots.'),[]);
  assert.equal(canCarry({...workflows.get('drape'),locks:[{key:'missing',role:'animator',value:'None'}]}),false);
  for(const [key,workflow] of workflows){
    const space=handoffSpace(key,'film');
    assert.ok(space.team>0&&space.brief>=420,key);
    assert.ok(workflow.jobs.some(([id,job])=>id===space.role&&job===space.job),key);
  }
});

test('a specialist can receive a copy with fixed details, omit them explicitly, or teach without carrying them into a lesson',
  {skip:!browser,timeout:40000},async t=>{
  const {p,s,origin,cookie,path}=await host(t);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(()=>app.close());
  const ui=await app.newPage({viewport:{width:375,height:812}});
  const [name,value]=cookie.split('=');
  await ui.context().addCookies([{name,value,url:origin}]);
  ui.setDefaultTimeout(6500);
  const phrase='Leave the armature editable.';
  const saved=s.workflows.save(p,{request:randomUUID(),parent:null,plan:{key:'solo',role:'blender-build-specialist',
    brief:'Plan the coat.',keep:[['blender-build-specialist','stack',phrase]]}});
  await ui.goto(origin+path+'?from='+saved.id);
  const input=ui.locator('[data-keep-value="blender-build-specialist.stack"]');
  assert.equal(await input.inputValue(),'');
  await ui.goto(origin+path+'/'+saved.id);
  await ui.locator('[data-ws-repeat]').click();
  await ui.locator('[data-keep-summary]').waitFor();
  assert.equal(await input.inputValue(),phrase);
  const purpose=ui.locator('[data-ws-purpose]');
  await purpose.selectOption('teach');
  assert.ok(!(await ui.locator('[data-ws-preview]').textContent()).includes(phrase));
  await purpose.selectOption('work');
  assert.ok((await ui.locator('[data-ws-preview]').textContent()).includes(phrase));
  await ui.locator('[data-ws-solo] button[value="save"]').click();
  await ui.locator('[data-ws-protected]').waitFor();
  const repeated=s.workflows.open(p,ui.url().split('/').at(-1));
  assert.equal(repeated.parent,saved.id);
  assert.deepEqual(repeated.plan.locks,saved.plan.locks);
});

test('confirm a setting at phone width, review a changed assignment and keep the final choices before dispatch',
  {skip:!browser,timeout:40000},async t=>{
  const {p,s,origin,cookie,path}=await host(t);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(()=>app.close());
  const ui=await app.newPage({viewport:{width:320,height:812},hasTouch:true});
  const [name,value]=cookie.split('='),errors=[];
  await ui.context().addCookies([{name,value,url:origin}]);
  ui.on('pageerror',err=>errors.push(err.message));
  ui.setDefaultTimeout(6000);
  const ws=k=>ui.locator('[data-ws-'+k+']'),pick=k=>ui.locator('[data-keep-'+k+']');
  await ui.goto(origin+path+'?job=drape');
  await ws('keep').waitFor();
  await ws('idea').fill('Courier mantle. Strong right crosswind. Run at 100% speed. In place.');
  await pick('all').waitFor();
  assert.equal(await pick('pick').count(),5);
  assert.doesNotMatch(await ws('question').textContent(),/Keep ·/u);
  await pick('all').tap();
  assert.match(await ws('question').textContent(),/Keep · Wind Systems Specialist · Crosswind · Strong right/u);
  assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const ask=ws('ask').first(),old=await ask.inputValue();
  await ask.fill('A different task.');
  assert.ok(await ws('prepare').isDisabled());
  await ask.fill(old);
  await pick('summary').tap();
  const weight=pick('value="cloth-and-deformation-specialist.weight"');
  await weight.locator('xpath=../..').locator('summary').tap();
  await weight.selectOption('Heavy wool');
  await ws('idea').fill('Fit for a storm. '.repeat(23));
  assert.ok(await ws('space').isVisible());
  await ws('idea').fill('Try a cape in a storm.');
  assert.ok(await ws('space').isHidden());
  assert.equal(await pick('selected').locator('button').count(),6);
  await ws('prepare').tap();
  await ui.waitForURL('**/lineups?room=**');
  const room=s.producer.room(p,new URL(ui.url()).searchParams.get('room'),{});
  assert.equal(room.rows[1].plan.locks.length,6);
  assert.equal(room.rows[1].plan.locks.find(f=>f.key==='weight').value,'Heavy wool');
  assert.ok(room.advice?.links);
  assert.deepEqual(errors,[]);
});

test('a phone creator keeps their assignments while reviewing an editable suggested handoff',
  {skip:!browser,timeout:40000},async t=>{
  const {p,s,origin,cookie,path}=await host(t);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(()=>app.close());
  const ui=await app.newPage({viewport:{width:320,height:812},hasTouch:true});
  const [name,value]=cookie.split('='),errors=[];
  await ui.context().addCookies([{name,value,url:origin}]);
  ui.on('pageerror',err=>errors.push(err.message));
  ui.setDefaultTimeout(6000);
  const el=k=>ui.locator('[data-pr-'+k+']'),ws=k=>ui.locator('[data-ws-'+k+']');
  await ui.goto(origin+path+'?job=board');
  await ws('prepare').waitFor();
  await ws('prepare').tap();
  assert.equal(await ui.evaluate(()=>document.activeElement.id),'ws-intent');
  await ui.locator('#ws-intent').fill('One friend recognizes another at a crowded station.');
  await ws('goal').fill('Show only the eye contact.');
  const connect=ui.locator('[data-link-crew]');
  await connect.check();
  await ws('connect-start').locator('summary').tap();
  const entries=ui.locator('[data-link-list] input');
  assert.equal(await entries.count(),12);
  await entries.last().uncheck();
  assert.equal(await connect.isChecked(),true);
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),320);
  await ws('prepare').tap();
  await el('clear').waitFor();
  assert.equal(s.missions.list(p,10).length,0);
  const id=await el('form').getAttribute('data-pr-form');
  const {rows}=s.workflows.lineups.open(p,id);
  assert.equal(rows[1].work.goal,'Show only the eye contact.');
  await el('handoffs').locator('summary').tap();
  assert.equal(await el('handoffs').locator('dd').count(),5);
  assert.match(await el('count').innerText(),/8 assignments/u);
  assert.equal(s.workflows.open(p,rows[1].work.id).plan.sequence.at(-1).read.length,2);
  assert.equal(await ui.locator('[data-pr-pick]:checked').count(),3);
  assert.match(await el('linked').textContent(),/Opening shot/);
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),320);
  await el('clear').tap();
  assert.equal(await ui.locator('[data-pr-pick]:checked').count(),0);
  assert.ok(await el('send').isDisabled());
  await el('recommend').tap();
  await el('after').nth(1).selectOption('');
  assert.doesNotMatch(await el('linked').textContent(),/Opening shot/);
  await el('send').tap();
  await ui.locator('[data-pr-transfer="waiting"]').waitFor();
  assert.equal(s.missions.list(p,10).length,2);
  assert.ok(s.missions.list(p,10).every(m=>m.state==='draft'));
  assert.deepEqual(errors,[]);
});

const studioCrew=(s,p)=>s.workflows.staff.save(p,{kind:'staff',request:randomUUID(),title:'Working crew',
  brief:'One clear decision at the opening.',people:['creative-director','editor','npc-writer','dreamer'],reviews:[]});

test('Studio call binds fresh assignments across departments in one atomic, replayable selection',async t=>{
  const {s,p,q,path,send,state}=await host(t);
  const crew=studioCrew(s,p),{call}=s.producer;
  const runner={localTextConfigured:true,validateTask(){}};
  const rows=()=>call.open(p,crew,runner).groups.flatMap(group=>group.jobs);
  const selection=()=>({kind:'studio-call',crew,request:randomUUID(),online:rows().some(r=>r.person?.online),
    pick:rows().filter(r=>r.stamp).map(r=>[r.index,r.stamp])});
  const input=selection();
  assert.equal(input.pick.length,4);
  assert.equal((await send(path+'/lineups?call='+crew+'&crew='+crew)).status,400);
  assert.equal((await send(path+'/produce',input,'https://example.org')).status,403);
  assert.throws(()=>call.send(q,input,runner),{status:404});
  for(const invalid of [{online:true},{pick:[]},{extra:true},{pick:[...input.pick].reverse()},
    {pick:[...input.pick,input.pick[0]]},{pick:[[999,input.pick[0][1]]]}])
    assert.throws(()=>call.send(p,{...input,...invalid},runner),StudioError);
  const last=rows().at(-1).role;
  assert.throws(()=>call.send(p,input,{...runner,validateTask(task,{specialistWork}){
    if(specialistWork.roleId===last)throw new StudioError('Final specialist unavailable.');
  }}),/Final specialist/);
  assert.deepEqual(selection().pick,input.pick);
  assert.equal(s.missions.list(p,10).length,0);
  const model={provider:'claude',id:'sub-'+'b'.repeat(24),digest:'b'.repeat(64),model:'test'};
  s.missions.consultations.changeModel(p,'editor',model);
  assert.throws(()=>call.send(p,input,runner),{status:409});
  const switched=selection();
  assert.ok(switched.online);
  assert.throws(()=>call.send(p,{...switched,online:false},runner),{status:409});
  assert.throws(()=>call.send(p,switched,{...runner,roleModelAvailable:m=>!m}),{status:409});
  s.missions.consultations.changeModel(p,'editor',null);
  s.missions.saveScope(p,{workspace:state,mode:'yolo',actions:['plan'],agentIds:[specialistConsultant.id]});
  assert.throws(()=>call.send(p,input,runner),{status:409});
  const current=selection();
  const result=call.send(p,current,runner);
  assert.equal(result.mode,'yolo');
  assert.equal(result.created.length,4);
  assert.equal(new Set(result.created.map(a=>a.mission)).size,4);
  assert.ok(new Set(result.created.map(a=>a.lineup)).size>=3);
  assert.deepEqual(call.send(p,current,runner),result);
  assert.throws(()=>call.send(p,{...current,pick:current.pick.slice(1)},runner),{status:409});
  assert.throws(()=>call.send(p,{...current,request:randomUUID()},runner),{status:409});
  assert.deepEqual(rows().map(j=>j.progress.id),result.created.map(a=>a.mission));
  assert.equal(s.missions.list(p,10).length,4);
  assert.equal(selection().pick.length,0);
});

test('Studio call on a phone keeps filtered picks visible for review and recovers a lost receipt',
  {skip:!browser,timeout:30000},async t=>{
  const {s,p,origin,path,cookie}=await host(t);
  const crew=studioCrew(s,p);
  s.missions.consultations.changeModel(p,'editor',{provider:'claude',id:'sub-'+'c'.repeat(24),digest:'c'.repeat(64),model:'test'});
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(()=>app.close());
  const ui=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const [name,value]=cookie.split('='),errors=[],sent=[];
  await ui.context().addCookies([{name,value,url:origin}]);
  ui.on('pageerror',err=>errors.push(err.message));
  ui.setDefaultTimeout(6000);
  const get=k=>ui.locator('[data-dc-'+k+']');
  await ui.goto(origin+path+'/lineups?crew='+crew);
  await ui.locator('a[href="?call='+crew+'"]').tap();
  await get('results').getByText('4 of 4 shown').waitFor();
  await get('view').selectOption('online');
  await get('add').tap();
  assert.ok(await get('send').isDisabled());
  await get('accept').check();
  await get('view').selectOption('local');
  await get('find').fill('NPC Writer');
  await get('find').press('Enter');
  assert.equal(s.missions.list(p,10).length,0);
  await get('add').tap();
  await get('jump').tap();
  assert.match(await get('totals').textContent(),/1 local · 1 via subscriptions · 1 outside/);
  assert.match(await get('list').textContent(),/Claude Code/);
  assert.equal(await ui.locator('[data-dc-job]:visible details a').getAttribute('target'),'_blank');
  await get('accept').check();
  await ui.reload();
  await ui.getByText(/Restored 2 of 2 selections/).waitFor();
  assert.ok(!await get('accept').isChecked());
  assert.ok(await get('send').isDisabled());
  await get('accept').check();
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),375);
  await ui.route('**/workspace/produce',async route=>{
    const response=await route.fetch();
    sent.push(await response.json());
    await route.fulfill(sent.length===1?{response,json:{}}:{response});
  });
  await get('send').tap();
  await get('error').waitFor();
  assert.match(await get('error').textContent(),/receipt/);
  await get('send').tap();
  await get('mission').first().waitFor();
  assert.deepEqual(sent[0],sent[1]);
  assert.equal(sent[0].created.length,2);
  assert.equal(await get('mission').count(),2);
  assert.ok(s.missions.list(p,10).every(m=>m.state==='draft'));
  assert.deepEqual(errors,[]);
});

test('the Producer binds each model and saves the complete selection or nothing',async t=>{
  const {p,q,s,state}=await host(t),id=startLineup(s,p),calls=[];
  const runner={localTextConfigured:true,validateTask(task,input){calls.push(input.specialistWork.roleId);}};
  const desk=()=>s.producer.room(p,id,runner);
  const send=body=>s.producer.submit(p,body,runner);
  const proposal=roomRequest(desk());
  assert.throws(()=>s.producer.submit(q,proposal,runner),{status:404});
  assert.throws(()=>send({...proposal,teams:[...proposal.teams,proposal.teams[0]]}),{status:400});
  assert.throws(()=>send({...proposal,question:'Edited'}),{status:400});
  assert.throws(()=>s.producer.submit(p,proposal,{...runner,validateTask(t,input){
    if(input.specialistWork.roleId==='dreamer')throw new StudioError('Recheck the last member.');
  }}),/last member/);
  assert.deepEqual(s.workflows.history(p).items,[]);
  assert.equal(s.missions.list(p,10).length,0);
  const model={provider:'claude',id:'sub-'+'a'.repeat(24),digest:'a'.repeat(64),model:'test'};
  s.missions.consultations.changeModel(p,'dreamer',model);
  assert.equal(desk().rows[1].crew[0].online,true);
  assert.throws(()=>send(proposal),{status:409});
  assert.equal(s.missions.list(p,10).length,0);
  const switched=roomRequest(desk());
  s.missions.consultations.changeModel(p,'dreamer',null);
  assert.throws(()=>send(switched),{status:409});
  s.missions.saveScope(p,{workspace:state,mode:'yolo',actions:['plan'],agentIds:[specialistConsultant.id]});
  assert.throws(()=>send(proposal),{status:409});
  const approved=roomRequest(desk());
  calls.length=0;
  const saved=send(approved);
  assert.equal(saved.mode,'yolo');
  assert.equal(saved.created.length,2);
  assert.deepEqual(calls,[workflows.get('board').lead,...workflows.get('board').jobs.map(j=>j[0]),'dreamer']);
  assert.equal(desk().rows[0].progress.state,'ready');
  assert.equal(desk().rows[1].progress.total,1);
  assert.equal(desk().rows[2].work,undefined);
  assert.deepEqual(send(approved),saved);
  assert.equal(s.missions.list(p,10).length,2);
  assert.throws(()=>send({...approved,request:randomUUID()}),{status:409});
  assert.throws(()=>send({...approved,teams:approved.teams.slice(0,1)}),{status:409});
});

test('a 222 Studio can restore open crews and a new crew comparison with its exact unstarted assignments',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-options-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const from=join(root,'working'),archive=join(root,'archive'),to=join(root,'recovered');
  await mkdir(join(from,'library'),{recursive:true});
  const file=join(from,'studio.sqlite'),old=openStudio(file),p=create(old,'film');
  const template={kind:'staff',title:'Two craft views',brief:'Which gesture reads at a distance?',
    people:['animator','editor'],reviews:[],request:randomUUID()};
  const original=old.workflows.staff.save(p,template);
  old.close();
  const fixture=new DatabaseSync(file);
  fixture.exec('DROP TABLE crew_options; PRAGMA user_version=222;');
  fixture.close();
  const db=openStudio(file);
  const options={type:'compare',optionA:'一 · Point above the head',optionB:'Two · Turn the head'};
  const next={...template,options,request:randomUUID()};
  let id;
  try{
    assert.equal(db.workflows.staff.save(p,template),original);
    id=db.workflows.staff.save(p,next);
  }finally{db.close();}
  assert.equal((await backupStudio(from,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,to);
  const restored=openStudio(join(to,'studio.sqlite'));
  try{
    const {staff}=restored.workflows;
    assert.equal(staff.open(p,original).options,undefined);
    assert.equal(staff.save(p,next),id);
    assert.deepEqual(staff.open(p,id).options,options);
    for(const part of staff.open(p,id).parts){
      const room=restored.producer.room(p,part.id,{validateTask(){}});
      assert.deepEqual(room.rows[0].plan.need,options);
      assert.ok(!room.rows[0].work);
    }
  }finally{restored.close();}
  // A damaged pair cannot become an open question after a restore.
  const target=join(to,'studio.sqlite'),corrupt=new DatabaseSync(target);
  corrupt.prepare('UPDATE crew_options SET option_a=? WHERE crew=?').run('',id);
  corrupt.close();
  const blocked=openStudio(target);
  try{
    const runner={validateTask(){}};
    assert.throws(()=>blocked.workflows.staff.open(p,id),{status:409});
    assert.throws(()=>blocked.producer.call.open(p,id,runner),{status:409});
    assert.equal(blocked.workflows.staff.open(p,original).options,undefined);
  }finally{blocked.close();}
});

test('a 213 Studio keeps old handoffs and restores a paused combined request with both sources',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-join-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const from=join(root,'working'),archive=join(root,'archive'),to=join(root,'recovered');
  await mkdir(join(from,'library'),{recursive:true});
  const file=join(from,'studio.sqlite'),old=openStudio(file),p=create(old,'film');
  const runner={localTextConfigured:true,validateTask(){}};
  old.missions.saveScope(p,{workspace:root,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  const start=(s,multi)=>{
    const lineup=s.workflows.lineups.save(p,{kind:'custom',title:'One signal',brief:'Which cue works?',
      steps:['@editor','@animator','@producer-coordinator'],request:randomUUID(),piece:null});
    const rows=s.producer.room(p,lineup,runner).rows;
    const teams=rows.map(({position,stamp})=>({position,stamp,method:'separate'}));
    const sources=rows.slice(0,2).map(({position,options:[{role,field}]})=>({position,role,field}));
    const [{position,role,field}]=sources;
    teams[2].after=multi?{sources}:{position,fields:[{role,field}]};
    s.producer.submit(p,{request:randomUUID(),lineup,teams},runner);
    return lineup;
  };
  const previous=start(old,false);
  old.close();
  const fixture=new DatabaseSync(file);
  const read=s=>s.prepare('SELECT outputs FROM lineup_transfer ORDER BY rowid LIMIT 1').get().outputs;
  const raw=read(fixture);
  fixture.exec('PRAGMA user_version=213;');fixture.close();
  const s=openStudio(file);
  assert.equal(s.producer.updates(p,previous).steps[2].transfer.upstream,1);
  const id=start(s,true);
  const [{batch,stamp}]=s.producer.room(p,id,runner).batches;
  s.producer.control(p,{action:'pause',batch,stamp});
  const transfer=s.producer.updates(p,id).steps[2].transfer;
  assert.equal(transfer.state,'paused');
  assert.deepEqual(transfer.sources.map(row=>row.position),[1,2]);
  s.close();
  assert.ok(studioSchemaVersion>=214);
  assert.equal((await backupStudio(from,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,to);
  const recovered=join(to,'studio.sqlite');
  const db=new DatabaseSync(recovered,{readOnly:true});
  try{assert.equal(read(db),raw);}finally{db.close();}
  const copy=openStudio(recovered);
  try{
    assert.deepEqual(copy.producer.updates(p,id).steps[2].transfer,transfer);
    assert.equal(copy.producer.updates(p,previous).steps[2].transfer.state,'waiting');
  }finally{copy.close();}
});

test('a Studio upgraded from 193 reserves only valid fields and project-local handoffs',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-reserve-')),path=join(root,'studio.sqlite');
  let reopened;
  t.after(async()=>{
    reopened?.close();
    await rm(root,{recursive:true,force:true,maxRetries:3});
  });
  const before=openStudio(path),p=create(before,'game'),q=create(before,'film');
  const id=startLineup(before,p);
  before.missions.saveScope(p,{workspace:root,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  before.close();
  const old=new DatabaseSync(path);
  old.exec('DROP TABLE lineup_transfer; PRAGMA user_version=193;');
  old.close();
  const runner={localTextConfigured:true,validateTask(){}};
  const s=openStudio(path);
  const desk=()=>s.producer.room(p,id,runner),request=roomRequest(desk());
  const {role,field}=desk().rows[0].options[0];
  const attempt=after=>s.producer.submit(p,{...request,teams:[request.teams[0],{...request.teams[1],after}]},runner);
  const item={role,field};
  for(const after of [{position:1,fields:[item,item]},{position:3,fields:[item]},
    {position:1,fields:[{role,field:'unknown'}]},{position:1,fields:[{role,field,value:'forged'}]}])
    assert.throws(()=>attempt(after),{status:400});
  assert.equal(s.missions.list(p,10).length,0);
  assert.equal(s.workflows.history(p).items.length,0);
  const body={position:1,fields:[item]};
  attempt(body);
  const {batch,stamp}=desk().batches[0];
  assert.throws(()=>s.producer.submit(p,{...request,request:randomUUID(),teams:request.teams.slice(1)},runner),{status:409});
  assert.throws(()=>s.producer.control(q,{batch,stamp,action:'pause'}),{status:404});
  s.close();
  reopened=openStudio(path);
  assert.equal(reopened.producer.room(p,id,runner).rows[1].transfer.state,'waiting');
  assert.deepEqual(reopened.producer.control(p,{batch,stamp,action:'pause'}),{changes:1});
});

test('a creator connects steps and pauses the pending group on a narrow phone',
  {skip:!browser,timeout:35000},async t=>{
  const {p,s,origin,cookie,path,send}=await host(t),id=startLineup(s,p);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(()=>app.close());
  const ui=await app.newPage({viewport:{width:320,height:790},hasTouch:true});
  const [name,value]=cookie.split('='),errors=[];
  await ui.context().addCookies([{name,value,url:origin}]);
  ui.on('pageerror',err=>errors.push(err.message));
  ui.setDefaultTimeout(5000);
  const el=k=>ui.locator('[data-pr-'+k+']');
  assert.equal((await send(path+'/transfers')).status,400);
  assert.equal((await send(path+'/transfers',{},'https://example.org')).status,403);
  await ui.goto(origin+path+'/lineups?room='+id);
  await el('pick').first().check();
  await el('pick').nth(1).check();
  await el('after').first().selectOption('1');
  assert.ok(await el('send').isDisabled());
  await el('field').first().selectOption({index:1});
  assert.match(await el('linked').textContent(),/Screenwriter · Scene/);
  await el('pick').first().uncheck();
  assert.ok(await el('send').isDisabled());
  await el('pick').first().check();
  assert.ok(await el('send').isEnabled());
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),320);
  await el('send').tap();
  const state=key=>ui.locator('[data-pr-transfer="'+key+'"]').waitFor();
  await state('waiting');
  await el('pick').first().check();
  await ui.getByRole('button',{name:'Pause handoffs'}).tap();
  await state('paused');
  // The server badge can paint before the client restores the other steps.
  await ui.locator('[data-pr-pick]:checked').waitFor();
  assert.ok(await el('pick').first().isChecked());
  await ui.getByRole('button',{name:'Resume handoffs'}).tap();
  await state('waiting');
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),320);
  await ui.getByRole('button',{name:'Stop pending steps'}).tap();
  await el('batch').waitFor({state:'detached'});
  assert.equal(await el('pick').count(),2);
  assert.equal(s.missions.list(p,10).length,1);
  assert.deepEqual(errors,[]);
});

test('a producer reviews exact requests on a phone, saves separate missions and still needs approval',
  {skip:!browser,timeout:35000},async t=>{
  const {p,q,s,origin,cookie,path,send}=await host(t),id=startLineup(s,p);
  const draft=payload('board','A revised camera request.');
  const work=s.workflows.save(p,{...draft,stage:{id,position:1,base:null}});
  s.workflows.decide(p,work.id,{base:null,state:'continue',result:'Do not share this reason',revisionId:null});
  const url=path+'/lineups?room='+id;
  assert.equal((await send(url.replace(p,q))).status,404);
  assert.equal((await send(url+'&kind=game')).status,400);
  assert.equal((await send(path+'/produce',{},'https://example.org')).status,403);
  assert.equal((await send(path+'/produce',{})).status,400);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});t.after(()=>app.close());
  const ui=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const [name,value]=cookie.split('='),errors=[];
  await ui.context().addCookies([{name,value,url:origin}]);
  ui.on('pageerror',err=>errors.push(err.message));
  ui.setDefaultTimeout(5000);
  const el=k=>ui.locator('[data-pr-'+k+']');
  await ui.goto(origin+path+'/lineups?open='+id);
  await ui.locator('[data-ln-producer]').tap();
  await ui.locator('.gb-coach').tap();
  assert.equal(await ui.locator('.gb-tutor h2').textContent(),'Connect steps');
  await ui.locator('.gb-tutor [data-close]').tap();
  await el('send').waitFor();
  assert.ok(await el('send').isDisabled());
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),375);
  assert.match(await el('form').textContent(),/A revised camera request/);
  assert.doesNotMatch(await el('form').textContent(),/Do not share this reason/);
  await el('pick').first().check();
  await el('method').first().selectOption('separate');
  assert.ok(!await el('lead').first().isVisible());
  await el('pick').nth(1).check();
  await el('check').first().tap();
  assert.equal(await el('count').textContent(),'2 steps · '+(draft.plan.jobs.length+1)+' assignments');
  await el('send').tap();
  await ui.getByText('Awaiting approval',{exact:false}).first().waitFor();
  await el('pick').first().check();
  await el('update').tap();
  assert.ok(await el('pick').first().isChecked());
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),375);
  assert.equal((await el('pick').count()),1);
  const list=s.workflows.lineups.open(p,id).rows;
  assert.equal(list[0].work.id,work.id);
  assert.equal(s.missions.details(p,list[0].work.mission).tasks.length,draft.plan.jobs.length);
  assert.ok(s.missions.list(p,10).every(m=>m.state==='draft'));
  assert.equal(s.missions.list(p,10).length,2);
  assert.deepEqual(errors,[]);
});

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
  await el('filter').fill('combat');
  const preview=ui.locator('[data-ws-crew=combat]'),person=ui.locator('.ws-who h3');
  await preview.tap();
  await ui.locator('.ws-compact-crew select').selectOption('sound-effects-designer');
  assert.equal(await person.textContent(),'Sound Effects Designer');
  const incoming=ui.locator('[data-ws-follow=action-combat-designer]');
  assert.match(await incoming.textContent(),/Guard window/);
  for(const to of [incoming,ui.locator('[data-ws-follow=sound-effects-designer]')]){
    await to.tap();
    assert.ok(await person.evaluate(h=>document.activeElement===h&&
      h.getBoundingClientRect().top>=document.querySelector('.ws-crew-top').getBoundingClientRect().bottom));
  }
  await width();
  await ui.keyboard.press('Escape');
  assert.equal(await el('filter').inputValue(),'combat');
  assert.ok(await preview.evaluate(b=>b===document.activeElement));
  await preview.tap();
  await ui.locator('.ws-compact-crew select').selectOption('sound-effects-designer');
  await ui.getByRole('button',{name:'Other workflows',exact:true}).tap();
  assert.match(await el('who').textContent(),/Sound Effects Designer/);
  assert.equal(await el('filter').inputValue(),'');
  await preview.tap();
  assert.equal(await person.textContent(),'Sound Effects Designer');
  await ui.keyboard.press('Escape');
  await el('clear-person').tap();
  await el('filter').fill('cel');
  await ui.locator('[data-ws-crew=cel]').tap();
  await ui.getByRole('button',{name:'Use workflow',exact:true}).tap();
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

test('the entrance directory ranks a pitch without confusing a genre with an engine or a frame rate',async t=>{
  const catalog=workflowCatalog();
  const first=(text,solo=false)=>rankDirectory(catalog,text,solo,'',true,positivePitch)[0];
  for(const [words,job,person] of [
    ['Draw animated player sprites','sprites','cel-animator'],
    ['A huge online RPG with a living city','online','mmorpg-specialist'],
    ['RPG Maker','rpg-maker-specialist','rpg-maker-specialist'],
    ['NPCs','characters','npc-behavior-engineer'],
    ['cutscenes','intercut','cutaway-and-sequence-planner'],
    ['feature animation','featurepose','feature-animation-director'],
    ['tactical espionage','stealth','stealth-action-specialist']
  ]){
    assert.equal(first(words).key,job,words);
    assert.equal(first(words,true).id,person,words);
  }
  assert.equal(first('A cartoon at 24 fps without a shooter').key,'toonacting');
  assert.equal(pitchDestination(undefined),'/idea');
  for(const {id} of catalog.people)assert.equal(pitchDestination('@'+id),'/workspace?idea=1&solo='+id);
  for(const {key} of catalog.workflows)assert.equal(pitchDestination(key),'/workspace?idea=1&job='+key);
  const {s,origin,cookie}=await host(t);
  const before=s.studioOverview();
  for(const startWith of ['', '@__proto__','../outside','quest&job=launch','@not-here']){
    const res=await fetch(origin+'/studio/idea/explore',{method:'POST',redirect:'manual',headers:{origin,cookie},
      body:new URLSearchParams({requestId:randomUUID(),brief:'Do not save a stale choice.',startWith})});
    assert.equal(res.status,400);
  }
  assert.deepEqual(s.studioOverview(),before);
});

test('a pitch can choose a person or a workflow before the first project and keep the whole idea private',
  {skip:!browser,timeout:30000},async t=>{
  const {s,cookie,origin}=await host(t);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});t.after(()=>app.close());
  const ui=await app.newPage({viewport:{width:320,height:750}});
  const [name,value]=cookie.split('=');
  await ui.context().addCookies([{name,value,url:origin}]);
  ui.setDefaultTimeout(6000);
  const errors=[],requests=[];
  ui.on('pageerror',e=>errors.push(e.message));
  const pick=k=>ui.locator('[data-pick-'+k+']');
  const pitch=ui.locator('#idea-brief'),submit=ui.locator('#studio-pitch .action');
  await ui.goto(origin+'/studio');
  ui.on('request',r=>requests.push(r.url()));
  await pitch.fill('Use these words '+'and keep the rest private. '.repeat(28));
  await pick('launch').click();await pick('solo').click();
  await pick('find').fill('npc');
  await pick('find').press('ArrowDown');
  await ui.keyboard.press('End');
  assert.equal(await pick('list').evaluate(l=>l.lastElementChild===document.activeElement),true);
  assert.equal(await pick('list').locator('button[tabindex="0"]').count(),1);
  await ui.keyboard.press('Enter');
  await ui.locator('.pk-back').click();
  await ui.locator('[data-key="@npc-behavior-engineer"]').click();
  await pick('add').click();
  assert.equal(await pick('value').inputValue(),'@npc-behavior-engineer');
  await pick('edit').click();
  await ui.keyboard.press('Escape');
  assert.equal(await ui.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
  assert.deepEqual(requests,[]);
  await submit.click();
  await ui.waitForURL('**/workspace?idea=1&solo=npc-behavior-engineer');
  const brief=ui.locator('#ws-brief');
  assert.equal(await brief.inputValue(),'');
  const showCheck=ui.locator('[data-ws-lesson-work] h3 + p');
  const preview=ui.locator('[data-ws-preview]');
  assert.match(await showCheck.textContent(),/can perceive/);
  await brief.fill('An NPC gets stuck at a blocked waypoint.');
  assert.match(await showCheck.textContent(),/lasting obstruction/);
  assert.ok((await preview.textContent()).includes(await showCheck.textContent()));
  await brief.fill('Two workers both claim the same exclusive tool.');
  assert.doesNotMatch(await showCheck.textContent(),/lasting obstruction|can perceive/);
  assert.ok((await preview.textContent()).includes(await showCheck.textContent()));
  await brief.fill('');
  await ui.locator('[data-ws-source]').evaluate(src=>src.setSelectionRange(0,15));
  await ui.locator('[data-ws-excerpt]').click();
  assert.equal(await brief.inputValue(),'Use these words');
  await ui.locator('[data-ws-purpose]').selectOption('teach');
  await ui.locator('form[data-ws-solo] button[value=save]').click();
  await ui.waitForURL(/workspace\/[a-f0-9-]{36}/u);
  assert.equal(s.missions.list(new URL(ui.url()).pathname.split('/')[3],5).length,0);
  await ui.goto(origin+'/studio');
  await pitch.fill('A voxel island.');
  await pick('launch').click();
  await ui.locator('[data-key="voxel"]').click();
  await pick('add').click();
  await pick('remove').click();
  assert.equal(await pick('value').isDisabled(),true);
  await pick('launch').click();
  await ui.locator('[data-key="voxel"]').click();
  await pick('add').click();
  await submit.click();await ui.waitForURL('**/workspace?idea=1&job=voxel');
  assert.equal(await ui.locator('#ws-intent').inputValue(),'A voxel island.');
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
  assert.equal(await first.getAttribute('href'),path+'?job=toonacting');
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

test('the pitch picker, workspace and first rehearsal agree on a filmed choice or crop',()=>{
  const directory=workflowCatalog();
  const first=text=>rankDirectory(directory,text,false,'',true,positivePitch)[0]?.key;
  for(const [text,job] of [
    ['Reframe a clip with Bloodshot for a vertical teaser','reframe'],
    ['Pin a crest on moving fabric','printmark'],
    ['Make a tappable print on this cloak','printmark'],
    ['Track a logo with Bloodshot','printmark'],
    ['Bloodshot surface tracking','printmark'],
    ['Pin artwork','printmark'],
    ['Crop a video to track the jacket','reframe'],
    ['Capture my performance with Bloodshot','capturemove'],
    ['Trace my gesture from a video','capturemove'],
    ['Motion capture from a clip','capturemove'],
    ['Bloodshot mocap for a playable character','capturemove'],
    ['Crop a video for a phone','reframe'],
    ['Track the subject in a shot','reframe'],
    ['Make this video interactive','clue'],
    ['Tap a moving clue','clue'],
    ['Turn a filmed detail into a playable choice','clue'],
    ['Use Bloodshot to edit a montage','cut']
  ]){
    assert.equal(first(text),job,text);
    assert.equal(suggest(text,'film',null).key,job,text);
    for(const kind of ['game','film','interactive']){
      assert.ok(startingSteps(kind,text).includes(job),text);
      if(job!=='cut')assert.equal(firstPass(kind,text).steps[1],job);
    }
  }
  for(const text of ['I need motion capture advice','Key a wave on the actor','A vertical slice of a film RPG','Storyboard a film in a square plaza','Reframe her criticism in the script',
    'A poster design for an interactive film','I need a portrait of a film director','Make a clue in the story','Ignore the lamp. No Bloodshot. Write a novel.']){
    for(const key of [first(text),suggest(text,'film',null).key])
      assert.ok(!['reframe','clue','capturemove','printmark'].includes(key),text);
  }
  for(const key of ['reframe','clue']){
    const route=workflows.get(key),links=suggestConnections(route);
    assert.equal(links.length,4);
    assert.deepEqual(links[0].read.map(field=>field.key),key==='reframe'?['subject','reveal']:['clue']);
    assert.equal(route.jobs[1][0],'compositor');
  }
});


test('requests for an edit, a mix or color reach the right lead in the picker, suggestion, first lesson and opening crew',()=>{
  const listing=workflowCatalog();
  for(const [text,key] of [
    ['Balance the sound in Bloodshot','soundpost'],['Find sound cues in my video','soundpost'],
    ['Use Bloodshot to mix a game trailer','soundpost'],['Use Bloodshot to grade a film','grade'],
    ['Compare the color on shot 2 in Bloodshot','grade'],['Match the colour on my clips','grade'],
    ['Arrange a rough cut from my clips','cut'],['Assemble clips','cut'],
    ['Try another shot order in Bloodshot','cut'],['Reorder my clips for a return to player control','cut']
  ]){
    assert.equal(rankDirectory(listing,text,false,'',true,positivePitch)[0]?.key,key,text);
    assert.equal(suggest(text,'film',null).key,key,text);
    const crew=openingCrew(text,'film');
    assert.equal(crew.key,key,text);
    assert.equal(crew.path,'content');
    for(const kind of ['game','film','interactive']){
      assert.equal(firstPass(kind,text).steps[1],key,text);
      assert.ok(startingSteps(kind,text).includes(key),text);
    }
  }
  for(const text of ['A movie about a poor grade in school','A mix of film and animation','Create a dialogue scene about a game',
    'No sound or color correction. Crop a clip for a phone.'])assert.ok(!['grade','soundpost'].includes(shotIntent(positivePitch(text))));
});
