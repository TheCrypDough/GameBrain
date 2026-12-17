import assert from 'node:assert/strict';
import { exec, execFile } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { cueChannels } from '../src/cast/gust-sound.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { browserBuildSpecialist, createBrowserBuildRunner } from '../src/browser-build-runner.mjs';
import { effectStudies, soundProposal } from '../src/effect-design.mjs';
import { createLmStudioModel } from '../src/lm-studio-model.mjs';
import { createOpenBotTextBackend } from '../src/openbot-text-backend.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { createEarshotRunner, soundSpecialist } from '../src/earshot-runner.mjs';
import { createFilmRunner, ffmpegSpecialist } from '../src/film-runner.mjs';
import { inspectMedia } from '../src/inspect-media.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createReviewMedia } from '../src/review-media.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createWebBuilds } from '../src/web-build.mjs';

const earshot = process.env.GAMEBRAIN_TEST_EARSHOT;
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const ffmpeg = process.env.GAMEBRAIN_TEST_FFMPEG === '1';
const run = promisify(execFile);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function sample() {
  const wave = Buffer.alloc(44 + 144000);
  wave.write('RIFF');
  wave.writeUInt32LE(wave.length - 8, 4);
  wave.write('WAVEfmt ', 8);
  wave.writeUInt32LE(16, 16);
  wave.writeUInt16LE(1, 20);
  wave.writeUInt16LE(2, 22);
  wave.writeUInt32LE(48000, 24);
  wave.writeUInt32LE(288000, 28);
  wave.writeUInt16LE(6, 32);
  wave.writeUInt16LE(24, 34);
  wave.write('data', 36);
  wave.writeUInt32LE(wave.length - 44, 40);
  wave.writeIntLE(-4194304, 44 + 28800 + 3, 3);
  return wave;
}

function report(seed = 21) {
  return { sound: 'bell/shop', files: ['cue.wav'], why: ['bell'], not_in_sound: [], unknown: ['platform', 'private-tool-data'],
    summary: 'private-tool-data', takes: [{ id: 'bell/shop', seed, dur_s: 0.5, file: 'cue.wav', ignored: ['dur'],
      peak_dbfs: -30, peak_s: 0.28, checks: { ok: true } }] };
}

test('a cue accepts one literal request and measures the returned samples', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-earshot-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  const scratchRoot = join(root, 'scratch');
  const storageDirectory = join(root, 'audio');
  const reviewMedia = createReviewMedia({ storageDirectory });
  const prompt = '--out unexpected.json & a platform bell';
  let payload = report(), wave = sample(), extra = false, receipt;
  const jobs = {
    enqueue: job => ({ ...job, status: 'queued' }),
    claim: id => ({ id, input: { soundCue: cue } }),
    finish: (_id, _token, value) => { receipt = value; }
  };
  let args, env;
  const runner = createEarshotRunner({ executable: process.execPath, scratchRoot, jobs, reviewMedia,
    async execute(_file, argv, options) {
      if (argv[0] === '--version') return { stdout: 'earshot 1.0.0\n' };
      args = argv;
      env = options.env;
      if (payload === null) throw new Error('private-tool-data');
      await writeFile(join(options.cwd, 'cue.wav'), wave);
      if (extra) await writeFile(join(options.cwd, 'second.wav'), wave);
      return { stdout: JSON.stringify(payload) };
    } });
  const input = { title: 'Signal', prompt, seed: '21', seconds: '1.25' };
  const cue = runner.draft(input);
  for (const field of [{ seconds: '-5' }, { seed: '1.2' }, { seconds: '11' }, { prompt: 'x\n--out' }, { prompt: ' ' }]) {
    assert.throws(() => runner.draft({ ...input, ...field }));
  }
  assert.throws(() => runner.validate({ ...cue, tool: 'wrong' }));
  assert.throws(() => createEarshotRunner({ executable: 'earshot' }), /absolute/u);
  async function render() {
    receipt = undefined;
    runner.queue({ requestId: 'd'.repeat(64), action: 'render', taskId: 'sound', workspace: root, input: { soundCue: cue } });
    await runner.stop();

    assert.deepEqual(await readdir(scratchRoot), []);
    return receipt;
  }
  const done = await render();
  assert.equal(done.status, 'completed', done.answer);
  assert.deepEqual(args, ['make', '-o', 'cue.wav', '--seed', '21', '--dur', '1.25', '--threads', '1', '--json', '--', prompt]);
  assert.equal(Object.keys(env).some(key => /GAMEBRAIN|TOKEN|KEY/u.test(key)), false);
  assert.deepEqual(done.data.missing, ['platform']);
  assert.equal(done.data.durationIgnored, true);
  assert.equal(done.data.durationSeconds, 0.5);
  assert.equal(done.data.peakDbfs, -6.02);
  assert.equal(done.data.peakSeconds, 0.1);
  assert.equal(done.data.audio.sha256, digest(wave));
  assert.doesNotMatch(JSON.stringify(done), /private-tool-data/u);

  async function reject() {
    const failure = await render();
    assert.equal(failure.status, 'failed');
    assert.doesNotMatch(failure.answer, /private-tool-data/u);
    assert.deepEqual(await readdir(storageDirectory), [done.data.audio.id]);
  }
  for (payload of [null, {}, report(99), { ...report(), files: ['../elsewhere.wav'] }]) await reject();
  payload = report();
  extra = true;
  await reject();
  extra = false;
  for (const change of [bytes => bytes.fill(0, 44), bytes => bytes.writeUInt32LE(44100, 24),
    bytes => bytes.writeUInt32LE(29, 40), bytes => bytes.writeUInt16LE(16, 34),
    bytes => bytes.writeIntLE(-8388608, 44, 3)]) {
    wave = sample();
    change(wave);
    await reject();
  }
  wave = sample();
  payload.takes[0].dur_s = 2.4;
  await reject();
  payload = report();
  for (const invalid of [null, 'dur', {}, [42]]) {
    payload.takes[0].ignored = invalid;
    await reject();
  }
  payload.sound = payload.takes[0].id = 'note/church_bell';
  delete payload.takes[0].ignored;
  payload.takes[0].dur_s = 1.25;
  await reject();
  payload.takes[0].dur_s = .5;
  const note = await render();
  assert.equal(note.status, 'completed', note.answer);
  assert.equal(note.data.durationIgnored, false);
  assert.equal(note.data.durationSeconds, .5);
  assert.equal(note.data.sound, 'note/church_bell');
});

test('each designer choice offers two distinct prompts, never command text', () => {
  const pairs = new Set();
  for (const [pair,study] of Object.entries(effectStudies)) {
    assert.equal(study.sounds.length,2);
    for (const prompt of study.sounds) {
      assert.ok(!pairs.has(prompt));
      pairs.add(prompt);
      assert.match(prompt,/^[a-z ]+$/u);
    }
    assert.ok(study.seconds>=0.1 && study.seconds<=10);
    const result=soundProposal({pair,first:'B',listen:'action'});
    assert.ok(result.answer.includes('Try B first · '+study.sounds[1]));
  }
  for (const bad of [null, '', {pair:'toString'}, {pair:'--out path'}, {listen:'I heard the bell'}, {first:'both'},
    {prompt:'use this program'}]) {
    assert.throws(()=>soundProposal(bad && {...{pair:'bell',first:'A',listen:'action'},...bad}),/Return one named/u);
  }
  assert.match(soundProposal({pair:'other',first:'A',listen:'space'}).answer,/beyond these pairs/u);
});

