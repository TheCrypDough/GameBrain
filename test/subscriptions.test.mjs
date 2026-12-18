import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clientEnvironment, hostClients, launchClients, ProviderError } from '../src/subscriptions/host.mjs';
import { subscriptionRegistry, assertSubscriptionScope } from '../src/subscriptions/registry.mjs';
import { allRoles } from '../src/subscriptions/routing.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createLocalTextRunner } from '../src/local-text-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';
import { leadReviewTeam } from '../src/lead-review.mjs';
import { roleSkill } from '../src/role-skills.mjs';

const json=JSON.stringify;
const wire=rows=>rows.map(r=>json(r)).join('\n')+'\n';
const modelIds={codex:'gpt-6.1-sol',claude:'claude-sonnet-example',antigravity:'gemini-flash-example'};
function lab() {
  const state={account:'test@example.invalid',version:'1.5.32',extra:true,problem:null};
  const calls=[],questions=[];
  const clients=Object.keys(modelIds).map(kind=>({kind}));
  const host=async ({kind},fn)=>{
    const model=modelIds[kind];
    const auth={email:state.account,subscriptionType:'team',apiProvider:'firstParty'};
    const io={
      host:'temporary-'+kind,
      cwd:await realpath(tmpdir()),
      open(args,callbacks) {
        let selected;
        calls.push({kind,args});
        return {async request(method,data) {
          if (method==='initialize') return {};
          if (method==='account/read') {
            assert.equal(data.refreshToken,false);
            return {account:{type:state.api?'apiKey':'chatgpt',email:selected&&state.swap?'another@example.invalid':state.account,planType:'plus'}};
          }
          if (method==='thread/start') {
            assert.equal(data.ephemeral,true);
            assert.equal(data.approvalPolicy,'never');
            assert.equal(data.sandbox,'read-only');
            assert.equal(data.modelProvider,'openai');
            selected=data.model;
            return {thread:{id:'story',ephemeral:true},cwd:data.cwd,modelProvider:data.modelProvider,
              approvalPolicy:data.approvalPolicy,sandbox:{type:'readOnly',networkAccess:false},
              model:state.problem==='model'?'substitute':selected};
          }
          if (method==='turn/start') {
            assert.equal(data.threadId,'story');
            assert.equal(data.effort,selected==='gpt-6.1-sol'?'high':undefined);
            const packet=data.input[0].text;
            questions.push({kind,args,packet,selected});
            const turn={id:'a',status:state.problem==='error'?'failed':'completed'};
            const emit=(method,extra={})=>callbacks.onNotification({method,params:{turnId:'a',threadId:'story',...extra}});
            emit('turn/started');
            if (state.problem==='route') emit('model/rerouted');
            emit('item/completed',{item:{type:state.problem==='tool'?'commandExecution':'agentMessage',
              text:state.reply??'Wait for the latch to click before the ferry moves.'}});
            emit('turn/completed',{turn});
            return {turn};
          }
          assert.equal(method,'model/list');
          return data.cursor?{data:[{model:'gpt-other'},{model:'gpt-hidden',hidden:true}]}:
            {data:[{model},{model:'--command'},{model:'gpt-ignore /key'}],nextCursor:state.extra?'page2':null};
        },notify(m){assert.equal(m,'initialized')},async stop(){}};
      },
      async run(args,input) {
        calls.push({kind,args});
        if (args[0]==='--version') {
          if (state.missing===kind) throw new ProviderError('missing');
          return kind+' '+state.version;
        }
        if (args.includes('auth')) return json({...auth,loggedIn:true,authMethod:state.api?'api_key':'claude.ai'});
        if (args.includes('login')) {
          assert.deepEqual(args,['login','--status']);
          if (state.logout) throw new ProviderError('failed');
          return state.api?'API key':'Signed in as '+state.account;
        }
        if (args[0]==='models') return 'Available models\n  '+model+'   Gemini Flash\n  some-other-model\n';
        if (kind==='claude' && args.includes('--input-format')) {
          const init=JSON.parse(input);
          assert.equal(init.request.subtype,'initialize');
          return wire([{type:'control_response',response:{subtype:'success',request_id:init.request_id,response:{
            account:auth,current_permission_mode:'dontAsk',
            models:[{value:'sonnet',resolvedModel:model},{value:model},{value:'default'}]
          }}}]);
        }
        const selected=args[args.indexOf('--model')+1];
        const packet=kind==='antigravity'?JSON.parse(input).message.content:input;
        questions.push({kind,args,packet,selected});
        const reply=state.reply??'Wait for the latch to click before the ferry moves.';
        const observed=state.problem==='model'?'another-client':selected;
        assert.notEqual(kind,'codex');
        if (kind==='claude') return wire([
          {type:'system',subtype:'init',permissionMode:'dontAsk',model:observed,tools:[],mcp_servers:[]},
          {type:'assistant',message:{model:observed,content:[{type:state.problem==='tool'?'tool_use':'text',text:reply}]}},
          {type:'result',subtype:'success',is_error:state.problem==='error',result:reply,num_turns:1}]);
        return wire([{event:'init',init:{model:observed,permission_mode:'request-review'}},
          {event:'step_update',step_update:{step_type:state.problem==='tool'?'tool':'agent_response'}},
          {event:'result',result:{status:state.problem==='error'?'FAILURE':'SUCCESS',num_turns:1,response:reply}}]);
      }
    };
    return fn(io).catch(error=>{
      if (error instanceof assert.AssertionError || error instanceof ProviderError) throw error;
      throw new ProviderError('failed');
    });
  };
  return {registry:subscriptionRegistry(clients,host),calls,questions,state};
}

