import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {creatorRoutes,makeGoalFinder} from '../src/workspace/creator-routes.mjs';
import {positivePitch} from '../src/workspace/screen.mjs';
import {startingTeams} from '../src/workspace/starting-teams.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import {directory} from '../src/workspace/directory.mjs';
import {specialistConsultant} from '../src/specialist-roster.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {studio} from './fixtures/scene-studio.mjs';

const routes=creatorRoutes(workflows);
const find=makeGoalFinder(routes,positivePitch);
const examples=[
  ['How can I find my first players?','audience'],
  ['Marketing from day one','audience'],
  ['How do I turn my photos into a world I can walk around?','places'],
  ['Make a playable movie','play'],
  ['Make an anime','animecut'],
  ['How can I record my own voice?','voice'],
  ['I want to make a game with my friends online','party'],
  ['Take an idea from my book and turn it into a game','adapt'],
  ['I have three photos of my house','places'],
  ['Make a playable MMORPG','mmo'],
  ['A huge online RPG with a living city','mmo'],
  ['How can I use Google Flow?','flow'],
  ['How do I use Project Genie?','genie'],
  ['Can I make a model with Tripo?','tripo'],
  ['I need captions for my film','titles'],
  ['Make a start screen for my game','opening'],['Animate a title for the film','openingMotion'],
  ['An animated title screen for my game','opening'],['Build a title sequence','openingMotion'],
  ['Stage a 3D feature animation','featurepose'],
  ['Generate a shot with Higgsfield','higgsfield'],
  ['Make transparent PNG icons','icons'],
  ['Make music with Google','music'],
  ['Make a trailer for Steam','trailer'],
  ['Where can I put my Blender models?','model'],
  ['I want to make an ad','ad'],
  ['How do I hire a crew?','studio'],
  ['I want a character who remembers me','return'],
  ['Make a game','first'],
  ['Compare two replies','replies'],
  ['Turn a short story into a film','adapt'],
  ['Can I start a book?','book'],
  ['How do I shoot a short film?','film'],
  ['Let me walk around a Gaussian splat','scan'],
  ['Try this in Three.js','three-js-specialist'],
  ['Build a level with UE5','unreal-specialist'],
  ['Create this game in Godot','godot-specialist'],
  ['Check my iOS build','ios-release-specialist'],
  ['Change the model for my crew','models'],
  ['Skip the cutscene and give control back','resume'],
  ['Make a cartoon without a trailer','toonacting'],
  ['Not an anime, but a stealth game','stealth']
];

test('match ordinary creator requests, exclusions and original team titles',()=>{
  for(const [question,key] of examples)assert.equal(find(question),key,question);
  for(const question of ['do not make a film','private typing goes nowhere','abstractly','', '👁️'])assert.equal(find(question),undefined,question);
  for(const team of startingTeams(workflows.values())){
    assert.equal(find(team.title),team.key,team.title);
    const route=routes[team.key];
    assert.ok(team.steps.includes(route.job),team.title);
    assert.ok(team.steps.some(key=>key==='@'+route.person||workflows.get(key)?.lead===route.person||
      workflows.get(key)?.jobs.some(([person])=>person===route.person)),team.title);
  }
  const {tools,people}=directory();
  for(const [key,{tool,person,job}] of Object.entries(routes)){
    assert.ok(Object.values(tools).flat().some(([path])=>path===tool),key+' '+tool);
    assert.ok(people.some(([id])=>id===person),key+' '+person);
    assert.ok(workflows.has(job),key+' '+job);
  }
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
async function open(t,library){
  const {chromium}=await import('playwright-core');
  const runner={validateTask(){},listAgents:async()=>[specialistConsultant]};
  const options={runner};
  if(library){
    const root=await mkdtemp(join(tmpdir(),'gb-find-'));
    t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
    options.libraryFiles=createLibraryFiles({sourceDirectory:join(root,'source'),storageDirectory:join(root,'storage')});
  }
  const {origin,p,accessKey,store}=await studio(t,options);
  const id=library?store.createProject({title:'Test shoot',description:'Private idea.',creator:'Owner',media:'game'}):p;
  const browser=await chromium.launch({executablePath:chrome});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:360,height:760}});
  await context.request.post(origin+'/studio/sign-in',{headers:{Origin:origin},form:{key:accessKey}});
  const base=origin+'/studio/projects/'+id;
  const page=await context.newPage();
  page.setDefaultTimeout(6500);
  const errors=[],requests=[];
  context.on('page',tab=>tab.on('pageerror',error=>errors.push(error.message)));
  page.on('pageerror',error=>errors.push(error.message));
  context.on('request',r=>requests.push([r.method(),r.url()]));
  await page.goto(base+'/workspace');
  const dialog=page.locator('.gb-project-finder');
  const search=dialog.getByRole('searchbox');
  return {page,base,context,dialog,search,errors,requests};
}

