#pragma once
#include "StoryClock.h"

namespace GameBrainStory
{
struct Destinations
{
    int Rooms = 1, Left = -1, Right = -1;

    bool Valid() const
    {
        if (Rooms < 1 || Rooms > 3) return false;
        if (Left != -1 && (Left < 1 || Left >= Rooms)) return false;
        if (Right != -1 && (Right < 1 || Right >= Rooms)) return false;
        for (int Index = 1; Index < Rooms; ++Index)
            if (Left != Index && Right != Index) return false;
        return true;
    }
};

struct Decision
{
    int Room = 0, Destination = -1;
    Route Branch = Route::None;
    bool Skipped = false;
};

struct Choices
{
    Decision Steps[2];
    int Count = 0;
};

// No engine types. The packaged project and the host's C++ test exercise
// the very same transitions, including long frames and held edit points.
class Session
{
public:
    Clock Player;
    Timing Cuts[3];
    Destinations Links;
    int Slot = 0;
    Choices Current;
    bool Complete = false;

    bool CanChange() const { return Links.Rooms > 1 && (Complete || (Slot != 0 && Player.Waiting())); }
    bool CanWatch() const { return Complete && Saved.Count > 0; }

    void Begin(bool Play)
    {
        Current = {};
        Replay = false;
        Open(0, Play, false);
    }

    void Watch()
    {
        if (!CanWatch()) return;
        Current = {};
        Replay = true;
        Open(0, false, false);
    }

    void Change()
    {
        if (!CanChange()) return;
        Begin(true);
        Advance(Player.Cut.Handoff);
    }

    bool Choose(Route Side)
    {
        if (!Player.Choose(Side)) return false;
        Record();
        return true;
    }

    void Advance(int Frames)
    {
        while (Frames > 0 && Player.IsRunning())
        {
            const int Remaining = Player.Cut.Length() - Player.Frame();
            const int Used = Frames < Remaining ? Frames : Remaining;
            Player.Advance(Used);
            Frames -= Used;
            Finish(false);
        }
    }

    void Next()
    {
        Player.Next();
        Finish(true);
    }

private:
    Choices Saved;
    bool Replay = false;

    void Open(int Index, bool Play, bool Hold)
    {
        Slot = Index;
        Complete = false;
        Player.Cut = Cuts[Index];
        if (Replay) Player.Cut.Film = Saved.Steps[Index == 0 ? 0 : 1].Branch;
        Player.Begin(Play);
        if (Hold) Player.Pause(true);
    }

    void Record()
    {
        if (Player.Result() == Route::None || Current.Count != (Slot == 0 ? 0 : 1)) return;
        const int NextSlot = Slot != 0 ? -1 : Player.Result() == Route::Left ? Links.Left : Links.Right;
        Current.Steps[Current.Count++] = {Slot, NextSlot, Player.Result(), Player.WasSkipped()};
    }

    void Finish(bool Hold)
    {
        if (Complete) return;
        Record();
        if (!Player.Ended()) return;
        const int NextSlot = Current.Steps[Current.Count - 1].Destination;
        if (NextSlot >= 0)
        {
            Open(NextSlot, Player.IsPlay(), Hold);
            return;
        }
        Complete = true;
        if (Player.IsPlay()) Saved = Current;
    }
};
}
