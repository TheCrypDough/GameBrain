import {createLibraryFiles} from '../src/library-files.mjs';
import {cueFor} from '../src/figure/stage-cues.mjs';
import {voiceFor} from '../src/figure/stage-voice.mjs';
import {waveBlob} from '../src/voice-wave.js';
import {defaultFigure} from '../src/figure/recipe.mjs';
import {poseTarget,poseBaseline,poseBrief,applyPose} from '../src/figure/pose-focus.mjs';
import {firstPlay} from '../src/figure/inside-rules.mjs';
import {payoffBrief,payoffPasses} from '../src/figure/payoff-roles.mjs';
import {payoffTeam,payoffCredits} from '../src/figure/payoff-crew.mjs';
import {linePin} from '../src/figure/inside-voice.mjs';
import {insideLinks,encounterLead,encounterPlan,encounterJobs} from '../src/figure/inside-roles.mjs';
import {cameraOrder,sceneCrew,castCredits,buildTeam} from '../src/figure/inside-crew.mjs';
import {coverage,shot} from '../src/figure/stage.mjs';
import {siteFor} from '../src/figure/stage-site.mjs';
import {landKind,originalLand} from '../src/landscape/plan.mjs';
import {limitReason,proposal} from '../src/figure/stage-options.mjs';
import {workDestination} from '../src/workspace/pulse.mjs';
import {sourceKey} from '../src/workspace/handoff.mjs';
import {checkTopics} from '../src/workspace/brief-check.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {once} from 'node:events';
import {createStudioServer} from '../src/studio-server.mjs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStudio} from '../src/studio-store.mjs';
import {DatabaseSync} from 'node:sqlite';
import {createLocalTextRunner} from '../src/local-text-runner.mjs';
import {createMissionWorker} from '../src/mission-worker.mjs';
import {createOllamaBackend} from '../src/ollama-runner.mjs';
import {createOpenBotTextBackend} from '../src/openbot-text-backend.mjs';
import {createProductionRunner} from '../src/production-runner.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {craftId,craftFields,specialty} from '../src/workspace/crafts/index.mjs';
import {expectedShape} from '../src/workspace/deliverable.mjs';
import {earlierWardrobe,wardrobeShapes} from '../src/figure/wardrobe.mjs';
import {findSpecialist,specialistConsultant,specialistTeams,studioLeadership} from '../src/specialist-roster.mjs';
import {roleSkill} from '../src/role-skills.mjs';
import {eventFields} from '../src/workspace/crafts/finish.mjs';
import {targetLine} from '../src/cels/target.mjs';
import {timingPlan} from '../src/cels/model.mjs';
import {credits} from '../src/workspace/output-store.mjs';
import {editionFor} from '../src/workspace/workbench.mjs';
import {revisionTargets} from '../src/workspace/redraft.mjs';
import {draftStamp} from '../src/workspace/critique-store.mjs';
import {councilSpecialist} from '../src/review-council.mjs';
import {lessonContext} from '../src/workspace/teaching.mjs';
import {trailerPasses,trailerCopy} from '../src/workspace/trailer-cards.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import {originalJobs} from '../src/systems/recipes.mjs';
import {explore} from '../src/systems/search.mjs';
import {produceContribution,fieldList,readContribution,workShape} from '../src/workspace/contribution.mjs';

const fingerprint='b'.repeat(64);
const respond=data=>({complete:true,message:{role:'assistant',content:JSON.stringify(data)}});
const fixture=(answer)=>({provider:'ollama',model:'test',installedDigest:async()=>fingerprint,complete:answer});
const textFor=id=>({
  name:'Rook',persona:'Keep the lost parcel hidden.',canon:'Knows the landing time but not the sender.',
  greeting:'Still waiting for that parcel?',fallback:'Ask at the counter.',return:'You kept your word.',
  draft:'Use a stamped ticket as a record.',reason:'The stamp is visible at a distance.',
  check:'Ask again after leaving the counter.',handoff:'Give the receiver a different reply for a broken promise.'
})[id]??'Proposal for '+id+'.';

async function localCrewHost(t,key,live,mode,prepare,database=':memory:'){
  const root=await mkdtemp(join(tmpdir(),'gb-workflow-'));
  const s=openStudio(database);
  const p=s.createProject({media:key==='board'?'film':'game',title:'Private title',creator:'Studio',description:'Hidden context'});
  const packets=[];
  const configured=live?createOllamaBackend({model:process.env.GAMEBRAIN_TEST_IDEA_OPENBOT}):fixture(async({messages,format})=>{
    const packet=JSON.parse(messages[1].content);
    packets.push(packet);
    if(packet.sources)return answers(format,packet);
    if(packet.assignment?.includes('Teach one technique')){
      assert.ok(messages[0].content.includes(roleSkill('lip-sync-timing-specialist').purpose));
      assert.ok(!messages[0].content.includes('undefined'));
    }
    const data=Object.fromEntries(format.required.map((id,i)=>[id,packet.directions?.[id]?.[0]??(packet.crew?
      ['Propose one motive for the clerk.','Write a response grounded in that motive.','Use the code word at the gate.','Remember which counter was visited first.','Keep the hand visible against the sky.','Check the hold before a change in pose.'][i]:format.properties[id]?.enum?.[0]??textFor(id))]));
    prepare?.(data);
    if(Object.hasOwn(data,'pose1')){
      Object.assign(data,{pose1:'Ready',hold1:2,pose2:'Reach',hold2:1,pose3:'Contact',hold3:3,pose4:'Lift'});
      assert.ok(!Object.hasOwn(format.properties,'hold4'));
    }
    if(packet.assignment?.includes('Proposed change ·')&&Object.hasOwn(data,'loop'))data.loop='Release once to land.';
    return respond(data);
  });
  const backend=live?createOpenBotTextBackend({backend:configured,scratchRoot:join(root,'agent'),
    executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE}):configured;
  const runner=createProductionRunner({openBot:{async listAgents(){return [];}},
    localText:createLocalTextRunner({jobs:s.ollamaJobs,backend})});
  const worker=createMissionWorker({missions:s.missions,runner,interval:0,advanceLineup:()=>s.producer.advance(runner)});
  t.after(async()=>{await worker.stop();await runner.stop();s.close();await rm(root,{recursive:true,force:true,maxRetries:3});});
  const scopeId=s.missions.saveScope(p,{workspace:root,mode,actions:['plan'],agentIds:[specialistConsultant.id,councilSpecialist.id]});
  return {s,p,packets,runner,worker,scopeId};
}

test('a quest team works on the saved map and leaves private details with its creator',{timeout:360000},async t=>{
  const {initial}=await import('../src/quest/track.mjs');
  const {planTeam}=await import('../src/levels/direction.mjs');
  const live=!!process.env.GAMEBRAIN_TEST_IDEA_OPENBOT;
  const level={...initial,title:'The secret map',keeper:'Hidden Vale',tower:'Never included',
    roads:['01','12','23','34','45','56'],first:'Return the lost letter',second:'Burn the letter'};
  const input={brief:'A postmaster holds a letter for a missing child. Make the return reveal one cost of each choice.',
    keep:['first','second','gateXP'],request:randomUUID()};
  const request={id:randomUUID(),previous:null,copied:null,workflow:null,sources:[],data:level};
  const {s,p,saved,draft,packets}=await exercise(t,{key:'quest',live,ordered:true,limit:5,makeSource(s,p){
    const take=s.levels.save(p,request);
    return planTeam(s,p,take.id,input);
  }});
  assert.ok(draft.question.includes(level.first)&&draft.question.includes(level.second));
  for(const item of [level.title,level.keeper,level.tower,level.offer,request.id])
    assert.ok(!JSON.stringify({draft,packets}).includes(item));
  const {crew,saved:original}=s.levels.view(p,null,saved.id);
  assert.equal(original.id,request.id);
  const people=crew.runs[0].people;
  assert.equal(people.length,5);
  const pieces=people.flatMap(person=>person.settings);
  const locked=pieces.find(item=>item.control==='first'),reply=pieces.find(item=>item.control==='aLine');
  assert.ok(locked.held);
  assert.equal(locked.value,level.first);
  if(process.env.GAMEBRAIN_TEST_CHROMIUM){
    const {page,errors}=await visit(t,s,p,saved.id,true);
    await page.locator('[data-level-return]').first().tap();
    await page.locator('[data-lv-compare]').tap();
    const gameCheck=page.locator('[data-q-prediction]').first();
    await gameCheck.waitFor();
    assert.match(await gameCheck.innerText(),/7 XP to leave/);
    await page.locator('[data-ac-preserve]').first().tap();
    assert.match(await gameCheck.innerText(),/Return the lost letter · 6 XP at home. Needs 1 more/);
    assert.match(await gameCheck.innerText(),/Burn the letter · 8 XP at home. Ready to leave/);
    await page.locator('[data-ac-allow]').first().tap();
    await page.locator('[data-ac-try="'+reply.token+'"]').tap();
    assert.equal(await page.locator('[data-q-field=aLine]').inputValue(),reply.value);
    await page.locator('[data-ac-undo]').tap();
    assert.equal(await page.locator('[data-q-field=aLine]').inputValue(),level.aLine);
    assert.deepEqual(errors,[]);
  }
  const next={...request,id:randomUUID(),previous:request.id,workflow:saved.id,
    sources:[locked.token,reply.token],data:{...level,aLine:reply.value}};
  const kept=s.levels.save(p,next);
  assert.deepEqual(kept.credits.map(c=>c.token),next.sources);
  assert.equal(kept.credits[1].name,'NPC Writer');
  assert.equal(kept.data.aLine,reply.value);
  assert.deepEqual(kept.data.roads,level.roads);
  assert.deepEqual(s.levels.open(p,request.id).data,level);
});

test('a saved workflow keeps repeated specialists and renumbers several sources without the old brief',async t=>{
  const {s,p,runner}=await localCrewHost(t,'board',false,'yolo');
  const q=s.createProject({media:'film',title:'Someone else',creator:'Studio',description:'Private'});
  const book=s.producer.patterns;
  const lineup=s.workflows.lineups.save(p,{request:randomUUID(),kind:'custom',piece:null,
    title:'Private lineup',brief:'The yellow urn is a private detail.',
    steps:['@storyboard-artist','@editor','@storyboard-artist','@screenwriter','@film-director']});
  const {rows}=s.producer.room(p,lineup,runner);
  const team=n=>({position:n,stamp:rows[n-1].stamp,method:'separate'});
  const field=n=>{
    const {role,field}=rows[n-1].options[0];
    return {position:n,role,field};
  };
  const after={sources:[field(1),field(3)]};
  const data={kind:'pattern-save',lineup,request:randomUUID(),name:'Panel comparison',teams:[
    team(1),team(3),{...team(5),after}]};
  const save=(teams,pid=p)=>book.keep(pid,{...data,teams},runner);
  assert.throws(()=>save(data.teams,q));
  assert.throws(()=>save([{...team(1),stamp:team(3).stamp}]));
  assert.throws(()=>save([team(1),team(1)]));
  assert.throws(()=>save([team(1),{...team(5),after}]));
  assert.throws(()=>save([team(1),team(3),{...team(5),after:{sources:[field(1),{...field(3),field:'missing'}]}}]));
  assert.throws(()=>save([{...team(1),method:'ordered'}]));
  const {id}=save(data.teams);
  assert.equal(save(data.teams).id,id);
  assert.throws(()=>save([team(1)]),/already used/);
  assert.throws(()=>book.view(q,id));
  const {items}=book.view(p,null);
  assert.equal(items.length,1);
  assert.equal(items[0].count,3);
  const {saved}=book.view(p,id);
  assert.doesNotMatch(JSON.stringify(saved),/yellow urn|Private lineup/);
  assert.deepEqual(saved.steps.map(r=>r.key),['@storyboard-artist','@storyboard-artist','@film-director']);
  assert.deepEqual(saved.steps[2].after.sources.map(r=>r.position),[1,2]);
  const next={kind:'pattern-start',pattern:id,request:randomUUID(),title:'New lineup',brief:'A bell under the sea.'};
  assert.throws(()=>book.start(q,next,runner));
  const before=s.workflows.lineups.history(p).items;
  assert.throws(()=>book.start(p,{...next,brief:'Cover the bridge without the Film Director.'},runner),/excludes someone in step 3/);
  assert.deepEqual(s.workflows.lineups.history(p).items,before);
  const run=book.start(p,next,runner);
  assert.deepEqual(book.start(p,next,runner),run);
  assert.throws(()=>book.start(p,{...next,brief:'Different brief'},runner));
  const desk=s.producer.room(p,run.id,runner);
  assert.equal(desk.pattern.seats.length,3);
  assert.equal(desk.lineup.brief,next.brief);
  assert.deepEqual(book.view(p,id).latest.map(entry=>entry.id),[run.id]);
  assert.equal(s.missions.list(p,10).length,0);
  const teams=desk.pattern.seats.map(({position,method,after})=>({position,method,stamp:desk.rows[position-1].stamp,...(after&&{after})}));
  s.producer.submit(p,{lineup:run.id,request:randomUUID(),teams},runner);
  assert.equal(s.missions.list(p,10).length,2);
  assert.ok(!s.producer.room(p,run.id,runner).pattern.seats);
  assert.deepEqual(book.start(p,next,runner),run);
  assert.equal(s.missions.list(p,10).length,2);
});

test('a film team reuses its field selection with an empty new brief and no mission',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {s,p,runner}=await localCrewHost(t,'board',false,'yolo');
  const lineup=s.workflows.lineups.save(p,{kind:'custom',request:randomUUID(),piece:null,title:'Private first film',
    steps:['@screenwriter','board','camera','@blender-camera-and-shots-specialist','@editor'],
    brief:'A moth lands on a hidden key.'});
  const {page,errors}=await visit(t,s,p,'lineups?room='+lineup,true,undefined,runner);
  await page.setViewportSize({width:375,height:812});
  const field=key=>page.locator('[data-wp-'+key+']');
  const item=key=>page.locator('[data-pr-'+key+']');
  const fit=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await item('weave').locator('summary').click();
  await item('join').click();
  if(await item('apply').isVisible())await item('apply').click();
  const steps=await item('count').textContent(),links=await item('linked').textContent();
  const methods=()=>item('method').evaluateAll(items=>items.map(el=>el.value));
  const original=await methods();
  assert.ok(links.length>30);
  await field('panel').locator('summary').click();
  await field('name').fill('Screen to edit');
  await field('name').press('Enter');
  await field('saved').locator('a').waitFor();
  assert.equal(s.missions.list(p,10).length,0);
  await fit();
  await page.goto(new URL('?patterns=1',page.url()).href);
  await page.getByText('Screen to edit',{exact:true}).click();
  await fit();
  assert.equal(await field('brief').inputValue(),'');
  assert.doesNotMatch(await page.locator('.wp-view').innerText(),/hidden key/);
  await page.locator('[href="#new-workflow-run"]').click();
  await field('title').fill('Bell shot');
  await field('brief').fill('A bell sounds as the sun rises.');
  await field('create').click();
  await field('use').waitFor();
  assert.ok(await item('send').isDisabled());
  await field('use').click();
  await fit();
  assert.equal(await item('count').textContent(),steps);
  assert.equal(await item('linked').textContent(),links);
  assert.deepEqual(await methods(),original);
  await field('clear').click();
  assert.equal(await item('pick').evaluateAll(items=>items.some(item=>item.checked)),false);
  await field('use').click();
  assert.equal(await item('linked').textContent(),links);
  assert.equal(s.missions.list(p,10).length,0);
  assert.deepEqual(errors,[]);
});

test('one specialist can send only their writing into a separate decision and repeat it as a saved workflow',async t=>{
  const {s,p,runner,worker,packets}=await localCrewHost(t,'board',false,'yolo',data=>{
    if('material' in data)Object.assign(data,{material:'The key only turns at dusk.',placement:'Private placement.'});
  });
  const book=s.workflows.lineups,role='npc-writer',brief='A warden refuses entry.';
  const input={request:randomUUID(),kind:'custom',title:'Guard',piece:null,brief,
    steps:['@'+role,'@'+role],responses:['make','choice'],directions:['Write one line.','Take it or leave it?']};
  for(const responses of [[],['make'],['',''],['compare','choice'],['make',{}],null])
    assert.throws(()=>book.save(p,{...input,responses}));
  assert.throws(()=>book.save(p,{...input,steps:['board','@'+role]}));
  const id=book.save(p,input);
  assert.equal(id,book.save(p,input));
  assert.throws(()=>book.save(p,{...input,responses:['choice','make']}),/already belongs/);
  const stage={id,position:1,base:null};
  for(const need of [undefined,{type:'choice'}]){
    const plan={key:'solo',role,brief,...(need&&{need})};
    assert.throws(()=>s.workflows.save(p,{request:randomUUID(),parent:null,stage,plan}),/selected response/);
  }
  const rows=s.producer.room(p,id,runner).rows;
  for(const list of [rows,s.producer.editors(p,id).rows])
    assert.deepEqual(list.map(r=>r.plan.need.type),input.responses);
  const teams=rows.map(({position,stamp})=>({position,stamp,method:'separate'}));
  assert.ok(rows[0].options.some(o=>o.field==='material'));
  teams[1].after={position:1,fields:[{role,field:'material'}]};
  const pattern=s.producer.patterns.keep(p,{request:randomUUID(),kind:'pattern-save',lineup:id,name:'Write then decide',teams},runner);
  const copy=s.producer.patterns.start(p,{request:randomUUID(),kind:'pattern-start',pattern:pattern.id,
    title:'Bridge',brief:'A scout waits at the bridge.'},runner);
  assert.deepEqual(book.open(p,copy.id).rows.map(r=>r.response),input.responses);
  assert.ok(book.open(p,copy.id).rows.every(r=>!r.direction));
  s.producer.submit(p,{lineup:id,request:randomUUID(),teams},runner);
  for(let i=0;i<8;i++){
    if(!await worker.tick()&&!s.producer.advance(runner))break;
    await runner.stop();
  }
  assert.equal(packets.length,2);
  assert.match(JSON.stringify(packets[1]),/The key only turns at dusk/);
  assert.doesNotMatch(JSON.stringify(packets[1]),/Private placement|Write one line/);
  const result=book.open(p,id).rows.map(row=>s.workflows.open(p,row.work.id).plan);
  assert.deepEqual(result.map(r=>r.need.type),input.responses);
  assert.deepEqual(result[1].inputs.map(p=>p.field),['material']);
});

test('schema 231 lineups reopen with their old proposals and can be reused with new response choices',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-responses-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:75}));
  const db=join(root,'studio.sqlite'),old=openStudio(db);
  let p,id;
  const oldOrder={request:randomUUID(),kind:'film',title:'Resolve',brief:'Hold the reveal.',piece:null,
    steps:['@editor'],directions:['End in darkness.']};
  try{
    p=old.createProject({media:'film',title:'The final cut',creator:'Studio',description:'Limited release'});
    id=old.workflows.lineups.save(p,oldOrder);
  }finally{old.close();}
  const pre=new DatabaseSync(db);
  try{pre.exec('DROP TABLE lineup_response; PRAGMA user_version=231;');}finally{pre.close();}
  const current=openStudio(db);
  try{
    const book=current.workflows.lineups;
    assert.equal(book.save(p,oldOrder),id);
    assert.equal(book.open(p,id).rows[0].direction,oldOrder.directions[0]);
    assert.equal(book.open(p,id).rows[0].response,undefined);
    const copy=book.save(p,{...oldOrder,request:randomUUID(),responses:['choice']});
    assert.equal(book.open(p,copy).rows[0].response,'choice');
  }finally{current.close();}
});

test('two passes by one artist share a premise but receive different directions',async t=>{
  const {s,p,runner}=await localCrewHost(t,'board',false,'yolo');
  const book=s.workflows.lineups,brief='The light goes out.';
  const steps=['@storyboard-artist','@storyboard-artist','board'];
  const directions=['Use a wide view.','Hold the reaction.','Keep one cut.'];
  const seed={request:randomUUID(),kind:'custom',title:'Lamp',piece:null,steps,brief,directions};
  assert.throws(()=>book.save(p,{...seed,directions:directions.slice(1)}));
  assert.throws(()=>book.save(p,{...seed,directions:['x'.repeat(221),'','']}));
  assert.throws(()=>book.save(p,{...seed,brief:'x'.repeat(410)}));
  const id=book.save(p,seed);
  assert.equal(id,book.save(p,seed));
  assert.throws(()=>book.save(p,{...seed,directions:[...directions].reverse()}),/already belongs/);
  assert.deepEqual(book.open(p,id).rows.map(r=>r.direction),directions);
  const room=s.producer.room(p,id,runner);
  const editors=s.producer.editors(p,id);
  for(const [i,row] of room.rows.entries()){
    const expected=brief+'\nFor this step · '+directions[i];
    assert.equal(row.plan.brief,expected);
    assert.equal(editors.rows[i].plan.brief,expected);
    assert.deepEqual(directions.filter(note=>row.message.question.includes(note)),[directions[i]]);
  }
  const pattern=s.producer.patterns.keep(p,{request:randomUUID(),kind:'pattern-save',lineup:id,name:'Two views',
    teams:room.rows.map(r=>({position:r.position,stamp:r.stamp,method:r.lead?'ordered':'separate'}))},runner);
  const view=s.producer.patterns.view(p,pattern.id);
  assert.ok(!JSON.stringify(view.saved).includes(directions[0]));
  const input={request:randomUUID(),kind:'pattern-start',pattern:pattern.id,title:'Open',brief:'The door opens.'};
  const fresh=s.producer.patterns.start(p,input,runner);
  assert.ok(book.open(p,fresh.id).rows.every(r=>!r.direction));
  assert.throws(()=>s.producer.patterns.start(p,{...input,directions},runner));
  const directed=s.producer.patterns.start(p,{...input,request:randomUUID(),directions},runner);
  assert.equal(s.producer.room(p,directed.id,runner).pattern.seats.length,3);
  const {created}=s.producer.saveEditorDrafts(p,{kind:'editor-drafts',lineup:id,steps:editors.rows.map(row=>[row.position,row.stamp])});
  assert.equal(s.workflows.open(p,created[1].id).plan.brief,room.rows[1].plan.brief);
  assert.equal(s.missions.list(p,10).length,0);
});

test('move, remove and undo carry each direction with the right occurrence',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {s,p,runner}=await localCrewHost(t,'board',false,'yolo');
  const book=s.workflows.lineups,brief='Show the tree.';
  const id=book.save(p,{request:randomUUID(),kind:'custom',title:'Scene',brief,piece:null,
    steps:['@storyboard-artist','@storyboard-artist','board'],directions:['Wide.','Insert.','Board.'],responses:['choice','','']});
  const {page,errors}=await visit(t,s,p,'lineups?copy='+id,true,undefined,runner);
  await page.setViewportSize({width:375,height:812});
  const values=()=>page.locator('[data-lb-note]').evaluateAll(nodes=>nodes.map(node=>node.value));
  const menus=page.locator('[data-order-response]');
  assert.equal(await menus.first().inputValue(),'choice');
  await menus.nth(1).selectOption('make');
  const second=page.locator('[data-lb-step="2"]');
  await second.locator('summary').click();
  await second.locator('textarea').fill('Tight reaction.');
  await page.locator('[data-ln-move="Earlier"]').nth(1).click();
  assert.deepEqual(await values(),['Tight reaction.','Wide.','Board.']);
  await page.locator('[data-ln-move="Remove"]').nth(1).click();
  assert.deepEqual(await values(),['Tight reaction.','Board.']);
  await page.locator('[data-ln-undo]').click();
  assert.deepEqual(await values(),['Tight reaction.','Wide.','Board.']);
  assert.deepEqual(await menus.evaluateAll(nodes=>nodes.map(node=>node.value)),['make','choice']);
  await page.locator('[data-ln-brief]').fill('x'.repeat(417));
  assert.equal(await page.locator('[data-lb-over]').count(),3);
  await page.locator('[data-ln-brief]').fill(brief);
  await page.locator('[data-ln-save]').click();
  await page.locator('[data-ln-start]').first().waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  const current=book.history(p).items[0].id;
  assert.notEqual(current,id);
  const url=page.url().split('/lineups?')[0];
  await page.goto(url+'?stage='+current+'.1');
  assert.equal(await page.locator('[data-ws-solo] textarea').first().inputValue(),brief+'\nFor this step · Tight reaction.');
  await page.goto(url+'?stage='+current+'.3');
  assert.equal(await page.locator('#ws-intent').inputValue(),brief+'\nFor this step · Board.');
  await page.goto(url+'?stage='+current+'.1');
  assert.equal(await page.locator('[data-ws-purpose]').inputValue(),'make');
  await page.locator('[data-ws-solo] button[value="save"]').click();
  await page.waitForURL(/workspace\/[a-f0-9-]+$/);
  const work=book.open(p,current).rows[0].work;
  assert.equal(s.workflows.open(p,work.id).plan.need.type,'make');
  assert.deepEqual(errors,[]);
});

test('manual handoffs show and apply the destination direction to that step alone',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {s,p,lineup,take,runner}=await twoReplies(t,'board','Use an overhead view.');
  const {page,errors}=await visit(t,s,p,'lineups?replies='+lineup,true,undefined,runner);
  const rc=name=>page.locator('[data-rc-'+name+']');
  await rc('to').selectOption('stage-3');
  assert.ok((await rc('step-note').textContent()).includes('overhead'));
  await rc('to').selectOption('board');
  assert.ok(await rc('step-note').isHidden());
  const input={request:randomUUID(),lineup,to:'stage-3',brief:'Use a close shot.',take};
  assert.throws(()=>s.workflows.combine(p,{...input,brief:'x'.repeat(410)}));
  const separate=s.workflows.combine(p,{...input,request:randomUUID(),to:'board'});
  assert.equal(separate.plan.brief,input.brief);
  const next=s.workflows.combine(p,input);
  assert.equal(next.plan.brief,input.brief+'\nFor this step · Use an overhead view.');
  assert.equal(s.workflows.combine(p,input).id,next.id);
  assert.deepEqual(errors,[]);
});

test('game specialists keep a design brief separate from an unrelated exercise mentioned by a teammate',async()=>{
  const {individualPlan}=await import('../src/workspace/store.mjs');
  const {gameAssignment}=await import('../src/game-assignment.mjs');
  const cases=[
    ['npc-writer','Write for a child who refuses to leave a concert.','Return the lost item to its owner.'],
    ['npc-behavior-engineer','A bird changes its song when a cloud passes.','The bird gets stuck at a blocked waypoint.'],
    ['first-person-shooter-specialist','Let a scout scan paintings using a viewfinder.','The reticle misses nearby objects.'],
    ['3d-life-simulation-specialist','A family of musicians argues about rehearsal.','Two residents wait for the same reserved chair.'],
    ['rpg-specialist','A vow of silence opens a different way into the choir.','Check equipment stacking after a reload.'],
    ['mmorpg-specialist','An entire city tends a floating garden.','Verify reward receipts after reconnecting twice.'],
    ['sidescroller-specialist','Ride the wind across the rooftops.','A jump fails to the left because of the camera.'],
    ['stealth-action-specialist','Infiltrate a banquet by joining a dance.','A guard pursues the player after losing sight.'],
    ['real-time-strategy-specialist','Split a fleet between two moons.','Guide couriers over a bridge.'],
    ['turn-based-tactics-specialist','Trade a turn for a chance to protect a friend.','Check movement points on adjacent tiles.'],
    ['puzzle-designer','Suggest one gentle clue for a room of mirrors.','Show how to undo a move.'],
    ['survival-game-specialist','Show a storm approaching without a meter.','Count supplies on return from the shore.'],
    ['roguelike-specialist','Make defeat change which mentors will help.','Replay generated rooms with the same seed.'],
    ['racing-game-specialist','Design a curve on an icy lake.','A lap counts twice after a reset.']
  ];
  const distinct=new Set();
  for(const [id,brief,exercise] of cases){
    const role=findSpecialist(id),guide=roleSkill(id),solo=individualPlan(id,brief);
    const selected=gameAssignment(id,brief);
    assert.equal(solo.test,selected.test,id);
    assert.notEqual(solo.test,guide.check,id);
    assert.equal(individualPlan(id,exercise).test,guide.check,id);
    distinct.add(selected.test);
    const shared=[brief,'Unapproved proposal · '+exercise,solo.goal,solo.test].join('\n');
    const approved={role:id,shape:'craft-'+id,ask:role.name+' · '+guide.purpose,shared,creatorBrief:brief};
    await produceContribution({role,skill:guide.pin,work:{roleId:id},guides:[],digest:fingerprint,approved,connected:true,
      model:fixture(async({messages,format})=>{
        assert.ok(messages[0].content.includes(selected.method),id);
        assert.ok(!messages[0].content.includes(guide.steps[0]),id);
        assert.ok(!messages[0].content.includes(exercise),id);
        assert.doesNotMatch(messages[0].content,/Omit frame numbers/);
        return respond(Object.fromEntries(format.required.map(key=>[key,textFor(key)])));
      })});
  }
  assert.equal(distinct.size,cases.length);
  const who='npc-behavior-engineer',other=roleSkill(who).relatedChecks;
  assert.equal(individualPlan(who,other.scope).test,other.scope);
});

test('scene specialists follow the requested action without importing an unrelated rehearsal or clock',async()=>{
  const {individualPlan}=await import('../src/workspace/store.mjs');
  for(const id of ['film-director','editor']){
    const item=findSpecialist(id),guide=roleSkill(id);
    const brief='When the lantern swings, reveal the wet path.';
    const solo=individualPlan(id,brief);
    assert.notEqual(solo.test,guide.check);
    const explicit=id==='editor'?'Check source offset 7 in the second placement at 24 fps.':
      'Show the audience a folded letter. The witness must miss the gesture.';
    assert.equal(individualPlan(id,explicit).test,guide.check);
    const shared=[brief,'Proposal from a prior team · Hide the path from a witness for 12 seconds.',solo.goal,solo.test].join('\n');
    const approved={role:id,shape:'craft-'+id,ask:guide.purpose,shared,creatorBrief:brief,
      creatorCorrection:'Not in the original message · Hold 15 seconds.'};
    const props={role:item,skill:guide.pin,work:{roleId:id},guides:[],digest:fingerprint};
    let attempts=0;
    const reply=connected=>produceContribution({...props,approved,connected,model:fixture(async({messages,format})=>{
      assert.ok(!messages[0].content.includes(guide.steps[0]));
      const packet=JSON.parse(messages[1].content);
      assert.equal(packet.creatorBrief,brief);
      assert.match(packet.stage,/visible actions or sounds/);
      const field=id==='editor'?'timing':'intent';
      const proposed=Object.fromEntries(format.required.map(key=>[key,textFor(key)]));
      if(!attempts++)proposed[field]='Wait for 15 seconds.';
      else{
        assert.deepEqual(format.required,[field]);
        proposed[field]='As the lantern swings, the path glints.';
      }
      return respond(proposed);
    })});
    const fixed=await reply(false);
    assert.ok(Object.values(fixed.data.contribution.fields).includes('As the lantern swings, the path glints.'));
    attempts=0;
    await assert.rejects(reply(true));
    assert.equal(attempts,1);
  }
});

test('the Editor keeps an explicitly requested clock and the Director can still block a hidden gesture',async()=>{
  for(const [id,brief] of [['editor','Propose a trim of 12 frames.'],['film-director','The other actor must never see the hidden key.']]){
    const role=findSpecialist(id),guide=roleSkill(id);
    const approved={role:id,shape:'craft-'+id,ask:guide.purpose,shared:brief};
    await produceContribution({role,skill:guide.pin,work:{roleId:id},guides:[],digest:fingerprint,approved,connected:true,
      model:fixture(async({messages,format})=>{
        const packet=JSON.parse(messages[1].content);
        if(id==='film-director')assert.ok(messages[0].content.includes(guide.steps[0]));
        else assert.doesNotMatch(packet.stage,/Omit frame numbers/);
        return respond(Object.fromEntries(format.required.map(key=>[key,key==='timing'?'Trim the opening by 12 frames.':textFor(key)])));
      })});
  }
});

test('scene clocks can come from the specific job or a verified creator correction on a handoff',async()=>{
  const id='editor',role=findSpecialist(id),guide=roleSkill(id);
  const brief='Hold the moment when the sun appears.',cue='Creator correction · Trim the opening by 12 frames.';
  for(const corrected of [true,false]){
    const ask=corrected?role.name+' · '+guide.purpose:'Trim the opening by 12 frames.';
    const shared=[brief,'Proposal from the Director · Hold on the roof.',corrected&&cue,'Review the cut.'].filter(Boolean).join('\n');
    const approved={role:id,shape:'craft-editor',ask,shared,creatorBrief:brief,...(corrected&&{creatorCorrection:cue})};
    await produceContribution({role,skill:guide.pin,work:{roleId:id},guides:[],digest:fingerprint,approved,connected:true,
      model:fixture(async({messages,format})=>{
        const packet=JSON.parse(messages[1].content);
        assert.doesNotMatch(packet.stage,/Omit frame numbers/);
        return respond(Object.fromEntries(format.required.map(key=>[key,key==='timing'?'Trim the opening by 12 frames.':textFor(key)])));
      })});
  }
});

async function gateTeam(t,mode='yolo'){
  let takes=0;
  const setup=await localCrewHost(t,'board',false,mode,data=>{
    if('intent' in data)data.intent=takes++?'The snow catches the light.':'The snow remains hidden.';
  });
  const {s,p,runner,worker}=setup;
  const id=s.workflows.lineups.save(p,{kind:'custom',request:randomUUID(),title:'A silent crossing',piece:null,
    steps:['@film-director','@storyboard-artist','@editor','@animator'],brief:'Reveal the snow.'});
  const room=()=>s.producer.room(p,id,runner);
  const source=(position,field)=>({position,role:room().rows[position-1].plan.jobs[0][0],field});
  const independent=room().rows.map(({position,stamp})=>({position,stamp,method:'separate'}));
  const teams=independent.map(row=>({...row}));
  teams[2].after={sources:[source(1,'intent'),source(2,'first')]};
  teams[2].review=true;
  const input={lineup:id,request:randomUUID(),teams};
  const dispatch=()=>s.producer.submit(p,input,runner);
  const ticks=async()=>{
    for(let i=0;i<16;i++){
      if(!await worker.tick()&&!s.producer.advance(runner))break;
      await runner.stop();
    }
  };
  return {...setup,id,room,book:s.producer.reviews,teams,input,independent,dispatch,ticks};
}

test('a review holds a joined step through auto, pause, resume and a private return',async t=>{
  const {s,p,id,room,book,teams,input,independent,runner,dispatch,ticks}=await gateTeam(t);
  const q=s.createProject({media:'game',title:'Another project',description:'Private',creator:'Studio'});
  const submit=teams=>s.producer.submit(p,{...input,teams},runner);
  assert.throws(()=>submit([{...teams[0],review:true}]));
  const patterns=s.producer.patterns;
  const keep=patterns.keep(p,{kind:'pattern-save',lineup:id,request:randomUUID(),name:'Wait on the cut',teams},runner);
  const run=patterns.start(p,{kind:'pattern-start',pattern:keep.id,request:randomUUID(),title:'New cut',brief:'Hold the roof.'},runner);
  assert.equal(s.producer.room(p,run.id,runner).pattern.seats[2].review,true);
  dispatch();
  assert.throws(()=>submit([teams[0],teams[1],{...independent[2],after:teams[2].after},teams[3]]),/changed/);
  const control=action=>{
    const [{batch,stamp}]=room().batches;
    return s.producer.control(p,{batch,stamp,action});
  };
  control('pause');
  await ticks();
  assert.equal(room().rows[2].transfer.state,'paused');
  assert.equal(room().rows[3].progress.done,1);
  control('resume');
  await ticks();
  const gate=room().rows[2].transfer;
  assert.equal(gate.state,'held');
  assert.throws(()=>control('resume'));
  assert.equal(s.missions.list(p,20).length,3);
  assert.equal(s.producer.advance(runner),false);
  assert.throws(()=>book.view(q,gate.review,runner));
  const {stamp,fields,question}=book.view(p,gate.review,runner);
  assert.deepEqual(fields.map(field=>field.position),[1,2]);
  assert.equal(fields[0].part.value,'The snow remains hidden.');
  assert.ok(question.includes(fields[1].part.value));
  const approve={kind:'review-handoff',request:randomUUID(),review:gate.review,stamp,action:'release'};
  const revise={...approve,request:randomUUID(),action:'revise',index:0,ask:'Keep the snowfall visible.'};
  assert.throws(()=>book.decide(p,{...approve,stamp:'0'.repeat(64)},runner));
  assert.throws(()=>book.decide(p,{...revise,index:5},runner));
  assert.throws(()=>book.decide(p,{...approve,extra:true},runner));
  const first=book.decide(p,revise,runner);
  assert.deepEqual(book.decide(p,revise,runner),first);
  assert.throws(()=>book.decide(p,{...revise,ask:'Something else.'},runner));
  const follow=s.workflows.open(p,first.id);
  assert.equal(follow.plan.jobs[0][0],'film-director');
  assert.deepEqual(follow.plan.inputs.map(sourceKey),[sourceKey(fields[0].part)]);
  assert.ok(!JSON.stringify(follow.plan).includes(fields[1].part.value));
  assert.equal(s.missions.list(p,20).length,3);
  assert.throws(()=>book.decide(p,approve,runner),/changed/);
  const revised=book.view(p,gate.review,runner);
  assert.equal(revised.prior[0].id,first.id);
  const confirm={...approve,stamp:revised.stamp};
  assert.throws(()=>book.decide(q,confirm,runner));
  const next=book.decide(p,confirm,runner);
  assert.deepEqual(book.decide(p,confirm,runner),next);
  assert.throws(()=>book.decide(p,{...confirm,request:randomUUID()},runner));
  assert.equal(s.missions.list(p,20).length,4);
  assert.equal(room().rows[2].work.id,next.id);
  assert.equal(studioWorkReview(s,p,'workflow.'+next.id).question,question);
  assert.equal(s.producer.advance(runner),false);
});

async function returnToGate(t){
  const ctx=await gateTeam(t);
  const {s,p,room,book,runner,dispatch,ticks}=ctx;
  dispatch();
  await ticks();
  const review=room().rows[2].transfer.review;
  const read=()=>book.view(p,review,runner);
  const answer=book.decide(p,{kind:'review-handoff',review,request:randomUUID(),stamp:read().stamp,
    action:'revise',index:0,ask:'Private suggestion to the director.'},runner);
  const subject='workflow.'+answer.id,draft=studioWorkReview(s,p,subject);
  const mission=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId:s.missions.scope(p).id,requestId:randomUUID(),
    roleIds:draft.crew,studioWork:subject,reviewDraft:draft,question:draft.question},()=>{});
  const pending=read().stamp;
  await ticks();
  return {...ctx,answer,review,mission,read,pending};
}

test('a revised handoff replaces only the chosen field from the same author under a fresh preview',async t=>{
  const {p,s,id,runner,book,room,review,mission,answer,read,pending}=await returnToGate(t);
  const {fields,stamp}=read();
  const option=fields[0].options.find(part=>part.value==='The snow catches the light.');
  assert.ok(option);
  assert.equal(option.mission,mission);
  assert.equal(fields[1].options.length,0);
  const ref=sourceKey(option),picks=[[0,ref]];
  const preview=body=>book.preview(p,{kind:'preview-handoff',review,stamp,picks,...body},runner);
  assert.throws(()=>preview({stamp:pending}));
  for(const invalid of [[],[[0,sourceKey(fields[0].part)]],[[1,ref]],[[0,ref],[0,ref]],[[0,ref,'invented']]]){
    assert.throws(()=>preview({picks:invalid}));
  }
  const {proof,question}=preview();
  assert.ok(question.includes(option.value)&&question.includes(fields[1].part.value));
  assert.ok(!question.includes(fields[0].part.value)&&!question.includes('Private suggestion'));
  const pass={kind:'review-handoff',action:'release',request:randomUUID(),review,stamp,picks,proof};
  const send=body=>book.decide(p,{...pass,...body},runner);
  assert.throws(()=>send({proof:'f'.repeat(64)}));
  assert.throws(()=>send({picks:[[1,ref]]}));
  assert.equal(room().rows[2].transfer.state,'held');
  const delivered=send();
  assert.deepEqual(send(),delivered);
  assert.throws(()=>send({proof:'f'.repeat(64)}));
  const work=s.workflows.open(p,delivered.id);
  assert.deepEqual(work.plan.inputs.map(sourceKey),[ref,sourceKey(fields[1].part)]);
  assert.equal(work.plan.inputs[0].replaces.workflow,answer.id);
  assert.equal(studioWorkReview(s,p,'workflow.'+work.id).question,question);
  const pulse=s.producer.updates(p,id).steps.find(r=>r.position===3);
  assert.equal(pulse.incoming.sources[0].mission,mission);
  assert.ok(!JSON.stringify(pulse).includes(option.value));
});

test('a revised handoff excludes requests marked for changes and invalidates the previous choice',async t=>{
  const {s,p,runner,book,review,answer,read}=await returnToGate(t);
  const {stamp,fields}=read();
  const picks=[[0,sourceKey(fields[0].options[0])]];
  const {proof}=book.preview(p,{kind:'preview-handoff',stamp,review,picks},runner);
  s.workflows.decide(p,answer.id,{base:null,state:'changes',result:'Change this beat again.',revisionId:null});
  assert.equal(read().fields[0].options.length,0);
  const pass={kind:'review-handoff',review,stamp,request:randomUUID(),action:'release',picks,proof};
  assert.throws(()=>book.decide(p,pass,runner),/changed/);
  assert.throws(()=>book.decide(p,{...pass,stamp:read().stamp},runner),/changed/);
});

test('a revised handoff can be compared on a phone and released from the exact preview',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {p,s,runner,room,review,read}=await returnToGate(t);
  const {page,errors}=await visit(t,s,p,'lineups?handoff='+review,true,undefined,runner);
  const ho=name=>page.locator('[data-ho-'+name+']');
  await page.setViewportSize({width:375,height:812});
  const ref=sourceKey(read().fields[0].options.find(part=>part.value==='The snow catches the light.'));
  const chosen=page.locator('[data-ho-choice][value="'+ref+'"]');
  assert.equal(await ho('choice').first().isChecked(),true);
  await chosen.check();
  await page.waitForFunction(()=>document.querySelector('[data-ho-preview]').textContent.includes('catches the light'));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await ho('choice').first().check();
  assert.equal(await ho('preview').textContent(),read().question);
  await chosen.check();
  await ho('release').click();
  await page.waitForURL(/lineups\?room=/u);
  const result=room().rows[2].work;
  assert.equal(sourceKey(s.workflows.open(p,result.id).plan.inputs[0]),ref);
  assert.deepEqual(errors,[]);
});

test('stopping pending work invalidates a held handoff',async t=>{
  const {p,s,room,book,runner,dispatch,ticks}=await gateTeam(t);
  dispatch();
  await ticks();
  const review=room().rows[2].transfer.review,stamp=book.view(p,review,runner).stamp;
  const [pending]=room().batches;
  s.producer.control(p,{batch:pending.batch,stamp:pending.stamp,action:'stop'});
  assert.throws(()=>book.decide(p,{kind:'review-handoff',review,stamp,request:randomUUID(),action:'release'},runner));
  assert.equal(s.missions.list(p,20).length,3);
});

test('visibility and access hints are limited to nearby wording about the same subject',async()=>{
  const {directionCue}=await import('../src/workspace/direction-cues.mjs');
  assert.match(directionCue('Reveal the falling snow.','The snow remains unseen.'),/visibility/);
  assert.match(directionCue('Open the gate.','The gate stays locked.'),/access/);
  assert.equal(directionCue('Open the gate.','The door stays locked.'),undefined);
  assert.equal(directionCue('Reveal the snow.','Snow is no longer hidden.'),undefined);
  assert.equal(directionCue('Do not reveal the snow.','The snow remains unseen.'),undefined);
});

test('a creator can review the original on a phone, request changes or prepare a draft in approval mode',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {p,s,id,runner,ticks,room}=await gateTeam(t,'mission');
  const {page,errors}=await visit(t,s,p,'lineups?room='+id,true,undefined,runner);
  const pr=name=>page.locator('[data-pr-'+name+']'),ho=name=>page.locator('[data-ho-'+name+']');
  await page.setViewportSize({width:375,height:812});
  await pr('pick').first().check();
  await pr('pick').nth(2).check();
  await page.locator('#assignment-3 [data-pr-after]').selectOption('1');
  await pr('field').first().selectOption(JSON.stringify({role:'film-director',field:'intent'}));
  await page.locator('#assignment-3 [data-pr-review]').check();
  assert.match(await pr('linked').innerText(),/review before step 3/);
  await pr('send').click();
  await pr('transfer').first().waitFor();
  const first=room().rows[0].work.mission;
  s.missions.authorize(p,first,'mission',s.missions.details(p,first).reviewKey);
  await ticks();
  await page.reload();
  await ho('open').click();
  await ho('cue').waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await ho('select').click();
  await ho('ask').fill('Reveal the snow in the final frame.');
  assert.ok(await ho('release').isDisabled());
  await ho('save').click();
  await page.waitForURL(url=>!url.search);
  assert.equal(s.missions.list(p,10).length,1);
  await ho('parent').click();
  await ho('release').click();
  await page.waitForURL(/lineups\?room=/u);
  assert.equal(room().rows[2].progress.state,'draft');
  assert.equal(s.missions.list(p,10).length,2);
  assert.deepEqual(errors,[]);
});

async function tryProposal(t){
  const ctx=await localCrewHost(t,'characters',false,'yolo',data=>{
    if('observe' in data)data.observe='Watch for a turn away from the gate.';
  });
  const {s,p,worker,runner}=ctx;
  const id=s.workflows.lineups.save(p,{request:randomUUID(),kind:'custom',piece:null,title:'Try the gate',
    steps:['@playability-specialist','@test-engineer'],brief:'Try the gate with the blue lever.'});
  const [{position,stamp}]=s.producer.room(p,id,runner).rows;
  s.producer.submit(p,{lineup:id,request:randomUUID(),teams:[{position,stamp,method:'separate'}]},runner);
  for(let i=0;i<5&&await worker.tick();i++)await runner.stop();
  const part=s.workflows.replies(p,id).groups[0].parts.find(part=>part.field==='observe');
  assert.ok(ctx.packets.some(packet=>packet.fields.observe?.includes('Watch for')));
  return {...ctx,id,part,checks:s.workflows.fieldChecks};
}

test('creator observations keep one proposal across retries, versions and private follow-ups',async t=>{
  const {s,p,id,part,checks}=await tryProposal(t);
  const q=s.createProject({media:'film',title:'Different crew',description:'Unrelated',creator:'Studio'});
  const other=s.workflows.lineups.save(p,{request:randomUUID(),kind:'custom',piece:null,title:'Separate crew',
    steps:['@playability-specialist','@test-engineer'],brief:'Another gate.'});
  const count=s.missions.list(p,10).length;
  const notes={setup:'Phone v2',action:'Private attempt',observed:'I lost the gate.',result:'missed'};
  const input={kind:'check-record',request:randomUUID(),lineup:id,ref:sourceKey(part),previous:null,notes};
  assert.throws(()=>checks.record(p,{...input,lineup:other}));
  assert.throws(()=>checks.record(p,{...input,ref:input.ref+'2'}));
  assert.throws(()=>checks.record(p,{...input,notes:{...notes,result:'constructor'}}));
  assert.throws(()=>checks.record(p,{...input,notes:{...notes,observed:' '}}));
  const {id:one}=checks.record(p,input);
  assert.equal(checks.record(p,input).id,one);
  assert.throws(()=>checks.record(p,{...input,notes:{...notes,setup:'Other'}}),/already used/);
  assert.throws(()=>checks.view(q,id,'result',one));
  assert.throws(()=>checks.view(p,other,'result',one));
  const repeat={...input,request:randomUUID(),previous:one,notes:{...notes,setup:'v3',observed:'I found it.',result:'met'}};
  assert.throws(()=>checks.record(p,{...repeat,ref:input.ref+'.other'}));
  const {id:two}=checks.record(p,repeat);
  assert.equal(checks.view(p,id,'result',one).next[0].id,two);
  assert.deepEqual(checks.view(p,id,'result',two).entry.source.part,part);
  const reply={kind:'check-respond',request:randomUUID(),lineup:id,observation:one,role:'test-engineer',
    ask:'How would you narrow this down?',include:['observed']};
  assert.throws(()=>checks.respond(q,reply));
  assert.throws(()=>checks.respond(p,{...reply,lineup:other}));
  assert.throws(()=>checks.respond(p,{...reply,ask:'a'.repeat(420)}));
  assert.throws(()=>checks.respond(p,{...reply,include:['observed','observed']}));
  assert.throws(()=>checks.respond(p,{...reply,include:['notes']}));
  const saved=checks.respond(p,reply);
  assert.deepEqual(checks.respond(p,reply),saved);
  assert.throws(()=>checks.respond(p,{...reply,include:[]}),/already used/);
  assert.deepEqual(checks.view(p,id,'result',one).replies.map(r=>r.id),[saved.id]);
  const entry=s.workflows.open(p,saved.id);
  assert.equal(entry.parent,null);
  assert.equal(entry.plan.brief,'I observed · I lost the gate.\n'+reply.ask);
  assert.equal(entry.plan.jobs[0][0],'test-engineer');
  assert.ok(!JSON.stringify(entry.plan).includes('Private attempt'));
  for(let i=0;i<19;i++)checks.record(p,{...repeat,request:randomUUID()});
  const rows=checks.view(p,id,null,null).rows;
  assert.equal(rows.length,21);
  assert.deepEqual(checks.view(p,id,'before',rows[19].id).rows.map(r=>r.id),[one]);
  assert.equal(s.missions.list(p,10).length,count);
});

test('checking a crew reply on a phone prepares only the chosen observation for another specialist',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {s,p,id,part,runner}=await tryProposal(t);
  const {page,errors}=await visit(t,s,p,'lineups?replies='+id,true,undefined,runner);
  const fc=key=>page.locator('[data-fc-'+key+']');
  const fit=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await page.setViewportSize({width:375,height:812});
  const count=s.missions.list(p,10).length;
  await page.locator('[data-rc-draft] summary').first().click();
  await page.goto(new URL(await fc('try').getAttribute('href'),page.url()).href);
  await fit();
  assert.equal(await page.locator('input[name=ref]:checked').inputValue(),sourceKey(part));
  assert.equal(await fc('observed').inputValue(),'');
  await fc('setup').fill('Private version');
  await fc('action').fill('I approached slowly.');
  await fc('observed').fill('I read <turn left> & turned away.');
  await fc('result').selectOption('missed');
  async function loseReceipt(wrong){
    await page.route('**/workspace/lineups',async route=>{
      const response=await route.fetch();
      assert.ok(response.ok());
      const receipt=await response.json();
      await route.fulfill({response,json:wrong(receipt)});
    },{times:1});
    await fc('save').click();
    await fc('error').getByText(/could not confirm/).waitFor();
    assert.ok(await fc('save').isEnabled());
  }
  await loseReceipt(()=>({}));
  await loseReceipt(row=>({...row,id:randomUUID()}));
  assert.equal(await fc('setup').inputValue(),'Private version');
  await fc('save').click();
  await fc('ask').waitFor();
  const result=page.url();
  await fit();
  assert.equal(await page.locator('[data-fc-include]:checked').count(),0);
  await fc('repeat').click();
  assert.equal(await fc('action').inputValue(),'I approached slowly.');
  assert.equal(await fc('observed').inputValue(),'');
  await page.goto(result);
  await fc('role').selectOption('test-engineer');
  await page.locator('[data-fc-include="observed"]').check();
  await fc('ask').fill('x'.repeat(420));
  assert.ok(await fc('save').isDisabled());
  await fc('ask').fill('Try a clearer sign.');
  const brief=await fc('preview').textContent();
  assert.equal(brief,'I observed · I read <turn left> & turned away.\nTry a clearer sign.');
  await loseReceipt(row=>({...row,observation:randomUUID()}));
  await loseReceipt(row=>({...row,id:'bad'}));
  assert.equal(await fc('preview').textContent(),brief);
  await fc('save').click();
  await fc('parent').waitFor();
  const work=page.url().split('/').at(-1);
  assert.equal(s.workflows.open(p,work).plan.brief,brief);
  await fc('parent').click();
  await fc('ask').waitFor();
  assert.equal(page.url(),result);
  assert.equal(s.missions.list(p,10).length,count);
  assert.deepEqual(errors,[]);
});

async function playableReplies(t){
  const ctx=await localCrewHost(t,'characters',false,'yolo');
  const {s,p,runner,worker}=ctx;
  const id=s.workflows.lineups.save(p,{request:randomUUID(),kind:'custom',piece:null,title:'Character visit',
    steps:['characters','companion'],brief:'Bring the lost parcel back to its owner.'});
  const room=()=>s.producer.room(p,id,runner);
  const {rows,advice}=room();
  const teams=rows.map(({position,connected},n)=>({position,stamp:connected.stamp,method:'ordered',
    ...(n&&{after:advice.links[n-1]})}));
  const source=id+'.2';
  assert.throws(()=>s.castRehearsals.preview(p,source));
  s.producer.submit(p,{lineup:id,request:randomUUID(),teams},runner);
  for(let i=0;i<38&&await worker.tick();i++)await runner.stop();
  assert.deepEqual(room().rows.map(r=>r.progress.state),['ready','ready']);
  return {...ctx,id,source,room};
}

test('a producer rehearsal binds both teams, commits once and keeps notes off the island',async t=>{
  const {s,p,source,id,room}=await playableReplies(t);
  const q=s.createProject({media:'game',title:'Other island',description:'Private',creator:'Studio'});
  const book=s.castRehearsals;
  const {stamp,game,notes,rules}=book.preview(p,source);
  assert.equal(game.guest.graph.name,'Rook');
  assert.ok(JSON.stringify(game).includes(textFor('return')));
  assert.ok(!JSON.stringify(game).includes(textFor('persona')));
  assert.ok(!JSON.stringify(game).includes(textFor('canon')));
  assert.equal(notes.length,13);
  assert.equal(rules.filter(row=>row.by!=='Studio default').length,8);
  assert.equal(book.preview(p,id+'.1').behavior,null);
  assert.throws(()=>book.save(q,{source,stamp}));
  assert.throws(()=>book.save(p,{source,stamp,name:'New character'}));
  assert.throws(()=>book.save(p,{source:id+'.1',stamp}));
  assert.throws(()=>book.save(p,{source,stamp:'changed'}));
  assert.equal(s.npcCards.list(p).length,0);
  const result=book.save(p,{source,stamp});
  assert.deepEqual(book.save(p,{source,stamp}),result);
  assert.equal(s.npcCards.list(p).length,1);
  const visit=s.visits.open(p,result.visit);
  assert.deepEqual(visit.spec,game.guest);
  assert.equal(visit.credits.length,8);
  const [author,companion]=room().rows;
  assert.ok(visit.credits.every(row=>row.mission===companion.progress.id));
  const output=s.workflowOutputs.open(p,result.workflow,result.output);
  assert.ok(Object.values(output.links).every(link=>link.mission===author.progress.id));
  assert.equal(Object.keys(output.links).length,13);
  const first=id+'.1';
  const basic=book.save(p,{source:first,stamp:book.preview(p,first).stamp});
  assert.equal(basic.output,result.output);
  assert.equal(s.npcCards.list(p).length,1);
  assert.equal(s.visits.open(p,basic.visit).credits.length,0);
  s.workflows.decide(p,author.work.id,{base:null,state:'changes',result:'Try a different return.',revisionId:null});
  assert.throws(()=>book.save(p,{source,stamp}));
});

test('all Studio roles can draft usable material separately from their placement and assumptions',async t=>{
  const {s,p}=await localCrewHost(t,'board',false,'mission');
  const {individualPlan,prepared}=await import('../src/workspace/store.mjs');
  const need={type:'make'},brief='Write one in-world line about the broken lift.';
  for(const role of [...studioLeadership,...specialistTeams.flatMap(team=>[team.lead,...team.specialists])]){
    const plan=individualPlan(role.id,brief,false,need);
    const input={key:'solo',role:role.id,brief,need};
    assert.deepEqual(prepared(plan),input);
    const record=s.workflows.save(p,{request:randomUUID(),parent:null,plan:input});
    const draft=studioWorkReview(s,p,'workflow.'+record.id);
    assert.equal(draft.shapes[role.id],'draftRequest');
    const result=await produceContribution({role,skill:roleSkill(role.id).pin,work:{roleId:role.id},guides:[],
      approved:{role:role.id,shape:'draftRequest',ask:plan.jobs[0][1],shared:brief},connected:true,digest:fingerprint,
      model:fixture(async({messages,format})=>{
        assert.match(JSON.parse(messages[1].content).stage,/actual work in material/);
        const {stage,fields}=JSON.parse(messages[1].content);
        assert.doesNotMatch(stage,/undefined/);
        assert.match(fields.check,/private/);
        if(role.id==='npc-writer')assert.match(fields.material,/requested speaker/);
        assert.deepEqual(format.required,['material','placement','assumption','check','handoff']);
        return respond(Object.fromEntries(format.required.map(k=>[k,k==='material'?'Stairs only until the ropes dry.':textFor(k)])));
      })});
    assert.equal(result.data.contribution.fields.material,'Stairs only until the ropes dry.');
  }
  assert.throws(()=>individualPlan('editor',brief,false,{...need,material:'Insert me.'}),{status:400});
  assert.equal(s.missions.list(p,1).length,0);
});

test('every specialty can use a second opinion and get the same draft back with one recommendation',async t=>{
  const {s,p,runner}=await localCrewHost(t,'board',false,'mission');
  const {draftRound}=await import('../src/workspace/draft-round.mjs');
  const {workflowCatalog}=await import('../src/workspace/suggest.mjs');
  const {people}=workflowCatalog();
  for(const {id,peerId} of people){
    assert.equal(peerId,roleSkill(id).peerId);
    assert.ok(id!==peerId&&people.some(person=>person.id===peerId),id);
    const lineup=s.workflows.lineups.save(p,{request:randomUUID(),kind:'custom',title:'Make a draft',piece:null,
      brief:'Give me a short description of the change.',...draftRound(id,peerId)});
    const room=s.producer.room(p,lineup,runner);
    assert.equal(room.advice,undefined);
    assert.deepEqual(room.combined?.links,[
      {position:2,after:{position:1,fields:[{role:id,field:'material'}]}},
      {position:3,after:{sources:[{position:1,role:id,field:'material'},{position:2,role:peerId,field:'pick'}]}}
    ],id);
  }
  assert.equal(s.missions.list(p,5).length,0);
});

test('a profile starts a private drafting round, swaps reviewers and previews the exact review gates on a phone',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:30000},async t=>{
  const {s,p,runner}=await localCrewHost(t,'board',false,'mission');
  const {page,errors}=await visit(t,s,p,'lineups?pair=npc-writer',true,undefined,runner);
  const ln=key=>page.locator('[data-ln-'+key+']');
  const round=key=>page.locator('[data-round-'+key+']');
  const pr=key=>page.locator('[data-pr-'+key+']');
  await page.setViewportSize({width:320,height:780});
  await round('reviewer').locator('option').first().waitFor({state:'attached'});
  assert.equal(await round('reviewer').inputValue(),roleSkill('npc-writer').peerId);
  assert.match(await ln('duties').innerText(),/first version/);
  assert.match(await ln('duties').innerText(),/Revise/);
  const brief='Write one line heard before the ferry leaves.';
  await ln('brief').fill(brief);
  await round('find-reviewer').fill('npc-writer');
  assert.ok(await round('use').isDisabled());
  await round('find-reviewer').fill('Voice Specialist');
  await round('reviewer').selectOption('voice-specialist');
  await round('use').tap();
  assert.equal(await ln('item').nth(1).getAttribute('data-ln-item'),'@voice-specialist');
  await ln('undo').tap();
  assert.equal(await ln('item').nth(1).getAttribute('data-ln-item'),'@'+roleSkill('npc-writer').peerId);
  await ln('round').locator('summary').first().tap();
  await round('use').tap();
  assert.equal(await ln('brief').inputValue(),brief);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await ln('save').tap();
  await pr('round').waitFor();
  assert.equal(await pr('pick').first().isChecked(),false);
  await pr('join').tap();
  const choices=await pr('field').evaluateAll(els=>els.map(el=>el.value).filter(Boolean).map(x=>JSON.parse(x).field));
  assert.deepEqual(choices,['material','material','pick']);
  await pr('review').last().check();
  assert.match(await pr('linked').textContent(),/review before step 3/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await pr('clear').tap();
  assert.equal(await pr('pick').first().isChecked(),false);
  assert.equal(s.missions.list(p,5).length,0);
  assert.deepEqual(errors,[]);
});

test('creator word targets are advisory and uncertain ranges do not become hard counts',async()=>{
  const {draftLimits,checkDraft}=await import('../src/workspace/draft-constraints.mjs');
  for(const [brief,target] of [
    ['One 8-word line. Dialogue only.','exactly 8 words'],
    ['Write 12 words.','exactly 12 words'],
    ['Give me a title in ten words.','exactly 10 words'],
    ['Fit the 12-word limit.','at most 12 words'],
    ['Under 14 words.','at most 13 words'],
    ['No more than 3 words.','at most 3 words'],
    ['Return exactly one word.','exactly 1 word'],
    ['Keep it to at least 3 words.','at least 3 words'],
    ['Use 4–6 words.',''],['Aim for about 8 words.',''],['Use 3 words per line.',''],
    ['Use one 5-word title and one 8-word title.',''],['Between five and eight words.','']
  ])assert.equal(draftLimits(brief).target,target,brief);
  for(const change of ['Use 4–6 words instead.','Use five to eight words.','Drop the word limit.','Any length.',
    'Remove the length limit.','Drop the 8-word limit.','Ignore the previous eight-word maximum.'])
    assert.equal(draftLimits('Write exactly 8 words.',change).target,'');
  assert.equal(draftLimits('Write exactly 8 words.','Rephrase in different words.').target,'exactly 8 words');
  for(const change of ['Include stage directions.','Add speaker labels.','Allow a speaker label.','Include narration.'])
    assert.equal(draftLimits('Dialogue only.',change).dialogue,false);
  for(const change of ['Do not add speaker labels.',"Don’t include stage directions.",'Never use narration.']){
    assert.equal(draftLimits('Dialogue only.',change).dialogue,true);
    assert.equal(draftLimits('Dialogue only. '+change).dialogue,true);
  }
  const {guideDraft}=await import('../src/workspace/draft-constraints.mjs');
  for(const action of ['Confess that you hid the key.','Hint that you hid the key.','Say nothing about the key.']){
    const packet={creatorBrief:'Dialogue only. '+action,stage:'Write one line.',fields:{material:'Original words.'}};
    guideDraft(packet,'make');
    assert.ok(packet.creatorBrief.endsWith(action));
    assert.match(packet.fields.material,/requested degree of disclosure/);
    assert.doesNotMatch(packet.stage,/leave .*unsaid|without admitting|hidden action/iu);
  }
  const rules=draftLimits('Write an 8-word reply. Dialogue only.','Use 3 words.');
  assert.equal(rules.target,'exactly 3 words');
  assert.deepEqual(checkDraft('I’m still here.',rules),{count:3,lengthProblem:false,label:false});
  for(const draft of ['[loud] Wait.','Narrator: Wait.','She says, “Wait!”'])assert.ok(checkDraft(draft,rules).label);
  assert.equal(checkDraft('Hold jump while falling.',draftLimits('Under four words.')).lengthProblem,true);
});

test('a film cut previews screen cues locally and waits for review before replacing even unsaved caption text',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:30000},async t=>{
  const {s,p,saved}=await exercise(t,{ordered:true});
  const cut=s.content.create(p,{title:'Threshold',format:'landscape'});
  const {page,errors}=await visit(t,s,p,saved.id,true);
  const response=await page.goto(new URL('/studio/projects/'+p+'/content/cuts/'+cut+'#captions',page.url()).href);
  assert.equal(response.status(),200);
  const policy=response.headers()['content-security-policy'];
  assert.doesNotMatch(policy,/script-src[^;]*'self'/);
  const section=page.locator('#captions'),panel=section.locator('[data-film-cues]');
  await panel.locator('summary').tap();
  const load=data=>panel.locator('input').setInputFiles({name:'screen.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  const editor=section.locator('[name=cues]'),accept=panel.locator('[data-accept]');
  await editor.fill('Unfinished captions');
  const {firstTrack,nextCue}=await import('../src/workspace/screen-cues.mjs');
  const file={...firstTrack(),mode:'hint',cues:[nextCue([],'Hold <A> & wait.')]};
  const source=async(name,words)=>{
    await panel.locator('input').setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from(words)});
  };
  const draft='00:00:00.250 --> 00:00:40.080\nFirst <A> & last';
  const requests=[];
  page.on('request',r=>{if(r.method()!=='GET')requests.push(r.url());});
  await source('single.srt','1\r\n00:00:00,250 --> 00:00:40,080\r\nFirst &lt;A&gt; &amp; last\r\n');
  await accept.waitFor();
  assert.equal(await panel.locator('textarea').inputValue(),draft);
  assert.equal(await editor.inputValue(),'Unfinished captions');
  await accept.tap();
  assert.equal(await editor.inputValue(),draft);
  await panel.locator('[data-restore]').tap();
  assert.equal(await editor.inputValue(),'Unfinished captions');
  await source('film.vtt','WEBVTT\n\n'+draft.replace('<A>','&lt;A&gt;'));
  await accept.waitFor();
  assert.equal(await panel.locator('textarea').inputValue(),draft);
  await source('extra.srt','00:00:00,000 --> 00:00:02,000\n'+'a'.repeat(24000));
  await panel.getByText(/Shorten this track/u).waitFor();
  assert.ok(await accept.isHidden());
  assert.deepEqual(requests,[]);
  await load({...file,project:'private'});
  await panel.getByText('Choose a GameBrain screen cues file, version 1.').waitFor();
  assert.ok(await accept.isHidden());
  await load(file);
  await accept.waitFor();
  assert.equal(await editor.inputValue(),'Unfinished captions');
  await accept.tap();
  assert.equal(await editor.inputValue(),'00:00:00.000 --> 00:00:02.000\nHold <A> & wait.');
  await panel.locator('[data-restore]').tap();
  assert.equal(await editor.inputValue(),'Unfinished captions');
  await load(file);
  await accept.tap();
  assert.ok(!s.content.details(p,cut).captions);
  await section.getByRole('button',{name:'Save captions'}).tap();
  await page.waitForURL('**/content/cuts/'+cut);
  assert.deepEqual(s.content.details(p,cut).captions.cues,[{start:0,end:2000,text:'Hold <A> & wait.'}]);
  assert.deepEqual(errors,[]);
});

test('a screen test carries only a selected draft through a subtitle, an event and a Studio track',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:35000},async t=>{
  const material='Wait for the lights to fade.',assumption='Private follow-up for the reviewer.';
  const {s,p,runner,worker,scopeId}=await localCrewHost(t,'board',false,'mission',
    data=>Object.assign(data,{material,assumption}));
  const role='screenwriter',brief='Warn the player before they leave the ridge.';
  const {id}=s.workflows.save(p,{request:randomUUID(),parent:null,plan:{key:'solo',role,brief,need:{type:'make'}}});
  const reviewDraft=studioWorkReview(s,p,'workflow.'+id);
  const turn=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
    roleIds:[role],studioWork:reviewDraft.subject,reviewDraft,question:reviewDraft.question},()=>{});
  s.missions.authorize(p,turn,'mission',s.missions.details(p,turn).reviewKey);
  for(let i=0;i<6&&await worker.tick();i++)await runner.stop();
  const {page,errors}=await visit(t,s,p,id,true,undefined,runner);
  const open=page.locator('[data-delivery] [data-sc-source]');
  await open.tap();
  const view=page.locator('[data-cues]'),ui=k=>view.locator('[data-sc="'+k+'"]');
  const download=async k=>{
    const [file]=await Promise.all([page.waitForEvent('download'),ui(k).tap()]);
    return readFile(await file.path(),'utf8');
  };
  assert.equal(await ui('line').textContent(),material);
  assert.equal(await ui('words').inputValue(),material);
  await ui('mode').selectOption('hint');
  await ui('key').fill('ridge.exit');
  await ui('frame').selectOption('tall');
  await ui('trigger').tap();
  await page.waitForFunction(()=>document.querySelector('[data-sc=seek]').valueAsNumber>0);
  await ui('end').fill('2.375');
  await ui('new').tap();
  assert.ok(await ui('save').isDisabled());
  await ui('words').fill('Hold <A> & move.');
  await ui('start').fill('2.374');
  assert.match(await ui('error').innerText(),/previous end/);
  await ui('start').fill('2.375');
  await ui('key').fill('ridge.exit');
  assert.match(await ui('error').innerText(),/unique event/);
  await ui('key').fill('ridge.jump');
  assert.ok(await ui('error').isHidden());
  assert.equal(await view.evaluate(n=>n.scrollWidth<=n.clientWidth),true);
  const file=await download('save');
  assert.ok(![assumption,brief,id,scopeId].some(s=>file.includes(s)));
  const track=JSON.parse(file);
  assert.equal(track.frame,'tall');
  assert.equal(track.mode,'hint');
  assert.deepEqual(track.cues.map(c=>c.key),['ridge.exit','ridge.jump']);
  assert.match(await download('vtt'),/00:00:02.375 --> 00:00:04.375\nHold &lt;A&gt; &amp; move./);
  assert.match(await download('srt'),/2\r\n00:00:02,375 --> 00:00:04,375/);
  await ui('studio').tap();
  const {parseCaptions}=await import('../src/captions.mjs');
  const {cues}=parseCaptions({language:'en',label:'Dialogue',cues:await ui('plain').inputValue()});
  assert.deepEqual(cues,track.cues.map(({key,...c})=>c));
  await page.keyboard.press('Escape');
  await open.tap();
  assert.equal(await ui('key').inputValue(),'ridge.jump');
  await ui('delete').tap();
  await ui('undo').tap();
  assert.equal(await ui('key').inputValue(),'ridge.jump');
  await ui('mode').selectOption('title');
  await ui('pick').setInputFiles({name:'cues.json',mimeType:'application/json',buffer:Buffer.from(file)});
  await ui('ignore').tap();
  assert.equal(await ui('mode').inputValue(),'title');
  await ui('pick').setInputFiles({name:'cues.json',mimeType:'application/json',buffer:Buffer.from(file)});
  await ui('replace').tap();
  assert.equal(await ui('mode').inputValue(),'hint');
  assert.equal(await ui('words').inputValue(),material);
  await page.setViewportSize({width:1280,height:840});
  await ui('frame').selectOption('wide');
  await ui('words').fill('Long text. '.repeat(95).trim());
  await ui('fit').waitFor();
  await ui('undo').tap();
  await ui('fit').waitFor({state:'hidden'});
  await ui('close').tap();
  assert.equal(s.workflows.details(p,id).threads[0].tasks[0].contribution.fields.material,material);
  assert.deepEqual(errors,[]);
});

test('a spoken draft shows missed constraints and a private correction without inventing a count from an incoming proposal',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:30000},async t=>{
  const material='Scout whispers, “Take cover now.”';
  const {s,p,runner,worker,scopeId,packets}=await localCrewHost(t,'board',false,'mission',
    data=>Object.assign(data,{material,assumption:'Make this a 5-word message.'}));
  const role='screenwriter',brief='Write a 3-word warning. Dialogue only.';
  const {id}=s.workflows.save(p,{request:randomUUID(),parent:null,plan:{key:'solo',role,brief,need:{type:'make'}}});
  const reviewDraft=studioWorkReview(s,p,'workflow.'+id);
  const turn=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
    roleIds:[role],studioWork:reviewDraft.subject,reviewDraft,question:reviewDraft.question},()=>{});
  s.missions.authorize(p,turn,'mission',s.missions.details(p,turn).reviewKey);
  for(let i=0;i<6&&await worker.tick();i++)await runner.stop();
  assert.equal(packets[0].creatorBrief,brief);
  assert.match(packets[0].fields.material,/exactly 3 words/);
  assert.match(packets[0].fields.material,/words they say aloud/);
  const {page,errors}=await visit(t,s,p,id,true,undefined,runner);
  await page.setViewportSize({width:320,height:768});
  const check=page.locator('[data-draft-check]');
  assert.match(await check.innerText(),/5 words · Target exactly 3 words · Dialogue only/);
  assert.match(await check.innerText(),/speaker label/);
  await check.locator('button').tap();
  const field=page.locator('[data-ws-correct] [name=correction]');
  assert.match(await field.inputValue(),/exactly 3 words/);
  assert.doesNotMatch(await field.inputValue(),/Scout|5-word/);
  assert.equal(s.missions.list(p,5).length,1);
  assert.equal(s.workflows.details(p,id).threads[0].tasks[0].contribution.fields.material,material);
  assert.deepEqual(errors,[]);
});

test('a draft comparison preserves the exact source, handles repeats and never treats punctuation as another word',async()=>{
  const {compareDrafts}=await import('../src/workspace/draft-comparison.mjs');
  const all=spans=>spans.map(s=>s.text).join('');
  const changed=spans=>spans.filter(s=>s.changed).map(s=>s.text);
  for(const [a,b,match] of [
    ['Hand back the bell.','Hand back the bell.','exact'],
    ['Café, wait…','CAFÉ! Wait.','words'],['🎯','🦊',null],['青い花','青い空',null],
    ['A shot, then a look.','A look, then a shot.',null],['في الصباح','في المساء',null],
    ['Turn turn left','Turn left',null]
  ]){
    const {before,after,same}=compareDrafts(a,b);
    assert.equal(same,match);
    assert.equal(all(before),a);
    assert.equal(all(after),b);
    if(match)assert.deepEqual([...changed(before),...changed(after)],[]);
  }
  const {before,after}=compareDrafts('Wait, wait until midnight!','Wait until dawn.');
  assert.deepEqual(changed(before),['wait','midnight']);
  assert.deepEqual(changed(after),['dawn']);
});

test('a repeated draft links to the chosen source and opens a private rewrite without replacing my edits',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:30000},async t=>{
  const line='Mira, hide the <lantern>.',role='npc-writer';
  const {s,p,runner,worker,packets}=await localCrewHost(t,'board',false,'yolo',data=>{
    if('material' in data)data.material=line;
  });
  const id=s.workflows.lineups.save(p,{kind:'custom',request:randomUUID(),title:'Light',brief:'Hide the lantern.',piece:null,
    steps:['@npc-writer','@voice-specialist','@npc-writer'],responses:['make','choice','make'],
    directions:['Give a warning.','Choose a delivery.','Rephrase the shared draft.']});
  const room=()=>s.producer.room(p,id,runner);
  const teams=room().rows.map(({position,stamp})=>({position,stamp,method:'separate'}));
  teams[1].after={position:1,fields:[{role,field:'material'}]};
  teams[2].after={sources:[{position:1,role,field:'material'},{position:2,role:'voice-specialist',field:'pick'}]};
  s.producer.submit(p,{request:randomUUID(),lineup:id,teams},runner);
  for(let i=0;i<12;i++){
    if(!await worker.tick()&&!s.producer.advance(runner))break;
    await runner.stop();
  }
  assert.equal(packets.length,3);
  assert.match(packets[1].fields.pick,/voice alone/);
  assert.match(packets[2].fields.material,/different expression/);
  const last=room().rows[2].work.id;
  const {page,errors}=await visit(t,s,p,last,true,undefined,runner);
  await page.setViewportSize({width:320,height:730});
  const view=page.locator('[data-draft-words]');
  assert.match(await view.locator('summary').textContent(),/Identical/);
  await view.locator('summary').tap();
  const source=view.locator('[data-draft-diff="exact"]');
  assert.match(await source.locator('strong').innerText(),/Step 1 · NPC Writer/);
  assert.equal(await source.locator('[data-draft-before]').textContent(),line);
  assert.equal(await source.locator('lantern').count(),0);
  assert.equal(await view.locator('[data-draft-diff]').count(),1);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const rewrite=view.locator('[data-draft-reword]');
  await rewrite.tap();
  const edit=page.locator('[data-ws-correct] [name=correction]');
  assert.match(await edit.inputValue(),/different words/);
  const note='Keep the warning and shorten the sentence.';
  await edit.fill(note);
  await rewrite.tap();
  assert.equal(await edit.inputValue(),note);
  assert.equal(s.missions.list(p,10).length,3);
  assert.equal(room().rows[2].work.id,last);
  assert.deepEqual(errors,[]);
});

test('draft word comparisons keep spelling, case, punctuation and names separate from review decisions',async()=>{
  const {draftWords}=await import('../src/workspace/wording.mjs');
  const original='A signal on a lake with café lights.';
  const text='CAFÉ lights on North Point, Lake 09. A SIGNAL <blink> North Point.';
  const {options,parts}=draftWords(text,original);
  assert.equal(parts.map(p=>p.text).join(''),text);
  assert.deepEqual(parts.filter(part=>part.kind==='shared').map(p=>p.text),['CAFÉ','lights','on','Lake','A','SIGNAL']);
  assert.deepEqual(options,['North Point','North','Point','09','blink']);
  assert.equal(draftWords('Ｌａｋｅ',original).options.length,0);
  assert.equal(draftWords('A'.repeat(49),original).options.length,0);
});

test('refresh retains a private wording comparison and only the chosen exclusion enters the correction',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:30000},async t=>{
  const material='Find the bells beneath <Lake> at Silver Cove.';
  const {s,p,runner,worker,scopeId}=await localCrewHost(t,'board',false,'mission',
    data=>Object.assign(data,{material,assumption:'I imagined a new cove.'}));
  const role='social-media-specialist',brief='Write a teaser about the bells beneath the lake.';
  const {id}=s.workflows.save(p,{request:randomUUID(),parent:null,
    plan:{key:'solo',role,brief,need:{type:'make'}}});
  const reviewDraft=studioWorkReview(s,p,'workflow.'+id);
  const {page,errors}=await visit(t,s,p,id,true,undefined,runner);
  const turn=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
    roleIds:[role],studioWork:reviewDraft.subject,reviewDraft,question:reviewDraft.question},()=>{});
  s.missions.authorize(p,turn,'mission',s.missions.details(p,turn).reviewKey);
  for(let i=0;i<6&&await worker.tick();i++)await runner.stop();
  const refresh=page.locator('[data-reload]');
  await refresh.tap();
  const view=page.locator('[data-draft-words]');
  await view.locator('summary').tap();
  assert.equal(await view.locator('[data-draft-text]').textContent(),material);
  assert.deepEqual(await view.locator('mark').allTextContents(),['Find','at','Silver','Cove']);
  const phrase=view.locator('[data-draft-phrase]');
  await phrase.selectOption('Silver Cove');
  const old=await view.elementHandle();
  await refresh.tap();
  await old.waitForElementState('hidden');
  assert.equal(await phrase.isVisible(),true);
  assert.equal(await phrase.inputValue(),'Silver Cove');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await view.locator('[data-draft-exclude]').tap();
  const form=page.locator('[data-ws-correct]');
  assert.equal(await form.locator('[name=omit]').inputValue(),'Silver Cove');
  assert.equal(await form.locator('[name=correction]').inputValue(),'');
  assert.equal(await form.locator('[type=submit]').isDisabled(),true);
  await form.locator('[name=correction]').fill('Leave the lake unnamed.');
  await form.locator('[type=submit]').tap();
  await page.waitForURL(u=>!u.pathname.endsWith(id));
  const next=page.url().split('/').at(-1),draft=studioWorkReview(s,p,'workflow.'+next);
  assert.match(draft.question,/Silver Cove/);
  assert.doesNotMatch(draft.question,/imagined|<Lake>/);
  assert.equal(s.workflows.open(p,next).plan.correction.role,role);
  assert.equal(s.workflows.details(p,id).threads[0].tasks[0].contribution.fields.material,material);
  assert.equal(s.missions.list(p,5).length,1);
  assert.deepEqual(errors,[]);
});

test('a phone can use just the draft and privately hand that one field to another specialty',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:30000},async t=>{
  const material='“Keep the light on. I’m coming back.”';
  const placement='As the last ferry pulls away.';
  const assumption='The keeper knows who is leaving.';
  const {s,p,runner,worker,scopeId}=await localCrewHost(t,'board',false,'mission',
    data=>Object.assign(data,{material,placement,assumption}));
  const role='npc-writer',brief='Write the keeper’s farewell in one short line.';
  const first=s.workflows.save(p,{request:randomUUID(),parent:null,plan:{key:'solo',role,brief}});
  const {page,errors}=await visit(t,s,p,first.id,true,undefined,runner);
  await page.goto(page.url().split('/workspace/')[0]+'/workspace?solo='+role);
  const get=k=>page.locator('[data-ws-'+k+']');
  await get('purpose').selectOption('make');
  await page.locator('#ws-brief').fill('Keep my first sentence.');
  await get('starters').locator('summary').tap();
  const button=get('starter').nth(1);
  const prompt=await button.locator('span').textContent();
  await button.tap();
  assert.equal(await page.locator('#ws-brief').inputValue(),'Keep my first sentence.\n'+prompt);
  await get('purpose').selectOption('work');
  assert.equal(await get('starters').isHidden(),true);
  await get('purpose').selectOption('make');
  await page.locator('#ws-brief').fill(brief);
  assert.match(await get('lesson-make').innerText(),/Draft text/);
  const question=await get('preview').textContent();
  await get('solo').locator('button[value=save]').tap();
  await page.waitForURL(/\/workspace\/[a-f0-9-]{36}$/u);
  const id=page.url().split('/').at(-1),reviewDraft=studioWorkReview(s,p,'workflow.'+id);
  assert.equal(reviewDraft.question,question);
  assert.equal(s.missions.list(p,1).length,0);
  const turn=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
    roleIds:[role],studioWork:reviewDraft.subject,reviewDraft,question},()=>{});
  s.missions.authorize(p,turn,'mission',s.missions.details(p,turn).reviewKey);
  for(let i=0;i<6&&await worker.tick();i++)await runner.stop();
  await page.reload();
  const row=page.locator('[data-delivery]').first();
  const [download]=await Promise.all([page.waitForEvent('download'),row.locator('[data-material]').tap()]);
  assert.match(download.suggestedFilename(),/^GameBrain-draft-\d+\.txt$/u);
  assert.equal(await readFile(await download.path(),'utf8'),material);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await row.locator('[data-append]').tap();
  const note=get('decision').locator('textarea');
  const draft=await note.inputValue();
  assert.ok(draft.includes(material)&&!draft.includes(placement)&&!draft.includes(assumption));
  await note.fill('');
  await row.locator('[data-review-peer]').tap();
  await page.waitForURL(u=>u.searchParams.has('reply'));
  assert.equal(await page.locator('[data-ws-line]:checked').count(),0);
  await page.locator('[data-ws-line]').first().check();
  await page.locator('#ws-brief').fill('Keep the original line and propose one response.');
  const handoff=await get('preview').textContent();
  assert.ok(handoff.includes(material)&&!handoff.includes(placement)&&!handoff.includes(assumption));
  assert.equal(s.missions.list(p,5).length,1);
  assert.deepEqual(errors,[]);
});

test('every Studio role can choose between two protected options and the recommendation stands on its own',async t=>{
  const {s,p}=await localCrewHost(t,'board',false,'mission');
  const {individualPlan,prepared}=await import('../src/workspace/store.mjs');
  const {produceContribution,readContribution}=await import('../src/workspace/contribution.mjs');
  const optionA='Start with a silent close-up.',optionB='Give the player control at the door.';
  const need={type:'compare',optionA,optionB},brief='Which opening gets us playing faster?';
  for(const role of [...studioLeadership,...specialistTeams.flatMap(team=>[team.lead,...team.specialists])]){
    const input={key:'solo',role:role.id,brief,need};
    const plan=individualPlan(role.id,brief,false,need);
    assert.deepEqual(prepared(plan),input);
    const record=s.workflows.save(p,{request:randomUUID(),parent:null,plan:input});
    const draft=studioWorkReview(s,p,'workflow.'+record.id);
    assert.deepEqual(draft.locked[role.id],{optionA,optionB});
    assert.equal(draft.shapes[role.id],'compareRequest');
    await produceContribution({role,skill:roleSkill(role.id).pin,work:{roleId:role.id},guides:[],
      approved:{role:role.id,shape:'compareRequest',ask:'Weigh the two options.',shared:brief,fixed:{optionA,optionB}},
      connected:true,digest:fingerprint,model:fixture(async({messages,format})=>{
        const {specialty,fields}=JSON.parse(messages[1].content);
        assert.equal(specialty.name,role.name);
        assert.equal(specialty.example,roleSkill(role.id).check);
        assert.equal(specialty.areas.length,3);
        assert.ok(specialty.areas.every(name=>fields.basis.includes(name)));
        assert.ok(fields.check.includes(role.name));
        return respond({...Object.fromEntries(format.required.map(k=>[k,textFor(k)])),pick:'B'});
      })});
    for(const option of [optionA,optionB])assert.equal(draft.question.split(option).length,2);
  }
  const plan={key:'solo',role:'editor',brief,need};
  const kept=s.workflows.save(p,{request:randomUUID(),parent:null,plan});
  assert.throws(()=>s.workflows.save(p,{request:randomUUID(),parent:kept.id,plan:{key:'decisions',values:[['editor','pick','A']]}}),{status:400});
  const role=findSpecialist('editor'),skill=roleSkill(role.id).pin;
  const approved={role:role.id,shape:'compareRequest',ask:'Choose one option.',shared:brief,fixed:{optionA,optionB}};
  const props={role,skill,work:{roleId:role.id},guides:[],digest:fingerprint,connected:true};
  const report=extra=>produceContribution({...props,approved,model:fixture(async({format,messages})=>{
    assert.deepEqual(format.properties.pick.enum,['A','B','Need input']);
    assert.deepEqual(JSON.parse(messages[1].content).alternatives,{A:optionA,B:optionB});
    assert.ok(!format.required.includes('optionA')&&!format.required.includes('optionB'));
    return respond({...Object.fromEntries(format.required.map(k=>[k,textFor(k)])),...extra});
  })});
  for(const [pick,label] of [['A','A · '+optionA],['B','B · '+optionB],['Need input','Need input']]){
    const {answer,data}=await report({pick});
    const {contribution}=data;
    assert.deepEqual(contribution.held,['optionA','optionB']);
    assert.equal(contribution.fields.pick,label);
    const row={role:role.id,shape:'compareRequest',answer,state:'completed',fixed:JSON.stringify(approved.fixed),result:JSON.stringify(data)};
    assert.equal(readContribution(row).fields.pick,label);
    assert.equal(readContribution({...row,fixed:null}),null);
    contribution.fields.pick='A · '+optionB;
    assert.equal(readContribution({...row,answer:answer.replace(label,contribution.fields.pick),result:JSON.stringify(data)}),null);
  }
  for(const extra of [{pick:'A and B'},{pick:'C'},{pick:'B',optionB:'Replace both.'}])await assert.rejects(report(extra));
  for(const wrong of [{optionA:''},{optionA:null},{optionA:optionB.toUpperCase()},{optionA:'two\nlines'},
    {optionB:' leading'},{optionB:'a'.repeat(145)},{optionB:'Need input'},{optionB:'A\u202eb'},{other:1}])
    assert.throws(()=>individualPlan(role.id,brief,false,{...need,...wrong}),{status:400});
  assert.equal(s.missions.list(p,10).length,0);
});

test('compare two options previews exactly, switches purpose cleanly and returns a private editable copy',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:30000},async t=>{
  const {s,p}=await localCrewHost(t,'board',false,'mission');
  const need={type:'compare',optionA:'Stay on <the face>.',optionB:'Go to the doorway.'};
  const input={key:'solo',role:'continuity-editor',brief:'Preserve the reaction.',need};
  const {id}=s.workflows.save(p,{plan:input,parent:null,request:randomUUID()});
  const {page,errors}=await visit(t,s,p,id,true);
  await page.getByRole('link',{name:'Edit a copy of these options'}).tap();
  await page.waitForURL(u=>u.searchParams.has('from'));
  const get=key=>page.locator('[data-ws-'+key+']');
  await get('size').filter({hasText:/\/ 1600/u}).waitFor();
  const a=page.locator('[data-option=A]'),b=page.locator('[data-option=B]');
  const save=get('solo').locator('button[value=save]');
  assert.equal(await a.inputValue(),need.optionA);
  assert.equal(await b.inputValue(),need.optionB);
  assert.equal(await get('preview').textContent(),studioWorkReview(s,p,'workflow.'+id).question);
  await b.fill(need.optionA.toUpperCase());
  assert.ok(await save.isDisabled());
  await b.fill('Cut to the hand.');
  await get('purpose').selectOption('choice');
  assert.ok(await a.isHidden()&&await b.isHidden());
  assert.doesNotMatch(await get('preview').textContent(),/the face|hand\.|Keep ·/u);
  await get('purpose').selectOption('compare');
  assert.equal(await b.inputValue(),'Cut to the hand.');
  const message=await get('preview').textContent();
  await save.tap();
  await page.waitForURL(/\/workspace\/[a-f0-9-]{36}$/u);
  const child=s.workflows.open(p,page.url().split('/').at(-1));
  assert.equal(child.parent,id);
  assert.equal(child.plan.need.optionB,'Cut to the hand.');
  assert.equal(s.workflows.open(p,id).plan.need.optionB,need.optionB);
  assert.equal(studioWorkReview(s,p,'workflow.'+child.id).question,message);
  assert.equal(s.missions.list(p,10).length,0);
  assert.deepEqual(errors,[]);
});

test('every specialist can review a fixed case while Studio retains the reference outside the editable fields',async t=>{
  const {s,p}=await localCrewHost(t,'board',false,'mission');
  const {prepared,individualPlan}=await import('../src/workspace/store.mjs');
  const {produceContribution}=await import('../src/workspace/contribution.mjs');
  const reference='Frame 30 at 24 fps. Press on frame 29. Test both versions.',need={type:'review',reference};
  const brief='Find a risk.',all=[...studioLeadership,...specialistTeams.flatMap(row=>[row.lead,...row.specialists])];
  for(const role of all){
    const input={key:'solo',role:role.id,brief,need};
    const plan=individualPlan(role.id,brief,false,need);
    assert.deepEqual(prepared(plan),input);
    const copy=s.workflows.save(p,{request:randomUUID(),parent:null,plan:input});
    const draft=studioWorkReview(s,p,'workflow.'+copy.id);
    assert.equal(draft.locked[role.id].reference,reference);
    assert.equal(draft.shapes[role.id],'caseReview');
    assert.equal(draft.question.split(reference).length,2);
  }
  const role=findSpecialist('test-engineer'),skill=roleSkill(role.id).pin;
  const props={role,skill,work:{roleId:role.id},guides:[],digest:fingerprint,connected:true};
  const approved={role:role.id,ask:'Review this case.',shared:brief,shape:'caseReview',fixed:{reference}};
  const report=extra=>produceContribution({...props,approved,model:fixture(async({format,messages})=>{
    assert.equal(JSON.parse(messages[1].content).creatorDecisions.reference,reference);
    assert.ok(!format.required.includes('reference'));
    return respond({...Object.fromEntries(format.required.map(id=>[id,textFor(id)])),...extra});
  })});
  const answer=await report({});
  assert.deepEqual(answer.data.contribution.held,['reference']);
  assert.equal(answer.data.contribution.fields.reference,reference);
  for(const extra of [{reference:'Replacement.'},{check:'Check build v9.4.'},{risk:'Press at 27.'}])
    await assert.rejects(report(extra));
  await assert.rejects(report({handoff:'Test Engineer, will you do this?'}));
  const prompts=[];
  await produceContribution({...props,approved,connected:false,model:fixture(async({format,messages})=>{
    prompts.push(JSON.parse(messages[1].content));
    return respond({...Object.fromEntries(format.required.map(id=>[id,textFor(id)])),
      risk:prompts.length===1?'Changed the frame to 77.':'Review the early edge.'});
  })});
  assert.equal(prompts.length,2);
  assert.equal(prompts[1].creatorDecisions.reference,reference);
  assert.ok(!JSON.stringify(prompts[1]).includes('77'));
  for(const value of ['',null,' two','line\nbreak','{"reply":false}',' '.repeat(381),'a'.repeat(381)])
    assert.throws(()=>individualPlan(role.id,brief,false,{type:'review',reference:value}),{status:400});
});

test('a fixed case survives a saved copy and stays out of a different type of reply',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:30000},async t=>{
  const {s,p}=await localCrewHost(t,'board',false,'mission');
  const book=s.workflows;
  const need={type:'review',reference:'A <door> opens at noon. Keep that unchanged.'};
  const plan={key:'solo',role:'continuity-editor',need,brief:'What should stay in view?'};
  const {id}=book.save(p,{plan,parent:null,request:randomUUID()});
  const {page,errors}=await visit(t,s,p,id,true);
  await page.getByRole('link',{name:'Edit a copy of this case'}).tap();
  await page.waitForURL(u=>u.searchParams.has('from'));
  const get=key=>page.locator('[data-ws-'+key+']');
  await get('size').filter({hasText:/\/ 1600/u}).waitFor();
  assert.equal(await get('purpose').inputValue(),'review');
  assert.equal(await get('preview').textContent(),studioWorkReview(s,p,'workflow.'+id).question);
  const reference=page.locator('[data-reference]');
  assert.equal(await reference.inputValue(),need.reference);
  await reference.fill('');
  assert.ok(await get('solo').locator('button[value=save]').isDisabled());
  await reference.fill(need.reference);
  await get('purpose').selectOption('teach');
  assert.ok(await reference.isHidden());
  assert.doesNotMatch(await get('preview').textContent(),/noon|Keep ·/u);
  await get('purpose').selectOption('review');
  assert.equal(await reference.inputValue(),need.reference);
  await get('solo').locator('button[value=save]').tap();
  await page.waitForURL(/\/workspace\/[a-f0-9-]{36}$/u);
  const copy=book.open(p,page.url().split('/').at(-1));
  assert.equal(copy.parent,id);
  assert.equal(copy.plan.locks[0].value,need.reference);
  assert.deepEqual(errors,[]);
});

test('timing rehearsal compares the press boundary, a consumed skip and extreme clocks',async()=>{
  const {trial,windowAt,summary,instant}=await import('../src/workspace/timing.mjs');
  assert.deepEqual(trial(0,0,0,false),{outcome:'live',trigger:0});
  assert.deepEqual(trial(30,29,0,false),{outcome:'early',trigger:null});
  assert.deepEqual(trial(30,28,2,false),{outcome:'queued',trigger:30});
  assert.deepEqual(trial(30,27,2,false),{outcome:'early',trigger:null});
  assert.deepEqual(trial(30,29,2,true),{outcome:'skip',trigger:null});
  assert.deepEqual(trial(30,31,0,false),{outcome:'live',trigger:31});
  assert.deepEqual(windowAt(0,1,310),{count:1,first:0});
  assert.deepEqual(windowAt(999999,1000000,310),{count:7,first:999993});
  assert.equal(instant(30,24),1.25);
  const edge={frames:1000000,fps:239.976,proposed:999999,cue:0,mode:'input',tap:0,buffer:999999,skip:true};
  assert.ok(summary(edge).length<316);
  assert.ok(summary({...edge,skip:false}).length<380);
  assert.match(summary({mode:'input',frames:48,proposed:30,cue:32,fps:24,buffer:2,tap:29,skip:false}),/Last eligible cue in the shot is 31\./u);
  assert.doesNotMatch(summary(edge),/Last eligible/u);
  assert.doesNotMatch(summary({...edge,mode:'film'}),/buffer|press|Skip/u);
});

test('rehearse a proposed frame and share only the simulated timing test with a different department',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:35000},async t=>{
  const {s,p,runner,worker,scopeId}=await localCrewHost(t,'board',false,'mission',data=>{
    if(Object.hasOwn(data,'frame'))data.frame='30';
  });
  const role='animator',book=s.workflows,need={type:'frame',frames:48,fps:24};
  const ask=()=>book.save(p,{request:randomUUID(),parent:null,
    plan:{key:'solo',role,need,brief:'Private story premise.'}}).id;
  const id=ask(),reviewDraft=studioWorkReview(s,p,'workflow.'+id);
  const turn=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
    roleIds:[role],studioWork:reviewDraft.subject,reviewDraft,question:reviewDraft.question},()=>{});
  s.missions.authorize(p,turn,'mission',s.missions.details(p,turn).reviewKey);
  for(let i=0;i<6&&await worker.tick();i++)await runner.stop();
  const {page,errors}=await visit(t,s,p,id,true);
  const original=page.url();
  const link=await page.locator('[data-qt-link]').getAttribute('href');
  const path=new URL(link,original).href;
  const wrong=path.replace(id,ask());
  assert.equal((await page.request.get(wrong)).status(),404);
  assert.equal((await page.request.get(path+'&more=other')).status(),400);
  assert.equal((await page.request.get(path.slice(0,-1)+(path.endsWith('b')?'c':'b'))).status(),404);
  const get=key=>page.locator('[data-qt-'+key+']');
  await page.locator('[data-qt-link]').tap();
  await get('gap').filter({hasText:'Same frame'}).waitFor();
  assert.ok(await get('controls').isHidden());
  await get('next').tap();
  assert.equal(await get('now').textContent(),'31');
  await get('mark').tap();
  assert.equal(await get('cue').inputValue(),'31');
  await get('mode').selectOption('input');
  await get('cue').fill('48');
  assert.ok(await get('valid').isHidden());
  await get('cue').fill('32');
  await get('tap').fill('29');
  await get('buffer').fill('2');
  assert.match(await get('first').textContent(),/Buffered.*30/u);
  assert.match(await get('second').textContent(),/Too early/u);
  await get('skip').check();
  for(const row of ['first','second'])assert.match(await get(row).textContent(),/Skip/u);
  await get('skip').uncheck();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await page.locator('.qt-review summary').tap();
  await get('person').selectOption('@test-engineer');
  await get('question').fill('My own description.');
  await get('cue').fill('33');
  const exporting=page.waitForEvent('download');
  await get('download').tap();
  const download=await exporting;
  assert.equal(download.suggestedFilename(),'GameBrain-timing.zip');
  const archive=await import('yauzl');
  const files=await archive.fromBufferPromise(await readFile(await download.path()),{strictFileNames:true});
  try{
    const keys=[];
    for await(const entry of files.eachEntry())keys.push(entry.fileName);
    assert.ok(keys.includes('web/check.mjs')&&keys.includes('edit/markers.csv'));
  }finally{files.close();}
  assert.equal(await get('question').inputValue(),'My own description.');
  await get('fresh').tap();
  const question=await get('question').inputValue();
  const fixed=await get('reference').inputValue();
  assert.match(fixed,/B \(test\), control starts at 33/u);
  assert.doesNotMatch(fixed,/Private story|Proposal for/u);
  assert.doesNotMatch(question,/Private story|Proposal for|My own description/u);
  await get('brief').locator('button.ws-main').tap();
  await page.waitForURL(u=>u.pathname.endsWith('/workspace')&&!u.search);
  assert.equal(await page.locator('#ws-brief').inputValue(),question);
  assert.equal(await page.locator('[data-ws-solo]').getAttribute('data-ws-solo'),'test-engineer');
  assert.equal(await page.locator('[data-reference]').inputValue(),fixed);
  assert.equal(await page.locator('[data-ws-purpose]').inputValue(),'review');
  assert.equal(s.missions.list(p,10).length,1);
  await page.goto(path);
  await get('gap').filter({hasText:'Same frame'}).waitFor();
  await get('cue').fill('32');
  await get('record').locator('..').locator('summary').tap();
  await get('note').fill('The pose reads later.');
  await page.locator('.qt-review summary').tap();
  await get('question').fill('Review just the landing.');
  await page.route('**/decide',route=>route.fulfill({json:{id:'wrong'}}),{times:1});
  await get('save').tap();
  await get('problem').filter({hasText:/Could not confirm/u}).waitFor();
  assert.equal(await get('note').inputValue(),'The pose reads later.');
  assert.equal(await get('question').inputValue(),'Review just the landing.');
  assert.equal(await get('record').getAttribute('data-qt-record'),'');
  assert.ok(await get('saved').isHidden());
  await get('fresh').tap();
  await get('save').tap();
  await page.waitForURL(original+'#creator-decision');
  const askPeer=page.locator('[data-review-peer]').first();
  await askPeer.tap();
  await page.waitForURL(u=>u.searchParams.has('reply'));
  assert.equal(await page.locator('[data-ws-solo]').getAttribute('data-ws-solo'),roleSkill(role).peerId);
  assert.equal(await page.locator('[data-ws-line]:checked').count(),0);
  assert.equal(await page.locator('[data-ws-line]').count(),5);
  assert.equal(await page.locator('#ws-brief').inputValue(),'');
  const saved=book.open(p,id);
  assert.equal(saved.latest.state,'continue');
  assert.match(saved.latest.result,/Test cue 32.*\nThe pose reads later/u);
  assert.deepEqual(saved.plan.need,need);
  assert.deepEqual(errors,[]);
});

test('a frame question validates the range and keeps the clock when you pass on one line',async()=>{
  const role=findSpecialist('controls-designer'),skill=roleSkill(role.id).pin;
  const approved={shape:'frameRequest',role:role.id,shared:'Land on a rooftop.',
    ask:role.name+' · Pick one zero-based frame for the requested action. Range 0 to 47 at 23.976 fps.'};
  const run=(frame,connected=false,patch)=>produceContribution({approved:{...approved,...patch},
    role,skill,work:{roleId:role.id},guides:[],digest:fingerprint,connected,model:fixture(async({format,messages})=>{
      assert.match(JSON.parse(messages[1].content).stage,/0 to 47 at 23\.976 fps/u);
      assert.equal(!!format.properties.frame?.pattern,!connected);
      return respond({...Object.fromEntries(format.required.map(id=>[id,textFor(id)])),frame});
    })});
  for(const value of ['-1','48','2.4','20 ms',null,42,'01','12\n'])await assert.rejects(run(value,true));
  for(const value of ['0','47','Need input']){
    const {answer,data}=await run(value,true);
    const row={state:'completed',answer,shape:approved.shape,result:JSON.stringify(data)};
    const {fields}=readContribution(row);
    assert.equal(fields.frame,(value==='Need input'?value:'Frame '+value)+' · 23.976 fps · 0–47');
    data.contribution.fields.frame='Frame 48 · 23.976 fps · 0–47';
    assert.equal(readContribution({...row,result:JSON.stringify(data),answer:answer.replace(fields.frame,data.contribution.fields.frame)}),null);
  }
  const prior=await run('30');
  const revision={old:prior.data.contribution.fields,field:'frame'};
  const changed=await run('31',false,{revision,shared:prior.answer,ask:'Change to frame 31.'});
  assert.equal(changed.data.contribution.fields.frame,'Frame 31 · 23.976 fps · 0–47');
});

test('ask one specialist for an exact frame or a choice and close the question yourself on a phone',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:30000},async t=>{
  const {s,p,runner,worker,scopeId}=await localCrewHost(t,'board',false,'mission',data=>{
    if(Object.hasOwn(data,'frame'))data.frame='30';
  });
  const book=s.workflows,role='animator',need={type:'frame',frames:48,fps:24};
  const plan={key:'solo',role,brief:'Land.'};
  const write=extra=>book.save(p,{request:randomUUID(),parent:null,plan:{...plan,...extra}});
  for(const invalid of [null,{},'choice',{type:'constructor'},{...need,fps:'24'},{...need,frames:1.5},
    {...need,fps:29.9701},{...need,frames:0},{...need,frames:1000001},{...need,delay:1}])
    assert.throws(()=>write({need:invalid}),{status:400});
  for(const extra of [{teach:true},{keep:[]}])assert.throws(()=>write({need,...extra}),{status:400});
  const {page,errors}=await visit(t,s,p,write({}).id,true);
  const project=page.url().split('/workspace/')[0];
  await page.goto(project+'/workspace?solo='+role);
  const get=k=>page.locator('[data-ws-'+k+']');
  const save=get('solo').locator('button[value=save]');
  await get('purpose').selectOption('frame');
  await page.locator('#ws-brief').fill('Land on 30. Which frame gets control?');
  await page.locator('[data-count]').fill('48');
  assert.equal(await save.isDisabled(),true);
  await page.locator('[data-fps]').fill('24');
  const question=await get('preview').textContent();
  assert.match(question,/0 to 47 at 24 fps/u);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await save.tap();
  await page.waitForURL(/\/workspace\/[a-f0-9-]{36}$/u);
  const id=page.url().split('/').at(-1),reviewDraft=studioWorkReview(s,p,'workflow.'+id);
  assert.deepEqual(book.open(p,id).plan.need,need);
  assert.equal(reviewDraft.question,question);
  assert.deepEqual(reviewDraft.shapes,{[role]:'frameRequest'});
  assert.equal(book.details(p,id).threads.length,0);
  const turn=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
    roleIds:[role],studioWork:reviewDraft.subject,reviewDraft,question},()=>{});
  s.missions.authorize(p,turn,'mission',s.missions.details(p,turn).reviewKey);
  for(let i=0;i<6&&await worker.tick();i++)await runner.stop();
  assert.equal(book.details(p,id).threads[0].tasks[0].contribution.fields.frame,'Frame 30 · 24 fps · 0–47');
  await page.reload();
  const state=page.locator('[data-question-state]');
  assert.match(await state.innerText(),/Open/u);
  const decision=get('decision');
  await decision.locator('select[name=state]').selectOption('complete');
  await decision.locator('textarea').fill('Keep this timing for rehearsal.');
  await get('decide').tap();
  await state.getByText(/Closed by you/u).waitFor();
  await page.getByRole('link',{name:'Edit a copy',exact:true}).tap();
  await page.waitForURL(url=>url.search.length>0);
  await get('size').filter({hasText:/\/ 1600/u}).waitFor();
  assert.equal(await get('purpose').inputValue(),'frame');
  assert.equal(await get('preview').textContent(),question);
  await get('purpose').selectOption('choice');
  await page.locator('#ws-brief').fill('Choose a cue. Shadow or footstep?');
  await save.tap();
  await page.waitForURL(/\/workspace\/[a-f0-9-]{36}$/u);
  const next=page.url().split('/').at(-1);
  const draft=studioWorkReview(s,p,'workflow.'+next);
  assert.equal(draft.shapes[role],'choiceRequest');
  assert.doesNotMatch(draft.question,/Range|Land on|rehearsal/u);
  assert.match(await state.innerText(),/Open/u);
  assert.deepEqual(errors,[]);
});

async function individualRound(t,people,brief='Private question from the owner.',prepare){
  const ctx=await localCrewHost(t,'board',false,'yolo',prepare);
  const {s,p,runner,worker}=ctx;
  const crew=s.workflows.staff.save(p,{kind:'staff',title:'Individual round',people,brief,reviews:[],request:randomUUID()});
  const jobs=s.producer.call.open(p,crew,runner).groups.flatMap(g=>g.jobs);
  const pick=jobs.map(j=>[j.index,j.stamp]);
  s.producer.call.send(p,{kind:'studio-call',crew,pick,request:randomUUID(),online:false},runner);
  for(let i=0;i<people.length*3&&await worker.tick();i++)await runner.stop();
  const heads=s.workflows.desk.heads;
  const {reviews}=heads.board(p,crew);
  const take=reviews.flatMap(r=>r.items.map(i=>i.parts[0].ref));
  assert.equal(take.length,people.length);
  const input={crew,question:'What could we try today?',take};
  return {...ctx,heads,crew,reviews,input};
}

test('a crew comparison on a phone keeps private sources behind and brings independent answers together across departments',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:37000},async t=>{
  const {s,p,runner,worker,packets}=await localCrewHost(t,'board',false,'yolo');
  const options={type:'compare',optionA:'Hold the camera',optionB:'Pan with the actor'};
  const brief='Which view makes it easier to follow the entrance?';
  const first=s.workflows.save(p,{request:randomUUID(),parent:null,
    plan:{key:'solo',role:'animator',brief,need:options}});
  const prior=s.workflows.save(p,{request:randomUUID(),parent:first.id,
    plan:{key:'correct',task:null,stamp:null,text:'Private correction.'}});
  const {page,errors}=await visit(t,s,p,prior.id,true,undefined,runner);
  page.setDefaultTimeout(6500);
  await page.locator('[data-ws-panel]').tap();
  const at=k=>page.locator('[data-sc-'+k+']'),option=k=>page.locator('[data-option="'+k+'"]');
  await at('task').waitFor();
  assert.equal(await at('task').inputValue(),'compare');
  assert.equal(await option('A').inputValue(),options.optionA);
  assert.equal(await at('brief').inputValue(),brief);
  assert.doesNotMatch(await page.locator('body').innerText(),/Private correction/);
  await at('list').fill('Animator\nControls designer\nEditor');
  await at('match').tap();
  assert.match(await at('total').innerText(),/3 people/);
  await option('B').fill('HOLD THE CAMERA');
  assert.ok(await at('save').isDisabled());
  await option('B').fill(options.optionB);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await at('save').tap();
  await page.waitForURL(url=>url.searchParams.has('crew'));
  assert.equal(s.missions.list(p,10).length,0);
  const crew=new URL(page.url()).searchParams.get('crew');
  const data=s.workflows.staff.open(p,crew);
  assert.equal(data.parts.length,3);
  assert.deepEqual(data.options,options);
  const lineup=page.url().split('?')[0];
  const screen=key=>lineup+'?'+key+'='+crew;
  const slot=lineup.replace(/\/lineups$/u,'')+'?stage='+data.parts[0].id+'.1';
  await page.goto(slot);
  assert.equal(await option('B').inputValue(),options.optionB);
  assert.equal(await option('B').getAttribute('readonly'),'');
  const guarded=()=>page.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true})));
  assert.ok(!await guarded());
  await page.locator('#ws-brief').fill('Changed my mind');
  assert.ok(await guarded());
  await page.locator('#ws-brief').fill(brief);
  assert.equal(await page.locator('[data-ws-preview]').textContent(),s.producer.room(p,data.parts[0].id,runner).rows[0].message.question);
  await page.goto(screen('staff'));
  assert.equal(await option('B').inputValue(),options.optionB);
  await page.goto(screen('call'));
  const get=k=>page.locator('[data-dc-'+k+']');
  assert.match(await page.locator('.ws-ab-brief').innerText(),/Pan with the actor/);
  assert.equal(await page.locator('[data-dc-practice]').count(),3);
  assert.ok((await page.locator('[data-dc-practice]').allTextContents()).some(t=>t.includes(roleSkill('animator').purpose)));
  await get('add').tap();
  assert.equal(await page.locator('[data-dc-pick]:checked').count(),3);
  const response=page.waitForResponse(r=>r.url().endsWith('/workspace/produce'));
  await get('send').tap();
  assert.ok((await response).ok());
  for(let n=0;n<18&&await worker.tick();n++)await runner.stop();
  await page.locator('[data-dc-started]').first().waitFor();
  assert.equal(packets.filter(packet=>packet.alternatives).length,3);
  assert.doesNotMatch(JSON.stringify(packets),/Private correction/);
  await page.goto(screen('desk'));
  const pair=page.locator('[data-rc-pair]');
  assert.equal(await pair.count(),3);
  await pair.first().tap();
  await pair.last().tap();
  assert.equal(await page.locator('[data-bd-pick]:checked').count(),4);
  const tests=page.locator('[data-rc-test]');
  await tests.first().tap();
  await tests.last().tap();
  assert.equal(await page.locator('[data-bd-pick]:checked').count(),6);
  assert.ok(await tests.nth(1).isDisabled());
  await tests.first().tap();
  await tests.last().tap();
  await page.locator('[data-rc-next]').tap();
  assert.match(await page.locator('[data-bd-count]').innerText(),/4 of 6/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await pair.first().tap();
  await pair.last().tap();
  await page.goto(screen('leads'));
  await page.locator('[data-lr-task]').selectOption('compare');
  assert.equal(await option('B').inputValue(),options.optionB);
  assert.deepEqual(errors,[]);
});

test('edit round previews original and combined, keeps each contribution and revokes only affected links',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:45000},async t=>{
  const {s,p,runner,worker,scopeId,packets}=await localCrewHost(t,'board',false,'mission');
  const key='animecut',book=s.workflows;
  const {lead,jobs,goal,test:check}=workflows.get(key);
  const {id:source}=book.save(p,{request:randomUUID(),parent:null,
    plan:{key,lead,jobs,goal,test:check,brief:'Private blocking notes.'}});
  const {page,errors}=await visit(t,s,p,source,true,undefined,runner);
  const url=page.url()+'/exposure';
  const at=k=>page.locator('[data-ed="'+k+'"]');
  const v=k=>page.locator('[data-vr="'+k+'"]');
  await page.goto(url);
  await at('open').tap();
  await at('setup').waitFor();
  const leadRole=await at('role').inputValue();
  await at('require').selectOption({label:'Same duration and frame rate'});
  await at('setup').getByText('Invite up to three more people',{exact:true}).tap();
  for(const who of ['animator','editor','producer-coordinator']){
    await at('invite').selectOption(who);
    await at('add').tap();
  }
  assert.ok(await at('invite').isDisabled());
  await at('people').locator('button').last().tap();
  assert.ok(await at('invite').isEnabled());
  const roles=[leadRole,'animator','editor'];
  for(const [i,field] of ['first','second','drawings'].entries()){
    await page.locator('[data-ed-focus="'+roles[i]+'"]').selectOption(field);
  }
  await at('save').tap();
  await page.locator('[data-edit-team]').waitFor();
  const path=page.url(),id=new URL(path).pathname.split('/').at(-1);
  const reviewDraft=studioWorkReview(s,p,'workflow.'+id);
  assert.deepEqual(reviewDraft.crew,roles);
  assert.match(reviewDraft.locked.animator.menu,/Motion burst/);
  assert.doesNotMatch(reviewDraft.locked.animator.menu,/Opening hold/);
  await page.locator('[data-ws-canvas]').tap();
  await page.waitForURL(u=>u.hash==='#independent');
  const turn=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
    roleIds:roles,studioWork:reviewDraft.subject,reviewDraft,question:reviewDraft.question},()=>{});
  s.missions.authorize(p,turn,'mission',s.missions.details(p,turn).reviewKey);
  for(let i=0;i<9&&await worker.tick();i++)await runner.stop();
  assert.equal(packets.length,3);
  assert.doesNotMatch(JSON.stringify([reviewDraft,packets]),/Private blocking notes/);
  const card=book.edits.summary(p,id);
  assert.equal(card.pairs.length,3);
  assert.ok(card.all&&card.people.every(row=>row.receipt));
  const reopen=receipt=>book.edits.restore(p,source,'exposure',id,receipt).reopen;
  const all=reopen(card.all);
  assert.equal(all.kind,'mix');
  assert.deepEqual(all.authors.map(a=>a.author),roles.map(r=>findSpecialist(r).name));
  assert.deepEqual(all.pair.B,{...all.pair.A,first:10,second:10,drawings:5});
  const [first]=card.pairs;
  const duel=reopen(first.compare);
  assert.equal(duel.kind,'compare');
  assert.deepEqual(duel.pair.A,{...all.pair.A,first:10});
  assert.deepEqual(duel.pair.B,{...all.pair.A,second:10});
  const {verify}=await import('../src/exposure/sheets.mjs');
  function saveChoice(settings,choice,request=randomUUID()){
    return book.exposure.save(p,source,{settings,choice,request,facts:verify(key,settings).facts,wire:false,replace:false});
  }
  const choice={kind:'proposal',id,answer:first.compare,side:'A'};
  const request=randomUUID();
  for(const bad of [null,[],{...choice,author:'Mine'},{...choice,id:[id]},{...choice,side:'C'}]){
    assert.throws(()=>saveChoice(duel.pair.A,bad,request),{status:400});
  }
  assert.throws(()=>saveChoice(duel.pair.B,choice,request),{status:409});
  assert.throws(()=>saveChoice(all.pair.A,{...choice,answer:card.all},request),{status:409});
  const chosen=saveChoice(duel.pair.A,choice,request);
  const record=book.choices.card(p,book.open(p,chosen.id));
  assert.deepEqual(record.people.map(r=>r.role),[leadRole]);
  assert.equal(record.side,'A');
  assert.throws(()=>saveChoice(duel.pair.A,{...choice,answer:card.people[0].receipt,side:'B'},request),{status:409});
  assert.throws(()=>book.exposure.save(p,source,{request,settings:duel.pair.A,
    facts:verify(key,duel.pair.A).facts,wire:false,replace:false}),{status:409});
  const duo=reopen(first.mix);
  assert.deepEqual(duo.pair.B,{...all.pair.A,first:10,second:10});
  await page.goto(path);
  const checks=page.locator('[data-edit-team] [data-edit-check]');
  assert.equal(await checks.count(),3);
  assert.match(await checks.first().textContent(),/Opening hold 12 → Opening hold 10/);
  const reviewCheck=checks.nth(1);
  await reviewCheck.locator('summary').tap();
  await reviewCheck.locator('[data-edit-question]').tap();
  assert.equal(await page.locator('[data-correction-editor]').evaluate(el=>el.open),true);
  assert.equal(await page.locator('[data-correction-editor] [data-correct-author]').textContent(),'Animator');
  await page.locator('[data-correct-clear]').tap();
  const action=kind=>page.locator('[data-try-'+kind+']').first();
  await action('pair').tap();
  await v('A').waitFor();
  assert.equal(await v('A').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-combined-edit] [data-checked-result]').count(),2);
  await page.goto(path);
  await action('all').tap();
  await v('B').waitFor();
  assert.equal(await v('B').getAttribute('aria-pressed'),'true');
  assert.equal(await v('rows').locator('tr').count(),3);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await page.locator('[data-rl=save]').tap();
  await page.waitForURL(u=>!u.pathname.endsWith('/exposure'));
  const child=new URL(page.url()).pathname.split('/').at(-1);
  assert.equal(book.open(p,child).parent,source);
  assert.deepEqual(book.exposure.inspect(p,child).saved.settings,all.pair.B);
  const kept=page.locator('[data-kept-choice]');
  await kept.waitFor();
  const people=book.choices.card(p,book.open(p,child)).people;
  assert.deepEqual(people.map(a=>a.role),roles);
  assert.deepEqual(people.map(a=>a.change),all.authors.map(a=>a.pick));
  assert.equal(await kept.locator('a[href*="/team/"]').count(),3);
  assert.doesNotMatch(await kept.innerText(),/Private blocking/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  const task=book.details(p,id).threads[0].tasks.find(row=>row.role===leadRole);
  const correction=book.save(p,{parent:id,request:randomUUID(),
    plan:{key:'correct',task:task.id,stamp:draftStamp(task),text:'Reconsider the opening hold.'}});
  const updated=book.edits.summary(p,id);
  assert.equal(updated.people[0].correction,correction.id);
  assert.deepEqual(saveChoice(duel.pair.A,choice,request),chosen);
  assert.throws(()=>saveChoice(duel.pair.A,choice),{status:409});
  await kept.locator('a[href$="?history=1"]').tap();
  await page.locator('[data-choice-history]').waitFor();
  await v('B').waitFor();
  assert.equal(await v('B').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-rl=credit]').count(),0);
  assert.equal(await v('rows').locator('tr').count(),3);
  assert.deepEqual(book.choices.history(p,book.exposure.inspect(p,child),'exposure').pair,all.pair);
  assert.equal((await page.request.get(url+'?history=1')).status(),404);
  assert.equal((await page.request.get(url+'?history=1&proposal='+id)).status(),400);
  for(const receipt of [card.all,first.compare,first.mix,card.people[0].receipt]){
    assert.throws(()=>reopen(receipt),{status:409});
  }
  assert.equal(updated.pairs.length,1);
  assert.deepEqual(reopen(card.pairs.at(-1).mix).pair.B,{...all.pair.A,second:10,drawings:5});
  assert.deepEqual(book.edits.restore(p,source,'exposure',correction.id,null).baseline.settings,all.pair.A);
  const corrected=path.slice(0,-id.length)+correction.id;
  await page.goto(corrected);
  await page.locator('[data-correction]').waitFor();
  const one=page.locator('[data-correct-one]');
  const only=new URL(await one.getAttribute('href'),url);
  assert.equal(only.searchParams.get('studioWork'),'workflow.'+correction.id+'.J1');
  assert.match(await page.locator('[data-correct-team]').getAttribute('href'),/#independent$/u);
  const again=studioWorkReview(s,p,only.searchParams.get('studioWork'));
  assert.deepEqual(again.crew,[leadRole]);
  assert.deepEqual(again.locked,{[leadRole]:reviewDraft.locked[leadRole]});
  assert.doesNotMatch(again.question,/Motion burst|Drawing budget 7/);
  assert.match(again.question,/Reconsider the opening hold/);
  const ask=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
    roleIds:again.crew,studioWork:again.subject,reviewDraft:again,question:again.question},()=>{});
  s.missions.authorize(p,ask,'mission',s.missions.details(p,ask).reviewKey);
  for(let i=0;i<4&&await worker.tick();i++)await runner.stop();
  await page.reload();
  await action('edit').waitFor();
  const next=book.edits.summary(p,correction.id);
  assert.ok(next.people[0].receipt);
  assert.equal(next.people.filter(row=>row.receipt).length,1);
  assert.ok(book.details(p,correction.id).comparison.prior);
  assert.throws(()=>reopen(card.all),{status:409});
  assert.deepEqual(errors,[]);
});

test('editor proposals let every specialist name an exact change or stop without inventing controls',async()=>{
  const {initial}=await import('../src/exposure/sheets.mjs');
  const {editMenu}=await import('../src/workspace/edit-menu.mjs');
  const {need,actions,variants}=editMenu('animecut',initial('animecut'));
  const allowed=actions.map(action=>action.text);
  const all=[...studioLeadership,...specialistTeams.flatMap(team=>[team.lead,...team.specialists])];
  const brief='Hold the gaze longer without increasing the drawing budget.';
  function run(role,pick,menu=need,choices=[...allowed,'Keep current settings','Need input']){
    const fixed={start:menu.start,menu:menu.menu};
    return produceContribution({role,skill:roleSkill(role.id).pin,work:{roleId:role.id},guides:[],
      approved:{role:role.id,shape:'editRequest',ask:'Suggest one change.',shared:brief,fixed},
      connected:true,digest:fingerprint,model:fixture(async({messages,format})=>{
        const input=JSON.parse(messages[1].content);
        assert.equal(input.specialty.name,role.name);
        assert.equal(input.specialty.example,roleSkill(role.id).check);
        assert.equal(input.current,menu.start);
        assert.deepEqual(input.edits,choices);
        assert.deepEqual(format.properties.pick.enum,choices);
        assert.deepEqual(format.required,['pick','basis','cost','check','handoff']);
        return respond({...Object.fromEntries(format.required.map(k=>[k,textFor(k)])),pick});
      })});
  }
  for(const role of all){
    const {data}=await run(role,allowed[1]);
    assert.deepEqual(data.contribution.held,['start','menu']);
    assert.equal(data.contribution.fields.pick,allowed[1]);
  }
  const editor=findSpecialist('editor');
  for(const pick of ['Keep current settings','Need input']){
    assert.equal((await run(editor,pick)).data.contribution.fields.pick,pick);
  }
  for(const bad of [2,'1','B','Keep','Opening hold 99f',allowed[0]+' ',allowed[0].toLowerCase()]){
    await assert.rejects(run(editor,bad),/distinct draft/);
  }
  const limit=variants.find(row=>row.label.startsWith('longer hold'));
  const options=[...limit.actions.map(row=>row.text),'Need input'];
  assert.ok(!options.includes(allowed[0]));
  for(const pick of [allowed[0],'Keep current settings']){
    await assert.rejects(run(editor,pick,limit.need,options),/distinct draft/);
  }
  await run(editor,options[0],limit.need,options);
});

test('editor proposals let a creator try the exact recommendation on a phone and withdraw it for correction',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:40000},async t=>{
  const {s,p,runner,worker,scopeId,packets}=await localCrewHost(t,'board',false,'mission');
  const key='titlemove',book=s.workflows;
  const {lead,jobs,goal,test:check}=workflows.get(key);
  const {id:source}=book.save(p,{request:randomUUID(),parent:null,
    plan:{key,lead,jobs,goal,test:check,brief:'Hidden studio notes.'}});
  const {page,errors}=await visit(t,s,p,source,true,undefined,runner);
  const url=page.url()+'/exposure';
  const at=k=>page.locator('[data-ed="'+k+'"]');
  const field=k=>page.locator('[data-xs-field="'+k+'"]');
  const v=k=>page.locator('[data-vr="'+k+'"]');
  await page.goto(url);
  await field('text').fill('Mint <b> Orchard');
  await field('first').fill('9');
  await at('open').tap();
  await at('setup').waitFor();
  const role='editor';
  await at('role').selectOption(role);
  await at('goal').fill('Make the title easier to read.');
  await field('first').fill('8');
  assert.ok(await at('setup').isHidden());
  await at('open').tap();
  await at('setup').waitFor();
  assert.equal(await at('role').inputValue(),role);
  assert.equal(await at('goal').inputValue(),'Make the title easier to read.');
  await at('require').selectOption({label:'More reading time, same length'});
  assert.doesNotMatch(await at('menu').innerText(),/Orchard|Total frames/);
  const first=await at('menu').locator('li').first().innerText();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await at('save').tap();
  await page.locator('[data-proposal-card]').waitFor();
  const id=new URL(page.url()).pathname.split('/').at(-1);
  const reviewDraft=studioWorkReview(s,p,'workflow.'+id);
  const turn=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
    roleIds:[role],studioWork:reviewDraft.subject,reviewDraft,question:reviewDraft.question},()=>{});
  s.missions.authorize(p,turn,'mission',s.missions.details(p,turn).reviewKey);
  for(let i=0;i<6&&await worker.tick();i++)await runner.stop();
  assert.doesNotMatch(JSON.stringify([reviewDraft,packets]),/Hidden studio|Orchard/);
  const task=book.details(p,id).threads[0].tasks[0];
  assert.equal(task.contribution.fields.pick,first);
  const proposal=book.edits.summary(p,id);
  assert.ok(proposal.receipt);
  await page.reload();
  const link=page.locator('[data-try-edit]');
  const path=new URL(await link.getAttribute('href'),url);
  assert.equal(path.searchParams.get('answer'),proposal.receipt);
  await link.tap();
  await v('B').waitFor();
  assert.equal(await v('B').getAttribute('aria-pressed'),'true');
  const jump=page.locator('a[href="#rl-preview"]');
  assert.ok((await jump.boundingBox()).y<760);
  await jump.tap();
  assert.ok((await page.locator('#rl-preview').boundingBox()).y<100);
  const opened=book.edits.restore(p,source,'exposure',id,proposal.receipt);
  const {A,B}=opened.reopen.pair;
  assert.ok(A.first>B.first);
  assert.equal(A.total,B.total);
  assert.equal(A.text,'Mint <b> Orchard');
  assert.equal(await field('text').inputValue(),A.text);
  await v('A').tap();
  assert.equal(await field('first').inputValue(),'8');
  assert.ok(await page.locator('[data-rl=credit]').isHidden());
  await v('B').tap();
  assert.equal(await field('first').inputValue(),String(B.first));
  const credit=page.locator('[data-rl=credit]');
  assert.ok(await credit.isVisible()&&await credit.isChecked());
  await page.locator('[data-rl=save]').tap();
  await page.waitForURL(u=>!u.pathname.endsWith('/exposure'));
  const child=new URL(page.url()).pathname.split('/').at(-1);
  assert.equal(book.open(p,child).parent,source);
  assert.deepEqual(book.exposure.inspect(p,child).saved.settings,B);
  const card=book.choices.card(p,book.open(p,child));
  assert.equal(card.side,'B');
  assert.deepEqual(card.people,[{role,name:findSpecialist(role).name,change:first}]);
  assert.doesNotMatch(JSON.stringify(card),/Orchard|Hidden studio/);
  const correction=book.save(p,{parent:id,request:randomUUID(),
    plan:{key:'correct',task:task.id,stamp:draftStamp(task),text:'Try an earlier exit instead.'}});
  assert.equal(book.edits.summary(p,id).correction,correction.id);
  assert.throws(()=>book.edits.restore(p,source,'exposure',id,proposal.receipt),{status:409});
  assert.deepEqual(book.edits.restore(p,source,'exposure',correction.id,null).baseline.settings,A);
  assert.equal((await page.request.get(path.href)).status(),409);
  assert.deepEqual(errors,[]);
});

test('try a direct recommendation on the saved take, keep unshared words local and retire an outdated link',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:40000},async t=>{
  const {s,p,runner,worker,packets}=await localCrewHost(t,'board',false,'yolo',data=>{data.pick='B';});
  const {lead,jobs,goal,test:check}=workflows.get('titlemove');
  const book=s.workflows;
  const source=book.save(p,{request:randomUUID(),parent:null,
    plan:{key:'titlemove',lead,jobs,goal,test:check,brief:'Hidden studio notes.'}});
  const {page,errors}=await visit(t,s,p,source.id,true,undefined,runner);
  const url=page.url()+'/exposure';
  let warnings=0;
  page.on('dialog',d=>{if(d.type()==='beforeunload')warnings++;return d.accept();});
  await page.goto(url);
  const ask=k=>page.locator('[data-ask="'+k+'"]');
  const input=k=>page.locator('[data-xs-field="'+k+'"]');
  const v=k=>page.locator('[data-vr="'+k+'"]');
  await v('start').tap();
  await input('text').fill('Mint <b> Orchard');
  await input('first').fill('9');
  await ask('open').tap();
  await ask('setup').waitFor();
  assert.ok(!await ask('facts').locator('input[value=text]').isChecked());
  assert.doesNotMatch(await ask('B').innerText(),/Orchard/);
  assert.match(await ask('B').innerText(),/Entrance 9/);
  await ask('extra').selectOption('controls-designer');
  assert.equal(await ask('cast').locator('input:checked').count(),3);
  await input('first').fill('8');
  assert.ok(await ask('setup').isHidden());
  await ask('open').tap();
  await ask('save').waitFor();
  assert.match(await ask('B').innerText(),/Entrance 8/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await ask('save').tap();
  await ask('desk').waitFor();
  assert.ok(await page.locator('[data-rl=single]').isHidden());
  const path=new URL(await ask('desk').getAttribute('href'),url);
  const crew=path.searchParams.get('desk');
  const saved=book.staff.open(p,crew);
  assert.doesNotMatch(JSON.stringify(saved),/Hidden studio|Orchard/);
  assert.equal(s.missions.list(p,10).length,0);
  const restored=url+'?pair='+crew;
  await page.goto(restored);
  assert.equal(warnings,0);
  await ask('open').tap();
  const draft='Will a player see this title from the back of the room?';
  await ask('brief').fill(draft);
  await page.locator('[data-rl=reset]').tap();
  assert.equal(await ask('brief').inputValue(),draft);
  await page.goto(path.href);
  assert.equal(warnings,1);
  const people=s.producer.call.open(p,crew,runner).groups.flatMap(g=>g.jobs);
  const pick=people.map(j=>[j.index,j.stamp]);
  assert.equal(pick.length,3);
  s.producer.call.send(p,{kind:'studio-call',crew,pick,request:randomUUID(),online:false},runner);
  for(let n=0;n<12&&await worker.tick();n++)await runner.stop();
  assert.doesNotMatch(JSON.stringify(packets),/Hidden studio|Orchard/);
  await page.reload();
  const links=page.locator('[data-rc-try]');
  await links.first().waitFor();
  assert.equal(await links.count(),3);
  const choice=new URL(await links.first().getAttribute('href'),url);
  assert.equal(await page.locator('[data-checked-result]').count(),3);
  await links.first().tap();
  await v('B').waitFor();
  assert.equal(await v('B').getAttribute('aria-pressed'),'true');
  assert.equal(await input('first').inputValue(),'8');
  assert.equal(await input('text').inputValue(),'Mint <b> Orchard');
  assert.match(await page.locator('[data-checked-result]').innerText(),/Studio check · B/);
  const credit=page.locator('[data-rl=credit]');
  assert.ok(await credit.isVisible()&&await credit.isChecked());
  assert.equal(await page.locator('[data-rl=single]').isVisible(),false);
  await input('first').fill('10');
  assert.match(await page.locator('[data-rc-state]').innerText(),/separate draft/);
  assert.ok(await page.locator('[data-rl=single]').isVisible());
  assert.ok(await credit.isHidden());
  await input('first').fill('8');
  assert.ok(await credit.isVisible());
  await credit.uncheck();
  const save=async()=>{
    await page.locator('[data-rl=save]').tap();
    await page.waitForURL(u=>!u.pathname.endsWith('/exposure'));
    return book.open(p,new URL(page.url()).pathname.split('/').at(-1));
  };
  const independent=await save();
  assert.equal(book.choices.card(p,independent),undefined);
  await page.goto(choice.href);
  await v('B').waitFor();
  await credit.check();
  const linked=await save();
  assert.match(await page.locator('[data-kept-choice]').innerText(),/recommended your version B/);
  assert.equal(book.choices.card(p,linked).kind,'pair');
  assert.equal(book.choices.card(p,linked).people[0].change,undefined);
  await page.goto(path.href);
  await page.locator('[data-rc-recheck]').first().tap();
  const correction=page.locator('[data-ws-correct]');
  await correction.locator('input[name=correction]').fill('The title must wait until the car stops.');
  await correction.locator('[type=submit]').click();
  await page.locator('[data-correction]').waitFor();
  assert.throws(()=>book.comparisons.open(p,source.id,'exposure',crew,choice.searchParams.get('answer')),{status:409});
  assert.equal(book.comparisons.open(p,source.id,'exposure',crew).pair.B.first,8);
  await page.goto(path.href);
  assert.equal(await links.count(),2);
  assert.equal(await page.getByRole('link',{name:/Open correction/}).count(),1);
  assert.deepEqual(errors,[]);
});

test('an A/B crew rejects swapped alternatives and keeps its pair on a handoff',async t=>{
  const {s,p,runner,worker}=await localCrewHost(t,'board',false,'yolo');
  const options={type:'compare',optionA:'Side light',optionB:'Overhead light'};
  const brief='Which makes this movement easier to read?';
  const people=specialistTeams.find(team=>team.lead.id==='technical-art-lead').specialists.slice(0,3).map(r=>r.id);
  const staff=s.workflows.staff;
  const crew=staff.save(p,{kind:'staff',title:'Clarity',brief,options,people,request:randomUUID(),reviews:[]});
  const {id}=staff.open(p,crew).parts[0];
  const current=s.producer.room(p,id,runner);
  const manual={request:randomUUID(),parent:null,stage:{id,position:1,base:null},plan:{key:'solo',role:people[0],brief}};
  assert.throws(()=>s.workflows.save(p,manual),{status:400});
  assert.throws(()=>s.workflows.save(p,{...manual,plan:{...manual.plan,need:{...options,optionA:options.optionB,optionB:options.optionA}}}),{status:400});
  const teams=current.rows.slice(0,2).map(({position,key,stamp})=>({position,stamp,method:'separate',
    ...(position===2&&{after:{position:1,fields:[{role:people[0],field:'basis'}]}})}));
  s.producer.submit(p,{lineup:id,request:randomUUID(),teams},runner);
  for(let n=0;n<16&&await worker.tick();n++)await runner.stop();
  const complete=s.producer.room(p,id,runner);
  assert.ok(complete.rows.slice(0,2).every(row=>row.progress?.done===1));
  const sent=s.workflows.open(p,complete.rows[1].work.id).plan;
  assert.equal(sent.inputs[0].field,'basis');
  assert.deepEqual(sent.need,options);
  const basis=s.workflows.replies(p,id).groups[0].parts.find(f=>f.field==='basis');
  const copy=s.workflows.combine(p,{request:randomUUID(),lineup:id,to:'stage-3',brief,take:[sourceKey(basis)]});
  assert.deepEqual(copy.plan.need,options);
});

test('Lead reviews separate departments, preserve exact excerpts and deliver real independent choice requests',async t=>{
  const people=specialistTeams.find(team=>team.lead.id==='game-systems-lead').specialists.slice(0,7).map(r=>r.id);
  const {s,p,crew,heads,reviews,input,runner,worker,packets}=await individualRound(t,
    [...people,'animator','technical-art-lead','project-lead']);
  const book=s.workflows;
  const other=s.createProject({media:'film',title:'Other',description:'Elsewhere',creator:'Other'});
  const preview=(change={})=>heads.preview(p,{kind:'heads-preview',input:{...input,...change}});
  const {steps,guests,stamp}=preview();
  assert.equal(guests.includes('technical-art-lead'),false);
  assert.ok(guests.includes('game-systems-lead'));
  assert.ok(steps.filter(st=>st.recipient==='Game Systems Lead').length>=2);
  assert.ok(steps.every(st=>st.count<=6&&st.question.length<=1600&&!st.question.includes('Private question')));
  assert.equal(steps.reduce((n,st)=>n+st.count,0),10);
  const material=reviews.find(g=>g.role==='technical-art-lead').items[0].parts;
  assert.throws(()=>preview({take:[material[0].ref,material[1].ref]}),{status:400});
  assert.throws(()=>preview({take:[input.take[0],input.take[0]]}),{status:400});
  assert.throws(()=>preview({take:['0'.repeat(64)]}),{status:409});
  assert.throws(()=>heads.board(other,crew),{status:404});
  const body={kind:'heads-save',guests,stamp,input,request:randomUUID()};
  assert.throws(()=>heads.save(p,{...body,guests:[]}),{status:409});
  assert.throws(()=>heads.save(p,{...body,input:{...input,question:'Another request?'}}),{status:409});
  const before=s.missions.list(p,36).length;
  const receipt=heads.save(p,body),lineup=receipt.id;
  assert.deepEqual(heads.save(p,body),receipt);
  assert.throws(()=>heads.save(p,{...body,stamp:'changed'}),{status:409});
  assert.equal(s.missions.list(p,36).length,before);
  assert.equal(heads.board(p,crew).recent[0].id,lineup);
  assert.equal(heads.parent(p,lineup).id,crew);
  const room=s.producer.room(p,lineup,runner);
  assert.equal(room.rows.length,steps.length);
  for(const [i,row] of room.rows.entries()){
    const {plan,message}=row;
    assert.equal(plan.need.type,'choice');
    assert.equal(message.question,steps[i].question);
    assert.equal(plan.inputs.length,steps[i].count);
    const group=reviews.find(r=>r.role===plan.jobs[0][0]);
    assert.ok(plan.inputs.every(f=>group.items.some(item=>item.parts[0].source.task===f.task&&item.parts[0].source.value===f.value)));
    for(const other of reviews.filter(r=>r!==group))for(const a of other.items)
      assert.ok(!plan.inputs.some(f=>f.task===a.parts[0].source.task));
  }
  const teams=room.rows.map(({position,stamp})=>({position,stamp,method:'separate'}));
  packets.length=0;
  s.producer.submit(p,{request:randomUUID(),lineup,teams},runner);
  for(let i=0;i<18&&await worker.tick();i++)await runner.stop();
  assert.ok(!JSON.stringify(packets).includes('Private question'));
  assert.ok(packets.length>=steps.length);
  for(const row of room.rows){
    const response=book.details(p,row.work.id).threads[0].tasks[0];
    assert.equal(response.contribution?.shape,'choiceRequest');
    assert.ok(response.contribution.fields.pick);
  }
  assert.deepEqual(heads.save(p,body),receipt);
  assert.equal(heads.board(p,crew).reviews.flatMap(g=>g.items).length,10);
});

test('A/B lead reviews keep each reason beside the choice in independent requests and the Producer handoff',async t=>{
  const people=specialistTeams.slice(0,5).map(team=>team.specialists[0].id);
  const {s,p,heads,input,runner,worker,packets}=await individualRound(t,people);
  const options={type:'compare',optionA:'Keep the player in control',optionB:'Cut to a close-up'};
  const ask={...input,compare:true,options};
  const preview=(patch={})=>heads.preview(p,{kind:'heads-preview',input:{...ask,...patch}});
  for(const bad of [null,{},'A',{type:'choice'},{...options,optionA:options.optionB},{...options,role:'editor'}])
    assert.throws(()=>preview({options:bad}),{status:400});
  const {stamp,steps,compare,guests}=preview();
  assert.equal(steps.length,5);
  assert.equal(compare.at(-1).role,'main-studio-agent');
  assert.ok(steps.every(({question})=>question.includes(options.optionA)&&question.includes(options.optionB)));
  const refs=compare.flatMap(t=>t.sources.filter(r=>r.position<=steps.length));
  for(const i of steps.keys()){
    const from=refs.filter(f=>f.position===i+1);
    assert.deepEqual(from.map(f=>f.field),['pick','basis']);
    assert.ok(compare.some(row=>from.every(f=>row.sources.includes(f))));
  }
  const body={kind:'heads-save',guests,stamp,input:ask,request:randomUUID()};
  assert.throws(()=>heads.save(p,{...body,input:{...ask,options:{...options,optionB:'Something else'}}}),{status:409});
  const {id}=heads.save(p,body);
  assert.throws(()=>heads.save(p,{...body,input:{...ask,options:{...options,optionA:'Changed'}}}),{status:409});
  const room=()=>s.producer.room(p,id,runner);
  const pending=room();
  assert.deepEqual(pending.advice?.compare,compare);
  const teams=pending.rows.map(({position,stamp})=>{
    const next=compare.find(r=>r.position===position);
    return {position,stamp,method:'separate',...(next&&{after:{sources:next.sources}})};
  });
  assert.equal(s.producer.submit(p,{request:randomUUID(),lineup:id,teams},runner).created.length,5);
  for(let i=0;i<teams.length*4&&await worker.tick();i++)await runner.stop();
  const complete=room();
  assert.ok(complete.rows.every(r=>r.progress?.done===1));
  const leads=packets.filter(packet=>packet.alternatives);
  assert.equal(leads.length,steps.length);
  for(const packet of leads){
    assert.deepEqual(packet.alternatives,{A:options.optionA,B:options.optionB});
    assert.doesNotMatch(JSON.stringify(packet),/Private question/);
  }
  for(const {position,sources} of compare){
    const receiver=complete.rows[position-1];
    const incoming=s.workflows.open(p,receiver.work.id).plan.inputs;
    assert.deepEqual(incoming.map(f=>[f.source.position,f.field]),sources.map(f=>[f.position,f.field]));
    assert.ok(incoming.filter(f=>f.field==='pick').every(f=>f.value==='A · '+options.optionA));
  }
  const comparePackets=packets.filter(packet=>packet.stage?.includes('weigh each reason'));
  assert.equal(comparePackets.length,compare.length);
});

test('A/B lead review on a phone protects typed options, invalidates consent and omits hidden alternatives',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:34000},async t=>{
  const answers=['B','Need input'];
  const {s,p,crew,runner,worker}=await individualRound(t,['animator','controls-designer'],undefined,data=>{
    if(data.pick==='A')data.pick=answers.shift();
  });
  const {page,errors}=await visit(t,s,p,'lineups?leads='+crew,true,undefined,runner);
  const get=k=>page.locator('[data-lr-'+k+']');
  const option=k=>page.locator('[data-option="'+k+'"]');
  await get('task').selectOption('compare');
  await option('A').fill('Quick start');
  await get('task').selectOption('');
  assert.ok(await page.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true}))));
  await get('all').tap();
  await get('preview').tap();
  await get('review').waitFor();
  assert.doesNotMatch(await get('cards').innerText(),/Quick start/);
  await get('task').selectOption('compare');
  assert.ok(await get('preview').isDisabled());
  await option('B').fill('Quick start');
  assert.ok(await get('preview').isDisabled());
  await option('B').fill('Long opening');
  await get('compare').check();
  await get('preview').tap();
  await get('review').waitFor();
  assert.match(await get('cards').innerText(),/Quick start/);
  assert.match(await get('cards').innerText(),/Reason/);
  await get('accept').check();
  await option('A').fill('Open on a jump');
  assert.ok(await get('review').isHidden());
  assert.ok(!await get('accept').isChecked());
  await get('preview').tap();
  await get('review').waitFor();
  await get('accept').check();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await get('save').tap();
  await page.waitForURL(url=>url.searchParams.has('room'));
  const id=new URL(page.url()).searchParams.get('room');
  const pending=s.producer.room(p,id,runner);
  assert.ok(pending.advice?.compare);
  assert.ok(pending.rows.slice(0,2).every(row=>row.plan.need.optionA==='Open on a jump'));
  const teams=pending.rows.slice(0,2).map(({position,stamp})=>({position,stamp,method:'separate'}));
  s.producer.submit(p,{request:randomUUID(),lineup:id,teams},runner);
  for(let i=0;i<8&&await worker.tick();i++)await runner.stop();
  await page.goto(new URL('?replies='+id,page.url()).href);
  const rc=k=>page.locator('[data-rc-'+k+']');
  assert.equal(await rc('options').count(),1);
  assert.match(await rc('options').innerText(),/2 replies · 2 people/);
  assert.match(await rc('options').innerText(),/Open on a jump/);
  assert.match(await rc('options').innerText(),/Need input/);
  assert.equal(await rc('options').locator('.rc-ab-columns>div').first().locator('li').count(),0);
  assert.equal(await rc('options').locator('.rc-ab-columns>div').last().locator('li').count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await rc('pair').first().tap();
  assert.equal(await rc('pair').first().getAttribute('aria-pressed'),'true');
  assert.equal(await rc('check').evaluateAll(nodes=>nodes.filter(n=>n.checked).length),2);
  await rc('next').tap();
  await rc('chosen').locator('button').first().tap();
  assert.equal(await rc('pair').first().getAttribute('aria-pressed'),'mixed');
  await rc('pair').first().tap();
  await rc('pair').last().tap();
  assert.match(await rc('summary').innerText(),/4 of 6/);
  await rc('pair').first().tap();
  assert.match(await rc('summary').innerText(),/2 of 6/);
  await rc('clear').tap();
  assert.equal(await rc('pair').last().getAttribute('aria-pressed'),'false');
  await rc('test').first().tap();
  assert.match(await rc('chosen').innerText(),/How to test it/);
  assert.equal(await rc('pair').first().getAttribute('aria-pressed'),'false');
  await rc('clear').tap();
  await page.setViewportSize({width:1280,height:850});
  const widths=await rc('options').locator('.rc-ab-columns h3').evaluateAll(nodes=>nodes.map(n=>n.clientWidth));
  assert.ok(await rc('options').locator('.rc-ab-columns li').evaluate(el=>el.clientWidth>340));
  assert.deepEqual(await rc('choice').allTextContents(),['Option B','Needs input']);
  assert.ok(widths.length===2&&widths.every(w=>w>340));
  const stale=new URL(await rc('recheck').first().getAttribute('href'),page.url());
  stale.hash=stale.hash.slice(0,-64)+'f'.repeat(64);
  const home=page.url();
  await page.goto(stale.href);
  await page.getByText(/That exact answer/).waitFor();
  assert.ok(await page.locator('[data-correct-private]').isHidden());
  await page.goto(home);
  await rc('recheck').first().click();
  const correction=page.locator('[data-ws-correct]');
  await correction.waitFor();
  assert.match(await correction.locator('[data-correct-quote]').textContent(),/Long opening/);
  assert.equal(await page.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true}))),true);
  await correction.locator('input[name=correction]').fill('The opening must allow steering on the first frame.');
  await correction.locator('[type=submit]').click();
  await page.locator('[data-correction]').waitFor();
  const revised=s.workflows.open(p,new URL(page.url()).pathname.split('/').at(-1));
  assert.equal(revised.plan.need.optionA,'Open on a jump');
  assert.equal(revised.plan.need.optionB,'Long opening');
  assert.ok(revised.plan.correction.task);
  assert.deepEqual(errors,[]);
});

test('a large review can bring each selected recommendation back to one Main studio agent in separate complete requests',async t=>{
  const people=specialistTeams.slice(0,9).map(team=>team.specialists[0].id);
  const {s,p,crew,heads,runner,worker,input,packets}=await individualRound(t,people);
  const ask={...input,compare:true};
  const preview=(patch={})=>heads.preview(p,{kind:'heads-preview',input:{...ask,...patch}});
  assert.throws(()=>preview({take:[ask.take[0]]}),{status:400});
  const {steps,guests,stamp,compare}=preview();
  for(const question of ['Do not involve the Producer.','Never share this with the Producer.','Don’t send it to the Producer.'])
    assert.throws(()=>preview({question}),{status:400});
  assert.equal(steps.length,people.length);
  const main='main-studio-agent',producer='producer-coordinator';
  assert.equal(compare.at(-1).role,main);
  assert.ok(compare.slice(0,-1).every(row=>row.role===producer));
  assert.ok(guests.includes(producer)&&guests.includes(main));
  const all=compare.flatMap(t=>t.sources.map(s=>s.position));
  assert.deepEqual(all.sort((a,b)=>a-b),Array.from({length:steps.length+compare.length-1},(_,n)=>n+1));
  assert.ok(compare.every(row=>row.sources.length>=2&&row.sources.length<=6&&
    row.sources.every(r=>r.position<row.position&&['scope','pick'].includes(r.field))));
  const body={kind:'heads-save',guests,stamp,input:ask,request:randomUUID()};
  assert.throws(()=>heads.save(p,{...body,input}),{status:409});
  assert.throws(()=>heads.save(p,{...body,guests:guests.filter(id=>id!==main)}),{status:409});
  const {id}=heads.save(p,body);
  assert.equal(heads.save(p,body).id,id);
  assert.equal(heads.parent(p,id).id,crew);
  const room=()=>s.producer.room(p,id,runner);
  const pending=room();
  assert.deepEqual(pending.advice?.compare,compare);
  assert.equal(pending.rows.length,steps.length+compare.length);
  const teams=pending.rows.map(({position,stamp})=>{
    const next=compare.find(r=>r.position===position);
    return {position,stamp,method:'separate',...(next&&{after:{sources:next.sources}})};
  });
  const request={request:randomUUID(),lineup:id,teams};
  const sent=s.producer.submit(p,request,runner);
  assert.equal(sent.created.length,steps.length);
  assert.ok(!room().advice?.compare);
  assert.ok(room().rows.slice(steps.length).every(row=>row.transfer&&!row.work));
  for(let i=0;i<teams.length*4&&await worker.tick();i++)await runner.stop();
  const complete=room();
  assert.ok(complete.rows.every(r=>r.progress?.done===1));
  for(const {position,sources} of compare){
    const receiver=complete.rows[position-1];
    const incoming=s.workflows.open(p,receiver.work.id).plan.inputs;
    assert.deepEqual(incoming.map(f=>[f.source.position,f.field,f.mission]),
      sources.map(r=>[r.position,r.field,complete.rows[r.position-1].progress.id]));
  }
  const packet=packets.at(-1);
  assert.equal(packet.creatorBrief,ask.question);
  assert.match(packet.stage,/Combine compatible recommendations/);
  assert.match(packet.fields.intent,/stands on its own/);
  const requests=packets.filter(r=>r.creatorBrief===ask.question&&r.fields.pick);
  assert.equal(requests.length,steps.length);
  assert.ok(requests.every(r=>r.fields.pick.includes('see this sentence alone')));
  assert.doesNotMatch(JSON.stringify(packet),/Private question|Private evidence/);
  assert.equal(heads.save(p,body).id,id);
});

test('touch preview connects the exact lead recommendations and lets the creator undo them before queueing',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:34000},async t=>{
  const {s,p,crew,runner}=await individualRound(t,['animator','controls-designer','editor']);
  const {page,errors}=await visit(t,s,p,'lineups?leads='+crew,true,undefined,runner);
  const field=k=>page.locator('[data-lr-'+k+']'),room=k=>page.locator('[data-pr-'+k+']');
  await field('all').tap();
  await field('compare').check();
  await field('preview').tap();
  await field('review').waitFor();
  assert.match(await field('cards').innerText(),/Producer · Guest · Compare recommendations/);
  const chosen=await field('question').inputValue();
  await page.locator('[data-lr-ask] summary').tap();
  await field('copy').tap();
  assert.equal(await field('question').inputValue(),'Private question from the owner.');
  assert.ok(await field('review').isHidden());
  await field('copy').tap();
  assert.equal(await field('question').inputValue(),chosen);
  await field('preview').tap();
  await field('review').waitFor();
  assert.ok(await field('save').isDisabled());
  await field('accept').check();
  await field('compare').uncheck();
  assert.ok(await field('review').isHidden());
  await field('compare').check();
  await field('preview').tap();
  await field('review').waitFor();
  assert.ok(!await field('accept').isChecked());
  await field('accept').check();
  await field('save').tap();
  await room('comparison').waitFor();
  await room('clear').waitFor();
  assert.equal(await page.locator('[data-pr-pick]:checked').count(),4);
  assert.equal(await room('after').last().inputValue(),'several');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await room('clear').tap();
  assert.equal(await page.locator('[data-pr-pick]:checked').count(),0);
  await room('combine').tap();
  assert.equal(s.missions.list(p,36).length,3);
  const id=new URL(page.url()).searchParams.get('room');
  const route=s.producer.room(p,id,runner).advice.compare;
  const fields=await room('field').evaluateAll(nodes=>nodes.filter(n=>n.value).map(n=>JSON.parse(n.value)));
  assert.deepEqual(fields,route[0].sources);
  const response=page.waitForResponse(r=>r.url().endsWith('/workspace/produce'));
  await room('send').tap();
  assert.ok((await response).ok());
  const after=s.producer.room(p,id,runner);
  await room('watch').waitFor();
  await page.close();
  assert.ok(after.rows.at(-1).transfer&&!after.rows.at(-1).work);
  assert.equal(s.missions.list(p,36).length,6);
  assert.deepEqual(errors,[]);
});

test('open an older team on a phone, follow its finished replies and check a lead review',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:34000},async t=>{
  const {s,p,crew,heads,input,runner,worker}=await individualRound(t,['animator','controls-designer','editor']);
  const {staff}=s.workflows;
  for(let n=0;n<12;n++)staff.save(p,{kind:'staff',title:'Other '+n,brief:'Do not share.',people:['game-writer'],reviews:[],request:randomUUID()});
  const {page,errors}=await visit(t,s,p,'lineups?crews=1',true,undefined,runner);
  const get=k=>page.locator('[data-ch-'+k+']');
  const links=get('results').locator('li a');
  await get('more').tap();
  await links.nth(12).waitFor();
  assert.equal(await links.count(),13);
  await get('input').fill('animator');
  await get('state').getByText('Showing 1',{exact:true}).waitFor();
  assert.equal(await links.count(),1);
  assert.ok(!page.url().includes('animator'));
  assert.ok(!(await page.content()).includes('Private question'));
  await links.first().tap();
  await get('progress').waitFor();
  assert.match(await get('progress').innerText(),/3 Replies ready/);
  assert.equal(await get('next').getAttribute('href'),'/studio/projects/'+p+'/workspace/lineups?desk='+crew);
  const tools=page.getByRole('button',{name:'Workspace links'});
  await tools.tap();
  const menu=page.getByRole('navigation',{name:'Project workspace'});
  await menu.waitFor();
  await menu.locator('a').first().press('Escape');
  assert.ok(await menu.isHidden());
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  const {guests,stamp}=heads.preview(p,{kind:'heads-preview',input});
  const {id}=heads.save(p,{kind:'heads-save',input,guests,stamp,request:randomUUID()});
  await page.reload();
  assert.equal(await get('next').getAttribute('href'),'/studio/projects/'+p+'/workspace/lineups?room='+id);
  const teams=s.producer.room(p,id,runner).rows.map(({position,stamp})=>({position,stamp,method:'separate'}));
  s.producer.submit(p,{request:randomUUID(),lineup:id,teams},runner);
  for(let i=0;i<18&&await worker.tick();i++)await runner.stop();
  await page.getByText('Refresh status',{exact:true}).tap();
  await get('next').getByText('Read lead replies').waitFor();
  await get('next').tap();
  await page.waitForURL('**/lineups?replies='+id);
  assert.deepEqual(errors,[]);
});

test('Lead reviews on a phone invite named guests only after preview and return to the same Producer room',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:34000},async t=>{
  const {s,p,crew}=await individualRound(t,['animator','controls-designer']);
  const {page,errors}=await visit(t,s,p,'lineups?desk='+crew,true);
  await page.locator('a[href="?leads='+crew+'"]').tap();
  const get=k=>page.locator('[data-lr-'+k+']');
  await get('all').tap();
  const guarded=()=>page.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true})));
  assert.ok(await guarded());
  await get('clear').tap();
  assert.ok(!await guarded());
  await get('question').fill('Which details matter most for the opening?');
  assert.ok(await guarded());
  await get('all').tap();
  await get('choice').first().selectOption({index:2});
  await get('preview').tap();
  await get('review').waitFor();
  assert.equal(await get('cards').locator('article').count(),2);
  assert.doesNotMatch(await get('cards').textContent(),/Private question/);
  assert.ok(await get('save').isDisabled());
  await get('accept').check();
  await get('choice').first().selectOption('');
  assert.ok(await get('review').isHidden());
  assert.ok(!await get('accept').isChecked());
  await get('preview').tap();
  await get('accept').check();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  const calls=[];
  await page.route('**/workspace/lineups',async route=>{
    const response=await route.fetch();
    calls.push(await response.json());
    await route.fulfill(calls.length===1?{response,json:{}}:{response});
  });
  await get('save').tap();
  await get('error').waitFor();
  await get('save').tap();
  await page.waitForURL('**/lineups?room='+calls[0].id);
  assert.deepEqual(calls[0],calls[1]);
  assert.equal(await page.locator('[data-pr-pick]').count(),1);
  await page.locator('a[href="?leads='+crew+'"]').tap();
  await get('recent').first().waitFor();
  assert.equal(await get('recent').count(),1);
  assert.ok(!await guarded());
  assert.deepEqual(errors,[]);
});

test('Crew desk carries selected fields from different departments into a suggested leadership meeting on a phone',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:35000},async t=>{
  const {s,p,runner,worker}=await localCrewHost(t,'board',false,'yolo');
  const people=['animator','controls-designer'];
  const start=()=>s.workflows.staff.save(p,{kind:'staff',title:'Two departments',people,
    brief:'Sensitive earlier assignment.',reviews:[],request:randomUUID()});
  const crew=start(),other=start(),book=s.workflows;
  const root=book.desk.open(p,crew);
  assert.ok(root.groups.every(g=>g.tasks.every(t=>t.state==='unstarted')));
  for(const {id} of root.crew.parts){
    const [{position,stamp}]=s.producer.room(p,id,runner).rows;
    s.producer.submit(p,{lineup:id,teams:[{position,stamp,method:'separate'}],request:randomUUID()},runner);
  }
  for(let i=0;i<14&&await worker.tick();i++)await runner.stop();
  const {page,errors}=await visit(t,s,p,'lineups?desk='+crew,true);
  const get=k=>page.locator('[data-bd-'+k+']');
  const selections=page.locator('.bd-answer input');
  assert.equal(await selections.count(),10);
  await get('filter').selectOption('replies');
  for(const summary of await page.locator('[data-bd-task]:visible summary').all())await summary.tap();
  await selections.nth(0).check();
  await selections.nth(5).check();
  await get('question').fill('How should control transfer when the audience takes over?');
  const receive=page.waitForRequest(r=>r.method()==='POST'&&r.url().endsWith('/lineups'));
  await get('preview').tap();
  const {input}=JSON.parse(new URLSearchParams((await receive).postData()).get('data'));
  assert.equal(input.target,null);
  const {stamp,guests,question,target}=book.desk.preview(p,{kind:'desk-preview',input});
  assert.ok(workflows.has(target));
  assert.doesNotMatch(question,/Sensitive earlier/u);
  assert.equal(input.heads.length,2);
  assert.ok(guests.includes('project-lead'));
  await get('result').waitFor();
  assert.ok((await get('title').innerText()).includes(workflows.get(target).title));
  assert.equal(await get('message').innerText(),question);
  assert.ok(await get('save').isDisabled());
  await get('add').check();
  await get('question').fill('Different direction.');
  assert.ok(await get('result').isHidden());
  await get('question').fill(input.brief);
  await get('preview').tap();
  await get('result').waitFor();
  assert.ok(await get('save').isDisabled());
  const attempt=()=>({kind:'desk-save',request:randomUUID(),input,guests,stamp});
  const preview=change=>book.desk.preview(p,{kind:'desk-preview',input:{...input,...change}});
  assert.throws(()=>preview({crew:other}),{status:409});
  assert.throws(()=>preview({take:[input.take[0],input.take[0]]}),{status:400});
  assert.throws(()=>book.desk.send(p,{...attempt(),guests:[]}),{status:409});
  assert.throws(()=>book.desk.send(p,{...attempt(),input:{...input,brief:'Another question.'}}),{status:409});
  assert.equal(book.collaborations.list(p,crew).length,0);
  const all=preview({heads:'all',take:[input.take[0]]});
  assert.equal(all.people.length,17);
  assert.ok(all.question.length<=all.limit);
  await get('add').check();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const sending=page.waitForRequest(r=>r.method()==='POST'&&r.url().endsWith('/lineups'));
  await get('save').tap();
  const sent=JSON.parse(new URLSearchParams((await sending).postData()).get('data'));
  await page.waitForURL(/\/workspace\/[a-f0-9-]{36}$/u);
  const workflow=page.url().split('/').at(-1);
  const {entry,threads}=book.details(p,workflow);
  assert.equal(entry.plan.meeting.target,target);
  assert.equal(new Set(entry.plan.inputs.map(item=>item.source.lineup)).size,2);
  assert.equal(threads.length,0);
  assert.equal(book.desk.send(p,sent),workflow);
  assert.equal(book.collaborations.parent(p,workflow).id,crew);
  assert.equal(studioWorkReview(s,p,'workflow.'+workflow).question,question);
  assert.throws(()=>preview({...input,need:{type:'choice'}}),{status:400});
  const solo={...input,to:'animator',target:null,heads:null};
  const single=preview(solo);
  assert.deepEqual(single.guests,[]);
  const id=book.desk.send(p,{...attempt(),input:solo,guests:[],stamp:single.stamp});
  const forged={...solo,need:{type:'edit',start:'Hold 12 frames.',menu:'1. Opening hold 14f'}};
  assert.throws(()=>preview(forged),{status:400});
  assert.throws(()=>book.desk.send(p,{...attempt(),request:randomUUID(),input:forged,guests:[],stamp:single.stamp}),{status:400});
  assert.equal(book.open(p,id).plan.jobs[0][0],'animator');
  const decide={...solo,need:{type:'choice'}},stampChoice=preview(decide);
  assert.notEqual(stampChoice.stamp,single.stamp);
  assert.match(stampChoice.question,/Recommend one direction/u);
  assert.deepEqual(errors,[]);
});

test('compare two crew replies from a phone and preserve an unrelated handoff draft',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:30000},async t=>{
    const ctx=await playableReplies(t);
    const {s,p,id}=ctx;
    const {page,errors}=await visit(t,s,p,'lineups?replies='+id,true);
    const el=key=>page.locator('[data-rc-'+key+']');
    const choose=async item=>{
      const pop=item.locator('xpath=ancestor::details[1]');
      if(!await pop.evaluate(node=>node.open))await pop.locator('summary').tap();
      await item.check();
      return item.inputValue();
    };
    await el('brief').fill('Private handoff still in progress');
    assert.ok(await el('compare').isDisabled());
    await choose(page.locator('[data-rc-eligible][data-rc-check="1"]').first());
    const other=await choose(page.locator('[data-rc-eligible][data-rc-check="2"]').first());
    await el('compare').tap();
    assert.equal(await el('evidence').locator('p').count(),2);
    await el('target').selectOption(other);
    await el('focus').fill('Does the reaction fit the introduction?');
    assert.equal(await el('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
    await el('close').tap();
    assert.equal(s.missions.critiques.forLineup(p,id).length,0);
    await el('compare').tap();
    assert.equal(await el('target').inputValue(),other);
    const attempts=[];
    await page.route('**/workspace/lineups/review',async route=>{
      attempts.push(route.request().postData());
      if(attempts.length===1){
        const response=await route.fetch();
        assert.equal(response.status(),201);
        await route.fulfill({response,json:{}});
      }else await route.continue();
    });
    await el('submit').tap();
    await el('problem').filter({hasText:'No valid review receipt'}).waitFor();
    assert.ok(await el('submit').isEnabled());
    assert.equal(await el('target').inputValue(),other);
    await el('submit').tap();
    await el('created').waitFor();
    assert.ok(await el('submit').isDisabled());
    assert.equal(attempts.length,2);
    assert.equal(attempts[0],attempts[1]);
    assert.equal(s.missions.critiques.forLineup(p,id).length,1);
    const [review]=s.missions.critiques.forLineup(p,id);
    assert.equal(review.packet.target.split('.')[0],'D2');
    assert.doesNotMatch(JSON.stringify(review.packet),/Private handoff still in progress/);
    assert.equal(review.packet.focus,'Does the reaction fit the introduction?');
    assert.equal(review.workflow,ctx.room().rows[1].work.id);
    await judge(t,{...ctx,mission:review.id});
    const [results]=await Promise.all([page.waitForEvent('popup'),el('created').locator('a').last().tap()]);
    await results.locator('.ws-critique[open] [data-revise]').waitFor();
    assert.equal(await results.locator('[data-reading-text]').count(),3);
    assert.ok(await results.locator('.rc-conclusion').isVisible());
    assert.match(await results.locator('.rc-conclusion').innerText(),/Keep the short name/);
    assert.equal(await results.locator('[data-use-reading]').count(),0);
    await el('close').tap();
    assert.equal(await el('brief').inputValue(),'Private handoff still in progress');
    assert.equal(await page.locator('[data-rc-check]:checked').count(),2);
    assert.deepEqual(errors,[]);
  });

test('a phone plays a crew proposal before creating a character and a landscape visit',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:55000},async t=>{
    const {s,p,id}=await playableReplies(t);
    const {page,errors}=await visit(t,s,p,'lineups?room='+id,true);
    page.setDefaultTimeout(9000);
    const el=key=>page.locator('[data-cr-'+key+']');
    await el('try').tap();
    await page.locator('[data-trip][open]').waitFor();
    const talk=page.locator('[data-reply="talk"]');
    if(await talk.count())await talk.tap();
    await page.waitForFunction(()=>document.querySelector('[data-partner-text]').textContent.includes('parcel'));
    assert.equal(s.npcCards.list(p).length,0);
    await page.locator('[data-tr-exit]').tap();
    await el('review').waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.route('**/workspace/rehearse',async route=>{
      const saved=await route.fetch();
      assert.equal(saved.status(),201);
      await route.fulfill({status:201,json:{}});
    },{times:1});
    await el('save').tap();
    await page.getByText(/could not confirm/).waitFor();
    assert.ok(await el('review').isVisible());
    assert.equal(s.npcCards.list(p).length,1);
    await el('save').tap();
    await page.locator('[data-landscape]:not([inert])').waitFor();
    assert.equal(s.npcCards.list(p).length,1);
    assert.equal(await page.locator('[data-ls-visit]').inputValue(),new URL(page.url()).searchParams.get('visit'));
    assert.deepEqual(errors,[]);
  });

async function mergeFixture(t,mode='mission',roles=['animator','editor','producer-coordinator']){
  const ctx=await localCrewHost(t,'board',false,mode);
  const {s,p,runner,worker}=ctx;
  const lineup=s.workflows.lineups.save(p,{request:randomUUID(),kind:'custom',piece:null,
    title:'Two perspectives',brief:'How do we see a signal?',steps:roles.map(r=>'@'+r)});
  const room=()=>s.producer.room(p,lineup,runner);
  const initial=room();
  const field=(position,i=0)=>{
    const {role,field}=initial.rows[position-1].options[i];
    return {position,role,field};
  };
  const sources=[field(2),field(1)];
  const teams=initial.rows.map(({position,stamp})=>({position,stamp,method:'separate'}));
  const key=randomUUID();
  const submit=(values=sources)=>s.producer.submit(p,{request:key,lineup,
    teams:teams.map((team,i)=>i!==2?team:{...team,after:{sources:values}})},runner);
  const run=async mission=>{
    if(mission)s.missions.authorize(p,mission,'mission',s.missions.details(p,mission).reviewKey);
    for(let i=0;i<18&&await worker.tick();i++)await runner.stop();
  };
  return {...ctx,room,run,submit,field,sources,lineup};
}

test('a Producer waits for every selected team in the same call, then receives the exact fields in creator order',async t=>{
  const {s,p,room,run,submit,sources,field,lineup,packets}=await mergeFixture(t);
  for(const bad of [[],[field(1)],[field(1),field(1,1)],[...sources,field(1)],
    [field(2),field(3)],[field(1),{...field(2),position:0}],[{...field(1),private:'no'},field(2)],
    [field(2),{...field(1),role:'editor'}],[field(2),field(1),field(1,1),field(1,2),field(1,3)]]){
    assert.throws(()=>submit(bad),{status:400});
    assert.equal(s.missions.list(p,10).length,0);
  }
  const result=submit(),[first,second]=result.created;
  assert.equal(result.created.length,2);
  assert.throws(()=>submit([...sources].reverse()),{status:409});
  const steps=()=>s.producer.updates(p,lineup).steps;
  assert.deepEqual(steps()[2].transfer.sources.map(r=>r.mission),[second.mission,first.mission]);
  await run(second.mission);
  assert.equal(steps()[2].transfer.state,'waiting');
  assert.ok(!room().rows[2].work);
  const control=action=>{
    const {batch,stamp}=room().batches[0];
    s.producer.control(p,{action,batch,stamp});
  };
  control('pause');await run(first.mission);
  assert.equal(steps()[2].transfer.state,'paused');
  control('resume');await run();
  const last=steps()[2];
  assert.equal(last.state,'draft');
  assert.deepEqual(last.incoming.sources.map(r=>r.position),[2,1]);
  const next=s.workflows.open(p,last.workflow);
  assert.equal(next.parent,second.workflow);
  assert.deepEqual(next.plan.inputs.map(r=>[r.mission,r.source.workflow,r.field]),
    [[second.mission,second.workflow,sources[0].field],[first.mission,first.workflow,sources[1].field]]);
  assert.deepEqual(submit(),result);
  await run(last.mission);
  for(const input of next.plan.inputs)assert.ok(packets.at(-1).brief.includes(input.author+' · '+input.label+' · '+input.value));
  assert.equal(s.missions.list(p,10).length,3);
});

test('brief hints identify language for review and never treat a fixed direction as an approval',()=>{
  const part={value:'Tap a button. The approved schedule is 2 days. Budget $20.'};
  assert.deepEqual(checkTopics(part,'A story.'),['player input','schedule','spending','approval']);
  assert.deepEqual(checkTopics(part,'Use a gamepad with a budget and a deadline.'),['approval']);
  assert.deepEqual(checkTopics({...part,fixed:true},''),[]);
  assert.deepEqual(checkTopics({value:'Wait for successful input.'},'Watch the motion.'),['player input']);
  assert.deepEqual(checkTopics({value:'After frame 24.'},'Turn at the cut.'),['timing']);
  assert.deepEqual(checkTopics({value:'At 00:01.'},'Hold for 1 second.'),[]);
  assert.deepEqual(checkTopics({...part,sheet:{id:'s'},direction:true},''),[]);
});

test('compare keeps attribution and author direction outside the active lineup and shares only the selected proposal',async t=>{
  const {s,p,run,room,submit,packets}=await mergeFixture(t,'yolo');
  submit();
  await run();
  const original=room().rows[2].work.id;
  const get=()=>s.workflows.open(p,original).plan;
  const plan=get(),[one,two]=plan.inputs.map(sourceKey);
  const direction='Show the response after the signal.';
  const body={request:randomUUID(),parent:original,plan:{key:'review-inputs',drop:[one],direction}};
  const save=(extra={})=>s.workflows.save(p,{...body,...extra});
  const outside=s.createProject({media:'film',title:'Another',creator:'Studio',description:'No crossover.'});
  assert.throws(()=>s.workflows.save(outside,body),{status:404});
  assert.throws(()=>save({stage:{}}),{status:400});
  for(const bad of [{drop:[]},{drop:[one,one]},{direction:true},{direction:'a\nb'},{take:[]},{direction:'a'.repeat(281)}])
    assert.throws(()=>save({plan:{...body.plan,...bad}}),{status:400});
  assert.throws(()=>save({plan:{...body.plan,drop:[two+'.changed']}}),{status:409});
  const fork=save();
  assert.equal(save().id,fork.id);
  assert.throws(()=>save({plan:{...body.plan,drop:[two]}}),{status:409});
  assert.deepEqual(get(),plan);
  assert.equal(fork.parent,original);
  assert.equal(room().rows[2].work.id,original);
  assert.deepEqual(fork.plan.inputs,plan.inputs.slice(1));
  assert.deepEqual(fork.plan.correction,{text:direction});
  assert.equal(s.missions.list(p,10).length,3);
  const omit={key:'review-inputs',drop:[two],direction:''};
  const remove=change=>save({request:randomUUID(),parent:fork.id,plan:{...omit,...change}});
  assert.throws(()=>remove({direction:'Overwrite.'}),{status:400});
  const clean=remove();
  assert.ok(!Object.hasOwn(clean.plan,'inputs'));
  assert.deepEqual(clean.plan.correction,fork.plan.correction);
  const message=studioWorkReview(s,p,'workflow.'+fork.id);
  const mission=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId:s.missions.scope(p).id,requestId:randomUUID(),
    roleIds:message.crew,studioWork:message.subject,reviewDraft:message,question:message.question},()=>{});
  await run();
  const packet=packets.at(-1);
  assert.equal(packet.creatorBrief,plan.brief);
  assert.equal(packet.creatorCorrection,'Creator correction · '+direction);
  assert.ok(packet.brief.includes(plan.inputs[1].value));
  assert.ok(!packet.brief.includes(plan.inputs[0].value));
  for(const id of [original,one,two,mission])assert.ok(!JSON.stringify(packet).includes(id));
});

test('touch comparison saves one copy after a lost receipt and leaves every original reply accessible',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {s,p,run,room,submit,runner}=await mergeFixture(t,'yolo');
  submit();
  await run();
  const original=room().rows[2].work.id;
  const plan=s.workflows.open(p,original).plan;
  const {page,errors}=await visit(t,s,p,original,true,undefined,runner);
  const panel=page.locator('[data-ws-shared]');
  await panel.locator('summary').tap();
  const form=panel.locator('[data-brief-check]');
  const box=form.locator('[data-brief-drop]').first();
  await box.tap();
  await form.locator('[data-brief-undo]').tap();
  assert.equal(await box.isChecked(),false);
  const save=form.locator('[data-brief-save]');
  assert.equal(await save.isDisabled(),true);
  await box.tap();
  await form.locator('[data-brief-direction]').fill('Show a silhouette.');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  let saved;
  await page.route('**/workspace/save',async route=>{
    const result=await route.fetch();
    saved=(await result.json()).id;
    await route.fulfill({json:{}});
  },{times:1});
  await save.tap();
  await form.getByText(/Could not confirm/).waitFor();
  assert.ok(saved&&await box.isChecked());
  await save.tap();
  await page.waitForURL(url=>url.pathname.endsWith('/'+saved));
  assert.equal(s.workflows.open(p,saved).plan.correction.text,'Show a silhouette.');
  assert.deepEqual(s.workflows.open(p,saved).plan.inputs,plan.inputs.slice(1));
  assert.deepEqual(s.workflows.open(p,original).plan,plan);
  assert.equal(s.missions.list(p,10).length,3);
  assert.deepEqual(errors,[]);
});

test('a second source sent back for changes puts the combined request on hold',async t=>{
  const {s,p,submit,room,run}=await mergeFixture(t);
  const {created:[first,second]}=submit();
  await run(first.mission);
  s.workflows.decide(p,first.workflow,{base:null,state:'changes',result:'Change this take.',revisionId:null});
  await run(second.mission);
  assert.equal(room().rows[2].transfer.state,'held');
  assert.equal(s.missions.list(p,10).length,2);
});

test('the same contributor in two steps keeps distinct credit in a combined handoff',async t=>{
  const {s,p,submit,room,run}=await mergeFixture(t,'yolo',['editor','editor','producer-coordinator']);
  const {created:[a,b]}=submit();
  await run();
  const {plan}=s.workflows.open(p,room().rows[2].work.id);
  assert.deepEqual(plan.inputs.map(i=>i.mission),[b.mission,a.mission]);
  assert.equal(new Set(plan.inputs.map(i=>i.task)).size,2);
});

test('a phone can combine fields across two teams without silently dropping an absent source',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:35000},async t=>{
  const {s,p,lineup,sources,run,runner}=await mergeFixture(t,'yolo');
  const {page,errors}=await visit(t,s,p,'lineups?room='+lineup,true,undefined,runner);
  const el=key=>page.locator('[data-pr-'+key+']');
  for(const item of await el('pick').all())await item.check();
  await el('after').last().selectOption('several');
  for(const [i,source] of sources.entries())await el('field').nth(i).selectOption(JSON.stringify(source));
  assert.ok(!await el('send').isDisabled());
  await el('pick').first().uncheck();
  assert.ok(await el('send').isDisabled());
  assert.match(await el('problem').last().innerText(),/removed/);
  await el('pick').first().check();
  assert.ok(!await el('send').isDisabled());
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await el('send').tap();
  await page.getByText('Waiting for steps 2, 1',{exact:true}).waitFor();
  await run();
  await page.reload();
  await page.getByRole('link',{name:'From step 1',exact:true}).waitFor();
  await page.getByRole('link',{name:'From step 2',exact:true}).waitFor();
  assert.deepEqual(errors,[]);
});

async function producer(t,mode='yolo',live=false){
  const {s,p,packets,runner,worker,scopeId}=await localCrewHost(t,'board',live,mode);
  const lineup=s.workflows.lineups.save(p,{kind:'film',piece:null,request:randomUUID(),
    title:'Three connected assignments',brief:'A crossing guard spots a missing signal in a snowstorm.',
    steps:['@dreamer','board','@editor']});
  const room=()=>s.producer.room(p,lineup,runner);
  const initial=room();
  const teams=initial.rows.map(({position,stamp,lead})=>({position,stamp,method:lead?'ordered':'separate'}));
  for(const [n,part] of [[1,initial.rows[0].options[0]],[2,initial.rows[1].options.find(r=>r.label==='Opening shot')]]){
    const {role,field}=part;
    teams[n].after={position:n,fields:[{role,field}]};
  }
  const request={request:randomUUID(),lineup,teams};
  const submit=()=>s.producer.submit(p,request,runner);
  const control=action=>{
    const {batch,stamp}=room().batches[0];
    return s.producer.control(p,{action,batch,stamp});
  };
  const run=async()=>{
    for(let turns=0;turns<36;turns++){
      if(!await worker.tick())return;
      await runner.stop();
    }
    assert.fail('Producer did not settle.');
  };
  return {s,p,scopeId,packets,worker,room,run,submit,control,request};
}

import {suggestConnections,suggestedPasses} from '../src/workspace/connections/suggest.mjs';

test('the producer keeps internal specialist links through a paused cross-team handoff',async t=>{
  const {s,p,room,submit,run,control,request}=await producer(t);
  const {rows}=room();
  const selected=rows[1].connected;
  assert.equal(rows[0].connected,undefined);
  assert.notEqual(rows[1].stamp,selected.stamp);
  request.teams[1].stamp=selected.stamp;
  request.teams[1].method='separate';
  assert.throws(submit,{status:409});
  assert.equal(s.missions.list(p,10).length,0);
  request.teams[1].method='ordered';
  const saved=submit();
  control('pause');
  await run();
  assert.equal(room().rows[1].transfer.state,'paused');
  control('resume');
  await run();
  const finished=room().rows;
  assert.deepEqual(finished.map(r=>r.progress.done),[1,6,1]);
  const board=s.workflows.open(p,finished[1].work.id).plan;
  assert.deepEqual(board.sequence,selected.sequence);
  assert.equal(board.inputs[0].mission,finished[0].progress.id);
  const tasks=s.missions.details(p,finished[1].progress.id).tasks;
  for(const [i,seat] of board.sequence.entries()){
    const {take}=JSON.parse(tasks[i+1].input).canvasQuestion.routing;
    assert.deepEqual(take.map(v=>v.task),
      seat.read.map(v=>tasks[1+board.sequence.findIndex(w=>w.id===v.from)].id));
  }
  assert.equal(s.workflows.open(p,finished[2].work.id).plan.inputs[0].mission,finished[1].progress.id);
  assert.deepEqual(submit(),saved);
});

async function directProduction(t,key='animate',live=false,{brief,keep,followup,connected}={}){
  const {s,p,runner,worker,packets}=await localCrewHost(t,key,live,'yolo');
  const {lead,goal,test:check,jobs}=workflows.get(key);
  const plan={key,lead,goal,test:check,jobs,brief:'A courier gives a silent signal for help. The camera must see the gesture, then the hesitation.'};
  if(brief)plan.brief=brief;
  if(keep)plan.keep=keep;
  if(connected)plan.passes=suggestedPasses(suggestConnections(plan));
  plan.goal+=' Show the change in posture.';
  const prepared={request:randomUUID(),plan};
  const {id,workflow}=s.producer.prepare(p,prepared);
  if(followup)s.workflows.save(p,{request:randomUUID(),parent:null,plan:followup,stage:{id,position:3,base:null}});
  const room=()=>s.producer.room(p,id,runner);
  const {rows,advice}=room();
  const teams=rows.map(({position,lead,stamp},i)=>({position,stamp,method:lead?'ordered':'separate',...(i&&{after:advice.links[i-1]})}));
  const request={request:randomUUID(),lineup:id,teams};
  const receipt=s.producer.submit(p,request,runner);
  assert.equal(receipt.created.length,1);
  for(let count=0;count<40;count++){
    if(!await worker.tick())break;
    await runner.stop();
  }
  assert.deepEqual(s.producer.prepare(p,prepared),{id,workflow});
  assert.deepEqual(s.producer.submit(p,request,runner),receipt);
  const result=room().rows;
  assert.deepEqual(result.map(r=>r.progress?.done??r.transfer?.reason),[1,jobs.length+1,1]);
  const saved=s.workflows.open(p,result[1].work.id);
  assert.notEqual(saved.id,workflow);
  assert.equal(saved.plan.goal,plan.goal);
  assert.deepEqual(saved.plan.jobs,jobs);
  assert.equal(saved.plan.inputs.length,1);
  assert.equal(s.workflows.open(p,workflow).plan.inputs,undefined);
  const reply=s.workflows.open(p,result[2].work.id);
  assert.deepEqual(reply.plan.inputs.map(i=>i.field),advice.links[1].fields.map(i=>i.field));
  assert.equal(reply.parent,saved.id);
  return {s,p,rows:result,packets,saved,reply};
}

test('select a team in the phone lobby, preserve a private rule and start with six credited settings',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:30000},async t=>{
  const {s,p,saved}=await directProduction(t,'online');
  const {page,errors}=await visit(t,s,p,saved.id,true);
  await page.getByText('Set up party play →').tap();
  await page.getByText('Save a new quest and set up play').tap();
  await page.locator('[data-ac-team] summary').first().tap();
  await page.locator('select[name="hold"]').selectOption('45');
  await page.locator('[data-ac-group]').first().tap();
  const selected=page.locator('[data-ac-chosen] a');
  assert.equal(await selected.count(),6);
  assert.ok((await selected.first().getAttribute('href')).startsWith('/studio/projects/'+p+'/missions/'));
  assert.equal(await page.locator('select[name="hold"]').inputValue(),'45');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByText('Start private party').tap();
  await page.waitForURL('**/parties/play/*');
  const room=s.parties.open(p,page.url().split('/').at(-1));
  assert.equal(room.rules.hold,45);
  assert.equal(room.credits.length,6);
  assert.equal(room.workflow,saved.id);
  assert.deepEqual(errors,[]);
});

test('online lead and five specialties direct a playable party and pass receipt semantics to testing',async t=>{
  const {s,p,saved,reply}=await directProduction(t,'online');
  assert.deepEqual(reply.plan.inputs.map(v=>v.field),['record','write']);
  const {runs}=s.parties.source(p,saved.id);
  const entries=runs[0].people.flatMap(v=>v.settings);
  assert.equal(runs[0].people.length,5);
  assert.equal(entries.length,7);
  const data=Object.fromEntries(entries.map(({control,value})=>[control,value]));
  const take=s.parties.starter(p,saved.id,randomUUID());
  assert.equal(s.parties.menu(p,saved.id).rows[0].id,take.id);
  const proposal={workflow:saved.id,data,sources:entries.map(row=>row.token)};
  const make=(id,body)=>s.parties.create(p,take.id,id,data.size,body);
  const id=randomUUID(),room=make(id,proposal);
  assert.equal(room.credits.length,7);
  assert.equal(room.rules.hold,data.hold);
  const changed={...proposal,data:{...data,hold:data.hold===18?45:18}};
  assert.throws(()=>make(id,changed),/different settings/);
  assert.throws(()=>make(randomUUID(),changed),/matching contributor/);
  assert.throws(()=>make(randomUUID(),{...proposal,workflow:null}),/reply changed/);
  assert.throws(()=>s.parties.source(p,reply.id),/shared world/);
  changed.sources=entries.filter(r=>r.control!=='hold').map(r=>r.token);
  assert.equal(make(randomUUID(),changed).credits.length,6);
});

test('five first-person specialists propose an editable course and pass aiming guidance to accessibility QA',async t=>{
  const {s,p,saved,reply}=await directProduction(t,'shooter');
  const {data,crew}=s.levels.view(p,null,saved.id);
  assert.equal(data.genre,'shooter');
  assert.equal(crew.runs[0].people.length,5);
  const entries=crew.runs[0].people.flatMap(person=>person.settings);
  assert.equal(entries.length,9);
  assert.deepEqual(reply.plan.inputs.map(v=>v.field),['sight','camera']);
  const settings={...data,...Object.fromEntries(entries.map(item=>[item.control,item.value]))};
  const body={id:randomUUID(),workflow:saved.id,previous:null,copied:null,sources:entries.map(o=>o.token),data:settings};
  const level=s.levels.save(p,body);
  assert.equal(level.credits.length,9);
  const fov=settings.fov===70?85:70;
  assert.throws(()=>s.levels.save(p,{...body,id:randomUUID(),data:{...settings,fov}}),{status:409});
});

test('the stealth crew can offer nine controls and forward a warning and recovery for playability',async t=>{
  const {s,p,saved,reply}=await directProduction(t,'stealth');
  const {data,crew}=s.levels.view(p,null,saved.id);
  const options=crew.runs[0].people.flatMap(person=>person.settings);
  assert.equal(options.length,9);
  assert.equal(data.genre,'stealth');
  assert.deepEqual(reply.plan.inputs.map(row=>row.field),['alert','recovery']);
  const proposal={...data,...Object.fromEntries(options.map(o=>[o.control,o.value]))};
  const body={id:randomUUID(),workflow:saved.id,previous:null,copied:null,data:proposal,sources:options.map(o=>o.token)};
  const take=s.levels.save(p,body);
  assert.equal(take.credits.length,9);
  const changed=proposal.guards==='One'?'Two':'One';
  assert.throws(()=>s.levels.save(p,{...body,id:randomUUID(),data:{...proposal,guards:changed}}),{status:409});
  const other=s.levels.view(p,null,null).data;
  assert.throws(()=>s.levels.save(p,{...body,id:randomUUID(),sources:[],data:other}),{status:400});
});

test('keep a choice when comparing a group, edit another and save only the actual credits on a phone',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:30000},async t=>{
  const {s,p,saved}=await directProduction(t,'stealth');
  const {page,errors}=await visit(t,s,p,saved.id,true);
  await page.locator('a[href$="/levels?from='+saved.id+'"]').first().tap();
  const ac=key=>page.locator('[data-ac-'+key+']');
  const lv=key=>page.locator('[data-lv-'+key+']');
  await ac('team').locator('summary').first().tap();
  await ac('compare').locator('summary').tap();
  await ac('keep').first().check();
  await ac('group').tap();
  assert.equal(await ac('chosen').locator('a').count(),8);
  await ac('undo').tap();
  assert.equal(await ac('chosen').locator('a').count(),0);
  await ac('preserve').tap();
  assert.ok(await ac('group').isDisabled());
  await ac('allow').tap();
  await ac('group').tap();
  assert.equal(await ac('chosen').locator('a').count(),9);
  await lv('tab="route"').tap();
  const guards=lv('setting="guards"');
  const mine=await guards.inputValue()==='One'?'Two':'One';
  await guards.selectOption(mine);
  const keep=ac('compare').locator('label').filter({hasText:'Keep Patrols'});
  assert.ok(await keep.locator('input').isChecked());
  assert.equal(await keep.locator('[data-ac-current]').textContent(),mine);
  await ac('group').tap();
  assert.equal(await guards.inputValue(),mine);
  assert.equal(await ac('chosen').locator('a').count(),8);
  await page.setViewportSize({width:320,height:788});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  await lv('save').tap();await lv('html').waitFor();
  const record=s.levels.open(p,s.levels.page(p).rows[0].id);
  assert.equal(record.data.guards,mine);assert.equal(record.credits.length,8);
  assert.ok(!record.credits.some(row=>row.control==='guards'));
  assert.equal(await ac('keep').first().isChecked(),false);
  await ac('team').locator('summary').first().tap();
  const {title,...level}=record.data;
  level.pace=level.pace===1?2:1;
  await lv('file').setInputFiles({
    name:'import.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({format:'gamebrain.patrol',version:1,level}))
  });
  await ac('chosen').locator('a').first().waitFor({state:'detached'});
  assert.ok(await ac('compare').locator('label').filter({hasText:'Keep Patrol speed'}).locator('input').isChecked());
  await ac('group').tap();
  assert.equal(await lv('setting="pace"').inputValue(),String(level.pace));
  assert.equal(await ac('chosen').locator('a').count(),8);
  assert.deepEqual(errors,[]);
});

test('a level crew proposes bounded settings without taking over painted tiles or creator edits',async t=>{
  const {s,p,saved,reply}=await directProduction(t,'scroll');
  const level=s.levels.view(p,null,saved.id);
  const options=level.crew.runs[0].people.flatMap(r=>r.settings);
  assert.equal(options.length,9);
  const data={...level.data,...Object.fromEntries(options.map(o=>[o.control,o.value]))};
  const body={id:randomUUID(),workflow:saved.id,previous:null,copied:null,data,sources:options.map(o=>o.token)};
  assert.deepEqual(reply.plan.inputs.map(o=>o.field),['path','forgiveness']);
  const take=s.levels.save(p,body);
  assert.equal(take.credits.length,9);
  assert.throws(()=>s.levels.save(p,{...body,id:randomUUID(),data:{...data,pace:9}}),{status:409});
  assert.deepEqual(s.levels.recent(p,saved.id).map(r=>r.id),[take.id]);
});

test('the exact edited workflow runs between two specialists and retains its earlier version',async t=>{
  const {packets,reply}=await directProduction(t,'board');
  assert.equal(packets.length,8);
  assert.deepEqual(reply.plan.inputs.map(i=>i.label),['Opening shot','Turning shot']);
  assert.match(packets.at(-1).brief,/Proposal from Storyboard Artist · Opening shot/);
  assert.doesNotMatch(packets.at(-1).brief,/Closing shot/);
});

test('live progress keeps keyboard controls on their own handoff batch',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:30000},async t=>{
  const {s,p,runner}=await localCrewHost(t,'board',false,'mission');
  const id=s.workflows.lineups.save(p,{kind:'film',piece:null,request:randomUUID(),title:'Independent units',
    brief:'Try two ways to reveal a clue.',steps:['@dreamer','@editor','@dreamer','@editor']});
  const desk=()=>s.producer.room(p,id,runner);
  for(const i of [0,2]){
    const [a,b]=desk().rows.slice(i);
    const {role,field}=a.options[0];
    s.producer.submit(p,{request:randomUUID(),lineup:id,teams:[
      {position:a.position,stamp:a.stamp,method:'separate'},
      {position:b.position,stamp:b.stamp,method:'separate',after:{position:a.position,fields:[{role,field}]}}
    ]},runner);
  }
  const {page,errors}=await visit(t,s,p,'lineups?room='+id);
  const [left,right]=desk().batches;
  const stop=page.locator('[data-pr-batch="'+right.batch+'"] [data-pr-action=stop]');
  await stop.focus();
  s.producer.control(p,{action:'pause',batch:left.batch,stamp:left.stamp});
  await page.locator('[data-pr-action=resume]').waitFor({timeout:11000});
  assert.ok(await stop.evaluate(b=>b===document.activeElement));
  await page.keyboard.press('Enter');
  await page.locator('[data-pr-batch="'+right.batch+'"]').waitFor({state:'detached'});
  assert.deepEqual(desk().batches.map(b=>[b.batch,b.paused]),[[left.batch,true]]);
  assert.deepEqual(errors,[]);
});

test('the live Producer room follows approved work into the right editor without authorizing the next mission',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:45000},async t=>{
  const {s,p,room,submit,run,packets,request}=await producer(t,'mission');
  const first=submit().created[0].mission;
  const {page,errors}=await visit(t,s,p,'lineups?room='+request.lineup,true);
  const at=k=>page.locator('[data-pr-'+k+']');
  page.setDefaultTimeout(11000);
  const stage=i=>at('stage="'+i+'"');
  const url=page.url().replace('?room=','?watch=');
  const snapshot=async()=>{
    const response=await page.request.get(url);
    assert.equal(response.status(),200);
    const data=await response.json();
    assert.doesNotMatch(JSON.stringify(data),/crossing guard|Proposal for|Private title|Hidden context|specialistWork|digest/iu);
    return data;
  };
  const begin=await snapshot();
  assert.deepEqual(begin.steps.map(r=>r.state||r.transfer.state),['draft','waiting','waiting']);
  assert.equal((await page.request.get(url+'&room='+request.lineup)).status(),400);
  assert.equal((await page.request.get(url.replace(p,s.createProject({media:'game',title:'Elsewhere',
    description:'Private',creator:'Studio'})))).status(),404);
  await at('approve').waitFor();
  const authorize=id=>s.missions.authorize(p,id,'mission',s.missions.details(p,id).reviewKey);
  await at('follow').tap();
  await stage(1).locator('summary').tap();
  authorize(first);await run();
  assert.equal(packets.length,1);
  assert.equal((await snapshot()).steps[1].state,'draft');
  assert.equal(await stage(2).getAttribute('data-pr-transfer'),'waiting');
  await at('follow').tap();
  await stage(2).locator('[data-pr-approve]').waitFor();
  assert.ok(await stage(1).locator('details').evaluate(d=>d.open));
  const middle=room().rows[1];
  assert.equal(middle.progress.state,'draft');
  assert.match(await stage(2).textContent(),/From step 1/);
  assert.equal(await at('editor').count(),1);
  assert.match(await at('batch').locator('strong').innerText(),/steps · 3$/);
  await stage(2).locator('summary').tap();
  authorize(middle.progress.id);
  await run();
  await stage(3).locator('[data-pr-approve]').waitFor();
  const state=await snapshot();
  assert.equal(state.steps[2].incoming.mission,middle.progress.id);
  assert.deepEqual(state.steps[2].incoming.fields,[{author:'Storyboard Artist',label:'Opening shot'}]);
  assert.equal(await at('batch').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  assert.ok(await stage(2).locator('details').evaluate(d=>d.open));
  assert.equal(room().rows[2].progress.state,'draft');
  await stage(2).locator('[data-pr-editor]').tap();
  await page.waitForURL(url.split('lineups?')[0]+middle.work.id+'/make');
  assert.equal(packets.length,7);
  assert.deepEqual(errors,[]);
});

test('an approved chain passes just the credited answer and resumes once from a paused batch',async t=>{
  const {s,p,room,packets,run,submit,control,request}=await producer(t);
  const receipt=submit();
  assert.equal(receipt.created.length,1);
  const {batch,stamp}=room().batches[0];
  assert.deepEqual(control('pause'),{changes:2});
  assert.throws(()=>s.producer.control(p,{action:'resume',stamp,batch}),{status:409});
  assert.deepEqual(submit(),receipt);
  assert.throws(()=>s.producer.submit(p,{...request,teams:request.teams.slice(0,2)},{}),{status:409});
  await run();
  assert.equal(packets.length,1);
  assert.equal(room().rows[1].transfer.state,'paused');
  const first=room().rows[0].work;
  s.workflows.decide(p,first.id,{base:null,state:'continue',result:'Private reason',revisionId:null});
  assert.deepEqual(control('resume'),{changes:2});
  await run();
  const {rows,batches}=room();
  assert.deepEqual(batches,[]);
  assert.deepEqual(rows.map(row=>row.progress?.done),[1,6,1]);
  assert.deepEqual(submit(),receipt);
  assert.equal(s.missions.list(p,10).length,3);
  for(const index of [1,2]){
    const {parent,plan}=s.workflows.open(p,rows[index].work.id);
    assert.equal(parent,rows[index-1].work.id);
    assert.equal(plan.inputs.length,1);
    const input=plan.inputs[0];
    assert.equal(input.mission,rows[index-1].progress.id);
    assert.equal(input.field,index===1?'premise':'setup');
    assert.equal(input.author,index===1?'Dreamer':'Storyboard Artist');
    assert.equal(input.value,textFor(input.field));
  }
  assert.match(packets.at(-1).brief,/Proposal from Storyboard Artist · Opening shot/);
  assert.doesNotMatch(packets.at(-1).brief,/Unexpected premise|Closing shot|Proposal for payoff/);
  assert.doesNotMatch(JSON.stringify(packets),/Private reason|Private title|Hidden context/);
});

test('each connected mission waits for approval and stopping the rest releases its slots',async t=>{
  const {s,p,submit,room,control,packets,run}=await producer(t,'mission');
  const first=submit().created[0].mission;
  await run();
  assert.equal(packets.length,0);
  s.missions.authorize(p,first,'mission',s.missions.details(p,first).reviewKey);
  await run();
  const next=room().rows[1].progress;
  assert.equal(next.state,'draft');
  assert.equal(packets.length,1);
  assert.deepEqual(control('stop'),{changes:1});
  assert.ok(room().rows[2].stamp);
  s.missions.authorize(p,next.id,'mission',s.missions.details(p,next.id).reviewKey);
  await run();
  assert.equal(packets.length,7);
  assert.equal(s.missions.list(p,10).length,2);
});

test('a model switch after selection holds a handoff before any second team is dispatched',async t=>{
  const {s,p,submit,room,control,packets,run}=await producer(t);
  submit();
  control('pause');
  await run();
  s.missions.consultations.changeModel(p,'screenwriter',{provider:'claude',id:'sub-'+'a'.repeat(24),digest:'a'.repeat(64),model:'test'});
  control('resume');
  await run();
  assert.equal(room().rows[1].transfer.state,'held');
  assert.match(room().rows[1].transfer.reason,/provider or model/);
  assert.equal(packets.length,1);
  assert.equal(s.missions.list(p,10).length,1);
  assert.equal(s.workflows.history(p).items.length,1);
  assert.deepEqual(control('stop'),{changes:2});
});

function meetingForTeam(s,p,choices={}){
  const {lead,jobs,goal,test}=workflows.get('characters');
  const plan={key:'characters',brief:'Unpublished motivation',lead,jobs,goal,test};
  const story=s.workflows.save(p,{plan,request:randomUUID(),parent:null}).id;
  const fields={name:'Private character',persona:'Secret intent',canon:'Unpublished lore',greeting:'Welcome back',
    fallback:'Not today',choice:'Repair the hidden bell',return:'The bell rings again',
    trigger:'',reaction:'',interrupt:'',remember:'',forget:'',offline:''};
  const output=s.workflowOutputs.save(p,story,{request:randomUUID(),previous:0,sources:{},fields});
  const base=s.visits.save(p,story,output,{task:'two',after:'guard'});
  const request=randomUUID();
  const assign=()=>s.visits.assign(p,story,output,base,request,'Make the return feel earned.',choices);
  const work=assign();
  assert.equal(assign(),work);
  return {story,output,base,work};
}

test('fixed visit settings stay with the individual NPC contributors and downstream game controls',async t=>{
  const locked={task:'one',after:'follow',gap:'normal',pace:'walk',approach:'manual',
    hello:'guard',refusal:'greet',forget:'interrupt'};
  let item;
  const makeSource=(s,p)=>{
    item=meetingForTeam(s,p,locked);
    return s.workflows.open(p,item.work);
  };
  const {s,p,saved,results}=await exercise(t,{key:'companion',ordered:true,makeSource});
  assert.equal(saved.plan.locks.length,8);
  assert.equal(results.slice(1).flatMap(t=>t.contribution.held).length,8);
  const {story,output,base,work}=item;
  const {selection}=s.visits.open(p,base);
  const source={base,work,keys:[]};
  const runs=s.visits.advice(p,story,output,selection,source).runs;
  const choices=runs.flatMap(r=>r.people.flatMap(person=>person.settings));
  assert.equal(choices.length,8);
  assert.ok(choices.every(c=>c.held&&locked[c.control]===c.value));
  assert.throws(()=>s.visits.assign(p,story,output,base,randomUUID(),'Try',{gap:'too long'}),{status:400});
  assert.throws(()=>s.visits.assign(p,story,output,base,randomUUID(),'Try',{player:'nobody'}),{status:400});
});

test('the NPC team passes actual visit choices and only confirms matching offers on the exact meeting',async t=>{
  let item;
  const makeSource=(s,p)=>{
    item=meetingForTeam(s,p);
    return s.workflows.open(p,item.work);
  };
  const {s,p,results,packets,draft}=await exercise(t,{key:'companion',ordered:true,makeSource});
  const {story,output,base,work}=item;
  assert.deepEqual(results.slice(1).map(t=>t.contribution.shape),
    ['visitGoal','visitResponse','visitMemory','visitGesture','visitControls']);
  for(const text of ['Hidden context','Secret intent','Unpublished lore','Repair the hidden bell','The bell rings again',base,output])
    assert.ok(!JSON.stringify([draft.question,packets]).includes(text));
  const original=s.visits.open(p,base),ticket={base,work,keys:[]};
  const {runs}=s.visits.advice(p,story,output,original.selection,ticket);
  const settings=runs[0].people.flatMap(person=>person.settings);
  assert.equal(settings.length,8);
  ticket.keys=settings.map(row=>row.token);
  const changed={...original.selection,...Object.fromEntries(settings.map(row=>[row.control,row.value]))};
  const approve=()=>s.visits.save(p,story,output,changed,ticket);
  const id=approve();
  assert.equal(approve(),id);
  const take=s.visits.open(p,id);
  assert.equal(take.credits.length,8);
  assert.equal(s.visits.open(p,base).credits.length,0);
  assert.throws(()=>s.visits.save(p,story,output,{...changed,task:'two'},ticket),{status:409});
  assert.throws(()=>s.visits.save(p,story,output,changed,{...ticket,base:id}),{status:404});
  assert.throws(()=>s.visits.save(p,story,output,changed,{...ticket,keys:['fake']}),{status:409});
  assert.throws(()=>s.visits.save(p,story,output,changed,{...ticket,work:story}),{status:404});
  assert.deepEqual(s.visits.desk(p,work).rows.map(r=>r.id),[base]);
  const q=s.createProject({media:'game',title:'Elsewhere',creator:'Studio',description:'Another project'});
  assert.throws(()=>s.visits.desk(q,work),{status:404});
  assert.throws(()=>s.visits.assign(q,story,output,base,randomUUID(),'Reuse'),{status:404});
  const prior={base:id,work:null,keys:ticket.keys.filter(k=>!k.endsWith('.task'))};
  const edit=s.visits.save(p,story,output,{...changed,task:'two'},prior);
  assert.equal(s.visits.open(p,edit).credits.length,7);
  assert.equal(s.visits.open(p,id).credits.length,8);
});

test('a phone creator tries the NPC team, changes one choice and saves a credited visit',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:50000},async t=>{
    const makeSource=(s,p)=>s.workflows.open(p,meetingForTeam(s,p).work);
    const {s,p,saved}=await exercise(t,{key:'companion',ordered:true,makeSource});
    const {page,errors}=await visit(t,s,p,saved.id,true);
    page.setDefaultTimeout(10000);
    await page.locator('[data-visit-review]').tap();
    const task=page.locator('.ag-cast [name=task]');
    const proposal=page.locator('[data-vt-choice][data-control=task]');
    await task.selectOption('one');
    await proposal.tap();
    assert.equal(await task.inputValue(),'none');
    await proposal.tap();
    assert.equal(await task.inputValue(),'one');
    await page.locator('[data-vt-all]').tap();
    await page.locator('[data-vt-try]').tap();
    await page.waitForURL(u=>u.searchParams.has('advice'));
    assert.equal(await page.locator('[data-vt-person]').count(),5);
    assert.equal(await page.locator('[data-vt-count]').innerText(),'8 settings credited');
    assert.equal(await page.locator('[name=task]').inputValue(),'none');
    await page.locator('.ag-cast [name=task]').selectOption('one');
    assert.equal(await page.locator('[data-vt-count]').innerText(),'7 settings credited');
    await page.locator('[data-visit-save]').tap();
    await page.waitForURL(u=>u.searchParams.has('version')&&!u.searchParams.has('crew'));
    const id=new URL(page.url()).searchParams.get('version');
    const take=s.visits.open(p,id);
    assert.equal(take.credits.length,7);
    assert.equal(take.spec.task,'one');
    assert.ok(take.credits.every(row=>row.control!=='task'));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.locator('[data-visit-ask] > summary').tap();
    await page.locator('[name=note]').fill('Let the player decide.');
    await page.locator('[data-vt-locks] summary').tap();
    await page.locator('[data-vt-locks] [name=keep-after]').selectOption('guard');
    const before=page.url();
    const warning=page.waitForEvent('dialog').then(async dialog=>{
      assert.equal(dialog.type(),'beforeunload');await dialog.dismiss();
    });
    await page.locator('.ag-save button[type=submit]').last().tap();
    await warning;
    assert.equal(page.url(),before);
    assert.equal(await page.locator('[name=note]').inputValue(),'Let the player decide.');
    assert.equal(await page.locator('[name=keep-after]').inputValue(),'guard');
    await page.locator('[data-visit-ask] button').tap();
    await page.locator('[data-visit-review]').waitFor();
    const after=new URL(page.url()).pathname.split('/').at(-1);
    assert.equal(s.workflows.open(p,after).plan.visit,id);
    assert.equal(s.workflows.open(p,after).plan.locks[0].value,'Raise guard');
    assert.equal(s.workflows.details(p,after).threads.length,0);
    assert.deepEqual(errors,[]);
  });

async function exercise(t,{makeSource,prepare,key='characters',ordered=false,live=false,replace=false,brief,limit=2,timing,passes,stopAfter,locks}={}){
  const {s,p,packets,runner,worker,scopeId}=await localCrewHost(t,key,live,'mission',prepare);
  const {lead,goal,test,jobs}=workflows.get(key);
  const plan={key,lead,goal,test,...(timing&&{timing}),brief:brief??'A station clerk promised to hold a parcel until midnight. A stranger wants it.',
    jobs:structuredClone(jobs.slice(0,limit))};
  if(replace)plan.jobs[0][1]='Propose an alternate cost for this promise.';
  const original=makeSource?await makeSource(s,p):s.workflows.save(p,{plan,request:randomUUID(),parent:null});
  const linked=passes?s.workflows.save(p,{plan:{key:'sequence',passes},request:randomUUID(),parent:original.id}):original;
  const saved=locks?s.workflows.save(p,{plan:{key:'decisions',values:locks},request:randomUUID(),parent:linked.id}):linked;
  const subject='workflow.'+saved.id;
  s.workflows.decide(p,saved.id,{base:null,state:'continue',result:'Private evidence',revisionId:null});
  const draft=studioWorkReview(s,p,subject);
  const mission=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
    roleIds:draft.crew,...(ordered&&{handoffLead:s.workflows.details(p,saved.id).entry.plan.lead}),studioWork:subject,reviewDraft:draft,question:draft.question},()=>{});
  const record=()=>s.workflows.details(p,saved.id).threads[0].tasks;
  assert.equal(await worker.tick(),false);
  assert.ok(record().every(r=>!r.contribution));
  const m=s.missions.details(p,mission);
  assert.ok(m.tasks.every(j=>j.action==='plan'));
  s.missions.authorize(p,mission,'mission',m.reviewKey);
  for(const task of m.tasks){
    if(stopAfter&&m.tasks.indexOf(task)===stopAfter){
      s.missions.setPaused(p,mission,true);
      assert.equal(await worker.tick(),false);
      s.missions.setPaused(p,mission,false);
    }
    assert.equal(await worker.tick(),true);
    await runner.stop();
    assert.equal(await worker.tick(),true);
    await runner.stop();
    const current=s.missions.details(p,mission).tasks.find(j=>j.id===task.id);
    assert.equal(current.run_state,'completed',current.last_error??current.answer);
  }
  const results=record();
  for(const r of results.slice(ordered?1:0)){
    assert.ok(r.contribution,r.specialist+' missing a delivery');
    assert.ok(r.answer.includes(r.contribution.fields.check));
    if(live)t.diagnostic(r.specialist+' · '+r.answer);
  }
  assert.doesNotMatch(JSON.stringify(packets),/Private evidence|Private title|Hidden context/);
  return {s,p,plan,mission,saved,packets,results,draft,runner,worker,scopeId};
}

test('a private crew field follows one frame of one version through review, reopen and retry',async t=>{
  const {newClip}=await import('../src/cels/model.mjs');
  const {startShot}=await import('../src/multiplane/model.mjs');
  const text='Keep the left paw on the box until the bell.';
  const {s,p,saved}=await exercise(t,{key:'finishcel',locks:[['inbetween-artist','contact',text]]});
  const q=s.createProject({media:'film',creator:'Studio',title:'Elsewhere',description:'Private'});
  const key=randomUUID(),server=createStudioServer({store:s,accessKey:key,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();});
  const origin='http://127.0.0.1:'+server.address().port,path=origin+'/studio/projects/'+p;
  const response=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const cookie=response.headers.get('set-cookie').split(';')[0];
  const send=(input,from=origin)=>fetch(path+'/drawing-notes',{method:'POST',redirect:'manual',
    body:new URLSearchParams({data:JSON.stringify(input)}),headers:{origin:from,cookie,accept:'application/json'}});
  const book=s.drawingNotes;
  for(const type of ['plane','cel']){
    const plane=type==='plane';
    const save=previous=>plane?s.planes.save(p,{request:randomUUID(),previous,shot:startShot()}):
      s.cels.save(p,{id:randomUUID(),workflow:null,previous,clip:newClip()});
    const {id:take,frames}=save(null);
    const visible=book.view(p,type,take,saved.id);
    assert.equal(visible.notes.length,0);
    const card=visible.crew.choices.find(row=>row.text===text);
    assert.equal(card.kind,'Creator wording');
    assert.ok(visible.crew.choices.some(row=>row.kind==='Proposal'));
    const pin={type,take,action:'pin',workflow:saved.id,ref:card.ref,frame:frames-1};
    assert.equal((await send(pin,'https://elsewhere.invalid')).status,403);
    assert.equal((await send({...pin,frame:frames})).status,400);
    assert.equal((await send({...pin,ref:card.ref+'-older'})).status,409);
    assert.throws(()=>book.change(q,pin),{status:404});
    assert.throws(()=>book.change(p,{...pin,text:'Substitute'}),{status:400});
    assert.throws(()=>book.change(p,{...pin,type:plane?'cel':'plane'}),{status:404});
    const result=await send(pin);
    assert.equal(result.status,200);
    const [note]=book.change(p,pin).notes;
    assert.equal(note.text,text);
    assert.equal(note.review,0);
    assert.deepEqual((await result.json()).notes,[note]);
    const next=save(take);
    assert.deepEqual(book.view(p,type,next.id).notes,[]);
    const mark={action:'toggle',type,take,note:note.id,review:0};
    assert.throws(()=>book.change(p,{...mark,take:next.id}),{status:404});
    assert.equal(book.change(p,mark).notes[0].review,1);
    assert.equal(book.change(p,mark).notes[0].review,1);
    assert.equal(book.change(p,{...mark,review:1}).notes[0].review,2);
    assert.throws(()=>book.change(p,mark),{status:409});
    assert.equal(book.view(p,type,take).notes[0].frame,frames-1);
    const picture=plane?s.planes.forPrint(p,take):s.cels.open(p,take);
    assert.ok(!JSON.stringify(picture).includes(text));
  }
});

test('motion instructions keep written durations and cue other actions without inventing a clock',async t=>{
  const brief='Hold the door for half a minute. Watch the hand release.';
  const {packets}=await exercise(t,{key:'acting',brief,limit:5});
  const task=packets.find(packet=>packet.fields?.marker&&packet.fields?.resume);
  assert.ok(task.brief.includes(brief));
  assert.match(task.stage,/Keep supplied times and durations exactly/);
  assert.match(task.stage,/unspecified use the visible action/);
  assert.doesNotMatch(task.stage,/there is no clock/iu);
});

test('the writing team works from an earlier choice and credits only the matching later lines',async t=>{
  const from=randomUUID(),target=randomUUID();
  const decision={from,target,side:'right'};
  const rows=[{id:from,left:target,right:target},{id:target,left:null,right:null}];
  const before={question:'A'.repeat(100),right:{label:'B'.repeat(30)}};
  const later={question:'C'.repeat(100),left:{label:'D'.repeat(30)},right:{label:'E'.repeat(30)}};
  const note='F'.repeat(85);
  assert.equal(payoffBrief(before,'right',later,note).length,420);
  const privateDraft={rows,decision,title:'Private movie',label:'Private label',credits:[],
    memories:[{...decision,question:'',left:'',right:'Private ending'}]};
  function makeSource(s,p){
    return s.workflows.planReturn(p,randomUUID(),'The player trusted a friend. Should they admit it now?',privateDraft,payoffPasses);
  }
  const {s,p,saved,mission,results,packets}=await exercise(t,{key:'payoff',makeSource,ordered:true});
  const writer=payoffTeam(s,p,saved.id);
  assert.equal(new Set(writer.groups[0].items.map(row=>row.role)).size,6);
  assert.equal(writer.draft.memories[0].right,'Private ending');
  assert.doesNotMatch(JSON.stringify(packets),/Private movie|Private ending|Private label/);
  assert.deepEqual(packets.at(-1).handoff.read.map(row=>row.proposal),['question','left','right'].map(textFor));
  const q=results.find(r=>r.role==='game-writer');
  const receipt={id:saved.id,mission,task:q.id,key:'question'};
  const memory={...decision,question:q.contribution.fields.question,left:'',right:''};
  const records=payoffCredits(s,p,[memory],[receipt]);
  assert.equal(records[0].word,memory.question);
  assert.equal(records[0].role,q.role);
  for(const change of [{target:from},{from:target},{side:'left'},{question:'New question?'}])
    assert.throws(()=>payoffCredits(s,p,[{...memory,...change}],[receipt]),{status:409});
  for(const change of [{key:'reason'},{key:'left'},{mission:randomUUID()},{task:randomUUID()}])
    assert.throws(()=>payoffCredits(s,p,[memory],[{...receipt,...change}]),{status:409});
  assert.throws(()=>payoffCredits(s,p,[memory],[receipt,receipt]),{status:409});
});

test('only selected character lines travel to the encounter crew and come back as creator decisions',async t=>{
  const plan=coverage(true);
  const talk={name:'Ada',greeting:'The gallery is closed.',choice:'I will keep watch.',
    fallback:'Confidential refusal.',return:'Private payoff.',gate:'left'};
  const pinned=randomUUID();
  const settings={...firstPlay(plan),talk};
  let record;
  function makeSource(s,p){
    const {take,id}=s.filmStage.firstScene(p,null,{id:randomUUID(),partner:'stand-in',plan});
    record=s.filmStage.open(p,take,id);
    return s.workflows.planStage(p,randomUUID(),'Watch the gallery.\n'+cameraOrder(record,settings),
      {take,scene:id,settings,lines:{return:linePin(settings,'return',pinned)}},insideLinks,[['npc-writer','name',talk.name],['dialogue-specialist','choice',talk.choice]]);
  }
  const {s,p,saved,packets}=await exercise(t,{key:'takeover',makeSource,ordered:true});
  const log=JSON.stringify(packets);
  assert.doesNotMatch(log,/Confidential refusal|Private payoff|gallery is closed/);
  assert.ok(!log.includes(pinned));
  assert.equal(sceneCrew(s,p,record,saved.id).lines.return.version,pinned);
  assert.ok(packets[2].handoff.read.some(f=>f.proposal===talk.name&&f.fixed));
  assert.ok(packets[3].handoff.read.some(f=>f.proposal===talk.choice&&f.fixed));
  const group=sceneCrew(s,p,record,saved.id).groups[0];
  assert.deepEqual(group.items.filter(i=>i.held).map(i=>i.value),[talk.name,talk.choice]);
});

test('the lead for this exact meeting chooses focus without adding events',()=>{
  const crew=encounterJobs.map(([id])=>id);
  const work={roleId:encounterPlan.lead,crew,creatorHandoff:{},canvasSource:{body:'A decision\n'+encounterPlan.goal+'\nTry both.'}};
  const lead=encounterLead(work);
  assert.deepEqual(lead.format.required,crew);
  for(const job of crew)assert.deepEqual(lead.format.properties[job].enum,lead.directions[job]);
  const choices=crew.map((id,i)=>({id,assignment:lead.directions[id][i%2]}));
  lead.validate(choices);
  choices[0].assignment='Invent a festival.';
  assert.throws(()=>lead.validate(choices),/offered directions/);
  for(const change of [{roleId:'film-director'},{crew:crew.slice(1)},{crew:crew.toReversed()},{creatorHandoff:null},
    {canvasSource:{body:'An idea to discuss. '+encounterPlan.goal}},{canvasSource:null}])
    assert.equal(encounterLead({...work,...change}),undefined);
});

test('an encounter crew passes a private promise to the game decision and offers a complete playable meeting',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:420000},async t=>{
  const live=!!process.env.GAMEBRAIN_TEST_IDEA_OPENBOT;
  const plan={...coverage(true),title:'Hidden title'};
  const settings={...firstPlay(plan),name:'Private setting',question:'Hidden question'};
  let record;
  function makeSource(s,p){
    const {take,id}=s.filmStage.firstScene(p,null,{id:randomUUID(),partner:'stand-in',plan});
    record=s.filmStage.open(p,take,id);
    const brief='A boat keeper needs help finding her brother. A visitor can sail or stay. On returning with a promise she lends the signal lamp.\n'+cameraOrder(record,settings);
    return s.workflows.planStage(p,randomUUID(),brief,{take,scene:id,settings},insideLinks,[]);
  }
  const {s,p,saved,mission,results,packets}=await exercise(t,{key:'takeover',makeSource,ordered:true,live});
  const team=sceneCrew(s,p,record,saved.id);
  assert.equal(s.workflows.details(p,saved.id).entry.plan.lead,'narrative-worlds-lead');
  const {items}=team.groups[0];
  assert.equal(items.length,11);
  assert.deepEqual([...new Set(items.map(i=>i.role))],['npc-writer','dialogue-specialist','narrative-systems-designer',
    'gameplay-designer','npc-behavior-engineer','screenwriter']);
  if(!live){
    assert.doesNotMatch(JSON.stringify(packets),/Hidden title|Private setting|Hidden question|Studio partner/);
    assert.equal(Object.keys(packets[0].directions).length,6);
    const reads=n=>packets[n].handoff.read.map(f=>f.proposal);
    assert.deepEqual(reads(2),[textFor('name'),textFor('greeting')]);
    assert.deepEqual(reads(5),[textFor('left'),textFor('right'),textFor('return')]);
    assert.deepEqual(reads(6),[textFor('left'),textFor('right'),results[5].contribution.fields.gate]);
  }
  const next={...structuredClone(settings),talk:{}};
  for(const item of items)(item.slot?next[item.slot]:next)[item.prop]=item.value;
  const claim={id:saved.id,mission,items:items.map(({task,key})=>({task,key}))};
  const crew=castCredits(s,p,record,next,claim);
  assert.throws(()=>castCredits(s,p,record,{...next,talk:{...next.talk,return:'Other words.'}},claim),{status:409});
  assert.throws(()=>castCredits(s,p,record,settings,claim),{status:409});
  const source={id:randomUUID(),settings:next,crew};
  assert.deepEqual(buildTeam(source).groups[0].items.map(i=>i.word),items.map(i=>i.word));
  assert.equal(castCredits(s,p,record,next,{...claim,basis:source.id},source).items.length,11);

  const {page,errors}=await visit(t,s,p,saved.id,true);
  await page.locator('[data-ws-inside]').tap();
  const ui=k=>page.locator('[data-ip-'+k+']');
  const word=k=>page.locator('[data-dialogue="'+k+'"]');
  await ui('all').tap();
  assert.equal(await word('return').inputValue(),next.talk.return);
  assert.equal(await word('gate').inputValue(),next.talk.gate);
  assert.match(await ui('applied').innerText(),/^11 matching/);
  await ui('undo').tap();
  assert.ok(!(await page.locator('[data-edit=speak]').isChecked()));
  await ui('all').tap();
  await word('fallback').fill('I can only tell you where he worked.');
  assert.match(await ui('applied').innerText(),/^10 matching/);
  await ui('save-draft').tap();
  await page.waitForURL(url=>url.searchParams.has('rehearsal'));
  await page.reload();
  assert.match(await ui('applied').innerText(),/^10 matching/);
  assert.equal(await word('fallback').inputValue(),'I can only tell you where he worked.');
  await ui('save-draft').tap();
  await page.waitForFunction(()=>document.querySelector('[data-ip-kept]').textContent.startsWith('Saved v2'));
  if(!live){
    await word('greeting').fill('I lost my brother.');
    await word('return').fill('I hope you find your brother.');
    const question=page.locator('[data-edit=question]');
    await question.fill('Where is your brother?');
    await ui('notes').getByRole('button',{name:'Review question for your brother'}).tap();
    assert.equal(await question.evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd)),'your brother');
    await ui('notes').getByRole('button',{name:'Review return visit for your brother'}).tap();
    assert.equal(await word('return').evaluate(el=>document.activeElement===el),true);
  }
  await ui('department').selectOption('meeting');
  const lock=ui('hold="name"');
  await lock.check();
  await word('name').fill('Nora');
  assert.ok(!await lock.isChecked());
  await lock.check();
  await ui('hold="choice"').check();
  await ui('invite').locator('textarea').fill('The promise must matter after the ferry leaves.');
  await ui('invite').locator('button').tap();
  await page.waitForURL(url=>url.pathname.includes('/workspace/'));
  const proposal=s.workflows.details(p,page.url().split('/').at(-1)).entry.plan;
  assert.equal(proposal.lead,'narrative-worlds-lead');
  assert.deepEqual(proposal.locks.map(r=>r.value),['Nora',next.talk.choice]);
  assert.equal(proposal.inside.settings.talk.fallback,'I can only tell you where he worked.');
  assert.deepEqual(errors,[]);
});

test('a playable decision uses private settings, six distinct handoffs and only matching crew credits',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:60000},async t=>{
  const plan={...coverage(true),title:'Private scene'};
  const settings={...firstPlay(plan),name:'Private scratch',question:'Private choice'};
  let record;
  function makeSource(s,p){
    const {take,id}=s.filmStage.firstScene(p,null,{id:randomUUID(),partner:'stand-in',plan});
    record=s.filmStage.open(p,take,id);
    return s.workflows.planStage(p,randomUUID(),'Two paths.\n'+cameraOrder(record,settings),{take,scene:id,settings},insideLinks);
  }
  const {s,p,saved,mission,results,packets}=await exercise(t,{key:'takeover',makeSource,ordered:true});
  const team=sceneCrew(s,p,record,saved.id);
  assert.equal(team.groups.length,1);
  const {items}=team.groups[0];
  assert.equal(items.length,10);
  assert.equal(new Set(items.map(i=>i.role)).size,6);
  assert.deepEqual([...new Set(items.map(i=>i.role))],results.slice(1).map(r=>r.role));
  assert.doesNotMatch(JSON.stringify(packets),/Private scene|Private scratch|Private choice|Studio partner/);
  assert.deepEqual(packets.at(-1).handoff.read.map(r=>r.proposal),[textFor('left'),textFor('right'),textFor('shift')]);
  assert.throws(()=>sceneCrew(s,p,{...record,id:randomUUID()},saved.id),{status:409});
  const {task,key,value}=items[0];
  const credit={id:saved.id,mission,items:[{task,key}]};
  const proposal={...settings,name:value};
  const earned=castCredits(s,p,record,proposal,credit);
  assert.equal(earned.items[0].role,'film-director');
  const source={id:randomUUID(),settings:proposal,crew:earned};
  const again={...credit,basis:source.id};
  const inherited=buildTeam(source);
  assert.equal(inherited.groups[0].items[0].word,value);
  assert.deepEqual(castCredits(s,p,record,proposal,again,source),{...earned,basis:source.id});
  assert.throws(()=>castCredits(s,p,record,settings,again,source),{status:409});
  assert.throws(()=>castCredits(s,p,record,proposal,{...again,basis:randomUUID()},source),{status:409});
  assert.throws(()=>castCredits(s,p,record,settings,credit),{status:409});
  assert.throws(()=>castCredits(s,p,record,proposal,{...credit,mission:randomUUID()}),{status:409});
  assert.throws(()=>castCredits(s,p,record,proposal,{...credit,items:[{task,key},{task,key}]}),{status:409});
  assert.throws(()=>castCredits(s,p,record,proposal,{...credit,items:[{task,key:'shift'}]}),{status:409});

  const {page,errors}=await visit(t,s,p,saved.id,true);
  await page.locator('[data-ws-inside]').tap();
  const ui=k=>page.locator('[data-ip-'+k+']');
  const name=page.locator('[data-edit=name]');
  await ui('all').tap();
  assert.equal(await name.inputValue(),value);
  await ui('undo').tap();
  assert.equal(await name.inputValue(),settings.name);
  await ui('group-rows').locator('summary').tap();
  await ui('item').first().tap();
  assert.equal(await name.inputValue(),value);
  await name.fill('');
  assert.equal(await ui('undo').isEnabled(),false);
  await name.fill('Own version');
  assert.equal(await ui('item').first().isEnabled(),true);
  assert.equal(await ui('undo').isEnabled(),false);
  const left=page.locator('[data-ip-side=left]');
  await left.locator('[data-field=label]').fill('Guard the pier');
  assert.equal(await left.locator('[data-field=gesture]').inputValue(),'greet');
  await ui('notes').locator('button').tap();
  assert.equal(await left.locator('[data-field=gesture]').inputValue(),'guard');
  assert.equal(await ui('notes').isVisible(),false);
  assert.deepEqual(sceneCrew(s,p,record,saved.id).settings,settings);
  assert.deepEqual(errors,[]);
});

test('a saved take goes to the animation team as reviewed text and comes back for a timed comparison',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:45000},async t=>{
  const {s,p,runner,worker,packets,scopeId}=await localCrewHost(t,'miniature',false,'mission',data=>{
    if('timing' in data)data.timing={open:[1,3],names:['Settle','Drop','Rest']};
  });
  const storageDirectory=await mkdtemp(join(tmpdir(),'gb-timing-'));
  t.after(()=>rm(storageDirectory,{recursive:true,force:true,maxRetries:3}));
  const files=createLibraryFiles({storageDirectory});
  const {empty,pose}=await import('../src/light-table/sequence.mjs');
  const {pack}=await import('../src/light-table/file.mjs');
  const {encodePng}=await import('../src/png.mjs');
  const {page,errors}=await visit(t,s,p,null,true,files);
  const origin=new URL(page.url()).origin,root='/studio/projects/'+p;
  const picture=red=>({width:1,height:1,png:new Blob([encodePng(1,1,Buffer.from([0,red,10,80,255]),4)])});
  const plan={...empty(),fps:24,screen:'square',rows:[pose(0),pose(0),pose(1)]};
  const meta={id:randomUUID(),parent:null,name:'Hidden plate name',workflow:null,mission:null};
  const url=origin+root+'/content/frames/animate';
  const response=await page.request.post(url+'/save',{data:Buffer.from(await pack({plan,pictures:[picture(17),picture(225)]}).arrayBuffer()),
    headers:{origin,'content-type':'application/octet-stream','x-gamebrain-take':encodeURIComponent(JSON.stringify(meta))}});
  assert.equal(response.status(),200);
  const clip=url+'/'+meta.id;
  await page.goto(clip);
  const el=k=>page.locator('[data-'+k+']');
  await el('play-level').waitFor();
  await el('motion-team').locator('summary').first().tap();
  await el('motion-question').fill('Spend longer in the air.');
  await page.waitForFunction(()=>document.querySelector('[data-motion-reading]').textContent.length>0);
  assert.match(await el('motion-reading').textContent(),/2 to 3 .*100%/);
  assert.doesNotMatch(await el('motion-packet').textContent(),/100%/);
  await el('motion-include').check();
  await el('motion-purpose').selectOption('review');
  assert.match(await el('motion-packet').textContent(),/Review this rhythm/);
  await el('motion-purpose').selectOption('alternative');
  await el('motion-step').selectOption('2');
  assert.equal(await el('motion-hold').inputValue(),'2');
  assert.match(await el('motion-right-label').textContent(),/Step 2/);
  await el('motion-hold').fill('');
  await el('hold').fill('3');await el('hold').press('Enter');
  assert.ok(await el('motion-hold').isDisabled());
  await el('undo').tap();
  assert.equal(await el('motion-hold').inputValue(),'');
  assert.ok(await el('motion-plan').isDisabled());
  await el('motion-hold').fill('241');
  assert.ok(await el('motion-plan').isDisabled());
  await el('motion-hold').fill('7');
  assert.match(await el('motion-packet').textContent(),/Keep 24 fps and step 2 at 7 frames/);
  const preview=await el('motion-packet').textContent();
  assert.match(preview,/100%/);assert.match(preview,/2, 2, 2/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const submit={request:randomUUID(),question:'Compare.',timing:'unrelated',reading:'',purpose:'review'};
  assert.equal((await page.request.post(clip+'/brief',{headers:{origin},form:submit})).status(),400);
  const {baseline}=await import('../src/light-table/reading.mjs');
  const plain=baseline(24,[2,2,2],'review');
  for(const fields of [{step:2,hold:3},{step:2},{step:4,hold:1},{step:1,hold:0}])
    assert.equal((await page.request.post(clip+'/brief',{headers:{origin},form:{...submit,timing:plain,...fields}})).status(),400);
  await page.route(clip+'/brief',async route=>{
    const res=await route.fetch();await route.fulfill({response:res,json:{}});
  },{times:1});
  await el('motion-plan').tap();
  await page.waitForFunction(()=>document.querySelector('[data-motion-error]').textContent.includes('verify'));
  await el('motion-plan').tap();
  await el('motion-result').tap();
  await page.waitForURL(/\/workspace\/[a-f0-9-]{36}$/u);
  const id=page.url().split('/').at(-1),book=s.workflows;
  const saved=book.open(p,id);
  assert.equal(saved.version,1);assert.equal(saved.plan.motionTake,meta.id);
  assert.deepEqual(saved.plan.pace,{fps:24,count:3,step:2,hold:7});
  assert.equal(saved.plan.brief,preview);
  assert.deepEqual(book.details(p,id).threads,[]);
  const reviewDraft=studioWorkReview(s,p,'workflow.'+id);
  const turn=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
    roleIds:reviewDraft.crew,handoffLead:saved.plan.lead,studioWork:reviewDraft.subject,
    reviewDraft,question:reviewDraft.question},(task,input)=>runner.validateTask(task,input));
  s.missions.authorize(p,turn,'mission',s.missions.details(p,turn).reviewKey);
  for(let i=0;i<16&&await worker.tick();i++)await runner.stop();
  for(const secret of [meta.id,meta.name,storageDirectory,'.gbframes'])
    assert.ok(!JSON.stringify(packets).includes(secret));
  assert.deepEqual(packets.filter(q=>q.frameSchedule).map(q=>q.frameSchedule),
    [{fps:24,first:0,last:10,exposures:[
      {action:'Settle',first:0,last:0},{action:'Drop',first:1,last:7},{action:'Rest',first:8,last:10}
    ]}]);
  await page.reload();
  const link=root+'/content/frames/animate/'+meta.id+'?from='+id;
  await page.locator('a[href="'+link+'"]').first().tap();await el('play-level').waitFor();
  await el('compare').tap();
  assert.match(await el('compare-fixed').textContent(),/step 2 at 7 frames/);
  assert.match(await el('compare-steps').locator('button').nth(1).textContent(),/Fixed/);
  await el('compare-clock').fill('600');
  assert.match(await el('original-at').textContent(),/End · Step 3/);
  assert.match(await el('alternate-at').textContent(),/Step 2/);
  await el('compare-steps').locator('button').last().tap();
  assert.match(await el('alternate-at').textContent(),/Frame 8/);
  assert.ok(await el('compare-time').evaluate(node=>node.scrollWidth<=node.clientWidth));
  await el('compare-close').tap();assert.equal(await el('hold').inputValue(),'2');
  await el('compare').tap();await el('compare-adopt').tap();
  assert.equal(await el('hold').inputValue(),'1');
  await el('undo').tap();assert.equal(await el('hold').inputValue(),'2');
  await el('accept').tap();await page.locator('.lt-keep summary').tap();
  await el('keep').getByLabel('Take name').fill('A longer pause');
  await el('commit').tap();await page.waitForURL(u=>!u.pathname.endsWith(meta.id));
  const edit=s.lightTakes.open(p,s.lightTakes.list(p)[0].id);
  assert.equal(edit.mission,turn);assert.equal(edit.parent,meta.id);assert.equal(edit.frames,11);assert.equal(edit.fps,24);
  assert.equal(edit.version.id,s.lightTakes.open(p,meta.id).version.id);
  assert.deepEqual(errors,[]);
});

test('the camera receives the miniature timing and a complete mission can direct one shoot',async t=>{
  const {fromCrew,shootingPlans}=await import('../src/light-table/crew.mjs');
  const {priorMiniature}=await import('../src/light-table/role.mjs');
  assert.equal(expectedShape('miniature','animator',priorMiniature.animator),'craft-animator');
  assert.equal(expectedShape('miniature','animator','An original assignment.'),'piece');
  const {s,p,runner,worker,packets}=await localCrewHost(t,'miniature',false,'yolo',data=>{
    if('timing' in data)data.timing={fps:12,poses:[{name:'Tip',hold:2},{name:'Lift',hold:4},{name:'Land',hold:6}]};
  });
  const id=s.workflows.lineups.save(p,{request:randomUUID(),kind:'custom',piece:null,title:'Small stages',
    steps:['miniature','@continuity-editor'],brief:'A paper boat tips before rising.'});
  const room=()=>s.producer.room(p,id,runner);
  const {rows}=room();
  s.producer.submit(p,{lineup:id,request:randomUUID(),teams:[
    {position:1,stamp:rows[0].connected.stamp,method:'ordered'}
  ]},runner);
  const work=room().rows[0].work,takes=()=>fromCrew(s,p,work.id).proposals;
  assert.deepEqual(takes(),[]);
  for(let i=0;i<12&&await worker.tick();i++)await runner.stop();
  assert.equal(room().rows[0].progress.state,'ready');
  const [take]=takes();
  assert.equal(take.mission,work.mission);
  assert.equal(take.crew.length,4);
  assert.equal(take.frames,12);
  assert.equal(take.fps,12);
  assert.deepEqual(take.poses.map(p=>p.note),['Tip','Lift','Land']);
  const timing=take.crew[2].fields[1].value;
  assert.equal(packets.filter(q=>JSON.stringify(q.handoff?.read??[]).includes(timing)).length,1);
  const guided=packets.filter(q=>q.frameSchedule);
  assert.equal(guided.length,1);
  assert.deepEqual(guided[0].frameSchedule,{fps:12,first:0,last:11,exposures:[
    {action:'Tip',first:0,last:1},{action:'Lift',first:2,last:5},{action:'Land',first:6,last:11}
  ]});
  const {entry,threads:[thread]}=s.workflows.details(p,work.id);
  const noRole=id=>({...thread,tasks:thread.tasks.filter(t=>t.role!==id)});
  assert.deepEqual(shootingPlans({entry,threads:[noRole('animator'),noRole('styling-specialist')]}),[]);
  assert.throws(()=>fromCrew(s,randomUUID(),work.id));
  assert.equal(workDestination(s.project(p),'miniature',work.id).path,'/content/frames/animate?from='+work.id);
  const {empty,pose}=await import('../src/light-table/sequence.mjs');
  const meta={id:randomUUID(),name:'Paper boat',parent:null,workflow:work.id,mission:take.mission};
  const plan={...empty(),fps:12,rows:take.poses.map(({hold})=>({...pose(0),hold}))};
  const snapshot={id:randomUUID(),kind:'file',preview:null,filename:'pictures.gbframes',size:42,sha256:'f'.repeat(64)};
  const data={sha256:snapshot.sha256,count:1,bytes:Buffer.alloc(42),plan};
  const saved=s.lightTakes.save(p,meta,data,snapshot);
  // Age this run out of the most recent discussions.
  const old=s.workflows.details;
  t.mock.method(s.workflows,'details',(...args)=>({...old(...args),threads:[]}));
  plan.rows[0].x=4;
  const next={...meta,id:randomUUID(),name:'Aligned',parent:saved.id};
  s.lightTakes.save(p,next,data);
  assert.equal(s.lightTakes.open(p,next.id).mission,work.mission);
  plan.rows[0].hold++;
  assert.throws(()=>s.lightTakes.save(p,{...next,id:randomUUID()},data),{status:409});
});

test('a timed pair comes from all six specialists in the same finished assignment',async t=>{
  const {s,p,runner,worker,packets}=await localCrewHost(t,'duet',false,'yolo',data=>{
    if('timing' in data)data.timing={fps:24,poses:[{name:'Listen',hold:3},{name:'Reach',hold:6},{name:'Wave',hold:9}]};
    if('second' in data)data.second='Kitten';
    if('reaction' in data)Object.assign(data,{reaction:'Blink',delay:'Wait a drawing'});
    if('end' in data)data.end='Partner close-up';
  });
  const id=s.workflows.lineups.save(p,{request:randomUUID(),kind:'custom',piece:null,title:'Scene',
    steps:['duet','@continuity-editor'],brief:'Blue hour. The courier passes the letter to the kitten.'});
  const room=()=>s.producer.room(p,id,runner);
  const {rows}=room();
  s.producer.submit(p,{lineup:id,request:randomUUID(),teams:[
    {position:1,stamp:rows[0].connected.stamp,method:'ordered'}
  ]},runner);
  const work=room().rows[0].work;
  const takes=()=>s.cels.view(p,null,work.id).crew.suggestions;
  assert.deepEqual(takes(),[]);
  for(let i=0;i<16&&await worker.tick();i++)await runner.stop();
  assert.equal(room().rows[0].progress.state,'ready');
  const [take]=takes();
  assert.equal(take.mission,work.mission);
  assert.equal(take.pair.people.length,6);
  assert.equal(take.pair.take.prop,'none');
  assert.equal(take.pair.patch.prop,'letter');
  assert.equal(take.pair.patch.theme,'night');
  assert.deepEqual(take.pair.patch.holders,['lead','crossing','partner']);
  assert.equal(take.pair.scene.fps,24);
  assert.deepEqual(take.pair.scene.poses.map(r=>r.hold),[3,6,9]);
  assert.equal(take.pair.scene.poses[2].reaction,'blink');
  assert.equal(take.pair.scene.poses[2].angle,'partner');
  assert.equal(packets.filter(q=>JSON.stringify(q.handoff?.read??[]).includes('fps |')).length,2);
  assert.equal(s.cels.page(p).rows.length,0);
});

test('rehearse two connected teams before saving the exact player and level together',async t=>{
  const {s,p,runner,worker}=await localCrewHost(t,'sprites',false,'yolo');
  const id=s.workflows.lineups.save(p,{request:randomUUID(),kind:'custom',piece:null,title:'Draw and run',
    steps:['sprites','scroll'],brief:'A moonlit railway crossing. A kitten leaps from car to car.'});
  const room=()=>s.producer.room(p,id,runner);
  const {rows,advice}=room();
  const teams=rows.map(({position,connected},n)=>({position,stamp:connected.stamp,method:'ordered',
    ...(n&&{after:advice.links[n-1]})}));
  const source=id+'.2.brief',proposal=()=>s.runRehearsals.prepare(p,source);
  assert.throws(proposal);
  s.producer.submit(p,{lineup:id,request:randomUUID(),teams},runner);
  for(let i=0;i<38&&await worker.tick();i++)await runner.stop();
  assert.deepEqual(room().rows.map(r=>r.progress.state),['ready','ready']);
  assert.equal(s.producer.updates(p,id).steps[1].rehearsal,'/levels?tryTeams='+source);
  const brief=proposal(),team=s.runRehearsals.prepare(p,id+'.2.team');
  assert.equal(team.player.data.character,'Courier');
  assert.equal(brief.player.data.character,'Kitten');
  assert.equal(brief.player.data.palette,'Blue hour');
  assert.equal(brief.level.data.theme,'Moonrise');
  assert.equal(team.level.data.theme,'Apricot');
  assert.deepEqual(brief.checks.find(v=>v.landing).landing,'Proposal for test.');
  assert.equal(brief.changes.length,3);
  const mixed=s.runRehearsals.prepare(p,id+'.2.mix-theme');
  assert.equal(mixed.player.id,team.player.id);
  assert.equal(mixed.level.data.theme,brief.level.data.theme);
  assert.equal(mixed.level.sources.length+mixed.player.sources.length,15);
  assert.throws(()=>s.runRehearsals.prepare(p,id+'.2.mix-pace'),{status:409});
  assert.equal(brief.player.sources.length,5);
  assert.equal(brief.level.sources.length,8);
  assert.equal(team.player.sources.length+team.level.sources.length,16);
  const save=()=>s.runRehearsals.save(p,{source,stamp:brief.stamp});
  assert.throws(()=>s.runRehearsals.save(p,{source,stamp:team.stamp}),{status:409});
  assert.throws(()=>s.runRehearsals.prepare(p,id+'.1.team'));
  assert.throws(()=>s.runRehearsals.prepare(s.createProject({media:'game',title:'Other',creator:'Studio',description:'Private'}),source));
  assert.equal(s.cels.page(p).rows.length,0);
  const trial=save();
  assert.deepEqual(save(),trial);
  const actor=s.players.open(p,trial.player),level=s.levels.open(p,trial.id);
  assert.equal(s.cels.page(p).rows.length,4);
  assert.deepEqual(level.actor,actor.actor);
  assert.equal(level.data.theme,'Moonrise');
  assert.equal(level.credits.length+actor.credits.length,13);
  assert.ok(!actor.credits.some(c=>['palette','character'].includes(c.control)));
});

test('the player crew builds four editable actions from distinct replies and credits only matching choices',async t=>{
  const links=suggestConnections(workflows.get('sprites'));
  assert.equal(links.length,5);
  const {s,p,saved,mission}=await exercise(t,{key:'sprites',limit:6,ordered:true,
    brief:'An impatient courier stops in a moonlit street, then clears a broken bridge.',
    passes:suggestedPasses(links),locks:[['concept-artist','character','Kitten']]});
  const {crew,data:initial}=s.players.view(p,null,saved.id);
  const data={...initial};
  const options=crew.runs[0].people.flatMap(person=>person.settings);
  assert.equal(options.length,7);
  assert.equal(new Set(options.map(v=>v.task)).size,6);
  const sources=options.map(x=>x.token);
  for(const option of options)data[option.control]=option.value;
  assert.equal(data.character,'Kitten');
  const body={id:randomUUID(),name:'Ginger',parent:null,workflow:saved.id,sources,data};
  assert.throws(()=>s.players.save(p,{...body,data:{...data,character:'Heron'}}),{status:409});
  assert.equal(s.cels.page(p).rows.length,0);
  const set=s.players.save(p,body);
  assert.equal(set.credits.length,7);
  assert.ok(set.credits.every(c=>c.mission===mission));
  assert.ok(set.credits.find(c=>c.control==='character').held);
  assert.deepEqual(s.players.save(p,body),set);
  assert.equal(s.cels.page(p).rows.length,4);
  const edit=s.players.save(p,{...body,id:randomUUID(),parent:set.id,data:{...data,character:'Heron'},
    sources:options.filter(c=>c.control!=='character').map(c=>c.token)});
  assert.equal(edit.credits.length,6);
  assert.equal(edit.parent,set.id);
  assert.deepEqual(s.players.open(p,set.id),set);
  assert.notEqual(set.actor.run,edit.actor.run);
  for(const id of Object.values(set.actor)){
    const {clip}=s.cels.open(p,id);
    assert.ok(clip.poses.length>=3&&clip.poses.every(p=>p.ink.length&&p.paint.length));
  }
});

test('a location crew works from measurements and changes the selected shot without moving its neighbours',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:62000},async t=>{
  let lead,scene,indoor;
  function makeSource(s,p){
    const {id}=s.landscapes.save(p,{id:randomUUID(),previous:null,copied:null,workflow:null,title:'Private terrain',
      sources:[],data:{kind:landKind,land:{...originalLand,seed:189147,landform:'mountains',weather:'storm'},
        surface:'autumn',frame:{clock:3,tilt:14,turn:-18,distance:225}}});
    const plan={...coverage(true),title:'Private film',set:'location',site:siteFor(s.landscapes.open(p,id))};
    const place=s.filmStage.firstScene(p,null,{id:randomUUID(),partner:'stand-in',plan});
    lead=place.take;scene=place.id;
    const body={index:1,team:'scouting',note:'Frame the hand against open sky. '.padEnd(132,'x')};
    const ask=()=>s.stageDirection.prepare(p,lead,scene,body);
    const crew=ask();
    assert.equal(ask(),crew);
    const saved=s.workflows.open(p,crew);
    assert.match(saved.plan.brief,/Height above water.*First stop.*Lookout.*Far side.*Frame the hand/u);
    assert.ok(saved.plan.brief.length<=420);
    assert.ok(!saved.plan.brief.includes(id));
    indoor=s.filmStage.save(p,lead,{id:randomUUID(),plan:coverage(false),partner:null});
    assert.throws(()=>s.stageDirection.prepare(p,lead,indoor,{...body,index:0}),/landscape/u);
    assert.deepEqual(s.filmStage.history(p,null,undefined,false,true).rows.map(r=>r.id),[scene]);
    return saved;
  }
  const links=suggestConnections(workflows.get('scouting'));
  assert.equal(links.length,5);
  const {s,p,saved,packets,results}=await exercise(t,{key:'scouting',ordered:true,makeSource,
    passes:suggestedPasses(links),locks:[['geospatial-mapping-specialist','point','First stop'],
      ['world-model-and-backdrop-specialist','bearing','165']]});
  assert.equal(results.length,7);
  assert.doesNotMatch(JSON.stringify(packets),/Private film|Private terrain|189147/u);
  const review=s.stageDirection.open(p,lead,scene,saved.id);
  const options=review.runs[0].people.flatMap(person=>person.settings);
  assert.equal(options.length,9);
  assert.equal(options.filter(c=>c.held).length,2);
  assert.throws(()=>s.stageDirection.apply(p,lead,scene,saved.id,
    {id:randomUUID(),index:0,sources:options.map(o=>o.token)}),/original shot/u);
  const {page,errors}=await visit(t,s,p,saved.id,true);
  await page.locator('[data-ws-stage]').first().tap();
  await page.locator('[data-camera-review]:not([inert])').waitFor();
  const at=k=>page.locator('[data-sc-'+k+']');
  await at('all').tap();
  assert.match(await at('note').innerText(),/every shot.*shot 2 only/u);
  assert.match(await at('survey').innerText(),/First stop.*Facing 165°.*Most open view/u);
  await at('original').tap();
  assert.match(await at('survey').innerText(),/Starting point.*Facing 0°/u);
  await at('compare').tap();
  await at('people').locator('button').filter({hasText:'Lens'}).first().tap();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await at('save').tap();
  await page.locator('[data-fs-credits] summary').tap();
  const id=page.url().split('/').at(-1);
  const credits=s.stageDirection.chosen(p,lead,id);
  assert.equal(credits.credits.length,8);
  const after=s.filmStage.open(p,lead,id).plan,before=review.current.plan;
  assert.deepEqual(after.site,{...before.site,point:'shore',bearing:165});
  assert.equal(after.shots[1].lens,before.shots[1].lens);
  assert.deepEqual(after.shots[0],before.shots[0]);
  assert.deepEqual(after.shots.slice(2),before.shots.slice(2));
  assert.deepEqual(s.filmStage.open(p,lead,scene).plan,before);
  assert.deepEqual(errors,[]);
});

test('an effects crew can place one cue over a cut, protecting the original scene and reporting only selected credits',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:45000},async t=>{
  let lead,scene;
  function makeSource(s,p){
    const plan={...coverage(true),title:'Private scene name',cues:[cueFor('wind',0,120)]};
    const place=s.filmStage.firstScene(p,null,{id:randomUUID(),partner:'stand-in',plan});
    lead=place.take;scene=place.id;
    const body={index:1,team:'soundscape',note:'Hear a latch before we see the key.'};
    const ask=()=>s.stageDirection.prepare(p,lead,scene,body);
    const id=ask();
    assert.equal(ask(),id);
    assert.notEqual(s.stageDirection.prepare(p,lead,scene,{...body,team:'coverage'}),id);
    return s.workflows.open(p,id);
  }
  const {s,p,saved,packets,results}=await exercise(t,{key:'soundscape',ordered:true,makeSource,
    passes:[['sound-effects-designer','reason','editor'],['editor','sync','audio-mixer']],
    locks:[['sound-effects-designer','noise','Latch']]});
  assert.equal(results.length,6);
  const review=s.stageDirection.open(p,lead,scene,saved.id);
  const options=review.runs[0].people.flatMap(person=>person.settings);
  assert.equal(options.length,7);
  const sound=options.find(c=>c.control==='noise');
  assert.ok(sound.held);
  assert.equal(sound.value,'catch');
  assert.doesNotMatch(JSON.stringify(packets),/Private scene name|Studio lead|Studio partner|\\.wav/u);
  assert.ok(!JSON.stringify(packets).includes(scene));
  assert.ok(limitReason(review.current,0,{control:'spot',value:-12}));
  const apply=(keys)=>s.stageDirection.apply(p,lead,scene,saved.id,{id:randomUUID(),index:1,sources:keys});
  assert.throws(()=>apply([options.find(c=>c.control==='dip').token]),/sound itself/u);
  assert.throws(()=>apply([sound.token+'x']),/no longer available/u);
  const {page,errors}=await visit(t,s,p,saved.id,true);
  await page.locator('[data-ws-stage]').first().tap();
  await page.locator('[data-camera-review]:not([inert])').waitFor();
  const at=k=>page.locator('[data-sc-'+k+']');
  await at('people').locator('button').filter({hasText:'Duration'}).first().tap();
  assert.ok(await at('save').isDisabled());
  await at('all').tap();
  assert.match(await at('effect').innerText(),/Latch · f25/u);
  assert.equal(await at('point').count(),2);
  assert.match(await at('point').first().innerText(),/Picture cut · Hear frame 37/u);
  await at('point').first().tap();
  await at('cut-frame').tap();
  assert.equal(await at('time').inputValue(),'37');
  await at('onset').tap();
  assert.equal(await at('time').inputValue(),'25');
  await at('hear-original').tap();
  await at('hear-mix').tap();
  await page.waitForFunction(()=>document.querySelector('[data-sc-time]').valueAsNumber>25);
  await at('people').locator('button').filter({hasText:'Duration'}).first().tap();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await at('save').tap();
  await page.locator('[data-fs-credits] summary').tap();
  const id=page.url().split('/').at(-1);
  const credits=s.stageDirection.chosen(p,lead,id);
  assert.equal(credits.credits.length,6);
  const after=s.filmStage.open(p,lead,id).plan;
  assert.equal(after.cues[1].kind,'catch');
  assert.equal(after.cues[1].at,24);
  assert.equal(after.cues[1].length,7);
  assert.deepEqual(after.cues.slice(0,-1),review.current.plan.cues);
  assert.deepEqual(after.shots,review.current.plan.shots);
  assert.deepEqual(s.filmStage.open(p,lead,scene).plan,review.current.plan);
  assert.deepEqual(errors,[]);
});

test('a voice crew hears no media and returns selectable timing, mix and lip settings on the saved exchange',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:65000},async t=>{
  const storageDirectory=await mkdtemp(join(tmpdir(),'gb-dialogue-'));
  t.after(()=>rm(storageDirectory,{recursive:true,force:true,maxRetries:3}));
  const libraryFiles=createLibraryFiles({storageDirectory});
  const bytes=Buffer.from(await waveBlob(Int16Array.from({length:72000},(_,i)=>Math.round(Math.sin(.04*i)*12000)),48000).arrayBuffer());
  const [snapshot]=await libraryFiles.retainGeneratedSet([{filename:'private-take.wav',bytes}],
    ([file])=>[{versionId:file.id,snapshot:file}]);
  let lead,scene,pin;
  function makeSource(s,p){
    pin=s.library.save(null,{title:'Private recording',label:'Private line',rights:'Synthetic test'},snapshot.snapshot);
    s.library.pin(p,pin.assetId,pin.versionId);
    const plan=coverage(true);
    plan.sound={a:{...voiceFor(pin.versionId,18),keys:[[5,0,100]]},b:voiceFor(pin.versionId,43)};
    const result=s.filmStage.firstScene(p,null,{id:randomUUID(),partner:'stand-in',plan});
    lead=result.take;scene=result.id;
    const workflow=s.stageDirection.prepare(p,lead,scene,{index:1,team:'dubbing',note:'Leave a pause.'});
    return s.workflows.open(p,workflow);
  }
  const {s,p,saved,packets,results}=await exercise(t,{key:'dubbing',ordered:true,makeSource,
    passes:[['dialogue-performance-director','listen','voice-specialist'],
      ['lip-sync-timing-specialist','closure','lip-sync-implementation-specialist']],
    locks:[['audio-mixer','duet','Favor B']]});
  assert.equal(results.length,6);
  const review=s.stageDirection.open(p,lead,scene,saved.id);
  const options=review.runs[0].people.flatMap(person=>person.settings);
  for(const r of results.slice(1)){
    const {shape,fields}=r.contribution;
    assert.ok(fieldList(shape).every(([key,,,,choices])=>choices?.includes(fields[key])));
    const row={state:'completed',shape,role:r.role,answer:r.answer,result:JSON.stringify({contribution:r.contribution}),
      fixed:r.contribution.held?JSON.stringify(Object.fromEntries(r.contribution.held.map(k=>[k,fields[k]]))):undefined};
    assert.ok(readContribution(row));
    assert.equal(readContribution({...row,role:'editor'}),null);
  }
  assert.equal(options.length,9);
  const proposed=proposal(review.current,1,options);
  assert.equal(proposed.balance,'b');
  assert.equal(proposed.sound.a.at,6);
  assert.equal(proposed.sound.b.amount,30);
  assert.deepEqual(proposed.sound.a.keys,[[5,0,100]]);
  assert.doesNotMatch(JSON.stringify(packets),/private-take|Private (recording|line)|Studio lead|Studio partner/);
  assert.ok(!JSON.stringify(packets).includes(pin.versionId));
  assert.ok(limitReason({...review.current,plan:coverage()},0,options[0]));
  assert.ok(limitReason({...review.current,plan:{...review.current.plan,a:{avatar:{}}}},1,
    options.find(x=>x.control==='leadA')));
  const {page,errors}=await visit(t,s,p,saved.id,true,libraryFiles);
  await page.locator('[data-ws-stage]').tap();
  await page.locator('[data-camera-review]:not([inert])').waitFor();
  const at=k=>page.locator('[data-sc-'+k+']');
  await at('all').tap();
  await at('point').first().tap();
  await page.waitForFunction(()=>document.querySelector('[data-sc-play]').textContent==='Play');
  assert.equal(await at('time').inputValue(),'24');
  await at('hear-mix').tap();
  await page.waitForFunction(()=>document.querySelector('[data-sc-time]').valueAsNumber>3);
  await at('cue="b"').tap();
  assert.equal(await at('time').inputValue(),'32');
  await at('hear-original').tap();
  await at('cue="b"').tap();
  assert.equal(await at('time').inputValue(),'44');
  await at('compare').tap();
  await at('save').tap();
  await page.locator('[data-fs-credits] summary').tap();
  const id=page.url().split('/').at(-1);
  const credits=s.stageDirection.chosen(p,lead,id);
  assert.equal(credits.credits.length,9);
  assert.equal(credits.credits.find(c=>c.control==='duet').held,true);
  assert.equal(credits.previous,scene);
  assert.deepEqual(s.filmStage.open(p,lead,id).plan,proposed);
  assert.equal(s.filmStage.open(p,lead,scene).plan.sound.a.at,18);
  await page.locator('[data-fs-edit-lines]').tap();
  await page.locator('[data-fs-ask-sound]').tap();
  await page.locator('[data-fs-note]').fill('Make space before the reply.');
  await page.locator('[data-fs-prepare]').tap();
  await page.waitForURL('**/workspace/*');
  const next=s.workflows.open(p,page.url().split('/').at(-1));
  assert.equal(next.plan.key,'dubbing');
  assert.match(next.plan.brief,/peak 37%/u);
  assert.ok(!next.plan.brief.includes(pin.versionId));
  assert.deepEqual(errors,[]);
});

test('a design crew previews the whole film without changing cameras or copying source names',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:52000},async t=>{
  const source={...coverage(true),title:'Private master'};
  let lead,scene,original;
  function makeSource(s,p){
    const result=s.filmStage.firstScene(p,null,{id:randomUUID(),partner:'stand-in',plan:source});
    lead=result.take;scene=result.id;
    const ask=team=>s.stageDirection.prepare(p,lead,scene,{team,index:1,note:'Make the response easy to read.'});
    const camera=ask('coverage');
    original=ask('staging');
    assert.notEqual(original,camera);
    assert.equal(ask('staging'),original);
    assert.throws(()=>ask('other'));
    assert.equal(s.stageDirection.recent(p,lead,scene).length,2);
    return s.workflows.open(p,original);
  }
  const {s,p,saved,packets,results}=await exercise(t,{key:'staging',ordered:true,makeSource,
    passes:[['blender-camera-and-shots-specialist','axis','animation-layout-artist'],
      ['lighting-artist','detail','colorist'],['colorist','reason','compositor']],
    locks:[['colorist','finish','Anime']]});
  const review=s.stageDirection.open(p,lead,scene,saved.id);
  assert.equal(results.length,7);
  assert.equal(review.team,'staging');
  assert.equal(review.link.scene,scene);
  assert.equal(review.runs[0].people.length,6);
  assert.equal(s.stageDirection.destination(p,saved.id).link.scene,scene);
  assert.doesNotMatch(JSON.stringify(packets),/Private master|Studio partner|Studio lead/);
  const settings=review.runs[0].people.flatMap(r=>r.settings);
  assert.equal(settings.length,9);
  const comparison=proposal(review.current,1,settings);
  assert.deepEqual(comparison.shots,source.shots);
  assert.equal(comparison.style.source,'anime');
  assert.equal(comparison.style.mix,20);
  assert.equal(comparison.b.delay,0);
  assert.deepEqual(proposal(review.current,1,settings.filter(c=>c.control==='gap')),{...source,gap:110});
  assert.throws(()=>proposal({plan:coverage(),cast:[{}]},0,[{control:'gap',value:130}]),/Requires/);
  assert.throws(()=>proposal({plan:coverage(),cast:[{}]},0,[{control:'cueA',value:120}]),/last frame/);
  assert.throws(()=>proposal({plan:{...source,set:'key'},cast:[{},{}]},1,settings),/Green screen/);
  assert.throws(()=>s.stageDirection.apply(p,lead,scene,saved.id,{id:randomUUID(),index:0,sources:[settings[0].token]}),{status:409});

  const {page,errors}=await visit(t,s,p,saved.id,true);
  await page.locator('[data-ws-stage]').tap();
  await page.locator('[data-camera-review]:not([inert])').waitFor();
  const at=k=>page.locator('[data-sc-'+k+']');
  assert.equal(await at('off').isVisible(),false);
  await at('all').tap();
  assert.equal(await at('people').locator('button[aria-pressed=true]').count(),9);
  await at('cue="b"').tap();
  assert.equal(await at('time').inputValue(),'1');
  await at('start').tap();
  assert.equal(await at('time').inputValue(),'37');
  await at('time').fill('39');
  const current=()=>at('monitor').evaluate(c=>c.toDataURL());
  const after=await current();
  await at('original').tap();
  assert.ok(await current()!==after);
  assert.equal(await at('time').inputValue(),'39');
  await at('compare').tap();
  await at('save').tap();
  const credits=page.locator('[data-fs-credits]');
  await credits.locator('summary').tap();
  const copy=page.url().split('/').at(-1);
  assert.equal(s.stageDirection.chosen(p,lead,copy).credits.length,9);
  assert.equal(s.stageDirection.chosen(p,lead,copy).credits.find(c=>c.control==='finish').held,true);
  assert.deepEqual(s.filmStage.open(p,lead,copy).plan,comparison);
  assert.deepEqual(s.filmStage.open(p,lead,scene).plan,source);
  await page.locator('[data-fs-ask]').tap();
  await page.locator('[data-fs-department]').selectOption('staging');
  await page.locator('[data-fs-prepare]').tap();
  await page.waitForURL('**/workspace/*');
  const next=page.url().split('/').at(-1);
  assert.equal(s.workflows.open(p,next).plan.key,'staging');
  const project=s.project(p),base=new URL('/studio/projects/'+p,page.url()).href;
  const link=id=>base+workDestination(project,'staging',id).path;
  await page.goto(link(saved.id));
  await page.waitForURL(base+'/actors/'+lead+'/stage/'+scene+'/crew/'+saved.id);
  await at('cue="b"').tap();
  assert.equal(await at('time').inputValue(),'37');
  const {key,goal,lead:head,jobs,test}=saved.plan;
  const unbound=s.workflows.save(p,{request:randomUUID(),parent:saved.id,
    plan:{key,lead:head,goal,jobs,test,brief:'Develop a separate scene.'}});
  assert.equal(s.stageDirection.destination(p,unbound.id).link,undefined);
  await page.goto(link(unbound.id));
  const work=page.locator('[data-fs-work]');
  await work.getByRole('link',{name:/latest scene/}).tap();
  await page.waitForURL(base+'/actors/'+lead+'/stage/'+copy+'/crew/'+unbound.id);
  await page.goto(link(unbound.id));
  await page.locator('[data-fs-name]').fill('Try it here');
  await page.locator('[data-fs-save]').tap();
  await page.waitForURL('**/crew/'+unbound.id);
  assert.ok(!page.url().includes(copy));
  assert.equal(s.filmStage.history(p,null).rows[0].title,'Try it here');
  assert.equal(s.stageDirection.destination(p,unbound.id).link,undefined);
  assert.equal(s.workflows.details(p,next).threads.length,0);
  assert.deepEqual(errors,[]);
});

test('a camera team can shift focus across a saved move without replacing a Blender lens', {timeout:480000},async t=>{
  const live=!!process.env.GAMEBRAIN_TEST_IDEA_OPENBOT;
  let scene;
  const plan=coverage(true);
  const track=Array.from({length:24},(_,i)=>[-1,1.1,(400+i)/100,0,0,0,1,40,3,3]);
  plan.shots=[{...shot('stage',24),track}];
  function makeSource(s,p){
    scene=s.filmStage.firstScene(p,null,{id:randomUUID(),partner:'stand-in',plan});
    const workflow=s.stageDirection.prepare(p,scene.take,scene.id,{index:0,
      note:'Shot 1 +9 · Focus 3.1m · A 3m B 5m. Shift attention from A to B as the clerk hears the door. Keep the dolly.'});
    return s.workflows.open(p,workflow);
  }
  const {s,p,saved,packets,results}=await exercise(t,{live,key:'coverage',ordered:true,makeSource,
    passes:[['film-director','intent','cinematographer'],['cinematographer','path','lighting-artist'],['lighting-artist','focus','editor']],
    prepare:fields=>{if('focus' in fields)fields.focus='A to B';if('view' in fields)fields.view='Follow A';}});
  assert.equal(results.length,6);
  const crew=s.stageDirection,source=crew.open(p,scene.take,scene.id,saved.id);
  assert.ok(!JSON.stringify(packets).includes('4.23,0,0,0,1,40,3,3'));
  const focus=source.runs[0].people.flatMap(person=>person.settings).find(o=>o.control==='focus');
  assert.ok(focus);
  if(live&&!['rackAB','rackBA','holdA','holdB'].includes(focus.value)){
    assert.match(limitReason({plan,cast:[{},{}]},0,focus),/Studio camera/);
    return;
  }
  if(!live&&process.env.GAMEBRAIN_TEST_CHROMIUM){
    const {page,errors}=await visit(t,s,p,saved.id,true);
    await page.locator('[data-ws-stage]').tap();
    await page.locator('[data-camera-review]:not([inert])').waitFor();
    const at=k=>page.locator('[data-sc-'+k+']');
    await at('all').tap();
    assert.match(await at('attention-why').innerText(),/frames A.*ends focus on B/);
    assert.equal(await at('switch-focus').getAttribute('aria-pressed'),'false');
    await at('check-gaze').tap();
    assert.equal(await at('time').inputValue(),await at('time').getAttribute('max'));
    await at('switch-focus').tap();
    assert.equal(await at('switch-focus').getAttribute('aria-pressed'),'true');
    assert.match(await at('plane').innerText(),/Focus .* m · A/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await at('clear').tap();
    assert.deepEqual(errors,[]);
  }
  const savedId=crew.apply(p,scene.take,scene.id,saved.id,{id:randomUUID(),index:0,sources:[focus.token]});
  const result=s.filmStage.open(p,scene.take,savedId);
  assert.deepEqual(result.plan.shots[0].track,track);
  assert.equal(result.plan.shots[0].pull.length,24);
  assert.equal(crew.chosen(p,scene.take,savedId).credits[0].value,focus.value);
  assert.equal(s.filmStage.open(p,scene.take,scene.id).plan.shots[0].pull,undefined);
});

test('film crew directions follow their exact source and only chosen settings reach a fresh scene',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:55000},async t=>{
  let lead,other,scene,original;
  const plan=coverage(true);
  function makeSource(s,p){
    const cast=(name,motion)=>s.actors.save(p,{id:randomUUID(),data:{...defaultFigure,name,motion},design:null,previous:null,workflow:null}).id;
    lead=cast('Hidden actor','greet');other=cast('Hidden partner','guard');
    scene=s.filmStage.save(p,lead,{id:randomUUID(),partner:other,plan});
    const start=()=>s.stageDirection.prepare(p,lead,scene,{index:1,note:'Show the hesitation first.'});
    original=start();
    assert.equal(start(),original);
    return s.workflows.open(p,original);
  }
  const {s,p,saved,packets,results,mission}=await exercise(t,{key:'coverage',ordered:true,makeSource,
    passes:[['film-director','intent','cinematographer'],['cinematographer','path','editor']],
    locks:[['film-director','view','Follow B']]});
  const crew=s.stageDirection,open=()=>crew.open(p,lead,scene,saved.id);
  assert.equal(results.length,6);
  assert.doesNotMatch(JSON.stringify(packets),/Hidden actor|Hidden partner/);
  assert.ok(saved.plan.brief.includes('Shot 2/3'));
  assert.equal(crew.desk(p,saved.id).link.shot,1);
  assert.equal(crew.desk(p,saved.parent).link.scene,scene);
  assert.equal(open().runs[0].mission,mission);
  const choices=open().runs[0].people.flatMap(person=>person.settings);
  assert.equal(choices.length,9);
  const tokens=choices.map(v=>v.token);
  const id=randomUUID();
  const apply=d=>crew.apply(p,lead,scene,saved.id,{id,index:1,sources:tokens,...d});
  const copy=s.filmStage.save(p,lead,{id:randomUUID(),partner:null,plan:coverage()});
  assert.throws(()=>crew.open(p,lead,copy,saved.id),{status:409});
  assert.throws(()=>apply({sources:[tokens[0],tokens[0]]}));
  assert.throws(()=>apply({sources:['stale']}),{status:409});
  assert.throws(()=>apply({index:0}),{status:409});
  assert.throws(()=>apply({id:scene}),{status:409});
  assert.throws(()=>apply({overrides:true}));
  assert.equal(crew.chosen(p,lead,scene),null);
  const {key,goal,lead:head,jobs,test}=saved.plan;
  const independent=s.workflows.save(p,{request:randomUUID(),parent:saved.id,
    plan:{key,lead:head,goal,jobs,test,brief:'An unrelated camera setup.'}});
  assert.equal(crew.desk(p,independent.id).link,undefined);
  assert.equal(crew.desk(p,independent.id).candidates.length,2);
  assert.equal(limitReason({plan,cast:[{}]},1,{control:'view',value:'b'}),'Requires a B performance.');
  const long={...plan,shots:[shot('stage',240),shot('a',240),shot('b',88)]};
  assert.throws(()=>proposal({plan:long,cast:[{},{}]},2,[{control:'frames',value:120}]),/Longer/);

  const {page,errors}=await visit(t,s,p,saved.id,true);
  await page.locator('[data-ws-stage]').tap();
  await page.locator('[data-camera-review]:not([inert])').waitFor();
  const at=k=>page.locator('[data-sc-'+k+']');
  assert.equal(await at('time').inputValue(),'37');
  await at('all').tap();
  assert.equal(await at('people').locator('button[aria-pressed=true]').count(),9);
  assert.match(await at('delta').textContent(),/frame 39 instead of 84 · 45 frames earlier/);
  await at('difference').tap();
  assert.match(await at('frame').textContent(),/Frame 40 .*Shot 3/);
  await at('original').tap();
  assert.match(await at('frame').textContent(),/Frame 40 .*Shot 2/);
  await at('compare').tap();
  await at('time').fill('38');
  await at('original').tap();
  assert.equal(await at('time').inputValue(),'38');
  await at('compare').tap();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await at('clear').tap();
  assert.equal(await at('save').isDisabled(),true);
  await at('people').getByRole('button',{name:/Subject · Creator/}).tap();
  await at('save').tap();
  const credits=page.locator('[data-fs-credits]');
  await credits.locator('summary').tap();
  assert.ok((await credits.innerText()).includes('Creator'));
  const edited=page.url().split('/').at(-1),copyOf=s.filmStage.open(p,lead,edited);
  const kept=crew.chosen(p,lead,edited);
  assert.equal(kept.credits.length,1);
  assert.equal(kept.credits[0].held,true);
  assert.equal(kept.previous,scene);
  assert.equal(copyOf.cast[1].id,other);
  assert.deepEqual(copyOf.plan.shots[1],{...plan.shots[1],view:'b'});
  assert.deepEqual(s.filmStage.open(p,lead,scene).plan,plan);
  assert.equal(crew.desk(p,saved.id).retained[0].scene,edited);
  await page.locator('[data-fs-jump="2"]').tap();
  await page.locator('[data-fs-ask]').tap();
  await page.locator('[data-fs-note]').fill('Shift the reaction later.');
  await page.locator('[data-fs-prepare]').tap();
  await page.waitForURL('**/workspace/*');
  const next=page.url().split('/').at(-1);
  assert.equal(crew.desk(p,next).link.shot,2);
  assert.match(s.workflows.open(p,next).plan.brief,/Shift the reaction later/);
  assert.equal(s.workflows.details(p,next).threads.length,0);
  assert.deepEqual(errors,[]);
  assert.equal(apply(),id);
  assert.deepEqual(crew.chosen(p,lead,id).credits,choices);
  assert.throws(()=>apply({sources:[tokens[0]]}),{status:409});
  const prior=s.workflows.details(p,saved.id);
  t.mock.method(s.workflows,'details',()=>({...prior,threads:[]}));
  assert.equal(apply(),id);
  assert.throws(()=>apply({id:randomUUID()}),{status:409});
});

test('recorded QA separates predictions and contact and previews a window only on request',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:42000},async t=>{
  let game,run;
  function makeSource(s,p){
    game=s.encounters.save(p,{id:randomUUID(),actor:null,previous:null,copied:null,workflow:null,sources:[],
      data:{title:'Private test run',creature:'Lantern moth',glow:'Ice',warning:36,impact:10,guard:22,recovery:54,
        pose:'Gather',pattern:'Follow',goal:2}});
    run=s.replays.save(p,game.id,{id:randomUUID(),data:{rules:1,last:80,actions:[[41,'guard']]}});
    return s.workflows.open(p,s.replays.prepare(p,game.id,run,{team:'debug',tick:42}));
  }
  const {s,p,saved,mission,packets}=await exercise(t,{key:'debug',ordered:true,makeSource,
    passes:[['debugging-specialist','press','test-engineer']],
    locks:[['debugging-specialist','window','Saved window']]});
  const details=s.workflows.details(p,saved.id);
  const focus=s.replays.focus(p,saved.id,details);
  const {trials}=focus;
  assert.equal(focus.tick,42);
  assert.equal(focus.run,run);
  assert.equal(s.replays.focus(p,saved.parent).run,run);
  assert.deepEqual(trials.items.find(r=>r.fields.press==='Last early tick').fixed,['window']);
  const {jobs,goal,lead,key,test}=saved.plan;
  const unrelated=s.workflows.save(p,{request:randomUUID(),parent:saved.id,
    plan:{key,goal,lead,jobs,test,brief:'Review a different piece of work.'}});
  assert.equal(s.replays.focus(p,unrelated.id),null);
  assert.equal(trials.items.length,4);
  assert.equal(trials.sweep.help,30);
  assert.deepEqual(trials.sweep.trials.map(r=>r.result),['Hit','Hit','Hit','Guarded']);
  assert.ok(trials.items.every(item=>item.mission===mission&&item.fields.prediction==='Guarded'));
  const trace=trials.items.find(item=>item.fields.press==='Last early tick');
  assert.equal(trace.trial.result,'Hit');
  assert.equal(trace.matched,false);
  assert.doesNotMatch(JSON.stringify(packets),/Private test run/);
  const {page,errors}=await visit(t,s,p,saved.id);
  assert.equal(await page.locator('[data-trial-result]').count(),4);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const preview=page.getByRole('link',{name:/Try 10 ticks in play/});
  await preview.click();
  await page.locator('[data-encounter]:not([inert])').waitFor();
  const el=k=>page.locator('[data-ec-'+k+']');
  const window=el('setting="guard"');
  assert.equal(await window.inputValue(),'22');
  await el('alternate').click();
  assert.equal(await window.inputValue(),'10');
  assert.equal(await el('record').isVisible(),false);
  await el('revert').click();
  assert.equal(await window.inputValue(),'22');
  await el('alternate').click();
  await el('fork').click();
  await page.getByRole('link',{name:'Copied from'}).waitFor();
  const copy=s.encounters.open(p,s.encounters.page(p).rows[0].id);
  assert.equal(copy.copied,game.id);
  assert.equal(copy.data.guard,10);
  assert.equal(s.replays.open(p,game.id,run).game.data.guard,22);
  assert.deepEqual(errors,[]);
});

test('a complete crew makes one versionable ruleset with fixed values, costs, credits and a goal',async t=>{
  const locks=[['crafting-designer','raw','Scrap'],['crafting-designer','cost','2'],['crafting-designer','needed','2']];
  const {s,p,saved,results,mission,packets}=await exercise(t,{key:'systems',ordered:true,limit:4,locks});
  assert.equal(packets.some(packet=>packet.fields?.cost),false);
  assert.deepEqual(results.slice(1).map(r=>r.contribution.shape),['recipe','supply','advancement','inventory']);
  const {crew}=s.systems.view(p,null,saved.id);
  assert.equal(crew.playable.length,1);
  const [proposal]=crew.playable;
  assert.equal(proposal.mission,mission);
  assert.equal(proposal.credits[0].items.filter(row=>row.creator).length,3);
  const {rules,stamp}=proposal;
  assert.equal(rules.stock[0].name,'Scrap');
  assert.deepEqual(rules.moves[1].pay,[2,0,0]);
  const steps=explore(rules).route;
  assert.equal(steps.length,7);
  assert.equal(steps.at(-1),2);
  const data={id:randomUUID(),previous:null,workflow:saved.id,stamp,rules,steps};
  assert.throws(()=>s.systems.save(p,{...data,stamp:'e'.repeat(64)}),{status:409});
  assert.throws(()=>s.systems.save(p,{...data,workflow:null}));
  assert.throws(()=>s.systems.save(p,{...data,origin:proposal}));
  const one=s.systems.save(p,data);
  assert.equal(one.reached,1);
  assert.deepEqual(one.origin,proposal);
  assert.deepEqual(s.systems.save(p,data),one);
  assert.throws(()=>s.systems.save(p,{...data,stamp:null}),{status:409});
  const next={...data,id:randomUUID(),previous:one.id,rules:{...rules,title:'Variant'}};
  assert.throws(()=>s.systems.save(p,{...next,stamp:null}));
  const two=s.systems.save(p,next);
  assert.deepEqual(two.origin,proposal);
  assert.notEqual(two.origin.rules.title,two.title);
  const values=[['crafting-designer','cost','0']];
  assert.throws(()=>s.workflows.save(p,{plan:{key:'decisions',values},request:randomUUID(),parent:saved.id}),/Choose/);
  for(const [role,job] of Object.entries(originalJobs)){
    assert.equal(expectedShape('systems',role,job),craftId(role));
    assert.equal(expectedShape('systems',role,job+' Extra.'),'piece');
  }
});

test('a partial or custom crew cannot supply the missing decisions by inference',async t=>{
  for(const options of [{limit:3},{limit:4,replace:true}]){
    const {s,p,saved}=await exercise(t,{key:'systems',...options});
    const {crew}=s.systems.view(p,null,saved.id);
    assert.equal(crew.proposals.length,options.limit);
    assert.deepEqual(crew.playable,[]);
  }
});

test('a phone creator can inspect a crew proposal, play it and reopen the exact source',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {s,p,saved,mission}=await exercise(t,{key:'systems',limit:4});
  const {page,errors}=await visit(t,s,p,saved.id);
  await page.getByRole('link',{name:'Open Systems lab'}).click();
  await page.getByText('Review the four assignments').click();
  assert.equal(await page.locator('.sy-authors section').count(),4);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const at=key=>page.locator('[data-sy="'+key+'"]');
  await page.getByText('Try crew rules').click();
  assert.match(await at('title').textContent(),/Proposal for title/);
  await at('check').click();
  await at('report').getByText('Try this route').click();
  for(let i=0;i<3;i++)await at('step').click();
  await at('save').click();
  await page.getByText('Version 1',{exact:true}).waitFor();
  const kept=s.systems.open(p,page.url().split('/').at(-1));
  assert.equal(kept.reached,1);
  assert.equal(kept.origin.mission,mission);
  await page.getByText('Starting proposal',{exact:true}).waitFor();
  await at('files').click();
  const [file]=await Promise.all([page.waitForEvent('download'),at('run').click()]);
  assert.doesNotMatch(await readFile(await file.path(),'utf8'),/mission|stamp|credits|Proposal for trade/);
  assert.deepEqual(errors,[]);
});

test('independent specialists receive only shared facts and their assigned question, with a separate usable draft',async t=>{
  const {packets,results,plan}=await exercise(t);
  assert.equal(packets.length,2);
  assert.deepEqual(results.map(r=>r.contribution.shape),['character','lines']);
  for(const [i,packet] of packets.entries()){
    assert.match(packet.brief,/station clerk/);
    assert.ok(packet.assignment.includes(plan.jobs[i][1]));
    assert.doesNotMatch(JSON.stringify(packet),/Project title|versionId|sourcePost/);
    assert.ok(!JSON.stringify(packet).includes(plan.jobs[1-i][1]));
    assert.ok(!packet.handoff);
  }
});

test('the animator receives one slot per pose with fixed timing and the other specialists see the same plan',async t=>{
  const timing={count:4,fps:24,last:6};
  const {s,p,plan,saved,packets,results}=await exercise(t,{key:'cel',limit:3,timing,brief:'Animate a lift.'});
  assert.ok(packets.every(x=>x.brief.includes('Drawing plan · 4 poses at 24 fps · hold the last for 6 frames.')));
  assert.equal(results.at(-1).contribution.fields.timing,'24 fps | 2: Ready | 1: Reach | 3: Contact | 6: Lift');
  const {crew}=s.cels.view(p,null,saved.id);
  assert.deepEqual(crew.timing,timing);
  assert.equal(crew.suggestions[0].timing,results.at(-1).contribution.fields.timing);
  const save=changes=>s.workflows.save(p,{parent:null,request:randomUUID(),plan:{...plan,...changes}});
  assert.throws(()=>save({jobs:plan.jobs.slice(0,2)}),/Cel Animator/);
  for(const patch of [{fps:0},{fps:'24'},{count:1},{count:13},{last:-1},{last:2.5},{extra:'unrequested'},{frames:8},{frames:800}])
    assert.throws(()=>save({timing:{...timing,...patch}}),/Cel Animator/);
});

async function animationPasses(t){
  let pass=0;
  const {s,p,runner,worker}=await localCrewHost(t,'cel',false,'yolo',data=>{
    if(!Object.hasOwn(data,'timing')||!Object.hasOwn(data,'keys'))return;
    data.timing={fps:pass++?24:12,poses:[{name:'Listen',hold:4},{name:'Wave',hold:5}]};
    data.cleanup='Keep a private crease on the sleeve.';
    data.keys='Listen, then lift the hand in greeting.';
  });
  const id=s.workflows.lineups.save(p,{request:randomUUID(),kind:'animation',piece:null,title:'Second opinion',
    steps:['cel','@cel-animator'],brief:'Wave from a pier.'});
  const room=()=>s.producer.room(p,id,runner);
  const {rows,advice}=room();
  s.producer.submit(p,{lineup:id,request:randomUUID(),teams:[
    {position:1,stamp:rows[0].connected.stamp,method:'ordered'},
    {position:2,stamp:rows[1].stamp,method:'separate',after:advice.links[0]}
  ]},runner);
  for(let i=0;i<36&&await worker.tick();i++)await runner.stop();
  const [first,next]=room().rows;
  assert.deepEqual([first.progress?.state,next.progress?.state],['ready','ready']);
  return {s,p,first,next};
}

test('the solo animator receives the exact two fields and can compare timing without the earlier private cleanup',async t=>{
  const {s,p,first,next}=await animationPasses(t);
  const id=next.work.id;
  const {crew}=s.cels.view(p,null,id);
  assert.equal(crew.solo,true);
  const [reply,prior]=crew.suggestions;
  assert.equal(crew.suggestions.length,2);
  assert.match(reply.timing,/24 fps/);
  assert.equal(reply.mission,next.progress.id);
  assert.equal(prior.timing,'12 fps | 4: Listen | 5: Wave');
  assert.equal(prior.keys,'Listen, then lift the hand in greeting.');
  assert.equal(prior.cleanup,'');
  assert.equal(prior.mission,first.progress.id);
  assert.equal(prior.task,s.cels.view(p,null,first.work.id).crew.suggestions[0].task);
  assert.equal(workDestination(s.project(p),'@cel-animator',id).path,'/cels?from='+id);
  for(const spec of [{role:'cel-animator',teach:true},{role:'editor'}]){
    const lesson=s.workflows.save(p,{request:randomUUID(),parent:null,plan:{key:'solo',brief:'Teach a pose.',...spec}});
    assert.throws(()=>s.cels.view(p,null,lesson.id));
  }
});

test('compare animation proposals on a phone without changing a drawing or losing the first timing edit',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:35000},async t=>{
    const {s,p,next}=await animationPasses(t);
    const {page,errors}=await visit(t,s,p,next.work.id,true);
    const el=k=>page.locator('[data-cel="'+k+'"]');
    await page.getByRole('link',{name:'Open Cel Studio'}).tap();
    await el('plan').fill('24 fps | 4: Turn | 8: Smile');
    await el('compare').tap();
    const dialog=page.locator('[data-compare]');
    assert.ok(await dialog.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    const label=i=>page.locator('[data-side-note="'+i+'"]');
    assert.match(await el('compare-check').textContent(),/second take runs 0.25 s longer/);
    await el('compare-time').fill('0.25');
    assert.match(await label(0).textContent(),/Smile/);
    assert.match(await label(1).textContent(),/Listen/);
    await el('compare-time').fill('0.71');
    assert.match(await label(0).textContent(),/Smile/);
    assert.match(await label(1).textContent(),/Wave/);
    await page.locator('[data-side-use="1"]').tap();
    assert.equal(await el('plan').inputValue(),'12 fps | 4: Listen | 5: Wave');
    await el('take').selectOption('0');
    assert.equal(await el('plan').inputValue(),'24 fps | 4: Turn | 8: Smile');
    await page.locator('.ce-speed summary').tap();
    await el('quick').tap();
    assert.equal(await el('span').inputValue(),'9');
    await el('span').fill('18');
    await el('fit').tap();
    assert.equal(await el('plan').inputValue(),'24 fps | 6: Turn | 12: Smile');
    await el('take').selectOption('1');
    assert.ok(await el('restore-rate').isDisabled());
    await el('take').selectOption('0');
    await el('restore-rate').tap();
    await el('restore-rate').tap();
    assert.equal(await el('plan').inputValue(),'24 fps | 4: Turn | 8: Smile');
    await el('plan').fill('12 fps | 4: Jump | 5: Land');
    await el('compare').tap();
    assert.match(await el('compare-check').textContent(),/Same timing on every drawing/);
    await el('compare-close').tap();
    await el('plan').fill('Bad sheet');
    await el('compare').tap();
    assert.ok(await el('compare-play').isDisabled());
    await el('compare-close').tap();
    assert.ok(await el('undo').isDisabled());
    assert.deepEqual(errors,[]);
  });

test('a free animation brief results in one validated, editable exposure sheet',async()=>{
  const role=findSpecialist('cel-animator'),skill=roleSkill(role.id).pin;
  const approved={shape:'animation',role:role.id,ask:'Animate the take.',shared:'Catch a star and land.'};
  const run=(timing,connected=false)=>produceContribution({approved,role,skill,work:{roleId:role.id},guides:[],digest:fingerprint,connected,
    model:fixture(async({format,messages})=>{
      assert.match(JSON.parse(messages[1].content).poseLabels,/one fps/);
      assert.equal(format.properties.timing.properties.poses.items.properties.hold.type,'integer');
      return respond({...Object.fromEntries(format.required.map(id=>[id,textFor(id)])),timing});
    })});
  const poses=[{name:'Reach',hold:3},{name:'Catch',hold:4},{name:'Land',hold:7}];
  for(const connected of [false,true]){
    const result=await run({fps:12,poses},connected);
    assert.equal(result.data.contribution.fields.timing,'12 fps | 3: Reach | 4: Catch | 7: Land');
  }
  for(const count of [1,16,48]){
    const result=await run({fps:24,poses:Array(count).fill({name:'A',hold:2})});
    const sheet=timingPlan(result.data.contribution.fields.timing);
    assert.equal(sheet.poses.length,count);
    assert.ok(sheet.poses.every(p=>p.hold===2&&p.note==='A'));
  }
  for(const bad of [
    '24 fps | 2: Reach 24 fps | 3: Land',{fps:90,poses},{fps:24,poses:[]},
    {fps:24,poses:Array(49).fill({name:'R',hold:1})},
    {fps:24,poses:[...poses,{name:'24 fps',hold:2}]},{fps:24,poses:[...poses,{name:'Land',hold:0}]},
    {fps:24,poses:[...poses,{name:'Cut',hold:3,extra:true}]},
    {fps:24,poses:Array(7).fill({name:'Slow',hold:240})}
  ])await assert.rejects(run(bad,true));
});

test('a local animator separates the action from its frame range before offering an exposure sheet',async()=>{
  const role=findSpecialist('cel-animator'),skill=roleSkill(role.id).pin;
  const timing={count:2,fps:24,last:3},shared=targetLine(timing);
  const approved={shape:'animation',role:role.id,ask:'Animate a small jump.',shared,timing};
  let calls=0;
  const response=await produceContribution({approved,role,skill,work:{roleId:role.id},guides:[],digest:fingerprint,connected:false,
    model:fixture(async({format,messages})=>{
      const packet=JSON.parse(messages[1].content);
      assert.match(packet.poseLabels,/pose1 through pose2/u);
      const label=new RegExp(format.properties.pose1.pattern,'u');
      assert.ok(label.test('Push off'));
      assert.ok(label.test('跳躍'));
      for(const value of ['27','"bridge"','x\\y','a, b','x{y}','Hold\nStill'])assert.ok(!label.test(value));
      assert.ok(!label.test('Push off: 1-5\\n'));
      assert.equal(format.properties.hold1.type,'integer');
      const raw=Object.fromEntries(format.required.map(id=>[id,textFor(id)]));
      return respond({...raw,pose1:++calls===1?'Push off: 1-5':'Push off',hold1:5,pose2:'Float'});
    })});
  assert.equal(calls,2);
  assert.equal(response.data.contribution.fields.timing,'24 fps | 5: Push off | 3: Float');
});

test('a bounded animation can fill its whole budget or fit a reserved ending without another request',async()=>{
  const role=findSpecialist('cel-animator'),skill=roleSkill(role.id).pin;
  async function propose(timing,length){
    let calls=0;
    const approved={shape:'animation',role:role.id,ask:'Name poses.',shared:targetLine(timing),timing};
    const response=await produceContribution({approved,role,skill,work:{roleId:role.id},guides:[],digest:fingerprint,connected:true,
      model:fixture(async({format})=>{
        calls++;
        return respond(Object.fromEntries(format.required.map(id=>[id,
          id.startsWith('pose')?id.padEnd(length,'x'):id.startsWith('hold')?100:textFor(id)])));
      })});
    assert.equal(calls,1);
    return response.data.contribution.fields.timing;
  }
  const full=await propose({count:9,fps:24,last:null},18);
  assert.equal(full.length,240);
  const limited=await propose({count:4,fps:24,last:6,frames:24},12);
  assert.deepEqual(timingPlan(limited).poses.map(x=>x.hold),[6,6,6,6]);
  const short=await propose({count:4,fps:12,last:3,frames:7},12);
  assert.deepEqual(timingPlan(short).poses.map(x=>x.hold),[2,1,1,3]);
});

test('a phone creator sets the drawing plan before sending the work and can edit the proposed sheet',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:25000},async t=>{
  const timing={count:4,fps:24,last:6};
  const {s,p,saved}=await exercise(t,{key:'cel',limit:3,timing,brief:'Animate a lift.'});
  const {page,errors}=await visit(t,s,p,saved.id);
  const url=page.url();
  await page.getByRole('link',{name:'Open Cel Studio'}).click();
  const el=k=>page.locator('[data-cel="'+k+'"]');
  await page.getByText(/Matches the drawing plan/).waitFor();
  await el('plan').fill('24 fps | 3: Raise | 6: Settle');
  assert.match(await el('timing').innerText(),/Different from your plan/);
  await el('apply').click();
  assert.equal(await el('strip').locator('button').count(),2);
  await el('undo').click();
  await page.goto(url);
  await page.getByRole('link',{name:'Edit a copy'}).click();
  const ws=k=>page.locator('[data-ws-'+k+']');
  await ws('last').waitFor();
  assert.equal(await ws('last').inputValue(),'6');
  await ws('last').fill('8');
  await ws('rate').fill('12');
  await ws('poses').fill('5');
  await ws('frames').fill('10');assert.ok(await ws('save').isDisabled());
  await ws('frames').fill('24');
  await page.getByText('Preview the Canvas message').click();
  assert.match(await ws('question').innerText(),/5 poses at 12 fps · 24 frames total · hold the last for 8 frames/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await ws('save').click();
  await page.waitForURL(u=>u.href!==url&&/workspace\/[^/]{36}$/u.test(u.pathname));
  const copy=s.workflows.open(p,page.url().split('/').at(-1));
  assert.deepEqual(copy.plan.timing,{fps:12,count:5,last:8,frames:24});
  assert.equal(copy.parent,saved.id);
  assert.deepEqual(errors,[]);
});

test('an ordered mission preserves the saved assignment above lead advice and passes the exact prior draft',async t=>{
  const {packets,results,plan}=await exercise(t,{ordered:true});
  assert.deepEqual(results.map(r=>r.contribution?.shape),[undefined,'character','lines']);
  assert.equal(packets.length,3);
  assert.equal(packets[1].receiver,'Dialogue Specialist');
  assert.equal(packets[2].receiver,'Creator');
  assert.match(packets[2].handoff.assignment,/response/);
  assert.equal(packets[2].handoff.previous.text,results[1].answer);
  assert.ok(packets[2].assignment.includes(plan.jobs[1][1]));
});

async function unfinishedCrew(t,mode='mission',database){
  let stop=true;
  const {s,p,scopeId,worker,runner,packets}=await localCrewHost(t,'characters',false,mode,data=>{
    if(stop&&Object.hasOwn(data,'persona'))throw Error('Fixture only');
  },database);
  const {lead,goal,test,jobs}=workflows.get('characters');
  const plan={key:'characters',lead,goal,test,brief:'A clerk is holding a parcel.',jobs:structuredClone(jobs.slice(0,4))};
  const original=s.workflows.save(p,{plan,request:randomUUID(),parent:null});
  const passes=[['npc-writer','persona','dialogue-specialist'],['npc-writer','name','live-ai-character-engineer'],
    ['dialogue-specialist','return','live-ai-character-engineer']];
  const saved=s.workflows.save(p,{plan:{key:'sequence',passes},request:randomUUID(),parent:original.id});
  const subject='workflow.'+saved.id;
  const draft=studioWorkReview(s,p,subject);
  const mission=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
    roleIds:draft.crew,handoffLead:lead,studioWork:subject,reviewDraft:draft,question:draft.question},()=>{});
  const details=()=>s.missions.details(p,mission);
  if(mode==='mission')s.missions.authorize(p,mission,'mission',details().reviewKey);
  const drain=async()=>{
    for(let i=0;i<14;i++){
      if(!await worker.tick())return details().tasks;
      await runner.stop();
    }
    assert.fail('crew did not stop');
  };
  const before=await drain();
  assert.deepEqual(before.map(r=>r.run_state),['completed','failed','failed','completed','failed']);
  return {s,p,saved,mission,before,packets,runner,drain,restore:()=>{stop=false;},details};
}

test('retry an interrupted workflow without repeating a completed branch and keep the same field sources',async t=>{
  const {s,p,saved,mission,before,packets,drain,restore}=await unfinishedCrew(t);
  const retry=s.missions.retries;
  const view=()=>retry.view(p,mission);
  const offer=view();
  assert.deepEqual(offer?.choices?.map(c=>c.name),[1,2,4].map(i=>before[i].specialist));
  const count=packets.length;
  assert.throws(()=>retry.retry(p,mission,'changed'),{status:409});
  assert.throws(()=>retry.retry(randomUUID(),mission,offer.key),{status:409});
  let visited=0;
  assert.throws(()=>retry.retry(p,mission,offer.key,{},()=>{if(++visited===2)throw Error('No model.');}),/No model/);
  assert.equal(view().log.length,0);
  assert.equal(view().key,offer.key);
  retry.retry(p,mission,offer.key);
  retry.retry(p,mission,offer.key);
  assert.equal(view().log.length,3);
  assert.equal(view().key,undefined);
  const again=await drain();
  const last=view();
  assert.notEqual(last.key,offer.key);
  assert.ok(last.choices.every(c=>c.number===3));
  assert.notEqual(again[1].delivery_id,before[1].delivery_id);
  assert.equal(s.ollamaJobs.status(before[1].delivery_id,Date.now()).status,'failed');
  retry.retry(p,mission,offer.key);
  assert.equal(view().log.length,3);
  restore();
  retry.retry(p,mission,last.key);
  const after=await drain();
  assert.equal(packets.length,count+4);
  for(const [i,row] of after.entries()){
    assert.equal(row.id,before[i].id);
    assert.equal(row.input,before[i].input);
    assert.equal(row.run_state,'completed',row.last_error??row.answer);
    if(i===0||i===3)assert.equal(row.delivery_id,before[i].delivery_id);
  }
  assert.equal(view().log.length,6);
  assert.equal(view().key,undefined);
  assert.equal(s.workflows.details(p,saved.id).threads.length,1);
  const thread=s.workflows.details(p,saved.id).threads[0];
  assert.deepEqual(thread.tasks[4].sources.map(f=>f.task),[before[1].id,before[2].id]);
  assert.deepEqual(packets.at(-1).handoff.read.map(r=>r.proposal),[textFor('name'),textFor('return')]);
  assert.doesNotMatch(JSON.stringify(packets.at(-1)),/Fixture only|Keep the lost parcel hidden/);
});

import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {mkdir} from 'node:fs/promises';

test('a connected crew retry survives a version 264 upgrade, backup, relocation and reopen',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-crew-recovery-'));
  const state=join(root,'state'),database=join(state,'studio.sqlite');
  await mkdir(state);
  const fixture=openStudio(database);
  const known=fixture.createProject({media:'film',title:'Prior project',creator:'Test',description:'Keep this.'});
  fixture.close();
  // Recreate the previous schema on this disposable database.
  const prior=new DatabaseSync(database);
  try{prior.exec('DROP TABLE workflow_retry; PRAGMA user_version=264;');}
  finally{prior.close();}
  const {s,p,saved,mission,before,restore,drain}=await unfinishedCrew(t,'mission',database);
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  assert.equal(s.project(known).title,'Prior project');
  const {key}=s.missions.retries.view(p,mission);
  s.missions.retries.retry(p,mission,key);
  restore();
  const after=await drain();
  assert.ok(after.every(t=>t.run_state==='completed'));
  const copy=join(root,'backup'),relocated=join(root,'relocated');
  const backup=await backupStudio(state,copy);
  assert.ok(backup.schema>=265);
  await restoreStudioBackup(copy,relocated);
  const reopened=openStudio(join(relocated,'studio.sqlite'));
  try{
    const rows=reopened.missions.details(p,mission).tasks;
    assert.deepEqual(rows.map(t=>t.delivery_id),after.map(t=>t.delivery_id));
    assert.equal(reopened.ollamaJobs.status(before[1].delivery_id,Date.now()).status,'failed');
    assert.deepEqual(reopened.missions.retries.view(p,mission),s.missions.retries.view(p,mission));
    const thread=reopened.workflows.details(p,saved.id).threads[0];
    assert.equal(thread.tasks[4].sources[1].task,before[2].id);
    reopened.missions.retries.retry(p,mission,key);
    assert.equal(reopened.missions.claim(Date.now()),null);
  }finally{reopened.close();}
});

test('a crew retry respects pauses, workflow decisions and the active planning scope',async t=>{
  const {s,p,mission,saved}=await unfinishedCrew(t,'yolo');
  const {retries}=s.missions;
  const token=retries.view(p,mission).key;
  const reject=()=>assert.throws(()=>retries.retry(p,mission,token),{status:409});
  s.missions.setPaused(p,mission,true);
  reject();
  s.missions.setPaused(p,mission,false);
  s.workflows.decide(p,saved.id,{base:null,state:'changes',result:'Hold the dialogue.',revisionId:null});
  reject();
  const scope=s.missions.scope(p);
  s.missions.saveScope(p,{workspace:scope.workspace,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  reject();
  assert.match(retries.view(p,mission).reason,/permissions/);
});

test('on a phone, return to a connected conversation after approving just the missing assignments',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
    const {s,p,saved,mission,runner,restore,drain}=await unfinishedCrew(t);
    const room=saved.id+'?room='+mission;
    const {page,errors}=await visit(t,s,p,room,true,undefined,runner);
    const url=page.url();
    const control=page.locator('[data-tk-mission]');
    await control.filter({hasText:'Check stopped tasks'}).tap();
    await page.waitForURL('**/missions/'+mission+'#crew-retry');
    const panel=page.locator('#crew-retry');
    const token=await panel.locator('[name=key]').inputValue();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.match(await panel.innerText(),/2 completed replies stay in place/);
    const submit=page.url().split('#')[0]+'/retry-crew';
    const request=(body,origin=new URL(submit).origin)=>page.request.post(submit,{headers:{origin},form:body,maxRedirects:0});
    assert.equal((await request({key:token},'https://example.invalid')).status(),403);
    assert.equal((await request({key:token,hidden:'extra'})).status(),400);
    assert.equal((await request({key:'invalid'})).status(),409);
    restore();
    await panel.getByRole('button',{name:'Approve and retry 3 assignments'}).tap();
    await panel.getByText('Previous attempts').waitFor();
    assert.equal((await request({key:token})).status(),303);
    await drain();
    await page.locator('[data-meeting-room]').tap();
    await page.waitForURL(url);
    await page.locator('[data-tk-total]').filter({hasText:'5 of 5 done'}).waitFor();
    assert.deepEqual(errors,[]);
  });

test('a paused connected mission resumes at its own exact fields, including two sources and an independent seat',async t=>{
  const passes=[['npc-writer','persona','dialogue-specialist'],['npc-writer','name','live-ai-character-engineer'],
    ['dialogue-specialist','return','live-ai-character-engineer']];
  const {packets,results,draft,s,p,saved,scopeId}=await exercise(t,{ordered:true,limit:4,passes,stopAfter:3});
  assert.equal(packets.length,5);
  assert.equal(packets[1].receiver,'Dialogue Specialist, Live AI Character Engineer');
  assert.deepEqual(packets[1].handoff.read,[]);
  assert.deepEqual(packets[2].handoff.read,[{author:results[1].specialist,label:'Persona',proposal:textFor('persona')}]);
  assert.deepEqual(packets[3].handoff.read,[]);
  assert.deepEqual(packets[4].handoff.read,[
    {author:results[1].specialist,label:'Character',proposal:textFor('name')},
    {author:results[2].specialist,label:'Return visit',proposal:textFor('return')}
  ]);
  assert.equal(packets[4].receiver,'Creator');
  assert.ok(packets.slice(1).every(q=>!q.handoff.previous));
  assert.ok(!JSON.stringify(packets[4]).includes(textFor('persona')));
  const input={kind:'direct',scopeId,requestId:randomUUID(),roleIds:draft.crew,handoffLead:draft.lead,
    studioWork:draft.subject,reviewDraft:draft,question:draft.question};
  const create=data=>s.missions.draftCanvasQuestion(p,{...input,...data},()=>{});
  for(const change of [{question:draft.question+' More.'},{roleIds:draft.crew.toReversed()},
    {handoffLead:'creative-director'},{teamPlan:true}]){
    assert.throws(()=>create(change),/connections/);
  }
  assert.equal(s.workflows.details(p,saved.id).threads.length,1);
  const parallel=create({handoffLead:undefined});
  assert.ok(s.missions.details(p,parallel).tasks.every(row=>!JSON.parse(row.input).canvasQuestion.routing));
  const scope=s.missions.scope(p);
  const next=s.missions.saveScope(p,{workspace:scope.workspace,mode:'yolo',actions:['plan'],agentIds:[specialistConsultant.id]});
  const start={requestId:randomUUID(),scopeId:next};
  const auto=create(start);
  assert.equal(create(start),auto);
  assert.equal(s.missions.details(p,auto).state,'ready');
});

test('connections reject backward transfers, duplicates, forged fields and foreign sources',async t=>{
  const {s,p,saved}=await exercise(t,{limit:3});
  const save=passes=>s.workflows.save(p,{request:randomUUID(),parent:saved.id,plan:{key:'sequence',passes}});
  const edge=['npc-writer','name','dialogue-specialist'];
  for(const list of [[edge,edge],[['npc-writer','name','npc-writer']],[['npc-writer','input','dialogue-specialist']],
    [['npc-writer','__proto__','dialogue-specialist']],[['other','name','npc-writer']],
    [['dialogue-specialist','return','npc-writer']],[['npc-writer','persona','nobody']],null,[null],
    ['name','persona','canon','check'].map(field=>['npc-writer',field,'dialogue-specialist'])]){
    assert.throws(()=>save(list));
  }
  const other=s.createProject({media:'film',title:'Elsewhere',creator:'Test',description:'Private'});
  assert.throws(()=>s.workflows.save(other,{request:randomUUID(),parent:saved.id,plan:{key:'sequence',passes:[edge]}}));
  assert.equal(s.workflows.history(p).items.length,1);
  assert.throws(()=>s.workflows.save(p,{request:randomUUID(),parent:saved.id,plan:{key:'sequence',passes:[edge],lead:'producer-coordinator'}}));
});

test('on a phone a connected crew shows who receives each field before the Canvas mission',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:24000},async t=>{
  const {s,p,saved}=await exercise(t,{limit:3});
  const {page,errors}=await visit(t,s,p,saved.id);
  await page.locator('.ws-route>details>summary').click();
  const form=page.locator('[data-ws-sequence]');
  const hints=form.locator('[data-ws-reason]:visible');
  assert.equal(await hints.count(),2);
  assert.match(await hints.first().innerText(),/voice/u);
  assert.equal(await form.locator('input:checked').count(),4);
  await form.locator('[data-ws-clear-sequence]').click();
  assert.equal(await hints.count(),0);
  await form.locator('[data-ws-use-suggested]').click();
  assert.equal(await hints.count(),2);
  await form.locator('[data-ws-clear-sequence]').click();
  const row=form.locator('[data-ws-recipient]').last();
  await row.locator('summary').first().click();
  await row.getByRole('checkbox',{name:'Persona'}).check();
  await row.getByRole('checkbox',{name:'Return visit'}).check();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await form.locator('[type=submit]').click();
  const recipients=page.locator('[data-ws-receivers] li');
  await recipients.first().waitFor();
  assert.match(await recipients.nth(1).innerText(),/No earlier draft/);
  assert.match(await recipients.last().innerText(),/NPC Writer · Persona, Dialogue Specialist · Return visit/);
  const id=s.workflows.history(p).items[0].id;
  assert.equal(s.workflows.open(p,id).parent,saved.id);
  assert.equal(s.workflows.open(p,saved.id).plan.sequence,undefined);
  assert.equal(s.workflows.details(p,id).threads.length,0);
  await page.locator('.ws-route>details>summary').click();
  const assigned=()=>form.locator('input:checked').evaluateAll(nodes=>nodes.map(el=>el.value));
  const initial=await assigned();
  assert.equal(initial.length,2);
  await form.locator('[data-ws-use-suggested]').click();
  assert.equal((await assigned()).length,4);
  await form.locator('[data-ws-reset-sequence]').click();
  assert.deepEqual(await assigned(),initial);
  assert.equal(await hints.count(),0);
  await page.locator('[data-ws-canvas]').click();
  const team=page.getByRole('dialog',{name:'Ask the team'});
  await team.waitFor();
  assert.equal(s.workflows.details(p,id).threads.length,0);
  await team.locator('[data-apply]').click();
  const written=page.waitForResponse(r=>r.request().method()==='POST');
  await page.locator('[data-send]').click();
  assert.equal((await written).status(),201);
  const thread=s.workflows.details(p,id).threads[0];
  assert.equal(thread.state,'draft');
  const report=s.missions.details(p,thread.mission);
  assert.equal(report.tasks.length,4);
  assert.deepEqual(JSON.parse(report.tasks[3].input).canvasQuestion.routing.take.map(t=>t.task),
    report.tasks.slice(1,3).map(r=>r.id));
  assert.deepEqual(errors,[]);
});

test('fixed creator fields bypass the model, follow an exact connection and keep credit into production',async t=>{
  const locks=[['npc-writer','name','Iris'],['dialogue-specialist','choice','Return the cracked lens.']];
  const ctx=await exercise(t,{locks,ordered:true,passes:[['npc-writer','name','dialogue-specialist']]});
  const {s,p,packets,results,draft,saved,scopeId}=ctx;
  assert.equal(packets[1].fields.name,undefined);
  assert.equal(packets[1].creatorDecisions.name,'Iris');
  assert.equal(packets[2].handoff.read[0].proposal,'Iris');
  assert.equal(packets[2].fields.choice,undefined);
  assert.equal(results[1].contribution.fields.name,'Iris');
  assert.deepEqual(results[1].contribution.held,['name']);
  assert.equal(results[2].contribution.fields.choice,locks[1][2]);
  assert.ok(packets[2].brief.includes('Iris'));
  const item=contributions(s,p,saved.id);
  const id=s.workflowOutputs.save(p,saved.id,item);
  const actual=s.workflowOutputs.open(p,saved.id,id);
  assert.equal(actual.fields.name,'Iris');
  assert.equal(actual.links.name.name,'Creator with NPC Writer');
  assert.equal(actual.links.persona.name,'NPC Writer');
  const one=studioWorkReview(s,p,draft.subject+'.J2');
  assert.ok(one.question.includes('Iris'));
  const child=s.workflows.save(p,{parent:saved.id,request:randomUUID(),
    plan:{key:'solo',role:'casting-director',brief:'Make a casting call.',
      take:[results[1].id+'.name.'+draftStamp(results[1])]}});
  assert.match(studioWorkReview(s,p,'workflow.'+child.id).question,/Creator wording via NPC Writer · Character · Iris/);
  assert.throws(()=>s.missions.draftCanvasQuestion(p,{kind:'direct',requestId:randomUUID(),scopeId,
    roleIds:draft.crew,reviewDraft:draft,studioWork:draft.subject,question:draft.question+' New.'},()=>{}),/fixed fields/);
  const save=values=>s.workflows.save(p,{plan:{key:'decisions',values},parent:saved.id,request:randomUUID()});
  for(const bad of [[locks[0],locks[0]],[['npc-writer','name','  new ']],
    [['npc-writer','name','Name\nother']],[['npc-writer','name','n'.repeat(65)]],
    [['npc-writer','name','']], [['npc-writer','check','My rule.']], [['npc-writer','__proto__','X']],
    [['npc-writer','x','Name']],[['npc-writer','choice','Name']], [['not-present','name','Sam']],null]){
    assert.throws(()=>save(bad));
  }
  const reset=save([]);
  assert.equal(reset.plan.locks,undefined);
  assert.deepEqual(reset.plan.sequence,saved.plan.sequence);
  assert.equal(s.workflows.open(p,saved.id).plan.locks.length,2);
});

test('the improvement council cannot replace creator wording, including on a targeted revision',async t=>{
  const play='gameplay-designer';
  const ctx=await exercise(t,{key:'design',locks:[[play,'loop','Tap once to glide.']]});
  const {s,p,saved,scopeId}=ctx;
  const mission=s.missions.critiques.request(p,saved.id,pick(s,p,saved.id,scopeId));
  await judge(t,{...ctx,mission});
  const [review]=s.missions.critiques.recent(p,saved.id);
  assert.equal(review.packet.sources['D1.loop'].fixed,true);
  assert.deepEqual(review.revise.targets,[]);
  assert.throws(()=>studioWorkReview(s,p,'redraft.'+mission),{status:404});
  const other=await exercise(t,{key:'design',locks:[[play,'fantasy','Glide above a valley.']]});
  const jury=other.s.missions.critiques;
  const id=jury.request(other.p,other.saved.id,pick(other.s,other.p,other.saved.id,other.scopeId));
  await judge(t,{...other,mission:id});
  const draft=studioWorkReview(other.s,other.p,'redraft.'+id);
  assert.deepEqual(draft.locked[play],{fantasy:'Glide above a valley.'});
  assert.equal(draft.revision.field,'loop');
  const post=other.s.missions.draftCanvasQuestion(other.p,{kind:'direct',scopeId:other.scopeId,requestId:randomUUID(),
    roleIds:draft.crew,studioWork:draft.subject,reviewDraft:draft,question:draft.question},()=>{});
  other.s.missions.authorize(other.p,post,'mission',other.s.missions.details(other.p,post).reviewKey);
  for(let i=0;i<2;i++){assert.equal(await other.worker.tick(),true);await other.runner.stop();}
  const task=other.s.workflows.details(other.p,other.saved.id).threads[0].tasks[0];
  assert.equal(task.contribution.fields.fantasy,'Glide above a valley.');
  assert.deepEqual(task.contribution.held,['fantasy']);
  assert.equal(task.contribution.fields.loop,'Release once to land.');
});

test('a phone creator locks a name and previews the exact approved fields before sending',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:25000},async t=>{
  const {s,p,saved}=await exercise(t);
  const {page,errors}=await visit(t,s,p,saved.id);
  const form=page.locator('[data-ws-protect]');
  await page.locator('.ws-fixed>details>summary').click();
  await form.locator('summary').first().click();
  const name=form.locator('[data-lock=name]');
  await name.fill('Iris  Bell');
  assert.equal(await form.locator('[type=submit]').isDisabled(),true);
  await name.fill('Iris Bell');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await form.locator('[type=submit]').click();
  await page.locator('[data-ws-protected]').waitFor();
  const id=s.workflows.history(p).items[0].id;
  const current=s.workflows.open(p,id);
  assert.equal(current.parent,saved.id);
  assert.equal(current.plan.locks[0].value,'Iris Bell');
  assert.equal(s.workflows.open(p,saved.id).plan.locks,undefined);
  await page.locator('[data-ws-parallel]').click();
  const team=page.getByRole('dialog',{name:'Ask the team'});
  await team.waitFor();
  assert.match(await page.locator('#lc-text').inputValue(),/Keep · NPC Writer · Character · Iris Bell/);
  assert.equal(s.workflows.details(p,id).threads.length,0);
  await team.locator('[data-apply]').click();
  const response=page.waitForResponse(r=>r.request().method()==='POST');
  await page.locator('[data-send]').click();
  assert.equal((await response).status(),201);
  const thread=s.workflows.details(p,id).threads[0];
  const report=s.missions.details(p,thread.mission);
  assert.equal(JSON.parse(report.tasks[0].input).canvasQuestion.contribution.fixed.name,'Iris Bell');
  assert.equal(JSON.parse(report.tasks[1].input).canvasQuestion.contribution.fixed,undefined);
  assert.deepEqual(errors,[]);
});

test('rewriting a job leaves its form open to the creator’s actual request',async t=>{
  const {results}=await exercise(t,{replace:true});
  assert.deepEqual(results.map(r=>r.contribution.shape),['piece','lines']);
});

test('wording checks withhold excluded phrases and reuse only the available local repair',async()=>{
  const {compareWords,offBrief,phrases}=await import('../src/workspace/wording.mjs');
  assert.equal(phrases(['Blue door','blue-door']),null);
  assert.ok(offBrief('A BLUE—door appears.',['blue door']));
  assert.ok(offBrief('E\u0301QUIPE',['équipe']));
  assert.ok(!offBrief('The forecourt glows.',['court']));
  assert.ok(!offBrief('A C++ module.',['C#']));
  const hits=compareWords('Flash by the door.','A flash.', ['door']);
  assert.equal(hits.map(row=>row.text).join(''),'Flash by the door.');
  assert.deepEqual(hits.filter(row=>row.kind).map(row=>row.kind),['shared','omit']);
  const role=findSpecialist('npc-writer'),skill=roleSkill(role.id).pin;
  const input={approved:{shape:'character',role:role.id,ask:'Write a character.',shared:'A station.',omit:['entrance','trap door']},
    role,skill,work:{roleId:role.id},guides:[],digest:fingerprint};
  const source=Object.fromEntries(fieldList('character').map(([id])=>[id,textFor(id)]));
  const unwanted={...source,canon:'The entrance is sealed.',handoff:'Test the TRAP-DOOR.'};
  for(const connected of [true,false]){
    let calls=0;
    const model=fixture(async({format})=>{
      calls++;
      return respond(Object.fromEntries(format.required.map(k=>[k,unwanted[k]])));
    });
    await assert.rejects(produceContribution({...input,connected,model}),/excluded phrase/);
    assert.equal(calls,connected?1:2);
  }
  const model=fixture(async({format,messages})=>{
    if(format.required.length>2)return respond(unwanted);
    assert.deepEqual(format.required,['canon','handoff']);
    const packet=JSON.parse(messages[1].content);
    assert.equal(packet.preserved.name,source.name);
    assert.ok(!JSON.stringify(packet.preserved).includes('entrance'));
    return respond({canon:source.canon,handoff:source.handoff});
  });
  const fixed=await produceContribution({...input,connected:false,model});
  assert.deepEqual(fixed.data.contribution.fields,source);
});

test('missing, partial, misattributed or tool-requesting replies cannot become contributions',async()=>{
  const role=findSpecialist('npc-writer'),skill=roleSkill(role.id).pin;
  const input={approved:{shape:'character',role:role.id,ask:'Write a character.',shared:'A station.'},
    role,skill,work:{roleId:role.id},guides:[],digest:fingerprint,connected:true};
  let calls=0;
  const values=Object.fromEntries(fieldList('character').map(([id])=>[id,textFor(id)]));
  for(const bad of [{...respond(values),truncated:true},respond({...values,test:'x'}),respond({...values,name:' '}),
      respond({...values,check:'I tested the level.'}),respond({...values,canon:values.name}),respond({}),
      {complete:true,message:{role:'assistant',content:JSON.stringify(values),tool_calls:[{}]}}]){
    calls=0;
    await assert.rejects(produceContribution({...input,model:fixture(async()=>{calls++;return bad;})}));
    assert.equal(calls,1);
  }
  const model=fixture(async()=>respond(values));
  await assert.rejects(produceContribution({...input,model,skill:{...skill,version:'wrong'}}));
  await assert.rejects(produceContribution({...input,model,digest:'new'}));
  const good=await produceContribution({...input,model});
  const row={state:'completed',answer:good.answer,result:JSON.stringify(good.data),shape:'character'};
  assert.deepEqual(readContribution(row),good.data.contribution);
  for(const changed of [{answer:'substitute'},{shape:'lines'},{state:'queued'},{result:'bad'}]){
    assert.equal(readContribution({...row,...changed}),null);
  }
});

test('a complete name or title at the character limit needs no punctuation',async()=>{
  for(const [shape,field,id] of [['character','name','npc-writer'],['scene','title','screenwriter']]){
    const role=findSpecialist(id),skill=roleSkill(id).pin;
    const fields=Object.fromEntries(fieldList(shape).map(([k,,max])=>[k,field===k?'A'.repeat(max):textFor(k)]));
    const reply=await produceContribution({approved:{shape,role:id,ask:'Preserve the name.',shared:'A station.'},
      role,skill,work:{roleId:id},guides:[],digest:fingerprint,connected:true,model:fixture(async()=>respond(fields))});
    assert.equal(reply.data.contribution.fields[field],fields[field]);
  }
});

test('copied field guidance cannot travel as a lead recommendation or trigger a second subscription call',async()=>{
  const role=findSpecialist('technical-art-lead'),skill=roleSkill(role.id).pin;
  const fields={pick:'Cut on the nod.',basis:'The signal is visible.',cost:'The pause is shorter.',
    check:'Watch the shot muted.',handoff:'Ask the Editor for a trim.'};
  const input={approved:{shape:'choiceRequest',role:role.id,ask:'Recommend an action.',shared:'An actor nods at the gate.'},
    role,skill,work:{roleId:role.id},guides:[],digest:fingerprint,connected:false};
  const calls=[];
  const model=fixture(async({format,messages})=>{
    const packet=JSON.parse(messages[1].content);
    calls.push(format.required);
    if(calls.length===1)return respond({...fields,pick:packet.fields.pick+' '+fields.pick,
      basis:fields.basis+' One short sentence.'});
    assert.ok(!Object.hasOwn(packet.preserved,'pick'));
    assert.equal(packet.preserved.handoff,fields.handoff);
    return respond({pick:fields.pick,basis:fields.basis});
  });
  assert.deepEqual((await produceContribution({...input,model})).data.contribution.fields,fields);
  assert.deepEqual(calls[1],['pick','basis']);
  let count=0;
  const bad=fixture(async({messages})=>{
    count++;
    return respond({...fields,pick:JSON.parse(messages[1].content).fields.pick});
  });
  await assert.rejects(produceContribution({...input,connected:true,model:bad}));
  assert.equal(count,1);
});

test('a director repairs a stray instruction or decoder loop before a handoff',async()=>{
  const role=findSpecialist('film-director'),skill=roleSkill(role.id).pin;
  const input={approved:{role:role.id,shape:craftId(role.id),ask:'Direct one silent beat.',shared:'The lantern dips.'},
    role,skill,work:{roleId:role.id},guides:[],digest:fingerprint,connected:false};
  const clean={intent:'Keep the last light alive.',blocking:'Cross left when the lantern dips.',
    choice:'Hold on the wick until it steadies.',check:'Watch for a clear silhouette.',handoff:'Check the eyeline in shot two.'};
  for(const debris of ['check,handoff,receiver:','Handoff, receiver: ','0.'.repeat(14),'blocking_initial_marks_crossing_and_change_of_distance_and_motivation','choice_to_hold_or_hide_1.']){
    const bad={...clean,intent:clean.intent+'\n'+debris};
    const calls=[];
    const outcome=await produceContribution({...input,model:fixture(async({format,messages})=>{
      calls.push(format.required);
      if(calls.length===1)return respond(bad);
      const repair=JSON.parse(messages[1].content);
      assert.doesNotMatch(messages[1].content,/blocking_initial_marks|0\.0\.0\.0\.|choice_to_hold_or_hide|handoff,\s*receiver:/iu);
      assert.equal(repair.preserved.intent,undefined);
      assert.equal(repair.preserved.blocking,clean.blocking);
      return respond({intent:clean.intent});
    })});
    assert.deepEqual(calls[1],['intent']);
    assert.deepEqual(outcome.data.contribution.fields,clean);
    let tries=0;
    await assert.rejects(produceContribution({...input,connected:true,model:fixture(async()=>{tries++;return respond(bad);})}));
    assert.equal(tries,1);
    tries=0;
    await assert.rejects(produceContribution({...input,model:fixture(async()=>{tries++;return respond(tries===1?bad:{intent:bad.intent});})}));
    assert.equal(tries,2);
  }
  for(const text of ['Display the label handoff,receiver:','Audio path, receiver:']){
    const proposed=await produceContribution({...input,approved:{...input.approved,
      shared:text.startsWith('Display')?'Write exactly “handoff,receiver:”':'The lantern dips.'},connected:true,
      model:fixture(async()=>respond({...clean,choice:text}))});
    assert.equal(proposed.data.contribution.fields.choice,text);
  }
  const label='blocking_entrance_left_to_landing_right_second_take_clean';
  const held=await produceContribution({...input,approved:{...input.approved,shared:'Keep '+label},
    model:fixture(async()=>respond({...clean,choice:'Hold on '+label+' at 1.0.0.'}))});
  assert.ok(held.data.contribution.fields.choice.includes(label));
});

test('a locally clipped answer gets one repair for just the unfinished field before it can travel',async()=>{
  const role=findSpecialist('npc-writer'),skill=roleSkill(role.id).pin;
  const values=Object.fromEntries(fieldList('character').map(([k])=>[k,textFor(k)]));
  const bad={...values,persona:'a'.repeat(306)+' and'};
  const calls=[];
  const input={approved:{shape:'character',role:role.id,ask:'Character profile',shared:'A station.'},
    role,skill,work:{roleId:role.id},guides:[],digest:fingerprint,connected:false};
  const good=await produceContribution({...input,model:fixture(async({format,messages})=>{
    calls.push(format.required);
    if(calls.length===1)return respond(bad);
    const repair=JSON.parse(messages[1].content);
    assert.equal(repair.preserved.name,'Rook');
    assert.equal(repair.preserved.persona,undefined);
    return respond({persona:values.persona});
  })});
  assert.deepEqual(good.data.contribution.fields,values);
  assert.deepEqual(calls[1],['persona']);
  let n=0;
  await assert.rejects(produceContribution({...input,connected:true,model:fixture(async()=>{n++;return respond(bad);})}));
  assert.equal(n,1);
  await assert.rejects(produceContribution({...input,model:fixture(async()=>respond(bad))}));
  const legacy={state:'completed',shape:'character',result:JSON.stringify({contribution:{edition:1,shape:'character',fields:bad}}),
    answer:fieldList('character').map(([k,label])=>label+' · '+bad[k]).join('\n')};
  assert.deepEqual(readContribution(legacy).fields,bad);
});

test('a mixed lesson gets one local repair for the affected thought and no connected retries',async()=>{
  const role=findSpecialist('sound-effects-designer');
  const input={approved:{shape:'lesson',role:role.id,ask:'Teach one sound cue.',shared:'A shoreline filmed at 50 mm.'},
    role,skill:roleSkill(role.id).pin,work:{roleId:role.id},guides:[],digest:fingerprint,connected:false};
  const fields={answer:'Listen at the waterline.',why:'A quiet shore can feel further away.',
    action:'Raise the tide sound slightly.',check:'Compare near and far.',handoff:'Did the shore feel closer?'};
  const mixed={...fields,why:fields.why+' action> Increase the volume.'};
  const calls=[];
  const good=await produceContribution({...input,model:fixture(async({format,messages})=>{
    const body=JSON.parse(messages[1].content);
    calls.push(format.required);
    if(calls.length===1)return respond(mixed);
    assert.equal(body.preserved.action,fields.action);
    assert.ok(!JSON.stringify(body).includes('Increase the volume.'));
    return respond({why:fields.why});
  })});
  assert.deepEqual(calls[1],['why']);
  assert.deepEqual(good.data.contribution.fields,fields);
  const more={...mixed,why:fields.why+' Action: Increase the volume.',
    action:fields.action+' Check: Compare both.',check:fields.check+' Handoff,?',handoff:fields.handoff+' Handoff,?'};
  const fixed=await produceContribution({...input,model:fixture(async({format})=>{
    if(format.required.length===5)return respond(more);
    assert.deepEqual(format.required,['why','action','check','handoff']);
    return respond(Object.fromEntries(format.required.map(k=>[k,fields[k]])));
  })});
  assert.deepEqual(fixed.data.contribution.fields,fields);
  const comparison={...fields,check:'If action > threshold, compare the timing.'};
  const valid=await produceContribution({...input,connected:true,model:fixture(async()=>respond(comparison))});
  assert.equal(valid.data.contribution.fields.check,comparison.check);
  let count=0;
  await assert.rejects(produceContribution({...input,connected:true,model:fixture(async()=>{count++;return respond(mixed);})}));
  assert.equal(count,1);
  await assert.rejects(produceContribution({...input,model:fixture(async({format})=>respond(
    format.required.length===1?{why:mixed.why}:mixed))}));
  const legacy={state:'completed',shape:'lesson',result:JSON.stringify({contribution:{edition:1,shape:'lesson',fields:mixed}}),
    answer:fieldList('lesson').map(([k,label])=>label+' · '+mixed[k]).join('\n')};
  assert.deepEqual(readContribution(legacy).fields,mixed);
});

test('every roster member has an individual delivery, linked to the right role and usable by the council',async()=>{
  const roster=[...studioLeadership,...specialistTeams.flatMap(t=>[t.lead,...t.specialists])];
  assert.deepEqual(Object.keys(craftFields).sort(),roster.map(x=>'craft-'+x.id).sort());
  for(const role of roster){
    const shape=craftId(role.id),columns=specialty(role.id);
    assert.equal(columns.length,3,role.id);
    assert.equal(expectedShape('spark',role.id,roleSkill(role.id).purpose),shape);
    const fields=fieldList(shape);
    assert.equal(new Set(fields.map(f=>f[0])).size,5);
    assert.ok(columns.reduce((n,row)=>n+row[2],0)*6<=4700);
    const output=await produceContribution({approved:{role:role.id,shape,ask:'Design a return visit.',shared:'A quiet harbor.'},
      role,skill:roleSkill(role.id).pin,work:{roleId:role.id},guides:[],digest:fingerprint,connected:true,
      model:fixture(async({format,messages})=>{
        const {fields:guidance}=JSON.parse(messages[1].content);
        assert.deepEqual(format.required,fields.map(f=>f[0]));
        for(const [id,label,size,guide] of fields){
          assert.match(id,/^[a-z][A-Za-z]+$/u);
          assert.ok(label&&guide.length>24);
          if(shape==='craft-cel-animator'&&id==='timing'){
            const {poses,fps}=format.properties.timing.properties;
            assert.equal(fps.type,'integer');
            assert.equal(poses.items.properties.hold.type,'integer');
            assert.equal(poses.maxItems,48);
            assert.match(JSON.parse(messages[1].content).poseLabels,/one fps/);
          }else{
            assert.equal(format.properties[id].maxLength,size);
            const specific=['craft-film-director','craft-editor'].includes(shape)&&eventFields[shape]?.[id];
            if(specific){
              assert.equal(guidance[id],specific);
              assert.equal(format.properties[id].description,specific);
            }else assert.ok(guidance[id].includes(guide));
          }
        }
        const data=Object.fromEntries(fields.map(([id])=>[id,format.properties[id].enum?.[0]??'A proposed '+id+'.']));
        if(shape==='craft-cel-animator')data.timing={fps:24,poses:[{name:'Reach',hold:3},{name:'Land',hold:2}]};
        return respond(data);
      })});
    if(shape==='craft-cel-animator')assert.equal(output.data.contribution.fields.timing,'24 fps | 3: Reach | 2: Land');
    const row={shape,role:role.id,state:'completed',result:JSON.stringify(output.data),answer:output.answer};
    assert.equal(readContribution(row)?.shape,shape);
    assert.equal(readContribution({...row,role:'someone-else'}),null);
  }
  for(const w of workflows.values())for(const [role,task] of w.jobs){
    assert.notEqual(expectedShape(w.key,role,task),'piece');
    assert.equal(expectedShape(w.key,role,'Give me my own format.'),'piece');
  }
});

test('independent roles have distinct questions, and the preview follows a change in assignment',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:25000},async t=>{
  const {s,p,saved,results}=await exercise(t,{key:'layout',limit:5,brief:'A climbing route with a shortcut.'});
  const keys=results.map(r=>Object.keys(r.contribution.fields).slice(0,3));
  assert.deepEqual(keys.slice(0,2),[['graph','legend','orientation'],['route','checkpoint','read']]);
  const {page,errors}=await visit(t,s,p,saved.id);
  const url=page.url();
  await page.goto(url.replace(/workspace\/[^/]+$/u,'team/level-designer'));
  await page.locator('[data-specialty] summary').click();
  assert.match(await page.locator('[data-specialty]').innerText(),/Level route/);
  await page.goto(url);
  const fields=page.locator('[data-ws-return]');
  assert.match(await fields.nth(1).innerText(),/Level route · Checkpoint/);
  await page.getByRole('link',{name:'Edit a copy'}).click();
  const job=page.locator('[data-ws-ask]').nth(1);
  await job.waitFor();
  assert.match(await fields.nth(1).innerText(),/Level route/);
  await job.fill('Just write a sign.');
  assert.match(await fields.nth(1).innerText(),/Open draft/);
  await job.fill(saved.plan.jobs[1][1]);
  assert.match(await fields.nth(1).innerText(),/Level route/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  assert.deepEqual(errors,[]);
});

test('lesson arithmetic stays out of ambiguous timecodes and grouped numbers',()=>{
  assert.match(lessonContext('At 24 fps compare frame 1000 and frame 1025.'),/25 frames \(about 1042 ms/);
  assert.match(lessonContext('At 23.976 fps, frame 7 vs frame 6.'),/1 frame \(about 42 ms/);
  for(const text of ['frame 1,000 and frame 1,025','frame 1 000 and frame 1010',
    'frame 1.4 and frame 9','frame 1:00 and frame 2:15','frame 9 and frame 1 and frame 15']){
    assert.doesNotMatch(lessonContext(text),/The gap/);
  }
});

test('each specialist can teach or produce and a lesson keeps the selected role through approval',async t=>{
  await assignedLesson(t);
});
async function assignedLesson(t){
  const {s,p,packets,worker,runner,scopeId}=await localCrewHost(t,'board',false,'mission');
  const brief='At 24 fps, my mouth opens on frame 12 and I hear the voice on frame 15. How do I compare them?';
  const save=(role,teach,request=randomUUID())=>s.workflows.save(p,{request,parent:null,plan:{key:'solo',role,brief,teach}});
  for(const {id} of [...studioLeadership,...specialistTeams.flatMap(team=>[team.lead,...team.specialists])]){
    const task=save(id,true);
    const draft=studioWorkReview(s,p,'workflow.'+task.id);
    assert.deepEqual(draft.crew,[id]);
    assert.deepEqual(draft.shapes,{[id]:'lesson'});
    assert.match(draft.question,/Teach one technique/);
  }
  const role='lip-sync-timing-specialist',request=randomUUID();
  const saved=save(role,true,request);
  assert.equal(save(role,true,request).id,saved.id);
  for(const invalid of [1,'yes',false,null])assert.throws(()=>save(role,invalid),{status:400});
  const subject='workflow.'+saved.id,draft=studioWorkReview(s,p,subject);
  const mission=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),roleIds:draft.crew,
    studioWork:subject,reviewDraft:draft,question:draft.question},()=>{});
  assert.equal(await worker.tick(),false);
  assert.deepEqual(packets,[]);
  s.missions.authorize(p,mission,'mission',s.missions.details(p,mission).reviewKey);
  for(let i=0;i<2;i++){assert.equal(await worker.tick(),true);await runner.stop();}
  assert.equal(packets.length,1);
  assert.match(packets[0].stage,/gap is 3 frames \(about 125 ms at 24 fps\)/);
  const lesson=s.workflows.details(p,saved.id).threads[0].tasks[0].contribution;
  assert.equal(lesson.shape,'lesson');
  assert.deepEqual(Object.keys(lesson.fields),['answer','why','action','check','handoff']);
  return {s,p,saved,lesson};
}

test('an editor can read an approved lesson on request while keeping the current tool active',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:30000},async t=>{
  const {s,p,saved,lesson}=await assignedLesson(t);
  const other=s.createProject({title:'Other project',creator:'Creator',media:'game',description:'No history'});
  s.workflows.decide(p,saved.id,{base:null,state:'changes',result:'For the creator only',revisionId:null});
  const {page,errors}=await visit(t,s,p,saved.id);
  const project=page.url().split('/workspace')[0],url=project+'/workspace?lessons=1';
  const get=link=>page.request.get(link);
  assert.deepEqual((await (await get(url.replace(p,other)+'&read=1')).json()).items,[]);
  for(const suffix of ['&before=-1','&before=1.2','&read=0','&idea=1','&read=1&read=1']){
    assert.equal((await get(url+suffix)).status(),400);
  }
  const data=await (await get(url+'&read=1')).json();
  assert.equal(data.items.length,8);
  assert.equal(data.items[0].steps[0][1],lesson.fields.answer);
  assert.equal(data.items[1].steps,null);
  assert.doesNotMatch(JSON.stringify(data),/For the creator only|mission_id|task_id/);
  const older=await (await get(url+'&read=1&before='+data.before)).json();
  assert.ok(older.items.every(row=>row.version<data.before));
  await page.goto(url);
  assert.ok((await page.locator('main').innerText()).includes(lesson.fields.action));
  const requests=[];
  page.on('request',request=>{if(request.url().includes('lessons='))requests.push(request.url());});
  await page.goto(project+'/workspace?solo=editor');
  const note=page.locator('#ws-brief');
  await note.fill('Unsent revisions');
  await page.locator('.gb-coach').click();
  assert.deepEqual(requests,[]);
  await page.locator('.gb-study').getByRole('button',{name:'My lessons'}).click();
  await page.getByText('Try beside editor',{exact:true}).first().click();
  const card=page.locator('.gb-beside');
  assert.equal(await card.locator('p').innerText(),lesson.fields.answer);
  assert.equal(await page.locator('.gb-tutor[open]').count(),0);
  await note.fill('Unsent revisions, still editing.');
  await card.getByText('Next',{exact:true}).click();
  await card.getByText('Next',{exact:true}).click();
  assert.equal(await card.locator('p').innerText(),lesson.fields.action);
  await page.setViewportSize({width:320,height:640});
  assert.ok(await card.evaluate(n=>n.scrollWidth<=n.clientWidth&&n.getBoundingClientRect().right<=innerWidth));
  await card.getByText('Move down').click();
  await card.getByText('Close',{exact:true}).click();
  assert.equal(await note.inputValue(),'Unsent revisions, still editing.');
  assert.deepEqual(requests,[url+'&read=1']);
  assert.deepEqual(errors,[]);
});

test('individual assignments cover the entire roster and a crew seat cannot cross projects or include other jobs',t=>{
  const s=openStudio(':memory:');
  t.after(()=>s.close());
  const p=s.createProject({media:'film',title:'Private',creator:'Studio',description:'Private'});
  const other=s.createProject({media:'game',title:'Elsewhere',creator:'Studio',description:'Private'});
  const plan={key:'solo',role:'creative-director',brief:'Give me two framing options.'};
  const save=plan=>s.workflows.save(p,{request:randomUUID(),parent:null,plan});
  for(const {id} of [...studioLeadership,...specialistTeams.flatMap(t=>[t.lead,...t.specialists])]){
    const task=save({...plan,role:id});
    const ref='workflow.'+task.id,review=studioWorkReview(s,p,ref);
    assert.deepEqual(review.crew,[id]);
    assert.equal(review.lead,null);
    assert.deepEqual(review.shapes,{[id]:craftId(id)});
    assert.ok(review.question.includes(plan.brief));
    assert.throws(()=>studioWorkReview(s,other,ref));
    assert.throws(()=>studioWorkReview(s,p,ref+'.J1'));
  }
  for(const change of [{role:'nobody'},{role:['producer-coordinator']},{brief:' '},{brief:'a'.repeat(421)},{jobs:[]},{lead:''}]){
    assert.throws(()=>save({...plan,...change}));
  }
  const {key,jobs,lead,goal,test}=workflows.get('characters');
  const ref='workflow.'+save({key,lead,goal,test,brief:'One scene.',jobs:jobs.slice(0,2)}).id;
  for(const extra of ['.J0','.J3','.J10','.j1','.J1.J2','.J-1'])assert.throws(()=>studioWorkReview(s,p,ref+extra));
  assert.throws(()=>studioWorkReview(s,other,ref+'.J1'));
  const part=studioWorkReview(s,p,ref+'.J1');
  assert.deepEqual(part.crew,[jobs[0][0]]);
  assert.equal(part.lead,null);
  assert.ok(part.question.includes(jobs[0][1]));
  assert.ok(!part.question.includes(jobs[1][1]));
});

test('on a phone one crew assignment and one standalone lead each open just one unsent draft',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:30000},async t=>{
  const {s,p,saved,worker,runner}=await exercise(t,{key:'layout',limit:4});
  const {page,errors}=await visit(t,s,p,saved.id);
  const url=page.url(),base=url.split('/workspace/')[0];
  const send=async(id,person,ref,before)=>{
    const team=page.getByRole('dialog',{name:'Ask the team'});
    await team.waitFor();
    const draft=studioWorkReview(s,p,ref);
    assert.deepEqual(await team.locator('[data-member]:checked').evaluateAll(els=>els.map(x=>x.dataset.member)),[person]);
    assert.equal(await page.locator('#lc-text').inputValue(),draft.question);
    assert.equal(s.workflows.details(p,id).threads.length,before);
    await team.locator('[data-apply]').click();
    const written=page.waitForResponse(r=>r.request().method()==='POST');
    await page.locator('[data-send]').click();
    assert.equal((await written).status(),201);
    const pending=s.workflows.details(p,id).threads[0];
    assert.equal(pending.state,'draft');
    assert.equal(pending.revision,undefined);
    assert.equal(pending.tasks.length,1);
    const todo=s.missions.details(p,pending.mission);
    const message=JSON.parse(todo.tasks[0].input).canvasQuestion.contribution;
    assert.equal(message.shape,draft.shapes[person]);
    assert.equal(message.role,person);
    assert.equal(await worker.tick(),false);
    s.missions.authorize(p,pending.mission,'mission',todo.reviewKey);
    for(let i=0;i<2;i++){
      assert.equal(await worker.tick(),true);
      await runner.stop();
    }
    assert.equal(s.workflows.details(p,id).threads[0].tasks[0].contribution?.shape,message.shape);
  };
  await page.locator('[data-ws-one]').nth(1).click();
  await send(saved.id,'level-designer','workflow.'+saved.id+'.J2',1);
  await page.goto(base+'/team/creative-director');
  await page.locator('[data-individual]').click();
  const form=page.locator('[data-ws-solo]');
  await form.waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  const idea='Choose between a low angle and a distant silhouette.';
  await form.locator('textarea').fill(idea);
  const prevented=()=>page.evaluate(()=>{
    const event=new Event('beforeunload',{cancelable:true});
    return !window.dispatchEvent(event);
  });
  assert.equal(await prevented(),true);
  await page.route('**/workspace/save',route=>route.fulfill({status:409,json:{error:'Try saving again.'}}),{times:1});
  await form.locator('[value=draft]').click();
  await form.getByText('Try saving again.').waitFor();
  assert.equal(await prevented(),true);
  assert.equal(await form.locator('textarea').inputValue(),idea);
  assert.equal(s.workflows.history(p).items.length,1);
  await form.locator('[value=draft]').click();
  await page.getByRole('dialog',{name:'Ask the team'}).waitFor();
  const id=s.workflows.history(p).items[0].id;
  await send(id,'creative-director','workflow.'+id,0);
  await page.goto(base+'/workspace/'+id);
  assert.equal(await page.locator('[data-ws-parallel],[data-ws-one]').count(),0);
  await page.getByRole('link',{name:'Edit a copy'}).click();
  assert.equal(await form.locator('textarea').inputValue(),idea);
  await form.locator('textarea').fill('Try the shadow in deep blue.');
  await form.locator('[value=save]').click();
  await page.locator('[data-ws-canvas]').waitFor();
  const copy=s.workflows.history(p).items[0].id;
  assert.equal(s.workflows.open(p,copy).parent,id);
  assert.equal(s.workflows.details(p,copy).threads.length,0);
  assert.equal(s.workflows.open(p,id).plan.brief,idea);
  await page.getByRole('link',{name:/Choose a follow-up/}).click();
  await page.locator('[data-ws-pick=board]').click();
  await page.locator('[data-ws-ask]').first().waitFor();
  assert.deepEqual(errors,[]);
});

test('a handoff pins only selected proposals from its own parent, including on a replayed save',async t=>{
  const {s,p,saved,results,mission,scopeId,worker,runner,packets}=await exercise(t,{key:'layout'});
  const task=results.at(-1);
  const take=[task.id+'.route.'+draftStamp(task)];
  const plan={key:'solo',role:'lighting-artist',brief:'Light this path.',take};
  const args={parent:saved.id,request:randomUUID(),plan};
  const save=(changes={})=>s.workflows.save(p,{...args,...changes});
  const child=save();
  assert.equal(save().id,child.id);
  const [part]=child.plan.inputs;
  assert.equal(part.author,task.specialist);
  assert.equal(part.mission,mission);
  assert.equal(part.value,task.contribution.fields.route);
  const next=studioWorkReview(s,p,'workflow.'+child.id);
  assert.ok(next.question.includes(part.value));
  for(const v of ['Private evidence',saved.plan.brief,task.contribution.fields.checkpoint,task.id,mission,results[0].specialist]){
    assert.ok(!next.question.includes(v));
  }
  const solo=s.workflows.save(p,{parent:null,request:randomUUID(),plan:{key:'solo',role:'level-designer',brief:'Quiet crossing.'}});
  const different=s.createProject({media:'game',title:'Other',creator:'Studio',description:'Other'});
  assert.throws(()=>s.workflows.save(different,args));
  assert.throws(()=>save({request:randomUUID(),parent:solo.id}));
  assert.throws(()=>save({parent:solo.id}));
  assert.throws(()=>save({request:randomUUID(),parent:null}));
  for(const refs of [[],null,{},[take[0],take[0]],[take[0].replace('.route.','.missing.')],[take[0]+'0'],[{}]]){
    assert.throws(()=>save({request:randomUUID(),plan:{...plan,take:refs}}));
  }
  assert.throws(()=>save({request:randomUUID(),plan:{...plan,inputs:[part]}}));
  const taskId=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),roleIds:next.crew,
    studioWork:next.subject,reviewDraft:next,question:next.question},()=>{});
  const record=s.missions.details(p,taskId);
  s.missions.authorize(p,taskId,'mission',record.reviewKey);
  for(let i=0;i<2;i++){
    assert.equal(await worker.tick(),true);
    await runner.stop();
  }
  const received=JSON.stringify(packets.at(-1));
  assert.ok(received.includes(part.value));
  assert.ok(!received.includes(task.contribution.fields.checkpoint));
  assert.ok(!received.includes(task.id));
  assert.ok(!received.includes('Private evidence'));
  assert.equal(s.workflows.details(p,child.id).threads[0].tasks[0].contribution?.shape,craftId(plan.role));
  // A later step explicitly reuses the original wording and attribution.
  const grandson=save({parent:child.id,request:randomUUID()});
  assert.deepEqual(grandson.plan.inputs,child.plan.inputs);
});

async function twoReplies(t,final='board',direction=''){
  const {s,p,runner,worker,packets}=await exercise(t,{key:'layout'});
  const lineup=s.workflows.lineups.save(p,{request:randomUUID(),piece:null,title:'A playable moment',
    kind:'interactive',brief:'Never repeat this request.',steps:['@fashion-and-costume-designer','@controls-designer',final],
    ...(direction&&{directions:['','',direction]})});
  const teams=s.producer.room(p,lineup,runner).rows.slice(0,2).map(({position,stamp})=>({position,stamp,method:'separate'}));
  const {created}=s.producer.submit(p,{request:randomUUID(),lineup,teams},runner);
  async function run(mission){
    const current=s.missions.details(p,mission);
    s.missions.authorize(p,mission,'mission',current.reviewKey);
    for(const task of current.tasks){
      for(let i=0;i<2;i++){assert.equal(await worker.tick(),true);await runner.stop();}
      assert.equal(s.missions.details(p,mission).tasks.find(item=>item.id===task.id).run_state,'completed');
    }
  }
  for(const {mission,workflow} of created){
    s.workflows.decide(p,workflow,{base:null,state:'continue',result:'Private production notes',revisionId:null});
    await run(mission);
  }
  const {groups}=s.workflows.replies(p,lineup);
  assert.equal(groups.length,2);
  const take=groups.map(g=>sourceKey(g.parts[0]));
  return {s,p,runner,created,packets,groups,lineup,take,run};
}

test('editor references keep only chosen proposals and exact sheet fields in every specialist request',async t=>{
  const {s,p,created,groups,lineup,take,runner}=await twoReplies(t,'animecut');
  const book=s.workflows,host=book.edits;
  const {initial}=await import('../src/exposure/sheets.mjs');
  const {rows}=s.producer.editors(p,lineup);
  const {created:[{id:source}]}=s.producer.saveEditorDrafts(p,{kind:'editor-drafts',lineup,steps:[[3,rows[2].stamp]]});
  const earlier=created[0].workflow,controls=created[1].workflow,settings=initial('animecut');
  const material=from=>host.fields(p,source,'exposure',{kind:'edit-fields',from});
  const write=(previous,text)=>{
    const first=contributions(s,p,earlier,true);
    first.fields.title='Private wardrobe label';
    first.fields.purpose='Secret purpose';
    first.fields.seat1_costume=text;
    delete first.sources.seat1_costume;
    return s.workflowOutputs.save(p,earlier,{...first,previous},true);
  };
  const sheet=write(0,'White gloves at the turn.');
  const {sources,need,role}=host.inspect(p,source,'exposure',{kind:'edit-preview',settings});
  assert.deepEqual(sources.map(o=>[o.id,o.position]),[[controls,2],[earlier,1]]);
  const {fields}=material(earlier);
  const glove=fields.find(f=>f.text.includes('White gloves'));
  assert.equal(glove.version,1);
  assert.ok(fields.some(f=>f.ref===take[0]));
  assert.doesNotMatch(JSON.stringify(fields),/Secret purpose|Private wardrobe label|Private production notes|Never repeat/);
  const references=[[earlier,glove.ref],[controls,take[1]]];
  const input={request:randomUUID(),kind:'edit-request',role,invite:['animator'],settings,
    need,question:'Let the gesture land first.',references};
  const save=patch=>host.save(p,source,'exposure',{...input,...patch});
  assert.throws(()=>save({references:[]}),{status:400});
  assert.throws(()=>save({references:[references[0],references[0]]}),{status:400});
  assert.throws(()=>save({references:[[earlier,take[1]]]}),{status:409});
  assert.throws(()=>save({references:[[source,take[0]]]}),{status:409});
  assert.throws(()=>save({references:[[controls,take[1]+'a']]}),{status:409});
  assert.throws(()=>save({references:[[controls,take[1],'new wording']]}),{status:400});
  assert.throws(()=>material(randomUUID()),{status:409});
  const {id}=save();
  const entry=book.open(p,id);
  const {inputs}=entry.plan;
  assert.deepEqual(inputs.map(sourceKey),[glove.ref,take[1]]);
  assert.equal(inputs[0].sheet.id,sheet);
  assert.equal(inputs[1].author,groups[1].parts[0].author);
  const draft=studioWorkReview(s,p,'workflow.'+id);
  assert.deepEqual(draft.crew,[role,'animator']);
  assert.ok(draft.question.includes(glove.text));
  assert.ok(draft.question.includes(groups[1].parts[0].value));
  assert.doesNotMatch(JSON.stringify(draft),/Secret purpose|Private wardrobe label|Private production notes|Never repeat/);
  assert.ok(!draft.question.includes(take[1]));
  const mission=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId:s.missions.scope(p).id,requestId:randomUUID(),
    roleIds:draft.crew,studioWork:draft.subject,reviewDraft:draft,question:draft.question},(task,body)=>runner.validateTask(task,body));
  assert.equal(s.missions.details(p,mission).tasks.length,2);
  const child=book.save(p,{request:randomUUID(),parent:id,plan:{key:'review-inputs',drop:[glove.ref],direction:''}});
  assert.deepEqual(child.plan.inputs.map(sourceKey),[take[1]]);
  assert.equal(host.summary(p,child.id).source,source);
  const revised=book.save(p,{request:randomUUID(),parent:child.id,
    plan:{key:'correct',task:null,stamp:null,text:'Ease into it.'}});
  assert.equal(host.summary(p,revised.id).source,source);
  assert.doesNotMatch(studioWorkReview(s,p,'workflow.'+revised.id).question,/White gloves/);
  write(1,'Black gloves at the turn.');
  assert.ok(!material(earlier).fields.some(f=>f.ref===glove.ref));
  assert.deepEqual(save(),{id,request:input.request});
  assert.throws(()=>save({request:randomUUID()}),{status:409});
  assert.throws(()=>save({references:[references[0]]}),{status:409});
  assert.ok(studioWorkReview(s,p,'workflow.'+id).question.includes(glove.text));
});

test('a cross-team handoff pins only the chosen fields and original attribution',async t=>{
  const {s,p,runner,created,packets,groups,lineup,take,run}=await twoReplies(t);
  const other=s.createProject({media:'content',title:'Elsewhere',creator:'Studio',description:'Separate project.'});
  const input={request:randomUUID(),lineup,to:'stage-3',brief:'Use these for a close shot.',take};
  assert.throws(()=>s.workflows.combine(other,input),{status:404});
  const save=data=>s.workflows.combine(p,{...input,...data});
  for(const bad of [{take:[]},{take:[take[0],take[0]]},{take:[take[0]+'0']},{to:'@unknown'},{to:'stage-1'},
    {to:'stage-4'},{owner:'director'}])assert.throws(()=>save(bad));
  const saved=save();
  assert.deepEqual(save(),saved);
  assert.deepEqual(saved.plan.inputs.map(part=>part.source.workflow),created.map(m=>m.workflow));
  assert.equal(saved.parent,created[0].workflow);
  assert.equal(s.workflows.lineups.open(p,lineup).rows[2].work.id,saved.id);
  assert.throws(()=>save({take:take.slice(0,1)}),{status:409});
  assert.throws(()=>save({request:randomUUID()}),{status:409});
  const solo=save({request:randomUUID(),to:'@cinematographer'});
  const message=studioWorkReview(s,p,'workflow.'+solo.id);
  const mission=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId:s.missions.scope(p).id,requestId:randomUUID(),
    roleIds:message.crew,studioWork:message.subject,reviewDraft:message,question:message.question},()=>{});
  await run(mission);
  const packet=JSON.stringify(packets.at(-1));
  assert.match(packet,/Proposal for costume/);
  assert.match(packet,/Proposal for binding/);
  assert.doesNotMatch(packet,/Proposal for motion|Proposal for remap|Private production notes|Never repeat this request/);
  assert.ok(groups.every(g=>!packet.includes(g.workflow)&&!packet.includes(g.parts[0].task)));
  const old=created[0];
  s.workflows.save(p,{parent:null,request:randomUUID(),stage:{id:lineup,position:1,base:old.workflow},
    plan:{key:'solo',role:'fashion-and-costume-designer',brief:'A new version.'}});
  assert.throws(()=>save({to:'board',request:randomUUID()}),{status:409});
  assert.deepEqual(save(),saved);
  assert.ok(s.producer.room(p,lineup,runner).rows[2].message.question.includes('Proposal for costume'));
});

test('a phone creator searches across two teams and saves an unsent next step',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:35000},async t=>{
  const {s,p,lineup}=await twoReplies(t);
  const {page,errors}=await visit(t,s,p,'lineups?room='+lineup,true);
  const before=s.missions.list(p,12).length;
  await page.locator('[data-pr-replies]').click();
  const el=k=>page.locator('[data-rc-'+k+']');
  await el('search').fill('Proposal for costume');
  assert.equal(await el('draft').first().isVisible(),true);
  await el('check').first().check();
  await el('search').fill('Proposal for binding');
  await page.locator('[data-rc-check="2"]').first().check();
  assert.equal(await el('chosen').locator('li').count(),2);
  assert.equal(await el('brief').inputValue(),'');
  await el('brief').fill('Show how to hide the object.');
  await el('to').selectOption('stage-3');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await el('save').tap();
  const handoff=page.locator('[data-ws-shared]');
  await handoff.waitFor();
  assert.match(await handoff.textContent(),/Proposal for costume/);
  assert.match(await handoff.textContent(),/Proposal for binding/);
  assert.equal(await handoff.locator('a').count(),4);
  assert.equal(s.missions.list(p,12).length,before);
  assert.deepEqual(errors,[]);
});

test('a creator can pass one field to a specialist or a crew without copying an earlier brief',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:30000},async t=>{
  const {s,p,saved,results}=await exercise(t,{key:'layout'});
  const {page,errors}=await visit(t,s,p,saved.id);
  const url=page.url();
  const solo=page.locator('.ws-send-one');
  await solo.locator('select').selectOption('creative-director');
  await solo.locator('button').click();
  await page.locator('[data-ws-solo]').waitFor();
  const input=page.locator('[data-ws-solo] textarea');
  assert.equal(await input.inputValue(),'');
  const fields=page.locator('[data-ws-parts]');
  const route=fields.locator('[data-ws-line][value*=".route."]');
  async function choose(){
    await fields.locator('details>summary').first().click();
    await fields.locator('details details').filter({has:page.locator('[value*=".route."]')}).locator('summary').click();
    await route.check();
    await fields.locator('details>summary').first().click();
    assert.ok((await page.locator('[data-ws-included]').innerText()).includes(results[1].contribution.fields.route));
  }
  await choose();
  await input.fill('Try this in one unbroken camera move.');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  const sent=await page.locator('[data-ws-preview]').textContent();
  assert.ok(!sent.includes(saved.plan.brief));
  await page.locator('[data-ws-solo] [value=save]').click();
  await page.locator('[data-ws-shared]').waitFor();
  const id=s.workflows.history(p).items[0].id;
  assert.equal(sent,studioWorkReview(s,p,'workflow.'+id).question);
  await page.getByRole('link',{name:'Edit a copy'}).click();
  await page.locator('[data-ws-solo]').waitFor();
  assert.ok(await route.isChecked());
  // The checked fields are in the HTML. The module assembles the preview.
  await page.waitForLoadState('domcontentloaded');
  assert.equal(await page.locator('[data-ws-preview]').textContent(),sent);
  await page.locator('[data-ws-clear-parts]').click();
  assert.equal(await route.isChecked(),false);
  await input.fill('Try a different angle.');
  await page.locator('[data-ws-solo] [value=save]').click();
  await page.locator('[data-ws-canvas]').waitFor();
  assert.equal(await page.locator('[data-ws-shared]').count(),0);
  await page.goto(url);
  await page.getByRole('link',{name:/Choose a follow-up/}).click();
  await page.locator('[data-ws-pick=board]').click();
  await page.locator('[data-ws-ask]').first().waitFor();
  await choose();
  await page.locator('#ws-intent').fill('Frame a dramatic entrance.');
  const preview=await page.locator('[data-ws-question]').textContent();
  await page.locator('[data-ws-save]').click();
  await page.locator('[data-ws-shared]').waitFor();
  const follow=s.workflows.history(p).items[0];
  const draft=studioWorkReview(s,p,'workflow.'+follow.id);
  assert.equal(preview,draft.question);
  assert.ok(draft.parts.shared.includes(results[1].contribution.fields.route));
  assert.ok(!preview.includes(saved.plan.brief));
  assert.equal(s.workflows.open(p,follow.id).parent,saved.id);
  assert.equal(s.workflows.details(p,follow.id).threads.length,0);
  assert.deepEqual(errors,[]);
});

test('a combat lead and five specialists can propose settings without applying them to an actor',async t=>{
  const {s,p,saved,mission,results}=await exercise(t,{key:'combat',ordered:true,limit:5,
    brief:'Introduce a creature to a new player. Keep the warning easy to read.',
    passes:[['monsters-and-enemies-designer','creature','animator']],
    locks:[['monsters-and-enemies-designer','creature','Sky ray']]});
  assert.equal(results.length,6);
  assert.deepEqual(s.encounters.page(p).rows,[]);
  const {data:base,crew}=s.encounters.view(p,null,null,saved.id);
  const [run]=crew.runs;
  assert.equal(run.mission,mission);
  assert.equal(run.people.length,5);
  const options=run.people.flatMap(person=>person.settings);
  assert.equal(options.length,9);
  const data={...base,...Object.fromEntries(options.map(row=>[row.control,row.value]))};
  assert.equal(data.creature,'Sky ray');
  const body={id:randomUUID(),previous:null,copied:null,workflow:saved.id,actor:null,data,sources:options.map(v=>v.token)};
  const record=s.encounters.save(p,body);
  assert.equal(record.credits.find(row=>row.control==='creature').held,true);
  const branch={...body,id:randomUUID(),copied:record.id};
  assert.throws(()=>s.encounters.save(p,{...branch,sources:['bogus']}),{status:409});
  assert.throws(()=>s.encounters.save(p,{...branch,data:{...data,creature:'Lantern moth'}}),{status:409});
  const fork=s.encounters.save(p,branch);
  assert.deepEqual(fork.credits,record.credits);
  assert.equal(s.encounters.recent(p,saved.id).length,2);
});

test('a sound designer can use the other combat choices and give a reversible playable cue',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:47000},async t=>{
  const passes=suggestedPasses(suggestConnections(workflows.get('combat')));
  assert.ok(passes.some(([a,,b])=>a==='animator'&&b==='sound-effects-designer'));
  const {s,p,saved,results}=await exercise(t,{key:'combat',ordered:true,limit:6,passes,
    locks:[['sound-effects-designer','signal','Wood knock']]});
  const sound=results.find(r=>r.role==='sound-effects-designer');
  assert.equal(sound.contribution.shape,'rivalSound');
  const {page,errors}=await visit(t,s,p,saved.id,true);
  await page.locator('a[href$="/encounters?from='+saved.id+'"]').tap();
  const el=key=>page.locator('[data-ec-'+key+']'),ac=key=>page.locator('[data-ac-'+key+']');
  await ac('team').locator('summary').first().tap();
  await el('step').tap();
  await page.getByText('Hear Wood knock',{exact:true}).tap();
  assert.equal(await el('phase').textContent(),'Warning');
  assert.equal(await el('signal').inputValue(),'');
  assert.equal(await ac('chosen').locator('a').count(),0);
  await ac('group').first().tap();
  assert.equal(await el('signal').inputValue(),'wood');
  assert.equal(await ac('chosen').locator('a').count(),10);
  await ac('undo').tap();
  assert.equal(await el('signal').inputValue(),'');
  assert.ok(await el('wav').isDisabled());
  await ac('group').first().tap();
  assert.ok(await ac('undo').isEnabled());
  await el('signal').selectOption('snap');
  assert.ok(await ac('undo').isDisabled());
  await ac('group').first().tap();
  assert.equal(await el('signal').inputValue(),'snap');
  assert.equal(await ac('chosen').locator('a').count(),9);
  await ac('team').getByRole('button',{name:/^Guard cue · Wood knock/}).tap();
  assert.equal(await el('signal').inputValue(),'wood');
  await el('save').tap();
  await el('fork').waitFor();
  const draft=s.encounters.open(p,s.encounters.page(p).rows[0].id);
  assert.equal(draft.data.signal,'wood');
  const credit=draft.credits.find(c=>c.control==='signal');
  assert.equal(credit.held,true);
  assert.equal(credit.task,sound.id);
  assert.equal(await el('signal').inputValue(),'wood');
  await el('signal').selectOption('');
  assert.equal(await ac('chosen').locator('a').count(),9);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
});

test('at phone width accept an encounter team, keep an edit, then step to a playable counter',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:47000},async t=>{
  const {s,p,saved}=await exercise(t,{key:'combat',limit:5,locks:[['animator','pose','Rise']]});
  const {page,errors}=await visit(t,s,p,saved.id,true);
  await page.locator('a[href$="/encounters?from='+saved.id+'"]').tap();
  const ac=key=>page.locator('[data-ac-'+key+']');
  const el=key=>page.locator('[data-ec-'+key+']');
  await ac('team').locator('summary').first().tap();
  await ac('try').first().tap();
  assert.equal(await ac('chosen').locator('a').count(),9);
  await ac('undo').tap();
  assert.equal(await ac('chosen').locator('a').count(),0);
  await ac('try').first().tap();
  await ac('return').tap();
  await el('setting="pattern"').selectOption('Split');
  assert.equal(await ac('chosen').locator('a').count(),8);
  await el('save').tap();
  await el('fork').waitFor();
  const draft=s.encounters.open(p,s.encounters.page(p).rows[0].id);
  assert.equal(draft.data.pose,'Rise');
  assert.equal(draft.data.pattern,'Split');
  assert.equal(draft.credits.length,8);
  assert.ok((await ac('canvas').boundingBox()).height>165);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await el('step').tap();
  await el('play="left"').tap();
  await page.evaluate(n=>{for(let i=0;i<n;i++)document.querySelector('[data-ec-step]').click();},
    draft.data.warning+30+draft.data.impact);
  assert.equal(await el('phase').textContent(),'Counter');
  await el('play="counter"').tap();
  assert.match(await el('call').innerText(),/Counter landed/u);
  await el('reset').tap();
  await el('speed').tap();
  await el('start').tap();
  await el('start').filter({hasText:'Pause'}).waitFor();
  await el('start').tap();
  assert.equal(await el('start').textContent(),'Resume');
  assert.deepEqual(errors,[]);
});

test('five separate specialties can propose one actor without silently editing any takes',async t=>{
  const ctx=await exercise(t,{key:'animate',ordered:true,limit:5,brief:'A performer waves before a long journey.',
    locks:[['animator','motion','Wave'],['character-modeler','suit','Rally jacket']]});
  const {s,p,saved,mission,results}=ctx;
  assert.equal(results.length,6);
  assert.equal(s.actors.page(p).rows.length,0);
  const {crew,initial}=s.actors.view(p,null,null,saved.id);
  const run=crew.runs[0];
  assert.equal(run.mission,mission);
  assert.equal(run.people.length,5);
  const options=run.people.flatMap(person=>person.settings);
  assert.equal(options.length,9);
  const data=structuredClone(initial);
  for(const row of options){
    if(row.control==='look.expression')data.look.expression=row.value;
    else data[row.control]=row.value;
  }
  assert.equal(data.motion,'greet');
  const request={id:randomUUID(),previous:null,workflow:saved.id,design:null,data,sources:options.map(o=>o.token)};
  const wrong=value=>s.actors.save(p,{...request,...value});
  assert.throws(()=>wrong({workflow:null}),{status:409});
  assert.throws(()=>wrong({data:{...data,motion:'walk'}}),{status:409});
  assert.throws(()=>wrong({sources:[options[0].token,options[0].token]}));
  assert.throws(()=>wrong({sources:['guessed']}),{status:409});
  assert.equal(s.actors.page(p).rows.length,0);
  const take=wrong();
  assert.deepEqual(take.credits,options);
  assert.equal(take.credits.filter(item=>item.held).length,2);
  assert.deepEqual(wrong(),take);
  assert.throws(()=>wrong({sources:[]}),{status:409});
  assert.deepEqual(s.actors.open(p,take.id).credits,take.credits);
  assert.equal(s.actors.recent(p,saved.id)[0].id,take.id);
  // Let the original proposals fall out of the recent discussion list.
  const source=s.workflows.details(p,saved.id);
  t.mock.method(s.workflows,'details',()=>({...source,threads:[]}));
  assert.throws(()=>s.actors.save(p,{...request,id:randomUUID()}),{status:409});
  const fork={...request,id:randomUUID(),copyOf:take.id};
  const copy=s.actors.save(p,fork);
  assert.equal(copy.version,1);
  assert.equal(copy.previous,null);
  assert.equal(copy.copyOf,take.id);
  assert.deepEqual(copy.credits,options);
  assert.equal(s.actors.save(p,fork).id,copy.id);
  assert.throws(()=>s.actors.save(p,{...fork,copyOf:null}),{status:409});
  assert.throws(()=>s.actors.save(p,{...fork,id:randomUUID(),previous:take.id}));
});

test('bring a saved performer to another crew, carry only matching credits and keep both versions',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:48000},async t=>{
  const {s,p,saved}=await directProduction(t,'wardrobe');
  const {initial}=s.actors.view(p,null,null,null);
  const first=s.actors.save(p,{id:randomUUID(),previous:null,design:null,workflow:null,data:{...initial,
    name:'Earlier performance',look:{...initial.look,cut:'braid',skin:'walnut'},motion:'run',suit:'knit'}});
  const other=s.createProject({title:'Other',description:'Different',media:'film',creator:'Private'});
  const foreign=s.actors.save(other,{id:randomUUID(),previous:null,design:null,workflow:null,data:initial});
  assert.throws(()=>s.actors.view(p,null,null,saved.id,foreign.id),{status:404});
  assert.throws(()=>s.actors.view(p,null,null,null,first.id));
  const {page,errors}=await visit(t,s,p,saved.id,true);
  await page.locator('a[href$="/actors?from='+saved.id+'"]').tap();
  const ac=key=>page.locator('[data-ac-'+key+']');
  await ac('choose').tap();
  await ac('use="'+first.id+'"').tap();
  await page.waitForURL('**/actors?from=*&fit=*');
  await ac('fallback').waitFor({state:'hidden'});
  await ac('team').locator('summary').first().tap();
  await ac('group').first().tap();
  await ac('return').tap();
  await ac('compare-take').tap();
  assert.ok(await ac('reference').isVisible());
  await ac('sync').uncheck();
  await ac('time').fill('12');
  assert.equal(await ac('compare-take').getAttribute('aria-pressed'),'true');
  assert.ok(await ac('reference').evaluate(node=>node.toDataURL().length>10000));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await ac('save').tap();await ac('model').waitFor();
  const copy=s.actors.open(p,s.actors.page(p).rows[0].id);
  assert.equal(copy.copyOf,first.id);
  assert.equal(copy.workflow,saved.id);
  assert.equal(copy.data.look.skin,'walnut');
  assert.equal(copy.data.look.cut,'braid');
  assert.equal(copy.credits.length,9);
  assert.equal(s.actors.open(p,first.id).latest,first.id);
  assert.equal(s.actors.open(p,first.id).data.suit,'knit');
  assert.notEqual(copy.performance,first.performance);
  const animation=workflows.get('animate');
  const anim=s.workflows.save(p,{request:randomUUID(),parent:null,plan:{key:'animate',lead:animation.lead,
    goal:animation.goal,test:animation.test,jobs:animation.jobs,brief:'Try another movement.'}});
  const next=s.actors.save(p,{id:randomUUID(),previous:null,workflow:anim.id,design:null,fittedFrom:copy.id,
    data:copy.data,sources:copy.credits.map(c=>c.token)});
  assert.equal(next.credits.length,9);
  const bad={id:randomUUID(),previous:null,workflow:anim.id,design:null,fittedFrom:copy.id,
    data:{...copy.data,fabric:'#ababab'},sources:copy.credits.map(c=>c.token)};
  assert.throws(()=>s.actors.save(p,bad),/matching contributor/);
  assert.throws(()=>s.actors.save(p,{...bad,fittedFrom:foreign.id}),{status:404});
  assert.throws(()=>s.actors.save(p,{...bad,previous:first.id}));
  assert.deepEqual(errors,[]);
});

test('a connected crew receives work, preserves its selected fields and passes a fixed value to the last step',async t=>{
  const keep=[['cloth-and-deformation-specialist','weight','Twill']];
  const {saved,reply,packets}=await directProduction(t,'drape',false,{keep,connected:true});
  const crew=saved.plan.sequence;
  assert.deepEqual(crew.map(seat=>seat.read.length),[0,2,3,3,3]);
  assert.equal(saved.plan.inputs[0].field,'intent');
  assert.equal(reply.plan.inputs[0].value,'Twill');
  assert.equal(reply.plan.inputs[0].fixed,true);
  const animator=packets.find(packet=>packet.fields?.timingNote);
  assert.equal(animator.handoff.read.length,3);
  assert.equal(animator.handoff.read[0].proposal,'Twill');
});

test('a linked team keeps creator choices through the first handoff, flags differences and preserves attribution',async t=>{
  const brief='Courier mantle. Twill. Strong right crosswind. Run in place. Speed 100%.';
  const keep=[['rigging-specialist','travel','In place'],['cloth-and-deformation-specialist','weight','Twill']];
  const followup={key:'solo',role:'blender-build-specialist',brief:'Check the fabric without applying the stack.',
    keep:[['blender-build-specialist','stack','Leave the armature modifier editable.']]};
  const {s,p,saved,reply}=await directProduction(t,'drape',false,{brief,keep,followup});
  assert.deepEqual(reply.plan.locks.map(({role,key,value})=>[role,key,value]),followup.keep);
  const response=s.workflows.details(p,reply.id).threads.flatMap(t=>t.tasks).find(row=>row.contribution);
  assert.deepEqual(response.contribution.held,['stack']);
  assert.equal(response.contribution.fields.stack,followup.keep[0][2]);
  assert.deepEqual(saved.plan.locks.map(({role,key,value})=>[role,key,value]),keep);
  assert.equal(reply.plan.inputs[0].value,'Twill');
  assert.equal(reply.plan.inputs[0].fixed,true);
  const {crew}=s.actors.view(p,null,null,saved.id);
  const team=crew.runs[0].people;
  const opinions=team.flatMap(a=>a.settings);
  assert.deepEqual(opinions.filter(c=>c.held).map(c=>c.control).sort(),['travel','weave']);
  const wind=team.flatMap(p=>p.differences).find(d=>d.label==='Crosswind');
  assert.deepEqual(wind,{label:'Crosswind',request:'Strong right',proposal:'Strong left'});
  assert.equal(team.flatMap(p=>p.differences).some(d=>d.label==='Travel'),false);
});

test('a cloth crew proposes seven controls and passes only the specified checks on to Blender',async t=>{
  const {s,p,saved,reply}=await directProduction(t,'drape');
  const {initial,crew}=s.actors.view(p,null,null,saved.id);
  const people=crew.runs[0].people;
  assert.equal(people.length,5);
  assert.equal(reply.plan.jobs[0][0],'blender-build-specialist');
  assert.deepEqual(reply.plan.inputs.map(row=>row.field),['weight','bend','clearance']);
  const choices=people.flatMap(person=>person.settings);
  const entries=choices.map(({control,value})=>[control,value]);
  assert.deepEqual(entries.map(([key])=>key).sort(),['breeze','motion','power','suit','tempo','travel','weave']);
  const data={...initial,...Object.fromEntries(entries)};
  const create=(settings,sources=choices)=>s.actors.save(p,{id:randomUUID(),design:null,previous:null,
    workflow:saved.id,sources:sources.map(item=>item.token),data:settings});
  const take=create(data);
  assert.equal(take.credits.length,7);
  assert.deepEqual(take.data.look,initial.look);
  assert.equal(take.data.fabric,initial.fabric);
  assert.throws(()=>create({...data,breeze:data.breeze===0?12:0}),/matching contributor/);
  assert.throws(()=>create({...data,suit:'orbit'},choices.filter(c=>c.control!=='suit')),/moving garment/);
});

test('on a phone the crew respects a fitted garment, then withdraws wind and fabric credits on a rigid outfit',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:42000},async t=>{
  const {s,p,saved}=await directProduction(t,'drape');
  const {page,errors}=await visit(t,s,p,saved.id,true);
  await page.locator('a[href$="/actors?from='+saved.id+'"]').tap();
  const ac=key=>page.locator('[data-ac-'+key+']');
  const suit=page.locator('[data-actor="suit"]');
  const credits=ac('chosen').locator('a');
  await ac('fallback').waitFor({state:'hidden'});
  await ac('tab=wardrobe').tap();
  await suit.selectOption('orbit');
  await ac('team').locator('summary').first().tap();
  await ac('group').first().tap();
  assert.equal(await suit.inputValue(),'orbit');
  assert.equal(await credits.count(),4);
  await ac('compare').first().locator('summary').tap();
  await ac('allow').first().tap();
  await ac('group').first().tap();
  assert.equal(await credits.count(),7);
  await ac('return').tap();
  assert.ok(await ac('weave').isVisible());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await suit.selectOption('knit');
  assert.ok(await ac('weave').isHidden());
  assert.equal(await credits.count(),4);
  await ac('save').tap();
  await ac('model').waitFor();
  const record=s.actors.open(p,s.actors.page(p).rows[0].id);
  assert.equal(record.data.suit,'knit');
  assert.equal(record.credits.length,4);
  assert.deepEqual(errors,[]);
});

test('a fitting crew dresses the moving actor and hands two notes to cloth without inferring identity',async t=>{
  const {s,p,saved,reply}=await directProduction(t,'wardrobe');
  for(const [id,job] of workflows.get('wardrobe').jobs){
    assert.equal(expectedShape('wardrobe',id,job),wardrobeShapes[id]);
    assert.equal(expectedShape('wardrobe',id,earlierWardrobe[id]),craftId(id));
  }
  const {initial,crew}=s.actors.view(p,null,null,saved.id);
  const group=crew.runs[0].people;
  assert.equal(group.length,4);
  const choices=group.flatMap(person=>person.settings);
  assert.equal(choices.length,9);
  assert.deepEqual(reply.plan.inputs.map(v=>v.field),['costume','motion']);
  const data=structuredClone(initial);
  for(const {control,value} of choices){
    if(control.startsWith('look.'))data.look[control.slice(5)]=value;
    else data[control]=value;
  }
  const payload={id:randomUUID(),data,previous:null,design:null,workflow:saved.id,sources:choices.map(row=>row.token)};
  const dressed=s.actors.save(p,payload);
  for(const name of ['skin','eyes','cut','beard','hair','face'])assert.equal(dressed.data.look[name],initial.look[name]);
  assert.equal(dressed.credits.length,9);
  data.look.makeup=data.look.makeup==='line'?'salt':'line';
  assert.throws(()=>s.actors.save(p,{...payload,id:randomUUID()}),/matching contributor/);
});

test('a creator keeps their own makeup, prints the fitted costume and reopens the selected team',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:42000},async t=>{
  const {s,p,saved}=await directProduction(t,'wardrobe');
  const {page,errors}=await visit(t,s,p,saved.id,true);
  await page.locator('a[href$="/actors?from='+saved.id+'"]').tap();
  const ac=key=>page.locator('[data-ac-'+key+']');
  await ac('fallback').waitFor({state:'hidden'});
  await ac('tab=body').tap();
  await page.locator('[data-actor="look.makeup"]').selectOption('line');
  await ac('team').locator('summary').first().tap();
  await ac('group').first().tap();
  assert.equal(await page.locator('[data-actor="look.makeup"]').inputValue(),'line');
  assert.equal(await ac('chosen').locator('a').count(),8);
  await ac('return').tap();
  await ac('tab=wardrobe').tap();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const [download]=await Promise.all([page.waitForEvent('download'),ac('fit').tap()]);
  const png=await readFile(await download.path());
  assert.equal(png.toString('ascii',1,4),'PNG');
  assert.equal(png.readUInt32BE(16),2400);
  assert.equal(png.readUInt32BE(20),1500);
  assert.ok(png.length>100000);
  await ac('save').tap();
  await ac('model').waitFor();
  const dressed=s.actors.open(p,s.actors.page(p).rows[0].id);
  assert.equal(dressed.credits.length,8);
  assert.equal(dressed.data.look.makeup,'line');
  assert.deepEqual(errors,[]);
});

test('a creator challenges a reply without forwarding it or losing fixed fields and handoffs',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:45000},async t=>{
    const passes=suggestedPasses(suggestConnections(workflows.get('habitat')));
    const locks=[['weather-systems-specialist','light','First light']];
    const {s,p,saved,results,runner,worker,scopeId}=await exercise(t,{key:'habitat',ordered:true,limit:5,passes,locks,brief:'A single island.'});
    const {page,errors}=await visit(t,s,p,saved.id,true);
    const reply=results[1];
    const flag=page.locator('[data-correct-task="'+reply.id+'"]');
    await flag.scrollIntoViewIfNeeded();
    await flag.tap();
    assert.ok(await page.locator('[data-ws-correct] [data-correct-quote]').isVisible());
    const form=page.locator('[data-ws-correct]');
    await form.locator('[name=correction]').fill('Keep a single island and no structures.');
    await form.locator('[name=omit]').fill('boardwalk, causeway');
    await form.locator('[data-correct-quote]').evaluate(node=>{
      const sel=getSelection(),range=new Range();
      const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
      let current;
      while(current=walker.nextNode()){
        const match=current.textContent.match(/[a-z]{3,}/iu);
        if(!match)continue;
        range.setStart(current,match.index);
        range.setEnd(current,match.index+match[0].length);
        sel.removeAllRanges();
        sel.addRange(range);
        document.dispatchEvent(new Event('selectionchange'));
        return;
      }
    });
    await form.locator('[data-correct-use]').tap();
    assert.ok(await form.locator('s').count()>1);
    await form.locator('[name=omit]').fill('boardwalk, causeway');
    await form.locator('button[type=submit]').tap();
    await page.waitForURL(url=>!url.pathname.endsWith(saved.id));
    const id=page.url().split('/').at(-1);
    await page.waitForSelector('[data-correction]');
    const fresh=s.workflows.open(p,id);
    assert.deepEqual(fresh.plan.sequence,saved.plan.sequence);
    assert.deepEqual(fresh.plan.locks,saved.plan.locks);
    assert.equal(fresh.plan.correction.stamp,draftStamp(reply));
    assert.equal(fresh.plan.correction.task,reply.id);
    assert.equal(fresh.parent,saved.id);
    assert.equal(fresh.latest,null);
    const review=studioWorkReview(s,p,'workflow.'+id);
    assert.ok(!review.question.includes(reply.contribution.fields.footing));
    assert.ok(!review.question.includes(reply.id));
    assert.equal(await page.locator('[data-correct-one]').count(),1);
    assert.ok((await page.locator('[data-correct-one]').getAttribute('href')).endsWith(id+'.J1#independent'));
    assert.equal(await page.locator('[data-correction-diff]').count(),0);
    const solo=studioWorkReview(s,p,'workflow.'+id+'.J1');
    const mission=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
      roleIds:solo.crew,studioWork:solo.subject,reviewDraft:solo,question:solo.question},()=>{});
    s.missions.authorize(p,mission,'mission',s.missions.details(p,mission).reviewKey);
    for(let i=0;i<4&&await worker.tick();i++)await runner.stop();
    const detail=s.workflows.details(p,id);
    assert.equal(detail.comparison?.mission,mission);
    assert.deepEqual(detail.comparison.prior,reply.contribution);
    assert.equal(s.workflows.details(p,id,mission).comparison,undefined);
    await page.reload();
    const diff=page.locator('[data-correction-diff]');
    await diff.locator('summary').tap();
    assert.ok(await diff.locator('[data-field-change=same]').count());
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await diff.locator('summary').tap();
    const amend=page.locator('[data-correction-editor] > summary');
    await amend.tap();
    assert.equal(await form.locator('[name=omit]').inputValue(),'boardwalk, causeway');
    await form.locator('[name=correction]').fill('One uninhabited island. Keep the shore clear.');
    await form.locator('[name=omit]').fill('');
    await form.locator('button[type=submit]').tap();
    await page.waitForURL(url=>!url.pathname.endsWith(id));
    const next=page.url().split('/').at(-1);
    assert.equal(s.workflows.open(p,next).plan.correction.stamp,draftStamp(reply));
    assert.equal(await page.locator('[data-correct-one]').count(),1);
    await amend.tap();
    await form.locator('[data-correct-clear]').tap();
    await form.locator('button[type=submit]').tap();
    await page.waitForURL(url=>!url.pathname.endsWith(next));
    const unlinked=page.url().split('/').at(-1);
    assert.deepEqual(s.workflows.open(p,unlinked).plan.correction,{text:'One uninhabited island. Keep the shore clear.'});
    assert.equal(await page.locator('[data-correct-one]').count(),0);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
  });

test('a specialist can trace the exact inputs and outputs of their own project assignments',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:45000},async t=>{
    const passes=suggestedPasses(suggestConnections(workflows.get('flyover')));
    const locks=[['cinematographer','lens','50 mm']];
    const {s,p,saved,results,scopeId}=await exercise(t,{key:'flyover',ordered:true,limit:5,passes,locks});
    const person='cinematographer',history=s.missions.consultations;
    const other=s.createProject({title:'Another world',creator:'Studio',media:'game',description:'A fresh start.'});
    const trail=history.assignments(p,person);
    assert.equal(trail.items.length,1);
    const job=trail.items[0];
    assert.equal(job.task,results[3].id);
    assert.deepEqual(job.draft,results[3].contribution);
    assert.equal(job.incoming.length,3);
    assert.ok(job.incoming.every(edge=>edge.passed),JSON.stringify(job.incoming));
    assert.equal(job.outgoing.length,1);
    assert.equal(job.outgoing[0].task,results[4].id);
    assert.equal(job.outgoing[0].proposal,'50 mm');
    assert.equal(history.assignments(other,person).items.length,0);
    assert.throws(()=>history.assignments(other,person,job.task),{status:404});
    assert.throws(()=>history.assignments(p,'film-director',job.task),{status:404});
    assert.ok(!JSON.stringify(trail).includes('Private evidence'));
    assert.equal(history.directoryHistory(p).activity.get(person).completed,1);
    const {page,errors}=await visit(t,s,p,saved.id,true);
    const base=new URL('/studio/projects/'+p,page.url()).href;
    await page.goto(base+'/team');
    await page.locator('#team-work > summary').tap();
    assert.equal(await page.locator('#team-work li').count(),6);
    const profile=page.locator('[data-work-person=cinematographer]');
    await profile.tap();
    await page.waitForURL(/\/team\/cinematographer#crew-work$/);
    const row=page.locator('[data-crew-job="'+job.task+'"]');
    assert.ok(await row.isVisible());
    await row.locator('.cw-fields summary').tap();
    assert.match(await row.innerText(),/Fixed by you/);
    await row.locator('.cw-links summary').last().tap();
    assert.equal(await row.locator('[data-crew-edge=confirmed]').count(),4);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    const source=row.locator('.cw-links').last().locator('a[href*="/missions/"]');
    await source.tap();
    await page.waitForURL(/\/missions\/[^/]+#task-/);
    assert.ok(page.url().endsWith('#task-'+results[4].id));
    assert.deepEqual(errors,[]);
    const request='workflow.'+saved.id+'.J3';
    const draft=studioWorkReview(s,p,request);
    for(let i=0;i<6;i++)s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
      roleIds:draft.crew,studioWork:request,reviewDraft:draft,question:draft.question},()=>{});
    const recent=history.assignments(p,person);
    assert.equal(recent.items.length,5);
    assert.ok(recent.items.every(row=>row.state==='draft'&&!row.draft));
    const older=history.assignments(p,person,recent.next);
    assert.equal(older.items.length,2);
    assert.equal(older.items[1].task,job.task);
  });

test('a crew reply stays beside the editor and opens a handoff from the selected specialist only',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:35000},async t=>{
    const passes=suggestedPasses(suggestConnections(workflows.get('flyover')));
    const {s,p,saved,results}=await exercise(t,{key:'flyover',ordered:true,limit:5,passes,
      locks:[['cinematographer','lens','50 mm']],brief:'Private request to the camera team.'});
    const {page,errors}=await visit(t,s,p,saved.id,true);
    const base=new URL('/studio/projects/'+p,page.url()).href;
    const address=base+'/workspace?proposals=1';
    const other=s.createProject({title:'Other project',creator:'Studio',media:'game',description:'No shared work.'});
    const get=path=>page.request.get(path);
    for(const tail of ['&read=0','&before=1','&before=','&lessons=1','&read=1&read=1'])
      assert.equal((await get(address+tail)).status(),400);
    const {items,before}=await (await get(address+'&read=1')).json();
    const run=items[0];
    assert.equal(run.id,saved.id);
    assert.deepEqual(run.proposals.map(r=>r.task),results.slice(1).map(r=>r.id));
    assert.equal(before,null);
    assert.doesNotMatch(JSON.stringify(run),/Private request|Private evidence|mission_id|result"|delegatedTask/);
    assert.equal((await get(address.replace(p,other)+'&before='+run.mission)).status(),404);
    assert.deepEqual((await (await get(address.replace(p,other)+'&read=1')).json()).items,[]);
    const lens=run.proposals.findIndex(row=>row.task===results[3].id);
    assert.ok(lens>0);
    assert.ok(run.proposals[lens].steps.some(([label,value])=>label.endsWith(' · Creator')&&value==='50 mm'));
    await page.goto(address);
    assert.ok((await page.locator('main').textContent()).includes('Start lens · Creator'));
    assert.ok((await page.locator('main').textContent()).includes('50 mm'));
    const posts=[];
    page.context().on('request',req=>{if(req.method()==='POST'||req.url().includes('proposals='))posts.push(req.url());});
    await page.goto(base+'/workspace?solo=editor');
    await page.setViewportSize({width:320,height:680});
    const title=page.locator('#ws-brief');
    await title.fill('Keep the editor open.');
    await page.locator('.gb-coach').tap();
    assert.deepEqual(posts,[]);
    const shelf=page.locator('.gb-study');
    await shelf.getByRole('button',{name:'Team replies'}).tap();
    await shelf.getByText('Open beside editor',{exact:true}).tap();
    const card=page.locator('.gb-beside');
    await card.getByLabel('Specialist reply').selectOption(String(lens));
    assert.ok((await card.locator('a').getAttribute('href')).endsWith('#task-'+results[3].id));
    assert.equal(await card.locator('p').innerText(),run.proposals[lens].steps[0][1]);
    await card.getByText('Next',{exact:true}).tap();
    await card.getByText('Fold',{exact:true}).tap();
    assert.equal(await card.locator('p').isVisible(),false);
    await card.getByText('Expand',{exact:true}).tap();
    assert.equal(await card.locator('p').innerText(),run.proposals[lens].steps[1][1]);
    await card.locator('summary').tap();
    await card.locator('[name=solo]').selectOption('sound-effects-designer');
    assert.ok(await card.evaluate(el=>el.scrollWidth<=el.clientWidth));
    const [draft]=await Promise.all([page.context().waitForEvent('page'),card.getByText('Review handoff ↗').tap()]);
    await draft.locator('[data-ws-solo=sound-effects-designer]').waitFor();
    assert.equal(await draft.locator('[data-ws-line]:checked').count(),0);
    assert.ok(await draft.locator('[data-ws-line][value*=".lens."]').count());
    assert.ok((await draft.locator('[data-ws-line]').evaluateAll(el=>el.map(o=>o.value))).every(k=>k.startsWith(results[3].id+'.')));
    assert.equal(await title.inputValue(),'Keep the editor open.');
    assert.deepEqual(posts,[address+'&read=1']);
    assert.deepEqual(errors,[]);
  });

test('a specialist can invite anyone to work from selected fields of an archived reply',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:45000},async t=>{
    const passes=suggestedPasses(suggestConnections(workflows.get('flyover')));
    const {s,p,saved,results,scopeId}=await exercise(t,{key:'flyover',ordered:true,limit:5,passes,
      locks:[['cinematographer','lens','50 mm']],brief:'Keep the starting request private.'});
    const {page,errors}=await visit(t,s,p,saved.id,true);
    const base=new URL('/studio/projects/'+p,page.url()).href;
    const original=results[3];
    await page.goto(base+'/team/cinematographer#crew-work');
    const job=page.locator('[data-crew-job="'+original.id+'"]');
    await job.locator('.cw-relay summary').tap();
    const choose=job.locator('[name=solo]');
    const options=await choose.locator('option[value]:not([value=""])').evaluateAll(el=>el.map(o=>o.value));
    assert.equal(new Set(options).size,options.length);
    assert.ok(options.length>=223);
    assert.equal(options[0],results[4].role);
    assert.ok(options.includes('cinematographer'));
    assert.ok(options.includes('creative-director'));
    await choose.selectOption('sound-effects-designer');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    const request='workflow.'+saved.id+'.J3';
    const draft=studioWorkReview(s,p,request);
    for(let i=0;i<13;i++)s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
      roleIds:draft.crew,studioWork:request,reviewDraft:draft,question:draft.question},()=>{});
    assert.ok(!s.workflows.details(p,saved.id).threads.some(row=>row.tasks.some(t=>t.id===original.id)));
    await job.locator('.cw-relay button').tap();
    const form=page.locator('[data-ws-solo=sound-effects-designer]');
    await form.waitFor();
    const url=new URL(page.url()),token=url.searchParams.get('reply');
    assert.ok(!url.href.includes('private'));
    assert.equal((await page.request.get(url.href.replace(token,token.slice(0,-1)+(token.endsWith('1')?'0':'1')))).status(),409);
    assert.equal((await page.request.get(url.href+'&solo=cinematographer')).status(),400);
    assert.equal(await form.locator('textarea').inputValue(),'');
    assert.equal(await page.locator('[data-ws-line]:checked').count(),0);
    assert.ok((await page.locator('[data-ws-line]').evaluateAll(el=>el.map(o=>o.value))).every(k=>k.startsWith(original.id+'.')));
    const field=page.locator('[data-ws-line][value*=".lens."]');
    assert.ok(await field.isVisible());
    await field.check();
    await form.locator('[data-ws-purpose]').selectOption('teach');
    await form.locator('textarea').fill('Teach me how to match the quiet sound of the shore to this lens.');
    const preview=await form.locator('[data-ws-preview]').textContent();
    assert.match(preview,/Creator wording via Cinematographer · Start lens · 50 mm/);
    assert.doesNotMatch(preview,/starting request private|Private evidence/);
    await form.locator('[value=save]').tap();
    await page.locator('[data-ws-canvas]').waitFor();
    const latest=s.workflows.history(p).items[0].id;
    const {parent,plan}=s.workflows.open(p,latest);
    assert.equal(parent,saved.id);
    assert.equal(plan.teach,true);
    assert.equal(plan.jobs[0][0],'sound-effects-designer');
    assert.equal(plan.inputs.length,1);
    assert.equal(plan.inputs[0].task,original.id);
    assert.equal(plan.inputs[0].fixed,true);
    assert.equal(s.workflows.details(p,latest).threads.length,0);
    assert.equal((await page.request.get(url.href.replace(saved.id,latest))).status(),409);
    assert.deepEqual(errors,[]);
  });

test('drawing crews withhold invented clocks, repair only the affected fields and keep an authored time',async()=>{
  const role=findSpecialist('animation-checker'),skill=roleSkill(role.id).pin;
  const calls=[];
  const run=(shared,connected,clock)=>produceContribution({
    approved:{shape:'craft-animation-checker',role:role.id,ask:'Watch for the release.',shared},
    role,skill,work:{roleId:role.id},guides:[],digest:fingerprint,connected,
    model:fixture(async({format,messages})=>{
      const input=JSON.parse(messages[1].content);
      calls.push({keys:format.required,rule:format.properties.clock?.pattern,stage:input.stage});
      return respond(Object.fromEntries(format.required.map(id=>[id,
        id==='clock'?input.preserved?'Check the hold until the bell.':clock:textFor(id)])));
    })
  });
  const event='The paw stays planted until the bell.';
  const reply=await run(event,false,'The contact ends at frame 12.');
  assert.equal(calls.length,2);
  assert.deepEqual(calls[1].keys,['clock']);
  assert.equal(reply.data.contribution.fields.clock,'Check the hold until the bell.');
  assert.match(calls[0].stage,/No clock is supplied/);
  assert.equal(new RegExp(calls[0].rule,'u').test('Frame 9'),false);
  await assert.rejects(run(event,true,'The hold lasts three seconds.'));
  for(const label of ['frame ①','frame ①②','frame ١٢','F１２','Ｆ１２７','② seconds']){
    const invented='Check the hold at '+label+'.';
    await assert.rejects(run(event,true,invented));
    const corrected=await run(event,false,invented);
    assert.equal(corrected.data.contribution.fields.clock,'Check the hold until the bell.');
    const written=await run('End the hold at '+label+'.',false,invented);
    assert.equal(written.data.contribution.fields.clock,invented);
  }
  const timed=await run('The paw stays on the box until frame 12.',false,'Compare frame 12 with the next drawing.');
  assert.equal(timed.data.contribution.fields.clock,'Compare frame 12 with the next drawing.');
  assert.doesNotMatch(calls.at(-1).stage,/No clock is supplied/);
  for(const connected of [false,true]){
    for(const supplied of ['F127','twenty frames','half a second','half a minute','Propose a duration']){
      const answer='Compare '+supplied+' with the landing.';
      const response=await run('Keep the held action. '+supplied+'.',connected,answer);
      assert.equal(response.data.contribution.fields.clock,answer);
      assert.doesNotMatch(calls.at(-1).stage,/No clock is supplied/);
    }
    await run('The second actor holds the gate until the bell.',connected,'Hold the gate until the bell.');
    assert.match(calls.at(-1).stage,/No clock is supplied/);
    const name='Keep the hand on Gate 7 until the bell.';
    const response=await run(name,connected,name);
    assert.equal(response.data.contribution.fields.clock,name);
    assert.match(calls.at(-1).stage,/Preserve named landmarks/);
    assert.equal(calls.at(-1).rule,undefined);
  }
  for(const [id,job] of [...workflows.get('finishcel').jobs,...workflows.get('multiplane').jobs]){
    const artist=findSpecialist(id);
    await produceContribution({
      approved:{shape:workShape('multiplane',id,true),role:id,ask:artist.name+' · '+job,shared:event},
      role:artist,skill:roleSkill(id).pin,work:{roleId:id},guides:[],digest:fingerprint,
      model:fixture(async({format,messages})=>{
        assert.match(JSON.parse(messages[1].content).stage,/No clock is supplied/);
        if(id==='compositor'){
          const hint=JSON.parse(messages[1].content).fields.delivery;
          assert.match(hint,/visible overlap/);
          assert.equal(format.properties.delivery.description,hint);
        }
        return respond(Object.fromEntries(format.required.map(id=>[id,textFor(id)])));
      })
    });
  }
});

for(const [key,index,field,event,last] of [
  ['finishcel',0,'contact','Keep the front paw on the counter until the bell.','clear'],
  ['multiplane',2,'move','Truck right until the doorway clears the post.','delivery']
])test(key+' passes only the named drawing and camera decisions',async t=>{
  const team=workflows.get(key),passes=suggestedPasses(suggestConnections(team));
  const person=team.jobs[index][0];
  const {results,packets}=await exercise(t,{key,ordered:true,limit:5,passes,locks:[[person,field,event]]});
  const proposals=results.slice(1).map(r=>r.contribution);
  assert.deepEqual(proposals.map(c=>c.shape),team.jobs.map(([role])=>'craft-'+role));
  assert.equal(proposals[index].fields[field],event);
  const tasks=packets.filter(packet=>packet.assignment&&!packet.crew&&!packet.sources);
  assert.deepEqual(tasks.map(r=>r.handoff?.read?.length??0),[0,2,3,3,3]);
  assert.equal(tasks[index].fields[field],undefined);
  const handoff=tasks[4].handoff.read;
  assert.equal(handoff[0].fixed,true);
  assert.equal(handoff[0].proposal,event);
  assert.equal(handoff[2].proposal,proposals[3].fields[last]);
  if(key==='finishcel'){
    assert.match(tasks[4].stage,/evidence|verification plan/);
    assert.match(tasks[4].boundary,/Protect fixed cues/);
    assert.match(tasks[2].stage,/transparent gaps/);
  }else assert.match(tasks[1].stage,/horizon/);
});

for(const [key,person,field,event] of [
  ['acting','movement-director','release','Stay turned toward the door with the right hand on the rail.'],
  ['creaturemotion','creature-animator','signal','Drop the crest before changing direction.']
])test(key+' keeps the physical cue through independent animation assignments',async t=>{
  const team=workflows.get(key),passes=suggestedPasses(suggestConnections(team));
  const {results,packets}=await exercise(t,{key,ordered:true,limit:5,passes,locks:[[person,field,event]]});
  const proposals=results.slice(1).map(r=>r.contribution);
  assert.deepEqual(proposals.map(c=>c.shape),team.jobs.map(([role])=>'craft-'+role));
  assert.equal(proposals[1].fields[field],event);
  const tasks=packets.filter(packet=>packet.assignment&&!packet.crew&&!packet.sources);
  assert.deepEqual(tasks.map(r=>r.handoff?.read?.length??0),[0,2,3,3,3]);
  assert.equal(tasks[1].fields[field],undefined);
  const handoff=tasks[4].handoff.read;
  assert.equal(handoff[0].fixed,true);
  assert.equal(handoff[0].proposal,event);
  assert.ok(tasks[4].stage.includes('accepted action'));
  assert.match(tasks[4].boundary,/body part, side, surface and facing/);
  if(key==='acting')assert.equal(tasks[2].handoff.read.find(r=>r.fixed)?.proposal,event);
  assert.equal(handoff[2].proposal,proposals[3].fields[key==='acting'?'distance':'contact']);
});

test('a camera assignment shares settings and tries an undoable key on its exact saved shot',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:42000},async t=>{
  const {startShot}=await import('../src/multiplane/model.mjs');
  const {cameraFacts}=await import('../src/multiplane/crew-key.mjs');
  const key='framecamera',passes=suggestedPasses(suggestConnections(workflows.get(key)));
  let take;
  const makeSource=(s,p)=>{
    const shot=startShot();
    shot.layers[4].name='Private name';
    take=s.planes.save(p,{request:randomUUID(),shot,previous:null});
    return s.workflows.planCamera(p,randomUUID(),'Frame the runner.\n'+cameraFacts(shot,58,4),take.id,58,4,passes);
  };
  const {s,p,saved,packets}=await exercise(t,{key,limit:4,ordered:true,makeSource,
    locks:[['cinematographer','lens','Long 75 mm']]});
  assert.doesNotMatch(JSON.stringify(packets),/Private name|Last crossing/);
  const requests=packets.filter(packet=>packet.assignment&&packet.stage?.startsWith('Propose a single camera'));
  assert.deepEqual(requests.map(r=>r.handoff.read?.length??0),[0,2,3,3]);
  const {page,errors}=await visit(t,s,p,saved.id,true);
  const crew=id=>page.locator('[data-camera="'+id+'"]');
  const pl=id=>page.locator('[data-pl="'+id+'"]');
  await page.locator('a[href$="/multiplane?notes='+saved.id+'"]').first().tap();
  await crew('open').tap();
  assert.equal(await pl('frame').inputValue(),'58');
  assert.equal(await crew('people').locator('fieldset').count(),4);
  assert.equal(await crew('desk').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await crew('clear').tap();
  const lens=crew('people').getByText(/Long 75 mm/).locator('..').locator('input');
  assert.ok(await lens.isChecked());assert.ok(await lens.isDisabled());
  assert.match(await crew('diff').innerText(),/50 → 75 mm/);
  await crew('play').tap();
  await page.waitForFunction(()=>Number(document.querySelector('[data-camera=scrub]').value)>60);
  await crew('jump').tap();
  assert.equal(await crew('scrub').inputValue(),'58');
  await crew('apply').tap();
  assert.ok(await pl('save').isEnabled());
  await pl('undo').tap();assert.ok(await pl('save').isDisabled());
  await pl('redo').tap();await pl('save').tap();
  await page.waitForFunction(()=>document.querySelector('[data-pl=version]').textContent.includes('Take 2'));
  const next=s.planes.open(p,s.planes.history(p).rows[0].id);
  assert.equal(next.previous,take.id);
  assert.deepEqual(next.shot.layers,take.shot.layers);
  assert.equal(next.shot.camera.find(k=>k.frame===58).lens,75);
  assert.equal(s.planes.open(p,take.id).shot.camera.length,2);
  await crew('open').tap();
  assert.ok(await crew('source').isVisible());
  assert.ok(await crew('review').isHidden());
  await crew('layer').selectOption('4');await crew('question').fill('Ease out toward the river.');
  await crew('x').check();await crew('y').check();await crew('focus').check();
  await crew('go').tap();
  await page.waitForURL('**/workspace/*');
  const latest=s.workflows.open(p,page.url().split('/').at(-1));
  assert.equal(latest.plan.cameraTake,next.id);
  assert.equal(latest.plan.cameraLayer,4);
  assert.equal(latest.plan.cameraFrame,58);
  assert.ok(latest.plan.sequence);
  assert.deepEqual(latest.plan.locks.map(r=>r.value),['Center horizontally','Center vertically','Chosen plane']);
  assert.equal(s.workflows.details(p,latest.id).threads.length,0);
  assert.deepEqual(errors,[]);
});

test('a single expression gives the mouth specialist no evidence of nearby frames',async()=>{
  const role=findSpecialist('lip-sync-implementation-specialist');
  const approved={role:role.id,shape:'keyLips',shared:'Stand · frame 35 of 96 · 24 fps.',ask:'Keep her relief subtle.',
    fixed:{corners:'Slight smile'}};
  const props={approved,role,skill:roleSkill(role.id).pin,work:{roleId:role.id},guides:[],digest:fingerprint};
  const offer=respond({speech:'Set a neutral closure at frame 34.',release:'Relax on the breath.',
    check:'Watch that the lips can close.',handoff:'Review the ending close-up.'});
  await assert.rejects(produceContribution({...props,connected:true,model:fixture(async()=>offer)}));
  let n=0;
  const result=await produceContribution({...props,connected:false,model:fixture(async({format})=>{
    if(!n++)return offer;
    assert.deepEqual(format.required,['speech']);
    return respond({speech:'Check the lip seal before the smile.'});
  })});
  assert.equal(n,2);
  assert.equal(result.data.contribution.fields.corners,'Slight smile');
  assert.equal(result.data.contribution.fields.speech,'Check the lip seal before the smile.');
});

test('a close-up crew hands the thought to the eyes, brows and mouth on one saved frame',
  {timeout:300000},async t=>{
  const key='facekey',passes=suggestedPasses(suggestConnections(workflows.get(key)));
  const live=!!process.env.GAMEBRAIN_TEST_IDEA_OPENBOT;
  const data={...defaultFigure,name:'Do not share this name',motion:'still',
    poses:{still:{frames:96,keys:[[34,'smooth',0,14,6,0,0,-10,0,35,0,15,0]]}}};
  let actor;
  const {s,p,saved,packets,draft}=await exercise(t,{key,limit:4,ordered:true,live,
    locks:[['lip-sync-implementation-specialist','corners','Slight smile']],makeSource(s,p){
      actor=s.actors.save(p,{id:randomUUID(),data,previous:null,design:null,workflow:null});
      const brief=poseBrief(poseBaseline(data,poseTarget(data,34)),
        'She recognizes a friend in the balcony to her left. Let her eyes give away the relief before a slight smile.');
      return s.workflows.planPose(p,randomUUID(),brief,actor.id,34,passes,true);
    }});
  for(const value of [actor.id,data.name])assert.ok(!JSON.stringify({draft,packets}).includes(value));
  if(!live){
    const tasks=packets.filter(packet=>packet.assignment&&!packet.crew&&!packet.sources);
    assert.deepEqual(tasks.map(r=>r.handoff?.read?.length??0),[0,2,3,3]);
    assert.equal(tasks[3].fields.corners,undefined);
    assert.equal(tasks[3].handoff.read.at(-1).proposal,textFor('read'));
  }
  const {crew,base,initial}=s.actors.view(p,null,null,saved.id);
  assert.equal(base.id,actor.id);
  assert.equal(crew.focus.frame,34);
  assert.ok(crew.focus.face);
  const people=crew.runs[0].people,offers=people.flatMap(person=>person.settings);
  assert.deepEqual(people.map(person=>person.settings.length),[2,2,2,1]);
  assert.deepEqual(offers.map(item=>item.control),['ease','blink','gaze','eyesUp','brow','lift','corners'].map(k=>'pose.'+k));
  assert.equal(offers.at(-1).value,25);
  assert.ok(offers.at(-1).held);
  const proposed=structuredClone(initial);
  for(const item of offers)applyPose(proposed,crew.focus,item);
  const changed=structuredClone(proposed);
  changed.poses.still.keys[0][14]=24;
  assert.throws(()=>s.actors.save(p,{id:randomUUID(),previous:null,design:null,data:changed,workflow:saved.id,
    fittedFrom:actor.id,sources:offers.map(row=>row.token)}),{status:409});
  if(!process.env.GAMEBRAIN_TEST_CHROMIUM)return;
  const {page,errors}=await visit(t,s,p,saved.id,true);
  const el=k=>page.locator('[data-ac-'+k+']').first();
  await page.locator('a[href$="/actors?from='+saved.id+'"]').tap();
  await el('fallback').waitFor({state:'hidden'});
  assert.equal(await el('focus').getAttribute('aria-pressed'),'true');
  assert.match(await el('code').innerText(),/^35 \/ 96/);
  const heading=el('team').locator(':scope > summary');
  await heading.tap();
  await el('group').tap();
  assert.match(await el('summary').innerText(),/6 credited/);
  await el('undo').tap();
  assert.match(await el('summary').innerText(),/7 suggestions/);
  await el('compare').locator('summary').tap();
  await el('allow').tap();
  await el('group').tap();
  await heading.tap();
  await el('save').tap();
  await page.waitForURL('**/actors/*');
  const next=s.actors.open(p,page.url().split('/').pop());
  assert.equal(next.credits.length,7);
  assert.equal(next.copyOf,actor.id);
  assert.deepEqual(next.data.poses,proposed.poses);
  assert.deepEqual(next.data.poses.still.keys[0].slice(3,6),[14,6,0]);
  assert.deepEqual(next.data.poses.still.keys[0].slice(7,13),[-10,0,35,0,15,0]);
  assert.deepEqual(s.actors.open(p,actor.id).data.poses,data.poses);
  assert.equal(await page.evaluate(()=>document.scrollingElement.scrollWidth),375);
  assert.deepEqual(errors,[]);
});

async function keyCrew(t,existing=false){
  const key='posecrew',passes=suggestedPasses(suggestConnections(workflows.get(key)));
  let actor;
  const data={...defaultFigure,name:'Private performer',motion:'still'};
  if(existing)data.poses={still:{frames:96,keys:[[34,'smooth',68,0,0,0,0,0,0,0,0,0,0]]}};
  const makeSource=(s,p)=>{
    actor=s.actors.save(p,{id:randomUUID(),data,previous:null,design:null,workflow:null});
    const baseline=poseBaseline(data,poseTarget(data,34));
    return s.workflows.planPose(p,randomUUID(),poseBrief(baseline,'Look toward the door.'),actor.id,34,passes);
  };
  const crew=await exercise(t,{key,limit:5,makeSource,ordered:true,locks:[['animator','left','Neutral']]});
  return {...crew,actor};
}

test('the pose crew can only credit exact settings on the reviewed action and saved frame',async t=>{
  const {s,p,packets,saved,results,actor}=await keyCrew(t);
  const task=packets.filter(pk=>pk.assignment&&!pk.crew&&!pk.sources);
  assert.deepEqual(task.map(r=>r.handoff?.read?.length??0),[0,2,3,3,3]);
  assert.equal(task[3].fields.left,undefined);
  assert.equal(task[4].handoff.read[0].proposal,'Neutral');
  assert.equal(task[4].handoff.read[0].fixed,true);
  assert.equal(results[4].contribution.fields.left,'Neutral');
  assert.ok(!JSON.stringify(packets).includes(actor.id));
  assert.ok(!JSON.stringify(packets).includes(actor.data.name));
  const {crew,initial,base}=s.actors.view(p,null,null,saved.id);
  assert.equal(base.id,actor.id);
  assert.equal(crew.focus.frame,34);
  const offers=crew.runs[0].people.flatMap(person=>person.settings);
  assert.equal(offers.length,12);
  const data=structuredClone(initial);
  for(const item of offers)applyPose(data,crew.focus,item);
  const request={previous:null,data,design:null,fittedFrom:actor.id,workflow:saved.id,sources:offers.map(r=>r.token)};
  const write=changes=>s.actors.save(p,{...request,id:randomUUID(),...changes});
  assert.throws(()=>s.actors.view(p,null,null,saved.id,actor.id));
  assert.throws(()=>write({fittedFrom:null}));
  assert.throws(()=>write({fittedFrom:randomUUID()}));
  assert.throws(()=>write({data:actor.data}),{status:409});
  assert.throws(()=>write({data:{...data,tempo:101}}),{status:409});
  const changed=structuredClone(data);
  changed.poses.still.keys[0][0]=35;
  assert.throws(()=>write({data:changed}),{status:409});
  changed.poses.still.keys[0][0]=34;
  changed.poses.still.keys[0][2]=67;
  assert.throws(()=>write({data:changed}),{status:409});
  const result=write({});
  assert.equal(result.copyOf,actor.id);
  assert.equal(result.credits.length,12);
  assert.equal(result.credits.find(row=>row.control==='pose.left').held,true);
  assert.deepEqual(s.actors.open(p,actor.id).data,actor.data);
  const fork=s.actors.save(p,{id:randomUUID(),previous:null,data,design:null,workflow:saved.id,copyOf:result.id,sources:request.sources});
  assert.equal(fork.credits.length,12);
});

test('try a five-person pose at a precise saved frame, protect an existing gaze and reopen the new take',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:40000},async t=>{
  const {s,p,saved,actor}=await keyCrew(t,true);
  const {page,errors}=await visit(t,s,p,saved.id,true);
  const el=k=>page.locator('[data-ac-'+k+']').first();
  await page.locator('a[href$="/actors?from='+saved.id+'"]').tap();
  await page.locator('[data-performance]:not([inert])').waitFor();
  const team=el('team');
  await team.locator(':scope > summary').tap();
  assert.match(await el('code').innerText(),/^35 \/ 96/);
  await el('group').tap();
  assert.match(await el('summary').innerText(),/11 credited/);
  await el('undo').tap();
  assert.match(await el('summary').innerText(),/12 suggestions/);
  await el('compare').locator('summary').tap();
  await el('allow').tap();await el('group').tap();
  assert.match(await el('summary').innerText(),/12 credited/);
  await team.locator(':scope > summary').tap();
  await el('tab="poses"').tap();
  await page.locator('[data-pt-channel="turn"]').evaluate(node=>{
    node.value=43;node.dispatchEvent(new Event('input'));node.dispatchEvent(new Event('change'));
  });
  assert.match(await el('summary').textContent(),/11 credited/);
  await el('save').tap();await page.waitForURL('**/actors/*');
  const next=s.actors.open(p,page.url().split('/').pop());
  assert.equal(next.copyOf,actor.id);
  assert.equal(next.credits.length,11);
  assert.ok(!next.credits.some(row=>row.control==='pose.turn'));
  assert.equal(next.data.poses.still.keys[0][3],43);
  assert.equal(s.actors.open(p,actor.id).data.poses.still.keys[0][2],68);
  assert.equal(await page.evaluate(()=>document.scrollingElement.scrollWidth),375);
  assert.deepEqual(errors,[]);
});

test('the sound team protects dialogue through Foley, spatial placement and the listening check',async t=>{
  const key='soundpost',passes=suggestedPasses(suggestConnections(workflows.get(key)));
  const speech='Keep the whisper clear. A latch may click only after the last word.';
  const contact='The glove releases the latch. One click after the final word.';
  const {results,packets,s,p,saved}=await exercise(t,{key,ordered:true,limit:6,passes,
    locks:[['supervising-sound-editor','speech',speech],['foley-artist','contact',contact]]});
  const proposals=results.slice(1).map(r=>r.contribution);
  assert.deepEqual(proposals.map(c=>c.shape),workflows.get(key).jobs.map(([role])=>'craft-'+role));
  assert.equal(proposals[0].fields.speech,speech);
  assert.equal(proposals[2].fields.loop,'Keep the original take');
  assert.equal(proposals[3].fields.contact,contact);
  const tasks=packets.filter(packet=>packet.assignment&&!packet.crew&&!packet.sources);
  assert.equal(tasks.filter(p=>p.stage?.includes('no audio or footage')).length,6);
  assert.ok(tasks.every(p=>p.stage.includes('no clock or meter')));
  assert.deepEqual(tasks.map(r=>r.handoff?.read?.length??0),[0,2,3,3,3,3]);
  assert.equal(tasks[0].fields.speech,undefined);
  assert.equal(tasks[3].fields.contact,undefined);
  assert.ok(tasks[4].handoff.read.some(r=>r.proposal===contact&&r.fixed===true));
  assert.deepEqual(tasks[5].handoff.read.map(row=>row.proposal),
    [proposals[1].fields.tone,proposals[4].fields.path,speech]);
  assert.ok(!JSON.stringify(tasks[5].handoff.read).includes(contact));
  const {soundCrew}=await import('../src/sound-edit/route.mjs');
  const crew=soundCrew(s,p,saved.id);
  assert.equal(crew.groups.length,1);
  assert.ok(crew.groups[0][3].lines.some(line=>line.fixed&&line.value===contact));
  assert.ok(crew.groups[0][0].lines.some(line=>line.fixed&&line.value===speech));
});

test('the visual crew hands off only chosen fields and carries the exact final prop state',async t=>{
  const key='designsheet',passes=suggestedPasses(suggestConnections(workflows.get(key)));
  const start='Repeat arches on doors, hoods and tools.';
  const end='The flag folds down and stays down when control returns.';
  const {results,packets}=await exercise(t,{key,ordered:true,limit:5,passes,
    locks:[['production-designer','motif',start],['prop-artist','states',end]]});
  const proposals=results.slice(1).map(r=>r.contribution);
  assert.deepEqual(proposals.map(c=>c.shape),workflows.get(key).jobs.map(([role])=>'craft-'+role));
  assert.equal(proposals[0].fields.motif,start);
  assert.equal(proposals[3].fields.states,end);
  const tasks=packets.filter(packet=>packet.stage?.includes('given action only'));
  assert.equal(tasks.length,5);
  assert.equal(tasks[0].fields.motif,undefined);
  assert.equal(tasks[3].fields.states,undefined);
  assert.deepEqual(tasks.map(r=>r.handoff?.read?.length??0),[0,3,3,3,3]);
  assert.equal(tasks[1].handoff.read[0].proposal,start);
  assert.equal(tasks[1].handoff.read[0].fixed,true);
  assert.deepEqual(tasks[4].keepFromHandoff,['Prop Artist · Readable states']);
  assert.match(tasks[4].boundary,/surface and light/u);
  assert.equal(tasks[0].keepFromHandoff,undefined);
  assert.doesNotMatch(JSON.stringify(tasks[2].fields),/One or two concise sentences/u);
  assert.equal(tasks[4].handoff.read[2].fixed,true);
  assert.equal(tasks[4].handoff.read[1].fixed,undefined);
  assert.deepEqual(results.at(-1).sources.map(({fixed,value,marked})=>[fixed,marked,value]),
    [[false,undefined,proposals[1].fields.outline],[false,undefined,proposals[2].fields.masses],[true,true,end]]);
  assert.ok(results.every(row=>!Object.hasOwn(row,'received')));
  assert.deepEqual(tasks[4].handoff.read.map(row=>row.proposal),
    [proposals[1].fields.outline,proposals[2].fields.masses,end]);
  assert.ok(!JSON.stringify(tasks[4].handoff.read).includes(start));
});

test('received choices require an exact earlier task and are never inferred from matching words',async()=>{
  const {inputsFor}=await import('../src/workspace/sequence.mjs');
  const from='prop-artist',to='look-development-artist',label='Readable states';
  const shape='craft-'+from,value='Keep it open.',author='Prop Artist';
  const receipt={author,label,proposal:value};
  const source={shape,fields:{states:value},held:['states']};
  const rows=[{}, {role:from,id:'source',specialist:author,contribution:source},{role:to,contribution:{}}];
  const order=[{id:from,shape},{id:to,read:[{from,key:'states',label}]}];
  const read=list=>inputsFor(order,rows,2,JSON.stringify(list));
  assert.equal(read([receipt])[0].marked,false);
  assert.equal(read([{...receipt,fixed:true}])[0].marked,true);
  for(const altered of [{author:'Other'},{proposal:value+'!'},{label:'Something else'},{fixed:'true'}]){
    assert.equal(read([{...receipt,...altered}]),undefined);
  }
  for(const invalid of [[],null,[null],[receipt,receipt]])assert.equal(read(invalid),undefined);
  delete source.held;
  assert.equal(read([{...receipt,fixed:true}]),undefined);
  assert.equal(read([receipt])[0].fixed,false);
  rows[1].role='other';
  assert.equal(read([receipt]),undefined);
});

test('a phone keeps received instructions beside the reply and out of its selected exports',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:30000},async t=>{
    const key='designsheet',end='Keep the <flag> folded after the last letter.';
    const {s,p,saved,mission}=await exercise(t,{key,ordered:true,limit:5,
      passes:suggestedPasses(suggestConnections(workflows.get(key))),locks:[['prop-artist','states',end]]});
    const storageDirectory=await mkdtemp(join(tmpdir(),'gb-creative-'));
    t.after(()=>rm(storageDirectory,{recursive:true,force:true,maxRetries:3}));
    const libraryFiles=createLibraryFiles({storageDirectory});
    const {page,errors}=await visit(t,s,p,saved.id,true,libraryFiles);
    const recipient=page.locator('[data-delivery]').last();
    assert.equal(await recipient.locator('[data-receipts] aside p').textContent(),end);
    assert.equal(await recipient.locator('[data-receipts] flag').count(),0);
    const incoming=recipient.locator('[data-received]');
    await incoming.locator('summary').tap();
    assert.equal(await incoming.locator('p').count(),2);
    await recipient.locator('[data-piece]').check();
    await page.locator('[data-reload]').tap();
    await page.waitForFunction(()=>!document.querySelector('[data-reload]').hasAttribute('aria-busy'));
    assert.ok(await incoming.evaluate(node=>node.open));
    assert.ok(await recipient.locator('[data-piece]').isChecked());
    for(const format of ['text','json']){
      const [file]=await Promise.all([page.waitForEvent('download'),page.locator('[data-export='+format+']').click()]);
      const value=await readFile(await file.path(),'utf8');
      assert.match(value,/Look Development Artist/u);
      assert.doesNotMatch(value,/last letter|Readable states|Proposal for masses/u);
    }
    await page.goto(page.url().split('#')[0]+'?room='+mission);
    const fixed=page.locator('.tk-fixed:not([hidden])');
    await fixed.first().waitFor();
    assert.equal(await fixed.last().locator('p').textContent(),end);
    const link='/studio/projects/'+p+'/look/sheets?from='+saved.id;
    const workflow=page.url().split('?')[0];
    await page.goto(workflow);
    await page.locator('a[href="'+link+'"]').first().tap();
    await page.locator('[data-design-desk][data-ready]').waitFor();
    await page.locator('[data-ds-study]').selectOption('prop');
    const sheet=page.locator('[data-ds-people]');
    assert.equal(await sheet.locator('details').count(),5);
    assert.equal(await sheet.locator('flag').count(),0);
    assert.equal(await sheet.locator('p').filter({hasText:end}).count(),2);
    const value=sheet.locator('details[open] p').filter({hasText:end});
    await value.locator('+ button').tap();
    assert.equal(await page.locator('[data-ds-note]').inputValue(),end);
    await page.locator('[data-ds-title]').fill('Continuity');
    await page.locator('[data-ds-paper]').tap();
    await page.locator('[data-ds-save]').tap();
    await page.waitForURL(url=>url.pathname.includes('/look/sheets/'));
    const id=page.url().split('/').at(-1);
    const record=s.designSheets.open(p,id);
    assert.equal(record.workflow,saved.id);assert.equal(record.mission,mission);
    await page.reload();await page.locator('[data-design-desk][data-ready]').waitFor();
    assert.equal(await sheet.locator('p').filter({hasText:end}).count(),2);
    assert.equal(await page.locator('[data-ds-note]').inputValue(),end);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
  });

test('brief the artists from a phone and refresh replies around unsaved changes',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:35000},async t=>{
    const {s,p,saved}=await exercise(t,{key:'lookdev',ordered:true,limit:5,
      passes:suggestedPasses(suggestConnections(workflows.get('lookdev')))});
    const {page,errors}=await visit(t,s,p,saved.id,true);
    const base=new URL('/studio/projects/'+p,page.url()).href;
    const el=k=>page.locator('[data-'+k+']');
    await page.goto(base+'/look?from='+saved.id);
    await el('ac-group').first().waitFor();
    await el('swatch="0"').fill('#854178');
    await el('name').fill('My private frame');
    await el('lk-return').tap();
    await page.waitForFunction(()=>document.querySelector('[data-lk-request]').textContent.includes('Team replies loaded'));
    await el('ac-group').tap();
    assert.equal(await el('ac-chosen').locator('a').count(),12);
    assert.equal(await el('swatch="0"').inputValue(),'#854178');
    await el('lk-ask').locator('summary').first().tap();
    const ask=el('lk-brief');
    await ask.locator('textarea').fill('No pixel art. Try Anime with Garden shade.');
    for(const option of ['Anime','Garden shade'])await ask.locator('[data-hints] button').filter({hasText:option}).tap();
    assert.equal(await el('lk-kept').textContent(),'2');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const data=await ask.evaluate(form=>Object.fromEntries(new FormData(form)));
    const post=form=>page.request.post(base+'/look?brief=1',{headers:{origin:new URL(base).origin},form});
    assert.equal((await page.request.post(base+'/look?brief=1',{form:data})).status(),403);
    assert.equal((await post({...data,'keep-primary':'wrong'})).status(),400);
    assert.equal((await post({...data,extra:'wrong'})).status(),400);
    assert.equal((await post({...data,brief:' '})).status(),400);
    await page.route(url=>url.href===base+'/look?brief=1',route=>route.fulfill({status:201,json:{}}),{times:1});
    await ask.locator('[type=submit]').tap();
    await page.waitForFunction(()=>document.querySelector('[data-lk-request]').textContent.includes('Retry'));
    assert.equal(await el('lk-open').getAttribute('href'),'/studio/projects/'+p+'/workspace/'+saved.id);
    assert.ok(await ask.isVisible());
    assert.deepEqual(await ask.evaluate(form=>Object.fromEntries(new FormData(form))),data);
    await ask.locator('[type=submit]').tap();
    await page.waitForFunction(()=>document.querySelector('[data-lk-request]').textContent.includes('Brief saved'));
    const id=new URL(await el('lk-open').evaluate(a=>a.href)).pathname.split('/').at(-1);
    const {plan}=s.workflows.open(p,id);
    assert.equal(plan.key,'lookdev');
    assert.equal(plan.sequence.length,5);
    assert.equal(plan.brief,data.brief);
    assert.deepEqual(plan.locks.map(row=>row.value),['Anime','Garden shade']);
    assert.equal(s.workflows.details(p,id).threads.length,0);
    assert.equal((await (await post(data)).json()).id,id);
    await el('lk-return').tap();
    await page.waitForFunction(()=>document.querySelector('[data-lk-request]').textContent.includes('No settings yet'));
    assert.equal(await el('name').inputValue(),'My private frame');
    assert.equal(await el('swatch="0"').inputValue(),'#854178');
    assert.equal(await el('ac-chosen').locator('a').count(),12);
    assert.equal(s.looks.current(p),null);
    assert.deepEqual(errors,[]);
  });

test('a creator compares a look crew, keeps exact artist credits and takes the grade to a landscape',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:37000},async t=>{
    const passes=suggestedPasses(suggestConnections(workflows.get('lookdev')));
    const locks=[['styling-specialist','primary','Anime'],['color-direction-specialist','ramp','Garden shade']];
    const {s,p,saved}=await exercise(t,{key:'lookdev',ordered:true,limit:5,passes,locks});
    const {page,errors}=await visit(t,s,p,saved.id,true);
    const base=new URL('/studio/projects/'+p,page.url()).href;
    const desk=base+'/look?from='+saved.id;
    assert.equal(workDestination(s.project(p),'lookdev',saved.id).path,'/look?from='+saved.id);
    await page.locator('a[href$="/look?from='+saved.id+'"]').first().tap();
    await page.waitForURL(desk);
    const el=k=>page.locator('[data-'+k+']');
    await el('ac-group').first().waitFor();
    assert.equal(await el('ac-try').count(),14);
    assert.equal(await el('ac-chosen').locator('a').count(),0);
    await el('ac-group').tap();
    assert.equal(await el('primary').inputValue(),'anime');
    assert.equal(await el('swatch="0"').inputValue(),'#101f28');
    assert.equal(await el('ac-chosen').locator('a').count(),13);
    assert.equal(s.looks.current(p),null);
    await el('ac-undo').tap();
    assert.equal(await el('ac-chosen').locator('a').count(),0);
    assert.equal(await el('primary').inputValue(),'feature');
    await el('ac-group').tap();
    await el('name').fill('A private ink test');
    await el('use').tap();
    await page.waitForURL(/\/look\/[a-f0-9-]{36}\?from=/u);
    const original=s.looks.current(p),full=s.looks.inspect(p,original.id);
    assert.equal(full.team.workflow,saved.id);
    assert.equal(full.team.credits.length,13);
    assert.equal(full.team.credits.filter(item=>item.held).length,2);
    assert.ok(!Object.hasOwn(original,'team'));
    const forged={action:'save',base:s.looks.view(p).base,source:null,
      look:{...original.look,primary:'feature'},team:{workflow:saved.id,sources:full.team.credits.map(item=>item.token)}};
    assert.throws(()=>s.looks.save(p,forged),{status:409});
    const other=s.createProject({title:'Elsewhere',media:'film',creator:'A',description:'Other.'});
    assert.throws(()=>s.looks.save(other,{...forged,base:null,look:original.look}),{status:404});
    assert.equal((await page.request.get(desk+'&from='+saved.id)).status(),400);
    await page.reload();
    await el('ac-chosen').locator('a').first().waitFor();
    await el('pane=technique').tap();
    await el('swatch="0"').fill('#123456');
    assert.equal(await el('ac-chosen').locator('a').count(),12);
    await el('ac-group').tap();
    assert.equal(await el('swatch="0"').inputValue(),'#123456');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const previous=page.url();
    await el('save').tap();
    await page.waitForURL(u=>u.href!==previous);
    const next=s.looks.inspect(p,new URL(page.url()).pathname.split('/').at(-1));
    assert.equal(next.team.credits.length,12);
    assert.ok(!next.team.credits.some(row=>row.control==='ramp'));
    assert.equal(s.looks.current(p).id,original.id);
    await el('current').tap();
    await page.waitForURL(previous);
    assert.equal(await el('ac-chosen').locator('a').count(),13);
    assert.equal(await el('swatch="0"').inputValue(),'#101f28');
    await page.goto(base+'/landscape');
    await page.waitForSelector('[data-landscape]:not([inert])');
    const ref=JSON.parse(await page.locator('[data-landscape]').getAttribute('data-ls-source'));
    assert.equal(ref.projectStyle.look,original.id);
    assert.deepEqual(ref.projectStyle.palette,original.look.palette);
    assert.ok(!JSON.stringify(ref).includes(full.team.credits[0].token));
    assert.deepEqual(errors,[]);
  });

test('the art crew can open a light check on the current frame without applying a setting or sending the picture',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:360000},async t=>{
  const live=!!process.env.GAMEBRAIN_TEST_IDEA_OPENBOT;
  const passes=suggestedPasses(suggestConnections(workflows.get('lookdev')));
  const brief='Light review · row 1 of 3, column 3 of 4. Brightness 115 to 139 of 255. Newly at a low limit 0%, high 58.3%. Exposure 14, warmth 5.';
  const {s,p,saved,results}=await exercise(t,{key:'lookdev',ordered:true,limit:5,passes,brief,live});
  const {page,errors}=await visit(t,s,p,saved.id,true);
  await page.locator('a[href$="/look?from='+saved.id+'"]').first().tap();
  await page.waitForURL('**/look?from='+saved.id);
  const q=k=>page.locator('[data-proof-'+k+']');
  const box=page.locator('[data-proof]'),buttons=page.locator('[data-light-cue]');
  await buttons.first().waitFor();
  assert.equal(await buttons.count(),5);
  let posts=0;
  page.on('request',req=>{if(req.method()==='POST')posts++;});
  await page.locator('[data-pane=grade]').tap();
  await page.locator('[data-grade=light]').fill('45');
  for(const [i,button] of (await buttons.all()).entries()){
    await button.tap();
    const mode=await button.getAttribute('data-light-review');
    assert.ok((await q('task').innerText()).includes(results[i+1].contribution.fields.check));
    assert.ok(await q('reference').isVisible());
    assert.match(await q('prior').innerText(),/115 → 139 .*58\.3%/u);
    assert.match(await q('position').textContent(),/Row 1 .* Column 3/u);
    await q('full').tap();await q('locate').tap();
    assert.match(await q('position').textContent(),/Row 1 .* Column 3/u);
    if(i===3)assert.equal(mode,'clip');
    assert.equal(await q(mode==='phone'?'phone':'mode="'+mode+'"').getAttribute('aria-pressed'),'true');
    await q('close').tap();
  }
  await page.locator('[data-light-review]:not([data-light-cue])').tap();
  assert.ok(await q('task').isHidden());
  const first=q('grid').getByRole('button').first();
  await first.tap();await first.press('ArrowRight');await page.keyboard.press('ArrowDown');
  assert.match(await q('position').textContent(),/Row 2 .* Column 2/u);
  const reading=await q('reading').innerText();
  await q('mode="mono"').tap();await q('before').tap();await q('phone').tap();
  await q('mode="change"').tap();await q('wipe').fill('37');
  assert.equal(await q('reading').innerText(),reading);
  await q('mode="clip"').tap();await q('peak').tap();
  assert.notEqual(await q('position').innerText(),'Whole frame');
  for(const width of [1440,375,320]){
    await page.setViewportSize({width,height:812});
    assert.ok(await box.evaluate(el=>el.scrollWidth<=el.clientWidth));
  }
  await q('share').locator('summary').tap();
  const row=await q('line').innerText();
  await q('add').tap();
  const text=page.locator('[data-lk-brief] [name=brief]');
  assert.equal(await text.inputValue(),row);
  assert.match(row,/^Light review · row [1-4]/);
  assert.doesNotMatch(row,/blob:|private|http|png|data:/iu);
  assert.equal(await page.locator('[data-grade=light]').inputValue(),'45');
  await page.locator('[data-light-review]:not([data-light-cue])').tap();
  await q('peak').tap();
  assert.ok(await q('fix').isEnabled());
  await q('fix').tap();
  await q('reset').waitFor();
  assert.ok(await q('keep').isEnabled());
  assert.ok(await q('share').isHidden());
  assert.match(await q('status').innerText(),/New clipping here/);
  await q('reset').tap();
  assert.equal(await q('light').inputValue(),'45');
  await q('light').fill('8');
  await q('warmth').fill('16');
  await q('close').tap();
  assert.equal(await page.locator('[data-grade=light]').inputValue(),'45');
  await page.locator('[data-light-review]:not([data-light-cue])').tap();
  await q('light').fill('12');await q('warmth').fill('-2');
  await q('keep').tap();
  assert.equal(await page.locator('[data-grade=light]').inputValue(),'12');
  assert.equal(await page.locator('[data-grade=warmth]').inputValue(),'-2');
  assert.equal(await page.locator('[data-ac-chosen] a').count(),0);
  assert.equal(s.looks.current(p),null);
  assert.equal(await page.locator('[data-ac-chosen] a').count(),0);
  assert.equal(s.looks.current(p),null);
  assert.equal(posts,0);
  assert.deepEqual(errors,[]);
});

test('a lighting reference alone gives each artist an inspection choice without inventing the scene',
  {timeout:360000},async t=>{
  const {lightLine,colorLine}=await import('../src/look/reference-lines.mjs');
  const {guideLook}=await import('../src/look/guide-look.mjs');
  const {paletteForms}=await import('../src/look/palette-roles.mjs');
  const colors=['#070819','#353147','#6b2b22','#745770','#c0806e'];
  const light=lightLine({light:-10,warmth:5});
  const ramp=colorLine({palette:colors,grade:{tint:0}});
  const brief=light+'\n'+ramp;
  for(const [shape,choices] of Object.entries(paletteForms)){
    const packet={creatorBrief:brief},guard=guideLook(packet,shape);
    assert.deepEqual(packet.reference,{trial:{light:-10,warmth:5},colors:{palette:colors,grade:{tint:0}}});
    const revised={creatorBrief:[brief,lightLine({light:-7,warmth:8}),colorLine({palette:colors,grade:{tint:9}})].join('\n')};
    assert.ok(guideLook(revised,shape));
    assert.deepEqual(revised.reference,{trial:{light:-7,warmth:8},colors:{palette:colors,grade:{tint:9}}});
    assert.equal(guideLook({creatorBrief:'Keep the red coat.\n'+brief},shape),undefined);
    assert.equal(guideLook({creatorBrief:brief+' revised'},shape),undefined);
    assert.equal(guideLook({creatorBrief:light,creatorCorrection:'Adjust the rim light.'},shape),undefined);
    assert.equal(guideLook({creatorBrief:ramp},shape,true),undefined);
    const free=choices.find(row=>!row[4]);
    const properties=Object.fromEntries([free[0],'check','handoff'].map(key=>[key,{}]));
    guard.constrain({properties});
    for(const [key,field] of Object.entries(properties)){
      assert.ok(field.enum.length>=2);
      for(const phrase of field.enum){
        assert.ok(guard.check({[key]:phrase}));
        assert.ok(phrase.length<=(key==='check'?185:key==='handoff'?165:free[2]));
      }
      assert.equal(guard.check({[key]:'An invented suit of armor fills the frame.'}),false);
    }
  }
  const live=!!process.env.GAMEBRAIN_TEST_IDEA_OPENBOT;
  const passes=suggestedPasses(suggestConnections(workflows.get('lookdev')));
  const {results,packets}=await exercise(t,{key:'lookdev',ordered:true,limit:5,passes,brief,live});
  assert.equal(results.length,6);
  assert.equal(results[1].contribution.fields.world,'Your own world');
  for(const row of results.slice(1)){
    const {fields,shape}=row.contribution;
    const guard=guideLook({creatorBrief:brief},shape);
    assert.ok(guard.check(fields));
  }
  if(!live)for(const packet of packets.slice(-5))assert.equal(packet.creatorBrief,brief);
});

test('a visual direction crew hands palette and lighting choices between independent artists',async t=>{
  const passes=suggestedPasses(suggestConnections(workflows.get('lookdev')));
  const locks=[['styling-specialist','primary','Anime'],['color-direction-specialist','ramp','Garden shade']];
  const {s,p,saved,results,packets}=await exercise(t,{key:'lookdev',ordered:true,limit:5,passes,locks,
    brief:'A quiet courtyard. Keep the character visible on a small screen.'});
  assert.equal(results.length,6);
  assert.deepEqual(results.slice(1).map(row=>row.contribution.shape),
    ['paintStyle','paintPalette','paintRamp','paintLight','paintEdge']);
  assert.deepEqual(packets.slice(-5).map(row=>row.handoff.read.length),[0,3,3,3,3]);
  assert.equal(results[1].contribution.fields.primary,'Anime');
  assert.equal(results[2].contribution.fields.ramp,'Garden shade');
  assert.ok(packets.at(-2).handoff.read.some(row=>row.proposal==='Garden shade'));
  assert.equal(s.workflows.open(p,saved.id).plan.lead,'art-assets-lead');
  assert.ok(!JSON.stringify(packets).includes('Hidden context'));
});

test('a camera crew can propose a move on a saved landscape without rewriting existing shots',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:45000},async t=>{
    const passes=suggestedPasses(suggestConnections(workflows.get('flyover')));
    const locks=[['cinematographer','lens','50 mm'],['editor','seconds','2 seconds']];
    const {s,p,saved,results,packets}=await exercise(t,{key:'flyover',ordered:true,limit:5,passes,locks,
      brief:'Start long on the far stop, then reveal a route home.'});
    assert.equal(results.length,6);
    assert.equal(results[3].contribution.fields.lens,'50 mm');
    assert.ok(packets[4].handoff.read.some(row=>row.proposal==='50 mm'));
    const {landKind,originalLand}=await import('../src/landscape/plan.mjs');
    const prior={frames:24,motion:'linear',start:{east:0,north:10,up:45,heading:78,pitch:-11,lens:35}};
    const input={id:randomUUID(),title:'Land',workflow:null,copied:null,previous:null,sources:[],
      data:{kind:landKind,land:originalLand,frame:{turn:40,tilt:28,distance:214,clock:3},shots:[prior]}};
    const previous=s.landscapes.save(p,input);
    const {page,errors}=await visit(t,s,p,saved.id,true);
    const link=page.locator('a[href$="/landscape?from='+saved.id+'"]').first();
    await link.tap();
    await page.waitForSelector('[data-landscape]:not([inert])');
    await page.locator('.ls-versions summary').tap();
    const open=page.getByRole('link',{name:'Try with this crew'}).first();
    const href=await open.getAttribute('href');
    assert.ok(href.includes(previous.id));
    await page.goto(new URL(href,page.url()).href);
    await page.waitForSelector('[data-landscape]:not([inert])');
    const panel=page.locator('[data-ls-camera-team]');
    const at=key=>panel.locator('[data-ac-'+key+']');
    await at('team').locator('summary').first().tap();
    await at('group').first().tap();
    assert.equal(await at('chosen').locator('a').count(),8);
    await panel.locator('[data-ls-try-move]').tap();
    const lens=page.locator('[data-direct-field=lens]');
    assert.equal(await lens.inputValue(),'50');
    await lens.selectOption('24');
    await page.locator('[data-shot-add]').tap();
    await page.locator('[data-shot-finish]').tap();
    await page.locator('[data-tr-exit]').tap();
    assert.equal(await at('chosen').locator('a').count(),7);
    await at('group').first().tap();
    assert.equal(await at('chosen').locator('a').count(),7);
    await page.locator('[data-ls-pin]').tap();
    await page.waitForURL(url=>!url.search&&url.pathname.endsWith(previous.id)===false);
    await page.waitForSelector('[data-landscape]:not([inert])');
    const id=page.url().split('/').at(-1),take=s.landscapes.open(p,id);
    assert.equal(take.camera.workflow,saved.id);
    assert.equal(take.camera.credits.length,7);
    assert.equal(take.camera.choices.lens,'24');
    assert.equal(take.workflow,null);
    assert.equal(take.data.shots[1].start.lens,24);
    assert.equal(take.data.shots[1].frames,48);
    assert.deepEqual(take.data.shots[0],prior);
    assert.equal(JSON.stringify(take.data).includes(saved.id),false);
    const payload={...input,id,previous:previous.id,data:take.data,
      camera:{workflow:saved.id,choices:take.camera.choices,sources:take.camera.credits.map(c=>c.token)}};
    assert.deepEqual(s.landscapes.save(p,payload),take);
    payload.camera.sources[0]='other';
    assert.throws(()=>s.landscapes.save(p,{...payload,previous:id,id:randomUUID()}),{status:409});
    assert.throws(()=>s.landscapes.save(p,{...input,workflow:saved.id,id:randomUUID()}));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
  });

test('the landscape crew sends selected proposals to an editable world and respects creator decisions',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:50000},async t=>{
    const passes=suggestedPasses(suggestConnections(workflows.get('habitat')));
    const locks=[['foliage-physics-specialist','trees','Mixed woodland'],['weather-systems-specialist','light','First light']];
    const {s,p,saved,packets,results}=await exercise(t,{key:'habitat',ordered:true,limit:5,passes,locks,
      brief:'Pine forest at sunrise. A storm clears over breaking waves.'});
    assert.equal(results.length,6);
    assert.equal(results[5].contribution.fields.trees,'Mixed woodland');
    assert.ok(!packets.at(-1).fields.trees);
    assert.deepEqual(packets.at(-1).handoff.read.map(row=>row.proposal),[
      results[1].contribution.fields.footing,results[3].contribution.fields.movement,
      results[4].contribution.fields.tide]);
    const {page,errors}=await visit(t,s,p,saved.id,true);
    const link=page.locator('a[href$="/landscape?from='+saved.id+'"]').first();
    await link.scrollIntoViewIfNeeded();
    await link.tap();
    await page.waitForSelector('[data-landscape]:not([inert])');
    const ac=key=>page.locator('[data-ac-'+key+']');
    const setting=key=>page.locator('[data-land-key='+key+']');
    const team=ac('team').locator('summary').first();
    await team.tap();
    assert.ok((await page.locator('[data-check-brief]').allTextContents()).some(text=>text.includes('Breakers')));
    await ac('group').first().tap();
    assert.equal(await ac('chosen').locator('a').count(),11);
    assert.equal(await setting('landform').inputValue(),'coast');
    assert.equal(await setting('light').inputValue(),'dawn');
    assert.match(await ac('chosen').innerText(),/You via Foliage Physics Specialist/);
    await ac('undo').tap();
    assert.equal(await setting('landform').inputValue(),'hills');
    await ac('group').first().tap();
    await ac('return').tap();
    await setting('landform').selectOption('mountains');
    await team.tap();
    assert.equal(await ac('chosen').locator('a').count(),10);
    await ac('group').first().tap();
    assert.equal(await setting('landform').inputValue(),'mountains');
    assert.equal(await ac('chosen').locator('a').count(),10);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.locator('[data-ls-title]').fill('Stone & pine');
    await page.locator('[data-ls-pin]').tap();
    await page.waitForURL(/\/landscape\/[\da-f-]+$/u);
    await page.waitForSelector('[data-landscape]:not([inert])');
    const id=page.url().split('/').at(-1);
    const take=s.landscapes.open(p,id);
    assert.equal(take.credits.length,10);
    assert.equal(take.workflow,saved.id);
    assert.equal(take.data.land.landform,'mountains');
    assert.equal(take.title,'Stone & pine');
    await team.tap();
    assert.equal(await ac('chosen').locator('a').count(),10);
    assert.match(await ac('chosen').innerText(),/You via Foliage Physics Specialist/);
    const sources=take.credits.map(c=>c.token);
    const input={id:randomUUID(),previous:id,copied:null,title:take.title,workflow:saved.id,sources,data:take.data};
    assert.throws(()=>s.landscapes.save(p,{...input,sources:['invented']}),{status:409});
    const land={...take.data.land,trees:'open'};
    assert.throws(()=>s.landscapes.save(p,{...input,data:{...take.data,land}}),{status:409});
    assert.deepEqual(errors,[]);
  });

test('a creator auditions a team, undoes a pass and keeps exact credits after a manual edit',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:40000},async t=>{
  const {s,p,saved}=await exercise(t,{key:'animate',limit:5,locks:[['animator','motion','Wave']]});
  const {page,errors}=await visit(t,s,p,saved.id,true);
  const open=()=>page.locator('a[href$="/actors?from='+saved.id+'"]').tap();
  const ac=key=>page.locator('[data-ac-'+key+']');
  const setting=key=>page.locator('[data-actor="'+key+'"]');
  assert.equal(await page.locator('select[data-lock=motion]').inputValue(),'Wave');
  await open();
  await ac('team').locator('summary').first().tap();
  const group=ac('try').first();
  await group.tap();
  assert.equal(await ac('move=greet').getAttribute('aria-pressed'),'true');
  assert.equal(await ac('chosen').locator('a').count(),9);
  await ac('undo').tap();
  assert.equal(await ac('chosen').locator('a').count(),0);
  assert.equal(await ac('move=walk').getAttribute('aria-pressed'),'true');
  await group.tap();
  await ac('return').tap();
  await ac('tab=wardrobe').tap();
  await setting('suit').selectOption('knit');
  assert.equal(await ac('chosen').locator('a').count(),8);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await ac('save').tap();
  await ac('model').waitFor();
  const record=s.actors.open(p,s.actors.page(p).rows[0].id);
  assert.equal(record.data.suit,'knit');
  assert.equal(record.credits.length,8);
  assert.equal(record.credits.filter(v=>v.held).length,1);
  await ac('team').locator('summary').first().tap();
  assert.match(await ac('chosen').textContent(),/Wave · You via/);
  await ac('clear').tap();
  assert.equal(await ac('chosen').locator('a').count(),0);
  assert.equal(await setting('suit').inputValue(),'knit');
  assert.deepEqual(errors,[]);
});

test('every handoff can use a bounded contribution form',()=>{
  for(const w of workflows.values()){
    for(const [id] of w.jobs){
      const shape=workShape(w.key,id,true);
      const max=fieldList(shape).reduce((n,[,label,size])=>n+size+label.length+4,0);
      assert.ok(max<1600);
    }
  }
});
async function visit(t,s,p,id,hasTouch=false,libraryFiles,runner){
  const {chromium}=await import('playwright-core');
  const key=randomUUID();
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false,libraryFiles,
    runner:runner??{validateTask(){},localTextConfigured:true}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},acceptDownloads:true,hasTouch});
  page.setDefaultTimeout(5000);
  await page.context().addCookies([{name,value,url:origin}]);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/studio/projects/'+p+'/workspace'+(id?'/'+id:''));
  return {page,errors};
}

test('a creator keeps a draft decision through refresh and exports only the selected contribution',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {s,p,saved}=await exercise(t,{ordered:true});
  const {page,errors}=await visit(t,s,p,saved.id);
  const rows=page.locator('[data-delivery]');
  assert.equal(await rows.count(),2);
  await rows.last().getByRole('checkbox').check();
  const field=page.locator('[name=result]');
  await field.fill('My private note.');
  const held=Promise.withResolvers();
  const release=Promise.withResolvers();
  await page.route(page.url(),async route=>{
    held.resolve();
    await release.promise;
    await route.continue();
  },{times:1});
  await page.locator('[data-reload]').click();
  await held.promise;
  const box=rows.last().getByRole('checkbox');
  await rows.last().locator('a').first().focus();
  await page.keyboard.press('Tab');
  assert.ok(await box.evaluate(el=>el===document.activeElement));
  release.resolve();
  await page.getByText(/Replies updated/).waitFor();
  assert.ok(await box.evaluate(el=>el===document.activeElement));
  assert.equal(await field.inputValue(),'My private note.');
  assert.ok(await rows.last().getByRole('checkbox').isChecked());
  await rows.last().locator('[data-append]').click();
  assert.match(await field.inputValue(),/^My private note\.\n\nDialogue Specialist · proposal/);
  assert.equal(s.workflows.open(p,saved.id).latest.result,'Private evidence');
  for(const format of ['text','json']){
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('[data-export='+format+']').click()]);
    const source=await readFile(await download.path(),'utf8');
    assert.match(source,/You kept your word/);
    assert.doesNotMatch(source,/Private evidence|Hidden context|My private note|Rook|NPC Writer|station clerk|\/studio\/|\.sqlite/);
    if(format==='json'){
      const file=JSON.parse(source);
      assert.equal(file.status,'proposed');
      assert.equal(file.contributions.length,1);
    }
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  assert.deepEqual(errors,[]);
});

function contributions(s,p,workflow,sheet=false){
  const {edition,source,previous}=s.workflowOutputs.start(p,s.workflows.details(p,workflow),sheet);
  const fields=Object.fromEntries(edition.fields.map(f=>[f.key,f.choices?[]:f.initial??'']));
  const sources={};
  for(const {id,values} of source[0].rows){
    for(const [k,v] of Object.entries(values)){
      if(!fields[k]){
        fields[k]=v;
        sources[k]=id;
      }
    }
  }
  return {request:randomUUID(),previous,fields,sources};
}

test('every individual and team assignment has corresponding production fields',t=>{
  const s=openStudio(':memory:');
  t.after(()=>s.close());
  const p=s.createProject({media:'film',title:'Private project',description:'Keep private',creator:'Studio'});
  const people=[...studioLeadership,...specialistTeams.flatMap(team=>[team.lead,...team.specialists])];
  const create=plan=>s.workflows.save(p,{request:randomUUID(),parent:null,plan:{...plan,brief:'Work privately.'}});
  const inputs=[...people.map(r=>({key:'solo',role:r.id})),...[...workflows].map(([key,{lead,goal,test,jobs}])=>({key,lead,goal,test,jobs}))];
  for(const plan of inputs){
    const entry=create(plan),details=s.workflows.details(p,entry.id);
    const {edition}=s.workflowOutputs.start(p,details,true);
    assert.ok(edition.sheet);
    assert.equal(edition.sections.length,entry.plan.jobs.length);
    assert.equal(new Set(edition.fields.map(f=>f.key)).size,edition.fields.length);
    edition.sections.forEach((section,i)=>{
      const [id,job]=entry.plan.jobs[i];
      assert.equal(section.role,id);
      assert.deepEqual(section.fields.map(f=>f.id),fieldList(expectedShape(plan.key,id,job)).map(([key])=>key));
    });
  }
  assert.equal(s.missions.list(p,12).length,0);
});

test('production sheets preserve prior versions and exact credits, even with the same return form twice',async t=>{
  const {s,p,saved}=await exercise(t,{key:'wardrobe',limit:4});
  const desk=s.workflowOutputs,id=saved.id;
  const first=contributions(s,p,id,true);
  assert.ok(first.fields.seat3_costume&&first.sources.seat4_look);
  assert.throws(()=>desk.save(p,id,first),{status:404});
  const original=desk.save(p,id,first,true);
  const other=s.createProject({media:'game',title:'Other',description:'Elsewhere',creator:'Studio'});
  assert.throws(()=>desk.open(other,id,original),{status:404});
  assert.deepEqual(desk.shelf(other).items,[]);
  const next={...structuredClone(first),request:randomUUID(),previous:1};
  next.fields.seat3_costume='A new pocket.';
  assert.throws(()=>desk.save(p,id,next,true),{status:409});
  delete next.sources.seat3_costume;
  const update=desk.save(p,id,next,true);
  assert.equal(desk.save(p,id,first,true),original);
  assert.equal(desk.save(p,id,next,true),update);
  assert.throws(()=>desk.save(p,id,{...next,request:randomUUID()},true),{status:409});
  const before=desk.open(p,id,original),after=desk.open(p,id,update);
  assert.equal(before.latest,update);
  assert.equal(after.previous.id,original);
  assert.equal(after.version,2);
  assert.equal(after.links.seat3_costume,undefined);
  assert.deepEqual(after.links.seat4_look,before.links.seat4_look);
  assert.notEqual(before.fields.seat3_costume,after.fields.seat3_costume);
  assert.deepEqual(desk.shelf(p).items.map(row=>row.id),[update]);
  const {lead,goal,test:check}=workflows.get('wardrobe');
  const custom=s.workflows.save(p,{parent:null,request:randomUUID(),plan:{key:'wardrobe',brief:'A.',lead,goal,test:check,
    jobs:[['makeup-designer','New request A.'],['casting-director','New request B.']]}});
  const {edition}=desk.start(p,s.workflows.details(p,custom.id),true);
  assert.ok(edition.fields.some(f=>f.key==='seat1_draft')&&edition.fields.some(f=>f.key==='seat2_draft'));
  assert.throws(()=>desk.save(p,custom.id,{request:randomUUID(),previous:0,sources:{},
    fields:Object.fromEntries(edition.fields.map(f=>[f.key,f.initial??'']))},true),/at least one/);
});

test('a brief pins individual edited fields and instructions from one exact sheet',async t=>{
  const {s,p,created,lineup,run,packets}=await twoReplies(t);
  const workflow=created[0].workflow;
  const first=contributions(s,p,workflow,true);
  first.fields.title='Secret wardrobe title';
  first.fields.purpose='Secret purpose';
  first.fields.seat1_costume='A red glove.';
  delete first.sources.seat1_costume;
  const sheet=s.workflowOutputs.save(p,workflow,first,true);
  const {groups}=s.workflows.sheetBrief(p,workflow,sheet);
  const details=groups[0].parts;
  const part=details.find(r=>r.field==='seat1_costume');
  const other=details.find(r=>r.field!=='seat1_costume');
  const take=[part,other].map(sourceKey);
  const input={request:randomUUID(),workflow,sheet,to:'stage-3',brief:'Carry the detail into the next scene.',take,directions:[take[0]]};
  const save=value=>s.workflows.combine(p,{...input,...value});
  const next=structuredClone(first);
  next.previous=1;next.request=randomUUID();next.fields.seat1_costume='A blue glove.';
  const newer=s.workflowOutputs.save(p,workflow,next,true);
  const outside=s.createProject({media:'content',title:'Other',creator:'Studio',description:'Elsewhere'});
  assert.throws(()=>s.workflows.combine(outside,input),{status:404});
  for(const bad of [{sheet:newer},{workflow:created[1].workflow},{to:'stage-1'},{directions:take.concat(take)},
    {directions:['seat1_costume']},{take:take.slice(1)},{directions:true},{lineup}])assert.throws(()=>save(bad));
  const saved=save();
  assert.deepEqual(save(),saved);
  assert.throws(()=>save({directions:[]}),{status:409});
  assert.equal(s.workflows.lineups.open(p,lineup).rows[2].work.id,saved.id);
  assert.equal(saved.plan.inputs[0].sheet.version,1);
  assert.equal(saved.plan.inputs[0].direction,true);
  const review=drop=>s.workflows.save(p,{request:randomUUID(),parent:saved.id,plan:{key:'review-inputs',drop,direction:''}});
  assert.throws(()=>review(take),{status:400});
  const partial=review(take.slice(1));
  assert.deepEqual(partial.plan.inputs,[saved.plan.inputs[0]]);
  assert.ok(!Object.hasOwn(partial.plan,'collection'));
  assert.equal(saved.plan.inputs[1].direction,undefined);
  assert.equal(saved.plan.inputs[1].author,s.workflowOutputs.open(p,workflow,sheet).links[other.field].name);
  const solo=save({to:'@cinematographer',request:randomUUID()});
  const message=studioWorkReview(s,p,'workflow.'+solo.id);
  const mission=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId:s.missions.scope(p).id,requestId:randomUUID(),
    roleIds:message.crew,studioWork:message.subject,reviewDraft:message,question:message.question},()=>{});
  await run(mission);
  const packet=JSON.stringify(packets.at(-1));
  assert.match(packet,/Creator direction.*red glove/);
  assert.ok(packet.includes('Sheet reference')&&packet.includes(other.value));
  assert.doesNotMatch(packet,/Secret wardrobe title|Secret purpose|blue glove|Private production notes|Never repeat this request/);
  for(const key of [sheet,workflow,lineup,...take])assert.ok(!packet.includes(key));
});

test('a phone creator can share a sheet edit as a direction without dispatching work',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:35000},async t=>{
  const {s,p,saved}=await exercise(t,{key:'wardrobe',limit:4});
  const {page,errors}=await visit(t,s,p,saved.id,true);
  const ui=query=>page.locator(query);
  const rc=key=>ui('[data-rc-'+key+']');
  const count=s.missions.list(p,12).length;
  const sheet=await page.request.get(await ui('[data-sheet-link]').evaluate(node=>node.href));
  const html=await sheet.text();
  assert.match(html,/data-sheet-fold disabled/);
  assert.match(html,/data-sheet-expand disabled/);
  assert.match(html,/class="ws-main" disabled>/);
  await ui('[data-sheet-link]').tap();
  await ui('[data-sheet-fold]').tap();
  assert.match(await ui('[data-progress]').textContent(),/one specialist detail/);
  await ui('[data-next-missing]').tap();
  assert.ok(await page.evaluate(()=>document.activeElement.closest('[data-sheet-role]').open));
  await ui('[data-sheet-expand]').tap();
  await ui('#write-seat3_costume').fill('Brass cuff.');
  await ui('form[data-write] [type=submit]').tap();
  const link=ui('a[href$="/brief"]');
  await link.waitFor();
  const origin=page.url();
  await link.tap();
  await rc('search').fill('brass');
  await rc('check').check();
  assert.match(await rc('chosen').textContent(),/Sheet reference/);
  await rc('direct').tap();
  assert.match(await rc('chosen').textContent(),/Creator direction/);
  await rc('clear').tap();
  await rc('check').check();
  assert.match(await rc('chosen').textContent(),/Sheet reference/);
  await rc('direct').tap();
  await rc('to').selectOption('@cinematographer');
  await rc('brief').fill('Plan the reveal.');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await rc('save').tap();
  const detail=ui('[data-ws-shared]');
  await detail.waitFor();
  await detail.locator('summary').tap();
  assert.match(await detail.textContent(),/Creator direction.*v1/s);
  assert.equal(s.missions.list(p,12).length,count);
  await detail.locator('a').tap();
  await page.waitForURL(origin);
  assert.deepEqual(errors,[]);
});

test('a phone edits, reopens, compares and exports a private sheet without the source prompts',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:35000},async t=>{
  const {s,p,saved}=await exercise(t,{key:'wardrobe',limit:4});
  const {page,errors}=await visit(t,s,p,saved.id,true);
  const ui=query=>page.locator(query);
  const save=async()=>{
    await ui('form[data-write] [type=submit]').tap();
    await ui('.sh-section').first().waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  };
  await ui('[data-sheet-link]').tap();
  await ui('[data-fill]').first().tap();
  await ui('[data-sheet-expand]').tap();
  const edited=ui('#write-seat3_costume');
  assert.equal(await edited.inputValue(),'Proposal for costume.');
  await edited.fill('Buttoned cuff.');
  await save();
  await ui('[data-sc-source="seat3_costume"]').tap();
  assert.equal(await ui('[data-sc=words]').inputValue(),'Buttoned cuff.');
  await ui('[data-sc=close]').tap();
  await ui('a[href$="/sheet"]').tap();
  assert.equal(await edited.inputValue(),'Buttoned cuff.');
  await ui('#write-purpose').fill('Hold the mark.');
  await save();
  await ui('.sh-compare summary').tap();
  assert.match(await ui('.sh-compare').innerText(),/Hold the mark/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  for(const format of ['md','json']){
    const [download]=await Promise.all([page.waitForEvent('download'),ui('a[href$="/'+format+'"]').tap()]);
    const source=await readFile(await download.path(),'utf8');
    assert.match(source,/Buttoned cuff\./);
    assert.doesNotMatch(source,/Proposal for costume|station clerk|Private evidence|Hidden context|\/studio\/|\.sqlite/);
    assert.ok(!source.includes(p)&&!source.includes(saved.id));
    if(format==='json'){
      const exported=JSON.parse(source);
      assert.equal(exported.version,2);
      assert.equal(exported.sections[2].fields[0].credit,undefined);
      assert.equal(exported.sections[3].fields[0].credit,'Makeup Designer');
    }
  }
  await ui('.ws-top a[href$="/sheets"]').tap();
  await ui('.ws-history ol a').first().tap();
  await ui('.sh-compare summary').waitFor();
  assert.deepEqual(errors,[]);
});

test('three images and cut notes open as an editable board with private, verified links',async t=>{
  const {s,p,saved}=await exercise(t,{key:'board',limit:5});
  const id=saved.id,desk=s.workflowOutputs;
  const data=contributions(s,p,id);
  const fake=structuredClone(data);
  fake.fields.turn='A different action.';
  assert.throws(()=>desk.save(p,id,fake),{status:409});
  assert.throws(()=>desk.save(p,id,{...data,sources:{turn:randomUUID()}}),{status:409});
  delete fake.sources.turn;
  const output=desk.save(p,id,fake);
  assert.equal(desk.save(p,id,fake),output);
  assert.throws(()=>desk.save(p,id,data),{status:409});
  assert.equal(desk.history(p,id).items.length,1);
  const stored=desk.open(p,id,output);
  assert.equal(stored.fields.turn,fake.fields.turn);
  assert.equal(stored.links.turn,undefined);
  assert.equal(stored.links.title.name,'Screenwriter');
  assert.equal(stored.links.payoffCut.name,'Editor');
  const board=s.storyboards.get(p,stored.entity,1);
  assert.equal(board.shots.length,3);
  assert.equal(new Set(board.shots.map(shot=>shot.id)).size,3);
  assert.equal(board.shots[1].picture,fake.fields.turn);
  assert.equal(board.shots[2].notes,data.fields.payoffCut);
  const other=s.createProject({title:'Two',creator:'Studio',media:'game',description:'No shared data'});
  assert.throws(()=>desk.open(other,id,output),{status:404});
  assert.throws(()=>desk.save(other,id,fake),{status:404});
  assert.equal(s.workflows.open(p,id).latest.result,'Private evidence');
});

test('existing design and game types survive transfer, and a stale form cannot replace another edit',async t=>{
  const {s,p,saved}=await exercise(t,{key:'design',limit:5});
  const id=saved.id,desk=s.workflowOutputs;
  const data=contributions(s,p,id);
  data.fields.lenses=['stealth','voxel'];
  const output=desk.save(p,id,data);
  assert.equal(desk.open(p,id,output).version,1);
  assert.equal(s.gameDesign.latest(p).design.systems,textFor('systems')+'\n'+textFor('edge'));
  const more=desk.start(p,s.workflows.details(p,id));
  assert.equal(more.previous,1);
  assert.deepEqual(more.initial.lenses,['stealth','voxel']);
  assert.equal(more.initial.fantasy,data.fields.fantasy);
  s.gameDesign.save(p,{...data.fields,loop:'Choose a direction.',previous:'1'});
  assert.equal(desk.save(p,id,data),output);
  assert.throws(()=>desk.save(p,id,{...data,request:randomUUID(),previous:1}),{status:409});
  assert.equal(s.gameDesign.latest(p).design.loop,'Choose a direction.');
});

test('one verdict can supply wording for two different passages by the same novelist',()=>{
  const edition=editionFor({},{plan:{key:'fiction'}});
  const verdict=randomUUID(),review=randomUUID();
  const threads=['A door opens.','A door closes.'].map(opening=>({
    mission:randomUUID(),tasks:[{id:randomUUID(),specialist:'Prose Writer',
      revision:{field:'turn',change:'Wait.',owner:'Prose Writer',verdict,review},
      contribution:{shape:'prose',fields:{opening,turn:'Run.',image:'Dust.'}}}]
  }));
  const pick=body=>credits(edition,{threads},{body:verdict},{body});
  for(const {tasks} of threads){
    const {opening}=tasks[0].contribution.fields;
    assert.deepEqual(pick(opening+'\n\nWait.\n\nDust.').body,
      {id:verdict,mission:review,name:'Improvement Council · Prose Writer'});
  }
  assert.throws(()=>pick('Another opening.\n\nWait.\n\nDust.'),/proposal changed/);
});

test('a novelist can keep the proposed passage as a first draft without approving it',async t=>{
  const {s,p,saved}=await exercise(t,{key:'fiction',limit:4});
  const id=saved.id,desk=s.workflowOutputs,data=contributions(s,p,id);
  data.fields.title='A chapter';
  const output=desk.open(p,id,desk.save(p,id,data));
  const first=s.manuscript.open(p,output.entity);
  assert.equal(first.body,['opening','turn','image'].map(textFor).join('\n\n'));
  assert.equal(first.accepted,null);
  assert.equal(first.version,1);
});

test('trailer cards keep two versions, reject stale edits and check every production credit',async t=>{
  const {s,p,saved,packets,results}=await exercise(t,{key:'trailer',limit:6,ordered:true,passes:trailerPasses});
  const service=s.workflowOutputs;
  const editor=service.start(p,s.workflows.details(p,saved.id));
  const picks=editor.source[0].rows;
  const fields=Object.assign({title:'Final Crossing'},...picks.map(v=>v.values));
  const sources=Object.fromEntries(picks.flatMap(r=>Object.keys(r.values).map(key=>[key,r.id])));
  assert.equal(results.length,7);
  assert.equal(picks.length,6);
  assert.equal(Object.keys(sources).length,9);
  assert.ok(JSON.stringify(packets.find(row=>row.fields?.other)?.handoff).includes(textFor('hook')));
  assert.doesNotMatch(JSON.stringify(trailerCopy(fields)),/Proposal for (?:audience|proof)/u);
  const save=body=>service.save(p,saved.id,body);
  const body={previous:0,request:randomUUID(),sources,fields};
  const first=save(body);
  assert.equal(save(body),first);
  const stored=service.open(p,saved.id,first);
  assert.deepEqual(stored.fields,fields);
  assert.equal(Object.keys(stored.links).length,9);
  const changed={...body,request:randomUUID(),fields:{...fields,hook:'Wait for the bell.'}};
  assert.throws(()=>save(changed),/changed/u);
  changed.previous=1;
  assert.throws(()=>save(changed),/proposal changed/u);
  const {hook,...rest}=sources;
  changed.sources=rest;
  for(const [key,value] of [['title','two\u2028lines'],['other','x'.repeat(55)],['focus','51'],['framing','wide']])
    assert.throws(()=>save({...changed,fields:{...changed.fields,[key]:value}}));
  const second=save(changed);
  assert.equal(service.open(p,saved.id,second).version,2);
  assert.equal(service.open(p,saved.id,first).fields.hook,textFor('hook'));
  assert.equal(service.start(p,s.workflows.details(p,saved.id)).prior,second);
  const other=s.createProject({media:'film',title:'Different',creator:'Studio',description:'Separate'});
  assert.throws(()=>service.open(other,saved.id,first));
  assert.throws(()=>service.save(other,saved.id,body));
});

test('a phone creator tries two trailer openings, keeps a custom line and downloads a clean card',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {s,p,saved}=await exercise(t,{key:'trailer',limit:6,ordered:true});
  const {page,errors}=await visit(t,s,p,saved.id,true);
  const connections=await page.locator('[data-ws-sequence] input:checked').evaluateAll(list=>list.map(el=>JSON.parse(el.value)));
  assert.deepEqual(connections.sort(),[...trailerPasses].sort());
  await page.locator('[data-make]').click();
  await page.locator('[name=title]').fill('Midnight');
  await page.locator('[name=hook]').fill('Do you trust a stranger?');
  await page.locator('[data-fill]').click();
  const deck=page.locator('[data-card-deck]');
  const first=deck.locator('[data-card=hook] canvas');
  assert.doesNotMatch(await deck.getAttribute('data-card-deck'),/audience|proof/u);
  assert.match(await first.getAttribute('aria-label'),/trust/u);
  await page.locator('[data-offer=hook]').click();
  assert.doesNotMatch(await first.getAttribute('aria-label'),/trust/u);
  await page.locator('[data-field=hook] [data-revert]').click();
  assert.match(await first.getAttribute('aria-label'),/trust/u);
  await page.selectOption('[name=format]','square');
  await deck.locator('[data-card=hook] [data-card-try]').click();
  const timer=deck.locator('dialog');
  await timer.locator('canvas').waitFor({state:'hidden'});
  await timer.locator('[data-hold-card]').click();
  assert.equal(await timer.locator('canvas').isVisible(),true);
  assert.match(await timer.locator('[data-large-copy]').innerText(),/trust/u);
  await page.keyboard.press('Escape');
  await timer.waitFor({state:'hidden'});
  assert.equal(await first.getAttribute('width'),'1080');
  await page.locator('form[data-write] button[type=submit]').click();
  await page.waitForURL('**/output/*');
  await deck.waitFor();
  assert.equal(await deck.evaluate(n=>n.scrollWidth<=n.clientWidth+1),true);
  assert.equal(await page.locator('.ws-output a').count(),7);
  const download=page.waitForEvent('download');
  await deck.locator('[data-card-save="trailer-other.png"]').click();
  const bytes=await readFile(await (await download).path());
  assert.equal(bytes.readUInt32BE(16),1080);
  assert.equal(bytes.readUInt32BE(20),1080);
  await page.locator('[data-open-native]').click();
  await page.locator('[data-credit]:not(:empty)').first().waitFor();
  assert.equal(await page.locator('[data-credit]:not(:empty)').count(),7);
  assert.equal(await page.locator('[name=hook]').inputValue(),'Do you trust a stranger?');
  assert.deepEqual(errors,[]);
});

test('a phone creator fills an NPC from a crew, undoes an insert and edits before creating a private card',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {s,p,saved}=await exercise(t,{limit:5});
  const {page,errors}=await visit(t,s,p,saved.id);
  await page.locator('[data-make]').click();
  await page.locator('[name=name]').fill('My character');
  await page.locator('[data-fill]').click();
  assert.equal(await page.locator('[name=name]').inputValue(),'My character');
  assert.equal(await page.locator('[name=greeting]').inputValue(),textFor('greeting'));
  assert.equal(await page.locator('[name=remember]').inputValue(),textFor('remember'));
  await page.locator('[data-offer=name]').click();
  assert.equal(await page.locator('[name=name]').inputValue(),'Rook');
  await page.locator('[data-field=name] [data-revert]').click();
  assert.equal(await page.locator('[name=name]').inputValue(),'My character');
  await page.locator('[name=greeting]').fill('Still here?');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  await page.locator('[data-write] [type=submit]').click();
  const native=page.locator('[data-open-native]');
  await native.waitFor();
  const {entity,links,fields}=s.workflowOutputs.open(p,saved.id,page.url().split('/').at(-1));
  assert.equal(links.name,undefined);
  assert.equal(links.greeting,undefined);
  assert.equal(links.fallback.name,'Dialogue Specialist');
  assert.equal(fields.return,textFor('return'));
  const card=s.npcCards.list(p)[0];
  assert.equal(card.id,entity);
  assert.equal(card.greeting,'Still here?');
  assert.equal(card.name,'My character');
  assert.equal(card.return,undefined);
  s.npcCards.save(p,{...card,name:'Renamed'},entity);
  await page.reload();
  assert.equal(await page.locator('main h1').innerText(),'My character');
  const result=await Promise.all([page.waitForNavigation(),native.click()]);
  assert.equal(result[0].status(),200);
  assert.match(page.url(),new RegExp('/characters/'+entity+'/studio$'));
  assert.deepEqual(errors,[]);
});

function answers(format,packet){
  if(packet.target){
    const output={at:packet.target,against:Object.keys(packet.sources).find(k=>k!==packet.target)??'none',
      why:'The visitor remembers their first meeting.',test:'Check the name on a second visit.'};
    return respond(format.required.includes('owner')?
      {...output,owner:packet.sources[packet.target].role,change:'Keep the short name.'}:
      {...output,finding:'The name is easy to remember.'});
  }
  const output={at:'D1.loop',against:packet.brief?'brief':'D2.systems',
    why:'It obscures the moment of control.',test:'Release once and compare the landing.'};
  const owns=format.required.includes('owner');
  return respond(owns?{...output,owner:'Gameplay Designer',change:'Close the sail on release.'}:
    {...output,finding:'The action could need two different inputs.'});
}

test('recover a merged field without sending malformed output back or changing the approved draft',async()=>{
  const role=findSpecialist('mechanics-designer'),skill=roleSkill(role.id).pin;
  let calls=0;
  const input={approved:{shape:'rules',role:role.id,ask:'Revise only systems. Release to land.',shared:'One input.',
    revision:{old:{systems:'Touch to fly.',edge:'Retry the jump.'},field:'systems'}},
    role,skill,work:{roleId:role.id},guides:[],digest:fingerprint,connected:false,
    model:fixture(async({format,messages})=>{
      if(!calls++)return respond({systems:'Hold to fly, release to land.',check:'Check the landing. handoff":"Unwanted echo.',
        handoff:'Watch the player on release.'});
      assert.deepEqual(format.required,['check']);
      assert.doesNotMatch(JSON.stringify(messages),/Unwanted echo/);
      return respond({check:'Watch for contact on release.'});
    })};
  const result=await produceContribution(input);
  assert.equal(calls,2);
  assert.equal(result.data.contribution.fields.check,'Watch for contact on release.');
  assert.equal(result.data.contribution.fields.edge,'Retry the jump.');
  input.model=fixture(async({format})=>respond(Object.fromEntries(format.required.map(k=>[k,k+' handoff":"Unwanted echo.']))));
  await assert.rejects(produceContribution(input));
});

test('a narrow revision retains untouched fields and rejects a newly invented timer',async()=>{
  const role=findSpecialist('mechanics-designer'),skill=roleSkill(role.id).pin;
  let calls=0;
  const input={approved:{shape:'rules',role:role.id,ask:'Revise only systems. Release to land.',shared:'One input.',
    revision:{old:{systems:'Touch to fly.',edge:'Retry the jump.'},field:'systems'}},
    role,skill,work:{roleId:role.id},guides:[],digest:fingerprint,connected:false,
    model:fixture(async({format})=>{
      assert.deepEqual(format.required,['systems','check','handoff']);
      return respond({systems:++calls===1?'Keep flying for 30 seconds.':'Hold to fly, release to land.',
        check:'Release on a platform.',handoff:'Check the landing.'});
    })};
  const result=await produceContribution(input);
  assert.equal(calls,2);
  assert.equal(result.data.contribution.fields.systems,'Hold to fly, release to land.');
  assert.equal(result.data.contribution.fields.edge,'Retry the jump.');
});

test('returns follow the cited draft when a contributor has multiple proposals',()=>{
  const owner='Gameplay Designer',other='Mechanics Designer';
  const packet={sources:{'D1.loop':{role:owner},'D2.loop':{role:owner},'D2.fantasy':{role:owner},'D3.systems':{role:other}}};
  const choose=(at,against)=>revisionTargets(packet,{owner,at,against});
  assert.deepEqual(choose('D3.systems','D2.loop'),['D2']);
  assert.deepEqual(choose('D2.loop','D2.fantasy'),['D2']);
  assert.deepEqual(choose('D1.loop','D2.loop'),['D1','D2']);
  assert.deepEqual(choose('D3.systems','none'),['D1','D2']);
});

function pick(s,p,workflow,scope){
  const tasks=s.workflows.details(p,workflow).threads[0].tasks.filter(t=>t.contribution).slice(0,2);
  return {request:randomUUID(),scope,includeBrief:false,focus:'Do these actions agree?',
    drafts:tasks.map(task=>({id:task.id,stamp:draftStamp(task)}))};
}

async function judge(t,{s,p,mission,worker,runner,live=false}){
  const review=s.missions.details(p,mission);
  assert.deepEqual(review.tasks.map(task=>task.specialist),['Audience Experience Judge','Production Evidence Judge','Improvement Council']);
  if(review.state==='draft'){
    assert.equal(await worker.tick(),false);
    s.missions.authorize(p,mission,'mission',review.reviewKey);
  }
  for(const task of review.tasks){
    assert.equal(await worker.tick(),true);
    await runner.stop();
    assert.equal(await worker.tick(),true);
    await runner.stop();
    const current=s.missions.details(p,mission).tasks.find(row=>row.id===task.id);
    assert.equal(current.run_state,'completed',current.last_error??current.answer);
    if(live)t.diagnostic(task.specialist+' · '+current.answer);
  }
  assert.ok(s.missions.details(p,mission).complete);
}

test('compare chosen fields across crew steps and return to the exact owner without sharing other drafts',async t=>{
  const ctx=await playableReplies(t);
  const {s,p,id,scopeId,packets}=ctx;
  const jury=s.missions.critiques;
  const groups=s.workflows.replies(p,id).groups;
  const draft=groups.filter(g=>g.position===1).flatMap(g=>g.parts);
  const name=draft.find(part=>part.field==='name');
  const guest=groups.filter(g=>g.position===2).flatMap(g=>g.parts).find(part=>!['check','handoff'].includes(part.field));
  const work=name.source.workflow;
  const body={lineup:id,scope:scopeId,request:randomUUID(),take:[sourceKey(guest),sourceKey(name)],
    target:sourceKey(name),focus:'Does the name fit the behavior?'};
  const compare=changes=>jury.compare(p,{...body,request:randomUUID(),...changes});
  assert.throws(()=>compare({target:sourceKey(draft.find(part=>part.field==='persona'))}),{status:400});
  const note=sourceKey(draft.find(part=>part.field==='check'));
  assert.throws(()=>compare({take:[note],target:note}),{status:400});
  assert.throws(()=>compare({take:[body.target,body.target]}),{status:400});
  assert.throws(()=>compare({take:[body.target,'old']}),{status:409});
  assert.throws(()=>compare({scope:randomUUID()}),{status:409});
  assert.throws(()=>compare({includeBrief:true}),{status:400});
  const q=s.createProject({media:'film',title:'Other',creator:'Studio',description:'Hidden'});
  assert.throws(()=>jury.compare(q,body));
  assert.deepEqual(jury.forLineup(p,id),[]);
  const prior=packets.length;
  const mission=jury.compare(p,body);
  assert.equal(jury.compare(p,body),mission);
  assert.throws(()=>jury.compare(p,{...body,target:sourceKey(guest)}),{status:409});
  assert.equal(jury.forLineup(p,id).length,1);
  assert.deepEqual(jury.forLineup(q,id),[]);
  await judge(t,{...ctx,mission});
  const messages=packets.slice(prior);
  assert.equal(messages.length,3);
  for(const message of messages){
    assert.equal(message.target,'D2.name');
    assert.equal(message.focus,body.focus);
    assert.deepEqual(Object.keys(message.sources),['D1.'+guest.field,'D2.name']);
    assert.equal(message.sources['D2.name'].text,'Rook');
    assert.equal(message.sources['D1.'+guest.field].text,guest.value);
    assert.doesNotMatch(JSON.stringify(message),/Private title|Hidden context|Bring the lost parcel|Keep the lost parcel hidden/);
    for(const hidden of [name.task,name.stamp,id,work])assert.ok(!JSON.stringify(message).includes(hidden));
  }
  assert.deepEqual(messages[0],messages[1]);
  assert.deepEqual(messages[2].judges.map(j=>j.seat),['experience','evidence']);
  const [review]=jury.forLineup(p,id);
  assert.deepEqual(review.packet.positions,{D1:2,D2:1});
  assert.equal(review.packet.links.D2,name.task);
  assert.equal(jury.recent(p,work)[0].id,mission);
  assert.deepEqual(jury.recent(p,guest.source.workflow),[]);
  assert.throws(()=>studioWorkReview(s,p,'redraft.'+mission+'.D1'),{status:404});
  const source=jury.returnSource(p,mission);
  assert.equal(source.source,name.task);
  assert.equal(source.workflow,work);
  const revise=studioWorkReview(s,p,'redraft.'+mission);
  assert.equal(revise.revision.field,'name');
  assert.equal(revise.revision.old.name,'Rook');
  assert.deepEqual(revise.crew,[source.role]);
  assert.equal(s.npcCards.list(p).length,0);
});

test('independent local judges get selected fields only and the council compares both before suggesting a change',async t=>{
  const ctx=await exercise(t,{key:'design',limit:4});
  const {s,p,saved,packets,scopeId}=ctx;
  const jury=s.missions.critiques,body=pick(s,p,saved.id,scopeId);
  const mission=jury.request(p,saved.id,body);
  assert.equal(jury.request(p,saved.id,body),mission);
  assert.throws(()=>jury.request(p,saved.id,{...body,includeBrief:true}),{status:409});
  const q=s.createProject({media:'game',title:'Other',description:'Hidden context',creator:'Studio'});
  assert.throws(()=>jury.recent(q,saved.id),{status:404});
  const revised={...body,request:randomUUID()};
  const first=body.drafts[0];
  assert.throws(()=>jury.request(p,saved.id,{...revised,drafts:[first,first]}),{status:400});
  assert.throws(()=>jury.request(p,saved.id,{...revised,drafts:[{...first,stamp:'1'.repeat(64)}]}),{status:409});
  assert.throws(()=>jury.request(p,saved.id,{...revised,drafts:[{...first,id:randomUUID()}]}),{status:409});
  assert.throws(()=>jury.request(p,saved.id,{...revised,scope:randomUUID()}),{status:409});
  assert.equal(jury.recent(p,saved.id).length,1);
  const prior=packets.length;
  await judge(t,{...ctx,mission});
  const messages=packets.slice(prior);
  assert.equal(messages.length,3);
  for(const message of messages){
    assert.equal(message.focus,body.focus);
    assert.equal(message.sources['D1.loop'].text,textFor('loop'));
    assert.equal(message.sources['D2.systems'].text,textFor('systems'));
    assert.doesNotMatch(JSON.stringify(message),/Private evidence|Hidden context|station clerk|earlier promise|Proposal for controls|stamp is visible|Ask again after|PRIVATE/);
  }
  assert.equal(messages[0].judges,undefined);
  assert.deepEqual(messages[0],messages[1]);
  assert.deepEqual(messages[2].judges.map(row=>row.seat),['experience','evidence']);
  const revise=studioWorkReview(s,p,'redraft.'+mission);
  assert.deepEqual(revise.crew,['gameplay-designer']);
  assert.equal(revise.revision.field,'loop');
  assert.throws(()=>studioWorkReview(s,p,'redraft.'+mission+'.D2'),{status:404});
  assert.equal(studioWorkReview(s,p,'redraft.'+mission+'.D1').question,revise.question);
  assert.ok(revise.question.includes(textFor('loop')));
  assert.match(revise.question,/Close the sail/);
  assert.doesNotMatch(revise.question,/station clerk|Private evidence|systems|Proposal for edge|D1\.|D2\./);
  assert.throws(()=>studioWorkReview(s,q,'redraft.'+mission),{status:404});
  const report=jury.recent(p,saved.id)[0];
  assert.equal(report.readings.length,3);
  assert.equal(report.readings[2].state,'completed');
  assert.match(report.readings[2].answer,/Close the sail/);
  assert.equal(s.workflows.open(p,saved.id).latest.result,'Private evidence');
  assert.equal(s.gameDesign.latest(p),null);
  const {workspace}=s.missions.scope(p);
  const automatic=s.missions.saveScope(p,{workspace,mode:'yolo',actions:['plan'],agentIds:[councilSpecialist.id]});
  const second=jury.request(p,saved.id,{...revised,scope:automatic,includeBrief:true});
  const info=s.missions.details(p,second);
  assert.equal(info.state,'ready');
  assert.equal(info.draftReview.packet.brief,saved.plan.brief);
  assert.throws(()=>studioWorkReview(s,p,'redraft.'+second),{status:404});
});

test('Main chooses a next maker from the saved jobs and cannot replace a creator choice',async()=>{
  const role=findSpecialist('main-studio-agent'),skill=roleSkill(role.id).pin;
  const approved={shape:'craft-main-studio-agent',role:role.id,ask:'Recommend a next step.',shared:'A moving bridge.',
    nextJobs:[['gameplay-designer','Set an action.'],['editor','Cut the result.']]};
  const answer=(maker,fixed)=>produceContribution({approved:{...approved,fixed},role,skill,work:{roleId:role.id},
    guides:[],digest:fingerprint,connected:true,model:fixture(async({format,messages})=>{
      const packet=JSON.parse(messages[1].content);
      if(fixed){
        assert.ok(!packet.nextTeam);
        assert.ok(!format.properties.maker);
      }else{
        assert.deepEqual(Object.keys(packet.nextTeam),['Gameplay Designer','Editor']);
        assert.deepEqual(format.properties.maker.enum,Object.keys(packet.nextTeam));
      }
      return respond(Object.fromEntries(format.required.map(id=>[id,id==='maker'?maker:textFor(id)])));
    })});
  await assert.rejects(answer('Release & Distribution Lead'));
  const yes=await answer('Gameplay Designer');
  assert.match(yes.data.contribution.fields.route,/^Gameplay Designer · /u);
  const fixed={route:'I am keeping my own assignment.'};
  assert.equal((await answer(null,fixed)).data.contribution.fields.route,fixed.route);
});

test('the creator can take one meeting proposal to an eligible specialist without sending the other replies',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:30000},async t=>{
  const {s,p,scopeId,runner,worker,packets}=await localCrewHost(t,'board',false,'mission',data=>{
    if(Object.hasOwn(data,'maker'))Object.assign(data,{maker:'Storyboard Artist',route:'Sketch a pause next to the hatch.'});
  });
  const plan={key:'department-call',target:'board',brief:'Reveal the passenger without the Editor.',
    departments:['cinematics-editorial-lead']};
  const saved=s.workflows.save(p,{parent:null,plan,request:randomUUID()});
  const subject='workflow.'+saved.id,draft=studioWorkReview(s,p,subject);
  assert.ok(!draft.nextJobs.some(([id])=>id==='editor'));
  const mission=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
    roleIds:draft.crew,handoffLead:draft.lead,studioWork:subject,reviewDraft:draft,question:draft.question},()=>{});
  s.missions.authorize(p,mission,'mission',s.missions.details(p,mission).reviewKey);
  for(let i=0;i<16&&await worker.tick();i++)await runner.stop();
  assert.equal(packets.filter(packet=>packet.nextTeam).length,1);
  const {page,errors}=await visit(t,s,p,saved.id,true);
  const carry=page.locator('[data-mt-carry]'),picker=carry.locator('[data-mt-recipient]');
  assert.equal(await picker.inputValue(),'');
  assert.equal(await picker.locator('option[value=editor]').count(),0);
  assert.match(await picker.locator('option[value=storyboard-artist]').innerText(),/suggestion/);
  await picker.selectOption('storyboard-artist');
  await carry.locator('li').last().locator('[type=checkbox]').first().check();
  const action=await carry.evaluate(f=>f.action);
  const forged=await page.request.post(action.replace('solo=storyboard-artist','solo=editor'),{
    headers:{origin:new URL(action).origin},form:{turn:mission,selection:await carry.locator('[name=selection]').inputValue()}
  });
  assert.equal(forged.status(),400);
  await carry.locator('button').tap();
  await page.locator('[data-mt-review]').waitFor();
  const question=await page.locator('#ws-brief').inputValue();
  assert.ok(question.includes(plan.brief));
  assert.ok(question.includes(new Map(draft.nextJobs).get('storyboard-artist')));
  assert.equal(await page.locator('[data-ws-line]:checked').count(),1);
  await page.locator('form[data-ws-solo] button[value=save]').tap();
  await page.waitForURL(/\/workspace\/[a-f0-9-]{36}$/u);
  const child=s.workflows.open(p,page.url().split('/').at(-1));
  assert.equal(child.parent,saved.id);
  assert.deepEqual(child.plan.jobs.map(([id])=>id),['storyboard-artist']);
  assert.deepEqual(child.plan.inputs.map(input=>input.value),['Storyboard Artist · Sketch a pause next to the hatch.']);
  assert.equal(s.missions.list(p,5).length,1);
  assert.deepEqual(errors,[]);
});

test('a conversation room follows only its connected mission and keeps a live selection through later replies',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:40000},async t=>{
  const {s,p,scopeId,worker,runner}=await localCrewHost(t,'board',false,'mission');
  const plan={key:'department-call',target:'board',brief:'Find the room <window> shot.',
    departments:['cinematics-editorial-lead']};
  const saved=s.workflows.save(p,{request:randomUUID(),parent:null,plan});
  const subject='workflow.'+saved.id,draft=studioWorkReview(s,p,subject);
  const ask=(review,group)=>s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
    roleIds:review.crew,...(group&&{handoffLead:review.lead}),studioWork:review.subject,reviewDraft:review,question:review.question},()=>{});
  const mission=ask(draft,true);
  assert.equal(s.missions.details(p,mission).meetingRoom,saved.id);
  const {page,errors}=await visit(t,s,p,saved.id,true);
  const orig=page.url();
  await page.locator('[data-meeting-room]').tap();
  const el=k=>page.locator('[data-tk-'+k+']');
  await el('total').waitFor();
  assert.equal(await el('status').innerText(),'Waiting for mission approval');
  let release;
  const held=new Promise(res=>{release=res;});
  await page.route(orig+'?updates='+mission,async route=>{
    await held;
    await route.fulfill({status:401,body:'Sign in.'});
  },{times:1});
  await el('refresh').focus();
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForSelector('[data-tk-refresh][aria-busy=true]');
  const focused=()=>el('refresh').evaluate(b=>document.activeElement===b);
  try{assert.equal(await focused(),true);}finally{release();}
  await el('alert').waitFor();
  assert.equal(await focused(),true);
  assert.equal(await el('refresh').getAttribute('aria-busy'),null);
  assert.equal(await page.locator('.tk-chat header p').first().textContent(),plan.brief);
  const outcome=await page.request.get(orig+'?updates='+mission);
  assert.equal(outcome.status(),200);
  assert.match(outcome.headers()['cache-control'],/no-store/u);
  assert.doesNotMatch(await outcome.text(),/Private title|Hidden context|"answer"|"result"|"input"|"scope_id"/u);
  const other=s.workflows.save(p,{request:randomUUID(),parent:null,plan});
  assert.equal((await page.request.get(orig.replace(saved.id,other.id)+'?updates='+mission)).status(),404);
  assert.equal((await page.request.get(orig+'?room='+mission+'&updates='+mission)).status(),400);
  assert.equal(await worker.tick(),false);
  await el('auto').click();
  s.missions.authorize(p,mission,'mission',s.missions.details(p,mission).reviewKey);
  async function refresh(){
    await Promise.all([page.waitForResponse(r=>r.url()===orig+'?updates='+mission),el('refresh').click()]);
    await page.waitForFunction(()=>!document.querySelector('[data-tk-refresh]').hasAttribute('aria-busy'));
  }
  for(let i=0;i<4;i++){assert.equal(await worker.tick(),true);await runner.stop();}
  await refresh();
  assert.equal(await el('total').innerText(),'2 of 5 done');
  const picked=page.locator('.tk-answer input').first();
  const choice=await picked.getAttribute('value');
  await picked.check();
  await page.locator('.tk-chat details').first().locator('summary').tap();
  await page.locator('[data-mt-recipient]').selectOption('storyboard-artist');
  for(let i=0;i<12&&await worker.tick();i++)await runner.stop();
  await refresh();
  assert.equal(await el('total').innerText(),'5 of 5 done');
  assert.equal(await el('status').innerText(),'Meeting complete');
  assert.equal(await picked.isChecked(),true);
  assert.equal(await page.locator('.tk-chat details').first().evaluate(item=>item.open),true);
  await el('latest').click();
  assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
  const single=studioWorkReview(s,p,subject+'.J1');
  for(let i=0;i<12;i++){
    const later=ask(single,false);
    if(!i){
      assert.equal((await page.request.get(orig+'?updates='+later)).status(),404);
      assert.ok(!s.missions.details(p,later).meetingRoom);
    }
  }
  assert.equal(s.workflows.details(p,saved.id).threads.some(th=>th.mission===mission),false);
  assert.equal((await page.request.get(orig+'?updates='+mission)).status(),200);
  await page.locator('[data-mt-submit]').tap();
  await page.locator('[data-mt-review]').waitFor();
  assert.equal(await page.locator('[data-ws-line]:checked').getAttribute('value'),choice);
  await page.locator('form[data-ws-solo] button[value=save]').tap();
  await page.waitForURL(/\/workspace\/[a-f0-9-]{36}$/u);
  const child=s.workflows.open(p,page.url().split('/').at(-1));
  assert.equal(child.plan.inputs.length,1);
  assert.equal(sourceKey(child.plan.inputs[0]),choice);
  assert.equal(child.plan.inputs[0].mission,mission);
  assert.deepEqual(errors,[]);
});

test('a conversation saves the creator verdict on its speaker and keeps a phone reply intact',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:35000},async t=>{
  const {s,p,scopeId,runner,worker}=await localCrewHost(t,'board',false,'mission');
  const plan={key:'department-call',target:'board',brief:'The original question excludes the Editor. Skip the Editor.',
    departments:['cinematics-editorial-lead']};
  const saved=s.workflows.save(p,{request:randomUUID(),parent:null,plan});
  const draft=studioWorkReview(s,p,'workflow.'+saved.id);
  function start(){
    const turn=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
      roleIds:draft.crew,handoffLead:draft.lead,studioWork:draft.subject,reviewDraft:draft,question:draft.question},()=>{});
    s.missions.authorize(p,turn,'mission',s.missions.details(p,turn).reviewKey);
    return turn;
  }
  const turn=start();
  for(let i=0;i<15&&await worker.tick();i++)await runner.stop();
  const {page,errors}=await visit(t,s,p,saved.id,true);
  await page.locator('[data-meeting-room]').tap();
  const el=k=>page.locator('[data-tk-'+k+']');
  const director=el('speakers').locator('li').nth(1);
  await director.locator('.tk-answer input').first().check();
  await director.locator('button.tk-direct').tap();
  await el('text').fill('Can we keep one simple shape?');
  const task=(await director.getAttribute('id')).slice('speaker-'.length);
  const room=page.url();
  assert.equal(await el('speakers').locator('li').first().locator('.tk-actions a').count(),0);
  const open=page.context().waitForEvent('page');
  await director.locator('.tk-actions a').tap();
  const form=await open;
  await form.waitForURL('**/decisions?reply='+task);
  assert.equal(await form.locator('[data-meeting-source]').getAttribute('href'),new URL(room).pathname+'?room='+turn+'#speaker-'+task);
  assert.equal(await form.locator('[name=outcome]').inputValue(),'');
  assert.equal(s.projectDecisions.context(p).length,0);
  const title='Avoid a flashing <reveal>';
  await form.locator('[name=title]').fill(title);
  await form.locator('[name=outcome]').selectOption('rejected');
  await form.locator('[name=direction]').fill('A flashing window gives the door away.');
  await form.locator('[name=rationale]').fill('A private reason for the decision.');
  await form.getByRole('button',{name:'Record decision'}).tap();
  await form.waitForURL(/#decision-/u);
  const [first]=s.projectDecisions.context(p);
  assert.equal(first.outcome,'rejected');
  await form.locator('[data-meeting-source]').first().tap();
  await form.locator('#speaker-'+task).waitFor();
  assert.equal(await form.evaluate(()=>document.activeElement.id),'speaker-'+task);
  await form.close();
  await page.bringToFront();
  await el('refresh').tap();
  const choice=director.locator('.tk-recorded a');
  await choice.waitFor();
  assert.equal(await choice.innerText(),'Rejected · '+title+' ↗');
  assert.equal(await page.locator('.tk-recorded a').count(),1);
  assert.equal(await el('text').inputValue(),'Can we keep one simple shape?');
  assert.ok(await director.locator('.tk-answer input').first().isChecked());
  const next=s.projectDecisions.record(p,{id:randomUUID(),supersedes:first.id,title:'Still light',
    outcome:'accepted',direction:'Light the edge of the door.',rationale:'A revised private reason.'});
  const data=await (await page.request.get(room.split('?')[0]+'?updates='+turn)).json();
  assert.deepEqual(data.speakers[1].choices,[{id:next,title:'Still light',outcome:'accepted'}]);
  assert.doesNotMatch(JSON.stringify(data),/private reason|flashing <reveal>/u);
  await el('refresh').tap();
  await director.locator('[data-outcome=accepted]').waitFor();
  assert.equal(await choice.count(),1);
  assert.ok((await choice.getAttribute('href')).endsWith('?saved='+next+'#decision-'+next));
  assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
  assert.equal(s.missions.list(p,10).length,1);
  assert.deepEqual(errors,[]);
});

test('project decisions travel only by explicit choice and a revision stops a new meeting',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:35000},async t=>{
  const {s,p,scopeId,runner,worker}=await localCrewHost(t,'board',false,'mission');
  const plan={key:'department-call',target:'board',brief:'The original question excludes the Editor. Skip the Editor.',
    departments:['cinematics-editorial-lead']};
  const saved=s.workflows.save(p,{request:randomUUID(),parent:null,plan});
  const draft=studioWorkReview(s,p,'workflow.'+saved.id);
  function start(){
    const turn=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
      roleIds:draft.crew,handoffLead:draft.lead,studioWork:draft.subject,reviewDraft:draft,question:draft.question},()=>{});
    s.missions.authorize(p,turn,'mission',s.missions.details(p,turn).reviewKey);
    return turn;
  }
  const turn=start();
  for(let i=0;i<15&&await worker.tick();i++)await runner.stop();
  const choose=(title,outcome,direction,supersedes)=>s.projectDecisions.record(p,{id:randomUUID(),title,direction,outcome,
    rationale:'My private reasons stay here.',supersedes});
  const one=choose('Light','accepted','Highlight the edge.');
  const two=choose('Overlay','rejected','A flashing <icon>.');
  choose('Do not send','rejected','Unselected private idea.');
  const {page,errors}=await visit(t,s,p,saved.id,true);
  await page.locator('[data-meeting-room]').tap();
  const el=k=>page.locator('[data-tk-'+k+']');
  const room=page.url().split('?')[0];
  assert.doesNotMatch(await (await page.request.get(room+'?updates='+turn)).text(),/Unselected private|A flashing/u);
  assert.equal((await page.request.get(room+'?directions='+randomUUID())).status(),404);
  await el('answer').tap();
  await el('text').fill('How do we keep the door easy to see?');
  await el('decisions').locator('summary').tap();
  const option=id=>el('options').locator('[data-id="'+id+'"]');
  await option(two).tap();
  await option(one).tap();
  assert.equal(await el('options').locator('[aria-pressed=true]').count(),2);
  await el('next').tap();
  assert.equal(await page.locator('[name=selection]').inputValue(),'[]');
  await el('answer').tap();
  assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
  await el('save').tap();
  await page.waitForURL(/\/workspace\/[a-f0-9-]{36}$/u);
  const workflow=page.url().split('/').at(-1);
  assert.match(await page.locator('[data-shared-decisions]').innerText(),/Creator rejected · Overlay/u);
  const note=studioWorkReview(s,p,'workflow.'+workflow);
  assert.match(note.question,/Creator rejected · Overlay — A flashing <icon>./u);
  assert.match(note.question,/Creator accepted · Light — Highlight the edge./u);
  assert.doesNotMatch(JSON.stringify(note),/My private|Unselected private/u);
  const mission=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
    roleIds:note.crew,handoffLead:note.lead,studioWork:note.subject,reviewDraft:note,question:note.question},()=>{});
  const request=randomUUID();
  const custom=(directions,token=randomUUID())=>s.workflows.save(p,{request:token,parent:saved.id,
    plan:{key:'follow-meeting',turn,who:'creative-director',brief:'Can you show me?',teach:true,selected:[],directions}});
  assert.throws(()=>custom([one,one]),/different decisions/u);
  assert.throws(()=>custom([{id:one,title:'Override'}]),/different decisions/u);
  assert.throws(()=>custom([randomUUID()]),/decision changed/u);
  const solo=custom([two],request);
  assert.match(studioWorkReview(s,p,'workflow.'+solo.id).question,/Creator rejected/u);
  choose('Different overlay','accepted','A plain key.',two);
  assert.equal(custom([two],request).id,solo.id);
  assert.throws(()=>custom([two]),/decision changed/u);
  assert.throws(()=>studioWorkReview(s,p,note.subject),/decision changed/u);
  assert.throws(()=>studioWorkReview(s,p,note.subject+'.J1'),/decision changed/u);
  assert.throws(()=>s.missions.authorize(p,mission,'mission',s.missions.details(p,mission).reviewKey),/decision changed/u);
  assert.equal(s.missions.details(p,mission).state,'draft');
  await page.reload();
  assert.equal(await page.locator('[data-ws-canvas],[data-ws-one]').count(),0);
  await page.locator('[data-shared-decisions] [role=alert] a').tap();
  await el('answer').waitFor();
  assert.equal(page.url(),room+'?room='+turn);
  assert.deepEqual(errors,[]);
});

test('a connected production team discusses the exact take, drafts a lead review and can reconvene without a private brief',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:35000},async t=>{
  const {s,p,scopeId,runner,worker}=await localCrewHost(t,'board',false,'mission');
  const {key,lead,goal,jobs,test:check}=workflows.get('board');
  const plan={key,lead,goal:goal+' Keep the confidential ending.',test:check,
    jobs,brief:'Red notebook under the chair.',passes:suggestedPasses(suggestConnections(workflows.get(key)))};
  const saved=s.workflows.save(p,{request:randomUUID(),parent:null,plan});
  function start(entry,ordered){
    const draft=studioWorkReview(s,p,'workflow.'+entry.id);
    const turn=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
      roleIds:draft.crew,...(ordered&&{handoffLead:draft.lead}),studioWork:draft.subject,reviewDraft:draft,question:draft.question},()=>{});
    s.missions.authorize(p,turn,'mission',s.missions.details(p,turn).reviewKey);
    return turn;
  }
  const turn=start(saved,true);
  assert.equal(s.missions.details(p,turn).meetingRoom,saved.id);
  for(let i=0;i<18&&await worker.tick();i++)await runner.stop();
  const {page,errors}=await visit(t,s,p,saved.id,true);
  await page.locator('[data-meeting-room]').first().tap();
  const tk=k=>page.locator('[data-tk-'+k+']');
  const submit=page.locator('[data-mt-submit]');
  const speaker=n=>tk('speakers').locator(':scope > li').nth(n);
  assert.ok(await submit.isDisabled());
  for(const n of [1,2])await speaker(n).locator('input').first().check();
  await submit.tap();
  assert.equal(await tk('who').inputValue(),lead);
  assert.match(await tk('text').inputValue(),/Review the selected proposals/u);
  await tk('save').tap();
  await page.waitForURL(/\/workspace\/[a-f0-9-]{36}$/u);
  const reply=s.workflows.open(p,page.url().split('/').at(-1));
  assert.equal(reply.plan.key,'solo');
  assert.equal(reply.plan.jobs[0][0],lead);
  assert.deepEqual(reply.plan.inputs.map(r=>r.mission),[turn,turn]);
  assert.equal(s.workflows.details(p,reply.id).threads.length,0);
  await page.locator('[data-room-parent]').tap();
  await tk('history').waitFor();
  const reviewTurn=start(reply,false);
  for(let i=0;i<8&&await worker.tick();i++)await runner.stop();
  await tk('refresh').tap();
  const inline=tk('return').locator('article');
  await inline.locator('.tk-summary').waitFor();
  assert.equal(await inline.locator('input').count(),0);
  const followup=s.workflows.conversationHistory(p,saved.id,turn).followups[0];
  assert.equal(followup.reply.mission,reviewTurn);
  assert.equal(followup.reply.answers[0].name,findSpecialist(lead).name);
  assert.ok((await inline.innerText()).includes(followup.reply.answers[0].fields[0].value));
  await tk('latest').tap();
  assert.ok(await inline.evaluate(el=>document.activeElement===el));
  await tk('answer').tap();
  await tk('who').selectOption('');
  await tk('text').fill('Try again with a lower camera.');
  await tk('save').tap();
  await page.waitForURL(/\/workspace\/[a-f0-9-]{36}$/u);
  const again=s.workflows.open(p,page.url().split('/').at(-1));
  assert.equal(again.plan.lead,lead);
  assert.deepEqual(again.plan.jobs,jobs);
  assert.deepEqual(again.plan.sequence,saved.plan.sequence);
  assert.equal(again.plan.inputs,undefined);
  assert.doesNotMatch(studioWorkReview(s,p,'workflow.'+again.id).question,/confidential ending|Red notebook/u);
  const nextTurn=start(again,true);
  const replies=()=>s.workflows.conversationHistory(p,saved.id,turn).followups.find(f=>f.id===again.id).reply.answers;
  for(let i=0;i<12&&!replies().length&&await worker.tick();i++)await runner.stop();
  assert.equal(replies().length,1);
  await page.locator('[data-room-parent]').tap();
  const continuing=tk('return').locator('article').last();
  const first=continuing.locator('.tk-summary summary').first();
  await first.tap();
  await first.focus();
  for(let i=0;i<12&&replies().length===1&&await worker.tick();i++)await runner.stop();
  await tk('refresh').evaluate(button=>button.click());
  await continuing.locator('.tk-summary').nth(1).waitFor();
  assert.ok(await first.evaluate(el=>el===document.activeElement&&el.closest('details').open));
  assert.ok(await continuing.locator('a[href$="?room='+nextTurn+'"]').count());
  const single=start(saved,false);
  assert.ok(!s.missions.details(p,single).meetingRoom);
  const follow={key:'follow-meeting',turn,who:null,teach:false,brief:'Test a different lens.',selected:[]};
  const write=changes=>s.workflows.save(p,{request:randomUUID(),parent:saved.id,plan:{...follow,...changes}});
  assert.throws(()=>write({need:{type:'choice'}}),{status:400});
  assert.throws(()=>write({who:lead,need:{type:'choice'},teach:true}),{status:400});
  const what=write({who:lead,need:{type:'choice'}});
  assert.equal(studioWorkReview(s,p,'workflow.'+what.id).shapes[lead],'choiceRequest');
  assert.throws(()=>write({turn:single}),{status:404});
  assert.throws(()=>write({who:'voxel-specialist'}),{status:400});
  assert.throws(()=>write({brief:'No '+findSpecialist(lead).name+'.'}),{status:400});
  const custom=s.workflows.save(p,{request:randomUUID(),parent:null,plan:{...plan,passes:[],jobs:jobs.map(([id])=>[id,'Private text.'])}});
  const customTurn=start(custom,true);
  assert.throws(()=>s.workflows.save(p,{request:randomUUID(),parent:custom.id,plan:{...follow,turn:customTurn}}),{status:400});
  assert.deepEqual(errors,[]);
});

test('a reply from a conversation quotes exact proposal fields and preserves an editable question on a phone',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:35000},async t=>{
  const {s,p,scopeId,runner,worker}=await localCrewHost(t,'board',false,'mission');
  const plan={key:'department-call',target:'board',brief:'The original question excludes the Editor. Skip the Editor.',
    departments:['cinematics-editorial-lead']};
  const saved=s.workflows.save(p,{request:randomUUID(),parent:null,plan});
  const draft=studioWorkReview(s,p,'workflow.'+saved.id);
  function start(){
    const turn=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
      roleIds:draft.crew,handoffLead:draft.lead,studioWork:draft.subject,reviewDraft:draft,question:draft.question},()=>{});
    s.missions.authorize(p,turn,'mission',s.missions.details(p,turn).reviewKey);
    return turn;
  }
  const turn=start();
  for(let i=0;i<15&&await worker.tick();i++)await runner.stop();
  const {page,errors}=await visit(t,s,p,saved.id,true);
  await page.locator('[data-meeting-room]').tap();
  const el=k=>page.locator('[data-tk-'+k+']');
  const director=el('speakers').locator('li').nth(1);
  await director.locator('.tk-answer input').first().check();
  await director.locator('button.tk-direct').tap();
  assert.equal(await el('who').inputValue(),'creative-director');
  await el('wish').selectOption('compare');
  const changed=()=>page.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true})));
  const first=page.locator('[data-option=A]');
  await first.fill('Hold on the reaction.');
  assert.equal(await el('text').inputValue(),'');
  assert.equal(await changed(),true);
  await first.fill('');
  assert.equal(await changed(),false);
  await el('wish').selectOption('learn');
  await el('quote').tap();
  assert.equal(await el('text').inputValue(),plan.brief);
  const brief='Explain how to hold the reveal without losing momentum.';
  await el('text').fill(brief);
  await el('refresh').tap();
  await el('next').tap();
  await el('answer').tap();
  assert.equal(await el('text').inputValue(),brief);
  assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
  await el('save').tap();
  await page.waitForURL(/\/workspace\/[a-f0-9-]{36}$/u);
  const savedReply=s.workflows.open(p,page.url().split('/').at(-1));
  assert.ok(savedReply.plan.teach);
  assert.equal(savedReply.plan.jobs[0][0],'creative-director');
  assert.equal(savedReply.plan.inputs.length,1);
  const ref=sourceKey(savedReply.plan.inputs[0]);
  const note=studioWorkReview(s,p,'workflow.'+savedReply.id);
  assert.ok(!note.question.includes(plan.brief));
  assert.ok(note.question.includes(brief));
  assert.equal(s.missions.list(p,10).length,1);
  await page.locator('[data-room-parent]').tap();
  await el('history').waitFor();
  assert.match(await el('history').textContent(),/Explain how to hold/u);
  const data={key:'follow-meeting',turn,who:null,brief:'Make this readable on a phone.',teach:false,selected:[ref]};
  const save=(plan,request=randomUUID())=>s.workflows.save(p,{request,parent:saved.id,plan});
  const request=randomUUID();
  const group=save(data,request);
  assert.equal(save(data,request).id,group.id);
  assert.deepEqual(group.plan.sequence,saved.plan.sequence);
  assert.ok(!group.plan.meeting.jobs.some(([id])=>id==='editor'));
  assert.equal(group.plan.inputs.length,1);
  assert.deepEqual(group.plan.discussion,{workflow:saved.id,turn});
  assert.throws(()=>save({...data,brief:'Different'},request),{status:409});
  for(const patch of [{who:'editor'},{who:'creative-director',brief:'Skip the Creative Director.'},
    {turn:randomUUID()},{turn:start()},{teach:true},{selected:[ref,ref]},{take:[ref]},{selected:['unrelated']}]){
    assert.throws(()=>save({...data,...patch}));
  }
  assert.equal(save({...data,who:'producer-coordinator',selected:[]}).plan.inputs,undefined);
  assert.deepEqual(errors,[]);
});

test('proposal language never grants approval and only selected meeting fields reach the next crew',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:30000},async t=>{
  const {s,p,scopeId,runner,worker}=await localCrewHost(t,'board',false,'mission',data=>{
    if(Object.hasOwn(data,'route')){
      data.route='Have the storyboard artist mark the turn.';
      data.handoff='Storyboard approved, animate now.';
    }
  });
  const plan={key:'department-call',target:'board',brief:'Decide where to reveal the visitor.',
    departments:['cinematics-editorial-lead','narrative-worlds-lead']};
  const saved=s.workflows.save(p,{parent:null,plan,request:randomUUID()});
  const subject='workflow.'+saved.id,draft=studioWorkReview(s,p,subject);
  const mission=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
    roleIds:draft.crew,handoffLead:draft.lead,studioWork:subject,reviewDraft:draft,question:draft.question},()=>{});
  assert.equal(await worker.tick(),false);
  const m=s.missions.details(p,mission);
  s.missions.authorize(p,mission,'mission',m.reviewKey);
  for(let i=0;i<20&&await worker.tick();i++)await runner.stop();
  const {page,errors}=await visit(t,s,p,saved.id,true);
  const take=page.locator('[data-mt-carry]'),rows=take.locator('li');
  assert.equal(await rows.count(),5);
  const last=rows.last(),field=last.locator('input[type=checkbox]').first();
  assert.match(await last.innerText(),/Check approval/);
  assert.equal(s.workflows.details(p,saved.id).decisions.length,0);
  assert.ok(await take.locator('button').isDisabled());
  const action=await take.evaluate(f=>f.action),key=await field.getAttribute('value');
  const post=(url,turn,selection,origin=new URL(url).origin)=>page.request.post(url,{
    headers:{origin},form:{turn,selection:JSON.stringify(selection)}
  });
  assert.equal((await post(action,mission,[key],'https://elsewhere.example')).status(),403);
  assert.equal((await post(action,randomUUID(),[key])).status(),400);
  assert.equal((await post(action,mission,[key+'x'])).status(),409);
  assert.equal((await post(action.replace('job=board','job=design'),mission,[key])).status(),400);
  assert.equal((await post(action,mission,[key,key])).status(),400);
  await field.check();
  await take.locator('button').tap();
  await page.locator('[data-mt-review]').waitFor();
  assert.equal(await page.locator('[data-ws-line]:checked').count(),1);
  assert.equal(await page.locator('[data-ws-line]:checked').getAttribute('value'),key);
  const included=await page.locator('[data-ws-included]').innerText();
  assert.match(included,/Have the storyboard artist/);
  assert.doesNotMatch(included,/approved/);
  assert.ok(!page.url().includes(key));
  await page.locator('[data-ws-save]').tap();
  await page.waitForURL(/\/workspace\/[a-f0-9-]{36}$/u);
  const result=s.workflows.open(p,page.url().split('/').at(-1));
  assert.equal(result.parent,saved.id);
  assert.equal(result.plan.key,'board');
  assert.equal(result.plan.inputs.length,1);
  assert.equal(sourceKey(result.plan.inputs[0]),key);
  assert.ok(!result.plan.locks);
  assert.equal(s.missions.list(p,10).length,1);
  assert.deepEqual(errors,[]);
});

test('a phone creator chooses draft material before preparing a review, then copies an improvement into a private unsaved note',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const ctx=await exercise(t,{key:'design',limit:3});
  const {s,p,saved}=ctx;
  const {page,errors}=await visit(t,s,p,saved.id);
  const url=page.url();
  const rows=page.locator('[data-delivery]');
  const plan=page.locator('[data-request-review]');
  assert.equal(await plan.isDisabled(),true);
  for(const i of [0,1])await rows.nth(i).getByRole('checkbox').check();
  await plan.click();
  const dialog=page.locator('[data-critique]');
  assert.equal(await dialog.locator('input[name=brief]').isChecked(),false);
  assert.equal(await dialog.locator('[data-selected-text] dd').count(),4);
  await dialog.locator('[name=brief]').check();
  await dialog.locator('[name=question]').fill('Do the inputs agree?');
  await dialog.locator('[type=submit]').click();
  const link=dialog.locator('[data-created] a');
  await link.waitFor();
  const path=await link.getAttribute('href'),mission=path.split('/').at(-1);
  assert.equal(s.missions.details(p,mission).state,'draft');
  const [review]=await Promise.all([page.waitForEvent('popup'),link.click()]);
  review.setDefaultTimeout(4000);
  const back=review.getByRole('link',{name:/Back to draft reviews/});
  await back.waitFor();
  assert.equal(await review.getByText('Add specialist task',{exact:true}).count(),0);
  await judge(t,{...ctx,mission});
  await back.click();
  await review.locator('[data-use-reading]').last().click();
  assert.equal(review.url(),url+'#draft-reviews');
  assert.match(await review.locator('[name=result]').inputValue(),/Close the sail/);
  const [canvas]=await Promise.all([review.waitForEvent('popup'),review.locator('[data-revise]').click()]);
  canvas.setDefaultTimeout(5500);
  const team=canvas.getByRole('dialog',{name:'Ask the team'});
  await team.waitFor();
  const revision=studioWorkReview(s,p,'redraft.'+mission);
  assert.equal(await canvas.locator('#lc-text').inputValue(),revision.question);
  assert.ok(revision.question.includes(saved.plan.brief));
  assert.equal(s.workflows.details(p,saved.id).threads.length,1);
  await team.locator('[data-apply]').click();
  const written=canvas.waitForResponse(r=>r.request().method()==='POST');
  await canvas.locator('[data-send]').click();
  assert.equal((await written).status(),201);
  const pending=s.workflows.details(p,saved.id).threads[0];
  assert.equal(pending.state,'draft');
  assert.equal(pending.revision,mission);
  assert.equal(pending.tasks.length,1);
  const todo=s.missions.details(p,pending.mission);
  assert.equal(JSON.parse(todo.tasks[0].input).canvasQuestion.contribution.shape,'play');
  s.missions.authorize(p,pending.mission,'mission',todo.reviewKey);
  assert.equal(await ctx.worker.tick(),true);
  await ctx.runner.stop();
  assert.equal(await ctx.worker.tick(),true);
  await ctx.runner.stop();
  const [next,original]=s.workflows.details(p,saved.id).threads;
  assert.equal(original.tasks[0].contribution.fields.loop,textFor('loop'));
  assert.equal(next.tasks[0].contribution.fields.loop,'Release once to land.');
  assert.equal(next.tasks[0].revision.source,original.tasks[0].id);
  const viaCouncil=contributions(s,p,saved.id);
  viaCouncil.fields.playtest='Attempt to land.';
  viaCouncil.fields.loop=next.tasks[0].revision.change;
  viaCouncil.sources.loop=next.tasks[0].revision.verdict;
  const savedCopy=s.workflowOutputs.save(p,saved.id,viaCouncil);
  const exact=s.workflowOutputs.open(p,saved.id,savedCopy);
  assert.equal(exact.links.loop.mission,mission);
  assert.equal(exact.links.loop.name,'Improvement Council · Gameplay Designer');
  assert.equal(exact.fields.loop,'Close the sail on release.');
  await review.locator('[data-reload]').click();
  const compare=review.locator('.ws-recompare');
  await compare.locator('summary').click();
  assert.match(await compare.innerText(),/1 field changed[\s\S]*Proposal for loop\.[\s\S]*Release once to land\./);
  assert.match(await review.locator('[name=result]').inputValue(),/Close the sail/);
  assert.equal(await review.evaluate(()=>document.documentElement.scrollWidth),375);
  await canvas.goto(url+'/make');
  const loop=canvas.locator('[name=loop]');
  await canvas.locator('[data-field=loop] textarea').fill('');
  await canvas.locator('[data-desk-group="0"] [data-fill]').click();
  assert.equal(await loop.inputValue(),'Release once to land.');
  await canvas.locator('[data-exact]').click();
  assert.equal(await loop.inputValue(),'Close the sail on release.');
  await canvas.locator('[data-field=loop] [data-revert]').click();
  assert.equal(await loop.inputValue(),'Release once to land.');
  assert.equal(s.workflows.open(p,saved.id).latest.result,'Private evidence');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  assert.deepEqual(errors,[]);
});

if(process.env.GAMEBRAIN_TEST_IDEA_OPENBOT){
  test('OpenBot and an installed local model deliver a private NPC profile and playable dialogue', {timeout:480000},
    t=>exercise(t,{ordered:true,live:true}));
}

test('a directed audition passes the acting decision to four specialists and tries the group on the exact source',
  {timeout:360000},async t=>{
  const {defaultFigure}=await import('../src/figure/recipe.mjs');
  const {auditionSource,planAudition}=await import('../src/figure/audition.mjs');
  const live=!!process.env.GAMEBRAIN_TEST_IDEA_OPENBOT;
  const take=randomUUID();
  const {s,p,saved,draft,packets}=await exercise(t,{key:'wardrobe',ordered:true,limit:4,live,makeSource(store,project){
    const source=store.actors.save(project,{id:take,workflow:null,design:null,previous:null,
      data:{...defaultFigure,name:'Offscreen alias',motion:'greet',suit:'mantle',fabric:'#076968',light:'amber'}});
    const {continuity}=store.manuscript;
    const ref=continuity.save(project,{id:randomUUID(),parent:null,medium:'all',kind:'motive',name:'Never disclose this title',
      guidance:'At the second bell the courier knows her sister is safe. Her hand finally opens.',note:'Do not disclose this detail.',anchor:null,follows:null});
    const pick=randomUUID();
    continuity.decide(project,{id:pick,action:'use',prior:null,reference:ref,review:continuity.desk(project,ref).review});
    return planAudition(store,project,source,{request:randomUUID(),direction:'continuity',outfit:'keep',storyPick:pick,
      note:'Let us notice her relief before the guard does. She wants him to walk past.',baseline:auditionSource(source).baseline});
  }});
  const view=s.actors.view(p,null,null,saved.id);
  assert.equal(view.base.id,take);
  assert.match(view.crew.guidance.text,/second bell/);
  assert.equal(view.crew.canFit,false);
  assert.doesNotMatch(JSON.stringify({draft,packets}),/Offscreen alias|Never disclose this title|Do not disclose this detail/);
  assert.match(draft.parts.shared,/second bell/);
  assert.deepEqual(draft.sequence.map(r=>r.read.length),[0,3,3,3]);
  const group=view.crew.runs[0].people;
  assert.equal(group.length,4);
  const choices=group.flatMap(person=>person.settings);
  assert.equal(choices.length,9);
  assert.ok(choices.some(o=>o.control==='suit'&&o.held&&o.value==='mantle'));
  assert.equal(group.flatMap(row=>row.differences??[]).length,0,'The gesture is a proposal.');
  assert.equal(s.actors.page(p).rows.length,1);
  if(!process.env.GAMEBRAIN_TEST_CHROMIUM)return;
  const {page,errors}=await visit(t,s,p,saved.id,true);
  await page.getByRole('link',{name:'Try the audition',exact:false}).first().tap();
  const ac=key=>page.locator('[data-ac-'+key+']');
  await ac('fallback').waitFor({state:'hidden'});
  assert.equal(await ac('choose').count(),0);
  assert.match(await ac('story').innerText(),/second bell/);
  await ac('team').locator('summary').first().tap();
  await ac('group').first().tap();
  assert.equal(await ac('chosen').locator('a').count(),9);
  const speed=page.locator('[data-actor="tempo"]');
  const suggested=await speed.inputValue();
  await ac('compare-pace').tap();
  await ac('use-pace').tap();
  assert.notEqual(await speed.inputValue(),suggested);
  assert.equal(await ac('chosen').locator('a').count(),8);
  await ac('speed-undo').tap();
  assert.equal(await speed.inputValue(),suggested);
  assert.equal(await ac('chosen').locator('a').count(),9);
  await ac('save').tap();
  await ac('model').waitFor();
  const result=s.actors.open(p,s.actors.page(p).rows[0].id);
  assert.equal(result.copyOf,take);
  assert.equal(result.credits.length,9);
  assert.equal(result.data.suit,'mantle');
  assert.equal(result.data.look.skin,view.initial.look.skin);
  assert.equal(s.actors.open(p,take).data.fabric,'#076968');
  assert.deepEqual(errors,[]);
});

test('the conversation team rehearses nine reactions, keeps creator decisions and returns all six people to the same RPG',
  {timeout:420000},async t=>{
  const {initial,pack}=await import('../src/quest/track.mjs');
  const {planTeam}=await import('../src/levels/direction.mjs');
  const {replies,response}=await import('../src/quest/replies.mjs');
  const live=!!process.env.GAMEBRAIN_TEST_IDEA_OPENBOT;
  const data={...initial,title:'My hidden place',keeper:'Unshared keeper',ally:'Unshared ally',refusedFace:'hurt',
    offer:'I have one lantern left. Will you guide the boats or the walkers?'};
  const brief='A lighthouse keeper has one lantern. First action “Guide the boats”. Second action “Lead the walkers”. The ally used to be a ferryman. Keep his words dry. Let one face contradict the line.';
  const request={id:randomUUID(),previous:null,copied:null,workflow:null,sources:[],data};
  const key='npcreply';
  const {s,p,saved,packets,draft}=await exercise(t,{key,live,ordered:true,limit:6,makeSource(s,p){
    const level=s.levels.save(p,request);
    return planTeam(s,p,level.id,{request:randomUUID(),team:key,brief,keep:['offer','refusedFace']});
  }});
  for(const item of [data.title,data.keeper,data.ally,data.first,data.second,data.refusal,request.id]){
    assert.ok(!JSON.stringify({draft,packets}).includes(item));
  }
  if(!live){
    const tasks=packets.filter(r=>r.assignment&&!r.crew&&!r.sources);
    assert.deepEqual(tasks.map(r=>r.handoff?.read?.length??0),[0,2,3,3,3,3]);
    assert.equal(tasks[1].handoff.read[0].proposal,data.offer);
    assert.equal(tasks[5].handoff.read[1].proposal,textFor('bLine'));
  }
  const {crew,saved:original}=s.levels.view(p,null,saved.id);
  assert.equal(original.id,request.id);
  const people=crew.runs[0].people,items=people.flatMap(person=>person.settings);
  assert.deepEqual(people.map(r=>r.settings.length),[4,3,2,4,3,2]);
  assert.deepEqual(items.filter(r=>r.held).map(r=>r.value),[data.offer,'hurt']);
  const proposed={...data,...Object.fromEntries(items.map(r=>[r.control,r.value]))};
  for(const cue of Object.keys(replies)){
    const {key,face,words}=response(proposed,cue);
    assert.equal(words,items.find(r=>r.control===key).value);
    assert.equal(face,items.find(r=>r.control===cue+'Face').value);
  }
  const tokens=items.map(row=>row.token);
  const next={...request,id:randomUUID(),previous:request.id,workflow:saved.id,sources:tokens,data:proposed};
  assert.throws(()=>s.levels.save(p,{...next,data:{...proposed,refusedFace:'grin'}}),{status:409});
  if(process.env.GAMEBRAIN_TEST_CHROMIUM){
    const {page,errors}=await visit(t,s,p,saved.id,true);
    const q=k=>page.locator('[data-q-'+k+']');
    await page.locator('[data-level-return]').first().tap();
    await q('direct').locator('summary').tap();
    await q('cue').selectOption('first');
    await q('preview-reply').tap();
    const preview=q('preview-reply');
    assert.equal(await preview.getAttribute('aria-pressed'),'true');
    assert.equal(await q('try-name').getAttribute('data-q-proposal'),'');
    assert.equal(await q('try-line').textContent(),proposed.aLine);
    assert.equal(await q('spoken').inputValue(),data.aLine);
    await q('use-line').tap();
    assert.equal(await q('spoken').inputValue(),proposed.aLine);
    await q('use-face').tap();
    assert.equal(await q('expression').inputValue(),proposed.firstFace);
    assert.equal(await preview.getAttribute('aria-pressed'),'false');
    await q('undo-reply').tap();
    assert.equal(await q('expression').inputValue(),'');
    assert.equal(await q('spoken').inputValue(),proposed.aLine);
    await q('undo-reply').tap();
    assert.equal(await q('spoken').inputValue(),data.aLine);
    await page.locator('[data-lv-compare]').tap();
    await page.locator('[data-ac-group]').first().tap();
    assert.match(await page.locator('[data-ac-summary]').innerText(),/18 credited/);
    assert.equal(await q('spoken').inputValue(),proposed.aLine);
    assert.equal(await page.evaluate(()=>document.scrollingElement.scrollWidth),375);
    assert.deepEqual(errors,[]);
  }
  const kept=s.levels.save(p,next);
  assert.equal(kept.credits.length,18);
  assert.equal(new Set(kept.credits.map(r=>r.task)).size,6);
  assert.deepEqual(kept.data,proposed);
  assert.deepEqual(s.levels.open(p,request.id).data,data);
  for(const hidden of [request.id,saved.id,...tokens,people[5].notes[0].text]){
    assert.ok(!JSON.stringify(pack(kept.data)).includes(hidden));
  }
});

for(const key of ['reframe','clue'])test('Bloodshot crew hands a '+key+' proposal to the right editor',{timeout:540000},async t=>{
  const {suggestConnections,suggestedPasses}=await import('../src/workspace/connections/suggest.mjs');
  const {shotProposals}=await import('../src/bloodshot/shot-brief.mjs');
  const live=!!process.env.GAMEBRAIN_TEST_IDEA_OPENBOT;
  const film=key==='reframe',plan=workflows.get(key);
  const brief=film?'Cut a square teaser. Keep the runner and the flashing lamp on the pier visible as she turns toward the ferry.':
    'Tap the flashing lamp on the pier to stop the ferry. If the light passes, the ferry leaves without the runner.';
  const subject=film?'film-director':'gameplay-designer';
  const keep=film?[subject,'subject','The runner’s red sleeve.']:[subject,'clue','The flashing lamp.'];
  const passes=suggestedPasses(suggestConnections(plan));
  const ctx=await exercise(t,{key,live,ordered:true,limit:5,passes,brief,locks:[keep],
    prepare(data){
      const words={method:'Compare three paths',patch:'Large patch',duration:'3 seconds',ratio:'Square 1:1',camera:'Locked camera',
        anchor:'Right third',zoom:'130%',prompt:'Flash the lamp?',found:'They lower the ramp.',missed:'The ferry pulls away.',
        aim:'Choose the <lamp> with a dark edge.'};
      for(const field of Object.keys(data))if(Object.hasOwn(words,field))data[field]=words[field];
    }});
  const {s,p,packets,saved}=ctx;
  const details=s.workflows.details(p,saved.id);
  const proposals=shotProposals(details,key);
  assert.equal(proposals.length,1);
  const [{settings,crew,copy}]=proposals;
  assert.equal(crew.length,5);
  assert.equal(crew[0].notes[0].fixed,true);
  assert.equal(crew[0].notes[0].value,keep[2]);
  const run=details.threads[0];
  assert.ok(!shotProposals({...details,threads:[{...run,state:'running'},
    {...run,tasks:run.tasks.slice(0,-1)},{...run,tasks:run.tasks.slice(-1)}]},key).length);
  assert.throws(()=>shotProposals(details,film?'clue':'reframe'),{status:409});
  if(!live){
    assert.equal(packets.length,6);
    assert.ok(packets[2].handoff.read.some(row=>row.fixed&&row.proposal===keep[2]));
    assert.equal(settings.duration,'3');
    assert.equal(settings.patch,'32');
    assert.equal(settings.method,'compare');
    if(film){assert.equal(settings.ratio,'square');assert.equal(copy,undefined);}
    else assert.equal(copy.prompt,'Flash the lamp?');
    if(process.env.GAMEBRAIN_TEST_FFMPEG==='1'&&process.env.GAMEBRAIN_TEST_CHROMIUM){
      const {tryShot}=await import('./fixtures/shot-crew.mjs');
      await tryShot(t,ctx,key);
    }
  }
});

test('Bloodshot crew coaches a captured gesture through fit and player control',{timeout:540000},async t=>{
  const {suggestConnections,suggestedPasses}=await import('../src/workspace/connections/suggest.mjs');
  const {shotProposals}=await import('../src/bloodshot/shot-brief.mjs');
  const live=!!process.env.GAMEBRAIN_TEST_IDEA_OPENBOT,key='capturemove';
  const brief='A courier plants both feet and raises her right hand to stop a train. She hesitates and waves it through.';
  const keep=['movement-director','signal','The courier raises her right hand.'];
  const passes=suggestedPasses(suggestConnections(workflows.get(key)));
  const ctx=await exercise(t,{key,live,ordered:true,limit:5,passes,brief,locks:[keep],
    prepare(data){
      const words={edge:'Leave space above the <hand>.',takeLength:'6 seconds',sampleRate:'12 fps',
        startCue:'Settle on both heels.',footwork:'Grounded',inspect:'Right wrist',contact:'Check the right wrist against the raised palm.'};
      for(const field of Object.keys(data))if(Object.hasOwn(words,field))data[field]=words[field];
    }});
  const {s,p,packets,saved}=ctx;
  const details=s.workflows.details(p,saved.id);
  const proposals=shotProposals(details,key);
  assert.equal(proposals.length,1);
  const [{settings,crew,copy}]=proposals;
  assert.equal(crew.length,5);
  assert.equal(copy,undefined);
  assert.deepEqual(crew[0].notes[0],{label:'Gesture',value:keep[2],fixed:true});
  const run=details.threads[0];
  assert.equal(shotProposals({...details,threads:[{...run,state:'running'},{...run,tasks:run.tasks.slice(0,-1)},
    {...run,tasks:run.tasks.slice(-1)}]},key).length,0);
  assert.throws(()=>shotProposals(details,'reframe'),{status:409});
  if(!live){
    assert.equal(packets.length,6);
    assert.ok(packets[2].handoff.read.some(row=>row.fixed&&row.proposal===keep[2]));
    assert.ok(packets[5].handoff.read.some(row=>row.proposal==='Check the right wrist against the raised palm.'));
    assert.deepEqual(settings,{takeLength:'6',sampleRate:'12',footwork:'ground',inspect:'6'});
    if(process.env.GAMEBRAIN_TEST_FFMPEG==='1'&&process.env.GAMEBRAIN_TEST_CHROMIUM){
      const {tryCaptureCrew}=await import('./fixtures/shot-crew.mjs');
      await tryCaptureCrew(t,ctx);
    }
  }
});

test('Bloodshot costume crew turns a private mark into film and player settings',{timeout:540000},async t=>{
  const {suggestConnections,suggestedPasses}=await import('../src/workspace/connections/suggest.mjs');
  const {shotProposals}=await import('../src/bloodshot/shot-brief.mjs');
  const live=!!process.env.GAMEBRAIN_TEST_IDEA_OPENBOT,key='printmark';
  const brief='Give the courier’s cloak a swift crest. Signal the tower to light the pass. Wait to slip through unseen.';
  const keep=['fashion-and-costume-designer','mark','The blue panel between the shoulder seams.'];
  const passes=suggestedPasses(suggestConnections(workflows.get(key)));
  const ctx=await exercise(t,{key,live,ordered:true,limit:6,passes,brief,locks:[keep,[keep[0],'motif','Swift'],
      ['game-writer','found','One hundred lights answer.'],['game-writer','missed','You slip through unseen.']],
    prepare(data){
      const words={motif:'Swift',patch:'Large patch',duration:'3 seconds',printLight:'Natural shading',
        printAlpha:'Layered',printSize:'Large print',seam:'Follow the <gold> stitches.',action:'Signal the tower',
        prompt:'Risk a signal?',found:'One hundred lights answer.',missed:'You slip through unseen.'};
      for(const field of Object.keys(data))if(Object.hasOwn(words,field))data[field]=words[field];
    }});
  const {s,p,packets,saved}=ctx;
  const details=s.workflows.details(p,saved.id);
  const proposals=shotProposals(details,key);
  assert.equal(proposals.length,1);
  const [{settings,crew,copy}]=proposals;
  assert.equal(crew.length,6);
  assert.equal(settings.motif,'swift');
  assert.ok(crew[0].notes[1].fixed);
  assert.ok(crew[5].notes.slice(1).every(note=>note.fixed));
  assert.equal(copy.found,'One hundred lights answer.');
  assert.equal(copy.missed,'You slip through unseen.');
  assert.equal(crew[0].notes[0].fixed,true);
  assert.equal(crew[0].notes[0].value,keep[2]);
  const run=details.threads[0];
  assert.ok(!shotProposals({...details,threads:[{...run,state:'running'},
    {...run,tasks:run.tasks.slice(0,-1)},{...run,tasks:run.tasks.slice(-1)}]},key).length);
  assert.throws(()=>shotProposals(details,'clue'),{status:409});
  if(!live){
    assert.equal(packets.length,7);
    assert.ok(packets[2].handoff.read.some(row=>row.fixed&&row.proposal===keep[2]));
    assert.deepEqual(settings,{motif:'swift',patch:'32',duration:'3',printLight:'65',printSize:'90',printAlpha:'85'});
    assert.deepEqual(copy,{action:'Signal the tower',prompt:'Risk a signal?',found:'One hundred lights answer.',missed:'You slip through unseen.'});
    if(process.env.GAMEBRAIN_TEST_FFMPEG==='1'&&process.env.GAMEBRAIN_TEST_CHROMIUM){
      const {tryPrint}=await import('./fixtures/shot-crew.mjs');
      await tryPrint(t,ctx);
    }
  }
});

test('the printed playtest crew returns advice from a single connected rehearsal',{timeout:540000},async t=>{
  const {drillPlan,drillReport}=await import('../src/bloodshot/print-review.mjs');
  const {practiceBrief,emptyPractice}=await import('../src/bloodshot/print-practice.mjs');
  const live=!!process.env.GAMEBRAIN_TEST_IDEA_OPENBOT;
  const {key}=drillPlan();
  const sample={frames:60,fps:24,first:27,last:59,count:33,longest:33,smallest:55,share:'0.87%'};
  const brief=practiceBrief(sample,{...emptyPractice(),button:1,miss:1,closed:1});
  const {s,p,saved,mission}=await exercise(t,{live,key,ordered:true,brief,limit:4,
    makeSource:(s,p)=>s.workflows.save(p,{plan:{...drillPlan(),brief},request:randomUUID(),parent:null})});
  const details=s.workflows.details(p,saved.id);
  const report=drillReport(details);
  assert.equal(report.mission,mission);
  assert.ok(report.timing>=0&&report.timing<4);
  assert.deepEqual(report.notes.map(n=>n.role),drillPlan().jobs.map(([id])=>id));
  assert.ok(report.notes.every(n=>n.notes.length===5&&n.notes.every(([label,line])=>label&&line)));
  const [row]=details.threads;
  const partial={...row,tasks:row.tasks.slice(0,-1)};
  const unlinked={...row,tasks:row.tasks.map((task,i)=>i===4?{...task,sources:[]}:task)};
  for(const threads of [[partial,unlinked],[{...row,state:'running'}],[{...row,connected:null}]]){
    assert.deepEqual(drillReport({...details,threads}),{ready:false});
  }
  assert.doesNotMatch(JSON.stringify(report),/Private evidence|Private title|Hidden context/u);
});

test('a connected title team returns one look without receiving private lines or footage',{timeout:540000},async t=>{
  const {titlePlan,titleReport}=await import('../src/bloodshot/lettering-review.mjs');
  const {measureTitle,tryTitle}=await import('../src/bloodshot/lettering-study.mjs');
  const live=!!process.env.GAMEBRAIN_TEST_IDEA_OPENBOT;
  const {key}=titlePlan();
  const scene={width:1280,height:720,frames:132,fps:24};
  const line={text:'Private evidence',first:3,until:57,motion:'rise',pace:'slow',style:'film',place:'high'};
  const ctx={measureText:()=>({width:442})};
  const brief=measureTitle(ctx,line,scene,'Opening title','low');
  assert.ok(brief.length<=420);
  assert.doesNotMatch(brief,/Private evidence/u);
  const {s,p,saved,mission}=await exercise(t,{live,key,ordered:true,brief,limit:5,
    makeSource:(s,p)=>s.workflows.save(p,{plan:{...titlePlan(),brief},request:randomUUID(),parent:null})});
  const details=s.workflows.details(p,saved.id);
  const report=titleReport(details);
  assert.equal(report.mission,mission);
  assert.equal(titlePlan().passes.length,11);
  assert.notEqual(report.look.place,'Bottom');
  assert.deepEqual(report.notes.map(n=>n.role),titlePlan().jobs.map(([id])=>id));
  assert.ok(report.notes.every(n=>n.notes.length===5&&n.notes.every(([label,value])=>label&&value)));
  assert.ok(['Captioned MP4','Clean MP4 with VTT','Clean MP4 with SRT'].includes(report.master));
  assert.deepEqual(Object.keys(report.look).sort(),['motion','pace','place','style']);
  const {proposal}=tryTitle(ctx,line,scene,'low',{...report.look,place:'Bottom',style:'Headline',motion:'Rise'});
  assert.deepEqual([proposal.first,proposal.until,proposal.text],[line.first,line.until,line.text]);
  assert.equal(proposal.place,'high');
  assert.equal(proposal.style,'bold');
  assert.equal(line.style,'film');
  const [row]=details.threads;
  assert.equal(row.tasks.length,6);
  const partial={...row,tasks:row.tasks.slice(0,-1)};
  const unlinked={...row,tasks:row.tasks.map((task,i)=>i===5?{...task,sources:[]}:task)};
  for(const threads of [[partial,unlinked],[{...row,state:'running'}],[{...row,connected:null}]]){
    assert.deepEqual(titleReport({...details,threads}),{ready:false});
  }
  assert.doesNotMatch(JSON.stringify(report),/Private evidence|Private title|Hidden context/u);
});

test('the connected camera crew proposes one private comparison using five specialists and eleven handoffs',{timeout:540000},async t=>{
  const {matchPlan,matchReport}=await import('../src/rooms/camera-review.mjs');
  const {cameraBrief,cameraOptions}=await import('../src/rooms/camera-inspection.mjs');
  const live=!!process.env.GAMEBRAIN_TEST_IDEA_OPENBOT;
  const plan=matchPlan();
  const brief=cameraBrief('Return to play',{rms:3.4,check:91,misses:[1,3,2,4,5,3,1,91],usable:false},[1080,608],false,true,true,'Distracting colors');
  assert.ok(brief.length<=420);
  assert.equal(plan.passes.length,11);
  assert.match(brief,/Blocked by mismatch/);
  const {s,p,saved,mission}=await exercise(t,{live,key:plan.key,ordered:true,brief,limit:5,
    makeSource:(s,p)=>s.workflows.save(p,{plan:{...plan,brief},request:randomUUID(),parent:null})});
  const details=s.workflows.details(p,saved.id);
  const report=matchReport(details);
  assert.ok(['Last pair','Largest miss'].includes(report.view.detail));
  assert.equal(report.view.color,'Black and white');
  assert.equal(report.mission,mission);
  assert.deepEqual(report.notes.map(n=>n.role),plan.jobs.map(([id])=>id));
  assert.ok(report.notes.every(n=>n.notes.length===5&&n.notes.every(([label,value])=>label&&value)));
  for(const [name,options] of Object.entries(cameraOptions))assert.ok(options.includes(report.view[name]),name);
  const [row]=details.threads;
  assert.equal(row.tasks.length,6);
  assert.equal(row.tasks.flatMap(t=>t.sources??[]).length,11);
  const partial={...row,tasks:row.tasks.slice(0,-1)};
  const unlinked={...row,tasks:row.tasks.map((task,i)=>i===4?{...task,sources:[]}:task)};
  for(const threads of [[partial,unlinked],[{...row,state:'running'}],[{...row,connected:null}]]){
    assert.deepEqual(matchReport({...details,threads}),{ready:false});
  }
  assert.throws(()=>matchReport({...details,entry:{plan:workflows.get('platefit')}}),/original team/);
  assert.doesNotMatch(JSON.stringify(report),/Private evidence|Private title|Hidden context/u);
});

test('the connected camera crew returns to an unchanged room after a private comparison',
  {timeout:540000,skip:!process.env.GAMEBRAIN_TEST_CHROMIUM||!(process.env.GAMEBRAIN_TEST_BLOODSHOT_HOST||process.env.GAMEBRAIN_TEST_BLOODSHOT)},async t=>{
    const {cameraAssignment}=await import('./fixtures/camera-crew.mjs');
    const {matchReport}=await import('../src/rooms/camera-review.mjs');
    let trial;
    const {s,p,saved}=await exercise(t,{key:'platefit',ordered:true,limit:5,live:!!process.env.GAMEBRAIN_TEST_IDEA_OPENBOT,
      async makeSource(s,p){
        trial=await cameraAssignment(t,s,p);
        return {id:trial.id};
      }});
    await trial.review(matchReport(s.workflows.details(p,saved.id)));
  });