function payload(route,format) {
  return {digest:route.digest,format,messages:[
    {role:'system',content:'A private task for one specialist.'},
    {role:'user',content:'{"question":"A synthetic test beat"}'}
  ]};
}

test('native clients are opt-in and their child environment excludes API billing and Studio credentials',()=>{
  assert.deepEqual(hostClients({}),[]);
  assert.deepEqual(launchClients([],{}).map(c=>c.kind),Object.keys(modelIds));
  assert.deepEqual(launchClients([],{GAMEBRAIN_SUBSCRIPTIONS:'codex'}).map(c=>c.kind),['codex']);
  assert.throws(()=>launchClients([],{GAMEBRAIN_SUBSCRIPTIONS:''}));
  assert.throws(()=>launchClients(['--claude-wsl=Ubuntu/../other'],{}));
  assert.throws(()=>launchClients(['--executable=example'],{}));
  assert.throws(()=>createLocalTextRunner({roleBackends:new Map([['sub-'+'0'.repeat(24),{provider:'ollama'}]])}));
  assert.deepEqual(hostClients({GAMEBRAIN_SUBSCRIPTIONS:'codex,claude,antigravity'}).map(c=>c.kind),Object.keys(modelIds));
  for (const bad of ['claude,claude','gemini','__proto__','-p','codex,','constructor']) {
    assert.throws(()=>hostClients({},bad));
  }
  assert.throws(()=>hostClients({GAMEBRAIN_SUBSCRIPTION_CODEX:'cmd /c x'},'codex'));
  assert.throws(()=>hostClients({GAMEBRAIN_CLAUDE_WSL:'test',GAMEBRAIN_SUBSCRIPTION_CLAUDE:'/home/guest/../bad/claude'},'claude'));
  for(const kind of Object.keys(modelIds)){
    const env=clientEnvironment(kind,{HOME:'home',SECRET:'no',GAMEBRAIN_STUDIO_KEY:'no',ANTHROPIC_API_KEY:'no',
      CODEX_API_KEY:'no',OPENAI_API_KEY:'no',CLAUDE_CODE_OAUTH_TOKEN:'no',GEMINI_API_KEY:'no',GOOGLE_APPLICATION_CREDENTIALS:'no',
      ANTHROPIC_BASE_URL:'no',OPENAI_BASE_URL:'no',CLAUDE_CODE_USE_BEDROCK:'1',NODE_OPTIONS:'no',LD_PRELOAD:'no'});
    assert.deepEqual(env,{HOME:'home'});
  }
  const plan={provider:'claude',specialistSkill:{id:'demo'},consultation:{roleId:'screenwriter'}};
  assert.doesNotThrow(()=>assertSubscriptionScope(plan,'plan'));
  for(const blocked of [{consultation:null},{artInspection:{}},{canvasReplyPlan:{}},{qaPlanning:{}},{sourceCoordination:{}},
    {council:{}},{specialistWork:{roleId:'screenwriter'}},{consultation:{roleId:'screenwriter',opinion:{}}},
    {consultation:null,specialistWork:{roleId:'screenwriter',writingReview:{}}}]) {
    assert.throws(()=>assertSubscriptionScope({...plan,...blocked},'plan'));
  }
});

