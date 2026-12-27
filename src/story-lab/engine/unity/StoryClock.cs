using System;

namespace GameBrain.Story
{
    // These field names are the same public data the Godot player reads.
    [Serializable] public sealed class Lines
    {
        public string title, opening, clue, line, reminder, echo, film;
        public string left, leftReply, leftValue, leftLater;
        public string right, rightReply, rightValue, rightLater;
        public int reveal, handoff, reaction, payoff;
    }

    [Serializable] public sealed class Lens
    {
        public float[] eye, forward;
        public float horizontalFov, heading, pitch;
    }

    [Serializable] public sealed class Vessel
    {
        public float[] position, rotation, platform;
        public float size, scale, stemSize, turn;
    }
    [Serializable] public sealed class Vessels { public Vessel left, right; }
    [Serializable] public sealed class Sample { public Lens camera; public Vessels boats; }
    [Serializable] public sealed class Tracks { public Sample[] opening, left, right; }

    [Serializable] public sealed class StoryData
    {
        public string format;
        public int fps;
        public Lines scene;
        public bool coast;
        public Sample control;
        public Tracks shots;

        public void Check()
        {
            if (format != "gamebrain.scene.v1" || fps != 24 || scene == null ||
                (scene.film != "left" && scene.film != "right") ||
                scene.reveal < 1 || scene.reveal >= scene.handoff ||
                scene.reaction < 1 || scene.payoff < 1 ||
                (long)scene.handoff + scene.reaction + scene.payoff > 2160 ||
                scene.left == scene.right || scene.leftValue == scene.rightValue ||
                scene.leftLater == scene.rightLater)
                throw new ArgumentException("Check the scene timing and both decisions in story.json.");
            int tail = scene.reaction + scene.payoff;
            if (shots?.opening?.Length != scene.handoff || shots.left?.Length != tail ||
                shots.right?.Length != tail || control?.camera == null)
                throw new ArgumentException("Re-export the camera tracks for these frame counts.");
        }
    }

    public sealed class Outcome
    {
        public readonly string Mode, Branch, Action, Value, Later;
        public readonly bool Skipped;
        public readonly int Index;
        public readonly int? Destination;

        internal Outcome(Outcome original, int index, int? destination)
        {
            Mode = original.Mode;
            Branch = original.Branch;
            Skipped = original.Skipped;
            Action = original.Action;
            Value = original.Value;
            Later = original.Later;
            Index = index;
            Destination = destination;
        }

        public Outcome(Lines lines, bool interactive, bool skipped, string branch)
        {
            Mode = interactive ? "play" : "film";
            Branch = branch;
            Skipped = skipped;
            Action = branch == "left" ? lines.left : lines.right;
            Value = branch == "left" ? lines.leftValue : lines.rightValue;
            Later = branch == "left" ? lines.leftLater : lines.rightLater;
        }
    }

    // Pure C# so the exported timing and branch logic can also run without
    // a scene, graphics device or editor. Frame zero is the first image.
    public sealed class StoryClock
    {
        public readonly StoryData Data;
        private Lines Text => Data.scene;
        public int Frame { get; private set; }
        public int Duration => Text.handoff + Text.reaction + Text.payoff;
        public bool Running { get; private set; }
        public bool Interactive { get; private set; }
        public bool Skipped { get; private set; }
        public Outcome Result { get; private set; }
        public bool Waiting => Interactive && Frame == Text.handoff && Result == null;
        public bool CanSkip => Interactive && Frame < Text.handoff;
        public bool Ended => Frame == Duration;
        public event Action<Outcome> Decided;

        public StoryClock(StoryData data)
        {
            data.Check();
            Data = data;
        }

        private string film;
        public void Begin(bool interactive, string watch = null)
        {
            film = watch ?? Text.film;
            if (film != "left" && film != "right") throw new ArgumentException("Choose a film branch.");
            Result = null;
            Frame = 0;
            Interactive = interactive;
            Skipped = false;
            Running = true;
        }

        public void Pause(bool pause)
        {
            Running = !pause && !Ended && !Waiting;
        }

        private void Commit(string branch)
        {
            Result = new Outcome(Text, Interactive, Skipped, branch);
            Decided?.Invoke(Result);
        }

        public bool Choose(string branch)
        {
            if (!Waiting || (branch != "left" && branch != "right")) return false;
            Running = true;
            Commit(branch);
            return true;
        }

        public void Skip()
        {
            if (!CanSkip) return;
            Skipped = true;
            Frame = Text.handoff;
            Running = false;
        }

        public void Tick(int frames)
        {
            if (frames < 0) throw new ArgumentOutOfRangeException(nameof(frames));
            if (!Running) return;
            int limit = Interactive && Result == null ? Text.handoff : Duration;
            Frame += Math.Min(frames, limit - Frame);
            if (!Interactive && Frame >= Text.handoff && Result == null) Commit(film);
            if (Waiting || Ended) Running = false;
        }

        public void Next()
        {
            if (Waiting || Ended) return;
            int target = Frame < Text.reveal ? Text.reveal : Frame < Text.handoff ? Text.handoff :
                Frame < Text.handoff + Text.reaction ? Text.handoff + Text.reaction : Duration;
            Running = true;
            Tick(target - Frame);
            Running = false;
        }

        public Sample View
        {
            get
            {
                if (Waiting) return Data.control;
                if (Frame < Text.handoff) return Data.shots.opening[Frame];
                var track = Result.Branch == "left" ? Data.shots.left : Data.shots.right;
                return track[Math.Min(Frame, Duration - 1) - Text.handoff];
            }
        }

        public string Caption
        {
            get
            {
                if (Frame < Text.reveal) return Text.opening;
                if (Frame < Text.handoff || Waiting) return Skipped ? Text.reminder : Text.line;
                if (Frame >= Text.handoff + Text.reaction) return Result.Later;
                return Result.Branch == "left" ? Text.leftReply : Text.rightReply;
            }
        }

        public string Clue => Frame < Text.reveal || Frame >= Text.handoff + Text.reaction ? "" :
            (Frame < Text.handoff || Waiting) ? Text.clue : Text.echo;
    }
}
