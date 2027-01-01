import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clientEnvironment, hostClients, launchClients, ProviderError } from '../src/subscriptions/host.mjs';
import { subscriptionRegistry, assertSubscriptionScope } from '../src/subscriptions/registry.mjs';
import { codexWindows, geminiWindows, supportsLimits } from '../src/subscriptions/limits.mjs';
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
  async function usage(kind) {
    state.readings??=[];
    state.readings.push(kind);
    if (state.pause) await state.pause();
    if (state.replace) state.account='second@example.invalid';
    if (state.offline) throw new ProviderError('failed');
    const secret='hidden-credit-data';
    if (kind==='codex') return {rateLimits:{limitId:'other',limitName:secret},rateLimitsByLimitId:{
      codex:{rateLimitReachedType:state.blocked?secret:null,primary:{usedPercent:24,windowDurationMins:300,resetsAt:Math.floor(Date.now()/1000)+300},
        secondary:{usedPercent:100,windowDurationMins:10080},credits:{balance:secret}}}};
    return json({status:'SUCCESS',response:secret,num_turns:0,command:{name:'usage',data:{groups:[
      {name:secret,buckets:[{id:'gemini-5h',remaining_fraction:.65,reset_time:new Date(Date.now()+60000).toISOString()},
        {id:'gemini-weekly',remaining_fraction:.008,reset_time:'1970-01-01T00:00:00Z'}]},
      {buckets:[{id:'3p-5h',remaining_fraction:.99}]}]}}});
  }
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
          if (method==='account/rateLimits/read') {
            assert.deepEqual(data,{});
            return usage(kind);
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
        if (args[0]==='usage') {
          assert.equal(kind,'antigravity');
          assert.deepEqual(args,['usage','--json']);
          assert.equal(input,undefined);
          return usage(kind);
        }
        if (args.includes('auth')) return json({...auth,loggedIn:!state.claudeOut,authMethod:state.api?'api_key':'claude.ai'});
        if (args.includes('login')) {
          assert.deepEqual(args,['login','--status']);
          if (state.logout) throw new ProviderError('failed');
          return state.googleStatus??(state.api?'API key':'Signed in as '+state.account);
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

test('a successful Antigravity command with no positive account status cannot expose models',async()=>{
  const {registry,state,calls,questions}=lab();
  for (state.googleStatus of ['', 'Signed out', 'Not signed in', 'Login required', 'Status unknown', 'Signed in with a service account']) {
    await registry.refresh('antigravity');
    assert.equal(registry.options().length,0);
    assert.ok(['login','account'].includes(registry.status().find(c=>c.kind==='antigravity').code));
  }
  assert.ok(!calls.some(c=>c.args[0]==='models'));
  state.googleStatus='Signed in as test@example.invalid';
  await registry.refresh('antigravity');
  assert.equal(registry.options().length,1);
  assert.doesNotMatch(json(registry.status()),/test@example/u);
  assert.equal(questions.length,0);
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
      assert.equal(settings.useG1Credits,false);
      assert.equal(settings.modelProvider,'');
      assert.equal(settings.allowNonWorkspaceAccess,false);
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
  const server=createStudioServer({runner,store,accessKey,prototypeWorkspace:workspace}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    // Browser cleanup is registered later. A request still uploading when a
    // test finishes must not keep this hook waiting for the browser to close.
    await new Promise(done=>{
      server.close(done);
      server.closeAllConnections();
    });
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
  assert.equal((await send(page+'/limits',{provider:'codex',choice:'x'})).status,401);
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
  async function tick(count=2) {
    for(let i=0;i<count;i++){assert.equal(await worker.tick(),true);await runner.stop()}
  }
  const question=(provider,message)=>({id:randomUUID(),message,connection:get(provider).digest});
  return {workspace,registry,conversations,missions,scopeId,store,runner,origin,cookie,one,two,base,page,writer,director,get,save,choose,
    send,question,tick,questions,state,stamp};
}

test('an installed client that needs sign-in keeps its version and offers a subscription login without a model turn',async t=>{
  const {page,save,send,state,questions}=await studio(t);
  const card=async kind=>(await (await send(page)).text()).split('id="client-'+kind+'"')[1].split('</article>')[0];
  state.claudeOut=true;
  state.logout=true;
  for(const [kind,login] of [['claude','claude auth login --claudeai'],['antigravity','agy login']]) {
    await save(page+'/refresh',{provider:kind});
    const html=await card(kind);
    assert.ok(html.includes('Installed · v1.5.32') && html.includes('<code>'+login+'</code>'),html);
    assert.doesNotMatch(html,/test@example|No reply yet|Check plan limits/u);
  }
  state.claudeOut=false;
  await save(page+'/refresh',{provider:'claude'});
  assert.match(await card('claude'),/Signed in[^]*1 model · v1\.5\.32/u);
  state.missing='claude';
  await save(page+'/refresh',{provider:'claude'});
  assert.doesNotMatch(await card('claude'),/Installed|v1\.5\.32/u);
  assert.equal(questions.length,0);
});

test('the plan display distinguishes missing data, a used-up window and an unknown reset',()=>{
  assert.equal(supportsLimits('antigravity','1.5.21'),false);
  assert.equal(supportsLimits('antigravity','1.5.22'),true);
  assert.equal(supportsLimits('antigravity','1.5.22-rc.1'),false);
  assert.equal(supportsLimits('claude','2.2.0'),false);
  const now=Date.parse('2026-01-01T00:00:00Z');
  const future=now+14_000;
  const codex=(entry={},pool={})=>codexWindows({rateLimits:{primary:{
    windowDurationMins:300,usedPercent:32,resetsAt:future/1000,...entry},...pool}},now);
  const google=(buckets,extra={})=>geminiWindows({status:'SUCCESS',command:{
    name:'usage',data:{groups:[{buckets}]}},...extra},now);
  const bucket={id:'gemini-5h',window:'5h',remaining_fraction:.68,reset_time:new Date(future).toISOString()};
  assert.deepEqual(codex(),[{minutes:300,left:68,resetsAt:future}]);
  assert.deepEqual(google([bucket]),codex());
  assert.deepEqual(codex({usedPercent:100,resetsAt:0}),[{minutes:300,left:0,resetsAt:null}]);
  assert.deepEqual(google([{...bucket,remaining_fraction:0,reset_time:'1970-01-01T00:00:00Z'}]),codex({usedPercent:100,resetsAt:0}));
  assert.deepEqual(codex({resetsAt:1e18}),[{minutes:300,left:68,resetsAt:null}]);
  assert.deepEqual(codex({},{limitId:'unrelated'}),[]);
  assert.deepEqual(codex({},{rateLimitReachedType:'other'}),[]);
  assert.deepEqual(codex({windowDurationMins:0}),[]);
  assert.deepEqual(google([{...bucket,id:'3p-5h'}]),[]);
  assert.deepEqual(google([{...bucket,window:'weekly'}]),[]);
  assert.deepEqual(google([bucket,bucket]),[]);
  assert.deepEqual(google([bucket],{num_turns:1}),[]);
  assert.deepEqual(google([bucket],{status:'FAILURE'}),[]);
  assert.deepEqual(google([bucket],{command:{name:'generate'}}),[]);
  for (const value of [-1,101,NaN,Infinity,'2',{},null,[],true,undefined]) {
    assert.deepEqual(codex({usedPercent:value}),[]);
    assert.deepEqual(google([{...bucket,remaining_fraction:value}]),[]);
  }
});

test('an account switch during a lookup also stops a waiting task before any text is sent',async()=>{
  for (const kind of ['codex','antigravity']) {
    const {registry,state,questions}=lab();
    await registry.refresh();
    const picked=registry.options().find(v=>v.provider===kind);
    const route=registry.get(picked.id);
    const release=Promise.withResolvers();
    const reading=Promise.withResolvers();
    state.pause=()=>{reading.resolve();return release.promise};
    const waiting=registry.limits(kind,picked.id);
    await reading.promise;
    const stopped=assert.rejects(route.complete(payload(route)),/changed/u);
    try {
      await assert.rejects(registry.refresh(kind),/turn in progress/u);
      assert.deepEqual(questions,[]);
      await assert.rejects(registry.limits(kind,picked.id),/turn in progress/u);
      await registry.refresh('claude');
      state.replace=true;
    } finally { release.resolve(); }
    await assert.rejects(waiting,/changed/u);
    await stopped;
    assert.deepEqual(state.readings,[kind]);
    assert.equal(registry.get(picked.id),undefined);
    assert.equal(registry.status().find(v=>v.kind===kind).code,'changed');
    assert.ok(registry.status().find(v=>v.kind==='claude').models.length);
    assert.deepEqual(questions,[]);
  }
});

test('an approved task waits for a plan check and revalidates the original model once',async()=>{
  for (const kind of ['codex','antigravity']) {
    const {registry,state,questions}=lab();
    await registry.refresh();
    const picked=registry.options().find(v=>v.provider===kind);
    const route=registry.get(picked.id);
    const release=Promise.withResolvers();
    const reading=Promise.withResolvers();
    state.pause=()=>{reading.resolve();return release.promise};
    const waiting=registry.limits(kind,picked.id);
    await reading.promise;
    const turn=route.complete(payload(route));
    try {
      await new Promise(resolve=>setImmediate(resolve));
      assert.deepEqual(questions,[]);
    } finally { release.resolve(); }
    assert.equal((await waiting).windows.length,2);
    assert.match((await turn).message.content,/latch/u);
    assert.deepEqual(questions.map(q=>q.selected),[picked.model]);
  }
});

test('a private limits check leaves neither a cached account snapshot nor a project change',async t=>{
  const {registry,send,page,get,stamp,questions,state}=await studio(t);
  const before=stamp(),initial=json(registry.status());
  const lookup=(provider,choice=get(provider)?.id)=>send(page+'/limits',{provider,choice});
  const initialPage=await (await send(page)).text();
  assert.match(initialPage,/\/usage<\/code> inside Claude Code/u);
  assert.equal((await lookup('claude')).status,409);
  assert.equal((await lookup('not-a-client','bogus')).status,400);
  assert.equal((await lookup('codex',get('antigravity').id)).status,409);
  assert.equal((await lookup('codex','invalid')).status,409);
  assert.equal((await send(page+'/limits',{provider:'codex',choice:get('codex').id,command:'x'})).status,400);
  assert.equal(state.readings,undefined);
  for (const kind of ['codex','antigravity']) {
    const reply=await lookup(kind);
    assert.equal(reply.status,200);
    assert.match(reply.headers.get('cache-control'),/no-store/u);
    const html=await reply.text();
    assert.match(html,kind==='codex'?/76% left/u:/65% left/u);
    assert.match(html,kind==='codex'?/>0% left/u:/&lt;1% left/u);
    assert.match(html,/Reset time unavailable/u);
    assert.doesNotMatch(html,/hidden-credit|example\.invalid|1970|99% left/u);
    assert.doesNotMatch(html,kind==='codex'?/65% left/u:/76% left/u);
  }
  assert.deepEqual(state.readings,['codex','antigravity']);
  assert.equal(json(registry.status()),initial);
  assert.equal((await (await send(page)).text()),initialPage);
  state.offline=true;
  assert.match(await (await lookup('codex')).text(),/No plan limits returned/u);
  assert.equal(json(registry.status()),initial);
  state.offline=false;
  state.blocked=true;
  const held=await (await lookup('codex')).text();
  assert.match(held,/limit has been reached/u);
  assert.doesNotMatch(held,/hidden-credit|76% left|No plan limits returned/u);
  state.blocked=false;
  state.version='1.5.19';
  const previous=get('antigravity').id;
  assert.equal((await lookup('antigravity',previous)).status,409);
  await registry.refresh('antigravity');
  assert.equal((await lookup('antigravity',previous)).status,409);
  assert.doesNotMatch(await (await send(page)).text(),/Check plan limits for Google/u);
  assert.deepEqual(state.readings,['codex','antigravity','codex','codex']);
  assert.deepEqual(questions,[]);
  assert.equal(stamp(),before);
});

test('creators can compare live plan windows on a phone and keep an unsaved assignment',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:45000},async t=>{
  const {chromium}=await import('playwright-core');
  const {origin,cookie,page,questions,get,state,stamp}=await studio(t);
  const before=stamp();
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const outside=[],errors=[];
  for (const javaScriptEnabled of [true,false]) {
    const ui=await browser.newPage({viewport:{width:320,height:812},hasTouch:true,javaScriptEnabled});
    ui.setDefaultTimeout(5000);
    await ui.context().addCookies([{name:cookie.split('=')[0],value:cookie.split('=')[1],url:origin}]);
    ui.on('pageerror',e=>errors.push(e.message));
    await ui.route('**/*',route=>{
      if (new URL(route.request().url()).origin===origin) return route.continue();
      outside.push(route.request().url());return route.abort();
    });
    await ui.goto(origin+page);
    assert.equal(await ui.locator('meter').count(),0);
    const group=ui.locator('#assign [name=group]');
    const selection=ui.locator('#assign [name=modelId]');
    const model=get('antigravity').id;
    await group.selectOption('leadership');
    await selection.selectOption(model);
    for (const kind of ['codex','antigravity']) {
      const section=ui.locator('#client-'+kind);
      const request=section.getByRole('button',{name:/Check plan limits/u});
      await request.tap();
      await section.locator('meter').first().waitFor();
      assert.equal(await section.locator('meter').count(),2);
      assert.match(await section.innerText(),kind==='codex'?/76% left/u:/65% left/u);
      if (javaScriptEnabled) {
        assert.equal(ui.url(),origin+page);
        assert.equal(await group.inputValue(),'leadership');
        assert.equal(await selection.inputValue(),model);
      }
    }
    assert.equal(await ui.locator('meter').count(),javaScriptEnabled?4:2);
    for(const width of [320,375,768,1280]) {
      await ui.setViewportSize({width,height:812});
      assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
    }
    if (javaScriptEnabled) {
      const client=ui.locator('#client-codex');
      state.offline=true;
      await client.getByRole('button',{name:/Check plan limits/u}).tap();
      await client.getByText(/No plan limits returned/u).waitFor();
      assert.equal(await client.locator('meter').count(),0);
      assert.equal(await ui.locator('#client-antigravity meter').count(),2);
      assert.equal(await selection.inputValue(),model);
      state.offline=false;
    }
    await ui.close();
  }
  assert.deepEqual(state.readings,['codex','antigravity','codex','codex','antigravity']);
  assert.deepEqual(outside,[]);
  assert.deepEqual(errors,[]);
  assert.deepEqual(questions,[]);
  assert.equal(stamp(),before);
});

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
  const before=await preview(all,allRoles.length);
  assert.equal(conversations.routing(one).selected.size,0);
  await choose(writer,'claude');
  assert.equal((await send(page+'/save',{...before,allow:'yes'})).status,409);
  all.stamp=stamp();
  const after=await preview(all,allRoles.length-1);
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
  await save(page+'/save',await preview({group:'all',stamp:stamp(),modelId:'',replace:'yes'},allRoles.length));
  assert.equal(conversations.routing(one).selected.size,0);
  assert.deepEqual(missions.details(one,review).tasks.map(task=>JSON.parse(task.input).specialistModel.provider),selected);
  assert.equal(questions.length,0);
});

test('earlier Plan tasks keep their destinations after a role changes, pauses or loses its connection',async t=>{
  const {missions,one,two,base,writer,director,page,save,send,choose,state,question,get,tick,registry,
    conversations,questions,workspace,stamp}=await studio(t);
  await choose(writer,'codex');
  await choose(director,'claude');
  const original=get('codex');
  const ask=async()=>{
    await save(writer,question('codex','What should the captain hide under the floorboards?'));
    const {mission_id:id}=conversations.thread(one,'screenwriter',1).messages.at(-1);
    return {id,task:missions.details(one,id).tasks[0].id};
  };
  const pinned=await ask();
  const href=base+'/missions/'+pinned.id+'#task-'+pinned.task;
  const list=async path=>(await (await send(path)).text()).match(/<details id="saved-model-work"[^]*?<\/details>/u)?.[0]??'';
  assert.equal((await send(page+'?modelPage=-1')).status,400);
  assert.equal((await send(writer+'?modelPage=1.5')).status,400);
  assert.equal(await list(director),'');
  assert.equal(await list('/studio/projects/'+two+'/providers'),'');
  const initial=await list(page);
  assert.ok(initial.includes(href));
  assert.match(initial,/Screenwriter · Not started[^]*ChatGPT/u);
  assert.ok(initial.includes(original.model));
  assert.ok(!initial.includes(workspace) && !initial.includes(original.digest));
  assert.doesNotMatch(initial,/floorboards|example|hidden|earlier choice|unavailable/iu);
  missions.setPaused(one,pinned.id,true);
  assert.match(await list(writer),/Screenwriter · Paused/u);
  await choose(writer,'claude');
  assert.match(await list(page),/ChatGPT[^]*earlier choice/u);
  await save(writer+'/model',{modelId:'',stamp:stamp()});
  assert.ok((await list(writer)).includes(href));
  assert.equal(questions.length,0);
  missions.setPaused(one,pinned.id,false);
  await tick();
  assert.deepEqual(questions.map(q=>q.kind),['codex']);
  assert.equal(await list(page),'');
  await choose(writer,'codex');
  const old=await ask();
  missions.saveScope(one,{workspace,mode:'mission',agentIds:[specialistConsultant.id],actions:['plan']});
  const draft=await ask();
  state.account='other-person@example.invalid';
  await registry.refresh('codex');
  assert.equal(original.model,get('codex').model);
  const held=await list(page);
  assert.ok(held.includes(old.task) && held.includes(draft.task));
  assert.match(held,/2 existing Plan tasks[^]*Screenwriter · Draft[^]*unavailable[^]*Scope changed[^]*unavailable/u);
  assert.doesNotMatch(held,/other-person|example.invalid|floorboards/u);
  assert.equal(questions.length,1);
});

test('a phone can inspect just the earlier work of a proposed switch without saving or starting it',
 {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:45000},async t=>{
  const {chromium}=await import('playwright-core');
  const {origin,cookie,one,page,base,writer,director,save,choose,question,get,conversations,stamp,missions,questions}=await studio(t);
  await choose(writer,'codex');
  await choose(director,'antigravity');
  const tasks=[];
  for (let i=0;i<8;i++) {
    await save(writer,question('codex','Private idea for the captain '+i));
    const {mission_id:id}=conversations.thread(one,'screenwriter',1).messages.at(-1);
    tasks.push(base+'/missions/'+id+'#task-'+missions.details(one,id).tasks[0].id);
  }
  await save(director,question('antigravity','A private request for the Director.'));
  const before=stamp();
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:320,height:750},hasTouch:true,isMobile:true,javaScriptEnabled:false});
  ui.setDefaultTimeout(5000);
  await ui.context().addCookies([{name:cookie.split('=')[0],value:cookie.split('=')[1],url:origin}]);
  const work=ui.locator('#saved-model-work');
  const entries=()=>work.locator('li a').evaluateAll(links=>links.map(a=>a.getAttribute('href')));
  const visit=async (control,url)=>Promise.all([ui.waitForURL(origin+url),control.tap()]);
  const fits=async()=>assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),320);
  await ui.goto(origin+page);
  assert.match(await work.textContent(),/9 existing Plan tasks/u);
  await work.locator('summary').tap();
  assert.equal(await work.locator('li').count(),6);
  await fits();
  await visit(work.getByRole('link',{name:'Older tasks'}),page+'?modelPage=2#saved-model-work');
  assert.deepEqual(await entries(),tasks.slice(0,3).reverse());
  await visit(work.getByRole('link',{name:'Newer tasks'}),page+'?modelPage=1#saved-model-work');
  assert.equal(await work.locator('li:visible').count(),6);
  await ui.locator('#assign [name=group]').selectOption('using-screenwriter');
  await ui.locator('#assign [name=modelId]').selectOption(get('claude').id);
  await ui.locator('#assign [name=replace]').check();
  await ui.getByRole('button',{name:'Review assignments'}).tap();
  const preview=ui.locator('#confirm');
  assert.match(await preview.textContent(),/8 existing Plan tasks/u);
  assert.doesNotMatch(await preview.textContent(),/Film Director|Private idea|private request/u);
  assert.equal(await work.locator('li:visible').count(),0);
  await work.locator('summary').tap();
  assert.equal(await work.getByRole('link',{name:/^1\. Direct question Screenwriter/u}).count(),1);
  assert.deepEqual(await entries(),tasks.slice(2).reverse());
  await fits();
  const receipt=await preview.locator('[name=receipt]').inputValue();
  await visit(work.getByRole('button',{name:'Older tasks'}),page+'/review?modelPage=2#saved-model-work');
  assert.equal(await work.getByRole('link',{name:/^8\. Direct question Screenwriter/u}).count(),1);
  assert.deepEqual(await entries(),tasks.slice(0,2).reverse());
  assert.equal(await preview.locator('[name=receipt]').inputValue(),receipt);
  assert.equal(await preview.locator('[name=allow]').isChecked(),false);
  assert.equal(stamp(),before);
  await fits();
  await visit(work.getByRole('link',{name:/Screenwriter/u}).last(),tasks[0]);
  assert.equal(ui.url(),origin+tasks[0]);
  assert.equal(await ui.locator('#task-'+tasks[0].split('#task-')[1]).count(),1);
  await ui.goto(origin+writer);
  await work.locator('summary').tap();
  await visit(work.getByRole('link',{name:'Older tasks'}),writer+'?page=1&modelPage=2#saved-model-work');
  assert.deepEqual(await entries(),tasks.slice(0,2).reverse());
  await fits();
  assert.equal(stamp(),before);
  assert.equal(questions.length,0);
});