test('the account view identifies a WSL client without exposing the workstation profile',async()=>{
  const registry=subscriptionRegistry([{kind:'claude',wsl:{distro:'Ubuntu',user:'vaultuser',file:'/home/vaultuser/.local/bin/claude'}}],
    async()=>{throw new ProviderError('login')});
  await registry.refresh();
  const info=registry.status();
  assert.equal(info.find(c=>c.kind==='claude').inWsl,true);
  assert.doesNotMatch(json(info),/vaultuser|Ubuntu|\.local/u);
  assert.equal(info.find(c=>c.kind==='codex').inWsl,undefined);
});

test('account checks are independent, skip hidden models, expose no account details and never generate text',async()=>{
  const {registry,state,questions}=lab();
  await registry.refresh();
  assert.deepEqual(registry.status().map(x=>x.models.length),[2,1,1]);
  assert.deepEqual(registry.options().map(x=>x.model),[modelIds.codex,'gpt-other',modelIds.claude,modelIds.antigravity]);
  assert.doesNotMatch(json(registry.status()),/test@example|gpt-hidden|gpt-ignore|Signed in as|email|orgId/u);
  const old=registry.get(registry.options()[0].id);
  state.swap=true;
  await assert.rejects(old.complete(payload(old)),/account, client or model changed/u);
  assert.equal(registry.status()[0].code,'changed');
  assert.equal(registry.get(old.id),undefined);
  state.swap=false;
  await registry.refresh('codex');
  state.account='second@example.invalid';
  await assert.rejects(old.complete(payload(old)),/account, client or model changed/u);
  await assert.rejects(registry.verifyChoice(old.id),/changed/u);
  await assert.rejects(old.installedDigest(),/changed/u);
  state.api=true;
  await registry.refresh();
  assert.deepEqual(registry.status().map(x=>x.code),['account','account','account']);
  assert.deepEqual(registry.options(),[]);
  state.api=false;
  state.logout=true;
  state.missing='claude';
  await registry.refresh();
  assert.deepEqual(registry.status().map(x=>x.code),['ready','missing','login']);
  assert.equal(questions.length,0);
});

test('each CLI gets one text request on stdin and rejects errors, tools and changed versions',async()=>{
  const {registry,state,questions}=lab();
  await registry.refresh();
  for(const {id,provider,model} of registry.options()){
    const route=registry.get(id);
    const answer=await route.complete(payload(route));
    assert.match(answer.message.content,/latch/u);
    const {args,packet,selected}=questions.at(-1);
    assert.ok(!json(args).includes('synthetic'));
    assert.ok(packet.includes('synthetic') && selected===model);
    if(provider==='codex'){
      for(const f of ['app-server','plugins','hooks','shell_tool','multi_agent'])assert.ok(args.includes(f));
      assert.doesNotMatch(json(args),/forced_login_method/u);
    }else if(provider==='claude'){
      assert.ok(args.includes('--safe-mode')&&args.includes('--no-session-persistence')&&args.includes('--strict-mcp-config'));
      assert.equal(args[args.indexOf('--tools')+1],'');
    }else {
      const settings=JSON.parse(args[args.indexOf('--settings')+1]);
      assert.equal(settings.toolPermission,'request-review');
      assert.equal(settings.agentMode,'');
      assert.ok(args.includes('--sandbox'));
      assert.ok(settings.permissions.deny.includes('command(*)')&&settings.permissions.deny.includes('mcp(*)'));
    }
    for(const problem of ['tool','error','model',...(provider==='codex'?['route']:[])]){
      state.problem=problem;
      await assert.rejects(route.complete(payload(route)),ProviderError);
      await registry.refresh(provider);
    }
    state.problem=null;
    await assert.rejects(route.complete(payload(route,{type:'object'})),ProviderError);
    state.reply='{"decision":"try"}';
    assert.equal((await route.complete(payload(route,{type:'object'}))).message.content,state.reply);
    assert.match(questions.at(-1).packet,/schema/u);
    state.reply=null;
    const count=questions.length;
    state.version='1.5.44';
    await assert.rejects(route.complete(payload(route)),/changed/u);
    assert.equal(questions.length,count);
    state.version='1.5.32';
    await registry.refresh(provider);
  }
});