test('Find in project suggests only real local destinations and opens an editable team without the private text',
  {skip:!chrome},async t=>{
  const {page,context,dialog,search,base,requests,errors}=await open(t,true);
  await page.keyboard.press('Control+k');
  await dialog.getByRole('button',{name:'Adapt a book'}).click();
  const links=dialog.locator('.gb-start-link');
  assert.equal(await links.nth(1).evaluate(a=>a.href),base+'/workspace/lineups?make=adapt');
  for(const [tab,suffix] of [['People','team/screenwriter'],['Tools','story-lab'],['Workflows','workspace/lineups?make=adapt']]){
    await dialog.getByRole('button',{name:tab,exact:true}).click();
    assert.equal(await links.count(),1);
    assert.equal(await links.first().evaluate(a=>a.href),base+'/'+suffix);
  }
  await dialog.getByRole('button',{name:'All',exact:true}).click();
  for(const [question,key] of examples){
    await search.fill(question);
    const row=routes[key];
    const plan=row.team?'/workspace/lineups?make='+key:'/workspace?job='+row.job;
    assert.deepEqual(await links.evaluateAll(items=>items.map(item=>item.href)),[
      base+'/'+row.tool,base+plan,base+'/team/'+row.person
    ],question);
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth),question);
  }
  await search.fill('Turn a chapter into a film. PrivateWord </input>');
  const opened=context.waitForEvent('page');
  await links.nth(1).click();
  const tab=await opened;
  await tab.waitForLoadState('domcontentloaded');
  assert.equal(tab.url(),base+'/workspace/lineups?make=adapt');
  assert.equal(await tab.evaluate(()=>window.opener===null),true);
  await tab.getByText(/Take a page into film and play/u).first().waitFor({state:'attached'});
  assert.match(await tab.locator('main').innerText(),/Take a page into film and play/u);
  assert.doesNotMatch(await tab.locator('main').innerText(),/PrivateWord/u);
  assert.deepEqual(requests.filter(([method,url])=>method!=='GET'||!url.startsWith(new URL(base).origin+'/')||url.includes('PrivateWord')),[]);
  assert.deepEqual(errors,[]);
});

test('Guide offers the same plan, preserves local drafts and omits unavailable destinations',
  {skip:!chrome},async t=>{
  const {page,base,dialog,search,errors,requests}=await open(t,false);
  await page.locator('.gb-jump').click();
  for(const [query,missing] of [['Record my voice','record-voice'],['Make a multiplayer game','harbor']]){
    await search.fill(query);
    assert.equal(await dialog.locator('a[href*="'+missing+'"]').count(),0);
    assert.equal(await dialog.locator('.gb-start-link').count(),2);
  }
  await page.keyboard.press('Escape');
  await page.locator('.gb-coach').click();
  const guide=page.locator('.gb-tutor');
  await guide.locator('.gb-ask summary').click();
  const box=guide.getByRole('searchbox');
  const term='How can I make a playable movie? PrivatePrefix';
  await box.fill(term);
  const action=guide.locator('.gb-ask-route a');
  assert.equal(await action.first().evaluate(a=>a.href),base+'/content/playable-film');
  assert.equal(await action.last().evaluate(a=>a.href),base+'/workspace/lineups?make=play');
  assert.equal(await action.last().getAttribute('target'),'_blank');
  assert.equal(await action.last().getAttribute('rel'),'noopener');
  await guide.getByRole('button',{name:'Find people for this question'}).click();
  const specialist=guide.locator('.gb-specialist');
  assert.equal(await specialist.locator('select').inputValue(),'@playable-film-assembly-specialist');
  assert.equal(await specialist.locator('textarea').inputValue(),term);
  await box.fill('Hidden draft xyz');
  assert.equal(await action.count(),0);
  assert.equal(await specialist.locator('textarea').inputValue(),term);
  assert.deepEqual(requests.filter(([method,url])=>method!=='GET'||url.includes('Hidden')||url.includes('PrivatePrefix')),[]);
  assert.deepEqual(errors,[]);
});
