import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, realpath, rm, readdir, readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { firstCheck } from '../src/skill-first-check.mjs';
import { test } from 'node:test';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { skillReference } from '../src/skill-references.mjs';
import { councilSeats } from '../src/review-council.mjs';
import { practicePage } from '../src/skill-practice.mjs';
import { councilSkillIds, reviewSkillAdvice, rolePractice, roleSkill, skillAdvice } from '../src/role-skills.mjs';
import { sceneAssignment } from '../src/scene-assignment.mjs';
import { specialistConsultant, specialistTeams, studioLeadership } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const roles = [...studioLeadership, ...specialistTeams.flatMap(t => [t.lead, ...t.specialists])];
const ids = [...roles.map(r => r.id), ...Object.values(councilSkillIds)];

test('shared questions use each specialist’s purpose without sending a second guide',()=>{
  const message='The audience misses the last cue. What would you contribute as a first step?';
  for(const role of roles){
    const skill=roleSkill(role.id);
    const advice=skillAdvice(skill.pin,role.id,true,false,message);
    assert.ok(advice.includes(skill.purpose),role.id);
    const lead=specialistTeams.some(t=>t.lead.id===role.id);
    assert.equal(advice.includes('Set the priority across your team.'),lead,role.id);
    assert.equal(advice.includes('Give a concrete piece of your own work'),!lead,role.id);
    assert.ok(!advice.includes(skill.example));
    assert.equal(skillAdvice(skill.pin,role.id,false,false,message),skillAdvice(skill.pin,role.id,false));
    assert.equal(skillAdvice(skill.pin,role.id,true,false,'Describe the role of the camera in this part of the film.'),skillAdvice(skill.pin,role.id,true));
  }
  const writing=roleSkill('screenwriter'), director=roleSkill('film-director');
  for(const q of ['What would you try from your department?', 'How could you solve this in your part of the film?', 'What is your first move?']){
    const answer=skillAdvice(writing.pin,writing.roleId,true,false,q);
    assert.ok(answer.includes(writing.purpose));
    assert.ok(!answer.includes(director.purpose));
    assert.ok(!answer.includes(director.steps[0]));
  }
});

test('every named role and review seat owns a distinct, complete skill with an existing handoff', async () => {
  const folder = new URL('../src/skills/', import.meta.url);
  assert.deepEqual(Object.keys(councilSkillIds), Object.keys(councilSeats));
  assert.deepEqual((await readdir(folder)).sort(), ids.map(id => 'gamebrain-' + id).sort());
  const skills = ids.map(roleSkill);
  for (const {id,focus} of roles) assert.equal(roleSkill(id).purpose, focus);
  for (const key of ['title','when','inputs','example','check','recovery','limit','handoff']) {
    assert.equal(new Set(skills.map(s => s[key])).size, ids.length, key);
  }
  for (const roleId of ids) {
    const {pin, steps, peerId, example, practiceTitle} = roleSkill(roleId);
    assert.equal(pin.id, 'gamebrain-' + roleId);
    assert.ok(ids.includes(peerId) && peerId !== roleId);
    const dir = new URL(pin.id + '/', folder);
    assert.deepEqual((await readdir(dir)).sort(), ['SKILL.md','references']);
    assert.deepEqual(await readdir(new URL('references/', dir)), ['practice.md']);
    const exercise=rolePractice(roleId);
    assert.equal(exercise.title,practiceTitle);
    assert.ok(Object.isFrozen(exercise) && Object.isFrozen(exercise.steps));
    assert.equal(exercise.steps.length,2);
    assert.ok(exercise.setup.length>30 && exercise.steps.every(s=>s.length>40));
    const document = (await readFile(new URL('SKILL.md',dir),'utf8')).replaceAll('\r\n','\n');
    assert.equal(createHash('sha256').update(document).digest('hex'),pin.sha256);
    const advice = skillAdvice(pin,roleId,true);
    assert.ok(advice.includes(steps[0]) && advice.includes(steps[1]) && !advice.includes(example));
    for(const extra of [practiceTitle,exercise.setup,...exercise.steps]) {
      assert.ok(!advice.includes(extra),roleId);
      assert.ok(!skillAdvice(pin,roleId,false,true).includes(extra),roleId);
    }
    assert.ok(advice.length < 1200, roleId);
  }
  const exercises=ids.map(rolePractice);
  for (const select of [s=>s.title,s=>s.setup,s=>s.steps[0],s=>s.steps[1]]) {
    assert.equal(new Set(exercises.map(select)).size,ids.length);
  }
  for (const id of ['../editor','constructor','gamebrain-editor',null,undefined]) assert.equal(rolePractice(id),undefined);
  const paired = skills.filter(skill=>skill.fixedCues);
  assert.ok(paired.length >= 17);
  for (const skill of paired) {
    const method=skillAdvice(skill.pin,skill.roleId,false,true);
    assert.ok(method.includes(skill.fixedCues));
    assert.ok(!method.includes(skill.steps[0]) && !method.includes(skill.example));
    assert.ok(!skillAdvice(skill.pin,skill.roleId,true).includes(skill.fixedCues));
  }
  assert.equal(roleSkill('../editor'),undefined);
  assert.equal(roleSkill('constructor'),undefined);
});

