import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, realpath, rm, readdir, readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { skillReference } from '../src/skill-references.mjs';
import { councilSeats } from '../src/review-council.mjs';
import { councilSkillIds, roleSkill, skillAdvice } from '../src/role-skills.mjs';
import { specialistConsultant, specialistTeams, studioLeadership } from '../src/specialist-roster.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const roles = [...studioLeadership, ...specialistTeams.flatMap(t => [t.lead, ...t.specialists])];
const ids = [...roles.map(r => r.id), ...Object.values(councilSkillIds)];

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
    const {pin, steps, peerId, example} = roleSkill(roleId);
    assert.equal(pin.id, 'gamebrain-' + roleId);
    assert.ok(ids.includes(peerId) && peerId !== roleId);
    const dir = new URL(pin.id + '/', folder);
    assert.deepEqual(await readdir(dir), ['SKILL.md']);
    const document = (await readFile(new URL('SKILL.md',dir),'utf8')).replaceAll('\r\n','\n');
    assert.equal(createHash('sha256').update(document).digest('hex'),pin.sha256);
    const advice = skillAdvice(pin,roleId,true);
    assert.ok(advice.includes(steps[0]) && advice.includes(steps[1]) && !advice.includes(example));
    assert.ok(advice.length < 1200, roleId);
  }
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

test('a queued plan cannot substitute a different role, changed edition or content', () => {
  const {pin} = roleSkill('editor');
  assert.equal(skillAdvice(undefined,'editor'),''); // a previously created job
  for (const invalid of [null, {}, roleSkill('animator').pin, {...pin,version:'2.0.0'}, {...pin,sha256:'a'.repeat(64)}]) {
    assert.throws(() => skillAdvice(invalid,'editor'), /assigned Studio skill changed/u);
  }
  assert.throws(() => skillAdvice(pin,'producer-coordinator'),/assigned Studio skill/u);
  assert.equal(skillAdvice({...pin,steps:['Other instructions']},'editor'),skillAdvice(pin,'editor'));
});

test('each Studio conversation delivers its own skill through the real mission queue', async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(),'gamebrain-role-skills-')));
  const store = openStudio(':memory:');
  const {missions} = store;
  const requests = [];
  const backend = { provider: 'ollama', model: 'fixture:skills', async installedDigest(){return 'a'.repeat(64);},
    async complete({messages}) {
      requests.push(messages);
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
    assert.ok(system?.content.includes(skill.check),roleId);
    assert.deepEqual(all.filter(s=>system.content.includes(s.steps[0])).map(s=>s.roleId),[roleId]);
    assert.ok(!system.content.includes(skill.example));
    assert.equal(JSON.parse(user.content).question,message);
    assert.equal(requests.length,0);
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
    await skill.locator('.skill-source > summary').tap();
    await skill.locator('.skill-source details').first().locator('summary').tap();
    assert.match(await skill.innerText(), /camera-cinematography/u);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await skill.locator('a[href$="#skill-inputs"]').tap();
    await page.waitForURL(team+'video-prompt-specialist#skill-inputs');
    await skill.locator('#skill-inputs').waitFor();
    assert.ok(await skill.evaluate(el=>el.open));
    assert.deepEqual(external,[]);
    assert.deepEqual(store.missions.list(project),[]);
  });
