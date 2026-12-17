import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFile, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import * as T from 'three';
import { StudioError } from '../src/studio-fields.mjs';
import { packedTake } from '../src/cast/packed-take.mjs';
import { cameraKit } from '../src/cast/camera-kit.mjs';
import { endFrame, fps, panelCamera, secondBell } from '../src/cast/gust-motion.mjs';
import { mix, rate, score } from '../src/cast/gust-sound.mjs';
import { readGlbDocument } from '../src/glb-model.mjs';

const plans={
  film:{size:'medium',focus:'center',move:'pull'},
  play:{size:'close',focus:'left',move:'push'}
};
const near=(a,b)=>assert.ok(Math.abs(a-b)<.0001,a+' vs '+b);
const geometry=async bytes=>{
  const model=await readGlbDocument(bytes,bytes.length);
  const start=28+bytes.readUInt32LE(12);
  const track=(name,path)=>{
    const take=model.animations[0];
    const channel=take.channels.find(c=>c.target.path===path && model.nodes[c.target.node].name===name);
    const access=model.accessors[take.samplers[channel.sampler].output];
    const view=model.bufferViews[access.bufferView];
    const at=start+(view.byteOffset||0)+(access.byteOffset||0);
    assert.equal(access.componentType,5126);
    assert.equal(access.count,endFrame);
    const item=path==='rotation'?4:3;
    return frame=>Array.from({length:item},(_,i)=>bytes.readFloatLE(at+4*(frame*item+i)));
  };
  return {model,track};
};

test('editable take preserves both lens paths and the separate sounds with no external assets',async()=>{
  const pending=cameraKit(plans);
  await assert.rejects(cameraKit(plans),/already being prepared/u);
  const files=await pending;
  const {model,track}=await geometry(files['harbor.glb']);
  assert.equal(model.animations[0].channels.filter(c=>c.target.path==='weights').length,7);
  assert.equal(model.buffers.length,1);
  assert.equal(model.buffers[0].uri,undefined);
  assert.equal(model.images?.length??0,0);
  for(const [name,shot] of [['FilmCamera',plans.film],['PlayCamera',plans.play]]) {
    const node=model.nodes.find(n=>n.name===name);
    const {aspectRatio,yfov}=model.cameras[node.camera].perspective;
    near(aspectRatio,16/9);
    near(yfov,22*Math.PI/180);
    const position=track(name,'translation'),rotation=track(name,'rotation');
    for(let frame=0;frame<endFrame;frame++) {
      const pose=panelCamera(shot,frame,secondBell,16/9,.53);
      const [x,y,z]=position(frame);
      near(x,pose.x); near(y,pose.y); near(z,pose.z);
      const axis=new T.Vector3(0,0,-1).applyQuaternion(new T.Quaternion(...rotation(frame)));
      const goal=new T.Vector3(pose.aimX-x,pose.aimY-y,pose.aimZ-z).normalize();
      near(axis.distanceTo(goal),0);
    }
  }
  for(const [name,source] of Object.entries({...score(),film:mix()})) {
    const wav=files[name+'.wav'];
    assert.equal(wav.readUInt32LE(24),rate);
    assert.equal(wav.length,44+source.length*2);
    for(let i=0;i<source.length;i+=197) near(wav.readInt16LE(44+i*2)/32767,source[i]);
  }
  assert.match(files['harbor.glb.import'].toString(),/animation\/fps=24\n/u);
  for(const name of ['main.tscn','main.gd']) for(const [,file] of files[name].toString().matchAll(/"res:\/\/([^"]+)"/gu)) {
    assert.ok(Object.hasOwn(files,file),'Missing '+file);
  }
});