async function studio(t,{backend,media='film',database=':memory:'}={}) {
  const workspace=await realpath(await mkdtemp(join(tmpdir(),'gb-provider-check-')));
  const {registry,state,questions}=lab();
  await registry.refresh();
  const store=openStudio(database);
  const {missions}=store;
  const conversations=missions.consultations;
  const localText=createLocalTextRunner({jobs:store.ollamaJobs,subscriptions:registry,backend});
  const runner=createProductionRunner({localText,openBot:{async listAgents(){return []}}});
  const worker=createMissionWorker({missions,runner,interval:0});
  const accessKey=randomUUID();
  const server=createStudioServer({runner,store,accessKey}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    await new Promise(done=>server.close(done));
    await runner.stop();
    store.close();
    await rm(workspace,{recursive:true,force:true,maxRetries:3});
  });
  const fields={title:'The last ferry',creator:'Studio',media,description:'Can we board without being seen?'};
  const one=store.createProject(fields);
  const two=store.createProject({...fields,title:'The last train',media:'game'});
  const origin='http://127.0.0.1:'+server.address().port;
  const base='/studio/projects/'+one;
  const page=base+'/providers';
  const writer=base+'/team/screenwriter';
  const director=base+'/team/film-director';
  let cookie='';
  const send=(path,body)=>fetch(origin+path,{method:body?'POST':'GET',body:body&&new URLSearchParams(body),
    headers:{Origin:origin,Cookie:cookie},redirect:'manual'});
  assert.equal((await send(page)).headers.get('location'),'/studio/sign-in');
  assert.equal((await send(page+'/refresh',{provider:'codex'})).status,401);
  cookie=(await send('/studio/sign-in',{key:accessKey})).headers.get('set-cookie').split(';')[0];
  const stamp=()=>conversations.routing(one).stamp;
  const get=kind=>registry.options().find(v=>v.provider===kind);
  const save=async (path,body)=>{
    const reply=await send(path,body);
    assert.equal(reply.status,303,(await reply.text()).slice(-500));
    return reply.headers.get('location');
  };
  const choose=(path,provider)=>save(path+'/model',{modelId:get(provider).id,stamp:stamp(),allow:'yes'});
  const scopeId=missions.saveScope(one,{workspace,mode:'yolo',actions:['plan'],agentIds:[...leadReviewTeam.map(x=>x.id),specialistConsultant.id]});
  async function tick() {
    for(let i=0;i<2;i++){assert.equal(await worker.tick(),true);await runner.stop()}
  }
  const question=(provider,message)=>({id:randomUUID(),message,connection:get(provider).digest});
  return {workspace,registry,conversations,missions,scopeId,store,runner,origin,cookie,one,two,base,page,writer,director,get,save,choose,
    send,question,tick,questions,state,stamp};
}

test('Studio checks permissions and pins individual and team choices to the right project, including leadership',async t=>{
  const {registry,runner,base,one,two,conversations,save,choose,send,page,stamp,writer,get,questions,scopeId,missions,store}=await studio(t);
  assert.ok((await runner.listAgents()).some(a=>a.id===specialistConsultant.id));
  const home=await (await send(page)).text();
  for (const {kind} of registry.status()) assert.ok(home.includes('client-'+kind));
  assert.doesNotMatch(home,/test@example|orgId|subscriptionType|gb-catalogue/u);
  assert.equal((await send(page+'/refresh',{provider:'other'})).status,400);
  await save(page+'/refresh',{provider:'antigravity'});
  assert.equal((await send(writer+'/model',{modelId:get('codex').id,stamp:stamp()})).status,409);
  assert.equal((await send(writer+'/model',{modelId:get('codex').id,allow:'yes'})).status,409);
  assert.equal((await send(writer+'/model',{modelId:get('codex').id,stamp:stamp(),allow:'yes',key:'bad'})).status,400);
  const all={group:'all',stamp:stamp(),modelId:get('antigravity').id};
  const preview=async (choice,count)=>{
    const response=await send(page+'/review',choice);
    assert.equal(response.status,200);
    const markup=await response.text();
    assert.ok(markup.includes(count+' roles will change'));
    return {...choice,receipt:markup.match(/name="receipt" value="([0-9a-f]{64})"/u)[1]};
  };
  const before=await preview(all,170);
  assert.equal(conversations.routing(one).selected.size,0);
  await choose(writer,'claude');
  assert.equal((await send(page+'/save',{...before,allow:'yes'})).status,409);
  all.stamp=stamp();
  const after=await preview(all,169);
  for (const attempt of [after,{...all,allow:'yes'},{...after,replace:'yes',allow:'yes'},
    {...after,modelId:get('codex').id,allow:'yes'},{...after,group:'leadership',allow:'yes'}]) {
    assert.equal((await send(page+'/save',attempt)).status,409);
  }
  await save(page+'/save',{...after,allow:'yes'});
  assert.equal(conversations.routing(two).selected.size,0);
  assert.equal(conversations.routing(one).selected.size,allRoles.length);
  assert.equal(conversations.modelReference(one,'screenwriter').provider,'claude');
  assert.equal(conversations.modelReference(one,'film-director').provider,'antigravity');
  assert.equal(conversations.modelReference(one,'production-evidence-judge'),undefined);
  await save(page+'/save',{...await preview({group:'leadership',stamp:stamp(),modelId:get('codex').id,replace:'yes'},4),allow:'yes'});
  await choose(base+'/team/producer-coordinator','claude');
  const briefId=store.postBrief(one,{id:randomUUID(),brief:'Rehearse the landing in a single shot.'});
  const review=missions.draftLeadReview(one,{briefId,scopeId,
    assignments:[{number:1,agentId:specialistConsultant.id,name:specialistConsultant.name,actions:['plan']}]});
  const selected=missions.details(one,review).tasks.map(task=>JSON.parse(task.input).specialistModel.provider);
  assert.deepEqual(selected,['claude','codex','codex']);
  await save(page+'/save',await preview({group:'all',stamp:stamp(),modelId:'',replace:'yes'},170));
  assert.equal(conversations.routing(one).selected.size,0);
  assert.deepEqual(missions.details(one,review).tasks.map(task=>JSON.parse(task.input).specialistModel.provider),selected);
  assert.equal(questions.length,0);
});