test('practice stays offline and a private lesson can offer a matching link on request',()=>{
  const domains=new Map([
    ['real-time-strategy-specialist','docs.godotengine.org'],
    ['turn-based-tactics-specialist','docs.godotengine.org'],
    ['puzzle-designer','docs.godotengine.org'],
    ['survival-game-specialist','dev.epicgames.com'],
    ['roguelike-specialist','docs.godotengine.org'],
    ['racing-game-specialist','docs.unity3d.com'],
    ['cartoon-performance-animator','opentoonz.readthedocs.io'],
    ['anime-episode-director','opentoonz.readthedocs.io'],
    ['feature-animation-director','docs.blender.org'],
    ['photoreal-integration-supervisor','docs.blender.org'],
    ['futurist-designer','dev.epicgames.com'],
    ['stop-motion-animator','www.dragonframe.com'],
    ['virtual-production-supervisor','dev.epicgames.com'],
    ['pixel-artist','docs.godotengine.org'],
    ['low-poly-artist','docs.blender.org'],
    ['paper-cutout-animator','opentoonz.readthedocs.io'],
    ['motion-graphics-designer','www.remotion.dev'],
    ['inbetween-artist','opentoonz.readthedocs.io'],
    ['animation-cleanup-artist','opentoonz.readthedocs.io'],
    ['ink-and-paint-artist','opentoonz.readthedocs.io'],
    ['background-painter','docs.krita.org'],
    ['2d-effects-animator','opentoonz.readthedocs.io'],
    ['animation-checker','opentoonz.readthedocs.io'],
    ['animation-supervisor','www.screenskills.com'],
    ['movement-director','www.onedanceuk.org'],
    ['motion-capture-specialist','docs.optitrack.com'],
    ['facial-animator','dev.epicgames.com'],
    ['gameplay-animator','docs.godotengine.org'],
    ['creature-animator','www.animationmentor.com'],
    ['npc-behavior-engineer','dev.epicgames.com'],
    ['stealth-action-specialist','dev.epicgames.com'],
    ['progression-designer','docs.unity.com'],
    ['sidescroller-specialist','docs.godotengine.org'],
    ['level-designer','gamesuserresearch.com'],
    ['sound-effects-designer','learn.microsoft.com'],
    ['casting-director','www.spotlight.com'],
    ['makeup-designer','www.screenskills.com'],
    ['cutaway-and-sequence-planner','learnaboutfilm.com'],
    ['vfx-artist','dev.epicgames.com'],
    ['cinematics-editorial-lead','learnaboutfilm.com'],
    ['world-model-and-backdrop-specialist','helpx.adobe.com'],
    ['controls-designer','docs.unity3d.com'],
    ['cloth-and-deformation-specialist','docs.blender.org'],
    ['environment-simulation-lead','docs.blender.org'],
    ['color-gradients-specialist','docs.blender.org'],
    ['city-generation-specialist','sumo.dlr.de'],
    ['ui-ux-accessibility-lead','www.w3.org'],
    ['rendering-and-shader-specialist','dev.epicgames.com'],
    ['steam-release-specialist','partner.steamgames.com'],
    ['ios-release-specialist','developer.apple.com'],
    ['film-delivery-specialist','ffmpeg.org']
  ]);
  const links=[];
  for(const id of ids) {
    const markup=practicePage(id,String);
    assert.ok(markup.includes(rolePractice(id).setup));
    assert.doesNotMatch(markup,/\bhref=|<script|<button|<form|<img/u);
    const panel=practicePage(id,String,{conversation:true});
    for (const [,href] of panel.matchAll(/<a href="([^"]+)" target="_blank" rel="noreferrer">/gu)) {
      assert.equal(new URL(href).protocol,'https:');
      if(domains.has(id))assert.equal(new URL(href).hostname,domains.get(id));
      if(domains.has(id))assert.equal(new URL(href).search,'');
      links.push(id);
    }
  }
  assert.equal(new Set(links).size,23+domains.size);
  assert.equal(links.length,23+domains.size);
  for(const role of domains.keys())assert.ok(links.includes(role),role);
  for (const role of ['unity-specialist','godot-specialist','unreal-specialist','blender-camera-and-shots-specialist','blender-build-specialist']) {
    assert.ok(links.includes(role));
  }
  assert.ok(!links.includes('custom-engine-specialist'));
});

