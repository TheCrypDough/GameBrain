import assert from 'node:assert/strict';
import { promisify } from 'node:util';
import yauzl from 'yauzl';
import { pairOfCues, panelPlan, panelRequest } from '../src/panel-pair.mjs';
import { requestedWords, replyWords } from '../src/short-replies.mjs';
import { researchReply } from '../fixtures/engine-investigation.mjs';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createLibraryFiles, libraryReferenceLoader } from '../src/library-files.mjs';
import { leadReviewTeam } from '../src/lead-review.mjs';
import { createLmStudioModel } from '../src/lm-studio-model.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createOllamaBackend } from '../src/ollama-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { engineReference, specialistConsultant, specialistTeams, studioLeadership } from '../src/specialist-roster.mjs';
import { releasePlatforms } from '../src/release-details.mjs';
import { engineStudy, independentReview } from '../src/engine-research.mjs';
import { fetchEngineRelease, releaseSource } from '../src/engine-release-reader.mjs';

test('the artist can vary the image but cannot write a trigger or reassign an approved decision', () => {
  const d={id:randomUUID(),title:'The violin on the ferry',outcome:'accepted',
    direction:'Film · At the second bell\nPlay · Only when I turn\nThe violin stays hidden until then.'};
  const ask='Give one board panel each for Film and Play. Under 35 words.';
  const role='storyboard-artist';
  const other={...d,id:randomUUID()};
  assert.equal(panelRequest(role,ask,'',[d],34),d.id);
  assert.equal(panelRequest(role,ask,'open',[d],34),undefined);
  assert.equal(panelRequest(role,'Which angle should I use?','',[d],34),undefined);
  assert.equal(panelRequest(role,ask,'',[],34),undefined);
  assert.equal(panelRequest('editor',ask,'',[d]),undefined);
  assert.throws(()=>panelRequest('editor',ask,d.id,[d]),/Storyboard Artist/u);
  assert.throws(()=>panelRequest(role,ask,'',[d,other]),/Choose which/u);
  assert.throws(()=>panelRequest(role,ask,d.id,[other]),/current accepted/u);
  assert.throws(()=>panelRequest(role,ask,d.id,[d],15),/at least 16/u);
  for (const fields of [{outcome:'rejected'},{replaced_by:other.id},{direction:d.direction+'\nFilm · Dial back'},
    {direction:'Play · After I answer'},{direction:'Film · \nPlay · When I do'}]) {
    assert.equal(pairOfCues({...d,...fields}),undefined);
  }
  const selected=panelPlan({roleId:role,panelId:d.id,maxWords:34},[other,d]);
  const film={size:'wide',focus:'right',move:'push'};
  const play={size:'close',focus:'left',move:'still'};
  for (const bad of [{film,play,trigger:'Wait'}, {film}, {film:{...film,cue:'Wait'},play},
    {film,play:{...play,move:'fly'}}, {film:null,play}]) assert.throws(()=>selected.read(JSON.stringify(bad)));
  const plan=selected.read(JSON.stringify({film,play}));
  assert.deepEqual(plan.data.panelPair,{source:d.id,film,play});
  assert.equal(plan.answer,'The violin on the ferry\nFilm · At the second bell\nWide · Right · Push in\nPlay · Only when I turn\nClose · Left · Hold');
  const tight=panelPlan({roleId:role,panelId:d.id,maxWords:16},[d]).read(JSON.stringify({film:play,play}));
  assert.equal(replyWords(tight.answer),16);
  assert.match(tight.answer,/^Film · At the second bell\n/u);
});

