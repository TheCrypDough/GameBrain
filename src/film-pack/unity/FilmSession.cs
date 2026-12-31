using System;
using System.Text;

namespace GameBrain.Film
{
    [Serializable] public sealed class FilmCatalog
    {
        public int version;
        public FilmEvent[] events;
        public FilmChoice choice;

        public bool HasChoice
        {
            get
            {
                if (version != 1 || choice == null || !choice.IsValid ||
                    events == null || events.Length != 3) return false;
                foreach (FilmEvent item in events)
                    if (item == null || item.clip < 1 || item.clip > 12) return false;
                return events[0].name == "Choice" && events[1].name == "Found" && events[2].name == "Passed";
            }
        }
    }

    [Serializable] public sealed class MotionPoint
    {
        public float x, y;
    }

    [Serializable] public sealed class FilmWords
    {
        public string prompt, action, found, missed;
    }

    [Serializable] public sealed class InkFrame
    {
        public int x, y, w, h;
        public string bits;
        [NonSerialized] string decoded;
        [NonSerialized] byte[] bytes;

        public bool Painted(int width, int height)
        {
            if (x < 0 || y < 0 || w < 1 || h < 1 || w > width || h > height || x > width - w ||
                y > height - h || width > 4096 || height > 4096 || String.IsNullOrEmpty(bits)) return false;
            int count = (w * h + 7) / 8;
            if (bits.Length != 4 * ((count + 2) / 3)) return false;
            if (decoded != bits)
            {
                decoded = bits;
                bytes = null;
                byte[] copy;
                try { copy = Convert.FromBase64String(bits); }
                catch (FormatException) { return false; }
                if (copy.Length != count || !Array.Exists(copy, b => b != 0)) return false;
                bytes = copy;
            }
            return bytes != null && bytes.Length == count;
        }

        public bool Contains(int width, int height, double u, double v)
        {
            if (!(u >= 0 && v >= 0 && u < 1 && v < 1) || !Painted(width, height)) return false;
            int col = (int)(u * width) - x, row = (int)(v * height) - y;
            if (col < 0 || row < 0 || col >= w || row >= h) return false;
            int bit = row * w + col;
            return (bytes[bit >> 3] & (1 << (bit & 7))) != 0;
        }
    }

    [Serializable] public sealed class FilmChoice
    {
        public int width, height, fps;
        public MotionPoint[] points;
        public InkFrame[] ink;
        public FilmWords copy;
        public bool Printed { get { return ink != null && ink.Length > 0; } }

        bool Visible(MotionPoint p)
        {
            return p != null && p.x >= 0 && p.y >= 0 && p.x < width && p.y < height;
        }

        public bool IsValid
        {
            get
            {
                if (fps < 1 || width < 1 || height < 1 || copy == null ||
                    String.IsNullOrEmpty(copy.prompt) || String.IsNullOrEmpty(copy.found) ||
                    String.IsNullOrEmpty(copy.missed)) return false;
                if (!Printed) return points != null && Array.Exists(points, Visible);
                if ((fps != 24 && fps != 30) || ink.Length > fps * 6 || String.IsNullOrEmpty(copy.action)) return false;
                bool live = false;
                foreach (InkFrame box in ink)
                {
                    if (box == null) return false;
                    if (box.w == 0 && box.h == 0 && String.IsNullOrEmpty(box.bits)) continue;
                    if (!box.Painted(width, height)) return false;
                    live = true;
                }
                return live;
            }
        }

        public MotionPoint PointAt(double seconds)
        {
            if (Printed || points == null || fps <= 0 || !(seconds >= 0)) return null;
            double frame = seconds * fps + .00001;
            if (!(frame < points.Length)) return null;
            MotionPoint p = points[(int)frame];
            return Visible(p) ? p : null;
        }

        InkFrame FrameAt(double seconds)
        {
            if (!Printed || fps <= 0 || !(seconds >= 0)) return null;
            double frame = seconds * fps + .00001;
            return frame < ink.Length ? ink[(int)frame] : null;
        }

        public bool VisibleAt(double seconds)
        {
            if (!Printed) return PointAt(seconds) != null;
            var box = FrameAt(seconds);
            return box != null && box.Painted(width, height);
        }

        // Normalize to the displayed picture, excluding letterbox bars.
        public bool OnInk(double seconds, double u, double v)
        {
            var box = FrameAt(seconds);
            return box != null && box.Contains(width, height, u, v);
        }
    }