test('a queued plan cannot substitute a different role, changed edition or content', () => {
  const {pin} = roleSkill('editor');
  assert.equal(reviewSkillAdvice(undefined,'editor'),'');
  assert.equal(skillAdvice(undefined,'editor'),''); // a previously created job
  for (const invalid of [null, {}, roleSkill('animator').pin, {...pin,version:'2.0.0'}, {...pin,sha256:'a'.repeat(64)}]) {
    assert.throws(() => reviewSkillAdvice(invalid,'editor'), /assigned Studio skill changed/u);
    assert.throws(() => skillAdvice(invalid,'editor'), /assigned Studio skill changed/u);
  }
  assert.throws(() => skillAdvice(pin,'producer-coordinator'),/assigned Studio skill/u);
  assert.equal(skillAdvice({...pin,steps:['Other instructions']},'editor'),skillAdvice(pin,'editor'));
});

test('the standard review roles can teach a check without a workshop recipe',()=>{
  const roles=['editor','sound-effects-designer','concept-artist','store-copywriter','audience-researcher'];
  const methods=roles.map(id=>{
    const skill=roleSkill(id),guide=reviewSkillAdvice(skill.pin,id);
    assert.ok(guide);
    for(const step of skill.steps){
      assert.ok(skillAdvice(skill.pin,id).includes(step));
      assert.ok(!guide.includes(step));
    }
    return guide;
  });
  assert.equal(new Set(methods).size,roles.length);
});

