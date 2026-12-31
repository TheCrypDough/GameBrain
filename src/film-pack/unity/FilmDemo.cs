using UnityEngine;

namespace GameBrain.Film
{
    // Replace this class with the event hook in your own game.
    [RequireComponent(typeof(GameBrainCinema))]
    public sealed class FilmDemo : MonoBehaviour
    {
        GameBrainCinema cinema;
        string report = "Play a scene. Then try taking a step.";
        string path;
        int steps;
        bool canStep;
        Vector2 scroll;

        void Awake() { cinema = GetComponent<GameBrainCinema>(); }

        void Play(string name)
        {
            canStep = false;
            FilmStart result = cinema.TryPlay(name, exit =>
            {
                report = name + " · " + exit + " · Control returned";
                canStep = true;
            });
            if (result != FilmStart.Accepted) report = name + " · " + result;
        }

        void PlayChoice()
        {
            FilmStart status = cinema.TryPlayChoice(result =>
            {
                if (!result.Committed)
                {
                    report = result.Reason + "   /   Kept your previous position.";
                    return;
                }
                path = result.Choice;
                report = result.EventName + "   /   " + result.Reason + "   /   Take a step on this path.";
                steps = 0;
                canStep = true;
            });
            if (status != FilmStart.Accepted) report = "Check the film resources. " + status;
        }

        void ShowChoice()
        {
            float width = Mathf.Min(680, Screen.width - 32);
            float left = (Screen.width - width) / 2;
            float top = Mathf.Max(12, (Screen.height - 370) / 2);
            float half = width * .5f;
            var label = new GUIStyle(GUI.skin.label) { wordWrap = true, richText = false, fontSize = 17 };
            GUI.Label(new Rect(left, top, width, 26), "GameBrain    /    One movie, two paths", label);
            GUI.Label(new Rect(left, top + 37, width, 58), report, label);
            if (GUI.Button(new Rect(left, top + 96, half - 5, 50), "Play movie"))
            {
                PlayChoice();
                return;
            }
            bool prior = GUI.enabled;
            GUI.enabled = prior && canStep;
            if (GUI.Button(new Rect(left + half + 5, top + 96, half - 5, 50), "Take a step   /   " + steps))
            {
                steps = steps % 6 + 1;
                report = "Step " + steps + " on the " + path + " path. Replay to take the other one.";
            }
            GUI.enabled = prior;
            Color tint = GUI.color;
            for (int row = 0; row < 2; row++)
            {
                bool selected = path == (row == 0 ? "found" : "missed");
                Color color = row == 0 ? new Color(.59f, .91f, .8f) : new Color(1f, .8f, .51f);
                GUI.color = selected ? color : tint;
                float y = top + 180 + row * 54;
                GUI.Label(new Rect(left, y, 106, 36), row == 0 ? "Found" : "Passed by", label);
                for (int j = 0; j < 7; j++)
                {
                    float size = selected && j == steps ? 20 : 6;
                    GUI.DrawTexture(new Rect(left + 118 + j * (width - 136) / 6f - size / 2,
                        y + 14 - size / 2, size, size), Texture2D.whiteTexture);
                }
            }
            GUI.color = tint;
            GUI.Label(new Rect(left, top + 300, width, 82),
                cinema.Catalog.choice.Printed ?
                    "When the action is available, tap the ink or press F. P pauses, S passes or skips, X exits." :
                    "Tap the ring or press F. Wait for the other ending. P pauses, S passes or skips, X exits.", label);
        }

        void OnGUI()
        {
            if (cinema.BlocksInput) return;
            if (cinema.Catalog != null && cinema.Catalog.HasChoice)
            {
                ShowChoice();
                return;
            }
            float width = Mathf.Min(520, Screen.width - 32);
            float left = (Screen.width - width) / 2;
            float top = Mathf.Max(16, (Screen.height - 476) / 2);
            GUI.Label(new Rect(left, top, width, 26), "GameBrain     /     Return to play");
            GUI.Label(new Rect(left, top + 32, width, 42), report);
            float y = top + 82;
            GUI.Box(new Rect(left, y, width, 22), "");
            GUI.DrawTexture(new Rect(left + 2 + (width - 24) * (steps % 9) / 8f, y + 2, 20, 18), Texture2D.whiteTexture);
            bool prior = GUI.enabled;
            GUI.enabled = prior && canStep;
            if (GUI.Button(new Rect(left, y + 30, width, 42), "Take a step   ·   " + steps))
            {
                steps++;
                cinema.ClearCue();
                report = "Step " + steps + " accepted. Compare a full watch with Skip.";
            }
            GUI.enabled = prior;
            y += 88;
            FilmEvent[] events = cinema.Catalog == null ? null : cinema.Catalog.events;
            if (events == null) { GUI.Label(new Rect(left, y, width, 48), "Check Resources/GameBrainFilm/events.json."); return; }
            scroll = GUI.BeginScrollView(new Rect(left, y, width, Mathf.Max(48, Screen.height - y - 18)), scroll,
                new Rect(0, 0, width - 24, events.Length * 52));
            for (int i = 0; i < events.Length; i++)
            {
                FilmEvent item = events[i];
                if (GUI.Button(new Rect(0, 52 * i, width - 24, 46), "Play    /    " + item.name))
                {
                    Play(item.name);
                    break;
                }
            }
            GUI.EndScrollView();
        }
    }
}
