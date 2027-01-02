import {test} from 'node:test';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {stageLayout,prop} from '../src/figure/stage-dressing.mjs';
import {randomUUID} from 'node:crypto';
import {readFile,writeFile,mkdir,readdir,rename} from 'node:fs/promises';
import {join,dirname,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buffer} from 'node:stream/consumers';
import yauzl from 'yauzl';
import {stageHost,chrome} from './fixtures/stage-host.mjs';
import {createPerformanceExporter} from '../src/figure/stage-blender.mjs';
import {coverage,shot,plateFor,pieceFor,avatarFor} from '../src/figure/stage.mjs';
import {voiceFor} from '../src/figure/stage-voice.mjs';
import {newBeat} from '../src/figure/stage-acting.mjs';
import {waveBlob} from '../src/voice-wave.js';
import {encodePng} from '../src/png.mjs';
import {renderGlb} from '../src/cast/glb-worker.mjs';
import {defaultFigure} from '../src/figure/recipe.mjs';

const executable=process.env.GAMEBRAIN_TEST_BLENDER;
const execute=promisify(execFile);
const fresh=['--background','--factory-startup','--disable-autoexec','--python-exit-code','1'];
const options={windowsHide:true,timeout:75000,maxBuffer:1024*1024};

async function unpack(bytes,home,check){
  const zip=await yauzl.fromBufferPromise(bytes,{strictFileNames:true});
  const seen=new Set();
  try{
    for await(const entry of zip.eachEntry()){
      const name=entry.fileName;
      assert.match(name,/^(?:README\.md|performance\.json|(?:private-scene|performance|build_landscape|return_cameras)\.py|media\/item\d+\.(?:glb|png|wav))$/u);
      assert.ok(!seen.has(name));
      seen.add(name);
      const content=await buffer(await promisify(zip.openReadStream.bind(zip))(entry));
      check(content);
      const path=join(home,name);
      await mkdir(dirname(path),{recursive:true});
      await writeFile(path,content);
    }
  }finally{zip.close();}
  const film=JSON.parse(await readFile(join(home,'performance.json')));
  assert.equal(film.format,'gamebrain.performance.v1');
  assert.equal(film.scenes.length,1);
  const [data]=film.scenes;
  assert.ok(!film.targets&&!data.settings);
  assert.equal(data.frames,27);
  assert.equal(data.cast[1].motion,'Take2');
  assert.equal(data.cast[0].motion,'Dialogue');
  assert.equal(data.plan.acting.a[0].move,'appeal');
  assert.deepEqual(data.plan.a.glance,{at:13,span:12,point:[1520,486,-1460]});
  assert.ok(!data.plan.sound);
  assert.equal(data.camera.length,27);
  assert.equal(data.mouths.a.length,27);
  assert.ok(seen.has(data.files.plate)&&seen.has(data.files.audio));
  assert.equal((await readFile(join(home,data.files.audio))).length,44+27*4000);
}

