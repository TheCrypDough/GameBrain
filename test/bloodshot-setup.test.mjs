import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdir,mkdtemp,readFile,readdir,rm,symlink,truncate,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {setupOptions,signedRelease,runtimeHint} from '../ops/setup-bloodshot.mjs';
import {bloodshotRelease,performanceTools} from '../src/bloodshot/release.mjs';

const linux=process.platform==='linux'&&process.arch==='x64'&&process.getuid()!==0;
const script=fileURLToPath(new URL('../ops/setup-bloodshot.mjs',import.meta.url));
const run=promisify(execFile);

test('private setup accepts only a pinned release and explicit build and offline options',()=>{
  const sha='81e318b5fcd81b150e132d4a982801979933cabb27cb2b17d537fe5045decb1f';
  assert.equal(signedRelease(sha),true);
  assert.equal(signedRelease('0'+sha.slice(1)),false);
  const latest='37a3842021b63577173ffcdda221608a6ac5f36ffa27f74e648754028fe73e2c';
  assert.equal(signedRelease(latest,'0.1.2'),true);
  assert.equal(signedRelease(latest,'0.1.1'),false);
  assert.equal(signedRelease(sha,'0.1.2'),false);
  assert.equal(signedRelease(latest,'0.1.3'),false);
  assert.deepEqual(setupOptions([]),{build:false,offline:undefined,release:'0.1.2'});
  const local='--offline='+tmpdir();
  assert.deepEqual(setupOptions([local,'--build-ffmpeg']),{build:true,offline:tmpdir(),release:'0.1.2'});
  assert.equal(setupOptions(['--version=0.1.1']).release,'0.1.1');
  for(const flags of [['--offline=relative'],['--install'],[local,local],['--build-ffmpeg','--build-ffmpeg'],
    ['--version=0.1.1','--version=0.1.2'],['--version=0.1.3'],['--version=../cli'],['--url=https://example.org']])
    assert.throws(()=>setupOptions(flags),/setup:bloodshot/);
});

test('only the two measured CLI releases can label a performance',()=>{
  for(const version of ['0.1.1','0.1.2']){
    assert.equal(bloodshotRelease('bloodshot '+version),version);
    assert.ok(performanceTools.includes('Bloodshot '+version+' · Performance'));
  }
  for(const reply of ['bloodshot 0.1.2-dev','bloodshot 0.1.20','bloodshot 0.1.3','bloodshot 0.1.2\nother','0.1.1',null])
    assert.equal(bloodshotRelease(reply),undefined);
});

test('Linux setup distinguishes private FFmpeg libraries from host GLU dependencies',()=>{
  const ff='  libavcodec.so.62 => not found\n  libavformat.so.62 => not found\n';
  assert.match(runtimeHint(ff,false),/--build-ffmpeg/u);
  assert.equal(runtimeHint(ff,true),'');
  assert.match(runtimeHint(ff+'  libGLU.so.1 => not found\n',true),/GLU runtime/u);
  assert.equal(runtimeHint('libavcodec.so.62 => /lib/libavcodec.so.62 (0x01)',false),'');
});

async function fixture(t){
  const root=await mkdtemp(join(tmpdir(),'gb-setup-shot-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const data=join(root,'data'),parent=join(data,'gamebrain','tools','bloodshot');
  const launch=(...args)=>run(process.execPath,[script,'--offline='+root,...args],
    {timeout:15000,env:{PATH:process.env.PATH,XDG_DATA_HOME:data,HOME:root}});
  return {root,parent,data,launch};
}

for(const [version,bytes] of [['0.1.1',10185789],['0.1.2',72162343]])
test('offline setup refuses truncated, altered and linked archives for '+version,{skip:!linux},async t=>{
  const {root,parent,launch:run}=await fixture(t);
  const launch=(...args)=>run('--version='+version,...args);
  const file=join(root,'bloodshot-'+version+'-linux-x64.tar.gz');
  await symlink(join(root,'absent'),file);
  await assert.rejects(launch(),/size and SHA-256/);
  await rm(file);
  await writeFile(file,'wrong');
  await assert.rejects(launch(),/size and SHA-256/);
  await truncate(file,bytes);
  await assert.rejects(launch('--build-ffmpeg'),/size and SHA-256/);
  assert.deepEqual(await readdir(parent),[]);
});

test('an existing install and linked tools directories remain untouched',{skip:!linux},async t=>{
  const {data,root,parent,launch}=await fixture(t);
  const kept=join(root,'owner');
  await mkdir(kept);
  await mkdir(data,{mode:0o700});
  await symlink(kept,join(data,'gamebrain'));
  await assert.rejects(launch(),/owner-controlled/);
  assert.deepEqual(await readdir(kept),[]);
  await rm(join(data,'gamebrain'));
  const existing=join(parent,'0.1.1-linux-x64');
  await mkdir(existing,{recursive:true,mode:0o700});
  const tool=join(existing,'bloodshot');
  await writeFile(tool,'keep');
  await assert.rejects(launch('--version=0.1.1'),/Kept the existing/);
  await assert.rejects(launch(),/size and SHA-256/);
  await mkdir(join(parent,'0.1.2-linux-x64'));
  await assert.rejects(launch(),/Kept the existing/);
  assert.equal(await readFile(tool,'utf8'),'keep');
});