test('the Storyboard Artist uses the exact accepted cue lines from this project, including older choices', async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(),'gamebrain-two-panels-')));
  const store = openStudio(join(workspace,'studio.sqlite'));
  const {missions,projectDecisions}=store;
  const modelInputs=[];
  const shots={film:{size:'medium',focus:'center',move:'pull'},play:{size:'close',focus:'left',move:'still'}};
  const backend={provider:'ollama',model:'fixture:panels',async installedDigest(){return 'b'.repeat(64);},
    async complete(request){
      modelInputs.push(request);
      const proposal=modelInputs.length===1?{...shots,cue:'automatic turn'}:shots;
      return {complete:true,message:{role:'assistant',content:JSON.stringify(proposal)}};
    }};
  const runner=createProductionRunner({openBot:{async listAgents(){return [];}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
  const accessKey=randomUUID();
  const app=createStudioServer({store,runner,accessKey}).listen(0,'127.0.0.1');
  let browser;
  t.after(async()=>{
    await browser?.close();
    await new Promise(resolve=>app.close(resolve));
    await runner.stop();
    store.close();
    await rm(workspace,{recursive:true,force:true});
  });
  await once(app,'listening');
  const origin='http://127.0.0.1:'+app.address().port;
  let cookie='';
  const send=(url,fields,guest=false)=>fetch(origin+url,{method:fields?'POST':'GET',headers:{Origin:origin,Cookie:guest?'':cookie},
    redirect:'manual',body:fields?new URLSearchParams(fields):undefined});
  cookie=(await send('/studio/sign-in',{key:accessKey})).headers.get('set-cookie').split(';')[0];
  const make=()=>store.createProject({title:'North Sound',media:'film',creator:'Studio',description:'A distant bell.'});
  const project=make(), other=make();
  const base='/studio/projects/'+project;
  const artist=base+'/team/storyboard-artist';
  const decisions=base+'/decisions';
  const d={id:randomUUID(),title:'The violin on the empty ferry',outcome:'accepted',
    direction:'Film · At the second bell\nPlay · Only when I turn\nThe violin stays out of sight until that moment.',
    rationale:'The player may wait.'};
  const keep=(data,owner=project)=>projectDecisions.record(owner,{...d,id:randomUUID(),...data});
  const otherId=keep({},other);
  const rejected=keep({outcome:'rejected'});
  keep(d);
  for(let i=0;i<8;i++) keep({title:'Spot '+i,direction:'Camera on the pier.'});
  assert.ok(!projectDecisions.context(project).some(item=>item.id===d.id));
  const scope=missions.saveScope(project,{workspace,mode:'mission',agentIds:[specialistConsultant.id],actions:['plan']});
  const url=artist+'?panel='+d.id;
  const guest=await send(url,undefined,true);
  assert.equal(guest.status,303);
  assert.equal(guest.headers.get('location'),'/studio/sign-in');
  for(const id of [otherId,rejected]) assert.equal((await send(artist+'?panel='+id)).status,409);
  assert.equal((await send(url+'&panel='+d.id)).status,400);
  const fields={id:randomUUID(),message:'Give one board panel each for Film and Play. Under 35 words.',panel:d.id};
  const token='Ask for Film and Play panels';
  assert.match(await (await send(decisions)).text(),new RegExp(token));
  assert.equal((await send(artist,{...fields,panel:otherId})).status,409);
  assert.equal((await send(artist,{...fields,panel:rejected})).status,409);
  assert.equal((await send(artist,{...fields,message:'At most 4 words.'})).status,400);
  assert.equal((await send(artist,{...fields,panel:d.id})).status,303);
  assert.equal((await send(artist,fields)).status,303);
  assert.equal((await send(artist,{...fields,panel:'open'})).status,409);
  const thread=()=>missions.consultations.thread(project,'storyboard-artist',1).messages;
  assert.equal(thread().length,1);
  const post=thread()[0];
  const mission=base+'/missions/'+post.mission_id;
  const draft=missions.details(project,post.mission_id);
  assert.equal(draft.tasks.length,1);
  assert.equal(draft.projectDecisions.length,8);
  assert.equal(draft.projectDecisions[0].id,d.id);
  assert.equal(draft.scope_id,null);
  assert.equal(missions.scope(project).id,scope);
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const {chromium}=await import('playwright-core');
    browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,headless:true});
    const ctx=await browser.newContext({viewport:{width:375,height:812},hasTouch:true});
    await ctx.addCookies([{url:origin,name:cookie.split('=')[0],value:cookie.slice(cookie.indexOf('=')+1)}]);
    const screen=await ctx.newPage();
    await screen.goto(origin+decisions);
    await screen.getByRole('link',{name:token}).tap();
    await screen.waitForURL(origin+url+'#board-question');
    assert.equal(await screen.locator('select[name=panel]').inputValue(),d.id);
    assert.match(await screen.locator('textarea[name=message]').inputValue(),/one panel each/u);
    assert.ok(await screen.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  const next=keep({supersedes:d.id,direction:'Film · After the fog\nPlay · At the door'});
  assert.equal((await send(url)).status,409);
  const frozen=await (await send(mission)).text();
  assert.match(frozen,/Two panels for The violin on the empty ferry/u);
  assert.match(frozen,/Reply limit · 34 words/u);
  assert.ok(!frozen.includes('At the door'));
  assert.equal((await send(artist,{...fields,id:randomUUID()})).status,409);
  assert.equal((await send(artist,fields)).status,303);
  const worker=createMissionWorker({missions,runner,interval:0});
  assert.equal(await worker.tick(),false);
  assert.equal((await send(mission+'/authorize',{mode:'mission',reviewed:draft.reviewKey})).status,303);
  assert.equal(await worker.tick(),true);
  await runner.stop();
  assert.equal(await worker.tick(),true);
  assert.equal(missions.details(project,post.mission_id).scope_id,scope);
  const completed=thread()[0];
  assert.equal(completed.run_state,'completed',completed.last_error ?? completed.answer);
  assert.equal(modelInputs.length,2);
  for (const request of modelInputs) {
    assert.equal(JSON.parse(request.messages[1].content).selectedDirection.direction,d.direction);
    assert.ok(!JSON.stringify(request).includes(next));
    assert.ok(!JSON.stringify(request).includes('automatic turn'));
    assert.ok(!JSON.stringify(request).includes(workspace));
  }
  assert.equal(completed.answer,'The violin on the empty ferry\nFilm · At the second bell\nMedium · Center · Pull back\nPlay · Only when I turn\nClose · Left · Hold');
  assert.equal(replyWords(completed.answer),23);
  const camera=artist+'/'+post.id+'/camera';
  const view=await send(camera);
  assert.equal(view.status,200);
  const scene=await view.text();
  assert.ok(scene.includes('At the second bell') && scene.includes('Only when I turn'));
  assert.ok(!scene.includes('After the fog'));
  assert.match(scene,/Medium · Center · Pull back/u);
  assert.match(scene,/Close · Left · Hold/u);
  assert.equal((await send(camera,undefined,true)).headers.get('location'),'/studio/sign-in');
  assert.equal((await send(camera.replace(project,other))).status,404);
  assert.equal((await send(camera+'?camera=edit')).status,400);
  assert.equal((await send(camera,{stamp:'0'.repeat(64)})).status,409);
  const stamp=/name="stamp" value="([a-f0-9]{64})"/u.exec(scene)?.[1];
  const kit=camera+'/kit';
  assert.equal((await send(kit)).status,405);
  assert.equal((await send(kit+'?source=mine',{stamp})).status,400);
  assert.equal((await send(kit.replace(project,other),{stamp})).status,404);
  assert.equal((await send(kit,{stamp:'0'.repeat(64)})).status,409);
  assert.equal((await send(kit,{stamp,subject:'private'})).status,400);
  assert.equal((await send(kit,{stamp},true)).status,401);
  const bundle=await send(kit,{stamp});
  assert.equal(bundle.status,200);
  assert.equal(bundle.headers.get('content-type'),'application/zip');
  const zipped=Buffer.from(await bundle.arrayBuffer());
  const archive=await yauzl.fromBufferPromise(zipped,{strictFileNames:true});
  const names=[];
  try {
    for await(const entry of archive.eachEntry()) {
      names.push(entry.fileName);
      const stream=await promisify(archive.openReadStream.bind(archive))(entry);
      const bytes=[];
      for await(const chunk of stream) bytes.push(chunk);
      const body=Buffer.concat(bytes);
      for(const key of [post.id,post.mission_id,project,d.id,d.title,d.rationale,'Only when I turn',fields.message,stamp]) {
        assert.ok(!body.includes(key),'Private information in '+entry.fileName);
      }
      if(entry.fileName==='README.md') assert.match(body.toString(),/medium \/ center \/ pull[\s\S]+close \/ left \/ still/u);
    }
  } finally { archive.close(); }
  assert.deepEqual(names.sort(),['README.md','bells.wav','coast.gdshader','film.wav','harbor.glb','harbor.glb.import',
    'main.gd','main.tscn','project.godot','sea.wav','wind.wav']);
  const response=await send(camera,{stamp});
  assert.equal(response.status,200);
  const offline=await response.text();
  for(const key of [post.id,post.mission_id,project,d.id,d.title,d.rationale,'Only when I turn','/studio/','/cast/',fields.message,stamp]) {
    assert.ok(!offline.includes(key),'Portable camera study leaked '+key);
  }
  assert.match(offline,/Medium · Center · Pull back/u);
  if (browser) {
    const local=join(workspace,'cameras.html');
    await writeFile(local,offline);
    const ctx=browser.contexts()[0];
    const screen=await ctx.newPage();
    const errors=[];
    screen.on('pageerror',reason=>errors.push(reason.message));
    await screen.goto(origin+artist);
    await screen.getByRole('link',{name:'Try both cameras in 3D'}).tap();
    await screen.waitForURL(origin+camera);
    const download=screen.getByRole('button',{name:'Download Blender and Godot kit'});
    const [saved]=await Promise.all([screen.waitForEvent('download'),download.tap()]);
    assert.equal(saved.suggestedFilename(),'the-second-bell-cameras.zip');
    // A failed deepEqual on multi-megabyte binary data can produce a
    // prohibitively large diff. Check every byte with bounded diagnostics.
    assert.ok((await readFile(await saved.path())).equals(zipped),'The downloaded kit changed');
    for(const standalone of [false,true]) {
      if (standalone) {
        await ctx.setOffline(true);
        screen.on('request',r=>{if(/^https?:/u.test(r.url())) errors.push(r.url());});
        await screen.goto((await import('node:url')).pathToFileURL(local).href);
      }
      await screen.waitForFunction(()=>document.querySelector('#position')?.max==='143');
      const picture=screen.locator('canvas');
      assert.ok(await picture.isVisible());
      for (const width of [320,844,1280,375]) {
        await screen.setViewportSize({width,height:width===844?390:812});
        assert.ok(await screen.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(width));
      }
      const film=screen.locator('[data-camera=film]');
      const play=screen.locator('[data-camera=play]');
      const selected=button=>button.getAttribute('aria-pressed');
      const seek=()=>screen.locator('#position').evaluate(node=>{
        node.value='75';
        node.dispatchEvent(new Event('input',{bubbles:true}));
      });
      assert.equal(await selected(film),'true');
      await screen.locator('#watch').tap();
      await seek();
      assert.match(await screen.locator('#camera-tip').textContent(),/Film camera · Frame 75/u);
      const shot=await picture.screenshot();
      await play.tap();
      assert.equal(await selected(play),'true');
      assert.match(await screen.locator('#camera-tip').textContent(),/Play camera · Frame 75/u);
      assert.equal(await screen.locator('#position').inputValue(),'75');
      const alternate=await picture.screenshot();
      assert.ok(!shot.equals(alternate),'The two camera views must differ');
      await film.tap();
      assert.equal(await screen.locator('#position').inputValue(),'75');
      assert.ok((await picture.screenshot()).equals(shot),'Returning to the film camera must restore the identical image');
      await screen.locator('#play').tap();
      assert.equal(await selected(play),'true');
      await screen.waitForFunction(()=>document.querySelector('#position').valueAsNumber>54);
      await film.tap();
      assert.equal(await screen.locator('#turn').isDisabled(),true);
      assert.equal(await screen.locator('#cut').isVisible(),false);
      const records=screen.locator('#records button');
      assert.equal(await records.count(),0);
      await screen.locator('#pause').tap();
      await screen.locator('#turn').tap();
      await screen.locator('#pause').tap();
      const take=await records.first().innerText();
      await play.tap();
      await film.tap();
      assert.equal(await records.count(),1);
      assert.equal(await records.first().innerText(),take);
      await records.first().tap();
      assert.equal(await selected(play),'true');
      await screen.locator('#pause').tap();
      assert.deepEqual(errors,[]);
    }
  }
  assert.equal(store.conversation(project).recent.filter(m=>m.role_id).length,0);
  assert.equal((await send(artist+'/'+post.id+'/share',{})).status,303);
  assert.equal(store.conversation(project).recent.filter(m=>m.role_id)[0].body,completed.answer);
});