test('switching one model isolates an older account with the same name and leaves its queued request pinned', async t=>{
  const {base,one,two,writer,director,page,get,send,save,choose,question,stamp,state,registry,
    questions,tick,conversations}=await studio(t);
  const before=get('codex');
  await choose(writer,'codex');
  await choose(director,'codex');
  await save(writer,question('codex','What could make her lower the flag?'));
  state.account='second-profile@example.invalid';
  await registry.refresh();
  const second=get('codex');
  assert.equal(second.model,before.model);
  assert.notEqual(second.id,before.id);
  await choose(base+'/team/producer-coordinator','codex');
  const current=async()=>{
    const html=await (await send(page)).text();
    assert.doesNotMatch(html,/second-profile|test@example/iu);
    const problem=html.match(/<section class="panel provider-recovery"[^]*?<\/section>/u)?.[0];
    assert.match(problem,/2 roles need a model check/u);
    assert.match(problem,/Screenwriter/u);
    assert.match(problem,/Film Director/u);
    assert.match(problem,/href="#client-codex"/u);
    assert.doesNotMatch(problem,/Producer|Project Lead|<form/u);
    assert.ok(!html.includes(before.digest) && !html.includes(second.digest));
    const groups=[...html.matchAll(/<option value="(using-[a-z0-9-]+)">([^<]+)<\/option>/gu)];
    assert.equal(groups.filter(([, ,label])=>label.includes(second.model)).length,2);
    return groups.find(([, ,label])=>label.startsWith('Unavailable') && label.includes(second.model))[1];
  };
  const propose=async()=>{
    const group=await current();
    const fields={stamp:stamp(),group,modelId:get('claude').id};
    const preview=x=>send(page+'/review',{...fields,...x});
    assert.equal((await preview({})).status,409);
    assert.equal((await preview({group:'using-unknown',replace:'yes'})).status,400);
    const review=await preview({replace:'yes'});
    assert.equal(review.status,200);
    const body=(await review.text()).split('id="confirm">')[1].split('</section>')[0];
    assert.match(body,/From Unavailable · ChatGPT[^]*2 roles will change[^]*To Claude Code/u);
    assert.match(body,/Film Director/u);
    assert.match(body,/Screenwriter/u);
    assert.doesNotMatch(body,/Producer|Project Lead/u);
    return {...fields,replace:'yes',receipt:body.match(/name="receipt" value="([0-9a-f]{64})"/u)[1]};
  };
  const stale=await propose();
  await choose(base+'/team/project-lead','antigravity');
  assert.equal((await send(page+'/save',{...stale,allow:'yes'})).status,409);
  const review=await propose();
  assert.equal((await send(page+'/save',review)).status,409);
  assert.equal((await send(page+'/save',{...review,modelId:second.id,allow:'yes'})).status,409);
  const model=id=>conversations.modelReference(one,id);
  assert.equal(model('screenwriter').digest,before.digest);
  await save(page+'/save',{...review,allow:'yes'});
  assert.equal(model('screenwriter').digest,get('claude').digest);
  assert.equal(model('film-director').digest,get('claude').digest);
  assert.equal(model('producer-coordinator').digest,second.digest);
  assert.equal(model('project-lead').digest,get('antigravity').digest);
  assert.equal(conversations.routing(one).selected.size,4);
  assert.equal(conversations.routing(two).selected.size,0);
  await tick();
  const job=conversations.thread(one,'screenwriter',1).messages.at(-1);
  assert.equal(job.run_state,'failed');
  assert.equal(questions.length,0);
  await save(writer,question('claude','Suggest a new prop for the captain.'));
  await tick();
  assert.deepEqual(questions.map(q=>q.kind),['claude']);
});

test('a current-model selection can reconnect the same label and clear only those roles with no automatic requests', async t=>{
  const {one,page,writer,director,send,save,choose,get,stamp,registry,state,questions,conversations}=await studio(t);
  await choose(writer,'claude');
  await choose(director,'antigravity');
  const pinned=conversations.modelReference(one,'screenwriter');
  const untouched=conversations.modelReference(one,'film-director');
  state.version='1.5.36';
  await registry.refresh('claude');
  const latest=get('claude');
  assert.equal(pinned.model,latest.model);
  assert.notEqual(latest.digest,pinned.digest);
  const assign=async modelId=>{
    const fields={stamp:stamp(),group:'using-screenwriter',modelId,replace:'yes'};
    const response=await send(page+'/review',fields);
    assert.equal(response.status,200);
    const body=await response.text();
    assert.match(body,/1 role will change/u);
    return {...fields,receipt:body.match(/name="receipt" value="([0-9a-f]{64})"/u)[1]};
  };
  const move=await assign(latest.id);
  assert.equal((await send(page+'/save',move)).status,409);
  await save(page+'/save',{...move,allow:'yes'});
  assert.equal(conversations.modelReference(one,'screenwriter').digest,latest.digest);
  const clear=await assign('');
  assert.equal((await send(page+'/save',{...clear,group:'using-film-director'})).status,409);
  await save(page+'/save',clear);
  assert.equal(conversations.modelReference(one,'screenwriter'),undefined);
  assert.deepEqual(conversations.modelReference(one,'film-director'),untouched);
  assert.equal((await send(page+'/review',{stamp:stamp(),group:'using-screenwriter',modelId:'',replace:'yes'})).status,400);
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

test('Canvas holds a switched client, keeps a focused draft and sends only to the reviewed leaders',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:42000},async t=>{
  const {base,one,origin,cookie,choose,tick,questions,scopeId,missions,store,state,send,workspace}=await studio(t);
  const channels=['claude','antigravity','codex'];
  for(const [index,role] of leadReviewTeam.entries())await choose(base+'/team/'+role.guideRoleId,channels[index]);
  const briefId=store.postBrief(one,{id:randomUUID(),brief:'Where does the light stop?'});
  const endpoint=base+'/missions/lead-review';
  const routes=await (await send(base+'/canvas/lead-models')).json();
  assert.equal(routes.scopeId,scopeId);
  assert.equal(routes.choices.length,17);
  assert.equal(routes.choices.filter(r=>r.key).length,3);
  assert.equal(routes.choices.filter(r=>r.blocked).length,14);
  const home=await (await send(base)).text();
  assert.match(home,/Subscription assignments · Studio leads 3 · Full roundtable 3/);
  for(const route of routes.choices.filter(r=>r.key))assert.ok(home.includes('name="model-'+route.id+'" value="'+route.key+'"'));
  assert.doesNotMatch(JSON.stringify(routes),/test@example|digest|executable|token|account/iu);
  assert.equal((await send(endpoint,{briefId,expectedScopeId:scopeId})).status,409);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:320,height:760},hasTouch:true,isMobile:true});
  ui.setDefaultTimeout(7000);
  await ui.context().addCookies([{name:cookie.split('=')[0],value:cookie.split('=')[1],url:origin}]);
  const errors=[];
  ui.on('pageerror',error=>errors.push(error.message));
  await ui.goto(origin+base+'/canvas');
  const tools=ui.locator('[data-post="brief-'+briefId+'"] [data-leads]');
  const panel=ui.locator('[data-focus-review]'),submit=panel.locator('[data-submit-review]');
  const list=panel.locator('[data-show-models]');
  const goal=panel.locator('[name=reviewGoal]');
  const focus='See the beacon fade before the ferry moves.';
  await tools.locator('button[value=roundtable]').tap();
  assert.ok(await submit.isDisabled());
  assert.equal(await goal.isVisible(),false);
  assert.equal(await list.locator('li').count(),17);
  await panel.locator('[data-leave-review]').tap();
  await tools.locator('[data-frame-review]').tap();
  await goal.fill(focus);
  assert.equal(await list.locator('li').count(),3);
  assert.match(await panel.innerText(),/Up to 3 subscription requests/);
  for(const model of Object.values(modelIds))assert.ok((await list.innerText()).includes(model));
  assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth));
  await choose(base+'/team/producer-coordinator','codex');
  const wait=()=>ui.waitForResponse(r=>r.url()===origin+endpoint);
  const held=wait();
  await submit.tap();
  assert.equal((await held).status(),409);
  await panel.locator('[data-focus-status]').getByText(/models changed/i).waitFor();
  assert.equal(questions.length,0);
  assert.equal(missions.list(one).length,0);
  assert.equal(await goal.inputValue(),focus);
  assert.ok(await submit.isDisabled());
  await panel.locator('[data-reload-routes]').tap();
  await panel.getByText(/Choices refreshed/).waitFor();
  assert.ok((await list.locator('li').first().textContent()).includes(modelIds.codex));
  // A change outside the invitation has no effect.
  await choose(base+'/team/engineering-lead','claude');
  const sent=wait();
  await submit.tap();
  const ok=await sent;
  assert.equal(ok.status(),201,await ok.text());
  const {id}=await ok.json();
  assert.equal(missions.details(one,id).state,'ready');
  assert.equal(questions.length,0);
  const last=JSON.parse(missions.details(one,id).tasks.at(-1).input).leadReview;
  assert.deepEqual(last.assignments.map(a=>a.roleId).sort(),['creative-director','producer-coordinator']);
  const tasks=[{assignment:1,action:'plan',instructions:'Compare the two light cues.'}];
  const answers=['Test a change in brightness.','Frame the last light against the fog.',
    json({recommendation:1,rationale:'Check the simpler signal first.',options:[
      {title:'Dimming',goal:'Notice the fading light.',tradeoff:'Timing matters.',tasks},
      {title:'Fog',goal:'See the guide disappear.',tradeoff:'Weather matters.',tasks}
    ]})];
  for(const reply of answers){state.reply=reply;await tick();}
  assert.deepEqual(questions.map(q=>q.kind),['codex','antigravity','codex']);
  for(const {packet} of questions){
    assert.ok(packet.includes(focus));
    assert.ok(!packet.includes(workspace));
    for(const route of routes.choices.filter(r=>r.key)) assert.ok(!packet.includes(route.key));
  }
  assert.equal(missions.details(one,id).complete,true);
  await tools.getByRole('button',{name:'Run studio leads · Scoped YOLO',exact:true}).tap();
  assert.equal(await goal.isVisible(),false);
  assert.equal(await list.locator('li').count(),3);
  const quick=wait();
  await submit.tap();
  const plain=await quick;
  assert.equal(plain.status(),201,await plain.text());
  const quickFields=new URLSearchParams(plain.request().postData());
  for(const key of ['group','reviewGoal','reviewGuard','reviewHistory','reviewHeads'])assert.ok(!quickFields.has(key));
  assert.equal(questions.length,3);
  assert.deepEqual(errors,[]);
});

