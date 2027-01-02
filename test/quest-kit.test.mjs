import test from 'node:test';
import assert from 'node:assert/strict';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {mkdir,mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {buffer} from 'node:stream/consumers';
import yauzl from 'yauzl';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {arrival} from '../src/quest/arrival.mjs';
import {initial,pack} from '../src/quest/track.mjs';
import {cueAt} from '../src/quest/replies.mjs';
import {replay,readRun,saveRun,actions,moment} from '../src/quest/rules.mjs';
import {rehearse} from '../src/quest/rehearse.mjs';
import {questLines} from '../src/quest/story.mjs';
import {sceneExample} from '../src/story-lab/scene.mjs';
import {platformHTML} from '../src/levels/route.mjs';

const godot=process.env.GAMEBRAIN_TEST_GODOT;

test('an RPG kit keeps the branching quest, geometry and dialogue without private project data',
  {timeout:65000},async t=>{
  const s=openStudio(':memory:');
  const key=randomUUID();
  const project=()=>s.createProject({title:'Private project',creator:'Studio',description:'Private context',media:'film'});
  const p=project(),q=project();

  const data={...initial,title:'Secret </script><i>private',keeper:'Café keeper',item:'Key & Winding Stem',gateXP:7};
  const save=value=>s.levels.save(p,{id:randomUUID(),workflow:null,previous:null,copied:null,sources:[],data:value});
  const take=save(data);
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();s.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/studio/projects/'+p+'/levels/'+take.id+'/course.zip';
  assert.equal((await fetch(url,{redirect:'manual'})).status,303);
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const headers={cookie:login.headers.get('set-cookie').split(';')[0]};
  assert.equal((await fetch(url.replace(p,q),{headers})).status,404);
  assert.equal((await fetch(url+'?name=Secret',{headers})).status,400);
  const page=await (await fetch(url.slice(0,-11),{headers})).text();
  assert.ok(page.includes(take.id+'/course.zip'));
  const response=await fetch(url,{headers});
  assert.equal(response.headers.get('content-type'),'application/zip');
  const zip=await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()),{strictFileNames:true});
  const dir=await mkdtemp(join(tmpdir(),'gb-quest-kit-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const names=['README.md','index.html','level.json','godot/project.godot','godot/course.json','godot/Rules.gd',
    'godot/gamebrain-godot.json','godot/Ready.gd','godot/smoke.gd','godot/export_presets.cfg',
    'godot/Quest.gd','godot/Quest.tscn','godot/Hud.gd','godot/Scenery.glb','godot/Portrait.gd',
    'godot/maker.glb','godot/envoy.glb','godot/keeper.glb','godot/ally.glb'];
  const files=new Map();
  try{
    for await(const entry of zip.eachEntry()){
      const name=entry.fileName;
      assert.ok(names.includes(name)&&!files.has(name));
      const bytes=await buffer(await promisify(zip.openReadStream.bind(zip))(entry));
      for(const secret of [key,p,take.id,'Private project','Private context','Secret </script>',process.cwd()]){
        assert.equal(bytes.includes(Buffer.from(secret)),false,name);
      }
      files.set(name,bytes);
      await mkdir(dirname(join(dir,name)),{recursive:true});
      await writeFile(join(dir,name),bytes);
    }
  }finally{zip.close();}
  assert.equal(files.size,names.length);
  assert.equal(files.get('index.html').toString(),await platformHTML(data));
  assert.deepEqual(JSON.parse(files.get('level.json')),pack(data));
  const profile=JSON.parse(files.get('godot/course.json'));
  assert.deepEqual(profile.quest,pack(data));
  const model=files.get('godot/Scenery.glb');
  assert.equal(model.readUInt32LE(0),0x46546c67);
  assert.ok(!model.includes(data.keeper));

  await t.test('class, refusal, inventory, reward and delayed choice cross runtimes on the exact roads',
    {skip:!godot},async()=>{
    const trials=[];
    for(const d of [data,{...data,memory:'Bloom',cost:4,favor:3,yield:1,roads:['01','12','23','34','45','56']},
      {...data,favor:1,gateXP:3,memory:'Beacon',xpA:8,xpB:4},
      {...data,inviteLine:'That road is dear.',joinedLine:'I said I’d walk. I will.',welcomeLine:'Come on.',
        acceptLine:'Remember our bargain.',routeLine:'You carry our last hope.',offerFace:'relief'},
      {...data,favor:1,welcomeLine:'I recognize your colors.',joinedLine:'We go at first light.'},
      {...data,...questLines(sceneExample)}]){
      for(const hero of ['maker','envoy'])for(const end of ['first','second']){
        const path=rehearse(d,hero,end,hero==='maker'?'decline':'skip');
        trials.push({quest:pack(d),steps:path.map(({key,after})=>({
          key,state:after,place:key.startsWith('go')?(arrival(d,after)??''):'',available:actions(d,after).filter(a=>!a.blocked).map(a=>a.key),
          cue:cueAt(d,after),line:Object.values(moment(d,after))
        }))});
      }
    }
    const moves=trials[0].steps.map(r=>r.key);
    const throughDecision=saveRun(data,moves.slice(0,moves.indexOf('first')+1));
    const root=join(dir,'godot');
    await writeFile(join(root,'walk.json'),JSON.stringify({trials,throughDecision}));
    const invoke=async args=>{
      const {stdout,stderr}=await promisify(execFile)(godot,['--headless','--path',root,...args],
        {windowsHide:true,timeout:24000});
      assert.doesNotMatch(stdout+stderr,/SCRIPT ERROR|Parse Error|ERROR:/u);
      return stdout;
    };
    await invoke(['--import']);
    await writeFile(join(root,'Test.gd'),`extends SceneTree
func _initialize() -> void:
    call_deferred("play")

func play() -> void:
    var room = load("res://Quest.tscn").instantiate()
    root.add_child(room)
    await process_frame
    var data = JSON.parse_string(FileAccess.get_file_as_string("res://walk.json"))
    var script = load("res://Rules.gd")
    var original = room.rules
    for trial in data.trials:
        var rules = script.new(trial.quest)
        room.rules = rules
        for row in trial.steps:
            assert(rules.press(row.key))
            if row.key.begins_with("go"):
                assert(room.arrival() == row.place)
            # Native counters are integers. Compare the full state on
            # the same JSON wire, where Godot reads numbers as floats.
            var actual = JSON.parse_string(JSON.stringify(rules.m))
            assert(actual == row.state, str(actual) + " vs " + str(row.state))
            var buttons = JSON.parse_string(JSON.stringify(rules.actions().keys()))
            assert(buttons == row.available, row.key + " · " + str(buttons) + " vs " + str(row.available))
            assert(rules.reply_cue() == row.cue)
            assert(rules.dialogue() == row.line, row.key + " · " + str(rules.dialogue()) + " vs " + str(row.line))
        assert(rules.m.finished and not rules.press("claim"))
    room.rules = original
    var rules = room.rules
    assert(rules.restore(data.throughDecision))
    room.refresh()
    assert(room.get_node("Change").visible and rules.m.pledge == "refused")
    var old = rules.checkpoint()
    var wrong = old.duplicate(true)
    wrong.moves.append("claim")
    assert(not rules.restore(wrong))
    assert(rules.checkpoint() == old)
    wrong = old.duplicate(true)
    wrong.quest.level.cost += 1
    assert(not rules.restore(wrong))
    assert(rules.checkpoint() == old)
    var hud = room.get_node("HUD/Panel")
    hud.use("branch")
    assert(rules.m.end == "")
    for key in ["second","go3","go0","claim"]:
        hud.use(key)
    assert(rules.m.paid and rules.m.end == "second")
    hud.saving = true
    hud.chosen("res://continued.json")
    hud.use("restart")
    assert(rules.history.is_empty())
    hud.saving = false
    hud.chosen("res://continued.json")
    assert(rules.m.paid and rules.m.xp == 8 and not rules.press("claim"))
    var cut = data.trials[-1]
    room.rules = script.new(cut.quest)
    for row in cut.steps:
        if row.key == "second":
            break
        hud.use(row.key)
    assert(hud.cut_active and room.pending_arrival == "arrive-tower")
    var step = room.rules.m.steps
    var original_camera = hud.start_camera
    hud.use("pause")
    hud._process(99.0)
    hud.use("second")
    assert(hud.cut_active and hud.cut_seconds == 0.0 and room.rules.m.end == "")
    hud.use("skip")
    assert(room.pending_arrival == "")
    assert(not hud.cut_active and room.rules.m.steps == step)
    assert(hud.story.get_child(2).text.contains(room.rules.d.interlude.reminder))
    hud.use("replay")
    hud._process(float(room.rules.d.interlude.reveal)/24.0)
    assert(hud.cut_clue.visible and hud.cut_line.text == room.rules.d.interlude.line)
    hud._process(99.0)
    assert(not hud.cut_active and room.rules.m.steps == step)
    assert(room.get_node("Camera").position == original_camera)
    assert(hud.story.get_child(2).text.contains(room.rules.d.interlude.line))
    hud.use("second")
    assert(hud.story.get_child(2).text.contains(room.rules.d.interlude.replyB))
    print("Return after reward")
    quit()
`);
    assert.match(await invoke(['--script','res://Test.gd','--quit-after','15']),/Return after reward/u);
    const save=JSON.parse(await readFile(join(root,'continued.json'),'utf8'));
    const rest=readRun(data,save);
    const m=replay(data,[...rest,'go3','go6','leave']);
    assert.equal(m.end,'second');
    assert.equal(m.xp,8);
    assert.equal(m.finished,true);
  });
});