const soundModel = process.env.GAMEBRAIN_TEST_SOUND_LM_STUDIO;
for (const live of [false,true]) {
  const label = live ? (soundModel ? 'OpenBot and native Earshot' : 'the scripted designer and native Earshot') :
    'the Sound Effects Designer and Earshot';
  test(label + ' carry an approved decision into two private takes',
    {skip:live && !earshot, timeout:live ? 360000 : 65000}, async t => {
    const root = await mkdtemp(join(tmpdir(), 'gamebrain-two-sounds-'));
    const store = openStudio(join(root,'studio.sqlite'));
    const reviewMedia = createReviewMedia({storageDirectory:join(root,'review')});
    const libraryFiles = createLibraryFiles({storageDirectory:join(root,'library'),sourceDirectory:join(root,'sources')});
    const calls = [], prompts = [];
    const pick = {pair:'bell', first:'B', listen:'space'};
    const fake = {provider:'ollama', model:'sound:fixture', async installedDigest() {return 'c'.repeat(64);},
      async complete({messages,format}) {
        calls.push(JSON.parse(messages[1].content));
        if (format.properties.listeningCheck) {
          const count=calls.at(-1).comparison.handoffs.length;
          return {complete:true,message:{role:'assistant',content:JSON.stringify({listeningCheck:count===2?2:1})}};
        }
        assert.deepEqual(format.required,['pair','first','listen']);
        // The first reply attempts to add a custom prompt. Only the constrained retry can be used.
        return {complete:true,message:{role:'assistant',content:JSON.stringify(calls.length===1 ? {...pick,prompt:'do something else'} : pick)}};
      }};
    const backend = live && soundModel ? createOpenBotTextBackend({
      backend:createLmStudioModel({model:soundModel,address:process.env.GAMEBRAIN_LM_STUDIO_ORIGIN}),
      executable:process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE, scratchRoot:join(root,'plans')
    }) : fake;
    const localText = createLocalTextRunner({jobs:store.ollamaJobs,backend});
    const sound = createEarshotRunner({jobs:store.soundJobs,scratchRoot:join(root,'render'),reviewMedia,
      executable:live ? earshot : process.execPath, async execute(file, argv, options) {
        if (argv[0]==='make') prompts.push(argv.at(-1));
        if (live) return run(file,argv,options);
        if (argv[0]==='--version') return {stdout:'earshot 1.0.0'};
        const bytes=sample();
        bytes.writeIntLE(prompts.length, 44, 3);
        await writeFile(join(options.cwd,'cue.wav'),bytes);
        return {stdout:JSON.stringify(report(Number(argv[4])))};
      }});
    const runner = createProductionRunner({openBot:{async listAgents(){return [];}}, localText, sound});
    const accessKey='test-only-hear-the-pair';
    const server=createStudioServer({store,runner,accessKey,reviewMedia,libraryFiles});
    const {missions,projectDecisions}=store;
    let now=Date.now(),browser;
    const worker=createMissionWorker({missions,runner,clock:()=>now});
    t.after(async()=>{
      await browser?.close();
      await worker.stop();
      await runner.stop();
      if(server.listening) await new Promise(resolve=>server.close(resolve));
      store.close();
      await rm(root,{recursive:true,force:true});
    });
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    const origin='http://127.0.0.1:'+server.address().port;
    let cookie;
    const send=(path,fields,anon=false)=>fetch(origin+path,{method:fields?'POST':'GET',redirect:'manual',
      body:fields?new URLSearchParams(fields):undefined,headers:{Origin:origin,Cookie:anon?'':cookie??''}});
    cookie=(await send('/studio/sign-in',{key:accessKey},true)).headers.get('set-cookie').split(';')[0];
    const post=async(path,fields)=>{
      const response=await send(path,fields);
      assert.equal(response.status,303,(await response.text()).slice(-450));
      return response.headers.get('location');
    };
    const make=media=>store.createProject({title:'North Sound',media,creator:'Studio',description:'Private harbor notes'});
    const project=make('film'), other=make('game');
    const base='/studio/projects/'+project;
    const path=base+'/content/sounds/design';
    const toId=url=>url.split('/').at(-1);
    const details=url=>missions.details(project,toId(url));
    const authorize=url=>post(url+'/authorize',{mode:'mission',reviewed:details(url).reviewKey});
    const complete=async(url,count)=>{
      for(let i=0;i<count;i++) {
        assert.equal(await worker.tick(),true,JSON.stringify(details(url).tasks.map(task=>task.run_state)));
        await runner.stop();
        now+=4000;
        assert.equal(await worker.tick(),true);
        await runner.stop();
        now+=4000;
      }
      const mission=details(url);
      assert.ok(mission.complete,JSON.stringify(mission.tasks.map(task=>[task.run_state,task.answer])));
      return mission;
    };
    const scope=(mode,render=true)=>{
      missions.saveScope(project,{workspace:root,mode,agentIds:[specialistConsultant.id,...(render?[soundSpecialist.id]:[])],
        actions:render?['plan','render']:['plan']});
      return missions.scope(project).id;
    };
    const choice={id:randomUUID(),title:'The missing violin',direction:'Film · At the second bell\nPlay · Only when I turn',
      rationale:'The player can wait.',outcome:'accepted'};
    projectDecisions.record(project,choice);
    const rejected={...choice,id:randomUUID(),direction:'Unrelated rejected idea',outcome:'rejected'};
    projectDecisions.record(project,rejected);
    const initial=path+'?decision='+choice.id;
    const brief='Compare a hand bell with a church bell for the empty ferry. How far away does the call feel?';
    const fields={brief,requestId:randomUUID(),scopeId:scope('mission',false)};
    const start=await (await send(initial)).text();
    assert.match(start,/The missing violin/u);
    assert.ok(!start.includes(rejected.direction));
    assert.ok((await (await send(base+'/decisions')).text()).includes(initial));
    assert.equal((await send(initial,fields,true)).status,401);
    assert.equal((await send(initial.replace(project,other))).status,404);
    assert.equal((await send(initial.replace(choice.id,rejected.id))).status,404);
    assert.equal((await send(initial+'&crewSource='+randomUUID())).status,400);
    assert.equal((await send(path+'?crewSource='+randomUUID())).status,404);
    assert.equal((await send(initial,{...fields,prompt:'arbitrary'})).status,400);
    const plan=await post(initial,fields);
    const room=path+'/'+toId(plan);
    assert.equal(await post(initial,fields),plan);
    assert.equal((await send(initial,{...fields,brief:'Different'})).status,409);
    assert.equal((await send(room)).status,404);
    assert.doesNotMatch(await (await send(plan)).text(),/Add specialist task|Remove task/u);
    assert.equal(await worker.tick(),false);
    await authorize(plan);
    const designed=await complete(plan,1);
    const answer=designed.tasks[0].answer;
    assert.match(answer,/A · hand bell\nB · church bell/u);
    if (!live) {
      assert.equal(calls.length,2);
      assert.deepEqual(calls[1].soundBrief,{question:brief,direction:{title:choice.title,direction:choice.direction,rationale:choice.rationale}});
      assert.doesNotMatch(JSON.stringify(calls),/Private harbor notes|Unrelated rejected idea/u);
      assert.doesNotMatch(answer,/do something else/u);
    }
    assert.equal(prompts.length,0);
    assert.ok((await (await send(plan)).text()).includes(room));
    assert.match(await (await send(room)).text(),/Allow Render/u);
    assert.equal((await send(room.replace(project,other))).status,404);
    const draft={scopeId:scope('mission'),requestId:randomUUID(),seconds:'3',seed:'21'};
    const review=await (await send(room)).text();
    draft.digest=review.match(/name="digest" value="([a-f0-9]{64})"/u)?.[1];
    assert.ok(draft.digest,review.slice(-480));
    for(const [change,expected] of [[{scopeId:fields.scopeId},409],[{digest:'0'.repeat(64)},409],
      [{seconds:'14'},400],[{prompt:'arbitrary'},400]]) {
      assert.equal((await send(room,{...draft,...change})).status,expected);
    }
    const render=await post(room,draft);
    assert.equal(await post(room,draft),render);
    assert.equal((await send(room,{...draft,seed:'23'})).status,409);
    const heard=room+'?takes='+toId(render);
    assert.equal((await send(room+'?takes='+toId(plan))).status,404);
    assert.match(await (await send(heard)).text(),/Check the render mission/u);
    assert.equal((await send(room+'/scene?takes='+toId(render))).status,409);
    assert.doesNotMatch(await (await send(render)).text(),/Add specialist task|Remove task/u);
    assert.equal(await worker.tick(),false);
    await authorize(render);
    const made=await complete(render,2);
    assert.deepEqual(prompts,['hand bell','church bell']);
    assert.ok((await (await send(render)).text()).includes(heard));
    const pair=missions.effects.audition(project,toId(plan),toId(render));
    const [a,b]=pair.takes.sounds.map(s=>s.take);
    assert.notEqual(a.audio.sha256,b.audio.sha256);
    assert.equal(a.seed,b.seed);
    assert.ok((await (await send(path)).text()).includes(room));
    const privatePage=await send(heard,undefined,true);
    assert.equal(privatePage.status,303);
    assert.equal(privatePage.headers.get('location'),'/studio/sign-in');
    assert.equal((await send(base+'/content/sounds/'+a.id+'/preview',undefined,true)).status,401);
    assert.equal((await send(heard.replace(project,other))).status,404);
    assert.equal((await send(room+'?takes='+randomUUID())).status,404);
    assert.equal(made.tasks.length,2);
    const scene=room+'/scene?takes='+toId(render);
    assert.ok((await (await send(heard)).text()).includes(scene));
    assert.equal((await send(room+'/scene')).status,409);
    assert.equal((await send(scene+'&takes='+toId(render))).status,400);
    assert.equal((await send(scene.replace(project,other))).status,404);
    assert.equal((await send(scene.replace(toId(render),toId(plan)))).status,404);
    assert.equal((await send(scene,undefined,true)).headers.get('location'),'/studio/sign-in');
    const sceneResponse=await send(scene);
    assert.equal(sceneResponse.status,200);
    const html=await sceneResponse.text();
    const stamp=/name="stamp" value="([a-f0-9]{64})"/u.exec(html)?.[1];
    assert.ok(stamp);
    assert.ok(html.includes('href="'+heard+'"'));
    assert.ok(html.includes('action="'+scene+'"'));
    assert.ok(!html.includes(brief));
    assert.ok(!html.includes(choice.title));
    assert.equal((await send(scene,{stamp},true)).status,401);
    assert.equal((await send(scene,{stamp,seed:'22'})).status,400);
    assert.equal((await send(scene,{stamp:'0'.repeat(64)})).status,409);
    const result=await send(scene,{stamp});
    assert.equal(result.status,200);
    assert.equal(result.headers.get('content-disposition'),'attachment; filename="the-second-bell-sound-comparison.html"');
    const portable=await result.text();
    assert.match(portable,/third-party-licenses/u);
    assert.doesNotMatch(portable,/\/studio\/|\/cast\/|<form |name="stamp"|Private harbor notes|private-tool-data/iu);
    for(const value of [stamp,project,choice.id,choice.title,brief,a.id,b.id,toId(plan),toId(render),accessKey]) {
      assert.ok(!portable.includes(value));
    }
    for(const text of [html,portable]) {
      const waves=Array.from(text.matchAll(/<template id="wave-([ab])">([A-Za-z0-9+/=]+)<\/template>/gu));
      assert.deepEqual(waves.map(m=>m[1]),['a','b']);
      for(const [index,take] of [a,b].entries()) {
        const encoded=waves[index][2];
        const bytes=Buffer.from(encoded,'base64');
        assert.equal(digest(bytes),take.audio.sha256);
        const channels=cueChannels(encoded);
        for (let offset=44;offset<bytes.length;offset+=3) {
          const n=(offset-44)/3;
          if (channels[n%2][Math.floor(n/2)]!==bytes.readIntLE(offset,3)/8388608) assert.fail('Changed PCM sample '+n);
        }
      }
    }
    const filename=join(root,'two-sounds.html');
    await writeFile(filename,portable);
    const comment='B gives away the turn before I act. Let me feel the choice.';
    const reviewPath=room+'/review?takes='+toId(render);
    const note={stamp,scopeId:draft.scopeId,requestId:randomUUID(),favorite:'undecided',
      observation:comment,mode:'game',frame:'84',cue:'wait',side:'B',fit:'secured',placement:'signals',audio:'on'};
    assert.equal((await send(reviewPath,note,true)).status,401);
    for(const [change,status] of [[{mode:'film'},400],[{mode:'replay'},400],[{fit:'discard'},400],
      [{cue:'85'},400],[{frame:'1.1'},400],[{audio:'heard'},400],[{side:'C'},400],[{favorite:''},400],
      [{scopeId:fields.scopeId},409],[{observation:''},400],[{stamp:'0'.repeat(64)},409],[{lead:'custom'},400]]) {
      assert.equal((await send(reviewPath,{...note,...change})).status,status,JSON.stringify(change));
    }
    const reviewMission=await post(reviewPath,note);
    assert.equal(await post(reviewPath,note),reviewMission);
    assert.equal((await send(reviewPath,{...note,frame:'85'})).status,409);
    const directed=scene+'&review='+toId(reviewMission);
    assert.equal((await send(directed)).status,409);
    assert.equal((await send(scene+'&review='+toId(plan))).status,404);
    const proposed=await (await send(reviewMission)).text();
    assert.ok(proposed.includes('No turn'));
    assert.doesNotMatch(proposed,/Add specialist task|Remove task|Try the lead’s test/u);
    assert.equal(await worker.tick(),false);
    await authorize(reviewMission);
    const discussion=await complete(reviewMission,3);
    assert.deepEqual(discussion.tasks.map(task=>task.specialist),
      ['Sound Effects Designer','Gameplay Designer','Audio & Performance Lead']);
    const {results}=missions.effects.suggestion(project,pair,toId(reviewMission));
    assert.deepEqual(results[2].exercise,results[results[2].number-1].exercise);
    const handoff=await (await send(reviewMission)).text();
    assert.ok(handoff.includes('Try the lead’s test'));
    const checked=await (await send(directed)).text();
    assert.equal(checked.split('data-sound-check=').length,3);
    assert.ok(checked.includes(comment));
    assert.equal(prompts.length,2);
    t.diagnostic('Directed · '+results[2].by+' · '+results[2].exercise.question);
    if (!live || !soundModel) {
      const reports=calls.filter(row=>row.comparison?.kind==='cue-review');
      assert.equal(reports.length,3);
      assert.deepEqual(reports.map(p=>p.comparison.handoffs.length),[0,1,2]);
      assert.equal(reports[2].comparison.preference,'undecided');
      assert.equal(reports[2].comparison.reportedMoment.cue,null);
      assert.equal(reports[2].comparison.observation,comment);
      assert.equal(reports[2].comparison.sounds[1].peakDbfs,b.peakDbfs);
      assert.equal(results[2].by,'gameplay-designer');
      for (const privateText of [brief,accessKey,a.id,b.id,choice.rationale,choice.title,'North Sound']) {
        assert.ok(!JSON.stringify(reports).includes(privateText),privateText);
      }
    }
    const again=await (await send(scene,{stamp})).text();
    assert.equal(again.length,portable.length);
    assert.ok(!again.includes(comment) && !again.includes(toId(reviewMission)));


    t.diagnostic(answer+'\n'+[a,b].map(t=>[t.sound,t.durationSeconds,t.peakDbfs,t.audio.sha256.slice(0,12)].join(' · ')).join('\n'));
    if (chrome) {
      const {chromium}=await import('playwright-core');
      browser=await chromium.launch({executablePath:chrome,headless:true});
      const context=await browser.newContext({viewport:{width:375,height:812},hasTouch:true});
      const [name,value]=cookie.split('=');
      await context.addCookies([{name,value,url:origin}]);
      const page=await context.newPage();
      page.setDefaultTimeout(8000);
      const errors=[];
      page.on('pageerror',err=>errors.push(err.message));
      for(const view of [initial,room,heard]) {
        await page.goto(origin+view);
        await page.locator('.effect-room').waitFor();
        for(const width of [320,375,1280]) {
          await page.setViewportSize({width,height:812});
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),view+' '+width);
          if (view===heard && width===1280) {
            const tops=await page.locator('.effect-sides audio').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().top));
            assert.equal(tops.length,2);
            assert.equal(tops[0],tops[1]);
          }
        }
      }
      const players=page.locator('.effect-sides audio');
      assert.equal(await players.count(),2);
      assert.equal(await players.evaluateAll(async ([first,second])=>{
        if (!first.paused || !second.paused) return false;
        first.muted=true;second.muted=true;
        first.loop=true;
        await first.play();
        await second.play();
        return first.paused && !second.paused;
      }),true);
      assert.deepEqual(errors,[]);
      await page.getByRole('button',{name:'Pin B to Library'}).click();
      await page.waitForURL('**/studio/library/assets/**');
      const rehearsal=await context.newPage();
      rehearsal.setDefaultTimeout(12000);
      rehearsal.on('pageerror',err=>errors.push(err.message));
      rehearsal.on('console',msg=>{if(/shader error|content security policy/iu.test(msg.text())) errors.push(msg.text());});
      await rehearsal.addInitScript(()=>{
        // Observe the real Web Audio graph, including first input on a phone.
        const begin=AudioBufferSourceNode.prototype.start;
        const sounds=[];
        window.starts=[];
        AudioBufferSourceNode.prototype.start=function(when,offset,...rest) {
          if (this.buffer?.numberOfChannels===2) {
            if (!sounds.includes(this.buffer)) sounds.push(this.buffer);
            window.starts.push({side:sounds.indexOf(this.buffer),loop:this.loop,at:when,offset});
          }
          return begin.call(this,when,offset,...rest);
        };
      });
      const attempts=[];
      rehearsal.on('request',request=>{if (/^https?:/.test(request.url())) attempts.push(request.url());});
      for (const offline of [false,true]) {
        attempts.length=0;
        if (offline) await context.setOffline(true);
        await rehearsal.goto(offline?pathToFileURL(filename).href:origin+scene);
        await rehearsal.waitForFunction(()=>document.querySelector('#position')?.max==='143');
        assert.equal(await rehearsal.locator('canvas').isVisible(),true);
        assert.equal(await rehearsal.locator('.studio form').count(),offline?0:1);
        assert.equal(await rehearsal.locator('#listening-note').count(),offline?0:1);
        assert.equal(await rehearsal.locator('#side-a').getAttribute('aria-pressed'),'true');
        assert.equal(await rehearsal.locator('#signals').getAttribute('aria-pressed'),'true');
        for (const width of [320,844,1280,375]) {
          await rehearsal.setViewportSize({width,height:width===844?390:812});
          assert.ok(await rehearsal.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(width));
        }
        const actions=()=>rehearsal.evaluate(()=>window.starts);
        assert.deepEqual(await actions(),[]);
        await rehearsal.locator('#watch').tap();
        const initialStarts=await actions();
        assert.equal(initialStarts.length,2);
        assert.ok(initialStarts.every(hit=>hit.side===0 && !hit.loop && hit.offset===0));
        assert.ok(Math.abs(initialStarts[1].at-initialStarts[0].at-38/24)<.00001);
        await rehearsal.locator('#pause').tap();
        const stopped=await rehearsal.locator('#position').inputValue();
        await rehearsal.locator('#side-b').tap();
        assert.equal(await rehearsal.locator('#position').inputValue(),stopped);
        assert.equal((await actions()).length,2);
        await rehearsal.locator('#on-turn').tap();
        await rehearsal.locator('#play').tap();
        await rehearsal.waitForFunction(()=>document.querySelector('#position').valueAsNumber>54);
        assert.equal((await actions()).length,2);
        await rehearsal.locator('#turn').tap();
        const turned=await actions();
        assert.equal(turned.length,3);
        assert.equal(turned.at(-1).side,1);
        const replay=rehearsal.locator('#records button').first();
        await replay.waitFor();
        const saved=await replay.textContent();
        // The tail can finish during a software-rendered frame. At that
        // point the Pause button becomes Replay. Scrubbing stops either
        // state without starting another take before the sound change.
        await rehearsal.locator('#position').press('Home');
        assert.equal(await rehearsal.locator('#position').inputValue(),'0');
        assert.equal(await rehearsal.locator('#pause').textContent(),'Resume');
        await rehearsal.locator('#side-a').tap();
        assert.equal((await actions()).length,3);
        await replay.tap();
        assert.equal((await actions()).at(-1).side,0);
        assert.equal((await actions()).length,4);
        assert.equal(await replay.textContent(),saved);
        assert.equal(await rehearsal.locator('#audio-note').isVisible(),false);
        await rehearsal.locator('#pause').tap();
        if (offline) assert.deepEqual(attempts,[]);
        assert.deepEqual(errors,[]);
      }
      await context.setOffline(false);
      await rehearsal.goto(origin+directed);
      await rehearsal.waitForFunction(()=>document.querySelector('#position')?.max==='143');
      const tests=rehearsal.locator('#team-check [data-sound-check]');
      const marker=rehearsal.locator('#mark-sound');
      const form=rehearsal.locator('#listening-note');
      const data=()=>form.evaluate(node=>Object.fromEntries(new FormData(node).entries()));
      assert.equal(await tests.count(),2);
      assert.equal(await marker.isDisabled(),true);
      await rehearsal.locator('#play').tap();
      await marker.tap();
      assert.match(await rehearsal.locator('#listening-crew').textContent(),/Gameplay Designer/u);
      assert.equal((await data()).cue,'wait');
      const observation='Her reaction reads too soon with the sound muted. Try a little more room before she moves.';
      await form.locator('textarea').fill(observation);
      await form.locator('select').selectOption('B');
      await rehearsal.locator('#watch').tap();
      await rehearsal.locator('#sound').tap();
      await rehearsal.locator('#side-b').tap();
      await rehearsal.locator('#position').evaluate(bar=>{
        bar.value='73';
        bar.dispatchEvent(new Event('input',{bubbles:true}));
      });
      await marker.tap();
      assert.equal(await form.locator('textarea').evaluate(n=>document.activeElement===n),true);
      const captured=await data();
      assert.equal(captured.cue,'54');
      assert.equal(captured.frame,'73');
      assert.equal(captured.mode,'film');
      assert.equal(captured.audio,'muted');
      assert.equal(captured.side,'B');
      assert.equal(captured.observation,observation);
      assert.equal(captured.favorite,'B');
      assert.match(await rehearsal.locator('#listening-crew').textContent(),/Editor/u);
      const fast=rehearsal.locator('#try-again button');
      for(let i=0;i<2;i++) {
        const version=results[2].exercise.versions[i];
        const button=i===0?tests.first():fast.last();
        await button.tap();
        assert.equal(await fast.nth(i).getAttribute('aria-pressed'),'true');
        assert.equal(await fast.nth(1-i).getAttribute('aria-pressed'),'false');
        assert.equal(await tests.nth(i).getAttribute('aria-pressed'),'true');
        const focused=i===0?rehearsal.locator('#pause'):button;
        assert.equal(await focused.evaluate(n=>document.activeElement===n),true);
        assert.ok(await fast.last().evaluate(n=>n.getBoundingClientRect().bottom<=innerHeight));
        assert.match(await rehearsal.locator('#mode').textContent(),/^Directed check/u);
        assert.equal(await rehearsal.locator('#records button').count(),0);
        assert.equal(await rehearsal.locator('#turn').isVisible(),false);
        assert.equal(await rehearsal.locator('#cut').isVisible(),version.cue!==null);
        assert.equal(await rehearsal.locator('#side-'+version.side.toLowerCase()).getAttribute('aria-pressed'),'true');
        assert.equal(await rehearsal.locator(version.placement==='signals'?'#signals':'#on-turn').getAttribute('aria-pressed'),'true');
        assert.equal(await marker.isDisabled(),true);
        assert.deepEqual(await data(),captured);
        assert.equal(await rehearsal.locator('#sound').getAttribute('aria-pressed'),'false');
      }
      for(const width of [320,375,844,1280,375]) {
        await rehearsal.setViewportSize({width,height:width===844?390:812});
        assert.ok(await rehearsal.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(width));
      }
      await rehearsal.locator('#loose').tap();
      assert.equal(await rehearsal.locator('#try-again [aria-pressed=true]').count(),0);
      await fast.last().tap();
      assert.equal(await rehearsal.locator('#secured').getAttribute('aria-pressed'),'true');
      assert.deepEqual(await data(),captured);
      await form.locator('button').tap();
      await rehearsal.waitForURL('**/missions/*');
      const onFilm=new URL(rehearsal.url()).pathname;
      assert.notEqual(onFilm,reviewMission);
      assert.equal(await worker.tick(),false);
      await authorize(onFilm);
      const filmReview=await complete(onFilm,3);
      assert.deepEqual(filmReview.tasks.map(task=>task.specialist),
        ['Sound Effects Designer','Editor','Audio & Performance Lead']);
      const filmAdvice=missions.effects.suggestion(project,pair,toId(onFilm));
      assert.equal(filmAdvice.review.mark.audio,'muted');
      assert.equal(filmAdvice.review.mark.frame,Number(captured.frame));
      assert.equal(filmAdvice.review.observation,observation);
      assert.equal(filmAdvice.review.favorite,'B');
      t.diagnostic('Film · '+filmAdvice.results[2].by+' · '+filmAdvice.results[2].exercise.question);
      await rehearsal.reload();
      await rehearsal.getByRole('link',{name:'Try the lead’s test'}).tap();
      await rehearsal.waitForURL('**/scene?takes=*#team-check');
      assert.equal(new URL(rehearsal.url()).searchParams.get('review'),toId(onFilm));
      assert.equal(await rehearsal.locator('#team-check h2').textContent(),filmAdvice.results[2].exercise.question);
      assert.deepEqual(errors,[]);
      await rehearsal.close();
    }
    if (!live) {
      const voice=join(root,'review',a.audio.id);
      const original=await readFile(voice);
      const changed=Buffer.from(original);
      changed[changed.length-1]^=1;
      try {
        await writeFile(voice,changed);
        assert.equal((await send(reviewPath,{...note,requestId:randomUUID()})).status,409);
        assert.equal((await send(directed)).status,409);
        for (const body of [undefined,{stamp}]) {
          const unavailable=await send(scene,body);
          assert.equal(unavailable.status,409);
          assert.ok(!(await unavailable.text()).includes('wave-a'));
        }
      } finally { await writeFile(voice,original); }
      const saved=effectStudies.bell;
      try {
        effectStudies.bell={...saved,sounds:['desk bell','church bell']};
        const archived=missions.effects.audition(project,toId(plan),toId(render));
        assert.equal(archived.study.sounds[0],'hand bell');
        assert.equal(archived.current,false);
        assert.equal(archived.takes.sounds[0].take.audio.sha256,a.audio.sha256);
        assert.equal((await send(room,{...draft,requestId:randomUUID()})).status,409);
      } finally { effectStudies.bell=saved; }
    }
    const pin=base+'/content/sounds/'+b.id+'/library';
    assert.equal(await post(pin,{}),await post(pin,{}));
    assert.equal(store.catalog().length,0);
    const next={...draft,requestId:randomUUID(),seed:'22'};
    const waiting=await post(room,next);
    const held=await post(room,{...next,requestId:randomUUID()});
    await authorize(held);
    projectDecisions.record(project,{...choice,id:randomUUID(),supersedes:choice.id,outcome:'rejected'});
    assert.equal((await send(initial)).status,404);
    assert.equal((await send(room,{...next,requestId:randomUUID()})).status,409);
    assert.equal((await send(waiting+'/authorize',{mode:'mission',reviewed:details(waiting).reviewKey})).status,409);
    assert.equal(await worker.tick(),true);
    await runner.stop();
    assert.equal(prompts.length,2);
    assert.equal(details(held).tasks[0].run_state,'failed');
    assert.match(details(held).tasks[0].last_error,/sound brief/u);
    assert.equal(missions.effects.audition(project,toId(plan),toId(render)).current,false);
    const past=await (await send(heard)).text();
    assert.match(past,/source has changed/u);
    assert.ok(past.includes(b.id+'/preview'));
    if (!live) {
      const automatic=scope('yolo',false);
      const fresh=await post(path,{brief,requestId:randomUUID(),scopeId:automatic});
      await complete(fresh,1);
      const another=path+'/'+toId(fresh);
      const offer=missions.effects.audition(project,toId(fresh));
      const params={...draft,digest:offer.digest,scopeId:automatic,requestId:randomUUID()};
      assert.equal((await send(another,params)).status,409);
      params.scopeId=scope('yolo');
      const queued=await post(another,params);
      assert.equal(details(queued).state,'ready');
      assert.equal(await post(another,params),queued);
      await complete(queued,2);
      assert.equal(prompts.length,4);
      assert.equal(missions.effects.audition(project,toId(fresh)).takes.sounds.length,2);
      assert.equal((await send(room+'?takes='+toId(queued))).status,404);
      const fastPath=another+'/review?takes='+toId(queued);
      const training=another+'/scene?takes='+toId(queued);
      const stamped=await (await send(training)).text();
      const instruction={...note,scopeId:params.scopeId,requestId:randomUUID(),mode:'replay',frame:'12',cue:'147',
        observation:'I want room on a late turn.\n<tag> & a dollar $&',stamp:/name="stamp" value="([a-f0-9]{64})"/u.exec(stamped)[1]};
      const check=await post(fastPath,instruction);
      assert.equal(await post(fastPath,instruction),check);
      assert.equal(details(check).state,'ready');
      assert.equal((await send(scene+'&review='+toId(check))).status,404);
      await complete(check,3);
      const ready=await (await send(training+'&review='+toId(check))).text();
      assert.ok(ready.includes('&lt;tag&gt;'));
      assert.ok(!ready.includes('<tag>'));
      assert.equal(prompts.length,4);
      scope('mission',false);
      assert.equal((await send(fastPath,{...instruction,requestId:randomUUID()})).status,409);
      pick.pair='other';
      const yolo=await post(path,{brief:'A personal recording of my grandmother singing.',requestId:randomUUID(),scopeId:scope('yolo')});
      assert.equal(details(yolo).state,'ready');
      await complete(yolo,1);
      const fallback=path+'/'+toId(yolo);
      assert.match(await (await send(fallback)).text(),/beyond these pairs/u);
      const noPair=missions.effects.audition(project,toId(yolo));
      assert.equal((await send(fallback,{...draft,digest:noPair.digest,scopeId:missions.scope(project).id})).status,409);
      assert.equal(prompts.length,4);
    }
  });
}