test('an invited department can keep a suggestion for later without offering an unconfigured specialist to the planner',async t=>{
  const {one,base,store,missions,scopeId,state,choose,send,save,tick,questions}=await studio(t);
  const seats=['producer-coordinator','creative-director','game-systems-lead','art-assets-lead','project-lead','main-studio-agent'];
  for(const [i,role] of seats.entries())await choose(base+'/team/'+role,['codex','claude','antigravity'][i%3]);
  await choose(base+'/team/gdd-specialist','claude');
  const briefId=store.postBrief(one,{id:randomUUID(),brief:'How can a player read the tide?'});
  const {choices}=await (await send(base+'/canvas/lead-models')).json();
  const fields={briefId,expectedScopeId:scopeId,group:'invited',reviewHeads:'art-assets-lead,game-systems-lead',
    reviewGoal:'Turn the wheel before the water rises.'};
  for(const role of seats)fields['model-'+role]=choices.find(r=>r.id===role).key;
  const review=await save(base+'/missions/lead-review',fields),id=review.split('/').at(-1);
  assert.equal(questions.length,0);
  // A model assignment after this point can help a future review only.
  await choose(base+'/team/concept-artist','codex');
  const test='Ask where the tide will reach.';
  const tasks=[{assignment:3,action:'plan',instructions:'Write a rule for the wheel.'}];
  const replies=['Start with the wheel.','Keep the pier visible.',
    json({proposal:'Move a marker with the tide.',check:test,nominee:'gdd-specialist'}),
    json({proposal:'Paint a stripe under the wheel.',check:test,nominee:'concept-artist'}),
    'Use the marker first.',
    json({recommendation:1,rationale:'Test the simplest motion first.',options:[
      {title:'Wheel first',goal:'The player spots the wheel.',tradeoff:'More obvious.',tasks},
      {title:'Tide first',goal:'Notice the tide.',tradeoff:'More pressure.',tasks}]})];
  for(const [i,reply] of replies.entries()){
    state.reply=reply;
    await tick();
    const task=missions.details(one,id).tasks[i];
    assert.equal(task.run_state,'completed',task.last_error);
  }
  const meeting=missions.details(one,id);
  const qa=JSON.parse(meeting.tasks[2].focused_advice);
  const art=JSON.parse(meeting.tasks[3].focused_advice);
  assert.equal(qa.nominee,'gdd-specialist');
  assert.equal(art.nominee,null);
  assert.equal(art.held,'concept-artist');
  assert.equal(meeting.tasks[3].held_nominee,'concept-artist');
  assert.match(meeting.tasks[3].answer,/Suggested for later/);
  const last=meeting.tasks.at(-1);
  const proposal=JSON.parse(last.lead_proposal);
  assert.equal(proposal.options[0].tasks[0].roleId,'gdd-specialist');
  const plan=questions.at(-1).packet;
  assert.doesNotMatch(plan,/concept-artist/);
  assert.match(plan,/Paint a stripe/);
  for(const {packet} of questions)assert.doesNotMatch(packet,/unavailableNominees|modelOptionId|test@example/);
  const page=await (await send(review)).text();
  assert.match(page,/data-held-nominations/);
  assert.ok(page.includes(base+'/team/concept-artist'));
  const follow=await save(review+'/tasks/'+last.id+'/proposal',{option:'0'});
  const next=missions.details(one,follow.split('/').at(-1));
  assert.equal(next.state,'draft');
  const input=JSON.parse(next.tasks[0].input);
  assert.equal(input.specialistWork.roleId,'gdd-specialist');
  assert.equal(input.specialistModel.provider,'claude');
  assert.equal(questions.length,6);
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
  for (const html of [await (await send(base)).text(), (await (await send(base+'/canvas/feed')).json()).posts]) {
    assert.equal(html.match(/class="reply-service"/gu)?.length,3);
    for (const name of Object.values(modelIds)) assert.ok(html.includes('<code>'+name+'</code>'));
  }
  for (const {packet} of questions) for (const name of Object.values(modelIds)) assert.ok(!packet.includes(name));
});

test('a confirmed model label follows a private reply only after sharing, through later switches and a calculation',async t=>{
  const {one,two,base,store,choose,send,writer,save,tick,conversations,state,questions,question,registry}=await studio(t);
  const shared=async()=>[await (await send(base)).text(),await (await send(base+'/canvas')).text(),
    (await (await send(base+'/canvas/feed')).json()).posts];
  const visible=post=>post.includes('class="reply-service"');
  const latest=role=>conversations.thread(one,role,1).messages.at(-1);
  await choose(writer,'codex');
  state.reply='Keep the rip in the sleeve out of sight until the rain starts.';
  await save(writer,question('codex','Show how the crossing went wrong.'));
  await choose(writer,'claude');
  await tick();
  const note=latest('screenwriter');
  assert.equal(note.run_state,'completed',note.answer);
  for (const html of await shared()) {
    assert.equal(visible(html),false);
    assert.ok(!html.includes(state.reply));
  }
  await save(writer+'/'+note.id+'/share',{});
  const analysis=base+'/team/player-researcher';
  await choose(analysis,'codex');
  await save(analysis,question('codex','Compare first attempts. Original 12 of 20. Variant 13 of 20.'));
  await tick();
  await save(analysis+'/'+latest('player-researcher').id+'/share',{});
  assert.equal(questions.length,1);
  state.missing='codex';
  await registry.refresh('codex');
  assert.equal(store.conversation(two).recent.length,0);
  assert.doesNotMatch(await (await send('/studio/projects/'+two)).text(),/class="reply-service"/u);
  for (const html of await shared()) {
    assert.ok(html.includes(state.reply));
    assert.ok(html.includes('5 percentage points higher'));
    assert.equal(html.match(/class="reply-service"/gu)?.length,1);
    assert.ok(html.includes('Via ChatGPT · Codex · <code>'+modelIds.codex+'</code>'));
    assert.doesNotMatch(html,/Via Claude Code|test@example|hidden-credit-data/u);
  }
  assert.equal(questions.length,1);
});

const modelFields=html=>Object.fromEntries(Array.from(html.matchAll(/name="(model-[a-z0-9-]+)" value="([0-9a-f]{32})"/gu),match=>[match[1],match[2]]));

const openingRoles=['creative-director','game-systems-lead','cinematics-editorial-lead','marketing-audience-lead',
  'producer-coordinator','project-lead','main-studio-agent'];
test('the local default can be inspected alongside a subscription without contacting either model',async t=>{
  let probes=0;
  const backend={provider:'openbot-ollama',model:'writing <draft>',address:'private-host-fixture',
    async installedDigest(){probes++;throw Error('No live check expected')}};
  const {store,runner,one,base,choose,page,writer,scopeId,missions,send,questions}=await studio(t,{backend});
  assert.deepEqual(runner.configuredLocalModel,{provider:backend.provider,model:backend.model});
  const passage='Turn the crank. Or let the boat go.';
  const revision=randomUUID(),decision=randomUUID();
  store.manuscript.save(one,{id:revision,parent:null,title:'The harbor',body:passage});
  store.manuscript.decide(one,{id:decision,revision,prior:null,action:'approve'});
  await choose(writer,'claude');
  const home=base+'/manuscript/'+revision;
  for(const url of [home,page,base+'/team/film-director']){
    const html=await (await send(url)).text();
    assert.match(html,/OpenBot \/ Ollama · writing &lt;draft&gt;/u);
    assert.doesNotMatch(html,/writing <draft>|private-host-fixture/u);
    if(url===home)assert.match(html,/class="ms-assignments" open/u);
  }
  const draft=await (await send(home+'/crew',{requestId:randomUUID(),direction:'',scopeId,mode:'yolo',decision,
    start:'0',end:String(passage.length),receipt:missions.sceneCrew.roster(one).receipt})).json();
  assert.match(draft.replies[0].route,/Claude Code/u);
  assert.ok(!draft.replies[0].usesDefault);
  assert.ok(draft.replies.slice(1).every(row=>row.usesDefault&&row.route.endsWith('writing <draft>')));
  assert.doesNotMatch(JSON.stringify(draft),/private-host-fixture/u);
  assert.equal(probes,0);
  assert.equal(questions.length,0);
});

test('a selected chapter passage stays with six reviewed role assignments across all three clients',async t=>{
  const {store,one:p,missions,scopeId,base,choose,send,state,questions,tick}=await studio(t);
  const passage='A courier can take a package to the beacon or leave it tied to the boat.';
  const privateLine='Not for this reading';
  const revision=randomUUID(),decision=randomUUID();
  store.manuscript.save(p,{id:revision,parent:null,title:privateLine,body:passage+'\n\n'+privateLine});
  store.manuscript.decide(p,{id:decision,revision,prior:null,action:'approve'});
  const path=base+'/manuscript/'+revision+'/crew';
  const cast=['screenwriter','film-director','dialogue-specialist','gameplay-designer','game-writer','narrative-continuity-specialist'];
  const services=['codex','claude','antigravity','claude','codex','antigravity'];
  for(const [i,role] of cast.entries())await choose(base+'/team/'+role,services[i]);
  const post={scopeId,requestId:randomUUID(),mode:'yolo',decision,start:'0',end:String(passage.length),direction:'Keep the boat in view.',
    receipt:missions.sceneCrew.roster(p).receipt};
  await choose(base+'/team/game-writer','claude');
  assert.equal((await send(path,post)).status,409);
  assert.equal(missions.list(p).length,0);
  services[4]='claude';
  const first=await send(path,{...post,receipt:missions.sceneCrew.roster(p).receipt});
  assert.equal(first.status,200);
  const draft=await first.json();
  assert.equal(draft.action,'pause');
  assert.equal(questions.length,0);
  const replies=[
    {title:'Last delivery',actor:'Courier',want:'Bring the package home.',leftValue:'The package is ashore.',rightValue:'The rope holds.'},
    {opening:'The boat brushes the rocks.',clue:'The beacon blinks twice.'},
    {line:'Was that a signal?',reminder:'Watch the blink.'},
    {left:'Take the package',right:'Tie it to the boat'},
    {leftReply:'The rope drops.',leftLater:'An empty boat sails.',rightReply:'The knot holds.',rightLater:'A sail bends under the weight.'},
    {film:'left',reason:'The courier can still return.',check:'Did you see the signal after a skip?'}
  ];
  for(const reply of replies){state.reply=json(reply);await tick()}
  const result=await (await send(path+'?mission='+draft.id)).json();
  assert.ok(result.proposal,JSON.stringify(missions.details(p,draft.id).tasks.map(r=>r.last_error)));
  assert.deepEqual(questions.map(q=>q.kind),services);
  assert.ok(questions.every(q=>q.packet.includes(passage)&&!q.packet.includes(privateLine)));
  assert.ok(!questions[0].packet.includes(replies.at(-1).check));
  assert.ok(questions.at(-1).packet.includes(replies[0].title));
  assert.ok(questions.at(-1).packet.includes(replies[4].rightLater));
  assert.equal(result.proposal.fields.reminder,replies[2].reminder);
  assert.ok(result.replies.every(r=>r.route&&!r.route.startsWith('Local')));
  assert.equal(store.manuscript.takes(p,revision).length,0);
});

