import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { measureSkill, checkSheet } from '../src/skill-checks.mjs';
import { traceReview } from '../src/skill-trace-review.mjs';
import { findSpecialist } from '../src/specialist-roster.mjs';

const observations=(a,b)=>Object.fromEntries(a.flatMap((v,i)=>[['r'+i+'c0',String(v)],['r'+i+'c1',String(b[i])]]));


const examples=[
  ['animator', "A porter lifts a crate but her feet slide as the box floats upward. What three poses should I inspect before adding secondary motion?"],
  ['asset-import-and-performance-specialist', "The source boat is small on disk. After import it uses unexpected memory and draws many more parts. Give me a controlled investigation."],
  ['animator', "How can I check the grip and foot plants as the worker hoists the bag?"],
  ['asset-import-and-performance-specialist', "The imported bridge mesh is small on disk but VRAM grows. How should we compare it on the device?"],
  ['blender-build-specialist', "In Blender a duplicate of a hinged chest opens around the old chest’s hinge. How can I diagnose the build on a copy?"],
  ['blender-camera-and-shots-specialist', "The doorway has to hide an open safe in a two-second shot, then a small camera move should expose the door. Plan the proxy camera test."],
  ['unreal-specialist', "Our Unreal level sequence releases the camera correctly in the editor but a packaged build stays locked. I have no logs yet. What evidence should I collect?"],
  ['unity-specialist', "A Unity action fires twice only on the second visit to a scene. We have changed play-mode reload settings. What would you log before editing scripts?"],
  ['godot-specialist', "In Godot, a door opens twice after re-entering a room. What lifecycle and signal evidence should I gather on a small copy?"],
  ['three-js-specialist', "My Three.js room slows down each time the user goes back to the title. What would distinguish a resource leak from a second animation loop?"],
  ['bevy-specialist', "Our Bevy character is visible one update before the follow camera sees it. Which scheduling facts should I record?"],
  ['brutal-specialist', "A BRUTAL C# game window opens but shows only the clear color. What minimal trace would distinguish a failed update from failed presentation?"],
  ['phaser-specialist', "Restarting my Phaser scene duplicates a sound and one keyboard action. How do I isolate scene lifetime from a global listener?"],
  ['gamemaker-specialist', "A door sends the player through two rooms from one press in GameMaker. What would you inspect before adding a long cooldown?"],
  ['construct-specialist', "In my Construct event sheet, a single pickup removes every coin on screen. How would you isolate the issue on a copy?"],
  ['defold-specialist', "A Defold scene loads, but the first press goes to a menu that should be gone. What messages and focus changes would you trace?"],
  ['gdevelop-specialist', "A GDevelop score event adds a point every frame the courier touches the gate. Design a minimal event test for one point per entry."],
  ['playcanvas-specialist', "Our PlayCanvas editor preview looks fine but the published scene shows a gray prop. Where do I look for a mismatched asset?"],
  ['babylon-js-specialist', "A Babylon.js camera moves twice as fast after hot reloading our scene. What is the smallest lifecycle investigation?"],
  ['roblox-studio-specialist', "Two Roblox Studio clients see the same collectible. One player claims it and both scores change. Propose a test on a private place."],
  ['ren-py-specialist', "In Ren’Py, rolling back a promise leaves a character remembering it in the new branch. What should I compare with a clean save?"],
  ['cocos-creator-specialist', "In Cocos Creator a pooled enemy animates correctly the first time, then plays two attack events when reused. Which lifecycle facts help?"],
  ['monogame-specialist', "My MonoGame boat races ahead on a slow frame. How would you separate simulation catch-up from drawing?"],
  ['uefn-specialist', "Our UEFN island awards the opening score twice on a second round. What information should I record before adjusting the devices?"],
  ['o3de-specialist', "My O3DE prefab copy still drives the original bell. What should I compare before rebuilding the whole level?"],
  ['web-game-specialist', "Our HTML game loads locally but loses controls after a background tab resumes. What should I inspect first on a phone?"],
  ['rpg-maker-specialist', "Our RPG Maker chest opens again after changing maps. What do I check before installing a plugin?"],
  ['custom-engine-specialist', "An internal game engine has no familiar editor. The only handoff is a folder and a README. How would you plan a reversible first test?"],
  ['blender-camera-and-shots-specialist', "Our opening camera should hide a courier behind a bookcase. The last frame must show both hands. What blocking checks would you make on a Blender proxy?"],
  ['godot-specialist', "My Godot lift goes up two floors after the level reloads. How should I count emissions and receivers before editing any signals?"],
  ['gamemaker-specialist', "Holding a confirm key in GameMaker picks an item and immediately buys it on the next screen. What evidence would you record before changing input?"],
  ['gdevelop-specialist', "A player stands on two adjacent GDevelop plates. Each should chime on entry, stay quiet until exit, and chime when stepped on again. How do we test that?"],
  ['uefn-specialist', "In a private UEFN test a gate listener awards the target twice after a round change. What do we count before unplugging anything?"],
  ['rpg-maker-specialist', "In RPG Maker an opened locker looks closed after loading a save. What should we check on a disposable map before adding a plugin?"],
  ['custom-engine-specialist', "The team sent me an internal engine snapshot with some build notes and no entry point. How far should I go before asking for help?"]
];