test('only an accepted model reply gives this project a link to the exact task', async t=>{
  const {get,save,send,question,choose,writer,base,page,one,two,conversations,tick,state,questions,registry,store}=await studio(t);
  const read=async (path=page)=>(await send(path)).text();
  const empty=async (path=page)=>{
    const html=await read(path);
    assert.match(html,/No confirmed reply in this project/u);
    assert.doesNotMatch(html,/Last confirmed reply|View reply|Has replied/u);
  };
  await empty();
  const path=base+'/team/player-researcher';
  await choose(path,'codex');
  const sum='Compare first attempts. Original 12 of 20. Variant 13 of 20.';
  await save(path,question('codex',sum));
  await tick();
  const last=role=>conversations.thread(one,role,1).messages.at(-1);
  assert.match(last('player-researcher').answer,/5 percentage points higher/u);
  assert.equal(questions.length,0);
  await empty();

  const model=get('codex');
  await choose(writer,'codex');
  const ask='What happens if a passenger is found on the launch?';
  await save(writer,question('codex',ask));
  await choose(writer,'claude');
  await empty();
  await tick();
  const first=last('screenwriter');
  const task=store.missions.details(one,first.mission_id).tasks[0];
  const href=base+'/missions/'+first.mission_id+'#task-'+task.id;
  const html=await read();
  assert.ok(html.includes('href="'+href+'"'));
  assert.match(html,/Last confirmed reply[^]+gpt-6\.1-sol[^]+UTC/u);
  assert.match(html,/gpt-other<\/code> · No confirmed reply/u);
  for(const text of [ask,model.digest,first.answer,'test@example.invalid']) assert.ok(!html.includes(text));
  await empty('/studio/projects/'+two+'/providers');

  const original=state.account;
  state.account='elsewhere@example.invalid';
  await registry.refresh('codex');
  await empty();
  state.account=original;
  await registry.refresh('codex');
  assert.ok((await read()).includes(href));
  const originalVersion=state.version;
  state.version='1.7.0';
  await registry.refresh('codex');
  await empty();
  state.version=originalVersion;
  await registry.refresh('codex');
  assert.ok((await read()).includes(href));
  assert.equal(questions.length,1);
  await choose(writer,'codex');
  await save(writer,question('codex','How does the lead character notice a stowaway?'));
  await tick();
  const later=last('screenwriter');
  const updated=await read();
  assert.ok(!updated.includes(href));
  assert.ok(updated.includes('/missions/'+later.mission_id+'#task-'));
  assert.equal(questions.length,2);
});

test('the last provider reply survives reopening the database with only task references and time in the history',async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'gb-provider-history-')));
  const database=join(root,'studio.sqlite');
  try {
    let one,two,expected;
    await t.test('finish a real project task with the simulated Gemini client',async run=>{
      const s=await studio(run,{database});
      ({one,two}=s);
      await s.choose(s.writer,'antigravity');
      await s.save(s.writer,s.question('antigravity','How can the audience tell this launch is empty?'));
      await s.tick();
      const replies=s.conversations.subscriptionReplies(one);
      assert.equal(replies.size,1);
      expected=replies.get(s.get('antigravity').digest);
      assert.deepEqual(Object.keys(expected).sort(),['answered','missionId','taskId']);
      assert.ok(Number.isSafeInteger(expected.answered));
    });
    const store=openStudio(database);
    try {
      const {registry,questions}=lab();
      await registry.refresh();
      const same=registry.options().find(item=>item.provider==='antigravity');
      const history=store.missions.consultations.subscriptionReplies(one);
      assert.deepEqual(history.get(same.digest),expected);
      assert.equal(store.missions.consultations.subscriptionReplies(two).size,0);
      assert.equal(questions.length,0);
    } finally { store.close(); }
  } finally { await rm(root,{recursive:true,force:true,maxRetries:3}); }
});

