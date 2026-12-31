import assert from 'node:assert/strict';
import { gunzipSync, gzipSync } from 'node:zlib';
import { suggestConnections } from '../src/workspace/connections/suggest.mjs';
import { workflows } from '../src/workspace/workflows.mjs';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { situations } from '../src/crew-situations.mjs';
import { councilSkillIds, rolePractice, roleSkill } from '../src/role-skills.mjs';
import { crewPlanner } from '../src/crew-planner.mjs';
import {workflowCatalog} from '../src/workspace/suggest.mjs';
import {startingTeams} from '../src/workspace/starting-teams.mjs';
import {labels,stepLimit} from '../src/workspace/paths.mjs';
import {readOrder,orderFile,orderFileLimit} from '../src/workspace/order-file.mjs';
import { lineupFile, lineupLimit, readLineup } from '../src/crew-file.mjs';
import { guidedCrewLimit, handoffLeads } from '../src/creative-guide.mjs';
import { specialistTeams, studioLeadership } from '../src/specialist-roster.mjs';
import { lineups } from '../src/team-directory.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const people=[...studioLeadership,...specialistTeams.flatMap(group=>[group.lead,...group.specialists])];
const roster=new Set(people.map(person=>person.id));
const peopleByRole=new Map(people.map(r=>[r.id,r]));
const leaders=new Set(handoffLeads.map(person=>person.id));
const read=bytes=>readLineup(bytes,roster,leaders,guidedCrewLimit);

test('production orders carry the complete stock roster without project content',()=>{
  const catalog=workflowCatalog();
  const entries=new Map([...catalog.workflows.map(r=>[r.key,{roles:r.ids}]),
    ...catalog.people.map(r=>['@'+r.id,{roles:[r.id]}])]);
  const context={entries,labels,limit:stepLimit};
  const input=raw=>readOrder(Buffer.from(JSON.stringify(raw)),context);
  for(const {kind,steps} of startingTeams(catalog.workflows)){
    const file=orderFile({kind,steps,brief:'Private notes',title:'Private title',approved:true},context);
    assert.doesNotMatch(file,/Private|approved|requestId|scope|projectId/u);
    assert.deepEqual(input(JSON.parse(file)),{kind,steps});
  }
  for(const key of entries.keys()){
    const file=orderFile({kind:'game',steps:Array(stepLimit).fill(key)},context);
    assert.equal(readOrder(Buffer.from(file),context).steps.length,stepLimit);
  }
  const example={kind:'game',steps:['@npc-writer','companion','@npc-writer'],responses:['make','','choice']};
  const manual=JSON.parse(orderFile({...example,directions:['Personal scene','','']},context));
  assert.equal(manual.version,2);
  assert.deepEqual(input(manual),example);
  for(const extra of [{version:1},{responses:['','','']},{responses:['make','choice','']},{responses:['make']},
    {responses:['frame','','choice']},{responses:['constructor','','choice']},{responses:[['make'],'','']},
    {notes:'personal'},{responses:null}])assert.throws(()=>input({...manual,...extra}));
  const plan=JSON.parse(orderFile({kind:'game',steps:['companion']},context));
  for(const extra of [{id:'borrowed'},{kind:['game']},{type:'GameBrain crew'},{version:2},{steps:[]},
    {steps:[['@editor','animator']]},{steps:[['companion',...plan.steps[0].slice(1).reverse()]]},
    {steps:[['not-a-step']]},{steps:[['constructor']]},{steps:Array(stepLimit+1).fill(plan.steps[0])}]){
    assert.throws(()=>input({...plan,...extra}));
  }
  for(const bytes of [Buffer.alloc(orderFileLimit+1),Buffer.from([255]),Buffer.from('null')]){
    assert.throws(()=>readOrder(bytes,context));
  }
});

test('each example pairs two installed skills with different work', () => {
  const names=new Set(), pairs=new Set(), tasks=new Set();
  const available=new Set([...roster, ...Object.values(councilSkillIds)]);
  for(const [label,a,b,first,second] of situations){
    assert.ok(label.trim() && label===label.trim());
    names.add(label);
    assert.notEqual(a,b);
    assert.ok([a,b].every(id=>available.has(id) && roleSkill(id)?.when));
    pairs.add([a,b].sort().join('+'));
    for(const work of [first,second]){
      assert.ok(work.length>45 && work.length<170);
      tasks.add(work);
    }
  }
  assert.equal(names.size,36);
  assert.equal(pairs.size,situations.length);
  assert.equal(tasks.size,2*situations.length);
});