test('each Studio conversation delivers its own skill through the real mission queue', async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(),'gamebrain-role-skills-')));
  const store = openStudio(':memory:');
  const {missions} = store;
  const requests = [];
  const backend = { provider: 'ollama', model: 'fixture:skills', async installedDigest(){return 'a'.repeat(64);},
    async complete({messages,format}) {
      requests.push(messages);
      const test=format?.properties?.test?.enum?.[0];
      if(test) return {complete:true,message:{role:'assistant',content:JSON.stringify({test})}};
      return {complete:true,message:{role:'assistant',content:'Check one changed detail against the saved version.'}};
    }};
  const runner = createProductionRunner({openBot:{async listAgents(){return [];}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
  t.after(async () => {
    await runner.stop();
    store.close();
    await rm(workspace,{recursive:true,force:true,maxRetries:3});
  });
  const project = store.createProject({title:'Waiting Room',media:'film',creator:'Studio',description:'A voluntary turn.'});
  const scopeId = missions.saveScope(project,{workspace,mode:'yolo',agentIds:[specialistConsultant.id],actions:['plan']});
  const worker = createMissionWorker({missions,runner,interval:0});
  const all = roles.map(r=>roleSkill(r.id));
  for (const skill of all) {
    const {roleId,pin} = skill;
    const message = 'What is the first check for this version?';
    const {missionId} = missions.consultations.ask(project,roleId,{id:randomUUID(),message,scopeId});
    const queued = JSON.parse(missions.details(project,missionId).tasks[0].input);
    assert.deepEqual(queued.specialistSkill,pin);
    assert.deepEqual(queued.specialistGuides,[]);
    assert.equal(await worker.tick(),true);
    await runner.stop();
    assert.equal(await worker.tick(),true);
    const [system,user] = requests.shift() ?? [];
    const scene=sceneAssignment(roleId,message);
    assert.ok(system?.content.includes(scene?.test??skill.check),roleId);
    if(scene){
      assert.ok(system.content.includes(scene.method));
      assert.ok(!system.content.includes(skill.check));
    }
    assert.deepEqual(all.filter(s=>system.content.includes(s.steps[0])).map(s=>s.roleId),scene?[]:[roleId]);
    assert.ok(!system.content.includes(skill.example));
    const practice=rolePractice(roleId);
    assert.ok(![practice.setup,...practice.steps].some(s=>system.content.includes(s)));
    assert.equal(JSON.parse(user.content).question,message);
    assert.equal(requests.length,0);
  }
  const different=store.createProject({title:'Return Trip',media:'game',creator:'Studio',description:'Two people, one seat.'});
  const otherScope=missions.saveScope(different,{workspace,mode:'yolo',agentIds:[specialistConsultant.id],actions:['plan']});
  for (const skill of all.filter(s=>s.relatedChecks)) {
    const {roleId,pin,relatedChecks:other}=skill;
    const situation='What should I test first in this situation? '+other.scope;
    const ask=async message=>{
      missions.consultations.ask(different,roleId,{id:randomUUID(),message,scopeId:otherScope});
      for(let i=0;i<2;i++){
        assert.equal(await worker.tick(),true);
        await runner.stop();
      }
      assert.equal(requests.length,1);
      const [system]=requests.shift();
      assert.ok(system.content.includes(skillAdvice(pin,roleId,true,false,message)),roleId);
      assert.ok(!system.content.includes(skill.steps[0]));
      assert.ok(!system.content.includes(skill.example));
      const reply=missions.consultations.thread(different,roleId,1).messages.at(-1);
      assert.equal(reply.run_state,'completed',roleId);
      assert.equal(reply.shared_at,null);
      return reply.answer;
    };
    const chosen=await ask(situation);
    assert.equal(chosen,firstCheck(roleId,situation).read(JSON.stringify({test:other.options[0].title})).answer);
    const follow=await ask(situation+' Give the result as a table.');
    assert.equal(follow,'Check one changed detail against the saved version.');
  }
});

test('each local field reference stays on its intended role and matches the reviewed source and notices',async () => {
  const entries = ids.map(id=>[id,skillReference(id)]).filter(([,ref])=>ref);
  assert.deepEqual(Object.fromEntries(entries.map(([id,ref])=>[id,ref.name])),{
    'gameplay-designer':'game-feel','rpg-specialist':'rpg','voxel-specialist':'voxel-style',
    'animator':'animation','blender-camera-and-shots-specialist':'camera-cinematography',
    'cloth-and-deformation-specialist':'cloth-sim','foliage-physics-specialist':'vegetation-artist',
    'lighting-artist':'lighting','physics-engineer':'physics-sim'
  });
  assert.equal(skillReference('../editor'),undefined);
  const accepted = {
    'awesome-gamedev-agent-skills':'86bdcfda6cff30db8f565c915d66aa303d70f1bc475d834b971168ad5629e029',
    'blender-skills':'f666caeacaeb643e60ffeefda79757265d4755c650e990ef4f4968b7ccd54b43'
  };
  const root = new URL('../third_party/skill-references/',import.meta.url);
  assert.deepEqual((await readdir(root)).sort(),['.gitattributes','README.md',...Object.keys(accepted)].sort());
  for (const [folder, digest] of Object.entries(accepted)) {
    const dir = new URL(folder+'/', root);
    const files = (await readdir(dir,{recursive:true,withFileTypes:true})).filter(e=>!e.isDirectory());
    const byName = new Map();
    for (const file of files) {
      assert.ok(file.isFile());
      const path=join(file.parentPath,file.name);
      const name=path.replaceAll('\\','/').split('/'+folder+'/').at(-1);
      assert.match(name,/^(?:LICENSE|NOTICE|[a-z-]+\/(?:SKILL\.md|references\/[a-z-]+\.md))$/u);
      byName.set(name,await readFile(path));
    }
    const sha=createHash('sha256');
    for (const key of [...byName.keys()].sort()) sha.update(key+'\0').update(byName.get(key)).update('\0');
    assert.equal(sha.digest('hex'),digest);
    for (const [,ref] of entries.filter(([,ref])=>ref.source.includes('/'+folder+'/'))) {
      assert.match(ref.source,/^https:\/\/github\.com\/[^/]+\/[^/]+\/tree\/[a-f\d]{40}\//u);
      for (const page of ref.pages) {
        const path=ref.name+'/'+page.file;
        assert.equal(page.text,byName.get(path).toString('utf8'));
        byName.delete(path);
      }
    }
    assert.ok([...byName.keys()].every(f=>f==='LICENSE'||f==='NOTICE'));
  }
});

test('the signed-in specialist shows the local reference and can follow a handoff without a new assignment',
  { skip: !process.env.GAMEBRAIN_TEST_CHROMIUM }, async t => {
    const {chromium} = await import('playwright-core');
    const store = openStudio(':memory:');
    const key = randomUUID();
    const app = createStudioServer({store, accessKey:key}).listen(0,'127.0.0.1');
    let browser;
    t.after(async()=>{
      await browser?.close();
      await new Promise(resolve=>app.close(resolve));
      store.close();
    });
    await once(app,'listening');
    const origin='http://127.0.0.1:'+app.address().port;
    const project=store.createProject({title:'Harbor',media:'film',creator:'Studio',description:'One parcel.'});
    const team=origin+'/studio/projects/'+project+'/team/';
    const address=team+'blender-camera-and-shots-specialist';
    assert.equal((await fetch(address,{redirect:'manual'})).status,303);
    const login=await fetch(origin+'/studio/sign-in',{method:'POST',redirect:'manual',
      headers:{Origin:origin},body:new URLSearchParams({key})});
    const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
    browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
    const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
    const external=[];
    page.on('request',request=>{if(new URL(request.url()).origin!==origin) external.push(request.url());});
    await page.context().addCookies([{name,value,url:origin}]);
    await page.goto(address);
    const skill=page.locator('#installed-skill');
    await skill.locator('> summary').tap();
    assert.ok((await skill.innerText()).includes(roleSkill('blender-camera-and-shots-specialist').example));
    await skill.locator('.skill-practice > summary').tap();
    assert.equal(await page.locator('#practice-draft').isVisible(),false);
    assert.match(await skill.locator('.skill-practice a').getAttribute('href'),/^https:\/\/docs\.blender\.org\//u);
    await skill.locator('.skill-source > summary').tap();
    await skill.locator('.skill-source details').first().locator('summary').tap();
    assert.match(await skill.innerText(), /camera-cinematography/u);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await skill.locator('a[href$="#skill-inputs"]').tap();
    await page.waitForURL(team+'video-prompt-specialist#skill-inputs');
    await skill.locator('#skill-inputs').waitFor();
    assert.ok(await skill.evaluate(el=>el.open));
    const root = await realpath(await mkdtemp(join(tmpdir(),'gamebrain-practice-')));
    t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
    const writes=[];
    page.on('request',request=>{if(request.method()!=='GET')writes.push(request.method());});
    for (const [mode,role] of [['mission','editor'],['yolo','unity-specialist'],['mission','test-engineer']]) {
      store.missions.saveScope(project,{workspace:root,mode,agentIds:[specialistConsultant.id],actions:['plan']});
      const opened=await page.goto(team+role);
      if(role==='test-engineer') {
        const policy=opened.headers()['content-security-policy'];
        assert.match(policy,/script-src 'self'/u);
        assert.doesNotMatch(policy,/connect-src 'self'/u);
      }
      await skill.locator('> summary').tap();
      await skill.locator('.skill-practice > summary').tap();
      const question=page.locator('.conversation-composer [name=message]');
      const button=page.getByRole('button',{name:'Prepare a practice question'});
      await button.tap();
      assert.ok((await question.inputValue()).includes(rolePractice(role).setup));
      assert.ok(await question.evaluate(field=>document.activeElement===field));
      const custom='Keep my own wording even after I try the example.';
      await question.fill(custom);
      await button.tap();
      assert.equal(await question.inputValue(),custom);
      assert.match(await page.locator('#practice-draft [role=status]').innerText(),/in progress/u);
      await question.fill('');
      await button.press('Enter');
      const value=await question.inputValue();
      assert.ok(value.startsWith('Practice only.'));
      assert.ok(rolePractice(role).steps.every(line=>!value.includes(line)));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    for (const role of roles.filter(r=>roleSkill(r.id).relatedChecks)) {
      const other=roleSkill(role.id).relatedChecks;
      await page.goto(team+role.id);
      await skill.locator('> summary').tap();
      const practice=skill.locator('#related-draft');
      const question=page.locator('.conversation-composer [name=message]');
      const prepare=practice.getByRole('button',{name:'Prepare this question'});
      const expected='Practice only. '+await practice.locator('p').first().innerText();
      await prepare.tap();
      assert.equal(await question.inputValue(),expected);
      const offer=firstCheck(role.id,expected);
      assert.equal(offer?.format.properties.test.enum[0],other.options[0].title,role.id);
      await question.fill('Do not replace the creator’s draft.');
      await prepare.tap();
      assert.equal(await question.inputValue(),'Do not replace the creator’s draft.');
      assert.match(await practice.locator('[role=status]').innerText(),/in progress/u);
      await question.fill('');
      const visible=await skill.innerText();
      for (const part of [other.scope,...other.steps,...other.options.flatMap(o=>[o.title,o.test])])
        assert.ok(visible.includes(part),role.id);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    assert.deepEqual(writes,[]);
    assert.deepEqual(external,[]);
    assert.deepEqual(store.missions.list(project),[]);
  });

test('when Controls declines a suggested test, unsupported log claims cannot enter the private conversation',async t=>{
  const workspace=await realpath(await mkdtemp(join(tmpdir(),'gamebrain-input-review-')));
  const store=openStudio(':memory:');
  const {missions}=store;
  const requests=[];
  const unverified='Verified by testing the two keys. Confirmed via debug logs.';
  const revised='Log both key presses and test them alone and in both orders. Compare the winner against the agreed priority.';
  const backend={provider:'ollama',model:'fixture:controls',async installedDigest(){return 'b'.repeat(64);},
    async complete({messages,format}){
      requests.push(structuredClone(messages));
      if(requests.length===1)assert.ok(format.properties.test.enum.includes('Answer separately'));
      else assert.ok(format==null);
      const content=requests.length===1?'{"test":"Answer separately"}':requests.length===2?unverified:revised;
      return {complete:true,message:{role:'assistant',content}};
    }};
  const runner=createProductionRunner({openBot:{async listAgents(){return [];}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
  t.after(async()=>{
    await runner.stop();
    store.close();
    await rm(workspace,{recursive:true,force:true,maxRetries:3});
  });
  const project=store.createProject({title:'Orders',media:'game',creator:'Studio',description:'Two doors.'});
  const scopeId=missions.saveScope(project,{workspace,mode:'yolo',agentIds:[specialistConsultant.id],actions:['plan']});
  const message='When I hold both keys the wrong action wins. What should I log?';
  const roleId='controls-designer';
  missions.consultations.ask(project,roleId,{id:randomUUID(),message,scopeId});
  const worker=createMissionWorker({missions,runner,interval:0});
  for(let n=0;n<2;n++){
    assert.equal(await worker.tick(),true);
    await runner.stop();
  }
  assert.equal(requests.length,3);
  assert.ok(requests.every(([,context])=>JSON.parse(context.content).question===message));
  assert.ok(requests[2][0].content.includes('input check'));
  assert.ok(!JSON.stringify(requests).includes(unverified));
  const thread=missions.consultations.thread(project,roleId,1);
  assert.ok(!JSON.stringify(thread).includes(unverified));
  assert.equal(thread.messages.at(-1).answer,revised);
  assert.equal(thread.messages.at(-1).shared_at,null);
});

test('a private sound request keeps one cue through a retry and preserves the project on follow-up',async t=>{
  const workspace=await realpath(await mkdtemp(join(tmpdir(),'gamebrain-sound-draft-')));
  const store=openStudio(':memory:');
  const {missions}=store;
  const calls=[];
  const first={sound1:'A valve hisses.',place1:'Beside the door.',change1:'It fades away.',
    sound2:'The valve hisses!',place2:'Beside the door.',change2:'It grows louder.'};
  const final={...first,sound2:'The bolt rattles.'};
  const backend={provider:'ollama',model:'fixture:ambience',async installedDigest(){return 'a'.repeat(64);},
    async complete({messages,format}){
      calls.push({context:JSON.parse(messages[1].content),format});
      const content=calls.length===1?JSON.stringify(first):calls.length===2?JSON.stringify(final):'Keep the bolt.';
      return {complete:true,message:{role:'assistant',content}};
    }};
  const runner=createProductionRunner({openBot:{async listAgents(){return [];}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
  t.after(async()=>{
    await runner.stop();
    store.close();
    await rm(workspace,{recursive:true,force:true,maxRetries:3});
  });
  const project=store.createProject({title:'Cove',media:'film',creator:'Studio',description:'A harbor mystery.'});
  const scopeId=missions.saveScope(project,{workspace,mode:'yolo',agentIds:[specialistConsultant.id],actions:['plan']});
  const worker=createMissionWorker({missions,runner,interval:0});
  const id='film-director',q='Give two sound ideas inside a lift. Where are they? What changes when the door opens?';
  async function ask(message){
    missions.consultations.ask(project,id,{id:randomUUID(),message,scopeId});
    assert.equal(await worker.tick(),true);
    await runner.stop();
    assert.equal(await worker.tick(),true);
    return missions.consultations.thread(project,id,1).messages.at(-1);
  }
  const reply=await ask(q);
  assert.equal(calls.length,2);
  for(const {context,format} of calls){
    assert.equal(context.question,q);
    assert.equal(context.project,undefined);
    assert.deepEqual(format.required,Object.keys(first));
  }
  assert.equal(reply.shared_at,null);
  assert.match(reply.answer,/^Setting · a lift\n\nCue · when the door opens[\s\S]+2\. The bolt rattles\./u);
  assert.doesNotMatch(JSON.stringify(reply),/The valve hisses!/u);
  const follow=await ask(q);
  assert.equal(follow.answer,'Keep the bolt.');
  assert.equal(calls.length,3);
  assert.ok(calls[2].format==null);
  assert.ok(calls[2].context.history?.length);
  assert.ok(JSON.stringify(calls[2].context.project).includes('Cove'));
});