test('a standalone film respects each reviewed provider, exact final picture and editor clock across the six handoffs',async t=>{
  const {store,one:p,missions,scopeId,base,choose,send,state,questions,tick}=await studio(t);
  const passage='The courier watches the last lamp go out on the pier.';
  const secret='Another chapter in the room',finalImage='The keeper opens the shutter. The lamp stays dark.';
  const revision=randomUUID(),decision=randomUUID();
  store.manuscript.save(p,{id:revision,parent:null,title:secret,body:passage+'\n\n'+secret});
  store.manuscript.decide(p,{id:decision,revision,prior:null,action:'approve'});
  const path=base+'/manuscript/'+revision+'/film-crew';
  const people=['screenwriter','film-director','storyboard-artist','sound-effects-designer','editor','continuity-editor'];
  const services=['claude','antigravity','codex','claude','antigravity','codex'];
  for(const [i,role] of people.entries())await choose(base+'/team/'+role,services[i]);
  const ask={scopeId,requestId:randomUUID(),mode:'yolo',decision,start:'0',end:String(passage.length),direction:'Stay at the pier.',
    finalImage,format:'landscape',receipt:missions.sceneCrew.roster(p,true).receipt};
  await choose(base+'/team/editor','codex');
  assert.equal((await send(path,ask)).status,409);
  assert.equal(missions.list(p).length,0);
  services[4]='codex';
  const response=await send(path,{...ask,receipt:missions.sceneCrew.roster(p,true).receipt});
  assert.equal(response.status,200);
  const discussion=await response.json();
  assert.equal(discussion.action,'pause');
  assert.equal(questions.length,0);
  const replies=[
    {title:'A dark tide',intent:'Leave the viewer looking for a signal.'},
    {name1:'Empty pier',name2:'A faint light',name3:'The keeper'},
    {picture1:'The courier walks the pier.',picture2:'The last lamp dims.'},
    {notes1:'A creak.',notes2:'A clink.',notes3:'A long breath.'},
    {frames1:48,frames2:72,frames3:36,reason:'Hold the dimming light before the shutter moves.'},
    {soloShot:2,cue:'One glass clink.',listen:'Did the quiet make the shutter seem slower?',
      check:'Is the light already out before the shutter opens?'}
  ];
  for(const reply of replies){state.reply=json(reply);await tick()}
  const result=await (await send(path+'?mission='+discussion.id)).json();
  assert.ok(result.proposal,JSON.stringify(missions.details(p,discussion.id).tasks.map(r=>r.last_error)));
  assert.deepEqual(questions.map(q=>q.kind),services);
  assert.ok(questions.every(q=>q.packet.includes(passage)&&q.packet.includes(finalImage)&&!q.packet.includes(secret)));
  assert.ok(questions.at(-1).packet.includes(replies[4].reason));
  assert.deepEqual(result.proposal.sound,{
    soloShot:2,listen:replies[5].listen,
    other:{notes1:'Silence.',notes2:replies[5].cue,notes3:'Silence.'}
  });
  assert.equal(result.proposal.fields.notes2,replies[3].notes2);
  assert.equal(result.proposal.check,replies[5].check);
  assert.equal(result.proposal.fields.picture3,finalImage);
  assert.equal(result.proposal.fields.frames2,'72');
  assert.ok(result.replies.every(r=>r.route&&!r.route.startsWith('Local')));
  assert.deepEqual(store.chapterFilms.list(p,revision),[]);
});

async function firstMeeting(t,options){
  const ctx=await studio(t,options);
  const {store,conversations,save,get,send}=ctx;
  const p=store.exploreIdea({requestId:randomUUID(),brief:'A book, film and game about an unlisted floor. A bell rings twice.'});
  const base='/studio/projects/'+p,path=base+'/idea';
  const assign=(role,kind)=>save(base+'/team/'+role+'/model',
    {modelId:get(kind).id,stamp:conversations.routing(p).stamp,allow:'yes'});
  const html=async()=>await (await send(path)).text();
  const fields={intent:'team',scopeId:'',requestId:store.studioIdea(p).intro_id,mode:'mission',emphasis:'Keep the bell.'};
  return {...ctx,p,base,path,assign,html,fields};
}

test('the first meeting rechecks a late service change and can recover a disconnected role without sending',async t=>{
  const {base,p,runner,missions,assign,html,fields,path,send,save,questions,conversations}=await firstMeeting(t);
  for(const role of openingRoles)await assign(role,'claude');
  const submit={...fields,mode:'yolo',...modelFields(await html())};
  const list=runner.listAgents;
  runner.listAgents=async()=>{
    runner.listAgents=list;
    await assign('main-studio-agent','codex');
    return list();
  };
  const race=await send(path,submit);
  assert.equal(race.status,409);
  assert.match(await race.text(),/Use updated choices/);
  assert.equal(missions.scope(p),undefined);
  const reviewed={...submit,...modelFields(await html())};
  await save(base+'/team/creative-director/model',{modelId:'',stamp:conversations.routing(p).stamp});
  const missing=await send(path,reviewed);
  assert.equal(missing.status,409);
  const offer=await missing.text();
  assert.match(offer,/Choose a model for Creative Director/);
  assert.match(offer,/Check models again/);
  assert.match(offer,/Keep the bell\./);
  assert.doesNotMatch(offer,/Use updated choices/);
  await assign('creative-director','antigravity');
  const reconnected=await send(path,{...fields,...modelFields(await html()),checkModels:'yes',mode:'yolo'});
  assert.equal(reconnected.status,409);
  assert.match(await reconnected.text(),/Use updated choices/);
  assert.equal(missions.scope(p),undefined);
  assert.equal(missions.list(p).length,0);
  assert.equal(questions.length,0);
});

test('a specialist change on a second device stops a pending YOLO invitation before it acquires permissions',async t=>{
  const {p,runner,missions,assign,html,fields,path,send,save,questions,store}=await firstMeeting(t);
  for(const role of [...openingRoles,'dialogue-specialist'])await assign(role,'claude');
  const submit={...fields,mode:'yolo',...modelFields(await html())};
  const list=runner.listAgents;
  runner.listAgents=async()=>{
    runner.listAgents=list;
    await save(path,{intent:'guest',requestId:fields.requestId,guest:'dialogue-specialist'});
    return list();
  };
  assert.equal((await send(path,submit)).status,409);
  assert.equal(store.studioIdea(p).guest_id,'dialogue-specialist');
  assert.equal(missions.scope(p),undefined);
  assert.deepEqual(missions.list(p),[]);
  assert.deepEqual(questions,[]);
});

test('a phone can recover a private note after inviting a specialist with no assigned model',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {store,p,assign,path,origin,cookie,missions,questions}=await firstMeeting(t);
  const {chromium}=await import('playwright-core');
  for(const role of openingRoles)await assign(role,'claude');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  ui.setDefaultTimeout(7000);
  await ui.context().addCookies([{name:cookie.split('=')[0],value:cookie.split('=')[1],url:origin}]);
  const el=s=>ui.locator(s),errors=[],posts=[];
  ui.on('pageerror',err=>errors.push(err.message));
  ui.on('request',r=>{if(r.method()==='POST')posts.push(new URLSearchParams(r.postData()))});
  await ui.goto(origin+path);
  await el('[name=title]').fill('Keep my working title');
  await el('[data-invite] > summary').tap();
  await el('[name=emphasis]').fill('Leave one shadow.');
  await el('[name=mode]').selectOption('yolo');
  const change=async role=>{
    await el('.guest-choice summary').tap();
    await el('[name=guest]').selectOption(role);
    await el('[data-guest-form] button').tap();
  };
  await change('dialogue-specialist');
  await el('[data-unassigned]').waitFor();
  assert.equal(await el('[data-unassigned]').inputValue(),'Leave one shadow.');
  assert.equal(await el('[data-invite]').count(),0);
  assert.equal(store.studioIdea(p).guest_id,'dialogue-specialist');
  await el('[data-unassigned]').fill('Leave two shadows.');
  await change('');
  await el('[name=emphasis]').waitFor();
  assert.equal(store.studioIdea(p).guest_id,null);
  assert.equal(await el('[name=emphasis]').inputValue(),'Leave two shadows.');
  assert.equal(await el('[name=title]').inputValue(),'Keep my working title');
  assert.equal(await el('[name=mode]').inputValue(),'mission');
  assert.equal(await el('[data-unassigned]').count(),0);
  assert.equal(posts.length,2);
  for(const post of posts)assert.deepEqual([...post.keys()].sort(),['guest','intent','requestId']);
  assert.equal(missions.scope(p),undefined);
  assert.deepEqual(missions.list(p),[]);
  assert.deepEqual(questions,[]);
  assert.deepEqual(errors,[]);
});

test('a specialist added before the first discussion needs their own reviewed model destination',async t=>{
  const {store,p,missions,assign,html,fields,path,save,send,questions}=await firstMeeting(t);
  for(const role of openingRoles)await assign(role,'codex');
  const before=modelFields(await html());
  const guest='dialogue-specialist';
  await save(path,{intent:'guest',requestId:fields.requestId,guest});
  assert.match(await html(),/Choose models for the remaining roles/);
  assert.equal((await send(path,{...fields,...before})).status,409);
  await assign(guest,'claude');
  const note={...fields,guestId:guest,requestId:store.studioIdea(p).intro_id};
  const checked=await html();
  assert.match(checked,/Up to 8 subscription requests/);
  const withGuest=modelFields(checked);
  assert.equal(Object.keys(withGuest).length,8);
  assert.equal((await send(path,{...note,...before})).status,409);
  await assign(guest,'antigravity');
  assert.equal((await send(path,{...note,...withGuest})).status,409);
  assert.equal(missions.scope(p),undefined);
  assert.equal(missions.list(p).length,0);
  await save(path,{...note,...modelFields(await html())});
  const draft=missions.details(p,store.studioIdea(p).intro_mission);
  assert.equal(draft.state,'draft');
  assert.equal(draft.tasks.length,8);
  assert.equal(JSON.parse(draft.tasks[6].input).specialistModel.provider,'antigravity');
  assert.equal(questions.length,0);
});

test('before choosing a format, six leads and a comparison use the explicitly reviewed accounts without a local model',async t=>{
  const {store,p,missions,assign,html,fields,path,send,save,tick,state,questions}=await firstMeeting(t);
  const providers=['codex','claude','antigravity','codex','antigravity','claude','codex'];
  const before=await html();
  assert.match(before,/Choose models/);
  assert.match(before,/Creative Director/);
  assert.doesNotMatch(before,/data-invite/);
  for(const [i,role] of openingRoles.entries())await assign(role,providers[i]);
  await assign('screenwriter','claude');
  const page=await html();
  assert.match(page,/Up to 7 subscription requests/);
  assert.match(page,/Claude Code/);
  assert.match(page,/Antigravity/);
  assert.match(page,/ChatGPT/);
  assert.doesNotMatch(page,/Allows local planning only|model-screenwriter|test@example/);
  const receipt=modelFields(page);
  assert.deepEqual(Object.keys(receipt).sort(),openingRoles.map(id=>'model-'+id).sort());
  assert.equal((await send(path,fields)).status,409);
  assert.equal(missions.scope(p),undefined);
  await assign('project-lead','antigravity');
  assert.equal((await send(path,{...fields,...receipt})).status,409);
  assert.equal(missions.scope(p),undefined);
  assert.equal(missions.list(p).length,0);
  providers[5]='antigravity';
  const valid={...fields,...modelFields(await html())};
  assert.equal(await save(path,valid),path);
  assert.equal(await save(path,valid),path);
  const id=store.studioIdea(p).intro_mission,read=()=>missions.details(p,id),draft=read();
  assert.equal(draft.state,'draft');
  assert.equal(questions.length,0);
  assert.deepEqual(draft.tasks.map(row=>JSON.parse(row.input).specialistModel.provider),providers);
  await assign('creative-director','antigravity');
  const reviewed=await html();
  assert.match(reviewed,/Creative Director · ChatGPT/);
  assert.doesNotMatch(reviewed,/Local planning only/);
  assert.equal(await save(path,{intent:'approve',missionId:id,reviewed:draft.reviewKey}),path+'#idea-discussion');
  const input=JSON.parse(draft.tasks.at(-1).input);
  assert.equal(input.storyMeeting,'book-film-game');
  const discussion=['Hold on the empty doorway.','Let the player ring twice.','Cut before the second bell.',
    'Show the unanswered question.','Use one room for both.','Compare the silence with the bell.'];
  const proposal={recommendation:1,rationale:'We can hear the difference in a single cut.',
    pageFirst:{audienceRisk:'The floor stays hidden.',observerTest:'Check where a reader imagines the extra floor.'},
    playFirst:{audienceRisk:'Players may wait.',observerTest:'Check who calls the lift a second time.'}
  };
  const speakers=[
    {firstPersonThought:discussion[0],sensoryLine:'It rang twice.',questionForReader:'What is missing?'},
    {inspectControl:discussion[1],compareControl:'Hold to call the lift.',essentialInformation:'Remember both chimes.'},
    {closeDetail:discussion[2],wideShot:'Cut to the stairwell.',cutOn:'Listen for the second chime.'},
    {teaser:discussion[3],questionForAudience:'Where will it arrive?'},
    {paperTest:discussion[4],stopWhen:'Listen for the second chime.'}
  ].map(person=>json(person));
  for(const reply of [...speakers,json({sourceNumber:2,continuityCheck:discussion.at(-1)}),json(proposal)]){
    state.reply=reply;await tick();
  }
  const finished=read();
  assert.equal(finished.complete,true,JSON.stringify(finished.tasks.map(row=>[row.run_state,row.last_error])));
  assert.deepEqual(questions.map(q=>q.kind),providers);
  assert.ok(questions.every(q=>q.packet.includes('unlisted floor')));
  assert.ok(discussion.every(line=>questions.at(-1).packet.includes(line)));
  assert.equal(missions.list(p).length,1);
  assert.equal(store.studioIdea(p).direction,null);
  const completed=await html();
  assert.ok(completed.includes('Cut to the stairwell.'));
  assert.match(completed,/Creative Director<.*?Via ChatGPT · Codex/u);
  assert.match(completed,/Main Studio Agent · Recommendation.*?Via ChatGPT · Codex/su);
  assert.doesNotMatch(completed,/Creative Director<[^>]+>[^<]*<small[^>]+>Via Google/);
  assert.equal((completed.match(/class="reply-service"/gu)||[]).length,7);
  assert.doesNotMatch(completed,/temporary-codex|test@example/);
});

for(const [direction,lead,roles] of [
  ['game','game-systems-lead',['gameplay-designer','playability-specialist']],
  ['film','cinematics-editorial-lead',['film-director','editor','sound-effects-designer']],
  ['interactive','cinematics-editorial-lead',['film-director','gameplay-designer','playability-specialist']],
  ['content','marketing-audience-lead',['audience-researcher','positioning-strategist']]
])test('the first meeting for '+direction+' can compare two text plans on named clients and review a separate assignment',async t=>{
  const {store,p,base,missions,assign,html,fields,path,send,save,tick,state,questions}=await firstMeeting(t);
  store.chooseIdea(p,{briefId:store.studioIdea(p).brief_id,direction,title:'The lift',description:'A new floor.',creator:'Studio'});
  const members=[lead,...roles,'main-studio-agent'];
  for(const [i,role] of members.entries())await assign(role,['claude','codex','antigravity'][i%3]);
  const page=await html(),requestId=store.studioIdea(p).plan_id;
  assert.match(page,/Compare two text plans/);
  const data={...fields,requestId,mode:'yolo',...modelFields(page)};
  assert.equal((await send(path,data)).status,409);
  assert.equal(missions.scope(p),undefined);
  await save(path,{...data,comparison:'text'});
  const id=store.studioIdea(p).plan_mission,read=()=>missions.details(p,id);
  const draft=read();
  assert.equal(draft.tasks.length,members.length);
  const leadWork=JSON.parse(draft.tasks.at(-1).input);
  const picked=leadWork.leadReview.assignments.find(a=>a.roleId===roles[0]);
  const tasks=[{assignment:picked.number,action:'plan',instructions:'Test how long the audience will wait.'}];
  const discussion=[json(Object.fromEntries(roles.map(role=>[role,'Plan one cue for '+role+'.']))),
    ...roles.map((_,i)=>'Hold on the door for '+(i+1)+' seconds.'),
    json({recommendation:2,rationale:'The extra beat leaves more time.',options:[
      {title:'Ring once',goal:'Cue the door.',tradeoff:'May be too early.',tasks},
      {title:'Ring twice',goal:'Cue the silence.',tradeoff:'Adds a beat.',tasks}
    ]})];
  for(const reply of discussion){state.reply=reply;await tick()}
  const complete=read();
  assert.equal(complete.complete,true,JSON.stringify(complete.tasks.map(row=>[row.run_state,row.last_error])));
  assert.equal(questions.length,members.length);
  assert.ok(questions[1].packet.includes('Plan one cue for '+roles[0]));
  assert.ok(questions[2].packet.includes('Hold on the door for 1 seconds.'));
  const step=complete.tasks.at(-1);
  const url=base+'/missions/'+id+'/tasks/'+step.id+'/proposal';
  await save(url,{option:'1',fromIdea:direction});
  const [plan]=store.ideaPlans(p);
  assert.equal(plan.state,'draft');
  assert.equal(plan.textOnly,true);
  assert.equal(questions.length,members.length);
  const latest=await html();
  assert.doesNotMatch(latest,/fromPlan=|Rehearse without footage/);
  assert.match(latest,/Text plan/);
  assert.match(latest,/Up to 1 subscription request/);
  const followUp=base+'/missions/'+plan.id;
  const assignment=missions.details(p,plan.id);
  assert.equal(assignment.tasks.length,1);
  await save(followUp+'/authorize',{mode:'yolo',reviewed:assignment.reviewKey});
  state.reply='Test whether the second cue gives a clearer signal.';
  await tick();
  assert.equal(missions.details(p,plan.id).complete,true);
  assert.equal(questions.length,members.length+1);
  assert.equal(questions.at(-1).kind,'codex');
  const outcome=await html();
  assert.match(outcome,/second cue gives/);
  assert.match(outcome,/second cue gives[\s\S]*Via ChatGPT · Codex/u);
  assert.doesNotMatch(outcome,/fromPlan=|Rehearse without footage|Prepare this game build/);
});

