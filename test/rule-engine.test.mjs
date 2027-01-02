import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join,basename} from 'node:path';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {ruleKit} from '../src/rule-lab/kit.mjs';
import {challenge,challenges} from '../src/rule-lab/starter.mjs';
import {offlineRules} from '../src/rule-lab/play-route.mjs';
import {player} from '../src/rule-lab/play.mjs';
import {eventsFor} from '../src/rule-lab/cuts.mjs';

test('the six engine kits have the same rules as the browser and no move history or workshop context',async()=>{
  for(const key of Object.keys(challenges)){
    const {game}=challenge(key);
    const fields={...game,history:'test-only',project:'private-id'};
    const html=await offlineRules({game});
    const files=await ruleKit(fields,html);
    assert.equal(files['index.html'],html);
    assert.deepEqual(JSON.parse(files['godot/rules.json']),game);
    assert.doesNotMatch(Object.values(files).join(''),/test-only|private-id/);
    assert.match(files['godot/project.godot'],/run\/main_scene="res:\/\/Game.tscn"/);
    assert.ok(files['godot/Game.gd']&&files['godot/Rules.gd']&&files['godot/Board.gd']);
    await assert.rejects(ruleKit({...game,settings:{...game.settings,extra:'private'}},html));
  }
});

const checks={
  puzzle:['value'],tactics:['at','route','exposed'],survival:['leg','amount','paid','chosen'],
  squad:['home','past','waiting'],runmap:['at','pack','prize','key','pickup','layout'],
  racing:['progress','reverse','miss','options']
};

function trace(key,events,patch={}){
  const {game}=challenge(key,{...challenge(key).game.settings,...patch});
  const simulate=player(game);
  return {game,inputs:events,outputs:Array.from({length:events.length+1},(_,i)=>{
    const v=simulate(events.slice(0,i));
    return {signal:v.signal??'',undo:v.canUndo,cues:eventsFor(key,events[i-1],v),
      ...(key==='runmap'&&{shown:v.layout.map((name,i)=>i+1<=v.at||v.prize&&v.at===0?name:'?')}),
      moves:v.limit?[]:v.actions.map(row=>row[0]),
      ...Object.fromEntries(checks[key].map(k=>[k,v[k]]))};
  })};
}

function samples(){
  const rows=[
    trace('puzzle',['A','undo','A','C','undo']),
    trace('puzzle',['A','undo','A'],{wiring:'111'}),
    trace('tactics',['wait','confirm'],{warning:'A1'}),
    trace('survival',['buy'],{price:9}),
    trace('puzzle',Array(128).fill('A')),
    trace('puzzle',['B','A'],{initial:'000000000000',target:'111111111111',wiring:'000000000001 111111111110'}),
    trace('tactics',['wait','back','C1','confirm','undo','back','C2','confirm']),
    trace('tactics',['C2','back','wait','confirm'],{budget:2,warning:'A1'}),
    trace('tactics',['C1','back','C2'],{blocked:'A2 B1'}),
    trace('tactics',['H8','confirm'],{width:8,height:8,route:'H8',budget:16}),
    trace('squad',['advance','advance','undo','recall-4','advance','advance']),
    trace('squad',['recall-1','undo','recall-12','advance','advance'],{units:12,crossed:0,delay:24,recall:12}),
    trace('squad',['advance','recall-5'],{lanes:4,crossed:4,recall:5}),
    trace('survival',['buy','go','go','go','undo']),
    trace('survival',['go','buy','undo','save','go','go'],{costs:'3 -2 +3',stop:1}),
    trace('survival',['go','buy'],{costs:'-1 1 2',stock:1,price:1,stop:1}),
    trace('racing',['A','gear','C','reset','B','C','undo','C']),
    trace('racing',['B','reset','A','gear','B','reset','B'],{gates:2}),
    trace('racing',[...'ABCDEFGHIJ'],{gates:10})
  ];
  for(const seed of [1,42,284,7017,999999]){
    for(const reward of ['claim','skip']){
      const patch={seed,rooms:4+seed%9,reward:'Lumière',keeps:'Ember'};
      const {game}=challenge('runmap',patch);
      const simulate=player(game),events=[];
      let restored=false;
      while(!simulate(events).signal){
        const moves=simulate(events).actions.map(a=>a[0]);
        const next=moves.includes('resume')&&!restored?'resume':moves.includes(reward)?reward:moves[0];
        if(next==='resume')restored=true;
        events.push(next);
      }
      rows.push(trace('runmap',events,patch));
    }
  }
  return rows;
}

