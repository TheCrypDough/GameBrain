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
import {initial,pack} from '../src/life/track.mjs';
import {replay,restore,checkpoint,step,begin} from '../src/life/rules.mjs';
import {platformHTML} from '../src/levels/route.mjs';

const godot=process.env.GAMEBRAIN_TEST_GODOT;

function playLog(data,moves){
  const s=begin(data);
  return moves.map(pair=>{
    step(data,s,pair);
    const {events,...state}=s;
    return structuredClone({pair,state,news:events.at(-1).lines});
  });
}

test('a household kit preserves resident names and the exact home without leaking the project',
  {timeout:65000},async t=>{
  const s=openStudio(':memory:');
  const key=randomUUID();
  const project=()=>s.createProject({title:'Private project',creator:'Studio',description:'Private context',media:'film'});
  const p=project(),q=project();

  const data={...initial,title:'Secret </script><i>private',nameA:'Café A',nameB:'B & Co',
    first:'Host',second:'Grower',priority:'Earlier request',outage:'Garden at 15',interval:2};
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
  const dir=await mkdtemp(join(tmpdir(),'gb-day-kit-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const names=['README.md','index.html','level.json','godot/project.godot','godot/course.json','godot/Rules.gd',
    'godot/gamebrain-godot.json','godot/Ready.gd','godot/smoke.gd','godot/export_presets.cfg',
    'godot/Home.gd','godot/Home.tscn','godot/Hud.gd','godot/Scenery.glb','godot/A.glb','godot/B.glb'];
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
  assert.deepEqual(profile.household,pack(data));
  assert.equal(profile.marks.Meet.length,2);
  for(const name of ['A','B','Scenery']){
    const model=files.get('godot/'+name+'.glb');
    assert.equal(model.readUInt32LE(0),0x46546c67);
    assert.ok(!model.includes(data.nameA));
    if(name!=='Scenery')for(const key of ['walk','greet','still'])assert.ok(model.includes(key));
  }
  await t.test('a browser play save crosses to Godot and back after a missed appointment',
    {skip:!godot},async()=>{
    const auto=['Auto','Auto'];
    const moves=[['Make','Make'],auto,['Rest','Rest'],auto,['Meet','Cook'],auto,
      ['Meet','Meet'],['Grow','Grow'],auto,['Cook','Rest'],auto,auto];
    const throughMiss=checkpoint(data,moves.slice(0,5));
    assert.equal(replay(data,throughMiss.moves).missed,1);
    const trials=[data,{...data,supply:0,hour:10,outage:'Kitchen at 10',priority:'Most tired',moodA:'Helping'},
      {...data,hour:14,outage:'Workshop at 13',priority:'Alternate',retry:3}].map(d=>({
        household:pack(d),turns:playLog(d,moves)
      }));
    await writeFile(join(dir,'godot','walk.json'),JSON.stringify({trials,throughMiss}));
    const root=join(dir,'godot');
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
    var room = load("res://Home.tscn").instantiate()
    root.add_child(room)
    room.set_process(false)
    assert(room.walkers.size() == 2)
    assert(room.animation.size() == 2)
    var test = JSON.parse_string(FileAccess.get_file_as_string("res://walk.json"))
    for trial in test.trials:
        var p = room.profile.duplicate(true)
        p.household = trial.household
        var r = room.Rules.new(p)
        for turn in trial.turns:
            r.step(turn.pair)
            for key in turn.state:
                # JSON numbers load as floats. Normalize the independently computed integers
                # through the same wire format before comparing nested dictionaries.
                var actual = JSON.parse_string(JSON.stringify(r.get(key)))
                assert(actual == turn.state[key], key + " " + str(actual) + " vs " + str(turn.state[key]))
            assert(r.news == turn.news)
        assert(r.hour == 20)
    var controls = room.get_node("HUD/Panel")
    controls.use("run")
    room._process(0.1)
    assert(room.running and room.rules.hour == 9)
    var menu = controls.choices_ui[0]
    menu.get_popup().popup()
    room._process(3.0)
    assert(not room.running and room.rules.hour == 9 and room.rules.history.size() == 1)
    menu.get_popup().hide()
    var rules = room.rules
    assert(rules.restore(test.throughMiss))
    assert(rules.missed == 1 and rules.hour == 13)
    var wrong = test.throughMiss.duplicate(true)
    wrong.household.level.moodA = "Unrelated"
    assert(not rules.restore(wrong))
    wrong = test.throughMiss.duplicate(true)
    wrong.moves.append(["Auto","Launch"])
    assert(not rules.restore(wrong))
    assert(rules.hour == 13 and rules.missed == 1)
    room.refresh()
    room.advance(["Auto","Auto"])
    room._process(0.4)
    room.advance(["Meet","Meet"])
    room._process(1.8)
    assert(rules.trust >= 3 and rules.met == 1)
    assert(room.animation[0].assigned_animation == "greet")
    assert(room.animation[1].assigned_animation == "greet")
    var day = room.get_node("HUD/Panel")
    day.use("rewind")
    assert(rules.hour == 14 and rules.met == 0)
    day.use("redo")
    assert(rules.hour == 15 and rules.met == 1)
    day.saving = true
    day.chosen("res://continued.json")
    day.use("start")
    assert(rules.hour == 8)
    day.saving = false
    day.chosen("res://continued.json")
    assert(rules.hour == 15)
    print("Day complete")
    quit()
`);
    assert.match(await invoke(['--script','res://Test.gd','--quit-after','10']),/Day complete/u);
    const continued=JSON.parse(await readFile(join(root,'continued.json'),'utf8'));
    const result=restore(data,continued);
    assert.deepEqual(result,moves.slice(0,7));
    assert.equal(replay(data,result).met,1);
  });
});
