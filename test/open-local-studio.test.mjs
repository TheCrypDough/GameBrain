import {test} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {tourOptions} from '../ops/tour-tools.mjs';
import {studioOptions,openLocalStudio} from '../src/open-local-studio.mjs';

test('opening a browser never opts the host into a provider or automatic tour work',()=>{
  assert.deepEqual(studioOptions([]),{open:false});
  assert.deepEqual(studioOptions(['--open']),{open:true});
  assert.deepEqual(studioOptions(['--subscriptions']),{open:false,subscriptionArgs:[]});
  for(const args of [['--open','--subscriptions','--claude-wsl=Ubuntu'],['--subscriptions','--claude-wsl=Ubuntu','--open']]){
    assert.deepEqual(studioOptions(args),{open:true,subscriptionArgs:['--claude-wsl=Ubuntu']});
  }
  assert.equal(tourOptions(['--open','--media']).open,true);
  for(const args of [['--open','--open'],['--open=www.example.org'],['--open','--claude-wsl=Ubuntu'],['--browser=anything']]){
    assert.throws(()=>studioOptions(args));
    assert.throws(()=>tourOptions(args));
  }
  assert.throws(()=>tourOptions(['--open','--subscriptions']));
});

test('only the bound local address goes to the desktop opener, including on Windows and Linux',async()=>{
  const calls=[],messages=[];
  const launch=async (...args)=>{calls.push(args)};
  const env={SystemRoot:'C:\\Windows',PATH:'/bin',HOME:'/home/user',WAYLAND_DISPLAY:'wayland-1',DISPLAY:':0',
    GAMEBRAIN_STUDIO_KEY:'secret',OPENAI_API_KEY:'secret',BROWSER:'untrusted command',SHELL:'untrusted program'};
  const warn=msg=>messages.push(msg);
  for(const platform of ['linux','win32','darwin']){
    assert.ok(await openLocalStudio(32047,{platform,launch,env,warn}));
    const [command,args,options]=calls.at(-1);
    const url='http://127.0.0.1:32047/studio';
    assert.equal(args.at(-1),url);
    assert.equal(options.windowsHide,true);
    assert.equal(options.shell,false);
    assert.equal(options.detached,platform==='linux');
    assert.equal(options.stdio,'ignore');
    assert.doesNotMatch(JSON.stringify(options),/secret|untrusted/);
    if(platform==='win32'){
      assert.equal(command,'C:\\Windows\\System32\\rundll32.exe');
      assert.deepEqual(args,['C:\\Windows\\System32\\url.dll,FileProtocolHandler',url]);
    }else{
      assert.deepEqual(args,[url]);
      assert.equal(command,platform==='darwin'?'/usr/bin/open':'xdg-open');
    }
    if(platform==='linux')assert.equal(options.env.WAYLAND_DISPLAY,env.WAYLAND_DISPLAY);
  }
  assert.equal(messages.length,0);
  for(const port of [-1,0,65536,NaN,'23','12/abc',1.2])
    await assert.rejects(openLocalStudio(port,{launch,env,warn}),/port/);
  assert.equal(calls.length,3);
  assert.equal(await openLocalStudio(9372,{launch:async()=>{throw Error('secret')},env,warn,platform:'linux'}),false);
  assert.match(messages.at(-1),/http:\/\/127.0.0.1:9372\/studio/);
  assert.doesNotMatch(messages.at(-1),/secret/);
});

test('the optional browser callback sees a listening, signed-out Studio and receives no access key',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-open-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(GAMEBRAIN_|STATE_DIRECTORY|OPENBOT_)/iu.test(k)));
  Object.assign(env,{GAMEBRAIN_PORT:'0',GAMEBRAIN_MISSION_DISPATCH:'0',GAMEBRAIN_DATA_DIR:dir,
    GAMEBRAIN_STUDIO_KEY:'local-test-key-1234567890',OPENBOT_AUTOMATION_DIR:join(dir,'offline')});
  const file=new URL('../src/studio-server.mjs',import.meta.url);
  const program=`import {startStudio} from ${JSON.stringify(file.href)};
    import assert from 'node:assert/strict';
    const opening=Promise.withResolvers();
    await startStudio({open:true,tour:true,openPage:(...args)=>opening.resolve(args)});
    const args=await opening.promise;
    assert.equal(args.length,1);assert.ok(Number.isInteger(args[0]));
    const origin='http://127.0.0.1:'+args[0];
    const res=await fetch(origin+'/studio',{redirect:'manual'});
    assert.equal(res.status,303);
    assert.equal(new URL(res.headers.get('location'),origin).pathname,'/studio/sign-in');
    console.log('Sign-in required');
    process.emit('SIGINT');`;
  const {stdout,stderr}=await promisify(execFile)(process.execPath,['--input-type=module','-e',program],
    {cwd:dir,env,timeout:25000,windowsHide:true});
  assert.match(stdout,/Sign-in required/);
  assert.doesNotMatch(stdout+stderr,/test-key|unhandled rejection|not a function/iu);
});

test('Linux hands the actual bound port to xdg-open without inheriting a Studio key', {skip:process.platform!=='linux'},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-opener-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const program=`#!/bin/sh
set -eu
test "$#" -eq 1
read -r pid name state ppid group session rest < /proc/self/stat
test "$pid" = "$group"
test "$pid" = "$session"
test -z "\${GAMEBRAIN_STUDIO_KEY:-}"
test -z "\${BROWSER:-}"
printf '%s' "$1" > "$HOME/reached"
`;
  await writeFile(join(dir,'xdg-open'),program,{mode:0o700});
  const env={PATH:dir,HOME:dir,GAMEBRAIN_STUDIO_KEY:'private',BROWSER:'other'};
  // Keep a handle as startStudio does while the detached opener starts.
  const handle=setTimeout(()=>{},8000);
  try{
    assert.equal(await openLocalStudio(50751,{env}),true);
    assert.equal(await readFile(join(dir,'reached'),'utf8'),'http://127.0.0.1:50751/studio');
  }finally{clearTimeout(handle)}
});