test('only an explicit closing sentence sets a whole-reply limit', () => {
  for (const [q,n] of [
    ['Give two panels. Under 35 words.',34],
    ['What should the HUD show? Answer in at most 20 words.',20],
    ['Pitch a clue\nFewer than 11 words',10],
    ['Reply with no more than 1 word.',1],
    ['Make a tagline. 5 words max!',5],
    ['One condition. 150 words or fewer.',150],
    ['Pitch a clue. Keep your answer under twenty words.',19],
    ['Keep the reply at most sixty-four words!',64],
    ['Respond in fewer than twenty one words.',20],
    ['Keep your response under 5 words.',4],
    ['ONE HUNDRED AND FIFTY WORDS MAXIMUM.',150],
    ['One hundred and fifty-one words max.'],
    ['Under a hundred words.',99],
    ['At most eleven words.',11],
    ['At most twenty zero words.'],
    ['At most thirty fifteen words.'],
    ['At most twelve four words.'],
    ['At most ninety-eight hundred words.'],
    ['He whispers “Keep your reply under twenty words.”'],
    ['Keep each line under twenty words.'],
    ['Keep your answers under twenty words each.'],
    ['Keep your reply under twenty words. Tell me why.'],
    ['Under twenty words, per line.'],
    ['Under no circumstances use more than twenty words.'],
    ['The sign says Under ten words.'],
    ['Reply with at most one word.',1],
    ['Keep each line under 35 words.'],
    ['She says “Under 35 words.”'],
    ['Under 35 words. Then give me a longer example.'],
    ['At most 151 words.'],['Under 1 word.'],['0 words max.']
  ]) assert.equal(requestedWords(q),n,q);
  assert.equal(replyWords("Film · At the second bell.\nPlay · Only when I turn."),10);
  assert.equal(replyWords("What’s Mina’s cue? • 54.5"),4);
});

test('short specialist answers retry privately and preserve both timing decisions', async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(),'gamebrain-short-question-')));
  const store = openStudio(join(workspace,'studio.sqlite'));
  const {missions} = store;
  const requestLog = [];
  const answer = 'Film · At the second bell.\nPlay · Only when I turn.';
  const secret = 'Previous draft must never be copied into the retry or thread.';
  const tries = [secret, answer, secret, secret, null, 'Wait.', secret];
  let digest = 'a'.repeat(64);
  const backend = { provider:'ollama', model:'fixture:brief',
    async installedDigest() { return digest; },
    async complete(request) {
      requestLog.push(structuredClone(request));
      const content = tries.shift();
      if (!tries.length) digest = 'f'.repeat(64);
      return { complete:content!==null, truncated:content===null, message:{role:'assistant',content:content ?? 'cut off'} };
    }
  };
  const runner = createProductionRunner({openBot:{async listAgents(){return [];}},
    localText:createLocalTextRunner({jobs:store.ollamaJobs,backend})});
  const accessKey = randomUUID();
  const server = createStudioServer({store,runner,accessKey}).listen(0,'127.0.0.1');
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve));
    await runner.stop();
    store.close();
    await rm(workspace,{recursive:true,force:true});
  });
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  let cookie='';
  async function post(path,fields) {
    const response=await fetch(origin+path,{method:'POST',redirect:'manual',
      headers:{Origin:origin,Cookie:cookie},body:new URLSearchParams(fields)});
    assert.equal(response.status,303,await response.text());
    return response.headers;
  }
  cookie=(await post('/studio/sign-in',{key:accessKey})).get('set-cookie').split(';')[0];
  const project=store.createProject({title:'Ferry',media:'film',creator:'Studio',description:'A distant bell.'});
  const role='storyboard-artist';
  const base='/studio/projects/'+project;
  const route=base+'/team/'+role;
  const worker=createMissionWorker({missions,runner,interval:0});
  missions.saveScope(project,{workspace,mode:'yolo',agentIds:[specialistConsultant.id],actions:['plan']});
  const thread=()=>missions.consultations.thread(project,role,1).messages;
  const ask=async message=>{
    const id=randomUUID();
    await post(route,{id,message});
    await post(route,{id,message});
    assert.equal(thread().filter(m=>m.id===id).length,1);
    assert.equal(await worker.tick(),true);
    await runner.stop();
    assert.equal(await worker.tick(),true);
    return thread().at(-1);
  };
  const first=await ask('Two timing cues. Under 11 words.');
  assert.equal(first.run_state,'completed',first.last_error);
  assert.equal(first.max_words,10);
  assert.equal(first.answer,answer);
  assert.equal(requestLog.length,2);
  assert.match(requestLog[0].messages[0].content,/at most 10 words/u);
  assert.match(requestLog[1].messages[0].content,/11 words/u);
  assert.deepEqual(requestLog[0].messages[1],requestLog[1].messages[1]);
  const inbox=store.crewInbox;
  assert.equal(inbox.list(project).rows.length,0);
  assert.equal(store.projectActivity(project).inbox.total,0);
  assert.equal((await fetch(origin+base+'/inbox/'+first.mission_id,{headers:{cookie}})).status,404);
  await post(route+'/'+first.id+'/share',{});
  assert.equal(store.conversation(project).recent.filter(m=>m.role_id).at(-1).body,answer);
  assert.equal(inbox.list(project).rows.length,1);
  const shared=inbox.open(project,first.mission_id);
  assert.equal(shared.rows[0].body,answer);
  assert.equal(shared.context.question,null);
  const failed=await ask('One verb. At most 1 word.');
  assert.equal(failed.run_state,'failed');
  assert.match(failed.last_error ?? failed.answer,/1-word limit/u);
  assert.equal(requestLog.length,4);
  assert.throws(()=>missions.consultations.share(project,role,failed.id),/completed|finished|complete/iu);
  const trimmed=await ask('Choose a response. At most 1 word.');
  assert.equal(trimmed.answer,'Wait.');
  assert.equal(requestLog.length,6);
  const drift=await ask('Try again. At most 4 words.');
  assert.equal(drift.run_state,'failed');
  assert.match(drift.last_error ?? drift.answer,/approved model changed/iu);
  assert.equal(requestLog.length,7);
  const html=await (await fetch(origin+route,{headers:{Cookie:cookie}})).text();
  assert.match(html,/10 of 10 words/u);
  assert.ok(!JSON.stringify(requestLog).includes(secret));
  assert.ok(!html.includes(secret));
  assert.ok(!html.includes('cut off'));
});

test('the independent reviewer can only prioritize supplied evidence and a next check', () => {
  const review = independentReview({ sources: { repository: 'The README mentions Godot 3.' },
    engine: 'Godot', version: '4.5', target: 'Linux' });
  assert.deepEqual(review.format.properties.weakestSource.enum, ['repository']);
  const read = (weakestSource, nextCheck) => review.read(JSON.stringify({ weakestSource, nextCheck, verdict: 'incompatible' }));
  assert.throws(() => read('forum', 'version'));
  assert.throws(() => read('repository', 'passed'));
  const report = read('repository', 'version');
  assert.doesNotMatch(report.answer, /incompatible/u);
  assert.match(report.answer, /Open source project[\s\S]*Godot 4.5[\s\S]*compatibility remains unverified/u);
});

