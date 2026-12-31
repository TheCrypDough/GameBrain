import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {checkSettings,checkBloodshot,interruptible} from '../ops/check-bloodshot.mjs';
import {previewSettings} from './fixtures/bloodshot.mjs';
import {previewHost} from '../src/bloodshot/host.mjs';

const windows=process.platform==='win32';
const env={GAMEBRAIN_BLOODSHOT:'/trusted/bloodshot',GAMEBRAIN_FFMPEG:'configured',GAMEBRAIN_FFPROBE:'custom',
  ...(windows?{GAMEBRAIN_BLOODSHOT_WSL:'Ubuntu',GAMEBRAIN_BLOODSHOT_WSL_USER:'editor'}:{})};
const flags=['--bloodshot=/local/test',...(windows?['--bloodshot-wsl=Ubuntu','--bloodshot-user=editor']:[])];

test('Bloodshot check selects either Studio or explicit tour settings and rejects mixed options',()=>{
  const studio=checkSettings([],env);
  assert.equal(studio.ffmpeg,'configured');
  assert.equal(studio.ffprobe,'custom');
  assert.equal(studio.host.executable,'/trusted/bloodshot');
  assert.deepEqual(checkSettings(flags,env),{host:{executable:'/local/test',...(windows?{wsl:{distro:'Ubuntu',user:'editor'}}:{})}});
  assert.throws(()=>checkSettings([],{}),/trusted Bloodshot/);
  for(const wrong of [['--media'],['--open'],['--blender'],['--bloodshot=/second'],['--bloodshot-user=root'],['--bloodshot-wsl=vendor']])
    assert.throws(()=>checkSettings([...flags,...wrong],env),/trusted Bloodshot/);
  for(const wrong of [['--bloodshot=./local'],['--bloodshot-user=editor'],['--bloodshot=\r']])
    assert.throws(()=>checkSettings(wrong,env),/trusted Bloodshot/);
});

async function temp(t){
  const root=await mkdtemp(join(tmpdir(),'gb-check-shot-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  return root;
}

test('a missing tool leaves no check media or private path in the diagnostic',async t=>{
  const root=await temp(t);
  await assert.rejects(checkBloodshot({host:{executable:join(root,'missing')}},()=>{},root),
    error=>error.message.includes('0.1.1')&&!error.message.includes(root));
  assert.deepEqual(await readdir(root),[]);
});

test('interrupting the command stops work and cleans the test folder and process handlers',async t=>{
  const root=await temp(t),prior=process.listenerCount('SIGINT');
  await assert.rejects(interruptible(signal=>{
    // Simulate only our new listener in this test process.
    process.listeners('SIGINT').at(-1)();
    return checkBloodshot({host:{executable:process.execPath}},()=>{},root,signal);
  }),/Stopped the Bloodshot check/);
  assert.deepEqual(await readdir(root),[]);
  assert.equal(process.listenerCount('SIGINT'),prior);
});

const {executable,distro,user}=previewSettings;
const host=previewHost(executable,distro,user);
test('the host renders an edit, finds the sound and removes all check media',
  {skip:!executable||!process.env.GAMEBRAIN_TEST_FFMPEG},async t=>{
    assert.ok(host);
    const root=await temp(t),notes=[];
    await checkBloodshot({host},message=>notes.push(message),root);
    assert.match(notes.join(' '),/12 frames at 24 fps with AAC/);
    assert.match(notes.join(' '),/bright shot plays first/);
    assert.match(notes.at(-1),/sound cue/);
    assert.ok(!notes.join(' ').includes(root));
    assert.deepEqual(await readdir(root),[]);
    await assert.rejects(checkBloodshot({host,ffprobe:join(root,'absent-probe')},()=>{},root),/local ffprobe/);
    assert.deepEqual(await readdir(root),[]);
  });