test('first meeting on a phone keeps the private pitch and format through two changes of destination before YOLO',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
  const {store,p,assign,path,origin,cookie,missions,questions}=await firstMeeting(t);
  const {chromium}=await import('playwright-core');
  for(const role of openingRoles)await assign(role,'claude');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  ui.setDefaultTimeout(7000);
  await ui.context().addCookies([{name:cookie.split('=')[0],value:cookie.split('=')[1],url:origin}]);
  const el=s=>ui.locator(s),errors=[];
  ui.on('pageerror',err=>errors.push(err.message));
  await ui.goto(origin+path);
  await el('[name=title]').fill('The lost floor');
  await el('[name=direction][value=film]').check();
  await el('[data-invite] > summary').tap();
  await el('[name=emphasis]').fill('Do not show the lift doors.');
  await el('[name=mode]').selectOption('yolo');
  await el('[name=rule]').fill('A secret choice for all three forms');
  await el('[data-start-together] button').tap();
  await el('[data-shared-rule]').waitFor();
  assert.equal(questions.length,0);
  assert.equal(await el('[name=emphasis]').inputValue(),'Do not show the lift doors.');
  assert.equal(await el('[name=mode]').inputValue(),'yolo');
  await el('[data-copy-rule] button').tap();
  assert.equal(await el('[name=emphasis]').inputValue(),'Do not show the lift doors.\nA secret choice for all three forms');
  await el('[name=emphasis]').fill('Do not show the lift doors.');
  const submit=el('[data-invite] form button'),check=el('[data-invite] [role=alert] input[type=checkbox]');
  for(const [role,client] of [['main-studio-agent','codex'],['creative-director','antigravity']]){
    await assign(role,client);
    const reply=ui.waitForResponse(r=>r.url().split('#')[0]===origin+path&&r.request().method()==='POST');
    await submit.tap();
    assert.equal((await reply).status(),409);
    await el('[data-invite] [role=alert]').filter({hasText:client==='codex'?'ChatGPT':'Antigravity'}).waitFor();
    assert.equal(await check.isChecked(),false);
    assert.equal(await el('[name=emphasis]').inputValue(),'Do not show the lift doors.');
    assert.equal(await el('[name=title]').inputValue(),'The lost floor');
    assert.equal(await el('[name=direction][value=film]').isChecked(),true);
    assert.equal(await el('[name=mode]').inputValue(),'yolo');
    assert.equal(missions.scope(p),undefined);
    assert.equal(questions.length,0);
    await check.check();
    assert.equal(missions.scope(p),undefined);
    assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  await submit.tap();
  await el('[data-meeting] [data-control] button').waitFor();
  const id=store.studioIdea(p).intro_mission;
  assert.equal(missions.details(p,id).state,'ready');
  assert.equal(missions.scope(p).mode,'yolo');
  await el('[data-meeting] [data-control] button').tap();
  await ui.getByRole('button',{name:'Resume team'}).waitFor();
  assert.equal(missions.details(p,id).state,'paused');
  assert.equal(missions.list(p).length,1);
  assert.match(missions.details(p,id).goal,/Book, Film, Game/u);
  assert.doesNotMatch(JSON.stringify(missions.details(p,id).tasks),/A secret choice for all three forms/u);
  assert.equal(questions.length,0);
  assert.deepEqual(errors,[]);
});

test('another device can change a specialist without rerouting or duplicating a pending question',async t=>{
  const {base,writer,director,choose,send,save,scopeId,one,two,missions,questions,origin,cookie,get,tick}=await studio(t);
  const path=base+'/canvas';
  const question={id:randomUUID(),scopeId,askTeam:'yes',brief:'How can the ferry feel deserted?','role-screenwriter':'yes'};
  const preview=async(body,status)=>{
    const response=await fetch(origin+path,{method:'POST',headers:{Origin:origin,Cookie:cookie,Accept:'application/json'},
      body:new URLSearchParams(body)});
    const data=await response.json();
    assert.equal(response.status,status,json(data));
    assert.doesNotMatch(json(data),/test@example|workspace|accountId/u);
    return data;
  };
  await choose(writer,'codex');
  const first=await preview(question,409);
  assert.match(first.error,/updated choices/u);
  const key=first.teamModels.screenwriter.key;
  assert.match(key,/^[a-f0-9]{32}$/u);
  assert.ok(!json(first).includes(get('codex').digest));
  assert.equal(first.teamModels.screenwriter.model,modelIds.codex);
  const foreign=writer.replace(one,two);
  await save(foreign+'/model',{modelId:get('codex').id,stamp:missions.consultations.routing(two).stamp,allow:'yes'});
  const other=await (await send(foreign.slice(0,foreign.indexOf('/team/'))+'/canvas')).text();
  assert.ok(!other.includes(key));
  const original={...question,'model-screenwriter':key};
  await choose(writer,'claude');
  const newer=await preview(original,409);
  assert.equal(newer.teamModels.screenwriter.model,modelIds.claude);
  const changed=newer.teamModels.screenwriter.key;
  assert.notEqual(changed,key);
  await preview({...question,'model-screenwriter':'f'.repeat(32)},409);
  assert.equal(questions.length,0);
  // The film director is outside this question. Changing that role is harmless.
  await choose(director,'antigravity');
  const reviewed={...question,'model-screenwriter':changed};
  const result=await preview(reviewed,201);
  await choose(writer,'codex');
  assert.equal((await preview(reviewed,201)).id,result.id);
  const task=missions.details(one,result.id).tasks[0];
  assert.equal(JSON.parse(task.input).specialistModel.provider,'claude');
  assert.ok(!task.input.includes(changed));
  await tick();
  assert.deepEqual(questions.map(q=>q.kind),['claude']);
  assert.ok(!questions[0].packet.includes(changed));
});

test('the scene team gets individual questions and returns confirmed replies to the exact saved take',async t=>{
  const {sceneExample}=await import('../src/story-lab/scene.mjs');
  const {studioWorkReview}=await import('../src/creative-review.mjs');
  const {base,store,one,scopeId,choose,send,questions,origin,cookie,tick,state,missions}=await studio(t);
  const take=store.storyLab.save(one,{id:randomUUID(),fact:null,parent:null,scene:sceneExample});
  const studioWork='beat.'+take.id;
  const review=studioWorkReview(store,one,studioWork);
  assert.ok(review.question.length<=600);
  const cast=review.crew;
  assert.deepEqual(cast,['screenwriter','dialogue-specialist','narrative-continuity-specialist','film-director','gameplay-designer']);
  const services=['codex','claude','antigravity','claude','codex'];
  const body={id:randomUUID(),scopeId,askTeam:'yes',brief:review.question.replaceAll('\n','\r\n'),studioWork};
  for(const [index,role] of cast.entries()){
    await choose(base+'/team/'+role,services[index]);
    body['role-'+role]='yes';
  }
  const post=async status=>{
    const reply=await fetch(origin+base+'/canvas',{method:'POST',headers:{Origin:origin,Cookie:cookie,Accept:'application/json'},
      body:new URLSearchParams(body)});
    const data=await reply.json();
    assert.equal(reply.status,status,json(data));
    return data;
  };
  const {teamModels}=await post(409);
  for(const role of cast)body['model-'+role]=teamModels[role].key;
  const {id}=await post(201);
  const path=base+'/story-lab/'+take.id+'?discussion=mission.'+id;
  const read=async()=>await (await send(path)).text();
  assert.ok((await read()).includes('/missions/'+id));
  assert.ok((await (await send(base+'/missions/'+id)).text()).includes(path+'#scene-notes'));
  assert.equal(questions.length,0);
  const tasks=missions.details(one,id).tasks;
  assert.equal(tasks.length,5);
  const answers=['Keep the first knock.','Drop the last word.','Let her recognize only a sound.','Hold two beats longer.','Make the clue visible after Skip.'];
  for(const [i,task] of tasks.entries()){
    const {specialistWork,canvasQuestion}=JSON.parse(task.input);
    const role=specialistWork.roleId;
    assert.deepEqual(canvasQuestion.part,{shared:review.parts.shared,ask:review.parts.asks[role]});
    state.reply=answers[cast.indexOf(role)];
    await tick();
    assert.equal(questions[i].kind,services[cast.indexOf(role)]);
    const sent=questions[i].packet;
    assert.ok(sent.includes(review.parts.asks[role]));
    for(const other of cast.filter(k=>k!==role))assert.ok(!sent.includes(review.parts.asks[other]));
    for(const hidden of [take.id,sceneExample.prose,sceneExample.line,sceneExample.secret,sceneExample.title,'The last ferry'])assert.ok(!sent.includes(hidden));
    const beforeSwitch=await read();
    assert.ok(beforeSwitch.includes(state.reply));
    assert.equal(beforeSwitch.match(/class="reply-service"/gu)?.length,i+1);
  }
  await choose(base+'/team/screenwriter','claude');
  const result=await read();
  assert.ok((await (await send(base+'/canvas/feed')).json()).posts.includes(path+'#scene-notes'));
  assert.equal(result.match(/Via ChatGPT/gu)?.length,2);
  assert.equal(result.match(/Via Claude Code/gu)?.length,2);
  assert.equal(result.match(/Via Google · Antigravity/gu)?.length,1);
  assert.equal(questions.length,5);
  assert.equal(store.storyLab.open(one,take.id).status,'draft');
});

test('a subscription accepts only the reviewed Canvas text for its named role',()=>{
  const lead=leadReviewTeam.find(role=>role.guideRoleId==='main-studio-agent');
  const roleId='editor';
  const source={kind:'handoff',author:'Editor',body:'Cut to the now empty ramp.',excerpt:false};
  const canvasReplyPlan={source,focus:'Where should the camera be?'};
  const leadReview={assignments:[{number:1,actions:['plan']}]};
  const approved={provider:'codex',agentId:lead.id,canvasTextUse:'comparison',specialistSkill:roleSkill(lead.guideRoleId).pin,
    canvasReplyPlan,leadReview};
  const assignment={provider:'antigravity',agentId:specialistConsultant.id,specialistSkill:roleSkill(roleId).pin,canvasReplyPlan,
    specialistWork:{roleId},canvasTextUse:'assignment'};
  for(const task of [approved,assignment]) {
    assert.doesNotThrow(()=>assertSubscriptionScope(task,'plan'));
    for (const action of ['build','test','render','improve']) assert.throws(()=>assertSubscriptionScope(task,action),ProviderError);
    const blocked=[
      {canvasTextUse:undefined}, {canvasTextUse:'other'}, {specialistSkill:roleSkill('screenwriter').pin},
      {agentId:'not-a-planner'}, {sourceCoordination:{}},{editInspection:{}},{council:{}},{productionDebrief:{}},
      {canvasReplyPlan:{...canvasReplyPlan,productionKind:'film'}},
      {canvasReplyPlan:{...canvasReplyPlan,source:{...source,canvasReference:{label:'Private'}}}},
      {canvasReplyPlan:{...canvasReplyPlan,source:{...source,playtest:{}}}},
      {canvasReplyPlan:{...canvasReplyPlan,team:{replies:[source]}}},
      {canvasReplyPlan:{...canvasReplyPlan,team:{question:'Which one?',replies:[source,{...source,replayEdit:{}}]}}}
    ];
    for(const change of blocked) assert.throws(()=>assertSubscriptionScope({...task,...change},'plan'),ProviderError);
  }
  assert.throws(()=>assertSubscriptionScope({...approved,leadReview:{...leadReview,canvasReference:{}}},'plan'),ProviderError);
  assert.throws(()=>assertSubscriptionScope({...assignment,specialistWork:{roleId,reference:{}}},'plan'),ProviderError);
});

test('an unavailable assignment stops new Canvas work before anyone starts',async t=>{
  const {base,one,store,registry,choose,scopeId,send,save,questions,missions,state}=await studio(t,{media:'game'});
  const note=store.postBrief(one,{id:randomUUID(),brief:'A bridge ahead.'});
  const path=base+'/conversation/question/brief/'+note;
  await choose(base+'/team/level-designer','claude');
  await choose(base+'/team/gameplay-designer','antigravity');
  const fields={scopeId,requestId:randomUUID(),teamPlan:'yes',question:'Can we see the bridge?',
    'role-level-designer':'yes','role-gameplay-designer':'yes'};
  const fresh=async()=>({...fields,...modelFields(await (await send(path)).text())});
  const missing=await send(path,await fresh());
  assert.equal(missing.status,409);
  assert.match(await missing.text(),/Main Studio Agent/u);
  assert.equal(missions.list(one).length,0);
  await choose(base+'/team/main-studio-agent','codex');
  const form=await fresh();
  const id=await save(path,form);
  for(const [kind,role] of [['antigravity','Gameplay Designer'],['codex','Main Studio Agent']]) {
    state.missing=kind;
    await registry.refresh(kind);
    assert.equal(await save(path,form),id);
    const stale=await send(path,{...form,requestId:randomUUID()});
    assert.equal(stale.status,409);
    assert.ok((await stale.text()).includes(role));
    assert.equal(questions.length,0);
    assert.equal(missions.list(one).length,1);
    state.missing=null;
    await registry.refresh(kind);
  }
  assert.equal(missions.details(one,id.split('/').at(-1)).tasks.length,3);
});