test('a producer, creative director and studio lead exchange text across three pinned clients and leave the decision to the creator',async t=>{
  const {base,one,choose,tick,questions,scopeId,missions,store,state,workspace,page,send}=await studio(t);
  const routes=['claude','antigravity','codex'];
  for (const [index,role] of leadReviewTeam.entries()) await choose(base+'/team/'+role.guideRoleId,routes[index]);
  const briefId=store.postBrief(one,{id:randomUUID(),brief:'Make the missing passenger clear before the boat lands.'});
  const review=missions.draftLeadReview(one,{briefId,scopeId,
    assignments:[{number:1,agentId:specialistConsultant.id,name:specialistConsultant.name,actions:['plan']} ]});
  const tasks=[{assignment:1,action:'plan',instructions:'Storyboard two shots and propose a silent viewing check.'}];
  const replies=['Keep the ramp closed until the final bell.','Hold on the empty seat beside a wet coat.',
    json({recommendation:2,rationale:'The coat tells the story even with sound muted.',options:[
      {title:'The bell',goal:'Use a missed signal.',tradeoff:'Requires sound.',tasks},
      {title:'The coat',goal:'Show the missing passenger.',tradeoff:'Needs a close-up.',tasks}
    ]})];
  for (const [index,result] of replies.entries()) {
    state.reply=result;
    await tick();
    const task=missions.details(one,review).tasks[index];
    assert.equal(task.run_state,'completed',task.answer);
    assert.equal(questions[index].kind,routes[index]);
    assert.ok(!questions[index].packet.includes(workspace));
    if (index) assert.ok(questions[index].packet.includes(replies[index-1]));
  }
  const decision=missions.details(one,review);
  assert.equal(questions.length,3);
  assert.match(decision.tasks.at(-1).answer,/The coat/u);
  const last=decision.tasks.at(-1);
  assert.equal(JSON.parse(last.lead_proposal).options.length,2);
  assert.deepEqual(JSON.parse(last.proposal_missions),{});
  const models=await (await send(page)).text();
  assert.equal(models.match(/Last confirmed reply/gu)?.length,3);
  for(const task of decision.tasks) assert.ok(models.includes('/missions/'+review+'#task-'+task.id));
  for(const text of replies) assert.ok(!models.includes(text));
});

test('Canvas can ask a named game crew with subscriptions alone and flags an unassigned role before dispatch',async t=>{
  const {base,one,store,runner,choose,send,save,scopeId,questions,tick,state,missions}=await studio(t,{media:'game'});
  assert.equal(runner.localTextConfigured,false);
  assert.equal(runner.specialistTextConfigured,true);
  const note=store.postBrief(one,{id:randomUUID(),brief:'Signal the hidden passage as the player moves.'});
  const route=base+'/conversation/question/brief/'+note;
  const form={question:'How should the player notice the hidden passage?',scopeId,requestId:randomUUID(),
    'role-level-designer':'yes','role-gameplay-designer':'yes'};
  await choose(base+'/team/level-designer','claude');
  const missing=await send(route,form);
  assert.equal(missing.status,409);
  assert.match(await missing.text(),/Gameplay Designer/u);
  await choose(base+'/team/gameplay-designer','antigravity');
  const url=await save(route,form);
  const id=url.split('/').at(-1);
  assert.equal(questions.length,0);
  state.reply='Show the draft bending a curtain before the turn.';
  await tick();
  state.reply='Let a player part the curtain and look through before stepping inside.';
  await tick();
  const decision=missions.details(one,id);
  assert.ok(decision.complete,decision.tasks.map(x=>x.answer).join(' / '));
  assert.deepEqual(questions.map(x=>x.kind),['claude','antigravity']);
  assert.ok(questions[0].packet.includes(form.question));
});