test('portable lineups only carry active roster names in order, with one separate lead',()=>{
  for (const [,lead,...members] of lineups) {
    const data=Buffer.from(lineupFile(lead,members));
    assert.ok(data.length<=lineupLimit);
    assert.deepEqual(read(data),{lead,members});
  }
  const lead='creative-director';
  const members=['score-composer','editor','npc-writer'];
  const valid=JSON.parse(lineupFile(lead,members));
  assert.deepEqual(read(Buffer.from(JSON.stringify(valid))),{lead,members});
  assert.deepEqual(Object.keys(valid),['type','version','lead','members']);
  for (const wrong of [
    {type:'Project'}, {version:'1'}, {version:2}, {lead:'editor'}, {lead:'unknown'},
    {members:[lead,...members]}, {members:['editor','editor']}, {members:['editor']},
    {members:['editor','unlisted']}, {members:['constructor','editor']},
    {members:['editor',{'name':'actor'}]}, {members:['editor','<button>']}, {members:'not an array'},
    {members:[...roster].filter(id=>id!==lead).slice(0,guidedCrewLimit+1)}, {question:'A private project'},
    {projectId:'a private value'}, {data:123}
  ]) assert.throws(()=>read(Buffer.from(JSON.stringify({...valid,...wrong}))));
  for(const buf of [Buffer.alloc(0),Buffer.concat([Buffer.from(JSON.stringify(valid)),Buffer.alloc(lineupLimit,32)]),
    Buffer.from([0xc3,0x28]),Buffer.from('null'),Buffer.from('[1]')]) assert.throws(()=>read(buf));
});

test('stock crews cover every working role with valid independent orders and original assignments',async()=>{
  const html=await crewPlanner();
  const payload=html.match(/data-jobs="([a-zA-Z0-9+/=]+)"/u)[1];
  const entries=JSON.parse(gunzipSync(Buffer.from(payload,'base64')));
  const people=new Set();
  assert.equal(entries.length,workflows.size);
  const roles=[...roster].sort();
  for(const [key,title,group,terms,manager,goal,check,assignments] of entries){
    const lead=roles[manager],tasks=assignments.map(([seat,job])=>[roles[seat],
      job===null?peopleByRole.get(roles[seat]).focus:job]);
    const source=workflows.get(key);
    assert.deepEqual([title,group,terms,lead,goal,check,tasks],
      [source.title,source.group,source.terms,source.lead,source.goal,source.test,source.jobs]);
    const members=tasks.map(([id])=>id);
    const expected=suggestConnections(source);
    for(const [at,[,,...links]] of assignments.entries()){
      assert.ok(links.every(([from])=>Number.isInteger(from)&&from>=0&&from<at));
      assert.deepEqual(links.map(([from,label])=>[members[from],label]),
        expected.find(row=>row.id===members[at])?.read.map(({from,label})=>[from,label])??[]);
    }
    assert.deepEqual(read(Buffer.from(lineupFile(lead,members))),{lead,members});
    for(const id of [lead,...members])people.add(id);
  }
  assert.deepEqual(people,roster);
});