test('the engine, Blender, animation and import roles can compare one targeted observation without claiming a run',()=>{
  const unique=new Set();
  for (const [id,brief] of examples) {
    assert.ok(findSpecialist(id));
    unique.add(id);
    const plan=traceReview(id,brief);
    const sheet=checkSheet(id);
    assert.ok(plan,id);
    const {columns,rows,tag}=sheet.trace;
    const names=rows.map(r=>r[0]);
    assert.deepEqual(plan.format.properties.start.enum,names);
    assert.equal(sheet.fields.length,6);
    assert.deepEqual(plan.format.properties.ask.enum,rows.map(x=>x[2]));
    assert.equal(new Set(rows.map(x=>x[2])).size,3);
    const alien=checkSheet(id==='godot-specialist'?'uefn-specialist':'godot-specialist');
    assert.equal(plan.read(JSON.stringify({start:names[0],ask:alien.trace.rows[0][2]})),undefined);
    for (const [i,[name,probe]] of rows.entries()) {
      const text=plan.read(JSON.stringify({start:name,ask:rows[(i+1)%rows.length][2]}));
      assert.ok(text,id);
      assert.ok(text.endsWith(rows[(i+1)%rows.length][2]));
      for (const field of [...columns,...names,probe]) assert.ok(text.includes(field),id+' missing '+field);
      const old=tag?['A','open','seen']:['1','2','3'];
      const changed=old.slice();
      changed[i]=tag?'other':'0';
      const result=measureSkill(id,observations(old,changed));
      assert.ok(result.headline.includes(name.toLowerCase()));
      assert.ok(result.note.includes(probe));
      assert.match(measureSkill(id,observations(old,old)).headline,/match/u);
    }
    assert.match(plan.fallback,/^Studio starter/u);
    for (const option of [{guides:[{}]},{limit:10},{decisions:[{}]}]) assert.equal(traceReview(id,brief,option),undefined);
    for (const prompt of [brief+' Give exact code.',brief+' Use the official manual.',brief+' Reply in one sentence.'])
      assert.equal(traceReview(id,prompt),undefined,prompt);
  }
  assert.equal(unique.size,26);
});

test('contact and cost checks keep other formats, history and context on the normal path',()=>{
  for (const [id,brief] of examples.slice(0,2)) {
    for (const context of [{history:[{}]},{brief:'Keep the lift on the stairs.'}])
      assert.equal(traceReview(id,brief,context),undefined);
    assert.equal(traceReview(id,brief+' Give two checks.'),undefined);
    assert.equal(traceReview(id,brief+' Cite sources.'),undefined);
    assert.equal(traceReview(id,brief+' Calculate an estimate.'),undefined);
  }
  assert.equal(traceReview('animator','What should I consider for a forklift animation?'),undefined);
  assert.equal(traceReview('asset-import-and-performance-specialist','How can I inspect our invoice for asset prices?'),undefined);
});

