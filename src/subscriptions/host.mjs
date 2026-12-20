import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { delimiter, isAbsolute, join, posix } from 'node:path';
import { openCodexStdio } from '../openbot-source/codex-stdio.mjs';

export const fingerprint = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const providers = Object.freeze({
  codex:   { name: 'ChatGPT · Codex', binary: 'codex', login: 'codex login', url: 'https://developers.openai.com/codex/auth/' },
  claude:  { name: 'Claude Code', binary: 'claude', login: 'claude auth login --claudeai', url: 'https://code.claude.com/docs/en/authentication' },
  antigravity: { name: 'Google · Antigravity', binary: 'agy', login: 'agy login', url: 'https://antigravity.google/docs/cli/' }
});
export const isSubscription = provider => typeof provider === 'string' && Object.hasOwn(providers, provider);

// Child diagnostics can include a login URL, a user name or the prompt itself.
// Only these fixed messages may cross the client boundary.
export const messages = Object.freeze({
  missing: 'Install the official client on this host or check its executable path.',
  login: 'Sign in through the official client on the Studio host. Then refresh models.',
  account: 'Choose the subscription account in the client. API keys and other billing routes are unavailable here.',
  models: 'The client did not list any supported models. Check your plan and client version.',
  limits: 'Check plan limits in the signed-in client on the Studio host.',
  changed: 'The account, client or model changed. Refresh models and review the selection before starting a new mission.',
  scope: 'This connection supports approved specialist text plans only. Choose a local model for other work.',
  timeout: 'The client timed out. Check usage in the client before trying a new mission.',
  failed: 'The client could not finish. Check sign-in, permissions, model access and usage in the official client.',
  incomplete: 'No complete text reply was returned by the chosen model. Check the client before trying a new mission.',
  busy: 'This client already has a turn in progress. Wait for it to finish before refreshing.',
  repeat: 'A follow-up generation would use more subscription allowance. Start a new question to try again.'
});
export class ProviderError extends Error {
  constructor(code) { super(messages[code] ?? messages.failed); this.code = code; }
}
export function verify(condition, code = 'incomplete') {
  if (!condition) throw new ProviderError(code);
}

const common = ['HOME','PATH','TMPDIR','LANG','LC_ALL','USER','LOGNAME','XDG_CONFIG_HOME','XDG_DATA_HOME',
  'XDG_RUNTIME_DIR','DBUS_SESSION_BUS_ADDRESS','XDG_STATE_HOME','XDG_CACHE_HOME','SystemRoot','WINDIR',
  'USERPROFILE','USERNAME','APPDATA','LOCALAPPDATA','TEMP','TMP','HOMEDRIVE','HOMEPATH','ProgramFiles'];
// Pass profile locations, never the parent process's credentials, alternate
// endpoints, hook configuration, agent tokens or Studio connection settings.
export function clientEnvironment(kind, env = process.env) {
  const profile = kind === 'codex' ? ['CODEX_HOME'] : kind === 'claude' ? ['CLAUDE_CONFIG_DIR'] : [];
  const child=Object.fromEntries([...common, ...profile].filter(k => env[k]).map(k => [k,env[k]]));
  if (child.PATH) child.PATH=hostPath(child).join(delimiter);
  return child;
}

const distroName = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,80}$/u;
const wslLauncher = () => join(process.env.SystemRoot,'System32','wsl.exe');

// Only the two explicit subscription commands opt in to all three clients.
// A configured allowlist (including an empty one) always takes priority.
export function launchClients(args, env=process.env) {
  const host={...env};
  const selected=host.GAMEBRAIN_SUBSCRIPTIONS??Object.keys(providers).join(',');
  if (!selected) throw new Error('Choose at least one client in GAMEBRAIN_SUBSCRIPTIONS or use npm start without subscription checks.');
  if (args.length) {
    const distro=args[0].split('=')[1];
    if (args.length!==1 || args[0]!=='--claude-wsl='+distro || !distro || !distroName.test(distro) ||
      process.platform!=='win32' || !selected.split(',').some(id=>id.trim()==='claude'))
      throw new Error('Use --claude-wsl=Ubuntu only with Claude Code on Windows.');
    host.GAMEBRAIN_CLAUDE_WSL=distro;
    if (!host.GAMEBRAIN_SUBSCRIPTION_CLAUDE) {
      let home;
      try {
        home=execFileSync(wslLauncher(),['--distribution',distro,'--cd','/tmp','--exec','/usr/bin/printenv','HOME'],
          {encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:12_000,maxBuffer:4096,windowsHide:true}).trim();
      } catch { throw new Error('Check the WSL distribution name or configure a native Claude Code client.'); }
      if (!/^\/home\/[a-zA-Z_][a-zA-Z0-9_.-]*$/u.test(home)) throw new Error('Check the WSL user home directory.');
      host.GAMEBRAIN_SUBSCRIPTION_CLAUDE=home+'/.local/bin/claude';
    }
  }
  return hostClients(host,selected);
}

function hostPath(env) {
  // npm prepends its own node_modules/.bin directories. A package installed
  // in the project must never shadow a signed-in client.
  return (env.PATH??env.Path??'').split(delimiter).filter(dir=>isAbsolute(dir)
    && !/(?:^|[\\/])node_modules(?:[\\/]|$)/iu.test(dir));
}