test('Studio respects a named Producer when the Studio also has a local default',async t=>{
  const backend={model:'local',provider:'ollama',async installedDigest(){return 'b'.repeat(64);},async complete(){throw new Error('Unexpected local turn');}};
  const {base,one,store,scopeId,save,send,choose,state,registry,missions}=await studio(t,{backend});
  const note=store.postBrief(one,{id:randomUUID(),brief:'Cross the bridge before sundown.'});
  const path=base+'/conversation/question/brief/'+note;
  await choose(base+'/team/producer-coordinator','claude');
  const fields=modelFields(await (await send(path)).text());
  const assignment=async()=>{
    const url=await save(path,{scopeId,requestId:randomUUID(),question:'How do we show how late it is?',teamPlan:'yes',
      'role-editor':'yes','role-screenwriter':'yes',...fields});
    return JSON.parse(missions.details(one,url.split('/').at(-1)).tasks.at(-1).input).leadReview.assignments;
  };
  const producer=leadReviewTeam.find(role=>role.guideRoleId==='producer-coordinator');
  const current=await assignment();
  assert.ok(current.some(a=>a.roleId===producer.guideRoleId));
  assert.ok(!current.some(a=>a.agentId===producer.id));
  state.missing='claude';
  await registry.refresh('claude');
  const later=await assignment();
  assert.ok(!later.some(a=>a.agentId===producer.id || a.roleId===producer.guideRoleId));
});

test('compare the same finished replies after two lead failures without asking the crew again',async t=>{
  const {base,one,origin,cookie,store,scopeId,save,send,tick,choose,state,missions,questions}=await studio(t);
  const note=store.postBrief(one,{id:randomUUID(),brief:'Two people guard a letter.'});
  const path=base+'/conversation/question/brief/'+note;
  await choose(base+'/team/editor','codex');
  await choose(base+'/team/screenwriter','claude');
  const planner=base+'/team/main-studio-agent';
  await choose(planner,'antigravity');
  const fields=modelFields(await (await send(path)).text());
  const url=await save(path,{scopeId,requestId:randomUUID(),teamPlan:'yes',question:'How do we end the argument?',
    'role-editor':'yes','role-screenwriter':'yes',...fields});
  const id=path=>path.split('/').at(-1),details=path=>missions.details(one,id(path));
  const view=path=>missions.catchUp.view(one,id(path));
  state.reply='Hold the closeup on the envelope.';
  await tick();
  state.reply='End on the unanswered question.';
  await tick();
  assert.equal(view(url),undefined);
  state.reply='Missing comparison';
  await tick();
  const old=view(url);
  assert.equal(old.answered,2);
  assert.deepEqual(old.choices.map(c=>c.name),['Main Studio Agent']);
  assert.match(await (await send(url)).text(),/Compare saved answers/);
  await choose(planner,'claude');
  assert.equal((await send(url+'/catch-up',{key:old.key})).status,409);
  const form={key:view(url).key};
  const retry=await save(url+'/catch-up',form);
  assert.equal(await save(url+'/catch-up',form),retry);
  assert.equal(details(retry).tasks.length,1);
  assert.equal(details(retry).state,'ready');
  assert.equal((await send(retry)).status,200);
  assert.equal(questions.length,3);
  await tick();
  assert.equal(view(retry).plannerState,'failed');
  let third;
  if(process.env.GAMEBRAIN_TEST_CHROMIUM){
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
    t.after(()=>browser.close());
    const ui=await browser.newPage({viewport:{width:320,height:780},hasTouch:true});
    ui.setDefaultTimeout(8000);
    await ui.context().addCookies([{name:cookie.split('=')[0],value:cookie.split('=')[1],url:origin}]);
    await ui.goto(origin+retry+'#catch-up');
    const panel=ui.locator('#catch-up');
    assert.equal(await panel.getByRole('heading',{name:'Retry the comparison'}).count(),1);
    assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await Promise.all([ui.waitForURL(u=>u.pathname!==retry),panel.getByRole('button',{name:/Compare saved answers/}).tap()]);
    third=new URL(ui.url()).pathname;
  }else third=await save(retry+'/catch-up',{key:view(retry).key});
  assert.equal(missions.catchUp.view(one,id(retry)).next,id(third));
  const input=JSON.parse(details(third).tasks[0].input);
  const tasks=[{assignment:input.leadReview.assignments[0].number,action:'plan',instructions:'Plan an ending.'}];
  state.reply=json({recommendation:1,rationale:'A silent closeup leaves room for doubt.',options:[
    {title:'Letter',goal:'Hold on the envelope.',tradeoff:'No reaction.',tasks},
    {title:'Guard',goal:'Watch the guard.',tradeoff:'The letter is out of frame.',tasks}
  ]});
  await tick();
  const result=details(third);
  assert.equal(result.complete,true,result.tasks[0].last_error??result.tasks[0].answer);
  assert.equal(view(third).key,undefined);
  assert.equal(view(third).plannerState,'completed');
  assert.equal((await send(third)).status,200);
  assert.equal((await send(base+'/canvas')).status,200);
  const draft=await save(third+'/tasks/'+result.tasks[0].id+'/proposal',{option:'0'});
  assert.deepEqual(details(draft).canvasReplyPlan.team.replies.map(r=>r.postId),details(url).tasks.slice(0,2).map(t=>t.id));
  assert.deepEqual(questions.map(q=>q.kind),['codex','claude','antigravity','claude','claude']);
  assert.ok(questions.slice(2).every(q=>q.packet.includes('closeup on the envelope')&&q.packet.includes('unanswered question')));
});

test('a clipped subscription comparison offers no choices and uses no extra request',async t=>{
  const {base,one,store,scopeId,save,send,tick,choose,state,missions,questions}=await studio(t);
  const note=store.postBrief(one,{id:randomUUID(),brief:'Two passengers argue about the missing ticket.'});
  const path=base+'/conversation/question/brief/'+note;
  await choose(base+'/team/editor','codex');
  await choose(base+'/team/screenwriter','claude');
  await choose(base+'/team/main-studio-agent','antigravity');
  const fields=modelFields(await (await send(path)).text());
  const url=await save(path,{scopeId,requestId:randomUUID(),teamPlan:'yes',question:'How should we end the argument?',
    'role-editor':'yes','role-screenwriter':'yes',...fields});
  await tick();
  await tick();
  const tasks=[{assignment:1,action:'plan',instructions:'Choose the strongest last line.'}];
  state.reply=json({recommendation:1,rationale:'The missing ticket belongs to'.padEnd(320,'x'),options:[
    {title:'The ticket',goal:'Reveal the number.',tradeoff:'Needs a closeup.',tasks},
    {title:'The guard',goal:'Stay on the guard.',tradeoff:'Leaves a mystery.',tasks}
  ]});
  await tick();
  const last=missions.details(one,url.split('/').at(-1)).tasks.at(-1);
  assert.equal(questions.length,3);
  assert.equal(last.run_state,'failed');
  assert.match(last.answer,/ended at the text limit/u);
  assert.equal(last.lead_proposal,null);
});

test('a missing Canvas voice changes clients only on a reviewed retry and comparison keeps the first answer',async t=>{
  const {base,one,choose,tick,questions,scopeId,missions,store,state,send,save}=await studio(t,{media:'game'});
  const note=store.postBrief(one,{id:randomUUID(),brief:'A player crosses an orchard by moonlight.'});
  const design={'lens-puzzle':'yes',fantasy:'Explore an orchard under an eclipse.',
    loop:'Follow the light.',scope:'One bend in the path.',playtest:'Walk it in silence.'};
  store.gameDesign.save(one,{...design,previous:'0'});
  const path=base+'/conversation/question/brief/'+note;
  const level=base+'/team/level-designer';
  await choose(level,'claude');
  await choose(base+'/team/gameplay-designer','antigravity');
  await choose(base+'/team/main-studio-agent','codex');
  const fields={scopeId,requestId:randomUUID(),question:'How should the orchard guide a player toward water?',teamPlan:'yes',
    focus:'Compare a light cue with movement only.','role-level-designer':'yes','role-gameplay-designer':'yes'};
  const original=await save(path,{...fields,...modelFields(await (await send(path)).text())});
  const id=original.split('/').at(-1);
  const end=original+'/catch-up';
  assert.equal(missions.catchUp.view(one,id),undefined);
  const unsupported='I tested it on the workstation. The result is excellent.';
  state.reply=unsupported;
  await tick();
  state.reply='Rustle the leaves at the edge of the bridge.';
  await tick();
  const kept=state.reply;
  assert.equal(missions.catchUp.view(one,id),undefined);
  await tick(1);
  const view=()=>missions.catchUp.view(one,id);
  const old=view();
  assert.equal(old.answered,1);
  assert.deepEqual(questions.map(q=>q.kind),['claude','antigravity']);
  store.gameDesign.save(one,{...design,previous:'1',fantasy:'Investigate an underground waterfall.'});
  await choose(level,'codex');
  assert.equal((await send(end,{key:old.key})).status,409);
  assert.equal(questions.length,2);
  const page=await (await send(original)).text();
  assert.match(page,/Up to 2 subscription requests/u);
  assert.match(page,/previously Claude Code/u);
  const form={key:view().key};
  const next=await save(end,form);
  const retryId=next.split('/').at(-1);
  assert.equal(missions.details(one,retryId).state,'ready');
  await choose(level,'antigravity');
  assert.equal(await save(end,form),next);
  const answer='Keep a clear opening through the nearest branches.';
  state.reply=answer;
  await tick();
  const input=JSON.parse(missions.details(one,retryId).tasks.at(-1).input);
  const tasks=[{assignment:input.leadReview.assignments[0].number,action:'plan',instructions:'Plan a crossing in silence.'}];
  state.reply=json({recommendation:1,rationale:'The opening is visible from farther away.',options:[
    {title:'Frame the path',goal:'Notice a gap in the branches.',tradeoff:'Less mystery.',tasks},
    {title:'Wind in the leaves',goal:'Follow movement.',tradeoff:'May be hard to spot.',tasks}
  ]});
  await tick();
  const result=missions.details(one,retryId);
  assert.equal(result.complete,true,result.tasks.map(t=>t.last_error??t.answer).join(' '));
  assert.deepEqual(questions.map(q=>q.kind),['claude','antigravity','codex','codex']);
  assert.ok(questions[2].packet.includes(fields.question)&&!questions[2].packet.includes(kept));
  assert.ok(questions[3].packet.includes(answer)&&questions[3].packet.includes(kept));
  assert.ok(questions[2].packet.includes(design.fantasy));
  assert.deepEqual(input.leadReview.gameDesign,JSON.parse(missions.details(one,id).tasks.at(-1).input).leadReview.gameDesign);
  assert.ok(questions.every(q=>!q.packet.includes('underground waterfall')&&!q.packet.includes(unsupported)));
  assert.ok(questions.every(q=>!q.packet.includes('No complete text reply')));
  assert.ok((await (await send(next)).text()).includes('All 2 answers together'));
});

test('two game specialists and a lead compare answers across clients and hand off a separate draft',async t=>{
  const {base,one,choose,tick,questions,scopeId,missions,store,state,workspace,send,save}=await studio(t,{media:'game'});
  const note=store.postBrief(one,{id:randomUUID(),brief:'A player needs to find a bridge in the fog.'});
  const path=base+'/conversation/question/brief/'+note;
  await choose(base+'/team/level-designer','claude');
  await choose(base+'/team/gameplay-designer','antigravity');
  await choose(base+'/team/main-studio-agent','codex');
  const fields={scopeId,requestId:randomUUID(),question:'Where would each specialist put a signal?',teamPlan:'yes',focus:'Give two ways to play without the sound.',
    'role-level-designer':'yes','role-gameplay-designer':'yes'};
  const form=modelFields(await (await send(path)).text());
  assert.deepEqual(Object.keys(form).sort(),['model-gameplay-designer','model-level-designer','model-main-studio-agent']);
  const url=await save(path,{...fields,...form});
  const id=url.split('/').at(-1);
  const plans=missions.details(one,id).tasks;
  const input=JSON.parse(plans.at(-1).input);
  const savedWork=roles=>missions.consultations.savedModelTasks(one,roles).tasks;
  assert.deepEqual(savedWork().map(t=>t.kind),['Team question','Team question','Canvas comparison']);
  assert.deepEqual(savedWork(['main-studio-agent']).map(t=>t.taskId),[plans.at(-1).id]);
  const tasks=[{assignment:input.leadReview.assignments[0].number,action:'plan',instructions:'Plan the crossing with sound off.'}];
  const replies=['Use a tall post before the bridge.', 'Change the cursor when the player approaches the post.',
    json({recommendation:1,rationale:'The post works at a distance.',options:[
      {title:'The post',goal:'Signal from afar.',tradeoff:'May interfere with the fog.',tasks},
      {title:'The pointer',goal:'Signal a nearby crossing.',tradeoff:'Less time to react.',tasks}
    ]})];
  for(const reply of replies){state.reply=reply;await tick();}
  const result=missions.details(one,id);
  assert.equal(result.complete,true);
  assert.deepEqual(questions.map(q=>q.kind),['claude','antigravity','codex']);
  assert.equal(JSON.parse(result.tasks.at(-1).lead_proposal).options.length,2);
  assert.deepEqual(JSON.parse(result.tasks.at(-1).proposal_missions),{});
  const pathForReply = base+'/conversation/plan/'+result.tasks[0].id;
  const view = await (await send(pathForReply)).text();
  const receipt = modelFields(view);
  assert.deepEqual(Object.keys(receipt),['model-main-studio-agent']);
  assert.match(view,/ChatGPT · Codex/u);
  const focus='Hold the frame after the ferry passes.';
  const fieldsForGroup={scopeId,requestId:randomUUID(),teamPlan:'yes',focus,...receipt};
  await choose(base+'/team/main-studio-agent','antigravity');
  const stale=await send(pathForReply,fieldsForGroup);
  assert.equal(stale.status,409);
  const changed=await stale.text();
  assert.match(changed,/Use updated choices/u);
  assert.match(changed,/Google · Antigravity/u);
  assert.ok(changed.includes(focus));
  assert.ok(changed.includes(fieldsForGroup.requestId));
  assert.match(changed,/name="teamPlan" value="yes" checked/u);
  assert.equal(questions.length,3);
  const accepted={...fieldsForGroup,...modelFields(changed)};
  const review=await save(pathForReply,accepted);
  await choose(base+'/team/main-studio-agent','claude');
  assert.equal(await save(pathForReply,accepted),review);
  await tick();
  const repeat=missions.details(one,review.split('/').at(-1));
  assert.equal(repeat.complete,true,repeat.tasks[0].answer);
  assert.equal(questions.at(-1).kind,'antigravity');
  assert.ok(questions.at(-1).packet.includes(focus));
  assert.ok(questions.at(-1).packet.includes(replies[0]) && questions.at(-1).packet.includes(replies[1]));
  const current=modelFields(await (await send(pathForReply)).text());
  const solo=await save(pathForReply,{...current,requestId:randomUUID(),scopeId,focus});
  await tick();
  const last=missions.details(one,solo.split('/').at(-1));
  assert.equal(last.complete,true,last.tasks[0].answer);
  assert.equal(questions.at(-1).kind,'claude');
  assert.ok(questions.at(-1).packet.includes(replies[0]) && !questions.at(-1).packet.includes(replies[1]));
  assert.equal(questions.length,5);
  const taskId=result.tasks.at(-1).id;
  const choosePlan=url+'/tasks/'+taskId+'/proposal';
  const followUp=await save(choosePlan,{option:'0'});
  assert.equal(await save(choosePlan,{option:'0'}),followUp);
  const lookup=()=>missions.details(one,followUp.split('/').at(-1));
  const draft=lookup();
  assert.equal(draft.state,'draft');
  assert.equal(questions.length,5);
  assert.equal(draft.tasks[0].specialist,'Level Designer');
  assert.deepEqual(input.leadReview.assignments.map(a=>a.roleId),['level-designer','gameplay-designer']);
  const reviewPage=await (await send(followUp)).text();
  assert.ok(reviewPage.includes('Claude Code') && reviewPage.includes('Connection fingerprint'));
  assert.match(reviewPage,/Up to 1 subscription request/u);
  assert.match(reviewPage,/Level Designer · Claude Code/u);
  assert.ok(reviewPage.indexOf('aria-label="Subscription destinations"') < reviewPage.indexOf('Mark ready to dispatch'));
  const denied=await send(followUp+'/authorize',{mode:'yolo',reviewed:result.reviewKey});
  assert.equal(denied.status,409);
  assert.equal(questions.length,5);
  await choose(base+'/team/level-designer','antigravity');
  const [assigned]=savedWork(['level-designer']);
  assert.equal(assigned.kind,'Mission assignment');
  assert.equal(assigned.choice.provider,'claude');
  assert.equal(assigned.state,'draft');
  await save(followUp+'/authorize',{mode:'yolo',reviewed:draft.reviewKey});
  state.reply='Place a post before the bridge and test the sightline in fog.';
  await tick();
  const complete=lookup();
  assert.equal(complete.complete,true,complete.tasks[0].answer);
  assert.equal(questions.length,6);
  assert.deepEqual(savedWork(),[]);
  assert.equal(questions.at(-1).kind,'claude');
  assert.ok(questions.at(-1).packet.includes(replies[0]) && questions.at(-1).packet.includes(replies[1]));
  for(const {packet} of questions) {
    assert.ok(!packet.includes(workspace));
    assert.ok(!packet.includes(one));
    for(const receipt of [form,current,accepted]) assert.ok(!packet.includes(receipt['model-main-studio-agent']));
  }
});