test('ordinary Film stage exports a self-contained Blender shoot without requiring a game',
  {skip:!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:210000},async t=>{
  let scratch;
  const {s,p,base,tmp,cookie,other,libraryFiles,launch}=await stageHost(t,root=>{
    scratch=join(root,'build');
    return {performanceExporter:createPerformanceExporter({executable,scratchRoot:scratch})};
  });
  async function pin(filename,bytes){
    const [row]=await libraryFiles.retainGeneratedSet([{filename,bytes}],([file])=>[
      s.library.save(null,{title:'Private asset',label:'Studio only',rights:'Synthetic fixture'},file)]);
    s.library.pin(p,row.assetId,row.versionId);
    return row.versionId;
  }
  const pcm=Int16Array.from({length:96000},(_,j)=>j>=36000?(j*113%16384)-8192:0);
  const voice=await pin('scratch-voice.wav',Buffer.from(await waveBlob(pcm,48000).arrayBuffer()));
  const photo=await pin('scratch-photo.png',encodePng(32,16,Buffer.alloc((32*3+1)*16)));
  const model=await pin('scratch-model.glb',await renderGlb({figure:defaultFigure,game:true}));
  const plan={...coverage(true),title:'Secret performance',set:'photo',plate:plateFor(photo),
    shots:[shot('stage',9),shot('a',9),shot('b',9)],piece:pieceFor(model),sound:{a:voiceFor(voice)}};
  plan.plate.front=[[[1300,9800],[1600,4800],[4400,4800],[4400,6200],[9000,6200],[9600,9500]]];
  plan.sound.a.beat={...newBeat(),speaker:'appeal',speakerFace:'smile'};
  plan.a.glance={at:13,span:12,point:[1520,486,-1460]};
  plan.b.avatar={...avatarFor(model),motion:2};
  const take=s.actors.save(p,{id:randomUUID(),previous:null,workflow:null,design:null,
    data:{...defaultFigure,name:'Private character',motion:'still',poses:{still:{frames:96,keys:[
      [0,'smooth',...Array(15).fill(0)],
      [8,'smooth',...Array(11).fill(0),20,90,-40,50],
      [20,'smooth',...Array(15).fill(0)]
    ]}}}}).id;
  const {id}=s.filmStage.firstScene(p,take,{id:randomUUID(),partner:'stand-in',plan});
  const entry=base+'/actors/'+take+'/stage/'+id;
  const url=entry+'?export=blender';
  const origin=new URL(base).origin;
  const post=(target,fields,auth=cookie)=>fetch(target,{method:'POST',headers:{origin,cookie:auth,accept:'application/json'},
    redirect:'manual',body:new URLSearchParams(fields)});
  const field={format:'kit',include:'yes'};
  assert.notEqual((await post(url,field,'')).status,200);
  assert.equal((await post(url.replace(p,other),field)).status,404);
  assert.equal((await post(url,{format:'kit'})).status,400);
  assert.equal((await post(url,{...field,path:'C:/'})).status,400);
  assert.equal((await post(url,{...field,format:'code'})).status,400);
  assert.equal((await post(url.replace('blender','unknown'),field)).status,405);
  const hidden=[p,id,take,voice,photo,model,'Secret performance','Private asset','scratch-voice','scratch-model','scratch-photo',
    tmp,basename(tmp),'gb-inside-',process.cwd()];
  const check=bytes=>{for(const secret of hidden)assert.ok(!bytes.includes(secret),secret);};
  const kit=join(tmp,'Kit');
  const response=await post(url,field);
  assert.equal(response.status,200,response.ok?'':await response.text());
  assert.equal(response.headers.get('content-type'),'application/zip');
  await unpack(Buffer.from(await response.arrayBuffer()),kit,check);
  await t.test('a phone can choose the kit, with consent next to the download',{skip:!chrome},async()=>{
    const page=await (await launch()).newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
    const [name,value]=cookie.split('=');
    await page.context().addCookies([{name,value,url:origin}]);
    page.setDefaultTimeout(14000);
    await page.goto(entry);
    const panel=page.locator('[data-fs-blender]');
    await panel.locator('summary').tap();
    assert.match(await panel.innerText(),/mixed dialogue in the full performance/);
    const agree=panel.locator('[name=include]');
    assert.ok(!await agree.isChecked());
    await agree.check();
    assert.equal(await panel.locator('[value=blend]').count(),executable?1:0);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const pending=page.waitForEvent('download');
    await panel.locator('[value=kit]').tap();
    const item=await pending;
    assert.equal(item.suggestedFilename(),'GameBrain-Blender-performance.zip');
    assert.equal(await item.failure(),null);
    await item.delete();
    await page.close();
  });
  async function relocate(bytes,name){
    check(bytes);
    assert.equal(bytes.toString('ascii',0,7),'BLENDER');
    const home=join(tmp,name);
    await mkdir(home);
    await writeFile(join(home,'Film.blend'),bytes);
    const proof=fileURLToPath(new URL('fixtures/check_performance.py',import.meta.url));
    const {stdout}=await execute(executable,[...fresh,'--python',proof,'--',home],options);
    assert.match(stdout,/Reopened complete performance/u);
  }
  await t.test('the Studio connection delivers an editable, packed native scene',{skip:!executable},async()=>{
    const native=await post(url,{...field,format:'blend'});
    assert.equal(native.status,200,native.ok?'':await native.text());
    assert.match(native.headers.get('content-disposition'),/Performance\.blend/u);
    assert.match(native.headers.get('x-gamebrain-blender'),/^\d+\.\d+/u);
    assert.deepEqual(await readdir(scratch),[]);
    await relocate(Buffer.from(await native.arrayBuffer()),'Native');
  });
  await t.test('portable source builds offline, preserves an existing edit and travels without its media folder',
    {skip:!executable},async()=>{
    const run=()=>execute(executable,[...fresh,'--python','private-scene.py','--python','performance.py'],{...options,cwd:kit});
    await run();
    const file=join(kit,'Performance.blend'),bytes=await readFile(file);
    await assert.rejects(run());
    assert.ok(bytes.equals(await readFile(file)));
    await rename(kit,join(tmp,'Aside'));
    await relocate(bytes,'Portable');
  });
  await t.test('review a real camera return on the phone, keep the middle move, and open that new version in Blender',
    {skip:!chrome||!executable},async()=>{
    const bytes=await readFile(join(tmp,'Native','Cameras.json'));
    check(bytes);
    const item=JSON.parse(bytes);
    assert.equal(item.format,'gamebrain.cameras.v1');
    assert.deepEqual(item.shots.map(s=>s.length),[9,9,9]);
    const page=await (await launch()).newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(15000);
    const [name,value]=cookie.split('=');
    await page.context().addCookies([{name,value,url:origin}]);
    const errors=[],requests=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.method()==='POST')requests.push(r.url());});
    const node=k=>page.locator('[data-fs-'+k+']');
    const tap=k=>node(k).tap();
    await page.goto(entry);
    await node('blender').locator('summary').tap();
    await page.waitForSelector('[data-fs-load-cameras]:enabled');
    const load=buffer=>node('load-cameras').setInputFiles({buffer,name:'move.json',mimeType:'application/json'});
    await load(Buffer.from(JSON.stringify({...item,source:'0'.repeat(64)})));
    await node('error').filter({hasText:/another saved scene/}).waitFor();
    assert.ok(await node('camera-audition').isHidden());
    await load(bytes);
    await node('camera-audition').waitFor();
    await tap('test-all');
    await tap('jump="1"');
    await tap('test-shot');
    assert.equal(await node('accept-cameras').innerText(),'Use 1 camera');
    await tap('next');
    const clock=await node('clock').innerText();
    await tap('alternate');
    assert.match(await node('visible-camera').innerText(),/Saved/);
    assert.equal(await node('clock').innerText(),clock);
    await tap('alternate');
    assert.match(await node('visible-camera').innerText(),/Blender/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.equal(requests.length,0);
    await tap('accept-cameras');
    await node('blender-track').waitFor();
    assert.ok(await node('shot="lens"').isHidden());
    await tap('plus');
    assert.match(await node('clock').innerText(),/28/);
    await tap('undo');
    await tap('next');await tap('next');
    await tap('split');
    assert.equal(await node('jump').count(),4);
    await tap('undo');
    await tap('restore-camera');
    assert.ok(await node('shot="lens"').isVisible());
    await tap('undo');
    await tap('save');
    await page.waitForURL(url=>!url.href.startsWith(entry));
    const newer=page.url();
    const saved=s.filmStage.open(p,take,newer.split('/').at(-1));
    assert.deepEqual(saved.plan.shots[1].track,item.shots[1]);
    assert.deepEqual({...saved.plan,shots:saved.plan.shots.map(({track,...r})=>r)},s.filmStage.open(p,take,id).plan);
    assert.ok(!saved.plan.shots[0].track&&!saved.plan.shots[2].track);
    assert.deepEqual(errors,[]);
    const second=await post(newer+'?export=blender',{...field,format:'blend'});
    assert.equal(second.status,200,second.ok?'':await second.text());
    await relocate(Buffer.from(await second.arrayBuffer()),'Return');
    const compare=JSON.parse(await readFile(join(tmp,'Return','Before.json')));
    assert.notEqual(compare.source,item.source);
    for(const [index,row] of item.shots[1].entries()){
      const other=compare.shots[1][index];
      const dot=row.slice(3,7).reduce((d,n,k)=>d+n*other[3+k],0);
      assert.ok(Math.abs(1-Math.abs(dot))<.0001);
      for(const k of [0,1,2,7,8,9])assert.ok(Math.abs(row[k]-other[k])<.0001);
    }
    await page.close();
  });
  await t.test('a moonlit court reopens with two editable hanging lanterns and a keyed dolly zoom',{skip:!executable},async()=>{
    const night=s.filmStage.save(p,take,{id:randomUUID(),partner:null,
      plan:{...coverage(false,'frost'),set:'nightcourt',dressing:[...stageLayout('grove'),prop('chair',152,-146,'red'),
        ...['clock','crate','console','books','barrier','window'].map((kind,i)=>({...prop(kind,120*i,-250),response:'film',cue:{at:3,span:12}}))],
        shots:[{...shot('stage',13),lens:35,endLens:90},
          {...shot('detail',6),size:'full',lens:32,target:[1520,486,-1460,524,972,528]}]}});
    const response=await post(entry.replace(id,night)+'?export=blender',{...field,format:'blend'});
    assert.equal(response.status,200,response.ok?'':await response.text());
    const file=join(tmp,'Moonlit.blend');
    await writeFile(file,Buffer.from(await response.arrayBuffer()));
    const proof=`import bpy, sys
bpy.ops.wm.open_mainfile(filepath=sys.argv[-1], load_ui=False, use_scripts=False)
lights = [obj for obj in bpy.context.scene.objects if obj.type == "LIGHT" and obj.data.type == "POINT"]
assert len(lights) == 2 and all(light.data.energy > 0 for light in lights)
assert sorted(round(obj.location.x, 2) for obj in lights) == [-2.96, 2.96]
assert all(round(obj.location.z, 2) == 1.63 for obj in lights)
chair = bpy.context.scene.objects["Prop_13_chair"]
assert chair.children and len([obj for obj in bpy.context.scene.objects if obj.name.startswith("Prop_")]) == 19
assert abs(chair.matrix_world.translation.x - 1.52) < 0.001 and abs(chair.matrix_world.translation.y - 1.46) < 0.001
scene = bpy.context.scene
samples = []
for frame, expected in [(1, 35), (7, 62.5), (13, 90)]:
    scene.frame_set(frame)
    assert abs(scene.camera.data.lens - expected) < 0.001
    samples.append(scene.camera.location.y)
assert abs(samples[-1] - samples[0]) > 1
scene.frame_set(14)
assert abs(scene.camera.data.lens - 32) < 0.001
assert abs(scene.camera.location.x - 1.52) < 0.001
for index, channel, axis, first, last in [(14, "rotation_euler", 1, 0, -1.5707963),
                                          (15, "rotation_euler", 0, 0, -0.52),
                                          (16, "scale", 2, 1, 1.42),
                                          (17, "location", 1, 0, -0.122),
                                          (18, "rotation_euler", 1, 0, -0.99),
                                          (19, "scale", 2, 1, 1)]:
    obj = scene.objects["Cue_%02d" % index]
    assert obj.animation_data and obj.animation_data.action
    for frame, expected in [(1, first), (4, first), (15, last), (19, last), (4, first)]:
        scene.frame_set(frame)
        assert abs(getattr(obj, channel)[axis] - expected) < 0.001, (index, frame, expected, getattr(obj, channel))
scene.frame_set(8)
assert scene.objects["Cue_19"].scale.z < .25
scene.frame_set(1)
assert abs(scene.objects["Cue_19"].scale.z - 1) < .001
print("Both lanterns present")`;
    const {stdout}=await execute(executable,[...fresh,'--python-expr',proof,'--',file],options);
    assert.match(stdout,/Both lanterns present/u);
  });
  assert.equal(s.filmStage.interactive(p,take,id).length,0);
});