test('the offline planner includes a fixed directory, two protected inline resources and no project client',async()=>{
  const [html,second]=await Promise.all([crewPlanner(),crewPlanner()]);
  assert.ok(html===second);
  // Keep the original directory's size limit. Allow 9 kB more for ten
  // script-free methods and the two new crew comparisons together.
  const extra=html.match(/<dt>Another situation<dd>[\s\S]*?(?=<dt>Handoff<dd>)/gu)??[];
  assert.equal(extra.length,10);
  const comparisons=situations.filter(([,a,b])=>
    (a==='gameplay-designer' && b==='npc-behavior-engineer') ||
    (a==='cinematics-editorial-lead' && b==='continuity-editor'));
  assert.equal(comparisons.length,2);
  const expansion=Buffer.byteLength(extra.join('')+comparisons.flat().join(''));
  assert.ok(expansion<9000);
  // The first release held 170 people plus the three council practices.
  // Budget the additional 14 complete methods separately, just as we
  // account for the related checks above. Keep the original directory
  // and its script-free exercises under the previous 440 kB allowance.
  const newPeople=['production-coordinator','prose-writer','narrative-systems-designer',
    'game-economy-designer','animation-layout-artist','character-modeler','cel-animator',
    'cinematographer','compositor','colorist','xr-interaction-designer','world-streaming-engineer',
    'live-operations-engineer','localization-specialist'];
  const bytes=s=>Buffer.byteLength(s);
  // Retain the same catalog ceilings. Count just the new script-free
  // workshop cards, search terms, filter and preset in a separate allowance.
  const exercises=/<details class="review"><summary>Bloodshot · [^<]+<\/summary><p>[^<]+<\/p><p>[^<]+<\/details>/gu;
  assert.equal(html.match(exercises).length,56);
  const priorHtml=html.replace(exercises,'').replace(/ data-terms="Bloodshot [^"]+"/gu,'')
    .replace(/( data-terms="[^"]+) Bloodshot [^"]+"/gu,'$1"')
    .replace('<a href="#team-directory" data-filter="Bloodshot">Bloodshot</a>','')
    .replace(/<option [^>]*>Bloodshot frame review/u,'');
  assert.ok(bytes(html)-bytes(priorHtml)<22500);
  const profiles=people=>people.map(id=>priorHtml.match(new RegExp('<li data-person="'+id+'".*?</div>(?=<li data-person=|</ul>)','u'))[0]);
  const additional=bytes(profiles(newPeople).join(''));
  const artCrew=workflows.get('designsheet').jobs.map(([id])=>id);
  const artLessons=bytes(profiles(artCrew).join(''));
  assert.equal(artCrew.length,5);
  assert.ok(artLessons<10000);
  const postCrew=workflows.get('soundpost').jobs.slice(0,-1).map(([id])=>id);
  const postLessons=bytes(profiles(postCrew).join(''));
  assert.equal(postCrew.length,5);
  assert.ok(postLessons<10500);
  const performers=workflows.get('acting').jobs.map(([id])=>id).concat('creature-animator');
  const methods=bytes(profiles(performers).join(''));
  assert.equal(performers.length,6);
  assert.ok(methods<13000);
  const artists=workflows.get('finishcel').jobs.map(([id])=>id).concat('background-painter');
  const drawingLessons=bytes(profiles(artists).join(''));
  assert.equal(artists.length,6);
  assert.ok(drawingLessons<14500);
  const genres=['squad','tactics','puzzle','survival','runmap','racing'];
  const lessons=bytes(profiles(genres.map(key=>workflows.get(key).jobs[0][0])).join(''));
  assert.ok(lessons>0&&lessons<15500);
  const styles=['toonacting','animecut','featurepose','platefit','futurekit','claytake','vstage','spritegrid','lowmesh','paperjoint','titlemove'];
  const styleLessons=bytes(profiles(styles.map(key=>workflows.get(key).jobs[0][0])).join(''));
  assert.ok(styleLessons>0&&styleLessons<28900);
  const index=bytes(html.match(/<details id="team-jobs"[^>]*>[\s\S]*?<\/details>/u)[0]);
  const resources=bytes(html.match(/<style>([\s\S]*?)<\/style>/u)[1]+html.match(/<script>([\s\S]*?)<\/script>/u)[1]);
  assert.ok(additional<26000);
  // Keep the first 107 workflows under their existing limits. Count the
  // incremental compressed cost of the new art crew and its handoffs too.
  const payload=html.match(/data-jobs="([a-zA-Z0-9+/=]+)"/u)[1];
  const plain=JSON.parse(gunzipSync(Buffer.from(payload,'base64')));
  const compressed=list=>gzipSync(JSON.stringify(list),{level:9,memLevel:6}).toString('base64').length;
  // Bound the six new script-free lessons and two job descriptions
  // separately. Retain the previous budgets for the earlier catalog.
  const beforePrint=plain.filter(row=>row[0]!=='printmark');
  const print=bytes(payload)-compressed(beforePrint);
  assert.ok(print>0&&print<750);
  const beforeCapture=beforePrint.filter(row=>row[0]!=='capturemove');
  const capture=compressed(beforePrint)-compressed(beforeCapture);
  assert.ok(capture>0&&capture<680);
  const beforeTracking=beforeCapture.filter(row=>!['reframe','clue'].includes(row[0]));
  const tracking=compressed(beforeCapture)-compressed(beforeTracking);
  assert.ok(tracking>0&&tracking<1180);
  const beforeReplies=beforeTracking.filter(row=>row[0]!=='npcreply');
  const replies=compressed(beforeTracking)-compressed(beforeReplies);
  assert.ok(replies>0&&replies<820);
  const beforeFace=beforeReplies.filter(row=>row[0]!=='facekey');
  const expression=compressed(beforeReplies)-compressed(beforeFace);
  assert.ok(expression>0&&expression<600);
  const beforeStyles=beforeFace.filter(row=>!styles.includes(row[0]));
  const styleJobs=compressed(beforeFace)-compressed(beforeStyles);
  assert.ok(styleJobs>0&&styleJobs<7200);
  const beforeGenres=beforeStyles.filter(row=>!genres.includes(row[0]));
  const genreJobs=compressed(beforeStyles)-compressed(beforeGenres);
  assert.ok(genreJobs>0&&genreJobs<3900);
  const earlier=beforeGenres.filter(row=>row[0]!=='framecamera');
  const cameraJob=compressed(beforeGenres)-compressed(earlier);
  assert.ok(cameraJob>0&&cameraJob<560);
  const priorDrawings=earlier.filter(row=>!['finishcel','multiplane'].includes(row[0]));
  const drawingJobs=compressed(earlier)-compressed(priorDrawings);
  assert.ok(drawingJobs>0&&drawingJobs<1300);
  const priorPoses=priorDrawings.filter(row=>row[0]!=='posecrew');
  const poses=compressed(priorDrawings)-compressed(priorPoses);
  assert.ok(poses>0&&poses<550);
  const previousJobs=priorPoses.filter(row=>!['acting','creaturemotion'].includes(row[0]));
  const rehearsal=compressed(priorPoses)-compressed(previousJobs);
  assert.ok(rehearsal>0&&rehearsal<1200);
  const beforePost=previousJobs.filter(row=>row[0]!=='soundpost');
  const postJobs=compressed(previousJobs)-compressed(beforePost);
  assert.ok(postJobs>0&&postJobs<650);
  const prior=beforePost.filter(row=>row[0]!=='designsheet');
  const assigned=compressed(prior);
  const artJobs=compressed(beforePost)-assigned;
  assert.ok(artJobs>0&&artJobs<600);
  for(const entry of prior)for(const job of entry[7])job.length=2;
  const extraLinks=assigned-compressed(prior);
  assert.ok(extraLinks>0&&extraLinks<6200);
  assert.ok(index-extraLinks-artJobs-postJobs-rehearsal-poses-drawingJobs-cameraJob-genreJobs-styleJobs-expression-replies-tracking-capture-print<26000);
  // Before workflow support the two inline resources measured 47,363
  // bytes. Limit their combined growth to less than 8 kB.
  assert.ok(resources<55363);
  // Account separately for the production orders, just as for the
  // workflow index. Retain the full document and resource ceilings.
  const orders=bytes(html.match(/<details id="team-production"[^>]*>[\s\S]*?<\/details>/u)[0]);
  assert.ok(orders>0&&orders<14500);
  const directory=bytes(priorHtml)-orders;
  assert.ok(directory-expansion-additional-artLessons-postLessons-methods-drawingLessons-lessons-styleLessons-index-resources+47363<440000);
  // The two inline resources together used 44,880 bytes before order editing.
  const beforeStyling=directory-print-capture-tracking-replies-expression-styleLessons-styleJobs-Math.max(0,resources-44880);
  const beforeExpansion=beforeStyling-lessons-genreJobs;
  const beforeDrawings=beforeExpansion-drawingLessons-drawingJobs-cameraJob;
  const priorCatalog=beforeDrawings-methods-rehearsal-poses;
  const previous=priorCatalog-postLessons-postJobs;
  assert.ok(previous-artLessons-artJobs<510000);
  assert.ok(previous<515000);
  assert.ok(priorCatalog<525000);
  assert.ok(beforeDrawings<539200);
  assert.ok(beforeExpansion<555000);
  assert.ok(beforeStyling<574400);
  assert.ok(bytes(priorHtml)<611000);
  assert.equal((html.match(/class="tr-method"/gu)??[]).length,people.length+3);
  assert.equal((html.match(/class="skill-practice"/gu)??[]).length,people.length+3);
  assert.ok(html.includes('Audition a cut against a sound cue'));
  assert.ok(html.includes('Frame the creator’s next decision'));
  assert.ok(!/\bfetch\s*\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage|document\.cookie|\/studio\/|\b(?:scopeId|requestId)\b/u.test(html));
  assert.ok(!/id=["']team-(?:question|send|setup)["']/u.test(html));
  assert.ok(!/\b(?:src|action|href)=["'](?!#)/iu.test(html));
  assert.equal((html.match(/data-person="/gu)??[]).length,people.length);
  for (const id of roster) assert.ok(html.includes('data-person="'+id+'"'));
  const rules=html.match(/Content-Security-Policy" content="([^"]+)"/u)[1];
  assert.match(rules,/default-src 'none'/u);
  assert.match(rules,/form-action 'none'/u);
  for (const kind of ['style','script']) {
    const blocks=[...html.matchAll(new RegExp('<'+kind+'>([\\s\\S]*?)</'+kind+'>','gu'))];
    assert.equal(blocks.length,1);
    const digest=createHash('sha256').update(blocks[0][1]).digest('base64');
    assert.ok(rules.includes(kind+"-src 'sha256-"+digest+"'"));
  }
});

test('an offline creator can find each craft, arrange handoffs and round-trip a crew without contacting Studio',
  {skip:!chrome},async t=>{
  const {chromium}=await import('playwright-core');
  const root=await mkdtemp(join(tmpdir(),'gamebrain-lineup-'));
  const file=join(root,'Crew planner.html');
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  await writeFile(file,await crewPlanner(),'utf8');
  const browser=await chromium.launch({executablePath:chrome});
  t.after(()=>browser.close());
  const url=pathToFileURL(file).href;
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,offline:true});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on('request',req=>{if(req.url()!==url && !req.url().startsWith('blob:')) errors.push(req.url());});
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
  const at=id=>page.locator('#team-'+id);
  const order=()=>at('order').locator('li').evaluateAll(nodes=>nodes.map(li=>li.dataset.chosen));
  const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.goto(url);
  await at('compose').waitFor();
  await fit();
  assert.equal(await page.locator('[data-person]').count(),people.length);
  await at('jobs').locator('summary').tap();
  for(const [key,job] of workflows)if(job.group==='Engines'||key==='lookdev'){
    await at('job-list').selectOption(key);
    const labels=await at('job-order').locator('li').evaluateAll(nodes=>nodes.slice(1).map(li=>li.querySelector("span").textContent));
    assert.deepEqual(labels,job.jobs.map(([,label])=>label));
  }
  await at('job-list').selectOption('combat');
  const cue=at('job-order').getByRole('button',{name:'Guard window ← Action Combat Designer',exact:true});
  await cue.tap();
  assert.equal(await page.evaluate(()=>document.activeElement.firstChild.textContent),'Action Combat Designer');
  await page.locator('li:focus button').first().tap();
  await at('job-order').getByRole('button',{name:'Back to Action Combat Designer'}).tap();
  await at('job-order').getByRole('button',{name:'Back to Sound Effects Designer'}).tap();
  assert.ok(await cue.evaluate(el=>el===document.activeElement));
  assert.deepEqual(await order(),[]);
  await fit();
  for(const q of ['exposures outline','extreme framing']){
    await at('job-query').fill(q);
    assert.equal(await at('job-list').locator('option[value="cel"]').count(),1);
  }
  await at('job-query').fill('anime');
  assert.ok((await at('job-list').locator('option').allTextContents()).some(label=>label.endsWith(workflows.get('cel').title)));
  await at('job-query').fill('no such unmatched workflow');
  assert.ok(await at('job-body').isHidden());
  await at('job-query').fill('');await at('jobs').locator('summary').tap();
  await at('query').fill('voxel');
  await page.locator('[data-person="voxel-specialist"] button.tr-jobs-for').tap();
  assert.equal(await at('job-person').inputValue(),'voxel-specialist');
  await at('job-list').selectOption('voxel');
  await fit();
  const chosen=workflows.get('voxel');
  assert.equal(await at('job-goal').innerText(),chosen.goal);
  assert.equal(await at('job-test').innerText(),chosen.test);
  assert.equal(await at('job-open').count(),0);
  await at('job-use').tap();
  assert.equal(await at('lead').inputValue(),chosen.lead);
  assert.deepEqual(await order(),chosen.jobs.map(([id])=>id));
  await at('next').tap();
  assert.equal(await at('contribute').innerText(),chosen.jobs[0][1]);
  await at('who').selectOption(chosen.jobs.at(-1)[0]);
  assert.equal(await at('give').innerText(),chosen.test);
  await fit();
  await page.reload();
  await at('compose').waitFor();
  const writer=page.locator('[data-person="npc-writer"]');
  await at('query').fill('watchmaker compass');
  assert.ok(await writer.isHidden());
  await at('deep').check();
  await writer.locator('.tr-hit').tap();
  assert.match(await writer.locator('[data-hit]').innerText(),/watchmaker.*compass/iu);
  assert.ok(await writer.locator('[data-hit]').evaluate(n=>n===document.activeElement));
  await fit();
  await at('deep').uncheck();
  assert.equal(await writer.locator('[data-hit]').count(),0);
  assert.ok(await writer.isHidden());
  await at('query').fill('evidence subtitle track');
  await at('deep').check();
  await page.locator('.tr-councils .tr-hit').tap();
  assert.match(await page.locator('[data-seat="production-evidence-judge"] [data-hit]').innerText(),/subtitle track/u);
  await fit();
  await at('deep').uncheck();
  const skill=page.locator('[data-person="editor"] .tr-method');
  await at('query').fill('audition a cut');
  await skill.locator('> summary').tap();
  assert.match(await skill.innerText(),/offset 7|Offset 7/u);
  assert.ok((await skill.innerText()).includes('Audio Mixer'));
  const lesson=skill.locator('.skill-practice');
  await lesson.locator('> summary').tap();
  const worked=rolePractice('editor');
  assert.ok((await lesson.innerText()).includes(worked.setup));
  assert.ok(!await lesson.locator('ol').isVisible());
  await lesson.locator('details summary').tap();
  assert.deepEqual(await lesson.locator('li').allTextContents(),worked.steps);
  await at('query').fill(worked.title);
  assert.ok(await lesson.isVisible());
  assert.equal(await at('query').inputValue(),worked.title);
  const dept=page.locator('[data-group]').filter({has:lesson});
  assert.equal(await dept.locator('.tr-count').innerText(),'2');
  assert.equal(await dept.locator('[data-person]:visible').count(),2);
  const compare=at('compare');
  await compare.locator('> summary').tap();
  const first=compare.getByLabel('First role');
  const second=compare.getByLabel('Second role');
  assert.equal(await first.locator('option').count(),people.length+Object.keys(councilSkillIds).length);
  assert.equal(await first.inputValue(),'audience-researcher');
  assert.equal(await second.inputValue(),'player-researcher');
  const problem=at('problem');
  assert.equal(await problem.locator('option:enabled').count(),situations.length);
  await page.setViewportSize({width:320,height:750});
  for(const [issue,left,right,a,b] of situations){
    await problem.selectOption({label:issue});
    assert.equal(await first.inputValue(),left);
    assert.equal(await second.inputValue(),right);
    assert.deepEqual(await compare.locator('.tr-task').allInnerTexts(),[a,b]);
    assert.equal(await compare.locator('.tr-work[open]').count(),0);
    assert.ok(await compare.evaluate(el=>el.querySelectorAll('.tr-task')[1].getBoundingClientRect().bottom-el.getBoundingClientRect().top<750));
    assert.equal(await compare.getByRole('button').count(),Number(roster.has(left))+Number(roster.has(right)));
    assert.deepEqual(await order(),[]);
    await fit();
  }
  await page.setViewportSize({width:375,height:812});
  const mmorpg='mmorpg-specialist', net='multiplayer-engineer';
  await problem.selectOption(mmorpg+'+'+net);
  await first.selectOption('editor');
  assert.equal(await problem.inputValue(),'');
  assert.equal(await compare.locator('.tr-task:visible').count(),0);
  await second.selectOption(mmorpg);
  await first.selectOption(net);
  assert.equal(await problem.inputValue(),mmorpg+'+'+net);
  assert.match(await compare.locator('.tr-task').first().innerText(),/duplicate request/u);
  await first.selectOption('editor');
  assert.ok(await second.locator('option[value="editor"]').isDisabled());
  await second.selectOption('production-evidence-judge');
  const pair=compare.locator('section');
  assert.ok((await pair.first().innerText()).includes(roleSkill('editor').handoff));
  assert.ok((await pair.last().innerText()).includes(roleSkill('production-evidence-judge').handoff));
  assert.equal(await pair.last().getByRole('button').count(),0);
  assert.equal(await pair.first().getByRole('button',{name:'Add to crew · Editor'}).count(),1);
  assert.equal(await pair.first().locator('ol').isVisible(),false);
  await pair.first().locator('.skill-practice > summary').press('Enter');
  assert.equal(await pair.first().locator('.skill-practice p').innerText(),worked.setup);
  assert.equal(await pair.first().locator('ol').isVisible(),false);
  await fit();
  for (const width of [320,1280]) {
    await page.setViewportSize({width,height:812});
    await fit();
    for (const role of ['creative-direction-lead','lip-sync-implementation-specialist','blender-camera-and-shots-specialist']) {
      await second.selectOption(role);
      const demo=pair.last().locator('.skill-practice');
      await demo.locator('> summary').press('Enter');
      await demo.locator('details summary').press('Enter');
      assert.deepEqual(await demo.locator('li').allTextContents(),rolePractice(role).steps);
      await fit();
    }
  }
  await page.setViewportSize({width:375,height:812});
  await compare.locator('> summary').tap();
  assert.equal(await at('query').inputValue(),worked.title);
  assert.ok(await lesson.locator('ol').isVisible());
  await fit();
  await at('query').fill('');
  assert.deepEqual(await order(),[]);
  assert.equal(await page.locator('[data-group]').count(),13);
  assert.equal(await at('lead').locator('option').count(),17);
  assert.equal(await at('preset').locator('option').count(),lineups.length+1);
  assert.ok(await at('file-save').isDisabled());
  for (const [q,role] of [['NPCs','npc-writer'],['Earshot','sound-effects-designer'],
    ['Fashion','fashion-and-costume-designer'],['Makeup','makeup-designer'],['Steam','steam-release-specialist'],
    ['Film delivery','film-delivery-specialist'],['Open source','open-source-scout']]) {
    await at('query').fill(q);
    assert.ok(await page.locator('[data-person="'+role+'"]').isVisible(),q);
    await fit();
  }
  await at('clear').tap();
  await at('jump').tap();
  for(const [label] of lineups){
    await at('preset').selectOption({label});
    if(!await at('engine').isHidden()) await at('platform').selectOption({index:1});
    await at('load').tap();
    const sample=await at('sample').innerText();
    assert.ok(sample.length>45,label);
    if(label==='Playable scene')assert.match(sample,/radio stays on.*looking behind me.*looking ahead/u);
    assert.ok(await at('example').isVisible());
    assert.equal(await at('example-add').count(),0);
    await fit();
  }
  await at('preset').selectOption({label:'Platform or film delivery'});
  assert.ok(await at('load').isDisabled());
  await at('platform').selectOption('film-delivery-specialist');
  await at('load').tap();
  assert.equal((await order())[4],'film-delivery-specialist');
  assert.equal(await at('study').count(),0);
  await at('preset').selectOption({label:'Engine problem'});
  assert.ok(await at('load').isDisabled());
  await at('platform').selectOption('godot-specialist');
  await at('load').tap();
  assert.equal((await order())[4],'godot-specialist');
  await at('preset').selectOption({label:'Short film'});
  await at('load').tap();
  await page.getByLabel('Move Score Composer earlier',{exact:true}).tap();
  const saved={lead:await at('lead').inputValue(),members:await order()};
  assert.equal(saved.members.at(-2),'score-composer');
  const pending=page.waitForEvent('download');
  await at('file-save').tap();
  const download=await pending;
  assert.equal(download.suggestedFilename(),'GameBrain-'+saved.lead+'-crew.json');
  const buffer=await readFile(await download.path());
  assert.deepEqual(read(buffer),saved);
  await at('preset').selectOption({label:'Living character'});
  await at('load').tap();
  await at('tour').locator('summary').tap();
  await at('who').selectOption('npc-writer');
  assert.match(await at('receive').innerText(),/assignment/u);
  assert.match(await at('contribute').innerText(),/dock worker/u);
  assert.match(await at('give').innerText(),/Dialogue Specialist/u);
  await at('next').tap();
  assert.equal(await at('who').inputValue(),'dialogue-specialist');
  assert.match(await at('receive').innerText(),/NPC Writer/u);
  assert.match(await at('give').innerText(),/Voice Specialist/u);
  await at('who').selectOption('animator');
  assert.match(await at('give').innerText(),/a test to try/u);
  assert.ok(await at('next').isDisabled());
  await at('prev').tap();
  assert.equal(await at('who').inputValue(),'npc-behavior-engineer');
  await page.getByLabel('Move NPC Behavior Engineer earlier',{exact:true}).tap();
  assert.equal(await at('who').inputValue(),'npc-behavior-engineer');
  assert.match(await at('give').innerText(),/Voice Specialist/u);
  assert.match(await at('receive').innerText(),/Dialogue Specialist/u);
  const current=await order();
  const choose=buffer=>at('file-open').setInputFiles({name:'crew.json',mimeType:'application/json',buffer});
  await choose(buffer);
  await at('file-use').waitFor();
  assert.deepEqual(await order(),current);
  for (const [width,height] of [[320,700],[844,390],[1024,768],[1390,910],[375,812]]) {
    await page.setViewportSize({width,height});
    await fit();
  }
  for(const bad of [Buffer.from('{"lead":"<img src=x>"}'),Buffer.alloc(2049,65)]) {
    await choose(bad);
    await at('file-message').getByText(/unchanged/u).waitFor();
    assert.equal(await at('file-preview').locator('li').count(),0);
    assert.ok(await at('file-use').isHidden());
    assert.deepEqual(await order(),current);
  }
  await choose(buffer);
  await at('file-use').tap();
  assert.deepEqual(await order(),saved.members);
  assert.equal(await at('lead').inputValue(),saved.lead);
  assert.equal(await at('preset').inputValue(),'');
  assert.equal(await at('who').inputValue(),saved.lead);
  assert.ok(await at('prev').isDisabled());
  await at('who').selectOption('score-composer');
  assert.match(await at('give').innerText(),/Editor/u);
  assert.equal(await at('contribute').innerText(),await page.locator('[data-person="score-composer"] > div > p').textContent());
  const before=await order();
  await at('compare').locator('> summary').tap();
  const added='level-designer';
  assert.ok(!before.includes(added));
  await first.selectOption(added);
  await pair.first().getByRole('button',{name:/Add to crew/u}).tap();
  assert.deepEqual(await order(),[...before,added]);
  assert.ok(await pair.first().getByRole('button',{name:/In crew/u}).isDisabled());
  await first.selectOption(saved.lead);
  assert.ok(await pair.first().getByRole('button',{name:/Leading/u}).isDisabled());
  assert.deepEqual(errors,[]);
  await page.reload();
  await at('compose').waitFor();
  assert.deepEqual(await order(),[]);
  await page.goto(url+'#compare-mmorpg-specialist+multiplayer-engineer');
  await page.reload();
  await problem.waitFor();
  assert.equal(await first.inputValue(),mmorpg);
  assert.equal(await second.inputValue(),net);
  await page.goto(url+'#compare-film-director+screenwriter');
  await compare.getByText(/Block the actors/u).waitFor();
  assert.equal(await first.inputValue(),'film-director');
  await compare.getByLabel('Handoff and practice · Film Director').press('Enter');
  assert.ok((await pair.first().innerText()).includes(roleSkill('film-director').handoff));
  assert.equal(await pair.last().locator('.tr-work[open]').count(),0);
  await page.goto(url+'#compare-editor+unknown');
  assert.equal(await first.inputValue(),'film-director');
  assert.deepEqual(await order(),[]);
  assert.deepEqual(errors,[]);
  await page.close();

  const plain=await browser.newPage({javaScriptEnabled:false,offline:true,viewport:{width:360,height:720}});
  await plain.goto(url);
  assert.equal(await plain.locator('#team-compare').isVisible(),false);
  assert.deepEqual(await plain.locator('#team-preset option').allTextContents(),
    ['Choose a lineup',...lineups.map(([name])=>name)]);
  assert.deepEqual(await plain.locator('#team-lead option').allTextContents(),handoffLeads.map(r=>r.name));
  assert.equal(await plain.locator('#team-lead').inputValue(),'project-lead');
  assert.equal(await plain.locator('#team-problem option:disabled').textContent(),'Custom pair');
  const sample=plain.locator('[data-person="main-studio-agent"] .tr-method');
  await sample.locator('> summary').click();
  await sample.locator('.skill-practice > summary').click();
  await sample.locator('.skill-practice details summary').click();
  assert.ok(await sample.locator('ol').isVisible());
  assert.deepEqual(await sample.locator('li').allTextContents(),rolePractice('main-studio-agent').steps);
  // Compare the parsed directory, including implicit HTML closing tags.
  // Exact wording, practice and handoffs remain usable without JavaScript.
  const cards=await plain.locator('.tr-method').evaluateAll(nodes=>nodes.map(card=>({
    id:card.dataset.seat??card.closest('[data-person]').dataset.person,
    first:card.querySelector(':scope > p').textContent,
    lesson:[...card.querySelectorAll('.skill-practice ol > li')].map(li=>li.textContent),
    handoff:card.querySelector('dl > dd:last-child').textContent,
    other:card.querySelector('dl dd > p')?.textContent,
    tests:[...card.querySelectorAll('dl li')].map(li=>li.textContent)
  })));
  assert.deepEqual(new Set(cards.map(c=>c.id)),new Set([...roster,...Object.values(councilSkillIds)]));
  for(const {id,first,lesson,handoff,other,tests} of cards){
    const skill=roleSkill(id);
    assert.equal(first,skill.when.replace(/^Use when /u,'Ask when '));
    assert.deepEqual(lesson,rolePractice(id).steps);
    assert.equal(handoff,skill.handoff);
    assert.equal(other,skill.relatedChecks?.steps.join(' '));
    assert.deepEqual(tests,[skill.firstChecks,skill.relatedChecks].filter(Boolean)
      .flatMap(method=>method.options.map(o=>o.title+' · '+o.test)));
  }
  await plain.close();
});
