#include "StoryClock.h"
#include <cassert>
#include <cstdlib>
#include <iostream>

using namespace GameBrainStory;

int main(int argc, char** argv)
{
    assert(argc == 6);
    Clock Player;
    auto& Cut = Player.Cut;
    Cut = {std::atoi(argv[1]), std::atoi(argv[2]), std::atoi(argv[3]), std::atoi(argv[4]),
        *argv[5] == 'l' ? Route::Left : Route::Right};
    const int Tail = Cut.Reaction + Cut.Payoff;
    assert(Cut.Valid(Cut.Handoff, Tail, Tail));
    assert(!Cut.Valid(Cut.Handoff, Tail - 1, Tail));
    assert(!Cut.Valid(Cut.Handoff - 1, Tail, Tail));
    auto Emit = [&]()
    {
        const Cue View = Player.View();
        std::cout << Player.Frame() << ' ' << int(View.Source) << ' ' << View.Index
                  << ' ' << int(View.Words) << ' ' << int(Player.Result()) << '\n';
    };
    for (int Path = 0; Path < 5; ++Path)
    {
        const bool Play = Path != 0, Skip = Path >= 3;
        const Route Expected = Play ? (Path % 2 == 1 ? Route::Left : Route::Right) : Cut.Film;
        Player.Begin(Play);
        assert(Player.Result() == Route::None && !Player.WasSkipped() && !Player.Choose(Expected));
        Player.Pause(true);
        Player.Advance(2147483647);
        assert(Player.Frame() == 0);
        Player.Pause(false);
        if (Skip) Player.Skip();
        else for (int I = 0; I < Cut.Handoff; ++I)
        {
            Emit();
            Player.Advance(1);
        }
        assert(Player.Waiting() == Play && Player.WasSkipped() == Skip);
        if (Play)
        {
            Player.Pause(false);
            Player.Next();
            Player.Advance(2147483647);
            Emit();
            assert(!Player.Choose(Route::None));
            assert(Player.Choose(Expected));
        }
        assert(Player.Result() == Expected && !Player.Choose(Route::Right));
        for (int I = 0; I < Tail; ++I)
        {
            Emit();
            Player.Advance(1);
        }
        Player.Pause(false);
        Player.Next();
        Player.Advance(2147483647);
        assert(Player.Ended() && !Player.IsRunning());
        Emit();
    }
    Player.Begin(false);
    Player.Advance(2147483647);
    assert(Player.Ended() && Player.Result() == Cut.Film);
    Player.Begin(true);
    Player.Advance(2147483647);
    assert(Player.Waiting());
    Player.Begin(false);
    Player.Next();
    assert(Player.Frame() == Cut.Reveal && !Player.IsRunning());
    Player.Next();
    assert(Player.Result() == Cut.Film && !Player.IsRunning());
}