test('a dimension estimate separates base pixels from device memory',()=>{
  const id='asset-import-and-performance-specialist';
  for (const q of ['How much RAM could I save by halving texture dimensions?',
    'If I halve just the width of the texture, what happens to VRAM?',
    'What memory should I expect at half texture resolution?']) {
    const check=traceReview(id,q);
    for (const first of ['format','residency']) {
      const text=check.read(JSON.stringify({first}));
      assert.match(text,/one quarter.*75% fewer.*one side leaves half/u);
      assert.match(text,/Actual RAM or VRAM savings are unknown/u);
      assert.match(text,/mip level/u);
    }
    assert.equal(check.read('{"first":"format","result":"saved"}'),undefined);
    assert.equal(traceReview(id,q,{guides:[{}]}),undefined);
    assert.equal(traceReview(id,q,{history:[{}]}),undefined);
    assert.equal(traceReview(id,q+' I need exact bytes.'),undefined);
    assert.equal(traceReview(id,q+' Cite sources.'),undefined);
  }
  for (const q of ['Can I cut my texture memory in half by dropping a mip level?',
    'How do I calculate the memory cost of an atlas with a new format?',
    'What memory would I need if I double the width and halve the texture height?',
    'Specify exact bytes for a 512 by 512 texture at half resolution.'])
    assert.equal(traceReview(id,q),undefined);
});

test('a missing observation stays unknown, even when the other observation is a measured zero',()=>{
  const id='godot-specialist';
  const data={r0c0:'',r0c1:'0',r1c0:'001',r1c1:'2',r2c0:'2',r2c1:' '};
  const r=measureSkill(id,data);
  assert.match(r.headline,/receiver calls · 1 → 2/u);
  assert.match(r.basis,/unknown → 0/u);
  assert.match(r.note,/Still unknown · Signal emissions, State changes/u);
  assert.match(measureSkill(id,{r1c0:'0',r1c1:'0'}).headline,/complete rows agree/u);
  assert.throws(()=>measureSkill(id,{r0c0:'3',r1c1:'3'}),/both columns/u);
  for (const bad of ['-1','0.5','2e2','0x1','4,5','1234567890123','A','1 2'])
    assert.throws(()=>measureSkill(id,{...data,r0c0:bad}),RangeError);
  const tag='rpg-maker-specialist';
  for (const bad of ['one two','A/B','x@y','<a>','https://test.example','x'.repeat(21)])
    assert.throws(()=>measureSkill(tag,{r0c0:bad,r0c1:'A'}),RangeError);
  assert.match(measureSkill(tag,{r0c0:'Open',r0c1:'open'}).headline,/Open → open/u);
  assert.match(measureSkill(tag,{r0c0:'Étage',r0c1:'E\u0301tage'}).headline,/agree/u);
});

test('other formats, unrelated questions and unsupported model claims stay outside the comparison',()=>{
  const id='godot-specialist';
  const brief='What do we log if entering a level twice also doubles the signal callbacks?';
  assert.equal(traceReview(id,'How do I animate a glowing sign?'),undefined);
  assert.equal(traceReview('editor',brief),undefined);
  assert.equal(traceReview('unity-specialist',brief),undefined);
  assert.equal(traceReview(id,'My logs show a signal twice. What does this error mean?'),undefined);
  const review=traceReview(id,brief);
  const start='Receiver calls';
  const ask='Which node instances receive the same emission before and after re-entry?';
  assert.ok(review.read(JSON.stringify({start,ask})));
  for (const packet of [{start:'Fix the scene',ask},{start,ask,command:'delete'},[],
    {start,ask:'Did you upload the project?'},{start,ask:'Look at signal.send().'},
    {start,ask:"Does the door emit 'opened' exactly once?"},{start,ask:'What is the API key?'},{start,ask:'Does the value arrive at signalHandler?'},
    {start,ask:'How many 8.2 callbacks?'},{start,ask:'Are you sure? Take this action.'}
  ]) assert.equal(review.read(JSON.stringify(packet)),undefined);
});