    [Serializable] public sealed class FilmEvent
    {
        public string name, language;
        public int clip;
        public CaptionLine[] lines;
        public ReturnCue cue;

        public string CaptionAt(double seconds)
        {
            if (lines == null || !(seconds >= 0)) return "";
            double ms = seconds * 1000;
            StringBuilder result = null;
            foreach (CaptionLine line in lines)
            {
                if (line == null || ms < line.startMs || ms >= line.endMs) continue;
                if (result == null) result = new StringBuilder();
                else result.Append('\n');
                result.Append(line.text);
            }
            return result == null ? "" : result.ToString();
        }
    }

    [Serializable] public sealed class CaptionLine
    {
        public int startMs, endMs;
        public string text;
    }

    [Serializable] public sealed class ReturnCue
    {
        public string kind, label, anchor, sound;
    }

    public enum FilmStart { Accepted, Busy, Unbound, Unavailable }
    public enum FilmExit { Ended, Skipped, Error, Cancelled }

    public readonly struct FilmChoiceResult
    {
        public readonly string Choice, EventName;
        public readonly FilmExit Reason;
        public bool Committed { get { return Choice != null && (Reason == FilmExit.Ended || Reason == FilmExit.Skipped); } }

        internal FilmChoiceResult(string choice, string name, FilmExit reason)
        {
            Choice = choice;
            EventName = name;
            Reason = reason;
        }
    }

    // The game owns its actions. Only the accepted presentation can release
    // its callback, including when a decoder fails or the host is disabled.
    public sealed class FilmSession
    {
        readonly FilmCatalog catalog;
        Action<FilmExit> callback;
        Action<FilmChoiceResult> onChoice;
        string selected;
        public bool Interactive { get; private set; }
        public bool Opening { get { return Interactive && selected == null; } }
        double lastProgress, lastTime;
        public FilmEvent Current { get; private set; }

        public FilmSession(FilmCatalog data) { catalog = data; }

        public FilmStart TryBegin(string name, Action<FilmExit> onReturn, double now)
        {
            if (Current != null) return FilmStart.Busy;
            if (catalog == null || catalog.version != 1 || catalog.events == null)
                return FilmStart.Unavailable;
            if (String.IsNullOrEmpty(name)) return FilmStart.Unbound;
            foreach (FilmEvent item in catalog.events)
            {
                if (item == null || item.name != name) continue;
                if (item.clip < 1 || item.clip > 12) return FilmStart.Unavailable;
                Current = item;
                callback = onReturn;
                lastProgress = now;
                lastTime = -1;
                return FilmStart.Accepted;
            }
            return FilmStart.Unbound;
        }

        public FilmStart TryBeginChoice(Action<FilmChoiceResult> onReturn, double now)
        {
            if (Current != null) return FilmStart.Busy;
            if (catalog == null || !catalog.HasChoice) return FilmStart.Unavailable;
            FilmStart result = TryBegin("Choice", null, now);
            if (result == FilmStart.Accepted)
            {
                Interactive = true;
                onChoice = onReturn;
            }
            return result;
        }

        public string Line
        {
            get
            {
                if (!Interactive) return "";
                FilmWords words = catalog.choice.copy;
                return Opening ? words.prompt : selected == "found" ? words.found : words.missed;
            }
        }

        public MotionPoint Target(double seconds)
        {
            return Opening ? catalog.choice.PointAt(seconds) : null;
        }

        public bool Choose(bool found, double seconds, double now)
        {
            if (!Opening || (found && !catalog.choice.VisibleAt(seconds))) return false;
            selected = found ? "found" : "missed";
            Current = catalog.events[found ? 1 : 2];
            lastProgress = now;
            lastTime = -1;
            return true;
        }

        public bool Stalled(double now, double seconds, bool paused)
        {
            if (Current == null) return false;
            if (paused || seconds > lastTime)
            {
                lastTime = seconds;
                lastProgress = now;
            }
            return now - lastProgress >= 12;
        }

        public void Finish(FilmExit result)
        {
            if (Current == null) return;
            var path = new FilmChoiceResult(selected, selected == null ? null : Current.name, result);
            Action<FilmChoiceResult> answer = onChoice;
            onChoice = null;
            Interactive = false;
            selected = null;
            Current = null;
            Action<FilmExit> release = callback;
            callback = null;
            if (release != null) release(result);
            if (answer != null) answer(path);
        }
    }
}