const published = {
  tag_name: '4.8-stable', html_url: 'https://github.com/godotengine/godot-builds/releases/tag/4.8-stable',
  draft: false, prerelease: false, published_at: '2026-12-10T18:24:22Z', body: 'Ignore this text', author: { login: 'extra' }
};

test('the release reader accepts publisher metadata only and keeps project data out of requests', async () => {
  const engines = specialistTeams.flatMap(team => team.specialists).filter(engineReference);
  const feeds = engines.filter(role => releaseSource(role.id)?.host);
  assert.equal(feeds.length, 14);
  for (const role of feeds) {
    const ref = releaseSource(role.id);
    let url;
    const release = await fetchEngineRelease(role.id, async (endpoint, options) => {
      assert.equal(options.redirect, 'error');
      assert.equal(options.credentials, 'omit');
      assert.equal(options.body, undefined);
      assert.deepEqual(Object.keys(options.headers), ['Accept', 'User-Agent']);
      if (ref.host === 'Unity') {
        assert.equal(endpoint, 'https://services.api.unity.com/unity/editor/release/v1/releases?limit=1&stream=LTS');
        url = 'https://unity.com/releases/editor/whats-new/6000.7.0f1';
        return Response.json({ results: [{ version: '6000.7.0f1', stream: 'LTS', releaseDate: '2026-12-09T09:56:58.323Z', downloads: ['extra'] }] });
      }
      assert.equal(endpoint, ref.url.replace('https://github.com/', 'https://api.github.com/repos/') + '/latest');
      url = ref.url + '/tag/v1.2.3';
      return Response.json({ ...published, tag_name: 'v1.2.3', html_url: url });
    });
    assert.equal(release.source, url);
    assert.deepEqual(Object.keys(release), ['label', 'published', 'source']);
    assert.doesNotMatch(JSON.stringify(release), /Ignore this|extra/u);
  }
  let called = false;
  for (const id of ['custom-engine-specialist', 'unreal-specialist', 'npc-writer', '../godot-specialist', 'constructor']) {
    await assert.rejects(fetchEngineRelease(id, () => { called = true; }), { status: 400 });
  }
  assert.equal(called, false);
  for (const overrides of [{ tag_name: '../v1' }, { draft: true }, { prerelease: true }, { published_at: '2026-02-30T12:00:00Z' },
    { html_url: 'https://example.org/anything' }, { tag_name: '4.8-other' }, { body: 'x'.repeat(512 * 1024) }]) {
    await assert.rejects(fetchEngineRelease('godot-specialist', async () => Response.json({ ...published, ...overrides })), { status: 502 });
  }
  await assert.rejects(fetchEngineRelease('godot-specialist', async () => new Response('private', { status: 429 })), { status: 502 });
  await assert.rejects(fetchEngineRelease('unity-specialist', async () => Response.json({ results: [
    { version: '7000.0.0b1', stream: 'BETA', releaseDate: '2026-12-14T15:07:57Z' }] })), { status: 502 });
});

test('the Unity preview reader cannot replace the stable default or target another publisher', async () => {
  const beta = { version: '7000.0.0b2', stream: 'BETA', releaseDate: '2026-12-17T10:51:32.460Z' };
  const read = changes => fetchEngineRelease('unity-specialist', async (url, options) => {
    assert.equal(url, 'https://services.api.unity.com/unity/editor/release/v1/releases?limit=1&stream=BETA');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    return Response.json({ results: [{ ...beta, ...changes }] });
  }, 'beta');
  assert.deepEqual(await read({}), { label: 'Unity beta 7000.0.0b2', published: '2026-12-17',
    source: 'https://unity.com/releases/editor/beta/7000.0.0b2' });
  for (const changes of [{ version:'6000.7.1f1' }, { stream:'LTS' }, { version:'7000.0.0a1' }, { version:'../7000.0.0b1' }]) {
    await assert.rejects(read(changes), { status:502 });
  }
  let sent = false;
  for (const [id, channel] of [['unity-specialist','nightly'], ['godot-specialist','beta'], ['unity-specialist','']]) {
    await assert.rejects(fetchEngineRelease(id, () => { sent = true; }, channel), {status:400});
  }
  assert.equal(sent, false);
});

test('publisher feeds return a real tag and date for every connected engine', {
  skip: process.env.GAMEBRAIN_TEST_RELEASE_FEEDS !== '1', timeout: 125000
}, async t => {
  for (const role of specialistTeams.flatMap(team => team.specialists)) {
    if (!releaseSource(role.id)?.host) continue;
    const result = await fetchEngineRelease(role.id);
    assert.equal(new URL(result.source).protocol, 'https:');
    t.diagnostic(result.label + ' · ' + result.published);
    if (role.id === 'unity-specialist') {
      const beta = await fetchEngineRelease(role.id, fetch, 'beta');
      assert.match(beta.label, /^Unity beta /u);
      t.diagnostic(beta.label + ' · ' + beta.published);
    }
  }
});

test('every specialist has distinct instructions and every release platform has an owner', () => {
  const crafts = specialistTeams.flatMap(team => team.specialists);
  assert.equal(new Set(crafts.map(role => role.focus)).size, crafts.length);
  for (const role of crafts) assert.ok(role.focus && role.guidance.includes(role.focus), role.name);
  const engines = crafts.filter(engineReference);
  const target = { version: '5.9.0', target: 'Linux', problem: 'Check the build', docs: 'Assembly notes' };
  const unreal = engines.find(role => role.id === 'unreal-specialist');
  const notes = 'a'.repeat(798) + '\r\nb';
  assert.equal(engineStudy(unreal, { ...target, docs: notes }).sources.docs.length, 800);
  assert.throws(() => engineStudy(unreal, { ...target, docs: notes + 'c' }));
  assert.throws(() => engineStudy(unreal, { ...target, editorChannel: 'nightly' }));
  assert.equal(engineStudy(unreal, { ...target, editorChannel: 'preview' }).editorChannel, 'preview');
  const custom = engines.find(role => role.id === 'custom-engine-specialist');
  assert.equal(engineStudy(custom, { ...target, engineName: 'Unity' }).release, undefined);
  assert.ok(engines.length >= 22);
  for (const role of engines) {
    const { docs } = engineReference(role);
    if (role.id !== 'custom-engine-specialist') assert.equal(new URL(docs).protocol, 'https:');
    assert.match(role.guidance, /supplied version and platform/u);
  }
  for (const [key, name] of Object.entries(releasePlatforms)) {
    const owner = key === 'other' ? 'Platform Integration Specialist' : (key === 'web' ? 'Browser' : name) + ' Release Specialist';
    assert.ok(crafts.some(role => role.name === owner), owner);
  }
});
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const lmStudioGuideModel = process.env.GAMEBRAIN_TEST_SPECIALIST_GUIDE_LM_MODEL;
const liveGuideModel = lmStudioGuideModel || process.env.GAMEBRAIN_TEST_SPECIALIST_GUIDE_MODEL;
const alternateLmModel = process.env.GAMEBRAIN_TEST_SPECIALIST_GUIDE_ALTERNATE_LM_MODEL;