test('the native Godot scene follows the browser through decisions, recovery, reloads, seeds and the move limit',
  {skip:!process.env.GAMEBRAIN_TEST_GODOT,timeout:75000},async t=>{
    const root=await mkdtemp(join(tmpdir(),'gb-native-rules-'));
    t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
    const cases=samples();
    const kit=await ruleKit(cases[0].game,'');
    for(const [name,body] of Object.entries(kit))if(name.startsWith('godot/'))await writeFile(join(root,basename(name)),body);
    await writeFile(join(root,'cases.json'),JSON.stringify(cases.map(({game,inputs})=>({game,inputs}))));
    await writeFile(join(root,'Verify.gd'),engine);
    const {stdout,stderr}=await promisify(execFile)(process.env.GAMEBRAIN_TEST_GODOT,[
      '--headless','--path',root,'--script','Verify.gd','--quit-after','500'
    ],{timeout:55000,maxBuffer:1500000,windowsHide:true});
    assert.doesNotMatch(stderr,/ERROR|SCRIPT ERROR|Parse Error/u);
    const result=stdout.split(/\r?\n/).filter(line=>line.startsWith('GB ')).map(line=>JSON.parse(line.slice(3)));
    assert.equal(result.length,cases.length);
    for(const [i,rows] of result.entries()){
      assert.equal(rows.length,cases[i].outputs.length);
      for(const [step,row] of rows.entries())assert.deepEqual(row,cases[i].outputs[step],cases[i].game.key+' case '+i+' move '+step);
    }
  });

const engine=`extends SceneTree

func _initialize():
    run.call_deferred()

func run():
    var cases = JSON.parse_string(FileAccess.get_file_as_string("res://cases.json"))
    var first = {}
    for entry in cases:
        var file = FileAccess.open("res://rules.json", FileAccess.WRITE)
        file.store_string(JSON.stringify(entry.game))
        file.close()
        var main = load("res://Game.tscn").instantiate()
        root.add_child(main)
        assert(main.valid)
        var play = main.play
        var rows = [inspect(play)]
        assert(not play.apply("unknown"))
        assert(not play.apply("undo"))
        if not first.has(play.mode):
            first[play.mode] = true
            main.hints.pressed.emit()
            for frame in 4:
                await process_frame
            assert(main.tip.visible)
            assert(main.col.size.y <= main.size.y and main.col.size.x <= main.size.x)
        for move in entry.inputs:
            if move == "undo":
                assert(not main.undo.disabled)
                main.undo.pressed.emit()
            else:
                var slot = play.state.moves.keys().find(move)
                assert(slot >= 0)
                main.actions.get_child(slot).pressed.emit()
            rows.append(inspect(play,move))
        if play.mode == "racing":
            assert(main.started >= 0)
        main.retry.pressed.emit()
        assert(main.started == -1 and main.play.count == 0 and not main.tip.visible)
        assert(inspect(play) == rows.front())
        print("GB ", JSON.stringify(rows))
        root.remove_child(main)
        main.queue_free()
        await process_frame
    quit()

func inspect(play,move = ""):
    var keys = ${JSON.stringify(checks)}
    var v = play.state
    var row = {"signal":v.signal,"undo":play.can_undo(),"cues":play.film_events(move),"moves":v.moves.keys()}
    for name in keys[play.mode]:
        row[name] = v[name]
    if play.mode == "runmap":
        var drawing = load("res://Board.gd").new()
        row.shown = []
        for i in v.layout.size():
            row.shown.append(drawing.room_label(v, i))
        drawing.free()
    return row.duplicate(true)
`;