test('a local game crew can delegate one role to a subscription without automatic fallback in either direction',async t=>{
  const local=[];
  const backend={model:'installed-model',provider:'ollama',async installedDigest(){return 'a'.repeat(64)},
    async complete(request) {
      local.push(request);
      return {complete:true,message:{role:'assistant',content:'Let the player hear the chain clink before the boat is visible.'}};
    }};
  const {writer,base,choose,questions,save,state,question,tick,conversations,one,stamp,runner}=await studio(t,{media:'game',backend});
  assert.ok(runner.localTextConfigured);
  await choose(writer,'claude');
  const npc=base+'/team/npc-writer';
  await save(npc,{id:randomUUID(),message:'How can a rower answer without speaking?'});
  await tick();
  assert.equal(local.length,1);
  assert.equal(questions.length,0);
  await save(writer,question('claude','How should the passenger react to a loose chain?'));
  state.missing='claude';
  await tick();
  const last=()=>conversations.thread(one,'screenwriter',1).messages.at(-1);
  assert.equal(last().run_state,'failed');
  assert.equal(local.length,1);
  assert.equal(questions.length,0);
  await save(writer+'/model',{modelId:'',stamp:stamp()});
  await save(writer,{id:randomUUID(),message:'How should the passenger react to a loose chain?'});
  await tick();
  assert.equal(last().run_state,'completed',last().answer);
  assert.equal(local.length,2);
  assert.equal(questions.length,0);
});

test('a rejected claim of execution never triggers a second subscription turn',async t=>{
  const {one,base,choose,question,save,tick,conversations,questions,state,send,page}=await studio(t);
  for(const [kind,role] of [['codex','test-engineer'],['claude','accessibility-qa-specialist'],['antigravity','audio-mixer']]){
    const target=base+'/team/'+role;
    await choose(target,kind);
    state.reply='I tested it on the workstation. The result is excellent.';
    const before=questions.length;
    await save(target,question(kind,'The menu goes silent after a switch. What would you contribute?'));
    await tick();
    const last=conversations.thread(one,role,1).messages.at(-1);
    assert.equal(last.run_state,'failed',role);
    assert.match(last.answer,/follow-up generation/u);
    assert.equal(last.shared_at,null);
    assert.ok(!last.answer.includes(state.reply));
    assert.equal(questions.length,before+1);
    assert.equal(questions.at(-1).kind,kind);
    assert.doesNotMatch(await (await send(page)).text(),/View reply|Last confirmed reply/u);
  }
});

test('queued film questions retain their original client, later turns switch and account drift stops dispatch',async t=>{
  const {one,writer,send,choose,question,save,tick,conversations,questions,workspace,state,missions}=await studio(t);
  const body={id:randomUUID(),message:'How would you show that someone secretly boarded the last ferry?'};
  assert.equal((await send(writer,body)).status,409);
  await choose(writer,'codex');
  assert.equal((await send(writer,body)).status,409);
  const first=question('codex',body.message);
  await save(writer,first);
  await choose(writer,'claude');
  assert.equal((await send(writer,first)).status,409);
  assert.equal(questions.length,0);
  await tick();
  const latest=()=>conversations.thread(one,'screenwriter',1).messages.at(-1);
  assert.equal(latest().run_state,'completed',latest().answer);
  assert.equal(latest().shared_at,null);
  assert.equal(questions[0].kind,'codex');
  assert.ok(questions[0].packet.includes(first.message));
  assert.ok(questions[0].packet.includes(roleSkill('screenwriter').steps[0]));
  assert.ok(!questions[0].packet.includes(workspace));
  assert.equal(missions.details(one,latest().mission_id).tasks[0].model_provider,'ChatGPT / Codex');
  await save(writer,question('claude','Give me another way to hide the stowaway.'));
  await tick();
  assert.equal(latest().run_state,'completed',latest().answer);
  assert.equal(questions[1].kind,'claude');
  assert.ok(questions[1].packet.includes(first.message));
  assert.match(await (await send(writer)).text(),/Assigned to ChatGPT · Codex/u);
  await choose(writer,'antigravity');
  await save(writer,question('antigravity','What changes if the captain sees the ticket?'));
  await tick();
  assert.equal(latest().run_state,'completed',latest().answer);
  assert.equal(questions[2].kind,'antigravity');
  await save(writer,question('antigravity','What if the captain is missing instead?'));
  state.account='a-different-account@example.invalid';
  await tick();
  assert.equal(latest().run_state,'failed');
  assert.match(latest().answer,/changed/u);
  assert.equal(questions.length,3);
});