function clientPath(kind,env) {
  const binary=providers[kind].binary+(process.platform==='win32'?'.exe':'');
  const paths=hostPath(env);
  if (kind==='codex' && process.platform==='win32' && env.ProgramFiles) {
    const apps=join(env.ProgramFiles,'WindowsApps')+'\\';
    const desktop=paths.find(dir=>dir.startsWith(apps) &&
      /^OpenAI\.Codex_[\d.]+_(?:x64|arm64)__2p2nqsd0c76g0\\app\\resources\\?$/iu.test(dir.slice(apps.length)) &&
      existsSync(join(dir,binary)));
    if (desktop) return join(desktop,binary);
  }
  const home=env.USERPROFILE??env.HOME;
  if (home && isAbsolute(home)) paths.push(join(home,'.local','bin'));
  if (kind==='antigravity' && env.LOCALAPPDATA && isAbsolute(env.LOCALAPPDATA)) paths.push(join(env.LOCALAPPDATA,'agy','bin'));
  // Keep missing clients visible without falling back to a shell or PATH.
  return paths.map(dir=>join(dir,binary)).find(path=>existsSync(path))??null;
}

export function hostClients(env = process.env, enabled = env.GAMEBRAIN_SUBSCRIPTIONS) {
  if (enabled === undefined || enabled === '') return [];
  const ids = enabled.split(',').map(id => id.trim());
  if (ids.some(id => !isSubscription(id)) || new Set(ids).size !== ids.length)
    throw new Error('List each client once in GAMEBRAIN_SUBSCRIPTIONS. Choose codex, claude or antigravity.');
  return ids.map(kind => {
    const key = 'GAMEBRAIN_SUBSCRIPTION_' + kind.toUpperCase();
    const file = env[key];
    const distro = kind === 'claude' && env.GAMEBRAIN_CLAUDE_WSL;
    if (distro) {
      if (process.platform !== 'win32' || !distroName.test(distro) ||
        !/^\/home\/[a-zA-Z_][a-zA-Z0-9_.-]*\/(?:\.?[a-zA-Z0-9_][a-zA-Z0-9_.-]*\/)+claude$/u.test(file ?? ''))
        throw new Error('For Windows to WSL, set GAMEBRAIN_CLAUDE_WSL and an absolute /home/<user>/.../claude path in '+key+'.');
      const user = file.split('/')[2];
      return {kind, file:wslLauncher(), wsl:{distro,user,file}};
    }
    if (file !== undefined && (!isAbsolute(file) || /[\x00-\x1f]/u.test(file) ||
        process.platform==='win32' && (!/^[a-z]:[\\/]/iu.test(file) || !/\.exe$/iu.test(file))))
      throw new Error('Set '+key+' to an absolute native client executable on this host.');
    return {kind, get file(){return file ?? clientPath(kind,env)}};
  });
}

function execute(file, args, opts, input) {
  return new Promise((resolve,reject) => {
    const child = execFile(file,args,{...opts,windowsHide:true,encoding:'utf8',maxBuffer:1024*1024,
      killSignal:'SIGKILL',shell:false}, (err,stdout) => {
      if (!err) return resolve(stdout);
      if (err.code==='ENOENT'||err.code==='EACCES'||err.code===126||err.code===127) return reject(new ProviderError('missing'));
      reject(new ProviderError(err.killed || err.code===124 ? 'timeout' : 'failed'));
    });
    child.stdin.on('error',()=>{}); // the exit and the reply both have to validate
    child.stdin.end(input);
  });
}

// Every invocation starts outside the project. No prompt in process arguments,
// no shell expansion and no user-supplied paths from browser requests.
export async function withHost(client, use) {
  const {kind,file,wsl} = client;
  verify(file,'missing');
  const root = await realpath(tmpdir());
  const cwd = await mkdtemp(join(root,'gb-client-'));
  try {
    const env = clientEnvironment(kind);
    const run = (args, input = '', timeout = 18_000) => {
      const argv = wsl ? ['--distribution',wsl.distro,'--user',wsl.user,'--cd',cwd,'--exec','/usr/bin/env','-i',
        'HOME='+posix.join('/home',wsl.user),'USER='+wsl.user,'PATH=/usr/local/bin:/usr/bin:/bin','LANG=C.UTF-8',
        '/usr/bin/timeout','-k','2s',Math.ceil(timeout/1000)+'s',wsl.file,...args] : args;
      return execute(file,argv,{cwd,env,timeout:timeout + (wsl ? 3000 : 0)},input);
    };
    const open = (args,callbacks) => openCodexStdio(file,args,{cwd,env,timeoutMs:18_000,...callbacks});
    return await use({run,open,cwd,host:fingerprint([kind,file,wsl,env.HOME??env.USERPROFILE??homedir(),env.CODEX_HOME,env.CLAUDE_CONFIG_DIR])});
  } catch(error) {
    throw error instanceof ProviderError ? error : new ProviderError('failed');
  } finally {
    await rm(cwd,{recursive:true,force:true,maxRetries:3});
  }
}
