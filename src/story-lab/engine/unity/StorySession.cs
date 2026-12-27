using System;

namespace GameBrain.Story
{
    [Serializable]
    public sealed class Destinations
    {
        public string format;
        public int rooms, left, right; // -1 ends the story. Only room zero can open another room.

        public void Check(int count)
        {
            if (format != "gamebrain.unity.paths.v1" || rooms < 1 || rooms > 3 || rooms != count)
                throw new ArgumentException("Check the room count in routes.json.");
            foreach (int target in new[] { left, right })
                if (target != -1 && (target < 1 || target >= rooms))
                    throw new ArgumentException("A choice must finish here or enter another room.");
            for (int i = 1; i < rooms; i++)
                if (left != i && right != i) throw new ArgumentException("A room is unreachable.");
        }
    }

    // Shares the cut clock with the standalone player. Only a completed play
    // can replace the last replay. No scene asset or authored film is edited.
    public sealed class StorySession
    {
        private readonly StoryData[] sources;
        private readonly int left, right;
        private Outcome decision;
        private Outcome[] last;
        private bool replay, finished;
        public StoryClock Clock { get; private set; }
        public int Index { get; private set; }
        public Outcome Previous { get; private set; }
        public bool CanReplay => finished && last != null;
        public bool CanChange => sources.Length > 1 && (finished || (Previous != null && Clock.Waiting));
        public event Action<Outcome> Decided;
        public event Action<Outcome[]> Completed;

        public StorySession(StoryData[] data, Destinations routes)
        {
            routes.Check(data.Length);
            foreach (var source in data) source.Check();
            sources = (StoryData[])data.Clone();
            left = routes.left;
            right = routes.right;
            Begin(false);
        }

        private void Open(int slot, bool play, bool hold)
        {
            if (Clock != null) Clock.Decided -= Record;
            Index = slot;
            decision = null;
            finished = false;
            Clock = new StoryClock(sources[Index]);
            Clock.Decided += Record;
            Clock.Begin(play, replay ? last[slot == 0 ? 0 : 1].Branch : null);
            if (hold) Clock.Pause(true);
        }

        private void Record(Outcome result)
        {
            int target = Index != 0 ? -1 : result.Branch == "left" ? left : right;
            decision = new Outcome(result, Index, target < 0 ? (int?)null : target);
            Decided?.Invoke(decision);
        }

        public void Begin(bool play)
        {
            Previous = null;
            replay = false;
            Open(0, play, false);
        }

        public void Watch()
        {
            if (!CanReplay) return;
            Previous = null;
            replay = true;
            Open(0, false, false);
        }

        public void ChangeFirst()
        {
            if (!CanChange) return;
            Begin(true);
            Tick(Clock.Data.scene.handoff);
        }

        private void Finish(bool hold)
        {
            if (!Clock.Ended || finished) return;
            if (decision.Destination.HasValue)
            {
                Previous = decision;
                Open(decision.Destination.Value, Clock.Interactive, hold);
                return;
            }
            finished = true;
            if (!Clock.Interactive) return;
            last = Previous == null ? new[] { decision } : new[] { Previous, decision };
            Completed?.Invoke((Outcome[])last.Clone());
        }

        public void Tick(int frames)
        {
            if (frames < 0) throw new ArgumentOutOfRangeException(nameof(frames));
            while (frames > 0 && Clock.Running)
            {
                int used = Math.Min(Clock.Duration - Clock.Frame, frames);
                Clock.Tick(used);
                frames -= used;
                Finish(false);
            }
        }

        public void Next()
        {
            Clock.Next();
            Finish(true);
        }

        public string Context => Previous == null || Clock.Result != null ? "" :
            Clock.Skipped ? Previous.Later : Previous.Action + " · " + Previous.Value;
    }
}