test('Blender handoff stages a fixed allowlist and drops incomplete, private and signed-out output', async () => {
  const files = await cameraKit(plans);
  files['personal.blend'] = Buffer.from('private reference');
  const stems = ['bells.wav', 'sea.wav', 'wind.wav'];
  const parts = [Buffer.from('BLENDER'), ...stems.map(key => files[key])];
  const staged = [];
  const writer = build => async (directory, path, args) => {
    staged.push(directory);
    assert.deepEqual((await readdir(directory)).sort(), ['bells.wav', 'harbor.glb', 'sea.wav', 'wind.wav']);
    assert.deepEqual(args, [join(directory, 'shot.blend'), 'off']);
    await writeFile(path, Buffer.concat(build(directory)), { flag: 'wx' });
    return 'test writer';
  };
  const ok = () => {};
  const allowed = writer(() => parts);
  const pending = packedTake(allowed, files, 'off', ok);
  await assert.rejects(packedTake(allowed, files, 'off', ok), { status: 429 });
  assert.equal((await pending).version, 'test writer');
  await assert.rejects(packedTake(allowed, files, 'B', ok), { status: 409 });
  await assert.rejects(packedTake(writer(() => parts.slice(0, -1)), files, 'off', ok), { status: 409 });
  for (const encoding of ['utf8', 'utf16le']) {
    const leaks = writer(dir => [...parts, Buffer.from(dir.replaceAll('\\', '/'), encoding)]);
    await assert.rejects(packedTake(leaks, files, 'off', ok), { status: 409 });
  }
  let calls = 0;
  await assert.rejects(packedTake(allowed, files, 'off', () => {
    if (++calls > 1) throw new StudioError('Session ended', 401);
  }), { status: 401 });
  assert.equal(staged.length, 5);
  for (const dir of staged) await assert.rejects(readdir(dir), { code: 'ENOENT' });
});

const runFile=promisify(execFile);
const blender=process.env.GAMEBRAIN_TEST_BLENDER;
const godot=process.env.GAMEBRAIN_TEST_GODOT;
const fixture=name=>fileURLToPath(new URL('./fixtures/second-bell.'+name,import.meta.url));

async function checkScene(t,run,scored=true) {
  const root=await mkdtemp(join(tmpdir(),'gamebrain-camera-kit-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const music={side:'B',params:{
    key:'D',mode:'minor',instrument:'bow',rhythm:'hesitant',dynamics:'swell',opening:'five',
    answer:'six',pivot:'seven',return:'one',landing:'two',variation:'ending'
  }};
  const files=await cameraKit(plans,scored?music:undefined);
  for(const [name,bytes] of Object.entries(files)) await writeFile(join(root,name),bytes);
  const result=await run(root,{cwd:root,timeout:90000,windowsHide:true,maxBuffer:1024*1024});
  const log=result.stdout+'\n'+result.stderr;
  assert.doesNotMatch(log,/ERROR:|SCRIPT ERROR|Traceback|instances were leaked/u);
  const info=/GAMEBRAIN_CAMERAS (\[.*\])/u.exec(log);
  assert.ok(info,log.slice(-900));
  const values=JSON.parse(info[1]);
  assert.equal(values.length,4);
  [8.6*.91,8.6*1.09,6.8*1.09,6.8*.91].forEach((z,i)=>near(values[i],z));
}

test('Blender opens both camera tracks, the animated hood, the score and film mix', {skip:!blender},async t=>{
  await checkScene(t,(root,options)=>runFile(blender,['--background','--factory-startup','--disable-autoexec',
    '--threads','2','--python-exit-code','1','--python',fixture('py'),'--',join(root,'harbor.glb')],options));
});

for (const scored of [false,true]) {
  const title=scored?'Godot scores late and immediate turns on input':'Godot waits and replays with just the bell and wind';
  test(title,{skip:!godot},async t=>checkScene(t,async(root,options)=>{
    const args=['--headless','--path',root,'--log-file',join(root,'import.log')];
    const first=await runFile(godot,[...args,'--import'],options);
    assert.doesNotMatch(first.stderr+first.stdout,/ERROR:|SCRIPT ERROR/u);
    await copyFile(fixture('gd'),join(root,'test.gd'));
    return runFile(godot,[...args,'--quit-after','240','--script','res://test.gd'],options);
  },scored));
}