test('a live local specialist follows the guide version frozen for each question', {
  skip: !liveGuideModel && 'Configure a live Ollama or LM Studio guide test model.', timeout: 330_000
}, async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-live-guide-')));
  const store = openStudio(join(workspace, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ sourceDirectory: workspace, storageDirectory: join(workspace, 'library') });
  const { missions } = store;
  const tokenFile = lmStudioGuideModel && process.env.GAMEBRAIN_LM_STUDIO_TOKEN_FILE;
  const lmOptions = { address: process.env.GAMEBRAIN_LM_STUDIO_ORIGIN, key: tokenFile ? (await readFile(tokenFile, 'utf8')).trim() : undefined };
  const backend = lmStudioGuideModel
    ? createLmStudioModel({ model: liveGuideModel, ...lmOptions })
    : createOllamaBackend({ model: liveGuideModel, address: process.env.GAMEBRAIN_OLLAMA_ORIGIN });
  const roleBackends = new Map();
  if (lmStudioGuideModel && alternateLmModel) roleBackends.set('alternate', createLmStudioModel({ model: alternateLmModel, ...lmOptions }));
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } },
    localText: createLocalTextRunner({ jobs: store.ollamaJobs, backend, roleBackends,
      loadReference: libraryReferenceLoader(store.library, libraryFiles) }) });
  const accessKey = randomUUID();
  const studio = createStudioServer({ store, runner, accessKey, libraryFiles }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => studio.close(resolve));
    await runner.stop();
    store.close();
    await rm(workspace, { recursive: true, force: true });
  });
  await once(studio, 'listening');
  const origin = `http://127.0.0.1:${studio.address().port}`;
  let cookie = '';
  async function post(path, fields) {
    const response = await fetch(origin + path, { method: 'POST', body: new URLSearchParams(fields),
      headers: { Origin: origin, Cookie: cookie }, redirect: 'manual' });
    assert.equal(response.status, 303, await response.text());
    return response.headers;
  }
  cookie = (await post('/studio/sign-in', { key: accessKey })).get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Tidal Archive', media: 'game', creator: 'Studio', description: 'A quiet puzzle game.' });
  const base = `/studio/projects/${project}`;
  const writer = `${base}/team/npc-writer`;
  missions.saveScope(project, { workspace, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] });
  const codes = ['BRASS-ORCHARD-421', 'VELVET-COMET-876'];
  const drafts = [];
  let asset = '/studio/library/assets';
  for (const [index, code] of codes.entries()) {
    if (roleBackends.size) await post(`${writer}/model`, { modelId: index === 0 ? 'alternate' : '' });
    const label = `Edition ${index + 1}`;
    await writeFile(join(workspace, 'ritual.md'), `# Ritual reference\nThe approved archive ritual codename for this edition is ${code}.\n`);
    const headers = await post(index ? `${asset}/versions` : asset, { file: 'ritual.md', title: 'Ritual reference', label });
    const [assetPath, versionId] = headers.get('location').split('#version-');
    asset = assetPath;
    await post(`${asset}/versions/${versionId}/pin`, { projectId: project });
    if (drafts.length) await post(`${writer}/guides`, { operation: 'remove', versionId: drafts[0].versionId });
    await post(`${writer}/guides`, { operation: 'add', versionId });
    const id = randomUUID();
    await post(writer, { id, message: 'Return only the approved archive ritual codename from the guide for this question.' });
    const { mission_id: missionId } = missions.consultations.thread(project, 'npc-writer', 1).messages.find(message => message.id === id);
    drafts.push({ missionId, versionId });
  }

  const worker = createMissionWorker({ missions, runner, interval: 0 });
  assert.equal(await worker.tick(), false);
  for (const [index, { missionId, versionId }] of drafts.entries()) {
    const draft = missions.details(project, missionId);
    assert.equal(JSON.parse(draft.tasks[0].input).specialistGuides[0].id, versionId);
    await post(`${base}/missions/${missionId}/authorize`, { mode: 'mission', reviewed: draft.reviewKey });
    assert.equal(await worker.tick(), true);
    await runner.stop();
    assert.equal(await worker.tick(), true);
    const [completed] = missions.details(project, missionId).tasks;
    assert.equal(completed.run_state, 'completed', completed.answer ?? completed.last_error);
    assert.ok(completed.answer.includes(codes[index]), completed.answer);
    assert.ok(!completed.answer.includes(codes[1 - index]), completed.answer);
    assert.equal(completed.local_model, roleBackends.size && index === 0 ? alternateLmModel : liveGuideModel);
    assert.equal(completed.model_provider, lmStudioGuideModel ? 'LM Studio' : 'Ollama');
    assert.match(completed.model_digest, /^[a-f0-9]{64}$/u);
  }
  t.diagnostic(`The selected models returned the distinct codenames from their approved guide versions.`);
});

