#include "StorySession.h"
#include <cassert>
#include <climits>
#include <cstdlib>
#include <iostream>

using namespace GameBrainStory;

int main(int argc, char** argv)
{
    Session Game;
    assert(argc >= 9);
    const int Rooms = std::atoi(argv[1]);
    Game.Links = {Rooms, std::atoi(argv[2]), std::atoi(argv[3])};
    assert(Game.Links.Valid() && argc == 4 + Rooms * 5);
    for (Destinations Bad : {Destinations{1, 0, -1}, Destinations{3, 1, 1}, Destinations{2, -1, 2},
        Destinations{2, 1, -2}, Destinations{4, 2, 3}}) assert(!Bad.Valid());
    for (int I = 0; I < Rooms; ++I)
    {
        const auto Info = argv + 4 + I * 5;
        auto& Cut = Game.Cuts[I];
        Cut = {std::atoi(Info[0]), std::atoi(Info[1]), std::atoi(Info[2]), std::atoi(Info[3]),
            *Info[4] == 'l' ? Route::Left : Route::Right};
        const int Tail = Cut.Reaction + Cut.Payoff;
        assert(Cut.Valid(Cut.Handoff, Tail, Tail));
    }
    const auto Original = Game.Cuts[0].Film;
    const auto First = Original == Route::Left ? Game.Links.Left : Game.Links.Right;
    auto& Player = Game.Player;
    Game.Begin(false);
    Game.Advance(INT_MAX);
    assert(Game.Complete && !Game.CanWatch() && !Player.IsPlay() && Player.Ended());
    assert(Game.Slot == (First < 0 ? 0 : First) && Game.Current.Steps[0].Branch == Original);
    assert(Game.Current.Count == (First < 0 ? 1 : 2) && Player.Result() == Game.Cuts[Game.Slot].Film);
    std::cout << "film " << First << '\n';
    for (Route Side : {Route::Left, Route::Right})
    {
        const int Target = Side == Route::Left ? Game.Links.Left : Game.Links.Right;
        for (Route Last : {Route::Left, Route::Right})
        for (bool Skip : {false, true})
        {
            if (Target < 0 && Last == Route::Right) continue;
            Game.Begin(true);
            if (Skip) Player.Skip();
            Game.Advance(INT_MAX);
            assert(!Game.CanWatch() && !Game.Complete && Player.Waiting() && Game.Current.Count == 0);
            assert(Game.Choose(Side) && !Game.Choose(Side) && Game.Current.Count == 1);
            assert(Game.Current.Steps[0].Destination == Target && Game.Current.Steps[0].Skipped == Skip);
            Game.Next();
            Game.Next();
            if (Target >= 0)
            {
                assert(Game.Slot == Target && !Player.IsRunning() && !Game.Complete && Player.Frame() == 0);
                if (Skip) Player.Skip();
                else { Game.Next(); Game.Next(); }
                assert(Game.CanChange() && Player.Waiting() && Game.Current.Steps[0].Branch == Side);
                assert(Player.View().Words == (Skip ? Beat::Reminder : Beat::Reveal));
                assert(Game.Choose(Last) && !Game.Complete && Game.Current.Count == 2);
                assert(Game.Current.Steps[1].Room == Target && Game.Current.Steps[1].Destination == -1);
                Game.Advance(INT_MAX);
            }
            Game.Next();
            Game.Advance(1);
            assert(Game.Complete && Game.CanWatch() && Player.Ended() && Player.IsPlay());
            assert(Game.Current.Count == (Target < 0 ? 1 : 2));
            Game.Watch();
            Game.Advance(Game.Cuts[0].Length() + 3);
            if (Target >= 0) assert(Game.Slot == Target && Player.Frame() == 3);
            Game.Advance(INT_MAX);
            assert(Game.Complete && !Player.IsPlay() && Player.Result() == (Target < 0 ? Side : Last));
            assert(Game.Current.Steps[0].Branch == Side && !Game.Current.Steps[0].Skipped);
            if (Target >= 0)
            {
                Game.Change();
                assert(Game.Slot == 0 && Player.Waiting() && !Player.WasSkipped());
                assert(Game.Choose(Side));
                Game.Advance(INT_MAX);
                assert(Game.Slot == Target && Player.Waiting() && !Game.CanWatch());
                Game.Change();
                assert(Game.Current.Count == 0 && Game.Slot == 0 && Player.Waiting());
                Game.Begin(false);
                Game.Advance(INT_MAX);
                assert(Game.Current.Steps[0].Branch == Original && Game.CanWatch());
                Game.Watch();
                Game.Advance(INT_MAX);
                assert(Game.Slot == Target && Player.Result() == Last);
            }
            std::cout << (Skip ? "skip " : "play ") << int(Side) << " " << Target << " " << (Target < 0 ? 0 : int(Last)) << '\n';
        }
    }
}
