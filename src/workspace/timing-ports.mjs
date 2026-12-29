// The download contains reviewable source only. Include the chosen cases in
// each check so a recipient can run one language without installing the rest.
export function gameScripts({frames,fps,buffer},tests){
  const rows=tests.map(({cue,press,skip,expected})=>[cue,press,skip,expected]);
  const list=JSON.stringify(rows);
  const calls=rows.map(([cue,press,skip,expected])=>
    `        if (!Verify(${cue}, ${press}, ${skip}, ${expected})) return false;`).join('\n');
  return {
    'web/press.mjs':`export class GameBrainPress {
  static frames = ${frames};
  static fps = ${fps};
  constructor(cue, press, buffer = ${buffer}, skip = false) {
    this.due = -1;
    if (![cue, press, buffer].every(value => Number.isInteger(value) && value >= 0 && value < GameBrainPress.frames)) return;
    if (!skip && cue - press <= buffer) this.due = Math.max(press, cue);
  }
  step(frame) {
    if (!Number.isInteger(frame) || this.due < 0 || frame < this.due) return false;
    this.due = -1;
    return frame < GameBrainPress.frames;
  }
}
`,
    'web/check.mjs':`import {GameBrainPress} from './press.mjs';
const cases = ${list};
for (const [cue, press, skip, expected] of cases) {
  const event = new GameBrainPress(cue, press, ${buffer}, skip);
  const fire = Math.max(press, cue);
  if (event.step(fire - 1) || event.step(fire) !== (expected === fire) ||
      event.step(fire) || event.step(GameBrainPress.frames - 1)) {
    throw Error('Check cue ' + cue + ' and press ' + press);
  }
}
console.log(cases.length + ' timing cases passed.');
`,
    'godot/project.godot':`config_version=5

[application]
config/name="GameBrain timing"

[rendering]
renderer/rendering_method="gl_compatibility"
`,
    'godot/press.gd':`extends RefCounted

const FRAMES := ${frames}
const FPS := ${fps.toFixed(3)}
var due: int = -1

func _init(cue: int, press: int, buffer: int = ${buffer}, skip: bool = false):
    if mini(cue, press) < 0 or maxi(cue, press) >= FRAMES or buffer < 0 or buffer >= FRAMES:
        return
    if not skip and cue - press <= buffer:
        due = maxi(cue, press)

func step(frame: int) -> bool:
    if due < 0 or frame < due:
        return false
    due = -1
    return frame < FRAMES
`,
    'godot/check.gd':`extends SceneTree

const GameBrainPress = preload("res://press.gd")
const CASES = ${list}

func _initialize():
    for sample in CASES:
        var event := GameBrainPress.new(sample[0], sample[1], ${buffer}, sample[2])
        var fire := maxi(sample[0], sample[1])
        if event.step(fire - 1) or event.step(fire) != (fire == sample[3]) or event.step(fire) or event.step(GameBrainPress.FRAMES - 1):
            push_error("Check cue and press " + str(sample))
            quit(1)
            return
    print(CASES.size(), " timing cases passed.")
    quit()
`,
    'dotnet/GameBrainPress.cs':`public sealed class GameBrainPress
{
    public const int Frames = ${frames};
    public const double Fps = ${fps};
    private int due = -1;

    public GameBrainPress(int cue, int press, int buffer = ${buffer}, bool skip = false)
    {
        if (cue < 0 || cue >= Frames || press < 0 || press >= Frames || buffer < 0 || buffer >= Frames) return;
        if (!skip && cue - press <= buffer) due = System.Math.Max(press, cue);
    }

    public bool Step(int frame)
    {
        if (due < 0 || frame < due) return false;
        due = -1;
        return frame < Frames;
    }

    private static bool Verify(int cue, int press, bool skip, int expected)
    {
        var action = new GameBrainPress(cue, press, ${buffer}, skip);
        int fire = System.Math.Max(press, cue);
        return !action.Step(fire - 1) && action.Step(fire) == (expected == fire)
            && !action.Step(fire) && !action.Step(Frames - 1);
    }

    public static bool Check()
    {
${calls}
        return true;
    }
}
`,
    'cpp/GameBrainPress.h':`#pragma once

class GameBrainPress final
{
    int Due = -1;
public:
    static constexpr int Frames = ${frames};
    static constexpr double Fps = ${fps};

    GameBrainPress(int cue, int press, int buffer = ${buffer}, bool skip = false)
    {
        if (cue < 0 || cue >= Frames || press < 0 || press >= Frames || buffer < 0 || buffer >= Frames) return;
        if (!skip && cue - press <= buffer) Due = press > cue ? press : cue;
    }

    bool Step(int frame)
    {
        if (Due < 0 || frame < Due) return false;
        Due = -1;
        return frame < Frames;
    }

    static bool Verify(int cue, int press, bool skip, int expected)
    {
        GameBrainPress action(cue, press, ${buffer}, skip);
        const int fire = press > cue ? press : cue;
        return !action.Step(fire - 1) && action.Step(fire) == (expected == fire)
            && !action.Step(fire) && !action.Step(Frames - 1);
    }

    static bool Check()
    {
${calls}
        return true;
    }
};
`
  };
}
