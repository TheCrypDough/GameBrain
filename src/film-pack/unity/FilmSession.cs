using System;
using System.Text;

namespace GameBrain.Film
{
    [Serializable] public sealed class FilmCatalog
    {
        public int version;
        public FilmEvent[] events;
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
    public enum FilmExit { Ended, Skipped, Error }

    // The game owns its actions. Only the accepted presentation can release
    // its callback, including when a decoder fails or the host is disabled.
    public sealed class FilmSession
    {
        readonly FilmCatalog catalog;
        Action<FilmExit> callback;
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
            Current = null;
            Action<FilmExit> release = callback;
            callback = null;
            if (release != null) release(result);
        }
    }
}
