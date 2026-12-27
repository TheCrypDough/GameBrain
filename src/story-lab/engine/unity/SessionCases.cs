using System;

namespace GameBrain.Story.Tests
{
    // Run the downloaded game's own logic in Edit Mode or a plain C# host.
    // Import, lighting and collisions still need editor checks.
    public static class SessionCases
    {
        private static void Check(bool ok, string label)
        {
            if (!ok) throw new InvalidOperationException(label);
        }

        public static int Exercise(StoryData[] cuts, Destinations map)
        {
            var game = new StorySession(cuts, map);
            int decisions = 0, saves = 0;
            Outcome[] last = null;
            game.Decided += result =>
            {
                decisions++;
                Check(result.Index == game.Index, "Decision in wrong room");
                Check(result.Mode == (game.Clock.Interactive ? "play" : "film"), "Decision mode");
            };
            game.Completed += path =>
            {
                saves++;
                last = (Outcome[])path.Clone();
                path[0] = null; // A listener cannot edit replay.
            };
            string original = cuts[0].scene.film;
            int film = original == "left" ? map.left : map.right;
            int count = 1;
            game.Tick(int.MaxValue);
            Check(game.Clock.Ended && game.Index == Math.Max(film, 0), "Film destination");
            Check(decisions == (film < 0 ? 1 : 2) && saves == 0 && !game.CanReplay, "Film writes");
            Check(game.Clock.Result.Branch == cuts[game.Index].scene.film, "Authored ending");
            foreach (string first in new[] { "left", "right" })
            {
                int dest = first == "left" ? map.left : map.right;
                foreach (string next in dest < 0 ? new[] { "" } : new[] { "left", "right" })
                foreach (bool skip in new[] { false, true })
                {
                    count++;
                    saves = decisions = 0;
                    game.Begin(true);
                    if (skip) game.Clock.Skip();
                    game.Tick(int.MaxValue);
                    Check(game.Clock.Waiting && game.Clock.Choose(first) && decisions == 1, "First decision");
                    Check(saves == 0 && !game.CanReplay, "Early save");
                    game.Next();
                    game.Next();
                    if (dest >= 0)
                    {
                        Check(game.Index == dest && game.Clock.Frame == 0 && !game.Clock.Running, "Held change of set");
                        Check(game.Context.Contains(game.Previous.Value) && saves == 0, "Cost of first action");
                        if (skip) game.Clock.Skip();
                        else { game.Next(); game.Next(); }
                        Check(game.CanChange && game.Clock.Waiting, "Second decision");
                        Check(!skip || (game.Context == game.Previous.Later && game.Clock.Caption == cuts[dest].scene.reminder), "Skip");
                        Check(game.Clock.Choose(next) && game.Context == "" && saves == 0, "Last action");
                        game.Tick(int.MaxValue);
                    }
                    game.Tick(1);
                    game.Next();
                    Check(game.CanReplay && saves == 1 && last.Length == decisions, "One complete play");
                    Check(last.Length == (dest < 0 ? 1 : 2) && last[0].Branch == first && last[0].Skipped == skip, "Play history");
                    Check(last[0].Destination == (dest < 0 ? (int?)null : dest), "Next index");
                    if (dest >= 0) Check(last[1].Branch == next && last[1].Destination == null && last[1].Skipped == skip, "Final result");
                    game.Watch();
                    game.Tick(int.MaxValue);
                    Check(game.Clock.Ended && game.Clock.Result.Branch == last[last.Length - 1].Branch, "Replay");
                    Check(game.Index == Math.Max(0, dest) && decisions == 2 * last.Length && saves == 1, "Replay writes");
                    if (map.rooms == 1) continue;
                    game.ChangeFirst();
                    Check(game.Index == 0 && game.Clock.Waiting && !game.Clock.Skipped, "Change first choice");
                    if (dest < 0) continue;
                    game.Clock.Choose(first);
                    game.Tick(int.MaxValue);
                    Check(game.Clock.Waiting && game.Index == dest, "A long frame crossed the decision");
                    game.ChangeFirst();
                    Check(game.Previous == null && game.Clock.Waiting && saves == 1, "An abandoned choice was saved");
                    game.Begin(false);
                    game.Tick(int.MaxValue);
                    Check(game.Index == Math.Max(film, 0) && saves == 1 && game.CanReplay, "Original film");
                    game.Watch();
                    game.Tick(int.MaxValue);
                    Check(game.Index == dest && game.Clock.Result.Branch == next && saves == 1, "Saved play changed");
                }
            }
            return count;
        }
    }
}