test('an owner can review a department and pick a different model for a single role on phone and desktop',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:60000},async t=>{
  const {chromium}=await import('playwright-core');
  const {origin,cookie,base,writer,page,one,conversations,questions,get,tick}=await studio(t);
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  ui.setDefaultTimeout(6000);
  await ui.context().addCookies([{name:cookie.split('=')[0],value:cookie.split('=')[1],url:origin}]);
  const outside=[];
  await ui.route('**/*',route=>{
    if(new URL(route.request().url()).origin===origin) return route.continue();
    outside.push(route.request().url());return route.abort();
  });
  const fits=async()=>assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await ui.goto(origin+base+'/team');
  await ui.getByRole('link',{name:'Providers & models'}).tap();
  await ui.waitForURL(origin+page);
  const area=ui.locator('#assign');
  for(const width of [320,375,768,1280]){
    await ui.setViewportSize({width,height:812});await fits();
    await ui.locator('#client-claude details summary').tap();
    await fits();
  }
  await ui.setViewportSize({width:375,height:812});
  await ui.getByRole('button',{name:'Refresh Claude Code'}).tap();
  await ui.waitForURL(origin+page+'#client-claude');
  const label=await area.locator('select[name=group] option').allTextContents();
  assert.ok(label.some(x=>x.startsWith('Project leads')));
  await area.locator('select[name=group]').selectOption('leadership');
  await area.locator('select[name=modelId]').selectOption(get('codex').id);
  await area.getByRole('button',{name:'Review assignments'}).tap();
  const review=ui.locator('#confirm');
  await review.waitFor();
  await fits();
  assert.match(await review.innerText(),/4 roles will change/u);
  assert.equal(conversations.routing(one).selected.size,0);
  await review.getByRole('checkbox').check();
  await review.getByRole('button',{name:'Confirm assignments'}).tap();
  await ui.waitForURL(origin+page+'?saved=1');
  assert.equal(conversations.routing(one).selected.size,4);
  await ui.locator('#assignments details').first().locator('summary').tap();
  await fits();
  await ui.goto(origin+writer+'#specialist-model');
  const panel=ui.locator('#specialist-model');
  if(!await panel.evaluate(el=>el.open)) await panel.locator('summary').first().tap();
  await panel.locator('select').selectOption(get('claude').id);
  await panel.getByRole('checkbox').check();
  await panel.getByRole('button',{name:'Save specialist model'}).tap();
  await ui.locator('#ask-specialist input[name=connection]').waitFor({state:'attached'});
  await fits();
  assert.match(await ui.locator('#ask-specialist').innerText(),/goes to Claude Code/u);
  await ui.locator('#ask-specialist textarea[name=message]').fill('How could the captain find out who boarded?');
  await ui.locator('#ask-specialist .action').last().tap();
  await ui.waitForURL(url=>url.hash.startsWith('#message-'));
  await tick();
  await ui.reload();
  assert.match(await ui.locator('body').innerText(),/Assigned to Claude Code/u);
  await ui.goto(origin+page+'#client-claude');
  const client=ui.locator('#client-claude');
  assert.match(await ui.locator('.provider-strip a[href="#client-claude"]').innerText(),/Has replied/u);
  assert.match(await ui.locator('.provider-strip a[href="#client-codex"]').innerText(),/No reply yet/u);
  for(const width of [320,375,768,1280]){
    await ui.setViewportSize({width,height:812});await fits();
    assert.equal(await client.locator('.provider-history time').count(),1);
    assert.match(await client.innerText(),/Last confirmed reply[^]*claude-sonnet-example/u);
  }
  await ui.setViewportSize({width:375,height:812});
  await client.locator('.provider-history a').tap();
  await ui.waitForURL(url=>url.pathname.startsWith(base+'/missions/')&&url.hash.startsWith('#task-'));
  const anchor=new URL(ui.url()).hash;
  await ui.locator(anchor).waitFor();
  assert.match(await ui.locator(anchor).innerText(),/latch to click/u);
  await ui.goto(origin+base+'/team');
  assert.match(await ui.locator('[data-person="screenwriter"]').textContent(),/Claude Code/u);
  assert.match(await ui.locator('.tr-disclosure').last().textContent(),/subscription models/u);
  const download=await ui.request.get(origin+'/studio/crew-planner.html');
  assert.equal(download.status(),200);
  const planner=await download.text();
  assert.ok(!planner.includes(base) && !planner.includes(get('claude').id));
  assert.doesNotMatch(planner,/test@example|Roles with subscription models|ChatGPT · Codex/u);
  await ui.goto(origin+base+'/canvas');
  await ui.locator('[data-address]').tap();
  const pick=ui.locator('[data-member="screenwriter"]');
  assert.match(await pick.locator('..').innerText(),/Claude Code/u);
  await pick.check();
  await ui.locator('[data-apply]').tap();
  await ui.locator('.lc-targets').waitFor();
  assert.match(await ui.locator('.lc-targets').innerText(),/Claude Code[^]*Assigned services/u);
  await fits();
  assert.equal(questions.length,1);
  assert.deepEqual(outside,[]);
});