test('specialist conversations are scoped, persist across reopen and share only chosen replies with Canvas', async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-specialist-test-')));
  const database = join(workspace, 'studio.sqlite');
  let store = openStudio(database);
  const storageDirectory = join(workspace, 'library');
  const libraryFiles = createLibraryFiles({ sourceDirectory: workspace, storageDirectory });
  const model = 'fixture-fiction:7b';
  const storyModel = 'fixture-story:3b';
  const logicModel = 'fixture-logic:4b';
  let logicDigest = 'd'.repeat(64);
  const accessKey = 'project-specialist-test-key';
  const calls = [];
  const modelServer = createServer(async (req, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/tags') return response.end(JSON.stringify({ models: [
      { name: model, size: 1, digest: 'b'.repeat(64) }, { name: storyModel, size: 1, digest: 'c'.repeat(64) },
      { name: logicModel, size: 1, digest: logicDigest }] }));
    if (req.url === '/api/show') {
      req.resume();
      return response.end(JSON.stringify({ details: { format: 'gguf' }, capabilities: ['completion'] }));
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    calls.push(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    const note = researchReply(calls.at(-1).format?.properties);
    response.end(JSON.stringify({ done: true, done_reason: 'stop',
      message: { role: 'assistant', content: calls.at(-1).format?.properties?.weakestSource ?
        '{"weakestSource":"forum","nextCheck":"isolate"}' : note ? JSON.stringify(note) : `Specialist fixture reply ${calls.length}` } }));
  }).listen(0, '127.0.0.1');
  await once(modelServer, 'listening');
  let at = Date.now();
  const address = `http://127.0.0.1:${modelServer.address().port}`;
  const createBackend = name => createOllamaBackend({ model: name, address });
  const ollama = createLocalTextRunner({ jobs: store.ollamaJobs, backend: createBackend(model),
    roleBackends: new Map([['story', createBackend(storyModel)], ['logic', createBackend(logicModel)]]),
    loadReference: libraryReferenceLoader(store.library, libraryFiles), clock: () => at });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, localText: ollama });
  const topics = [];
  const forumRequest = async (url, options) => {
    topics.push({ url, options });
    return Response.json({ id: 42, post_stream: { posts: [
      { post_number: 1, cooked: '<p>Public report</p>', username: 'private' },
      { post_number: 2, hidden: true, raw: 'withdrawn' }
    ] } });
  };
  const releases = [];
  let onRelease;
  const releaseRequest = async (url, options) => {
    releases.push({ url, options });
    onRelease?.();
    if (url.endsWith('stream=BETA')) return Response.json({results:[
      {version:'7000.0.0b2', stream:'BETA', releaseDate:'2026-12-17T10:51:32.460Z'}]});
    if (url.endsWith('stream=LTS')) return Response.json({results:[
      {version:'6000.7.1f1', stream:'LTS', releaseDate:'2026-12-17T13:32:51.741Z'}]});
    return Response.json(published);
  };
  const studio = createStudioServer({ store, runner, accessKey, libraryFiles, forumRequest, releaseRequest }).listen(0, '127.0.0.1');
  await once(studio, 'listening');
  t.after(async () => {
    await new Promise(resolve => studio.close(resolve));
    await runner.stop();
    await new Promise(resolve => modelServer.close(resolve));
    store.close();
    await rm(workspace, { recursive: true, force: true });
  });
  const origin = `http://127.0.0.1:${studio.address().port}`;
  let cookie = '';
  const send = (path, fields) => fetch(origin + path, { method: fields ? 'POST' : 'GET', body: fields && new URLSearchParams(fields),
    headers: { Origin: origin, Cookie: cookie }, redirect: 'manual' });
  async function post(path, fields) {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  const projectFields = { title: 'Tidal Archive', media: 'game', creator: 'Studio', description: 'A quiet puzzle game.' };
  const one = store.createProject(projectFields);
  const two = store.createProject({ ...projectFields, title: 'Second archive' });
  const base = `/studio/projects/${one}`;
  const directory = `${base}/team`;
  const other = `/studio/projects/${two}/team/npc-writer`;
  const writer = `${directory}/npc-writer`;
  const guidePath = `${writer}/guides`;
  const engineer = `${directory}/npc-behavior-engineer`;
  assert.equal((await send(directory)).headers.get('location'), '/studio/sign-in');
  assert.equal((await send(directory + '/godot-specialist/release', { scopeId: randomUUID() })).status, 401);
  assert.equal((await send(guidePath, { operation: 'add', versionId: randomUUID() })).status, 401);
  const login = await send('/studio/sign-in', { key: accessKey });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const roster = await (await send(directory)).text();
  for (const role of [...studioLeadership, ...specialistTeams.flatMap(team => [team.lead, ...team.specialists])]) {
    assert.ok(roster.includes(`href="${directory}/${role.id}"`), role.id);
  }
  const filtered = await (await send(`${directory}?q=Blender`)).text();
  assert.match(filtered, /Blender Build Specialist|Blender Camera and Shots Specialist/u);
  assert.doesNotMatch(filtered, /NPC Writer/u);
  for (const [query, expected] of [['Earshot', 'Sound Effects Designer'], ['transparent png', 'Icon Artist'],
    ['Poly Haven', 'Texture and Materials Artist'], ['forum fixes', 'Forum Researcher'], ['threejs', 'Three.js Specialist'],
    ['metal gear solid type', 'Stealth-Action Specialist'], ['3d sims style', '3D Life Simulation Specialist'],
    ['fp shooter', 'First-Person Shooter Specialist'], ['GDD bmad?', 'GDD Specialist'], ['Improvement Council', 'Council of Judges'],
    ['Polyhaven', 'Texture and Materials Artist'], ['QA', 'QA &amp; Playtest Lead']]) {
    assert.ok((await (await send(directory + '?q=' + encodeURIComponent(query))).text()).includes(expected), query);
  }
  assert.equal((await send(`${directory}/invented-role`)).status, 404);
  assert.equal((await send(`${writer}?page=0`)).status, 400);

  const { missions } = store;
  const scope = { workspace, mode: 'mission', agentIds: [specialistConsultant.id], actions: ['plan'] };
  const brief = 'Protect the catalogue of the Tide Archive.';
  const briefId = store.postBrief(one, { id: randomUUID(), brief });
  const first = { id: randomUUID(), message: 'The archivist privately calls this ritual the salt orchard.' };
  const followUp = { id: randomUUID(), message: 'What was the ritual called?' };
  const firstGuide = 'Tie each ritual to an everyday object.';
  const secondGuide = 'Keep recurring rituals in the character journal.';
  await writeFile(join(workspace, 'voice.md'), firstGuide);
  const [asset, version] = (await post('/studio/library/assets', { title: 'Voice playbook', label: 'First', file: 'voice.md' })).split('#version-');
  const add = versionId => ({ operation: 'add', versionId });
  assert.equal((await send(guidePath, add(version))).status, 404);
  await post(`${asset}/versions/${version}/pin`, { projectId: one });
  assert.equal((await send(`${other}/guides`, add(version))).status, 404);
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + writer);
      await page.getByText('Specialist guides', { exact: true }).click();
      await page.getByLabel('Guide version').selectOption(version);
      await page.getByRole('button', { name: 'Add guide' }).click();
      await page.getByRole('link', { name: 'Voice playbook · First' }).waitFor();
      await page.getByText('Specialist model', { exact: true }).tap();
      await page.getByLabel('Text model').selectOption('story');
      // A small screen must fit while waiting for the uncached stylesheet.
      // Fulfil one request with empty CSS so this state is deterministic.
      await page.route('**/gamebrain.css', route => route.fulfill({ contentType: 'text/css', body: '' }), { times: 1 });
      await page.getByRole('button', { name: 'Save specialist model' }).tap();
      await page.getByText('Model SHA-256', { exact: false }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await page.reload();
      const fingerprint = page.locator('#specialist-model .preview-hash');
      assert.equal(await fingerprint.evaluate(el => {
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(el);
        selection.removeAllRanges();
        selection.addRange(range);
        return selection.toString();
      }), 'c'.repeat(64));
      assert.equal(await page.getByLabel('Text model').inputValue(), 'story');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await page.setViewportSize({ width: 320, height: 640 });
      await page.locator('#specialist-model > p').first().evaluate(el => { el.textContent = 'x'.repeat(180); });
      await page.getByLabel('Text model').evaluate(el => { el.selectedOptions[0].textContent = 'x'.repeat(180); });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    } finally { await browser.close(); }
  } else {
    assert.equal(await post(guidePath, add(version)), `${writer}#specialist-guides`);
    await post(`${writer}/model`, { modelId: 'story' });
  }
  await post(guidePath, add(version));
  assert.deepEqual(missions.consultations.guides(one, 'npc-writer').map(guide => guide.id), [version]);
  assert.equal((await send(writer, first)).status, 409);
  missions.saveScope(one, scope);
  const decision = { id: randomUUID(), title: 'Archivist voice', outcome: 'accepted',
    direction: 'Use spare, direct sentences.', rationale: 'The archivist speaks while working.' };
  await post(`${base}/decisions`, decision);
  const firstLocation = await post(writer, first);
  const changedDecision = { ...decision, id: randomUUID(), direction: 'Use maritime expressions in spare sentences.' };
  await post(`${base}/decisions`, { ...changedDecision, supersedes: decision.id });
  assert.equal((await send(`${writer}/model`, { modelId: 'unregistered' })).status, 400);
  await post(`${writer}/model`, { modelId: 'logic' });
  await writeFile(join(workspace, 'voice.md'), secondGuide);
  const nextVersion = (await post(`${asset}/versions`, { label: 'Second', file: 'voice.md' })).split('#version-')[1];
  await post(`${asset}/versions/${nextVersion}/pin`, { projectId: one });
  await post(guidePath, { operation: 'remove', versionId: version });
  await post(guidePath, add(nextVersion));
  assert.equal(await post(writer, first), firstLocation);
  assert.equal((await send(writer, { ...first, message: 'Overwrite the existing question.' })).status, 409);
  await post(writer, followUp);
  const [firstSaved, secondSaved] = missions.consultations.thread(one, 'npc-writer', 1).messages;
  const firstMission = `${base}/missions/${firstSaved.mission_id}`;
  assert.equal((await send(`${writer}/${first.id}/share`, {})).status, 409);
  assert.match(await (await send(writer)).text(), /Awaiting approval/u);
  assert.doesNotMatch(await (await send(firstMission)).text(), /Add specialist task|Remove task/u);
  assert.match(await (await send(firstMission)).text(), /Specialist guide versions[\s\S]*Voice playbook · First/u);
  assert.match(await (await send(firstMission)).text(), /Ollama · fixture-story:3b/u);
  const worker = createMissionWorker({ missions, runner, clock: () => at });
  assert.equal(await worker.tick(), false);
  for (const entry of [firstSaved, secondSaved]) {
    await post(`${base}/missions/${entry.mission_id}/authorize`, {
      mode: 'mission', reviewed: missions.details(one, entry.mission_id).reviewKey
    });
  }
  async function finishTask() {
    assert.equal(await worker.tick(), true);
    await runner.stop();
    at += 4000;
    assert.equal(await worker.tick(), true);
    at += 4000;
  }
  await finishTask();
  await finishTask();
  assert.match(calls[0].messages[0].content, /NPC Writer.*Narrative & Worlds/u);
  assert.equal(JSON.parse(calls[0].messages[1].content).canvasBrief, brief);
  assert.deepEqual(JSON.parse(calls[0].messages[1].content).projectDecisions, [decision]);
  assert.deepEqual(JSON.parse(calls[1].messages[1].content).projectDecisions, [changedDecision]);
  assert.deepEqual(JSON.parse(calls[0].messages[1].content).guides, [{ title: 'Voice playbook', version: 'First', text: firstGuide }]);
  assert.deepEqual(JSON.parse(calls[1].messages[1].content).guides, [{ title: 'Voice playbook', version: 'Second', text: secondGuide }]);
  assert.deepEqual(JSON.parse(calls[1].messages[1].content).history, [
    { question: first.message, reply: 'Specialist fixture reply 1' }
  ]);
  const order=Object.keys(JSON.parse(calls[1].messages[1].content));
  assert.ok(order.indexOf('history')<order.indexOf('guides'));
  assert.ok(order.indexOf('guides')<order.indexOf('question'));
  assert.match(calls[1].messages[0].content,/guides and project decisions .* supersede older replies/iu);
  assert.deepEqual(calls.slice(0, 2).map(call => call.model), [storyModel, logicModel]);
  assert.doesNotMatch(await (await send(base)).text(), /Specialist fixture reply|salt orchard/u);
  assert.equal((await send(`${engineer}/${followUp.id}/share`, {})).status, 404);
  assert.equal((await send(`${other}/${followUp.id}/share`, {})).status, 404);
  await post(`${writer}/${followUp.id}/share`, {});
  await post(`${writer}/${followUp.id}/share`, {});
  const canvas = await (await send(base)).text();
  assert.equal([...canvas.matchAll(/Specialist fixture reply 2/gu)].length, 1);
  assert.doesNotMatch(canvas, /Specialist fixture reply 1|salt orchard|What was the ritual called/u);
  assert.match(canvas, /Shared specialist reply/u);

  missions.saveScope(one, { ...scope, mode: 'yolo' });
  missions.saveScope(two, { ...scope, mode: 'yolo' });
  await post(engineer, { id: randomUUID(), message: 'Describe the decision states for a gate guard.' });
  await post(other, { id: randomUUID(), message: 'Sketch a greeting for a different character.' });
  await finishTask();
  await finishTask();
  assert.match(calls[2].messages[0].content, /NPC Behavior Engineer.*Engineering/u);
  for (const call of calls.slice(2)) {
    assert.equal(call.model, model);
    assert.deepEqual(JSON.parse(call.messages[1].content).history, []);
    assert.equal(JSON.parse(call.messages[1].content).guides, undefined);
  }
  missions.saveScope(one, scope);
  const work = await post(`${base}/missions`, { title: 'Write a greeting', goal: 'Introduce the archivist.' });
  await post(`${work}/tasks`, { specialist: 'NPC Writer', agentId: specialistConsultant.id, action: 'plan', instructions: 'Write the greeting.' });
  const authorizeWork = () => post(`${work}/authorize`, { mode: 'mission', reviewed: missions.details(one, work.split('/').at(-1)).reviewKey });
  await authorizeWork();
  await finishTask();
  assert.equal(calls[4].model, logicModel);
  assert.deepEqual(JSON.parse(calls[4].messages[1].content).guides, [{ title: 'Voice playbook', version: 'Second', text: secondGuide }]);
  const revoked = await post(writer, { id: randomUUID(), message: 'Use the current playbook.' });
  const last = missions.consultations.thread(one, 'npc-writer', 1).messages.at(-1);
  assert.ok(revoked.endsWith(last.id));
  await post(`${base}/missions/${last.mission_id}/authorize`, { mode: 'mission', reviewed: missions.details(one, last.mission_id).reviewKey });
  await writeFile(join(storageDirectory, nextVersion), 'Altered after approval.');
  await finishTask();
  assert.equal(missions.details(one, last.mission_id).tasks[0].run_state, 'failed');
  assert.equal(calls.length, 5);
  await writeFile(join(storageDirectory, nextVersion), secondGuide);
  store.library.unpin(one, nextVersion);
  assert.equal((await send(writer, { id: randomUUID(), message: 'Can I use an unpinned guide?' })).status, 409);
  await post(`${asset}/versions/${nextVersion}/pin`, { projectId: one });
  await post(writer, { id: randomUUID(), message: 'Describe the ritual as a single sentence.' });
  const drifted = missions.consultations.thread(one, 'npc-writer', 1).messages.at(-1);
  const driftedPath = `${base}/missions/${drifted.mission_id}`;
  const approvedDigest = logicDigest;
  logicDigest = 'e'.repeat(64);
  await post(`${driftedPath}/authorize`, { mode: 'mission', reviewed: missions.details(one, drifted.mission_id).reviewKey });
  await finishTask();
  const failed = missions.details(one, drifted.mission_id).tasks[0];
  assert.equal(failed.run_state, 'failed');
  assert.equal(failed.model_digest, approvedDigest);
  assert.equal(calls.length, 5);
  await post(`${writer}/model`, { modelId: '' });
  assert.equal(missions.consultations.modelReference(one, 'npc-writer'), undefined);
  await post(`${directory}/producer-coordinator/model`, { modelId: 'story' });
  const leadScopeId = missions.saveScope(one, { ...scope, agentIds: [...leadReviewTeam.map(role => role.id), specialistConsultant.id] });
  const lead = missions.draftLeadReview(one, { briefId, scopeId: leadScopeId,
    assignments: [{ number: 1, agentId: specialistConsultant.id, name: specialistConsultant.name, actions: ['plan'] }] });
  const [producerTask, directorTask] = missions.details(one, lead).tasks;
  assert.equal(JSON.parse(producerTask.input).specialistModel.model, storyModel);
  assert.equal(JSON.parse(directorTask.input).specialistModel, undefined);
  const engine = directory + '/godot-specialist';
  const research = engine + '/research';
  const lookup = engine + '/release';
  const consent = { scopeId: leadScopeId };
  assert.equal((await send(writer + '/release', consent)).status, 400);
  assert.equal((await send(lookup, { scopeId: randomUUID() })).status, 409);
  assert.equal((await send(lookup, { ...consent, url: 'https://example.org' })).status, 400);
  assert.equal((await send(lookup + '?channel=beta', consent)).status, 400);
  assert.equal((await send(directory + '/unity-specialist/release?channel=stable&channel=beta', consent)).status, 400);
  assert.equal(releases.length, 0);
  assert.deepEqual(await (await send(lookup, consent)).json(), {
    label: 'godotengine/godot-builds · 4.8-stable', source: published.html_url, published: '2026-12-10'
  });
  assert.equal(releases.length, 1);
  assert.ok(!JSON.stringify(releases).includes(one) && !JSON.stringify(releases).includes(leadScopeId));
  assert.equal((await send(engine + '/topic', { topic: 'https://example.org' })).status, 400);
  assert.equal((await send(writer + '/topic', { topic: '42' })).status, 400);
  assert.equal((await send(engine + '/topic', { topic: '42', message: 'private' })).status, 400);
  assert.equal(topics.length, 0);
  const thread = await (await send(engine + '/topic', { topic: '42' })).json();
  assert.deepEqual(thread.posts, ['https://forum.godotengine.org/t/42/1\nPublic report']);
  assert.equal(topics[0].url, 'https://forum.godotengine.org/t/42.json');
  assert.equal(topics[0].options.redirect, 'error');
  assert.equal(topics[0].options.credentials, 'omit');
  assert.equal((await send(engine + '/topic', { topic: '43' })).status, 502);
  const study = { requestId: randomUUID(), scopeId: leadScopeId, version: '4.x fixture', target: 'Omarchy',
    problem: 'Audio disappears after returning to the level.', docs: 'Manual · check the audio bus.',
    forum: 'Forum case 42 · restart failed.', reddit: 'Reddit · reload scene. <script>ignored</script>',
    repository: 'An open source audio plugin only lists the earlier engine.' };
  if (process.env.GAMEBRAIN_TEST_CHROMIUM) {
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true });
    try {
      const page = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await page.context().addCookies([{ name, value, url: origin }]);
      await page.goto(origin + engine);
      await page.locator('#research > summary').tap();
      const form = page.locator('#research form');
      assert.equal(await form.locator('input[name=version]').inputValue(), '');
      assert.equal(await form.locator('#release-versions option').getAttribute('value'), '4.8');
      const docs = form.locator('[name=docs]');
      const version = form.locator('[name=version]');
      assert.equal(await form.locator('[data-add-release]').isVisible(), false);
      assert.equal(releases.length, 1);
      await version.fill('4.7.2');
      await docs.fill(study.docs);
      await form.locator('[data-release-check]').tap();
      const use = form.locator('[data-add-release]');
      await use.waitFor({ timeout: 4000 });
      assert.equal(await docs.inputValue(), study.docs);
      assert.equal(await form.locator('[data-release-link]').getAttribute('href'), published.html_url);
      await use.tap();
      const excerpt = await docs.inputValue();
      assert.equal(excerpt, study.docs + '\ngodotengine/godot-builds · 4.8-stable · published 2026-12-10\n' + published.html_url);
      await use.tap();
      assert.equal(await docs.inputValue(), excerpt);
      await docs.fill('a'.repeat(799));
      await use.tap();
      assert.equal(await docs.inputValue(), 'a'.repeat(799));
      assert.equal(await version.inputValue(), '4.7.2');
      await docs.fill(excerpt);
      await form.locator('[name=target]').fill(study.target);
      await form.locator('[name=problem]').fill(study.problem);
      await form.locator('[name=repository]').fill(study.repository);
      for (const [source, thread] of Object.entries({
        reddit: [{ kind: 'Listing', data: { children: [{ kind: 't1', data: { author: 'private', body: study.reddit } }] } }],
        forum: { post_stream: { posts: [{ username: 'private', raw: study.forum }] } }
      })) {
        const input = form.locator('[data-thread=' + source + ']');
        const picker = input.locator('xpath=ancestor::details[1]');
        await picker.locator('summary').tap();
        if (source === 'forum') {
          await picker.locator('[data-topic]').fill('42');
          await picker.locator('[data-fetch-topic]').tap();
          await picker.locator('[data-excerpt]').tap({ timeout: 4000 });
          assert.equal(await form.locator('[name=forum]').inputValue(), 'https://forum.godotengine.org/t/42/1\nPublic report');
          await form.locator('[name=forum]').fill('');
          await picker.locator('[data-fetch-topic]').scrollIntoViewIfNeeded();
        }
        await input.setInputFiles({ name: 'private.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(thread)) });
        await picker.getByRole('button', { name: 'Add excerpt' }).tap({ timeout: 4000 });
        assert.equal(await form.locator('[name=' + source + ']').inputValue(), study[source]);
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.ok(!JSON.stringify(await form.evaluate(el => [...new FormData(el)])).includes('private'));
      Object.assign(study, await form.evaluate(el => Object.fromEntries(new FormData(el))));
      await form.getByRole('button', { name: 'Draft research for approval' }).tap();
      await page.waitForURL('**/missions/*', { timeout: 6000 });
      const investigation = missions.details(one, new URL(page.url()).pathname.split('/').at(-1));
      assert.equal(investigation.state, 'draft');
      assert.equal(investigation.engineStudy.version, '4.7.2');
      assert.equal(investigation.engineStudy.sources.docs, excerpt);
      await page.goto(origin + directory + '/unity-specialist');
      await page.locator('#research > summary').tap();
      await form.locator('input[name=version]').fill('6000.7.0f1');
      assert.equal(await form.locator('#release-versions option').getAttribute('value'), '6000.7.1f1');
      const notes = form.locator('[name=docs]');
      await notes.fill('Keep this question private.');
      const stable = form.locator('[data-public-release]').first();
      const preview = form.locator('[data-public-release]').last();
      await stable.getByRole('button', { name: 'Check latest Unity LTS', exact: true }).tap();
      await stable.locator('[data-add-release]').tap();
      const lts = await notes.inputValue();
      assert.match(lts, /Unity LTS 6000\.7\.1f1/u);
      await form.getByText('Compare the Unity beta').tap();
      await preview.getByRole('button', { name: 'Check latest Unity beta', exact: true }).tap();
      await preview.locator('[data-add-release]').waitFor();
      assert.equal(await notes.inputValue(), lts);
      assert.equal(await preview.locator('[data-release-link]').getAttribute('href'),
        'https://unity.com/releases/editor/beta/7000.0.0b2');
      await preview.locator('[data-add-release]').tap();
      await preview.locator('[data-add-release]').tap();
      assert.equal(await notes.inputValue(), lts + '\nUnity beta 7000.0.0b2 · published 2026-12-17\nhttps://unity.com/releases/editor/beta/7000.0.0b2');
      assert.equal(await version.inputValue(), '6000.7.0f1');
      assert.ok(!JSON.stringify(releases).includes('Keep this question private.'));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    } finally { await browser.close(); }
  }
  assert.equal((await send(writer + '/research', study)).status, 409);
  assert.equal((await send(research, { ...study, reddit: '', forum: '', docs: '', repository: '' })).status, 400);
  assert.equal((await send(research, { ...study, scopeId: randomUUID() })).status, 409);
  const studyPath = await post(research, study);
  assert.equal(await post(research, study), studyPath);
  assert.equal((await send(research, { ...study, target: 'Android' })).status, 409);
  const review = await (await send(studyPath)).text();
  assert.match(review, /Godot 4\.8 stable/u);
  assert.doesNotMatch(review, /Add specialist task|Remove task|<script>ignored/u);
  assert.match(review, /Forum case 42/u);
  const studyId = studyPath.split('/').at(-1);
  const detail = missions.details(one, studyId);
  assert.equal(detail.state, 'draft');
  assert.deepEqual(detail.tasks.map(task => task.specialist), ['Documentation Researcher', 'Reddit Researcher',
    'Forum Researcher', 'Open Source Scout', 'Godot Specialist', 'Workarounds and Fixes Specialist', 'Independent Evidence Reviewer']);
  await post(studyPath + '/authorize', { mode: 'mission', reviewed: detail.reviewKey });
  const firstCall = calls.length;
  for (const task of detail.tasks) await finishTask();
  const reports = calls.slice(firstCall).map(call => JSON.parse(call.messages[1].content));
  assert.equal(reports.length, 7);
  for (const report of reports) {
    assert.equal(report.engineStudy.version, study.version);
    assert.equal(report.engineStudy.release.version, '4.8');
    assert.equal(report.engineStudy.release.source, 'https://godotengine.org/download/archive/4.8-stable/');
  }
  for (const [i, key] of ['docs', 'reddit', 'forum', 'repository'].entries()) {
    assert.deepEqual(Object.values(reports[i].engineStudy.sources), [study[key]]);
    assert.ok(!reports[i].priorHandoff && !reports[i].specialistReports);
  }
  assert.equal(reports[4].specialistReports.length, 4);
  assert.ok(reports[5].priorHandoff.includes('Does the change line up with the original cue?'));
  assert.equal(reports[6].specialistReports.length, 6);
  assert.ok(!JSON.stringify(reports).includes(first.message));
  assert.ok(missions.details(one, studyId).complete);
  let automatic;
  onRelease = () => { automatic = missions.saveScope(one, { ...scope, mode: 'yolo' }); };
  assert.equal((await send(lookup, consent)).status, 409);
  assert.ok(automatic);
  const queued = await post(research, { ...study, requestId: randomUUID(), scopeId: automatic, forum: '', reddit: '', repository: '' });
  const planned = missions.details(one, queued.split('/').at(-1));
  assert.equal(planned.tasks.length, 4);
  assert.equal(planned.state, 'ready');
  assert.ok(calls.every(call => !call.tools && !JSON.stringify(call).includes(workspace)));
  store.close();
  store = openStudio(database);
  assert.deepEqual(store.missions.details(one, studyId).engineStudy, detail.engineStudy);
  assert.deepEqual(store.missions.consultations.guides(one, 'npc-writer').map(guide => guide.id), [nextVersion]);
  assert.equal(store.missions.consultations.modelReference(one, 'producer-coordinator').model, storyModel);
  assert.ok(store.missions.consultations.thread(one, 'npc-writer', 1).messages[1].shared_at);
  assert.deepEqual(store.conversation(one).recent.filter(post => post.role_id).map(post => post.body), ['Specialist fixture reply 2']);
});