for (const live of [false, true]) {
  test((live ? 'native Earshot' : 'local sound mission') + ' gives games and films a private, pinnable WAV',
    { skip: live && !earshot, timeout: 160000 }, async t => {
    const root = await mkdtemp(join(tmpdir(), 'gamebrain-sound-room-'));
    const scratchRoot = join(root, 'work');
    const sourceDirectory = join(root, 'sources');
    const storageDirectory = join(root, 'review');
    const database = join(root, 'studio.sqlite');
    const store = openStudio(database);
    const reviewMedia = createReviewMedia({ storageDirectory });
    const libraryFiles = createLibraryFiles({ storageDirectory: join(root, 'library'), sourceDirectory });
    let generated = 0;
    const sound = createEarshotRunner({ jobs: store.soundJobs, scratchRoot, reviewMedia,
      executable: live ? earshot : process.execPath,
      async execute(tool, argv, options) {
        if (argv[0] === 'make') generated++;
        if (live) return run(tool, argv, options);
        if (argv[0] === '--version') return { stdout: 'earshot 1.0.0' };
        const response = report(Number(argv[4]));
        if (generated > 1) response.why = [];
        await writeFile(join(options.cwd, 'cue.wav'), sample());
        return { stdout: JSON.stringify(response) };
      } });
    const film = ffmpeg ? createFilmRunner({ jobs: store.ffmpegJobs, scratchRoot, libraryFiles, reviewMedia }) : undefined;
    const openBot = { listAgents: async () => [{ id: soundSpecialist.id, name: 'Unverified remote' }] };
    const play = chrome && process.env.GAMEBRAIN_TEST_VITE === '1' && live;
    const studioState = join(root, 'browser-snapshots');
    if (play) await mkdir(studioState);
    const webBuilds = play ? createWebBuilds({ storageDirectory: studioState }) : undefined;
    const browserBuild = play ? createBrowserBuildRunner({ jobs: store.browserBuildJobs, studioState,
      scratchRoot: join(root, 'browser-work'), webBuilds, libraryFiles, loadAsset: store.library.browserAsset }) : undefined;
    const runner = createProductionRunner({ openBot, sound, ffmpeg: film, browserBuild });
    const accessKey = 'gamebrain-sound-room-test-only';
    const server = createStudioServer({ store, runner, accessKey, reviewMedia, libraryFiles, webBuilds });
    let now = Date.now();
    const worker = createMissionWorker({ missions: store.missions, runner, clock: () => now });
    let browser;
    t.after(async () => {
      await browser?.close();
      await runner.stop();
      if (server.listening) await new Promise(resolve => server.close(resolve));
      store.close();
      await rm(root, { recursive: true, force: true });
    });
    await mkdir(sourceDirectory);
    assert.deepEqual((await runner.listAgents()).filter(agent => agent.id === soundSpecialist.id), [soundSpecialist]);
    assert.deepEqual((await createProductionRunner({ openBot }).listAgents()).filter(agent => agent.id === soundSpecialist.id), []);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    let cookie;
    const send = (path, fields, anonymous = false, options = {}) => fetch(origin + path, {
      method: fields ? 'POST' : 'GET', redirect: 'manual', body: fields && new URLSearchParams(fields),
      headers: { Origin: origin, Cookie: anonymous ? '' : cookie, ...options }
    });
    const post = async (path, fields) => {
      const response = await send(path, fields);
      assert.equal(response.status, 303, (await response.text()).slice(-550));
      return response.headers.get('location');
    };
    cookie = (await send('/studio/sign-in', { key: accessKey }, true)).headers.get('set-cookie').split(';')[0];
    const newProject = media => store.createProject({ title: 'Last Train', media, creator: 'Studio', description: 'A platform at closing time.' });
    const project = newProject('film');
    const game = newProject('game');
    const base = '/studio/projects/' + project;
    const pagePath = base + '/content/sounds';
    const gamePath = pagePath.replace(project, game);
    const scope = (id, mode) => store.missions.saveScope(id, { workspace: root, mode,
      agentIds: [soundSpecialist.id, ...(film ? [ffmpegSpecialist.id] : [])], actions: ['render'] });
    const input = { scopeId: '', requestId: randomUUID(), title: 'Last Train · platform bell',
      prompt: 'a small brass bell', seconds: '2.5', seed: '21' };
    assert.equal((await send(pagePath, input)).status, 409);
    assert.equal((await send(pagePath, input, true)).status, 401);
    input.scopeId = scope(project, 'mission');
    assert.equal((await send(pagePath, { ...input, scopeId: 'older-scope' })).status, 409);
    assert.equal((await send(pagePath, { ...input, script: '--spec file.json' })).status, 400);
    assert.match(await (await send(base + '/team/sound-effects-designer')).text(), /content\/sounds/u);
    const initial = await (await send(pagePath + '?example=bell')).text();
    assert.match(initial, /Review sound mission/u);
    assert.match(initial, /example=signal#brief/u);
    assert.match(initial, /example=answer#brief/u);
    const answer = await (await send(pagePath + '?example=answer')).text();
    assert.match(answer, /single deep bronze church bell in D/u);
    assert.match(answer, /name="seed"[^>]*value="127"/u);
    const distant = await (await send(pagePath + '?example=signal')).text();
    assert.match(distant, /one strong strike with a long hum/u);
    assert.match(distant, /name="seed"[^>]*value="72"/u);
    input.requestId = /name="requestId" value="([0-9a-f-]{36})"/u.exec(initial)[1];
    const mission = await post(pagePath, input);
    assert.equal(await post(pagePath, input), mission);
    assert.equal((await send(pagePath, { ...input, seed: '22' })).status, 409);
    const details = (path, id = project) => store.missions.details(id, path.split('/').at(-1));
    const pageText = await (await send(mission)).text();
    assert.match(pageText, /a small brass bell/u);
    assert.doesNotMatch(pageText, /providerCredits|Add specialist task|Remove task|private-tool-data/u);
    assert.equal(await worker.tick(), false);
    assert.equal(generated, 0);
    const authorize = path => post(path + '/authorize', { mode: 'mission', reviewed: details(path).reviewKey });
    const finish = async (path, id) => {
      assert.equal(await worker.tick(), true);
      await runner.stop();
      now += 4000;
      assert.equal(await worker.tick(), true);
      const task = details(path, id).tasks[0];
      assert.equal(task.run_state, 'completed', task.answer);
      return task;
    };
    await authorize(mission);
    const task = await finish(mission);
    assert.equal(generated, 1);
    const take = store.content.soundTake(project, task.delivery_id);
    assert.equal(take.sound, 'bell/shop');
    assert.equal(take.durationIgnored, true);
    assert.equal(take.audio.type, 'audio/wav');
    assert.equal(store.content.musicCues(project).length, 0);
    const cuePath = pagePath + '/' + take.id;
    const preview = cuePath + '/preview';
    assert.equal((await send(preview, undefined, true)).status, 401);
    assert.equal((await send(preview.replace(project, game))).status, 404);
    assert.equal((await send(gamePath + '?from=' + take.id)).status, 404);
    assert.equal((await send(gamePath + '/' + take.id + '/library', {})).status, 404);
    const partial = await send(preview, undefined, false, { Range: 'bytes=0-11' });
    assert.equal(partial.status, 206);
    assert.equal(partial.headers.get('content-type'), 'audio/wav');
    assert.equal(Buffer.from(await partial.arrayBuffer()).toString('ascii', 8, 12), 'WAVE');
    const bytes = Buffer.from(await (await send(preview)).arrayBuffer());
    assert.equal(digest(bytes), take.audio.sha256);
    assert.equal(take.durationSeconds, (bytes.length - 44) / 288000);
    assert.match(await (await send(pagePath + '?from=' + take.id)).text(), /value="22"/u);
    t.diagnostic(`${take.sound} · ${take.durationSeconds.toFixed(6)} s · peak ${take.peakDbfs} dBFS at ${take.peakSeconds.toFixed(3)} s · ${take.audio.sha256}`);
    let pinned;
    if (chrome) {
      const { chromium } = await import('playwright-core');
      browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
      const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
      const [name, value] = cookie.split('=');
      await context.addCookies([{ name, value, url: origin }]);
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      await page.goto(origin + mission);
      await page.getByRole('link', { name: 'Listen and pin to Library' }).click();
      const audio = page.locator('audio');
      const duration = await audio.evaluate(async player => {
        player.muted = true;
        await player.play();
        return player.duration;
      });
      assert.ok(Math.abs(duration - take.durationSeconds) < 0.005);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.getByRole('link', { name: 'Try another take' }).click();
      assert.equal(await page.getByRole('spinbutton', { name: 'Seed', exact: true }).inputValue(), '22');
      assert.equal(await page.getByLabel('What makes the sound?').inputValue(), input.prompt);
      await page.getByRole('button', { name: 'Pin WAV to Library' }).click();
      await page.getByText('Source sound mission').waitFor();
      pinned = page.url().slice(origin.length);
    } else {
      pinned = await post(cuePath + '/library', {});
    }
    assert.equal(await post(cuePath + '/library', {}), pinned);
    const [asset, versionId] = pinned.split('#version-');
    assert.deepEqual(Buffer.from(await (await send(asset + '/versions/' + versionId + '/download')).arrayBuffer()), bytes);
    assert.equal(store.library.projectAssets(project).length, 1);
    if (film) {
      await run(process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi',
        '-i', 'color=blue:s=160x120:r=24:d=1.2', '-c:v', 'libx264', '-threads', '1', '-an', join(sourceDirectory, 'film.mp4')]);
      const [clip, id] = (await post('/studio/library/assets', { title: 'Picture', label: 'Original', file: 'film.mp4' })).split('#version-');
      await post(clip + '/versions/' + id + '/pin', { projectId: project });
      const cut = await post(base + '/content/cuts', { title: 'Station', format: 'landscape' });
      await post(cut + '/clips', { versionId: id, start: '0', end: '1' });
      await post(cut + '/audio-cues', { versionId, kind: 'effect', at: '0.25', start: '0', end: '0.45',
        level: '75', fadeIn: '0', fadeOut: '0.05' });
      let render;
      if (chrome) {
        const page = browser.contexts()[0].pages()[0];
        await page.goto(origin + cut);
        const rate = page.getByLabel('Output frame rate');
        assert.equal(await rate.inputValue(), '30');
        await rate.selectOption('24');
        await page.getByRole('button', { name: 'Draft render mission', exact: true }).click();
        await page.getByText('24 frames at 24 fps', { exact: true }).waitFor();
        render = page.url().slice(origin.length);
      } else render = await post(cut + '/render', { frameRate: '24' });
      await authorize(render);
      await finish(render);
      const [mixed] = store.content.renders(project);
      assert.deepEqual([mixed.frameRate, mixed.frameCount], [24, 24]);
      assert.match(await (await send(cut)).text(), /value="24" selected[\s\S]*24 frames at 24 fps/u);
      const tracks = (await inspectMedia(join(storageDirectory, mixed.preview.id))).streams;
      assert.deepEqual(tracks.map(track => track.startSeconds), [0, 0]);
      assert.deepEqual([tracks[0].frameRate, tracks[0].frameCount], ['24/1', 24]);
      assert.deepEqual(mixed.audioCues.map(item => [item.kind, item.version_id, item.sha256]), [['effect', versionId, digest(bytes)]]);
      const decoded = await run(process.env.GAMEBRAIN_FFMPEG ?? 'ffmpeg', ['-nostdin', '-v', 'error', '-i',
        join(storageDirectory, mixed.preview.id), '-map', '0:a:0', '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], { encoding: 'buffer' });
      const audible = (from, to) => {
        for (let offset = from * 96; offset < to * 96; offset += 2) if (Math.abs(decoded.stdout.readInt16LE(offset)) > 100) return true;
        return false;
      };
      assert.equal(audible(0, 205), false);
      assert.equal(audible(245, 550), true);
      assert.equal(audible(760, 950), false);
      if (!live) {
        const second = await post(cut + '/render', { frameRate: '30' });
        await authorize(second);
        await finish(second);
        const [standard, first] = store.content.renders(project);
        assert.deepEqual([standard.frameRate, standard.frameCount], [30, 30]);
        assert.equal(first.preview.sha256, mixed.preview.sha256);
      }
    }
    const auto = scope(game, 'yolo');
    const retry = { ...input, title: 'Power restored', prompt: live ? 'a soft UI tap' : 'a platform bell', scopeId: auto, seed: '29' };
    const autoMission = await post(gamePath, retry);
    assert.equal(details(autoMission, game).state, 'ready');
    await finish(autoMission, game);
    assert.equal(await post(gamePath, retry), autoMission);
    assert.equal(await worker.tick(), false);
    assert.equal(generated, 2);
    const [second] = store.content.soundTakes(game);
    assert.equal(second.seed, 29);
    if (!live) {
      const takePage = await (await send(gamePath)).text();
      assert.match(takePage, /Closest guess/u);
      assert.match(takePage, /Unmatched words · platform/u);
      assert.doesNotMatch(takePage, /private-tool-data/u);
    }
    if (live) {
      const bronze = await post(gamePath, { ...retry, title: 'The water answers', requestId: randomUUID(),
        prompt: 'a single deep bronze church bell in D, dark and distant, one strike', seed: '127', seconds: '2.4' });
      const service = await finish(bronze, game);
      const note = store.content.soundTake(game, service.delivery_id);
      assert.equal(note.sound, 'note/church_bell');
      assert.equal(note.seed, 127);
      assert.equal(note.durationMs, 2400);
      assert.equal(note.durationIgnored, false);
      assert.ok(note.durationSeconds > 2.4);
      const downloaded = Buffer.from(await (await send(gamePath + '/' + note.id + '/preview')).arrayBuffer());
      assert.equal(note.durationSeconds, (downloaded.length - 44) / 288000);
      assert.equal(digest(downloaded), note.audio.sha256);
      assert.match(await (await send(gamePath)).text(), /requested 2\.4 s/u);
      t.diagnostic(note.sound + ' · ' + note.durationSeconds + ' s · ' + note.audio.sha256);
    }
    const original = await readFile(join(storageDirectory, second.audio.id));
    original[48] ^= 1;
    await writeFile(join(storageDirectory, second.audio.id), original);
    assert.equal((await send(gamePath + '/' + second.id + '/library', {})).status, 409);
    assert.equal(store.library.projectAssets(game).length, 0);
    if (play) {
      // Deliberately share the exact film take with this private game.
      await post(asset + '/versions/' + versionId + '/pin', { projectId: game });
      const workspace = join(root, 'weather-signal');
      await cp(new URL('../fixtures/three/weather-signal/', import.meta.url), workspace, {
        recursive: true, filter: path => !/(?:^|[/\\])(?:node_modules|dist)$/u.test(path)
      });
      await promisify(exec)('npm ci --ignore-scripts --no-audit --no-fund', { cwd: workspace, timeout: 60000 });
      store.missions.saveScope(game, { workspace, mode: 'mission', agentIds: [browserBuildSpecialist.id], actions: ['build'] });
      const gameBase = '/studio/projects/' + game;
      const entry = gameBase + '/missions/browser-assets?asset=' + versionId;
      assert.ok((await (await send(asset)).text()).includes(entry));
      assert.match(await (await send(entry)).text(), /value="signal\.wav"/u);
      const build = await post(gameBase + '/missions/browser-assets', { 'asset-0': versionId, 'path-0': 'signal.wav' });
      await post(build + '/authorize', { mode: 'mission', reviewed: details(build, game).reviewKey });
      const packaged = await finish(build, game);
      await post(gameBase + '/revisions', { label: 'Bell on restore', destination: 'browser', notes: 'Shared film and game cue.',
        browserBuildId: packaged.delivery_id });
      const [revision] = store.projectDetails(game).revisions;
      const url = gameBase + '/revisions/' + revision.id + '/play';
      const framePath = /src="(\/screen-assets\/[^"/]+\/)"/u.exec(await (await send(url)).text())[1];
      assert.deepEqual(Buffer.from(await (await send(framePath + 'gamebrain-assets/signal.wav')).arrayBuffer()), bytes);
      const phone = await browser.contexts()[0].newPage();
      phone.setDefaultTimeout(12000);
      await phone.goto(origin + url);
      const screen = phone.frameLocator('iframe');
      const player = screen.locator('audio');
      await player.evaluate(el => {
        el.volume = 0;
        el.dataset.starts = '0';
        el.addEventListener('playing', () => { el.dataset.starts = String(Number(el.dataset.starts) + 1); });
      });
      const pulse = () => screen.locator('#pulse').tap();
      const reset = () => screen.locator('#reset').tap();
      const restore = async () => {
        await screen.locator('#frequency').selectOption('7');
        for (let i = 0; i < 3; i++) await pulse();
        await screen.getByText('Signal restored.', { exact: true }).waitFor();
      };
      await pulse();
      assert.equal(await player.getAttribute('data-starts'), '0');
      await restore();
      await screen.locator('audio[data-starts="1"]').waitFor({ state: 'attached' });
      await pulse();
      await reset();
      assert.equal(await player.evaluate(el => el.paused), true);
      const toggle = screen.getByRole('button', { name: /Restoration sound/u });
      await toggle.tap();
      assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
      await restore();
      assert.equal(await player.getAttribute('data-starts'), '1');
      await toggle.tap();
      await reset();
      await restore();
      await screen.locator('audio[data-starts="2"]').waitFor({ state: 'attached' });
      assert.equal(store.catalog().length, 0);
      t.diagnostic('Three.js · same pinned WAV · two restores with sound, one muted · private build');
    }
    assert.deepEqual(await readdir(scratchRoot), []);
  });
}
