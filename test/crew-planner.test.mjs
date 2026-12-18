import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { crewPlanner } from '../src/crew-planner.mjs';
import { lineupFile, lineupLimit, readLineup } from '../src/crew-file.mjs';
import { guidedCrewLimit, handoffLeads } from '../src/creative-guide.mjs';
import { specialistTeams, studioLeadership } from '../src/specialist-roster.mjs';
import { lineups } from '../src/team-directory.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
const people=[...studioLeadership,...specialistTeams.flatMap(group=>[group.lead,...group.specialists])];
const roster=new Set(people.map(person=>person.id));
const leaders=new Set(handoffLeads.map(person=>person.id));
const read=bytes=>readLineup(bytes,roster,leaders,guidedCrewLimit);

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

test('the offline planner includes a fixed directory, two protected inline resources and no project client',async()=>{
  const [html,second]=await Promise.all([crewPlanner(),crewPlanner()]);
  assert.ok(html===second);
  assert.ok(Buffer.byteLength(html)<440000);
  assert.equal((html.match(/class="tr-method"/gu)??[]).length,people.length+3);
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
  assert.equal(await page.locator('[data-person]').count(),170);
  const skill=page.locator('[data-person="editor"] .tr-method');
  await at('query').fill('audition a cut');
  await skill.locator('summary').tap();
  assert.match(await skill.innerText(),/offset 7|Offset 7/u);
  assert.ok((await skill.innerText()).includes('Audio Mixer'));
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
  assert.equal(await at('contribute').innerText(),await page.locator('[data-person="score-composer"] p').textContent());
  assert.deepEqual(errors,[]);
  await page.reload();
  await at('compose').waitFor();
  assert.deepEqual(await order(),[]);
  await page.close();
});
