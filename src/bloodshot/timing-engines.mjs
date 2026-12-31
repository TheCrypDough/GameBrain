export const cueRows={cut:'CutCue',light:'LightCue',motion:'MovementCue',sound:'SoundCue',control:'PlayerActionCue'};

// UCurveTable consumes X values from row zero after the first cell.
// Key times are movie-local seconds. Event rows are sampled by frame.
export function unrealCurves({signal,first,fps,cues}){
  const {levels}=signal;
  const marks=new Map(cues.map(c=>[c.offset,c.kind]));
  const lines=[['---',...levels.map((_,i)=>+(i/fps).toFixed(9))],
    ['SoundLevel',...levels],['EditFrame',...levels.map((_,i)=>first+i)]];
  for(const [kind,name] of Object.entries(cueRows))
    lines.push([name,...levels.map((_,i)=>marks.get(i)===kind?1:0)]);
  return lines.map(row=>row.join(',')).join('\r\n')+'\r\n';
}

export const unityClock=`// Unity can deserialize timing.json with JsonUtility. The clock is also
// usable without a game engine. Its input is a zero-based excerpt frame.
using System;

namespace GameBrain.Timing
{
    [Serializable] public sealed class CueMark
    {
        public int frame, offset;
        public string kind;
    }

    [Serializable] public sealed class CueSignal
    {
        public string source, unit;
        public int attackMs, releaseMs;
        public float[] levels;
    }

    [Serializable] public sealed class CueSheet
    {
        public string format;
        public int fps, first, until;
        public CueMark[] cues;
        public CueSignal signal;

        public bool IsValid()
        {
            if (format != "gamebrain.sound-cues.v1" || first < 0 || first >= until ||
                (fps != 24 && fps != 25 && fps != 30 && fps != 48 && fps != 50 && fps != 60) ||
                until-first > 30*fps || cues == null || cues.Length > 24 || signal == null ||
                signal.unit != "linear" || signal.levels == null || signal.levels.Length != until-first) return false;
            int last = -1;
            foreach (float level in signal.levels) if (!(level >= 0f && level <= 1f)) return false;
            foreach (CueMark c in cues)
            {
                if (c == null || c.frame < first || c.frame >= until || c.offset <= last ||
                    c.offset != c.frame-first) return false;
                switch (c.kind)
                {
                    case "cut": case "motion": case "sound": case "light": case "control": break;
                    default: return false;
                }
                last = c.offset;
            }
            return true;
        }
    }

    public sealed class CueClock
    {
        readonly CueSheet sheet;
        int last;
        int generation;

        public CueClock(CueSheet input)
        {
            if (input == null || !input.IsValid()) throw new ArgumentException("Check timing.json");
            sheet = input;
            Rewind();
        }

        public int LastFrame { get { return sheet.until-sheet.first-1; } }

        public double LastTime { get { return LastFrame / (double)sheet.fps; } }

        public int FrameAt(double seconds)
        {
            if (!(seconds > 0)) return 0;
            return (int)Math.Min(LastFrame, Math.Floor((seconds+.000001)*sheet.fps));
        }

        public void Rewind() { last = -1; generation++; }

        public void Seek(int local)
        {
            last = Math.Max(-1,Math.Min(LastFrame,local));
            generation++;
        }

        public float Level(int local)
        {
            return sheet.signal.levels[Math.Max(0,Math.Min(LastFrame,local))];
        }

        public void Advance(int local, Action<string,int> onCue)
        {
            if (local < 0 || local == last) return;
            int before = last;
            Seek(local);
            int current = generation;
            if (onCue == null || last <= before) return;
            foreach (CueMark c in sheet.cues)
            {
                if (c.offset > last) break;
                if (c.offset > before) onCue(c.kind,c.frame);
                if (generation != current) break;
            }
        }
    }
}
`;

export const unityPlayer=`// Attach to the object with a VideoPlayer. Use the supplied preview or
// call AdvanceFrame directly from your own timeline instead of a player.
using System;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.Video;

namespace GameBrain.Timing
{
    [Serializable] public sealed class CueEvent : UnityEvent<string,int> {}

    public sealed class GameBrainCuePlayer : MonoBehaviour
    {
        public TextAsset timing;
        public VideoPlayer movie;
        public Light beacon;
        public float quiet = .35f, loud = 2f;
        public CueEvent onCue = new CueEvent();

        CueClock clock;
        VideoPlayer bound;
        bool finished, seeking;
        int generation;

        void OnEnable()
        {
            try
            {
                if (!timing) throw new ArgumentException("Assign timing.json first");
                clock = new CueClock(JsonUtility.FromJson<CueSheet>(timing.text));
            }
            catch (ArgumentException ex)
            {
                Debug.LogWarning(ex.Message,this);
                enabled = false;
                return;
            }
            bound = movie;
            if (bound)
            {
                bound.loopPointReached += End;
                bound.seekCompleted += OnSeek;
            }
            Rewind();
        }

        void OnDisable()
        {
            if (bound)
            {
                bound.loopPointReached -= End;
                bound.seekCompleted -= OnSeek;
            }
            if (clock != null) clock.Rewind();
            bound = null;
            clock = null;
        }

        // Call before starting a fresh pass after playback has ended.
        public void Rewind()
        {
            generation++;
            finished = seeking = false;
            if (clock != null) clock.Rewind();
        }

        void LightFrame(int local)
        {
            if (beacon) beacon.intensity = Mathf.Lerp(quiet,loud,clock.Level(local));
        }

        public void SeekFrame(int local)
        {
            if (clock == null) return;
            generation++;
            finished = seeking = false;
            clock.Seek(local);
            LightFrame(local);
        }

        public void AdvanceFrame(int local)
        {
            if (clock == null || local < 0 || finished || seeking) return;
            LightFrame(local);
            clock.Advance(local,onCue.Invoke);
        }

        public void SeekMovie(double seconds)
        {
            if (!bound || !bound.isPrepared || !bound.canSetTime || clock == null) return;
            if (double.IsNaN(seconds) || double.IsInfinity(seconds)) return;
            double target = Math.Max(0,Math.Min(seconds,clock.LastTime));
            if (Math.Abs(bound.time-target) < .000001) { SeekFrame(clock.FrameAt(target)); return; }
            generation++;
            seeking = true;
            bound.time = target;
        }

        void OnSeek(VideoPlayer source)
        {
            if (clock != null && source == bound) SeekFrame(clock.FrameAt(source.time));
        }

        void End(VideoPlayer source)
        {
            if (clock == null || source != bound || seeking) return;
            int version = generation;
            AdvanceFrame(clock.LastFrame);
            if (source != bound || generation != version) return;
            if (source.isLooping) Rewind();
            else finished = true;
        }

        void LateUpdate()
        {
            if (!bound || clock == null || !bound.isPrepared || !bound.isPlaying ||
                seeking || finished || bound.frame < 0) return;
            AdvanceFrame(clock.FrameAt(bound.time));
        }
    }
}
`;