test('a real Godot sender shows the extra receiver between leaving the tree and disposal',
  {skip:!process.env.GAMEBRAIN_TEST_GODOT},async t=>{
    const root=await mkdtemp(join(tmpdir(),'gamebrain-signal-'));
    t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
    await writeFile(join(root,'project.godot'),'config_version=5\n[application]\nconfig/name="Studio signal check"\n');
    await writeFile(join(root,'trace.gd'),`extends SceneTree

signal pulse
var calls := 0
var changes := 0

class Receiver extends Node:
    var bus
    func receive():
        bus.calls += 1
        bus.changes += 1

func add_receiver():
    var listener := Receiver.new()
    listener.name = "Receiver"
    listener.bus = self
    root.add_child(listener)
    pulse.connect(listener.receive)
    return listener

func measure():
    calls = 0
    changes = 0
    var sends := 0
    sends += 1
    pulse.emit()
    return [sends, calls, changes]

func _initialize():
    exercise.call_deferred()

func exercise():
    var first = add_receiver()
    var before = measure()
    # A scene can leave the tree while another owner retains its nodes.
    root.remove_child(first)
    var second = add_receiver()
    var duplicate = measure()
    first.free()
    var restored = measure()
    print("GB_TRACE ", JSON.stringify([before, duplicate, restored]))
    second.free()
    quit()
`);
    const env={...process.env,APPDATA:root,LOCALAPPDATA:root,HOME:root,XDG_DATA_HOME:root,XDG_CONFIG_HOME:root,XDG_CACHE_HOME:root};
    const {stdout}=await promisify(execFile)(process.env.GAMEBRAIN_TEST_GODOT,
      ['--headless','--path',root,'--script','res://trace.gd'],{env,cwd:root,timeout:30000,windowsHide:true});
    const line=stdout.split(/\r?\n/u).find(x=>x.startsWith('GB_TRACE '));
    assert.ok(line,stdout);
    const [a,b,c]=JSON.parse(line.slice(9));
    assert.deepEqual([a,b,c],[[1,1,1],[1,2,2],[1,1,1]]);
    assert.match(measureSkill('godot-specialist',observations(a,b)).headline,/receiver calls · 1 → 2/u);
    assert.match(measureSkill('godot-specialist',observations(a,c)).headline,/match/u);
  });

test('Three.js separates a second frame callback from retained geometries in an actual renderer',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM},async t=>{
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,chromiumSandbox:true});
    t.after(()=>browser.close());
    const page=await browser.newPage();
    const module=new URL(import.meta.resolve('three'));
    const base='http://studio.test/';
    await page.route('**/*',route=>{
      const url=route.request().url();
      if (url===base) return route.fulfill({contentType:'text/html',body:'<!DOCTYPE html><title>Loop comparison</title>'});
      if (url===base+'three.module.js' || url===base+'three.core.js') {
        const path=fileURLToPath(new URL(url.slice(base.length),module));
        return route.fulfill({path,contentType:'text/javascript'});
      }
      return route.abort();
    });
    await page.goto(base);
    const trace=await page.evaluate(async()=>{
      const T=await import('/three.module.js');
      const renderer=new T.WebGLRenderer();
      renderer.setSize(64,64);
      const world=new T.Scene(),view=new T.PerspectiveCamera(50,1,.1,5);
      view.position.z=2;
      const shape=new T.BoxGeometry(),paint=new T.MeshBasicMaterial({color:0x223344});
      const mesh=new T.Mesh(shape,paint);
      world.add(mesh);
      renderer.info.autoReset=false;
      const frame=async count=>{
        renderer.info.reset();
        const stamps=await Promise.all(Array.from({length:count},()=>new Promise(done=>requestAnimationFrame(stamp=>{
          renderer.render(world,view);
          done(stamp);
        }))));
        if (new Set(stamps).size!==1) throw Error('Different display frames');
        return [stamps.length,renderer.info.render.calls,renderer.info.memory.geometries];
      };
      await frame(1);
      const original=await frame(1);
      const duplicate=await frame(2);
      mesh.geometry=new T.BoxGeometry();
      const retained=await frame(1);
      shape.dispose();
      const after=await frame(1);
      mesh.geometry.dispose();
      paint.dispose();
      renderer.dispose();
      return [original,duplicate,retained,after];
    });
    const [a,b,c,d]=trace;
    assert.deepEqual(trace,[[1,1,1],[2,2,1],[1,1,2],[1,1,1]]);
    const review=after=>measureSkill('three-js-specialist',observations(a,after));
    assert.match(review(b).headline,/animation callbacks/u);
    assert.match(review(c).headline,/textures or geometries/u);
    assert.match(review(d).headline,/match/u);
  });