test('film planning on a phone keeps a comparison through a model switch and names the next destination',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:55000},async t=>{
  const {chromium}=await import('playwright-core');
  const {origin,cookie,base,one,store,missions,scopeId,save,send,tick,choose,director,state,questions}=await studio(t);
  const id=store.postBrief(one,{id:randomUUID(),brief:'Hide the guard’s identity until the ferry lands.'});
  const ask=base+'/conversation/question/brief/'+id;
  const lead=base+'/team/main-studio-agent';
  await choose(director,'claude');
  await choose(base+'/team/editor','antigravity');
  await choose(lead,'codex');
  const choices=modelFields(await (await send(ask)).text());
  const replies=await save(ask,{scopeId,requestId:randomUUID(),question:'What should the last frame show?',
    'role-film-director':'yes','role-editor':'yes',...choices});
  state.reply='Hold on the shadow.';
  await tick();
  state.reply='Cut to the ramp.';
  await tick();
  const first=missions.details(one,replies.split('/').at(-1)).tasks[0];
  const path=origin+base+'/conversation/plan/'+first.id;
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:320,height:760},javaScriptEnabled:false});
  ui.setDefaultTimeout(6000);
  await ui.context().addCookies([{name:cookie.split('=')[0],value:cookie.split('=')[1],url:origin}]);
  await ui.goto(path);
  const fits=async()=>assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  await fits();
  const f=ui.locator('[name=focus]');
  const askBoth=ui.locator('[name=teamPlan][value=yes]');
  const button=ui.getByRole('button',{name:'Request mission options'});
  const note='When do we see the face? </textarea><b>Keep my words</b>';
  await askBoth.check();
  await f.fill(note);
  const request=await ui.locator('[name=requestId]').inputValue();
  await choose(lead,'claude');
  const response=ui.waitForResponse(r=>r.url()===path && r.request().method()==='POST');
  await button.click();
  assert.equal((await response).status(),409);
  assert.equal(await f.inputValue(),note);
  assert.ok(await askBoth.isChecked());
  assert.equal(await ui.locator('[name=requestId]').inputValue(),request);
  assert.equal(await ui.getByText('Keep my words',{exact:true}).count(),0);
  const review=ui.locator('.crew-models[role=alert]');
  assert.equal(await review.locator('li').count(),1);
  assert.match(await review.innerText(),/Main studio agent\s+· Claude Code/u);
  await fits();
  await review.getByRole('checkbox').check();
  await button.click();
  await ui.waitForURL(origin+base+'/missions/*');
  const result=()=>missions.details(one,ui.url().split('/').at(-1));
  const task=result().tasks[0];
  const assignment=JSON.parse(task.input).leadReview.assignments.find(a=>a.roleId==='editor').number;
  const tasks=[{assignment,action:'plan',instructions:'Plan a cut to the ramp.'}];
  state.reply=json({recommendation:1,rationale:'See the empty landing first.',options:[
    {title:'The ramp',goal:'See the arrival.',tradeoff:'No face yet.',tasks},
    {title:'The face',goal:'Reveal the guard.',tradeoff:'Less suspense.',tasks}
  ]});
  await tick();
  assert.equal(result().complete,true,result().tasks[0].answer);
  const draft=await save(new URL(ui.url()).pathname+'/tasks/'+task.id+'/proposal',{option:'0'});
  await ui.goto(origin+draft);
  const recipients=ui.getByRole('region',{name:'Subscription destinations'});
  assert.match(await recipients.innerText(),/Editor · Google · Antigravity/u);
  for(const width of [320,375,1280]) {
    await ui.setViewportSize({width,height:812});
    await fits();
  }
  assert.equal(questions.length,3);
  assert.equal(result().state,'draft');
});

test('switch the missing handoff to another client without sending the finished jobs again',async t=>{
  const {base,one,scopeId,save,send,tick,choose,state,missions,questions}=await studio(t,{media:'game'});
  const change=provider=>choose(base+'/team/gameplay-designer',provider);
  await choose(base+'/team/project-lead','claude');
  await choose(base+'/team/level-designer','codex');
  await change('antigravity');
  await choose(base+'/team/main-studio-agent','codex');
  const doc=await (await send(base+'/team')).text();
  const assignments=JSON.parse(doc.match(/data-team-models="([^"]+)"/u)[1].replaceAll('&quot;','"'));
  const models=Object.fromEntries(Object.entries(assignments).map(([id,m])=>['model-'+id,m.key]));
  const path=await save(base+'/canvas',{id:randomUUID(),scopeId,askTeam:'yes',brief:'How can I reach the boat in fog?',
    handoffLead:'project-lead',teamPlan:'yes','role-level-designer':'yes','role-gameplay-designer':'yes',...models});
  const id=path.split('/').at(-1),view=()=>missions.catchUp.view(one,id);
  const assignment='Reward following the light.';
  state.reply=json({'level-designer':'Mark the pier entrance.','gameplay-designer':assignment});
  await tick();
  const kept='Put an amber lamp over the entrance.';
  state.reply=json({response:'keep',reason:'The pier is hard to find.',proposal:kept,next:'Move the lamp one metre higher.'});
  await tick();
  state.reply='Malformed reply to discard';
  await tick();
  await tick(1);
  const old=view();
  assert.equal(old?.answered,2);
  const end=path+'/catch-up';
  await change('claude');
  assert.equal((await send(end,{key:old.key})).status,409);
  assert.match(await (await send(path)).text(),/handoff includes the assignment and preceding reply/);
  const cut=questions.length;
  const retry=(await save(end,{key:view().key})).split('/').at(-1);
  const details=()=>missions.details(one,retry);
  assert.equal(details().state,'ready');
  assert.deepEqual(details().tasks.map(t=>t.specialist),['Gameplay Designer','Main Studio Agent']);
  await change('codex');
  state.reply=json({response:'keep',reason:'The path needs a payoff.',proposal:'Reveal the mooring rope.',next:'Try with the sound off.'});
  await tick();
  const input=JSON.parse(details().tasks.at(-1).input);
  const tasks=[{assignment:input.leadReview.assignments[0].number,action:'plan',instructions:'Block out the pier.'}];
  state.reply=json({recommendation:1,rationale:'The lamp points to the boat.',options:[
    {title:'Light',goal:'Show a way to the pier.',tradeoff:'Less mystery.',tasks},
    {title:'Sound',goal:'Follow the waves.',tradeoff:'Harder without sound.',tasks}
  ]});
  await tick();
  const result=details();
  assert.ok(result.complete,result.tasks.map(t=>t.last_error??t.answer).join(' '));
  assert.deepEqual(questions.slice(cut).map(q=>q.kind),['claude','codex']);
  assert.ok(questions[cut].packet.includes(assignment)&&questions[cut].packet.includes(kept));
  assert.ok(questions[cut+1].packet.includes(kept)&&questions[cut+1].packet.includes('mooring rope'));
  assert.ok(questions.slice(cut).every(q=>!q.packet.includes('Malformed reply')));
});

test('handoff and comparison validate both extra leads under the mission lock',async t=>{
  const {base,one,choose,send,save,scopeId,missions,questions}=await studio(t,{media:'game'});
  const path=base+'/canvas';
  const lead=base+'/team/project-lead';
  const compare=base+'/team/main-studio-agent';
  await choose(lead,'codex');
  await choose(compare,'claude');
  await choose(base+'/team/level-designer','codex');
  await choose(base+'/team/gameplay-designer','antigravity');
  const form={id:randomUUID(),scopeId,askTeam:'yes',brief:'Can the player find the ferry through fog?',
    handoffLead:'project-lead',teamPlan:'yes','role-level-designer':'yes','role-gameplay-designer':'yes'};
  const current=async()=>{
    const doc=await (await send(base+'/team')).text();
    const entries=JSON.parse(doc.match(/data-team-models="([^"]+)"/u)[1].replaceAll('&quot;','"'));
    return Object.fromEntries(Object.entries(entries).map(([id,m])=>['model-'+id,m.key]));
  };
  const old=await current();
  await choose(lead,'claude');
  const handoff=await send(path,{...form,...old});
  assert.equal(handoff.status,409);
  assert.match(await handoff.text(),/updated choices/u);
  const newer=await current();
  await choose(compare,'antigravity');
  const changed=await send(path,{...form,...newer});
  assert.equal(changed.status,409);
  assert.match(await changed.text(),/updated choices/u);
  const mission=await save(path,{...form,...await current()});
  const tasks=missions.details(one,mission.split('/').at(-1)).tasks;
  assert.deepEqual(tasks.map(task=>JSON.parse(task.input).specialistModel.provider),
    ['claude','codex','antigravity','antigravity']);
  assert.equal(questions.length,0);
});

test('changing from a local model to a subscription or back requires a new look at the destinations',async t=>{
  const backend={provider:'ollama',model:'local',async installedDigest(){return 'b'.repeat(64)},async complete(){assert.fail('held')}};
  const {base,writer,choose,send,save,scopeId,stamp,one,missions,questions}=await studio(t,{backend});
  const form={id:randomUUID(),scopeId,askTeam:'yes',brief:'What is left on the seat?','role-screenwriter':'yes'};
  const path=base+'/canvas';
  assert.ok((await (await send(path)).text()).includes('data-team-models="{}"'));
  await choose(writer,'codex');
  const switched=await send(path,form);
  assert.equal(switched.status,409);
  assert.match(await switched.text(),/updated choices/u);
  const selected=JSON.parse((await (await send(path)).text()).match(/data-team-models="([^"]+)"/u)[1].replaceAll('&quot;','"'));
  await save(writer+'/model',{modelId:'',stamp:stamp()});
  assert.equal((await send(path,{...form,'model-screenwriter':selected.screenwriter.key})).status,409);
  const location=await save(path,form);
  assert.equal(JSON.parse(missions.details(one,location.split('/').at(-1)).tasks[0].input).specialistModel,undefined);
  assert.equal(questions.length,0);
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
  const stale=await send(route,form);
  assert.equal(stale.status,409);
  const html=await stale.text();
  assert.match(html,/Use updated choices/u);
  assert.ok(html.includes(form.question));
  assert.match(html,/name="role-gameplay-designer" value="yes" checked/u);
  const choices=modelFields(html);
  assert.deepEqual(Object.keys(choices).sort(),['model-gameplay-designer','model-level-designer']);
  const url=await save(route,{...form,...choices});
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
  await choose(base+'/team/level-designer','codex');
  for (const html of [await (await send(base)).text(), (await (await send(base+'/canvas/feed')).json()).posts]) {
    assert.equal(html.match(/class="reply-service"/gu)?.length,2);
    assert.ok(html.includes('Via Claude Code · <code>'+modelIds.claude+'</code>'));
    assert.ok(html.includes('Via Google · Antigravity · <code>'+modelIds.antigravity+'</code>'));
    assert.ok(!html.includes('Via ChatGPT'));
  }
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

test('a script-free film question retains custom direction and roles through a model switch',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:55000},async t=>{
  const {chromium}=await import('playwright-core');
  const {origin,cookie,base,one,store,missions,choose,director,questions}=await studio(t);
  const id=store.postBrief(one,{id:randomUUID(),brief:'A passenger has disappeared. How do we show who knows?'});
  const path=origin+base+'/conversation/question/brief/'+id;
  await choose(director,'claude');
  await choose(base+'/team/editor','antigravity');
  await choose(base+'/team/cinematics-editorial-lead','codex');
  await choose(base+'/team/main-studio-agent','codex');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},javaScriptEnabled:false});
  ui.setDefaultTimeout(6000);
  await ui.context().addCookies([{name:cookie.split('=')[0],value:cookie.split('=')[1],url:origin}]);
  await ui.goto(path+'?guide=film');
  const q=ui.locator('[name=question]');
  const f=ui.locator('[name=focus]');
  const unchecked=ui.locator('[name=role-sound-effects-designer]');
  const lead=ui.locator('[name=delegate]');
  const compare=ui.locator('[name=teamPlan]');
  const button=ui.locator('#guided-question button.action');
  const note='What does she hide? </textarea><b>Leave it unseen</b>';
  const focus='Stay on the guard or cut to the mirror?';
  await q.fill(note);
  await f.fill(focus);
  await unchecked.uncheck();
  await lead.check();
  assert.ok(await compare.isChecked());
  const request=await ui.locator('[name=requestId]').inputValue();
  await choose(director,'codex');
  const response=ui.waitForResponse(r=>r.url()===path && r.request().method()==='POST');
  await button.click();
  assert.equal((await response).status(),409);
  assert.equal(await q.inputValue(),note);
  assert.equal(await f.inputValue(),focus);
  assert.ok(await lead.isChecked());
  assert.ok(await compare.isChecked());
  assert.ok(!await unchecked.isChecked());
  assert.equal(await ui.locator('[name=requestId]').inputValue(),request);
  const review=ui.locator('.crew-models[role=alert]');
  assert.equal(await review.locator('li').count(),4);
  assert.match(await review.innerText(),/Film Director\s+· ChatGPT/u);
  assert.ok(!await ui.getByText('Leave it unseen',{exact:true}).count());
  assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  await review.getByRole('checkbox').check();
  await button.click();
  await ui.waitForURL(origin+base+'/missions/*');
  const tasks=missions.details(one,ui.url().split('/').at(-1)).tasks;
  assert.deepEqual(tasks.map(t=>JSON.parse(t.input).specialistModel.provider),['codex','codex','antigravity','codex']);
  assert.equal(questions.length,0);
});

