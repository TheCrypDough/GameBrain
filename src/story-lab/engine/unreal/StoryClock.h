#pragma once

// Frame rules are independent of input, rendering and the editor.
namespace GameBrainStory
{
enum class Route { None, Left, Right };
enum class Track { Opening, Control, Left, Right };
enum class Beat { Opening, Reveal, Reminder, Reaction, Later };

struct Timing
{
    int Reveal = 0, Handoff = 0, Reaction = 0, Payoff = 0;
    Route Film = Route::None;

    int Length() const { return Handoff + Reaction + Payoff; }

    bool Valid(int OpeningCount, int LeftCount, int RightCount) const
    {
        return Reveal >= 1 && Reveal < Handoff && Reaction >= 1 && Payoff >= 1
            && static_cast<long long>(Handoff) + Reaction + Payoff <= 2160
            && OpeningCount == Handoff && LeftCount == Reaction + Payoff && RightCount == LeftCount
            && (Film == Route::Left || Film == Route::Right);
    }
};

struct Cue
{
    Track Source;
    int Index;
    Beat Words;
};

class Clock
{
public:
    Timing Cut;

    void Begin(bool Play)
    {
        At = 0;
        Interactive = Play;
        Skipped = false;
        Running = true;
        Choice = Route::None;
    }

    int Frame() const { return At; }
    Route Result() const { return Choice; }
    bool IsPlay() const { return Interactive; }
    bool WasSkipped() const { return Skipped; }
    bool IsRunning() const { return Running; }
    bool Waiting() const { return Interactive && At == Cut.Handoff && Choice == Route::None; }
    bool Ended() const { return At == Cut.Length(); }
    bool CanSkip() const { return Interactive && At < Cut.Handoff; }
    void Pause(bool Hold) { Running = !Hold && !Ended() && !Waiting(); }

    bool Choose(Route Side)
    {
        if (!Waiting() || (Side != Route::Left && Side != Route::Right)) return false;
        Choice = Side;
        Running = true;
        return true;
    }

    void Skip()
    {
        if (!CanSkip()) return;
        At = Cut.Handoff;
        Running = false;
        Skipped = true;
    }

    void Advance(int Count)
    {
        if (!Running || Count <= 0) return;
        const int Limit = Interactive && Choice == Route::None ? Cut.Handoff : Cut.Length();
        At = Count >= Limit - At ? Limit : At + Count;
        if (!Interactive && At >= Cut.Handoff) Choice = Cut.Film;
        if (Waiting() || Ended()) Running = false;
    }

    void Next()
    {
        if (Waiting() || Ended()) return;
        const int Change = Cut.Handoff + Cut.Reaction;
        const int Target = At < Cut.Reveal ? Cut.Reveal : At < Cut.Handoff ? Cut.Handoff :
            At < Change ? Change : Cut.Length();
        Running = true;
        Advance(Target - At);
        Running = false;
    }

    Cue View() const
    {
        if (Waiting()) return {Track::Control, 0, Skipped ? Beat::Reminder : Beat::Reveal};
        if (At < Cut.Handoff) return {Track::Opening, At, At < Cut.Reveal ? Beat::Opening : Beat::Reveal};
        return {Choice == Route::Left ? Track::Left : Track::Right, At - Cut.Handoff - (Ended() ? 1 : 0),
            At < Cut.Handoff + Cut.Reaction ? Beat::Reaction : Beat::Later};
    }

private:
    int At = 0;
    bool Interactive = false, Running = false, Skipped = false;
    Route Choice = Route::None;
};
}
