#pragma once

// No engine clock or gameplay changes. Use the decoder for caption timing
// and monotonic real time for the opening/stall deadline.
namespace GameBrainFilm
{
class Session
{
public:
    int Current() const { return Slot; }
    bool Playing() const { return Slot >= 0; }
    bool Blocks(unsigned long long Frame) const { return Playing() || (Released && LastRelease == Frame); }

    bool Begin(int Index, unsigned long long Frame, double Now)
    {
        if (Index < 0 || Index >= 12 || Blocks(Frame)) return false;
        Slot = Index;
        LastProgress = Now;
        Position = -1;
        return true;
    }

    bool Stalled(double Now, double Seconds, bool Paused)
    {
        if (!Playing()) return false;
        if (Paused || Seconds > Position)
        {
            LastProgress = Now;
            Position = Seconds;
        }
        return Now - LastProgress >= 12.0;
    }

    static bool Visible(int StartMs, int EndMs, double Seconds)
    {
        return Seconds * 1000.0 >= StartMs && Seconds * 1000.0 < EndMs;
    }

    int Finish(unsigned long long Frame)
    {
        if (!Playing()) return -1;
        const int Done = Slot;
        Slot = -1;
        LastRelease = Frame;
        Released = true;
        return Done;
    }

private:
    int Slot = -1;
    double LastProgress = 0, Position = -1;
    unsigned long long LastRelease = 0;
    bool Released = false;
};
}
