import { ProviderError, verify, fingerprint } from './host.mjs';
import { codexLimitReached, codexWindows, geminiWindows, supportsLimits } from './limits.mjs';
import { startReadOnlySession, textTurn } from '../openbot-source/read-only-session.mjs';

const executionTime = 150_000;
const id = /^[a-z][a-zA-Z0-9._-]{0,95}$/u;
const withoutColour = s => s.replace(/\x1b\[[0-9;]*m/gu,'').trim();
function parse(s) {
  try { return JSON.parse(s); } catch { throw new ProviderError('incomplete'); }
}
function events(s) {
  const items = s.trim().split(/\r?\n/u).map(parse);
  verify(items.length > 0 && items.every(x => x && typeof x === 'object' && !Array.isArray(x)));
  return items;
}
function only(list) {
  verify(list.length === 1);
  return list[0];
}
function subscription(type,identity,models) {
  const options = [...new Set(models.filter(name => typeof name === 'string' && id.test(name)))];
  verify(options.length && options.length <= 128,'models');
  return {identity:fingerprint([type,...identity]), models:options};
}

const codexFlags = ['app-server','--listen','stdio://','-c','model_provider="openai"',
  '-c','web_search="disabled"','-c','mcp_servers={}','-c','analytics.enabled=false',
  ...['plugins','apps','hooks','memories','shell_snapshot','shell_tool','unified_exec','multi_agent',
    'skill_mcp_dependency_install'].flatMap(name=>['--disable',name])];

// Inspect the existing login. Setting forced_login_method can sign the owner
// out of other Codex clients when an API account is active.
async function codexAccount(session) {
  const {account} = await session.request('account/read',{refreshToken:false});
  verify(account,'login');
  verify(account.type==='chatgpt' && account.email,'account');
  return [account.email,account.planType,account.workspaceName];
}

// Reuse the bounded OpenBot stdio transport for account and catalogue requests.
// These have no thread, no prompt, no login flow and no token refresh request.
async function codexRead({open},read) {
  const session = open(codexFlags);
  try {
    await session.request('initialize',{clientInfo:{name:'gamebrain',title:'GameBrain',version:'0.1.0'}});
    session.notify('initialized');
    return await read(session);
  } finally { await session.stop(); }
}

async function codexInfo(io) {
  return codexRead(io,async session=>{
    const account = await codexAccount(session);
    const models = [];
    let cursor;
    for (let page=0;page<6;page++) {
      const result = await session.request('model/list',{cursor,limit:50,includeHidden:false});
      verify(Array.isArray(result?.data),'models');
      for (const entry of result.data) {
        if (!entry?.hidden && /^gpt-/u.test(entry?.model)) models.push(entry.model);
      }
      cursor = result.nextCursor;
      if (!cursor) break;
    }
    verify(!cursor,'models');
    return subscription('codex',account,models);
  });
}

async function codexTurn({open,cwd}, model, prompt, identity) {
  const turn = textTurn();
  const session = open(codexFlags,turn.callbacks);
  try {
    const started = await startReadOnlySession(session,cwd,{model,modelProvider:'openai',
      baseInstructions:'You are a GameBrain studio specialist. Answer the supplied question using only the text supplied. Do not call tools.',
      developerInstructions:'Return the requested text only. Never open files or contact other services.'});
    const threadId=started.thread?.id;
    verify(threadId && started.model===model && started.modelProvider==='openai','changed');
    verify(fingerprint(['codex',...await codexAccount(session)])===identity,'changed');
    return await turn.read(session,{threadId,prompt,turnTimeout:executionTime,deliverable:'studio reply',
      effort:model==='gpt-6.1-sol'?'high':undefined});
  } finally { await session.stop(); }
}

const claudeFlags = ['--safe-mode','--print','--no-session-persistence','--tools','',
  '--permission-mode','dontAsk','--permission-prompts','none','--disable-slash-commands',
  '--strict-mcp-config','--no-chrome','--output-format','stream-json','--verbose'];
const init = {type:'control_request',request_id:'gb-catalogue',request:{subtype:'initialize',hooks:{},agents:{}}};

async function claudeInfo({run}) {
  const auth = parse(await run(['--safe-mode','auth','status','--json']).catch(e => {
    if (e.code === 'failed') throw new ProviderError('login');
    throw e;
  }));
  verify(auth?.loggedIn===true,'login');
  verify(auth.authMethod==='claude.ai' && auth.apiProvider==='firstParty' && !auth.apiKeySource &&
    auth.subscriptionType && auth.email,'account');
  const lines = events(await run([...claudeFlags,'--input-format','stream-json'],JSON.stringify(init)+'\n'));
  const response = only(lines.filter(l=>l.type==='control_response' &&
    (l.request_id===init.request_id || l.response?.request_id===init.request_id))).response;
  const info=response?.response;
  verify(response?.subtype==='success' && info?.current_permission_mode==='dontAsk' && Array.isArray(info.models),'models');
  verify(info.account?.apiProvider==='firstParty' && !info.account.apiKeySource && info.account.email===auth.email &&
    info.account.subscriptionType,'account');
  // The client can change "default", "opus" or "sonnet" between releases.
  // Retain only the actual model behind an alias.
  return subscription('claude',[auth.email,auth.orgId,auth.subscriptionType],
    info.models.map(x=>x.resolvedModel || x.value).filter(m=>/^claude-/u.test(m)));
}

async function claudeTurn({run},model,prompt) {
  const lines = events(await run([...claudeFlags,'--model',model],prompt,executionTime));
  const setup = only(lines.filter(l=>l.type==='system' && l.subtype==='init'));
  verify(setup.permissionMode==='dontAsk' && setup.model===model &&
    Array.isArray(setup.tools) && setup.tools.length===0 && !setup.mcp_servers?.length,'changed');
  for (const line of lines) {
    if (line.type==='assistant') {
      verify(line.message?.model===model && Array.isArray(line.message.content)
        && line.message.content.every(p=>['text','thinking','redacted_thinking'].includes(p?.type)));
    } else verify(['system','result','rate_limit_event'].includes(line.type));
  }
  const end = only(lines.filter(l=>l.type==='result'));
  verify(end.subtype==='success' && end.is_error===false && end.num_turns===1 && !end.permission_denials?.length);
  return end.result;
}

// Override the session only. Leave the creator's saved CLI settings alone.
const agySettings = JSON.stringify({agentMode:'',toolPermission:'request-review',
  modelProvider:'',useG1Credits:false,allowNonWorkspaceAccess:false,
  permissions:{deny:['read_file','write_file','read_url','execute_url',
  'command','mcp'].map(action=>action+'(*)')}});

async function googleAccount(run) {
  // login --status checks the client's cached Google sign-in, without opening
  // a browser. Never fall back to the IDE launcher or to the Gemini CLI.
  const status = withoutColour(await run(['login','--status']).catch(e=>{
    if (e.code==='failed') throw new ProviderError('login');
    throw e;
  }));
  verify(!/\b(?:api[ -]?key|vertex|service account|enterprise)\b/iu.test(status),'account');
  verify(/^(?:signed|logged) in(?: as [^\r\n]+|\.?)$/iu.test(status),'login');
  return [status];
}

async function antigravityInfo({run}) {
  const account = await googleAccount(run);
  const raw = withoutColour(await run(['models']));
  const models = [...raw.matchAll(/(?:^|[\s|│(])((?:gemini-)[A-Za-z0-9.-]+)(?=$|[\s|│),])/gmu)].map(m=>m[1]);
  return subscription('antigravity',account,models);
}

async function antigravityTurn({run},model,prompt) {
  const lines = events(await run(['--input-format','stream-json','--output-format','stream-json','--model',model,
    '--disable-slash-commands','--sandbox','--settings',agySettings,'--print-timeout','140s'],
    JSON.stringify({event:'user',message:{content:prompt}})+'\n',executionTime));
  const intro = only(lines.filter(l=>l.event==='init'));
  verify(intro.init?.model===model && intro.init.permission_mode==='request-review','changed');
  verify(lines[0]===intro && lines.at(-1)?.event==='result');
  for(const line of lines) {
    if (line.event==='init'||line.event==='result') continue;
    const step=line.step_update;
    verify(line.event==='step_update' && ['agent_response','user_input','checkpoint'].includes(step?.step_type)
      && !step.tool_info && !step.tool_name && !step.subagent_info);
  }
  const result = only(lines.filter(l=>l.event==='result')).result;
  verify(result?.status==='SUCCESS' && result.num_turns===1 && !result.error);
  return result.response;
}

const readers={codex:codexInfo,claude:claudeInfo,antigravity:antigravityInfo};
const writers={codex:codexTurn,claude:claudeTurn,antigravity:antigravityTurn};

const stampFor = (kind,io,version,identity) => fingerprint([kind,io.host,version,identity]);
async function clientVersion(io) {
  const version = withoutColour(await io.run(['--version'])).match(/\b\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?\b/iu)?.[0];
  verify(version,'models');
  return version;
}

export async function discover(kind,io) {
  const version = await clientVersion(io);
  try {
    const {identity,models} = await readers[kind](io);
    return {version,models,identity,stamp:stampFor(kind,io,version,identity)};
  } catch (error) {
    // A successful --version identifies an installation even when there is
    // no account. Only retain the parsed version for this check.
    if (error instanceof ProviderError && ['login','account','models'].includes(error.code))
      error.installedVersion=version;
    throw error;
  }
}

// No thread, turn, credit operation or history read. An account switch can
// happen outside Studio during the read. Discard the numbers on any change
// visible to the client, without ever storing a raw account response.
export async function readLimits(kind,io,stamp,expectedVersion) {
  const version=await clientVersion(io);
  const check=account=>verify(stampFor(kind,io,version,fingerprint([kind,...account]))===stamp,'changed');
  verify(version===expectedVersion,'changed');
  verify(supportsLimits(kind,version),'limits');
  if (kind==='codex') return codexRead(io,async session=>{
    check(await codexAccount(session));
    const reply=await session.request('account/rateLimits/read',{});
    check(await codexAccount(session));
    const at=Date.now();
    return {kind,at,reached:codexLimitReached(reply),windows:codexWindows(reply,at)};
  });
  check(await googleAccount(io.run));
  const reply=parse(await io.run(['usage','--json']));
  check(await googleAccount(io.run));
  const at=Date.now();
  return {kind,at,windows:geminiWindows(reply,at)};
}

export async function submit(kind,io,model,{messages,format},identity) {
  verify(Array.isArray(messages) && messages.length===2 && messages[0].role==='system' && messages[1].role==='user' &&
    messages.every(l=>typeof l.content==='string' && l.content.trim()) && id.test(model),'scope');
  const text = ['GameBrain requests one text answer. Do not use any tools, inspect files or act outside this message.',
    messages[0].content,format && 'Return only a JSON object matching this schema. No fences.\n'+JSON.stringify(format),
    'Studio request\n'+messages[1].content].filter(Boolean).join('\n\n');
  verify(Buffer.byteLength(text)<=128*1024,'scope');
  const answer = await writers[kind](io,model,text,identity);
  verify(typeof answer==='string' && answer.trim() && answer.length<=8000 && !answer.includes('\0'));
  if (format) verify(parse(answer)?.constructor === Object);
  return {complete:true,message:{role:'assistant',content:answer.trim()}};
}
