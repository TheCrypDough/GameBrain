using UnityEngine;

namespace GameBrain.Film
{
    // Replace this class with the event hook in your own game.
    [RequireComponent(typeof(GameBrainCinema))]
    public sealed class FilmDemo : MonoBehaviour
    {
        GameBrainCinema cinema;
        string report = "Play a scene. Then try taking a step.";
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

        void OnGUI()
        {
            if (cinema.BlocksInput) return;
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