test('phone and desktop keep a draft through a change of service on Canvas and in a team handoff',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:60000},async t=>{
  const {chromium}=await import('playwright-core');
  const {origin,cookie,base,writer,director,choose,questions,one,missions}=await studio(t);
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:320,height:740},hasTouch:true});
  ui.setDefaultTimeout(6500);
  await ui.context().addCookies([{name:cookie.split('=')[0],value:cookie.split('=')[1],url:origin}]);
  const post=[],errors=[];
  ui.on('pageerror',e=>errors.push(e.message));
  await ui.route('**/*',route=>{
    const {origin:host,pathname}=new URL(route.request().url());
    if(host!==origin){errors.push(host);return route.abort()}
    if(pathname===base+'/canvas' && route.request().method()==='POST')post.push(route.request().postData());
    return route.continue();
  });
  const panel=ui.locator('[data-team-models]');
  const changed=panel.getByRole('button',{name:'Use updated choices'});
  const fits=async()=>assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  const brief='Who sees the empty seat first?';
  const submit=async button=>{
    const reply=ui.waitForResponse(r=>r.url()===origin+base+'/canvas' && r.request().method()==='POST');
    await ui.locator(button).tap();
    return reply;
  };
  await choose(writer,'codex');
  await choose(director,'antigravity');
  const lead=base+'/team/project-lead';
  await choose(lead,'claude');
  await ui.goto(origin+base+'/canvas');
  await ui.getByRole('button',{name:'Open Studio guide'}).tap();
  await ui.locator('.gb-draft textarea').fill(brief);
  await ui.getByRole('button',{name:'Draft and choose crew'}).tap();
  assert.equal(post.length,0);
  assert.equal(questions.length,0);
  await ui.locator('[data-member="screenwriter"]').check();
  await ui.locator('[data-apply]').tap();
  const text=ui.locator('#lc-text');
  assert.equal(await text.inputValue(),brief);
  assert.match(await panel.innerText(),/Up to 1 subscription request/u);
  await panel.locator('summary').tap();
  assert.ok((await panel.innerText()).includes(modelIds.codex));
  await choose(writer,'claude');
  assert.equal((await submit('[data-send]')).status(),409);
  await changed.waitFor();
  assert.equal(await ui.locator('[data-send]').isVisible(),false);
  assert.equal(await text.inputValue(),brief);
  assert.ok((await panel.innerText()).includes(modelIds.claude));
  await fits();
  await changed.tap();
  assert.equal(post.length,1);
  assert.equal(await text.inputValue(),brief);
  assert.match(await ui.locator('[data-selected]').innerText(),/Claude Code/u);
  const updated=await submit('[data-send]');
  assert.equal(updated.status(),201);
  const task=missions.details(one,(await updated.json()).id).tasks[0];
  assert.equal(JSON.parse(task.input).specialistModel.provider,'claude');
  await ui.setViewportSize({width:1280,height:800});
  await ui.goto(origin+base+'/team');
  await ui.locator('#team-query').fill('watchmaker compass');
  await ui.locator('#team-deep').check();
  const npc=ui.locator('[data-person="npc-writer"]');
  await npc.locator('.tr-hit').tap();
  assert.match(await npc.locator('[data-hit]').innerText(),/watchmaker.*compass/iu);
  await npc.locator('.tr-jobs-for').tap();
  assert.equal(await ui.locator('#team-job-person').inputValue(),'npc-writer');
  await ui.locator('#team-deep').uncheck();
  for(const [name,id] of [['screenwriter','screenwriter'],['film director','film-director']]){
    await ui.locator('#team-query').fill(name);
    await ui.locator('[data-person="'+id+'"] [data-add]').tap();
  }
  await ui.locator('#team-question').fill(brief);
  await ui.locator('#team-split').check();
  await ui.locator('#team-cues [name=filmCue]').fill('At the bell');
  await ui.locator('#team-cues [name=playCue]').fill('Open the gate');
  assert.match(await panel.innerText(),/Up to 3 subscription requests/u);
  await choose(lead,'codex');
  assert.equal((await submit('#team-send')).status(),409);
  await changed.waitFor();
  assert.equal(await ui.locator('#team-send').isVisible(),false);
  assert.ok((await panel.innerText()).includes(modelIds.codex));
  for (const width of [1280,375,320]) {
    await ui.setViewportSize({width,height:800});
    await fits();
  }
  await changed.tap();
  assert.match(await ui.locator('[data-service-for="project-lead"]').textContent(),/ChatGPT/u);
  assert.equal(await ui.locator('#team-question').inputValue(),brief);
  assert.equal(await ui.locator('#team-cues [name=filmCue]').inputValue(),'At the bell');
  assert.equal(await ui.locator('#team-cues [name=playCue]').inputValue(),'Open the gate');
  assert.equal(post.length,3);
  const handed=await submit('#team-send');
  assert.equal(handed.status(),201);
  await ui.waitForURL(origin+base+'/missions/*');
  const tasks=missions.details(one,ui.url().split('/').at(-1)).tasks;
  assert.deepEqual(tasks.map(t=>JSON.parse(t.input).specialistModel.provider),['codex','claude','antigravity']);
  assert.equal(post.length,4);
  assert.equal(questions.length,0);
  assert.deepEqual(errors,[]);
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
  await ui.goto(origin+page);
  const group=area.locator('[name=group]');
  const source=group.locator('optgroup[label="By current model"] option').filter({hasText:'ChatGPT'});
  assert.equal(await source.count(),1);
  await group.selectOption(await source.getAttribute('value'));
  await area.locator('[name=modelId]').selectOption(get('antigravity').id);
  await area.getByRole('checkbox').check();
  await fits();
  await area.getByRole('button',{name:'Review assignments'}).tap();
  await review.waitFor();
  assert.match(await review.innerText(),/From ChatGPT[^]*4 roles will change[^]*To Google/u);
  assert.doesNotMatch(await review.innerText(),/Screenwriter/u);
  for(const width of [320,375,768,1280]){
    await ui.setViewportSize({width,height:812});await fits();
  }
  await ui.setViewportSize({width:375,height:812});
  await review.getByRole('checkbox').check();
  await review.getByRole('button',{name:'Confirm assignments'}).tap();
  await ui.waitForURL(origin+page+'?saved=1');
  assert.equal(conversations.modelReference(one,'screenwriter').provider,'claude');
  assert.equal(conversations.modelReference(one,'producer-coordinator').provider,'antigravity');
  await fits();
  assert.equal(questions.length,1);
  assert.deepEqual(outside,[]);
});

async function dualHandoff(t,options) {
  const env=await studio(t,options);
  const {store,one,missions}=env;
  const m=missions.create(one,{title:'Private departure entrance',goal:'Private warehouse key'});
  const c=missions.responsibilities;
  const asset=store.library.save(null,{title:'Secret map',label:'Pin'},{id:randomUUID(),kind:'document',
    filename:'private.txt',preview:null,sha256:'f'.repeat(64),size:4});
  store.library.pin(one,asset.assetId,asset.versionId);
  c.assign(one,{id:randomUUID(),mission:m,stamp:c.open(one,m).stamp,lead:'creative-director',trigger:'daily',
    notices:'blockers',days:'7',evidence:'asset',version:asset.versionId,
    outcome:'Hold the glance until she hears the bell.',success:'Private owner test.',confirm:'yes'});
  await c.check(one,m,{stamp:c.open(one,m).stamp,action:'check'},{libraryFiles:{verify:async ref=>assert.equal(ref.id,asset.versionId)}});
  const peer=missions.twoLeads;
  const id=peer.save(one,m,{stamp:peer.open(one,m).stamp,id:randomUUID(),other:'cinematics-editorial-lead',
    checkpoint:'The pilot looked away on the chime.',correction:'Leave two beats before the cut.',approved:'yes'});
  const detail=()=>peer.open(one,m,id);
  const draft=()=>peer.draft(one,m,id,{stamp:detail().stamp,allow:'yes'},(a,b)=>env.runner.validateTask(a,b));
  const link=env.base+'/missions/'+m+'/responsibility/leads/'+id;
  return {...env,m,id,detail,draft,link};
}

test('two leads see the same approved fields independently through different subscription clients',async t=>{
  const {base,workspace,choose,questions,missions,one,detail,draft,state,tick}=await dualHandoff(t);
  assert.throws(()=>draft(),{status:409});
  await choose(base+'/team/creative-director','claude');
  await choose(base+'/team/cinematics-editorial-lead','antigravity');
  const work=draft();
  assert.equal(detail().team,null);
  assert.equal(questions.length,0);
  const proposals=['Try holding the close-up through the second echo. Replay without sound to check the pause.',
    'Try a wide shot after the second beat. Watch the cut twice and check her gaze.'];
  for(const [i,proposal] of proposals.entries()){
    state.reply=proposal;
    await tick();
    const outcome=missions.details(one,work).tasks[i];
    assert.equal(questions.length,i+1,JSON.stringify(outcome.run));
    assert.equal(questions[i].kind,['claude','antigravity'][i]);
    const {packet}=questions[i];
    for(const part of Object.values(detail().entry.words)) assert.ok(packet.includes(part),packet.slice(-1400));
    assert.doesNotMatch(packet,/warehouse key|Private departure|Secret map|private\.txt|Private owner|The last ferry|board without|second echo|wide shot/);
    assert.equal(packet.includes(workspace),false);
    if(!i) assert.equal(detail().team,null);
  }
  assert.deepEqual(detail().team.lines,proposals);
  assert.equal(detail().exercise,null);
  assert.equal(detail().team.review,null);
});

test('two leads retain both private results and the exact clients reviewed for the approved handoff',async t=>{
  const {base,link,choose,save,send,detail,questions,state,tick,missions,one}=await dualHandoff(t);
  const page=async p=>await (await send(p)).text();
  const lead=base+'/team/creative-director';
  const other=base+'/team/cinematics-editorial-lead';
  const request=()=>({stamp:detail().stamp,action:'draft',allow:'yes'});
  await choose(lead,'codex');
  assert.doesNotMatch(await page(link),/Queue both requests/);
  await choose(other,'claude');
  const prior=request();
  assert.match(await page(link),/Queue both requests/);
  await choose(other,'antigravity');
  assert.equal((await send(link,prior)).status,409);
  assert.equal((await send(link,{...request(),allow:''})).status,409);
  await save(link,{stamp:detail().stamp,action:'practice',first:'Wait 3 seconds.',second:'Hold on the bell.'});
  const path=await save(link,request());
  const html=await page(path);
  assert.match(html,/Private brief · Check/);
  assert.match(html,/Leave two beats/);
  assert.match(html,/Open brief and compare replies/);
  assert.doesNotMatch(html,/Add specialist task|Remove task/);
  assert.equal(questions.length,0);
  assert.equal((await send(link,request())).status,409);
  await choose(lead,'claude');
  const replies=['Proposal. Hold the close-up two beats. Compare the pause with the chime.',
    'Proposal. Keep two beats. Check the cut with a spoken count.'];
  for(const reply of replies){ state.reply=reply;await tick(); }
  assert.deepEqual(questions.map(q=>q.kind),['codex','antigravity']);
  for(const {packet} of questions) {
    assert.doesNotMatch(packet,/Hold on the bell|Wait 3 seconds/);
    assert.match(packet,/independent proposal/);
  }
  assert.deepEqual(detail().team.lines,replies);
  assert.equal(detail().frozen[0].model.provider,'codex');
  assert.equal(detail().settings.plans[0].model.provider,'claude');
  const verdict=source=>({stamp:detail().stamp,source,action:'assess',arepeated:'no',ainvented:'no',atest:'yes',
    brepeated:'no',binvented:'no',btest:source==='team'?'yes':'unclear',note:'Check timing for '+source});
  const earlier=verdict('team');
  await save(link,verdict('exercise'));
  assert.equal((await send(link,earlier)).status,409);
  assert.equal(await save(link,verdict('team')),link+'#team');
  assert.equal(detail().team.review.decisions[1].usable,true);
  assert.equal(detail().exercise.review.decisions[1].usable,false);
  assert.equal(missions.details(one,detail().mission).complete,true);
  const final=await page(link);
  for(const key of ['Check timing for team','Check timing for exercise',...replies])assert.ok(final.includes(key));
});

test('a crew choice comparison reads a completed local planning record or a signed-in route without contacting either client again',async t=>{
  const local=[];
  const backend={model:'installed-model',provider:'ollama',async installedDigest(){return 'a'.repeat(64)},
    async complete(r){local.push(r);return {complete:true,message:{role:'assistant',content:'Try a hands-on version with just two items.'}}}};
  const {base,workspace,missions,one,questions,choose,tick}=await studio(t,{media:'game',backend});
  const lab=missions.crewReview;
  missions.saveScope(one,{mode:'mission',workspace,actions:['plan'],agentIds:[specialistConsultant.id]});
  async function run(depth){
    const m=missions.create(one,{title:'One step',goal:'Try a recipe.'});
    missions.addTask(one,m,{agentId:specialistConsultant.id,specialist:'Crafting Designer',action:'plan',instructions:'Explain the crafting recipe.'});
    const {reviewKey,tasks}=missions.details(one,m);
    missions.authorize(one,m,'mission',reviewKey);
    await tick();
    const id=tasks[0].id;
    const before=missions.details(one,m);
    assert.equal(before.complete,true);
    const view=lab.open(one,id);
    assert.equal(view.comparison,null);
    lab.rate(one,id,{stamp:view.stamp,role:'crafting-designer',depth,why:'Check the item count.',confirm:'yes'});
    const after=lab.open(one,id);
    assert.equal(after.comparison.advice.path,depth,JSON.stringify(after.comparison.advice.checks));
    assert.equal(after.comparison.methodAgrees,true);
    assert.deepEqual(missions.details(one,m),before);
  }
  await run('focused');
  assert.equal(local.length,1);
  assert.equal(questions.length,0);
  await choose(base+'/team/crafting-designer','claude');
  await run('full');
  assert.equal(local.length,1);
  assert.equal(questions.length,1);
  assert.equal(lab.list(one).stats.both,2);
});
