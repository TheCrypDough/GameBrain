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

    bool Interactive() const { return ChoiceActive; }
    bool Opening() const { return ChoiceActive && Slot == 0; }

    // A choice pack binds Choice, Found and Passed in that order. Transition
    // without exposing an idle frame between the opening and the chosen clip.
    bool BeginChoice(unsigned long long Frame, double Now)
    {
        if (!Begin(0, Frame, Now)) return false;
        ChoiceActive = true;
        return true;
    }

    bool Select(bool Found, double Now)
    {
        if (!Opening()) return false;
        Slot = Found ? 1 : 2;
        LastProgress = Now;
        Position = -1;
        return true;
    }

    static int MotionFrame(double Seconds, int Rate, int Frames)
    {
        if (!(Seconds >= 0) || Rate <= 0 || Frames < 1) return -1;
        const double Tick = Seconds * Rate + .00001;
        return Tick < Frames ? static_cast<int>(Tick) : -1;
    }

    // u and v run from the top left across the fitted picture. Each
    // mask is tightly packed row by row, least significant bit first.
    static bool OnInk(double U, double V, int Width, int Height, int Left, int Top, int W, int H,
        const unsigned char* Bytes, int Count)
    {
        if (!(U >= 0 && V >= 0 && U < 1 && V < 1) || !Bytes || Width < 1 || Width > 4096 ||
            Height < 1 || Height > 4096 || W < 1 || W > Width || H < 1 || H > Height ||
            Left < 0 || Left > Width - W || Top < 0 || Top > Height - H || Count != (W * H + 7) / 8)
            return false;
        const int X = static_cast<int>(U * Width) - Left, Y = static_cast<int>(V * Height) - Top;
        if (X < 0 || X >= W || Y < 0 || Y >= H) return false;
        const int Bit = Y * W + X;
        return (Bytes[Bit >> 3] & (1 << (Bit & 7))) != 0;
    }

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
        ChoiceActive = false;
        LastRelease = Frame;
        Released = true;
        return Done;
    }

private:
    int Slot = -1;
    double LastProgress = 0, Position = -1;
    unsigned long long LastRelease = 0;
    bool Released = false;
    bool ChoiceActive = false;
};
}
